import {
  downloadRemoteMedia,
  joinUrl,
  readLocalUploadAsDataUrl,
  saveBase64ToOutputs
} from '../utils/media.js';

export async function runOpenAIImageAdapter({ job, provider, model, modelConfig, onProgress }) {
  if (!provider.api_key) {
    throw new Error(`渠道「${provider.name}」尚未配置 API Key，请先在右上角「接口配置」中填写`);
  }

  onProgress({ progress: 15, remote_status: '正在请求中转站生图接口...' });

  const customHeaders = provider.custom_headers_obj || {};

  // Collect main image + up to 8 reference images (or fallback single reference_image_url)
  const mainUpload = job.main_image_url ? readLocalUploadAsDataUrl(job.main_image_url) : null;
  const multiRefUploads = Array.isArray(job.reference_images_list)
    ? job.reference_images_list
        .slice(0, 8)
        .map((u) => readLocalUploadAsDataUrl(u))
        .filter(Boolean)
    : [];
  const fallbackRef =
    !mainUpload && multiRefUploads.length === 0 && job.reference_image_url
      ? readLocalUploadAsDataUrl(job.reference_image_url)
      : null;

  const allImages = [
    ...(mainUpload ? [mainUpload] : []),
    ...multiRefUploads,
    ...(fallbackRef ? [fallbackRef] : [])
  ];

  const hasReference = allImages.length > 0;
  const useMultipartEdits = Boolean(hasReference && modelConfig.useEditsEndpoint);

  let response;
  if (useMultipartEdits) {
    const url = joinUrl(provider.base_url, modelConfig.editsEndpoint || '/v1/images/edits');
    const form = new FormData();
    form.append('model', model.model_key);
    form.append('prompt', job.prompt);
    form.append('size', job.size || '1024x1024');
    form.append('n', '1');
    const fieldName = allImages.length > 1 ? 'image[]' : 'image';
    for (const imgInfo of allImages) {
      const blob = new Blob([imgInfo.buffer], { type: imgInfo.mime });
      form.append(fieldName, blob, imgInfo.filename);
    }

    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${provider.api_key}`,
        ...customHeaders
      },
      body: form
    });
  } else {
    const url = joinUrl(provider.base_url, modelConfig.endpoint || '/v1/images/generations');
    const payload = {
      model: model.model_key,
      prompt: job.negative_prompt
        ? `${job.prompt}\nNegative prompt: ${job.negative_prompt}`
        : job.prompt,
      n: 1,
      size: job.size || '1024x1024',
      ...(modelConfig.passAspectRatio ? { aspect_ratio: job.aspect_ratio } : {}),
      ...(modelConfig.extraBody || {})
    };

    if (hasReference) {
      const refField = modelConfig.referenceImageField || 'image';
      payload[refField] = allImages[0].dataUrl;
      if (allImages.length > 1) {
        payload.images = allImages.map((img) => img.dataUrl);
      }
      if (multiRefUploads.length > 0) {
        payload.reference_images = multiRefUploads.map((img) => img.dataUrl);
      }
    }

    if (job.seed && !Number.isNaN(Number(job.seed))) {
      payload.seed = Number(job.seed);
    }

    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.api_key}`,
        ...customHeaders
      },
      body: JSON.stringify(payload)
    });
  }

  const rawText = await response.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error(`中转站返回非 JSON 响应 (${response.status}): ${rawText.slice(0, 240)}`);
  }

  if (!response.ok) {
    const errMsg = json?.error?.message || json?.message || rawText.slice(0, 240);
    throw new Error(`中转站生图失败 (${response.status}): ${errMsg}`);
  }

  onProgress({ progress: 75, remote_status: '已获得生成结果，正在保存到本地...' });

  const firstItem = Array.isArray(json?.data) ? json.data[0] : json?.output?.[0] || json;
  const b64 = firstItem?.b64_json || firstItem?.base64;
  const remoteUrl = firstItem?.url || firstItem?.image_url;

  if (b64) {
    const saved = saveBase64ToOutputs(b64, 'image/png', 'img');
    return {
      outputUrl: saved.publicUrl,
      remoteOutputUrl: '',
      mimeType: saved.mimeType,
      width: job.width,
      height: job.height
    };
  }

  if (remoteUrl) {
    const saved = await downloadRemoteMedia(remoteUrl, 'image/png', 'img');
    return {
      outputUrl: saved.publicUrl,
      remoteOutputUrl: remoteUrl,
      mimeType: saved.mimeType,
      width: job.width,
      height: job.height
    };
  }

  throw new Error(`中转站返回数据中未找到图片地址或 base64：${rawText.slice(0, 260)}`);
}
