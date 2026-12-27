import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Film,
  ImageOff,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  getCachedMediaUrl,
  getInstantCachedUrlSync,
  prefetchVideoMedia,
  restoreMissingMediaToServer,
  subscribeMediaRestored,
} from '../lib/mediaCache';
import { getFilterClass } from '../lib/validation';
import {
  claimActiveFeedVideo,
  ensureGlobalSingleVideoCoordinator,
  getActiveFeedVideoKey,
  getPlaybackKey,
  getVideoTime,
  isVideoModalActive,
  pauseAllOtherVideos,
  reportFeedVideoVisibility,
  saveVideoTime,
  subscribeActiveFeedVideo,
  subscribeVideoModalLock,
  unregisterFeedVideo,
} from '../lib/videoPlaybackState';
import type { FilterPreset, MediaType } from '../types';
import { VIPAURA_LOGO_URL } from '../lib/videoWatermark';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  hasStoryRing?: boolean;
  isLive?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

export function UserAvatar({
  src,
  name,
  size = 'sm',
  hasStoryRing = false,
  isLive = false,
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    setFallbackFailed(false);
  }, [src]);
  const sizeClass = SIZE_CLASSES[size];
  const hasCustomSrc = Boolean(src && src.trim() && !failed);
  const resolvedSrc = hasCustomSrc ? src!.trim() : VIPAURA_LOGO_URL;
  const initials = (name || 'VA').trim().slice(0, 2).toUpperCase();

  const inner =
    !hasCustomSrc && fallbackFailed ? (
      <div className="w-full h-full rounded-full bg-gradient-to-tr from-amber-500/80 via-rose-500/80 to-violet-600/80 flex items-center justify-center font-black text-white select-none">
        {initials}
      </div>
    ) : (
      <img
        src={resolvedSrc}
        alt={name || 'VipAura'}
        decoding="async"
        referrerPolicy={hasCustomSrc ? 'no-referrer' : undefined}
        onError={() => {
          if (hasCustomSrc) {
            setFailed(true);
          } else {
            setFallbackFailed(true);
          }
        }}
        className="w-full h-full object-cover rounded-full bg-zinc-950"
      />
    );

  if (isLive) {
    const showBadge = size === 'sm' || size === 'md' || size === 'lg' || size === 'xl';
    const badgeClass =
      size === 'xl'
        ? 'text-[10px] px-2 py-[2px] -bottom-1.5'
        : size === 'lg'
          ? 'text-[9px] px-1.5 py-[1px] -bottom-1.5'
          : 'text-[7px] px-1 py-[1px] -bottom-1';
    return (
      <div className={`relative ${sizeClass} shrink-0`}>
        <span className="absolute -inset-[2px] rounded-full bg-gradient-to-tr from-rose-600 via-pink-500 to-amber-400 animate-pulse" />
        <div className="relative w-full h-full rounded-full p-[2.5px] bg-gradient-to-tr from-rose-600 via-pink-500 to-amber-400">
          <div className="w-full h-full rounded-full p-[1.5px] bg-white dark:bg-zinc-950">
            {inner}
          </div>
        </div>
        {showBadge && (
          <span
            className={`absolute left-1/2 -translate-x-1/2 rounded bg-gradient-to-r from-rose-600 to-pink-600 text-white font-black tracking-tight leading-none border border-white dark:border-zinc-950 shadow-sm pointer-events-none whitespace-nowrap ${badgeClass}`}
          >
            CANLI
          </span>
        )}
      </div>
    );
  }

  if (hasStoryRing) {
    return (
      <div
        className={`${sizeClass} rounded-full p-[2.5px] bg-gradient-to-tr from-amber-500 via-rose-500 to-fuchsia-600 shrink-0`}
      >
        <div className="w-full h-full rounded-full p-[2px] bg-white dark:bg-zinc-950">
          {inner}
        </div>
      </div>
    );
  }

  return <div className={`${sizeClass} rounded-full overflow-hidden shrink-0`}>{inner}</div>;
}

interface MediaStageProps {
  mediaType: MediaType;
  mediaUrl: string;
  playbackKey?: string;
  filterName?: FilterPreset;
  alt: string;
  className?: string;
  autoPlayVideo?: boolean;
  bypassModalLock?: boolean;
  thumbnailMode?: boolean;
  loopVideo?: boolean;
  onVideoTap?: () => void;
  onDoubleClick?: () => void;
  onBecameActive?: () => void;
  onVideoEnded?: () => void;
}

export function MediaRenderer({
  mediaType,
  mediaUrl,
  playbackKey,
  filterName = 'Normal',
  alt,
  className = '',
  autoPlayVideo = false,
  bypassModalLock = false,
  thumbnailMode = false,
  loopVideo = true,
  onVideoTap,
  onDoubleClick,
  onBecameActive,
  onVideoEnded,
}: MediaStageProps) {
  const instanceId = useId();
  const [failed, setFailed] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [effectiveSrc, setEffectiveSrc] = useState(
    () => (mediaType === 'video' ? getInstantCachedUrlSync(mediaUrl) || mediaUrl : mediaUrl)
  );
  const [shouldLoadThumb, setShouldLoadThumb] = useState(
    !(thumbnailMode && mediaType === 'video')
  );
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mutedRef = useRef(false);
  const isActiveFeedRef = useRef(false);
  const restoredRef = useRef(false);
  const triedCacheRef = useRef(false);
  const autoRetryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const lastTapAtRef = useRef<number>(0);
  const lastHeartTapAtRef = useRef<number>(0);
  const lastDoubleFireAtRef = useRef<number>(0);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const pointerMovedRef = useRef<boolean>(false);
  const onBecameActiveRef = useRef(onBecameActive);
  onBecameActiveRef.current = onBecameActive;
  const filterClass = getFilterClass(filterName);
  const resolvedKey = getPlaybackKey(playbackKey, mediaUrl);
  const feedCoordinatorKey = `${resolvedKey}:${instanceId}`;

  const syncFromStore = (vid: HTMLVideoElement) => {
    const saved = getVideoTime(resolvedKey);
    if (saved > 0.15) {
      const clamped =
        Number.isFinite(vid.duration) && vid.duration > 0
          ? Math.min(saved, Math.max(0, vid.duration - 0.25))
          : saved;
      if (Math.abs(vid.currentTime - clamped) > 0.35) {
        vid.currentTime = clamped;
      }
    }
    restoredRef.current = true;
  };

  useEffect(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    const instant =
      mediaType === 'video' ? getInstantCachedUrlSync(mediaUrl) : null;
    setEffectiveSrc(instant || mediaUrl);
    setFailed(false);
    setBuffering(false);
    setPlaying(false);
    setProgress(0);
    setDurationSec(0);
    restoredRef.current = false;
    triedCacheRef.current = false;
    autoRetryCountRef.current = 0;
    setShouldLoadThumb(!(thumbnailMode && mediaType === 'video'));
  }, [mediaUrl, resolvedKey, thumbnailMode, mediaType]);

  // Hydrate full video from 10 GB TikTok disk cache or warm it in background
  useEffect(() => {
    if (mediaType !== 'video' || !mediaUrl) return;
    if (thumbnailMode && !shouldLoadThumb) return;
    if (getInstantCachedUrlSync(mediaUrl)) return;

    let cancelled = false;
    const ctrl = new AbortController();

    void getCachedMediaUrl(mediaUrl).then((cachedUrl) => {
      if (cancelled) return;
      if (cachedUrl) {
        const vid = videoRef.current;
        // Swap to local zero-latency disk blob when video hasn't started playing yet or is paused
        if (!vid || vid.paused || vid.readyState < 2) {
          setEffectiveSrc(cachedUrl);
          setFailed(false);
        }
      } else if (!thumbnailMode) {
        void prefetchVideoMedia(mediaUrl, {
          priority: isActiveFeedRef.current ? 'high' : 'low',
          signal: ctrl.signal,
        });
      }
    });

    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [mediaType, thumbnailMode, shouldLoadThumb, mediaUrl]);

  useEffect(() => {
    if (!mediaUrl) return;
    const cleanTarget = mediaUrl.split('?')[0];
    return subscribeMediaRestored((restoredUrl) => {
      if (restoredUrl === cleanTarget) {
        triedCacheRef.current = false;
        setFailed(false);
        setEffectiveSrc(`${cleanTarget}?v=${Date.now()}`);
      }
    });
  }, [mediaUrl]);

  useEffect(() => {
    if (!(thumbnailMode && mediaType === 'video')) {
      setShouldLoadThumb(true);
      return;
    }
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShouldLoadThumb(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setShouldLoadThumb(entry.isIntersecting);
      },
      { rootMargin: '360px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [thumbnailMode, mediaType, mediaUrl, failed]);

  useEffect(() => {
    ensureGlobalSingleVideoCoordinator();
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || mediaType !== 'video' || !autoPlayVideo || thumbnailMode) return;

    let cancelled = false;

    const tryAutoPlay = async () => {
      if (cancelled) return;
      if (!bypassModalLock && (isVideoModalActive() || !isActiveFeedRef.current)) return;
      if (!restoredRef.current && vid.readyState >= 1) {
        syncFromStore(vid);
      }
      pauseAllOtherVideos(vid);
      try {
        vid.muted = mutedRef.current;
        await vid.play();
        if (cancelled || (!bypassModalLock && (isVideoModalActive() || !isActiveFeedRef.current))) {
          vid.pause();
          setPlaying(false);
          return;
        }
        setPlaying(true);
        onBecameActiveRef.current?.();
      } catch {
        if (cancelled || (!bypassModalLock && (isVideoModalActive() || !isActiveFeedRef.current))) {
          return;
        }
        try {
          vid.muted = true;
          mutedRef.current = true;
          setMuted(true);
          pauseAllOtherVideos(vid);
          await vid.play();
          if (cancelled || (!bypassModalLock && (isVideoModalActive() || !isActiveFeedRef.current))) {
            vid.pause();
            setPlaying(false);
            return;
          }
          setPlaying(true);
          onBecameActiveRef.current?.();
        } catch {
          if (!cancelled) setPlaying(false);
        }
      }
    };

    if (bypassModalLock) {
      isActiveFeedRef.current = true;
      void tryAutoPlay();
      return () => {
        cancelled = true;
        isActiveFeedRef.current = false;
        vid.pause();
      };
    }

    const syncActivePlayback = (activeKey: string | null) => {
      const shouldPlay = activeKey === feedCoordinatorKey && !isVideoModalActive();
      isActiveFeedRef.current = shouldPlay;
      if (shouldPlay) {
        void tryAutoPlay();
      } else {
        if (restoredRef.current && !isVideoModalActive() && vid.currentTime > 0) {
          saveVideoTime(resolvedKey, vid.currentTime, true);
        }
        if (!vid.paused) {
          vid.pause();
        }
        setPlaying(false);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        reportFeedVideoVisibility(
          feedCoordinatorKey,
          entry.isIntersecting ? entry.intersectionRatio : 0
        );
      },
      { threshold: [0, 0.15, 0.35, 0.55, 0.75, 0.95] }
    );

    const unsubFeed = subscribeActiveFeedVideo(syncActivePlayback);

    const unsubModal = subscribeVideoModalLock((active) => {
      if (active) {
        vid.pause();
        setPlaying(false);
      } else {
        if (vid.readyState >= 1) {
          syncFromStore(vid);
        } else {
          restoredRef.current = false;
        }
        syncActivePlayback(getActiveFeedVideoKey());
      }
    });

    observer.observe(vid);
    return () => {
      cancelled = true;
      observer.disconnect();
      unsubFeed();
      unsubModal();
      unregisterFeedVideo(feedCoordinatorKey);
    };
  }, [mediaType, autoPlayVideo, bypassModalLock, thumbnailMode, effectiveSrc, resolvedKey, feedCoordinatorKey]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, []);

  const DOUBLE_TAP_WINDOW_MS = 280;
  const HEART_CHAIN_WINDOW_MS = 500;

  const triggerDoubleLike = (fromNativeDblClick = false) => {
    if (!onDoubleClick) return;
    const now = Date.now();
    if (fromNativeDblClick && now - lastDoubleFireAtRef.current < 380) return;
    lastDoubleFireAtRef.current = now;
    lastHeartTapAtRef.current = now;
    lastTapAtRef.current = 0;
    if (tapTimerRef.current) {
      window.clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
    }
    onDoubleClick();
  };

  const handlePointerDownTrack = (e: React.PointerEvent<HTMLElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    pointerMovedRef.current = false;
  };

  const handlePointerMoveTrack = (e: React.PointerEvent<HTMLElement>) => {
    const start = pointerStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
      pointerMovedRef.current = true;
    }
  };

  const handleVideoElementClick = (e: React.MouseEvent<HTMLVideoElement>) => {
    if (thumbnailMode) return;
    if (pointerMovedRef.current) {
      pointerMovedRef.current = false;
      return;
    }
    if (!onDoubleClick) {
      if (onVideoTap) {
        const vid = videoRef.current;
        if (vid) {
          saveVideoTime(resolvedKey, vid.currentTime, true);
          vid.pause();
        }
        onVideoTap();
      } else {
        togglePlay(e);
      }
      return;
    }

    e.stopPropagation();
    const now = Date.now();
    if (now - lastHeartTapAtRef.current <= HEART_CHAIN_WINDOW_MS) {
      triggerDoubleLike();
      return;
    }
    if (now - lastTapAtRef.current <= DOUBLE_TAP_WINDOW_MS) {
      triggerDoubleLike();
      return;
    }
    lastTapAtRef.current = now;
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = window.setTimeout(() => {
      tapTimerRef.current = null;
      if (onVideoTap) {
        const vid = videoRef.current;
        if (vid) {
          saveVideoTime(resolvedKey, vid.currentTime, true);
          vid.pause();
        }
        onVideoTap();
      } else {
        const vid = videoRef.current;
        if (!vid) return;
        if (vid.paused) {
          pauseAllOtherVideos(vid);
          if (autoPlayVideo && !bypassModalLock) {
            claimActiveFeedVideo(feedCoordinatorKey);
          }
          void vid
            .play()
            .then(() => setPlaying(true))
            .catch(() => setPlaying(false));
        } else {
          vid.pause();
          setPlaying(false);
        }
      }
    }, DOUBLE_TAP_WINDOW_MS);
  };

  const handleImageElementClick = () => {
    if (thumbnailMode || !onDoubleClick) return;
    if (pointerMovedRef.current) {
      pointerMovedRef.current = false;
      return;
    }
    const now = Date.now();
    if (now - lastHeartTapAtRef.current <= HEART_CHAIN_WINDOW_MS) {
      triggerDoubleLike();
      return;
    }
    if (now - lastTapAtRef.current <= DOUBLE_TAP_WINDOW_MS) {
      triggerDoubleLike();
      return;
    }
    lastTapAtRef.current = now;
  };

  const handleMediaError = async () => {
    if (!triedCacheRef.current && mediaUrl) {
      triedCacheRef.current = true;
      const cached = await getCachedMediaUrl(mediaUrl);
      if (cached) {
        setEffectiveSrc(cached);
        setFailed(false);
        setBuffering(false);
        if (mediaUrl.startsWith('/api/media/')) {
          void restoreMissingMediaToServer(mediaUrl);
        }
        return;
      }
    }
    if (mediaUrl && autoRetryCountRef.current < 1) {
      autoRetryCountRef.current += 1;
      if (!thumbnailMode) setBuffering(true);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        const cleanUrl = mediaUrl.split('?')[0];
        setFailed(false);
        setEffectiveSrc(`${cleanUrl}?retry=${Date.now()}`);
      }, 850);
      return;
    }
    setBuffering(false);
    setPlaying(false);
    setFailed(true);
  };

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      pauseAllOtherVideos(vid);
      if (autoPlayVideo && !bypassModalLock) {
        claimActiveFeedVideo(feedCoordinatorKey);
      }
      void vid
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    } else {
      vid.pause();
      setPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = !vid.muted;
    mutedRef.current = vid.muted;
    setMuted(vid.muted);
  };

  const formatVideoTime = (sec: number) => {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const mins = Math.floor(total / 60);
    const rem = total % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  };

  const seekInlineBy = (e: React.MouseEvent, delta: number) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    restoredRef.current = true;
    const nextTime = Math.min(vid.duration, Math.max(0, vid.currentTime + delta));
    vid.currentTime = nextTime;
    saveVideoTime(resolvedKey, nextTime, true);
    setDurationSec(vid.duration);
    setProgress(Math.min(1, Math.max(0, nextTime / vid.duration)));
  };

  const scrubInlineTo = (clientX: number, barEl: HTMLElement) => {
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    const rect = barEl.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    restoredRef.current = true;
    setDurationSec(vid.duration);
    vid.currentTime = ratio * vid.duration;
    saveVideoTime(resolvedKey, vid.currentTime, true);
    setProgress(ratio);
  };

  if (failed || !effectiveSrc) {
    if (thumbnailMode && mediaType === 'video') {
      return (
        <div
          onDoubleClick={onDoubleClick}
          className={`w-full h-full bg-zinc-900 flex items-center justify-center ${className}`}
        >
          <Film className="w-6 h-6 text-zinc-500" />
        </div>
      );
    }
    return (
      <div
        onDoubleClick={onDoubleClick}
        className={`w-full h-full bg-gradient-to-br from-zinc-100 to-zinc-200 dark:from-zinc-900 dark:to-zinc-800 flex flex-col items-center justify-center gap-2 p-4 text-center ${className}`}
      >
        {mediaType === 'video' ? (
          <Film className="w-7 h-7 text-zinc-400 dark:text-zinc-500" />
        ) : (
          <ImageOff className="w-7 h-7 text-zinc-400 dark:text-zinc-500" />
        )}
        <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 max-w-[200px] truncate">
          {mediaType === 'video' ? 'Video faylı tapılmadı' : alt || 'Media yüklənmədi'}
        </p>
        {mediaType === 'video' && mediaUrl && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triedCacheRef.current = false;
              autoRetryCountRef.current = 0;
              setFailed(false);
              setBuffering(true);
              void getCachedMediaUrl(mediaUrl).then((cached) => {
                if (cached) {
                  setEffectiveSrc(cached);
                  setBuffering(false);
                  if (mediaUrl.startsWith('/api/media/')) {
                    void restoreMissingMediaToServer(mediaUrl);
                  }
                } else {
                  const cleanUrl = mediaUrl.split('#')[0].split('?')[0];
                  setEffectiveSrc(`${cleanUrl}?v=${Date.now()}`);
                }
              });
            }}
            className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Yenidən yoxla
          </button>
        )}
      </div>
    );
  }

  if (mediaType === 'video') {
    const videoSrcWithHint =
      thumbnailMode &&
      effectiveSrc &&
      !effectiveSrc.startsWith('blob:') &&
      !effectiveSrc.includes('#')
        ? `${effectiveSrc}#t=0.001`
        : effectiveSrc;

    return (
      <div
        ref={containerRef}
        className={`relative w-full h-full bg-zinc-950 overflow-hidden group transform-gpu touch-pan-y ${className}`}
        onPointerDown={handlePointerDownTrack}
        onPointerMove={handlePointerMoveTrack}
        onDoubleClick={thumbnailMode ? onDoubleClick : () => triggerDoubleLike(true)}
      >
        {thumbnailMode && !shouldLoadThumb ? (
          <div className="w-full h-full bg-zinc-900 flex items-center justify-center">
            <Film className="w-6 h-6 text-zinc-600" />
          </div>
        ) : (
        <video
          ref={videoRef}
          src={videoSrcWithHint}
          preload={thumbnailMode || autoPlayVideo ? 'auto' : 'metadata'}
          playsInline
          loop={loopVideo}
          muted={thumbnailMode || muted}
          autoPlay={false}
          onLoadStart={() => {
            if (!thumbnailMode) setBuffering(true);
          }}
          onWaiting={() => {
            if (!thumbnailMode) setBuffering(true);
          }}
          onLoadedData={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onLoadedMetadata={(e) => {
            const vid = e.currentTarget;
            vid.setAttribute('webkit-playsinline', 'true');
            if (Number.isFinite(vid.duration) && vid.duration > 0) {
              setDurationSec(vid.duration);
            }
            if (!restoredRef.current) {
              syncFromStore(vid);
            }
          }}
          onTimeUpdate={(e) => {
            const vid = e.currentTarget;
            if (!scrubbing && Number.isFinite(vid.duration) && vid.duration > 0) {
              if (durationSec === 0) setDurationSec(vid.duration);
              setProgress(Math.min(1, Math.max(0, vid.currentTime / vid.duration)));
            }
            if (restoredRef.current && !isVideoModalActive()) {
              saveVideoTime(resolvedKey, vid.currentTime);
            }
          }}
          onPlaying={() => {
            setPlaying(true);
            setBuffering(false);
          }}
          onPlay={(e) => {
            pauseAllOtherVideos(e.currentTarget);
            setPlaying(true);
          }}
          onPause={(e) => {
            setPlaying(false);
            setBuffering(false);
            if (restoredRef.current && !isVideoModalActive()) {
              saveVideoTime(resolvedKey, e.currentTarget.currentTime, true);
            }
          }}
          onEnded={() => {
            setPlaying(false);
            setBuffering(false);
            if (!loopVideo) {
              onVideoEnded?.();
            }
          }}
          onError={() => void handleMediaError()}
          onClick={handleVideoElementClick}
          className={`w-full h-full object-cover transform-gpu touch-pan-y ${thumbnailMode ? '' : 'cursor-pointer'} ${filterClass}`}
        />
        )}
        {!thumbnailMode && (
          <>
            {buffering && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                <div className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center shadow-lg">
                  <Loader2 className="w-5 h-5 text-white animate-spin" />
                </div>
              </div>
            )}

            <div
              className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 transition-opacity duration-150 ${
                playing || buffering ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => seekInlineBy(e, -10)}
                  aria-label="10 saniyə geri"
                  className="pointer-events-auto w-10 h-10 rounded-full bg-black/70 text-white flex flex-col items-center justify-center hover:bg-black/85 transition-transform active:scale-95 cursor-pointer shadow-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="text-[8px] font-bold leading-none mt-0.5 tabular-nums">10</span>
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    triggerDoubleLike();
                  }}
                  aria-label={playing ? 'Dayandır' : 'Oynat'}
                  className="pointer-events-auto w-14 h-14 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black/85 transition-transform active:scale-95 cursor-pointer shadow-lg"
                >
                  {playing ? (
                    <Pause className="w-6 h-6 fill-white" />
                  ) : (
                    <Play className="w-6 h-6 fill-white ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => seekInlineBy(e, 10)}
                  aria-label="10 saniyə irəli"
                  className="pointer-events-auto w-10 h-10 rounded-full bg-black/70 text-white flex flex-col items-center justify-center hover:bg-black/85 transition-transform active:scale-95 cursor-pointer shadow-lg"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span className="text-[8px] font-bold leading-none mt-0.5 tabular-nums">10</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleMute}
              onDoubleClick={(e) => e.stopPropagation()}
              aria-label={muted ? 'Səsi aç' : 'Səssiz et'}
              className={`absolute right-3 z-20 min-w-[36px] min-h-[36px] w-9 h-9 rounded-full bg-black/65 backdrop-blur-sm border border-white/15 text-white flex items-center justify-center hover:bg-black/85 active:scale-95 transition-all cursor-pointer shadow-lg ${
                durationSec > 0 ? 'bottom-10' : 'bottom-3'
              }`}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {durationSec > 0 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-0 z-20 px-2.5 pt-4 pb-1.5 bg-gradient-to-t from-black/75 to-transparent"
              >
                {scrubbing && (
                  <div className="pointer-events-none mb-1.5 mx-auto w-fit px-2 py-0.5 rounded-full bg-black/85 text-[10px] font-semibold text-white tabular-nums">
                    {formatVideoTime(progress * durationSec)} / {formatVideoTime(durationSec)}
                  </div>
                )}
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setScrubbing(true);
                    scrubInlineTo(e.clientX, e.currentTarget);
                  }}
                  onPointerMove={(e) => {
                    if (!scrubbing) return;
                    e.stopPropagation();
                    scrubInlineTo(e.clientX, e.currentTarget);
                  }}
                  onPointerUp={(e) => {
                    if (!scrubbing) return;
                    e.stopPropagation();
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    setScrubbing(false);
                  }}
                  onPointerCancel={() => {
                    setScrubbing(false);
                  }}
                  role="slider"
                  aria-label="Videonu irəli və ya geri çək"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress * 100)}
                  tabIndex={0}
                  className="py-1.5 cursor-pointer touch-none select-none"
                >
                  <div
                    className={`w-full rounded-full bg-white/30 ${
                      scrubbing ? 'h-2' : 'h-1'
                    } transition-all`}
                  >
                    <div
                      className="relative h-full rounded-full bg-white"
                      style={{ width: `${progress * 100}%` }}
                    >
                      <span
                        className={`absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 rounded-full bg-white shadow ${
                          scrubbing ? 'w-3 h-3 scale-100' : 'w-2 h-2 scale-0 group-hover:scale-100'
                        } transition-transform`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => void handleMediaError()}
      onPointerDown={handlePointerDownTrack}
      onPointerMove={handlePointerMoveTrack}
      onClick={handleImageElementClick}
      onDoubleClick={thumbnailMode ? onDoubleClick : () => triggerDoubleLike(true)}
      className={`w-full h-full object-cover select-none ${filterClass} ${className}`}
    />
  );
}
