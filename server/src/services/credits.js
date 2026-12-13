import crypto from 'node:crypto';
import { db, getSiteConfig } from '../db.js';
import { writeAuditLog } from '../utils/audit.js';

function makeTxId() {
  return `ctx-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

export function getUserCredits(userId) {
  const row = db.prepare('SELECT credits FROM users WHERE id = ?').get(userId);
  return Number(row?.credits || 0);
}

/**
 * Atomically deduct credits from a user's balance.
 * Prevents race conditions and guarantees balance can never drop below 0.
 */
export function chargeUserCredits({
  userId,
  amount,
  modelId = '',
  modelName = '',
  resolution = '',
  mode = '',
  generationId = '',
  note = ''
}) {
  const cost = Math.max(0, Math.round(Number(amount) || 0));
  if (cost === 0) {
    return { ok: true, balance: getUserCredits(userId), transactionId: null };
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const res = db
      .prepare("UPDATE users SET credits = credits - ?, updated_at = datetime('now') WHERE id = ? AND credits >= ?")
      .run(cost, userId, cost);

    if (!res || res.changes === 0) {
      const current = getUserCredits(userId);
      db.exec('ROLLBACK;');
      return { ok: false, balance: current, required: cost };
    }

    const balanceAfter = getUserCredits(userId);
    const txId = makeTxId();

    db.prepare(`
      INSERT INTO credit_transactions (
        id, user_id, type, amount, balance_after,
        model_id, model_name, resolution, mode, generation_id, note
      )
      VALUES (?, ?, 'consume', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      txId,
      userId,
      -cost,
      balanceAfter,
      String(modelId || ''),
      String(modelName || ''),
      String(resolution || ''),
      String(mode || ''),
      String(generationId || ''),
      String(note || `${modelName || 'AI 生图'}${resolution ? ` (${resolution})` : ''}`)
    );

    db.exec('COMMIT;');
    return { ok: true, balance: balanceAfter, transactionId: txId };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}

/**
 * Atomically and idempotently refund credits for a failed generation job.
 * Guaranteed to execute at most once per generation via credits_refunded = 0 guard.
 */
export function refundGenerationCredits(generationId, reason = '生图任务失败自动退还积分') {
  if (!generationId) return { refunded: false, amount: 0 };

  db.exec('BEGIN IMMEDIATE;');
  try {
    const gen = db
      .prepare('SELECT id, user_id, model_id, model_name, resolution, mode, credits_cost, credits_refunded FROM generations WHERE id = ?')
      .get(generationId);

    if (!gen || !gen.user_id || Number(gen.credits_cost || 0) <= 0 || Number(gen.credits_refunded || 0) !== 0) {
      db.exec('ROLLBACK;');
      return { refunded: false, amount: 0 };
    }

    const mark = db
      .prepare("UPDATE generations SET credits_refunded = 1, updated_at = datetime('now') WHERE id = ? AND credits_refunded = 0")
      .run(generationId);

    if (!mark || mark.changes === 0) {
      db.exec('ROLLBACK;');
      return { refunded: false, amount: 0 };
    }

    const refundAmount = Math.round(Number(gen.credits_cost));
    db.prepare("UPDATE users SET credits = credits + ?, updated_at = datetime('now') WHERE id = ?").run(
      refundAmount,
      gen.user_id
    );

    const balanceAfter = getUserCredits(gen.user_id);
    const txId = makeTxId();

    db.prepare(`
      INSERT INTO credit_transactions (
        id, user_id, type, amount, balance_after,
        model_id, model_name, resolution, mode, generation_id, note
      )
      VALUES (?, ?, 'refund', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      txId,
      gen.user_id,
      refundAmount,
      balanceAfter,
      String(gen.model_id || ''),
      String(gen.model_name || ''),
      String(gen.resolution || ''),
      String(gen.mode || ''),
      gen.id,
      String(reason || '生图任务失败自动退还积分')
    );

    db.exec('COMMIT;');
    return { refunded: true, amount: refundAmount, balance: balanceAfter, transactionId: txId };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    console.error('[Credits Refund Error]', err?.message || err);
    return { refunded: false, amount: 0 };
  }
}

/**
 * Grant optional signup bonus credits configured by Admin.
 */
export function grantSignupBonusIfConfigured(userId) {
  const cfg = getSiteConfig();
  const bonus = Math.max(0, Math.round(Number(cfg.new_user_signup_credits || 0) || 0));
  if (bonus <= 0) return 0;

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare("UPDATE users SET credits = credits + ?, updated_at = datetime('now') WHERE id = ?").run(
      bonus,
      userId
    );
    const balanceAfter = getUserCredits(userId);
    db.prepare(`
      INSERT INTO credit_transactions (
        id, user_id, type, amount, balance_after, note
      )
      VALUES (?, ?, 'signup_bonus', ?, ?, ?)
    `).run(makeTxId(), userId, bonus, balanceAfter, `新用户注册赠送 ${bonus} 积分`);
    db.exec('COMMIT;');
    return bonus;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}

/**
 * Admin-only manual credit recharge or deduction.
 */
export function adminAdjustUserCredits({ targetUserId, delta, note = '', operatorUser, req }) {
  const cleanDelta = Math.round(Number(delta));
  if (!Number.isFinite(cleanDelta) || cleanDelta === 0) {
    return { ok: false, error: '积分调整数值必须为非零整数' };
  }
  if (Math.abs(cleanDelta) > 10_000_000) {
    return { ok: false, error: '单次调整积分不能超过 10,000,000' };
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const target = db.prepare('SELECT id, username, credits FROM users WHERE id = ?').get(targetUserId);
    if (!target) {
      db.exec('ROLLBACK;');
      return { ok: false, status: 404, error: '目标用户不存在' };
    }

    const currentBalance = Number(target.credits || 0);
    if (cleanDelta < 0 && currentBalance + cleanDelta < 0) {
      db.exec('ROLLBACK;');
      return {
        ok: false,
        status: 400,
        error: `用户当前余额仅剩 ${currentBalance} 积分，无法扣减 ${Math.abs(cleanDelta)} 积分`
      };
    }

    db.prepare("UPDATE users SET credits = credits + ?, updated_at = datetime('now') WHERE id = ?").run(
      cleanDelta,
      targetUserId
    );
    const balanceAfter = getUserCredits(targetUserId);
    const txType = cleanDelta > 0 ? 'admin_grant' : 'admin_deduct';
    const cleanNote =
      String(note || '').trim().slice(0, 200) ||
      (cleanDelta > 0 ? `管理员充值 +${cleanDelta} 积分` : `管理员扣减 ${cleanDelta} 积分`);

    const txId = makeTxId();
    db.prepare(`
      INSERT INTO credit_transactions (
        id, user_id, type, amount, balance_after, note, operator_id
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(txId, targetUserId, txType, cleanDelta, balanceAfter, cleanNote, operatorUser?.id || null);

    db.exec('COMMIT;');

    writeAuditLog({
      level: 'security',
      category: 'credits',
      action: cleanDelta > 0 ? 'admin_credits_granted' : 'admin_credits_deducted',
      req,
      actorUser: operatorUser,
      targetType: 'user',
      targetId: targetUserId,
      details: {
        username: target.username,
        delta: cleanDelta,
        balance_before: currentBalance,
        balance_after: balanceAfter,
        note: cleanNote
      }
    });

    return { ok: true, balance: balanceAfter, transactionId: txId };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}
