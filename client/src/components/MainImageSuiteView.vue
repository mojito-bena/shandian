<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  Brush,
  Check,
  CheckCircle2,
  Coins,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  History,
  Image as ImageIcon,
  ImageOff,
  Layers,
  LayoutGrid,
  Loader2,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import { getModelUnitCredits } from '../utils/avatar';
import type {
  BrushDraftItem,
  CreateGenerationPayload,
  GenerationItem,
  StudioModel,
  SuiteTemplate,
  SuiteTemplateSlot
} from '../types';

const SUITE_SLOT_COUNT = 8;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

const DEFAULT_SUITE_SLOTS: SuiteTemplateSlot[] = [
  {
    name: '主图 · 纯白棚拍',
    prompt:
      '以参考图中的产品为唯一主体，保持产品造型、颜色、比例与全部细节完全一致，制作一张符合亚马逊标准的纯白背景(#FFFFFF)高清商业棚拍主图，产品居中占画面约85%，柔和自然底部阴影，光线通透有立体质感，无任何文字水印。'
  },
  {
    name: '附图1 · 核心卖点信息图',
    prompt:
      '以参考图中的产品为主体，保持产品原始外观不变，制作一张高转化亚马逊电商卖点信息图，干净高级浅灰白背景，搭配3-4个简洁英文核心卖点图标与精炼标题排版，构图平衡清晰，商业广告级质感。'
  },
  {
    name: '附图2 · 生活使用场景',
    prompt:
      '将参考图中的产品自然融入欧美现代明亮家居生活使用场景中，真实自然阳光透过窗户洒在产品表面，保持产品原始结构、比例与材质细节完全不变，营造温馨高级的日常使用氛围，商业摄影景深。'
  },
  {
    name: '附图3 · 材质与工艺细节特写',
    prompt:
      '基于参考图中的产品，制作一张产品局部工艺与材质细节微距特写图，突出表面肌理、边缘做工、接缝结构与细腻光泽，画面配有1-2个简洁放大细节圆框标注，整体呈现高端品质感。'
  },
  {
    name: '附图4 · 尺寸规格标注图',
    prompt:
      '以参考图中的产品为主体，正面清晰摆放在极简浅色商业棚拍背景中，制作一张亚马逊规范尺寸参数图，搭配清晰简洁的辅助测量线条与留白比例标注区域，产品结构与比例100%忠实原图。'
  },
  {
    name: '附图5 · 多角度展示图',
    prompt:
      '严格保持参考图产品的造型、配色与全部部件一致，生成一张商业棚拍三视角/45度立体展示图，展现产品侧面与背面轮廓层次，干净明亮渐变背景，专业影棚轮廓光勾勒质感。'
  },
  {
    name: '附图6 · 场景搭配与户外氛围',
    prompt:
      '将参考图中的产品自然摆放在精致现代室内或庭院休闲空间中，周围搭配协调的绿植、木质或石材装饰元素，光线通透柔和，突出产品百搭设计与高颜值视觉吸引力，保持产品主体完全一致。'
  },
  {
    name: '附图7 · 品牌海报氛围主视觉',
    prompt:
      '以参考图中的产品为视觉焦点，打造一张高级轻奢电商旗舰品牌主视觉海报，精致台面与戏剧化高级光影层次，柔和景深背景，留出顶部简洁英文品牌口号排版空间，高级商业广告摄影质感。'
  }
];

interface SuiteSlotState {
  index: number;
  uid: string;
  name: string;
  prompt: string;
  modelId: string;
  isCustomModel: boolean;
  resolution: string;
  isCustomResolution: boolean;
  outputFormat: string;
  isCustomFormat: boolean;
  aspectRatio: string;
  isCustomRatio: boolean;
  optimizing: boolean;
  submitting: boolean;
  lastJobId: string;
  jobHistoryIds: string[];
  activeHistoryIndex: number;
}

const props = defineProps<{
  models: StudioModel[];
  generations: GenerationItem[];
  templates: SuiteTemplate[];
  isAdmin?: boolean;
  userCredits?: number;
  brushDrafts?: BrushDraftItem[];
}>();

const emit = defineEmits<{
  (e: 'createJob', payload: CreateGenerationPayload, onCreated?: (item: GenerationItem) => void): void;
  (e: 'openSettings'): void;
  (e: 'preview', item: GenerationItem): void;
  (e: 'openBrush', payload: { url: string; title?: string }): void;
  (e: 'retry', item: GenerationItem): void;
  (e: 'refreshTemplates'): void;
  (e: 'goLibrary'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

function isImageFile(file: File) {
  return Boolean(file.type?.startsWith('image/')) || IMAGE_EXT_RE.test(file.name || '');
}

const FORMAT_LABELS: Record<string, string> = {
  png: 'PNG',
  jpeg: 'JPEG',
  webp: 'WEBP',
  gif: 'GIF',
  svg: 'SVG'
};

const aspectRatios = [
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '3:2', label: '3:2' }
];

const sourceImageUrl = ref<string>('');
const uploadingSource = ref<boolean>(false);
const isDraggingSource = ref<boolean>(false);
const sourceFileInputRef = ref<HTMLInputElement | null>(null);

// Product Persona / Profile Document state (1 Product Image + 1 Product Persona -> 1-Click Generate)
const productDocName = ref<string>('');
const productProfileText = ref<string>('');
const uploadingDoc = ref<boolean>(false);
const isDraggingDoc = ref<boolean>(false);
const docFileInputRef = ref<HTMLInputElement | null>(null);

const selectedModelId = ref<string>('');
const globalAspectRatio = ref<string>('1:1');
const globalResolution = ref<string>('1K');
const globalOutputFormat = ref<string>('png');
const submittingAll = ref<boolean>(false);

const activeTemplateId = ref<string>('');
const savingCurrentTemplate = ref<boolean>(false);

// Template Modal State (Create new / Edit existing)
const templateModalOpen = ref<boolean>(false);
const editingTemplateId = ref<string | null>(null);
const savingModalTemplate = ref<boolean>(false);
const templateForm = reactive({
  name: '',
  badge: '',
  description: '',
  slots: DEFAULT_SUITE_SLOTS.map((s) => ({ ...s }))
});

// Initialize 8 independent generation slots
const slots = ref<SuiteSlotState[]>(
  DEFAULT_SUITE_SLOTS.map((preset, idx) => ({
    index: idx,
    uid: `suite-slot-${idx + 1}`,
    name: preset.name,
    prompt: preset.prompt,
    modelId: '',
    isCustomModel: false,
    resolution: '1K',
    isCustomResolution: false,
    outputFormat: 'png',
    isCustomFormat: false,
    aspectRatio: '1:1',
    isCustomRatio: false,
    optimizing: false,
    submitting: false,
    lastJobId: '',
    jobHistoryIds: [],
    activeHistoryIndex: 0
  }))
);

const imageModels = computed(() =>
  props.models.filter((m) => m.is_enabled && m.media_type === 'image')
);

const currentGlobalModel = computed(() =>
  imageModels.value.find((m) => m.id === selectedModelId.value)
);

const globalResolutions = computed(() => {
  const list = currentGlobalModel.value?.capabilities?.resolutions;
  return list && list.length > 0 ? list : ['1K'];
});

const globalFormats = computed(() => {
  const list = (currentGlobalModel.value?.capabilities?.formats || []).filter((f) => f !== 'auto');
  return list.length > 0 ? list : ['png'];
});

const suiteOnlyTemplates = computed(() =>
  props.templates.filter((t) => t.template_type !== 'aplus')
);

const activeTemplate = computed(
  () => suiteOnlyTemplates.value.find((t) => t.id === activeTemplateId.value) || null
);

function getSlotModel(slot: SuiteSlotState): StudioModel | undefined {
  return imageModels.value.find((m) => m.id === (slot.modelId || selectedModelId.value)) || currentGlobalModel.value;
}

function getSlotResolutions(slot: SuiteSlotState): string[] {
  const list = getSlotModel(slot)?.capabilities?.resolutions;
  return list && list.length > 0 ? list : ['1K'];
}

function getSlotFormats(slot: SuiteSlotState): string[] {
  const list = (getSlotModel(slot)?.capabilities?.formats || []).filter((f) => f !== 'auto');
  return list.length > 0 ? list : ['png'];
}

function getSlotFormatLabel(slot: SuiteSlotState, fmt: string): string {
  return getSlotModel(slot)?.capabilities?.formatLabels?.[fmt] || FORMAT_LABELS[fmt] || fmt.toUpperCase();
}

function syncSlotParamsWithModel(slot: SuiteSlotState) {
  const model = getSlotModel(slot);
  const cap = model?.capabilities;
  if (!cap) return;
  const resList = cap.resolutions?.length ? cap.resolutions : ['1K'];
  if (!resList.includes(slot.resolution)) {
    slot.resolution = cap.defaultResolution || resList[0] || '1K';
  }
  const cleanFormats = (cap.formats || []).filter((f) => f !== 'auto');
  if (cleanFormats.length && !cleanFormats.includes(slot.outputFormat)) {
    const preferred = cap.defaultFormat && cap.defaultFormat !== 'auto' ? cap.defaultFormat : cleanFormats[0];
    slot.outputFormat = preferred || 'png';
  }
}

// Auto-pick first enabled image model & sync uncustomized slots
watch(
  imageModels,
  (list) => {
    if (!list.some((m) => m.id === selectedModelId.value)) {
      selectedModelId.value = list[0]?.id || '';
    }
    for (const slot of slots.value) {
      if (!slot.modelId || !list.some((m) => m.id === slot.modelId)) {
        slot.modelId = selectedModelId.value;
        syncSlotParamsWithModel(slot);
      }
    }
  },
  { immediate: true }
);

watch(
  currentGlobalModel,
  (model) => {
    const cap = model?.capabilities;
    if (!cap) return;
    if (cap.resolutions?.length && !cap.resolutions.includes(globalResolution.value)) {
      globalResolution.value = cap.defaultResolution || cap.resolutions[0] || '1K';
    }
    const cleanFormats = (cap.formats || []).filter((f) => f !== 'auto');
    if (cleanFormats.length && !cleanFormats.includes(globalOutputFormat.value)) {
      const preferred = cap.defaultFormat && cap.defaultFormat !== 'auto' ? cap.defaultFormat : cleanFormats[0];
      globalOutputFormat.value = preferred || 'png';
    }
  },
  { immediate: true }
);

watch(selectedModelId, (nextId) => {
  for (const slot of slots.value) {
    if (!slot.isCustomModel) {
      slot.modelId = nextId;
      syncSlotParamsWithModel(slot);
    }
  }
});

watch(globalResolution, (nextRes) => {
  for (const slot of slots.value) {
    if (!slot.isCustomResolution && getSlotResolutions(slot).includes(nextRes)) {
      slot.resolution = nextRes;
    }
  }
});

watch(globalOutputFormat, (nextFmt) => {
  for (const slot of slots.value) {
    if (!slot.isCustomFormat && getSlotFormats(slot).includes(nextFmt)) {
      slot.outputFormat = nextFmt;
    }
  }
});

watch(globalAspectRatio, (nextRatio) => {
  for (const slot of slots.value) {
    if (!slot.isCustomRatio) {
      slot.aspectRatio = nextRatio;
    }
  }
});

// Auto-select first Main Image template id on first load without overwriting if user already edited
const hasInitializedTemplate = ref(false);
watch(
  suiteOnlyTemplates,
  (list) => {
    if (!hasInitializedTemplate.value && list.length > 0) {
      hasInitializedTemplate.value = true;
      activeTemplateId.value = list[0].id;
      applyTemplateSilently(list[0]);
    }
  },
  { immediate: true }
);

function getSlotCredits(slot: SuiteSlotState): number {
  return getModelUnitCredits(getSlotModel(slot), slot.resolution || globalResolution.value);
}

const totalBatchCredits = computed(() =>
  slots.value.reduce((sum, s) => sum + (s.prompt.trim() ? getSlotCredits(s) : 0), 0)
);

const readySlotsCount = computed(() => slots.value.filter((s) => s.prompt.trim().length > 0).length);

const canGenerateAll = computed(
  () =>
    Boolean(sourceImageUrl.value) &&
    Boolean(productProfileText.value.trim()) &&
    readySlotsCount.value > 0 &&
    Boolean(selectedModelId.value)
);

const succeededCount = computed(
  () => slots.value.filter((s) => getSlotJob(s)?.status === 'succeeded').length
);

// Per-slot parameter setters
function onSlotModelChange(slot: SuiteSlotState, nextModelId: string) {
  slot.modelId = nextModelId;
  slot.isCustomModel = nextModelId !== selectedModelId.value;
  syncSlotParamsWithModel(slot);
}

function setSlotResolution(slot: SuiteSlotState, res: string) {
  slot.resolution = res;
  slot.isCustomResolution = res !== globalResolution.value;
}

function setSlotFormat(slot: SuiteSlotState, fmt: string) {
  slot.outputFormat = fmt;
  slot.isCustomFormat = fmt !== globalOutputFormat.value;
}

function setSlotRatio(slot: SuiteSlotState, ratio: string) {
  slot.aspectRatio = ratio;
  slot.isCustomRatio = ratio !== globalAspectRatio.value;
}

function isSlotCustomized(slot: SuiteSlotState): boolean {
  return slot.isCustomModel || slot.isCustomResolution || slot.isCustomFormat || slot.isCustomRatio;
}

function resetSlotConfig(slot: SuiteSlotState) {
  slot.modelId = selectedModelId.value;
  slot.isCustomModel = false;
  slot.resolution = globalResolution.value;
  slot.isCustomResolution = false;
  slot.outputFormat = globalOutputFormat.value;
  slot.isCustomFormat = false;
  slot.aspectRatio = globalAspectRatio.value;
  slot.isCustomRatio = false;
  syncSlotParamsWithModel(slot);
}

function syncGlobalParamsToAllSlots() {
  for (const slot of slots.value) {
    resetSlotConfig(slot);
  }
  emit('notify', { type: 'info', message: '已将顶部全局模型、清晰度、格式与比例同步至全部 8 个窗口' });
}

// Source Image Upload (1 photo)
async function uploadSourceImage(file: File) {
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '请上传有效的图片文件（PNG / JPG / WEBP 等）' });
    return;
  }
  uploadingSource.value = true;
  try {
    const res = await api.uploadReferenceImage(file);
    sourceImageUrl.value = res.url;
    emit('notify', { type: 'success', message: '产品原图上传成功，可单独或一键生成全套 8 张主附图！' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '上传失败' });
  } finally {
    uploadingSource.value = false;
  }
}

function onSourceFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) uploadSourceImage(file);
  input.value = '';
}

function onSourceDrop(e: DragEvent) {
  isDraggingSource.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) uploadSourceImage(file);
}

const PERSONA_TEMPLATE_TEXT = `【产品名称】：
【品牌名称】：
【产品基本信息（材质 / 尺寸规格 / 颜色 / 重量 / 包装清单）】：
【核心卖点 1】：
【核心卖点 2】：
【核心卖点 3】：
【核心卖点 4】：
【目标适用人群与痛点】：
【核心使用场景】：
【画面色调与电商文案要求】：`;

function downloadPersonaDocTemplate() {
  const blob = new Blob([`\uFEFF${PERSONA_TEMPLATE_TEXT}\n`], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '闪电空间_产品画像填写模板.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  emit('notify', { type: 'info', message: '已下载《产品画像填写模板.txt》，填写产品卖点与基本信息后上传即可' });
}

function insertPersonaStructure() {
  if (productProfileText.value.trim() && !confirm('当前已有产品画像内容，是否替换为标准填写结构模板？')) {
    return;
  }
  productDocName.value = '手动填写产品画像';
  productProfileText.value = PERSONA_TEMPLATE_TEXT;
}

// Product Persona Document Upload (.docx / .txt / .md / .csv / .json / .pdf)
async function uploadProductDoc(file: File) {
  uploadingDoc.value = true;
  try {
    const res = await api.uploadProductDocument(file);
    productDocName.value = res.filename;
    productProfileText.value = res.text;
    emit('notify', {
      type: 'success',
      message: `已解析产品画像文档「${res.filename}」（共 ${res.char_count} 字），产品卖点与基本信息已就绪！`
    });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '产品画像文档解析失败' });
  } finally {
    uploadingDoc.value = false;
  }
}

function onDocFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) uploadProductDoc(file);
  input.value = '';
}

function onDocDrop(e: DragEvent) {
  isDraggingDoc.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) uploadProductDoc(file);
}

function buildFusedPrompt(slotPrompt: string, slotName: string): string {
  const cleanSlot = slotPrompt.trim();
  const cleanProfile = productProfileText.value.trim();
  if (!cleanProfile) return cleanSlot;
  const excerpt = cleanProfile.slice(0, 2400);
  return [
    `【主图/附图分镜任务：${slotName}】`,
    `1. 产品主体锁定：必须严格以客户上传的参考产品图片为唯一产品主体，100%还原产品真实外观、结构轮廓、配色、材质细节与比例，严禁篡改产品造型。`,
    `2. 模板视觉与排版要求：${cleanSlot}`,
    `3. 客户产品画像（请准确提取以下产品基本信息、规格参数与核心卖点，自然融入本张主附图的场景道具、卖点图标或高转化电商文案排版中）：`,
    excerpt
  ]
    .join('\n')
    .slice(0, 5800);
}

// Template Functions
function applyTemplateSilently(tpl: SuiteTemplate) {
  activeTemplateId.value = tpl.id;
  globalAspectRatio.value = '1:1';
  for (let i = 0; i < SUITE_SLOT_COUNT; i++) {
    const tplSlot = tpl.slots?.[i];
    if (slots.value[i]) {
      if (tplSlot) {
        slots.value[i].name = tplSlot.name || `主附图 #${i + 1}`;
        slots.value[i].prompt = tplSlot.prompt || '';
      }
      if (!slots.value[i].isCustomRatio) {
        slots.value[i].aspectRatio = '1:1';
      }
    }
  }
}

function applyTemplate(tpl: SuiteTemplate) {
  applyTemplateSilently(tpl);
  emit('notify', {
    type: 'success',
    message: `已应用模板「${tpl.name}」，8 个窗口的提示词与名称已写入`
  });
}

function openCreateTemplateModal() {
  editingTemplateId.value = null;
  templateForm.name = '';
  templateForm.badge = '我的模板';
  templateForm.description = '';
  templateForm.slots = slots.value.map((s) => ({
    name: s.name.trim() || `主附图 #${s.index + 1}`,
    prompt: s.prompt
  }));
  templateModalOpen.value = true;
}

function openEditTemplateModal(tpl: SuiteTemplate) {
  editingTemplateId.value = tpl.id;
  templateForm.name = tpl.name;
  templateForm.badge = tpl.badge || '';
  templateForm.description = tpl.description || '';
  templateForm.slots = Array.from({ length: SUITE_SLOT_COUNT }, (_, i) => ({
    name: tpl.slots?.[i]?.name || `主附图 #${i + 1}`,
    prompt: tpl.slots?.[i]?.prompt || ''
  }));
  templateModalOpen.value = true;
}

async function handleSaveCurrentToActiveTemplate() {
  const current = activeTemplate.value;
  if (current?.is_locked) {
    emit('notify', { type: 'info', message: '该模板为官方锁定模板，不可修改；如需自定义请点击「创建模板」新建个人模板' });
    return;
  }
  if (!current || !current.can_edit) {
    // System preset for regular user -> open Create New Template modal prefilled with current 8 prompts
    openCreateTemplateModal();
    if (current) {
      templateForm.name = `${current.name}（自定义版）`;
      templateForm.description = current.description || '';
    }
    return;
  }

  savingCurrentTemplate.value = true;
  try {
    const payloadSlots = slots.value.map((s) => ({
      name: s.name.trim() || `主附图 #${s.index + 1}`,
      prompt: s.prompt.trim()
    }));
    await api.updateSuiteTemplate(current.id, { slots: payloadSlots });
    emit('refreshTemplates');
    emit('notify', { type: 'success', message: `已将当前 8 个窗口提示词保存到模板「${current.name}」` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存模板失败' });
  } finally {
    savingCurrentTemplate.value = false;
  }
}

async function handleModalSaveTemplate() {
  const cleanName = templateForm.name.trim();
  if (!cleanName) {
    emit('notify', { type: 'error', message: '请输入模板名称' });
    return;
  }
  savingModalTemplate.value = true;
  try {
    if (editingTemplateId.value) {
      const res = await api.updateSuiteTemplate(editingTemplateId.value, {
        name: cleanName,
        template_type: 'suite',
        badge: templateForm.badge.trim(),
        description: templateForm.description.trim(),
        slots: templateForm.slots
      });
      activeTemplateId.value = res.template.id;
      emit('refreshTemplates');
      emit('notify', { type: 'success', message: `主图模板「${res.template.name}」已更新` });
    } else {
      const res = await api.createSuiteTemplate({
        name: cleanName,
        template_type: 'suite',
        badge: templateForm.badge.trim() || '我的主图模板',
        description: templateForm.description.trim(),
        slots: templateForm.slots
      });
      activeTemplateId.value = res.template.id;
      emit('refreshTemplates');
      emit('notify', { type: 'success', message: `新主图模板「${res.template.name}」已创建并同步至模板库` });
    }
    templateModalOpen.value = false;
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存模板失败' });
  } finally {
    savingModalTemplate.value = false;
  }
}

async function handleDeleteTemplate(tpl: SuiteTemplate) {
  if (!confirm(`确定删除模板「${tpl.name}」吗？此操作不可撤销。`)) return;
  try {
    await api.deleteSuiteTemplate(tpl.id);
    if (activeTemplateId.value === tpl.id) {
      activeTemplateId.value = suiteOnlyTemplates.value.find((t) => t.id !== tpl.id)?.id || '';
    }
    emit('refreshTemplates');
    emit('notify', { type: 'success', message: `已删除模板「${tpl.name}」` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '删除模板失败' });
  }
}

// AI Prompt Optimization per slot
async function optimizeSlotPrompt(slot: SuiteSlotState) {
  if (!slot.prompt.trim()) {
    emit('notify', { type: 'info', message: '请先输入简短思路再点击 AI 润色' });
    return;
  }
  slot.optimizing = true;
  try {
    const res = await api.optimizePrompt({
      prompt: slot.prompt,
      media_type: 'image',
      provider_id: getSlotModel(slot)?.provider_id
    });
    slot.prompt = res.optimizedPrompt;
    emit('notify', { type: 'success', message: `窗口「${slot.name}」提示词润色完成` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '润色失败' });
  } finally {
    slot.optimizing = false;
  }
}

// Job History Lookup per slot
function getSlotHistoryJobs(slot: SuiteSlotState): GenerationItem[] {
  const ids =
    slot.jobHistoryIds && slot.jobHistoryIds.length > 0
      ? slot.jobHistoryIds
      : slot.lastJobId
        ? [slot.lastJobId]
        : [];
  const resolved: GenerationItem[] = [];
  for (const id of ids) {
    const found = props.generations.find((g) => g.id === id);
    if (found) resolved.push(found);
  }
  return resolved;
}

function getSlotJob(slot: SuiteSlotState): GenerationItem | undefined {
  const history = getSlotHistoryJobs(slot);
  if (history.length === 0) return undefined;
  const idx = Math.min(Math.max(0, slot.activeHistoryIndex || 0), history.length - 1);
  return history[idx];
}

function getSlotPreviousSucceededJob(slot: SuiteSlotState): GenerationItem | undefined {
  const history = getSlotHistoryJobs(slot);
  return history.slice(1).find((g) => g.status === 'succeeded');
}

function selectSlotHistoryIndex(slot: SuiteSlotState, idx: number) {
  slot.activeHistoryIndex = idx;
}

const reloadTokens = reactive<Record<string, number>>({});
const imgLoadFailed = reactive<Record<string, boolean>>({});

function mediaSrc(item?: GenerationItem) {
  if (!item?.output_url) return '';
  const sep = item.output_url.includes('?') ? '&' : '?';
  const r = reloadTokens[item.id] ? `&reload=${reloadTokens[item.id]}` : '';
  return `${item.output_url}${sep}v=${encodeURIComponent(item.updated_at || item.id)}${r}`;
}

function reloadSlotImage(item?: GenerationItem) {
  if (!item) return;
  imgLoadFailed[item.id] = false;
  reloadTokens[item.id] = Date.now();
  emit('notify', { type: 'info', message: '正在重新读取图片...' });
}

function downloadItem(item: GenerationItem) {
  if (!item.output_url) return;
  const a = document.createElement('a');
  a.href = item.output_url;
  const ext = item.output_url.split('.').pop() || 'png';
  a.download = `suite-${item.id}.${ext}`;
  a.click();
}

// Single Slot Generate
function generateSingleSlot(slot: SuiteSlotState) {
  if (!sourceImageUrl.value) {
    emit('notify', { type: 'error', message: '请先在左侧上传 1 张产品照片' });
    return;
  }
  if (!productProfileText.value.trim()) {
    emit('notify', { type: 'error', message: '请先在左侧上传 1 份产品画像文档（或填写产品画像内容）' });
    return;
  }
  const slotModelId = slot.modelId || selectedModelId.value;
  if (!slotModelId) {
    emit('notify', { type: 'error', message: '请先选择生图模型' });
    return;
  }
  const cleanPrompt = slot.prompt.trim();
  if (!cleanPrompt) {
    emit('notify', { type: 'error', message: `窗口「${slot.name}」的提示词不能为空` });
    return;
  }

  slot.submitting = true;
  const idem = `suite-${slot.uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  emit(
    'createJob',
    {
      mode: 'suite',
      model_id: slotModelId,
      prompt: buildFusedPrompt(cleanPrompt, slot.name),
      aspect_ratio: slot.aspectRatio || globalAspectRatio.value,
      resolution: slot.resolution || globalResolution.value,
      output_format: slot.outputFormat || globalOutputFormat.value,
      count: 1,
      main_image_url: sourceImageUrl.value,
      reference_images: [],
      extra_params: { slot_name: slot.name, slot_index: slot.index + 1 },
      idempotency_key: idem
    },
    (created) => {
      slot.lastJobId = created.id;
      slot.jobHistoryIds = [created.id, ...slot.jobHistoryIds.filter((id) => id !== created.id)].slice(0, 3);
      slot.activeHistoryIndex = 0;
    }
  );

  setTimeout(() => {
    slot.submitting = false;
  }, 400);
}

// Generate All 8 Slots at Once
function generateAllSlots() {
  if (!sourceImageUrl.value) {
    emit('notify', { type: 'error', message: '请先上传 1 张产品照片' });
    return;
  }
  if (!productProfileText.value.trim()) {
    emit('notify', { type: 'error', message: '请先上传 1 份产品画像文档（或填写产品画像内容）' });
    return;
  }
  const runnable = slots.value.filter((s) => s.prompt.trim().length > 0);
  if (runnable.length === 0) {
    emit('notify', { type: 'error', message: '请至少为一个窗口填写提示词或应用套图模板' });
    return;
  }

  submittingAll.value = true;
  const batchStamp = Date.now();
  for (const slot of runnable) {
    const slotModelId = slot.modelId || selectedModelId.value;
    if (!slotModelId) continue;
    const idem = `suite-all-${batchStamp}-${slot.index}-${Math.random().toString(36).slice(2, 6)}`;
    emit(
      'createJob',
      {
        mode: 'suite',
        model_id: slotModelId,
        prompt: buildFusedPrompt(slot.prompt, slot.name),
        aspect_ratio: slot.aspectRatio || globalAspectRatio.value,
        resolution: slot.resolution || globalResolution.value,
        output_format: slot.outputFormat || globalOutputFormat.value,
        count: 1,
        main_image_url: sourceImageUrl.value,
        reference_images: [],
        extra_params: { slot_name: slot.name, slot_index: slot.index + 1 },
        idempotency_key: idem
      },
      (created) => {
        slot.lastJobId = created.id;
        slot.jobHistoryIds = [created.id, ...slot.jobHistoryIds.filter((id) => id !== created.id)].slice(0, 3);
        slot.activeHistoryIndex = 0;
      }
    );
  }

  emit('notify', {
    type: 'success',
    message: `已一键提交 ${runnable.length} 张主附图生成任务，正在并发渲染...`
  });

  setTimeout(() => {
    submittingAll.value = false;
  }, 500);
}

function loadFromGeneration(item: GenerationItem) {
  if (item.main_image_url) sourceImageUrl.value = item.main_image_url;
  const rawIdx = Number(item.extra_params?.slot_index || 1) - 1;
  const targetIdx = rawIdx >= 0 && rawIdx < SUITE_SLOT_COUNT ? rawIdx : 0;
  const target = slots.value[targetIdx];
  if (target) {
    if (item.extra_params?.slot_name) target.name = String(item.extra_params.slot_name);
    if (item.prompt) target.prompt = item.prompt;
    if (item.model_id && imageModels.value.some((m) => m.id === item.model_id)) {
      target.modelId = item.model_id;
      target.isCustomModel = item.model_id !== selectedModelId.value;
    }
    if (item.aspect_ratio) target.aspectRatio = item.aspect_ratio;
    if (item.resolution) target.resolution = item.resolution;
    if (item.output_format) target.outputFormat = item.output_format;
  }
}

function setSourceImage(url: string) {
  if (!url) return;
  sourceImageUrl.value = url;
}

async function applyExternalAsset(options: {
  imageUrl?: string;
  template?: SuiteTemplate | null;
  autoGenerate?: boolean;
}) {
  if (options.imageUrl) {
    sourceImageUrl.value = options.imageUrl;
  }
  if (options.template) {
    hasInitializedTemplate.value = true;
    applyTemplateSilently(options.template);
  }
  await nextTick();
  if (options.autoGenerate) {
    if (sourceImageUrl.value && productProfileText.value.trim()) {
      generateAllSlots();
    } else {
      emit('notify', {
        type: 'info',
        message: '主图模板已写入 8 个窗口，请上传产品图片与产品画像文档后点击「一键生成」'
      });
    }
  }
}

defineExpose({ loadFromGeneration, setSourceImage, applyExternalAsset });
</script>

<template>
  <div class="studio-dot-canvas flex flex-1 flex-col overflow-hidden bg-slate-100/45 transition-colors duration-200 dark:bg-[#080b12]">
    <!-- Top Suite Header & Global Controls -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/88 px-4 py-2.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0d111c]/90 lg:px-5"
    >
      <div class="flex flex-wrap items-center gap-3">
        <!-- Title + Slogan -->
        <div class="flex items-center gap-2.5">
          <div class="flex h-8.5 w-8.5 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-xs">
            <LayoutGrid class="h-4.5 w-4.5" />
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">一张图生成一套主图</h2>
              <span class="rounded-full border border-amber-300/90 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200">
                一张图片生成所有主附图
              </span>
            </div>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              1 张产品图片 + 1 份产品画像文档 → 自动融合卖点与场景，一键生成 8 张高转化主附图
            </p>
          </div>
        </div>

        <!-- Global Quick Model / Resolution / Ratio Bar -->
        <div class="flex flex-wrap items-center gap-2">
          <select
            v-model="selectedModelId"
            class="max-w-[205px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition focus:border-indigo-400 dark:border-white/[0.1] dark:bg-[#141926] dark:text-slate-100"
          >
            <option v-for="m in imageModels" :key="m.id" :value="m.id">
              默认模型：{{ m.display_name }}
            </option>
          </select>

          <div class="hidden items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1 dark:border-white/[0.09] dark:bg-[#141926] xl:flex">
            <span class="text-[11px] text-slate-500 dark:text-slate-400">默认清晰度:</span>
            <button
              v-for="res in globalResolutions"
              :key="res"
              type="button"
              @click="globalResolution = res"
              class="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition"
              :class="
                globalResolution === res
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              "
            >
              {{ res }}
            </button>
          </div>

          <div class="hidden items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1 dark:border-white/[0.09] dark:bg-[#141926] sm:flex">
            <span class="text-[11px] text-slate-500 dark:text-slate-400">默认比例:</span>
            <button
              v-for="r in aspectRatios"
              :key="r.value"
              type="button"
              @click="globalAspectRatio = r.value"
              class="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition"
              :class="
                globalAspectRatio === r.value
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              "
            >
              {{ r.label }}
            </button>
          </div>

          <button
            type="button"
            @click="syncGlobalParamsToAllSlots"
            title="将全局默认模型、清晰度、格式与比例同步到全部 8 个窗口"
            class="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-white/[0.1] dark:bg-[#141926] dark:text-slate-300 dark:hover:bg-white/[0.08]"
          >
            同步全局参数
          </button>
        </div>
      </div>

      <!-- Right: Total Credit Cost + Generate All 8 CTA -->
      <div class="flex flex-wrap items-center gap-2.5">
        <div
          class="flex items-center gap-1.5 rounded-xl border border-amber-200/90 bg-amber-50/85 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200"
        >
          <Coins class="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
          <span>
            8 图共耗
            <strong class="font-mono font-bold">{{ totalBatchCredits }}</strong> 积分
          </span>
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
            一键生成 ({{ readySlotsCount }} 张{{ totalBatchCredits > 0 ? ` · ${totalBatchCredits} 积分` : '' }})
          </span>
        </button>
      </div>
    </div>

    <!-- Missing API key warning -->
    <div
      v-if="currentGlobalModel && currentGlobalModel.provider_type !== 'mock' && !currentGlobalModel.provider_has_key"
      class="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <div class="flex items-center gap-2">
        <AlertTriangle class="h-4 w-4 shrink-0" />
        <span>
          {{
            props.isAdmin
              ? `当前默认模型「${currentGlobalModel.display_name}」所属中转站尚未配置 API Key，请先配置或切换模型。`
              : `当前默认模型「${currentGlobalModel.display_name}」暂未完成服务端密钥配置，请联系管理员或切换其他模型。`
          }}
        </span>
      </div>
      <button v-if="props.isAdmin" type="button" @click="emit('openSettings')" class="shrink-0 font-semibold underline">
        立即配置
      </button>
    </div>

    <!-- Main Content Body -->
    <div class="flex-1 overflow-y-auto p-4 lg:p-6">
      <div class="mx-auto grid max-w-[1720px] grid-cols-1 gap-6 lg:grid-cols-12">
        <!-- LEFT SIDEBAR (3 cols): Applied Template + 1 Photo Upload + Product Persona Document + Main Image Templates -->
        <div class="space-y-4 lg:col-span-3">
          <!-- Applied Main Image Template Banner -->
          <div class="rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60 p-3.5 shadow-xs dark:border-amber-400/25 dark:from-amber-500/[0.12] dark:via-[#111520] dark:to-[#111520]">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                当前主图模板（默认 1:1）
              </span>
              <button
                type="button"
                @click="emit('goLibrary')"
                class="rounded-lg bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-500 hover:text-slate-950 dark:text-amber-200 dark:hover:bg-amber-500 dark:hover:text-slate-950"
              >
                去模板库换模板 →
              </button>
            </div>
            <div class="mt-1 truncate text-xs font-extrabold text-slate-900 dark:text-white">
              {{ activeTemplate ? activeTemplate.name : '默认 8 窗口标准主附图模板' }}
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span
                class="rounded-md px-1.5 py-0.5 font-semibold"
                :class="
                  sourceImageUrl
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400'
                "
              >
                {{ sourceImageUrl ? '✓ 产品图已就绪' : '① 待上传产品图' }}
              </span>
              <span
                class="rounded-md px-1.5 py-0.5 font-semibold"
                :class="
                  productProfileText.trim()
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400'
                "
              >
                {{ productProfileText.trim() ? '✓ 产品画像已就绪' : '② 待上传产品画像' }}
              </span>
            </div>
          </div>

          <!-- Step 1: Upload Single Product Photo -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-[11px] font-bold text-white">
                  1
                </span>
                <h3 class="text-xs font-semibold text-slate-900 dark:text-white">上传产品照片</h3>
                <span class="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                  1 张原图
                </span>
              </div>
              <button
                v-if="sourceImageUrl"
                type="button"
                @click="sourceImageUrl = ''"
                class="text-[11px] text-rose-500 hover:text-rose-600 dark:text-rose-400"
              >
                移除
              </button>
            </div>

            <input
              ref="sourceFileInputRef"
              type="file"
              accept="image/*"
              class="hidden"
              @change="onSourceFileChange"
            />

            <div
              v-if="sourceImageUrl"
              class="group relative overflow-hidden rounded-xl border-2 border-indigo-400/50 bg-slate-50 dark:border-indigo-400/40 dark:bg-[#0b0e16]"
            >
              <img :src="sourceImageUrl" alt="产品原图" class="aspect-square w-full object-contain" />
              <span class="absolute left-2.5 top-2.5 rounded-md bg-indigo-600/90 px-2 py-0.5 text-[10px] font-medium text-white shadow-xs">
                产品原图
              </span>
              <div class="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 opacity-0 transition group-hover:opacity-100">
                <button
                  type="button"
                  @click="emit('openBrush', { url: sourceImageUrl, title: '主图产品原图' })"
                  class="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <Brush class="h-3.5 w-3.5" />
                  <span>画笔</span>
                </button>
                <button
                  type="button"
                  @click="sourceFileInputRef?.click()"
                  class="rounded-lg bg-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-white/30"
                >
                  更换照片
                </button>
                <button
                  type="button"
                  @click="sourceImageUrl = ''"
                  class="rounded-lg bg-rose-500/85 p-1.5 text-white hover:bg-rose-500"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>
            </div>

            <button
              v-else
              type="button"
              @click="sourceFileInputRef?.click()"
              @dragover.prevent="isDraggingSource = true"
              @dragleave.prevent="isDraggingSource = false"
              @drop.prevent="onSourceDrop"
              class="flex aspect-square w-full flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed p-5 text-center transition"
              :class="
                isDraggingSource
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                  : 'border-indigo-300/80 bg-indigo-50/35 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/60 dark:border-indigo-400/30 dark:bg-indigo-500/[0.04] dark:text-slate-300 dark:hover:border-indigo-400/60'
              "
            >
              <Loader2 v-if="uploadingSource" class="h-7 w-7 animate-spin text-indigo-500" />
              <Upload v-else class="h-7 w-7 text-indigo-500 dark:text-indigo-400" />
              <div class="text-xs font-semibold">
                {{ uploadingSource ? '正在上传照片...' : '点击或拖拽上传 1 张产品照片' }}
              </div>
              <p class="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                一张图片生成所有主附图：上传后即可一键生成或单独定制 8 张电商套图
              </p>
            </button>

            <!-- Quick pick from Temporary Brush Drafts -->
            <div
              v-if="props.brushDrafts && props.brushDrafts.length > 0"
              class="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-white/[0.07]"
            >
              <div class="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                从临时画笔草稿直接复用：
              </div>
              <div class="flex gap-1.5 overflow-x-auto pb-0.5">
                <button
                  v-for="d in props.brushDrafts"
                  :key="d.id"
                  type="button"
                  @click="sourceImageUrl = d.url; emit('notify', { type: 'success', message: `已选用画笔草稿「${d.title}」作为产品图` })"
                  class="flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-1 pr-2 text-[10px] font-medium text-slate-800 hover:border-amber-400 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-slate-200"
                >
                  <img :src="d.url" :alt="d.title" class="h-6 w-6 rounded object-cover" />
                  <span class="max-w-[75px] truncate">{{ d.title }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Step 2: Upload Product Persona Document (1 Product Profile) -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-2 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-[11px] font-bold text-white">
                  2
                </span>
                <h3 class="text-xs font-semibold text-slate-900 dark:text-white">上传产品文档（产品画像）</h3>
                <span class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-200">
                  必填
                </span>
              </div>
              <button
                v-if="productProfileText || productDocName"
                type="button"
                @click="productDocName = ''; productProfileText = ''"
                class="text-[11px] text-rose-500 hover:text-rose-600 dark:text-rose-400"
              >
                清空
              </button>
            </div>

            <div class="mb-2.5 flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5 text-[10px] dark:bg-[#161c2c]">
              <span class="text-slate-500 dark:text-slate-300">需填写产品卖点与基本信息：</span>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  @click="downloadPersonaDocTemplate"
                  class="flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                >
                  <Download class="h-3 w-3" />
                  <span>下载画像模板</span>
                </button>
                <span class="text-slate-300 dark:text-slate-600">|</span>
                <button
                  type="button"
                  @click="insertPersonaStructure"
                  class="font-semibold text-amber-700 hover:underline dark:text-amber-300"
                >
                  填入结构
                </button>
              </div>
            </div>

            <input
              ref="docFileInputRef"
              type="file"
              accept=".docx,.txt,.md,.markdown,.csv,.tsv,.json,.html,.htm,.pdf"
              class="hidden"
              @change="onDocFileChange"
            />

            <button
              type="button"
              :disabled="uploadingDoc"
              @click="docFileInputRef?.click()"
              @dragover.prevent="isDraggingDoc = true"
              @dragleave.prevent="isDraggingDoc = false"
              @drop.prevent="onDocDrop"
              class="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-3.5 text-center transition"
              :class="
                isDraggingDoc
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                  : productDocName
                    ? 'border-emerald-300 bg-emerald-50/50 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/10 dark:text-emerald-200'
                    : 'border-slate-300/90 bg-slate-50/70 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-white/[0.14] dark:bg-white/[0.02] dark:text-slate-300'
              "
            >
              <Loader2 v-if="uploadingDoc" class="h-4.5 w-4.5 shrink-0 animate-spin text-indigo-500" />
              <FileText v-else class="h-4.5 w-4.5 shrink-0 text-indigo-500 dark:text-indigo-300" />
              <div class="min-w-0 text-left">
                <div class="truncate text-xs font-semibold">
                  {{
                    uploadingDoc
                      ? '正在解析产品画像文档...'
                      : productDocName
                        ? `已载入：${productDocName}`
                        : '点击或拖拽上传产品文档（含产品画像）'
                  }}
                </div>
                <div class="text-[10px] text-slate-500 dark:text-slate-400">
                  支持 Word (.docx) / TXT / MD / CSV / PDF，自动提取产品卖点与基本信息
                </div>
              </div>
            </button>

            <div class="mt-2.5 space-y-1">
              <div class="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                <span>产品画像预览与补充（一键生成时自动写入全部主附图）</span>
                <span class="font-mono">{{ productProfileText.length }} 字</span>
              </div>
              <textarea
                v-model="productProfileText"
                rows="5"
                placeholder="上传产品画像文档后自动填充，也可直接填写：产品名称、材质/尺寸/规格等基本信息、核心卖点、适用人群与使用场景..."
                class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-[11px] leading-relaxed text-slate-800 placeholder-slate-400 outline-none transition focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#161e31]"
              />
            </div>
          </div>

          <!-- Step 3: 8-Slot Main Image Prompt Templates Panel -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <Bookmark class="h-4 w-4 text-amber-500" />
                <h4 class="text-xs font-bold text-slate-900 dark:text-white">主图模板（1:1 · 8窗口）</h4>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  :disabled="savingCurrentTemplate"
                  @click="handleSaveCurrentToActiveTemplate"
                  title="将当前右侧 8 个窗口的提示词保存到当前模板（系统预设将另存为新模板）"
                  class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:border-indigo-400 hover:text-indigo-700 disabled:opacity-50 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200"
                >
                  <Loader2 v-if="savingCurrentTemplate" class="h-3 w-3 animate-spin" />
                  <Save v-else class="h-3 w-3" />
                  <span>保存模板</span>
                </button>
                <button
                  type="button"
                  @click="openCreateTemplateModal"
                  class="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-600 transition hover:bg-indigo-100/80 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  <FilePlus2 class="h-3 w-3" />
                  <span>创建模板</span>
                </button>
              </div>
            </div>

            <div class="space-y-2 max-h-[430px] overflow-y-auto pr-0.5">
              <div
                v-for="tpl in suiteOnlyTemplates"
                :key="tpl.id"
                class="group rounded-xl border p-2.5 transition"
                :class="
                  activeTemplateId === tpl.id
                    ? 'border-indigo-400 bg-indigo-50/70 ring-1 ring-indigo-300/60 dark:border-indigo-400/60 dark:bg-indigo-500/15 dark:ring-indigo-400/25'
                    : 'border-slate-200/90 bg-slate-50/70 hover:border-slate-300 hover:bg-white dark:border-white/[0.07] dark:bg-[#141926] dark:hover:border-white/[0.16]'
                "
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span
                        class="truncate text-xs font-bold"
                        :class="
                          activeTemplateId === tpl.id
                            ? 'text-indigo-700 dark:text-indigo-200'
                            : 'text-slate-800 dark:text-slate-100'
                        "
                      >
                        {{ tpl.name }}
                      </span>
                      <span
                        v-if="tpl.badge"
                        class="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
                        :class="
                          tpl.is_system
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                            : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200'
                        "
                      >
                        {{ tpl.badge }}
                      </span>
                    </div>
                    <p
                      v-if="tpl.description"
                      class="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400"
                    >
                      {{ tpl.description }}
                    </p>
                  </div>

                  <div class="flex shrink-0 items-center gap-0.5">
                    <span
                      v-if="tpl.is_locked"
                      class="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/[0.07] dark:text-slate-400"
                    >
                      官方锁定
                    </span>
                    <template v-else>
                      <button
                        v-if="tpl.can_edit"
                        type="button"
                        title="编辑模板名称与 8 组提示词"
                        @click="openEditTemplateModal(tpl)"
                        class="rounded-lg p-1 text-slate-400 transition hover:bg-white hover:text-indigo-600 dark:hover:bg-white/[0.08] dark:hover:text-indigo-300"
                      >
                        <Edit3 class="h-3.5 w-3.5" />
                      </button>
                      <button
                        v-if="tpl.can_delete"
                        type="button"
                        title="删除模板"
                        @click="handleDeleteTemplate(tpl)"
                        class="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <Trash2 class="h-3.5 w-3.5" />
                      </button>
                    </template>
                  </div>
                </div>

                <div class="mt-2 flex items-center justify-between gap-2">
                  <span class="text-[10px] text-slate-400 dark:text-slate-500">
                    含 {{ tpl.slots.filter((s) => s.prompt.trim()).length }} / 8 窗口提示词
                  </span>
                  <button
                    type="button"
                    @click="applyTemplate(tpl)"
                    class="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition"
                    :class="
                      activeTemplateId === tpl.id
                        ? 'bg-indigo-500 text-white hover:bg-indigo-400'
                        : 'border border-indigo-200 bg-white text-indigo-600 hover:bg-indigo-50 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25'
                    "
                  >
                    <Check v-if="activeTemplateId === tpl.id" class="h-3 w-3" />
                    <span>{{ activeTemplateId === tpl.id ? '重新写入提示词' : '应用模板' }}</span>
                  </button>
                </div>
              </div>

              <div
                v-if="suiteOnlyTemplates.length === 0"
                class="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400 dark:border-white/[0.1]"
              >
                暂无保存的主图模板，点击上方「创建模板」保存当前 8 组提示词
              </div>
            </div>

            <p class="mt-2.5 text-[10px] leading-relaxed text-slate-400 dark:text-slate-500">
              点击「应用模板」即可将模板中 1~8 号窗口的提示词自动写入右侧对应输入框；修改后可点击「保存模板」或「创建模板」永久复用。
            </p>
          </div>
        </div>

        <!-- RIGHT MAIN AREA (9 cols): 8 Independent Main/Secondary Image Generation Windows -->
        <div class="space-y-4 lg:col-span-9">
          <!-- Header Strip -->
          <div
            class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none"
          >
            <div class="flex flex-wrap items-center gap-2.5">
              <span class="flex h-5 w-5 items-center justify-center rounded-full bg-violet-500 text-[11px] font-bold text-white">
                2
              </span>
              <span class="text-xs font-bold text-slate-900 dark:text-white">8 张主附图独立生图窗口</span>
              <span class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
                已完成 {{ succeededCount }} / 8
              </span>
              <span
                v-if="activeTemplate"
                class="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200"
              >
                当前模板：{{ activeTemplate.name }}
              </span>
            </div>

            <span class="text-[11px] text-slate-500 dark:text-slate-400">
              每个窗口均支持自定义窗口名称、独立模型、清晰度、格式、比例与提示词
            </span>
          </div>

          <!-- 8 Paired Rows -->
          <div class="space-y-3.5">
            <div
              v-for="slot in slots"
              :key="slot.uid"
              class="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition hover:border-indigo-300/80 dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none dark:hover:border-white/[0.16] md:grid-cols-12"
            >
              <!-- LEFT: Custom Window Name + Prompt + Harmonious Per-Window Params + Single Generate -->
              <div class="flex flex-col justify-between gap-2.5 md:col-span-8">
                <div class="space-y-2">
                  <!-- Custom Editable Window Name Bar -->
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        class="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 font-mono text-[11px] font-bold text-white shadow-2xs"
                      >
                        {{ slot.index + 1 }}
                      </span>
                      <div class="relative flex min-w-0 flex-1 max-w-xs items-center">
                        <input
                          v-model="slot.name"
                          type="text"
                          maxlength="40"
                          placeholder="输入自定义窗口名称..."
                          class="w-full rounded-lg border border-transparent bg-slate-50/90 py-1 pl-2.5 pr-7 text-xs font-bold text-slate-900 outline-none transition hover:border-slate-200 focus:border-indigo-400 focus:bg-white dark:bg-white/[0.04] dark:text-white dark:hover:border-white/[0.12] dark:focus:border-indigo-400 dark:focus:bg-[#171d2d]"
                        />
                        <Pencil class="pointer-events-none absolute right-2 h-3 w-3 text-slate-400" />
                      </div>
                    </div>

                    <button
                      type="button"
                      :disabled="slot.optimizing"
                      @click="optimizeSlotPrompt(slot)"
                      class="flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-600 transition hover:bg-indigo-100/80 disabled:opacity-50 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
                    >
                      <Loader2 v-if="slot.optimizing" class="h-3 w-3 animate-spin" />
                      <Sparkles v-else class="h-3 w-3" />
                      <span>AI 润色</span>
                    </button>
                  </div>

                  <!-- Independent Prompt Input -->
                  <textarea
                    v-model="slot.prompt"
                    rows="4"
                    placeholder="输入该主附图窗口的专属生图提示词，或在左侧应用套图模板自动填入..."
                    class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-900 outline-none transition-colors focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
                  />
                </div>

                <!-- Unified Harmonious 2-Row Per-Window Parameters & Single Generate CTA -->
                <div class="space-y-2 border-t border-slate-100 pt-2.5 dark:border-white/[0.06]">
                  <!-- Row 1: Model + Resolution + Format -->
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <div class="flex items-center gap-1.5">
                      <span class="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">模型:</span>
                      <select
                        :value="slot.modelId || selectedModelId"
                        @change="onSlotModelChange(slot, ($event.target as HTMLSelectElement).value)"
                        class="max-w-[165px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-800 outline-none transition hover:bg-white focus:border-indigo-400 focus:bg-white dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200 dark:focus:border-indigo-400"
                      >
                        <option v-for="m in imageModels" :key="m.id" :value="m.id">
                          {{ m.display_name }}
                        </option>
                      </select>
                    </div>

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

                    <button
                      v-if="isSlotCustomized(slot)"
                      type="button"
                      @click="resetSlotConfig(slot)"
                      class="ml-auto flex items-center gap-1 rounded-lg border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 transition hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200"
                      title="恢复为顶部全局参数"
                    >
                      <RotateCcw class="h-2.5 w-2.5" />
                      <span>恢复默认</span>
                    </button>
                  </div>

                  <!-- Row 2: Aspect Ratio + Credit Cost + Single Generate -->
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
                    </div>

                    <div class="flex items-center gap-2">
                      <span
                        class="inline-flex items-center gap-1 rounded-lg border border-amber-200/80 bg-amber-50/85 px-2 py-1 font-mono text-[11px] font-semibold text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200"
                        :title="props.isAdmin ? '管理员免扣积分（以下为标准参考费率）' : '本次单独生成需消耗的积分'"
                      >
                        <Coins class="h-3 w-3 text-amber-600 dark:text-amber-300" />
                        <span>{{ getSlotCredits(slot) === 0 ? '免费' : `${getSlotCredits(slot)} 积分` }}</span>
                      </span>

                      <button
                        type="button"
                        :disabled="!sourceImageUrl || !productProfileText.trim() || slot.submitting || !slot.prompt.trim()"
                        @click="generateSingleSlot(slot)"
                        class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Loader2 v-if="slot.submitting" class="h-3.5 w-3.5 animate-spin" />
                        <Play v-else class="h-3.5 w-3.5 fill-current" />
                        <span>单独生成</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- RIGHT: Reserved Generated Result Preview (with history viewer & refund notice on failure) -->
              <div class="flex flex-col gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.06] md:col-span-4 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                <div class="flex items-center justify-between gap-1 text-xs">
                  <div class="flex min-w-0 items-center gap-1.5">
                    <span class="truncate font-semibold text-slate-700 dark:text-slate-200">{{ slot.name || `主附图 #${slot.index + 1}` }}</span>
                    <span
                      v-if="getSlotHistoryJobs(slot).length > 1"
                      class="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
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
                    class="shrink-0 text-[10px] font-medium text-indigo-600 underline hover:text-indigo-500 dark:text-indigo-300"
                  >
                    看最新
                  </button>
                  <span
                    v-else-if="getSlotJob(slot)?.status === 'succeeded'"
                    class="flex shrink-0 items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    <CheckCircle2 class="h-3 w-3" />
                    已完成
                  </span>
                  <span
                    v-else-if="getSlotJob(slot)?.status === 'running' || getSlotJob(slot)?.status === 'queued'"
                    class="shrink-0 font-mono text-[10px] text-cyan-600 dark:text-cyan-400"
                  >
                    {{ getSlotJob(slot)?.progress || 0 }}%
                  </span>
                  <span v-else class="shrink-0 text-[10px] text-slate-400">
                    {{ slot.aspectRatio }} · {{ slot.resolution }}
                  </span>
                </div>

                <!-- Preview Square Canvas -->
                <div class="relative aspect-square overflow-hidden rounded-xl">
                  <!-- Queued / Running -->
                  <div
                    v-if="getSlotJob(slot)?.status === 'queued' || getSlotJob(slot)?.status === 'running'"
                    class="relative flex h-full w-full flex-col items-center justify-center rounded-xl border border-indigo-200/80 p-3 text-center dark:border-indigo-400/25"
                    :class="getSlotPreviousSucceededJob(slot) ? 'bg-slate-900/75' : 'animate-shimmer'"
                  >
                    <img
                      v-if="getSlotPreviousSucceededJob(slot)"
                      :src="mediaSrc(getSlotPreviousSucceededJob(slot))"
                      alt="上一张预览"
                      class="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-30 blur-[2px]"
                    />
                    <div class="relative z-10 flex flex-col items-center">
                      <Loader2 class="mb-2 h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-300" />
                      <p
                        class="text-[11px] font-medium"
                        :class="getSlotPreviousSucceededJob(slot) ? 'text-white drop-shadow' : 'text-slate-700 dark:text-slate-200'"
                      >
                        {{ getSlotJob(slot)?.remote_status || '正在生成...' }}
                      </p>
                      <div class="mt-2 h-1.5 w-24 overflow-hidden rounded-full bg-slate-200/90 dark:bg-white/[0.15]">
                        <div
                          class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all"
                          :style="{ width: `${Math.max(10, getSlotJob(slot)?.progress || 10)}%` }"
                        />
                      </div>
                    </div>
                  </div>

                  <!-- Failed -->
                  <div
                    v-else-if="getSlotJob(slot)?.status === 'failed'"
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

                  <!-- Succeeded -->
                  <div
                    v-else-if="getSlotJob(slot)?.status === 'succeeded'"
                    class="group relative h-full w-full cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/[0.1] dark:bg-[#0b0e16]"
                    @click="emit('preview', getSlotJob(slot)!)"
                  >
                    <div
                      v-if="imgLoadFailed[getSlotJob(slot)!.id]"
                      @click.stop
                      class="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center"
                    >
                      <ImageOff class="h-5 w-5 text-amber-500" />
                      <span class="text-[11px] font-semibold text-slate-700 dark:text-slate-200">图片读取失败</span>
                      <button
                        type="button"
                        @click.stop="reloadSlotImage(getSlotJob(slot))"
                        class="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-indigo-500"
                      >
                        <RefreshCw class="h-3 w-3" />
                        <span>刷新重读</span>
                      </button>
                    </div>
                    <img
                      v-else
                      :key="`${getSlotJob(slot)!.id}-${reloadTokens[getSlotJob(slot)!.id] || 0}`"
                      :src="mediaSrc(getSlotJob(slot))"
                      :alt="slot.name"
                      @load="imgLoadFailed[getSlotJob(slot)!.id] = false"
                      @error="imgLoadFailed[getSlotJob(slot)!.id] = true"
                      class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    <div class="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-1 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 opacity-0 transition group-hover:opacity-100">
                      <button
                        type="button"
                        @click.stop="emit('preview', getSlotJob(slot)!)"
                        class="flex items-center gap-1 rounded-lg bg-white/20 px-2 py-1 text-[10px] font-medium text-white backdrop-blur hover:bg-white/30"
                      >
                        <Eye class="h-3 w-3" />
                        <span>预览</span>
                      </button>
                      <button
                        type="button"
                        @click.stop="emit('openBrush', { url: getSlotJob(slot)!.output_url, title: slot.name })"
                        class="flex items-center gap-1 rounded-lg bg-amber-500/90 px-2 py-1 text-[10px] font-semibold text-slate-950 backdrop-blur hover:bg-amber-400"
                      >
                        <Brush class="h-3 w-3" />
                        <span>画笔</span>
                      </button>
                      <button
                        type="button"
                        @click.stop="reloadSlotImage(getSlotJob(slot))"
                        class="flex items-center gap-1 rounded-lg bg-white/20 px-2 py-1 text-[10px] font-medium text-white backdrop-blur hover:bg-white/30"
                      >
                        <RefreshCw class="h-3 w-3" />
                        <span>刷新</span>
                      </button>
                      <button
                        type="button"
                        @click.stop="downloadItem(getSlotJob(slot)!)"
                        class="flex items-center gap-1 rounded-lg bg-white/20 px-2 py-1 text-[10px] font-medium text-white backdrop-blur hover:bg-white/30"
                      >
                        <Download class="h-3 w-3" />
                        <span>下载</span>
                      </button>
                    </div>
                  </div>

                  <!-- Idle Reserved Placeholder -->
                  <div
                    v-else
                    class="flex h-full w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-4 text-center dark:border-white/[0.1] dark:bg-[#0c101a]"
                  >
                    <ImageIcon class="h-6 w-6 text-slate-300 dark:text-slate-600" />
                    <span class="text-[11px] font-medium text-slate-500 dark:text-slate-400">生成图预留位</span>
                    <span class="text-[10px] text-slate-400 dark:text-slate-500">
                      {{ sourceImageUrl ? '点击左侧「单独生成」或顶部一键生成' : '请先在左侧上传产品照片' }}
                    </span>
                  </div>
                </div>

                <!-- Previous 2 Generations Switcher Strip -->
                <div
                  v-if="getSlotHistoryJobs(slot).length > 1"
                  class="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1 dark:border-white/[0.08] dark:bg-[#141926]"
                >
                  <span class="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <History class="h-3 w-3" />
                    历史
                  </span>
                  <div class="flex items-center gap-1">
                    <button
                      v-for="(hJob, hIdx) in getSlotHistoryJobs(slot).slice(0, 3)"
                      :key="hJob.id"
                      type="button"
                      @click="selectSlotHistoryIndex(slot, hIdx)"
                      class="rounded px-1.5 py-0.5 text-[10px] font-medium transition"
                      :class="
                        (slot.activeHistoryIndex || 0) === hIdx
                          ? 'bg-indigo-500 text-white'
                          : 'bg-white text-slate-600 hover:bg-indigo-50 dark:bg-white/[0.08] dark:text-slate-300'
                      "
                    >
                      {{ hIdx === 0 ? '最新' : `前${hIdx}` }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Create / Edit 8-Slot Template Modal -->
    <Teleport to="body">
      <div
        v-if="templateModalOpen"
        @click.self="templateModalOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-md dark:bg-black/75"
      >
        <div
          class="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0f131d]"
        >
          <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-white/[0.08]">
            <div>
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">
                {{ editingTemplateId ? '编辑套图模板' : '创建新套图提示词模板' }}
              </h3>
              <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                每个模板保存 8 个主附图窗口的独立名称与提示词，随时一键应用到全部输入框
              </p>
            </div>
            <button
              type="button"
              @click="templateModalOpen = false"
              class="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <form class="flex flex-1 flex-col overflow-hidden" @submit.prevent="handleModalSaveTemplate">
            <div class="flex-1 space-y-4 overflow-y-auto p-6">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div class="space-y-1 sm:col-span-2">
                  <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">模板名称</label>
                  <input
                    v-model="templateForm.name"
                    type="text"
                    required
                    maxlength="60"
                    placeholder="例如：户外家具 8 张高转化主附图模板"
                    class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
                  />
                </div>
                <div class="space-y-1">
                  <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">标签（选填）</label>
                  <input
                    v-model="templateForm.badge"
                    type="text"
                    maxlength="16"
                    placeholder="例如：爆款模板"
                    class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
                  />
                </div>
              </div>

              <div class="space-y-1">
                <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">模板说明（选填）</label>
                <input
                  v-model="templateForm.description"
                  type="text"
                  maxlength="200"
                  placeholder="简要描述这套 8 张主附图的适用类目与风格..."
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
                />
              </div>

              <div class="space-y-3 pt-1">
                <div class="text-xs font-bold text-slate-800 dark:text-slate-200">
                  8 个独立窗口的名称与提示词
                </div>
                <div
                  v-for="(s, idx) in templateForm.slots"
                  :key="idx"
                  class="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/[0.08] dark:bg-[#141926]"
                >
                  <div class="flex items-center gap-2">
                    <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500 font-mono text-[10px] font-bold text-white">
                      {{ idx + 1 }}
                    </span>
                    <input
                      v-model="s.name"
                      type="text"
                      maxlength="40"
                      :placeholder="`窗口 #${idx + 1} 名称`"
                      class="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#111520] dark:text-white"
                    />
                  </div>
                  <textarea
                    v-model="s.prompt"
                    rows="2"
                    placeholder="填写该窗口对应的生图提示词..."
                    class="w-full resize-none rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#111520] dark:text-slate-200"
                  />
                </div>
              </div>
            </div>

            <div class="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.5 dark:border-white/[0.08]">
              <button
                type="button"
                @click="templateModalOpen = false"
                class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.06]"
              >
                取消
              </button>
              <button
                type="submit"
                :disabled="savingModalTemplate"
                class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-400 disabled:opacity-60"
              >
                <Loader2 v-if="savingModalTemplate" class="h-3.5 w-3.5 animate-spin" />
                <Save v-else class="h-3.5 w-3.5" />
                <span>{{ editingTemplateId ? '保存修改' : '确认创建模板' }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>
