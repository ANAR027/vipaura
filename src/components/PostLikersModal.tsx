import React, { useEffect, useMemo, useState } from 'react';
import { Heart, Loader2, Search, UserCheck, UserPlus, X } from 'lucide-react';
import { fetchPostLikers, type PostLikerEntry } from '../lib/forsajService';
import { formatRelativeTimeAz } from '../lib/validation';
import type { Post, UserProfile } from '../types';
import { UserAvatar } from './MediaRenderer';

interface PostLikersModalProps {
  post: Post;
  currentUserId?: string;
  knownProfiles: UserProfile[];
  followingIds: Set<string>;
  onToggleFollow: (targetUid: string) => Promise<void> | void;
  onSelectAuthor: (uid: string) => void;
  onClose: () => void;
}

export function PostLikersModal({
  post,
  currentUserId,
  knownProfiles,
  followingIds,
  onToggleFollow,
  onSelectAuthor,
  onClose,
}: PostLikersModalProps) {
  const [likers, setLikers] = useState<PostLikerEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const isAuthor = Boolean(currentUserId && currentUserId === post.authorId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  useEffect(() => {
    if (!isAuthor || post.isDemo) return;
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');

    void fetchPostLikers(post.id, knownProfiles)
      .then((entries) => {
        if (!cancelled) {
          setLikers(entries);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg('Bəyənənlər siyahısı yüklənmədi. Yenidən cəhd edin.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthor, post.id, post.isDemo, knownProfiles, reloadTick]);

  const filteredLikers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return likers;
    return likers.filter(
      (entry) =>
        entry.profile.username.toLowerCase().includes(q) ||
        entry.profile.displayName.toLowerCase().includes(q)
    );
  }, [likers, searchQuery]);

  if (!isAuthor) return null;

  const handleFollowAction = async (targetUid: string) => {
    if (busyUid === targetUid) return;
    setBusyUid(targetUid);
    try {
      await onToggleFollow(targetUid);
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div
      data-no-reel-swipe="true"
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[76vh] sm:h-[540px] rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="w-9" />
          <div className="text-center min-w-0">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 flex items-center justify-center gap-1.5">
              <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
              <span>Bəyənənlər</span>
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              Yalnız müəllif üçün · {Math.max(post.likesCount, likers.length)} bəyənmə
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {post.isDemo ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2.5">
            <Heart className="w-8 h-8 text-zinc-400" />
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Nümunə paylaşım
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs leading-relaxed">
              Öz paylaşdığınız video və fotoları bəyənən real istifadəçilər burada görünür.
            </p>
          </div>
        ) : (
          <>
            {likers.length > 4 && (
              <div className="p-3 border-b border-zinc-100 dark:border-zinc-900">
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="İstifadəçi axtar..."
                    className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-3 py-2">
              {loading && likers.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-xs">Yüklənir...</span>
                </div>
              ) : errorMsg ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
                  <p className="text-xs text-rose-500">{errorMsg}</p>
                  <button
                    type="button"
                    onClick={() => setReloadTick((n) => n + 1)}
                    className="px-4 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
                  >
                    Yenidən yoxla
                  </button>
                </div>
              ) : filteredLikers.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 text-zinc-500 dark:text-zinc-400">
                  <Heart className="w-8 h-8 opacity-50" />
                  <p className="text-xs font-medium">
                    {searchQuery.trim()
                      ? 'Axtarışa uyğun istifadəçi tapılmadı.'
                      : 'Hələ heç kim bəyənməyib.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredLikers.map(({ profile: u, likedAtMs }) => {
                    const isSelf = currentUserId === u.uid;
                    const isFollowingUser = followingIds.has(u.uid);
                    const isBusy = busyUid === u.uid;
                    return (
                      <div
                        key={u.uid}
                        className="flex items-center justify-between gap-3 px-2 py-2 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900/70 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectAuthor(u.uid);
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <UserAvatar
                            src={u.avatarUrl}
                            name={u.displayName}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                              @{u.username}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                              {u.displayName}
                              {likedAtMs > 0
                                ? ` · ${formatRelativeTimeAz(likedAtMs)}`
                                : ''}
                            </div>
                          </div>
                        </button>

                        {isSelf ? (
                          <span className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                            Sən
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleFollowAction(u.uid)}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                              isFollowingUser
                                ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                                : 'bg-sky-500 hover:bg-sky-600 text-white'
                            }`}
                          >
                            {isFollowingUser ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                İzlənilir
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3.5 h-3.5" />
                                İzlə
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
