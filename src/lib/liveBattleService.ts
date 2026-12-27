import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isTransientOfflineError,
  OperationType,
} from './firebase';
import { clampString, sanitizeUsername } from './validation';
import type {
  LiveGiftPowerUp,
  LivePkBattle,
  LivePkPowerUpState,
  LivePkSide,
  LivePkTopGifter,
} from '../types';

export const EMPTY_PK_EFFECTS: LivePkPowerUpState = {
  x2HostUntilMs: 0,
  x2OppUntilMs: 0,
  x3HostUntilMs: 0,
  x3OppUntilMs: 0,
  fogHostUntilMs: 0,
  fogOppUntilMs: 0,
  hideScoresUntilMs: 0,
  freezeHostUntilMs: 0,
  freezeOppUntilMs: 0,
};

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapEffects(raw: unknown): LivePkPowerUpState {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  return {
    x2HostUntilMs: num(e.x2HostUntilMs),
    x2OppUntilMs: num(e.x2OppUntilMs),
    x3HostUntilMs: num(e.x3HostUntilMs),
    x3OppUntilMs: num(e.x3OppUntilMs),
    fogHostUntilMs: num(e.fogHostUntilMs),
    fogOppUntilMs: num(e.fogOppUntilMs),
    hideScoresUntilMs: num(e.hideScoresUntilMs),
    freezeHostUntilMs: num(e.freezeHostUntilMs),
    freezeOppUntilMs: num(e.freezeOppUntilMs),
  };
}

function mapTopGifters(raw: unknown): LivePkTopGifter[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((g) => ({
      uid: String(g.uid || ''),
      username: String(g.username || 'istifadeci'),
      avatarUrl: String(g.avatarUrl || ''),
      points: typeof g.points === 'number' ? Math.max(0, Math.floor(g.points)) : 0,
      vaSent: typeof g.vaSent === 'number' ? Math.max(0, Math.floor(g.vaSent)) : 0,
    }))
    .slice(0, 10);
}

export function mapLivePkBattle(id: string, d: Record<string, unknown>): LivePkBattle {
  const status = d.status === 'ended' ? 'ended' : 'active';
  const winnerRaw = String(d.winner || 'none');
  const winner =
    winnerRaw === 'host' || winnerRaw === 'opponent' || winnerRaw === 'draw'
      ? winnerRaw
      : 'none';
  return {
    id: String(d.id || id),
    streamId: String(d.streamId || ''),
    opponentStreamId: String(d.opponentStreamId || ''),
    hostUid: String(d.hostUid || ''),
    hostUsername: String(d.hostUsername || 'evsahibi'),
    hostAvatarUrl: String(d.hostAvatarUrl || ''),
    opponentUid: String(d.opponentUid || ''),
    opponentUsername: String(d.opponentUsername || 'reqib'),
    opponentAvatarUrl: String(d.opponentAvatarUrl || ''),
    durationSec:
      typeof d.durationSec === 'number'
        ? Math.max(30, Math.min(3600, Math.floor(d.durationSec)))
        : 300,
    startedAtMs: typeof d.startedAtMs === 'number' ? Math.floor(d.startedAtMs) : Date.now(),
    endsAtMs: typeof d.endsAtMs === 'number' ? Math.floor(d.endsAtMs) : Date.now() + 300_000,
    status,
    hostScore: typeof d.hostScore === 'number' ? Math.max(0, Math.floor(d.hostScore)) : 0,
    opponentScore:
      typeof d.opponentScore === 'number' ? Math.max(0, Math.floor(d.opponentScore)) : 0,
    hostTaps: typeof d.hostTaps === 'number' ? Math.max(0, Math.floor(d.hostTaps)) : 0,
    opponentTaps:
      typeof d.opponentTaps === 'number' ? Math.max(0, Math.floor(d.opponentTaps)) : 0,
    hostVaEarned:
      typeof d.hostVaEarned === 'number' ? Math.max(0, Math.floor(d.hostVaEarned)) : 0,
    opponentVaEarned:
      typeof d.opponentVaEarned === 'number'
        ? Math.max(0, Math.floor(d.opponentVaEarned))
        : 0,
    winner,
    effects: mapEffects(d.effects),
    hostTopGifters: mapTopGifters(d.hostTopGifters),
    opponentTopGifters: mapTopGifters(d.opponentTopGifters),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

/**
 * Authoritatively determines which PK side a tap or participant action belongs to
 * directly from the battle document (prevents stale clients from crediting the wrong side).
 */
export function resolveAuthoritativePkSide(
  battle: Pick<LivePkBattle, 'streamId' | 'opponentStreamId' | 'hostUid' | 'opponentUid'>,
  opts: {
    sourceStreamId?: string;
    actorUid?: string;
    fallbackSide?: LivePkSide;
  }
): LivePkSide {
  const srcStream = (opts.sourceStreamId || '').trim();
  const actor = (opts.actorUid || '').trim();
  if (srcStream && battle.opponentStreamId) {
    if (srcStream === battle.opponentStreamId) return 'opponent';
    if (srcStream === battle.streamId) return 'host';
  }
  if (actor) {
    if (actor === battle.opponentUid) return 'opponent';
    if (actor === battle.hostUid) return 'host';
  }
  return opts.fallbackSide === 'opponent' ? 'opponent' : 'host';
}

export function getActivePkMultiplier(
  battle: LivePkBattle,
  side: LivePkSide,
  nowMs: number = Date.now()
): number {
  const isFinalBoost =
    battle.status === 'active' &&
    battle.endsAtMs - nowMs <= 30_000 &&
    battle.endsAtMs > nowMs;
  const eff = battle.effects;
  const hasX3 =
    side === 'host' ? eff.x3HostUntilMs > nowMs : eff.x3OppUntilMs > nowMs;
  const hasX2 =
    side === 'host' ? eff.x2HostUntilMs > nowMs : eff.x2OppUntilMs > nowMs;
  if (hasX3) return 3;
  if (hasX2) return 2;
  if (isFinalBoost) return 2;
  return 1;
}

export function applyPowerUpToEffects(
  effects: LivePkPowerUpState,
  side: LivePkSide,
  powerUp: LiveGiftPowerUp,
  nowMs: number = Date.now()
): LivePkPowerUpState {
  const next = { ...effects };
  if (powerUp === 'x2') {
    if (side === 'host') next.x2HostUntilMs = Math.max(next.x2HostUntilMs, nowMs) + 30_000;
    else next.x2OppUntilMs = Math.max(next.x2OppUntilMs, nowMs) + 30_000;
  } else if (powerUp === 'x3') {
    if (side === 'host') next.x3HostUntilMs = Math.max(next.x3HostUntilMs, nowMs) + 20_000;
    else next.x3OppUntilMs = Math.max(next.x3OppUntilMs, nowMs) + 20_000;
  } else if (powerUp === 'fog') {
    // Duman masks the rival's score for 20s
    if (side === 'host') next.fogOppUntilMs = Math.max(next.fogOppUntilMs, nowMs) + 20_000;
    else next.fogHostUntilMs = Math.max(next.fogHostUntilMs, nowMs) + 20_000;
  } else if (powerUp === 'hide') {
    // Xal Gizlətmə hides both scores for 20s
    next.hideScoresUntilMs = Math.max(next.hideScoresUntilMs, nowMs) + 20_000;
  } else if (powerUp === 'freeze') {
    // Dondurma freezes the rival side visually for 10s
    if (side === 'host') next.freezeOppUntilMs = Math.max(next.freezeOppUntilMs, nowMs) + 10_000;
    else next.freezeHostUntilMs = Math.max(next.freezeHostUntilMs, nowMs) + 10_000;
  }
  return next;
}

function mergeTopGifter(
  list: LivePkTopGifter[],
  gifter: { uid: string; username: string; avatarUrl: string; points: number; vaSent: number }
): LivePkTopGifter[] {
  const copy = list.map((item) => ({ ...item }));
  const existing = copy.find((item) => item.uid === gifter.uid);
  if (existing) {
    existing.points += gifter.points;
    existing.vaSent += gifter.vaSent;
    existing.username = gifter.username;
    existing.avatarUrl = gifter.avatarUrl;
  } else {
    copy.push({ ...gifter });
  }
  return copy
    .sort((a, b) => b.points - a.points || b.vaSent - a.vaSent)
    .slice(0, 10);
}

export async function createLivePkBattle(params: {
  streamId: string;
  opponentStreamId?: string;
  hostUid: string;
  hostUsername: string;
  hostAvatarUrl: string;
  opponentUid: string;
  opponentUsername: string;
  opponentAvatarUrl: string;
  durationSec?: number;
}): Promise<LivePkBattle> {
  const durationSec = Math.max(30, Math.min(3600, Math.floor(params.durationSec || 300)));
  const now = Date.now();
  const endsAtMs = now + durationSec * 1000;
  const battleRef = doc(collection(db, 'liveBattles'));
  const hostUsername = sanitizeUsername(params.hostUsername, params.hostUid);
  const opponentUsername = sanitizeUsername(params.opponentUsername, params.opponentUid);

  const payload = {
    id: battleRef.id,
    streamId: params.streamId,
    opponentStreamId: clampString(params.opponentStreamId || '', 128),
    hostUid: params.hostUid,
    hostUsername,
    hostAvatarUrl: clampString(params.hostAvatarUrl || '', 1000),
    opponentUid: params.opponentUid,
    opponentUsername,
    opponentAvatarUrl: clampString(params.opponentAvatarUrl || '', 1000),
    durationSec,
    startedAtMs: now,
    endsAtMs,
    status: 'active' as const,
    hostScore: 0,
    opponentScore: 0,
    hostTaps: 0,
    opponentTaps: 0,
    hostVaEarned: 0,
    opponentVaEarned: 0,
    winner: 'none' as const,
    effects: { ...EMPTY_PK_EFFECTS },
    hostTopGifters: [] as LivePkTopGifter[],
    opponentTopGifters: [] as LivePkTopGifter[],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(battleRef, payload);
    return {
      ...payload,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `liveBattles/${battleRef.id}`);
    throw error;
  }
}

export function subscribeStreamPkBattle(
  streamId: string,
  onData: (battle: LivePkBattle | null) => void
): () => void {
  if (!streamId) {
    onData(null);
    return () => {};
  }

  let primaryBattle: LivePkBattle | null = null;
  let secondaryBattle: LivePkBattle | null = null;

  const emitLatest = () => {
    const candidates = [primaryBattle, secondaryBattle].filter(
      (b): b is LivePkBattle => Boolean(b)
    );
    if (candidates.length === 0) {
      onData(null);
      return;
    }
    const active = candidates.filter((b) => b.status === 'active');
    const pool = active.length > 0 ? active : candidates;
    pool.sort((a, b) => b.startedAtMs - a.startedAtMs);
    onData(pool[0]);
  };

  const qPrimary = query(
    collection(db, 'liveBattles'),
    where('streamId', '==', streamId),
    limit(15)
  );
  const qSecondary = query(
    collection(db, 'liveBattles'),
    where('opponentStreamId', '==', streamId),
    limit(15)
  );

  const pickLatest = (docs: { id: string; data: () => Record<string, unknown> }[]) => {
    if (docs.length === 0) return null;
    const mapped = docs.map((d) => mapLivePkBattle(d.id, d.data()));
    const active = mapped.filter((b) => b.status === 'active');
    const pool = active.length > 0 ? active : mapped;
    pool.sort((a, b) => b.startedAtMs - a.startedAtMs);
    return pool[0];
  };

  const unsub1 = onSnapshot(
    qPrimary,
    (snap) => {
      primaryBattle = pickLatest(
        snap.docs.map((d) => ({
          id: d.id,
          data: () => d.data() as Record<string, unknown>,
        }))
      );
      emitLatest();
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) return;
      console.warn('PK battle primary listener error:', error);
    }
  );

  const unsub2 = onSnapshot(
    qSecondary,
    (snap) => {
      secondaryBattle = pickLatest(
        snap.docs.map((d) => ({
          id: d.id,
          data: () => d.data() as Record<string, unknown>,
        }))
      );
      emitLatest();
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) return;
      console.warn('PK battle opponent listener error:', error);
    }
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export async function recordPkBattleGiftPoints(params: {
  battleId: string;
  side: LivePkSide;
  basePoints: number;
  vaCost: number;
  powerUp?: LiveGiftPowerUp;
  sender: { uid: string; username: string; avatarUrl: string };
}): Promise<{ appliedPoints: number; multiplier: number; updated: LivePkBattle | null }> {
  const { battleId, side, basePoints, vaCost, powerUp = 'none', sender } = params;
  const ref = doc(db, 'liveBattles', battleId);
  try {
    let result: {
      appliedPoints: number;
      multiplier: number;
      updated: LivePkBattle | null;
    } = { appliedPoints: 0, multiplier: 1, updated: null };

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const current = mapLivePkBattle(snap.id, snap.data() as Record<string, unknown>);
      if (current.status !== 'active') return;

      const now = Date.now();
      const multiplier = getActivePkMultiplier(current, side, now);
      const appliedPoints = Math.max(1, Math.floor(basePoints)) * multiplier;
      const safeVa = Math.max(0, Math.floor(vaCost));

      const nextEffects =
        powerUp !== 'none'
          ? applyPowerUpToEffects(current.effects, side, powerUp, now)
          : current.effects;

      const gifterEntry = {
        uid: sender.uid,
        username: sanitizeUsername(sender.username, sender.uid),
        avatarUrl: clampString(sender.avatarUrl || '', 1000),
        points: appliedPoints,
        vaSent: safeVa,
      };

      const nextHostScore =
        side === 'host' ? current.hostScore + appliedPoints : current.hostScore;
      const nextOppScore =
        side === 'opponent'
          ? current.opponentScore + appliedPoints
          : current.opponentScore;
      const nextHostVa =
        side === 'host' ? current.hostVaEarned + safeVa : current.hostVaEarned;
      const nextOppVa =
        side === 'opponent'
          ? current.opponentVaEarned + safeVa
          : current.opponentVaEarned;
      const nextHostGifters =
        side === 'host'
          ? mergeTopGifter(current.hostTopGifters, gifterEntry)
          : current.hostTopGifters;
      const nextOppGifters =
        side === 'opponent'
          ? mergeTopGifter(current.opponentTopGifters, gifterEntry)
          : current.opponentTopGifters;

      tx.update(ref, {
        hostScore: nextHostScore,
        opponentScore: nextOppScore,
        hostVaEarned: nextHostVa,
        opponentVaEarned: nextOppVa,
        effects: nextEffects,
        hostTopGifters: nextHostGifters,
        opponentTopGifters: nextOppGifters,
        updatedAt: serverTimestamp(),
      });

      result = {
        appliedPoints,
        multiplier,
        updated: {
          ...current,
          hostScore: nextHostScore,
          opponentScore: nextOppScore,
          hostVaEarned: nextHostVa,
          opponentVaEarned: nextOppVa,
          effects: nextEffects,
          hostTopGifters: nextHostGifters,
          opponentTopGifters: nextOppGifters,
          updatedAtMs: now,
        },
      };
    });

    return result;
  } catch (error) {
    console.warn('PK battle gift score update skipped:', error);
    return { appliedPoints: 0, multiplier: 1, updated: null };
  }
}

export const PK_MAX_TAP_POINTS_PER_USER = 5;

const pkTapPointsFallback = new Map<string, number>();

function pkTapStorageKey(battleId: string, uid: string): string {
  return `vipaura_pk_tap_pts:${battleId}:${uid}`;
}

export function getPkTapPointsUsedForUser(battleId: string, uid: string): number {
  if (!battleId || !uid) return 0;
  const key = pkTapStorageKey(battleId, uid);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        return Math.min(PK_MAX_TAP_POINTS_PER_USER, parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return Math.min(PK_MAX_TAP_POINTS_PER_USER, pkTapPointsFallback.get(key) ?? 0);
}

/**
 * Consumes up to PK_MAX_TAP_POINTS_PER_USER (5) PK tap points for a user in a battle.
 * Returns how many of `taps` should be added to the PK score (remaining taps count as screen taps only).
 */
export function consumePkTapPointsForUser(
  battleId: string,
  uid: string,
  taps: number
): number {
  if (!battleId || !uid || taps <= 0) return 0;
  const key = pkTapStorageKey(battleId, uid);
  const used = getPkTapPointsUsedForUser(battleId, uid);
  const remaining = Math.max(0, PK_MAX_TAP_POINTS_PER_USER - used);
  const granted = Math.min(remaining, Math.floor(taps));
  if (granted > 0) {
    const nextUsed = used + granted;
    pkTapPointsFallback.set(key, nextUsed);
    try {
      window.localStorage.setItem(key, String(nextUsed));
    } catch {
      // ignore storage errors
    }
  }
  return granted;
}

export async function recordPkBattleTapPoints(params: {
  battleId: string;
  side: LivePkSide;
  taps: number;
  scorePoints?: number;
  sourceStreamId?: string;
  actorUid?: string;
}): Promise<number> {
  const { battleId, side, taps, scorePoints, sourceStreamId, actorUid } = params;
  const safeTaps = Math.max(1, Math.min(200, Math.floor(taps)));
  const safeScorePoints =
    typeof scorePoints === 'number' && Number.isFinite(scorePoints)
      ? Math.max(0, Math.min(PK_MAX_TAP_POINTS_PER_USER, Math.floor(scorePoints)))
      : Math.min(PK_MAX_TAP_POINTS_PER_USER, safeTaps);
  const ref = doc(db, 'liveBattles', battleId);
  try {
    let added = 0;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const current = mapLivePkBattle(snap.id, snap.data() as Record<string, unknown>);
      if (current.status !== 'active') return;
      // Resolve side authoritatively against the battle doc so each live room / host ALWAYS credits itself
      const resolvedSide = resolveAuthoritativePkSide(current, {
        sourceStreamId,
        actorUid: actorUid || auth.currentUser?.uid,
        fallbackSide: side,
      });
      // Like TikTok PK: only each user's first 5 taps count toward PK score;
      // ALL taps are always tracked in hostTaps/opponentTaps (and NEVER credit VA balance).
      added = safeScorePoints;
      const prevHostTaps = current.hostTaps ?? 0;
      const prevOppTaps = current.opponentTaps ?? 0;
      tx.update(ref, {
        hostScore: resolvedSide === 'host' ? current.hostScore + added : current.hostScore,
        opponentScore:
          resolvedSide === 'opponent' ? current.opponentScore + added : current.opponentScore,
        hostTaps: resolvedSide === 'host' ? prevHostTaps + safeTaps : prevHostTaps,
        opponentTaps: resolvedSide === 'opponent' ? prevOppTaps + safeTaps : prevOppTaps,
        updatedAt: serverTimestamp(),
      });
    });
    return added;
  } catch {
    return 0;
  }
}

export async function activatePkPowerUp(params: {
  battleId: string;
  side: LivePkSide;
  powerUp: LiveGiftPowerUp;
  sourceStreamId?: string;
  actorUid?: string;
}): Promise<LivePkPowerUpState | null> {
  if (params.powerUp === 'none') return null;
  const ref = doc(db, 'liveBattles', params.battleId);
  try {
    let nextEffects: LivePkPowerUpState | null = null;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const current = mapLivePkBattle(snap.id, snap.data() as Record<string, unknown>);
      if (current.status !== 'active') return;
      const resolvedSide = resolveAuthoritativePkSide(current, {
        sourceStreamId: params.sourceStreamId,
        actorUid: params.actorUid || auth.currentUser?.uid,
        fallbackSide: params.side,
      });
      nextEffects = applyPowerUpToEffects(
        current.effects,
        resolvedSide,
        params.powerUp,
        Date.now()
      );
      tx.update(ref, {
        effects: nextEffects,
        updatedAt: serverTimestamp(),
      });
    });
    return nextEffects;
  } catch (error) {
    console.warn('PK power-up update error:', error);
    return null;
  }
}

export async function endLivePkBattle(
  battleId: string,
  hostScore: number,
  opponentScore: number
): Promise<'host' | 'opponent' | 'draw'> {
  const winner: 'host' | 'opponent' | 'draw' =
    hostScore > opponentScore
      ? 'host'
      : opponentScore > hostScore
      ? 'opponent'
      : 'draw';
  try {
    await updateDoc(doc(db, 'liveBattles', battleId), {
      status: 'ended',
      winner,
      endsAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('PK battle end error:', error);
  }
  return winner;
}
