import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FolderOpen,
  Gift,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { uploadMediaFile } from '../lib/forsajService';
import {
  deleteLiveGift,
  seedDefaultLiveGifts,
  upsertLiveGift,
} from '../lib/liveGiftsService';
import { prefetchVideoMedia } from '../lib/mediaCache';
import { POWER_UP_META } from '../lib/liveReactions';
import { formatVaAmount, VA_COIN_LOGO_URL } from '../lib/vaWallet';
import type { LiveGift, LiveGiftAnimation, LiveGiftPowerUp } from '../types';
import { GiftMedia, isVideoGiftUrl } from './LiveEmojiEffects';

interface LiveGiftsAdminPanelProps {
  gifts: LiveGift[];
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

const ANIMATION_OPTIONS: Array<{ id: LiveGiftAnimation; label: string }> = [
  { id: 'burst', label: 'Partlayış (Burst)' },
  { id: 'rain', label: 'Yağış (Rain)' },
  { id: 'rocket', label: 'Raket uçuşu' },
  { id: 'crown', label: 'Tac yağışı' },
  { id: 'pulse', label: 'Nəbz parıltısı' },
  { id: 'firework', label: 'Atəşfəşanlıq' },
];

const POWER_UP_OPTIONS: Array<{ id: LiveGiftPowerUp; label: string }> = [
  { id: 'none', label: 'Yoxdur (adi hədiyyə)' },
  { id: 'x2', label: '⚡ 2 Qat (30 san)' },
  { id: 'x3', label: '🔥 3 Qat Qızıl (20 san)' },
  { id: 'fog', label: '🌫️ Duman — rəqibin xalını ört (20 san)' },
  { id: 'hide', label: '🔒 Xal gizlət — hər iki xalı gizlət (20 san)' },
  { id: 'freeze', label: '❄️ Dondurma — rəqibi dondur (10 san)' },
];

const ALLOWED_IMAGE_EXT_RE = /\.(gif|webp|png|apng|jpe?g|jpe|jfif|pjp|pjpeg|heic|heif|avif|bmp)$/i;
const ALLOWED_MEDIA_EXT_RE =
  /\.(gif|webp|png|apng|jpe?g|jpe|jfif|pjp|pjpeg|heic|heif|avif|bmp|mp4|webm|mov|m4v|3gp|mkv)$/i;
const ANIMATED_OR_VIDEO_EXT_RE = /\.(gif|webp|apng|mp4|webm|mov|m4v|3gp|mkv)$/i;
const DANGEROUS_EXT_RE =
  /\.(svgz?|html?|xhtml|xml|js|mjs|cjs|ts|css|json|php|py|sh|bat|cmd|exe|dll|apk|ipa|jar|zip|rar|7z|pdf)$/i;
const LIKELY_PAGE_HOST_RE =
  /(?:^|\.)(?:tenor\.com|giphy\.com|imgur\.com|imgbb\.com|ibb\.co|pinterest\.|pin\.it|google\.|bing\.com|yandex\.|duckduckgo\.com|tiktok\.com|instagram\.com|facebook\.com|wikimedia\.org|wikipedia\.org)/i;
const DIRECT_MEDIA_EXT_RE =
  /\.(gif|webp|png|apng|jpe?g|jfif|avif|bmp|mp4|webm|mov|m4v)(\?|#|$)/i;

function isLocalGiftPath(url: string): boolean {
  return url.startsWith('/api/media/') || url.startsWith('/assets/');
}

function isDataMediaUri(url: string): boolean {
  return /^data:(image|video)\/[a-z0-9.+-]+;base64,/i.test(url.trim());
}

function shouldAutoImportUrl(url: string): boolean {
  if (!url || isLocalGiftPath(url)) return false;
  if (isDataMediaUri(url)) return true;
  if (url.length > 900) return true;
  if (!/^https?:\/\//i.test(url)) return false;
  if (DIRECT_MEDIA_EXT_RE.test(url)) return false;
  try {
    const u = new URL(url);
    if (LIKELY_PAGE_HOST_RE.test(u.hostname)) return true;
    return true;
  } catch {
    return false;
  }
}

function normalizeGiftUrl(raw: string): string {
  let text = (raw || '').trim();
  if (!text) return '';

  // Strip surrounding quotes / angle brackets copied from browsers
  text = text.replace(/^["'<]+|["'>]+$/g, '').trim();

  // Keep valid data:image / data:video URIs intact so we can upload them cleanly
  if (isDataMediaUri(text)) return text;

  // Extract URL from Markdown syntax: ![alt](https://...) or [text](https://...)
  const mdMatch = /\]\((https?:\/\/[^\s)]+|\/\/[^\s)]+)\)/i.exec(text);
  if (mdMatch?.[1]) {
    text = mdMatch[1].trim();
  } else if (/\s/.test(text) && !text.startsWith('/')) {
    // Extract first embedded URL when user pastes text + link together
    const urlMatch = /(https?:\/\/[^\s"'<>]+|\/\/[^\s"'<>]+)/i.exec(text);
    if (urlMatch?.[1]) {
      text = urlMatch[1].trim();
    }
  }

  // Handle protocol-relative URLs (e.g. //media.tenor.com/...)
  if (text.startsWith('//')) {
    text = `https:${text}`;
  } else if (text.startsWith('/')) {
    return text;
  } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text)) {
    if (/^[\w.-]+\.[a-z]{2,}(\/|$|\?|#)/i.test(text)) {
      text = `https://${text}`;
    }
  }

  // Unwrap Google Images / Bing / Yandex redirect links
  for (let i = 0; i < 3; i++) {
    try {
      const parsed = new URL(text);
      const unwrapped =
        parsed.searchParams.get('imgurl') ||
        parsed.searchParams.get('mediaurl') ||
        parsed.searchParams.get('img_url') ||
        parsed.searchParams.get('murl') ||
        (parsed.pathname === '/url'
          ? parsed.searchParams.get('url') || parsed.searchParams.get('q')
          : null);
      if (unwrapped && /^https?:\/\//i.test(unwrapped.trim())) {
        text = unwrapped.trim();
        continue;
      }
    } catch {
      break;
    }
    break;
  }

  return text;
}

function validateGiftUrl(raw: string, fieldLabel: string): string | null {
  const normalized = normalizeGiftUrl(raw);
  if (!normalized) return null;
  if (isLocalGiftPath(normalized)) return null;
  if (isDataMediaUri(normalized)) return null;
  if (normalized.length > 4000) {
    return `${fieldLabel} çox uzundur.`;
  }
  if (!/^https?:\/\//i.test(normalized)) {
    return `${fieldLabel} düzgün deyil. Link "https://" ilə başlamalıdır və ya faylı qalereyadan seçin.`;
  }
  try {
    new URL(normalized);
  } catch {
    return `${fieldLabel} düzgün URL formatında deyil.`;
  }
  return null;
}

async function detectFileKindFromMagicBytes(
  file: File
): Promise<{ ext: string; mime: string; mediaType: 'image' | 'video' } | null> {
  try {
    const ab = await file.slice(0, 64).arrayBuffer();
    const b = new Uint8Array(ab);
    if (b.length < 4) return null;

    const headText = new TextDecoder('utf-8', { fatal: false })
      .decode(b)
      .trimStart()
      .toLowerCase();
    if (
      headText.startsWith('<!doctype') ||
      headText.startsWith('<html') ||
      headText.startsWith('<svg') ||
      headText.startsWith('<?xml')
    ) {
      return null;
    }

    // GIF87a / GIF89a
    if (
      b.length >= 6 &&
      b[0] === 0x47 &&
      b[1] === 0x49 &&
      b[2] === 0x46 &&
      b[3] === 0x38 &&
      (b[4] === 0x37 || b[4] === 0x39) &&
      b[5] === 0x61
    ) {
      return { ext: '.gif', mime: 'image/gif', mediaType: 'image' };
    }
    // PNG
    if (
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a
    ) {
      return { ext: '.png', mime: 'image/png', mediaType: 'image' };
    }
    // JPEG
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
      return { ext: '.jpg', mime: 'image/jpeg', mediaType: 'image' };
    }
    // WebP
    if (
      b.length >= 12 &&
      b[0] === 0x52 &&
      b[1] === 0x49 &&
      b[2] === 0x46 &&
      b[3] === 0x46 &&
      b[8] === 0x57 &&
      b[9] === 0x45 &&
      b[10] === 0x42 &&
      b[11] === 0x50
    ) {
      return { ext: '.webp', mime: 'image/webp', mediaType: 'image' };
    }
    // BMP
    if (b[0] === 0x42 && b[1] === 0x4d) {
      return { ext: '.bmp', mime: 'image/bmp', mediaType: 'image' };
    }
    // WebM / MKV
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
      return { ext: '.webm', mime: 'video/webm', mediaType: 'video' };
    }
    // ISO BMFF (ftyp): AVIF, HEIC, MOV, MP4
    if (
      b.length >= 12 &&
      b[4] === 0x66 &&
      b[5] === 0x74 &&
      b[6] === 0x79 &&
      b[7] === 0x70
    ) {
      const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
      if (brand === 'avif' || brand === 'avis') {
        return { ext: '.avif', mime: 'image/avif', mediaType: 'image' };
      }
      if (
        brand === 'heic' ||
        brand === 'heix' ||
        brand === 'hevc' ||
        brand === 'hevx' ||
        brand === 'mif1' ||
        brand === 'msf1' ||
        brand === 'heif'
      ) {
        return { ext: '.heic', mime: 'image/heic', mediaType: 'image' };
      }
      if (brand === 'qt  ') {
        return { ext: '.mov', mime: 'video/quicktime', mediaType: 'video' };
      }
      if (brand.startsWith('3g')) {
        return { ext: '.3gp', mime: 'video/3gpp', mediaType: 'video' };
      }
      return { ext: '.mp4', mime: 'video/mp4', mediaType: 'video' };
    }
    return null;
  } catch {
    return null;
  }
}

async function normalizeSelectedGiftFile(
  file: File,
  allowVideo: boolean
): Promise<{ file: File | null; error?: string }> {
  const mime = (file.type || '').toLowerCase().trim();
  const name = file.name || 'gift';
  if (mime.includes('svg') || DANGEROUS_EXT_RE.test(name)) {
    return {
      file: null,
      error: allowVideo
        ? 'Yalnız GIF, WebP, PNG, JPG, HEIC, AVIF, BMP və ya MP4/WebM/MOV faylı seçə bilərsiniz.'
        : 'Yalnız PNG, JPG, GIF, WebP, HEIC, AVIF və ya BMP şəkli seçə bilərsiniz.',
    };
  }

  // Always inspect actual bytes to handle Android Chrome Downloads with missing MIME/ext
  // or mislabeled files (e.g., a GIF downloaded with .jpg or no extension).
  const magic = await detectFileKindFromMagicBytes(file);
  if (magic) {
    if (!allowVideo && magic.mediaType === 'video') {
      return {
        file: null,
        error: 'İkona bölməsi üçün yalnız şəkil və ya GIF seçin (video üçün 1-ci bölməni istifadə edin).',
      };
    }
    const baseName = name.replace(/\.[^.]+$/, '') || 'gift';
    const needsRename =
      !mime ||
      mime === 'application/octet-stream' ||
      mime === 'binary/octet-stream' ||
      !name.toLowerCase().endsWith(magic.ext);
    if (needsRename || mime !== magic.mime) {
      return {
        file: new File([file], `${baseName}${magic.ext}`, { type: magic.mime }),
      };
    }
    return { file };
  }

  const mimeOk =
    mime.startsWith('image/') || (allowVideo && mime.startsWith('video/'));
  const extOk = allowVideo
    ? ALLOWED_MEDIA_EXT_RE.test(name)
    : ALLOWED_IMAGE_EXT_RE.test(name);
  if (mimeOk || extOk) {
    return { file };
  }

  return {
    file: null,
    error: allowVideo
      ? 'Bu fayl dəstəklənmir. GIF, WebP, PNG, JPG, HEIC, AVIF, BMP və ya MP4/WebM/MOV seçin.'
      : 'Bu fayl dəstəklənmir. PNG, JPG, GIF, WebP, HEIC, AVIF və ya BMP şəkli seçin.',
  };
}

function dataUriToFile(dataUri: string): File | null {
  const match = /^data:((?:image|video)\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUri.trim()
  );
  if (!match) return null;
  const mime = match[1].toLowerCase();
  if (mime.includes('svg')) return null;
  const b64 = match[2].replace(/\s+/g, '');
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const extMap: Record<string, string> = {
      'image/gif': '.gif',
      'image/webp': '.webp',
      'image/png': '.png',
      'image/apng': '.apng',
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/bmp': '.bmp',
      'image/avif': '.avif',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/quicktime': '.mov',
    };
    const ext = extMap[mime] || (mime.startsWith('video/') ? '.mp4' : '.png');
    return new File([bytes], `gift-${Date.now()}${ext}`, { type: mime });
  } catch {
    return null;
  }
}

function shouldSkipCompression(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  const name = file.name || '';
  return (
    mime === 'image/gif' ||
    mime === 'image/webp' ||
    mime === 'image/x-webp' ||
    mime === 'image/apng' ||
    mime.startsWith('video/') ||
    ANIMATED_OR_VIDEO_EXT_RE.test(name)
  );
}

function GiftPreviewThumb({
  src,
  fallbackSrc,
  alt,
  fallbackEmoji,
  className,
  onStatusChange,
}: {
  src: string;
  fallbackSrc?: string;
  alt: string;
  fallbackEmoji: string;
  className?: string;
  onStatusChange?: (status: 'loading' | 'loaded' | 'failed') => void;
}) {
  if (!src && !fallbackSrc) {
    return <span className="text-2xl leading-none">{fallbackEmoji || '🎁'}</span>;
  }
  return (
    <GiftMedia
      src={src || fallbackSrc || ''}
      fallbackSrc={src && fallbackSrc && fallbackSrc !== src ? fallbackSrc : undefined}
      alt={alt}
      fallbackEmoji={fallbackEmoji || '🎁'}
      onStatusChange={onStatusChange}
      className={className || 'w-full h-full object-contain'}
    />
  );
}

export function LiveGiftsAdminPanel({
  gifts,
  onFeedback,
  onError,
}: LiveGiftsAdminPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [emoji, setEmoji] = useState('🎁');
  const [label, setLabel] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [vaCost, setVaCost] = useState('10');
  const [tapPoints, setTapPoints] = useState('100');
  const [animation, setAnimation] = useState<LiveGiftAnimation>('burst');
  const [powerUp, setPowerUp] = useState<LiveGiftPowerUp>('none');
  const [sortOrder, setSortOrder] = useState('50');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<'media' | 'icon' | null>(null);
  const [importingTarget, setImportingTarget] = useState<'media' | 'icon' | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [busyGiftId, setBusyGiftId] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');
  const [localFeedback, setLocalFeedback] = useState('');
  const [failedMediaPreviewSrc, setFailedMediaPreviewSrc] = useState<string | null>(null);
  const [failedIconPreviewSrc, setFailedIconPreviewSrc] = useState<string | null>(null);
  const [brokenGiftIds, setBrokenGiftIds] = useState<Record<string, boolean>>({});

  const mediaGalleryRef = useRef<HTMLInputElement | null>(null);
  const mediaFilesRef = useRef<HTMLInputElement | null>(null);
  const iconGalleryRef = useRef<HTMLInputElement | null>(null);
  const iconFilesRef = useRef<HTMLInputElement | null>(null);
  const autoImportAttemptedRef = useRef<Set<string>>(new Set());

  const reportError = (msg: string) => {
    setLocalError(msg);
    if (msg) setLocalFeedback('');
    onError(msg);
  };

  const reportFeedback = (msg: string) => {
    setLocalFeedback(msg);
    if (msg) setLocalError('');
    onFeedback(msg);
  };

  const sortedGifts = useMemo(
    () =>
      [...gifts].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.vaCost - b.vaCost
      ),
    [gifts]
  );

  const resetForm = () => {
    setEditingId(null);
    setEmoji('🎁');
    setLabel('');
    setMediaUrl('');
    setIconUrl('');
    setVaCost('10');
    setTapPoints('100');
    setAnimation('burst');
    setPowerUp('none');
    setSortOrder(String(sortedGifts.length + 1));
    setActive(true);
    setFailedMediaPreviewSrc(null);
    setFailedIconPreviewSrc(null);
  };

  const startEdit = (gift: LiveGift) => {
    setEditingId(gift.id);
    setEmoji(gift.emoji);
    setLabel(gift.label);
    setMediaUrl(gift.mediaUrl);
    setIconUrl(gift.iconUrl || '');
    setVaCost(String(gift.vaCost));
    setTapPoints(String(gift.tapPoints));
    setAnimation(gift.animation);
    setPowerUp(gift.powerUp);
    setSortOrder(String(gift.sortOrder));
    setActive(gift.active);
    setFailedMediaPreviewSrc(null);
    setFailedIconPreviewSrc(null);
    reportError('');
    reportFeedback('');
  };

  const importGiftUrl = async (
    target: 'media' | 'icon',
    rawUrl: string,
    opts?: { silent?: boolean }
  ): Promise<string | null> => {
    const normalized = normalizeGiftUrl(rawUrl);
    if (!normalized || isLocalGiftPath(normalized)) return normalized || null;

    const allowVideo = target === 'media';
    setImportingTarget(target);
    if (!opts?.silent) reportError('');

    try {
      if (isDataMediaUri(normalized)) {
        const file = dataUriToFile(normalized);
        if (!file) {
          throw new Error('Bu data-link düzgün şəkil/GIF formatında deyil.');
        }
        if (file.size > 20 * 1024 * 1024) {
          throw new Error('Faylın ölçüsü maksimum 20 MB olmalıdır.');
        }
        if (!allowVideo && file.type.startsWith('video/')) {
          throw new Error('İkona bölməsi üçün yalnız şəkil və ya GIF daxil edin.');
        }
        const uploaded = await uploadMediaFile(file, undefined, {
          skipCompress: shouldSkipCompression(file),
        });
        if (target === 'media') {
          setMediaUrl(uploaded.url);
          setFailedMediaPreviewSrc(null);
        } else {
          setIconUrl(uploaded.url);
          setFailedIconPreviewSrc(null);
        }
        if (!opts?.silent) {
          reportFeedback('Brauzer şəkli / GIF uğurla yükləndi və yadda saxlamağa hazırdır!');
        }
        return uploaded.url;
      }

      if (!/^https?:\/\//i.test(normalized)) {
        throw new Error('Link "https://" ilə başlamalıdır.');
      }

      const idToken = await auth.currentUser?.getIdToken().catch(() => null);
      if (!idToken) {
        throw new Error('Yenidən daxil olun (autentifikasiya tapılmadı).');
      }

      const resp = await fetch('/api/gifts/import-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ url: normalized, allowVideo }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        url?: string;
        mediaType?: string;
        error?: string;
      };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Linkdən fayl gətirilə bilmədi.');
      }

      // Immediately persist a local backup copy so server restarts never drop imported gifts
      if (data.url.startsWith('/api/media/')) {
        await prefetchVideoMedia(data.url, { priority: 'high' }).catch(() => {});
      }

      if (target === 'media') {
        setMediaUrl(data.url);
        setFailedMediaPreviewSrc(null);
      } else {
        setIconUrl(data.url);
        setFailedIconPreviewSrc(null);
      }
      if (!opts?.silent) {
        reportFeedback(
          data.mediaType === 'video'
            ? 'Video hədiyyə linkdən uğurla gətirildi!'
            : 'Hədiyyə (GIF / şəkil) linkdən uğurla gətirildi!'
        );
      }
      return data.url;
    } catch (err) {
      if (!opts?.silent) {
        reportError(
          err instanceof Error ? err.message : 'Linkdən fayl gətirilə bilmədi.'
        );
      }
      return null;
    } finally {
      setImportingTarget(null);
    }
  };

  const handleUploadFile = async (
    target: 'media' | 'icon',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const inputEl = e.currentTarget;
    const rawFile = inputEl.files?.[0];
    if (!rawFile) return;

    if (rawFile.size > 25 * 1024 * 1024) {
      reportError('Faylın ölçüsü maksimum 25 MB olmalıdır.');
      inputEl.value = '';
      return;
    }

    setUploadingTarget(target);
    reportError('');
    try {
      const allowVideo = target === 'media';
      const { file, error } = await normalizeSelectedGiftFile(rawFile, allowVideo);
      if (!file) {
        reportError(error || 'Bu fayl formatı dəstəklənmir.');
        return;
      }

      const uploaded = await uploadMediaFile(file, undefined, {
        skipCompress: shouldSkipCompression(file),
      });
      if (target === 'media') {
        setMediaUrl(uploaded.url);
        setFailedMediaPreviewSrc(null);
        reportFeedback(
          uploaded.mediaType === 'video'
            ? 'Hərəkətli video hədiyyə uğurla yükləndi.'
            : 'Hərəkətli şəkil / GIF uğurla yükləndi.'
        );
      } else {
        setIconUrl(uploaded.url);
        setFailedIconPreviewSrc(null);
        reportFeedback(
          'Hədiyyə şəkli (ikona) uğurla əlavə edildi. Hərəkətli link olduğu kimi saxlanıldı.'
        );
      }
    } catch (err) {
      reportError(
        err instanceof Error ? err.message : 'Fayl yüklənərkən xəta baş verdi.'
      );
    } finally {
      setUploadingTarget(null);
      inputEl.value = '';
    }
  };

  const handleUrlInputChange = (target: 'media' | 'icon', val: string) => {
    const cleaned = normalizeGiftUrl(val);
    if (target === 'media') {
      setMediaUrl(cleaned || val);
      setFailedMediaPreviewSrc(null);
    } else {
      setIconUrl(cleaned || val);
      setFailedIconPreviewSrc(null);
    }
  };

  const handleUrlPaste = (
    target: 'media' | 'icon',
    e: React.ClipboardEvent<HTMLInputElement>
  ) => {
    const pasted = e.clipboardData?.getData('text') || '';
    if (!pasted.trim()) return;
    const cleaned = normalizeGiftUrl(pasted);
    if (!cleaned) return;
    e.preventDefault();
    if (target === 'media') {
      setMediaUrl(cleaned);
      setFailedMediaPreviewSrc(null);
    } else {
      setIconUrl(cleaned);
      setFailedIconPreviewSrc(null);
    }
    if (
      !isLocalGiftPath(cleaned) &&
      (isDataMediaUri(cleaned) ||
        cleaned.length > 900 ||
        shouldAutoImportUrl(cleaned) ||
        LIKELY_PAGE_HOST_RE.test(cleaned) ||
        /[?&](?:imgurl|mediaurl|img_url|murl)=/i.test(pasted))
    ) {
      autoImportAttemptedRef.current.add(`${target}:${cleaned}`);
      void importGiftUrl(target, cleaned, { silent: false });
    }
  };

  const handlePreviewError = (target: 'media' | 'icon', failedSrc: string) => {
    if (target === 'media') {
      setFailedMediaPreviewSrc(failedSrc);
    } else {
      setFailedIconPreviewSrc(failedSrc);
    }
    const key = `${target}:${failedSrc}`;
    if (
      failedSrc &&
      !isLocalGiftPath(failedSrc) &&
      /^https?:\/\//i.test(failedSrc) &&
      !autoImportAttemptedRef.current.has(key) &&
      importingTarget === null
    ) {
      autoImportAttemptedRef.current.add(key);
      void importGiftUrl(target, failedSrc, { silent: true });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = label.trim();
    let cleanMediaUrl = normalizeGiftUrl(mediaUrl);
    let cleanIconUrl = normalizeGiftUrl(iconUrl);
    const parsedCost = Math.floor(Number(vaCost));
    const parsedPoints = Math.floor(Number(tapPoints));

    if (!cleanLabel) {
      reportError('Hədiyyənin adını daxil edin.');
      return;
    }
    if (!Number.isFinite(parsedCost) || parsedCost < 1 || parsedCost > 1_000_000) {
      reportError('VA qiyməti 1 ilə 1.000.000 arasında olmalıdır.');
      return;
    }
    if (
      !Number.isFinite(parsedPoints) ||
      parsedPoints < 1 ||
      parsedPoints > 1_000_000
    ) {
      reportError('Ekran tık xalı 1 ilə 1.000.000 arasında olmalıdır.');
      return;
    }

    const mediaErr = validateGiftUrl(cleanMediaUrl, 'Hərəkətli hədiyyə linki');
    if (mediaErr) {
      reportError(mediaErr);
      return;
    }
    const iconErr = validateGiftUrl(cleanIconUrl, 'Hədiyyə şəkli linki');
    if (iconErr) {
      reportError(iconErr);
      return;
    }

    setSaving(true);
    reportError('');
    reportFeedback('');
    try {
      // Automatically pull browser links (data URIs, >900 chars, webpage links, or broken hotlinks)
      if (
        cleanMediaUrl &&
        !isLocalGiftPath(cleanMediaUrl) &&
        (isDataMediaUri(cleanMediaUrl) ||
          cleanMediaUrl.length > 900 ||
          failedMediaPreviewSrc === cleanMediaUrl ||
          !DIRECT_MEDIA_EXT_RE.test(cleanMediaUrl))
      ) {
        const imported = await importGiftUrl('media', cleanMediaUrl, {
          silent: true,
        });
        if (imported) {
          cleanMediaUrl = imported;
        } else if (isDataMediaUri(cleanMediaUrl) || cleanMediaUrl.length > 1000) {
          reportError(
            'Hərəkətli link avtomatik yüklənə bilmədi. Faylı yükləyib «Yükləmələrdən seç» ilə əlavə edin.'
          );
          return;
        }
      }

      if (
        cleanIconUrl &&
        !isLocalGiftPath(cleanIconUrl) &&
        (isDataMediaUri(cleanIconUrl) ||
          cleanIconUrl.length > 900 ||
          failedIconPreviewSrc === cleanIconUrl ||
          !DIRECT_MEDIA_EXT_RE.test(cleanIconUrl))
      ) {
        const imported = await importGiftUrl('icon', cleanIconUrl, {
          silent: true,
        });
        if (imported) {
          cleanIconUrl = imported;
        } else if (isDataMediaUri(cleanIconUrl) || cleanIconUrl.length > 1000) {
          reportError(
            'Hədiyyə şəkli linki avtomatik yüklənə bilmədi. Şəkli «Qalereyadan şəkil seç» ilə əlavə edin.'
          );
          return;
        }
      }

      await upsertLiveGift({
        id: editingId || undefined,
        emoji: emoji.trim() || '🎁',
        label: cleanLabel,
        mediaUrl: cleanMediaUrl,
        iconUrl: cleanIconUrl,
        vaCost: parsedCost,
        tapPoints: parsedPoints,
        animation,
        powerUp,
        active,
        sortOrder: Math.max(0, Math.floor(Number(sortOrder) || 100)),
      });
      reportFeedback(
        editingId
          ? `"${cleanLabel}" hədiyyəsi yeniləndi (${formatVaAmount(parsedCost)} VA).`
          : `"${cleanLabel}" yeni hədiyyəsi əlavə edildi (${formatVaAmount(parsedCost)} VA).`
      );
      resetForm();
    } catch (err) {
      reportError(
        err instanceof Error ? err.message : 'Hədiyyə yadda saxlanılmadı.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    reportError('');
    reportFeedback('');
    try {
      const count = await seedDefaultLiveGifts();
      if (count === 0) {
        reportFeedback(
          'Bütün standart hədiyyələr və PK gücləndiricilər artıq bazada mövcuddur.'
        );
      } else {
        reportFeedback(
          `${count} yeni standart hədiyyə və PK gücləndirici bazaya yükləndi! İndi qiymətləri istədiyiniz kimi dəyişə bilərsiniz.`
        );
      }
    } catch (err) {
      reportError(
        err instanceof Error
          ? err.message
          : 'Standart hədiyyələr yüklənə bilmədi.'
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleActive = async (gift: LiveGift) => {
    setBusyGiftId(gift.id);
    reportError('');
    try {
      await upsertLiveGift({
        id: gift.id,
        emoji: gift.emoji,
        label: gift.label,
        mediaUrl: gift.mediaUrl,
        iconUrl: gift.iconUrl,
        vaCost: gift.vaCost,
        tapPoints: gift.tapPoints,
        animation: gift.animation,
        powerUp: gift.powerUp,
        isSpecial: gift.isSpecial,
        active: !gift.active,
        sortOrder: gift.sortOrder,
      });
      reportFeedback(
        `"${gift.label}" ${!gift.active ? 'aktiv edildi' : 'gizlədildi'}.`
      );
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Status dəyişdirilə bilmədi.');
    } finally {
      setBusyGiftId(null);
    }
  };

  const handleDelete = async (gift: LiveGift) => {
    setBusyGiftId(gift.id);
    reportError('');
    try {
      await deleteLiveGift(gift.id);
      if (editingId === gift.id) resetForm();
      reportFeedback(`"${gift.label}" hədiyyəsi silindi.`);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Hədiyyə silinə bilmədi.');
    } finally {
      setBusyGiftId(null);
    }
  };

  const triggerPicker = (ref: React.RefObject<HTMLInputElement | null>) => {
    if (ref.current) {
      ref.current.value = '';
      ref.current.click();
    }
  };

  const previewPowerMeta = POWER_UP_META[powerUp];
  const normalizedMediaPreview = normalizeGiftUrl(mediaUrl);
  const normalizedIconPreview = normalizeGiftUrl(iconUrl);
  const mediaPreviewFailed =
    Boolean(normalizedMediaPreview) && failedMediaPreviewSrc === normalizedMediaPreview;
  const iconPreviewFailed =
    Boolean(normalizedIconPreview) && failedIconPreviewSrc === normalizedIconPreview;
  const isUploadingAny = uploadingTarget !== null || importingTarget !== null;

  return (
    <div className="space-y-5">
      {/* Header / Quick Seed */}
      <section className="rounded-2xl border border-fuchsia-500/35 bg-gradient-to-br from-fuchsia-950/70 via-zinc-950 to-amber-950/40 p-4 text-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/40 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5 text-fuchsia-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black tracking-tight">
                Canlı Hədiyyələr &amp; Hərəkətli GIF Kataloqu
              </h3>
              <p className="text-[11px] text-zinc-300">
                Hərəkətli GIF/video linki və ya qalereyadan şəkil/video əlavə edin, VA qiymətini
                və PK gücləndiricisini tənzimləyin.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedDefaults()}
            className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            <span>
              {seeding
                ? 'Yüklənir...'
                : 'Standart hədiyyələri bazaya yüklə'}
            </span>
          </button>
        </div>
      </section>

      {/* Add / Edit Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-4 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black text-zinc-900 dark:text-zinc-100">
            <Sparkles className="w-4 h-4 text-fuchsia-500" />
            <span>
              {editingId
                ? 'Hədiyyəni redaktə et'
                : 'Yeni hədiyyə / hərəkətli GIF əlavə et'}
            </span>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Ləğv et
            </button>
          )}
        </div>

        {/* Inline Feedback / Error so it is always visible on mobile */}
        {localError && (
          <div className="px-3 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{localError}</span>
          </div>
        )}
        {localFeedback && (
          <div className="px-3 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{localFeedback}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
              Emoji
            </label>
            <input
              type="text"
              value={emoji}
              onChange={(e) => setEmoji(e.target.value)}
              maxLength={16}
              placeholder="🎁"
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-center text-lg focus:outline-none focus:border-fuchsia-500"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
              Hədiyyənin adı
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={40}
              placeholder="Məs: Qızıl Şir / Raket"
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold focus:outline-none focus:border-fuchsia-500"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
              Qiymət (VA)
            </label>
            <input
              type="number"
              min={1}
              max={1000000}
              value={vaCost}
              onChange={(e) => setVaCost(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-black tabular-nums focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
              Tık / Yarış xalı
            </label>
            <input
              type="number"
              min={1}
              max={1000000}
              value={tapPoints}
              onChange={(e) => setTapPoints(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-bold tabular-nums focus:outline-none focus:border-fuchsia-500"
            />
          </div>
        </div>

        {/* 1) Animated GIF / WebP / Video Link OR Upload */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-950/50 p-3 space-y-2">
          <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-fuchsia-600 dark:text-fuchsia-300">
            <Link2 className="w-3.5 h-3.5" />
            <span>1. Hərəkətli hədiyyə (GIF / WebP / Video linki və ya fayl)</span>
          </label>

          <div className="flex gap-2 items-center">
            <div className="relative flex items-center flex-1 min-w-0">
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={mediaUrl}
                onChange={(e) => handleUrlInputChange('media', e.target.value)}
                onPaste={(e) => handleUrlPaste('media', e)}
                placeholder="https://... (GIF, şəkil, Tenor, Giphy, Google linki)"
                className="w-full min-h-[42px] pl-3 pr-9 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-fuchsia-500"
              />
              {mediaUrl && (
                <button
                  type="button"
                  aria-label="Linki təmizlə"
                  onClick={() => {
                    setMediaUrl('');
                    setFailedMediaPreviewSrc(null);
                  }}
                  className="absolute right-2.5 w-6 h-6 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {normalizedMediaPreview && !isLocalGiftPath(normalizedMediaPreview) && (
              <button
                type="button"
                title="Linkdən yüklə"
                aria-label="Linkdən yüklə"
                disabled={isUploadingAny}
                onClick={() => void importGiftUrl('media', normalizedMediaPreview)}
                className="min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {importingTarget === 'media' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {importingTarget === 'media' ? 'Gətirilir...' : 'Linkdən yüklə'}
                </span>
              </button>
            )}
          </div>

          <input
            ref={mediaGalleryRef}
            type="file"
            accept="image/*,video/*"
            onChange={(e) => void handleUploadFile('media', e)}
            className="hidden"
          />
          <input
            ref={mediaFilesRef}
            type="file"
            onChange={(e) => void handleUploadFile('media', e)}
            className="hidden"
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isUploadingAny}
              onClick={() => triggerPicker(mediaGalleryRef)}
              className="min-h-[40px] px-3 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                {uploadingTarget === 'media'
                  ? 'Yüklənir...'
                  : importingTarget === 'media'
                    ? 'Linkdən gətirilir...'
                    : 'Qalereyadan seç'}
              </span>
            </button>
            <button
              type="button"
              disabled={isUploadingAny}
              onClick={() => triggerPicker(mediaFilesRef)}
              className="min-h-[40px] px-3 rounded-xl bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              <span>
                {uploadingTarget === 'media'
                  ? 'Yüklənir...'
                  : importingTarget === 'media'
                    ? 'Gətirilir...'
                    : 'Yükləmələrdən seç'}
              </span>
            </button>
          </div>

          {mediaPreviewFailed && importingTarget !== 'media' && (
            <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              Önizləmə birbaşa açılmadı. «Linkdən yüklə» düyməsini sıxın və ya faylı Chrome
              «Yükləmələr» qovluğundan seçin.
            </p>
          )}
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            İstənilən GIF, şəkil, Tenor/Giphy/Google linkini yapışdırın və ya qalereya / Chrome
            «Yükləmələr» qovluğundan seçin — uzantısız fayllar da avtomatik tanınır.
          </p>
        </div>

        {/* 2) Optional Gallery Image / Button Icon (kept separate from mediaUrl link!) */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-950/50 p-3 space-y-2">
          <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
            <ImageIcon className="w-3.5 h-3.5" />
            <span>2. Hədiyyə şəkli / ikonası (istəyə görə — qalereyadan şəkil)</span>
          </label>

          <div className="flex gap-2 items-center">
            <div className="relative flex items-center flex-1 min-w-0">
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={iconUrl}
                onChange={(e) => handleUrlInputChange('icon', e.target.value)}
                onPaste={(e) => handleUrlPaste('icon', e)}
                placeholder="Şəkil/GIF linki və ya qalereyadan seçin..."
                className="w-full min-h-[40px] pl-3 pr-9 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
              />
              {iconUrl && (
                <button
                  type="button"
                  aria-label="Şəkli təmizlə"
                  onClick={() => {
                    setIconUrl('');
                    setFailedIconPreviewSrc(null);
                  }}
                  className="absolute right-2.5 w-6 h-6 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {normalizedIconPreview && !isLocalGiftPath(normalizedIconPreview) && (
              <button
                type="button"
                title="Linkdən yüklə"
                aria-label="Linkdən yüklə"
                disabled={isUploadingAny}
                onClick={() => void importGiftUrl('icon', normalizedIconPreview)}
                className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {importingTarget === 'icon' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {importingTarget === 'icon' ? 'Gətirilir...' : 'Linkdən yüklə'}
                </span>
              </button>
            )}
          </div>

          <input
            ref={iconGalleryRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleUploadFile('icon', e)}
            className="hidden"
          />
          <input
            ref={iconFilesRef}
            type="file"
            onChange={(e) => void handleUploadFile('icon', e)}
            className="hidden"
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isUploadingAny}
              onClick={() => triggerPicker(iconGalleryRef)}
              className="min-h-[38px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                {uploadingTarget === 'icon'
                  ? 'Yüklənir...'
                  : importingTarget === 'icon'
                    ? 'Gətirilir...'
                    : 'Qalereyadan şəkil seç'}
              </span>
            </button>
            <button
              type="button"
              disabled={isUploadingAny}
              onClick={() => triggerPicker(iconFilesRef)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              <span>
                {uploadingTarget === 'icon'
                  ? 'Yüklənir...'
                  : importingTarget === 'icon'
                    ? 'Gətirilir...'
                    : 'Yükləmələrdən'}
              </span>
            </button>
          </div>

          {iconPreviewFailed && importingTarget !== 'icon' && (
            <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              Seçilən şəkil birbaşa açılmadı — «Linkdən yüklə» sıxın və ya qalereyadan şəkil seçin.
            </p>
          )}
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            Yuxarıda hərəkətli link qoyub, buradan qalereyadan və ya linkdən ayrıca düymə şəkli
            əlavə edə bilərsiniz — link silinmir.
          </p>
        </div>

        {/* Animation + Power-up + Sort */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-4">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
              Animasiya stili
            </label>
            <select
              value={animation}
              onChange={(e) => setAnimation(e.target.value as LiveGiftAnimation)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold focus:outline-none focus:border-fuchsia-500"
            >
              {ANIMATION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
              PK Yarış Gücləndiricisi
            </label>
            <select
              value={powerUp}
              onChange={(e) => setPowerUp(e.target.value as LiveGiftPowerUp)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold focus:outline-none focus:border-fuchsia-500"
            >
              {POWER_UP_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
              Sıra
            </label>
            <input
              type="number"
              min={0}
              max={10000}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums focus:outline-none focus:border-fuchsia-500"
            />
          </div>
        </div>

        {/* Live Preview + Save */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/35 bg-zinc-950 px-3 py-2 text-white">
            {/* Button icon preview */}
            <div
              className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center overflow-hidden shrink-0"
              title="Düymə şəkli"
            >
              {normalizedIconPreview ? (
                <GiftMedia
                  src={normalizedIconPreview}
                  fallbackSrc={normalizedMediaPreview || undefined}
                  alt={label || 'İkona'}
                  fallbackEmoji={emoji || '🎁'}
                  onStatusChange={(st) => {
                    if (st === 'failed') handlePreviewError('icon', normalizedIconPreview);
                    else if (st === 'loaded') setFailedIconPreviewSrc(null);
                  }}
                  className="w-full h-full object-contain"
                />
              ) : normalizedMediaPreview ? (
                <GiftMedia
                  src={normalizedMediaPreview}
                  alt={label || 'Önizləmə'}
                  fallbackEmoji={emoji || '🎁'}
                  onStatusChange={(st) => {
                    if (st === 'failed') handlePreviewError('media', normalizedMediaPreview);
                    else if (st === 'loaded') setFailedMediaPreviewSrc(null);
                  }}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-2xl leading-none">{emoji || '🎁'}</span>
              )}
            </div>

            {/* If both iconUrl and mediaUrl are set, also show the animated media preview */}
            {normalizedIconPreview && normalizedMediaPreview && (
              <div
                className="w-10 h-10 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/40 flex items-center justify-center overflow-hidden shrink-0"
                title={isVideoGiftUrl(normalizedMediaPreview) ? 'Video animasiya' : 'Hərəkətli animasiya'}
              >
                <GiftMedia
                  src={normalizedMediaPreview}
                  alt={label || 'Animasiya'}
                  fallbackEmoji={emoji || '🎁'}
                  onStatusChange={(st) => {
                    if (st === 'failed') handlePreviewError('media', normalizedMediaPreview);
                    else if (st === 'loaded') setFailedMediaPreviewSrc(null);
                  }}
                  className="w-full h-full object-contain"
                />
              </div>
            )}

            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <span className="truncate max-w-[140px]">
                  {label || 'Hədiyyə önizləməsi'}
                </span>
                {powerUp !== 'none' && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black ${previewPowerMeta.badgeClass}`}
                  >
                    {previewPowerMeta.emoji} {previewPowerMeta.short}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 text-[10px] text-amber-300 font-bold tabular-nums">
                <img
                  src={VA_COIN_LOGO_URL}
                  alt=""
                  className="w-3 h-3 rounded-full object-cover"
                />
                <span>{formatVaAmount(Number(vaCost) || 0)} VA</span>
                <span className="text-zinc-500">·</span>
                <span className="text-rose-300">
                  +{formatVaAmount(Number(tapPoints) || 0)} xal
                </span>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || isUploadingAny}
            className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-amber-500 hover:from-fuchsia-500 hover:to-amber-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow disabled:opacity-50 cursor-pointer"
          >
            {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>
              {saving
                ? 'Saxlanılır...'
                : editingId
                  ? 'Dəyişikliyi yadda saxla'
                  : 'Hədiyyəni əlavə et'}
            </span>
          </button>
        </div>
      </form>

      {/* Catalog Grid */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs font-bold text-zinc-600 dark:text-zinc-300">
          <span>Bazadakı hədiyyələr ({sortedGifts.length})</span>
          {sortedGifts.length === 0 && (
            <span className="text-[11px] font-normal text-zinc-400">
              Hazırda standart 17 hədiyyə göstərilir
            </span>
          )}
        </div>

        {sortedGifts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 p-8 text-center text-xs text-zinc-500 space-y-2">
            <div>Hədiyyə bazası hələ boşdur.</div>
            <div>
              Yuxarıdakı{' '}
              <strong className="text-amber-500">
                &ldquo;Standart hədiyyələri bazaya yüklə&rdquo;
              </strong>{' '}
              düyməsini sıxın ki, bütün 17 emoji və 5 PK gücləndirici redaktə üçün açılsın.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {sortedGifts.map((gift) => {
              const busy = busyGiftId === gift.id;
              const pMeta = POWER_UP_META[gift.powerUp];
              const thumbSrc = gift.iconUrl || gift.mediaUrl;
              return (
                <div
                  key={gift.id}
                  className={`rounded-2xl border p-3 flex items-center justify-between gap-2.5 transition-opacity ${
                    gift.active
                      ? 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                      : 'border-zinc-200/60 dark:border-zinc-800/60 bg-zinc-100/70 dark:bg-zinc-950/60 opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-zinc-950 flex items-center justify-center overflow-hidden shrink-0 border border-zinc-800">
                      <GiftPreviewThumb
                        src={thumbSrc}
                        fallbackSrc={gift.iconUrl ? gift.mediaUrl : undefined}
                        alt={gift.label}
                        fallbackEmoji={gift.emoji}
                        onStatusChange={(st) => {
                          setBrokenGiftIds((prev) => {
                            const isFailed = st === 'failed';
                            if (Boolean(prev[gift.id]) === isFailed) return prev;
                            return { ...prev, [gift.id]: isFailed };
                          });
                        }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-extrabold truncate text-zinc-950 dark:text-zinc-50">
                          {gift.label}
                        </span>
                        {gift.powerUp !== 'none' && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${pMeta.badgeClass}`}
                          >
                            {pMeta.emoji} {pMeta.short}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold tabular-nums mt-0.5">
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                          <img
                            src={VA_COIN_LOGO_URL}
                            alt=""
                            className="w-3.5 h-3.5 rounded-full object-cover"
                          />
                          {formatVaAmount(gift.vaCost)} VA
                        </span>
                        <span className="text-zinc-400">·</span>
                        <span className="text-rose-500 dark:text-rose-400">
                          +{formatVaAmount(gift.tapPoints)}
                        </span>
                      </div>
                      {brokenGiftIds[gift.id] && (thumbSrc || gift.mediaUrl) && (
                        <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                          Şəkil tapılmadı — qələmə basıb yenidən yükləyin
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => startEdit(gift)}
                      aria-label="Redaktə et"
                      className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleActive(gift)}
                      aria-label={gift.active ? 'Gizlət' : 'Aktiv et'}
                      className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-sky-500 text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer"
                    >
                      {gift.active ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(gift)}
                      aria-label="Sil"
                      className="w-8 h-8 rounded-lg border border-rose-500/30 hover:bg-rose-500/15 text-rose-500 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
