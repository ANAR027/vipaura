import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronRight,
  CirclePlay,
  Equal,
  Film,
  Heart,
  Info,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  MessageSquareWarning,
  Music2,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RefreshCw,
  Repeat2,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Smartphone,
  Trash2,
  Upload,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { submitSafetyReport } from '../lib/dmService';
import { recordExploreVideoWatch } from '../lib/exploreAlgorithm';
import { subscribePostComments, uploadMediaFile } from '../lib/forsajService';
import {
  getCachedMediaUrl,
  getInstantCachedUrlSync,
  notifyMediaRestored,
  prefetchVideoMedia,
  restoreMissingMediaToServer,
  subscribeMediaRestored,
} from '../lib/mediaCache';
import { BLUEPRINT_LIMITS, formatRelativeTimeAz, getFilterClass } from '../lib/validation';
import {
  ensureGlobalSingleVideoCoordinator,
  getPlaybackKey,
  getVideoTime,
  pauseAllOtherVideos,
  saveVideoTime,
} from '../lib/videoPlaybackState';
import type {
  AspectRatioOption,
  CommentReplyTarget,
  FilterPreset,
  Post,
  PostComment,
  SafetyReportReason,
  UserProfile,
} from '../types';
import {
  CommentThreadList,
  type CommentReplySelection,
} from './CommentThreadList';
import { UserAvatar } from './MediaRenderer';
import { useLivePresence } from '../lib/livePresenceContext';
import {
  canCommentOnPost,
  type PostPrivacySettingsUpdate,
} from '../lib/postPrivacy';
import { VIPAURA_LOGO_URL } from '../lib/videoWatermark';
import { PostPrivacySheet, PostVisibilityBadge } from './PostPrivacyControls';
import { RichTagText, TagAutocompletePopover } from './RichTagText';
import { buildVipAuraShareInfo, VideoShareSheet } from './VideoShareSheet';

export type ReelsFeedScope = 'all' | 'friends';

export interface ReelCreateTemplate {
  aspectRatio: AspectRatioOption;
  filterName: FilterPreset;
  caption: string;
  notice: string;
}

type MenuSubView =
  | 'main'
  | 'about'
  | 'audio'
  | 'remix'
  | 'playback'
  | 'why'
  | 'report';

interface ReelsVideoPlayerProps {
  post: Post;
  isActive?: boolean;
  shouldPreload?: boolean;
  shouldMountVideo?: boolean;
  isLiked: boolean;
  isSaved: boolean;
  isReposted?: boolean;
  isOwner: boolean;
  isFollowingAuthor: boolean;
  isInterested?: boolean;
  currentUserId?: string;
  canInteract: boolean;
  scope?: ReelsFeedScope;
  friendAvatars?: UserProfile[];
  creators?: UserProfile[];
  onScopeChange?: (scope: ReelsFeedScope) => void;
  onBack: () => void;
  onToggleLike: (post: Post) => void;
  onViewLikers?: (post: Post) => void;
  onToggleBookmark: (post: Post) => void;
  onToggleRepost?: (post: Post) => void;
  onToggleFollow: (targetUid: string) => void;
  onToggleInterested?: (post: Post) => void;
  onHidePost?: (post: Post) => void;
  onAddComment: (
    post: Post,
    text: string,
    replyTo?: CommentReplyTarget
  ) => Promise<void>;
  onDeletePost: (post: Post) => Promise<void>;
  onUpdatePostPrivacy?: (
    postId: string,
    settings: PostPrivacySettingsUpdate
  ) => Promise<void>;
  onSelectAuthor: (authorId: string) => void;
  onSelectHashtag?: (tag: string) => void;
  onSelectUsername?: (username: string) => void;
  onSendToFriend?: (target: UserProfile, post: Post) => Promise<void>;
  onAddToStory?: (post: Post) => Promise<void>;
  onOpenCreateVideo?: () => void;
  onOpenUserSearch?: () => void;
  onCreateFromReel?: (template: ReelCreateTemplate) => void;
  onRequireAuth: () => void;
}

export function ReelsVideoPlayer({
  post,
  isActive = true,
  shouldPreload = true,
  shouldMountVideo = true,
  isLiked,
  isSaved,
  isReposted,
  isOwner,
  isFollowingAuthor,
  isInterested = false,
  currentUserId,
  canInteract,
  scope = 'all',
  friendAvatars = [],
  creators = [],
  onScopeChange,
  onBack,
  onToggleLike,
  onViewLikers,
  onToggleBookmark,
  onToggleRepost,
  onToggleFollow,
  onToggleInterested,
  onHidePost,
  onAddComment,
  onDeletePost,
  onUpdatePostPrivacy,
  onSelectAuthor,
  onSelectHashtag,
  onSelectUsername,
  onSendToFriend,
  onAddToStory,
  onOpenCreateVideo,
  onOpenUserSearch,
  onCreateFromReel,
  onRequireAuth,
}: ReelsVideoPlayerProps) {
  const { liveByHostId, promptOpenLiveForAvatar } = useLivePresence();
  const authorLiveStream = liveByHostId.get(post.authorId);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const lastTapAtRef = useRef<number>(0);
  const lastHeartTapAtRef = useRef<number>(0);
  const lastDoubleLikeAtRef = useRef<number>(0);
  const holdSpeedTimerRef = useRef<number | null>(null);
  const speedBoostActiveRef = useRef<boolean>(false);
  const suppressNextTapRef = useRef<boolean>(false);
  const suppressResetTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const pointerMovedRef = useRef<boolean>(false);
  const heartBurstTimersRef = useRef<Set<number>>(new Set());
  const heartBurstSeqRef = useRef<number>(0);
  const userMutedRef = useRef<boolean | null>(null);
  const userPausedRef = useRef<boolean>(false);
  const pendingRestoreRef = useRef<number>(0);
  const restoredRef = useRef<boolean>(false);
  const triedCacheRef = useRef<boolean>(false);
  const autoRetryCountRef = useRef<number>(0);
  const autoRetryTimerRef = useRef<number | null>(null);
  const postRef = useRef(post);
  postRef.current = post;
  const currentUserIdRef = useRef(currentUserId);
  currentUserIdRef.current = currentUserId;
  const playbackKey = getPlaybackKey(post.id, post.mediaUrl);

  const [videoSrc, setVideoSrc] = useState(
    () => getInstantCachedUrlSync(post.mediaUrl) || post.mediaUrl
  );
  const [mediaFailed, setMediaFailed] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [failedFriendAvatars, setFailedFriendAvatars] = useState<Record<string, boolean>>({});
  const [restoringMedia, setRestoringMedia] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState(0);
  const [restoreError, setRestoreError] = useState('');
  const [playing, setPlaying] = useState(isActive);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loopVideo, setLoopVideo] = useState(true);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  const [progress, setProgress] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [captionExpanded, setCaptionExpanded] = useState(false);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommentReplySelection | null>(null);
  const [autoExpandParentId, setAutoExpandParentId] = useState<string | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const sheetCommentInputRef = useRef<HTMLInputElement | null>(null);

  const [reposted, setReposted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`forsaj_repost_${post.id}`) === '1';
    } catch {
      return false;
    }
  });
  const [audioSaved, setAudioSaved] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`forsaj_saved_audio_${post.authorId}`) === '1';
    } catch {
      return false;
    }
  });
  const [localInterested, setLocalInterested] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('forsaj_interested_reels');
      const arr: string[] = raw ? JSON.parse(raw) : [];
      return arr.includes(post.id);
    } catch {
      return false;
    }
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<MenuSubView>('main');
  const [reportReason, setReportReason] = useState<SafetyReportReason>('inappropriate');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [confirmDeletePost, setConfirmDeletePost] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const [toastMsg, setToastMsg] = useState('');
  const [speedBoostActive, setSpeedBoostActive] = useState(false);
  const [heartBursts, setHeartBursts] = useState<
    Array<{ id: number; x: number; y: number; rotate: number }>
  >([]);

  const effectiveInterested = isInterested || localInterested;
  const commentsAllowed = canCommentOnPost(post);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 2200);
  };

  const applyPendingRestore = (vid: HTMLVideoElement) => {
    if (restoredRef.current) return;
    const target = pendingRestoreRef.current;
    if (target > 0.15) {
      if (Number.isFinite(vid.duration) && vid.duration > 0) {
        const clamped = Math.min(target, Math.max(0, vid.duration - 0.25));
        vid.currentTime = clamped;
        setProgress(clamped / vid.duration);
        restoredRef.current = true;
      } else if (vid.readyState >= 1) {
        vid.currentTime = target;
        restoredRef.current = true;
      }
    } else {
      restoredRef.current = true;
    }
  };

  useEffect(() => {
    if (autoRetryTimerRef.current) {
      window.clearTimeout(autoRetryTimerRef.current);
      autoRetryTimerRef.current = null;
    }
    const instant = getInstantCachedUrlSync(post.mediaUrl);
    setVideoSrc(instant || post.mediaUrl);
    setMediaFailed(false);
    setBuffering(false);
    setRestoringMedia(false);
    setRestoreProgress(0);
    setRestoreError('');
    setComments([]);
    setCommentsOpen(false);
    setMenuOpen(false);
    setConfirmDeletePost(false);
    setMenuView('main');
    setShareOpen(false);
    setCaptionExpanded(false);
    setIsLandscape(false);
    setProgress(0);
    setCommentText('');
    setReplyTarget(null);
    setAutoExpandParentId(null);
    setReportDetails('');
    setSentCount(0);
    triedCacheRef.current = false;
    autoRetryCountRef.current = 0;
    try {
      if (isReposted === undefined) {
        setReposted(localStorage.getItem(`forsaj_repost_${post.id}`) === '1');
      }
      setAudioSaved(localStorage.getItem(`forsaj_saved_audio_${post.authorId}`) === '1');
      const raw = localStorage.getItem('forsaj_interested_reels');
      const arr: string[] = raw ? JSON.parse(raw) : [];
      setLocalInterested(arr.includes(post.id));
    } catch {
      if (isReposted === undefined) setReposted(false);
      setAudioSaved(false);
      setLocalInterested(false);
    }
  }, [post.id, post.mediaUrl, post.authorId, isReposted]);

  useEffect(() => {
    if (isReposted !== undefined) {
      setReposted(isReposted);
    }
  }, [isReposted]);

  useEffect(() => {
    if (!post.mediaUrl || (!isActive && !shouldPreload)) return;
    if (getInstantCachedUrlSync(post.mediaUrl)) return;
    let cancelled = false;
    const ctrl = new AbortController();

    void getCachedMediaUrl(post.mediaUrl).then((cached) => {
      if (cancelled) return;
      if (cached) {
        const vid = videoRef.current;
        if (!vid || vid.paused || vid.readyState < 2) {
          setVideoSrc(cached);
          setMediaFailed(false);
        }
      } else {
        void prefetchVideoMedia(post.mediaUrl, {
          priority: isActive ? 'high' : 'low',
          signal: ctrl.signal,
        });
      }
    });

    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [post.mediaUrl, isActive, shouldPreload]);

  useEffect(() => {
    if (!post.mediaUrl) return;
    const cleanTarget = post.mediaUrl.split('?')[0];
    return subscribeMediaRestored((restoredUrl) => {
      if (restoredUrl === cleanTarget) {
        triedCacheRef.current = false;
        setMediaFailed(false);
        setRestoreError('');
        setVideoSrc(`${cleanTarget}?v=${Date.now()}`);
      }
    });
  }, [post.mediaUrl]);

  useEffect(() => {
    ensureGlobalSingleVideoCoordinator();
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || mediaFailed) return;
    let cancelled = false;
    if (isActive) {
      userPausedRef.current = false;
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      restoredRef.current = false;
      pendingRestoreRef.current = getVideoTime(playbackKey);
      pauseAllOtherVideos(vid);

      const startPlay = async () => {
        if (cancelled || userPausedRef.current) return;
        if (vid.readyState >= 1) {
          applyPendingRestore(vid);
        }
        vid.playbackRate = playbackRate;
        const preferMuted = userMutedRef.current === true;
        try {
          vid.muted = preferMuted;
          setMuted(preferMuted);
          pauseAllOtherVideos(vid);
          await vid.play();
          if (cancelled || userPausedRef.current) {
            vid.pause();
            return;
          }
          setPlaying(true);
          setControlsVisible(false);
        } catch {
          if (cancelled || userPausedRef.current) return;
          try {
            vid.muted = true;
            setMuted(true);
            pauseAllOtherVideos(vid);
            await vid.play();
            if (cancelled || userPausedRef.current) {
              vid.pause();
              return;
            }
            setPlaying(true);
            setControlsVisible(false);
          } catch {
            if (!cancelled) {
              setPlaying(false);
              setControlsVisible(false);
            }
          }
        }
        if (!cancelled && vid.readyState >= 1) {
          applyPendingRestore(vid);
        }
      };
      void startPlay();
    } else {
      userPausedRef.current = false;
      if (restoredRef.current && vid.currentTime > 0) {
        saveVideoTime(playbackKey, vid.currentTime);
        if (Number.isFinite(vid.duration) && vid.duration > 0) {
          recordExploreVideoWatch(
            postRef.current,
            vid.currentTime,
            vid.duration,
            currentUserIdRef.current
          );
        }
      }
      vid.pause();
      setPlaying(false);
    }

    return () => {
      cancelled = true;
      vid.pause();
      if (restoredRef.current && vid.currentTime > 0) {
        saveVideoTime(playbackKey, vid.currentTime);
        if (Number.isFinite(vid.duration) && vid.duration > 0) {
          recordExploreVideoWatch(
            postRef.current,
            vid.currentTime,
            vid.duration,
            currentUserIdRef.current
          );
        }
      }
    };
  }, [isActive, videoSrc, mediaFailed, playbackKey, playbackRate]);

  useEffect(() => {
    if (!commentsOpen || !canInteract || post.isDemo) {
      return;
    }
    const unsub = subscribePostComments(post.id, setComments);
    return unsub;
  }, [commentsOpen, canInteract, post.id, post.isDemo]);

  useEffect(() => {
    if (!menuOpen && !shareOpen && !commentsOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      if (menuOpen) {
        setMenuOpen(false);
        setMenuView('main');
      } else if (shareOpen) {
        setShareOpen(false);
      } else if (commentsOpen) {
        setCommentsOpen(false);
      }
    };
    window.addEventListener('keydown', handleEscape, true);
    return () => window.removeEventListener('keydown', handleEscape, true);
  }, [menuOpen, shareOpen, commentsOpen]);

  const seekBySecondsRef = useRef<(delta: number) => void>(() => {});

  useEffect(() => {
    if (!isActive) return;
    const handleSeekKeys = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        menuOpen ||
        shareOpen ||
        commentsOpen
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBySecondsRef.current(5);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBySecondsRef.current(-5);
      }
    };
    window.addEventListener('keydown', handleSeekKeys);
    return () => window.removeEventListener('keydown', handleSeekKeys);
  }, [isActive, menuOpen, shareOpen, commentsOpen]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
      if (holdSpeedTimerRef.current) window.clearTimeout(holdSpeedTimerRef.current);
      if (suppressResetTimerRef.current) window.clearTimeout(suppressResetTimerRef.current);
      heartBurstTimersRef.current.forEach((id) => window.clearTimeout(id));
      heartBurstTimersRef.current.clear();
      if (autoRetryTimerRef.current) window.clearTimeout(autoRetryTimerRef.current);
    };
  }, []);

  const flashControls = (keepVisible: boolean, durationMs = 2400) => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (!keepVisible) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, durationMs);
    }
  };

  const handleVideoError = async () => {
    if (!triedCacheRef.current && post.mediaUrl) {
      triedCacheRef.current = true;
      const cached = await getCachedMediaUrl(post.mediaUrl);
      if (cached) {
        setVideoSrc(cached);
        setMediaFailed(false);
        setBuffering(false);
        if (post.mediaUrl.startsWith('/api/media/')) {
          void restoreMissingMediaToServer(post.mediaUrl);
        }
        return;
      }
    }
    if (post.mediaUrl && autoRetryCountRef.current < 1) {
      autoRetryCountRef.current += 1;
      setBuffering(true);
      if (autoRetryTimerRef.current) window.clearTimeout(autoRetryTimerRef.current);
      autoRetryTimerRef.current = window.setTimeout(() => {
        autoRetryTimerRef.current = null;
        const cleanUrl = postRef.current.mediaUrl.split('?')[0];
        setMediaFailed(false);
        setVideoSrc(`${cleanUrl}?retry=${Date.now()}`);
      }, 900);
      return;
    }
    setBuffering(false);
    setPlaying(false);
    setMediaFailed(true);
  };

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|m4v|webm|mov|ogv|mkv|3gp)$/i.test(file.name);
    if (!isVideo) {
      setRestoreError('Zəhmət olmasa yalnız video faylı seçin.');
      return;
    }

    const cleanMediaUrl = post.mediaUrl.split('?')[0];
    const targetFilename = cleanMediaUrl.startsWith('/api/media/')
      ? cleanMediaUrl.slice('/api/media/'.length)
      : undefined;

    setRestoreError('');
    setRestoringMedia(true);
    setRestoreProgress(0);

    try {
      await uploadMediaFile(file, setRestoreProgress, {
        targetFilename,
      });
      triedCacheRef.current = false;
      setMediaFailed(false);
      setVideoSrc(`${cleanMediaUrl}?v=${Date.now()}`);
      notifyMediaRestored(cleanMediaUrl);
      showToast('Video uğurla bərpa edildi');
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'Video bərpa edilərkən xəta baş verdi.'
      );
    } finally {
      setRestoringMedia(false);
    }
  };

  const togglePlayPause = () => {
    if (mediaFailed) return;
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      userPausedRef.current = false;
      pauseAllOtherVideos(vid);
      void vid
        .play()
        .then(() => {
          setPlaying(true);
          flashControls(false);
        })
        .catch(() => {
          setPlaying(false);
          flashControls(true);
        });
    } else {
      userPausedRef.current = true;
      vid.pause();
      setPlaying(false);
      flashControls(true);
    }
  };

  const DOUBLE_TAP_WINDOW_MS = 280;
  const HEART_CHAIN_WINDOW_MS = 500;
  const LONG_PRESS_MS = 360;

  const armSuppressNextTap = () => {
    suppressNextTapRef.current = true;
    if (suppressResetTimerRef.current) {
      window.clearTimeout(suppressResetTimerRef.current);
    }
    suppressResetTimerRef.current = window.setTimeout(() => {
      suppressResetTimerRef.current = null;
      suppressNextTapRef.current = false;
    }, 450);
  };

  const triggerHeartBurstAt = (clientX: number, clientY: number, container: HTMLElement) => {
    const rect = container.getBoundingClientRect();
    const x = Math.max(28, Math.min(rect.width - 28, clientX - rect.left));
    const y = Math.max(28, Math.min(rect.height - 28, clientY - rect.top));
    const rotate = Math.round((Math.random() - 0.5) * 32);
    heartBurstSeqRef.current += 1;
    const burstId = Date.now() * 100 + (heartBurstSeqRef.current % 100);
    setHeartBursts((prev) => [...prev.slice(-7), { id: burstId, x, y, rotate }]);
    const timerId = window.setTimeout(() => {
      heartBurstTimersRef.current.delete(timerId);
      setHeartBursts((prev) => prev.filter((item) => item.id !== burstId));
    }, 720);
    heartBurstTimersRef.current.add(timerId);
  };

  const triggerDoubleTapLike = (
    clientX: number,
    clientY: number,
    container: HTMLElement,
    fromNativeDblClick = false
  ) => {
    const now = Date.now();
    if (fromNativeDblClick && now - lastDoubleLikeAtRef.current < 380) {
      return;
    }
    lastDoubleLikeAtRef.current = now;
    lastHeartTapAtRef.current = now;
    lastTapAtRef.current = 0;
    if (tapTimerRef.current) {
      window.clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
    }
    triggerHeartBurstAt(clientX, clientY, container);
    if (!isLiked) {
      if (canInteract) {
        onToggleLike(post);
      } else {
        onRequireAuth();
      }
    }
  };

  const handleVideoSurfaceTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mediaFailed) return;
    if (pointerMovedRef.current) {
      pointerMovedRef.current = false;
      return;
    }
    if (suppressNextTapRef.current) {
      suppressNextTapRef.current = false;
      if (suppressResetTimerRef.current) {
        window.clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = null;
      }
      return;
    }
    const now = Date.now();
    const container = e.currentTarget;
    const { clientX, clientY } = e;

    // TikTok multi-tap heart chain: rapid 3rd/4th/5th... taps keep spawning hearts without pausing
    if (now - lastHeartTapAtRef.current <= HEART_CHAIN_WINDOW_MS) {
      triggerDoubleTapLike(clientX, clientY, container);
      return;
    }

    // Second tap within the unified double-tap window triggers like + heart burst
    if (now - lastTapAtRef.current <= DOUBLE_TAP_WINDOW_MS) {
      triggerDoubleTapLike(clientX, clientY, container);
      return;
    }

    lastTapAtRef.current = now;
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = window.setTimeout(() => {
      tapTimerRef.current = null;
      const vid = videoRef.current;
      const willResume = Boolean(vid && vid.paused);
      togglePlayPause();
      if (willResume) {
        flashControls(false, 750);
      }
    }, DOUBLE_TAP_WINDOW_MS);
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mediaFailed) return;
    triggerDoubleTapLike(e.clientX, e.clientY, e.currentTarget, true);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mediaFailed) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const container = e.currentTarget;
    const rect = container.getBoundingClientRect();
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const isEdgeHold = relX <= 0.25 || relX >= 0.75;

    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    pointerMovedRef.current = false;
    if (holdSpeedTimerRef.current) window.clearTimeout(holdSpeedTimerRef.current);
    holdSpeedTimerRef.current = window.setTimeout(() => {
      holdSpeedTimerRef.current = null;
      if (pointerMovedRef.current) return;
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      armSuppressNextTap();

      if (isEdgeHold) {
        const vid = videoRef.current;
        if (!vid || vid.paused) return;
        speedBoostActiveRef.current = true;
        vid.playbackRate = 2;
        setSpeedBoostActive(true);
      } else {
        // TikTok center long-press opens the video options sheet
        setMenuView('main');
        setMenuOpen(true);
      }
    }, LONG_PRESS_MS);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      pointerMovedRef.current = true;
      if (holdSpeedTimerRef.current) {
        window.clearTimeout(holdSpeedTimerRef.current);
        holdSpeedTimerRef.current = null;
      }
    }
  };

  const stopHoldSpeed = () => {
    pointerStartRef.current = null;
    if (holdSpeedTimerRef.current) {
      window.clearTimeout(holdSpeedTimerRef.current);
      holdSpeedTimerRef.current = null;
    }
    if (speedBoostActiveRef.current) {
      speedBoostActiveRef.current = false;
      const vid = videoRef.current;
      if (vid) vid.playbackRate = playbackRate;
      setSpeedBoostActive(false);
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid) return;
    const nextMuted = !vid.muted;
    vid.muted = nextMuted;
    userMutedRef.current = nextMuted;
    setMuted(nextMuted);
    flashControls(!playing);
  };

  const handleTogglePlayBtn = (e: React.MouseEvent) => {
    e.stopPropagation();
    togglePlayPause();
  };

  const formatTimeLabel = (sec: number) => {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const mins = Math.floor(total / 60);
    const rem = total % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  };

  const seekBySeconds = (delta: number) => {
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    restoredRef.current = true;
    const nextTime = Math.min(vid.duration, Math.max(0, vid.currentTime + delta));
    vid.currentTime = nextTime;
    saveVideoTime(playbackKey, nextTime);
    setDurationSec(vid.duration);
    setProgress(Math.min(1, Math.max(0, nextTime / vid.duration)));
    flashControls(vid.paused);
    showToast(delta > 0 ? `+${delta} san` : `${delta} san`);
  };
  seekBySecondsRef.current = seekBySeconds;

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid || !vid.duration) return;
    if (!restoredRef.current || scrubbing) return;
    setDurationSec(vid.duration);
    saveVideoTime(playbackKey, vid.currentTime);
    setProgress(Math.min(1, Math.max(0, vid.currentTime / vid.duration)));
  };

  const scrubToClientX = (clientX: number, barEl: HTMLElement) => {
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    const rect = barEl.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    restoredRef.current = true;
    setDurationSec(vid.duration);
    vid.currentTime = ratio * vid.duration;
    saveVideoTime(playbackKey, vid.currentTime);
    setProgress(ratio);
  };

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    scrubToClientX(e.clientX, e.currentTarget);
  };

  const handleScrubPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    e.stopPropagation();
    scrubToClientX(e.clientX, e.currentTarget);
  };

  const handleScrubPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setScrubbing(false);
  };

  const handleToggleRepost = () => {
    if (!canInteract) {
      onRequireAuth();
      return;
    }
    const next = !(isReposted !== undefined ? isReposted : reposted);
    setReposted(next);
    if (onToggleRepost) {
      onToggleRepost(post);
    } else {
      try {
        localStorage.setItem(`forsaj_repost_${post.id}`, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
    }
    showToast(next ? 'Yenidən paylaşıldı (Profil → Repost)' : 'Yenidən paylaşım geri alındı');
  };

  const handleCopyLink = async () => {
    const { combinedCopyText } = buildVipAuraShareInfo(post);
    try {
      await navigator.clipboard.writeText(combinedCopyText);
      showToast('VipAura linki kopyalandı');
    } catch {
      showToast('Link kopyalanmadı');
    }
    setShareOpen(false);
    setMenuOpen(false);
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canInteract) {
      onRequireAuth();
      return;
    }
    if (!commentText.trim() || submittingComment || post.isDemo) return;
    setSubmittingComment(true);
    const activeReply = replyTarget;
    try {
      await onAddComment(
        post,
        commentText,
        activeReply
          ? {
              parentCommentId: activeReply.parentCommentId,
              replyToUsername: activeReply.replyToUsername,
            }
          : undefined
      );
      setCommentText('');
      if (activeReply) {
        setAutoExpandParentId(activeReply.parentCommentId);
        setReplyTarget(null);
        showToast('Cavab əlavə edildi');
      } else {
        showToast('Şərh əlavə edildi');
      }
    } catch {
      showToast('Şərh göndərilərkən xəta baş verdi');
    } finally {
      setSubmittingComment(false);
    }
  };

  const filterClass = getFilterClass(post.filterName);
  const showOverlayButtons = (!playing && !buffering) || controlsVisible;
  const repostCount = (reposted ? 1 : 0);
  const saveCount = isSaved ? 1 : 0;
  const audioLineMatch = post.caption.match(/🎵\s*([^\n]+)/);
  const reelAudioLabel = audioLineMatch
    ? audioLineMatch[1].trim()
    : `Orijinal səs · ${post.authorUsername}`;

  return (
    <div className="relative w-full h-full bg-black text-white flex flex-col overflow-hidden select-none touch-pan-y">
      {/* Video Stage */}
      <div
        onClick={handleVideoSurfaceTap}
        onDoubleClick={handleStageDoubleClick}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={stopHoldSpeed}
        onPointerCancel={stopHoldSpeed}
        onPointerLeave={stopHoldSpeed}
        className="relative flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden cursor-pointer group touch-pan-y"
      >
        {!mediaFailed && shouldMountVideo && (
          <video
            ref={videoRef}
            src={videoSrc}
            playsInline
            loop={loopVideo}
            muted={muted}
            autoPlay={isActive}
            preload={isActive || shouldPreload ? 'auto' : 'metadata'}
            onLoadStart={() => {
              if (isActive) setBuffering(true);
            }}
            onWaiting={() => {
              if (isActive) setBuffering(true);
            }}
            onLoadedData={(e) => {
              setBuffering(false);
              const v = e.currentTarget;
              if (isActive && !userPausedRef.current && v.paused && !mediaFailed) {
                pauseAllOtherVideos(v);
                void v.play().catch(() => {
                  v.muted = true;
                  setMuted(true);
                  void v.play().catch(() => {});
                });
              }
            }}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              v.setAttribute('webkit-playsinline', 'true');
              if (v.videoWidth && v.videoHeight) {
                setIsLandscape(v.videoWidth > v.videoHeight);
              }
              if (Number.isFinite(v.duration) && v.duration > 0) {
                setDurationSec(v.duration);
              }
              applyPendingRestore(v);
            }}
            onCanPlay={(e) => {
              setBuffering(false);
              const v = e.currentTarget;
              applyPendingRestore(v);
              if (isActive && !userPausedRef.current && v.paused && !mediaFailed) {
                pauseAllOtherVideos(v);
                void v.play().catch(() => {
                  v.muted = true;
                  setMuted(true);
                  void v.play().catch(() => {});
                });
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
              if (restoredRef.current) {
                saveVideoTime(playbackKey, e.currentTarget.currentTime, true);
              }
            }}
            onTimeUpdate={handleTimeUpdate}
            onError={() => void handleVideoError()}
            className={`w-full h-full transform-gpu ${isLandscape ? 'object-contain' : 'object-cover'} ${filterClass}`}
          />
        )}

        {isActive && buffering && !mediaFailed && !restoringMedia && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center shadow-lg">
              <Loader2 className="w-6 h-6 text-white animate-spin" />
            </div>
          </div>
        )}

        {mediaFailed && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-30 mx-6 w-full max-w-xs rounded-2xl border border-white/15 bg-zinc-900/95 p-5 text-center shadow-2xl space-y-3.5"
          >
            <div className="w-12 h-12 rounded-2xl bg-zinc-800 border border-white/10 mx-auto flex items-center justify-center">
              <Film className="w-6 h-6 text-zinc-300" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white">Video faylı tapılmadı</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isOwner && !post.isDemo
                  ? 'Bu video faylı hazırda serverdə və ya bu cihazın keşində tapılmadı. Öz cihazınızdan eyni videonu yenidən seçərək paylaşımı dərhal bərpa edə bilərsiniz.'
                  : `Bu video faylı serverdə və bu cihazın keşində tapılmadı. Paylaşım sahibi (@${post.authorUsername}) öz hesabından videonu bərpa etdikdə avtomatik görünəcək.`}
              </p>
            </div>

            {restoreError && (
              <p className="text-xs text-rose-400 bg-rose-950/50 border border-rose-800/60 rounded-xl px-3 py-2">
                {restoreError}
              </p>
            )}

            {restoringMedia && (
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-all duration-150"
                    style={{ width: `${restoreProgress}%` }}
                  />
                </div>
                <p className="text-[11px] font-semibold text-zinc-300 tabular-nums">
                  Bərpa edilir: {restoreProgress}%
                </p>
              </div>
            )}

            <div className="flex flex-col gap-2">
              {isOwner && !post.isDemo && post.mediaUrl.startsWith('/api/media/') && (
                <>
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept="video/*,.mp4,.m4v,.mov,.webm,.mkv,.3gp"
                    onChange={handleRestoreFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={restoringMedia}
                    onClick={() => restoreInputRef.current?.click()}
                    className="w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    {restoringMedia ? 'Yüklənir...' : 'Videonu yenidən yüklə (bərpa et)'}
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={restoringMedia}
                onClick={() => {
                  triedCacheRef.current = false;
                  autoRetryCountRef.current = 0;
                  setRestoreError('');
                  setMediaFailed(false);
                  setBuffering(true);
                  void getCachedMediaUrl(post.mediaUrl).then((cached) => {
                    if (cached) {
                      setVideoSrc(cached);
                      setBuffering(false);
                      if (post.mediaUrl.startsWith('/api/media/')) {
                        void restoreMissingMediaToServer(post.mediaUrl);
                      }
                      return;
                    }
                    const cleanUrl = post.mediaUrl.split('#')[0].split('?')[0];
                    setVideoSrc(`${cleanUrl}?v=${Date.now()}`);
                  });
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Yenidən yoxla
              </button>

              {isOwner && !post.isDemo && (
                <button
                  type="button"
                  disabled={restoringMedia}
                  onClick={() => void onDeletePost(post)}
                  className="w-full py-2.5 px-3 rounded-xl bg-zinc-800/70 hover:bg-rose-950/60 border border-white/10 hover:border-rose-800/60 text-xs font-semibold text-rose-400 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Paylaşımı sil
                </button>
              )}
            </div>
          </div>
        )}

        {/* Top Scrim + Navigation Header */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-20 px-4 pt-3.5 pb-10 bg-gradient-to-b from-black/75 via-black/30 to-transparent flex items-center justify-between gap-2 touch-pan-y"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (videoRef.current && restoredRef.current) {
                saveVideoTime(playbackKey, videoRef.current.currentTime);
              }
              onBack();
            }}
            aria-label="Geri"
            className="pointer-events-auto min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto flex items-center gap-4"
          >
            <button
              type="button"
              onClick={() => onScopeChange?.('all')}
              className={`text-base font-bold tracking-tight transition-opacity whitespace-nowrap cursor-pointer ${
                scope === 'all' ? 'text-white opacity-100' : 'text-white/65 hover:text-white'
              }`}
            >
              Reels
            </button>

            <button
              type="button"
              onClick={() => onScopeChange?.('friends')}
              className={`flex items-center gap-1.5 text-base font-bold tracking-tight transition-opacity whitespace-nowrap cursor-pointer ${
                scope === 'friends' ? 'text-white opacity-100' : 'text-white/65 hover:text-white'
              }`}
            >
              <span>Dostlar</span>
              {friendAvatars.length > 0 && (
                <span className="flex items-center -space-x-2 ml-0.5">
                  {friendAvatars.slice(0, 3).map((friend) => (
                    <span
                      key={friend.uid}
                      className="w-6 h-6 rounded-full ring-[1.5px] ring-black overflow-hidden bg-zinc-800 inline-flex items-center justify-center text-[10px] font-bold"
                    >
                      {friend.avatarUrl && !failedFriendAvatars[friend.uid] ? (
                        <img
                          src={friend.avatarUrl}
                          alt={friend.username}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedFriendAvatars((prev) =>
                              prev[friend.uid] ? prev : { ...prev, [friend.uid]: true }
                            )
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={VIPAURA_LOGO_URL}
                          alt={friend.username || 'VipAura'}
                          className="w-full h-full object-cover bg-zinc-950"
                        />
                      )}
                    </span>
                  ))}
                </span>
              )}
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto min-w-[44px] flex items-center justify-end gap-0.5 -mr-2 shrink-0"
          >
            {onOpenUserSearch && (
              <button
                type="button"
                onClick={onOpenUserSearch}
                aria-label="İstifadəçi axtar"
                title="İstifadəçi axtar"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <Search className="w-5 h-5" />
              </button>
            )}
            {onOpenCreateVideo && (
              <button
                type="button"
                onClick={canInteract ? onOpenCreateVideo : onRequireAuth}
                aria-label="Video yüklə"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <Plus className="w-6 h-6" />
              </button>
            )}
          </div>
        </div>

        {/* Center Compact Stacked Sound + Seek -10s / Play / +10s Overlay */}
        {!mediaFailed && (
          <div
            className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 transition-opacity duration-200 ${
              showOverlayButtons ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Səsi aç' : 'Səssiz et'}
              className="pointer-events-auto w-7 h-7 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 transition-transform active:scale-95 cursor-pointer shadow-md"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  seekBySeconds(-10);
                }}
                aria-label="10 saniyə geri"
                className="pointer-events-auto w-8 h-8 rounded-full bg-black/55 backdrop-blur-md text-white flex flex-col items-center justify-center hover:bg-black/80 transition-transform active:scale-95 cursor-pointer shadow-md"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="text-[7px] font-bold leading-none tabular-nums">10</span>
              </button>
              <button
                type="button"
                onClick={handleTogglePlayBtn}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  const stage = e.currentTarget.closest('.group') as HTMLElement | null;
                  if (stage) triggerDoubleTapLike(e.clientX, e.clientY, stage);
                }}
                aria-label={playing ? 'Dayandır' : 'Oynat'}
                className="pointer-events-auto w-10 h-10 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 transition-transform active:scale-95 cursor-pointer shadow-md"
              >
                {playing ? (
                  <Pause className="w-4 h-4 fill-white" />
                ) : (
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  seekBySeconds(10);
                }}
                aria-label="10 saniyə irəli"
                className="pointer-events-auto w-8 h-8 rounded-full bg-black/55 backdrop-blur-md text-white flex flex-col items-center justify-center hover:bg-black/80 transition-transform active:scale-95 cursor-pointer shadow-md"
              >
                <RotateCw className="w-3 h-3" />
                <span className="text-[7px] font-bold leading-none tabular-nums">10</span>
              </button>
            </div>
          </div>
        )}

        {/* Quick Compact Mute/Unmute Indicator when video plays muted */}
        {!mediaFailed && isActive && muted && playing && !showOverlayButtons && (
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label="Səsi aç"
            className="absolute top-11 right-2.5 z-20 w-7 h-7 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:bg-black/80 active:scale-95 transition-all cursor-pointer shadow-md"
          >
            <VolumeX className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Double-tap / Multi-tap TikTok ❤️ Bursts */}
        {heartBursts.map((burst) => (
          <div
            key={burst.id}
            style={
              {
                left: burst.x,
                top: burst.y,
                '--heart-rot': `${burst.rotate}deg`,
              } as React.CSSProperties
            }
            className="pointer-events-none absolute z-30 animate-tiktok-tap-heart"
          >
            <Heart className="w-20 h-20 text-rose-500 fill-rose-500 drop-shadow-2xl" />
          </div>
        ))}

        {/* Hold-to-2x Speed Badge */}
        {speedBoostActive && (
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-black/80 border border-white/15 backdrop-blur-sm text-xs font-bold text-white shadow-lg">
            2x sürət ⏩
          </div>
        )}

        {/* Toast Feedback */}
        {toastMsg && !speedBoostActive && (
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-xl bg-black/80 backdrop-blur-sm text-xs font-medium text-white shadow-lg">
            {toastMsg}
          </div>
        )}

        {/* Bottom Scrim + Author Info (Left) + Vertical Action Stack (Right) */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4 pb-3 pt-20 bg-gradient-to-t from-black/90 via-black/45 to-transparent flex items-end justify-between gap-3 touch-pan-y"
        >
          {/* Left: Author, Follow button, Caption, Likers */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto min-w-0 flex-1 space-y-2 pb-1"
          >
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (authorLiveStream) {
                      promptOpenLiveForAvatar(authorLiveStream, () =>
                        onSelectAuthor(post.authorId)
                      );
                      return;
                    }
                    onSelectAuthor(post.authorId);
                  }}
                  aria-label={authorLiveStream ? 'Canlını aç' : post.authorUsername}
                  className="shrink-0 cursor-pointer"
                >
                  <UserAvatar
                    src={post.authorAvatarUrl}
                    name={post.authorDisplayName}
                    size="sm"
                    hasStoryRing
                    isLive={Boolean(authorLiveStream)}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectAuthor(post.authorId)}
                  className="text-sm font-bold text-white truncate max-w-[165px] cursor-pointer hover:underline"
                >
                  {post.authorUsername}
                </button>
              </div>

              <PostVisibilityBadge visibility={post.visibility} dark compact />

              {!isOwner && !post.isDemo && (
                <button
                  type="button"
                  onClick={() =>
                    canInteract ? onToggleFollow(post.authorId) : onRequireAuth()
                  }
                  className={`px-3 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isFollowingAuthor
                      ? 'border-white/40 bg-white/15 text-white'
                      : 'border-white/75 text-white hover:bg-white/15'
                  }`}
                >
                  {isFollowingAuthor ? 'İzlənilir' : 'İzlə'}
                </button>
              )}
            </div>

            {post.caption && (
              <div className="text-xs sm:text-sm text-white/95 leading-snug">
                <p className={captionExpanded ? '' : 'line-clamp-2'}>
                  <RichTagText
                    text={post.caption}
                    creators={creators}
                    darkOverlay
                    onSelectHashtag={onSelectHashtag}
                    onSelectAuthor={onSelectAuthor}
                    onSelectUsername={onSelectUsername}
                  />
                </p>
                {post.caption.length > 75 && (
                  <button
                    type="button"
                    onClick={() => setCaptionExpanded((v) => !v)}
                    className="text-xs text-white/65 hover:text-white font-medium mt-0.5 cursor-pointer"
                  >
                    {captionExpanded ? 'gizlət' : '... davamı'}
                  </button>
                )}
              </div>
            )}

            {post.likesCount > 0 && (
              isOwner && onViewLikers ? (
                <button
                  type="button"
                  onClick={() => onViewLikers(post)}
                  className="inline-flex items-center gap-2 text-xs text-white/90 hover:text-white bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-full transition-colors cursor-pointer max-w-full"
                >
                  <UserAvatar
                    src={post.authorAvatarUrl}
                    name={post.authorDisplayName}
                    size="xs"
                  />
                  <span className="truncate">
                    <span className="font-semibold text-white tabular-nums">
                      {post.likesCount} nəfər
                    </span>{' '}
                    bəyəndi · <span className="underline">Kimlər?</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 text-white/80" />
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs text-white/80">
                  <UserAvatar
                    src={post.authorAvatarUrl}
                    name={post.authorDisplayName}
                    size="xs"
                  />
                  <span className="truncate">
                    <span className="font-semibold text-white">{post.authorUsername}</span>{' '}
                    və <span className="font-semibold text-white tabular-nums">{post.likesCount}</span> nəfər bəyəndi
                  </span>
                </div>
              )
            )}

            <button
              type="button"
              onClick={() => {
                setMenuView('audio');
                setMenuOpen(true);
              }}
              className="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-full bg-black/45 border border-white/15 backdrop-blur-sm text-[11px] font-medium text-white/95 hover:bg-black/65 transition-colors cursor-pointer"
            >
              <Music2 className="w-3 h-3 shrink-0 text-white" />
              <span className="truncate">{reelAudioLabel}</span>
            </button>
          </div>

          {/* Right: Vertical Action Stack in exact order */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto flex flex-col items-center gap-2.5 shrink-0 text-white"
          >
            {/* 1. Like */}
            <button
              type="button"
              onClick={() => (canInteract ? onToggleLike(post) : onRequireAuth())}
              aria-label="Bəyən"
              className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
            >
              <Heart
                className={`w-7 h-7 drop-shadow ${
                  isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'
                }`}
              />
              <span className="text-xs font-semibold tabular-nums drop-shadow">
                {post.likesCount}
              </span>
            </button>

            {/* 2. Comment */}
            <button
              type="button"
              onClick={() => setCommentsOpen(true)}
              aria-label="Şərhlər"
              className="relative min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
            >
              <div className="relative">
                <MessageCircle className="w-7 h-7 drop-shadow" />
                {!commentsAllowed && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-zinc-900 border border-white/40 flex items-center justify-center">
                    <Lock className="w-2 h-2 text-rose-400" />
                  </span>
                )}
              </div>
              <span className="text-xs font-semibold tabular-nums drop-shadow">
                {post.commentsCount}
              </span>
            </button>

            {/* 3. Repost */}
            <button
              type="button"
              onClick={handleToggleRepost}
              aria-label="Yenidən paylaş"
              className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
            >
              <Repeat2
                className={`w-7 h-7 drop-shadow ${
                  reposted ? 'text-emerald-400' : 'text-white'
                }`}
              />
              <span className="text-xs font-semibold tabular-nums drop-shadow">
                {repostCount}
              </span>
            </button>

            {/* 4. Share / Send */}
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Göndər"
              className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
            >
              <Send className="w-6 h-6 drop-shadow" />
              <span className="text-xs font-semibold tabular-nums drop-shadow">
                {sentCount}
              </span>
            </button>

            {/* 5. Bookmark */}
            <button
              type="button"
              onClick={() =>
                canInteract ? onToggleBookmark(post) : onRequireAuth()
              }
              aria-label="Yadda saxla"
              className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
            >
              <Bookmark
                className={`w-7 h-7 drop-shadow ${
                  isSaved ? 'text-white fill-white' : 'text-white'
                }`}
              />
              <span className="text-xs font-semibold tabular-nums drop-shadow">
                {saveCount}
              </span>
            </button>

            {/* 6. More / Menu (=) */}
            <button
              type="button"
              onClick={() => {
                setMenuView('main');
                setMenuOpen(true);
              }}
              aria-label="Menyu"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
            >
              <Equal className="w-7 h-7 drop-shadow" />
            </button>

            {/* 7. Spinning Audio Disc */}
            <button
              type="button"
              onClick={() => {
                setMenuView('audio');
                setMenuOpen(true);
              }}
              aria-label="Orijinal səs"
              className="w-8 h-8 rounded-lg border-2 border-white/85 overflow-hidden bg-zinc-900 flex items-center justify-center cursor-pointer shadow-lg"
            >
              {post.authorAvatarUrl ? (
                <img
                  src={post.authorAvatarUrl}
                  alt={post.authorUsername}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover ${playing ? 'animate-spin' : ''}`}
                  style={{ animationDuration: '6s' }}
                />
              ) : (
                <Music2 className="w-4 h-4 text-white" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Touch-Draggable Video Scrubber Bar (iOS & Android) */}
      <div className="relative bg-zinc-950 shrink-0 pb-[env(safe-area-inset-bottom)]">
        {(scrubbing || (!playing && durationSec > 0)) && durationSec > 0 && (
          <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-full bg-black/85 border border-white/15 text-[11px] font-semibold text-white tabular-nums shadow-lg whitespace-nowrap">
            {formatTimeLabel(progress * durationSec)} / {formatTimeLabel(durationSec)}
          </div>
        )}
        <div
          onPointerDown={handleScrubPointerDown}
          onPointerMove={handleScrubPointerMove}
          onPointerUp={handleScrubPointerEnd}
          onPointerCancel={handleScrubPointerEnd}
          onClick={(e) => e.stopPropagation()}
          role="slider"
          aria-label="Videonu irəli və ya geri çək"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          tabIndex={0}
          className="relative py-2 cursor-pointer touch-none select-none group/scrub"
        >
          <div
            className={`w-full bg-white/20 overflow-visible transition-all ${
              scrubbing ? 'h-2' : 'h-1 group-hover/scrub:h-1.5'
            }`}
          >
            <div
              className="relative h-full bg-white transition-[width] duration-75"
              style={{ width: `${progress * 100}%` }}
            >
              <span
                className={`absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 rounded-full bg-white shadow-md transition-transform ${
                  scrubbing
                    ? 'w-3.5 h-3.5 scale-100'
                    : 'w-2.5 h-2.5 scale-0 group-hover/scrub:scale-100'
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Comments Bottom Sheet */}
      {commentsOpen && (
        <div
          data-no-reel-swipe="true"
          onClick={() => setCommentsOpen(false)}
          className="absolute inset-0 z-40 bg-black/55 backdrop-blur-[2px] flex items-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[75%] bg-zinc-900 border-t border-zinc-800 rounded-t-3xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
          >
            <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto mt-2.5 shrink-0" />
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-white">
                Şərhlər ({Math.max(post.commentsCount, comments.length)})
              </h3>
              <button
                type="button"
                onClick={() => setCommentsOpen(false)}
                aria-label="Bağla"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <CommentThreadList
                postId={post.id}
                postAuthorId={post.authorId}
                comments={comments}
                creators={creators}
                currentUserId={currentUserId}
                canInteract={canInteract}
                isDemo={post.isDemo}
                dark
                autoExpandParentId={autoExpandParentId}
                demoText="Nümunə paylaşımlarda şərhlər yalnız yeni paylaşılan videolarda aktivdir."
                onReply={(sel) => {
                  setReplyTarget(sel);
                  window.setTimeout(() => {
                    sheetCommentInputRef.current?.focus();
                  }, 20);
                }}
                onSelectAuthor={(uid) => {
                  setCommentsOpen(false);
                  onSelectAuthor(uid);
                }}
                onSelectHashtag={(tag) => {
                  setCommentsOpen(false);
                  onSelectHashtag?.(tag);
                }}
                onSelectUsername={(uname) => {
                  setCommentsOpen(false);
                  onSelectUsername?.(uname);
                }}
                onRequireAuth={onRequireAuth}
                onErrorToast={showToast}
              />
            </div>

            {!post.isDemo && (
              commentsAllowed || isOwner ? (
                <div className="border-t border-zinc-800 bg-zinc-950/90 shrink-0">
                  {!commentsAllowed && isOwner && (
                    <div className="px-4 pt-2 flex items-center justify-between gap-2 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        Şərhlər başqaları üçün bağlıdır
                      </span>
                      {onUpdatePostPrivacy && (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdatePostPrivacy(post.id, {
                              visibility: post.visibility || 'public',
                              allowComments: true,
                              allowDownload: post.allowDownload !== false,
                            })
                          }
                          className="text-sky-400 hover:underline font-semibold shrink-0 cursor-pointer"
                        >
                          Şərhləri aç
                        </button>
                      )}
                    </div>
                  )}
                  {replyTarget && (
                    <div className="px-4 pt-2 flex items-center justify-between gap-2 text-xs text-zinc-400">
                      <span className="truncate">
                        <span className="text-zinc-200 font-semibold">
                          @{replyTarget.targetAuthorUsername}
                        </span>{' '}
                        şərhinə cavab
                      </span>
                      <button
                        type="button"
                        onClick={() => setReplyTarget(null)}
                        className="text-zinc-400 hover:text-white font-semibold shrink-0 cursor-pointer"
                      >
                        Ləğv et
                      </button>
                    </div>
                  )}
                  <form
                    onSubmit={handleCommentSubmit}
                    className="relative px-3.5 py-2.5 flex items-center gap-2"
                  >
                    <TagAutocompletePopover
                      value={commentText}
                      onChange={setCommentText}
                      creators={creators}
                      currentUserId={currentUserId}
                      dark
                      position="top"
                    />
                    <input
                      ref={sheetCommentInputRef}
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      maxLength={BLUEPRINT_LIMITS.COMMENT_MAX}
                      placeholder={
                        !canInteract
                          ? 'Daxil olub şərh yazın'
                          : replyTarget
                            ? `@${replyTarget.targetAuthorUsername} şərhinə cavab yaz...`
                            : 'Şərh əlavə et... (@ və ya #)'
                      }
                      onFocus={() => {
                        if (!canInteract) onRequireAuth();
                      }}
                      className="flex-1 px-4 py-2.5 rounded-2xl bg-zinc-800 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/30"
                    />
                    {commentText.trim() && (
                      <button
                        type="submit"
                        disabled={submittingComment}
                        aria-label="Şərhi göndər"
                        className="min-w-[44px] min-h-[44px] rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    )}
                  </form>
                </div>
              ) : (
                <div className="border-t border-zinc-800 bg-zinc-950/90 px-4 py-3 flex items-center justify-center gap-2 text-xs text-zinc-400 shrink-0">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Bu videoda şərhlər bağlanıb</span>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Share Bottom Sheet */}
      {shareOpen && (
        <div data-no-reel-swipe="true" className="contents">
          <VideoShareSheet
            post={post}
            canInteract={canInteract}
            creators={creators}
            currentUserId={currentUserId}
            onClose={() => setShareOpen(false)}
            onSendToFriend={
              onSendToFriend
                ? async (target, sharedPost) => {
                    await onSendToFriend(target, sharedPost);
                    setSentCount((c) => c + 1);
                  }
                : undefined
            }
            onAddToStory={onAddToStory}
            onOpenPrivacy={
              isOwner && !post.isDemo && onUpdatePostPrivacy
                ? () => setPrivacyOpen(true)
                : undefined
            }
            onRequireAuth={onRequireAuth}
            onToast={showToast}
          />
        </div>
      )}

      {/* Menu (=) Bottom Sheet — Instagram Style */}
      {menuOpen && (
        <div
          data-no-reel-swipe="true"
          onClick={() => {
            setMenuOpen(false);
            setMenuView('main');
            setConfirmDeletePost(false);
          }}
          className="absolute inset-0 z-40 bg-black/55 backdrop-blur-[2px] flex items-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[82%] bg-zinc-900 border-t border-white/10 rounded-t-3xl flex flex-col overflow-hidden text-white shadow-2xl pb-[env(safe-area-inset-bottom)]"
          >
            <div className="w-10 h-1 rounded-full bg-zinc-600 mx-auto mt-2.5 mb-1 shrink-0" />

            {menuView !== 'main' && (
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setMenuView('main')}
                  aria-label="Geri"
                  className="min-w-[36px] min-h-[36px] -ml-1 rounded-full flex items-center justify-center text-zinc-300 hover:bg-white/10 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <span className="text-sm font-bold text-white truncate">
                  {menuView === 'about' && 'Bu Reels videosu haqqında'}
                  {menuView === 'audio' && 'Orijinal səs'}
                  {menuView === 'remix' && 'Remiks və sekans'}
                  {menuView === 'playback' && 'Oynatma parametrləri'}
                  {menuView === 'why' && 'Bu paylaşımı niyə görürsən?'}
                  {menuView === 'report' && 'Şikayət et'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setMenuView('main');
                    setConfirmDeletePost(false);
                  }}
                  aria-label="Bağla"
                  className="min-w-[36px] min-h-[36px] -mr-1 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            )}

            <div className="overflow-y-auto flex-1">
              {menuView === 'main' && (
                <div className="pb-3">
                  {/* Owner-only Privacy Settings Row */}
                  {isOwner && !post.isDemo && onUpdatePostPrivacy && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setMenuView('main');
                          setPrivacyOpen(true);
                        }}
                        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                            <Lock className="w-4 h-4 text-rose-400" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[15px] font-semibold text-white">
                              Məxfilik parametrləri
                            </div>
                            <div className="text-xs text-zinc-400 truncate">
                              Görünmə · Şərhlər · Yükləmə icazəsi
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-zinc-400 shrink-0" />
                      </button>
                      <div className="h-px bg-white/10 mx-0" />
                    </>
                  )}

                  {/* 1. Header: Bu Reels videosu haqqında > */}
                  <button
                    type="button"
                    onClick={() => setMenuView('about')}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-white">
                        Bu Reels videosu haqqında
                      </div>
                      <div className="text-xs text-zinc-400 mt-0.5 truncate">
                        {post.isDemo ? 'Demo məzmunu' : 'Orijinal məzmun'} · {post.aspectRatio} · MP4
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-zinc-400 shrink-0" />
                  </button>

                  <div className="h-px bg-white/10 mx-0" />

                  {/* 2. Section: Orijinal ses, Remiks ve sekans, Referans olaraq istifade et */}
                  <div className="py-1.5">
                    <button
                      type="button"
                      onClick={() => setMenuView('audio')}
                      className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg overflow-hidden bg-zinc-800 border border-white/15 shrink-0 flex items-center justify-center">
                        {post.authorAvatarUrl ? (
                          <img
                            src={post.authorAvatarUrl}
                            alt={post.authorUsername}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Music2 className="w-4 h-4 text-zinc-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-medium text-white truncate">
                          Orijinal səs · {post.authorUsername}
                        </div>
                        <div className="text-xs text-zinc-400">
                          Səs{audioSaved ? ' · Yadda saxlanılıb' : ''}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMenuView('remix')}
                      className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center shrink-0">
                        <RefreshCw className="w-5 h-5 text-white" />
                      </div>
                      <span className="text-[15px] font-medium text-white">
                        Remiks və sekans
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setMenuView('main');
                        if (!canInteract) {
                          onRequireAuth();
                          return;
                        }
                        if (onCreateFromReel) {
                          onCreateFromReel({
                            aspectRatio: post.aspectRatio,
                            filterName: post.filterName,
                            caption: `Referans: @${post.authorUsername} `,
                            notice: `Referans şablonu tətbiq edildi: ${post.aspectRatio} · ${post.filterName} filtri`,
                          });
                        } else if (onOpenCreateVideo) {
                          onOpenCreateVideo();
                        }
                      }}
                      className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center shrink-0">
                        <Smartphone className="w-5 h-5 text-white" />
                      </div>
                      <span className="text-[15px] font-medium text-white">
                        Referans olaraq istifadə et
                      </span>
                    </button>
                  </div>

                  <div className="h-px bg-white/10" />

                  {/* 3. Section: Oynatma */}
                  <div className="py-1.5">
                    <button
                      type="button"
                      onClick={() => setMenuView('playback')}
                      className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-8 h-8 flex items-center justify-center shrink-0">
                          <CirclePlay className="w-5 h-5 text-white" />
                        </div>
                        <span className="text-[15px] font-medium text-white">
                          Oynatma
                        </span>
                      </div>
                      <span className="text-xs text-zinc-400 tabular-nums">
                        {playbackRate}x{muted ? ' · Səssiz' : ''}
                      </span>
                    </button>
                  </div>

                  <div className="h-px bg-white/10" />

                  {/* 4. Section: Why, Interested, Not Interested, Report */}
                  <div className="py-1.5">
                    <button
                      type="button"
                      onClick={() => setMenuView('why')}
                      className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center shrink-0">
                        <Info className="w-5 h-5 text-white" />
                      </div>
                      <span className="text-[15px] font-medium text-white">
                        Bu paylaşımı niyə görürsən?
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !effectiveInterested;
                        setLocalInterested(next);
                        try {
                          const raw = localStorage.getItem('forsaj_interested_reels');
                          const arr: string[] = raw ? JSON.parse(raw) : [];
                          const updated = next
                            ? Array.from(new Set([...arr, post.id]))
                            : arr.filter((id) => id !== post.id);
                          localStorage.setItem('forsaj_interested_reels', JSON.stringify(updated));
                        } catch {
                          // ignore storage errors
                        }
                        onToggleInterested?.(post);
                        setMenuOpen(false);
                        setMenuView('main');
                        showToast(
                          next
                            ? 'Maraqlanıram qeyd edildi — oxşar videolar artırılacaq'
                            : 'Maraqlanma seçimi ləğv edildi'
                        );
                      }}
                      className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-8 h-8 flex items-center justify-center shrink-0">
                          <CheckCircle2
                            className={`w-5 h-5 ${
                              effectiveInterested ? 'text-emerald-400' : 'text-white'
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[15px] font-medium ${
                            effectiveInterested ? 'text-emerald-400' : 'text-white'
                          }`}
                        >
                          Maraqlanıram
                        </span>
                      </div>
                      {effectiveInterested && (
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        try {
                          const raw = localStorage.getItem('forsaj_hidden_reels');
                          const arr: string[] = raw ? JSON.parse(raw) : [];
                          localStorage.setItem(
                            'forsaj_hidden_reels',
                            JSON.stringify(Array.from(new Set([...arr, post.id])))
                          );
                        } catch {
                          // ignore storage errors
                        }
                        setMenuOpen(false);
                        setMenuView('main');
                        if (onHidePost) {
                          onHidePost(post);
                        } else {
                          showToast('Bu video maraq siyahınızdan gizlədildi');
                        }
                      }}
                      className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-white/5 active:bg-white/10 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center shrink-0">
                        <XCircle className="w-5 h-5 text-white" />
                      </div>
                      <span className="text-[15px] font-medium text-white">
                        Maraqlanmıram
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMenuView('report')}
                      className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-rose-950/30 active:bg-rose-950/50 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center shrink-0">
                        <MessageSquareWarning className="w-5 h-5 text-rose-500" />
                      </div>
                      <span className="text-[15px] font-semibold text-rose-500">
                        Şikayət et
                      </span>
                    </button>

                    {isOwner && !post.isDemo && (
                      <>
                        <div className="h-px bg-white/10 my-1.5" />
                        {confirmDeletePost ? (
                          <div className="mx-4 my-1.5 rounded-2xl border border-rose-500/40 bg-rose-950/45 p-3.5 space-y-2.5">
                            <div className="text-xs font-semibold text-rose-100">
                              Bu video həmişəlik silinsin?
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={deletingPost}
                                onClick={() => setConfirmDeletePost(false)}
                                className="min-h-[38px] rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                              >
                                Ləğv et
                              </button>
                              <button
                                type="button"
                                disabled={deletingPost}
                                onClick={async () => {
                                  if (deletingPost) return;
                                  setDeletingPost(true);
                                  try {
                                    await onDeletePost(post);
                                    setConfirmDeletePost(false);
                                    setMenuOpen(false);
                                    setMenuView('main');
                                  } catch {
                                    showToast('Video silinərkən xəta baş verdi');
                                  } finally {
                                    setDeletingPost(false);
                                  }
                                }}
                                className="min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {deletingPost ? 'Silinir...' : 'Bəli, sil'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={deletingPost}
                            onClick={() => setConfirmDeletePost(true)}
                            className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-rose-950/35 active:bg-rose-950/55 disabled:opacity-50 text-left transition-colors cursor-pointer"
                          >
                            <div className="w-8 h-8 flex items-center justify-center shrink-0">
                              <Trash2 className="w-5 h-5 text-rose-500" />
                            </div>
                            <span className="text-[15px] font-semibold text-rose-500">
                              Videonu sil
                            </span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Subview: About this Reels video */}
              {menuView === 'about' && (
                <div className="p-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      src={post.authorAvatarUrl}
                      name={post.authorDisplayName}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-white truncate">
                        {post.authorDisplayName}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        @{post.authorUsername} · {formatRelativeTimeAz(post.createdAtMs)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setMenuView('main');
                        onSelectAuthor(post.authorId);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white cursor-pointer"
                    >
                      Profilə bax
                    </button>
                  </div>

                  <div className="rounded-2xl bg-zinc-800/70 border border-white/10 p-3.5 space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-400">Format və nisbət</span>
                      <span className="font-semibold text-white">MP4 · {post.aspectRatio}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-400">Filtr</span>
                      <span className="font-semibold text-white">{post.filterName}</span>
                    </div>
                    {post.location && (
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-400">Məkan</span>
                        <span className="font-semibold text-white truncate">{post.location}</span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-400">Aktivlik</span>
                      <span className="font-semibold text-white tabular-nums">
                        {post.likesCount} bəyənmə · {post.commentsCount} şərh
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Link2 className="w-4 h-4" />
                    Video linkini kopyala
                  </button>

                  {isOwner && !post.isDemo && (
                    <button
                      type="button"
                      disabled={deletingPost}
                      onClick={async () => {
                        if (deletingPost) return;
                        setDeletingPost(true);
                        try {
                          await onDeletePost(post);
                          setMenuOpen(false);
                          setMenuView('main');
                        } catch {
                          showToast('Video silinərkən xəta baş verdi');
                        } finally {
                          setDeletingPost(false);
                        }
                      }}
                      className="w-full py-2.5 rounded-xl bg-rose-950/40 hover:bg-rose-950/60 border border-rose-800/60 disabled:opacity-50 text-sm font-semibold text-rose-400 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      {deletingPost ? 'Silinir...' : 'Videonu sil'}
                    </button>
                  )}
                </div>
              )}

              {/* Subview: Original Sound */}
              {menuView === 'audio' && (
                <div className="p-5 space-y-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-2xl overflow-hidden bg-zinc-800 border border-white/15 shrink-0 flex items-center justify-center">
                      {post.authorAvatarUrl ? (
                        <img
                          src={post.authorAvatarUrl}
                          alt={post.authorUsername}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music2 className="w-6 h-6 text-zinc-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-white truncate">
                        Orijinal səs · {post.authorUsername}
                      </div>
                      <div className="text-xs text-zinc-400 mt-0.5">
                        VipAura Audio · {post.authorDisplayName}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const vid = videoRef.current;
                        if (vid) {
                          const nextMuted = !vid.muted;
                          vid.muted = nextMuted;
                          userMutedRef.current = nextMuted;
                          setMuted(nextMuted);
                        }
                      }}
                      className="py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {muted ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                      {muted ? 'Səsi aç' : 'Səssiz et'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !audioSaved;
                        setAudioSaved(next);
                        try {
                          localStorage.setItem(`forsaj_saved_audio_${post.authorId}`, next ? '1' : '0');
                        } catch {
                          // ignore storage errors
                        }
                        showToast(next ? 'Səs yadda saxlanıldı' : 'Səs saxlananlardan çıxarıldı');
                      }}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                        audioSaved
                          ? 'bg-emerald-600 text-white'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-white'
                      }`}
                    >
                      <Bookmark className={`w-4 h-4 ${audioSaved ? 'fill-white' : ''}`} />
                      {audioSaved ? 'Yadda saxlanılıb' : 'Səsi yadda saxla'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuView('main');
                      if (!canInteract) {
                        onRequireAuth();
                        return;
                      }
                      if (onCreateFromReel) {
                        onCreateFromReel({
                          aspectRatio: '9:16',
                          filterName: 'Normal',
                          caption: `🎵 Orijinal səs: @${post.authorUsername} `,
                          notice: `Seçilmiş səs: Orijinal səs · @${post.authorUsername}`,
                        });
                      } else if (onOpenCreateVideo) {
                        onOpenCreateVideo();
                      }
                    }}
                    className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Music2 className="w-4 h-4" />
                    Bu səs ilə video yarat
                  </button>
                </div>
              )}

              {/* Subview: Remix & Sequence */}
              {menuView === 'remix' && (
                <div className="p-5 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuView('main');
                      if (!canInteract) {
                        onRequireAuth();
                        return;
                      }
                      if (onCreateFromReel) {
                        onCreateFromReel({
                          aspectRatio: '9:16',
                          filterName: post.filterName,
                          caption: `Remiks (@${post.authorUsername}): `,
                          notice: `@${post.authorUsername} videosu ilə Remiks rejimi`,
                        });
                      } else if (onOpenCreateVideo) {
                        onOpenCreateVideo();
                      }
                    }}
                    className="w-full px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-left flex items-center gap-3 cursor-pointer"
                  >
                    <RefreshCw className="w-5 h-5 text-rose-400 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-white">Bu video ilə Remiks et</div>
                      <div className="text-xs text-zinc-400">Öz videonu yan-yana reaksiya kimi paylaş</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuView('main');
                      if (!canInteract) {
                        onRequireAuth();
                        return;
                      }
                      if (onCreateFromReel) {
                        onCreateFromReel({
                          aspectRatio: '9:16',
                          filterName: 'Normal',
                          caption: `Sekans (@${post.authorUsername}): `,
                          notice: `@${post.authorUsername} videosunun davamı (Sekans)`,
                        });
                      } else if (onOpenCreateVideo) {
                        onOpenCreateVideo();
                      }
                    }}
                    className="w-full px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-left flex items-center gap-3 cursor-pointer"
                  >
                    <CirclePlay className="w-5 h-5 text-sky-400 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-white">Sekans yarat</div>
                      <div className="text-xs text-zinc-400">Orijinal videonun ardınca öz davamını əlavə et</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleToggleRepost();
                      setMenuOpen(false);
                      setMenuView('main');
                    }}
                    className="w-full px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-left flex items-center gap-3 cursor-pointer"
                  >
                    <Repeat2 className={`w-5 h-5 shrink-0 ${reposted ? 'text-emerald-400' : 'text-zinc-300'}`} />
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {reposted ? 'Yenidən paylaşımı geri al' : 'Yenidən paylaş (Repost)'}
                      </div>
                      <div className="text-xs text-zinc-400">Profilində və lentdə yenidən paylaş</div>
                    </div>
                  </button>
                </div>
              )}

              {/* Subview: Playback Controls */}
              {menuView === 'playback' && (
                <div className="p-5 space-y-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                      Oynatma sürəti
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => {
                            setPlaybackRate(rate);
                            if (videoRef.current) {
                              videoRef.current.playbackRate = rate;
                            }
                            showToast(`Sürət: ${rate}x`);
                          }}
                          className={`py-2 rounded-xl text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                            playbackRate === rate
                              ? 'bg-rose-600 text-white'
                              : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !loopVideo;
                        setLoopVideo(next);
                        if (videoRef.current) videoRef.current.loop = next;
                        showToast(next ? 'Avtomatik təkrar aktivdir' : 'Avtomatik təkrar söndürüldü');
                      }}
                      className="w-full px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-between text-sm font-medium cursor-pointer"
                    >
                      <span>Avtomatik təkrar (Loop)</span>
                      <span className={`text-xs font-bold ${loopVideo ? 'text-emerald-400' : 'text-zinc-400'}`}>
                        {loopVideo ? 'Aktiv' : 'Bağlı'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const vid = videoRef.current;
                        if (vid) {
                          const nextMuted = !vid.muted;
                          vid.muted = nextMuted;
                          userMutedRef.current = nextMuted;
                          setMuted(nextMuted);
                        }
                      }}
                      className="w-full px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-between text-sm font-medium cursor-pointer"
                    >
                      <span>Video səsi</span>
                      <span className={`text-xs font-bold ${!muted ? 'text-emerald-400' : 'text-zinc-400'}`}>
                        {!muted ? 'Açıq' : 'Səssiz'}
                      </span>
                    </button>

                    {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const vid = videoRef.current;
                            if (vid && document.pictureInPictureEnabled) {
                              if (document.pictureInPictureElement) {
                                await document.exitPictureInPicture();
                              } else {
                                await vid.requestPictureInPicture();
                              }
                              setMenuOpen(false);
                              setMenuView('main');
                            }
                          } catch {
                            showToast('Bu brauzerdə Kiçik Pəncərə (PiP) dəstəklənmir');
                          }
                        }}
                        className="w-full px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-between text-sm font-medium cursor-pointer"
                      >
                        <span>Kiçik pəncərədə izlə (PiP)</span>
                        <PictureInPicture2 className="w-4 h-4 text-zinc-300" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Subview: Why you're seeing this post */}
              {menuView === 'why' && (
                <div className="p-5 space-y-4">
                  <div className="rounded-2xl bg-zinc-800/70 border border-white/10 p-4 space-y-2.5 text-sm text-zinc-200 leading-relaxed">
                    <div className="flex items-center gap-2 text-white font-semibold">
                      <Info className="w-4 h-4 text-sky-400 shrink-0" />
                      Tövsiyə səbəbi
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {isOwner
                        ? 'Bu video öz VipAura hesabınızdan paylaşılıb.'
                        : isFollowingAuthor
                          ? `@${post.authorUsername} hesabını izlədiyiniz üçün bu paylaşım sizin Reels lentinizdə göstərilir.`
                          : `Bu video VipAura Reels bölməsindəki populyarlığına (${post.likesCount} bəyənmə) və ${post.aspectRatio} video formatındakı maraqlarınıza əsasən sizə tövsiyə edilib.`}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {!isOwner && !post.isDemo && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!canInteract) {
                            onRequireAuth();
                            return;
                          }
                          onToggleFollow(post.authorId);
                        }}
                        className="py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white cursor-pointer"
                      >
                        {isFollowingAuthor ? 'İzləməyi dayandır' : 'Müəllifi izlə'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setMenuView('main');
                        onSelectAuthor(post.authorId);
                      }}
                      className="py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserIcon className="w-3.5 h-3.5" />
                      Profilə bax
                    </button>
                  </div>
                </div>
              )}

              {/* Subview: Report */}
              {menuView === 'report' && (
                <div className="p-5 space-y-3.5">
                  <p className="text-xs text-zinc-400">
                    Bu Reels videosunu niyə şikayət etdiyinizi seçin:
                  </p>
                  <div className="space-y-1.5">
                    {(
                      [
                        { id: 'spam', label: 'Spam və ya aldadıcı məzmun' },
                        { id: 'harassment', label: 'Təhqir və ya narahatçılıq' },
                        { id: 'scam', label: 'Dələduzluq və ya saxta məlumat' },
                        { id: 'inappropriate', label: 'Uyğunsuz və ya zərərli məzmun' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setReportReason(opt.id)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-xs font-medium flex items-center justify-between cursor-pointer ${
                          reportReason === opt.id
                            ? 'border-rose-500 bg-rose-950/30 text-white'
                            : 'border-white/10 bg-zinc-800/70 text-zinc-300'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {reportReason === opt.id && <Check className="w-4 h-4 text-rose-400" />}
                      </button>
                    ))}
                  </div>

                  <textarea
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    maxLength={400}
                    rows={2}
                    placeholder="Əlavə qeyd (istəyə görə)..."
                    className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-800 border border-white/10 text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                  />

                  <button
                    type="button"
                    disabled={reportSubmitting}
                    onClick={async () => {
                      setReportSubmitting(true);
                      try {
                        if (canInteract && currentUserId) {
                          await submitSafetyReport({
                            reporterId: currentUserId,
                            targetId: post.authorId,
                            convId: `post_${post.id}`.slice(0, 128),
                            reason: reportReason,
                            details: reportDetails.trim() || `Reels şikayəti (${post.id})`,
                          });
                        }
                        try {
                          const raw = localStorage.getItem('forsaj_hidden_reels');
                          const arr: string[] = raw ? JSON.parse(raw) : [];
                          localStorage.setItem(
                            'forsaj_hidden_reels',
                            JSON.stringify(Array.from(new Set([...arr, post.id])))
                          );
                        } catch {
                          // ignore storage errors
                        }
                        setReportDetails('');
                        setMenuOpen(false);
                        setMenuView('main');
                        showToast('Şikayətiniz qəbul edildi');
                        onHidePost?.(post);
                      } catch {
                        showToast('Şikayət göndərilərkən xəta baş verdi');
                      } finally {
                        setReportSubmitting(false);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer"
                  >
                    {reportSubmitting ? 'Göndərilir...' : 'Şikayəti göndər'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {privacyOpen && onUpdatePostPrivacy && (
        <PostPrivacySheet
          post={post}
          dark
          onSave={onUpdatePostPrivacy}
          onClose={() => setPrivacyOpen(false)}
        />
      )}
    </div>
  );
}
