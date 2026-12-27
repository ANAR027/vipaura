import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isTransientOfflineError,
  OperationType,
} from './firebase';
import { LIVE_EMOJI_PRESETS, type LiveEmojiPreset } from './liveReactions';
import { clampString } from './validation';
import type { LiveGift, LiveGiftAnimation, LiveGiftPowerUp } from '../types';

const VALID_ANIMATIONS = new Set<LiveGiftAnimation>([
  'burst',
  'rain',
  'rocket',
  'crown',
  'pulse',
  'firework',
]);

const VALID_POWER_UPS = new Set<LiveGiftPowerUp>([
  'none',
  'x2',
  'x3',
  'fog',
  'hide',
  'freeze',
]);

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapLiveGift(id: string, d: Record<string, unknown>): LiveGift {
  const anim = String(d.animation || 'burst') as LiveGiftAnimation;
  const pwr = String(d.powerUp || 'none') as LiveGiftPowerUp;
  return {
    id: String(d.id || id),
    emoji: String(d.emoji || '🎁'),
    label: String(d.label || 'Hədiyyə'),
    mediaUrl: String(d.mediaUrl || ''),
    iconUrl: typeof d.iconUrl === 'string' && d.iconUrl.trim() ? d.iconUrl.trim() : undefined,
    vaCost:
      typeof d.vaCost === 'number'
        ? Math.max(1, Math.min(1_000_000, Math.floor(d.vaCost)))
        : 1,
    tapPoints:
      typeof d.tapPoints === 'number'
        ? Math.max(1, Math.min(1_000_000, Math.floor(d.tapPoints)))
        : 30,
    animation: VALID_ANIMATIONS.has(anim) ? anim : 'burst',
    powerUp: VALID_POWER_UPS.has(pwr) ? pwr : 'none',
    isSpecial: Boolean(d.isSpecial),
    active: d.active !== false,
    sortOrder:
      typeof d.sortOrder === 'number'
        ? Math.max(0, Math.min(10_000, Math.floor(d.sortOrder)))
        : 100,
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function defaultGradientForGift(gift: LiveGift): { gradient: string; glow: string } {
  const builtin = LIVE_EMOJI_PRESETS.find((p) => p.id === gift.id || p.emoji === gift.emoji);
  if (builtin) return { gradient: builtin.gradient, glow: builtin.glow };
  if (gift.powerUp === 'freeze') {
    return {
      gradient: 'from-cyan-300 via-sky-500 to-blue-600',
      glow: 'rgba(56,189,248,0.8)',
    };
  }
  if (gift.powerUp === 'hide') {
    return {
      gradient: 'from-purple-500 via-fuchsia-500 to-indigo-600',
      glow: 'rgba(168,85,247,0.8)',
    };
  }
  if (gift.powerUp === 'fog') {
    return {
      gradient: 'from-slate-400 via-slate-500 to-slate-700',
      glow: 'rgba(148,163,184,0.7)',
    };
  }
  if (gift.powerUp === 'x3') {
    return {
      gradient: 'from-amber-300 via-orange-500 to-rose-600',
      glow: 'rgba(249,115,22,0.85)',
    };
  }
  if (gift.powerUp === 'x2') {
    return {
      gradient: 'from-yellow-300 via-amber-400 to-orange-500',
      glow: 'rgba(250,204,21,0.82)',
    };
  }
  if (gift.animation === 'crown') {
    return {
      gradient: 'from-amber-300 via-yellow-500 to-orange-500',
      glow: 'rgba(245,158,11,0.82)',
    };
  }
  if (gift.animation === 'rocket') {
    return {
      gradient: 'from-violet-500 via-fuchsia-500 to-orange-400',
      glow: 'rgba(192,132,252,0.8)',
    };
  }
  return {
    gradient: 'from-fuchsia-500 via-rose-500 to-amber-400',
    glow: 'rgba(232,121,249,0.75)',
  };
}

export function liveGiftToPreset(gift: LiveGift): LiveEmojiPreset {
  const { gradient, glow } = defaultGradientForGift(gift);
  return {
    id: gift.id,
    emoji: gift.emoji,
    label: gift.label,
    tapPoints: gift.tapPoints,
    vaCost: gift.vaCost,
    gradient,
    glow,
    isSpecial: gift.isSpecial || gift.vaCost >= 10 || gift.powerUp !== 'none',
    mediaUrl: gift.mediaUrl || gift.iconUrl || undefined,
    iconUrl: gift.iconUrl || undefined,
    animation: gift.animation,
    powerUp: gift.powerUp,
    active: gift.active,
    sortOrder: gift.sortOrder,
  };
}

export function defaultPresetWithMeta(
  p: LiveEmojiPreset,
  idx: number
): LiveEmojiPreset {
  return {
    ...p,
    animation:
      p.animation ||
      (p.id === 'rocket'
        ? 'rocket'
        : p.id === 'crown'
          ? 'crown'
          : p.id === 'diamond'
            ? 'firework'
            : p.id === 'sparkles' || p.id === 'party_popper'
              ? 'rain'
              : p.isSpecial
                ? 'pulse'
                : 'burst'),
    powerUp: p.powerUp || 'none',
    active: true,
    sortOrder: idx + 1,
  };
}

export function mergeGiftsWithDefaults(dbGifts: LiveGift[]): LiveEmojiPreset[] {
  const byId = new Map<string, LiveGift>();
  (dbGifts || []).forEach((g) => {
    byId.set(g.id, g);
  });

  // Always preserve all 17 classic VA emoji presets (❤️, 🔥, 🌹, 😂, 👑, 💎 Almas, etc.)
  // untouched in their original order. If an admin explicitly saved an override doc
  // for a built-in id, apply that doc unless it was deactivated.
  const builtinIds = new Set<string>();
  const builtins: LiveEmojiPreset[] = [];
  LIVE_EMOJI_PRESETS.forEach((preset, idx) => {
    builtinIds.add(preset.id);
    const override = byId.get(preset.id);
    if (override) {
      if (override.active !== false) {
        builtins.push(liveGiftToPreset(override));
      }
    } else {
      builtins.push(defaultPresetWithMeta(preset, idx));
    }
  });

  // Append any extra custom GIF / PK power-up gifts added in Firestore
  const extras = (dbGifts || [])
    .filter((g) => !builtinIds.has(g.id) && g.active !== false)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.vaCost - b.vaCost)
    .map(liveGiftToPreset);

  return [...builtins, ...extras];
}

export function subscribeLiveGifts(
  onData: (gifts: LiveGift[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'liveGifts';
  const q = query(collection(db, path), orderBy('sortOrder', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapLiveGift(d.id, d.data() as Record<string, unknown>)));
    },
    (error) => {
      if (onError) onError(error);
      if (isTransientOfflineError(error) || !auth.currentUser) {
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertLiveGift(input: {
  id?: string;
  emoji: string;
  label: string;
  mediaUrl?: string;
  iconUrl?: string;
  vaCost: number;
  tapPoints: number;
  animation: LiveGiftAnimation;
  powerUp: LiveGiftPowerUp;
  isSpecial?: boolean;
  active?: boolean;
  sortOrder?: number;
}): Promise<string> {
  const cleanId = (input.id || `gift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  const emoji = clampString((input.emoji || '').trim() || '🎁', 16) || '🎁';
  const label = clampString((input.label || '').trim() || 'Hədiyyə', 40) || 'Hədiyyə';
  const mediaUrl = clampString((input.mediaUrl || '').trim(), 1000);
  const iconUrl = clampString((input.iconUrl || '').trim(), 1000);
  const vaCost = Math.max(1, Math.min(1_000_000, Math.floor(Number(input.vaCost) || 1)));
  const tapPoints = Math.max(
    1,
    Math.min(1_000_000, Math.floor(Number(input.tapPoints) || 30))
  );
  const animation: LiveGiftAnimation = VALID_ANIMATIONS.has(input.animation)
    ? input.animation
    : 'burst';
  const powerUp: LiveGiftPowerUp = VALID_POWER_UPS.has(input.powerUp)
    ? input.powerUp
    : 'none';
  const isSpecial = Boolean(
    input.isSpecial ??
      (vaCost >= 10 || powerUp !== 'none' || Boolean(mediaUrl) || Boolean(iconUrl))
  );
  const active = input.active !== false;
  const sortOrder = Math.max(0, Math.min(10_000, Math.floor(Number(input.sortOrder) || 100)));

  const ref = doc(db, 'liveGifts', cleanId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        emoji,
        label,
        mediaUrl,
        iconUrl,
        vaCost,
        tapPoints,
        animation,
        powerUp,
        isSpecial,
        active,
        sortOrder,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: cleanId,
        emoji,
        label,
        mediaUrl,
        iconUrl,
        vaCost,
        tapPoints,
        animation,
        powerUp,
        isSpecial,
        active,
        sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return cleanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `liveGifts/${cleanId}`);
    throw error;
  }
}

export async function deleteLiveGift(giftId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'liveGifts', giftId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `liveGifts/${giftId}`);
    throw error;
  }
}

export async function seedDefaultLiveGifts(): Promise<number> {
  const powerUpGifts: Array<{
    id: string;
    emoji: string;
    label: string;
    vaCost: number;
    tapPoints: number;
    animation: LiveGiftAnimation;
    powerUp: LiveGiftPowerUp;
    sortOrder: number;
  }> = [
    {
      id: 'pk_x2_glove',
      emoji: '🥊',
      label: '2 Qat Əlcək',
      vaCost: 20,
      tapPoints: 200,
      animation: 'pulse',
      powerUp: 'x2',
      sortOrder: 18,
    },
    {
      id: 'pk_fog_bomb',
      emoji: '🌫️',
      label: 'Duman Bombası',
      vaCost: 30,
      tapPoints: 300,
      animation: 'rain',
      powerUp: 'fog',
      sortOrder: 19,
    },
    {
      id: 'pk_hide_shield',
      emoji: '🔒',
      label: 'Xal Gizlət',
      vaCost: 40,
      tapPoints: 400,
      animation: 'pulse',
      powerUp: 'hide',
      sortOrder: 20,
    },
    {
      id: 'pk_freeze_ice',
      emoji: '❄️',
      label: 'Buz Dondurma',
      vaCost: 35,
      tapPoints: 350,
      animation: 'rain',
      powerUp: 'freeze',
      sortOrder: 21,
    },
    {
      id: 'pk_x3_gold',
      emoji: '🏆',
      label: '3 Qat Qızıl',
      vaCost: 100,
      tapPoints: 1000,
      animation: 'crown',
      powerUp: 'x3',
      sortOrder: 22,
    },
  ];

  try {
    const existingSnap = await getDocs(collection(db, 'liveGifts'));
    const existingIds = new Set<string>(existingSnap.docs.map((d) => d.id));

    const batch = writeBatch(db);
    let addedCount = 0;

    LIVE_EMOJI_PRESETS.forEach((p, idx) => {
      if (existingIds.has(p.id)) {
        return;
      }
      const ref = doc(db, 'liveGifts', p.id);
      const animation: LiveGiftAnimation =
        p.id === 'rocket'
          ? 'rocket'
          : p.id === 'crown'
          ? 'crown'
          : p.id === 'diamond'
          ? 'firework'
          : p.id === 'sparkles' || p.id === 'party_popper'
          ? 'rain'
          : p.isSpecial
          ? 'pulse'
          : 'burst';
      batch.set(ref, {
        id: p.id,
        emoji: p.emoji,
        label: clampString(p.label, 40),
        mediaUrl: p.mediaUrl || '',
        vaCost: p.vaCost,
        tapPoints: p.tapPoints,
        animation,
        powerUp: p.powerUp || 'none',
        isSpecial: Boolean(p.isSpecial),
        active: true,
        sortOrder: idx + 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addedCount += 1;
    });

    powerUpGifts.forEach((g) => {
      if (existingIds.has(g.id)) {
        return;
      }
      batch.set(doc(db, 'liveGifts', g.id), {
        id: g.id,
        emoji: g.emoji,
        label: g.label,
        mediaUrl: '',
        vaCost: g.vaCost,
        tapPoints: g.tapPoints,
        animation: g.animation,
        powerUp: g.powerUp,
        isSpecial: true,
        active: true,
        sortOrder: g.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addedCount += 1;
    });

    if (addedCount > 0) {
      await batch.commit();
    }
    return addedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'liveGifts');
    throw error;
  }
}
