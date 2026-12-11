<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import type { CreationMode, CreateGenerationPayload, PromptPreset, StudioModel } from '../types';

const MAX_I2I_REFS = 8;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

function isImageFile(file: File) {
  return Boolean(file.type?.startsWith('image/')) || IMAGE_EXT_RE.test(file.name || '');
}

const props = defineProps<{
  models: StudioModel[];
  presets: PromptPreset[];
  submitting: boolean;
  isAdmin?: boolean;
}>();

const emit = defineEmits<{
  (e: 'submit', payload: CreateGenerationPayload): void;
  (e: 'openSettings'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const mode = ref<Exclude<CreationMode, 'ecom' | 'material'>>('t2i');
const selectedModelId = ref<string>('');
const prompt = ref<string>('');
const negativePrompt = ref<string>('');
const aspectRatio = ref<string>('1:1');
const duration = ref<number>(5);
const count = ref<number>(1);
const seed = ref<string>('');

// Single reference image for i2v (first frame)
const referenceImageUrl = ref<string>('');
// Multi reference images for i2i (up to 8 reference images)
const i2iReferenceImages = ref<string[]>([]);

const showAdvanced = ref<boolean>(false);
const optimizing = ref<boolean>(false);
const uploading = ref<boolean>(false);
const uploadingI2i = ref<boolean>(false);
const isDragging = ref<boolean>(false);
const isDraggingI2i = ref<boolean>(false);

const fileInputRef = ref<HTMLInputElement | null>(null);
const i2iFileInputRef = ref<HTMLInputElement | null>(null);

const isVideoMode = computed(() => mode.value === 't2v' || mode.value === 'i2v');
const isI2iMode = computed(() => mode.value === 'i2i');
const isI2vMode = computed(() => mode.value === 'i2v');

const availableModels = computed(() => {
  const targetMedia = isVideoMode.value ? 'video' : 'image';
  return props.models.filter((m) => m.is_enabled && m.media_type === targetMedia);
});

const currentModel = computed(() => availableModels.value.find((m) => m.id === selectedModelId.value));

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

const modeTabs: { id: Exclude<CreationMode, 'ecom' | 'material'>; label: string; icon: any }[] = [
  { id: 't2i', label: '文生图', icon: ImageIcon },
  { id: 'i2i', label: '图生图', icon: ImagePlus },
  { id: 't2v', label: '文生视频', icon: Film },
  { id: 'i2v', label: '图生视频', icon: Wand2 }
];

const aspectRatios = [
  { value: '1:1', label: '1:1', boxClass: 'w-4 h-4' },
  { value: '16:9', label: '16:9', boxClass: 'w-5 h-3' },
  { value: '9:16', label: '9:16', boxClass: 'w-3 h-5' },
  { value: '4:3', label: '4:3', boxClass: 'w-[18px] h-[14px]' },
  { value: '3:4', label: '3:4', boxClass: 'w-[14px] h-[18px]' },
  { value: '3:2', label: '3:2', boxClass: 'w-[18px] h-3' }
];

const durations = [5, 8, 10];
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

// Single reference upload (i2v)
async function uploadFile(file: File) {
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '仅支持上传图片格式（PNG / JPG / WEBP / GIF 等）' });
    return;
  }
  uploading.value = true;
  try {
    const res = await api.uploadReferenceImage(file);
    referenceImageUrl.value = res.url;
    emit('notify', { type: 'success', message: '首帧参考图上传成功' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '参考图上传失败' });
  } finally {
    uploading.value = false;
  }
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) uploadFile(file);
  input.value = '';
}

function onDrop(e: DragEvent) {
  isDragging.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) uploadFile(file);
}

// Multi reference upload (i2i, up to 8 images)
async function uploadI2iFiles(fileList: File[]) {
  const imageFiles = fileList.filter(isImageFile);
  if (imageFiles.length === 0) {
    emit('notify', { type: 'error', message: '未检测到有效图片文件（支持 PNG / JPG / WEBP / GIF 等）' });
    return;
  }

  const remaining = MAX_I2I_REFS - i2iReferenceImages.value.length;
  if (remaining <= 0) {
    emit('notify', { type: 'info', message: `最多只能上传 ${MAX_I2I_REFS} 张参考垫图` });
    return;
  }

  let toUpload = imageFiles;
  if (imageFiles.length > remaining) {
    toUpload = imageFiles.slice(0, remaining);
    emit('notify', {
      type: 'info',
      message: `最多支持 ${MAX_I2I_REFS} 张参考垫图，已自动选取前 ${remaining} 张`
    });
  }

  uploadingI2i.value = true;
  try {
    const res = await api.uploadReferenceImagesBatch(toUpload);
    const urls = res.files.map((f) => f.url);
    i2iReferenceImages.value = [...i2iReferenceImages.value, ...urls].slice(0, MAX_I2I_REFS);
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
    duration: isVideoMode.value ? duration.value : undefined,
    count: isVideoMode.value ? 1 : count.value,
    seed: seed.value.trim(),
    reference_image_url: isI2iMode.value
      ? i2iReferenceImages.value[0] || ''
      : referenceImageUrl.value,
    reference_images: isI2iMode.value ? i2iReferenceImages.value : []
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
  duration?: number | null;
  seed?: string;
  reference_image_url?: string;
  reference_images?: string[];
  model_id?: string;
}) {
  if (params.mode && params.mode !== 'ecom' && params.mode !== 'material') mode.value = params.mode;
  if (params.prompt !== undefined) prompt.value = params.prompt;
  if (params.negative_prompt !== undefined) negativePrompt.value = params.negative_prompt;
  if (params.aspect_ratio) aspectRatio.value = params.aspect_ratio;
  if (params.duration) duration.value = params.duration;
  if (params.seed !== undefined) seed.value = params.seed;

  if (params.mode === 'i2i') {
    if (params.reference_images && params.reference_images.length > 0) {
      i2iReferenceImages.value = params.reference_images.slice(0, MAX_I2I_REFS);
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
}

function addAsI2iReference(url: string) {
  if (!url) return;
  mode.value = 'i2i';
  if (!i2iReferenceImages.value.includes(url)) {
    if (i2iReferenceImages.value.length >= MAX_I2I_REFS) {
      i2iReferenceImages.value = [...i2iReferenceImages.value.slice(0, MAX_I2I_REFS - 1), url];
    } else {
      i2iReferenceImages.value = [...i2iReferenceImages.value, url];
    }
  }
}

defineExpose({ loadFromParams, addAsI2iReference });
</script>

<template>
  <aside
    class="flex w-full shrink-0 flex-col border-b border-slate-200/80 bg-white transition-colors duration-200 dark:border-white/[0.07] dark:bg-[#0e121b] lg:h-[calc(100vh-4rem)] lg:w-[390px] lg:border-b-0 lg:border-r"
  >
    <div class="flex-1 space-y-5 overflow-y-auto p-4 lg:p-5">
      <!-- Mode Switcher (4 classic studio modes) -->
      <div class="grid grid-cols-4 gap-1 rounded-xl border border-slate-200/90 bg-slate-100/80 p-1 dark:border-white/[0.07] dark:bg-[#090b10]">
        <button
          v-for="tab in modeTabs"
          :key="tab.id"
          type="button"
          @click="mode = tab.id"
          class="flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition-all"
          :class="
            mode === tab.id
              ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200/90 dark:bg-gradient-to-b dark:from-indigo-500/25 dark:to-indigo-500/10 dark:text-indigo-200 dark:shadow-none dark:ring-indigo-400/35'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.03] dark:hover:text-slate-200'
          "
        >
          <component :is="tab.icon" class="h-3.5 w-3.5" />
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <!-- Model Selector -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <label class="text-xs font-medium text-slate-700 dark:text-slate-300">生成模型</label>
          <button
            v-if="props.isAdmin"
            type="button"
            @click="emit('openSettings')"
            class="text-[11px] font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            + 管理中转站模型
          </button>
        </div>

        <select
          v-model="selectedModelId"
          class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
        >
          <option v-for="m in availableModels" :key="m.id" :value="m.id" class="bg-white text-slate-900 dark:bg-[#141926] dark:text-slate-100">
            {{ m.display_name }} · [{{ m.provider_name }}]
          </option>
        </select>

        <div
          v-if="currentModel"
          class="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-slate-400"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[10px] font-medium text-indigo-600 dark:text-indigo-300/90">{{ currentModel.model_key }}</span>
            <span class="rounded bg-slate-200/75 px-1.5 py-0.5 text-[10px] text-slate-700 dark:bg-white/[0.06] dark:text-slate-300">
              {{ currentModel.adapter_type }}
            </span>
          </div>
          <p v-if="currentModel.description" class="mt-1 text-slate-500 dark:text-slate-400">
            {{ currentModel.description }}
          </p>
          <div
            v-if="currentModel.provider_type !== 'mock' && !currentModel.provider_has_key"
            class="mt-2 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          >
            <div class="flex items-center gap-1.5">
              <AlertTriangle class="h-3.5 w-3.5 shrink-0" />
              <span>{{ props.isAdmin ? '该中转站尚未配置 API Key' : '当前模型暂未完成服务端配置，请联系管理员' }}</span>
            </div>
            <button
              v-if="props.isAdmin"
              type="button"
              @click="emit('openSettings')"
              class="shrink-0 font-medium underline hover:text-amber-950 dark:hover:text-white"
            >
              去配置
            </button>
          </div>
        </div>
      </div>

      <!-- Prompt Input -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <label class="text-xs font-medium text-slate-700 dark:text-slate-300">
            {{ isVideoMode ? '视频镜头与画面描述' : '画面描述提示词 (Prompt)' }}
          </label>
          <button
            type="button"
            :disabled="optimizing"
            @click="handleOptimizePrompt"
            class="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-600 transition hover:bg-indigo-100/80 disabled:opacity-50 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
          >
            <Loader2 v-if="optimizing" class="h-3 w-3 animate-spin" />
            <Sparkles v-else class="h-3 w-3" />
            <span>AI 润色</span>
          </button>
        </div>

        <textarea
          v-model="prompt"
          rows="5"
          @keydown="onKeydown"
          :placeholder="
            isVideoMode
              ? '描述画面主体、动作变化、镜头运动和光影氛围，例如：清晨薄雾森林中，一只机械白鹿缓缓抬头，镜头缓慢推进，电影质感...'
              : '描述你想生成的画面主体、风格、光影与构图，例如：赛博朋克雨夜东京霓虹小巷，35mm 胶片质感，体积光...'
          "
          class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
        />

        <!-- Inspiration chips -->
        <div v-if="filteredPresets.length" class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] text-slate-500">灵感：</span>
          <button
            v-for="p in filteredPresets"
            :key="p.title"
            type="button"
            @click="applyPreset(p)"
            class="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300 dark:hover:border-indigo-400/40 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
          >
            {{ p.title }}
          </button>
        </div>
      </div>

      <!-- MULTI Reference Image Uploader for Image-to-Image (i2i, up to 8 images) -->
      <div v-if="isI2iMode" class="space-y-2">
        <div class="flex items-center justify-between">
          <label class="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <span>参考垫图 (支持多张)</span>
            <span
              class="rounded-full px-2 py-0.5 font-mono text-[10px] font-medium"
              :class="
                i2iReferenceImages.length >= MAX_I2I_REFS
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300'
              "
            >
              {{ i2iReferenceImages.length }} / {{ MAX_I2I_REFS }}
            </span>
          </label>
          <button
            v-if="i2iReferenceImages.length > 0"
            type="button"
            @click="i2iReferenceImages = []"
            class="text-[11px] text-rose-500 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300"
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

        <!-- Multi-thumbnail grid when images uploaded -->
        <div
          v-if="i2iReferenceImages.length > 0"
          @dragover.prevent="isDraggingI2i = true"
          @dragleave.prevent="isDraggingI2i = false"
          @drop.prevent="onI2iDrop"
          class="grid grid-cols-4 gap-2 rounded-xl border p-2 transition"
          :class="
            isDraggingI2i
              ? 'border-indigo-400 bg-indigo-50/50 dark:bg-indigo-500/10'
              : 'border-slate-200 bg-slate-50/70 dark:border-white/[0.08] dark:bg-[#141926]/60'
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
              title="移除该垫图"
              @click="removeI2iRef(idx)"
              class="absolute right-1 top-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-black/70 text-white opacity-90 transition hover:bg-rose-500 group-hover:opacity-100"
            >
              <X class="h-3 w-3" />
            </button>
          </div>

          <button
            v-if="i2iReferenceImages.length < MAX_I2I_REFS"
            type="button"
            :disabled="uploadingI2i"
            @click="i2iFileInputRef?.click()"
            class="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white text-[10px] text-slate-500 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-white/[0.15] dark:bg-white/[0.03] dark:text-slate-400 dark:hover:border-indigo-400/60 dark:hover:text-indigo-300"
          >
            <Loader2 v-if="uploadingI2i" class="h-4 w-4 animate-spin text-indigo-500" />
            <Plus v-else class="h-4 w-4" />
            <span>添加</span>
          </button>
        </div>

        <!-- Empty dropzone -->
        <button
          v-else
          type="button"
          @click="i2iFileInputRef?.click()"
          @dragover.prevent="isDraggingI2i = true"
          @dragleave.prevent="isDraggingI2i = false"
          @drop.prevent="onI2iDrop"
          class="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-6 text-xs transition"
          :class="
            isDraggingI2i
              ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-200'
              : 'border-slate-300 bg-slate-50/70 text-slate-500 hover:border-indigo-400 hover:text-slate-700 dark:border-white/[0.15] dark:bg-[#141926]/60 dark:text-slate-400 dark:hover:border-indigo-400/50 dark:hover:text-slate-200'
          "
        >
          <Loader2 v-if="uploadingI2i" class="h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-400" />
          <Upload v-else class="h-5 w-5 text-slate-400" />
          <span>{{ uploadingI2i ? '正在上传参考垫图...' : '点击或拖拽多选上传参考垫图（最多 8 张）' }}</span>
          <span class="text-[10px] text-slate-400 dark:text-slate-500">支持 PNG / JPG / WEBP / GIF，单张最大 15MB</span>
        </button>
      </div>

      <!-- SINGLE Reference Image Uploader for Image-to-Video (i2v) -->
      <div v-else-if="isI2vMode || (mode === 't2v' && referenceImageUrl)" class="space-y-2">
        <div class="flex items-center justify-between">
          <label class="text-xs font-medium text-slate-700 dark:text-slate-300">
            首帧参考图 (Image-to-Video)
          </label>
          <button
            v-if="referenceImageUrl"
            type="button"
            @click="referenceImageUrl = ''"
            class="text-[11px] text-rose-500 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300"
          >
            移除图片
          </button>
        </div>

        <input ref="fileInputRef" type="file" accept="image/*" class="hidden" @change="onFileChange" />

        <div
          v-if="referenceImageUrl"
          class="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-white/[0.1] dark:bg-[#141926]"
        >
          <img :src="referenceImageUrl" alt="首帧参考图" class="h-36 w-full object-cover" />
          <div
            class="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 opacity-0 transition group-hover:opacity-100"
          >
            <button
              type="button"
              @click="fileInputRef?.click()"
              class="rounded-lg bg-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-white/30"
            >
              更换图片
            </button>
            <button
              type="button"
              @click="referenceImageUrl = ''"
              class="rounded-lg bg-rose-500/85 p-1.5 text-white hover:bg-rose-500"
            >
              <X class="h-4 w-4" />
            </button>
          </div>
        </div>

        <button
          v-else
          type="button"
          @click="fileInputRef?.click()"
          @dragover.prevent="isDragging = true"
          @dragleave.prevent="isDragging = false"
          @drop.prevent="onDrop"
          class="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-6 text-xs transition"
          :class="
            isDragging
              ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-200'
              : 'border-slate-300 bg-slate-50/70 text-slate-500 hover:border-indigo-400 hover:text-slate-700 dark:border-white/[0.15] dark:bg-[#141926]/60 dark:text-slate-400 dark:hover:border-indigo-400/50 dark:hover:text-slate-200'
          "
        >
          <Loader2 v-if="uploading" class="h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-400" />
          <Upload v-else class="h-5 w-5 text-slate-400" />
          <span>{{ uploading ? '正在上传...' : '点击或拖拽图片作为视频首帧' }}</span>
          <span class="text-[10px] text-slate-400 dark:text-slate-500">支持 PNG / JPG / WEBP，最大 15MB</span>
        </button>
      </div>

      <!-- Aspect Ratio Selector -->
      <div class="space-y-2">
        <label class="text-xs font-medium text-slate-700 dark:text-slate-300">画幅比例</label>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="r in aspectRatios"
            :key="r.value"
            type="button"
            @click="aspectRatio = r.value"
            class="flex items-center justify-center gap-2 rounded-xl border py-2 text-xs font-medium transition"
            :class="
              aspectRatio === r.value
                ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-400/60 dark:bg-indigo-500/15 dark:text-indigo-200'
                : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-400 dark:hover:border-white/[0.16] dark:hover:text-slate-200'
            "
          >
            <span
              class="inline-block rounded-[3px] border"
              :class="[
                r.boxClass,
                aspectRatio === r.value
                  ? 'border-indigo-500 bg-indigo-200/70 dark:border-indigo-300 dark:bg-indigo-400/20'
                  : 'border-slate-400 dark:border-slate-500'
              ]"
            />
            <span>{{ r.label }}</span>
          </button>
        </div>
      </div>

      <!-- Video Duration OR Batch Image Count -->
      <div v-if="isVideoMode" class="space-y-2">
        <label class="text-xs font-medium text-slate-700 dark:text-slate-300">视频时长</label>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="sec in durations"
            :key="sec"
            type="button"
            @click="duration = sec"
            class="rounded-xl border py-2 text-xs font-medium transition"
            :class="
              duration === sec
                ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-400/60 dark:bg-indigo-500/15 dark:text-indigo-200'
                : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-400 dark:hover:border-white/[0.16] dark:hover:text-slate-200'
            "
          >
            {{ sec }} 秒
          </button>
        </div>
      </div>

      <div v-else class="space-y-2">
        <label class="text-xs font-medium text-slate-700 dark:text-slate-300">单次生成数量</label>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="num in batchCounts"
            :key="num"
            type="button"
            @click="count = num"
            class="rounded-xl border py-2 text-xs font-medium transition"
            :class="
              count === num
                ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-400/60 dark:bg-indigo-500/15 dark:text-indigo-200'
                : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-400 dark:hover:border-white/[0.16] dark:hover:text-slate-200'
            "
          >
            {{ num }} 张
          </button>
        </div>
      </div>

      <!-- Advanced Collapsible -->
      <div class="rounded-xl border border-slate-200/80 bg-slate-50/60 dark:border-white/[0.07] dark:bg-white/[0.02]">
        <button
          type="button"
          @click="showAdvanced = !showAdvanced"
          class="flex w-full items-center justify-between px-3 py-2.5 text-xs font-medium text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
        >
          <span class="flex items-center gap-1.5">
            <SlidersHorizontal class="h-3.5 w-3.5 text-slate-400" />
            <span>高级参数（反向词 / 种子）</span>
          </span>
          <ChevronUp v-if="showAdvanced" class="h-4 w-4 text-slate-400" />
          <ChevronDown v-else class="h-4 w-4 text-slate-400" />
        </button>

        <div v-if="showAdvanced" class="space-y-3 border-t border-slate-200/80 p-3 dark:border-white/[0.06]">
          <div class="space-y-1.5">
            <label class="text-[11px] text-slate-500 dark:text-slate-400">反向提示词 (Negative Prompt)</label>
            <textarea
              v-model="negativePrompt"
              rows="2"
              placeholder="不想出现的元素，例如：模糊、畸形手指、水印、文字..."
              class="w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-400 dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200 dark:placeholder-slate-500 dark:focus:border-indigo-500/50 dark:focus:bg-[#171d2d]"
            />
          </div>
          <div class="space-y-1.5">
            <label class="text-[11px] text-slate-500 dark:text-slate-400">随机种子 (Seed，留空则随机)</label>
            <input
              v-model="seed"
              type="text"
              placeholder="例如：42"
              class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-400 dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200 dark:placeholder-slate-500 dark:focus:border-indigo-500/50 dark:focus:bg-[#171d2d]"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Sticky Bottom Generate CTA -->
    <div class="border-t border-slate-200/80 bg-white/95 p-4 backdrop-blur dark:border-white/[0.07] dark:bg-[#0e121b]/95">
      <button
        type="button"
        :disabled="props.submitting"
        @click="handleSubmit"
        class="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 dark:shadow-indigo-500/25"
      >
        <Loader2 v-if="props.submitting" class="h-4 w-4 animate-spin" />
        <Sparkles v-else class="h-4 w-4" />
        <span>
          {{
            props.submitting
              ? '正在提交任务...'
              : isVideoMode
                ? '立即生成视频'
                : `立即生成图片 (${count} 张)`
          }}
        </span>
      </button>
      <p class="mt-2 text-center text-[10px] text-slate-500">
        快捷键
        <kbd class="rounded border border-slate-200 bg-slate-100 px-1 py-0.5 font-mono text-slate-600 dark:border-transparent dark:bg-white/[0.07] dark:text-slate-300">
          Ctrl + Enter
        </kbd>
        快速发起生成
      </p>
    </div>
  </aside>
</template>
