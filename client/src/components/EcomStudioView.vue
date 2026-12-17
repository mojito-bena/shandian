<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Coins,
  Download,
  Edit3,
  Eye,
  History,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Loader2,
  Palette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import { getModelUnitCredits } from '../utils/avatar';
import type { CreateGenerationPayload, EcomStyle, GenerationItem, StudioModel } from '../types';

const MAX_REFS = 8;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

const FALLBACK_STYLES: EcomStyle[] = [
  {
    id: 'style-amazon-default',
    name: '亚马逊通用主图',
    badge: '默认',
    prompt:
      '主图是我自己的产品，请你按照参考图片，给我生成一张结构相似，风格相似，但是排版不同、配色不同的主图，相似度不能超过50%，文案与竞品图类似，但是不能一摸一样，要符合亚马逊电商文案的风格的图片。',
    is_default: true,
    sort_order: 1
  },
  {
    id: 'style-minimal-tech',
    name: '欧美极简科技风',
    badge: '科技极简',
    prompt:
      '主图是我自己的产品，请参考竞品图的结构与卖点表达，重新设计为欧美极简科技风格，采用高级冷灰与哑光纯白配色，留白干净克制，重新排版英文卖点标题与图标，相似度不超过50%，文案与竞品类似但不重复，符合亚马逊高端品牌风格。',
    is_default: false,
    sort_order: 2
  },
  {
    id: 'style-warm-home',
    name: '温馨家居生活场景',
    badge: '生活场景',
    prompt:
      '主图是我自己的产品，请参考竞品图构图，将我的产品自然融入柔和自然光的欧美温馨家居生活场景中，更换全新暖色系配色与信息排版，突出日常使用氛围，英文文案符合亚马逊家居类目表达且不与竞品雷同，相似度不超过50%。',
    is_default: false,
    sort_order: 3
  },
  {
    id: 'style-infographic',
    name: '高转化卖点信息图',
    badge: '卖点转化',
    prompt:
      '主图是我自己的产品，请参照参考图的信息层级重新制作高转化亚马逊卖点信息图，使用全新现代撞色方案与模块排版，清晰呈现产品核心卖点与参数标注，英文文案地道精炼且与竞品不同，整体相似度不超过50%。',
    is_default: false,
    sort_order: 4
  },
  {
    id: 'style-luxury-studio',
    name: '高级轻奢质感棚拍',
    badge: '轻奢质感',
    prompt:
      '主图是我自己的产品，请参考竞品图的主体视角，打造高级轻奢商业棚拍质感，搭配精致光影反射、石材或金属质感点缀与优雅英文排版，采用全新配色和布局设计，相似度不超过50%，符合亚马逊高端精品定位。',
    is_default: false,
    sort_order: 5
  }
];

function isImageFile(file: File) {
  return Boolean(file.type?.startsWith('image/')) || IMAGE_EXT_RE.test(file.name || '');
}

export interface EcomRefSlot {
  uid: string;
  url: string;
  prompt: string;
  isPromptModified: boolean;
  aspectRatio: string;
  isCustomRatio: boolean;
  modelId: string;
  isCustomModel: boolean;
  resolution: string;
  isCustomResolution: boolean;
  outputFormat: string;
  isCustomFormat: boolean;
  optimizing: boolean;
  submitting: boolean;
  lastJobId: string;
  jobHistoryIds: string[];
  activeHistoryIndex: number;
}

const props = defineProps<{
  models: StudioModel[];
  generations: GenerationItem[];
  styles: EcomStyle[];
  isAdmin?: boolean;
  userCredits?: number;
}>();

const emit = defineEmits<{
  (e: 'createJob', payload: CreateGenerationPayload, onCreated?: (item: GenerationItem) => void): void;
  (e: 'openSettings'): void;
  (e: 'preview', item: GenerationItem): void;
  (e: 'retry', item: GenerationItem): void;
  (e: 'refreshStyles'): void;
  (e: 'update:styles', styles: EcomStyle[]): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const selectedModelId = ref<string>('');
const selectedStyleId = ref<string>('');
const globalAspectRatio = ref<string>('1:1');
const resolution = ref<string>('1K');
const outputFormat = ref<string>('png');
const mainImageUrl = ref<string>('');
const slots = ref<EcomRefSlot[]>([]);

const uploadingMain = ref<boolean>(false);
const uploadingBatch = ref<boolean>(false);
const replacingSlotUid = ref<string | null>(null);
const submittingAll = ref<boolean>(false);

const isDraggingMain = ref<boolean>(false);
const isDraggingBatch = ref<boolean>(false);
const focusedSlotUid = ref<string | null>(null);

const mainFileInputRef = ref<HTMLInputElement | null>(null);
const batchFileInputRef = ref<HTMLInputElement | null>(null);
const replaceSlotInputRef = ref<HTMLInputElement | null>(null);

// Style Editor Modal State
const styleModalOpen = ref<boolean>(false);
const editingStyleId = ref<string | null>(null);
const savingStyle = ref<boolean>(false);
const deletingStyle = ref<boolean>(false);
const styleForm = reactive({
  name: '',
  badge: '',
  prompt: ''
});

const aspectRatios = [
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '3:2', label: '3:2' }
];

const effectiveStyles = computed(() =>
  props.styles.length > 0 ? props.styles : FALLBACK_STYLES
);

const activeStyle = computed(
  () =>
    effectiveStyles.value.find((s) => s.id === selectedStyleId.value) ||
    effectiveStyles.value[0]
);

const activeStylePrompt = computed(() => activeStyle.value?.prompt || FALLBACK_STYLES[0].prompt);

const imageModels = computed(() =>
  props.models.filter((m) => m.is_enabled && m.media_type === 'image')
);

const currentModel = computed(() =>
  imageModels.value.find((m) => m.id === selectedModelId.value)
);

const availableResolutions = computed(() => {
  const list = currentModel.value?.capabilities?.resolutions;
  return list && list.length > 0 ? list : ['1K'];
});

const availableFormats = computed(() => {
  const list = (currentModel.value?.capabilities?.formats || []).filter((f) => f !== 'auto');
  return list.length > 0 ? list : ['png'];
});

watch(
  currentModel,
  (model) => {
    const cap = model?.capabilities;
    if (!cap) return;
    if (cap.resolutions?.length && !cap.resolutions.includes(resolution.value)) {
      resolution.value = cap.defaultResolution || cap.resolutions[0] || '1K';
    }
    const cleanFormats = (cap.formats || []).filter((f) => f !== 'auto');
    if (cleanFormats.length && !cleanFormats.includes(outputFormat.value)) {
      const preferred = cap.defaultFormat && cap.defaultFormat !== 'auto' ? cap.defaultFormat : cleanFormats[0];
      outputFormat.value = preferred || 'png';
    }
  },
  { immediate: true }
);

const canGenerateAll = computed(
  () => Boolean(mainImageUrl.value) && slots.value.length > 0 && Boolean(selectedModelId.value)
);

// Keep selectedStyleId valid whenever style list loads or updates
watch(
  effectiveStyles,
  (list) => {
    if (!list.some((s) => s.id === selectedStyleId.value)) {
      selectedStyleId.value = list[0]?.id || '';
    }
  },
  { immediate: true }
);

// Auto-pick first enabled image model
watch(
  imageModels,
  (list) => {
    if (!list.some((m) => m.id === selectedModelId.value)) {
      selectedModelId.value = list[0]?.id || '';
    }
  },
  { immediate: true }
);

// When global default aspect ratio changes, update all non-customized slots automatically
watch(globalAspectRatio, (nextRatio) => {
  for (const slot of slots.value) {
    if (!slot.isCustomRatio) {
      slot.aspectRatio = nextRatio;
    }
  }
});

// Sync global model / resolution / format to slots that haven't been customized individually
watch(selectedModelId, (nextModelId) => {
  for (const slot of slots.value) {
    if (!slot.isCustomModel) {
      slot.modelId = nextModelId;
      syncSlotParamsWithModel(slot);
    }
  }
});

watch(resolution, (nextRes) => {
  for (const slot of slots.value) {
    if (!slot.isCustomResolution && getSlotResolutions(slot).includes(nextRes)) {
      slot.resolution = nextRes;
    }
  }
});

watch(outputFormat, (nextFmt) => {
  for (const slot of slots.value) {
    if (!slot.isCustomFormat && getSlotFormats(slot).includes(nextFmt)) {
      slot.outputFormat = nextFmt;
    }
  }
});

function getSlotModel(slot: EcomRefSlot): StudioModel | undefined {
  return imageModels.value.find((m) => m.id === (slot.modelId || selectedModelId.value)) || currentModel.value;
}

const globalUnitCredits = computed(() => getModelUnitCredits(currentModel.value, resolution.value));

function getSlotCredits(slot: EcomRefSlot): number {
  return getModelUnitCredits(getSlotModel(slot), slot.resolution || resolution.value);
}

const totalBatchCredits = computed(() =>
  slots.value.reduce((sum, slot) => sum + getSlotCredits(slot), 0)
);

function getSlotResolutions(slot: EcomRefSlot): string[] {
  const list = getSlotModel(slot)?.capabilities?.resolutions;
  return list && list.length > 0 ? list : ['1K'];
}

function getSlotFormats(slot: EcomRefSlot): string[] {
  const list = (getSlotModel(slot)?.capabilities?.formats || []).filter((f) => f !== 'auto');
  return list.length > 0 ? list : ['png'];
}

function getSlotFormatLabel(slot: EcomRefSlot, fmt: string): string {
  return getSlotModel(slot)?.capabilities?.formatLabels?.[fmt] || fmt.toUpperCase();
}

function syncSlotParamsWithModel(slot: EcomRefSlot) {
  const model = getSlotModel(slot);
  const cap = model?.capabilities;
  const resolutions = getSlotResolutions(slot);
  if (!resolutions.includes(slot.resolution)) {
    slot.resolution =
      cap?.defaultResolution && resolutions.includes(cap.defaultResolution)
        ? cap.defaultResolution
        : resolutions[0] || '1K';
  }
  const formats = getSlotFormats(slot);
  if (!formats.includes(slot.outputFormat)) {
    slot.outputFormat =
      cap?.defaultFormat && cap.defaultFormat !== 'auto' && formats.includes(cap.defaultFormat)
        ? cap.defaultFormat
        : formats[0] || 'png';
  }
}

function onSlotModelChange(slot: EcomRefSlot, nextModelId: string) {
  slot.modelId = nextModelId;
  slot.isCustomModel = nextModelId !== selectedModelId.value;
  syncSlotParamsWithModel(slot);
}

function setSlotResolution(slot: EcomRefSlot, nextRes: string) {
  slot.resolution = nextRes;
  slot.isCustomResolution = nextRes !== resolution.value;
}

function setSlotFormat(slot: EcomRefSlot, nextFmt: string) {
  slot.outputFormat = nextFmt;
  slot.isCustomFormat = nextFmt !== outputFormat.value;
}

function resetSlotConfig(slot: EcomRefSlot) {
  slot.modelId = selectedModelId.value;
  slot.isCustomModel = false;
  slot.resolution = resolution.value;
  slot.isCustomResolution = false;
  slot.outputFormat = outputFormat.value;
  slot.isCustomFormat = false;
  syncSlotParamsWithModel(slot);
}

function isSlotConfigCustomized(slot: EcomRefSlot) {
  return slot.isCustomModel || slot.isCustomResolution || slot.isCustomFormat;
}

function selectStyle(style: EcomStyle) {
  selectedStyleId.value = style.id;
  for (const slot of slots.value) {
    if (!slot.isPromptModified) {
      slot.prompt = style.prompt;
    }
  }
}

function applyActiveStyleToAllSlots() {
  if (!activeStyle.value) return;
  for (const slot of slots.value) {
    slot.prompt = activeStyle.value.prompt;
    slot.isPromptModified = false;
  }
  emit('notify', {
    type: 'info',
    message: `已将「${activeStyle.value.name}」关键词同步到全部参考图`
  });
}

function openCreateStyleModal() {
  editingStyleId.value = null;
  styleForm.name = '';
  styleForm.badge = '';
  styleForm.prompt = activeStylePrompt.value;
  styleModalOpen.value = true;
}

function openEditStyleModal(style: EcomStyle) {
  editingStyleId.value = style.id;
  styleForm.name = style.name;
  styleForm.badge = style.badge || '';
  styleForm.prompt = style.prompt;
  styleModalOpen.value = true;
}

async function saveStyle() {
  if (!styleForm.name.trim() || !styleForm.prompt.trim()) {
    emit('notify', { type: 'error', message: '请填写风格名称与预设关键词' });
    return;
  }

  savingStyle.value = true;
  try {
    if (editingStyleId.value) {
      try {
        const res = await api.updateStyle(editingStyleId.value, {
          name: styleForm.name.trim(),
          badge: styleForm.badge.trim(),
          prompt: styleForm.prompt.trim()
        });
        emit('refreshStyles');
        // Refresh unmodified slots if this is the active style
        if (selectedStyleId.value === res.style.id) {
          for (const slot of slots.value) {
            if (!slot.isPromptModified) slot.prompt = res.style.prompt;
          }
        }
      } catch {
        // Local fallback if backend server hasn't restarted yet
        const updated = effectiveStyles.value.map((s) =>
          s.id === editingStyleId.value
            ? {
                ...s,
                name: styleForm.name.trim(),
                badge: styleForm.badge.trim(),
                prompt: styleForm.prompt.trim()
              }
            : s
        );
        emit('update:styles', updated);
        if (selectedStyleId.value === editingStyleId.value) {
          for (const slot of slots.value) {
            if (!slot.isPromptModified) slot.prompt = styleForm.prompt.trim();
          }
        }
      }
      emit('notify', { type: 'success', message: `已更新风格「${styleForm.name.trim()}」` });
    } else {
      let createdId = `style-local-${Date.now()}`;
      try {
        const res = await api.createStyle({
          name: styleForm.name.trim(),
          badge: styleForm.badge.trim(),
          prompt: styleForm.prompt.trim()
        });
        createdId = res.style.id;
        emit('refreshStyles');
      } catch {
        const nextStyle: EcomStyle = {
          id: createdId,
          name: styleForm.name.trim(),
          badge: styleForm.badge.trim(),
          prompt: styleForm.prompt.trim(),
          is_default: false,
          sort_order: effectiveStyles.value.length + 1
        };
        emit('update:styles', [...effectiveStyles.value, nextStyle]);
      }
      selectedStyleId.value = createdId;
      for (const slot of slots.value) {
        if (!slot.isPromptModified) slot.prompt = styleForm.prompt.trim();
      }
      emit('notify', { type: 'success', message: `已新增并切换至风格「${styleForm.name.trim()}」` });
    }
    styleModalOpen.value = false;
  } finally {
    savingStyle.value = false;
  }
}

async function deleteEditingStyle() {
  if (!editingStyleId.value) return;
  if (effectiveStyles.value.length <= 1) {
    emit('notify', { type: 'error', message: '至少需要保留 1 个产品风格预设' });
    return;
  }
  if (!confirm(`确定删除风格「${styleForm.name}」吗？`)) return;

  deletingStyle.value = true;
  try {
    try {
      await api.deleteStyle(editingStyleId.value);
      emit('refreshStyles');
    } catch {
      emit(
        'update:styles',
        effectiveStyles.value.filter((s) => s.id !== editingStyleId.value)
      );
    }
    if (selectedStyleId.value === editingStyleId.value) {
      const remaining = effectiveStyles.value.filter((s) => s.id !== editingStyleId.value);
      selectedStyleId.value = remaining[0]?.id || '';
    }
    styleModalOpen.value = false;
    emit('notify', { type: 'success', message: '已删除风格预设' });
  } finally {
    deletingStyle.value = false;
  }
}

function mediaSrc(item: GenerationItem | undefined) {
  if (!item?.output_url) return '';
  const sep = item.output_url.includes('?') ? '&' : '?';
  return `${item.output_url}${sep}v=${encodeURIComponent(item.updated_at || item.id)}`;
}

// Returns up to 3 recent generations for this independent slot window: [latest, prev1, prev2]
function getSlotHistoryJobs(slot: EcomRefSlot): GenerationItem[] {
  const ids = slot.jobHistoryIds?.length
    ? slot.jobHistoryIds
    : slot.lastJobId
      ? [slot.lastJobId]
      : [];
  const items: GenerationItem[] = [];
  for (const id of ids) {
    const found = props.generations.find((g) => g.id === id);
    if (found && !items.some((x) => x.id === found.id)) {
      items.push(found);
    }
    if (items.length >= 3) break;
  }
  return items;
}

// Currently displayed job inside this slot's Stage 4 window
function getSlotJob(slot: EcomRefSlot): GenerationItem | undefined {
  const history = getSlotHistoryJobs(slot);
  if (history.length === 0) return undefined;
  const idx = Math.max(0, Math.min(slot.activeHistoryIndex || 0, history.length - 1));
  return history[idx];
}

// Most recent previously succeeded image (used as faded background while re-generating)
function getSlotPreviousSucceededJob(slot: EcomRefSlot): GenerationItem | undefined {
  const history = getSlotHistoryJobs(slot);
  return history.slice(1).find((j) => j.status === 'succeeded' && Boolean(j.output_url));
}

function selectSlotHistoryIndex(slot: EcomRefSlot, idx: number) {
  slot.activeHistoryIndex = idx;
}

function makeUid() {
  return `slot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// Upload Main Product Image
async function uploadMainFile(file: File) {
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '仅支持上传图片格式（PNG / JPG / WEBP / GIF 等）' });
    return;
  }
  uploadingMain.value = true;
  try {
    const res = await api.uploadReferenceImage(file);
    mainImageUrl.value = res.url;
    emit('notify', { type: 'success', message: '产品主图上传成功' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '产品主图上传失败' });
  } finally {
    uploadingMain.value = false;
  }
}

function onMainFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) uploadMainFile(file);
  input.value = '';
}

function onMainDrop(e: DragEvent) {
  isDraggingMain.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) uploadMainFile(file);
}

// Batch Upload Competitor Reference Images (up to 8)
async function uploadBatchFiles(fileList: File[]) {
  const imageFiles = fileList.filter(isImageFile);
  if (imageFiles.length === 0) {
    emit('notify', { type: 'error', message: '未检测到有效图片文件（支持 PNG / JPG / WEBP / GIF 等）' });
    return;
  }

  const remaining = MAX_REFS - slots.value.length;
  if (remaining <= 0) {
    emit('notify', { type: 'info', message: `最多只能上传 ${MAX_REFS} 张竞品参考图` });
    return;
  }

  let toUpload = imageFiles;
  if (imageFiles.length > remaining) {
    toUpload = imageFiles.slice(0, remaining);
    emit('notify', {
      type: 'info',
      message: `最多支持 ${MAX_REFS} 张竞品参考图，已自动选取前 ${remaining} 张`
    });
  }

  uploadingBatch.value = true;
  try {
    const res = await api.uploadReferenceImagesBatch(toUpload);
    const basePrompt = activeStylePrompt.value;
    const newSlots: EcomRefSlot[] = res.files.map((f) => ({
      uid: makeUid(),
      url: f.url,
      prompt: basePrompt,
      isPromptModified: false,
      aspectRatio: globalAspectRatio.value,
      isCustomRatio: false,
      modelId: selectedModelId.value,
      isCustomModel: false,
      resolution: resolution.value,
      isCustomResolution: false,
      outputFormat: outputFormat.value,
      isCustomFormat: false,
      optimizing: false,
      submitting: false,
      lastJobId: '',
      jobHistoryIds: [],
      activeHistoryIndex: 0
    }));
    slots.value = [...slots.value, ...newSlots].slice(0, MAX_REFS);
    emit('notify', { type: 'success', message: `成功添加 ${newSlots.length} 张竞品参考图` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '参考图上传失败' });
  } finally {
    uploadingBatch.value = false;
  }
}

function onBatchFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  if (files.length) uploadBatchFiles(files);
  input.value = '';
}

function onBatchDrop(e: DragEvent) {
  isDraggingBatch.value = false;
  const files = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
  if (files.length) uploadBatchFiles(files);
}

// Replace a single slot's reference image
function triggerReplaceSlot(uid: string) {
  replacingSlotUid.value = uid;
  replaceSlotInputRef.value?.click();
}

async function onReplaceSlotChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  const uid = replacingSlotUid.value;
  input.value = '';
  if (!file || !uid) return;
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '仅支持上传图片格式' });
    return;
  }
  try {
    const res = await api.uploadReferenceImage(file);
    const target = slots.value.find((s) => s.uid === uid);
    if (target) {
      target.url = res.url;
      emit('notify', { type: 'success', message: '已更换参考图' });
    }
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '更换失败' });
  } finally {
    replacingSlotUid.value = null;
  }
}

function removeSlot(uid: string) {
  slots.value = slots.value.filter((s) => s.uid !== uid);
}

function clearAllSlots() {
  slots.value = [];
}

function applyGlobalRatioToAll() {
  for (const slot of slots.value) {
    slot.aspectRatio = globalAspectRatio.value;
    slot.isCustomRatio = false;
  }
  emit('notify', { type: 'info', message: `已将全部参考图比例统一为 ${globalAspectRatio.value}` });
}

function setSlotRatio(slot: EcomRefSlot, ratio: string) {
  slot.aspectRatio = ratio;
  slot.isCustomRatio = ratio !== globalAspectRatio.value;
}

function onSlotPromptInput(slot: EcomRefSlot) {
  slot.isPromptModified = slot.prompt.trim() !== activeStylePrompt.value;
}

function resetSlotPrompt(slot: EcomRefSlot) {
  slot.prompt = activeStylePrompt.value;
  slot.isPromptModified = false;
}

async function optimizeSlotPrompt(slot: EcomRefSlot) {
  if (!slot.prompt.trim()) return;
  slot.optimizing = true;
  try {
    const res = await api.optimizePrompt({
      prompt: slot.prompt,
      media_type: 'image',
      provider_id: currentModel.value?.provider_id
    });
    slot.prompt = res.optimizedPrompt;
    slot.isPromptModified = true;
    emit('notify', { type: 'success', message: '已完成该参考图的提示词 AI 润色' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '润色失败' });
  } finally {
    slot.optimizing = false;
  }
}

// Generate single reference slot
function generateSingleSlot(slot: EcomRefSlot) {
  if (!mainImageUrl.value) {
    emit('notify', { type: 'error', message: '请先在最左侧上传 1 张「产品主图」' });
    return;
  }
  const targetModelId = slot.modelId || selectedModelId.value;
  if (!targetModelId) {
    emit('notify', { type: 'error', message: '请先在设置中启用至少一个生图模型' });
    return;
  }
  if (slot.submitting) return;
  const cleanPrompt = slot.prompt.trim() || activeStylePrompt.value;
  slot.submitting = true;
  const idemKey =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `ecom-${crypto.randomUUID()}`
      : `ecom-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  emit(
    'createJob',
    {
      mode: 'ecom',
      model_id: targetModelId,
      prompt: cleanPrompt,
      aspect_ratio: slot.aspectRatio || globalAspectRatio.value,
      resolution: slot.resolution || resolution.value,
      output_format: slot.outputFormat || outputFormat.value,
      count: 1,
      main_image_url: mainImageUrl.value,
      reference_images: [slot.url],
      idempotency_key: idemKey
    },
    (created) => {
      slot.lastJobId = created.id;
      const nextHistory = [created.id, ...(slot.jobHistoryIds || []).filter((id) => id !== created.id)].slice(0, 6);
      slot.jobHistoryIds = nextHistory;
      slot.activeHistoryIndex = 0;
      slot.submitting = false;
    }
  );

  window.setTimeout(() => {
    slot.submitting = false;
  }, 4000);
}

// Generate ALL uploaded reference slots
function generateAllSlots() {
  if (!mainImageUrl.value) {
    emit('notify', { type: 'error', message: '请先在最左侧上传 1 张「产品主图」' });
    return;
  }
  if (slots.value.length === 0) {
    emit('notify', { type: 'error', message: '请先上传至少 1 张竞品参考图' });
    return;
  }
  if (!selectedModelId.value) {
    emit('notify', { type: 'error', message: '请先在设置中启用至少一个生图模型' });
    return;
  }

  submittingAll.value = true;
  for (const slot of slots.value) {
    generateSingleSlot(slot);
  }
  emit('notify', {
    type: 'success',
    message: `已为全部 ${slots.value.length} 张竞品参考图分别发起生图任务`
  });
  window.setTimeout(() => {
    submittingAll.value = false;
  }, 800);
}

function downloadOutput(item: GenerationItem) {
  if (!item.output_url) return;
  const a = document.createElement('a');
  a.href = item.output_url;
  const ext = item.output_url.split('.').pop() || 'png';
  a.download = `ecom-${item.id}.${ext}`;
  a.click();
}

function loadFromGeneration(item: GenerationItem) {
  if (item.main_image_url) mainImageUrl.value = item.main_image_url;
  if (item.model_id && imageModels.value.some((m) => m.id === item.model_id)) {
    selectedModelId.value = item.model_id;
  }
  if (item.aspect_ratio) globalAspectRatio.value = item.aspect_ratio;
  const refs = item.reference_images?.length ? item.reference_images : [];
  if (refs.length > 0) {
    slots.value = refs.slice(0, MAX_REFS).map((url) => ({
      uid: makeUid(),
      url,
      prompt: item.prompt || activeStylePrompt.value,
      isPromptModified: item.prompt !== activeStylePrompt.value,
      aspectRatio: item.aspect_ratio || globalAspectRatio.value,
      isCustomRatio: false,
      modelId: item.model_id || selectedModelId.value,
      isCustomModel: false,
      resolution: item.resolution || resolution.value,
      isCustomResolution: false,
      outputFormat:
        item.output_format && item.output_format !== 'auto' ? item.output_format : outputFormat.value,
      isCustomFormat: false,
      optimizing: false,
      submitting: false,
      lastJobId: '',
      jobHistoryIds: [],
      activeHistoryIndex: 0
    }));
  }
}

function setMainImage(url: string) {
  if (url) mainImageUrl.value = url;
}

defineExpose({ loadFromGeneration, setMainImage });
</script>

<template>
  <div class="studio-dot-canvas flex flex-1 flex-col overflow-hidden bg-slate-100/45 transition-colors duration-200 dark:bg-[#080b12]">
    <!-- Top E-commerce Action Toolbar -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/88 px-4 py-2.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0d111c]/90 lg:px-5"
    >
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2">
          <div class="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
            <ShoppingBag class="h-4 w-4" />
          </div>
          <div>
            <h2 class="text-sm font-semibold text-slate-900 dark:text-white">亚马逊电商主图工作台</h2>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              1 张产品主图 + 产品风格预设 + 最多 8 张竞品参考图 · 每行独立指令与生成结果预览
            </p>
          </div>
        </div>

        <!-- Model selector inline -->
        <div class="flex items-center gap-2">
          <select
            v-model="selectedModelId"
            class="max-w-[260px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none transition focus:border-indigo-400 dark:border-white/[0.1] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
          >
            <option v-for="m in imageModels" :key="m.id" :value="m.id" class="bg-white text-slate-900 dark:bg-[#141926] dark:text-slate-100">
              模型：{{ m.display_name }}
            </option>
          </select>

          <button
            v-if="props.isAdmin"
            type="button"
            @click="emit('openSettings')"
            class="text-[11px] font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            配置模型
          </button>
        </div>

        <!-- Global unified aspect ratio for all 8 images -->
        <div class="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 dark:border-white/[0.09] dark:bg-[#141926]">
          <span class="text-[11px] text-slate-500 dark:text-slate-400">默认统一比例:</span>
          <button
            v-for="r in aspectRatios"
            :key="r.value"
            type="button"
            @click="globalAspectRatio = r.value"
            class="rounded-lg px-2 py-0.5 text-[11px] font-medium transition"
            :class="
              globalAspectRatio === r.value
                ? 'bg-indigo-500 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-200'
            "
          >
            {{ r.label }}
          </button>
          <button
            v-if="slots.some((s) => s.isCustomRatio)"
            type="button"
            @click="applyGlobalRatioToAll"
            class="ml-1 text-[10px] text-indigo-600 underline hover:text-indigo-500 dark:text-indigo-300"
          >
            全部统一
          </button>
        </div>

        <!-- Resolution & Format selectors -->
        <div
          v-if="availableResolutions.length > 1 || availableFormats.length > 1"
          class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1 dark:border-white/[0.09] dark:bg-[#141926]"
        >
          <div class="flex items-center gap-1">
            <span class="text-[11px] text-slate-500 dark:text-slate-400">清晰度:</span>
            <button
              v-for="res in availableResolutions"
              :key="res"
              type="button"
              @click="resolution = res"
              class="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition"
              :class="
                resolution === res
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              "
            >
              {{ res }}
            </button>
          </div>
          <div v-if="availableFormats.length > 1" class="flex items-center gap-1 border-l border-slate-200 pl-2 dark:border-white/[0.09]">
            <span class="text-[11px] text-slate-500 dark:text-slate-400">格式:</span>
            <select
              v-model="outputFormat"
              class="rounded-md bg-transparent text-[11px] font-medium text-slate-700 outline-none dark:bg-[#141926] dark:text-slate-200"
            >
              <option v-for="fmt in availableFormats" :key="fmt" :value="fmt">
                {{ fmt === 'auto' ? '自动' : fmt.toUpperCase() }}
              </option>
            </select>
          </div>
        </div>
      </div>

      <!-- Generate All Primary Button + Live Credit Cost Indicator -->
      <div class="flex flex-wrap items-center gap-2.5">
        <div
          class="flex items-center gap-1.5 rounded-xl border border-amber-200/90 bg-amber-50/85 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200"
        >
          <Coins class="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
          <template v-if="slots.length > 0">
            <span>
              预计共耗
              <strong class="font-mono font-bold">{{ totalBatchCredits }}</strong> 积分
            </span>
          </template>
          <template v-else>
            <span>
              当前模型
              <strong class="font-mono font-bold">
                {{ globalUnitCredits === 0 ? '免费' : `${globalUnitCredits} 积分/张` }}
              </strong>
            </span>
          </template>
          <span v-if="props.isAdmin" class="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-semibold">
            管理员免扣
          </span>
          <span v-else-if="props.userCredits !== undefined" class="font-mono text-[10px] opacity-80">
            · 余额 {{ props.userCredits.toLocaleString() }}
          </span>
        </div>

        <button
          type="button"
          :disabled="!canGenerateAll || submittingAll"
          @click="generateAllSlots"
          class="flex items-center gap-2 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 px-5 py-2 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Loader2 v-if="submittingAll" class="h-3.5 w-3.5 animate-spin" />
          <Layers v-else class="h-3.5 w-3.5" />
          <span>
            全部生图 ({{ slots.length }} 张{{
              slots.length > 0 && totalBatchCredits > 0 ? ` · ${totalBatchCredits} 积分` : ''
            }})
          </span>
        </button>
      </div>
    </div>

    <!-- Warning if selected relay provider has no API Key -->
    <div
      v-if="currentModel && currentModel.provider_type !== 'mock' && !currentModel.provider_has_key"
      class="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <div class="flex items-center gap-2">
        <AlertTriangle class="h-4 w-4 shrink-0" />
        <span>
          {{
            props.isAdmin
              ? `当前所选模型「${currentModel.display_name}」所属中转站尚未填写 API Key，请先配置或切换为本地演示引擎体验。`
              : `当前所选模型「${currentModel.display_name}」暂未完成服务端密钥配置，请联系管理员或切换其他模型。`
          }}
        </span>
      </div>
      <button v-if="props.isAdmin" type="button" @click="emit('openSettings')" class="shrink-0 font-semibold underline">
        立即配置
      </button>
    </div>

    <!-- Main Left-to-Right Workspace -->
    <div class="flex-1 overflow-y-auto p-4 lg:p-6">
      <div class="mx-auto grid max-w-[1720px] grid-cols-1 gap-6 lg:grid-cols-12">
        <!-- COLUMN 1 (LEFT): 产品主图上传 + 产品风格选择 -->
        <div class="space-y-4 lg:col-span-3">
          <!-- Step 1: Product Main Image -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-[11px] font-bold text-white">
                  1
                </span>
                <h3 class="text-xs font-semibold text-slate-900 dark:text-white">产品主图上传</h3>
                <span class="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                  必选 · 1 张
                </span>
              </div>
              <button
                v-if="mainImageUrl"
                type="button"
                @click="mainImageUrl = ''"
                class="text-[11px] text-rose-500 hover:text-rose-600 dark:text-rose-400"
              >
                移除
              </button>
            </div>

            <input ref="mainFileInputRef" type="file" accept="image/*" class="hidden" @change="onMainFileChange" />

            <div
              v-if="mainImageUrl"
              class="group relative overflow-hidden rounded-xl border-2 border-indigo-400/50 bg-slate-50 dark:border-indigo-400/40 dark:bg-[#0b0e16]"
            >
              <img :src="mainImageUrl" alt="我的产品主图" class="aspect-square w-full object-contain" />
              <span class="absolute left-2.5 top-2.5 rounded-md bg-indigo-600/90 px-2 py-0.5 text-[10px] font-medium text-white shadow-xs">
                我的产品主图
              </span>
              <div
                class="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 opacity-0 transition group-hover:opacity-100"
              >
                <button
                  type="button"
                  @click="mainFileInputRef?.click()"
                  class="rounded-lg bg-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-white/30"
                >
                  更换主图
                </button>
                <button
                  type="button"
                  @click="mainImageUrl = ''"
                  class="rounded-lg bg-rose-500/85 p-1.5 text-white hover:bg-rose-500"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>
            </div>

            <button
              v-else
              type="button"
              @click="mainFileInputRef?.click()"
              @dragover.prevent="isDraggingMain = true"
              @dragleave.prevent="isDraggingMain = false"
              @drop.prevent="onMainDrop"
              class="flex aspect-square w-full flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed p-5 text-center transition"
              :class="
                isDraggingMain
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                  : 'border-indigo-300/80 bg-indigo-50/35 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/60 dark:border-indigo-400/30 dark:bg-indigo-500/[0.04] dark:text-slate-300 dark:hover:border-indigo-400/60'
              "
            >
              <Loader2 v-if="uploadingMain" class="h-7 w-7 animate-spin text-indigo-500" />
              <Upload v-else class="h-7 w-7 text-indigo-500 dark:text-indigo-400" />
              <div class="text-xs font-semibold">
                {{ uploadingMain ? '正在上传主图...' : '点击或拖拽上传产品主图' }}
              </div>
              <p class="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                上传您自己的产品实拍图或白底图，作为所有竞品参考图复刻的主体
              </p>
            </button>
          </div>

          <!-- Product Style Selector (replaces old default prompt template box) -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-3 flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <Palette class="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                <h4 class="text-xs font-semibold text-slate-900 dark:text-white">产品风格选择</h4>
              </div>
              <button
                type="button"
                @click="openCreateStyleModal"
                class="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-600 transition hover:bg-indigo-100/80 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
              >
                <Plus class="h-3 w-3" />
                <span>新增风格</span>
              </button>
            </div>

            <div class="space-y-2">
              <div
                v-for="style in effectiveStyles"
                :key="style.id"
                @click="selectStyle(style)"
                class="group flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-2.5 transition"
                :class="
                  activeStyle?.id === style.id
                    ? 'border-indigo-400 bg-indigo-50/70 ring-1 ring-indigo-300/60 dark:border-indigo-400/60 dark:bg-indigo-500/15 dark:ring-indigo-400/25'
                    : 'border-slate-200/90 bg-slate-50/70 hover:border-slate-300 hover:bg-white dark:border-white/[0.07] dark:bg-[#141926] dark:hover:border-white/[0.16]'
                "
              >
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition"
                      :class="
                        activeStyle?.id === style.id
                          ? 'border-indigo-500 bg-indigo-500 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      "
                    >
                      <Check v-if="activeStyle?.id === style.id" class="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    <span
                      class="truncate text-xs font-semibold"
                      :class="
                        activeStyle?.id === style.id
                          ? 'text-indigo-700 dark:text-indigo-200'
                          : 'text-slate-800 dark:text-slate-200'
                      "
                    >
                      {{ style.name }}
                    </span>
                    <span
                      v-if="style.badge"
                      class="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-medium"
                      :class="
                        activeStyle?.id === style.id
                          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/30 dark:text-indigo-200'
                          : 'bg-slate-200/80 text-slate-600 dark:bg-white/[0.08] dark:text-slate-400'
                      "
                    >
                      {{ style.badge }}
                    </span>
                  </div>
                  <p class="mt-1 line-clamp-1 pl-5.5 text-[10px] text-slate-500 dark:text-slate-400">
                    {{ style.prompt }}
                  </p>
                </div>

                <button
                  type="button"
                  title="查看并修改该风格的预设关键词"
                  @click.stop="openEditStyleModal(style)"
                  class="shrink-0 rounded-lg border border-transparent p-1.5 text-slate-400 transition hover:border-slate-200 hover:bg-white hover:text-indigo-600 dark:hover:border-white/[0.1] dark:hover:bg-white/[0.08] dark:hover:text-indigo-300"
                >
                  <Edit3 class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <p class="mt-2.5 text-[10px] text-slate-400 dark:text-slate-500">
              点击风格即可切换；点击右侧编辑图标可修改该风格的预设关键词。
            </p>

            <button
              v-if="slots.length > 0 && activeStyle"
              type="button"
              @click="applyActiveStyleToAllSlots"
              class="mt-2.5 w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08]"
            >
              将「{{ activeStyle.name }}」应用到全部参考图
            </button>
          </div>
        </div>

        <!-- COLUMNS 2, 3 & 4 (MIDDLE -> RIGHT): 竞品参考图 -> 电商生图指令 -> 常驻右侧生成图片空间 -->
        <div class="space-y-4 lg:col-span-9">
          <!-- Paired Column Header -->
          <div
            class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none"
          >
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-1.5">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-[11px] font-bold text-white">
                  2
                </span>
                <span class="text-xs font-semibold text-slate-900 dark:text-white">竞品参考图</span>
                <span
                  class="rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold"
                  :class="
                    slots.length >= MAX_REFS
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300'
                  "
                >
                  {{ slots.length }} / {{ MAX_REFS }}
                </span>
              </div>

              <span class="hidden text-slate-300 dark:text-slate-600 sm:inline">→</span>

              <div class="flex items-center gap-1.5">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-violet-500 text-[11px] font-bold text-white">
                  3
                </span>
                <span class="text-xs font-semibold text-slate-900 dark:text-white">
                  电商生图指令 & 比例
                </span>
              </div>

              <span class="hidden text-slate-300 dark:text-slate-600 sm:inline">→</span>

              <div class="flex items-center gap-1.5">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500 text-[11px] font-bold text-white">
                  4
                </span>
                <span class="text-xs font-semibold text-slate-900 dark:text-white">
                  生成图片预览区
                </span>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <input
                ref="batchFileInputRef"
                type="file"
                accept="image/*"
                multiple
                class="hidden"
                @change="onBatchFileChange"
              />
              <input
                ref="replaceSlotInputRef"
                type="file"
                accept="image/*"
                class="hidden"
                @change="onReplaceSlotChange"
              />

              <button
                v-if="slots.length > 0"
                type="button"
                @click="clearAllSlots"
                class="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-rose-600 transition hover:bg-rose-50 dark:border-white/[0.09] dark:text-rose-400 dark:hover:bg-rose-500/10"
              >
                清空参考图
              </button>

              <button
                v-if="slots.length < MAX_REFS"
                type="button"
                :disabled="uploadingBatch"
                @click="batchFileInputRef?.click()"
                class="flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100/80 disabled:opacity-60 dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
              >
                <Loader2 v-if="uploadingBatch" class="h-3.5 w-3.5 animate-spin" />
                <Plus v-else class="h-3.5 w-3.5" />
                <span>批量上传参考图</span>
              </button>
            </div>
          </div>

          <!-- Reference Image -> Prompt Dialog -> ALWAYS-RESERVED Generated Image Slot -->
          <div v-if="slots.length > 0" class="space-y-3.5">
            <div
              v-for="(slot, idx) in slots"
              :key="slot.uid"
              class="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition hover:border-indigo-300/80 dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none dark:hover:border-indigo-400/35 md:grid-cols-12"
            >
              <!-- STAGE 2: Competitor Reference Image -->
              <div class="flex flex-col gap-2 md:col-span-3">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    竞品参考图 #{{ idx + 1 }}
                  </span>
                  <button
                    type="button"
                    title="移除该参考图"
                    @click="removeSlot(slot.uid)"
                    class="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>

                <div class="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/[0.1] dark:bg-[#0b0e16]">
                  <img :src="slot.url" :alt="`竞品参考图 #${idx + 1}`" class="h-full w-full object-cover" />
                  <div class="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      @click="triggerReplaceSlot(slot.uid)"
                      class="rounded-lg bg-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-white/30"
                    >
                      更换参考图
                    </button>
                  </div>
                </div>
              </div>

              <!-- STAGE 3: Dedicated E-commerce Prompt Dialog + Custom Aspect Ratio + Single Generate -->
              <div class="flex flex-col justify-between gap-3 md:col-span-6">
                <div class="space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <label class="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <span>图 #{{ idx + 1 }} 专属生图指令</span>
                      <span
                        v-if="!slot.isPromptModified"
                        class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-white/[0.06] dark:text-slate-400"
                      >
                        {{ activeStyle?.name || '风格预设' }}
                      </span>
                      <span
                        v-else
                        class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
                      >
                        已自定义
                      </span>
                    </label>

                    <div class="flex items-center gap-1.5">
                      <button
                        v-if="slot.isPromptModified"
                        type="button"
                        @click="resetSlotPrompt(slot)"
                        class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300"
                      >
                        <RotateCcw class="h-3 w-3" />
                        <span>恢复风格词</span>
                      </button>
                      <button
                        type="button"
                        :disabled="slot.optimizing"
                        @click="optimizeSlotPrompt(slot)"
                        class="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-100/80 disabled:opacity-50 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
                      >
                        <Loader2 v-if="slot.optimizing" class="h-3 w-3 animate-spin" />
                        <Sparkles v-else class="h-3 w-3" />
                        <span>AI 润色</span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    v-model="slot.prompt"
                    rows="5"
                    @input="onSlotPromptInput(slot)"
                    @focus="focusedSlotUid = slot.uid"
                    @blur="focusedSlotUid = null"
                    placeholder="输入针对这张竞品参考图的专属修改与文案指令..."
                    class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed outline-none transition-colors focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
                    :class="
                      focusedSlotUid === slot.uid && !slot.isPromptModified
                        ? 'text-slate-400 dark:text-slate-500'
                        : 'text-slate-900 dark:text-slate-100'
                    "
                  />
                </div>

                <!-- Unified, Harmonious Parameter Rows: Model / Resolution / Format + Aspect Ratio + Single Generate CTA -->
                <div class="space-y-2 border-t border-slate-100 pt-2.5 dark:border-white/[0.06]">
                  <!-- Row 1: Model, Resolution & Format (matching exact pill aesthetic of Aspect Ratio) -->
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <!-- Model -->
                    <div class="flex items-center gap-1.5">
                      <span class="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">模型:</span>
                      <select
                        :value="slot.modelId || selectedModelId"
                        @change="onSlotModelChange(slot, ($event.target as HTMLSelectElement).value)"
                        class="max-w-[160px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-800 outline-none transition hover:bg-white focus:border-indigo-400 focus:bg-white dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200 dark:focus:border-indigo-400"
                      >
                        <option v-for="m in imageModels" :key="m.id" :value="m.id">
                          {{ m.display_name }}
                        </option>
                      </select>
                    </div>

                    <!-- Resolution -->
                    <div class="flex items-center gap-1">
                      <span class="mr-0.5 text-[11px] text-slate-500 dark:text-slate-400">清晰度:</span>
                      <button
                        v-for="res in getSlotResolutions(slot)"
                        :key="res"
                        type="button"
                        @click="setSlotResolution(slot, res)"
                        class="rounded-lg border px-1.5 py-0.5 text-[11px] font-medium transition"
                        :class="
                          slot.resolution === res
                            ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-400/60 dark:bg-indigo-500/20 dark:text-indigo-200'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-400 dark:hover:text-slate-200'
                        "
                      >
                        {{ res }}
                      </button>
                    </div>

                    <!-- Format -->
                    <div class="flex items-center gap-1">
                      <span class="mr-0.5 text-[11px] text-slate-500 dark:text-slate-400">格式:</span>
                      <template v-if="getSlotFormats(slot).length <= 3">
                        <button
                          v-for="fmt in getSlotFormats(slot)"
                          :key="fmt"
                          type="button"
                          @click="setSlotFormat(slot, fmt)"
                          class="rounded-lg border px-1.5 py-0.5 text-[11px] font-medium transition"
                          :class="
                            slot.outputFormat === fmt
                              ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-400/60 dark:bg-indigo-500/20 dark:text-indigo-200'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-400 dark:hover:text-slate-200'
                          "
                        >
                          {{ fmt.toUpperCase() }}
                        </button>
                      </template>
                      <select
                        v-else
                        :value="slot.outputFormat"
                        @change="setSlotFormat(slot, ($event.target as HTMLSelectElement).value)"
                        class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-800 outline-none transition hover:bg-white focus:border-indigo-400 focus:bg-white dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200 dark:focus:border-indigo-400"
                      >
                        <option v-for="fmt in getSlotFormats(slot)" :key="fmt" :value="fmt">
                          {{ getSlotFormatLabel(slot, fmt) }}
                        </option>
                      </select>
                    </div>

                    <!-- Reset independent settings -->
                    <button
                      v-if="isSlotConfigCustomized(slot)"
                      type="button"
                      @click="resetSlotConfig(slot)"
                      class="ml-auto flex items-center gap-1 rounded-lg border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 transition hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                      title="恢复为顶部全局模型/清晰度/格式"
                    >
                      <RotateCcw class="h-2.5 w-2.5" />
                      <span>恢复默认</span>
                    </button>
                  </div>

                  <!-- Row 2: Aspect Ratio Pills + Per-Slot Credit Cost + Single Generate CTA -->
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1">
                      <span class="mr-0.5 text-[11px] text-slate-500 dark:text-slate-400">比例:</span>
                      <button
                        v-for="r in aspectRatios"
                        :key="r.value"
                        type="button"
                        @click="setSlotRatio(slot, r.value)"
                        class="rounded-lg border px-1.5 py-0.5 text-[11px] font-medium transition"
                        :class="
                          slot.aspectRatio === r.value
                            ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-400/60 dark:bg-indigo-500/20 dark:text-indigo-200'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-400 dark:hover:text-slate-200'
                        "
                      >
                        {{ r.label }}
                      </button>
                      <span
                        v-if="slot.isCustomRatio"
                        class="ml-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                      >
                        独立
                      </span>
                    </div>

                    <div class="flex items-center gap-2">
                      <span
                        class="inline-flex items-center gap-1 rounded-lg border border-amber-200/80 bg-amber-50/85 px-2 py-1 font-mono text-[11px] font-semibold text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200"
                        :title="props.isAdmin ? '管理员免扣积分（以下为标准参考费率）' : '本次单独生图需消耗的积分'"
                      >
                        <Coins class="h-3 w-3 text-amber-600 dark:text-amber-300" />
                        <span>{{ getSlotCredits(slot) === 0 ? '免费' : `${getSlotCredits(slot)} 积分` }}</span>
                      </span>

                      <button
                        type="button"
                        :disabled="!mainImageUrl || slot.submitting"
                        @click="generateSingleSlot(slot)"
                        class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Loader2 v-if="slot.submitting" class="h-3.5 w-3.5 animate-spin" />
                        <Play v-else class="h-3.5 w-3.5 fill-current" />
                        <span>单独生图</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- STAGE 4: ALWAYS-RESERVED Generated Image Preview Column (with fade-out previous preview & last 2 history viewer) -->
              <div class="flex flex-col gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.06] md:col-span-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                <div class="flex items-center justify-between gap-1 text-xs">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="font-semibold text-slate-700 dark:text-slate-200">生成图片</span>
                    <span
                      v-if="getSlotHistoryJobs(slot).length > 1"
                      class="rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
                      :class="
                        (slot.activeHistoryIndex || 0) === 0
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-500/25 dark:text-amber-200'
                      "
                    >
                      {{ (slot.activeHistoryIndex || 0) === 0 ? '最新' : `前第 ${slot.activeHistoryIndex} 张` }}
                    </span>
                  </div>

                  <button
                    v-if="(slot.activeHistoryIndex || 0) > 0"
                    type="button"
                    @click="selectSlotHistoryIndex(slot, 0)"
                    class="text-[10px] font-medium text-indigo-600 underline hover:text-indigo-500 dark:text-indigo-300"
                  >
                    看最新
                  </button>
                  <span
                    v-else-if="getSlotJob(slot)?.status === 'succeeded'"
                    class="flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    <CheckCircle2 class="h-3 w-3" />
                    已完成
                  </span>
                  <span
                    v-else-if="getSlotJob(slot)?.status === 'running' || getSlotJob(slot)?.status === 'queued'"
                    class="font-mono text-[10px] text-cyan-600 dark:text-cyan-400"
                  >
                    {{ getSlotJob(slot)?.progress || 0 }}%
                  </span>
                  <span v-else class="text-[10px] text-slate-400 dark:text-slate-400">
                    {{ slot.aspectRatio }}
                  </span>
                </div>

                <!-- Main Preview Viewport with smooth fade-out/fade-in transition -->
                <div class="relative aspect-square overflow-hidden rounded-xl">
                  <Transition name="ecom-fade" mode="out-in">
                    <!-- 4a. Queued / Running (softly fades previous succeeded image underneath if available) -->
                    <div
                      v-if="getSlotJob(slot)?.status === 'queued' || getSlotJob(slot)?.status === 'running'"
                      :key="`loading-${getSlotJob(slot)?.id}`"
                      class="relative flex h-full w-full flex-col items-center justify-center rounded-xl border border-indigo-200/80 p-3 text-center dark:border-indigo-400/25"
                      :class="getSlotPreviousSucceededJob(slot) ? 'bg-slate-900/75' : 'animate-shimmer'"
                    >
                      <img
                        v-if="getSlotPreviousSucceededJob(slot)"
                        :src="mediaSrc(getSlotPreviousSucceededJob(slot))"
                        alt="上一张生成预览"
                        class="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30 blur-[1px] transition-opacity duration-500"
                      />
                      <div class="relative z-10 flex flex-col items-center">
                        <Loader2 class="mb-2 h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-300" />
                        <p
                          class="text-[11px] font-medium"
                          :class="getSlotPreviousSucceededJob(slot) ? 'text-white drop-shadow' : 'text-slate-700 dark:text-slate-200'"
                        >
                          {{ getSlotJob(slot)?.remote_status || '正在渲染...' }}
                        </p>
                        <div class="mt-2 h-1.5 w-24 overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.15]">
                          <div
                            class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all"
                            :style="{ width: `${Math.max(10, getSlotJob(slot)?.progress || 10)}%` }"
                          />
                        </div>
                        <span
                          v-if="getSlotPreviousSucceededJob(slot)"
                          class="mt-1.5 text-[9px] text-slate-200/90"
                        >
                          淡出预览上一张成品
                        </span>
                      </div>
                    </div>

                    <!-- 4b. Failed -->
                    <div
                      v-else-if="getSlotJob(slot)?.status === 'failed'"
                      :key="`failed-${getSlotJob(slot)?.id}`"
                      class="flex h-full w-full flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-center dark:border-rose-500/30 dark:bg-rose-500/10"
                    >
                      <AlertCircle class="mb-1.5 h-5 w-5 text-rose-500" />
                      <p class="text-[11px] font-semibold leading-snug text-rose-700 dark:text-rose-300">
                        生成图片失败请重试，积分已全部返还
                      </p>
                      <p
                        v-if="getSlotJob(slot)?.error_message"
                        class="mt-1 line-clamp-2 text-[10px] text-rose-600/80 dark:text-rose-300/80"
                        :title="getSlotJob(slot)?.error_message"
                      >
                        {{ getSlotJob(slot)?.error_message }}
                      </p>
                      <button
                        type="button"
                        @click="emit('retry', getSlotJob(slot)!)"
                        class="mt-2 flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-xs hover:bg-slate-50 dark:bg-white/[0.08] dark:text-slate-200"
                      >
                        <RefreshCw class="h-3 w-3" />
                        <span>重试</span>
                      </button>
                    </div>

                    <!-- 4c. Succeeded -->
                    <div
                      v-else-if="getSlotJob(slot)?.status === 'succeeded'"
                      :key="`ok-${getSlotJob(slot)?.id}`"
                      class="group relative h-full w-full cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/[0.1] dark:bg-[#0b0e16]"
                      @click="emit('preview', getSlotJob(slot)!)"
                    >
                      <img
                        :src="mediaSrc(getSlotJob(slot))"
                        alt="生成结果"
                        class="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      <div class="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-1">
                        <span class="rounded bg-black/60 px-1.5 py-0.5 font-mono text-[9px] font-medium text-white backdrop-blur">
                          {{ getSlotJob(slot)?.resolution || '1K' }}
                        </span>
                      </div>
                      <div class="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/55 opacity-0 transition group-hover:opacity-100">
                        <button
                          type="button"
                          title="放大预览"
                          @click.stop="emit('preview', getSlotJob(slot)!)"
                          class="rounded-lg bg-white/20 p-2 text-white backdrop-blur hover:bg-white/30"
                        >
                          <Eye class="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="下载原图"
                          @click.stop="downloadOutput(getSlotJob(slot)!)"
                          class="rounded-lg bg-indigo-500/90 p-2 text-white hover:bg-indigo-500"
                        >
                          <Download class="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="重新生成"
                          @click.stop="generateSingleSlot(slot)"
                          class="rounded-lg bg-white/20 p-2 text-white backdrop-blur hover:bg-white/30"
                        >
                          <RefreshCw class="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <!-- 4d. Reserved Placeholder (Always visible before generation) -->
                    <div
                      v-else
                      key="placeholder"
                      class="flex h-full w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center dark:border-white/[0.12] dark:bg-[#0c101a]"
                    >
                      <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-slate-400 shadow-xs ring-1 ring-slate-200/80 dark:bg-white/[0.04] dark:text-slate-500 dark:shadow-none dark:ring-white/[0.07]">
                        <ImageIcon class="h-4.5 w-4.5" />
                      </div>
                      <p class="text-[11px] font-medium text-slate-500 dark:text-slate-300">
                        生成结果预览位
                      </p>
                      <p class="text-[10px] leading-relaxed text-slate-400 dark:text-slate-400">
                        {{ mainImageUrl ? '点击「单独生图」或「全部生图」后在此展示' : '请先上传最左侧产品主图' }}
                      </p>
                    </div>
                  </Transition>
                </div>

                <!-- Per-window History Strip: Latest + Previous 2 Generated Images (fade switch) -->
                <div
                  v-if="getSlotHistoryJobs(slot).length > 1"
                  class="space-y-1 rounded-xl border border-slate-200/80 bg-slate-50/70 p-1.5 dark:border-slate-700/70 dark:bg-[#0c101a]"
                >
                  <div class="flex items-center justify-between px-1 text-[10px] text-slate-500 dark:text-slate-300">
                    <span class="flex items-center gap-1 font-medium">
                      <History class="h-3 w-3 text-indigo-500 dark:text-indigo-300" />
                      <span>本窗口历史（前 2 张）</span>
                    </span>
                    <span class="font-mono text-[9px]">{{ getSlotHistoryJobs(slot).length }} 张</span>
                  </div>
                  <div class="grid grid-cols-3 gap-1.5">
                    <button
                      v-for="(hJob, hIdx) in getSlotHistoryJobs(slot)"
                      :key="hJob.id"
                      type="button"
                      @click="selectSlotHistoryIndex(slot, hIdx)"
                      class="group/hist relative aspect-square overflow-hidden rounded-lg border-2 transition-all"
                      :class="
                        (slot.activeHistoryIndex || 0) === hIdx
                          ? 'border-indigo-500 ring-1 ring-indigo-400/50 dark:border-indigo-400'
                          : 'border-slate-200 opacity-75 hover:border-indigo-300 hover:opacity-100 dark:border-slate-700'
                      "
                      :title="hIdx === 0 ? '最新生成' : `前第 ${hIdx} 张 (${hJob.model_name})`"
                    >
                      <img
                        v-if="hJob.status === 'succeeded' && hJob.output_url"
                        :src="mediaSrc(hJob)"
                        :alt="hIdx === 0 ? '最新' : `前${hIdx}`"
                        class="h-full w-full object-cover"
                      />
                      <div
                        v-else-if="hJob.status === 'running' || hJob.status === 'queued'"
                        class="flex h-full w-full items-center justify-center bg-indigo-50 dark:bg-indigo-500/20"
                      >
                        <Loader2 class="h-3.5 w-3.5 animate-spin text-indigo-500" />
                      </div>
                      <div
                        v-else
                        class="flex h-full w-full items-center justify-center bg-rose-50 text-rose-500 dark:bg-rose-500/15"
                      >
                        <AlertCircle class="h-3.5 w-3.5" />
                      </div>
                      <span
                        class="absolute bottom-0.5 left-0.5 rounded bg-black/70 px-1 py-px text-[8px] font-semibold text-white"
                      >
                        {{ hIdx === 0 ? '最新' : `前${hIdx}` }}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Upload Dropzone (always available while slots < 8) -->
          <button
            v-if="slots.length < MAX_REFS"
            type="button"
            @click="batchFileInputRef?.click()"
            @dragover.prevent="isDraggingBatch = true"
            @dragleave.prevent="isDraggingBatch = false"
            @drop.prevent="onBatchDrop"
            class="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed py-10 text-center transition"
            :class="
              isDraggingBatch
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                : 'border-slate-300 bg-slate-50/60 text-slate-500 hover:border-indigo-400 hover:bg-indigo-50/30 hover:text-slate-800 dark:border-white/[0.14] dark:bg-[#111520]/60 dark:text-slate-400 dark:hover:border-indigo-400/50 dark:hover:text-slate-200'
            "
          >
            <Loader2 v-if="uploadingBatch" class="h-6 w-6 animate-spin text-indigo-500" />
            <ImagePlus v-else class="h-6 w-6 text-slate-400" />
            <div class="text-xs font-semibold">
              {{
                uploadingBatch
                  ? '正在批量上传竞品参考图...'
                  : slots.length === 0
                    ? '点击或拖拽上传竞品参考图（支持一次多选，最多 8 张）'
                    : `继续添加竞品参考图（还可添加 ${MAX_REFS - slots.length} 张）`
              }}
            </div>
            <p class="text-[11px] text-slate-400 dark:text-slate-500">
              每上传一张参考图，都会自动生成「参考图 → 专属指令 → 生成图片预览」三列行卡片
            </p>
          </button>
        </div>
      </div>
    </div>

    <!-- Product Style Create / Edit Modal -->
    <Teleport to="body">
      <div
        v-if="styleModalOpen"
        @click.self="styleModalOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-md dark:bg-black/75"
      >
        <div
          class="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0f131d]"
        >
          <div class="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.08]">
            <div class="flex items-center gap-2.5">
              <div class="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Palette class="h-4 w-4" />
              </div>
              <div>
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">
                  {{ editingStyleId ? '编辑产品风格预设' : '新增自定义产品风格' }}
                </h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  保存后可在左侧产品风格列表中一键切换并自动带入生图指令
                </p>
              </div>
            </div>
            <button
              type="button"
              @click="styleModalOpen = false"
              class="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="space-y-4 p-5">
            <div class="grid grid-cols-3 gap-3">
              <div class="col-span-2 space-y-1.5">
                <label class="text-xs font-medium text-slate-700 dark:text-slate-300">风格名称</label>
                <input
                  v-model="styleForm.name"
                  type="text"
                  placeholder="例如：户外运动硬核风 / 极简美妆风"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
                />
              </div>
              <div class="space-y-1.5">
                <label class="text-xs font-medium text-slate-700 dark:text-slate-300">标签（可选）</label>
                <input
                  v-model="styleForm.badge"
                  type="text"
                  placeholder="如：3C / 家居"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
                />
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-medium text-slate-700 dark:text-slate-300">风格预设关键词</label>
              <textarea
                v-model="styleForm.prompt"
                rows="6"
                placeholder="输入该风格对应的亚马逊电商生图提示词..."
                class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
          </div>

          <div class="flex items-center justify-between border-t border-slate-200 px-5 py-3.5 dark:border-white/[0.08]">
            <div>
              <button
                v-if="editingStyleId && effectiveStyles.length > 1"
                type="button"
                :disabled="deletingStyle"
                @click="deleteEditingStyle"
                class="flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
              >
                <Loader2 v-if="deletingStyle" class="h-3.5 w-3.5 animate-spin" />
                <Trash2 v-else class="h-3.5 w-3.5" />
                <span>删除风格</span>
              </button>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="styleModalOpen = false"
                class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.05]"
              >
                取消
              </button>
              <button
                type="button"
                :disabled="savingStyle"
                @click="saveStyle"
                class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
              >
                <Loader2 v-if="savingStyle" class="h-3.5 w-3.5 animate-spin" />
                <span>{{ editingStyleId ? '保存修改' : '确认新增' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.ecom-fade-enter-active,
.ecom-fade-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}

.ecom-fade-enter-from {
  opacity: 0;
  transform: scale(0.985);
}

.ecom-fade-leave-to {
  opacity: 0;
  transform: scale(1.015);
}
</style>
