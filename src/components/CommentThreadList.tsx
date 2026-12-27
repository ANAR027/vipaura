import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, ChevronDown, ChevronUp, Heart } from 'lucide-react';
import { fetchUserLikedCommentIds, toggleCommentLike } from '../lib/forsajService';
import { formatRelativeTimeAz } from '../lib/validation';
import type { CommentReplyTarget, PostComment, UserProfile } from '../types';
import { UserAvatar } from './MediaRenderer';
import { RichTagText } from './RichTagText';

export interface CommentReplySelection extends CommentReplyTarget {
  targetAuthorUsername: string;
}

interface CommentThreadListProps {
  postId: string;
  postAuthorId?: string;
  comments: PostComment[];
  creators: UserProfile[];
  currentUserId?: string;
  canInteract: boolean;
  isDemo?: boolean;
  dark?: boolean;
  autoExpandParentId?: string | null;
  emptyText?: string;
  demoText?: string;
  onReply: (selection: CommentReplySelection) => void;
  onSelectAuthor: (uid: string) => void;
  onSelectHashtag?: (tag: string) => void;
  onSelectUsername?: (uname: string) => void;
  onRequireAuth: () => void;
  onErrorToast?: (msg: string) => void;
}

interface OptimisticLikeEntry {
  liked: boolean;
  count: number;
  baseServerCount: number;
}

export function CommentThreadList({
  postId,
  postAuthorId,
  comments,
  creators,
  currentUserId,
  canInteract,
  isDemo = false,
  dark = false,
  autoExpandParentId,
  emptyText = 'Hələ şərh yoxdur. İlk şərhi sən yaz!',
  demoText = 'Nümunə paylaşımlarda şərhlər yalnız yeni paylaşılan məzmunlarda aktivdir.',
  onReply,
  onSelectAuthor,
  onSelectHashtag,
  onSelectUsername,
  onRequireAuth,
  onErrorToast,
}: CommentThreadListProps) {
  const [likedIds, setLikedIds] = useState<Set<string>>(() => new Set());
  const [optimisticLikes, setOptimisticLikes] = useState<
    Record<string, OptimisticLikeEntry>
  >({});
  const [expandedParents, setExpandedParents] = useState<Set<string>>(
    () => new Set()
  );
  const pendingToggleIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setLikedIds(new Set());
    setOptimisticLikes({});
    setExpandedParents(new Set());
    pendingToggleIdsRef.current.clear();

    if (!canInteract || !currentUserId || isDemo) return;

    let cancelled = false;
    void fetchUserLikedCommentIds(postId, currentUserId)
      .then((ids) => {
        if (!cancelled) {
          setLikedIds(ids);
        }
      })
      .catch(() => {
        // Non-fatal; default empty set
      });

    return () => {
      cancelled = true;
    };
  }, [postId, currentUserId, canInteract, isDemo]);

  useEffect(() => {
    if (!autoExpandParentId) return;
    setExpandedParents((prev) => {
      if (prev.has(autoExpandParentId)) return prev;
      const next = new Set(prev);
      next.add(autoExpandParentId);
      return next;
    });
  }, [autoExpandParentId]);

  // Clear optimistic count override once Firestore snapshot brings the updated count
  useEffect(() => {
    setOptimisticLikes((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      let changed = false;
      const next = { ...prev };
      for (const comment of comments) {
        const entry = next[comment.id];
        if (entry && comment.likesCount !== entry.baseServerCount) {
          delete next[comment.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [comments]);

  const verifiedByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of creators) {
      if (c.isVerifiedBadge) {
        map.set(c.uid, c.verifiedByName || '');
      }
    }
    return map;
  }, [creators]);

  const { topLevelComments, repliesByParent } = useMemo(() => {
    const byId = new Map<string, PostComment>();
    comments.forEach((c) => byId.set(c.id, c));

    const resolveRootId = (comment: PostComment): string | undefined => {
      let curr: PostComment | undefined = comment;
      let guard = 0;
      let root: string | undefined;
      while (curr?.parentCommentId && guard < 8) {
        if (!byId.has(curr.parentCommentId)) break;
        root = curr.parentCommentId;
        curr = byId.get(curr.parentCommentId);
        guard += 1;
      }
      return root;
    };

    const tops: PostComment[] = [];
    const grouped = new Map<string, PostComment[]>();

    for (const comment of comments) {
      const rootId = resolveRootId(comment);
      if (!rootId) {
        tops.push(comment);
      } else {
        const arr = grouped.get(rootId) || [];
        arr.push(comment);
        grouped.set(rootId, arr);
      }
    }

    return { topLevelComments: tops, repliesByParent: grouped };
  }, [comments]);

  const handleToggleCommentLike = async (comment: PostComment) => {
    if (!canInteract || !currentUserId) {
      onRequireAuth();
      return;
    }
    if (isDemo || pendingToggleIdsRef.current.has(comment.id)) return;

    const optimistic = optimisticLikes[comment.id];
    const currentlyLiked = optimistic ? optimistic.liked : likedIds.has(comment.id);
    const currentCount = optimistic ? optimistic.count : comment.likesCount;
    const nextLiked = !currentlyLiked;
    const nextCount = Math.max(0, currentCount + (nextLiked ? 1 : -1));

    pendingToggleIdsRef.current.add(comment.id);
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (nextLiked) next.add(comment.id);
      else next.delete(comment.id);
      return next;
    });
    setOptimisticLikes((prev) => ({
      ...prev,
      [comment.id]: {
        liked: nextLiked,
        count: nextCount,
        baseServerCount: comment.likesCount,
      },
    }));

    try {
      await toggleCommentLike(postId, comment.id, currentUserId, currentlyLiked);
    } catch {
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.add(comment.id);
        else next.delete(comment.id);
        return next;
      });
      setOptimisticLikes((prev) => {
        const next = { ...prev };
        delete next[comment.id];
        return next;
      });
      onErrorToast?.('Şərh bəyənilərkən xəta baş verdi.');
    } finally {
      pendingToggleIdsRef.current.delete(comment.id);
    }
  };

  const toggleExpandThread = (parentId: string) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

  if (isDemo) {
    return (
      <p
        className={`text-xs text-center py-6 ${
          dark ? 'text-zinc-400' : 'text-zinc-500 dark:text-zinc-400'
        }`}
      >
        {demoText}
      </p>
    );
  }

  if (comments.length === 0) {
    return (
      <p
        className={`text-xs text-center py-6 ${
          dark ? 'text-zinc-400' : 'text-zinc-500 dark:text-zinc-400'
        }`}
      >
        {emptyText}
      </p>
    );
  }

  const renderCommentRow = (
    comment: PostComment,
    rootParentId: string,
    isReply: boolean
  ) => {
    const opt = optimisticLikes[comment.id];
    const isLiked = opt ? opt.liked : likedIds.has(comment.id);
    const displayLikes = opt ? opt.count : comment.likesCount;
    const isPostCreator = Boolean(postAuthorId && comment.authorId === postAuthorId);

    return (
      <div
        key={comment.id}
        className={`flex items-start gap-2.5 ${isReply ? 'pl-9' : ''}`}
      >
        <button
          type="button"
          onClick={() => onSelectAuthor(comment.authorId)}
          aria-label={comment.authorUsername}
          className="shrink-0 cursor-pointer rounded-full mt-0.5"
        >
          <UserAvatar
            src={comment.authorAvatarUrl}
            name={comment.authorUsername}
            size="xs"
          />
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => onSelectAuthor(comment.authorId)}
              className={`text-xs font-semibold hover:underline cursor-pointer ${
                dark ? 'text-zinc-200' : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {comment.authorUsername}
            </button>
            {verifiedByUid.has(comment.authorId) && (
              <BadgeCheck
                aria-label="Mavi tik"
                className="w-3.5 h-3.5 text-[#0095F6] shrink-0"
              />
            )}
            {isPostCreator && (
              <span className="px-1.5 py-0.5 rounded bg-rose-600/15 text-rose-500 text-[10px] font-semibold leading-none ml-0.5">
                Müəllif
              </span>
            )}
            {isReply && comment.replyToUsername && (
              <span
                className={`text-[11px] flex items-center gap-1 ${
                  dark ? 'text-zinc-400' : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <span>▸</span>
                <button
                  type="button"
                  onClick={() =>
                    onSelectUsername?.(comment.replyToUsername!)
                  }
                  className={`font-medium hover:underline cursor-pointer ${
                    dark
                      ? 'text-zinc-300'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  @{comment.replyToUsername}
                </button>
              </span>
            )}
          </div>

          <div
            className={`text-xs sm:text-sm leading-snug mt-0.5 break-words ${
              dark ? 'text-zinc-100' : 'text-zinc-800 dark:text-zinc-200'
            }`}
          >
            <RichTagText
              text={comment.text}
              creators={creators}
              darkOverlay={dark}
              onSelectHashtag={onSelectHashtag}
              onSelectAuthor={onSelectAuthor}
              onSelectUsername={onSelectUsername}
            />
          </div>

          <div className="flex items-center gap-3.5 mt-1">
            <span
              className={`text-[11px] ${
                dark ? 'text-zinc-500' : 'text-zinc-400 dark:text-zinc-500'
              }`}
            >
              {formatRelativeTimeAz(comment.createdAtMs)}
            </span>
            <button
              type="button"
              onClick={() => {
                if (!canInteract) {
                  onRequireAuth();
                  return;
                }
                onReply({
                  parentCommentId: rootParentId,
                  replyToUsername: comment.authorUsername,
                  targetAuthorUsername: comment.authorUsername,
                });
              }}
              className={`text-[11px] font-semibold cursor-pointer transition-colors ${
                dark
                  ? 'text-zinc-400 hover:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Cavabla
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleToggleCommentLike(comment)}
          aria-label={isLiked ? 'Şərh bəyənməsini geri al' : 'Şərhi bəyən'}
          className="shrink-0 min-w-[34px] pt-1 flex flex-col items-center gap-0.5 cursor-pointer group active:scale-110 transition-transform"
        >
          <Heart
            className={`w-4 h-4 transition-colors ${
              isLiked
                ? 'text-rose-500 fill-rose-500'
                : dark
                  ? 'text-zinc-400 group-hover:text-zinc-200'
                  : 'text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200'
            }`}
          />
          {displayLikes > 0 && (
            <span
              className={`text-[10px] font-semibold tabular-nums leading-none ${
                isLiked
                  ? 'text-rose-500'
                  : dark
                    ? 'text-zinc-400'
                    : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {displayLikes}
            </span>
          )}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {topLevelComments.map((parent) => {
        const replies = repliesByParent.get(parent.id) || [];
        const isExpanded = expandedParents.has(parent.id);

        return (
          <div key={parent.id} className="space-y-2.5">
            {renderCommentRow(parent, parent.id, false)}

            {replies.length > 0 && (
              <div className="space-y-2.5">
                {!isExpanded ? (
                  <button
                    type="button"
                    onClick={() => toggleExpandThread(parent.id)}
                    className={`pl-9 flex items-center gap-2 text-[11px] font-semibold cursor-pointer ${
                      dark
                        ? 'text-zinc-400 hover:text-zinc-200'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    <span
                      className={`w-5 h-px ${
                        dark ? 'bg-zinc-700' : 'bg-zinc-300 dark:bg-zinc-700'
                      }`}
                    />
                    <span>{replies.length} cavaba bax</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <>
                    <div className="space-y-3">
                      {replies.map((reply) =>
                        renderCommentRow(reply, parent.id, true)
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleExpandThread(parent.id)}
                      className={`pl-9 flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer ${
                        dark
                          ? 'text-zinc-400 hover:text-zinc-200'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className={`w-5 h-px ${
                          dark ? 'bg-zinc-700' : 'bg-zinc-300 dark:bg-zinc-700'
                        }`}
                      />
                      <span>Cavabları gizlət</span>
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
