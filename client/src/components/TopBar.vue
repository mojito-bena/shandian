<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import {
  Check,
  ChevronDown,
  Clapperboard,
  Coins,
  Compass,
  Film,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Loader2,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Paintbrush,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Sun,
  User as UserIcon,
  X,
  Zap
} from 'lucide-vue-next';
import { useTheme, type StudioTheme } from '../composables/useTheme';
import { getPresetAvatar, isUploadedAvatar } from '../utils/avatar';
import type { AuthUser } from '../types';

export type GalleryFilter = 'all' | 'image' | 'video' | 'video_works' | 'favorite';
export type ActivePage = 'home' | 'studio' | 'ecom' | 'material' | 'suite' | 'aplus' | 'library' | 'announcements' | 'admin' | 'profile';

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
const mobileDrawerOpen = ref(false);
const sidebarCollapsed = ref(localStorage.getItem('studio_dock_collapsed') === '1');

const themeDropdownRef = ref<HTMLElement | null>(null);
const userDropdownRef = ref<HTMLElement | null>(null);

const isAdmin = computed(() => props.currentUser.role === 'admin');
const presetAvatar = computed(() => getPresetAvatar(props.currentUser.avatar_url));
const uploadedAvatar = computed(() => isUploadedAvatar(props.currentUser.avatar_url));

function toggleSidebarCollapse() {
  sidebarCollapsed.value = !sidebarCollapsed.value;
  try {
    localStorage.setItem('studio_dock_collapsed', sidebarCollapsed.value ? '1' : '0');
  } catch {
    // ignore
  }
}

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
    desc: '深金暖白 · 默认',
    icon: Zap,
    swatchStyle: 'background: linear-gradient(135deg, #c48400 50%, #ffffff 50%);'
  },
  {
    id: 'moonshadow',
    label: '月影',
    desc: '深空曜石暗夜',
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

interface DockNavItem {
  key: string;
  label: string;
  badge?: string;
  icon: any;
  isActive: () => boolean;
  onClick: () => void;
}

const creationNavItems = computed<DockNavItem[]>(() => [
  {
    key: 'image',
    label: '图片',
    badge: '生图',
    icon: ImageIcon,
    isActive: () => props.activePage === 'studio' && props.activeFilter === 'image',
    onClick: () => selectGalleryTab('image')
  },
  {
    key: 'video',
    label: '视频',
    badge: '动态',
    icon: Film,
    isActive: () => props.activePage === 'studio' && props.activeFilter === 'video',
    onClick: () => selectGalleryTab('video')
  }
]);

const ecomSuiteNavItems = computed<DockNavItem[]>(() => [
  {
    key: 'ecom',
    label: '电商生图',
    badge: '竞品仿创',
    icon: ShoppingBag,
    isActive: () => props.activePage === 'ecom',
    onClick: () => selectPage('ecom')
  },
  {
    key: 'material',
    label: '材质替换',
    badge: '精准迁移',
    icon: Paintbrush,
    isActive: () => props.activePage === 'material',
    onClick: () => selectPage('material')
  },
  {
    key: 'suite',
    label: '一套主图',
    badge: '1:1×8',
    icon: Layers,
    isActive: () => props.activePage === 'suite',
    onClick: () => selectPage('suite')
  },
  {
    key: 'aplus',
    label: '一套A+',
    badge: '21:9',
    icon: LayoutTemplate,
    isActive: () => props.activePage === 'aplus',
    onClick: () => selectPage('aplus')
  },
  {
    key: 'library',
    label: '模板库',
    badge: '主图/A+',
    icon: FolderOpen,
    isActive: () => props.activePage === 'library',
    onClick: () => selectPage('library')
  }
]);

const galleryNavItems = computed<DockNavItem[]>(() => [
  {
    key: 'all',
    label: '图片作品',
    icon: LayoutGrid,
    isActive: () => props.activePage === 'studio' && props.activeFilter === 'all',
    onClick: () => selectGalleryTab('all')
  },
  {
    key: 'video_works',
    label: '视频作品',
    icon: Clapperboard,
    isActive: () => props.activePage === 'studio' && props.activeFilter === 'video_works',
    onClick: () => selectGalleryTab('video_works')
  },
  {
    key: 'favorite',
    label: '收藏',
    icon: Heart,
    isActive: () => props.activePage === 'studio' && props.activeFilter === 'favorite',
    onClick: () => selectGalleryTab('favorite')
  },
  {
    key: 'announcements',
    label: '网站公告',
    icon: Megaphone,
    isActive: () => props.activePage === 'announcements',
    onClick: () => selectPage('announcements')
  }
]);

const currentWorkspaceMeta = computed(() => {
  if (props.activePage === 'announcements') {
    return { group: '站点信息', title: '网站公告', subtitle: '使用提醒、站点公告和最新动态', icon: Megaphone };
  }
  if (props.activePage === 'ecom') {
    return { group: '电商视觉套件', title: '电商生图工坊', subtitle: '1 张主图 + 最多 8 张竞品参考独立定制', icon: ShoppingBag };
  }
  if (props.activePage === 'material') {
    return { group: '电商视觉套件', title: '同款材质精准迁移', subtitle: '锁定产品几何结构 · 仅迁移表面纹理与色彩', icon: Paintbrush };
  }
  if (props.activePage === 'suite') {
    return { group: '电商视觉套件', title: '一张图生成一套主图', subtitle: '默认 1:1 比例 · 产品图 + 产品画像一键出 8 图', icon: Layers };
  }
  if (props.activePage === 'aplus') {
    return { group: '电商视觉套件', title: '一套 A+ 品牌详情横幅', subtitle: '固定 21:9 超宽幅 · 产品图 + 产品画像一键生成', icon: LayoutTemplate };
  }
  if (props.activePage === 'library') {
    return { group: '电商视觉套件', title: '模板库 · 主图模板与 A+ 模板', subtitle: '主图与 A+ 独立管理 · 点击应用直达生图', icon: FolderOpen };
  }
  if (props.activePage === 'profile') {
    return { group: '账户中心', title: '个人中心与积分账单', subtitle: '查看每日积分消耗趋势、模型偏好与安全设置', icon: UserIcon };
  }
  if (props.activePage === 'admin') {
    return { group: '系统管理', title: '管理员控制台', subtitle: '用户权限、模型矩阵、安全审计与全站配置', icon: Shield };
  }
  // studio filters
  switch (props.activeFilter) {
    case 'video':
      return { group: 'AI 创作工坊', title: '视频创作工作台', subtitle: '文生视频 · 图生视频多引擎动态渲染', icon: Film };
    case 'all':
      return { group: '作品资产库', title: '图片作品画廊', subtitle: '全站生成记录 · 支持按功能来源与自定义分类筛选', icon: LayoutGrid };
    case 'video_works':
      return { group: '作品资产库', title: '视频作品展厅', subtitle: '悬停预览动态画面 · 支持自定义分类归档', icon: Clapperboard };
    case 'favorite':
      return { group: '作品资产库', title: '我的精选收藏', subtitle: '沉淀高转化视觉灵感与常用成片', icon: Heart };
    default:
      return { group: 'AI 创作工坊', title: '图片创作工作台', subtitle: '旗舰多模型文生图 / 多图参考垫图与画笔局部精修', icon: ImageIcon };
  }
});

function selectHomePage() {
  emit('update:activePage', 'home');
  mobileDrawerOpen.value = false;
}

function selectGalleryTab(id: GalleryFilter) {
  emit('update:activePage', 'studio');
  emit('update:activeFilter', id);
  mobileDrawerOpen.value = false;
}

function selectPage(page: ActivePage) {
  emit('update:activePage', page);
  mobileDrawerOpen.value = false;
}

function selectAdminPage() {
  if (!isAdmin.value) return;
  emit('update:activePage', 'admin');
  userMenuOpen.value = false;
  mobileDrawerOpen.value = false;
}

function selectProfilePage() {
  emit('update:activePage', 'profile');
  userMenuOpen.value = false;
  mobileDrawerOpen.value = false;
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
    mobileDrawerOpen.value = false;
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
</script>

<template>
  <div class="studio-os-backdrop flex min-h-screen w-full flex-col lg:h-screen lg:flex-row lg:gap-2.5 lg:overflow-hidden lg:p-2.5">
    <!-- ================================================================== -->
    <!-- LEFT FLOATING STUDIO DOCK (Desktop Expandable / Collapsible Rail)  -->
    <!-- ================================================================== -->
    <aside
      class="hidden shrink-0 flex-col justify-between rounded-[24px] border border-slate-200/85 bg-white/88 p-2.5 shadow-sm backdrop-blur-2xl transition-all duration-200 dark:border-white/[0.08] dark:bg-[#0d111c]/90 lg:flex"
      :class="sidebarCollapsed ? 'w-[74px]' : 'w-[226px]'"
    >
      <!-- Top Brand + Collapse Button -->
      <div class="flex flex-col gap-3 overflow-y-auto pr-0.5">
        <div
          class="flex items-center justify-between gap-1.5 px-1 pt-0.5"
          :class="sidebarCollapsed ? 'flex-col' : 'flex-row'"
        >
          <button
            type="button"
            @click="selectHomePage"
            title="点击返回闪电空间首页"
            class="group flex min-w-0 items-center gap-2.5 rounded-2xl p-1 text-left transition hover:bg-slate-100/80 dark:hover:bg-white/[0.05]"
          >
            <div
              class="relative flex h-9.5 w-9.5 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200/90 transition-transform group-hover:scale-105 dark:ring-white/20"
            >
              <img src="/logo.png" alt="Logo" class="h-full w-full object-contain" />
            </div>
            <div v-if="!sidebarCollapsed" class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="truncate text-sm font-extrabold tracking-tight text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-amber-300">
                  {{ props.siteName || '闪电空间' }}
                </span>
                <Sparkles class="h-3 w-3 shrink-0 text-amber-500" />
              </div>
              <p class="truncate text-[10px] font-medium text-slate-400 dark:text-slate-500">
                点击返回首页
              </p>
            </div>
          </button>

          <button
            type="button"
            @click="toggleSidebarCollapse"
            :title="sidebarCollapsed ? '展开导航栏' : '收起为图标侧栏'"
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <PanelLeftOpen v-if="sidebarCollapsed" class="h-4 w-4" />
            <PanelLeftClose v-else class="h-4 w-4" />
          </button>
        </div>

        <!-- Nav Section 1: AI 创作工坊 -->
        <div class="space-y-1">
          <div
            v-if="!sidebarCollapsed"
            class="px-2.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500"
          >
            AI 创作工坊
          </div>
          <button
            v-for="item in creationNavItems"
            :key="item.key"
            type="button"
            @click="item.onClick()"
            :title="sidebarCollapsed ? item.label : undefined"
            class="group relative flex w-full items-center rounded-2xl transition-all"
            :class="[
              sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2',
              item.isActive()
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/20'
                : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
            ]"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <component
                :is="item.icon"
                class="h-4 w-4 shrink-0 transition-transform group-hover:scale-105"
                :class="item.isActive() ? 'text-white' : 'text-slate-500 group-hover:text-indigo-600 dark:text-slate-400 dark:group-hover:text-indigo-300'"
              />
              <span v-if="!sidebarCollapsed" class="truncate text-xs font-bold">{{ item.label }}</span>
            </div>
            <span
              v-if="!sidebarCollapsed && item.badge"
              class="rounded-full px-1.5 py-0.5 text-[9px] font-bold"
              :class="
                item.isActive()
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400'
              "
            >
              {{ item.badge }}
            </span>
          </button>
        </div>

        <!-- Nav Section 2: 电商视觉套件 -->
        <div class="space-y-1 border-t border-slate-200/70 pt-2.5 dark:border-white/[0.06]">
          <div
            v-if="!sidebarCollapsed"
            class="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500"
          >
            电商视觉套件
          </div>
          <button
            v-for="item in ecomSuiteNavItems"
            :key="item.key"
            type="button"
            @click="item.onClick()"
            :title="sidebarCollapsed ? item.label : undefined"
            class="group relative flex w-full items-center rounded-2xl transition-all"
            :class="[
              sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2',
              item.isActive()
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/20'
                : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
            ]"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <component
                :is="item.icon"
                class="h-4 w-4 shrink-0 transition-transform group-hover:scale-105"
                :class="item.isActive() ? 'text-white' : 'text-slate-500 group-hover:text-indigo-600 dark:text-slate-400 dark:group-hover:text-indigo-300'"
              />
              <span v-if="!sidebarCollapsed" class="truncate text-xs font-bold">{{ item.label }}</span>
            </div>
            <span
              v-if="!sidebarCollapsed && item.badge"
              class="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold"
              :class="
                item.isActive()
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400'
              "
            >
              {{ item.badge }}
            </span>
          </button>
        </div>

        <!-- Nav Section 3: 作品资产库 -->
        <div class="space-y-1 border-t border-slate-200/70 pt-2.5 dark:border-white/[0.06]">
          <div
            v-if="!sidebarCollapsed"
            class="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500"
          >
            作品资产库
          </div>
          <button
            v-for="item in galleryNavItems"
            :key="item.key"
            type="button"
            @click="item.onClick()"
            :title="sidebarCollapsed ? item.label : undefined"
            class="group relative flex w-full items-center rounded-2xl transition-all"
            :class="[
              sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2',
              item.isActive()
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/20'
                : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
            ]"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <component
                :is="item.icon"
                class="h-4 w-4 shrink-0 transition-transform group-hover:scale-105"
                :class="item.isActive() ? 'text-white' : 'text-slate-500 group-hover:text-indigo-600 dark:text-slate-400 dark:group-hover:text-indigo-300'"
              />
              <span v-if="!sidebarCollapsed" class="truncate text-xs font-bold">{{ item.label }}</span>
            </div>
          </button>
        </div>
      </div>

      <!-- Bottom Energy Wallet & Admin Quick Dock -->
      <div class="space-y-2 border-t border-slate-200/70 pt-2.5 dark:border-white/[0.07]">
        <!-- Credits Wallet Card -->
        <button
          type="button"
          @click="selectProfilePage"
          :title="sidebarCollapsed ? `积分余额 ${(props.currentUser.credits ?? 0).toLocaleString()} · 点击进入个人中心` : undefined"
          class="group flex w-full items-center rounded-2xl border transition-all"
          :class="[
            sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5',
            props.activePage === 'profile'
              ? 'border-indigo-500 bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
              : 'border-amber-200/90 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/70 text-slate-900 hover:border-amber-400 dark:border-amber-400/25 dark:from-amber-500/15 dark:via-[#141a29] dark:to-[#141a29] dark:text-amber-100'
          ]"
        >
          <div class="flex items-center gap-2 min-w-0">
            <div
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl"
              :class="
                props.activePage === 'profile'
                  ? 'bg-white/20 text-white'
                  : 'bg-amber-400/25 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300'
              "
            >
              <Coins class="h-3.5 w-3.5" />
            </div>
            <div v-if="!sidebarCollapsed" class="min-w-0 text-left">
              <div class="text-[10px] font-medium opacity-75">账户可用积分</div>
              <div class="truncate font-mono text-xs font-extrabold">
                {{ (props.currentUser.credits ?? 0).toLocaleString() }}
              </div>
            </div>
          </div>
          <span
            v-if="!sidebarCollapsed"
            class="rounded-lg px-1.5 py-0.5 text-[10px] font-bold"
            :class="
              props.activePage === 'profile'
                ? 'bg-white/20 text-white'
                : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
            "
          >
            个人中心
          </span>
        </button>

        <!-- Admin Console Entry (Admin ONLY) -->
        <button
          v-if="isAdmin"
          type="button"
          @click="selectAdminPage"
          :title="sidebarCollapsed ? '管理员后台' : undefined"
          class="flex w-full items-center rounded-2xl border transition-all"
          :class="[
            sidebarCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2',
            props.activePage === 'admin'
              ? 'border-amber-500 bg-amber-500 text-slate-950 font-extrabold shadow-sm'
              : 'border-slate-200/90 bg-slate-50/80 text-slate-700 hover:border-amber-400 hover:text-amber-800 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-200 dark:hover:border-amber-400/50'
          ]"
        >
          <Shield class="h-4 w-4 shrink-0 text-amber-500" :class="props.activePage === 'admin' ? 'text-slate-950' : ''" />
          <span v-if="!sidebarCollapsed" class="truncate text-xs font-bold">管理员后台</span>
        </button>
      </div>
    </aside>

    <!-- ================================================================== -->
    <!-- RIGHT FLOATING WORKSPACE STAGE WINDOW                              -->
    <!-- ================================================================== -->
    <div
      class="studio-floating-window flex min-h-screen flex-1 flex-col overflow-hidden border-slate-200/85 dark:border-white/[0.08] lg:min-h-0 lg:rounded-[24px] lg:border"
    >
      <!-- Top Slim Contextual Command HUD -->
      <header
        class="sticky top-0 z-30 flex h-13.5 shrink-0 items-center justify-between gap-3 border-b border-slate-200/75 bg-white/85 px-3.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0d111c]/88 lg:px-5"
      >
        <!-- Left: Mobile Menu Button + Breadcrumb Context -->
        <div class="flex min-w-0 items-center gap-2.5">
          <!-- Mobile Drawer Trigger -->
          <button
            type="button"
            @click="mobileDrawerOpen = true"
            class="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200 lg:hidden"
          >
            <Menu class="h-4 w-4" />
          </button>

          <!-- Mobile Logo quick home -->
          <button
            type="button"
            @click="selectHomePage"
            class="flex items-center gap-2 lg:hidden"
          >
            <img src="/logo.png" alt="Logo" class="h-7 w-7 rounded-lg bg-white object-contain p-0.5 ring-1 ring-slate-200" />
            <span class="text-sm font-extrabold text-slate-900 dark:text-white">{{ props.siteName || '闪电空间' }}</span>
          </button>

          <!-- Desktop Contextual Module Breadcrumb -->
          <div class="hidden min-w-0 items-center gap-2.5 lg:flex">
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
              <component :is="currentWorkspaceMeta.icon" class="h-4 w-4" />
            </div>
            <div class="flex min-w-0 items-center gap-2">
              <span class="text-xs font-medium text-slate-400 dark:text-slate-500">
                {{ currentWorkspaceMeta.group }}
              </span>
              <span class="text-slate-300 dark:text-slate-600">/</span>
              <h2 class="truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                {{ currentWorkspaceMeta.title }}
              </h2>
              <span class="hidden truncate rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-400 xl:inline-block">
                {{ currentWorkspaceMeta.subtitle }}
              </span>
            </div>
          </div>
        </div>

        <!-- Right: Global Search + Running Indicator + Theme Dropdown + User Capsule -->
        <div class="flex items-center gap-2">
          <!-- Studio Search Input -->
          <div v-if="props.activePage === 'studio'" class="relative hidden md:block">
            <Search class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              :value="props.searchQuery"
              @input="emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
              type="text"
              placeholder="搜索作品提示词或模型..."
              class="w-44 rounded-full border border-slate-200/90 bg-slate-50/90 py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder-slate-400 outline-none transition focus:w-56 focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#151b2b] dark:text-slate-200 dark:placeholder-slate-500"
            />
            <button
              v-if="props.searchQuery"
              type="button"
              @click="emit('update:searchQuery', '')"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>

          <!-- Active Running Jobs Pill -->
          <div
            v-if="props.runningCount > 0"
            class="flex shrink-0 items-center gap-1.5 rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300"
          >
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
            <span>{{ props.runningCount }} 生成中</span>
          </div>

          <!-- Mobile/Compact Credits Button -->
          <button
            type="button"
            @click="selectProfilePage"
            class="flex items-center gap-1 rounded-full border border-amber-200/90 bg-amber-50/90 px-2.5 py-1 text-xs font-bold text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200 lg:hidden"
          >
            <Coins class="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
            <span class="font-mono">{{ (props.currentUser.credits ?? 0).toLocaleString() }}</span>
          </button>

          <!-- Theme Dropdown Selector -->
          <div ref="themeDropdownRef" class="relative shrink-0">
            <button
              type="button"
              @click="themeMenuOpen = !themeMenuOpen; userMenuOpen = false"
              aria-haspopup="listbox"
              :aria-expanded="themeMenuOpen"
              class="flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-slate-50/90 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-white dark:border-white/[0.1] dark:bg-[#151b2b] dark:text-slate-200 dark:hover:border-indigo-400/50"
            >
              <component
                :is="currentThemeOption.icon"
                class="h-3.5 w-3.5"
                :class="
                  theme === 'lightning'
                    ? 'fill-amber-500 text-amber-600'
                    : theme === 'daylight'
                      ? 'text-emerald-600'
                      : 'text-indigo-300'
                "
              />
              <span class="hidden sm:inline">{{ currentThemeOption.label }}</span>
              <ChevronDown
                class="h-3.5 w-3.5 text-slate-400 transition-transform duration-150"
                :class="{ 'rotate-180': themeMenuOpen }"
              />
            </button>

            <div
              v-if="themeMenuOpen"
              role="listbox"
              class="absolute right-0 mt-2 w-52 origin-top-right overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-black/5 dark:border-white/[0.1] dark:bg-[#131824] dark:shadow-black/50"
            >
              <div class="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                切换视觉主题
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

          <!-- User Account Capsule Dropdown -->
          <div ref="userDropdownRef" class="relative shrink-0">
            <button
              type="button"
              @click="userMenuOpen = !userMenuOpen; themeMenuOpen = false"
              class="flex items-center gap-2 rounded-full border border-slate-200/90 bg-slate-50/90 py-1 pl-1 pr-2.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-white dark:border-white/[0.1] dark:bg-[#151b2b] dark:text-slate-200"
            >
              <span
                class="flex h-6.5 w-6.5 items-center justify-center overflow-hidden rounded-full text-[11px] font-bold text-white shadow-2xs"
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
              <span class="hidden max-w-[92px] truncate sm:inline">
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
                  @click="selectHomePage"
                  class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-700 transition hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                >
                  <Compass class="h-3.5 w-3.5 text-slate-400" />
                  <span>返回网站首页</span>
                </button>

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

      <!-- Embedded Main Application Views Slot -->
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
        <slot />
      </div>
    </div>

    <!-- ================================================================== -->
    <!-- MOBILE / TABLET SLIDE-OVER NAVIGATION DRAWER (< lg)                -->
    <!-- ================================================================== -->
    <Teleport to="body">
      <div
        v-if="mobileDrawerOpen"
        @click.self="mobileDrawerOpen = false"
        class="fixed inset-0 z-50 flex bg-slate-950/60 backdrop-blur-sm lg:hidden"
      >
        <div class="flex h-full w-72 flex-col justify-between bg-white p-4 shadow-2xl dark:bg-[#0e1320]">
          <div class="space-y-4 overflow-y-auto">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/[0.08]">
              <button type="button" @click="selectHomePage" class="flex items-center gap-2.5">
                <img src="/logo.png" alt="Logo" class="h-8 w-8 rounded-xl bg-white object-contain p-0.5 ring-1 ring-slate-200" />
                <div class="text-left">
                  <div class="text-sm font-extrabold text-slate-900 dark:text-white">{{ props.siteName || '闪电空间' }}</div>
                  <div class="text-[10px] text-slate-400">点击返回首页</div>
                </div>
              </button>
              <button
                type="button"
                @click="mobileDrawerOpen = false"
                class="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
              >
                <X class="h-4 w-4" />
              </button>
            </div>

            <div class="space-y-1">
              <div class="px-2 text-[10px] font-bold uppercase text-slate-400">AI 创作工坊</div>
              <button
                v-for="item in creationNavItems"
                :key="item.key"
                type="button"
                @click="item.onClick()"
                class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-bold"
                :class="
                  item.isActive()
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]'
                "
              >
                <span class="flex items-center gap-2.5">
                  <component :is="item.icon" class="h-4 w-4" />
                  <span>{{ item.label }}</span>
                </span>
                <span v-if="item.badge" class="text-[10px] opacity-80">{{ item.badge }}</span>
              </button>
            </div>

            <div class="space-y-1 border-t border-slate-100 pt-3 dark:border-white/[0.08]">
              <div class="px-2 text-[10px] font-bold uppercase text-slate-400">电商视觉套件</div>
              <button
                v-for="item in ecomSuiteNavItems"
                :key="item.key"
                type="button"
                @click="item.onClick()"
                class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-bold"
                :class="
                  item.isActive()
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]'
                "
              >
                <span class="flex items-center gap-2.5">
                  <component :is="item.icon" class="h-4 w-4" />
                  <span>{{ item.label }}</span>
                </span>
                <span v-if="item.badge" class="font-mono text-[10px] opacity-80">{{ item.badge }}</span>
              </button>
            </div>

            <div class="space-y-1 border-t border-slate-100 pt-3 dark:border-white/[0.08]">
              <div class="px-2 text-[10px] font-bold uppercase text-slate-400">作品资产库</div>
              <button
                v-for="item in galleryNavItems"
                :key="item.key"
                type="button"
                @click="item.onClick()"
                class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold"
                :class="
                  item.isActive()
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]'
                "
              >
                <component :is="item.icon" class="h-4 w-4" />
                <span>{{ item.label }}</span>
              </button>
            </div>
          </div>

          <div class="space-y-2 border-t border-slate-100 pt-3 dark:border-white/[0.08]">
            <button
              type="button"
              @click="selectProfilePage"
              class="flex w-full items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 dark:bg-amber-500/15 dark:text-amber-200"
            >
              <span class="flex items-center gap-2">
                <Coins class="h-4 w-4 text-amber-600 dark:text-amber-300" />
                <span>个人中心</span>
              </span>
              <span class="font-mono">{{ (props.currentUser.credits ?? 0).toLocaleString() }} 积分</span>
            </button>
            <button
              v-if="isAdmin"
              type="button"
              @click="selectAdminPage"
              class="flex w-full items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 dark:bg-white/[0.06] dark:text-white"
            >
              <Shield class="h-4 w-4 text-amber-500" />
              <span>管理员后台</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
