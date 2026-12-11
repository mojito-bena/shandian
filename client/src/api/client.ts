import type {
  AdapterMeta,
  AdminOverviewStats,
  AdminUserRow,
  AppSettings,
  AuditLogItem,
  AuthUser,
  BootstrapState,
  CreateGenerationPayload,
  EcomStyle,
  GenerationItem,
  PromptPreset,
  Provider,
  SiteConfig,
  StudioModel,
  UserRole,
  UserStatus
} from '../types';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const resp = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: isFormData
      ? options.headers
      : {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || `请求失败 (${resp.status})`) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
  return data as T;
}

export const api = {
  // Auth & Profile
  getBootstrap: () => request<BootstrapState>('/api/auth/bootstrap'),
  setupAdmin: (payload: {
    setup_token: string;
    username: string;
    email: string;
    password: string;
    confirm_password: string;
  }) =>
    request<{ user: AuthUser }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  login: (payload: { identifier: string; password: string }) =>
    request<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  register: (payload: {
    username: string;
    email: string;
    password: string;
    confirm_password: string;
  }) =>
    request<{ user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getMe: () => request<{ user: AuthUser }>('/api/auth/me'),
  updateProfile: (payload: { display_name?: string; email?: string; bio?: string }) =>
    request<{ user: AuthUser }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  changePassword: (payload: {
    current_password: string;
    new_password: string;
    confirm_password: string;
  }) =>
    request<{ ok: boolean; message: string }>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  forgotPassword: (payload: { email: string }) =>
    request<{ ok: boolean; smtp_configured: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  resetPassword: (payload: {
    token: string;
    new_password: string;
    confirm_password: string;
  }) =>
    request<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  // Admin APIs (strictly Admin-only on backend)
  adminGetOverview: () =>
    request<{ stats: AdminOverviewStats; recent_logs: AuditLogItem[] }>('/api/admin/overview'),
  adminGetUsers: (params?: { search?: string; role?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.role) q.set('role', params.role);
    if (params?.status) q.set('status', params.status);
    const qs = q.toString();
    return request<{ users: AdminUserRow[] }>(`/api/admin/users${qs ? `?${qs}` : ''}`);
  },
  adminCreateUser: (payload: {
    username: string;
    email: string;
    password: string;
    display_name?: string;
    role: UserRole;
  }) =>
    request<{ user: AdminUserRow }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  adminUpdateUserStatus: (id: string, status: UserStatus) =>
    request<{ user: AuthUser }>(`/api/admin/users/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    }),
  adminUpdateUserRole: (id: string, role: UserRole) =>
    request<{ user: AuthUser }>(`/api/admin/users/${id}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role })
    }),
  adminIssueResetToken: (id: string) =>
    request<{ reset_token: string; expires_at: string; message: string }>(
      `/api/admin/users/${id}/reset-token`,
      { method: 'POST' }
    ),
  adminDeleteUser: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${id}`, { method: 'DELETE' }),
  adminGetGenerations: (params?: {
    status?: string;
    media_type?: string;
    user_id?: string;
    search?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.media_type) q.set('media_type', params.media_type);
    if (params?.user_id) q.set('user_id', params.user_id);
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<{ generations: GenerationItem[] }>(`/api/admin/generations${qs ? `?${qs}` : ''}`);
  },
  adminDeleteGeneration: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/generations/${id}`, { method: 'DELETE' }),
  adminGetLogs: (params?: { level?: string; category?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.level) q.set('level', params.level);
    if (params?.category) q.set('category', params.category);
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<{ logs: AuditLogItem[] }>(`/api/admin/logs${qs ? `?${qs}` : ''}`);
  },
  adminGetSiteConfig: () => request<SiteConfig>('/api/admin/site-config'),
  adminUpdateSiteConfig: (payload: Partial<SiteConfig>) =>
    request<SiteConfig>('/api/admin/site-config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  // Providers (Admin-only on backend)
  getProviders: () => request<{ providers: Provider[] }>('/api/providers'),
  createProvider: (payload: {
    name: string;
    base_url: string;
    api_key: string;
    provider_type?: string;
    custom_headers?: Record<string, string>;
  }) =>
    request<{ provider: Provider }>('/api/providers', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateProvider: (
    id: string,
    payload: Partial<{
      name: string;
      base_url: string;
      api_key: string;
      clear_api_key: boolean;
      provider_type: string;
      custom_headers: Record<string, string>;
      is_enabled: boolean;
    }>
  ) =>
    request<{ provider: Provider }>(`/api/providers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteProvider: (id: string) =>
    request<{ ok: boolean }>(`/api/providers/${id}`, { method: 'DELETE' }),
  testProvider: (id: string) =>
    request<{ ok: boolean; latency_ms?: number; message?: string; remote_models?: string[]; error?: string }>(
      `/api/providers/${id}/test`,
      { method: 'POST' }
    ),

  // Models
  getModels: () => request<{ models: StudioModel[]; adapters: AdapterMeta[] }>('/api/models'),
  createModel: (payload: {
    provider_id: string;
    display_name: string;
    model_key: string;
    media_type: 'image' | 'video';
    adapter_type: string;
    supports_reference?: boolean;
    description?: string;
    config?: Record<string, any>;
    sort_order?: number;
  }) =>
    request<{ model: StudioModel }>('/api/models', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateModel: (id: string, payload: Record<string, any>) =>
    request<{ model: StudioModel }>(`/api/models/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteModel: (id: string) =>
    request<{ ok: boolean }>(`/api/models/${id}`, { method: 'DELETE' }),

  // Generations (scoped per-user on backend)
  getGenerations: (params?: { media_type?: string; favorite?: boolean; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.media_type && params.media_type !== 'all') q.set('media_type', params.media_type);
    if (params?.favorite) q.set('favorite', 'true');
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<{ generations: GenerationItem[] }>(`/api/generations${qs ? `?${qs}` : ''}`);
  },
  createGeneration: (payload: CreateGenerationPayload) =>
    request<{ generations: GenerationItem[] }>('/api/generations', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  retryGeneration: (id: string) =>
    request<{ generation: GenerationItem }>(`/api/generations/${id}/retry`, { method: 'POST' }),
  toggleFavorite: (id: string) =>
    request<{ generation: GenerationItem }>(`/api/generations/${id}/favorite`, { method: 'PATCH' }),
  deleteGeneration: (id: string) =>
    request<{ ok: boolean }>(`/api/generations/${id}`, { method: 'DELETE' }),

  // Uploads
  uploadReferenceImage: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ url: string; filename: string; size: number }>('/api/uploads', {
      method: 'POST',
      body: form
    });
  },
  uploadReferenceImagesBatch: async (files: File[]) => {
    try {
      const form = new FormData();
      for (const file of files) {
        form.append('files', file);
      }
      return await request<{ files: { url: string; filename: string; size: number }[] }>('/api/uploads/batch', {
        method: 'POST',
        body: form
      });
    } catch {
      const uploaded = await Promise.all(
        files.map((file) => api.uploadReferenceImage(file))
      );
      return { files: uploaded };
    }
  },

  // App settings (customizable default prompts)
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (payload: { ecom_default_prompt?: string; material_default_prompt?: string }) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  // E-commerce product styles CRUD
  getStyles: () => request<{ styles: EcomStyle[] }>('/api/styles'),
  createStyle: (payload: { name: string; badge?: string; prompt: string }) =>
    request<{ style: EcomStyle }>('/api/styles', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateStyle: (id: string, payload: { name: string; badge?: string; prompt: string }) =>
    request<{ style: EcomStyle }>(`/api/styles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteStyle: (id: string) =>
    request<{ ok: boolean }>(`/api/styles/${id}`, { method: 'DELETE' }),

  // Prompts
  getPresets: () => request<{ presets: PromptPreset[] }>('/api/prompts/presets'),
  optimizePrompt: (payload: { prompt: string; media_type: 'image' | 'video'; provider_id?: string }) =>
    request<{ optimizedPrompt: string; source: string }>('/api/prompts/optimize', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};
