<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  ArrowRight,
  Bookmark,
  Edit3,
  FilePlus2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import { DEFAULT_APLUS_MODULES } from './AplusSuiteView.vue';
import type { BrushDraftItem, SuiteTemplate, SuiteTemplateSlot } from '../types';

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;
const MAX_APLUS_MODULES = 8;
const SUITE_SLOT_COUNT = 8;

const DEFAULT_MAIN_SLOTS: SuiteTemplateSlot[] = [
  {
    name: '主图 · 纯白棚拍',
    prompt:
      '以参考图中的产品为唯一主体，保持产品造型、颜色、比例与全部细节完全一致，制作一张符合亚马逊标准的纯白背景(#FFFFFF)高清商业棚拍主图，产品居中占画面约85%，柔和自然底部阴影，光线通透有立体质感，无任何文字水印。'
  },
  {
    name: '附图1 · 核心卖点信息图',
    prompt:
      '以参考图中的产品为主体，保持产品原始外观不变，结合产品画像中的核心卖点制作一张高转化亚马逊电商卖点信息图，干净高级浅灰白背景，搭配3-4个简洁卖点图标与精炼标题排版，构图平衡清晰，商业广告级质感。'
  },
  {
    name: '附图2 · 生活使用场景',
    prompt:
      '将参考图中的产品自然融入符合产品画像目标人群与核心场景的现代明亮生活环境中，真实自然光线洒在产品表面，保持产品原始结构、比例与材质细节完全不变，营造真实可信的日常使用氛围。'
  },
  {
    name: '附图3 · 材质与工艺细节特写',
    prompt:
      '基于参考图中的产品与产品画像材质信息，制作一张产品局部工艺与材质细节微距特写图，突出表面肌理、边缘做工、接缝结构与细腻光泽，画面配有1-2个简洁放大细节圆框标注，整体呈现高端品质感。'
  },
  {
    name: '附图4 · 尺寸规格标注图',
    prompt:
      '以参考图中的产品为主体，结合产品画像中的尺寸规格与基本信息，正面清晰摆放在极简浅色商业棚拍背景中，制作一张规范尺寸参数信息图，搭配清晰简洁的测量线条与规格标注排版，产品结构100%忠实原图。'
  },
  {
    name: '附图5 · 多角度立体展示图',
    prompt:
      '严格保持参考图产品的造型、配色与全部部件一致，生成一张商业棚拍多视角/45度立体展示图，展现产品侧面与轮廓层次及包装配件质感，干净明亮渐变背景，专业影棚轮廓光勾勒质感。'
  },
  {
    name: '附图6 · 场景搭配与体验氛围',
    prompt:
      '将参考图中的产品自然摆放在契合产品画像调性的精致空间或户外休闲场景中，周围搭配协调的衬托道具元素，光线通透柔和，突出产品差异化体验卖点与高颜值视觉吸引力，保持产品主体完全一致。'
  },
  {
    name: '附图7 · 品牌旗舰主视觉海报',
    prompt:
      '以参考图中的产品为视觉焦点，结合品牌调性与核心价值主张，打造一张高级轻奢电商旗舰品牌主视觉海报，精致台面与戏剧化高级光影层次，预留简洁品牌标语排版空间，高级商业广告摄影质感。'
  }
];

const props = defineProps<{
  templates: SuiteTemplate[];
  brushDrafts?: BrushDraftItem[];
}>();

const emit = defineEmits<{
  (
    e: 'applyToSuite',
    payload: { imageUrl?: string; template?: SuiteTemplate | null; autoGenerate?: boolean }
  ): void;
  (
    e: 'applyToAplus',
    payload: { imageUrl?: string; template?: SuiteTemplate | null; autoGenerate?: boolean }
  ): void;
  (e: 'refreshTemplates'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

function isImageFile(file: File) {
  return Boolean(file.type?.startsWith('image/')) || IMAGE_EXT_RE.test(file.name || '');
}

type LibraryTab = 'suite' | 'aplus';
const activeTab = ref<LibraryTab>('suite');
const selectedCategory = ref<string>('全部');
const keyword = ref<string>('');

const suiteTemplates = computed(() => props.templates.filter((t) => t.template_type !== 'aplus'));
const aplusTemplates = computed(() => props.templates.filter((t) => t.template_type === 'aplus'));

const categoryList = computed(() => {
  const source = activeTab.value === 'aplus' ? aplusTemplates.value : suiteTemplates.value;
  const set = new Set<string>(['通用爆款', '家居生活', '3C数码', '美妆个护', '户外运动']);
  for (const t of source) {
    if (t.category) set.add(t.category);
  }
  return ['全部', ...Array.from(set)];
});

function switchLibraryTab(tab: LibraryTab) {
  activeTab.value = tab;
  selectedCategory.value = '全部';
}

const filteredSuiteTemplates = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return suiteTemplates.value.filter((t) => {
    if (selectedCategory.value !== '全部' && (t.category || '通用爆款') !== selectedCategory.value) {
      return false;
    }
    if (!kw) return true;
    return (
      t.name.toLowerCase().includes(kw) ||
      (t.description || '').toLowerCase().includes(kw) ||
      (t.category || '').toLowerCase().includes(kw)
    );
  });
});

const filteredAplusTemplates = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return aplusTemplates.value.filter((t) => {
    if (selectedCategory.value !== '全部' && (t.category || '通用爆款') !== selectedCategory.value) {
      return false;
    }
    if (!kw) return true;
    return (
      t.name.toLowerCase().includes(kw) ||
      (t.description || '').toLowerCase().includes(kw) ||
      (t.category || '').toLowerCase().includes(kw)
    );
  });
});

// Theme-adaptive cover gradients (indigo/violet/cyan adapt automatically to 电力 / 月影 / 日光 themes)
function getSuiteCoverGradient(category?: string): string {
  switch (category) {
    case '家居生活':
      return 'from-indigo-500 via-violet-500 to-amber-500';
    case '3C数码':
      return 'from-slate-800 via-indigo-700 to-cyan-700';
    case '美妆个护':
      return 'from-rose-400 via-pink-500 to-violet-600';
    case '户外运动':
      return 'from-indigo-600 via-cyan-600 to-violet-700';
    default:
      return 'from-indigo-500 via-violet-600 to-cyan-600';
  }
}

function getAplusCoverGradient(category?: string): string {
  switch (category) {
    case '家居生活':
      return 'from-indigo-600 via-violet-600 to-amber-600';
    case '3C数码':
      return 'from-slate-900 via-indigo-800 to-cyan-800';
    case '美妆个护':
      return 'from-fuchsia-600 via-violet-600 to-indigo-700';
    case '户外运动':
      return 'from-indigo-700 via-violet-700 to-cyan-700';
    default:
      return 'from-indigo-600 via-violet-600 to-cyan-700';
  }
}

// ============================================================================
// 1. Click Separated Template -> Focused Apply Modal
// ============================================================================
const applyModalOpen = ref(false);
const applyTargetKind = ref<'suite_tpl' | 'aplus_tpl'>('suite_tpl');
const inspectingTemplate = ref<SuiteTemplate | null>(null);

const attachProductUrl = ref<string>('');
const uploadingAttachProduct = ref<boolean>(false);
const attachFileInputRef = ref<HTMLInputElement | null>(null);

function openApplySuiteTemplate(tpl: SuiteTemplate) {
  applyTargetKind.value = 'suite_tpl';
  inspectingTemplate.value = tpl;
  attachProductUrl.value = '';
  applyModalOpen.value = true;
}

function openApplyAplusTemplate(tpl: SuiteTemplate) {
  applyTargetKind.value = 'aplus_tpl';
  inspectingTemplate.value = tpl;
  attachProductUrl.value = '';
  applyModalOpen.value = true;
}

const modalPreviewMode = computed<'suite' | 'aplus'>(() =>
  applyTargetKind.value === 'aplus_tpl' ? 'aplus' : 'suite'
);

async function onAttachProductFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '请上传有效的图片文件' });
    return;
  }
  uploadingAttachProduct.value = true;
  try {
    const res = await api.uploadReferenceImage(file);
    attachProductUrl.value = res.url;
    emit('notify', { type: 'success', message: '已预载自有产品图，跳转后再上传产品画像文档即可一键生成' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '图片上传失败' });
  } finally {
    uploadingAttachProduct.value = false;
  }
}

function confirmJumpToSuite() {
  const tpl = inspectingTemplate.value;
  applyModalOpen.value = false;
  emit('applyToSuite', {
    imageUrl: attachProductUrl.value || undefined,
    template: tpl,
    autoGenerate: false
  });
}

function confirmJumpToAplus() {
  const tpl = inspectingTemplate.value;
  applyModalOpen.value = false;
  emit('applyToAplus', {
    imageUrl: attachProductUrl.value || undefined,
    template: tpl,
    autoGenerate: false
  });
}

// ============================================================================
// 2. Create & Edit Separated Template Modal (Strictly 'suite' OR 'aplus')
// ============================================================================
const tplEditorOpen = ref(false);
const editingTplId = ref<string | null>(null);
const editingTplType = ref<'suite' | 'aplus'>('suite');
const savingTpl = ref(false);
const uploadingCover = ref(false);
const coverFileInputRef = ref<HTMLInputElement | null>(null);

const tplForm = reactive({
  name: '',
  badge: '我的模板',
  category: '通用爆款',
  cover_url: '',
  description: '',
  slots: DEFAULT_MAIN_SLOTS.map((s) => ({ ...s })),
  aplus_slots: DEFAULT_APLUS_MODULES.map((s) => ({ ...s }))
});

function openCreateTemplateModal(type: 'suite' | 'aplus') {
  editingTplId.value = null;
  editingTplType.value = type;
  tplForm.name = '';
  tplForm.badge = type === 'aplus' ? '我的 A+ 模板' : '我的主图模板';
  tplForm.category = '通用爆款';
  tplForm.cover_url = '';
  tplForm.description = '';
  tplForm.slots = DEFAULT_MAIN_SLOTS.map((s) => ({ ...s }));
  tplForm.aplus_slots = DEFAULT_APLUS_MODULES.map((s) => ({ ...s }));
  tplEditorOpen.value = true;
}

function openEditTemplateModal(tpl: SuiteTemplate) {
  const tType: 'suite' | 'aplus' = tpl.template_type === 'aplus' ? 'aplus' : 'suite';
  editingTplId.value = tpl.id;
  editingTplType.value = tType;
  tplForm.name = tpl.name;
  tplForm.badge = tpl.badge || (tType === 'aplus' ? '我的 A+ 模板' : '我的主图模板');
  tplForm.category = tpl.category || '通用爆款';
  tplForm.cover_url = tpl.cover_url || '';
  tplForm.description = tpl.description || '';
  tplForm.slots = Array.from({ length: SUITE_SLOT_COUNT }, (_, i) => ({
    name: tpl.slots?.[i]?.name || DEFAULT_MAIN_SLOTS[i]?.name || `主附图 #${i + 1}`,
    prompt: tpl.slots?.[i]?.prompt ?? ''
  }));
  const srcAplus = tpl.aplus_slots && tpl.aplus_slots.length > 0 ? tpl.aplus_slots : DEFAULT_APLUS_MODULES;
  tplForm.aplus_slots = srcAplus.slice(0, MAX_APLUS_MODULES).map((s, i) => ({
    name: s.name || `A+模块 #${i + 1}`,
    prompt: s.prompt || ''
  }));
  tplEditorOpen.value = true;
}

async function onCoverFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!isImageFile(file)) {
    emit('notify', { type: 'error', message: '请上传有效的图片作为封面' });
    return;
  }
  uploadingCover.value = true;
  try {
    const res = await api.uploadReferenceImage(file);
    tplForm.cover_url = res.url;
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '封面上传失败' });
  } finally {
    uploadingCover.value = false;
  }
}

function addAplusSlotInEditor() {
  if (tplForm.aplus_slots.length >= MAX_APLUS_MODULES) return;
  const idx = tplForm.aplus_slots.length;
  tplForm.aplus_slots.push({
    name: DEFAULT_APLUS_MODULES[idx]?.name || `A+模块 #${idx + 1}`,
    prompt: DEFAULT_APLUS_MODULES[idx]?.prompt || ''
  });
}

function removeAplusSlotInEditor(idx: number) {
  if (tplForm.aplus_slots.length <= 1) return;
  tplForm.aplus_slots.splice(idx, 1);
}

async function saveTemplateEditor() {
  const cleanName = tplForm.name.trim();
  if (!cleanName) {
    emit('notify', { type: 'error', message: '请填写模板名称' });
    return;
  }

  savingTpl.value = true;
  try {
    const isAplus = editingTplType.value === 'aplus';
    const payload = {
      name: cleanName,
      template_type: editingTplType.value,
      badge: tplForm.badge.trim() || (isAplus ? '我的 A+ 模板' : '我的主图模板'),
      category: tplForm.category.trim() || '通用爆款',
      cover_url: tplForm.cover_url.trim(),
      description: tplForm.description.trim(),
      slots: isAplus ? [] : tplForm.slots,
      aplus_slots: isAplus ? tplForm.aplus_slots : []
    };

    if (editingTplId.value) {
      const target = props.templates.find((t) => t.id === editingTplId.value);
      if (target && !target.can_edit) {
        const res = await api.createSuiteTemplate({
          ...payload,
          name: cleanName === target.name ? `${cleanName}（自定义）` : cleanName
        });
        emit('refreshTemplates');
        emit('notify', {
          type: 'success',
          message: `已另存为您的专属${isAplus ? ' A+ ' : '主图'}模板「${res.template.name}」`
        });
      } else {
        const res = await api.updateSuiteTemplate(editingTplId.value, payload);
        emit('refreshTemplates');
        emit('notify', {
          type: 'success',
          message: `${isAplus ? 'A+ ' : '主图'}模板「${res.template.name}」已修改保存`
        });
      }
    } else {
      const res = await api.createSuiteTemplate(payload);
      emit('refreshTemplates');
      activeTab.value = isAplus ? 'aplus' : 'suite';
      emit('notify', {
        type: 'success',
        message: `新${isAplus ? ' A+ ' : '主图'}模板「${res.template.name}」创建成功`
      });
    }
    tplEditorOpen.value = false;
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存模板失败' });
  } finally {
    savingTpl.value = false;
  }
}

async function deleteTemplateItem(tpl: SuiteTemplate) {
  if (!confirm(`确定删除模板「${tpl.name}」吗？`)) return;
  try {
    await api.deleteSuiteTemplate(tpl.id);
    emit('refreshTemplates');
    emit('notify', { type: 'success', message: `已删除模板「${tpl.name}」` });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '删除失败' });
  }
}
</script>

<template>
  <div class="studio-dot-canvas flex flex-1 flex-col overflow-hidden bg-slate-100/45 transition-colors duration-200 dark:bg-[#080b12]">
    <!-- Top Header -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/88 px-4 py-2.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0d111c]/90 lg:px-5"
    >
      <div class="flex items-center gap-2.5">
        <div class="flex h-8.5 w-8.5 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 text-white shadow-xs">
          <FolderOpen class="h-4.5 w-4.5" />
        </div>
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-sm font-bold text-slate-900 dark:text-white">模板库 · 主图模板与 A+ 模板中心</h2>
            <span class="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200">
              第1步：选模板 → 第2步：上传产品图片 + 产品画像文档 → 第3步：一键生成
            </span>
          </div>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            主图模板（1:1 · 8窗口）与 A+ 模板（21:9 · 最多8模块）独立分类管理，应用模板后上传客户产品图片与产品画像即可一键出图
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          @click="openCreateTemplateModal('suite')"
          class="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-extrabold text-indigo-800 shadow-2xs transition hover:bg-indigo-600 hover:text-white dark:border-indigo-400/35 dark:bg-indigo-500/18 dark:text-indigo-100 dark:hover:bg-indigo-600 dark:hover:text-white"
        >
          <Layers class="h-3.5 w-3.5" />
          <span>+ 创建主图模板</span>
        </button>

        <button
          type="button"
          @click="openCreateTemplateModal('aplus')"
          class="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm shadow-indigo-500/20 transition hover:brightness-110"
        >
          <FilePlus2 class="h-3.5 w-3.5" />
          <span>+ 创建 A+ 模板</span>
        </button>
      </div>
    </div>

    <!-- Main Content -->
    <div class="flex-1 overflow-y-auto p-4 lg:p-6">
      <div class="mx-auto max-w-[1680px] space-y-5">
        <!-- Separated Type Tabs + Category Pills + Search -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/75 p-3.5 dark:border-white/[0.08] dark:bg-[#111520]"
        >
          <div class="flex flex-wrap items-center gap-3">
            <!-- Strictly Separated Main Tabs: 主图模板 | A+ 模板 -->
            <div class="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs dark:border-white/[0.1] dark:bg-[#161c2c]">
              <button
                type="button"
                @click="switchLibraryTab('suite')"
                class="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition"
                :class="
                  activeTab === 'suite'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                "
              >
                <Layers class="h-3.5 w-3.5" />
                <span>主图模板 ({{ suiteTemplates.length }})</span>
              </button>

              <button
                type="button"
                @click="switchLibraryTab('aplus')"
                class="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition"
                :class="
                  activeTab === 'aplus'
                    ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                "
              >
                <LayoutTemplate class="h-3.5 w-3.5" />
                <span>A+ 模板 ({{ aplusTemplates.length }})</span>
              </button>
            </div>

            <!-- Category Filter Pills -->
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="cat in categoryList"
                :key="cat"
                type="button"
                @click="selectedCategory = cat"
                class="rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                :class="
                  selectedCategory === cat
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/25 dark:text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-white/[0.08] dark:bg-[#161c2c] dark:text-slate-300'
                "
              >
                {{ cat }}
              </button>
            </div>
          </div>

          <!-- Search Input -->
          <div class="relative w-full sm:w-64">
            <Search class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              v-model="keyword"
              type="text"
              :placeholder="
                activeTab === 'suite'
                  ? '搜索主图模板名称或类目...'
                  : '搜索 A+ 模板名称或类目...'
              "
              class="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-800 outline-none focus:border-indigo-400 dark:border-white/[0.1] dark:bg-[#161c2c] dark:text-slate-100"
            />
            <button
              v-if="keyword"
              type="button"
              @click="keyword = ''"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <!-- ================================================================ -->
        <!-- TAB 1: 主图模板 (1:1 · 8 窗口主附图模板)                           -->
        <!-- ================================================================ -->
        <div v-if="activeTab === 'suite'" class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Layers class="h-4 w-4 text-indigo-500" />
              <span>主图模板库（默认 1:1 比例 · 8 张完整主附图 · 应用后上传产品图 + 产品画像文档即可一键生成）</span>
            </h3>
          </div>

          <div
            v-if="filteredSuiteTemplates.length > 0"
            class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
            <article
              v-for="tpl in filteredSuiteTemplates"
              :key="tpl.id"
              @click="openApplySuiteTemplate(tpl)"
              class="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-xl dark:border-white/[0.09] dark:bg-[#111520] dark:hover:border-indigo-400/60"
            >
              <!-- Main Image 1:1 8-Square Cover Schematic -->
              <div class="relative aspect-[16/9] w-full overflow-hidden">
                <img
                  v-if="tpl.cover_url"
                  :src="tpl.cover_url"
                  :alt="tpl.name"
                  class="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
                <div
                  v-else
                  class="flex h-full w-full flex-col justify-between bg-gradient-to-br p-4 text-white"
                  :class="getSuiteCoverGradient(tpl.category)"
                >
                  <div class="flex items-center justify-between">
                    <span class="rounded-full bg-black/30 px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-sm">
                      {{ tpl.category || '通用爆款' }}
                    </span>
                    <span class="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm">
                      {{ tpl.badge || (tpl.is_system ? '官方主图模板' : '我的主图模板') }}
                    </span>
                  </div>

                  <!-- 8 1:1 Square Grid Schematic -->
                  <div class="my-auto grid grid-cols-4 gap-1.5 rounded-xl bg-black/20 p-2 backdrop-blur-xs">
                    <div
                      v-for="n in 8"
                      :key="n"
                      class="flex aspect-square items-center justify-center rounded-md bg-white/30 font-mono text-[9px] font-bold text-white/95"
                    >
                      {{ n === 1 ? '主图' : `附${n - 1}` }}
                    </div>
                  </div>
                </div>

                <!-- Edit / Delete Controls (Locked official templates are strictly read-only) -->
                <div class="absolute right-2.5 top-2.5 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                  <span
                    v-if="tpl.is_locked"
                    class="rounded-lg bg-black/70 px-2 py-1 text-[10px] font-semibold text-amber-200 backdrop-blur"
                  >
                    官方模板 · 不可修改
                  </span>
                  <template v-else>
                    <button
                      type="button"
                      title="修改此主图模板"
                      @click.stop="openEditTemplateModal(tpl)"
                      class="flex items-center gap-1 rounded-lg bg-black/75 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur hover:bg-black"
                    >
                      <Edit3 class="h-3 w-3" />
                      <span>修改模板</span>
                    </button>
                    <button
                      v-if="tpl.can_delete"
                      type="button"
                      title="删除此主图模板"
                      @click.stop="deleteTemplateItem(tpl)"
                      class="rounded-lg bg-rose-600/90 p-1.5 text-white hover:bg-rose-500"
                    >
                      <Trash2 class="h-3 w-3" />
                    </button>
                  </template>
                </div>
              </div>

              <!-- Card Body -->
              <div class="flex flex-1 flex-col justify-between gap-3 p-4">
                <div>
                  <h4 class="truncate text-sm font-bold text-slate-900 dark:text-white">{{ tpl.name }}</h4>
                  <p class="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {{ tpl.description || '包含 8 窗口 1:1 电商主附图分镜提示词，自动融合客户产品图片与产品画像卖点信息。' }}
                  </p>
                  <div class="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span class="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800 dark:border-indigo-400/25 dark:bg-indigo-500/15 dark:text-indigo-200">
                      主图专用 · {{ tpl.slots?.length || 8 }} 窗口
                    </span>
                    <span class="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono font-semibold text-slate-600 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-300">
                      默认 1:1
                    </span>
                  </div>
                </div>

                <div class="border-t border-slate-100 pt-3 dark:border-white/[0.07]">
                  <button
                    type="button"
                    @click.stop="openApplySuiteTemplate(tpl)"
                    class="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 py-2 text-xs font-bold text-indigo-800 transition hover:bg-indigo-600 hover:text-white dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-600 dark:hover:text-white"
                  >
                    <Layers class="h-3.5 w-3.5" />
                    <span>应用主图模板</span>
                    <ArrowRight class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          </div>

          <div
            v-else
            class="flex min-h-[42vh] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50/50 p-10 text-center dark:border-white/[0.09] dark:bg-white/[0.015]"
          >
            <Layers class="mb-3 h-8 w-8 text-indigo-500" />
            <h3 class="text-base font-bold text-slate-900 dark:text-white">暂无匹配的主图模板</h3>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
              点击右上角「+ 创建主图模板」可新建专属 8 窗口主图模板
            </p>
          </div>
        </div>

        <!-- ================================================================ -->
        <!-- TAB 2: A+ 模板 (21:9 · 最多 8 模块品牌详情页横幅模板)              -->
        <!-- ================================================================ -->
        <div v-else class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <LayoutTemplate class="h-4 w-4 text-indigo-500" />
              <span>A+ 模板库（固定 21:9 超宽画幅 · 最多 8 模块 · 应用后上传产品图 + 产品画像文档即可一键生成）</span>
            </h3>
          </div>

          <div
            v-if="filteredAplusTemplates.length > 0"
            class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
            <article
              v-for="tpl in filteredAplusTemplates"
              :key="tpl.id"
              @click="openApplyAplusTemplate(tpl)"
              class="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-xl dark:border-white/[0.09] dark:bg-[#111520] dark:hover:border-indigo-400/60"
            >
              <!-- A+ 21:9 Stacked Wide Banner Cover Schematic -->
              <div class="relative aspect-[16/9] w-full overflow-hidden">
                <img
                  v-if="tpl.cover_url"
                  :src="tpl.cover_url"
                  :alt="tpl.name"
                  class="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
                <div
                  v-else
                  class="flex h-full w-full flex-col justify-between bg-gradient-to-br p-4 text-white"
                  :class="getAplusCoverGradient(tpl.category)"
                >
                  <div class="flex items-center justify-between">
                    <span class="rounded-full bg-black/30 px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-sm">
                      {{ tpl.category || '通用爆款' }}
                    </span>
                    <span class="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm">
                      {{ tpl.badge || (tpl.is_system ? '官方 A+ 模板' : '我的 A+ 模板') }}
                    </span>
                  </div>

                  <!-- Stacked 21:9 Wide Banner Schematic -->
                  <div class="my-auto space-y-1.5 rounded-xl bg-black/20 p-2.5 backdrop-blur-xs">
                    <div class="flex h-4 w-full items-center justify-between rounded bg-white/40 px-2 text-[9px] font-bold">
                      <span>21:9 品牌首屏海报</span>
                      <span class="font-mono opacity-80">M1</span>
                    </div>
                    <div class="flex h-3.5 w-full items-center justify-between rounded bg-white/30 px-2 text-[9px] font-semibold">
                      <span>核心卖点横幅信息图</span>
                      <span class="font-mono opacity-80">M2</span>
                    </div>
                    <div class="flex h-3.5 w-11/12 items-center justify-between rounded bg-white/25 px-2 text-[9px] font-semibold">
                      <span>场景体验与规格参数横幅</span>
                      <span class="font-mono opacity-80">M3+</span>
                    </div>
                  </div>
                </div>

                <!-- Edit / Delete Controls (Locked official templates are strictly read-only) -->
                <div class="absolute right-2.5 top-2.5 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                  <span
                    v-if="tpl.is_locked"
                    class="rounded-lg bg-black/70 px-2 py-1 text-[10px] font-semibold text-amber-200 backdrop-blur"
                  >
                    官方模板 · 不可修改
                  </span>
                  <template v-else>
                    <button
                      type="button"
                      title="修改此 A+ 模板"
                      @click.stop="openEditTemplateModal(tpl)"
                      class="flex items-center gap-1 rounded-lg bg-black/75 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur hover:bg-black"
                    >
                      <Edit3 class="h-3 w-3" />
                      <span>修改模板</span>
                    </button>
                    <button
                      v-if="tpl.can_delete"
                      type="button"
                      title="删除此 A+ 模板"
                      @click.stop="deleteTemplateItem(tpl)"
                      class="rounded-lg bg-rose-600/90 p-1.5 text-white hover:bg-rose-500"
                    >
                      <Trash2 class="h-3 w-3" />
                    </button>
                  </template>
                </div>
              </div>

              <!-- Card Body -->
              <div class="flex flex-1 flex-col justify-between gap-3 p-4">
                <div>
                  <h4 class="truncate text-sm font-bold text-slate-900 dark:text-white">{{ tpl.name }}</h4>
                  <p class="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {{ tpl.description || '包含全套 21:9 高级电商 A+ 详情页宽幅分镜，自动结合客户产品图与产品画像生成品牌级 A+。' }}
                  </p>
                  <div class="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span class="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800 dark:border-indigo-400/25 dark:bg-indigo-500/15 dark:text-indigo-200">
                      A+ 专用 · {{ tpl.aplus_slots?.length || 8 }} 模块
                    </span>
                    <span class="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono font-semibold text-slate-600 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-300">
                      固定 21:9
                    </span>
                  </div>
                </div>

                <div class="border-t border-slate-100 pt-3 dark:border-white/[0.07]">
                  <button
                    type="button"
                    @click.stop="openApplyAplusTemplate(tpl)"
                    class="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 py-2 text-xs font-bold text-indigo-800 transition hover:bg-indigo-600 hover:text-white dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-600 dark:hover:text-white"
                  >
                    <LayoutTemplate class="h-3.5 w-3.5" />
                    <span>应用 A+ 模板</span>
                    <ArrowRight class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          </div>

          <div
            v-else
            class="flex min-h-[42vh] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50/50 p-10 text-center dark:border-white/[0.09] dark:bg-white/[0.015]"
          >
            <LayoutTemplate class="mb-3 h-8 w-8 text-indigo-500" />
            <h3 class="text-base font-bold text-slate-900 dark:text-white">暂无匹配的 A+ 模板</h3>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
              点击右上角「+ 创建 A+ 模板」可新建专属 21:9 品牌详情 A+ 模板
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- ====================================================================== -->
    <!-- MODAL 1: Focused Apply Modal (Separated for 主图模板 / A+ 模板)          -->
    <!-- ====================================================================== -->
    <Teleport to="body">
      <div
        v-if="applyModalOpen"
        @click.self="applyModalOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      >
        <div
          class="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.12] dark:bg-[#101420]"
        >
          <!-- Modal Header -->
          <div class="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.08]">
            <div>
              <div class="flex items-center gap-2">
                <span
                  class="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200"
                >
                  {{ modalPreviewMode === 'aplus' ? 'A+ 模板 · 21:9' : '主图模板 · 1:1' }}
                </span>
                <h3 class="text-base font-bold text-slate-900 dark:text-white">
                  {{ inspectingTemplate?.name }}
                </h3>
              </div>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
                点击下方应用后将跳转至{{ modalPreviewMode === 'aplus' ? '「一套A+」' : '「一套主图」' }}，上传您的产品图片 + 产品画像文档（含产品卖点与基本信息）即可一键出图
              </p>
            </div>
            <button
              type="button"
              @click="applyModalOpen = false"
              class="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <!-- Modal Body -->
          <div class="flex-1 space-y-4 overflow-y-auto p-5">
            <!-- 3-Step Workflow Guide Banner -->
            <div class="grid grid-cols-1 gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/60 p-3 text-xs sm:grid-cols-3 dark:border-indigo-400/25 dark:bg-indigo-500/[0.08]">
              <div class="flex items-center gap-2 font-semibold text-indigo-900 dark:text-indigo-200">
                <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">1</span>
                <span>应用当前{{ modalPreviewMode === 'aplus' ? ' A+ 模板' : '主图模板' }}</span>
              </div>
              <div class="flex items-center gap-2 font-semibold text-indigo-900 dark:text-indigo-200">
                <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">2</span>
                <span>上传产品图片 + 产品画像文档</span>
              </div>
              <div class="flex items-center gap-2 font-semibold text-indigo-900 dark:text-indigo-200">
                <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">3</span>
                <span>一键生成含卖点与基本信息的套图</span>
              </div>
            </div>

            <!-- Optional Product Photo Pre-attach -->
            <div class="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-white/[0.08] dark:bg-[#151b2b]">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <div
                    v-if="attachProductUrl"
                    class="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-indigo-300 bg-white dark:bg-[#0b0e16]"
                  >
                    <img :src="attachProductUrl" alt="产品照片" class="h-full w-full object-contain" />
                  </div>
                  <div
                    v-else
                    class="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400 dark:border-white/[0.15] dark:bg-[#0b0e16]"
                  >
                    <ImageIcon class="h-5 w-5" />
                  </div>

                  <div>
                    <div class="text-xs font-bold text-slate-900 dark:text-white">
                      {{ attachProductUrl ? '已预选产品图片（跳转后继续上传产品画像文档即可生成）' : '产品图片与产品画像文档可在跳转后的工作台直接上传' }}
                    </div>
                    <p class="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <FileText class="h-3 w-3 shrink-0 text-indigo-500" />
                      <span>工作台支持一键上传 Word (.docx) / TXT / MD / CSV / PDF 产品画像文档，也提供标准填写模板下载</span>
                    </p>
                  </div>
                </div>

                <div class="flex items-center gap-2">
                  <input
                    ref="attachFileInputRef"
                    type="file"
                    accept="image/*"
                    class="hidden"
                    @change="onAttachProductFile"
                  />
                  <button
                    type="button"
                    :disabled="uploadingAttachProduct"
                    @click="attachFileInputRef?.click()"
                    class="flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-200"
                  >
                    <Loader2 v-if="uploadingAttachProduct" class="h-3.5 w-3.5 animate-spin" />
                    <Upload v-else class="h-3.5 w-3.5" />
                    <span>{{ attachProductUrl ? '更换预选图' : '预选产品图（可选）' }}</span>
                  </button>
                </div>
              </div>

              <!-- Quick pick from temporary Brush Drafts if present -->
              <div
                v-if="props.brushDrafts && props.brushDrafts.length > 0"
                class="mt-3 flex items-center gap-2 overflow-x-auto border-t border-slate-200/80 pt-2.5 dark:border-white/[0.07]"
              >
                <span class="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">或选用画笔草稿：</span>
                <button
                  v-for="d in props.brushDrafts"
                  :key="d.id"
                  type="button"
                  @click="attachProductUrl = d.url"
                  class="flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition"
                  :class="
                    attachProductUrl === d.url
                      ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/25 dark:text-white'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-white/[0.1] dark:bg-[#0e131f] dark:text-slate-200'
                  "
                >
                  <img :src="d.url" :alt="d.title" class="h-5 w-5 rounded object-cover" />
                  <span class="max-w-[80px] truncate">{{ d.title }}</span>
                </button>
              </div>
            </div>

            <!-- Template Slot Prompts Preview -->
            <div v-if="inspectingTemplate" class="space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <Bookmark class="h-3.5 w-3.5 text-indigo-500" />
                  <span>
                    {{
                      modalPreviewMode === 'aplus'
                        ? `包含 ${inspectingTemplate.aplus_slots?.length || 8} 个 21:9 A+ 横幅模块提示词`
                        : `包含 ${inspectingTemplate.slots?.length || 8} 个 1:1 主附图窗口提示词`
                    }}
                  </span>
                </span>

                <span
                  v-if="inspectingTemplate.is_locked"
                  class="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-white/[0.08] dark:text-slate-300"
                >
                  官方模板 · 不可修改
                </span>
                <button
                  v-else
                  type="button"
                  @click="applyModalOpen = false; openEditTemplateModal(inspectingTemplate)"
                  class="flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                >
                  <Edit3 class="h-3.5 w-3.5" />
                  <span>修改此模板提示词</span>
                </button>
              </div>

              <div class="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                <div
                  v-for="(s, idx) in modalPreviewMode === 'aplus'
                    ? inspectingTemplate.aplus_slots && inspectingTemplate.aplus_slots.length > 0
                      ? inspectingTemplate.aplus_slots
                      : DEFAULT_APLUS_MODULES
                    : inspectingTemplate.slots && inspectingTemplate.slots.length > 0
                      ? inspectingTemplate.slots
                      : DEFAULT_MAIN_SLOTS"
                  :key="idx"
                  class="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-white/[0.07] dark:bg-[#141a28]"
                >
                  <div class="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    #{{ idx + 1 }} {{ s.name }}
                  </div>
                  <p class="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {{ s.prompt }}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <!-- Modal Primary Action Footer -->
          <div class="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50/90 px-5 py-4 dark:border-white/[0.08] dark:bg-[#131826]">
            <button
              type="button"
              @click="applyModalOpen = false"
              class="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:bg-[#151b2b] dark:text-slate-300"
            >
              取消
            </button>

            <button
              v-if="modalPreviewMode === 'suite'"
              type="button"
              @click="confirmJumpToSuite"
              class="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-2.5 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110"
            >
              <Layers class="h-4 w-4" />
              <span>应用此主图模板 → 前往「一套主图」上传产品图与产品画像</span>
              <ArrowRight class="h-3.5 w-3.5" />
            </button>

            <button
              v-else
              type="button"
              @click="confirmJumpToAplus"
              class="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-6 py-2.5 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110"
            >
              <LayoutTemplate class="h-4 w-4" />
              <span>应用此 A+ 模板 → 前往「一套A+」上传产品图与产品画像</span>
              <ArrowRight class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ====================================================================== -->
    <!-- MODAL 2: Separated Create / Edit Template Modal ('suite' OR 'aplus')   -->
    <!-- ====================================================================== -->
    <Teleport to="body">
      <div
        v-if="tplEditorOpen"
        @click.self="tplEditorOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      >
        <div
          class="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.12] dark:bg-[#101420]"
        >
          <div class="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-white/[0.08]">
            <div class="flex items-center gap-2">
              <span
                class="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200"
              >
                {{ editingTplType === 'aplus' ? 'A+ 模板 · 21:9' : '主图模板 · 1:1' }}
              </span>
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">
                {{
                  editingTplId
                    ? editingTplType === 'aplus'
                      ? '修改 A+ 模板（21:9 宽幅模块）'
                      : '修改主图模板（1:1 · 8 窗口）'
                    : editingTplType === 'aplus'
                      ? '创建新 A+ 模板（21:9 宽幅模块）'
                      : '创建新主图模板（1:1 · 8 窗口）'
                }}
              </h3>
            </div>
            <button
              type="button"
              @click="tplEditorOpen = false"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="flex-1 space-y-4 overflow-y-auto p-5">
            <!-- Basic Info + Cover Upload -->
            <div class="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div class="md:col-span-4">
                <label class="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  模板封面样图（选填）
                </label>
                <input
                  ref="coverFileInputRef"
                  type="file"
                  accept="image/*"
                  class="hidden"
                  @change="onCoverFileChange"
                />
                <div
                  v-if="tplForm.cover_url"
                  class="group relative aspect-[16/10] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/[0.1]"
                >
                  <img :src="tplForm.cover_url" alt="封面" class="h-full w-full object-cover" />
                  <div class="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      @click="coverFileInputRef?.click()"
                      class="rounded-lg bg-white/20 px-2.5 py-1 text-xs text-white backdrop-blur"
                    >
                      更换
                    </button>
                    <button
                      type="button"
                      @click="tplForm.cover_url = ''"
                      class="rounded-lg bg-rose-500 p-1 text-white"
                    >
                      <X class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <button
                  v-else
                  type="button"
                  :disabled="uploadingCover"
                  @click="coverFileInputRef?.click()"
                  class="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500 hover:border-indigo-400 dark:border-white/[0.15] dark:bg-[#151b2b] dark:text-slate-400"
                >
                  <Loader2 v-if="uploadingCover" class="h-5 w-5 animate-spin text-indigo-500" />
                  <Upload v-else class="h-5 w-5" />
                  <span>上传风格样图封面</span>
                </button>
              </div>

              <div class="space-y-3 md:col-span-8">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div class="space-y-1 sm:col-span-2">
                    <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">模板名称</label>
                    <input
                      v-model="tplForm.name"
                      type="text"
                      maxlength="60"
                      :placeholder="
                        editingTplType === 'aplus'
                          ? '例如：科技旗舰 21:9 品牌故事 A+ 模板'
                          : '例如：厨房小家电暖阳高转化主图模板'
                      "
                      class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-[#151b2b] dark:text-white"
                    />
                  </div>
                  <div class="space-y-1">
                    <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">类目分类</label>
                    <input
                      v-model="tplForm.category"
                      type="text"
                      maxlength="20"
                      placeholder="通用爆款 / 家居生活..."
                      class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-[#151b2b] dark:text-white"
                    />
                  </div>
                </div>

                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div class="space-y-1">
                    <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">角标标签</label>
                    <input
                      v-model="tplForm.badge"
                      type="text"
                      maxlength="16"
                      placeholder="我的模板"
                      class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-[#151b2b] dark:text-white"
                    />
                  </div>
                  <div class="space-y-1 sm:col-span-2">
                    <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">风格描述</label>
                    <input
                      v-model="tplForm.description"
                      type="text"
                      maxlength="200"
                      placeholder="简要说明适用产品与视觉卖点风格..."
                      class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-[#151b2b] dark:text-white"
                    />
                  </div>
                </div>
              </div>
            </div>

            <!-- Section Header for Prompts -->
            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-white/[0.08]">
              <div class="text-xs font-bold text-slate-800 dark:text-slate-100">
                {{
                  editingTplType === 'aplus'
                    ? `A+ 横幅模块提示词配置（${tplForm.aplus_slots.length}/${MAX_APLUS_MODULES} 个模块 · 固定 21:9）`
                    : '一套主图 8 窗口提示词配置（默认 1:1 比例）'
                }}
              </div>

              <button
                v-if="editingTplType === 'aplus' && tplForm.aplus_slots.length < MAX_APLUS_MODULES"
                type="button"
                @click="addAplusSlotInEditor"
                class="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-200"
              >
                <Plus class="h-3 w-3" />
                <span>新增 A+ 模块</span>
              </button>
            </div>

            <!-- Main Image 8 Slots Editor -->
            <div v-if="editingTplType === 'suite'" class="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div
                v-for="(slot, idx) in tplForm.slots"
                :key="`main-${idx}`"
                class="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-white/[0.08] dark:bg-[#151b2b]"
              >
                <div class="flex items-center gap-2">
                  <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-indigo-600 font-mono text-[11px] font-bold text-white">
                    {{ idx + 1 }}
                  </span>
                  <input
                    v-model="slot.name"
                    type="text"
                    maxlength="40"
                    class="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-white/[0.1] dark:bg-[#0e131f] dark:text-white"
                  />
                </div>
                <textarea
                  v-model="slot.prompt"
                  rows="3"
                  class="w-full resize-none rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-white/[0.1] dark:bg-[#0e131f] dark:text-slate-200"
                />
              </div>
            </div>

            <!-- A+ Up-to-8 Modules Editor -->
            <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div
                v-for="(slot, idx) in tplForm.aplus_slots"
                :key="`aplus-${idx}`"
                class="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-white/[0.08] dark:bg-[#151b2b]"
              >
                <div class="flex items-center gap-2">
                  <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-indigo-600 font-mono text-[11px] font-bold text-white">
                    {{ idx + 1 }}
                  </span>
                  <input
                    v-model="slot.name"
                    type="text"
                    maxlength="48"
                    class="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-white/[0.1] dark:bg-[#0e131f] dark:text-white"
                  />
                  <button
                    v-if="tplForm.aplus_slots.length > 1"
                    type="button"
                    @click="removeAplusSlotInEditor(idx)"
                    class="text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  v-model="slot.prompt"
                  rows="3"
                  class="w-full resize-none rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-white/[0.1] dark:bg-[#0e131f] dark:text-slate-200"
                />
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-white/[0.08]">
            <button
              type="button"
              @click="tplEditorOpen = false"
              class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300"
            >
              取消
            </button>
            <button
              type="button"
              :disabled="savingTpl"
              @click="saveTemplateEditor"
              class="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Loader2 v-if="savingTpl" class="h-3.5 w-3.5 animate-spin" />
              <Save v-else class="h-3.5 w-3.5" />
              <span>{{ editingTplType === 'aplus' ? '保存 A+ 模板' : '保存主图模板' }}</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
