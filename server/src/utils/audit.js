import { db } from '../db.js';
import { getClientIp, sanitizeLogText } from './security.js';

export function writeAuditLog({
  level = 'info',
  category = 'system',
  action,
  req = null,
  actorUser = null,
  targetType = '',
  targetId = '',
  details = {}
}) {
  try {
    const actor = actorUser || req?.user || null;
    const ip = req ? getClientIp(req) : 'server';
    const rawDetails = typeof details === 'string' ? details : JSON.stringify(details || {});
    const safeDetails = sanitizeLogText(rawDetails).slice(0, 2000);

    db.prepare(`
      INSERT INTO audit_logs (
        level, category, action, actor_user_id, actor_username,
        target_type, target_id, ip_address, details
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      level,
      category,
      action,
      actor?.id || null,
      actor?.username || '',
      targetType,
      String(targetId || ''),
      ip,
      safeDetails
    );
  } catch (err) {
    console.error('[AuditLog Error]', sanitizeLogText(err?.message || 'failed to write audit log'));
  }
}
