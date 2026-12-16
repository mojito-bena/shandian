import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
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

// ============================================================================
// Product Persona / Profile Document Upload & Text Extraction
// Supports .docx (native ZIP+XML), .txt, .md, .csv, .tsv, .json, .html, .pdf
// ============================================================================
const DOC_EXT_RE = /\.(docx|txt|md|markdown|csv|tsv|json|html?|xml|pdf)$/i;
const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const extOk = DOC_EXT_RE.test(file.originalname || '');
    const mime = String(file.mimetype || '').toLowerCase();
    const mimeOk =
      mime.startsWith('text/') ||
      mime === 'application/json' ||
      mime === 'application/pdf' ||
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (extOk || mimeOk) {
      cb(null, true);
    } else {
      cb(new Error('仅支持上传 .docx / .txt / .md / .csv / .json / .pdf 格式的产品画像文档'));
    }
  }
});

function decodeTextBuffer(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    try {
      return new TextDecoder('gb18030').decode(buf);
    } catch {
      return buf.toString('utf8');
    }
  }
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

/**
 * Minimal zero-dependency ZIP central-directory reader to extract word/document.xml from .docx
 */
function extractZipEntry(buf, targetName) {
  // Find End of Central Directory (EOCD) signature 0x06054b50 from end
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return null;

  const cdEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  let ptr = cdOffset;

  for (let i = 0; i < cdEntries && ptr + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);
    const entryName = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    if (entryName === targetName) {
      if (localHeaderOffset + 30 > buf.length) return null;
      const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26);
      const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      const compressed = buf.subarray(dataStart, dataStart + compSize);
      if (method === 0) return compressed;
      if (method === 8) return zlib.inflateRawSync(compressed);
      return null;
    }
  }
  return null;
}

function extractDocxText(buf) {
  const xmlBuf = extractZipEntry(buf, 'word/document.xml');
  if (!xmlBuf) {
    throw new Error('未能解析该 .docx 文档结构，请确认为标准 Word (.docx) 文件或另存为 .txt/.md 后上传');
  }
  const xml = xmlBuf.toString('utf8');
  return decodeXmlEntities(
    xml
      .replace(/<w:tab\b[^>]*\/>/g, ' ')
      .replace(/<w:br\b[^>]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<\/w:tr>/g, '\n')
      .replace(/<\/w:tc>/g, ' | ')
      .replace(/<[^>]+>/g, '')
  );
}

function extractBasicPdfText(buf) {
  const chunks = [];
  const raw = buf.toString('latin1');
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRe.exec(raw)) !== null) {
    let streamText = match[1];
    try {
      const inflated = zlib.inflateSync(Buffer.from(streamText, 'latin1'));
      streamText = inflated.toString('utf8');
    } catch {
      // uncompressed or non-flate stream
    }
    const tjMatches = streamText.match(/\(([^()]*)\)\s*Tj/g) || [];
    for (const m of tjMatches) {
      const inner = m.replace(/^\(/, '').replace(/\)\s*Tj$/, '');
      if (inner.trim()) chunks.push(inner.replace(/\\([()\\])/g, '$1'));
    }
  }
  return chunks.join(' ').trim();
}

function cleanExtractedText(raw) {
  return String(raw || '')
    .replace(/\uFEFF/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

router.post('/document', uploadRateLimiter, docUpload.single('file'), (req, res) => {
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ error: '未收到上传的产品文档' });
  }

  // Decode UTF-8 original filename safely (multer sometimes decodes non-ASCII filenames as latin1)
  let filename = req.file.originalname || 'product-profile.txt';
  try {
    const fixed = Buffer.from(filename, 'latin1').toString('utf8');
    if (/[\u4e00-\u9fa5]/.test(fixed) && !/[\u4e00-\u9fa5]/.test(filename)) {
      filename = fixed;
    }
  } catch {
    // keep original
  }

  const ext = path.extname(filename).toLowerCase();
  let extracted = '';

  try {
    if (ext === '.docx') {
      extracted = extractDocxText(req.file.buffer);
    } else if (ext === '.pdf') {
      extracted = extractBasicPdfText(req.file.buffer);
      if (!extracted || extracted.length < 10) {
        return res.status(400).json({
          error: '该 PDF 可能为扫描图片版或加密字体，暂无法直接提取文字；请另存为 .docx / .txt / .md 文档上传，或直接粘贴产品画像文字'
        });
      }
    } else if (ext === '.html' || ext === '.htm' || ext === '.xml') {
      extracted = decodeXmlEntities(
        decodeTextBuffer(req.file.buffer)
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<\/(p|div|li|tr|h[1-6]|br)>/gi, '\n')
          .replace(/<[^>]+>/g, ' ')
      );
    } else {
      extracted = decodeTextBuffer(req.file.buffer);
    }
  } catch (err) {
    return res.status(400).json({ error: err.message || '产品文档解析失败' });
  }

  const cleanText = cleanExtractedText(extracted);
  if (!cleanText) {
    return res.status(400).json({ error: '未能从该文档中提取到有效文字内容，请检查文档或改用 .docx / .txt 格式' });
  }

  const MAX_CHARS = 12000;
  const truncated = cleanText.length > MAX_CHARS;
  const text = truncated ? cleanText.slice(0, MAX_CHARS) : cleanText;

  res.status(200).json({
    filename,
    size: req.file.size,
    char_count: text.length,
    truncated,
    text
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
