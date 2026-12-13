<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import {
  Check,
  ChevronDown,
  Coins,
  Film,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  LogOut,
  Moon,
  Paintbrush,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Sun,
  User as UserIcon,
  X,
  Zap
} from 'lucide-vue-next';
import { useTheme, type StudioTheme } from '../composables/useTheme';
import { getPresetAvatar, isUploadedAvatar } from '../utils/avatar';
import type { AuthUser } from '../types';

export type GalleryFilter = 'all' | 'image' | 'video' | 'favorite';
export type ActivePage = 'home' | 'studio' | 'ecom' | 'material' | 'suite' | 'admin' | 'profile';

const props = defineProps<{
  siteName: string;
  currentUser: AuthUser;
  activePage: ActivePage;
  activeFilter: GalleryFilter;
  searchQuery: string;
  runningCount: number;
  totalCount: number;
  hasRealProviderConfigured: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:activePage', val: ActivePage): void;
  (e: 'update:activeFilter', val: GalleryFilter): void;
  (e: 'update:searchQuery', val: string): void;
  (e: 'openSettings'): void;
  (e: 'openProfile'): void;
  (e: 'logout'): void;
}>();

const { theme, setTheme } = useTheme();
const themeMenuOpen = ref(false);
const userMenuOpen = ref(false);
const themeDropdownRef = ref<HTMLElement | null>(null);
const userDropdownRef = ref<HTMLElement | null>(null);

const isAdmin = computed(() => props.currentUser.role === 'admin');
const presetAvatar = computed(() => getPresetAvatar(props.currentUser.avatar_url));
const uploadedAvatar = computed(() => isUploadedAvatar(props.currentUser.avatar_url));

const themeOptions: {
  id: StudioTheme;
  label: string;
  desc: string;
  icon: any;
  swatchStyle: string;
}[] = [
  {
    id: 'lightning',
    label: '电力',
    desc: '深黄纯白 · 默认',
    icon: Zap,
    swatchStyle: 'background: linear-gradient(135deg, #c48400 50%, #ffffff 50%);'
  },
  {
    id: 'moonshadow',
    label: '月影',
    desc: '深邃暗夜',
    icon: Moon,
    swatchStyle: 'background: linear-gradient(135deg, #0f172a 50%, #6366f1 50%);'
  },
  {
    id: 'daylight',
    label: '日光',
    desc: '纯白森绿渐变',
    icon: Sun,
    swatchStyle: 'background: linear-gradient(135deg, #10b981 50%, #ffffff 50%);'
  }
];

const currentThemeOption = computed(
  () => themeOptions.find((t) => t.id === theme.value) || themeOptions[0]
);

function chooseTheme(id: StudioTheme) {
  setTheme(id);
  themeMenuOpen.value = false;
}

function handleDocumentClick(e: MouseEvent) {
  const target = e.target as Node;
  if (themeMenuOpen.value && themeDropdownRef.value && !themeDropdownRef.value.contains(target)) {
    themeMenuOpen.value = false;
  }
  if (userMenuOpen.value && userDropdownRef.value && !userDropdownRef.value.contains(target)) {
    userMenuOpen.value = false;
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    themeMenuOpen.value = false;
    userMenuOpen.value = false;
  }
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick);
  document.removeEventListener('keydown', handleKeydown);
});

const tabs: { id: GalleryFilter; label: string; icon: any }[] = [
  { id: 'image', label: '图片', icon: ImageIcon },
  { id: 'all', label: '全部作品', icon: LayoutGrid },
  { id: 'video', label: '视频', icon: Film },
  { id: 'favorite', label: '收藏', icon: Heart }
];

function selectHomePage() {
  emit('update:activePage', 'home');
}

function selectGalleryTab(id: GalleryFilter) {
  emit('update:activePage', 'studio');
  emit('update:activeFilter', id);
}

function selectEcomPage() {
  emit('update:activePage', 'ecom');
}

function selectMaterialPage() {
  emit('update:activePage', 'material');
}

function selectSuitePage() {
  emit('update:activePage', 'suite');
}

function selectAdminPage() {
  if (!isAdmin.value) return;
  emit('update:activePage', 'admin');
  userMenuOpen.value = false;
}

function selectProfilePage() {
  emit('update:activePage', 'profile');
  userMenuOpen.value = false;
}
</script>

<template>
  <header
    class="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-xl transition-colors duration-200 dark:border-white/[0.07] dark:bg-[#0b0e15]/90 md:grid md:grid-cols-[1fr_auto_1fr] md:gap-4 lg:px-6"
  >
    <!-- Left: Brand Logo & Name (click returns to Home) -->
    <button
      type="button"
      @click="selectHomePage"
      title="点击返回首页"
      class="group flex min-w-0 cursor-pointer items-center gap-3 rounded-xl px-1 py-0.5 text-left transition hover:opacity-90 md:justify-self-start"
    >
      <div
        class="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200/90 transition-transform group-hover:scale-105 dark:bg-white dark:ring-white/20"
      >
        <img src="/logo.png" alt="Logo" class="h-full w-full object-contain" />
      </div>
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <h1 class="truncate text-base font-bold tracking-tight text-slate-900 transition-colors group-hover:text-indigo-600 dark:text-white dark:group-hover:text-amber-300">
            {{ props.siteName || '闪电空间' }}
          </h1>
          <span
            class="hidden rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-300 lg:inline-block"
          >
            Lightning Space
          </span>
        </div>
        <p class="hidden truncate text-[11px] text-slate-500 dark:text-slate-400 xl:block">多中转站 AI 视觉与视频创作台</p>
      </div>
    </button>

    <!-- Center: Primary Navigation (always locked in exact center via 3-column grid; Home removed — click logo/name on left) -->
    <nav
      class="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200/90 bg-slate-100/75 p-1 dark:border-white/[0.07] dark:bg-white/[0.03] md:justify-self-center"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        @click="selectGalleryTab(tab.id)"
        class="hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all md:flex"
        :class="
          props.activePage === 'studio' && props.activeFilter === tab.id
            ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-300/90 dark:bg-indigo-500/35 dark:text-white dark:ring-indigo-300/60'
            : 'text-slate-700 hover:bg-white/80 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/[0.08] dark:hover:text-white'
        "
      >
        <component :is="tab.icon" class="h-3.5 w-3.5" />
        <span>{{ tab.label }}</span>
      </button>

      <!-- Mobile quick back to studio button -->
      <button
        type="button"
        @click="selectGalleryTab('image')"
        class="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all md:hidden"
        :class="
          props.activePage === 'studio'
            ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200/90 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-400/30'
            : 'text-slate-600 dark:text-slate-400'
        "
      >
        <LayoutGrid class="h-3.5 w-3.5" />
        <span>工作台</span>
      </button>

      <div class="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/[0.1]" />

      <!-- Dedicated E-Commerce Generation Tab -->
      <button
        type="button"
        @click="selectEcomPage"
        class="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all"
        :class="
          props.activePage === 'ecom'
            ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm shadow-indigo-500/25'
            : 'text-indigo-600 hover:bg-white/80 dark:text-indigo-300 dark:hover:bg-indigo-500/15'
        "
      >
        <ShoppingBag class="h-3.5 w-3.5" />
        <span>电商生图</span>
      </button>

      <!-- Dedicated Material Replace Tab -->
      <button
        type="button"
        @click="selectMaterialPage"
        class="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all"
        :class="
          props.activePage === 'material'
            ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm shadow-indigo-500/25'
            : 'text-indigo-600 hover:bg-white/80 dark:text-indigo-300 dark:hover:bg-indigo-500/15'
        "
      >
        <Paintbrush class="h-3.5 w-3.5" />
        <span>材质替换</span>
      </button>

      <!-- Dedicated 1-to-8 Main Image Suite Tab -->
      <button
        type="button"
        @click="selectSuitePage"
        title="一张图生成一套主图 · 一张图片生成所有主附图"
        class="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all"
        :class="
          props.activePage === 'suite'
            ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm shadow-indigo-500/25'
            : 'text-indigo-600 hover:bg-white/80 dark:text-indigo-300 dark:hover:bg-indigo-500/15'
        "
      >
        <Layers class="h-3.5 w-3.5" />
        <span>一套主图</span>
      </button>
    </nav>

    <!-- Right: Tools -->
    <div class="flex items-center gap-2 md:justify-self-end">
      <!-- Search (shown in studio view on ultra-wide screens) -->
      <div v-if="props.activePage === 'studio'" class="relative hidden 2xl:block">
        <Search class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
        <input
          :value="props.searchQuery"
          @input="emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
          type="text"
          placeholder="搜索提示词或模型..."
          class="w-36 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder-slate-400 outline-none transition focus:w-44 focus:border-indigo-400 focus:bg-white dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-200 dark:placeholder-slate-500 dark:focus:border-indigo-500/50 dark:focus:bg-[#171d2d]"
        />
        <button
          v-if="props.searchQuery"
          type="button"
          @click="emit('update:searchQuery', '')"
          class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
        >
          <X class="h-3.5 w-3.5" />
        </button>
      </div>

      <!-- Active task indicator -->
      <div
        v-if="props.runningCount > 0"
        class="flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-200 bg-cyan-50 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-300"
      >
        <Loader2 class="h-3.5 w-3.5 animate-spin" />
        <span>{{ props.runningCount }} 生成中</span>
      </div>

      <!-- Dedicated Personal Center + Live Credits Balance Button -->
      <button
        type="button"
        @click="selectProfilePage"
        title="进入个人中心 · 查看积分余额、使用统计与账号设置"
        class="flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all"
        :class="
          props.activePage === 'profile'
            ? 'border-indigo-500 bg-indigo-500 text-white shadow-sm'
            : 'border-amber-200/90 bg-amber-50/90 text-amber-900 hover:border-amber-400 hover:bg-amber-100/80 dark:border-amber-400/30 dark:bg-amber-500/12 dark:text-amber-200 dark:hover:bg-amber-500/20'
        "
      >
        <Coins class="h-3.5 w-3.5 shrink-0" :class="props.activePage === 'profile' ? 'text-white' : 'text-amber-600 dark:text-amber-300'" />
        <span class="font-mono font-bold">{{ (props.currentUser.credits ?? 0).toLocaleString() }}</span>
        <span class="hidden opacity-60 sm:inline">·</span>
        <span class="hidden sm:inline">个人中心</span>
      </button>

      <!-- Admin Console Entry (Admin ONLY) -->
      <button
        v-if="isAdmin"
        type="button"
        @click="selectAdminPage"
        class="flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all"
        :class="
          props.activePage === 'admin'
            ? 'border-amber-400 bg-amber-500 text-white shadow-sm'
            : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100/80 dark:border-amber-400/35 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20'
        "
      >
        <Shield class="h-3.5 w-3.5" />
        <span class="hidden sm:inline">管理后台</span>
      </button>

      <!-- Theme Dropdown Selector -->
      <div ref="themeDropdownRef" class="relative shrink-0">
        <button
          type="button"
          @click="themeMenuOpen = !themeMenuOpen; userMenuOpen = false"
          aria-haspopup="listbox"
          :aria-expanded="themeMenuOpen"
          class="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50/60 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200 dark:shadow-none dark:hover:border-indigo-400/40 dark:hover:bg-white/[0.08]"
        >
          <component
            :is="currentThemeOption.icon"
            class="h-3.5 w-3.5"
            :class="
              theme === 'lightning'
                ? 'fill-amber-600 text-amber-700'
                : theme === 'daylight'
                  ? 'text-emerald-600'
                  : 'text-indigo-300'
            "
          />
          <span class="hidden lg:inline">{{ currentThemeOption.label }}</span>
          <ChevronDown
            class="h-3.5 w-3.5 text-slate-400 transition-transform duration-150"
            :class="{ 'rotate-180': themeMenuOpen }"
          />
        </button>

        <div
          v-if="themeMenuOpen"
          role="listbox"
          class="absolute right-0 mt-2 w-52 origin-top-right overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-black/5 dark:border-white/[0.1] dark:bg-[#131824] dark:shadow-black/50 dark:ring-white/[0.04]"
        >
          <div class="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            主题风格
          </div>
          <button
            v-for="opt in themeOptions"
            :key="opt.id"
            type="button"
            role="option"
            :aria-selected="theme === opt.id"
            @click="chooseTheme(opt.id)"
            class="flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition"
            :class="
              theme === opt.id
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/[0.05]'
            "
          >
            <div class="flex items-center gap-2.5">
              <span
                class="h-4.5 w-4.5 shrink-0 rounded-full border border-slate-300/80 shadow-xs dark:border-white/20"
                :style="opt.swatchStyle"
              />
              <div>
                <div class="flex items-center gap-1 text-xs font-semibold">
                  <component :is="opt.icon" class="h-3 w-3" />
                  <span>{{ opt.label }}</span>
                </div>
                <div class="text-[10px] text-slate-500 dark:text-slate-400">{{ opt.desc }}</div>
              </div>
            </div>
            <Check v-if="theme === opt.id" class="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-300" />
          </button>
        </div>
      </div>

      <!-- User Account Menu Dropdown -->
      <div ref="userDropdownRef" class="relative shrink-0">
        <button
          type="button"
          @click="userMenuOpen = !userMenuOpen; themeMenuOpen = false"
          class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-indigo-300 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200 dark:shadow-none dark:hover:border-indigo-400/40"
        >
          <span
            class="flex h-6 w-6 items-center justify-center overflow-hidden rounded-lg text-[11px] font-bold text-white"
            :class="
              presetAvatar
                ? `bg-gradient-to-br ${presetAvatar.gradient}`
                : uploadedAvatar
                  ? 'bg-slate-200 dark:bg-slate-700'
                  : isAdmin
                    ? 'bg-amber-600'
                    : 'bg-indigo-500'
            "
          >
            <img v-if="uploadedAvatar" :src="props.currentUser.avatar_url" alt="头像" class="h-full w-full object-cover" />
            <span v-else-if="presetAvatar" class="text-xs leading-none">{{ presetAvatar.emoji }}</span>
            <span v-else>{{ (props.currentUser.display_name || props.currentUser.username).slice(0, 1).toUpperCase() }}</span>
          </span>
          <span class="hidden max-w-[84px] truncate sm:inline">
            {{ props.currentUser.display_name || props.currentUser.username }}
          </span>
          <ChevronDown
            class="h-3.5 w-3.5 text-slate-400 transition-transform duration-150"
            :class="{ 'rotate-180': userMenuOpen }"
          />
        </button>

        <div
          v-if="userMenuOpen"
          class="absolute right-0 mt-2 w-56 origin-top-right overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-black/5 dark:border-white/[0.1] dark:bg-[#131824] dark:shadow-black/50"
        >
          <div class="border-b border-slate-100 px-3 py-2 dark:border-white/[0.07]">
            <div class="flex items-center justify-between gap-2">
              <span class="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {{ props.currentUser.display_name || props.currentUser.username }}
              </span>
              <span
                class="rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
                :class="
                  isAdmin
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                "
              >
                {{ isAdmin ? '管理员' : '普通用户' }}
              </span>
            </div>
            <p class="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
              {{ props.currentUser.email }}
            </p>
          </div>

          <div class="py-1">
            <button
              type="button"
              @click="selectProfilePage"
              class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-700 transition hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-white/[0.06]"
            >
              <UserIcon class="h-3.5 w-3.5 text-slate-400" />
              <span>个人中心与积分账单</span>
            </button>

            <button
              v-if="isAdmin"
              type="button"
              @click="selectAdminPage"
              class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-amber-700 transition hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/15"
            >
              <Shield class="h-3.5 w-3.5" />
              <span>管理员后台</span>
            </button>

            <button
              v-if="isAdmin"
              type="button"
              @click="userMenuOpen = false; emit('openSettings')"
              class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-700 transition hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-white/[0.06]"
            >
              <Settings class="h-3.5 w-3.5 text-slate-400" />
              <span>中转站与模型配置</span>
            </button>
          </div>

          <div class="border-t border-slate-100 pt-1 dark:border-white/[0.07]">
            <button
              type="button"
              @click="userMenuOpen = false; emit('logout')"
              class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
            >
              <LogOut class="h-3.5 w-3.5" />
              <span>退出登录</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </header>
</template>
