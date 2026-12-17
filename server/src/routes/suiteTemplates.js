import { Router } from 'express';
import crypto from 'node:crypto';
import { db, safeJsonParse } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

const SUITE_SLOT_COUNT = 8;
const MAX_APLUS_SLOT_COUNT = 8;
const LOCKED_OFFICIAL_TEMPLATE_IDS = new Set(['aplus-tpl-outdoor-luxury', 'suite-tpl-outdoor-luxury']);

function isLockedOfficialTemplate(row) {
  return Boolean(row && LOCKED_OFFICIAL_TEMPLATE_IDS.has(row.id));
}

function isValidLocalMediaUrl(url) {
  if (!url) return true;
  const clean = String(url).trim();
  if (!clean) return true;
  if (clean.length > 1024 || clean.includes('..') || clean.includes('\\')) return false;
  return clean.startsWith('/media/uploads/') || clean.startsWith('/media/outputs/');
}

function normalizeMainSlots(rawSlots) {
  const arr = Array.isArray(rawSlots) ? rawSlots : [];
  const normalized = [];
  for (let i = 0; i < SUITE_SLOT_COUNT; i++) {
    const item = arr[i] && typeof arr[i] === 'object' ? arr[i] : {};
    const name = String(item.name || '').trim().slice(0, 48) || `主附图 #${i + 1}`;
    const prompt = String(item.prompt || '').trim().slice(0, 4000);
    normalized.push({ name, prompt });
  }
  return normalized;
}

function normalizeAplusSlots(rawSlots) {
  const arr = Array.isArray(rawSlots) ? rawSlots : [];
  if (arr.length === 0) return [];
  const count = Math.max(1, Math.min(MAX_APLUS_SLOT_COUNT, arr.length));
  const normalized = [];
  for (let i = 0; i < count; i++) {
    const item = arr[i] && typeof arr[i] === 'object' ? arr[i] : {};
    const name = String(item.name || '').trim().slice(0, 48) || `A+模块 #${i + 1}`;
    const prompt = String(item.prompt || '').trim().slice(0, 4000);
    normalized.push({ name, prompt });
  }
  return normalized;
}

function resolveTemplateType(row) {
  if (row.template_type === 'aplus') return 'aplus';
  if (row.template_type === 'suite') return 'suite';
  const aplusArr = safeJsonParse(row.aplus_slots_json, []);
  const mainArr = safeJsonParse(row.slots_json, []);
  const hasMain = Array.isArray(mainArr) && mainArr.some((s) => s?.prompt);
  const hasAplus = Array.isArray(aplusArr) && aplusArr.some((s) => s?.prompt);
  if (hasAplus && !hasMain) return 'aplus';
  return 'suite';
}

function serializeTemplate(row, currentUser) {
  const isOwner = Boolean(row.user_id && row.user_id === currentUser.id);
  const isAdmin = currentUser.role === 'admin';
  const isSystem = Boolean(row.is_system);
  const isLocked = isLockedOfficialTemplate(row);
  const templateType = resolveTemplateType(row);
  const slots = normalizeMainSlots(safeJsonParse(row.slots_json, []));
  const aplusSlots = normalizeAplusSlots(safeJsonParse(row.aplus_slots_json, []));
  return {
    id: row.id,
    user_id: row.user_id || null,
    template_type: templateType,
    name: row.name,
    badge: row.badge || '',
    category: row.category || '通用爆款',
    cover_url: row.cover_url || '',
    description: row.description || '',
    slots,
    aplus_slots: aplusSlots,
    is_system: isSystem,
    is_locked: isLocked,
    is_owner: isOwner,
    can_edit: isLocked ? false : isOwner || isAdmin,
    can_delete: isLocked ? false : isOwner || (isAdmin && !isSystem),
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

// List system presets + current user's own saved templates (optional ?type=suite|aplus filter)
router.get('/', (req, res) => {
  const reqType = req.query.type === 'aplus' ? 'aplus' : req.query.type === 'suite' ? 'suite' : '';
  const rows = db
    .prepare(`
      SELECT *
      FROM suite_templates
      WHERE is_system = 1 OR user_id = ?
      ORDER BY is_system DESC, sort_order ASC, updated_at DESC
    `)
    .all(req.user.id);

  let serialized = rows.map((r) => serializeTemplate(r, req.user));
  if (reqType) {
    serialized = serialized.filter((t) => t.template_type === reqType);
  }

  res.json({
    templates: serialized
  });
});

// Create a new user-owned template (strictly separated into 'suite' 主图模板 or 'aplus' A+模板)
router.post('/', (req, res) => {
  const {
    template_type,
    name,
    badge = '',
    category = '通用爆款',
    cover_url = '',
    description = '',
    slots = [],
    aplus_slots = []
  } = req.body || {};

  const cleanName = String(name || '').trim().slice(0, 60);
  if (!cleanName) {
    return res.status(400).json({ error: '请输入模板名称' });
  }

  const cleanCoverUrl = String(cover_url || '').trim();
  if (!isValidLocalMediaUrl(cleanCoverUrl)) {
    return res.status(400).json({ error: '封面图片地址无效，请重新上传封面图片' });
  }

  const cleanType =
    template_type === 'aplus' || (template_type !== 'suite' && Array.isArray(aplus_slots) && aplus_slots.length > 0 && (!Array.isArray(slots) || slots.length === 0))
      ? 'aplus'
      : 'suite';

  const normalizedSlots = cleanType === 'suite' ? normalizeMainSlots(slots) : [];
  const normalizedAplusSlots = cleanType === 'aplus' ? normalizeAplusSlots(aplus_slots) : [];

  const hasValidPrompt =
    cleanType === 'suite'
      ? normalizedSlots.some((s) => s.prompt.length > 0)
      : normalizedAplusSlots.some((s) => s.prompt.length > 0);

  if (!hasValidPrompt) {
    return res.status(400).json({
      error: cleanType === 'aplus' ? '请至少为一个 A+ 模块填写提示词' : '请至少为一个主图窗口填写提示词'
    });
  }

  const prefix = cleanType === 'aplus' ? 'aplus-tpl' : 'suite-tpl';
  const id = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const cleanBadge =
    String(badge || '').trim().slice(0, 16) || (cleanType === 'aplus' ? '我的A+模板' : '我的主图模板');
  const cleanCategory = String(category || '').trim().slice(0, 24) || '通用爆款';
  const cleanDesc = String(description || '').trim().slice(0, 240);

  db.prepare(`
    INSERT INTO suite_templates (
      id, user_id, template_type, name, badge, category, cover_url, description, slots_json, aplus_slots_json, is_system, sort_order
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 50)
  `).run(
    id,
    req.user.id,
    cleanType,
    cleanName,
    cleanBadge,
    cleanCategory,
    cleanCoverUrl,
    cleanDesc,
    JSON.stringify(normalizedSlots),
    JSON.stringify(normalizedAplusSlots)
  );

  const created = db.prepare('SELECT * FROM suite_templates WHERE id = ?').get(id);

  writeAuditLog({
    level: 'info',
    category: 'suite_template',
    action: 'suite_template_created',
    req,
    targetType: 'suite_template',
    targetId: id,
    details: { name: cleanName, template_type: cleanType, category: cleanCategory }
  });

  res.status(201).json({ template: serializeTemplate(created, req.user) });
});

// Update an existing template
router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM suite_templates WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '模板不存在' });
  }

  if (isLockedOfficialTemplate(existing)) {
    return res.status(403).json({ error: '该模板为官方锁定模板，不可修改' });
  }

  const isOwner = Boolean(existing.user_id && existing.user_id === req.user.id);
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    return res.status(403).json({ error: '系统预设模板不可直接覆盖，请点击「另存为我的模板」保存修改' });
  }

  const { template_type, name, badge, category, cover_url, description, slots, aplus_slots } = req.body || {};
  const nextType =
    template_type === 'aplus' || template_type === 'suite' ? template_type : resolveTemplateType(existing);
  const nextName = name !== undefined ? String(name).trim().slice(0, 60) : existing.name;
  if (!nextName) {
    return res.status(400).json({ error: '模板名称不能为空' });
  }

  const nextCoverUrl =
    cover_url !== undefined ? String(cover_url || '').trim() : existing.cover_url || '';
  if (!isValidLocalMediaUrl(nextCoverUrl)) {
    return res.status(400).json({ error: '封面图片地址无效，请重新上传封面图片' });
  }

  const nextBadge = badge !== undefined ? String(badge).trim().slice(0, 16) : existing.badge;
  const nextCategory =
    category !== undefined ? String(category).trim().slice(0, 24) || '通用爆款' : existing.category || '通用爆款';
  const nextDesc = description !== undefined ? String(description).trim().slice(0, 240) : existing.description;
  const nextSlotsJson =
    slots !== undefined ? JSON.stringify(normalizeMainSlots(slots)) : existing.slots_json;
  const nextAplusSlotsJson =
    aplus_slots !== undefined
      ? JSON.stringify(normalizeAplusSlots(aplus_slots))
      : existing.aplus_slots_json || '[]';

  db.prepare(`
    UPDATE suite_templates
    SET template_type = ?, name = ?, badge = ?, category = ?, cover_url = ?, description = ?, slots_json = ?, aplus_slots_json = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nextType,
    nextName,
    nextBadge,
    nextCategory,
    nextCoverUrl,
    nextDesc,
    nextSlotsJson,
    nextAplusSlotsJson,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM suite_templates WHERE id = ?').get(req.params.id);

  writeAuditLog({
    level: 'info',
    category: 'suite_template',
    action: 'suite_template_updated',
    req,
    targetType: 'suite_template',
    targetId: req.params.id,
    details: { name: nextName, template_type: nextType }
  });

  res.json({ template: serializeTemplate(updated, req.user) });
});

// Delete a user-owned template
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM suite_templates WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '模板不存在' });
  }

  if (isLockedOfficialTemplate(existing)) {
    return res.status(403).json({ error: '该模板为官方锁定模板，不可修改' });
  }

  const isOwner = Boolean(existing.user_id && existing.user_id === req.user.id);
  const isAdmin = req.user.role === 'admin';
  if (isLockedOfficialTemplate(existing) || existing.is_system) {
    return res.status(403).json({ error: '官方模板不可删除' });
  }
  if (!isOwner && !isAdmin) {
    return res.status(403).json({ error: '无权删除他人创建的模板' });
  }

  db.prepare('DELETE FROM suite_templates WHERE id = ?').run(req.params.id);

  writeAuditLog({
    level: 'info',
    category: 'suite_template',
    action: 'suite_template_deleted',
    req,
    targetType: 'suite_template',
    targetId: req.params.id,
    details: { name: existing.name }
  });

  res.json({ ok: true });
});

export default router;
