<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { Loader2, Megaphone, X } from 'lucide-vue-next';
import TopBar, { type ActivePage, type GalleryFilter } from './components/TopBar.vue';
import CreationPanel from './components/CreationPanel.vue';
import VideoCreationPanel from './components/VideoCreationPanel.vue';
import GalleryGrid, { type ModeFilterKey } from './components/GalleryGrid.vue';
import ImageStageView from './components/ImageStageView.vue';
import VideoStageView from './components/VideoStageView.vue';
import EcomStudioView from './components/EcomStudioView.vue';
import MaterialReplaceView from './components/MaterialReplaceView.vue';
import MainImageSuiteView from './components/MainImageSuiteView.vue';
import AplusSuiteView from './components/AplusSuiteView.vue';
import AssetLibraryView from './components/AssetLibraryView.vue';
import AnnouncementsView from './components/AnnouncementsView.vue';
import ImageBrushModal from './components/ImageBrushModal.vue';
import AdminDashboardView from './components/AdminDashboardView.vue';
import UserCenterView from './components/UserCenterView.vue';
import AuthView from './components/AuthView.vue';
import HomeView from './components/HomeView.vue';
import ProfileModal from './components/ProfileModal.vue';
import PreviewModal from './components/PreviewModal.vue';
import SettingsModal from './components/SettingsModal.vue';
import { api } from './api/client';
import type {
  AdapterMeta,
  AuthUser,
  BootstrapState,
  BrushDraftItem,
  BrushReuseTarget,
  CreateGenerationPayload,
  EcomStyle,
  GenerationItem,
  PromptPreset,
  Provider,
  SiteConfig,
  StudioModel,
  SuiteTemplate,
  WorkCategory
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
const guestView = ref<'home' | 'auth'>('home');
const authInitialTab = ref<'login' | 'register'>('login');
const postLoginTarget = ref<'default' | 'studio'>('default');
const announcementDismissed = ref(false);

const isAdmin = computed(() => currentUser.value?.role === 'admin');

// Workspace data state
const providers = ref<Provider[]>([]);
const models = ref<StudioModel[]>([]);
const adapters = ref<AdapterMeta[]>([]);
const presets = ref<PromptPreset[]>([]);
const generations = ref<GenerationItem[]>([]);
const categories = ref<WorkCategory[]>([]);
const ecomStyles = ref<EcomStyle[]>([]);
const suiteTemplates = ref<SuiteTemplate[]>([]);
const brushDrafts = ref<BrushDraftItem[]>([]);
const brushModal = ref<{ open: boolean; url: string; title: string }>({
  open: false,
  url: '',
  title: ''
});
const materialDefaultPrompt = ref('');
const initialMaterialDefaultPrompt = ref('');

const activePage = ref<ActivePage>('studio');
const activeFilter = ref<GalleryFilter>('image');
const allWorksModeFilter = ref<ModeFilterKey>('all');
const allWorksCategoryFilter = ref<string>('all');
const videoWorksModeFilter = ref<ModeFilterKey>('all');
const videoWorksCategoryFilter = ref<string>('all');
const searchQuery = ref('');
const loadingGallery = ref(true);
const submitting = ref(false);
const showSettings = ref(false);
const showProfile = ref(false);
const previewItem = ref<GenerationItem | null>(null);

const creationPanelRef = ref<InstanceType<typeof CreationPanel> | null>(null);
const videoCreationPanelRef = ref<InstanceType<typeof VideoCreationPanel> | null>(null);
const ecomStudioRef = ref<InstanceType<typeof EcomStudioView> | null>(null);
const materialReplaceRef = ref<InstanceType<typeof MaterialReplaceView> | null>(null);
const mainImageSuiteRef = ref<InstanceType<typeof MainImageSuiteView> | null>(null);
const aplusSuiteRef = ref<InstanceType<typeof AplusSuiteView> | null>(null);
const announcementsRef = ref<InstanceType<typeof AnnouncementsView> | null>(null);

const BRUSH_DRAFTS_KEY = 'ls_temp_brush_drafts_v1';

function loadBrushDraftsFromSession() {
  try {
    const raw = sessionStorage.getItem(BRUSH_DRAFTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        brushDrafts.value = parsed.slice(0, 16);
      }
    }
  } catch {
    // ignore
  }
}

function persistBrushDraftsToSession() {
  try {
    sessionStorage.setItem(BRUSH_DRAFTS_KEY, JSON.stringify(brushDrafts.value));
  } catch {
    // ignore
  }
}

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

// Image tab strictly shows only t2i & i2i images (never ecom or material outputs)
const studioImageItems = computed(() =>
  generations.value.filter((g) => g.media_type === 'image' && (g.mode === 't2i' || g.mode === 'i2i'))
);

// Video tab shows t2v & i2v generated videos
const studioVideoItems = computed(() =>
  generations.value.filter((g) => g.media_type === 'video')
);

const hasRealProviderConfigured = computed(() =>
  providers.value.some((p) => p.provider_type !== 'mock' && p.has_api_key && p.is_enabled)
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

async function fetchSuiteTemplates() {
  if (!currentUser.value) return;
  try {
    const res = await api.getSuiteTemplates();
    suiteTemplates.value = res.templates;
  } catch {
    // ignore
  }
}

async function fetchCategories() {
  if (!currentUser.value) return;
  try {
    const res = await api.getCategories();
    categories.value = res.categories;
  } catch {
    // ignore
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

    await Promise.all([fetchStyles(), fetchCategories(), fetchSuiteTemplates()]);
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

async function refreshCurrentUser() {
  if (!currentUser.value) return;
  try {
    const res = await api.getMe();
    currentUser.value = res.user;
  } catch {
    // ignore
  }
}

function syncUserCredits(nextCredits?: number) {
  if (typeof nextCredits === 'number' && Number.isFinite(nextCredits) && currentUser.value) {
    currentUser.value = { ...currentUser.value, credits: nextCredits };
  }
}

async function fetchGenerations(silent = false) {
  if (!currentUser.value) return;
  if (!silent) loadingGallery.value = true;
  const prevFailedIds = new Set(generations.value.filter((g) => g.status === 'failed').map((g) => g.id));
  try {
    const isStudio = activePage.value === 'studio';
    let modes: string | undefined;
    let mediaType: string | undefined;
    let categoryId: string | undefined;

    if (isStudio && activeFilter.value === 'image') {
      mediaType = 'image';
      modes = 't2i,i2i';
    } else if (isStudio && activeFilter.value === 'video') {
      mediaType = 'video';
      modes = 't2v,i2v';
    } else if (isStudio && activeFilter.value === 'all') {
      // 图片作品：仅展示所有图片类作品
      mediaType = 'image';
      if (allWorksModeFilter.value !== 'all') {
        modes = allWorksModeFilter.value;
      }
      if (allWorksCategoryFilter.value !== 'all') {
        categoryId = allWorksCategoryFilter.value;
      }
    } else if (isStudio && activeFilter.value === 'video_works') {
      // 视频作品：专门展示工作台生成的视频
      mediaType = 'video';
      if (videoWorksModeFilter.value !== 'all') {
        modes = videoWorksModeFilter.value;
      }
      if (videoWorksCategoryFilter.value !== 'all') {
        categoryId = videoWorksCategoryFilter.value;
      }
    }

    const res = await api.getGenerations({
      media_type: mediaType,
      modes,
      category_id: categoryId,
      favorite: isStudio && activeFilter.value === 'favorite' ? true : undefined,
      search: isStudio ? searchQuery.value.trim() || undefined : undefined
    });
    generations.value = res.generations;

    // If any job newly failed while polling, refresh user balance to reflect automatic refund immediately
    const newlyFailed = res.generations.filter((g) => g.status === 'failed' && !prevFailedIds.has(g.id));
    if (newlyFailed.length > 0 && silent) {
      if (currentUser.value && currentUser.value.role !== 'admin') {
        refreshCurrentUser();
      }
      notify({
        type: 'error',
        message: '生成图片失败请重试，积分已全部返还'
      });
    }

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
  if (
    activePage.value !== 'admin' &&
    activePage.value !== 'home' &&
    activePage.value !== 'profile' &&
    activePage.value !== 'library' &&
    activePage.value !== 'announcements'
  ) {
    fetchGenerations(activePage.value !== 'studio');
    if (activePage.value === 'studio' && (activeFilter.value === 'all' || activeFilter.value === 'video_works')) {
      fetchCategories();
    }
  } else if (activePage.value === 'library') {
    fetchSuiteTemplates();
  } else if (activePage.value === 'announcements') {
    announcementsRef.value?.fetchAnnouncements();
  }
});

watch([allWorksModeFilter, allWorksCategoryFilter], () => {
  if (!currentUser.value) return;
  if (activePage.value === 'studio' && activeFilter.value === 'all') {
    fetchGenerations();
  }
});

watch([videoWorksModeFilter, videoWorksCategoryFilter], () => {
  if (!currentUser.value) return;
  if (activePage.value === 'studio' && activeFilter.value === 'video_works') {
    fetchGenerations();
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

function openGuestAuth(tab: 'login' | 'register', target: 'default' | 'studio' = 'default') {
  authInitialTab.value = tab;
  postLoginTarget.value = target;
  guestView.value = 'auth';
}

async function handleAuthenticated(user: AuthUser) {
  currentUser.value = user;
  bootstrapState.value = {
    ...bootstrapState.value,
    initialized: true,
    user
  };
  if (postLoginTarget.value === 'studio') {
    activePage.value = 'studio';
  } else {
    // Admins land in Admin Console after fresh login; regular users land in AI Image Studio
    activePage.value = user.role === 'admin' ? 'admin' : 'studio';
  }
  postLoginTarget.value = 'default';
  activeFilter.value = 'image';
  await Promise.all([fetchConfig(), fetchGenerations()]);
  syncPolling();
}

async function handleSessionExpired() {
  stopPolling();
  currentUser.value = null;
  generations.value = [];
  categories.value = [];
  suiteTemplates.value = [];
  brushDrafts.value = [];
  try {
    sessionStorage.removeItem(BRUSH_DRAFTS_KEY);
  } catch {
    // ignore
  }
  allWorksModeFilter.value = 'all';
  allWorksCategoryFilter.value = 'all';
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
  categories.value = [];
  suiteTemplates.value = [];
  brushDrafts.value = [];
  try {
    sessionStorage.removeItem(BRUSH_DRAFTS_KEY);
  } catch {
    // ignore
  }
  allWorksModeFilter.value = 'all';
  allWorksCategoryFilter.value = 'all';
  providers.value = [];
  models.value = [];
  showSettings.value = false;
  showProfile.value = false;
  previewItem.value = null;
  activePage.value = 'studio';
  guestView.value = 'home';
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
    syncUserCredits(res.user_credits);
    if (res.deduplicated) {
      notify({
        type: 'info',
        message: '检测到重复提交，已自动复用正在进行的任务（防止重复扣费）'
      });
    } else {
      generations.value = [...res.generations, ...generations.value];
      const costHint = res.credits_charged && res.credits_charged > 0 ? `（消耗 ${res.credits_charged} 积分）` : '';
      notify({
        type: 'success',
        message: `已提交 ${res.generations.length} 个生成任务${costHint}，正在后台渲染...`
      });
    }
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
    syncUserCredits(res.user_credits);
    if (!res.deduplicated) {
      generations.value = [...res.generations, ...generations.value];
    }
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
  if (item.mode === 'suite') {
    activePage.value = 'suite';
    mainImageSuiteRef.value?.loadFromGeneration(item);
    notify({ type: 'info', message: '已切换至「一套主图」并载入产品原图与该窗口提示词' });
    return;
  }
  if (item.mode === 'aplus') {
    activePage.value = 'aplus';
    aplusSuiteRef.value?.loadFromGeneration(item);
    notify({ type: 'info', message: '已切换至「一套A+」并载入自有产品图与该模块提示词' });
    return;
  }

  activePage.value = 'studio';
  if (item.media_type === 'video' || item.mode === 't2v' || item.mode === 'i2v') {
    activeFilter.value = 'video';
    nextTick(() => {
      videoCreationPanelRef.value?.loadFromParams({
        mode: item.mode === 'i2v' ? 'i2v' : 't2v',
        prompt: item.prompt,
        aspect_ratio: item.aspect_ratio,
        resolution: item.resolution,
        duration: item.duration,
        reference_image_url: item.reference_image_url,
        reference_images: item.reference_images || [],
        model_id: item.model_id
      });
    });
    notify({ type: 'info', message: '已切换至「视频」工作台并载入该视频参数' });
    return;
  }

  activeFilter.value = 'image';
  creationPanelRef.value?.loadFromParams({
    mode: item.mode,
    prompt: item.prompt,
    negative_prompt: item.negative_prompt,
    aspect_ratio: item.aspect_ratio,
    resolution: item.resolution,
    output_format: item.output_format,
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
  activeFilter.value = 'video';
  nextTick(() => {
    videoCreationPanelRef.value?.loadFromParams({
      mode: 'i2v',
      prompt: item.prompt,
      aspect_ratio: item.aspect_ratio,
      reference_image_url: item.output_url
    });
  });
  notify({ type: 'info', message: '已切换到「视频 · 图生视频」并自动挂载该图作为首帧参考' });
}

function handleUsePreset(preset: PromptPreset) {
  activePage.value = 'studio';
  if (preset.media_type === 'video') {
    activeFilter.value = 'video';
    nextTick(() => {
      videoCreationPanelRef.value?.loadFromParams({
        mode: 't2v',
        prompt: preset.prompt,
        aspect_ratio: preset.aspect_ratio
      });
    });
  } else {
    activeFilter.value = 'image';
    creationPanelRef.value?.loadFromParams({
      mode: 't2i',
      prompt: preset.prompt,
      aspect_ratio: preset.aspect_ratio
    });
  }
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
    syncUserCredits(res.user_credits);
    const idx = generations.value.findIndex((g) => g.id === item.id);
    if (idx !== -1) generations.value[idx] = res.generation;
    const costHint = res.credits_charged && res.credits_charged > 0 ? `（消耗 ${res.credits_charged} 积分）` : '';
    notify({ type: 'info', message: `已重新发起生成任务${costHint}` });
    syncPolling();
  } catch (err: any) {
    notify({ type: 'error', message: err.message });
  }
}

async function handleRegenerate(item: GenerationItem) {
  const freshKey =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `regen-${crypto.randomUUID()}`
      : `regen-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  await handleCreateGeneration({
    mode: item.mode,
    model_id: item.model_id,
    prompt: item.prompt,
    negative_prompt: item.negative_prompt || '',
    aspect_ratio: item.aspect_ratio || '1:1',
    resolution: item.resolution || undefined,
    output_format: item.output_format || undefined,
    duration: item.duration ?? undefined,
    count: 1,
    seed: '',
    reference_image_url: item.reference_image_url || '',
    main_image_url: item.main_image_url || '',
    reference_images: item.reference_images || [],
    extra_params: item.extra_params || {},
    idempotency_key: freshKey
  });
}

async function handleDelete(item: GenerationItem) {
  try {
    await api.deleteGeneration(item.id);
    generations.value = generations.value.filter((g) => g.id !== item.id);
    fetchCategories();
    notify({ type: 'success', message: '已删除作品记录' });
  } catch (err: any) {
    notify({ type: 'error', message: err.message });
  }
}

async function handleCreateCategory(payload: { name: string; color: string }) {
  try {
    const res = await api.createCategory(payload);
    categories.value = [...categories.value, res.category];
    notify({ type: 'success', message: `已创建分类「${res.category.name}」` });
  } catch (err: any) {
    notify({ type: 'error', message: err.message || '创建分类失败' });
  }
}

async function handleUpdateCategory(payload: { id: string; name: string; color: string }) {
  try {
    const res = await api.updateCategory(payload.id, { name: payload.name, color: payload.color });
    categories.value = categories.value.map((c) => (c.id === payload.id ? res.category : c));
    // Refresh generation category badge names if currently showing
    generations.value = generations.value.map((g) =>
      g.category_id === payload.id
        ? { ...g, category_name: res.category.name, category_color: res.category.color }
        : g
    );
    notify({ type: 'success', message: `已更新分类「${res.category.name}」` });
  } catch (err: any) {
    notify({ type: 'error', message: err.message || '更新分类失败' });
  }
}

async function handleDeleteCategory(cat: WorkCategory) {
  if (!confirm(`确定删除分类「${cat.name}」吗？（分类内的图片不会被删除，将变为未分类）`)) return;
  try {
    await api.deleteCategory(cat.id);
    categories.value = categories.value.filter((c) => c.id !== cat.id);
    if (allWorksCategoryFilter.value === cat.id) {
      allWorksCategoryFilter.value = 'all';
    }
    generations.value = generations.value.map((g) =>
      g.category_id === cat.id ? { ...g, category_id: null, category_name: '', category_color: '' } : g
    );
    notify({ type: 'success', message: `已删除分类「${cat.name}」` });
  } catch (err: any) {
    notify({ type: 'error', message: err.message || '删除分类失败' });
  }
}

async function handleAssignCategory({
  item,
  categoryId
}: {
  item: GenerationItem;
  categoryId: string | null;
}) {
  try {
    const res = await api.setGenerationCategory(item.id, categoryId);
    const updated = res.generation;
    // Update in list (or remove from current filtered view if no longer matching active category filter)
    if (
      activePage.value === 'studio' &&
      activeFilter.value === 'all' &&
      ((allWorksCategoryFilter.value === 'uncategorized' && updated.category_id) ||
        (allWorksCategoryFilter.value !== 'all' &&
          allWorksCategoryFilter.value !== 'uncategorized' &&
          updated.category_id !== allWorksCategoryFilter.value))
    ) {
      generations.value = generations.value.filter((g) => g.id !== item.id);
    } else {
      generations.value = generations.value.map((g) => (g.id === item.id ? updated : g));
    }
    if (previewItem.value?.id === item.id) {
      previewItem.value = updated;
    }
    await fetchCategories();
    notify({
      type: 'success',
      message: updated.category_name ? `已归入分类「${updated.category_name}」` : '已取消该作品分类'
    });
  } catch (err: any) {
    notify({ type: 'error', message: err.message || '更新作品分类失败' });
  }
}

function openBrushEditor({ url, title }: { url: string; title?: string }) {
  if (!url) return;
  brushModal.value = {
    open: true,
    url,
    title: title || '画笔编辑'
  };
}

function handleSaveBrushDraft(draft: BrushDraftItem) {
  brushDrafts.value = [draft, ...brushDrafts.value.filter((d) => d.id !== draft.id)].slice(0, 16);
  persistBrushDraftsToSession();
}

function handleDeleteBrushDraft(draftId: string) {
  brushDrafts.value = brushDrafts.value.filter((d) => d.id !== draftId);
  persistBrushDraftsToSession();
  notify({ type: 'info', message: '已移除临时画笔草稿' });
}

async function handleReuseBrushDraft({
  draft,
  target
}: {
  draft: BrushDraftItem;
  target: BrushReuseTarget;
}) {
  if (target === 'i2i') {
    activePage.value = 'studio';
    activeFilter.value = 'image';
    await nextTick();
    creationPanelRef.value?.addAsI2iReference(draft.url, draft.compiledPrompt);
    notify({
      type: 'success',
      message: draft.compiledPrompt
        ? `已完成标注并将「${draft.title}」及多部位局部编辑提示词载入参考图垫图`
        : `已将画笔编辑图「${draft.title}」载入图生图参考垫图`
    });
    return;
  }
  if (target === 'suite') {
    activePage.value = 'suite';
    await nextTick();
    mainImageSuiteRef.value?.setSourceImage(draft.url);
    notify({ type: 'success', message: `已将画笔编辑图「${draft.title}」设为一套主图产品照片` });
    return;
  }
  if (target === 'aplus') {
    activePage.value = 'aplus';
    await nextTick();
    aplusSuiteRef.value?.setSourceImage(draft.url);
    notify({ type: 'success', message: `已将画笔编辑图「${draft.title}」设为一套A+产品照片` });
    return;
  }
  if (target === 'ecom') {
    activePage.value = 'ecom';
    await nextTick();
    ecomStudioRef.value?.setMainImage(draft.url);
    notify({ type: 'success', message: `已将画笔编辑图「${draft.title}」设为电商生图产品主图` });
    return;
  }
  if (target === 'material') {
    activePage.value = 'material';
    await nextTick();
    materialReplaceRef.value?.addProductImage(draft.url);
    notify({ type: 'success', message: `已将画笔编辑图「${draft.title}」加入材质替换产品原图` });
    return;
  }
}

async function handleApplyLibraryToSuite(payload: {
  imageUrl?: string;
  template?: SuiteTemplate | null;
  autoGenerate?: boolean;
}) {
  activePage.value = 'suite';
  await nextTick();
  await mainImageSuiteRef.value?.applyExternalAsset(payload);
  if (!payload.autoGenerate) {
    notify({
      type: 'success',
      message: `已跳转至「一套主图」并应用${payload.template ? `模板「${payload.template.name}」` : '所选模板'}`
    });
  }
}

async function handleApplyLibraryToAplus(payload: {
  imageUrl?: string;
  template?: SuiteTemplate | null;
  autoGenerate?: boolean;
}) {
  activePage.value = 'aplus';
  await nextTick();
  await aplusSuiteRef.value?.applyExternalAsset(payload);
  if (!payload.autoGenerate) {
    notify({
      type: 'success',
      message: `已跳转至「一套A+ (21:9)」并应用${payload.template ? `模板「${payload.template.name}」` : '所选模板'}`
    });
  }
}

onMounted(() => {
  loadBrushDraftsFromSession();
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

  <!-- Unauthenticated: First-Time Admin Setup OR Home Landing Page OR Split-Screen Login -->
  <AuthView
    v-else-if="!currentUser && (!bootstrapState.initialized || guestView === 'auth')"
    :bootstrap="bootstrapState"
    :initial-tab="authInitialTab"
    :show-back-home="bootstrapState.initialized"
    @authenticated="handleAuthenticated"
    @back-home="guestView = 'home'"
    @notify="notify"
  />

  <HomeView
    v-else-if="!currentUser"
    :site-name="bootstrapState.site_name"
    :current-user="null"
    :allow-registration="bootstrapState.allow_registration"
    @go-login="openGuestAuth('login', 'default')"
    @go-register="openGuestAuth('register', 'studio')"
    @go-create="openGuestAuth('login', 'studio')"
  />

  <!-- Authenticated: Full-Bleed Home View when activePage === 'home' -->
  <HomeView
    v-else-if="activePage === 'home'"
    :site-name="bootstrapState.site_name"
    :current-user="currentUser"
    :allow-registration="bootstrapState.allow_registration"
    @go-login="activePage = 'studio'"
    @go-create="
      activePage = 'studio';
      activeFilter = 'image';
    "
    @go-admin="activePage = 'admin'"
  />

  <!-- Authenticated Application Shell: Left Studio Dock + Floating Stage Window -->
  <TopBar
    v-else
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
  >
    <!-- Optional Admin Site Announcement Banner -->
    <div
      v-if="bootstrapState.site_announcement && !announcementDismissed && activePage !== 'admin'"
      class="flex shrink-0 items-center justify-between gap-3 border-b border-indigo-200/80 bg-indigo-50/80 px-4 py-1.5 text-xs text-indigo-800 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-200 lg:px-5"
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
    <main v-show="activePage === 'studio'" class="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
      <CreationPanel
        v-show="activeFilter === 'image'"
        ref="creationPanelRef"
        :models="models"
        :presets="presets"
        :submitting="submitting"
        :is-admin="isAdmin"
        :user-credits="currentUser.credits"
        :brush-drafts="brushDrafts"
        @submit="handleCreateGeneration"
        @open-settings="isAdmin && (showSettings = true)"
        @open-user-center="activePage = 'profile'"
        @open-brush="openBrushEditor"
        @delete-brush-draft="handleDeleteBrushDraft"
        @notify="notify"
      />

      <ImageStageView
        v-if="activeFilter === 'image'"
        :items="studioImageItems"
        :presets="presets"
        :loading="loadingGallery"
        @preview="previewItem = $event"
        @reuse="handleReuse"
        @use-as-reference="handleUseAsReference"
        @open-brush="openBrushEditor"
        @favorite="handleFavorite"
        @retry="handleRetry"
        @regenerate="handleRegenerate"
        @delete="handleDelete"
        @use-preset="handleUsePreset"
        @view-all="activeFilter = 'all'"
        @notify="notify"
      />

      <!-- Dedicated Video Studio (文生视频 / 图生视频 + SCAPI 7 Video Models) -->
      <VideoCreationPanel
        v-show="activeFilter === 'video'"
        ref="videoCreationPanelRef"
        :models="models"
        :presets="presets"
        :submitting="submitting"
        :is-admin="isAdmin"
        :user-credits="currentUser.credits"
        :brush-drafts="brushDrafts"
        @submit="handleCreateGeneration"
        @open-settings="isAdmin && (showSettings = true)"
        @open-user-center="activePage = 'profile'"
        @notify="notify"
      />

      <VideoStageView
        v-if="activeFilter === 'video'"
        :items="studioVideoItems"
        :presets="presets"
        :loading="loadingGallery"
        @preview="previewItem = $event"
        @reuse="handleReuse"
        @favorite="handleFavorite"
        @retry="handleRetry"
        @regenerate="handleRegenerate"
        @delete="handleDelete"
        @use-preset="handleUsePreset"
        @view-all-videos="activeFilter = 'video_works'"
        @notify="notify"
      />

      <!-- 视频作品 Gallery -->
      <GalleryGrid
        v-else-if="activeFilter === 'video_works'"
        :items="generations"
        :presets="presets"
        :loading="loadingGallery"
        :full-width="true"
        :show-category-bar="true"
        :is-video-works-view="true"
        :categories="categories"
        v-model:selected-mode-filter="videoWorksModeFilter"
        v-model:selected-category-id="videoWorksCategoryFilter"
        @preview="previewItem = $event"
        @reuse="handleReuse"
        @to-video="handleToVideo"
        @favorite="handleFavorite"
        @retry="handleRetry"
        @delete="handleDelete"
        @open-brush="openBrushEditor"
        @use-preset="handleUsePreset"
        @create-category="handleCreateCategory"
        @update-category="handleUpdateCategory"
        @delete-category="handleDeleteCategory"
        @assign-category="handleAssignCategory"
      />

      <!-- 图片作品 & 收藏 Gallery -->
      <GalleryGrid
        v-else-if="activeFilter !== 'image'"
        :items="generations"
        :presets="presets"
        :loading="loadingGallery"
        :full-width="activeFilter === 'all' || activeFilter === 'favorite'"
        :show-category-bar="activeFilter === 'all'"
        :is-favorites-view="activeFilter === 'favorite'"
        :categories="categories"
        v-model:selected-mode-filter="allWorksModeFilter"
        v-model:selected-category-id="allWorksCategoryFilter"
        @preview="previewItem = $event"
        @reuse="handleReuse"
        @to-video="handleToVideo"
        @favorite="handleFavorite"
        @retry="handleRetry"
        @delete="handleDelete"
        @open-brush="openBrushEditor"
        @use-preset="handleUsePreset"
        @create-category="handleCreateCategory"
        @update-category="handleUpdateCategory"
        @delete-category="handleDeleteCategory"
        @assign-category="handleAssignCategory"
      />
    </main>

    <!-- View 2: Dedicated E-Commerce Studio -->
    <EcomStudioView
      v-show="activePage === 'ecom'"
      ref="ecomStudioRef"
      :models="models"
      :generations="generations"
      :is-admin="isAdmin"
      :user-credits="currentUser.credits"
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
      :user-credits="currentUser.credits"
      v-model:material-default-prompt="materialDefaultPrompt"
      :initial-material-default-prompt="initialMaterialDefaultPrompt"
      @create-job="handleEcomCreateJob"
      @open-settings="isAdmin && (showSettings = true)"
      @preview="previewItem = $event"
      @retry="handleRetry"
      @notify="notify"
    />

    <!-- View 3b: Dedicated 1-to-8 Main Image Suite Studio -->
    <MainImageSuiteView
      v-show="activePage === 'suite'"
      ref="mainImageSuiteRef"
      :models="models"
      :generations="generations"
      :templates="suiteTemplates"
      :is-admin="isAdmin"
      :user-credits="currentUser.credits"
      :brush-drafts="brushDrafts"
      @create-job="handleEcomCreateJob"
      @open-settings="isAdmin && (showSettings = true)"
      @preview="previewItem = $event"
      @open-brush="openBrushEditor"
      @retry="handleRetry"
      @refresh-templates="fetchSuiteTemplates"
      @go-library="activePage = 'library'"
      @notify="notify"
    />

    <!-- View 3c: Dedicated 21:9 A+ Suite Studio (Up to 8 Modules) -->
    <AplusSuiteView
      v-show="activePage === 'aplus'"
      ref="aplusSuiteRef"
      :models="models"
      :generations="generations"
      :templates="suiteTemplates"
      :is-admin="isAdmin"
      :user-credits="currentUser.credits"
      :brush-drafts="brushDrafts"
      @create-job="handleEcomCreateJob"
      @open-settings="isAdmin && (showSettings = true)"
      @preview="previewItem = $event"
      @open-brush="openBrushEditor"
      @retry="handleRetry"
      @refresh-templates="fetchSuiteTemplates"
      @go-library="activePage = 'library'"
      @notify="notify"
    />

    <!-- View 3d: Template Library (Apply to Main Image Suite or A+ Suite) -->
    <AssetLibraryView
      v-show="activePage === 'library'"
      :templates="suiteTemplates"
      :brush-drafts="brushDrafts"
      @apply-to-suite="handleApplyLibraryToSuite"
      @apply-to-aplus="handleApplyLibraryToAplus"
      @refresh-templates="fetchSuiteTemplates"
      @notify="notify"
    />

    <!-- View 3e: Website Announcements -->
    <AnnouncementsView
      v-show="activePage === 'announcements'"
      ref="announcementsRef"
      :is-admin="isAdmin"
      @notify="notify"
    />

    <!-- View 4: Dedicated Personal Center (Avatar, Password, Credits Balance, Daily Chart & Model Preferences) -->
    <UserCenterView
      v-if="activePage === 'profile'"
      :user="currentUser"
      @updated="currentUser = $event"
      @back-to-studio="activePage = 'studio'"
      @notify="notify"
    />

    <!-- View 5: Dedicated Admin Console (strictly rendered ONLY for Admins) -->
    <AdminDashboardView
      v-if="isAdmin && activePage === 'admin'"
      :current-user="currentUser"
      :providers="providers"
      :models="models"
      @back-to-studio="activePage = 'studio'"
      @open-api-settings="showSettings = true"
      @refresh-config="fetchConfig"
      @refresh-user="refreshCurrentUser"
      @site-config-updated="handleSiteConfigUpdated"
      @preview="previewItem = $event"
      @notify="notify"
    />

    <PreviewModal
      :item="previewItem"
      :categories="categories"
      @close="previewItem = null"
      @reuse="handleReuse"
      @to-video="handleToVideo"
      @favorite="handleFavorite"
      @delete="handleDelete"
      @open-brush="openBrushEditor"
      @assign-category="handleAssignCategory"
    />

    <ImageBrushModal
      :open="brushModal.open"
      :image-url="brushModal.url"
      :image-title="brushModal.title"
      :drafts="brushDrafts"
      @close="brushModal.open = false"
      @save-draft="handleSaveBrushDraft"
      @reuse-draft="handleReuseBrushDraft"
      @delete-draft="handleDeleteBrushDraft"
      @notify="notify"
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
  </TopBar>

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
