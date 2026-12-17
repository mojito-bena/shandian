export type CreationMode = 't2i' | 'i2i' | 'ecom' | 'material' | 'suite' | 'aplus' | 't2v' | 'i2v';
export type MediaType = 'image' | 'video';
export type AdapterType = 'mock' | 'scapi' | 'openai-images' | 'openai-chat-image' | 'async-video';
export type GenerationStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'disabled';

export interface ModelCapabilities {
  aspectRatios: string[];
  defaultAspectRatio: string;
  resolutions: string[];
  defaultResolution: string;
  durations?: number[];
  defaultDuration?: number;
  formats: string[];
  defaultFormat: string;
  formatLabels?: Record<string, string>;
  qualities?: string[];
  defaultQuality?: string;
  maxReferences: number;
  supportsReference: boolean;
  supportsFirstLastFrame?: boolean;
}

export interface ModelPricing {
  unit: string;
  perSecond?: boolean;
  defaultCredits: number;
  minCredits: number;
  maxCredits: number;
  byResolution: Record<string, number>;
  exchangeRate: number;
  note?: string;
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  display_name: string;
  avatar_url: string;
  bio: string;
  role: UserRole;
  status: UserStatus;
  credits: number;
  email_verified: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminUserRow extends AuthUser {
  last_login_ip?: string;
  generation_count: number;
}

export interface SiteConfig {
  site_name: string;
  allow_registration: boolean;
  site_announcement: string;
  require_email_verification: boolean;
  new_user_signup_credits?: number;
  smtp_configured: boolean;
}

export interface BootstrapState extends SiteConfig {
  initialized: boolean;
  user: AuthUser | null;
}

export interface AdminOverviewStats {
  total_users: number;
  active_users: number;
  disabled_users: number;
  admin_count: number;
  total_generations: number;
  succeeded_generations: number;
  failed_generations: number;
  running_generations: number;
  provider_count: number;
  model_count: number;
}

export interface AuditLogItem {
  id: number;
  level: 'info' | 'warn' | 'error' | 'security';
  category: string;
  action: string;
  actor_user_id: string | null;
  actor_username: string;
  target_type: string;
  target_id: string;
  ip_address: string;
  details: Record<string, any>;
  created_at: string;
}

export interface Provider {
  id: string;
  name: string;
  base_url: string;
  provider_type: string;
  has_api_key: boolean;
  api_key_masked: string;
  public_media_status?: { configured: boolean; mode: string };
  custom_headers: Record<string, string>;
  is_enabled: boolean;
  is_builtin: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdapterMeta {
  id: AdapterType;
  name: string;
  mediaTypes: MediaType[];
  description: string;
}

export interface StudioModel {
  id: string;
  provider_id: string;
  provider_name: string;
  provider_type: string;
  provider_has_key: boolean;
  display_name: string;
  model_key: string;
  media_type: MediaType;
  adapter_type: AdapterType;
  supports_reference: boolean;
  description: string;
  capabilities?: ModelCapabilities;
  pricing?: ModelPricing;
  config: Record<string, any>;
  is_enabled: boolean;
  sort_order: number;
}

export interface GenerationItem {
  id: string;
  user_id?: string | null;
  owner_username?: string;
  owner_email?: string;
  batch_id: string;
  mode: CreationMode;
  media_type: MediaType;
  status: GenerationStatus;
  progress: number;
  remote_task_id: string;
  remote_status: string;
  provider_id: string;
  provider_name: string;
  model_id: string;
  model_name: string;
  model_key: string;
  prompt: string;
  negative_prompt: string;
  aspect_ratio: string;
  resolution?: string;
  output_format?: string;
  size: string;
  duration: number | null;
  seed: string;
  reference_image_url: string;
  main_image_url: string;
  reference_images: string[];
  extra_params: Record<string, any>;
  output_url: string;
  remote_output_url: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  error_message: string;
  is_favorite: boolean;
  category_id?: string | null;
  category_name?: string;
  category_color?: string;
  credits_cost?: number;
  credits_refunded?: boolean;
  started_at_ms?: number | null;
  duration_ms?: number | null;
  created_at: string;
  updated_at: string;
}

export interface DailyCreditUsage {
  date: string;
  label: string;
  consumed: number;
  refunded: number;
  net_consumed: number;
  generations: number;
}

export interface ModelUsageStat {
  model_id: string;
  model_name: string;
  count: number;
  succeeded_count: number;
  failed_count: number;
  net_credits: number;
  avg_credits: number;
  share_percent: number;
  top_resolution: string;
  last_used_at: string;
}

export interface CreditSummaryResponse {
  balance: number;
  is_admin_exempt: boolean;
  exchange_rate: number;
  days: number;
  totals: {
    total_consumed: number;
    gross_consumed: number;
    total_refunded: number;
    total_recharged: number;
    today_consumed: number;
    month_consumed: number;
    total_generations: number;
    succeeded_generations: number;
    failed_generations: number;
  };
  daily_usage: DailyCreditUsage[];
  model_usage: ModelUsageStat[];
  preferences: {
    favorite_model: ModelUsageStat | null;
    top_models: ModelUsageStat[];
    favorite_mode: { mode: string; label: string; count: number; share_percent: number } | null;
    mode_breakdown: { mode: string; label: string; count: number; share_percent: number }[];
    favorite_resolution: string;
    favorite_aspect_ratio: string;
  };
}

export interface CreditTransaction {
  id: string;
  type: 'consume' | 'refund' | 'admin_grant' | 'admin_deduct' | 'signup_bonus';
  amount: number;
  balance_after: number;
  model_id: string;
  model_name: string;
  resolution: string;
  mode: string;
  mode_label: string;
  generation_id: string;
  note: string;
  created_at: string;
}

export interface CreditPricingModel {
  id: string;
  display_name: string;
  media_type: MediaType;
  description?: string;
  is_demo?: boolean;
  capabilities: ModelCapabilities;
  pricing: ModelPricing;
}

export interface WorkCategory {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  item_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface PromptPreset {
  title: string;
  media_type: MediaType;
  aspect_ratio: string;
  prompt: string;
}

export interface CreateGenerationPayload {
  mode: CreationMode;
  model_id: string;
  prompt: string;
  negative_prompt?: string;
  aspect_ratio: string;
  resolution?: string;
  output_format?: string;
  duration?: number;
  count?: number;
  seed?: string;
  reference_image_url?: string;
  main_image_url?: string;
  reference_images?: string[];
  extra_params?: Record<string, any>;
  idempotency_key?: string;
}

export interface AppSettings {
  ecom_default_prompt: string;
  initial_ecom_default_prompt: string;
  material_default_prompt: string;
  initial_material_default_prompt: string;
}

export interface EcomStyle {
  id: string;
  name: string;
  badge: string;
  prompt: string;
  is_default: boolean;
  sort_order: number;
}

export interface SuiteTemplateSlot {
  name: string;
  prompt: string;
}

export interface SuiteTemplate {
  id: string;
  user_id?: string | null;
  template_type?: 'suite' | 'aplus';
  name: string;
  badge: string;
  category?: string;
  cover_url?: string;
  description: string;
  slots: SuiteTemplateSlot[];
  aplus_slots?: SuiteTemplateSlot[];
  is_system: boolean;
  is_locked?: boolean;
  is_owner: boolean;
  can_edit: boolean;
  can_delete: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface AssetItem {
  id: string;
  user_id: string;
  name: string;
  category: string;
  image_url: string;
  notes: string;
  default_template_id: string;
  created_at: string;
  updated_at: string;
}

export type BrushReuseTarget = 'i2i' | 'suite' | 'aplus' | 'ecom' | 'material' | 'asset';

export interface BrushRegionAnnotation {
  id: string;
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  colorName: string;
  prompt: string;
}

export interface BrushDraftItem {
  id: string;
  title: string;
  url: string;
  sourceUrl: string;
  createdAt: string;
  compiledPrompt?: string;
  regions?: BrushRegionAnnotation[];
}

export interface AnnouncementItem {
  id: string;
  title: string;
  tag: string;
  content: string;
  is_pinned: boolean;
  author_id?: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
}
