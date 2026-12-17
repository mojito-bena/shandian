<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  ArrowRight,
  Brush,
  CheckCircle2,
  Coins,
  Cpu,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  LogIn,
  Moon,
  Paintbrush,
  Shield,
  ShoppingBag,
  Sparkles,
  Sun,
  Zap
} from 'lucide-vue-next';
import { api } from '../api/client';
import { useTheme, type StudioTheme } from '../composables/useTheme';
import type { AuthUser, CreditPricingModel } from '../types';

const props = defineProps<{
  siteName: string;
  currentUser: AuthUser | null;
  allowRegistration?: boolean;
}>();

const emit = defineEmits<{
  (e: 'goLogin'): void;
  (e: 'goRegister'): void;
  (e: 'goCreate'): void;
  (e: 'goAdmin'): void;
}>();

const { theme, setTheme } = useTheme();

const isDark = computed(() => theme.value === 'moonshadow');
const isDaylight = computed(() => theme.value === 'daylight');

const heroBgImage = computed(() => {
  if (theme.value === 'moonshadow') return '/hero-lightning-bg.jpg';
  if (theme.value === 'daylight') return '/hero-lightning-daylight.jpg';
  return '/hero-lightning-electricity.jpg';
});

const themeButtons: { id: StudioTheme; label: string; icon: any }[] = [
  { id: 'lightning', label: '电力', icon: Zap },
  { id: 'moonshadow', label: '月影', icon: Moon },
  { id: 'daylight', label: '日光', icon: Sun }
];

// Interactive Hero Showcase Deck Tabs
type PreviewDeckTab = 'suite' | 'brush' | 'video';
const activeDeckTab = ref<PreviewDeckTab>('suite');

// Pricing section filter
type PricingMediaTab = 'all' | 'image' | 'video';
const pricingMediaTab = ref<PricingMediaTab>('all');

interface ShowcaseModelCard {
  id: string;
  name: string;
  mediaType: 'image' | 'video';
  desc: string;
  brand: 'openai-flare' | 'openai-sunburst' | 'openai' | 'seedream' | 'nanobanana-pro' | 'nanobanana' | 'video' | 'generic';
  tiers: { label: string; credits: number }[];
  maxRefs: number;
  unit: string;
}

const FALLBACK_MODELS: ShowcaseModelCard[] = [
  {
    id: 'model-scapi-gpt-26-flare',
    name: 'GPT Image 2.6 Flare',
    mediaType: 'image',
    desc: 'OpenAI 极速多格式版，支持 1K/2K/4K 清晰度及高保真商业质感输出。',
    brand: 'openai-flare',
    tiers: [
      { label: '1K', credits: 10 },
      { label: '2K', credits: 10 },
      { label: '4K', credits: 10 }
    ],
    maxRefs: 8,
    unit: '张'
  },
  {
    id: 'model-scapi-gpt-26-sunburst',
    name: 'GPT-Image-2.6 Sunburst',
    mediaType: 'image',
    desc: '高饱和表现力与创意光影版本，支持 1K/2K/4K 高清输出与多图参考融合。',
    brand: 'openai-sunburst',
    tiers: [
      { label: '1K', credits: 10 },
      { label: '2K', credits: 10 },
      { label: '4K', credits: 10 }
    ],
    maxRefs: 8,
    unit: '张'
  },
  {
    id: 'model-scapi-gpt-26',
    name: 'GPT Image 2.6',
    mediaType: 'image',
    desc: '标准高精度生图模型，精准还原复杂中英文电商文案与构图细节。',
    brand: 'openai',
    tiers: [{ label: '1K', credits: 10 }],
    maxRefs: 8,
    unit: '张'
  },
  {
    id: 'model-scapi-gpt-25',
    name: 'GPT Image 2.5',
    mediaType: 'image',
    desc: '均衡稳定的经典图像生成与编辑模型，适合日常多风格创作与局部改图。',
    brand: 'openai',
    tiers: [{ label: '1K', credits: 10 }],
    maxRefs: 8,
    unit: '张'
  },
  {
    id: 'model-scapi-seedream-55',
    name: 'Seedream 5.5',
    mediaType: 'image',
    desc: '新一代商业视觉引擎，擅长电商海报与文字排版，支持最多 14 张参考图。',
    brand: 'seedream',
    tiers: [
      { label: '1K', credits: 15 },
      { label: '2K', credits: 20 }
    ],
    maxRefs: 14,
    unit: '张'
  },
  {
    id: 'model-scapi-seedream-50-pro',
    name: 'Seedream 5.0 Pro',
    mediaType: 'image',
    desc: '旗舰商业摄影级画质呈现，支持 1K/2K 分辨率与最多 14 张参考图控制。',
    brand: 'seedream',
    tiers: [
      { label: '1K', credits: 20 },
      { label: '2K', credits: 40 }
    ],
    maxRefs: 14,
    unit: '张'
  },
  {
    id: 'model-scapi-nanobanana-pro',
    name: 'Nano Banana Pro',
    mediaType: 'image',
    desc: '高一致性产品锁定引擎，擅长主体保持、材质精准迁移与 4K 超清出图。',
    brand: 'nanobanana-pro',
    tiers: [
      { label: '1K', credits: 30 },
      { label: '2K', credits: 30 },
      { label: '4K', credits: 30 }
    ],
    maxRefs: 14,
    unit: '张'
  },
  {
    id: 'model-scapi-nanobanana-21',
    name: 'Nano Banana 2.1',
    mediaType: 'image',
    desc: '极速响应生图引擎，支持 1K/2K/4K 清晰度与 21:9 超宽比例，高性价比。',
    brand: 'nanobanana',
    tiers: [
      { label: '1K', credits: 10 },
      { label: '2K', credits: 10 },
      { label: '4K', credits: 10 }
    ],
    maxRefs: 14,
    unit: '张'
  },
  {
    id: 'model-scapi-nanobanana-3',
    name: 'NanoBanana 3',
    mediaType: 'image',
    desc: '最高支持 8K 超清画质输出，按分辨率阶梯透明计费更灵活。',
    brand: 'nanobanana',
    tiers: [
      { label: '1K', credits: 10 },
      { label: '2K', credits: 15 },
      { label: '4K', credits: 20 },
      { label: '8K', credits: 30 }
    ],
    maxRefs: 14,
    unit: '张'
  },
  {
    id: 'model-scapi-video-seedance-20',
    name: 'Seedance 2.0',
    mediaType: 'video',
    desc: '电影级动态运镜视频模型，支持文生视频与首尾帧图生视频，最高 4K 画质。',
    brand: 'video',
    tiers: [
      { label: '480P', credits: 30 },
      { label: '720P', credits: 70 },
      { label: '1080P', credits: 150 },
      { label: '4K', credits: 350 }
    ],
    maxRefs: 2,
    unit: '秒'
  },
  {
    id: 'model-scapi-video-seedance-25',
    name: 'Seedance 2.5',
    mediaType: 'video',
    desc: '新一代高帧率物理动态视频引擎，大幅增强产品光影流转与真实运动细节。',
    brand: 'video',
    tiers: [
      { label: '480P', credits: 50 },
      { label: '720P', credits: 90 },
      { label: '1080P', credits: 250 }
    ],
    maxRefs: 2,
    unit: '秒'
  },
  {
    id: 'model-scapi-video-wan-30',
    name: 'Wan3.0',
    mediaType: 'video',
    desc: '通义万相 3.0 商业短视频模型，支持 480P/720P/1080P 高稳定动态生成。',
    brand: 'video',
    tiers: [
      { label: '480P', credits: 30 },
      { label: '720P', credits: 50 },
      { label: '1080P', credits: 70 }
    ],
    maxRefs: 10,
    unit: '秒'
  },
  {
    id: 'model-scapi-happywan',
    name: 'HappyWan',
    mediaType: 'video',
    desc: '通义 HappyWan 超长单镜视频引擎，支持 4~45 秒、480P/720P/1080P 与多图参考。',
    brand: 'video',
    tiers: [
      { label: '480P', credits: 30 },
      { label: '720P', credits: 50 },
      { label: '1080P', credits: 70 }
    ],
    maxRefs: 50,
    unit: '秒'
  }
];

function inferBrand(name: string, mediaType: string): ShowcaseModelCard['brand'] {
  if (mediaType === 'video') return 'video';
  const s = name.toLowerCase();
  if (s.includes('gpt') || s.includes('openai')) {
    if (s.includes('sunburst')) return 'openai-sunburst';
    return s.includes('flare') ? 'openai-flare' : 'openai';
  }
  if (s.includes('seedream')) return 'seedream';
  if (s.includes('banana') || s.includes('gemini')) {
    return s.includes('pro') ? 'nanobanana-pro' : 'nanobanana';
  }
  return 'generic';
}

const livePricingModels = ref<CreditPricingModel[]>([]);

const allShowcaseModels = computed<ShowcaseModelCard[]>(() => {
  const paidModels = livePricingModels.value.filter(
    (m) => !m.is_demo && (m.pricing?.maxCredits ?? 0) > 0
  );
  if (paidModels.length === 0) return FALLBACK_MODELS;

  return paidModels.map((m) => {
    const mediaType = m.media_type === 'video' ? 'video' : 'image';
    const entries = Object.entries(m.pricing?.byResolution || {});
    const tiers =
      entries.length > 0
        ? entries.map(([label, credits]) => ({ label, credits: Number(credits) }))
        : [{ label: mediaType === 'video' ? '标准' : '1K', credits: Number(m.pricing?.defaultCredits || 10) }];
    const fallbackMatch = FALLBACK_MODELS.find(
      (f) => f.id === m.id || f.name.toLowerCase() === m.display_name.toLowerCase()
    );
    return {
      id: m.id,
      name: m.display_name,
      mediaType,
      desc: m.description || fallbackMatch?.desc || '专业 AI 视觉生成引擎，支持高品质商业图像与动态视频创作。',
      brand: inferBrand(m.display_name, mediaType),
      tiers,
      maxRefs: m.capabilities?.maxReferences || (mediaType === 'video' ? 1 : 8),
      unit: m.pricing?.unit || (mediaType === 'video' ? '秒' : '张')
    };
  });
});

const filteredShowcaseModels = computed(() => {
  if (pricingMediaTab.value === 'all') return allShowcaseModels.value;
  return allShowcaseModels.value.filter((m) => m.mediaType === pricingMediaTab.value);
});

function hasFlatRate(tiers: { label: string; credits: number }[]) {
  if (tiers.length <= 1) return true;
  return tiers.every((t) => t.credits === tiers[0].credits);
}

onMounted(async () => {
  try {
    const res = await api.getCreditPricing();
    if (Array.isArray(res.models) && res.models.length > 0) {
      livePricingModels.value = res.models;
    }
  } catch {
    // static fallback catalog renders cleanly
  }
});
</script>

<template>
  <div
    class="relative flex min-h-screen w-full flex-col overflow-x-hidden transition-colors duration-300"
    :class="
      isDark
        ? 'bg-[#060811] text-white selection:bg-amber-400/30 selection:text-amber-100'
        : isDaylight
          ? 'bg-[#f4faf7] text-slate-900 selection:bg-emerald-200 selection:text-emerald-950'
          : 'bg-[#f8f6f0] text-slate-900 selection:bg-amber-200 selection:text-amber-950'
    "
  >
    <!-- Theme-Matched Background Artwork + Architectural Dot Mesh -->
    <div
      class="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-80 transition-all duration-500"
      :style="{ backgroundImage: `url('${heroBgImage}')` }"
    />
    <div
      class="pointer-events-none fixed inset-0 z-0 transition-colors duration-300"
      :class="
        isDark
          ? 'bg-gradient-to-br from-[#050811]/95 via-[#080d1c]/82 to-[#070b18]/65'
          : isDaylight
            ? 'bg-gradient-to-br from-[#f4faf7]/95 via-white/84 to-emerald-50/55'
            : 'bg-gradient-to-br from-[#faf8f2]/95 via-[#fffdf8]/84 to-amber-50/55'
      "
    />
    <div class="studio-dot-canvas pointer-events-none fixed inset-0 z-0 opacity-65" />

    <!-- Bold Theme-Adaptive Lightning Emblem Watermark -->
    <div
      class="pointer-events-none fixed right-4 top-20 z-0 hidden select-none lg:right-10 lg:block xl:right-16"
      aria-hidden="true"
    >
      <div
        class="absolute inset-10 rounded-full blur-3xl transition-colors duration-300"
        :class="isDark ? 'bg-amber-400/20' : isDaylight ? 'bg-emerald-500/20' : 'bg-amber-500/25'"
      />
      <svg
        class="relative h-[340px] w-[340px] transition-all duration-300 xl:h-[420px] xl:w-[420px]"
        :class="
          isDark
            ? 'opacity-55 drop-shadow-[0_0_42px_rgba(251,191,36,0.4)]'
            : isDaylight
              ? 'opacity-50 drop-shadow-[0_18px_36px_rgba(5,150,105,0.3)]'
              : 'opacity-55 drop-shadow-[0_18px_36px_rgba(180,83,9,0.34)]'
        "
        viewBox="0 0 240 240"
        fill="none"
      >
        <defs>
          <linearGradient id="homeBoltGradV2" x1="35%" y1="5%" x2="70%" y2="95%">
            <stop offset="0%" :stop-color="isDark ? '#fef08a' : isDaylight ? '#10b981' : '#f59e0b'" />
            <stop offset="50%" :stop-color="isDark ? '#f59e0b' : isDaylight ? '#059669' : '#d97706'" />
            <stop offset="100%" :stop-color="isDark ? '#c2410c' : isDaylight ? '#064e3b' : '#92400e'" />
          </linearGradient>
        </defs>
        <circle
          cx="120"
          cy="120"
          r="98"
          :stroke="isDark ? 'rgba(251,191,36,0.28)' : isDaylight ? 'rgba(5,150,105,0.28)' : 'rgba(180,83,9,0.28)'"
          stroke-width="1.5"
          stroke-dasharray="8 8"
        />
        <path
          d="M134 18L44 132h62l-14 90 104-122h-64l18-82z"
          fill="url(#homeBoltGradV2)"
          :stroke="isDark ? '#fde68a' : isDaylight ? '#065f46' : '#78350f'"
          stroke-width="3"
          stroke-linejoin="round"
        />
      </svg>
    </div>

    <!-- ================================================================== -->
    <!-- FLOATING CAPSULE TOP NAVBAR                                        -->
    <!-- ================================================================== -->
    <div class="sticky top-3 z-30 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10">
      <header
        class="flex h-15 items-center justify-between rounded-full border px-4 shadow-lg backdrop-blur-2xl transition-colors sm:px-6"
        :class="
          isDark
            ? 'border-white/[0.12] bg-[#0b101e]/82 text-white shadow-black/40'
            : isDaylight
              ? 'border-emerald-200/85 bg-white/88 text-slate-900 shadow-emerald-950/5'
              : 'border-amber-200/90 bg-white/90 text-slate-900 shadow-amber-950/5'
        "
      >
        <!-- Left Brand -->
        <div class="flex items-center gap-3">
          <div
            class="flex h-9.5 w-9.5 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 shadow-xs ring-1"
            :class="isDark ? 'ring-amber-300/50' : isDaylight ? 'ring-emerald-200' : 'ring-amber-300/80'"
          >
            <img src="/logo.png" alt="闪电空间 Logo" class="h-full w-full object-contain" />
          </div>
          <div class="flex items-center gap-2">
            <span class="text-base font-extrabold tracking-tight">
              {{ props.siteName || '闪电空间' }}
            </span>
            <span
              class="hidden items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold sm:inline-flex"
              :class="
                isDark
                  ? 'border-amber-400/35 bg-amber-400/15 text-amber-200'
                  : isDaylight
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-amber-300 bg-amber-50 text-amber-800'
              "
            >
              <Zap class="h-2.5 w-2.5 fill-current" />
              Creative OS
            </span>
          </div>
        </div>

        <!-- Center Theme Pills -->
        <div
          class="hidden items-center gap-0.5 rounded-full border p-1 md:flex"
          :class="
            isDark
              ? 'border-white/[0.12] bg-white/[0.05]'
              : isDaylight
                ? 'border-emerald-200/80 bg-emerald-50/70'
                : 'border-amber-200/90 bg-amber-50/75'
          "
        >
          <button
            v-for="t in themeButtons"
            :key="t.id"
            type="button"
            @click="setTheme(t.id)"
            class="flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition"
            :class="
              theme === t.id
                ? isDark
                  ? 'bg-indigo-500 text-white shadow-xs'
                  : isDaylight
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-amber-500 text-slate-950 shadow-xs'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-950'
            "
          >
            <component :is="t.icon" class="h-3 w-3" />
            <span>{{ t.label }}</span>
          </button>
        </div>

        <!-- Right Auth / Launch Actions -->
        <div class="flex items-center gap-2">
          <template v-if="props.currentUser">
            <button
              v-if="props.currentUser.role === 'admin'"
              type="button"
              @click="emit('goAdmin')"
              class="hidden items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition sm:flex"
              :class="
                isDark
                  ? 'border-amber-400/35 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                  : isDaylight
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              "
            >
              <Shield class="h-3.5 w-3.5" />
              <span>管理后台</span>
            </button>
            <button
              type="button"
              @click="emit('goCreate')"
              class="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold shadow-md transition hover:brightness-105"
              :class="
                isDaylight
                  ? 'bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 text-white shadow-emerald-500/25'
                  : 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 shadow-amber-500/25'
              "
            >
              <Zap class="h-3.5 w-3.5 fill-current" />
              <span>进入工作台</span>
            </button>
          </template>

          <template v-else>
            <button
              type="button"
              @click="emit('goLogin')"
              class="flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition"
              :class="
                isDark
                  ? 'border-white/25 bg-white/10 text-white hover:border-amber-300/60 hover:bg-white/18'
                  : isDaylight
                    ? 'border-emerald-300 bg-white text-emerald-900 hover:border-emerald-500'
                    : 'border-amber-300 bg-white text-slate-900 hover:border-amber-500'
              "
            >
              <LogIn class="h-3.5 w-3.5" />
              <span>登录</span>
            </button>
            <button
              type="button"
              @click="emit('goCreate')"
              class="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold shadow-md transition hover:brightness-105"
              :class="
                isDaylight
                  ? 'bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 text-white shadow-emerald-500/25'
                  : 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 shadow-amber-500/25'
              "
            >
              <Zap class="h-3.5 w-3.5 fill-current" />
              <span>立即创作</span>
            </button>
          </template>
        </div>
      </header>
    </div>

    <!-- ================================================================== -->
    <!-- MAIN EDITORIAL CONTENT                                             -->
    <!-- ================================================================== -->
    <main class="relative z-10 mx-auto w-full max-w-7xl flex-1 px-5 pb-20 pt-10 sm:px-8 lg:px-10 lg:pt-14">
      <!-- 1. ASYMMETRIC SPLIT HERO: Editorial Headline (7 cols) + Live Studio Preview Deck (5 cols) -->
      <section class="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-10">
        <!-- Left Hero Copy -->
        <div class="space-y-6 lg:col-span-7">
          <div
            class="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold shadow-2xs backdrop-blur-md"
            :class="
              isDark
                ? 'border-amber-400/35 bg-amber-400/12 text-amber-200'
                : isDaylight
                  ? 'border-emerald-300/90 bg-white/90 text-emerald-800'
                  : 'border-amber-300/90 bg-white/90 text-amber-900'
            "
          >
            <Zap
              class="h-3.5 w-3.5 fill-current"
              :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-600' : 'text-amber-600'"
            />
            <span>全栈 AI 图像 · 视频 · 亚马逊电商视觉工作站</span>
          </div>

          <h1
            class="text-4xl font-black leading-[1.14] tracking-tight sm:text-5xl xl:text-[56px]"
            :class="isDark ? 'text-white' : 'text-slate-950'"
          >
            <span
              class="bg-clip-text text-transparent"
              :class="
                isDark
                  ? 'bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-500'
                  : isDaylight
                    ? 'bg-gradient-to-r from-emerald-600 via-green-600 to-teal-600'
                    : 'bg-gradient-to-r from-amber-600 via-orange-500 to-amber-700'
              "
            >
              闪电空间
            </span>
            <span>，</span>
            <br />
            <span>让创作可以像</span>
            <span
              class="bg-clip-text text-transparent"
              :class="
                isDark
                  ? 'bg-gradient-to-r from-yellow-300 via-amber-400 to-cyan-300'
                  : isDaylight
                    ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600'
                    : 'bg-gradient-to-r from-amber-500 via-orange-600 to-rose-600'
              "
            >
              闪电般丝滑
            </span>
          </h1>

          <p
            class="max-w-xl text-sm leading-relaxed sm:text-base"
            :class="isDark ? 'text-slate-300' : 'text-slate-600'"
          >
            一套工作台贯通多引擎文生图、多部位画笔局部精修、动态视频创作，以及「模板库选模板 → 产品图片 + 产品画像文档 → 一键生成 1:1 全套主图与 21:9 品牌 A+」商业闭环。
          </p>

          <!-- Primary CTA Row -->
          <div class="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              @click="emit('goCreate')"
              class="group flex items-center gap-2.5 rounded-full px-7 py-3.5 text-sm font-extrabold shadow-xl transition-all hover:-translate-y-0.5 hover:brightness-105 sm:text-base"
              :class="
                isDaylight
                  ? 'bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 text-white shadow-emerald-500/30'
                  : 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 shadow-amber-500/30'
              "
            >
              <Zap class="h-4.5 w-4.5 fill-current transition-transform group-hover:scale-110" />
              <span>立即创作</span>
              <ArrowRight class="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </button>

            <button
              v-if="!props.currentUser"
              type="button"
              @click="emit('goLogin')"
              class="flex items-center gap-2 rounded-full border px-7 py-3.5 text-sm font-bold backdrop-blur-md transition-all hover:-translate-y-0.5 sm:text-base"
              :class="
                isDark
                  ? 'border-white/25 bg-white/10 text-white hover:border-amber-300/60 hover:bg-white/15'
                  : isDaylight
                    ? 'border-emerald-300 bg-white/95 text-slate-900 shadow-sm hover:border-emerald-500'
                    : 'border-amber-300 bg-white/95 text-slate-900 shadow-sm hover:border-amber-500'
              "
            >
              <LogIn
                class="h-4.5 w-4.5"
                :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-600' : 'text-amber-600'"
              />
              <span>登录账号</span>
            </button>

            <button
              v-if="!props.currentUser && props.allowRegistration"
              type="button"
              @click="emit('goRegister')"
              class="rounded-full px-4 py-3 text-sm font-bold underline-offset-4 transition hover:underline"
              :class="
                isDark
                  ? 'text-amber-200 hover:text-white'
                  : isDaylight
                    ? 'text-emerald-700 hover:text-emerald-950'
                    : 'text-amber-800 hover:text-amber-950'
              "
            >
              免费注册 →
            </button>
          </div>

          <!-- Architectural Metric Strip -->
          <div class="grid max-w-xl grid-cols-3 gap-3 pt-3">
            <div
              class="rounded-2xl border px-3.5 py-2.5 backdrop-blur-md"
              :class="
                isDark
                  ? 'border-white/[0.1] bg-white/[0.04]'
                  : 'border-slate-200/80 bg-white/85 shadow-2xs'
              "
            >
              <div class="font-mono text-lg font-black" :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-600' : 'text-amber-600'">
                16+
              </div>
              <div class="text-[11px] font-medium" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
                图像与视频旗舰引擎
              </div>
            </div>
            <div
              class="rounded-2xl border px-3.5 py-2.5 backdrop-blur-md"
              :class="
                isDark
                  ? 'border-white/[0.1] bg-white/[0.04]'
                  : 'border-slate-200/80 bg-white/85 shadow-2xs'
              "
            >
              <div class="font-mono text-lg font-black" :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-600' : 'text-amber-600'">
                1:1 & 21:9
              </div>
              <div class="text-[11px] font-medium" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
                全套主图与 A+ 闭环
              </div>
            </div>
            <div
              class="rounded-2xl border px-3.5 py-2.5 backdrop-blur-md"
              :class="
                isDark
                  ? 'border-white/[0.1] bg-white/[0.04]'
                  : 'border-slate-200/80 bg-white/85 shadow-2xs'
              "
            >
              <div class="font-mono text-lg font-black" :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-600' : 'text-amber-600'">
                100%
              </div>
              <div class="text-[11px] font-medium" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
                失败自动返还积分
              </div>
            </div>
          </div>
        </div>

        <!-- Right Interactive Studio Live Preview Deck -->
        <div class="lg:col-span-5">
          <div
            class="overflow-hidden rounded-[28px] border p-4 shadow-2xl backdrop-blur-2xl transition-colors sm:p-5"
            :class="
              isDark
                ? 'border-white/[0.14] bg-[#0c1222]/88 shadow-black/60'
                : isDaylight
                  ? 'border-emerald-200/90 bg-white/92 shadow-emerald-950/10'
                  : 'border-amber-200/90 bg-white/94 shadow-amber-950/10'
            "
          >
            <!-- Window Top Bar + Interactive Deck Tabs -->
            <div class="flex flex-wrap items-center justify-between gap-2 border-b pb-3" :class="isDark ? 'border-white/[0.08]' : 'border-slate-200/80'">
              <div class="flex items-center gap-1.5">
                <span class="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span class="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span class="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span class="ml-1.5 text-[11px] font-bold opacity-70">工作流实时预演</span>
              </div>

              <div
                class="flex items-center gap-1 rounded-full p-0.5 text-[11px] font-bold"
                :class="isDark ? 'bg-white/[0.06]' : 'bg-slate-100'"
              >
                <button
                  type="button"
                  @click="activeDeckTab = 'suite'"
                  class="rounded-full px-2.5 py-1 transition"
                  :class="activeDeckTab === 'suite' ? 'bg-indigo-600 text-white' : 'opacity-70 hover:opacity-100'"
                >
                  主图 / A+
                </button>
                <button
                  type="button"
                  @click="activeDeckTab = 'brush'"
                  class="rounded-full px-2.5 py-1 transition"
                  :class="activeDeckTab === 'brush' ? 'bg-indigo-600 text-white' : 'opacity-70 hover:opacity-100'"
                >
                  局部框选
                </button>
                <button
                  type="button"
                  @click="activeDeckTab = 'video'"
                  class="rounded-full px-2.5 py-1 transition"
                  :class="activeDeckTab === 'video' ? 'bg-indigo-600 text-white' : 'opacity-70 hover:opacity-100'"
                >
                  动态视频
                </button>
              </div>
            </div>

            <!-- Deck Slide 1: 1 Product Image + 1 Persona Doc -> 8x 1:1 Main Images & 21:9 A+ -->
            <div v-if="activeDeckTab === 'suite'" class="mt-4 space-y-3.5">
              <div class="grid grid-cols-2 gap-2.5">
                <div
                  class="rounded-2xl border p-3"
                  :class="isDark ? 'border-white/[0.09] bg-white/[0.04]' : 'border-slate-200/80 bg-slate-50/90'"
                >
                  <div class="flex items-center gap-1.5 text-[11px] font-bold text-amber-500">
                    <ImageIcon class="h-3.5 w-3.5" />
                    <span>输入 ① 客户产品原图</span>
                  </div>
                  <p class="mt-1 text-[11px] opacity-75">100% 锁定产品真实造型、结构比例与配色细节</p>
                </div>
                <div
                  class="rounded-2xl border p-3"
                  :class="isDark ? 'border-white/[0.09] bg-white/[0.04]' : 'border-slate-200/80 bg-slate-50/90'"
                >
                  <div class="flex items-center gap-1.5 text-[11px] font-bold text-indigo-500">
                    <FileText class="h-3.5 w-3.5" />
                    <span>输入 ② 产品画像文档</span>
                  </div>
                  <p class="mt-1 text-[11px] opacity-75">自动提取核心卖点、材质规格与适用人群场景</p>
                </div>
              </div>

              <div
                class="rounded-2xl border p-3.5"
                :class="isDark ? 'border-amber-400/25 bg-amber-500/10' : 'border-amber-200 bg-amber-50/75'"
              >
                <div class="mb-2 flex items-center justify-between text-xs font-extrabold">
                  <span class="flex items-center gap-1.5">
                    <Layers class="h-3.5 w-3.5 text-amber-500" />
                    <span>输出：8 张 1:1 全套主附图 + 21:9 A+ 横幅</span>
                  </span>
                  <span class="rounded-full bg-amber-500 px-2 py-0.5 font-mono text-[10px] text-slate-950">一键并发</span>
                </div>
                <div class="grid grid-cols-4 gap-1.5">
                  <div
                    v-for="(tag, idx) in ['纯白主图', '核心卖点', '生活场景', '工艺微距', '尺寸规格', '多角展示', '户外搭配', '旗舰海报']"
                    :key="idx"
                    class="flex aspect-square flex-col items-center justify-center rounded-xl border text-center text-[10px] font-bold"
                    :class="
                      isDark
                        ? 'border-white/[0.12] bg-[#0e1527] text-slate-200'
                        : 'border-amber-200/80 bg-white text-slate-800 shadow-2xs'
                    "
                  >
                    <span class="font-mono text-[9px] opacity-55">1:1 #{{ idx + 1 }}</span>
                    <span>{{ tag }}</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Deck Slide 2: Multi-Region Brush Box Selection -->
            <div v-else-if="activeDeckTab === 'brush'" class="mt-4 space-y-3">
              <div
                class="studio-dot-canvas relative flex h-44 flex-col justify-between overflow-hidden rounded-2xl border p-3.5"
                :class="isDark ? 'border-white/[0.1] bg-[#090d18]' : 'border-slate-200 bg-slate-50'"
              >
                <div class="inline-flex w-fit items-center gap-1.5 rounded-lg border-2 border-dashed border-rose-500 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-500">
                  <span>#1 红框部位：替换为胡桃木手柄</span>
                </div>
                <div class="inline-flex w-fit self-end items-center gap-1.5 rounded-lg border-2 border-dashed border-amber-500 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-600 dark:text-amber-300">
                  <span>#2 黄框部位：添加极简烫金品牌标</span>
                </div>
                <div class="flex items-center justify-between text-[11px] font-semibold opacity-80">
                  <span>支持同时框选多处并输入独立提示词</span>
                  <span class="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold text-white">完成标注 → 参考垫图</span>
                </div>
              </div>
              <p class="text-xs leading-relaxed opacity-80">
                点进画笔即可在图片上同时框选多个需要修改的局部部位，每个框独立输入修改要求，点击「完成标注」自动回填至图生图参考垫图。
              </p>
            </div>

            <!-- Deck Slide 3: Multi-Engine Video Creation -->
            <div v-else class="mt-4 space-y-3">
              <div class="grid grid-cols-2 gap-2">
                <div
                  v-for="vm in ['Seedance 2.5 · 1080P', 'Seedance 2.0 · 4K', 'Wan3.0 · 商业短片', 'Gemini Omni · 极速']"
                  :key="vm"
                  class="flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold"
                  :class="isDark ? 'border-white/[0.1] bg-white/[0.04]' : 'border-slate-200/80 bg-slate-50'"
                >
                  <Film class="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  <span class="truncate">{{ vm }}</span>
                </div>
              </div>
              <div
                class="rounded-2xl border p-3 text-xs leading-relaxed"
                :class="isDark ? 'border-indigo-400/25 bg-indigo-500/10 text-indigo-100' : 'border-indigo-200 bg-indigo-50/70 text-indigo-950'"
              >
                支持文生视频与多图首尾帧图生视频，产品 360° 环绕运镜、微距光影流转与商业广告短片一键出片。
              </div>
            </div>

            <button
              type="button"
              @click="emit('goCreate')"
              class="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-extrabold transition"
              :class="
                isDark
                  ? 'border-white/[0.12] bg-white/[0.06] text-white hover:bg-white/[0.12]'
                  : 'border-slate-200 bg-slate-900 text-white hover:bg-slate-800'
              "
            >
              <span>立即前往工作台体验</span>
              <ArrowRight class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      <!-- ================================================================ -->
      <!-- 2. EDITORIAL ASYMMETRIC BENTO CAPABILITY MATRIX                  -->
      <!-- ================================================================ -->
      <section class="mt-20 space-y-6 lg:mt-24">
        <div class="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <span
              class="text-xs font-extrabold uppercase tracking-widest"
              :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-600' : 'text-amber-700'"
            >
              Full-Stack Creative Matrix
            </span>
            <h2 class="mt-1 text-2xl font-black tracking-tight sm:text-3xl">
              六大核心视觉模块 · 覆盖创作全链路
            </h2>
          </div>
          <p class="text-xs sm:text-sm" :class="isDark ? 'text-slate-400' : 'text-slate-500'">
            左侧悬浮导航坞一键直达任一专业模块
          </p>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-12">
          <!-- Bento 1 (7 cols): Main Image 1:1 & 21:9 A+ Closed Loop -->
          <div
            @click="emit('goCreate')"
            class="group cursor-pointer rounded-3xl border p-6 backdrop-blur-xl transition-all hover:-translate-y-0.5 md:col-span-7"
            :class="
              isDark
                ? 'border-white/[0.12] bg-[#0c1222]/80 hover:border-amber-300/50'
                : 'border-slate-200/90 bg-white/90 shadow-sm hover:border-amber-400 hover:shadow-lg'
            "
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-sm">
                <Layers class="h-5 w-5" />
              </div>
              <span class="rounded-full border border-amber-300/60 bg-amber-500/10 px-3 py-1 font-mono text-[11px] font-bold text-amber-600 dark:text-amber-300">
                一张图片生成所有主附图
              </span>
            </div>
            <h3 class="mt-4 text-lg font-extrabold">一套主图 (1:1) & 一套 A+ (21:9) 智能套图系统</h3>
            <p class="mt-2 text-xs leading-relaxed sm:text-sm" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
              在独立分类的「模板库」挑选主图模板或 A+ 模板，上传 1 张客户产品图 + 1 份产品画像文档（含产品卖点与基本信息），一键并发生成 8 张 1:1 标准主附图或最多 8 模块 21:9 品牌详情页。
            </p>
            <div class="mt-4 flex flex-wrap gap-2 text-[11px] font-bold">
              <span class="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-amber-700 dark:text-amber-300">
                <CheckCircle2 class="h-3 w-3" /> 主图模板与 A+ 模板独立管理
              </span>
              <span class="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-1 text-indigo-700 dark:text-indigo-300">
                <CheckCircle2 class="h-3 w-3" /> Word / TXT / PDF 产品画像直传
              </span>
            </div>
          </div>

          <!-- Bento 2 (5 cols): Multi-Model Image + Multi-Region Brush -->
          <div
            @click="emit('goCreate')"
            class="group cursor-pointer rounded-3xl border p-6 backdrop-blur-xl transition-all hover:-translate-y-0.5 md:col-span-5"
            :class="
              isDark
                ? 'border-white/[0.12] bg-[#0c1222]/80 hover:border-indigo-400/50'
                : 'border-slate-200/90 bg-white/90 shadow-sm hover:border-indigo-400 hover:shadow-lg'
            "
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
                <Brush class="h-5 w-5" />
              </div>
              <span class="rounded-full bg-indigo-500/15 px-3 py-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                多部位框选改图
              </span>
            </div>
            <h3 class="mt-4 text-lg font-extrabold">旗舰生图 + 画笔多部位局部编辑</h3>
            <p class="mt-2 text-xs leading-relaxed sm:text-sm" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
              直连 9 款生图模型，最高 8K 超清输出并自动优先输出 JPEG；支持在画笔中同时框选多处部位并分别填写修改提示词，完成标注直接作为参考垫图精准改图。
            </p>
          </div>

          <!-- Bento 3 (4 cols): E-Com Competitor Studio -->
          <div
            @click="emit('goCreate')"
            class="group cursor-pointer rounded-3xl border p-5 backdrop-blur-xl transition-all hover:-translate-y-0.5 md:col-span-4"
            :class="
              isDark
                ? 'border-white/[0.12] bg-[#0c1222]/80 hover:border-amber-300/50'
                : 'border-slate-200/90 bg-white/90 shadow-sm hover:border-amber-400 hover:shadow-md'
            "
          >
            <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-500/15 text-orange-600 dark:text-orange-300">
              <ShoppingBag class="h-5 w-5" />
            </div>
            <h3 class="text-base font-extrabold">亚马逊电商竞品仿创</h3>
            <p class="mt-1.5 text-xs leading-relaxed" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
              1 张自有产品主图 + 最多 8 张竞品参考图，每行支持独立模型、清晰度、比例与历史版本淡出对比。
            </p>
          </div>

          <!-- Bento 4 (4 cols): Material Precision Transfer -->
          <div
            @click="emit('goCreate')"
            class="group cursor-pointer rounded-3xl border p-5 backdrop-blur-xl transition-all hover:-translate-y-0.5 md:col-span-4"
            :class="
              isDark
                ? 'border-white/[0.12] bg-[#0c1222]/80 hover:border-cyan-400/50'
                : 'border-slate-200/90 bg-white/90 shadow-sm hover:border-teal-400 hover:shadow-md'
            "
          >
            <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
              <Paintbrush class="h-5 w-5" />
            </div>
            <h3 class="text-base font-extrabold">同款材质与色彩精准迁移</h3>
            <p class="mt-1.5 text-xs leading-relaxed" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
              严格锁定 @图1 产品造型与透视光影，仅将 @图2 的材质肌理、光泽与色彩自然迁移至对应部件。
            </p>
          </div>

          <!-- Bento 5 (4 cols): Video Studio & Asset Library -->
          <div
            @click="emit('goCreate')"
            class="group cursor-pointer rounded-3xl border p-5 backdrop-blur-xl transition-all hover:-translate-y-0.5 md:col-span-4"
            :class="
              isDark
                ? 'border-white/[0.12] bg-[#0c1222]/80 hover:border-emerald-400/50'
                : 'border-slate-200/90 bg-white/90 shadow-sm hover:border-emerald-400 hover:shadow-md'
            "
          >
            <div class="mb-3 flex items-center gap-2">
              <div class="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                <Film class="h-5 w-5" />
              </div>
              <div class="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-600 dark:text-violet-300">
                <FolderOpen class="h-5 w-5" />
              </div>
            </div>
            <h3 class="text-base font-extrabold">多引擎动态视频 & 作品分类库</h3>
            <p class="mt-1.5 text-xs leading-relaxed" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
              内置 Seedance 2.5、Wan3.0 等 7 款视频生成模型，配合 8 列高密度图片作品与视频作品自定义分类归档。
            </p>
          </div>
        </div>
      </section>

      <!-- ================================================================ -->
      <!-- 3. TRANSPARENT MODEL & CREDIT PRICING SHOWCASE                   -->
      <!-- ================================================================ -->
      <section class="mt-20 space-y-6 lg:mt-24">
        <div class="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div
              class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold"
              :class="
                isDark
                  ? 'border-amber-400/35 bg-amber-400/12 text-amber-200'
                  : isDaylight
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
              "
            >
              <Cpu class="h-3.5 w-3.5" />
              <span>模型矩阵与透明积分费率</span>
            </div>
            <h2 class="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
              全系顶尖生图与视频引擎 · 按需透明计费
            </h2>
            <p class="mt-1 text-xs sm:text-sm" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
              严格按照 1 元 = 100 积分透明换算，生成失败系统自动全额返还积分。
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2.5">
            <!-- Media Filter Tabs -->
            <div
              class="flex items-center gap-1 rounded-full border p-1 text-xs font-bold"
              :class="
                isDark
                  ? 'border-white/[0.12] bg-white/[0.05]'
                  : 'border-slate-200 bg-white/90 shadow-2xs'
              "
            >
              <button
                type="button"
                @click="pricingMediaTab = 'all'"
                class="rounded-full px-3.5 py-1 transition"
                :class="pricingMediaTab === 'all' ? 'bg-indigo-600 text-white' : 'opacity-70 hover:opacity-100'"
              >
                全部 ({{ allShowcaseModels.length }})
              </button>
              <button
                type="button"
                @click="pricingMediaTab = 'image'"
                class="rounded-full px-3.5 py-1 transition"
                :class="pricingMediaTab === 'image' ? 'bg-indigo-600 text-white' : 'opacity-70 hover:opacity-100'"
              >
                生图模型
              </button>
              <button
                type="button"
                @click="pricingMediaTab = 'video'"
                class="rounded-full px-3.5 py-1 transition"
                :class="pricingMediaTab === 'video' ? 'bg-indigo-600 text-white' : 'opacity-70 hover:opacity-100'"
              >
                视频模型
              </button>
            </div>

            <div
              class="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold"
              :class="
                isDark
                  ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
                  : isDaylight
                    ? 'border-emerald-200 bg-white text-emerald-800 shadow-2xs'
                    : 'border-amber-300 bg-white text-amber-900 shadow-2xs'
              "
            >
              <Coins class="h-3.5 w-3.5" :class="isDaylight ? 'text-emerald-600' : 'text-amber-500'" />
              <span>1 元 = 100 积分</span>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="m in filteredShowcaseModels"
            :key="m.id"
            class="group flex flex-col justify-between rounded-3xl border p-5 backdrop-blur-xl transition-all hover:-translate-y-0.5"
            :class="
              isDark
                ? 'border-white/[0.11] bg-[#0b1020]/82 hover:border-amber-300/45'
                : isDaylight
                  ? 'border-emerald-200/80 bg-white/92 shadow-sm hover:border-emerald-400 hover:shadow-md'
                  : 'border-slate-200/90 bg-white/94 shadow-sm hover:border-amber-400 hover:shadow-md'
            "
          >
            <div>
              <div class="flex items-start justify-between gap-2.5">
                <div class="flex min-w-0 items-center gap-3">
                  <span
                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl shadow-xs"
                    :class="
                      m.brand === 'openai-flare'
                        ? 'bg-gradient-to-br from-amber-500 to-orange-600 text-white'
                        : m.brand === 'openai-sunburst'
                          ? 'bg-gradient-to-br from-orange-400 via-rose-500 to-amber-500 text-white'
                          : m.brand === 'openai'
                            ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white'
                            : m.brand === 'seedream'
                              ? 'bg-gradient-to-br from-sky-500 via-blue-600 to-violet-600 text-white'
                              : m.brand === 'nanobanana-pro'
                                ? 'bg-gradient-to-br from-yellow-400 via-amber-400 to-orange-500 text-slate-950'
                                : m.brand === 'nanobanana'
                                  ? 'bg-gradient-to-br from-yellow-300 to-amber-400 text-slate-950'
                                  : m.brand === 'video'
                                    ? 'bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 text-white'
                                    : 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white'
                    "
                  >
                    <Film v-if="m.brand === 'video'" class="h-4.5 w-4.5" />
                    <svg
                      v-else-if="m.brand === 'openai' || m.brand === 'openai-flare' || m.brand === 'openai-sunburst'"
                      class="h-4.5 w-4.5"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path
                        d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.51 2.9A5.98 5.98 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07ZM13.26 22.43a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.8.8 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.49 4.5Zm-9.66-4.13a4.47 4.47 0 0 1-.53-3.01l.14.08 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06l-4.84 2.79a4.5 4.5 0 0 1-6.14-1.64ZM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.9Zm16.6 3.86-5.83-3.37 2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.41-.68Zm2.01-3.02-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.66ZM8.31 12.86 6.29 11.7a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.8.8 0 0 0-.39.68Zm1.1-2.37 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5Z"
                      />
                    </svg>
                    <svg v-else-if="m.brand === 'seedream'" class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2c1.6 4.7 5.3 8.4 10 10-4.7 1.6-8.4 5.3-10 10-1.6-4.7-5.3-8.4-10-10 4.7-1.6 8.4-5.3 10-10Z" />
                      <circle cx="12" cy="12" r="2.6" fill="#0ea5e9" />
                    </svg>
                    <svg v-else-if="m.brand === 'nanobanana' || m.brand === 'nanobanana-pro'" class="h-5 w-5" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M17.2 4.3c.9 3.6-.1 7.9-3.1 10.9-2.8 2.8-6.7 3.9-10.1 3.2-.5-.1-.7.6-.3.9 3.8 2.8 9.4 2.4 13.1-1.3 3.7-3.7 4.2-9.2 1.6-13.2-.3-.5-1.3-.9-1.2-.5Z"
                        fill="currentColor"
                      />
                      <path d="M18.6 3.2l.8 1.5-1.5.7-.6-1.4 1.3-.8Z" fill="currentColor" />
                      <path d="M7.8 5.2l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9.9-2.2Z" fill="currentColor" />
                    </svg>
                    <Sparkles v-else class="h-4.5 w-4.5" />
                  </span>

                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <h3 class="truncate text-sm font-extrabold">{{ m.name }}</h3>
                      <span
                        class="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold"
                        :class="
                          m.mediaType === 'video'
                            ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        "
                      >
                        {{ m.mediaType === 'video' ? '视频' : '图像' }}
                      </span>
                    </div>
                    <div class="text-[11px]" :class="isDark ? 'text-slate-400' : 'text-slate-500'">
                      支持最多 {{ m.maxRefs }} 张参考图
                    </div>
                  </div>
                </div>

                <!-- Summary Credit Pill -->
                <span
                  class="shrink-0 rounded-full px-2.5 py-1 font-mono text-xs font-extrabold"
                  :class="
                    isDark
                      ? 'bg-amber-400/18 text-amber-200 ring-1 ring-amber-400/35'
                      : isDaylight
                        ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300/80'
                        : 'bg-amber-50 text-amber-900 ring-1 ring-amber-300/90'
                  "
                >
                  {{
                    hasFlatRate(m.tiers)
                      ? `${m.tiers[0].credits} 积分/${m.unit}`
                      : `${Math.min(...m.tiers.map((t) => t.credits))}-${Math.max(...m.tiers.map((t) => t.credits))} 积分/${m.unit}`
                  }}
                </span>
              </div>

              <p class="mt-3 line-clamp-2 text-xs leading-relaxed" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
                {{ m.desc }}
              </p>
            </div>

            <div
              class="mt-4 flex flex-wrap items-center gap-1.5 border-t pt-3"
              :class="isDark ? 'border-white/[0.08]' : 'border-slate-100'"
            >
              <span
                v-for="tier in m.tiers"
                :key="tier.label"
                class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold"
                :class="
                  isDark
                    ? 'border-white/[0.12] bg-white/[0.05] text-slate-200'
                    : isDaylight
                      ? 'border-emerald-200/80 bg-emerald-50/60 text-emerald-900'
                      : 'border-slate-200 bg-slate-50 text-slate-800'
                "
              >
                <span class="opacity-75">{{ tier.label }}</span>
                <span>·</span>
                <span :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-700' : 'text-amber-700'">
                  {{ tier.credits }} 积分
                </span>
              </span>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- Minimal Footer -->
    <footer
      class="relative z-10 border-t px-6 py-5 text-center text-xs backdrop-blur-md transition-colors"
      :class="
        isDark
          ? 'border-white/[0.08] bg-[#050811]/75 text-slate-400'
          : isDaylight
            ? 'border-emerald-200/60 bg-white/80 text-slate-600'
            : 'border-amber-200/60 bg-white/80 text-slate-600'
      "
    >
      ⚡ {{ props.siteName || '闪电空间' }} · 闪电空间，让创作可以像闪电般丝滑
    </footer>
  </div>
</template>
