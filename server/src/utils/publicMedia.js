import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { OUTPUTS_DIR, UPLOADS_DIR } from '../db.js';
import { getSigningKey, sanitizeLogText } from './security.js';

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^\[::1\]$/,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /\.local$/i,
  /\.internal$/i
];

export function isPublicReachableUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    for (const re of PRIVATE_HOST_PATTERNS) {
      if (re.test(host)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function resolveLocalMediaPath(mediaUrl) {
  if (!mediaUrl || typeof mediaUrl !== 'string') return null;
  const clean = mediaUrl.split('?')[0].trim();
  let scope = '';
  let baseDir = '';
  if (clean.startsWith('/media/uploads/')) {
    scope = 'uploads';
    baseDir = UPLOADS_DIR;
  } else if (clean.startsWith('/media/outputs/')) {
    scope = 'outputs';
    baseDir = OUTPUTS_DIR;
  } else {
    return null;
  }
  const filename = path.basename(clean);
  if (!filename || filename === '.' || filename === '..' || filename.includes('/') || filename.includes('\\')) {
    return null;
  }
  const fullPath = path.join(baseDir, filename);
  if (!fs.existsSync(fullPath)) return null;
  return { scope, filename, fullPath };
}

/**
 * Create a short-lived HMAC-SHA256 signed URL for a local media file so external
 * relays (like SCAPI) can fetch reference images without exposing /media/uploads publicly.
 */
export function createSignedMediaToken(scope, filename, ttlSeconds = 1800) {
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, Math.min(7200, ttlSeconds));
  const payload = `${scope}:${filename}:${exp}`;
  const sig = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  return { exp, sig };
}

export function verifySignedMediaToken(scope, filename, expStr, sig) {
  if (!scope || !filename || !expStr || !sig) return false;
  if (scope !== 'uploads' && scope !== 'outputs') return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;

  const expected = crypto
    .createHmac('sha256', getSigningKey())
    .update(`${scope}:${filename}:${exp}`)
    .digest('base64url');

  const a = Buffer.from(String(sig));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Optional S3-compatible (Cloudflare R2 / AWS S3 / Aliyun OSS / MinIO) uploader using native AWS SigV4.
 * Enabled automatically when all OBJECT_STORAGE_* env vars are present.
 */
function getS3Config() {
  const endpoint = (process.env.OBJECT_STORAGE_S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = (process.env.OBJECT_STORAGE_BUCKET || '').trim();
  const accessKeyId = (process.env.OBJECT_STORAGE_ACCESS_KEY || '').trim();
  const secretAccessKey = (process.env.OBJECT_STORAGE_SECRET_KEY || '').trim();
  const publicBaseUrl = (process.env.OBJECT_STORAGE_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const region = (process.env.OBJECT_STORAGE_REGION || 'auto').trim();
  const keyPrefix = (process.env.OBJECT_STORAGE_PREFIX || 'scapi-refs').trim().replace(/^\/+|\/+$/g, '');

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
    return null;
  }
  return { endpoint, bucket, accessKeyId, secretAccessKey, publicBaseUrl, region, keyPrefix };
}

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256HexBuf(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function guessMimeByExt(filename) {
  const ext = path.extname(filename).toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.avif': 'image/avif'
  };
  return map[ext] || 'application/octet-stream';
}

// Cache uploaded local file -> external object storage URL to avoid re-uploading same file repeatedly
const uploadedObjectCache = new Map();

async function uploadToS3Compatible(localInfo, cfg) {
  const cacheKey = `${localInfo.scope}/${localInfo.filename}`;
  if (uploadedObjectCache.has(cacheKey)) {
    return uploadedObjectCache.get(cacheKey);
  }

  const buffer = fs.readFileSync(localInfo.fullPath);
  const contentType = guessMimeByExt(localInfo.filename);
  const objectKey = cfg.keyPrefix ? `${cfg.keyPrefix}/${localInfo.filename}` : localInfo.filename;

  const parsedEndpoint = new URL(cfg.endpoint);
  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${objectKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')}`;
  const targetUrl = `${cfg.endpoint}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256HexBuf(buffer);

  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${parsedEndpoint.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256HexBuf(Buffer.from(canonicalRequest, 'utf8'))
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const resp = await fetch(targetUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization
    },
    body: buffer,
    signal: AbortSignal.timeout(30_000)
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`对象存储上传参考图失败 (${resp.status}): ${sanitizeLogText(errText.slice(0, 160))}`);
  }

  const publicUrl = `${cfg.publicBaseUrl}/${objectKey}`;
  if (uploadedObjectCache.size > 500) {
    uploadedObjectCache.clear();
  }
  uploadedObjectCache.set(cacheKey, publicUrl);
  return publicUrl;
}

/**
 * Resolve an array of local or remote reference image URLs into publicly accessible
 * HTTP(S) URLs that SCAPI servers can download.
 */
export async function resolvePublicReferenceUrls(rawUrls = []) {
  const uniqueRaw = [...new Set(rawUrls.map((u) => String(u || '').trim()).filter(Boolean))];
  if (uniqueRaw.length === 0) return [];

  const s3Config = getS3Config();
  const publicBaseUrl = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  const ttlSeconds = Number(process.env.SIGNED_MEDIA_TTL_SECONDS) || 1800;

  const resolved = [];
  for (const url of uniqueRaw) {
    if (/^https?:\/\//i.test(url)) {
      if (!isPublicReachableUrl(url)) {
        throw new Error('参考图外链地址指向本地或内网地址，SCAPI 无法访问');
      }
      resolved.push(url);
      continue;
    }

    const localInfo = resolveLocalMediaPath(url);
    if (!localInfo) {
      throw new Error('参考图文件不存在或路径无效，请重新上传参考图');
    }

    if (s3Config) {
      const s3Url = await uploadToS3Compatible(localInfo, s3Config);
      resolved.push(s3Url);
      continue;
    }

    if (publicBaseUrl && isPublicReachableUrl(publicBaseUrl)) {
      const { exp, sig } = createSignedMediaToken(localInfo.scope, localInfo.filename, ttlSeconds);
      resolved.push(
        `${publicBaseUrl}/media/signed/${localInfo.scope}/${encodeURIComponent(localInfo.filename)}?exp=${exp}&sig=${encodeURIComponent(sig)}`
      );
      continue;
    }

    throw new Error(
      'SCAPI 图生图/参考图需要公网可访问的图片地址。请在服务端环境变量中配置 PUBLIC_BASE_URL（公网域名，支持自动生成签名临时链接）或 OBJECT_STORAGE_* 对象存储配置后再提交带参考图的任务。'
    );
  }

  return resolved;
}

export function getPublicMediaStatus() {
  const s3 = getS3Config();
  const publicBase = (process.env.PUBLIC_BASE_URL || '').trim();
  if (s3) {
    return { configured: true, mode: 's3-object-storage' };
  }
  if (publicBase && isPublicReachableUrl(publicBase)) {
    return { configured: true, mode: 'signed-public-url' };
  }
  return { configured: false, mode: 'unconfigured' };
}
