<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  Bookmark,
  Brush,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import { getModelUnitCredits } from '../utils/avatar';
import type { BrushDraftItem, CreationMode, CreateGenerationPayload, PromptPreset, StudioModel } from '../types';

const DEFAULT_MAX_I2I_REFS = 8;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem-${crypto.randomUUID()}`;
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isImageFile(file: File) {
  return Boolean(file.type?.startsWith('image/')) || IMAGE_EXT_RE.test(file.name || '');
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
  (e: 'openBrush', payload: { url: string; title?: string }): void;
  (e: 'deleteBrushDraft', id: string): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const mode = ref<Exclude<CreationMode, 'ecom' | 'material' | 'suite' | 'aplus'>>('t2i');
const selectedModelId = ref<string>('');
const prompt = ref<string>('');
const negativePrompt = ref<string>('');
const aspectRatio = ref<string>('1:1');
const resolution = ref<string>('1K');
const outputFormat = ref<string>('jpeg');
const duration = ref<number>(5);
const count = ref<number>(1);
const seed = ref<string>('');

// Single reference image for i2v (first frame)
const referenceImageUrl = ref<string>('');
// Multi reference images for i2i (up to 8 reference images)
const i2iReferenceImages = ref<string[]>([]);

const showAdvanced = ref<boolean>(false);
const optimizing = ref<boolean>(false);
const uploadingI2i = ref<boolean>(false);
const isDraggingI2i = ref<boolean>(false);

const i2iFileInputRef = ref<HTMLInputElement | null>(null);

const isVideoMode = computed(() => mode.value === 't2v' || mode.value === 'i2v');
const isI2iMode = computed(() => mode.value === 'i2i');
const isI2vMode = computed(() => mode.value === 'i2v');

const availableModels = computed(() => {
  const targetMedia = isVideoMode.value ? 'video' : 'image';
  return props.models.filter((m) => m.is_enabled && m.media_type === targetMedia);
});

const currentModel = computed(() => availableModels.value.find((m) => m.id === selectedModelId.value));

const estimatedUnitCredits = computed(() => getModelUnitCredits(currentModel.value, resolution.value));
const estimatedTotalCredits = computed(() => {
  if (props.isAdmin) return 0;
  const n = isVideoMode.value ? 1 : count.value;
  return estimatedUnitCredits.value * n;
});
const hasEnoughCredits = computed(() => {
  if (props.isAdmin) return true;
  return (props.userCredits ?? 0) >= estimatedTotalCredits.value;
});

function formatModelCardCost(m: StudioModel): string {
  const minC = m.pricing?.minCredits ?? getModelUnitCredits(m, '1K');
  const maxC = m.pricing?.maxCredits ?? minC;
  if (minC === 0 && maxC === 0) return '免费';
  if (minC !== maxC) return `${minC}-${maxC}积分`;
  return `${minC}积分`;
}

const maxI2iRefs = computed(() => currentModel.value?.capabilities?.maxReferences || DEFAULT_MAX_I2I_REFS);

const availableResolutions = computed(() => {
  const list = currentModel.value?.capabilities?.resolutions;
  return list && list.length > 0 ? list : ['1K'];
});

function pickPreferredImageFormat(model?: StudioModel): string {
  const cleanFormats = (model?.capabilities?.formats || [])
    .map((f) => f.toLowerCase())
    .filter((f) => f && f !== 'auto');
  if (cleanFormats.includes('jpeg')) return 'jpeg';
  if (cleanFormats.includes('jpg')) return 'jpg';
  if (cleanFormats.includes('png')) return 'png';
  return cleanFormats[0] || 'png';
}

type ModelLogoBrand = 'openai-flare' | 'openai-sunburst' | 'openai' | 'seedream' | 'nanobanana-pro' | 'nanobanana' | 'generic';

function getModelLogoBrand(m: StudioModel): ModelLogoBrand {
  const hay = `${m.display_name || ''} ${m.model_key || ''}`.toLowerCase();
  if (hay.includes('gpt') || hay.includes('openai') || hay.includes('dall')) {
    if (hay.includes('sunburst')) return 'openai-sunburst';
    return hay.includes('flare') ? 'openai-flare' : 'openai';
  }
  if (hay.includes('seedream') || hay.includes('doubao') || hay.includes('jimeng')) {
    return 'seedream';
  }
  if (hay.includes('banana') || hay.includes('gemini') || hay.includes('imagen')) {
    return hay.includes('pro') ? 'nanobanana-pro' : 'nanobanana';
  }
  return 'generic';
}

const filteredPresets = computed(() => {
  const targetMedia = isVideoMode.value ? 'video' : 'image';
  return props.presets.filter((p) => p.media_type === targetMedia).slice(0, 3);
});

watch(
  [availableModels, isVideoMode],
  () => {
    if (!availableModels.value.some((m) => m.id === selectedModelId.value)) {
      selectedModelId.value = availableModels.value[0]?.id || '';
    }
    if (isVideoMode.value && aspectRatio.value === '1:1') {
      aspectRatio.value = '16:9';
    }
  },
  { immediate: true }
);

watch(
  currentModel,
  (model) => {
    if (!model || isVideoMode.value) return;
    const cap = model.capabilities;
    outputFormat.value = pickPreferredImageFormat(model);
    if (!cap) return;
    if (cap.resolutions?.length && !cap.resolutions.includes(resolution.value)) {
      resolution.value = cap.defaultResolution || cap.resolutions[0] || '1K';
    }
    if (cap.aspectRatios?.length && !cap.aspectRatios.includes(aspectRatio.value)) {
      aspectRatio.value = cap.defaultAspectRatio || cap.aspectRatios[0] || '1:1';
    }
  },
  { immediate: true }
);

const modeTabs: { id: Exclude<CreationMode, 'ecom' | 'material' | 'suite' | 'aplus'>; label: string; icon: any }[] = [
  { id: 't2i', label: '文生图', icon: ImageIcon },
  { id: 'i2i', label: '图生图', icon: ImagePlus }
];

const allAspectRatioOptions = [
  { value: 'auto', label: '自动', boxClass: 'w-4 h-4 border-dashed' },
  { value: '1:1', label: '1:1', boxClass: 'w-4 h-4' },
  { value: '16:9', label: '16:9', boxClass: 'w-5 h-3' },
  { value: '9:16', label: '9:16', boxClass: 'w-3 h-5' },
  { value: '4:3', label: '4:3', boxClass: 'w-[18px] h-[14px]' },
  { value: '3:4', label: '3:4', boxClass: 'w-[14px] h-[18px]' },
  { value: '3:2', label: '3:2', boxClass: 'w-[18px] h-3' },
  { value: '2:3', label: '2:3', boxClass: 'w-3 h-[18px]' },
  { value: '21:9', label: '21:9', boxClass: 'w-5 h-2.5' }
];

const aspectRatios = computed(() => {
  if (isVideoMode.value) {
    return allAspectRatioOptions.filter((r) => ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2'].includes(r.value));
  }
  const allowed = currentModel.value?.capabilities?.aspectRatios;
  if (!allowed || allowed.length === 0) {
    return allAspectRatioOptions.filter((r) => ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2'].includes(r.value));
  }
  const matched = allAspectRatioOptions.filter((r) => allowed.includes(r.value));
  return matched.length > 0 ? matched : allAspectRatioOptions.slice(1, 7);
});

const batchCounts = [1, 2, 4];

async function handleOptimizePrompt() {
  if (!prompt.value.trim()) {
    emit('notify', { type: 'info', message: '请先输入简短想法，再点击 AI 润色' });
    return;
  }
  optimizing.value = true;
  try {
    const res = await api.optimizePrompt({
      prompt: prompt.value,
      media_type: isVideoMode.value ? 'video' : 'image',
      provider_id: currentModel.value?.provider_id
    });
    prompt.value = res.optimizedPrompt;
    emit('notify', {
      type: 'success',
      message: res.source === 'relay-llm' ? '已通过中转站 LLM 完成提示词润色' : '已应用电影级提示词润色模板'
    });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '润色失败' });
  } finally {
    optimizing.value = false;
  }
}

// Multi reference upload (i2i, up to 8 images)
async function uploadI2iFiles(fileList: File[]) {
  const imageFiles = fileList.filter(isImageFile);
  if (imageFiles.length === 0) {
    emit('notify', { type: 'error', message: '未检测到有效图片文件（支持 PNG / JPG / WEBP / GIF 等）' });
    return;
  }

  const limit = maxI2iRefs.value;
  const remaining = limit - i2iReferenceImages.value.length;
  if (remaining <= 0) {
    emit('notify', { type: 'info', message: `当前模型最多支持上传 ${limit} 张参考垫图` });
    return;
  }

  let toUpload = imageFiles;
  if (imageFiles.length > remaining) {
    toUpload = imageFiles.slice(0, remaining);
    emit('notify', {
      type: 'info',
      message: `当前模型最多支持 ${limit} 张参考垫图，已自动选取前 ${remaining} 张`
    });
  }

  uploadingI2i.value = true;
  try {
    const res = await api.uploadReferenceImagesBatch(toUpload);
    const urls = res.files.map((f) => f.url);
    i2iReferenceImages.value = [...i2iReferenceImages.value, ...urls].slice(0, limit);
    emit('notify', { type: 'success', message: `成功上传 ${urls.length} 张参考垫图` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '参考垫图上传失败' });
  } finally {
    uploadingI2i.value = false;
  }
}

function onI2iFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  if (files.length) uploadI2iFiles(files);
  input.value = '';
}

function onI2iDrop(e: DragEvent) {
  isDraggingI2i.value = false;
  const files = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
  if (files.length) uploadI2iFiles(files);
}

function removeI2iRef(idx: number) {
  i2iReferenceImages.value = i2iReferenceImages.value.filter((_, i) => i !== idx);
}

function applyPreset(preset: PromptPreset) {
  prompt.value = preset.prompt;
  aspectRatio.value = preset.aspect_ratio;
}

function handleSubmit() {
  if (props.submitting) return;
  if (isVideoMode.value) {
    emit('notify', { type: 'info', message: '此功能尚未开放' });
    return;
  }
  if (!prompt.value.trim()) {
    emit('notify', { type: 'error', message: '请输入画面描述提示词' });
    return;
  }
  if (!selectedModelId.value) {
    emit('notify', { type: 'error', message: '请先在设置中启用至少一个可用模型' });
    return;
  }
  if (isI2iMode.value && i2iReferenceImages.value.length === 0) {
    emit('notify', { type: 'error', message: '图生图模式请至少上传 1 张参考垫图' });
    return;
  }
  if (isI2vMode.value && !referenceImageUrl.value) {
    emit('notify', { type: 'error', message: '图生视频模式请先上传一张首帧参考图' });
    return;
  }

  emit('submit', {
    mode: mode.value,
    model_id: selectedModelId.value,
    prompt: prompt.value.trim(),
    negative_prompt: negativePrompt.value.trim(),
    aspect_ratio: aspectRatio.value,
    resolution: isVideoMode.value ? undefined : resolution.value,
    output_format: isVideoMode.value ? undefined : outputFormat.value,
    duration: isVideoMode.value ? duration.value : undefined,
    count: isVideoMode.value ? 1 : count.value,
    seed: seed.value.trim(),
    reference_image_url: isI2iMode.value
      ? i2iReferenceImages.value[0] || ''
      : referenceImageUrl.value,
    reference_images: isI2iMode.value ? i2iReferenceImages.value : [],
    idempotency_key: makeIdempotencyKey()
  });
}

function onKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    handleSubmit();
  }
}

function loadFromParams(params: {
  mode?: CreationMode;
  prompt?: string;
  negative_prompt?: string;
  aspect_ratio?: string;
  resolution?: string;
  output_format?: string;
  duration?: number | null;
  seed?: string;
  reference_image_url?: string;
  reference_images?: string[];
  model_id?: string;
}) {
  if (
    params.mode &&
    params.mode !== 'ecom' &&
    params.mode !== 'material' &&
    params.mode !== 'suite' &&
    params.mode !== 'aplus'
  ) {
    mode.value = params.mode;
  }
  if (params.prompt !== undefined) prompt.value = params.prompt;
  if (params.negative_prompt !== undefined) negativePrompt.value = params.negative_prompt;
  if (params.aspect_ratio) aspectRatio.value = params.aspect_ratio;
  if (params.resolution) resolution.value = params.resolution;
  if (params.duration) duration.value = params.duration;
  if (params.seed !== undefined) seed.value = params.seed;

  if (params.mode === 'i2i') {
    if (params.reference_images && params.reference_images.length > 0) {
      i2iReferenceImages.value = params.reference_images.slice(0, maxI2iRefs.value);
    } else if (params.reference_image_url) {
      i2iReferenceImages.value = [params.reference_image_url];
    } else {
      i2iReferenceImages.value = [];
    }
  } else if (params.reference_image_url !== undefined) {
    referenceImageUrl.value = params.reference_image_url;
  }

  if (params.model_id && props.models.some((m) => m.id === params.model_id)) {
    selectedModelId.value = params.model_id;
  }
  outputFormat.value = pickPreferredImageFormat(currentModel.value);
}

function addAsI2iReference(url: string, regionalPrompt?: string) {
  if (!url) return;
  mode.value = 'i2i';
  const limit = maxI2iRefs.value;
  if (!i2iReferenceImages.value.includes(url)) {
    if (i2iReferenceImages.value.length >= limit) {
      i2iReferenceImages.value = [...i2iReferenceImages.value.slice(0, limit - 1), url];
    } else {
      i2iReferenceImages.value = [...i2iReferenceImages.value, url];
    }
  }
  if (regionalPrompt && regionalPrompt.trim()) {
    prompt.value = regionalPrompt.trim();
  }
}

defineExpose({ loadFromParams, addAsI2iReference });
</script>

<template>
  <aside
    class="flex w-full shrink-0 flex-col border-b border-slate-200/80 bg-slate-50/55 transition-colors duration-200 dark:border-white/[0.07] dark:bg-[#0c101a] lg:h-full lg:w-[392px] lg:border-b-0 lg:border-r"
  >
    <div class="flex-1 space-y-3.5 overflow-y-auto p-3.5 lg:p-4">
      <!-- Floating Capsule Mode Switcher (文生图 / 图生图) -->
      <div class="grid grid-cols-2 gap-1 rounded-full border border-slate-200/90 bg-white p-1 shadow-2xs dark:border-white/[0.08] dark:bg-[#131929]">
        <button
          v-for="tab in modeTabs"
          :key="tab.id"
          type="button"
          @click="mode = tab.id"
          class="flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-bold transition-all"
          :class="
            mode === tab.id
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
          "
        >
          <component :is="tab.icon" class="h-3.5 w-3.5" />
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <!-- Video Modes Fallback Notice -->
      <div
        v-if="isVideoMode"
        class="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300/90 bg-white px-6 py-16 text-center dark:border-white/[0.12] dark:bg-white/[0.02]"
      >
        <div
          class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-50 to-indigo-50 ring-1 ring-amber-200/80 dark:from-indigo-500/15 dark:to-amber-500/15 dark:ring-white/15"
        >
          <Film class="h-7 w-7 text-amber-600 dark:text-amber-300" />
        </div>
        <h3 class="text-base font-extrabold text-slate-900 dark:text-white">此功能尚未开放</h3>
        <p class="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {{ mode === 't2v' ? '文生视频' : '图生视频' }}功能暂未开放，敬请期待。您可以切换至「文生图」或「图生图」开始创作。
        </p>
      </div>

      <template v-else>
        <!-- CARD 1: Prompt-First Creative Composer -->
        <div class="space-y-2.5 rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs dark:border-white/[0.08] dark:bg-[#121726]">
          <div class="flex items-center justify-between">
            <label class="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100">
              <Sparkles class="h-3.5 w-3.5 text-indigo-500" />
              <span>创意画面描述 (Prompt)</span>
            </label>
            <button
              type="button"
              :disabled="optimizing"
              @click="handleOptimizePrompt"
              class="flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-600 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200"
            >
              <Loader2 v-if="optimizing" class="h-3 w-3 animate-spin" />
              <Wand2 v-else class="h-3 w-3" />
              <span>AI 润色</span>
            </button>
          </div>

          <textarea
            v-model="prompt"
            rows="4"
            @keydown="onKeydown"
            placeholder="描述画面主体、商业光影、构图角度与材质氛围，例如：极简暖白大理石展台上的无线降噪耳机，柔和晨光轮廓，8K商业棚拍..."
            class="w-full resize-none rounded-xl border border-slate-200/90 bg-slate-50/75 p-2.5 text-xs leading-relaxed text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#0d121f] dark:text-slate-100 dark:placeholder-slate-500"
          />

          <div v-if="filteredPresets.length" class="flex flex-wrap items-center gap-1.5">
            <span class="text-[10px] font-semibold text-slate-400">灵感快填：</span>
            <button
              v-for="p in filteredPresets"
              :key="p.title"
              type="button"
              @click="applyPreset(p)"
              class="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300"
            >
              {{ p.title }}
            </button>
          </div>

          <!-- Quick Reuse Temporary Brush Drafts Strip -->
          <div
            v-if="props.brushDrafts && props.brushDrafts.length > 0"
            class="space-y-1.5 rounded-xl border border-amber-200/90 bg-amber-50/65 p-2 dark:border-amber-400/25 dark:bg-amber-500/[0.08]"
          >
            <div class="flex items-center justify-between text-[10px]">
              <span class="flex items-center gap-1 font-bold text-amber-900 dark:text-amber-200">
                <Bookmark class="h-3 w-3 text-amber-600 dark:text-amber-300" />
                <span>画笔标注草稿 ({{ props.brushDrafts.length }})</span>
              </span>
              <span class="text-amber-700/80 dark:text-amber-300/75">点击载入垫图</span>
            </div>
            <div class="flex gap-1.5 overflow-x-auto pb-0.5">
              <div
                v-for="d in props.brushDrafts"
                :key="d.id"
                class="group relative flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-white p-1 pr-2 text-[10px] shadow-2xs dark:border-white/[0.1] dark:bg-[#141926]"
              >
                <button
                  type="button"
                  @click="addAsI2iReference(d.url, d.compiledPrompt); emit('notify', { type: 'success', message: d.compiledPrompt ? `已将画笔局部编辑草稿「${d.title}」及多部位提示词载入参考垫图` : `已复用画笔草稿「${d.title}」到图生图参考` })"
                  class="flex items-center gap-1.5 text-left"
                >
                  <img :src="d.url" :alt="d.title" class="h-7 w-7 rounded object-cover" />
                  <span class="max-w-[74px] truncate font-medium text-slate-800 dark:text-slate-200">{{ d.title }}</span>
                </button>
                <button
                  type="button"
                  title="继续画笔编辑"
                  @click="emit('openBrush', { url: d.url, title: d.title })"
                  class="text-amber-600 hover:text-amber-500 dark:text-amber-300"
                >
                  <Brush class="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title="删除临时草稿"
                  @click="emit('deleteBrushDraft', d.id)"
                  class="text-slate-400 hover:text-rose-500"
                >
                  <Trash2 class="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- CARD 2: Reference Images Tray (when 图生图 mode is active) -->
        <div
          v-if="isI2iMode"
          class="space-y-2 rounded-2xl border border-indigo-200/80 bg-white p-3.5 shadow-2xs dark:border-indigo-400/25 dark:bg-[#121726]"
        >
          <div class="flex items-center justify-between">
            <label class="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100">
              <ImagePlus class="h-3.5 w-3.5 text-indigo-500" />
              <span>参考垫图</span>
              <span
                class="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold"
                :class="
                  i2iReferenceImages.length >= maxI2iRefs
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                "
              >
                {{ i2iReferenceImages.length }} / {{ maxI2iRefs }}
              </span>
            </label>
            <button
              v-if="i2iReferenceImages.length > 0"
              type="button"
              @click="i2iReferenceImages = []"
              class="text-[11px] font-semibold text-rose-500 hover:text-rose-600"
            >
              清空全部
            </button>
          </div>

          <input
            ref="i2iFileInputRef"
            type="file"
            accept="image/*"
            multiple
            class="hidden"
            @change="onI2iFileChange"
          />

          <div
            v-if="i2iReferenceImages.length > 0"
            @dragover.prevent="isDraggingI2i = true"
            @dragleave.prevent="isDraggingI2i = false"
            @drop.prevent="onI2iDrop"
            class="grid grid-cols-4 gap-2 rounded-xl border p-2 transition"
            :class="
              isDraggingI2i
                ? 'border-indigo-400 bg-indigo-50/50 dark:bg-indigo-500/10'
                : 'border-slate-200 bg-slate-50/70 dark:border-white/[0.08] dark:bg-[#0d121f]'
            "
          >
            <div
              v-for="(url, idx) in i2iReferenceImages"
              :key="`${url}-${idx}`"
              class="group relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-white/[0.1] dark:bg-[#0b0e16]"
            >
              <img :src="url" :alt="`参考垫图 #${idx + 1}`" class="h-full w-full object-cover" />
              <span class="absolute bottom-1 left-1 rounded bg-black/65 px-1 font-mono text-[9px] text-white">
                #{{ idx + 1 }}
              </span>
              <button
                type="button"
                title="局部框选标注此垫图"
                @click="emit('openBrush', { url, title: `参考垫图_${idx + 1}` })"
                class="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/95 text-slate-950 shadow-xs transition hover:bg-amber-400"
              >
                <Brush class="h-2.5 w-2.5" />
              </button>
              <button
                type="button"
                title="移除该垫图"
                @click="removeI2iRef(idx)"
                class="absolute right-1 top-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-black/70 text-white opacity-90 transition hover:bg-rose-500 group-hover:opacity-100"
              >
                <X class="h-3 w-3" />
              </button>
            </div>

            <button
              v-if="i2iReferenceImages.length < maxI2iRefs"
              type="button"
              :disabled="uploadingI2i"
              @click="i2iFileInputRef?.click()"
              class="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white text-[10px] text-slate-500 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-white/[0.15] dark:bg-white/[0.03] dark:text-slate-400"
            >
              <Loader2 v-if="uploadingI2i" class="h-4 w-4 animate-spin text-indigo-500" />
              <Plus v-else class="h-4 w-4" />
              <span>添加</span>
            </button>
          </div>

          <button
            v-else
            type="button"
            @click="i2iFileInputRef?.click()"
            @dragover.prevent="isDraggingI2i = true"
            @dragleave.prevent="isDraggingI2i = false"
            @drop.prevent="onI2iDrop"
            class="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed py-5 text-xs transition"
            :class="
              isDraggingI2i
                ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-200'
                : 'border-slate-300 bg-slate-50/70 text-slate-500 hover:border-indigo-400 hover:text-slate-700 dark:border-white/[0.15] dark:bg-[#0d121f] dark:text-slate-400'
            "
          >
            <Loader2 v-if="uploadingI2i" class="h-5 w-5 animate-spin text-indigo-500" />
            <Upload v-else class="h-5 w-5 text-indigo-500" />
            <span class="font-semibold">{{ uploadingI2i ? '正在上传参考垫图...' : `点击或拖拽上传参考垫图（最多 ${maxI2iRefs} 张）` }}</span>
            <span class="text-[10px] text-slate-400">上传后支持点击画笔图标进行多部位局部框选标注</span>
          </button>
        </div>

        <!-- CARD 3: Tactile Model Matrix -->
        <div class="space-y-2 rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs dark:border-white/[0.08] dark:bg-[#121726]">
          <div class="flex items-center justify-between">
            <label class="text-xs font-extrabold text-slate-900 dark:text-slate-100">生成模型</label>
            <button
              v-if="props.isAdmin"
              type="button"
              @click="emit('openSettings')"
              class="text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-300"
            >
              + 管理模型
            </button>
          </div>

          <div class="grid max-h-[220px] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
            <button
              v-for="m in availableModels"
              :key="m.id"
              type="button"
              @click="selectedModelId = m.id"
              class="group relative flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left transition-all"
              :class="
                selectedModelId === m.id
                  ? 'border-indigo-500 bg-indigo-50/90 shadow-2xs ring-1 ring-indigo-400/50 dark:border-indigo-400 dark:bg-indigo-500/25 dark:ring-indigo-300/50'
                  : 'border-slate-200/90 bg-slate-50/60 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#171f32] dark:hover:border-indigo-400/60'
              "
              :title="m.display_name"
            >
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg shadow-2xs"
                :class="
                  getModelLogoBrand(m) === 'openai-flare'
                    ? 'bg-gradient-to-br from-amber-500 to-orange-600 text-white'
                    : getModelLogoBrand(m) === 'openai-sunburst'
                      ? 'bg-gradient-to-br from-orange-400 via-rose-500 to-amber-500 text-white'
                      : getModelLogoBrand(m) === 'openai'
                        ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white'
                        : getModelLogoBrand(m) === 'seedream'
                          ? 'bg-gradient-to-br from-sky-500 via-blue-600 to-violet-600 text-white'
                          : getModelLogoBrand(m) === 'nanobanana-pro'
                            ? 'bg-gradient-to-br from-yellow-400 via-amber-400 to-orange-500 text-slate-950'
                            : getModelLogoBrand(m) === 'nanobanana'
                              ? 'bg-gradient-to-br from-yellow-300 to-amber-400 text-slate-950'
                              : 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white'
                "
              >
                <svg
                  v-if="
                    getModelLogoBrand(m) === 'openai' ||
                    getModelLogoBrand(m) === 'openai-flare' ||
                    getModelLogoBrand(m) === 'openai-sunburst'
                  "
                  class="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path
                    d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.51 2.9A5.98 5.98 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07ZM13.26 22.43a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.8.8 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.49 4.5Zm-9.66-4.13a4.47 4.47 0 0 1-.53-3.01l.14.08 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06l-4.84 2.79a4.5 4.5 0 0 1-6.14-1.64ZM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.9Zm16.6 3.86-5.83-3.37 2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.41-.68Zm2.01-3.02-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.66ZM8.31 12.86 6.29 11.7a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.8.8 0 0 0-.39.68Zm1.1-2.37 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5Z"
                  />
                </svg>
                <svg v-else-if="getModelLogoBrand(m) === 'seedream'" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2c1.6 4.7 5.3 8.4 10 10-4.7 1.6-8.4 5.3-10 10-1.6-4.7-5.3-8.4-10-10 4.7-1.6 8.4-5.3 10-10Z" />
                  <circle cx="12" cy="12" r="2.6" fill="#0ea5e9" />
                </svg>
                <svg
                  v-else-if="getModelLogoBrand(m) === 'nanobanana-pro' || getModelLogoBrand(m) === 'nanobanana'"
                  class="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <path
                    d="M17.2 4.3c.9 3.6-.1 7.9-3.1 10.9-2.8 2.8-6.7 3.9-10.1 3.2-.5-.1-.7.6-.3.9 3.8 2.8 9.4 2.4 13.1-1.3 3.7-3.7 4.2-9.2 1.6-13.2-.3-.5-1.3-.9-1.2-.5Z"
                    fill="currentColor"
                  />
                  <path d="M18.6 3.2l.8 1.5-1.5.7-.6-1.4 1.3-.8Z" fill="currentColor" />
                  <path d="M7.8 5.2l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9.9-2.2Z" fill="currentColor" />
                </svg>
                <Sparkles v-else class="h-3.5 w-3.5" />
              </span>

              <div class="min-w-0 flex-1">
                <div
                  class="truncate text-[11px] font-bold leading-tight"
                  :class="selectedModelId === m.id ? 'text-indigo-700 dark:text-white' : 'text-slate-900 dark:text-slate-100'"
                >
                  {{ m.display_name }}
                </div>
                <div class="mt-0.5 flex items-center gap-1">
                  <span
                    v-if="m.media_type === 'image' && m.capabilities?.resolutions?.length"
                    class="rounded px-1 py-[1px] font-mono text-[9px] font-semibold leading-none"
                    :class="
                      selectedModelId === m.id
                        ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-400/35 dark:text-white'
                        : 'bg-slate-200/70 text-slate-600 dark:bg-white/[0.1] dark:text-slate-300'
                    "
                  >
                    {{ m.capabilities.resolutions[m.capabilities.resolutions.length - 1] }}
                  </span>
                  <span
                    class="rounded px-1 py-[1px] font-mono text-[9px] font-semibold leading-none"
                    :class="
                      (m.pricing?.minCredits ?? 1) === 0
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                    "
                  >
                    {{ formatModelCardCost(m) }}
                  </span>
                </div>
              </div>

              <span
                v-if="selectedModelId === m.id"
                class="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white shadow-2xs"
              >
                <Check class="h-2.5 w-2.5 stroke-[3]" />
              </span>
              <span
                v-else-if="m.provider_type !== 'mock' && !m.provider_has_key"
                title="尚未配置 API Key"
                class="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
              />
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
            <button
              v-if="props.isAdmin"
              type="button"
              @click="emit('openSettings')"
              class="shrink-0 font-semibold underline"
            >
              去配置
            </button>
          </div>
        </div>

        <!-- CARD 4: Unified Studio Spec Capsule (Aspect Ratio + Resolution + Count + Advanced) -->
        <div class="space-y-3.5 rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs dark:border-white/[0.08] dark:bg-[#121726]">
          <!-- Aspect Ratio -->
          <div class="space-y-1.5">
            <label class="text-xs font-extrabold text-slate-900 dark:text-slate-100">画幅比例</label>
            <div class="grid grid-cols-3 gap-1.5">
              <button
                v-for="r in aspectRatios"
                :key="r.value"
                type="button"
                @click="aspectRatio = r.value"
                class="flex items-center justify-center gap-1.5 rounded-xl border py-1.5 text-xs font-bold transition"
                :class="
                  aspectRatio === r.value
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#171f32] dark:text-slate-200'
                "
              >
                <span
                  class="inline-block rounded-[3px] border"
                  :class="[
                    r.boxClass,
                    aspectRatio === r.value
                      ? 'border-indigo-500 bg-indigo-200/70 dark:border-indigo-200 dark:bg-indigo-400/35'
                      : 'border-slate-500 dark:border-slate-400'
                  ]"
                />
                <span>{{ r.label }}</span>
              </button>
            </div>
          </div>

          <!-- Resolution & Batch Count in Compact Side-by-Side / Stacked Layout -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-extrabold text-slate-900 dark:text-slate-100">清晰度</label>
              <span class="text-[10px] text-slate-400">默认优先输出高清 {{ outputFormat.toUpperCase() }}</span>
            </div>
            <div
              class="grid gap-1.5"
              :class="availableResolutions.length >= 4 ? 'grid-cols-4' : availableResolutions.length === 3 ? 'grid-cols-3' : availableResolutions.length === 2 ? 'grid-cols-2' : 'grid-cols-1'"
            >
              <button
                v-for="res in availableResolutions"
                :key="res"
                type="button"
                @click="resolution = res"
                class="rounded-xl border py-1.5 text-xs font-bold transition"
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
            <label class="text-xs font-extrabold text-slate-900 dark:text-slate-100">单次生成张数</label>
            <div class="grid grid-cols-3 gap-1.5">
              <button
                v-for="num in batchCounts"
                :key="num"
                type="button"
                @click="count = num"
                class="rounded-xl border py-1.5 text-xs font-bold transition"
                :class="
                  count === num
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#171f32] dark:text-slate-200'
                "
              >
                {{ num }} 张
              </button>
            </div>
          </div>

          <!-- Advanced Collapsible -->
          <div class="rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-white/[0.07] dark:bg-[#0d121f]">
            <button
              type="button"
              @click="showAdvanced = !showAdvanced"
              class="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
            >
              <span class="flex items-center gap-1.5">
                <SlidersHorizontal class="h-3.5 w-3.5 text-slate-400" />
                <span>高级参数（反向词 / 种子）</span>
              </span>
              <ChevronUp v-if="showAdvanced" class="h-3.5 w-3.5 text-slate-400" />
              <ChevronDown v-else class="h-3.5 w-3.5 text-slate-400" />
            </button>

            <div v-if="showAdvanced" class="space-y-2.5 border-t border-slate-200/80 p-3 dark:border-white/[0.06]">
              <div class="space-y-1">
                <label class="text-[11px] text-slate-500 dark:text-slate-400">反向提示词 (Negative Prompt)</label>
                <textarea
                  v-model="negativePrompt"
                  rows="2"
                  placeholder="不想出现的元素，例如：模糊、畸形、水印..."
                  class="w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-400 dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200"
                />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-slate-500 dark:text-slate-400">随机种子 (Seed，留空则随机)</label>
                <input
                  v-model="seed"
                  type="text"
                  placeholder="例如：42"
                  class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-400 dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200"
                />
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- Floating Capsule Launch Footer -->
    <div v-if="!isVideoMode" class="border-t border-slate-200/80 bg-white/95 p-3.5 backdrop-blur dark:border-white/[0.07] dark:bg-[#0e1320]/95">
      <div class="mb-2 flex items-center justify-between text-[11px]">
        <div class="flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
          <Coins class="h-3.5 w-3.5 text-amber-500" />
          <template v-if="props.isAdmin">
            <span>
              参考 <strong class="font-mono text-slate-800 dark:text-white">{{ estimatedUnitCredits * count }}</strong> 积分 · 管理员免扣
            </span>
          </template>
          <template v-else>
            <span>
              消耗 <strong class="font-mono text-amber-700 dark:text-amber-300">{{ estimatedTotalCredits }}</strong> 积分
            </span>
          </template>
        </div>

        <button
          type="button"
          @click="emit('openUserCenter')"
          class="font-mono text-[11px] font-bold transition hover:underline"
          :class="
            hasEnoughCredits
              ? 'text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-amber-300'
              : 'text-rose-600 dark:text-rose-400'
          "
        >
          余额 {{ (props.userCredits ?? 0).toLocaleString() }}
        </button>
      </div>

      <div
        v-if="!hasEnoughCredits"
        class="mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
      >
        <span>积分不足（需 {{ estimatedTotalCredits }} 积分）</span>
        <button type="button" @click="emit('openUserCenter')" class="font-semibold underline">
          前往个人中心
        </button>
      </div>

      <button
        type="button"
        :disabled="props.submitting || !hasEnoughCredits"
        @click="handleSubmit"
        class="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 px-5 py-3 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55 sm:text-sm"
      >
        <Loader2 v-if="props.submitting" class="h-4 w-4 animate-spin" />
        <Sparkles v-else class="h-4 w-4" />
        <span>
          {{
            props.submitting
              ? '正在提交任务...'
              : !hasEnoughCredits
                ? '积分不足，请联系管理员充值'
                : `立即生成图片 (${count} 张${!props.isAdmin && estimatedTotalCredits > 0 ? ` · ${estimatedTotalCredits} 积分` : ''})`
          }}
        </span>
      </button>
      <p class="mt-1.5 text-center text-[10px] text-slate-400">
        <kbd class="rounded border border-slate-200 bg-slate-100 px-1 py-0.5 font-mono text-slate-600 dark:border-transparent dark:bg-white/[0.07] dark:text-slate-300">
          Ctrl + Enter
        </kbd>
        极速生图 · 失败自动退还积分
      </p>
    </div>
  </aside>
</template>
