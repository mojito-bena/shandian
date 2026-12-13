import { Router } from 'express';
import crypto from 'node:crypto';
import { db, safeJsonParse } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { decryptSecret, encryptSecret, sanitizeLogText } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';
import { joinUrl } from '../utils/media.js';
import { isScapiConfigured, testScapiConnection } from '../adapters/scapiAdapter.js';
import { getPublicMediaStatus } from '../utils/publicMedia.js';

const router = Router();

// Strictly Admin-only: regular users cannot view, edit, delete, or test API keys/providers
router.use(requireAuth, requireAdmin);

function serializeProvider(row) {
  const isScapiEnv = row.provider_type === 'scapi-env';
  const hasKey = isScapiEnv ? isScapiConfigured() : Boolean(row.api_key);
  let apiKeyMasked = '未配置';
  if (row.provider_type === 'mock') {
    apiKeyMasked = '本地演示';
  } else if (isScapiEnv) {
    apiKeyMasked = hasKey ? '环境变量 SCAPI_API_KEY 已配置' : '未配置环境变量 SCAPI_API_KEY';
  } else if (hasKey) {
    apiKeyMasked = '已配置';
  }

  return {
    id: row.id,
    name: row.name,
    base_url: row.base_url,
    provider_type: row.provider_type,
    has_api_key: hasKey,
    // Never echo full or partial API key back to browser — status only
    api_key_masked: apiKeyMasked,
    public_media_status: isScapiEnv ? getPublicMediaStatus() : undefined,
    custom_headers: safeJsonParse(row.custom_headers, {}),
    is_enabled: Boolean(row.is_enabled),
    is_builtin: Boolean(row.is_builtin),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

router.get('/', (_req, res) => {
  const rows = db.prepare('SELECT * FROM providers ORDER BY is_builtin DESC, created_at ASC').all();
  res.json({ providers: rows.map(serializeProvider) });
});

router.post('/', (req, res) => {
  const { name, base_url, api_key = '', provider_type = 'openai-compatible', custom_headers = {} } = req.body || {};
  if (!name?.trim() || !base_url?.trim()) {
    return res.status(400).json({ error: '渠道名称和 Base URL 不能为空' });
  }

  const id = `provider-${crypto.randomBytes(5).toString('hex')}`;
  const encryptedKey = String(api_key).trim() ? encryptSecret(String(api_key).trim()) : '';

  db.prepare(`
    INSERT INTO providers (id, name, base_url, api_key, provider_type, custom_headers, is_enabled, is_builtin)
    VALUES (?, ?, ?, ?, ?, ?, 1, 0)
  `).run(
    id,
    name.trim(),
    base_url.trim().replace(/\/+$/, ''),
    encryptedKey,
    provider_type,
    JSON.stringify(custom_headers || {})
  );

  const created = db.prepare('SELECT * FROM providers WHERE id = ?').get(id);
  writeAuditLog({
    level: 'security',
    category: 'provider',
    action: 'provider_created',
    req,
    targetType: 'provider',
    targetId: id,
    details: { name: created.name, has_api_key: Boolean(encryptedKey) }
  });

  res.status(201).json({ provider: serializeProvider(created) });
});

router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM providers WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '中转站渠道不存在' });
  }

  const {
    name = existing.name,
    base_url = existing.base_url,
    api_key,
    clear_api_key = false,
    provider_type = existing.provider_type,
    custom_headers,
    is_enabled = Boolean(existing.is_enabled)
  } = req.body || {};

  let nextApiKey = existing.api_key;
  let keyChanged = false;
  if (existing.provider_type === 'scapi-env') {
    // SCAPI API key is strictly managed via server environment variable SCAPI_API_KEY
    nextApiKey = '';
  } else if (clear_api_key) {
    nextApiKey = '';
    keyChanged = true;
  } else if (typeof api_key === 'string' && api_key.trim() !== '') {
    nextApiKey = encryptSecret(api_key.trim());
    keyChanged = true;
  } else if (nextApiKey && !nextApiKey.startsWith('enc:v1:') && nextApiKey !== 'demo-mode') {
    // Opportunistically encrypt legacy plaintext key at rest
    nextApiKey = encryptSecret(nextApiKey);
  }

  const nextHeaders =
    custom_headers !== undefined
      ? JSON.stringify(custom_headers || {})
      : existing.custom_headers;

  db.prepare(`
    UPDATE providers
    SET name = ?, base_url = ?, api_key = ?, provider_type = ?, custom_headers = ?, is_enabled = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    String(name).trim(),
    String(base_url).trim().replace(/\/+$/, ''),
    nextApiKey,
    provider_type,
    nextHeaders,
    is_enabled ? 1 : 0,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM providers WHERE id = ?').get(req.params.id);
  writeAuditLog({
    level: 'security',
    category: 'provider',
    action: 'provider_updated',
    req,
    targetType: 'provider',
    targetId: req.params.id,
    details: { name: updated.name, key_updated: keyChanged }
  });

  res.json({ provider: serializeProvider(updated) });
});

router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM providers WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '中转站渠道不存在' });
  }
  if (existing.is_builtin) {
    return res.status(400).json({ error: '内置系统渠道不可删除' });
  }
  db.prepare('DELETE FROM providers WHERE id = ?').run(req.params.id);
  writeAuditLog({
    level: 'security',
    category: 'provider',
    action: 'provider_deleted',
    req,
    targetType: 'provider',
    targetId: req.params.id,
    details: { name: existing.name }
  });
  res.json({ ok: true });
});

router.post('/:id/test', async (req, res) => {
  const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(req.params.id);
  if (!provider) {
    return res.status(404).json({ error: '中转站渠道不存在' });
  }
  if (provider.provider_type === 'mock') {
    return res.json({
      ok: true,
      message: '本地演示引擎运行正常',
      remote_models: ['demo-image-v1', 'demo-video-v1']
    });
  }
  if (provider.provider_type === 'scapi-env') {
    const result = await testScapiConnection(provider);
    writeAuditLog({
      level: result.ok ? 'info' : 'warn',
      category: 'provider',
      action: result.ok ? 'scapi_test_succeeded' : 'scapi_test_failed',
      req,
      targetType: 'provider',
      targetId: provider.id,
      details: { latency_ms: result.latency_ms || 0, ok: result.ok, error: result.error || '' }
    });
    return res.status(result.ok ? 200 : 502).json(result);
  }

  const plainApiKey = decryptSecret(provider.api_key);
  if (!plainApiKey) {
    return res.status(400).json({ ok: false, error: '该渠道尚未填写 API Key' });
  }

  const start = Date.now();
  try {
    const url = joinUrl(provider.base_url, '/v1/models');
    const customHeaders = safeJsonParse(provider.custom_headers, {});
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${plainApiKey}`,
        ...customHeaders
      },
      signal: AbortSignal.timeout(12000)
    });

    const latencyMs = Date.now() - start;
    const text = await resp.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // ignore non-json
    }

    if (!resp.ok) {
      const msg = sanitizeLogText(json?.error?.message || json?.message || text.slice(0, 180));
      writeAuditLog({
        level: 'warn',
        category: 'provider',
        action: 'provider_test_failed',
        req,
        targetType: 'provider',
        targetId: provider.id,
        details: { status: resp.status, error: msg }
      });
      return res.status(502).json({
        ok: false,
        latency_ms: latencyMs,
        error: `连接失败 (${resp.status}): ${msg}`
      });
    }

    const modelList = Array.isArray(json?.data)
      ? json.data.map((m) => m.id).filter(Boolean).slice(0, 200)
      : [];

    writeAuditLog({
      level: 'info',
      category: 'provider',
      action: 'provider_test_succeeded',
      req,
      targetType: 'provider',
      targetId: provider.id,
      details: { latency_ms: latencyMs, models_found: modelList.length }
    });

    res.json({
      ok: true,
      latency_ms: latencyMs,
      message: `连接成功 (${latencyMs}ms)，拉取到 ${modelList.length} 个模型`,
      remote_models: modelList
    });
  } catch (err) {
    const safeMsg = sanitizeLogText(err?.message || '未知网络错误');
    writeAuditLog({
      level: 'warn',
      category: 'provider',
      action: 'provider_test_error',
      req,
      targetType: 'provider',
      targetId: provider.id,
      details: { error: safeMsg }
    });
    res.status(502).json({
      ok: false,
      error: `网络请求失败：${safeMsg}`
    });
  }
});

export default router;
