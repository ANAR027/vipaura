export const MAX_CACHE_QUOTA_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB TikTok-style video cache
const MAX_CACHE_FILE_BYTES = 2 * 1024 * 1024 * 1024; // Up to 2 GB per video file
const MAX_MEMORY_OBJECT_URLS = 42;
const DB_NAME = 'forsaj_media_cache_v2';
const META_STORE = 'media_meta';
const BLOB_STORE = 'media_blobs';
const OPFS_DIR_NAME = 'vipaura_tiktok_cache_10gb';

interface CacheMetaRecord {
  url: string;
  fileKey: string;
  sizeBytes: number;
  mimeType: string;
  engine: 'opfs' | 'indexeddb';
  savedAt: number;
  lastAccessedAt: number;
}

export interface MediaCacheStats {
  count: number;
  totalBytes: number;
  maxBytes: number;
  engine: 'opfs' | 'indexeddb';
}

const memoryObjectUrls = new Map<string, string>();
const inFlightReads = new Map<string, Promise<string | null>>();
const inFlightPrefetches = new Map<string, Promise<string | null>>();
let activeQueueController: AbortController | null = null;
let persistRequested = false;

function touchMemoryUrl(url: string, objUrl: string): void {
  if (memoryObjectUrls.has(url)) {
    memoryObjectUrls.delete(url);
  }
  memoryObjectUrls.set(url, objUrl);
  // Evict oldest object URLs from RAM while keeping disk cache intact up to 10 GB
  while (memoryObjectUrls.size > MAX_MEMORY_OBJECT_URLS) {
    const oldestKey = memoryObjectUrls.keys().next().value;
    if (!oldestKey) break;
    const oldUrl = memoryObjectUrls.get(oldestKey);
    memoryObjectUrls.delete(oldestKey);
    if (oldUrl && oldUrl.startsWith('blob:')) {
      // Delay revoke slightly so any video element mid-switch finishes binding cleanly
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(oldUrl);
        } catch {
          // ignore
        }
      }, 4000);
    }
  }
}

export function normalizeCacheUrl(url: string): string {
  if (!url) return '';
  const withoutHash = url.split('#')[0];
  const withoutQuery = withoutHash.split('?')[0].trim();
  const mediaMarker = '/api/media/';
  const markerIdx = withoutQuery.indexOf(mediaMarker);
  if (markerIdx !== -1) {
    return withoutQuery.slice(markerIdx);
  }
  return withoutQuery;
}

export function isCacheableVideoUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('blob:') || url.startsWith('data:')) return false;
  if (url.startsWith('/api/media/')) return true;
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.origin === window.location.origin) return true;
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function hashUrlToFileKey(url: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < url.length; i += 1) {
    const ch = url.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `m_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}_${url.length}`;
}

function ensurePersistentStorage(): void {
  if (persistRequested || typeof navigator === 'undefined') return;
  persistRequested = true;
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {
    // ignore
  }
}

async function getEffectiveQuotaBytes(): Promise<number> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && est.quota > 0) {
        return Math.min(MAX_CACHE_QUOTA_BYTES, Math.floor(est.quota * 0.9));
      }
    }
  } catch {
    // ignore estimate failures
  }
  return MAX_CACHE_QUOTA_BYTES;
}

async function getOpfsCacheDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.storage ||
      typeof navigator.storage.getDirectory !== 'function'
    ) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
  } catch {
    return null;
  }
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) {
        const meta = db.createObjectStore(META_STORE, { keyPath: 'url' });
        meta.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE, { keyPath: 'url' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open cache DB'));
  });
}

async function readMeta(db: IDBDatabase, url: string): Promise<CacheMetaRecord | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).get(url);
      req.onsuccess = () => resolve((req.result as CacheMetaRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getAllMeta(db: IDBDatabase): Promise<CacheMetaRecord[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = () => resolve((req.result as CacheMetaRecord[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function putMeta(db: IDBDatabase, record: CacheMetaRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readwrite');
    tx.objectStore(META_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteCachedEntry(
  db: IDBDatabase,
  record: CacheMetaRecord,
  opfsDir: FileSystemDirectoryHandle | null
): Promise<void> {
  if (record.engine === 'opfs' && opfsDir) {
    try {
      await opfsDir.removeEntry(record.fileKey);
    } catch {
      // ignore missing OPFS file
    }
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
      tx.objectStore(META_STORE).delete(record.url);
      tx.objectStore(BLOB_STORE).delete(record.url);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function enforceQuotaLru(
  db: IDBDatabase,
  incomingUrl: string,
  incomingSize: number,
  opfsDir: FileSystemDirectoryHandle | null
): Promise<void> {
  const quota = await getEffectiveQuotaBytes();
  const records = await getAllMeta(db);
  let total = 0;
  for (const r of records) {
    if (r.url !== incomingUrl) total += r.sizeBytes || 0;
  }
  if (total + incomingSize <= quota) return;

  const sortedOldestFirst = records
    .filter((r) => r.url !== incomingUrl)
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  for (const rec of sortedOldestFirst) {
    if (total + incomingSize <= quota) break;
    await deleteCachedEntry(db, rec, opfsDir);
    total = Math.max(0, total - (rec.sizeBytes || 0));
  }
}

export function getInstantCachedUrlSync(url: string): string | null {
  const key = normalizeCacheUrl(url);
  if (!key) return null;
  const hit = memoryObjectUrls.get(key) || memoryObjectUrls.get(url);
  if (hit) {
    touchMemoryUrl(key, hit);
    return hit;
  }
  return null;
}

export async function cacheMediaBlob(url: string, blob: Blob): Promise<void> {
  const key = normalizeCacheUrl(url);
  if (!key || !blob || blob.size === 0 || blob.size > MAX_CACHE_FILE_BYTES) {
    return;
  }
  ensurePersistentStorage();

  // Immediately expose via memory LRU ObjectURL so subsequent switches are zero-latency
  if (!memoryObjectUrls.has(key)) {
    try {
      const objUrl = URL.createObjectURL(blob);
      touchMemoryUrl(key, objUrl);
    } catch {
      // ignore objectURL creation errors
    }
  }

  try {
    const db = await openCacheDb();
    const opfsDir = await getOpfsCacheDir();
    await enforceQuotaLru(db, key, blob.size, opfsDir);

    const fileKey = hashUrlToFileKey(key);
    const now = Date.now();
    let engine: 'opfs' | 'indexeddb' = 'indexeddb';

    if (opfsDir) {
      try {
        const handle = await opfsDir.getFileHandle(fileKey, { create: true });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        engine = 'opfs';
      } catch {
        engine = 'indexeddb';
      }
    }

    if (engine === 'indexeddb') {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(BLOB_STORE, 'readwrite');
        tx.objectStore(BLOB_STORE).put({ url: key, blob });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    await putMeta(db, {
      url: key,
      fileKey,
      sizeBytes: blob.size,
      mimeType: blob.type || 'video/mp4',
      engine,
      savedAt: now,
      lastAccessedAt: now,
    });
  } catch {
    // ignore storage quota errors
  }
}

export async function getCachedMediaUrl(url: string): Promise<string | null> {
  const key = normalizeCacheUrl(url);
  if (!key) return null;
  const existing = memoryObjectUrls.get(key);
  if (existing) {
    touchMemoryUrl(key, existing);
    return existing;
  }

  const pending = inFlightReads.get(key);
  if (pending) return pending;

  const task = (async (): Promise<string | null> => {
    try {
      const db = await openCacheDb();
      const meta = await readMeta(db, key);
      if (!meta) return null;

      let fileBlob: Blob | null = null;
      if (meta.engine === 'opfs') {
        const opfsDir = await getOpfsCacheDir();
        if (opfsDir) {
          try {
            const handle = await opfsDir.getFileHandle(meta.fileKey);
            fileBlob = await handle.getFile();
          } catch {
            fileBlob = null;
          }
        }
      } else {
        fileBlob = await new Promise<Blob | null>((resolve) => {
          try {
            const tx = db.transaction(BLOB_STORE, 'readonly');
            const req = tx.objectStore(BLOB_STORE).get(key);
            req.onsuccess = () => {
              const row = req.result as { blob?: Blob } | undefined;
              resolve(row?.blob ?? null);
            };
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        });
      }

      if (!fileBlob || fileBlob.size === 0) {
        return null;
      }

      const objUrl = URL.createObjectURL(fileBlob);
      touchMemoryUrl(key, objUrl);

      // Update LRU lastAccessedAt asynchronously
      void putMeta(db, { ...meta, lastAccessedAt: Date.now() }).catch(() => {});
      return objUrl;
    } catch {
      return null;
    } finally {
      inFlightReads.delete(key);
    }
  })();

  inFlightReads.set(key, task);
  return task;
}

export async function prefetchVideoMedia(
  url: string,
  options?: { priority?: 'high' | 'low'; signal?: AbortSignal }
): Promise<string | null> {
  const key = normalizeCacheUrl(url);
  if (!key || !isCacheableVideoUrl(key)) return null;

  const mem = getInstantCachedUrlSync(key);
  if (mem) return mem;

  const diskHit = await getCachedMediaUrl(key);
  if (diskHit) return diskHit;

  if (options?.signal?.aborted) return null;

  const existingFetch = inFlightPrefetches.get(key);
  if (existingFetch) return existingFetch;

  const fetchTask = (async (): Promise<string | null> => {
    try {
      const fetchOpts: RequestInit & { priority?: string } = {
        mode: 'cors',
        credentials: 'same-origin',
        signal: options?.signal,
      };
      if (options?.priority) {
        fetchOpts.priority = options.priority;
      }
      const res = await fetch(key, fetchOpts);
      if (!res.ok) return null;
      const respType = (res.headers.get('content-type') || '').toLowerCase();
      if (respType.includes('text/html') || respType.includes('application/json')) {
        return null;
      }
      const contentLen = Number(res.headers.get('content-length') || 0);
      if (contentLen > MAX_CACHE_FILE_BYTES) return null;
      const blob = await res.blob();
      if (!blob || blob.size === 0 || blob.size > MAX_CACHE_FILE_BYTES) {
        return null;
      }
      await cacheMediaBlob(key, blob);
      return getInstantCachedUrlSync(key);
    } catch {
      return null;
    } finally {
      inFlightPrefetches.delete(key);
    }
  })();

  inFlightPrefetches.set(key, fetchTask);
  return fetchTask;
}

export function prefetchVideoQueue(urls: string[], activeIndex: number): void {
  if (!urls || urls.length === 0) return;

  if (activeQueueController) {
    activeQueueController.abort();
  }
  const controller = new AbortController();
  activeQueueController = controller;

  const orderedTargets: Array<{ url: string; priority: 'high' | 'low' }> = [];
  const pushIdx = (idx: number, priority: 'high' | 'low') => {
    if (idx < 0 || idx >= urls.length) return;
    const u = urls[idx];
    if (u && isCacheableVideoUrl(u)) {
      orderedTargets.push({ url: u, priority });
    }
  };

  // TikTok-style lookahead buffer: current + next 2 + previous 1
  pushIdx(activeIndex, 'high');
  pushIdx(activeIndex + 1, 'high');
  pushIdx(activeIndex + 2, 'low');
  pushIdx(activeIndex - 1, 'low');

  void (async () => {
    for (const item of orderedTargets) {
      if (controller.signal.aborted) break;
      await prefetchVideoMedia(item.url, {
        priority: item.priority,
        signal: controller.signal,
      });
    }
  })();
}

export async function getMediaCacheStats(): Promise<MediaCacheStats> {
  const opfsDir = await getOpfsCacheDir();
  const engine: 'opfs' | 'indexeddb' = opfsDir ? 'opfs' : 'indexeddb';
  try {
    const db = await openCacheDb();
    const records = await getAllMeta(db);
    let totalBytes = 0;
    for (const r of records) {
      totalBytes += r.sizeBytes || 0;
    }
    return {
      count: records.length,
      totalBytes,
      maxBytes: MAX_CACHE_QUOTA_BYTES,
      engine,
    };
  } catch {
    return {
      count: 0,
      totalBytes: 0,
      maxBytes: MAX_CACHE_QUOTA_BYTES,
      engine,
    };
  }
}

export async function clearMediaCache(): Promise<void> {
  if (activeQueueController) {
    activeQueueController.abort();
    activeQueueController = null;
  }
  for (const objUrl of memoryObjectUrls.values()) {
    if (objUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(objUrl);
      } catch {
        // ignore
      }
    }
  }
  memoryObjectUrls.clear();

  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
      tx.objectStore(META_STORE).clear();
      tx.objectStore(BLOB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }

  try {
    const opfsDir = await getOpfsCacheDir();
    if (opfsDir) {
      const entries: string[] = [];
      for await (const key of opfsDir.keys()) {
        entries.push(String(key));
      }
      for (const name of entries) {
        await opfsDir.removeEntry(name).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

const restoredListeners = new Set<(url: string) => void>();
const inFlightServerRestores = new Map<string, Promise<boolean>>();
const recentServerSyncChecked = new Map<string, number>();

export function notifyMediaRestored(url: string): void {
  const cleanUrl = url.split('?')[0];
  restoredListeners.forEach((cb) => {
    try {
      cb(cleanUrl);
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeMediaRestored(
  listener: (url: string) => void
): () => void {
  restoredListeners.add(listener);
  return () => {
    restoredListeners.delete(listener);
  };
}

export async function getCachedMediaFile(url: string): Promise<File | null> {
  const key = normalizeCacheUrl(url);
  if (!key) return null;
  try {
    const db = await openCacheDb();
    const meta = await readMeta(db, key);
    if (!meta) return null;

    let fileBlob: Blob | null = null;
    if (meta.engine === 'opfs') {
      const opfsDir = await getOpfsCacheDir();
      if (opfsDir) {
        try {
          const handle = await opfsDir.getFileHandle(meta.fileKey);
          fileBlob = await handle.getFile();
        } catch {
          fileBlob = null;
        }
      }
    } else {
      fileBlob = await new Promise<Blob | null>((resolve) => {
        try {
          const tx = db.transaction(BLOB_STORE, 'readonly');
          const req = tx.objectStore(BLOB_STORE).get(key);
          req.onsuccess = () => {
            const row = req.result as { blob?: Blob } | undefined;
            resolve(row?.blob ?? null);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }

    if (!fileBlob || fileBlob.size === 0) return null;
    const filename = key.startsWith('/api/media/')
      ? key.slice('/api/media/'.length)
      : 'cached-media.bin';
    const mimeType = fileBlob.type || meta.mimeType || 'application/octet-stream';
    return new File([fileBlob], filename, { type: mimeType });
  } catch {
    return null;
  }
}

export async function restoreMissingMediaToServer(url: string): Promise<boolean> {
  const cleanUrl = normalizeCacheUrl(url);
  if (!cleanUrl.startsWith('/api/media/')) return false;

  const existing = inFlightServerRestores.get(cleanUrl);
  if (existing) return existing;

  const task = (async (): Promise<boolean> => {
    try {
      const cachedFile = await getCachedMediaFile(cleanUrl);
      if (!cachedFile) return false;

      const targetFilename = cleanUrl.slice('/api/media/'.length);
      const chunkSize = 4 * 1024 * 1024;
      const totalChunks = Math.max(1, Math.ceil(cachedFile.size / chunkSize));

      const initRes = await fetch('/api/upload/init', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: cachedFile.type || 'application/octet-stream',
          fileName: cachedFile.name || targetFilename,
          totalSize: cachedFile.size,
          totalChunks,
          targetFilename,
        }),
      });
      if (!initRes.ok) return false;

      const initData = (await initRes.json().catch(() => ({}))) as {
        uploadId?: string;
        alreadyExists?: boolean;
      };
      if (initData.alreadyExists) {
        notifyMediaRestored(cleanUrl);
        return true;
      }
      if (!initData.uploadId) return false;

      for (let i = 0; i < totalChunks; i += 1) {
        const start = i * chunkSize;
        const end = Math.min(cachedFile.size, start + chunkSize);
        const chunk = cachedFile.slice(start, end);
        const chunkRes = await fetch(
          `/api/upload/chunk/${encodeURIComponent(initData.uploadId)}/${i}`,
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: chunk,
          }
        );
        if (!chunkRes.ok) return false;
      }

      const completeRes = await fetch(
        `/api/upload/complete/${encodeURIComponent(initData.uploadId)}`,
        {
          method: 'POST',
          credentials: 'same-origin',
        }
      );
      if (!completeRes.ok) return false;

      notifyMediaRestored(cleanUrl);
      return true;
    } catch {
      return false;
    } finally {
      inFlightServerRestores.delete(cleanUrl);
    }
  })();

  inFlightServerRestores.set(cleanUrl, task);
  return task;
}

export async function syncMissingServerMedia(urls: string[]): Promise<number> {
  const now = Date.now();
  const candidates: string[] = [];
  const seen = new Set<string>();

  for (const raw of urls) {
    const clean = normalizeCacheUrl(raw);
    if (!clean.startsWith('/api/media/') || seen.has(clean)) continue;
    seen.add(clean);
    const prevCheck = recentServerSyncChecked.get(clean) || 0;
    if (now - prevCheck < 30_000) continue;
    recentServerSyncChecked.set(clean, now);
    candidates.push(clean);
  }

  if (candidates.length === 0) return 0;

  try {
    const res = await fetch('/api/media/missing', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: candidates.slice(0, 120) }),
    });
    if (!res.ok) return 0;
    const data = (await res.json().catch(() => ({}))) as { missing?: string[] };
    const missing = Array.isArray(data.missing) ? data.missing : [];
    if (missing.length === 0) return 0;

    let restoredCount = 0;
    for (const missingUrl of missing) {
      const ok = await restoreMissingMediaToServer(missingUrl);
      if (ok) restoredCount += 1;
    }
    return restoredCount;
  } catch {
    return 0;
  }
}

