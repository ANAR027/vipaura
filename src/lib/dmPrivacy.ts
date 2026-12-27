import type { Conversation, UserProfile } from '../types';

export type DmPrivacyOption =
  | 'everyone'
  | 'followers'
  | 'friends'
  | 'allowed'
  | 'none';

export interface DmPrivacyMeta {
  value: DmPrivacyOption;
  label: string;
  description: string;
}

export const DM_PRIVACY_OPTIONS: DmPrivacyMeta[] = [
  {
    value: 'everyone',
    label: 'Hər kəs',
    description:
      'Hər kəs yaza bilər; səni izləməyənlər limitlə mesaj sorğusuna düşür.',
  },
  {
    value: 'followers',
    label: 'Səni izləyənlər',
    description: 'Yalnız səni izləyən istifadəçilər mesaj göndərə bilər.',
  },
  {
    value: 'friends',
    label: 'Dostlar (qarşılıqlı)',
    description: 'Yalnız bir-birinizi izləyən hesablar mesaj göndərə bilər.',
  },
  {
    value: 'allowed',
    label: 'Yalnız icazə verdiyim şəxslər',
    description: 'Yalnız seçdiyin icazə siyahısındakı şəxslər yaza bilər.',
  },
  {
    value: 'none',
    label: 'Heç kim',
    description: 'Yeni şəxsi mesaj qəbulu tamamilə bağlıdır.',
  },
];

export const DM_NON_FOLLOWER_LIMIT_PRESETS: Array<{
  value: number;
  label: string;
}> = [
  { value: 0, label: 'Bağlı' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 5, label: '5' },
  { value: 10, label: '10' },
];

export const DEFAULT_DM_NON_FOLLOWER_LIMIT = 1;
export const MAX_DM_NON_FOLLOWER_LIMIT = 20;
export const MAX_DM_ALLOWED_USERS = 50;

export function normalizeDmPrivacy(raw?: unknown): DmPrivacyOption {
  if (
    raw === 'everyone' ||
    raw === 'followers' ||
    raw === 'friends' ||
    raw === 'allowed' ||
    raw === 'none'
  ) {
    return raw;
  }
  return 'everyone';
}

export function normalizeDmNonFollowerLimit(raw?: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_DM_NON_FOLLOWER_LIMIT;
  }
  return Math.max(0, Math.min(MAX_DM_NON_FOLLOWER_LIMIT, Math.round(raw)));
}

export function normalizeDmAllowedUsers(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim())
    )
  ).slice(0, MAX_DM_ALLOWED_USERS);
}

export function getDmPrivacy(profile?: UserProfile | null): DmPrivacyOption {
  return normalizeDmPrivacy(profile?.dmPrivacy);
}

export function getDmNonFollowerLimit(profile?: UserProfile | null): number {
  return normalizeDmNonFollowerLimit(profile?.dmNonFollowerLimit);
}

export function getDmAllowedUsers(profile?: UserProfile | null): string[] {
  return normalizeDmAllowedUsers(profile?.dmAllowedUsers);
}

export function getDmPrivacyLabel(privacy: DmPrivacyOption): string {
  return (
    DM_PRIVACY_OPTIONS.find((opt) => opt.value === privacy)?.label || 'Hər kəs'
  );
}

export interface DmPermissionResult {
  allowed: boolean;
  privacy: DmPrivacyOption;
  isAllowedUser: boolean;
  isMutual: boolean;
  requiresRequest: boolean;
  shouldTrackLimit: boolean;
  requestLimit: number | null;
  requestUsed: number;
  remaining: number | null;
  reasonAz: string;
}

export function evaluateDirectMessagePermission(params: {
  senderUid: string;
  peer?: UserProfile | null;
  senderFollowsPeer: boolean;
  peerFollowsSender: boolean;
  conversation?: Conversation | null;
}): DmPermissionResult {
  const {
    senderUid,
    peer,
    senderFollowsPeer,
    peerFollowsSender,
    conversation,
  } = params;

  const privacy = getDmPrivacy(peer);
  const allowedUsers = getDmAllowedUsers(peer);
  const isAllowedUser = allowedUsers.includes(senderUid);
  const isMutual = senderFollowsPeer && peerFollowsSender;
  const peerLabel = peer?.username ? `@${peer.username}` : 'Bu istifadəçi';
  const requestLimitVal = getDmNonFollowerLimit(peer);
  const peerAccepted = Boolean(
    peer && conversation?.acceptedBy?.includes(peer.uid)
  );
  const requestUsed = Math.max(0, Number(conversation?.requestMessageCount || 0));

  if (privacy === 'none') {
    return {
      allowed: false,
      privacy,
      isAllowedUser,
      isMutual,
      requiresRequest: false,
      shouldTrackLimit: false,
      requestLimit: null,
      requestUsed,
      remaining: null,
      reasonAz: `${peerLabel} şəxsi mesaj qəbulunu bağlayıb.`,
    };
  }

  if (privacy === 'allowed' && !isAllowedUser) {
    return {
      allowed: false,
      privacy,
      isAllowedUser,
      isMutual,
      requiresRequest: false,
      shouldTrackLimit: false,
      requestLimit: null,
      requestUsed,
      remaining: null,
      reasonAz: `${peerLabel} yalnız icazə verdiyi şəxslərdən mesaj qəbul edir.`,
    };
  }

  if (privacy === 'friends' && !isMutual && !isAllowedUser) {
    return {
      allowed: false,
      privacy,
      isAllowedUser,
      isMutual,
      requiresRequest: false,
      shouldTrackLimit: false,
      requestLimit: null,
      requestUsed,
      remaining: null,
      reasonAz: `${peerLabel} yalnız qarşılıqlı izləşdiyi dostlardan mesaj qəbul edir.`,
    };
  }

  if (privacy === 'followers' && !senderFollowsPeer && !isAllowedUser) {
    return {
      allowed: false,
      privacy,
      isAllowedUser,
      isMutual,
      requiresRequest: false,
      shouldTrackLimit: false,
      requestLimit: null,
      requestUsed,
      remaining: null,
      reasonAz: `${peerLabel} yalnız onu izləyən şəxslərdən mesaj qəbul edir.`,
    };
  }

  // Accepted conversations, mutuals, people the peer follows, and allowlisted users have unlimited messaging
  const bypassRequest = peerAccepted || peerFollowsSender || isAllowedUser;
  if (bypassRequest) {
    return {
      allowed: true,
      privacy,
      isAllowedUser,
      isMutual,
      requiresRequest: false,
      shouldTrackLimit: false,
      requestLimit: null,
      requestUsed,
      remaining: null,
      reasonAz: '',
    };
  }

  // Sender follows peer, but peer hasn't accepted or followed back: goes to Requests without non-follower limit
  if (senderFollowsPeer) {
    return {
      allowed: true,
      privacy,
      isAllowedUser,
      isMutual,
      requiresRequest: true,
      shouldTrackLimit: false,
      requestLimit: null,
      requestUsed,
      remaining: null,
      reasonAz: '',
    };
  }

  // Neither follows each other (non-follower) & not accepted yet: enforce TikTok non-follower request limit
  if (requestLimitVal === 0) {
    return {
      allowed: false,
      privacy,
      isAllowedUser,
      isMutual,
      requiresRequest: true,
      shouldTrackLimit: true,
      requestLimit: 0,
      requestUsed,
      remaining: 0,
      reasonAz: `${peerLabel} səni izləməyənlərdən mesaj qəbul etmir.`,
    };
  }

  const remaining = Math.max(0, requestLimitVal - requestUsed);
  if (requestUsed >= requestLimitVal) {
    return {
      allowed: false,
      privacy,
      isAllowedUser,
      isMutual,
      requiresRequest: true,
      shouldTrackLimit: true,
      requestLimit: requestLimitVal,
      requestUsed,
      remaining: 0,
      reasonAz: `${peerLabel} mesaj sorğunu qəbul edənə qədər daha çox mesaj göndərə bilməzsən (limit: ${requestUsed}/${requestLimitVal}).`,
    };
  }

  return {
    allowed: true,
    privacy,
    isAllowedUser,
    isMutual,
    requiresRequest: true,
    shouldTrackLimit: true,
    requestLimit: requestLimitVal,
    requestUsed,
    remaining,
    reasonAz: '',
  };
}
