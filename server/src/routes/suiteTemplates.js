import { Router } from 'express';
import crypto from 'node:crypto';
import { db, safeJsonParse } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

const SUITE_SLOT_COUNT = 8;

function normalizeSlots(rawSlots) {
  const arr = Array.isArray(rawSlots) ? rawSlots : [];
  const normalized = [];
  for (let i = 0; i < SUITE_SLOT_COUNT; i++) {
    const item = arr[i] && typeof arr[i] === 'object' ? arr[i] : {};
    const name = String(item.name || '').trim().slice(0, 40) || `主附图 #${i + 1}`;
    const prompt = String(item.prompt || '').trim().slice(0, 4000);
    normalized.push({ name, prompt });
  }
  return normalized;
}

function serializeTemplate(row, currentUser) {
  const isOwner = Boolean(row.user_id && row.user_id === currentUser.id);
  const isAdmin = currentUser.role === 'admin';
  const isSystem = Boolean(row.is_system);
  return {
    id: row.id,
    user_id: row.user_id || null,
    name: row.name,
    badge: row.badge || '',
    description: row.description || '',
    slots: normalizeSlots(safeJsonParse(row.slots_json, [])),
    is_system: isSystem,
    is_owner: isOwner,
    can_edit: isOwner || isAdmin,
    can_delete: isOwner || (isAdmin && !isSystem),
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

// List system presets + current user's own saved suite templates
router.get('/', (req, res) => {
  const rows = db
    .prepare(`
      SELECT *
      FROM suite_templates
      WHERE is_system = 1 OR user_id = ?
      ORDER BY is_system DESC, sort_order ASC, updated_at DESC
    `)
    .all(req.user.id);

  res.json({
    templates: rows.map((r) => serializeTemplate(r, req.user))
  });
});

// Create a new user-owned 8-slot template
router.post('/', (req, res) => {
  const { name, badge = '', description = '', slots = [] } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 60);
  if (!cleanName) {
    return res.status(400).json({ error: '请输入模板名称' });
  }

  const normalizedSlots = normalizeSlots(slots);
  const hasAnyPrompt = normalizedSlots.some((s) => s.prompt.length > 0);
  if (!hasAnyPrompt) {
    return res.status(400).json({ error: '请至少为一个窗口填写提示词后再创建模板' });
  }

  const id = `suite-tpl-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const cleanBadge = String(badge || '').trim().slice(0, 16) || '我的模板';
  const cleanDesc = String(description || '').trim().slice(0, 200);

  db.prepare(`
    INSERT INTO suite_templates (id, user_id, name, badge, description, slots_json, is_system, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, 0, 50)
  `).run(id, req.user.id, cleanName, cleanBadge, cleanDesc, JSON.stringify(normalizedSlots));

  const created = db.prepare('SELECT * FROM suite_templates WHERE id = ?').get(id);

  writeAuditLog({
    level: 'info',
    category: 'suite_template',
    action: 'suite_template_created',
    req,
    targetType: 'suite_template',
    targetId: id,
    details: { name: cleanName }
  });

  res.status(201).json({ template: serializeTemplate(created, req.user) });
});

// Update / overwrite an existing template (owner or admin only)
router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM suite_templates WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '模板不存在' });
  }

  const isOwner = Boolean(existing.user_id && existing.user_id === req.user.id);
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    return res.status(403).json({ error: '系统预设模板不可直接覆盖，请点击「另存为新模板」保存为您自己的模板' });
  }

  const { name, badge, description, slots } = req.body || {};
  const nextName = name !== undefined ? String(name).trim().slice(0, 60) : existing.name;
  if (!nextName) {
    return res.status(400).json({ error: '模板名称不能为空' });
  }
  const nextBadge = badge !== undefined ? String(badge).trim().slice(0, 16) : existing.badge;
  const nextDesc = description !== undefined ? String(description).trim().slice(0, 200) : existing.description;
  const nextSlotsJson =
    slots !== undefined ? JSON.stringify(normalizeSlots(slots)) : existing.slots_json;

  db.prepare(`
    UPDATE suite_templates
    SET name = ?, badge = ?, description = ?, slots_json = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextName, nextBadge, nextDesc, nextSlotsJson, req.params.id);

  const updated = db.prepare('SELECT * FROM suite_templates WHERE id = ?').get(req.params.id);

  writeAuditLog({
    level: 'info',
    category: 'suite_template',
    action: 'suite_template_updated',
    req,
    targetType: 'suite_template',
    targetId: req.params.id,
    details: { name: nextName }
  });

  res.json({ template: serializeTemplate(updated, req.user) });
});

// Delete a user-owned template
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM suite_templates WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '模板不存在' });
  }

  const isOwner = Boolean(existing.user_id && existing.user_id === req.user.id);
  const isAdmin = req.user.role === 'admin';
  if (existing.is_system) {
    return res.status(403).json({ error: '系统内置预设模板不可删除' });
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
