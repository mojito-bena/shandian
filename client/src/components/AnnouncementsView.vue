<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import {
  Edit3,
  Loader2,
  Megaphone,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import type { AnnouncementItem } from '../types';

const props = defineProps<{
  isAdmin?: boolean;
}>();

const emit = defineEmits<{
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const announcements = ref<AnnouncementItem[]>([]);
const loading = ref(false);
const saving = ref(false);
const busyId = ref<string | null>(null);

const modalOpen = ref(false);
const editingId = ref<string | null>(null);
const form = reactive({
  title: '',
  tag: '重要通知 · 置顶',
  content: '',
  is_pinned: true
});

const tagPresets = ['重要通知 · 置顶', '功能上新', '使用提醒', '维护通知', '站点公告'];

async function fetchAnnouncements(showToast = false) {
  loading.value = true;
  try {
    const res = await api.getAnnouncements();
    announcements.value = res.announcements || [];
    if (showToast) {
      emit('notify', { type: 'success', message: '公告列表已刷新' });
    }
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '加载公告失败' });
  } finally {
    loading.value = false;
  }
}

function openCreateModal() {
  editingId.value = null;
  form.title = '';
  form.tag = '重要通知 · 置顶';
  form.content = '';
  form.is_pinned = true;
  modalOpen.value = true;
}

function openEditModal(item: AnnouncementItem) {
  editingId.value = item.id;
  form.title = item.title;
  form.tag = item.tag || '站点公告';
  form.content = item.content;
  form.is_pinned = item.is_pinned;
  modalOpen.value = true;
}

async function handleSave() {
  const title = form.title.trim();
  const content = form.content.trim();
  if (!title) {
    emit('notify', { type: 'error', message: '请输入公告标题' });
    return;
  }
  if (!content) {
    emit('notify', { type: 'error', message: '请输入公告正文内容' });
    return;
  }

  saving.value = true;
  try {
    const payload = {
      title,
      tag: form.tag.trim() || (form.is_pinned ? '重要通知 · 置顶' : '站点公告'),
      content,
      is_pinned: form.is_pinned
    };
    if (editingId.value) {
      await api.updateAnnouncement(editingId.value, payload);
      emit('notify', { type: 'success', message: '公告已修改并发布' });
    } else {
      await api.createAnnouncement(payload);
      emit('notify', { type: 'success', message: '新公告已发布' });
    }
    modalOpen.value = false;
    await fetchAnnouncements();
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存公告失败' });
  } finally {
    saving.value = false;
  }
}

async function handleTogglePin(item: AnnouncementItem) {
  busyId.value = item.id;
  try {
    const nextPinned = !item.is_pinned;
    await api.updateAnnouncement(item.id, { is_pinned: nextPinned });
    emit('notify', { type: 'success', message: nextPinned ? '已置顶该公告' : '已取消置顶' });
    await fetchAnnouncements();
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '更新置顶状态失败' });
  } finally {
    busyId.value = null;
  }
}

async function handleDelete(item: AnnouncementItem) {
  if (!confirm(`确定删除公告「${item.title}」吗？此操作不可撤销。`)) return;
  busyId.value = item.id;
  try {
    await api.deleteAnnouncement(item.id);
    emit('notify', { type: 'success', message: '公告已删除' });
    await fetchAnnouncements();
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '删除公告失败' });
  } finally {
    busyId.value = null;
  }
}

function formatDateTime(raw?: string) {
  if (!raw) return '';
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

onMounted(() => {
  fetchAnnouncements();
});

defineExpose({ fetchAnnouncements });
</script>

<template>
  <div class="studio-dot-canvas flex-1 overflow-y-auto bg-slate-100/45 px-4 py-6 transition-colors duration-200 dark:bg-[#080b12] sm:px-6 lg:px-10 lg:py-8">
    <div class="mx-auto max-w-4xl space-y-6">
      <!-- Page Heading (Clean Reference Style) -->
      <div class="space-y-1.5">
        <h1 class="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          网站公告
        </h1>
        <p class="text-sm text-slate-500 dark:text-slate-400">
          使用提醒、站点公告和最新动态，都在这里。
        </p>
      </div>

      <!-- Main Announcements Card -->
      <section
        class="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-[#111520] sm:p-7"
      >
        <!-- Card Header -->
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <Megaphone class="h-5 w-5 text-amber-700 dark:text-amber-300" />
            <h2 class="text-base font-bold text-slate-900 dark:text-white sm:text-lg">站点公告</h2>
            <span
              v-if="announcements.length > 0"
              class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-500 dark:bg-white/[0.07] dark:text-slate-400"
            >
              {{ announcements.length }}
            </span>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              :disabled="loading"
              @click="fetchAnnouncements(true)"
              class="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/[0.07] dark:hover:text-white"
            >
              <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" />
              <span>刷新</span>
            </button>

            <button
              v-if="props.isAdmin"
              type="button"
              @click="openCreateModal"
              class="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500"
            >
              <Plus class="h-3.5 w-3.5" />
              <span>新增公告</span>
            </button>
          </div>
        </div>

        <!-- Loading -->
        <div v-if="loading && announcements.length === 0" class="flex flex-col items-center justify-center py-16 text-slate-400">
          <Loader2 class="mb-2 h-6 w-6 animate-spin text-indigo-500" />
          <span class="text-xs">正在加载站点公告...</span>
        </div>

        <!-- Empty State -->
        <div
          v-else-if="announcements.length === 0"
          class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 py-16 text-center dark:border-white/[0.1] dark:bg-white/[0.02]"
        >
          <Megaphone class="mb-3 h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p class="text-sm font-semibold text-slate-700 dark:text-slate-200">暂无站点公告</p>
          <p class="mt-1 text-xs text-slate-400">
            {{ props.isAdmin ? '点击右上角「新增公告」即可发布第一条通知' : '管理员暂未发布新的站点通知' }}
          </p>
        </div>

        <!-- Announcements List -->
        <div v-else class="space-y-4">
          <article
            v-for="item in announcements"
            :key="item.id"
            class="rounded-2xl border p-5 transition sm:p-6"
            :class="
              item.is_pinned
                ? 'border-[#966824]/55 bg-[#faf4ea] dark:border-amber-400/35 dark:bg-amber-500/[0.08]'
                : 'border-slate-200/90 bg-slate-50/55 dark:border-white/[0.09] dark:bg-white/[0.025]'
            "
          >
            <!-- Top Row: Tag Badge + Admin Actions -->
            <div class="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <span
                class="inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-bold tracking-wide"
                :class="
                  item.is_pinned
                    ? 'bg-[#966824] text-white dark:bg-amber-500/85 dark:text-slate-950'
                    : 'bg-slate-200/80 text-slate-700 dark:bg-white/[0.1] dark:text-slate-200'
                "
              >
                {{ item.tag || (item.is_pinned ? '重要通知 · 置顶' : '站点公告') }}
              </span>

              <div v-if="props.isAdmin" class="flex items-center gap-1">
                <button
                  type="button"
                  :disabled="busyId === item.id"
                  :title="item.is_pinned ? '取消置顶' : '置顶公告'"
                  @click="handleTogglePin(item)"
                  class="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-black/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
                >
                  <PinOff v-if="item.is_pinned" class="h-3.5 w-3.5" />
                  <Pin v-else class="h-3.5 w-3.5" />
                  <span>{{ item.is_pinned ? '取消置顶' : '置顶' }}</span>
                </button>

                <button
                  type="button"
                  :disabled="busyId === item.id"
                  @click="openEditModal(item)"
                  class="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-indigo-700 transition hover:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                >
                  <Edit3 class="h-3.5 w-3.5" />
                  <span>修改</span>
                </button>

                <button
                  type="button"
                  :disabled="busyId === item.id"
                  @click="handleDelete(item)"
                  class="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/15"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                  <span>删除</span>
                </button>
              </div>
            </div>

            <!-- Title -->
            <h3 class="text-lg font-extrabold leading-snug text-slate-900 dark:text-white sm:text-[21px]">
              {{ item.title }}
            </h3>

            <!-- Body -->
            <div class="mt-3.5 whitespace-pre-line text-sm leading-7 text-slate-700 dark:text-slate-200/90">
              {{ item.content }}
            </div>

            <!-- Footer Meta -->
            <div class="mt-4 flex flex-wrap items-center gap-3 border-t border-black/[0.06] pt-3 text-[11px] text-slate-500 dark:border-white/[0.06] dark:text-slate-400">
              <span>发布人：{{ item.author_name || '管理员' }}</span>
              <span>·</span>
              <span class="font-mono">更新于 {{ formatDateTime(item.updated_at || item.created_at) }}</span>
            </div>
          </article>
        </div>
      </section>
    </div>

    <!-- Admin Create / Edit Announcement Modal -->
    <Teleport to="body">
      <div
        v-if="modalOpen"
        @click.self="modalOpen = false"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      >
        <div
          class="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.12] dark:bg-[#111520]"
        >
          <div class="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.08]">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">
              {{ editingId ? '修改站点公告' : '新增站点公告' }}
            </h3>
            <button
              type="button"
              @click="modalOpen = false"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="flex-1 space-y-4 overflow-y-auto p-5">
            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">公告标题</label>
              <input
                v-model="form.title"
                type="text"
                maxlength="120"
                placeholder="例如：【重磅上新】新增 HappyWan 超长视频模型"
                class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-white/[0.12] dark:bg-[#161c2c] dark:text-white"
              />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">标签徽章</label>
                <label class="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <input
                    v-model="form.is_pinned"
                    type="checkbox"
                    class="h-3.5 w-3.5 rounded accent-indigo-600"
                  />
                  <span>置顶并高亮显示</span>
                </label>
              </div>
              <input
                v-model="form.tag"
                type="text"
                maxlength="24"
                placeholder="重要通知 · 置顶"
                class="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-white/[0.12] dark:bg-[#161c2c] dark:text-white"
              />
              <div class="flex flex-wrap gap-1.5 pt-0.5">
                <button
                  v-for="preset in tagPresets"
                  :key="preset"
                  type="button"
                  @click="form.tag = preset"
                  class="rounded-lg border px-2 py-0.5 text-[11px] transition"
                  :class="
                    form.tag === preset
                      ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-300'
                  "
                >
                  {{ preset }}
                </button>
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">公告内容</label>
              <textarea
                v-model="form.content"
                rows="7"
                maxlength="10000"
                placeholder="输入公告详细说明，支持直接换行分段..."
                class="w-full resize-y rounded-xl border border-slate-300 bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-white/[0.12] dark:bg-[#161c2c] dark:text-white"
              />
            </div>
          </div>

          <div class="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-white/[0.08]">
            <button
              type="button"
              @click="modalOpen = false"
              class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:text-slate-300"
            >
              取消
            </button>
            <button
              type="button"
              :disabled="saving"
              @click="handleSave"
              class="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <Loader2 v-if="saving" class="h-3.5 w-3.5 animate-spin" />
              <Save v-else class="h-3.5 w-3.5" />
              <span>{{ editingId ? '保存修改' : '发布公告' }}</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
