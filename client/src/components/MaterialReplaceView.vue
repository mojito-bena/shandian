<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertCircle,
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Coins,
  Download,
  Eye,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Loader2,
  Maximize2,
  Paintbrush,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import { getModelUnitCredits } from '../utils/avatar';
import type { CreateGenerationPayload, GenerationItem, StudioModel } from '../types';

const MAX_PRODUCTS = 12;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

const FALLBACK_MATERIAL_PROMPT = `# 任务：同款产品材质与颜色精准迁移

以 @图1 作为唯一的产品主体、结构和构图基础，以 @图2 仅作为材质、颜色及表面质感的参考来源。

## 一、核心替换要求

1. 识别 @图1 与 @图2 中相同产品或对应部件的材质区域，将 @图2 对应部位的材质特征、颜色和表面质感，真实、自然地迁移到 @图1 的对应部位。

2. 根据实际产品材质，准确迁移以下特征：
   - **颜色：** 主色、综合色调、明度、饱和度、色彩层次及颜色分布。
   - **材质：** 材料类型、纹理、纹路、颗粒、编织方式、表面细节。
   - **质感：** 光滑度、粗糙度、光泽度、哑光或亮面效果、反光特征。
   - **细节：** 材质纹理密度、纹理大小、材料粗细、表面肌理及细节表现。
   - **视觉效果：** 材质的自然明暗变化、层次感、真实感及光照下的表现。

3. 替换必须根据 @图1 中各个部件的实际材质区域进行识别，不局限于某一种材料，也不局限于某一个产品部位。

4. 如果 @图2 中存在多个不同材质或颜色区域，应分别识别，并按照对应部件进行匹配迁移，不能混淆不同材质。

## 二、产品结构与主体锁定

@图1 是唯一的产品结构依据，必须完整保留：

- 产品整体款式、设计、框架及结构。
- 产品轮廓、尺寸比例及各部件之间的相对位置。
- 产品的数量、座位数量、组件数量及配件数量。
- 产品的边缘、连接处、支撑结构及细节造型。
- 产品原有的透视关系、拍摄角度和镜头视角。
- 产品在画面中的摆放位置、大小和占比。

严禁借用 @图2 的产品造型、结构、尺寸、配件或设计元素。

无论 @图2 的产品与 @图1 存在多大外观差异，都只能提取其材质、颜色和表面质感，不能改变 @图1 的产品身份和原始设计。

## 三、材质替换与融合要求

1. 新材质必须准确贴合 @图1 对应部件的表面形状、透视关系、弧度、转角及空间结构。

2. 材质纹理必须符合真实材料的物理特征，保持自然、连续、合理的纹理走向和分布。

3. 材质在不同角度、不同光照区域下，应呈现合理的明暗变化和反光效果。

4. 产品边缘、接缝、转角、连接处及细节位置必须保持清晰，避免纹理错位、拉伸、模糊、断裂或不自然拼接。

5. 新材质应与 @图1 原有的光照方向、阴影、环境反射和整体曝光自然融合。

6. 保留真实产品摄影的视觉效果，避免出现明显的 AI 重绘感、塑料感、过度锐化或不真实的材质效果。

## 四、严格禁止修改的内容

除指定需要替换的材质和颜色以外，@图1 的其他内容全部保持原样。

禁止：
- 改变产品造型、结构、尺寸和比例。
- 改变产品部件数量或增减任何配件。
- 改变产品的拍摄角度、透视关系和摆放位置。
- 改变背景、地面、环境及其他场景元素。
- 修改原图中未指定替换的材质和颜色。
- 擅自添加装饰、文字、Logo、品牌标识或其他物品。
- 对产品进行重新设计、重新建模或整体重绘。
- 因材质替换而改变产品的厚度、形状、边缘和结构。

## 五、最终输出标准

- 以 @图1 为基础进行局部材质与颜色替换，而不是重新生成一款产品。
- 替换区域与参考图的材质、颜色及质感高度一致。
- 非替换区域尽可能保持原始像素和视觉表现。
- 产品结构、细节、光影和背景保持稳定。
- 输出具有真实商业产品摄影品质的图片。
- 保证材质细节清晰、自然、统一，不出现明显的 AI 生成痕迹。

**最终原则：只迁移材质、颜色和表面质感，不迁移产品设计；只修改指定区域，不改变原图其他内容。**`;

function isImageFile(file: File) {
  return Boolean(file.type?.startsWith('image/')) || IMAGE_EXT_RE.test(file.name || '');
}

interface ProductSlot {
  uid: string;
  url: string;
  submitting: boolean;
  lastJobId: string;
}

const props = defineProps<{
  models: StudioModel[];
  generations: GenerationItem[];
  materialDefaultPrompt: string;
  initialMaterialDefaultPrompt: string;
  isAdmin?: boolean;
  userCredits?: number;
}>();

const emit = defineEmits<{
  (e: 'createJob', payload: CreateGenerationPayload, onCreated?: (item: GenerationItem) => void): void;
  (e: 'openSettings'): void;
  (e: 'preview', item: GenerationItem): void;
  (e: 'retry', item: GenerationItem): void;
  (e: 'update:materialDefaultPrompt', val: string): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const selectedModelId = ref<string>('');
const aspectRatio = ref<string>('1:1');
const resolution = ref<string>('1K');
const outputFormat = ref<string>('png');
const products = ref<ProductSlot[]>([]);
const materialRefUrl = ref<string>('');
const promptText = ref<string>('');
const promptDirty = ref<boolean>(false);
const promptFocused = ref<boolean>(false);
const promptModalOpen = ref<boolean>(false);

const uploadingProducts = ref<boolean>(false);
const uploadingRef = ref<boolean>(false);
const replacingProductUid = ref<string | null>(null);
const savingDefault = ref<boolean>(false);
const submittingAll = ref<boolean>(false);
const comparingUid = ref<string | null>(null);

const isDraggingProducts = ref<boolean>(false);
const isDraggingRef = ref<boolean>(false);

const productFilesInputRef = ref<HTMLInputElement | null>(null);
const replaceProductInputRef = ref<HTMLInputElement | null>(null);
const materialRefInputRef = ref<HTMLInputElement | null>(null);

const aspectRatios = [
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '3:2', label: '3:2' }
];

const imageModels = computed(() =>
  props.models.filter((m) => m.is_enabled && m.media_type === 'image')
);

const currentModel = computed(() =>
  imageModels.value.find((m) => m.id === selectedModelId.value)
);

const unitCredits = computed(() => getModelUnitCredits(currentModel.value, resolution.value));
const totalBatchCredits = computed(() => unitCredits.value * products.value.length);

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

const effectivePrompt = computed(
  () => promptText.value.trim() || props.materialDefaultPrompt?.trim() || FALLBACK_MATERIAL_PROMPT
);

const canRunAll = computed(
  () => products.value.length > 0 && Boolean(materialRefUrl.value) && Boolean(selectedModelId.value)
);

const succeededCount = computed(
  () => products.value.filter((p) => getProductJob(p)?.status === 'succeeded').length
);

watch(
  () => props.materialDefaultPrompt,
  (val) => {
    const resolved = val?.trim() || FALLBACK_MATERIAL_PROMPT;
    if (!promptDirty.value) {
      promptText.value = resolved;
    }
  },
  { immediate: true }
);

watch(
  imageModels,
  (list) => {
    if (!list.some((m) => m.id === selectedModelId.value)) {
      selectedModelId.value = list[0]?.id || '';
    }
  },
  { immediate: true }
);

function makeUid() {
  return `prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function getProductJob(slot: ProductSlot): GenerationItem | undefined {
  if (!slot.lastJobId) return undefined;
  return props.generations.find((g) => g.id === slot.lastJobId);
}

// Left: Upload multiple Product Images (@图1)
async function uploadProductFiles(fileList: File[]) {
  const imageFiles = fileList.filter(isImageFile);
  if (imageFiles.length === 0) {
    emit('notify', { type: 'error', message: '未检测到有效图片文件（支持 PNG / JPG / WEBP / GIF 等）' });
    return;
  }

  const remaining = MAX_PRODUCTS - products.value.length;
  if (remaining <= 0) {
    emit('notify', { type: 'info', message: `最多支持上传 ${MAX_PRODUCTS} 张产品图` });
    return;
  }

  let toUpload = imageFiles;
  if (imageFiles.length > remaining) {
    toUpload = imageFiles.slice(0, remaining);
    emit('notify', {
      type: 'info',
      message: `最多支持 ${MAX_PRODUCTS} 张产品图，已自动选取前 ${remaining} 张`
    });
  }

  uploadingProducts.value = true;
  try {
    const res = await api.uploadReferenceImagesBatch(toUpload);
    const added: ProductSlot[] = res.files.map((f) => ({
      uid: makeUid(),
      url: f.url,
      submitting: false,
      lastJobId: ''
    }));
    products.value = [...products.value, ...added].slice(0, MAX_PRODUCTS);
    emit('notify', { type: 'success', message: `成功上传 ${added.length} 张产品图（@图1）` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '产品图上传失败' });
  } finally {
    uploadingProducts.value = false;
  }
}

function onProductFilesChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  if (files.length) uploadProductFiles(files);
  input.value = '';
}

function onProductsDrop(e: DragEvent) {
  isDraggingProducts.value = false;
  const files = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
  if (files.length) uploadProductFiles(files);
}

function triggerReplaceProduct(uid: string) {
  replacingProductUid.value = uid;
  replaceProductInputRef.value?.click();
}

async function onReplaceProductChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  const uid = replacingProductUid.value;
  input.value = '';
  if (!file || !uid) return;
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '仅支持上传图片格式' });
    return;
  }
  try {
    const res = await api.uploadReferenceImage(file);
    const target = products.value.find((p) => p.uid === uid);
    if (target) {
      target.url = res.url;
      emit('notify', { type: 'success', message: '已更换产品图' });
    }
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '更换失败' });
  } finally {
    replacingProductUid.value = null;
  }
}

function removeProduct(uid: string) {
  products.value = products.value.filter((p) => p.uid !== uid);
}

// Middle: Upload 1 Material Reference Image (@图2)
async function uploadMaterialRef(file: File) {
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '仅支持上传图片格式（PNG / JPG / WEBP / GIF 等）' });
    return;
  }
  uploadingRef.value = true;
  try {
    const res = await api.uploadReferenceImage(file);
    materialRefUrl.value = res.url;
    emit('notify', { type: 'success', message: '材质参考图（@图2）上传成功' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '参考图上传失败' });
  } finally {
    uploadingRef.value = false;
  }
}

function onMaterialRefChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) uploadMaterialRef(file);
  input.value = '';
}

function onMaterialRefDrop(e: DragEvent) {
  isDraggingRef.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) uploadMaterialRef(file);
}

// Save & Reset Default Prompt
async function saveDefaultPrompt() {
  const val = promptText.value.trim();
  if (!val) {
    emit('notify', { type: 'error', message: '提示词不能为空' });
    return;
  }
  savingDefault.value = true;
  try {
    const res = await api.updateSettings({ material_default_prompt: val });
    emit('update:materialDefaultPrompt', res.material_default_prompt);
    promptDirty.value = false;
    emit('notify', { type: 'success', message: '已保存为材质替换默认提示词' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存失败' });
  } finally {
    savingDefault.value = false;
  }
}

function resetInitialPrompt() {
  const initVal = props.initialMaterialDefaultPrompt || FALLBACK_MATERIAL_PROMPT;
  promptText.value = initVal;
  promptDirty.value = true;
  emit('notify', { type: 'info', message: '已恢复初始材质替换预设提示词' });
}

// Run single product material replacement
function runSingleReplace(slot: ProductSlot) {
  if (!materialRefUrl.value) {
    emit('notify', { type: 'error', message: '请先在中间上传 1 张「材质参考图（@图2）」' });
    return;
  }
  if (!selectedModelId.value) {
    emit('notify', { type: 'error', message: '请先在设置中启用至少一个生图模型' });
    return;
  }

  if (slot.submitting) return;
  slot.submitting = true;
  const idemKey =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `mat-${crypto.randomUUID()}`
      : `mat-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  emit(
    'createJob',
    {
      mode: 'material',
      model_id: selectedModelId.value,
      prompt: effectivePrompt.value,
      aspect_ratio: aspectRatio.value,
      resolution: resolution.value,
      output_format: outputFormat.value,
      count: 1,
      main_image_url: slot.url,
      reference_images: [materialRefUrl.value],
      idempotency_key: idemKey
    },
    (created) => {
      slot.lastJobId = created.id;
      slot.submitting = false;
    }
  );

  window.setTimeout(() => {
    slot.submitting = false;
  }, 4000);
}

// Run ALL products material replacement
function runAllReplace() {
  if (products.value.length === 0) {
    emit('notify', { type: 'error', message: '请先在左侧上传至少 1 张产品图（@图1）' });
    return;
  }
  if (!materialRefUrl.value) {
    emit('notify', { type: 'error', message: '请先在中间上传 1 张材质参考图（@图2）' });
    return;
  }
  if (!selectedModelId.value) {
    emit('notify', { type: 'error', message: '请先在设置中启用至少一个生图模型' });
    return;
  }

  submittingAll.value = true;
  for (const slot of products.value) {
    runSingleReplace(slot);
  }
  emit('notify', {
    type: 'success',
    message: `已为全部 ${products.value.length} 张产品图发起材质替换任务`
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
  a.download = `material-${item.id}.${ext}`;
  a.click();
}

function loadFromGeneration(item: GenerationItem) {
  if (item.model_id && imageModels.value.some((m) => m.id === item.model_id)) {
    selectedModelId.value = item.model_id;
  }
  if (item.aspect_ratio) aspectRatio.value = item.aspect_ratio;
  if (item.prompt) {
    promptText.value = item.prompt;
    promptDirty.value = true;
  }
  if (item.reference_images?.[0]) {
    materialRefUrl.value = item.reference_images[0];
  }
  if (item.main_image_url) {
    const exists = products.value.some((p) => p.url === item.main_image_url);
    if (!exists) {
      products.value = [
        { uid: makeUid(), url: item.main_image_url, submitting: false, lastJobId: '' },
        ...products.value
      ].slice(0, MAX_PRODUCTS);
    }
  }
}

function addProductImage(url: string) {
  if (!url) return;
  const exists = products.value.some((p) => p.url === url);
  if (!exists) {
    products.value = [
      { uid: makeUid(), url, submitting: false, lastJobId: '' },
      ...products.value
    ].slice(0, MAX_PRODUCTS);
  }
}

defineExpose({ loadFromGeneration, addProductImage });
</script>

<template>
  <div class="studio-dot-canvas flex flex-1 flex-col overflow-hidden bg-slate-100/45 transition-colors duration-200 dark:bg-[#080b12]">
    <!-- Top Material Transfer Action Toolbar -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/88 px-4 py-2.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0d111c]/90 lg:px-5"
    >
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2">
          <div class="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
            <Paintbrush class="h-4 w-4" />
          </div>
          <div>
            <h2 class="text-sm font-semibold text-slate-900 dark:text-white">同款产品材质与颜色精准迁移</h2>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              左侧上传多张产品图（@图1）→ 中间上传 1 张材质参考图（@图2）→ 最右侧实时查看材质替换成品
            </p>
          </div>
        </div>

        <!-- Model selector -->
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

        <!-- Aspect ratio selector -->
        <div class="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 dark:border-white/[0.09] dark:bg-[#141926]">
          <span class="text-[11px] text-slate-500 dark:text-slate-400">输出比例:</span>
          <button
            v-for="r in aspectRatios"
            :key="r.value"
            type="button"
            @click="aspectRatio = r.value"
            class="rounded-lg px-2 py-0.5 text-[11px] font-medium transition"
            :class="
              aspectRatio === r.value
                ? 'bg-indigo-500 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-200'
            "
          >
            {{ r.label }}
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

      <!-- Run All Button + Live Credit Cost Indicator -->
      <div class="flex flex-wrap items-center gap-2.5">
        <div
          class="flex items-center gap-1.5 rounded-xl border border-amber-200/90 bg-amber-50/85 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200"
        >
          <Coins class="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
          <template v-if="products.length > 0">
            <span>
              预计共耗
              <strong class="font-mono font-bold">{{ totalBatchCredits }}</strong> 积分
            </span>
          </template>
          <template v-else>
            <span>
              单张消耗
              <strong class="font-mono font-bold">
                {{ unitCredits === 0 ? '免费' : `${unitCredits} 积分` }}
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
          :disabled="!canRunAll || submittingAll"
          @click="runAllReplace"
          class="flex items-center gap-2 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 px-5 py-2 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Loader2 v-if="submittingAll" class="h-3.5 w-3.5 animate-spin" />
          <Layers v-else class="h-3.5 w-3.5" />
          <span>
            全部替换 ({{ products.length }} 张{{
              products.length > 0 && totalBatchCredits > 0 ? ` · ${totalBatchCredits} 积分` : ''
            }})
          </span>
        </button>
      </div>
    </div>

    <!-- Missing API key warning -->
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

    <!-- Main 3-Column Left -> Middle -> Rightmost Workspace -->
    <div class="flex-1 overflow-y-auto p-4 lg:p-6">
      <div class="mx-auto grid max-w-[1720px] grid-cols-1 gap-5 lg:grid-cols-12">
        <!-- COLUMN 1 (LEFT): Multiple Product Images (@图1) -->
        <div class="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none lg:col-span-4">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-[11px] font-bold text-white">
                1
              </span>
              <h3 class="text-xs font-semibold text-slate-900 dark:text-white">产品原图上传</h3>
              <span class="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                @图1 · {{ products.length }}/{{ MAX_PRODUCTS }}
              </span>
            </div>

            <div class="flex items-center gap-1.5">
              <button
                v-if="products.length > 0"
                type="button"
                @click="products = []"
                class="text-[11px] text-rose-500 hover:text-rose-600 dark:text-rose-400"
              >
                清空
              </button>
              <button
                v-if="products.length < MAX_PRODUCTS"
                type="button"
                :disabled="uploadingProducts"
                @click="productFilesInputRef?.click()"
                class="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100/80 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-200"
              >
                <Loader2 v-if="uploadingProducts" class="h-3 w-3 animate-spin" />
                <Plus v-else class="h-3 w-3" />
                <span>上传多张</span>
              </button>
            </div>
          </div>

          <input
            ref="productFilesInputRef"
            type="file"
            accept="image/*"
            multiple
            class="hidden"
            @change="onProductFilesChange"
          />
          <input
            ref="replaceProductInputRef"
            type="file"
            accept="image/*"
            class="hidden"
            @change="onReplaceProductChange"
          />

          <!-- Uploaded Product Images Grid -->
          <div v-if="products.length > 0" class="grid grid-cols-2 gap-3">
            <div
              v-for="(slot, idx) in products"
              :key="slot.uid"
              class="group flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-slate-50/70 transition hover:border-indigo-300 dark:border-white/[0.08] dark:bg-[#141926]"
            >
              <div class="relative aspect-square overflow-hidden bg-slate-100 dark:bg-[#0b0e16]">
                <img :src="slot.url" :alt="`产品图 #${idx + 1}`" class="h-full w-full object-cover" />
                <span class="absolute left-2 top-2 rounded-md bg-indigo-600/90 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white shadow-xs">
                  @图1 #{{ idx + 1 }}
                </span>
                <div class="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/50 opacity-0 transition group-hover:opacity-100">
                  <button
                    type="button"
                    @click="triggerReplaceProduct(slot.uid)"
                    class="rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur hover:bg-white/30"
                  >
                    更换
                  </button>
                  <button
                    type="button"
                    @click="removeProduct(slot.uid)"
                    class="rounded-lg bg-rose-500/85 p-1.5 text-white hover:bg-rose-500"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div class="flex items-center justify-between gap-1.5 px-2.5 py-2">
                <span class="truncate text-[11px] font-medium text-slate-700 dark:text-slate-300">产品 #{{ idx + 1 }}</span>
                <button
                  type="button"
                  :disabled="!materialRefUrl || slot.submitting"
                  @click="runSingleReplace(slot)"
                  class="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-500 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Loader2 v-if="slot.submitting" class="h-3 w-3 animate-spin" />
                  <Play v-else class="h-2.5 w-2.5 fill-current" />
                  <span>{{ unitCredits === 0 ? '单独替换' : `替换 · ${unitCredits}积分` }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Multi-product Dropzone -->
          <button
            v-if="products.length < MAX_PRODUCTS"
            type="button"
            @click="productFilesInputRef?.click()"
            @dragover.prevent="isDraggingProducts = true"
            @dragleave.prevent="isDraggingProducts = false"
            @drop.prevent="onProductsDrop"
            class="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed py-8 text-center transition"
            :class="
              isDraggingProducts
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                : 'border-indigo-300/75 bg-indigo-50/30 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/55 dark:border-indigo-400/25 dark:bg-indigo-500/[0.04] dark:text-slate-300'
            "
          >
            <Loader2 v-if="uploadingProducts" class="h-6 w-6 animate-spin text-indigo-500" />
            <ImagePlus v-else class="h-6 w-6 text-indigo-500 dark:text-indigo-400" />
            <div class="text-xs font-semibold">
              {{
                uploadingProducts
                  ? '正在批量上传产品图...'
                  : products.length === 0
                    ? '点击或拖拽上传多张产品原图（@图1）'
                    : `继续添加产品图（还可添加 ${MAX_PRODUCTS - products.length} 张）`
              }}
            </div>
            <p class="px-4 text-[11px] text-slate-400 dark:text-slate-500">
              锁定产品主体、造型、透视与背景，支持一次上传多角度或多款产品批量迁移材质
            </p>
          </button>
        </div>

        <!-- COLUMN 2 (MIDDLE): 1 Material Reference Image (@图2) + Preset Prompt -->
        <div class="space-y-4 lg:col-span-3">
          <!-- Material Reference Image (@图2) -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="flex h-5 w-5 items-center justify-center rounded-full bg-violet-500 text-[11px] font-bold text-white">
                  2
                </span>
                <h3 class="text-xs font-semibold text-slate-900 dark:text-white">材质参考图</h3>
                <span class="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  @图2 · 1 张
                </span>
              </div>
              <button
                v-if="materialRefUrl"
                type="button"
                @click="materialRefUrl = ''"
                class="text-[11px] text-rose-500 hover:text-rose-600 dark:text-rose-400"
              >
                移除
              </button>
            </div>

            <input
              ref="materialRefInputRef"
              type="file"
              accept="image/*"
              class="hidden"
              @change="onMaterialRefChange"
            />

            <div
              v-if="materialRefUrl"
              class="group relative overflow-hidden rounded-xl border-2 border-indigo-400/50 bg-slate-50 dark:border-indigo-400/40 dark:bg-[#0b0e16]"
            >
              <img :src="materialRefUrl" alt="材质参考图 @图2" class="aspect-square w-full object-contain" />
              <span class="absolute left-2.5 top-2.5 rounded-md bg-violet-600/90 px-2 py-0.5 font-mono text-[10px] font-medium text-white shadow-xs">
                @图2 · 材质/颜色参考
              </span>
              <div class="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 opacity-0 transition group-hover:opacity-100">
                <button
                  type="button"
                  @click="materialRefInputRef?.click()"
                  class="rounded-lg bg-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-white/30"
                >
                  更换参考图
                </button>
                <button
                  type="button"
                  @click="materialRefUrl = ''"
                  class="rounded-lg bg-rose-500/85 p-1.5 text-white hover:bg-rose-500"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>
            </div>

            <button
              v-else
              type="button"
              @click="materialRefInputRef?.click()"
              @dragover.prevent="isDraggingRef = true"
              @dragleave.prevent="isDraggingRef = false"
              @drop.prevent="onMaterialRefDrop"
              class="flex aspect-square w-full flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed p-5 text-center transition"
              :class="
                isDraggingRef
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                  : 'border-slate-300 bg-slate-50/70 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-white/[0.15] dark:bg-[#141926]/60 dark:text-slate-300 dark:hover:border-indigo-400/50'
              "
            >
              <Loader2 v-if="uploadingRef" class="h-7 w-7 animate-spin text-indigo-500" />
              <Upload v-else class="h-7 w-7 text-indigo-500 dark:text-indigo-400" />
              <div class="text-xs font-semibold">
                {{ uploadingRef ? '正在上传材质参考图...' : '点击或拖拽上传材质参考图' }}
              </div>
              <p class="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                作为 @图2 仅提取颜色、纹理、光泽与表面质感，不改变 @图1 产品造型
              </p>
            </button>
          </div>

          <!-- Preset Material Replacement Prompt Box -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none">
            <div class="mb-2 flex items-center justify-between gap-1.5">
              <h4 class="text-xs font-semibold text-slate-900 dark:text-white">材质替换提示词预设</h4>
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  title="展开大窗查看和编辑完整提示词"
                  @click="promptModalOpen = true"
                  class="rounded-lg border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-300"
                >
                  <Maximize2 class="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title="恢复初始材质迁移提示词"
                  @click="resetInitialPrompt"
                  class="rounded-lg border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-300"
                >
                  <RotateCcw class="h-3 w-3" />
                </button>
                <button
                  type="button"
                  :disabled="savingDefault"
                  @click="saveDefaultPrompt"
                  class="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100/80 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                >
                  <Loader2 v-if="savingDefault" class="h-3 w-3 animate-spin" />
                  <BookmarkCheck v-else class="h-3 w-3" />
                  <span>存为默认</span>
                </button>
              </div>
            </div>

            <textarea
              v-model="promptText"
              rows="9"
              @input="promptDirty = true"
              @focus="promptFocused = true"
              @blur="promptFocused = false"
              placeholder="输入材质替换指令..."
              class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed outline-none transition-colors focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              :class="
                promptFocused && !promptDirty
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-slate-800 dark:text-slate-200'
              "
            />
            <p class="mt-1.5 text-[10px] text-slate-400 dark:text-slate-500">
              已默认预置精准材质迁移规范，支持直接修改或点击右上角展开大窗编辑。
            </p>
          </div>
        </div>

        <!-- COLUMN 3 (RIGHTMOST): Material Replacement Output Gallery (Always Reserved) -->
        <div class="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none lg:col-span-5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500 text-[11px] font-bold text-white">
                3
              </span>
              <h3 class="text-xs font-semibold text-slate-900 dark:text-white">材质替换结果</h3>
              <span
                v-if="products.length > 0"
                class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:bg-white/[0.08] dark:text-slate-300"
              >
                完成 {{ succeededCount }} / {{ products.length }}
              </span>
            </div>
            <span class="text-[11px] text-slate-400 dark:text-slate-500">
              按住成品右下角可瞬间对比原图
            </span>
          </div>

          <!-- Empty State before products uploaded -->
          <div
            v-if="products.length === 0"
            class="flex min-h-[420px] flex-1 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-8 text-center dark:border-white/[0.1] dark:bg-[#0c101a]"
          >
            <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-xs ring-1 ring-slate-200/80 dark:bg-white/[0.04] dark:text-slate-500 dark:shadow-none dark:ring-white/[0.08]">
              <ImageIcon class="h-6 w-6" />
            </div>
            <div class="text-sm font-semibold text-slate-700 dark:text-slate-200">
              材质替换结果展示区
            </div>
            <p class="max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              在最左侧上传一张或多张产品图（@图1），并在中间上传 1 张材质参考图（@图2）后，所有材质替换成品将实时展示于此。
            </p>
          </div>

          <!-- 1-to-1 Reserved Result Cards matching each uploaded product -->
          <div v-else class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div
              v-for="(slot, idx) in products"
              :key="`res-${slot.uid}`"
              class="flex flex-col gap-2 rounded-xl border border-slate-200/90 bg-slate-50/50 p-2.5 dark:border-white/[0.08] dark:bg-[#141926]/70"
            >
              <div class="flex items-center justify-between text-xs">
                <span class="font-semibold text-slate-800 dark:text-slate-200">
                  产品 #{{ idx + 1 }} 替换图
                </span>
                <span
                  v-if="getProductJob(slot)?.status === 'succeeded'"
                  class="flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                >
                  <CheckCircle2 class="h-3 w-3" />
                  已完成
                </span>
                <span
                  v-else-if="getProductJob(slot)?.status === 'running' || getProductJob(slot)?.status === 'queued'"
                  class="font-mono text-[10px] text-cyan-600 dark:text-cyan-400"
                >
                  {{ getProductJob(slot)?.progress || 0 }}%
                </span>
                <span v-else class="text-[10px] text-slate-400 dark:text-slate-500">待替换</span>
              </div>

              <!-- Queued / Running -->
              <div
                v-if="getProductJob(slot)?.status === 'queued' || getProductJob(slot)?.status === 'running'"
                class="flex aspect-square flex-col items-center justify-center rounded-xl border border-indigo-200/80 p-4 text-center animate-shimmer dark:border-indigo-400/25"
              >
                <Loader2 class="mb-2 h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-300" />
                <p class="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  {{ getProductJob(slot)?.remote_status || '正在迁移材质...' }}
                </p>
                <div class="mt-2 h-1.5 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
                  <div
                    class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all"
                    :style="{ width: `${Math.max(10, getProductJob(slot)?.progress || 10)}%` }"
                  />
                </div>
              </div>

              <!-- Failed -->
              <div
                v-else-if="getProductJob(slot)?.status === 'failed'"
                class="flex aspect-square flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-center dark:border-rose-500/30 dark:bg-rose-500/10"
              >
                <AlertCircle class="mb-1.5 h-5 w-5 text-rose-500" />
                <p class="text-[11px] font-semibold leading-snug text-rose-700 dark:text-rose-300">
                  生成图片失败请重试，积分已全部返还
                </p>
                <p
                  v-if="getProductJob(slot)?.error_message"
                  class="mt-1 line-clamp-2 text-[10px] text-rose-600/80 dark:text-rose-300/80"
                  :title="getProductJob(slot)?.error_message"
                >
                  {{ getProductJob(slot)?.error_message }}
                </p>
                <button
                  type="button"
                  @click="emit('retry', getProductJob(slot)!)"
                  class="mt-2 flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-xs hover:bg-slate-50 dark:bg-white/[0.08] dark:text-slate-200"
                >
                  <RefreshCw class="h-3 w-3" />
                  <span>重试</span>
                </button>
              </div>

              <!-- Succeeded (with Hold-to-Compare original @图1) -->
              <div
                v-else-if="getProductJob(slot)?.status === 'succeeded'"
                class="group relative aspect-square cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/[0.1] dark:bg-[#0b0e16]"
                @click="emit('preview', getProductJob(slot)!)"
              >
                <img
                  :src="comparingUid === slot.uid ? slot.url : getProductJob(slot)?.output_url"
                  :alt="`产品 #${idx + 1} 材质替换结果`"
                  class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                />

                <span
                  v-if="comparingUid === slot.uid"
                  class="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur"
                >
                  原图 (@图1)
                </span>

                <!-- Hover Actions -->
                <div class="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                  <button
                    type="button"
                    title="放大预览"
                    @click.stop="emit('preview', getProductJob(slot)!)"
                    class="rounded-lg bg-black/65 p-1.5 text-white backdrop-blur hover:bg-black/85"
                  >
                    <Eye class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="下载原图"
                    @click.stop="downloadOutput(getProductJob(slot)!)"
                    class="rounded-lg bg-indigo-500/90 p-1.5 text-white hover:bg-indigo-500"
                  >
                    <Download class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="重新替换"
                    @click.stop="runSingleReplace(slot)"
                    class="rounded-lg bg-black/65 p-1.5 text-white backdrop-blur hover:bg-black/85"
                  >
                    <RefreshCw class="h-3.5 w-3.5" />
                  </button>
                </div>

                <!-- Hold to Compare Button -->
                <button
                  type="button"
                  @click.stop
                  @pointerdown.stop="comparingUid = slot.uid"
                  @pointerup.stop="comparingUid = null"
                  @pointerleave="comparingUid = null"
                  @pointercancel="comparingUid = null"
                  class="absolute bottom-2 right-2 rounded-lg bg-black/65 px-2 py-1 text-[10px] font-medium text-white backdrop-blur transition hover:bg-black/85"
                >
                  按住看原图
                </button>
              </div>

              <!-- Reserved Waiting Placeholder -->
              <div
                v-else
                class="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-white/80 p-4 text-center dark:border-white/[0.12] dark:bg-[#0c101a]"
              >
                <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-400 dark:bg-white/[0.05] dark:text-slate-500">
                  <Paintbrush class="h-4 w-4" />
                </div>
                <p class="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  等待材质替换
                </p>
                <button
                  v-if="materialRefUrl"
                  type="button"
                  :disabled="slot.submitting"
                  @click="runSingleReplace(slot)"
                  class="rounded-lg bg-indigo-500 px-3 py-1 text-[11px] font-medium text-white transition hover:bg-indigo-400 disabled:opacity-50"
                >
                  立即替换
                </button>
                <p v-else class="text-[10px] text-slate-400 dark:text-slate-500">
                  请先在中间上传材质参考图
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Expanded Full Prompt Editor Modal -->
    <Teleport to="body">
      <div
        v-if="promptModalOpen"
        @click.self="promptModalOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-md dark:bg-black/75"
      >
        <div
          class="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0f131d]"
        >
          <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-white/[0.08]">
            <div>
              <h3 class="text-sm font-semibold text-slate-900 dark:text-white">编辑材质替换提示词预设</h3>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                @图1 对应左侧产品原图，@图2 对应中间材质参考图
              </p>
            </div>
            <button
              type="button"
              @click="promptModalOpen = false"
              class="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="flex-1 overflow-y-auto p-5">
            <textarea
              v-model="promptText"
              rows="22"
              @input="promptDirty = true"
              class="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="flex items-center justify-between border-t border-slate-200 px-6 py-3.5 dark:border-white/[0.08]">
            <button
              type="button"
              @click="resetInitialPrompt"
              class="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.05]"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              <span>恢复初始预设</span>
            </button>

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="promptModalOpen = false"
                class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300"
              >
                完成关闭
              </button>
              <button
                type="button"
                :disabled="savingDefault"
                @click="saveDefaultPrompt"
                class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
              >
                <Loader2 v-if="savingDefault" class="h-3.5 w-3.5 animate-spin" />
                <BookmarkCheck v-else class="h-3.5 w-3.5" />
                <span>保存为永久默认</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
