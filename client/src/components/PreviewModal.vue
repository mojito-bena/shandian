<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  Brush,
  Check,
  Copy,
  Download,
  Film,
  Heart,
  Image as ImageIcon,
  ImageOff,
  RefreshCw,
  Trash2,
  X
} from 'lucide-vue-next';
import type { GenerationItem, WorkCategory } from '../types';

const props = defineProps<{
  item: GenerationItem | null;
  categories?: WorkCategory[];
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'reuse', item: GenerationItem): void;
  (e: 'toVideo', item: GenerationItem): void;
  (e: 'favorite', item: GenerationItem): void;
  (e: 'delete', item: GenerationItem): void;
  (e: 'openBrush', payload: { url: string; title?: string }): void;
  (e: 'assignCategory', payload: { item: GenerationItem; categoryId: string | null }): void;
}>();

const copied = ref(false);
const reloadNonce = ref(0);
const imgFailed = ref(false);
const imgReloading = ref(false);

watch(
  () => props.item?.id,
  () => {
    reloadNonce.value = 0;
    imgFailed.value = false;
    imgReloading.value = false;
  }
);

function reloadPreviewImage() {
  imgFailed.value = false;
  imgReloading.value = true;
  reloadNonce.value = Date.now();
}

const isNativeVideo = computed(
  () =>
    Boolean(props.item) &&
    props.item?.media_type === 'video' &&
    Boolean(props.item?.mime_type?.startsWith('video/'))
);

async function copyPrompt() {
  if (!props.item) return;
  try {
    await navigator.clipboard.writeText(props.item.prompt);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    // ignore clipboard errors
  }
}

function downloadFile() {
  if (!props.item?.output_url) return;
  const a = document.createElement('a');
  a.href = props.item.output_url;
  const ext = props.item.output_url.split('.').pop() || 'png';
  a.download = `vision-studio-${props.item.id}.${ext}`;
  a.click();
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="props.item"
      @click.self="emit('close')"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md dark:bg-black/80"
    >
      <div
        class="relative flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#10141f] lg:flex-row"
      >
        <!-- Close -->
        <button
          type="button"
          @click="emit('close')"
          class="absolute right-4 top-4 z-10 rounded-full bg-white/90 p-2 text-slate-600 shadow-sm ring-1 ring-slate-200 backdrop-blur transition hover:bg-white hover:text-slate-900 dark:bg-black/60 dark:text-slate-300 dark:ring-0 dark:hover:bg-black/85 dark:hover:text-white"
        >
          <X class="h-4 w-4" />
        </button>

        <!-- Left Media Viewer -->
        <div class="relative flex flex-1 items-center justify-center bg-slate-100 p-4 dark:bg-[#07090e] lg:p-6">
          <video
            v-if="isNativeVideo"
            :src="props.item.output_url"
            controls
            autoplay
            loop
            class="max-h-[78vh] max-w-full rounded-2xl shadow-2xl"
          />
          <div
            v-else-if="imgFailed"
            class="flex flex-col items-center gap-3 rounded-2xl border border-amber-200 bg-white p-8 text-center dark:border-amber-400/30 dark:bg-[#141926]"
          >
            <ImageOff class="h-8 w-8 text-amber-500" />
            <p class="text-sm font-bold text-slate-900 dark:text-white">图片读取失败</p>
            <p class="text-xs text-slate-500 dark:text-slate-400">网络波动或加载超时，点击下方按钮重新读取图片</p>
            <button
              type="button"
              @click="reloadPreviewImage"
              class="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': imgReloading }" />
              <span>刷新重新读取</span>
            </button>
          </div>
          <img
            v-else
            :key="`${props.item.id}-${reloadNonce}`"
            :src="`${props.item.output_url}${props.item.output_url.includes('?') ? '&' : '?'}v=${encodeURIComponent(props.item.updated_at || props.item.id)}${reloadNonce ? `&reload=${reloadNonce}` : ''}`"
            :alt="props.item.prompt"
            @load="imgFailed = false; imgReloading = false"
            @error="imgFailed = true; imgReloading = false"
            class="max-h-[78vh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
          <button
            v-if="!isNativeVideo"
            type="button"
            title="刷新重新读取图片"
            @click="reloadPreviewImage"
            class="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur hover:bg-white dark:border-white/15 dark:bg-black/65 dark:text-slate-200"
          >
            <RefreshCw class="h-3 w-3" :class="{ 'animate-spin': imgReloading }" />
            <span>刷新图片</span>
          </button>
        </div>

        <!-- Right Inspector -->
        <div class="flex w-full shrink-0 flex-col border-t border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#10141f] lg:w-[360px] lg:border-l lg:border-t-0">
          <div class="flex-1 space-y-5 overflow-y-auto p-5">
            <div class="flex items-center gap-2">
              <span
                class="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium"
                :class="
                  props.item.media_type === 'video'
                    ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300'
                    : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                "
              >
                <Film v-if="props.item.media_type === 'video'" class="h-3.5 w-3.5" />
                <ImageIcon v-else class="h-3.5 w-3.5" />
                <span>{{ props.item.media_type === 'video' ? 'AI 视频作品' : 'AI 图像作品' }}</span>
              </span>
              <span class="text-xs text-slate-500">{{ props.item.aspect_ratio }}</span>
            </div>

            <!-- Prompt -->
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <h3 class="text-xs font-medium text-slate-500 dark:text-slate-400">画面描述 (Prompt)</h3>
                <button
                  type="button"
                  @click="copyPrompt"
                  class="flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  <Check v-if="copied" class="h-3 w-3" />
                  <Copy v-else class="h-3 w-3" />
                  <span>{{ copied ? '已复制' : '复制' }}</span>
                </button>
              </div>
              <p class="rounded-xl border border-slate-200/80 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 dark:border-white/[0.07] dark:bg-[#0b0e16] dark:text-slate-200">
                {{ props.item.prompt }}
              </p>
            </div>

            <!-- Negative Prompt -->
            <div v-if="props.item.negative_prompt" class="space-y-1.5">
              <h3 class="text-xs font-medium text-slate-500 dark:text-slate-400">反向提示词</h3>
              <p class="rounded-xl border border-slate-200/80 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/[0.06] dark:bg-[#0b0e16] dark:text-slate-400">
                {{ props.item.negative_prompt }}
              </p>
            </div>

            <!-- E-commerce / Material main + reference images -->
            <div v-if="props.item.main_image_url" class="space-y-1.5">
              <h3 class="text-xs font-medium text-slate-500 dark:text-slate-400">
                {{ props.item.mode === 'material' ? '产品原图 (@图1)' : props.item.mode === 'suite' || props.item.mode === 'aplus' ? '产品源图' : '产品主图' }}
              </h3>
              <img
                :src="props.item.main_image_url"
                alt="产品主图"
                class="h-24 w-24 rounded-xl border border-indigo-300 object-cover dark:border-indigo-400/40"
              />
            </div>

            <div v-if="props.item.reference_images?.length" class="space-y-1.5">
              <h3 class="text-xs font-medium text-slate-500 dark:text-slate-400">
                {{
                  props.item.mode === 'material'
                    ? '材质参考图 (@图2)'
                    : props.item.mode === 'ecom'
                      ? '参考 / 竞品图'
                      : '参考垫图'
                }} ({{ props.item.reference_images.length }} 张)
              </h3>
              <div class="grid grid-cols-4 gap-1.5">
                <img
                  v-for="(refUrl, idx) in props.item.reference_images"
                  :key="`${refUrl}-${idx}`"
                  :src="refUrl"
                  :alt="`参考图 ${idx + 1}`"
                  class="aspect-square w-full rounded-lg border border-slate-200 object-cover dark:border-white/[0.08]"
                />
              </div>
            </div>

            <!-- Single Reference image (i2i / i2v) -->
            <div v-else-if="props.item.reference_image_url" class="space-y-1.5">
              <h3 class="text-xs font-medium text-slate-500 dark:text-slate-400">参考垫图</h3>
              <img
                :src="props.item.reference_image_url"
                alt="参考图"
                class="h-28 w-28 rounded-xl border border-slate-200 object-cover dark:border-white/[0.08]"
              />
            </div>

            <!-- Metadata Grid -->
            <div class="grid grid-cols-2 gap-2.5 text-xs">
              <div class="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <div class="text-[10px] text-slate-500">模型</div>
                <div class="mt-0.5 truncate font-medium text-slate-800 dark:text-slate-200" :title="props.item.model_name">
                  {{ props.item.model_name }}
                </div>
              </div>
              <div class="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <div class="text-[10px] text-slate-500">中转站渠道</div>
                <div class="mt-0.5 truncate font-medium text-slate-800 dark:text-slate-200" :title="props.item.provider_name">
                  {{ props.item.provider_name }}
                </div>
              </div>
              <div class="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <div class="text-[10px] text-slate-500">清晰度 / 比例</div>
                <div class="mt-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {{ props.item.resolution || props.item.size }} · {{ props.item.aspect_ratio }}
                </div>
              </div>
              <div class="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <div class="text-[10px] text-slate-500">{{ props.item.media_type === 'video' ? '时长' : '格式 / 种子' }}</div>
                <div class="mt-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {{
                    props.item.media_type === 'video'
                      ? `${props.item.duration || 5}s`
                      : `${(props.item.output_format && props.item.output_format !== 'auto' ? props.item.output_format : props.item.mime_type?.replace('image/', '') || 'png').toUpperCase()} · ${props.item.seed || '随机'}`
                  }}
                </div>
              </div>
            </div>

            <!-- Category Assignment -->
            <div v-if="props.categories && props.categories.length > 0" class="space-y-1.5">
              <label class="text-xs font-medium text-slate-500 dark:text-slate-400">所属分类</label>
              <select
                :value="props.item.category_id || ''"
                @change="
                  emit('assignCategory', {
                    item: props.item!,
                    categoryId: ($event.target as HTMLSelectElement).value || null
                  })
                "
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-[#171d2d]"
              >
                <option value="">未分类</option>
                <option v-for="cat in props.categories" :key="cat.id" :value="cat.id">
                  {{ cat.name }}
                </option>
              </select>
            </div>
          </div>

          <!-- Footer Actions -->
          <div class="space-y-2 border-t border-slate-200 p-4 dark:border-white/[0.08]">
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                @click="emit('reuse', props.item); emit('close')"
                class="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.09]"
              >
                <Copy class="h-3.5 w-3.5" />
                <span>复用做同款</span>
              </button>
              <button
                v-if="props.item.media_type === 'image'"
                type="button"
                @click="emit('openBrush', { url: props.item.output_url, title: props.item.prompt.slice(0, 18) }); emit('close')"
                class="flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
              >
                <Brush class="h-3.5 w-3.5" />
                <span>画笔涂鸦复用</span>
              </button>
              <button
                v-else
                type="button"
                @click="downloadFile"
                class="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
              >
                <Download class="h-3.5 w-3.5" />
                <span>下载视频</span>
              </button>
            </div>

            <div class="flex items-center gap-2">
              <button
                v-if="props.item.media_type === 'image'"
                type="button"
                @click="downloadFile"
                class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-500 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
              >
                <Download class="h-3.5 w-3.5" />
                <span>下载原图</span>
              </button>
              <button
                type="button"
                @click="emit('favorite', props.item)"
                class="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium transition hover:bg-slate-100 dark:border-white/[0.1] dark:hover:bg-white/[0.08]"
                :class="props.item.is_favorite ? 'text-rose-500 dark:text-rose-400' : 'text-slate-600 dark:text-slate-300'"
              >
                <Heart class="h-3.5 w-3.5" :class="{ 'fill-current': props.item.is_favorite }" />
              </button>
              <button
                type="button"
                @click="emit('delete', props.item); emit('close')"
                class="flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
