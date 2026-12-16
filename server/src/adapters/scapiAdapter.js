import {
  SCAPI_BASE_URL,
  SCAPI_DETAIL_ENDPOINT,
  getScapiModelSpec
} from '../config/scapiModels.js';
import { downloadRemoteMedia, joinUrl } from '../utils/media.js';
import { resolvePublicReferenceUrls } from '../utils/publicMedia.js';
import { sanitizeLogText } from '../utils/security.js';

function getScapiApiKey() {
  return String(process.env.SCAPI_API_KEY || '').trim();
}

export function isScapiConfigured() {
  return Boolean(getScapiApiKey());
}

export function getScapiBaseUrl(provider) {
  const envBase = String(process.env.SCAPI_BASE_URL || '').trim().replace(/\/+$/, '');
  if (envBase) return envBase;
  const provBase = String(provider?.base_url || '').trim().replace(/\/+$/, '');
  return provBase || SCAPI_BASE_URL;
}

function buildScapiHeaders(apiKey) {
  // Per official SCAPI docs (/doc/47, /doc/55, /doc/78, /doc/87, /doc/89, /doc/91, /doc/109):
  // Authorization carries the raw API key (NOT "Bearer <key>") and is never placed in URL query strings.
  return {
    Authorization: apiKey,
    'Content-Type': 'application/json'
  };
}

function scrubScapiError(message, apiKey) {
  let clean = sanitizeLogText(String(message || '未知错误'));
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join('[REDACTED]');
  }
  return clean;
}

/**
 * Collect ordered reference image URLs for a generation job.
 *   - ecom / material: [main_image_url, ...reference_images_list]
 *   - i2i: reference_images_list (or fallback reference_image_url)
 */
export function collectJobReferenceImages(job) {
  const refs = [];
  if (job.main_image_url) refs.push(job.main_image_url);
  if (Array.isArray(job.reference_images_list) && job.reference_images_list.length > 0) {
    for (const u of job.reference_images_list) {
      if (u && !refs.includes(u)) refs.push(u);
    }
  } else if (job.reference_image_url && !refs.includes(job.reference_image_url)) {
    refs.push(job.reference_image_url);
  }
  return refs;
}

/**
 * Step 1: Submit an async image generation task to SCAPI and return its remote task ID.
 */
export async function submitScapiTask({ job, provider, model, modelConfig = {} }) {
  const apiKey = getScapiApiKey();
  if (!apiKey) {
    throw new Error('服务端尚未配置 SCAPI_API_KEY 环境变量，请联系管理员完成服务端密钥配置');
  }

  const spec = getScapiModelSpec(model.model_key);
  if (!spec) {
    throw new Error(`未找到 SCAPI 模型「${model.display_name}」的接口适配器配置`);
  }

  const rawRefs = collectJobReferenceImages(job);
  const publicReferenceUrls = await resolvePublicReferenceUrls(rawRefs);

  const extraParams =
    typeof job.extra_params === 'string'
      ? (() => {
          try {
            return JSON.parse(job.extra_params || '{}');
          } catch {
            return {};
          }
        })()
      : { ...(job.extra_params || {}) };

  if (extraParams.last_frame_url) {
    const resolvedLast = await resolvePublicReferenceUrls([extraParams.last_frame_url]);
    if (resolvedLast[0]) {
      extraParams.resolved_last_frame = resolvedLast[0];
    }
  }

  const payload = spec.buildPayload({
    prompt: job.prompt,
    negativePrompt: job.negative_prompt,
    aspectRatio: job.aspect_ratio,
    resolution: job.resolution || extraParams.resolution,
    outputFormat: job.output_format || extraParams.output_format,
    duration: job.duration,
    mode: job.mode,
    referenceUrls: publicReferenceUrls,
    extraParams
  });

  const baseUrl = getScapiBaseUrl(provider);
  const endpoint = modelConfig.endpoint || spec.endpoint;
  const submitUrl = joinUrl(baseUrl, endpoint);

  let resp;
  try {
    resp = await fetch(submitUrl, {
      method: 'POST',
      headers: buildScapiHeaders(apiKey),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30_000)
    });
  } catch (err) {
    throw new Error(`连接 SCAPI 接口失败: ${scrubScapiError(err?.message, apiKey)}`);
  }

  const rawText = await resp.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error(`SCAPI 返回非 JSON 响应 (${resp.status})`);
  }

  if (!resp.ok) {
    const errDetail = json?.msg || json?.message || json?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`SCAPI 提交生图任务失败 (${resp.status}): ${scrubScapiError(errDetail, apiKey)}`);
  }

  const parsed = spec.parseSubmitResponse(json);
  return {
    taskId: parsed.taskId,
    spec,
    endpoint
  };
}

/**
 * Step 2: Query an existing SCAPI async task status via GET /api/async/detail?id=<taskId>.
 */
export async function queryScapiTaskStatus({ taskId, provider, model, modelConfig = {} }) {
  const apiKey = getScapiApiKey();
  if (!apiKey) {
    throw new Error('服务端尚未配置 SCAPI_API_KEY 环境变量，无法查询任务状态');
  }

  const spec = getScapiModelSpec(model?.model_key);
  const baseUrl = getScapiBaseUrl(provider);
  const statusEndpoint = modelConfig.statusEndpoint || spec?.statusEndpoint || SCAPI_DETAIL_ENDPOINT;
  const detailUrl = `${joinUrl(baseUrl, statusEndpoint)}?id=${encodeURIComponent(taskId)}`;

  let resp;
  try {
    resp = await fetch(detailUrl, {
      method: 'GET',
      headers: buildScapiHeaders(apiKey),
      signal: AbortSignal.timeout(20_000)
    });
  } catch (err) {
    throw new Error(`查询 SCAPI 任务状态网络失败: ${scrubScapiError(err?.message, apiKey)}`);
  }

  const rawText = await resp.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch {
    return {
      state: 'running',
      statusCode: 1,
      remoteStatus: `云端处理中 (HTTP ${resp.status})...`,
      urls: [],
      errorMessage: ''
    };
  }

  if (!resp.ok) {
    const errDetail = json?.msg || json?.message || json?.error?.message || `HTTP ${resp.status}`;
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(`SCAPI 鉴权失败 (${resp.status}): 请检查服务端 SCAPI_API_KEY 配置`);
    }
    return {
      state: 'running',
      statusCode: 1,
      remoteStatus: `查询波动 (${resp.status})，正在重试...`,
      urls: [],
      errorMessage: scrubScapiError(errDetail, apiKey)
    };
  }

  const parser = spec?.parseStatusResponse;
  const parsed = parser ? parser(json) : { state: 'failed', urls: [], errorMessage: '缺少状态解析器' };
  if (parsed.errorMessage) {
    parsed.errorMessage = scrubScapiError(parsed.errorMessage, apiKey);
  }
  return parsed;
}

/**
 * Step 3: Download the generated image from SCAPI's result URL and persist it locally.
 */
export async function downloadScapiOutput(remoteUrl, outputFormat = '', mediaType = 'image') {
  const fmt = String(outputFormat || '').toLowerCase();
  const isVideo = mediaType === 'video' || fmt === 'mp4' || fmt === 'webm' || fmt === 'mov';
  const fallbackMime = isVideo
    ? fmt === 'webm'
      ? 'video/webm'
      : fmt === 'mov'
        ? 'video/quicktime'
        : 'video/mp4'
    : fmt === 'jpeg' || fmt === 'jpg'
      ? 'image/jpeg'
      : fmt === 'webp'
        ? 'image/webp'
        : fmt === 'gif'
          ? 'image/gif'
          : fmt === 'svg'
            ? 'image/svg+xml'
            : 'image/png';

  const saved = await downloadRemoteMedia(remoteUrl, fallbackMime, isVideo ? 'scapi-vid' : 'scapi');
  return {
    outputUrl: saved.publicUrl,
    remoteOutputUrl: remoteUrl,
    mimeType: saved.mimeType
  };
}

/**
 * Admin-only connection test for SCAPI without triggering a paid generation.
 * Sends a lightweight GET /api/async/detail?id=healthcheck_probe to verify network & key auth.
 */
export async function testScapiConnection(provider) {
  const apiKey = getScapiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: '服务端环境变量 SCAPI_API_KEY 未配置，请在服务器环境或 .env 中设置后重启服务'
    };
  }

  const baseUrl = getScapiBaseUrl(provider);
  const probeUrl = `${joinUrl(baseUrl, SCAPI_DETAIL_ENDPOINT)}?id=connection_probe`;
  const start = Date.now();

  try {
    const resp = await fetch(probeUrl, {
      method: 'GET',
      headers: buildScapiHeaders(apiKey),
      signal: AbortSignal.timeout(12_000)
    });
    const latencyMs = Date.now() - start;
    const text = await resp.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // ignore non-json
    }

    if (resp.status === 401 || resp.status === 403 || Number(json?.code) === 401 || Number(json?.code) === 403) {
      return {
        ok: false,
        latency_ms: latencyMs,
        error: 'SCAPI 鉴权失败，请检查环境变量 SCAPI_API_KEY 是否有效'
      };
    }

    if (resp.status >= 500) {
      return {
        ok: false,
        latency_ms: latencyMs,
        error: `SCAPI 服务暂不可用 (${resp.status})`
      };
    }

    return {
      ok: true,
      latency_ms: latencyMs,
      message: `SCAPI 中转站连接正常 (${latencyMs}ms)，环境变量密钥已就绪`,
      remote_models: [
        'image_gpt_2.6_flare',
        'image_gpt_2.6',
        'image_gpt_2.5',
        'image_seedream_5.5',
        'image_nanoBanana_pro',
        'image_nanobanana_3'
      ]
    };
  } catch (err) {
    return {
      ok: false,
      error: `无法连接 SCAPI 中转站：${scrubScapiError(err?.message, apiKey)}`
    };
  }
}

/**
 * Standard adapter entry point (used if invoked directly outside the split queue).
 */
export async function runScapiAdapter({ job, provider, model, modelConfig = {}, onProgress }) {
  let taskId = job.remote_task_id || '';
  if (!taskId) {
    onProgress({ progress: 12, remote_status: '正在向 SCAPI 提交异步生图任务...' });
    const submitted = await submitScapiTask({ job, provider, model, modelConfig });
    taskId = submitted.taskId;
    onProgress({
      progress: 20,
      remote_task_id: taskId,
      remote_status: `已提交 SCAPI 任务 (${taskId.slice(0, 18)}...)，排队生成中...`
    });
  } else {
    onProgress({
      progress: Math.max(25, job.progress || 25),
      remote_status: `恢复轮询 SCAPI 任务 (${taskId.slice(0, 18)}...)...`
    });
  }

  const pollIntervalMs = Number(modelConfig.pollIntervalMs || process.env.SCAPI_POLL_INTERVAL_MS) || 2500;
  const maxPollAttempts = Number(modelConfig.maxPollAttempts || process.env.SCAPI_MAX_POLL_ATTEMPTS) || 120;

  for (let attempt = 1; attempt <= maxPollAttempts; attempt++) {
    await new Promise((r) => setTimeout(r, pollIntervalMs));
    const status = await queryScapiTaskStatus({ taskId, provider, model, modelConfig });

    if (status.state === 'succeeded') {
      onProgress({ progress: 92, remote_status: '生成完成，正在下载保存高清结果...' });
      const saved = await downloadScapiOutput(status.urls[0], job.output_format);
      return {
        ...saved,
        width: job.width,
        height: job.height
      };
    }

    if (status.state === 'failed') {
      throw new Error(status.errorMessage || 'SCAPI 生成任务失败');
    }

    const nextProgress = Math.min(88, 22 + Math.round((attempt / maxPollAttempts) * 66));
    onProgress({
      progress: nextProgress,
      remote_status: status.remoteStatus || '云端渲染中...'
    });
  }

  throw new Error('SCAPI 任务轮询超时，请稍后点击刷新或检查任务状态');
}
