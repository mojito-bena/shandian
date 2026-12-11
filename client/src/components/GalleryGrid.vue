<script setup lang="ts">
import {
  AlertCircle,
  Copy,
  Download,
  Film,
  Heart,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-vue-next';
import type { GenerationItem, PromptPreset } from '../types';

const props = defineProps<{
  items: GenerationItem[];
  presets: PromptPreset[];
  loading: boolean;
  fullWidth?: boolean;
}>();

const emit = defineEmits<{
  (e: 'preview', item: GenerationItem): void;
  (e: 'reuse', item: GenerationItem): void;
  (e: 'toVideo', item: GenerationItem): void;
  (e: 'favorite', item: GenerationItem): void;
  (e: 'retry', item: GenerationItem): void;
  (e: 'delete', item: GenerationItem): void;
  (e: 'usePreset', preset: PromptPreset): void;
}>();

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
  <section class="flex-1 overflow-y-auto bg-white p-4 transition-colors duration-200 dark:bg-[#090b10] lg:p-6">
    <!-- Loading skeleton -->
    <div
      v-if="props.loading && props.items.length === 0"
      class="grid grid-cols-1 gap-4 sm:grid-cols-2"
      :class="props.fullWidth ? 'lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5' : 'xl:grid-cols-3 2xl:grid-cols-4'"
    >
      <div
        v-for="n in 8"
        :key="n"
        class="aspect-square rounded-2xl border border-slate-200/80 bg-slate-50 animate-shimmer dark:border-white/[0.06] dark:bg-white/[0.02]"
      />
    </div>

    <!-- Empty State -->
    <div
      v-else-if="props.items.length === 0"
      class="flex min-h-[68vh] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50/50 px-6 py-14 text-center dark:border-white/[0.09] dark:bg-white/[0.015]"
    >
      <div
        class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-cyan-50 ring-1 ring-indigo-200/80 dark:from-indigo-500/20 dark:to-cyan-500/20 dark:ring-indigo-400/25"
      >
        <Sparkles class="h-7 w-7 text-indigo-600 dark:text-indigo-300" />
      </div>
      <h2 class="text-lg font-semibold text-slate-900 dark:text-white">开始你的第一次 AI 视觉创作</h2>
      <p class="mt-2 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        在左侧输入画面提示词并点击生成即可开始。未填写中转站 API Key 时，默认内置的「本地演示引擎」也支持完整体验生图与异步视频流程。
      </p>

      <div v-if="props.presets.length" class="mt-7 grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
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
      class="grid grid-cols-1 gap-4 sm:grid-cols-2"
      :class="props.fullWidth ? 'lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5' : 'xl:grid-cols-3 2xl:grid-cols-4'"
    >
      <article
        v-for="item in props.items"
        :key="item.id"
        @mouseenter="handleVideoHover($event, true)"
        @mouseleave="handleVideoHover($event, false)"
        class="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition hover:border-indigo-300 hover:shadow-lg hover:shadow-slate-200/70 dark:border-white/[0.08] dark:bg-[#111520] dark:shadow-none dark:hover:border-indigo-400/35 dark:hover:shadow-xl dark:hover:shadow-black/40"
      >
        <!-- Media Preview Area -->
        <div
          class="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-[#0a0d14]"
          :class="{ 'cursor-pointer': item.status === 'succeeded' }"
          @click="item.status === 'succeeded' && emit('preview', item)"
        >
          <!-- Running / Queued State -->
          <div
            v-if="item.status === 'queued' || item.status === 'running'"
            class="flex h-full w-full flex-col items-center justify-center p-5 text-center animate-shimmer"
          >
            <div class="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-100/80 ring-1 ring-indigo-300/60 dark:bg-indigo-500/15 dark:ring-indigo-400/30">
              <Loader2 class="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-300" />
            </div>
            <p class="text-xs font-medium text-slate-700 dark:text-slate-200">
              {{ item.remote_status || (item.status === 'queued' ? '任务排队中...' : '正在生成...') }}
            </p>
            <div class="mt-3 h-1.5 w-44 overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
              <div
                class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-500"
                :style="{ width: `${Math.max(8, item.progress || 10)}%` }"
              />
            </div>
            <span class="mt-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">{{ item.progress }}%</span>
          </div>

          <!-- Failed State -->
          <div
            v-else-if="item.status === 'failed'"
            class="flex h-full w-full flex-col items-center justify-center p-5 text-center"
          >
            <div class="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <AlertCircle class="h-5 w-5" />
            </div>
            <p class="text-xs font-semibold text-rose-600 dark:text-rose-300">生成失败</p>
            <p class="mt-1.5 line-clamp-3 max-w-full text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {{ item.error_message || '未知错误' }}
            </p>
            <button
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
            <img
              v-else
              :src="item.output_url"
              :alt="item.prompt"
              loading="lazy"
              class="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />

            <!-- Top Badges -->
            <div class="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5">
              <span
                class="flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-slate-100 backdrop-blur"
              >
                <Film v-if="item.media_type === 'video'" class="h-3 w-3 text-cyan-300" />
                <ImageIcon v-else class="h-3 w-3 text-indigo-300" />
                <span>{{ item.media_type === 'video' ? `视频 ${item.duration || 5}s` : item.aspect_ratio }}</span>
              </span>
              <span
                v-if="item.mode === 'ecom'"
                class="rounded-full bg-indigo-500/85 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur"
              >
                电商主图{{ item.reference_images?.length ? ` · ${item.reference_images.length}参考` : '' }}
              </span>
              <span
                v-else-if="item.mode === 'material'"
                class="rounded-full bg-violet-500/85 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur"
              >
                材质替换
              </span>
              <span
                v-if="item.media_type === 'video' && !isNativeVideo(item)"
                class="rounded-full bg-violet-500/85 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur"
              >
                演示动态
              </span>
            </div>

            <!-- Play badge for videos -->
            <div
              v-if="item.media_type === 'video'"
              class="pointer-events-none absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur transition group-hover:scale-110"
            >
              <Play class="h-3.5 w-3.5 translate-x-[1px] fill-current" />
            </div>

            <!-- Hover quick actions -->
            <div
              class="absolute right-2.5 top-2.5 flex items-center gap-1 opacity-0 transition group-hover:opacity-100"
            >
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
        <div class="flex flex-1 flex-col justify-between gap-2.5 p-3">
          <div>
            <p class="line-clamp-2 text-xs leading-relaxed text-slate-800 dark:text-slate-200" :title="item.prompt">
              {{ item.prompt }}
            </p>
            <div class="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
              <span class="truncate max-w-[65%]">{{ item.model_name }}</span>
              <span>{{ item.aspect_ratio }}</span>
            </div>
          </div>

          <div class="flex items-center justify-between border-t border-slate-100 pt-2 dark:border-white/[0.06]">
            <div class="flex items-center gap-1">
              <button
                type="button"
                @click="emit('reuse', item)"
                class="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                <Copy class="h-3 w-3" />
                <span>做同款</span>
              </button>
              <button
                v-if="item.status === 'succeeded' && item.media_type === 'image'"
                type="button"
                @click="emit('toVideo', item)"
                class="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-cyan-700 transition hover:bg-cyan-50 dark:text-cyan-300 dark:hover:bg-cyan-500/15"
              >
                <Wand2 class="h-3 w-3" />
                <span>转视频</span>
              </button>
            </div>

            <button
              type="button"
              title="删除记录"
              @click="emit('delete', item)"
              class="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:text-slate-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>
