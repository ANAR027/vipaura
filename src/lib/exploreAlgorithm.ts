import type { LiveStream, Post, UserProfile } from '../types';

export type ExploreDiscoveryMode =
  | 'for_you'
  | 'trending'
  | 'fresh'
  | 'nearby';

export type ExploreTopicId =
  | 'all'
  | 'auto'
  | 'travel'
  | 'photo'
  | 'food'
  | 'music'
  | 'style'
  | 'tech';

export interface ExploreTopicDef {
  id: ExploreTopicId;
  label: string;
  keywords: string[];
}

export const EXPLORE_TOPICS: ExploreTopicDef[] = [
  { id: 'all', label: 'Hamısı', keywords: [] },
  {
    id: 'auto',
    label: 'Avto & Sürət',
    keywords: [
      'avto',
      'masin',
      'maşın',
      'bmw',
      'mercedes',
      'porsche',
      'drift',
      'suret',
      'sürət',
      'car',
      'auto',
      'supercar',
      'motor',
      'road',
      'gecə çəkilişi',
      'night drive',
    ],
  },
  {
    id: 'travel',
    label: 'Səyahət & Şəhər',
    keywords: [
      'baki',
      'bakı',
      'baku',
      'bulvar',
      'iceriseher',
      'içərişəhər',
      'xezer',
      'xəzər',
      'qafqaz',
      'dag',
      'dağ',
      'seyahet',
      'səyahət',
      'travel',
      'seher',
      'şəhər',
      'gun batimi',
      'gün batımı',
      'sunset',
      'sahil',
      'deniz',
      'dəniz',
    ],
  },
  {
    id: 'photo',
    label: 'Foto & Sənət',
    keywords: [
      'foto',
      'kadr',
      'cekilis',
      'çəkiliş',
      'studio',
      'isik',
      'işıq',
      'minimal',
      'senet',
      'sənət',
      'art',
      'design',
      'dizayn',
      'portrait',
      'portret',
      'qizil saat',
      'qızıl saat',
      'ekslər',
      'siluet',
    ],
  },
  {
    id: 'food',
    label: 'Qəhvə & Qida',
    keywords: [
      'qehve',
      'qəhvə',
      'coffee',
      'espresso',
      'v60',
      'latte',
      'kafe',
      'cafe',
      'restoran',
      'yemek',
      'yemək',
      'metbex',
      'mətbəx',
      'brunch',
      'cay',
      'çay',
      'desert',
    ],
  },
  {
    id: 'music',
    label: 'Musiqi & Reels',
    keywords: [
      '🎵',
      'musiqi',
      'music',
      'mahni',
      'mahnı',
      'ritm',
      'beat',
      'remix',
      'sound',
      'audio',
      'konsert',
      'canli',
      'canlı',
      'dans',
      'dance',
      'reels',
    ],
  },
  {
    id: 'style',
    label: 'Moda & Stil',
    keywords: [
      'stil',
      'style',
      'moda',
      'fashion',
      'look',
      'outfit',
      'saat',
      'watch',
      'luxury',
      'brend',
      'aksesuar',
      'parfum',
      'gundelik',
      'gündəlik',
    ],
  },
  {
    id: 'tech',
    label: 'Texnologiya',
    keywords: [
      'tech',
      'texnologiya',
      'kod',
      'proqram',
      'oyun',
      'game',
      'gaming',
      'ai',
      'setup',
      'telefon',
      'kamera',
      'iphone',
      'android',
    ],
  },
];

interface WeightedTimestamp {
  weight: number;
  ts: number;
}

export interface ExploreUserSignals {
  version: 1;
  topicAffinity: Record<string, WeightedTimestamp>;
  authorAffinity: Record<string, WeightedTimestamp>;
  tagAffinity: Record<string, WeightedTimestamp>;
  locationAffinity: Record<string, WeightedTimestamp>;
  mediaAffinity: {
    image: number;
    video: number;
  };
  seenPostIds: Record<string, number>;
  watchCompletions: Record<string, number>; // postId -> best completion ratio 0..1
  recentSearches: string[];
  mutedTopics: string[];
  mutedAuthors: string[];
  followedTags: string[];
}

export interface ExploreScoreBreakdown {
  total: number;
  interest: number;
  velocity: number;
  novelty: number;
  quality: number;
  reasonLabel: string;
}

export interface ExploreRankedPost {
  post: Post;
  topics: ExploreTopicId[];
  hashtags: string[];
  score: ExploreScoreBreakdown;
}

export interface ExploreAlgorithmInput {
  posts: Post[];
  creators: UserProfile[];
  currentUserId?: string;
  likedPostIds: Set<string>;
  savedPostIds: Set<string>;
  followingIds: Set<string>;
  interestedPostIds: Set<string>;
  hiddenPostIds: Set<string>;
  mode: ExploreDiscoveryMode;
  topic: ExploreTopicId;
  mediaFilter: 'all' | 'image' | 'video';
  searchQuery: string;
  shuffleSeed?: number;
  signals?: ExploreUserSignals;
}

export interface ExploreAlgorithmResult {
  rankedPosts: ExploreRankedPost[];
  matchingCreators: UserProfile[];
  trendingTags: { tag: string; count: number }[];
  orderedTopics: ExploreTopicDef[];
  activeSignalsCount: number;
}

const STORAGE_PREFIX = 'vipaura_explore_signals_v1_';
const HALF_LIFE_MS = 72 * 3600 * 1000; // 72h behavioral decay

function storageKeyFor(userId?: string): string {
  return `${STORAGE_PREFIX}${userId || 'guest'}`;
}

export function createEmptySignals(): ExploreUserSignals {
  return {
    version: 1,
    topicAffinity: {},
    authorAffinity: {},
    tagAffinity: {},
    locationAffinity: {},
    mediaAffinity: { image: 0, video: 0 },
    seenPostIds: {},
    watchCompletions: {},
    recentSearches: [],
    mutedTopics: [],
    mutedAuthors: [],
    followedTags: [],
  };
}

export function loadExploreSignals(userId?: string): ExploreUserSignals {
  try {
    const raw = localStorage.getItem(storageKeyFor(userId));
    if (!raw) return createEmptySignals();
    const parsed = JSON.parse(raw) as Partial<ExploreUserSignals>;
    return {
      version: 1,
      topicAffinity: parsed.topicAffinity || {},
      authorAffinity: parsed.authorAffinity || {},
      tagAffinity: parsed.tagAffinity || {},
      locationAffinity: parsed.locationAffinity || {},
      mediaAffinity: {
        image: Number(parsed.mediaAffinity?.image) || 0,
        video: Number(parsed.mediaAffinity?.video) || 0,
      },
      seenPostIds: parsed.seenPostIds || {},
      watchCompletions: parsed.watchCompletions || {},
      recentSearches: Array.isArray(parsed.recentSearches)
        ? parsed.recentSearches.slice(0, 10)
        : [],
      mutedTopics: Array.isArray(parsed.mutedTopics) ? parsed.mutedTopics : [],
      mutedAuthors: Array.isArray(parsed.mutedAuthors) ? parsed.mutedAuthors : [],
      followedTags: Array.isArray(parsed.followedTags) ? parsed.followedTags : [],
    };
  } catch {
    return createEmptySignals();
  }
}

export function saveExploreSignals(
  signals: ExploreUserSignals,
  userId?: string
): void {
  try {
    // Keep maps bounded so localStorage stays lightweight
    const trimRecord = (
      rec: Record<string, WeightedTimestamp>,
      limit = 60
    ): Record<string, WeightedTimestamp> => {
      const entries = Object.entries(rec)
        .sort((a, b) => b[1].ts - a[1].ts)
        .slice(0, limit);
      return Object.fromEntries(entries);
    };
    const trimNumRecord = (
      rec: Record<string, number>,
      limit = 160
    ): Record<string, number> => {
      const entries = Object.entries(rec)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit);
      return Object.fromEntries(entries);
    };

    const compact: ExploreUserSignals = {
      ...signals,
      topicAffinity: trimRecord(signals.topicAffinity, 30),
      authorAffinity: trimRecord(signals.authorAffinity, 80),
      tagAffinity: trimRecord(signals.tagAffinity, 80),
      locationAffinity: trimRecord(signals.locationAffinity, 50),
      seenPostIds: trimNumRecord(signals.seenPostIds, 180),
      watchCompletions: trimNumRecord(signals.watchCompletions, 120),
      recentSearches: signals.recentSearches.slice(0, 8),
      mutedTopics: signals.mutedTopics.slice(0, 20),
      mutedAuthors: signals.mutedAuthors.slice(0, 60),
      followedTags: (signals.followedTags || []).slice(0, 50),
    };
    localStorage.setItem(storageKeyFor(userId), JSON.stringify(compact));
  } catch {
    // ignore storage quota errors
  }
}

export function resetExploreSignals(userId?: string): ExploreUserSignals {
  const empty = createEmptySignals();
  try {
    localStorage.removeItem(storageKeyFor(userId));
  } catch {
    // ignore
  }
  return empty;
}

function normalizeText(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/ə/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ğ/g, 'g')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c');
}

export function extractHashtags(text: string): string[] {
  const matches = (text || '').match(/#[a-zA-Z0-9_əıöüğşçƏİÖÜĞŞÇ]+/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map((t) => t.toLowerCase())));
}

export function classifyPostTopics(
  post: Post,
  creator?: UserProfile
): ExploreTopicId[] {
  const combinedRaw = `${post.caption} ${post.location} ${creator?.bio || ''} ${
    creator?.accountCategory || ''
  }`.toLowerCase();
  const combinedNorm = normalizeText(combinedRaw);
  const found: ExploreTopicId[] = [];

  for (const topic of EXPLORE_TOPICS) {
    if (topic.id === 'all') continue;
    const hit = topic.keywords.some((kw) => {
      const k = normalizeText(kw);
      return combinedRaw.includes(kw.toLowerCase()) || combinedNorm.includes(k);
    });
    if (hit) found.push(topic.id);
  }

  if (post.mediaType === 'video' && !found.includes('music') && /🎵/.test(post.caption)) {
    found.push('music');
  }

  if (found.length === 0) {
    found.push(post.mediaType === 'video' ? 'music' : 'photo');
  }
  return found;
}

function bumpWeight(
  map: Record<string, WeightedTimestamp>,
  key: string,
  delta: number,
  now: number
): void {
  if (!key) return;
  const prev = map[key];
  const decayed = prev ? decayWeight(prev, now) : 0;
  map[key] = {
    weight: Math.max(-12, Math.min(25, decayed + delta)),
    ts: now,
  };
}

function decayWeight(entry: WeightedTimestamp | undefined, now: number): number {
  if (!entry) return 0;
  const age = Math.max(0, now - entry.ts);
  return entry.weight * Math.exp(-age / HALF_LIFE_MS);
}

export function recordExplorePostInteraction(
  post: Post,
  kind: 'open' | 'like' | 'unlike' | 'save' | 'comment' | 'share' | 'interested' | 'hide',
  userId?: string,
  creator?: UserProfile
): ExploreUserSignals {
  const signals = loadExploreSignals(userId);
  const now = Date.now();
  const topics = classifyPostTopics(post, creator);
  const tags = extractHashtags(post.caption);
  const locKey = normalizeText(post.location.split(',')[0]?.trim() || '');

  const weightByKind: Record<typeof kind, number> = {
    open: 0.45,
    like: 1.4,
    unlike: -1.1,
    save: 2.6,
    comment: 2.1,
    share: 2.4,
    interested: 3.2,
    hide: -4.2,
  };

  const delta = weightByKind[kind];

  if (kind === 'open' || kind === 'like' || kind === 'save' || kind === 'interested') {
    signals.seenPostIds[post.id] = now;
  }

  topics.forEach((t) => bumpWeight(signals.topicAffinity, t, delta, now));
  bumpWeight(signals.authorAffinity, post.authorId, delta * 1.15, now);
  tags.forEach((tag) => bumpWeight(signals.tagAffinity, tag, delta * 0.9, now));
  if (locKey) {
    bumpWeight(signals.locationAffinity, locKey, delta * 0.7, now);
  }

  const mediaDelta = delta * 0.35;
  signals.mediaAffinity[post.mediaType] = Math.max(
    -8,
    Math.min(20, (signals.mediaAffinity[post.mediaType] || 0) + mediaDelta)
  );

  saveExploreSignals(signals, userId);
  return signals;
}

export function recordExploreVideoWatch(
  post: Post,
  watchedSec: number,
  durationSec: number,
  userId?: string
): void {
  if (!Number.isFinite(durationSec) || durationSec <= 0.5) return;
  const ratio = Math.max(0, Math.min(1, watchedSec / durationSec));
  if (ratio < 0.08 && watchedSec < 1.5) return;

  const signals = loadExploreSignals(userId);
  const prevBest = signals.watchCompletions[post.id] ?? 0;
  if (ratio <= prevBest + 0.12 && prevBest > 0) return;

  const now = Date.now();
  signals.watchCompletions[post.id] = Math.max(prevBest, ratio);
  signals.seenPostIds[post.id] = now;

  // Completion > 70% is a strong positive signal; very early bounce (< 15%) is mild negative
  const delta = ratio >= 0.75 ? 2.1 : ratio >= 0.4 ? 0.9 : ratio < 0.15 ? -0.45 : 0.2;
  const topics = classifyPostTopics(post);
  topics.forEach((t) => bumpWeight(signals.topicAffinity, t, delta, now));
  bumpWeight(signals.authorAffinity, post.authorId, delta, now);
  signals.mediaAffinity.video = Math.max(
    -8,
    Math.min(20, (signals.mediaAffinity.video || 0) + delta * 0.4)
  );

  saveExploreSignals(signals, userId);
}

export function recordExploreSearchQuery(
  query: string,
  userId?: string
): ExploreUserSignals {
  const cleaned = query.trim();
  const signals = loadExploreSignals(userId);
  if (!cleaned || cleaned.length < 2) return signals;

  const now = Date.now();
  signals.recentSearches = [
    cleaned,
    ...signals.recentSearches.filter(
      (q) => q.toLowerCase() !== cleaned.toLowerCase()
    ),
  ].slice(0, 8);

  const qNorm = normalizeText(cleaned);
  for (const topic of EXPLORE_TOPICS) {
    if (topic.id === 'all') continue;
    if (
      topic.keywords.some((kw) => {
        const k = normalizeText(kw);
        return qNorm.includes(k) || k.includes(qNorm);
      })
    ) {
      bumpWeight(signals.topicAffinity, topic.id, 1.3, now);
    }
  }
  if (cleaned.startsWith('#')) {
    bumpWeight(signals.tagAffinity, cleaned.toLowerCase(), 1.5, now);
  }

  saveExploreSignals(signals, userId);
  return signals;
}

export function toggleMutedExploreTopic(
  topicId: ExploreTopicId,
  userId?: string
): ExploreUserSignals {
  const signals = loadExploreSignals(userId);
  if (topicId === 'all') return signals;
  if (signals.mutedTopics.includes(topicId)) {
    signals.mutedTopics = signals.mutedTopics.filter((t) => t !== topicId);
  } else {
    signals.mutedTopics = [...signals.mutedTopics, topicId];
  }
  saveExploreSignals(signals, userId);
  return signals;
}

export function toggleFollowExploreTag(
  tag: string,
  userId?: string
): ExploreUserSignals {
  const clean = tag.trim().toLowerCase();
  const normalized = clean.startsWith('#') ? clean : `#${clean}`;
  const signals = loadExploreSignals(userId);
  if (normalized.length < 2) return signals;
  const exists = signals.followedTags.includes(normalized);
  if (exists) {
    signals.followedTags = signals.followedTags.filter((t) => t !== normalized);
    bumpWeight(signals.tagAffinity, normalized, -2.5, Date.now());
  } else {
    signals.followedTags = [normalized, ...signals.followedTags].slice(0, 50);
    bumpWeight(signals.tagAffinity, normalized, 3.5, Date.now());
  }
  saveExploreSignals(signals, userId);
  return signals;
}

function seededJitter(postId: string, seed: number): number {
  let hash = 2166136261 ^ seed;
  for (let i = 0; i < postId.length; i += 1) {
    hash ^= postId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 1000) / 1000;
}

function scoreCreatorMatch(creator: UserProfile, query: string): number {
  if (!query) return 0;
  const q = normalizeText(query);
  const u = normalizeText(creator.username);
  const d = normalizeText(creator.displayName);
  const bio = normalizeText(creator.bio);
  const cat = normalizeText(creator.accountCategory || '');

  let score = 0;
  if (u === q) score += 120;
  else if (u.startsWith(q)) score += 75;
  else if (u.includes(q)) score += 45;

  if (d.startsWith(q)) score += 60;
  else if (d.includes(q)) score += 35;

  if (cat.includes(q)) score += 25;
  if (bio.includes(q)) score += 15;

  if (score > 0) {
    score += Math.log10(Math.max(10, creator.followersCount)) * 4;
    if (creator.isVerifiedBadge) score += 8;
  }
  return score;
}

export function runExploreAlgorithm(
  input: ExploreAlgorithmInput
): ExploreAlgorithmResult {
  const {
    posts,
    creators,
    currentUserId,
    likedPostIds,
    savedPostIds,
    followingIds,
    interestedPostIds,
    hiddenPostIds,
    mode,
    topic,
    mediaFilter,
    searchQuery,
    shuffleSeed = 0,
  } = input;

  const now = Date.now();
  const signals = input.signals || loadExploreSignals(currentUserId);
  const creatorMap = new Map(creators.map((c) => [c.uid, c]));
  const mutedTopicSet = new Set(signals.mutedTopics);
  const mutedAuthorSet = new Set(signals.mutedAuthors);

  // Build implicit profile vector from liked, saved, interested, and followed posts
  const dynamicTopicWeights: Record<string, number> = {};
  const dynamicAuthorWeights: Record<string, number> = {};
  const dynamicLocationWeights: Record<string, number> = {};
  const tagCounts = new Map<string, number>();

  Object.entries(signals.topicAffinity).forEach(([k, v]) => {
    dynamicTopicWeights[k] = decayWeight(v, now);
  });
  Object.entries(signals.authorAffinity).forEach(([k, v]) => {
    dynamicAuthorWeights[k] = decayWeight(v, now);
  });
  Object.entries(signals.locationAffinity).forEach(([k, v]) => {
    dynamicLocationWeights[k] = decayWeight(v, now);
  });

  const postTopicsMap = new Map<string, ExploreTopicId[]>();
  const postTagsMap = new Map<string, string[]>();

  for (const post of posts) {
    const creator = creatorMap.get(post.authorId);
    const topics = classifyPostTopics(post, creator);
    const tags = extractHashtags(post.caption);
    postTopicsMap.set(post.id, topics);
    postTagsMap.set(post.id, tags);

    tags.forEach((tag) => {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    });

    const isLiked = likedPostIds.has(post.id);
    const isSaved = savedPostIds.has(post.id);
    const isInterested = interestedPostIds.has(post.id);

    if (isLiked || isSaved || isInterested) {
      const boost = (isSaved ? 2.4 : 0) + (isInterested ? 2.2 : 0) + (isLiked ? 1.2 : 0);
      topics.forEach((t) => {
        dynamicTopicWeights[t] = (dynamicTopicWeights[t] || 0) + boost;
      });
      dynamicAuthorWeights[post.authorId] =
        (dynamicAuthorWeights[post.authorId] || 0) + boost * 1.1;
      const locKey = normalizeText(post.location.split(',')[0]?.trim() || '');
      if (locKey) {
        dynamicLocationWeights[locKey] =
          (dynamicLocationWeights[locKey] || 0) + boost * 0.7;
      }
    }
  }

  // Order topic chips dynamically by user interest while keeping 'all' first
  const orderedTopics = [
    EXPLORE_TOPICS[0],
    ...EXPLORE_TOPICS.slice(1).sort(
      (a, b) => (dynamicTopicWeights[b.id] || 0) - (dynamicTopicWeights[a.id] || 0)
    ),
  ];

  const trendingTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tag, count]) => ({ tag, count }));

  const qRaw = searchQuery.trim().toLowerCase();
  const qNorm = normalizeText(qRaw);

  // Matching creators for Instagram-like Search
  const matchingCreators = qNorm
    ? creators
        .filter((c) => c.uid !== currentUserId)
        .map((c) => ({ creator: c, score: scoreCreatorMatch(c, qRaw) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 8)
        .map((item) => item.creator)
    : [];

  // Stage 1 + 2: Candidate Filtering & Multi-Signal Scoring
  const scored: ExploreRankedPost[] = [];

  for (const post of posts) {
    if (hiddenPostIds.has(post.id)) continue;
    if (mutedAuthorSet.has(post.authorId)) continue;
    if (mediaFilter !== 'all' && post.mediaType !== mediaFilter) continue;

    const creator = creatorMap.get(post.authorId);
    const topics = postTopicsMap.get(post.id) || ['photo'];
    const hashtags = postTagsMap.get(post.id) || [];

    if (topic !== 'all' && !topics.includes(topic)) continue;

    // Text Search Relevance
    let searchRelevance = 0;
    if (qNorm) {
      const captionNorm = normalizeText(post.caption);
      const userNorm = normalizeText(post.authorUsername);
      const displayNorm = normalizeText(post.authorDisplayName);
      const locNorm = normalizeText(post.location);
      const catNorm = normalizeText(creator?.accountCategory || '');

      if (userNorm.includes(qNorm)) searchRelevance += 55;
      if (displayNorm.includes(qNorm)) searchRelevance += 38;
      if (locNorm.includes(qNorm)) searchRelevance += 42;
      if (hashtags.some((t) => normalizeText(t).includes(qNorm))) searchRelevance += 48;
      if (captionNorm.includes(qNorm)) searchRelevance += 34;
      if (catNorm.includes(qNorm)) searchRelevance += 22;

      if (searchRelevance === 0) continue;
    }

    // Muted topic penalty unless user explicitly chose that topic chip
    const hasMutedTopic =
      topic === 'all' && topics.some((t) => mutedTopicSet.has(t));

    // A) Engagement Velocity Score (Instagram Viral Gravity)
    const ageHours = Math.max(0.5, (now - post.createdAtMs) / 3600000);
    const weightedEngagement =
      post.likesCount * 1.0 +
      post.commentsCount * 2.8 +
      (savedPostIds.has(post.id) ? 4 : 0) +
      (post.mediaType === 'video' ? 3 : 0);
    const velocityRaw =
      (Math.log10(1 + weightedEngagement) * 26) / Math.pow(ageHours + 2, 0.36);

    // B) Personal Interest Affinity
    let interestScore = 0;
    let bestTopicMatch: ExploreTopicId | null = null;
    let bestTopicWeight = 0;

    topics.forEach((t) => {
      const w = dynamicTopicWeights[t] || 0;
      interestScore += w * 3.4;
      if (w > bestTopicWeight) {
        bestTopicWeight = w;
        bestTopicMatch = t;
      }
    });

    const authorAffinity = dynamicAuthorWeights[post.authorId] || 0;
    interestScore += authorAffinity * 2.6;

    hashtags.forEach((tag) => {
      const tw = decayWeight(signals.tagAffinity[tag], now);
      interestScore += tw * 2.4;
      if (signals.followedTags?.includes(tag)) {
        interestScore += 8;
      }
    });

    const locKey = normalizeText(post.location.split(',')[0]?.trim() || '');
    if (locKey) {
      interestScore += (dynamicLocationWeights[locKey] || 0) * 1.8;
    }

    const mediaPref = signals.mediaAffinity[post.mediaType] || 0;
    interestScore += mediaPref * 0.9;

    const watchRatio = signals.watchCompletions[post.id];
    if (typeof watchRatio === 'number') {
      interestScore += watchRatio >= 0.7 ? 6 : watchRatio < 0.15 ? -4 : 1;
    }

    // C) Discovery Novelty (Instagram Explore favors unconnected creators)
    const isFollowed = followingIds.has(post.authorId);
    const isOwnPost = Boolean(currentUserId && post.authorId === currentUserId);
    const alreadySeenAt = signals.seenPostIds[post.id];

    let noveltyScore = 0;
    if (!isFollowed && !isOwnPost) noveltyScore += 14;
    else if (isFollowed) noveltyScore -= 4;
    if (isOwnPost) noveltyScore -= 8;

    if (ageHours <= 12) noveltyScore += 12;
    else if (ageHours <= 48) noveltyScore += 6;

    if (alreadySeenAt) {
      noveltyScore -= 7;
    }

    // D) Content Quality & Creator Authority
    let qualityScore = 0;
    if (creator?.isVerifiedBadge) qualityScore += 6;
    if (creator && creator.followersCount > 0) {
      qualityScore += Math.min(10, Math.log10(1 + creator.followersCount) * 2.5);
    }
    if (post.caption.trim().length >= 25) qualityScore += 3;
    if (post.location.trim().length > 0) qualityScore += 2.5;
    if (!post.isDemo) qualityScore += 5;

    // Combine according to selected Discovery Mode
    let total = 0;
    if (mode === 'trending') {
      total = velocityRaw * 1.85 + qualityScore * 1.1 + interestScore * 0.45 + noveltyScore * 0.5;
    } else if (mode === 'fresh') {
      total =
        noveltyScore * 1.9 +
        (!isFollowed && !isOwnPost ? 14 : -10) +
        (18 / Math.pow(ageHours + 1, 0.4)) +
        interestScore * 0.65 +
        qualityScore * 0.8;
    } else if (mode === 'nearby') {
      const hasBakuOrLocal =
        /bak[ıi]|az[əe]rbaycan|bulvar|i[çc][əe]ri[şs][əe]h[əe]r|sumqay[ıi]t|g[əe]nc[əe]|q[əe]b[əe]l[əe]/i.test(
          `${post.location} ${post.caption}`
        );
      total =
        (hasBakuOrLocal ? 26 : 0) +
        (post.location ? 12 : 0) +
        velocityRaw * 1.1 +
        interestScore * 0.9 +
        noveltyScore * 0.8;
    } else {
      // 'for_you' — Balanced Instagram Explore Multi-Stage Ranking
      total =
        interestScore * 1.25 +
        velocityRaw * 1.2 +
        noveltyScore * 1.0 +
        qualityScore * 0.9;
    }

    if (hasMutedTopic) {
      total -= 28;
    }
    if (searchRelevance > 0) {
      total += searchRelevance * 2.2;
    }

    // Controlled exploration jitter so "Yenilə" refreshes order naturally
    total += seededJitter(post.id, shuffleSeed) * 5.5;

    // Human-readable Azerbaijani explanation badge
    let reasonLabel = 'Sizin üçün';
    if (searchRelevance > 0) {
      reasonLabel = 'Axtarış uyğunluğu';
    } else if (mode === 'trending' || velocityRaw >= 18) {
      reasonLabel = 'Trenddə';
    } else if (bestTopicMatch && bestTopicWeight >= 1.5) {
      const topicObj = EXPLORE_TOPICS.find((t) => t.id === bestTopicMatch);
      reasonLabel = topicObj ? topicObj.label : 'Maraqlarınıza uyğun';
    } else if (!isFollowed && !isOwnPost) {
      reasonLabel = 'Yeni kəşf';
    } else if (post.location) {
      reasonLabel = post.location.split(',')[0].trim();
    }

    scored.push({
      post,
      topics,
      hashtags,
      score: {
        total,
        interest: Math.round(interestScore * 10) / 10,
        velocity: Math.round(velocityRaw * 10) / 10,
        novelty: Math.round(noveltyScore * 10) / 10,
        quality: Math.round(qualityScore * 10) / 10,
        reasonLabel,
      },
    });
  }

  scored.sort((a, b) => b.score.total - a.score.total);

  // Stage 3: Instagram Diversity & Anti-Creator-Fatigue Re-Ranking
  const reranked: ExploreRankedPost[] = [];
  const remaining = [...scored];

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestAdjusted = -Infinity;
    const windowSize = Math.min(remaining.length, 12);
    const recentAuthors = reranked.slice(-3).map((r) => r.post.authorId);
    const lastTopic = reranked.length > 0 ? reranked[reranked.length - 1].topics[0] : null;
    const lastMedia = reranked.length > 0 ? reranked[reranked.length - 1].post.mediaType : null;

    for (let i = 0; i < windowSize; i += 1) {
      const candidate = remaining[i];
      let adjusted = candidate.score.total;

      // Penalize same creator appearing within last 3 slots
      const authorRepeats = recentAuthors.filter(
        (uid) => uid === candidate.post.authorId
      ).length;
      if (authorRepeats > 0) {
        adjusted -= authorRepeats * 16;
      }

      // Slight topic & media interleaving diversity like Instagram Explore
      if (lastTopic && candidate.topics[0] === lastTopic && remaining.length > 3) {
        adjusted -= 3.5;
      }
      if (mediaFilter === 'all' && lastMedia && candidate.post.mediaType === lastMedia) {
        adjusted -= 1.2;
      }

      if (adjusted > bestAdjusted) {
        bestAdjusted = adjusted;
        bestIdx = i;
      }
    }

    reranked.push(remaining.splice(bestIdx, 1)[0]);
  }

  const activeSignalsCount =
    Object.keys(signals.topicAffinity).length +
    Object.keys(signals.authorAffinity).length +
    likedPostIds.size +
    savedPostIds.size +
    interestedPostIds.size;

  return {
    rankedPosts: reranked,
    matchingCreators,
    trendingTags,
    orderedTopics,
    activeSignalsCount,
  };
}

export type VipAuraLiveDiscoveryTag =
  | 'Klik Rekordu'
  | 'VipAura Top Canlı'
  | 'Qonaqlı Yayım'
  | 'Yeni Canlı'
  | 'Sizin üçün';

export interface VipAuraLiveEntry {
  stream: LiveStream;
  score: number;
  tapVelocityPerMin: number;
  tagAz: VipAuraLiveDiscoveryTag;
}

export function runVipAuraLiveDiscovery(params: {
  liveStreams: LiveStream[];
  followingIds: Set<string>;
  creators?: UserProfile[];
  currentUserId?: string;
  signals?: ExploreUserSignals;
}): VipAuraLiveEntry[] {
  const {
    liveStreams,
    followingIds,
    creators = [],
    currentUserId,
    signals,
  } = params;
  const now = Date.now();
  const creatorMap = new Map(creators.map((c) => [c.uid, c]));

  return liveStreams
    .filter((s) => s.status === 'live' && s.visibility === 'public')
    .map((stream) => {
      const ageMin = Math.max(1, (now - (stream.startedAtMs || now)) / 60000);
      const taps = Math.max(0, stream.screenTapsCount || 0);
      const viewers = Math.max(0, stream.viewersCount || 0);
      const peakViewers = Math.max(viewers, stream.peakViewersCount || 0);
      const likes = Math.max(0, stream.likesCount || 0);
      const tapVelocityPerMin = Math.round((taps / ageMin) * 10) / 10;

      const engagementScore =
        viewers * 4.2 +
        peakViewers * 1.1 +
        Math.log10(1 + taps) * 18 +
        Math.min(45, tapVelocityPerMin * 0.9) +
        Math.log10(1 + likes) * 7;

      const coHostBonus = stream.coHostId ? 14 : 0;
      const freshnessBoost = ageMin <= 15 ? 16 : ageMin <= 45 ? 7 : 0;
      const isFollowed = followingIds.has(stream.hostId);
      const isSelf = Boolean(currentUserId && stream.hostId === currentUserId);
      const authorAffinity = signals?.authorAffinity
        ? decayWeight(signals.authorAffinity[stream.hostId], now)
        : 0;
      const creator = creatorMap.get(stream.hostId);
      const verifiedBoost = creator?.isVerifiedBadge ? 6 : 0;
      const localBoost =
        /bak[ıi]|az[əe]rbaycan|bulvar|g[əe]nc[əe]|sumqay[ıi]t|vipaura/i.test(
          `${stream.title} ${creator?.bio || ''}`
        )
          ? 5
          : 0;

      const socialScore =
        (isFollowed ? 10 : isSelf ? 2 : 6) +
        authorAffinity * 2.2 +
        verifiedBoost +
        localBoost;

      const score = engagementScore + coHostBonus + freshnessBoost + socialScore;

      let tagAz: VipAuraLiveDiscoveryTag = 'VipAura Top Canlı';
      if (tapVelocityPerMin >= 12 || taps >= 40) {
        tagAz = 'Klik Rekordu';
      } else if (stream.coHostId) {
        tagAz = 'Qonaqlı Yayım';
      } else if (ageMin <= 12) {
        tagAz = 'Yeni Canlı';
      } else if (isFollowed || authorAffinity >= 1.5) {
        tagAz = 'Sizin üçün';
      }

      return {
        stream,
        score,
        tapVelocityPerMin,
        tagAz,
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function rankExploreLiveStreams(
  liveStreams: LiveStream[],
  followingIds: Set<string>,
  creators: UserProfile[] = [],
  currentUserId?: string,
  signals?: ExploreUserSignals
): LiveStream[] {
  return runVipAuraLiveDiscovery({
    liveStreams,
    followingIds,
    creators,
    currentUserId,
    signals,
  }).map((entry) => entry.stream);
}
