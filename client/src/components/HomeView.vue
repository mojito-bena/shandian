<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  ArrowRight,
  Coins,
  Cpu,
  Image as ImageIcon,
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

const featureCards = computed(() => {
  const darkAccents = [
    'from-amber-400/25 to-yellow-500/10 text-amber-300 ring-amber-400/35',
    'from-orange-400/25 to-amber-500/10 text-orange-300 ring-orange-400/35',
    'from-cyan-400/25 to-indigo-500/10 text-cyan-300 ring-cyan-400/35',
    'from-violet-400/25 to-indigo-500/10 text-violet-300 ring-violet-400/35'
  ];
  const electricityAccents = [
    'from-amber-100 to-yellow-50 text-amber-700 ring-amber-300/80',
    'from-orange-100 to-amber-50 text-orange-700 ring-orange-300/80',
    'from-yellow-100 to-amber-50 text-amber-800 ring-amber-300/80',
    'from-amber-100 to-orange-50 text-amber-700 ring-amber-300/80'
  ];
  const daylightAccents = [
    'from-emerald-100 to-teal-50 text-emerald-700 ring-emerald-300/80',
    'from-green-100 to-emerald-50 text-green-700 ring-green-300/80',
    'from-teal-100 to-cyan-50 text-teal-700 ring-teal-300/80',
    'from-emerald-100 to-green-50 text-emerald-700 ring-emerald-300/80'
  ];
  const palette = isDark.value ? darkAccents : isDaylight.value ? daylightAccents : electricityAccents;

  return [
    {
      icon: ImageIcon,
      title: '旗舰多模型文生图 / 图生图',
      desc: '直连 GPT Image 2.6、Seedream 5.5、NanoBanana 3，最高 8K 超清输出与 14 图参考。',
      accent: palette[0]
    },
    {
      icon: ShoppingBag,
      title: '亚马逊电商主图工坊',
      desc: '1 张主图搭配最多 8 张竞品参考，独立模型/清晰度/格式与历史淡出预览。',
      accent: palette[1]
    },
    {
      icon: Paintbrush,
      title: '同款产品材质精准迁移',
      desc: '锁定原产品造型与透视结构，精准替换表面材质纹理与色彩，按住即可对比原图。',
      accent: palette[2]
    },
    {
      icon: Sparkles,
      title: '一张图生成一套主图',
      desc: '一张图片生成所有主附图：单图一键同时生成 8 张主附图，支持自定义窗口名、独立模型与提示词模板复用。',
      accent: palette[3]
    }
  ];
});

interface ShowcaseModelCard {
  id: string;
  name: string;
  desc: string;
  brand: 'openai-flare' | 'openai-sunburst' | 'openai' | 'seedream' | 'nanobanana-pro' | 'nanobanana' | 'generic';
  tiers: { label: string; credits: number }[];
  maxRefs: number;
  unit: string;
}

const FALLBACK_MODELS: ShowcaseModelCard[] = [
  {
    id: 'model-scapi-gpt-26-flare',
    name: 'GPT Image 2.6 Flare',
    desc: 'OpenAI 极速多格式版，支持 1K/2K/4K 清晰度及 PNG/JPEG/WEBP/GIF/SVG 多格式输出。',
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
    desc: '标准高精度生图模型，精准还原复杂英文/中文文案与构图细节，稳定高效。',
    brand: 'openai',
    tiers: [{ label: '1K', credits: 10 }],
    maxRefs: 8,
    unit: '张'
  },
  {
    id: 'model-scapi-gpt-25',
    name: 'GPT Image 2.5',
    desc: '均衡稳定的经典图像生成与编辑模型，适合日常多风格创作与局部参考改图。',
    brand: 'openai',
    tiers: [{ label: '1K', credits: 10 }],
    maxRefs: 8,
    unit: '张'
  },
  {
    id: 'model-scapi-seedream-55',
    name: 'Seedream 5.5',
    desc: '字节新一代视觉模型，擅长商业电商海报与文字排版，支持最多 14 张参考图。',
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
    desc: '专业商业级画质呈现，支持 1K/2K 分辨率与最多 14 张参考图精准控制。',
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
    desc: 'Google 旗舰一致性模型，擅长产品主体锁定、材质精准迁移与 4K 超清商业出图。',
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
    desc: '极速响应生图引擎，支持 1K/2K/4K 清晰度与超宽比例，性价比极高。',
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
    desc: '最高支持 8K 超清画质与透明背景 RGBA/PNG 输出，按分辨率阶梯计费更省心。',
    brand: 'nanobanana',
    tiers: [
      { label: '1K', credits: 10 },
      { label: '2K', credits: 15 },
      { label: '4K', credits: 20 },
      { label: '8K', credits: 30 }
    ],
    maxRefs: 14,
    unit: '张'
  }
];

function inferBrand(name: string): ShowcaseModelCard['brand'] {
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

const showcaseModels = computed<ShowcaseModelCard[]>(() => {
  const paidImageModels = livePricingModels.value.filter(
    (m) => m.media_type === 'image' && !m.is_demo && (m.pricing?.maxCredits ?? 0) > 0
  );
  if (paidImageModels.length === 0) return FALLBACK_MODELS;

  return paidImageModels.map((m) => {
    const entries = Object.entries(m.pricing?.byResolution || {});
    const tiers =
      entries.length > 0
        ? entries.map(([label, credits]) => ({ label, credits: Number(credits) }))
        : [{ label: '1K', credits: Number(m.pricing?.defaultCredits || 10) }];
    const fallbackMatch = FALLBACK_MODELS.find((f) => f.id === m.id || f.name.toLowerCase() === m.display_name.toLowerCase());
    return {
      id: m.id,
      name: m.display_name,
      desc: m.description || fallbackMatch?.desc || '专业 AI 视觉生成模型，支持高质量文生图与参考图创作。',
      brand: inferBrand(m.display_name),
      tiers,
      maxRefs: m.capabilities?.maxReferences || 8,
      unit: m.pricing?.unit || '张'
    };
  });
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
    // fallback static catalog already displays cleanly
  }
});
</script>

<template>
  <div
    class="relative flex min-h-screen w-full flex-col overflow-x-hidden transition-colors duration-300"
    :class="
      isDark
        ? 'bg-[#070a14] text-white selection:bg-amber-400/30 selection:text-amber-100'
        : isDaylight
          ? 'bg-white text-slate-900 selection:bg-emerald-200 selection:text-emerald-950'
          : 'bg-[#fffdf7] text-slate-900 selection:bg-amber-200 selection:text-amber-950'
    "
  >
    <!-- Theme-Matched Full-Bleed Lightning Background Artwork -->
    <div
      class="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat transition-all duration-500"
      :style="{ backgroundImage: `url('${heroBgImage}')` }"
    />

    <!-- Theme-Adaptive Readability Overlays (preserve bright right-side ribbons while keeping left typography crystal clear) -->
    <div
      class="pointer-events-none fixed inset-0 z-0 transition-colors duration-300"
      :class="
        isDark
          ? 'bg-gradient-to-r from-[#060913]/92 via-[#080d1c]/72 to-[#070b18]/40'
          : isDaylight
            ? 'bg-gradient-to-r from-white/92 via-white/65 to-transparent'
            : 'bg-gradient-to-r from-[#fffdf7]/92 via-[#fffdf7]/65 to-transparent'
      "
    />
    <div
      class="pointer-events-none fixed inset-0 z-0 transition-colors duration-300"
      :class="
        isDark
          ? 'bg-gradient-to-t from-[#050811] via-transparent to-[#050811]/65'
          : isDaylight
            ? 'bg-gradient-to-t from-white/85 via-transparent to-white/40'
            : 'bg-gradient-to-t from-[#fffdf7]/85 via-transparent to-[#fffdf7]/40'
      "
    />

    <!-- Bold Theme-Adaptive Decorative Lightning Emblem (clearly visible across all 3 themes) -->
    <div
      class="pointer-events-none fixed right-6 top-24 z-0 hidden select-none lg:right-12 lg:block xl:right-20 xl:top-20"
      aria-hidden="true"
    >
      <!-- Ambient Theme Aura Behind Bolt -->
      <div
        class="absolute inset-8 rounded-full blur-3xl transition-colors duration-300"
        :class="
          isDark
            ? 'bg-amber-400/20'
            : isDaylight
              ? 'bg-emerald-500/20'
              : 'bg-amber-500/25'
        "
      />
      <svg
        class="relative h-[340px] w-[340px] transition-all duration-300 xl:h-[430px] xl:w-[430px]"
        :class="
          isDark
            ? 'opacity-70 drop-shadow-[0_0_42px_rgba(251,191,36,0.45)]'
            : isDaylight
              ? 'opacity-65 drop-shadow-[0_18px_36px_rgba(5,150,105,0.34)]'
              : 'opacity-70 drop-shadow-[0_18px_36px_rgba(180,83,9,0.38)]'
        "
        viewBox="0 0 240 240"
        fill="none"
      >
        <defs>
          <linearGradient id="homeBoltGrad" x1="35%" y1="5%" x2="70%" y2="95%">
            <stop
              offset="0%"
              :stop-color="isDark ? '#fef08a' : isDaylight ? '#10b981' : '#f59e0b'"
            />
            <stop
              offset="48%"
              :stop-color="isDark ? '#f59e0b' : isDaylight ? '#059669' : '#d97706'"
            />
            <stop
              offset="100%"
              :stop-color="isDark ? '#c2410c' : isDaylight ? '#064e3b' : '#92400e'"
            />
          </linearGradient>
          <linearGradient id="homeBoltHighlight" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#ffffff" :stop-opacity="isDark ? '0.65' : '0.45'" />
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
          </linearGradient>
        </defs>

        <!-- Subtle Concentric Energy Ring -->
        <circle
          cx="120"
          cy="120"
          r="98"
          :stroke="isDark ? 'rgba(251,191,36,0.28)' : isDaylight ? 'rgba(5,150,105,0.28)' : 'rgba(180,83,9,0.28)'"
          stroke-width="1.5"
          stroke-dasharray="8 8"
        />
        <circle
          cx="120"
          cy="120"
          r="76"
          :stroke="isDark ? 'rgba(251,191,36,0.18)' : isDaylight ? 'rgba(16,185,129,0.22)' : 'rgba(217,119,6,0.22)'"
          stroke-width="1"
        />

        <!-- Main Bold Stylized Lightning Bolt -->
        <path
          d="M134 18L44 132h62l-14 90 104-122h-64l18-82z"
          fill="url(#homeBoltGrad)"
          :stroke="isDark ? '#fde68a' : isDaylight ? '#065f46' : '#78350f'"
          stroke-width="3.5"
          stroke-linejoin="round"
        />
        <!-- Inner Specular Facet -->
        <path
          d="M131 32L58 124h50l-8 58 76-88h-52l13-62z"
          fill="url(#homeBoltHighlight)"
        />

        <!-- Electric Spark Accents -->
        <path
          d="M192 48l6 14 14 6-14 6-6 14-6-14-14-6 14-6 6-14z"
          :fill="isDark ? '#fde047' : isDaylight ? '#059669' : '#b45309'"
          opacity="0.85"
        />
        <path
          d="M42 178l4 9 9 4-9 4-4 9-4-9-9-4 9-4 4-9z"
          :fill="isDark ? '#fbbf24' : isDaylight ? '#047857' : '#d97706'"
          opacity="0.75"
        />
        <circle
          cx="188"
          cy="172"
          r="4.5"
          :fill="isDark ? '#fef08a' : isDaylight ? '#10b981' : '#b45309'"
          opacity="0.7"
        />
      </svg>
    </div>

    <!-- Top Harmonious Navigation Header (crisp legible text in ALL 3 themes) -->
    <header
      class="relative z-20 flex h-18 w-full items-center justify-between border-b px-5 backdrop-blur-xl transition-colors duration-200 lg:px-12"
      :class="
        isDark
          ? 'border-white/[0.1] bg-[#0a0f1d]/75 text-white'
          : isDaylight
            ? 'border-emerald-200/75 bg-white/88 text-slate-900'
            : 'border-amber-200/85 bg-white/90 text-slate-900'
      "
    >
      <div class="flex items-center gap-3">
        <div
          class="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-white p-0.5 shadow-sm ring-1"
          :class="
            isDark
              ? 'shadow-amber-500/20 ring-amber-300/50'
              : isDaylight
                ? 'ring-emerald-200'
                : 'ring-amber-300/80'
          "
        >
          <img src="/logo.png" alt="闪电空间 Logo" class="h-full w-full object-contain" />
        </div>
        <div>
          <div class="flex items-center gap-2">
            <span
              class="text-base font-extrabold tracking-tight"
              :class="isDark ? 'text-white' : 'text-slate-900'"
            >
              {{ props.siteName || '闪电空间' }}
            </span>
            <span
              class="hidden items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:inline-flex"
              :class="
                isDark
                  ? 'border-amber-400/35 bg-amber-400/15 text-amber-200'
                  : isDaylight
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-amber-300 bg-amber-50 text-amber-800'
              "
            >
              <Zap class="h-2.5 w-2.5 fill-current" />
              Lightning Space
            </span>
          </div>
          <p
            class="hidden text-[11px] sm:block"
            :class="isDark ? 'text-slate-300' : 'text-slate-600'"
          >
            AI 视觉与电商创意加速引擎
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2.5">
        <!-- Theme Switcher Pills (clearly visible in all 3 themes) -->
        <div
          class="hidden items-center gap-0.5 rounded-xl border p-1 md:flex"
          :class="
            isDark
              ? 'border-white/[0.14] bg-white/[0.06]'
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
            class="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              theme === t.id
                ? isDark
                  ? 'bg-indigo-500 text-white shadow-xs'
                  : isDaylight
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-amber-500 text-slate-950 shadow-xs'
                : isDark
                  ? 'text-slate-200 hover:bg-white/[0.1] hover:text-white'
                  : 'text-slate-700 hover:bg-white hover:text-slate-950'
            "
          >
            <component :is="t.icon" class="h-3 w-3" />
            <span>{{ t.label }}</span>
          </button>
        </div>

        <template v-if="props.currentUser">
          <button
            v-if="props.currentUser.role === 'admin'"
            type="button"
            @click="emit('goAdmin')"
            class="hidden items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:flex"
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
            class="flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-md transition hover:brightness-105"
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
            class="flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition"
            :class="
              isDark
                ? 'border-white/25 bg-white/10 text-white hover:border-amber-300/60 hover:bg-white/18'
                : isDaylight
                  ? 'border-emerald-300 bg-white text-emerald-900 hover:border-emerald-500 hover:bg-emerald-50'
                  : 'border-amber-300 bg-white text-slate-900 hover:border-amber-500 hover:bg-amber-50'
            "
          >
            <LogIn class="h-3.5 w-3.5" />
            <span>登录</span>
          </button>
          <button
            type="button"
            @click="emit('goCreate')"
            class="flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-md transition hover:brightness-105"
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

    <!-- Main Hero Section -->
    <main class="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-6 py-12 lg:px-12 lg:py-16">
      <div class="max-w-3xl space-y-6">
        <!-- Theme-Matched Status Pill -->
        <div
          class="inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md"
          :class="
            isDark
              ? 'border-amber-400/35 bg-amber-400/12 text-amber-200'
              : isDaylight
                ? 'border-emerald-300/90 bg-emerald-50/90 text-emerald-800'
                : 'border-amber-300/90 bg-amber-50/95 text-amber-900'
          "
        >
          <Zap
            class="h-3.5 w-3.5 fill-current"
            :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-600' : 'text-amber-600'"
          />
          <span>新一代极速 AI 视觉与电商出图平台</span>
        </div>

        <!-- Flagship Brand Slogan -->
        <h1
          class="text-4xl font-extrabold leading-[1.18] tracking-tight sm:text-5xl lg:text-6xl"
          :class="isDark ? 'text-white' : 'text-slate-900'"
        >
          <span
            class="bg-clip-text text-transparent"
            :class="
              isDark
                ? 'bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-500'
                : isDaylight
                  ? 'bg-gradient-to-r from-emerald-600 via-green-600 to-teal-600'
                  : 'bg-gradient-to-r from-amber-600 via-yellow-600 to-orange-600'
            "
          >
            闪电空间
          </span>
          <span>，</span>
          <br class="hidden sm:block" />
          <span>让创作可以像</span>
          <span
            class="bg-clip-text text-transparent"
            :class="
              isDark
                ? 'bg-gradient-to-r from-yellow-300 via-amber-400 to-cyan-300'
                : isDaylight
                  ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600'
                  : 'bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600'
            "
          >
            闪电般丝滑
          </span>
        </h1>

        <p
          class="max-w-2xl text-sm leading-relaxed sm:text-base"
          :class="isDark ? 'text-slate-200' : 'text-slate-700'"
        >
          集成多款顶尖生图引擎与专业工作流，从灵感文生图、多图垫图、亚马逊高转化电商主图到同款产品材质精准迁移，一气呵成、毫秒响应。
        </p>

        <!-- Primary & Secondary Hero CTA Buttons -->
        <div class="flex flex-wrap items-center gap-3.5 pt-2">
          <button
            type="button"
            @click="emit('goCreate')"
            class="group flex items-center gap-2.5 rounded-2xl px-7 py-3.5 text-sm font-extrabold shadow-xl transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 sm:text-base"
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
            class="flex items-center gap-2 rounded-2xl border px-7 py-3.5 text-sm font-bold backdrop-blur-md transition-all hover:-translate-y-0.5 sm:text-base"
            :class="
              isDark
                ? 'border-white/25 bg-white/10 text-white hover:border-amber-300/60 hover:bg-white/18'
                : isDaylight
                  ? 'border-emerald-300 bg-white/90 text-slate-900 shadow-sm hover:border-emerald-500 hover:bg-emerald-50'
                  : 'border-amber-300 bg-white/90 text-slate-900 shadow-sm hover:border-amber-500 hover:bg-amber-50'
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
            class="rounded-2xl px-4 py-3.5 text-sm font-semibold underline-offset-4 transition hover:underline"
            :class="
              isDark
                ? 'text-amber-200 hover:text-white'
                : isDaylight
                  ? 'text-emerald-700 hover:text-emerald-900'
                  : 'text-amber-800 hover:text-amber-950'
            "
          >
            免费注册 →
          </button>
        </div>
      </div>

      <!-- Feature Highlights Strip -->
      <div class="mt-14 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
        <div
          v-for="f in featureCards"
          :key="f.title"
          class="group rounded-2xl border p-4 backdrop-blur-xl transition-all hover:-translate-y-0.5"
          :class="
            isDark
              ? 'border-white/[0.12] bg-[#0b1020]/70 hover:border-amber-300/45 hover:bg-[#0f162c]/85'
              : isDaylight
                ? 'border-emerald-200/80 bg-white/85 shadow-sm shadow-emerald-900/5 hover:border-emerald-400 hover:bg-white'
                : 'border-amber-200/85 bg-white/88 shadow-sm shadow-amber-900/5 hover:border-amber-400 hover:bg-white'
          "
        >
          <div
            class="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ring-1"
            :class="f.accent"
          >
            <component :is="f.icon" class="h-5 w-5" />
          </div>
          <h3 class="text-sm font-bold" :class="isDark ? 'text-white' : 'text-slate-900'">
            {{ f.title }}
          </h3>
          <p class="mt-1.5 text-xs leading-relaxed" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
            {{ f.desc }}
          </p>
        </div>
      </div>

      <!-- Models Showcase & Transparent Credit Pricing Rates Section -->
      <section class="mt-16 space-y-6 lg:mt-20">
        <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <div
              class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold"
              :class="
                isDark
                  ? 'border-amber-400/35 bg-amber-400/12 text-amber-200'
                  : isDaylight
                    ? 'border-emerald-300 bg-emerald-50/90 text-emerald-800'
                    : 'border-amber-300 bg-amber-50/95 text-amber-900'
              "
            >
              <Cpu class="h-3.5 w-3.5" />
              <span>模型矩阵与透明积分费率</span>
            </div>
            <h2
              class="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl"
              :class="isDark ? 'text-white' : 'text-slate-900'"
            >
              全系顶尖生图模型 · 按需透明计费
            </h2>
            <p class="mt-1.5 text-xs sm:text-sm" :class="isDark ? 'text-slate-300' : 'text-slate-600'">
              严格同步中转站计费体系（1 元 = 100 积分），生成失败自动全额退还积分至账户余额。
            </p>
          </div>

          <div
            class="inline-flex shrink-0 items-center gap-2 self-start rounded-2xl border px-4 py-2 text-xs font-semibold backdrop-blur-md sm:self-auto"
            :class="
              isDark
                ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
                : isDaylight
                  ? 'border-emerald-200 bg-white/90 text-emerald-800 shadow-xs'
                  : 'border-amber-300/90 bg-white/90 text-amber-900 shadow-xs'
            "
          >
            <Coins class="h-4 w-4 shrink-0" :class="isDaylight ? 'text-emerald-600' : 'text-amber-500'" />
            <span>换算比例：1 元 = 100 积分</span>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="m in showcaseModels"
            :key="m.id"
            class="group flex flex-col justify-between rounded-2xl border p-4.5 backdrop-blur-xl transition-all hover:-translate-y-0.5"
            :class="
              isDark
                ? 'border-white/[0.12] bg-[#0b1020]/78 hover:border-amber-300/45 hover:bg-[#10172d]/90'
                : isDaylight
                  ? 'border-emerald-200/85 bg-white/90 shadow-sm shadow-emerald-900/5 hover:border-emerald-400 hover:bg-white'
                  : 'border-amber-200/90 bg-white/92 shadow-sm shadow-amber-900/5 hover:border-amber-400 hover:bg-white'
            "
          >
            <div>
              <!-- Model Header: Brand Emblem + Name + Starting Price -->
              <div class="flex items-start justify-between gap-2.5">
                <div class="flex min-w-0 items-center gap-2.5">
                  <span
                    class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-xs"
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
                                  : 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white'
                    "
                  >
                    <svg
                      v-if="m.brand === 'openai' || m.brand === 'openai-flare' || m.brand === 'openai-sunburst'"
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
                    <h3 class="truncate text-sm font-extrabold" :class="isDark ? 'text-white' : 'text-slate-900'">
                      {{ m.name }}
                    </h3>
                    <div class="text-[11px]" :class="isDark ? 'text-slate-400' : 'text-slate-500'">
                      支持最多 {{ m.maxRefs }} 张参考图
                    </div>
                  </div>
                </div>

                <!-- Summary Credit Badge -->
                <span
                  class="shrink-0 rounded-xl px-2.5 py-1 font-mono text-xs font-extrabold"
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
                      : `${Math.min(...m.tiers.map((t) => t.credits))}-${Math.max(...m.tiers.map((t) => t.credits))} 积分`
                  }}
                </span>
              </div>

              <!-- Model Description -->
              <p
                class="mt-3 line-clamp-2 text-xs leading-relaxed"
                :class="isDark ? 'text-slate-300' : 'text-slate-600'"
              >
                {{ m.desc }}
              </p>
            </div>

            <!-- Per-Resolution Credit Pills -->
            <div
              class="mt-4 flex flex-wrap items-center gap-1.5 border-t pt-3"
              :class="
                isDark
                  ? 'border-white/[0.08]'
                  : isDaylight
                    ? 'border-emerald-100'
                    : 'border-amber-100'
              "
            >
              <span
                v-for="tier in m.tiers"
                :key="tier.label"
                class="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold"
                :class="
                  isDark
                    ? 'border-white/[0.12] bg-white/[0.05] text-slate-200'
                    : isDaylight
                      ? 'border-emerald-200/80 bg-emerald-50/60 text-emerald-900'
                      : 'border-amber-200/85 bg-amber-50/70 text-amber-950'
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

    <!-- Minimal Theme-Matched Footer -->
    <footer
      class="relative z-10 border-t px-6 py-4 text-center text-xs backdrop-blur-md transition-colors"
      :class="
        isDark
          ? 'border-white/[0.08] bg-[#060913]/65 text-slate-300'
          : isDaylight
            ? 'border-emerald-100 bg-white/80 text-slate-600'
            : 'border-amber-200/60 bg-[#fffdf7]/85 text-slate-700'
      "
    >
      ⚡ {{ props.siteName || '闪电空间' }} · 闪电空间，让创作可以像闪电般丝滑
    </footer>
  </div>
</template>
