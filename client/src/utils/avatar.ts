import type { StudioModel } from '../types';

export interface PresetAvatar {
  id: string;
  label: string;
  emoji: string;
  gradient: string;
}

export const PRESET_AVATARS: PresetAvatar[] = [
  { id: 'preset:lightning', label: '电光金', emoji: '⚡', gradient: 'from-amber-400 via-yellow-500 to-orange-500' },
  { id: 'preset:aurora', label: '极光紫', emoji: '✨', gradient: 'from-indigo-500 via-violet-500 to-fuchsia-500' },
  { id: 'preset:forest', label: '森翠绿', emoji: '🌿', gradient: 'from-emerald-400 via-green-500 to-teal-600' },
  { id: 'preset:ocean', label: '星海蓝', emoji: '🌊', gradient: 'from-sky-400 via-blue-500 to-indigo-600' },
  { id: 'preset:sunset', label: '落日橘', emoji: '🌅', gradient: 'from-rose-400 via-orange-500 to-amber-500' },
  { id: 'preset:cat', label: '灵感喵', emoji: '🐱', gradient: 'from-pink-400 via-rose-400 to-amber-400' }
];

export function getPresetAvatar(avatarUrl?: string): PresetAvatar | null {
  if (!avatarUrl || !avatarUrl.startsWith('preset:')) return null;
  return PRESET_AVATARS.find((p) => p.id === avatarUrl) || null;
}

export function isUploadedAvatar(avatarUrl?: string): boolean {
  return Boolean(avatarUrl && avatarUrl.startsWith('/media/avatars/'));
}

export function getModelUnitCredits(
  model: StudioModel | undefined,
  resolution = '1K',
  durationSec = 5
): number {
  if (!model) return 0;
  if (model.adapter_type === 'mock' || model.provider_type === 'mock') return 0;
  const pricing = model.pricing;
  if (!pricing) return model.media_type === 'video' ? 20 : 10;
  const resKey = String(resolution || (model.media_type === 'video' ? '720P' : '1K'))
    .trim()
    .toUpperCase();
  const rate =
    pricing.byResolution && pricing.byResolution[resKey] !== undefined
      ? pricing.byResolution[resKey]
      : (pricing.defaultCredits ?? 10);
  if (pricing.perSecond) {
    const safeSec = Math.max(1, Math.round(Number(durationSec) || 5));
    return rate * safeSec;
  }
  return rate;
}
