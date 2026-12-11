import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { UPLOADS_DIR } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif'].includes(ext)
      ? ext
      : ext === '.jfif'
        ? '.jpg'
        : '.png';
    cb(null, `ref-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isMimeImg = Boolean(file.mimetype && file.mimetype.startsWith('image/'));
    const isExtImg = IMAGE_EXT_RE.test(file.originalname || '');
    if (isMimeImg || isExtImg) {
      cb(null, true);
    } else {
      cb(new Error('仅支持上传图片格式（PNG / JPG / WEBP / GIF / BMP / AVIF）'));
    }
  }
});

router.post('/', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: '未收到上传的文件' });
  }
  res.status(201).json({
    url: `/media/uploads/${req.file.filename}`,
    filename: req.file.filename,
    size: req.file.size,
    mimetype: req.file.mimetype
  });
});

router.post('/batch', upload.array('files', 12), (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length === 0) {
    return res.status(400).json({ error: '未收到上传的图片文件' });
  }
  res.status(201).json({
    files: files.map((file) => ({
      url: `/media/uploads/${file.filename}`,
      filename: file.filename,
      size: file.size,
      mimetype: file.mimetype
    }))
  });
});

export default router;
