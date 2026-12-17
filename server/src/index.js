import './loadEnv.js';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AVATARS_DIR, db, isAdminInitialized, OUTPUTS_DIR, UPLOADS_DIR } from './db.js';
import { attachAuth, requireAuth } from './middleware/auth.js';
import { sanitizeLogText } from './utils/security.js';
import { verifySignedMediaToken } from './utils/publicMedia.js';
import { recoverPendingJobs } from './services/generationQueue.js';
import authRouter, { ensureSetupTokenIfUninitialized } from './routes/auth.js';
import adminRouter from './routes/admin.js';
import providersRouter from './routes/providers.js';
import modelsRouter from './routes/models.js';
import generationsRouter from './routes/generations.js';
import uploadsRouter from './routes/uploads.js';
import promptsRouter from './routes/prompts.js';
import settingsRouter from './routes/settings.js';
import stylesRouter from './routes/styles.js';
import categoriesRouter from './routes/categories.js';
import creditsRouter from './routes/credits.js';
import suiteTemplatesRouter from './routes/suiteTemplates.js';
import assetsRouter from './routes/assets.js';
import announcementsRouter from './routes/announcements.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3001;

const app = express();

// Security response headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '20mb' }));
app.use(attachAuth);

// Protected media serving: enforces auth + per-user output isolation
app.get('/media/outputs/:filename', requireAuth, (req, res) => {
  const filename = path.basename(req.params.filename);
  const publicUrl = `/media/outputs/${filename}`;
  const fullPath = path.join(OUTPUTS_DIR, filename);

  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: '媒体文件不存在' });
  }

  if (req.user.role !== 'admin') {
    const ownerRow = db
      .prepare('SELECT user_id FROM generations WHERE output_url = ? LIMIT 1')
      .get(publicUrl);
    if (!ownerRow || ownerRow.user_id !== req.user.id) {
      return res.status(403).json({ error: '无权访问他人生成作品' });
    }
  }

  res.sendFile(filename, {
    root: OUTPUTS_DIR,
    headers: { 'Cache-Control': 'private, max-age=3600' }
  });
});

app.get('/media/uploads/:filename', requireAuth, (req, res) => {
  const filename = path.basename(req.params.filename);
  const fullPath = path.join(UPLOADS_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({ error: '参考图文件不存在' });
  }
  res.sendFile(filename, {
    root: UPLOADS_DIR,
    headers: { 'Cache-Control': 'private, max-age=3600' }
  });
});

app.get('/media/avatars/:filename', requireAuth, (req, res) => {
  const filename = path.basename(req.params.filename);
  const fullPath = path.join(AVATARS_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({ error: '头像文件不存在' });
  }
  res.sendFile(filename, {
    root: AVATARS_DIR,
    headers: { 'Cache-Control': 'private, max-age=86400' }
  });
});

// HMAC-SHA256 signed expiring media endpoint so SCAPI can fetch reference images
// without exposing /media/uploads or /media/outputs publicly.
app.get('/media/signed/:scope/:filename', (req, res) => {
  const scope = req.params.scope;
  const filename = path.basename(req.params.filename || '');
  const exp = String(req.query.exp || '');
  const sig = String(req.query.sig || '');

  if (!verifySignedMediaToken(scope, filename, exp, sig)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(403).json({ error: '签名无效或已过期' });
  }

  const baseDir = scope === 'uploads' ? UPLOADS_DIR : OUTPUTS_DIR;
  const fullPath = path.join(baseDir, filename);
  if (!fs.existsSync(fullPath)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({ error: '媒体文件不存在' });
  }

  res.sendFile(filename, {
    root: baseDir,
    headers: { 'Cache-Control': 'private, max-age=300' }
  });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/providers', providersRouter);
app.use('/api/models', modelsRouter);
app.use('/api/generations', generationsRouter);
app.use('/api/uploads', uploadsRouter);
app.use('/api/prompts', promptsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/styles', stylesRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/credits', creditsRouter);
app.use('/api/suite-templates', suiteTemplatesRouter);
app.use('/api/assets', assetsRouter);
app.use('/api/announcements', announcementsRouter);

// Serve built Vue frontend in production if client/dist exists
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/media/')) return next();
    res.sendFile('index.html', { root: clientDist });
  });
}

// Global error handler — always scrubs potential API keys / tokens & disables caching on errors
app.use((err, _req, res, _next) => {
  const safeMsg = sanitizeLogText(err?.message || '服务器内部错误');
  console.error('[Server Error]', safeMsg);
  res.setHeader('Cache-Control', 'no-store');
  res.status(err.status || 500).json({
    error: safeMsg
  });
});

app.listen(PORT, () => {
  console.log(`Lightning Space API server running at http://localhost:${PORT}`);
  const recovered = recoverPendingJobs();
  if (recovered.resumed > 0 || recovered.interrupted > 0) {
    console.log(
      `[TaskQueue] 已恢复 ${recovered.resumed} 个未完成任务轮询，标记 ${recovered.interrupted} 个中断提交任务`
    );
  }
  if (!isAdminInitialized()) {
    ensureSetupTokenIfUninitialized();
    console.log(
      '[安全初始化提示] 系统尚未创建管理员账号。请运行 `npm --prefix server run init-admin`，或在浏览器初始化页面填入 server/data/.setup-token 中的一次性令牌创建首个管理员。'
    );
  }
});
