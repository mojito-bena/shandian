import { runMockAdapter } from './mockAdapter.js';
import { runOpenAIImageAdapter } from './openaiImageAdapter.js';
import { runOpenAIChatImageAdapter } from './openaiChatAdapter.js';
import { runAsyncVideoAdapter } from './asyncVideoAdapter.js';
import { runScapiAdapter } from './scapiAdapter.js';

const ADAPTERS = {
  mock: runMockAdapter,
  scapi: runScapiAdapter,
  'openai-images': runOpenAIImageAdapter,
  'openai-chat-image': runOpenAIChatImageAdapter,
  'async-video': runAsyncVideoAdapter
};

export const ADAPTER_METADATA = [
  {
    id: 'scapi',
    name: 'SCAPI 官方异步生图适配器 (/api/async/*)',
    mediaTypes: ['image'],
    description:
      '专用于 https://api.scapi.net 中转站，按各模型官方文档独立映射参数、参考图字段与异步任务状态轮询（密钥由服务端环境变量 SCAPI_API_KEY 管理）'
  },
  {
    id: 'openai-images',
    name: 'OpenAI 标准生图 (/v1/images/generations)',
    mediaTypes: ['image'],
    description: '适用于 One API / New API 等中转站的 GPT-Image-1、DALL-E 3、Flux、Ideogram、Kolors 等标准生图接口'
  },
  {
    id: 'openai-chat-image',
    name: 'OpenAI 对话式生图 (/v1/chat/completions)',
    mediaTypes: ['image'],
    description: '适用于通过 Chat 接口出图的模型（如 Gemini 2.5 Flash Image、GPT-4o Image、Sora Image 等），自动提取链接或 Base64'
  },
  {
    id: 'async-video',
    name: '通用异步视频任务（提交 + 轮询）',
    mediaTypes: ['video'],
    description: '适用于 Veo、Sora、可灵、Runway、Luma 等需要提交任务 ID 并轮询进度的视频中转接口，支持自定义路径与字段映射'
  },
  {
    id: 'mock',
    name: '本地演示引擎 (Mock)',
    mediaTypes: ['image', 'video'],
    description: '无需 API Key，离线模拟生图和异步生视频全流程，用于界面体验与联调'
  }
];

export function getAdapter(adapterType) {
  const fn = ADAPTERS[adapterType];
  if (!fn) {
    throw new Error(`不支持的协议适配器类型: ${adapterType}`);
  }
  return fn;
}
