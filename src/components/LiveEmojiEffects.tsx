import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp, Sparkles, X } from 'lucide-react';
import {
  LIVE_EMOJI_PRESETS,
  POWER_UP_META,
  getLiveEmojiPreset,
  splitTextWithEmojis,
  type LiveEmojiPreset,
} from '../lib/liveReactions';
import {
  getCachedMediaUrl,
  getInstantCachedUrlSync,
  normalizeCacheUrl,
  prefetchVideoMedia,
  restoreMissingMediaToServer,
  subscribeMediaRestored,
} from '../lib/mediaCache';
import { formatVaAmount, VA_COIN_LOGO_URL } from '../lib/vaWallet';
import { useVaBalanceVisibility } from '../hooks/useVaBalanceVisibility';
import type { LiveGiftAnimation, LiveGiftPowerUp } from '../types';
import { UserAvatar } from './MediaRenderer';

export function isVideoGiftUrl(url?: string): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v|3gp|mkv)(\?|#|$)/i.test(url.trim());
}

export function GiftMedia({
  src,
  fallbackSrc,
  alt,
  className,
  style,
  fallbackEmoji,
  onStatusChange,
}: {
  src: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  fallbackEmoji?: string;
  onStatusChange?: (status: 'loading' | 'loaded' | 'failed') => void;
}) {
  const candidates = useMemo(() => {
    const list: string[] = [];
    const cleanPrimary = (src || '').trim();
    const cleanFallback = (fallbackSrc || '').trim();
    if (cleanPrimary) list.push(cleanPrimary);
    if (cleanFallback && cleanFallback !== cleanPrimary) list.push(cleanFallback);
    return list;
  }, [src, fallbackSrc]);

  const candidatesKey = candidates.join('\n');
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [resolvedSrc, setResolvedSrc] = useState<string>(() => {
    const first = candidates[0] || '';
    return (first && getInstantCachedUrlSync(first)) || first;
  });
  const [allFailed, setAllFailed] = useState(false);

  const triedCacheForRef = useRef<Set<string>>(new Set());
  const retriedOnceForRef = useRef<Set<string>>(new Set());
  const retryTimerRef = useRef<number | null>(null);
  const onStatusRef = useRef(onStatusChange);
  onStatusRef.current = onStatusChange;

  const activeOriginalSrc = candidates[candidateIdx] || '';

  useEffect(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    triedCacheForRef.current.clear();
    retriedOnceForRef.current.clear();
    setCandidateIdx(0);
    setAllFailed(candidates.length === 0);
    const first = candidates[0] || '';
    setResolvedSrc((first && getInstantCachedUrlSync(first)) || first);
  }, [candidatesKey]);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  // Resolve from local OPFS/IndexedDB cache first; also opportunistically cache /api/media/ gifts
  useEffect(() => {
    if (!activeOriginalSrc) return;
    let cancelled = false;
    const syncHit = getInstantCachedUrlSync(activeOriginalSrc);
    if (syncHit) {
      setResolvedSrc(syncHit);
      setAllFailed(false);
    } else {
      setResolvedSrc(activeOriginalSrc);
      void getCachedMediaUrl(activeOriginalSrc).then((cached) => {
        if (cancelled) return;
        if (cached) {
          setResolvedSrc(cached);
          setAllFailed(false);
          if (activeOriginalSrc.startsWith('/api/media/')) {
            void restoreMissingMediaToServer(activeOriginalSrc);
          }
        } else if (activeOriginalSrc.startsWith('/api/media/')) {
          void prefetchVideoMedia(activeOriginalSrc, { priority: 'low' });
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [activeOriginalSrc]);

  // Auto-recover immediately when syncMissingServerMedia or another component restores this URL
  useEffect(() => {
    if (candidates.length === 0) return;
    const normalizedCandidates = candidates.map((c) => normalizeCacheUrl(c));
    return subscribeMediaRestored((restoredUrl) => {
      const idx = normalizedCandidates.indexOf(normalizeCacheUrl(restoredUrl));
      if (idx === -1) return;
      const targetUrl = candidates[idx];
      triedCacheForRef.current.delete(targetUrl);
      retriedOnceForRef.current.delete(targetUrl);
      setCandidateIdx(idx);
      setAllFailed(false);
      const cleanUrl = targetUrl.split('?')[0];
      setResolvedSrc(getInstantCachedUrlSync(cleanUrl) || `${cleanUrl}?retry=${Date.now()}`);
    });
  }, [candidatesKey]);

  const handleLoad = () => {
    setAllFailed(false);
    onStatusRef.current?.('loaded');
    if (activeOriginalSrc.startsWith('/api/media/') && !getInstantCachedUrlSync(activeOriginalSrc)) {
      void prefetchVideoMedia(activeOriginalSrc, { priority: 'low' });
    }
  };

  const handleError = async () => {
    const current = activeOriginalSrc;
    if (!current) {
      setAllFailed(true);
      onStatusRef.current?.('failed');
      return;
    }

    if (!triedCacheForRef.current.has(current)) {
      triedCacheForRef.current.add(current);
      const cached = await getCachedMediaUrl(current);
      if (cached) {
        setResolvedSrc(cached);
        setAllFailed(false);
        if (current.startsWith('/api/media/')) {
          void restoreMissingMediaToServer(current);
        }
        return;
      }
    }

    if (!retriedOnceForRef.current.has(current)) {
      retriedOnceForRef.current.add(current);
      if (current.startsWith('/api/media/')) {
        void restoreMissingMediaToServer(current);
      }
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        const cleanUrl = current.split('?')[0];
        setAllFailed(false);
        setResolvedSrc(`${cleanUrl}?retry=${Date.now()}`);
      }, 650);
      return;
    }

    if (candidateIdx + 1 < candidates.length) {
      setCandidateIdx(candidateIdx + 1);
      return;
    }

    setAllFailed(true);
    onStatusRef.current?.('failed');
  };

  if (!activeOriginalSrc || allFailed) {
    if (fallbackEmoji) {
      return (
        <span
          className="inline-flex items-center justify-center leading-none select-none"
          style={style}
        >
          {fallbackEmoji}
        </span>
      );
    }
    return null;
  }

  const displaySrc = resolvedSrc || activeOriginalSrc;
  if (isVideoGiftUrl(activeOriginalSrc)) {
    return (
      <video
        src={displaySrc}
        autoPlay
        loop
        muted
        playsInline
        onLoadedData={handleLoad}
        onError={() => void handleError()}
        className={className}
        style={style}
      />
    );
  }
  return (
    <img
      src={displaySrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={handleLoad}
      onError={() => void handleError()}
      className={className}
      style={style}
    />
  );
}

export interface LiveFloatingEmoji {
  id: number;
  emoji: string;
  mediaUrl?: string;
  animation?: LiveGiftAnimation;
  rightPx: number;
  sizePx: number;
  lane: 'a' | 'b' | 'c';
  glow: string;
  gradient: string;
  isSpecial?: boolean;
}

export interface LiveEmojiComboBanner {
  key: string;
  emoji: string;
  mediaUrl?: string;
  username: string;
  avatarUrl: string;
  count: number;
  tapPoints?: number;
  vaCost?: number;
  bumpSeq: number;
  gradient: string;
  glow: string;
}

export interface LiveHeroBurst {
  id: number;
  emoji: string;
  mediaUrl?: string;
  animation?: LiveGiftAnimation;
  powerUp?: LiveGiftPowerUp;
  label: string;
  tapPoints?: number;
  vaCost?: number;
  username: string;
  gradient: string;
  glow: string;
}

interface LiveFloatingReactionsOverlayProps {
  floatingEmojis: LiveFloatingEmoji[];
  comboBanners: LiveEmojiComboBanner[];
  heroBurst: LiveHeroBurst | null;
}

export const LiveFloatingReactionsOverlay: React.FC<LiveFloatingReactionsOverlayProps> = ({
  floatingEmojis,
  comboBanners,
  heroBurst,
}) => {
  const heroPowerMeta =
    heroBurst?.powerUp && heroBurst.powerUp !== 'none'
      ? POWER_UP_META[heroBurst.powerUp]
      : null;

  return (
    <>
      {/* Curved floating TikTok-LIVE style emojis / GIFs on the right edge */}
      <div className="pointer-events-none absolute right-2 bottom-28 z-30 w-28 h-[24rem] overflow-hidden">
        {floatingEmojis.map((item) => {
          const animClass =
            item.animation === 'rocket'
              ? 'animate-tiktok-float-b'
              : item.lane === 'a'
                ? 'animate-tiktok-float-a'
                : item.lane === 'b'
                  ? 'animate-tiktok-float-b'
                  : 'animate-tiktok-float-c';
          return (
            <div
              key={item.id}
              style={{
                right: `${item.rightPx}px`,
                filter: `drop-shadow(0 0 12px ${item.glow})`,
              }}
              className={`absolute bottom-0 ${animClass}`}
            >
              <div className="relative flex items-center justify-center">
                {item.isSpecial && (
                  <span
                    className={`absolute inset-[-6px] rounded-full bg-gradient-to-tr ${item.gradient} opacity-35 blur-md`}
                  />
                )}
                {item.mediaUrl ? (
                  <GiftMedia
                    src={item.mediaUrl}
                    alt={item.emoji}
                    fallbackEmoji={item.emoji}
                    style={{
                      width: `${item.sizePx + 10}px`,
                      height: `${item.sizePx + 10}px`,
                    }}
                    className="relative object-contain select-none rounded-lg"
                  />
                ) : (
                  <span
                    style={{ fontSize: `${item.sizePx}px` }}
                    className="relative leading-none select-none"
                  >
                    {item.emoji}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Left-sliding rapid-tap combo banners */}
      {comboBanners.length > 0 && (
        <div className="pointer-events-none absolute left-3 bottom-[16.5rem] z-30 flex flex-col gap-2 max-w-[78%]">
          {comboBanners.slice(-3).map((combo) => (
            <div
              key={`${combo.key}-${combo.bumpSeq}`}
              className="animate-tiktok-combo-slide flex items-center gap-2 rounded-full border border-white/20 bg-black/55 backdrop-blur-md pl-1 pr-3 py-1 shadow-xl"
              style={{ boxShadow: `0 6px 24px -6px ${combo.glow}` }}
            >
              <UserAvatar src={combo.avatarUrl} name={combo.username} size="xs" />
              <div className="min-w-0 leading-tight">
                <div className="text-[11px] font-bold text-white truncate max-w-[115px]">
                  @{combo.username}
                </div>
                <div className="text-[9px] font-bold tabular-nums inline-flex items-center gap-1">
                  {combo.vaCost && combo.vaCost > 0 ? (
                    <span className="text-amber-300 inline-flex items-center gap-0.5">
                      <img
                        src={VA_COIN_LOGO_URL}
                        alt=""
                        className="w-2.5 h-2.5 rounded-full object-cover"
                      />
                      +{(combo.vaCost * combo.count).toLocaleString('az-AZ')} VA
                    </span>
                  ) : (
                    <span className="text-white/70">pulsuz sınaq</span>
                  )}
                </div>
              </div>
              {combo.mediaUrl ? (
                <GiftMedia
                  src={combo.mediaUrl}
                  alt={combo.emoji}
                  fallbackEmoji={combo.emoji}
                  className="w-7 h-7 object-contain animate-tiktok-combo-pop rounded"
                />
              ) : (
                <span
                  className="text-2xl leading-none animate-tiktok-combo-pop"
                  style={{ filter: `drop-shadow(0 0 10px ${combo.glow})` }}
                >
                  {combo.emoji}
                </span>
              )}
              {combo.count >= 2 && (
                <span
                  className={`animate-tiktok-combo-pop bg-gradient-to-r ${combo.gradient} bg-clip-text text-transparent text-base font-black italic tabular-nums drop-shadow`}
                >
                  ×{combo.count}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Center hero burst for special reactions & animated GIF gifts */}
      {heroBurst && (
        <div
          key={heroBurst.id}
          className="pointer-events-none absolute left-1/2 top-[38%] z-30 -translate-x-1/2 -translate-y-1/2"
        >
          <span
            className={`absolute left-1/2 top-1/2 rounded-full border-2 border-white/60 animate-tiktok-sparkle-ring ${
              heroBurst.animation === 'firework' || heroBurst.animation === 'crown'
                ? 'h-48 w-48'
                : 'h-36 w-36'
            }`}
            style={{ boxShadow: `0 0 42px ${heroBurst.glow}` }}
          />
          <span
            className={`absolute left-1/2 top-1/2 h-32 w-32 rounded-full bg-gradient-to-tr ${heroBurst.gradient} opacity-50 blur-xl animate-tiktok-sparkle-ring`}
          />
          <div className="animate-tiktok-hero-burst absolute left-1/2 top-1/2 flex flex-col items-center gap-1.5">
            {heroBurst.mediaUrl ? (
              <GiftMedia
                src={heroBurst.mediaUrl}
                alt={heroBurst.label}
                fallbackEmoji={heroBurst.emoji}
                className="w-28 h-28 object-contain select-none rounded-2xl drop-shadow-2xl"
                style={{ filter: `drop-shadow(0 8px 26px ${heroBurst.glow})` }}
              />
            ) : (
              <span
                className="text-7xl leading-none select-none"
                style={{ filter: `drop-shadow(0 8px 26px ${heroBurst.glow})` }}
              >
                {heroBurst.emoji}
              </span>
            )}
            <span
              className={`rounded-full bg-gradient-to-r ${heroBurst.gradient} px-3 py-0.5 text-[10px] font-black tracking-wide text-white shadow-lg whitespace-nowrap tabular-nums`}
            >
              @{heroBurst.username} · {heroBurst.label}
              {heroBurst.vaCost && heroBurst.vaCost > 0
                ? ` · +${heroBurst.vaCost.toLocaleString('az-AZ')} VA`
                : ' · sınaq'}
            </span>
            {heroPowerMeta && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-black shadow-lg whitespace-nowrap ${heroPowerMeta.badgeClass}`}
              >
                {heroPowerMeta.emoji} {heroPowerMeta.label}
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
};

interface LiveEmojiBarProps {
  onSendEmoji: (emoji: string, giftId?: string) => void;
  gifts?: LiveEmojiPreset[];
  vaBalance?: number;
  isHost?: boolean;
  onOpenWallet?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideStrip?: boolean;
}

export const LiveEmojiBar: React.FC<LiveEmojiBarProps> = ({
  onSendEmoji,
  gifts,
  vaBalance = 0,
  isHost = false,
  onOpenWallet,
  open,
  onOpenChange,
  hideStrip = false,
}) => {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const expanded = typeof open === 'boolean' ? open : internalExpanded;
  const setExpanded = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(expanded) : next;
    if (onOpenChange) onOpenChange(value);
    else setInternalExpanded(value);
  };
  const { balanceHidden } = useVaBalanceVisibility();

  const catalog = useMemo(
    () => (gifts && gifts.length > 0 ? gifts : LIVE_EMOJI_PRESETS),
    [gifts]
  );

  const { classicGifts, extraGifts, quickGifts } = useMemo(() => {
    const builtinOrder = new Map<string, number>();
    LIVE_EMOJI_PRESETS.forEach((p, i) => builtinOrder.set(p.id, i));
    const classic: LiveEmojiPreset[] = [];
    const extra: LiveEmojiPreset[] = [];

    catalog.forEach((item) => {
      if (builtinOrder.has(item.id)) {
        classic.push(item);
      } else {
        extra.push(item);
      }
    });

    classic.sort(
      (a, b) => (builtinOrder.get(a.id) ?? 999) - (builtinOrder.get(b.id) ?? 999)
    );

    const safeClassic =
      classic.length > 0 ? classic : LIVE_EMOJI_PRESETS;

    return {
      classicGifts: safeClassic,
      extraGifts: extra,
      quickGifts: safeClassic.slice(0, 6),
    };
  }, [catalog]);

  const renderGiftButton = (item: LiveEmojiPreset) => {
    const pMeta =
      item.powerUp && item.powerUp !== 'none'
        ? POWER_UP_META[item.powerUp]
        : null;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSendEmoji(item.emoji, item.id)}
        title={`${item.label}${isHost ? ' (Pulsuz)' : ` (${item.vaCost} VA · +${item.tapPoints} xal)`}`}
        className="group relative flex flex-col h-16 items-center justify-center rounded-xl bg-white/5 hover:bg-white/15 active:scale-105 transition-all cursor-pointer gap-0.5 border border-white/5 hover:border-amber-400/40 px-1"
      >
        {pMeta && (
          <span
            className={`absolute -top-1 -right-1 rounded px-1 py-[1px] text-[8px] font-black shadow ${pMeta.badgeClass}`}
          >
            {pMeta.short}
          </span>
        )}
        {item.isSpecial && (
          <span
            className={`absolute inset-0 rounded-xl bg-gradient-to-tr ${item.gradient} opacity-0 group-hover:opacity-25 transition-opacity`}
          />
        )}
        {item.iconUrl || item.mediaUrl ? (
          <GiftMedia
            src={item.iconUrl || item.mediaUrl!}
            fallbackSrc={item.iconUrl ? item.mediaUrl : undefined}
            alt={item.label}
            fallbackEmoji={item.emoji}
            className="relative w-7 h-7 object-contain rounded group-hover:scale-110 transition-transform"
          />
        ) : (
          <span className="relative text-xl leading-none group-hover:scale-110 transition-transform">
            {item.emoji}
          </span>
        )}
        <span className="relative text-[8px] font-semibold text-white/75 truncate max-w-full leading-none">
          {item.label}
        </span>
        {isHost ? (
          <span className="relative inline-flex items-center gap-0.5 text-[9px] font-bold leading-none text-white/65 tabular-nums">
            <img
              src={VA_COIN_LOGO_URL}
              alt=""
              className="w-2.5 h-2.5 rounded-full object-cover opacity-75"
            />
            {item.vaCost} VA
          </span>
        ) : (
          <span className="relative inline-flex items-center gap-0.5 text-[9px] font-extrabold leading-none text-amber-300 tabular-nums">
            <img
              src={VA_COIN_LOGO_URL}
              alt=""
              className="w-2.5 h-2.5 rounded-full object-cover"
            />
            {item.vaCost}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="relative flex flex-col gap-1.5">
      {expanded && (
        <div className="rounded-2xl border border-amber-400/25 bg-zinc-950/95 backdrop-blur-xl p-2.5 shadow-2xl space-y-2.5 max-h-72 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-white/95">
              <img
                src={VA_COIN_LOGO_URL}
                alt="VA"
                className="w-4 h-4 rounded-full object-cover ring-1 ring-amber-400/70"
              />
              <span>Canlı Hədiyyələr &amp; Emojilər</span>
            </div>
            <div className="flex items-center gap-1.5">
              {onOpenWallet && (
                <button
                  type="button"
                  onClick={onOpenWallet}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/20 hover:bg-amber-500/30 px-2 py-0.5 text-[10px] font-extrabold text-amber-200 tabular-nums cursor-pointer"
                >
                  <img
                    src={VA_COIN_LOGO_URL}
                    alt=""
                    className="w-3.5 h-3.5 rounded-full object-cover"
                  />
                  <span>{balanceHidden ? '••••' : formatVaAmount(vaBalance)} VA</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Bağla"
                className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {isHost && (
            <div className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-400/25 text-[10px] text-amber-200/90 leading-snug">
              Öz yayımında pulsuz sınaqdır — <b>Atılan VA</b> və <b>Balans</b> yalnız izləyicilər göndərəndə artır.
            </div>
          )}

          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
            {classicGifts.map(renderGiftButton)}
          </div>

          {extraGifts.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                PK Effektləri &amp; Yeni Hədiyyələr
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                {extraGifts.map(renderGiftButton)}
              </div>
            </div>
          )}
        </div>
      )}

      {!hideStrip && (
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {onOpenWallet && (
          <button
            type="button"
            onClick={onOpenWallet}
            title="VA Balans və Paketlər"
            className="flex h-9 px-2 shrink-0 items-center gap-1 rounded-full border border-amber-400/50 bg-black/60 hover:bg-amber-500/20 backdrop-blur-md text-[10px] font-black text-amber-200 tabular-nums cursor-pointer"
          >
            <img
              src={VA_COIN_LOGO_URL}
              alt="VA"
              className="w-4 h-4 rounded-full object-cover ring-1 ring-amber-400/80"
            />
            <span>{balanceHidden ? '••••' : formatVaAmount(vaBalance)}</span>
          </button>
        )}

        {quickGifts.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSendEmoji(item.emoji, item.id)}
            aria-label={item.label}
            title={`${item.label}${isHost ? ' (Pulsuz)' : ` (${item.vaCost} VA · +${item.tapPoints} xal)`}`}
            className="relative flex h-9 min-w-[38px] px-1.5 shrink-0 flex-col items-center justify-center rounded-full border border-white/15 bg-black/45 hover:bg-black/70 backdrop-blur-md active:scale-115 transition-transform cursor-pointer"
            style={{ boxShadow: `0 2px 10px -4px ${item.glow}` }}
          >
            {item.iconUrl || item.mediaUrl ? (
              <GiftMedia
                src={item.iconUrl || item.mediaUrl!}
                fallbackSrc={item.iconUrl ? item.mediaUrl : undefined}
                alt={item.label}
                fallbackEmoji={item.emoji}
                className="w-4 h-4 object-contain rounded"
              />
            ) : (
              <span className="text-[15px] leading-none">{item.emoji}</span>
            )}
            {isHost ? (
              <span className="inline-flex items-center gap-0.5 text-[8px] font-bold leading-none text-white/65 tabular-nums mt-0.5">
                {item.vaCost} VA
              </span>
            ) : (
              <span className="inline-flex items-center gap-0.5 text-[8px] font-extrabold leading-none text-amber-300 tabular-nums mt-0.5">
                <img
                  src={VA_COIN_LOGO_URL}
                  alt=""
                  className="w-2.5 h-2.5 rounded-full object-cover"
                />
                {item.vaCost}
              </span>
            )}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-label="Daha çox hədiyyə"
          title="Daha çox hədiyyə"
          className={`flex h-9 px-2.5 shrink-0 items-center gap-1 rounded-full border backdrop-blur-md text-[10px] font-bold transition cursor-pointer ${
            expanded
              ? 'border-amber-400/60 bg-amber-500/25 text-amber-200'
              : 'border-white/15 bg-black/45 hover:bg-black/70 text-white/85'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          <ChevronUp
            className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
      </div>
      )}
    </div>
  );
};

interface LiveAnimatedCommentTextProps {
  text: string;
}

export const LiveAnimatedCommentText: React.FC<LiveAnimatedCommentTextProps> = ({
  text,
}) => {
  const segments = useMemo(() => splitTextWithEmojis(text), [text]);

  return (
    <>
      {segments.map((seg, idx) => {
        if (!seg.isEmoji) {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        const preset = getLiveEmojiPreset(seg.value);
        return (
          <span
            key={idx}
            className="animate-tiktok-emoji-bounce mx-0.5 text-[15px] leading-none align-middle"
            style={{
              animationDelay: `${(idx % 4) * 0.22}s`,
              filter: `drop-shadow(0 0 6px ${preset.glow})`,
            }}
          >
            {seg.value}
          </span>
        );
      })}
    </>
  );
};

