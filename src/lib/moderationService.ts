import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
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
import { clampString } from './validation';
import type {
  AccountAppeal,
  AccountAppealStatus,
  UserModerationState,
} from '../types';

export const LIVE_BAN_MS = 48 * 60 * 60 * 1000; // 48 saat
export const ACCOUNT_BAN_MS = 5 * 24 * 60 * 60 * 1000; // 5 gün
export const WEEK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // 1 həftə
export const STRIKES_FOR_ACCOUNT_BAN = 3;

export interface AdminBlockDurationOption {
  id: '1d' | '3d' | '7d';
  shortLabel: string;
  durationLabel: string;
  ms: number;
}

export const ADMIN_BLOCK_DURATIONS: readonly AdminBlockDurationOption[] = [
  {
    id: '1d',
    shortLabel: '1 gün',
    durationLabel: '1 günlük',
    ms: 24 * 60 * 60 * 1000,
  },
  {
    id: '3d',
    shortLabel: '3 gün',
    durationLabel: '3 günlük',
    ms: 3 * 24 * 60 * 60 * 1000,
  },
  {
    id: '7d',
    shortLabel: '1 həftə',
    durationLabel: '1 həftəlik',
    ms: 7 * 24 * 60 * 60 * 1000,
  },
] as const;

export interface FrameScanResult {
  flagged: boolean;
  category: 'clean' | 'nudity' | 'intimate_parts' | 'underwear';
  confidence: number;
  reasonAz: string;
  deletedMedia: boolean;
  unavailable?: boolean;
}

export interface ViolationOutcome {
  state: UserModerationState;
  warningsInWeek: number;
  liveBlockedJustTriggered: boolean;
  accountBlockedJustTriggered: boolean;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return 0;
}

function mapModerationDoc(uid: string, d: Record<string, unknown>): UserModerationState {
  const rawStrikes = Array.isArray(d.strikeTimestampsMs) ? d.strikeTimestampsMs : [];
  const strikeTimestampsMs = rawStrikes
    .map((n) => Math.floor(Number(n)))
    .filter((n) => Number.isFinite(n) && n >= 0)
    .slice(-25);

  const now = Date.now();
  const activeWeekCount = strikeTimestampsMs.filter((ts) => ts >= now - WEEK_WINDOW_MS).length;

  return {
    uid,
    strikeTimestampsMs,
    warningsInWeek: Math.max(activeWeekCount, Math.floor(Number(d.warningsInWeek) || 0)),
    liveBlockedUntilMs: Math.max(0, Math.floor(Number(d.liveBlockedUntilMs) || 0)),
    accountBlockedUntilMs: Math.max(0, Math.floor(Number(d.accountBlockedUntilMs) || 0)),
    lastViolationType:
      d.lastViolationType === 'live' || d.lastViolationType === 'video'
        ? d.lastViolationType
        : 'none',
    lastViolationReason: String(d.lastViolationReason || ''),
    accountBlockReason:
      typeof d.accountBlockReason === 'string' ? d.accountBlockReason : '',
    accountBlockDurationLabel:
      typeof d.accountBlockDurationLabel === 'string'
        ? d.accountBlockDurationLabel
        : '',
    accountBlockedByUid:
      typeof d.accountBlockedByUid === 'string' ? d.accountBlockedByUid : '',
    accountBlockedByName:
      typeof d.accountBlockedByName === 'string' ? d.accountBlockedByName : '',
    accountBlockedAtMs: Math.max(0, Math.floor(Number(d.accountBlockedAtMs) || 0)),
    accountDeleted: Boolean(d.accountDeleted),
    accountDeletedAtMs: Math.max(0, Math.floor(Number(d.accountDeletedAtMs) || 0)),
    accountDeletedByUid:
      typeof d.accountDeletedByUid === 'string' ? d.accountDeletedByUid : '',
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapAppealDoc(id: string, d: Record<string, unknown>): AccountAppeal {
  const statusRaw = String(d.status || 'pending');
  const status: AccountAppealStatus =
    statusRaw === 'approved' || statusRaw === 'rejected'
      ? statusRaw
      : 'pending';
  return {
    id: String(d.id || id),
    uid: String(d.uid || ''),
    username: String(d.username || 'istifadeci'),
    displayName: String(d.displayName || 'İstifadəçi'),
    avatarUrl: String(d.avatarUrl || ''),
    message: String(d.message || ''),
    blockReasonSnapshot: String(d.blockReasonSnapshot || ''),
    blockDurationLabel: String(d.blockDurationLabel || ''),
    blockedUntilMs: Math.max(0, Math.floor(Number(d.blockedUntilMs) || 0)),
    isDeletedSnapshot: Boolean(d.isDeletedSnapshot),
    status,
    adminReply: String(d.adminReply || ''),
    reviewedByUid: String(d.reviewedByUid || ''),
    reviewedByName: String(d.reviewedByName || ''),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

export function formatRemainingBlockTimeAz(untilMs: number): string {
  const diff = Math.max(0, untilMs - Date.now());
  if (diff <= 0) return '0 dəqiqə';
  const totalMin = Math.ceil(diff / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} gün`);
  if (hours > 0) parts.push(`${hours} saat`);
  if (days === 0 && mins > 0) parts.push(`${mins} dəqiqə`);
  return parts.join(' ') || '1 dəqiqə';
}

export function captureLiveVideoFrameBase64(videoEl: HTMLVideoElement | null): string | null {
  if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) {
    return null;
  }
  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  const scale = Math.min(1, 384 / Math.max(vw, vh));
  const cw = Math.max(64, Math.round(vw * scale));
  const ch = Math.max(64, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    ctx.drawImage(videoEl, 0, 0, cw, ch);
    return canvas.toDataURL('image/jpeg', 0.76);
  } catch {
    return null;
  }
}

export async function extractVideoFramesBase64(
  fileOrUrl: File | string,
  count = 4
): Promise<string[]> {
  let srcUrl = '';
  let ownsObjectUrl = false;
  if (typeof fileOrUrl === 'string') {
    srcUrl = fileOrUrl;
  } else {
    srcUrl = URL.createObjectURL(fileOrUrl);
    ownsObjectUrl = true;
  }
  if (!srcUrl) return [];

  return new Promise<string[]>((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    const frames: string[] = [];
    let finished = false;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(overallTimer);
      video.onloadedmetadata = null;
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore
      }
      if (ownsObjectUrl) {
        URL.revokeObjectURL(srcUrl);
      }
      resolve(frames);
    };

    const overallTimer = window.setTimeout(cleanup, 9000);

    const drawCurrentFrame = () => {
      const captured = captureLiveVideoFrameBase64(video);
      if (captured) frames.push(captured);
    };

    const ratios = [0.12, 0.35, 0.6, 0.85].slice(0, Math.max(1, Math.min(4, count)));
    let stepIndex = 0;
    let seekTargets: number[] = [];

    const seekNext = () => {
      if (finished) return;
      if (stepIndex >= seekTargets.length) {
        cleanup();
        return;
      }
      const target = seekTargets[stepIndex];
      try {
        video.currentTime = target;
      } catch {
        drawCurrentFrame();
        cleanup();
      }
    };

    video.onloadeddata = () => {
      if (finished) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      if (dur <= 0.4) {
        drawCurrentFrame();
        cleanup();
        return;
      }
      seekTargets = ratios.map((r) =>
        Math.max(0.05, Math.min(dur - 0.05, dur * r))
      );
      seekNext();
    };

    video.onseeked = () => {
      if (finished) return;
      drawCurrentFrame();
      stepIndex += 1;
      seekNext();
    };

    video.onerror = cleanup;
    video.src = srcUrl;
  });
}

export async function scanFramesForViolation(params: {
  frames: string[];
  context: 'live' | 'video';
  mediaUrl?: string;
  streamId?: string;
}): Promise<FrameScanResult> {
  const validFrames = params.frames.filter((f) => typeof f === 'string' && f.length > 32).slice(0, 6);
  if (validFrames.length === 0) {
    return {
      flagged: false,
      category: 'clean',
      confidence: 0,
      reasonAz: '',
      deletedMedia: false,
      unavailable: true,
    };
  }

  try {
    const res = await fetch('/api/moderation/scan-frames', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        frames: validFrames,
        context: params.context,
        mediaUrl: params.mediaUrl || '',
        streamId: params.streamId || '',
      }),
    });

    if (!res.ok) {
      return {
        flagged: false,
        category: 'clean',
        confidence: 0,
        reasonAz: '',
        deletedMedia: false,
        unavailable: true,
      };
    }

    const data = (await res.json()) as Partial<FrameScanResult>;
    return {
      flagged: Boolean(data.flagged),
      category:
        data.category === 'nudity' ||
        data.category === 'intimate_parts' ||
        data.category === 'underwear'
          ? data.category
          : 'clean',
      confidence: typeof data.confidence === 'number' ? data.confidence : 0,
      reasonAz:
        typeof data.reasonAz === 'string' && data.reasonAz.trim()
          ? data.reasonAz.trim()
          : 'Çılpaq və ya alt paltarı / intim görüntü aşkarlandı.',
      deletedMedia: Boolean(data.deletedMedia),
    };
  } catch {
    return {
      flagged: false,
      category: 'clean',
      confidence: 0,
      reasonAz: '',
      deletedMedia: false,
      unavailable: true,
    };
  }
}

export function subscribeUserModeration(
  uid: string,
  onData: (state: UserModerationState | null) => void
): () => void {
  const path = `userModeration/${uid}`;
  return onSnapshot(
    doc(db, 'userModeration', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapModerationDoc(uid, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeAllUserModerations(
  onData: (map: Record<string, UserModerationState>) => void
): () => void {
  const path = 'userModeration';
  const q = query(collection(db, 'userModeration'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const next: Record<string, UserModerationState> = {};
      snap.forEach((docSnap) => {
        next[docSnap.id] = mapModerationDoc(
          docSnap.id,
          docSnap.data() as Record<string, unknown>
        );
      });
      onData(next);
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      console.warn('userModeration list error:', error);
    }
  );
}

export async function submitModerationSpamReport(
  uid: string,
  rawTargetId: string,
  contextLabel: 'live' | 'video',
  reasonAz: string
): Promise<void> {
  const sanitizedTarget = rawTargetId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || uid;
  const reportRef = doc(collection(db, 'reports'));
  try {
    await setDoc(reportRef, {
      reporterId: uid,
      targetId: sanitizedTarget,
      convId: contextLabel === 'live' ? 'moderation_live' : 'moderation_video',
      reason: 'spam',
      details: clampString(
        `Avtomatik spam (${contextLabel === 'live' ? 'Canlı yayım' : 'Video paylaşımı'}): ${reasonAz}`,
        500
      ),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Do not fail violation flow if report logging hits offline/transient error
  }
}

export async function recordModerationViolation(
  uid: string,
  kind: 'live' | 'video',
  reasonAz: string,
  targetId?: string
): Promise<ViolationOutcome> {
  const modRef = doc(db, 'userModeration', uid);
  const path = `userModeration/${uid}`;
  const now = Math.floor(Date.now());
  const cleanReason = clampString(
    reasonAz || 'Çılpaq və ya alt paltarı / intim görüntülər aşkarlandı.',
    300
  );

  let existingData: UserModerationState | null = null;
  let exists = false;
  try {
    const snap = await getDoc(modRef);
    if (snap.exists()) {
      exists = true;
      existingData = mapModerationDoc(uid, snap.data() as Record<string, unknown>);
    }
  } catch (err) {
    if (!isTransientOfflineError(err)) {
      console.warn('Moderation read warning:', err);
    }
  }

  const recentStrikes = (existingData?.strikeTimestampsMs || []).filter(
    (ts) => ts >= now - WEEK_WINDOW_MS && ts <= now + 60_000
  );
  const updatedStrikes = [...recentStrikes, now].slice(-25);
  const warningsInWeek = Math.min(25, updatedStrikes.length);

  const prevLiveBan = existingData?.liveBlockedUntilMs || 0;
  const prevAccountBan = existingData?.accountBlockedUntilMs || 0;

  const liveBlockedUntilMs =
    kind === 'live' ? Math.max(prevLiveBan, now + LIVE_BAN_MS) : prevLiveBan;
  const accountBlockedUntilMs =
    warningsInWeek >= STRIKES_FOR_ACCOUNT_BAN
      ? Math.max(prevAccountBan, now + ACCOUNT_BAN_MS)
      : prevAccountBan;

  const updateFields = {
    strikeTimestampsMs: updatedStrikes,
    warningsInWeek,
    liveBlockedUntilMs,
    accountBlockedUntilMs,
    lastViolationType: kind,
    lastViolationReason: cleanReason,
    updatedAt: serverTimestamp(),
  };

  try {
    if (exists) {
      await updateDoc(modRef, updateFields);
    } else {
      await setDoc(modRef, {
        uid,
        ...updateFields,
      });
    }
  } catch (error) {
    if (!isTransientOfflineError(error)) {
      handleFirestoreError(
        error,
        exists ? OperationType.UPDATE : OperationType.CREATE,
        path
      );
    }
  }

  await submitModerationSpamReport(uid, targetId || uid, kind, cleanReason);

  return {
    state: {
      uid,
      strikeTimestampsMs: updatedStrikes,
      warningsInWeek,
      liveBlockedUntilMs,
      accountBlockedUntilMs,
      lastViolationType: kind,
      lastViolationReason: cleanReason,
      updatedAtMs: now,
    },
    warningsInWeek,
    liveBlockedJustTriggered: kind === 'live',
    accountBlockedJustTriggered: warningsInWeek >= STRIKES_FOR_ACCOUNT_BAN,
  };
}

export async function adminSetAccountBlock(params: {
  targetUid: string;
  durationMs: number;
  durationLabel: string;
  reason: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const { targetUid, durationMs, durationLabel, reason, adminUid, adminName } = params;
  if (!targetUid || targetUid === adminUid) {
    throw new Error('Rəhbər Admin hesabı bloklana bilməz.');
  }
  const modRef = doc(db, 'userModeration', targetUid);
  const path = `userModeration/${targetUid}`;
  const now = Math.floor(Date.now());
  const isBlocking = durationMs > 0;
  const cleanReason = clampString(reason.trim(), 500);
  const cleanLabel = clampString(durationLabel.trim(), 40);
  const cleanAdminName = clampString(adminName.trim() || 'Rəhbər Admin', 80);

  let exists = false;
  let existingData: UserModerationState | null = null;
  try {
    const snap = await getDoc(modRef);
    if (snap.exists()) {
      exists = true;
      existingData = mapModerationDoc(targetUid, snap.data() as Record<string, unknown>);
    }
  } catch (err) {
    if (!isTransientOfflineError(err)) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  const basePayload = {
    uid: targetUid,
    strikeTimestampsMs: existingData?.strikeTimestampsMs || [],
    warningsInWeek: existingData?.warningsInWeek || 0,
    liveBlockedUntilMs: isBlocking ? existingData?.liveBlockedUntilMs || 0 : 0,
    accountBlockedUntilMs: isBlocking ? now + Math.floor(durationMs) : 0,
    lastViolationType: existingData?.lastViolationType || 'none',
    lastViolationReason: existingData?.lastViolationReason || '',
    accountBlockReason: isBlocking ? cleanReason : '',
    accountBlockDurationLabel: isBlocking ? cleanLabel : '',
    accountBlockedByUid: adminUid,
    accountBlockedByName: cleanAdminName,
    accountBlockedAtMs: isBlocking ? now : 0,
    accountDeleted: isBlocking ? Boolean(existingData?.accountDeleted) : false,
    accountDeletedAtMs: isBlocking ? existingData?.accountDeletedAtMs || 0 : 0,
    accountDeletedByUid: isBlocking ? existingData?.accountDeletedByUid || '' : '',
    updatedAt: serverTimestamp(),
  };

  try {
    if (exists) {
      await updateDoc(modRef, basePayload);
    } else {
      await setDoc(modRef, basePayload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      exists ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function adminDeleteUserAccount(params: {
  targetUid: string;
  reason: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const { targetUid, reason, adminUid, adminName } = params;
  if (!targetUid || targetUid === adminUid) {
    throw new Error('Rəhbər Admin hesabı silinə bilməz.');
  }
  const modRef = doc(db, 'userModeration', targetUid);
  const path = `userModeration/${targetUid}`;
  const now = Math.floor(Date.now());
  const cleanReason = clampString(
    reason.trim() || 'Hesab Rəhbərlik tərəfindən silinib.',
    500
  );
  const cleanAdminName = clampString(adminName.trim() || 'Rəhbər Admin', 80);

  let exists = false;
  let existingData: UserModerationState | null = null;
  try {
    const snap = await getDoc(modRef);
    if (snap.exists()) {
      exists = true;
      existingData = mapModerationDoc(targetUid, snap.data() as Record<string, unknown>);
    }
  } catch (err) {
    if (!isTransientOfflineError(err)) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  const payload = {
    uid: targetUid,
    strikeTimestampsMs: existingData?.strikeTimestampsMs || [],
    warningsInWeek: existingData?.warningsInWeek || 0,
    liveBlockedUntilMs: existingData?.liveBlockedUntilMs || 0,
    accountBlockedUntilMs: existingData?.accountBlockedUntilMs || 0,
    lastViolationType: existingData?.lastViolationType || 'none',
    lastViolationReason: existingData?.lastViolationReason || '',
    accountBlockReason: cleanReason,
    accountBlockDurationLabel: 'Hesab silinib',
    accountBlockedByUid: adminUid,
    accountBlockedByName: cleanAdminName,
    accountBlockedAtMs: now,
    accountDeleted: true,
    accountDeletedAtMs: now,
    accountDeletedByUid: adminUid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (exists) {
      await updateDoc(modRef, payload);
    } else {
      await setDoc(modRef, payload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      exists ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }

  // Revoke any delegated admin & finance privileges and remove public profile document
  await Promise.all([
    deleteDoc(doc(db, 'admins', targetUid)).catch(() => {}),
    deleteDoc(doc(db, 'vaBalanceAdmins', targetUid)).catch(() => {}),
    deleteDoc(doc(db, 'vaTopupSellers', `user_${targetUid}`)).catch(() => {}),
    deleteDoc(doc(db, 'users', targetUid)).catch((err) => {
      console.warn('User profile delete warning:', err);
    }),
  ]);
}

export async function submitAccountAppeal(params: {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  message: string;
  blockReasonSnapshot: string;
  blockDurationLabel: string;
  blockedUntilMs: number;
  isDeletedSnapshot: boolean;
}): Promise<AccountAppeal> {
  const cleanMsg = clampString(params.message.trim(), 1000);
  if (cleanMsg.length < 5) {
    throw new Error('Etiraz mətni ən azı 5 simvol olmalıdır.');
  }
  const appealRef = doc(collection(db, 'accountAppeals'));
  const path = `accountAppeals/${appealRef.id}`;
  const cleanUsername = clampString(params.username.trim() || 'istifadeci', 40);
  const cleanDisplayName = clampString(
    params.displayName.trim() || cleanUsername,
    60
  );
  const cleanAvatar = clampString(params.avatarUrl.trim(), 1000);
  const cleanReason = clampString(params.blockReasonSnapshot.trim(), 500);
  const cleanDuration = clampString(params.blockDurationLabel.trim(), 40);

  const payload = {
    id: appealRef.id,
    uid: params.uid,
    username: cleanUsername,
    displayName: cleanDisplayName,
    avatarUrl: cleanAvatar,
    message: cleanMsg,
    blockReasonSnapshot: cleanReason,
    blockDurationLabel: cleanDuration,
    blockedUntilMs: Math.max(0, Math.floor(params.blockedUntilMs || 0)),
    isDeletedSnapshot: Boolean(params.isDeletedSnapshot),
    status: 'pending' as const,
    adminReply: '',
    reviewedByUid: '',
    reviewedByName: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(appealRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const now = Date.now();
  return {
    id: appealRef.id,
    uid: params.uid,
    username: cleanUsername,
    displayName: cleanDisplayName,
    avatarUrl: cleanAvatar,
    message: cleanMsg,
    blockReasonSnapshot: cleanReason,
    blockDurationLabel: cleanDuration,
    blockedUntilMs: payload.blockedUntilMs,
    isDeletedSnapshot: payload.isDeletedSnapshot,
    status: 'pending',
    adminReply: '',
    reviewedByUid: '',
    reviewedByName: '',
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function subscribeMyAccountAppeals(
  uid: string,
  onData: (items: AccountAppeal[]) => void
): () => void {
  const path = 'accountAppeals';
  const q = query(
    collection(db, 'accountAppeals'),
    where('uid', '==', uid),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: AccountAppeal[] = [];
      snap.forEach((docSnap) => {
        list.push(
          mapAppealDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
        );
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      console.warn('accountAppeals owner listener warning:', error);
    }
  );
}

export function subscribeAllAccountAppeals(
  onData: (items: AccountAppeal[]) => void
): () => void {
  const path = 'accountAppeals';
  const q = query(
    collection(db, 'accountAppeals'),
    orderBy('createdAt', 'desc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: AccountAppeal[] = [];
      snap.forEach((docSnap) => {
        list.push(
          mapAppealDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
        );
      });
      onData(list);
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      console.warn('accountAppeals admin listener warning:', error);
    }
  );
}

export async function reviewAccountAppeal(params: {
  appealId: string;
  targetUid: string;
  decision: 'approved' | 'rejected';
  adminReply: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const { appealId, targetUid, decision, adminReply, adminUid, adminName } = params;
  const appealRef = doc(db, 'accountAppeals', appealId);
  const path = `accountAppeals/${appealId}`;
  try {
    await updateDoc(appealRef, {
      status: decision,
      adminReply: clampString(adminReply.trim(), 500),
      reviewedByUid: adminUid,
      reviewedByName: clampString(adminName.trim() || 'Rəhbər Admin', 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (decision === 'approved') {
    await adminSetAccountBlock({
      targetUid,
      durationMs: 0,
      durationLabel: '',
      reason: '',
      adminUid,
      adminName,
    });
  }
}

export async function deleteAccountAppeal(appealId: string): Promise<void> {
  const appealRef = doc(db, 'accountAppeals', appealId);
  try {
    await deleteDoc(appealRef);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `accountAppeals/${appealId}`
    );
  }
}
