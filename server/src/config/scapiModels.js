/**
 * Independent SCAPI (https://api.scapi.net) model configuration & schema registry.
 *
 * Each model is configured strictly according to its official SCAPI API documentation:
 *   - GPT Image 2.6 Flare    : /doc/87  -> POST /api/async/image_gpt_2.6_flare
 *   - GPT-Image-2.6 Sunburst : /doc/88  -> POST /api/async/image_gpt_2.6_sunburst
 *   - GPT Image 2.6          : /doc/89  -> POST /api/async/image_gpt_2.6
 *   - GPT Image 2.5          : /doc/78  -> POST /api/async/image_gpt_2.5
 *   - Seedream 5.5           : /doc/91  -> POST /api/async/image_seedream_5.5
 *   - Seedream 5.0 Pro       : /doc/92  -> POST /api/async/image_seedream_5.0
 *   - Nano Banana Pro        : /doc/55  -> POST /api/async/image_nanoBanana_pro
 *   - Nano Banana 2.1        : /doc/83  -> POST /api/async/NanoBanana2.1
 *   - NanoBanana 3           : /doc/109 -> POST /api/async/image_nanobanana_3
 *   - Task Detail Query      : /doc/47  -> GET  /api/async/detail?id=<task_id>
 */

export const SCAPI_BASE_URL = 'https://api.scapi.net';
export const SCAPI_DETAIL_ENDPOINT = '/api/async/detail';
export const CREDITS_PER_YUAN = 100; // 1 元 = 100 积分

// Pixel dimension mapping required by GPT Image 2.6 (/doc/89) & GPT Image 2.5 (/doc/78)
export const GPT_PIXEL_ASPECT_MAP = {
  '1:1': '1024*1024',
  '16:9': '1280*720',
  '9:16': '720*1280',
  '4:3': '1152*864',
  '3:4': '864*1152',
  '3:2': '1536*1024',
  '2:3': '1024*1536',
  '5:4': '1120*896',
  '4:5': '896*1120',
  '21:9': '1456*624',
  '9:21': '624*1456',
  '1:3': '688*2048',
  '3:1': '2048*688',
  '2:1': '1536*768',
  '1:2': '768*1536'
};

const GPT_PIXEL_RATIOS = Object.keys(GPT_PIXEL_ASPECT_MAP);

function normalizePrompt(prompt, negativePrompt = '') {
  const cleanPrompt = String(prompt || '').trim();
  const cleanNeg = String(negativePrompt || '').trim();
  if (!cleanNeg) return cleanPrompt;
  return `${cleanPrompt}\n(Avoid: ${cleanNeg})`;
}

function normalizeResolutionUpper(val, allowed, fallback) {
  const clean = String(val || '').trim().toUpperCase();
  return allowed.includes(clean) ? clean : fallback;
}

function normalizeFormat(val, allowed, fallback) {
  let clean = String(val || '').trim().toLowerCase();
  if (clean === 'jpg') clean = 'jpeg';
  return allowed.includes(clean) ? clean : fallback;
}

function normalizeAspectRatio(val, allowed, fallback) {
  const clean = String(val || '').trim();
  return allowed.includes(clean) ? clean : fallback;
}

/**
 * Common SCAPI async submit response parser.
 * Official response example:
 *   { "code": 200, "msg": "成功", "data": { "id": "image_..." } }
 */
export function parseScapiSubmitResponse(json) {
  if (!json || typeof json !== 'object') {
    throw new Error('SCAPI 返回了无法解析的响应格式');
  }
  const code = Number(json.code);
  if (Number.isFinite(code) && code !== 200 && code !== 0) {
    const msg = json.msg || json.message || json.error?.message || `错误码 ${code}`;
    throw new Error(`SCAPI 任务提交被拒绝: ${msg}`);
  }

  const taskId =
    json?.data?.id ||
    json?.data?.task_id ||
    json?.id ||
    json?.task_id ||
    '';

  if (!taskId || typeof taskId !== 'string') {
    const msg = json.msg || json.message || '未返回有效任务 ID';
    throw new Error(`SCAPI 未返回任务 ID: ${msg}`);
  }

  return {
    taskId: String(taskId).trim(),
    code: Number.isFinite(code) ? code : 200,
    message: String(json.msg || json.message || '')
  };
}

/**
 * Extract image URLs from SCAPI /api/async/detail response.
 * Official docs (/doc/47, /doc/103, /doc/109):
 *   data.result: ["https://..."]
 * Also supports defensive fallbacks if an upstream model returns a string or object.
 */
function extractScapiResultUrls(dataObj) {
  if (!dataObj || typeof dataObj !== 'object') return [];
  const urls = [];
  const pushIfUrl = (val) => {
    if (typeof val === 'string' && /^https?:\/\//i.test(val.trim())) {
      urls.push(val.trim());
    }
  };

  const rawResult = dataObj.result ?? dataObj.results ?? dataObj.output ?? dataObj.outputs;
  if (Array.isArray(rawResult)) {
    for (const item of rawResult) {
      if (typeof item === 'string') {
        pushIfUrl(item);
      } else if (item && typeof item === 'object') {
        pushIfUrl(item.url || item.video_url || item.image_url || item.img_url);
      }
    }
  } else if (typeof rawResult === 'string') {
    pushIfUrl(rawResult);
  } else if (rawResult && typeof rawResult === 'object') {
    pushIfUrl(rawResult.url || rawResult.video_url || rawResult.image_url || rawResult.img_url);
    if (Array.isArray(rawResult.urls)) {
      for (const u of rawResult.urls) pushIfUrl(u);
    }
  }

  if (urls.length === 0) {
    pushIfUrl(dataObj.video_url);
    pushIfUrl(dataObj.image_url);
    pushIfUrl(dataObj.img_url);
    pushIfUrl(dataObj.url);
  }

  return [...new Set(urls)];
}

/**
 * Common SCAPI /api/async/detail response parser (/doc/47).
 * Official status codes:
 *   0 = 初始化 (queued)
 *   1 = 进行中 (running)
 *   2 = 成功   (succeeded)
 *   3 = 失败   (failed)
 */
export function parseScapiStatusResponse(json) {
  if (!json || typeof json !== 'object') {
    return { state: 'running', statusCode: 1, remoteStatus: '解析任务状态中...', urls: [], errorMessage: '' };
  }

  const topCode = Number(json.code);
  if (Number.isFinite(topCode) && topCode !== 200 && topCode !== 0) {
    return {
      state: 'failed',
      statusCode: 3,
      remoteStatus: '任务查询失败',
      urls: [],
      errorMessage: String(json.msg || json.message || `状态查询返回错误码 ${topCode}`)
    };
  }

  const data = json.data && typeof json.data === 'object' ? json.data : json;
  const rawStatus = data.status;
  const numericStatus = typeof rawStatus === 'number' ? rawStatus : Number(rawStatus);
  const strStatus = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
  const urls = extractScapiResultUrls(data);
  const failMsg = String(data.message || data.fail_reason || data.error || json.msg || '').trim();

  if (numericStatus === 2 || ['succeeded', 'success', 'completed', 'done'].includes(strStatus)) {
    if (urls.length === 0) {
      return {
        state: 'failed',
        statusCode: 3,
        remoteStatus: '结果缺失',
        urls: [],
        errorMessage: failMsg || '远端任务显示成功，但未返回图片链接'
      };
    }
    return {
      state: 'succeeded',
      statusCode: 2,
      remoteStatus: '云端生成完成',
      urls,
      errorMessage: ''
    };
  }

  if (numericStatus === 3 || numericStatus === -1 || ['failed', 'fail', 'error', 'cancelled', 'canceled'].includes(strStatus)) {
    return {
      state: 'failed',
      statusCode: 3,
      remoteStatus: '生成失败',
      urls: [],
      errorMessage: failMsg || 'SCAPI 任务执行失败'
    };
  }

  if (numericStatus === 0 || ['pending', 'queued', 'init', 'initialized'].includes(strStatus)) {
    return {
      state: 'queued',
      statusCode: 0,
      remoteStatus: '云端排队初始化中...',
      urls: [],
      errorMessage: ''
    };
  }

  return {
    state: 'running',
    statusCode: 1,
    remoteStatus: '云端渲染生成中...',
    urls: [],
    errorMessage: ''
  };
}

/**
 * Official Phase-1 SCAPI Model Specifications.
 */
export const SCAPI_MODEL_SPECS = [
  {
    id: 'model-scapi-gpt-26-flare',
    modelKey: 'image_gpt_2.6_flare',
    displayName: 'GPT Image 2.6 Flare',
    docId: 87,
    endpoint: '/api/async/image_gpt_2.6_flare',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 10,
    description:
      'SCAPI · GPT Image 2.6 Flare（极速版）：支持 1K/2K/4K 清晰度、多参考图及 PNG/JPEG/WEBP/GIF/SVG 多格式输出',
    // Official SCAPI /doc/87 Billing: 0.10 元/次 -> 10 积分/张 (1元 = 100积分)
    pricing: {
      unit: '张',
      defaultCredits: 10,
      byResolution: { '1K': 10, '2K': 10, '4K': 10 },
      note: 'SCAPI 官方计费 0.10 元/次（10 积分/张）'
    },
    referenceField: 'urls',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: GPT_PIXEL_RATIOS,
      defaultAspectRatio: '1:1',
      resolutions: ['1K', '2K', '4K'],
      defaultResolution: '1K',
      formats: ['png', 'jpeg', 'webp', 'gif', 'svg'],
      defaultFormat: 'png',
      formatLabels: {
        png: 'PNG',
        jpeg: 'JPEG',
        webp: 'WEBP',
        gif: 'GIF',
        svg: 'SVG'
      },
      qualities: ['low', 'medium', 'high', 'max'],
      defaultQuality: 'medium',
      maxReferences: 8,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, outputFormat, referenceUrls, extraParams = {} }) {
      const cap = this.capabilities;
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        size: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        resolution: normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution),
        output_format: normalizeFormat(outputFormat, cap.formats, cap.defaultFormat),
        quality: cap.qualities.includes(String(extraParams.quality || '').toLowerCase())
          ? String(extraParams.quality).toLowerCase()
          : cap.defaultQuality
      };
      if (referenceUrls.length > 0) {
        payload.urls = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-gpt-26-sunburst',
    modelKey: 'image_gpt_2.6_sunburst',
    displayName: 'GPT-Image-2.6 Sunburst',
    docId: 88,
    endpoint: '/api/async/image_gpt_2.6_sunburst',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 11,
    description:
      'SCAPI · GPT-Image-2.6 Sunburst：支持 1K/2K/4K 高清输出、多参考图数组及 PNG/JPEG/WEBP/GIF/SVG 多格式',
    // Official SCAPI /doc/88 Billing: 0.10 元/次 -> 10 积分/张 (1元 = 100积分)
    pricing: {
      unit: '张',
      defaultCredits: 10,
      byResolution: { '1K': 10, '2K': 10, '4K': 10 },
      note: 'SCAPI 官方计费 0.10 元/次（10 积分/张）'
    },
    referenceField: 'urls',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: GPT_PIXEL_RATIOS,
      defaultAspectRatio: '1:1',
      resolutions: ['1K', '2K', '4K'],
      defaultResolution: '1K',
      formats: ['png', 'jpeg', 'webp', 'gif', 'svg'],
      defaultFormat: 'png',
      formatLabels: {
        png: 'PNG',
        jpeg: 'JPEG',
        webp: 'WEBP',
        gif: 'GIF',
        svg: 'SVG'
      },
      qualities: ['low', 'medium', 'high', 'max'],
      defaultQuality: 'medium',
      maxReferences: 8,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, outputFormat, referenceUrls, extraParams = {} }) {
      const cap = this.capabilities;
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        size: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        resolution: normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution),
        output_format: normalizeFormat(outputFormat, cap.formats, cap.defaultFormat),
        quality: cap.qualities.includes(String(extraParams.quality || '').toLowerCase())
          ? String(extraParams.quality).toLowerCase()
          : cap.defaultQuality
      };
      if (referenceUrls.length > 0) {
        payload.urls = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-gpt-26',
    modelKey: 'image_gpt_2.6',
    displayName: 'GPT Image 2.6',
    docId: 89,
    endpoint: '/api/async/image_gpt_2.6',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 11,
    description:
      'SCAPI · GPT Image 2.6（标准高精度版）：1K 画质，精准文字与构图还原，支持多张参考图融合',
    // Official SCAPI /doc/89 Billing: 0.10 元/次 -> 10 积分/张
    pricing: {
      unit: '张',
      defaultCredits: 10,
      byResolution: { '1K': 10 },
      note: 'SCAPI 官方计费 0.10 元/次（10 积分/张）'
    },
    referenceField: 'urls',
    referenceFormat: 'comma-string',
    capabilities: {
      aspectRatios: GPT_PIXEL_RATIOS,
      defaultAspectRatio: '1:1',
      resolutions: ['1K'],
      defaultResolution: '1K',
      formats: ['png'],
      defaultFormat: 'png',
      formatLabels: {
        png: 'PNG (默认)'
      },
      maxReferences: 8,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, referenceUrls }) {
      const cap = this.capabilities;
      const normalizedRatio = normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio);
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        aspectRatio: GPT_PIXEL_ASPECT_MAP[normalizedRatio] || '1024*1024'
      };
      if (referenceUrls.length > 0) {
        // Official /doc/89 requires comma-separated URL string for `urls`
        payload.urls = referenceUrls.slice(0, cap.maxReferences).join(',');
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-gpt-25',
    modelKey: 'image_gpt_2.5',
    displayName: 'GPT Image 2.5',
    docId: 78,
    endpoint: '/api/async/image_gpt_2.5',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 12,
    description:
      'SCAPI · GPT Image 2.5：稳定均衡的 OpenAI 图像生成与编辑模型，支持多参考图逗号拼接传入',
    // Official SCAPI /doc/78 Billing: 0.10 元/张 -> 10 积分/张
    pricing: {
      unit: '张',
      defaultCredits: 10,
      byResolution: { '1K': 10 },
      note: 'SCAPI 官方计费 0.10 元/张（10 积分/张）'
    },
    referenceField: 'urls',
    referenceFormat: 'comma-string',
    capabilities: {
      aspectRatios: GPT_PIXEL_RATIOS,
      defaultAspectRatio: '1:1',
      resolutions: ['1K'],
      defaultResolution: '1K',
      formats: ['png'],
      defaultFormat: 'png',
      formatLabels: {
        png: 'PNG (默认)'
      },
      maxReferences: 8,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, referenceUrls }) {
      const cap = this.capabilities;
      const normalizedRatio = normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio);
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        aspectRatio: GPT_PIXEL_ASPECT_MAP[normalizedRatio] || '1024*1024'
      };
      if (referenceUrls.length > 0) {
        // Official /doc/78 requires comma-separated URL string for `urls`
        payload.urls = referenceUrls.slice(0, cap.maxReferences).join(',');
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-seedream-55',
    modelKey: 'image_seedream_5.5',
    displayName: 'Seedream 5.5',
    docId: 91,
    endpoint: '/api/async/image_seedream_5.5',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 13,
    description:
      'SCAPI · 字节 Seedream 5.5：擅长商业电商海报与文字排版，支持 1K/2K 清晰度及最多 14 张参考图',
    // Tiered credit billing: 1K = 15 credits, 2K = 20 credits (1元 = 100积分)
    pricing: {
      unit: '张',
      defaultCredits: 15,
      byResolution: { '1K': 15, '2K': 20 },
      note: '按分辨率计费：1K 15 积分 / 2K 20 积分'
    },
    referenceField: 'images',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'],
      defaultAspectRatio: '1:1',
      resolutions: ['1K', '2K'],
      defaultResolution: '1K',
      formats: ['jpeg'],
      defaultFormat: 'jpeg',
      formatLabels: {
        jpeg: 'JPEG (默认)'
      },
      maxReferences: 14,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, referenceUrls }) {
      const cap = this.capabilities;
      const normalizedRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        // Official /doc/91 requires lowercase resolution ("1k" | "2k") and snake_case aspect_ratio
        resolution: normalizedRes.toLowerCase(),
        aspect_ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio)
      };
      if (referenceUrls.length > 0) {
        // Official /doc/91 uses `images` array
        payload.images = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-seedream-50-pro',
    modelKey: 'image_seedream_5.0',
    displayName: 'Seedream 5.0 Pro',
    docId: 92,
    endpoint: '/api/async/image_seedream_5.0',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 14,
    description:
      'SCAPI · 字节 Seedream 5.0 Pro：支持 1K/2K 分辨率、精准电商视觉呈现与最多 14 张参考图',
    // Tiered credit billing: 1K = 20 credits, 2K = 40 credits (1元 = 100积分)
    pricing: {
      unit: '张',
      defaultCredits: 20,
      byResolution: { '1K': 20, '2K': 40 },
      note: '按分辨率计费：1K 20 积分 / 2K 40 积分'
    },
    referenceField: 'images',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'],
      defaultAspectRatio: '1:1',
      resolutions: ['1K', '2K'],
      defaultResolution: '1K',
      formats: ['jpeg'],
      defaultFormat: 'jpeg',
      formatLabels: {
        jpeg: 'JPEG (默认)'
      },
      maxReferences: 14,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, referenceUrls }) {
      const cap = this.capabilities;
      const normalizedRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        // Official /doc/92 requires lowercase resolution ("1k" | "2k") and snake_case aspect_ratio
        resolution: normalizedRes.toLowerCase(),
        aspect_ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio)
      };
      if (referenceUrls.length > 0) {
        payload.images = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-nanobanana-pro',
    modelKey: 'image_nanoBanana_pro',
    displayName: 'Nano Banana Pro',
    docId: 55,
    endpoint: '/api/async/image_nanoBanana_pro',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 14,
    description:
      'SCAPI · Google Nano Banana Pro：支持 1K/2K/4K 高清输出、精准主体一致性与最多 14 张参考图',
    // Official SCAPI /doc/55 Billing: 0.30 元/张 -> 30 积分/张
    pricing: {
      unit: '张',
      defaultCredits: 30,
      byResolution: { '1K': 30, '2K': 30, '4K': 30 },
      note: 'SCAPI 官方计费 0.30 元/张（30 积分/张）'
    },
    referenceField: 'urls',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['auto', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9'],
      defaultAspectRatio: '1:1',
      resolutions: ['1K', '2K', '4K'],
      defaultResolution: '1K',
      formats: ['png'],
      defaultFormat: 'png',
      formatLabels: {
        png: 'PNG (默认)'
      },
      maxReferences: 14,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, referenceUrls }) {
      const cap = this.capabilities;
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        // Official /doc/55 uses `size` for resolution ("1K" | "2K" | "4K") and `aspectRatio` for ratio
        size: normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution),
        aspectRatio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio)
      };
      if (referenceUrls.length > 0) {
        payload.urls = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-nanobanana-21',
    modelKey: 'NanoBanana2.1',
    displayName: 'Nano Banana 2.1',
    docId: 83,
    endpoint: '/api/async/NanoBanana2.1',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 15,
    description:
      'SCAPI · Google Nano Banana 2.1：生成速度极快，支持 1K/2K/4K 清晰度、超宽比例及多参考图逗号拼接',
    // Official SCAPI /doc/83 Billing: 0.10 元/张 -> 10 积分/张 (1元 = 100积分)
    pricing: {
      unit: '张',
      defaultCredits: 10,
      byResolution: { '1K': 10, '2K': 10, '4K': 10 },
      note: 'SCAPI 官方计费 0.10 元/张（10 积分/张）'
    },
    referenceField: 'urls',
    referenceFormat: 'comma-string',
    capabilities: {
      aspectRatios: ['auto', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9', '1:4', '1:8', '4:1', '8:1'],
      defaultAspectRatio: '1:1',
      resolutions: ['1K', '2K', '4K'],
      defaultResolution: '1K',
      formats: ['png'],
      defaultFormat: 'png',
      formatLabels: {
        png: 'PNG (默认)'
      },
      maxReferences: 14,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, referenceUrls }) {
      const cap = this.capabilities;
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        // Official /doc/83 uses camelCase `imageSize` ("1K"|"2K"|"4K") and `aspectRatio`
        imageSize: normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution),
        aspectRatio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio)
      };
      if (referenceUrls.length > 0) {
        // Official /doc/83 requires comma-separated URL string for `urls`
        payload.urls = referenceUrls.slice(0, cap.maxReferences).join(',');
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-nanobanana-3',
    modelKey: 'image_nanobanana_3',
    displayName: 'NanoBanana 3',
    docId: 109,
    endpoint: '/api/async/image_nanobanana_3',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 15,
    description:
      'SCAPI · NanoBanana 3：支持最高 8K 超清画质（1K/2K/4K/8K）、透明 PNG / JPEG 输出与最多 14 张参考图',
    // Official SCAPI /doc/109 Billing: 1K=0.10元(10积分), 2K=0.15元(15积分), 4K=0.20元(20积分), 8K=0.30元(30积分)
    pricing: {
      unit: '张',
      defaultCredits: 10,
      byResolution: { '1K': 10, '2K': 15, '4K': 20, '8K': 30 },
      note: 'SCAPI 官方按分辨率计费：1K 0.10元(10积分) / 2K 0.15元(15积分) / 4K 0.20元(20积分) / 8K 0.30元(30积分)'
    },
    referenceField: 'images',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['auto', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9', '1:4', '4:1', '1:8', '8:1'],
      defaultAspectRatio: '1:1',
      resolutions: ['1K', '2K', '4K', '8K'],
      defaultResolution: '1K',
      formats: ['jpeg', 'png'],
      defaultFormat: 'jpeg',
      formatLabels: {
        jpeg: 'JPEG (默认不透明)',
        png: 'PNG (透明背景 RGBA)'
      },
      maxReferences: 14,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, outputFormat, referenceUrls, extraParams = {} }) {
      const cap = this.capabilities;
      const normalizedRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const normalizedFmt = normalizeFormat(outputFormat, cap.formats, cap.defaultFormat);
      // Official /doc/109: background=transparent outputs RGBA/PNG; opaque outputs JPEG
      const background =
        extraParams.background && ['auto', 'opaque', 'transparent'].includes(extraParams.background)
          ? extraParams.background
          : normalizedFmt === 'png'
            ? 'transparent'
            : 'opaque';

      const thinkingLevel = ['minimal', 'medium', 'high'].includes(extraParams.thinking_level)
        ? extraParams.thinking_level
        : 'minimal';

      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        // Official /doc/109: lowercase `resolution` ("1k"|"2k"|"4k"|"8k"), `size` is aspect ratio
        resolution: normalizedRes.toLowerCase(),
        size: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        background,
        thinking_level: thinkingLevel
      };
      if (referenceUrls.length > 0) {
        // Official /doc/109 uses `images` array
        payload.images = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },

  // ============================================================================
  // Official SCAPI Video Generation Models (https://api.scapi.net/)
  // ============================================================================
  {
    id: 'model-scapi-seedance-20',
    modelKey: 'video_seedance2.0_gz',
    displayName: 'Seedance 2.0',
    mediaType: 'video',
    docId: 106,
    endpoint: '/api/async/video_seedance2.0_gz',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 30,
    description:
      'SCAPI · 字节 Seedance 2.0：支持 480P~4K 多档画质、首尾帧控制与多图参考，电影级流畅运镜',
    // Official /doc/106 Billing: 480p=0.3元/秒(30积分), 720p=0.7元/秒(70积分), 1080p=1.5元/秒(150积分), 4k=3.5元/秒(350积分)
    pricing: {
      unit: '秒',
      perSecond: true,
      defaultCredits: 70,
      byResolution: { '480P': 30, '720P': 70, '1080P': 150, '4K': 350 },
      note: '按秒计费：480P 30积分/秒 · 720P 70积分/秒 · 1080P 150积分/秒 · 4K 350积分/秒'
    },
    referenceField: 'first_frame',
    referenceFormat: 'string-or-array',
    capabilities: {
      aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      defaultAspectRatio: '16:9',
      resolutions: ['480P', '720P', '1080P', '4K'],
      defaultResolution: '720P',
      durations: [5, 8, 10, 15],
      defaultDuration: 5,
      formats: ['mp4'],
      defaultFormat: 'mp4',
      formatLabels: { mp4: 'MP4' },
      maxReferences: 9,
      supportsReference: true,
      supportsFirstLastFrame: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, duration, referenceUrls, extraParams = {} }) {
      const cap = this.capabilities;
      const upperRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const safeDur = Math.max(4, Math.min(15, Math.round(Number(duration) || cap.defaultDuration)));
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        resolution: upperRes.toLowerCase(),
        aspect_ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        duration: safeDur
      };
      if (extraParams.resolved_last_frame) {
        if (referenceUrls[0]) payload.first_frame = referenceUrls[0];
        payload.last_frame = extraParams.resolved_last_frame;
      } else if (referenceUrls.length === 1) {
        payload.first_frame = referenceUrls[0];
      } else if (referenceUrls.length > 1) {
        payload.images = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-seedance-25',
    modelKey: 'video_seedance2.5_gz',
    displayName: 'Seedance 2.5',
    mediaType: 'video',
    docId: 104,
    endpoint: '/api/async/video_seedance2.5_gz',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 31,
    description:
      'SCAPI · 字节 Seedance 2.5 旗舰版：大幅强化物理真实感与人物动作连贯度，支持首尾帧及多参考图',
    // Official /doc/104 Billing: 480p=0.5元/秒(50积分), 720p=0.9元/秒(90积分), 1080p=2.5元/秒(250积分)
    pricing: {
      unit: '秒',
      perSecond: true,
      defaultCredits: 90,
      byResolution: { '480P': 50, '720P': 90, '1080P': 250 },
      note: '按秒计费：480P 50积分/秒 · 720P 90积分/秒 · 1080P 250积分/秒'
    },
    referenceField: 'first_frame',
    referenceFormat: 'string-or-array',
    capabilities: {
      aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      defaultAspectRatio: '16:9',
      resolutions: ['480P', '720P', '1080P'],
      defaultResolution: '720P',
      durations: [5, 8, 10, 15],
      defaultDuration: 5,
      formats: ['mp4'],
      defaultFormat: 'mp4',
      formatLabels: { mp4: 'MP4' },
      maxReferences: 10,
      supportsReference: true,
      supportsFirstLastFrame: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, duration, referenceUrls, extraParams = {} }) {
      const cap = this.capabilities;
      const upperRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const safeDur = Math.max(4, Math.min(30, Math.round(Number(duration) || cap.defaultDuration)));
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        resolution: upperRes.toLowerCase(),
        aspect_ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        duration: safeDur
      };
      if (extraParams.resolved_last_frame) {
        if (referenceUrls[0]) payload.first_frame = referenceUrls[0];
        payload.last_frame = extraParams.resolved_last_frame;
      } else if (referenceUrls.length === 1) {
        payload.first_frame = referenceUrls[0];
      } else if (referenceUrls.length > 1) {
        payload.images = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-gemini-omni-12-flash',
    modelKey: 'video_omni_flash_1.2',
    displayName: 'Gemini Omni 1.2 Flash',
    mediaType: 'video',
    docId: 90,
    endpoint: '/api/async/video_omni_flash_1.2',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 32,
    description:
      'SCAPI · Gemini Omni 1.2 Flash：高速多模态视频生成，支持 720P/1080P 高清横竖屏与参考图驱动',
    // Official /doc/90 Billing: 0.20 元/秒 -> 20 积分/秒
    pricing: {
      unit: '秒',
      perSecond: true,
      defaultCredits: 20,
      byResolution: { '720P': 20, '1080P': 20 },
      note: 'SCAPI 官方计费 0.20 元/秒（20 积分/秒）'
    },
    referenceField: 'media',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['16:9', '9:16'],
      defaultAspectRatio: '16:9',
      resolutions: ['720P', '1080P'],
      defaultResolution: '1080P',
      durations: [5, 8, 10, 15],
      defaultDuration: 5,
      formats: ['mp4'],
      defaultFormat: 'mp4',
      formatLabels: { mp4: 'MP4' },
      maxReferences: 6,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, duration, referenceUrls }) {
      const cap = this.capabilities;
      const upperRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const cleanRatio = normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio);
      const safeDur = Math.max(1, Math.min(15, Math.round(Number(duration) || cap.defaultDuration)));
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        // Official /doc/90 requires "720" | "1080" and ratio "1" (16:9) | "2" (9:16)
        resolution: upperRes === '720P' ? '720' : '1080',
        ratio: cleanRatio === '9:16' ? '2' : '1',
        duration: String(safeDur)
      };
      if (referenceUrls.length > 0) {
        payload.media = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-minimax-h3',
    modelKey: 'video_minimax_h3',
    displayName: 'MiniMax H3',
    mediaType: 'video',
    docId: 76,
    endpoint: '/api/async/video_minimax_h3',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 33,
    description:
      'SCAPI · 海螺 MiniMax H3：最高 2K 超清视频画质，擅长复杂镜头运动、首尾帧过渡与多图融合',
    // Official /doc/76 Billing: 0.30 元/秒 -> 30 积分/秒
    pricing: {
      unit: '秒',
      perSecond: true,
      defaultCredits: 30,
      byResolution: { '768P': 30, '2K': 30 },
      note: 'SCAPI 官方计费 0.30 元/秒（30 积分/秒）'
    },
    referenceField: 'first_frame',
    referenceFormat: 'string-or-comma',
    capabilities: {
      aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      defaultAspectRatio: '16:9',
      resolutions: ['768P', '2K'],
      defaultResolution: '2K',
      durations: [5, 8, 10, 15],
      defaultDuration: 5,
      formats: ['mp4'],
      defaultFormat: 'mp4',
      formatLabels: { mp4: 'MP4' },
      maxReferences: 9,
      supportsReference: true,
      supportsFirstLastFrame: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, duration, referenceUrls, extraParams = {} }) {
      const cap = this.capabilities;
      const upperRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const safeDur = Math.max(4, Math.min(15, Math.round(Number(duration) || cap.defaultDuration)));
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        resolution: upperRes === '768P' ? '768P' : '2K',
        ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        duration: String(safeDur)
      };
      // Official /doc/76: first_frame/last_frame and comma-separated `images` are mutually exclusive
      if (extraParams.resolved_last_frame) {
        if (referenceUrls[0]) payload.first_frame = referenceUrls[0];
        payload.last_frame = extraParams.resolved_last_frame;
      } else if (referenceUrls.length === 1) {
        payload.first_frame = referenceUrls[0];
      } else if (referenceUrls.length > 1) {
        payload.images = referenceUrls.slice(0, cap.maxReferences).join(',');
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-video-muse',
    modelKey: 'video_muse',
    displayName: 'video_muse',
    mediaType: 'video',
    docId: 84,
    endpoint: '/api/async/video_muse',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 34,
    description:
      'SCAPI · video_muse：支持最长 30~60 秒长镜头视频与原生音画同步创作，适合剧情与短视频带货',
    // Official /doc/84 Billing: 0.20 元/秒 -> 20 积分/秒
    pricing: {
      unit: '秒',
      perSecond: true,
      defaultCredits: 20,
      byResolution: { '标准': 20 },
      note: 'SCAPI 官方计费 0.20 元/秒（20 积分/秒）'
    },
    referenceField: 'images',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['16:9', '9:16'],
      defaultAspectRatio: '16:9',
      resolutions: ['标准'],
      defaultResolution: '标准',
      durations: [5, 10, 20, 30],
      defaultDuration: 5,
      formats: ['mp4'],
      defaultFormat: 'mp4',
      formatLabels: { mp4: 'MP4' },
      maxReferences: 6,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, duration, referenceUrls }) {
      const cap = this.capabilities;
      const allowedDurs = [5, 10, 20, 30, 40, 50, 60];
      const numDur = Math.round(Number(duration) || cap.defaultDuration);
      const safeDur = allowedDurs.includes(numDur) ? numDur : 5;
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        aspect_ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        duration: safeDur
      };
      if (referenceUrls.length > 0) {
        payload.images = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-wan-30',
    modelKey: 'video_wan_3.0_gz',
    displayName: 'Wan3.0',
    mediaType: 'video',
    docId: 107,
    endpoint: '/api/async/video_wan_3.0_gz',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 35,
    description:
      'SCAPI · 通义万相 Wan3.0：支持 480P/720P/1080P 多分辨率、多比例与多参考图一致性视频生成',
    // Official /doc/107 Billing: 480p=0.3元/秒(30积分), 720p=0.5元/秒(50积分), 1080p=0.7元/秒(70积分)
    pricing: {
      unit: '秒',
      perSecond: true,
      defaultCredits: 50,
      byResolution: { '480P': 30, '720P': 50, '1080P': 70 },
      note: '按秒计费：480P 30积分/秒 · 720P 50积分/秒 · 1080P 70积分/秒'
    },
    referenceField: 'images',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      defaultAspectRatio: '16:9',
      resolutions: ['480P', '720P', '1080P'],
      defaultResolution: '720P',
      durations: [5, 8, 10, 15],
      defaultDuration: 5,
      formats: ['mp4'],
      defaultFormat: 'mp4',
      formatLabels: { mp4: 'MP4' },
      maxReferences: 10,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, duration, referenceUrls }) {
      const cap = this.capabilities;
      const upperRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const safeDur = Math.max(2, Math.min(30, Math.round(Number(duration) || cap.defaultDuration)));
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        resolution: upperRes.toLowerCase(),
        aspect_ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        duration: safeDur
      };
      if (referenceUrls.length > 0) {
        payload.images = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-happywan',
    modelKey: 'video_happywan',
    displayName: 'HappyWan',
    mediaType: 'video',
    docId: 108,
    endpoint: '/api/async/video_happywan',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 36,
    description:
      'SCAPI · 通义 HappyWan：支持 4~45 秒超长单镜视频、480P/720P/1080P 多分辨率及最多 50 张参考图',
    // Official /doc/108 Billing: 480p=0.3元/秒(30积分), 720p=0.5元/秒(50积分), 1080p=0.7元/秒(70积分)
    pricing: {
      unit: '秒',
      perSecond: true,
      defaultCredits: 50,
      byResolution: { '480P': 30, '720P': 50, '1080P': 70 },
      note: '按秒计费：480P 30积分/秒 · 720P 50积分/秒 · 1080P 70积分/秒'
    },
    referenceField: 'images',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      defaultAspectRatio: '16:9',
      resolutions: ['480P', '720P', '1080P'],
      defaultResolution: '720P',
      durations: [5, 8, 10, 15, 30, 45],
      defaultDuration: 5,
      formats: ['mp4'],
      defaultFormat: 'mp4',
      formatLabels: { mp4: 'MP4' },
      maxReferences: 50,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, resolution, duration, referenceUrls, extraParams = {} }) {
      const cap = this.capabilities;
      const upperRes = normalizeResolutionUpper(resolution, cap.resolutions, cap.defaultResolution);
      const safeDur = Math.max(4, Math.min(45, Math.round(Number(duration) || cap.defaultDuration)));
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        resolution: upperRes.toLowerCase(),
        aspect_ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        duration: safeDur
      };
      if (referenceUrls.length > 0) {
        payload.images = referenceUrls.slice(0, cap.maxReferences);
      }
      if (Array.isArray(extraParams.audios) && extraParams.audios.length > 0) {
        payload.audios = extraParams.audios.slice(0, 10);
      }
      if (Array.isArray(extraParams.videos) && extraParams.videos.length > 0) {
        payload.videos = extraParams.videos.slice(0, 10);
      }
      if (Array.isArray(extraParams.video_durations) && extraParams.video_durations.length > 0) {
        payload.video_durations = extraParams.video_durations;
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  },
  {
    id: 'model-scapi-grok-imagine',
    modelKey: 'video_grok_imagine',
    displayName: 'grok_imagine',
    mediaType: 'video',
    docId: 62,
    endpoint: '/api/async/video_grok_imagine',
    statusEndpoint: SCAPI_DETAIL_ENDPOINT,
    sortOrder: 37,
    description:
      'SCAPI · xAI grok_imagine：高性价比创意视频模型（10 积分/秒），支持 6~10 秒动态视频与多图参考',
    // Official /doc/62 Billing: 0.10 元/秒 -> 10 积分/秒
    pricing: {
      unit: '秒',
      perSecond: true,
      defaultCredits: 10,
      byResolution: { '标准': 10 },
      note: 'SCAPI 官方计费 0.10 元/秒（10 积分/秒）'
    },
    referenceField: 'image_urls',
    referenceFormat: 'array',
    capabilities: {
      aspectRatios: ['16:9', '9:16'],
      defaultAspectRatio: '16:9',
      resolutions: ['标准'],
      defaultResolution: '标准',
      durations: [6, 8, 10],
      defaultDuration: 6,
      formats: ['mp4'],
      defaultFormat: 'mp4',
      formatLabels: { mp4: 'MP4' },
      maxReferences: 7,
      supportsReference: true
    },
    buildPayload({ prompt, negativePrompt, aspectRatio, duration, referenceUrls }) {
      const cap = this.capabilities;
      const safeDur = Math.max(6, Math.min(10, Math.round(Number(duration) || cap.defaultDuration)));
      const payload = {
        prompt: normalizePrompt(prompt, negativePrompt),
        aspect_ratio: normalizeAspectRatio(aspectRatio, cap.aspectRatios, cap.defaultAspectRatio),
        duration: String(safeDur)
      };
      if (referenceUrls.length > 0) {
        payload.image_urls = referenceUrls.slice(0, cap.maxReferences);
      }
      return payload;
    },
    parseSubmitResponse: parseScapiSubmitResponse,
    parseStatusResponse: parseScapiStatusResponse
  }
];

export const SCAPI_MODEL_MAP = new Map(SCAPI_MODEL_SPECS.map((spec) => [spec.modelKey, spec]));

export function getScapiModelSpec(modelKey) {
  return SCAPI_MODEL_MAP.get(String(modelKey || '').trim()) || null;
}

export const DEFAULT_IMAGE_CAPABILITIES = {
  aspectRatios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
  defaultAspectRatio: '1:1',
  resolutions: ['1K'],
  defaultResolution: '1K',
  formats: ['png', 'jpeg', 'webp'],
  defaultFormat: 'png',
  formatLabels: {
    png: 'PNG (默认)',
    jpeg: 'JPEG',
    webp: 'WEBP'
  },
  maxReferences: 8,
  supportsReference: true
};

export const DEFAULT_VIDEO_CAPABILITIES = {
  aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
  defaultAspectRatio: '16:9',
  resolutions: ['720P'],
  defaultResolution: '720P',
  durations: [5, 8, 10],
  defaultDuration: 5,
  formats: ['mp4'],
  defaultFormat: 'mp4',
  formatLabels: { mp4: 'MP4' },
  maxReferences: 4,
  supportsReference: true
};

export function getModelCapabilities(modelRow) {
  if (!modelRow) return DEFAULT_IMAGE_CAPABILITIES;
  if (modelRow.adapter_type === 'scapi') {
    const spec = getScapiModelSpec(modelRow.model_key);
    if (spec) return spec.capabilities;
  }
  const baseCap = modelRow.media_type === 'video' ? DEFAULT_VIDEO_CAPABILITIES : DEFAULT_IMAGE_CAPABILITIES;
  return {
    ...baseCap,
    supportsReference: Boolean(modelRow.supports_reference)
  };
}

function parseSafeConfig(configVal) {
  if (!configVal) return {};
  if (typeof configVal === 'object') return configVal;
  try {
    return JSON.parse(String(configVal));
  } catch {
    return {};
  }
}

/**
 * Authoritative credit pricing resolver (1 Yuan = 100 Credits).
 * Priority:
 *  1. Built-in mock demo models -> always 0 credits (free demo)
 *  2. Admin custom override in model.config_json.pricing
 *  3. Official SCAPI documentation pricing from SCAPI_MODEL_SPECS
 *  4. Default fallback (10 credits/image, 20 credits/video)
 */
export function getModelPricing(modelRow) {
  if (!modelRow) {
    return {
      unit: '张',
      defaultCredits: 10,
      minCredits: 10,
      maxCredits: 10,
      byResolution: { '1K': 10 },
      exchangeRate: CREDITS_PER_YUAN,
      note: '默认计费 0.10 元/张（10 积分）'
    };
  }

  if (modelRow.adapter_type === 'mock' || modelRow.provider_type === 'mock') {
    return {
      unit: modelRow.media_type === 'video' ? '次' : '张',
      defaultCredits: 0,
      minCredits: 0,
      maxCredits: 0,
      byResolution: { '1K': 0 },
      exchangeRate: CREDITS_PER_YUAN,
      note: '本地演示引擎免费体验'
    };
  }

  const spec = modelRow.adapter_type === 'scapi' ? getScapiModelSpec(modelRow.model_key) : null;
  const basePricing = spec?.pricing || {
    unit: modelRow.media_type === 'video' ? '次' : '张',
    defaultCredits: modelRow.media_type === 'video' ? 20 : 10,
    byResolution: modelRow.media_type === 'video' ? {} : { '1K': 10 },
    note:
      modelRow.media_type === 'video'
        ? '云端视频模型默认 0.20 元/次（20 积分）'
        : '云端图像模型默认 0.10 元/张（10 积分）'
  };

  const cfg = parseSafeConfig(modelRow.config_json ?? modelRow.config);
  const custom = cfg?.pricing && typeof cfg.pricing === 'object' ? cfg.pricing : null;

  const mergedByRes = {};
  for (const [k, v] of Object.entries(basePricing.byResolution || {})) {
    mergedByRes[String(k).toUpperCase()] = v;
  }
  if (custom?.byResolution && typeof custom.byResolution === 'object') {
    for (const [resKey, val] of Object.entries(custom.byResolution)) {
      const n = Math.round(Number(val));
      if (Number.isFinite(n) && n >= 0) {
        mergedByRes[String(resKey).toUpperCase()] = n;
      }
    }
  }

  const defaultCredits =
    custom?.defaultCredits !== undefined && Number.isFinite(Number(custom.defaultCredits)) && Number(custom.defaultCredits) >= 0
      ? Math.round(Number(custom.defaultCredits))
      : basePricing.defaultCredits;

  const allValues = [defaultCredits, ...Object.values(mergedByRes)].filter(
    (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
  );
  const minCredits = allValues.length > 0 ? Math.min(...allValues) : defaultCredits;
  const maxCredits = allValues.length > 0 ? Math.max(...allValues) : defaultCredits;
  const perSecond = Boolean(custom?.perSecond ?? basePricing.perSecond);

  return {
    unit: custom?.unit || basePricing.unit || '张',
    perSecond,
    defaultCredits,
    minCredits,
    maxCredits,
    byResolution: mergedByRes,
    exchangeRate: CREDITS_PER_YUAN,
    note: custom?.note || basePricing.note || ''
  };
}

export function calculateGenerationCredits(modelRow, resolution = '1K', count = 1, durationSec = 5) {
  const pricing = getModelPricing(modelRow);
  const resKey = String(resolution || '1K').trim().toUpperCase();
  const rateCredits =
    pricing.byResolution && pricing.byResolution[resKey] !== undefined
      ? pricing.byResolution[resKey]
      : pricing.defaultCredits;
  const safeDuration = Math.max(1, Math.round(Number(durationSec) || 5));
  const unitCredits = pricing.perSecond ? rateCredits * safeDuration : rateCredits;
  const safeCount = Math.max(1, Math.round(Number(count) || 1));
  const totalCredits = Math.max(0, unitCredits * safeCount);
  return {
    rateCredits,
    unitCredits,
    totalCredits,
    perSecond: Boolean(pricing.perSecond),
    durationSec: safeDuration,
    yuanUnit: Number((unitCredits / CREDITS_PER_YUAN).toFixed(4)),
    yuanTotal: Number((totalCredits / CREDITS_PER_YUAN).toFixed(4)),
    resolution: resKey,
    pricing
  };
}

export function computeOutputDimensions(aspectRatio, resolution = '1K') {
  const ratioMap = {
    '1:1': [1024, 1024],
    '16:9': [1280, 720],
    '9:16': [720, 1280],
    '4:3': [1152, 864],
    '3:4': [864, 1152],
    '3:2': [1536, 1024],
    '2:3': [1024, 1536],
    '5:4': [1120, 896],
    '4:5': [896, 1120],
    '21:9': [1456, 624],
    '9:21': [624, 1456],
    '1:3': [688, 2048],
    '3:1': [2048, 688],
    '2:1': [1536, 768],
    '1:2': [768, 1536],
    '1:4': [512, 2048],
    '4:1': [2048, 512],
    '1:8': [512, 4096],
    '8:1': [4096, 512],
    auto: [1024, 1024]
  };
  const [baseW, baseH] = ratioMap[aspectRatio] || ratioMap['1:1'];
  const upperRes = String(resolution || '1K').toUpperCase();
  const mult = upperRes === '8K' ? 4 : upperRes === '4K' ? 3 : upperRes === '2K' ? 2 : 1;
  const width = Math.min(8192, baseW * mult);
  const height = Math.min(8192, baseH * mult);
  return { width, height, size: `${width}x${height}` };
}
