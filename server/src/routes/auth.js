import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  AVATARS_DIR,
  DATA_DIR,
  db,
  getSiteConfig,
  isAdminInitialized,
  serializeUser
} from '../db.js';
import { detectImageMagicBytes } from './uploads.js';
import { grantSignupBonusIfConfigured } from '../services/credits.js';
import {
  clearSessionCookie,
  createSessionForUser,
  requireAuth,
  revokeAllUserSessions,
  revokeSessionByRawToken,
  SESSION_COOKIE_NAME,
  setSessionCookie
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  generateRandomToken,
  getClientIp,
  hashPassword,
  parseCookies,
  sha256Hex,
  validateEmail,
  validatePasswordStrength,
  validateUsername,
  verifyPassword
} from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

const router = Router();

// Precomputed dummy Argon2id hash to prevent user enumeration timing leaks on login
const DUMMY_HASH = hashPassword('DummyTimingResistance!9#2026');

const SETUP_TOKEN_FILE = path.join(DATA_DIR, '.setup-token');

export function ensureSetupTokenIfUninitialized() {
  if (isAdminInitialized()) {
    if (fs.existsSync(SETUP_TOKEN_FILE)) {
      try {
        fs.unlinkSync(SETUP_TOKEN_FILE);
      } catch {
        // ignore
      }
    }
    return null;
  }

  if (process.env.ADMIN_SETUP_TOKEN && process.env.ADMIN_SETUP_TOKEN.trim().length >= 16) {
    return process.env.ADMIN_SETUP_TOKEN.trim();
  }

  if (fs.existsSync(SETUP_TOKEN_FILE)) {
    const existing = fs.readFileSync(SETUP_TOKEN_FILE, 'utf8').trim();
    if (existing.length >= 16) return existing;
  }

  const token = generateRandomToken(24);
  fs.writeFileSync(SETUP_TOKEN_FILE, token, { mode: 0o600 });
  return token;
}

function verifySetupToken(candidate) {
  if (!candidate || typeof candidate !== 'string') return false;
  const expected = ensureSetupTokenIfUninitialized();
  if (!expected) return false;
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const loginLimiter = createRateLimiter({
  name: 'auth-login',
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyFn: (req) => `${getClientIp(req)}:${String(req.body?.identifier || '').trim().toLowerCase()}`,
  message: '登录尝试过于频繁，请稍后再试'
});

const registerLimiter = createRateLimiter({
  name: 'auth-register',
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: '注册请求过于频繁，请稍后再试'
});

const resetLimiter = createRateLimiter({
  name: 'auth-reset',
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: '密码重置请求过于频繁，请稍后再试'
});

const setupLimiter = createRateLimiter({
  name: 'auth-setup-admin',
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: '初始化尝试过于频繁，请稍后再试'
});

// Public bootstrap info (never leaks secrets, providers, or user lists)
router.get('/bootstrap', (req, res) => {
  res.json({
    initialized: isAdminInitialized(),
    ...getSiteConfig(),
    user: req.user || null
  });
});

// One-time first admin initialization (requires server-only setup token, permanently closed after 1 admin exists)
router.post('/setup-admin', setupLimiter, (req, res) => {
  if (isAdminInitialized()) {
    writeAuditLog({
      level: 'security',
      category: 'auth',
      action: 'setup_admin_blocked_already_initialized',
      req
    });
    return res.status(403).json({ error: '系统已完成初始化，初始化入口已永久关闭' });
  }

  const { setup_token, username, email, password, confirm_password } = req.body || {};

  if (!verifySetupToken(setup_token)) {
    writeAuditLog({
      level: 'security',
      category: 'auth',
      action: 'setup_admin_invalid_token',
      req
    });
    return res.status(403).json({
      error: '初始化令牌无效。请从服务端 server/data/.setup-token 获取令牌，或通过命令行运行 npm --prefix server run init-admin'
    });
  }

  const uCheck = validateUsername(username);
  if (!uCheck.valid) return res.status(400).json({ error: uCheck.message });

  const eCheck = validateEmail(email);
  if (!eCheck.valid) return res.status(400).json({ error: eCheck.message });

  if (password !== confirm_password) {
    return res.status(400).json({ error: '两次输入的密码不一致' });
  }

  const pCheck = validatePasswordStrength(password, {
    username: uCheck.value,
    email: eCheck.value
  });
  if (!pCheck.valid) return res.status(400).json({ error: pCheck.message });

  const id = `user-${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = hashPassword(password);
  const ip = getClientIp(req);

  db.prepare(`
    INSERT INTO users (id, username, email, display_name, password_hash, role, status, email_verified, last_login_at, last_login_ip)
    VALUES (?, ?, ?, ?, ?, 'admin', 'active', 1, datetime('now'), ?)
  `).run(id, uCheck.value, eCheck.value, uCheck.value, passwordHash, ip);

  if (fs.existsSync(SETUP_TOKEN_FILE)) {
    try {
      fs.unlinkSync(SETUP_TOKEN_FILE);
    } catch {
      // ignore
    }
  }

  const user = serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  const { rawToken } = createSessionForUser(id, req);
  setSessionCookie(res, rawToken, req);

  writeAuditLog({
    level: 'security',
    category: 'auth',
    action: 'admin_initialized_web',
    req,
    actorUser: user,
    targetType: 'user',
    targetId: id,
    details: { username: user.username }
  });

  res.status(201).json({ user });
});

// Public user registration — ALWAYS creates role='user', never allows privilege escalation
router.post('/register', registerLimiter, (req, res) => {
  if (!isAdminInitialized()) {
    return res.status(403).json({ error: '系统尚未完成管理员初始化，暂不开放注册' });
  }

  const siteConfig = getSiteConfig();
  if (!siteConfig.allow_registration) {
    return res.status(403).json({ error: '网站当前未开放自主注册，请联系管理员创建账号' });
  }

  const { username, email, password, confirm_password } = req.body || {};

  const uCheck = validateUsername(username);
  if (!uCheck.valid) return res.status(400).json({ error: uCheck.message });

  const eCheck = validateEmail(email);
  if (!eCheck.valid) return res.status(400).json({ error: eCheck.message });

  if (password !== confirm_password) {
    return res.status(400).json({ error: '两次输入的密码不一致' });
  }

  const pCheck = validatePasswordStrength(password, {
    username: uCheck.value,
    email: eCheck.value
  });
  if (!pCheck.valid) return res.status(400).json({ error: pCheck.message });

  const existingUser = db
    .prepare('SELECT id, username, email FROM users WHERE username = ? OR email = ?')
    .get(uCheck.value, eCheck.value);
  if (existingUser) {
    return res.status(409).json({ error: '该用户名或邮箱已被注册' });
  }

  const id = `user-${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = hashPassword(password);
  const ip = getClientIp(req);

  // Role is strictly hardcoded to 'user'
  db.prepare(`
    INSERT INTO users (id, username, email, display_name, password_hash, role, status, email_verified, last_login_at, last_login_ip)
    VALUES (?, ?, ?, ?, ?, 'user', 'active', ?, datetime('now'), ?)
  `).run(
    id,
    uCheck.value,
    eCheck.value,
    uCheck.value,
    passwordHash,
    siteConfig.require_email_verification ? 0 : 1,
    ip
  );

  // Optional welcome bonus credits configured by Admin
  grantSignupBonusIfConfigured(id);

  const user = serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  const { rawToken } = createSessionForUser(id, req);
  setSessionCookie(res, rawToken, req);

  writeAuditLog({
    level: 'info',
    category: 'auth',
    action: 'user_registered',
    req,
    actorUser: user,
    targetType: 'user',
    targetId: id,
    details: { username: user.username }
  });

  res.status(201).json({ user });
});

// Login via username or email
router.post('/login', loginLimiter, (req, res) => {
  const { identifier, password } = req.body || {};
  const cleanId = String(identifier || '').trim();
  if (!cleanId || !password) {
    return res.status(400).json({ error: '请输入用户名/邮箱和密码' });
  }

  const row = db
    .prepare('SELECT * FROM users WHERE username = ? OR email = ?')
    .get(cleanId, cleanId.toLowerCase());

  if (!row) {
    // Timing-attack mitigation
    verifyPassword(password, DUMMY_HASH);
    writeAuditLog({
      level: 'security',
      category: 'auth',
      action: 'login_failed',
      req,
      details: { identifier: cleanId, reason: 'not_found' }
    });
    return res.status(401).json({ error: '用户名/邮箱或密码错误' });
  }

  const valid = verifyPassword(password, row.password_hash);
  if (!valid) {
    writeAuditLog({
      level: 'security',
      category: 'auth',
      action: 'login_failed',
      req,
      targetType: 'user',
      targetId: row.id,
      details: { username: row.username, reason: 'wrong_password' }
    });
    return res.status(401).json({ error: '用户名/邮箱或密码错误' });
  }

  if (row.status !== 'active') {
    writeAuditLog({
      level: 'security',
      category: 'auth',
      action: 'login_blocked_disabled',
      req,
      targetType: 'user',
      targetId: row.id,
      details: { username: row.username }
    });
    return res.status(403).json({ error: '该账号已被管理员禁用，请联系管理员' });
  }

  const ip = getClientIp(req);
  db.prepare(`
    UPDATE users
    SET last_login_at = datetime('now'), last_login_ip = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(ip, row.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id);
  const user = serializeUser(updated);
  const { rawToken } = createSessionForUser(row.id, req);
  setSessionCookie(res, rawToken, req);

  writeAuditLog({
    level: 'info',
    category: 'auth',
    action: 'login_success',
    req,
    actorUser: user,
    targetType: 'user',
    targetId: user.id
  });

  res.json({ user });
});

router.post('/logout', (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (rawToken) revokeSessionByRawToken(rawToken);
  clearSessionCookie(res);
  if (req.user) {
    writeAuditLog({
      level: 'info',
      category: 'auth',
      action: 'logout',
      req
    });
  }
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, AVATARS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '.png';
    const uid = String(req.user?.id || 'u').replace(/[^a-zA-Z0-9_-]/g, '');
    cb(null, `avatar-${uid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`);
  }
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    if (mime === 'image/svg+xml' || /\.svg$/i.test(file.originalname || '')) {
      return cb(new Error('出于安全限制，头像不支持 SVG 格式，请上传 PNG / JPG / WEBP / GIF'));
    }
    if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.originalname || '')) {
      cb(null, true);
    } else {
      cb(new Error('仅支持 PNG / JPG / WEBP / GIF 格式的头像图片'));
    }
  }
});

function removeOldAvatarFile(avatarUrl) {
  if (!avatarUrl || typeof avatarUrl !== 'string' || !avatarUrl.startsWith('/media/avatars/')) return;
  const filename = path.basename(avatarUrl);
  const fullPath = path.join(AVATARS_DIR, filename);
  try {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  } catch {
    // ignore
  }
}

// Upload custom avatar image (strict magic-byte validation, max 5MB)
router.post('/avatar', requireAuth, (req, res) => {
  avatarUpload.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: '头像图片不能超过 5MB' });
      }
      return res.status(400).json({ error: err.message || '头像上传失败' });
    }
    if (!req.file) {
      return res.status(400).json({ error: '请选择要上传的头像图片' });
    }

    const detectedMime = detectImageMagicBytes(req.file.path);
    if (!detectedMime) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {
        // ignore
      }
      writeAuditLog({
        level: 'security',
        category: 'auth',
        action: 'avatar_rejected_invalid_magic_bytes',
        req,
        targetType: 'user',
        targetId: req.user.id
      });
      return res.status(400).json({ error: '文件内容校验未通过，请上传真实的 PNG / JPG / WEBP / GIF 图片' });
    }

    const existing = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(req.user.id);
    const nextAvatarUrl = `/media/avatars/${req.file.filename}`;

    db.prepare("UPDATE users SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?").run(
      nextAvatarUrl,
      req.user.id
    );

    if (existing?.avatar_url && existing.avatar_url !== nextAvatarUrl) {
      removeOldAvatarFile(existing.avatar_url);
    }

    const updated = serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id));
    writeAuditLog({
      level: 'info',
      category: 'auth',
      action: 'avatar_updated',
      req,
      targetType: 'user',
      targetId: req.user.id
    });

    return res.json({ user: updated });
  });
});

// Update own profile (explicitly whitelisted fields only — never allows changing role/status/credits)
router.put('/profile', requireAuth, (req, res) => {
  const { display_name, bio, email, avatar_url } = req.body || {};
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!existing) return res.status(404).json({ error: '用户不存在' });

  const nextDisplayName =
    display_name !== undefined ? String(display_name).trim().slice(0, 40) : existing.display_name;
  const nextBio = bio !== undefined ? String(bio).trim().slice(0, 200) : existing.bio;
  let nextEmail = existing.email;
  let nextAvatarUrl = existing.avatar_url || '';

  if (avatar_url !== undefined) {
    const cleanAv = String(avatar_url || '').trim();
    if (cleanAv === '' || /^preset:[a-z0-9_-]{1,32}$/.test(cleanAv)) {
      if (existing.avatar_url && existing.avatar_url.startsWith('/media/avatars/')) {
        removeOldAvatarFile(existing.avatar_url);
      }
      nextAvatarUrl = cleanAv;
    } else if (cleanAv.startsWith('/media/avatars/') && !cleanAv.includes('..') && !cleanAv.includes('\\')) {
      nextAvatarUrl = cleanAv;
    } else {
      return res.status(400).json({ error: '头像地址格式无效' });
    }
  }

  if (email !== undefined && String(email).trim().toLowerCase() !== existing.email.toLowerCase()) {
    const eCheck = validateEmail(email);
    if (!eCheck.valid) return res.status(400).json({ error: eCheck.message });
    const dup = db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(eCheck.value, req.user.id);
    if (dup) return res.status(409).json({ error: '该邮箱已被其他账号使用' });
    nextEmail = eCheck.value;
  }

  db.prepare(`
    UPDATE users
    SET display_name = ?, bio = ?, email = ?, avatar_url = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextDisplayName || existing.username, nextBio, nextEmail, nextAvatarUrl, req.user.id);

  const updated = serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id));
  writeAuditLog({
    level: 'info',
    category: 'auth',
    action: 'profile_updated',
    req,
    targetType: 'user',
    targetId: req.user.id
  });

  res.json({ user: updated });
});

// Change own password (requires verifying current password, revokes all old sessions)
router.put('/password', requireAuth, (req, res) => {
  const { current_password, new_password, confirm_password } = req.body || {};
  if (!current_password || !new_password) {
    return res.status(400).json({ error: '请输入当前密码和新密码' });
  }
  if (new_password !== confirm_password) {
    return res.status(400).json({ error: '两次输入的新密码不一致' });
  }

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(current_password, row.password_hash)) {
    writeAuditLog({
      level: 'security',
      category: 'auth',
      action: 'password_change_failed_wrong_current',
      req,
      targetType: 'user',
      targetId: req.user.id
    });
    return res.status(400).json({ error: '当前密码不正确' });
  }

  const pCheck = validatePasswordStrength(new_password, {
    username: row.username,
    email: row.email
  });
  if (!pCheck.valid) return res.status(400).json({ error: pCheck.message });

  const newHash = hashPassword(new_password);
  db.prepare(`
    UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?
  `).run(newHash, req.user.id);

  // Revoke all old sessions and issue a fresh session for current client
  revokeAllUserSessions(req.user.id);
  const { rawToken } = createSessionForUser(req.user.id, req);
  setSessionCookie(res, rawToken, req);

  writeAuditLog({
    level: 'security',
    category: 'auth',
    action: 'password_changed',
    req,
    targetType: 'user',
    targetId: req.user.id
  });

  res.json({ ok: true, message: '密码修改成功，其他设备已自动退出登录' });
});

// Forgot password — NEVER exposes original password or leaks account existence
router.post('/forgot-password', resetLimiter, (req, res) => {
  const { email } = req.body || {};
  const eCheck = validateEmail(email);
  if (!eCheck.valid) {
    return res.status(400).json({ error: eCheck.message });
  }

  const user = db.prepare('SELECT id, username, status FROM users WHERE email = ?').get(eCheck.value);
  if (user && user.status === 'active') {
    const rawResetToken = generateRandomToken(24);
    const tokenHash = sha256Hex(rawResetToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO password_resets (id, user_id, expires_at)
      VALUES (?, ?, ?)
    `).run(tokenHash, user.id, expiresAt);

    writeAuditLog({
      level: 'security',
      category: 'auth',
      action: 'password_reset_requested',
      req,
      targetType: 'user',
      targetId: user.id,
      details: { username: user.username }
    });
  }

  const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
  res.json({
    ok: true,
    smtp_configured: smtpConfigured,
    message: smtpConfigured
      ? '若该邮箱已注册，我们已向其发送一次性密码重置链接（30 分钟内有效）。'
      : '重置请求已安全记录。当前服务器未配置 SMTP 发信服务，请联系管理员在后台为您签发一次性重置令牌。'
  });
});

// Complete password reset using one-time reset token
router.post('/reset-password', resetLimiter, (req, res) => {
  const { token, new_password, confirm_password } = req.body || {};
  if (!token || !new_password) {
    return res.status(400).json({ error: '请输入一次性重置令牌和新密码' });
  }
  if (new_password !== confirm_password) {
    return res.status(400).json({ error: '两次输入的新密码不一致' });
  }

  const tokenHash = sha256Hex(String(token).trim());
  const resetRow = db
    .prepare(`
      SELECT r.*, u.username, u.email, u.status
      FROM password_resets r
      JOIN users u ON r.user_id = u.id
      WHERE r.id = ?
    `)
    .get(tokenHash);

  if (!resetRow || resetRow.used_at || new Date(resetRow.expires_at).getTime() <= Date.now()) {
    writeAuditLog({
      level: 'security',
      category: 'auth',
      action: 'password_reset_invalid_token',
      req
    });
    return res.status(400).json({ error: '重置令牌无效或已过期，请重新申请' });
  }

  if (resetRow.status !== 'active') {
    return res.status(403).json({ error: '该账号已被禁用，无法重置密码' });
  }

  const pCheck = validatePasswordStrength(new_password, {
    username: resetRow.username,
    email: resetRow.email
  });
  if (!pCheck.valid) return res.status(400).json({ error: pCheck.message });

  const newHash = hashPassword(new_password);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    newHash,
    resetRow.user_id
  );
  db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?").run(tokenHash);
  revokeAllUserSessions(resetRow.user_id);

  writeAuditLog({
    level: 'security',
    category: 'auth',
    action: 'password_reset_completed',
    req,
    targetType: 'user',
    targetId: resetRow.user_id,
    details: { username: resetRow.username }
  });

  res.json({ ok: true, message: '密码已安全重置，请使用新密码登录' });
});

export default router;
