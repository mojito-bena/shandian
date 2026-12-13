<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Server,
  ShieldCheck,
  Trash2,
  Wifi,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import type { AdapterMeta, AdapterType, MediaType, Provider, StudioModel } from '../types';

const props = defineProps<{
  open: boolean;
  providers: Provider[];
  models: StudioModel[];
  adapters: AdapterMeta[];
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'refresh'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const activeTab = ref<'providers' | 'models'>('providers');

// Provider Form State
const editingProviderId = ref<string | null>(null);
const showApiKey = ref(false);
const savingProvider = ref(false);
const testingProviderId = ref<string | null>(null);
const remoteModelsByProvider = reactive<Record<string, string[]>>({});
const testResultByProvider = reactive<Record<string, { ok: boolean; message: string }>>({});

const providerForm = reactive({
  name: '',
  base_url: '',
  api_key: '',
  custom_headers_text: '{}'
});

const providerPresets = [
  { label: 'One API / New API', name: '我的中转站 (New API)', base_url: 'https://your-relay.com' },
  { label: 'OpenRouter', name: 'OpenRouter', base_url: 'https://openrouter.ai/api/v1' },
  { label: '硅基流动 SiliconFlow', name: '硅基流动 SiliconFlow', base_url: 'https://api.siliconflow.cn' }
];

// Model Form State
const editingModelId = ref<string | null>(null);
const savingModel = ref(false);
const showAdvancedConfig = ref(false);

const modelForm = reactive({
  provider_id: '',
  display_name: '',
  model_key: '',
  media_type: 'image' as MediaType,
  adapter_type: 'openai-images' as AdapterType,
  supports_reference: true,
  description: '',
  endpoint: '/v1/images/generations',
  editsEndpoint: '/v1/images/edits',
  useEditsEndpoint: false,
  passAspectRatio: false,
  submitPath: '/v1/videos/generations',
  statusPath: '/v1/videos/generations/{task_id}',
  taskIdPath: '',
  resultUrlPath: '',
  referenceImageField: 'image',
  extraBodyText: '{}'
});

const discoveredModelsForSelectedProvider = computed(
  () => remoteModelsByProvider[modelForm.provider_id] || []
);

const availableAdaptersForMedia = computed(() =>
  props.adapters.filter((a) => a.mediaTypes.includes(modelForm.media_type))
);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen && !modelForm.provider_id && props.providers.length) {
      const firstReal = props.providers.find((p) => !p.is_builtin) || props.providers[0];
      modelForm.provider_id = firstReal.id;
    }
  }
);

watch(
  () => modelForm.media_type,
  (nextType) => {
    if (nextType === 'video' && !['async-video', 'mock'].includes(modelForm.adapter_type)) {
      modelForm.adapter_type = 'async-video';
    }
    if (nextType === 'image' && modelForm.adapter_type === 'async-video') {
      modelForm.adapter_type = 'openai-images';
    }
  }
);

function resetProviderForm() {
  editingProviderId.value = null;
  providerForm.name = '';
  providerForm.base_url = '';
  providerForm.api_key = '';
  providerForm.custom_headers_text = '{}';
  showApiKey.value = false;
}

function applyProviderPreset(preset: { name: string; base_url: string }) {
  editingProviderId.value = null;
  providerForm.name = preset.name;
  providerForm.base_url = preset.base_url;
}

function startEditProvider(p: Provider) {
  editingProviderId.value = p.id;
  providerForm.name = p.name;
  providerForm.base_url = p.base_url;
  providerForm.api_key = '';
  providerForm.custom_headers_text = JSON.stringify(p.custom_headers || {}, null, 2);
}

async function saveProvider() {
  if (!providerForm.name.trim() || !providerForm.base_url.trim()) {
    emit('notify', { type: 'error', message: '请填写渠道名称和 Base URL' });
    return;
  }

  let customHeaders: Record<string, string> = {};
  try {
    customHeaders = providerForm.custom_headers_text.trim()
      ? JSON.parse(providerForm.custom_headers_text)
      : {};
  } catch {
    emit('notify', { type: 'error', message: '自定义请求头必须是合法 JSON 格式' });
    return;
  }

  savingProvider.value = true;
  try {
    if (editingProviderId.value) {
      await api.updateProvider(editingProviderId.value, {
        name: providerForm.name.trim(),
        base_url: providerForm.base_url.trim(),
        ...(providerForm.api_key.trim() ? { api_key: providerForm.api_key.trim() } : {}),
        custom_headers: customHeaders
      });
      emit('notify', { type: 'success', message: '中转站渠道已更新' });
    } else {
      await api.createProvider({
        name: providerForm.name.trim(),
        base_url: providerForm.base_url.trim(),
        api_key: providerForm.api_key.trim(),
        custom_headers: customHeaders
      });
      emit('notify', { type: 'success', message: '新中转站渠道已添加' });
    }
    resetProviderForm();
    emit('refresh');
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存失败' });
  } finally {
    savingProvider.value = false;
  }
}

async function removeProvider(p: Provider) {
  if (!confirm(`确定删除渠道「${p.name}」吗？该渠道下绑定的模型也将一并删除。`)) return;
  try {
    await api.deleteProvider(p.id);
    emit('notify', { type: 'success', message: '已删除渠道' });
    emit('refresh');
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}

async function testProvider(p: Provider) {
  testingProviderId.value = p.id;
  try {
    const res = await api.testProvider(p.id);
    testResultByProvider[p.id] = { ok: true, message: res.message || '连接成功' };
    if (res.remote_models?.length) {
      remoteModelsByProvider[p.id] = res.remote_models;
    }
    emit('notify', { type: 'success', message: res.message || '测试连接成功' });
  } catch (err: any) {
    testResultByProvider[p.id] = { ok: false, message: err.message || '连接失败' };
    emit('notify', { type: 'error', message: err.message || '连接失败' });
  } finally {
    testingProviderId.value = null;
  }
}

function resetModelForm() {
  editingModelId.value = null;
  const firstReal = props.providers.find((p) => !p.is_builtin) || props.providers[0];
  modelForm.provider_id = firstReal?.id || '';
  modelForm.display_name = '';
  modelForm.model_key = '';
  modelForm.media_type = 'image';
  modelForm.adapter_type = 'openai-images';
  modelForm.supports_reference = true;
  modelForm.description = '';
  modelForm.endpoint = '/v1/images/generations';
  modelForm.editsEndpoint = '/v1/images/edits';
  modelForm.useEditsEndpoint = false;
  modelForm.passAspectRatio = false;
  modelForm.submitPath = '/v1/videos/generations';
  modelForm.statusPath = '/v1/videos/generations/{task_id}';
  modelForm.taskIdPath = '';
  modelForm.resultUrlPath = '';
  modelForm.referenceImageField = 'image';
  modelForm.extraBodyText = '{}';
  showAdvancedConfig.value = false;
}

function startEditModel(m: StudioModel) {
  editingModelId.value = m.id;
  modelForm.provider_id = m.provider_id;
  modelForm.display_name = m.display_name;
  modelForm.model_key = m.model_key;
  modelForm.media_type = m.media_type;
  modelForm.adapter_type = m.adapter_type;
  modelForm.supports_reference = m.supports_reference;
  modelForm.description = m.description;
  const cfg = m.config || {};
  modelForm.endpoint = cfg.endpoint || (m.adapter_type === 'openai-chat-image' ? '/v1/chat/completions' : '/v1/images/generations');
  modelForm.editsEndpoint = cfg.editsEndpoint || '/v1/images/edits';
  modelForm.useEditsEndpoint = Boolean(cfg.useEditsEndpoint);
  modelForm.passAspectRatio = Boolean(cfg.passAspectRatio);
  modelForm.submitPath = cfg.submitPath || '/v1/videos/generations';
  modelForm.statusPath = cfg.statusPath || '/v1/videos/generations/{task_id}';
  modelForm.taskIdPath = cfg.taskIdPath || '';
  modelForm.resultUrlPath = cfg.resultUrlPath || '';
  modelForm.referenceImageField = cfg.referenceImageField || 'image';
  modelForm.extraBodyText = JSON.stringify(cfg.extraBody || {}, null, 2);
}

async function saveModel() {
  if (!modelForm.provider_id || !modelForm.display_name.trim() || !modelForm.model_key.trim()) {
    emit('notify', { type: 'error', message: '请填写所属渠道、显示名称和模型 ID' });
    return;
  }

  let extraBody = {};
  try {
    extraBody = modelForm.extraBodyText.trim() ? JSON.parse(modelForm.extraBodyText) : {};
  } catch {
    emit('notify', { type: 'error', message: '附加请求参数 (extraBody) 必须是合法 JSON' });
    return;
  }

  const config: Record<string, any> = { extraBody };
  if (modelForm.adapter_type === 'openai-images') {
    config.endpoint = modelForm.endpoint.trim() || '/v1/images/generations';
    config.editsEndpoint = modelForm.editsEndpoint.trim() || '/v1/images/edits';
    config.useEditsEndpoint = modelForm.useEditsEndpoint;
    config.passAspectRatio = modelForm.passAspectRatio;
    config.referenceImageField = modelForm.referenceImageField.trim() || 'image';
  } else if (modelForm.adapter_type === 'openai-chat-image') {
    config.endpoint = modelForm.endpoint.trim() || '/v1/chat/completions';
  } else if (modelForm.adapter_type === 'async-video') {
    config.submitPath = modelForm.submitPath.trim() || '/v1/videos/generations';
    config.statusPath = modelForm.statusPath.trim() || '/v1/videos/generations/{task_id}';
    config.referenceImageField = modelForm.referenceImageField.trim() || 'image';
    if (modelForm.taskIdPath.trim()) config.taskIdPath = modelForm.taskIdPath.trim();
    if (modelForm.resultUrlPath.trim()) config.resultUrlPath = modelForm.resultUrlPath.trim();
  }

  savingModel.value = true;
  try {
    const payload = {
      provider_id: modelForm.provider_id,
      display_name: modelForm.display_name.trim(),
      model_key: modelForm.model_key.trim(),
      media_type: modelForm.media_type,
      adapter_type: modelForm.adapter_type,
      supports_reference: modelForm.supports_reference,
      description: modelForm.description.trim(),
      config
    };

    if (editingModelId.value) {
      await api.updateModel(editingModelId.value, payload);
      emit('notify', { type: 'success', message: '模型配置已更新' });
    } else {
      await api.createModel(payload);
      emit('notify', { type: 'success', message: '新模型已添加' });
    }
    resetModelForm();
    emit('refresh');
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存模型失败' });
  } finally {
    savingModel.value = false;
  }
}

async function toggleModelEnabled(m: StudioModel) {
  try {
    await api.updateModel(m.id, { is_enabled: !m.is_enabled });
    emit('refresh');
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}

async function removeModel(m: StudioModel) {
  if (!confirm(`确定删除模型「${m.display_name}」吗？`)) return;
  try {
    await api.deleteModel(m.id);
    emit('notify', { type: 'success', message: '已删除模型' });
    emit('refresh');
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="props.open"
      @click.self="emit('close')"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-md dark:bg-black/75"
    >
      <div
        class="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0f131d]"
      >
        <!-- Header -->
        <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-white/[0.08]">
          <div class="flex items-center gap-3">
            <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Server class="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 class="text-base font-semibold text-slate-900 dark:text-white">中转站接口与模型管理</h2>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                所有 API Key 均保存在本地 SQLite 后端，经 Node.js 代理转发，不会暴露给浏览器
              </p>
            </div>
          </div>

          <button
            type="button"
            @click="emit('close')"
            class="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <!-- Tabs -->
        <div class="flex items-center gap-2 border-b border-slate-200 bg-slate-50/80 px-6 py-2.5 dark:border-white/[0.07] dark:bg-[#0b0e16]">
          <button
            type="button"
            @click="activeTab = 'providers'"
            class="flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition"
            :class="
              activeTab === 'providers'
                ? 'bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200 dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-none dark:ring-indigo-400/35'
                : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-200'
            "
          >
            <Server class="h-3.5 w-3.5" />
            <span>1. 中转站渠道 ({{ props.providers.length }})</span>
          </button>
          <button
            type="button"
            @click="activeTab = 'models'"
            class="flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition"
            :class="
              activeTab === 'models'
                ? 'bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200 dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-none dark:ring-indigo-400/35'
                : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-200'
            "
          >
            <Cpu class="h-3.5 w-3.5" />
            <span>2. 模型与协议适配 ({{ props.models.length }})</span>
          </button>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto p-6">
          <!-- TAB 1: PROVIDERS -->
          <div v-if="activeTab === 'providers'" class="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <!-- Provider List -->
            <div class="space-y-3 lg:col-span-7">
              <div class="flex items-center justify-between">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">已配置中转站</h3>
                <span class="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400/90">
                  <ShieldCheck class="h-3.5 w-3.5" />
                  后端代理保护 Key
                </span>
              </div>

              <div
                v-for="p in props.providers"
                :key="p.id"
                class="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#141926] dark:hover:border-white/[0.15]"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-sm font-semibold text-slate-900 dark:text-white">{{ p.name }}</span>
                      <span
                        v-if="p.provider_type === 'mock'"
                        class="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
                      >
                        内置演示
                      </span>
                      <span
                        v-else-if="p.provider_type === 'scapi-env' && p.has_api_key"
                        class="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      >
                        环境变量已配置
                      </span>
                      <span
                        v-else-if="p.provider_type === 'scapi-env'"
                        class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                      >
                        需配置 SCAPI_API_KEY
                      </span>
                      <span
                        v-else-if="p.has_api_key"
                        class="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      >
                        已配置 Key
                      </span>
                      <span
                        v-else
                        class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                      >
                        未填写 Key
                      </span>
                    </div>
                    <p class="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{{ p.base_url }}</p>
                    <p v-if="p.provider_type === 'scapi-env'" class="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                      密钥仅由服务端环境变量 <code class="font-mono">SCAPI_API_KEY</code> 管理（不落库、不暴露前端）· 参考图公网地址：{{
                        p.public_media_status?.configured
                          ? p.public_media_status.mode === 's3-object-storage'
                            ? '对象存储已就绪'
                            : '签名临时公网链接已就绪'
                          : '未配置 PUBLIC_BASE_URL / 对象存储（仅影响带参考图任务）'
                      }}
                    </p>
                    <p v-else-if="!p.is_builtin" class="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                      API Key 状态：{{ p.has_api_key ? '已加密保存在服务端（不回显）' : '未配置' }}
                    </p>
                  </div>

                  <div class="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      :disabled="testingProviderId === p.id"
                      @click="testProvider(p)"
                      class="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-200"
                    >
                      <Loader2 v-if="testingProviderId === p.id" class="h-3 w-3 animate-spin" />
                      <Wifi v-else class="h-3 w-3" />
                      <span>测试连接</span>
                    </button>
                    <button
                      v-if="!p.is_builtin"
                      type="button"
                      @click="startEditProvider(p)"
                      class="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-white/[0.08] dark:bg-transparent dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                    >
                      <Edit3 class="h-3.5 w-3.5" />
                    </button>
                    <button
                      v-if="!p.is_builtin"
                      type="button"
                      @click="removeProvider(p)"
                      class="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.08] dark:bg-transparent dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div
                  v-if="testResultByProvider[p.id]"
                  class="mt-3 rounded-xl px-3 py-2 text-[11px]"
                  :class="
                    testResultByProvider[p.id].ok
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
                      : 'border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300'
                  "
                >
                  {{ testResultByProvider[p.id].message }}
                </div>
              </div>
            </div>

            <!-- Add / Edit Provider Form -->
            <div class="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-white/[0.08] dark:bg-[#131824] lg:col-span-5">
              <div class="mb-4 flex items-center justify-between">
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">
                  {{ editingProviderId ? '编辑中转站渠道' : '添加新中转站' }}
                </h3>
                <button
                  v-if="editingProviderId"
                  type="button"
                  @click="resetProviderForm"
                  class="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  取消编辑
                </button>
              </div>

              <!-- Quick Presets -->
              <div v-if="!editingProviderId" class="mb-4 flex flex-wrap gap-1.5">
                <button
                  v-for="preset in providerPresets"
                  :key="preset.label"
                  type="button"
                  @click="applyProviderPreset(preset)"
                  class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:border-indigo-300 hover:text-indigo-700 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300 dark:hover:border-indigo-400/40 dark:hover:text-indigo-200"
                >
                  + {{ preset.label }}
                </button>
              </div>

              <div class="space-y-3.5">
                <div class="space-y-1">
                  <label class="text-xs text-slate-700 dark:text-slate-300">渠道名称</label>
                  <input
                    v-model="providerForm.name"
                    type="text"
                    placeholder="例如：主力 New API 中转站"
                    class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100 dark:focus:border-indigo-500/60"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-xs text-slate-700 dark:text-slate-300">接口地址 (Base URL)</label>
                  <input
                    v-model="providerForm.base_url"
                    type="text"
                    placeholder="https://api.example.com（无需加 /v1/images...）"
                    class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100 dark:focus:border-indigo-500/60"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-xs text-slate-700 dark:text-slate-300">
                    API Key
                    <span v-if="editingProviderId" class="text-[10px] text-slate-400 dark:text-slate-500">（留空则保持原 Key 不变）</span>
                  </label>
                  <div class="relative">
                    <input
                      v-model="providerForm.api_key"
                      :type="showApiKey ? 'text' : 'password'"
                      placeholder="sk-..."
                      class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 font-mono text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100 dark:focus:border-indigo-500/60"
                    />
                    <button
                      type="button"
                      @click="showApiKey = !showApiKey"
                      class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <EyeOff v-if="showApiKey" class="h-3.5 w-3.5" />
                      <Eye v-else class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div class="space-y-1">
                  <label class="text-xs text-slate-700 dark:text-slate-300">附加请求头 (JSON，可选)</label>
                  <textarea
                    v-model="providerForm.custom_headers_text"
                    rows="2"
                    class="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-200 dark:focus:border-indigo-500/60"
                  />
                </div>

                <button
                  type="button"
                  :disabled="savingProvider"
                  @click="saveProvider"
                  class="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
                >
                  <Loader2 v-if="savingProvider" class="h-3.5 w-3.5 animate-spin" />
                  <Plus v-else class="h-3.5 w-3.5" />
                  <span>{{ editingProviderId ? '保存修改' : '保存中转站渠道' }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- TAB 2: MODELS -->
          <div v-else class="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <!-- Model List -->
            <div class="space-y-3 lg:col-span-7">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">已配置模型列表</h3>

              <div
                v-for="m in props.models"
                :key="m.id"
                class="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#141926] dark:hover:border-white/[0.15]"
                :class="{ 'opacity-55': !m.is_enabled }"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-sm font-semibold text-slate-900 dark:text-white">{{ m.display_name }}</span>
                      <span
                        class="rounded-full px-2 py-0.5 text-[10px] font-medium"
                        :class="
                          m.media_type === 'video'
                            ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300'
                            : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        "
                      >
                        {{ m.media_type === 'video' ? '视频' : '图片' }}
                      </span>
                      <span class="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-white/[0.07] dark:text-slate-300">
                        {{ m.adapter_type }}
                      </span>
                    </div>
                    <p class="mt-1 font-mono text-[11px] text-indigo-600 dark:text-indigo-300/90">
                      {{ m.model_key }} · <span class="text-slate-500 dark:text-slate-400">{{ m.provider_name }}</span>
                    </p>
                    <p v-if="m.description" class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{{ m.description }}</p>
                  </div>

                  <div class="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      @click="toggleModelEnabled(m)"
                      class="rounded-lg border px-2 py-1 text-[11px] transition"
                      :class="
                        m.is_enabled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                          : 'border-slate-200 bg-white text-slate-500 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-400'
                      "
                    >
                      {{ m.is_enabled ? '已启用' : '已停用' }}
                    </button>
                    <button
                      type="button"
                      @click="startEditModel(m)"
                      class="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-white/[0.08] dark:bg-transparent dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                    >
                      <Edit3 class="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      @click="removeModel(m)"
                      class="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.08] dark:bg-transparent dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Add / Edit Model Form -->
            <div class="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-white/[0.08] dark:bg-[#131824] lg:col-span-5">
              <div class="mb-4 flex items-center justify-between">
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">
                  {{ editingModelId ? '编辑模型配置' : '添加生图 / 生视频模型' }}
                </h3>
                <button
                  v-if="editingModelId"
                  type="button"
                  @click="resetModelForm"
                  class="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  取消编辑
                </button>
              </div>

              <div class="space-y-3">
                <div class="space-y-1">
                  <label class="text-xs text-slate-700 dark:text-slate-300">所属中转站渠道</label>
                  <select
                    v-model="modelForm.provider_id"
                    class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100 dark:focus:border-indigo-500/60"
                  >
                    <option v-for="p in props.providers" :key="p.id" :value="p.id" class="bg-white text-slate-900 dark:bg-[#0b0e16] dark:text-slate-100">
                      {{ p.name }}
                    </option>
                  </select>
                </div>

                <div class="grid grid-cols-2 gap-2.5">
                  <div class="space-y-1">
                    <label class="text-xs text-slate-700 dark:text-slate-300">媒体类型</label>
                    <select
                      v-model="modelForm.media_type"
                      class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100"
                    >
                      <option value="image" class="bg-white text-slate-900 dark:bg-[#0b0e16] dark:text-slate-100">生图 (Image)</option>
                      <option value="video" class="bg-white text-slate-900 dark:bg-[#0b0e16] dark:text-slate-100">生视频 (Video)</option>
                    </select>
                  </div>
                  <div class="space-y-1">
                    <label class="text-xs text-slate-700 dark:text-slate-300">协议适配器</label>
                    <select
                      v-model="modelForm.adapter_type"
                      class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100"
                    >
                      <option
                        v-for="a in availableAdaptersForMedia"
                        :key="a.id"
                        :value="a.id"
                        class="bg-white text-slate-900 dark:bg-[#0b0e16] dark:text-slate-100"
                      >
                        {{ a.id }}
                      </option>
                    </select>
                  </div>
                </div>

                <p class="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-white/[0.03] dark:text-slate-400">
                  {{ props.adapters.find((a) => a.id === modelForm.adapter_type)?.description }}
                </p>

                <div class="space-y-1">
                  <label class="text-xs text-slate-700 dark:text-slate-300">前端显示名称</label>
                  <input
                    v-model="modelForm.display_name"
                    type="text"
                    placeholder="例如：Flux.1 Pro / 可灵 1.6 / Veo 3"
                    class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100 dark:focus:border-indigo-500/60"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-xs text-slate-700 dark:text-slate-300">中转站模型标识 (model)</label>
                  <input
                    v-model="modelForm.model_key"
                    type="text"
                    placeholder="例如：flux-pro / gpt-image-1 / veo3-fast"
                    class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100 dark:focus:border-indigo-500/60"
                  />
                  <div v-if="discoveredModelsForSelectedProvider.length" class="pt-1">
                    <span class="text-[10px] text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 class="mr-0.5 inline h-3 w-3" />
                      从测试连接发现的模型（点击快填）：
                    </span>
                    <div class="mt-1 flex max-h-20 flex-wrap gap-1 overflow-y-auto">
                      <button
                        v-for="rm in discoveredModelsForSelectedProvider.slice(0, 30)"
                        :key="rm"
                        type="button"
                        @click="modelForm.model_key = rm; if (!modelForm.display_name) modelForm.display_name = rm"
                        class="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:bg-indigo-100 hover:text-indigo-700 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-indigo-500/25 dark:hover:text-white"
                      >
                        {{ rm }}
                      </button>
                    </div>
                  </div>
                </div>

                <div class="space-y-1">
                  <label class="text-xs text-slate-700 dark:text-slate-300">模型说明（可选）</label>
                  <input
                    v-model="modelForm.description"
                    type="text"
                    placeholder="例如：擅长写实人像与中文海报排版"
                    class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#0b0e16] dark:text-slate-100 dark:focus:border-indigo-500/60"
                  />
                </div>

                <!-- Advanced adapter endpoint / JSON mapping -->
                <div class="rounded-xl border border-slate-200 bg-white dark:border-white/[0.07] dark:bg-white/[0.02]">
                  <button
                    type="button"
                    @click="showAdvancedConfig = !showAdvancedConfig"
                    class="flex w-full items-center justify-between px-3 py-2 text-xs text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                  >
                    <span>高级端点路径与字段映射</span>
                    <ChevronUp v-if="showAdvancedConfig" class="h-3.5 w-3.5" />
                    <ChevronDown v-else class="h-3.5 w-3.5" />
                  </button>

                  <div v-if="showAdvancedConfig" class="space-y-2.5 border-t border-slate-200 p-3 text-xs dark:border-white/[0.06]">
                    <template v-if="modelForm.adapter_type === 'openai-images' || modelForm.adapter_type === 'openai-chat-image'">
                      <div class="space-y-1">
                        <label class="text-[11px] text-slate-500 dark:text-slate-400">接口路径 (endpoint)</label>
                        <input
                          v-model="modelForm.endpoint"
                          type="text"
                          class="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-white/[0.08] dark:bg-[#0b0e16] dark:text-slate-200"
                        />
                      </div>
                      <label v-if="modelForm.adapter_type === 'openai-images'" class="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                        <input v-model="modelForm.passAspectRatio" type="checkbox" class="rounded" />
                        <span>同时传递 aspect_ratio 字段</span>
                      </label>
                      <label v-if="modelForm.adapter_type === 'openai-images'" class="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                        <input v-model="modelForm.useEditsEndpoint" type="checkbox" class="rounded" />
                        <span>垫图时改用 multipart /v1/images/edits</span>
                      </label>
                    </template>

                    <template v-if="modelForm.adapter_type === 'async-video'">
                      <div class="space-y-1">
                        <label class="text-[11px] text-slate-500 dark:text-slate-400">提交任务路径 (submitPath)</label>
                        <input
                          v-model="modelForm.submitPath"
                          type="text"
                          class="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-white/[0.08] dark:bg-[#0b0e16] dark:text-slate-200"
                        />
                      </div>
                      <div class="space-y-1">
                        <label class="text-[11px] text-slate-500 dark:text-slate-400">查询状态路径 (statusPath，含 {task_id})</label>
                        <input
                          v-model="modelForm.statusPath"
                          type="text"
                          class="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-white/[0.08] dark:bg-[#0b0e16] dark:text-slate-200"
                        />
                      </div>
                      <div class="grid grid-cols-2 gap-2">
                        <div class="space-y-1">
                          <label class="text-[11px] text-slate-500 dark:text-slate-400">taskIdPath (可选)</label>
                          <input
                            v-model="modelForm.taskIdPath"
                            placeholder="自动识别"
                            class="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-800 dark:border-white/[0.08] dark:bg-[#0b0e16] dark:text-slate-200"
                          />
                        </div>
                        <div class="space-y-1">
                          <label class="text-[11px] text-slate-500 dark:text-slate-400">resultUrlPath (可选)</label>
                          <input
                            v-model="modelForm.resultUrlPath"
                            placeholder="自动识别"
                            class="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-800 dark:border-white/[0.08] dark:bg-[#0b0e16] dark:text-slate-200"
                          />
                        </div>
                      </div>
                    </template>

                    <div class="space-y-1">
                      <label class="text-[11px] text-slate-500 dark:text-slate-400">附加 Body 参数 (extraBody JSON)</label>
                      <textarea
                        v-model="modelForm.extraBodyText"
                        rows="2"
                        class="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-800 dark:border-white/[0.08] dark:bg-[#0b0e16] dark:text-slate-200"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  :disabled="savingModel"
                  @click="saveModel"
                  class="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
                >
                  <Loader2 v-if="savingModel" class="h-3.5 w-3.5 animate-spin" />
                  <Plus v-else class="h-3.5 w-3.5" />
                  <span>{{ editingModelId ? '保存模型修改' : '添加模型' }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
