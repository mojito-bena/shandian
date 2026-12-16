import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { OUTPUTS_DIR, UPLOADS_DIR } from '../db.js';

const EXT_BY_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov'
};

export function extensionFromMime(mimeType, fallback = '.png') {
  if (!mimeType) return fallback;
  const clean = mimeType.split(';')[0].trim().toLowerCase();
  return EXT_BY_MIME[clean] || fallback;
}

export function saveBufferToOutputs(buffer, mimeType = 'image/png', prefix = 'gen') {
  const ext = extensionFromMime(mimeType, mimeType.startsWith('video/') ? '.mp4' : '.png');
  const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const fullPath = path.join(OUTPUTS_DIR, filename);
  fs.writeFileSync(fullPath, buffer);
  return {
    filename,
    fullPath,
    publicUrl: `/media/outputs/${filename}`,
    mimeType
  };
}

export function saveBase64ToOutputs(base64OrDataUrl, defaultMime = 'image/png', prefix = 'gen') {
  let mimeType = defaultMime;
  let pureBase64 = base64OrDataUrl;
  const match = /^data:([^;]+);base64,(.+)$/s.exec(base64OrDataUrl);
  if (match) {
    mimeType = match[1];
    pureBase64 = match[2];
  }
  const buffer = Buffer.from(pureBase64, 'base64');
  return saveBufferToOutputs(buffer, mimeType, prefix);
}

export async function downloadRemoteMedia(url, fallbackMime = 'image/png', prefix = 'gen', extraHeaders = {}) {
  if (url.startsWith('data:')) {
    return saveBase64ToOutputs(url, fallbackMime, prefix);
  }

  const response = await fetch(url, { headers: extraHeaders });
  if (!response.ok) {
    throw new Error(`下载生成结果失败 (${response.status}): ${url}`);
  }
  const contentType = response.headers.get('content-type') || fallbackMime;
  let mimeType = contentType.split(';')[0].trim().toLowerCase();
  if (
    fallbackMime.startsWith('video/') &&
    (!mimeType.startsWith('video/') || mimeType === 'application/octet-stream' || mimeType === 'binary/octet-stream')
  ) {
    mimeType = fallbackMime;
  } else if (
    fallbackMime.startsWith('image/') &&
    (mimeType === 'application/octet-stream' || mimeType === 'binary/octet-stream' || !mimeType)
  ) {
    mimeType = fallbackMime;
  }
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return saveBufferToOutputs(buffer, mimeType, prefix);
}

export function readLocalUploadAsDataUrl(publicUrl) {
  if (!publicUrl) return null;
  let baseDir = null;
  if (publicUrl.startsWith('/media/uploads/')) {
    baseDir = UPLOADS_DIR;
  } else if (publicUrl.startsWith('/media/outputs/')) {
    baseDir = OUTPUTS_DIR;
  } else {
    return null;
  }

  const filename = path.basename(publicUrl);
  const fullPath = path.join(baseDir, filename);
  if (!fs.existsSync(fullPath)) return null;

  const ext = path.extname(filename).toLowerCase();
  const mimeMap = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.avif': 'image/avif',
    '.svg': 'image/svg+xml'
  };
  const mime = mimeMap[ext] || 'image/png';
  const buffer = fs.readFileSync(fullPath);
  return {
    mime,
    buffer,
    filename,
    dataUrl: `data:${mime};base64,${buffer.toString('base64')}`
  };
}

export function removeLocalMediaFile(publicUrl) {
  if (!publicUrl || !publicUrl.startsWith('/media/outputs/')) return;
  const filename = path.basename(publicUrl);
  const fullPath = path.join(OUTPUTS_DIR, filename);
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // ignore deletion errors
    }
  }
}

export function getValueByPath(obj, dotPath) {
  if (!obj || !dotPath) return undefined;
  const normalized = dotPath.replace(/\[(\d+)\]/g, '.$1');
  return normalized.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

export function joinUrl(baseUrl, endpointPath) {
  if (!endpointPath) return baseUrl;
  if (/^https?:\/\//i.test(endpointPath)) return endpointPath;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  if (cleanBase.endsWith('/v1') && cleanPath.startsWith('/v1/')) {
    return `${cleanBase}${cleanPath.slice(3)}`;
  }
  return `${cleanBase}${cleanPath}`;
}
