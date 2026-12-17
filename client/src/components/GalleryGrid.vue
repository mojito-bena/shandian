<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import {
  AlertCircle,
  Brush,
  Check,
  Copy,
  Download,
  Edit3,
  Film,
  Filter,
  FolderPlus,
  Heart,
  Image as ImageIcon,
  ImageOff,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
  Wand2,
  X
} from 'lucide-vue-next';
import type { GenerationItem, PromptPreset, WorkCategory } from '../types';

export type ModeFilterKey = 'all' | 't2i,i2i' | 'ecom' | 'material' | 'suite' | 'aplus' | 't2v' | 'i2v' | 't2v,i2v';

const props = defineProps<{
  items: GenerationItem[];
  presets: PromptPreset[];
  loading: boolean;
  fullWidth?: boolean;
  showCategoryBar?: boolean;
  isVideoWorksView?: boolean;
  isFavoritesView?: boolean;
  categories?: WorkCategory[];
  selectedModeFilter?: ModeFilterKey;
  selectedCategoryId?: string;
}>();

const emit = defineEmits<{
  (e: 'preview', item: GenerationItem): void;
  (e: 'reuse', item: GenerationItem): void;
  (e: 'toVideo', item: GenerationItem): void;
  (e: 'favorite', item: GenerationItem): void;
  (e: 'retry', item: GenerationItem): void;
  (e: 'delete', item: GenerationItem): void;
  (e: 'openBrush', payload: { url: string; title?: string }): void;
  (e: 'usePreset', preset: PromptPreset): void;
  (e: 'update:selectedModeFilter', val: ModeFilterKey): void;
  (e: 'update:selectedCategoryId', val: string): void;
  (e: 'createCategory', payload: { name: string; color: string }): void;
  (e: 'updateCategory', payload: { id: string; name: string; color: string }): void;
  (e: 'deleteCategory', category: WorkCategory): void;
  (e: 'assignCategory', payload: { item: GenerationItem; categoryId: string | null }): void;
}>();

const imageModeFilters: { id: ModeFilterKey; label: string }[] = [
  { id: 'all', label: '全部图片' },
  { id: 't2i,i2i', label: '文生图 / 图生图' },
  { id: 'ecom', label: '电商生图' },
  { id: 'material', label: '材质替换' },
  { id: 'suite', label: '一套主图' },
  { id: 'aplus', label: '一套A+' }
];

const videoModeFilters: { id: ModeFilterKey; label: string }[] = [
  { id: 'all', label: '全部视频' },
  { id: 't2v', label: '文生视频' },
  { id: 'i2v', label: '图生视频' }
];

const modeFilters = computed(() => (props.isVideoWorksView ? videoModeFilters : imageModeFilters));

const colorOptions = [
  { id: 'indigo', label: '靛蓝', dot: 'bg-indigo-500', badge: 'bg-indigo-500/90 text-white' },
  { id: 'amber', label: '琥珀', dot: 'bg-amber-500', badge: 'bg-amber-500/90 text-white' },
  { id: 'emerald', label: '翠绿', dot: 'bg-emerald-500', badge: 'bg-emerald-500/90 text-white' },
  { id: 'rose', label: '玫瑰', dot: 'bg-rose-500', badge: 'bg-rose-500/90 text-white' },
  { id: 'violet', label: '紫罗兰', dot: 'bg-violet-500', badge: 'bg-violet-500/90 text-white' },
  { id: 'cyan', label: '青蓝', dot: 'bg-cyan-500', badge: 'bg-cyan-500/90 text-white' }
];

const categoryModalOpen = ref(false);
const editingCategoryId = ref<string | null>(null);
const categoryForm = reactive({
  name: '',
  color: 'indigo'
});

const openMenuItemId = ref<string | null>(null);
const reloadTokens = reactive<Record<string, number>>({});
const imgLoadFailed = reactive<Record<string, boolean>>({});

function reloadCardImage(item: GenerationItem) {
  imgLoadFailed[item.id] = false;
  reloadTokens[item.id] = Date.now();
}

const categoryList = computed(() => props.categories || []);
const activeModeFilter = computed(() => props.selectedModeFilter || 'all');
const activeCategoryId = computed(() => props.selectedCategoryId || 'all');

function getColorMeta(color?: string) {
  return colorOptions.find((c) => c.id === color) || colorOptions[0];
}

function openCreateCategoryModal() {
  editingCategoryId.value = null;
  categoryForm.name = '';
  categoryForm.color = 'indigo';
  categoryModalOpen.value = true;
}

function openEditCategoryModal(cat: WorkCategory) {
  editingCategoryId.value = cat.id;
  categoryForm.name = cat.name;
  categoryForm.color = cat.color || 'indigo';
  categoryModalOpen.value = true;
}

function submitCategoryForm() {
  const cleanName = categoryForm.name.trim();
  if (!cleanName) return;
  if (editingCategoryId.value) {
    emit('updateCategory', {
      id: editingCategoryId.value,
      name: cleanName,
      color: categoryForm.color
    });
  } else {
    emit('createCategory', {
      name: cleanName,
      color: categoryForm.color
    });
  }
  categoryModalOpen.value = false;
}

function toggleAssignMenu(itemId: string) {
  openMenuItemId.value = openMenuItemId.value === itemId ? null : itemId;
}

function chooseItemCategory(item: GenerationItem, categoryId: string | null) {
  emit('assignCategory', { item, categoryId });
  openMenuItemId.value = null;
}

function handleDocumentClick(e: MouseEvent) {
  const target = e.target as HTMLElement | null;
  if (openMenuItemId.value && !target?.closest('[data-category-popover]')) {
    openMenuItemId.value = null;
  }
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick);
});

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick);
});

function isNativeVideo(item: GenerationItem) {
  return (
    item.media_type === 'video' &&
    item.mime_type &&
    item.mime_type.startsWith('video/')
  );
}

function handleVideoHover(e: MouseEvent, play: boolean) {
  const el = e.currentTarget as HTMLElement;
  const video = el.querySelector('video');
  if (!video) return;
  if (play) {
    video.play().catch(() => {});
  } else {
    video.pause();
  }
}

function downloadItem(item: GenerationItem) {
  if (!item.output_url) return;
  const a = document.createElement('a');
  a.href = item.output_url;
  const ext = item.output_url.split('.').pop() || 'png';
  a.download = `vision-studio-${item.id}.${ext}`;
  a.click();
}
</script>

<template>
  <section class="studio-dot-canvas flex-1 overflow-y-auto bg-slate-100/45 p-4 transition-colors duration-200 dark:bg-[#080b12] lg:p-5">
    <!-- Top Function & Custom Category Capsule Filter Bar (shown in All Works) -->
    <div
      v-if="props.showCategoryBar"
      class="mb-4 space-y-2.5 rounded-3xl border border-slate-200/85 bg-white/92 p-4 shadow-2xs backdrop-blur-md dark:border-white/[0.08] dark:bg-[#0e1320]/92"
    >
      <!-- Row 1: Function Source Filter -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="mr-1 flex items-center gap-1 text-xs font-extrabold text-slate-800 dark:text-slate-100">
            <Filter class="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-300" />
            <span>来源筛选</span>
          </span>
          <button
            v-for="mf in modeFilters"
            :key="mf.id"
            type="button"
            @click="emit('update:selectedModeFilter', mf.id)"
            class="rounded-full border px-3 py-1 text-xs font-bold transition"
            :class="
              activeModeFilter === mf.id
                ? 'border-indigo-500 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white hover:text-indigo-700 dark:border-white/[0.08] dark:bg-[#161e30] dark:text-slate-200 dark:hover:border-indigo-400/70'
            "
          >
            {{ mf.label }}
          </button>
        </div>

        <span class="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-bold text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
          共 {{ props.items.length }} {{ props.isVideoWorksView ? '条视频作品' : '张图片作品' }}
        </span>
      </div>

      <!-- Row 2: User Custom Categories -->
      <div class="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-white/[0.07]">
        <span class="mr-1 flex items-center gap-1 text-xs font-extrabold text-slate-800 dark:text-slate-100">
          <Layers class="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-300" />
          <span>归档分类</span>
        </span>

        <button
          type="button"
          @click="emit('update:selectedCategoryId', 'all')"
          class="rounded-full border px-3 py-1 text-xs font-bold transition"
          :class="
            activeCategoryId === 'all'
              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300/60 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#161e30] dark:text-slate-200'
          "
        >
          全部分类
        </button>

        <button
          type="button"
          @click="emit('update:selectedCategoryId', 'uncategorized')"
          class="rounded-full border px-3 py-1 text-xs font-bold transition"
          :class="
            activeCategoryId === 'uncategorized'
              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300/60 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#161e30] dark:text-slate-200'
          "
        >
          未分类
        </button>

        <div
          v-for="cat in categoryList"
          :key="cat.id"
          class="group/cat inline-flex items-center rounded-full border transition"
          :class="
            activeCategoryId === cat.id
              ? 'border-indigo-500 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-300/60 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#161e30] dark:text-slate-200'
          "
        >
          <button
            type="button"
            @click="emit('update:selectedCategoryId', cat.id)"
            class="flex items-center gap-1.5 px-3 py-1 text-xs font-bold"
          >
            <span class="h-2 w-2 rounded-full" :class="getColorMeta(cat.color).dot" />
            <span>{{ cat.name }}</span>
            <span class="font-mono text-[10px] opacity-75">({{ cat.item_count }})</span>
          </button>
          <button
            type="button"
            title="重命名分类"
            @click.stop="openEditCategoryModal(cat)"
            class="px-1 py-1 text-slate-400 opacity-0 transition hover:text-indigo-600 group-hover/cat:opacity-100 dark:hover:text-white"
          >
            <Edit3 class="h-3 w-3" />
          </button>
          <button
            type="button"
            title="删除分类（不删除图片）"
            @click.stop="emit('deleteCategory', cat)"
            class="pr-2 py-1 text-slate-400 opacity-0 transition hover:text-rose-500 group-hover/cat:opacity-100 dark:hover:text-rose-400"
          >
            <X class="h-3 w-3" />
          </button>
        </div>

        <button
          type="button"
          @click="openCreateCategoryModal"
          class="inline-flex items-center gap-1 rounded-full border border-dashed border-indigo-400 bg-indigo-50/70 px-3 py-1 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-400/70 dark:bg-indigo-500/20 dark:text-indigo-200"
        >
          <Plus class="h-3.5 w-3.5" />
          <span>新建分类</span>
        </button>
      </div>
    </div>

    <!-- Favorites Header Bar (when in Favorites full-width view) -->
    <div
      v-else-if="props.isFavoritesView"
      class="mb-4 flex items-center justify-between rounded-3xl border border-slate-200/85 bg-white/92 px-5 py-3.5 shadow-2xs backdrop-blur-md dark:border-white/[0.08] dark:bg-[#0e1320]/92"
    >
      <div class="flex items-center gap-2">
        <Heart class="h-4 w-4 fill-rose-500 text-rose-500" />
        <h2 class="text-sm font-extrabold text-slate-900 dark:text-white">我的精选收藏作品</h2>
      </div>
      <span class="rounded-full bg-rose-50 px-3 py-1 font-mono text-xs font-bold text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
        共 {{ props.items.length }} 张收藏图片
      </span>
    </div>

    <!-- Loading skeleton -->
    <div
      v-if="props.loading && props.items.length === 0"
      class="grid"
      :class="
        props.fullWidth
          ? 'grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8'
          : 'grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'
      "
    >
      <div
        v-for="n in props.fullWidth ? 16 : 8"
        :key="n"
        class="aspect-square rounded-2xl border border-slate-200/80 bg-slate-50 animate-shimmer dark:border-white/[0.06] dark:bg-white/[0.02]"
      />
    </div>

    <!-- Empty State -->
    <div
      v-else-if="props.items.length === 0"
      class="flex min-h-[62vh] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50/50 px-6 py-14 text-center dark:border-white/[0.1] dark:bg-white/[0.015]"
    >
      <div
        class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-cyan-50 ring-1 ring-indigo-200/80 dark:from-indigo-500/20 dark:to-cyan-500/20 dark:ring-indigo-400/25"
      >
        <Heart v-if="props.isFavoritesView" class="h-7 w-7 text-rose-500" />
        <Sparkles v-else class="h-7 w-7 text-indigo-600 dark:text-indigo-300" />
      </div>
      <h2 class="text-lg font-semibold text-slate-900 dark:text-white">
        {{
          props.isFavoritesView
            ? '暂无收藏的图片'
            : props.showCategoryBar && (activeModeFilter !== 'all' || activeCategoryId !== 'all')
              ? '当前筛选条件下暂无作品'
              : '开始你的第一次 AI 视觉创作'
        }}
      </h2>
      <p class="mt-2 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-300">
        {{
          props.isFavoritesView
            ? '在「图片」或「全部作品」中点击作品上的爱心图标即可收藏到这里。'
            : props.showCategoryBar && (activeModeFilter !== 'all' || activeCategoryId !== 'all')
              ? '可以切换上方功能来源或自定义分类，或在作品卡片右下角点击分类图标将图片归入该分类。'
              : props.isVideoWorksView
                ? '在「视频」工作台使用 Seedance / Wan3.0 / HappyWan / MiniMax H3 / grok_imagine 等模型生成视频后，所有视频作品都会自动汇总在这里。'
                : '在「图片」、「电商生图」、「材质替换」、「一套主图」或「一套A+」中生成作品后，所有图片成品都会自动汇总在这里。'
        }}
      </p>

      <button
        v-if="props.showCategoryBar && (activeModeFilter !== 'all' || activeCategoryId !== 'all')"
        type="button"
        @click="
          emit('update:selectedModeFilter', 'all');
          emit('update:selectedCategoryId', 'all');
        "
        class="mt-4 rounded-xl border border-indigo-400 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-400/60 dark:bg-indigo-500/25 dark:text-white"
      >
        重置筛选，查看全部作品
      </button>

      <div
        v-else-if="!props.isFavoritesView && !props.showCategoryBar && props.presets.length"
        class="mt-7 grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <button
          v-for="preset in props.presets.slice(0, 4)"
          :key="preset.title"
          type="button"
          @click="emit('usePreset', preset)"
          class="group rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50/30 hover:shadow-sm dark:border-white/[0.08] dark:bg-[#121622] dark:shadow-none dark:hover:border-indigo-400/45 dark:hover:bg-[#171c2b]"
        >
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-800 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-200">
              {{ preset.title }}
            </span>
            <span
              class="rounded-full px-2 py-0.5 text-[10px] font-medium"
              :class="
                preset.media_type === 'video'
                  ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300'
                  : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
              "
            >
              {{ preset.media_type === 'video' ? '视频灵感' : '图片灵感' }} · {{ preset.aspect_ratio }}
            </span>
          </div>
          <p class="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {{ preset.prompt }}
          </p>
        </button>
      </div>
    </div>

    <!-- Masonry / Responsive Card Grid -->
    <div
      v-else
      class="grid"
      :class="
        props.isVideoWorksView
          ? 'grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
          : props.fullWidth
            ? 'grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8'
            : 'grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'
      "
    >
      <article
        v-for="item in props.items"
        :key="item.id"
        @mouseenter="handleVideoHover($event, true)"
        @mouseleave="handleVideoHover($event, false)"
        class="group relative flex flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs transition hover:border-indigo-300 hover:shadow-lg hover:shadow-slate-200/70 dark:border-white/[0.08] dark:bg-[#111827] dark:shadow-none dark:hover:border-indigo-400/45 dark:hover:shadow-xl dark:hover:shadow-black/40"
      >
        <!-- Media Preview Area -->
        <div
          class="relative w-full overflow-hidden rounded-t-2xl bg-slate-100 dark:bg-[#0a0d14]"
          :class="[
            props.isVideoWorksView ? 'aspect-video' : props.fullWidth ? 'aspect-square' : 'aspect-[4/3]',
            { 'cursor-pointer': item.status === 'succeeded' }
          ]"
          @click="item.status === 'succeeded' && emit('preview', item)"
        >
          <!-- Running / Queued State -->
          <div
            v-if="item.status === 'queued' || item.status === 'running'"
            class="flex h-full w-full flex-col items-center justify-center p-4 text-center animate-shimmer"
          >
            <div class="mb-2 flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-100/80 ring-1 ring-indigo-300/60 dark:bg-indigo-500/15 dark:ring-indigo-400/30">
              <Loader2 class="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-300" />
            </div>
            <p class="text-[11px] font-medium text-slate-700 dark:text-slate-200">
              {{ item.remote_status || (item.status === 'queued' ? '任务排队中...' : '正在生成...') }}
            </p>
            <span class="mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-300">{{ item.progress }}%</span>
          </div>

          <!-- Failed State -->
          <div
            v-else-if="item.status === 'failed'"
            class="relative flex h-full w-full flex-col items-center justify-center text-center"
            :class="props.fullWidth ? 'p-3' : 'p-5'"
          >
            <!-- Top-right quick Retry & Delete -->
            <div class="absolute right-1.5 top-1.5 z-10 flex items-center gap-1">
              <button
                type="button"
                title="重新生成"
                @click.stop="emit('retry', item)"
                class="flex h-6 w-6 items-center justify-center rounded-lg bg-white/95 text-indigo-600 shadow-xs ring-1 ring-slate-200/80 transition hover:bg-indigo-500 hover:text-white dark:bg-[#141926]/95 dark:text-indigo-300 dark:ring-white/[0.15] dark:hover:bg-indigo-500 dark:hover:text-white"
              >
                <RefreshCw class="h-3 w-3" />
              </button>
              <button
                type="button"
                title="删除"
                @click.stop="emit('delete', item)"
                class="flex h-6 w-6 items-center justify-center rounded-lg bg-white/95 text-rose-600 shadow-xs ring-1 ring-slate-200/80 transition hover:bg-rose-500 hover:text-white dark:bg-[#141926]/95 dark:text-rose-400 dark:ring-white/[0.15] dark:hover:bg-rose-500 dark:hover:text-white"
              >
                <Trash2 class="h-3 w-3" />
              </button>
            </div>

            <div class="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <AlertCircle class="h-4.5 w-4.5" />
            </div>
            <p class="text-[11px] font-semibold leading-snug text-rose-600 dark:text-rose-300">
              生成图片失败请重试，积分已全部返还
            </p>
            <p
              v-if="item.error_message"
              class="mt-1 max-w-full text-[10px] leading-relaxed text-slate-500 dark:text-slate-300"
              :class="props.fullWidth ? 'line-clamp-2' : 'line-clamp-3'"
              :title="item.error_message"
            >
              {{ item.error_message }}
            </p>
            <button
              v-if="!props.fullWidth"
              type="button"
              @click.stop="emit('retry', item)"
              class="mt-3 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-50 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.1]"
            >
              <RefreshCw class="h-3.5 w-3.5" />
              <span>重试任务</span>
            </button>
          </div>

          <!-- Succeeded Media -->
          <template v-else>
            <video
              v-if="isNativeVideo(item)"
              :src="item.output_url"
              muted
              loop
              playsinline
              class="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />
            <div
              v-else-if="imgLoadFailed[item.id]"
              @click.stop
              class="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-amber-50/80 p-3 text-center dark:bg-amber-500/10"
            >
              <ImageOff class="h-5 w-5 text-amber-500" />
              <span class="text-[10px] font-semibold text-slate-700 dark:text-slate-200">图片读取失败</span>
              <button
                type="button"
                @click.stop="reloadCardImage(item)"
                class="flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-indigo-500"
              >
                <RefreshCw class="h-2.5 w-2.5" />
                <span>刷新重读</span>
              </button>
            </div>
            <img
              v-else
              :key="`${item.id}-${reloadTokens[item.id] || 0}`"
              :src="`${item.output_url}${item.output_url.includes('?') ? '&' : '?'}v=${encodeURIComponent(item.updated_at || item.id)}${reloadTokens[item.id] ? `&reload=${reloadTokens[item.id]}` : ''}`"
              :alt="item.prompt"
              loading="lazy"
              @load="imgLoadFailed[item.id] = false"
              @error="imgLoadFailed[item.id] = true"
              class="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />

            <!-- Top Badges -->
            <div class="pointer-events-none absolute left-2 top-2 flex flex-wrap items-center gap-1">
              <span
                class="flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-slate-100 backdrop-blur"
              >
                <Film v-if="item.media_type === 'video'" class="h-2.5 w-2.5 text-cyan-300" />
                <ImageIcon v-else class="h-2.5 w-2.5 text-indigo-300" />
                <span>{{ item.media_type === 'video' ? `${item.duration || 5}s` : item.aspect_ratio }}</span>
              </span>
              <span
                v-if="item.mode === 'ecom'"
                class="rounded-full bg-indigo-500/90 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur"
              >
                电商
              </span>
              <span
                v-else-if="item.mode === 'material'"
                class="rounded-full bg-violet-500/90 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur"
              >
                材质
              </span>
              <span
                v-else-if="item.mode === 'suite'"
                class="rounded-full bg-amber-500/95 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur"
              >
                套图
              </span>
              <span
                v-else-if="item.mode === 'aplus'"
                class="rounded-full bg-emerald-600/95 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur"
              >
                A+
              </span>
              <span
                v-if="item.category_name"
                class="rounded-full px-1.5 py-0.5 text-[9px] font-medium backdrop-blur"
                :class="getColorMeta(item.category_color).badge"
              >
                {{ item.category_name }}
              </span>
            </div>

            <!-- Play badge for videos -->
            <div
              v-if="item.media_type === 'video'"
              class="pointer-events-none absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur transition group-hover:scale-110"
            >
              <Play class="h-3 w-3 translate-x-[1px] fill-current" />
            </div>

            <!-- Hover quick actions -->
            <div
              class="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100"
            >
              <button
                v-if="item.media_type === 'image'"
                type="button"
                title="画笔涂鸦复用"
                @click.stop="emit('openBrush', { url: item.output_url, title: item.prompt.slice(0, 18) })"
                class="rounded-lg bg-amber-500/90 p-1.5 text-slate-950 backdrop-blur transition hover:bg-amber-400"
              >
                <Brush class="h-3.5 w-3.5" />
              </button>
              <button
                v-if="item.media_type === 'image'"
                type="button"
                title="刷新重新读取图片"
                @click.stop="reloadCardImage(item)"
                class="rounded-lg bg-black/65 p-1.5 text-slate-200 backdrop-blur transition hover:bg-black/85 hover:text-white"
              >
                <RefreshCw class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="收藏"
                @click.stop="emit('favorite', item)"
                class="rounded-lg bg-black/65 p-1.5 backdrop-blur transition hover:bg-black/85"
                :class="item.is_favorite ? 'text-rose-400' : 'text-slate-200 hover:text-white'"
              >
                <Heart class="h-3.5 w-3.5" :class="{ 'fill-current': item.is_favorite }" />
              </button>
              <button
                type="button"
                title="下载原文件"
                @click.stop="downloadItem(item)"
                class="rounded-lg bg-black/65 p-1.5 text-slate-200 backdrop-blur transition hover:bg-black/85 hover:text-white"
              >
                <Download class="h-3.5 w-3.5" />
              </button>
            </div>
          </template>
        </div>

        <!-- Card Footer Metadata & Actions -->
        <div
          class="flex flex-1 flex-col justify-between"
          :class="props.fullWidth ? 'gap-1.5 p-2' : 'gap-2.5 p-3'"
        >
          <div>
            <p
              class="text-slate-800 dark:text-slate-100"
              :class="props.fullWidth ? 'truncate text-[11px] font-medium' : 'line-clamp-2 text-xs leading-relaxed'"
              :title="item.prompt"
            >
              {{ item.prompt }}
            </p>
            <div class="mt-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-300">
              <span class="truncate max-w-[68%]">{{ item.model_name }}</span>
              <span class="shrink-0">{{ item.aspect_ratio }}</span>
            </div>
          </div>

          <div
            class="flex items-center justify-between border-t border-slate-100 dark:border-white/[0.08]"
            :class="props.fullWidth ? 'pt-1.5' : 'pt-2'"
          >
            <div class="flex items-center gap-0.5">
              <button
                type="button"
                title="做同款"
                @click="emit('reuse', item)"
                class="flex items-center gap-1 rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-white/[0.08] dark:hover:text-white"
                :class="props.fullWidth ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'"
              >
                <Copy class="h-3 w-3" />
                <span>做同款</span>
              </button>
              <button
                v-if="item.status === 'succeeded' && item.media_type === 'image' && !props.showCategoryBar"
                type="button"
                title="转视频"
                @click="emit('toVideo', item)"
                class="flex items-center gap-1 rounded-lg text-cyan-700 transition hover:bg-cyan-50 dark:text-cyan-300 dark:hover:bg-cyan-500/15"
                :class="props.fullWidth ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'"
              >
                <Wand2 class="h-3 w-3" />
                <span v-if="!props.fullWidth">转视频</span>
              </button>
            </div>

            <div class="flex items-center gap-0.5">
              <!-- Quick Assign Category Popover (in All Works) -->
              <div v-if="props.showCategoryBar" class="relative" data-category-popover>
                <button
                  type="button"
                  :title="item.category_name ? `分类：${item.category_name}` : '设置分类'"
                  @click.stop="toggleAssignMenu(item.id)"
                  class="rounded-lg p-1 transition hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-200"
                  :class="item.category_id ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-400 dark:text-slate-300'"
                >
                  <Tag class="h-3.5 w-3.5" />
                </button>

                <div
                  v-if="openMenuItemId === item.id"
                  class="absolute bottom-full right-0 z-30 mb-1.5 w-40 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#161e30]"
                >
                  <div class="px-2 py-1 text-[10px] font-semibold text-slate-500 dark:text-slate-300">
                    移至分类
                  </div>
                  <button
                    type="button"
                    @click.stop="chooseItemCategory(item, null)"
                    class="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] transition hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                    :class="!item.category_id ? 'font-semibold text-indigo-600 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-200'"
                  >
                    <span>未分类</span>
                    <Check v-if="!item.category_id" class="h-3 w-3" />
                  </button>
                  <button
                    v-for="cat in categoryList"
                    :key="cat.id"
                    type="button"
                    @click.stop="chooseItemCategory(item, cat.id)"
                    class="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] transition hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                    :class="item.category_id === cat.id ? 'font-semibold text-indigo-600 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-200'"
                  >
                    <span class="flex items-center gap-1.5 truncate">
                      <span class="h-2 w-2 shrink-0 rounded-full" :class="getColorMeta(cat.color).dot" />
                      <span class="truncate">{{ cat.name }}</span>
                    </span>
                    <Check v-if="item.category_id === cat.id" class="h-3 w-3 shrink-0" />
                  </button>
                  <div class="mt-1 border-t border-slate-100 pt-1 dark:border-slate-700/80">
                    <button
                      type="button"
                      @click.stop="
                        openMenuItemId = null;
                        openCreateCategoryModal();
                      "
                      class="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
                    >
                      <FolderPlus class="h-3 w-3" />
                      <span>新建分类</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                title="删除记录"
                @click="emit('delete', item)"
                class="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:text-slate-300 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </article>
    </div>

    <!-- Create / Edit Custom Category Modal -->
    <Teleport to="body">
      <div
        v-if="categoryModalOpen"
        @click.self="categoryModalOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm dark:bg-black/75"
      >
        <div
          class="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#111827]"
        >
          <div class="mb-4 flex items-center justify-between">
            <h3 class="text-sm font-semibold text-slate-900 dark:text-white">
              {{ editingCategoryId ? '编辑作品分类' : '新建作品分类' }}
            </h3>
            <button
              type="button"
              @click="categoryModalOpen = false"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <form class="space-y-4" @submit.prevent="submitCategoryForm">
            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">分类名称</label>
              <input
                v-model="categoryForm.name"
                type="text"
                maxlength="24"
                required
                placeholder="例如：亚马逊主图、家具材质、待审核..."
                class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-600 dark:bg-[#161e30] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#171d2d]"
              />
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">标签颜色</label>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="c in colorOptions"
                  :key="c.id"
                  type="button"
                  @click="categoryForm.color = c.id"
                  class="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition"
                  :class="
                    categoryForm.color === c.id
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/30 dark:text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-[#161e30] dark:text-slate-200'
                  "
                >
                  <span class="h-2.5 w-2.5 rounded-full" :class="c.dot" />
                  <span>{{ c.label }}</span>
                </button>
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                @click="categoryModalOpen = false"
                class="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-white/[0.06]"
              >
                取消
              </button>
              <button
                type="submit"
                class="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
              >
                {{ editingCategoryId ? '保存修改' : '创建分类' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </section>
</template>
