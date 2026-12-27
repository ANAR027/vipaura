import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Heart,
  Lock,
  Repeat2,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { prefetchVideoQueue } from '../lib/mediaCache';
import { subscribePostComments } from '../lib/forsajService';
import {
  canCommentOnPost,
  type PostPrivacySettingsUpdate,
} from '../lib/postPrivacy';
import { BLUEPRINT_LIMITS, formatRelativeTimeAz } from '../lib/validation';
import {
  acquireVideoModalLock,
  cancelFastSnapScroll,
  fastSnapScrollTo,
} from '../lib/videoPlaybackState';
import type { CommentReplyTarget, Post, PostComment, UserProfile } from '../types';
import {
  CommentThreadList,
  type CommentReplySelection,
} from './CommentThreadList';
import { MediaRenderer, UserAvatar } from './MediaRenderer';
import { useLivePresence } from '../lib/livePresenceContext';
import { PostPrivacySheet, PostVisibilityBadge } from './PostPrivacyControls';
import { RichTagText, TagAutocompletePopover } from './RichTagText';
import {
  ReelsVideoPlayer,
  type ReelCreateTemplate,
  type ReelsFeedScope,
} from './ReelsVideoPlayer';

interface PostDetailModalProps {
  post: Post;
  videoList?: Post[];
  likedPostIds?: Set<string>;
  savedPostIds?: Set<string>;
  repostedPostIds?: Set<string>;
  followingIds?: Set<string>;
  interestedReelIds?: Set<string>;
  isLiked: boolean;
  isSaved: boolean;
  isReposted?: boolean;
  isOwner: boolean;
  isFollowingAuthor?: boolean;
  isInterested?: boolean;
  currentUserId?: string;
  canInteract: boolean;
  creators?: UserProfile[];
  friendAvatars?: UserProfile[];
  onClose: () => void;
  onToggleLike: (post: Post) => void;
  onViewLikers?: (post: Post) => void;
  onToggleBookmark: (post: Post) => void;
  onToggleRepost?: (post: Post) => void;
  onToggleFollow?: (targetUid: string) => void;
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
  onOpenReelsScope?: (scope: ReelsFeedScope) => void;
  onCreateFromReel?: (template: ReelCreateTemplate) => void;
  onRequireAuth: () => void;
}

export function PostDetailModal({
  post,
  videoList,
  likedPostIds,
  savedPostIds,
  repostedPostIds,
  followingIds,
  interestedReelIds,
  isLiked,
  isSaved,
  isReposted = false,
  isOwner,
  isFollowingAuthor = false,
  isInterested = false,
  currentUserId,
  canInteract,
  creators = [],
  friendAvatars = [],
  onClose,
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
  onOpenReelsScope,
  onCreateFromReel,
  onRequireAuth,
}: PostDetailModalProps) {
  const { liveByHostId, promptOpenLiveForAvatar } = useLivePresence();
  const authorLiveStream = liveByHostId.get(post.authorId);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [text, setText] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommentReplySelection | null>(null);
  const [autoExpandParentId, setAutoExpandParentId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const commentsAllowed = canCommentOnPost(post);

  const effectiveVideoList = useMemo(() => {
    if (post.mediaType !== 'video') return [];
    if (videoList && videoList.length > 0) {
      return videoList.some((item) => item.id === post.id)
        ? videoList
        : [post, ...videoList];
    }
    return [post];
  }, [post, videoList]);

  const initialVideoIndex = useMemo(() => {
    if (effectiveVideoList.length === 0) return 0;
    const idx = effectiveVideoList.findIndex((item) => item.id === post.id);
    return idx >= 0 ? idx : 0;
  }, [effectiveVideoList, post.id]);

  const [activeVideoIndex, setActiveVideoIndex] = useState<number>(initialVideoIndex);
  const activeVideoIndexRef = useRef<number>(initialVideoIndex);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef<boolean>(false);
  const touchGestureRef = useRef<{
    x: number;
    y: number;
    time: number;
    startIndex: number;
    ignore: boolean;
  } | null>(null);
  const wheelLockUntilRef = useRef<number>(0);

  const shouldIgnoreSwipeTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest('[data-no-reel-swipe="true"], [role="slider"], input, textarea, select')
    );
  };

  useEffect(() => {
    activeVideoIndexRef.current = activeVideoIndex;
  }, [activeVideoIndex]);

  useEffect(() => {
    if (effectiveVideoList.length === 0) return;
    setActiveVideoIndex((prev) =>
      Math.max(0, Math.min(effectiveVideoList.length - 1, prev))
    );
  }, [effectiveVideoList.length]);

  useLayoutEffect(() => {
    if (post.mediaType !== 'video' || didInitialScrollRef.current) return;
    const el = scrollerRef.current;
    if (!el) return;
    didInitialScrollRef.current = true;
    if (el.clientHeight > 0) {
      el.scrollTop = initialVideoIndex * el.clientHeight;
    }
  }, [initialVideoIndex, post.mediaType]);

  useEffect(() => {
    if (post.mediaType !== 'video') return;
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let lastHeight = el.clientHeight;
    const observer = new ResizeObserver(() => {
      if (el.clientHeight > 0 && el.clientHeight !== lastHeight) {
        lastHeight = el.clientHeight;
        el.scrollTop = activeVideoIndexRef.current * el.clientHeight;
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [post.mediaType]);

  useEffect(() => {
    if (post.mediaType !== 'video' || effectiveVideoList.length === 0) return;
    prefetchVideoQueue(
      effectiveVideoList.map((v) => v.mediaUrl),
      activeVideoIndex
    );
  }, [post.mediaType, effectiveVideoList, activeVideoIndex]);

  const scrollToVideoIndex = (nextIdx: number) => {
    if (effectiveVideoList.length === 0) return;
    const clamped = Math.max(0, Math.min(effectiveVideoList.length - 1, nextIdx));
    setActiveVideoIndex(clamped);
    const container = scrollerRef.current;
    if (container) {
      fastSnapScrollTo(container, clamped * container.clientHeight, 150);
    }
  };

  useEffect(() => {
    setErrorMsg('');
    setText('');
    setReplyTarget(null);
    setAutoExpandParentId(null);
  }, [post.id]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (post.mediaType !== 'video' || effectiveVideoList.length <= 1) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToVideoIndex(activeVideoIndexRef.current + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToVideoIndex(activeVideoIndexRef.current - 1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, post.mediaType, effectiveVideoList.length]);

  useEffect(() => {
    if (post.mediaType !== 'video') return;
    return acquireVideoModalLock();
  }, [post.mediaType]);

  useEffect(() => {
    if (post.mediaType === 'video' || !canInteract || post.isDemo) {
      setComments([]);
      return;
    }
    const unsub = subscribePostComments(post.id, setComments);
    return unsub;
  }, [canInteract, post.id, post.isDemo, post.mediaType]);

  // Full-screen swipeable Reels overlay whenever tapping/opening a video post
  if (post.mediaType === 'video') {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/95 backdrop-blur-sm flex items-center justify-center gap-4 md:p-4"
        onClick={onClose}
      >
        <div
          className="w-full h-[100dvh] md:h-[92dvh] md:max-w-[440px] md:rounded-2xl overflow-hidden md:border md:border-zinc-800 shadow-2xl bg-black"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            ref={scrollerRef}
            style={{ WebkitOverflowScrolling: 'touch' }}
            onTouchStart={(e) => {
              cancelFastSnapScroll(scrollerRef.current);
              if (e.touches.length !== 1 || effectiveVideoList.length <= 1) {
                touchGestureRef.current = null;
                return;
              }
              const t = e.touches[0];
              touchGestureRef.current = {
                x: t.clientX,
                y: t.clientY,
                time: Date.now(),
                startIndex: activeVideoIndexRef.current,
                ignore: shouldIgnoreSwipeTarget(e.target),
              };
            }}
            onTouchEnd={(e) => {
              const g = touchGestureRef.current;
              touchGestureRef.current = null;
              if (!g || g.ignore || effectiveVideoList.length <= 1 || e.changedTouches.length === 0) {
                return;
              }
              const t = e.changedTouches[0];
              const dy = g.y - t.clientY;
              const dx = g.x - t.clientX;
              const dt = Math.max(1, Date.now() - g.time);
              const absDy = Math.abs(dy);
              const absDx = Math.abs(dx);
              if (absDy <= absDx * 1.05) return;
              if (absDy >= 18 || (absDy >= 10 && absDy / dt >= 0.16)) {
                const el = scrollerRef.current;
                const currentSnapped =
                  el && el.clientHeight > 0
                    ? Math.round(el.scrollTop / el.clientHeight)
                    : g.startIndex;
                const targetIdx =
                  currentSnapped !== g.startIndex
                    ? currentSnapped
                    : g.startIndex + (dy > 0 ? 1 : -1);
                scrollToVideoIndex(targetIdx);
              } else {
                scrollToVideoIndex(g.startIndex);
              }
            }}
            onWheel={(e) => {
              if (effectiveVideoList.length <= 1 || shouldIgnoreSwipeTarget(e.target)) return;
              if (Math.abs(e.deltaY) < 16 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
              const now = Date.now();
              if (now < wheelLockUntilRef.current) return;
              wheelLockUntilRef.current = now + 180;
              scrollToVideoIndex(activeVideoIndexRef.current + (e.deltaY > 0 ? 1 : -1));
            }}
            onScroll={(e) => {
              const el = e.currentTarget;
              if (!el.clientHeight) return;
              const idx = Math.round(el.scrollTop / el.clientHeight);
              const clamped = Math.max(
                0,
                Math.min(effectiveVideoList.length - 1, idx)
              );
              if (clamped !== activeVideoIndex) setActiveVideoIndex(clamped);
            }}
            className="h-full w-full overflow-y-auto snap-y snap-mandatory overscroll-y-contain touch-pan-y no-scrollbar transform-gpu"
          >
            {effectiveVideoList.map((item, idx) => (
              <div
                key={item.id}
                className="h-full w-full snap-start snap-always shrink-0"
              >
                <ReelsVideoPlayer
                  post={item}
                  isActive={idx === activeVideoIndex}
                  shouldPreload={Math.abs(idx - activeVideoIndex) <= 2}
                  shouldMountVideo={Math.abs(idx - activeVideoIndex) <= 3}
                  isLiked={
                    likedPostIds
                      ? likedPostIds.has(item.id)
                      : item.id === post.id
                        ? isLiked
                        : false
                  }
                  isSaved={
                    savedPostIds
                      ? savedPostIds.has(item.id)
                      : item.id === post.id
                        ? isSaved
                        : false
                  }
                  isReposted={
                    repostedPostIds
                      ? repostedPostIds.has(item.id)
                      : item.id === post.id
                        ? isReposted
                        : false
                  }
                  isOwner={
                    currentUserId ? currentUserId === item.authorId : item.id === post.id ? isOwner : false
                  }
                  isFollowingAuthor={
                    followingIds
                      ? followingIds.has(item.authorId)
                      : item.id === post.id
                        ? isFollowingAuthor
                        : false
                  }
                  isInterested={
                    interestedReelIds
                      ? interestedReelIds.has(item.id)
                      : item.id === post.id
                        ? isInterested
                        : false
                  }
                  currentUserId={currentUserId}
                  canInteract={canInteract}
                  scope="all"
                  friendAvatars={friendAvatars}
                  creators={creators}
                  onScopeChange={(nextScope) => {
                    if (onOpenReelsScope) {
                      onClose();
                      onOpenReelsScope(nextScope);
                    }
                  }}
                  onBack={onClose}
                  onToggleLike={onToggleLike}
                  onViewLikers={onViewLikers}
                  onToggleBookmark={onToggleBookmark}
                  onToggleRepost={onToggleRepost}
                  onToggleFollow={(uid) => onToggleFollow?.(uid)}
                  onToggleInterested={onToggleInterested}
                  onHidePost={(p) => {
                    onHidePost?.(p);
                    if (effectiveVideoList.length <= 1) onClose();
                  }}
                  onAddComment={onAddComment}
                  onDeletePost={async (p) => {
                    await onDeletePost(p);
                    if (effectiveVideoList.length <= 1) onClose();
                  }}
                  onUpdatePostPrivacy={onUpdatePostPrivacy}
                  onSelectAuthor={(uid) => {
                    onClose();
                    onSelectAuthor(uid);
                  }}
                  onSelectHashtag={(tag) => {
                    onClose();
                    onSelectHashtag?.(tag);
                  }}
                  onSelectUsername={(uname) => {
                    onClose();
                    onSelectUsername?.(uname);
                  }}
                  onSendToFriend={onSendToFriend}
                  onAddToStory={onAddToStory}
                  onCreateFromReel={(tpl) => {
                    onClose();
                    onCreateFromReel?.(tpl);
                  }}
                  onRequireAuth={onRequireAuth}
                />
              </div>
            ))}
          </div>
        </div>

        {effectiveVideoList.length > 1 && (
          <div
            className="hidden md:flex flex-col gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => scrollToVideoIndex(activeVideoIndex - 1)}
              disabled={activeVideoIndex === 0}
              aria-label="Əvvəlki video"
              className="w-11 h-11 rounded-full border border-zinc-700 bg-zinc-900/90 flex items-center justify-center text-white hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
            >
              <ChevronUp className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => scrollToVideoIndex(activeVideoIndex + 1)}
              disabled={activeVideoIndex >= effectiveVideoList.length - 1}
              aria-label="Növbəti video"
              className="w-11 h-11 rounded-full border border-zinc-700 bg-zinc-900/90 flex items-center justify-center text-white hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canInteract) {
      onRequireAuth();
      return;
    }
    if (!text.trim() || submitting || post.isDemo) return;
    setSubmitting(true);
    setErrorMsg('');
    const activeReply = replyTarget;
    try {
      await onAddComment(
        post,
        text,
        activeReply
          ? {
              parentCommentId: activeReply.parentCommentId,
              replyToUsername: activeReply.replyToUsername,
            }
          : undefined
      );
      setText('');
      if (activeReply) {
        setAutoExpandParentId(activeReply.parentCommentId);
        setReplyTarget(null);
      }
    } catch {
      setErrorMsg('Şərh göndərilərkən xəta baş verdi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 grid grid-cols-1 md:grid-cols-[1.25fr_1fr]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Media Side */}
        <div className="bg-zinc-950 flex items-center justify-center min-h-[280px] max-h-[55vh] md:max-h-[90vh]">
          <MediaRenderer
            mediaType={post.mediaType}
            mediaUrl={post.mediaUrl}
            filterName={post.filterName}
            alt={post.caption || post.authorUsername}
          />
        </div>

        {/* Details & Comments Side */}
        <div className="flex flex-col max-h-[45vh] md:max-h-[90vh]">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (authorLiveStream) {
                  promptOpenLiveForAvatar(authorLiveStream, () => {
                    onClose();
                    onSelectAuthor(post.authorId);
                  });
                  return;
                }
                onClose();
                onSelectAuthor(post.authorId);
              }}
              className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
            >
              <UserAvatar
                src={post.authorAvatarUrl}
                name={post.authorDisplayName}
                size="sm"
                isLive={Boolean(authorLiveStream)}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                    {post.authorUsername}
                  </span>
                  <PostVisibilityBadge visibility={post.visibility} compact />
                </div>
                {post.location && (
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {post.location}
                  </div>
                )}
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {isOwner && !post.isDemo && onUpdatePostPrivacy && (
                <button
                  type="button"
                  onClick={() => setPrivacyOpen(true)}
                  aria-label="Məxfilik parametrləri"
                  title="Məxfilik parametrləri"
                  className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}
              {isOwner && !post.isDemo && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={async () => {
                    if (deleting) return;
                    setDeleting(true);
                    setErrorMsg('');
                    try {
                      await onDeletePost(post);
                      onClose();
                    } catch {
                      setErrorMsg('Paylaşım silinərkən xəta baş verdi.');
                    } finally {
                      setDeleting(false);
                    }
                  }}
                  aria-label="Paylaşımı sil"
                  className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Bağla"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Caption & Comment List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {post.caption && (
              <div className="flex items-start gap-2.5">
                <UserAvatar
                  src={post.authorAvatarUrl}
                  name={post.authorDisplayName}
                  size="xs"
                />
                <div className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                  <span className="font-semibold text-zinc-950 dark:text-zinc-50 mr-1.5">
                    {post.authorUsername}
                  </span>
                  <RichTagText
                    text={post.caption}
                    creators={creators}
                    onSelectHashtag={(tag) => {
                      onClose();
                      onSelectHashtag?.(tag);
                    }}
                    onSelectAuthor={(uid) => {
                      onClose();
                      onSelectAuthor(uid);
                    }}
                    onSelectUsername={(uname) => {
                      onClose();
                      onSelectUsername?.(uname);
                    }}
                  />
                  <div className="text-xs text-zinc-400 mt-1">
                    {formatRelativeTimeAz(post.createdAtMs)}
                  </div>
                </div>
              </div>
            )}

            <CommentThreadList
              postId={post.id}
              postAuthorId={post.authorId}
              comments={comments}
              creators={creators}
              currentUserId={currentUserId}
              canInteract={canInteract}
              isDemo={post.isDemo}
              autoExpandParentId={autoExpandParentId}
              emptyText="Hələ şərh yoxdur. İlk şərhi sən yaz."
              demoText="Nümunə paylaşımlarda şərhlər yalnız yeni yaradılan paylaşımlarda aktivdir. Öz foto və ya videonu paylaşaraq real şərhləri sınaqdan keçir."
              onReply={(sel) => {
                setReplyTarget(sel);
                window.setTimeout(() => {
                  commentInputRef.current?.focus();
                }, 20);
              }}
              onSelectAuthor={(uid) => {
                onClose();
                onSelectAuthor(uid);
              }}
              onSelectHashtag={(tag) => {
                onClose();
                onSelectHashtag?.(tag);
              }}
              onSelectUsername={(uname) => {
                onClose();
                onSelectUsername?.(uname);
              }}
              onRequireAuth={onRequireAuth}
              onErrorToast={setErrorMsg}
            />
          </div>

          {/* Footer Actions & Comment Form */}
          <div className="border-t border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    canInteract ? onToggleLike(post) : onRequireAuth()
                  }
                  aria-label="Bəyən"
                  className="min-w-[40px] min-h-[40px] -ml-2 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Heart
                    className={`w-6 h-6 ${
                      isLiked
                        ? 'text-rose-600 fill-rose-600'
                        : 'text-zinc-800 dark:text-zinc-200'
                    }`}
                  />
                </button>
                {isOwner && onViewLikers && post.likesCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => onViewLikers(post)}
                    className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 tabular-nums hover:underline cursor-pointer"
                  >
                    {post.likesCount} bəyənmə ·{' '}
                    <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      Kimlər?
                    </span>
                  </button>
                ) : (
                  <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 tabular-nums">
                    {post.likesCount} bəyənmə
                  </span>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {onToggleRepost && (
                  <button
                    type="button"
                    onClick={() =>
                      canInteract ? onToggleRepost(post) : onRequireAuth()
                    }
                    aria-label={isReposted ? 'Yenidən paylaşımı geri al' : 'Yenidən paylaş'}
                    title={isReposted ? 'Yenidən paylaşımı geri al' : 'Yenidən paylaş (Repost)'}
                    className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Repeat2
                      className={`w-5 h-5 ${
                        isReposted
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-zinc-800 dark:text-zinc-200'
                      }`}
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    canInteract ? onToggleBookmark(post) : onRequireAuth()
                  }
                  aria-label="Yadda saxla"
                  className="min-w-[40px] min-h-[40px] -mr-2 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Bookmark
                    className={`w-6 h-6 ${
                      isSaved
                        ? 'text-zinc-950 dark:text-zinc-50 fill-zinc-950 dark:fill-zinc-50'
                        : 'text-zinc-800 dark:text-zinc-200'
                    }`}
                  />
                </button>
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {errorMsg}
              </p>
            )}

            {!post.isDemo && (
              commentsAllowed || isOwner ? (
                <div className="space-y-2">
                  {!commentsAllowed && isOwner && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 text-xs text-zinc-600 dark:text-zinc-300">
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
                          className="font-semibold text-sky-600 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Şərhləri aç
                        </button>
                      )}
                    </div>
                  )}
                  {replyTarget && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 text-xs text-zinc-600 dark:text-zinc-300">
                      <span className="truncate">
                        <span className="font-semibold text-zinc-900 dark:text-white">
                          @{replyTarget.targetAuthorUsername}
                        </span>{' '}
                        şərhinə cavab yazırsınız
                      </span>
                      <button
                        type="button"
                        onClick={() => setReplyTarget(null)}
                        className="font-semibold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white shrink-0 cursor-pointer"
                      >
                        Ləğv et
                      </button>
                    </div>
                  )}
                  <form onSubmit={handleSubmit} className="relative flex items-center gap-2">
                    <TagAutocompletePopover
                      value={text}
                      onChange={setText}
                      creators={creators}
                      currentUserId={currentUserId}
                      position="top"
                    />
                    <input
                      ref={commentInputRef}
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      maxLength={BLUEPRINT_LIMITS.COMMENT_MAX}
                      placeholder={
                        !canInteract
                          ? 'Daxil olub şərh yazın'
                          : replyTarget
                            ? `@${replyTarget.targetAuthorUsername} şərhinə cavab yaz...`
                            : 'Şərh əlavə et... (@ və ya #)'
                      }
                      className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
                    />
                    <button
                      type="submit"
                      disabled={submitting || !text.trim()}
                      aria-label="Göndər"
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              ) : (
                <div className="px-3 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 text-xs text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-2">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Bu paylaşımda şərhlər bağlanıb</span>
                </div>
              )
            )}
          </div>
        </div>
      </div>

      {privacyOpen && onUpdatePostPrivacy && (
        <PostPrivacySheet
          post={post}
          onSave={onUpdatePostPrivacy}
          onClose={() => setPrivacyOpen(false)}
        />
      )}
    </div>
  );
}
