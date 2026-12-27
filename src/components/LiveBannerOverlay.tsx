import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Edit3,
  ExternalLink,
  ImagePlus,
  Loader2,
  Megaphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { uploadMediaFile } from '../lib/forsajService';
import { sanitizeSafeBannerUrl } from '../lib/liveService';
import type { LiveBanner, LiveBannerTheme } from '../types';

interface ThemeStyle {
  id: LiveBannerTheme;
  label: string;
  container: string;
  badge: string;
  barBg: string;
  barFill: string;
  cta: string;
  swatch: string;
}

const BANNER_THEMES: ThemeStyle[] = [
  {
    id: 'gold',
    label: 'Qızılı',
    container:
      'from-amber-950/90 via-zinc-950/85 to-yellow-950/85 border-amber-400/55 shadow-[0_6px_22px_rgba(245,158,11,0.28)]',
    badge: 'bg-amber-400 text-zinc-950',
    barBg: 'bg-amber-950/80',
    barFill: 'bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-400',
    cta: 'bg-amber-400 hover:bg-amber-300 text-zinc-950',
    swatch: 'from-amber-400 to-yellow-500',
  },
  {
    id: 'rose',
    label: 'Çəhrayı',
    container:
      'from-rose-950/90 via-pink-950/85 to-zinc-950/85 border-rose-400/55 shadow-[0_6px_22px_rgba(244,63,94,0.3)]',
    badge: 'bg-rose-500 text-white',
    barBg: 'bg-rose-950/80',
    barFill: 'bg-gradient-to-r from-rose-400 via-pink-500 to-fuchsia-400',
    cta: 'bg-rose-500 hover:bg-rose-400 text-white',
    swatch: 'from-rose-500 to-pink-500',
  },
  {
    id: 'violet',
    label: 'Bənövşəyi',
    container:
      'from-violet-950/90 via-fuchsia-950/85 to-zinc-950/85 border-violet-400/55 shadow-[0_6px_22px_rgba(139,92,246,0.3)]',
    badge: 'bg-violet-400 text-zinc-950',
    barBg: 'bg-violet-950/80',
    barFill: 'bg-gradient-to-r from-violet-400 via-fuchsia-400 to-pink-400',
    cta: 'bg-violet-400 hover:bg-violet-300 text-zinc-950',
    swatch: 'from-violet-500 to-fuchsia-500',
  },
  {
    id: 'cyan',
    label: 'Mavi',
    container:
      'from-cyan-950/90 via-sky-950/85 to-zinc-950/85 border-cyan-400/55 shadow-[0_6px_22px_rgba(34,211,238,0.28)]',
    badge: 'bg-cyan-400 text-zinc-950',
    barBg: 'bg-cyan-950/80',
    barFill: 'bg-gradient-to-r from-cyan-300 via-sky-400 to-blue-400',
    cta: 'bg-cyan-400 hover:bg-cyan-300 text-zinc-950',
    swatch: 'from-cyan-400 to-sky-500',
  },
  {
    id: 'emerald',
    label: 'Yaşıl',
    container:
      'from-emerald-950/90 via-teal-950/85 to-zinc-950/85 border-emerald-400/55 shadow-[0_6px_22px_rgba(52,211,153,0.28)]',
    badge: 'bg-emerald-400 text-zinc-950',
    barBg: 'bg-emerald-950/80',
    barFill: 'bg-gradient-to-r from-emerald-300 via-teal-400 to-lime-400',
    cta: 'bg-emerald-400 hover:bg-emerald-300 text-zinc-950',
    swatch: 'from-emerald-400 to-teal-500',
  },
  {
    id: 'dark',
    label: 'Qara',
    container:
      'from-zinc-900/95 via-black/90 to-zinc-900/95 border-white/25 shadow-[0_6px_22px_rgba(0,0,0,0.45)]',
    badge: 'bg-white text-zinc-950',
    barBg: 'bg-white/15',
    barFill: 'bg-gradient-to-r from-white via-zinc-200 to-amber-300',
    cta: 'bg-white hover:bg-zinc-200 text-zinc-950',
    swatch: 'from-zinc-700 to-zinc-950',
  },
];

function getThemeStyle(theme?: LiveBannerTheme): ThemeStyle {
  return BANNER_THEMES.find((t) => t.id === theme) || BANNER_THEMES[0];
}

const BANNER_TEMPLATES: Array<{
  id: string;
  label: string;
  values: Partial<LiveBanner>;
}> = [
  {
    id: 'announcement',
    label: 'Elan',
    values: {
      badge: 'ELAN',
      title: 'Canlı yayımımıza xoş gəldiniz!',
      subtitle: 'Bəyənib paylaşmağı unutmayın ✨',
      theme: 'rose',
      goalLabel: '',
      goalTarget: 0,
      goalCurrent: 0,
    },
  },
  {
    id: 'goal',
    label: 'Canlı Hədəf',
    values: {
      badge: 'HƏDƏF',
      title: 'Gecənin canlı hədəfi',
      subtitle: 'Birlikdə tamamlayaq!',
      theme: 'gold',
      goalLabel: '💎 Almas',
      goalTarget: 500,
      goalCurrent: 0,
    },
  },
  {
    id: 'promo',
    label: 'Reklam / Əlaqə',
    values: {
      badge: 'TƏKLİF',
      title: 'Sifariş və əməkdaşlıq üçün yazın',
      subtitle: 'Detallar üçün düyməyə toxunun',
      theme: 'emerald',
      linkText: 'Əlaqə',
      goalLabel: '',
      goalTarget: 0,
      goalCurrent: 0,
    },
  },
  {
    id: 'pk',
    label: 'Yarış',
    values: {
      badge: 'PK',
      title: 'Canlı yarışa dəstək olun!',
      subtitle: 'Qələbə üçün ekranı tıklayın və hədiyyə göndərin',
      theme: 'violet',
      goalLabel: '🔥 Xal',
      goalTarget: 1000,
      goalCurrent: 0,
    },
  },
];

interface LiveBannerCardProps {
  banner: LiveBanner;
  isHost: boolean;
  compact?: boolean;
  onEdit?: () => void;
}

export const LiveBannerCard: React.FC<LiveBannerCardProps> = ({
  banner,
  isHost,
  compact = false,
  onEdit,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const theme = getThemeStyle(banner.theme);
  const safeHref = useMemo(
    () => sanitizeSafeBannerUrl(banner.linkUrl || ''),
    [banner.linkUrl]
  );

  if (!banner.enabled || (!banner.title && !banner.imageUrl)) {
    return null;
  }

  const hasGoal = banner.goalTarget > 0;
  const pct = hasGoal
    ? Math.max(0, Math.min(100, Math.round((banner.goalCurrent / banner.goalTarget) * 100)))
    : 0;

  if (collapsed) {
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className={`inline-flex items-center gap-1.5 rounded-full border bg-gradient-to-r px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md cursor-pointer ${theme.container}`}
        >
          <Megaphone className="w-3 h-3 text-amber-300 shrink-0" />
          <span className="truncate max-w-[140px]">{banner.title || banner.badge || 'Banner'}</span>
          <ChevronDown className="w-3 h-3 opacity-80 shrink-0" />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-auto relative rounded-2xl border bg-gradient-to-r backdrop-blur-md text-white overflow-hidden transition-all ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      } ${theme.container}`}
    >
      <div className="flex items-center gap-2.5">
        {banner.imageUrl ? (
          <img
            src={banner.imageUrl}
            alt={banner.title || 'Banner'}
            className={`${
              compact ? 'w-9 h-9' : 'w-11 h-11'
            } rounded-xl object-cover border border-white/20 shrink-0 bg-black/40`}
          />
        ) : (
          <div
            className={`${
              compact ? 'w-8 h-8' : 'w-9 h-9'
            } rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0`}
          >
            <Megaphone className="w-4 h-4 text-amber-300" />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            {banner.badge && (
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider shrink-0 leading-none ${theme.badge}`}
              >
                {banner.badge}
              </span>
            )}
            <span className="text-xs font-extrabold text-white truncate">
              {banner.title}
            </span>
          </div>

          {banner.subtitle && (
            <p className="text-[10px] text-white/80 leading-snug line-clamp-1">
              {banner.subtitle}
            </p>
          )}

          {hasGoal && (
            <div className="pt-1 space-y-0.5">
              <div className="flex items-center justify-between text-[9px] font-bold text-white/85 tabular-nums">
                <span className="truncate">{banner.goalLabel || 'Hədəf'}</span>
                <span>
                  {banner.goalCurrent.toLocaleString('az-AZ')} /{' '}
                  {banner.goalTarget.toLocaleString('az-AZ')} ({pct}%)
                </span>
              </div>
              <div className={`h-1.5 w-full rounded-full overflow-hidden ${theme.barBg}`}>
                <div
                  style={{ width: `${pct}%` }}
                  className={`h-full rounded-full transition-all duration-500 ${theme.barFill}`}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {safeHref && banner.linkText && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black inline-flex items-center gap-1 shadow whitespace-nowrap transition-colors ${theme.cta}`}
            >
              <span>{banner.linkText}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          )}
          {isHost && onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label="Banneri düzəlt"
              title="Banneri düzəlt"
              className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Banneri kiçilt"
            title="Kiçilt"
            className="w-6 h-6 rounded-full bg-black/35 hover:bg-black/55 flex items-center justify-center text-white/80 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};

interface LiveBannerEditorModalProps {
  initialBanner: LiveBanner | null | undefined;
  onSave: (banner: LiveBanner | null) => Promise<void>;
  onClose: () => void;
}

export const LiveBannerEditorModal: React.FC<LiveBannerEditorModalProps> = ({
  initialBanner,
  onSave,
  onClose,
}) => {
  const [enabled, setEnabled] = useState(initialBanner?.enabled ?? true);
  const [badge, setBadge] = useState(initialBanner?.badge ?? 'ELAN');
  const [title, setTitle] = useState(initialBanner?.title ?? '');
  const [subtitle, setSubtitle] = useState(initialBanner?.subtitle ?? '');
  const [imageUrl, setImageUrl] = useState(initialBanner?.imageUrl ?? '');
  const [theme, setTheme] = useState<LiveBannerTheme>(initialBanner?.theme ?? 'gold');
  const [linkText, setLinkText] = useState(initialBanner?.linkText ?? '');
  const [linkUrl, setLinkUrl] = useState(initialBanner?.linkUrl ?? '');
  const [goalLabel, setGoalLabel] = useState(initialBanner?.goalLabel ?? '');
  const [goalTarget, setGoalTarget] = useState(
    initialBanner?.goalTarget ? String(initialBanner.goalTarget) : ''
  );
  const [goalCurrent, setGoalCurrent] = useState(
    initialBanner?.goalCurrent ? String(initialBanner.goalCurrent) : '0'
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewBanner: LiveBanner = {
    enabled: true,
    badge: badge.trim(),
    title: title.trim() || 'Banner başlığı burada görünəcək',
    subtitle: subtitle.trim(),
    imageUrl: imageUrl.trim(),
    theme,
    linkText: linkText.trim(),
    linkUrl: sanitizeSafeBannerUrl(linkUrl),
    goalLabel: goalLabel.trim(),
    goalTarget: Math.max(0, Math.floor(Number(goalTarget) || 0)),
    goalCurrent: Math.max(0, Math.floor(Number(goalCurrent) || 0)),
  };

  const applyTemplate = (values: Partial<LiveBanner>) => {
    if (values.badge !== undefined) setBadge(values.badge);
    if (values.title !== undefined) setTitle(values.title);
    if (values.subtitle !== undefined) setSubtitle(values.subtitle);
    if (values.theme !== undefined) setTheme(values.theme);
    if (values.linkText !== undefined) setLinkText(values.linkText);
    if (values.goalLabel !== undefined) setGoalLabel(values.goalLabel);
    if (values.goalTarget !== undefined) {
      setGoalTarget(values.goalTarget > 0 ? String(values.goalTarget) : '');
    }
    if (values.goalCurrent !== undefined) setGoalCurrent(String(values.goalCurrent));
    setEnabled(true);
    setError('');
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Yalnız şəkil və ya GIF faylı yükləyə bilərsiniz.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const uploaded = await uploadMediaFile(file);
      setImageUrl(uploaded.url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Şəkil yüklənərkən xəta baş verdi.'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !imageUrl.trim()) {
      setError('Ən azı başlıq və ya banner şəkli əlavə edin.');
      return;
    }
    const cleanUrl = linkUrl.trim();
    if (cleanUrl && !sanitizeSafeBannerUrl(cleanUrl)) {
      setError('Link https:// və ya http:// ilə başlamalıdır.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({
        enabled,
        badge: badge.trim().slice(0, 24),
        title: title.trim().slice(0, 60),
        subtitle: subtitle.trim().slice(0, 100),
        imageUrl: imageUrl.trim().slice(0, 1000),
        theme,
        linkText: linkText.trim().slice(0, 24),
        linkUrl: sanitizeSafeBannerUrl(cleanUrl),
        goalLabel: goalLabel.trim().slice(0, 30),
        goalTarget: Math.max(
          0,
          Math.min(10_000_000, Math.floor(Number(goalTarget) || 0))
        ),
        goalCurrent: Math.max(
          0,
          Math.min(10_000_000, Math.floor(Number(goalCurrent) || 0))
        ),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Banner yadda saxlanılmadı.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave(null);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Banner silinərkən xəta baş verdi.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="absolute inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[88dvh] rounded-t-3xl sm:rounded-3xl bg-zinc-950 border border-amber-500/35 text-white overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-400 to-rose-500 flex items-center justify-center">
              <Megaphone className="w-4 h-4 text-zinc-950" />
            </div>
            <div>
              <h3 className="text-sm font-black">Canlı Banner</h3>
              <p className="text-[10px] text-zinc-400">
                TikTok üslubunda elan, hədəf və ya şəkil banneri
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5"
        >
          {/* Live Preview */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Ön baxış
            </div>
            <LiveBannerCard banner={previewBanner} isHost={false} />
          </div>

          {/* Quick Templates */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Hazır şablonlar
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BANNER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.values)}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-200 cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Theme Picker */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Rəng teması
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {BANNER_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                    theme === t.id
                      ? 'border-amber-400 bg-white/10 text-white'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-full bg-gradient-to-tr ${t.swatch} shrink-0`}
                  />
                  <span className="truncate">{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Badge & Title */}
          <div className="grid grid-cols-[110px_1fr] gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Etiket
              </label>
              <input
                type="text"
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                maxLength={24}
                placeholder="ELAN"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Başlıq *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={60}
                placeholder="Məs: Xoş gəldiniz!"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Subtitle */}
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
              Alt yazı
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              maxLength={100}
              placeholder="Qısa məlumat və ya çağırış..."
              className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Image / GIF upload */}
          <div className="space-y-1.5">
            <label className="block text-[10px] font-bold uppercase text-zinc-400">
              Banner şəkli / GIF (istəyə görə)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                maxLength={1000}
                placeholder="https://... və ya yükləyin"
                className="flex-1 min-w-0 rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleUploadImage(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : imageUrl ? (
                  <Upload className="w-3.5 h-3.5" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5" />
                )}
                <span>Yüklə</span>
              </button>
            </div>
          </div>

          {/* Optional Goal Bar */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Hədəf adı
              </label>
              <input
                type="text"
                value={goalLabel}
                onChange={(e) => setGoalLabel(e.target.value)}
                maxLength={30}
                placeholder="💎 Almas"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Cari
              </label>
              <input
                type="number"
                min={0}
                max={10000000}
                value={goalCurrent}
                onChange={(e) => setGoalCurrent(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Hədəf
              </label>
              <input
                type="number"
                min={0}
                max={10000000}
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder="500"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400 tabular-nums"
              />
            </div>
          </div>

          {/* Optional CTA Button */}
          <div className="grid grid-cols-[110px_1fr] gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Düymə
              </label>
              <input
                type="text"
                value={linkText}
                onChange={(e) => setLinkText(e.target.value)}
                maxLength={24}
                placeholder="Əlaqə"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Link (istəyə görə)
              </label>
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                maxLength={300}
                placeholder="https://..."
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Enable Toggle */}
          <label className="flex items-center justify-between rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2.5 cursor-pointer">
            <span className="text-xs font-bold text-zinc-200">
              Banneri canlıda göstər
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-amber-400"
            />
          </label>

          {error && (
            <div className="rounded-xl bg-rose-600/20 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 font-semibold">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1 pb-2">
            {initialBanner && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="min-h-[42px] px-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sil</span>
              </button>
            )}
            <button
              type="submit"
              disabled={saving || uploading}
              className="flex-1 min-h-[42px] rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-zinc-950 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Yadda saxla</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
