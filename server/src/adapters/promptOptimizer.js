import { db, safeJsonParse } from '../db.js';
import { decryptSecret } from '../utils/security.js';
import { joinUrl } from '../utils/media.js';

const LOCAL_ENHANCERS = {
  image: [
    'cinematic lighting, volumetric god rays, ultra detailed textures, 8k masterpiece, editorial photography composition, sharp focus, rich atmospheric depth',
    'studio rim lighting, subtle film grain, exquisite surface detail, dramatic color grading, museum-grade visual aesthetics, shallow depth of field'
  ],
  video: [
    'smooth dolly-in camera movement, cinematic 24fps motion blur, dynamic atmospheric lighting, natural physics, sweeping visual depth, filmic color palette',
    'slow orbital tracking shot, subtle ambient particles, fluid realistic motion, cinematic wide-angle lens, dramatic golden-hour rim light'
  ]
};

export async function optimizePrompt({ prompt, mediaType = 'image', providerId = '' }) {
  const clean = (prompt || '').trim();
  if (!clean) {
    throw new Error('请先输入基础创意描述');
  }

  // Try using a configured real OpenAI-compatible provider if available
  let provider = null;
  if (providerId) {
    provider = db.prepare('SELECT * FROM providers WHERE id = ? AND is_enabled = 1').get(providerId);
  }
  if (!provider) {
    provider = db
      .prepare("SELECT * FROM providers WHERE provider_type != 'mock' AND api_key != '' AND is_enabled = 1 ORDER BY created_at DESC LIMIT 1")
      .get();
  }

  const plainApiKey = provider ? decryptSecret(provider.api_key) : '';
  if (provider && plainApiKey && provider.provider_type !== 'mock') {
    try {
      const url = joinUrl(provider.base_url, '/v1/chat/completions');
      const customHeaders = safeJsonParse(provider.custom_headers, {});
      const sysPrompt =
        mediaType === 'video'
          ? '你是一位专业的 AI 视频导演与提示词专家。请将用户的简短想法扩展为一段画面感极强、包含主体动作、镜头运镜、光影氛围和电影质感的提示词。直接输出优化后的中文提示词，不要输出多余解释。'
          : '你是一位专业的 AI 视觉艺术总监与提示词专家。请将用户的简短想法扩展为一段构图精美、包含主体细节、光影质感、色彩氛围与画风的生图提示词。直接输出优化后的中文提示词，不要输出多余解释。';

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${plainApiKey}`,
          ...customHeaders
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.7,
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: clean }
          ]
        })
      });

      if (resp.ok) {
        const data = await resp.json();
        const enhanced = data?.choices?.[0]?.message?.content?.trim();
        if (enhanced) {
          return { optimizedPrompt: enhanced, source: 'relay-llm' };
        }
      }
    } catch {
      // Fallback smoothly to local cinematic template enhancement
    }
  }

  const suffixes = LOCAL_ENHANCERS[mediaType] || LOCAL_ENHANCERS.image;
  const pick = suffixes[clean.length % suffixes.length];
  const cnBoost =
    mediaType === 'video'
      ? `${clean}，电影级缓推运镜，自然流畅的动态光影与粒子氛围，高帧率细腻质感，${pick}`
      : `${clean}，大师级构图与光影层次，极致纹理细节，电影级调色，${pick}`;

  return { optimizedPrompt: cnBoost, source: 'local-template' };
}
