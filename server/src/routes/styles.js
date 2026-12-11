import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

function serializeStyle(row) {
  return {
    id: row.id,
    name: row.name,
    badge: row.badge || '',
    prompt: row.prompt,
    is_default: Boolean(row.is_default),
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

router.get('/', (_req, res) => {
  const rows = db.prepare('SELECT * FROM ecom_styles ORDER BY sort_order ASC, created_at ASC').all();
  res.json({ styles: rows.map(serializeStyle) });
});

router.post('/', (req, res) => {
  const { name, badge = '', prompt } = req.body || {};
  if (!name?.trim() || !prompt?.trim()) {
    return res.status(400).json({ error: '风格名称与预设关键词不能为空' });
  }

  const maxOrder = db.prepare('SELECT MAX(sort_order) AS m FROM ecom_styles').get()?.m || 10;
  const id = `style-${crypto.randomBytes(5).toString('hex')}`;
  db.prepare(`
    INSERT INTO ecom_styles (id, name, badge, prompt, is_default, sort_order)
    VALUES (?, ?, ?, ?, 0, ?)
  `).run(id, name.trim(), String(badge || '').trim(), prompt.trim(), maxOrder + 1);

  const created = db.prepare('SELECT * FROM ecom_styles WHERE id = ?').get(id);
  res.status(201).json({ style: serializeStyle(created) });
});

router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM ecom_styles WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '风格预设不存在' });
  }

  const {
    name = existing.name,
    badge = existing.badge,
    prompt = existing.prompt
  } = req.body || {};

  if (!String(name).trim() || !String(prompt).trim()) {
    return res.status(400).json({ error: '风格名称与预设关键词不能为空' });
  }

  db.prepare(`
    UPDATE ecom_styles
    SET name = ?, badge = ?, prompt = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(String(name).trim(), String(badge || '').trim(), String(prompt).trim(), req.params.id);

  const updated = db.prepare('SELECT * FROM ecom_styles WHERE id = ?').get(req.params.id);
  res.json({ style: serializeStyle(updated) });
});

router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM ecom_styles WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '风格预设不存在' });
  }
  const count = db.prepare('SELECT COUNT(*) AS count FROM ecom_styles').get().count;
  if (count <= 1) {
    return res.status(400).json({ error: '至少需要保留 1 个产品风格预设' });
  }
  db.prepare('DELETE FROM ecom_styles WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
