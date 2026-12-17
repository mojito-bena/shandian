<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue';
import {
  AlertCircle,
  Brush,
  Check,
  Clock,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  Heart,
  ImageOff,
  ImagePlus,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2
} from 'lucide-vue-next';
import type { GenerationItem, PromptPreset } from '../types';

const props = defineProps<{
  items: GenerationItem[];
  presets: PromptPreset[];
  loading: boolean;
}>();

const emit = defineEmits<{
  (e: 'preview', item: GenerationItem): void;
  (e: 'reuse', item: GenerationItem): void;
  (e: 'useAsReference', item: GenerationItem): void;
  (e: 'openBrush', payload: { url: string; title?: string }): void;
  (e: 'favorite', item: GenerationItem): void;
  (e: 'retry', item: GenerationItem): void;
  (e: 'regenerate', item: GenerationItem): void;
  (e: 'delete', item: GenerationItem): void;
  (e: 'usePreset', preset: PromptPreset): void;
  (e: 'viewAll'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const selectedId = ref<string>('');
const copiedPrompt = ref(false);
const copiedId = ref(false);
const liveNowMs = ref<number>(Date.now());
let elapsedTimer: number | null = null;

// Interactive Zoom & Pan state
const zoom = ref<number>(1);
const panX = ref<number>(0);
const panY = ref<number>(0);
const isPanning = ref<boolean>(false);
let panStartX = 0;
let panStartY = 0;
let panOriginX = 0;
let panOriginY = 0;

const recentItems = computed(() => props.items.slice(0, 8));

const selectedItem = computed<GenerationItem | null>(() => {
  if (props.items.length === 0) return null;
  return props.items.find((i) => i.id === selectedId.value) || props.items[0];
});

// Auto-select newest item when a new generation arrives at index 0, or if selection disappeared
watch(
  () => props.items.map((i) => i.id),
  (newIds, oldIds) => {
    if (newIds.length === 0) {
      selectedId.value = '';
      return;
    }
    const prevFirst = oldIds?.[0];
    const nextFirst = newIds[0];
    if (!selectedId.value || !newIds.includes(selectedId.value) || (prevFirst && nextFirst !== prevFirst)) {
      selectedId.value = nextFirst;
      resetZoom();
    }
  },
  { immediate: true }
);

function selectItem(item: GenerationItem) {
  selectedId.value = item.id;
  resetZoom();
}

function resetZoom() {
  zoom.value = 1;
  panX.value = 0;
  panY.value = 0;
}

function adjustZoom(delta: number) {
  const next = Math.min(3, Math.max(0.5, Number((zoom.value + delta).toFixed(2))));
  zoom.value = next;
  if (next <= 1) {
    panX.value = 0;
    panY.value = 0;
  }
}

function onStageWheel(e: WheelEvent) {
  if (selectedItem.value?.status !== 'succeeded') return;
  e.preventDefault();
  const delta = e.deltaY < 0 ? 0.15 : -0.15;
  adjustZoom(delta);
}

function onStagePointerDown(e: PointerEvent) {
  if (selectedItem.value?.status !== 'succeeded') return;
  if ((e.target as HTMLElement)?.closest('button')) return;
  isPanning.value = true;
  panStartX = e.clientX;
  panStartY = e.clientY;
  panOriginX = panX.value;
  panOriginY = panY.value;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}

function onStagePointerMove(e: PointerEvent) {
  if (!isPanning.value) return;
  panX.value = panOriginX + (e.clientX - panStartX);
  panY.value = panOriginY + (e.clientY - panStartY);
}

function onStagePointerUp(e: PointerEvent) {
  if (!isPanning.value) return;
  isPanning.value = false;
  try {
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  } catch {
    // ignore
  }
}

function shortId(id: string) {
  const clean = id.replace(/^gen-/, '');
  return clean.slice(-8);
}

function parseSqliteUtcMs(raw?: string | null): number | null {
  if (!raw) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw;
  const t = Date.parse(normalized);
  return Number.isNaN(t) ? null : t;
}

function formatDurationMs(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = safeMs / 1000;
  if (totalSec < 60) {
    return `${totalSec.toFixed(1)} 秒`;
  }
  const mins = Math.floor(totalSec / 60);
  const remSec = Math.round(totalSec % 60);
  return remSec > 0 ? `${mins} 分 ${remSec} 秒` : `${mins} 分`;
}

function formatGenerationDuration(item: GenerationItem): string {
  if (item.status === 'queued' || item.status === 'running') {
    const startMs = item.started_at_ms || parseSqliteUtcMs(item.created_at);
    if (!startMs) return '计时中...';
    return `已耗时 ${formatDurationMs(Math.max(0, liveNowMs.value - startMs))}`;
  }
  if (typeof item.duration_ms === 'number' && item.duration_ms >= 0) {
    return `生成耗时 ${formatDurationMs(item.duration_ms)}`;
  }
  // Fallback for historical records created before duration_ms tracking
  const startMs = item.started_at_ms || parseSqliteUtcMs(item.created_at);
  const endMs = parseSqliteUtcMs(item.updated_at);
  if (startMs && endMs && endMs >= startMs) {
    return `生成耗时 ${formatDurationMs(endMs - startMs)}`;
  }
  return '';
}

watch(
  () => selectedItem.value?.status,
  (status) => {
    const isRunning = status === 'queued' || status === 'running';
    if (isRunning && elapsedTimer === null) {
      liveNowMs.value = Date.now();
      elapsedTimer = window.setInterval(() => {
        liveNowMs.value = Date.now();
      }, 200);
    } else if (!isRunning && elapsedTimer !== null) {
      clearInterval(elapsedTimer);
      elapsedTimer = null;
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  if (elapsedTimer !== null) {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
});

function resolutionBadge(item: GenerationItem) {
  if (item.resolution) return item.resolution.toUpperCase();
  if (!item.width) return item.size || '1K';
  const maxDim = Math.max(item.width, item.height || item.width);
  if (maxDim >= 4000) return '4K';
  if (maxDim >= 2000) return '2K';
  if (maxDim >= 1000) return '1K';
  return item.size;
}

function formatBadge(item: GenerationItem) {
  if (item.output_format && item.output_format !== 'auto') {
    return item.output_format.toUpperCase();
  }
  if (item.mime_type?.startsWith('image/')) {
    return item.mime_type.replace('image/', '').replace('svg+xml', 'svg').toUpperCase();
  }
  return '';
}

const reloadTokens = reactive<Record<string, number>>({});
const autoRetriedMap = reactive<Record<string, boolean>>({});
const imgLoadFailed = reactive<Record<string, boolean>>({});
const imgReloading = reactive<Record<string, boolean>>({});

function mediaSrc(item: GenerationItem) {
  if (!item.output_url) return '';
  const sep = item.output_url.includes('?') ? '&' : '?';
  const ver = encodeURIComponent(item.updated_at || item.id);
  const reloadPart = reloadTokens[item.id] ? `&reload=${reloadTokens[item.id]}` : '';
  return `${item.output_url}${sep}v=${ver}${reloadPart}`;
}

function handleImgLoad(item: GenerationItem) {
  const wasReloading = imgReloading[item.id];
  imgLoadFailed[item.id] = false;
  imgReloading[item.id] = false;
  if (wasReloading) {
    emit('notify', { type: 'success', message: '图片已重新读取加载成功' });
  }
}

function handleImgError(item: GenerationItem) {
  if (!autoRetriedMap[item.id]) {
    autoRetriedMap[item.id] = true;
    reloadTokens[item.id] = Date.now();
    return;
  }
  imgReloading[item.id] = false;
  imgLoadFailed[item.id] = true;
}

function reloadImage(item: GenerationItem, showToast = true) {
  if (!item.output_url) return;
  imgLoadFailed[item.id] = false;
  imgReloading[item.id] = true;
  autoRetriedMap[item.id] = true;
  reloadTokens[item.id] = Date.now();
  if (showToast) {
    emit('notify', { type: 'info', message: '正在重新读取图片...' });
  }
}

function downloadItem(item: GenerationItem) {
  if (!item.output_url) return;
  const a = document.createElement('a');
  a.href = item.output_url;
  const ext = item.output_url.split('.').pop() || 'png';
  a.download = `lightning-space-${item.id}.${ext}`;
  a.click();
}

async function copyPrompt(item: GenerationItem) {
  try {
    await navigator.clipboard.writeText(item.prompt);
    copiedPrompt.value = true;
    emit('notify', { type: 'success', message: '已复制画面描述提示词' });
    setTimeout(() => {
      copiedPrompt.value = false;
    }, 1800);
  } catch {
    emit('notify', { type: 'error', message: '复制失败，请手动选中复制' });
  }
}

async function copyShortId(item: GenerationItem) {
  try {
    await navigator.clipboard.writeText(item.id);
    copiedId.value = true;
    setTimeout(() => {
      copiedId.value = false;
    }, 1500);
  } catch {
    // ignore
  }
}
</script>

<template>
  <section class="studio-dot-canvas flex flex-1 flex-col overflow-y-auto bg-slate-100/55 p-3.5 transition-colors duration-200 dark:bg-[#080b12] lg:h-full lg:p-4">
    <!-- Loading State -->
    <div
      v-if="props.loading && props.items.length === 0"
      class="mx-auto flex w-full max-w-[1380px] flex-1 flex-col gap-3.5"
    >
      <div class="flex-1 min-h-[420px] rounded-3xl border border-slate-200/80 bg-white animate-shimmer dark:border-white/[0.08] dark:bg-[#101522]" />
      <div class="grid grid-cols-4 gap-2.5 lg:grid-cols-8">
        <div v-for="n in 8" :key="n" class="aspect-square rounded-2xl border border-slate-200/80 bg-white animate-shimmer dark:border-white/[0.06] dark:bg-[#101522]" />
      </div>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="!selectedItem"
      class="mx-auto flex min-h-[70vh] w-full max-w-4xl flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300/80 bg-white/85 px-6 py-14 text-center shadow-xs backdrop-blur-md dark:border-white/[0.1] dark:bg-[#0e1320]/80"
    >
      <div
        class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/20"
      >
        <Sparkles class="h-7 w-7" />
      </div>
      <h2 class="text-lg font-extrabold text-slate-900 dark:text-white">点亮你的第一幅 AI 视觉作品</h2>
      <p class="mt-2 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        在左侧创意指令舱输入画面描述并点击生成，高清成片将在中央画布实时呈现，底部胶片坞自动保留最近 8 张历史作品。
      </p>

      <div v-if="props.presets.length" class="mt-7 grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          v-for="preset in props.presets.filter((p) => p.media_type === 'image').slice(0, 4)"
          :key="preset.title"
          type="button"
          @click="emit('usePreset', preset)"
          class="group rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-2xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-white/[0.08] dark:bg-[#131929] dark:hover:border-indigo-400/50"
        >
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-slate-800 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-200">
              {{ preset.title }}
            </span>
            <span class="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              {{ preset.aspect_ratio }}
            </span>
          </div>
          <p class="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {{ preset.prompt }}
          </p>
        </button>
      </div>
    </div>

    <!-- Main Artboard Stage + Floating Bottom 8-Thumbnail Filmstrip Dock -->
    <div v-else class="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-3 min-h-0">
      <!-- TOP / CENTER: Architectural Artboard Card -->
      <div
        class="flex flex-1 min-h-0 flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 shadow-sm backdrop-blur-md dark:border-white/[0.09] dark:bg-[#0e1320]/95 lg:min-h-[370px]"
      >
        <!-- Main Image Canvas Viewport with Floating Top-Left Spec HUD & Top-Right Action Dock -->
        <div
          @wheel="onStageWheel"
          @pointerdown="onStagePointerDown"
          @pointermove="onStagePointerMove"
          @pointerup="onStagePointerUp"
          @pointercancel="onStagePointerUp"
          class="studio-dot-canvas relative flex flex-1 min-h-[300px] items-center justify-center overflow-hidden bg-slate-100/60 select-none dark:bg-[#070a11] lg:min-h-0"
          :class="selectedItem.status === 'succeeded' ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''"
        >
          <!-- Floating Top-Left Model & Spec Capsule HUD -->
          <div
            @pointerdown.stop
            class="absolute left-3 top-3 z-10 flex max-w-[45%] flex-wrap items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/92 px-3 py-1.5 text-[11px] shadow-md backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#141a2b]/92"
          >
            <span
              class="h-2 w-2 shrink-0 rounded-full"
              :class="
                selectedItem.status === 'succeeded'
                  ? 'bg-emerald-500'
                  : selectedItem.status === 'failed'
                    ? 'bg-rose-500'
                    : 'bg-indigo-500 animate-pulse'
              "
            />
            <span class="truncate font-extrabold text-slate-800 dark:text-slate-100">
              {{ selectedItem.model_name }}
            </span>
            <span class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
              {{ resolutionBadge(selectedItem) }}
            </span>
            <span
              v-if="formatBadge(selectedItem)"
              class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-white/[0.08] dark:text-slate-300"
            >
              {{ formatBadge(selectedItem) }}
            </span>
            <span class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
              {{ selectedItem.aspect_ratio }}
            </span>
            <button
              type="button"
              @click="copyShortId(selectedItem)"
              title="点击复制任务 ID"
              class="hidden items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-500 transition hover:text-indigo-600 dark:bg-white/[0.06] dark:text-slate-400 dark:hover:text-indigo-300 xl:flex"
            >
              <Check v-if="copiedId" class="h-2.5 w-2.5 text-emerald-500" />
              <span>#{{ shortId(selectedItem.id) }}</span>
            </button>
          </div>

          <!-- Queued / Running State -->
          <div
            v-if="selectedItem.status === 'queued' || selectedItem.status === 'running'"
            class="flex h-full w-full flex-col items-center justify-center p-8 text-center animate-shimmer"
          >
            <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100/80 ring-1 ring-indigo-300/60 dark:bg-indigo-500/15 dark:ring-indigo-400/30">
              <Loader2 class="h-6 w-6 animate-spin text-indigo-600 dark:text-indigo-300" />
            </div>
            <p class="text-sm font-bold text-slate-800 dark:text-slate-200">
              {{ selectedItem.remote_status || (selectedItem.status === 'queued' ? '任务排队中...' : '正在渲染画面...') }}
            </p>
            <div class="mt-3 h-2 w-56 overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
              <div
                class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-500"
                :style="{ width: `${Math.max(8, selectedItem.progress || 10)}%` }"
              />
            </div>
            <span class="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
              {{ selectedItem.progress }}%
            </span>
          </div>

          <!-- Failed State -->
          <div
            v-else-if="selectedItem.status === 'failed'"
            class="relative flex h-full w-full flex-col items-center justify-center p-8 text-center"
          >
            <!-- Top-right floating Retry & Delete actions for failed image -->
            <div
              @pointerdown.stop
              class="absolute right-3 top-3 z-10 flex items-center gap-0.5 rounded-full border border-slate-200/90 bg-white/95 p-1 text-xs shadow-lg backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#141a2b]/92"
            >
              <button
                type="button"
                @click="emit('retry', selectedItem)"
                class="flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
              >
                <RefreshCw class="h-3.5 w-3.5" />
                <span>重新生成</span>
              </button>
              <button
                type="button"
                @click="emit('delete', selectedItem)"
                class="flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>删除</span>
              </button>
            </div>

            <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <AlertCircle class="h-6 w-6" />
            </div>
            <p class="text-sm font-bold text-rose-600 dark:text-rose-300">
              生成图片失败请重试，积分已全部返还
            </p>
            <span
              v-if="selectedItem.credits_cost && selectedItem.credits_cost > 0"
              class="mt-2 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              已自动返还 +{{ selectedItem.credits_cost }} 积分
            </span>
            <p
              v-if="selectedItem.error_message"
              class="mt-2 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400"
            >
              原因：{{ selectedItem.error_message }}
            </p>
            <div class="mt-4 flex items-center gap-2">
              <button
                type="button"
                @click="emit('retry', selectedItem)"
                class="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-slate-200"
              >
                <RefreshCw class="h-3.5 w-3.5" />
                <span>重新生成</span>
              </button>
              <button
                type="button"
                @click="emit('delete', selectedItem)"
                class="flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-600 shadow-xs hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>删除记录</span>
              </button>
            </div>
          </div>

          <!-- Succeeded Big Image Preview -->
          <template v-else>
            <!-- Read-Failed Recovery Overlay -->
            <div
              v-if="imgLoadFailed[selectedItem.id]"
              class="flex flex-col items-center justify-center gap-3 rounded-2xl border border-amber-200/90 bg-white/95 px-8 py-7 text-center shadow-sm dark:border-amber-400/25 dark:bg-[#141926]"
            >
              <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <ImageOff class="h-6 w-6" />
              </div>
              <div>
                <p class="text-sm font-bold text-slate-900 dark:text-white">图片读取失败</p>
                <p class="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  图片已在云端生成完成，因网络波动暂未读取成功，点击下方「刷新」即可重新读取图片
                </p>
              </div>
              <button
                type="button"
                @click="reloadImage(selectedItem)"
                class="flex items-center gap-1.5 rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
              >
                <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': imgReloading[selectedItem.id] }" />
                <span>刷新 · 重新读取图片</span>
              </button>
            </div>

            <img
              v-else
              :key="`${selectedItem.id}-${reloadTokens[selectedItem.id] || 0}`"
              :src="mediaSrc(selectedItem)"
              :alt="selectedItem.prompt"
              draggable="false"
              @load="handleImgLoad(selectedItem)"
              @error="handleImgError(selectedItem)"
              class="max-h-full max-w-full rounded-lg object-contain shadow-lg transition-transform duration-100 ease-out"
              :style="{
                transform: `translate(${panX}px, ${panY}px) scale(${zoom})`
              }"
            />

            <!-- Floating Top-Right Action Toolbar (Exact 9-Button Order Preserved) -->
            <div
              @pointerdown.stop
              class="absolute right-3 top-3 z-10 flex flex-wrap items-center gap-0.5 rounded-full border border-slate-200/90 bg-white/94 p-1 text-xs shadow-lg shadow-slate-900/8 backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#141a2b]/92 dark:shadow-black/40"
            >
              <button
                type="button"
                @click="emit('preview', selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <ExternalLink class="h-3.5 w-3.5" />
                <span>查看原图</span>
              </button>
              <button
                type="button"
                @click="emit('useAsReference', selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <ImagePlus class="h-3.5 w-3.5" />
                <span>作为参考</span>
              </button>
              <button
                type="button"
                @click="copyPrompt(selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <Check v-if="copiedPrompt" class="h-3.5 w-3.5 text-emerald-500" />
                <Copy v-else class="h-3.5 w-3.5" />
                <span>{{ copiedPrompt ? '已复制' : '复制描述' }}</span>
              </button>
              <button
                type="button"
                @click="emit('regenerate', selectedItem)"
                title="保留原图，按相同参数重新生成一张新图"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <CopyPlus class="h-3.5 w-3.5" />
                <span>重做</span>
              </button>
              <button
                type="button"
                @click="reloadImage(selectedItem)"
                title="重新读取当前图片（图片读取失败或加载缓慢时点击刷新）"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
              >
                <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': imgReloading[selectedItem.id] }" />
                <span>刷新</span>
              </button>
              <button
                type="button"
                @click="downloadItem(selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <Download class="h-3.5 w-3.5" />
                <span>下载</span>
              </button>
              <button
                type="button"
                @click="emit('openBrush', { url: selectedItem.output_url, title: selectedItem.prompt.slice(0, 18) })"
                title="使用画笔与局部框选编辑，支持多部位输入提示词并用于参考图垫图"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold text-amber-700 transition hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/15"
              >
                <Brush class="h-3.5 w-3.5" />
                <span>画笔</span>
              </button>
              <button
                type="button"
                @click="emit('delete', selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>删除</span>
              </button>
              <button
                type="button"
                @click="emit('favorite', selectedItem)"
                title="收藏"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                :class="selectedItem.is_favorite ? 'text-rose-500' : 'text-slate-700 dark:text-slate-200'"
              >
                <Heart class="h-3.5 w-3.5" :class="{ 'fill-current': selectedItem.is_favorite }" />
                <span>收藏</span>
              </button>
            </div>

            <!-- Floating Bottom-Center Capsule Zoom & Fit HUD -->
            <div
              @pointerdown.stop
              class="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200/90 bg-white/94 px-3.5 py-1.5 text-[11px] text-slate-600 shadow-lg backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#141a2b]/92 dark:text-slate-300"
            >
              <span class="hidden text-slate-400 dark:text-slate-500 sm:inline">滚轮缩放 · 拖动查看</span>
              <div class="hidden h-3.5 w-px bg-slate-200 dark:bg-white/[0.1] sm:block" />
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  title="缩小"
                  @click="adjustZoom(-0.2)"
                  class="rounded-full p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.08]"
                >
                  <Minus class="h-3.5 w-3.5" />
                </button>
                <span class="w-10 text-center font-mono font-bold text-slate-800 dark:text-slate-100">
                  {{ Math.round(zoom * 100) }}%
                </span>
                <button
                  type="button"
                  title="放大"
                  @click="adjustZoom(0.2)"
                  class="rounded-full p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.08]"
                >
                  <Plus class="h-3.5 w-3.5" />
                </button>
              </div>
              <div class="h-3.5 w-px bg-slate-200 dark:bg-white/[0.1]" />
              <button
                type="button"
                @click="resetZoom"
                class="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <Maximize2 class="h-3 w-3" />
                <span>适应画面</span>
              </button>
            </div>
          </template>
        </div>

        <!-- Card Bottom Prompt Caption + Bottom-Right Generation Duration Pill -->
        <div
          class="flex items-center justify-between gap-4 border-t border-slate-100 bg-white/95 px-4 py-2.5 text-xs dark:border-white/[0.06] dark:bg-[#101522]"
        >
          <div class="flex min-w-0 flex-1 items-center gap-2">
            <span class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
              提示词
            </span>
            <p class="truncate text-slate-700 dark:text-slate-300" :title="selectedItem.prompt">
              {{ selectedItem.prompt }}
            </p>
          </div>
          <div
            v-if="formatGenerationDuration(selectedItem)"
            class="flex shrink-0 items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50/75 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200"
            title="从发起生图到出图完成的总耗时"
          >
            <Clock class="h-3 w-3 shrink-0 text-amber-500" />
            <span>{{ formatGenerationDuration(selectedItem) }}</span>
          </div>
        </div>
      </div>

      <!-- BOTTOM: Elevated Floating 8-Thumbnail Filmstrip Dock -->
      <div class="shrink-0 rounded-3xl border border-slate-200/85 bg-white/92 p-3 shadow-2xs backdrop-blur-md dark:border-white/[0.08] dark:bg-[#0e1320]/92">
        <div class="mb-2 flex items-center justify-between px-1">
          <h3 class="text-xs font-extrabold text-slate-800 dark:text-slate-200">近期创作胶片坞（最近 8 张）</h3>
          <button
            type="button"
            @click="emit('viewAll')"
            class="rounded-full bg-slate-100 px-3 py-0.5 text-[11px] font-bold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-200"
          >
            查看全部图片作品 ({{ props.items.length }}) →
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
          <div
            v-for="item in recentItems"
            :key="item.id"
            role="button"
            tabindex="0"
            @click="selectItem(item)"
            @keydown.enter.prevent="selectItem(item)"
            class="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border-2 text-left transition-all"
            :class="
              selectedItem?.id === item.id
                ? 'border-indigo-500 bg-indigo-50/70 shadow-sm ring-2 ring-indigo-300/50 dark:border-indigo-400 dark:bg-indigo-500/15 dark:ring-indigo-400/30'
                : 'border-slate-200/80 bg-slate-50/60 hover:-translate-y-0.5 hover:border-indigo-300 dark:border-white/[0.08] dark:bg-[#141a29] dark:hover:border-white/[0.22]'
            "
          >
            <div class="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-[#0a0d14]">
              <div
                v-if="item.status === 'queued' || item.status === 'running'"
                class="flex h-full w-full flex-col items-center justify-center gap-1 animate-shimmer"
              >
                <Loader2 class="h-4 w-4 animate-spin text-indigo-500 dark:text-indigo-300" />
                <span class="font-mono text-[9px] text-slate-500 dark:text-slate-400">{{ item.progress }}%</span>
              </div>

              <div
                v-else-if="item.status === 'failed'"
                class="flex h-full w-full flex-col items-center justify-center gap-1 bg-rose-50/60 text-rose-500 dark:bg-rose-500/10"
              >
                <AlertCircle class="h-4 w-4" />
                <span class="text-[9px]">失败</span>
              </div>

              <div
                v-else-if="imgLoadFailed[item.id]"
                class="flex h-full w-full flex-col items-center justify-center gap-1 bg-amber-50/80 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
              >
                <button
                  type="button"
                  title="点击刷新重新读取图片"
                  @click.stop="reloadImage(item)"
                  class="flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[9px] font-semibold hover:bg-amber-100/80 dark:hover:bg-amber-500/20"
                >
                  <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': imgReloading[item.id] }" />
                  <span>点此刷新</span>
                </button>
              </div>

              <img
                v-else
                :key="`thumb-${item.id}-${reloadTokens[item.id] || 0}`"
                :src="mediaSrc(item)"
                :alt="item.prompt"
                loading="lazy"
                @load="handleImgLoad(item)"
                @error="handleImgError(item)"
                class="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />

              <div
                v-if="item.status === 'failed'"
                class="absolute right-1 top-1 z-10 flex items-center gap-1"
              >
                <button
                  type="button"
                  title="重新生成"
                  @click.stop="emit('retry', item)"
                  class="flex h-5 w-5 items-center justify-center rounded-md bg-white/95 text-indigo-600 shadow-xs ring-1 ring-slate-200/80 transition hover:bg-indigo-500 hover:text-white dark:bg-[#141926]/95 dark:text-indigo-300 dark:ring-white/[0.15]"
                >
                  <RefreshCw class="h-2.5 w-2.5" />
                </button>
                <button
                  type="button"
                  title="删除"
                  @click.stop="emit('delete', item)"
                  class="flex h-5 w-5 items-center justify-center rounded-md bg-white/95 text-rose-600 shadow-xs ring-1 ring-slate-200/80 transition hover:bg-rose-500 hover:text-white dark:bg-[#141926]/95 dark:text-rose-400 dark:ring-white/[0.15]"
                >
                  <Trash2 class="h-2.5 w-2.5" />
                </button>
              </div>

              <span
                v-if="selectedItem?.id === item.id"
                class="absolute top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-white shadow-sm ring-2 ring-white dark:ring-[#111520]"
                :class="item.status === 'failed' ? 'left-1.5' : 'right-1.5'"
              >
                <Check class="h-3 w-3 stroke-[3]" />
              </span>
            </div>

            <div class="px-2 py-1.5">
              <p
                class="truncate text-[10px] font-semibold"
                :class="
                  selectedItem?.id === item.id
                    ? 'text-indigo-700 dark:text-indigo-200'
                    : 'text-slate-600 dark:text-slate-400'
                "
                :title="item.prompt"
              >
                {{ item.prompt }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
