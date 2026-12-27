import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpLeft,
  BadgeCheck,
  Clock,
  Eye,
  Flame,
  MessageCircle,
  Play,
  Radio,
  RefreshCw,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import {
  extractHashtags,
  loadExploreSignals,
  recordExploreSearchQuery,
  saveExploreSignals,
  type ExploreUserSignals,
} from '../lib/exploreAlgorithm';
import { searchPublicUsers } from '../lib/forsajService';
import { formatCompactCount } from '../lib/validation';
import type { LiveStream, Post, UserProfile } from '../types';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import { MediaRenderer, UserAvatar } from './MediaRenderer';

interface TikTokUserSearchModalProps {
  creators: UserProfile[];
  posts: Post[];
  liveStreams?: LiveStream[];
  currentUserId?: string;
  followingIds: Set<string>;
  canInteract: boolean;
  initialQuery?: string;
  onSelectAuthor: (authorId: string) => void;
  onToggleFollow: (targetUid: string) => Promise<void> | void;
  onMessageUser?: (target: UserProfile) => void;
  onOpenDetail: (post: Post, videoQueue?: Post[]) => void;
  onOpenLiveStream?: (stream: LiveStream) => void;
  onRequireAuth: () => void;
  onClose: () => void;
}

type TikTokSearchTab = 'users' | 'top' | 'live' | 'videos';
type UserFilterPill = 'all' | 'verified' | 'live';

export function TikTokUserSearchModal({
  creators,
  posts,
  liveStreams = [],
  currentUserId,
  followingIds,
  canInteract,
  initialQuery = '',
  onSelectAuthor,
  onToggleFollow,
  onMessageUser,
  onOpenDetail,
  onOpenLiveStream,
  onRequireAuth,
  onClose,
}: TikTokUserSearchModalProps) {
  const [queryText, setQueryText] = useState(initialQuery);
  const [submitted, setSubmitted] = useState(Boolean(initialQuery.trim()));
  const [activeTab, setActiveTab] = useState<TikTokSearchTab>('users');
  const [userFilter, setUserFilter] = useState<UserFilterPill>('all');
  const [results, setResults] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [signals, setSignals] = useState<ExploreUserSignals>(() =>
    loadExploreSignals(currentUserId)
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const liveByHostId = useMemo(() => {
    const map = new Map<string, LiveStream>();
    for (const s of liveStreams) {
      if (s.status === 'live' && s.hostId) {
        map.set(s.hostId, s);
      }
    }
    return map;
  }, [liveStreams]);

  const runSearch = async (text: string, forceRefresh = false) => {
    const seq = ++searchSeqRef.current;
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const found = await searchPublicUsers(text, creators, {
        forceRefresh,
        maxResults: 60,
      });
      if (seq === searchSeqRef.current) {
        setResults(found);
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    const delay = queryText.trim() ? 180 : 0;
    const timer = window.setTimeout(() => {
      void runSearch(queryText);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [queryText, creators]);

  const trimmedQuery = queryText.trim();
  const normalizedQuery = trimmedQuery.toLowerCase().replace(/^@/, '');

  const visibleUsers = useMemo(() => {
    return results.filter((u) => {
      if (u.uid === currentUserId) return true;
      if (userFilter === 'verified' && !u.isVerifiedBadge && !u.isBusinessVerified) {
        return false;
      }
      if (userFilter === 'live' && !liveByHostId.has(u.uid)) {
        return false;
      }
      return true;
    });
  }, [results, currentUserId, userFilter, liveByHostId]);

  const matchingLiveStreams = useMemo(() => {
    const active = liveStreams.filter((s) => s.status === 'live');
    if (!normalizedQuery) return active;
    return active.filter(
      (s) =>
        s.hostUsername.toLowerCase().includes(normalizedQuery) ||
        s.hostDisplayName.toLowerCase().includes(normalizedQuery) ||
        (s.title || '').toLowerCase().includes(normalizedQuery)
    );
  }, [liveStreams, normalizedQuery]);

  const matchingVideos = useMemo(() => {
    const vids = posts.filter((p) => p.mediaType === 'video');
    if (!normalizedQuery) return vids.slice(0, 24);
    return vids
      .filter(
        (p) =>
          p.authorUsername.toLowerCase().includes(normalizedQuery) ||
          p.authorDisplayName.toLowerCase().includes(normalizedQuery) ||
          (p.caption || '').toLowerCase().includes(normalizedQuery)
      )
      .slice(0, 30);
  }, [posts, normalizedQuery]);

  const trendingTerms = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of posts) {
      for (const tag of extractHashtags(p.caption || '')) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    const tags = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([tag]) => tag);
    const liveHosts = liveStreams
      .filter((s) => s.status === 'live')
      .slice(0, 3)
      .map((s) => `@${s.hostUsername}`);
    return Array.from(new Set([...liveHosts, ...tags])).slice(0, 8);
  }, [posts, liveStreams]);

  const commitSearch = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setQueryText(clean);
    setSubmitted(true);
    const updated = recordExploreSearchQuery(clean, currentUserId);
    setSignals(updated);
    inputRef.current?.blur();
    void runSearch(clean);
  };

  const removeRecent = (item: string) => {
    const next: ExploreUserSignals = {
      ...signals,
      recentSearches: signals.recentSearches.filter(
        (q) => q.toLowerCase() !== item.toLowerCase()
      ),
    };
    saveExploreSignals(next, currentUserId);
    setSignals(next);
  };

  const clearRecents = () => {
    const next: ExploreUserSignals = {
      ...signals,
      recentSearches: [],
    };
    saveExploreSignals(next, currentUserId);
    setSignals(next);
  };

  const handleOpenProfile = (user: UserProfile) => {
    if (trimmedQuery) {
      const updated = recordExploreSearchQuery(
        `@${user.username}`,
        currentUserId
      );
      setSignals(updated);
    }
    onClose();
    onSelectAuthor(user.uid);
  };

  const handleOpenLive = (stream: LiveStream) => {
    if (!canInteract) {
      onRequireAuth();
      return;
    }
    onClose();
    onOpenLiveStream?.(stream);
  };

  const renderUserRow = (user: UserProfile) => {
    const isSelf = currentUserId === user.uid;
    const isFollowing = followingIds.has(user.uid);
    const liveStream = liveByHostId.get(user.uid);

    return (
      <div
        key={user.uid}
        className="flex items-center justify-between gap-3 py-2.5 px-1 rounded-xl hover:bg-zinc-100/80 dark:hover:bg-zinc-900/70 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() =>
              liveStream && onOpenLiveStream
                ? handleOpenLive(liveStream)
                : handleOpenProfile(user)
            }
            className="relative shrink-0 cursor-pointer"
            aria-label={
              liveStream
                ? `@${user.username} canlı yayımını aç`
                : `@${user.username} profilini aç`
            }
          >
            <div
              className={`rounded-full ${
                liveStream
                  ? 'p-[2px] bg-gradient-to-tr from-rose-600 via-pink-500 to-amber-400'
                  : ''
              }`}
            >
              <div
                className={
                  liveStream
                    ? 'rounded-full p-[1.5px] bg-white dark:bg-zinc-950'
                    : ''
                }
              >
                <UserAvatar
                  src={user.avatarUrl}
                  name={user.displayName || user.username}
                  size="md"
                />
              </div>
            </div>
            {liveStream && (
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded bg-rose-600 text-white text-[8px] font-black tracking-wide ring-1 ring-white dark:ring-zinc-950">
                CANLI
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleOpenProfile(user)}
            className="min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate">
                {user.displayName || user.username}
              </span>
              {user.isVerifiedBadge && (
                <BadgeCheck className="w-4 h-4 text-[#0095F6] shrink-0" />
              )}
              {user.isBusinessVerified && (
                <BusinessVerifiedBadge
                  size="md"
                  businessName={user.businessName}
                />
              )}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              @{user.username}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums truncate mt-0.5">
              {formatCompactCount(user.followersCount || 0)} izləyici ·{' '}
              {formatCompactCount(user.postsCount || 0)} paylaşım
            </div>
          </button>
        </div>

        {!isSelf && (
          <div className="flex items-center gap-1.5 shrink-0">
            {isFollowing && onMessageUser && canInteract && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onMessageUser(user);
                }}
                aria-label={`@${user.username} hesabına mesaj yaz`}
                className="min-w-[36px] min-h-[34px] rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                canInteract ? void onToggleFollow(user.uid) : onRequireAuth()
              }
              className={`min-w-[82px] min-h-[34px] px-3.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                isFollowing
                  ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                  : 'bg-[#FE2C55] hover:bg-[#e52349] text-white'
              }`}
            >
              {isFollowing ? 'İzlənilir' : 'İzlə'}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderVideoGrid = (videos: Post[]) => {
    if (videos.length === 0) {
      return (
        <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
          Uyğun video tapılmadı
        </div>
      );
    }
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {videos.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => {
              onClose();
              onOpenDetail(v, videos);
            }}
            className="group relative aspect-[3/4] rounded-xl overflow-hidden bg-zinc-900 text-left cursor-pointer"
          >
            <MediaRenderer
              mediaType={v.mediaType}
              mediaUrl={v.mediaUrl}
              filterName={v.filterName}
              alt={v.caption || v.authorUsername}
              thumbnailMode
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-2.5 space-y-1">
              {v.caption && (
                <p className="text-[11px] text-white line-clamp-2 leading-snug">
                  {v.caption}
                </p>
              )}
              <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-200">
                <span className="truncate font-semibold">
                  @{v.authorUsername}
                </span>
                <span className="inline-flex items-center gap-0.5 tabular-nums shrink-0">
                  <Play className="w-3 h-3 fill-white" />
                  {formatCompactCount(v.likesCount || 0)}
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="İstifadəçi axtarışı"
    >
      {/* TikTok-style Top Search Bar */}
      <div className="shrink-0 border-b border-zinc-200 dark:border-zinc-800/90 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-3 sm:px-5 h-14 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="min-w-[40px] min-h-[40px] -ml-1 rounded-full flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitSearch(queryText);
            }}
            className="relative flex-1 flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="search"
                value={queryText}
                onChange={(e) => {
                  const val = e.target.value;
                  setQueryText(val);
                  if (!val.trim()) setSubmitted(false);
                }}
                placeholder="İstifadəçi, @ad və ya UID axtar..."
                className="w-full h-10 pl-9 pr-9 rounded-lg bg-zinc-100 dark:bg-zinc-900 text-sm text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-300 dark:focus:ring-zinc-700"
              />
              {queryText && (
                <button
                  type="button"
                  onClick={() => {
                    setQueryText('');
                    setSubmitted(false);
                    inputRef.current?.focus();
                  }}
                  aria-label="Təmizlə"
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="submit"
              className="min-h-[38px] px-3 text-sm font-extrabold text-[#FE2C55] hover:opacity-80 cursor-pointer whitespace-nowrap shrink-0"
            >
              Axtar
            </button>
          </form>
        </div>

        {/* TikTok Results Tabs (shown when searching or submitted) */}
        {(submitted || trimmedQuery.length > 0) && (
          <div className="max-w-3xl mx-auto px-3 sm:px-5 grid grid-cols-4 border-t border-zinc-100 dark:border-zinc-900">
            {(
              [
                { id: 'users', label: `İstifadəçilər` },
                { id: 'top', label: 'Əsas' },
                { id: 'live', label: `Canlı` },
                { id: 'videos', label: 'Videolar' },
              ] as const
            ).map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`min-h-[42px] text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                      : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-3.5 sm:px-5 py-4 space-y-5 pb-12">
          {/* IDLE STATE (TikTok Recent Searches + Suggestions + Suggested Users) */}
          {!trimmedQuery && !submitted ? (
            <>
              {signals.recentSearches.length > 0 && (
                <section className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Son axtarışlar
                    </h2>
                    <button
                      type="button"
                      onClick={clearRecents}
                      className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      Hamısını sil
                    </button>
                  </div>
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
                    {signals.recentSearches.slice(0, 8).map((item) => (
                      <div
                        key={`rec-${item}`}
                        className="flex items-center justify-between gap-2 min-h-[44px]"
                      >
                        <button
                          type="button"
                          onClick={() => commitSearch(item)}
                          className="flex items-center gap-3 flex-1 min-w-0 py-2 text-left cursor-pointer"
                        >
                          <Clock className="w-4 h-4 text-zinc-400 shrink-0" />
                          <span className="text-sm font-medium truncate">
                            {item}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRecent(item)}
                          aria-label={`${item} sil`}
                          className="w-9 h-9 flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {trendingTerms.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-[#FE2C55]" />
                    <span>Populyar axtarışlar</span>
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {trendingTerms.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => commitSearch(term)}
                        className="min-h-[34px] px-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Search className="w-3 h-3 text-[#FE2C55]" />
                        <span>{term}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Təklif olunan hesablar ({results.length})
                  </h2>
                  <button
                    type="button"
                    disabled={refreshing}
                    onClick={() => void runSearch('', true)}
                    className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                    />
                    <span>Yenilə</span>
                  </button>
                </div>

                {loading && results.length === 0 ? (
                  <div className="py-10 text-center text-xs text-zinc-500">
                    İstifadəçilər yüklənir...
                  </div>
                ) : results.length === 0 ? (
                  <div className="py-10 text-center text-xs text-zinc-500">
                    Hələ qeydiyyatlı istifadəçi tapılmadı.
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {results.slice(0, 30).map(renderUserRow)}
                  </div>
                )}
              </section>
            </>
          ) : !submitted && trimmedQuery ? (
            /* INSTANT AUTOCOMPLETE SUGGESTIONS (like TikTok while typing) */
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => commitSearch(trimmedQuery)}
                className="w-full flex items-center justify-between gap-3 py-2.5 px-1 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Search className="w-4 h-4 text-[#FE2C55] shrink-0" />
                  <span className="text-sm font-bold truncate">
                    {trimmedQuery}
                  </span>
                </div>
                <ArrowUpLeft className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>

              {loading && results.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  Axtarılır...
                </div>
              ) : results.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-zinc-500 dark:text-zinc-400">
                  <UserRound className="w-8 h-8 mx-auto text-zinc-400" />
                  <div className="text-sm font-semibold">
                    &ldquo;{trimmedQuery}&rdquo; üzrə istifadəçi tapılmadı
                  </div>
                  <p className="text-xs">
                    Başqa @istifadəçi adı, ad və ya UID sınayın.
                  </p>
                </div>
              ) : (
                <div className="pt-1 space-y-0.5">
                  {results.map(renderUserRow)}
                </div>
              )}
            </div>
          ) : (
            /* SUBMITTED TABBED RESULTS */
            <div className="space-y-4">
              {activeTab === 'users' && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `Hamısı (${results.length})` },
                        { id: 'verified', label: 'Təsdiqlənmiş' },
                        { id: 'live', label: `Canlıda (${results.filter((u) => liveByHostId.has(u.uid)).length})` },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setUserFilter(p.id)}
                        className={`min-h-[32px] px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors tabular-nums ${
                          userFilter === p.id
                            ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                            : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {loading ? (
                    <div className="py-12 text-center text-xs text-zinc-500">
                      İstifadəçilər axtarılır...
                    </div>
                  ) : visibleUsers.length === 0 ? (
                    <div className="py-16 text-center space-y-2 text-zinc-500 dark:text-zinc-400">
                      <UserRound className="w-8 h-8 mx-auto text-zinc-400" />
                      <div className="text-sm font-semibold">
                        İstifadəçi tapılmadı
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {visibleUsers.map(renderUserRow)}
                    </div>
                  )}
                </>
              )}

              {activeTab === 'live' && (
                matchingLiveStreams.length === 0 ? (
                  <div className="py-16 text-center space-y-2 text-zinc-500 dark:text-zinc-400">
                    <Radio className="w-8 h-8 mx-auto text-zinc-400" />
                    <div className="text-sm font-semibold">
                      Hazırda uyğun canlı yayım yoxdur
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {matchingLiveStreams.map((live) => (
                      <button
                        key={live.id}
                        type="button"
                        onClick={() => handleOpenLive(live)}
                        className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:border-[#FE2C55]/60 text-left cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="p-[2px] rounded-full bg-gradient-to-tr from-rose-600 via-pink-500 to-amber-400 shrink-0">
                            <div className="rounded-full p-[1.5px] bg-white dark:bg-zinc-950">
                              <UserAvatar
                                src={live.hostAvatarUrl}
                                name={live.hostDisplayName}
                                size="md"
                              />
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">
                              @{live.hostUsername}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                              {live.title || live.hostDisplayName}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="px-2 py-0.5 rounded bg-[#FE2C55] text-white text-[10px] font-extrabold inline-flex items-center gap-1">
                            <Radio className="w-3 h-3" /> CANLI
                          </span>
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1 tabular-nums">
                            <Eye className="w-3 h-3" />
                            {live.viewersCount}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              )}

              {activeTab === 'videos' && renderVideoGrid(matchingVideos)}

              {activeTab === 'top' && (
                <div className="space-y-5">
                  {results.length > 0 && (
                    <section className="space-y-1">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          İstifadəçilər
                        </h3>
                        {results.length > 5 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('users')}
                            className="text-xs font-bold text-[#FE2C55] cursor-pointer"
                          >
                            Hamısına bax ({results.length})
                          </button>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        {results.slice(0, 5).map(renderUserRow)}
                      </div>
                    </section>
                  )}

                  {matchingVideos.length > 0 && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          Videolar
                        </h3>
                        {matchingVideos.length > 6 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('videos')}
                            className="text-xs font-bold text-[#FE2C55] cursor-pointer"
                          >
                            Hamısına bax
                          </button>
                        )}
                      </div>
                      {renderVideoGrid(matchingVideos.slice(0, 6))}
                    </section>
                  )}

                  {results.length === 0 && matchingVideos.length === 0 && (
                    <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
                      &ldquo;{trimmedQuery}&rdquo; üzrə nəticə tapılmadı
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
