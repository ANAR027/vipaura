const playbackTimes = new Map<string, number>();
const lastSavedAt = new Map<string, number>();
const modalListeners = new Set<(active: boolean) => void>();
let modalActiveCount = 0;

// TikTok/Instagram-style single active feed video coordinator
// Ensures only 1 feed video decodes/plays at a time while scrolling Home Feed
const feedVisibilityScores = new Map<string, number>();
const feedActiveListeners = new Set<(activeKey: string | null) => void>();
let activeFeedVideoKey: string | null = null;
let lastFeedRecomputeAt = 0;

function recomputeActiveFeedVideo(): void {
  let bestKey: string | null = null;
  let bestScore = 0.35; // Minimum 35% visibility required to play in feed

  for (const [key, score] of feedVisibilityScores.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestKey = key;
    }
  }

  // Gentle hysteresis so two equally centered videos do not rapidly ping-pong
  if (
    activeFeedVideoKey &&
    bestKey &&
    activeFeedVideoKey !== bestKey
  ) {
    const currentScore = feedVisibilityScores.get(activeFeedVideoKey) ?? 0;
    if (currentScore >= 0.42 && bestScore - currentScore < 0.1) {
      bestKey = activeFeedVideoKey;
    }
  }

  if (bestKey !== activeFeedVideoKey) {
    activeFeedVideoKey = bestKey;
    lastFeedRecomputeAt = Date.now();
    feedActiveListeners.forEach((fn) => fn(activeFeedVideoKey));
  }
}

// Global single-active-video guard across Feed, Reels, Modals, Stories, and DMs.
// Live WebRTC / camera preview videos opt out with data-allow-multi-play="true".
let globalVideoGuardInstalled = false;

export function pauseAllOtherVideos(except?: HTMLVideoElement | null): void {
  if (typeof document === 'undefined') return;
  const videos = document.querySelectorAll('video');
  videos.forEach((el) => {
    if (el === except) return;
    if (el.hasAttribute('data-allow-multi-play')) return;
    if (!el.paused) {
      try {
        el.pause();
      } catch {
        // Ignore pause errors on detached/resetting video elements
      }
    }
  });
}

export function pauseAllVideos(): void {
  pauseAllOtherVideos(null);
}

export function ensureGlobalSingleVideoCoordinator(): void {
  if (globalVideoGuardInstalled || typeof document === 'undefined') return;
  globalVideoGuardInstalled = true;
  document.addEventListener(
    'play',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLVideoElement)) return;
      if (target.hasAttribute('data-allow-multi-play')) return;
      pauseAllOtherVideos(target);
    },
    true
  );
}

export function claimActiveFeedVideo(instanceKey: string): void {
  if (!instanceKey) return;
  if (activeFeedVideoKey !== instanceKey) {
    activeFeedVideoKey = instanceKey;
    lastFeedRecomputeAt = Date.now();
    feedActiveListeners.forEach((fn) => fn(activeFeedVideoKey));
  }
}

export function reportFeedVideoVisibility(
  instanceKey: string,
  ratio: number
): void {
  if (!instanceKey) return;
  if (ratio <= 0.05) {
    feedVisibilityScores.delete(instanceKey);
  } else {
    feedVisibilityScores.set(instanceKey, ratio);
  }
  const now = Date.now();
  if (now - lastFeedRecomputeAt >= 16) {
    recomputeActiveFeedVideo();
  } else {
    window.requestAnimationFrame(recomputeActiveFeedVideo);
  }
}

export function unregisterFeedVideo(instanceKey: string): void {
  if (!instanceKey) return;
  if (feedVisibilityScores.delete(instanceKey) && activeFeedVideoKey === instanceKey) {
    recomputeActiveFeedVideo();
  }
}

export function getActiveFeedVideoKey(): string | null {
  return activeFeedVideoKey;
}

export function subscribeActiveFeedVideo(
  listener: (activeKey: string | null) => void
): () => void {
  feedActiveListeners.add(listener);
  return () => {
    feedActiveListeners.delete(listener);
  };
}

export function getPlaybackKey(postId?: string, mediaUrl?: string): string {
  if (postId) return `post:${postId}`;
  return mediaUrl ? `url:${mediaUrl}` : '';
}

export function saveVideoTime(key: string, timeSec: number, force = false): void {
  if (!key || !Number.isFinite(timeSec) || timeSec < 0) return;
  const now = Date.now();
  const prevSaved = lastSavedAt.get(key) ?? 0;
  if (!force && now - prevSaved < 600) {
    return;
  }
  lastSavedAt.set(key, now);
  playbackTimes.set(key, timeSec);
}

export function getVideoTime(key: string): number {
  if (!key) return 0;
  return playbackTimes.get(key) ?? 0;
}

export function isVideoModalActive(): boolean {
  return modalActiveCount > 0;
}

export function acquireVideoModalLock(): () => void {
  modalActiveCount += 1;
  if (modalActiveCount === 1) {
    pauseAllVideos();
    modalListeners.forEach((fn) => fn(true));
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    modalActiveCount = Math.max(0, modalActiveCount - 1);
    if (modalActiveCount === 0) {
      modalListeners.forEach((fn) => fn(false));
    }
  };
}

export function subscribeVideoModalLock(
  listener: (active: boolean) => void
): () => void {
  modalListeners.add(listener);
  return () => {
    modalListeners.delete(listener);
  };
}

const activeSnapAnimations = new WeakMap<
  HTMLElement,
  { rafId: number; prevSnapType: string }
>();

export function cancelFastSnapScroll(container: HTMLElement | null): void {
  if (!container) return;
  const active = activeSnapAnimations.get(container);
  if (active) {
    window.cancelAnimationFrame(active.rafId);
    container.style.scrollSnapType = active.prevSnapType;
    activeSnapAnimations.delete(container);
  }
}

export function fastSnapScrollTo(
  container: HTMLElement | null,
  targetTop: number,
  durationMs = 155
): void {
  if (!container) return;
  cancelFastSnapScroll(container);

  const clampedTop = Math.max(
    0,
    Math.min(targetTop, Math.max(0, container.scrollHeight - container.clientHeight))
  );
  const startTop = container.scrollTop;
  const delta = clampedTop - startTop;
  if (Math.abs(delta) < 2) {
    container.scrollTop = clampedTop;
    return;
  }

  const prevSnapType = container.style.scrollSnapType;
  container.style.scrollSnapType = 'none';
  const startTime = performance.now();

  const step = (now: number) => {
    const t = Math.min(1, (now - startTime) / durationMs);
    // Cubic ease-out for instant TikTok-like snap response
    const eased = 1 - Math.pow(1 - t, 3);
    container.scrollTop = startTop + delta * eased;
    if (t < 1) {
      const rafId = window.requestAnimationFrame(step);
      activeSnapAnimations.set(container, { rafId, prevSnapType });
    } else {
      container.scrollTop = clampedTop;
      container.style.scrollSnapType = prevSnapType;
      activeSnapAnimations.delete(container);
    }
  };

  const rafId = window.requestAnimationFrame(step);
  activeSnapAnimations.set(container, { rafId, prevSnapType });
}
