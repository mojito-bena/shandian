import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const ALLOWED_COLORS = new Set(['indigo', 'amber', 'emerald', 'rose', 'violet', 'cyan']);

function serializeCategory(row) {
  return {
    id: row.id,
    name: row.name,
    color: ALLOWED_COLORS.has(row.color) ? row.color : 'indigo',
    sort_order: row.sort_order,
    item_count: Number(row.item_count) || 0,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

router.get('/', (req, res) => {
  const rows = db
    .prepare(`
      SELECT c.*,
             (SELECT COUNT(*) FROM generations g WHERE g.user_id = c.user_id AND g.category_id = c.id) AS item_count
      FROM categories c
      WHERE c.user_id = ?
      ORDER BY c.sort_order ASC, c.created_at ASC
    `)
    .all(req.user.id);

  res.json({ categories: rows.map(serializeCategory) });
});

router.post('/', (req, res) => {
  const cleanName = String(req.body?.name || '').trim();
  const rawColor = String(req.body?.color || 'indigo').trim().toLowerCase();
  const color = ALLOWED_COLORS.has(rawColor) ? rawColor : 'indigo';

  if (!cleanName) {
    return res.status(400).json({ error: '请输入分类名称' });
  }
  if (cleanName.length > 24) {
    return res.status(400).json({ error: '分类名称长度不能超过 24 个字符' });
  }

  const dup = db
    .prepare('SELECT id FROM categories WHERE user_id = ? AND name = ? COLLATE NOCASE')
    .get(req.user.id, cleanName);
  if (dup) {
    return res.status(409).json({ error: `分类「${cleanName}」已存在` });
  }

  const countRow = db
    .prepare('SELECT COUNT(*) AS count FROM categories WHERE user_id = ?')
    .get(req.user.id);
  if ((countRow?.count || 0) >= 40) {
    return res.status(400).json({ error: '最多可创建 40 个自定义分类' });
  }

  const id = `cat-${crypto.randomBytes(5).toString('hex')}`;
  const sortOrder = (countRow?.count || 0) + 1;

  db.prepare(`
    INSERT INTO categories (id, user_id, name, color, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, req.user.id, cleanName, color, sortOrder);

  const created = db
    .prepare('SELECT *, 0 AS item_count FROM categories WHERE id = ?')
    .get(id);

  res.status(201).json({ category: serializeCategory(created) });
});

router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id);
  if (!existing || existing.user_id !== req.user.id) {
    return res.status(404).json({ error: '分类不存在' });
  }

  const cleanName =
    req.body?.name !== undefined ? String(req.body.name || '').trim() : existing.name;
  const rawColor =
    req.body?.color !== undefined ? String(req.body.color || '').trim().toLowerCase() : existing.color;
  const color = ALLOWED_COLORS.has(rawColor) ? rawColor : existing.color;

  if (!cleanName) {
    return res.status(400).json({ error: '分类名称不能为空' });
  }
  if (cleanName.length > 24) {
    return res.status(400).json({ error: '分类名称长度不能超过 24 个字符' });
  }

  const dup = db
    .prepare('SELECT id FROM categories WHERE user_id = ? AND name = ? COLLATE NOCASE AND id != ?')
    .get(req.user.id, cleanName, req.params.id);
  if (dup) {
    return res.status(409).json({ error: `分类「${cleanName}」已存在` });
  }

  db.prepare(`
    UPDATE categories
    SET name = ?, color = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(cleanName, color, req.params.id);

  const updated = db
    .prepare(`
      SELECT c.*,
             (SELECT COUNT(*) FROM generations g WHERE g.user_id = c.user_id AND g.category_id = c.id) AS item_count
      FROM categories c
      WHERE c.id = ?
    `)
    .get(req.params.id);

  res.json({ category: serializeCategory(updated) });
});

router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id);
  if (!existing || existing.user_id !== req.user.id) {
    return res.status(404).json({ error: '分类不存在' });
  }

  // Clear category_id on affected works without deleting the images themselves
  db.prepare('UPDATE generations SET category_id = NULL WHERE user_id = ? AND category_id = ?').run(
    req.user.id,
    req.params.id
  );
  db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);

  res.json({ ok: true });
});

export default router;
