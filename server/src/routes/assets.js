import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

function isValidLocalMediaUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim();
  if (!clean || clean.length > 1024 || clean.includes('..') || clean.includes('\\')) return false;
  return clean.startsWith('/media/uploads/') || clean.startsWith('/media/outputs/');
}

function serializeAsset(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    category: row.category || '产品素材',
    image_url: row.image_url,
    notes: row.notes || '',
    default_template_id: row.default_template_id || '',
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

// List current user's saved assets in Material Library
router.get('/', (req, res) => {
  const rows = db
    .prepare(`
      SELECT *
      FROM asset_items
      WHERE user_id = ?
      ORDER BY updated_at DESC, rowid DESC
    `)
    .all(req.user.id);

  res.json({
    assets: rows.map(serializeAsset)
  });
});

// Create a new asset item
router.post('/', (req, res) => {
  const {
    name,
    category = '产品素材',
    image_url,
    notes = '',
    default_template_id = ''
  } = req.body || {};

  const cleanUrl = String(image_url || '').trim();
  if (!isValidLocalMediaUrl(cleanUrl)) {
    return res.status(400).json({ error: '请先上传有效的素材图片' });
  }

  // If referencing /media/outputs/, ensure user owns that generated output (unless admin)
  if (cleanUrl.startsWith('/media/outputs/') && req.user.role !== 'admin') {
    const ownerRow = db
      .prepare('SELECT user_id FROM generations WHERE output_url = ? LIMIT 1')
      .get(cleanUrl);
    if (!ownerRow || ownerRow.user_id !== req.user.id) {
      return res.status(403).json({ error: '无权引用他人生成的图片作为素材' });
    }
  }

  const cleanName = String(name || '').trim().slice(0, 60) || '未命名产品素材';
  const cleanCategory = String(category || '').trim().slice(0, 24) || '产品素材';
  const cleanNotes = String(notes || '').trim().slice(0, 240);
  const cleanTplId = String(default_template_id || '').trim().slice(0, 80);

  const id = `asset-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  db.prepare(`
    INSERT INTO asset_items (id, user_id, name, category, image_url, notes, default_template_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, cleanName, cleanCategory, cleanUrl, cleanNotes, cleanTplId);

  const created = db.prepare('SELECT * FROM asset_items WHERE id = ?').get(id);

  writeAuditLog({
    level: 'info',
    category: 'asset',
    action: 'asset_created',
    req,
    targetType: 'asset_item',
    targetId: id,
    details: { name: cleanName, category: cleanCategory }
  });

  res.status(201).json({ asset: serializeAsset(created) });
});

// Update an existing asset item
router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM asset_items WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '素材不存在' });
  }
  if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权修改他人素材' });
  }

  const { name, category, image_url, notes, default_template_id } = req.body || {};
  const nextName = name !== undefined ? String(name).trim().slice(0, 60) || '未命名产品素材' : existing.name;
  const nextCategory =
    category !== undefined ? String(category).trim().slice(0, 24) || '产品素材' : existing.category;
  const nextNotes = notes !== undefined ? String(notes).trim().slice(0, 240) : existing.notes;
  const nextTplId =
    default_template_id !== undefined
      ? String(default_template_id).trim().slice(0, 80)
      : existing.default_template_id;

  let nextImageUrl = existing.image_url;
  if (image_url !== undefined) {
    const cleanUrl = String(image_url || '').trim();
    if (!isValidLocalMediaUrl(cleanUrl)) {
      return res.status(400).json({ error: '素材图片地址无效' });
    }
    nextImageUrl = cleanUrl;
  }

  db.prepare(`
    UPDATE asset_items
    SET name = ?, category = ?, image_url = ?, notes = ?, default_template_id = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextName, nextCategory, nextImageUrl, nextNotes, nextTplId, req.params.id);

  const updated = db.prepare('SELECT * FROM asset_items WHERE id = ?').get(req.params.id);
  res.json({ asset: serializeAsset(updated) });
});

// Delete an asset item
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM asset_items WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: '素材不存在' });
  }
  if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权删除他人素材' });
  }

  db.prepare('DELETE FROM asset_items WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
