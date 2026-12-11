import {
  downloadRemoteMedia,
  joinUrl,
  readLocalUploadAsDataUrl,
  saveBase64ToOutputs
} from '../utils/media.js';

function extractMediaFromChatResponse(json) {
  const message = json?.choices?.[0]?.message;
  if (!message) return null;

  // 1. OpenRouter / Gemini style message.images array
  if (Array.isArray(message.images) && message.images.length > 0) {
    const img = message.images[0];
    const url = img?.image_url?.url || img?.url || (typeof img === 'string' ? img : null);
    if (url) return url;
  }

  // 2. Multimodal array content
  if (Array.isArray(message.content)) {
    for (const part of message.content) {
      if (part?.image_url?.url) return part.image_url.url;
      if (part?.inline_data?.data) {
        const mime = part.inline_data.mime_type || 'image/png';
        return `data:${mime};base64,${part.inline_data.data}`;
      }
      if (typeof part?.text === 'string') {
        const fromText = extractFromString(part.text);
        if (fromText) return fromText;
      }
    }
  }

  // 3. Plain markdown / text content
  if (typeof message.content === 'string') {
    return extractFromString(message.content);
  }

  return null;
}

function extractFromString(text) {
  if (!text) return null;
  // Data URL in markdown or raw text
  const dataUrlMatch = text.match(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/);
  if (dataUrlMatch) return dataUrlMatch[0];

  // Markdown image: ![alt](https://...)
  const mdMatch = text.match(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/);
  if (mdMatch) return mdMatch[1];

  // Raw URL pointing to image/video
  const urlMatch = text.match(/https?:\/\/[^\s"'<>)]+/);
  if (urlMatch) return urlMatch[0];

  return null;
}

export async function runOpenAIChatImageAdapter({ job, provider, model, modelConfig, onProgress }) {
  if (!provider.api_key) {
    throw new Error(`渠道「${provider.name}」尚未配置 API Key，请先在右上角「接口配置」中填写`);
  }

  onProgress({ progress: 18, remote_status: '正在请求对话式生图接口...' });

  const url = joinUrl(provider.base_url, modelConfig.endpoint || '/v1/chat/completions');
  const customHeaders = provider.custom_headers_obj || {};

  const ratioHint = job.aspect_ratio ? `Aspect ratio: ${job.aspect_ratio}.` : '';
  const negHint = job.negative_prompt ? `Avoid: ${job.negative_prompt}.` : '';
  const textPrompt = `${job.prompt}\n${ratioHint} ${negHint}`.trim();

  const userContent = [];

  if (job.main_image_url) {
    const mainUpload = readLocalUploadAsDataUrl(job.main_image_url);
    if (mainUpload) {
      userContent.push({
        type: 'text',
        text:
          job.mode === 'material'
            ? '【@图1 - 产品主体原图（唯一的产品主体、结构与构图依据）】'
            : '【主图 - 我自己的产品】'
      });
      userContent.push({
        type: 'image_url',
        image_url: { url: mainUpload.dataUrl }
      });
    }
  }

  const refList = Array.isArray(job.reference_images_list) ? job.reference_images_list : [];
  if (refList.length > 0) {
    const validRefs = refList
      .slice(0, 8)
      .map((u) => readLocalUploadAsDataUrl(u))
      .filter(Boolean);
    if (validRefs.length > 0) {
      if (job.mode === 'material') {
        userContent.push({
          type: 'text',
          text: '【@图2 - 材质与颜色参考图（仅作为材质、颜色及表面质感的参考来源）】'
        });
      } else if (job.mode === 'ecom') {
        userContent.push({
          type: 'text',
          text: `【参考图 / 竞品图（共 ${validRefs.length} 张）】`
        });
      } else if (validRefs.length > 1) {
        userContent.push({
          type: 'text',
          text: `【参考垫图（共 ${validRefs.length} 张）】`
        });
      }
      for (const refInfo of validRefs) {
        userContent.push({
          type: 'image_url',
          image_url: { url: refInfo.dataUrl }
        });
      }
    }
  } else if (!job.main_image_url && job.reference_image_url) {
    const uploadInfo = readLocalUploadAsDataUrl(job.reference_image_url);
    if (uploadInfo) {
      userContent.push({
        type: 'image_url',
        image_url: { url: uploadInfo.dataUrl }
      });
    }
  }

  userContent.push({ type: 'text', text: textPrompt });

  const payload = {
    model: model.model_key,
    stream: false,
    messages: [
      {
        role: 'user',
        content: userContent.length === 1 ? textPrompt : userContent
      }
    ],
    ...(modelConfig.extraBody || {})
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.api_key}`,
      ...customHeaders
    },
    body: JSON.stringify(payload)
  });

  const rawText = await response.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error(`对话式生图返回非 JSON (${response.status}): ${rawText.slice(0, 240)}`);
  }

  if (!response.ok) {
    const errMsg = json?.error?.message || json?.message || rawText.slice(0, 240);
    throw new Error(`对话式生图失败 (${response.status}): ${errMsg}`);
  }

  onProgress({ progress: 75, remote_status: '正在解析并下载图片...' });

  const mediaRef = extractMediaFromChatResponse(json);
  if (!mediaRef) {
    const snippet = typeof json?.choices?.[0]?.message?.content === 'string'
      ? json.choices[0].message.content.slice(0, 220)
      : rawText.slice(0, 220);
    throw new Error(`模型未返回可识别的图片链接或 Base64。返回内容摘要：${snippet}`);
  }

  if (mediaRef.startsWith('data:')) {
    const saved = saveBase64ToOutputs(mediaRef, 'image/png', 'chat-img');
    return {
      outputUrl: saved.publicUrl,
      remoteOutputUrl: '',
      mimeType: saved.mimeType,
      width: job.width,
      height: job.height
    };
  }

  const saved = await downloadRemoteMedia(mediaRef, 'image/png', 'chat-img');
  return {
    outputUrl: saved.publicUrl,
    remoteOutputUrl: mediaRef,
    mimeType: saved.mimeType,
    width: job.width,
    height: job.height
  };
}
