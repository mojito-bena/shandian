import { Router } from 'express';
import { optimizePrompt } from '../adapters/promptOptimizer.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const INSPIRATION_PRESETS = [
  {
    title: '赛博雨夜街头',
    media_type: 'image',
    aspect_ratio: '16:9',
    prompt: '赛博朋克雨夜东京霓虹小巷，湿润柏油路面倒映着青紫色全息招牌，一位身穿透明机能雨衣的旅人背影，电影级丁达尔光束，35mm 胶片颗粒，超高细节'
  },
  {
    title: '新中式山水琉璃阁',
    media_type: 'image',
    aspect_ratio: '3:4',
    prompt: '云雾缭绕的悬崖之上矗立着一座半透明青玉琉璃阁楼，金色晨曦穿透云层洒落在飞檐翘角上，仙鹤掠过松林，国风厚涂与电影级体积光结合'
  },
  {
    title: '极简工业设计耳机',
    media_type: 'image',
    aspect_ratio: '1:1',
    prompt: '未来主义透明钛金属头戴式耳机产品摄影，悬浮在哑光黑曜石底座上方，柔和青白色边缘轮廓光，微距材质纹理，苹果官网级商业棚拍'
  },
  {
    title: '深海发光水母航拍',
    media_type: 'video',
    aspect_ratio: '16:9',
    prompt: '深海幽蓝海底，一群半透明生物荧光水母缓缓向上游动，触须随水流轻盈舒展，镜头缓慢环绕推进，微光粒子在海水中飘散，BBC 纪录片电影质感'
  },
  {
    title: '蒸汽朋克浮空城日出',
    media_type: 'video',
    aspect_ratio: '16:9',
    prompt: '晨光中的蒸汽朋克云端浮空城市，巨大黄铜齿轮缓缓转动，飞艇穿越金色云海，镜头从城市钟楼俯冲航拍，恢弘史诗级动态光影'
  }
];

router.get('/presets', (_req, res) => {
  res.json({ presets: INSPIRATION_PRESETS });
});

router.post('/optimize', async (req, res) => {
  try {
    const { prompt, media_type = 'image', provider_id = '' } = req.body || {};
    const result = await optimizePrompt({ prompt, mediaType: media_type, providerId: provider_id });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
