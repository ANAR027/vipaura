import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bookmark,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Grid,
  Heart,
  Link2,
  Lock,
  MessageCircle,
  Moon,
  Music2,
  Phone,
  Play,
  Plus,
  Repeat2,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Tag,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  buildBusinessWhatsAppUrl,
  BUSINESS_STRINGS,
  formatDisplayIntlPhone,
  formatLinkPreview,
  getLanguageOption,
  isAppLang,
  normalizeBusinessLinkUrl,
  useAppLanguage,
} from '../lib/businessLocale';
import { formatCompactCount, formatRelativeTimeAz } from '../lib/validation';
import { acquireVideoModalLock } from '../lib/videoPlaybackState';
import type {
  FollowRequest,
  Post,
  Story,
  UserModerationState,
  UserProfile,
  VaWallet,
} from '../types';
import {
  EditProfileSheet,
  type EditSubView,
  type ProfileSavePayload,
} from './EditProfileSheet';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import { FollowListModal, type FollowModalTab } from './FollowListModal';
import { FollowRequestsModal } from './FollowRequestsModal';
import { MediaRenderer, UserAvatar } from './MediaRenderer';
import { PostVisibilityIcon } from './PostPrivacyControls';
import {
  ProfileBannerButton,
  ProfileBannerEditorModal,
  ProfileBannerMedia,
} from './ProfileBanner';
import type { ProfileBannerPayload } from '../lib/forsajService';
import { extractMentions, RichTagText } from './RichTagText';
import { useLivePresence } from '../lib/livePresenceContext';

interface ProfileViewProps {
  profile: UserProfile | null;
  viewedProfileId?: string | null;
  isOwnProfile: boolean;
  isAuthenticated: boolean;
  isFollowing: boolean;
  isFollowRequested?: boolean;
  requestedTargetIds?: Set<string>;
  incomingFollowRequests?: FollowRequest[];
  currentUserId?: string;
  userEmail?: string;
  followingIds: Set<string>;
  creators: UserProfile[];
  stories: Story[];
  posts: Post[];
  allPosts?: Post[];
  savedPosts: Post[];
  repostedPosts?: Post[];
  likedPosts?: Post[];
  isDark: boolean;
  isAdmin?: boolean;
  pendingVerificationsCount?: number;
  moderationState?: UserModerationState | null;
  onOpenAdminPanel?: () => void;
  onToggleTheme: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onToggleFollow: (targetUid: string) => Promise<void> | void;
  onAcceptFollowRequest?: (requesterId: string) => Promise<void>;
  onDeclineFollowRequest?: (requesterId: string) => Promise<void>;
  onUpdateProfile: (updates: ProfileSavePayload) => Promise<void>;
  onUpdateFollowPrivacy?: (privacy: {
    showFollowers?: boolean;
    showFollowing?: boolean;
    isPrivateAccount?: boolean;
    dmPrivacy?: UserProfile['dmPrivacy'];
    dmNonFollowerLimit?: number;
    dmAllowedUsers?: string[];
  }) => Promise<void>;
  onOpenDetail: (post: Post, videoQueue?: Post[]) => void;
  onOpenCreate: () => void;
  onOpenCreateVideo?: () => void;
  onOpenCreateStory?: () => void;
  onSelectAuthor: (uid: string) => void;
  onSelectHashtag?: (tag: string) => void;
  onSelectUsername?: (username: string) => void;
  onMessageUser?: (target: UserProfile) => void;
  vaWallet?: VaWallet | null;
  onOpenVaWallet?: () => void;
  onOpenVaCashout?: () => void;
  onUpdateProfileBanner?: (banner: ProfileBannerPayload) => Promise<void>;
}

export function ProfileView({
  profile,
  viewedProfileId,
  isOwnProfile,
  isAuthenticated,
  isFollowing,
  isFollowRequested = false,
  requestedTargetIds,
  incomingFollowRequests = [],
  currentUserId,
  userEmail = '',
  followingIds,
  creators,
  stories,
  posts,
  allPosts = [],
  savedPosts,
  repostedPosts = [],
  likedPosts = [],
  isDark,
  isAdmin = false,
  pendingVerificationsCount = 0,
  moderationState = null,
  onOpenAdminPanel,
  onToggleTheme,
  onSignIn,
  onSignOut,
  onToggleFollow,
  onAcceptFollowRequest,
  onDeclineFollowRequest,
  onUpdateProfile,
  onUpdateFollowPrivacy,
  onOpenDetail,
  onOpenCreate,
  onOpenCreateVideo,
  onOpenCreateStory,
  onSelectAuthor,
  onSelectHashtag,
  onSelectUsername,
  onMessageUser,
  vaWallet = null,
  onOpenVaWallet,
  onOpenVaCashout,
  onUpdateProfileBanner,
}: ProfileViewProps) {
  const [appLang] = useAppLanguage();
  const { liveByHostId, promptOpenLiveForAvatar } = useLivePresence();
  const profileLiveStream = profile ? liveByHostId.get(profile.uid) : undefined;
  const [tab, setTab] = useState<
    'posts' | 'videos' | 'tagged' | 'private' | 'reposts' | 'saved' | 'liked'
  >('videos');
  const userPickedTabRef = useRef(false);
  const [editOpen, setEditOpen] = useState(false);
  const [bannerEditorOpen, setBannerEditorOpen] = useState(false);
  const [editInitialSubView, setEditInitialSubView] =
    useState<EditSubView>('main');
  const [followModalTab, setFollowModalTab] = useState<FollowModalTab | null>(
    null
  );
  const [requestsModalOpen, setRequestsModalOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [showAllDiscover, setShowAllDiscover] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [shareToast, setShareToast] = useState('');
  const [activeStoryIndex, setActiveStoryIndex] = useState<number | null>(null);
  const [showVerifiedInfo, setShowVerifiedInfo] = useState(false);

  useEffect(() => {
    userPickedTabRef.current = false;
    setTab('videos');
    setDiscoverOpen(false);
    setActiveStoryIndex(null);
    setShowVerifiedInfo(false);
    setFollowModalTab(null);
    setEditOpen(false);
    setEditInitialSubView('main');
  }, [profile?.uid]);

  const orderedUserPosts = useMemo(() => {
    const order = profile?.postOrder;
    if (!order || order.length === 0) return posts;
    const rank = new Map<string, number>();
    order.forEach((id, idx) => rank.set(id, idx));
    return [...posts].sort((a, b) => {
      const ra = rank.get(a.id);
      const rb = rank.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return b.createdAtMs - a.createdAtMs;
    });
  }, [posts, profile?.postOrder]);

  const videoPosts = useMemo(
    () => orderedUserPosts.filter((p) => p.mediaType === 'video'),
    [orderedUserPosts]
  );

  const totalLikes = useMemo(
    () => orderedUserPosts.reduce((sum, p) => sum + (p.likesCount || 0), 0),
    [orderedUserPosts]
  );

  useEffect(() => {
    if (
      !userPickedTabRef.current &&
      tab === 'videos' &&
      orderedUserPosts.length > 0 &&
      videoPosts.length === 0
    ) {
      setTab('posts');
    }
  }, [orderedUserPosts.length, videoPosts.length, tab]);

  const privatePosts = useMemo(
    () => orderedUserPosts.filter((p) => p.visibility === 'private'),
    [orderedUserPosts]
  );

  const taggedPosts = useMemo(() => {
    if (!profile?.username) return [];
    const handle = profile.username.toLowerCase();
    const source = allPosts.length > 0 ? allPosts : posts;
    return source.filter((p) => extractMentions(p.caption).includes(handle));
  }, [profile?.username, allPosts, posts]);

  const displayedPosts = useMemo(() => {
    if (tab === 'saved') return savedPosts;
    if (tab === 'liked') return likedPosts;
    if (tab === 'reposts') return repostedPosts;
    if (tab === 'private') return privatePosts;
    if (tab === 'tagged') return taggedPosts;
    if (tab === 'videos') return videoPosts;
    return orderedUserPosts;
  }, [
    tab,
    orderedUserPosts,
    videoPosts,
    savedPosts,
    likedPosts,
    repostedPosts,
    privatePosts,
    taggedPosts,
  ]);

  const userStories = useMemo(() => {
    if (!profile) return [];
    return stories.filter((s) => s.authorId === profile.uid);
  }, [stories, profile]);

  const suggestedPeople = useMemo(() => {
    if (!profile) return [];
    return creators.filter(
      (c) =>
        c.uid !== profile.uid &&
        c.uid !== currentUserId &&
        !dismissedIds.has(c.uid)
    );
  }, [creators, profile, currentUserId, dismissedIds]);

  const activeStory =
    activeStoryIndex !== null ? userStories[activeStoryIndex] ?? null : null;
  const storyModalOpen = activeStoryIndex !== null;

  useEffect(() => {
    if (!storyModalOpen) return;
    return acquireVideoModalLock();
  }, [storyModalOpen]);

  if (!profile) {
    const viewingExternalMissing = Boolean(
      viewedProfileId && viewedProfileId !== currentUserId
    );
    return (
      <div className="max-w-md mx-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center space-y-4">
        <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50">
          {viewingExternalMissing
            ? isAuthenticated
              ? 'İstifadəçi profili tapılmadı'
              : 'Profilə baxmaq üçün daxil ol'
            : 'Profilinə daxil ol'}
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {viewingExternalMissing
            ? isAuthenticated
              ? 'Bu istifadəçi profili mövcud deyil və ya hələ yüklənməyib.'
              : 'İstifadəçi profilinə, izləyicilərə və paylaşımlara baxmaq üçün hesabınıza daxil olun.'
            : 'Şəkil və videolarını paylaşmaq, izləyici və izlənilənləri görmək üçün hesabına daxil ol.'}
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          {!isAuthenticated && (
            <button
              type="button"
              onClick={onSignIn}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
            >
              Daxil ol və ya qeydiyyat
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Tema dəyişdir"
            className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </div>
    );
  }

  const openEditModal = (initialView: EditSubView = 'main') => {
    setEditInitialSubView(initialView);
    setEditOpen(true);
  };

  const handleShareProfile = async () => {
    const shareUrl = `${window.location.origin}/?app=VipAura&user=${encodeURIComponent(profile.uid)}`;
    const shareTitle = `VipAura — @${profile.username}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: shareTitle,
          text: `${shareTitle} (${profile.displayName}) profilinə VipAura-da bax`,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(`${shareTitle}\n${shareUrl}`);
      setShareToast('Profil bağlantısı kopyalandı');
      window.setTimeout(() => setShareToast(''), 2500);
    } catch {
      setShareToast(shareUrl);
      window.setTimeout(() => setShareToast(''), 3000);
    }
  };

  const handleOpenFollowList = (modalTab: FollowModalTab) => {
    setFollowModalTab(modalTab);
  };

  const isPrivateLocked =
    Boolean(profile.isPrivateAccount) && !isOwnProfile && !isFollowing;

  const visibleSuggestions = showAllDiscover
    ? suggestedPeople
    : suggestedPeople.slice(0, 8);

  return (
    <div className="max-w-3xl mx-auto space-y-3">
      {/* Main Profile Surface */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
        {/* TikTok-style Profile Background Banner (Photo / Animated GIF / 10s Video) */}
        <div className="relative h-36 sm:h-48 w-full overflow-hidden bg-zinc-950">
          <ProfileBannerMedia
            bannerUrl={profile.bannerUrl}
            bannerType={profile.bannerType}
            bannerPositionY={profile.bannerPositionY}
            bannerStartSec={profile.bannerStartSec}
            bannerDurationSec={profile.bannerDurationSec}
          />

          {/* Overlaid Top Header Controls */}
          <div className="absolute top-0 inset-x-0 z-20 px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {isOwnProfile ? (
                <button
                  type="button"
                  onClick={onOpenCreate}
                  aria-label="Yeni paylaşım"
                  className="min-w-[40px] min-h-[40px] rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-sm border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
                >
                  <Plus className="w-5 h-5" />
                </button>
              ) : (
                <div className="w-10" />
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {isOwnProfile && isAdmin && onOpenAdminPanel && (
                <button
                  type="button"
                  onClick={onOpenAdminPanel}
                  aria-label="VipAura Admin — Hesabı təsdiq et"
                  className="min-h-[40px] px-2.5 rounded-full bg-amber-500/85 hover:bg-amber-400 text-zinc-950 flex items-center gap-1 text-xs font-bold cursor-pointer tabular-nums shadow-sm transition-colors"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Admin</span>
                  {pendingVerificationsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-zinc-950 text-amber-300 text-[10px] font-bold">
                      {pendingVerificationsCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          {isOwnProfile && onUpdateProfileBanner && (
            <ProfileBannerButton
              hasBanner={Boolean(profile.bannerUrl && profile.bannerType !== 'none')}
              onClick={() => setBannerEditorOpen(true)}
            />
          )}
        </div>

        <div className="px-3.5 sm:px-5 pb-3.5 sm:pb-5 space-y-3">
          {/* Overlapping Avatar + Display Name + Interactive 3-Column Stats */}
          <div className="flex items-end sm:items-center gap-4 sm:gap-6">
            <div className="relative shrink-0 -mt-10 sm:-mt-12 z-20">
              <button
                type="button"
                onClick={() => {
                  if (profileLiveStream) {
                    promptOpenLiveForAvatar(profileLiveStream);
                    return;
                  }
                  if (userStories.length > 0) setActiveStoryIndex(0);
                  else if (isOwnProfile) onOpenCreateStory?.();
                }}
                aria-label={profileLiveStream ? 'Canlını aç' : 'Profil fotosu'}
                className="cursor-pointer block rounded-full ring-4 ring-white dark:ring-zinc-950 bg-white dark:bg-zinc-950"
              >
                <UserAvatar
                  src={profile.avatarUrl}
                  name={profile.displayName}
                  size="lg"
                  hasStoryRing={userStories.length > 0}
                  isLive={Boolean(profileLiveStream)}
                />
              </button>
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenCreateStory ? onOpenCreateStory() : openEditModal()
                  }
                  aria-label="Hekayə əlavə et"
                  className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 border-2 border-white dark:border-zinc-950 flex items-center justify-center shadow cursor-pointer hover:scale-105 transition-transform"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2 pt-2">
              <div className="relative flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-sm sm:text-base font-bold text-zinc-950 dark:text-zinc-50 truncate">
                  {profile.displayName}
                </span>
                {profile.isVerifiedBadge && (
                  <button
                    type="button"
                    onClick={() => setShowVerifiedInfo((v) => !v)}
                    aria-label={
                      profile.verifiedByName
                        ? `Mavi tik — Təsdiqləyən admin: ${profile.verifiedByName}`
                        : 'Mavi tik aktivdir'
                    }
                    title={
                      profile.verifiedByName
                        ? `Mavi tik · Təsdiqləyən admin: ${profile.verifiedByName}`
                        : 'Mavi tik aktivdir'
                    }
                    className="inline-flex items-center cursor-pointer shrink-0"
                  >
                    <BadgeCheck className="w-4 h-4 text-[#0095F6] shrink-0" />
                  </button>
                )}
                {profile.isBusinessVerified && (
                  <button
                    type="button"
                    onClick={() => setShowVerifiedInfo((v) => !v)}
                    aria-label={
                      profile.businessName
                        ? `Doğrulanmış Biznes — ${profile.businessName}`
                        : 'Doğrulanmış Biznes'
                    }
                    title={
                      profile.businessName
                        ? `Doğrulanmış Biznes · ${profile.businessName}`
                        : 'Doğrulanmış Biznes'
                    }
                    className="inline-flex items-center cursor-pointer shrink-0"
                  >
                    <BusinessVerifiedBadge
                      size="md"
                      businessName={profile.businessName}
                    />
                  </button>
                )}
                {(profile.isVerifiedBadge || profile.isBusinessVerified) &&
                  showVerifiedInfo && (
                    <div className="absolute left-0 top-full mt-1.5 z-30 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 shadow-lg space-y-1 max-w-[260px]">
                      {profile.isBusinessVerified && (
                        <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                          <Building2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Doğrulanmış Biznes
                            {profile.businessName
                              ? ` · ${profile.businessName}`
                              : ''}
                          </span>
                        </div>
                      )}
                      {profile.isVerifiedBadge && (
                        <div className="text-[#0095F6]">
                          {profile.verifiedByName
                            ? `Mavi tik · Təsdiqlədi: ${profile.verifiedByName}`
                            : 'Mavi tik VipAura Admin tərəfindən təsdiqlənib'}
                        </div>
                      )}
                    </div>
                  )}
                {profile.pronouns && (
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {profile.pronouns}
                  </span>
                )}
              </div>

              {/* @username + TikTok-style Verified Business row right beneath */}
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <span>@{profile.username}</span>
                  {profile.isPrivateAccount && (
                    <span
                      title="Özəl hesab"
                      className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span className="text-[11px]">Özəl</span>
                    </span>
                  )}
                </div>
                {profile.isBusinessVerified && (() => {
                  const bizLang = isAppLang(profile.businessLang)
                    ? profile.businessLang
                    : appLang;
                  const bt = BUSINESS_STRINGS[bizLang];
                  const bDir = getLanguageOption(bizLang).dir;
                  return (
                    <button
                      type="button"
                      onClick={() => setShowVerifiedInfo((v) => !v)}
                      dir={bDir}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:text-amber-500 dark:hover:text-amber-400 transition-colors cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{bt.verifiedBusiness}</span>
                    </button>
                  );
                })()}
              </div>

              <div className="grid grid-cols-3 gap-2 text-left tabular-nums">
                <div className="py-1">
                  <div className="text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-50 leading-tight">
                    {posts.length}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {BUSINESS_STRINGS[appLang].posts}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenFollowList('followers')}
                  className="py-1 text-left rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 px-1.5 -mx-1.5 transition-colors cursor-pointer group"
                >
                  <div className="text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-50 leading-tight group-hover:text-sky-500 transition-colors">
                    {formatCompactCount(profile.followersCount)}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-zinc-200 inline-flex items-center gap-1">
                    <span>{BUSINESS_STRINGS[appLang].followers}</span>
                    {(profile.showFollowers === false || isPrivateLocked) && (
                      <Lock className="w-3 h-3 shrink-0 text-zinc-400" />
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenFollowList('following')}
                  className="py-1 text-left rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 px-1.5 -mx-1.5 transition-colors cursor-pointer group"
                >
                  <div className="text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-50 leading-tight group-hover:text-sky-500 transition-colors">
                    {profile.followingCount}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-zinc-200 inline-flex items-center gap-1">
                    <span>{BUSINESS_STRINGS[appLang].following}</span>
                    {(profile.showFollowing === false || isPrivateLocked) && (
                      <Lock className="w-3 h-3 shrink-0 text-zinc-400" />
                    )}
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Category, Bio, Music, Links & Badges */}
          <div className="space-y-2">
            {profile.accountCategory && (
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {profile.accountCategory}
              </div>
            )}
            {profile.bio && (
              <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed whitespace-pre-line">
                <RichTagText
                  text={profile.bio}
                  creators={creators}
                  onSelectHashtag={onSelectHashtag}
                  onSelectAuthor={onSelectAuthor}
                  onSelectUsername={onSelectUsername}
                />
              </p>
            )}
            {profile.musicBanner && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2.5 py-1">
                <Music2 className="w-3.5 h-3.5 text-[#0095F6] shrink-0" />
                <span className="truncate max-w-[260px]">
                  {profile.musicBanner}
                </span>
              </div>
            )}
            {(profile.website || (profile.extraLinks && profile.extraLinks.length > 0)) && (
              <div className="flex flex-col gap-1">
                {profile.website && (
                  <a
                    href={
                      profile.website.startsWith('http')
                        ? profile.website
                        : `https://${profile.website}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline break-all"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    {profile.website}
                  </a>
                )}
                {(profile.extraLinks || []).map((raw, idx) => {
                  const sep = raw.indexOf('|');
                  const title = sep > 0 ? raw.slice(0, sep) : '';
                  const url = sep > 0 ? raw.slice(sep + 1) : raw;
                  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
                  return (
                    <a
                      key={`${raw}-${idx}`}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline break-all"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      {title ? `${title} · ${url}` : url}
                    </a>
                  );
                })}
              </div>
            )}

            {/* Business Link + Phone / WhatsApp rows (TikTok Verified Business style) */}
            {(profile.businessLink || profile.businessPhone) && (() => {
              const bizLang = isAppLang(profile.businessLang)
                ? profile.businessLang
                : appLang;
              const bt = BUSINESS_STRINGS[bizLang];
              const cleanPhone = (profile.businessPhone || '').replace(/\D/g, '');
              const formattedPhone = formatDisplayIntlPhone(cleanPhone);
              const waHref = buildBusinessWhatsAppUrl(
                cleanPhone,
                profile.businessName || profile.displayName
              );
              const linkHref = profile.businessLink
                ? normalizeBusinessLinkUrl(profile.businessLink)
                : '';
              return (
                <div className="space-y-1.5 pt-0.5">
                  {linkHref && (
                    <a
                      href={linkHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="ltr"
                      className="flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 hover:text-amber-500 dark:hover:text-amber-400 transition-colors break-all"
                    >
                      <Link2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="truncate max-w-[300px]">
                        {formatLinkPreview(profile.businessLink || linkHref)}
                      </span>
                    </a>
                  )}
                  {cleanPhone.length >= 6 && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                      <a
                        href={`tel:+${cleanPhone}`}
                        className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 hover:text-amber-500 dark:hover:text-amber-400 transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                        <span>{bt.phone}</span>
                        <span
                          className="text-zinc-500 dark:text-zinc-400 font-normal tabular-nums"
                          dir="ltr"
                        >
                          {formattedPhone}
                        </span>
                      </a>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{bt.whatsapp}</span>
                      </a>
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 pt-0.5 tabular-nums">
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {totalLikes}
                </strong>{' '}
                {BUSINESS_STRINGS[
                  isAppLang(profile.businessLang) ? profile.businessLang : appLang
                ].likes}
              </span>
              {profile.isVerifiedBadge && profile.verifiedByName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#0095F6] font-medium">
                    <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Təsdiqlədi: {profile.verifiedByName}</span>
                  </span>
                </>
              )}
              {profile.aiLabeled && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
                    <Sparkles className="w-3 h-3 text-[#0095F6]" />
                    Süni intellekt etiketi
                  </span>
                </>
              )}
              {isOwnProfile && (!profile.bio || !profile.website) && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => openEditModal('main')}
                    className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Bio əlavə et
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Action Buttons Row */}
          <div className="flex items-center gap-2">
            {isOwnProfile ? (
              <>
                <button
                  type="button"
                  onClick={() => openEditModal('main')}
                  className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap transition-colors cursor-pointer"
                >
                  Profili düzəlt
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareProfile()}
                  className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap transition-colors cursor-pointer"
                >
                  Profili paylaş
                </button>
                {incomingFollowRequests.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRequestsModalOpen(true)}
                    className="min-h-[44px] py-2 px-3 rounded-xl bg-[#0095F6] hover:bg-[#0081D6] text-white text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>İstəklər ({incomingFollowRequests.length})</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (!isAuthenticated) {
                      onSignIn();
                      return;
                    }
                    if (!profile.uid.startsWith('demo_')) {
                      void onToggleFollow(profile.uid);
                    }
                  }}
                  disabled={profile.uid.startsWith('demo_')}
                  className={`flex-1 min-h-[44px] py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${
                    isFollowing || isFollowRequested
                      ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                      : 'bg-sky-500 hover:bg-sky-600 text-white'
                  }`}
                >
                  {isFollowing
                    ? 'İzlənilir'
                    : isFollowRequested
                      ? 'İstək göndərildi'
                      : 'İzlə'}
                </button>
                {onMessageUser && !profile.uid.startsWith('demo_') && (
                  <button
                    type="button"
                    onClick={() => onMessageUser(profile)}
                    className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    Mesaj yaz
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleShareProfile()}
                  aria-label="Profili paylaş"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setDiscoverOpen((prev) => !prev)}
              aria-label="Yeni insanlar kəşf et"
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                discoverOpen
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              <UserPlus className="w-4 h-4" />
            </button>
          </div>

          {shareToast && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
              <Check className="w-3.5 h-3.5" />
              {shareToast}
            </div>
          )}

          {/* Discover People Cards ("Yeni insanlar kəşf et") */}
          {discoverOpen && visibleSuggestions.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  Yeni insanlar kəşf et
                </h2>
                {suggestedPeople.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllDiscover((prev) => !prev)}
                    className="text-xs font-semibold text-sky-500 hover:text-sky-600 cursor-pointer"
                  >
                    {showAllDiscover ? 'Yığcam baxış' : 'Hamısına bax'}
                  </button>
                )}
              </div>

              <div
                className={
                  showAllDiscover
                    ? 'grid grid-cols-2 sm:grid-cols-3 gap-2.5'
                    : 'flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1'
                }
              >
                {visibleSuggestions.map((person) => {
                  const isDemoPerson = person.uid.startsWith('demo_');
                  const isPersonFollowing = followingIds.has(person.uid);
                  return (
                    <div
                      key={person.uid}
                      className={`relative rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-3.5 flex flex-col items-center text-center gap-2.5 ${
                        showAllDiscover ? 'w-full' : 'w-[152px] shrink-0'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setDismissedIds((prev) => {
                            const next = new Set(prev);
                            next.add(person.uid);
                            return next;
                          })
                        }
                        aria-label="Bağla"
                        className="absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectAuthor(person.uid)}
                        className="flex flex-col items-center gap-2 min-w-0 w-full cursor-pointer pt-1"
                      >
                        <UserAvatar
                          src={person.avatarUrl}
                          name={person.displayName}
                          size="lg"
                        />
                        <div className="min-w-0 w-full">
                          <div className="text-xs font-bold text-zinc-950 dark:text-zinc-50 truncate">
                            {person.displayName}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            @{person.username}
                          </div>
                        </div>
                      </button>

                      {isDemoPerson ? (
                        <button
                          type="button"
                          onClick={() => onSelectAuthor(person.uid)}
                          className="mt-auto w-full py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-semibold cursor-pointer"
                        >
                          Profilə bax
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAuthenticated) {
                              onSignIn();
                              return;
                            }
                            void onToggleFollow(person.uid);
                          }}
                          className={`mt-auto w-full py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                            isPersonFollowing
                              ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100'
                              : 'bg-sky-500 hover:bg-sky-600 text-white'
                          }`}
                        >
                          {isPersonFollowing ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              İzlənilir
                            </>
                          ) : requestedTargetIds?.has(person.uid) ? (
                            'İstək göndərildi'
                          ) : (
                            'İzlə'
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Story Highlights Strip (only rendered when stories exist and account is accessible) */}
          {!isPrivateLocked && userStories.length > 0 && (
            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar pt-1">
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenCreateStory ? onOpenCreateStory() : onOpenCreate()
                  }
                  className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group"
                >
                  <div className="w-14 h-14 rounded-full border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-zinc-800 dark:text-zinc-100 group-hover:border-zinc-500 transition-colors">
                    <Plus className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                    Yeni
                  </span>
                </button>
              )}

              {userStories.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setActiveStoryIndex(idx)}
                  className="flex flex-col items-center gap-1.5 shrink-0 max-w-[68px] cursor-pointer group"
                >
                  <div className="w-14 h-14 rounded-full p-[2px] bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 group-hover:scale-105 transition-transform">
                    <div className="w-full h-full rounded-full overflow-hidden border-2 border-white dark:border-zinc-950 bg-zinc-900">
                      <MediaRenderer
                        mediaType={st.mediaType}
                        mediaUrl={st.mediaUrl}
                        alt={st.caption || st.authorUsername}
                        thumbnailMode
                      />
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 truncate w-full text-center">
                    {st.caption ? st.caption : formatRelativeTimeAz(st.createdAtMs)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Sticky TikTok-First Profile Content Tabs */}
      <div className="sticky top-12 md:top-16 z-30 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md flex items-stretch overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => {
            userPickedTabRef.current = true;
            setTab('videos');
          }}
          aria-label="Videolar"
          title="Videolar"
          className={`flex-1 min-w-[48px] min-h-[46px] px-2 py-2.5 flex items-center justify-center gap-1.5 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
            tab === 'videos'
              ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
              : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
          }`}
        >
          <Play className="w-4 h-4 shrink-0" />
          <span className="hidden md:inline">Videolar</span>
          {videoPosts.length > 0 && (
            <span className="hidden sm:inline text-[11px] opacity-75">{videoPosts.length}</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            userPickedTabRef.current = true;
            setTab('posts');
          }}
          aria-label="Hamısı"
          title="Hamısı"
          className={`flex-1 min-w-[48px] min-h-[46px] px-2 py-2.5 flex items-center justify-center gap-1.5 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
            tab === 'posts'
              ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
              : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
          }`}
        >
          <Grid className="w-4 h-4 shrink-0" />
          <span className="hidden md:inline">Hamısı</span>
          {orderedUserPosts.length > 0 && (
            <span className="hidden sm:inline text-[11px] opacity-75">
              {orderedUserPosts.length}
            </span>
          )}
        </button>

        {isOwnProfile && (
          <button
            type="button"
            onClick={() => {
              userPickedTabRef.current = true;
              setTab('private');
            }}
            aria-label="Gizli paylaşımlar"
            title="Gizli (yalnız mən)"
            className={`flex-1 min-w-[48px] min-h-[46px] px-2 py-2.5 flex items-center justify-center gap-1.5 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
              tab === 'private'
                ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
                : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
            }`}
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">Gizli</span>
            {privatePosts.length > 0 && (
              <span className="hidden sm:inline text-[11px] opacity-75">
                {privatePosts.length}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            userPickedTabRef.current = true;
            setTab('reposts');
          }}
          aria-label="Yenidən paylaşılanlar"
          title="Yenidən paylaşılanlar (Repost)"
          className={`flex-1 min-w-[48px] min-h-[46px] px-2 py-2.5 flex items-center justify-center gap-1.5 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
            tab === 'reposts'
              ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
              : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
          }`}
        >
          <Repeat2 className="w-[18px] h-[18px] shrink-0" />
          <span className="hidden md:inline">Repost</span>
          {repostedPosts.length > 0 && (
            <span className="hidden sm:inline text-[11px] opacity-75">
              {repostedPosts.length}
            </span>
          )}
        </button>

        {isOwnProfile && (
          <button
            type="button"
            onClick={() => {
              userPickedTabRef.current = true;
              setTab('saved');
            }}
            aria-label="Saxlananlar"
            title="Saxlananlar"
            className={`flex-1 min-w-[48px] min-h-[46px] px-2 py-2.5 flex items-center justify-center gap-1.5 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
              tab === 'saved'
                ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
                : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
            }`}
          >
            <Bookmark className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">Saxlanan</span>
            {savedPosts.length > 0 && (
              <span className="hidden sm:inline text-[11px] opacity-75">
                {savedPosts.length}
              </span>
            )}
          </button>
        )}

        {isOwnProfile && (
          <button
            type="button"
            onClick={() => {
              userPickedTabRef.current = true;
              setTab('liked');
            }}
            aria-label="Bəyənilənlər"
            title="Bəyənilənlər"
            className={`flex-1 min-w-[48px] min-h-[46px] px-2 py-2.5 flex items-center justify-center gap-1.5 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
              tab === 'liked'
                ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
                : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
            }`}
          >
            <Heart className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">Bəyənilən</span>
            {likedPosts.length > 0 && (
              <span className="hidden sm:inline text-[11px] opacity-75">
                {likedPosts.length}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            userPickedTabRef.current = true;
            setTab('tagged');
          }}
          aria-label="İşarələnənlər"
          title="İşarələnənlər"
          className={`flex-1 min-w-[48px] min-h-[46px] px-2 py-2.5 flex items-center justify-center gap-1.5 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
            tab === 'tagged'
              ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
              : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
          }`}
        >
          <Tag className="w-4 h-4 shrink-0" />
          <span className="hidden md:inline">Etiket</span>
          {taggedPosts.length > 0 && (
            <span className="hidden sm:inline text-[11px] opacity-75">{taggedPosts.length}</span>
          )}
        </button>
      </div>

      {/* 3-Column TikTok Video / Post Grid */}
      {isPrivateLocked ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-10 text-center space-y-3">
          <div className="w-16 h-16 rounded-full border-2 border-zinc-300 dark:border-zinc-700 mx-auto flex items-center justify-center text-zinc-700 dark:text-zinc-300">
            <Lock className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
            Bu hesab özəldir
          </h3>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto leading-relaxed">
            {isFollowRequested
              ? 'İzləmə istəyiniz göndərildi. Hesab sahibi təsdiqlədikdə paylaşımları və videoları görə biləcəksiniz.'
              : 'Bu hesabın paylaşımlarını və videolarını görmək üçün onu izləyin.'}
          </p>
        </div>
      ) : displayedPosts.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 mx-auto flex items-center justify-center text-zinc-500 dark:text-zinc-400">
            {tab === 'private' ? (
              <Lock className="w-5 h-5" />
            ) : tab === 'reposts' ? (
              <Repeat2 className="w-5 h-5" />
            ) : tab === 'saved' ? (
              <Bookmark className="w-5 h-5" />
            ) : tab === 'liked' ? (
              <Heart className="w-5 h-5" />
            ) : tab === 'tagged' ? (
              <Tag className="w-5 h-5" />
            ) : tab === 'videos' ? (
              <Play className="w-5 h-5" />
            ) : (
              <Grid className="w-5 h-5" />
            )}
          </div>
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {tab === 'private'
              ? 'Gizli (yalnız sizə görünən) paylaşım yoxdur.'
              : tab === 'reposts'
                ? 'Hələ yenidən paylaşılan video və ya post yoxdur.'
                : tab === 'saved'
                  ? 'Hələ saxlanılmış paylaşım yoxdur.'
                  : tab === 'liked'
                    ? 'Hələ bəyənilmiş paylaşım yoxdur.'
                    : tab === 'tagged'
                      ? 'Hələ heç bir paylaşımda işarələnməyib.'
                      : tab === 'videos'
                        ? 'Hələ video paylaşılmayıb.'
                        : 'Bu bölmədə hələ paylaşım yoxdur.'}
          </p>
          {tab === 'private' && isOwnProfile && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto">
              İstənilən paylaşımın məxfiliyini &ldquo;Yalnız mən&rdquo; seçdiyinizdə yalnız bu bölmədə görünəcək.
            </p>
          )}
          {tab === 'liked' && isOwnProfile && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto">
              Bəyəndiyiniz paylaşımlar gizlidir və yalnız sizə görünür.
            </p>
          )}
          {isOwnProfile &&
            (tab === 'videos' || tab === 'posts') && (
              <button
                type="button"
                onClick={() =>
                  tab === 'videos' && onOpenCreateVideo
                    ? onOpenCreateVideo()
                    : onOpenCreate()
                }
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                {tab === 'videos' ? 'Video paylaş' : 'İlk paylaşımı yarat'}
              </button>
            )}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1 sm:gap-1.5 touch-pan-y">
          {displayedPosts.map((p) => {
            const isVideo = p.mediaType === 'video';
            return (
              <button
                key={`${tab}_${p.id}`}
                type="button"
                onClick={() =>
                  onOpenDetail(
                    p,
                    isVideo
                      ? tab === 'videos'
                        ? videoPosts
                        : displayedPosts.filter((item) => item.mediaType === 'video')
                      : undefined
                  )
                }
                className={`relative ${
                  tab === 'videos' ? 'aspect-[9/16]' : 'aspect-[3/4]'
                } rounded-md sm:rounded-xl overflow-hidden bg-zinc-900 touch-pan-y cursor-pointer group`}
              >
                <div className="pointer-events-none w-full h-full">
                  <MediaRenderer
                    mediaType={p.mediaType}
                    mediaUrl={p.mediaUrl}
                    filterName={p.filterName}
                    alt={p.caption || p.authorUsername}
                    thumbnailMode
                  />
                </div>

                {tab === 'reposts' ? (
                  <span
                    className="pointer-events-none absolute top-2 left-2 w-6 h-6 rounded-full bg-emerald-600/90 backdrop-blur-sm flex items-center justify-center text-white"
                    title="Yenidən paylaşıldı"
                  >
                    <Repeat2 className="w-3.5 h-3.5" />
                  </span>
                ) : tab === 'liked' ? (
                  <span
                    className="pointer-events-none absolute top-2 left-2 w-6 h-6 rounded-full bg-rose-600/90 backdrop-blur-sm flex items-center justify-center text-white"
                    title="Bəyənilən"
                  >
                    <Heart className="w-3.5 h-3.5 fill-white" />
                  </span>
                ) : tab === 'saved' ? (
                  <span
                    className="pointer-events-none absolute top-2 left-2 w-6 h-6 rounded-full bg-zinc-900/80 backdrop-blur-sm flex items-center justify-center text-white"
                    title="Saxlanan"
                  >
                    <Bookmark className="w-3.5 h-3.5 fill-white" />
                  </span>
                ) : (
                  p.visibility &&
                  p.visibility !== 'public' && (
                    <span
                      className="pointer-events-none absolute top-2 left-2 w-6 h-6 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-white"
                      title="Məxfilik məhdudiyyəti var"
                    >
                      <PostVisibilityIcon
                        visibility={p.visibility}
                        className="w-3.5 h-3.5"
                      />
                    </span>
                  )
                )}

                {isVideo ? (
                  <>
                    <span className="pointer-events-none absolute top-2 right-2 w-6 h-6 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center text-white">
                      <Play className="w-3.5 h-3.5 fill-white" />
                    </span>
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 pt-10 p-2 sm:p-2.5 bg-gradient-to-t from-black/85 via-black/25 to-transparent flex flex-col justify-end text-white tabular-nums">
                      {p.caption && (
                        <p className="hidden sm:block text-[11px] text-white/90 truncate text-left mb-1">
                          {p.caption}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <Play className="w-3.5 h-3.5 fill-white shrink-0" />
                          {p.likesCount}
                        </span>
                        <span className="inline-flex items-center gap-1 text-white/90">
                          <MessageCircle className="w-3 h-3 shrink-0" />
                          {p.commentsCount}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="pointer-events-none absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-white text-xs font-bold tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Heart className="w-4 h-4 fill-white" />
                      {p.likesCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle className="w-4 h-4 fill-white" />
                      {p.commentsCount}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Followers / Following Modal */}
      {followModalTab && (
        <FollowListModal
          profile={profile}
          initialTab={followModalTab}
          isAuthenticated={isAuthenticated}
          currentUserId={currentUserId}
          followingIds={followingIds}
          knownProfiles={creators}
          onClose={() => setFollowModalTab(null)}
          onSelectAuthor={(uid) => {
            setFollowModalTab(null);
            onSelectAuthor(uid);
          }}
          onToggleFollow={onToggleFollow}
          onRequireAuth={onSignIn}
        />
      )}

      {requestsModalOpen && isOwnProfile && onAcceptFollowRequest && onDeclineFollowRequest && (
        <FollowRequestsModal
          requests={incomingFollowRequests}
          onClose={() => setRequestsModalOpen(false)}
          onAccept={onAcceptFollowRequest}
          onDecline={onDeclineFollowRequest}
          onSelectUser={(uid) => {
            setRequestsModalOpen(false);
            onSelectAuthor(uid);
          }}
        />
      )}

      {/* Inline Profile Story Viewer Modal */}
      {activeStory && activeStoryIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/95 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveStoryIndex(null)}
        >
          <div
            className="relative w-full max-w-md aspect-[9/16] max-h-[88dvh] rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-3 left-3 right-3 z-20 flex gap-1.5">
              {userStories.map((s, idx) => (
                <div
                  key={s.id}
                  className="h-0.5 flex-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className={`h-full bg-white transition-all ${
                      idx <= activeStoryIndex ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            <div className="absolute top-6 left-3 right-3 z-20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-white">
                <UserAvatar
                  src={activeStory.authorAvatarUrl}
                  name={activeStory.authorUsername}
                  size="sm"
                />
                <div>
                  <div className="text-sm font-semibold leading-tight">
                    {activeStory.authorUsername}
                  </div>
                  <div className="text-xs text-white/75">
                    {formatRelativeTimeAz(activeStory.createdAtMs)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveStoryIndex(null)}
                aria-label="Bağla"
                className="w-9 h-9 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/70 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 w-full h-full">
              <MediaRenderer
                mediaType={activeStory.mediaType}
                mediaUrl={activeStory.mediaUrl}
                alt={activeStory.caption || activeStory.authorUsername}
                autoPlayVideo
                bypassModalLock
              />
            </div>

            {activeStory.caption && (
              <div className="absolute bottom-0 left-0 right-0 z-10 p-5 pt-12 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
                <p className="text-sm text-white leading-relaxed">
                  {activeStory.caption}
                </p>
              </div>
            )}

            {activeStoryIndex > 0 && (
              <button
                type="button"
                onClick={() => setActiveStoryIndex(activeStoryIndex - 1)}
                aria-label="Əvvəlki hekayə"
                className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/70 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {activeStoryIndex < userStories.length - 1 && (
              <button
                type="button"
                onClick={() => setActiveStoryIndex(activeStoryIndex + 1)}
                aria-label="Növbəti hekayə"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/70 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Instagram-style Edit Profile & Hesab parametrləri Sheet */}
      {editOpen && (
        <EditProfileSheet
          profile={profile}
          creators={creators}
          userPosts={posts}
          userEmail={userEmail}
          initialSubView={editInitialSubView}
          isAdmin={isAdmin}
          pendingVerificationsCount={pendingVerificationsCount}
          moderationState={moderationState}
          onOpenAdminPanel={onOpenAdminPanel}
          onClose={() => setEditOpen(false)}
          onSaveProfile={onUpdateProfile}
          onUpdateFollowPrivacy={onUpdateFollowPrivacy}
          isDark={isDark}
          onToggleTheme={onToggleTheme}
          onSignOut={onSignOut}
          vaWallet={vaWallet}
          onOpenVaWallet={onOpenVaWallet}
          onOpenVaCashout={onOpenVaCashout}
          onOpenBannerEditor={
            onUpdateProfileBanner
              ? () => {
                  setEditOpen(false);
                  setBannerEditorOpen(true);
                }
              : undefined
          }
        />
      )}

      {bannerEditorOpen && isOwnProfile && onUpdateProfileBanner && (
        <ProfileBannerEditorModal
          profile={profile}
          onClose={() => setBannerEditorOpen(false)}
          onSave={onUpdateProfileBanner}
        />
      )}
    </div>
  );
}
