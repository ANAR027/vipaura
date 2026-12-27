import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import type {
  AdminGeminiResponse,
  AppAnnouncementType,
  AppBannerAccent,
  AppFeatureFlags,
  AppLiveConfig,
  AppLiveConfigPatch,
} from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export const APP_CONFIG_COLLECTION = 'appConfig';
export const APP_LIVE_CONFIG_DOC_ID = 'live';
export const HEAD_ADMIN_EMAIL = 'anarm303@gmail.com';

export const DEFAULT_APP_FEATURES: AppFeatureFlags = {
  reelsEnabled: true,
  storiesEnabled: true,
  liveEnabled: true,
  giftsEnabled: true,
  uploadsEnabled: true,
  commentsEnabled: true,
  dmsEnabled: true,
  registrationEnabled: true,
};

export const DEFAULT_APP_LIVE_CONFIG: AppLiveConfig = {
  appVersion: '2.4.0',
  maintenanceMode: false,
  maintenanceTitle: 'Texniki işlər aparılır',
  maintenanceMessage:
    'Tətbiqdə planlı yeniləmə işləri aparılır. Zəhmət olmasa bir neçə dəqiqə sonra yenidən yoxlayın.',
  announcementEnabled: false,
  announcementTitle: '',
  announcementMessage: '',
  announcementType: 'update',
  announcementId: '',
  bannerAccent: 'sky',
  features: { ...DEFAULT_APP_FEATURES },
  changelog: [],
  updatedByEmail: HEAD_ADMIN_EMAIL,
  updatedAtMs: 0,
};

const VALID_ANNOUNCEMENT_TYPES = new Set<AppAnnouncementType>([
  'info',
  'update',
  'warning',
  'urgent',
]);
const VALID_BANNER_ACCENTS = new Set<AppBannerAccent>([
  'sky',
  'emerald',
  'amber',
  'rose',
  'violet',
]);

export const FEATURE_FLAG_META: Array<{
  key: keyof AppFeatureFlags;
  label: string;
  desc: string;
}> = [
  { key: 'reelsEnabled', label: 'Reels / Videolar', desc: 'Video lenti və paylaşım' },
  { key: 'storiesEnabled', label: 'Hekayələr (Stories)', desc: '24 saatlıq hekayə paylaşımı' },
  { key: 'liveEnabled', label: 'Canlı yayım (Live)', desc: 'Canlı yayım açma və izləmə' },
  { key: 'giftsEnabled', label: 'Canlı hədiyyələr (VA)', desc: 'Hədiyyə göndərmə paneli' },
  { key: 'uploadsEnabled', label: 'Yeni paylaşım', desc: 'Foto/video yükləmə və yaratma' },
  { key: 'commentsEnabled', label: 'Şərhlər', desc: 'Post və Reels şərhləri' },
  { key: 'dmsEnabled', label: 'Mesajlar (DM)', desc: 'Şəxsi mesajlaşma və söhbətlər' },
  { key: 'registrationEnabled', label: 'Yeni qeydiyyat', desc: 'Yeni hesab yaratma imkanı' },
];

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function toMs(raw: unknown): number {
  if (raw instanceof Timestamp) return raw.toMillis();
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return 0;
}

export function sanitizeAppLiveConfig(raw: Record<string, unknown> | undefined): AppLiveConfig {
  if (!raw) return { ...DEFAULT_APP_LIVE_CONFIG, features: { ...DEFAULT_APP_FEATURES }, changelog: [] };

  const fRaw = (raw.features && typeof raw.features === 'object' ? raw.features : {}) as Record<
    string,
    unknown
  >;

  const features: AppFeatureFlags = {
    reelsEnabled: typeof fRaw.reelsEnabled === 'boolean' ? fRaw.reelsEnabled : true,
    storiesEnabled: typeof fRaw.storiesEnabled === 'boolean' ? fRaw.storiesEnabled : true,
    liveEnabled: typeof fRaw.liveEnabled === 'boolean' ? fRaw.liveEnabled : true,
    giftsEnabled: typeof fRaw.giftsEnabled === 'boolean' ? fRaw.giftsEnabled : true,
    uploadsEnabled: typeof fRaw.uploadsEnabled === 'boolean' ? fRaw.uploadsEnabled : true,
    commentsEnabled: typeof fRaw.commentsEnabled === 'boolean' ? fRaw.commentsEnabled : true,
    dmsEnabled: typeof fRaw.dmsEnabled === 'boolean' ? fRaw.dmsEnabled : true,
    registrationEnabled:
      typeof fRaw.registrationEnabled === 'boolean' ? fRaw.registrationEnabled : true,
  };

  const versionClean = cleanText(raw.appVersion, 24);
  const appVersion =
    versionClean && /^[0-9a-zA-Z._-]+$/.test(versionClean)
      ? versionClean
      : DEFAULT_APP_LIVE_CONFIG.appVersion;

  const announcementType = VALID_ANNOUNCEMENT_TYPES.has(raw.announcementType as AppAnnouncementType)
    ? (raw.announcementType as AppAnnouncementType)
    : 'update';

  const bannerAccent = VALID_BANNER_ACCENTS.has(raw.bannerAccent as AppBannerAccent)
    ? (raw.bannerAccent as AppBannerAccent)
    : 'sky';

  const changelog = Array.isArray(raw.changelog)
    ? raw.changelog
        .map((item) => cleanText(item, 180))
        .filter(Boolean)
        .slice(0, 20)
    : [];

  return {
    appVersion,
    maintenanceMode: Boolean(raw.maintenanceMode),
    maintenanceTitle:
      cleanText(raw.maintenanceTitle, 80) || DEFAULT_APP_LIVE_CONFIG.maintenanceTitle,
    maintenanceMessage:
      cleanText(raw.maintenanceMessage, 300) || DEFAULT_APP_LIVE_CONFIG.maintenanceMessage,
    announcementEnabled: Boolean(raw.announcementEnabled),
    announcementTitle: cleanText(raw.announcementTitle, 80),
    announcementMessage: cleanText(raw.announcementMessage, 300),
    announcementType,
    announcementId: cleanText(raw.announcementId, 64),
    bannerAccent,
    features,
    changelog,
    updatedByEmail: cleanText(raw.updatedByEmail, 120) || HEAD_ADMIN_EMAIL,
    updatedAtMs: toMs(raw.updatedAt),
  };
}

export function mergeAppConfigPatch(
  current: AppLiveConfig,
  patch: AppLiveConfigPatch
): AppLiveConfig {
  const nextFeatures: AppFeatureFlags = {
    ...current.features,
    ...(patch.features || {}),
  };

  let nextChangelog = Array.isArray(patch.changelog)
    ? patch.changelog.map((c) => cleanText(c, 180)).filter(Boolean).slice(0, 20)
    : [...current.changelog];

  const entry = cleanText(patch.changelogEntry, 180);
  if (entry) {
    const versionPrefix = cleanText(patch.appVersion || current.appVersion, 24);
    const tagged = versionPrefix && !entry.startsWith('v') ? `v${versionPrefix}: ${entry}` : entry;
    nextChangelog = [tagged.slice(0, 180), ...nextChangelog.filter((c) => c !== tagged)].slice(
      0,
      20
    );
  }

  const nextAnnouncementTitle =
    patch.announcementTitle !== undefined
      ? cleanText(patch.announcementTitle, 80)
      : current.announcementTitle;
  const nextAnnouncementMessage =
    patch.announcementMessage !== undefined
      ? cleanText(patch.announcementMessage, 300)
      : current.announcementMessage;
  const nextAnnouncementEnabled =
    patch.announcementEnabled !== undefined
      ? Boolean(patch.announcementEnabled)
      : current.announcementEnabled;

  const announcementChanged =
    nextAnnouncementTitle !== current.announcementTitle ||
    nextAnnouncementMessage !== current.announcementMessage ||
    (nextAnnouncementEnabled && !current.announcementEnabled);

  const nextAnnouncementId = announcementChanged
    ? `ann_${Date.now()}`
    : current.announcementId || `ann_${Date.now()}`;

  const versionCandidate =
    patch.appVersion !== undefined ? cleanText(patch.appVersion, 24) : current.appVersion;
  const appVersion =
    versionCandidate && /^[0-9a-zA-Z._-]+$/.test(versionCandidate)
      ? versionCandidate
      : current.appVersion;

  return {
    appVersion,
    maintenanceMode:
      patch.maintenanceMode !== undefined ? Boolean(patch.maintenanceMode) : current.maintenanceMode,
    maintenanceTitle:
      patch.maintenanceTitle !== undefined
        ? cleanText(patch.maintenanceTitle, 80) || DEFAULT_APP_LIVE_CONFIG.maintenanceTitle
        : current.maintenanceTitle,
    maintenanceMessage:
      patch.maintenanceMessage !== undefined
        ? cleanText(patch.maintenanceMessage, 300) || DEFAULT_APP_LIVE_CONFIG.maintenanceMessage
        : current.maintenanceMessage,
    announcementEnabled: nextAnnouncementEnabled,
    announcementTitle: nextAnnouncementTitle,
    announcementMessage: nextAnnouncementMessage,
    announcementType:
      patch.announcementType && VALID_ANNOUNCEMENT_TYPES.has(patch.announcementType)
        ? patch.announcementType
        : current.announcementType,
    announcementId: nextAnnouncementId,
    bannerAccent:
      patch.bannerAccent && VALID_BANNER_ACCENTS.has(patch.bannerAccent)
        ? patch.bannerAccent
        : current.bannerAccent,
    features: nextFeatures,
    changelog: nextChangelog,
    updatedByEmail: HEAD_ADMIN_EMAIL,
    updatedAtMs: Date.now(),
  };
}

export function subscribeAppLiveConfig(
  onData: (config: AppLiveConfig) => void
): () => void {
  const ref = doc(db, APP_CONFIG_COLLECTION, APP_LIVE_CONFIG_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData({
          ...DEFAULT_APP_LIVE_CONFIG,
          features: { ...DEFAULT_APP_FEATURES },
          changelog: [],
        });
        return;
      }
      onData(sanitizeAppLiveConfig(snap.data() as Record<string, unknown>));
    },
    (error) => {
      console.warn('appConfig/live oxuma xətası:', error);
      onData({
        ...DEFAULT_APP_LIVE_CONFIG,
        features: { ...DEFAULT_APP_FEATURES },
        changelog: [],
      });
    }
  );
}

export async function publishAppLiveConfig(
  patch: AppLiveConfigPatch,
  current: AppLiveConfig,
  actorEmail: string
): Promise<AppLiveConfig> {
  if (actorEmail.trim().toLowerCase() !== HEAD_ADMIN_EMAIL) {
    throw new Error('Bu əməliyyat yalnız Baş Admin (anarm303@gmail.com) üçündür.');
  }

  const next = mergeAppConfigPatch(current, patch);
  const path = `${APP_CONFIG_COLLECTION}/${APP_LIVE_CONFIG_DOC_ID}`;
  const ref = doc(db, APP_CONFIG_COLLECTION, APP_LIVE_CONFIG_DOC_ID);

  try {
    await setDoc(ref, {
      appVersion: next.appVersion,
      maintenanceMode: next.maintenanceMode,
      maintenanceTitle: next.maintenanceTitle,
      maintenanceMessage: next.maintenanceMessage,
      announcementEnabled: next.announcementEnabled,
      announcementTitle: next.announcementTitle,
      announcementMessage: next.announcementMessage,
      announcementType: next.announcementType,
      announcementId: next.announcementId,
      bannerAccent: next.bannerAccent,
      features: {
        reelsEnabled: next.features.reelsEnabled,
        storiesEnabled: next.features.storiesEnabled,
        liveEnabled: next.features.liveEnabled,
        giftsEnabled: next.features.giftsEnabled,
        uploadsEnabled: next.features.uploadsEnabled,
        commentsEnabled: next.features.commentsEnabled,
        dmsEnabled: next.features.dmsEnabled,
        registrationEnabled: next.features.registrationEnabled,
      },
      changelog: next.changelog.slice(0, 20),
      updatedByEmail: HEAD_ADMIN_EMAIL,
      updatedAt: serverTimestamp(),
    });
    return next;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function askAdminGeminiAssistant(params: {
  message: string;
  errorLog?: string;
  currentConfig: AppLiveConfig;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<AdminGeminiResponse> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Əvvəlcə Baş Admin hesabı ilə daxil olun.');
  }
  const email = (user.email || '').trim().toLowerCase();
  if (email !== HEAD_ADMIN_EMAIL) {
    throw new Error('Bu Gemini AI bölməsi yalnız Baş Admin (anarm303@gmail.com) üçündür.');
  }

  const idToken = await user.getIdToken(false);
  const res = await fetch('/api/admin/gemini-assistant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      message: params.message,
      errorLog: params.errorLog || '',
      currentConfig: {
        appVersion: params.currentConfig.appVersion,
        maintenanceMode: params.currentConfig.maintenanceMode,
        maintenanceTitle: params.currentConfig.maintenanceTitle,
        maintenanceMessage: params.currentConfig.maintenanceMessage,
        announcementEnabled: params.currentConfig.announcementEnabled,
        announcementTitle: params.currentConfig.announcementTitle,
        announcementMessage: params.currentConfig.announcementMessage,
        announcementType: params.currentConfig.announcementType,
        bannerAccent: params.currentConfig.bannerAccent,
        features: params.currentConfig.features,
        changelog: params.currentConfig.changelog.slice(0, 5),
      },
      history: params.history.slice(-10),
    }),
  });

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // ignore invalid json
  }

  if (!res.ok) {
    const errText =
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : `Server xətası (${res.status}).`;
    throw new Error(errText);
  }

  return {
    replyAz:
      typeof data.replyAz === 'string' && data.replyAz.trim()
        ? data.replyAz.trim()
        : 'Sorğu emal edildi.',
    suggestedPatch:
      data.suggestedPatch && typeof data.suggestedPatch === 'object'
        ? (data.suggestedPatch as AppLiveConfigPatch)
        : null,
    actionSummaryAz: Array.isArray(data.actionSummaryAz)
      ? data.actionSummaryAz.filter((s): s is string => typeof s === 'string')
      : [],
    bugFixStepsAz: Array.isArray(data.bugFixStepsAz)
      ? data.bugFixStepsAz.filter((s): s is string => typeof s === 'string')
      : [],
    requiresCodeDeploy: data.requiresCodeDeploy === true,
    modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : 'gemini-helium',
  };
}
