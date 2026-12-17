<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  CopyPlus,
  Download,
  Film,
  Heart,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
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
  (e: 'favorite', item: GenerationItem): void;
  (e: 'retry', item: GenerationItem): void;
  (e: 'regenerate', item: GenerationItem): void;
  (e: 'delete', item: GenerationItem): void;
  (e: 'usePreset', preset: PromptPreset): void;
  (e: 'viewAllVideos'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const selectedId = ref<string>('');
const copiedPrompt = ref(false);
const liveNowMs = ref<number>(Date.now());
const reloadTokens = reactive<Record<string, number>>({});
let elapsedTimer: number | null = null;

const recentItems = computed(() => props.items.slice(0, 8));
const selectedItem = computed<GenerationItem | null>(() => {
  if (props.items.length === 0) return null;
  return props.items.find((i) => i.id === selectedId.value) || props.items[0];
});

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
    }
  },
  { immediate: true }
);

function parseSqliteUtcMs(raw?: string | null): number | null {
  if (!raw) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw;
  const t = Date.parse(normalized);
  return Number.isNaN(t) ? null : t;
}

function formatDurationMs(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = safeMs / 1000;
  if (totalSec < 60) return `${totalSec.toFixed(1)} 秒`;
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
      }, 400);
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

function isNativeVideo(item: GenerationItem) {
  return Boolean(item.output_url) && (item.mime_type?.startsWith('video/') || /\.(mp4|webm|mov)(\?|$)/i.test(item.output_url));
}

function mediaSrc(item: GenerationItem) {
  if (!item.output_url) return '';
  const sep = item.output_url.includes('?') ? '&' : '?';
  const ver = encodeURIComponent(item.updated_at || item.id);
  const r = reloadTokens[item.id] ? `&reload=${reloadTokens[item.id]}` : '';
  return `${item.output_url}${sep}v=${ver}${r}`;
}

function reloadVideo(item: GenerationItem) {
  reloadTokens[item.id] = Date.now();
  emit('notify', { type: 'info', message: '正在重新读取视频...' });
}

function downloadVideo(item: GenerationItem) {
  if (!item.output_url) return;
  const a = document.createElement('a');
  a.href = item.output_url;
  const ext = item.output_url.split('.').pop() || 'mp4';
  a.download = `lightning-video-${item.id}.${ext}`;
  a.click();
}

async function copyPrompt(item: GenerationItem) {
  try {
    await navigator.clipboard.writeText(item.prompt);
    copiedPrompt.value = true;
    emit('notify', { type: 'success', message: '已复制视频提示词' });
    setTimeout(() => {
      copiedPrompt.value = false;
    }, 1800);
  } catch {
    emit('notify', { type: 'error', message: '复制失败' });
  }
}
</script>

<template>
  <section class="studio-dot-canvas flex flex-1 flex-col overflow-y-auto bg-slate-100/55 p-3.5 transition-colors duration-200 dark:bg-[#080b12] lg:h-full lg:p-4">
    <!-- Loading -->
    <div v-if="props.loading && props.items.length === 0" class="mx-auto flex w-full max-w-[1380px] flex-1 flex-col gap-3.5">
      <div class="min-h-[420px] flex-1 rounded-3xl border border-slate-200/80 bg-white animate-shimmer dark:border-white/[0.08] dark:bg-[#101522]" />
      <div class="grid grid-cols-4 gap-2.5 lg:grid-cols-8">
        <div v-for="n in 8" :key="n" class="aspect-video rounded-2xl border border-slate-200/80 bg-white animate-shimmer dark:border-white/[0.06] dark:bg-[#101522]" />
      </div>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="!selectedItem"
      class="mx-auto flex min-h-[70vh] w-full max-w-4xl flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300/80 bg-white/85 px-6 py-14 text-center shadow-xs backdrop-blur-md dark:border-white/[0.1] dark:bg-[#0e1320]/80"
    >
      <div class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white shadow-md shadow-indigo-500/20">
        <Film class="h-7 w-7" />
      </div>
      <h2 class="text-lg font-extrabold text-slate-900 dark:text-white">开启 AI 商业动态视频创作</h2>
      <p class="mt-2 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        支持 Seedance 2.0、Seedance 2.5、Gemini Omni 1.2 Flash、MiniMax H3、video_muse、Wan3.0、HappyWan 与 grok_imagine 多款视频模型；在左侧输入镜头运镜或挂载首尾帧即可出片。
      </p>

      <div v-if="props.presets.filter((p) => p.media_type === 'video').length" class="mt-7 grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          v-for="preset in props.presets.filter((p) => p.media_type === 'video').slice(0, 4)"
          :key="preset.title"
          type="button"
          @click="emit('usePreset', preset)"
          class="group rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-2xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-white/[0.08] dark:bg-[#131929]"
        >
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-slate-800 group-hover:text-indigo-600 dark:text-slate-100">
              {{ preset.title }}
            </span>
            <span class="rounded-full bg-cyan-50 px-2.5 py-0.5 text-[10px] font-bold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300">
              {{ preset.aspect_ratio }}
            </span>
          </div>
          <p class="mt-1.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">{{ preset.prompt }}</p>
        </button>
      </div>
    </div>

    <!-- Main Video Cinema Stage + Floating 8-Video Filmstrip Dock -->
    <div v-else class="mx-auto flex min-h-0 w-full max-w-[1400px] flex-1 flex-col gap-3">
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 shadow-sm backdrop-blur-md dark:border-white/[0.09] dark:bg-[#0e1320]/95 lg:min-h-[370px]">
        <!-- Center Video Viewport with Floating Top-Left Spec HUD -->
        <div class="relative flex min-h-[300px] flex-1 items-center justify-center overflow-hidden bg-slate-950/95 lg:min-h-0">
          <!-- Floating Top-Left Spec HUD -->
          <div
            class="absolute left-3 top-3 z-10 flex max-w-[45%] flex-wrap items-center gap-1.5 rounded-full border border-white/15 bg-slate-900/85 px-3 py-1.5 text-[11px] text-white shadow-lg backdrop-blur-xl"
          >
            <span
              class="h-2 w-2 shrink-0 rounded-full"
              :class="
                selectedItem.status === 'succeeded'
                  ? 'bg-emerald-400'
                  : selectedItem.status === 'failed'
                    ? 'bg-rose-400'
                    : 'bg-indigo-400 animate-pulse'
              "
            />
            <span class="truncate font-extrabold">{{ selectedItem.model_name }}</span>
            <span class="rounded-full bg-indigo-500/25 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
              {{ selectedItem.mode === 'i2v' ? '图生视频' : '文生视频' }}
            </span>
            <span v-if="selectedItem.resolution" class="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px]">
              {{ selectedItem.resolution }}
            </span>
            <span class="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px]">
              {{ selectedItem.aspect_ratio }}
            </span>
            <span class="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px]">
              {{ selectedItem.duration || 5 }}s
            </span>
          </div>

          <!-- Running / Queued -->
          <div
            v-if="selectedItem.status === 'queued' || selectedItem.status === 'running'"
            class="flex h-full w-full flex-col items-center justify-center p-8 text-center"
          >
            <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 ring-1 ring-indigo-400/40">
              <Loader2 class="h-6 w-6 animate-spin text-indigo-300" />
            </div>
            <p class="text-sm font-bold text-white">
              {{ selectedItem.remote_status || '云端正在渲染高清视频，通常需要 1~3 分钟...' }}
            </p>
            <div class="mt-3 h-2 w-60 overflow-hidden rounded-full bg-white/10">
              <div
                class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-500"
                :style="{ width: `${Math.max(8, selectedItem.progress || 10)}%` }"
              />
            </div>
            <span class="mt-2 font-mono text-xs text-slate-300">{{ selectedItem.progress }}%</span>
          </div>

          <!-- Failed -->
          <div
            v-else-if="selectedItem.status === 'failed'"
            class="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-8 text-center dark:bg-[#0b0e16]"
          >
            <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <AlertCircle class="h-6 w-6" />
            </div>
            <p class="text-sm font-bold text-rose-600 dark:text-rose-300">
              生成图片失败请重试，积分已全部返还
            </p>
            <p v-if="selectedItem.error_message" class="mt-2 max-w-md text-xs text-slate-500 dark:text-slate-400">
              原因：{{ selectedItem.error_message }}
            </p>
            <div class="mt-4 flex items-center gap-2">
              <button
                type="button"
                @click="emit('retry', selectedItem)"
                class="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-slate-200"
              >
                <RefreshCw class="h-3.5 w-3.5" />
                <span>重新生成</span>
              </button>
              <button
                type="button"
                @click="emit('delete', selectedItem)"
                class="flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>删除记录</span>
              </button>
            </div>
          </div>

          <!-- Succeeded Video Player -->
          <template v-else>
            <video
              v-if="isNativeVideo(selectedItem)"
              :key="`${selectedItem.id}-${reloadTokens[selectedItem.id] || 0}`"
              :src="mediaSrc(selectedItem)"
              controls
              autoplay
              loop
              playsinline
              class="max-h-full max-w-full rounded-xl shadow-2xl"
            />
            <img
              v-else
              :src="mediaSrc(selectedItem)"
              :alt="selectedItem.prompt"
              class="max-h-full max-w-full object-contain"
            />

            <!-- Floating Top-Right Capsule Toolbar -->
            <div
              class="absolute right-3 top-3 z-10 flex flex-wrap items-center gap-0.5 rounded-full border border-white/15 bg-slate-900/88 p-1 text-xs text-white shadow-xl backdrop-blur-xl"
            >
              <button
                type="button"
                @click="downloadVideo(selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold hover:bg-white/15"
              >
                <Download class="h-3.5 w-3.5" />
                <span>下载视频</span>
              </button>
              <button
                type="button"
                @click="copyPrompt(selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold hover:bg-white/15"
              >
                <Check v-if="copiedPrompt" class="h-3.5 w-3.5 text-emerald-400" />
                <Copy v-else class="h-3.5 w-3.5" />
                <span>{{ copiedPrompt ? '已复制' : '复制描述' }}</span>
              </button>
              <button
                type="button"
                @click="emit('reuse', selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold hover:bg-white/15"
              >
                <RotateCcw class="h-3.5 w-3.5" />
                <span>做同款</span>
              </button>
              <button
                type="button"
                @click="emit('regenerate', selectedItem)"
                title="保留原视频，按相同参数重新生成一条新视频"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold hover:bg-white/15"
              >
                <CopyPlus class="h-3.5 w-3.5" />
                <span>重做</span>
              </button>
              <button
                type="button"
                @click="reloadVideo(selectedItem)"
                title="重新读取视频"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-white/15"
              >
                <RefreshCw class="h-3.5 w-3.5" />
                <span>刷新</span>
              </button>
              <button
                type="button"
                @click="emit('delete', selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-rose-400 hover:bg-rose-500/20"
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>删除</span>
              </button>
              <button
                type="button"
                @click="emit('favorite', selectedItem)"
                class="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold hover:bg-white/15"
                :class="selectedItem.is_favorite ? 'text-rose-400' : 'text-white'"
              >
                <Heart class="h-3.5 w-3.5" :class="{ 'fill-current': selectedItem.is_favorite }" />
                <span>收藏</span>
              </button>
            </div>
          </template>
        </div>

        <!-- Bottom Prompt + Duration -->
        <div class="flex items-center justify-between gap-4 border-t border-slate-100 bg-white/95 px-4 py-2.5 text-xs dark:border-white/[0.06] dark:bg-[#101522]">
          <div class="flex min-w-0 flex-1 items-center gap-2">
            <span class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
              镜头描述
            </span>
            <p class="truncate text-slate-700 dark:text-slate-300" :title="selectedItem.prompt">{{ selectedItem.prompt }}</p>
          </div>
          <div
            v-if="formatGenerationDuration(selectedItem)"
            class="flex shrink-0 items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50/75 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200"
          >
            <Clock class="h-3 w-3 text-amber-500" />
            <span>{{ formatGenerationDuration(selectedItem) }}</span>
          </div>
        </div>
      </div>

      <!-- Recent 8 Videos Floating Filmstrip Dock -->
      <div class="shrink-0 rounded-3xl border border-slate-200/85 bg-white/92 p-3 shadow-2xs backdrop-blur-md dark:border-white/[0.08] dark:bg-[#0e1320]/92">
        <div class="mb-2 flex items-center justify-between px-1">
          <h3 class="text-xs font-extrabold text-slate-800 dark:text-slate-200">近期视频胶片坞（最近 8 条）</h3>
          <button
            type="button"
            @click="emit('viewAllVideos')"
            class="rounded-full bg-slate-100 px-3 py-0.5 text-[11px] font-bold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-200"
          >
            查看全部视频作品 ({{ props.items.length }}) →
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
          <div
            v-for="item in recentItems"
            :key="item.id"
            role="button"
            tabindex="0"
            @click="selectedId = item.id"
            class="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border-2 text-left transition-all"
            :class="
              selectedItem?.id === item.id
                ? 'border-indigo-500 bg-indigo-50/70 shadow-sm ring-2 ring-indigo-300/50 dark:border-indigo-400 dark:bg-indigo-500/15'
                : 'border-slate-200/80 bg-slate-50/60 hover:-translate-y-0.5 hover:border-indigo-300 dark:border-white/[0.08] dark:bg-[#141a29]'
            "
          >
            <div class="relative aspect-video w-full overflow-hidden bg-slate-900">
              <div v-if="item.status === 'queued' || item.status === 'running'" class="flex h-full w-full flex-col items-center justify-center gap-1 text-white">
                <Loader2 class="h-4 w-4 animate-spin text-indigo-300" />
                <span class="font-mono text-[9px]">{{ item.progress }}%</span>
              </div>
              <div v-else-if="item.status === 'failed'" class="flex h-full w-full flex-col items-center justify-center gap-1 bg-rose-50 text-rose-500 dark:bg-rose-500/10">
                <AlertCircle class="h-4 w-4" />
                <span class="text-[9px]">失败</span>
              </div>
              <template v-else>
                <video
                  v-if="isNativeVideo(item)"
                  :src="mediaSrc(item)"
                  muted
                  playsinline
                  preload="metadata"
                  class="h-full w-full object-cover"
                />
                <img v-else :src="mediaSrc(item)" :alt="item.prompt" class="h-full w-full object-cover" />
                <span class="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white">
                  <Play class="h-2.5 w-2.5 translate-x-[0.5px] fill-current" />
                </span>
              </template>
            </div>
            <div class="px-2 py-1.5">
              <p class="truncate text-[10px] font-semibold text-slate-600 dark:text-slate-300">{{ item.prompt }}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
