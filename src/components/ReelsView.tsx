import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Film, Plus } from 'lucide-react';
import { prefetchVideoQueue } from '../lib/mediaCache';
import { cancelFastSnapScroll, fastSnapScrollTo } from '../lib/videoPlaybackState';
import type { PostPrivacySettingsUpdate } from '../lib/postPrivacy';
import type { CommentReplyTarget, Post, UserProfile } from '../types';
import {
  ReelsVideoPlayer,
  type ReelCreateTemplate,
  type ReelsFeedScope,
} from './ReelsVideoPlayer';

interface ReelsViewProps {
  videoPosts: Post[];
  likedPostIds: Set<string>;
  savedPostIds: Set<string>;
  repostedPostIds?: Set<string>;
  followingIds: Set<string>;
  interestedReelIds?: Set<string>;
  hiddenReelIds?: Set<string>;
  currentUserId?: string;
  creators: UserProfile[];
  canInteract: boolean;
  onBack: () => void;
  onToggleLike: (post: Post) => void;
  onViewLikers?: (post: Post) => void;
  onToggleBookmark: (post: Post) => void;
  onToggleRepost?: (post: Post) => void;
  onToggleFollow: (targetUid: string) => void;
  onToggleInterested?: (post: Post) => void;
  onHidePost?: (post: Post) => void;
  onRestoreHiddenReels?: () => void;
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
  onOpenCreateVideo: () => void;
  onOpenUserSearch?: () => void;
  onCreateFromReel?: (template: ReelCreateTemplate) => void;
  onRequireAuth: () => void;
}

export function ReelsView({
  videoPosts,
  likedPostIds,
  savedPostIds,
  repostedPostIds,
  followingIds,
  interestedReelIds,
  hiddenReelIds,
  currentUserId,
  creators,
  canInteract,
  onBack,
  onToggleLike,
  onViewLikers,
  onToggleBookmark,
  onToggleRepost,
  onToggleFollow,
  onToggleInterested,
  onHidePost,
  onRestoreHiddenReels,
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
}: ReelsViewProps) {
  const [scope, setScope] = useState<ReelsFeedScope>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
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

  const friendAvatars = useMemo(
    () =>
      creators
        .filter((c) => c.uid !== currentUserId)
        .filter((c) => followingIds.has(c.uid) || !c.uid.startsWith('demo_'))
        .slice(0, 3),
    [creators, currentUserId, followingIds]
  );

  const visibleVideoPosts = useMemo(
    () =>
      hiddenReelIds && hiddenReelIds.size > 0
        ? videoPosts.filter((p) => !hiddenReelIds.has(p.id))
        : videoPosts,
    [videoPosts, hiddenReelIds]
  );

  const filteredVideos = useMemo(() => {
    if (scope === 'friends') {
      return visibleVideoPosts.filter(
        (p) => followingIds.has(p.authorId) || p.authorId === currentUserId
      );
    }
    return visibleVideoPosts;
  }, [visibleVideoPosts, scope, followingIds, currentUserId]);

  useEffect(() => {
    if (activeIndex >= filteredVideos.length && filteredVideos.length > 0) {
      setActiveIndex(filteredVideos.length - 1);
    }
  }, [activeIndex, filteredVideos.length]);

  useEffect(() => {
    setActiveIndex(0);
    if (scrollerRef.current) {
      scrollerRef.current.scrollTo({ top: 0 });
    }
  }, [scope]);

  useEffect(() => {
    if (filteredVideos.length === 0) return;
    prefetchVideoQueue(
      filteredVideos.map((v) => v.mediaUrl),
      activeIndex
    );
  }, [filteredVideos, activeIndex]);

  const scrollToIndex = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(filteredVideos.length - 1, nextIdx));
    setActiveIndex(clamped);
    const container = scrollerRef.current;
    if (container) {
      fastSnapScrollTo(container, clamped * container.clientHeight, 150);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, filteredVideos.length]);

  if (videoPosts.length === 0) {
    return (
      <div className="max-w-md mx-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300">
          <Film className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
            Hələ video paylaşılmayıb
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Cihazından MP4, WEBM və ya MOV video yükləyərək VipAura Reels bölməsini başlat.
          </p>
        </div>
        <button
          type="button"
          onClick={canInteract ? onOpenCreateVideo : onRequireAuth}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          İlk videonu paylaş
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center gap-4">
      <div className="relative w-full max-w-[440px] h-[calc(100dvh-8.5rem)] md:h-[calc(100dvh-7rem)] rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-black shadow-2xl">
        {filteredVideos.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center text-white space-y-4">
            <Film className="w-10 h-10 text-zinc-400" />
            <div className="space-y-1">
              <h3 className="text-base font-bold">
                {scope === 'friends'
                  ? 'Dostlardan hələ video yoxdur'
                  : 'Bütün videolar gizlədilib'}
              </h3>
              <p className="text-xs text-zinc-400">
                {scope === 'friends'
                  ? 'İzlədiyiniz istifadəçilər video paylaşdıqda burada görünəcək.'
                  : 'Gizlətdiyiniz Reels videolarını geri qaytara bilərsiniz.'}
              </p>
            </div>
            {scope === 'friends' ? (
              <button
                type="button"
                onClick={() => setScope('all')}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold cursor-pointer"
              >
                Bütün Reels-lərə bax
              </button>
            ) : (
              onRestoreHiddenReels && (
                <button
                  type="button"
                  onClick={onRestoreHiddenReels}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold cursor-pointer"
                >
                  Gizlədilmiş videoları qaytar
                </button>
              )
            )}
          </div>
        ) : (
          <div
            ref={scrollerRef}
            style={{ WebkitOverflowScrolling: 'touch' }}
            onTouchStart={(e) => {
              cancelFastSnapScroll(scrollerRef.current);
              if (e.touches.length !== 1 || filteredVideos.length <= 1) {
                touchGestureRef.current = null;
                return;
              }
              const t = e.touches[0];
              touchGestureRef.current = {
                x: t.clientX,
                y: t.clientY,
                time: Date.now(),
                startIndex: activeIndex,
                ignore: shouldIgnoreSwipeTarget(e.target),
              };
            }}
            onTouchEnd={(e) => {
              const g = touchGestureRef.current;
              touchGestureRef.current = null;
              if (!g || g.ignore || filteredVideos.length <= 1 || e.changedTouches.length === 0) {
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
                scrollToIndex(targetIdx);
              } else {
                scrollToIndex(g.startIndex);
              }
            }}
            onWheel={(e) => {
              if (filteredVideos.length <= 1 || shouldIgnoreSwipeTarget(e.target)) return;
              if (Math.abs(e.deltaY) < 16 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
              const now = Date.now();
              if (now < wheelLockUntilRef.current) return;
              wheelLockUntilRef.current = now + 180;
              scrollToIndex(activeIndex + (e.deltaY > 0 ? 1 : -1));
            }}
            onScroll={(e) => {
              const el = e.currentTarget;
              if (!el.clientHeight || filteredVideos.length === 0) return;
              const rawIdx = Math.round(el.scrollTop / el.clientHeight);
              const idx = Math.max(0, Math.min(filteredVideos.length - 1, rawIdx));
              if (idx !== activeIndex) setActiveIndex(idx);
            }}
            className="h-full w-full overflow-y-auto snap-y snap-mandatory overscroll-y-contain touch-pan-y no-scrollbar transform-gpu"
          >
            {filteredVideos.map((post, idx) => (
              <div key={post.id} className="h-full w-full snap-start snap-always shrink-0">
                <ReelsVideoPlayer
                  post={post}
                  isActive={idx === activeIndex}
                  shouldPreload={Math.abs(idx - activeIndex) <= 2}
                  shouldMountVideo={Math.abs(idx - activeIndex) <= 3}
                  isLiked={likedPostIds.has(post.id)}
                  isSaved={savedPostIds.has(post.id)}
                  isReposted={repostedPostIds?.has(post.id)}
                  isOwner={currentUserId === post.authorId}
                  isFollowingAuthor={followingIds.has(post.authorId)}
                  isInterested={interestedReelIds?.has(post.id)}
                  currentUserId={currentUserId}
                  canInteract={canInteract}
                  scope={scope}
                  friendAvatars={friendAvatars}
                  creators={creators}
                  onScopeChange={setScope}
                  onBack={onBack}
                  onToggleLike={onToggleLike}
                  onViewLikers={onViewLikers}
                  onToggleBookmark={onToggleBookmark}
                  onToggleRepost={onToggleRepost}
                  onToggleFollow={onToggleFollow}
                  onToggleInterested={onToggleInterested}
                  onHidePost={onHidePost}
                  onAddComment={onAddComment}
                  onDeletePost={onDeletePost}
                  onUpdatePostPrivacy={onUpdatePostPrivacy}
                  onSelectAuthor={onSelectAuthor}
                  onSelectHashtag={onSelectHashtag}
                  onSelectUsername={onSelectUsername}
                  onSendToFriend={onSendToFriend}
                  onAddToStory={onAddToStory}
                  onOpenCreateVideo={onOpenCreateVideo}
                  onOpenUserSearch={onOpenUserSearch}
                  onCreateFromReel={onCreateFromReel}
                  onRequireAuth={onRequireAuth}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Desktop Reel Switcher Controls */}
      {filteredVideos.length > 1 && (
        <div className="hidden md:flex flex-col gap-2">
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex - 1)}
            disabled={activeIndex === 0}
            aria-label="Əvvəlki video"
            className="w-11 h-11 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex + 1)}
            disabled={activeIndex >= filteredVideos.length - 1}
            aria-label="Növbəti video"
            className="w-11 h-11 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}
