import type {
  AdapterMeta,
  AdminOverviewStats,
  AdminUserRow,
  AnnouncementItem,
  AppSettings,
  AssetItem,
  AuditLogItem,
  AuthUser,
  BootstrapState,
  CreateGenerationPayload,
  CreditPricingModel,
  CreditSummaryResponse,
  CreditTransaction,
  EcomStyle,
  GenerationItem,
  PromptPreset,
  Provider,
  SiteConfig,
  StudioModel,
  SuiteTemplate,
  SuiteTemplateSlot,
  UserRole,
  UserStatus,
  WorkCategory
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
  updateProfile: (payload: { display_name?: string; email?: string; bio?: string; avatar_url?: string }) =>
    request<{ user: AuthUser }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  uploadAvatar: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ user: AuthUser }>('/api/auth/avatar', {
      method: 'POST',
      body: form
    });
  },
  getCreditSummary: (days: 7 | 14 | 30 = 14) =>
    request<CreditSummaryResponse>(`/api/credits/summary?days=${days}`),
  getCreditTransactions: (params?: { type?: 'all' | 'consume' | 'refund' | 'grant'; limit?: number; offset?: number }) => {
    const q = new URLSearchParams();
    if (params?.type && params.type !== 'all') q.set('type', params.type);
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.offset) q.set('offset', String(params.offset));
    const qs = q.toString();
    return request<{ total: number; limit: number; offset: number; transactions: CreditTransaction[] }>(
      `/api/credits/transactions${qs ? `?${qs}` : ''}`
    );
  },
  getCreditPricing: () =>
    request<{ exchange_rate: number; models: CreditPricingModel[] }>('/api/credits/pricing'),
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
  adminAdjustUserCredits: (id: string, payload: { amount: number; note?: string }) =>
    request<{ user: AuthUser; balance: number; transaction_id: string }>(`/api/admin/users/${id}/credits`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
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
  getGenerations: (params?: {
    media_type?: string;
    modes?: string;
    category_id?: string;
    favorite?: boolean;
    search?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.media_type && params.media_type !== 'all') q.set('media_type', params.media_type);
    if (params?.modes && params.modes !== 'all') q.set('modes', params.modes);
    if (params?.category_id && params.category_id !== 'all') q.set('category_id', params.category_id);
    if (params?.favorite) q.set('favorite', 'true');
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<{ generations: GenerationItem[] }>(`/api/generations${qs ? `?${qs}` : ''}`);
  },
  createGeneration: (payload: CreateGenerationPayload) =>
    request<{
      generations: GenerationItem[];
      deduplicated?: boolean;
      credits_charged?: number;
      user_credits?: number;
    }>('/api/generations', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  retryGeneration: (id: string) =>
    request<{
      generation: GenerationItem;
      credits_charged?: number;
      user_credits?: number;
    }>(`/api/generations/${id}/retry`, { method: 'POST' }),
  toggleFavorite: (id: string) =>
    request<{ generation: GenerationItem }>(`/api/generations/${id}/favorite`, { method: 'PATCH' }),
  setGenerationCategory: (id: string, category_id: string | null) =>
    request<{ generation: GenerationItem }>(`/api/generations/${id}/category`, {
      method: 'PATCH',
      body: JSON.stringify({ category_id })
    }),
  deleteGeneration: (id: string) =>
    request<{ ok: boolean }>(`/api/generations/${id}`, { method: 'DELETE' }),

  // Custom Work Categories (per-user CRUD)
  getCategories: () => request<{ categories: WorkCategory[] }>('/api/categories'),
  createCategory: (payload: { name: string; color?: string }) =>
    request<{ category: WorkCategory }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateCategory: (id: string, payload: { name?: string; color?: string }) =>
    request<{ category: WorkCategory }>(`/api/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteCategory: (id: string) =>
    request<{ ok: boolean }>(`/api/categories/${id}`, { method: 'DELETE' }),

  // Uploads
  uploadReferenceImage: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ url: string; filename: string; size: number }>('/api/uploads', {
      method: 'POST',
      body: form
    });
  },
  uploadProductDocument: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{
      filename: string;
      size: number;
      char_count: number;
      truncated: boolean;
      text: string;
    }>('/api/uploads/document', {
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

  // Main Image Suite & A+ templates CRUD (strictly separated by template_type: 'suite' | 'aplus')
  getSuiteTemplates: (type?: 'suite' | 'aplus') =>
    request<{ templates: SuiteTemplate[] }>(`/api/suite-templates${type ? `?type=${type}` : ''}`),
  createSuiteTemplate: (payload: {
    template_type?: 'suite' | 'aplus';
    name: string;
    badge?: string;
    category?: string;
    cover_url?: string;
    description?: string;
    slots?: SuiteTemplateSlot[];
    aplus_slots?: SuiteTemplateSlot[];
  }) =>
    request<{ template: SuiteTemplate }>('/api/suite-templates', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateSuiteTemplate: (
    id: string,
    payload: {
      template_type?: 'suite' | 'aplus';
      name?: string;
      badge?: string;
      category?: string;
      cover_url?: string;
      description?: string;
      slots?: SuiteTemplateSlot[];
      aplus_slots?: SuiteTemplateSlot[];
    }
  ) =>
    request<{ template: SuiteTemplate }>(`/api/suite-templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteSuiteTemplate: (id: string) =>
    request<{ ok: boolean }>(`/api/suite-templates/${id}`, { method: 'DELETE' }),

  // Material / Asset Library CRUD
  getAssets: () => request<{ assets: AssetItem[] }>('/api/assets'),
  createAsset: (payload: {
    name: string;
    category?: string;
    image_url: string;
    notes?: string;
    default_template_id?: string;
  }) =>
    request<{ asset: AssetItem }>('/api/assets', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateAsset: (
    id: string,
    payload: {
      name?: string;
      category?: string;
      image_url?: string;
      notes?: string;
      default_template_id?: string;
    }
  ) =>
    request<{ asset: AssetItem }>(`/api/assets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteAsset: (id: string) =>
    request<{ ok: boolean }>(`/api/assets/${id}`, { method: 'DELETE' }),

  // Site Announcements CRUD (read: all users, write: admin only)
  getAnnouncements: () => request<{ announcements: AnnouncementItem[] }>('/api/announcements'),
  createAnnouncement: (payload: {
    title: string;
    tag?: string;
    content: string;
    is_pinned?: boolean;
  }) =>
    request<{ announcement: AnnouncementItem }>('/api/announcements', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateAnnouncement: (
    id: string,
    payload: {
      title?: string;
      tag?: string;
      content?: string;
      is_pinned?: boolean;
    }
  ) =>
    request<{ announcement: AnnouncementItem }>(`/api/announcements/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteAnnouncement: (id: string) =>
    request<{ ok: boolean }>(`/api/announcements/${id}`, { method: 'DELETE' }),

  // Prompts
  getPresets: () => request<{ presets: PromptPreset[] }>('/api/prompts/presets'),
  optimizePrompt: (payload: { prompt: string; media_type: 'image' | 'video'; provider_id?: string }) =>
    request<{ optimizedPrompt: string; source: string }>('/api/prompts/optimize', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};
