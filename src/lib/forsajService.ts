import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocFromCache,
  getDocs,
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
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isTransientOfflineError,
  OperationType,
} from './firebase';
import {
  normalizeDmAllowedUsers,
  normalizeDmNonFollowerLimit,
  normalizeDmPrivacy,
  type DmPrivacyOption,
} from './dmPrivacy';
import { cacheMediaBlob } from './mediaCache';
import { normalizePostVisibility } from './postPrivacy';
import {
  ADMIN_TERMS_ERROR_AZ,
  BLUEPRINT_LIMITS,
  clampString,
  containsReservedAdminTerm,
  findProfileAdminTermField,
  formatUsernameCooldownErrorAz,
  getUsernameChangeCooldown,
  normalizeUsernameInput,
  sanitizeUsername,
  validateUsernameInput,
} from './validation';
import type {
  AspectRatioOption,
  CommentReplyTarget,
  FilterPreset,
  FollowRequest,
  MediaType,
  Post,
  PostComment,
  PostVisibility,
  ProfileBannerType,
  Story,
  UserPrivateInfo,
  UserProfile,
} from '../types';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function toOptionalMillis(val: unknown): number | undefined {
  if (val === null || val === undefined) return undefined;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : undefined;
  }
  if (typeof val === 'object') {
    const maybe = val as { toMillis?: unknown; seconds?: unknown; nanoseconds?: unknown };
    if (typeof maybe.toMillis === 'function') {
      const ms = (maybe.toMillis as () => number)();
      return Number.isFinite(ms) && ms > 0 ? ms : undefined;
    }
    if (typeof maybe.seconds === 'number' && Number.isFinite(maybe.seconds)) {
      const ns = typeof maybe.nanoseconds === 'number' && Number.isFinite(maybe.nanoseconds) ? maybe.nanoseconds : 0;
      const ms = maybe.seconds * 1000 + Math.floor(ns / 1e6);
      return Number.isFinite(ms) && ms > 0 ? ms : undefined;
    }
    return undefined;
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
}

async function compressImageIfNeeded(file: File): Promise<File> {
  const mime = (file.type || '').toLowerCase();
  const ext = (file.name || '').toLowerCase();
  const isAnimatedCandidate =
    mime === 'image/gif' ||
    mime === 'image/webp' ||
    mime === 'image/x-webp' ||
    ext.endsWith('.gif') ||
    ext.endsWith('.webp');
  if (!mime.startsWith('image/') && !/\.(jpe?g|jfif|png|heic|heif|avif|bmp)$/i.test(ext)) {
    return file;
  }
  if (isAnimatedCandidate || file.size <= 400 * 1024) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1440;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const targetMime = file.type === 'image/png' && file.size < 1.5 * 1024 * 1024
      ? 'image/png'
      : 'image/jpeg';

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, 0.84)
    );
    if (!blob || blob.size >= file.size) {
      return file;
    }
    const ext = targetMime === 'image/png' ? '.png' : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${baseName}${ext}`, { type: targetMime });
  } catch {
    return file;
  }
}

const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks (safe under Cloud Run 32 MB limit)
const CHUNK_THRESHOLD_BYTES = 8 * 1024 * 1024;

function isRetryableNetworkStatus(status: number): boolean {
  return status === 408 || status === 429 || status === 502 || status === 503 || status === 504;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 3
): Promise<Response> {
  let lastError: unknown = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        credentials: 'same-origin',
        ...init,
      });
      if (!isRetryableNetworkStatus(res.status) || i === attempts - 1) {
        return res;
      }
      lastError = new Error(`Server cavab vermədi (${res.status}).`);
    } catch (err) {
      lastError = err;
    }
    if (i < attempts - 1) {
      await waitForOnlineOrDelay(700 * (i + 1));
    }
  }
  throw new Error(
    lastError instanceof Error &&
      !/failed to fetch|networkerror|load failed/i.test(lastError.message)
      ? lastError.message
      : 'Serverlə bağlantı qurulmadı. İnterneti yoxlayıb yenidən cəhd edin.'
  );
}

function uploadChunkWithProgress(
  url: string,
  chunk: Blob,
  onChunkProgress: (loadedBytes: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onChunkProgress(ev.loaded);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onChunkProgress(chunk.size);
        resolve();
      } else {
        try {
          const d = JSON.parse(xhr.responseText || '{}');
          reject(new Error(d.error || `Hissə yüklənmədi (${xhr.status})`));
        } catch {
          reject(new Error(`Hissə yüklənmədi (${xhr.status})`));
        }
      }
    };
    xhr.onerror = () => reject(new Error('Şəbəkə xətası: hissə göndərilmədi.'));
    xhr.send(chunk);
  });
}

async function uploadMediaChunked(
  file: File,
  onProgress?: (percent: number) => void,
  targetFilename?: string
): Promise<{ url: string; mediaType: MediaType }> {
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));
  const initRes = await fetchWithRetry('/api/upload/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mimeType: file.type,
      fileName: file.name,
      totalSize: file.size,
      totalChunks,
      targetFilename,
    }),
  });
  const initData = (await initRes.json().catch(() => ({}))) as {
    uploadId?: string;
    alreadyExists?: boolean;
    url?: string;
    mediaType?: MediaType;
    error?: string;
  };
  if (initRes.ok && initData.alreadyExists && initData.url) {
    onProgress?.(100);
    return {
      url: initData.url,
      mediaType: initData.mediaType || 'video',
    };
  }
  if (!initRes.ok || !initData.uploadId) {
    throw new Error(initData.error || 'Yükləmə başladılmadı.');
  }

  const uploadId = initData.uploadId;
  let uploadedBaseBytes = 0;

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE_BYTES;
    const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
    const chunk = file.slice(start, end);

    let lastErr: unknown = null;
    let succeeded = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await uploadChunkWithProgress(
          `/api/upload/chunk/${encodeURIComponent(uploadId)}/${i}`,
          chunk,
          (loadedInChunk) => {
            if (onProgress) {
              const totalLoaded = Math.min(file.size, uploadedBaseBytes + loadedInChunk);
              const pct = Math.min(98, Math.round((totalLoaded / file.size) * 98));
              onProgress(pct);
            }
          }
        );
        succeeded = true;
        break;
      } catch (err) {
        lastErr = err;
        await waitForOnlineOrDelay(700 * (attempt + 1));
      }
    }
    if (!succeeded) {
      throw lastErr instanceof Error
        ? lastErr
        : new Error('Video hissəsi yüklənmədi.');
    }
    uploadedBaseBytes += chunk.size;
  }

  onProgress?.(99);
  const completeRes = await fetchWithRetry(
    `/api/upload/complete/${encodeURIComponent(uploadId)}`,
    { method: 'POST' }
  );
  const completeData = (await completeRes.json().catch(() => ({}))) as {
    url?: string;
    mediaType?: MediaType;
    error?: string;
  };
  if (!completeRes.ok || !completeData.url) {
    throw new Error(completeData.error || 'Video birləşdirilərkən xəta baş verdi.');
  }
  onProgress?.(100);
  return {
    url: completeData.url,
    mediaType: completeData.mediaType || 'video',
  };
}

function uploadSingleShot(
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ url: string; mediaType: MediaType }> {
  const formData = new FormData();
  formData.append('file', file);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.url) {
          onProgress?.(100);
          resolve({ url: data.url, mediaType: data.mediaType });
        } else {
          const err = new Error(data.error || 'Fayl yüklənərkən xəta baş verdi.') as Error & {
            retryable?: boolean;
          };
          err.retryable = isRetryableNetworkStatus(xhr.status);
          reject(err);
        }
      } catch {
        const err = new Error('Server cavabı oxunmadı.') as Error & {
          retryable?: boolean;
        };
        err.retryable = isRetryableNetworkStatus(xhr.status);
        reject(err);
      }
    };

    xhr.onerror = () => {
      const err = new Error('Şəbəkə xətası: fayl yüklənmədi.') as Error & {
        retryable?: boolean;
      };
      err.retryable = true;
      reject(err);
    };

    xhr.send(formData);
  });
}

export async function uploadMediaFile(
  file: File,
  onProgress?: (percent: number) => void,
  options?: { targetFilename?: string; skipCompress?: boolean }
): Promise<{ url: string; mediaType: MediaType }> {
  const preparedFile = options?.skipCompress
    ? file
    : await compressImageIfNeeded(file);

  if (preparedFile.size > CHUNK_THRESHOLD_BYTES || options?.targetFilename) {
    const result = await uploadMediaChunked(
      preparedFile,
      onProgress,
      options?.targetFilename
    );
    await cacheMediaBlob(result.url, preparedFile).catch(() => {});
    return result;
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await uploadSingleShot(preparedFile, onProgress);
      await cacheMediaBlob(result.url, preparedFile).catch(() => {});
      return result;
    } catch (err) {
      lastErr = err;
      const retryable = Boolean((err as { retryable?: boolean })?.retryable);
      if (!retryable || attempt === 2) {
        throw err instanceof Error
          ? err
          : new Error('Şəbəkə xətası: fayl yüklənmədi.');
      }
      await waitForOnlineOrDelay(700 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Şəbəkə xətası: fayl yüklənmədi.');
}

export interface RegistrationDetails {
  displayName?: string;
  username?: string;
  phone?: string;
  birthDate?: string;
}

function waitForOnlineOrDelay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined' || navigator.onLine !== false) {
      window.setTimeout(resolve, ms);
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('online', finish);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, ms);
    window.addEventListener('online', finish, { once: true });
  });
}

export async function ensureUserProfile(
  user: User,
  registration?: RegistrationDetails
): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  let snap;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      snap = await getDoc(userRef);
      break;
    } catch (error) {
      if (isTransientOfflineError(error)) {
        try {
          const cached = await getDocFromCache(userRef);
          if (cached.exists()) {
            snap = cached;
            break;
          }
        } catch {
          // cache miss, continue to retry
        }

        if (attempt < 4) {
          try {
            await enableNetwork(db);
          } catch {
            // ignore enableNetwork errors
          }
          await waitForOnlineOrDelay(600 * (attempt + 1));
          continue;
        }
      }
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  }
  if (!snap) {
    handleFirestoreError(new Error('Failed to get document because the client is offline.'), OperationType.GET, userPath);
  }

  try {
    if (snap.exists()) {
      const d = snap.data();
      const serverBannerUrl = sanitizeProfileBannerUrl(d.bannerUrl);
      const serverBannerType = normalizeBannerType(d.bannerType, d.bannerUrl);
      const serverPosY = normalizeBannerInt(d.bannerPositionY, 0, 100, 50);
      const serverStartSec = normalizeBannerInt(d.bannerStartSec, 0, 300, 0);
      const serverDurationSec = normalizeBannerInt(d.bannerDurationSec, 0, 10, 10);
      let effectiveBanner: ProfileBannerPayload = {
        bannerUrl: serverBannerUrl,
        bannerType: serverBannerType,
        bannerPositionY: serverPosY,
        bannerStartSec: serverStartSec,
        bannerDurationSec: serverDurationSec,
      };
      if (serverBannerUrl && serverBannerType !== 'none') {
        writeLocalBannerBackup(user.uid, effectiveBanner, false);
      } else {
        const localBackup = readLocalBannerBackup(user.uid);
        if (localBackup && !localBackup.explicitlyCleared && localBackup.bannerUrl) {
          effectiveBanner = {
            bannerUrl: localBackup.bannerUrl,
            bannerType: localBackup.bannerType,
            bannerPositionY: localBackup.bannerPositionY,
            bannerStartSec: localBackup.bannerStartSec,
            bannerDurationSec: localBackup.bannerDurationSec,
          };
          void updateUserProfileBanner(user.uid, effectiveBanner, { silent: true }).catch(() => {});
        }
      }
      return {
        uid: d.uid,
        username: d.username,
        usernameChangedAtMs: toOptionalMillis(d.usernameChangedAt),
        displayName: d.displayName,
        avatarUrl: d.avatarUrl || '',
        bannerUrl: effectiveBanner.bannerUrl,
        bannerType: effectiveBanner.bannerType,
        bannerPositionY: effectiveBanner.bannerPositionY,
        bannerStartSec: effectiveBanner.bannerStartSec,
        bannerDurationSec: effectiveBanner.bannerDurationSec,
        bio: d.bio || '',
        website: d.website || '',
        pronouns: typeof d.pronouns === 'string' ? d.pronouns : '',
        extraLinks: Array.isArray(d.extraLinks)
          ? d.extraLinks.filter((x: unknown): x is string => typeof x === 'string')
          : [],
        musicBanner: typeof d.musicBanner === 'string' ? d.musicBanner : '',
        aiLabeled: Boolean(d.aiLabeled),
        accountCategory: typeof d.accountCategory === 'string' ? d.accountCategory : '',
        isVerifiedBadge: Boolean(d.isVerifiedBadge),
        verifiedByName: typeof d.verifiedByName === 'string' ? d.verifiedByName : '',
        isBusinessVerified: Boolean(d.isBusinessVerified),
        businessName: typeof d.businessName === 'string' ? d.businessName : '',
        businessVerifiedByName: typeof d.businessVerifiedByName === 'string' ? d.businessVerifiedByName : '',
        businessPhone: typeof d.businessPhone === 'string' ? d.businessPhone : '',
        businessLink: typeof d.businessLink === 'string' ? d.businessLink : '',
        businessLang:
          d.businessLang === 'az' ||
          d.businessLang === 'en' ||
          d.businessLang === 'ru' ||
          d.businessLang === 'tr' ||
          d.businessLang === 'ar' ||
          d.businessLang === 'zh'
            ? d.businessLang
            : '',
        postOrder: Array.isArray(d.postOrder)
          ? d.postOrder.filter((x: unknown): x is string => typeof x === 'string')
          : [],
        showFollowers: d.showFollowers !== false,
        showFollowing: d.showFollowing !== false,
        isPrivateAccount: Boolean(d.isPrivateAccount),
        dmPrivacy: normalizeDmPrivacy(d.dmPrivacy),
        dmNonFollowerLimit: normalizeDmNonFollowerLimit(d.dmNonFollowerLimit),
        dmAllowedUsers: normalizeDmAllowedUsers(d.dmAllowedUsers),
        visibility: 'public',
        postsCount: d.postsCount ?? 0,
        followersCount: d.followersCount ?? 0,
        followingCount: d.followingCount ?? 0,
        createdAtMs: toMillis(d.createdAt),
        updatedAtMs: toMillis(d.updatedAt),
      };
    }

    const emailPrefix =
      (user.email || '').split('@')[0] ||
      registration?.username ||
      user.displayName ||
      'istifadeci';
    const rawUsername = sanitizeUsername(
      registration?.username || emailPrefix,
      user.uid
    );
    const username = containsReservedAdminTerm(rawUsername)
      ? sanitizeUsername(`vipaura.${user.uid.slice(0, 6)}`, user.uid)
      : rawUsername;
    const rawDisplayName =
      clampString(
        registration?.displayName || user.displayName || username,
        BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
      ) || 'İstifadəçi';
    const displayName = containsReservedAdminTerm(rawDisplayName)
      ? 'İstifadəçi'
      : rawDisplayName;
    const avatarUrl = clampString(user.photoURL || '', BLUEPRINT_LIMITS.URL_MAX);

    const privatePayload: Record<string, unknown> = {
      uid: user.uid,
      email: clampString(user.email || '', 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (registration?.phone || user.phoneNumber) {
      privatePayload.phone = clampString(
        registration?.phone || user.phoneNumber || '',
        32
      );
    }
    if (registration?.birthDate) {
      privatePayload.birthDate = clampString(registration.birthDate, 20);
    }

    const batch = writeBatch(db);
    batch.set(userRef, {
      uid: user.uid,
      username,
      displayName,
      avatarUrl,
      bio: '',
      website: '',
      showFollowers: true,
      showFollowing: true,
      isPrivateAccount: false,
      dmPrivacy: 'everyone',
      dmNonFollowerLimit: 1,
      dmAllowedUsers: [],
      visibility: 'public',
      postsCount: 0,
      followersCount: 0,
      followingCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'private', 'info'), privatePayload);
    await batch.commit();

    return {
      uid: user.uid,
      username,
      displayName,
      avatarUrl,
      bio: '',
      website: '',
      showFollowers: true,
      showFollowing: true,
      isPrivateAccount: false,
      dmPrivacy: 'everyone',
      dmNonFollowerLimit: 1,
      dmAllowedUsers: [],
      visibility: 'public',
      postsCount: 0,
      followersCount: 0,
      followingCount: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }
}

const ALLOWED_USER_PROFILE_KEYS = new Set<string>([
  'uid',
  'username',
  'usernameChangedAt',
  'displayName',
  'avatarUrl',
  'bannerUrl',
  'bannerType',
  'bannerPositionY',
  'bannerStartSec',
  'bannerDurationSec',
  'bio',
  'website',
  'pronouns',
  'extraLinks',
  'musicBanner',
  'aiLabeled',
  'accountCategory',
  'isVerifiedBadge',
  'verifiedByName',
  'isBusinessVerified',
  'businessName',
  'businessVerifiedByName',
  'businessPhone',
  'businessLink',
  'businessLang',
  'postOrder',
  'showFollowers',
  'showFollowing',
  'isPrivateAccount',
  'lastFollowReqId',
  'dmPrivacy',
  'dmNonFollowerLimit',
  'dmAllowedUsers',
  'visibility',
  'postsCount',
  'followersCount',
  'followingCount',
  'createdAt',
  'updatedAt',
]);

const VALID_BUSINESS_LANGS = new Set(['', 'az', 'en', 'ru', 'tr', 'ar', 'zh']);

function sanitizeNonNegInt(raw: unknown, fallback = 0): number {
  const n = typeof raw === 'number' ? Math.round(raw) : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

function isPermissionDeniedError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code).toLowerCase()
      : '';
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error || '').toLowerCase();
  return (
    code === 'permission-denied' ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

function buildRepairedUserDoc(
  uid: string,
  existing: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(existing)) {
    if (ALLOWED_USER_PROFILE_KEYS.has(k) && v !== null && v !== undefined) {
      merged[k] = v;
    }
  }
  for (const [k, v] of Object.entries(patch)) {
    if (ALLOWED_USER_PROFILE_KEYS.has(k) && v !== undefined) {
      merged[k] = v;
    }
  }

  const cleanDoc: Record<string, unknown> = {
    uid,
    username: sanitizeUsername(
      typeof merged.username === 'string' ? merged.username : '',
      uid
    ),
    displayName:
      clampString(
        typeof merged.displayName === 'string' ? merged.displayName : 'İstifadəçi',
        BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
      ) || 'İstifadəçi',
    avatarUrl: clampString(
      typeof merged.avatarUrl === 'string' ? merged.avatarUrl : '',
      BLUEPRINT_LIMITS.URL_MAX
    ),
    bio: clampString(
      typeof merged.bio === 'string' ? merged.bio : '',
      BLUEPRINT_LIMITS.BIO_MAX
    ),
    website: clampString(
      typeof merged.website === 'string' ? merged.website : '',
      BLUEPRINT_LIMITS.WEBSITE_MAX
    ),
    visibility: 'public',
    postsCount: sanitizeNonNegInt(existing.postsCount, 0),
    followersCount: sanitizeNonNegInt(existing.followersCount, 0),
    followingCount: sanitizeNonNegInt(existing.followingCount, 0),
    createdAt:
      existing.createdAt instanceof Timestamp
        ? existing.createdAt
        : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (patch.usernameChangedAt !== undefined) {
    cleanDoc.usernameChangedAt = patch.usernameChangedAt;
  } else if (existing.usernameChangedAt instanceof Timestamp) {
    cleanDoc.usernameChangedAt = existing.usernameChangedAt;
  }

  if (merged.bannerUrl !== undefined) {
    const cleanBannerUrl = sanitizeProfileBannerUrl(merged.bannerUrl);
    const cleanBannerType = cleanBannerUrl
      ? normalizeBannerType(merged.bannerType, cleanBannerUrl)
      : 'none';
    cleanDoc.bannerUrl = cleanBannerUrl;
    cleanDoc.bannerType = cleanBannerType;
    cleanDoc.bannerPositionY = normalizeBannerInt(
      merged.bannerPositionY,
      0,
      100,
      50
    );
    cleanDoc.bannerStartSec =
      cleanBannerType === 'video'
        ? normalizeBannerInt(merged.bannerStartSec, 0, 300, 0)
        : 0;
    cleanDoc.bannerDurationSec =
      cleanBannerType === 'video'
        ? normalizeBannerInt(merged.bannerDurationSec, 1, 10, 10)
        : 0;
  }

  if (typeof merged.pronouns === 'string') {
    cleanDoc.pronouns = clampString(merged.pronouns, 40);
  }
  if (Array.isArray(merged.extraLinks)) {
    cleanDoc.extraLinks = merged.extraLinks
      .filter((x): x is string => typeof x === 'string')
      .map((x) => clampString(x, 200))
      .filter(Boolean)
      .slice(0, 5);
  }
  if (typeof merged.musicBanner === 'string') {
    cleanDoc.musicBanner = clampString(merged.musicBanner, 120);
  }
  if (typeof merged.aiLabeled === 'boolean') {
    cleanDoc.aiLabeled = merged.aiLabeled;
  }
  if (typeof merged.accountCategory === 'string') {
    cleanDoc.accountCategory = clampString(merged.accountCategory, 60);
  }
  if (existing.isVerifiedBadge !== undefined) {
    cleanDoc.isVerifiedBadge = Boolean(existing.isVerifiedBadge);
  }
  if (typeof existing.verifiedByName === 'string') {
    cleanDoc.verifiedByName = clampString(existing.verifiedByName, 80);
  }
  if (existing.isBusinessVerified !== undefined) {
    cleanDoc.isBusinessVerified = Boolean(existing.isBusinessVerified);
  }
  if (typeof existing.businessName === 'string') {
    cleanDoc.businessName = clampString(existing.businessName, 80);
  }
  if (typeof existing.businessVerifiedByName === 'string') {
    cleanDoc.businessVerifiedByName = clampString(
      existing.businessVerifiedByName,
      80
    );
  }
  if (typeof merged.businessPhone === 'string') {
    const digits = merged.businessPhone.replace(/\D/g, '').slice(0, 15);
    cleanDoc.businessPhone = digits.length >= 6 ? digits : '';
  }
  if (typeof merged.businessLink === 'string') {
    cleanDoc.businessLink = clampString(merged.businessLink.trim(), 300);
  }
  if (typeof merged.businessLang === 'string') {
    cleanDoc.businessLang = VALID_BUSINESS_LANGS.has(merged.businessLang)
      ? merged.businessLang
      : '';
  }
  if (Array.isArray(merged.postOrder)) {
    cleanDoc.postOrder = merged.postOrder
      .filter((x): x is string => typeof x === 'string')
      .map((x) => clampString(x, 128))
      .filter(Boolean)
      .slice(0, 60);
  }
  if (typeof merged.showFollowers === 'boolean') {
    cleanDoc.showFollowers = merged.showFollowers;
  }
  if (typeof merged.showFollowing === 'boolean') {
    cleanDoc.showFollowing = merged.showFollowing;
  }
  if (typeof merged.isPrivateAccount === 'boolean') {
    cleanDoc.isPrivateAccount = merged.isPrivateAccount;
  }
  if (
    typeof existing.lastFollowReqId === 'string' &&
    /^[a-zA-Z0-9_-]{1,128}$/.test(existing.lastFollowReqId)
  ) {
    cleanDoc.lastFollowReqId = existing.lastFollowReqId;
  }
  if (merged.dmPrivacy !== undefined) {
    cleanDoc.dmPrivacy = normalizeDmPrivacy(merged.dmPrivacy);
  }
  if (merged.dmNonFollowerLimit !== undefined) {
    cleanDoc.dmNonFollowerLimit = normalizeDmNonFollowerLimit(
      merged.dmNonFollowerLimit
    );
  }
  if (merged.dmAllowedUsers !== undefined) {
    cleanDoc.dmAllowedUsers = normalizeDmAllowedUsers(merged.dmAllowedUsers);
  }

  return cleanDoc;
}

async function diagnoseOwnerUserUpdateFailure(
  uid: string,
  existing: Record<string, unknown>,
  repaired: Record<string, unknown>,
  payload: Record<string, unknown>
): Promise<{ userMessage?: string; diag: Record<string, unknown> }> {
  const existingKeys = Object.keys(existing).sort();
  const payloadKeys = Object.keys(payload).sort();
  const unknownExistingKeys = existingKeys.filter(
    (k) => !ALLOWED_USER_PROFILE_KEYS.has(k)
  );
  const changedKeys: string[] = [];
  const addedKeys: string[] = [];
  const removedKeys: string[] = [];

  for (const k of Object.keys(repaired)) {
    if (!(k in existing)) {
      addedKeys.push(k);
    } else {
      const a = existing[k];
      const b = repaired[k];
      const sameTs =
        a instanceof Timestamp &&
        b instanceof Timestamp &&
        a.toMillis() === b.toMillis();
      const sameJson =
        !(a instanceof Timestamp) &&
        !(b instanceof Timestamp) &&
        JSON.stringify(a) === JSON.stringify(b);
      if (!sameTs && !sameJson) {
        changedKeys.push(k);
      }
    }
  }
  for (const k of existingKeys) {
    if (!(k in repaired)) {
      removedKeys.push(k);
    }
  }

  let hasAdminDoc = false;
  let adminExpired = false;
  let adminRoleOk = false;
  let isHeadAdminEmail = false;
  try {
    isHeadAdminEmail =
      (auth.currentUser?.email || '').trim().toLowerCase() ===
        'anarm303@gmail.com' && Boolean(auth.currentUser?.emailVerified);
    if (!isHeadAdminEmail) {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      if (adminSnap.exists()) {
        hasAdminDoc = true;
        const ad = adminSnap.data() as Record<string, unknown>;
        adminRoleOk = ad.role === 'admin';
        const exp =
          typeof ad.expiresAtMs === 'number' && Number.isFinite(ad.expiresAtMs)
            ? ad.expiresAtMs
            : 0;
        adminExpired = exp > 0 && exp <= Date.now();
      }
    }
  } catch {
    // ignore read error during diagnostics
  }

  const isVerifiedBadge = existing.isVerifiedBadge === true;
  const serverCanUseAdminTerms =
    isHeadAdminEmail ||
    (isVerifiedBadge && hasAdminDoc && adminRoleOk && !adminExpired);

  const adminTermField = findProfileAdminTermField({
    username: typeof repaired.username === 'string' ? repaired.username : '',
    displayName: typeof repaired.displayName === 'string' ? repaired.displayName : '',
    bio: typeof repaired.bio === 'string' ? repaired.bio : '',
    website: typeof repaired.website === 'string' ? repaired.website : '',
    pronouns: typeof repaired.pronouns === 'string' ? repaired.pronouns : '',
    extraLinks: Array.isArray(repaired.extraLinks)
      ? repaired.extraLinks.filter((x): x is string => typeof x === 'string')
      : [],
    musicBanner: typeof repaired.musicBanner === 'string' ? repaired.musicBanner : '',
    accountCategory:
      typeof repaired.accountCategory === 'string' ? repaired.accountCategory : '',
  });

  const existingUsernameValid =
    typeof existing.username === 'string' &&
    BLUEPRINT_LIMITS.USERNAME_REGEX.test(existing.username);
  const usernameChanged = repaired.username !== existing.username;
  const existingChangedAtMs = toOptionalMillis(existing.usernameChangedAt);
  const cooldown = getUsernameChangeCooldown(existingChangedAtMs);

  let userMessage: string | undefined;
  if (adminTermField && !serverCanUseAdminTerms) {
    userMessage = `${adminTermField}: ${ADMIN_TERMS_ERROR_AZ}`;
  } else if (usernameChanged && existingUsernameValid && !cooldown.canChange) {
    userMessage = formatUsernameCooldownErrorAz(cooldown);
  }

  const badExistingFields: string[] = [];
  if (!(existing.createdAt instanceof Timestamp)) badExistingFields.push('createdAt');
  if (existing.visibility !== 'public') badExistingFields.push('visibility');
  if (typeof existing.postsCount !== 'number' || !Number.isInteger(existing.postsCount) || existing.postsCount < 0) {
    badExistingFields.push('postsCount');
  }
  if (typeof existing.followersCount !== 'number' || !Number.isInteger(existing.followersCount) || existing.followersCount < 0) {
    badExistingFields.push('followersCount');
  }
  if (typeof existing.followingCount !== 'number' || !Number.isInteger(existing.followingCount) || existing.followingCount < 0) {
    badExistingFields.push('followingCount');
  }

  return {
    userMessage,
    diag: {
      payloadKeys,
      unknownExistingKeys,
      addedKeys,
      changedKeys,
      removedKeys,
      badExistingFields,
      usernameChanged,
      existingUsernameValid,
      existingChangedAtType:
        existing.usernameChangedAt === undefined
          ? 'missing'
          : existing.usernameChangedAt instanceof Timestamp
          ? 'timestamp'
          : typeof existing.usernameChangedAt,
      cooldownCanChange: cooldown.canChange,
      adminTermField,
      isVerifiedBadge,
      hasAdminDoc,
      adminRoleOk,
      adminExpired,
      serverCanUseAdminTerms,
    },
  };
}

async function commitOwnerUserUpdate(
  uid: string,
  payload: Record<string, unknown>,
  options?: { silent?: boolean }
): Promise<void> {
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    await updateDoc(userRef, payload);
    return;
  } catch (error) {
    if (
      isPermissionDeniedError(error) &&
      auth.currentUser?.uid === uid &&
      (auth.currentUser.emailVerified || auth.currentUser.phoneNumber)
    ) {
      let existingForDiag: Record<string, unknown> | null = null;
      let repairedForDiag: Record<string, unknown> | null = null;
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const existing = snap.data() as Record<string, unknown>;
          existingForDiag = existing;
          const repaired = buildRepairedUserDoc(uid, existing, payload);
          // Keep usernameChangedAt aligned with whether username actually changed
          if (repaired.username === existing.username) {
            if (existing.usernameChangedAt instanceof Timestamp) {
              repaired.usernameChangedAt = existing.usernameChangedAt;
            } else {
              delete repaired.usernameChangedAt;
            }
          } else {
            const existingUsernameValid =
              typeof existing.username === 'string' &&
              BLUEPRINT_LIMITS.USERNAME_REGEX.test(existing.username);
            if (existingUsernameValid && repaired.usernameChangedAt === undefined) {
              repaired.usernameChangedAt = serverTimestamp();
            }
          }
          // Preserve valid existing createdAt Timestamp
          if (existing.createdAt instanceof Timestamp) {
            repaired.createdAt = existing.createdAt;
          }
          repairedForDiag = repaired;
          await setDoc(userRef, repaired);
          return;
        }
      } catch (repairError) {
        if (options?.silent) {
          console.warn('Profil sinxronizasiyası alınmadı:', repairError);
          throw repairError;
        }
        if (existingForDiag && repairedForDiag && isPermissionDeniedError(repairError)) {
          const { userMessage, diag } = await diagnoseOwnerUserUpdateFailure(
            uid,
            existingForDiag,
            repairedForDiag,
            payload
          );
          if (userMessage) {
            throw new Error(userMessage);
          }
          const baseMsg =
            repairError instanceof Error ? repairError.message : String(repairError);
          handleFirestoreError(
            new Error(`${baseMsg} | diag=${JSON.stringify(diag)}`),
            OperationType.UPDATE,
            path
          );
        }
        handleFirestoreError(repairError, OperationType.UPDATE, path);
      }
    }
    if (options?.silent) {
      console.warn('Profil sinxronizasiyası alınmadı:', error);
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    username: string;
    displayName: string;
    avatarUrl: string;
    bio: string;
    website: string;
    pronouns?: string;
    extraLinks?: string[];
    musicBanner?: string;
    aiLabeled?: boolean;
    accountCategory?: string;
    postOrder?: string[];
    showFollowers?: boolean;
    showFollowing?: boolean;
    isPrivateAccount?: boolean;
    businessPhone?: string;
    businessLink?: string;
    businessLang?: '' | 'az' | 'en' | 'ru' | 'tr' | 'ar' | 'zh';
  },
  options?: {
    canUseAdminTerms?: boolean;
    currentUsername?: string;
    usernameChangedAtMs?: number;
  }
): Promise<void> {
  if (!options?.canUseAdminTerms) {
    const blockedField = findProfileAdminTermField(updates);
    if (blockedField) {
      throw new Error(`${blockedField}: ${ADMIN_TERMS_ERROR_AZ}`);
    }
  }
  const validatedUsername = validateUsernameInput(updates.username);
  if (!validatedUsername.valid) {
    throw new Error(validatedUsername.error || 'İstifadəçi adı düzgün deyil.');
  }
  const nextUsername = validatedUsername.value;

  let currentUsername = options?.currentUsername;
  let currentChangedAtMs = options?.usernameChangedAtMs;
  const looksChangedFromOption =
    currentUsername !== undefined &&
    normalizeUsernameInput(currentUsername) !== nextUsername;

  // Fetch fresh server state when caller didn't pass currentUsername or when changing username
  if (currentUsername === undefined || looksChangedFromOption) {
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        const d = snap.data();
        currentUsername = typeof d.username === 'string' ? d.username : undefined;
        currentChangedAtMs = toOptionalMillis(d.usernameChangedAt);
      }
    } catch {
      // ignore read failure; fall back to caller values if available
    }
  }

  const currentUsernameInvalid =
    currentUsername === undefined ||
    !BLUEPRINT_LIMITS.USERNAME_REGEX.test(currentUsername);
  const usernameChanged =
    currentUsername !== undefined && nextUsername !== currentUsername;

  if (usernameChanged && !currentUsernameInvalid) {
    const cooldown = getUsernameChangeCooldown(currentChangedAtMs);
    if (!cooldown.canChange) {
      throw new Error(formatUsernameCooldownErrorAz(cooldown));
    }
  }

  const payload: Record<string, unknown> = {
    displayName:
      clampString(
        updates.displayName || 'İstifadəçi',
        BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
      ) || 'İstifadəçi',
    avatarUrl: clampString(updates.avatarUrl, BLUEPRINT_LIMITS.URL_MAX),
    bio: clampString(updates.bio, BLUEPRINT_LIMITS.BIO_MAX),
    website: clampString(updates.website, BLUEPRINT_LIMITS.WEBSITE_MAX),
    updatedAt: serverTimestamp(),
  };
  if (usernameChanged) {
    payload.username = nextUsername;
    if (!currentUsernameInvalid) {
      payload.usernameChangedAt = serverTimestamp();
    }
  }
  if (updates.pronouns !== undefined) {
    payload.pronouns = clampString(updates.pronouns, 40);
  }
  if (updates.extraLinks !== undefined) {
    payload.extraLinks = updates.extraLinks
      .map((l) => clampString(l, 200))
      .filter(Boolean)
      .slice(0, 5);
  }
  if (updates.musicBanner !== undefined) {
    payload.musicBanner = clampString(updates.musicBanner, 120);
  }
  if (updates.aiLabeled !== undefined) {
    payload.aiLabeled = Boolean(updates.aiLabeled);
  }
  if (updates.accountCategory !== undefined) {
    payload.accountCategory = clampString(updates.accountCategory, 60);
  }
  if (updates.postOrder !== undefined) {
    payload.postOrder = updates.postOrder
      .map((id) => clampString(id, 128))
      .filter(Boolean)
      .slice(0, 60);
  }
  if (updates.showFollowers !== undefined) {
    payload.showFollowers = Boolean(updates.showFollowers);
  }
  if (updates.showFollowing !== undefined) {
    payload.showFollowing = Boolean(updates.showFollowing);
  }
  if (updates.isPrivateAccount !== undefined) {
    payload.isPrivateAccount = Boolean(updates.isPrivateAccount);
  }
  if (updates.businessPhone !== undefined) {
    const digits = updates.businessPhone.replace(/\D/g, '').slice(0, 15);
    payload.businessPhone = digits.length >= 6 ? digits : '';
  }
  if (updates.businessLink !== undefined) {
    payload.businessLink = clampString(updates.businessLink.trim(), 300);
  }
  if (updates.businessLang !== undefined) {
    payload.businessLang = VALID_BUSINESS_LANGS.has(updates.businessLang)
      ? updates.businessLang
      : '';
  }
  await commitOwnerUserUpdate(uid, payload);
}

export async function updateUserBusinessContact(
  uid: string,
  data: {
    businessPhone: string;
    businessLink: string;
    businessLang?: '' | 'az' | 'en' | 'ru' | 'tr' | 'ar' | 'zh';
  }
): Promise<void> {
  const digits = data.businessPhone.replace(/\D/g, '').slice(0, 15);
  const safePhone = digits.length >= 6 ? digits : '';
  const safeLink = clampString(data.businessLink.trim(), 300);
  const payload: Record<string, unknown> = {
    businessPhone: safePhone,
    businessLink: safeLink,
    updatedAt: serverTimestamp(),
  };
  if (data.businessLang !== undefined) {
    payload.businessLang = VALID_BUSINESS_LANGS.has(data.businessLang)
      ? data.businessLang
      : '';
  }
  await commitOwnerUserUpdate(uid, payload);
}

export function sanitizeProfileBannerUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return trimmed.slice(0, BLUEPRINT_LIMITS.URL_MAX);
  }
  if (/^data:image\/svg\+xml;utf8,/i.test(trimmed) && trimmed.length <= BLUEPRINT_LIMITS.URL_MAX) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, BLUEPRINT_LIMITS.URL_MAX);
    }
  } catch {
    return '';
  }
  return '';
}

function normalizeBannerType(rawType: unknown, rawUrl?: unknown): ProfileBannerType {
  if (
    rawType === 'none' ||
    rawType === 'image' ||
    rawType === 'gif' ||
    rawType === 'video'
  ) {
    return rawType;
  }
  const url = typeof rawUrl === 'string' ? rawUrl.toLowerCase() : '';
  if (!url) return 'none';
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/.test(url)) return 'video';
  if (/\.gif(\?|#|$)/.test(url)) return 'gif';
  return 'image';
}

function normalizeBannerInt(
  raw: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const n = typeof raw === 'number' ? Math.round(raw) : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export interface ProfileBannerPayload {
  bannerUrl: string;
  bannerType: ProfileBannerType;
  bannerPositionY: number;
  bannerStartSec: number;
  bannerDurationSec: number;
}

interface StoredBannerBackup extends ProfileBannerPayload {
  explicitlyCleared?: boolean;
  savedAtMs: number;
}

function getBannerBackupKey(uid: string): string {
  return `vipaura_profile_banner_${uid}`;
}

export function readLocalBannerBackup(uid: string): StoredBannerBackup | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getBannerBackupKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBannerBackup>;
    const cleanUrl = sanitizeProfileBannerUrl(parsed.bannerUrl);
    const explicitlyCleared = Boolean(parsed.explicitlyCleared);
    if (!cleanUrl && !explicitlyCleared) return null;
    const cleanType: ProfileBannerType = cleanUrl
      ? normalizeBannerType(parsed.bannerType, cleanUrl)
      : 'none';
    return {
      bannerUrl: cleanUrl,
      bannerType: cleanType,
      bannerPositionY: normalizeBannerInt(parsed.bannerPositionY, 0, 100, 50),
      bannerStartSec:
        cleanType === 'video' ? normalizeBannerInt(parsed.bannerStartSec, 0, 300, 0) : 0,
      bannerDurationSec:
        cleanType === 'video' ? normalizeBannerInt(parsed.bannerDurationSec, 1, 10, 10) : 0,
      explicitlyCleared,
      savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : 0,
    };
  } catch {
    return null;
  }
}

export function writeLocalBannerBackup(
  uid: string,
  banner: ProfileBannerPayload,
  explicitlyCleared = false
): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const cleanUrl = sanitizeProfileBannerUrl(banner.bannerUrl);
    const cleanType: ProfileBannerType = cleanUrl
      ? normalizeBannerType(banner.bannerType, cleanUrl)
      : 'none';
    const record: StoredBannerBackup = {
      bannerUrl: cleanUrl,
      bannerType: cleanType,
      bannerPositionY: normalizeBannerInt(banner.bannerPositionY, 0, 100, 50),
      bannerStartSec:
        cleanType === 'video' ? normalizeBannerInt(banner.bannerStartSec, 0, 300, 0) : 0,
      bannerDurationSec:
        cleanType === 'video' ? normalizeBannerInt(banner.bannerDurationSec, 1, 10, 10) : 0,
      explicitlyCleared: explicitlyCleared || !cleanUrl,
      savedAtMs: Date.now(),
    };
    window.localStorage.setItem(getBannerBackupKey(uid), JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
}

export async function updateUserProfileBanner(
  uid: string,
  banner: ProfileBannerPayload,
  options?: { silent?: boolean }
): Promise<ProfileBannerPayload> {
  const cleanUrl = sanitizeProfileBannerUrl(banner.bannerUrl);
  const cleanType: ProfileBannerType = cleanUrl
    ? normalizeBannerType(banner.bannerType, cleanUrl)
    : 'none';
  const cleanPosY = normalizeBannerInt(banner.bannerPositionY, 0, 100, 50);
  const cleanStartSec =
    cleanType === 'video'
      ? normalizeBannerInt(banner.bannerStartSec, 0, 300, 0)
      : 0;
  const cleanDurationSec =
    cleanType === 'video'
      ? normalizeBannerInt(banner.bannerDurationSec, 1, 10, 10)
      : 0;

  const saved: ProfileBannerPayload = {
    bannerUrl: cleanUrl,
    bannerType: cleanType,
    bannerPositionY: cleanPosY,
    bannerStartSec: cleanStartSec,
    bannerDurationSec: cleanDurationSec,
  };

  await commitOwnerUserUpdate(
    uid,
    {
      bannerUrl: cleanUrl,
      bannerType: cleanType,
      bannerPositionY: cleanPosY,
      bannerStartSec: cleanStartSec,
      bannerDurationSec: cleanDurationSec,
      updatedAt: serverTimestamp(),
    },
    options
  );
  writeLocalBannerBackup(uid, saved, !cleanUrl || cleanType === 'none');
  return saved;
}

export async function updateUserFollowPrivacy(
  uid: string,
  privacy: {
    showFollowers?: boolean;
    showFollowing?: boolean;
    isPrivateAccount?: boolean;
    dmPrivacy?: DmPrivacyOption;
    dmNonFollowerLimit?: number;
    dmAllowedUsers?: string[];
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (privacy.showFollowers !== undefined) {
    payload.showFollowers = Boolean(privacy.showFollowers);
  }
  if (privacy.showFollowing !== undefined) {
    payload.showFollowing = Boolean(privacy.showFollowing);
  }
  if (privacy.isPrivateAccount !== undefined) {
    payload.isPrivateAccount = Boolean(privacy.isPrivateAccount);
  }
  if (privacy.dmPrivacy !== undefined) {
    payload.dmPrivacy = normalizeDmPrivacy(privacy.dmPrivacy);
  }
  if (privacy.dmNonFollowerLimit !== undefined) {
    payload.dmNonFollowerLimit = normalizeDmNonFollowerLimit(
      privacy.dmNonFollowerLimit
    );
  }
  if (privacy.dmAllowedUsers !== undefined) {
    payload.dmAllowedUsers = normalizeDmAllowedUsers(privacy.dmAllowedUsers);
  }
  await commitOwnerUserUpdate(uid, payload);
}

export async function fetchUserPrivateInfo(
  uid: string,
  fallbackEmail = ''
): Promise<UserPrivateInfo> {
  const path = `users/${uid}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    if (!snap.exists()) {
      return { email: fallbackEmail, phone: '', birthDate: '', gender: '' };
    }
    const d = snap.data();
    return {
      email: typeof d.email === 'string' ? d.email : fallbackEmail,
      phone: typeof d.phone === 'string' ? d.phone : '',
      birthDate: typeof d.birthDate === 'string' ? d.birthDate : '',
      gender: typeof d.gender === 'string' ? d.gender : '',
    };
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return { email: fallbackEmail, phone: '', birthDate: '', gender: '' };
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserPrivateInfo(
  uid: string,
  updates: UserPrivateInfo
): Promise<void> {
  const path = `users/${uid}/private/info`;
  const ref = doc(db, 'users', uid, 'private', 'info');
  try {
    const snap = await getDoc(ref);
    const email = clampString(updates.email, 160);
    const phone = clampString(updates.phone, 32);
    const birthDate = clampString(updates.birthDate, 20);
    const gender = clampString(updates.gender, 40);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        email,
        phone,
        birthDate,
        gender,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email,
        phone,
        birthDate,
        gender,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapPostDoc(id: string, data: Record<string, unknown>): Post {
  return {
    id,
    authorId: String(data.authorId || ''),
    authorUsername: String(data.authorUsername || 'istifadeci'),
    authorDisplayName: String(data.authorDisplayName || 'İstifadəçi'),
    authorAvatarUrl: String(data.authorAvatarUrl || ''),
    mediaType: data.mediaType === 'video' ? 'video' : 'image',
    mediaUrl: String(data.mediaUrl || ''),
    aspectRatio: (data.aspectRatio as AspectRatioOption) || '1:1',
    filterName: (data.filterName as FilterPreset) || 'Normal',
    caption: String(data.caption || ''),
    location: String(data.location || ''),
    visibility: normalizePostVisibility(data.visibility),
    allowComments: data.allowComments !== false,
    allowDownload: data.allowDownload !== false,
    likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
    commentsCount: typeof data.commentsCount === 'number' ? data.commentsCount : 0,
    lastCommentId:
      typeof data.lastCommentId === 'string' ? data.lastCommentId : undefined,
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function subscribePublicPosts(
  onData: (posts: Post[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'posts';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'public'),
    orderBy('createdAt', 'desc'),
    limit(120)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Post[] = snapshot.docs.map((d) =>
        mapPostDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeOwnPosts(
  uid: string,
  onData: (posts: Post[]) => void
): () => void {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const path = 'posts';
  const q = query(
    collection(db, path),
    where('authorId', '==', uid),
    limit(80)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapPostDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (own ${path}):`, error);
        return;
      }
      console.warn('Own posts listener error:', error);
    }
  );
}

export async function fetchScopedRelationshipPosts(
  viewerUid: string,
  followingIds: Set<string>,
  followerIds: Set<string>
): Promise<Post[]> {
  if (!viewerUid) return [];
  const tasks: Promise<Post[]>[] = [];

  const queryTier = async (
    authorId: string,
    visibility: Extract<PostVisibility, 'followers' | 'following' | 'friends'>
  ): Promise<Post[]> => {
    try {
      const q = query(
        collection(db, 'posts'),
        where('authorId', '==', authorId),
        where('visibility', '==', visibility),
        limit(20)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) =>
        mapPostDoc(d.id, d.data() as Record<string, unknown>)
      );
    } catch {
      return [];
    }
  };

  const followedArr = Array.from(followingIds)
    .filter((id) => id && id !== viewerUid && !id.startsWith('demo_'))
    .slice(0, 15);
  const followersArr = Array.from(followerIds)
    .filter((id) => id && id !== viewerUid && !id.startsWith('demo_'))
    .slice(0, 15);

  const mutualIds = followedArr.filter((id) => followerIds.has(id));

  for (const authorId of followedArr) {
    tasks.push(queryTier(authorId, 'followers'));
  }
  for (const authorId of followersArr) {
    tasks.push(queryTier(authorId, 'following'));
  }
  for (const authorId of mutualIds) {
    tasks.push(queryTier(authorId, 'friends'));
  }

  if (tasks.length === 0) return [];
  const results = await Promise.all(tasks);
  const byId = new Map<string, Post>();
  results.flat().forEach((p) => byId.set(p.id, p));
  return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function subscribePublicStories(
  onData: (stories: Story[]) => void
): () => void {
  const path = 'stories';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'public'),
    orderBy('createdAt', 'desc'),
    limit(20)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const nowMs = Date.now();
      const list: Story[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            authorId: data.authorId,
            authorUsername: data.authorUsername,
            authorAvatarUrl: data.authorAvatarUrl || '',
            mediaType: (data.mediaType === 'video' ? 'video' : 'image') as MediaType,
            mediaUrl: data.mediaUrl,
            caption: data.caption || '',
            visibility: 'public' as const,
            createdAtMs: toMillis(data.createdAt),
            expiresAtMs: toMillis(data.expiresAt),
          };
        })
        .filter((s) => s.expiresAtMs > nowMs);
      onData(list);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function mapUserDoc(d: Record<string, unknown>): UserProfile {
  return {
    uid: String(d.uid || ''),
    username: String(d.username || 'istifadeci'),
    usernameChangedAtMs: toOptionalMillis(d.usernameChangedAt),
    displayName: String(d.displayName || 'İstifadəçi'),
    avatarUrl: String(d.avatarUrl || ''),
    bannerUrl: sanitizeProfileBannerUrl(d.bannerUrl),
    bannerType: normalizeBannerType(d.bannerType, d.bannerUrl),
    bannerPositionY: normalizeBannerInt(d.bannerPositionY, 0, 100, 50),
    bannerStartSec: normalizeBannerInt(d.bannerStartSec, 0, 300, 0),
    bannerDurationSec: normalizeBannerInt(d.bannerDurationSec, 0, 10, 10),
    bio: String(d.bio || ''),
    website: String(d.website || ''),
    pronouns: typeof d.pronouns === 'string' ? d.pronouns : '',
    extraLinks: Array.isArray(d.extraLinks)
      ? d.extraLinks.filter((x: unknown): x is string => typeof x === 'string')
      : [],
    musicBanner: typeof d.musicBanner === 'string' ? d.musicBanner : '',
    aiLabeled: Boolean(d.aiLabeled),
    accountCategory: typeof d.accountCategory === 'string' ? d.accountCategory : '',
    isVerifiedBadge: Boolean(d.isVerifiedBadge),
    verifiedByName: typeof d.verifiedByName === 'string' ? d.verifiedByName : '',
    isBusinessVerified: Boolean(d.isBusinessVerified),
    businessName: typeof d.businessName === 'string' ? d.businessName : '',
    businessVerifiedByName: typeof d.businessVerifiedByName === 'string' ? d.businessVerifiedByName : '',
    businessPhone: typeof d.businessPhone === 'string' ? d.businessPhone : '',
    businessLink: typeof d.businessLink === 'string' ? d.businessLink : '',
    businessLang:
      d.businessLang === 'az' ||
      d.businessLang === 'en' ||
      d.businessLang === 'ru' ||
      d.businessLang === 'tr' ||
      d.businessLang === 'ar' ||
      d.businessLang === 'zh'
        ? d.businessLang
        : '',
    postOrder: Array.isArray(d.postOrder)
      ? d.postOrder.filter((x: unknown): x is string => typeof x === 'string')
      : [],
    showFollowers: d.showFollowers !== false,
    showFollowing: d.showFollowing !== false,
    isPrivateAccount: Boolean(d.isPrivateAccount),
    dmPrivacy: normalizeDmPrivacy(d.dmPrivacy),
    dmNonFollowerLimit: normalizeDmNonFollowerLimit(d.dmNonFollowerLimit),
    dmAllowedUsers: normalizeDmAllowedUsers(d.dmAllowedUsers),
    visibility: 'public',
    postsCount: typeof d.postsCount === 'number' ? d.postsCount : 0,
    followersCount: typeof d.followersCount === 'number' ? d.followersCount : 0,
    followingCount: typeof d.followingCount === 'number' ? d.followingCount : 0,
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

export async function fetchPublicCreators(maxLimit = 30): Promise<UserProfile[]> {
  const path = 'users';
  const safeLimit = Math.max(1, Math.min(100, Math.round(maxLimit)));
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'public'),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) =>
      mapUserDoc(docSnap.data() as Record<string, unknown>)
    );
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

let publicUserDirectoryCache: { fetchedAt: number; users: UserProfile[] } | null =
  null;
const PUBLIC_USER_CACHE_TTL_MS = 60_000;

export async function searchPublicUsers(
  rawQuery: string,
  knownUsers: UserProfile[] = [],
  options?: { forceRefresh?: boolean; maxResults?: number }
): Promise<UserProfile[]> {
  const maxResults = Math.max(1, Math.min(100, options?.maxResults ?? 60));
  const now = Date.now();

  let directory: UserProfile[] = [];
  if (
    !options?.forceRefresh &&
    publicUserDirectoryCache &&
    now - publicUserDirectoryCache.fetchedAt < PUBLIC_USER_CACHE_TTL_MS
  ) {
    directory = publicUserDirectoryCache.users;
  } else {
    try {
      const fresh = await fetchPublicCreators(100);
      publicUserDirectoryCache = { fetchedAt: now, users: fresh };
      directory = fresh;
    } catch {
      directory = publicUserDirectoryCache?.users || [];
    }
  }

  const mergedMap = new Map<string, UserProfile>();
  for (const u of directory) {
    if (u?.uid) mergedMap.set(u.uid, u);
  }
  for (const u of knownUsers) {
    if (u?.uid && !u.uid.startsWith('demo_')) {
      mergedMap.set(u.uid, u);
    }
  }

  const cleaned = rawQuery.trim();
  const normalized = cleaned.toLowerCase().replace(/^@/, '');

  // Direct UID lookup fallback if query looks like a Firebase UID and wasn't in directory
  if (
    cleaned.length >= 16 &&
    /^[a-zA-Z0-9_-]+$/.test(cleaned) &&
    !mergedMap.has(cleaned)
  ) {
    const byId = await fetchUserProfileById(cleaned);
    if (byId) {
      mergedMap.set(byId.uid, byId);
    }
  }

  const candidates = Array.from(mergedMap.values()).filter(
    (u) => u.uid && !u.uid.startsWith('demo_')
  );

  if (!normalized) {
    return candidates
      .sort((a, b) => {
        const aVer = (a.isVerifiedBadge ? 1 : 0) + (a.isBusinessVerified ? 1 : 0);
        const bVer = (b.isVerifiedBadge ? 1 : 0) + (b.isBusinessVerified ? 1 : 0);
        if (aVer !== bVer) return bVer - aVer;
        return (b.followersCount || 0) - (a.followersCount || 0);
      })
      .slice(0, maxResults);
  }

  const scored: { user: UserProfile; score: number }[] = [];
  for (const u of candidates) {
    const username = (u.username || '').toLowerCase();
    const displayName = (u.displayName || '').toLowerCase();
    const businessName = (u.businessName || '').toLowerCase();
    const bio = (u.bio || '').toLowerCase();
    const uidLower = (u.uid || '').toLowerCase();

    let score = 0;
    if (uidLower === cleaned.toLowerCase()) score += 1000;
    if (username === normalized) score += 900;
    else if (username.startsWith(normalized)) score += 600;
    else if (username.includes(normalized)) score += 320;

    if (displayName === normalized) score += 800;
    else if (displayName.startsWith(normalized)) score += 500;
    else if (displayName.split(/\s+/).some((w) => w.startsWith(normalized))) {
      score += 420;
    } else if (displayName.includes(normalized)) {
      score += 240;
    }

    if (businessName && businessName.includes(normalized)) score += 260;
    if (bio && bio.includes(normalized)) score += 90;

    if (score > 0) {
      if (u.isVerifiedBadge) score += 45;
      if (u.isBusinessVerified) score += 40;
      score += Math.min(35, Math.log10((u.followersCount || 0) + 1) * 10);
      scored.push({ user: u, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.user.followersCount || 0) - (a.user.followersCount || 0);
  });

  return scored.slice(0, maxResults).map((s) => s.user);
}

export async function fetchUserProfileById(
  uid: string
): Promise<UserProfile | null> {
  if (!uid || uid.startsWith('demo_')) return null;
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;
    return mapUserDoc(snap.data() as Record<string, unknown>);
  } catch (error) {
    if (isTransientOfflineError(error)) {
      try {
        const cached = await getDocFromCache(userRef);
        if (cached.exists()) {
          return mapUserDoc(cached.data() as Record<string, unknown>);
        }
      } catch {
        // ignore cache miss
      }
    }
    return null;
  }
}

async function resolveUserProfiles(
  uids: string[],
  knownProfiles: UserProfile[] = []
): Promise<UserProfile[]> {
  const uniqueIds = Array.from(
    new Set(uids.filter((id) => Boolean(id) && !id.startsWith('demo_')))
  );
  if (uniqueIds.length === 0) return [];

  const knownMap = new Map<string, UserProfile>();
  knownProfiles.forEach((p) => knownMap.set(p.uid, p));

  const missingIds = uniqueIds.filter((id) => !knownMap.has(id));
  if (missingIds.length > 0) {
    const fetched = await Promise.all(
      missingIds.slice(0, 60).map((id) => fetchUserProfileById(id))
    );
    fetched.forEach((prof) => {
      if (prof && prof.uid) knownMap.set(prof.uid, prof);
    });
  }

  return uniqueIds
    .map((id) => knownMap.get(id))
    .filter((p): p is UserProfile => Boolean(p));
}

export async function fetchUserFollowers(
  targetUid: string,
  knownProfiles: UserProfile[] = []
): Promise<UserProfile[]> {
  if (!targetUid || targetUid.startsWith('demo_')) return [];
  const path = `users/${targetUid}/followers`;
  try {
    const q = query(
      collection(db, 'users', targetUid, 'followers'),
      where('targetId', '==', targetUid),
      limit(100)
    );
    const snap = await getDocs(q);
    const followerIds = snap.docs
      .map((d) => String(d.data().followerId || d.id || ''))
      .filter(Boolean);
    return resolveUserProfiles(followerIds, knownProfiles);
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserFollowing(
  targetUid: string,
  knownProfiles: UserProfile[] = []
): Promise<UserProfile[]> {
  if (!targetUid || targetUid.startsWith('demo_')) return [];
  const path = `users/${targetUid}/following`;
  try {
    const q = query(
      collection(db, 'users', targetUid, 'following'),
      where('followerId', '==', targetUid),
      limit(100)
    );
    const snap = await getDocs(q);
    const targetIds = snap.docs
      .map((d) => String(d.data().targetId || d.id || ''))
      .filter(Boolean);
    return resolveUserProfiles(targetIds, knownProfiles);
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface PostLikerEntry {
  profile: UserProfile;
  likedAtMs: number;
}

export async function fetchPostLikers(
  postId: string,
  knownProfiles: UserProfile[] = []
): Promise<PostLikerEntry[]> {
  if (!postId || postId.startsWith('demo_')) return [];
  const path = `posts/${postId}/likes`;
  try {
    const q = query(
      collection(db, 'posts', postId, 'likes'),
      where('postId', '==', postId),
      limit(120)
    );
    const snap = await getDocs(q);
    const rows = snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: String(data.userId || d.id || ''),
          likedAtMs: toMillis(data.createdAt),
        };
      })
      .filter((r) => Boolean(r.uid))
      .sort((a, b) => b.likedAtMs - a.likedAtMs);

    const resolvedProfiles = await resolveUserProfiles(
      rows.map((r) => r.uid),
      knownProfiles
    );
    const profileMap = new Map(resolvedProfiles.map((p) => [p.uid, p]));

    return rows
      .map((r) => {
        const profile = profileMap.get(r.uid);
        if (!profile) return null;
        return { profile, likedAtMs: r.likedAtMs };
      })
      .filter((entry): entry is PostLikerEntry => Boolean(entry));
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const VALID_ASPECT_RATIOS = new Set<AspectRatioOption>([
  '1:1',
  '4:5',
  '4:3',
  '16:9',
  '9:16',
]);

export async function createPost(
  profile: UserProfile,
  payload: {
    mediaType: MediaType;
    mediaUrl: string;
    aspectRatio: AspectRatioOption;
    filterName: FilterPreset;
    caption: string;
    location: string;
    visibility?: PostVisibility;
    allowComments?: boolean;
    allowDownload?: boolean;
  }
): Promise<string> {
  const authorId = auth.currentUser?.uid || profile.uid;
  if (!authorId) {
    throw new Error('Paylaşım etmək üçün hesabınıza daxil olun.');
  }
  if (payload.mediaType !== 'image' && payload.mediaType !== 'video') {
    throw new Error('Yalnız şəkil və ya video paylaşmaq mümkündür.');
  }
  const cleanMediaUrl = (payload.mediaUrl || '').trim();
  if (!cleanMediaUrl) {
    throw new Error('Media faylı tapılmadı. Yenidən yükləyin.');
  }
  if (cleanMediaUrl.length > BLUEPRINT_LIMITS.URL_MAX) {
    throw new Error('Media linki çox uzundur. Faylı yenidən yükləyin.');
  }

  const postRef = doc(collection(db, 'posts'));
  const path = `posts/${postRef.id}`;
  const visibility = normalizePostVisibility(payload.visibility);
  const allowComments = payload.allowComments !== false;
  const allowDownload = payload.allowDownload !== false;
  const aspectRatio: AspectRatioOption = VALID_ASPECT_RATIOS.has(
    payload.aspectRatio
  )
    ? payload.aspectRatio
    : '1:1';
  const filterName =
    clampString(payload.filterName || 'Normal', BLUEPRINT_LIMITS.FILTER_MAX) ||
    'Normal';

  try {
    await setDoc(postRef, {
      authorId,
      authorUsername: sanitizeUsername(profile.username || '', authorId),
      authorDisplayName:
        clampString(
          profile.displayName || profile.username || '',
          BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
        ) || 'İstifadəçi',
      authorAvatarUrl: clampString(
        profile.avatarUrl || '',
        BLUEPRINT_LIMITS.URL_MAX
      ),
      mediaType: payload.mediaType,
      mediaUrl: cleanMediaUrl,
      aspectRatio,
      filterName,
      caption: clampString(payload.caption || '', BLUEPRINT_LIMITS.CAPTION_MAX),
      location: clampString(
        payload.location || '',
        BLUEPRINT_LIMITS.LOCATION_MAX
      ),
      visibility,
      allowComments,
      allowDownload,
      likesCount: 0,
      commentsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  try {
    await updateDoc(doc(db, 'users', authorId), {
      postsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('postsCount yenilənməsi alınmadı (qeyri-kritik):', error);
  }

  return postRef.id;
}

export async function updatePostCaption(
  postId: string,
  caption: string,
  location: string,
  privacy?: {
    visibility?: PostVisibility;
    allowComments?: boolean;
    allowDownload?: boolean;
  }
): Promise<void> {
  const path = `posts/${postId}`;
  const patch: Record<string, unknown> = {
    caption: clampString(caption, BLUEPRINT_LIMITS.CAPTION_MAX),
    location: clampString(location, BLUEPRINT_LIMITS.LOCATION_MAX),
    updatedAt: serverTimestamp(),
  };
  if (privacy?.visibility !== undefined) {
    patch.visibility = normalizePostVisibility(privacy.visibility);
  }
  if (privacy?.allowComments !== undefined) {
    patch.allowComments = Boolean(privacy.allowComments);
  }
  if (privacy?.allowDownload !== undefined) {
    patch.allowDownload = Boolean(privacy.allowDownload);
  }
  try {
    await updateDoc(doc(db, 'posts', postId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePostPrivacySettings(
  postId: string,
  settings: {
    visibility: PostVisibility;
    allowComments: boolean;
    allowDownload: boolean;
  }
): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await updateDoc(doc(db, 'posts', postId), {
      visibility: normalizePostVisibility(settings.visibility),
      allowComments: Boolean(settings.allowComments),
      allowDownload: Boolean(settings.allowDownload),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePost(
  postId: string,
  uid: string,
  _currentPostsCount?: number
): Promise<void> {
  const path = `posts/${postId}`;
  const postRef = doc(db, 'posts', postId);
  try {
    const postSnap = await getDoc(postRef);
    if (!postSnap.exists()) {
      return;
    }
    const postData = postSnap.data();
    if (postData?.authorId !== uid) {
      throw new Error('Yalnız öz paylaşımlarınızı silə bilərsiniz.');
    }
    await deleteDoc(postRef);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'Yalnız öz paylaşımlarınızı silə bilərsiniz.'
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const liveCount = Number(userSnap.data()?.postsCount ?? 0);
      if (liveCount > 0) {
        await updateDoc(userRef, {
          postsCount: Math.max(0, liveCount - 1),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Non-fatal counter sync failure after post deletion
  }
}

export async function createStory(
  profile: UserProfile,
  payload: {
    mediaType: MediaType;
    mediaUrl: string;
    caption: string;
  }
): Promise<string> {
  const storyRef = doc(collection(db, 'stories'));
  const path = `stories/${storyRef.id}`;
  try {
    await setDoc(storyRef, {
      authorId: profile.uid,
      authorUsername: sanitizeUsername(profile.username, profile.uid),
      authorAvatarUrl: clampString(profile.avatarUrl, BLUEPRINT_LIMITS.URL_MAX),
      mediaType: payload.mediaType,
      mediaUrl: clampString(payload.mediaUrl, BLUEPRINT_LIMITS.URL_MAX),
      caption: clampString(payload.caption, BLUEPRINT_LIMITS.STORY_CAPTION_MAX),
      visibility: 'public',
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
    });
    return storyRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleLike(
  postId: string,
  uid: string,
  currentlyLiked: boolean
): Promise<void> {
  const path = `posts/${postId}/likes/${uid}`;
  const likeRef = doc(db, 'posts', postId, 'likes', uid);
  const likedIndexRef = doc(db, 'users', uid, 'likedPosts', postId);
  const postRef = doc(db, 'posts', postId);
  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.delete(likedIndexRef);
      batch.update(postRef, {
        likesCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(likeRef, {
        userId: uid,
        postId,
        createdAt: serverTimestamp(),
      });
      batch.set(likedIndexRef, {
        userId: uid,
        postId,
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function checkUserLikedPosts(
  postIds: string[],
  uid: string
): Promise<Set<string>> {
  if (!uid || postIds.length === 0) return new Set();
  const liked = new Set<string>();
  try {
    await Promise.all(
      postIds.slice(0, 30).map(async (pid) => {
        const snap = await getDoc(doc(db, 'posts', pid, 'likes', uid));
        if (snap.exists()) liked.add(pid);
      })
    );
    return liked;
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return liked;
    }
    handleFirestoreError(error, OperationType.GET, `posts/*/likes/${uid}`);
  }
}

export function subscribePostComments(
  postId: string,
  onData: (comments: PostComment[]) => void
): () => void {
  const path = `posts/${postId}/comments`;
  const q = query(
    collection(db, 'posts', postId, 'comments'),
    where('postId', '==', postId),
    orderBy('createdAt', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PostComment[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          postId: data.postId,
          authorId: data.authorId,
          authorUsername: data.authorUsername,
          authorAvatarUrl: data.authorAvatarUrl || '',
          text: data.text,
          likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
          parentCommentId:
            typeof data.parentCommentId === 'string' && data.parentCommentId
              ? data.parentCommentId
              : undefined,
          replyToUsername:
            typeof data.replyToUsername === 'string' && data.replyToUsername
              ? data.replyToUsername
              : undefined,
          createdAtMs: toMillis(data.createdAt),
        };
      });
      onData(items);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addComment(
  postId: string,
  profile: UserProfile,
  text: string,
  replyTo?: CommentReplyTarget
): Promise<void> {
  const trimmed = clampString(text, BLUEPRINT_LIMITS.COMMENT_MAX);
  if (!trimmed) return;
  const commentRef = doc(collection(db, 'posts', postId, 'comments'));
  const path = `posts/${postId}/comments/${commentRef.id}`;
  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      postId,
      authorId: profile.uid,
      authorUsername: sanitizeUsername(profile.username, profile.uid),
      authorAvatarUrl: clampString(profile.avatarUrl, BLUEPRINT_LIMITS.URL_MAX),
      text: trimmed,
      likesCount: 0,
      createdAt: serverTimestamp(),
    };
    if (replyTo?.parentCommentId) {
      payload.parentCommentId = clampString(
        replyTo.parentCommentId,
        BLUEPRINT_LIMITS.ID_MAX
      );
      if (replyTo.replyToUsername) {
        payload.replyToUsername = sanitizeUsername(replyTo.replyToUsername);
      }
    }
    batch.set(commentRef, payload);
    batch.update(doc(db, 'posts', postId), {
      commentsCount: increment(1),
      lastCommentId: commentRef.id,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUserLikedCommentIds(
  postId: string,
  uid: string
): Promise<Set<string>> {
  if (!postId || !uid) return new Set();
  const path = `posts/${postId}/commentLikes`;
  try {
    const q = query(
      collection(db, 'posts', postId, 'commentLikes'),
      where('postId', '==', postId),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const ids = new Set<string>();
    snap.docs.forEach((d) => {
      const commentId = d.data()?.commentId;
      if (typeof commentId === 'string' && commentId) {
        ids.add(commentId);
      }
    });
    return ids;
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return new Set();
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleCommentLike(
  postId: string,
  commentId: string,
  uid: string,
  currentlyLiked: boolean
): Promise<void> {
  const likeId = `${commentId}_${uid}`;
  const path = `posts/${postId}/commentLikes/${likeId}`;
  const likeRef = doc(db, 'posts', postId, 'commentLikes', likeId);
  const commentRef = doc(db, 'posts', postId, 'comments', commentId);
  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(commentRef, {
        likesCount: increment(-1),
      });
    } else {
      batch.set(likeRef, {
        userId: uid,
        postId,
        commentId,
        createdAt: serverTimestamp(),
      });
      batch.update(commentRef, {
        likesCount: increment(1),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserBookmarks(
  uid: string,
  onData: (savedIds: Set<string>) => void
): () => void {
  const path = `users/${uid}/bookmarks`;
  const q = query(
    collection(db, 'users', uid, 'bookmarks'),
    where('userId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const ids = new Set<string>();
      snapshot.docs.forEach((d) => ids.add(d.data().postId));
      onData(ids);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function toggleBookmark(
  uid: string,
  postId: string,
  currentlySaved: boolean
): Promise<void> {
  const path = `users/${uid}/bookmarks/${postId}`;
  const ref = doc(db, 'users', uid, 'bookmarks', postId);
  try {
    if (currentlySaved) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        userId: uid,
        postId,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserReposts(
  uid: string,
  onData: (repostedIds: Set<string>) => void
): () => void {
  const path = `users/${uid}/reposts`;
  const q = query(
    collection(db, 'users', uid, 'reposts'),
    where('userId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const ids = new Set<string>();
      snapshot.docs.forEach((d) => ids.add(d.data().postId));
      onData(ids);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchUserRepostIds(uid: string): Promise<Set<string>> {
  if (!uid || uid.startsWith('demo_')) return new Set();
  const path = `users/${uid}/reposts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'reposts'),
      where('userId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const ids = new Set<string>();
    snap.docs.forEach((d) => {
      const pid = d.data()?.postId;
      if (typeof pid === 'string' && pid) ids.add(pid);
    });
    return ids;
  } catch (error) {
    if (isTransientOfflineError(error)) return new Set();
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleRepost(
  uid: string,
  postId: string,
  currentlyReposted: boolean
): Promise<void> {
  const path = `users/${uid}/reposts/${postId}`;
  const ref = doc(db, 'users', uid, 'reposts', postId);
  try {
    if (currentlyReposted) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        userId: uid,
        postId,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserLikedPostIds(
  uid: string,
  onData: (likedIds: Set<string>) => void
): () => void {
  const path = `users/${uid}/likedPosts`;
  const q = query(
    collection(db, 'users', uid, 'likedPosts'),
    where('userId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const ids = new Set<string>();
      snapshot.docs.forEach((d) => ids.add(d.data().postId));
      onData(ids);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserFollowing(
  uid: string,
  onData: (followingIds: Set<string>) => void
): () => void {
  const path = `users/${uid}/following`;
  const q = query(
    collection(db, 'users', uid, 'following'),
    where('followerId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const ids = new Set<string>();
      snapshot.docs.forEach((d) => ids.add(d.data().targetId));
      onData(ids);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserFollowers(
  uid: string,
  onData: (followerIds: Set<string>) => void
): () => void {
  const path = `users/${uid}/followers`;
  const q = query(
    collection(db, 'users', uid, 'followers'),
    where('targetId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const ids = new Set<string>();
      snapshot.docs.forEach((d) => ids.add(d.data().followerId));
      onData(ids);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

const FOLLOW_COOLDOWN_MS = 1200;
const FOLLOW_WINDOW_MS = 60_000;
const FOLLOW_MAX_PER_WINDOW = 10;
const lastFollowActionByTarget = new Map<string, number>();
let recentFollowTimestamps: number[] = [];

export async function toggleFollow(
  currentUid: string,
  targetUid: string,
  currentlyFollowing: boolean
): Promise<void> {
  if (!currentUid || !targetUid || currentUid === targetUid) return;
  if (targetUid.startsWith('demo_') || currentUid.startsWith('demo_')) return;

  const activeUser = auth.currentUser;
  if (
    !activeUser ||
    activeUser.uid !== currentUid ||
    (!activeUser.emailVerified && !activeUser.phoneNumber)
  ) {
    throw new Error('İzləmə əməliyyatı üçün təsdiqlənmiş hesab tələb olunur.');
  }

  const now = Date.now();
  const lastAt = lastFollowActionByTarget.get(targetUid) ?? 0;
  if (now - lastAt < FOLLOW_COOLDOWN_MS) {
    return;
  }
  recentFollowTimestamps = recentFollowTimestamps.filter(
    (ts) => now - ts < FOLLOW_WINDOW_MS
  );
  if (recentFollowTimestamps.length >= FOLLOW_MAX_PER_WINDOW) {
    throw new Error('Çox tez-tez izləmə əməliyyatı edilir. Biraz gözləyin.');
  }
  lastFollowActionByTarget.set(targetUid, now);
  recentFollowTimestamps.push(now);

  const path = `users/${targetUid}/followers/${currentUid}`;
  const followerRef = doc(db, 'users', targetUid, 'followers', currentUid);
  const followingRef = doc(db, 'users', currentUid, 'following', targetUid);
  const targetUserRef = doc(db, 'users', targetUid);
  const currentUserRef = doc(db, 'users', currentUid);

  try {
    const batch = writeBatch(db);
    if (currentlyFollowing) {
      batch.delete(followerRef);
      batch.delete(followingRef);
      batch.update(targetUserRef, {
        followersCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      batch.update(currentUserRef, {
        followingCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(followerRef, {
        followerId: currentUid,
        targetId: targetUid,
        createdAt: serverTimestamp(),
      });
      batch.set(followingRef, {
        followerId: currentUid,
        targetId: targetUid,
        createdAt: serverTimestamp(),
      });
      batch.update(targetUserRef, {
        followersCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(currentUserRef, {
        followingCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendFollowRequest(
  requester: UserProfile,
  targetUid: string
): Promise<void> {
  const currentUid = requester.uid;
  if (!currentUid || !targetUid || currentUid === targetUid) return;
  if (targetUid.startsWith('demo_') || currentUid.startsWith('demo_')) return;

  const activeUser = auth.currentUser;
  if (
    !activeUser ||
    activeUser.uid !== currentUid ||
    (!activeUser.emailVerified && !activeUser.phoneNumber)
  ) {
    throw new Error('İzləmə istəyi üçün təsdiqlənmiş hesab tələb olunur.');
  }

  const now = Date.now();
  const lastAt = lastFollowActionByTarget.get(targetUid) ?? 0;
  if (now - lastAt < FOLLOW_COOLDOWN_MS) {
    return;
  }
  recentFollowTimestamps = recentFollowTimestamps.filter(
    (ts) => now - ts < FOLLOW_WINDOW_MS
  );
  if (recentFollowTimestamps.length >= FOLLOW_MAX_PER_WINDOW) {
    throw new Error('Çox tez-tez izləmə əməliyyatı edilir. Biraz gözləyin.');
  }
  lastFollowActionByTarget.set(targetUid, now);
  recentFollowTimestamps.push(now);

  const path = `users/${targetUid}/followRequests/${currentUid}`;
  try {
    await setDoc(doc(db, 'users', targetUid, 'followRequests', currentUid), {
      requesterId: currentUid,
      targetId: targetUid,
      requesterUsername: sanitizeUsername(requester.username, currentUid),
      requesterDisplayName: clampString(requester.displayName || 'İstifadəçi', 60) || 'İstifadəçi',
      requesterAvatarUrl: clampString(requester.avatarUrl || '', 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cancelFollowRequest(
  requesterUid: string,
  targetUid: string
): Promise<void> {
  if (!requesterUid || !targetUid || requesterUid === targetUid) return;
  const path = `users/${targetUid}/followRequests/${requesterUid}`;
  try {
    await deleteDoc(doc(db, 'users', targetUid, 'followRequests', requesterUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function declineFollowRequest(
  ownerUid: string,
  requesterUid: string
): Promise<void> {
  if (!ownerUid || !requesterUid || ownerUid === requesterUid) return;
  const path = `users/${ownerUid}/followRequests/${requesterUid}`;
  try {
    await deleteDoc(doc(db, 'users', ownerUid, 'followRequests', requesterUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function acceptFollowRequest(
  ownerUid: string,
  requesterUid: string
): Promise<void> {
  if (!ownerUid || !requesterUid || ownerUid === requesterUid) return;
  const activeUser = auth.currentUser;
  if (
    !activeUser ||
    activeUser.uid !== ownerUid ||
    (!activeUser.emailVerified && !activeUser.phoneNumber)
  ) {
    throw new Error('İstəyi təsdiqləmək üçün təsdiqlənmiş hesab tələb olunur.');
  }

  const path = `users/${ownerUid}/followRequests/${requesterUid}`;
  const reqRef = doc(db, 'users', ownerUid, 'followRequests', requesterUid);
  const followerRef = doc(db, 'users', ownerUid, 'followers', requesterUid);
  const followingRef = doc(db, 'users', requesterUid, 'following', ownerUid);
  const ownerUserRef = doc(db, 'users', ownerUid);
  const requesterUserRef = doc(db, 'users', requesterUid);

  try {
    const batch = writeBatch(db);
    batch.delete(reqRef);
    batch.set(followerRef, {
      followerId: requesterUid,
      targetId: ownerUid,
      createdAt: serverTimestamp(),
    });
    batch.set(followingRef, {
      followerId: requesterUid,
      targetId: ownerUid,
      createdAt: serverTimestamp(),
    });
    batch.update(ownerUserRef, {
      followersCount: increment(1),
      lastFollowReqId: requesterUid,
      updatedAt: serverTimestamp(),
    });
    batch.update(requesterUserRef, {
      followingCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeIncomingFollowRequests(
  ownerUid: string,
  onData: (requests: FollowRequest[]) => void
): () => void {
  const path = `users/${ownerUid}/followRequests`;
  if (!ownerUid) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'users', ownerUid, 'followRequests'),
    where('targetId', '==', ownerUid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FollowRequest[] = snapshot.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            requesterId: String(d.requesterId || docSnap.id),
            targetId: String(d.targetId || ownerUid),
            requesterUsername: String(d.requesterUsername || 'istifadeci'),
            requesterDisplayName: String(d.requesterDisplayName || 'İstifadəçi'),
            requesterAvatarUrl: String(d.requesterAvatarUrl || ''),
            createdAtMs: toMillis(d.createdAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function checkPendingFollowRequest(
  requesterUid: string,
  targetUid: string
): Promise<boolean> {
  if (!requesterUid || !targetUid || requesterUid === targetUid) return false;
  if (targetUid.startsWith('demo_') || requesterUid.startsWith('demo_')) return false;
  try {
    const snap = await getDoc(
      doc(db, 'users', targetUid, 'followRequests', requesterUid)
    );
    return snap.exists();
  } catch {
    return false;
  }
}

