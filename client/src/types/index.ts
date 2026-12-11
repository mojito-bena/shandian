export type CreationMode = 't2i' | 'i2i' | 'ecom' | 'material' | 't2v' | 'i2v';
export type MediaType = 'image' | 'video';
export type AdapterType = 'mock' | 'openai-images' | 'openai-chat-image' | 'async-video';
export type GenerationStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'disabled';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  display_name: string;
  avatar_url: string;
  bio: string;
  role: UserRole;
  status: UserStatus;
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
  created_at: string;
  updated_at: string;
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
  duration?: number;
  count?: number;
  seed?: string;
  reference_image_url?: string;
  main_image_url?: string;
  reference_images?: string[];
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
