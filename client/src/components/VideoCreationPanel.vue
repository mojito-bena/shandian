<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Clock,
  Coins,
  Film,
  Loader2,
  Plus,
  Sparkles,
  Upload,
  Wand2,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import { getModelUnitCredits } from '../utils/avatar';
import type { BrushDraftItem, CreateGenerationPayload, PromptPreset, StudioModel } from '../types';

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

function isImageFile(file: File) {
  return Boolean(file.type?.startsWith('image/')) || IMAGE_EXT_RE.test(file.name || '');
}

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `vid-${crypto.randomUUID()}`;
  }
  return `vid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const props = defineProps<{
  models: StudioModel[];
  presets: PromptPreset[];
  submitting: boolean;
  isAdmin?: boolean;
  userCredits?: number;
  brushDrafts?: BrushDraftItem[];
}>();

const emit = defineEmits<{
  (e: 'submit', payload: CreateGenerationPayload): void;
  (e: 'openSettings'): void;
  (e: 'openUserCenter'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const mode = ref<'t2v' | 'i2v'>('t2v');
const selectedModelId = ref<string>('');
const prompt = ref<string>('');
const negativePrompt = ref<string>('');
const aspectRatio = ref<string>('16:9');
const resolution = ref<string>('720P');
const duration = ref<number>(5);

// Reference images for i2v (first frame / multi reference) + optional last frame
const referenceImages = ref<string[]>([]);
const lastFrameUrl = ref<string>('');

const optimizing = ref<boolean>(false);
const uploadingRefs = ref<boolean>(false);
const uploadingLastFrame = ref<boolean>(false);
const isDraggingRefs = ref<boolean>(false);

const refFileInputRef = ref<HTMLInputElement | null>(null);
const lastFrameInputRef = ref<HTMLInputElement | null>(null);

const videoModels = computed(() =>
  props.models.filter((m) => m.is_enabled && m.media_type === 'video')
);

const currentModel = computed(() =>
  videoModels.value.find((m) => m.id === selectedModelId.value)
);

const availableResolutions = computed(() => {
  const list = currentModel.value?.capabilities?.resolutions;
  return list && list.length > 0 ? list : ['720P'];
});

const availableDurations = computed(() => {
  const list = currentModel.value?.capabilities?.durations;
  return list && list.length > 0 ? list : [5, 8, 10];
});

const availableAspectRatios = computed(() => {
  const list = currentModel.value?.capabilities?.aspectRatios;
  return list && list.length > 0 ? list : ['16:9', '9:16', '1:1'];
});

const maxRefs = computed(() => currentModel.value?.capabilities?.maxReferences || 6);
const supportsFirstLastFrame = computed(() => Boolean(currentModel.value?.capabilities?.supportsFirstLastFrame));

const perSecondRate = computed(() => {
  const m = currentModel.value;
  if (!m) return 0;
  if (m.adapter_type === 'mock' || m.provider_type === 'mock') return 0;
  const pricing = m.pricing;
  if (!pricing) return 20;
  const resKey = String(resolution.value || '720P').trim().toUpperCase();
  return pricing.byResolution?.[resKey] ?? pricing.defaultCredits ?? 20;
});

const estimatedTotalCredits = computed(() => {
  if (props.isAdmin) return 0;
  return getModelUnitCredits(currentModel.value, resolution.value, duration.value);
});

const hasEnoughCredits = computed(() => {
  if (props.isAdmin) return true;
  return (props.userCredits ?? 0) >= estimatedTotalCredits.value;
});

const videoPresets = computed(() =>
  props.presets.filter((p) => p.media_type === 'video').slice(0, 3)
);

function getVideoBrandColor(m: StudioModel): string {
  const hay = `${m.display_name} ${m.model_key}`.toLowerCase();
  if (hay.includes('seedance')) return 'from-sky-500 via-blue-600 to-indigo-600 text-white';
  if (hay.includes('gemini') || hay.includes('omni')) return 'from-amber-400 via-orange-500 to-rose-500 text-white';
  if (hay.includes('minimax')) return 'from-fuchsia-500 via-purple-600 to-indigo-600 text-white';
  if (hay.includes('muse')) return 'from-emerald-500 via-teal-500 to-cyan-600 text-white';
  if (hay.includes('happywan')) return 'from-pink-500 via-rose-500 to-amber-500 text-white';
  if (hay.includes('wan')) return 'from-violet-600 via-indigo-600 to-blue-600 text-white';
  if (hay.includes('grok')) return 'from-slate-800 via-zinc-800 to-slate-950 text-white';
  return 'from-cyan-500 to-blue-600 text-white';
}

function getVideoBrandTag(m: StudioModel): string {
  const hay = `${m.display_name} ${m.model_key}`.toLowerCase();
  if (hay.includes('seedance')) return 'SD';
  if (hay.includes('omni') || hay.includes('gemini')) return 'GM';
  if (hay.includes('minimax')) return 'MM';
  if (hay.includes('muse')) return 'MS';
  if (hay.includes('happywan')) return 'HW';
  if (hay.includes('wan')) return 'W3';
  if (hay.includes('grok')) return 'GK';
  return 'VD';
}

function formatVideoCardCost(m: StudioModel): string {
  const minC = m.pricing?.minCredits ?? 0;
  const maxC = m.pricing?.maxCredits ?? minC;
  if (minC === 0 && maxC === 0) return '免费';
  const unit = m.pricing?.perSecond ? '积分/秒' : '积分';
  if (minC !== maxC) return `${minC}-${maxC}${unit}`;
  return `${minC}${unit}`;
}

watch(
  videoModels,
  (list) => {
    if (!list.some((m) => m.id === selectedModelId.value)) {
      // Prefer SCAPI video models first over mock demo
      const preferred = list.find((m) => m.adapter_type === 'scapi') || list[0];
      selectedModelId.value = preferred?.id || '';
    }
  },
  { immediate: true }
);

watch(
  currentModel,
  (model) => {
    const cap = model?.capabilities;
    if (!cap) return;
    if (cap.resolutions?.length && !cap.resolutions.includes(resolution.value)) {
      resolution.value = cap.defaultResolution || cap.resolutions[0] || '720P';
    }
    if (cap.aspectRatios?.length && !cap.aspectRatios.includes(aspectRatio.value)) {
      aspectRatio.value = cap.defaultAspectRatio || cap.aspectRatios[0] || '16:9';
    }
    if (cap.durations?.length && !cap.durations.includes(duration.value)) {
      duration.value = cap.defaultDuration || cap.durations[0] || 5;
    }
    if (!cap.supportsFirstLastFrame) {
      lastFrameUrl.value = '';
    }
  },
  { immediate: true }
);

async function handleOptimizePrompt() {
  if (!prompt.value.trim()) {
    emit('notify', { type: 'info', message: '请先输入简短镜头想法，再点击 AI 润色' });
    return;
  }
  optimizing.value = true;
  try {
    const res = await api.optimizePrompt({
      prompt: prompt.value,
      media_type: 'video',
      provider_id: currentModel.value?.provider_id
    });
    prompt.value = res.optimizedPrompt;
    emit('notify', { type: 'success', message: '视频镜头提示词润色完成' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '润色失败' });
  } finally {
    optimizing.value = false;
  }
}

async function uploadRefFiles(files: File[]) {
  const valid = files.filter(isImageFile);
  if (valid.length === 0) {
    emit('notify', { type: 'error', message: '请上传有效图片格式（PNG / JPG / WEBP）' });
    return;
  }
  const remaining = maxRefs.value - referenceImages.value.length;
  if (remaining <= 0) {
    emit('notify', { type: 'info', message: `当前视频模型最多支持 ${maxRefs.value} 张参考图` });
    return;
  }
  const toUpload = valid.slice(0, remaining);
  uploadingRefs.value = true;
  try {
    const res = await api.uploadReferenceImagesBatch(toUpload);
    const urls = res.files.map((f) => f.url);
    referenceImages.value = [...referenceImages.value, ...urls].slice(0, maxRefs.value);
    emit('notify', { type: 'success', message: `已上传 ${urls.length} 张视频参考图` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '参考图上传失败' });
  } finally {
    uploadingRefs.value = false;
  }
}

function onRefFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  if (files.length) uploadRefFiles(files);
  input.value = '';
}

function onRefDrop(e: DragEvent) {
  isDraggingRefs.value = false;
  const files = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
  if (files.length) uploadRefFiles(files);
}

async function onLastFrameChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '请上传有效图片作为尾帧' });
    return;
  }
  uploadingLastFrame.value = true;
  try {
    const res = await api.uploadReferenceImage(file);
    lastFrameUrl.value = res.url;
    emit('notify', { type: 'success', message: '尾帧参考图上传成功' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '尾帧上传失败' });
  } finally {
    uploadingLastFrame.value = false;
  }
}

function handleSubmit() {
  if (!selectedModelId.value) {
    emit('notify', { type: 'error', message: '请先选择视频生成模型' });
    return;
  }
  if (!prompt.value.trim()) {
    emit('notify', { type: 'error', message: '请输入视频镜头与动态描述提示词' });
    return;
  }
  if (mode.value === 'i2v' && referenceImages.value.length === 0) {
    emit('notify', { type: 'error', message: '图生视频模式请至少上传 1 张首帧/参考图' });
    return;
  }
  if (!hasEnoughCredits.value) {
    emit('notify', {
      type: 'error',
      message: `积分不足：本次视频需要 ${estimatedTotalCredits.value} 积分，当前剩余 ${props.userCredits ?? 0} 积分`
    });
    return;
  }

  emit('submit', {
    mode: mode.value,
    model_id: selectedModelId.value,
    prompt: prompt.value.trim(),
    negative_prompt: negativePrompt.value.trim(),
    aspect_ratio: aspectRatio.value,
    resolution: resolution.value,
    output_format: 'mp4',
    duration: duration.value,
    count: 1,
    reference_image_url: mode.value === 'i2v' ? referenceImages.value[0] || '' : '',
    reference_images: mode.value === 'i2v' ? [...referenceImages.value] : [],
    extra_params:
      mode.value === 'i2v' && supportsFirstLastFrame.value && lastFrameUrl.value
        ? { last_frame_url: lastFrameUrl.value }
        : {},
    idempotency_key: makeIdempotencyKey()
  });
}

function loadFromParams(params: {
  mode?: 't2v' | 'i2v';
  prompt?: string;
  aspect_ratio?: string;
  resolution?: string;
  duration?: number | null;
  reference_image_url?: string;
  reference_images?: string[];
  model_id?: string;
}) {
  if (params.mode) mode.value = params.mode;
  if (params.prompt !== undefined) prompt.value = params.prompt;
  if (params.model_id && videoModels.value.some((m) => m.id === params.model_id)) {
    selectedModelId.value = params.model_id;
  }
  if (params.aspect_ratio) aspectRatio.value = params.aspect_ratio;
  if (params.resolution) resolution.value = params.resolution;
  if (params.duration) duration.value = params.duration;
  if (params.reference_images && params.reference_images.length > 0) {
    referenceImages.value = params.reference_images.slice(0, maxRefs.value);
  } else if (params.reference_image_url) {
    referenceImages.value = [params.reference_image_url];
  }
}

defineExpose({ loadFromParams });
</script>

<template>
  <aside
    class="flex w-full shrink-0 flex-col border-b border-slate-200/80 bg-slate-50/55 transition-colors duration-200 dark:border-white/[0.07] dark:bg-[#0c101a] lg:h-full lg:w-[396px] lg:border-b-0 lg:border-r"
  >
    <div class="flex-1 space-y-3.5 overflow-y-auto p-3.5 lg:p-4">
      <!-- Floating Capsule Video Mode Switcher: 文生视频 / 图生视频 -->
      <div class="grid grid-cols-2 gap-1 rounded-full border border-slate-200/90 bg-white p-1 shadow-2xs dark:border-white/[0.08] dark:bg-[#131929]">
        <button
          type="button"
          @click="mode = 't2v'"
          class="flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-bold transition-all"
          :class="
            mode === 't2v'
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
          "
        >
          <Film class="h-3.5 w-3.5" />
          <span>文生视频</span>
        </button>
        <button
          type="button"
          @click="mode = 'i2v'"
          class="flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-bold transition-all"
          :class="
            mode === 'i2v'
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
          "
        >
          <Wand2 class="h-3.5 w-3.5" />
          <span>图生视频</span>
        </button>
      </div>

      <!-- CARD 1: Prompt-First Video Motion & Camera Composer -->
      <div class="space-y-2.5 rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs dark:border-white/[0.08] dark:bg-[#121726]">
        <div class="flex items-center justify-between">
          <label class="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100">
            <Sparkles class="h-3.5 w-3.5 text-indigo-500" />
            <span>镜头运镜与动作描述</span>
          </label>
          <button
            type="button"
            :disabled="optimizing"
            @click="handleOptimizePrompt"
            class="flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-600 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200"
          >
            <Loader2 v-if="optimizing" class="h-3 w-3 animate-spin" />
            <Sparkles v-else class="h-3 w-3" />
            <span>AI 润色</span>
          </button>
        </div>

        <textarea
          v-model="prompt"
          rows="4"
          placeholder="描述画面主体、动态动作、运镜方式（推进/环绕/特写）与光影氛围，例如：电商产品360度缓慢环绕展示，晨光柔和掠过表面金属质感，电影级浅景深..."
          class="w-full resize-none rounded-xl border border-slate-200/90 bg-slate-50/75 p-2.5 text-xs leading-relaxed text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-400 focus:bg-white dark:border-white/[0.12] dark:bg-[#0d121f] dark:text-slate-100 dark:placeholder-slate-400 dark:focus:border-indigo-400 dark:focus:bg-[#161e31]"
        />

        <div v-if="videoPresets.length" class="flex flex-wrap items-center gap-1.5">
          <span class="text-[10px] font-semibold text-slate-400">运镜灵感：</span>
          <button
            v-for="p in videoPresets"
            :key="p.title"
            type="button"
            @click="prompt = p.prompt"
            class="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300"
          >
            {{ p.title }}
          </button>
        </div>
      </div>

      <!-- CARD 2: Image-to-Video Frame / Reference Upload -->
      <div
        v-if="mode === 'i2v'"
        class="space-y-3 rounded-2xl border border-indigo-200/80 bg-white p-3.5 shadow-2xs dark:border-indigo-400/25 dark:bg-[#121726]"
      >
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <label class="text-xs font-extrabold text-slate-900 dark:text-slate-100">
              {{ supportsFirstLastFrame ? '首帧 / 参考图片' : '参考图片（图生视频）' }}
              <span class="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200">
                {{ referenceImages.length }}/{{ maxRefs }}
              </span>
            </label>
            <button
              v-if="referenceImages.length > 0"
              type="button"
              @click="referenceImages = []"
              class="text-[11px] font-semibold text-rose-500 hover:text-rose-600"
            >
              清空
            </button>
          </div>

          <input
            ref="refFileInputRef"
            type="file"
            accept="image/*"
            multiple
            class="hidden"
            @change="onRefFileChange"
          />

          <div
            v-if="referenceImages.length > 0"
            @dragover.prevent="isDraggingRefs = true"
            @dragleave.prevent="isDraggingRefs = false"
            @drop.prevent="onRefDrop"
            class="grid grid-cols-4 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2 dark:border-white/[0.08] dark:bg-[#0d121f]"
          >
            <div
              v-for="(url, idx) in referenceImages"
              :key="`${url}-${idx}`"
              class="group relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-white/[0.1]"
            >
              <img :src="url" :alt="`参考图 #${idx + 1}`" class="h-full w-full object-cover" />
              <span class="absolute bottom-1 left-1 rounded bg-black/65 px-1 font-mono text-[9px] text-white">
                {{ idx === 0 && supportsFirstLastFrame ? '首帧' : `#${idx + 1}` }}
              </span>
              <button
                type="button"
                @click="referenceImages = referenceImages.filter((_, i) => i !== idx)"
                class="absolute right-1 top-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-rose-500"
              >
                <X class="h-3 w-3" />
              </button>
            </div>

            <button
              v-if="referenceImages.length < maxRefs"
              type="button"
              :disabled="uploadingRefs"
              @click="refFileInputRef?.click()"
              class="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white text-[10px] text-slate-500 hover:border-indigo-400 hover:text-indigo-600 dark:border-white/[0.15] dark:bg-white/[0.03] dark:text-slate-400"
            >
              <Loader2 v-if="uploadingRefs" class="h-4 w-4 animate-spin text-indigo-500" />
              <Plus v-else class="h-4 w-4" />
              <span>添加</span>
            </button>
          </div>

          <button
            v-else
            type="button"
            @click="refFileInputRef?.click()"
            @dragover.prevent="isDraggingRefs = true"
            @dragleave.prevent="isDraggingRefs = false"
            @drop.prevent="onRefDrop"
            class="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-5 text-xs text-slate-500 transition hover:border-indigo-400 hover:text-slate-700 dark:border-white/[0.15] dark:bg-[#0d121f] dark:text-slate-400"
          >
            <Loader2 v-if="uploadingRefs" class="h-5 w-5 animate-spin text-indigo-500" />
            <Upload v-else class="h-5 w-5 text-indigo-500" />
            <span class="font-semibold">{{ uploadingRefs ? '正在上传图片...' : '点击或拖拽上传首帧 / 参考图片' }}</span>
          </button>

          <div
            v-if="props.brushDrafts && props.brushDrafts.length > 0"
            class="flex items-center gap-1.5 overflow-x-auto pt-1"
          >
            <span class="flex shrink-0 items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              <Bookmark class="h-3 w-3" />
              画笔草稿：
            </span>
            <button
              v-for="d in props.brushDrafts"
              :key="d.id"
              type="button"
              @click="!referenceImages.includes(d.url) && (referenceImages = [...referenceImages, d.url].slice(0, maxRefs))"
              class="flex shrink-0 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 p-0.5 pr-1.5 text-[10px] dark:border-amber-400/25 dark:bg-amber-500/10"
            >
              <img :src="d.url" :alt="d.title" class="h-5 w-5 rounded object-cover" />
              <span class="max-w-[64px] truncate">{{ d.title }}</span>
            </button>
          </div>
        </div>

        <div v-if="supportsFirstLastFrame" class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">尾帧图片（选填 · 首尾帧过渡）</label>
            <button
              v-if="lastFrameUrl"
              type="button"
              @click="lastFrameUrl = ''"
              class="text-[10px] font-semibold text-rose-500"
            >
              移除尾帧
            </button>
          </div>
          <input ref="lastFrameInputRef" type="file" accept="image/*" class="hidden" @change="onLastFrameChange" />
          <div
            v-if="lastFrameUrl"
            class="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5 dark:border-white/[0.1] dark:bg-[#0d121f]"
          >
            <img :src="lastFrameUrl" alt="尾帧" class="h-10 w-10 rounded-lg object-cover" />
            <span class="flex-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">已挂载尾帧图</span>
            <button
              type="button"
              @click="lastFrameInputRef?.click()"
              class="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium dark:border-white/[0.1] dark:bg-white/[0.06]"
            >
              更换
            </button>
          </div>
          <button
            v-else
            type="button"
            :disabled="uploadingLastFrame"
            @click="lastFrameInputRef?.click()"
            class="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-2 text-[11px] font-medium text-slate-500 hover:border-indigo-400 hover:text-indigo-600 dark:border-white/[0.1] dark:bg-white/[0.02] dark:text-slate-400"
          >
            <Loader2 v-if="uploadingLastFrame" class="h-3.5 w-3.5 animate-spin" />
            <Plus v-else class="h-3.5 w-3.5" />
            <span>上传尾帧图（可选）</span>
          </button>
        </div>
      </div>

      <!-- CARD 3: Video Models Matrix -->
      <div class="space-y-2 rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs dark:border-white/[0.08] dark:bg-[#121726]">
        <div class="flex items-center justify-between">
          <label class="text-xs font-extrabold text-slate-900 dark:text-slate-100">视频模型</label>
          <button
            v-if="props.isAdmin"
            type="button"
            @click="emit('openSettings')"
            class="text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-300"
          >
            + 管理模型
          </button>
        </div>

        <div class="grid max-h-[225px] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
          <button
            v-for="m in videoModels"
            :key="m.id"
            type="button"
            @click="selectedModelId = m.id"
            class="group relative flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all"
            :class="
              selectedModelId === m.id
                ? 'border-indigo-500 bg-indigo-50/90 shadow-2xs ring-1 ring-indigo-400/50 dark:border-indigo-400 dark:bg-indigo-500/25 dark:ring-indigo-300/50'
                : 'border-slate-200/90 bg-slate-50/60 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#171f32] dark:hover:border-indigo-400/60'
            "
            :title="m.description || m.display_name"
          >
            <span
              class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br font-mono text-[10px] font-extrabold shadow-2xs"
              :class="getVideoBrandColor(m)"
            >
              {{ getVideoBrandTag(m) }}
            </span>

            <div class="min-w-0 flex-1">
              <div
                class="truncate text-[11px] font-bold leading-tight"
                :class="selectedModelId === m.id ? 'text-indigo-700 dark:text-white' : 'text-slate-800 dark:text-slate-100'"
              >
                {{ m.display_name }}
              </div>
              <div class="mt-0.5 flex items-center gap-1">
                <span class="rounded bg-amber-50 px-1 py-[1px] font-mono text-[9px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                  {{ formatVideoCardCost(m) }}
                </span>
              </div>
            </div>

            <span
              v-if="selectedModelId === m.id"
              class="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white"
            >
              <Check class="h-2.5 w-2.5 stroke-[3]" />
            </span>
          </button>
        </div>

        <div
          v-if="currentModel && currentModel.provider_type !== 'mock' && !currentModel.provider_has_key"
          class="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-100"
        >
          <div class="flex items-center gap-1.5">
            <AlertTriangle class="h-3.5 w-3.5 shrink-0" />
            <span>{{ props.isAdmin ? '该中转站尚未配置 API Key' : '当前模型暂未完成服务端配置，请联系管理员' }}</span>
          </div>
          <button v-if="props.isAdmin" type="button" @click="emit('openSettings')" class="shrink-0 font-semibold underline">
            去配置
          </button>
        </div>
      </div>

      <!-- CARD 4: Video Specs Capsule -->
      <div class="space-y-3 rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs dark:border-white/[0.08] dark:bg-[#121726]">
        <div class="space-y-1.5">
          <label class="text-xs font-extrabold text-slate-900 dark:text-slate-100">输出分辨率</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="res in availableResolutions"
              :key="res"
              type="button"
              @click="resolution = res"
              class="rounded-xl border px-3 py-1.5 text-xs font-bold transition"
              :class="
                resolution === res
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#171f32] dark:text-slate-200'
              "
            >
              {{ res }}
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-extrabold text-slate-900 dark:text-slate-100">画面比例</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="r in availableAspectRatios"
              :key="r"
              type="button"
              @click="aspectRatio = r"
              class="rounded-xl border px-3 py-1.5 text-xs font-bold transition"
              :class="
                aspectRatio === r
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#171f32] dark:text-slate-200'
              "
            >
              {{ r }}
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="flex items-center gap-1 text-xs font-extrabold text-slate-900 dark:text-slate-100">
              <Clock class="h-3.5 w-3.5 text-indigo-500" />
              <span>视频时长</span>
            </label>
            <span v-if="currentModel?.pricing?.perSecond" class="font-mono text-[10px] font-bold text-amber-700 dark:text-amber-300">
              {{ perSecondRate }} 积分/秒 × {{ duration }}秒
            </span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="d in availableDurations"
              :key="d"
              type="button"
              @click="duration = d"
              class="rounded-xl border px-3.5 py-1.5 font-mono text-xs font-bold transition"
              :class="
                duration === d
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#171f32] dark:text-slate-200'
              "
            >
              {{ d }}s
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Floating Capsule Launch Footer -->
    <div class="space-y-2 border-t border-slate-200/80 bg-white/95 p-3.5 backdrop-blur dark:border-white/[0.08] dark:bg-[#0e1320]/95">
      <div class="flex items-center justify-between text-[11px]">
        <span class="flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
          <Coins class="h-3.5 w-3.5 text-amber-500" />
          <span v-if="props.isAdmin">管理员免扣（标准 {{ getModelUnitCredits(currentModel, resolution, duration) }} 积分）</span>
          <span v-else>消耗 <strong class="font-mono text-amber-700 dark:text-amber-300">{{ estimatedTotalCredits }}</strong> 积分</span>
        </span>
        <button
          v-if="!props.isAdmin && !hasEnoughCredits"
          type="button"
          @click="emit('openUserCenter')"
          class="font-bold text-rose-600 underline dark:text-rose-400"
        >
          余额不足
        </button>
      </div>

      <button
        type="button"
        :disabled="props.submitting || !selectedModelId || !prompt.trim() || (!props.isAdmin && !hasEnoughCredits)"
        @click="handleSubmit"
        class="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 py-3 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
      >
        <Loader2 v-if="props.submitting" class="h-4 w-4 animate-spin" />
        <Film v-else class="h-4 w-4" />
        <span>
          {{ props.submitting ? '正在提交视频任务...' : `立即生成 ${duration}s 视频${!props.isAdmin && estimatedTotalCredits > 0 ? `（${estimatedTotalCredits} 积分）` : ''}` }}
        </span>
      </button>
    </div>
  </aside>
</template>
