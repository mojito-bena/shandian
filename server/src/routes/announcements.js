import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const router = express.Router();

function serializeAnnouncement(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    tag: row.tag || '站点公告',
    content: row.content || '',
    is_pinned: Boolean(row.is_pinned),
    author_id: row.author_id || null,
    author_name: row.author_name || '管理员',
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

// GET /api/announcements — all authenticated users can read announcements
router.get('/', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT *
      FROM announcements
      ORDER BY is_pinned DESC, updated_at DESC, created_at DESC
    `)
    .all();

  res.json({
    announcements: rows.map(serializeAnnouncement)
  });
});

// POST /api/announcements — Admin only: create announcement
router.post('/', requireAdmin, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const content = String(req.body?.content || '').trim();
  const tag = String(req.body?.tag || '').trim() || (req.body?.is_pinned ? '重要通知 · 置顶' : '站点公告');
  const isPinned = req.body?.is_pinned ? 1 : 0;

  if (!title) {
    return res.status(400).json({ error: '请输入公告标题' });
  }
  if (title.length > 120) {
    return res.status(400).json({ error: '公告标题不能超过 120 个字符' });
  }
  if (!content) {
    return res.status(400).json({ error: '请输入公告正文内容' });
  }
  if (content.length > 10000) {
    return res.status(400).json({ error: '公告内容不能超过 10000 个字符' });
  }
  if (tag.length > 24) {
    return res.status(400).json({ error: '公告标签不能超过 24 个字符' });
  }

  const id = `ann-${crypto.randomUUID().slice(0, 12)}`;
  const authorName = req.user.display_name || req.user.username || '管理员';

  db.prepare(`
    INSERT INTO announcements (id, title, tag, content, is_pinned, author_id, author_name)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, title, tag, content, isPinned, req.user.id, authorName);

  const created = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);

  writeAuditLog({
    level: 'info',
    category: 'admin',
    action: 'announcement.create',
    actorUserId: req.user.id,
    actorUsername: req.user.username,
    targetType: 'announcement',
    targetId: id,
    req,
    details: { title, is_pinned: Boolean(isPinned) }
  });

  res.status(201).json({ announcement: serializeAnnouncement(created) });
});

// PUT /api/announcements/:id — Admin only: update announcement
router.put('/:id', requireAdmin, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: '公告不存在或已被删除' });
  }

  const nextTitle = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
  const nextContent = req.body?.content !== undefined ? String(req.body.content).trim() : existing.content;
  const nextTag = req.body?.tag !== undefined ? String(req.body.tag).trim() || '站点公告' : existing.tag;
  const nextPinned =
    req.body?.is_pinned !== undefined ? (req.body.is_pinned ? 1 : 0) : existing.is_pinned;

  if (!nextTitle) {
    return res.status(400).json({ error: '公告标题不能为空' });
  }
  if (nextTitle.length > 120) {
    return res.status(400).json({ error: '公告标题不能超过 120 个字符' });
  }
  if (!nextContent) {
    return res.status(400).json({ error: '公告正文不能为空' });
  }
  if (nextContent.length > 10000) {
    return res.status(400).json({ error: '公告内容不能超过 10000 个字符' });
  }
  if (nextTag.length > 24) {
    return res.status(400).json({ error: '公告标签不能超过 24 个字符' });
  }

  db.prepare(`
    UPDATE announcements
    SET title = ?, tag = ?, content = ?, is_pinned = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextTitle, nextTag, nextContent, nextPinned, id);

  const updated = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);

  writeAuditLog({
    level: 'info',
    category: 'admin',
    action: 'announcement.update',
    actorUserId: req.user.id,
    actorUsername: req.user.username,
    targetType: 'announcement',
    targetId: id,
    req,
    details: { title: nextTitle, is_pinned: Boolean(nextPinned) }
  });

  res.json({ announcement: serializeAnnouncement(updated) });
});

// DELETE /api/announcements/:id — Admin only: delete announcement
router.delete('/:id', requireAdmin, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: '公告不存在或已被删除' });
  }

  db.prepare('DELETE FROM announcements WHERE id = ?').run(id);

  writeAuditLog({
    level: 'info',
    category: 'admin',
    action: 'announcement.delete',
    actorUserId: req.user.id,
    actorUsername: req.user.username,
    targetType: 'announcement',
    targetId: id,
    req,
    details: { title: existing.title }
  });

  res.json({ ok: true });
});

export default router;
