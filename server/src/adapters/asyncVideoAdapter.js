import {
  downloadRemoteMedia,
  getValueByPath,
  joinUrl,
  readLocalUploadAsDataUrl
} from '../utils/media.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTaskId(json, customPath) {
  const candidates = [
    customPath,
    'id',
    'task_id',
    'data.id',
    'data.task_id',
    'result.id',
    'result.task_id'
  ].filter(Boolean);
  for (const p of candidates) {
    const val = getValueByPath(json, p);
    if (typeof val === 'string' || typeof val === 'number') return String(val);
  }
  return '';
}

function extractStatus(json, customPath) {
  const candidates = [
    customPath,
    'status',
    'state',
    'data.status',
    'data.task_status',
    'data.state',
    'task_status'
  ].filter(Boolean);
  for (const p of candidates) {
    const val = getValueByPath(json, p);
    if (typeof val === 'string') return val.toLowerCase();
  }
  return '';
}

function extractVideoUrl(json, customPath) {
  const candidates = [
    customPath,
    'video_url',
    'url',
    'output',
    'data.video_url',
    'data.url',
    'data.output',
    'data.output.video_url',
    'data.videos[0].url',
    'data.task_result.videos[0].url',
    'data.works[0].resource.resource',
    'outputs[0]',
    'result.video_url',
    'result.url'
  ].filter(Boolean);

  for (const p of candidates) {
    const val = getValueByPath(json, p);
    if (typeof val === 'string' && /^https?:\/\//i.test(val)) return val;
  }
  return '';
}

function extractProgress(json, attempt, maxAttempts) {
  const raw =
    getValueByPath(json, 'progress') ??
    getValueByPath(json, 'data.progress') ??
    getValueByPath(json, 'percentage');

  if (typeof raw === 'number' && !Number.isNaN(raw)) {
    return Math.max(10, Math.min(95, Math.round(raw <= 1 ? raw * 100 : raw)));
  }
  if (typeof raw === 'string') {
    const num = parseFloat(raw.replace('%', ''));
    if (!Number.isNaN(num)) return Math.max(10, Math.min(95, Math.round(num)));
  }
  return Math.min(90, 15 + Math.round((attempt / Math.max(1, maxAttempts)) * 75));
}

export async function runAsyncVideoAdapter({ job, provider, model, modelConfig, onProgress }) {
  if (!provider.api_key) {
    throw new Error(`渠道「${provider.name}」尚未配置 API Key，请先在右上角「接口配置」中填写`);
  }

  const customHeaders = provider.custom_headers_obj || {};
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${provider.api_key}`,
    ...customHeaders
  };

  onProgress({ progress: 10, remote_status: '正在向中转站提交视频任务...' });

  const submitUrl = joinUrl(provider.base_url, modelConfig.submitPath || '/v1/videos/generations');
  const payload = {
    model: model.model_key,
    prompt: job.prompt,
    aspect_ratio: job.aspect_ratio || '16:9',
    duration: job.duration || 5,
    ...(job.negative_prompt ? { negative_prompt: job.negative_prompt } : {}),
    ...(modelConfig.extraBody || {})
  };

  if (job.reference_image_url) {
    const uploadInfo = readLocalUploadAsDataUrl(job.reference_image_url);
    if (uploadInfo) {
      const refField = modelConfig.referenceImageField || 'image';
      payload[refField] = uploadInfo.dataUrl;
    }
  }

  const submitResp = await fetch(submitUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });

  const submitText = await submitResp.text();
  let submitJson;
  try {
    submitJson = JSON.parse(submitText);
  } catch {
    throw new Error(`视频任务提交返回非 JSON (${submitResp.status}): ${submitText.slice(0, 240)}`);
  }

  if (!submitResp.ok) {
    const errMsg = submitJson?.error?.message || submitJson?.message || submitText.slice(0, 240);
    throw new Error(`视频任务提交失败 (${submitResp.status}): ${errMsg}`);
  }

  // Some relays return the finished video URL directly
  const immediateUrl = extractVideoUrl(submitJson, modelConfig.resultUrlPath);
  if (immediateUrl) {
    onProgress({ progress: 88, remote_status: '正在下载视频文件...' });
    const saved = await downloadRemoteMedia(immediateUrl, 'video/mp4', 'vid');
    return {
      outputUrl: saved.publicUrl,
      remoteOutputUrl: immediateUrl,
      mimeType: saved.mimeType,
      width: job.width,
      height: job.height
    };
  }

  const taskId = extractTaskId(submitJson, modelConfig.taskIdPath);
  if (!taskId) {
    throw new Error(`未能从响应中提取任务 ID，请在模型高级配置中指定 taskIdPath：${submitText.slice(0, 240)}`);
  }

  onProgress({
    progress: 18,
    remote_task_id: taskId,
    remote_status: `任务已提交 (${taskId})，等待云端渲染...`
  });

  const statusTemplate = modelConfig.statusPath || '/v1/videos/generations/{task_id}';
  const pollIntervalMs = Number(modelConfig.pollIntervalMs) || 3000;
  const maxPollAttempts = Number(modelConfig.maxPollAttempts) || 120;

  for (let attempt = 1; attempt <= maxPollAttempts; attempt++) {
    await sleep(pollIntervalMs);

    const statusPath = statusTemplate.replace('{task_id}', encodeURIComponent(taskId));
    const statusUrl = joinUrl(provider.base_url, statusPath);
    const pollResp = await fetch(statusUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${provider.api_key}`,
        ...customHeaders
      }
    });

    const pollText = await pollResp.text();
    let pollJson;
    try {
      pollJson = JSON.parse(pollText);
    } catch {
      continue;
    }

    if (!pollResp.ok) {
      const errMsg = pollJson?.error?.message || pollJson?.message || pollText.slice(0, 200);
      throw new Error(`轮询任务状态失败 (${pollResp.status}): ${errMsg}`);
    }

    const status = extractStatus(pollJson, modelConfig.statusFieldPath);
    const videoUrl = extractVideoUrl(pollJson, modelConfig.resultUrlPath);

    if (
      videoUrl &&
      (!status || ['succeeded', 'completed', 'success', 'done', 'finished'].includes(status))
    ) {
      onProgress({ progress: 92, remote_status: '渲染完成，正在保存到本地画廊...' });
      const saved = await downloadRemoteMedia(videoUrl, 'video/mp4', 'vid');
      return {
        outputUrl: saved.publicUrl,
        remoteOutputUrl: videoUrl,
        mimeType: saved.mimeType,
        width: job.width,
        height: job.height
      };
    }

    if (['failed', 'error', 'cancelled', 'canceled', 'timeout'].includes(status)) {
      const failReason =
        pollJson?.fail_reason ||
        pollJson?.error?.message ||
        pollJson?.data?.fail_reason ||
        pollJson?.message ||
        `云端返回状态: ${status}`;
      throw new Error(`视频生成失败：${failReason}`);
    }

    const progress = extractProgress(pollJson, attempt, maxPollAttempts);
    onProgress({
      progress,
      remote_status: `云端渲染中 (${status || 'processing'})...`
    });
  }

  throw new Error('视频生成轮询超时，请稍后在中转站后台检查任务状态');
}
