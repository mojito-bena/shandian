import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { CREDITS_PER_YUAN, getModelCapabilities, getModelPricing } from '../config/scapiModels.js';

const router = Router();

const MODE_LABELS = {
  t2i: '文生图',
  i2i: '图生图',
  ecom: '电商生图',
  material: '材质替换',
  suite: '一套主图',
  aplus: '一套A+',
  t2v: '文生视频',
  i2v: '图生视频'
};

function formatLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * GET /api/credits/summary?days=14
 * Returns the authenticated user's personal credit balance, totals,
 * daily credit usage trend, model usage breakdown, and model preferences ("模型爱好").
 */
router.get('/summary', requireAuth, (req, res) => {
  const userId = req.user.id;
  const rawDays = Number(req.query.days) || 14;
  const days = [7, 14, 30].includes(rawDays) ? rawDays : 14;

  const userRow = db.prepare('SELECT credits, role FROM users WHERE id = ?').get(userId);
  const balance = Number(userRow?.credits || 0);
  const isAdminExempt = userRow?.role === 'admin';

  // Aggregate transaction totals
  const txAgg = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'consume' THEN -amount ELSE 0 END), 0) AS gross_consumed,
        COALESCE(SUM(CASE WHEN type = 'refund' THEN amount ELSE 0 END), 0) AS total_refunded,
        COALESCE(SUM(CASE WHEN type IN ('admin_grant', 'signup_bonus') THEN amount ELSE 0 END), 0) AS total_recharged,
        COALESCE(SUM(CASE WHEN type = 'admin_deduct' THEN -amount ELSE 0 END), 0) AS total_admin_deducted,
        COALESCE(SUM(CASE WHEN type = 'consume' AND date(created_at, 'localtime') = date('now', 'localtime') THEN -amount ELSE 0 END), 0) AS today_gross_consumed,
        COALESCE(SUM(CASE WHEN type = 'refund' AND date(created_at, 'localtime') = date('now', 'localtime') THEN amount ELSE 0 END), 0) AS today_refunded,
        COALESCE(SUM(CASE WHEN type = 'consume' AND created_at >= datetime('now', '-30 days') THEN -amount ELSE 0 END), 0) AS month_gross_consumed,
        COALESCE(SUM(CASE WHEN type = 'refund' AND created_at >= datetime('now', '-30 days') THEN amount ELSE 0 END), 0) AS month_refunded
      FROM credit_transactions
      WHERE user_id = ?
    `)
    .get(userId);

  const genAgg = db
    .prepare(`
      SELECT
        COUNT(*) AS total_generations,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN 1 ELSE 0 END), 0) AS succeeded_generations,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed_generations
      FROM generations
      WHERE user_id = ?
    `)
    .get(userId);

  const totalConsumed = Math.max(0, Number(txAgg?.gross_consumed || 0) - Number(txAgg?.total_refunded || 0));
  const todayConsumed = Math.max(
    0,
    Number(txAgg?.today_gross_consumed || 0) - Number(txAgg?.today_refunded || 0)
  );
  const monthConsumed = Math.max(
    0,
    Number(txAgg?.month_gross_consumed || 0) - Number(txAgg?.month_refunded || 0)
  );

  // Daily credit usage + generation count over last `days` calendar days (local time)
  const txDailyRows = db
    .prepare(`
      SELECT
        date(created_at, 'localtime') AS day,
        COALESCE(SUM(CASE WHEN type = 'consume' THEN -amount ELSE 0 END), 0) AS consumed,
        COALESCE(SUM(CASE WHEN type = 'refund' THEN amount ELSE 0 END), 0) AS refunded
      FROM credit_transactions
      WHERE user_id = ?
        AND date(created_at, 'localtime') >= date('now', 'localtime', ?)
      GROUP BY day
    `)
    .all(userId, `-${days - 1} days`);

  const genDailyRows = db
    .prepare(`
      SELECT
        date(created_at, 'localtime') AS day,
        COUNT(*) AS generations
      FROM generations
      WHERE user_id = ?
        AND date(created_at, 'localtime') >= date('now', 'localtime', ?)
      GROUP BY day
    `)
    .all(userId, `-${days - 1} days`);

  const txDailyMap = new Map(txDailyRows.map((r) => [r.day, r]));
  const genDailyMap = new Map(genDailyRows.map((r) => [r.day, Number(r.generations || 0)]));

  const dailyUsage = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = formatLocalDateKey(dt);
    const txRow = txDailyMap.get(key);
    const consumed = Number(txRow?.consumed || 0);
    const refunded = Number(txRow?.refunded || 0);
    const netConsumed = Math.max(0, consumed - refunded);
    dailyUsage.push({
      date: key,
      label: `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')}`,
      consumed,
      refunded,
      net_consumed: netConsumed,
      generations: genDailyMap.get(key) || 0
    });
  }

  // Per-model usage breakdown from generations table (captures all models including admin/free runs + net credit spent)
  const modelRows = db
    .prepare(`
      SELECT
        model_id,
        model_name,
        COUNT(*) AS total_count,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN 1 ELSE 0 END), 0) AS succeeded_count,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed_count,
        COALESCE(SUM(CASE WHEN credits_refunded = 0 THEN credits_cost ELSE 0 END), 0) AS net_credits,
        MAX(created_at) AS last_used_at
      FROM generations
      WHERE user_id = ?
      GROUP BY model_name
      ORDER BY total_count DESC, net_credits DESC
    `)
    .all(userId);

  const resPerModelRows = db
    .prepare(`
      SELECT model_name, resolution, COUNT(*) AS cnt
      FROM generations
      WHERE user_id = ? AND resolution != ''
      GROUP BY model_name, resolution
      ORDER BY cnt DESC
    `)
    .all(userId);

  const topResByModel = new Map();
  for (const r of resPerModelRows) {
    if (!topResByModel.has(r.model_name)) {
      topResByModel.set(r.model_name, r.resolution);
    }
  }

  const totalGens = Number(genAgg?.total_generations || 0);
  const modelUsage = modelRows.map((r) => {
    const count = Number(r.total_count || 0);
    const netCredits = Number(r.net_credits || 0);
    return {
      model_id: r.model_id || '',
      model_name: r.model_name || '未知模型',
      count,
      succeeded_count: Number(r.succeeded_count || 0),
      failed_count: Number(r.failed_count || 0),
      net_credits: netCredits,
      avg_credits: count > 0 ? Number((netCredits / count).toFixed(1)) : 0,
      share_percent: totalGens > 0 ? Math.round((count / totalGens) * 100) : 0,
      top_resolution: topResByModel.get(r.model_name) || '1K',
      last_used_at: r.last_used_at || ''
    };
  });

  // Mode preference & resolution preference ("模型爱好")
  const modeRows = db
    .prepare(`
      SELECT mode, COUNT(*) AS cnt
      FROM generations
      WHERE user_id = ?
      GROUP BY mode
      ORDER BY cnt DESC
    `)
    .all(userId);

  const resRows = db
    .prepare(`
      SELECT resolution, COUNT(*) AS cnt
      FROM generations
      WHERE user_id = ? AND resolution != ''
      GROUP BY resolution
      ORDER BY cnt DESC
    `)
    .all(userId);

  const ratioRows = db
    .prepare(`
      SELECT aspect_ratio, COUNT(*) AS cnt
      FROM generations
      WHERE user_id = ? AND aspect_ratio != ''
      GROUP BY aspect_ratio
      ORDER BY cnt DESC
    `)
    .all(userId);

  const favoriteModel = modelUsage[0] || null;
  const favoriteModeRow = modeRows[0] || null;
  const favoriteResRow = resRows[0] || null;
  const favoriteRatioRow = ratioRows[0] || null;

  res.json({
    balance,
    is_admin_exempt: isAdminExempt,
    exchange_rate: CREDITS_PER_YUAN,
    days,
    totals: {
      total_consumed: totalConsumed,
      gross_consumed: Number(txAgg?.gross_consumed || 0),
      total_refunded: Number(txAgg?.total_refunded || 0),
      total_recharged: Number(txAgg?.total_recharged || 0),
      today_consumed: todayConsumed,
      month_consumed: monthConsumed,
      total_generations: totalGens,
      succeeded_generations: Number(genAgg?.succeeded_generations || 0),
      failed_generations: Number(genAgg?.failed_generations || 0)
    },
    daily_usage: dailyUsage,
    model_usage: modelUsage,
    preferences: {
      favorite_model: favoriteModel,
      top_models: modelUsage.slice(0, 3),
      favorite_mode: favoriteModeRow
        ? {
            mode: favoriteModeRow.mode,
            label: MODE_LABELS[favoriteModeRow.mode] || favoriteModeRow.mode,
            count: Number(favoriteModeRow.cnt || 0),
            share_percent: totalGens > 0 ? Math.round((Number(favoriteModeRow.cnt || 0) / totalGens) * 100) : 0
          }
        : null,
      mode_breakdown: modeRows.map((m) => ({
        mode: m.mode,
        label: MODE_LABELS[m.mode] || m.mode,
        count: Number(m.cnt || 0),
        share_percent: totalGens > 0 ? Math.round((Number(m.cnt || 0) / totalGens) * 100) : 0
      })),
      favorite_resolution: favoriteResRow ? favoriteResRow.resolution : '1K',
      favorite_aspect_ratio: favoriteRatioRow ? favoriteRatioRow.aspect_ratio : '1:1'
    }
  });
});

/**
 * GET /api/credits/transactions?type=all&limit=40&offset=0
 */
router.get('/transactions', requireAuth, (req, res) => {
  const userId = req.user.id;
  const typeFilter = String(req.query.type || 'all').trim();
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const clauses = ['user_id = ?'];
  const params = [userId];

  if (typeFilter === 'consume') {
    clauses.push("type = 'consume'");
  } else if (typeFilter === 'refund') {
    clauses.push("type = 'refund'");
  } else if (typeFilter === 'grant') {
    clauses.push("type IN ('admin_grant', 'signup_bonus', 'admin_deduct')");
  }

  const where = `WHERE ${clauses.join(' AND ')}`;
  const total = db.prepare(`SELECT COUNT(*) AS cnt FROM credit_transactions ${where}`).get(...params)?.cnt || 0;

  const rows = db
    .prepare(`
      SELECT id, type, amount, balance_after, model_id, model_name, resolution, mode, generation_id, note, created_at
      FROM credit_transactions
      ${where}
      ORDER BY created_at DESC, rowid DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset);

  res.json({
    total,
    limit,
    offset,
    transactions: rows.map((r) => ({
      ...r,
      amount: Number(r.amount || 0),
      balance_after: Number(r.balance_after || 0),
      mode_label: MODE_LABELS[r.mode] || r.mode || ''
    }))
  });
});

/**
 * GET /api/credits/pricing
 * Public transparent pricing table for all enabled models (1 元 = 100 积分).
 * Exposes ONLY public display names, media type, public capabilities & credit rates (zero secrets/endpoints).
 */
router.get('/pricing', (_req, res) => {
  const rows = db
    .prepare(`
      SELECT m.*, p.provider_type
      FROM models m
      JOIN providers p ON m.provider_id = p.id
      WHERE m.is_enabled = 1 AND p.is_enabled = 1
      ORDER BY m.sort_order ASC, m.created_at ASC
    `)
    .all();

  res.json({
    exchange_rate: CREDITS_PER_YUAN,
    models: rows.map((row) => ({
      id: row.id,
      display_name: row.display_name,
      media_type: row.media_type,
      description: String(row.description || '').replace(/^SCAPI\s*·\s*/i, ''),
      is_demo: row.adapter_type === 'mock' || row.provider_type === 'mock',
      capabilities: getModelCapabilities(row),
      pricing: getModelPricing(row)
    }))
  });
});

export default router;
