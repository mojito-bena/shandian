<script lang="ts">
import type { SuiteTemplateSlot as AplusPresetSlot } from '../types';

export const DEFAULT_APLUS_MODULES: AplusPresetSlot[] = [
  {
    name: 'A+模块1 · 品牌旗舰头图横幅',
    prompt:
      '21:9超宽亚马逊高级A+品牌头图横幅。以参考图中的产品为核心视觉焦点置于黄金分割位，保持产品外观、颜色、结构100%忠实原图，左侧或右侧留出大气简洁的英文品牌主张与副标题视觉空间，电影级商业光影与高级质感背景。'
  },
  {
    name: 'A+模块2 · 四大核心卖点总览横幅',
    prompt:
      '21:9超宽亚马逊A+卖点总览模块。左侧高清展示参考图产品主体（保持原貌不变），右侧采用4列现代极简信息卡片排版，搭配精致线性图标与简短英文核心卖点标题，版式整洁对称，高转化商业详情页设计。'
  },
  {
    name: 'A+模块3 · 沉浸式生活使用场景横幅',
    prompt:
      '21:9超宽电影感生活场景A+横幅。将参考图中的产品自然融入真实欧美高端现代生活空间中，温暖自然阳光与细腻环境景深，展现产品在实际使用中的高级氛围与空间美感，产品细节与比例完全不变。'
  },
  {
    name: 'A+模块4 · 匠心材质与精密工艺横幅',
    prompt:
      '21:9超宽亚马逊A+工艺细节拆解横幅。以参考图产品为基准，采用左大图+右双微距特写分栏构图，突出产品的核心材质肌理、边缘倒角与严丝合缝的做工细节，搭配极简英文工艺说明排版。'
  },
  {
    name: 'A+模块5 · 升级对比与优势解析横幅',
    prompt:
      '21:9超宽亚马逊A+优势对比横幅。画面凸显参考图产品的核心设计优势（保持产品外观完全一致），采用清爽直观的左右视觉对比或优势高亮指示线布局，传达更高品质、更人性化的产品体验。'
  },
  {
    name: 'A+模块6 · 多场景全天候适用横幅',
    prompt:
      '21:9超宽三联画风格亚马逊A+多场景横幅。在同一超宽画幅中以干净现代的三分屏构图展示参考图产品在三种不同日常场景下的协调表现，色调统一高级，产品主体保持一致。'
  },
  {
    name: 'A+模块7 · 尺寸规格与包装清单横幅',
    prompt:
      '21:9超宽亚马逊A+参数规格横幅。左侧为参考图产品的干净正面立体棚拍图并附清晰几何尺寸引导线，右侧为极简现代的参数规格表格区与配件清单视觉留白，专业严谨的商业工业设计感。'
  },
  {
    name: 'A+模块8 · 品牌理念与品质承诺收尾横幅',
    prompt:
      '21:9超宽亚马逊A+品牌故事收尾横幅。参考图产品优雅陈列于质感展台之上，柔和高级轮廓光与舒展留白空间，搭配简洁英文品质承诺徽章与品牌格调排版，营造值得信赖的国际品牌形象。'
  }
];
</script>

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
  LayoutTemplate,
  Loader2,
  Lock,
  Pencil,
  Play,
  Plus,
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

const MAX_APLUS_MODULES = 8;
const FIXED_APLUS_RATIO = '21:9';
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

interface AplusModuleState {
  uid: string;
  name: string;
  prompt: string;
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

let moduleSeq = 0;
function createModuleState(preset: SuiteTemplateSlot, idx: number): AplusModuleState {
  return {
    uid: `aplus-mod-${Date.now()}-${++moduleSeq}-${idx}`,
    name: preset.name || `A+模块 #${idx + 1}`,
    prompt: preset.prompt || '',
    modelId: selectedModelId.value || '',
    isCustomModel: false,
    resolution: globalResolution.value || '1K',
    isCustomResolution: false,
    outputFormat: globalOutputFormat.value || 'png',
    isCustomFormat: false,
    optimizing: false,
    submitting: false,
    lastJobId: '',
    jobHistoryIds: [],
    activeHistoryIndex: 0
  };
}

const sourceImageUrl = ref<string>('');
const uploadingSource = ref<boolean>(false);
const isDraggingSource = ref<boolean>(false);
const sourceFileInputRef = ref<HTMLInputElement | null>(null);

// Product Persona / Profile Document state (1 Product Image + 1 Product Persona -> 1-Click Generate A+)
const productDocName = ref<string>('');
const productProfileText = ref<string>('');
const uploadingDoc = ref<boolean>(false);
const isDraggingDoc = ref<boolean>(false);
const docFileInputRef = ref<HTMLInputElement | null>(null);

const selectedModelId = ref<string>('');
const globalResolution = ref<string>('1K');
const globalOutputFormat = ref<string>('png');
const submittingAll = ref<boolean>(false);

const activeTemplateId = ref<string>('');
const savingCurrentTemplate = ref<boolean>(false);

const reloadTokens = reactive<Record<string, number>>({});
const imgLoadFailed = reactive<Record<string, boolean>>({});

// Template Modal State (Create new / Edit existing A+ modules)
const templateModalOpen = ref<boolean>(false);
const editingTemplateId = ref<string | null>(null);
const savingModalTemplate = ref<boolean>(false);
const templateForm = reactive({
  name: '',
  badge: 'A+模板',
  category: '通用爆款',
  description: '',
  aplus_slots: DEFAULT_APLUS_MODULES.map((s) => ({ ...s }))
});

// Initialize up to 8 A+ modules (default 8, user can remove down to 1 or add up to 8)
const modules = ref<AplusModuleState[]>(
  DEFAULT_APLUS_MODULES.map((preset, idx) => createModuleState(preset, idx))
);

// Only image models that support 21:9 (all 9 SCAPI models & demo model support 21:9)
const imageModels = computed(() =>
  props.models.filter(
    (m) =>
      m.is_enabled &&
      m.media_type === 'image' &&
      (!m.capabilities?.aspectRatios?.length || m.capabilities.aspectRatios.includes(FIXED_APLUS_RATIO))
  )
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

const aplusCapableTemplates = computed(() =>
  props.templates.filter((t) => t.template_type === 'aplus')
);

const activeTemplate = computed(
  () => aplusCapableTemplates.value.find((t) => t.id === activeTemplateId.value) || null
);

function getModuleModel(mod: AplusModuleState): StudioModel | undefined {
  return imageModels.value.find((m) => m.id === (mod.modelId || selectedModelId.value)) || currentGlobalModel.value;
}

function getModuleResolutions(mod: AplusModuleState): string[] {
  const list = getModuleModel(mod)?.capabilities?.resolutions;
  return list && list.length > 0 ? list : ['1K'];
}

function getModuleFormats(mod: AplusModuleState): string[] {
  const list = (getModuleModel(mod)?.capabilities?.formats || []).filter((f) => f !== 'auto');
  return list.length > 0 ? list : ['png'];
}

function getModuleFormatLabel(mod: AplusModuleState, fmt: string): string {
  return getModuleModel(mod)?.capabilities?.formatLabels?.[fmt] || FORMAT_LABELS[fmt] || fmt.toUpperCase();
}

function syncModuleParamsWithModel(mod: AplusModuleState) {
  const model = getModuleModel(mod);
  const cap = model?.capabilities;
  if (!cap) return;
  const resList = cap.resolutions?.length ? cap.resolutions : ['1K'];
  if (!resList.includes(mod.resolution)) {
    mod.resolution = cap.defaultResolution || resList[0] || '1K';
  }
  const cleanFormats = (cap.formats || []).filter((f) => f !== 'auto');
  if (cleanFormats.length && !cleanFormats.includes(mod.outputFormat)) {
    const preferred = cap.defaultFormat && cap.defaultFormat !== 'auto' ? cap.defaultFormat : cleanFormats[0];
    mod.outputFormat = preferred || 'png';
  }
}

watch(
  imageModels,
  (list) => {
    if (!list.some((m) => m.id === selectedModelId.value)) {
      selectedModelId.value = list[0]?.id || '';
    }
    for (const mod of modules.value) {
      if (!mod.modelId || !list.some((m) => m.id === mod.modelId)) {
        mod.modelId = selectedModelId.value;
        syncModuleParamsWithModel(mod);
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
  for (const mod of modules.value) {
    if (!mod.isCustomModel) {
      mod.modelId = nextId;
      syncModuleParamsWithModel(mod);
    }
  }
});

watch(globalResolution, (nextRes) => {
  for (const mod of modules.value) {
    if (!mod.isCustomResolution && getModuleResolutions(mod).includes(nextRes)) {
      mod.resolution = nextRes;
    }
  }
});

watch(globalOutputFormat, (nextFmt) => {
  for (const mod of modules.value) {
    if (!mod.isCustomFormat && getModuleFormats(mod).includes(nextFmt)) {
      mod.outputFormat = nextFmt;
    }
  }
});

const hasInitializedTemplate = ref(false);
watch(
  aplusCapableTemplates,
  (list) => {
    if (!hasInitializedTemplate.value && list.length > 0) {
      const firstWithAplus = list.find((t) => t.aplus_slots && t.aplus_slots.length > 0) || list[0];
      hasInitializedTemplate.value = true;
      activeTemplateId.value = firstWithAplus.id;
      applyTemplateSilently(firstWithAplus);
    }
  },
  { immediate: true }
);

function getModuleCredits(mod: AplusModuleState): number {
  return getModelUnitCredits(getModuleModel(mod), mod.resolution || globalResolution.value);
}

const totalBatchCredits = computed(() =>
  modules.value.reduce((sum, m) => sum + (m.prompt.trim() ? getModuleCredits(m) : 0), 0)
);

const readyModulesCount = computed(() => modules.value.filter((m) => m.prompt.trim().length > 0).length);

const canGenerateAll = computed(
  () =>
    Boolean(sourceImageUrl.value) &&
    Boolean(productProfileText.value.trim()) &&
    readyModulesCount.value > 0 &&
    Boolean(selectedModelId.value)
);

const succeededCount = computed(
  () => modules.value.filter((m) => getModuleJob(m)?.status === 'succeeded').length
);

// Add / Remove A+ Modules (1 to 8 modules)
function addModule() {
  if (modules.value.length >= MAX_APLUS_MODULES) {
    emit('notify', { type: 'info', message: `最多支持 ${MAX_APLUS_MODULES} 个 A+ 模块` });
    return;
  }
  const idx = modules.value.length;
  const fallback = DEFAULT_APLUS_MODULES[idx] || {
    name: `A+模块${idx + 1} · 自定义品牌展示横幅`,
    prompt: ''
  };
  const nextMod = createModuleState(fallback, idx);
  syncModuleParamsWithModel(nextMod);
  modules.value = [...modules.value, nextMod];
}

function removeModule(idx: number) {
  if (modules.value.length <= 1) {
    emit('notify', { type: 'info', message: '至少保留 1 个 A+ 生图模块' });
    return;
  }
  modules.value = modules.value.filter((_, i) => i !== idx);
}

// Per-module parameter setters
function onModuleModelChange(mod: AplusModuleState, nextModelId: string) {
  mod.modelId = nextModelId;
  mod.isCustomModel = nextModelId !== selectedModelId.value;
  syncModuleParamsWithModel(mod);
}

function setModuleResolution(mod: AplusModuleState, res: string) {
  mod.resolution = res;
  mod.isCustomResolution = res !== globalResolution.value;
}

function setModuleFormat(mod: AplusModuleState, fmt: string) {
  mod.outputFormat = fmt;
  mod.isCustomFormat = fmt !== globalOutputFormat.value;
}

function isModuleCustomized(mod: AplusModuleState): boolean {
  return mod.isCustomModel || mod.isCustomResolution || mod.isCustomFormat;
}

function resetModuleConfig(mod: AplusModuleState) {
  mod.modelId = selectedModelId.value;
  mod.isCustomModel = false;
  mod.resolution = globalResolution.value;
  mod.isCustomResolution = false;
  mod.outputFormat = globalOutputFormat.value;
  mod.isCustomFormat = false;
  syncModuleParamsWithModel(mod);
}

function syncGlobalParamsToAllModules() {
  for (const mod of modules.value) {
    resetModuleConfig(mod);
  }
  emit('notify', {
    type: 'info',
    message: `已将全局模型、生成像素与格式同步至全部 ${modules.value.length} 个 A+ 模块`
  });
}

// Product Photo Upload
async function uploadSourceImage(file: File) {
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '请上传有效的图片文件（PNG / JPG / WEBP 等）' });
    return;
  }
  uploadingSource.value = true;
  try {
    const res = await api.uploadReferenceImage(file);
    sourceImageUrl.value = res.url;
    emit('notify', { type: 'success', message: '自有产品照片上传成功，可一键生成 21:9 全套 A+ 横幅！' });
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
【品牌故事与 21:9 A+ 视觉调性要求】：`;

function downloadPersonaDocTemplate() {
  const blob = new Blob([`\uFEFF${PERSONA_TEMPLATE_TEXT}\n`], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '闪电空间_A+产品画像填写模板.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  emit('notify', { type: 'info', message: '已下载《A+产品画像填写模板.txt》，填写产品卖点与基本信息后上传即可' });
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

function buildFusedPrompt(modPrompt: string, modName: string): string {
  const cleanMod = modPrompt.trim();
  const cleanProfile = productProfileText.value.trim();
  if (!cleanProfile) return cleanMod;
  const excerpt = cleanProfile.slice(0, 2400);
  return [
    `【21:9 亚马逊品牌 A+ 详情页模块：${modName}】`,
    `1. 产品主体锁定：必须严格以客户上传的参考产品图片为唯一产品主体，100%还原产品真实外观、结构轮廓、配色、材质细节与比例，严禁篡改产品造型。`,
    `2. 模板 21:9 宽幅构图与视觉要求：${cleanMod}`,
    `3. 客户产品画像（请准确提取以下产品基本信息、规格参数、核心卖点与品牌定位，自然融入本张 21:9 A+ 横幅的场景氛围、技术标注或高转化品牌卖点文案中）：`,
    excerpt
  ]
    .join('\n')
    .slice(0, 5800);
}

// Template Functions
function resolveTemplateAplusSlots(tpl: SuiteTemplate): SuiteTemplateSlot[] {
  if (tpl.aplus_slots && tpl.aplus_slots.length > 0) {
    return tpl.aplus_slots.slice(0, MAX_APLUS_MODULES);
  }
  // Graceful fallback if user applies a template that only had main-image slots defined: adapt to 21:9 A+ prompts
  return (tpl.slots || DEFAULT_APLUS_MODULES).slice(0, MAX_APLUS_MODULES).map((s, idx) => ({
    name: s.name.startsWith('A+') ? s.name : `A+模块${idx + 1} · ${s.name.replace(/^主图\s*·\s*|^附图\d+\s*·\s*/, '')}`,
    prompt: s.prompt ? `21:9超宽亚马逊高级A+详情页横幅构图。${s.prompt}` : ''
  }));
}

function applyTemplateSilently(tpl: SuiteTemplate) {
  activeTemplateId.value = tpl.id;
  const targetSlots = resolveTemplateAplusSlots(tpl);
  const nextCount = Math.max(1, Math.min(MAX_APLUS_MODULES, targetSlots.length));

  const nextModules: AplusModuleState[] = [];
  for (let i = 0; i < nextCount; i++) {
    const existing = modules.value[i];
    const slotData = targetSlots[i] || { name: `A+模块 #${i + 1}`, prompt: '' };
    if (existing) {
      existing.name = slotData.name || `A+模块 #${i + 1}`;
      existing.prompt = slotData.prompt || '';
      nextModules.push(existing);
    } else {
      const created = createModuleState(slotData, i);
      syncModuleParamsWithModel(created);
      nextModules.push(created);
    }
  }
  modules.value = nextModules;
}

function applyTemplate(tpl: SuiteTemplate) {
  applyTemplateSilently(tpl);
  emit('notify', {
    type: 'success',
    message: `已应用 A+ 模板「${tpl.name}」（共 ${modules.value.length} 个 21:9 模块）`
  });
}

function openCreateTemplateModal() {
  editingTemplateId.value = null;
  templateForm.name = '';
  templateForm.badge = 'A+模板';
  templateForm.category = '通用爆款';
  templateForm.description = '';
  templateForm.aplus_slots = modules.value.map((m, i) => ({
    name: m.name.trim() || `A+模块 #${i + 1}`,
    prompt: m.prompt
  }));
  templateModalOpen.value = true;
}

function openEditTemplateModal(tpl: SuiteTemplate) {
  editingTemplateId.value = tpl.id;
  templateForm.name = tpl.name;
  templateForm.badge = tpl.badge || 'A+模板';
  templateForm.category = tpl.category || '通用爆款';
  templateForm.description = tpl.description || '';
  const resolved = resolveTemplateAplusSlots(tpl);
  templateForm.aplus_slots = resolved.map((s, i) => ({
    name: s.name || `A+模块 #${i + 1}`,
    prompt: s.prompt || ''
  }));
  templateModalOpen.value = true;
}

function addModalSlot() {
  if (templateForm.aplus_slots.length >= MAX_APLUS_MODULES) return;
  const idx = templateForm.aplus_slots.length;
  templateForm.aplus_slots.push({
    name: DEFAULT_APLUS_MODULES[idx]?.name || `A+模块 #${idx + 1}`,
    prompt: DEFAULT_APLUS_MODULES[idx]?.prompt || ''
  });
}

function removeModalSlot(idx: number) {
  if (templateForm.aplus_slots.length <= 1) return;
  templateForm.aplus_slots.splice(idx, 1);
}

async function handleSaveCurrentToActiveTemplate() {
  const current = activeTemplate.value;
  if (current?.is_locked) {
    emit('notify', { type: 'info', message: '该模板为官方锁定模板，不可修改；如需自定义请点击「创建模板」新建个人模板' });
    return;
  }
  if (!current || !current.can_edit) {
    openCreateTemplateModal();
    if (current) {
      templateForm.name = `${current.name}（我的A+版）`;
      templateForm.category = current.category || '通用爆款';
      templateForm.description = current.description || '';
    }
    return;
  }

  savingCurrentTemplate.value = true;
  try {
    const payloadSlots = modules.value.map((m, idx) => ({
      name: m.name.trim() || `A+模块 #${idx + 1}`,
      prompt: m.prompt.trim()
    }));
    await api.updateSuiteTemplate(current.id, { aplus_slots: payloadSlots });
    emit('refreshTemplates');
    emit('notify', {
      type: 'success',
      message: `已将当前 ${payloadSlots.length} 个 A+ 模块提示词保存到模板「${current.name}」`
    });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存 A+ 模板失败' });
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
      const targetTpl = props.templates.find((t) => t.id === editingTemplateId.value);
      if (targetTpl && !targetTpl.can_edit) {
        // Clone as user's own template when a regular user customizes a system preset
        const res = await api.createSuiteTemplate({
          name: cleanName === targetTpl.name ? `${cleanName}（自定义）` : cleanName,
          template_type: 'aplus',
          badge: templateForm.badge.trim() || '我的 A+ 模板',
          category: templateForm.category.trim() || '通用爆款',
          description: templateForm.description.trim(),
          slots: [],
          aplus_slots: templateForm.aplus_slots
        });
        activeTemplateId.value = res.template.id;
        emit('refreshTemplates');
        emit('notify', { type: 'success', message: `已另存为您的专属 A+ 模板「${res.template.name}」` });
      } else {
        const res = await api.updateSuiteTemplate(editingTemplateId.value, {
          name: cleanName,
          template_type: 'aplus',
          badge: templateForm.badge.trim(),
          category: templateForm.category.trim(),
          description: templateForm.description.trim(),
          aplus_slots: templateForm.aplus_slots
        });
        activeTemplateId.value = res.template.id;
        emit('refreshTemplates');
        emit('notify', { type: 'success', message: `A+ 模板「${res.template.name}」已更新` });
      }
    } else {
      const res = await api.createSuiteTemplate({
        name: cleanName,
        template_type: 'aplus',
        badge: templateForm.badge.trim() || '我的 A+ 模板',
        category: templateForm.category.trim() || '通用爆款',
        description: templateForm.description.trim(),
        aplus_slots: templateForm.aplus_slots
      });
      activeTemplateId.value = res.template.id;
      emit('refreshTemplates');
      emit('notify', { type: 'success', message: `新 A+ 模板「${res.template.name}」已创建并同步至模板库` });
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
      activeTemplateId.value = aplusCapableTemplates.value.find((t) => t.id !== tpl.id)?.id || '';
    }
    emit('refreshTemplates');
    emit('notify', { type: 'success', message: `已删除模板「${tpl.name}」` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '删除模板失败' });
  }
}

// AI Prompt Polish
async function optimizeModulePrompt(mod: AplusModuleState) {
  if (!mod.prompt.trim()) {
    emit('notify', { type: 'info', message: '请先输入简短思路再点击 AI 润色' });
    return;
  }
  mod.optimizing = true;
  try {
    const res = await api.optimizePrompt({
      prompt: mod.prompt,
      media_type: 'image',
      provider_id: getModuleModel(mod)?.provider_id
    });
    mod.prompt = res.optimizedPrompt;
    emit('notify', { type: 'success', message: `模块「${mod.name}」提示词润色完成` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '润色失败' });
  } finally {
    mod.optimizing = false;
  }
}

// Job History Lookup per module
function getModuleHistoryJobs(mod: AplusModuleState): GenerationItem[] {
  const ids =
    mod.jobHistoryIds && mod.jobHistoryIds.length > 0
      ? mod.jobHistoryIds
      : mod.lastJobId
        ? [mod.lastJobId]
        : [];
  const resolved: GenerationItem[] = [];
  for (const id of ids) {
    const found = props.generations.find((g) => g.id === id);
    if (found) resolved.push(found);
  }
  return resolved;
}

function getModuleJob(mod: AplusModuleState): GenerationItem | undefined {
  const history = getModuleHistoryJobs(mod);
  if (history.length === 0) return undefined;
  const idx = Math.min(Math.max(0, mod.activeHistoryIndex || 0), history.length - 1);
  return history[idx];
}

function getModulePreviousSucceededJob(mod: AplusModuleState): GenerationItem | undefined {
  const history = getModuleHistoryJobs(mod);
  return history.slice(1).find((g) => g.status === 'succeeded');
}

function selectModuleHistoryIndex(mod: AplusModuleState, idx: number) {
  mod.activeHistoryIndex = idx;
}

function mediaSrc(item?: GenerationItem) {
  if (!item?.output_url) return '';
  const sep = item.output_url.includes('?') ? '&' : '?';
  const r = reloadTokens[item.id] ? `&reload=${reloadTokens[item.id]}` : '';
  return `${item.output_url}${sep}v=${encodeURIComponent(item.updated_at || item.id)}${r}`;
}

function reloadModuleImage(item?: GenerationItem) {
  if (!item) return;
  imgLoadFailed[item.id] = false;
  reloadTokens[item.id] = Date.now();
  emit('notify', { type: 'info', message: '正在重新读取 A+ 图片...' });
}

function downloadItem(item: GenerationItem) {
  if (!item.output_url) return;
  const a = document.createElement('a');
  a.href = item.output_url;
  const ext = item.output_url.split('.').pop() || 'png';
  a.download = `aplus-21x9-${item.id}.${ext}`;
  a.click();
}

// Single Module Generate (Fixed 21:9)
function generateSingleModule(mod: AplusModuleState, idx: number) {
  if (!sourceImageUrl.value) {
    emit('notify', { type: 'error', message: '请先在左侧上传 1 张自有产品照片' });
    return;
  }
  if (!productProfileText.value.trim()) {
    emit('notify', { type: 'error', message: '请先在左侧上传 1 份产品画像文档（或填写产品画像内容）' });
    return;
  }
  const modModelId = mod.modelId || selectedModelId.value;
  if (!modModelId) {
    emit('notify', { type: 'error', message: '请先选择生图模型' });
    return;
  }
  const cleanPrompt = mod.prompt.trim();
  if (!cleanPrompt) {
    emit('notify', { type: 'error', message: `模块「${mod.name}」的提示词不能为空` });
    return;
  }

  mod.submitting = true;
  const idem = `aplus-${mod.uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  emit(
    'createJob',
    {
      mode: 'aplus',
      model_id: modModelId,
      prompt: buildFusedPrompt(cleanPrompt, mod.name),
      aspect_ratio: FIXED_APLUS_RATIO,
      resolution: mod.resolution || globalResolution.value,
      output_format: mod.outputFormat || globalOutputFormat.value,
      count: 1,
      main_image_url: sourceImageUrl.value,
      reference_images: [],
      extra_params: { slot_name: mod.name, slot_index: idx + 1 },
      idempotency_key: idem
    },
    (created) => {
      mod.lastJobId = created.id;
      mod.jobHistoryIds = [created.id, ...mod.jobHistoryIds.filter((id) => id !== created.id)].slice(0, 3);
      mod.activeHistoryIndex = 0;
    }
  );

  setTimeout(() => {
    mod.submitting = false;
  }, 400);
}

// Generate All Active A+ Modules (Fixed 21:9)
function generateAllModules() {
  if (!sourceImageUrl.value) {
    emit('notify', { type: 'error', message: '请先上传 1 张自有产品照片' });
    return;
  }
  if (!productProfileText.value.trim()) {
    emit('notify', { type: 'error', message: '请先上传 1 份产品画像文档（或填写产品画像内容）' });
    return;
  }
  const runnable = modules.value
    .map((m, idx) => ({ mod: m, idx }))
    .filter(({ mod }) => mod.prompt.trim().length > 0);

  if (runnable.length === 0) {
    emit('notify', { type: 'error', message: '请至少为一个 A+ 模块填写提示词或应用模板' });
    return;
  }

  submittingAll.value = true;
  const batchStamp = Date.now();
  for (const { mod, idx } of runnable) {
    const modModelId = mod.modelId || selectedModelId.value;
    if (!modModelId) continue;
    const idem = `aplus-all-${batchStamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
    emit(
      'createJob',
      {
        mode: 'aplus',
        model_id: modModelId,
        prompt: buildFusedPrompt(mod.prompt, mod.name),
        aspect_ratio: FIXED_APLUS_RATIO,
        resolution: mod.resolution || globalResolution.value,
        output_format: mod.outputFormat || globalOutputFormat.value,
        count: 1,
        main_image_url: sourceImageUrl.value,
        reference_images: [],
        extra_params: { slot_name: mod.name, slot_index: idx + 1 },
        idempotency_key: idem
      },
      (created) => {
        mod.lastJobId = created.id;
        mod.jobHistoryIds = [created.id, ...mod.jobHistoryIds.filter((id) => id !== created.id)].slice(0, 3);
        mod.activeHistoryIndex = 0;
      }
    );
  }

  emit('notify', {
    type: 'success',
    message: `已一键提交 ${runnable.length} 个 21:9 A+ 横幅生成任务，正在并发渲染...`
  });

  setTimeout(() => {
    submittingAll.value = false;
  }, 500);
}

function setSourceImage(url: string) {
  if (url) sourceImageUrl.value = url;
}

function loadFromGeneration(item: GenerationItem) {
  if (item.main_image_url) sourceImageUrl.value = item.main_image_url;
  const rawIdx = Number(item.extra_params?.slot_index || 1) - 1;
  const targetIdx = rawIdx >= 0 && rawIdx < modules.value.length ? rawIdx : 0;
  const target = modules.value[targetIdx];
  if (target) {
    if (item.extra_params?.slot_name) target.name = String(item.extra_params.slot_name);
    if (item.prompt) target.prompt = item.prompt;
    if (item.model_id && imageModels.value.some((m) => m.id === item.model_id)) {
      target.modelId = item.model_id;
      target.isCustomModel = item.model_id !== selectedModelId.value;
    }
    if (item.resolution) target.resolution = item.resolution;
    if (item.output_format) target.outputFormat = item.output_format;
  }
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
      generateAllModules();
    } else {
      emit('notify', {
        type: 'info',
        message: 'A+ 模板提示词已载入对应模块，请上传自有产品照片与产品画像文档后点击「一键生成 A+」'
      });
    }
  }
}

defineExpose({ loadFromGeneration, setSourceImage, applyExternalAsset });
</script>

<template>
  <div class="studio-dot-canvas flex flex-1 flex-col overflow-hidden bg-slate-100/45 transition-colors duration-200 dark:bg-[#080b12]">
    <!-- Top A+ Header & Global Controls -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/88 px-4 py-2.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0d111c]/90 lg:px-5"
    >
      <div class="flex flex-wrap items-center gap-3">
        <!-- Title + 21:9 Badge -->
        <div class="flex items-center gap-2.5">
          <div class="flex h-8.5 w-8.5 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xs">
            <LayoutTemplate class="h-4.5 w-4.5" />
          </div>
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">一套A+ · 品牌详情页横幅</h2>
              <span class="inline-flex items-center gap-1 rounded-full border border-indigo-300/90 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-200">
                <Lock class="h-2.5 w-2.5" />
                <span>固定输出 21:9 超宽横幅</span>
              </span>
            </div>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              1 张自有产品图片 + 1 份产品画像文档 → 固定 21:9 最多 8 个模块，一键生成品牌级 A+ 详情横幅
            </p>
          </div>
        </div>

        <!-- Global Model & Pixel Resolution Selectors -->
        <div class="flex flex-wrap items-center gap-2">
          <select
            v-model="selectedModelId"
            class="max-w-[215px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition focus:border-indigo-500 dark:border-white/[0.1] dark:bg-[#141926] dark:text-slate-100"
          >
            <option v-for="m in imageModels" :key="m.id" :value="m.id">
              全局模型：{{ m.display_name }}
            </option>
          </select>

          <div class="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1 dark:border-white/[0.09] dark:bg-[#141926]">
            <span class="text-[11px] text-slate-500 dark:text-slate-400">全局像素:</span>
            <button
              v-for="res in globalResolutions"
              :key="res"
              type="button"
              @click="globalResolution = res"
              class="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition"
              :class="
                globalResolution === res
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              "
            >
              {{ res }}
            </button>
          </div>

          <div class="hidden items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1 dark:border-white/[0.09] dark:bg-[#141926] xl:flex">
            <span class="text-[11px] text-slate-500 dark:text-slate-400">格式:</span>
            <button
              v-for="fmt in globalFormats"
              :key="fmt"
              type="button"
              @click="globalOutputFormat = fmt"
              class="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition"
              :class="
                globalOutputFormat === fmt
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              "
            >
              {{ fmt.toUpperCase() }}
            </button>
          </div>

          <button
            type="button"
            @click="syncGlobalParamsToAllModules"
            title="将全局模型、生成像素与格式一键应用到全部 A+ 模块"
            class="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-400 hover:text-indigo-700 dark:border-white/[0.1] dark:bg-[#141926] dark:text-slate-200 dark:hover:border-indigo-400/50"
          >
            <RotateCcw class="h-3 w-3" />
            <span class="hidden sm:inline">同步全部模块</span>
          </button>
        </div>
      </div>

      <!-- Right Action Buttons -->
      <div class="flex flex-wrap items-center gap-2.5">
        <span
          v-if="modules.length < MAX_APLUS_MODULES"
          class="inline-flex"
        >
          <button
            type="button"
            @click="addModule"
            class="flex items-center gap-1 rounded-xl border border-dashed border-indigo-400 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-200"
          >
            <Plus class="h-3.5 w-3.5" />
            <span>添加模块 ({{ modules.length }}/{{ MAX_APLUS_MODULES }})</span>
          </button>
        </span>

        <span
          class="inline-flex items-center gap-1 rounded-xl border border-amber-200/90 bg-amber-50/90 px-2.5 py-1.5 font-mono text-xs font-semibold text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200"
        >
          <Coins class="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
          <span>总计 {{ totalBatchCredits }} 积分</span>
        </span>

        <button
          type="button"
          :disabled="!canGenerateAll || submittingAll"
          @click="generateAllModules"
          class="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-5 py-2 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Loader2 v-if="submittingAll" class="h-3.5 w-3.5 animate-spin" />
          <Layers v-else class="h-3.5 w-3.5" />
          <span>
            一键生成 A+ ({{ readyModulesCount }} 张 · 21:9)
          </span>
        </button>
      </div>
    </div>

    <!-- Missing API Key Banner -->
    <div
      v-if="currentGlobalModel && currentGlobalModel.provider_type !== 'mock' && !currentGlobalModel.provider_has_key"
      class="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <div class="flex items-center gap-2">
        <AlertTriangle class="h-4 w-4 shrink-0" />
        <span>
          {{
            props.isAdmin
              ? `当前全局模型「${currentGlobalModel.display_name}」所属中转站尚未配置 API Key，请先配置或切换模型。`
              : `当前全局模型「${currentGlobalModel.display_name}」暂未完成服务端密钥配置，请联系管理员或切换其他模型。`
          }}
        </span>
      </div>
      <button v-if="props.isAdmin" type="button" @click="emit('openSettings')" class="shrink-0 font-semibold underline">
        立即配置
      </button>
    </div>

    <!-- Main Body -->
    <div class="flex-1 overflow-y-auto p-4 lg:p-6">
      <div class="mx-auto grid max-w-[1720px] grid-cols-1 gap-6 lg:grid-cols-12">
        <!-- LEFT SIDEBAR (3 cols): Applied A+ Template + Product Photo + Product Persona Doc + A+ Template Manager -->
        <div class="space-y-4 lg:col-span-3">
          <!-- Applied A+ Template Banner -->
          <div class="rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/90 via-white to-cyan-50/60 p-3.5 shadow-xs dark:border-indigo-400/25 dark:from-indigo-500/[0.12] dark:via-[#111520] dark:to-[#111520]">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                当前 A+ 模板（固定 21:9）
              </span>
              <button
                type="button"
                @click="emit('goLibrary')"
                class="rounded-lg bg-indigo-500/20 px-2 py-0.5 text-[11px] font-bold text-indigo-900 transition hover:bg-indigo-600 hover:text-white dark:text-indigo-200 dark:hover:bg-indigo-600 dark:hover:text-white"
              >
                去模板库换模板 →
              </button>
            </div>
            <div class="mt-1 truncate text-xs font-extrabold text-slate-900 dark:text-white">
              {{ activeTemplate ? activeTemplate.name : '默认 21:9 品牌故事 A+ 模板' }}
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span
                class="rounded-md px-1.5 py-0.5 font-semibold"
                :class="
                  sourceImageUrl
                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                    : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400'
                "
              >
                {{ sourceImageUrl ? '✓ 产品图已就绪' : '① 待上传产品图' }}
              </span>
              <span
                class="rounded-md px-1.5 py-0.5 font-semibold"
                :class="
                  productProfileText.trim()
                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                    : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400'
                "
              >
                {{ productProfileText.trim() ? '✓ 产品画像已就绪' : '② 待上传产品画像' }}
              </span>
            </div>
          </div>

          <!-- Step 1: Upload Own Product Photo -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                  1
                </span>
                <h3 class="text-xs font-semibold text-slate-900 dark:text-white">上传自有产品照片</h3>
                <span class="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  产品主体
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
              <img :src="sourceImageUrl" alt="自有产品图" class="aspect-square w-full object-contain" />
              <span class="absolute left-2.5 top-2.5 rounded-md bg-indigo-600/90 px-2 py-0.5 text-[10px] font-medium text-white shadow-xs">
                自有产品图
              </span>
              <div class="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 opacity-0 transition group-hover:opacity-100">
                <button
                  type="button"
                  @click="emit('openBrush', { url: sourceImageUrl, title: 'A+自有产品图' })"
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
                  更换产品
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
              <Loader2 v-if="uploadingSource" class="h-7 w-7 animate-spin text-indigo-600" />
              <Upload v-else class="h-7 w-7 text-indigo-600 dark:text-indigo-400" />
              <div class="text-xs font-semibold">
                {{ uploadingSource ? '正在上传产品照片...' : '点击或拖拽上传自有产品照片' }}
              </div>
              <p class="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                上传自有产品后，自动锁定产品外观生成最多 8 张 21:9 亚马逊高级 A+ 详情横幅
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
                  @click="sourceImageUrl = d.url; emit('notify', { type: 'success', message: `已选用画笔草稿「${d.title}」作为 A+ 产品图` })"
                  class="flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-1 pr-2 text-[10px] font-medium text-slate-800 hover:border-amber-400 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-slate-200"
                >
                  <img :src="d.url" :alt="d.title" class="h-6 w-6 rounded object-cover" />
                  <span class="max-w-[75px] truncate">{{ d.title }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Step 2: Upload Product Persona Document -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-2 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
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
                  class="flex items-center gap-1 font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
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
                    ? 'border-indigo-300 bg-indigo-50/50 text-indigo-800 dark:border-indigo-400/35 dark:bg-indigo-500/10 dark:text-indigo-200'
                    : 'border-slate-300/90 bg-slate-50/70 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-white/[0.14] dark:bg-white/[0.02] dark:text-slate-300'
              "
            >
              <Loader2 v-if="uploadingDoc" class="h-4.5 w-4.5 shrink-0 animate-spin text-indigo-600" />
              <FileText v-else class="h-4.5 w-4.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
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
                <span>产品画像预览与补充（一键生成时自动写入全部 21:9 A+ 模块）</span>
                <span class="font-mono">{{ productProfileText.length }} 字</span>
              </div>
              <textarea
                v-model="productProfileText"
                rows="5"
                placeholder="上传产品画像文档后自动填充，也可直接填写：产品名称、材质/尺寸/规格等基本信息、核心卖点、适用人群与品牌故事..."
                class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-[11px] leading-relaxed text-slate-800 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#161e31]"
              />
            </div>
          </div>

          <!-- Step 3: A+ Templates Manager -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <Bookmark class="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h4 class="text-xs font-bold text-slate-900 dark:text-white">A+ 模板（21:9 · 最多8模块）</h4>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  :disabled="savingCurrentTemplate"
                  @click="handleSaveCurrentToActiveTemplate"
                  class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:border-indigo-400 hover:text-indigo-700 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200"
                >
                  <Save class="h-3 w-3" />
                  <span>保存模板</span>
                </button>
                <button
                  type="button"
                  @click="openCreateTemplateModal"
                  class="flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-500"
                >
                  <FilePlus2 class="h-3 w-3" />
                  <span>创建模板</span>
                </button>
              </div>
            </div>

            <div class="max-h-[420px] space-y-2 overflow-y-auto pr-0.5">
              <div
                v-for="tpl in aplusCapableTemplates"
                :key="tpl.id"
                class="rounded-xl border p-3 transition"
                :class="
                  activeTemplateId === tpl.id
                    ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-400/40 dark:border-indigo-400/70 dark:bg-indigo-500/15'
                    : 'border-slate-200/90 bg-slate-50/60 hover:border-indigo-300 dark:border-white/[0.08] dark:bg-[#151a28]'
                "
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {{ tpl.name }}
                      </span>
                      <span
                        v-if="tpl.badge"
                        class="rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
                        :class="
                          tpl.is_system
                            ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200'
                        "
                      >
                        {{ tpl.badge }}
                      </span>
                    </div>
                    <p v-if="tpl.description" class="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {{ tpl.description }}
                    </p>
                  </div>
                </div>

                <div class="mt-2.5 flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    @click="applyTemplate(tpl)"
                    class="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition"
                    :class="
                      activeTemplateId === tpl.id
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'bg-white text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50 dark:bg-white/[0.07] dark:text-indigo-300 dark:ring-white/[0.1]'
                    "
                  >
                    <Check v-if="activeTemplateId === tpl.id" class="h-3 w-3" />
                    <span>{{ activeTemplateId === tpl.id ? '重新应用' : '应用 A+ 模板' }}</span>
                  </button>

                  <div class="flex items-center gap-1">
                    <span
                      v-if="tpl.is_locked"
                      class="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/[0.07] dark:text-slate-400"
                    >
                      官方锁定
                    </span>
                    <button
                      v-else
                      type="button"
                      title="修改此 A+ 模板"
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
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- RIGHT MAIN AREA (9 cols): Up to 8 A+ 21:9 Banner Modules -->
        <div class="space-y-4 lg:col-span-9">
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-slate-50/70 px-4 py-2.5 text-xs dark:border-white/[0.08] dark:bg-[#111520]">
            <div class="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
              <span class="font-semibold text-slate-900 dark:text-white">
                A+ 详情横幅模块（当前 {{ modules.length }} / {{ MAX_APLUS_MODULES }} 个）
              </span>
              <span class="rounded-md bg-indigo-100/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200">
                输出尺寸固定 21:9
              </span>
              <span v-if="succeededCount > 0" class="text-indigo-600 dark:text-indigo-400">
                · 已出图 {{ succeededCount }} / {{ modules.length }} 张
              </span>
            </div>

            <button
              v-if="modules.length < MAX_APLUS_MODULES"
              type="button"
              @click="addModule"
              class="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
            >
              <Plus class="h-3 w-3" />
              <span>新增 A+ 模块</span>
            </button>
          </div>

          <!-- Module Cards List -->
          <div class="space-y-4">
            <div
              v-for="(mod, idx) in modules"
              :key="mod.uid"
              class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition hover:border-indigo-300/80 dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none dark:hover:border-indigo-400/35"
            >
              <div class="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <!-- Left (6 cols): Module Name + Prompt + Model & Pixel Selectors -->
                <div class="flex flex-col justify-between gap-3 xl:col-span-6">
                  <!-- Header: Module Number + Editable Title + AI Polish + Remove -->
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-1 items-center gap-2 min-w-[200px]">
                      <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-600 font-mono text-xs font-bold text-white">
                        {{ idx + 1 }}
                      </span>
                      <div class="relative flex flex-1 items-center">
                        <Pencil class="pointer-events-none absolute left-2.5 h-3 w-3 text-slate-400" />
                        <input
                          v-model="mod.name"
                          type="text"
                          maxlength="48"
                          :placeholder="`A+模块 #${idx + 1} 名称...`"
                          class="w-full rounded-lg border border-slate-200/90 bg-slate-50/80 py-1 pl-7 pr-2.5 text-xs font-bold text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-white/[0.09] dark:bg-[#151b2a] dark:text-white"
                        />
                      </div>
                    </div>

                    <div class="flex items-center gap-1.5">
                      <button
                        type="button"
                        :disabled="mod.optimizing"
                        @click="optimizeModulePrompt(mod)"
                        class="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-600 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300"
                      >
                        <Loader2 v-if="mod.optimizing" class="h-3 w-3 animate-spin" />
                        <Sparkles v-else class="h-3 w-3" />
                        <span>AI 润色</span>
                      </button>
                      <button
                        v-if="modules.length > 1"
                        type="button"
                        title="移除此 A+ 模块"
                        @click="removeModule(idx)"
                        class="rounded-lg border border-slate-200 p-1 text-slate-400 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.08] dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <Trash2 class="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <!-- Prompt Textarea -->
                  <textarea
                    v-model="mod.prompt"
                    rows="3"
                    placeholder="输入该 21:9 A+ 横幅模块的画面构图、场景与英文卖点排版描述..."
                    class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/90 p-3 text-xs leading-relaxed text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-[#171d2d]"
                  />

                  <!-- Per-Module Independent Model & Pixel Resolution & Single Generate -->
                  <div class="space-y-2 border-t border-slate-100 pt-2.5 dark:border-white/[0.06]">
                    <div class="flex flex-wrap items-center gap-2">
                      <div class="flex items-center gap-1">
                        <span class="text-[11px] text-slate-500 dark:text-slate-400">模型:</span>
                        <select
                          :value="mod.modelId || selectedModelId"
                          @change="onModuleModelChange(mod, ($event.target as HTMLSelectElement).value)"
                          class="max-w-[165px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-800 outline-none transition hover:bg-white focus:border-indigo-500 dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200"
                        >
                          <option v-for="m in imageModels" :key="m.id" :value="m.id">
                            {{ m.display_name }}
                          </option>
                        </select>
                      </div>

                      <div class="flex items-center gap-1">
                        <span class="text-[11px] text-slate-500 dark:text-slate-400">像素:</span>
                        <button
                          v-for="res in getModuleResolutions(mod)"
                          :key="res"
                          type="button"
                          @click="setModuleResolution(mod, res)"
                          class="rounded-lg border px-1.5 py-0.5 text-[11px] font-medium transition"
                          :class="
                            mod.resolution === res
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400/60 dark:bg-indigo-500/20 dark:text-indigo-200'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-400'
                          "
                        >
                          {{ res }}
                        </button>
                      </div>

                      <div class="flex items-center gap-1">
                        <span class="text-[11px] text-slate-500 dark:text-slate-400">格式:</span>
                        <select
                          :value="mod.outputFormat"
                          @change="setModuleFormat(mod, ($event.target as HTMLSelectElement).value)"
                          class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-800 outline-none dark:border-white/[0.08] dark:bg-[#141926] dark:text-slate-200"
                        >
                          <option v-for="fmt in getModuleFormats(mod)" :key="fmt" :value="fmt">
                            {{ getModuleFormatLabel(mod, fmt) }}
                          </option>
                        </select>
                      </div>

                      <button
                        v-if="isModuleCustomized(mod)"
                        type="button"
                        @click="resetModuleConfig(mod)"
                        class="ml-auto flex items-center gap-1 rounded-lg border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200"
                      >
                        <RotateCcw class="h-2.5 w-2.5" />
                        <span>跟随全局</span>
                      </button>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-800 dark:border-indigo-400/25 dark:bg-indigo-500/12 dark:text-indigo-200">
                        <Lock class="h-2.5 w-2.5" />
                        <span>尺寸锁定 21:9</span>
                      </span>

                      <div class="flex items-center gap-2">
                        <span class="inline-flex items-center gap-1 rounded-lg border border-amber-200/80 bg-amber-50/85 px-2 py-1 font-mono text-[11px] font-semibold text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200">
                          <Coins class="h-3 w-3 text-amber-600 dark:text-amber-300" />
                          <span>{{ getModuleCredits(mod) === 0 ? '免费' : `${getModuleCredits(mod)} 积分` }}</span>
                        </span>

                        <button
                          type="button"
                          :disabled="!sourceImageUrl || !productProfileText.trim() || mod.submitting || !mod.prompt.trim()"
                          @click="generateSingleModule(mod, idx)"
                          class="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Loader2 v-if="mod.submitting" class="h-3.5 w-3.5 animate-spin" />
                          <Play v-else class="h-3.5 w-3.5 fill-current" />
                          <span>单独生成</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Right (6 cols): Ultra-Wide 21:9 A+ Banner Preview Stage -->
                <div class="flex flex-col justify-between gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.06] xl:col-span-6 xl:border-l xl:border-t-0 xl:pl-4 xl:pt-0">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <div class="flex min-w-0 items-center gap-1.5">
                      <span class="truncate font-semibold text-slate-700 dark:text-slate-200">
                        {{ mod.name || `A+模块 #${idx + 1}` }}
                      </span>
                      <span
                        v-if="getModuleHistoryJobs(mod).length > 1"
                        class="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
                        :class="
                          (mod.activeHistoryIndex || 0) === 0
                            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-500/25 dark:text-amber-200'
                        "
                      >
                        {{ (mod.activeHistoryIndex || 0) === 0 ? '最新' : `前第 ${mod.activeHistoryIndex} 张` }}
                      </span>
                    </div>

                    <span
                      v-if="getModuleJob(mod)?.status === 'succeeded'"
                      class="flex shrink-0 items-center gap-1 text-[10px] font-medium text-indigo-600 dark:text-indigo-400"
                    >
                      <CheckCircle2 class="h-3 w-3" />
                      <span>21:9 已完成</span>
                    </span>
                    <span
                      v-else-if="getModuleJob(mod)?.status === 'running' || getModuleJob(mod)?.status === 'queued'"
                      class="shrink-0 font-mono text-[10px] text-cyan-600 dark:text-cyan-400"
                    >
                      {{ getModuleJob(mod)?.progress || 0 }}%
                    </span>
                    <span v-else class="shrink-0 font-mono text-[10px] text-slate-400">
                      21:9 · {{ mod.resolution }}
                    </span>
                  </div>

                  <!-- 21:9 Wide Banner Viewport -->
                  <div class="relative aspect-[21/9] w-full overflow-hidden rounded-xl">
                    <!-- Queued / Running -->
                    <div
                      v-if="getModuleJob(mod)?.status === 'queued' || getModuleJob(mod)?.status === 'running'"
                      class="relative flex h-full w-full flex-col items-center justify-center rounded-xl border border-indigo-200/80 p-3 text-center dark:border-indigo-400/25"
                      :class="getModulePreviousSucceededJob(mod) ? 'bg-slate-900/75' : 'animate-shimmer'"
                    >
                      <img
                        v-if="getModulePreviousSucceededJob(mod)"
                        :src="mediaSrc(getModulePreviousSucceededJob(mod))"
                        alt="上一张A+"
                        class="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-30 blur-[2px]"
                      />
                      <div class="relative z-10 flex flex-col items-center">
                        <Loader2 class="mb-1.5 h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-300" />
                        <p
                          class="text-[11px] font-medium"
                          :class="getModulePreviousSucceededJob(mod) ? 'text-white' : 'text-slate-700 dark:text-slate-200'"
                        >
                          {{ getModuleJob(mod)?.remote_status || '正在渲染 21:9 A+ 横幅...' }}
                        </p>
                      </div>
                    </div>

                    <!-- Failed -->
                    <div
                      v-else-if="getModuleJob(mod)?.status === 'failed'"
                      class="flex h-full w-full flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-center dark:border-rose-500/30 dark:bg-rose-500/10"
                    >
                      <AlertCircle class="mb-1 h-4.5 w-4.5 text-rose-500" />
                      <p class="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                        生成图片失败请重试，积分已全部返还
                      </p>
                      <p
                        v-if="getModuleJob(mod)?.error_message"
                        class="mt-0.5 line-clamp-1 text-[10px] text-rose-600/80 dark:text-rose-300/80"
                      >
                        {{ getModuleJob(mod)?.error_message }}
                      </p>
                      <button
                        type="button"
                        @click="emit('retry', getModuleJob(mod)!)"
                        class="mt-1.5 flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[10px] font-medium text-slate-700 shadow-xs hover:bg-slate-50 dark:bg-white/[0.08] dark:text-slate-200"
                      >
                        <RefreshCw class="h-3 w-3" />
                        <span>重试</span>
                      </button>
                    </div>

                    <!-- Succeeded -->
                    <div
                      v-else-if="getModuleJob(mod)?.status === 'succeeded'"
                      class="group relative h-full w-full cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/[0.1] dark:bg-[#0b0e16]"
                      @click="emit('preview', getModuleJob(mod)!)"
                    >
                      <div
                        v-if="imgLoadFailed[getModuleJob(mod)!.id]"
                        @click.stop
                        class="flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center"
                      >
                        <ImageOff class="h-5 w-5 text-amber-500" />
                        <span class="text-[11px] font-semibold text-slate-700 dark:text-slate-200">图片读取失败</span>
                        <button
                          type="button"
                          @click.stop="reloadModuleImage(getModuleJob(mod))"
                          class="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-indigo-500"
                        >
                          <RefreshCw class="h-3 w-3" />
                          <span>刷新重读</span>
                        </button>
                      </div>
                      <img
                        v-else
                        :key="`${getModuleJob(mod)!.id}-${reloadTokens[getModuleJob(mod)!.id] || 0}`"
                        :src="mediaSrc(getModuleJob(mod))"
                        :alt="mod.name"
                        @load="imgLoadFailed[getModuleJob(mod)!.id] = false"
                        @error="imgLoadFailed[getModuleJob(mod)!.id] = true"
                        class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                      />
                      <div class="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 opacity-0 transition group-hover:opacity-100">
                        <button
                          type="button"
                          @click.stop="emit('preview', getModuleJob(mod)!)"
                          class="flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur hover:bg-white/30"
                        >
                          <Eye class="h-3 w-3" />
                          <span>大图预览</span>
                        </button>
                        <button
                          type="button"
                          @click.stop="emit('openBrush', { url: getModuleJob(mod)!.output_url, title: mod.name })"
                          class="flex items-center gap-1 rounded-lg bg-amber-500/90 px-2.5 py-1 text-[10px] font-semibold text-slate-950 backdrop-blur hover:bg-amber-400"
                        >
                          <Brush class="h-3 w-3" />
                          <span>画笔</span>
                        </button>
                        <button
                          type="button"
                          @click.stop="reloadModuleImage(getModuleJob(mod))"
                          class="flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur hover:bg-white/30"
                        >
                          <RefreshCw class="h-3 w-3" />
                          <span>刷新</span>
                        </button>
                        <button
                          type="button"
                          @click.stop="downloadItem(getModuleJob(mod)!)"
                          class="flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur hover:bg-white/30"
                        >
                          <Download class="h-3 w-3" />
                          <span>下载</span>
                        </button>
                      </div>
                    </div>

                    <!-- Idle 21:9 Placeholder -->
                    <div
                      v-else
                      class="flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-4 text-center dark:border-white/[0.1] dark:bg-[#0c101a]"
                    >
                      <ImageIcon class="h-5 w-5 text-slate-300 dark:text-slate-600" />
                      <span class="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        21:9 A+ 宽幅横幅预留区
                      </span>
                      <span class="text-[10px] text-slate-400 dark:text-slate-500">
                        {{ sourceImageUrl ? '点击「单独生成」或顶部「一键生成 A+」' : '请先在左侧上传自有产品照片' }}
                      </span>
                    </div>
                  </div>

                  <!-- History Switcher -->
                  <div
                    v-if="getModuleHistoryJobs(mod).length > 1"
                    class="flex items-center gap-1.5 text-[10px]"
                  >
                    <History class="h-3 w-3 text-slate-400" />
                    <button
                      v-for="(hJob, hIdx) in getModuleHistoryJobs(mod)"
                      :key="hJob.id"
                      type="button"
                      @click="selectModuleHistoryIndex(mod, hIdx)"
                      class="rounded-md border px-2 py-0.5 font-medium transition"
                      :class="
                        (mod.activeHistoryIndex || 0) === hIdx
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-white/[0.08] dark:text-slate-400'
                      "
                    >
                      {{ hIdx === 0 ? '最新' : `历史 #${hIdx}` }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Create / Edit A+ Template Modal -->
    <Teleport to="body">
      <div
        v-if="templateModalOpen"
        @click.self="templateModalOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      >
        <div
          class="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#111520]"
        >
          <div class="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-white/[0.08]">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">
              {{ editingTemplateId ? '修改 A+ 横幅模板' : '创建新 A+ 横幅模板（最多 8 个 21:9 模块）' }}
            </h3>
            <button
              type="button"
              @click="templateModalOpen = false"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="flex-1 space-y-4 overflow-y-auto p-5">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div class="space-y-1 sm:col-span-2">
                <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">模板名称</label>
                <input
                  v-model="templateForm.name"
                  type="text"
                  maxlength="60"
                  placeholder="例如：户外便携风扇 21:9 A+ 模板"
                  class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-[#161e30] dark:text-white"
                />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">所属分类</label>
                <input
                  v-model="templateForm.category"
                  type="text"
                  maxlength="20"
                  placeholder="例如：3C数码 / 家居生活"
                  class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-[#161e30] dark:text-white"
                />
              </div>
            </div>

            <div class="space-y-1">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">模板说明（选填）</label>
              <input
                v-model="templateForm.description"
                type="text"
                maxlength="200"
                placeholder="简要描述这套 A+ 模板的视觉风格与适用产品..."
                class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-[#161e30] dark:text-white"
              />
            </div>

            <div class="space-y-2.5">
              <div class="flex items-center justify-between">
                <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  A+ 21:9 横幅模块配置（{{ templateForm.aplus_slots.length }} / {{ MAX_APLUS_MODULES }}）
                </label>
                <button
                  v-if="templateForm.aplus_slots.length < MAX_APLUS_MODULES"
                  type="button"
                  @click="addModalSlot"
                  class="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-200"
                >
                  <Plus class="h-3 w-3" />
                  <span>添加模块</span>
                </button>
              </div>

              <div
                v-for="(slot, sIdx) in templateForm.aplus_slots"
                :key="sIdx"
                class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-white/[0.08] dark:bg-[#151b2a]"
              >
                <div class="flex items-center gap-2">
                  <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-indigo-600 font-mono text-[11px] font-bold text-white">
                    {{ sIdx + 1 }}
                  </span>
                  <input
                    v-model="slot.name"
                    type="text"
                    maxlength="48"
                    class="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-white/[0.1] dark:bg-[#0e131f] dark:text-white"
                  />
                  <button
                    v-if="templateForm.aplus_slots.length > 1"
                    type="button"
                    @click="removeModalSlot(sIdx)"
                    class="rounded p-1 text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  v-model="slot.prompt"
                  rows="2"
                  placeholder="输入 21:9 A+ 横幅生图提示词..."
                  class="w-full resize-none rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-white/[0.1] dark:bg-[#0e131f] dark:text-slate-200"
                />
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-white/[0.08]">
            <button
              type="button"
              @click="templateModalOpen = false"
              class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300"
            >
              取消
            </button>
            <button
              type="button"
              :disabled="savingModalTemplate"
              @click="handleModalSaveTemplate"
              class="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <Loader2 v-if="savingModalTemplate" class="h-3.5 w-3.5 animate-spin" />
              <Save v-else class="h-3.5 w-3.5" />
              <span>保存模板</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
