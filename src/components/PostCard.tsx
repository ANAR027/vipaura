import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Edit3,
  Heart,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Share2,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  canCommentOnPost,
  type PostPrivacySettingsUpdate,
} from '../lib/postPrivacy';
import { formatRelativeTimeAz, getAspectClass } from '../lib/validation';
import type { Post, UserProfile } from '../types';
import { MediaRenderer, UserAvatar } from './MediaRenderer';
import { useLivePresence } from '../lib/livePresenceContext';
import { PostPrivacySheet, PostVisibilityBadge } from './PostPrivacyControls';
import {
  extractMentions,
  RichTagText,
  TagAutocompletePopover,
} from './RichTagText';
import { VideoShareSheet } from './VideoShareSheet';

interface PostCardProps {
  post: Post;
  creators?: UserProfile[];
  posts?: Post[];
  currentUserId?: string;
  isLiked: boolean;
  isSaved: boolean;
  isReposted?: boolean;
  isOwner: boolean;
  isFollowingAuthor: boolean;
  canInteract: boolean;
  onToggleLike: (post: Post) => void;
  onViewLikers?: (post: Post) => void;
  onVideoBecameActive?: (post: Post) => void;
  onToggleBookmark: (post: Post) => void;
  onToggleRepost?: (post: Post) => void;
  onToggleFollow: (authorId: string) => void;
  onOpenDetail: (post: Post) => void;
  onQuickComment: (post: Post, text: string) => Promise<void>;
  onUpdatePost: (postId: string, caption: string, location: string) => Promise<void>;
  onUpdatePostPrivacy?: (
    postId: string,
    settings: PostPrivacySettingsUpdate
  ) => Promise<void>;
  onSendToFriend?: (target: UserProfile, post: Post) => Promise<void>;
  onAddToStory?: (post: Post) => Promise<void>;
  onDeletePost: (post: Post) => Promise<void>;
  onSelectAuthor: (authorId: string) => void;
  onSelectHashtag?: (tag: string) => void;
  onSelectUsername?: (username: string) => void;
  onRequireAuth: () => void;
}

export function PostCard({
  post,
  creators = [],
  posts = [],
  currentUserId,
  isLiked,
  isSaved,
  isReposted = false,
  isOwner,
  isFollowingAuthor,
  canInteract,
  onToggleLike,
  onViewLikers,
  onVideoBecameActive,
  onToggleBookmark,
  onToggleRepost,
  onToggleFollow,
  onOpenDetail,
  onQuickComment,
  onUpdatePost,
  onUpdatePostPrivacy,
  onSendToFriend,
  onAddToStory,
  onDeletePost,
  onSelectAuthor,
  onSelectHashtag,
  onSelectUsername,
  onRequireAuth,
}: PostCardProps) {
  const { liveByHostId, promptOpenLiveForAvatar } = useLivePresence();
  const authorLiveStream = liveByHostId.get(post.authorId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [shareToast, setShareToast] = useState('');
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption);
  const [editLocation, setEditLocation] = useState(post.location);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cardError, setCardError] = useState('');
  const [heartBurst, setHeartBurst] = useState(false);
  const [showTaggedUsers, setShowTaggedUsers] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const heartTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const taggedMentions = extractMentions(post.caption);
  const commentsAllowed = canCommentOnPost(post);

  useEffect(() => {
    setCardError('');
    setEditing(false);
    setMenuOpen(false);
  }, [post.id]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    return () => {
      if (heartTimerRef.current) window.clearTimeout(heartTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showShareToast = (message: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setShareToast(message);
    toastTimerRef.current = window.setTimeout(() => setShareToast(''), 2400);
  };

  const handleDoubleTap = () => {
    if (!canInteract) {
      onRequireAuth();
      return;
    }
    if (!isLiked) {
      onToggleLike(post);
    }
    if (heartTimerRef.current) window.clearTimeout(heartTimerRef.current);
    setHeartBurst(true);
    heartTimerRef.current = window.setTimeout(() => setHeartBurst(false), 650);
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canInteract) {
      onRequireAuth();
      return;
    }
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    setCardError('');
    try {
      await onQuickComment(post, commentText);
      setCommentText('');
    } catch {
      setCardError('Şərh göndərilərkən xəta baş verdi.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingEdit) return;
    setSavingEdit(true);
    setCardError('');
    try {
      await onUpdatePost(post.id, editCaption, editLocation);
      setEditing(false);
      setMenuOpen(false);
    } catch {
      setCardError('Düzəliş yadda saxlanılmadı.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <article className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-2xl overflow-hidden">
      {/* Author Header */}
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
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
            className="cursor-pointer shrink-0"
          >
            <UserAvatar
              src={post.authorAvatarUrl}
              name={post.authorDisplayName}
              size="sm"
              isLive={Boolean(authorLiveStream)}
            />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => onSelectAuthor(post.authorId)}
                className="font-semibold text-zinc-950 dark:text-zinc-50 hover:underline truncate cursor-pointer"
              >
                {post.authorUsername}
              </button>
              <span className="text-zinc-400" aria-hidden="true">·</span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                {formatRelativeTimeAz(post.createdAtMs)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 flex-wrap">
              {post.location && <span className="truncate">{post.location}</span>}
              {post.location && <span aria-hidden="true">·</span>}
              <span>{post.mediaType === 'video' ? 'Video' : 'Foto'}</span>
              {post.filterName && post.filterName !== 'Normal' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{post.filterName}</span>
                </>
              )}
              <PostVisibilityBadge visibility={post.visibility} compact />
            </div>
          </div>
        </div>

        <div ref={menuContainerRef} className="flex items-center gap-2 shrink-0 relative">
          {!isOwner && !post.isDemo && (
            <button
              type="button"
              onClick={() =>
                canInteract ? onToggleFollow(post.authorId) : onRequireAuth()
              }
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isFollowingAuthor
                  ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
                  : 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
              }`}
            >
              {isFollowingAuthor ? 'İzlənilir' : 'İzlə'}
            </button>
          )}

          {isOwner && !post.isDemo && (
            <>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Paylaşım menyusu"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-11 z-20 w-52 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-lg py-1">
                  {onUpdatePostPrivacy && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setPrivacyOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Məxfilik parametrləri
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditCaption(post.caption);
                      setEditLocation(post.location);
                      setCardError('');
                      setEditing(true);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Düzəliş et
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={async () => {
                      if (deleting) return;
                      setDeleting(true);
                      setCardError('');
                      setMenuOpen(false);
                      try {
                        await onDeletePost(post);
                      } catch {
                        setCardError('Paylaşım silinərkən xəta baş verdi.');
                      } finally {
                        setDeleting(false);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {deleting ? 'Silinir...' : 'Paylaşımı sil'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Media Frame */}
      <div
        className={`relative w-full ${getAspectClass(post.aspectRatio)} max-h-[620px] bg-zinc-100 dark:bg-zinc-950 overflow-hidden`}
      >
        <MediaRenderer
          mediaType={post.mediaType}
          mediaUrl={post.mediaUrl}
          playbackKey={post.id}
          filterName={post.filterName}
          alt={post.caption || `${post.authorUsername} paylaşımı`}
          autoPlayVideo={post.mediaType === 'video'}
          onVideoTap={post.mediaType === 'video' ? () => onOpenDetail(post) : undefined}
          onDoubleClick={handleDoubleTap}
          onBecameActive={
            post.mediaType === 'video' && onVideoBecameActive
              ? () => onVideoBecameActive(post)
              : undefined
          }
        />
        {heartBurst && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <Heart className="w-20 h-20 text-white fill-rose-600 drop-shadow-lg animate-ping" />
          </div>
        )}
        {taggedMentions.length > 0 && (
          <div className="absolute bottom-3 left-3 z-10 flex flex-col items-start gap-1.5">
            {showTaggedUsers && (
              <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                {taggedMentions.map((handle) => {
                  const found = creators.find(
                    (c) => c.username.toLowerCase() === handle
                  );
                  return (
                    <button
                      key={handle}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (found) onSelectAuthor(found.uid);
                        else onSelectUsername?.(handle);
                      }}
                      className="px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-sm text-white text-xs font-semibold hover:bg-black cursor-pointer"
                    >
                      @{found ? found.username : handle}
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowTaggedUsers((v) => !v);
              }}
              aria-label="İşarələnmiş insanlar"
              className="w-7 h-7 rounded-full bg-black/70 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-sm shadow cursor-pointer"
            >
              <Tag className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Action Bar */}
      <div className="px-4 pt-3 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => (canInteract ? onToggleLike(post) : onRequireAuth())}
            aria-label={isLiked ? 'Bəyənməni geri al' : 'Bəyən'}
            className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Heart
              className={`w-6 h-6 transition-transform active:scale-90 ${
                isLiked
                  ? 'text-rose-600 fill-rose-600'
                  : 'text-zinc-800 dark:text-zinc-200'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => onOpenDetail(post)}
            aria-label="Şərhlər"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
          >
            <MessageCircle className="w-6 h-6" />
          </button>
          {onToggleRepost && (
            <button
              type="button"
              onClick={() => (canInteract ? onToggleRepost(post) : onRequireAuth())}
              aria-label={isReposted ? 'Yenidən paylaşımı geri al' : 'Yenidən paylaş'}
              title={isReposted ? 'Yenidən paylaşımı geri al' : 'Yenidən paylaş (Repost)'}
              className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Repeat2
                className={`w-5 h-5 transition-transform active:scale-90 ${
                  isReposted
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-800 dark:text-zinc-200'
                }`}
              />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShareSheetOpen(true)}
            aria-label="Paylaş"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
          >
            <Share2 className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => (canInteract ? onToggleBookmark(post) : onRequireAuth())}
          aria-label={isSaved ? 'Saxlananlardan çıxar' : 'Yadda saxla'}
          className="min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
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

      {/* Counts & Caption */}
      <div className="px-4 pb-3 space-y-1.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-zinc-50 tabular-nums">
          {isOwner && onViewLikers && post.likesCount > 0 ? (
            <button
              type="button"
              onClick={() => onViewLikers(post)}
              className="hover:underline cursor-pointer inline-flex items-center gap-1.5 text-left"
            >
              <span>{post.likesCount} bəyənmə</span>
              <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                · Kimlər?
              </span>
            </button>
          ) : (
            <span>{post.likesCount} bəyənmə</span>
          )}
        </div>

        {editing ? (
          <form onSubmit={handleSaveEdit} className="space-y-2 pt-1">
            <input
              type="text"
              value={editLocation}
              onChange={(e) => setEditLocation(e.target.value)}
              maxLength={80}
              placeholder="Məkan (məs: Bakı)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
            <div className="relative">
              <textarea
                value={editCaption}
                onChange={(e) => setEditCaption(e.target.value)}
                maxLength={2200}
                rows={2}
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
              />
              <TagAutocompletePopover
                value={editCaption}
                onChange={setEditCaption}
                creators={creators}
                posts={posts}
                currentUserId={currentUserId}
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingEdit}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {savingEdit ? 'Saxlanılır...' : 'Yadda saxla'}
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditing(false);
                  setCardError('');
                }}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
              >
                Ləğv et
              </button>
            </div>
          </form>
        ) : (
          post.caption && (
            <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
              <button
                type="button"
                onClick={() => onSelectAuthor(post.authorId)}
                className="font-semibold text-zinc-950 dark:text-zinc-50 mr-1.5 hover:underline cursor-pointer"
              >
                {post.authorUsername}
              </button>
              <RichTagText
                text={post.caption}
                creators={creators}
                onSelectHashtag={onSelectHashtag}
                onSelectAuthor={onSelectAuthor}
                onSelectUsername={onSelectUsername}
              />
            </p>
          )
        )}

        <button
          type="button"
          onClick={() => onOpenDetail(post)}
          className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer tabular-nums"
        >
          {post.commentsCount > 0
            ? `${post.commentsCount} şərhə bax`
            : 'Şərh əlavə et'}
        </button>

        {cardError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{cardError}</p>
        )}
      </div>

      {/* Inline Comment Form */}
      {!post.isDemo && (
        commentsAllowed || isOwner ? (
          <form
            onSubmit={handleSubmitComment}
            className="relative border-t border-zinc-100 dark:border-zinc-800/80 px-4 py-2.5 flex items-center gap-2"
          >
            <TagAutocompletePopover
              value={commentText}
              onChange={setCommentText}
              creators={creators}
              posts={posts}
              currentUserId={currentUserId}
              position="top"
            />
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              maxLength={500}
              placeholder={
                !commentsAllowed && isOwner
                  ? 'Şərhlər bağlıdır (yalnız sən yaza bilərsən)'
                  : canInteract
                    ? 'Şərh yaz... (@ və ya # istifadə et)'
                    : 'Şərh yazmaq üçün daxil olun'
              }
              className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
            />
            {commentText.trim().length > 0 && (
              <button
                type="submit"
                disabled={submittingComment}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50 px-2 py-1 cursor-pointer"
              >
                Göndər
              </button>
            )}
            {!commentsAllowed && isOwner && onUpdatePostPrivacy && (
              <button
                type="button"
                onClick={() =>
                  void onUpdatePostPrivacy(post.id, {
                    visibility: post.visibility || 'public',
                    allowComments: true,
                    allowDownload: post.allowDownload !== false,
                  })
                }
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Şərhləri aç
              </button>
            )}
          </form>
        ) : (
          <div className="border-t border-zinc-100 dark:border-zinc-800/80 px-4 py-2.5 flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Bu paylaşımda şərhlər bağlanıb</span>
          </div>
        )
      )}

      {shareSheetOpen && (
        <VideoShareSheet
          post={post}
          canInteract={canInteract}
          creators={creators}
          currentUserId={currentUserId}
          modalMode="fixed"
          onClose={() => setShareSheetOpen(false)}
          onSendToFriend={onSendToFriend}
          onAddToStory={onAddToStory}
          onOpenPrivacy={
            isOwner && !post.isDemo && onUpdatePostPrivacy
              ? () => setPrivacyOpen(true)
              : undefined
          }
          onRequireAuth={onRequireAuth}
          onToast={showShareToast}
        />
      )}

      {shareToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-zinc-900/95 border border-white/15 text-white text-xs font-medium shadow-xl pointer-events-none max-w-[90vw] truncate">
          {shareToast}
        </div>
      )}

      {privacyOpen && onUpdatePostPrivacy && (
        <PostPrivacySheet
          post={post}
          onSave={onUpdatePostPrivacy}
          onClose={() => setPrivacyOpen(false)}
        />
      )}
    </article>
  );
}
