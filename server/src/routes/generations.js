import { Router } from 'express';
import crypto from 'node:crypto';
import { aspectRatioToSize, db, safeJsonParse } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  calculateGenerationCredits,
  computeOutputDimensions,
  getModelCapabilities
} from '../config/scapiModels.js';
import { enqueueGenerationJob } from '../services/generationQueue.js';
import { chargeUserCredits, getUserCredits, refundGenerationCredits } from '../services/credits.js';
import { isPublicReachableUrl } from '../utils/publicMedia.js';
import { getClientIp, sanitizeLogText } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';
import { removeLocalMediaFile } from '../utils/media.js';

const router = Router();
router.use(requireAuth);

const ALLOWED_MODES = new Set(['t2i', 'i2i', 'ecom', 'material', 'suite', 'aplus', 't2v', 'i2v']);
const MAX_PROMPT_LENGTH = 6000;
const MAX_NEG_PROMPT_LENGTH = 2000;

const generationRateLimiter = createRateLimiter({
  name: 'generations_create',
  windowMs: 5 * 60 * 1000,
  max: Math.max(5, Number(process.env.GEN_RATE_LIMIT_MAX) || 25),
  keyFn: (req) => `${req.user?.id || 'anon'}:${getClientIp(req)}`,
  message: '生图任务提交过于频繁，请稍后再试'
});

function isValidReferenceUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim();
  if (!clean || clean.length > 2048) return false;
  if (clean.startsWith('/media/uploads/') || clean.startsWith('/media/outputs/')) {
    return !clean.includes('..') && !clean.includes('\\');
  }
  if (/^https?:\/\//i.test(clean)) {
    return isPublicReachableUrl(clean);
  }
  return false;
}

function serializeGeneration(row, isAdmin = false) {
  return {
    ...row,
    // Hide internal provider/endpoint/key details from regular users
    provider_name: isAdmin
      ? row.provider_name
      : row.provider_id === 'provider-demo'
        ? '内置演示'
        : row.provider_id === 'provider-scapi'
          ? 'SCAPI 引擎'
          : '云端引擎',
    model_key: isAdmin ? row.model_key : '',
    remote_output_url: isAdmin ? row.remote_output_url : '',
    category_id: row.category_id || null,
    category_name: row.category_name || '',
    category_color: row.category_color || '',
    credits_cost: Number(row.credits_cost || 0),
    credits_refunded: Boolean(row.credits_refunded),
    started_at_ms: row.started_at_ms ? Number(row.started_at_ms) : null,
    duration_ms: row.duration_ms !== null && row.duration_ms !== undefined ? Number(row.duration_ms) : null,
    error_message: sanitizeLogText(row.error_message || ''),
    is_favorite: Boolean(row.is_favorite),
    reference_images: safeJsonParse(row.reference_images, []),
    extra_params: safeJsonParse(row.extra_params, {})
  };
}

function getGenerationRowById(id) {
  return db
    .prepare(`
      SELECT g.*, c.name AS category_name, c.color AS category_color
      FROM generations g
      LEFT JOIN categories c ON g.category_id = c.id
      WHERE g.id = ?
    `)
    .get(id);
}

router.get('/', (req, res) => {
  const { media_type, modes, category_id, favorite, search, limit = 80 } = req.query;
  const clauses = ['g.user_id = ?'];
  const params = [req.user.id];

  if (media_type === 'image' || media_type === 'video') {
    clauses.push('g.media_type = ?');
    params.push(media_type);
  }
  if (modes && String(modes).trim()) {
    const modeList = String(modes)
      .split(',')
      .map((m) => m.trim())
      .filter((m) => ALLOWED_MODES.has(m));
    if (modeList.length > 0) {
      clauses.push(`g.mode IN (${modeList.map(() => '?').join(', ')})`);
      params.push(...modeList);
    }
  }
  if (category_id && String(category_id).trim()) {
    const cleanCat = String(category_id).trim();
    if (cleanCat === 'uncategorized') {
      clauses.push("(g.category_id IS NULL OR g.category_id = '')");
    } else {
      clauses.push('g.category_id = ?');
      params.push(cleanCat);
    }
  }
  if (favorite === 'true' || favorite === '1') {
    clauses.push('g.is_favorite = 1');
  }
  if (search && String(search).trim()) {
    clauses.push('(g.prompt LIKE ? OR g.model_name LIKE ?)');
    const kw = `%${String(search).trim()}%`;
    params.push(kw, kw);
  }

  const where = `WHERE ${clauses.join(' AND ')}`;
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 80));
  const rows = db
    .prepare(`
      SELECT g.*, c.name AS category_name, c.color AS category_color
      FROM generations g
      LEFT JOIN categories c ON g.category_id = c.id
      ${where}
      ORDER BY g.created_at DESC, g.rowid DESC
      LIMIT ?
    `)
    .all(...params, safeLimit);

  const isAdmin = req.user.role === 'admin';
  res.json({ generations: rows.map((r) => serializeGeneration(r, isAdmin)) });
});

router.get('/:id', (req, res) => {
  const row = getGenerationRowById(req.params.id);
  if (!row) return res.status(404).json({ error: '记录不存在' });
  if (row.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权访问该作品记录' });
  }
  res.json({ generation: serializeGeneration(row, req.user.role === 'admin') });
});

router.post('/', generationRateLimiter, (req, res) => {
  const {
    mode = 't2i',
    model_id,
    prompt,
    negative_prompt = '',
    aspect_ratio = '1:1',
    resolution = '',
    output_format = '',
    duration = 5,
    count = 1,
    seed = '',
    reference_image_url = '',
    main_image_url = '',
    reference_images = [],
    extra_params = {},
    idempotency_key = ''
  } = req.body || {};

  if (!ALLOWED_MODES.has(mode)) {
    return res.status(400).json({ error: '不支持的生成模式' });
  }

  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    return res.status(400).json({ error: '请输入画面描述提示词' });
  }
  if (cleanPrompt.length > MAX_PROMPT_LENGTH) {
    return res.status(400).json({ error: `提示词长度不能超过 ${MAX_PROMPT_LENGTH} 字符` });
  }

  const cleanNegPrompt = String(negative_prompt || '').trim();
  if (cleanNegPrompt.length > MAX_NEG_PROMPT_LENGTH) {
    return res.status(400).json({ error: `反向提示词长度不能超过 ${MAX_NEG_PROMPT_LENGTH} 字符` });
  }

  if (!model_id || typeof model_id !== 'string') {
    return res.status(400).json({ error: '请选择生图/生视频模型' });
  }

  const model = db.prepare(`
    SELECT m.*, p.name AS provider_name, p.provider_type, p.is_enabled AS provider_enabled
    FROM models m
    JOIN providers p ON m.provider_id = p.id
    WHERE m.id = ?
  `).get(model_id);

  if (!model) {
    return res.status(404).json({ error: '所选模型不存在' });
  }
  if (!model.is_enabled || !model.provider_enabled) {
    return res.status(400).json({ error: '所选模型或渠道当前已停用' });
  }
  if ((mode === 'ecom' || mode === 'material' || mode === 'suite' || mode === 'aplus') && model.media_type !== 'image') {
    return res.status(400).json({ error: '当前模式仅支持生图模型' });
  }
  if ((mode === 't2v' || mode === 'i2v') && model.media_type !== 'video') {
    return res.status(400).json({ error: '当前模式仅支持视频生成模型' });
  }

  const capabilities = getModelCapabilities(model);
  const maxRefs = Math.max(8, Number(capabilities.maxReferences) || 8);

  const cleanMainUrl = String(main_image_url || '').trim();
  const cleanSingleRefUrl = String(reference_image_url || '').trim();
  const sanitizedRefImages = Array.isArray(reference_images)
    ? reference_images.map((u) => String(u || '').trim()).filter(Boolean)
    : [];

  if (cleanMainUrl && !isValidReferenceUrl(cleanMainUrl)) {
    return res.status(400).json({ error: '主图地址无效或不安全，请重新上传图片' });
  }
  if (cleanSingleRefUrl && !isValidReferenceUrl(cleanSingleRefUrl)) {
    return res.status(400).json({ error: '参考图地址无效或不安全，请重新上传图片' });
  }
  for (const refUrl of sanitizedRefImages) {
    if (!isValidReferenceUrl(refUrl)) {
      return res.status(400).json({ error: '存在无效或不安全的参考图地址，请重新上传' });
    }
  }

  const totalRefCount = sanitizedRefImages.length + (cleanMainUrl ? 1 : 0);
  if (sanitizedRefImages.length > maxRefs || totalRefCount > maxRefs + (mode === 'ecom' || mode === 'material' ? 1 : 0)) {
    return res.status(400).json({ error: `该模型最多支持 ${maxRefs} 张参考图` });
  }

  if (mode === 'ecom' && !cleanMainUrl) {
    return res.status(400).json({ error: '电商主图模式请先上传 1 张产品主图' });
  }
  if (mode === 'suite' && !cleanMainUrl) {
    return res.status(400).json({ error: '一套主图模式请先上传 1 张产品照片' });
  }
  if (mode === 'aplus' && !cleanMainUrl) {
    return res.status(400).json({ error: '一套A+模式请先上传 1 张自有产品照片' });
  }
  if (mode === 'material') {
    if (!cleanMainUrl) {
      return res.status(400).json({ error: '材质替换模式请先上传产品原图（@图1）' });
    }
    if (sanitizedRefImages.length === 0) {
      return res.status(400).json({ error: '材质替换模式请先上传材质参考图（@图2）' });
    }
  }

  const cleanLastFrameUrl =
    extra_params && typeof extra_params === 'object' && extra_params.last_frame_url
      ? String(extra_params.last_frame_url).trim()
      : '';
  if (cleanLastFrameUrl && !isValidReferenceUrl(cleanLastFrameUrl)) {
    return res.status(400).json({ error: '尾帧参考图地址无效或不安全，请重新上传图片' });
  }

  // Validate aspect_ratio, resolution, output_format against model capabilities
  // Note: 'aplus' mode strictly enforces 21:9 output banner dimensions
  const cleanAspectRatio =
    mode === 'aplus' ? '21:9' : String(aspect_ratio || capabilities.defaultAspectRatio || (model.media_type === 'video' ? '16:9' : '1:1')).trim();
  if (capabilities.aspectRatios?.length && !capabilities.aspectRatios.includes(cleanAspectRatio)) {
    return res.status(400).json({
      error: `当前模型不支持画幅比例「${cleanAspectRatio}」，支持范围：${capabilities.aspectRatios.join(' / ')}`
    });
  }

  const rawRes = String(resolution || capabilities.defaultResolution || (model.media_type === 'video' ? '720P' : '1K')).trim();
  const normalizedResolution = (() => {
    const allowed = capabilities.resolutions || [];
    if (allowed.length === 0) return model.media_type === 'video' ? '720P' : '1K';
    const matched = allowed.find((r) => r.toUpperCase() === rawRes.toUpperCase());
    return matched || capabilities.defaultResolution || allowed[0];
  })();

  let rawFmt = String(output_format || capabilities.defaultFormat || (model.media_type === 'video' ? 'mp4' : 'png')).trim().toLowerCase();
  if (rawFmt === 'jpg') rawFmt = 'jpeg';
  const normalizedFormat =
    model.media_type === 'image'
      ? capabilities.formats?.includes(rawFmt)
        ? rawFmt
        : capabilities.defaultFormat || 'png'
      : 'mp4';

  const effectiveDuration = (() => {
    if (model.media_type !== 'video') return null;
    const allowedDurs = Array.isArray(capabilities.durations) && capabilities.durations.length > 0 ? capabilities.durations : [5, 8, 10];
    const reqDur = Math.round(Number(duration) || capabilities.defaultDuration || allowedDurs[0] || 5);
    return allowedDurs.includes(reqDur) ? reqDur : capabilities.defaultDuration || allowedDurs[0] || 5;
  })();

  // Idempotency / duplicate submission protection to prevent double billing
  const isAdmin = req.user.role === 'admin';
  const cleanIdempotencyKey = String(idempotency_key || req.headers['x-idempotency-key'] || '')
    .trim()
    .slice(0, 80);

  if (cleanIdempotencyKey) {
    const existingByKey = db
      .prepare('SELECT * FROM generations WHERE user_id = ? AND idempotency_key LIKE ? ORDER BY rowid ASC')
      .all(req.user.id, `${cleanIdempotencyKey}%`);
    if (existingByKey.length > 0) {
      return res.status(200).json({
        deduplicated: true,
        generations: existingByKey.map((r) => serializeGeneration(r, isAdmin))
      });
    }
  } else {
    // Short-window in-flight dedup guard (6 seconds) for identical payloads when client didn't send idempotency_key
    const recentIdentical = db
      .prepare(`
        SELECT * FROM generations
        WHERE user_id = ?
          AND model_id = ?
          AND mode = ?
          AND prompt = ?
          AND aspect_ratio = ?
          AND resolution = ?
          AND output_format = ?
          AND main_image_url = ?
          AND reference_images = ?
          AND status IN ('queued', 'running')
          AND created_at >= datetime('now', '-6 seconds')
        ORDER BY created_at DESC
        LIMIT 1
      `)
      .get(
        req.user.id,
        model.id,
        mode,
        cleanPrompt,
        cleanAspectRatio,
        normalizedResolution,
        normalizedFormat,
        cleanMainUrl,
        JSON.stringify(sanitizedRefImages)
      );

    if (recentIdentical) {
      return res.status(200).json({
        deduplicated: true,
        generations: [serializeGeneration(recentIdentical, isAdmin)]
      });
    }
  }

  const mediaType = model.media_type;
  const safeCount = mediaType === 'video' ? 1 : Math.max(1, Math.min(4, Number(count) || 1));
  const dims =
    mediaType === 'image'
      ? computeOutputDimensions(cleanAspectRatio, normalizedResolution)
      : aspectRatioToSize(cleanAspectRatio);
  const batchId = `batch-${crypto.randomBytes(4).toString('hex')}`;

  // Authoritative server-side credit calculation (1 Yuan = 100 Credits)
  // Regular users ('user') MUST have sufficient credits; Admins are exempt from deduction.
  const quote = calculateGenerationCredits(model, normalizedResolution || '1K', safeCount, effectiveDuration || 5);
  const perJobCredits = isAdmin ? 0 : quote.unitCredits;
  const totalCreditsRequired = isAdmin ? 0 : quote.totalCredits;

  if (!isAdmin && totalCreditsRequired > 0) {
    const currentBalance = getUserCredits(req.user.id);
    if (currentBalance < totalCreditsRequired) {
      return res.status(402).json({
        code: 'INSUFFICIENT_CREDITS',
        required_credits: totalCreditsRequired,
        current_credits: currentBalance,
        error: `积分不足：本次调用 ${model.display_name}${normalizedResolution ? ` (${normalizedResolution})` : ''}${mediaType === 'video' && effectiveDuration ? ` · ${effectiveDuration}秒` : ''}${safeCount > 1 ? ` × ${safeCount} 张` : ''} 需要 ${totalCreditsRequired} 积分，当前余额仅剩 ${currentBalance} 积分，请前往个人中心查看或联系管理员充值`
      });
    }
  }

  const safeExtraParams =
    extra_params && typeof extra_params === 'object' && !Array.isArray(extra_params)
      ? {
          ...(extra_params.quality ? { quality: String(extra_params.quality) } : {}),
          ...(extra_params.background ? { background: String(extra_params.background) } : {}),
          ...(extra_params.thinking_level ? { thinking_level: String(extra_params.thinking_level) } : {}),
          ...(cleanLastFrameUrl ? { last_frame_url: cleanLastFrameUrl } : {}),
          ...(extra_params.slot_name ? { slot_name: String(extra_params.slot_name).slice(0, 60) } : {}),
          ...(Number.isFinite(Number(extra_params.slot_index))
            ? { slot_index: Math.max(1, Math.min(8, Math.round(Number(extra_params.slot_index)))) }
            : {})
        }
      : {};

  const insertStmt = db.prepare(`
    INSERT INTO generations (
      id, user_id, batch_id, mode, media_type, status, progress, remote_status,
      provider_id, provider_name, model_id, model_name, model_key,
      prompt, negative_prompt, aspect_ratio, resolution, output_format, size, duration, seed,
      reference_image_url, main_image_url, reference_images, extra_params, width, height, idempotency_key,
      credits_cost, credits_refunded, started_at_ms, duration_ms
    )
    VALUES (?, ?, ?, ?, ?, 'queued', 0, '排队中...', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL)
  `);

  const createdJobs = [];
  const chargedJobIds = [];
  const startedAtMs = Date.now();

  for (let i = 0; i < safeCount; i++) {
    const jobId = `gen-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const effectiveSeed =
      seed && !Number.isNaN(Number(seed)) ? String(Number(seed) + i) : String(seed || '');
    const slotIdempotency = cleanIdempotencyKey
      ? safeCount > 1
        ? `${cleanIdempotencyKey}#${i}`
        : cleanIdempotencyKey
      : '';

    // Atomically deduct credits per job right before inserting & queueing
    if (!isAdmin && perJobCredits > 0) {
      const charge = chargeUserCredits({
        userId: req.user.id,
        amount: perJobCredits,
        modelId: model.id,
        modelName: model.display_name,
        resolution: normalizedResolution || '1K',
        mode,
        generationId: jobId,
        note: `${model.display_name}${normalizedResolution ? ` · ${normalizedResolution}` : ''} 生图扣费`
      });
      if (!charge.ok) {
        // Roll back any earlier slots charged in the same batch so partial batch never leaks credits
        for (const prevId of chargedJobIds) {
          refundGenerationCredits(prevId, '批量提交余额不足自动回退');
          db.prepare('DELETE FROM generations WHERE id = ?').run(prevId);
        }
        return res.status(402).json({
          code: 'INSUFFICIENT_CREDITS',
          required_credits: totalCreditsRequired,
          current_credits: charge.balance,
          error: `积分不足：本次需要 ${totalCreditsRequired} 积分，当前剩余 ${charge.balance} 积分`
        });
      }
      chargedJobIds.push(jobId);
    }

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
      cleanPrompt,
      cleanNegPrompt,
      cleanAspectRatio,
      normalizedResolution,
      normalizedFormat,
      dims.size,
      effectiveDuration,
      effectiveSeed,
      cleanSingleRefUrl,
      cleanMainUrl,
      JSON.stringify(sanitizedRefImages),
      JSON.stringify(safeExtraParams),
      dims.width,
      dims.height,
      slotIdempotency,
      perJobCredits,
      startedAtMs
    );

    const row = db.prepare('SELECT * FROM generations WHERE id = ?').get(jobId);
    createdJobs.push(serializeGeneration(row, isAdmin));
  }

  for (const job of createdJobs) {
    enqueueGenerationJob(job.id);
  }

  const remainingCredits = getUserCredits(req.user.id);

  writeAuditLog({
    level: 'info',
    category: 'generation',
    action: 'generation_created',
    req,
    targetType: 'batch',
    targetId: batchId,
    details: {
      model: model.display_name,
      mode,
      count: safeCount,
      aspect_ratio: cleanAspectRatio,
      resolution: normalizedResolution,
      output_format: normalizedFormat,
      ref_count: totalRefCount,
      credits_charged: totalCreditsRequired,
      credits_remaining: remainingCredits
    }
  });

  res.status(201).json({
    generations: createdJobs,
    credits_charged: totalCreditsRequired,
    user_credits: remainingCredits
  });
});

router.post('/:id/retry', generationRateLimiter, (req, res) => {
  const existing = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '记录不存在' });
  if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权操作他人作品' });
  }
  if (existing.status === 'queued' || existing.status === 'running') {
    return res.status(409).json({ error: '该任务正在排队或执行中，请勿重复提交以免重复扣费' });
  }

  const isAdmin = req.user.role === 'admin';
  const model = db
    .prepare(`
      SELECT m.*, p.provider_type
      FROM models m
      JOIN providers p ON m.provider_id = p.id
      WHERE m.id = ?
    `)
    .get(existing.model_id);

  const retryQuote = calculateGenerationCredits(
    model,
    existing.resolution || (existing.media_type === 'video' ? '720P' : '1K'),
    1,
    existing.duration || 5
  );
  const retryCost = isAdmin ? 0 : retryQuote.unitCredits;

  if (!isAdmin && retryCost > 0) {
    const charge = chargeUserCredits({
      userId: req.user.id,
      amount: retryCost,
      modelId: existing.model_id,
      modelName: existing.model_name,
      resolution: existing.resolution || '1K',
      mode: existing.mode,
      generationId: existing.id,
      note: `${existing.model_name}${existing.resolution ? ` · ${existing.resolution}` : ''} 重新生成扣费`
    });
    if (!charge.ok) {
      return res.status(402).json({
        code: 'INSUFFICIENT_CREDITS',
        required_credits: retryCost,
        current_credits: charge.balance,
        error: `积分不足：重新生成需要 ${retryCost} 积分，当前剩余 ${charge.balance} 积分`
      });
    }
  }

  // Clear previous remote_task_id only on explicit manual retry of a finished/failed task
  db.prepare(`
    UPDATE generations
    SET status = 'queued',
        progress = 0,
        remote_task_id = '',
        remote_status = '重新排队中...',
        error_message = '',
        credits_cost = ?,
        credits_refunded = 0,
        started_at_ms = ?,
        duration_ms = NULL,
        retry_count = retry_count + 1,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(retryCost, Date.now(), req.params.id);

  enqueueGenerationJob(req.params.id);

  const updated = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  res.json({
    generation: serializeGeneration(updated, isAdmin),
    credits_charged: retryCost,
    user_credits: getUserCredits(req.user.id)
  });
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
  const updated = getGenerationRowById(req.params.id);
  res.json({ generation: serializeGeneration(updated, req.user.role === 'admin') });
});

router.patch('/:id/category', (req, res) => {
  const existing = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '记录不存在' });
  if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权操作他人作品' });
  }

  const rawCatId = req.body?.category_id;
  let nextCategoryId = null;
  if (rawCatId && String(rawCatId).trim()) {
    const cleanId = String(rawCatId).trim();
    const cat = db.prepare('SELECT id, user_id FROM categories WHERE id = ?').get(cleanId);
    if (!cat || cat.user_id !== req.user.id) {
      return res.status(404).json({ error: '所选分类不存在' });
    }
    nextCategoryId = cat.id;
  }

  db.prepare("UPDATE generations SET category_id = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextCategoryId,
    req.params.id
  );
  const updated = getGenerationRowById(req.params.id);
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
