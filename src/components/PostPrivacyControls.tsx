import React, { useState } from 'react';
import {
  Check,
  Download,
  Globe,
  Loader2,
  Lock,
  MessageCircle,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  getPostVisibilityMeta,
  POST_VISIBILITY_OPTIONS,
  type PostPrivacySettingsUpdate,
} from '../lib/postPrivacy';
import type { Post, PostVisibility } from '../types';

export function PostVisibilityIcon({
  visibility,
  className = 'w-4 h-4',
}: {
  visibility?: PostVisibility;
  className?: string;
}) {
  switch (visibility) {
    case 'followers':
      return <Users className={className} />;
    case 'following':
      return <UserCheck className={className} />;
    case 'friends':
      return <UserPlus className={className} />;
    case 'private':
      return <Lock className={className} />;
    default:
      return <Globe className={className} />;
  }
}

export function PostVisibilityBadge({
  visibility,
  dark = false,
  compact = false,
}: {
  visibility?: PostVisibility;
  dark?: boolean;
  compact?: boolean;
}) {
  if (!visibility || visibility === 'public') return null;
  const meta = getPostVisibilityMeta(visibility);
  return (
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1 rounded-md font-semibold whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${
        dark
          ? 'bg-black/65 text-white/95 border border-white/15 backdrop-blur-sm'
          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700'
      }`}
    >
      <PostVisibilityIcon visibility={visibility} className="w-3 h-3 shrink-0" />
      <span>{meta.shortLabel}</span>
    </span>
  );
}

interface PostPrivacyControlsProps {
  visibility: PostVisibility;
  allowComments: boolean;
  allowDownload: boolean;
  isVideo?: boolean;
  dark?: boolean;
  onChangeVisibility: (next: PostVisibility) => void;
  onChangeAllowComments: (next: boolean) => void;
  onChangeAllowDownload: (next: boolean) => void;
}

export function PostPrivacyControls({
  visibility,
  allowComments,
  allowDownload,
  isVideo = true,
  dark = false,
  onChangeVisibility,
  onChangeAllowComments,
  onChangeAllowDownload,
}: PostPrivacyControlsProps) {
  const rowText = dark
    ? 'text-white'
    : 'text-zinc-900 dark:text-zinc-100';
  const subText = dark
    ? 'text-zinc-400'
    : 'text-zinc-500 dark:text-zinc-400';
  const cardBorder = dark
    ? 'border-white/10 bg-zinc-800/50'
    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50';

  return (
    <div className="space-y-4">
      {/* Who can watch */}
      <div className="space-y-2">
        <div className={`text-xs font-bold uppercase tracking-wide ${subText}`}>
          {isVideo ? 'Bu videonu kimlər görə bilər?' : 'Bu paylaşımı kimlər görə bilər?'}
        </div>
        <div className="space-y-1.5">
          {POST_VISIBILITY_OPTIONS.map((opt) => {
            const active = visibility === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeVisibility(opt.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  active
                    ? dark
                      ? 'border-rose-500 bg-rose-500/15 text-white'
                      : 'border-rose-500 bg-rose-50 dark:bg-rose-950/35 text-zinc-950 dark:text-white'
                    : `${cardBorder} hover:border-zinc-400/60 ${rowText}`
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-rose-500 text-white'
                        : dark
                          ? 'bg-zinc-800 text-zinc-300'
                          : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <PostVisibilityIcon visibility={opt.value} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{opt.label}</div>
                    <div className={`text-[11px] truncate ${subText}`}>
                      {opt.description}
                    </div>
                  </div>
                </div>
                {active && <Check className="w-4 h-4 text-rose-500 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interaction Toggles */}
      <div className="space-y-2">
        <div className={`text-xs font-bold uppercase tracking-wide ${subText}`}>
          Qarşılıqlı əlaqə icazələri
        </div>
        <div className={`rounded-xl border divide-y ${dark ? 'border-white/10 divide-white/10 bg-zinc-800/40' : 'border-zinc-200 dark:border-zinc-800 divide-zinc-200 dark:divide-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50'}`}>
          {/* Allow Comments */}
          <div className="px-3.5 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <MessageCircle className={`w-4.5 h-4.5 shrink-0 ${subText}`} />
              <div className="min-w-0">
                <div className={`text-xs font-bold ${rowText}`}>
                  Şərhlərə icazə ver
                </div>
                <div className={`text-[11px] ${subText}`}>
                  {allowComments
                    ? 'İstifadəçilər şərh yaza bilər'
                    : 'Şərh yazmaq bağlıdır'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowComments}
              aria-label="Şərhlərə icazə ver"
              onClick={() => onChangeAllowComments(!allowComments)}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                allowComments
                  ? 'bg-[#0095F6]'
                  : dark
                    ? 'bg-zinc-700'
                    : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  allowComments ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Allow Downloads */}
          <div className="px-3.5 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Download className={`w-4.5 h-4.5 shrink-0 ${subText}`} />
              <div className="min-w-0">
                <div className={`text-xs font-bold ${rowText}`}>
                  {isVideo ? 'Video yüklənməsinə icazə ver' : 'Yükləməyə icazə ver'}
                </div>
                <div className={`text-[11px] ${subText}`}>
                  {allowDownload
                    ? 'Digər istifadəçilər videonu yükləyə bilər'
                    : 'Digər istifadəçilər videonu yükləyə bilməz'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowDownload}
              aria-label="Video yüklənməsinə icazə ver"
              onClick={() => onChangeAllowDownload(!allowDownload)}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                allowDownload
                  ? 'bg-[#0095F6]'
                  : dark
                    ? 'bg-zinc-700'
                    : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  allowDownload ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PostPrivacySheetProps {
  post: Post;
  dark?: boolean;
  onSave: (postId: string, settings: PostPrivacySettingsUpdate) => Promise<void>;
  onClose: () => void;
}

export function PostPrivacySheet({
  post,
  dark = false,
  onSave,
  onClose,
}: PostPrivacySheetProps) {
  const [visibility, setVisibility] = useState<PostVisibility>(
    post.visibility || 'public'
  );
  const [allowComments, setAllowComments] = useState<boolean>(
    post.allowComments !== false
  );
  const [allowDownload, setAllowDownload] = useState<boolean>(
    post.allowDownload !== false
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await onSave(post.id, {
        visibility,
        allowComments,
        allowDownload,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Məxfilik parametrləri yadda saxlanılmadı.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-no-reel-swipe="true"
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md max-h-[88dvh] rounded-t-3xl sm:rounded-2xl border overflow-hidden shadow-2xl flex flex-col ${
          dark
            ? 'bg-zinc-900 border-white/10 text-white'
            : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-50'
        }`}
      >
        <div
          className={`px-4 py-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${
            dark ? 'border-white/10' : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <h3 className="text-sm font-bold">Məxfilik parametrləri</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
              dark
                ? 'text-zinc-300 hover:bg-white/10'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <PostPrivacyControls
            visibility={visibility}
            allowComments={allowComments}
            allowDownload={allowDownload}
            isVideo={post.mediaType === 'video'}
            dark={dark}
            onChangeVisibility={setVisibility}
            onChangeAllowComments={setAllowComments}
            onChangeAllowDownload={setAllowDownload}
          />
          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-medium text-rose-500">
              {error}
            </div>
          )}
        </div>

        <div
          className={`px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t flex items-center gap-2 shrink-0 ${
            dark ? 'border-white/10 bg-zinc-950/60' : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`flex-1 min-h-[44px] px-4 rounded-xl border text-xs font-semibold cursor-pointer ${
              dark
                ? 'border-white/15 text-zinc-200 hover:bg-white/10'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Ləğv et
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? 'Saxlanılır...' : 'Yadda saxla'}
          </button>
        </div>
      </div>
    </div>
  );
}
