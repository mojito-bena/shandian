<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { Loader2, Lock, Shield, User, X } from 'lucide-vue-next';
import { api } from '../api/client';
import type { AuthUser } from '../types';

const props = defineProps<{
  open: boolean;
  user: AuthUser;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'updated', user: AuthUser): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const tab = ref<'profile' | 'password'>('profile');
const savingProfile = ref(false);
const savingPassword = ref(false);

const profileForm = reactive({
  display_name: '',
  email: '',
  bio: ''
});

const passwordForm = reactive({
  current_password: '',
  new_password: '',
  confirm_password: ''
});

watch(
  () => [props.open, props.user] as const,
  ([isOpen, u]) => {
    if (isOpen && u) {
      profileForm.display_name = u.display_name || u.username;
      profileForm.email = u.email;
      profileForm.bio = u.bio || '';
      passwordForm.current_password = '';
      passwordForm.new_password = '';
      passwordForm.confirm_password = '';
    }
  },
  { immediate: true }
);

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
  if (!passwordForm.current_password || !passwordForm.new_password) {
    emit('notify', { type: 'error', message: '请填写当前密码和新密码' });
    return;
  }
  savingPassword.value = true;
  try {
    const res = await api.changePassword({
      current_password: passwordForm.current_password,
      new_password: passwordForm.new_password,
      confirm_password: passwordForm.confirm_password
    });
    passwordForm.current_password = '';
    passwordForm.new_password = '';
    passwordForm.confirm_password = '';
    emit('notify', { type: 'success', message: res.message || '密码修改成功' });
    emit('close');
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '密码修改失败' });
  } finally {
    savingPassword.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="props.open"
      @click.self="emit('close')"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-md dark:bg-black/75"
    >
      <div
        class="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0f131d]"
      >
        <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-white/[0.08]">
          <div class="flex items-center gap-3">
            <div
              class="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-sm font-bold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-200"
            >
              {{ (props.user.display_name || props.user.username).slice(0, 1).toUpperCase() }}
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h2 class="text-sm font-semibold text-slate-900 dark:text-white">账号与安全设置</h2>
                <span
                  class="rounded-full px-2 py-0.5 text-[10px] font-medium"
                  :class="
                    props.user.role === 'admin'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                  "
                >
                  {{ props.user.role === 'admin' ? '管理员' : '普通用户' }}
                </span>
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                账号：{{ props.user.username }} · 注册于 {{ props.user.created_at }}
              </p>
            </div>
          </div>

          <button
            type="button"
            @click="emit('close')"
            class="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <div class="flex gap-1 border-b border-slate-200 bg-slate-50/80 px-6 py-2 dark:border-white/[0.07] dark:bg-[#0b0e16]">
          <button
            type="button"
            @click="tab = 'profile'"
            class="flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition"
            :class="
              tab === 'profile'
                ? 'bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-400/35'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            "
          >
            <User class="h-3.5 w-3.5" />
            <span>个人资料</span>
          </button>
          <button
            type="button"
            @click="tab = 'password'"
            class="flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition"
            :class="
              tab === 'password'
                ? 'bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-400/35'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            "
          >
            <Lock class="h-3.5 w-3.5" />
            <span>修改密码</span>
          </button>
        </div>

        <!-- Tab 1: Profile -->
        <form v-if="tab === 'profile'" class="space-y-4 p-6" @submit.prevent="saveProfile">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">昵称 / 显示名</label>
            <input
              v-model="profileForm.display_name"
              type="text"
              maxlength="40"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">绑定邮箱</label>
            <input
              v-model="profileForm.email"
              type="email"
              required
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">个人简介</label>
            <textarea
              v-model="profileForm.bio"
              rows="3"
              maxlength="200"
              placeholder="介绍一下你的创作方向..."
              class="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              @click="emit('close')"
              class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="savingProfile"
              class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-60"
            >
              <Loader2 v-if="savingProfile" class="h-3.5 w-3.5 animate-spin" />
              <span>保存资料</span>
            </button>
          </div>
        </form>

        <!-- Tab 2: Change Password -->
        <form v-else class="space-y-4 p-6" @submit.prevent="savePassword">
          <div class="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-[11px] text-indigo-800 dark:border-indigo-400/25 dark:bg-indigo-500/10 dark:text-indigo-200">
            <Shield class="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>密码需至少 8 位且包含大写字母、小写字母、数字、特殊符号中的至少 3 种；修改后其他设备会话将立即失效。</span>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">当前密码</label>
            <input
              v-model="passwordForm.current_password"
              type="password"
              required
              autocomplete="current-password"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">新密码</label>
            <input
              v-model="passwordForm.new_password"
              type="password"
              required
              autocomplete="new-password"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700 dark:text-slate-300">确认新密码</label>
            <input
              v-model="passwordForm.confirm_password"
              type="password"
              required
              autocomplete="new-password"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.09] dark:bg-[#141926] dark:text-slate-100 dark:focus:border-indigo-500/60 dark:focus:bg-[#171d2d]"
            />
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              @click="emit('close')"
              class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="savingPassword"
              class="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-60"
            >
              <Loader2 v-if="savingPassword" class="h-3.5 w-3.5 animate-spin" />
              <span>确认修改密码</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
