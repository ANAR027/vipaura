import {
  collection,
  deleteDoc,
  doc,
  increment,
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
import firebaseConfig from '../../firebase-applet-config.json';
import {
  auth,
  db,
  handleFirestoreError,
  isTransientOfflineError,
  OperationType,
} from './firebase';
import { clampString, sanitizeUsername } from './validation';
import type {
  FilterPreset,
  LiveAudience,
  LiveBanner,
  LiveBannerTheme,
  LiveComment,
  LiveStream,
  UserProfile,
} from '../types';

const VALID_BANNER_THEMES = new Set<LiveBannerTheme>([
  'gold',
  'rose',
  'violet',
  'cyan',
  'emerald',
  'dark',
]);

function mapLiveBanner(raw: unknown): LiveBanner | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const themeRaw = String(b.theme || 'gold') as LiveBannerTheme;
  const goalTarget =
    typeof b.goalTarget === 'number' && Number.isFinite(b.goalTarget)
      ? Math.max(0, Math.min(10_000_000, Math.floor(b.goalTarget)))
      : 0;
  const goalCurrent =
    typeof b.goalCurrent === 'number' && Number.isFinite(b.goalCurrent)
      ? Math.max(0, Math.min(10_000_000, Math.floor(b.goalCurrent)))
      : 0;
  return {
    enabled: Boolean(b.enabled),
    badge: String(b.badge || ''),
    title: String(b.title || ''),
    subtitle: String(b.subtitle || ''),
    imageUrl: String(b.imageUrl || ''),
    theme: VALID_BANNER_THEMES.has(themeRaw) ? themeRaw : 'gold',
    linkText: String(b.linkText || ''),
    linkUrl: String(b.linkUrl || ''),
    goalLabel: String(b.goalLabel || ''),
    goalTarget,
    goalCurrent,
  };
}

export function sanitizeSafeBannerUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return clampString(trimmed, 300);
  if (/^https?:\/\//i.test(trimmed)) return clampString(trimmed, 300);
  return '';
}

function sanitizeLiveBannerInput(raw: LiveBanner | null): LiveBanner | null {
  if (!raw) return null;
  const theme: LiveBannerTheme = VALID_BANNER_THEMES.has(raw.theme) ? raw.theme : 'gold';
  const goalTarget = Math.max(
    0,
    Math.min(10_000_000, Math.floor(Number(raw.goalTarget) || 0))
  );
  const goalCurrent = Math.max(
    0,
    Math.min(10_000_000, Math.floor(Number(raw.goalCurrent) || 0))
  );
  return {
    enabled: Boolean(raw.enabled),
    badge: clampString((raw.badge || '').trim(), 24),
    title: clampString((raw.title || '').trim(), 60),
    subtitle: clampString((raw.subtitle || '').trim(), 100),
    imageUrl: clampString((raw.imageUrl || '').trim(), 1000),
    theme,
    linkText: clampString((raw.linkText || '').trim(), 24),
    linkUrl: sanitizeSafeBannerUrl(raw.linkUrl || ''),
    goalLabel: clampString((raw.goalLabel || '').trim(), 30),
    goalTarget,
    goalCurrent,
  };
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapLiveStream(id: string, d: Record<string, unknown>): LiveStream {
  return {
    id,
    hostId: String(d.hostId || ''),
    hostUsername: String(d.hostUsername || 'istifadeci'),
    hostDisplayName: String(d.hostDisplayName || 'İstifadəçi'),
    hostAvatarUrl: String(d.hostAvatarUrl || ''),
    title: String(d.title || ''),
    audience: (d.audience as LiveAudience) || 'everyone',
    status: d.status === 'ended' ? 'ended' : 'live',
    visibility: d.visibility === 'private' ? 'private' : 'public',
    filterName: (d.filterName as FilterPreset) || 'Normal',
    coHostId: String(d.coHostId || ''),
    coHostUsername: String(d.coHostUsername || ''),
    coHostAvatarUrl: String(d.coHostAvatarUrl || ''),
    pinnedCommentText: String(d.pinnedCommentText || ''),
    pinnedCommentAuthor: String(d.pinnedCommentAuthor || ''),
    viewersCount: Number(d.viewersCount || 0),
    peakViewersCount: Number(d.peakViewersCount || 0),
    likesCount: Number(d.likesCount || 0),
    screenTapsCount: Number(d.screenTapsCount || 0),
    sharesCount: Number(d.sharesCount || 0),
    isPaused: Boolean(d.isPaused),
    vaGiftsTotal: Number(d.vaGiftsTotal || 0),
    lastGiftEventId: String(d.lastGiftEventId || ''),
    commentsDisabled: Boolean(d.commentsDisabled),
    banner: mapLiveBanner(d.banner),
    startedAtMs: toMillis(d.startedAt),
    endedAtMs: toMillis(d.endedAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapLiveComment(id: string, d: Record<string, unknown>): LiveComment {
  return {
    id,
    streamId: String(d.streamId || ''),
    authorId: String(d.authorId || ''),
    authorUsername: String(d.authorUsername || 'istifadeci'),
    authorAvatarUrl: String(d.authorAvatarUrl || ''),
    text: String(d.text || ''),
    kind: (d.kind as LiveComment['kind']) || 'comment',
    createdAtMs: toMillis(d.createdAt),
  };
}

export async function createLiveStream(
  host: UserProfile,
  options: {
    title: string;
    audience: LiveAudience;
    filterName: FilterPreset;
  }
): Promise<LiveStream> {
  const ref = doc(collection(db, 'liveStreams'));
  const visibility: 'public' | 'private' =
    options.audience === 'practice' ? 'private' : 'public';
  const cleanTitle = clampString(options.title, 80);
  const cleanUsername = sanitizeUsername(host.username, host.uid);
  const cleanDisplayName = clampString(host.displayName || cleanUsername, 60) || 'İstifadəçi';
  const cleanAvatar = clampString(host.avatarUrl || '', 1000);
  const cleanFilter = clampString(options.filterName || 'Normal', 30) as FilterPreset;

  const payload = {
    id: ref.id,
    hostId: host.uid,
    hostUsername: cleanUsername,
    hostDisplayName: cleanDisplayName,
    hostAvatarUrl: cleanAvatar,
    title: cleanTitle,
    audience: options.audience,
    status: 'live' as const,
    visibility,
    filterName: cleanFilter,
    coHostId: '',
    coHostUsername: '',
    coHostAvatarUrl: '',
    pinnedCommentText: '',
    pinnedCommentAuthor: '',
    viewersCount: 0,
    peakViewersCount: 0,
    likesCount: 0,
    screenTapsCount: 0,
    sharesCount: 0,
    isPaused: false,
    vaGiftsTotal: 0,
    lastGiftEventId: '',
    commentsDisabled: false,
    startedAt: serverTimestamp(),
    endedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `liveStreams/${ref.id}`);
  }

  const now = Date.now();
  return {
    id: ref.id,
    hostId: host.uid,
    hostUsername: cleanUsername,
    hostDisplayName: cleanDisplayName,
    hostAvatarUrl: cleanAvatar,
    title: cleanTitle,
    audience: options.audience,
    status: 'live',
    visibility,
    filterName: cleanFilter,
    coHostId: '',
    coHostUsername: '',
    coHostAvatarUrl: '',
    pinnedCommentText: '',
    pinnedCommentAuthor: '',
    viewersCount: 0,
    peakViewersCount: 0,
    likesCount: 0,
    screenTapsCount: 0,
    sharesCount: 0,
    isPaused: false,
    vaGiftsTotal: 0,
    lastGiftEventId: '',
    commentsDisabled: false,
    startedAtMs: now,
    endedAtMs: now,
    updatedAtMs: now,
  };
}

export async function updateLiveStreamControls(
  streamId: string,
  updates: Partial<{
    commentsDisabled: boolean;
    isPaused: boolean;
    pinnedCommentText: string;
    pinnedCommentAuthor: string;
    coHostId: string;
    coHostUsername: string;
    coHostAvatarUrl: string;
    filterName: FilterPreset;
    viewersCount: number;
    peakViewersCount: number;
    banner: LiveBanner | null;
  }>
): Promise<void> {
  const path = `liveStreams/${streamId}`;
  const clean: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.commentsDisabled === 'boolean') {
    clean.commentsDisabled = updates.commentsDisabled;
  }
  if (typeof updates.isPaused === 'boolean') {
    clean.isPaused = updates.isPaused;
  }
  if (typeof updates.pinnedCommentText === 'string') {
    clean.pinnedCommentText = clampString(updates.pinnedCommentText, 300);
  }
  if (typeof updates.pinnedCommentAuthor === 'string') {
    clean.pinnedCommentAuthor = clampString(updates.pinnedCommentAuthor, 30);
  }
  if (typeof updates.coHostId === 'string') {
    clean.coHostId = clampString(updates.coHostId, 128);
  }
  if (typeof updates.coHostUsername === 'string') {
    clean.coHostUsername = clampString(updates.coHostUsername, 30);
  }
  if (typeof updates.coHostAvatarUrl === 'string') {
    clean.coHostAvatarUrl = clampString(updates.coHostAvatarUrl, 1000);
  }
  if (typeof updates.filterName === 'string') {
    clean.filterName = clampString(updates.filterName, 30);
  }
  if (typeof updates.viewersCount === 'number') {
    clean.viewersCount = Math.max(0, Math.floor(updates.viewersCount));
  }
  if (typeof updates.peakViewersCount === 'number') {
    clean.peakViewersCount = Math.max(0, Math.floor(updates.peakViewersCount));
  }
  if (updates.banner !== undefined) {
    clean.banner = sanitizeLiveBannerInput(updates.banner);
  }

  try {
    await updateDoc(doc(db, 'liveStreams', streamId), clean);
  } catch (error) {
    if (isTransientOfflineError(error) || !auth.currentUser) {
      return;
    }
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === 'permission-denied') {
      console.warn(`Live control update skipped (${path}):`, error);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function endLiveStream(
  streamId: string,
  finalStats?: { peakViewersCount?: number }
): Promise<void> {
  const payload: Record<string, unknown> = {
    status: 'ended',
    isPaused: false,
    endedAt: serverTimestamp(),
    viewersCount: 0,
    updatedAt: serverTimestamp(),
  };
  if (typeof finalStats?.peakViewersCount === 'number') {
    payload.peakViewersCount = Math.max(0, Math.floor(finalStats.peakViewersCount));
  }
  try {
    await updateDoc(doc(db, 'liveStreams', streamId), payload);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (isTransientOfflineError(error) || code === 'permission-denied' || !auth.currentUser) {
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, `liveStreams/${streamId}`);
  }
}

export function endLiveStreamKeepalive(
  streamId: string,
  options?: {
    idToken?: string;
    peakViewersCount?: number;
  }
): void {
  if (!streamId) return;
  const idToken = options?.idToken || '';

  // 1) Immediately notify app server to close the live room and broadcast live:ended to all clients
  try {
    void fetch('/api/live/end', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        streamId,
        idToken,
      }),
    }).catch(() => {});
  } catch {
    // ignore fetch errors on unload
  }

  // 2) Immediately commit status='ended' directly to Firestore REST API with keepalive:true
  if (!idToken) return;
  try {
    const projectId = firebaseConfig.projectId;
    const databaseId = firebaseConfig.firestoreDatabaseId;
    const fields: Record<string, unknown> = {
      status: { stringValue: 'ended' },
      viewersCount: { integerValue: '0' },
    };
    const fieldPaths = ['status', 'viewersCount'];
    if (
      typeof options?.peakViewersCount === 'number' &&
      Number.isFinite(options.peakViewersCount)
    ) {
      fields.peakViewersCount = {
        integerValue: String(Math.max(0, Math.floor(options.peakViewersCount))),
      };
      fieldPaths.push('peakViewersCount');
    }

    const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents:commit`;
    const docName = `projects/${projectId}/databases/${databaseId}/documents/liveStreams/${streamId}`;

    void fetch(commitUrl, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields,
            },
            updateMask: {
              fieldPaths,
            },
            updateTransforms: [
              { fieldPath: 'endedAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
            currentDocument: { exists: true },
          },
        ],
      }),
    }).catch(() => {});
  } catch {
    // ignore REST keepalive errors on unload
  }
}

export async function incrementLiveLikes(
  streamId: string,
  delta = 1
): Promise<void> {
  const safeDelta = Math.max(1, Math.min(25, Math.floor(delta)));
  try {
    await updateDoc(doc(db, 'liveStreams', streamId), {
      likesCount: increment(safeDelta),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if stream already ended concurrently
  }
}

export async function incrementLiveShares(
  streamId: string,
  delta = 1
): Promise<void> {
  const safeDelta = Math.max(1, Math.min(5, Math.floor(delta)));
  try {
    await updateDoc(doc(db, 'liveStreams', streamId), {
      sharesCount: increment(safeDelta),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if stream ended or private
  }
}

export async function incrementLiveTaps(
  streamId: string,
  tapDelta = 1,
  heartDelta = 0
): Promise<void> {
  let remainingTaps = Math.max(0, Math.floor(tapDelta));
  let remainingHearts = Math.max(0, Math.min(25, Math.floor(heartDelta)));
  if (remainingTaps <= 0 && remainingHearts <= 0) return;

  try {
    let chunkCount = 0;
    while ((remainingTaps > 0 || remainingHearts > 0) && chunkCount < 5) {
      chunkCount += 1;
      const chunkTaps = Math.min(2000, remainingTaps);
      const chunkHearts = Math.min(25, remainingHearts);
      remainingTaps -= chunkTaps;
      remainingHearts -= chunkHearts;
      const updates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (chunkTaps > 0) updates.screenTapsCount = increment(chunkTaps);
      if (chunkHearts > 0) updates.likesCount = increment(chunkHearts);
      await updateDoc(doc(db, 'liveStreams', streamId), updates);
    }
  } catch {
    // Non-fatal if stream ended or private
  }
}

export function subscribeActiveLiveStreams(
  onData: (streams: LiveStream[]) => void
): () => void {
  const q = query(
    collection(db, 'liveStreams'),
    where('visibility', '==', 'public'),
    orderBy('startedAt', 'desc'),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const staleCutoff = Date.now() - 4 * 60 * 1000;
      const list = snap.docs
        .map((d) => mapLiveStream(d.id, d.data() as Record<string, unknown>))
        .filter((s) => s.status === 'live' && s.updatedAtMs > staleCutoff);
      onData(list);
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) {
        console.warn('Firestore listener offline (liveStreams):', error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, 'liveStreams');
    }
  );
}

export function subscribeLiveStreamDoc(
  streamId: string,
  onData: (stream: LiveStream | null) => void
): () => void {
  const path = `liveStreams/${streamId}`;
  return onSnapshot(
    doc(db, 'liveStreams', streamId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapLiveStream(snap.id, snap.data() as Record<string, unknown>));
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

export function subscribeLiveComments(
  streamId: string,
  onData: (comments: LiveComment[]) => void
): () => void {
  const path = `liveStreams/${streamId}/comments`;
  const q = query(
    collection(db, 'liveStreams', streamId, 'comments'),
    where('streamId', '==', streamId),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapLiveComment(d.id, d.data() as Record<string, unknown>))
        .reverse();
      onData(list);
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function sendLiveComment(
  streamId: string,
  author: UserProfile,
  text: string,
  kind: LiveComment['kind'] = 'comment'
): Promise<void> {
  const cleanText = clampString(text, 300);
  if (!cleanText) return;
  const commentRef = doc(collection(db, 'liveStreams', streamId, 'comments'));
  const path = `liveStreams/${streamId}/comments/${commentRef.id}`;

  try {
    await setDoc(commentRef, {
      streamId,
      authorId: author.uid,
      authorUsername: sanitizeUsername(author.username, author.uid),
      authorAvatarUrl: clampString(author.avatarUrl || '', 1000),
      text: cleanText,
      kind,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteLiveComment(
  streamId: string,
  commentId: string
): Promise<void> {
  const path = `liveStreams/${streamId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'liveStreams', streamId, 'comments', commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
