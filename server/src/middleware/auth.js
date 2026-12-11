import { db, serializeUser } from '../db.js';
import { generateRandomToken, getClientIp, parseCookies, sha256Hex } from '../utils/security.js';

export const SESSION_COOKIE_NAME = 'ls_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function createSessionForUser(userId, req) {
  const rawToken = generateRandomToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const ip = req ? getClientIp(req) : '';
  const ua = String(req?.headers?.['user-agent'] || '').slice(0, 250);

  db.prepare(`
    INSERT INTO sessions (id, user_id, ip_address, user_agent, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(tokenHash, userId, ip, ua, expiresAt);

  return { rawToken, expiresAt };
}

export function setSessionCookie(res, rawToken, req) {
  const isSecure =
    process.env.COOKIE_SECURE === 'true' ||
    req?.secure ||
    req?.headers?.['x-forwarded-proto'] === 'https';

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  ];
  if (isSecure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function revokeSessionByRawToken(rawToken) {
  if (!rawToken) return;
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sha256Hex(rawToken));
}

export function revokeAllUserSessions(userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function resolveRequestUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const row = db
    .prepare(`
      SELECT u.*, s.expires_at AS session_expires_at
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.id = ?
    `)
    .get(tokenHash);

  if (!row) return null;

  if (new Date(row.session_expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(tokenHash);
    return null;
  }

  if (row.status !== 'active') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
    return null;
  }

  return serializeUser(row);
}

export function attachAuth(req, _res, next) {
  req.user = resolveRequestUser(req);
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: '请先登录后再继续操作' });
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: '请先登录管理员账号' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: '无权访问：仅限管理员操作' });
  }
  next();
}
