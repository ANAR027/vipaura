import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BadgeCheck,
  Briefcase,
  Building2,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Info,
  Link2,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  Music2,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  SUPPORTED_LANGUAGES,
  useAppLanguage,
} from '../lib/businessLocale';
import {
  DM_NON_FOLLOWER_LIMIT_PRESETS,
  DM_PRIVACY_OPTIONS,
  getDmAllowedUsers,
  getDmNonFollowerLimit,
  getDmPrivacy,
  getDmPrivacyLabel,
  MAX_DM_ALLOWED_USERS,
  type DmPrivacyOption,
} from '../lib/dmPrivacy';
import { sendEmailSignInLink } from '../lib/emailLinkAuth';
import {
  fetchUserPrivateInfo,
  updateUserPrivateInfo,
  uploadMediaFile,
} from '../lib/forsajService';
import {
  ADMIN_TERMS_ERROR_AZ,
  BLUEPRINT_LIMITS,
  canWriteAdminTermsInProfile,
  clampString,
  findProfileAdminTermField,
  formatRelativeTimeAz,
  formatUsernameCooldownErrorAz,
  getUsernameChangeCooldown,
  normalizeUsernameInput,
  USERNAME_CHANGE_COOLDOWN_DAYS,
  validateUsernameInput,
} from '../lib/validation';
import {
  formatVerificationSlaAz,
  submitVerificationRequest,
  subscribeMyVerificationRequest,
} from '../lib/verificationService';
import {
  makeKycVaultMarkerUrl,
  saveKycDocumentToVault,
} from '../lib/kycDocumentVault';
import { useVaBalanceVisibility } from '../hooks/useVaBalanceVisibility';
import { formatVaAmount, VA_COIN_LOGO_URL } from '../lib/vaWallet';
import type {
  Post,
  UserModerationState,
  UserPrivateInfo,
  UserProfile,
  VaWallet,
  VerificationRequest,
} from '../types';
import { BusinessVerificationPanel } from './BusinessVerificationPanel';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import { KycDocumentImage } from './KycDocumentImage';
import { MediaRenderer, UserAvatar } from './MediaRenderer';
import { SpamRulesContent } from './SpamRulesContent';

export type EditSubView =
  | 'main'
  | 'avatar'
  | 'links'
  | 'music'
  | 'gender'
  | 'reorder'
  | 'professional'
  | 'private'
  | 'privacy'
  | 'verified'
  | 'spamRules';

export interface ProfileSavePayload {
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  website: string;
  pronouns: string;
  extraLinks: string[];
  musicBanner: string;
  aiLabeled: boolean;
  accountCategory: string;
  postOrder: string[];
  showFollowers?: boolean;
  showFollowing?: boolean;
  isPrivateAccount?: boolean;
}

interface EditProfileSheetProps {
  profile: UserProfile;
  creators?: UserProfile[];
  userPosts: Post[];
  userEmail?: string;
  initialSubView?: EditSubView;
  isAdmin?: boolean;
  pendingVerificationsCount?: number;
  moderationState?: UserModerationState | null;
  onOpenAdminPanel?: () => void;
  onClose: () => void;
  onSaveProfile: (updates: ProfileSavePayload) => Promise<void>;
  onUpdateFollowPrivacy?: (privacy: {
    showFollowers?: boolean;
    showFollowing?: boolean;
    isPrivateAccount?: boolean;
    dmPrivacy?: DmPrivacyOption;
    dmNonFollowerLimit?: number;
    dmAllowedUsers?: string[];
  }) => Promise<void>;
  onOpenBannerEditor?: () => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
  onSignOut?: () => void;
  vaWallet?: VaWallet | null;
  onOpenVaWallet?: () => void;
  onOpenVaCashout?: () => void;
}

const PRONOUN_SUGGESTIONS = ['O / Onlar', 'Bəy', 'Xanım', 'Biz'];

const GENDER_OPTIONS = [
  'Kişi',
  'Qadın',
  'Fərdi',
  'Deməməyi seçirəm',
];

function formatProfileSaveErrorAz(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : 'Profil yadda saxlanıla bilmədi.';
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: string };
      const inner = String(parsed.error || '').toLowerCase();
      if (
        inner.includes('missing or insufficient permissions') ||
        inner.includes('permission-denied')
      ) {
        return 'Dəyişikliklər yadda saxlanıla bilmədi: icazə verilmədi. Bioqrafiya/ad sahələrində qorunan sözləri (Admin, Adminka, Rəhbər, Moderator) və ya 14 günlük istifadəçi adı dəyişmə limitini yoxlayın.';
      }
      if (inner.includes('offline') || inner.includes('unavailable')) {
        return 'İnternet bağlantısı zəifdir. Yenidən cəhd edin.';
      }
    } catch {
      // fall through
    }
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied')
  ) {
    return 'Dəyişikliklər yadda saxlanıla bilmədi: icazə verilmədi. Bioqrafiya/ad sahələrində qorunan sözləri (Admin, Adminka, Rəhbər, Moderator) və ya 14 günlük istifadəçi adı dəyişmə limitini yoxlayın.';
  }
  return trimmed || 'Profil yadda saxlanıla bilmədi.';
}

const PROFESSIONAL_CATEGORIES = [
  'Rəqəmsal yaradıcı',
  'Fotoqraf',
  'Video yaradıcı',
  'Musiqiçi / Qrup',
  'Bloqer',
  'Mağaza / Brend',
  'Rəssam',
  'İdmançı',
];

const PRESET_MUSIC_TRACKS = [
  'Üzeyir Hacıbəyov — Cəngi',
  'Rəşid Behbudov — Bakı haqqında mahnı',
  'Aygün Kazımova — Gecələr',
  'Miri Yusif — Ağ Təyyarə',
  'Lo-Fi Baku Night Drive',
  'Caspian Sunset Ambient',
];

function makeAvatarSvgDataUrl(bg1: string, bg2: string, fg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><circle cx="50" cy="39" r="16" fill="${fg}"/><path d="M22 86c4-18 16-26 28-26s24 8 28 26z" fill="${fg}"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const PRESET_AVATARS = [
  {
    id: 'indigo',
    label: 'VipAura Gecə',
    url: makeAvatarSvgDataUrl('#1e1b4b', '#312e81', '#818cf8'),
  },
  {
    id: 'rose',
    label: 'Qızıl Gül',
    url: makeAvatarSvgDataUrl('#881337', '#e11d48', '#ffe4e6'),
  },
  {
    id: 'sky',
    label: 'Xəzər Mavi',
    url: makeAvatarSvgDataUrl('#0c4a6e', '#0284c7', '#e0f2fe'),
  },
  {
    id: 'emerald',
    label: 'Zümrüd',
    url: makeAvatarSvgDataUrl('#064e3b', '#059669', '#d1fae5'),
  },
  {
    id: 'amber',
    label: 'Qızıl Saat',
    url: makeAvatarSvgDataUrl('#78350f', '#d97706', '#fef3c7'),
  },
  {
    id: 'mono',
    label: 'Minimal',
    url: makeAvatarSvgDataUrl('#18181b', '#3f3f46', '#f4f4f5'),
  },
];

function parseLinkEntry(raw: string): { title: string; url: string } {
  const idx = raw.indexOf('|');
  if (idx > 0) {
    return { title: raw.slice(0, idx), url: raw.slice(idx + 1) };
  }
  return { title: '', url: raw };
}

function formatLinkEntry(title: string, url: string): string {
  const cleanUrl = clampString(url, 150);
  if (!cleanUrl) return '';
  const cleanTitle = clampString(title.replace(/\|/g, ''), 45);
  return cleanTitle ? `${cleanTitle}|${cleanUrl}` : cleanUrl;
}

export function EditProfileSheet({
  profile,
  creators = [],
  userPosts,
  userEmail = '',
  initialSubView = 'main',
  isAdmin = false,
  pendingVerificationsCount = 0,
  moderationState = null,
  onOpenAdminPanel,
  onClose,
  onSaveProfile,
  onUpdateFollowPrivacy,
  onOpenBannerEditor,
  isDark = false,
  onToggleTheme,
  onSignOut,
  vaWallet = null,
  onOpenVaWallet,
  onOpenVaCashout,
}: EditProfileSheetProps) {
  const [subView, setSubView] = useState<EditSubView>(initialSubView);
  const [appLang, setAppLang] = useAppLanguage();
  const [walletCopied, setWalletCopied] = useState(false);
  const { balanceHidden, toggleBalanceHidden } = useVaBalanceVisibility();

  // Public profile state
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [username, setUsername] = useState(profile.username || '');
  const [pronouns, setPronouns] = useState(profile.pronouns || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl || '');
  const [website, setWebsite] = useState(profile.website || '');
  const [extraLinks, setExtraLinks] = useState<string[]>(
    profile.extraLinks || []
  );
  const [musicBanner, setMusicBanner] = useState(profile.musicBanner || '');
  const [aiLabeled, setAiLabeled] = useState(Boolean(profile.aiLabeled));
  const [accountCategory, setAccountCategory] = useState(
    profile.accountCategory || ''
  );
  const [postOrder, setPostOrder] = useState<string[]>(
    profile.postOrder || []
  );
  const [showFollowers, setShowFollowers] = useState<boolean>(
    profile.showFollowers !== false
  );
  const [showFollowing, setShowFollowing] = useState<boolean>(
    profile.showFollowing !== false
  );
  const [isPrivateAccount, setIsPrivateAccount] = useState<boolean>(
    Boolean(profile.isPrivateAccount)
  );
  const [dmPrivacy, setDmPrivacy] = useState<DmPrivacyOption>(() =>
    getDmPrivacy(profile)
  );
  const [dmNonFollowerLimit, setDmNonFollowerLimit] = useState<number>(() =>
    getDmNonFollowerLimit(profile)
  );
  const [dmAllowedUsers, setDmAllowedUsers] = useState<string[]>(() =>
    getDmAllowedUsers(profile)
  );
  const [dmAllowSearch, setDmAllowSearch] = useState('');
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [privacyStatusMsg, setPrivacyStatusMsg] = useState('');

  // Blue Tick KYC verification state
  const [verifyMode, setVerifyMode] = useState<'personal' | 'business'>(
    'personal'
  );
  const [verificationReq, setVerificationReq] =
    useState<VerificationRequest | null>(null);
  const [idFrontUrl, setIdFrontUrl] = useState('');
  const [idBackUrl, setIdBackUrl] = useState('');
  const [selfieUrl, setSelfieUrl] = useState('');
  const [uploadingKycField, setUploadingKycField] = useState<
    'front' | 'back' | 'selfie' | null
  >(null);
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState('');
  const [selfieCamOpen, setSelfieCamOpen] = useState(false);
  const [selfieCamError, setSelfieCamError] = useState('');
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const idFrontInputRef = useRef<HTMLInputElement | null>(null);
  const idBackInputRef = useRef<HTMLInputElement | null>(null);
  const selfieFileInputRef = useRef<HTMLInputElement | null>(null);
  const selfieVideoRef = useRef<HTMLVideoElement | null>(null);
  const selfieStreamRef = useRef<MediaStream | null>(null);

  // Private info state (stored in users/{uid}/private/info)
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo>({
    email: userEmail,
    phone: '',
    birthDate: '',
    gender: '',
  });
  const [privateLoaded, setPrivateLoaded] = useState(false);
  const [privateDirty, setPrivateDirty] = useState(false);

  // UI helpers
  const [showPronounChips, setShowPronounChips] = useState(false);
  const [showAiInfo, setShowAiInfo] = useState(false);
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [customMusic, setCustomMusic] = useState(profile.musicBanner || '');

  const [saving, setSaving] = useState(false);
  const [savingPrivate, setSavingPrivate] = useState(false);
  const [sendingEmailLinkIntent, setSendingEmailLinkIntent] = useState<
    'link' | 'reauth' | null
  >(null);
  const [emailLinkNotice, setEmailLinkNotice] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const stopSelfieCamera = () => {
    if (selfieStreamRef.current) {
      selfieStreamRef.current.getTracks().forEach((t) => t.stop());
      selfieStreamRef.current = null;
    }
    setSelfieCamOpen(false);
  };

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);

  useEffect(() => {
    setUsername(profile.username || '');
  }, [profile.uid, profile.username]);

  useEffect(() => {
    const unsub = subscribeMyVerificationRequest(profile.uid, (req) => {
      setVerificationReq(req);
      if (req) {
        setIdFrontUrl((prev) => prev || req.idFrontUrl);
        setIdBackUrl((prev) => prev || req.idBackUrl);
        setSelfieUrl((prev) => prev || req.selfieUrl);
      }
    });
    return () => unsub();
  }, [profile.uid]);

  useEffect(() => {
    if (subView !== 'verified' || verificationReq?.status !== 'pending') return;
    const timer = window.setInterval(() => setNowTickMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [subView, verificationReq?.status]);

  useEffect(() => {
    if (subView !== 'verified') {
      stopSelfieCamera();
    }
  }, [subView]);

  useEffect(() => {
    return () => {
      if (selfieStreamRef.current) {
        selfieStreamRef.current.getTracks().forEach((t) => t.stop());
        selfieStreamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    void fetchUserPrivateInfo(profile.uid, userEmail)
      .then((info) => {
        if (!active) return;
        setPrivateInfo(info);
        setPrivateLoaded(true);
      })
      .catch(() => {
        if (active) setPrivateLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [profile.uid, userEmail]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selfieCamOpen) {
          stopSelfieCamera();
        } else if (subView !== 'main') {
          setSubView('main');
          setErrorMsg('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subView, selfieCamOpen, onClose]);

  const usernameCooldown = useMemo(
    () => getUsernameChangeCooldown(profile.usernameChangedAtMs, nowTickMs),
    [profile.usernameChangedAtMs, nowTickMs]
  );

  const currentUsernameInvalid = useMemo(
    () => !BLUEPRINT_LIMITS.USERNAME_REGEX.test(profile.username || ''),
    [profile.username]
  );

  const isUsernameLocked = !usernameCooldown.canChange && !currentUsernameInvalid;

  const usernameValidation = useMemo(
    () => validateUsernameInput(username),
    [username]
  );

  const isUsernameDirty =
    normalizeUsernameInput(username) !==
    normalizeUsernameInput(profile.username || '');

  const orderedPosts = useMemo(() => {
    if (!postOrder.length) return userPosts;
    const rank = new Map<string, number>();
    postOrder.forEach((id, idx) => rank.set(id, idx));
    return [...userPosts].sort((a, b) => {
      const ra = rank.get(a.id);
      const rb = rank.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return b.createdAtMs - a.createdAtMs;
    });
  }, [userPosts, postOrder]);

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    setUploadingAvatar(true);
    try {
      const res = await uploadMediaFile(file);
      if (res.mediaType === 'image') {
        setAvatarUrl(res.url);
        setStatusMsg('Profil şəkli yeniləndi.');
      } else {
        setErrorMsg('Profil şəkli üçün yalnız şəkil faylı seçin.');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Profil şəkli yüklənmədi.'
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleMovePost = (index: number, direction: -1 | 1) => {
    const ids = orderedPosts.map((p) => p.id);
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setPostOrder(next);
  };

  const handleAddExtraLink = () => {
    setErrorMsg('');
    if (extraLinks.length >= 5) {
      setErrorMsg('Ən çox 5 əlavə bağlantı əlavə edə bilərsiniz.');
      return;
    }
    const trimmedUrl = newLinkUrl.trim();
    if (!trimmedUrl) {
      setErrorMsg('Bağlantı ünvanını daxil edin.');
      return;
    }
    const normalizedUrl =
      /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
    const entry = formatLinkEntry(newLinkTitle, normalizedUrl);
    if (!entry) return;
    setExtraLinks((prev) => [...prev, entry]);
    setNewLinkTitle('');
    setNewLinkUrl('');
  };

  const handleKycFileUpload = async (
    field: 'front' | 'back' | 'selfie',
    file: File | undefined
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Təsdiq sənədi üçün yalnız şəkil faylı seçin.');
      return;
    }
    setErrorMsg('');
    setVerificationNotice('');
    setUploadingKycField(field);
    try {
      await saveKycDocumentToVault(
        'verificationRequests',
        profile.uid,
        field,
        file
      );
      let persistedUrl = makeKycVaultMarkerUrl(
        'verificationRequests',
        profile.uid,
        field
      );
      try {
        const res = await uploadMediaFile(file);
        if (res.mediaType === 'image' && res.url) {
          persistedUrl = res.url;
        }
      } catch {
        // Vault copy in Firestore is already saved permanently.
      }
      if (field === 'front') setIdFrontUrl(persistedUrl);
      else if (field === 'back') setIdBackUrl(persistedUrl);
      else setSelfieUrl(persistedUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Şəkil yüklənərkən xəta baş verdi.'
      );
    } finally {
      setUploadingKycField(null);
    }
  };

  const handleOpenSelfieCamera = async () => {
    setSelfieCamError('');
    setErrorMsg('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setSelfieCamError(
        'Brauzer canlı kamera dəstəkləmir. Zəhmət olmasa fayl seçin.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } },
        audio: false,
      });
      selfieStreamRef.current = stream;
      setSelfieCamOpen(true);
      window.setTimeout(() => {
        if (selfieVideoRef.current) {
          selfieVideoRef.current.srcObject = stream;
          void selfieVideoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch {
      setSelfieCamError(
        'Kamera icazəsi verilmədi. Aşağıdakı "Kamera / Qalereyadan seç" düyməsi ilə selfi əlavə edə bilərsiniz.'
      );
    }
  };

  const handleCaptureSelfie = async () => {
    const video = selfieVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9)
    );
    stopSelfieCamera();
    if (!blob) {
      setErrorMsg('Selfi çəkilə bilmədi, yenidən cəhd edin.');
      return;
    }
    const file = new File([blob], `selfie_${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    await handleKycFileUpload('selfie', file);
  };

  const handleSubmitVerification = async () => {
    setErrorMsg('');
    setVerificationNotice('');
    if (!idFrontUrl || !idBackUrl || !selfieUrl) {
      setErrorMsg(
        'Zəhmət olmasa şəxsiyyət vəsiqəsinin hər 2 tərəfini və selfi şəklini əlavə edin.'
      );
      return;
    }
    setSubmittingVerification(true);
    try {
      await submitVerificationRequest(
        profile,
        privateInfo.email || userEmail,
        {
          idFrontUrl,
          idBackUrl,
          selfieUrl,
        }
      );
      setVerificationNotice(
        'Müraciətiniz qəbul edildi! Aktiv etmə müddəti: 48 saat ərzində VipAura Admin tərəfindən yoxlanılıb Mavi tik aktiv ediləcək.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Təsdiq müraciəti göndərilə bilmədi.'
      );
    } finally {
      setSubmittingVerification(false);
    }
  };

  const handleSaveAll = async () => {
    setErrorMsg('');
    setStatusMsg('');
    if (!displayName.trim()) {
      setErrorMsg('Ad sahəsi boş buraxıla bilməz.');
      return;
    }
    const checkedUsername = validateUsernameInput(username);
    if (!checkedUsername.valid) {
      setErrorMsg(checkedUsername.error || 'İstifadəçi adı düzgün deyil.');
      return;
    }
    if (
      checkedUsername.value !== normalizeUsernameInput(profile.username || '') &&
      isUsernameLocked
    ) {
      setErrorMsg(formatUsernameCooldownErrorAz(usernameCooldown));
      return;
    }
    if (!canWriteAdminTermsInProfile(isAdmin, profile.isVerifiedBadge)) {
      const blockedField = findProfileAdminTermField({
        username: checkedUsername.value,
        displayName,
        bio,
        website,
        pronouns,
        extraLinks,
        musicBanner,
        accountCategory,
      });
      if (blockedField) {
        setErrorMsg(`${blockedField}: ${ADMIN_TERMS_ERROR_AZ}`);
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveProfile({
        username: checkedUsername.value,
        displayName,
        avatarUrl,
        bio,
        website,
        pronouns,
        extraLinks,
        musicBanner,
        aiLabeled,
        accountCategory,
        postOrder,
        showFollowers,
        showFollowing,
        isPrivateAccount,
      });
      if (privateDirty && privateLoaded) {
        await updateUserPrivateInfo(profile.uid, privateInfo);
      }
      onClose();
    } catch (err) {
      setErrorMsg(formatProfileSaveErrorAz(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePrivateAccount = async () => {
    const prev = isPrivateAccount;
    const next = !isPrivateAccount;
    setIsPrivateAccount(next);
    setErrorMsg('');
    setPrivacyStatusMsg('');

    if (!onUpdateFollowPrivacy) return;
    setSavingPrivacy(true);
    try {
      await onUpdateFollowPrivacy({ isPrivateAccount: next });
      setPrivacyStatusMsg(
        next
          ? 'Hesabınız özəl rejiminə keçirildi.'
          : 'Hesabınız açıq rejiminə keçirildi.'
      );
    } catch (err) {
      setIsPrivateAccount(prev);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Özəl hesab parametri yenilənə bilmədi.'
      );
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleToggleFollowPrivacy = async (
    field: 'showFollowers' | 'showFollowing'
  ) => {
    const prevFollowers = showFollowers;
    const prevFollowing = showFollowing;
    const nextFollowers =
      field === 'showFollowers' ? !showFollowers : showFollowers;
    const nextFollowing =
      field === 'showFollowing' ? !showFollowing : showFollowing;

    setShowFollowers(nextFollowers);
    setShowFollowing(nextFollowing);
    setErrorMsg('');
    setPrivacyStatusMsg('');

    if (!onUpdateFollowPrivacy) return;
    setSavingPrivacy(true);
    try {
      await onUpdateFollowPrivacy({
        showFollowers: nextFollowers,
        showFollowing: nextFollowing,
      });
      setPrivacyStatusMsg('Gizlilik parametrləri yadda saxlanıldı.');
    } catch (err) {
      setShowFollowers(prevFollowers);
      setShowFollowing(prevFollowing);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gizlilik parametrləri yenilənə bilmədi.'
      );
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleSaveDmPrivacy = async (patch: {
    dmPrivacy?: DmPrivacyOption;
    dmNonFollowerLimit?: number;
    dmAllowedUsers?: string[];
  }) => {
    const prevPrivacy = dmPrivacy;
    const prevLimit = dmNonFollowerLimit;
    const prevAllowed = dmAllowedUsers;

    if (patch.dmPrivacy !== undefined) setDmPrivacy(patch.dmPrivacy);
    if (patch.dmNonFollowerLimit !== undefined)
      setDmNonFollowerLimit(patch.dmNonFollowerLimit);
    if (patch.dmAllowedUsers !== undefined)
      setDmAllowedUsers(patch.dmAllowedUsers);

    setErrorMsg('');
    setPrivacyStatusMsg('');
    if (!onUpdateFollowPrivacy) return;
    setSavingPrivacy(true);
    try {
      await onUpdateFollowPrivacy(patch);
      setPrivacyStatusMsg('Mesaj gizlilik qaydaları yadda saxlanıldı.');
    } catch (err) {
      setDmPrivacy(prevPrivacy);
      setDmNonFollowerLimit(prevLimit);
      setDmAllowedUsers(prevAllowed);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Mesaj gizlilik qaydaları yenilənə bilmədi.'
      );
    } finally {
      setSavingPrivacy(false);
    }
  };

  const dmAllowedProfiles = useMemo(() => {
    return dmAllowedUsers
      .map((uid) => creators.find((c) => c.uid === uid))
      .filter((c): c is UserProfile => Boolean(c));
  }, [dmAllowedUsers, creators]);

  const dmAllowSearchResults = useMemo(() => {
    const q = dmAllowSearch.trim().toLowerCase();
    return creators
      .filter(
        (c) =>
          c.uid !== profile.uid &&
          !c.uid.startsWith('demo_') &&
          !dmAllowedUsers.includes(c.uid) &&
          (!q ||
            c.username.toLowerCase().includes(q) ||
            c.displayName.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [creators, profile.uid, dmAllowedUsers, dmAllowSearch]);

  const handleSavePrivateOnly = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setSavingPrivate(true);
    try {
      await updateUserPrivateInfo(profile.uid, privateInfo);
      setPrivateDirty(false);
      setStatusMsg('Şəxsi məlumatlar yadda saxlanıldı.');
      setSubView('main');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Şəxsi məlumatlar saxlanılmadı.'
      );
    } finally {
      setSavingPrivate(false);
    }
  };

  const subViewTitles: Record<EditSubView, string> = {
    main: 'Profili düzənlə',
    avatar: 'Şəkli və ya avatarı düzənlə',
    links: 'Bağlantılar',
    music: 'Bantlar və musiqi',
    gender: 'Cinsiyyət',
    reorder: 'Şəbəkəni yenidən sırala',
    professional: 'Peşəkar hesaba keçid et',
    private: 'Şəxsi məlumat parametrləri',
    privacy: 'Gizlilik politikası',
    verified: 'Hesabı təsdiq et',
    spamRules: 'Spam qaydaları',
  };

  const linkCount = (website.trim() ? 1 : 0) + extraLinks.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-[500px] sm:rounded-2xl bg-white dark:bg-[#0B1014] text-zinc-950 dark:text-zinc-50 border-0 sm:border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Navigation Bar */}
        <div className="px-4 h-14 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-[#0B1014]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                if (subView !== 'main') setSubView('main');
                else onClose();
              }}
              aria-label="Geri"
              className="min-w-[40px] min-h-[40px] -ml-2 rounded-full flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-[17px] font-bold tracking-tight truncate">
              {subViewTitles[subView]}
            </h2>
          </div>

          {subView === 'main' ? (
            <button
              type="button"
              onClick={() => void handleSaveAll()}
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              {saving ? 'Saxlanır...' : 'Yadda saxla'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setSubView('main');
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#0095F6] hover:bg-sky-500/10 cursor-pointer shrink-0"
            >
              Hazırdır
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto">
          {errorMsg && (
            <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 break-words [overflow-wrap:anywhere] leading-relaxed">
              {errorMsg}
            </div>
          )}

          {statusMsg && subView === 'main' && (
            <div className="mx-4 mt-3 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {subView === 'main' && (
            <div className="pb-6">
              {/* Dual Centered Avatar + Edit Link */}
              <div className="px-4 pt-6 pb-5 flex flex-col items-center gap-3">
                <div className="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => setSubView('avatar')}
                    aria-label="Profil şəklini dəyiş"
                    className="rounded-full ring-1 ring-zinc-200 dark:ring-zinc-800 hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <UserAvatar
                      src={avatarUrl}
                      name={displayName || profile.username}
                      size="xl"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubView('avatar')}
                    aria-label="Avatar seç"
                    className="w-20 h-20 rounded-full bg-indigo-50 dark:bg-[#0B0F24] border border-indigo-200 dark:border-indigo-950 flex items-center justify-center text-indigo-600 dark:text-indigo-400 hover:border-indigo-400 transition-colors cursor-pointer"
                  >
                    <UserIcon className="w-9 h-9" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setSubView('avatar')}
                  className="text-[13px] font-semibold text-[#0095F6] hover:text-[#4DB5F9] cursor-pointer py-1"
                >
                  Şəkli və ya avatarı düzənlə
                </button>
              </div>

              {/* Outlined Floating-Label Fields */}
              <div className="px-4 space-y-3">
                <div className="rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 pt-2 pb-2.5 focus-within:border-zinc-900 dark:focus-within:border-zinc-400 transition-colors">
                  <label
                    htmlFor="edit-profile-name"
                    className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-0.5"
                  >
                    Ad
                  </label>
                  <input
                    id="edit-profile-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                    placeholder="Adınız"
                    className="w-full bg-transparent text-[15px] text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div
                    className={`rounded-xl border px-3.5 pt-2 pb-2.5 transition-colors ${
                      isUsernameLocked
                        ? 'border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-900/60 opacity-80'
                        : !usernameValidation.valid
                        ? 'border-rose-500/80 dark:border-rose-500/70'
                        : 'border-zinc-300 dark:border-zinc-700/80 focus-within:border-zinc-900 dark:focus-within:border-zinc-400'
                    }`}
                  >
                    <label
                      htmlFor="edit-profile-username"
                      className="flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-0.5"
                    >
                      <span>İstifadəçi adı</span>
                      {isUsernameLocked && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                          <Lock className="w-3 h-3" />
                          Kilidlidir
                        </span>
                      )}
                    </label>
                    <input
                      id="edit-profile-username"
                      type="text"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={username}
                      disabled={isUsernameLocked}
                      onChange={(e) =>
                        setUsername(
                          e.target.value.replace(/^@+/, '').toLowerCase()
                        )
                      }
                      maxLength={BLUEPRINT_LIMITS.USERNAME_MAX}
                      placeholder="istifadeci_adi"
                      className="w-full bg-transparent text-[15px] text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none disabled:cursor-not-allowed disabled:text-zinc-500 dark:disabled:text-zinc-400"
                    />
                  </div>
                  <p
                    className={`px-1 text-[11px] leading-relaxed ${
                      isUsernameLocked
                        ? 'text-amber-600 dark:text-amber-400 font-medium'
                        : !usernameValidation.valid
                        ? 'text-rose-600 dark:text-rose-400 font-medium'
                        : isUsernameDirty
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {isUsernameLocked
                      ? formatUsernameCooldownErrorAz(usernameCooldown)
                      : !usernameValidation.valid
                      ? usernameValidation.error
                      : isUsernameDirty
                      ? `Yeni istifadəçi adı: @${usernameValidation.value} — yadda saxlamaq üçün «Yadda saxla» klikləyin.`
                      : `Yalnız kiçik latın hərfləri (a-z), rəqəmlər (0-9), (.) və (_). Hər ${USERNAME_CHANGE_COOLDOWN_DAYS} gündən 1 dəfə dəyişə bilərsiniz.`}
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 pt-2 pb-2.5 focus-within:border-zinc-900 dark:focus-within:border-zinc-400 transition-colors">
                  <label
                    htmlFor="edit-profile-pronouns"
                    className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-0.5"
                  >
                    Xitablar
                  </label>
                  <input
                    id="edit-profile-pronouns"
                    type="text"
                    value={pronouns}
                    onFocus={() => setShowPronounChips(true)}
                    onChange={(e) => setPronouns(e.target.value)}
                    maxLength={40}
                    placeholder="Xitablar (məs: Bəy, Xanım)"
                    className="w-full bg-transparent text-[15px] text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                  />
                  {showPronounChips && (
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {PRONOUN_SUGGESTIONS.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setPronouns(item)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                            pronouns === item
                              ? 'bg-[#0095F6]/15 border-[#0095F6] text-[#0095F6]'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 pt-2 pb-2.5 focus-within:border-zinc-900 dark:focus-within:border-zinc-400 transition-colors">
                  <label
                    htmlFor="edit-profile-bio"
                    className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-0.5"
                  >
                    Bioqrafiya
                  </label>
                  <textarea
                    id="edit-profile-bio"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.BIO_MAX}
                    rows={2}
                    placeholder="Özünüz haqqında qısa məlumat..."
                    className="w-full bg-transparent text-[15px] text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none resize-none"
                  />
                </div>
              </div>

              {/* VA Balance Panel (moved from ProfileView into Profile Settings) */}
              {onOpenVaWallet && (
                <div className="px-4 mt-4">
                  <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-violet-950/90 via-zinc-950 to-amber-950/50 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-white shadow-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenVaWallet();
                        }}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        <img
                          src={VA_COIN_LOGO_URL}
                          alt="VA Coin"
                          className="w-10 h-10 rounded-full object-cover ring-2 ring-amber-400/75 shrink-0 bg-black"
                        />
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1.5 tabular-nums">
                            <span className="text-base font-black text-amber-200">
                              {balanceHidden
                                ? '••••'
                                : formatVaAmount(vaWallet?.balance ?? 0)}
                            </span>
                            <span className="text-[10px] font-extrabold tracking-wider text-amber-400">
                              VA
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-zinc-300 truncate">
                            {vaWallet?.walletId || 'ID yaradılır...'}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={toggleBalanceHidden}
                        aria-label={balanceHidden ? 'Balansı göstər' : 'Balansı gizlət'}
                        title={balanceHidden ? 'Balansı göstər' : 'Balansı gizlət'}
                        className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-amber-200 shrink-0 cursor-pointer"
                      >
                        {balanceHidden ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {vaWallet?.walletId && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard
                              .writeText(vaWallet.walletId)
                              .then(() => {
                                setWalletCopied(true);
                                window.setTimeout(() => setWalletCopied(false), 1600);
                              })
                              .catch(() => {});
                          }}
                          aria-label="ID kopyala"
                          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-amber-200 cursor-pointer"
                        >
                          {walletCopied ? (
                            <Check className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      )}
                      {(vaWallet?.balance ?? 0) > 0 && onOpenVaCashout && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenVaCashout();
                          }}
                          className="min-h-[36px] px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                        >
                          Nağdlaşdır
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenVaWallet();
                        }}
                        className="min-h-[36px] px-3 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-zinc-950 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                      >
                        VA al
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Action Rows: Arxa plan banneri, Bağlantılar, Bantlar, Cinsiyyət, Şəbəkəni yenidən sırala, AI toggle */}
              <div className="mt-4">
                {onOpenBannerEditor && (
                  <button
                    type="button"
                    onClick={onOpenBannerEditor}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer text-left"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-normal text-zinc-950 dark:text-zinc-50">
                        Arxa plan banneri
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {profile.bannerUrl && profile.bannerType === 'video'
                          ? '10 saniyəlik video banner aktivdir'
                          : profile.bannerUrl && profile.bannerType === 'gif'
                            ? 'Hərəkətli banner aktivdir'
                            : profile.bannerUrl && profile.bannerType === 'image'
                              ? 'Şəkil banner aktivdir'
                              : 'Şəkil, hərəkətli GIF və ya 10 san. video əlavə et.'}
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-fuchsia-600 text-white text-[10px] font-bold tracking-wide shrink-0">
                      YENİ
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSubView('links')}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[15px] font-normal text-zinc-950 dark:text-zinc-50">
                      Bağlantılar
                    </div>
                    {linkCount > 0 && (
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {linkCount} bağlantı əlavə edilib
                      </div>
                    )}
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#3861FB] text-white text-[10px] font-bold tracking-wide shrink-0">
                    YENİ
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSubView('music')}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[15px] font-normal text-zinc-950 dark:text-zinc-50">
                      Bantlar
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {musicBanner
                        ? musicBanner
                        : 'Musiqi, profil və daha çoxunu əlavə et.'}
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#3861FB] text-white text-[10px] font-bold tracking-wide shrink-0">
                    YENİ
                  </span>
                </button>

                {/* Outlined Gender Dropdown Box */}
                <div className="px-4 py-2">
                  <button
                    type="button"
                    onClick={() => setSubView('gender')}
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:border-zinc-500 dark:hover:border-zinc-500 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Cinsiyyət
                      </div>
                      <div className="text-[15px] text-zinc-950 dark:text-zinc-50 mt-0.5">
                        {privateInfo.gender || 'Seçilməyib'}
                      </div>
                    </div>
                    <ChevronDown className="w-5 h-5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setSubView('reorder')}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[15px] font-normal text-zinc-950 dark:text-zinc-50">
                      Şəbəkəni yenidən sırala
                    </div>
                    {postOrder.length > 0 && (
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Fərdi sıralama aktivdir
                      </div>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                </button>

                {/* AI-created Profile Switch */}
                <div className="px-4 py-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[15px] font-normal text-zinc-950 dark:text-zinc-50">
                        Süni intellekt tərəfindən yaradılan profil
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                        Profilində süni intellekt tərəfindən yaradılan şəxs varsa bu etiketi əlavə et.{' '}
                        <button
                          type="button"
                          onClick={() => setShowAiInfo((prev) => !prev)}
                          className="font-semibold text-zinc-900 dark:text-zinc-200 hover:underline cursor-pointer inline"
                        >
                          Daha ətraflı məlumat
                        </button>
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={aiLabeled}
                      aria-label="Süni intellekt tərəfindən yaradılan profil"
                      onClick={() => setAiLabeled((prev) => !prev)}
                      className={`relative mt-1 inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors cursor-pointer ${
                        aiLabeled
                          ? 'bg-[#0095F6] border-[#0095F6]'
                          : 'bg-zinc-300 dark:bg-zinc-700 border-zinc-400 dark:border-zinc-500'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          aiLabeled ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {showAiInfo && (
                    <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-3 text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
                      <Info className="w-4 h-4 text-[#0095F6] shrink-0 mt-0.5" />
                      <span>
                        Bu parametr aktiv edildikdə profilinizdə şəffaflıq məqsədilə «Süni intellekt etiketi» göstərilir.
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Hesab parametrləri */}
              <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800/80">
                <div className="px-4 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Hesab parametrləri
                </div>
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
                  <button
                    type="button"
                    onClick={() => setSubView('professional')}
                    className="w-full px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                  >
                    <span className="text-[15px] font-normal text-[#4DB5F9]">
                      Peşəkar hesaba keçid et
                    </span>
                    {accountCategory && (
                      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 truncate max-w-[160px]">
                        {accountCategory}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSubView('private')}
                    className="w-full px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                  >
                    <span className="text-[15px] font-normal text-[#4DB5F9]">
                      Şəxsi məlumat parametrləri
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSubView('verified')}
                    className="w-full px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-[#4DB5F9] flex items-center gap-1.5">
                        <BadgeCheck className="w-4 h-4 shrink-0" />
                        <span>Hesabı təsdiq et (Mavi tik / Biznes)</span>
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {profile.isBusinessVerified
                          ? `Doğrulanmış Biznes aktivdir${profile.businessName ? ` · ${profile.businessName}` : ''}`
                          : profile.isVerifiedBadge && profile.verifiedByName
                            ? `Mavi tik aktivdir · Təsdiqlədi: ${profile.verifiedByName}`
                            : 'Şəxsi (Mavi tik) və ya Doğrulanmış Biznes (VÖEN)'}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0">
                      {profile.isBusinessVerified ? (
                        <span className="text-amber-500 flex items-center gap-1">
                          <BusinessVerifiedBadge size="sm" />
                          Biznes
                        </span>
                      ) : profile.isVerifiedBadge ? (
                        <span className="text-[#0095F6] flex items-center gap-1">
                          <BadgeCheck className="w-4 h-4" />
                          Aktiv
                        </span>
                      ) : verificationReq?.status === 'pending' ? (
                        <span className="text-amber-500 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Yoxlanılır
                        </span>
                      ) : verificationReq?.status === 'rejected' ? (
                        <span className="text-rose-500">Rədd edilib</span>
                      ) : (
                        <ChevronRight className="w-4 h-4 text-zinc-400" />
                      )}
                    </span>
                  </button>

                  {/* 6-language selector row */}
                  <div className="px-4 py-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                      <Globe className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>Dil / Language (AZ · EN · RU · TR · AR · ZH)</span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                      {SUPPORTED_LANGUAGES.map((l) => (
                        <button
                          key={l.code}
                          type="button"
                          onClick={() => setAppLang(l.code)}
                          className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                            appLang === l.code
                              ? 'bg-amber-500 text-zinc-950'
                              : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <span>{l.flag}</span>
                          <span>{l.shortLabel}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setPrivacyStatusMsg('');
                      setSubView('privacy');
                    }}
                    className="w-full px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-zinc-950 dark:text-zinc-50 flex items-center gap-1.5">
                        <Lock className="w-4 h-4 text-[#0095F6] shrink-0" />
                        <span>Gizlilik politikası</span>
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {isPrivateAccount ? 'Özəl hesab' : 'Açıq hesab'} · İzləyicilər: {showFollowers ? 'Açıq' : 'Bağlı'} · İzlənilənlər: {showFollowing ? 'Açıq' : 'Bağlı'} · Mesaj: {getDmPrivacyLabel(dmPrivacy)}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSubView('spamRules')}
                    className="w-full px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-normal text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>Spam qaydaları</span>
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Video (30 san arxa plan yoxlanışı), canlı yayım (48 saat) və 5 günlük blok qaydaları
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 tabular-nums">
                      {(moderationState?.warningsInWeek ?? 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400">
                          {moderationState?.warningsInWeek}/3
                        </span>
                      )}
                      <ChevronRight className="w-4 h-4 text-zinc-400" />
                    </span>
                  </button>

                  {isAdmin && onOpenAdminPanel && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdminPanel();
                      }}
                      className="w-full px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>VipAura Admin Panel</span>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Hesabı təsdiq et və admin idarəetmə bölməsini aç
                        </div>
                      </div>
                      {pendingVerificationsCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500 text-zinc-950 text-xs font-bold tabular-nums shrink-0">
                          {pendingVerificationsCount}
                        </span>
                      )}
                    </button>
                  )}

                  {onToggleTheme && (
                    <button
                      type="button"
                      onClick={onToggleTheme}
                      className="w-full px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[15px] font-medium text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                          {isDark ? (
                            <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                          ) : (
                            <Moon className="w-4 h-4 text-indigo-500 shrink-0" />
                          )}
                          <span>Görünüş rejimi</span>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          {isDark ? 'Tünd rejim aktivdir (açığa keç)' : 'Açıq rejim aktivdir (tündə keç)'}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 shrink-0">
                        {isDark ? 'Tünd' : 'Açıq'}
                      </span>
                    </button>
                  )}

                  {onSignOut && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSignOut();
                      }}
                      className="w-full px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-2">
                          <LogOut className="w-4 h-4 shrink-0" />
                          <span>Hesabdan çıxış</span>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Aktiv sessiyanı sonlandır və çıxış et
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-rose-400 shrink-0" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SUB-VIEW: Avatar & Photo Picker */}
          {subView === 'avatar' && (
            <div className="p-5 space-y-6">
              <div className="flex flex-col items-center gap-4">
                <UserAvatar
                  src={avatarUrl}
                  name={displayName || profile.username}
                  size="xl"
                />
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    {uploadingAvatar ? 'Yüklənir...' : 'Qalereyadan şəkil yüklə'}
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Şəkli sil
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Hazır VipAura avatarları
                </h3>
                <div className="grid grid-cols-3 gap-3">
                  {PRESET_AVATARS.map((item) => {
                    const selected = avatarUrl === item.url;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAvatarUrl(item.url)}
                        className={`p-3 rounded-xl border flex flex-col items-center gap-2 cursor-pointer transition-colors ${
                          selected
                            ? 'border-[#0095F6] bg-[#0095F6]/10'
                            : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                        }`}
                      >
                        <img
                          src={item.url}
                          alt={item.label}
                          className="w-12 h-12 rounded-full object-cover"
                        />
                        <span className="text-[11px] font-medium truncate w-full text-center">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SUB-VIEW: Bağlantılar */}
          {subView === 'links' && (
            <div className="p-5 space-y-5">
              <div className="rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 py-2.5">
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Əsas veb-sayt bağlantısı
                </label>
                <div className="flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    type="text"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.WEBSITE_MAX}
                    placeholder="https://VipAura.Om"
                    className="w-full bg-transparent text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Əlavə bağlantılar ({extraLinks.length}/5)
                  </h3>
                </div>

                {extraLinks.length > 0 && (
                  <div className="space-y-2">
                    {extraLinks.map((raw, idx) => {
                      const parsed = parseLinkEntry(raw);
                      return (
                        <div
                          key={`${raw}-${idx}`}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60"
                        >
                          <div className="min-w-0 flex items-center gap-2.5">
                            <ExternalLink className="w-4 h-4 text-[#0095F6] shrink-0" />
                            <div className="min-w-0">
                              {parsed.title && (
                                <div className="text-xs font-semibold truncate">
                                  {parsed.title}
                                </div>
                              )}
                              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                {parsed.url}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setExtraLinks((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            aria-label="Bağlantını sil"
                            className="p-2 rounded-lg text-zinc-400 hover:text-rose-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {extraLinks.length < 5 && (
                  <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-3.5 space-y-2.5">
                    <input
                      type="text"
                      value={newLinkTitle}
                      onChange={(e) => setNewLinkTitle(e.target.value)}
                      maxLength={45}
                      placeholder="Başlıq (məs: Mağazam, Veb-sayt)"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent text-sm focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      maxLength={150}
                      placeholder="https://..."
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent text-sm focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddExtraLink}
                      className="w-full py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Bağlantı əlavə et
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-VIEW: Bantlar (Musiqi) */}
          {subView === 'music' && (
            <div className="p-5 space-y-5">
              <div className="rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 py-2.5 space-y-2">
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Profil musiqisi və ya bant başlığı
                </label>
                <div className="flex items-center gap-2">
                  <Music2 className="w-4 h-4 text-[#0095F6] shrink-0" />
                  <input
                    type="text"
                    value={customMusic}
                    onChange={(e) => {
                      setCustomMusic(e.target.value);
                      setMusicBanner(e.target.value);
                    }}
                    maxLength={120}
                    placeholder="Məs: Müğənni — Mahnı adı"
                    className="w-full bg-transparent text-sm focus:outline-none"
                  />
                </div>
              </div>

              {musicBanner && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomMusic('');
                    setMusicBanner('');
                  }}
                  className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer"
                >
                  Profil musiqisini sil
                </button>
              )}

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Seçilmiş treklər
                </h3>
                <div className="space-y-2">
                  {PRESET_MUSIC_TRACKS.map((track) => {
                    const active = musicBanner === track;
                    return (
                      <button
                        key={track}
                        type="button"
                        onClick={() => {
                          setCustomMusic(track);
                          setMusicBanner(track);
                        }}
                        className={`w-full px-3.5 py-3 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                          active
                            ? 'border-[#0095F6] bg-[#0095F6]/10'
                            : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Music2 className="w-4 h-4 text-[#0095F6] shrink-0" />
                          <span className="text-sm font-medium truncate">
                            {track}
                          </span>
                        </div>
                        {active && (
                          <Check className="w-4 h-4 text-[#0095F6] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SUB-VIEW: Cinsiyyət */}
          {subView === 'gender' && (
            <div className="p-5 space-y-2.5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 pb-2">
                Bu məlumat profilinizdə açıq göstərilmir və yalnız şəxsi parametrlərdə saxlanılır.
              </p>
              {GENDER_OPTIONS.map((option) => {
                const selected = privateInfo.gender === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setPrivateInfo((prev) => ({ ...prev, gender: option }));
                      setPrivateDirty(true);
                      setSubView('main');
                    }}
                    className={`w-full px-4 py-3.5 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                      selected
                        ? 'border-[#0095F6] bg-[#0095F6]/10'
                        : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <span className="text-sm font-medium">{option}</span>
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                        selected
                          ? 'border-[#0095F6] bg-[#0095F6] text-white'
                          : 'border-zinc-400 dark:border-zinc-600'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* SUB-VIEW: Şəbəkəni yenidən sırala */}
          {subView === 'reorder' && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Profil şəbəkəsində paylaşımların görünmə sırasını dəyişin.
                </p>
                {postOrder.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPostOrder([])}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0095F6] hover:underline shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Sıfırla
                  </button>
                )}
              </div>

              {orderedPosts.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  Sıralanacaq paylaşım hələ yoxdur.
                </div>
              ) : (
                <div className="space-y-2">
                  {orderedPosts.map((post, idx) => (
                    <div
                      key={post.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                          <MediaRenderer
                            mediaType={post.mediaType}
                            mediaUrl={post.mediaUrl}
                            filterName={post.filterName}
                            alt={post.caption || post.authorUsername}
                            thumbnailMode
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {post.caption || 'Başlıqsız paylaşım'}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Sıra #{idx + 1}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMovePost(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Yuxarı qaldır"
                          className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center disabled:opacity-35 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMovePost(idx, 1)}
                          disabled={idx === orderedPosts.length - 1}
                          aria-label="Aşağı sal"
                          className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center disabled:opacity-35 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SUB-VIEW: Peşəkar hesaba keçid et */}
          {subView === 'professional' && (
            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-sky-500/10 border border-sky-500/20 p-4 flex items-start gap-3">
                <Briefcase className="w-5 h-5 text-[#0095F6] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold">
                    {accountCategory
                      ? `Aktiv kateqoriya: ${accountCategory}`
                      : 'Şəxsi hesab aktivdir'}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Peşəkar kateqoriya seçərək profilinizdə fəaliyyət sahənizi göstərə bilərsiniz.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setAccountCategory('')}
                  className={`w-full px-4 py-3 rounded-xl border flex items-center justify-between text-left cursor-pointer ${
                    accountCategory === ''
                      ? 'border-[#0095F6] bg-[#0095F6]/10'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <span className="text-sm font-medium">
                    Şəxsi hesab (kateqoriya yoxdur)
                  </span>
                  {accountCategory === '' && (
                    <Check className="w-4 h-4 text-[#0095F6]" />
                  )}
                </button>

                {PROFESSIONAL_CATEGORIES.map((cat) => {
                  const selected = accountCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setAccountCategory(cat)}
                      className={`w-full px-4 py-3 rounded-xl border flex items-center justify-between text-left cursor-pointer ${
                        selected
                          ? 'border-[#0095F6] bg-[#0095F6]/10'
                          : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <span className="text-sm font-medium">{cat}</span>
                      {selected && (
                        <Check className="w-4 h-4 text-[#0095F6]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* SUB-VIEW: Şəxsi məlumat parametrləri */}
          {subView === 'private' && (
            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-3.5 text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  Bu məlumatlar məxfi saxlanılır və yalnız sizin hesabınız üçün görünəndir.
                </span>
              </div>

              <div className="rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 py-2.5">
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-0.5">
                  E-poçt ünvanı
                </label>
                <input
                  type="email"
                  value={privateInfo.email}
                  onChange={(e) => {
                    setPrivateInfo((p) => ({ ...p, email: e.target.value }));
                    setPrivateDirty(true);
                  }}
                  maxLength={160}
                  className="w-full bg-transparent text-sm focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 py-2.5">
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-0.5">
                  Telefon nömrəsi
                </label>
                <input
                  type="tel"
                  value={privateInfo.phone}
                  onChange={(e) => {
                    setPrivateInfo((p) => ({ ...p, phone: e.target.value }));
                    setPrivateDirty(true);
                  }}
                  maxLength={32}
                  placeholder="+994 50 000 00 00"
                  className="w-full bg-transparent text-sm focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-zinc-300 dark:border-zinc-700/80 px-3.5 py-2.5">
                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-0.5">
                  Doğum tarixi
                </label>
                <input
                  type="date"
                  value={privateInfo.birthDate}
                  onChange={(e) => {
                    setPrivateInfo((p) => ({ ...p, birthDate: e.target.value }));
                    setPrivateDirty(true);
                  }}
                  className="w-full bg-transparent text-sm focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleSavePrivateOnly()}
                disabled={savingPrivate}
                className="w-full py-3 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {savingPrivate ? 'Saxlanır...' : 'Şəxsi məlumatları yadda saxla'}
              </button>

              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-4 space-y-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-[#0095F6]" />
                    E-poçt linki (Bağlama və Yenidən Təsdiq)
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    E-poçt ünvanını mövcud hesabınıza (məs: Telefon / Google) bağlaya və ya şifrəsiz yenidən təsdiqləyə bilərsiniz.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={sendingEmailLinkIntent !== null || !privateInfo.email.trim()}
                    onClick={async () => {
                      setErrorMsg('');
                      setEmailLinkNotice('');
                      setSendingEmailLinkIntent('link');
                      try {
                        await sendEmailSignInLink(privateInfo.email, 'link');
                        setEmailLinkNotice(
                          `${privateInfo.email.trim()} ünvanına hesabı bağlama linki göndərildi.`
                        );
                      } catch (err) {
                        const code =
                          typeof err === 'object' && err !== null && 'code' in err
                            ? String((err as { code?: unknown }).code)
                            : '';
                        setErrorMsg(
                          code === 'auth/operation-not-allowed'
                            ? 'E-poçt linki ilə giriş Firebase Console > Authentication > Sign-in method > Email/Password bölməsində aktiv edilməlidir.'
                            : err instanceof Error
                              ? err.message
                              : 'Bağlama linki göndərilmədi.'
                        );
                      } finally {
                        setSendingEmailLinkIntent(null);
                      }
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                  >
                    {sendingEmailLinkIntent === 'link'
                      ? 'Göndərilir...'
                      : 'E-poçtu hesaba bağla'}
                  </button>

                  <button
                    type="button"
                    disabled={sendingEmailLinkIntent !== null || !privateInfo.email.trim()}
                    onClick={async () => {
                      setErrorMsg('');
                      setEmailLinkNotice('');
                      setSendingEmailLinkIntent('reauth');
                      try {
                        await sendEmailSignInLink(privateInfo.email, 'reauth');
                        setEmailLinkNotice(
                          `${privateInfo.email.trim()} ünvanına yenidən təsdiqləmə linki göndərildi.`
                        );
                      } catch (err) {
                        const code =
                          typeof err === 'object' && err !== null && 'code' in err
                            ? String((err as { code?: unknown }).code)
                            : '';
                        setErrorMsg(
                          code === 'auth/operation-not-allowed'
                            ? 'E-poçt linki ilə giriş Firebase Console > Authentication > Sign-in method > Email/Password bölməsində aktiv edilməlidir.'
                            : err instanceof Error
                              ? err.message
                              : 'Təsdiqləmə linki göndərilmədi.'
                        );
                      } finally {
                        setSendingEmailLinkIntent(null);
                      }
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                  >
                    {sendingEmailLinkIntent === 'reauth'
                      ? 'Göndərilir...'
                      : 'Yenidən təsdiqlə'}
                  </button>
                </div>

                {emailLinkNotice && (
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {emailLinkNotice}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* SUB-VIEW: Hesabı təsdiq et (Mavi tik / Doğrulanmış Biznes) */}
          {subView === 'verified' && (
            <div className="p-5 space-y-5">
              {/* Mode switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setVerifyMode('personal')}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    verifyMode === 'personal'
                      ? 'bg-[#0095F6] text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  <BadgeCheck className="w-4 h-4 shrink-0" />
                  Mavi tik (Şəxsi)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopSelfieCamera();
                    setVerifyMode('business');
                  }}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    verifyMode === 'business'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  <Building2 className="w-4 h-4 shrink-0" />
                  Biznes (VÖEN)
                </button>
              </div>

              {verifyMode === 'business' ? (
                <BusinessVerificationPanel
                  profile={profile}
                  userEmail={privateInfo.email || userEmail}
                  avatarUrl={avatarUrl}
                  displayName={displayName}
                  username={username}
                />
              ) : (
                <>
              {/* Account summary header */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <UserAvatar
                    src={avatarUrl}
                    name={displayName || profile.username}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base font-bold truncate">
                        @{username || profile.username}
                      </span>
                      {(profile.isVerifiedBadge ||
                        verificationReq?.status === 'approved') && (
                        <BadgeCheck className="w-5 h-5 text-[#0095F6] shrink-0" />
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {displayName || profile.displayName}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <span
                    className={`inline-block text-xs font-semibold px-2.5 py-1 rounded-lg ${
                      profile.isVerifiedBadge ||
                      verificationReq?.status === 'approved'
                        ? 'bg-[#0095F6]/15 text-[#0095F6]'
                        : verificationReq?.status === 'pending'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : verificationReq?.status === 'rejected'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {profile.isVerifiedBadge ||
                    verificationReq?.status === 'approved'
                      ? 'Mavi tik aktivdir'
                      : verificationReq?.status === 'pending'
                        ? 'Yoxlanılır'
                        : verificationReq?.status === 'rejected'
                          ? 'Rədd edilib'
                          : 'Təsdiqsiz'}
                  </span>
                  {(profile.isVerifiedBadge ||
                    verificationReq?.status === 'approved') &&
                    (profile.verifiedByName ||
                      verificationReq?.reviewedByName ||
                      verificationReq?.reviewedByEmail) && (
                      <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                        Təsdiqlədi:{' '}
                        <span className="font-semibold text-zinc-950 dark:text-zinc-50">
                          {profile.verifiedByName ||
                            verificationReq?.reviewedByName ||
                            verificationReq?.reviewedByEmail}
                        </span>
                      </div>
                    )}
                </div>
              </div>

              {/* 48-hour SLA Notice */}
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3.5 flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#0095F6] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Aktiv etmə müddəti: 48 saat ərzində
                  </div>
                  <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    Mavi tik almaq üçün şəxsiyyət vəsiqənizin hər 2 tərəfini və canlı selfi şəklinizi göndərin. VipAura Admin təsdiqindən sonra nişan aktiv edilir.
                  </p>
                  {verificationReq?.status === 'pending' && (
                    <div className="pt-1 font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      Qalan vaxt: {formatVerificationSlaAz(verificationReq.slaDeadlineMs, nowTickMs)} · Göndərildi:{' '}
                      {formatRelativeTimeAz(verificationReq.submittedAtMs)}
                    </div>
                  )}
                </div>
              </div>

              {verificationNotice && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
                  <Check className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{verificationNotice}</span>
                </div>
              )}

              {verificationReq?.status === 'rejected' && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">
                      Əvvəlki müraciət rədd edilib
                    </div>
                    <div>
                      {verificationReq.adminNote
                        ? `Səbəb: ${verificationReq.adminNote}`
                        : 'Sənədləri aydın çəkib yenidən göndərin.'}
                    </div>
                  </div>
                </div>
              )}

              {profile.isVerifiedBadge ||
              verificationReq?.status === 'approved' ? (
                <div className="rounded-2xl border border-[#0095F6]/30 bg-[#0095F6]/10 p-5 text-center space-y-2">
                  <BadgeCheck className="w-10 h-10 text-[#0095F6] mx-auto" />
                  <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    Hesabınız Mavi tik ilə təsdiqlənib
                  </div>
                  {(profile.verifiedByName ||
                    verificationReq?.reviewedByName ||
                    verificationReq?.reviewedByEmail) && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0095F6]/15 text-xs font-semibold text-[#0095F6]">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Təsdiqləyən admin:{' '}
                        {profile.verifiedByName ||
                          verificationReq?.reviewedByName ||
                          verificationReq?.reviewedByEmail}
                      </span>
                    </div>
                  )}
                  <p className="text-xs text-zinc-600 dark:text-zinc-300">
                    VipAura Admin tərəfindən kimliyiniz təsdiqlənib və mavi nişan profilinizdə aktivdir.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Hidden file inputs */}
                  <input
                    ref={idFrontInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      void handleKycFileUpload('front', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <input
                    ref={idBackInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      void handleKycFileUpload('back', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <input
                    ref={selfieFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="user"
                    onChange={(e) => {
                      void handleKycFileUpload('selfie', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />

                  {/* 1. Şəxsiyyət vəsiqəsi - Ön tərəf */}
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <CreditCard className="w-4 h-4 text-[#0095F6]" />
                        <span>1. Şəxsiyyət vəsiqəsi (Ön tərəf)</span>
                      </div>
                      {idFrontUrl && (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          Yükləndi
                        </span>
                      )}
                    </div>

                    {idFrontUrl && (
                      <div className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 aspect-[16/10]">
                        <KycDocumentImage
                          collectionName="verificationRequests"
                          userId={profile.uid}
                          docKey="front"
                          fallbackUrl={idFrontUrl}
                          alt="Şəxsiyyət vəsiqəsi ön tərəf"
                          className="w-full h-full object-cover"
                          autoArchiveIfLegacy
                        />
                        <button
                          type="button"
                          onClick={() => setIdFrontUrl('')}
                          aria-label="Ön tərəfi sil"
                          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => idFrontInputRef.current?.click()}
                      disabled={uploadingKycField !== null}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-4 h-4 text-[#0095F6]" />
                      {uploadingKycField === 'front'
                        ? 'Ön tərəf yüklənir...'
                        : idFrontUrl
                          ? 'Ön tərəfi dəyişdir'
                          : 'Vəsiqənin ön tərəfini yüklə'}
                    </button>
                  </div>

                  {/* 2. Şəxsiyyət vəsiqəsi - Arxa tərəf */}
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <CreditCard className="w-4 h-4 text-[#0095F6]" />
                        <span>2. Şəxsiyyət vəsiqəsi (Arxa tərəf)</span>
                      </div>
                      {idBackUrl && (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          Yükləndi
                        </span>
                      )}
                    </div>

                    {idBackUrl && (
                      <div className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 aspect-[16/10]">
                        <KycDocumentImage
                          collectionName="verificationRequests"
                          userId={profile.uid}
                          docKey="back"
                          fallbackUrl={idBackUrl}
                          alt="Şəxsiyyət vəsiqəsi arxa tərəf"
                          className="w-full h-full object-cover"
                          autoArchiveIfLegacy
                        />
                        <button
                          type="button"
                          onClick={() => setIdBackUrl('')}
                          aria-label="Arxa tərəfi sil"
                          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => idBackInputRef.current?.click()}
                      disabled={uploadingKycField !== null}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-4 h-4 text-[#0095F6]" />
                      {uploadingKycField === 'back'
                        ? 'Arxa tərəf yüklənir...'
                        : idBackUrl
                          ? 'Arxa tərəfi dəyişdir'
                          : 'Vəsiqənin arxa tərəfini yüklə'}
                    </button>
                  </div>

                  {/* 3. Selfi */}
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Camera className="w-4 h-4 text-[#0095F6]" />
                        <span>3. Selfi (Üz şəkli)</span>
                      </div>
                      {selfieUrl && (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          Hazırdır
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Üzünüz aydın görünməlidir (şəxsiyyət vəsiqəsi ilə uyğunluq yoxlanılır).
                    </p>

                    {selfieCamError && (
                      <div className="text-xs text-amber-600 dark:text-amber-400">
                        {selfieCamError}
                      </div>
                    )}

                    {selfieCamOpen ? (
                      <div className="space-y-2.5">
                        <div className="relative rounded-xl overflow-hidden bg-black aspect-square max-h-[280px] mx-auto border border-zinc-700">
                          <video
                            ref={selfieVideoRef}
                            data-allow-multi-play="true"
                            playsInline
                            muted
                            autoPlay
                            className="w-full h-full object-cover -scale-x-100"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={stopSelfieCamera}
                            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold cursor-pointer"
                          >
                            Ləğv et
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCaptureSelfie()}
                            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] text-white text-xs font-semibold cursor-pointer"
                          >
                            Selfini çək
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {selfieUrl && (
                          <div className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 aspect-square max-h-[240px] mx-auto">
                            <KycDocumentImage
                              collectionName="verificationRequests"
                              userId={profile.uid}
                              docKey="selfie"
                              fallbackUrl={selfieUrl}
                              alt="Selfi şəkli"
                              className="w-full h-full object-cover"
                              autoArchiveIfLegacy
                            />
                            <button
                              type="button"
                              onClick={() => setSelfieUrl('')}
                              aria-label="Selfini sil"
                              className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => void handleOpenSelfieCamera()}
                            disabled={uploadingKycField !== null}
                            className="min-h-[44px] px-3 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <Camera className="w-4 h-4" />
                            Canlı selfi çək
                          </button>
                          <button
                            type="button"
                            onClick={() => selfieFileInputRef.current?.click()}
                            disabled={uploadingKycField !== null}
                            className="min-h-[44px] px-3 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <Upload className="w-4 h-4 text-[#0095F6]" />
                            {uploadingKycField === 'selfie'
                              ? 'Yüklənir...'
                              : 'Qalereyadan seç'}
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Submit Button */}
                  <button
                    type="button"
                    onClick={() => void handleSubmitVerification()}
                    disabled={
                      submittingVerification ||
                      uploadingKycField !== null ||
                      !idFrontUrl ||
                      !idBackUrl ||
                      !selfieUrl
                    }
                    className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <BadgeCheck className="w-4 h-4" />
                    {submittingVerification
                      ? 'Göndərilir...'
                      : verificationReq?.status === 'pending'
                        ? 'Müraciəti yenilə (48 saat)'
                        : verificationReq?.status === 'rejected'
                          ? 'Yenidən Mavi tik üçün göndər'
                          : 'Mavi tik üçün göndər'}
                  </button>
                </div>
              )}
                </>
              )}
            </div>
          )}

          {/* SUB-VIEW: Gizlilik politikası */}
          {subView === 'privacy' && (
            <div className="p-5 space-y-5">
              {/* TikTok-style Özəl hesab switch */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <Lock className="w-5 h-5 text-[#0095F6] shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                      Özəl hesab
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      Özəl hesab aktiv olduqda yalnız təsdiqlədiyiniz izləyicilər paylaşımlarınızı və videolarınızı görə bilər. Mövcud izləyicilər dəyişmir.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isPrivateAccount}
                  aria-label="Özəl hesab"
                  disabled={savingPrivacy}
                  onClick={() => void handleTogglePrivateAccount()}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors cursor-pointer disabled:opacity-60 ${
                    isPrivateAccount
                      ? 'bg-[#0095F6] border-[#0095F6]'
                      : 'bg-zinc-300 dark:bg-zinc-700 border-zinc-400 dark:border-zinc-500'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      isPrivateAccount ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-4 flex items-start gap-3">
                <Lock className="w-5 h-5 text-[#0095F6] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    Səni izləyənlər və izlənilənlər gizliliyi
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Aşağıdakı düymələrlə izləyicilər və izlədikləriniz siyahısının digər istifadəçilərə açıq və ya bağlı olmasını seçə bilərsiniz. Bağlı olduqda bu siyahıları yalnız siz görürsünüz.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden bg-white dark:bg-zinc-950">
                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <Users className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0 mt-1" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                        Səni izləyənlər (İzləyicilər)
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {showFollowers
                          ? 'Açıq — digər istifadəçilər izləyicilər siyahını görə bilər'
                          : 'Bağlı — izləyicilər siyahını yalnız sən görə bilərsən'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={showFollowers}
                    aria-label="Səni izləyənlər siyahısını göstər"
                    disabled={savingPrivacy}
                    onClick={() => void handleToggleFollowPrivacy('showFollowers')}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors cursor-pointer disabled:opacity-60 ${
                      showFollowers
                        ? 'bg-[#0095F6] border-[#0095F6]'
                        : 'bg-zinc-300 dark:bg-zinc-700 border-zinc-400 dark:border-zinc-500'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        showFollowers ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <Users className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0 mt-1" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                        İzlədiklərin (İzlənilənlər)
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {showFollowing
                          ? 'Açıq — digər istifadəçilər izlədiyin hesabları görə bilər'
                          : 'Bağlı — izlədiyin hesablar siyahısını yalnız sən görə bilərsən'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={showFollowing}
                    aria-label="İzlədiklərin siyahısını göstər"
                    disabled={savingPrivacy}
                    onClick={() => void handleToggleFollowPrivacy('showFollowing')}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors cursor-pointer disabled:opacity-60 ${
                      showFollowing
                        ? 'bg-[#0095F6] border-[#0095F6]'
                        : 'bg-zinc-300 dark:bg-zinc-700 border-zinc-400 dark:border-zinc-500'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        showFollowing ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* TikTok-style DM Privacy & Request Limits */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-4 flex items-start gap-3">
                <MessageCircle className="w-5 h-5 text-[#0095F6] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    Mesaj qəbulu və limit qaydaları
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    TikTok qaydasına uyğun olaraq sənə kimlərin mesaj yaza biləcəyini, izləməyənlərin mesaj limitini və yalnız icazə verdiyin şəxslər siyahısını idarə et.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 px-1">
                  Sənə kimlər mesaj yaza bilər?
                </div>
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden bg-white dark:bg-zinc-950">
                  {DM_PRIVACY_OPTIONS.map((opt) => {
                    const selected = dmPrivacy === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={savingPrivacy}
                        onClick={() =>
                          void handleSaveDmPrivacy({ dmPrivacy: opt.value })
                        }
                        className="w-full p-3.5 flex items-start justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                            {opt.label}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                            {opt.description}
                          </div>
                        </div>
                        <span
                          className={`mt-1 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            selected
                              ? 'border-[#0095F6] bg-[#0095F6]'
                              : 'border-zinc-300 dark:border-zinc-600'
                          }`}
                        >
                          {selected && (
                            <span className="w-2 h-2 rounded-full bg-white" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Non-follower message limit */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 space-y-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    Səni izləməyənlər üçün mesaj limiti
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Mesaj sorğunu qəbul edənə qədər səni izləməyən bir şəxs maksimum neçə mesaj göndərə bilər? (TikTok standartı: 1 mesaj)
                  </p>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {DM_NON_FOLLOWER_LIMIT_PRESETS.map((preset) => {
                    const active = dmNonFollowerLimit === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        disabled={savingPrivacy}
                        onClick={() =>
                          void handleSaveDmPrivacy({
                            dmNonFollowerLimit: preset.value,
                          })
                        }
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 tabular-nums ${
                          active
                            ? 'bg-[#0095F6] border-[#0095F6] text-white'
                            : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:border-[#0095F6]/50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {dmNonFollowerLimit === 0
                    ? 'Aktiv: Səni izləməyənlər (icazə siyahısındakılar xaric) mesaj göndərə bilməz.'
                    : `Aktiv: Səni izləməyənlər sorğunu qəbul edənə qədər maksimum ${dmNonFollowerLimit} mesaj göndərə bilər.`}
                </div>
              </div>

              {/* Allowed users allowlist */}
              <div
                className={`rounded-2xl border bg-white dark:bg-zinc-950 p-4 space-y-3 ${
                  dmPrivacy === 'allowed'
                    ? 'border-[#0095F6]'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                      Yalnız icazə verdiyin şəxslər ({dmAllowedUsers.length}/{MAX_DM_ALLOWED_USERS})
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      Bu siyahıdakı istifadəçilər limit olmadan birbaşa sənə mesaj yaza bilər.
                    </p>
                  </div>
                </div>

                {dmAllowedUsers.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {dmAllowedUsers.map((uid) => {
                      const p = dmAllowedProfiles.find((c) => c.uid === uid);
                      return (
                        <div
                          key={uid}
                          className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                        >
                          <UserAvatar
                            src={p?.avatarUrl || ''}
                            name={p?.displayName || uid}
                            size="xs"
                          />
                          <span className="font-medium text-zinc-900 dark:text-zinc-100 max-w-[140px] truncate">
                            @{p?.username || uid.slice(0, 8)}
                          </span>
                          <button
                            type="button"
                            disabled={savingPrivacy}
                            aria-label="Siyahıdan sil"
                            onClick={() =>
                              void handleSaveDmPrivacy({
                                dmAllowedUsers: dmAllowedUsers.filter(
                                  (id) => id !== uid
                                ),
                              })
                            }
                            className="w-4 h-4 rounded-full flex items-center justify-center text-zinc-500 hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={dmAllowSearch}
                    onChange={(e) => setDmAllowSearch(e.target.value)}
                    placeholder="İstifadəçi axtar və icazə ver..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#0095F6]/40"
                  />
                </div>

                {dmAllowSearchResults.length > 0 && (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-900 rounded-xl border border-zinc-100 dark:border-zinc-900 overflow-hidden">
                    {dmAllowSearchResults.map((person) => (
                      <div
                        key={person.uid}
                        className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            src={person.avatarUrl}
                            name={person.displayName}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                              @{person.username}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {person.displayName}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={
                            savingPrivacy ||
                            dmAllowedUsers.length >= MAX_DM_ALLOWED_USERS
                          }
                          onClick={() =>
                            void handleSaveDmPrivacy({
                              dmAllowedUsers: [...dmAllowedUsers, person.uid],
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <UserPlus className="w-3 h-3" />
                          İcazə ver
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {privacyStatusMsg && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{privacyStatusMsg}</span>
                </div>
              )}

              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed flex items-start gap-2 px-1">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-zinc-400" />
                <span>
                  Bütün gizlilik və mesaj limiti qaydaları dərhal yadda saxlanılır və server səviyyəsində (Firestore qaydaları ilə) qorunur.
                </span>
              </p>
            </div>
          )}

          {/* SUB-VIEW: Spam qaydaları */}
          {subView === 'spamRules' && (
            <div className="p-4 sm:p-5">
              <SpamRulesContent moderationState={moderationState} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
