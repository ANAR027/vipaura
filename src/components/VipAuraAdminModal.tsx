import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Ban,
  Building2,
  Check,
  Clock,
  Coins,
  Crown,
  Download,
  Gift,
  History,
  KeyRound,
  Lock,
  Minus,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserMinus,
  UserPlus,
  Wallet,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import {
  ADMIN_TERM_PLANS,
  DEFAULT_ADMIN_TERM_PLAN_ID,
  formatAdminPlanOption,
  formatAdminPlanPriceAzn,
  formatExpiryDateAz,
  formatRemainingTermAz,
  getAdminPlanById,
  getVaQuotaStatus,
  isTermExpired,
  type AdminTermPlanId,
} from '../lib/adminPlans';
import { fetchUserProfileById } from '../lib/forsajService';
import { formatRelativeTimeAz } from '../lib/validation';
import { AdminTermInlineSelect, AdminTermSelector } from './AdminTermSelector';
import {
  estimateAznFromVa,
  formatAzPhoneDisplay,
  formatVaAmount,
  MAX_VA_TOPUP_SELLERS,
  normalizeVaWalletCode,
  VA_COIN_LOGO_URL,
  VA_PACKAGES,
} from '../lib/vaWallet';
import {
  adjustUserVaBalanceByAdmin,
  deleteVaTopupSeller,
  grantVaBalanceAdmin,
  listAllVaWalletsForAdmin,
  lookupVaWalletForAdmin,
  revokeVaBalanceAdmin,
  subscribeUserVaTransactions,
} from '../lib/vaWalletService';
import {
  formatVerificationSlaAz,
  grantDelegatedAdmin,
  reviewVerificationRequest,
  revokeDelegatedAdmin,
  setAdminUserBusinessVerifiedBadge,
  setAdminUserVerifiedBadge,
  VIPAURA_ADMIN_EMAIL,
} from '../lib/verificationService';
import type {
  AccountAppeal,
  AdminAssignment,
  AppLiveConfig,
  BusinessVerificationRequest,
  LiveGift,
  UserProfile,
  VaBalanceAdmin,
  VaFinanceLog,
  VaPackageConfig,
  VaPricingSettings,
  VaTopupSeller,
  VaTransaction,
  VaWallet,
  VerificationRequest,
  VerificationRequestStatus,
} from '../types';
import { DEFAULT_APP_LIVE_CONFIG } from '../lib/appConfigService';
import { AccountModerationAdminPanel } from './AccountModerationAdminPanel';
import { BusinessVerificationAdminTab } from './BusinessVerificationAdminTab';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import { downloadKycDocument } from '../lib/kycDocumentVault';
import { HeadAdminGeminiStudio } from './HeadAdminGeminiStudio';
import { KycDocumentImage } from './KycDocumentImage';
import { LiveGiftsAdminPanel } from './LiveGiftsAdminPanel';
import { UserAvatar } from './MediaRenderer';
import { VaDelegationPanel } from './VaDelegationPanel';
import { VaFinancePanel } from './VaFinancePanel';
import {
  formatVaDateTimeAz,
  resolveWalletLastEvents,
  VaHistoryPanel,
} from './VaHistoryPanel';
import { VaPricingAdminPanel } from './VaPricingAdminPanel';

interface VipAuraAdminModalProps {
  requests: VerificationRequest[];
  businessRequests?: BusinessVerificationRequest[];
  currentUserUid: string;
  adminEmail: string;
  currentAdminName: string;
  currentAdminUsername?: string;
  vaAdminLabel?: string;
  isHeadAdmin: boolean;
  isVerificationAdmin?: boolean;
  isVaBalanceAdmin?: boolean;
  myVaBalanceAdmin?: VaBalanceAdmin | null;
  admins: AdminAssignment[];
  vaBalanceAdmins?: VaBalanceAdmin[];
  vaTopupSellers?: VaTopupSeller[];
  vaPackages?: VaPackageConfig[];
  vaPricingSettings?: VaPricingSettings | null;
  vaFinanceLogs?: VaFinanceLog[];
  liveGifts?: LiveGift[];
  accountAppeals?: AccountAppeal[];
  appConfig?: AppLiveConfig;
  creators: UserProfile[];
  onRefreshUsers?: () => Promise<void> | void;
  onReviewCompleted?: () => void;
  onClose: () => void;
}

type AdminSection =
  | 'verify_accounts'
  | 'business_verify'
  | 'direct_blue_tick'
  | 'assign_admins'
  | 'account_moderation'
  | 'va_balance'
  | 'va_pricing'
  | 'va_delegation'
  | 'va_finance'
  | 'live_gifts'
  | 'gemini_ai';
type FilterTab = 'pending' | 'approved' | 'rejected' | 'all';

export function VipAuraAdminModal({
  requests,
  businessRequests = [],
  currentUserUid,
  adminEmail,
  currentAdminName,
  currentAdminUsername = '',
  vaAdminLabel = '',
  isHeadAdmin,
  isVerificationAdmin = true,
  isVaBalanceAdmin = false,
  myVaBalanceAdmin = null,
  admins,
  vaBalanceAdmins = [],
  vaTopupSellers = [],
  vaPackages = [],
  vaPricingSettings = null,
  vaFinanceLogs = [],
  liveGifts = [],
  accountAppeals = [],
  appConfig = DEFAULT_APP_LIVE_CONFIG,
  creators,
  onRefreshUsers,
  onReviewCompleted,
  onClose,
}: VipAuraAdminModalProps) {
  const isSuperHeadAdmin =
    isHeadAdmin && (adminEmail || '').trim().toLowerCase() === VIPAURA_ADMIN_EMAIL;
  const canVerify = isHeadAdmin || isVerificationAdmin;
  const canManageVa = isHeadAdmin || isVaBalanceAdmin;
  const myQuota = useMemo(
    () => (isHeadAdmin ? null : getVaQuotaStatus(myVaBalanceAdmin)),
    [isHeadAdmin, myVaBalanceAdmin]
  );
  const pendingBusinessCount = useMemo(
    () => businessRequests.filter((r) => r.status === 'pending').length,
    [businessRequests]
  );
  const pendingAppealsCount = useMemo(
    () => accountAppeals.filter((a) => a.status === 'pending').length,
    [accountAppeals]
  );
  const [section, setSection] = useState<AdminSection>(() =>
    canVerify ? 'verify_accounts' : 'va_balance'
  );
  const [filterTab, setFilterTab] = useState<FilterTab>('pending');
  const [verifySearchQuery, setVerifySearchQuery] = useState('');
  const [resolvedZoomDocSrc, setResolvedZoomDocSrc] = useState('');
  const [notesByUid, setNotesByUid] = useState<Record<string, string>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [zoomDoc, setZoomDoc] = useState<{
    req: VerificationRequest;
    activeSide: 'front' | 'back' | 'selfie';
  } | null>(null);

  // Admin assignment & direct blue tick state (Head Admin only)
  const [userSearch, setUserSearch] = useState('');
  const [directUidInput, setDirectUidInput] = useState('');
  const [adminBusyUid, setAdminBusyUid] = useState<string | null>(null);
  const [selectedAdminPlanId, setSelectedAdminPlanId] =
    useState<AdminTermPlanId>(DEFAULT_ADMIN_TERM_PLAN_ID);
  const [adminFinancePlanByUid, setAdminFinancePlanByUid] = useState<
    Record<string, AdminTermPlanId>
  >({});
  const [adminFinancePhoneByUid, setAdminFinancePhoneByUid] = useState<
    Record<string, string>
  >({});
  const [adminFinanceBusyUid, setAdminFinanceBusyUid] = useState<string | null>(
    null
  );
  const [badgeSearch, setBadgeSearch] = useState('');
  const [directBadgeUidInput, setDirectBadgeUidInput] = useState('');
  const [badgeBusyUid, setBadgeBusyUid] = useState<string | null>(null);
  const [refreshingUsers, setRefreshingUsers] = useState(false);

  // VA Balance management state (Head Admin only)
  const [vaWallets, setVaWallets] = useState<VaWallet[]>([]);
  const [vaLoading, setVaLoading] = useState(false);
  const [vaSearch, setVaSearch] = useState('');
  const [vaLookupInput, setVaLookupInput] = useState('');
  const [vaAmountByUid, setVaAmountByUid] = useState<Record<string, string>>({});
  const [vaNoteByUid, setVaNoteByUid] = useState<Record<string, string>>({});
  const [vaBusyUid, setVaBusyUid] = useState<string | null>(null);
  const [vaHistoryWallet, setVaHistoryWallet] = useState<VaWallet | null>(null);
  const [vaHistoryTxs, setVaHistoryTxs] = useState<VaTransaction[]>([]);
  const [vaHistoryLoading, setVaHistoryLoading] = useState(false);
  const [vaHistoryError, setVaHistoryError] = useState('');

  useEffect(() => {
    if (!vaHistoryWallet?.uid) {
      setVaHistoryTxs([]);
      setVaHistoryError('');
      setVaHistoryLoading(false);
      return;
    }
    setVaHistoryLoading(true);
    setVaHistoryError('');
    const unsub = subscribeUserVaTransactions(
      vaHistoryWallet.uid,
      (txs) => {
        setVaHistoryTxs(txs);
        setVaHistoryLoading(false);
      },
      60,
      () => {
        setVaHistoryLoading(false);
        setVaHistoryError('İstifadəçinin VA tarixçəsi yüklənə bilmədi.');
      }
    );
    return () => unsub();
  }, [vaHistoryWallet?.uid]);

  useEffect(() => {
    if (section === 'gemini_ai' && !isSuperHeadAdmin) {
      setSection(canVerify ? 'verify_accounts' : 'va_balance');
      return;
    }
    const headOnly =
      section === 'assign_admins' ||
      section === 'account_moderation' ||
      section === 'direct_blue_tick' ||
      section === 'va_delegation' ||
      section === 'va_finance' ||
      section === 'live_gifts';
    if (!isHeadAdmin && headOnly) {
      setSection(canVerify ? 'verify_accounts' : 'va_balance');
      return;
    }
    if (
      (section === 'verify_accounts' || section === 'business_verify') &&
      !canVerify &&
      canManageVa
    ) {
      setSection('va_balance');
      return;
    }
    if (section === 'va_balance' && !canManageVa && canVerify) {
      setSection('verify_accounts');
    }
  }, [isHeadAdmin, isSuperHeadAdmin, canVerify, canManageVa, section]);

  const loadVaWallets = async () => {
    if (!canManageVa) return;
    setVaLoading(true);
    try {
      const list = await listAllVaWalletsForAdmin(150);
      setVaWallets(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'VA kaşlokları yüklənə bilmədi.'
      );
    } finally {
      setVaLoading(false);
    }
  };

  useEffect(() => {
    if (canManageVa && section === 'va_balance' && vaWallets.length === 0) {
      void loadVaWallets();
    }
  }, [canManageVa, section]);

  const filteredVaWallets = useMemo(() => {
    const q = vaSearch.trim().toLowerCase();
    if (!q) return vaWallets;
    const normCode = normalizeVaWalletCode(vaSearch).toLowerCase();
    return vaWallets.filter(
      (w) =>
        w.walletId.toLowerCase().includes(q) ||
        w.walletId.toLowerCase().includes(normCode) ||
        w.username.toLowerCase().includes(q) ||
        w.displayName.toLowerCase().includes(q) ||
        w.uid.toLowerCase().includes(q)
    );
  }, [vaWallets, vaSearch]);

  const handleLookupVaWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageVa || !vaLookupInput.trim()) return;
    setErrorMsg('');
    setFeedbackMsg('');
    setVaLoading(true);
    try {
      const found = await lookupVaWalletForAdmin(vaLookupInput);
      if (!found) {
        setErrorMsg('Bu Kaşlok İD və ya UID üzrə VA kaşlok tapılmadı.');
        return;
      }
      setVaWallets((prev) => [found, ...prev.filter((w) => w.uid !== found.uid)]);
      setVaSearch(found.walletId);
      setFeedbackMsg(
        `Tapıldı: @${found.username} (${found.walletId}) — ${formatVaAmount(found.balance)} VA`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kaşlok axtarışında xəta baş verdi.'
      );
    } finally {
      setVaLoading(false);
    }
  };

  const handleAdjustVa = async (
    targetWallet: VaWallet,
    mode: 'topup' | 'deduct',
    presetAmount?: number
  ) => {
    if (!canManageVa) return;
    if (mode === 'deduct') {
      const { lastTopup } = resolveWalletLastEvents(targetWallet, [], vaFinanceLogs);
      const sellerUid = (lastTopup?.adminUid || targetWallet.lastTopupAdminUid || '').trim();
      const sellerName =
        lastTopup?.adminName || targetWallet.lastTopupAdminName || 'satıcı admin';
      if (sellerUid && sellerUid !== currentUserUid) {
        const sellerStillActive = vaBalanceAdmins.some((a) => a.uid === sellerUid);
        if (!isHeadAdmin || sellerStillActive) {
          setErrorMsg(
            `Qayda: Bu istifadəçinin VA-sını ${sellerName} satıb. Nağdlaşdırmanı yalnız o admin edə bilər.`
          );
          return;
        }
      } else if (!sellerUid && !isHeadAdmin) {
        setErrorMsg(
          'Qayda: Nağdlaşdırmanı yalnız istifadəçiyə VA satan admin edə bilər.'
        );
        return;
      }
    }
    const rawStr = presetAmount != null ? String(presetAmount) : vaAmountByUid[targetWallet.uid] || '';
    const parsedAmount = Math.floor(Number(rawStr));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Düzgün VA məbləği daxil edin (məs: 100).');
      return;
    }
    if (mode === 'topup' && myQuota?.hasQuota) {
      const aznEst = estimateAznFromVa(parsedAmount);
      if (parsedAmount > myQuota.remainingVa || aznEst > myQuota.remainingAzn) {
        setErrorMsg(
          `Satış limitinizi aşır! Qalan limit: ${formatAdminPlanPriceAzn(myQuota.remainingAzn)} (${formatVaAmount(myQuota.remainingVa)} VA).`
        );
        return;
      }
    }
    setVaBusyUid(targetWallet.uid);
    setErrorMsg('');
    setFeedbackMsg('');
    try {
      const updated = await adjustUserVaBalanceByAdmin({
        targetUid: targetWallet.uid,
        amount: parsedAmount,
        mode,
        note: vaNoteByUid[targetWallet.uid],
        adminUid: currentUserUid,
        adminLabel:
          vaAdminLabel.trim() || currentAdminName || adminEmail || 'VA Admin',
        adminUsername: currentAdminUsername,
        isHeadAdmin,
      });
      setVaWallets((prev) =>
        prev.map((w) => (w.uid === updated.uid ? updated : w))
      );
      setVaHistoryWallet((prev) => (prev && prev.uid === updated.uid ? updated : prev));
      setVaAmountByUid((prev) => ({ ...prev, [targetWallet.uid]: '' }));
      setVaNoteByUid((prev) => ({ ...prev, [targetWallet.uid]: '' }));
      setFeedbackMsg(
        mode === 'topup'
          ? `@${updated.username} (${updated.walletId}) hesabına +${formatVaAmount(parsedAmount)} VA artırıldı! Yeni balans: ${formatVaAmount(updated.balance)} VA`
          : `@${updated.username} (${updated.walletId}) hesabından -${formatVaAmount(parsedAmount)} VA azaldıldı. Yeni balans: ${formatVaAmount(updated.balance)} VA`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'VA balans dəyişdirilə bilmədi.'
      );
    } finally {
      setVaBusyUid(null);
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNowTickMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomDoc) setZoomDoc(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomDoc, onClose]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    requests.forEach((r) => {
      if (r.status === 'pending') pending++;
      else if (r.status === 'approved') approved++;
      else rejected++;
    });
    return {
      pending,
      approved,
      rejected,
      all: requests.length,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = verifySearchQuery.trim().toLowerCase();
    if (q) {
      return requests.filter(
        (r) =>
          r.username.toLowerCase().includes(q) ||
          r.displayName.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.uid.toLowerCase().includes(q)
      );
    }
    if (filterTab === 'all') return requests;
    return requests.filter((r) => r.status === filterTab);
  }, [requests, filterTab, verifySearchQuery]);

  const adminUidSet = useMemo(
    () => new Set(admins.map((a) => a.uid)),
    [admins]
  );

  const vaBalanceAdminMap = useMemo(() => {
    const map = new Map<string, VaBalanceAdmin>();
    vaBalanceAdmins.forEach((a) => map.set(a.uid, a));
    return map;
  }, [vaBalanceAdmins]);

  const sellerByLinkedUid = useMemo(() => {
    const map = new Map<string, VaTopupSeller>();
    vaTopupSellers.forEach((s) => {
      if (s.linkedUid) map.set(s.linkedUid, s);
    });
    return map;
  }, [vaTopupSellers]);

  const searchableUsers = useMemo(() => {
    const realUsers = creators.filter(
      (u) => u.uid && !u.uid.startsWith('demo_') && u.uid !== currentUserUid
    );
    const q = userSearch.trim().toLowerCase().replace(/^@/, '');
    if (!q) return realUsers;
    return realUsers.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [creators, currentUserUid, userSearch]);

  const badgeSearchableUsers = useMemo(() => {
    const realUsers = creators.filter(
      (u) => u.uid && !u.uid.startsWith('demo_')
    );
    const q = badgeSearch.trim().toLowerCase().replace(/^@/, '');
    if (!q) return realUsers;
    return realUsers.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [creators, badgeSearch]);

  const verifiedUsersCount = useMemo(
    () =>
      creators.filter(
        (u) => u.uid && !u.uid.startsWith('demo_') && u.isVerifiedBadge
      ).length,
    [creators]
  );

  const resolveReviewerLabel = (req: VerificationRequest): string => {
    if (req.reviewedByName && req.reviewedByName.trim()) {
      return req.reviewedByName.trim();
    }
    const raw = (req.reviewedByEmail || '').trim();
    if (!raw) return '';
    const adminMatch = admins.find((a) => a.uid === raw);
    if (adminMatch) {
      return adminMatch.displayName &&
        adminMatch.displayName.toLowerCase() !== adminMatch.username.toLowerCase()
        ? `${adminMatch.displayName} (@${adminMatch.username})`
        : `@${adminMatch.username}`;
    }
    const creatorMatch = creators.find((c) => c.uid === raw);
    if (creatorMatch) {
      return creatorMatch.displayName &&
        creatorMatch.displayName.toLowerCase() !== creatorMatch.username.toLowerCase()
        ? `${creatorMatch.displayName} (@${creatorMatch.username})`
        : `@${creatorMatch.username}`;
    }
    return raw;
  };

  const handleDecision = async (
    req: VerificationRequest,
    decision: Exclude<VerificationRequestStatus, 'pending'>
  ) => {
    if (!isHeadAdmin && req.email.trim().toLowerCase() === VIPAURA_ADMIN_EMAIL) {
      setErrorMsg('Rəhbər admin hesabına müdaxilə edilə bilməz.');
      return;
    }
    setErrorMsg('');
    setFeedbackMsg('');
    setBusyUid(req.uid);
    try {
      const note = notesByUid[req.uid] || '';
      const reviewerIdentifier = adminEmail || currentUserUid;
      await reviewVerificationRequest(
        req.uid,
        decision,
        note,
        reviewerIdentifier,
        currentAdminName
      );
      setFeedbackMsg(
        decision === 'approved'
          ? `@${req.username} üçün Mavi tik aktiv edildi.`
          : `@${req.username} müraciəti rədd edildi.`
      );
      onReviewCompleted?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Təsdiq əməliyyatı icra edilə bilmədi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleGrantAdmin = async (
    targetUser: UserProfile,
    explicitPlanId?: AdminTermPlanId
  ) => {
    if (!isHeadAdmin) return;
    const plan =
      getAdminPlanById(explicitPlanId || selectedAdminPlanId) ||
      ADMIN_TERM_PLANS[4];
    setErrorMsg('');
    setFeedbackMsg('');
    setAdminBusyUid(targetUser.uid);
    try {
      const reviewerName = currentAdminName || adminEmail || currentUserUid;
      await grantDelegatedAdmin(
        currentUserUid,
        adminEmail,
        targetUser,
        reviewerName,
        plan
      );
      setFeedbackMsg(
        `@${targetUser.username} hesabına "${formatAdminPlanOption(plan)}" müddətinə admin səlahiyyəti və Mavi tik verildi.`
      );
      onReviewCompleted?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Admin təyin edilərkən xəta baş verdi.'
      );
    } finally {
      setAdminBusyUid(null);
    }
  };

  const handleRenewAdminFromList = async (adm: AdminAssignment) => {
    const found = creators.find((c) => c.uid === adm.uid);
    const targetUser: UserProfile = found || {
      uid: adm.uid,
      username: adm.username,
      displayName: adm.displayName,
      avatarUrl: adm.avatarUrl,
      bio: '',
      website: '',
      visibility: 'public',
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      createdAtMs: adm.createdAtMs,
      updatedAtMs: Date.now(),
    };
    await handleGrantAdmin(targetUser, selectedAdminPlanId);
  };

  const handleRevokeAdmin = async (targetUid: string, username: string) => {
    if (!isHeadAdmin) return;
    setErrorMsg('');
    setFeedbackMsg('');
    setAdminBusyUid(targetUid);
    try {
      await revokeDelegatedAdmin(currentUserUid, targetUid);
      setFeedbackMsg(`@${username} hesabından admin səlahiyyəti götürüldü.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Admin səlahiyyəti götürülərkən xəta baş verdi.'
      );
    } finally {
      setAdminBusyUid(null);
    }
  };

  const handleGrantFinanceFromAdminTab = async (target: {
    uid: string;
    username: string;
    displayName: string;
    avatarUrl: string;
  }) => {
    if (!isHeadAdmin) return;
    const existingAdm = vaBalanceAdminMap.get(target.uid);
    const linkedSeller = sellerByLinkedUid.get(target.uid);
    const rawPhone = (
      adminFinancePhoneByUid[target.uid] !== undefined
        ? adminFinancePhoneByUid[target.uid]
        : existingAdm?.displayPhone ||
          existingAdm?.phone ||
          linkedSeller?.displayPhone ||
          ''
    ).trim();

    setErrorMsg('');
    setFeedbackMsg('');
    setAdminFinanceBusyUid(target.uid);
    try {
      const foundCreator = creators.find((c) => c.uid === target.uid);
      const targetProfile: UserProfile = foundCreator || {
        uid: target.uid,
        username: target.username,
        displayName: target.displayName,
        avatarUrl: target.avatarUrl,
        bio: '',
        website: '',
        visibility: 'public',
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
      const chosenPlan =
        getAdminPlanById(
          adminFinancePlanByUid[target.uid] || selectedAdminPlanId
        ) || ADMIN_TERM_PLANS[4];
      await grantVaBalanceAdmin({
        headAdminUid: currentUserUid,
        headAdminEmail: adminEmail,
        targetProfile,
        customLabel: existingAdm?.adminLabel || target.displayName || `@${target.username}`,
        phone: rawPhone,
        plan: chosenPlan,
      });
      setAdminFinancePhoneByUid((prev) => {
        const next = { ...prev };
        delete next[target.uid];
        return next;
      });
      const phoneNote = rawPhone
        ? ` Alıcılar indi ${formatAzPhoneDisplay(rawPhone)} nömrəsinə yönləndiriləcək.`
        : '';
      setFeedbackMsg(
        `@${target.username} hesabına "${formatAdminPlanOption(chosenPlan)}" müddətinə Maliyyə yetkisi verildi.${phoneNote}`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Maliyyə yetkisi verilərkən xəta baş verdi.'
      );
    } finally {
      setAdminFinanceBusyUid(null);
    }
  };

  const handleRevokeFinanceFromAdminTab = async (
    targetUid: string,
    username: string
  ) => {
    if (!isHeadAdmin) return;
    setErrorMsg('');
    setFeedbackMsg('');
    setAdminFinanceBusyUid(targetUid);
    try {
      await revokeVaBalanceAdmin(currentUserUid, targetUid);
      const linkedSeller = vaTopupSellers.find((s) => s.id === `user_${targetUid}`);
      if (linkedSeller) {
        await deleteVaTopupSeller({
          headAdminEmail: adminEmail,
          sellerId: linkedSeller.id,
        }).catch(() => {});
      }
      setFeedbackMsg(`@${username} hesabından Maliyyə yetkisi götürüldü.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Maliyyə yetkisi götürülərkən xəta baş verdi.'
      );
    } finally {
      setAdminFinanceBusyUid(null);
    }
  };

  const handleGrantByDirectUid = async () => {
    if (!isHeadAdmin) return;
    const targetUid = directUidInput.trim();
    if (!targetUid) return;
    setErrorMsg('');
    setFeedbackMsg('');
    setAdminBusyUid('__direct__');
    try {
      if (targetUid === currentUserUid) {
        throw new Error('Rəhbər admin hesabı artıq əsas admindir.');
      }
      const profile = await fetchUserProfileById(targetUid);
      if (!profile) {
        throw new Error('Bu UID ilə istifadəçi profili tapılmadı.');
      }
      const plan =
        getAdminPlanById(selectedAdminPlanId) || ADMIN_TERM_PLANS[4];
      const reviewerName = currentAdminName || adminEmail || currentUserUid;
      await grantDelegatedAdmin(
        currentUserUid,
        adminEmail,
        profile,
        reviewerName,
        plan
      );
      setDirectUidInput('');
      setFeedbackMsg(
        `@${profile.username} hesabına "${formatAdminPlanOption(plan)}" müddətinə admin səlahiyyəti və Mavi tik verildi.`
      );
      onReviewCompleted?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'UID üzrə admin təyin edilə bilmədi.'
      );
    } finally {
      setAdminBusyUid(null);
    }
  };

  const handleToggleDirectBlueTick = async (
    targetUser: UserProfile,
    nextVerified: boolean
  ) => {
    if (!isHeadAdmin) return;
    setErrorMsg('');
    setFeedbackMsg('');
    setBadgeBusyUid(targetUser.uid);
    try {
      const reviewerName = currentAdminName || adminEmail || currentUserUid;
      await setAdminUserVerifiedBadge(
        targetUser.uid,
        nextVerified,
        reviewerName,
        adminEmail
      );
      setFeedbackMsg(
        nextVerified
          ? `@${targetUser.username} hesabına sorğusuz Mavi tik verildi.`
          : `@${targetUser.username} hesabından Mavi tik götürüldü.`
      );
      onReviewCompleted?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Mavi tik yenilənərkən xəta baş verdi.'
      );
    } finally {
      setBadgeBusyUid(null);
    }
  };

  const handleToggleDirectBusinessBadge = async (
    targetUser: UserProfile,
    nextVerified: boolean
  ) => {
    if (!isHeadAdmin) return;
    setErrorMsg('');
    setFeedbackMsg('');
    setBadgeBusyUid(targetUser.uid);
    try {
      const reviewerName = currentAdminName || adminEmail || currentUserUid;
      const bizName = nextVerified
        ? targetUser.businessName || targetUser.displayName || targetUser.username
        : '';
      await setAdminUserBusinessVerifiedBadge(
        targetUser.uid,
        nextVerified,
        bizName,
        reviewerName,
        adminEmail
      );
      setFeedbackMsg(
        nextVerified
          ? `@${targetUser.username} hesabına Doğrulanmış Biznes nişanı verildi.`
          : `@${targetUser.username} hesabından Doğrulanmış Biznes nişanı götürüldü.`
      );
      onReviewCompleted?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Biznes nişanı yenilənərkən xəta baş verdi.'
      );
    } finally {
      setBadgeBusyUid(null);
    }
  };

  const handleDirectBlueTickByUid = async (nextVerified: boolean) => {
    if (!isHeadAdmin) return;
    const targetUid = directBadgeUidInput.trim();
    if (!targetUid) return;
    setErrorMsg('');
    setFeedbackMsg('');
    setBadgeBusyUid('__direct_badge__');
    try {
      const profile = await fetchUserProfileById(targetUid);
      if (!profile) {
        throw new Error('Bu UID ilə istifadəçi profili tapılmadı.');
      }
      const reviewerName = currentAdminName || adminEmail || currentUserUid;
      await setAdminUserVerifiedBadge(
        profile.uid,
        nextVerified,
        reviewerName,
        adminEmail
      );
      setDirectBadgeUidInput('');
      setFeedbackMsg(
        nextVerified
          ? `@${profile.username} hesabına sorğusuz Mavi tik verildi.`
          : `@${profile.username} hesabından Mavi tik götürüldü.`
      );
      onReviewCompleted?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'UID üzrə Mavi tik yenilənə bilmədi.'
      );
    } finally {
      setBadgeBusyUid(null);
    }
  };

  const handleRefreshDirectory = async () => {
    if (!onRefreshUsers || refreshingUsers) return;
    setRefreshingUsers(true);
    try {
      await onRefreshUsers();
    } finally {
      setRefreshingUsers(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-3xl sm:rounded-2xl bg-white dark:bg-[#0B1014] text-zinc-950 dark:text-zinc-50 border-0 sm:border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Admin Header */}
        <div className="px-4 sm:px-6 h-16 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              {isHeadAdmin ? (
                <Crown className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base sm:text-lg font-bold tracking-tight truncate">
                  VipAura Admin Panel
                </h2>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap ${
                    isHeadAdmin
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                      : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                  }`}
                >
                  {isHeadAdmin
                    ? 'Baş Admin'
                    : canVerify
                      ? 'Admin'
                      : 'VA Balans Admin'}
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {vaAdminLabel && !isHeadAdmin
                  ? `${vaAdminLabel} · ${adminEmail || currentUserUid}`
                  : adminEmail || currentUserUid}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Admin Section Navigation */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {canVerify && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('verify_accounts');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'verify_accounts'
                        ? 'bg-[#0095F6] text-white'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <BadgeCheck className="w-4 h-4" />
                    <span>Hesabı təsdiq et ({counts.pending})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('business_verify');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'business_verify'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <Building2 className="w-4 h-4" />
                    <span>Doğrulanmış Biznes ({pendingBusinessCount})</span>
                  </button>
                </>
              )}

              {canManageVa && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setFeedbackMsg('');
                    setSection('va_balance');
                  }}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                    section === 'va_balance'
                      ? 'bg-gradient-to-r from-violet-600 to-amber-500 text-white shadow'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                  }`}
                >
                  <img
                    src={VA_COIN_LOGO_URL}
                    alt="VA"
                    className="w-4 h-4 rounded-full object-cover ring-1 ring-amber-400/70"
                  />
                  <span>VA Balans artır</span>
                </button>
              )}

              {isHeadAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('va_pricing');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'va_pricing'
                        ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-zinc-950 shadow'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <Coins className="w-4 h-4" />
                    <span>VA qiyməti tənzimlə</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('va_delegation');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'va_delegation'
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      VA Yetki & Nömrələr ({vaTopupSellers.length}/{MAX_VA_TOPUP_SELLERS})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('va_finance');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'va_finance'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <ReceiptText className="w-4 h-4" />
                    <span>
                      Maliyyə / Açot ({vaFinanceLogs.filter((l) => !l.settled).length})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('live_gifts');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'live_gifts'
                        ? 'bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white shadow'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <Gift className="w-4 h-4" />
                    <span>Hədiyyələr ({liveGifts.length || 17})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('direct_blue_tick');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'direct_blue_tick'
                        ? 'bg-[#0095F6] text-white'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <BadgeCheck className="w-4 h-4" />
                    <span>Sorğusuz Mavi Tik ({verifiedUsersCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('assign_admins');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'assign_admins'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Admin təyin et ({admins.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('account_moderation');
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      section === 'account_moderation'
                        ? 'bg-rose-600 text-white shadow'
                        : 'bg-rose-500/15 border border-rose-500/35 text-rose-700 dark:text-rose-200 hover:bg-rose-500/25'
                    }`}
                  >
                    <Ban className="w-4 h-4" />
                    <span>
                      Blok, Silmə & Etirazlar
                      {pendingAppealsCount > 0 ? ` (${pendingAppealsCount})` : ''}
                    </span>
                  </button>

                  {isSuperHeadAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('');
                        setFeedbackMsg('');
                        setSection('gemini_ai');
                      }}
                      className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        section === 'gemini_ai'
                          ? 'bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 text-white shadow'
                          : 'bg-indigo-500/15 border border-indigo-500/35 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/25'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Gemini AI</span>
                    </button>
                  )}
                </>
              )}
            </div>

            {section === 'verify_accounts' && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                48 saat ərzində aktiv etmə
              </span>
            )}
          </div>

          {section === 'verify_accounts' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tabular-nums">
                  {(
                    [
                      { id: 'pending', label: 'Gözləyənlər', count: counts.pending },
                      { id: 'approved', label: 'Təsdiqlənənlər', count: counts.approved },
                      { id: 'rejected', label: 'Rədd edilənlər', count: counts.rejected },
                      { id: 'all', label: 'Hamısı', count: counts.all },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setFilterTab(t.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        filterTab === t.id
                          ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {t.label} ({t.count})
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  ŞV və selfi sənədləri sistemdə daimi saxlanılır
                </span>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={verifySearchQuery}
                  onChange={(e) => setVerifySearchQuery(e.target.value)}
                  placeholder="İstifadəçi adı, ad və ya e-poçt ilə ŞV axtar..."
                  className="w-full min-h-[38px] pl-9 pr-9 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-[#0095F6]"
                />
                {verifySearchQuery && (
                  <button
                    type="button"
                    onClick={() => setVerifySearchQuery('')}
                    aria-label="Axtarışı təmizlə"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400">
              {errorMsg}
            </div>
          )}
          {feedbackMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>{feedbackMsg}</span>
            </div>
          )}

          {section === 'verify_accounts' ? (
            filteredRequests.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-10 text-center space-y-2">
                <BadgeCheck className="w-8 h-8 text-zinc-400 mx-auto" />
                <div className="text-sm font-semibold">
                  Bu bölmədə müraciət yoxdur
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  İstifadəçilər Hesab parametrləri &rarr; Hesabı təsdiq et bölməsindən sənəd göndərdikdə burada görünəcək.
                </p>
              </div>
            ) : (
              filteredRequests.map((req) => {
                const isBusy = busyUid === req.uid;
                const isTargetHeadAdmin =
                  req.email.trim().toLowerCase() === VIPAURA_ADMIN_EMAIL;
                const lockedForDelegated = !isHeadAdmin && isTargetHeadAdmin;
                const reviewerLabel = resolveReviewerLabel(req);

                return (
                  <article
                    key={req.uid}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-4"
                  >
                    {/* User Header + SLA Countdown */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          src={req.avatarUrl}
                          name={req.displayName || req.username}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold truncate">
                              {req.displayName}
                            </span>
                            {req.status === 'approved' && (
                              <BadgeCheck className="w-4 h-4 text-[#0095F6] shrink-0" />
                            )}
                            {req.status === 'approved' && reviewerLabel && (
                              <span className="text-[11px] font-semibold text-[#0095F6] truncate max-w-[220px]">
                                · {reviewerLabel}
                              </span>
                            )}
                            {isTargetHeadAdmin && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400">
                                Rəhbər Admin
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                            @{req.username}
                            {req.email ? ` · ${req.email}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="text-right space-y-1 tabular-nums">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                              req.status === 'approved'
                                ? 'bg-[#0095F6]/15 text-[#0095F6]'
                                : req.status === 'rejected'
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {req.status === 'approved'
                              ? 'Mavi tik aktiv'
                              : req.status === 'rejected'
                                ? 'Rədd edilib'
                                : 'Gözləyir'}
                          </span>
                        </div>
                        {(req.status === 'approved' || req.status === 'rejected') &&
                          reviewerLabel && (
                            <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 flex items-center justify-end gap-1">
                              <ShieldCheck className="w-3 h-3 text-[#0095F6] shrink-0" />
                              <span>
                                {req.status === 'approved'
                                  ? 'Təsdiqləyən admin:'
                                  : 'Rədd edən admin:'}{' '}
                                <strong className="font-semibold text-zinc-950 dark:text-zinc-50">
                                  {reviewerLabel}
                                </strong>
                              </span>
                            </div>
                          )}
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center justify-end gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          {req.status === 'pending'
                            ? formatVerificationSlaAz(req.slaDeadlineMs, nowTickMs)
                            : `Göndərildi: ${formatRelativeTimeAz(req.submittedAtMs)}`}
                        </div>
                      </div>
                    </div>

                    {/* 3 KYC Document Previews: ID Front, ID Back, Selfie */}
                    <div className="grid grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            side: 'front' as const,
                            label: '1. Vəsiqə (Ön)',
                            url: req.idFrontUrl,
                          },
                          {
                            side: 'back' as const,
                            label: '2. Vəsiqə (Arxa)',
                            url: req.idBackUrl,
                          },
                          {
                            side: 'selfie' as const,
                            label: '3. Selfi',
                            url: req.selfieUrl,
                          },
                        ] as const
                      ).map((docItem) => (
                        <button
                          key={docItem.side}
                          type="button"
                          onClick={() =>
                            setZoomDoc({ req, activeSide: docItem.side })
                          }
                          className="group text-left space-y-1.5 cursor-pointer"
                        >
                          <div className="relative aspect-[4/3] rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950">
                            <KycDocumentImage
                              collectionName="verificationRequests"
                              userId={req.uid}
                              docKey={docItem.side}
                              fallbackUrl={docItem.url}
                              alt={`${req.username} — ${docItem.label}`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              autoArchiveIfLegacy
                            />
                            <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-md bg-black/65 text-white flex items-center justify-center opacity-85 group-hover:opacity-100">
                              <ZoomIn className="w-3.5 h-3.5" />
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 truncate">
                            {docItem.label}
                          </div>
                        </button>
                      ))}
                    </div>

                    {/* Admin Note + Action Buttons */}
                    {lockedForDelegated ? (
                      <div className="px-3.5 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-2">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>Rəhbər admin hesabına müdaxilə edilə bilməz.</span>
                      </div>
                    ) : (
                      <div className="space-y-2.5 pt-1">
                        <input
                          type="text"
                          value={notesByUid[req.uid] ?? req.adminNote}
                          onChange={(e) =>
                            setNotesByUid((prev) => ({
                              ...prev,
                              [req.uid]: e.target.value,
                            }))
                          }
                          maxLength={300}
                          placeholder="Qeyd və ya rədd səbəbi (istəyə görə)..."
                          className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-[#0095F6]"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          {req.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={() => void handleDecision(req, 'approved')}
                              disabled={isBusy}
                              className="flex-1 min-w-[160px] min-h-[44px] px-4 py-2 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <BadgeCheck className="w-4 h-4" />
                              {isBusy ? 'İcra edilir...' : 'Təsdiqlə (Mavi tik aktiv et)'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleDecision(req, 'rejected')}
                            disabled={isBusy}
                            className="flex-1 min-w-[130px] min-h-[44px] px-4 py-2 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <XCircle className="w-4 h-4" />
                            {req.status === 'approved' ? 'Mavi tiki ləğv et' : 'Rədd et'}
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )
          ) : section === 'business_verify' && canVerify ? (
            <BusinessVerificationAdminTab
              requests={businessRequests}
              adminEmail={adminEmail}
              currentAdminName={currentAdminName}
              currentUserUid={currentUserUid}
              isHeadAdmin={isHeadAdmin}
              nowTickMs={nowTickMs}
              onReviewCompleted={onReviewCompleted}
              onFeedback={setFeedbackMsg}
              onError={setErrorMsg}
            />
          ) : section === 'direct_blue_tick' && isHeadAdmin ? (
            /* HEAD ADMIN ONLY: "Sorğusuz Mavi Tik" Section */
            <div className="space-y-5">
              <div className="rounded-2xl border border-[#0095F6]/30 bg-[#0095F6]/10 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0095F6]">
                  <Crown className="w-4 h-4 shrink-0" />
                  <span>Sorğusuz Mavi Tik — Yalnız Rəhbər Admin ({VIPAURA_ADMIN_EMAIL})</span>
                </div>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  İstənilən qeydiyyatlı istifadəçiyə müraciət və sənəd olmadan birbaşa Mavi tik verə və ya götürə bilərsiniz. Bu bölmə yalnız Rəhbər admində görünür və işləyir.
                </p>
              </div>

              {/* Direct UID Blue Tick Grant/Revoke */}
              <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2.5">
                <label
                  htmlFor="direct-badge-uid"
                  className="block text-xs font-bold text-zinc-700 dark:text-zinc-200"
                >
                  UID ilə birbaşa Mavi tik ver / götür
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="direct-badge-uid"
                    type="text"
                    value={directBadgeUidInput}
                    onChange={(e) => setDirectBadgeUidInput(e.target.value)}
                    placeholder="İstifadəçi UID daxil edin..."
                    className="flex-1 min-w-[200px] min-h-[44px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-[#0095F6]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleDirectBlueTickByUid(true)}
                    disabled={
                      !directBadgeUidInput.trim() ||
                      badgeBusyUid === '__direct_badge__'
                    }
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <BadgeCheck className="w-4 h-4" />
                    {badgeBusyUid === '__direct_badge__'
                      ? 'Yoxlanır...'
                      : 'Mavi tik ver'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDirectBlueTickByUid(false)}
                    disabled={
                      !directBadgeUidInput.trim() ||
                      badgeBusyUid === '__direct_badge__'
                    }
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Götür</span>
                  </button>
                </div>
              </section>

              {/* Search & Direct Blue Tick List */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 tabular-nums">
                    İstifadəçilər ({badgeSearchableUsers.length})
                  </h3>
                  {onRefreshUsers && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshDirectory()}
                      disabled={refreshingUsers}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          refreshingUsers ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Yenilə</span>
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={badgeSearch}
                    onChange={(e) => setBadgeSearch(e.target.value)}
                    placeholder="@istifadəçi adı, ad və ya UID ilə axtar..."
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-[#0095F6]"
                  />
                </div>

                {badgeSearchableUsers.length === 0 ? (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    Axtarışa uyğun qeydiyyatlı istifadəçi tapılmadı.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {badgeSearchableUsers.map((user) => {
                      const isBusy = badgeBusyUid === user.uid;
                      return (
                        <div
                          key={user.uid}
                          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              src={user.avatarUrl}
                              name={user.displayName || user.username}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold truncate">
                                  {user.displayName}
                                </span>
                                {user.isVerifiedBadge && (
                                  <BadgeCheck className="w-4 h-4 text-[#0095F6] shrink-0" />
                                )}
                                {user.isBusinessVerified && (
                                  <BusinessVerifiedBadge
                                    size="sm"
                                    businessName={user.businessName}
                                  />
                                )}
                              </div>
                              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                @{user.username}
                                {user.isBusinessVerified && user.businessName
                                  ? ` · Biznes: ${user.businessName}`
                                  : user.isVerifiedBadge && user.verifiedByName
                                    ? ` · Təsdiqləyən: ${user.verifiedByName}`
                                    : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                            {user.isBusinessVerified ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleDirectBusinessBadge(user, false)
                                }
                                disabled={isBusy}
                                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Biznesi götür
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleDirectBusinessBadge(user, true)
                                }
                                disabled={isBusy}
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-500/90 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Building2 className="w-3.5 h-3.5" />
                                Biznes tik
                              </button>
                            )}

                            {user.isVerifiedBadge ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleDirectBlueTick(user, false)
                                }
                                disabled={isBusy}
                                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                {isBusy ? 'Gözləyin...' : 'Mavi tiki götür'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleDirectBlueTick(user, true)
                                }
                                disabled={isBusy}
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <BadgeCheck className="w-3.5 h-3.5" />
                                {isBusy ? 'Gözləyin...' : 'Mavi tik ver'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          ) : section === 'assign_admins' && isHeadAdmin ? (
            /* HEAD ADMIN ONLY: "Admin təyin et" Section */
            <div className="space-y-5">
              {/* Authority & Isolation Notice */}
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                    <Crown className="w-4 h-4 shrink-0" />
                    <span>Rəhbər Admin Səlahiyyəti ({VIPAURA_ADMIN_EMAIL})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setSection('account_moderation');
                    }}
                    className="min-h-[34px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>
                      Blok, Silmə & Etirazlar
                      {pendingAppealsCount > 0 ? ` (${pendingAppealsCount})` : ''}
                    </span>
                  </button>
                </div>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  İstənilən qeydiyyatlı istifadəçiyə müddətli adminlik və ya Maliyyə yetkisi verə bilərsiniz. Müddət bitdikdə səlahiyyət avtomatik dayandırılır. Admin təyin edildikdə həmin hesaba avtomatik Mavi tik verilir.
                </p>
              </div>

              {/* Admin / Finance Term Plan Selector */}
              <AdminTermSelector
                title="Adminlik və Maliyyə müddətini seçin"
                selectedPlanId={selectedAdminPlanId}
                onChange={setSelectedAdminPlanId}
                accent="amber"
              />

              {/* Active Delegated Admins List */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 tabular-nums">
                    Aktiv Adminlər ({admins.length})
                  </h3>
                </div>

                {admins.length === 0 ? (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 text-xs text-zinc-500 dark:text-zinc-400">
                    Hazırda təyin edilmiş əlavə admin yoxdur.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {admins.map((adm) => {
                      const isBusy = adminBusyUid === adm.uid;
                      const isFinBusy = adminFinanceBusyUid === adm.uid;
                      const finAdm = vaBalanceAdminMap.get(adm.uid);
                      const linkedSeller = sellerByLinkedUid.get(adm.uid);
                      const phoneValue =
                        adminFinancePhoneByUid[adm.uid] !== undefined
                          ? adminFinancePhoneByUid[adm.uid]
                          : finAdm?.displayPhone ||
                            linkedSeller?.displayPhone ||
                            '';
                      const admExpired = isTermExpired(adm.expiresAtMs, nowTickMs);
                      const finExpired = finAdm
                        ? isTermExpired(finAdm.expiresAtMs, nowTickMs)
                        : false;
                      const finSelectedPlan =
                        adminFinancePlanByUid[adm.uid] || selectedAdminPlanId;
                      return (
                        <div
                          key={adm.uid}
                          className={`rounded-xl border p-3 space-y-2.5 ${
                            admExpired
                              ? 'border-rose-500/40 bg-rose-500/5'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar
                                src={adm.avatarUrl}
                                name={adm.displayName || adm.username}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-bold truncate">
                                    {adm.displayName}
                                  </span>
                                  {adm.planLabel && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 tabular-nums">
                                      {adm.planLabel}
                                      {adm.planPriceAzn
                                        ? ` · ${formatAdminPlanPriceAzn(adm.planPriceAzn)}`
                                        : ''}
                                    </span>
                                  )}
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded tabular-nums inline-flex items-center gap-1 ${
                                      admExpired
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                    }`}
                                  >
                                    <Clock className="w-3 h-3" />
                                    {formatRemainingTermAz(adm.expiresAtMs, nowTickMs)}
                                  </span>
                                  {finAdm && (
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded tabular-nums ${
                                        finExpired
                                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                      }`}
                                    >
                                      Maliyyə: {formatRemainingTermAz(finAdm.expiresAtMs, nowTickMs)}
                                    </span>
                                  )}
                                  {finAdm && (() => {
                                    const q = getVaQuotaStatus(finAdm);
                                    if (!q.hasQuota) return null;
                                    return (
                                      <span
                                        className={`text-[10px] font-bold px-2 py-0.5 rounded tabular-nums ${
                                          q.exhausted
                                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                            : 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                                        }`}
                                      >
                                        Satış: {formatAdminPlanPriceAzn(q.usedSalesAzn)} / {formatAdminPlanPriceAzn(q.maxSalesAzn)}
                                      </span>
                                    );
                                  })()}
                                </div>
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                                  @{adm.username} · Təyin edilib: {formatRelativeTimeAz(adm.createdAtMs)}
                                  {adm.expiresAtMs && adm.expiresAtMs > 0
                                    ? ` · Bitmə: ${formatExpiryDateAz(adm.expiresAtMs)}`
                                    : ''}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleRenewAdminFromList(adm)}
                                disabled={isBusy}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200 disabled:opacity-50 text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                Müddəti yenilə
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRevokeAdmin(adm.uid, adm.username)
                                }
                                disabled={isBusy}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                              >
                                <UserMinus className="w-4 h-4" />
                                {isBusy ? 'Gözləyin...' : 'Adminliyi götür'}
                              </button>
                            </div>
                          </div>

                          {/* Maliyyə yetkisi + müddət + WhatsApp redirect phone */}
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
                            <input
                              type="tel"
                              maxLength={32}
                              value={phoneValue}
                              onChange={(e) =>
                                setAdminFinancePhoneByUid((prev) => ({
                                  ...prev,
                                  [adm.uid]: e.target.value,
                                }))
                              }
                              placeholder="Əlaqə / WhatsApp nömrəsi (məs: 070 502 25 03)"
                              className="flex-1 min-w-[160px] min-h-[36px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-emerald-500 tabular-nums"
                            />
                            <AdminTermInlineSelect
                              ariaLabel="Maliyyə müddəti"
                              value={finSelectedPlan}
                              onChange={(nextPlan) =>
                                setAdminFinancePlanByUid((prev) => ({
                                  ...prev,
                                  [adm.uid]: nextPlan,
                                }))
                              }
                            />
                            {finAdm ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isFinBusy}
                                  onClick={() =>
                                    void handleGrantFinanceFromAdminTab({
                                      uid: adm.uid,
                                      username: adm.username,
                                      displayName: adm.displayName,
                                      avatarUrl: adm.avatarUrl,
                                    })
                                  }
                                  className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                                >
                                  {isFinBusy ? '...' : 'Yenilə'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isFinBusy}
                                  onClick={() =>
                                    void handleRevokeFinanceFromAdminTab(
                                      adm.uid,
                                      adm.username
                                    )
                                  }
                                  className="min-h-[36px] px-3 rounded-xl border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 disabled:opacity-50 text-xs font-bold whitespace-nowrap cursor-pointer"
                                >
                                  Maliyyəni götür
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isFinBusy}
                                onClick={() =>
                                  void handleGrantFinanceFromAdminTab({
                                    uid: adm.uid,
                                    username: adm.username,
                                    displayName: adm.displayName,
                                    avatarUrl: adm.avatarUrl,
                                  })
                                }
                                className="min-h-[36px] px-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-amber-500 hover:opacity-95 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                              >
                                <Wallet className="w-3.5 h-3.5" />
                                {isFinBusy ? '...' : 'Maliyyə yetkisi ver'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Direct UID Grant Fallback */}
              <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2.5">
                <label
                  htmlFor="direct-admin-uid"
                  className="block text-xs font-bold text-zinc-700 dark:text-zinc-200"
                >
                  UID ilə birbaşa admin təyin et
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="direct-admin-uid"
                    type="text"
                    value={directUidInput}
                    onChange={(e) => setDirectUidInput(e.target.value)}
                    placeholder="İstifadəçi UID daxil edin..."
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => void handleGrantByDirectUid()}
                    disabled={
                      !directUidInput.trim() || adminBusyUid === '__direct__'
                    }
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    {adminBusyUid === '__direct__' ? 'Yoxlanır...' : 'Təyin et'}
                  </button>
                </div>
              </section>

              {/* Search & Assign From Registered Users */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    İstifadəçilər siyahısı
                  </h3>
                  {onRefreshUsers && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshDirectory()}
                      disabled={refreshingUsers}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          refreshingUsers ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Yenilə</span>
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="@istifadəçi adı, ad və ya UID ilə axtar..."
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-[#0095F6]"
                  />
                </div>

                {searchableUsers.length === 0 ? (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    Axtarışa uyğun qeydiyyatlı istifadəçi tapılmadı.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {searchableUsers.map((user) => {
                      const alreadyAdmin = adminUidSet.has(user.uid);
                      const finAdm = vaBalanceAdminMap.get(user.uid);
                      const linkedSeller = sellerByLinkedUid.get(user.uid);
                      const isBusy = adminBusyUid === user.uid;
                      const isFinBusy = adminFinanceBusyUid === user.uid;
                      const phoneValue =
                        adminFinancePhoneByUid[user.uid] !== undefined
                          ? adminFinancePhoneByUid[user.uid]
                          : finAdm?.displayPhone ||
                            linkedSeller?.displayPhone ||
                            '';
                      return (
                        <div
                          key={user.uid}
                          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar
                                src={user.avatarUrl}
                                name={user.displayName || user.username}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-semibold truncate">
                                    {user.displayName}
                                  </span>
                                  {user.isVerifiedBadge && (
                                    <BadgeCheck className="w-3.5 h-3.5 text-[#0095F6] shrink-0" />
                                  )}
                                  {finAdm && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                                      Maliyyə
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                  @{user.username}
                                </div>
                              </div>
                            </div>

                            {alreadyAdmin ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRevokeAdmin(user.uid, user.username)
                                }
                                disabled={isBusy}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                              >
                                <UserMinus className="w-4 h-4" />
                                {isBusy ? 'Gözləyin...' : 'Adminliyi götür'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleGrantAdmin(user)}
                                disabled={isBusy}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                              >
                                <UserPlus className="w-4 h-4" />
                                {isBusy ? 'Gözləyin...' : 'Admin təyin et'}
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/80">
                            <input
                              type="tel"
                              maxLength={32}
                              value={phoneValue}
                              onChange={(e) =>
                                setAdminFinancePhoneByUid((prev) => ({
                                  ...prev,
                                  [user.uid]: e.target.value,
                                }))
                              }
                              placeholder="Əlaqə / WhatsApp nömrəsi (070 502 25 03)"
                              className="flex-1 min-w-[155px] min-h-[36px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:border-emerald-500 tabular-nums"
                            />
                            <AdminTermInlineSelect
                              ariaLabel="Maliyyə müddəti"
                              value={
                                adminFinancePlanByUid[user.uid] ||
                                selectedAdminPlanId
                              }
                              onChange={(nextPlan) =>
                                setAdminFinancePlanByUid((prev) => ({
                                  ...prev,
                                  [user.uid]: nextPlan,
                                }))
                              }
                            />
                            {finAdm ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isFinBusy}
                                  onClick={() =>
                                    void handleGrantFinanceFromAdminTab({
                                      uid: user.uid,
                                      username: user.username,
                                      displayName: user.displayName,
                                      avatarUrl: user.avatarUrl,
                                    })
                                  }
                                  className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer"
                                >
                                  {isFinBusy ? '...' : 'Yenilə'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isFinBusy}
                                  onClick={() =>
                                    void handleRevokeFinanceFromAdminTab(
                                      user.uid,
                                      user.username
                                    )
                                  }
                                  className="min-h-[36px] px-2.5 rounded-xl border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 disabled:opacity-50 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                                >
                                  Maliyyəni götür
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isFinBusy}
                                onClick={() =>
                                  void handleGrantFinanceFromAdminTab({
                                    uid: user.uid,
                                    username: user.username,
                                    displayName: user.displayName,
                                    avatarUrl: user.avatarUrl,
                                  })
                                }
                                className="min-h-[36px] px-3 rounded-xl bg-gradient-to-r from-violet-600 to-amber-500 hover:opacity-95 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Wallet className="w-3.5 h-3.5" />
                                {isFinBusy ? '...' : 'Maliyyə yetkisi ver'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          ) : null}

          {section === 'account_moderation' && isHeadAdmin && (
            <AccountModerationAdminPanel
              headAdminUid={currentUserUid}
              headAdminName={currentAdminName || adminEmail || 'Rəhbər Admin'}
              creators={creators}
              admins={admins}
              vaBalanceAdmins={vaBalanceAdmins}
              appeals={accountAppeals}
              onRefreshUsers={onRefreshUsers}
              onReviewCompleted={onReviewCompleted}
              onFeedback={setFeedbackMsg}
              onError={setErrorMsg}
            />
          )}

          {section === 'va_pricing' && isHeadAdmin && (
            <VaPricingAdminPanel
              headAdminUid={currentUserUid}
              headAdminEmail={adminEmail}
              vaPackages={vaPackages}
              vaPricingSettings={vaPricingSettings}
              onFeedback={setFeedbackMsg}
              onError={setErrorMsg}
            />
          )}

          {section === 'va_delegation' && isHeadAdmin && (
            <VaDelegationPanel
              headAdminUid={currentUserUid}
              headAdminEmail={adminEmail}
              creators={creators}
              vaBalanceAdmins={vaBalanceAdmins}
              vaTopupSellers={vaTopupSellers}
              onRefreshUsers={onRefreshUsers}
              onFeedback={setFeedbackMsg}
              onError={setErrorMsg}
            />
          )}

          {section === 'va_finance' && isHeadAdmin && (
            <VaFinancePanel
              headAdminUid={currentUserUid}
              logs={vaFinanceLogs}
              onFeedback={setFeedbackMsg}
              onError={setErrorMsg}
            />
          )}

          {section === 'va_balance' && canManageVa && (
            <div className="space-y-4">
              {/* Lookup by exact Wallet ID (VA-XXX-YYY-ZZZ) or UID */}
              <section className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-violet-950/90 via-zinc-950 to-amber-950/40 p-4 text-white space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={VA_COIN_LOGO_URL}
                      alt="VA Coin"
                      className="w-10 h-10 rounded-full object-cover ring-2 ring-amber-400/80 bg-black shrink-0"
                    />
                    <div>
                      <h3 className="text-sm font-extrabold text-amber-200 flex items-center gap-1.5">
                        <Wallet className="w-4 h-4" />
                        {isHeadAdmin
                          ? 'VA Balans Artırma Paneli (Baş Admin)'
                          : `VA Balans Artırma Paneli${vaAdminLabel ? ` — ${vaAdminLabel}` : ''}`}
                      </h3>
                      <p className="text-[11px] text-zinc-300">
                        {isHeadAdmin
                          ? 'Kaşlok İD (məs: VA-777-765-ALH) və ya @istifadəçi adı ilə axtarıb VA artırın. Hər əməliyyat Maliyyə / Açot bölməsinə düşür.'
                          : 'Artırdığınız hər bir VA məbləği avtomatik olaraq Baş Adminin Maliyyə / Açot sistemində sizin adınızla qeydə alınır.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isHeadAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => setSection('va_delegation')}
                          className="min-h-[36px] px-2.5 rounded-xl bg-violet-500/25 hover:bg-violet-500/40 border border-violet-400/35 text-violet-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Yetki ver</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSection('va_finance')}
                          className="min-h-[36px] px-2.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/35 text-emerald-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ReceiptText className="w-3.5 h-3.5" />
                          <span>Açot</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void loadVaWallets()}
                      disabled={vaLoading}
                      className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${vaLoading ? 'animate-spin' : ''}`} />
                      <span>Yenilə</span>
                    </button>
                  </div>
                </div>

                {myQuota?.hasQuota && (
                  <div
                    className={`rounded-xl border p-3 space-y-2 ${
                      myQuota.exhausted
                        ? 'border-rose-500/50 bg-rose-950/50'
                        : 'border-emerald-400/35 bg-black/45'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold tabular-nums">
                      <span className={myQuota.exhausted ? 'text-rose-300' : 'text-emerald-300'}>
                        {myQuota.exhausted
                          ? 'Satış limitiniz dolub — artıq VA vura bilməzsiniz'
                          : `Qalan satış limitiniz: ${formatAdminPlanPriceAzn(myQuota.remainingAzn)} (${formatVaAmount(myQuota.remainingVa)} VA)`}
                      </span>
                      <span className="text-[11px] text-zinc-300">
                        İstifadə: {formatAdminPlanPriceAzn(myQuota.usedSalesAzn)} / {formatAdminPlanPriceAzn(myQuota.maxSalesAzn)} ({formatVaAmount(myQuota.usedSalesVa)} / {formatVaAmount(myQuota.maxSalesVa)} VA)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          myQuota.exhausted
                            ? 'bg-rose-500'
                            : myQuota.percentUsed >= 80
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                        }`}
                        style={{ width: `${myQuota.percentUsed}%` }}
                      />
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleLookupVaWallet(e)}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={vaLookupInput}
                    onChange={(e) => setVaLookupInput(e.target.value)}
                    placeholder="Kaşlok İD daxil et (məs: VA-777-765-ALH)..."
                    className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-black/60 border border-amber-400/35 text-xs font-mono text-amber-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    disabled={vaLoading || !vaLookupInput.trim()}
                    className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-extrabold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    Kaşlok tap
                  </button>
                </form>

                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={vaSearch}
                    onChange={(e) => setVaSearch(e.target.value)}
                    placeholder="Siyahıda axtar: Kaşlok İD, @username, ad..."
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-black/45 border border-zinc-800 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60"
                  />
                </div>
              </section>

              {/* Wallet List */}
              <div className="space-y-3">
                {vaLoading && filteredVaWallets.length === 0 ? (
                  <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center text-xs text-zinc-500">
                    VA kaşloklar yüklənir...
                  </div>
                ) : filteredVaWallets.length === 0 ? (
                  <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center text-xs text-zinc-500">
                    Uyğun VA kaşlok tapılmadı.
                  </div>
                ) : (
                  filteredVaWallets.map((w) => {
                    const busy = vaBusyUid === w.uid;
                    const { lastTopup, lastDeduct } = resolveWalletLastEvents(
                      w,
                      [],
                      vaFinanceLogs
                    );
                    return (
                      <div
                        key={w.uid}
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar
                              src={w.avatarUrl}
                              name={w.displayName}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate">
                                {w.displayName}{' '}
                                <span className="text-xs font-medium text-zinc-500">
                                  @{w.username}
                                </span>
                              </div>
                              <div className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400 truncate">
                                {w.walletId}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setVaHistoryWallet(w)}
                              className="min-h-[34px] px-2.5 rounded-xl border border-violet-500/35 bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" />
                              <span>Tarixçə</span>
                            </button>
                            <div className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 border border-amber-500/40 px-3 py-1.5 tabular-nums">
                              <img
                                src={VA_COIN_LOGO_URL}
                                alt="VA"
                                className="w-5 h-5 rounded-full object-cover ring-1 ring-amber-400/70"
                              />
                              <span className="text-sm font-black text-amber-300">
                                {formatVaAmount(w.balance)} VA
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Last VA Buy / Sell compact summary strip */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] tabular-nums">
                          <div className="rounded-xl border border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-950/25 px-2.5 py-1.5 flex flex-col gap-0.5">
                            <span className="font-bold text-emerald-700 dark:text-emerald-300">
                              Son VA alışı:{' '}
                              {lastTopup ? (
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  +{formatVaAmount(lastTopup.amount)} VA ·{' '}
                                  {formatVaDateTimeAz(lastTopup.atMs)}
                                </span>
                              ) : (
                                <span className="font-normal text-zinc-500 dark:text-zinc-400">
                                  yoxdur
                                </span>
                              )}
                            </span>
                            {lastTopup && (
                              <span className="text-[10px] font-semibold text-emerald-700/90 dark:text-emerald-300/90 truncate">
                                Verən admin: {lastTopup.adminName}
                                {lastTopup.adminUsername
                                  ? ` (@${lastTopup.adminUsername})`
                                  : ''}
                              </span>
                            )}
                          </div>

                          <div className="rounded-xl border border-rose-500/25 bg-rose-50/70 dark:bg-rose-950/25 px-2.5 py-1.5 flex flex-col gap-0.5">
                            <span className="font-bold text-rose-700 dark:text-rose-300">
                              Son VA satışı:{' '}
                              {lastDeduct ? (
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  -{formatVaAmount(lastDeduct.amount)} VA ·{' '}
                                  {formatVaDateTimeAz(lastDeduct.atMs)}
                                </span>
                              ) : (
                                <span className="font-normal text-zinc-500 dark:text-zinc-400">
                                  yoxdur
                                </span>
                              )}
                            </span>
                            {lastDeduct && (
                              <span className="text-[10px] font-semibold text-rose-700/90 dark:text-rose-300/90 truncate">
                                İcra edən admin: {lastDeduct.adminName}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Quick package top-up buttons */}
                        <div className="flex flex-wrap gap-1.5">
                          {VA_PACKAGES.filter((p) =>
                            [50, 100, 200, 300, 400, 600, 1000, 1150].includes(
                              p.coins
                            )
                          ).map((pkg) => {
                            const exceedsQuota =
                              Boolean(myQuota?.hasQuota) &&
                              (pkg.coins > (myQuota?.remainingVa ?? Infinity) ||
                                pkg.priceAzn > (myQuota?.remainingAzn ?? Infinity));
                            return (
                              <button
                                key={pkg.id}
                                type="button"
                                disabled={busy || exceedsQuota}
                                title={
                                  exceedsQuota
                                    ? `Satış limitinizi aşır (qalan: ${formatVaAmount(myQuota?.remainingVa ?? 0)} VA)`
                                    : undefined
                                }
                                onClick={() =>
                                  void handleAdjustVa(w, 'topup', pkg.coins)
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] font-bold tabular-nums disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                              >
                                +{formatVaAmount(pkg.coins)} VA
                              </button>
                            );
                          })}
                        </div>

                        {/* Custom amount + note + top-up/deduct */}
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="number"
                            min={1}
                            max={
                              myQuota?.hasQuota
                                ? Math.max(1, myQuota.remainingVa)
                                : 10000000
                            }
                            disabled={Boolean(myQuota?.hasQuota && myQuota.exhausted)}
                            value={vaAmountByUid[w.uid] || ''}
                            onChange={(e) =>
                              setVaAmountByUid((prev) => ({
                                ...prev,
                                [w.uid]: e.target.value,
                              }))
                            }
                            placeholder={
                              myQuota?.hasQuota && myQuota.exhausted
                                ? 'Limit dolub'
                                : 'Xüsusi VA miqdarı...'
                            }
                            className="sm:w-36 min-h-[40px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-semibold tabular-nums focus:outline-none focus:border-amber-500 disabled:opacity-50"
                          />
                          <input
                            type="text"
                            maxLength={200}
                            value={vaNoteByUid[w.uid] || ''}
                            onChange={(e) =>
                              setVaNoteByUid((prev) => ({
                                ...prev,
                                [w.uid]: e.target.value,
                              }))
                            }
                            placeholder="Qeyd (məs: WhatsApp ödəniş)..."
                            className="flex-1 min-h-[40px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
                          />
                          <div className="flex gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={
                                busy ||
                                Boolean(myQuota?.hasQuota && myQuota.exhausted)
                              }
                              onClick={() => void handleAdjustVa(w, 'topup')}
                              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{busy ? '...' : 'Artır'}</span>
                            </button>
                            {(() => {
                              const sellerUid = (
                                lastTopup?.adminUid ||
                                w.lastTopupAdminUid ||
                                ''
                              ).trim();
                              const sellerName =
                                lastTopup?.adminName ||
                                w.lastTopupAdminName ||
                                'satıcı admin';
                              const sellerStillExists =
                                Boolean(sellerUid) &&
                                vaBalanceAdmins.some((a) => a.uid === sellerUid);
                              const canCashout = !sellerUid
                                ? isHeadAdmin
                                : sellerUid === currentUserUid ||
                                  (isHeadAdmin && !sellerStillExists);

                              if (canCashout) {
                                return (
                                  <button
                                    type="button"
                                    disabled={busy || w.balance <= 0}
                                    onClick={() => void handleAdjustVa(w, 'deduct')}
                                    className="min-h-[40px] px-3 rounded-xl bg-rose-600/90 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                    <span>Nağdlaşdır</span>
                                  </button>
                                );
                              }

                              if (sellerUid) {
                                return (
                                  <div
                                    title={`Nağdlaşdırmanı yalnız ${sellerName} edə bilər`}
                                    className="min-h-[40px] px-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-bold inline-flex items-center gap-1 max-w-[190px]"
                                  >
                                    <Lock className="w-3 h-3 shrink-0" />
                                    <span className="truncate">
                                      Nağdlaşdırma yalnız: {sellerName}
                                    </span>
                                  </div>
                                );
                              }

                              return null;
                            })()}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {section === 'live_gifts' && isHeadAdmin && (
            <LiveGiftsAdminPanel
              gifts={liveGifts}
              onFeedback={setFeedbackMsg}
              onError={setErrorMsg}
            />
          )}

          {section === 'gemini_ai' && isSuperHeadAdmin && (
            <HeadAdminGeminiStudio
              adminEmail={adminEmail}
              isHeadAdmin={isHeadAdmin}
              appConfig={appConfig}
              onFeedback={setFeedbackMsg}
              onError={setErrorMsg}
            />
          )}
        </div>
      </div>

      {/* Document Lightbox Zoom Modal */}
      {zoomDoc && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomDoc(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2 text-white">
              <div className="text-sm font-semibold truncate">
                @{zoomDoc.req.username} —{' '}
                {zoomDoc.activeSide === 'front'
                  ? 'Şəxsiyyət vəsiqəsi (Ön tərəf)'
                  : zoomDoc.activeSide === 'back'
                    ? 'Şəxsiyyət vəsiqəsi (Arxa tərəf)'
                    : 'Selfi'}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {resolvedZoomDocSrc && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadKycDocument(
                        resolvedZoomDocSrc,
                        `${zoomDoc.req.username}_${zoomDoc.activeSide}.jpg`
                      )
                    }
                    aria-label="Sənədi yüklə"
                    title="Sənədi yüklə"
                    className="h-9 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span className="hidden sm:inline">Yüklə</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setZoomDoc(null);
                    setResolvedZoomDocSrc('');
                  }}
                  aria-label="Bağla"
                  className="w-9 h-9 rounded-lg hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-black flex items-center justify-center overflow-auto p-3 min-h-[260px]">
              <KycDocumentImage
                collectionName="verificationRequests"
                userId={zoomDoc.req.uid}
                docKey={zoomDoc.activeSide}
                fallbackUrl={
                  zoomDoc.activeSide === 'front'
                    ? zoomDoc.req.idFrontUrl
                    : zoomDoc.activeSide === 'back'
                      ? zoomDoc.req.idBackUrl
                      : zoomDoc.req.selfieUrl
                }
                alt="Təsdiq sənədi"
                className="max-h-[65vh] w-auto object-contain rounded-lg"
                autoArchiveIfLegacy
                onResolvedSrc={setResolvedZoomDocSrc}
              />
            </div>

            <div className="p-3 border-t border-zinc-800 grid grid-cols-3 gap-2">
              {(
                [
                  { side: 'front' as const, label: 'Vəsiqə (Ön)' },
                  { side: 'back' as const, label: 'Vəsiqə (Arxa)' },
                  { side: 'selfie' as const, label: 'Selfi' },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.side}
                  type="button"
                  onClick={() => {
                    setResolvedZoomDocSrc('');
                    setZoomDoc((prev) =>
                      prev ? { ...prev, activeSide: tabItem.side } : null
                    );
                  }}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer ${
                    zoomDoc.activeSide === tabItem.side
                      ? 'bg-[#0095F6] text-white'
                      : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* User VA History Modal */}
      {vaHistoryWallet && (
        <div
          className="fixed inset-0 z-[65] bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVaHistoryWallet(null);
          }}
        >
          <div className="w-full sm:max-w-xl max-h-[88dvh] bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 rounded-t-3xl sm:rounded-3xl border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar
                  src={vaHistoryWallet.avatarUrl}
                  name={vaHistoryWallet.displayName}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-sm font-extrabold flex items-center gap-1.5 truncate">
                    <History className="w-4 h-4 text-violet-500 shrink-0" />
                    <span className="truncate">
                      VA Tarixçə — @{vaHistoryWallet.username}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400 flex items-center gap-2">
                    <span>{vaHistoryWallet.walletId}</span>
                    <span className="text-zinc-500 dark:text-zinc-400 font-sans font-bold tabular-nums">
                      Balans: {formatVaAmount(vaHistoryWallet.balance)} VA
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVaHistoryWallet(null)}
                aria-label="Bağla"
                className="w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <VaHistoryPanel
                wallet={vaHistoryWallet}
                transactions={vaHistoryTxs}
                financeLogs={vaFinanceLogs}
                loading={vaHistoryLoading}
                errorMsg={vaHistoryError}
                tone="adaptive"
                emptyText="Bu istifadəçinin hələ VA əməliyyatı yoxdur."
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
