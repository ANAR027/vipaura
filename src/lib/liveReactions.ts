import type { LiveGiftAnimation, LiveGiftPowerUp } from '../types';

export interface LiveEmojiPreset {
  id: string;
  emoji: string;
  label: string;
  tapPoints: number;
  vaCost: number;
  gradient: string;
  glow: string;
  isSpecial?: boolean;
  mediaUrl?: string;
  iconUrl?: string;
  animation?: LiveGiftAnimation;
  powerUp?: LiveGiftPowerUp;
  active?: boolean;
  sortOrder?: number;
}

export const LIVE_EMOJI_PRESETS: LiveEmojiPreset[] = [
  {
    id: 'heart',
    emoji: '❤️',
    label: 'Ürək',
    tapPoints: 30,
    vaCost: 1,
    gradient: 'from-rose-500 via-pink-500 to-red-500',
    glow: 'rgba(244,63,94,0.65)',
  },
  {
    id: 'fire',
    emoji: '🔥',
    label: 'Alov',
    tapPoints: 30,
    vaCost: 1,
    gradient: 'from-amber-400 via-orange-500 to-red-600',
    glow: 'rgba(249,115,22,0.72)',
    isSpecial: true,
  },
  {
    id: 'rose',
    emoji: '🌹',
    label: 'Gül',
    tapPoints: 30,
    vaCost: 1,
    gradient: 'from-pink-500 via-rose-500 to-red-600',
    glow: 'rgba(236,72,153,0.72)',
    isSpecial: true,
  },
  {
    id: 'laugh',
    emoji: '😂',
    label: 'Gülüş',
    tapPoints: 30,
    vaCost: 1,
    gradient: 'from-yellow-400 via-amber-400 to-orange-500',
    glow: 'rgba(250,204,21,0.6)',
  },
  {
    id: 'crown',
    emoji: '👑',
    label: 'Tac',
    tapPoints: 100,
    vaCost: 5,
    gradient: 'from-amber-300 via-yellow-500 to-orange-500',
    glow: 'rgba(245,158,11,0.8)',
    isSpecial: true,
  },
  {
    id: 'diamond',
    emoji: '💎',
    label: 'Almas',
    tapPoints: 500,
    vaCost: 50,
    gradient: 'from-cyan-300 via-sky-500 to-indigo-500',
    glow: 'rgba(56,189,248,0.8)',
    isSpecial: true,
  },
  {
    id: 'clap',
    emoji: '👏',
    label: 'Alqış',
    tapPoints: 100,
    vaCost: 5,
    gradient: 'from-amber-300 via-yellow-400 to-lime-400',
    glow: 'rgba(250,204,21,0.58)',
    isSpecial: true,
  },
  {
    id: 'party_popper',
    emoji: '🎉',
    label: 'Təbrik zurna',
    tapPoints: 200,
    vaCost: 15,
    gradient: 'from-fuchsia-500 via-rose-500 to-amber-400',
    glow: 'rgba(232,121,249,0.76)',
    isSpecial: true,
  },
  {
    id: 'rocket',
    emoji: '🚀',
    label: 'Raket',
    tapPoints: 500,
    vaCost: 50,
    gradient: 'from-violet-500 via-fuchsia-500 to-orange-400',
    glow: 'rgba(192,132,252,0.8)',
    isSpecial: true,
  },
  {
    id: 'bolt',
    emoji: '⚡',
    label: 'İldırım',
    tapPoints: 300,
    vaCost: 25,
    gradient: 'from-yellow-300 via-amber-400 to-cyan-400',
    glow: 'rgba(250,204,21,0.78)',
    isSpecial: true,
  },
  {
    id: 'party',
    emoji: '🥳',
    label: 'Bayram',
    tapPoints: 200,
    vaCost: 15,
    gradient: 'from-fuchsia-500 via-pink-500 to-yellow-400',
    glow: 'rgba(232,121,249,0.72)',
    isSpecial: true,
  },
  {
    id: 'heart_eyes',
    emoji: '😍',
    label: 'Heyran',
    tapPoints: 300,
    vaCost: 25,
    gradient: 'from-pink-400 via-rose-500 to-amber-400',
    glow: 'rgba(244,114,182,0.68)',
    isSpecial: true,
  },
  {
    id: 'hundred',
    emoji: '💯',
    label: '100%',
    tapPoints: 100,
    vaCost: 5,
    gradient: 'from-red-500 via-rose-600 to-orange-500',
    glow: 'rgba(239,68,68,0.7)',
    isSpecial: true,
  },
  {
    id: 'star_struck',
    emoji: '🤩',
    label: 'Ulduz göz',
    tapPoints: 200,
    vaCost: 15,
    gradient: 'from-yellow-300 via-amber-400 to-fuchsia-500',
    glow: 'rgba(251,191,36,0.68)',
    isSpecial: true,
  },
  {
    id: 'music',
    emoji: '🎵',
    label: 'Mahnı',
    tapPoints: 150,
    vaCost: 10,
    gradient: 'from-cyan-400 via-fuchsia-500 to-rose-500',
    glow: 'rgba(232,121,249,0.68)',
    isSpecial: true,
  },
  {
    id: 'sparkles',
    emoji: '✨',
    label: 'Ulduzlar',
    tapPoints: 150,
    vaCost: 10,
    gradient: 'from-amber-200 via-yellow-400 to-sky-400',
    glow: 'rgba(253,224,71,0.75)',
    isSpecial: true,
  },
  {
    id: 'wow',
    emoji: '😮',
    label: 'Təəccüb',
    tapPoints: 50,
    vaCost: 2,
    gradient: 'from-sky-400 via-indigo-500 to-fuchsia-500',
    glow: 'rgba(99,102,241,0.65)',
  },
];

export const QUICK_LIVE_EMOJIS = LIVE_EMOJI_PRESETS.slice(0, 6);

export const POWER_UP_META: Record<
  LiveGiftPowerUp,
  { label: string; short: string; emoji: string; badgeClass: string }
> = {
  none: { label: 'Yoxdur', short: '', emoji: '', badgeClass: '' },
  x2: {
    label: '2 Qat (30 san)',
    short: '2×',
    emoji: '⚡',
    badgeClass: 'bg-amber-500/90 text-slate-950',
  },
  x3: {
    label: '3 Qat Qızıl (20 san)',
    short: '3×',
    emoji: '🔥',
    badgeClass: 'bg-gradient-to-r from-amber-400 to-rose-500 text-white',
  },
  fog: {
    label: 'Duman (20 san)',
    short: 'DUMAN',
    emoji: '🌫️',
    badgeClass: 'bg-slate-600/90 text-slate-100',
  },
  hide: {
    label: 'Xal gizlət (20 san)',
    short: 'GİZLİ',
    emoji: '🔒',
    badgeClass: 'bg-purple-600/90 text-white',
  },
  freeze: {
    label: 'Dondurma (10 san)',
    short: 'BUZ',
    emoji: '❄️',
    badgeClass: 'bg-cyan-500/90 text-slate-950',
  },
};

export function getLiveEmojiPreset(
  emoji: string,
  catalog?: LiveEmojiPreset[],
  giftId?: string
): LiveEmojiPreset {
  const source = catalog && catalog.length > 0 ? catalog : LIVE_EMOJI_PRESETS;
  if (giftId) {
    const byId = source.find((item) => item.id === giftId);
    if (byId) return byId;
  }
  return (
    source.find((item) => item.emoji === emoji) ||
    LIVE_EMOJI_PRESETS.find((item) => item.emoji === emoji) || {
      id: giftId || 'custom',
      emoji,
      label: 'Reaksiya',
      tapPoints: 1,
      vaCost: 1,
      gradient: 'from-rose-500 via-fuchsia-500 to-amber-400',
      glow: 'rgba(244,63,94,0.65)',
      animation: 'burst',
      powerUp: 'none',
    }
  );
}

export function getLiveEmojiTapPoints(
  emoji: string,
  catalog?: LiveEmojiPreset[],
  giftId?: string
): number {
  return getLiveEmojiPreset(emoji, catalog, giftId).tapPoints;
}

export function getLiveEmojiVaCost(
  emoji: string,
  catalog?: LiveEmojiPreset[],
  giftId?: string
): number {
  return getLiveEmojiPreset(emoji, catalog, giftId).vaCost;
}

const EMOJI_SEGMENT_RE =
  /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu;

export function splitTextWithEmojis(
  text: string
): { value: string; isEmoji: boolean }[] {
  if (!text) return [];
  const parts: { value: string; isEmoji: boolean }[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(EMOJI_SEGMENT_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      parts.push({ value: text.slice(lastIndex, idx), isEmoji: false });
    }
    parts.push({ value: match[0], isEmoji: true });
    lastIndex = idx + match[0].length;
  }
  if (lastIndex < text.length) {
    parts.push({ value: text.slice(lastIndex), isEmoji: false });
  }
  return parts;
}
