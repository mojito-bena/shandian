<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  User,
  UserPlus,
  Zap
} from 'lucide-vue-next';
import { api } from '../api/client';
import { useTheme, type StudioTheme } from '../composables/useTheme';
import type { AuthUser, BootstrapState } from '../types';

const props = defineProps<{
  bootstrap: BootstrapState;
  initialTab?: 'login' | 'register';
  showBackHome?: boolean;
}>();

const emit = defineEmits<{
  (e: 'authenticated', user: AuthUser): void;
  (e: 'backHome'): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const { theme, setTheme } = useTheme();
const isDark = computed(() => theme.value === 'moonshadow');
const isDaylight = computed(() => theme.value === 'daylight');

const themeButtons: { id: StudioTheme; label: string; icon: any }[] = [
  { id: 'lightning', label: '电力', icon: Zap },
  { id: 'moonshadow', label: '月影', icon: Moon },
  { id: 'daylight', label: '日光', icon: Sun }
];

type AuthTab = 'setup' | 'login' | 'register' | 'forgot';
const activeTab = ref<AuthTab>(
  props.bootstrap.initialized
    ? props.initialTab === 'register' && props.bootstrap.allow_registration
      ? 'register'
      : 'login'
    : 'setup'
);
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

watch(
  () => props.initialTab,
  (tab) => {
    if (!props.bootstrap.initialized) return;
    if (tab === 'register' && props.bootstrap.allow_registration) {
      switchTab('register');
    } else if (tab === 'login') {
      switchTab('login');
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
  <!-- Floating Glass Portal Auth Layout with Dot-Grid Backdrop & Pikachu Day-Night Window -->
  <div
    class="studio-os-backdrop relative flex min-h-screen w-full flex-col overflow-x-hidden transition-colors duration-200"
    :class="
      isDark
        ? 'bg-[#070a12] text-slate-100'
        : isDaylight
          ? 'bg-[#eef6f3] text-slate-900'
          : 'bg-[#f5f3ec] text-slate-900'
    "
  >
    <div class="studio-dot-canvas pointer-events-none fixed inset-0 z-0 opacity-70" />

    <!-- Floating Capsule Top Header Bar -->
    <div class="relative z-10 mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6 lg:px-8">
      <div
        class="flex h-14 items-center justify-between rounded-full border px-4 shadow-sm backdrop-blur-xl sm:px-5"
        :class="
          isDark
            ? 'border-white/[0.1] bg-[#0e1320]/85'
            : isDaylight
              ? 'border-emerald-200/80 bg-white/90'
              : 'border-amber-200/85 bg-white/90'
        "
      >
        <div class="flex items-center gap-2.5">
          <div
            class="flex h-8.5 w-8.5 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 shadow-2xs ring-1"
            :class="isDark ? 'ring-white/20' : isDaylight ? 'ring-emerald-200' : 'ring-amber-300'"
          >
            <img src="/logo.png" alt="Logo" class="h-full w-full object-contain" />
          </div>
          <span class="text-sm font-extrabold tracking-tight sm:text-base" :class="isDark ? 'text-white' : 'text-slate-900'">
            {{ props.bootstrap.site_name || '闪电空间' }}
          </span>
        </div>

        <div class="flex items-center gap-2.5">
          <!-- Compact Theme Switcher -->
          <div
            class="hidden items-center gap-0.5 rounded-full border p-1 sm:flex"
            :class="
              isDark
                ? 'border-white/[0.1] bg-white/[0.04]'
                : isDaylight
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-amber-200 bg-amber-50/70'
            "
          >
            <button
              v-for="t in themeButtons"
              :key="t.id"
              type="button"
              @click="setTheme(t.id)"
              class="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition"
              :class="
                theme === t.id
                  ? isDark
                    ? 'bg-indigo-500 text-white'
                    : isDaylight
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-slate-950'
                  : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              "
            >
              <component :is="t.icon" class="h-3 w-3" />
              <span>{{ t.label }}</span>
            </button>
          </div>

          <button
            v-if="props.showBackHome"
            type="button"
            @click="emit('backHome')"
            class="flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition"
            :class="
              isDark
                ? 'border-white/[0.12] bg-white/[0.05] text-slate-200 hover:bg-white/[0.1] hover:text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-950'
            "
          >
            <ArrowLeft class="h-3.5 w-3.5" />
            <span>返回首页</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Centered Unified Dual-Pane Floating Portal Card -->
    <main class="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div
        class="grid w-full grid-cols-1 items-center gap-8 rounded-[34px] border p-4 shadow-2xl backdrop-blur-2xl sm:p-6 lg:grid-cols-12 lg:gap-10 lg:p-6"
        :class="
          isDark
            ? 'border-white/[0.1] bg-[#0d121f]/88 shadow-black/60'
            : isDaylight
              ? 'border-emerald-200/80 bg-white/92 shadow-emerald-950/8'
              : 'border-amber-200/85 bg-white/94 shadow-amber-950/8'
        "
      >
        <!-- LEFT COLUMN: Enlarged Animated Day -> Sunset -> Night -> Dawn -> Day Pikachu Walking Scene -->
        <div class="hidden lg:col-span-7 lg:block">
          <div
            class="pika-world relative flex min-h-[550px] flex-col justify-between overflow-hidden rounded-3xl border shadow-2xl transition-colors"
            :class="
              isDark
                ? 'border-white/[0.12] shadow-black/50'
                : isDaylight
                  ? 'border-emerald-200/90 shadow-emerald-900/12'
                  : 'border-amber-300/80 shadow-amber-900/12'
            "
          >
            <!-- 1. Cross-fading Sky Layers (Day -> Sunset -> Night -> Dawn -> Day, 24s smooth loop) -->
            <div class="sky-layer sky-day pointer-events-none absolute inset-0" />
            <div class="sky-layer sky-sunset pointer-events-none absolute inset-0" />
            <div class="sky-layer sky-night pointer-events-none absolute inset-0" />
            <div class="sky-layer sky-dawn pointer-events-none absolute inset-0" />

            <!-- 2. Twinkling Starfield (visible at Night) -->
            <svg
              class="stars-layer pointer-events-none absolute inset-x-0 top-0 h-[58%] w-full"
              viewBox="0 0 600 320"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <circle class="star-twinkle-a" cx="52" cy="46" r="1.8" fill="#fef9c3" />
              <circle class="star-twinkle-b" cx="118" cy="28" r="1.4" fill="#ffffff" />
              <circle class="star-twinkle-c" cx="176" cy="76" r="2.2" fill="#e0f2fe" />
              <circle class="star-twinkle-a" cx="235" cy="36" r="1.5" fill="#ffffff" />
              <circle class="star-twinkle-b" cx="294" cy="64" r="2.0" fill="#fef08a" />
              <circle class="star-twinkle-c" cx="352" cy="26" r="1.6" fill="#ffffff" />
              <circle class="star-twinkle-a" cx="416" cy="58" r="2.3" fill="#fde68a" />
              <circle class="star-twinkle-b" cx="478" cy="34" r="1.4" fill="#e0f2fe" />
              <circle class="star-twinkle-c" cx="542" cy="72" r="2.0" fill="#ffffff" />
              <circle class="star-twinkle-b" cx="84" cy="118" r="1.3" fill="#ffffff" />
              <circle class="star-twinkle-a" cx="154" cy="134" r="1.7" fill="#fef9c3" />
              <circle class="star-twinkle-c" cx="268" cy="112" r="1.4" fill="#e0f2fe" />
              <circle class="star-twinkle-a" cx="384" cy="126" r="1.8" fill="#ffffff" />
              <circle class="star-twinkle-b" cx="496" cy="108" r="1.5" fill="#fef08a" />
              <circle class="star-twinkle-c" cx="564" cy="144" r="1.3" fill="#ffffff" />
              <!-- Sparkling 4-point star -->
              <path class="star-twinkle-a" d="M320 96l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#fef08a" />
              <path class="star-twinkle-b" d="M132 78l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#e0f2fe" />
            </svg>

            <!-- 3. Celestial Bodies: Glowing Sun (Day) & Luminous Crescent Moon (Night) -->
            <div class="sun-orb pointer-events-none absolute left-1/2 top-[22%] z-[2]">
              <div class="relative flex items-center justify-center">
                <div class="absolute h-36 w-36 rounded-full bg-amber-300/35 blur-2xl" />
                <div class="h-16 w-16 rounded-full bg-gradient-to-br from-yellow-100 via-amber-300 to-orange-400 shadow-[0_0_40px_rgba(253,224,71,0.95)] ring-4 ring-yellow-200/40" />
              </div>
            </div>

            <div class="moon-orb pointer-events-none absolute left-1/2 top-[20%] z-[2]">
              <div class="relative flex items-center justify-center">
                <div class="absolute h-32 w-32 rounded-full bg-indigo-200/25 blur-2xl" />
                <svg class="h-16 w-16 drop-shadow-[0_0_24px_rgba(254,249,195,0.85)]" viewBox="0 0 64 64" fill="none">
                  <path
                    d="M42.5 11.2A22 22 0 1 0 53.8 43.6 18 18 0 0 1 42.5 11.2Z"
                    fill="#fef9c3"
                  />
                </svg>
              </div>
            </div>

            <!-- 4. Drifting Clouds Layer (scrolls LEFT -> RIGHT to match Pikachu walking LEFT) -->
            <div class="clouds-wrap pointer-events-none absolute inset-x-0 top-[10%] z-[3] h-32 overflow-hidden">
              <div class="clouds-track flex h-full w-[200%]">
                <svg
                  v-for="tile in 2"
                  :key="'cloud-' + tile"
                  class="h-full w-1/2 shrink-0"
                  viewBox="0 0 600 130"
                  fill="none"
                  preserveAspectRatio="none"
                >
                  <g class="cloud-shape" fill="#ffffff" opacity="0.88">
                    <path d="M50 72a20 20 0 0 1 18-20 26 26 0 0 1 48-6 18 18 0 0 1 28 16 14 14 0 0 1 2 28H64a18 18 0 0 1-14-18z" />
                    <path d="M268 48a16 16 0 0 1 15-16 22 22 0 0 1 40-4 15 15 0 0 1 23 13 12 12 0 0 1 1 23H280a14 14 0 0 1-12-16z" opacity="0.78" />
                    <path d="M446 82a18 18 0 0 1 17-18 24 24 0 0 1 45-5 16 16 0 0 1 24 14 12 12 0 0 1 2 24H460a15 15 0 0 1-14-15z" opacity="0.82" />
                  </g>
                </svg>
              </div>
            </div>

            <!-- 5. Far Rolling Hills Parallax (LEFT -> RIGHT) -->
            <div class="pointer-events-none absolute inset-x-0 bottom-[26%] z-[4] h-36 overflow-hidden">
              <div class="hills-far-track flex h-full w-[200%]">
                <svg
                  v-for="tile in 2"
                  :key="'far-' + tile"
                  class="h-full w-1/2 shrink-0"
                  viewBox="0 0 600 150"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M0 150V92Q75 34 155 78T320 68T485 82T600 92V150Z"
                    fill="#5eead4"
                    opacity="0.52"
                  />
                  <path
                    d="M0 150V106Q95 54 205 94T425 84T600 106V150Z"
                    fill="#34d399"
                    opacity="0.65"
                  />
                </svg>
              </div>
            </div>

            <!-- 6. Midground Hills + Stylized Trees + Night-Glowing Streetlamps (LEFT -> RIGHT) -->
            <div class="pointer-events-none absolute inset-x-0 bottom-[16%] z-[5] h-48 overflow-hidden">
              <div class="hills-mid-track flex h-full w-[200%]">
                <svg
                  v-for="tile in 2"
                  :key="'mid-' + tile"
                  class="h-full w-1/2 shrink-0"
                  viewBox="0 0 600 200"
                  preserveAspectRatio="none"
                >
                  <!-- Lush Meadow Hill -->
                  <path
                    d="M0 200V128Q110 86 230 122T470 118T600 128V200Z"
                    fill="#22c55e"
                  />
                  <path
                    d="M0 200V146Q150 116 300 144T600 146V200Z"
                    fill="#16a34a"
                  />

                  <!-- Tree 1 -->
                  <g transform="translate(88, 72)">
                    <rect x="14" y="42" width="7" height="24" rx="2" fill="#78350f" />
                    <circle cx="18" cy="30" r="20" fill="#15803d" />
                    <circle cx="12" cy="24" r="14" fill="#22c55e" />
                  </g>

                  <!-- Cozy Streetlamp 1 (lights up warmly at Night!) -->
                  <g transform="translate(210, 62)">
                    <polygon class="lamp-cone" points="10,20 -18,98 38,98" fill="#fde047" />
                    <rect x="8" y="18" width="4" height="68" rx="1.5" fill="#334155" />
                    <path d="M2 18h16l-3-7H5l-3 7z" fill="#1e293b" />
                    <circle class="lamp-bulb" cx="10" cy="21" r="5" fill="#fef08a" />
                  </g>

                  <!-- Pine Tree Cluster -->
                  <g transform="translate(330, 66)">
                    <rect x="15" y="48" width="6" height="22" rx="2" fill="#78350f" />
                    <polygon points="18,6 2,40 34,40" fill="#15803d" />
                    <polygon points="18,22 0,56 36,56" fill="#166534" />
                  </g>

                  <!-- Tree 3 -->
                  <g transform="translate(425, 78)">
                    <rect x="12" y="36" width="6" height="22" rx="2" fill="#78350f" />
                    <circle cx="15" cy="26" r="17" fill="#16a34a" />
                    <circle cx="20" cy="22" r="12" fill="#4ade80" />
                  </g>

                  <!-- Cozy Streetlamp 2 -->
                  <g transform="translate(525, 64)">
                    <polygon class="lamp-cone" points="10,20 -18,98 38,98" fill="#fde047" />
                    <rect x="8" y="18" width="4" height="68" rx="1.5" fill="#334155" />
                    <path d="M2 18h16l-3-7H5l-3 7z" fill="#1e293b" />
                    <circle class="lamp-bulb" cx="10" cy="21" r="5" fill="#fef08a" />
                  </g>
                </svg>
              </div>
            </div>

            <!-- 7. Foreground Walking Trail + Scrolling Grass & Stepping Stones (LEFT -> RIGHT) -->
            <div class="pointer-events-none absolute inset-x-0 bottom-0 z-[6] h-[22%] overflow-hidden">
              <div class="h-full w-full bg-gradient-to-b from-[#d9b88c] via-[#c79e6c] to-[#9b764d]" />
              <!-- Top Grass Rim -->
              <div class="absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-[#15803d] to-[#16a34a]/70" />
              <!-- Scrolling Pebbles, Grass Blades & Trail Details -->
              <div class="ground-track absolute inset-0 flex w-[200%]">
                <svg
                  v-for="tile in 2"
                  :key="'road-' + tile"
                  class="h-full w-1/2 shrink-0"
                  viewBox="0 0 600 120"
                  preserveAspectRatio="none"
                >
                  <!-- Trail dashes / stones -->
                  <ellipse cx="48" cy="46" rx="18" ry="5" fill="#b48a5a" opacity="0.7" />
                  <ellipse cx="142" cy="72" rx="14" ry="4" fill="#a87d4e" opacity="0.65" />
                  <ellipse cx="226" cy="38" rx="22" ry="5.5" fill="#e5c89f" opacity="0.55" />
                  <ellipse cx="328" cy="64" rx="16" ry="4.5" fill="#b48a5a" opacity="0.7" />
                  <ellipse cx="436" cy="42" rx="20" ry="5" fill="#e5c89f" opacity="0.5" />
                  <ellipse cx="534" cy="74" rx="15" ry="4" fill="#a87d4e" opacity="0.65" />
                  <!-- Tiny roadside grass tufts & wildflowers -->
                  <path d="M78 18l-4-10 6 7 3-11 2 11 5-6-4 9z" fill="#15803d" />
                  <circle cx="80" cy="8" r="2.5" fill="#fef08a" />
                  <path d="M276 18l-3-9 5 6 2-10 3 10 4-6-3 9z" fill="#15803d" />
                  <circle cx="278" cy="8" r="2.5" fill="#fda4af" />
                  <path d="M474 18l-4-10 6 7 3-11 2 11 5-6-4 9z" fill="#15803d" />
                  <circle cx="477" cy="9" r="2.5" fill="#ffffff" />
                </svg>
              </div>
            </div>

            <!-- 8. Atmospheric Sunset/Night Lighting Veil Over Landscape -->
            <div class="landscape-sunset-tint pointer-events-none absolute inset-0 z-[7]" />
            <div class="landscape-night-tint pointer-events-none absolute inset-0 z-[7]" />

            <!-- 9. Glowing Night Fireflies -->
            <div class="fireflies-layer pointer-events-none absolute inset-0 z-[8]">
              <span class="firefly ff-1" />
              <span class="firefly ff-2" />
              <span class="firefly ff-3" />
              <span class="firefly ff-4" />
              <span class="firefly ff-5" />
            </div>

            <!-- Top-Right Subtle Ambient Tag (top-left time pill removed) -->
            <div class="relative z-20 flex items-center justify-end p-6">
              <span class="rounded-full border border-white/20 bg-slate-950/30 px-3 py-1 text-[11px] font-medium text-white/90 backdrop-blur-md">
                24h 灵感不打烊
              </span>
            </div>

            <!-- Center-Bottom Walking Pikachu Character on the Trail -->
            <div class="relative z-20 flex flex-1 flex-col items-center justify-end pb-7">
              <div class="relative flex flex-col items-center">
                <!-- Warm cozy lantern glow around Pikachu during Night -->
                <div class="pika-night-halo pointer-events-none absolute bottom-6 h-56 w-56 rounded-full bg-amber-300/35 blur-2xl" />

                <!-- Enlarged Strolling Pikachu GIF -->
                <img
                  src="/login-mascot.gif?v=stroll"
                  alt="皮卡丘散步动画"
                  class="relative z-20 h-64 w-64 select-none object-contain drop-shadow-[0_10px_14px_rgba(15,23,42,0.28)] xl:h-72 xl:w-72"
                />

                <!-- Dynamic Ground Contact Shadow Synced to Stroll Cadence -->
                <div class="pika-step-shadow relative z-10 -mt-5 h-4 w-36 rounded-full bg-slate-950/35 blur-[3px]" />
              </div>
            </div>

            <!-- Frosted Bottom-Left Code Caption (crisp in both Day and Night) -->
            <div class="relative z-20 px-6 pb-5">
              <div class="inline-block rounded-2xl border border-white/20 bg-slate-950/45 px-4 py-2.5 font-mono text-xs leading-relaxed text-white shadow-lg backdrop-blur-md">
                <div class="text-slate-300">lightning-space.ts</div>
                <div class="mt-0.5">
                  <span class="text-slate-300">const </span>
                  <span class="text-amber-300">tools</span>
                  <span class="text-slate-300"> = [</span>
                  <span class="text-emerald-200">'image', 'ecom', 'material'</span>
                  <span class="text-slate-300">];</span>
                </div>
                <div>
                  <span class="text-slate-300">const </span>
                  <span class="text-amber-300">slogan</span>
                  <span class="text-slate-300"> = </span>
                  <span class="text-yellow-200">'像闪电般丝滑'</span>
                  <span class="text-slate-300">;</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- RIGHT COLUMN: Elevated Minimalist Login / Register Workbench -->
        <div class="mx-auto w-full max-w-lg lg:col-span-5 lg:mx-0 lg:px-3">
          <!-- Mobile Pikachu Day-Night Preview Banner -->
          <div class="pika-world relative mb-6 flex h-44 items-center justify-center overflow-hidden rounded-2xl border border-white/15 shadow-md lg:hidden">
            <div class="sky-layer sky-day pointer-events-none absolute inset-0" />
            <div class="sky-layer sky-sunset pointer-events-none absolute inset-0" />
            <div class="sky-layer sky-night pointer-events-none absolute inset-0" />
            <div class="sky-layer sky-dawn pointer-events-none absolute inset-0" />
            <div class="pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-b from-[#16a34a] via-[#c79e6c] to-[#9b764d]" />
            <img src="/login-mascot.gif?v=stroll" alt="皮卡丘散步动画" class="relative z-10 h-32 w-32 object-contain" />
          </div>

          <!-- Quick Segmented Login / Register Switcher Pill -->
          <div
            v-if="props.bootstrap.initialized && props.bootstrap.allow_registration && (activeTab === 'login' || activeTab === 'register')"
            class="mb-6 inline-flex rounded-full border p-1 text-xs font-bold"
            :class="
              isDark
                ? 'border-white/[0.1] bg-white/[0.04]'
                : 'border-slate-200 bg-slate-100/85'
            "
          >
            <button
              type="button"
              @click="switchTab('login')"
              class="rounded-full px-4 py-1.5 transition"
              :class="
                activeTab === 'login'
                  ? isDark
                    ? 'bg-indigo-500 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : 'opacity-65 hover:opacity-100'
              "
            >
              账号登录
            </button>
            <button
              type="button"
              @click="switchTab('register')"
              class="rounded-full px-4 py-1.5 transition"
              :class="
                activeTab === 'register'
                  ? isDark
                    ? 'bg-indigo-500 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : 'opacity-65 hover:opacity-100'
              "
            >
              注册新账号
            </button>
          </div>

          <div class="mb-6">
            <h1
              class="text-3xl font-extrabold tracking-tight sm:text-[36px]"
              :class="isDark ? 'text-white' : 'text-slate-900'"
            >
              {{
                activeTab === 'setup'
                  ? '初始化管理员'
                  : activeTab === 'register'
                    ? '创建创作账号'
                    : activeTab === 'forgot'
                      ? '重置登录密码'
                      : '登录工作台'
              }}
            </h1>
            <p class="mt-2.5 text-sm" :class="isDark ? 'text-slate-400' : 'text-slate-600'">
              {{
                activeTab === 'setup'
                  ? '首次安全初始化 · 创建系统首位管理员'
                  : activeTab === 'register'
                    ? '加入闪电空间，体验丝滑 AI 视觉创作'
                    : activeTab === 'forgot'
                      ? '通过安全重置令牌恢复账号访问'
                      : '闪电空间，让创作可以像闪电般丝滑'
              }}
            </p>
          </div>

          <!-- Form Area -->
          <div class="space-y-5">
            <!-- Error Alert -->
            <div
              v-if="errorText"
              class="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
              <span>{{ errorText }}</span>
            </div>

            <!-- Info Alert -->
            <div
              v-if="infoText"
              class="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0" />
              <span>{{ infoText }}</span>
            </div>

            <!-- 1. ONE-TIME FIRST ADMIN SETUP -->
            <form v-if="activeTab === 'setup'" class="space-y-4" @submit.prevent="handleSetupAdmin">
              <div class="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-100">
                <div class="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck class="h-4 w-4 shrink-0" />
                  <span>一次性安全初始化保护</span>
                </div>
                <p class="mt-1">
                  请从服务端文件
                  <code class="rounded bg-black/5 px-1 font-mono dark:bg-white/10">server/data/.setup-token</code>
                  读取一次性令牌，或运行
                  <code class="rounded bg-black/5 px-1 font-mono dark:bg-white/10">npm.cmd --prefix server run init-admin</code>。
                </p>
              </div>

              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">服务端一次性初始化令牌</label>
                <div class="relative">
                  <KeyRound class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    v-model="setupForm.setup_token"
                    type="password"
                    required
                    autocomplete="off"
                    placeholder="粘贴 .setup-token 中的一次性令牌"
                    class="w-full rounded-xl border py-3 pl-10 pr-3.5 font-mono text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.12] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400 focus:bg-[#1f232b]'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                </div>
              </div>

              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">管理员用户名</label>
                <input
                  v-model="setupForm.username"
                  type="text"
                  required
                  autocomplete="username"
                  placeholder="3-32 位字母/数字/中文"
                  class="w-full rounded-xl border px-3.5 py-3 text-sm outline-none transition"
                  :class="
                    isDark
                      ? 'border-white/[0.12] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400 focus:bg-[#1f232b]'
                      : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                  "
                />
              </div>

              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">管理员邮箱</label>
                <input
                  v-model="setupForm.email"
                  type="email"
                  required
                  autocomplete="email"
                  placeholder="admin@example.com"
                  class="w-full rounded-xl border px-3.5 py-3 text-sm outline-none transition"
                  :class="
                    isDark
                      ? 'border-white/[0.12] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400 focus:bg-[#1f232b]'
                      : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                  "
                />
              </div>

              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">管理员密码</label>
                <div class="relative">
                  <input
                    v-model="setupForm.password"
                    :type="showPassword ? 'text' : 'password'"
                    required
                    autocomplete="new-password"
                    placeholder="请设置高强度密码"
                    class="w-full rounded-xl border py-3 pl-3.5 pr-10 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.12] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400 focus:bg-[#1f232b]'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                  <button
                    type="button"
                    @click="showPassword = !showPassword"
                    class="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <EyeOff v-if="showPassword" class="h-4 w-4" />
                    <Eye v-else class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">确认密码</label>
                <input
                  v-model="setupForm.confirm_password"
                  :type="showPassword ? 'text' : 'password'"
                  required
                  autocomplete="new-password"
                  placeholder="再次输入管理员密码"
                  class="w-full rounded-xl border px-3.5 py-3 text-sm outline-none transition"
                  :class="
                    isDark
                      ? 'border-white/[0.12] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400 focus:bg-[#1f232b]'
                      : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                  "
                />
              </div>

              <div class="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-xs">
                <span
                  v-for="c in passwordChecks"
                  :key="c.label"
                  :class="c.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'"
                >
                  {{ c.ok ? '✓' : '·' }} {{ c.label }}
                </span>
              </div>

              <button
                type="submit"
                :disabled="submitting"
                class="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-[15px] font-bold shadow-sm transition hover:brightness-105 disabled:opacity-60"
                :class="
                  isDark
                    ? 'bg-white text-slate-950 hover:bg-slate-100'
                    : isDaylight
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                "
              >
                <Loader2 v-if="submitting" class="h-4 w-4 animate-spin" />
                <ShieldCheck v-else class="h-4 w-4" />
                <span>完成初始化并进入后台</span>
              </button>
            </form>

            <!-- 2. LOGIN FORM -->
            <form v-else-if="activeTab === 'login'" class="space-y-5" @submit.prevent="handleLogin">
              <div class="space-y-2">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">用户名或邮箱</label>
                <div class="relative">
                  <User class="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
                  <input
                    v-model="loginForm.identifier"
                    type="text"
                    required
                    autocomplete="username"
                    placeholder="输入用户名或注册邮箱"
                    class="w-full rounded-xl border py-3.5 pl-11 pr-4 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80 focus:bg-[#1f232b]'
                        : isDaylight
                          ? 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-emerald-500'
                          : 'border-amber-300/90 bg-white text-slate-900 placeholder-slate-400 focus:border-amber-500'
                    "
                  />
                </div>
              </div>

              <div class="space-y-2">
                <div class="flex items-center justify-between">
                  <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">密码</label>
                  <button
                    type="button"
                    @click="switchTab('forgot')"
                    class="text-xs font-medium transition"
                    :class="
                      isDark
                        ? 'text-slate-400 hover:text-amber-300'
                        : isDaylight
                          ? 'text-emerald-700 hover:text-emerald-600'
                          : 'text-amber-800 hover:text-amber-600'
                    "
                  >
                    忘记密码？
                  </button>
                </div>
                <div class="relative">
                  <Lock class="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
                  <input
                    v-model="loginForm.password"
                    :type="showPassword ? 'text' : 'password'"
                    required
                    autocomplete="current-password"
                    placeholder="输入登录密码"
                    class="w-full rounded-xl border py-3.5 pl-11 pr-11 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80 focus:bg-[#1f232b]'
                        : isDaylight
                          ? 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-emerald-500'
                          : 'border-amber-300/90 bg-white text-slate-900 placeholder-slate-400 focus:border-amber-500'
                    "
                  />
                  <button
                    type="button"
                    @click="showPassword = !showPassword"
                    class="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <EyeOff v-if="showPassword" class="h-4.5 w-4.5" />
                    <Eye v-else class="h-4.5 w-4.5" />
                  </button>
                </div>
              </div>

              <button
                type="submit"
                :disabled="submitting"
                class="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-[15px] font-bold shadow-md transition active:scale-[0.99] disabled:opacity-60"
                :class="
                  isDark
                    ? 'bg-white text-slate-950 hover:bg-slate-100'
                    : isDaylight
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-emerald-600/20 hover:brightness-105'
                      : 'bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 shadow-amber-500/25 hover:brightness-105'
                "
              >
                <Loader2 v-if="submitting" class="h-4.5 w-4.5 animate-spin" />
                <Zap v-else class="h-4.5 w-4.5 fill-current" />
                <span>立即登录</span>
              </button>

              <div
                v-if="props.bootstrap.allow_registration"
                class="pt-1 text-center text-sm"
                :class="isDark ? 'text-slate-400' : 'text-slate-600'"
              >
                还没有账号？
                <button
                  type="button"
                  @click="switchTab('register')"
                  class="font-semibold underline-offset-4 hover:underline"
                  :class="
                    isDark
                      ? 'text-amber-300 hover:text-amber-200'
                      : isDaylight
                        ? 'text-emerald-700'
                        : 'text-amber-800'
                  "
                >
                  立即注册
                </button>
              </div>
              <p v-else class="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                当前站点未开放自主注册，如需账号请联系管理员创建
              </p>
            </form>

            <!-- 3. REGISTER FORM -->
            <form v-else-if="activeTab === 'register'" class="space-y-4" @submit.prevent="handleRegister">
              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">用户名</label>
                <div class="relative">
                  <User class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    v-model="registerForm.username"
                    type="text"
                    required
                    autocomplete="username"
                    placeholder="3-32 位中英文、数字或下划线"
                    class="w-full rounded-xl border py-3 pl-10 pr-3.5 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80 focus:bg-[#1f232b]'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                </div>
              </div>

              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">邮箱</label>
                <div class="relative">
                  <Mail class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    v-model="registerForm.email"
                    type="email"
                    required
                    autocomplete="email"
                    placeholder="name@example.com"
                    class="w-full rounded-xl border py-3 pl-10 pr-3.5 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80 focus:bg-[#1f232b]'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                </div>
              </div>

              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">设置密码</label>
                <div class="relative">
                  <Lock class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    v-model="registerForm.password"
                    :type="showPassword ? 'text' : 'password'"
                    required
                    autocomplete="new-password"
                    placeholder="至少 8 位，需含大小写/数字/符号中至少 3 种"
                    class="w-full rounded-xl border py-3 pl-10 pr-10 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80 focus:bg-[#1f232b]'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                  <button
                    type="button"
                    @click="showPassword = !showPassword"
                    class="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <EyeOff v-if="showPassword" class="h-4 w-4" />
                    <Eye v-else class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div class="space-y-1.5">
                <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">确认密码</label>
                <input
                  v-model="registerForm.confirm_password"
                  :type="showPassword ? 'text' : 'password'"
                  required
                  autocomplete="new-password"
                  placeholder="再次输入密码"
                  class="w-full rounded-xl border px-3.5 py-3 text-sm outline-none transition"
                  :class="
                    isDark
                      ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80 focus:bg-[#1f232b]'
                      : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                  "
                />
              </div>

              <div class="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                <span
                  v-for="c in passwordChecks"
                  :key="c.label"
                  :class="c.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'"
                >
                  {{ c.ok ? '✓' : '·' }} {{ c.label }}
                </span>
              </div>

              <button
                type="submit"
                :disabled="submitting"
                class="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-[15px] font-bold shadow-md transition disabled:opacity-60"
                :class="
                  isDark
                    ? 'bg-white text-slate-950 hover:bg-slate-100'
                    : isDaylight
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:brightness-105'
                      : 'bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 hover:brightness-105'
                "
              >
                <Loader2 v-if="submitting" class="h-4.5 w-4.5 animate-spin" />
                <UserPlus v-else class="h-4.5 w-4.5" />
                <span>注册普通用户账号</span>
              </button>

              <div class="pt-1 text-center text-sm" :class="isDark ? 'text-slate-400' : 'text-slate-600'">
                已有账号？
                <button
                  type="button"
                  @click="switchTab('login')"
                  class="font-semibold underline-offset-4 hover:underline"
                  :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-700' : 'text-amber-800'"
                >
                  返回登录
                </button>
              </div>
            </form>

            <!-- 4. FORGOT / RESET PASSWORD -->
            <div v-else class="space-y-4">
              <div
                class="grid grid-cols-2 gap-1 rounded-xl border p-1"
                :class="isDark ? 'border-white/[0.1] bg-[#1a1d23]' : 'border-slate-200 bg-slate-100/80'"
              >
                <button
                  type="button"
                  @click="forgotSubTab = 'request'; errorText = ''; infoText = ''"
                  class="rounded-lg py-1.5 text-xs font-semibold transition"
                  :class="
                    forgotSubTab === 'request'
                      ? isDark
                        ? 'bg-white/15 text-white'
                        : 'bg-white text-slate-900 shadow-xs'
                      : isDark
                        ? 'text-slate-400'
                        : 'text-slate-600'
                  "
                >
                  1. 申请重置
                </button>
                <button
                  type="button"
                  @click="forgotSubTab = 'confirm'; errorText = ''; infoText = ''"
                  class="rounded-lg py-1.5 text-xs font-semibold transition"
                  :class="
                    forgotSubTab === 'confirm'
                      ? isDark
                        ? 'bg-white/15 text-white'
                        : 'bg-white text-slate-900 shadow-xs'
                      : isDark
                        ? 'text-slate-400'
                        : 'text-slate-600'
                  "
                >
                  2. 使用令牌重置
                </button>
              </div>

              <form v-if="forgotSubTab === 'request'" class="space-y-3.5" @submit.prevent="handleForgotRequest">
                <p class="text-[11px] leading-relaxed" :class="isDark ? 'text-slate-400' : 'text-slate-600'">
                  系统采用不可逆 Argon2id 哈希存储密码，不会也无法返回原密码。提交邮箱后可申请一次性重置令牌（或联系管理员在后台签发）。
                </p>
                <div class="space-y-1.5">
                  <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">注册邮箱</label>
                  <input
                    v-model="forgotForm.email"
                    type="email"
                    required
                    placeholder="输入注册邮箱"
                    class="w-full rounded-xl border px-3.5 py-3 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                </div>
                <button
                  type="submit"
                  :disabled="submitting"
                  class="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition disabled:opacity-60"
                  :class="
                    isDark
                      ? 'bg-white text-slate-950 hover:bg-slate-100'
                      : isDaylight
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  "
                >
                  <Loader2 v-if="submitting" class="h-4 w-4 animate-spin" />
                  <span>提交重置申请</span>
                </button>
              </form>

              <form v-else class="space-y-3.5" @submit.prevent="handleResetConfirm">
                <div class="space-y-1.5">
                  <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">一次性重置令牌</label>
                  <input
                    v-model="forgotForm.token"
                    type="text"
                    required
                    autocomplete="off"
                    placeholder="输入管理员签发或邮件收到的重置令牌"
                    class="w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                </div>
                <div class="space-y-1.5">
                  <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">新密码</label>
                  <input
                    v-model="forgotForm.new_password"
                    :type="showPassword ? 'text' : 'password'"
                    required
                    autocomplete="new-password"
                    placeholder="至少 8 位且符合复杂度要求"
                    class="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                </div>
                <div class="space-y-1.5">
                  <label class="text-[13px] font-semibold" :class="isDark ? 'text-slate-200' : 'text-slate-700'">确认新密码</label>
                  <input
                    v-model="forgotForm.confirm_password"
                    :type="showPassword ? 'text' : 'password'"
                    required
                    autocomplete="new-password"
                    placeholder="再次输入新密码"
                    class="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition"
                    :class="
                      isDark
                        ? 'border-white/[0.14] bg-[#1a1d23] text-white placeholder-slate-500 focus:border-amber-400/80'
                        : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-indigo-500'
                    "
                  />
                </div>
                <div class="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  <span
                    v-for="c in passwordChecks"
                    :key="c.label"
                    :class="c.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'"
                  >
                    {{ c.ok ? '✓' : '·' }} {{ c.label }}
                  </span>
                </div>
                <button
                  type="submit"
                  :disabled="submitting"
                  class="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition disabled:opacity-60"
                  :class="
                    isDark
                      ? 'bg-white text-slate-950 hover:bg-slate-100'
                      : isDaylight
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  "
                >
                  <Loader2 v-if="submitting" class="h-4 w-4 animate-spin" />
                  <span>确认重置密码</span>
                </button>
              </form>

              <div class="text-center text-sm" :class="isDark ? 'text-slate-400' : 'text-slate-600'">
                <button
                  type="button"
                  @click="switchTab('login')"
                  class="font-semibold underline-offset-4 hover:underline"
                  :class="isDark ? 'text-amber-300' : isDaylight ? 'text-emerald-700' : 'text-amber-800'"
                >
                  返回登录
                </button>
              </div>
            </div>
          </div>

          <p
            class="mt-8 flex items-center gap-1.5 text-xs"
            :class="isDark ? 'text-slate-500' : 'text-slate-500'"
          >
            <ShieldCheck class="h-4 w-4 text-amber-500" />
            <span>密码经 Argon2id 不可逆加密保护 · HttpOnly 安全会话隔离</span>
          </p>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
/* ============================================================================
   Pikachu Continuous Walking Day -> Sunset -> Night -> Dawn -> Day (24s loop)
   Pikachu faces LEFT, so all parallax scenery scrolls LEFT -> RIGHT seamlessly!
   ============================================================================ */

.pika-world {
  --cycle: 24s;
}

/* 1. Smoothly cross-faded 4-phase sky layers */
.sky-day {
  background: linear-gradient(180deg, #2ca9f5 0%, #7dd3fc 52%, #e0f2fe 100%);
}
.sky-sunset {
  background: linear-gradient(180deg, #4f46e5 0%, #db2777 34%, #f97316 70%, #fde047 100%);
  animation: skySunsetFade var(--cycle) linear infinite;
}
.sky-night {
  background: linear-gradient(180deg, #060a1c 0%, #0f1736 48%, #1e2a58 100%);
  animation: skyNightFade var(--cycle) linear infinite;
}
.sky-dawn {
  background: linear-gradient(180deg, #3b82f6 0%, #a855f7 34%, #fb7185 68%, #fef08a 100%);
  animation: skyDawnFade var(--cycle) linear infinite;
}

@keyframes skySunsetFade {
  0%, 16% { opacity: 0; }
  28%, 35% { opacity: 1; }
  46%, 100% { opacity: 0; }
}

@keyframes skyNightFade {
  0%, 34% { opacity: 0; }
  46%, 72% { opacity: 1; }
  84%, 100% { opacity: 0; }
}

@keyframes skyDawnFade {
  0%, 72% { opacity: 0; }
  82%, 88% { opacity: 1; }
  97%, 100% { opacity: 0; }
}

/* 2. Twinkling stars at Night */
.stars-layer {
  animation: nightElementFade var(--cycle) linear infinite;
}
.star-twinkle-a {
  animation: starTwinkle 2.6s ease-in-out infinite;
}
.star-twinkle-b {
  animation: starTwinkle 3.4s ease-in-out 0.9s infinite;
}
.star-twinkle-c {
  animation: starTwinkle 2.9s ease-in-out 1.7s infinite;
}

@keyframes nightElementFade {
  0%, 38% { opacity: 0; }
  48%, 72% { opacity: 1; }
  82%, 100% { opacity: 0; }
}

@keyframes starTwinkle {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}

/* 3. Sun & Moon Celestial Arcs */
.sun-orb {
  animation: sunArc var(--cycle) linear infinite;
}
.moon-orb {
  animation: moonArc var(--cycle) linear infinite;
}

@keyframes sunArc {
  0% {
    transform: translate(-50%, 0) translate(-180px, 60px) scale(0.95);
    opacity: 0.95;
  }
  12% {
    transform: translate(-50%, 0) translate(-10px, -22px) scale(1.05);
    opacity: 1;
  }
  26% {
    transform: translate(-50%, 0) translate(165px, 42px) scale(1);
    opacity: 0.98;
  }
  37% {
    transform: translate(-50%, 0) translate(250px, 175px) scale(0.85);
    opacity: 0;
  }
  80% {
    transform: translate(-50%, 0) translate(-260px, 185px) scale(0.85);
    opacity: 0;
  }
  92% {
    transform: translate(-50%, 0) translate(-215px, 100px) scale(0.92);
    opacity: 0.85;
  }
  100% {
    transform: translate(-50%, 0) translate(-180px, 60px) scale(0.95);
    opacity: 0.95;
  }
}

@keyframes moonArc {
  0%, 36% {
    transform: translate(-50%, 0) translate(-240px, 175px) scale(0.85);
    opacity: 0;
  }
  47% {
    transform: translate(-50%, 0) translate(-120px, 28px) scale(1);
    opacity: 0.95;
  }
  60% {
    transform: translate(-50%, 0) translate(10px, -18px) scale(1.06);
    opacity: 1;
  }
  73% {
    transform: translate(-50%, 0) translate(155px, 38px) scale(0.96);
    opacity: 0.92;
  }
  84%, 100% {
    transform: translate(-50%, 0) translate(250px, 175px) scale(0.85);
    opacity: 0;
  }
}

/* 4. Seamless Parallax Scrolling (LEFT -> RIGHT so Pikachu walking LEFT advances forward!) */
.clouds-wrap {
  animation: cloudsTint var(--cycle) linear infinite;
}
.clouds-track {
  animation: scrollLeftToRight 22s linear infinite;
}
.hills-far-track {
  animation: scrollLeftToRight 18s linear infinite;
}
.hills-mid-track {
  animation: scrollLeftToRight 12.5s linear infinite;
}
.ground-track {
  animation: scrollLeftToRight 6.4s linear infinite;
}

@keyframes scrollLeftToRight {
  0% {
    transform: translateX(-50%);
  }
  100% {
    transform: translateX(0%);
  }
}

@keyframes cloudsTint {
  0%, 16%, 94%, 100% { opacity: 0.95; filter: brightness(1); }
  28%, 35% { opacity: 0.85; filter: sepia(0.35) saturate(1.5) brightness(0.95); }
  48%, 72% { opacity: 0.34; filter: brightness(0.45) hue-rotate(190deg); }
  84% { opacity: 0.82; filter: sepia(0.25) saturate(1.3) brightness(0.95); }
}

/* 5. Streetlamps automatically glow warmly at Sunset & Night */
.lamp-cone {
  animation: lampConeGlow var(--cycle) linear infinite;
}
.lamp-bulb {
  animation: lampBulbGlow var(--cycle) linear infinite;
}

@keyframes lampConeGlow {
  0%, 24%, 90%, 100% { opacity: 0; }
  36%, 45% { opacity: 0.22; }
  50%, 74% { opacity: 0.38; }
  83% { opacity: 0.16; }
}

@keyframes lampBulbGlow {
  0%, 24%, 90%, 100% { opacity: 0.25; }
  42%, 75% { opacity: 1; }
}

/* 6. Landscape Atmospheric Day -> Sunset -> Night Lighting Veil */
.landscape-sunset-tint {
  background: linear-gradient(180deg, rgba(249, 115, 22, 0.08) 0%, rgba(234, 88, 12, 0.24) 68%, rgba(124, 45, 18, 0.34) 100%);
  animation: landscapeSunset var(--cycle) linear infinite;
}
.landscape-night-tint {
  background: linear-gradient(180deg, rgba(15, 23, 42, 0.05) 0%, rgba(15, 23, 54, 0.44) 55%, rgba(7, 11, 28, 0.62) 100%);
  animation: landscapeNight var(--cycle) linear infinite;
}

@keyframes landscapeSunset {
  0%, 16%, 48%, 72%, 98%, 100% { opacity: 0; }
  28%, 36% { opacity: 0.95; }
  82%, 88% { opacity: 0.68; }
}

@keyframes landscapeNight {
  0%, 34%, 88%, 100% { opacity: 0; }
  48%, 73% { opacity: 0.92; }
}

/* 7. Night Fireflies */
.fireflies-layer {
  animation: nightElementFade var(--cycle) linear infinite;
}
.firefly {
  position: absolute;
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: #fef08a;
  box-shadow: 0 0 12px 3px rgba(254, 240, 138, 0.9);
}
.ff-1 { left: 16%; bottom: 26%; animation: floatFly 4.5s ease-in-out infinite; }
.ff-2 { left: 32%; bottom: 34%; animation: floatFly 5.4s ease-in-out 0.8s infinite; }
.ff-3 { left: 68%; bottom: 30%; animation: floatFly 4.8s ease-in-out 1.4s infinite; }
.ff-4 { left: 82%; bottom: 24%; animation: floatFly 5.8s ease-in-out 0.3s infinite; }
.ff-5 { left: 54%; bottom: 38%; animation: floatFly 4.2s ease-in-out 2s infinite; }

@keyframes floatFly {
  0%, 100% { transform: translate(0, 0) scale(0.75); opacity: 0.35; }
  50% { transform: translate(16px, -22px) scale(1.15); opacity: 1; }
}

/* 8. Pikachu Cozy Night Lantern Glow & Synced Step Shadow (1.2s matches 20-frame GIF!) */
.pika-night-halo {
  animation: nightHaloPulse var(--cycle) linear infinite;
}
@keyframes nightHaloPulse {
  0%, 34%, 88%, 100% { opacity: 0; }
  48%, 74% { opacity: 0.78; }
}

.pika-step-shadow {
  animation: stepShadow 0.84s ease-in-out infinite alternate;
}
@keyframes stepShadow {
  0% { transform: scaleX(1) scaleY(1); opacity: 0.4; }
  100% { transform: scaleX(0.88) scaleY(0.88); opacity: 0.28; }
}
</style>
