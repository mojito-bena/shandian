import { Router } from 'express';
import crypto from 'node:crypto';
import { aspectRatioToSize, db, safeJsonParse } from '../db.js';
import { getAdapter } from '../adapters/index.js';
import { requireAuth } from '../middleware/auth.js';
import { decryptSecret, sanitizeLogText } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';
import { removeLocalMediaFile } from '../utils/media.js';

const router = Router();
router.use(requireAuth);

function serializeGeneration(row, isAdmin = false) {
  return {
    ...row,
    // Hide internal provider details from regular users
    provider_name: isAdmin ? row.provider_name : row.provider_id === 'provider-demo' ? '内置演示' : '云端引擎',
    model_key: isAdmin ? row.model_key : '',
    is_favorite: Boolean(row.is_favorite),
    reference_images: safeJsonParse(row.reference_images, []),
    extra_params: safeJsonParse(row.extra_params, {})
  };
}

async function executeGenerationJob(jobId) {
  const rawJob = db.prepare('SELECT * FROM generations WHERE id = ?').get(jobId);
  if (!rawJob) return;
  const job = {
    ...rawJob,
    reference_images_list: safeJsonParse(rawJob.reference_images, [])
  };

  const model = db.prepare('SELECT * FROM models WHERE id = ?').get(job.model_id);
  const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(job.provider_id);

  if (!model || !provider) {
    db.prepare(`
      UPDATE generations
      SET status = 'failed', error_message = '对应的模型或中转站渠道已被删除', updated_at = datetime('now')
      WHERE id = ?
    `).run(jobId);
    return;
  }

  db.prepare(`
    UPDATE generations
    SET status = 'running', progress = 8, remote_status = '任务已启动...', error_message = '', updated_at = datetime('now')
    WHERE id = ?
  `).run(jobId);

  const providerWithHeaders = {
    ...provider,
    api_key: decryptSecret(provider.api_key),
    custom_headers_obj: safeJsonParse(provider.custom_headers, {})
  };
  const modelConfig = safeJsonParse(model.config_json, {});

  try {
    const adapterFn = getAdapter(model.adapter_type);
    const result = await adapterFn({
      job,
      provider: providerWithHeaders,
      model,
      modelConfig,
      onProgress: ({ progress, remote_status, remote_task_id }) => {
        const updates = [];
        const params = [];
        if (typeof progress === 'number') {
          updates.push('progress = ?');
          params.push(Math.max(0, Math.min(99, Math.round(progress))));
        }
        if (typeof remote_status === 'string') {
          updates.push('remote_status = ?');
          params.push(remote_status);
        }
        if (typeof remote_task_id === 'string' && remote_task_id) {
          updates.push('remote_task_id = ?');
          params.push(remote_task_id);
        }
        if (updates.length > 0) {
          updates.push("updated_at = datetime('now')");
          params.push(jobId);
          db.prepare(`UPDATE generations SET ${updates.join(', ')} WHERE id = ?`).run(...params);
        }
      }
    });

    db.prepare(`
      UPDATE generations
      SET status = 'succeeded',
          progress = 100,
          remote_status = '已完成',
          output_url = ?,
          remote_output_url = ?,
          mime_type = ?,
          width = ?,
          height = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      result.outputUrl || '',
      result.remoteOutputUrl || '',
      result.mimeType || '',
      result.width || job.width,
      result.height || job.height,
      jobId
    );
  } catch (err) {
    const safeError = sanitizeLogText(err?.message || '未知生成错误');
    db.prepare(`
      UPDATE generations
      SET status = 'failed',
          remote_status = '生成失败',
          error_message = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(safeError, jobId);

    writeAuditLog({
      level: 'error',
      category: 'generation',
      action: 'generation_failed',
      actorUser: job.user_id ? { id: job.user_id, username: '' } : null,
      targetType: 'generation',
      targetId: jobId,
      details: { model: job.model_name, mode: job.mode, error: safeError }
    });
  }
}

router.get('/', (req, res) => {
  const { media_type, favorite, search, limit = 80 } = req.query;
  const clauses = ['user_id = ?'];
  const params = [req.user.id];

  if (media_type === 'image' || media_type === 'video') {
    clauses.push('media_type = ?');
    params.push(media_type);
  }
  if (favorite === 'true' || favorite === '1') {
    clauses.push('is_favorite = 1');
  }
  if (search && String(search).trim()) {
    clauses.push('(prompt LIKE ? OR model_name LIKE ?)');
    const kw = `%${String(search).trim()}%`;
    params.push(kw, kw);
  }

  const where = `WHERE ${clauses.join(' AND ')}`;
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 80));
  const rows = db
    .prepare(`SELECT * FROM generations ${where} ORDER BY created_at DESC, rowid DESC LIMIT ?`)
    .all(...params, safeLimit);

  const isAdmin = req.user.role === 'admin';
  res.json({ generations: rows.map((r) => serializeGeneration(r, isAdmin)) });
});

router.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: '记录不存在' });
  if (row.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权访问该作品记录' });
  }
  res.json({ generation: serializeGeneration(row, req.user.role === 'admin') });
});

router.post('/', (req, res) => {
  const {
    mode = 't2i',
    model_id,
    prompt,
    negative_prompt = '',
    aspect_ratio = '1:1',
    duration = 5,
    count = 1,
    seed = '',
    reference_image_url = '',
    main_image_url = '',
    reference_images = [],
    extra_params = {}
  } = req.body || {};

  if (!prompt || !String(prompt).trim()) {
    return res.status(400).json({ error: '请输入画面描述提示词' });
  }
  if (!model_id) {
    return res.status(400).json({ error: '请选择生图/生视频模型' });
  }

  const sanitizedRefImages = Array.isArray(reference_images)
    ? reference_images.map((u) => String(u || '').trim()).filter(Boolean)
    : [];

  if (sanitizedRefImages.length > 8) {
    return res.status(400).json({ error: '最多只能上传 8 张参考图' });
  }

  if (mode === 'ecom' && !String(main_image_url || '').trim()) {
    return res.status(400).json({ error: '电商主图模式请先上传 1 张产品主图' });
  }
  if (mode === 'material') {
    if (!String(main_image_url || '').trim()) {
      return res.status(400).json({ error: '材质替换模式请先上传产品原图（@图1）' });
    }
    if (sanitizedRefImages.length === 0) {
      return res.status(400).json({ error: '材质替换模式请先上传材质参考图（@图2）' });
    }
  }

  const model = db.prepare(`
    SELECT m.*, p.name AS provider_name
    FROM models m
    JOIN providers p ON m.provider_id = p.id
    WHERE m.id = ?
  `).get(model_id);

  if (!model) {
    return res.status(404).json({ error: '所选模型不存在' });
  }
  if ((mode === 'ecom' || mode === 'material') && model.media_type !== 'image') {
    return res.status(400).json({ error: '当前模式仅支持生图模型' });
  }

  const mediaType = model.media_type;
  const safeCount = mediaType === 'video' ? 1 : Math.max(1, Math.min(4, Number(count) || 1));
  const { size, width, height } = aspectRatioToSize(aspect_ratio);
  const batchId = `batch-${crypto.randomBytes(4).toString('hex')}`;

  const insertStmt = db.prepare(`
    INSERT INTO generations (
      id, user_id, batch_id, mode, media_type, status, progress, remote_status,
      provider_id, provider_name, model_id, model_name, model_key,
      prompt, negative_prompt, aspect_ratio, size, duration, seed,
      reference_image_url, main_image_url, reference_images, extra_params, width, height
    )
    VALUES (?, ?, ?, ?, ?, 'queued', 0, '排队中...', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const createdJobs = [];
  const isAdmin = req.user.role === 'admin';
  for (let i = 0; i < safeCount; i++) {
    const jobId = `gen-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const effectiveSeed =
      seed && !Number.isNaN(Number(seed)) ? String(Number(seed) + i) : String(seed || '');

    insertStmt.run(
      jobId,
      req.user.id,
      batchId,
      mode,
      mediaType,
      model.provider_id,
      model.provider_name,
      model.id,
      model.display_name,
      model.model_key,
      String(prompt).trim(),
      String(negative_prompt || '').trim(),
      aspect_ratio,
      size,
      mediaType === 'video' ? Number(duration) || 5 : null,
      effectiveSeed,
      String(reference_image_url || ''),
      String(main_image_url || '').trim(),
      JSON.stringify(sanitizedRefImages),
      JSON.stringify(extra_params || {}),
      width,
      height
    );

    const row = db.prepare('SELECT * FROM generations WHERE id = ?').get(jobId);
    createdJobs.push(serializeGeneration(row, isAdmin));

    // Fire asynchronously without blocking HTTP response
    setImmediate(() => {
      executeGenerationJob(jobId);
    });
  }

  res.status(201).json({ generations: createdJobs });
});

router.post('/:id/retry', (req, res) => {
  const existing = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '记录不存在' });
  if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权操作他人作品' });
  }

  db.prepare(`
    UPDATE generations
    SET status = 'queued', progress = 0, remote_status = '重新排队中...', error_message = '', updated_at = datetime('now')
    WHERE id = ?
  `).run(req.params.id);

  setImmediate(() => {
    executeGenerationJob(req.params.id);
  });

  const updated = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  res.json({ generation: serializeGeneration(updated, req.user.role === 'admin') });
});

router.patch('/:id/favorite', (req, res) => {
  const existing = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '记录不存在' });
  if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权操作他人作品' });
  }

  const nextVal = existing.is_favorite ? 0 : 1;
  db.prepare("UPDATE generations SET is_favorite = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextVal,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  res.json({ generation: serializeGeneration(updated, req.user.role === 'admin') });
});

router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '记录不存在' });
  if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权删除他人作品' });
  }

  removeLocalMediaFile(existing.output_url);
  db.prepare('DELETE FROM generations WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
