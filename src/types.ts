export type MediaType = 'image' | 'video';

export type AspectRatioOption = '1:1' | '4:5' | '4:3' | '16:9' | '9:16';

export type FilterPreset =
  | 'Normal'
  | 'Clarendon'
  | 'Gingham'
  | 'Lark'
  | 'Moon'
  | 'Valencia';

export type NavView =
  | 'feed'
  | 'explore'
  | 'reels'
  | 'messages'
  | 'saved'
  | 'profile';

export type DmPrivacyOption =
  | 'everyone'
  | 'followers'
  | 'friends'
  | 'allowed'
  | 'none';

export type ProfileBannerType = 'none' | 'image' | 'gif' | 'video';

export interface UserProfile {
  uid: string;
  username: string;
  usernameChangedAtMs?: number;
  displayName: string;
  avatarUrl: string;
  bannerUrl?: string;
  bannerType?: ProfileBannerType;
  bannerPositionY?: number;
  bannerStartSec?: number;
  bannerDurationSec?: number;
  bio: string;
  website: string;
  pronouns?: string;
  extraLinks?: string[];
  musicBanner?: string;
  aiLabeled?: boolean;
  accountCategory?: string;
  isVerifiedBadge?: boolean;
  verifiedByName?: string;
  isBusinessVerified?: boolean;
  businessName?: string;
  businessVerifiedByName?: string;
  businessPhone?: string;
  businessLink?: string;
  businessLang?: '' | 'az' | 'en' | 'ru' | 'tr' | 'ar' | 'zh';
  postOrder?: string[];
  showFollowers?: boolean;
  showFollowing?: boolean;
  isPrivateAccount?: boolean;
  dmPrivacy?: DmPrivacyOption;
  dmNonFollowerLimit?: number;
  dmAllowedUsers?: string[];
  visibility: 'public';
  postsCount: number;
  followersCount: number;
  followingCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserPrivateInfo {
  email: string;
  phone: string;
  birthDate: string;
  gender: string;
}

export type PostVisibility =
  | 'public'
  | 'followers'
  | 'following'
  | 'friends'
  | 'private';

export interface Post {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  mediaType: MediaType;
  mediaUrl: string;
  aspectRatio: AspectRatioOption;
  filterName: FilterPreset;
  caption: string;
  location: string;
  visibility: PostVisibility;
  allowComments?: boolean;
  allowDownload?: boolean;
  likesCount: number;
  commentsCount: number;
  lastCommentId?: string;
  createdAtMs: number;
  updatedAtMs: number;
  isDemo?: boolean;
}

export interface CommentReplyTarget {
  parentCommentId: string;
  replyToUsername: string;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  authorAvatarUrl: string;
  text: string;
  likesCount: number;
  parentCommentId?: string;
  replyToUsername?: string;
  createdAtMs: number;
}

export interface Story {
  id: string;
  authorId: string;
  authorUsername: string;
  authorAvatarUrl: string;
  mediaType: MediaType;
  mediaUrl: string;
  caption: string;
  visibility: 'public';
  createdAtMs: number;
  expiresAtMs: number;
  isDemo?: boolean;
}

export type ChatThemeId =
  | 'classic'
  | 'neon'
  | 'sunset'
  | 'caspian'
  | 'emerald'
  | 'volcanic';

export type MessageFolder =
  | 'all'
  | 'unread'
  | 'requests'
  | 'starred'
  | 'archived';

export type DirectMessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'sticker';

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  avatarUrl: string;
  createdBy: string;
  participantIds: string[];
  adminIds: string[];
  isSecret: boolean;
  themeId: ChatThemeId;
  disappearSeconds: number;
  pinnedMessageId: string;
  pinnedPreview: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageType: DirectMessageType | 'call';
  archivedBy: string[];
  starredBy: string[];
  acceptedBy: string[];
  unreadFor: string[];
  requestMessageCount?: number;
  lastMessageAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DirectMessage {
  id: string;
  convId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  msgType: DirectMessageType;
  text: string;
  encrypted: boolean;
  mediaUrl: string;
  stickerId: string;
  transcript: string;
  replyToId: string;
  replyToSnippet: string;
  forwardedFrom: string;
  viewOnce: boolean;
  viewedBy: string[];
  readBy: string[];
  reactions: string[]; // "uid:emoji"
  scheduledForMs: number;
  expiresAtMs: number;
  edited: boolean;
  deletedForAll: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type CallType = 'audio' | 'video' | 'group';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'missed' | 'declined';

export interface CallRecord {
  id: string;
  convId: string;
  callerId: string;
  callerName: string;
  callerAvatar: string;
  participantIds: string[];
  callType: CallType;
  status: CallStatus;
  durationSec: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export type SafetyReportReason =
  | 'spam'
  | 'harassment'
  | 'scam'
  | 'inappropriate';

export type LiveAudience = 'everyone' | 'friends' | 'close_friends' | 'practice';

export type LiveBannerTheme = 'gold' | 'rose' | 'violet' | 'cyan' | 'emerald' | 'dark';

export interface LiveBanner {
  enabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  theme: LiveBannerTheme;
  linkText: string;
  linkUrl: string;
  goalLabel: string;
  goalTarget: number;
  goalCurrent: number;
}

export interface LiveStream {
  id: string;
  hostId: string;
  hostUsername: string;
  hostDisplayName: string;
  hostAvatarUrl: string;
  title: string;
  audience: LiveAudience;
  status: 'live' | 'ended';
  visibility: 'public' | 'private';
  filterName: FilterPreset;
  coHostId: string;
  coHostUsername: string;
  coHostAvatarUrl: string;
  pinnedCommentText: string;
  pinnedCommentAuthor: string;
  viewersCount: number;
  peakViewersCount: number;
  likesCount: number;
  screenTapsCount?: number;
  sharesCount?: number;
  isPaused?: boolean;
  vaGiftsTotal?: number;
  lastGiftEventId?: string;
  commentsDisabled: boolean;
  banner?: LiveBanner | null;
  startedAtMs: number;
  endedAtMs: number;
  updatedAtMs: number;
}

export interface UserModerationState {
  uid: string;
  strikeTimestampsMs: number[];
  warningsInWeek: number;
  liveBlockedUntilMs: number;
  accountBlockedUntilMs: number;
  lastViolationType: 'none' | 'live' | 'video';
  lastViolationReason: string;
  accountBlockReason?: string;
  accountBlockDurationLabel?: string;
  accountBlockedByUid?: string;
  accountBlockedByName?: string;
  accountBlockedAtMs?: number;
  accountDeleted?: boolean;
  accountDeletedAtMs?: number;
  accountDeletedByUid?: string;
  updatedAtMs: number;
}

export type AccountAppealStatus = 'pending' | 'approved' | 'rejected';

export interface AccountAppeal {
  id: string;
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  message: string;
  blockReasonSnapshot: string;
  blockDurationLabel: string;
  blockedUntilMs: number;
  isDeletedSnapshot: boolean;
  status: AccountAppealStatus;
  adminReply: string;
  reviewedByUid: string;
  reviewedByName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LiveComment {
  id: string;
  streamId: string;
  authorId: string;
  authorUsername: string;
  authorAvatarUrl: string;
  text: string;
  kind: 'comment' | 'join' | 'question' | 'system';
  createdAtMs: number;
}

export interface LiveViewerInfo {
  uid: string;
  username: string;
  avatarUrl: string;
  joinedAt: number;
}

export interface LiveGuestRequest {
  uid: string;
  username: string;
  avatarUrl: string;
  requestedAt: number;
}

export type VerificationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface VerificationRequest {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  email: string;
  idFrontUrl: string;
  idBackUrl: string;
  selfieUrl: string;
  status: VerificationRequestStatus;
  adminNote: string;
  reviewedByEmail: string;
  reviewedByName?: string;
  slaDeadlineMs: number;
  submittedAtMs: number;
  reviewedAtMs?: number;
  updatedAtMs: number;
}

export interface BusinessVerificationRequest {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  email: string;
  businessName: string;
  voenNumber: string;
  ownerFullName: string;
  businessPhone?: string;
  businessLink?: string;
  voenPhotoUrl: string;
  ownerIdFrontUrl: string;
  ownerIdBackUrl: string;
  status: VerificationRequestStatus;
  adminNote: string;
  reviewedByEmail: string;
  reviewedByName?: string;
  slaDeadlineMs: number;
  submittedAtMs: number;
  reviewedAtMs?: number;
  updatedAtMs: number;
}

export interface AdminAssignment {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  role: 'admin';
  grantedByUid: string;
  grantedByEmail: string;
  planId?: string;
  planLabel?: string;
  planPriceAzn?: number;
  expiresAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}
export type VaTransactionType =
  | 'admin_topup'
  | 'admin_deduct'
  | 'gift_sent'
  | 'gift_received';

export interface VaWallet {
  uid: string;
  walletId: string;
  balance: number;
  totalReceived: number;
  totalSpent: number;
  lastGiftEventId?: string;
  lastFinanceLogId?: string;
  lastTopupAtMs?: number;
  lastTopupAmount?: number;
  lastTopupAdminUid?: string;
  lastTopupAdminName?: string;
  lastTopupAdminUsername?: string;
  lastDeductAtMs?: number;
  lastDeductAmount?: number;
  lastDeductAdminName?: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface VaTransaction {
  id: string;
  uid: string;
  walletId: string;
  type: VaTransactionType;
  amount: number;
  balanceAfter: number;
  note: string;
  actorUid: string;
  actorLabel: string;
  createdAtMs: number;
}

export interface VaBalanceAdmin {
  uid: string;
  username: string;
  displayName: string;
  adminLabel: string;
  avatarUrl: string;
  phone?: string;
  displayPhone?: string;
  active: boolean;
  grantedByUid: string;
  grantedByEmail: string;
  planId?: string;
  planLabel?: string;
  planPriceAzn?: number;
  expiresAtMs?: number;
  maxSalesAzn?: number;
  maxSalesVa?: number;
  usedSalesAzn?: number;
  usedSalesVa?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface VaTopupSeller {
  id: string;
  label: string;
  phone: string;
  displayPhone: string;
  linkedUid: string;
  linkedUsername: string;
  avatarUrl: string;
  active: boolean;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface VaPackageConfig {
  id: string;
  coins: number;
  priceAzn: number;
  bonusCoins: number;
  popular: boolean;
  active: boolean;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface VaPricingSettings {
  id: string;
  customRateVaPerAzn: number;
  updatedByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface VaFinanceLog {
  id: string;
  mode: 'topup' | 'deduct';
  amount: number;
  aznEstimate: number;
  adminUid: string;
  adminName: string;
  adminUsername: string;
  targetUid: string;
  targetWalletId: string;
  targetUsername: string;
  targetDisplayName: string;
  targetBalanceBefore: number;
  targetBalanceAfter: number;
  note: string;
  settled: boolean;
  settledByUid: string;
  settledAtMs?: number;
  createdAtMs: number;
}

export type LiveGiftAnimation =
  | 'burst'
  | 'rain'
  | 'rocket'
  | 'crown'
  | 'pulse'
  | 'firework';

export type LiveGiftPowerUp =
  | 'none'
  | 'x2'
  | 'x3'
  | 'fog'
  | 'hide'
  | 'freeze';

export interface LiveGift {
  id: string;
  emoji: string;
  label: string;
  mediaUrl: string;
  iconUrl?: string;
  vaCost: number;
  tapPoints: number;
  animation: LiveGiftAnimation;
  powerUp: LiveGiftPowerUp;
  isSpecial: boolean;
  active: boolean;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export type LivePkSide = 'host' | 'opponent';

export interface LivePkPowerUpState {
  x2HostUntilMs: number;
  x2OppUntilMs: number;
  x3HostUntilMs: number;
  x3OppUntilMs: number;
  fogHostUntilMs: number;
  fogOppUntilMs: number;
  hideScoresUntilMs: number;
  freezeHostUntilMs: number;
  freezeOppUntilMs: number;
}

export interface LivePkTopGifter {
  uid: string;
  username: string;
  avatarUrl: string;
  points: number;
  vaSent: number;
}

export interface LivePkBattle {
  id: string;
  streamId: string;
  opponentStreamId: string;
  hostUid: string;
  hostUsername: string;
  hostAvatarUrl: string;
  opponentUid: string;
  opponentUsername: string;
  opponentAvatarUrl: string;
  durationSec: number;
  startedAtMs: number;
  endsAtMs: number;
  status: 'active' | 'ended';
  hostScore: number;
  opponentScore: number;
  hostTaps?: number;
  opponentTaps?: number;
  hostVaEarned: number;
  opponentVaEarned: number;
  winner: 'none' | 'host' | 'opponent' | 'draw';
  effects: LivePkPowerUpState;
  hostTopGifters: LivePkTopGifter[];
  opponentTopGifters: LivePkTopGifter[];
  updatedAtMs: number;
}

export interface FollowRequest {
  requesterId: string;
  targetId: string;
  requesterUsername: string;
  requesterDisplayName: string;
  requesterAvatarUrl: string;
  createdAtMs: number;
}

export type AppAnnouncementType = 'info' | 'update' | 'warning' | 'urgent';

export type AppBannerAccent = 'sky' | 'emerald' | 'amber' | 'rose' | 'violet';

export interface AppFeatureFlags {
  reelsEnabled: boolean;
  storiesEnabled: boolean;
  liveEnabled: boolean;
  giftsEnabled: boolean;
  uploadsEnabled: boolean;
  commentsEnabled: boolean;
  dmsEnabled: boolean;
  registrationEnabled: boolean;
}

export interface AppLiveConfig {
  appVersion: string;
  maintenanceMode: boolean;
  maintenanceTitle: string;
  maintenanceMessage: string;
  announcementEnabled: boolean;
  announcementTitle: string;
  announcementMessage: string;
  announcementType: AppAnnouncementType;
  announcementId: string;
  bannerAccent: AppBannerAccent;
  features: AppFeatureFlags;
  changelog: string[];
  updatedByEmail: string;
  updatedAtMs: number;
}

export interface AppLiveConfigPatch {
  appVersion?: string;
  maintenanceMode?: boolean;
  maintenanceTitle?: string;
  maintenanceMessage?: string;
  announcementEnabled?: boolean;
  announcementTitle?: string;
  announcementMessage?: string;
  announcementType?: AppAnnouncementType;
  bannerAccent?: AppBannerAccent;
  features?: Partial<AppFeatureFlags>;
  changelogEntry?: string;
  changelog?: string[];
}

export interface AdminGeminiResponse {
  replyAz: string;
  suggestedPatch: AppLiveConfigPatch | null;
  actionSummaryAz: string[];
  bugFixStepsAz: string[];
  requiresCodeDeploy: boolean;
  modelUsed: string;
}

