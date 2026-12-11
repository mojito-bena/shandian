<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserPlus
} from 'lucide-vue-next';
import { api } from '../api/client';
import type { AuthUser, BootstrapState } from '../types';

const props = defineProps<{
  bootstrap: BootstrapState;
}>();

const emit = defineEmits<{
  (e: 'authenticated', user: AuthUser): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

type AuthTab = 'setup' | 'login' | 'register' | 'forgot';
const activeTab = ref<AuthTab>(props.bootstrap.initialized ? 'login' : 'setup');
const forgotSubTab = ref<'request' | 'confirm'>('request');

const submitting = ref(false);
const errorText = ref('');
const infoText = ref('');
const showPassword = ref(false);

const setupForm = reactive({
  setup_token: '',
  username: '',
  email: '',
  password: '',
  confirm_password: ''
});

const loginForm = reactive({
  identifier: '',
  password: ''
});

const registerForm = reactive({
  username: '',
  email: '',
  password: '',
  confirm_password: ''
});

const forgotForm = reactive({
  email: '',
  token: '',
  new_password: '',
  confirm_password: ''
});

watch(
  () => props.bootstrap.initialized,
  (isInit) => {
    if (!isInit) {
      activeTab.value = 'setup';
    } else if (activeTab.value === 'setup') {
      activeTab.value = 'login';
    }
  }
);

function switchTab(next: AuthTab) {
  activeTab.value = next;
  errorText.value = '';
  infoText.value = '';
  showPassword.value = false;
}

const activePasswordCandidate = computed(() => {
  if (activeTab.value === 'setup') return setupForm.password;
  if (activeTab.value === 'register') return registerForm.password;
  if (activeTab.value === 'forgot' && forgotSubTab.value === 'confirm') return forgotForm.new_password;
  return '';
});

const passwordChecks = computed(() => {
  const pw = activePasswordCandidate.value;
  const hasLower = /[a-z]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  const hasDigit = /\d/.test(pw);
  const hasSymbol = /[^a-zA-Z0-9]/.test(pw);
  const cats = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  return [
    { label: '至少 8 位字符', ok: pw.length >= 8 },
    { label: '包含大小写/数字/符号中至少 3 种', ok: cats >= 3 },
    { label: '不含空格', ok: pw.length > 0 && !/\s/.test(pw) }
  ];
});

async function handleSetupAdmin() {
  errorText.value = '';
  submitting.value = true;
  try {
    const res = await api.setupAdmin({
      setup_token: setupForm.setup_token.trim(),
      username: setupForm.username.trim(),
      email: setupForm.email.trim(),
      password: setupForm.password,
      confirm_password: setupForm.confirm_password
    });
    setupForm.password = '';
    setupForm.confirm_password = '';
    setupForm.setup_token = '';
    emit('notify', { type: 'success', message: '首个管理员账号初始化成功，初始化入口已永久关闭' });
    emit('authenticated', res.user);
  } catch (err: any) {
    errorText.value = err.message || '初始化失败';
  } finally {
    submitting.value = false;
  }
}

async function handleLogin() {
  errorText.value = '';
  submitting.value = true;
  try {
    const res = await api.login({
      identifier: loginForm.identifier.trim(),
      password: loginForm.password
    });
    loginForm.password = '';
    emit('authenticated', res.user);
  } catch (err: any) {
    errorText.value = err.message || '登录失败';
  } finally {
    submitting.value = false;
  }
}

async function handleRegister() {
  errorText.value = '';
  submitting.value = true;
  try {
    const res = await api.register({
      username: registerForm.username.trim(),
      email: registerForm.email.trim(),
      password: registerForm.password,
      confirm_password: registerForm.confirm_password
    });
    registerForm.password = '';
    registerForm.confirm_password = '';
    emit('notify', { type: 'success', message: '注册成功，欢迎来到闪电空间！' });
    emit('authenticated', res.user);
  } catch (err: any) {
    errorText.value = err.message || '注册失败';
  } finally {
    submitting.value = false;
  }
}

async function handleForgotRequest() {
  errorText.value = '';
  infoText.value = '';
  submitting.value = true;
  try {
    const res = await api.forgotPassword({ email: forgotForm.email.trim() });
    infoText.value = res.message;
  } catch (err: any) {
    errorText.value = err.message || '请求失败';
  } finally {
    submitting.value = false;
  }
}

async function handleResetConfirm() {
  errorText.value = '';
  infoText.value = '';
  submitting.value = true;
  try {
    const res = await api.resetPassword({
      token: forgotForm.token.trim(),
      new_password: forgotForm.new_password,
      confirm_password: forgotForm.confirm_password
    });
    forgotForm.token = '';
    forgotForm.new_password = '';
    forgotForm.confirm_password = '';
    emit('notify', { type: 'success', message: res.message });
    switchTab('login');
  } catch (err: any) {
    errorText.value = err.message || '重置失败';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div
    class="flex min-h-screen flex-col items-center justify-center bg-slate-50/70 px-4 py-10 transition-colors duration-200 dark:bg-[#090b10]"
  >
    <div
      class="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xl shadow-slate-900/5 dark:border-white/[0.1] dark:bg-[#10141f] dark:shadow-black/50"
    >
      <!-- Top Brand Banner -->
      <div class="border-b border-slate-100 px-7 pb-5 pt-7 text-center dark:border-white/[0.07]">
        <div
          class="mx-auto mb-3 flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200/90 dark:ring-white/15"
        >
          <img src="/logo.png" alt="Logo" class="h-full w-full object-contain" />
        </div>
        <h1 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {{ props.bootstrap.site_name || '闪电空间' }}
        </h1>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {{
            activeTab === 'setup'
              ? '首次安全初始化 · 创建系统首位管理员'
              : activeTab === 'register'
                ? '创建您的个人 AI 创作账号'
                : activeTab === 'forgot'
                  ? '安全重置登录密码'
                  : '登录以进入您的 AI 视觉创作工作台'
          }}
        </p>
      </div>

      <!-- Form Area -->
      <div class="space-y-4 p-7">
        <!-- Error Alert -->
        <div
          v-if="errorText"
          class="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ errorText }}</span>
        </div>

        <!-- Info Alert -->
        <div
          v-if="infoText"
          class="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          <CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ infoText }}</span>
        </div>

        <!-- 1. ONE-TIME FIRST ADMIN SETUP -->
        <form v-if="activeTab === 'setup'" class="space-y-3.5" @submit.prevent="handleSetupAdmin">
          <div class="rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-[11px] leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <div class="flex items-center gap-1.5 font-semibold">
              <ShieldCheck class="h-3.5 w-3.5 shrink-0" />
              <span>一次性安全初始化保护</span>
            </div>
            <p class="mt-1">
              本系统无默认管理员账号。请从服务端文件
              <code class="rounded bg-black/5 px-1 font-mono dark:bg-white/10">server/data/.setup-token</code>
              读取一次性令牌，或直接在服务端命令行运行
              <code class="rounded bg-black/5 px-1 font-mono dark:bg-white/10">npm --prefix server run init-admin</code>。
            </p>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">服务端一次性初始化令牌</label>
            <div class="relative">
              <KeyRound class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                v-model="setupForm.setup_token"
                type="password"
                required
                autocomplete="off"
                placeholder="粘贴 .setup-token 中的一次性令牌"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 font-mono text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">管理员用户名</label>
            <input
              v-model="setupForm.username"
              type="text"
              required
              autocomplete="username"
              placeholder="3-32 位字母/数字/中文"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">管理员邮箱</label>
            <input
              v-model="setupForm.email"
              type="email"
              required
              autocomplete="email"
              placeholder="admin@example.com"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">管理员密码</label>
            <div class="relative">
              <input
                v-model="setupForm.password"
                :type="showPassword ? 'text' : 'password'"
                required
                autocomplete="new-password"
                placeholder="请设置高强度密码"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3 pr-9 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
              <button
                type="button"
                @click="showPassword = !showPassword"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <EyeOff v-if="showPassword" class="h-4 w-4" />
                <Eye v-else class="h-4 w-4" />
              </button>
            </div>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">确认密码</label>
            <input
              v-model="setupForm.confirm_password"
              :type="showPassword ? 'text' : 'password'"
              required
              autocomplete="new-password"
              placeholder="再次输入管理员密码"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <!-- Password Strength Hints -->
          <div class="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-[11px]">
            <span
              v-for="c in passwordChecks"
              :key="c.label"
              :class="c.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'"
            >
              {{ c.ok ? '✓' : '·' }} {{ c.label }}
            </span>
          </div>

          <button
            type="submit"
            :disabled="submitting"
            class="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-60"
          >
            <Loader2 v-if="submitting" class="h-4 w-4 animate-spin" />
            <ShieldCheck v-else class="h-4 w-4" />
            <span>完成初始化并进入后台</span>
          </button>
        </form>

        <!-- 2. LOGIN FORM -->
        <form v-else-if="activeTab === 'login'" class="space-y-4" @submit.prevent="handleLogin">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">用户名或邮箱</label>
            <div class="relative">
              <User class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                v-model="loginForm.identifier"
                type="text"
                required
                autocomplete="username"
                placeholder="输入用户名或注册邮箱"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-medium text-slate-700 dark:text-slate-300">密码</label>
              <button
                type="button"
                @click="switchTab('forgot')"
                class="text-[11px] font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
              >
                忘记密码？
              </button>
            </div>
            <div class="relative">
              <Lock class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                v-model="loginForm.password"
                :type="showPassword ? 'text' : 'password'"
                required
                autocomplete="current-password"
                placeholder="输入登录密码"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-9 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
              <button
                type="button"
                @click="showPassword = !showPassword"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <EyeOff v-if="showPassword" class="h-4 w-4" />
                <Eye v-else class="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            type="submit"
            :disabled="submitting"
            class="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-60"
          >
            <Loader2 v-if="submitting" class="h-4 w-4 animate-spin" />
            <span>立即登录</span>
          </button>

          <div
            v-if="props.bootstrap.allow_registration"
            class="pt-1 text-center text-xs text-slate-500 dark:text-slate-400"
          >
            还没有账号？
            <button
              type="button"
              @click="switchTab('register')"
              class="font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              立即注册
            </button>
          </div>
          <p v-else class="pt-1 text-center text-[11px] text-slate-400 dark:text-slate-500">
            当前站点未开放自主注册，如需账号请联系管理员创建
          </p>
        </form>

        <!-- 3. REGISTER FORM -->
        <form v-else-if="activeTab === 'register'" class="space-y-3.5" @submit.prevent="handleRegister">
          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">用户名</label>
            <div class="relative">
              <User class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                v-model="registerForm.username"
                type="text"
                required
                autocomplete="username"
                placeholder="3-32 位中英文、数字或下划线"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">邮箱</label>
            <div class="relative">
              <Mail class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                v-model="registerForm.email"
                type="email"
                required
                autocomplete="email"
                placeholder="name@example.com"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">设置密码</label>
            <div class="relative">
              <Lock class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                v-model="registerForm.password"
                :type="showPassword ? 'text' : 'password'"
                required
                autocomplete="new-password"
                placeholder="至少 8 位，需含大小写/数字/符号中至少 3 种"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-9 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
              <button
                type="button"
                @click="showPassword = !showPassword"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <EyeOff v-if="showPassword" class="h-4 w-4" />
                <Eye v-else class="h-4 w-4" />
              </button>
            </div>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">确认密码</label>
            <input
              v-model="registerForm.confirm_password"
              :type="showPassword ? 'text' : 'password'"
              required
              autocomplete="new-password"
              placeholder="再次输入密码"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
            <span
              v-for="c in passwordChecks"
              :key="c.label"
              :class="c.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'"
            >
              {{ c.ok ? '✓' : '·' }} {{ c.label }}
            </span>
          </div>

          <p
            v-if="props.bootstrap.require_email_verification"
            class="text-[11px] text-slate-500 dark:text-slate-400"
          >
            {{
              props.bootstrap.smtp_configured
                ? '注册后系统将向您的邮箱发送验证邮件。'
                : '站点已开启邮箱验证标记（当前未配置 SMTP 服务，将自动激活账号）。'
            }}
          </p>

          <button
            type="submit"
            :disabled="submitting"
            class="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-60"
          >
            <Loader2 v-if="submitting" class="h-4 w-4 animate-spin" />
            <UserPlus v-else class="h-4 w-4" />
            <span>注册普通用户账号</span>
          </button>

          <div class="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
            已有账号？
            <button
              type="button"
              @click="switchTab('login')"
              class="font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              返回登录
            </button>
          </div>
        </form>

        <!-- 4. FORGOT / RESET PASSWORD -->
        <div v-else class="space-y-4">
          <div class="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-white/[0.08] dark:bg-[#0b0e16]">
            <button
              type="button"
              @click="forgotSubTab = 'request'; errorText = ''; infoText = ''"
              class="rounded-lg py-1.5 text-xs font-medium transition"
              :class="
                forgotSubTab === 'request'
                  ? 'bg-white text-indigo-600 shadow-xs dark:bg-indigo-500/20 dark:text-indigo-200'
                  : 'text-slate-500 dark:text-slate-400'
              "
            >
              1. 申请重置
            </button>
            <button
              type="button"
              @click="forgotSubTab = 'confirm'; errorText = ''; infoText = ''"
              class="rounded-lg py-1.5 text-xs font-medium transition"
              :class="
                forgotSubTab === 'confirm'
                  ? 'bg-white text-indigo-600 shadow-xs dark:bg-indigo-500/20 dark:text-indigo-200'
                  : 'text-slate-500 dark:text-slate-400'
              "
            >
              2. 使用令牌重置
            </button>
          </div>

          <form v-if="forgotSubTab === 'request'" class="space-y-3.5" @submit.prevent="handleForgotRequest">
            <p class="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              系统采用不可逆 Argon2id 哈希存储密码，不会也无法返回原密码。提交邮箱后可申请一次性重置令牌（或联系管理员在后台签发）。
            </p>
            <div class="space-y-1">
              <label class="text-xs font-medium text-slate-700 dark:text-slate-300">注册邮箱</label>
              <input
                v-model="forgotForm.email"
                type="email"
                required
                placeholder="输入注册邮箱"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
            <button
              type="submit"
              :disabled="submitting"
              class="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
            >
              <Loader2 v-if="submitting" class="h-4 w-4 animate-spin" />
              <span>提交重置申请</span>
            </button>
          </form>

          <form v-else class="space-y-3" @submit.prevent="handleResetConfirm">
            <div class="space-y-1">
              <label class="text-xs font-medium text-slate-700 dark:text-slate-300">一次性重置令牌</label>
              <input
                v-model="forgotForm.token"
                type="text"
                required
                autocomplete="off"
                placeholder="输入管理员签发或邮件收到的重置令牌"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium text-slate-700 dark:text-slate-300">新密码</label>
              <input
                v-model="forgotForm.new_password"
                :type="showPassword ? 'text' : 'password'"
                required
                autocomplete="new-password"
                placeholder="至少 8 位且符合复杂度要求"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium text-slate-700 dark:text-slate-300">确认新密码</label>
              <input
                v-model="forgotForm.confirm_password"
                :type="showPassword ? 'text' : 'password'"
                required
                autocomplete="new-password"
                placeholder="再次输入新密码"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
              />
            </div>
            <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
              <span
                v-for="c in passwordChecks"
                :key="c.label"
                :class="c.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'"
              >
                {{ c.ok ? '✓' : '·' }} {{ c.label }}
              </span>
            </div>
            <button
              type="submit"
              :disabled="submitting"
              class="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
            >
              <Loader2 v-if="submitting" class="h-4 w-4 animate-spin" />
              <span>确认重置密码</span>
            </button>
          </form>

          <div class="text-center text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              @click="switchTab('login')"
              class="font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              返回登录
            </button>
          </div>
        </div>
      </div>
    </div>

    <p class="mt-5 text-[11px] text-slate-400 dark:text-slate-500">
      密码经 Argon2id 不可逆加密保护 · HttpOnly 安全会话隔离
    </p>
  </div>
</template>
