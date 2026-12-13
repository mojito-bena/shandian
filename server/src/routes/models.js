import { Router } from 'express';
import crypto from 'node:crypto';
import { db, safeJsonParse } from '../db.js';
import { ADAPTER_METADATA } from '../adapters/index.js';
import { isScapiConfigured } from '../adapters/scapiAdapter.js';
import { getModelCapabilities, getModelPricing } from '../config/scapiModels.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const router = Router();

function computeProviderHasKey(row) {
  if (row.provider_type === 'scapi-env') {
    return isScapiConfigured();
  }
  return Boolean(row.provider_api_key);
}

function serializeModelForAdmin(row) {
  return {
    id: row.id,
    provider_id: row.provider_id,
    provider_name: row.provider_name || '',
    provider_type: row.provider_type || '',
    provider_has_key: computeProviderHasKey(row),
    display_name: row.display_name,
    model_key: row.model_key,
    media_type: row.media_type,
    adapter_type: row.adapter_type,
    supports_reference: Boolean(row.supports_reference),
    description: row.description,
    capabilities: getModelCapabilities(row),
    pricing: getModelPricing(row),
    config: safeJsonParse(row.config_json, {}),
    is_enabled: Boolean(row.is_enabled),
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

// Sanitized model projection for regular users (no server/provider/key/endpoint metadata exposed)
function serializeModelForUser(row) {
  return {
    id: row.id,
    provider_id: '',
    provider_name: row.provider_type === 'mock' ? '内置演示' : row.provider_type === 'scapi-env' ? 'SCAPI 引擎' : '云端模型',
    provider_type: row.provider_type === 'mock' ? 'mock' : 'cloud',
    provider_has_key: computeProviderHasKey(row),
    display_name: row.display_name,
    model_key: '',
    media_type: row.media_type,
    adapter_type: row.adapter_type,
    supports_reference: Boolean(row.supports_reference),
    description: row.description,
    capabilities: getModelCapabilities(row),
    pricing: getModelPricing(row),
    config: {},
    is_enabled: Boolean(row.is_enabled),
    sort_order: row.sort_order
  };
}

router.get('/', requireAuth, (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const rows = db
    .prepare(`
      SELECT m.*, p.name AS provider_name, p.provider_type, p.api_key AS provider_api_key, p.is_enabled AS provider_enabled
      FROM models m
      JOIN providers p ON m.provider_id = p.id
      ${isAdmin ? '' : 'WHERE m.is_enabled = 1 AND p.is_enabled = 1'}
      ORDER BY m.sort_order ASC, m.created_at ASC
    `)
    .all();

  res.json({
    models: rows.map(isAdmin ? serializeModelForAdmin : serializeModelForUser),
    adapters: isAdmin ? ADAPTER_METADATA : []
  });
});

router.post('/', requireAuth, requireAdmin, (req, res) => {
  const {
    provider_id,
    display_name,
    model_key,
    media_type = 'image',
    adapter_type = 'openai-images',
    supports_reference = true,
    description = '',
    config = {},
    sort_order = 100
  } = req.body || {};

  if (!provider_id || !display_name?.trim() || !model_key?.trim()) {
    return res.status(400).json({ error: '中转站渠道、显示名称与模型标识 (model_key) 均不能为空' });
  }

  const provider = db.prepare('SELECT id FROM providers WHERE id = ?').get(provider_id);
  if (!provider) {
    return res.status(404).json({ error: '所选的中转站渠道不存在' });
  }

  const id = `model-${crypto.randomBytes(5).toString('hex')}`;
  db.prepare(`
    INSERT INTO models (id, provider_id, display_name, model_key, media_type, adapter_type, supports_reference, description, config_json, is_enabled, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    id,
    provider_id,
    display_name.trim(),
    model_key.trim(),
    media_type,
    adapter_type,
    supports_reference ? 1 : 0,
    String(description || '').trim(),
    JSON.stringify(config || {}),
    Number(sort_order) || 100
  );

  const created = db
    .prepare(`
      SELECT m.*, p.name AS provider_name, p.provider_type, p.api_key AS provider_api_key
      FROM models m
      JOIN providers p ON m.provider_id = p.id
      WHERE m.id = ?
    `)
    .get(id);

  writeAuditLog({
    level: 'info',
    category: 'model',
    action: 'model_created',
    req,
    targetType: 'model',
    targetId: id,
    details: { display_name: created.display_name, model_key: created.model_key }
  });

  res.status(201).json({ model: serializeModelForAdmin(created) });
});

router.put('/:id', requireAuth, requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM models WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '模型配置不存在' });
  }

  const {
    provider_id = existing.provider_id,
    display_name = existing.display_name,
    model_key = existing.model_key,
    media_type = existing.media_type,
    adapter_type = existing.adapter_type,
    supports_reference = Boolean(existing.supports_reference),
    description = existing.description,
    config,
    is_enabled = Boolean(existing.is_enabled),
    sort_order = existing.sort_order
  } = req.body || {};

  const nextConfig =
    config !== undefined ? JSON.stringify(config || {}) : existing.config_json;

  db.prepare(`
    UPDATE models
    SET provider_id = ?, display_name = ?, model_key = ?, media_type = ?, adapter_type = ?,
        supports_reference = ?, description = ?, config_json = ?, is_enabled = ?, sort_order = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    provider_id,
    String(display_name).trim(),
    String(model_key).trim(),
    media_type,
    adapter_type,
    supports_reference ? 1 : 0,
    String(description || '').trim(),
    nextConfig,
    is_enabled ? 1 : 0,
    Number(sort_order) || 100,
    req.params.id
  );

  const updated = db
    .prepare(`
      SELECT m.*, p.name AS provider_name, p.provider_type, p.api_key AS provider_api_key
      FROM models m
      JOIN providers p ON m.provider_id = p.id
      WHERE m.id = ?
    `)
    .get(req.params.id);

  writeAuditLog({
    level: 'info',
    category: 'model',
    action: 'model_updated',
    req,
    targetType: 'model',
    targetId: req.params.id,
    details: { display_name: updated.display_name, is_enabled: Boolean(updated.is_enabled) }
  });

  res.json({ model: serializeModelForAdmin(updated) });
});

router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM models WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '模型配置不存在' });
  }
  db.prepare('DELETE FROM models WHERE id = ?').run(req.params.id);
  writeAuditLog({
    level: 'security',
    category: 'model',
    action: 'model_deleted',
    req,
    targetType: 'model',
    targetId: req.params.id,
    details: { display_name: existing.display_name }
  });
  res.json({ ok: true });
});

export default router;
