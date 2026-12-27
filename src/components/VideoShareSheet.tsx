import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Share2,
  UserPlus,
  X,
} from 'lucide-react';
import { canDownloadPost } from '../lib/postPrivacy';
import { downloadWatermarkedVideo } from '../lib/videoWatermark';
import type { Post, UserProfile } from '../types';
import { UserAvatar } from './MediaRenderer';

interface VideoShareSheetProps {
  post: Post;
  canInteract: boolean;
  creators: UserProfile[];
  currentUserId?: string;
  modalMode?: 'overlay' | 'fixed';
  onClose: () => void;
  onSendToFriend?: (target: UserProfile, post: Post) => Promise<void>;
  onAddToStory?: (post: Post) => Promise<void>;
  onOpenPrivacy?: () => void;
  onRequireAuth: () => void;
  onToast: (message: string) => void;
}

export function buildVipAuraShareInfo(post: Post) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl = `${origin}/?app=VipAura&post=${encodeURIComponent(post.id)}`;
  const shareTitle = `VipAura — @${post.authorUsername}`;
  const captionSnippet = post.caption ? post.caption.trim().slice(0, 90) : '';
  const shareText = captionSnippet
    ? `VipAura · ${captionSnippet}`
    : `VipAura · @${post.authorUsername} paylaşımı`;
  const combinedCopyText = `${shareTitle}\n${shareUrl}`;
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedFullText = encodeURIComponent(`${shareTitle}\n${shareText}\n${shareUrl}`);
  const encodedCaptionOnly = encodeURIComponent(`${shareTitle} — ${shareText}`);

  return {
    shareUrl,
    shareTitle,
    shareText,
    combinedCopyText,
    whatsappHref: `https://wa.me/?text=${encodedFullText}`,
    smsHref: `sms:?body=${encodedFullText}`,
    facebookHref: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedCaptionOnly}`,
    xHref: `https://twitter.com/intent/tweet?text=${encodedCaptionOnly}&url=${encodedUrl}`,
    threadsHref: `https://www.threads.net/intent/post?text=${encodedFullText}`,
    tiktokHref: 'https://www.tiktok.com/upload',
    instagramHref: 'https://www.instagram.com/',
    snapchatHref: `https://www.snapchat.com/scan?attachmentUrl=${encodedUrl}`,
    messengerHref: `https://www.facebook.com/dialog/send?link=${encodedUrl}&app_id=291494419107518&redirect_uri=${encodeURIComponent(origin)}`,
  };
}

export function VideoShareSheet({
  post,
  canInteract,
  creators,
  currentUserId,
  modalMode = 'overlay',
  onClose,
  onSendToFriend,
  onAddToStory,
  onOpenPrivacy,
  onRequireAuth,
  onToast,
}: VideoShareSheetProps) {
  const [search, setSearch] = useState('');
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [sentUids, setSentUids] = useState<Set<string>>(new Set());
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [sendingBatch, setSendingBatch] = useState(false);
  const [addingStory, setAddingStory] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareInfo = useMemo(() => buildVipAuraShareInfo(post), [post]);
  const isOwner = Boolean(currentUserId && currentUserId === post.authorId);
  const downloadAllowed = canDownloadPost(post, currentUserId);

  const filteredCreators = useMemo(() => {
    const q = search.trim().toLowerCase();
    return creators
      .filter((u) => !u.uid.startsWith('demo_') && u.uid !== currentUserId)
      .filter((u) => {
        if (!q) return true;
        return (
          u.username.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q)
        );
      })
      .slice(0, 18);
  }, [creators, currentUserId, search]);

  const copyTextSafely = async (text: string): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // fallback below
      }
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyLink = async (customToast?: string) => {
    const ok = await copyTextSafely(shareInfo.combinedCopyText);
    if (ok) {
      setCopied(true);
      onToast(customToast || 'VipAura linki kopyalandı');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      onToast('Link kopyalanmadı');
    }
  };

  const handleNativeShare = async (fallbackLabel?: string) => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareInfo.shareTitle,
          text: shareInfo.shareText,
          url: shareInfo.shareUrl,
        });
        return true;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return true;
        }
      }
    }
    if (fallbackLabel) {
      await handleCopyLink(`${fallbackLabel} üçün VipAura linki kopyalandı`);
    }
    return false;
  };

  const handleAddStory = async () => {
    if (!canInteract) {
      onRequireAuth();
      return;
    }
    if (!onAddToStory || addingStory) return;
    setAddingStory(true);
    try {
      await onAddToStory(post);
      onToast('Hekayənə əlavə edildi');
      onClose();
    } catch {
      onToast('Hekayəyə əlavə edilərkən xəta baş verdi');
    } finally {
      setAddingStory(false);
    }
  };

  const handleDownloadVideo = async () => {
    if (!downloadAllowed) {
      onToast(
        post.mediaType === 'video'
          ? 'Müəllif bu videonun yüklənməsini bağlayıb.'
          : 'Müəllif bu paylaşımın yüklənməsini bağlayıb.'
      );
      return;
    }
    if (downloading) return;
    setDownloading(true);
    const safeUser = (post.authorUsername || 'vipaura').replace(/[^a-zA-Z0-9._-]/g, '_');

    if (post.mediaType !== 'video') {
      const imgFileName = `VipAura-${safeUser}.jpg`;
      try {
        const res = await fetch(post.mediaUrl);
        if (!res.ok) throw new Error('fetch failed');
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = imgFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
        onToast('Şəkil endirildi');
      } catch {
        const a = document.createElement('a');
        a.href = post.mediaUrl;
        a.download = imgFileName;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        onToast('Şəkil yükləmə səhifəsi açıldı');
      } finally {
        setDownloading(false);
      }
      return;
    }

    const fileName = `VipAura-${safeUser}.mp4`;

    try {
      onToast('Video loqo və @istifadəçi adı ilə hazırlanır...');
      const result = await downloadWatermarkedVideo({
        mediaUrl: post.mediaUrl,
        username: post.authorUsername || 'vipaura',
        prefix: 'VipAura',
      });
      onToast(
        result.watermarked
          ? 'Video VipAura loqosu və @istifadəçi adı ilə yükləndi'
          : 'Video yüklənməyə başladı'
      );
    } catch {
      const a = document.createElement('a');
      a.href = post.mediaUrl;
      a.download = fileName;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onToast('Video yükləmə səhifəsi açıldı');
    } finally {
      setDownloading(false);
    }
  };

  const handleTapUser = async (user: UserProfile) => {
    if (!canInteract) {
      onRequireAuth();
      return;
    }
    if (!onSendToFriend) return;

    if (multiSelectMode) {
      setSelectedUids((prev) => {
        const next = new Set(prev);
        if (next.has(user.uid)) next.delete(user.uid);
        else next.add(user.uid);
        return next;
      });
      return;
    }

    if (sendingUid) return;
    setSendingUid(user.uid);
    try {
      await onSendToFriend(user, post);
      setSentUids((prev) => new Set(prev).add(user.uid));
      onToast(`${user.username} istifadəçisinə göndərildi`);
    } catch {
      onToast('Göndərilərkən xəta baş verdi');
    } finally {
      setSendingUid(null);
    }
  };

  const handleSendSelectedBatch = async () => {
    if (!onSendToFriend || selectedUids.size === 0 || sendingBatch) return;
    setSendingBatch(true);
    try {
      const targets = filteredCreators.filter((u) => selectedUids.has(u.uid));
      for (const user of targets) {
        await onSendToFriend(user, post);
        setSentUids((prev) => new Set(prev).add(user.uid));
      }
      onToast(`${targets.length} dostuna göndərildi`);
      setSelectedUids(new Set());
      setMultiSelectMode(false);
    } catch {
      onToast('Bəzi istifadəçilərə göndərilmədi');
    } finally {
      setSendingBatch(false);
    }
  };

  const circleBtnClass =
    'flex flex-col items-center gap-1.5 w-[68px] shrink-0 cursor-pointer group focus:outline-none';

  return (
    <div
      onClick={onClose}
      className={
        modalMode === 'fixed'
          ? 'fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-end justify-center'
          : 'absolute inset-0 z-40 bg-black/60 backdrop-blur-[2px] flex items-end'
      }
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          modalMode === 'fixed'
            ? 'w-full max-w-[540px] max-h-[85dvh] bg-zinc-900 border-t sm:border border-white/10 rounded-t-3xl flex flex-col overflow-hidden text-white shadow-2xl'
            : 'w-full max-h-[82%] bg-zinc-900 border-t border-white/10 rounded-t-3xl flex flex-col overflow-hidden text-white shadow-2xl'
        }
      >
        {/* Drag Handle */}
        <div className="w-10 h-1 rounded-full bg-zinc-600 mx-auto mt-2.5 mb-2 shrink-0" />

        {/* Search + Group Select Bar */}
        <div className="px-4 pb-3 flex items-center gap-2.5 shrink-0">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Axtar"
              className="w-full pl-9 pr-8 py-2 rounded-2xl bg-zinc-800 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/25"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Axtarışı təmizlə"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {onSendToFriend && (
            <button
              type="button"
              onClick={() => {
                setMultiSelectMode((v) => !v);
                setSelectedUids(new Set());
              }}
              aria-label="Çoxlu seçim"
              title="Bir neçə dosta göndər"
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                multiSelectMode
                  ? 'bg-rose-600 text-white'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
              }`}
            >
              <UserPlus className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Friends Grid */}
        <div className="flex-1 overflow-y-auto px-4 pb-3">
          {onSendToFriend && filteredCreators.length > 0 ? (
            <div className="grid grid-cols-3 gap-x-3 gap-y-4">
              {filteredCreators.map((user) => {
                const sent = sentUids.has(user.uid);
                const selected = selectedUids.has(user.uid);
                const busy = sendingUid === user.uid;
                return (
                  <button
                    key={user.uid}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleTapUser(user)}
                    className="flex flex-col items-center gap-1.5 text-center cursor-pointer group"
                  >
                    <div
                      className={`relative rounded-full p-0.5 transition-transform group-active:scale-95 ${
                        selected
                          ? 'ring-2 ring-rose-500'
                          : sent
                            ? 'ring-2 ring-emerald-500'
                            : ''
                      }`}
                    >
                      <UserAvatar
                        src={user.avatarUrl}
                        name={user.displayName}
                        size="lg"
                      />
                      {(selected || sent || busy) && (
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full border-2 border-zinc-900 flex items-center justify-center text-white ${
                            selected
                              ? 'bg-rose-600'
                              : sent
                                ? 'bg-emerald-500'
                                : 'bg-zinc-700'
                          }`}
                        >
                          {busy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3" />
                          )}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-zinc-200 truncate w-full px-1">
                      {sent ? 'Göndərildi' : user.username}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-zinc-400">
              {search
                ? 'Axtarışa uyğun istifadəçi tapılmadı.'
                : 'Birbaşa göndərmək üçün istifadəçilər burada görünəcək.'}
            </div>
          )}

          {multiSelectMode && selectedUids.size > 0 && (
            <div className="mt-4">
              <button
                type="button"
                disabled={sendingBatch}
                onClick={() => void handleSendSelectedBatch()}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
              >
                {sendingBatch
                  ? 'Göndərilir...'
                  : `${selectedUids.size} istifadəçiyə göndər`}
              </button>
            </div>
          )}
        </div>

        {/* VipAura Link Header Preview */}
        <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-zinc-800/75 border border-white/10 flex items-center gap-2.5 shrink-0">
          <img
            src="/assets/aistudio/file_000000002d6482109884b11465788ecd_b8535787.png"
            alt="VipAura"
            className="w-7 h-7 rounded-lg object-cover shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">
              {shareInfo.shareTitle}
            </div>
            <div className="text-[11px] text-zinc-400 truncate">
              {shareInfo.shareUrl}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="px-2.5 py-1 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-[11px] font-semibold text-white shrink-0 cursor-pointer"
          >
            {copied ? 'Kopyalandı' : 'Kopyala'}
          </button>
        </div>

        {/* Bottom Horizontal Scrollable Share Actions */}
        <div className="border-t border-white/10 px-3 py-3.5 shrink-0">
          <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar">
            {/* 1. Hekayəyə əlavə et */}
            <button
              type="button"
              disabled={addingStory}
              onClick={() => void handleAddStory()}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-zinc-800 group-hover:bg-zinc-700 flex items-center justify-center relative transition-colors">
                {addingStory ? (
                  <Loader2 className="w-6 h-6 animate-spin text-white" />
                ) : (
                  <div className="w-7 h-7 rounded-full border-2 border-dashed border-white flex items-center justify-center">
                    <Plus className="w-4 h-4 text-white" />
                  </div>
                )}
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                Hekayəyə əlavə et
              </span>
            </button>

            {/* 2. Endir / Videonu endir (TikTok-style prominent action) */}
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadVideo()}
              className={`${circleBtnClass} ${!downloadAllowed ? 'opacity-65' : ''}`}
            >
              <div
                className={`w-[52px] h-[52px] rounded-full flex items-center justify-center transition-colors relative ${
                  downloadAllowed
                    ? 'bg-zinc-800 border border-white/20 group-hover:bg-zinc-700'
                    : 'bg-zinc-800/80 border border-white/10'
                }`}
              >
                {downloading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-white" />
                ) : downloadAllowed ? (
                  <Download className="w-5 h-5 text-white" />
                ) : (
                  <Lock className="w-5 h-5 text-zinc-400" />
                )}
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                {downloading
                  ? 'Hazırlanır...'
                  : !downloadAllowed
                    ? 'Bağlıdır'
                    : post.mediaType === 'video'
                      ? 'Videonu endir'
                      : 'Endir'}
              </span>
            </button>

            {/* 3. WhatsApp */}
            <a
              href={shareInfo.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onToast('WhatsApp açılır...')}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-[#25D366] group-hover:brightness-110 flex items-center justify-center transition-all">
                <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white" aria-hidden="true">
                  <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.77 14.01c-.24.68-1.41 1.3-1.95 1.38-.49.07-1.12.1-1.81-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.19-1.18-1.57-1.18-2.99 0-1.42.74-2.12 1.01-2.41.26-.29.57-.36.76-.36.19 0 .38 0 .55.01.18.01.42-.07.65.49.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.58.17.29.74 1.22 1.59 1.98 1.09.97 2.01 1.27 2.3 1.42.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.26.1 1.68.79 1.97.94.29.14.48.22.55.34.07.12.07.69-.17 1.37z" />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                WhatsApp
              </span>
            </a>

            {/* 3. WhatsApp Statusu */}
            <a
              href={shareInfo.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={async (e) => {
                if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                  e.preventDefault();
                  await handleNativeShare('WhatsApp Statusu');
                } else {
                  onToast('WhatsApp Statusu üçün açılır...');
                }
              }}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-[#25D366] group-hover:brightness-110 flex items-center justify-center transition-all">
                <svg viewBox="0 0 24 24" className="w-6 h-6 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path strokeLinecap="round" d="M12 3a9 9 0 0 1 8.48 6" />
                  <path strokeLinecap="round" d="M20.48 15A9 9 0 0 1 12 21" />
                  <path strokeLinecap="round" d="M3.52 15A9 9 0 0 1 3.52 9" />
                  <circle cx="12" cy="12" r="4" />
                  <path strokeLinecap="round" d="M12 10v4M10 12h4" />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                WhatsApp Statusu
              </span>
            </a>

            {/* 4. Paylaş (Native Share Sheet) */}
            <button
              type="button"
              onClick={() => void handleNativeShare('Paylaş')}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-zinc-800 group-hover:bg-zinc-700 flex items-center justify-center transition-colors">
                <Share2 className="w-5 h-5 text-white" />
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                Paylaş
              </span>
            </button>

            {/* 5. Bağlantını Kopyala */}
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-zinc-800 group-hover:bg-zinc-700 flex items-center justify-center transition-colors">
                {copied ? (
                  <Check className="w-5 h-5 text-emerald-400" />
                ) : (
                  <Link2 className="w-5 h-5 text-white -rotate-45" />
                )}
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                {copied ? 'Kopyalandı' : 'Bağlantını kopyala'}
              </span>
            </button>

            {/* 6. SMS */}
            <a
              href={shareInfo.smsHref}
              onClick={() => onToast('SMS tətbiqi açılır...')}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-[#2563EB] group-hover:brightness-110 flex items-center justify-center transition-all">
                <MessageSquare className="w-5 h-5 text-white fill-white/20" />
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                SMS
              </span>
            </a>

            {/* 7. Snapchat */}
            <a
              href={shareInfo.snapchatHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={async (e) => {
                if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                  e.preventDefault();
                  await handleNativeShare('Snapchat');
                }
              }}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-[#FFFC00] group-hover:brightness-95 flex items-center justify-center transition-all">
                <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white stroke-zinc-950" strokeWidth="1.4" aria-hidden="true">
                  <path d="M12 3c-2.9 0-4.8 2-4.8 4.8 0 .8.2 1.7.3 2.3-.5.2-1.1.1-1.5 0-.4-.1-.7.2-.6.6.1.3.6.7 1.3 1-.3.8-1 1.7-2.2 2.2-.4.2-.6.6-.4.9.2.3.7.4 1.2.5.4.1.8.3.9.7.1.3.4.5.8.4.6-.1 1.3-.3 2.1.2.9.6 1.8 1.2 2.9 1.2s2-.6 2.9-1.2c.8-.5 1.5-.3 2.1-.2.4.1.7-.1.8-.4.1-.4.5-.6.9-.7.5-.1 1-.2 1.2-.5.2-.3 0-.7-.4-.9-1.2-.5-1.9-1.4-2.2-2.2.7-.3 1.2-.7 1.3-1 .1-.4-.2-.7-.6-.6-.4.1-1 .2-1.5 0 .1-.6.3-1.5.3-2.3C16.8 5 14.9 3 12 3z" />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                Snapchat
              </span>
            </a>

            {/* 8. Messenger */}
            <a
              href={shareInfo.messengerHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={async (e) => {
                if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                  e.preventDefault();
                  await handleNativeShare('Messenger');
                }
              }}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-[#0084FF] group-hover:brightness-110 flex items-center justify-center transition-all">
                <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white" aria-hidden="true">
                  <path d="M12 2C6.48 2 2 6.14 2 11.26c0 2.91 1.45 5.5 3.72 7.2V22l3.42-1.88c.91.25 1.87.39 2.86.39 5.52 0 10-4.14 10-9.25S17.52 2 12 2zm1 12.45l-2.55-2.72-4.97 2.72 5.47-5.8 2.61 2.72 4.91-2.72-5.47 5.8z" />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                Messenger
              </span>
            </a>

            {/* 9. Facebook */}
            <a
              href={shareInfo.facebookHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onToast('Facebook paylaşımı açılır...')}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-[#1877F2] group-hover:brightness-110 flex items-center justify-center transition-all">
                <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white" aria-hidden="true">
                  <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.87.24-1.46 1.5-1.46h1.6V4.95c-.28-.04-1.23-.12-2.34-.12-2.31 0-3.9 1.41-3.9 4v2.17H7.7v3h2.66v8h3.14z" />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                Facebook
              </span>
            </a>

            {/* Owner-only Privacy Settings */}
            {isOwner && !post.isDemo && onOpenPrivacy && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPrivacy();
                }}
                className={circleBtnClass}
              >
                <div className="w-[52px] h-[52px] rounded-full bg-zinc-800 group-hover:bg-zinc-700 border border-rose-500/40 flex items-center justify-center transition-colors">
                  <Lock className="w-5 h-5 text-rose-400" />
                </div>
                <span className="text-[11px] text-zinc-200 leading-tight text-center">
                  Məxfilik
                </span>
              </button>
            )}

            {/* 11. TikTok */}
            <a
              href={shareInfo.tiktokHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={async (e) => {
                if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                  e.preventDefault();
                  await handleNativeShare('TikTok');
                } else {
                  await handleCopyLink('Link kopyalandı — TikTok açılır...');
                }
              }}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-black border border-white/15 group-hover:bg-zinc-900 flex items-center justify-center transition-colors">
                <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
                  <path
                    d="M15.9 5.3c.8 1 2 1.7 3.3 1.8v2.6a6.4 6.4 0 0 1-3.3-1v5.7a4.9 4.9 0 1 1-4.9-4.9c.3 0 .6 0 .9.1v2.7a2.3 2.3 0 1 0 1.4 2.1V3h2.6v2.3z"
                    className="fill-[#25F4EE]"
                    transform="translate(-0.7, -0.5)"
                  />
                  <path
                    d="M15.9 5.3c.8 1 2 1.7 3.3 1.8v2.6a6.4 6.4 0 0 1-3.3-1v5.7a4.9 4.9 0 1 1-4.9-4.9c.3 0 .6 0 .9.1v2.7a2.3 2.3 0 1 0 1.4 2.1V3h2.6v2.3z"
                    className="fill-[#FE2C55]"
                    transform="translate(0.7, 0.5)"
                  />
                  <path
                    d="M15.9 5.3c.8 1 2 1.7 3.3 1.8v2.6a6.4 6.4 0 0 1-3.3-1v5.7a4.9 4.9 0 1 1-4.9-4.9c.3 0 .6 0 .9.1v2.7a2.3 2.3 0 1 0 1.4 2.1V3h2.6v2.3z"
                    className="fill-white"
                  />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                TikTok
              </span>
            </a>

            {/* 12. Instagram */}
            <a
              href={shareInfo.instagramHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={async (e) => {
                if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                  e.preventDefault();
                  await handleNativeShare('Instagram');
                } else {
                  await handleCopyLink('Link kopyalandı — Instagram açılır...');
                }
              }}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] group-hover:brightness-110 flex items-center justify-center transition-all">
                <svg
                  viewBox="0 0 24 24"
                  className="w-6 h-6 text-white"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="18" height="18" rx="5" ry="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                Instagram
              </span>
            </a>

            {/* 13. X */}
            <a
              href={shareInfo.xHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onToast('X paylaşımı açılır...')}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-black border border-white/15 group-hover:bg-zinc-900 flex items-center justify-center transition-colors">
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-white" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                X
              </span>
            </a>

            {/* 12. Threads */}
            <a
              href={shareInfo.threadsHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onToast('Threads paylaşımı açılır...')}
              className={circleBtnClass}
            >
              <div className="w-[52px] h-[52px] rounded-full bg-black border border-white/15 group-hover:bg-zinc-900 flex items-center justify-center transition-colors">
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-white" aria-hidden="true">
                  <path d="M15.77 11.22c-.12-.06-.24-.11-.37-.16-.22-1.88-1.26-3.15-3.28-3.17-1.16-.01-2.16.47-2.76 1.32l1.29.88c.37-.53.92-.76 1.47-.75.95.01 1.48.52 1.66 1.46-.84-.16-1.76-.15-2.66.08-1.78.46-2.78 1.65-2.67 3.19.1 1.45 1.24 2.58 2.86 2.66 1.24.06 2.34-.44 3.01-1.36.46-.64.75-1.44.84-2.39.55.34.93.81 1.11 1.41.32 1.07.09 2.55-.88 3.52-1.08 1.08-2.6 1.54-4.79 1.45-2.7-.11-4.76-1.88-4.96-4.78-.2-2.99 1.65-5.64 4.91-5.82 1.88-.1 3.43.47 4.46 1.54l1.15-1.1C16.17 5.79 14.23 5.08 11.96 5.2 7.75 5.42 5.22 8.75 5.47 12.66c.26 3.92 3.01 6.32 6.6 6.47 2.65.11 4.55-.53 5.95-1.93 1.4-1.4 1.78-3.44 1.3-5.05-.37-1.25-1.24-2.19-2.55-2.93zm-4.18 4.02c-.77-.04-1.32-.48-1.37-1.11-.06-.78.52-1.38 1.54-1.64.68-.17 1.39-.17 2.04-.02-.17 1.77-.97 2.83-2.21 2.77z" />
                </svg>
              </div>
              <span className="text-[11px] text-zinc-200 leading-tight text-center">
                Threads
              </span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
