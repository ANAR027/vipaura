import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  sanitizeProfileBannerUrl,
  uploadMediaFile,
  type ProfileBannerPayload,
} from '../lib/forsajService';
import {
  cacheMediaBlob,
  getCachedMediaUrl,
  getInstantCachedUrlSync,
  restoreMissingMediaToServer,
} from '../lib/mediaCache';
import type { ProfileBannerType, UserProfile } from '../types';
import { UserAvatar } from './MediaRenderer';

const MAX_BANNER_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_BANNER_VIDEO_BYTES = 45 * 1024 * 1024;
const MAX_BANNER_VIDEO_DURATION_SEC = 10;

function makeAnimatedBannerSvg(c1: string, c2: string, c3: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 3'><linearGradient id='g' x1='0' x2='1'><stop stop-color='${c1}'><animate attributeName='stop-color' values='${c1};${c2};${c1}' dur='7s' repeatCount='indefinite'/></stop><stop offset='1' stop-color='${c3}'/></linearGradient><rect width='8' height='3' fill='url(#g)'/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const ANIMATED_BANNER_PRESETS: Array<{
  id: string;
  label: string;
  url: string;
}> = [
  {
    id: 'vipaura-gold',
    label: 'VipAura Qızıl',
    url: makeAnimatedBannerSvg('#1e1b4b', '#7e22ce', '#f59e0b'),
  },
  {
    id: 'caspian-neon',
    label: 'Xəzər Neon',
    url: makeAnimatedBannerSvg('#0c4a6e', '#06b6d4', '#1d4ed8'),
  },
  {
    id: 'rose-sunset',
    label: 'Qızıl Gül',
    url: makeAnimatedBannerSvg('#4c0519', '#e11d48', '#f59e0b'),
  },
  {
    id: 'emerald-pulse',
    label: 'Zümrüd Axın',
    url: makeAnimatedBannerSvg('#064e3b', '#10b981', '#0f172a'),
  },
  {
    id: 'midnight-violet',
    label: 'Gecə Aura',
    url: makeAnimatedBannerSvg('#09090b', '#6d28d9', '#be185d'),
  },
  {
    id: 'obsidian-amber',
    label: 'Lüks Qara',
    url: makeAnimatedBannerSvg('#09090b', '#27272a', '#b45309'),
  },
];

function detectBannerTypeFromFile(file: File): ProfileBannerType {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(name)) {
    return 'video';
  }
  if (mime === 'image/gif' || /\.gif$/.test(name)) {
    return 'gif';
  }
  return 'image';
}

function detectBannerTypeFromUrl(url: string): ProfileBannerType {
  const clean = url.trim().toLowerCase();
  if (!clean) return 'none';
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/.test(clean)) return 'video';
  if (/\.gif(\?|#|$)/.test(clean)) return 'gif';
  if (/^data:image\/svg\+xml/i.test(clean)) return 'gif';
  return 'image';
}

function getBannerTypeLabel(type: ProfileBannerType | undefined): string {
  switch (type) {
    case 'video':
      return '10s Video';
    case 'gif':
      return 'Hərəkətli';
    case 'image':
      return 'Şəkil';
    default:
      return '';
  }
}

interface ProfileBannerMediaProps {
  bannerUrl?: string;
  bannerType?: ProfileBannerType;
  bannerPositionY?: number;
  bannerStartSec?: number;
  bannerDurationSec?: number;
  className?: string;
  showBadge?: boolean;
}

export function ProfileBannerMedia({
  bannerUrl,
  bannerType,
  bannerPositionY = 50,
  bannerStartSec = 0,
  bannerDurationSec = 10,
  className = '',
  showBadge = true,
}: ProfileBannerMediaProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const triedCacheRef = useRef(false);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const safeUrl = sanitizeProfileBannerUrl(bannerUrl);
  const effectiveType: ProfileBannerType = !safeUrl
    ? 'none'
    : bannerType && bannerType !== 'none'
      ? bannerType
      : detectBannerTypeFromUrl(safeUrl);

  const [effectiveSrc, setEffectiveSrc] = useState<string>(() => {
    if (!safeUrl || safeUrl.startsWith('data:')) return safeUrl;
    return getInstantCachedUrlSync(safeUrl) || safeUrl;
  });

  const posY = Math.max(0, Math.min(100, Math.round(bannerPositionY ?? 50)));
  const startSec = Math.max(0, Math.round(bannerStartSec ?? 0));
  const clipSec = Math.max(
    1,
    Math.min(MAX_BANNER_VIDEO_DURATION_SEC, Math.round(bannerDurationSec || 10))
  );

  useEffect(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    triedCacheRef.current = false;
    retryCountRef.current = 0;
    setLoadFailed(false);

    if (!safeUrl) {
      setEffectiveSrc('');
      return;
    }
    if (safeUrl.startsWith('data:')) {
      setEffectiveSrc(safeUrl);
      return;
    }

    const instant = getInstantCachedUrlSync(safeUrl);
    setEffectiveSrc(instant || safeUrl);

    if (!safeUrl.startsWith('/api/media/')) return;
    let cancelled = false;
    void (async () => {
      const cached = await getCachedMediaUrl(safeUrl);
      if (cancelled) return;
      if (cached) {
        setEffectiveSrc(cached);
        setLoadFailed(false);
        return;
      }
      try {
        const res = await fetch(safeUrl, { credentials: 'same-origin' });
        if (!res.ok) return;
        const blob = await res.blob();
        if (!blob || blob.size === 0 || cancelled) return;
        await cacheMediaBlob(safeUrl, blob);
      } catch {
        // ignore background cache warmup failures
      }
    })();

    return () => {
      cancelled = true;
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [safeUrl, effectiveType]);

  const handleMediaError = () => {
    if (!safeUrl || safeUrl.startsWith('data:')) {
      setLoadFailed(true);
      return;
    }
    if (!triedCacheRef.current) {
      triedCacheRef.current = true;
      void getCachedMediaUrl(safeUrl).then((cached) => {
        if (cached) {
          setEffectiveSrc(cached);
          setLoadFailed(false);
          if (safeUrl.startsWith('/api/media/')) {
            void restoreMissingMediaToServer(safeUrl);
          }
          return;
        }
        if (retryCountRef.current < 1) {
          retryCountRef.current += 1;
          if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            const cleanUrl = safeUrl.split('#')[0].split('?')[0];
            setLoadFailed(false);
            setEffectiveSrc(`${cleanUrl}?retry=${Date.now()}`);
          }, 800);
          return;
        }
        setLoadFailed(true);
      });
      return;
    }
    if (retryCountRef.current < 1) {
      retryCountRef.current += 1;
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        const cleanUrl = safeUrl.split('#')[0].split('?')[0];
        setLoadFailed(false);
        setEffectiveSrc(`${cleanUrl}?retry=${Date.now()}`);
      }, 800);
      return;
    }
    setLoadFailed(true);
  };

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || effectiveType !== 'video') return;
    vid.muted = true;
    vid.defaultMuted = true;
    vid.volume = 0;
  }, [effectiveType, effectiveSrc]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || effectiveType !== 'video') return;
    if (Number.isFinite(vid.duration) && vid.duration > 0) {
      const clampedStart = Math.min(
        Math.max(0, startSec),
        Math.max(0, vid.duration - 0.5)
      );
      if (Math.abs(vid.currentTime - clampedStart) > 0.25) {
        vid.currentTime = clampedStart;
      }
      void vid.play().catch(() => {});
    }
  }, [effectiveSrc, startSec, clipSec, effectiveType]);

  const handleLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (startSec > 0 && Number.isFinite(vid.duration) && startSec < vid.duration) {
      vid.currentTime = startSec;
    }
    void vid.play().catch(() => {});
  };

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    const clampedStart = Math.min(startSec, Math.max(0, vid.duration - 0.5));
    const endSec = Math.min(vid.duration, clampedStart + clipSec);
    if (vid.currentTime < clampedStart - 0.2 || vid.currentTime >= endSec - 0.08) {
      vid.currentTime = clampedStart;
      if (vid.paused) {
        void vid.play().catch(() => {});
      }
    }
  };

  if (!safeUrl || !effectiveSrc || effectiveType === 'none' || loadFailed) {
    return (
      <div
        className={`relative w-full h-full overflow-hidden bg-gradient-to-br from-zinc-900 via-violet-950/75 to-amber-950/55 dark:from-zinc-950 dark:via-violet-950/60 dark:to-amber-950/40 ${className}`}
      >
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, rgba(168,85,247,0.5), transparent 55%), radial-gradient(circle at 82% 70%, rgba(251,191,36,0.45), transparent 50%)',
          }}
        />
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full overflow-hidden bg-zinc-950 ${className}`}>
      {effectiveType === 'video' ? (
        <video
          ref={videoRef}
          src={effectiveSrc}
          autoPlay
          loop
          muted
          playsInline
          preload={effectiveSrc.startsWith('blob:') ? 'auto' : 'metadata'}
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onVolumeChange={(e) => {
            const v = e.currentTarget;
            if (!v.muted || v.volume !== 0) {
              v.muted = true;
              v.volume = 0;
            }
          }}
          onError={handleMediaError}
          className="w-full h-full object-cover"
          style={{ objectPosition: `50% ${posY}%` }}
        />
      ) : (
        <img
          src={effectiveSrc}
          alt="Profil arxa plan banneri"
          onError={handleMediaError}
          className="w-full h-full object-cover"
          style={{ objectPosition: `50% ${posY}%` }}
        />
      )}

      {/* Subtle readability scrim for overlay header controls & avatar edge */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-black/15 to-black/55" />

      {showBadge && effectiveType === 'gif' && (
        <span className="pointer-events-none absolute bottom-2.5 left-3 px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-sm border border-white/15 text-[10px] font-bold tracking-wider text-white/95 uppercase inline-flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-fuchsia-300" />
          GIF
        </span>
      )}
    </div>
  );
}

interface ProfileBannerEditorModalProps {
  profile: UserProfile;
  onClose: () => void;
  onSave: (payload: ProfileBannerPayload) => Promise<void>;
}

export function ProfileBannerEditorModal({
  profile,
  onClose,
  onSave,
}: ProfileBannerEditorModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [bannerUrl, setBannerUrl] = useState(
    sanitizeProfileBannerUrl(profile.bannerUrl)
  );
  const [bannerType, setBannerType] = useState<ProfileBannerType>(
    profile.bannerType ||
      (profile.bannerUrl ? detectBannerTypeFromUrl(profile.bannerUrl) : 'none')
  );
  const [positionY, setPositionY] = useState<number>(
    profile.bannerPositionY ?? 50
  );
  const [startSec, setStartSec] = useState<number>(profile.bannerStartSec ?? 0);
  const [durationSec, setDurationSec] = useState<number>(
    profile.bannerDurationSec && profile.bannerDurationSec > 0
      ? Math.min(MAX_BANNER_VIDEO_DURATION_SEC, profile.bannerDurationSec)
      : MAX_BANNER_VIDEO_DURATION_SEC
  );
  const [videoTotalSec, setVideoTotalSec] = useState<number>(0);
  const [urlDraft, setUrlDraft] = useState(
    profile.bannerUrl && !profile.bannerUrl.startsWith('data:')
      ? profile.bannerUrl
      : ''
  );
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Probe video duration when a video banner URL is set so user can trim to ≤10s
  useEffect(() => {
    if (bannerType !== 'video' || !bannerUrl) {
      setVideoTotalSec(0);
      return;
    }
    const vid = document.createElement('video');
    vid.preload = 'metadata';
    vid.src = bannerUrl;
    const onMeta = () => {
      const dur = Number.isFinite(vid.duration) ? Math.floor(vid.duration) : 0;
      setVideoTotalSec(dur);
      if (dur > 0) {
        setDurationSec((prev) =>
          Math.max(1, Math.min(MAX_BANNER_VIDEO_DURATION_SEC, dur, prev || 10))
        );
        setStartSec((prev) =>
          Math.max(0, Math.min(Math.max(0, dur - 1), prev))
        );
      }
    };
    vid.addEventListener('loadedmetadata', onMeta);
    return () => {
      vid.removeEventListener('loadedmetadata', onMeta);
      vid.src = '';
    };
  }, [bannerUrl, bannerType]);

  const openFilePicker = (accept: string) => {
    if (!fileInputRef.current) return;
    fileInputRef.current.accept = accept;
    fileInputRef.current.value = '';
    fileInputRef.current.click();
  };

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    setErrorMsg('');
    const detected = detectBannerTypeFromFile(file);
    const maxBytes =
      detected === 'video' ? MAX_BANNER_VIDEO_BYTES : MAX_BANNER_IMAGE_BYTES;
    if (file.size > maxBytes) {
      setErrorMsg(
        detected === 'video'
          ? 'Video faylının ölçüsü 45 MB-dan böyük olmamalıdır.'
          : 'Şəkil və ya GIF faylının ölçüsü 15 MB-dan böyük olmamalıdır.'
      );
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadMediaFile(
        file,
        (pct) => setUploadProgress(Math.max(0, Math.min(100, Math.round(pct)))),
        {
          skipCompress:
            detected === 'gif' ||
            file.type === 'image/webp' ||
            /\.webp$/i.test(file.name || ''),
        }
      );
      setBannerUrl(uploaded.url);
      setBannerType(detected);
      setUrlDraft(uploaded.url);
      setPositionY(50);
      if (detected === 'video') {
        setStartSec(0);
        setDurationSec(MAX_BANNER_VIDEO_DURATION_SEC);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Banner yüklənmədi. Yenidən cəhd edin.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleApplyUrl = () => {
    setErrorMsg('');
    const cleaned = sanitizeProfileBannerUrl(urlDraft);
    if (!cleaned) {
      setErrorMsg('Düzgün https:// bağlantısı və ya yüklənmiş fayl linki daxil edin.');
      return;
    }
    const detected = detectBannerTypeFromUrl(cleaned);
    setBannerUrl(cleaned);
    setBannerType(detected);
    if (detected === 'video') {
      setStartSec(0);
      setDurationSec(MAX_BANNER_VIDEO_DURATION_SEC);
    }
  };

  const handleRemove = () => {
    setBannerUrl('');
    setBannerType('none');
    setUrlDraft('');
    setPositionY(50);
    setStartSec(0);
    setDurationSec(MAX_BANNER_VIDEO_DURATION_SEC);
    setVideoTotalSec(0);
    setErrorMsg('');
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    let finalUrl = bannerType === 'none' ? '' : bannerUrl;
    let finalType: ProfileBannerType = finalUrl ? bannerType : 'none';
    const trimmedDraft = urlDraft.trim();
    if (trimmedDraft && trimmedDraft !== bannerUrl) {
      const cleanedDraft = sanitizeProfileBannerUrl(trimmedDraft);
      if (cleanedDraft) {
        finalUrl = cleanedDraft;
        finalType = detectBannerTypeFromUrl(cleanedDraft);
      }
    }
    setSaving(true);
    try {
      await onSave({
        bannerUrl: finalUrl,
        bannerType: finalUrl ? finalType : 'none',
        bannerPositionY: positionY,
        bannerStartSec: finalType === 'video' ? startSec : 0,
        bannerDurationSec:
          finalType === 'video'
            ? Math.max(1, Math.min(MAX_BANNER_VIDEO_DURATION_SEC, durationSec))
            : 0,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Banner yadda saxlanılmadı.'
      );
    } finally {
      setSaving(false);
    }
  };

  const maxStartSec = Math.max(0, videoTotalSec - 1);

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-[520px] sm:rounded-2xl bg-white dark:bg-[#0B1014] text-zinc-950 dark:text-zinc-50 border-0 sm:border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 h-14 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Bağla"
              className="w-9 h-9 -ml-1.5 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold truncate">
                Profil arxa plan banneri
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Şəkil, hərəkətli GIF və ya 10 saniyəlik video
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={saving || uploading}
            className="px-4 py-1.5 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-60 text-white text-xs font-bold cursor-pointer shrink-0 inline-flex items-center gap-1.5"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Yadda saxla
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400">
              {errorMsg}
            </div>
          )}

          {/* Live TikTok-style Profile Header Preview */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden bg-white dark:bg-zinc-950 shadow-sm">
            <div className="relative h-40 sm:h-44 w-full">
              <ProfileBannerMedia
                bannerUrl={bannerUrl}
                bannerType={bannerType}
                bannerPositionY={positionY}
                bannerStartSec={startSec}
                bannerDurationSec={durationSec}
              />
              <div className="absolute top-3 inset-x-3 flex items-center justify-center pointer-events-none">
                <span className="px-2.5 py-0.5 rounded-full bg-black/45 backdrop-blur-sm text-white text-xs font-bold">
                  @{profile.username}
                </span>
              </div>
              {uploading && (
                <div className="absolute inset-0 bg-black/65 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-white">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-300" />
                  <span className="text-xs font-bold tabular-nums">
                    Yüklənir... {uploadProgress}%
                  </span>
                  <div className="w-40 h-1.5 rounded-full bg-white/20 overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
            <div className="px-4 pb-3.5 flex items-end gap-3 -mt-8 relative z-10">
              <div className="rounded-full ring-4 ring-white dark:ring-zinc-950 bg-zinc-900 shrink-0">
                <UserAvatar
                  src={profile.avatarUrl}
                  name={profile.displayName}
                  size="lg"
                />
              </div>
              <div className="pb-1 min-w-0">
                <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate">
                  {profile.displayName}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {bannerType !== 'none' && bannerUrl
                    ? `Aktiv banner: ${getBannerTypeLabel(bannerType)}`
                    : 'Canlı baxış — hazırda standart fon'}
                </div>
              </div>
            </div>
          </div>

          {/* 3-mode Upload Buttons */}
          <input
            ref={fileInputRef}
            type="file"
            onChange={(e) => void handleFileChange(e.target.files?.[0])}
            className="hidden"
          />
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => openFilePicker('image/jpeg,image/png,image/webp')}
              className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-[#0095F6] bg-zinc-50 dark:bg-zinc-900/70 flex flex-col items-center gap-1.5 text-center cursor-pointer transition-colors disabled:opacity-60"
            >
              <ImageIcon className="w-5 h-5 text-sky-500" />
              <span className="text-xs font-bold">Şəkil</span>
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                JPG / PNG
              </span>
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => openFilePicker('image/gif,image/webp')}
              className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-fuchsia-500 bg-zinc-50 dark:bg-zinc-900/70 flex flex-col items-center gap-1.5 text-center cursor-pointer transition-colors disabled:opacity-60"
            >
              <Sparkles className="w-5 h-5 text-fuchsia-500" />
              <span className="text-xs font-bold">Hərəkətli</span>
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                GIF / WebP
              </span>
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() =>
                openFilePicker('video/mp4,video/webm,video/quicktime')
              }
              className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 bg-zinc-50 dark:bg-zinc-900/70 flex flex-col items-center gap-1.5 text-center cursor-pointer transition-colors disabled:opacity-60"
            >
              <Film className="w-5 h-5 text-amber-500" />
              <span className="text-xs font-bold">Video (10s)</span>
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                MP4 / WebM
              </span>
            </button>
          </div>

          {/* Vertical Crop / Focal Point Control */}
          {bannerUrl && bannerType !== 'none' && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-900/40">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Şaquli mövqe (Yuxarı / Aşağı)</span>
                <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                  {positionY}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={positionY}
                onChange={(e) => setPositionY(Number(e.target.value))}
                className="w-full accent-[#0095F6] cursor-pointer"
              />
            </div>
          )}

          {/* 10-second Video Trim Control */}
          {bannerUrl && bannerType === 'video' && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-600 dark:text-amber-300 inline-flex items-center gap-1.5">
                  <Film className="w-4 h-4" />
                  10 saniyəlik banner hissəsi
                </span>
                <span className="text-[11px] font-mono text-zinc-600 dark:text-zinc-300 tabular-nums">
                  {startSec}s – {startSec + Math.min(MAX_BANNER_VIDEO_DURATION_SEC, durationSec)}s
                </span>
              </div>

              {videoTotalSec > MAX_BANNER_VIDEO_DURATION_SEC && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>Başlama saniyəsi</span>
                    <span className="tabular-nums">
                      Cəmi video: {videoTotalSec}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={maxStartSec}
                    value={Math.min(startSec, maxStartSec)}
                    onChange={(e) => setStartSec(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              )}

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>Müddət (maks. 10 saniyə)</span>
                  <span className="tabular-nums">{durationSec} san.</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={
                    videoTotalSec > 0
                      ? Math.max(
                          2,
                          Math.min(MAX_BANNER_VIDEO_DURATION_SEC, videoTotalSec)
                        )
                      : MAX_BANNER_VIDEO_DURATION_SEC
                  }
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                TikTok kimi səssiz və fasiləsiz təkrarlanaraq profilin arxa fonunda oynayacaq.
              </p>
            </div>
          )}

          {/* Direct URL input */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              Və ya birbaşa şəkil / GIF / video linki
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                maxLength={1000}
                placeholder="https://... (.jpg, .gif, .mp4)"
                className="flex-1 min-w-0 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs focus:outline-none focus:border-[#0095F6]"
              />
              <button
                type="button"
                onClick={handleApplyUrl}
                className="px-3 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold cursor-pointer shrink-0 inline-flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" />
                Tətbiq et
              </button>
            </div>
          </div>

          {/* Built-in Animated Gradient Banners */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Hazır hərəkətli bannerlər
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {ANIMATED_BANNER_PRESETS.map((preset) => {
                const selected = bannerUrl === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setBannerUrl(preset.url);
                      setBannerType('gif');
                      setUrlDraft('');
                      setErrorMsg('');
                    }}
                    className={`relative rounded-xl overflow-hidden border transition-all cursor-pointer text-left ${
                      selected
                        ? 'border-[#0095F6] ring-2 ring-[#0095F6]/35'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      className="w-full h-14 object-cover"
                    />
                    <div className="px-2 py-1 text-[10px] font-semibold truncate bg-white dark:bg-zinc-900 flex items-center justify-between gap-1">
                      <span className="truncate">{preset.label}</span>
                      {selected && (
                        <Check className="w-3 h-3 text-[#0095F6] shrink-0" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Remove button */}
          {bannerUrl && bannerType !== 'none' && (
            <button
              type="button"
              onClick={handleRemove}
              className="w-full py-2.5 rounded-xl border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Banneri sil (standart fona qayıt)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface ProfileBannerButtonProps {
  hasBanner: boolean;
  onClick: () => void;
}

export function ProfileBannerButton({
  hasBanner,
  onClick,
}: ProfileBannerButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={hasBanner ? 'Banneri dəyiş' : 'Banner əlavə et'}
      title={hasBanner ? 'Banneri dəyiş' : 'Banner əlavə et'}
      className="absolute bottom-2.5 right-3 z-20 px-2.5 py-1.5 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-sm border border-white/25 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
    >
      <Camera className="w-3.5 h-3.5 text-amber-300" />
      <span>{hasBanner ? 'Banner' : 'Banner əlavə et'}</span>
    </button>
  );
}
