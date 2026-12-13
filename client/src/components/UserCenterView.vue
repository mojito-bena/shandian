<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Calendar,
  Camera,
  Check,
  Coins,
  Cpu,
  Crown,
  Flame,
  History,
  KeyRound,
  Loader2,
  Mail,
  Receipt,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  TrendingUp,
  User as UserIcon,
  Zap
} from 'lucide-vue-next';
import { api } from '../api/client';
import { getPresetAvatar, isUploadedAvatar, PRESET_AVATARS } from '../utils/avatar';
import type {
  AuthUser,
  CreditPricingModel,
  CreditSummaryResponse,
  CreditTransaction
} from '../types';

const props = defineProps<{
  user: AuthUser;
}>();

const emit = defineEmits<{
  (e: 'updated', user: AuthUser): void;
  (e: 'backToStudio'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

type CenterTab = 'overview' | 'transactions' | 'pricing' | 'account';
const activeTab = ref<CenterTab>('overview');

// Summary & Charts
const daysWindow = ref<7 | 14 | 30>(14);
const loadingSummary = ref(false);
const summary = ref<CreditSummaryResponse | null>(null);
const hoveredDayIndex = ref<number | null>(null);

// Transactions
const txTypeFilter = ref<'all' | 'consume' | 'refund' | 'grant'>('all');
const loadingTx = ref(false);
const transactions = ref<CreditTransaction[]>([]);
const txTotal = ref(0);
const txOffset = ref(0);
const TX_PAGE_SIZE = 30;

// Pricing table
const loadingPricing = ref(false);
const pricingModels = ref<CreditPricingModel[]>([]);

// Avatar & Profile & Password forms
const avatarInputRef = ref<HTMLInputElement | null>(null);
const uploadingAvatar = ref(false);
const savingProfile = ref(false);
const savingPassword = ref(false);

const profileForm = reactive({
  display_name: props.user.display_name || '',
  email: props.user.email || '',
  bio: props.user.bio || ''
});

const pwForm = reactive({
  current_password: '',
  new_password: '',
  confirm_password: ''
});

watch(
  () => props.user,
  (u) => {
    profileForm.display_name = u.display_name || '';
    profileForm.email = u.email || '';
    profileForm.bio = u.bio || '';
  },
  { deep: true }
);

const currentPresetAvatar = computed(() => getPresetAvatar(props.user.avatar_url));
const hasUploadedAvatar = computed(() => isUploadedAvatar(props.user.avatar_url));
const avatarInitial = computed(() =>
  (props.user.display_name || props.user.username || 'U').slice(0, 1).toUpperCase()
);

const pwChecks = computed(() => {
  const pw = pwForm.new_password;
  const cats = [/[a-z]/.test(pw), /[A-Z]/.test(pw), /\d/.test(pw), /[^a-zA-Z0-9]/.test(pw)].filter(Boolean).length;
  return [
    { label: '至少 8 位', ok: pw.length >= 8 },
    { label: '含大小写/数字/符号至少 3 种', ok: cats >= 3 },
    { label: '不含空格', ok: pw.length > 0 && !/\s/.test(pw) }
  ];
});

const maxDailyCredits = computed(() => {
  const list = summary.value?.daily_usage || [];
  const maxVal = Math.max(0, ...list.map((d) => d.net_consumed));
  return maxVal > 0 ? maxVal : 10;
});

const activeDayPoint = computed(() => {
  const list = summary.value?.daily_usage || [];
  if (list.length === 0) return null;
  if (hoveredDayIndex.value !== null && list[hoveredDayIndex.value]) {
    return list[hoveredDayIndex.value];
  }
  return list[list.length - 1];
});

const successRate = computed(() => {
  const t = summary.value?.totals;
  if (!t || t.total_generations === 0) return 0;
  return Math.round((t.succeeded_generations / t.total_generations) * 100);
});

const modelBarColors = [
  'from-amber-500 to-orange-500',
  'from-indigo-500 to-violet-500',
  'from-emerald-500 to-teal-500',
  'from-sky-500 to-blue-500',
  'from-pink-500 to-rose-500',
  'from-cyan-500 to-indigo-500'
];

async function loadSummary() {
  loadingSummary.value = true;
  try {
    const res = await api.getCreditSummary(daysWindow.value);
    summary.value = res;
    if (res.balance !== props.user.credits) {
      emit('updated', { ...props.user, credits: res.balance });
    }
  } catch (err: any) {
    emit('notify', { type: 'error', message: `加载积分统计失败：${err.message}` });
  } finally {
    loadingSummary.value = false;
  }
}

async function loadTransactions(append = false) {
  loadingTx.value = true;
  try {
    const nextOffset = append ? txOffset.value + TX_PAGE_SIZE : 0;
    const res = await api.getCreditTransactions({
      type: txTypeFilter.value,
      limit: TX_PAGE_SIZE,
      offset: nextOffset
    });
    txTotal.value = res.total;
    txOffset.value = nextOffset;
    transactions.value = append ? [...transactions.value, ...res.transactions] : res.transactions;
  } catch (err: any) {
    emit('notify', { type: 'error', message: `加载积分流水失败：${err.message}` });
  } finally {
    loadingTx.value = false;
  }
}

async function loadPricing() {
  loadingPricing.value = true;
  try {
    const res = await api.getCreditPricing();
    pricingModels.value = res.models;
  } catch (err: any) {
    emit('notify', { type: 'error', message: `加载计费表失败：${err.message}` });
  } finally {
    loadingPricing.value = false;
  }
}

async function refreshAll() {
  await Promise.all([loadSummary(), loadTransactions(false), loadPricing()]);
}

watch(daysWindow, () => {
  hoveredDayIndex.value = null;
  loadSummary();
});

watch(txTypeFilter, () => {
  loadTransactions(false);
});

watch(activeTab, (tab) => {
  if (tab === 'transactions' && transactions.value.length === 0) loadTransactions(false);
  if (tab === 'pricing' && pricingModels.value.length === 0) loadPricing();
});

async function handleAvatarFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  uploadingAvatar.value = true;
  try {
    const res = await api.uploadAvatar(file);
    emit('updated', res.user);
    emit('notify', { type: 'success', message: '头像已更新！' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '头像上传失败' });
  } finally {
    uploadingAvatar.value = false;
  }
}

async function selectPresetAvatar(presetId: string) {
  uploadingAvatar.value = true;
  try {
    const res = await api.updateProfile({ avatar_url: presetId });
    emit('updated', res.user);
    emit('notify', { type: 'success', message: '已切换预设头像' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '切换头像失败' });
  } finally {
    uploadingAvatar.value = false;
  }
}

async function saveProfile() {
  savingProfile.value = true;
  try {
    const res = await api.updateProfile({
      display_name: profileForm.display_name.trim(),
      email: profileForm.email.trim(),
      bio: profileForm.bio.trim()
    });
    emit('updated', res.user);
    emit('notify', { type: 'success', message: '个人资料已更新' });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存失败' });
  } finally {
    savingProfile.value = false;
  }
}

async function savePassword() {
  savingPassword.value = true;
  try {
    const res = await api.changePassword({
      current_password: pwForm.current_password,
      new_password: pwForm.new_password,
      confirm_password: pwForm.confirm_password
    });
    pwForm.current_password = '';
    pwForm.new_password = '';
    pwForm.confirm_password = '';
    emit('notify', { type: 'success', message: res.message });
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '修改密码失败' });
  } finally {
    savingPassword.value = false;
  }
}

function txTypeMeta(type: CreditTransaction['type']) {
  if (type === 'consume') return { label: '创作消耗', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' };
  if (type === 'refund') return { label: '失败退还', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' };
  if (type === 'admin_grant') return { label: '管理员充值', cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300' };
  if (type === 'signup_bonus') return { label: '注册赠送', cls: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300' };
  return { label: '积分调减', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' };
}

function formatYuan(credits: number) {
  return (credits / 100).toFixed(2);
}

onMounted(() => {
  refreshAll();
});
</script>

<template>
  <div class="flex-1 overflow-y-auto bg-slate-50/70 p-4 dark:bg-[#090b10] lg:p-6">
    <div class="mx-auto max-w-6xl space-y-6">
      <!-- Hidden Avatar File Input -->
      <input
        ref="avatarInputRef"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        class="hidden"
        @change="handleAvatarFileChange"
      />

      <!-- Top Profile & Credits Hero Card -->
      <div
        class="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-white/[0.08] dark:bg-[#111520] lg:p-6"
      >
        <div class="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <!-- Left: User Avatar & Identity -->
          <div class="flex items-center gap-4">
            <div class="relative shrink-0">
              <button
                type="button"
                @click="avatarInputRef?.click()"
                :disabled="uploadingAvatar"
                title="点击更换头像"
                class="group relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl shadow-md ring-2 ring-amber-400/50 transition hover:scale-[1.02] dark:ring-amber-400/40"
                :class="
                  currentPresetAvatar
                    ? `bg-gradient-to-br ${currentPresetAvatar.gradient}`
                    : hasUploadedAvatar
                      ? 'bg-slate-100 dark:bg-slate-800'
                      : props.user.role === 'admin'
                        ? 'bg-gradient-to-br from-amber-500 to-orange-600'
                        : 'bg-gradient-to-br from-indigo-500 to-violet-600'
                "
              >
                <img
                  v-if="hasUploadedAvatar"
                  :src="props.user.avatar_url"
                  alt="用户头像"
                  class="h-full w-full object-cover"
                />
                <span v-else-if="currentPresetAvatar" class="text-3xl select-none">
                  {{ currentPresetAvatar.emoji }}
                </span>
                <span v-else class="text-2xl font-extrabold text-white select-none">
                  {{ avatarInitial }}
                </span>

                <!-- Hover Upload Overlay -->
                <span
                  class="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/55 text-[10px] font-semibold text-white opacity-0 transition group-hover:opacity-100"
                >
                  <Loader2 v-if="uploadingAvatar" class="h-4 w-4 animate-spin" />
                  <Camera v-else class="h-4 w-4" />
                  <span class="mt-0.5">换头像</span>
                </span>
              </button>
            </div>

            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="truncate text-xl font-extrabold text-slate-900 dark:text-white">
                  {{ props.user.display_name || props.user.username }}
                </h1>
                <span
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="
                    props.user.role === 'admin'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                  "
                >
                  <Shield v-if="props.user.role === 'admin'" class="h-3 w-3" />
                  <UserIcon v-else class="h-3 w-3" />
                  {{ props.user.role === 'admin' ? '管理员' : '普通用户' }}
                </span>
              </div>
              <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span class="font-mono">@{{ props.user.username }}</span>
                <span class="flex items-center gap-1">
                  <Mail class="h-3.5 w-3.5" />
                  {{ props.user.email }}
                </span>
                <span class="flex items-center gap-1">
                  <Calendar class="h-3.5 w-3.5" />
                  注册于 {{ (props.user.created_at || '').slice(0, 10) }}
                </span>
              </div>
              <p v-if="props.user.bio" class="max-w-lg truncate text-xs text-slate-600 dark:text-slate-300">
                {{ props.user.bio }}
              </p>
            </div>
          </div>

          <!-- Right: Prominent Credit Balance Box & Quick Back Button -->
          <div class="flex flex-wrap items-center gap-3">
            <div
              class="flex items-center gap-3.5 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-50 via-yellow-50/80 to-orange-50/70 px-5 py-3.5 shadow-xs dark:border-amber-400/30 dark:from-amber-500/15 dark:via-yellow-500/10 dark:to-orange-500/10"
            >
              <div
                class="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm"
              >
                <Coins class="h-5.5 w-5.5" />
              </div>
              <div>
                <div class="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                  <span>当前积分余额</span>
                  <span
                    v-if="props.user.role === 'admin'"
                    class="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-900 dark:text-amber-200"
                  >
                    管理员免扣
                  </span>
                </div>
                <div class="mt-0.5 flex items-baseline gap-1.5">
                  <span class="font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
                    {{ (summary?.balance ?? props.user.credits ?? 0).toLocaleString() }}
                  </span>
                  <span class="text-xs font-semibold text-amber-700 dark:text-amber-300">积分</span>
                  <span class="text-[11px] text-slate-500 dark:text-slate-400">
                    (≈ ¥{{ formatYuan(summary?.balance ?? props.user.credits ?? 0) }})
                  </span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="refreshAll"
                title="刷新个人中心数据"
                class="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loadingSummary || loadingTx }" />
                <span>刷新</span>
              </button>
              <button
                type="button"
                @click="emit('backToStudio')"
                class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-400"
              >
                <ArrowLeft class="h-3.5 w-3.5" />
                <span>返回创作</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Section Tabs -->
        <div class="mt-5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-4 dark:border-white/[0.07]">
          <button
            v-for="tab in ([
              { id: 'overview', label: '积分统计与模型爱好', icon: BarChart3 },
              { id: 'transactions', label: '历史积分流水', icon: History },
              { id: 'pricing', label: '模型计费标准 (1元=100积分)', icon: Receipt },
              { id: 'account', label: '账号、头像与修改密码', icon: KeyRound }
            ] as const)"
            :key="tab.id"
            type="button"
            @click="activeTab = tab.id"
            class="flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition"
            :class="
              activeTab === tab.id
                ? 'bg-indigo-500 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
            "
          >
            <component :is="tab.icon" class="h-3.5 w-3.5" />
            <span>{{ tab.label }}</span>
          </button>
        </div>
      </div>

      <!-- TAB 1: CREDITS ANALYTICS, DAILY TREND & MODEL PREFERENCES -->
      <div v-if="activeTab === 'overview'" class="space-y-6">
        <!-- 4 Summary KPI Cards -->
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
            <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>今日积分消耗</span>
              <Flame class="h-4 w-4 text-orange-500" />
            </div>
            <div class="mt-2 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
              {{ (summary?.totals.today_consumed || 0).toLocaleString() }}
            </div>
            <div class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              近 30 天共消耗 {{ (summary?.totals.month_consumed || 0).toLocaleString() }} 积分
            </div>
          </div>

          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
            <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>历史累计消耗</span>
              <TrendingUp class="h-4 w-4 text-amber-500" />
            </div>
            <div class="mt-2 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
              {{ (summary?.totals.total_consumed || 0).toLocaleString() }}
            </div>
            <div class="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
              失败自动退还 {{ (summary?.totals.total_refunded || 0).toLocaleString() }} 积分
            </div>
          </div>

          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
            <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>累计充值 / 获赠</span>
              <Zap class="h-4 w-4 text-indigo-500" />
            </div>
            <div class="mt-2 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
              {{ (summary?.totals.total_recharged || 0).toLocaleString() }}
            </div>
            <div class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              换算比例：1 元 = 100 积分
            </div>
          </div>

          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
            <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>个人总创作次数</span>
              <Sparkles class="h-4 w-4 text-emerald-500" />
            </div>
            <div class="mt-2 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
              {{ (summary?.totals.total_generations || 0).toLocaleString() }}
            </div>
            <div class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              成功 {{ summary?.totals.succeeded_generations || 0 }} 次 · 成功率 {{ successRate }}%
            </div>
          </div>
        </div>

        <!-- Daily Credit Usage Chart + Model Preferences ("模型爱好") -->
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <!-- LEFT 7 cols: Daily Credit Usage Bar Chart -->
          <div
            class="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] lg:col-span-7"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <BarChart3 class="h-4 w-4 text-amber-500" />
                  <span>每日积分使用情况</span>
                </h2>
                <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  按自然日统计实际净消耗积分与当日生图次数（鼠标悬停柱体查看详情）
                </p>
              </div>
              <div class="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
                <button
                  v-for="d in ([7, 14, 30] as const)"
                  :key="d"
                  type="button"
                  @click="daysWindow = d"
                  class="rounded-lg px-2.5 py-1 text-[11px] font-semibold transition"
                  :class="
                    daysWindow === d
                      ? 'bg-white text-indigo-600 shadow-2xs dark:bg-indigo-500/30 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                  "
                >
                  近 {{ d }} 天
                </button>
              </div>
            </div>

            <!-- Selected / Hovered Day Detail Strip -->
            <div
              v-if="activeDayPoint"
              class="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2 text-xs dark:border-white/[0.07] dark:bg-white/[0.03]"
            >
              <span class="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {{ activeDayPoint.date }}
              </span>
              <div class="flex flex-wrap items-center gap-4 text-[11px]">
                <span class="text-amber-700 dark:text-amber-300">
                  净消耗：<strong class="font-mono">{{ activeDayPoint.net_consumed }}</strong> 积分
                </span>
                <span class="text-indigo-700 dark:text-indigo-300">
                  生成：<strong class="font-mono">{{ activeDayPoint.generations }}</strong> 次
                </span>
                <span v-if="activeDayPoint.refunded > 0" class="text-emerald-600 dark:text-emerald-400">
                  退还：+<strong class="font-mono">{{ activeDayPoint.refunded }}</strong>
                </span>
              </div>
            </div>

            <!-- Interactive Responsive Bar Chart -->
            <div class="mt-5 flex h-52 items-end gap-1.5 border-b border-slate-200/80 pb-2 dark:border-white/[0.08]">
              <div
                v-for="(pt, idx) in summary?.daily_usage || []"
                :key="pt.date"
                @mouseenter="hoveredDayIndex = idx"
                @mouseleave="hoveredDayIndex = null"
                class="group relative flex h-full flex-1 cursor-pointer flex-col items-center justify-end"
              >
                <span
                  v-if="pt.net_consumed > 0 && (daysWindow <= 14 || hoveredDayIndex === idx)"
                  class="mb-1 font-mono text-[9px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  {{ pt.net_consumed }}
                </span>
                <div
                  class="w-full max-w-[28px] rounded-t-lg transition-all duration-200"
                  :class="
                    hoveredDayIndex === idx
                      ? 'bg-gradient-to-t from-amber-500 via-yellow-400 to-amber-300 shadow-sm'
                      : pt.net_consumed > 0
                        ? 'bg-gradient-to-t from-indigo-500/85 to-amber-400/90 group-hover:brightness-110'
                        : 'bg-slate-200/80 dark:bg-white/[0.08]'
                  "
                  :style="{
                    height: pt.net_consumed > 0 ? `${Math.max(8, Math.round((pt.net_consumed / maxDailyCredits) * 155))}px` : '4px'
                  }"
                />
              </div>
            </div>

            <!-- X-axis Date Labels -->
            <div class="mt-1.5 flex items-center justify-between gap-1 text-[10px] font-mono text-slate-400">
              <span
                v-for="(pt, idx) in summary?.daily_usage || []"
                :key="'lbl-' + pt.date"
                class="flex-1 truncate text-center"
              >
                {{
                  daysWindow === 7 || idx === 0 || idx === (summary?.daily_usage.length || 1) - 1 || idx % (daysWindow === 30 ? 5 : 2) === 0
                    ? pt.label
                    : ''
                }}
              </span>
            </div>
          </div>

          <!-- RIGHT 5 cols: Model Preferences ("模型爱好") -->
          <div
            class="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] lg:col-span-5"
          >
            <div>
              <h2 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Crown class="h-4 w-4 text-amber-500" />
                <span>我的模型爱好</span>
              </h2>
              <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                根据你的历史生图记录自动分析偏好模型、创作模式与画幅习惯
              </p>

              <!-- Favorite Model Highlight Card -->
              <div
                v-if="summary?.preferences.favorite_model"
                class="mt-4 rounded-2xl border border-amber-300/80 bg-gradient-to-br from-amber-50 via-yellow-50/70 to-white p-4 dark:border-amber-400/30 dark:from-amber-500/15 dark:via-yellow-500/10 dark:to-transparent"
              >
                <div class="flex items-center justify-between">
                  <span class="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                    <Award class="h-3 w-3" />
                    最爱模型 Top 1
                  </span>
                  <span class="font-mono text-xs font-bold text-amber-800 dark:text-amber-300">
                    占比 {{ summary.preferences.favorite_model.share_percent }}%
                  </span>
                </div>
                <div class="mt-2 text-base font-extrabold text-slate-900 dark:text-white">
                  {{ summary.preferences.favorite_model.model_name }}
                </div>
                <div class="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                  <span>调用 {{ summary.preferences.favorite_model.count }} 次</span>
                  <span>消耗 {{ summary.preferences.favorite_model.net_credits }} 积分</span>
                  <span>常用 {{ summary.preferences.favorite_model.top_resolution }}</span>
                </div>
              </div>

              <div
                v-else
                class="mt-4 rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400 dark:border-white/[0.1]"
              >
                暂无模型调用记录，去创作第一张作品即可生成你的专属模型爱好画像！
              </div>

              <!-- Habit Tags (Favorite Mode / Resolution / Aspect Ratio) -->
              <div class="mt-4 grid grid-cols-3 gap-2">
                <div class="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 text-center dark:border-white/[0.07] dark:bg-white/[0.03]">
                  <div class="text-[10px] text-slate-500 dark:text-slate-400">偏好模式</div>
                  <div class="mt-1 truncate text-xs font-bold text-slate-900 dark:text-white">
                    {{ summary?.preferences.favorite_mode?.label || '-' }}
                  </div>
                </div>
                <div class="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 text-center dark:border-white/[0.07] dark:bg-white/[0.03]">
                  <div class="text-[10px] text-slate-500 dark:text-slate-400">常用清晰度</div>
                  <div class="mt-1 font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {{ summary?.preferences.favorite_resolution || '1K' }}
                  </div>
                </div>
                <div class="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 text-center dark:border-white/[0.07] dark:bg-white/[0.03]">
                  <div class="text-[10px] text-slate-500 dark:text-slate-400">常用比例</div>
                  <div class="mt-1 font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {{ summary?.preferences.favorite_aspect_ratio || '1:1' }}
                  </div>
                </div>
              </div>

              <!-- Model Share Distribution Bars -->
              <div v-if="(summary?.model_usage.length || 0) > 0" class="mt-4 space-y-2.5">
                <div class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">各模型调用占比</div>
                <div
                  v-for="(m, idx) in (summary?.model_usage || []).slice(0, 5)"
                  :key="m.model_name"
                  class="space-y-1"
                >
                  <div class="flex items-center justify-between text-[11px]">
                    <span class="truncate font-medium text-slate-800 dark:text-slate-200">{{ m.model_name }}</span>
                    <span class="shrink-0 font-mono text-slate-500 dark:text-slate-400">
                      {{ m.count }}次 · {{ m.share_percent }}%
                    </span>
                  </div>
                  <div class="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.07]">
                    <div
                      class="h-full rounded-full bg-gradient-to-r transition-all duration-300"
                      :class="modelBarColors[idx % modelBarColors.length]"
                      :style="{ width: `${Math.max(4, m.share_percent)}%` }"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Model Usage Breakdown Table -->
        <div class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
          <div class="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5 dark:border-white/[0.07]">
            <h2 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Cpu class="h-4 w-4 text-indigo-500" />
              <span>模型使用情况明细</span>
            </h2>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">
              共使用过 {{ summary?.model_usage.length || 0 }} 款模型
            </span>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50/80 text-[11px] text-slate-500 dark:bg-white/[0.02] dark:text-slate-400">
                <tr>
                  <th class="px-5 py-3 font-medium">模型名称</th>
                  <th class="px-4 py-3 font-medium">调用次数</th>
                  <th class="px-4 py-3 font-medium">成功 / 失败</th>
                  <th class="px-4 py-3 font-medium">净消耗积分</th>
                  <th class="px-4 py-3 font-medium">均次积分</th>
                  <th class="px-4 py-3 font-medium">常用清晰度</th>
                  <th class="px-5 py-3 text-right font-medium">最近使用</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-white/[0.06]">
                <tr v-if="(summary?.model_usage.length || 0) === 0">
                  <td colspan="7" class="px-5 py-8 text-center text-slate-400">
                    还没有生成记录，使用模型创作后将自动统计在这里
                  </td>
                </tr>
                <tr
                  v-for="m in summary?.model_usage || []"
                  :key="'tbl-' + m.model_name"
                  class="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                >
                  <td class="px-5 py-3 font-semibold text-slate-900 dark:text-white">{{ m.model_name }}</td>
                  <td class="px-4 py-3 font-mono text-slate-700 dark:text-slate-200">{{ m.count }} 次</td>
                  <td class="px-4 py-3 font-mono">
                    <span class="text-emerald-600 dark:text-emerald-400">{{ m.succeeded_count }}</span>
                    <span class="mx-1 text-slate-400">/</span>
                    <span class="text-rose-500">{{ m.failed_count }}</span>
                  </td>
                  <td class="px-4 py-3 font-mono font-bold text-amber-700 dark:text-amber-300">
                    {{ m.net_credits }} 积分
                  </td>
                  <td class="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">{{ m.avg_credits }}</td>
                  <td class="px-4 py-3">
                    <span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-white/[0.08] dark:text-slate-200">
                      {{ m.top_resolution }}
                    </span>
                  </td>
                  <td class="px-5 py-3 text-right font-mono text-[11px] text-slate-400">
                    {{ (m.last_used_at || '').replace('T', ' ').slice(0, 16) || '-' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB 2: CREDIT TRANSACTIONS LEDGER -->
      <div v-else-if="activeTab === 'transactions'" class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-bold text-slate-900 dark:text-white">历史积分使用流水</h2>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              共 {{ txTotal }} 条积分变动记录，任务失败时扣除的积分会自动原路退还
            </p>
          </div>
          <div class="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-white/[0.08] dark:bg-[#111520]">
            <button
              v-for="f in ([
                { id: 'all', label: '全部记录' },
                { id: 'consume', label: '生图消耗' },
                { id: 'refund', label: '失败退还' },
                { id: 'grant', label: '充值 / 赠送' }
              ] as const)"
              :key="f.id"
              type="button"
              @click="txTypeFilter = f.id"
              class="rounded-lg px-3 py-1 text-xs font-medium transition"
              :class="
                txTypeFilter === f.id
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              "
            >
              {{ f.label }}
            </button>
          </div>
        </div>

        <div class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] text-slate-500 dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-400">
                <tr>
                  <th class="px-5 py-3 font-medium">时间</th>
                  <th class="px-4 py-3 font-medium">类型</th>
                  <th class="px-4 py-3 font-medium">关联模型 / 规格</th>
                  <th class="px-4 py-3 font-medium">说明</th>
                  <th class="px-4 py-3 text-right font-medium">积分变动</th>
                  <th class="px-5 py-3 text-right font-medium">变动后余额</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-white/[0.06]">
                <tr v-if="!loadingTx && transactions.length === 0">
                  <td colspan="6" class="px-5 py-10 text-center text-slate-400">暂无符合条件的积分流水记录</td>
                </tr>
                <tr
                  v-for="tx in transactions"
                  :key="tx.id"
                  class="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                >
                  <td class="whitespace-nowrap px-5 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {{ tx.created_at }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3">
                    <span class="rounded-full px-2 py-0.5 text-[10px] font-semibold" :class="txTypeMeta(tx.type).cls">
                      {{ txTypeMeta(tx.type).label }}
                    </span>
                  </td>
                  <td class="px-4 py-3">
                    <div v-if="tx.model_name" class="font-medium text-slate-800 dark:text-slate-200">
                      {{ tx.model_name }}
                      <span
                        v-if="tx.resolution"
                        class="ml-1 rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-white/[0.08] dark:text-slate-300"
                      >
                        {{ tx.resolution }}
                      </span>
                    </div>
                    <span v-else class="text-slate-400">-</span>
                  </td>
                  <td class="max-w-xs truncate px-4 py-3 text-slate-600 dark:text-slate-300" :title="tx.note">
                    {{ tx.note || '-' }}
                  </td>
                  <td
                    class="whitespace-nowrap px-4 py-3 text-right font-mono font-bold"
                    :class="tx.amount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'"
                  >
                    {{ tx.amount > 0 ? `+${tx.amount}` : tx.amount }}
                  </td>
                  <td class="whitespace-nowrap px-5 py-3 text-right font-mono text-slate-700 dark:text-slate-200">
                    {{ tx.balance_after.toLocaleString() }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div
            v-if="transactions.length < txTotal"
            class="border-t border-slate-100 p-3 text-center dark:border-white/[0.06]"
          >
            <button
              type="button"
              :disabled="loadingTx"
              @click="loadTransactions(true)"
              class="rounded-xl border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.05]"
            >
              {{ loadingTx ? '加载中...' : `加载更多（已显示 ${transactions.length} / ${txTotal}）` }}
            </button>
          </div>
        </div>
      </div>

      <!-- TAB 3: TRANSPARENT MODEL PRICING TABLE -->
      <div v-else-if="activeTab === 'pricing'" class="space-y-4">
        <div
          class="rounded-2xl border border-amber-200/90 bg-amber-50/75 p-4 text-xs leading-relaxed text-amber-950 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-100"
        >
          <div class="font-bold">⚡ 闪电空间积分计费说明（严格按中转站官方 API 定价 1 : 100 换算）</div>
          <p class="mt-1 opacity-90">
            换算比例为 <strong>1 元 = 100 积分</strong>（例如中转站单次计费 0.15 元，则在闪电空间消耗 15 积分）。普通用户创作时实时校验并扣除积分；若云端任务最终执行失败，系统将自动全额退还对应积分至账户余额。
          </p>
        </div>

        <div class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] text-slate-500 dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-400">
                <tr>
                  <th class="px-5 py-3 font-medium">模型名称</th>
                  <th class="px-4 py-3 font-medium">类型</th>
                  <th class="px-4 py-3 font-medium">各分辨率积分计费</th>
                  <th class="px-5 py-3 text-right font-medium">中转站参考单价</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-white/[0.06]">
                <tr v-for="m in pricingModels" :key="m.id" class="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                  <td class="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">{{ m.display_name }}</td>
                  <td class="px-4 py-3.5 text-slate-500 dark:text-slate-400">
                    {{ m.media_type === 'video' ? '视频' : '图片' }}
                  </td>
                  <td class="px-4 py-3.5">
                    <div class="flex flex-wrap gap-1.5">
                      <template v-if="Object.keys(m.pricing.byResolution || {}).length > 0">
                        <span
                          v-for="(cost, res) in m.pricing.byResolution"
                          :key="res"
                          class="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold"
                          :class="
                            cost === 0
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                          "
                        >
                          <span>{{ res }}</span>
                          <span>·</span>
                          <span>{{ cost === 0 ? '免费' : `${cost} 积分` }}</span>
                        </span>
                      </template>
                      <span
                        v-else
                        class="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                      >
                        {{ m.pricing.defaultCredits === 0 ? '免费' : `${m.pricing.defaultCredits} 积分 / ${m.pricing.unit}` }}
                      </span>
                    </div>
                  </td>
                  <td class="px-5 py-3.5 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    <span v-if="m.pricing.minCredits === 0 && m.pricing.maxCredits === 0">免费体验</span>
                    <span v-else-if="m.pricing.minCredits === m.pricing.maxCredits">
                      ¥{{ formatYuan(m.pricing.minCredits) }} / {{ m.pricing.unit }}
                    </span>
                    <span v-else>
                      ¥{{ formatYuan(m.pricing.minCredits) }} ~ ¥{{ formatYuan(m.pricing.maxCredits) }} / {{ m.pricing.unit }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB 4: ACCOUNT, AVATAR & PASSWORD SETTINGS -->
      <div v-else class="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <!-- Left 7 cols: Avatar & Profile -->
        <div class="space-y-6 lg:col-span-7">
          <!-- Avatar Picker Card -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]">
            <h3 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Camera class="h-4 w-4 text-indigo-500" />
              <span>修改个人头像</span>
            </h3>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
              支持上传本地图片（PNG / JPG / WEBP / GIF，最大 5MB）或直接选择下方精选主题头像
            </p>

            <div class="mt-4 flex flex-wrap items-center gap-4">
              <button
                type="button"
                @click="avatarInputRef?.click()"
                :disabled="uploadingAvatar"
                class="flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-400 disabled:opacity-60"
              >
                <Loader2 v-if="uploadingAvatar" class="h-3.5 w-3.5 animate-spin" />
                <Camera v-else class="h-3.5 w-3.5" />
                <span>上传本地头像</span>
              </button>

              <div class="flex flex-wrap items-center gap-2">
                <button
                  v-for="p in PRESET_AVATARS"
                  :key="p.id"
                  type="button"
                  :title="p.label"
                  @click="selectPresetAvatar(p.id)"
                  class="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-lg shadow-xs transition hover:scale-105"
                  :class="[
                    p.gradient,
                    props.user.avatar_url === p.id ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-[#111520]' : ''
                  ]"
                >
                  <span>{{ p.emoji }}</span>
                  <span
                    v-if="props.user.avatar_url === p.id"
                    class="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-white"
                  >
                    <Check class="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                </button>
              </div>
            </div>
          </div>

          <!-- Account Profile Form -->
          <form
            class="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]"
            @submit.prevent="saveProfile"
          >
            <h3 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <UserIcon class="h-4 w-4 text-indigo-500" />
              <span>账号信息与个人资料</span>
            </h3>

            <div class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/75 p-3.5 text-xs dark:border-white/[0.07] dark:bg-white/[0.03] sm:grid-cols-2">
              <div>
                <span class="text-slate-400">登录用户名：</span>
                <span class="font-mono font-semibold text-slate-800 dark:text-slate-200">{{ props.user.username }}</span>
              </div>
              <div>
                <span class="text-slate-400">账号 ID：</span>
                <span class="font-mono text-slate-700 dark:text-slate-300">{{ props.user.id }}</span>
              </div>
              <div>
                <span class="text-slate-400">注册时间：</span>
                <span class="font-mono text-slate-700 dark:text-slate-300">{{ props.user.created_at }}</span>
              </div>
              <div>
                <span class="text-slate-400">最近登录：</span>
                <span class="font-mono text-slate-700 dark:text-slate-300">{{ props.user.last_login_at || '-' }}</span>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div class="space-y-1.5">
                <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">显示昵称</label>
                <input
                  v-model="profileForm.display_name"
                  type="text"
                  maxlength="40"
                  required
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
                />
              </div>

              <div class="space-y-1.5">
                <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">绑定邮箱</label>
                <input
                  v-model="profileForm.email"
                  type="email"
                  required
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
                />
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">个人简介</label>
              <textarea
                v-model="profileForm.bio"
                rows="3"
                maxlength="200"
                placeholder="介绍一下你的创作方向或常用风格..."
                class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
              />
            </div>

            <button
              type="submit"
              :disabled="savingProfile"
              class="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-400 disabled:opacity-60"
            >
              <Loader2 v-if="savingProfile" class="h-3.5 w-3.5 animate-spin" />
              <Save v-else class="h-3.5 w-3.5" />
              <span>保存账号资料</span>
            </button>
          </form>
        </div>

        <!-- Right 5 cols: Change Password -->
        <div class="lg:col-span-5">
          <form
            class="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-[#111520]"
            @submit.prevent="savePassword"
          >
            <h3 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <KeyRound class="h-4 w-4 text-amber-500" />
              <span>修改登录密码</span>
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              修改密码后将自动吊销其他设备的旧登录会话，保障账号与积分资产安全。
            </p>

            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">当前密码</label>
              <input
                v-model="pwForm.current_password"
                type="password"
                required
                autocomplete="current-password"
                placeholder="输入当前登录密码"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
              />
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">新密码</label>
              <input
                v-model="pwForm.new_password"
                type="password"
                required
                autocomplete="new-password"
                placeholder="设置高强度新密码"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
              />
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">确认新密码</label>
              <input
                v-model="pwForm.confirm_password"
                type="password"
                required
                autocomplete="new-password"
                placeholder="再次输入新密码"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.1] dark:bg-[#141926] dark:text-white dark:focus:bg-[#171d2d]"
              />
            </div>

            <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
              <span
                v-for="c in pwChecks"
                :key="c.label"
                :class="c.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'"
              >
                {{ c.ok ? '✓' : '·' }} {{ c.label }}
              </span>
            </div>

            <button
              type="submit"
              :disabled="savingPassword"
              class="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-amber-400 disabled:opacity-60"
            >
              <Loader2 v-if="savingPassword" class="h-3.5 w-3.5 animate-spin" />
              <KeyRound v-else class="h-3.5 w-3.5" />
              <span>确认修改密码</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>
