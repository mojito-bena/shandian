import { Router } from 'express';
import crypto from 'node:crypto';
import { db, getSiteConfig, safeJsonParse, serializeUser } from '../db.js';
import { requireAdmin, requireAuth, revokeAllUserSessions } from '../middleware/auth.js';
import {
  generateRandomToken,
  hashPassword,
  sha256Hex,
  validateEmail,
  validatePasswordStrength,
  validateUsername
} from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';
import { removeLocalMediaFile } from '../utils/media.js';
import { adminAdjustUserCredits } from '../services/credits.js';

const router = Router();

// Enforce authentication + Admin role on EVERY route in this router
router.use(requireAuth, requireAdmin);

// 1. Dashboard Overview Metrics
router.get('/overview', (_req, res) => {
  const userStats = db
    .prepare(`
      SELECT
        COUNT(*) AS total_users,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_users,
        SUM(CASE WHEN status = 'disabled' THEN 1 ELSE 0 END) AS disabled_users,
        SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admin_count
      FROM users
    `)
    .get();

  const genStats = db
    .prepare(`
      SELECT
        COUNT(*) AS total_generations,
        SUM(CASE WHEN status = 'succeeded' THEN 1 ELSE 0 END) AS succeeded_generations,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_generations,
        SUM(CASE WHEN status IN ('queued', 'running') THEN 1 ELSE 0 END) AS running_generations
      FROM generations
    `)
    .get();

  const providerCount = db.prepare('SELECT COUNT(*) AS count FROM providers').get().count;
  const modelCount = db.prepare('SELECT COUNT(*) AS count FROM models').get().count;

  const recentLogs = db
    .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12')
    .all()
    .map((r) => ({ ...r, details: safeJsonParse(r.details, {}) }));

  res.json({
    stats: {
      total_users: userStats.total_users || 0,
      active_users: userStats.active_users || 0,
      disabled_users: userStats.disabled_users || 0,
      admin_count: userStats.admin_count || 0,
      total_generations: genStats.total_generations || 0,
      succeeded_generations: genStats.succeeded_generations || 0,
      failed_generations: genStats.failed_generations || 0,
      running_generations: genStats.running_generations || 0,
      provider_count: providerCount || 0,
      model_count: modelCount || 0
    },
    recent_logs: recentLogs
  });
});

// 2. Users Management
router.get('/users', (req, res) => {
  const { search = '', role = '', status = '' } = req.query;
  const clauses = [];
  const params = [];

  if (search && String(search).trim()) {
    const kw = `%${String(search).trim()}%`;
    clauses.push('(u.username LIKE ? OR u.email LIKE ? OR u.display_name LIKE ?)');
    params.push(kw, kw, kw);
  }
  if (role === 'admin' || role === 'user') {
    clauses.push('u.role = ?');
    params.push(role);
  }
  if (status === 'active' || status === 'disabled') {
    clauses.push('u.status = ?');
    params.push(status);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT u.*,
        (SELECT COUNT(*) FROM generations g WHERE g.user_id = u.id) AS generation_count
      FROM users u
      ${where}
      ORDER BY u.created_at DESC
    `)
    .all(...params);

  res.json({
    users: rows.map((r) => ({
      ...serializeUser(r),
      last_login_ip: r.last_login_ip || '',
      generation_count: r.generation_count || 0
    }))
  });
});

router.post('/users', (req, res) => {
  const { username, email, password, display_name = '', role = 'user' } = req.body || {};

  const uCheck = validateUsername(username);
  if (!uCheck.valid) return res.status(400).json({ error: uCheck.message });

  const eCheck = validateEmail(email);
  if (!eCheck.valid) return res.status(400).json({ error: eCheck.message });

  const pCheck = validatePasswordStrength(password, {
    username: uCheck.value,
    email: eCheck.value
  });
  if (!pCheck.valid) return res.status(400).json({ error: pCheck.message });

  const safeRole = role === 'admin' ? 'admin' : 'user';
  const conflict = db
    .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .get(uCheck.value, eCheck.value);
  if (conflict) {
    return res.status(409).json({ error: '用户名或邮箱已存在' });
  }

  const id = `user-${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (id, username, email, display_name, password_hash, role, status, email_verified)
    VALUES (?, ?, ?, ?, ?, ?, 'active', 1)
  `).run(
    id,
    uCheck.value,
    eCheck.value,
    String(display_name || '').trim() || uCheck.value,
    passwordHash,
    safeRole
  );

  const created = serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  writeAuditLog({
    level: 'security',
    category: 'admin',
    action: 'admin_created_user',
    req,
    targetType: 'user',
    targetId: id,
    details: { username: created.username, role: created.role }
  });

  res.status(201).json({ user: { ...created, generation_count: 0 } });
});

router.put('/users/:id/status', (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: '用户不存在' });

  const nextStatus = req.body?.status;
  if (nextStatus !== 'active' && nextStatus !== 'disabled') {
    return res.status(400).json({ error: '状态参数无效' });
  }

  if (target.id === req.user.id && nextStatus === 'disabled') {
    return res.status(400).json({ error: '不能禁用当前正在使用的管理员账号' });
  }

  if (target.role === 'admin' && nextStatus === 'disabled') {
    const activeAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'")
      .get().count;
    if (activeAdmins <= 1) {
      return res.status(400).json({ error: '系统至少需要保留 1 个启用状态的管理员' });
    }
  }

  db.prepare("UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextStatus,
    target.id
  );

  if (nextStatus === 'disabled') {
    revokeAllUserSessions(target.id);
  }

  const updated = serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id));
  writeAuditLog({
    level: 'security',
    category: 'admin',
    action: nextStatus === 'disabled' ? 'user_disabled' : 'user_enabled',
    req,
    targetType: 'user',
    targetId: target.id,
    details: { username: target.username, status: nextStatus }
  });

  res.json({ user: updated });
});

router.put('/users/:id/role', (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: '用户不存在' });

  const nextRole = req.body?.role;
  if (nextRole !== 'admin' && nextRole !== 'user') {
    return res.status(400).json({ error: '角色参数无效' });
  }

  if (target.id === req.user.id && nextRole !== 'admin') {
    return res.status(400).json({ error: '不能降级当前正在使用的管理员账号' });
  }

  if (target.role === 'admin' && nextRole === 'user') {
    const activeAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'")
      .get().count;
    if (activeAdmins <= 1) {
      return res.status(400).json({ error: '系统至少需要保留 1 个管理员账号' });
    }
  }

  db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextRole,
    target.id
  );

  const updated = serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id));
  writeAuditLog({
    level: 'security',
    category: 'admin',
    action: 'user_role_changed',
    req,
    targetType: 'user',
    targetId: target.id,
    details: { username: target.username, from: target.role, to: nextRole }
  });

  res.json({ user: updated });
});

// Generate one-time password reset token for a user (never reveals original password)
router.post('/users/:id/reset-token', (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: '用户不存在' });

  const rawResetToken = generateRandomToken(24);
  const tokenHash = sha256Hex(rawResetToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO password_resets (id, user_id, expires_at)
    VALUES (?, ?, ?)
  `).run(tokenHash, target.id, expiresAt);

  writeAuditLog({
    level: 'security',
    category: 'admin',
    action: 'admin_issued_password_reset_token',
    req,
    targetType: 'user',
    targetId: target.id,
    details: { username: target.username, expires_at: expiresAt }
  });

  res.status(201).json({
    reset_token: rawResetToken,
    expires_at: expiresAt,
    message: '一次性重置令牌已签发（30 分钟有效），请安全转交用户自行设置新密码'
  });
});

// Admin-only user credit adjustment (recharge or deduct)
router.post('/users/:id/credits', (req, res) => {
  const { amount, note = '' } = req.body || {};
  const result = adminAdjustUserCredits({
    targetUserId: req.params.id,
    delta: amount,
    note,
    operatorUser: req.user,
    req
  });

  if (!result.ok) {
    return res.status(result.status || 400).json({ error: result.error });
  }

  const updated = serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id));
  res.json({
    user: updated,
    balance: result.balance,
    transaction_id: result.transactionId
  });
});

router.delete('/users/:id', (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: '用户不存在' });

  if (target.id === req.user.id) {
    return res.status(400).json({ error: '不能删除当前正在使用的管理员账号' });
  }

  if (target.role === 'admin') {
    const adminCount = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")
      .get().count;
    if (adminCount <= 1) {
      return res.status(400).json({ error: '系统至少需要保留 1 个管理员账号' });
    }
  }

  // Remove user's local generated output files & records
  const userGens = db.prepare('SELECT output_url FROM generations WHERE user_id = ?').all(target.id);
  for (const g of userGens) {
    removeLocalMediaFile(g.output_url);
  }
  db.prepare('DELETE FROM generations WHERE user_id = ?').run(target.id);
  revokeAllUserSessions(target.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(target.id);

  writeAuditLog({
    level: 'security',
    category: 'admin',
    action: 'user_deleted',
    req,
    targetType: 'user',
    targetId: target.id,
    details: { username: target.username, role: target.role }
  });

  res.json({ ok: true });
});

// 3. Global Generation Tasks & Failure Inspector
router.get('/generations', (req, res) => {
  const { status = '', media_type = '', user_id = '', search = '', limit = 100 } = req.query;
  const clauses = [];
  const params = [];

  if (['queued', 'running', 'succeeded', 'failed'].includes(String(status))) {
    clauses.push('g.status = ?');
    params.push(String(status));
  }
  if (media_type === 'image' || media_type === 'video') {
    clauses.push('g.media_type = ?');
    params.push(media_type);
  }
  if (user_id && String(user_id).trim()) {
    clauses.push('g.user_id = ?');
    params.push(String(user_id).trim());
  }
  if (search && String(search).trim()) {
    const kw = `%${String(search).trim()}%`;
    clauses.push('(g.prompt LIKE ? OR g.model_name LIKE ? OR g.error_message LIKE ? OR u.username LIKE ?)');
    params.push(kw, kw, kw, kw);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 100));

  const rows = db
    .prepare(`
      SELECT g.*, u.username AS owner_username, u.email AS owner_email
      FROM generations g
      LEFT JOIN users u ON g.user_id = u.id
      ${where}
      ORDER BY g.created_at DESC, g.rowid DESC
      LIMIT ?
    `)
    .all(...params, safeLimit);

  res.json({
    generations: rows.map((row) => ({
      ...row,
      is_favorite: Boolean(row.is_favorite),
      reference_images: safeJsonParse(row.reference_images, []),
      extra_params: safeJsonParse(row.extra_params, {})
    }))
  });
});

router.delete('/generations/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM generations WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '记录不存在' });

  removeLocalMediaFile(existing.output_url);
  db.prepare('DELETE FROM generations WHERE id = ?').run(req.params.id);

  writeAuditLog({
    level: 'info',
    category: 'admin',
    action: 'admin_deleted_generation',
    req,
    targetType: 'generation',
    targetId: req.params.id
  });

  res.json({ ok: true });
});

// 4. System & Security Audit Logs
router.get('/logs', (req, res) => {
  const { level = '', category = '', search = '', limit = 150 } = req.query;
  const clauses = [];
  const params = [];

  if (['info', 'warn', 'error', 'security'].includes(String(level))) {
    clauses.push('level = ?');
    params.push(String(level));
  }
  if (category && String(category).trim()) {
    clauses.push('category = ?');
    params.push(String(category).trim());
  }
  if (search && String(search).trim()) {
    const kw = `%${String(search).trim()}%`;
    clauses.push('(action LIKE ? OR actor_username LIKE ? OR details LIKE ? OR ip_address LIKE ?)');
    params.push(kw, kw, kw, kw);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.max(1, Math.min(300, Number(limit) || 150));

  const rows = db
    .prepare(`SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT ?`)
    .all(...params, safeLimit);

  res.json({
    logs: rows.map((r) => ({ ...r, details: safeJsonParse(r.details, {}) }))
  });
});

// 5. Site Base Configuration
router.get('/site-config', (_req, res) => {
  res.json(getSiteConfig());
});

router.put('/site-config', (req, res) => {
  const {
    site_name,
    allow_registration,
    site_announcement,
    require_email_verification,
    new_user_signup_credits
  } = req.body || {};

  const upsert = db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);

  if (typeof site_name === 'string' && site_name.trim()) {
    upsert.run('site_name', site_name.trim().slice(0, 40));
  }
  if (typeof allow_registration === 'boolean') {
    upsert.run('allow_registration', allow_registration ? 'true' : 'false');
  }
  if (typeof site_announcement === 'string') {
    upsert.run('site_announcement', site_announcement.trim().slice(0, 300));
  }
  if (typeof require_email_verification === 'boolean') {
    upsert.run('require_email_verification', require_email_verification ? 'true' : 'false');
  }
  if (new_user_signup_credits !== undefined) {
    const cleanCredits = Math.max(0, Math.min(1000000, Math.round(Number(new_user_signup_credits) || 0)));
    upsert.run('new_user_signup_credits', String(cleanCredits));
  }

  const nextConfig = getSiteConfig();
  writeAuditLog({
    level: 'security',
    category: 'admin',
    action: 'site_config_updated',
    req,
    details: nextConfig
  });

  res.json(nextConfig);
});

export default router;
