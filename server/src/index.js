import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, isAdminInitialized, OUTPUTS_DIR, UPLOADS_DIR } from './db.js';
import { attachAuth, requireAuth } from './middleware/auth.js';
import { sanitizeLogText } from './utils/security.js';
import authRouter, { ensureSetupTokenIfUninitialized } from './routes/auth.js';
import adminRouter from './routes/admin.js';
import providersRouter from './routes/providers.js';
import modelsRouter from './routes/models.js';
import generationsRouter from './routes/generations.js';
import uploadsRouter from './routes/uploads.js';
import promptsRouter from './routes/prompts.js';
import settingsRouter from './routes/settings.js';
import stylesRouter from './routes/styles.js';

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

  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(fullPath);
});

app.get('/media/uploads/:filename', requireAuth, (req, res) => {
  const filename = path.basename(req.params.filename);
  const fullPath = path.join(UPLOADS_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: '参考图文件不存在' });
  }
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(fullPath);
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

// Serve built Vue frontend in production if client/dist exists
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/media/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Global error handler — always scrubs potential API keys / tokens
app.use((err, _req, res, _next) => {
  const safeMsg = sanitizeLogText(err?.message || '服务器内部错误');
  console.error('[Server Error]', safeMsg);
  res.status(err.status || 500).json({
    error: safeMsg
  });
});

app.listen(PORT, () => {
  console.log(`Lightning Space API server running at http://localhost:${PORT}`);
  if (!isAdminInitialized()) {
    ensureSetupTokenIfUninitialized();
    console.log(
      '[安全初始化提示] 系统尚未创建管理员账号。请运行 `npm --prefix server run init-admin`，或在浏览器初始化页面填入 server/data/.setup-token 中的一次性令牌创建首个管理员。'
    );
  }
});
