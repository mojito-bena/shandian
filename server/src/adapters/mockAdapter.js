import crypto from 'node:crypto';
import { saveBufferToOutputs } from '../utils/media.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function pickPalette(seedHex) {
  const palettes = [
    ['#0f172a', '#3b82f6', '#a855f7', '#ec4899', '#38bdf8'],
    ['#090d16', '#06b6d4', '#10b981', '#6366f1', '#22d3ee'],
    ['#180d1e', '#f43f5e', '#f97316', '#eab308', '#fb7185'],
    ['#0b1320', '#6366f1', '#8b5cf6', '#14b8a6', '#c084fc'],
    ['#12101a', '#e11d48', '#7c3aed', '#2563eb', '#f472b6'],
    ['#0a1514', '#059669', '#0ea5e9', '#84cc16', '#34d399']
  ];
  const idx = parseInt(seedHex.slice(0, 4), 16) % palettes.length;
  return palettes[idx];
}

function createProceduralSvg({ prompt, width, height, isVideo, duration, seedText, mode, refCount }) {
  const hash = crypto.createHash('sha256').update(`${prompt}-${seedText}-${Date.now()}`).digest('hex');
  const [bg, c1, c2, c3, c4] = pickPalette(hash);

  const circles = [];
  for (let i = 0; i < 6; i++) {
    const n1 = parseInt(hash.slice(i * 4, i * 4 + 4), 16) / 65535;
    const n2 = parseInt(hash.slice(i * 4 + 4, i * 4 + 8), 16) / 65535;
    const n3 = parseInt(hash.slice(i * 4 + 8, i * 4 + 12), 16) / 65535;
    const cx = Math.round(width * (0.15 + n1 * 0.7));
    const cy = Math.round(height * (0.15 + n2 * 0.7));
    const r = Math.round(Math.min(width, height) * (0.16 + n3 * 0.28));
    const color = [c1, c2, c3, c4][i % 4];
    const dur = 6 + (i % 4) * 2.5;
    const dx = Math.round((n1 - 0.5) * 140);
    const dy = Math.round((n2 - 0.5) * 120);
    circles.push(
      isVideo
        ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" opacity="0.45" filter="url(#blur)">
            <animate attributeName="cx" values="${cx};${cx + dx};${cx}" dur="${dur}s" repeatCount="indefinite" />
            <animate attributeName="cy" values="${cy};${cy + dy};${cy}" dur="${dur}s" repeatCount="indefinite" />
            <animate attributeName="r" values="${r};${Math.round(r * 1.15)};${r}" dur="${dur}s" repeatCount="indefinite" />
          </circle>`
        : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" opacity="0.48" filter="url(#blur)" />`
    );
  }

  const rings = [];
  const centerX = Math.round(width * 0.5);
  const centerY = Math.round(height * 0.48);
  const baseRadius = Math.round(Math.min(width, height) * 0.24);
  for (let i = 0; i < 3; i++) {
    const rad = baseRadius + i * Math.round(Math.min(width, height) * 0.06);
    rings.push(
      isVideo
        ? `<circle cx="${centerX}" cy="${centerY}" r="${rad}" fill="none" stroke="${i % 2 === 0 ? c4 : c3}" stroke-width="${2.5 - i * 0.6}" stroke-dasharray="${16 + i * 10} ${12 + i * 8}" opacity="${0.55 - i * 0.12}">
            <animateTransform attributeName="transform" type="rotate" from="0 ${centerX} ${centerY}" to="${i % 2 === 0 ? 360 : -360} ${centerX} ${centerY}" dur="${14 + i * 6}s" repeatCount="indefinite" />
          </circle>`
        : `<circle cx="${centerX}" cy="${centerY}" r="${rad}" fill="none" stroke="${i % 2 === 0 ? c4 : c3}" stroke-width="${2.5 - i * 0.6}" stroke-dasharray="${18 + i * 12} ${12 + i * 6}" opacity="${0.52 - i * 0.12}" />`
    );
  }

  const trimmedPrompt = prompt.length > 52 ? `${prompt.slice(0, 52)}...` : prompt;
  const badgeText = isVideo
    ? `DEMO MOTION · ${duration || 5}s`
    : mode === 'material'
      ? 'MATERIAL TRANSFER DEMO · @图1 ← @图2材质'
      : mode === 'ecom'
        ? `AMAZON ECOM DEMO · 主图 + ${refCount || 0}张参考图`
        : mode === 'i2i' && refCount > 1
          ? `DEMO I2I · ${refCount}张参考垫图`
          : 'DEMO ARTWORK';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg}" />
      <stop offset="50%" stop-color="${c1}" stop-opacity="0.32" />
      <stop offset="100%" stop-color="${bg}" />
    </linearGradient>
    <linearGradient id="glass" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.16" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.03" />
    </linearGradient>
    <filter id="blur" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="${Math.round(Math.min(width, height) * 0.08)}" />
    </filter>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#ffffff" stroke-opacity="0.04" stroke-width="1" />
    </pattern>
  </defs>

  <rect width="100%" height="100%" fill="${bg}" />
  <rect width="100%" height="100%" fill="url(#bgGrad)" />
  <g>${circles.join('\n')}</g>
  <rect width="100%" height="100%" fill="url(#grid)" />

  <g>${rings.join('\n')}</g>

  <polygon points="${centerX},${centerY - Math.round(baseRadius * 0.55)} ${centerX + Math.round(baseRadius * 0.48)},${centerY + Math.round(baseRadius * 0.32)} ${centerX - Math.round(baseRadius * 0.48)},${centerY + Math.round(baseRadius * 0.32)}" fill="url(#glass)" stroke="#ffffff" stroke-opacity="0.28" stroke-width="2">
    ${isVideo ? `<animateTransform attributeName="transform" type="rotate" from="0 ${centerX} ${centerY}" to="360 ${centerX} ${centerY}" dur="18s" repeatCount="indefinite" />` : ''}
  </polygon>

  <rect x="36" y="${height - 134}" width="${width - 72}" height="96" rx="20" fill="#090d16" fill-opacity="0.62" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.5" />
  <text x="64" y="${height - 96}" fill="${c4}" font-family="Inter, system-ui, sans-serif" font-size="18" font-weight="700" letter-spacing="2">${escapeXml(badgeText)}</text>
  <text x="64" y="${height - 60}" fill="#f8fafc" font-family="Inter, PingFang SC, Microsoft YaHei, sans-serif" font-size="24" font-weight="500">${escapeXml(trimmedPrompt)}</text>
</svg>`;
}

export async function runMockAdapter({ job, onProgress }) {
  const isVideo = job.media_type === 'video';
  const steps = isVideo
    ? [
        { p: 18, status: '正在解析镜头脚本...', delay: 550 },
        { p: 46, status: '正在合成关键帧...', delay: 750 },
        { p: 78, status: '正在渲染动态过渡...', delay: 800 },
        { p: 95, status: '正在封装输出文件...', delay: 450 }
      ]
    : [
        { p: 30, status: '正在理解提示词...', delay: 380 },
        { p: 72, status: '正在精绘细节...', delay: 500 },
        { p: 95, status: '正在保存本地画廊...', delay: 250 }
      ];

  for (const step of steps) {
    await sleep(step.delay);
    onProgress({ progress: step.p, remote_status: step.status });
  }

  const width = job.width || 1024;
  const height = job.height || 1024;
  const refCount = Array.isArray(job.reference_images_list) ? job.reference_images_list.length : 0;
  const svg = createProceduralSvg({
    prompt: job.prompt,
    width,
    height,
    isVideo,
    duration: job.duration,
    seedText: job.seed || job.id,
    mode: job.mode,
    refCount
  });

  const saved = saveBufferToOutputs(Buffer.from(svg, 'utf-8'), 'image/svg+xml', isVideo ? 'demo-vid' : 'demo-img');
  return {
    outputUrl: saved.publicUrl,
    remoteOutputUrl: '',
    mimeType: saved.mimeType,
    width,
    height
  };
}
