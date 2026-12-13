import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../db.js';

const ARGON2_MEMORY = 19456; // 19 MiB (OWASP recommended minimum for Argon2id)
const ARGON2_PASSES = 2;
const ARGON2_PARALLELISM = 1;
const ARGON2_TAG_LEN = 32;

const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'admin1234',
  'administrator',
  'abc12345',
  'abc123456',
  '11111111',
  '00000000',
  '88888888',
  '66666666',
  'iloveyou',
  'welcome1',
  'welcome123',
  'letmein123',
  'zaq12wsx',
  'passw0rd',
  'p@ssw0rd',
  '1qaz2wsx',
  'a1234567',
  'a12345678',
  'test1234',
  'root1234'
]);

/**
 * Hash a password with Argon2id (PHC format).
 */
export function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.argon2Sync('argon2id', {
    message: String(plainPassword),
    nonce: salt,
    memory: ARGON2_MEMORY,
    passes: ARGON2_PASSES,
    parallelism: ARGON2_PARALLELISM,
    tagLength: ARGON2_TAG_LEN
  });
  return `$argon2id$v=19$m=${ARGON2_MEMORY},t=${ARGON2_PASSES},p=${ARGON2_PARALLELISM}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

/**
 * Constant-time verification of a password against a stored Argon2id PHC hash.
 */
export function verifyPassword(plainPassword, storedHash) {
  if (!plainPassword || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  // Expected: ['', 'argon2id', 'v=19', 'm=...,t=...,p=...', '<saltB64>', '<hashB64>']
  if (parts.length !== 6 || parts[1] !== 'argon2id') return false;

  const paramMap = Object.fromEntries(
    parts[3].split(',').map((kv) => {
      const [k, v] = kv.split('=');
      return [k, Number(v)];
    })
  );
  const memory = paramMap.m || ARGON2_MEMORY;
  const passes = paramMap.t || ARGON2_PASSES;
  const parallelism = paramMap.p || ARGON2_PARALLELISM;
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');

  if (salt.length < 8 || expected.length < 16) return false;

  const actual = crypto.argon2Sync('argon2id', {
    message: String(plainPassword),
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: expected.length
  });

  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/**
 * Validate password strength, complexity, and common weak passwords.
 */
export function validatePasswordStrength(password, context = {}) {
  if (typeof password !== 'string') {
    return { valid: false, message: '密码格式无效' };
  }
  if (password.length < 8) {
    return { valid: false, message: '密码长度至少为 8 位' };
  }
  if (password.length > 128) {
    return { valid: false, message: '密码长度不能超过 128 位' };
  }
  if (/\s/.test(password)) {
    return { valid: false, message: '密码不能包含空格或空白字符' };
  }

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const categories = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;

  if (categories < 3) {
    return {
      valid: false,
      message: '密码需至少包含大写字母、小写字母、数字、特殊符号中的 3 种组合'
    };
  }

  const lower = password.toLowerCase();
  if (COMMON_WEAK_PASSWORDS.has(lower)) {
    return { valid: false, message: '该密码属于常见弱密码，请更换更安全的密码' };
  }

  if (context.username && context.username.length >= 3 && lower.includes(context.username.toLowerCase())) {
    return { valid: false, message: '密码不能包含用户名' };
  }
  if (context.email) {
    const localPart = String(context.email).split('@')[0]?.toLowerCase() || '';
    if (localPart.length >= 3 && lower.includes(localPart)) {
      return { valid: false, message: '密码不能包含邮箱前缀' };
    }
  }

  return { valid: true };
}

export function validateUsername(username) {
  const clean = String(username || '').trim();
  if (clean.length < 3 || clean.length > 32) {
    return { valid: false, message: '用户名长度需为 3 到 32 个字符' };
  }
  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5-]+$/.test(clean)) {
    return { valid: false, message: '用户名仅支持中英文、数字、下划线和连字符' };
  }
  return { valid: true, value: clean };
}

export function validateEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || clean.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { valid: false, message: '请输入有效的邮箱地址' };
  }
  return { valid: true, value: clean };
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * Server-only AES-256-GCM secret key for encrypting provider API keys at rest.
 * Reads process.env.MASTER_SECRET_KEY if provided, otherwise creates & persists
 * a random 32-byte key inside server/data/.master.key (ignored by git).
 */
let cachedMasterKey = null;

function getMasterKey() {
  if (cachedMasterKey) return cachedMasterKey;

  if (process.env.MASTER_SECRET_KEY && process.env.MASTER_SECRET_KEY.trim().length >= 16) {
    cachedMasterKey = crypto
      .createHash('sha256')
      .update(process.env.MASTER_SECRET_KEY.trim())
      .digest();
    return cachedMasterKey;
  }

  const keyFile = path.join(DATA_DIR, '.master.key');
  if (fs.existsSync(keyFile)) {
    const hex = fs.readFileSync(keyFile, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      cachedMasterKey = Buffer.from(hex, 'hex');
      return cachedMasterKey;
    }
  }

  const fresh = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, fresh.toString('hex'), { mode: 0o600 });
  cachedMasterKey = fresh;
  return cachedMasterKey;
}

export function encryptSecret(plainText) {
  if (!plainText) return '';
  if (plainText === 'demo-mode') return 'demo-mode';
  if (plainText.startsWith('enc:v1:')) return plainText;

  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(storedValue) {
  if (!storedValue) return '';
  if (storedValue === 'demo-mode') return 'demo-mode';
  if (!storedValue.startsWith('enc:v1:')) {
    // Backward compatibility for any legacy unencrypted record
    return storedValue;
  }

  try {
    const parts = storedValue.split(':');
    if (parts.length !== 5) return '';
    const key = getMasterKey();
    const iv = Buffer.from(parts[2], 'base64url');
    const tag = Buffer.from(parts[3], 'base64url');
    const ciphertext = Buffer.from(parts[4], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function getSigningKey() {
  return crypto.createHmac('sha256', getMasterKey()).update('lightning-space-signed-media-v1').digest();
}

/**
 * Scrub potential API keys / bearer tokens from error messages & logs.
 */
export function sanitizeLogText(text) {
  if (!text) return '';
  let out = String(text)
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/(Authorization["']?\s*[:=]\s*["']?)[^"',\s}]+/gi, '$1[REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, 'sk-[REDACTED]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, 'AIza[REDACTED]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(api[_-]?key["']?\s*[:=]\s*["']?)[^"',\s}]+/gi, '$1[REDACTED]');

  const envScapiKey = String(process.env.SCAPI_API_KEY || '').trim();
  if (envScapiKey && envScapiKey.length >= 6) {
    out = out.split(envScapiKey).join('[REDACTED]');
  }
  return out;
}

export function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || req.ip || 'unknown';
}

export function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        map[key] = decodeURIComponent(val);
      } catch {
        map[key] = val;
      }
    }
  }
  return map;
}
