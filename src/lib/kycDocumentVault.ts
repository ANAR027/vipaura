import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, isTransientOfflineError } from './firebase';

export type KycVaultCollection =
  | 'verificationRequests'
  | 'businessVerificationRequests';

export type KycDocKey = 'front' | 'back' | 'selfie' | 'voen';

const MAX_DATA_URL_LENGTH = 580_000; // Well under 750,000 rule limit & 1 MiB Firestore doc cap
const MISSING_CACHE_TTL_MS = 2 * 60_000;

const vaultDataCache = new Map<string, string>();
const missingCache = new Map<string, number>();
const inFlightLoads = new Map<string, Promise<string | null>>();

function makeCacheKey(
  collectionName: KycVaultCollection,
  userId: string,
  docKey: KycDocKey
): string {
  return `${collectionName}/${userId}/${docKey}`;
}

export function makeKycVaultMarkerUrl(
  collectionName: KycVaultCollection,
  userId: string,
  docKey: KycDocKey
): string {
  return `kyc-vault:${collectionName}/${userId}/${docKey}`;
}

export function isKycVaultMarkerUrl(url?: string | null): boolean {
  return Boolean(url && url.startsWith('kyc-vault:'));
}

export function getCachedKycDocument(
  collectionName: KycVaultCollection,
  userId: string,
  docKey: KycDocKey
): string | null {
  if (!userId) return null;
  return vaultDataCache.get(makeCacheKey(collectionName, userId, docKey)) || null;
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Şəkil oxuna bilmədi.'));
    };
    img.src = objectUrl;
  });
}

export async function compressImageToVaultDataUrl(
  blob: Blob
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' }> {
  const img = await loadImageElement(blob);
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);

  const attempts: { maxDim: number; quality: number }[] = [
    { maxDim: 1280, quality: 0.82 },
    { maxDim: 1120, quality: 0.74 },
    { maxDim: 960, quality: 0.66 },
    { maxDim: 820, quality: 0.56 },
    { maxDim: 680, quality: 0.48 },
    { maxDim: 560, quality: 0.42 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Şəkil sıxılması dəstəklənmir.');
  }

  let lastDataUrl = '';
  for (const step of attempts) {
    const scale = Math.min(1, step.maxDim / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));
    canvas.width = dstW;
    canvas.height = dstH;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dstW, dstH);
    ctx.drawImage(img, 0, 0, dstW, dstH);
    const dataUrl = canvas.toDataURL('image/jpeg', step.quality);
    lastDataUrl = dataUrl;
    if (dataUrl.length >= 32 && dataUrl.length <= MAX_DATA_URL_LENGTH) {
      return { dataUrl, mimeType: 'image/jpeg' };
    }
  }

  if (lastDataUrl.length >= 32 && lastDataUrl.length <= 740_000) {
    return { dataUrl: lastDataUrl, mimeType: 'image/jpeg' };
  }

  throw new Error(
    'Sənəd şəklinin həcmi çox böyükdür. Zəhmət olmasa daha yüngül şəkil seçin.'
  );
}

export async function saveKycDocumentToVault(
  collectionName: KycVaultCollection,
  userId: string,
  docKey: KycDocKey,
  fileOrBlob: Blob
): Promise<string> {
  if (!userId || !docKey) {
    throw new Error('İstifadəçi və ya sənəd növü tapılmadı.');
  }
  const { dataUrl, mimeType } = await compressImageToVaultDataUrl(fileOrBlob);
  const docRef = doc(db, collectionName, userId, 'documents', docKey);
  await setDoc(docRef, {
    uid: userId,
    docKey,
    mimeType,
    dataUrl,
    updatedAt: serverTimestamp(),
  });
  const key = makeCacheKey(collectionName, userId, docKey);
  vaultDataCache.set(key, dataUrl);
  missingCache.delete(key);
  return dataUrl;
}

export async function loadKycDocumentFromVault(
  collectionName: KycVaultCollection,
  userId: string,
  docKey: KycDocKey,
  options?: { force?: boolean }
): Promise<string | null> {
  if (!userId || !docKey) return null;
  const key = makeCacheKey(collectionName, userId, docKey);

  if (!options?.force) {
    const cached = vaultDataCache.get(key);
    if (cached) return cached;

    const missedAt = missingCache.get(key);
    if (missedAt && Date.now() - missedAt < MISSING_CACHE_TTL_MS) {
      return null;
    }

    const pending = inFlightLoads.get(key);
    if (pending) return pending;
  }

  const task = (async (): Promise<string | null> => {
    try {
      const snap = await getDoc(
        doc(db, collectionName, userId, 'documents', docKey)
      );
      if (!snap.exists()) {
        missingCache.set(key, Date.now());
        return null;
      }
      const dataUrl = snap.data()?.dataUrl;
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
        vaultDataCache.set(key, dataUrl);
        missingCache.delete(key);
        return dataUrl;
      }
      missingCache.set(key, Date.now());
      return null;
    } catch (error) {
      if (isTransientOfflineError(error)) {
        console.warn(`KYC vault offline (${key}):`, error);
      } else {
        console.warn(`KYC vault read failed (${key}):`, error);
      }
      return null;
    } finally {
      inFlightLoads.delete(key);
    }
  })();

  inFlightLoads.set(key, task);
  return task;
}

const archivingKeys = new Set<string>();

export async function archiveLegacyUrlToVault(
  collectionName: KycVaultCollection,
  userId: string,
  docKey: KycDocKey,
  legacyUrl: string
): Promise<string | null> {
  if (!userId || !legacyUrl || isKycVaultMarkerUrl(legacyUrl)) return null;
  if (legacyUrl.startsWith('data:image/')) return null;

  const key = makeCacheKey(collectionName, userId, docKey);
  if (vaultDataCache.has(key) || archivingKeys.has(key)) {
    return vaultDataCache.get(key) || null;
  }

  archivingKeys.add(key);
  try {
    const resp = await fetch(legacyUrl, { credentials: 'same-origin' });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (!blob || blob.size === 0 || !blob.type.startsWith('image/')) {
      return null;
    }
    return await saveKycDocumentToVault(collectionName, userId, docKey, blob);
  } catch (err) {
    console.warn(`Legacy KYC archive skipped (${key}):`, err);
    return null;
  } finally {
    archivingKeys.delete(key);
  }
}

export function downloadKycDocument(srcUrl: string, filename: string): void {
  if (!srcUrl || isKycVaultMarkerUrl(srcUrl)) return;
  const link = document.createElement('a');
  link.href = srcUrl;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
