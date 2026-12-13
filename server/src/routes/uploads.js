import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { UPLOADS_DIR } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { getClientIp } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

const MAX_UPLOAD_BYTES = Math.max(1, Math.min(30, Number(process.env.MAX_UPLOAD_MB) || 15)) * 1024 * 1024;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;
const ALLOWED_MIME_SET = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/avif',
  'application/octet-stream',
  ''
]);

const uploadRateLimiter = createRateLimiter({
  name: 'uploads_image',
  windowMs: 10 * 60 * 1000,
  max: 60,
  keyFn: (req) => `${req.user?.id || 'anon'}:${getClientIp(req)}`,
  message: '图片上传过于频繁，请稍后再试'
});

/**
 * Inspect the actual binary magic bytes of an uploaded file to guarantee it is a real image
 * (blocks disguised HTML / JS / SVG-script / executable files renamed to .png/.jpg).
 */
export function detectImageMagicBytes(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead < 4) return null;

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytesRead >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return 'image/png';
    }

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }

    // GIF: GIF87a / GIF89a
    if (
      bytesRead >= 6 &&
      buf[0] === 0x47 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x38 &&
      (buf[4] === 0x37 || buf[4] === 0x39) &&
      buf[5] === 0x61
    ) {
      return 'image/gif';
    }

    // WEBP: RIFF....WEBP
    if (
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }

    // BMP: 42 4D
    if (buf[0] === 0x42 && buf[1] === 0x4d) {
      return 'image/bmp';
    }

    // AVIF / HEIF: ISO BMFF "ftyp" at offset 4
    if (bytesRead >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
      if (['avif', 'avis', 'mif1', 'msf1', 'heic', 'heix'].includes(brand)) {
        return 'image/avif';
      }
    }

    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

function safeRemoveFile(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif'].includes(ext)
      ? ext
      : ext === '.jfif'
        ? '.jpg'
        : '.png';
    cb(null, `ref-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 14
  },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const isMimeAllowed = ALLOWED_MIME_SET.has(mime);
    const isExtImg = IMAGE_EXT_RE.test(file.originalname || '');
    // Reject SVG uploads explicitly (XSS vector) and non-image extensions
    if (mime === 'image/svg+xml' || /\.svg$/i.test(file.originalname || '')) {
      return cb(new Error('出于安全限制，不支持上传 SVG 格式文件，请使用 PNG / JPG / WEBP'));
    }
    if ((mime.startsWith('image/') && isMimeAllowed) || isExtImg) {
      cb(null, true);
    } else {
      cb(new Error('仅支持上传真实图片格式（PNG / JPG / WEBP / GIF / BMP / AVIF）'));
    }
  }
});

router.post('/', uploadRateLimiter, upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: '未收到上传的文件' });
  }

  const detectedMime = detectImageMagicBytes(req.file.path);
  if (!detectedMime) {
    safeRemoveFile(req.file.path);
    writeAuditLog({
      level: 'security',
      category: 'upload',
      action: 'upload_rejected_invalid_magic_bytes',
      req,
      details: { originalname: req.file.originalname, mimetype: req.file.mimetype, size: req.file.size }
    });
    return res.status(400).json({
      error: '文件内容安全校验未通过：请上传真实的 PNG / JPG / WEBP / GIF / BMP / AVIF 图片文件'
    });
  }

  res.status(201).json({
    url: `/media/uploads/${req.file.filename}`,
    filename: req.file.filename,
    size: req.file.size,
    mimetype: detectedMime
  });
});

router.post('/batch', uploadRateLimiter, upload.array('files', 14), (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length === 0) {
    return res.status(400).json({ error: '未收到上传的图片文件' });
  }

  const verified = [];
  const invalid = [];

  for (const file of files) {
    const detectedMime = detectImageMagicBytes(file.path);
    if (!detectedMime) {
      safeRemoveFile(file.path);
      invalid.push(file.originalname || file.filename);
    } else {
      verified.push({
        url: `/media/uploads/${file.filename}`,
        filename: file.filename,
        size: file.size,
        mimetype: detectedMime
      });
    }
  }

  if (invalid.length > 0) {
    writeAuditLog({
      level: 'security',
      category: 'upload',
      action: 'batch_upload_rejected_invalid_files',
      req,
      details: { rejected_count: invalid.length }
    });
  }

  if (verified.length === 0) {
    return res.status(400).json({
      error: '上传的文件均未通过图片文件内容校验，请确认文件为真实图片格式'
    });
  }

  res.status(201).json({
    files: verified,
    rejected_count: invalid.length
  });
});

// Upload-specific error handler (size limit, file count, invalid type)
router.use((err, _req, res, next) => {
  if (!err) return next();
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: `单张图片大小不能超过 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB` });
  }
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({ error: '单次最多上传 14 张参考图片' });
  }
  return res.status(400).json({ error: err.message || '图片上传失败' });
});

export default router;
