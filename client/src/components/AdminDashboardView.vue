<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Check,
  Coins,
  Copy,
  Cpu,
  Eye,
  FileWarning,
  Globe,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Server,
  Shield,
  ShieldAlert,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wifi,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import type {
  AdminOverviewStats,
  AdminUserRow,
  AuditLogItem,
  AuthUser,
  GenerationItem,
  Provider,
  SiteConfig,
  StudioModel
} from '../types';

type AdminSection = 'overview' | 'users' | 'generations' | 'api' | 'logs' | 'site';

const props = defineProps<{
  currentUser: AuthUser;
  providers: Provider[];
  models: StudioModel[];
}>();

const emit = defineEmits<{
  (e: 'backToStudio'): void;
  (e: 'openApiSettings'): void;
  (e: 'refreshConfig'): void;
  (e: 'refreshUser'): void;
  (e: 'siteConfigUpdated', cfg: SiteConfig): void;
  (e: 'preview', item: GenerationItem): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const activeSection = ref<AdminSection>('overview');
const loading = ref(false);

// Overview state
const stats = ref<AdminOverviewStats | null>(null);
const recentLogs = ref<AuditLogItem[]>([]);

// Users state
const users = ref<AdminUserRow[]>([]);
const userSearch = ref('');
const userRoleFilter = ref('');
const userStatusFilter = ref('');
const createUserOpen = ref(false);
const creatingUser = ref(false);
const createUserForm = reactive({
  username: '',
  email: '',
  display_name: '',
  password: '',
  role: 'user' as 'user' | 'admin'
});

// Issued one-time reset token modal
const resetTokenModal = reactive({
  open: false,
  username: '',
  token: '',
  expires_at: '',
  copied: false
});

// Admin Credit Recharge / Deduction Modal
const creditModal = reactive({
  open: false,
  submitting: false,
  userId: '',
  username: '',
  currentCredits: 0,
  amount: 500,
  note: ''
});

// Global Generations state
const adminGenerations = ref<GenerationItem[]>([]);
const genStatusFilter = ref<'all' | 'failed' | 'running' | 'succeeded'>('all');
const genSearch = ref('');

// Logs state
const auditLogs = ref<AuditLogItem[]>([]);
const logLevelFilter = ref('');
const logCategoryFilter = ref('');
const logSearch = ref('');

// Provider test state
const testingProviderId = ref<string | null>(null);
const providerTestMsg = reactive<Record<string, { ok: boolean; text: string }>>({});

// Site config state
const siteForm = reactive<SiteConfig>({
  site_name: '闪电空间',
  allow_registration: true,
  site_announcement: '',
  require_email_verification: false,
  new_user_signup_credits: 0,
  smtp_configured: false
});
const savingSite = ref(false);

const navItems: { id: AdminSection; label: string; icon: any }[] = [
  { id: 'overview', label: '总览仪表盘', icon: LayoutDashboard },
  { id: 'users', label: '用户与角色管理', icon: Users },
  { id: 'generations', label: '全站任务与失败记录', icon: FileWarning },
  { id: 'api', label: 'API 与模型管理', icon: Server },
  { id: 'logs', label: '系统与安全审计日志', icon: ScrollText },
  { id: 'site', label: '网站基础配置', icon: Sliders }
];

const failedCount = computed(() => stats.value?.failed_generations || 0);

async function loadOverview() {
  loading.value = true;
  try {
    const res = await api.adminGetOverview();
    stats.value = res.stats;
    recentLogs.value = res.recent_logs;
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  } finally {
    loading.value = false;
  }
}

async function loadUsers() {
  loading.value = true;
  try {
    const res = await api.adminGetUsers({
      search: userSearch.value.trim() || undefined,
      role: userRoleFilter.value || undefined,
      status: userStatusFilter.value || undefined
    });
    users.value = res.users;
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  } finally {
    loading.value = false;
  }
}

async function loadGenerations() {
  loading.value = true;
  try {
    const res = await api.adminGetGenerations({
      status: genStatusFilter.value === 'all' ? undefined : genStatusFilter.value,
      search: genSearch.value.trim() || undefined
    });
    adminGenerations.value = res.generations;
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  } finally {
    loading.value = false;
  }
}

async function loadLogs() {
  loading.value = true;
  try {
    const res = await api.adminGetLogs({
      level: logLevelFilter.value || undefined,
      category: logCategoryFilter.value || undefined,
      search: logSearch.value.trim() || undefined
    });
    auditLogs.value = res.logs;
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  } finally {
    loading.value = false;
  }
}

async function loadSiteConfig() {
  loading.value = true;
  try {
    const cfg = await api.adminGetSiteConfig();
    Object.assign(siteForm, cfg);
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  } finally {
    loading.value = false;
  }
}

function loadActiveSection() {
  if (activeSection.value === 'overview') loadOverview();
  else if (activeSection.value === 'users') loadUsers();
  else if (activeSection.value === 'generations') loadGenerations();
  else if (activeSection.value === 'api') emit('refreshConfig');
  else if (activeSection.value === 'logs') loadLogs();
  else if (activeSection.value === 'site') loadSiteConfig();
}

watch(activeSection, loadActiveSection);

// User actions
async function handleCreateUser() {
  creatingUser.value = true;
  try {
    await api.adminCreateUser({
      username: createUserForm.username.trim(),
      email: createUserForm.email.trim(),
      display_name: createUserForm.display_name.trim(),
      password: createUserForm.password,
      role: createUserForm.role
    });
    createUserForm.username = '';
    createUserForm.email = '';
    createUserForm.display_name = '';
    createUserForm.password = '';
    createUserForm.role = 'user';
    createUserOpen.value = false;
    emit('notify', { type: 'success', message: '新用户创建成功' });
    loadUsers();
    loadOverview();
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  } finally {
    creatingUser.value = false;
  }
}

async function toggleUserStatus(u: AdminUserRow) {
  const nextStatus = u.status === 'active' ? 'disabled' : 'active';
  const verb = nextStatus === 'disabled' ? '禁用' : '启用';
  if (nextStatus === 'disabled' && !confirm(`确定要禁用用户「${u.username}」吗？禁用后该用户会立即被强制下线。`)) {
    return;
  }
  try {
    await api.adminUpdateUserStatus(u.id, nextStatus);
    emit('notify', { type: 'success', message: `已${verb}用户「${u.username}」` });
    loadUsers();
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}

async function toggleUserRole(u: AdminUserRow) {
  const nextRole = u.role === 'admin' ? 'user' : 'admin';
  const label = nextRole === 'admin' ? '管理员 (Admin)' : '普通用户 (User)';
  if (!confirm(`确定将用户「${u.username}」的角色修改为 ${label} 吗？`)) return;
  try {
    await api.adminUpdateUserRole(u.id, nextRole);
    emit('notify', { type: 'success', message: `已将「${u.username}」角色修改为 ${label}` });
    loadUsers();
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}

async function issueResetToken(u: AdminUserRow) {
  try {
    const res = await api.adminIssueResetToken(u.id);
    resetTokenModal.username = u.username;
    resetTokenModal.token = res.reset_token;
    resetTokenModal.expires_at = res.expires_at;
    resetTokenModal.copied = false;
    resetTokenModal.open = true;
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}

async function copyResetToken() {
  try {
    await navigator.clipboard.writeText(resetTokenModal.token);
    resetTokenModal.copied = true;
    emit('notify', { type: 'success', message: '一次性重置令牌已复制' });
  } catch {
    // ignore
  }
}

async function deleteUser(u: AdminUserRow) {
  if (!confirm(`确定永久删除用户「${u.username}」及其全部生成记录吗？此操作不可撤销！`)) return;
  try {
    await api.adminDeleteUser(u.id);
    emit('notify', { type: 'success', message: `已删除用户「${u.username}」` });
    loadUsers();
    loadOverview();
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}

function openCreditModal(u: AdminUserRow) {
  creditModal.userId = u.id;
  creditModal.username = u.username;
  creditModal.currentCredits = Number(u.credits || 0);
  creditModal.amount = 500;
  creditModal.note = '';
  creditModal.open = true;
}

async function submitCreditAdjust() {
  const num = Math.round(Number(creditModal.amount));
  if (!Number.isFinite(num) || num === 0) {
    emit('notify', { type: 'error', message: '请输入非零整数积分值（正数为充值，负数为扣减）' });
    return;
  }
  creditModal.submitting = true;
  try {
    const res = await api.adminAdjustUserCredits(creditModal.userId, {
      amount: num,
      note: creditModal.note.trim()
    });
    creditModal.open = false;
    emit('notify', {
      type: 'success',
      message: `已为「${creditModal.username}」${num > 0 ? `充值 +${num}` : `扣减 ${num}`} 积分，当前余额 ${res.balance} 积分`
    });
    loadUsers();
    if (creditModal.userId === props.currentUser.id) {
      emit('refreshUser');
    }
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '调整积分失败' });
  } finally {
    creditModal.submitting = false;
  }
}

async function deleteAdminGen(g: GenerationItem) {
  if (!confirm('确定删除这条全站生成记录及其本地文件吗？')) return;
  try {
    await api.adminDeleteGeneration(g.id);
    adminGenerations.value = adminGenerations.value.filter((x) => x.id !== g.id);
    emit('notify', { type: 'success', message: '已删除生成记录' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}

async function testProviderInline(p: Provider) {
  testingProviderId.value = p.id;
  try {
    const res = await api.testProvider(p.id);
    providerTestMsg[p.id] = { ok: true, text: res.message || '连接正常' };
    emit('notify', { type: 'success', message: res.message || '连接测试成功' });
  } catch (err: any) {
    providerTestMsg[p.id] = { ok: false, text: err.message || '连接失败' };
    emit('notify', { type: 'error', message: err.message });
  } finally {
    testingProviderId.value = null;
  }
}

async function toggleModelInline(m: StudioModel) {
  try {
    await api.updateModel(m.id, { is_enabled: !m.is_enabled });
    emit('refreshConfig');
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  }
}

async function saveSiteConfig() {
  savingSite.value = true;
  try {
    const updated = await api.adminUpdateSiteConfig({
      site_name: siteForm.site_name.trim(),
      allow_registration: siteForm.allow_registration,
      site_announcement: siteForm.site_announcement.trim(),
      require_email_verification: siteForm.require_email_verification,
      new_user_signup_credits: Math.max(0, Math.round(Number(siteForm.new_user_signup_credits) || 0))
    });
    Object.assign(siteForm, updated);
    emit('siteConfigUpdated', updated);
    emit('notify', { type: 'success', message: '网站基础配置已保存并立即生效' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message });
  } finally {
    savingSite.value = false;
  }
}

function formatDetails(obj: Record<string, any>) {
  const keys = Object.keys(obj || {});
  if (keys.length === 0) return '-';
  return keys.map((k) => `${k}: ${typeof obj[k] === 'object' ? JSON.stringify(obj[k]) : obj[k]}`).join(' · ');
}

onMounted(() => {
  loadOverview();
});
</script>

<template>
  <div class="flex flex-1 flex-col overflow-hidden bg-slate-50/70 dark:bg-[#090b10] lg:flex-row">
    <!-- Left Admin Sidebar -->
    <aside
      class="flex w-full shrink-0 flex-col justify-between border-b border-slate-200/80 bg-white p-4 dark:border-white/[0.07] dark:bg-[#0e121b] lg:w-64 lg:border-b-0 lg:border-r"
    >
      <div class="space-y-4">
        <div class="flex items-center gap-2.5 px-2">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <Shield class="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 class="text-sm font-bold text-slate-900 dark:text-white">管理员后台</h2>
            <p class="text-[10px] text-slate-500 dark:text-slate-400">RBAC 安全与运维中心</p>
          </div>
        </div>

        <nav class="flex flex-row gap-1 overflow-x-auto lg:flex-col">
          <button
            v-for="item in navItems"
            :key="item.id"
            type="button"
            @click="activeSection = item.id"
            class="flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-medium transition"
            :class="
              activeSection === item.id
                ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-400/30'
                : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-200'
            "
          >
            <span class="flex items-center gap-2">
              <component :is="item.icon" class="h-4 w-4" />
              <span>{{ item.label }}</span>
            </span>
            <span
              v-if="item.id === 'generations' && failedCount > 0"
              class="rounded-full bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-600 dark:bg-rose-500/20 dark:text-rose-300"
            >
              {{ failedCount }}
            </span>
          </button>
        </nav>
      </div>

      <div class="mt-4 border-t border-slate-200/80 pt-3 dark:border-white/[0.07]">
        <button
          type="button"
          @click="emit('backToStudio')"
          class="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
        >
          <ArrowLeft class="h-3.5 w-3.5" />
          <span>返回 AI 创作工作台</span>
        </button>
      </div>
    </aside>

    <!-- Main Admin Content -->
    <main class="flex-1 overflow-y-auto p-4 lg:p-6">
      <!-- 1. OVERVIEW -->
      <div v-if="activeSection === 'overview'" class="mx-auto max-w-6xl space-y-6">
        <div class="flex items-center justify-between">
          <div>
            <h1 class="text-lg font-bold text-slate-900 dark:text-white">系统运行总览</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400">实时查看用户规模、全站生成任务健康度与安全审计动态</p>
          </div>
          <button
            type="button"
            @click="loadOverview"
            class="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200"
          >
            <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" />
            <span>刷新数据</span>
          </button>
        </div>

        <div v-if="stats" class="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
            <div class="text-xs text-slate-500 dark:text-slate-400">注册用户总数</div>
            <div class="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{{ stats.total_users }}</div>
            <div class="mt-1 text-[11px] text-slate-500">
              活跃 {{ stats.active_users }} · 禁用 {{ stats.disabled_users }} · 管理员 {{ stats.admin_count }}
            </div>
          </div>

          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
            <div class="text-xs text-slate-500 dark:text-slate-400">全站生成任务</div>
            <div class="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{{ stats.total_generations }}</div>
            <div class="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
              成功 {{ stats.succeeded_generations }} · 运行中 {{ stats.running_generations }}
            </div>
          </div>

          <div
            @click="activeSection = 'generations'; genStatusFilter = 'failed'"
            class="cursor-pointer rounded-2xl border border-rose-200/80 bg-white p-4 shadow-xs transition hover:border-rose-300 dark:border-rose-500/25 dark:bg-[#111520]"
          >
            <div class="flex items-center justify-between text-xs text-rose-600 dark:text-rose-400">
              <span>生成失败记录</span>
              <AlertCircle class="h-4 w-4" />
            </div>
            <div class="mt-2 text-2xl font-bold text-rose-600 dark:text-rose-300">{{ stats.failed_generations }}</div>
            <div class="mt-1 text-[11px] text-slate-500">点击查看全站失败排查明细 →</div>
          </div>

          <div
            @click="activeSection = 'api'"
            class="cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition hover:border-indigo-300 dark:border-white/[0.08] dark:bg-[#111520]"
          >
            <div class="text-xs text-slate-500 dark:text-slate-400">API 渠道与模型</div>
            <div class="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
              {{ stats.provider_count }} / {{ stats.model_count }}
            </div>
            <div class="mt-1 text-[11px] text-indigo-600 dark:text-indigo-300">点击管理密钥与测试连接 →</div>
          </div>
        </div>

        <!-- Recent Audit Events -->
        <div class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
          <div class="mb-3 flex items-center justify-between">
            <h3 class="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Activity class="h-4 w-4 text-indigo-500" />
              <span>近期安全与运行日志</span>
            </h3>
            <button
              type="button"
              @click="activeSection = 'logs'"
              class="text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              查看完整日志 →
            </button>
          </div>
          <div class="divide-y divide-slate-100 dark:divide-white/[0.06]">
            <div
              v-for="log in recentLogs"
              :key="log.id"
              class="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
            >
              <div class="flex items-center gap-2">
                <span
                  class="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase"
                  :class="
                    log.level === 'security'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : log.level === 'error'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                        : log.level === 'warn'
                          ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300'
                  "
                >
                  {{ log.level }}
                </span>
                <span class="font-mono font-medium text-slate-800 dark:text-slate-200">{{ log.action }}</span>
                <span v-if="log.actor_username" class="text-slate-500">by {{ log.actor_username }}</span>
              </div>
              <span class="font-mono text-[11px] text-slate-400">{{ log.created_at }} · {{ log.ip_address }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. USER MANAGEMENT -->
      <div v-else-if="activeSection === 'users'" class="mx-auto max-w-6xl space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="text-lg font-bold text-slate-900 dark:text-white">用户与角色管理</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400">查看注册/最近登录时间、创建账号、启用/禁用、切换角色与签发重置令牌</p>
          </div>
          <button
            type="button"
            @click="createUserOpen = true"
            class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
          >
            <UserPlus class="h-3.5 w-3.5" />
            <span>创建用户</span>
          </button>
        </div>

        <!-- Search & Filter Bar -->
        <div class="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-3 dark:border-white/[0.08] dark:bg-[#111520]">
          <div class="relative flex-1 min-w-[200px]">
            <Search class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              v-model="userSearch"
              @keyup.enter="loadUsers"
              type="text"
              placeholder="搜索用户名、邮箱或昵称..."
              class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#171d2d]"
            />
          </div>
          <select
            v-model="userRoleFilter"
            @change="loadUsers"
            class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-200"
          >
            <option value="">全部角色</option>
            <option value="admin">管理员 (Admin)</option>
            <option value="user">普通用户 (User)</option>
          </select>
          <select
            v-model="userStatusFilter"
            @change="loadUsers"
            class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-200"
          >
            <option value="">全部状态</option>
            <option value="active">启用</option>
            <option value="disabled">已禁用</option>
          </select>
          <button
            type="button"
            @click="loadUsers"
            class="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            查询
          </button>
        </div>

        <!-- Users Table -->
        <div class="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] text-slate-500 dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-400">
              <tr>
                <th class="px-4 py-3 font-medium">用户信息</th>
                <th class="px-4 py-3 font-medium">角色</th>
                <th class="px-4 py-3 font-medium">状态</th>
                <th class="px-4 py-3 font-medium">积分余额</th>
                <th class="px-4 py-3 font-medium">作品数</th>
                <th class="px-4 py-3 font-medium">注册时间 / 最近登录</th>
                <th class="px-4 py-3 text-right font-medium">管理操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-white/[0.06]">
              <tr v-for="u in users" :key="u.id" class="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                <td class="px-4 py-3">
                  <div class="font-semibold text-slate-900 dark:text-white">
                    {{ u.username }}
                    <span v-if="u.id === props.currentUser.id" class="ml-1 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                      当前账号
                    </span>
                  </div>
                  <div class="text-[11px] text-slate-500 dark:text-slate-400">{{ u.email }}</div>
                </td>
                <td class="px-4 py-3">
                  <span
                    class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    :class="
                      u.role === 'admin'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300'
                    "
                  >
                    {{ u.role === 'admin' ? '管理员' : '普通用户' }}
                  </span>
                </td>
                <td class="px-4 py-3">
                  <span
                    class="rounded-full px-2 py-0.5 text-[10px] font-medium"
                    :class="
                      u.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                    "
                  >
                    {{ u.status === 'active' ? '正常启用' : '已禁用' }}
                  </span>
                </td>
                <td class="px-4 py-3">
                  <span class="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                    <Coins class="h-3 w-3" />
                    {{ (u.credits ?? 0).toLocaleString() }}
                  </span>
                </td>
                <td class="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">{{ u.generation_count }}</td>
                <td class="px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <div>注册：{{ u.created_at }}</div>
                  <div>登录：{{ u.last_login_at || '从未登录' }}</div>
                </td>
                <td class="px-4 py-3 text-right">
                  <div class="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      title="为用户充值或扣减积分"
                      @click="openCreditModal(u)"
                      class="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                    >
                      <Coins class="inline h-3 w-3" /> 充积分
                    </button>
                    <button
                      type="button"
                      title="签发一次性密码重置令牌"
                      @click="issueResetToken(u)"
                      class="rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.07]"
                    >
                      <KeyRound class="inline h-3 w-3" /> 重置令牌
                    </button>
                    <button
                      type="button"
                      :disabled="u.id === props.currentUser.id"
                      @click="toggleUserRole(u)"
                      class="rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.07]"
                    >
                      {{ u.role === 'admin' ? '降为用户' : '设为管理' }}
                    </button>
                    <button
                      type="button"
                      :disabled="u.id === props.currentUser.id"
                      @click="toggleUserStatus(u)"
                      class="rounded-lg border px-2 py-1 text-[11px] disabled:opacity-40"
                      :class="
                        u.status === 'active'
                          ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                      "
                    >
                      <UserX v-if="u.status === 'active'" class="inline h-3 w-3" />
                      <UserCheck v-else class="inline h-3 w-3" />
                      {{ u.status === 'active' ? '禁用' : '启用' }}
                    </button>
                    <button
                      type="button"
                      :disabled="u.id === props.currentUser.id"
                      @click="deleteUser(u)"
                      class="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 disabled:opacity-40 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 3. GLOBAL GENERATIONS & FAILURES -->
      <div v-else-if="activeSection === 'generations'" class="mx-auto max-w-6xl space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="text-lg font-bold text-slate-900 dark:text-white">全站生成任务与失败记录</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400">全局监控所有用户的生图/生视频任务状态及错误信息</p>
          </div>
          <div class="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-white/[0.08] dark:bg-[#111520]">
            <button
              v-for="tab in ([
                { id: 'all', label: '全部任务' },
                { id: 'failed', label: '失败记录' },
                { id: 'running', label: '运行中' },
                { id: 'succeeded', label: '已完成' }
              ] as const)"
              :key="tab.id"
              type="button"
              @click="genStatusFilter = tab.id; loadGenerations()"
              class="rounded-lg px-3 py-1 text-xs font-medium transition"
              :class="
                genStatusFilter === tab.id
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.05]'
              "
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div class="flex gap-2">
          <input
            v-model="genSearch"
            @keyup.enter="loadGenerations"
            type="text"
            placeholder="搜索提示词、模型名、错误信息或用户名..."
            class="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#111520] dark:text-slate-100"
          />
          <button
            type="button"
            @click="loadGenerations"
            class="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-400"
          >
            搜索
          </button>
        </div>

        <div class="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] text-slate-500 dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-400">
              <tr>
                <th class="px-4 py-3 font-medium">归属用户</th>
                <th class="px-4 py-3 font-medium">模式 / 模型</th>
                <th class="px-4 py-3 font-medium">提示词与错误详情</th>
                <th class="px-4 py-3 font-medium">状态</th>
                <th class="px-4 py-3 font-medium">时间</th>
                <th class="px-4 py-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-white/[0.06]">
              <tr v-for="g in adminGenerations" :key="g.id" class="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                <td class="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                  {{ g.owner_username || '历史匿名记录' }}
                </td>
                <td class="px-4 py-3">
                  <div class="font-medium text-slate-800 dark:text-slate-200">{{ g.model_name }}</div>
                  <div class="font-mono text-[10px] text-slate-400">{{ g.mode }} · {{ g.aspect_ratio }}</div>
                </td>
                <td class="max-w-md px-4 py-3">
                  <p class="line-clamp-2 text-slate-700 dark:text-slate-300">{{ g.prompt }}</p>
                  <p v-if="g.error_message" class="mt-1 rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                    错误：{{ g.error_message }}
                  </p>
                </td>
                <td class="px-4 py-3">
                  <span
                    class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    :class="
                      g.status === 'succeeded'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : g.status === 'failed'
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                          : 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300'
                    "
                  >
                    {{ g.status }}
                  </span>
                </td>
                <td class="px-4 py-3 font-mono text-[11px] text-slate-400">{{ g.created_at }}</td>
                <td class="px-4 py-3 text-right">
                  <div class="flex items-center justify-end gap-1.5">
                    <button
                      v-if="g.status === 'succeeded' && g.output_url"
                      type="button"
                      @click="emit('preview', g)"
                      class="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-white/[0.1] dark:text-slate-300"
                    >
                      <Eye class="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      @click="deleteAdminGen(g)"
                      class="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="adminGenerations.length === 0">
                <td colspan="6" class="px-4 py-10 text-center text-slate-400">暂无符合条件的生成记录</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 4. API PROVIDERS & MODELS -->
      <div v-else-if="activeSection === 'api'" class="mx-auto max-w-6xl space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="text-lg font-bold text-slate-900 dark:text-white">AI 模型与中转站 API 配置</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              API Key 采用 AES-256-GCM 加密保存在服务端，页面仅展示是否已配置，绝不回显明文密钥；普通用户完全不可见
            </p>
          </div>
          <button
            type="button"
            @click="emit('openApiSettings')"
            class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
          >
            <Plus class="h-3.5 w-3.5" />
            <span>新增 / 编辑渠道与模型</span>
          </button>
        </div>

        <!-- Providers Cards -->
        <div class="space-y-2.5">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500">中转站 API 渠道 ({{ props.providers.length }})</h3>
          <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div
              v-for="p in props.providers"
              :key="p.id"
              class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-2">
                    <span class="font-semibold text-slate-900 dark:text-white">{{ p.name }}</span>
                    <span
                      class="rounded-full px-2 py-0.5 text-[10px] font-medium"
                      :class="
                        p.has_api_key
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                      "
                    >
                      {{ p.is_builtin ? '本地演示' : p.has_api_key ? '密钥已配置' : '未配置密钥' }}
                    </span>
                  </div>
                  <p class="mt-1 truncate font-mono text-[11px] text-slate-500">{{ p.base_url }}</p>
                </div>

                <button
                  type="button"
                  :disabled="testingProviderId === p.id"
                  @click="testProviderInline(p)"
                  class="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200"
                >
                  <Loader2 v-if="testingProviderId === p.id" class="h-3.5 w-3.5 animate-spin" />
                  <Wifi v-else class="h-3.5 w-3.5" />
                  <span>测试连接</span>
                </button>
              </div>
              <div
                v-if="providerTestMsg[p.id]"
                class="mt-2.5 rounded-xl px-3 py-1.5 text-[11px]"
                :class="
                  providerTestMsg[p.id].ok
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                "
              >
                {{ providerTestMsg[p.id].text }}
              </div>
            </div>
          </div>
        </div>

        <!-- Models Table -->
        <div class="space-y-2.5">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500">AI 模型配置 ({{ props.models.length }})</h3>
          <div class="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white dark:border-white/[0.08] dark:bg-[#111520]">
            <table class="w-full text-left text-xs">
              <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] text-slate-500 dark:border-white/[0.07] dark:bg-white/[0.02]">
                <tr>
                  <th class="px-4 py-2.5">显示名称</th>
                  <th class="px-4 py-2.5">模型标识 / 协议</th>
                  <th class="px-4 py-2.5">所属渠道</th>
                  <th class="px-4 py-2.5 text-right">启用状态</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-white/[0.06]">
                <tr v-for="m in props.models" :key="m.id">
                  <td class="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{{ m.display_name }}</td>
                  <td class="px-4 py-2.5 font-mono text-[11px] text-slate-500">{{ m.model_key }} · {{ m.adapter_type }}</td>
                  <td class="px-4 py-2.5 text-slate-600 dark:text-slate-300">{{ m.provider_name }}</td>
                  <td class="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      @click="toggleModelInline(m)"
                      class="rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                      :class="
                        m.is_enabled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-white/[0.1] dark:bg-white/[0.05]'
                      "
                    >
                      {{ m.is_enabled ? '已启用' : '已停用' }}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- 5. SYSTEM & SECURITY AUDIT LOGS -->
      <div v-else-if="activeSection === 'logs'" class="mx-auto max-w-6xl space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="text-lg font-bold text-slate-900 dark:text-white">系统运行与安全审计日志</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400">记录登录失败、角色变更、账号启停、API 密钥操作与任务错误（敏感凭证自动脱敏）</p>
          </div>
          <button
            type="button"
            @click="loadLogs"
            class="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200"
          >
            <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" />
            <span>刷新</span>
          </button>
        </div>

        <div class="flex flex-wrap gap-2">
          <input
            v-model="logSearch"
            @keyup.enter="loadLogs"
            type="text"
            placeholder="搜索动作、操作人、IP 或详情..."
            class="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 dark:border-white/[0.09] dark:bg-[#111520] dark:text-slate-100"
          />
          <select
            v-model="logLevelFilter"
            @change="loadLogs"
            class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-white/[0.09] dark:bg-[#111520] dark:text-slate-200"
          >
            <option value="">全部级别</option>
            <option value="security">security (安全审计)</option>
            <option value="error">error (错误)</option>
            <option value="warn">warn (告警)</option>
            <option value="info">info (普通)</option>
          </select>
          <select
            v-model="logCategoryFilter"
            @change="loadLogs"
            class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-white/[0.09] dark:bg-[#111520] dark:text-slate-200"
          >
            <option value="">全部分类</option>
            <option value="auth">auth (身份认证)</option>
            <option value="admin">admin (后台管理)</option>
            <option value="provider">provider (API 渠道)</option>
            <option value="model">model (模型配置)</option>
            <option value="generation">generation (生成任务)</option>
          </select>
          <button
            type="button"
            @click="loadLogs"
            class="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-400"
          >
            筛选
          </button>
        </div>

        <div class="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white dark:border-white/[0.08] dark:bg-[#111520]">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] text-slate-500 dark:border-white/[0.07] dark:bg-white/[0.02]">
              <tr>
                <th class="px-4 py-2.5">时间</th>
                <th class="px-4 py-2.5">级别 / 分类</th>
                <th class="px-4 py-2.5">动作</th>
                <th class="px-4 py-2.5">操作人 / IP</th>
                <th class="px-4 py-2.5">详情</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-white/[0.06]">
              <tr v-for="l in auditLogs" :key="l.id">
                <td class="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-400">{{ l.created_at }}</td>
                <td class="whitespace-nowrap px-4 py-2.5">
                  <span
                    class="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase"
                    :class="
                      l.level === 'security'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                        : l.level === 'error'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300'
                    "
                  >
                    {{ l.level }}
                  </span>
                  <span class="ml-1.5 text-[11px] text-slate-500">{{ l.category }}</span>
                </td>
                <td class="whitespace-nowrap px-4 py-2.5 font-mono font-medium text-slate-800 dark:text-slate-200">
                  {{ l.action }}
                </td>
                <td class="whitespace-nowrap px-4 py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                  {{ l.actor_username || '-' }} · <span class="font-mono text-slate-400">{{ l.ip_address }}</span>
                </td>
                <td class="max-w-md truncate px-4 py-2.5 font-mono text-[11px] text-slate-500" :title="formatDetails(l.details)">
                  {{ formatDetails(l.details) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 6. SITE BASE CONFIG -->
      <div v-else-if="activeSection === 'site'" class="mx-auto max-w-2xl space-y-5">
        <div>
          <h1 class="text-lg font-bold text-slate-900 dark:text-white">网站基础配置</h1>
          <p class="text-xs text-slate-500 dark:text-slate-400">修改网站名称、自主注册开关与全站通知公告</p>
        </div>

        <form
          class="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]"
          @submit.prevent="saveSiteConfig"
        >
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">网站名称</label>
            <input
              v-model="siteForm.site_name"
              type="text"
              required
              maxlength="40"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">全站顶部公告（留空则不显示）</label>
            <textarea
              v-model="siteForm.site_announcement"
              rows="2"
              maxlength="300"
              placeholder="例如：系统已接入最新 Flux 与 Gemini 生图模型，欢迎体验！"
              class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">
              新用户注册默认赠送积分（1 元 = 100 积分，设为 0 则不赠送）
            </label>
            <input
              v-model.number="siteForm.new_user_signup_credits"
              type="number"
              min="0"
              max="1000000"
              step="10"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#171d2d]"
            />
          </div>

          <label class="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
            <div>
              <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">开放新用户自主注册</div>
              <div class="text-[11px] text-slate-500">关闭后登录页隐藏注册入口，仅允许管理员在后台手动创建账号</div>
            </div>
            <input v-model="siteForm.allow_registration" type="checkbox" class="h-4 w-4 accent-indigo-500" />
          </label>

          <label class="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
            <div>
              <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">要求邮箱验证（需配置 SMTP）</div>
              <div class="text-[11px] text-slate-500">
                当前 SMTP 环境变量状态：{{ siteForm.smtp_configured ? '已配置' : '未配置 (SMTP_HOST / SMTP_USER)' }}
              </div>
            </div>
            <input v-model="siteForm.require_email_verification" type="checkbox" class="h-4 w-4 accent-indigo-500" />
          </label>

          <div class="flex justify-end pt-2">
            <button
              type="submit"
              :disabled="savingSite"
              class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-60"
            >
              <Loader2 v-if="savingSite" class="h-3.5 w-3.5 animate-spin" />
              <Globe v-else class="h-3.5 w-3.5" />
              <span>保存网站配置</span>
            </button>
          </div>
        </form>
      </div>
    </main>

    <!-- Create User Modal -->
    <Teleport to="body">
      <div
        v-if="createUserOpen"
        @click.self="createUserOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-md dark:bg-black/75"
      >
        <div class="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0f131d]">
          <div class="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.08]">
            <h3 class="text-sm font-semibold text-slate-900 dark:text-white">管理员创建新用户</h3>
            <button type="button" @click="createUserOpen = false" class="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
              <X class="h-4 w-4" />
            </button>
          </div>
          <form class="space-y-3.5 p-5" @submit.prevent="handleCreateUser">
            <div class="space-y-1">
              <label class="text-xs text-slate-700 dark:text-slate-300">用户名</label>
              <input v-model="createUserForm.username" required type="text" class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#171d2d]" />
            </div>
            <div class="space-y-1">
              <label class="text-xs text-slate-700 dark:text-slate-300">邮箱</label>
              <input v-model="createUserForm.email" required type="email" class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#171d2d]" />
            </div>
            <div class="space-y-1">
              <label class="text-xs text-slate-700 dark:text-slate-300">初始强密码（8位以上，含3类字符）</label>
              <input v-model="createUserForm.password" required type="password" autocomplete="new-password" class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:bg-[#171d2d]" />
            </div>
            <div class="space-y-1">
              <label class="text-xs text-slate-700 dark:text-slate-300">角色</label>
              <select v-model="createUserForm.role" class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100">
                <option value="user">普通用户 (User)</option>
                <option value="admin">管理员 (Admin)</option>
              </select>
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" @click="createUserOpen = false" class="rounded-xl border border-slate-200 px-4 py-2 text-xs text-slate-600 dark:border-white/[0.1] dark:text-slate-300">取消</button>
              <button type="submit" :disabled="creatingUser" class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-60">
                <Loader2 v-if="creatingUser" class="h-3.5 w-3.5 animate-spin" />
                <span>确认创建</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Admin Credit Recharge / Deduction Modal -->
    <Teleport to="body">
      <div
        v-if="creditModal.open"
        @click.self="creditModal.open = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-md dark:bg-black/75"
      >
        <div class="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0f131d]">
          <div class="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.08]">
            <div class="flex items-center gap-2">
              <Coins class="h-4.5 w-4.5 text-amber-500" />
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">
                调整积分 · {{ creditModal.username }}
              </h3>
            </div>
            <button type="button" @click="creditModal.open = false" class="rounded-xl p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.08]">
              <X class="h-4 w-4" />
            </button>
          </div>
          <form class="space-y-4 p-5" @submit.prevent="submitCreditAdjust">
            <div class="flex items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs dark:border-amber-400/25 dark:bg-amber-500/10">
              <span class="text-amber-900 dark:text-amber-200">当前积分余额</span>
              <span class="font-mono text-base font-extrabold text-amber-800 dark:text-amber-300">
                {{ creditModal.currentCredits.toLocaleString() }} 积分
              </span>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">
                调整积分（正数充值，负数扣减 · 1 元 = 100 积分）
              </label>
              <input
                v-model.number="creditModal.amount"
                type="number"
                required
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold text-slate-900 outline-none focus:border-amber-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
              />
              <div class="flex flex-wrap gap-1.5 pt-1">
                <button
                  v-for="preset in [100, 500, 1000, 5000, -100]"
                  :key="preset"
                  type="button"
                  @click="creditModal.amount = preset"
                  class="rounded-lg border px-2 py-1 font-mono text-[11px] font-semibold transition"
                  :class="
                    creditModal.amount === preset
                      ? 'border-amber-500 bg-amber-500 text-slate-950'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200'
                  "
                >
                  {{ preset > 0 ? `+${preset}` : preset }}
                </button>
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">备注说明（选填）</label>
              <input
                v-model="creditModal.note"
                type="text"
                maxlength="200"
                placeholder="例如：微信转账充值 10 元（1000 积分）"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-amber-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
              />
            </div>

            <div class="flex justify-end gap-2 pt-1">
              <button
                type="button"
                @click="creditModal.open = false"
                class="rounded-xl border border-slate-200 px-4 py-2 text-xs text-slate-600 dark:border-white/[0.1] dark:text-slate-300"
              >
                取消
              </button>
              <button
                type="submit"
                :disabled="creditModal.submitting"
                class="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
              >
                <Loader2 v-if="creditModal.submitting" class="h-3.5 w-3.5 animate-spin" />
                <span>确认调整</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- One-Time Password Reset Token Modal -->
    <Teleport to="body">
      <div
        v-if="resetTokenModal.open"
        @click.self="resetTokenModal.open = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-md dark:bg-black/75"
      >
        <div class="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/[0.1] dark:bg-[#0f131d]">
          <div class="flex items-center gap-2 text-amber-600 dark:text-amber-300">
            <ShieldAlert class="h-5 w-5" />
            <h3 class="text-sm font-semibold">已为用户「{{ resetTokenModal.username }}」签发一次性重置令牌</h3>
          </div>
          <p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
            该令牌 30 分钟内单次有效，请安全发给用户，让其在登录页「忘记密码 → 使用令牌重置」中自行设置新密码。关闭窗口后将无法再次查看此令牌。
          </p>
          <div class="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.1] dark:bg-[#141926]">
            <code class="flex-1 break-all font-mono text-xs text-slate-900 dark:text-slate-100">{{ resetTokenModal.token }}</code>
            <button
              type="button"
              @click="copyResetToken"
              class="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              <Check v-if="resetTokenModal.copied" class="h-3.5 w-3.5" />
              <Copy v-else class="h-3.5 w-3.5" />
              <span>{{ resetTokenModal.copied ? '已复制' : '复制' }}</span>
            </button>
          </div>
          <div class="mt-4 flex justify-end">
            <button
              type="button"
              @click="resetTokenModal.open = false"
              class="rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white dark:bg-white/10"
            >
              我已保存，关闭
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
