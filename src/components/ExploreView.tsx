import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Eye,
  Film,
  Hash,
  Heart,
  MessageCircle,
  MousePointerClick,
  Play,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import {
  extractHashtags,
  loadExploreSignals,
  recordExplorePostInteraction,
  recordExploreSearchQuery,
  runExploreAlgorithm,
  runVipAuraLiveDiscovery,
  saveExploreSignals,
  toggleFollowExploreTag,
  type ExploreRankedPost,
  type ExploreUserSignals,
} from '../lib/exploreAlgorithm';
import { formatCompactCount } from '../lib/validation';
import type { LiveStream, Post, UserProfile } from '../types';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import { MediaRenderer, UserAvatar } from './MediaRenderer';
import { useLivePresence } from '../lib/livePresenceContext';

interface ExploreViewProps {
  posts: Post[];
  creators: UserProfile[];
  liveStreams?: LiveStream[];
  currentUserId?: string;
  likedPostIds: Set<string>;
  savedPostIds: Set<string>;
  followingIds: Set<string>;
  interestedPostIds: Set<string>;
  hiddenPostIds: Set<string>;
  canInteract: boolean;
  signalRevision?: number;
  externalSearch?: { query: string; seq: number } | null;
  onOpenDetail: (post: Post, videoQueue?: Post[]) => void;
  onSelectAuthor: (authorId: string) => void;
  onToggleFollow: (targetUid: string) => Promise<void> | void;
  onToggleInterested?: (post: Post) => void;
  onHidePost?: (post: Post) => void;
  onRestoreHiddenReels?: () => void;
  onOpenLiveStream?: (stream: LiveStream) => void;
  onRequireAuth: () => void;
}

type SearchResultTab = 'top' | 'accounts' | 'reels' | 'tags';

interface MosaicChunk {
  chunkIndex: number;
  items: ExploreRankedPost[];
  tallPostId: string | null;
  tallOnRight: boolean;
}

function buildMosaicChunks(items: ExploreRankedPost[]): MosaicChunk[] {
  const chunks: MosaicChunk[] = [];
  for (let i = 0; i < items.length; i += 5) {
    const slice = items.slice(i, i + 5);
    const chunkIndex = Math.floor(i / 5);
    if (slice.length === 5) {
      const preferredVideo = slice.find((entry) => entry.post.mediaType === 'video');
      const tallEntry = preferredVideo || slice[2];
      chunks.push({
        chunkIndex,
        items: slice,
        tallPostId: tallEntry.post.id,
        tallOnRight: chunkIndex % 2 === 0,
      });
    } else {
      chunks.push({
        chunkIndex,
        items: slice,
        tallPostId: null,
        tallOnRight: false,
      });
    }
  }
  return chunks;
}

export function ExploreView({
  posts,
  creators,
  liveStreams = [],
  currentUserId,
  likedPostIds,
  savedPostIds,
  followingIds,
  interestedPostIds,
  hiddenPostIds,
  canInteract,
  signalRevision = 0,
  externalSearch = null,
  onOpenDetail,
  onSelectAuthor,
  onToggleFollow,
  onRestoreHiddenReels,
  onOpenLiveStream,
  onRequireAuth,
}: ExploreViewProps) {
  const { liveByHostId, promptOpenLiveForAvatar } = useLivePresence();
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchTab, setSearchTab] = useState<SearchResultTab>('top');
  const [shuffleSeed, setShuffleSeed] = useState<number>(() =>
    Math.floor(Date.now() / 60000)
  );
  const [signals, setSignals] = useState<ExploreUserSignals>(() =>
    loadExploreSignals(currentUserId)
  );
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSignals(loadExploreSignals(currentUserId));
  }, [currentUserId, signalRevision]);

  useEffect(() => {
    if (!externalSearch?.seq) return;
    const clean = externalSearch.query.trim();
    if (!clean) return;
    setSearch(clean);
    setSearchFocused(true);
    setSearchTab('top');
    const updated = recordExploreSearchQuery(clean, currentUserId);
    setSignals(updated);
  }, [externalSearch, currentUserId]);

  const creatorMap = useMemo(
    () => new Map(creators.map((c) => [c.uid, c])),
    [creators]
  );

  const algorithmResult = useMemo(
    () =>
      runExploreAlgorithm({
        posts,
        creators,
        currentUserId,
        likedPostIds,
        savedPostIds,
        followingIds,
        interestedPostIds,
        hiddenPostIds,
        mode: 'for_you',
        topic: 'all',
        mediaFilter: 'all',
        searchQuery: search,
        shuffleSeed,
        signals,
      }),
    [
      posts,
      creators,
      currentUserId,
      likedPostIds,
      savedPostIds,
      followingIds,
      interestedPostIds,
      hiddenPostIds,
      search,
      shuffleSeed,
      signals,
    ]
  );

  const { rankedPosts, matchingCreators, trendingTags } = algorithmResult;

  const rankedVideos = useMemo(
    () => rankedPosts.filter((r) => r.post.mediaType === 'video').map((r) => r.post),
    [rankedPosts]
  );

  const allExploreVideos = useMemo(
    () => posts.filter((p) => p.mediaType === 'video' && !hiddenPostIds.has(p.id)),
    [posts, hiddenPostIds]
  );

  const activeLive = useMemo(
    () =>
      runVipAuraLiveDiscovery({
        liveStreams,
        followingIds,
        creators,
        currentUserId,
        signals,
      }),
    [liveStreams, followingIds, creators, currentUserId, signals]
  );

  const mosaicChunks = useMemo(
    () => buildMosaicChunks(rankedPosts),
    [rankedPosts]
  );

  const allTagCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const post of posts) {
      for (const tag of extractHashtags(post.caption)) {
        map.set(tag, (map.get(tag) || 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);
  }, [posts]);

  const matchingTags = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, '');
    if (!q) return trendingTags;
    return allTagCounts.filter((item) => item.tag.replace(/^#/, '').includes(q));
  }, [allTagCounts, trendingTags, search]);

  const suggestedCreators = useMemo(() => {
    return [...creators]
      .filter((c) => c.uid !== currentUserId)
      .sort((a, b) => {
        const af = followingIds.has(a.uid) ? 0 : 1;
        const bf = followingIds.has(b.uid) ? 0 : 1;
        if (af !== bf) return bf - af;
        return b.followersCount - a.followersCount;
      })
      .slice(0, 6);
  }, [creators, currentUserId, followingIds]);

  const trimmedQuery = search.trim();
  const isSearchMode = searchFocused || trimmedQuery.length > 0;

  const commitSearchQuery = (val: string) => {
    const trimmed = val.trim();
    if (trimmed.length >= 2) {
      const updated = recordExploreSearchQuery(trimmed, currentUserId);
      setSignals(updated);
    }
  };

  const removeRecentSearch = (target: string) => {
    const next: ExploreUserSignals = {
      ...signals,
      recentSearches: signals.recentSearches.filter(
        (item) => item.toLowerCase() !== target.toLowerCase()
      ),
    };
    saveExploreSignals(next, currentUserId);
    setSignals(next);
  };

  const clearAllRecentSearches = () => {
    const next: ExploreUserSignals = {
      ...signals,
      recentSearches: [],
    };
    saveExploreSignals(next, currentUserId);
    setSignals(next);
  };

  const exitSearchMode = () => {
    setSearch('');
    setSearchFocused(false);
    setSearchTab('top');
    searchInputRef.current?.blur();
  };

  const handleOpenPost = (post: Post) => {
    if (trimmedQuery) {
      commitSearchQuery(trimmedQuery);
    }
    const updated = recordExplorePostInteraction(
      post,
      'open',
      currentUserId,
      creatorMap.get(post.authorId)
    );
    setSignals(updated);
    const videoQueue =
      post.mediaType === 'video'
        ? rankedVideos.length > 1
          ? rankedVideos
          : [post, ...allExploreVideos.filter((v) => v.id !== post.id)]
        : undefined;
    onOpenDetail(post, videoQueue);
  };

  const renderTile = (
    post: Post,
    options: { tall?: boolean; tallOnRight?: boolean; portraitReel?: boolean } = {}
  ) => {
    const { tall = false, tallOnRight = false, portraitReel = false } = options;
    const sizeClass = portraitReel
      ? 'aspect-[9/16] w-full'
      : tall
        ? `${tallOnRight ? 'col-start-3' : 'col-start-1'} row-start-1 row-span-2 h-full w-full min-h-0`
        : 'aspect-square w-full';

    return (
      <div
        key={post.id}
        role="button"
        tabIndex={0}
        onClick={() => handleOpenPost(post)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenPost(post);
          }
        }}
        className={`group relative overflow-hidden bg-zinc-100 dark:bg-zinc-900 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${sizeClass}`}
      >
        <div className={tall ? 'absolute inset-0' : 'w-full h-full'}>
          <MediaRenderer
            mediaType={post.mediaType}
            mediaUrl={post.mediaUrl}
            filterName={post.filterName}
            alt={post.caption || post.authorUsername}
            thumbnailMode
          />
        </div>

        {post.mediaType === 'video' && (
          <span
            aria-hidden="true"
            className="absolute top-2 right-2 text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)] pointer-events-none"
          >
            {portraitReel ? (
              <Play className="w-4 h-4 fill-white/90" />
            ) : (
              <Film className="w-4 h-4" />
            )}
          </span>
        )}

        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-white text-sm font-semibold tabular-nums pointer-events-none">
          <span className="flex items-center gap-1.5">
            <Heart className="w-4 h-4 fill-white" />
            {post.likesCount}
          </span>
          <span className="flex items-center gap-1.5">
            <MessageCircle className="w-4 h-4 fill-white" />
            {post.commentsCount}
          </span>
        </div>
      </div>
    );
  };

  const renderCreatorRow = (creator: UserProfile) => {
    const isFollowing = followingIds.has(creator.uid);
    const isDemo = creator.uid.startsWith('demo_');
    const creatorLive = liveByHostId.get(creator.uid);
    return (
      <div
        key={creator.uid}
        className="flex items-center justify-between gap-3 py-2 min-h-[56px]"
      >
        <button
          type="button"
          onClick={() => {
            if (trimmedQuery) commitSearchQuery(trimmedQuery);
            if (creatorLive) {
              promptOpenLiveForAvatar(creatorLive, () =>
                onSelectAuthor(creator.uid)
              );
              return;
            }
            onSelectAuthor(creator.uid);
          }}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
        >
          <UserAvatar
            src={creator.avatarUrl}
            name={creator.displayName}
            size="md"
            isLive={Boolean(creatorLive)}
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-1 truncate">
              <span className="truncate">{creator.username}</span>
              {creator.isVerifiedBadge && (
                <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />
              )}
              {creator.isBusinessVerified && (
                <BusinessVerifiedBadge
                  size="md"
                  businessName={creator.businessName}
                />
              )}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {creator.displayName}
              {creator.followersCount > 0 && (
                <span> · {formatCompactCount(creator.followersCount)} izləyici</span>
              )}
            </div>
          </div>
        </button>

        {!isDemo && (
          <button
            type="button"
            onClick={() =>
              canInteract ? void onToggleFollow(creator.uid) : onRequireAuth()
            }
            className={`px-4 min-h-[34px] rounded-lg text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
              isFollowing
                ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                : 'bg-sky-500 hover:bg-sky-600 text-white'
            }`}
          >
            {isFollowing ? 'İzlənilir' : 'İzlə'}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto -mt-2 space-y-3">
      {/* Instagram-style single Search Bar */}
      <div className="flex items-center gap-2">
        {isSearchMode && (
          <button
            type="button"
            onClick={exitSearchMode}
            aria-label="Kəşf et bölməsinə qayıt"
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:opacity-70 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (trimmedQuery) {
              commitSearchQuery(trimmedQuery);
            }
            searchInputRef.current?.blur();
          }}
          className="relative flex-1"
        >
          <Search className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={search}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!searchFocused) setSearchFocused(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                exitSearchMode();
              }
            }}
            placeholder="Axtar"
            className="w-full h-10 pl-10 pr-10 text-sm rounded-xl bg-zinc-100 dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-300 dark:focus:ring-zinc-700"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                searchInputRef.current?.focus();
              }}
              aria-label="Axtarışı təmizlə"
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </form>
      </div>

      {/* SEARCH VIEW (Instagram-style recent searches + tabbed results) */}
      {isSearchMode ? (
        !trimmedQuery ? (
          <div className="space-y-5 pt-1">
            {signals.recentSearches.length > 0 && (
              <section className="space-y-1">
                <div className="flex items-center justify-between py-1">
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    Son axtarışlar
                  </h2>
                  <button
                    type="button"
                    onClick={clearAllRecentSearches}
                    className="text-xs font-semibold text-sky-500 hover:text-sky-600 py-1 px-1 cursor-pointer"
                  >
                    Hamısını sil
                  </button>
                </div>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {signals.recentSearches.map((q) => (
                    <div
                      key={`recent-${q}`}
                      className="flex items-center justify-between gap-2 min-h-[48px]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSearch(q);
                          commitSearchQuery(q);
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 py-2 text-left cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-full border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 dark:text-zinc-400 shrink-0">
                          <Search className="w-4 h-4" />
                        </div>
                        <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {q}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRecentSearch(q)}
                        aria-label={`${q} axtarışını sil`}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {trendingTags.length > 0 && (
              <section className="space-y-1">
                <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 py-1">
                  Populyar teqlər
                </h2>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {trendingTags.slice(0, 6).map((item) => (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => {
                        setSearch(item.tag);
                        commitSearchQuery(item.tag);
                      }}
                      className="w-full flex items-center gap-3 py-2 min-h-[52px] text-left cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900/50 rounded-lg px-1 -mx-1 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-full border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
                        <Hash className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                          {item.tag}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {item.count} paylaşım
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {suggestedCreators.length > 0 && (
              <section className="space-y-1">
                <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 py-1">
                  Hesablar
                </h2>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {suggestedCreators.map(renderCreatorRow)}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {/* Instagram Search Underlined Tabs */}
            <div className="grid grid-cols-4 border-b border-zinc-200 dark:border-zinc-800">
              {(
                [
                  { id: 'top', label: 'Əsas' },
                  { id: 'accounts', label: 'Hesablar' },
                  { id: 'reels', label: 'Reels' },
                  { id: 'tags', label: 'Teqlər' },
                ] as const
              ).map((t) => {
                const active = searchTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSearchTab(t.id)}
                    className={`min-h-[44px] text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
                        : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* #Hashtag Follow Card when searching a hashtag */}
            {trimmedQuery.startsWith('#') && trimmedQuery.length > 1 && (() => {
              const activeTag = trimmedQuery.toLowerCase();
              const isTagFollowed = signals.followedTags?.includes(activeTag) ?? false;
              return (
                <div className="flex items-center justify-between gap-3 py-2 border-b border-zinc-100 dark:border-zinc-900">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-full border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-900 dark:text-zinc-100 shrink-0">
                      <Hash className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-zinc-950 dark:text-zinc-50 truncate">
                        {activeTag}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {rankedPosts.length} paylaşım
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = toggleFollowExploreTag(activeTag, currentUserId);
                      setSignals(updated);
                    }}
                    className={`px-4 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                      isTagFollowed
                        ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                        : 'bg-sky-500 hover:bg-sky-600 text-white'
                    }`}
                  >
                    {isTagFollowed ? 'İzlənilir' : 'Teqi izlə'}
                  </button>
                </div>
              );
            })()}

            {searchTab === 'accounts' && (
              matchingCreators.length === 0 ? (
                <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400 flex flex-col items-center gap-2">
                  <UserRound className="w-8 h-8 text-zinc-400" />
                  <span>Hesab tapılmadı</span>
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {matchingCreators.map(renderCreatorRow)}
                </div>
              )
            )}

            {searchTab === 'tags' && (
              matchingTags.length === 0 ? (
                <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  Uyğun teq tapılmadı
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {matchingTags.map((item) => (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => {
                        setSearch(item.tag);
                        setSearchTab('top');
                        commitSearchQuery(item.tag);
                      }}
                      className="w-full flex items-center gap-3 py-2 min-h-[52px] text-left cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
                        <Hash className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                          {item.tag}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {item.count} paylaşım
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )
            )}

            {searchTab === 'reels' && (
              rankedVideos.length === 0 ? (
                <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  Uyğun Reels videosu tapılmadı
                </div>
              ) : (
                <div className="-mx-4 sm:mx-0 grid grid-cols-3 gap-[2px] sm:gap-1">
                  {rankedVideos.map((post) => renderTile(post, { portraitReel: true }))}
                </div>
              )
            )}

            {searchTab === 'top' && (
              <div className="space-y-4">
                {matchingCreators.length > 0 && (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
                    {matchingCreators.slice(0, 3).map(renderCreatorRow)}
                    {matchingCreators.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setSearchTab('accounts')}
                        className="w-full py-2.5 text-xs font-semibold text-sky-500 text-left cursor-pointer"
                      >
                        Bütün hesabları gör ({matchingCreators.length})
                      </button>
                    )}
                  </div>
                )}

                {rankedPosts.length === 0 && matchingCreators.length === 0 ? (
                  <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    "{trimmedQuery}" üzrə nəticə tapılmadı
                  </div>
                ) : rankedPosts.length > 0 ? (
                  <div className="-mx-4 sm:mx-0 space-y-[2px] sm:space-y-1">
                    {mosaicChunks.map((chunk) =>
                      chunk.tallPostId ? (
                        <div
                          key={`search-chunk-${chunk.chunkIndex}`}
                          className="grid grid-cols-3 grid-rows-2 grid-flow-dense gap-[2px] sm:gap-1"
                        >
                          {chunk.items.map(({ post }) =>
                            renderTile(post, {
                              tall: post.id === chunk.tallPostId,
                              tallOnRight: chunk.tallOnRight,
                            })
                          )}
                        </div>
                      ) : (
                        <div
                          key={`search-chunk-${chunk.chunkIndex}`}
                          className="grid grid-cols-3 gap-[2px] sm:gap-1"
                        >
                          {chunk.items.map(({ post }) => renderTile(post))}
                        </div>
                      )
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )
      ) : (
        /* IDLE INSTAGRAM EXPLORE MOSAIC */
        <>
          {activeLive.length > 0 && onOpenLiveStream && (
            <section className="space-y-2 py-1">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-amber-500 text-white text-[10px] font-bold tracking-wide">
                    <Sparkles className="w-2.5 h-2.5" />
                    VipAura Canlı Kəşf
                  </span>
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {activeLive.length} canlı yayım
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-zinc-400 dark:text-zinc-500">
                  Klik &amp; aktivlik sıralaması
                </span>
              </div>

              <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1">
                {activeLive.map(({ stream: live, tagAz }) => {
                  const tapsCount = Math.max(0, live.screenTapsCount || 0);
                  return (
                    <button
                      key={live.id}
                      type="button"
                      onClick={() => onOpenLiveStream(live)}
                      className="group flex flex-col justify-between gap-2 min-w-[152px] max-w-[172px] p-2.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-rose-500/60 dark:hover:border-rose-500/60 transition-all text-left shrink-0 cursor-pointer shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="relative p-[2px] rounded-full bg-gradient-to-tr from-pink-600 via-rose-500 to-amber-400 shrink-0">
                          <div className="rounded-full p-[1.5px] bg-white dark:bg-zinc-950">
                            <UserAvatar
                              src={live.hostAvatarUrl}
                              name={live.hostDisplayName}
                              size="sm"
                            />
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-rose-600 to-pink-600 text-white text-[9px] font-extrabold tracking-tight flex items-center gap-0.5 shrink-0">
                          <Radio className="w-2.5 h-2.5" />
                          CANLI
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs font-bold text-zinc-950 dark:text-zinc-50 truncate">
                          @{live.hostUsername}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {live.title || tagAz}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-zinc-100 dark:border-zinc-800/80 text-[10px] font-semibold tabular-nums">
                        <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
                          <Eye className="w-3 h-3 text-rose-500" />
                          {live.viewersCount}
                        </span>
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <MousePointerClick className="w-3 h-3" />
                          {tapsCount.toLocaleString('az-AZ')}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {rankedPosts.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Hazırda göstəriləcək paylaşım yoxdur.
              </p>
              {hiddenPostIds.size > 0 && onRestoreHiddenReels && (
                <button
                  type="button"
                  onClick={onRestoreHiddenReels}
                  className="px-4 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold text-zinc-900 dark:text-zinc-100 cursor-pointer"
                >
                  Gizlədilənləri göstər ({hiddenPostIds.size})
                </button>
              )}
            </div>
          ) : (
            <div className="-mx-4 sm:mx-0 space-y-[2px] sm:space-y-1">
              {mosaicChunks.map((chunk) =>
                chunk.tallPostId ? (
                  <div
                    key={`chunk-${chunk.chunkIndex}`}
                    className="grid grid-cols-3 grid-rows-2 grid-flow-dense gap-[2px] sm:gap-1"
                  >
                    {chunk.items.map(({ post }) =>
                      renderTile(post, {
                        tall: post.id === chunk.tallPostId,
                        tallOnRight: chunk.tallOnRight,
                      })
                    )}
                  </div>
                ) : (
                  <div
                    key={`chunk-${chunk.chunkIndex}`}
                    className="grid grid-cols-3 gap-[2px] sm:gap-1"
                  >
                    {chunk.items.map(({ post }) => renderTile(post))}
                  </div>
                )
              )}

              <div className="pt-5 pb-4 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setShuffleSeed((s) => s + 1)}
                  className="inline-flex items-center gap-2 px-4 min-h-[40px] rounded-xl text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Kəşf et lentini yenilə
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
