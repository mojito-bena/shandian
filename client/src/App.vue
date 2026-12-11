<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Loader2, Megaphone, X } from 'lucide-vue-next';
import TopBar, { type ActivePage, type GalleryFilter } from './components/TopBar.vue';
import CreationPanel from './components/CreationPanel.vue';
import GalleryGrid from './components/GalleryGrid.vue';
import ImageStageView from './components/ImageStageView.vue';
import EcomStudioView from './components/EcomStudioView.vue';
import MaterialReplaceView from './components/MaterialReplaceView.vue';
import AdminDashboardView from './components/AdminDashboardView.vue';
import AuthView from './components/AuthView.vue';
import ProfileModal from './components/ProfileModal.vue';
import PreviewModal from './components/PreviewModal.vue';
import SettingsModal from './components/SettingsModal.vue';
import { api } from './api/client';
import type {
  AdapterMeta,
  AuthUser,
  BootstrapState,
  CreateGenerationPayload,
  EcomStyle,
  GenerationItem,
  PromptPreset,
  Provider,
  SiteConfig,
  StudioModel
} from './types';

// Auth & Site Bootstrap state
const bootstrapping = ref(true);
const bootstrapState = ref<BootstrapState>({
  initialized: false,
  site_name: '闪电空间',
  allow_registration: true,
  site_announcement: '',
  require_email_verification: false,
  smtp_configured: false,
  user: null
});
const currentUser = ref<AuthUser | null>(null);
const announcementDismissed = ref(false);

const isAdmin = computed(() => currentUser.value?.role === 'admin');

// Workspace data state
const providers = ref<Provider[]>([]);
const models = ref<StudioModel[]>([]);
const adapters = ref<AdapterMeta[]>([]);
const presets = ref<PromptPreset[]>([]);
const generations = ref<GenerationItem[]>([]);
const ecomStyles = ref<EcomStyle[]>([]);
const materialDefaultPrompt = ref('');
const initialMaterialDefaultPrompt = ref('');

const activePage = ref<ActivePage>('studio');
const activeFilter = ref<GalleryFilter>('image');
const searchQuery = ref('');
const loadingGallery = ref(true);
const submitting = ref(false);
const showSettings = ref(false);
const showProfile = ref(false);
const previewItem = ref<GenerationItem | null>(null);

const creationPanelRef = ref<InstanceType<typeof CreationPanel> | null>(null);
const ecomStudioRef = ref<InstanceType<typeof EcomStudioView> | null>(null);
const materialReplaceRef = ref<InstanceType<typeof MaterialReplaceView> | null>(null);

// Toast system
interface Toast {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}
const toasts = ref<Toast[]>([]);
let toastSeq = 0;

function notify({ type, message }: { type: 'success' | 'error' | 'info'; message: string }) {
  const id = ++toastSeq;
  toasts.value.push({ id, type, message });
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }, 3600);
}

const runningCount = computed(
  () => generations.value.filter((g) => g.status === 'queued' || g.status === 'running').length
);

const hasRealProviderConfigured = computed(() =>
  providers.value.some((p) => !p.is_builtin && p.has_api_key && p.is_enabled)
);

let pollTimer: number | null = null;
let searchDebounce: number | null = null;

function stopPolling() {
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function fetchStyles() {
  try {
    const res = await api.getStyles();
    ecomStyles.value = res.styles;
  } catch {
    // fallback presets in EcomStudioView
  }
}

async function fetchConfig() {
  if (!currentUser.value) return;
  try {
    const reqs: Promise<any>[] = [api.getModels(), api.getPresets()];
    // Only Admins call /api/providers (RBAC strict least privilege)
    if (currentUser.value.role === 'admin') {
      reqs.push(api.getProviders());
    }
    const [modRes, presetRes, provRes] = await Promise.all(reqs);
    models.value = modRes.models;
    adapters.value = modRes.adapters || [];
    presets.value = presetRes.presets;
    providers.value = provRes?.providers || [];

    await fetchStyles();
    try {
      const settingsRes = await api.getSettings();
      if (settingsRes.material_default_prompt) {
        materialDefaultPrompt.value = settingsRes.material_default_prompt;
      }
      if (settingsRes.initial_material_default_prompt) {
        initialMaterialDefaultPrompt.value = settingsRes.initial_material_default_prompt;
      }
    } catch {
      // built-in fallback
    }
  } catch (err: any) {
    if (err.status === 401) {
      await handleSessionExpired();
      return;
    }
    notify({ type: 'error', message: `加载配置失败：${err.message}` });
  }
}

async function fetchGenerations(silent = false) {
  if (!currentUser.value) return;
  if (!silent) loadingGallery.value = true;
  try {
    const res = await api.getGenerations({
      media_type:
        activePage.value === 'studio' && (activeFilter.value === 'image' || activeFilter.value === 'video')
          ? activeFilter.value
          : undefined,
      favorite: activePage.value === 'studio' && activeFilter.value === 'favorite' ? true : undefined,
      search: activePage.value === 'studio' ? searchQuery.value.trim() || undefined : undefined
    });
    generations.value = res.generations;

    if (previewItem.value) {
      const fresh = res.generations.find((g) => g.id === previewItem.value?.id);
      if (fresh) previewItem.value = fresh;
    }
  } catch (err: any) {
    if (err.status === 401) {
      await handleSessionExpired();
      return;
    }
    if (!silent) notify({ type: 'error', message: `加载作品画廊失败：${err.message}` });
  } finally {
    if (!silent) loadingGallery.value = false;
  }
}

function syncPolling() {
  if (currentUser.value && runningCount.value > 0 && pollTimer === null) {
    pollTimer = window.setInterval(() => {
      fetchGenerations(true);
    }, 1500);
  } else if ((!currentUser.value || runningCount.value === 0) && pollTimer !== null) {
    stopPolling();
  }
}

watch(runningCount, syncPolling);

watch([activeFilter, activePage], () => {
  if (!currentUser.value) return;
  // Guard admin view client-side as well (server enforces 403 too)
  if (activePage.value === 'admin' && !isAdmin.value) {
    activePage.value = 'studio';
    notify({ type: 'error', message: '无权访问管理员后台' });
    return;
  }
  if (activePage.value !== 'admin') {
    fetchGenerations(activePage.value !== 'studio');
  }
});

watch(searchQuery, () => {
  if (!currentUser.value) return;
  if (searchDebounce) clearTimeout(searchDebounce);
  searchDebounce = window.setTimeout(() => {
    fetchGenerations();
  }, 260);
});

watch(
  () => bootstrapState.value.site_name,
  (name) => {
    if (name) document.title = `${name} · AI 视觉与视频创作平台`;
  },
  { immediate: true }
);

async function loadBootstrap() {
  bootstrapping.value = true;
  try {
    const state = await api.getBootstrap();
    bootstrapState.value = state;
    currentUser.value = state.user;
    if (state.user) {
      activePage.value = state.user.role === 'admin' ? 'studio' : 'studio';
      await Promise.all([fetchConfig(), fetchGenerations()]);
      syncPolling();
    }
  } catch (err: any) {
    notify({ type: 'error', message: `连接服务失败：${err.message}` });
  } finally {
    bootstrapping.value = false;
  }
}

async function handleAuthenticated(user: AuthUser) {
  currentUser.value = user;
  bootstrapState.value = {
    ...bootstrapState.value,
    initialized: true,
    user
  };
  // Admins land in Admin Console after fresh login; regular users land in AI Image Studio
  activePage.value = user.role === 'admin' ? 'admin' : 'studio';
  activeFilter.value = 'image';
  await Promise.all([fetchConfig(), fetchGenerations()]);
  syncPolling();
}

async function handleSessionExpired() {
  stopPolling();
  currentUser.value = null;
  generations.value = [];
  providers.value = [];
  models.value = [];
  showSettings.value = false;
  showProfile.value = false;
  previewItem.value = null;
  await loadBootstrap();
}

async function handleLogout() {
  try {
    await api.logout();
  } catch {
    // ignore
  }
  stopPolling();
  currentUser.value = null;
  generations.value = [];
  providers.value = [];
  models.value = [];
  showSettings.value = false;
  showProfile.value = false;
  previewItem.value = null;
  activePage.value = 'studio';
  notify({ type: 'info', message: '已安全退出登录' });
  await loadBootstrap();
}

function handleSiteConfigUpdated(cfg: SiteConfig) {
  bootstrapState.value = {
    ...bootstrapState.value,
    ...cfg
  };
  announcementDismissed.value = false;
}

async function handleCreateGeneration(payload: CreateGenerationPayload) {
  submitting.value = true;
  try {
    const res = await api.createGeneration(payload);
    generations.value = [...res.generations, ...generations.value];
    notify({
      type: 'success',
      message: `已提交 ${res.generations.length} 个生成任务，正在后台渲染...`
    });
    syncPolling();
  } catch (err: any) {
    notify({ type: 'error', message: err.message || '提交任务失败' });
  } finally {
    submitting.value = false;
  }
}

async function handleEcomCreateJob(
  payload: CreateGenerationPayload,
  onCreated?: (item: GenerationItem) => void
) {
  try {
    const res = await api.createGeneration(payload);
    generations.value = [...res.generations, ...generations.value];
    if (res.generations[0] && onCreated) {
      onCreated(res.generations[0]);
    }
    syncPolling();
  } catch (err: any) {
    notify({ type: 'error', message: err.message || '提交生图任务失败' });
  }
}

function handleReuse(item: GenerationItem) {
  if (item.mode === 'ecom') {
    activePage.value = 'ecom';
    ecomStudioRef.value?.loadFromGeneration(item);
    notify({ type: 'info', message: '已切换至「电商生图」并载入该作品的主图、参考图与指令' });
    return;
  }
  if (item.mode === 'material') {
    activePage.value = 'material';
    materialReplaceRef.value?.loadFromGeneration(item);
    notify({ type: 'info', message: '已切换至「材质替换」并载入产品原图、材质参考图与指令' });
    return;
  }

  activePage.value = 'studio';
  if (activeFilter.value === 'all') {
    activeFilter.value = item.media_type === 'video' ? 'video' : 'image';
  }
  creationPanelRef.value?.loadFromParams({
    mode: item.mode,
    prompt: item.prompt,
    negative_prompt: item.negative_prompt,
    aspect_ratio: item.aspect_ratio,
    duration: item.duration,
    seed: item.seed,
    reference_image_url: item.reference_image_url,
    reference_images: item.reference_images || [],
    model_id: item.model_id
  });
  notify({ type: 'info', message: '已将作品参数载入左侧创作面板' });
}

function handleUseAsReference(item: GenerationItem) {
  if (!item.output_url) return;
  activePage.value = 'studio';
  activeFilter.value = 'image';
  creationPanelRef.value?.addAsI2iReference(item.output_url);
  notify({ type: 'success', message: '已切换至「图生图」并将该图加入参考垫图' });
}

function handleToVideo(item: GenerationItem) {
  activePage.value = 'studio';
  if (activeFilter.value === 'all') {
    activeFilter.value = 'video';
  }
  creationPanelRef.value?.loadFromParams({
    mode: 'i2v',
    prompt: item.prompt,
    aspect_ratio: item.aspect_ratio,
    reference_image_url: item.output_url
  });
  notify({ type: 'info', message: '已切换到「图生视频」并自动挂载该图作为首帧参考' });
}

function handleUsePreset(preset: PromptPreset) {
  activePage.value = 'studio';
  if (activeFilter.value === 'all') {
    activeFilter.value = preset.media_type === 'video' ? 'video' : 'image';
  }
  creationPanelRef.value?.loadFromParams({
    mode: preset.media_type === 'video' ? 't2v' : 't2i',
    prompt: preset.prompt,
    aspect_ratio: preset.aspect_ratio
  });
  notify({ type: 'info', message: `已载入灵感「${preset.title}」，点击左侧生成即可体验` });
}

async function handleFavorite(item: GenerationItem) {
  try {
    const res = await api.toggleFavorite(item.id);
    const idx = generations.value.findIndex((g) => g.id === item.id);
    if (idx !== -1) generations.value[idx] = res.generation;
    if (previewItem.value?.id === item.id) previewItem.value = res.generation;
  } catch (err: any) {
    notify({ type: 'error', message: err.message });
  }
}

async function handleRetry(item: GenerationItem) {
  try {
    const res = await api.retryGeneration(item.id);
    const idx = generations.value.findIndex((g) => g.id === item.id);
    if (idx !== -1) generations.value[idx] = res.generation;
    notify({ type: 'info', message: '已重新发起生成任务' });
    syncPolling();
  } catch (err: any) {
    notify({ type: 'error', message: err.message });
  }
}

async function handleDelete(item: GenerationItem) {
  try {
    await api.deleteGeneration(item.id);
    generations.value = generations.value.filter((g) => g.id !== item.id);
    notify({ type: 'success', message: '已删除作品记录' });
  } catch (err: any) {
    notify({ type: 'error', message: err.message });
  }
}

onMounted(() => {
  loadBootstrap();
});

onUnmounted(() => {
  stopPolling();
  if (searchDebounce !== null) clearTimeout(searchDebounce);
});
</script>

<template>
  <!-- Loading Splash -->
  <div
    v-if="bootstrapping"
    class="flex min-h-screen flex-col items-center justify-center gap-3 bg-white text-slate-600 dark:bg-[#090b10] dark:text-slate-300"
  >
    <Loader2 class="h-7 w-7 animate-spin text-indigo-500" />
    <span class="text-xs font-medium">正在验证安全会话...</span>
  </div>

  <!-- Unauthenticated / First-Time Admin Setup Portal -->
  <AuthView
    v-else-if="!currentUser"
    :bootstrap="bootstrapState"
    @authenticated="handleAuthenticated"
    @notify="notify"
  />

  <!-- Authenticated Application Shell -->
  <div
    v-else
    class="flex min-h-screen flex-col bg-white text-slate-900 transition-colors duration-200 dark:bg-[#090b10] dark:text-slate-100 lg:h-screen lg:overflow-hidden"
  >
    <TopBar
      :site-name="bootstrapState.site_name"
      :current-user="currentUser"
      v-model:active-page="activePage"
      v-model:active-filter="activeFilter"
      v-model:search-query="searchQuery"
      :running-count="runningCount"
      :total-count="generations.length"
      :has-real-provider-configured="hasRealProviderConfigured"
      @open-settings="isAdmin && (showSettings = true)"
      @open-profile="showProfile = true"
      @logout="handleLogout"
    />

    <!-- Optional Admin Site Announcement Banner -->
    <div
      v-if="bootstrapState.site_announcement && !announcementDismissed && activePage !== 'admin'"
      class="flex items-center justify-between gap-3 border-b border-indigo-200/80 bg-indigo-50/80 px-4 py-1.5 text-xs text-indigo-800 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-200 lg:px-6"
    >
      <div class="flex items-center gap-2 min-w-0">
        <Megaphone class="h-3.5 w-3.5 shrink-0" />
        <span class="truncate">{{ bootstrapState.site_announcement }}</span>
      </div>
      <button
        type="button"
        @click="announcementDismissed = true"
        class="shrink-0 rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>

    <!-- View 1: Standard Studio -->
    <main v-show="activePage === 'studio'" class="flex flex-1 flex-col lg:flex-row lg:overflow-hidden">
      <CreationPanel
        v-show="activeFilter !== 'all'"
        ref="creationPanelRef"
        :models="models"
        :presets="presets"
        :submitting="submitting"
        :is-admin="isAdmin"
        @submit="handleCreateGeneration"
        @open-settings="isAdmin && (showSettings = true)"
        @notify="notify"
      />

      <ImageStageView
        v-if="activeFilter === 'image'"
        :items="generations"
        :presets="presets"
        :loading="loadingGallery"
        @preview="previewItem = $event"
        @reuse="handleReuse"
        @use-as-reference="handleUseAsReference"
        @favorite="handleFavorite"
        @retry="handleRetry"
        @delete="handleDelete"
        @use-preset="handleUsePreset"
        @view-all="activeFilter = 'all'"
        @notify="notify"
      />

      <GalleryGrid
        v-else
        :items="generations"
        :presets="presets"
        :loading="loadingGallery"
        :full-width="activeFilter === 'all'"
        @preview="previewItem = $event"
        @reuse="handleReuse"
        @to-video="handleToVideo"
        @favorite="handleFavorite"
        @retry="handleRetry"
        @delete="handleDelete"
        @use-preset="handleUsePreset"
      />
    </main>

    <!-- View 2: Dedicated E-Commerce Studio -->
    <EcomStudioView
      v-show="activePage === 'ecom'"
      ref="ecomStudioRef"
      :models="models"
      :generations="generations"
      :is-admin="isAdmin"
      v-model:styles="ecomStyles"
      @create-job="handleEcomCreateJob"
      @open-settings="isAdmin && (showSettings = true)"
      @preview="previewItem = $event"
      @retry="handleRetry"
      @refresh-styles="fetchStyles"
      @notify="notify"
    />

    <!-- View 3: Dedicated Material Replace Studio -->
    <MaterialReplaceView
      v-show="activePage === 'material'"
      ref="materialReplaceRef"
      :models="models"
      :generations="generations"
      :is-admin="isAdmin"
      v-model:material-default-prompt="materialDefaultPrompt"
      :initial-material-default-prompt="initialMaterialDefaultPrompt"
      @create-job="handleEcomCreateJob"
      @open-settings="isAdmin && (showSettings = true)"
      @preview="previewItem = $event"
      @retry="handleRetry"
      @notify="notify"
    />

    <!-- View 4: Dedicated Admin Console (strictly rendered ONLY for Admins) -->
    <AdminDashboardView
      v-if="isAdmin && activePage === 'admin'"
      :current-user="currentUser"
      :providers="providers"
      :models="models"
      @back-to-studio="activePage = 'studio'"
      @open-api-settings="showSettings = true"
      @refresh-config="fetchConfig"
      @site-config-updated="handleSiteConfigUpdated"
      @preview="previewItem = $event"
      @notify="notify"
    />

    <PreviewModal
      :item="previewItem"
      @close="previewItem = null"
      @reuse="handleReuse"
      @to-video="handleToVideo"
      @favorite="handleFavorite"
      @delete="handleDelete"
    />

    <ProfileModal
      :open="showProfile"
      :user="currentUser"
      @close="showProfile = false"
      @updated="currentUser = $event"
      @notify="notify"
    />

    <!-- Provider & Model Settings Modal (strictly Admin ONLY) -->
    <SettingsModal
      v-if="isAdmin"
      :open="showSettings"
      :providers="providers"
      :models="models"
      :adapters="adapters"
      @close="showSettings = false"
      @refresh="fetchConfig"
      @notify="notify"
    />
  </div>

  <!-- Global Toast Container (works on AuthView & App) -->
  <div class="pointer-events-none fixed bottom-5 right-5 z-[60] flex flex-col gap-2">
    <div
      v-for="t in toasts"
      :key="t.id"
      class="pointer-events-auto rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-xl transition"
      :class="
        t.type === 'error'
          ? 'border-rose-200 bg-rose-50/95 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/90 dark:text-rose-200'
          : t.type === 'success'
            ? 'border-emerald-200 bg-emerald-50/95 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/90 dark:text-emerald-200'
            : 'border-indigo-200 bg-white/95 text-indigo-700 dark:border-indigo-500/40 dark:bg-[#141926]/95 dark:text-indigo-200'
      "
    >
      {{ t.message }}
    </div>
  </div>
</template>
