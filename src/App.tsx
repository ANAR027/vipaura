import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  clearSavedEmailLinkState,
  completeIncomingEmailLink,
  extractEmailLinkIntentFromUrl,
  getSavedEmailForSignIn,
  isIncomingEmailSignInLink,
  signOutCurrentUser,
  type EmailLinkIntent,
} from './lib/emailLinkAuth';
import { deleteDoc, doc, enableNetwork, getDoc } from 'firebase/firestore';
import { updatePageSeo } from './lib/seo';
import { LivePresenceProvider } from './lib/livePresenceContext';
import { Bookmark, Camera, Eye, Megaphone, Mic, Moon, Radio, RefreshCw, ShieldAlert, Sun, User as UserIcon, Wrench, X } from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { CallModal, type ActiveCallSession } from './components/CallModal';
import { CreatePostModal } from './components/CreatePostModal';
import type { StudioCreationMode } from './components/StoryCameraStudio';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { LiveRoomModal } from './components/LiveRoomModal';
import { UserAvatar } from './components/MediaRenderer';
import { MessagesView } from './components/MessagesView';
import { PostCard } from './components/PostCard';
import { PostDetailModal } from './components/PostDetailModal';
import { PostLikersModal } from './components/PostLikersModal';
import { ProfileView } from './components/ProfileView';
import type { ReelCreateTemplate } from './components/ReelsVideoPlayer';
import { ReelsView } from './components/ReelsView';
import { StoriesStrip } from './components/StoriesStrip';
import type { LiveSetupPayload } from './components/StoryCameraStudio';
import { BlockedAccountAppealModal } from './components/BlockedAccountAppealModal';
import { SpamRulesModal } from './components/SpamRulesContent';
import { TikTokUserSearchModal } from './components/TikTokUserSearchModal';
import { TopBar } from './components/TopBar';
import { VaWalletModal, type VaWalletModalTab } from './components/VaWalletModal';
import { VipAuraAdminModal } from './components/VipAuraAdminModal';
import {
  STARTER_POSTS,
  STARTER_PROFILES,
  STARTER_STORIES,
} from './data/starterFeed';
import { useRealtimeSocket } from './hooks/useRealtimeSocket';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import {
  createOrGetDirectConversation,
  sendDirectMessage,
  subscribeBlockedUsers,
  subscribeCallHistory,
  subscribeConversations,
} from './lib/dmService';
import {
  recordExplorePostInteraction,
  recordExploreSearchQuery,
} from './lib/exploreAlgorithm';
import {
  addComment,
  checkUserLikedPosts,
  createPost,
  createStory,
  deletePost,
  ensureUserProfile,
  fetchPublicCreators,
  fetchScopedRelationshipPosts,
  fetchUserProfileById,
  acceptFollowRequest,
  cancelFollowRequest,
  checkPendingFollowRequest,
  declineFollowRequest,
  sendFollowRequest,
  subscribeIncomingFollowRequests,
  subscribeOwnPosts,
  subscribePublicPosts,
  subscribePublicStories,
  subscribeUserBookmarks,
  subscribeUserFollowers,
  subscribeUserFollowing,
  subscribeUserLikedPostIds,
  subscribeUserReposts,
  fetchUserRepostIds,
  toggleBookmark,
  toggleFollow,
  toggleLike,
  toggleRepost,
  updatePostCaption,
  updatePostPrivacySettings,
  updateUserFollowPrivacy,
  updateUserProfile,
  updateUserProfileBanner,
  uploadMediaFile,
  type ProfileBannerPayload,
  type RegistrationDetails,
} from './lib/forsajService';
import {
  canViewerSeePost,
  type PostPrivacySettingsUpdate,
} from './lib/postPrivacy';
import {
  createLiveStream,
  endLiveStream,
  endLiveStreamKeepalive,
  subscribeActiveLiveStreams,
} from './lib/liveService';
import {
  prefetchVideoMedia,
  prefetchVideoQueue,
  syncMissingServerMedia,
} from './lib/mediaCache';
import {
  markMediaPermissionsPromptedOnce,
  requestAllMediaPermissionsOnce,
  shouldOfferOneTimePermissionSetup,
} from './lib/mediaPermissions';
import { pauseAllVideos } from './lib/videoPlaybackState';
import {
  extractVideoFramesBase64,
  formatRemainingBlockTimeAz,
  recordModerationViolation,
  scanFramesForViolation,
  subscribeAllAccountAppeals,
  subscribeUserModeration,
} from './lib/moderationService';
import {
  HEAD_ADMIN_MIN_FOLLOWERS,
  isVipAuraHeadAdmin,
  setHeadAdminFollowersCount,
  subscribeAllAdminAssignments,
  subscribeAllBusinessVerificationRequests,
  subscribeAllVerificationRequests,
  subscribeMyAdminAssignment,
} from './lib/verificationService';
import {
  ensureUserVaWallet,
  subscribeAllVaBalanceAdmins,
  subscribeMyVaBalanceAdmin,
  subscribeUserVaWallet,
  subscribeVaFinanceLogs,
  subscribeVaPackages,
  subscribeVaPricingSettings,
  subscribeVaTopupSellers,
} from './lib/vaWalletService';
import {
  mergeGiftsWithDefaults,
  subscribeLiveGifts,
} from './lib/liveGiftsService';
import type {
  AccountAppeal,
  AdminAssignment,
  AspectRatioOption,
  CallRecord,
  Conversation,
  FilterPreset,
  FollowRequest,
  LiveGift,
  LiveStream,
  MediaType,
  NavView,
  Post,
  PostVisibility,
  Story,
  UserModerationState,
  UserProfile,
  VaBalanceAdmin,
  VaFinanceLog,
  VaPackageConfig,
  VaPricingSettings,
  VaTopupSeller,
  BusinessVerificationRequest,
  VaWallet,
  VerificationRequest,
  AppBannerAccent,
  AppLiveConfig,
} from './types';
import {
  DEFAULT_APP_LIVE_CONFIG,
  subscribeAppLiveConfig,
} from './lib/appConfigService';

const ANNOUNCEMENT_ACCENT_CLASSES: Record<AppBannerAccent, string> = {
  sky: 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/45 text-sky-900 dark:text-sky-100',
  emerald:
    'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-900 dark:text-emerald-100',
  amber:
    'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/45 text-amber-900 dark:text-amber-100',
  rose: 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/45 text-rose-900 dark:text-rose-100',
  violet:
    'border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/45 text-violet-900 dark:text-violet-100',
};

const CACHED_PROFILE_KEY = 'vipaura_cached_profile_v1';

function readCachedProfile(uid: string): UserProfile | null {
  try {
    const raw = window.localStorage.getItem(CACHED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (parsed && parsed.uid === uid && typeof parsed.username === 'string') {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedProfile(profile: UserProfile): void {
  try {
    window.localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

function clearCachedProfile(): void {
  try {
    window.localStorage.removeItem(CACHED_PROFILE_KEY);
  } catch {
    // ignore storage errors
  }
}

function ForsajApp() {
  const [authReady, setAuthReady] = useState(false);
  const [currentProfile, setCurrentProfile] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<NavView>('feed');
  const [viewedProfileId, setViewedProfileId] = useState<string | null>(null);

  const [posts, setPosts] = useState<Post[]>([]);
  const [ownPosts, setOwnPosts] = useState<Post[]>([]);
  const [relationshipPosts, setRelationshipPosts] = useState<Post[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStream[]>([]);
  const [creators, setCreators] = useState<UserProfile[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [likedPostIndexIds, setLikedPostIndexIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [repostedIds, setRepostedIds] = useState<Set<string>>(new Set());
  const [viewedUserRepostIds, setViewedUserRepostIds] = useState<Set<string>>(new Set());
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [followerIds, setFollowerIds] = useState<Set<string>>(new Set());
  const [incomingFollowRequests, setIncomingFollowRequests] = useState<FollowRequest[]>([]);
  const [requestedTargetIds, setRequestedTargetIds] = useState<Set<string>>(new Set());
  const [feedFilter, setFeedFilter] = useState<'all' | 'image' | 'video'>('all');
  const [feedRefreshSeq, setFeedRefreshSeq] = useState(0);
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [shuffledPostOrder, setShuffledPostOrder] = useState<string[] | null>(null);
  const lastTopPostIdRef = useRef<string | null>(null);
  const lastTopVideoIdRef = useRef<string | null>(null);
  const feedRefreshTimerRef = useRef<number | null>(null);

  const [createOpen, setCreateOpen] = useState<{
    open: boolean;
    mode: StudioCreationMode;
    mediaType: MediaType;
    initialAspectRatio?: AspectRatioOption;
    initialFilterName?: FilterPreset;
    initialCaption?: string;
    templateNotice?: string;
  }>({ open: false, mode: 'post', mediaType: 'image' });
  const [activeLiveSession, setActiveLiveSession] = useState<{
    stream: LiveStream;
    initialStream?: MediaStream | null;
    initialRetouch?: boolean;
    initialFaceEffectId?: string;
    initialFaceEffectIntensity?: number;
  } | null>(null);
  const [interestedReelIds, setInterestedReelIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('forsaj_interested_reels');
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const [hiddenReelIds, setHiddenReelIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('forsaj_hidden_reels');
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const [detailPost, setDetailPost] = useState<Post | null>(null);
  const [detailVideoQueue, setDetailVideoQueue] = useState<Post[] | null>(null);
  const [likersTargetPost, setLikersTargetPost] = useState<Post | null>(null);
  const [exploreSignalRev, setExploreSignalRev] = useState(0);
  const [exploreExternalSearch, setExploreExternalSearch] = useState<{
    query: string;
    seq: number;
  } | null>(null);

  const trackPostSignal = (
    post: Post,
    kind: 'open' | 'like' | 'unlike' | 'save' | 'comment' | 'share' | 'interested' | 'hide'
  ) => {
    const author = creators.find((c) => c.uid === post.authorId);
    recordExplorePostInteraction(post, kind, verifiedUser?.uid, author);
    setExploreSignalRev((n) => n + 1);
  };

  const openPostDetail = (post: Post, videoQueue?: Post[]) => {
    trackPostSignal(post, 'open');
    setDetailPost(post);
    setDetailVideoQueue(videoQueue && videoQueue.length > 0 ? videoQueue : null);
  };

  const closePostDetail = () => {
    setDetailPost(null);
    setDetailVideoQueue(null);
  };
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [emailLinkPrompt, setEmailLinkPrompt] = useState<{
    href: string;
    intent: EmailLinkIntent;
  } | null>(null);
  const [emailLinkConfirmInput, setEmailLinkConfirmInput] = useState('');
  const [emailLinkBusy, setEmailLinkBusy] = useState(false);
  const [emailLinkStatusMsg, setEmailLinkStatusMsg] = useState('');
  const [permissionPromptOpen, setPermissionPromptOpen] = useState(false);
  const [requestingPermissions, setRequestingPermissions] = useState(false);
  const [authError, setAuthError] = useState('');
  const [verifiedUser, setVerifiedUser] = useState<User | null>(null);
  const [profileServerSyncedUid, setProfileServerSyncedUid] = useState<string>('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [pendingConvId, setPendingConvId] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [userModeration, setUserModeration] = useState<UserModerationState | null>(null);
  const [moderationBanner, setModerationBanner] = useState<string>('');
  const [verificationRequests, setVerificationRequests] = useState<VerificationRequest[]>([]);
  const [businessVerificationRequests, setBusinessVerificationRequests] = useState<BusinessVerificationRequest[]>([]);
  const [adminAssignments, setAdminAssignments] = useState<AdminAssignment[]>([]);
  const [isDelegatedAdmin, setIsDelegatedAdmin] = useState(false);
  const [myVaBalanceAdmin, setMyVaBalanceAdmin] = useState<VaBalanceAdmin | null>(null);
  const [vaBalanceAdmins, setVaBalanceAdmins] = useState<VaBalanceAdmin[]>([]);
  const [vaTopupSellers, setVaTopupSellers] = useState<VaTopupSeller[]>([]);
  const [vaPackages, setVaPackages] = useState<VaPackageConfig[]>([]);
  const [vaPricingSettings, setVaPricingSettings] =
    useState<VaPricingSettings | null>(null);
  const [vaFinanceLogs, setVaFinanceLogs] = useState<VaFinanceLog[]>([]);
  const [liveGifts, setLiveGifts] = useState<LiveGift[]>([]);
  const [accountAppeals, setAccountAppeals] = useState<AccountAppeal[]>([]);
  const [appConfig, setAppConfig] = useState<AppLiveConfig>(DEFAULT_APP_LIVE_CONFIG);
  const [dismissedAnnouncementId, setDismissedAnnouncementId] = useState<string>(() => {
    try {
      return window.localStorage.getItem('vipaura_dismissed_announcement') || '';
    } catch {
      return '';
    }
  });
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [spamRulesOpen, setSpamRulesOpen] = useState(false);
  const [userSearchOpen, setUserSearchOpen] = useState(false);
  const [vaWallet, setVaWallet] = useState<VaWallet | null>(null);
  const [vaWalletModal, setVaWalletModal] = useState<{
    open: boolean;
    notice?: string;
    minCoins?: number;
    initialTab?: VaWalletModalTab;
  }>({ open: false });
  const pendingRegistrationRef = useRef<RegistrationDetails | undefined>(undefined);
  const inFlightSyncRef = useRef<{ uid: string; promise: Promise<boolean> } | null>(null);
  const inFlightLikeRef = useRef<Set<string>>(new Set());
  const inFlightBookmarkRef = useRef<Set<string>>(new Set());
  const inFlightRepostRef = useRef<Set<string>>(new Set());
  const inFlightFollowRef = useRef<Set<string>>(new Set());
  const checkedLikeIdsRef = useRef<Set<string>>(new Set());
  const pendingVideoModerationTimersRef = useRef<Map<string, number>>(new Map());
  const currentPostsCountRef = useRef<number>(0);
  currentPostsCountRef.current = currentProfile?.postsCount ?? 0;

  const clearAllDelayedVideoChecks = () => {
    pendingVideoModerationTimersRef.current.forEach((timerId) => {
      window.clearTimeout(timerId);
    });
    pendingVideoModerationTimersRef.current.clear();
  };

  useEffect(() => {
    return () => {
      clearAllDelayedVideoChecks();
    };
  }, []);

  const {
    onlineIds,
    lastSeenMap,
    endedLiveStreamIds,
    typingByConv,
    incomingCall,
    wsOpenSeq,
    clearIncomingCall,
    markLiveStreamEnded,
    sendSignal,
    sendTyping,
    setRtcListener,
    setLiveListener,
  } = useRealtimeSocket(verifiedUser?.uid);

  const visibleLiveStreams = useMemo(
    () =>
      liveStreams.filter(
        (s) => s.status === 'live' && !endedLiveStreamIds.has(s.id)
      ),
    [liveStreams, endedLiveStreamIds]
  );

  const [liveAvatarPrompt, setLiveAvatarPrompt] = useState<{
    stream: LiveStream;
    onViewProfile?: () => void;
  } | null>(null);

  const liveByHostId = useMemo(() => {
    const map = new Map<string, LiveStream>();
    visibleLiveStreams.forEach((s) => {
      const existing = map.get(s.hostId);
      if (!existing || s.startedAtMs > existing.startedAtMs) {
        map.set(s.hostId, s);
      }
    });
    return map;
  }, [visibleLiveStreams]);

  useEffect(() => {
    if (!liveAvatarPrompt) return;
    if (!visibleLiveStreams.some((s) => s.id === liveAvatarPrompt.stream.id)) {
      setLiveAvatarPrompt(null);
    }
  }, [liveAvatarPrompt, visibleLiveStreams]);

  const livePresenceValue = useMemo(
    () => ({
      liveByHostId,
      promptOpenLiveForAvatar: (stream: LiveStream, onViewProfile?: () => void) => {
        setLiveAvatarPrompt({ stream, onViewProfile });
      },
    }),
    [liveByHostId]
  );

  const mergedLiveGiftPresets = useMemo(
    () => mergeGiftsWithDefaults(liveGifts),
    [liveGifts]
  );

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('forsaj_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('forsaj_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  const syncVerifiedSession = (user: User): Promise<boolean> => {
    if (inFlightSyncRef.current?.uid === user.uid) {
      return inFlightSyncRef.current.promise;
    }
    setVerifiedUser(user);
    const cached = readCachedProfile(user.uid);
    if (cached) {
      setCurrentProfile((prev) => (prev?.uid === user.uid ? prev : cached));
    }
    const promise = (async () => {
      try {
        const prof = await ensureUserProfile(user, pendingRegistrationRef.current);
        pendingRegistrationRef.current = undefined;
        setCurrentProfile(prof);
        setProfileServerSyncedUid(prof.uid);
        writeCachedProfile(prof);
        setVerifiedUser(user);
        setAuthError('');
        return true;
      } catch (err) {
        console.warn('Profil sinxronizasiya xəbərdarlığı:', err);
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        setAuthError(
          msg.includes('offline') || msg.includes('unavailable')
            ? 'İnternet bağlantısı zəifdir və ya oflayndır. Bağlantı bərpa olunan kimi yenidən yoxlanılacaq.'
            : 'Profil məlumatları yüklənərkən xəta baş verdi. Zəhmət olmasa yenidən cəhd edin.'
        );
        return false;
      } finally {
        if (inFlightSyncRef.current?.uid === user.uid) {
          inFlightSyncRef.current = null;
        }
      }
    })();
    inFlightSyncRef.current = { uid: user.uid, promise };
    return promise;
  };

  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const msg =
        event.reason instanceof Error
          ? event.reason.message
          : String(event.reason || '');
      if (
        msg.includes('Pending promise was never set') ||
        msg.includes('PopupOperation')
      ) {
        event.preventDefault();
        setAuthError(
          'Giriş pəncərəsi yarımçıq bağlandı. Zəhmət olmasa yenidən cəhd edin.'
        );
      }
    };
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    void getRedirectResult(auth).catch((err) => {
      console.warn('Auth redirect warning:', err);
    });

    if (isIncomingEmailSignInLink(window.location.href)) {
      const href = window.location.href;
      const intent = extractEmailLinkIntentFromUrl(href);
      const savedEmail = getSavedEmailForSignIn();
      if (savedEmail) {
        setEmailLinkBusy(true);
        void completeIncomingEmailLink(savedEmail, href, intent)
          .then(async ({ intent: doneIntent, credential }) => {
            setEmailLinkStatusMsg(
              doneIntent === 'link'
                ? 'E-poçt ünvanınız hesaba uğurla bağlandı.'
                : doneIntent === 'reauth'
                  ? 'Kimliyiniz e-poçt linki ilə yenidən təsdiqləndi.'
                  : 'E-poçt linki ilə uğurla daxil oldunuz.'
            );
            if (credential.user) {
              await syncSessionRef.current(credential.user);
            }
          })
          .catch((err) => {
            setAuthError(
              err instanceof Error
                ? err.message
                : 'E-poçt linki təsdiqlənmədi və ya müddəti bitib.'
            );
          })
          .finally(() => setEmailLinkBusy(false));
      } else {
        setEmailLinkPrompt({ href, intent });
      }
    }

    let hydrated = false;
    void auth.authStateReady().finally(() => {
      hydrated = true;
    });

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user && (user.emailVerified || Boolean(user.phoneNumber))) {
        await syncVerifiedSession(user);
        setAuthReady(true);
        return;
      }
      if (!hydrated) {
        await auth.authStateReady().catch(() => {});
        hydrated = true;
        const settledUser = auth.currentUser;
        if (
          settledUser &&
          (settledUser.emailVerified || Boolean(settledUser.phoneNumber))
        ) {
          await syncVerifiedSession(settledUser);
          setAuthReady(true);
          return;
        }
      }
      clearCachedProfile();
      setVerifiedUser(null);
      setProfileServerSyncedUid('');
      setCurrentProfile(null);
      setPosts([]);
      setStories([]);
      setLiveStreams([]);
      setCreators([]);
      setLikedIds(new Set());
      setLikedPostIndexIds(new Set());
      setSavedIds(new Set());
      setRepostedIds(new Set());
      setFollowingIds(new Set());
      setVaWallet(null);
      setVaWalletModal({ open: false });
      setActiveLiveSession((prev) => {
        prev?.initialStream?.getTracks().forEach((t) => t.stop());
        return null;
      });
      setAuthReady(true);
    });
    return () => {
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (verifiedUser && currentProfile && authModalOpen) {
      setAuthModalOpen(false);
    }
  }, [verifiedUser, currentProfile, authModalOpen]);

  useEffect(() => {
    if (verifiedUser && currentProfile && currentProfile.uid === verifiedUser.uid) {
      writeCachedProfile(currentProfile);
    }
  }, [verifiedUser, currentProfile]);

  const syncSessionRef = useRef(syncVerifiedSession);
  syncSessionRef.current = syncVerifiedSession;

  useEffect(() => {
    const retrySessionSync = () => {
      const user = auth.currentUser;
      if (
        user &&
        (user.emailVerified || Boolean(user.phoneNumber)) &&
        (!currentProfile || authError)
      ) {
        void enableNetwork(db)
          .catch(() => {})
          .finally(() => {
            void syncSessionRef.current(user);
          });
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        retrySessionSync();
      }
    };
    window.addEventListener('online', retrySessionSync);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', retrySessionSync);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentProfile, authError]);

  const verifiedUid = verifiedUser?.uid || '';
  const isHeadAdmin = isVipAuraHeadAdmin(
    verifiedUser?.email,
    verifiedUser?.emailVerified
  );
  const isAdmin = isHeadAdmin || isDelegatedAdmin;
  const isVaBalanceAdmin = isHeadAdmin || Boolean(myVaBalanceAdmin);
  const canOpenAdminPanel = isAdmin || isVaBalanceAdmin;
  const headAdminFollowersSyncedRef = useRef<string>('');

  useEffect(() => {
    if (!isHeadAdmin || !currentProfile) return;
    if (profileServerSyncedUid !== currentProfile.uid) return;
    if (currentProfile.followersCount >= HEAD_ADMIN_MIN_FOLLOWERS) return;
    if (headAdminFollowersSyncedRef.current === currentProfile.uid) return;
    headAdminFollowersSyncedRef.current = currentProfile.uid;

    const targetUid = currentProfile.uid;
    void setHeadAdminFollowersCount(targetUid, HEAD_ADMIN_MIN_FOLLOWERS).then(
      (syncedCount) => {
        if (syncedCount === null) return;
        setCurrentProfile((prev) =>
          prev && prev.uid === targetUid
            ? {
                ...prev,
                followersCount: Math.max(prev.followersCount, syncedCount),
              }
            : prev
        );
        setCreators((prev) =>
          prev.map((c) =>
            c.uid === targetUid
              ? {
                  ...c,
                  followersCount: Math.max(c.followersCount, syncedCount),
                }
              : c
          )
        );
      }
    );
  }, [isHeadAdmin, currentProfile, profileServerSyncedUid]);

  const currentAdminName = useMemo(() => {
    if (currentProfile) {
      const dName = (currentProfile.displayName || '').trim();
      const uName = (currentProfile.username || '').trim();
      if (dName && uName && dName.toLowerCase() !== uName.toLowerCase()) {
        return `${dName} (@${uName})`;
      }
      if (dName) return dName;
      if (uName) return `@${uName}`;
    }
    return verifiedUser?.displayName || verifiedUser?.email || 'VipAura Admin';
  }, [currentProfile, verifiedUser?.displayName, verifiedUser?.email]);

  const openAdminPanel = () => {
    if (!canOpenAdminPanel) return;
    setAdminPanelOpen(true);
    if (isHeadAdmin) {
      void fetchPublicCreators(100).then(setCreators).catch(() => {});
    }
  };

  useEffect(() => {
    if (!authReady || !verifiedUid) {
      clearAllDelayedVideoChecks();
      setOwnPosts([]);
      setRelationshipPosts([]);
      setFollowerIds(new Set());
      setIncomingFollowRequests([]);
      setRequestedTargetIds(new Set());
      setConversations([]);
      setCalls([]);
      setBlockedIds(new Set());
      setLiveStreams([]);
      setUserModeration(null);
      setModerationBanner('');
      setVerificationRequests([]);
      setAdminAssignments([]);
      setIsDelegatedAdmin(false);
      setMyVaBalanceAdmin(null);
      setVaBalanceAdmins([]);
      setVaFinanceLogs([]);
      setLiveGifts([]);
      setAdminPanelOpen(false);
      setVaWallet(null);
      setVaWalletModal({ open: false });
      return;
    }
    const unsubPosts = subscribePublicPosts((livePosts) => {
      setPosts(livePosts);
    });
    const unsubOwnPosts = subscribeOwnPosts(verifiedUid, setOwnPosts);
    const unsubStories = subscribePublicStories((liveStories) => {
      setStories(liveStories);
    });
    const unsubLive = subscribeActiveLiveStreams((streams) => {
      setLiveStreams(streams);
    });
    const unsubBookmarks = subscribeUserBookmarks(verifiedUid, setSavedIds);
    const unsubReposts = subscribeUserReposts(verifiedUid, setRepostedIds);
    const unsubLikedIndex = subscribeUserLikedPostIds(verifiedUid, (ids) => {
      setLikedPostIndexIds(ids);
      if (ids.size > 0) {
        setLikedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.add(id));
          return next;
        });
      }
    });
    const unsubFollowing = subscribeUserFollowing(
      verifiedUid,
      setFollowingIds
    );
    const unsubFollowers = subscribeUserFollowers(verifiedUid, setFollowerIds);
    const unsubFollowRequests = subscribeIncomingFollowRequests(
      verifiedUid,
      setIncomingFollowRequests
    );
    const unsubConvs = subscribeConversations(verifiedUid, setConversations);
    const unsubCalls = subscribeCallHistory(verifiedUid, setCalls);
    const unsubBlocked = subscribeBlockedUsers(verifiedUid, setBlockedIds);
    const unsubModeration = subscribeUserModeration(
      verifiedUid,
      setUserModeration
    );
    const unsubVaWallet = subscribeUserVaWallet(verifiedUid, setVaWallet);
    const unsubLiveGifts = subscribeLiveGifts(setLiveGifts);
    void fetchPublicCreators().then(setCreators).catch(console.error);

    return () => {
      unsubPosts();
      unsubOwnPosts();
      unsubStories();
      unsubLive();
      unsubBookmarks();
      unsubReposts();
      unsubLikedIndex();
      unsubFollowing();
      unsubFollowers();
      unsubFollowRequests();
      unsubConvs();
      unsubCalls();
      unsubBlocked();
      unsubModeration();
      unsubVaWallet();
      unsubLiveGifts();
    };
  }, [authReady, verifiedUid]);

  useEffect(() => {
    return subscribeAppLiveConfig(setAppConfig);
  }, []);

  useEffect(() => {
    if (!authReady || !verifiedUid || !currentProfile) return;
    if (currentProfile.uid !== verifiedUid || currentProfile.uid.startsWith('demo_')) {
      return;
    }
    void ensureUserVaWallet(currentProfile).catch((err) => {
      console.warn('VA wallet ensure warning:', err);
    });
  }, [
    authReady,
    verifiedUid,
    currentProfile?.uid,
    currentProfile?.username,
    currentProfile?.displayName,
    currentProfile?.avatarUrl,
  ]);

  useEffect(() => {
    if (!authReady || !verifiedUid) {
      setRelationshipPosts([]);
      return;
    }
    let cancelled = false;
    void fetchScopedRelationshipPosts(verifiedUid, followingIds, followerIds)
      .then((list) => {
        if (!cancelled) setRelationshipPosts(list);
      })
      .catch(() => {
        if (!cancelled) setRelationshipPosts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, verifiedUid, followingIds, followerIds]);

  useEffect(() => {
    setIsDelegatedAdmin(false);
    if (!authReady || !verifiedUid || isHeadAdmin) {
      return;
    }
    return subscribeMyAdminAssignment(verifiedUid, setIsDelegatedAdmin);
  }, [authReady, verifiedUid, isHeadAdmin]);

  useEffect(() => {
    setMyVaBalanceAdmin(null);
    if (!authReady || !verifiedUid || isHeadAdmin) {
      return;
    }
    return subscribeMyVaBalanceAdmin(verifiedUid, setMyVaBalanceAdmin);
  }, [authReady, verifiedUid, isHeadAdmin]);

  useEffect(() => {
    if (!authReady || !verifiedUid) {
      setVaTopupSellers([]);
      setVaPackages([]);
      setVaPricingSettings(null);
      return;
    }
    const unsubSellers = subscribeVaTopupSellers(setVaTopupSellers);
    const unsubPackages = subscribeVaPackages(setVaPackages);
    const unsubPricing = subscribeVaPricingSettings(setVaPricingSettings);
    return () => {
      unsubSellers();
      unsubPackages();
      unsubPricing();
    };
  }, [authReady, verifiedUid]);

  useEffect(() => {
    if (!authReady || !verifiedUid || !canOpenAdminPanel) {
      setVerificationRequests([]);
      setBusinessVerificationRequests([]);
      setAdminAssignments([]);
      setVaBalanceAdmins([]);
      setVaFinanceLogs([]);
      setAccountAppeals([]);
      setAdminPanelOpen(false);
      return;
    }
    const unsubVerifications = isAdmin
      ? subscribeAllVerificationRequests(setVerificationRequests)
      : () => {};
    const unsubBusinessVerifications = isAdmin
      ? subscribeAllBusinessVerificationRequests(setBusinessVerificationRequests)
      : () => {};
    const unsubAdmins = isHeadAdmin
      ? subscribeAllAdminAssignments(setAdminAssignments)
      : () => {};
    const unsubVaAdmins = isHeadAdmin
      ? subscribeAllVaBalanceAdmins(setVaBalanceAdmins)
      : () => {};
    const unsubFinanceLogs = isHeadAdmin
      ? subscribeVaFinanceLogs(setVaFinanceLogs, 250)
      : () => {};
    const unsubAppeals = isHeadAdmin
      ? subscribeAllAccountAppeals(setAccountAppeals)
      : () => {};
    if (isHeadAdmin) {
      void fetchPublicCreators(100).then(setCreators).catch(console.error);
    }
    return () => {
      unsubVerifications();
      unsubBusinessVerifications();
      unsubAdmins();
      unsubVaAdmins();
      unsubFinanceLogs();
      unsubAppeals();
    };
  }, [authReady, verifiedUid, canOpenAdminPanel, isAdmin, isHeadAdmin]);

  useEffect(() => {
    if (incomingCall && !activeCall) {
      setActiveCall({
        callId: incomingCall.callId,
        convId: incomingCall.convId,
        callType: incomingCall.callType,
        direction: 'incoming',
        peerName: incomingCall.callerName,
        peerAvatar: incomingCall.callerAvatar,
        targetUids: incomingCall.participantIds.filter(
          (id) => id !== verifiedUser?.uid
        ),
        participantCount: incomingCall.participantIds.length,
      });
      clearIncomingCall();
    }
  }, [incomingCall, activeCall, verifiedUser?.uid, clearIncomingCall]);

  useEffect(() => {
    checkedLikeIdsRef.current.clear();
  }, [verifiedUser?.uid]);

  useEffect(() => {
    if (!verifiedUser || posts.length === 0) return;
    const uncheckedIds = posts
      .filter((p) => !p.isDemo && !checkedLikeIdsRef.current.has(p.id))
      .map((p) => p.id)
      .slice(0, 30);
    if (uncheckedIds.length === 0) return;
    uncheckedIds.forEach((id) => checkedLikeIdsRef.current.add(id));

    void checkUserLikedPosts(uncheckedIds, verifiedUser.uid)
      .then((fetchedLikes) => {
        if (fetchedLikes.size === 0) return;
        setLikedIds((prev) => {
          const next = new Set(prev);
          fetchedLikes.forEach((id) => next.add(id));
          return next;
        });
      })
      .catch((err) => {
        uncheckedIds.forEach((id) => checkedLikeIdsRef.current.delete(id));
        console.warn(err);
      });
  }, [verifiedUser, posts]);

  const unreadDmCount = useMemo(() => {
    if (!verifiedUser) return 0;
    return conversations.filter(
      (c) =>
        !c.archivedBy.includes(verifiedUser.uid) &&
        c.unreadFor.includes(verifiedUser.uid)
    ).length;
  }, [conversations, verifiedUser]);

  const pendingVerificationsCount = useMemo(
    () =>
      verificationRequests.filter((r) => r.status === 'pending').length +
      businessVerificationRequests.filter((r) => r.status === 'pending').length,
    [verificationRequests, businessVerificationRequests]
  );

  const handleMessageUser = async (target: UserProfile) => {
    if (!currentProfile) {
      handleSignIn();
      return;
    }
    if (target.uid === currentProfile.uid) return;
    try {
      const conv = await createOrGetDirectConversation(
        currentProfile,
        target,
        false,
        followingIds.has(target.uid)
      );
      setPendingConvId(conv.id);
      setActiveView('messages');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Söhbət açıla bilmədi.'
      );
    }
  };

  const handleSignIn = () => {
    setAuthError('');
    setAuthModalOpen(true);
  };

  const handleSignOut = async () => {
    const uid = verifiedUser?.uid || auth.currentUser?.uid || '';
    const hostedIds = new Set<string>();
    if (activeLiveSession) {
      activeLiveSession.initialStream?.getTracks().forEach((t) => t.stop());
      if (
        activeLiveSession.stream.hostId === uid &&
        activeLiveSession.stream.status === 'live'
      ) {
        hostedIds.add(activeLiveSession.stream.id);
      }
    }
    if (uid) {
      liveStreams.forEach((s) => {
        if (s.hostId === uid && s.status === 'live') {
          hostedIds.add(s.id);
        }
      });
    }
    if (hostedIds.size > 0) {
      const idToken = await auth.currentUser?.getIdToken(false).catch(() => '') || '';
      const ids = Array.from(hostedIds);
      ids.forEach((streamId) => {
        markLiveStreamEnded(streamId);
        sendSignal({
          type: 'live:host-stop',
          streamId,
        });
        endLiveStreamKeepalive(streamId, { idToken });
      });
      await Promise.allSettled(ids.map((streamId) => endLiveStream(streamId)));
    }
    setActiveLiveSession(null);
    clearAllDelayedVideoChecks();
    clearCachedProfile();
    await signOutCurrentUser();
    pendingRegistrationRef.current = undefined;
    setIsDelegatedAdmin(false);
    setMyVaBalanceAdmin(null);
    setVaBalanceAdmins([]);
    setVaFinanceLogs([]);
    setAdminPanelOpen(false);
    setVaWallet(null);
    setVaWalletModal({ open: false });
    setViewedProfileId(null);
    setDetailPost(null);
    setDetailVideoQueue(null);
    setPendingConvId(null);
    setActiveCall(null);
    setLiveStreams([]);
    setAuthError('');
    setActiveView('feed');
  };

  const allCreators = useMemo(() => {
    const map = new Map<string, UserProfile>();
    creators.forEach((c) => map.set(c.uid, c));
    STARTER_PROFILES.forEach((c) => {
      if (!map.has(c.uid)) map.set(c.uid, c);
    });
    if (currentProfile) map.set(currentProfile.uid, currentProfile);
    return Array.from(map.values());
  }, [creators, currentProfile]);

  const privateLockedAuthorIds = useMemo(() => {
    const set = new Set<string>();
    allCreators.forEach((c) => {
      if (
        c.isPrivateAccount &&
        c.uid !== verifiedUid &&
        !followingIds.has(c.uid)
      ) {
        set.add(c.uid);
      }
    });
    return set;
  }, [allCreators, verifiedUid, followingIds]);

  const mergedPosts = useMemo(() => {
    const byId = new Map<string, Post>();
    const addCandidate = (p: Post) => {
      if (privateLockedAuthorIds.has(p.authorId)) return;
      if (!canViewerSeePost(p, verifiedUid, followingIds, followerIds)) return;
      const existing = byId.get(p.id);
      if (!existing || p.updatedAtMs >= existing.updatedAtMs) {
        byId.set(p.id, p);
      }
    };
    posts.forEach(addCandidate);
    relationshipPosts.forEach(addCandidate);
    ownPosts.forEach(addCandidate);
    const liveMerged = Array.from(byId.values()).sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );
    return [...liveMerged, ...STARTER_POSTS];
  }, [
    posts,
    ownPosts,
    relationshipPosts,
    verifiedUid,
    followingIds,
    followerIds,
    privateLockedAuthorIds,
  ]);

  const filteredFeedPosts = useMemo(() => {
    const base =
      feedFilter === 'all'
        ? mergedPosts
        : mergedPosts.filter((p) => p.mediaType === feedFilter);
    if (!shuffledPostOrder || shuffledPostOrder.length === 0) {
      return base;
    }
    const orderMap = new Map<string, number>();
    shuffledPostOrder.forEach((id, idx) => orderMap.set(id, idx));
    return [...base].sort((a, b) => {
      const idxA = orderMap.get(a.id);
      const idxB = orderMap.get(b.id);
      if (idxA === undefined && idxB === undefined) return b.createdAtMs - a.createdAtMs;
      if (idxA === undefined) return -1; // Keep newly published posts at top
      if (idxB === undefined) return 1;
      return idxA - idxB;
    });
  }, [mergedPosts, feedFilter, shuffledPostOrder]);

  const mergedStories = useMemo(() => {
    const accessibleLive = stories.filter(
      (s) => !privateLockedAuthorIds.has(s.authorId)
    );
    return [...accessibleLive, ...STARTER_STORIES];
  }, [stories, privateLockedAuthorIds]);

  const videoPosts = useMemo(
    () => mergedPosts.filter((p) => p.mediaType === 'video'),
    [mergedPosts]
  );

  const feedVideoPosts = useMemo(
    () => filteredFeedPosts.filter((p) => p.mediaType === 'video'),
    [filteredFeedPosts]
  );

  useEffect(() => {
    if (activeView !== 'feed' || feedVideoPosts.length === 0 || detailPost) return;
    prefetchVideoQueue(
      feedVideoPosts.map((v) => v.mediaUrl),
      0
    );
  }, [activeView, feedVideoPosts, detailPost]);

  useEffect(() => {
    const giftUrls = liveGifts
      .flatMap((g) => [g.mediaUrl || '', g.iconUrl || ''])
      .filter((u) => u && u.startsWith('/api/media/'));
    const mediaUrls = [
      ...giftUrls,
      ...posts.map((p) => p.mediaUrl),
      ...stories.map((s) => s.mediaUrl),
    ].filter((u) => u && u.startsWith('/api/media/'));
    if (mediaUrls.length === 0) return;
    void syncMissingServerMedia(mediaUrls).finally(() => {
      if (giftUrls.length > 0) {
        for (const gUrl of new Set(giftUrls)) {
          void prefetchVideoMedia(gUrl, { priority: 'low' });
        }
      }
    });
  }, [liveGifts, posts, stories]);

  useEffect(() => {
    if (!authReady || authModalOpen || createOpen.open || activeLiveSession || activeCall) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void shouldOfferOneTimePermissionSetup().then((shouldPrompt) => {
        if (!cancelled && shouldPrompt) {
          setPermissionPromptOpen(true);
        }
      });
    }, 650);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authReady, authModalOpen, createOpen.open, activeLiveSession, activeCall]);

  const savedPosts = useMemo(
    () => mergedPosts.filter((p) => savedIds.has(p.id)),
    [mergedPosts, savedIds]
  );

  const likedPosts = useMemo(() => {
    const combined = new Set<string>();
    likedIds.forEach((id) => combined.add(id));
    likedPostIndexIds.forEach((id) => combined.add(id));
    return mergedPosts.filter((p) => combined.has(p.id));
  }, [mergedPosts, likedIds, likedPostIndexIds]);

  const activeProfileRepostIds =
    !viewedProfileId || viewedProfileId === currentProfile?.uid
      ? repostedIds
      : viewedUserRepostIds;

  const repostedPosts = useMemo(
    () => mergedPosts.filter((p) => activeProfileRepostIds.has(p.id)),
    [mergedPosts, activeProfileRepostIds]
  );

  useEffect(() => {
    if (!viewedProfileId || viewedProfileId === currentProfile?.uid || !verifiedUid) {
      setViewedUserRepostIds(new Set());
      return;
    }
    let cancelled = false;
    void fetchUserRepostIds(viewedProfileId).then((ids) => {
      if (!cancelled) setViewedUserRepostIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedProfileId, currentProfile?.uid, verifiedUid]);

  const activeDetailPost = useMemo(() => {
    if (!detailPost) return null;
    return mergedPosts.find((p) => p.id === detailPost.id) || detailPost;
  }, [detailPost, mergedPosts]);

  const activeLikersPost = useMemo(() => {
    if (!likersTargetPost) return null;
    return mergedPosts.find((p) => p.id === likersTargetPost.id) || likersTargetPost;
  }, [likersTargetPost, mergedPosts]);

  const activeDetailVideoList = useMemo(() => {
    if (!activeDetailPost || activeDetailPost.mediaType !== 'video') return [];
    const postMap = new Map(mergedPosts.map((p) => [p.id, p]));
    const base =
      detailVideoQueue && detailVideoQueue.length > 0
        ? detailVideoQueue
        : videoPosts;
    const synced = base
      .map((item) => postMap.get(item.id) || item)
      .filter((item) => item.mediaType === 'video' && !hiddenReelIds.has(item.id));
    if (!synced.some((item) => item.id === activeDetailPost.id)) {
      synced.unshift(activeDetailPost);
    }
    return synced;
  }, [
    activeDetailPost,
    detailVideoQueue,
    mergedPosts,
    videoPosts,
    hiddenReelIds,
  ]);

  const postDeepLinkHandledRef = useRef(false);
  const userDeepLinkNavigatedRef = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedPostId = params.get('post');
    const sharedUserId = params.get('user');

    if (sharedPostId && !postDeepLinkHandledRef.current && mergedPosts.length > 0) {
      const found = mergedPosts.find((p) => p.id === sharedPostId);
      if (found) {
        setDetailPost(found);
        postDeepLinkHandledRef.current = true;
      }
    }

    if (sharedUserId) {
      if (!userDeepLinkNavigatedRef.current) {
        userDeepLinkNavigatedRef.current = true;
        setViewedProfileId(sharedUserId);
        setActiveView('profile');
      }
      if (
        !sharedUserId.startsWith('demo_') &&
        !allCreators.some((c) => c.uid === sharedUserId) &&
        verifiedUser
      ) {
        void fetchUserProfileById(sharedUserId).then((prof) => {
          if (prof) {
            setCreators((prev) =>
              prev.some((c) => c.uid === prof.uid) ? prev : [prof, ...prev]
            );
          }
        });
      }
    }
  }, [mergedPosts, allCreators, verifiedUser]);

  useEffect(() => {
    if (activeDetailPost) {
      updatePageSeo({
        title: `VipAura — @${activeDetailPost.authorUsername} paylaşımı`,
        description:
          activeDetailPost.caption?.trim() ||
          `@${activeDetailPost.authorUsername} istifadəçisinin VipAura platformasındakı paylaşımına baxın.`,
        image:
          activeDetailPost.mediaType === 'image'
            ? activeDetailPost.mediaUrl
            : undefined,
      });
    } else if (activeView === 'profile' && viewedProfileId) {
      const viewed = allCreators.find((c) => c.uid === viewedProfileId);
      updatePageSeo({
        title: viewed
          ? `VipAura — ${viewed.displayName || viewed.username} (@${viewed.username})`
          : 'VipAura — Profil',
        description:
          viewed?.bio?.trim() ||
          (viewed
            ? `@${viewed.username} profilinə, paylaşımlarına və canlı yayımlarına VipAura-da baxın.`
            : undefined),
        image: viewed?.avatarUrl || undefined,
      });
    } else if (activeView === 'reels') {
      updatePageSeo({
        title: 'VipAura Reels — Qısa Videolar və Trendlər',
        description:
          'VipAura Reels bölməsində ən populyar qısa videoları kəşf edin, bəyənin və öz videonuzu paylaşın.',
      });
    } else if (activeView === 'explore') {
      updatePageSeo({
        title: 'VipAura — Kəşf et və Canlı Yayımlar',
        description:
          'VipAura-da yeni yaradıcıları, aktiv canlı yayımları, PK yarışlarını və trend paylaşımları kəşf edin.',
      });
    } else if (activeView === 'messages') {
      updatePageSeo({
        title: 'VipAura — Mesajlar',
        description:
          'Dostlarınızla VipAura-da sürətli yazılı, səsli mesajlaşın və canlı yayımları paylaşın.',
      });
    } else {
      updatePageSeo({});
    }
  }, [activeDetailPost, activeView, viewedProfileId, allCreators]);

  const handleSelectAuthor = (authorId: string) => {
    setViewedProfileId(authorId);
    setActiveView('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (
      authorId &&
      !authorId.startsWith('demo_') &&
      !allCreators.some((c) => c.uid === authorId)
    ) {
      void fetchUserProfileById(authorId).then((prof) => {
        if (prof) {
          setCreators((prev) =>
            prev.some((c) => c.uid === prof.uid) ? prev : [prof, ...prev]
          );
        }
      });
    }
  };

  useEffect(() => {
    return () => {
      if (feedRefreshTimerRef.current) {
        window.clearTimeout(feedRefreshTimerRef.current);
      }
    };
  }, []);

  const refreshHomeFeed = () => {
    pauseAllVideos();
    closePostDetail();

    const currentVisible =
      feedFilter === 'all'
        ? mergedPosts
        : mergedPosts.filter((p) => p.mediaType === feedFilter);
    const prevTopPostId =
      lastTopPostIdRef.current ?? currentVisible[0]?.id ?? null;
    const prevTopVideoId =
      lastTopVideoIdRef.current ??
      currentVisible.find((p) => p.mediaType === 'video')?.id ??
      null;

    const shuffled = [...mergedPosts];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    // Ensure the top video changes on every Home tap when multiple videos exist
    const videoIndices: number[] = [];
    shuffled.forEach((p, idx) => {
      if (p.mediaType === 'video') videoIndices.push(idx);
    });
    if (videoIndices.length > 1) {
      const firstVideoIdx = videoIndices[0];
      if (shuffled[firstVideoIdx].id === prevTopVideoId) {
        const altPos =
          videoIndices[1 + Math.floor(Math.random() * (videoIndices.length - 1))];
        [shuffled[firstVideoIdx], shuffled[altPos]] = [
          shuffled[altPos],
          shuffled[firstVideoIdx],
        ];
      }
    }

    // Prefer a different post (and a different video when available) right at position 0
    if (shuffled.length > 1 && shuffled[0].id === prevTopPostId) {
      const altVideoIdx = shuffled.findIndex(
        (p, idx) =>
          idx > 0 &&
          p.mediaType === 'video' &&
          p.id !== prevTopPostId &&
          p.id !== prevTopVideoId
      );
      const swapIdx =
        altVideoIdx > 0
          ? altVideoIdx
          : shuffled.findIndex((p, idx) => idx > 0 && p.id !== prevTopPostId);
      if (swapIdx > 0) {
        [shuffled[0], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[0]];
      }
    } else if (feedFilter !== 'image' && videoIndices.length > 1 && shuffled[0].mediaType !== 'video') {
      const freshVideoIdx = shuffled.findIndex(
        (p) => p.mediaType === 'video' && p.id !== prevTopVideoId
      );
      if (freshVideoIdx > 0) {
        [shuffled[0], shuffled[freshVideoIdx]] = [shuffled[freshVideoIdx], shuffled[0]];
      }
    }

    const nextVisible =
      feedFilter === 'all'
        ? shuffled
        : shuffled.filter((p) => p.mediaType === feedFilter);
    lastTopPostIdRef.current = nextVisible[0]?.id ?? shuffled[0]?.id ?? null;
    lastTopVideoIdRef.current =
      nextVisible.find((p) => p.mediaType === 'video')?.id ??
      shuffled.find((p) => p.mediaType === 'video')?.id ??
      null;

    setShuffledPostOrder(shuffled.map((p) => p.id));
    setFeedRefreshSeq((n) => n + 1);
    setActiveView('feed');
    setFeedRefreshing(true);
    if (feedRefreshTimerRef.current) {
      window.clearTimeout(feedRefreshTimerRef.current);
    }
    feedRefreshTimerRef.current = window.setTimeout(() => {
      feedRefreshTimerRef.current = null;
      setFeedRefreshing(false);
    }, 450);

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (view: NavView) => {
    if (view === 'feed') {
      refreshHomeFeed();
      return;
    }
    if (view === 'profile') {
      setViewedProfileId(currentProfile?.uid || null);
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenHashtag = (tag: string) => {
    const cleaned = tag.trim().toLowerCase();
    if (!cleaned) return;
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    recordExploreSearchQuery(normalized, verifiedUser?.uid);
    setExploreSignalRev((n) => n + 1);
    closePostDetail();
    setExploreExternalSearch((prev) => ({
      query: normalized,
      seq: (prev?.seq ?? 0) + 1,
    }));
    handleNavigate('explore');
  };

  const handleSelectUsername = (username: string) => {
    const target = username.trim().replace(/^@/, '').toLowerCase();
    if (!target) return;
    const found = allCreators.find(
      (c) => c.username.toLowerCase() === target
    );
    if (found) {
      closePostDetail();
      handleSelectAuthor(found.uid);
    }
  };

  const handleToggleLike = async (post: Post) => {
    if (!verifiedUser) return;
    const currentlyLiked = likedIds.has(post.id);
    trackPostSignal(post, currentlyLiked ? 'unlike' : 'like');
    if (post.isDemo) {
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (next.has(post.id)) next.delete(post.id);
        else next.add(post.id);
        return next;
      });
      return;
    }
    if (inFlightLikeRef.current.has(post.id)) return;
    inFlightLikeRef.current.add(post.id);

    setLikedIds((prev) => {
      const next = new Set(prev);
      if (currentlyLiked) next.delete(post.id);
      else next.add(post.id);
      return next;
    });
    setLikedPostIndexIds((prev) => {
      const next = new Set(prev);
      if (currentlyLiked) next.delete(post.id);
      else next.add(post.id);
      return next;
    });
    try {
      await toggleLike(post.id, verifiedUser.uid, currentlyLiked);
    } catch {
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setLikedPostIndexIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
    } finally {
      inFlightLikeRef.current.delete(post.id);
    }
  };

  const handleToggleBookmark = async (post: Post) => {
    if (!verifiedUser || post.isDemo) return;
    if (inFlightBookmarkRef.current.has(post.id)) return;
    inFlightBookmarkRef.current.add(post.id);
    const currentlySaved = savedIds.has(post.id);
    if (!currentlySaved) trackPostSignal(post, 'save');
    try {
      await toggleBookmark(verifiedUser.uid, post.id, currentlySaved);
    } catch {
      // ignore failed toggle
    } finally {
      inFlightBookmarkRef.current.delete(post.id);
    }
  };

  const handleToggleRepost = async (post: Post) => {
    if (!verifiedUser) return;
    const currentlyReposted = repostedIds.has(post.id);
    if (post.isDemo) {
      setRepostedIds((prev) => {
        const next = new Set(prev);
        if (currentlyReposted) next.delete(post.id);
        else next.add(post.id);
        return next;
      });
      return;
    }
    if (inFlightRepostRef.current.has(post.id)) return;
    inFlightRepostRef.current.add(post.id);
    setRepostedIds((prev) => {
      const next = new Set(prev);
      if (currentlyReposted) next.delete(post.id);
      else next.add(post.id);
      return next;
    });
    try {
      await toggleRepost(verifiedUser.uid, post.id, currentlyReposted);
    } catch {
      setRepostedIds((prev) => {
        const next = new Set(prev);
        if (currentlyReposted) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
    } finally {
      inFlightRepostRef.current.delete(post.id);
    }
  };

  const handleToggleFollow = async (targetUid: string) => {
    if (!verifiedUser || targetUid.startsWith('demo_')) return;
    if (inFlightFollowRef.current.has(targetUid)) return;
    inFlightFollowRef.current.add(targetUid);
    const currentlyFollowing = followingIds.has(targetUid);
    const target = allCreators.find((c) => c.uid === targetUid);
    const isPrivateTarget = Boolean(target?.isPrivateAccount);
    const currentlyRequested = requestedTargetIds.has(targetUid);
    try {
      if (currentlyFollowing) {
        await toggleFollow(verifiedUser.uid, targetUid, true);
        const refreshed = await fetchPublicCreators();
        setCreators(refreshed);
        const updatedSelf = await ensureUserProfile(verifiedUser);
        setCurrentProfile(updatedSelf);
      } else if (isPrivateTarget) {
        if (currentlyRequested) {
          await cancelFollowRequest(verifiedUser.uid, targetUid);
          setRequestedTargetIds((prev) => {
            const next = new Set(prev);
            next.delete(targetUid);
            return next;
          });
        } else if (currentProfile) {
          await sendFollowRequest(currentProfile, targetUid);
          setRequestedTargetIds((prev) => {
            const next = new Set(prev);
            next.add(targetUid);
            return next;
          });
        }
      } else {
        await toggleFollow(verifiedUser.uid, targetUid, false);
        const refreshed = await fetchPublicCreators();
        setCreators(refreshed);
        const updatedSelf = await ensureUserProfile(verifiedUser);
        setCurrentProfile(updatedSelf);
      }
    } catch {
      // keep current follower state on failed batch
    } finally {
      inFlightFollowRef.current.delete(targetUid);
    }
  };

  const handleAcceptFollowRequest = async (requesterId: string) => {
    if (!verifiedUser) return;
    await acceptFollowRequest(verifiedUser.uid, requesterId);
    const refreshed = await fetchPublicCreators();
    setCreators(refreshed);
    const updatedSelf = await ensureUserProfile(verifiedUser);
    setCurrentProfile(updatedSelf);
  };

  const handleDeclineFollowRequest = async (requesterId: string) => {
    if (!verifiedUser) return;
    await declineFollowRequest(verifiedUser.uid, requesterId);
  };

  const isAccountDeletedNow = Boolean(
    !isHeadAdmin && userModeration?.accountDeleted
  );
  const isAccountBlockedNow = Boolean(
    !isHeadAdmin &&
      userModeration?.accountBlockedUntilMs &&
      userModeration.accountBlockedUntilMs > Date.now()
  );
  const isLiveBlockedNow = Boolean(
    !isHeadAdmin &&
      userModeration?.liveBlockedUntilMs &&
      userModeration.liveBlockedUntilMs > Date.now()
  );
  const guardAccountCreation = (): boolean => {
    if (!appConfig.features.uploadsEnabled && !isHeadAdmin) {
      setModerationBanner(
        'Yeni paylaşım funksiyası texniki yeniləmə səbəbilə müvəqqəti dayandırılıb.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    }
    if (
      userModeration?.accountBlockedUntilMs &&
      userModeration.accountBlockedUntilMs > Date.now()
    ) {
      setModerationBanner(
        `Səhifəniz 1 həftədə 3 xəbərdarlığa görə 5 günlük bloklanıb. Qalan müddət: ${formatRemainingBlockTimeAz(
          userModeration.accountBlockedUntilMs
        )}.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    }
    return true;
  };

  const handleModerationViolation = async (
    kind: 'live' | 'video',
    reasonAz: string,
    targetId?: string
  ) => {
    if (!verifiedUser) return;
    const outcome = await recordModerationViolation(
      verifiedUser.uid,
      kind,
      reasonAz,
      targetId
    );
    setUserModeration(outcome.state);
    if (outcome.accountBlockedJustTriggered) {
      setModerationBanner(
        `1 həftə ərzində ${outcome.warningsInWeek}/3 qayda pozuntusu aşkarlandı. Səhifə 5 günlük bloklandı!`
      );
    } else if (kind === 'live') {
      setModerationBanner(
        `Canlı yayım spam kimi dayandırıldı və 48 saatlıq bloklandı (${outcome.warningsInWeek}/3 həftəlik xəbərdarlıq).`
      );
    } else {
      setModerationBanner(
        `Spam qayda pozuntusu aşkarlandı və video silindi: ${reasonAz} (${outcome.warningsInWeek}/3 həftəlik xəbərdarlıq; 3 dəfə olduqda səhifə 5 günlük bloklanacaq).`
      );
    }
    return {
      ...outcome,
      liveBlockedUntilMs: outcome.state.liveBlockedUntilMs,
      accountBlockedUntilMs: outcome.state.accountBlockedUntilMs,
    };
  };

  const scheduleDelayedVideoSafetyCheck = (params: {
    targetType: 'post' | 'story';
    targetId: string;
    mediaUrl: string;
    uid: string;
  }) => {
    const { targetType, targetId, mediaUrl, uid } = params;
    if (!targetId || !mediaUrl || !uid) return;
    const timerKey = `${targetType}:${targetId}`;
    const existingTimer = pendingVideoModerationTimersRef.current.get(timerKey);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }
    const timerId = window.setTimeout(() => {
      pendingVideoModerationTimersRef.current.delete(timerKey);
      void (async () => {
        try {
          const activeAuthUser = auth.currentUser;
          if (!activeAuthUser || activeAuthUser.uid !== uid) return;

          const colName = targetType === 'post' ? 'posts' : 'stories';
          const targetSnap = await getDoc(doc(db, colName, targetId));
          if (!targetSnap.exists()) return;
          if (targetSnap.data()?.authorId !== uid) return;

          const frames = await extractVideoFramesBase64(mediaUrl, 4);
          if (frames.length === 0) return;

          const scanRes = await scanFramesForViolation({
            frames,
            context: 'video',
            mediaUrl,
          });
          if (!scanRes.flagged) return;

          if (targetType === 'post') {
            await deletePost(targetId, uid, currentPostsCountRef.current);
            setPosts((prev) => prev.filter((p) => p.id !== targetId));
            setDetailVideoQueue((prevQueue) =>
              prevQueue ? prevQueue.filter((p) => p.id !== targetId) : null
            );
            setDetailPost((prev) => (prev?.id === targetId ? null : prev));
            const refreshedSelf = await ensureUserProfile(activeAuthUser).catch(
              () => null
            );
            if (refreshedSelf) {
              setCurrentProfile(refreshedSelf);
            }
          } else {
            await deleteDoc(doc(db, 'stories', targetId));
            setStories((prev) => prev.filter((s) => s.id !== targetId));
          }

          const outcome = await recordModerationViolation(
            uid,
            'video',
            scanRes.reasonAz,
            targetId
          );
          setUserModeration(outcome.state);

          // Notify user ONLY when a violation is detected (never while scanning runs)
          if (outcome.accountBlockedJustTriggered) {
            setModerationBanner(
              `Spam qayda pozuntusu aşkarlandı və video silindi (${outcome.warningsInWeek}/3 həftəlik xəbərdarlıq). Səhifəniz 5 günlük bloklandı!`
            );
          } else {
            const reasonText =
              scanRes.reasonAz ||
              'Çılpaq və ya alt paltarı / intim görüntülər aşkarlandı.';
            setModerationBanner(
              `Spam qayda pozuntusu aşkarlandı və video silindi: ${reasonText} (${outcome.warningsInWeek}/3 həftəlik xəbərdarlıq; 3 dəfə olduqda səhifə 5 günlük bloklanacaq).`
            );
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch {
          // Silent during background check errors: never surface processing errors to the user
        }
      })();
    }, 30_000);
    pendingVideoModerationTimersRef.current.set(timerKey, timerId);
  };

  const handlePublishPost = async (payload: {
    mediaType: MediaType;
    mediaUrl: string;
    aspectRatio: AspectRatioOption;
    filterName: FilterPreset;
    caption: string;
    location: string;
    visibility?: PostVisibility;
    allowComments?: boolean;
    allowDownload?: boolean;
  }) => {
    if (!verifiedUser) {
      handleSignIn();
      throw new Error('Paylaşım etmək üçün əvvəlcə hesabınıza daxil olun.');
    }
    if (
      userModeration?.accountBlockedUntilMs &&
      userModeration.accountBlockedUntilMs > Date.now()
    ) {
      throw new Error(
        `Səhifəniz 5 günlük bloklanıb. Qalan müddət: ${formatRemainingBlockTimeAz(
          userModeration.accountBlockedUntilMs
        )}.`
      );
    }
    const activeProfile =
      currentProfile || (await ensureUserProfile(verifiedUser));
    if (!currentProfile) {
      setCurrentProfile(activeProfile);
    }
    const createdPostId = await createPost(activeProfile, payload);
    if (payload.mediaType === 'video') {
      scheduleDelayedVideoSafetyCheck({
        targetType: 'post',
        targetId: createdPostId,
        mediaUrl: payload.mediaUrl,
        uid: verifiedUser.uid,
      });
    }
    const refreshedSelf = await ensureUserProfile(verifiedUser);
    setCurrentProfile(refreshedSelf);
  };

  const handleUpdatePostPrivacy = async (
    postId: string,
    settings: PostPrivacySettingsUpdate
  ) => {
    if (!verifiedUser) {
      handleSignIn();
      throw new Error('Məxfilik parametrlərini dəyişmək üçün daxil olun.');
    }
    await updatePostPrivacySettings(postId, settings);
    const now = Date.now();
    const applyPatch = (list: Post[]) =>
      list.map((p) =>
        p.id === postId
          ? {
              ...p,
              visibility: settings.visibility,
              allowComments: settings.allowComments,
              allowDownload: settings.allowDownload,
              updatedAtMs: now,
            }
          : p
      );
    setOwnPosts(applyPatch);
    setRelationshipPosts(applyPatch);
    setPosts((prev) =>
      settings.visibility === 'public'
        ? applyPatch(prev)
        : prev.filter((p) => p.id !== postId)
    );
  };

  const handlePublishStory = async (payload: {
    mediaType: MediaType;
    mediaUrl: string;
    caption: string;
  }) => {
    if (!verifiedUser) {
      handleSignIn();
      throw new Error('Hekayə paylaşmaq üçün əvvəlcə hesabınıza daxil olun.');
    }
    if (
      userModeration?.accountBlockedUntilMs &&
      userModeration.accountBlockedUntilMs > Date.now()
    ) {
      throw new Error(
        `Səhifəniz 5 günlük bloklanıb. Qalan müddət: ${formatRemainingBlockTimeAz(
          userModeration.accountBlockedUntilMs
        )}.`
      );
    }
    const activeProfile =
      currentProfile || (await ensureUserProfile(verifiedUser));
    if (!currentProfile) {
      setCurrentProfile(activeProfile);
    }
    const createdStoryId = await createStory(activeProfile, payload);
    if (payload.mediaType === 'video') {
      scheduleDelayedVideoSafetyCheck({
        targetType: 'story',
        targetId: createdStoryId,
        mediaUrl: payload.mediaUrl,
        uid: verifiedUser.uid,
      });
    }
  };

  const handleStartLive = async (setup: LiveSetupPayload) => {
    if (!currentProfile) {
      setup.stream?.getTracks().forEach((t) => t.stop());
      handleSignIn();
      return;
    }
    if (!appConfig.features.liveEnabled && !isHeadAdmin) {
      setup.stream?.getTracks().forEach((t) => t.stop());
      setModerationBanner(
        'Canlı yayım funksiyası texniki yeniləmə səbəbilə müvəqqəti dayandırılıb.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (
      userModeration?.accountBlockedUntilMs &&
      userModeration.accountBlockedUntilMs > Date.now()
    ) {
      setup.stream?.getTracks().forEach((t) => t.stop());
      setModerationBanner(
        `Səhifəniz 5 günlük bloklanıb. Qalan müddət: ${formatRemainingBlockTimeAz(
          userModeration.accountBlockedUntilMs
        )}.`
      );
      return;
    }
    if (
      userModeration?.liveBlockedUntilMs &&
      userModeration.liveBlockedUntilMs > Date.now()
    ) {
      setup.stream?.getTracks().forEach((t) => t.stop());
      setModerationBanner(
        `Canlı yayım açmaq 48 saatlıq bloklanıb. Qalan müddət: ${formatRemainingBlockTimeAz(
          userModeration.liveBlockedUntilMs
        )}.`
      );
      return;
    }
    try {
      await ensureUserVaWallet(currentProfile).catch(() => {});
      const created = await createLiveStream(currentProfile, {
        title: setup.title,
        audience: setup.audience,
        filterName: setup.filterName,
      });
      setCreateOpen({ open: false, mode: 'post', mediaType: 'image' });
      setActiveLiveSession({
        stream: created,
        initialStream: setup.stream,
        initialRetouch: setup.retouch,
        initialFaceEffectId: setup.faceEffectId,
        initialFaceEffectIntensity: setup.faceEffectIntensity,
      });
    } catch (err) {
      setup.stream?.getTracks().forEach((t) => t.stop());
      setAuthError(
        err instanceof Error ? err.message : 'Canlı yayım başladıla bilmədi.'
      );
    }
  };

  const handleShareLiveToFriend = async (
    target: UserProfile,
    live: LiveStream
  ) => {
    if (!currentProfile || target.uid.startsWith('demo_')) return;
    const conv = await createOrGetDirectConversation(
      currentProfile,
      target,
      false,
      true
    );
    await sendDirectMessage(conv, currentProfile, {
      msgType: 'text',
      text: `🔴 @${live.hostUsername} canlı yayım açdı!${
        live.title ? ` "${live.title}"` : ''
      } — Əsas lentdə "CANLI" ikonuna toxunub qoşul.`,
    });
  };

  const handlePublishLiveReplay = async (
    file: File,
    target: 'story' | 'reels',
    live: LiveStream
  ) => {
    if (!currentProfile || !verifiedUser) return;
    if (
      userModeration?.accountBlockedUntilMs &&
      userModeration.accountBlockedUntilMs > Date.now()
    ) {
      throw new Error(
        `Səhifəniz 5 günlük bloklanıb. Qalan müddət: ${formatRemainingBlockTimeAz(
          userModeration.accountBlockedUntilMs
        )}.`
      );
    }
    const { url } = await uploadMediaFile(file);
    if (target === 'story') {
      const createdStoryId = await createStory(currentProfile, {
        mediaType: 'video',
        mediaUrl: url,
        caption: live.title ? `Canlı təkrarı: ${live.title}` : 'Canlı yayım təkrarı',
      });
      scheduleDelayedVideoSafetyCheck({
        targetType: 'story',
        targetId: createdStoryId,
        mediaUrl: url,
        uid: verifiedUser.uid,
      });
    } else {
      const createdPostId = await createPost(currentProfile, {
        mediaType: 'video',
        mediaUrl: url,
        aspectRatio: '9:16',
        filterName: live.filterName || 'Normal',
        caption: live.title ? `🔴 Canlı yayım: ${live.title}` : '🔴 Canlı yayım təkrarı',
        location: '',
      });
      scheduleDelayedVideoSafetyCheck({
        targetType: 'post',
        targetId: createdPostId,
        mediaUrl: url,
        uid: verifiedUser.uid,
      });
      const refreshedSelf = await ensureUserProfile(verifiedUser);
      setCurrentProfile(refreshedSelf);
    }
  };

  const handleDeletePost = async (post: Post) => {
    if (!verifiedUser || post.isDemo) return;
    if (post.authorId !== verifiedUser.uid) {
      throw new Error('Yalnız öz paylaşımlarınızı silə bilərsiniz.');
    }
    await deletePost(post.id, verifiedUser.uid, currentProfile?.postsCount ?? 0);
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    setDetailVideoQueue((prevQueue) =>
      prevQueue ? prevQueue.filter((p) => p.id !== post.id) : null
    );
    setDetailPost((prev) => {
      if (prev?.id !== post.id) return prev;
      if (prev.mediaType === 'video') {
        const remaining = (detailVideoQueue || videoPosts).filter(
          (p) => p.id !== post.id && !hiddenReelIds.has(p.id)
        );
        if (remaining.length > 0) return remaining[0];
      }
      return null;
    });
    try {
      const refreshedSelf = await ensureUserProfile(verifiedUser);
      setCurrentProfile(refreshedSelf);
    } catch {
      // Non-fatal profile refresh after deletion
    }
  };

  const handleSendPostToFriend = async (target: UserProfile, post: Post) => {
    if (!currentProfile || target.uid.startsWith('demo_')) return;
    trackPostSignal(post, 'share');
    const conv = await createOrGetDirectConversation(
      currentProfile,
      target,
      false,
      true
    );
    await sendDirectMessage(conv, currentProfile, {
      msgType: post.mediaType === 'video' ? 'video' : 'image',
      text: post.caption || `${post.authorUsername} videosu`,
      mediaUrl: post.mediaUrl,
      forwardedFrom: post.authorUsername,
    });
  };

  const handleAddPostToStory = async (post: Post) => {
    if (!currentProfile) {
      handleSignIn();
      return;
    }
    if (!guardAccountCreation()) return;
    trackPostSignal(post, 'share');
    const baseCaption = post.caption
      ? `${post.caption.slice(0, 120)} · @${post.authorUsername}`
      : `@${post.authorUsername} · VipAura`;
    await createStory(currentProfile, {
      mediaType: post.mediaType,
      mediaUrl: post.mediaUrl,
      caption: baseCaption.slice(0, 180),
    });
  };

  const handleToggleInterestedReel = (post: Post) => {
    const already = interestedReelIds.has(post.id);
    if (!already) trackPostSignal(post, 'interested');
    setInterestedReelIds((prev) => {
      const next = new Set(prev);
      if (next.has(post.id)) next.delete(post.id);
      else next.add(post.id);
      try {
        localStorage.setItem('forsaj_interested_reels', JSON.stringify(Array.from(next)));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleHideReel = (post: Post) => {
    trackPostSignal(post, 'hide');
    const nextHidden = new Set(hiddenReelIds);
    nextHidden.add(post.id);
    setHiddenReelIds(nextHidden);
    try {
      localStorage.setItem('forsaj_hidden_reels', JSON.stringify(Array.from(nextHidden)));
    } catch {
      // ignore storage errors
    }
    setDetailVideoQueue((prevQueue) =>
      prevQueue ? prevQueue.filter((p) => p.id !== post.id) : null
    );
    setDetailPost((prev) => {
      if (prev?.id !== post.id) return prev;
      const remaining = (detailVideoQueue || videoPosts).filter(
        (p) => p.id !== post.id && !nextHidden.has(p.id)
      );
      return remaining.length > 0 ? remaining[0] : null;
    });
  };

  const handleRestoreHiddenReels = () => {
    setHiddenReelIds(new Set());
    try {
      localStorage.removeItem('forsaj_hidden_reels');
    } catch {
      // ignore storage errors
    }
  };

  const handleCreateFromReel = (template: ReelCreateTemplate) => {
    if (!verifiedUser) {
      handleSignIn();
      return;
    }
    if (!guardAccountCreation()) return;
    setCreateOpen({
      open: true,
      mode: 'reels',
      mediaType: 'video',
      initialAspectRatio: template.aspectRatio,
      initialFilterName: template.filterName,
      initialCaption: template.caption,
      templateNotice: template.notice,
    });
  };

  const handleDeleteStory = async (storyId: string) => {
    if (!verifiedUser) return;
    const path = `stories/${storyId}`;
    const storyRef = doc(db, 'stories', storyId);
    try {
      const snap = await getDoc(storyRef);
      if (!snap.exists()) {
        setStories((prev) => prev.filter((s) => s.id !== storyId));
        return;
      }
      if (snap.data()?.authorId !== verifiedUser.uid) {
        throw new Error('Yalnız öz hekayənizi silə bilərsiniz.');
      }
      await deleteDoc(storyRef);
      setStories((prev) => prev.filter((s) => s.id !== storyId));
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'Yalnız öz hekayənizi silə bilərsiniz.'
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleUpdateProfile = async (
    updates: Parameters<typeof updateUserProfile>[1]
  ) => {
    if (!verifiedUser) return;
    await updateUserProfile(verifiedUser.uid, updates, {
      canUseAdminTerms: Boolean(
        isHeadAdmin || (isDelegatedAdmin && currentProfile?.isVerifiedBadge)
      ),
      currentUsername: currentProfile?.username,
      usernameChangedAtMs: currentProfile?.usernameChangedAtMs,
    });
    const refreshed = await ensureUserProfile(verifiedUser);
    setCurrentProfile(refreshed);
    writeCachedProfile(refreshed);
    setCreators((prev) =>
      prev.some((c) => c.uid === refreshed.uid)
        ? prev.map((c) => (c.uid === refreshed.uid ? refreshed : c))
        : [refreshed, ...prev]
    );
  };

  const handleUpdateProfileBanner = async (banner: ProfileBannerPayload) => {
    if (!verifiedUser) return;
    const saved = await updateUserProfileBanner(verifiedUser.uid, banner);
    setCurrentProfile((prev) =>
      prev
        ? {
            ...prev,
            bannerUrl: saved.bannerUrl,
            bannerType: saved.bannerType,
            bannerPositionY: saved.bannerPositionY,
            bannerStartSec: saved.bannerStartSec,
            bannerDurationSec: saved.bannerDurationSec,
          }
        : prev
    );
    setCreators((prev) =>
      prev.map((c) =>
        c.uid === verifiedUser.uid
          ? {
              ...c,
              bannerUrl: saved.bannerUrl,
              bannerType: saved.bannerType,
              bannerPositionY: saved.bannerPositionY,
              bannerStartSec: saved.bannerStartSec,
              bannerDurationSec: saved.bannerDurationSec,
            }
          : c
      )
    );
  };

  const handleUpdateFollowPrivacy = async (privacy: {
    showFollowers?: boolean;
    showFollowing?: boolean;
    isPrivateAccount?: boolean;
    dmPrivacy?: UserProfile['dmPrivacy'];
    dmNonFollowerLimit?: number;
    dmAllowedUsers?: string[];
  }) => {
    if (!verifiedUser) return;
    await updateUserFollowPrivacy(verifiedUser.uid, privacy);
    setCurrentProfile((prev) =>
      prev
        ? {
            ...prev,
            ...(privacy.showFollowers !== undefined
              ? { showFollowers: privacy.showFollowers }
              : {}),
            ...(privacy.showFollowing !== undefined
              ? { showFollowing: privacy.showFollowing }
              : {}),
            ...(privacy.isPrivateAccount !== undefined
              ? { isPrivateAccount: privacy.isPrivateAccount }
              : {}),
            ...(privacy.dmPrivacy !== undefined
              ? { dmPrivacy: privacy.dmPrivacy }
              : {}),
            ...(privacy.dmNonFollowerLimit !== undefined
              ? { dmNonFollowerLimit: privacy.dmNonFollowerLimit }
              : {}),
            ...(privacy.dmAllowedUsers !== undefined
              ? { dmAllowedUsers: privacy.dmAllowedUsers }
              : {}),
          }
        : prev
    );
  };

  const targetProfile = useMemo(() => {
    if (viewedProfileId) {
      return allCreators.find((c) => c.uid === viewedProfileId) || null;
    }
    return currentProfile;
  }, [viewedProfileId, allCreators, currentProfile]);

  useEffect(() => {
    if (
      !verifiedUid ||
      !targetProfile ||
      targetProfile.uid === verifiedUid ||
      targetProfile.uid.startsWith('demo_') ||
      !targetProfile.isPrivateAccount ||
      followingIds.has(targetProfile.uid)
    ) {
      return;
    }
    let cancelled = false;
    void checkPendingFollowRequest(verifiedUid, targetProfile.uid).then(
      (pending) => {
        if (cancelled) return;
        setRequestedTargetIds((prev) => {
          const next = new Set(prev);
          if (pending) {
            next.add(targetProfile.uid);
          } else {
            next.delete(targetProfile.uid);
          }
          return next;
        });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [verifiedUid, targetProfile?.uid, targetProfile?.isPrivateAccount, followingIds]);

  const targetProfilePosts = useMemo(() => {
    if (!targetProfile) return [];
    return mergedPosts.filter((p) => p.authorId === targetProfile.uid);
  }, [targetProfile, mergedPosts]);

  return (
    <LivePresenceProvider value={livePresenceValue}>
    <div className="min-h-[100dvh] bg-zinc-50 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 overflow-x-clip pb-28 md:pb-14">
      <TopBar
        activeView={activeView}
        onNavigate={handleNavigate}
        onOpenCreate={(mode = 'post', mediaType = 'image') => {
          if (!verifiedUser) {
            handleSignIn();
            return;
          }
          if (!guardAccountCreation()) return;
          setCreateOpen({ open: true, mode, mediaType });
        }}
        onSignIn={handleSignIn}
        isAuthenticated={Boolean(verifiedUser)}
        unreadDmCount={unreadDmCount}
        isAdmin={canOpenAdminPanel}
        pendingVerificationsCount={isAdmin ? pendingVerificationsCount : 0}
        onOpenAdminPanel={canOpenAdminPanel ? openAdminPanel : undefined}
        vaBalance={vaWallet?.balance ?? 0}
        onOpenVaWallet={() => setVaWalletModal({ open: true })}
        onOpenUserSearch={() => setUserSearchOpen(true)}
      />

      {appConfig.announcementEnabled &&
        (appConfig.announcementTitle || appConfig.announcementMessage) &&
        dismissedAnnouncementId !== appConfig.announcementId && (
          <div className="max-w-6xl mx-auto px-4 md:px-6 pt-4">
            <div
              className={`rounded-xl border px-4 py-3 text-xs flex items-start justify-between gap-3 ${
                ANNOUNCEMENT_ACCENT_CLASSES[appConfig.bannerAccent] ||
                ANNOUNCEMENT_ACCENT_CLASSES.sky
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <Megaphone className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <div className="font-bold flex flex-wrap items-center gap-2">
                    <span>{appConfig.announcementTitle || 'Yeniləmə elanı'}</span>
                    <span className="font-mono text-[10px] opacity-75">
                      v{appConfig.appVersion}
                    </span>
                  </div>
                  {appConfig.announcementMessage && (
                    <p className="opacity-90 leading-relaxed break-words [overflow-wrap:anywhere]">
                      {appConfig.announcementMessage}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Bildirişi bağla"
                onClick={() => {
                  const id = appConfig.announcementId || 'dismissed';
                  setDismissedAnnouncementId(id);
                  try {
                    window.localStorage.setItem('vipaura_dismissed_announcement', id);
                  } catch {
                    // ignore
                  }
                }}
                className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

      {appConfig.maintenanceMode && isHeadAdmin && (
        <div className="max-w-6xl mx-auto px-4 md:px-6 pt-3">
          <div className="rounded-xl border border-amber-400/60 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <Wrench className="w-4 h-4 shrink-0" />
              Texniki işlər rejimi aktivdir — hazırda yalnız Baş Admin daxil ola bilir.
            </span>
            <button
              type="button"
              onClick={openAdminPanel}
              className="px-2.5 py-1 rounded-lg bg-amber-500 text-zinc-950 text-[11px] font-bold shrink-0 cursor-pointer"
            >
              İdarə et
            </button>
          </div>
        </div>
      )}

      {emailLinkStatusMsg && (
        <div className="max-w-6xl mx-auto px-4 md:px-6 pt-4">
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
            <span>{emailLinkStatusMsg}</span>
            <button
              type="button"
              onClick={() => setEmailLinkStatusMsg('')}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold shrink-0 cursor-pointer"
            >
              Bağla
            </button>
          </div>
        </div>
      )}

      {authError && (
        <div className="max-w-6xl mx-auto px-4 md:px-6 pt-4">
          <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
            <span>{authError}</span>
            {auth.currentUser && (
              <button
                type="button"
                onClick={() => auth.currentUser && void syncVerifiedSession(auth.currentUser)}
                className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Yenidən yoxla
              </button>
            )}
          </div>
        </div>
      )}

      {(isAccountBlockedNow || isLiveBlockedNow || moderationBanner) && (
        <div className="max-w-6xl mx-auto px-4 md:px-6 pt-4">
          <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/45 px-4 py-3 text-xs font-semibold text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span className="leading-relaxed">
                {isAccountBlockedNow && userModeration
                  ? `Səhifə ${
                      userModeration.accountBlockDurationLabel || '5 günlük'
                    } bloklanıb${
                      userModeration.accountBlockReason
                        ? ` (${userModeration.accountBlockReason})`
                        : ''
                    }. Qalan müddət: ${formatRemainingBlockTimeAz(
                      userModeration.accountBlockedUntilMs
                    )}.`
                  : isLiveBlockedNow && userModeration
                    ? `Canlı yayım 48 saatlıq bloklanıb (${userModeration.warningsInWeek}/3 həftəlik xəbərdarlıq). Qalan müddət: ${formatRemainingBlockTimeAz(
                        userModeration.liveBlockedUntilMs
                      )}.`
                    : moderationBanner}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSpamRulesOpen(true)}
                className="px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-700 bg-white/80 dark:bg-zinc-900/70 hover:bg-white dark:hover:bg-zinc-900 text-rose-700 dark:text-rose-200 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
              >
                Spam qaydaları
              </button>
              {moderationBanner && !isAccountBlockedNow && !isLiveBlockedNow && (
                <button
                  type="button"
                  onClick={() => setModerationBanner('')}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  Bağla
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-4 md:px-6 pt-6">
        {activeView === 'feed' && (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-8 items-start">
            {/* Main Feed Column */}
            <div className="max-w-[600px] w-full mx-auto lg:mx-0 space-y-6">
              <StoriesStrip
                stories={mergedStories}
                liveStreams={visibleLiveStreams}
                currentUser={currentProfile}
                onAddStory={() => {
                  if (!verifiedUser) {
                    void handleSignIn();
                    return;
                  }
                  if (!appConfig.features.storiesEnabled && !isHeadAdmin) {
                    setModerationBanner(
                      'Hekayələr funksiyası müvəqqəti olaraq dayandırılıb.'
                    );
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    return;
                  }
                  if (!guardAccountCreation()) return;
                  setCreateOpen({
                    open: true,
                    mode: 'story',
                    mediaType: 'image',
                  });
                }}
                onOpenLiveStream={(stream) => {
                  if (!verifiedUser) {
                    handleSignIn();
                    return;
                  }
                  setActiveLiveSession({ stream });
                }}
                onDeleteStory={handleDeleteStory}
                onSelectAuthor={handleSelectAuthor}
              />

              {/* Interactive Media Type Filter Controls */}
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  {(
                    [
                      { id: 'all', label: 'Hamısı' },
                      { id: 'image', label: 'Şəkillər' },
                      { id: 'video', label: 'Videolar' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFeedFilter(tab.id)}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                        feedFilter === tab.id
                          ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {feedRefreshing && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-semibold">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Yenilənir...</span>
                  </div>
                )}
              </div>

              {/* Feed Posts */}
              {filteredFeedPosts.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center space-y-3">
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Bu kateqoriyada hələ paylaşım yoxdur.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (!verifiedUser) {
                        void handleSignIn();
                        return;
                      }
                      if (!guardAccountCreation()) return;
                      setCreateOpen({
                        open: true,
                        mode: 'post',
                        mediaType:
                          feedFilter === 'video' ? 'video' : 'image',
                      });
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    İlk paylaşımı et
                  </button>
                </div>
              ) : (
                <div key={`feed-${feedRefreshSeq}`} className="space-y-6">
                  {filteredFeedPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      isLiked={likedIds.has(post.id)}
                      isSaved={savedIds.has(post.id)}
                      isReposted={repostedIds.has(post.id)}
                      isOwner={currentProfile?.uid === post.authorId}
                      isFollowingAuthor={followingIds.has(post.authorId)}
                      canInteract={Boolean(verifiedUser)}
                      creators={allCreators}
                      posts={mergedPosts}
                      currentUserId={currentProfile?.uid}
                      onToggleLike={handleToggleLike}
                      onViewLikers={(p) => {
                        if (currentProfile?.uid === p.authorId) {
                          setLikersTargetPost(p);
                        }
                      }}
                      onVideoBecameActive={(activePost) => {
                        const idx = feedVideoPosts.findIndex(
                          (v) => v.id === activePost.id
                        );
                        if (idx >= 0) {
                          prefetchVideoQueue(
                            feedVideoPosts.map((v) => v.mediaUrl),
                            idx
                          );
                        }
                      }}
                      onToggleBookmark={handleToggleBookmark}
                      onToggleRepost={handleToggleRepost}
                      onToggleFollow={handleToggleFollow}
                      onOpenDetail={(p) =>
                        openPostDetail(
                          p,
                          p.mediaType === 'video' ? feedVideoPosts : undefined
                        )
                      }
                      onQuickComment={async (p, txt) => {
                        if (!appConfig.features.commentsEnabled && !isHeadAdmin) {
                          setModerationBanner('Şərh yazmaq funksiyası müvəqqəti dayandırılıb.');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                          return;
                        }
                        if (currentProfile) await addComment(p.id, currentProfile, txt);
                      }}
                      onUpdatePost={updatePostCaption}
                      onUpdatePostPrivacy={handleUpdatePostPrivacy}
                      onSendToFriend={handleSendPostToFriend}
                      onAddToStory={handleAddPostToStory}
                      onDeletePost={handleDeletePost}
                      onSelectAuthor={handleSelectAuthor}
                      onSelectHashtag={handleOpenHashtag}
                      onSelectUsername={handleSelectUsername}
                      onRequireAuth={handleSignIn}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Desktop Right Sidebar */}
            <aside className="hidden lg:block sticky top-24 space-y-6">
              {/* Account / Auth Box */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
                {currentProfile ? (
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleSelectAuthor(currentProfile.uid)}
                      className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                    >
                      <UserAvatar
                        src={currentProfile.avatarUrl}
                        name={currentProfile.displayName}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                          {currentProfile.username}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {currentProfile.displayName}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDark((d) => !d)}
                      aria-label="Tema dəyişdir"
                      className="min-w-[36px] min-h-[36px] rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      {isDark ? (
                        <Sun className="w-4 h-4" />
                      ) : (
                        <Moon className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
                        VipAura-ya qoşul
                      </h2>
                      <button
                        type="button"
                        onClick={() => setIsDark((d) => !d)}
                        aria-label="Tema dəyişdir"
                        className="min-w-[36px] min-h-[36px] rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 cursor-pointer"
                      >
                        {isDark ? (
                          <Sun className="w-4 h-4" />
                        ) : (
                          <Moon className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      Şəkil və videolar paylaşmaq, hekayə əlavə etmək və dostlarını izləmək üçün daxil ol.
                    </p>
                    <button
                      type="button"
                      onClick={handleSignIn}
                      className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Daxil ol və ya qeydiyyat
                    </button>
                  </div>
                )}
              </div>

              {/* Creator Suggestions */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
                <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  Yaradıcılar
                </h3>
                <div className="space-y-3.5">
                  {allCreators
                    .filter((c) => c.uid !== currentProfile?.uid)
                    .slice(0, 5)
                    .map((creator) => {
                      const isDemo = creator.uid.startsWith('demo_');
                      const isFollowing = followingIds.has(creator.uid);
                      return (
                        <div
                          key={creator.uid}
                          className="flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectAuthor(creator.uid)}
                            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                          >
                            <UserAvatar
                              src={creator.avatarUrl}
                              name={creator.displayName}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                                {creator.username}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {creator.displayName}
                              </div>
                            </div>
                          </button>

                          {!isDemo && verifiedUser && (
                            <button
                              type="button"
                              onClick={() => void handleToggleFollow(creator.uid)}
                              className={`text-xs font-semibold whitespace-nowrap cursor-pointer ${
                                isFollowing
                                  ? 'text-zinc-500 dark:text-zinc-400'
                                  : 'text-rose-600 hover:text-rose-700'
                              }`}
                            >
                              {isFollowing ? 'İzlənilir' : 'İzlə'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>

              <footer className="px-2 text-[11px] text-zinc-400 dark:text-zinc-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>© 2026 VipAura · Bakı, Azərbaycan</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setSpamRulesOpen(true)}
                  className="hover:text-rose-600 dark:hover:text-rose-400 underline-offset-2 hover:underline cursor-pointer"
                >
                  Spam qaydaları
                </button>
              </footer>
            </aside>
          </div>
        )}

        {activeView === 'explore' && (
          <ExploreView
            posts={mergedPosts}
            creators={allCreators}
            liveStreams={visibleLiveStreams}
            currentUserId={currentProfile?.uid}
            likedPostIds={likedIds}
            savedPostIds={savedIds}
            followingIds={followingIds}
            interestedPostIds={interestedReelIds}
            hiddenPostIds={hiddenReelIds}
            canInteract={Boolean(verifiedUser)}
            signalRevision={exploreSignalRev}
            externalSearch={exploreExternalSearch}
            onOpenDetail={openPostDetail}
            onSelectAuthor={handleSelectAuthor}
            onToggleFollow={handleToggleFollow}
            onToggleInterested={handleToggleInterestedReel}
            onHidePost={handleHideReel}
            onRestoreHiddenReels={handleRestoreHiddenReels}
            onOpenLiveStream={(stream) => {
              if (!verifiedUser) {
                handleSignIn();
                return;
              }
              setActiveLiveSession({ stream });
            }}
            onRequireAuth={handleSignIn}
          />
        )}

        {activeView === 'reels' && (
          !appConfig.features.reelsEnabled && !isHeadAdmin ? (
            <div className="max-w-md mx-auto my-12 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center space-y-3">
              <Wrench className="w-8 h-8 text-amber-500 mx-auto" />
              <h2 className="text-base font-bold">Reels bölməsi müvəqqəti bağlıdır</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Hazırda bu bölmədə yeniləmə aparılır. Zəhmət olmasa biraz sonra yenidən yoxlayın.
              </p>
              <button
                type="button"
                onClick={() => handleNavigate('feed')}
                className="px-4 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold cursor-pointer"
              >
                Ana səhifəyə qayıt
              </button>
            </div>
          ) : (
            <ReelsView
              videoPosts={videoPosts}
              likedPostIds={likedIds}
              savedPostIds={savedIds}
              repostedPostIds={repostedIds}
              followingIds={followingIds}
              interestedReelIds={interestedReelIds}
              hiddenReelIds={hiddenReelIds}
              currentUserId={currentProfile?.uid}
              creators={allCreators}
              canInteract={Boolean(verifiedUser)}
              onBack={() => handleNavigate('feed')}
              onToggleLike={handleToggleLike}
              onViewLikers={(p) => {
                if (currentProfile?.uid === p.authorId) {
                  setLikersTargetPost(p);
                }
              }}
              onToggleBookmark={handleToggleBookmark}
              onToggleRepost={handleToggleRepost}
              onToggleFollow={handleToggleFollow}
              onToggleInterested={handleToggleInterestedReel}
              onHidePost={handleHideReel}
              onRestoreHiddenReels={handleRestoreHiddenReels}
              onAddComment={async (p, txt, replyTo) => {
                if (!appConfig.features.commentsEnabled && !isHeadAdmin) {
                  setModerationBanner('Şərh yazmaq funksiyası müvəqqəti dayandırılıb.');
                  return;
                }
                if (currentProfile) await addComment(p.id, currentProfile, txt, replyTo);
              }}
              onDeletePost={handleDeletePost}
              onUpdatePostPrivacy={handleUpdatePostPrivacy}
              onSelectAuthor={handleSelectAuthor}
              onSelectHashtag={handleOpenHashtag}
              onSelectUsername={handleSelectUsername}
              onSendToFriend={handleSendPostToFriend}
              onAddToStory={handleAddPostToStory}
              onOpenCreateVideo={() => {
                if (!verifiedUser) {
                  handleSignIn();
                  return;
                }
                if (!guardAccountCreation()) return;
                setCreateOpen({ open: true, mode: 'reels', mediaType: 'video' });
              }}
              onOpenUserSearch={() => setUserSearchOpen(true)}
              onCreateFromReel={handleCreateFromReel}
              onRequireAuth={handleSignIn}
            />
          )
        )}

        {activeView === 'messages' && (
          !appConfig.features.dmsEnabled && !isHeadAdmin ? (
            <div className="max-w-md mx-auto my-12 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center space-y-3">
              <Wrench className="w-8 h-8 text-amber-500 mx-auto" />
              <h2 className="text-base font-bold">Mesajlar bölməsi müvəqqəti bağlıdır</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Hazırda mesajlaşma sistemində yeniləmə aparılır. Zəhmət olmasa biraz sonra yenidən yoxlayın.
              </p>
              <button
                type="button"
                onClick={() => handleNavigate('feed')}
                className="px-4 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold cursor-pointer"
              >
                Ana səhifəyə qayıt
              </button>
            </div>
          ) : (
            <MessagesView
              currentUser={currentProfile}
              creators={allCreators}
              conversations={conversations}
              calls={calls}
              blockedIds={blockedIds}
              followingIds={followingIds}
              followerIds={followerIds}
              onlineIds={onlineIds}
              lastSeenMap={lastSeenMap}
              typingByConv={typingByConv}
              initialConversationId={pendingConvId}
              onSelectConversationClear={() => setPendingConvId(null)}
              onSendTyping={sendTyping}
              onStartCall={setActiveCall}
              onSendSignal={sendSignal}
              onSelectAuthor={handleSelectAuthor}
              onRequireAuth={handleSignIn}
            />
          )
        )}

        {activeView === 'saved' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50">
              Saxlananlar
            </h1>
            {savedPosts.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-12 text-center space-y-3">
                <Bookmark className="w-8 h-8 text-zinc-400 mx-auto" />
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {verifiedUser
                    ? 'Hələ heç bir paylaşımı yadda saxlamamısınız.'
                    : 'Saxladığınız paylaşımları görmək üçün daxil olun.'}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    verifiedUser ? handleNavigate('explore') : handleSignIn()
                  }
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {verifiedUser ? 'Paylaşımları kəşf et' : 'Daxil ol və ya qeydiyyat'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 md:gap-4">
                {savedPosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    isLiked={likedIds.has(post.id)}
                    isSaved={savedIds.has(post.id)}
                    isReposted={repostedIds.has(post.id)}
                    isOwner={currentProfile?.uid === post.authorId}
                    isFollowingAuthor={followingIds.has(post.authorId)}
                    canInteract={Boolean(verifiedUser)}
                    creators={allCreators}
                    posts={mergedPosts}
                    currentUserId={currentProfile?.uid}
                    onToggleLike={handleToggleLike}
                    onViewLikers={(p) => {
                      if (currentProfile?.uid === p.authorId) {
                        setLikersTargetPost(p);
                      }
                    }}
                    onToggleBookmark={handleToggleBookmark}
                    onToggleRepost={handleToggleRepost}
                    onToggleFollow={handleToggleFollow}
                    onOpenDetail={(p) =>
                      openPostDetail(
                        p,
                        p.mediaType === 'video'
                          ? savedPosts.filter((item) => item.mediaType === 'video')
                          : undefined
                      )
                    }
                    onQuickComment={async (p, txt) => {
                      if (!appConfig.features.commentsEnabled && !isHeadAdmin) {
                        setModerationBanner('Şərh yazmaq funksiyası müvəqqəti dayandırılıb.');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                        return;
                      }
                      if (currentProfile) await addComment(p.id, currentProfile, txt);
                    }}
                    onUpdatePost={updatePostCaption}
                    onUpdatePostPrivacy={handleUpdatePostPrivacy}
                    onSendToFriend={handleSendPostToFriend}
                    onAddToStory={handleAddPostToStory}
                    onDeletePost={handleDeletePost}
                    onSelectAuthor={handleSelectAuthor}
                    onSelectHashtag={handleOpenHashtag}
                    onSelectUsername={handleSelectUsername}
                    onRequireAuth={handleSignIn}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeView === 'profile' && (
          <ProfileView
            profile={targetProfile}
            viewedProfileId={viewedProfileId}
            isOwnProfile={
              Boolean(currentProfile) &&
              targetProfile?.uid === currentProfile?.uid
            }
            isAuthenticated={Boolean(verifiedUser)}
            isFollowing={
              targetProfile ? followingIds.has(targetProfile.uid) : false
            }
            isFollowRequested={
              targetProfile ? requestedTargetIds.has(targetProfile.uid) : false
            }
            requestedTargetIds={requestedTargetIds}
            incomingFollowRequests={incomingFollowRequests}
            currentUserId={currentProfile?.uid}
            userEmail={verifiedUser?.email || ''}
            followingIds={followingIds}
            creators={allCreators}
            stories={mergedStories}
            posts={targetProfilePosts}
            allPosts={mergedPosts}
            savedPosts={savedPosts}
            repostedPosts={repostedPosts}
            likedPosts={likedPosts}
            isDark={isDark}
            isAdmin={canOpenAdminPanel}
            pendingVerificationsCount={isAdmin ? pendingVerificationsCount : 0}
            moderationState={userModeration}
            vaWallet={vaWallet}
            onOpenVaWallet={() => setVaWalletModal({ open: true, initialTab: 'buy' })}
            onOpenVaCashout={() =>
              setVaWalletModal({
                open: true,
                initialTab: 'cashout',
              })
            }
            onOpenAdminPanel={canOpenAdminPanel ? openAdminPanel : undefined}
            onToggleTheme={() => setIsDark((d) => !d)}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onToggleFollow={handleToggleFollow}
            onAcceptFollowRequest={handleAcceptFollowRequest}
            onDeclineFollowRequest={handleDeclineFollowRequest}
            onUpdateProfile={handleUpdateProfile}
            onUpdateProfileBanner={handleUpdateProfileBanner}
            onUpdateFollowPrivacy={handleUpdateFollowPrivacy}
            onOpenDetail={openPostDetail}
            onOpenCreate={() => {
              if (!verifiedUser) {
                handleSignIn();
                return;
              }
              if (!guardAccountCreation()) return;
              setCreateOpen({ open: true, mode: 'post', mediaType: 'image' });
            }}
            onOpenCreateVideo={() => {
              if (!verifiedUser) {
                handleSignIn();
                return;
              }
              if (!guardAccountCreation()) return;
              setCreateOpen({ open: true, mode: 'reels', mediaType: 'video' });
            }}
            onOpenCreateStory={() => {
              if (!verifiedUser) {
                handleSignIn();
                return;
              }
              if (!guardAccountCreation()) return;
              setCreateOpen({
                open: true,
                mode: 'story',
                mediaType: 'image',
              });
            }}
            onSelectAuthor={handleSelectAuthor}
            onSelectHashtag={handleOpenHashtag}
            onSelectUsername={handleSelectUsername}
            onMessageUser={(target) => void handleMessageUser(target)}
          />
        )}
      </main>

      {createOpen.open && (
        <CreatePostModal
          initialMode={createOpen.mode}
          initialMediaType={createOpen.mediaType}
          initialAspectRatio={createOpen.initialAspectRatio}
          initialFilterName={createOpen.initialFilterName}
          initialCaption={createOpen.initialCaption}
          templateNotice={createOpen.templateNotice}
          creators={allCreators}
          posts={mergedPosts}
          currentUserId={currentProfile?.uid}
          moderationState={userModeration}
          onClose={() => setCreateOpen({ open: false, mode: 'post', mediaType: 'image' })}
          onStartLive={(setup) => void handleStartLive(setup)}
          onPublishPost={handlePublishPost}
          onPublishStory={handlePublishStory}
        />
      )}

      {userSearchOpen && (
        <TikTokUserSearchModal
          creators={allCreators}
          posts={mergedPosts}
          liveStreams={visibleLiveStreams}
          currentUserId={currentProfile?.uid}
          followingIds={followingIds}
          canInteract={Boolean(verifiedUser)}
          onSelectAuthor={handleSelectAuthor}
          onToggleFollow={handleToggleFollow}
          onMessageUser={(target) => void handleMessageUser(target)}
          onOpenDetail={openPostDetail}
          onOpenLiveStream={(stream) => {
            if (!verifiedUser) {
              handleSignIn();
              return;
            }
            setActiveLiveSession({ stream });
          }}
          onRequireAuth={handleSignIn}
          onClose={() => setUserSearchOpen(false)}
        />
      )}

      {activeLiveSession && (
        <LiveRoomModal
          stream={activeLiveSession.stream}
          currentUser={currentProfile}
          initialStream={activeLiveSession.initialStream}
          initialRetouch={activeLiveSession.initialRetouch}
          initialFaceEffectId={activeLiveSession.initialFaceEffectId}
          initialFaceEffectIntensity={activeLiveSession.initialFaceEffectIntensity}
          followingIds={followingIds}
          creators={allCreators}
          wsOpenSeq={wsOpenSeq}
          sendSignal={sendSignal}
          setLiveListener={setLiveListener}
          onToggleFollow={handleToggleFollow}
          onShareLiveToFriend={handleShareLiveToFriend}
          onPublishReplay={handlePublishLiveReplay}
          onModerationViolation={handleModerationViolation}
          onSelectAuthor={handleSelectAuthor}
          onRequireAuth={handleSignIn}
          vaWallet={vaWallet}
          liveGifts={
            appConfig.features.giftsEnabled || isHeadAdmin ? mergedLiveGiftPresets : []
          }
          activeLiveStreams={visibleLiveStreams}
          onOpenVaWallet={(notice, minSuggestedCoins, initialTab) =>
            setVaWalletModal({
              open: true,
              notice,
              minCoins: minSuggestedCoins,
              initialTab: initialTab || 'buy',
            })
          }
          onLiveEnded={markLiveStreamEnded}
          onClose={() => setActiveLiveSession(null)}
        />
      )}

      {activeDetailPost && (
        <PostDetailModal
          post={activeDetailPost}
          videoList={activeDetailVideoList}
          likedPostIds={likedIds}
          savedPostIds={savedIds}
          repostedPostIds={repostedIds}
          followingIds={followingIds}
          interestedReelIds={interestedReelIds}
          isLiked={likedIds.has(activeDetailPost.id)}
          isSaved={savedIds.has(activeDetailPost.id)}
          isReposted={repostedIds.has(activeDetailPost.id)}
          isOwner={currentProfile?.uid === activeDetailPost.authorId}
          isFollowingAuthor={followingIds.has(activeDetailPost.authorId)}
          isInterested={interestedReelIds.has(activeDetailPost.id)}
          currentUserId={currentProfile?.uid}
          canInteract={Boolean(verifiedUser)}
          creators={allCreators}
          friendAvatars={allCreators
            .filter((c) => c.uid !== currentProfile?.uid)
            .slice(0, 3)}
          onClose={closePostDetail}
          onToggleLike={handleToggleLike}
          onViewLikers={(p) => {
            if (currentProfile?.uid === p.authorId) {
              setLikersTargetPost(p);
            }
          }}
          onToggleBookmark={handleToggleBookmark}
          onToggleRepost={handleToggleRepost}
          onToggleFollow={handleToggleFollow}
          onToggleInterested={handleToggleInterestedReel}
          onHidePost={handleHideReel}
          onAddComment={async (p, txt, replyTo) => {
            if (!appConfig.features.commentsEnabled && !isHeadAdmin) {
              setModerationBanner('Şərh yazmaq funksiyası müvəqqəti dayandırılıb.');
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            if (currentProfile) await addComment(p.id, currentProfile, txt, replyTo);
          }}
          onDeletePost={handleDeletePost}
          onUpdatePostPrivacy={handleUpdatePostPrivacy}
          onSelectAuthor={handleSelectAuthor}
          onSelectHashtag={handleOpenHashtag}
          onSelectUsername={handleSelectUsername}
          onSendToFriend={handleSendPostToFriend}
          onAddToStory={handleAddPostToStory}
          onOpenReelsScope={() => handleNavigate('reels')}
          onCreateFromReel={handleCreateFromReel}
          onRequireAuth={handleSignIn}
        />
      )}
      {activeLikersPost && (
        <PostLikersModal
          post={activeLikersPost}
          currentUserId={currentProfile?.uid}
          knownProfiles={allCreators}
          followingIds={followingIds}
          onToggleFollow={handleToggleFollow}
          onSelectAuthor={(uid) => {
            setLikersTargetPost(null);
            closePostDetail();
            handleSelectAuthor(uid);
          }}
          onClose={() => setLikersTargetPost(null)}
        />
      )}
      {emailLinkPrompt && (
        <div
          className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!emailLinkBusy) {
              clearSavedEmailLinkState();
              setEmailLinkPrompt(null);
            }
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!emailLinkConfirmInput.trim() || emailLinkBusy) return;
              setEmailLinkBusy(true);
              setAuthError('');
              try {
                const { intent: doneIntent, credential } =
                  await completeIncomingEmailLink(
                    emailLinkConfirmInput.trim(),
                    emailLinkPrompt.href,
                    emailLinkPrompt.intent
                  );
                setEmailLinkStatusMsg(
                  doneIntent === 'link'
                    ? 'E-poçt ünvanınız hesaba uğurla bağlandı.'
                    : doneIntent === 'reauth'
                      ? 'Kimliyiniz e-poçt linki ilə yenidən təsdiqləndi.'
                      : 'E-poçt linki ilə uğurla daxil oldunuz.'
                );
                setEmailLinkPrompt(null);
                setEmailLinkConfirmInput('');
                if (credential.user) {
                  await syncVerifiedSession(credential.user);
                }
              } catch (err) {
                setAuthError(
                  err instanceof Error
                    ? err.message
                    : 'E-poçt linki təsdiqlənmədi və ya müddəti bitib.'
                );
              } finally {
                setEmailLinkBusy(false);
              }
            }}
            className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                E-poçt linkini təsdiqlə
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Təhlükəsizlik üçün giriş linkini göndərdiyiniz e-poçt ünvanını daxil edin.
              </p>
            </div>
            <input
              type="email"
              required
              value={emailLinkConfirmInput}
              onChange={(e) => setEmailLinkConfirmInput(e.target.value)}
              placeholder="E-poçt ünvanı"
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={emailLinkBusy}
                onClick={() => {
                  clearSavedEmailLinkState();
                  setEmailLinkPrompt(null);
                }}
                className="flex-1 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer"
              >
                Ləğv et
              </button>
              <button
                type="submit"
                disabled={emailLinkBusy}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {emailLinkBusy ? 'Yoxlanılır...' : 'Təsdiqlə'}
              </button>
            </div>
          </form>
        </div>
      )}

      {authModalOpen && (
        <AuthModal
          registrationEnabled={appConfig.features.registrationEnabled}
          onClose={() => setAuthModalOpen(false)}
          onSetRegistrationDetails={(details) => {
            pendingRegistrationRef.current = details;
          }}
          onAuthenticated={async () => {
            if (auth.currentUser && (auth.currentUser.emailVerified || auth.currentUser.phoneNumber)) {
              return syncVerifiedSession(auth.currentUser);
            }
            return false;
          }}
        />
      )}
      {activeCall && (
        <CallModal
          session={activeCall}
          sendSignal={sendSignal}
          setRtcListener={setRtcListener}
          onClose={() => setActiveCall(null)}
        />
      )}
      {spamRulesOpen && (
        <SpamRulesModal
          moderationState={userModeration}
          onClose={() => setSpamRulesOpen(false)}
        />
      )}
      {canOpenAdminPanel && adminPanelOpen && verifiedUser && (
        <VipAuraAdminModal
          requests={verificationRequests}
          businessRequests={businessVerificationRequests}
          currentUserUid={verifiedUser.uid}
          adminEmail={verifiedUser.email || ''}
          currentAdminName={currentAdminName}
          currentAdminUsername={currentProfile?.username || ''}
          vaAdminLabel={
            isHeadAdmin
              ? currentAdminName
              : myVaBalanceAdmin?.adminLabel || currentAdminName
          }
          isHeadAdmin={isHeadAdmin}
          isVerificationAdmin={isAdmin}
          isVaBalanceAdmin={isVaBalanceAdmin}
          myVaBalanceAdmin={myVaBalanceAdmin}
          admins={adminAssignments}
          vaBalanceAdmins={vaBalanceAdmins}
          vaTopupSellers={vaTopupSellers}
          vaPackages={vaPackages}
          vaPricingSettings={vaPricingSettings}
          vaFinanceLogs={vaFinanceLogs}
          liveGifts={liveGifts}
          accountAppeals={accountAppeals}
          appConfig={appConfig}
          creators={allCreators}
          onRefreshUsers={async () => {
            const list = await fetchPublicCreators(100);
            setCreators(list);
          }}
          onReviewCompleted={() => {
            void fetchPublicCreators(isHeadAdmin ? 100 : 30)
              .then(setCreators)
              .catch(() => {});
            if (verifiedUser) {
              void ensureUserProfile(verifiedUser)
                .then(setCurrentProfile)
                .catch(() => {});
            }
          }}
          onClose={() => setAdminPanelOpen(false)}
        />
      )}
      {verifiedUser &&
        !isHeadAdmin &&
        userModeration &&
        (isAccountBlockedNow || isAccountDeletedNow) && (
          <BlockedAccountAppealModal
            uid={verifiedUser.uid}
            profile={currentProfile}
            fallbackEmail={verifiedUser.email || ''}
            moderationState={userModeration}
            onSignOut={signOutCurrentUser}
          />
        )}
      {vaWalletModal.open && currentProfile && (
        <VaWalletModal
          profile={currentProfile}
          wallet={vaWallet}
          sellers={vaTopupSellers}
          packages={vaPackages}
          customRateVaPerAzn={vaPricingSettings?.customRateVaPerAzn}
          notice={vaWalletModal.notice}
          minSuggestedCoins={vaWalletModal.minCoins}
          initialTab={vaWalletModal.initialTab}
          onClose={() => setVaWalletModal({ open: false })}
        />
      )}
      {permissionPromptOpen && !authModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vipaura-perm-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Mic className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="vipaura-perm-title"
                  className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50"
                >
                  Kamera və Mikrofon icazəsi
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Yalnız 1 dəfə soruşulur
                </p>
              </div>
            </div>

            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              Video çəkiliş, canlı yayım, səsli mesaj və zənglər üçün kamera və mikrofon icazəsini bir dəfə təsdiqləyin.
            </p>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={requestingPermissions}
                onClick={() => {
                  markMediaPermissionsPromptedOnce();
                  setPermissionPromptOpen(false);
                }}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                İndi yox
              </button>
              <button
                type="button"
                disabled={requestingPermissions}
                onClick={async () => {
                  setRequestingPermissions(true);
                  try {
                    await requestAllMediaPermissionsOnce();
                  } finally {
                    setRequestingPermissions(false);
                    setPermissionPromptOpen(false);
                  }
                }}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {requestingPermissions ? 'Yoxlanır...' : 'İcazə ver'}
              </button>
            </div>
          </div>
        </div>
      )}

      {appConfig.maintenanceMode && !isHeadAdmin && !authModalOpen && (
        <div className="fixed inset-0 z-[100] bg-zinc-950/95 backdrop-blur-md flex items-center justify-center p-6 text-white">
          <div className="max-w-md w-full rounded-3xl border border-zinc-800 bg-zinc-900 p-7 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mx-auto">
              <Wrench className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-black tracking-tight">
                {appConfig.maintenanceTitle || 'Texniki işlər aparılır'}
              </h2>
              <p className="text-sm text-zinc-300 leading-relaxed break-words [overflow-wrap:anywhere]">
                {appConfig.maintenanceMessage ||
                  'Tətbiqdə planlı yeniləmə işləri aparılır. Zəhmət olmasa bir neçə dəqiqə sonra yenidən yoxlayın.'}
              </p>
            </div>
            <div className="text-[11px] font-mono text-zinc-500">
              Versiya v{appConfig.appVersion}
            </div>
            {!verifiedUser && (
              <button
                type="button"
                onClick={handleSignIn}
                className="text-xs font-semibold text-zinc-400 hover:text-white underline cursor-pointer"
              >
                Baş Admin girişi
              </button>
            )}
          </div>
        </div>
      )}

      {liveAvatarPrompt && (
        <div
          className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setLiveAvatarPrompt(null)}
        >
          <div
            className="w-full sm:max-w-xs rounded-t-3xl sm:rounded-3xl bg-zinc-950 border border-zinc-800 text-white p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center gap-2.5">
              <UserAvatar
                src={liveAvatarPrompt.stream.hostAvatarUrl}
                name={
                  liveAvatarPrompt.stream.hostDisplayName ||
                  liveAvatarPrompt.stream.hostUsername
                }
                size="xl"
                isLive
              />
              <div className="space-y-0.5 mt-1 min-w-0 max-w-full">
                <div className="text-base font-black truncate">
                  @{liveAvatarPrompt.stream.hostUsername}
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  <span>İndi canlı yayımdadır</span>
                  <span className="text-zinc-500">·</span>
                  <span className="inline-flex items-center gap-1 text-zinc-300 tabular-nums">
                    <Eye className="w-3 h-3" />
                    {Math.max(0, liveAvatarPrompt.stream.viewersCount || 0)}
                  </span>
                </div>
                {liveAvatarPrompt.stream.title && (
                  <p className="text-xs text-zinc-400 truncate max-w-[260px]">
                    {liveAvatarPrompt.stream.title}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  const target = liveAvatarPrompt.stream;
                  setLiveAvatarPrompt(null);
                  if (!verifiedUser) {
                    handleSignIn();
                    return;
                  }
                  setActiveLiveSession({ stream: target });
                }}
                className="w-full min-h-[44px] rounded-2xl bg-gradient-to-r from-rose-600 via-pink-600 to-amber-500 hover:brightness-110 text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <Radio className="w-4 h-4" />
                <span>Canlını aç</span>
              </button>

              {liveAvatarPrompt.onViewProfile && (
                <button
                  type="button"
                  onClick={() => {
                    const cb = liveAvatarPrompt.onViewProfile;
                    setLiveAvatarPrompt(null);
                    cb?.();
                  }}
                  className="w-full min-h-[42px] rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserIcon className="w-4 h-4" />
                  <span>Profilə bax</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLiveAvatarPrompt(null)}
                className="w-full min-h-[38px] rounded-2xl text-zinc-400 hover:text-white text-xs font-semibold cursor-pointer"
              >
                Ləğv et
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </LivePresenceProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ForsajApp />
    </ErrorBoundary>
  );
}
