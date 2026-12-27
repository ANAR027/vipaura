import type { AspectRatioOption, FilterPreset } from '../types';

export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  USERNAME_MIN: 3,
  USERNAME_MAX: 30,
  USERNAME_REGEX: /^[a-z0-9._]{3,30}$/,
  DISPLAY_NAME_MAX: 60,
  URL_MAX: 1000,
  BIO_MAX: 160,
  WEBSITE_MAX: 120,
  CAPTION_MAX: 2200,
  LOCATION_MAX: 80,
  COMMENT_MAX: 500,
  STORY_CAPTION_MAX: 180,
  FILTER_MAX: 30,
} as const;

export const FILTER_PRESETS: { name: FilterPreset; className: string }[] = [
  { name: 'Normal', className: 'filter-normal' },
  { name: 'Clarendon', className: 'filter-clarendon' },
  { name: 'Gingham', className: 'filter-gingham' },
  { name: 'Lark', className: 'filter-lark' },
  { name: 'Moon', className: 'filter-moon' },
  { name: 'Valencia', className: 'filter-valencia' },
];

export const ASPECT_RATIOS: {
  value: AspectRatioOption;
  label: string;
  resolutionPx: string;
  videoRole: string;
}[] = [
  { value: '9:16', label: '9:16 Reels', resolutionPx: '1080 × 1920 px', videoRole: 'Reels & Story (Ən uyğun)' },
  { value: '4:5', label: '4:5 Portret', resolutionPx: '1080 × 1350 px', videoRole: 'Lent videosu (Feed)' },
  { value: '1:1', label: '1:1 Kvadrat', resolutionPx: '1080 × 1080 px', videoRole: 'Kvadrat video' },
  { value: '4:3', label: '4:3 Klassik', resolutionPx: '1080 × 810 px', videoRole: 'Klassik' },
  { value: '16:9', label: '16:9 Geniş', resolutionPx: '1920 × 1080 px', videoRole: 'Geniş ekran' },
];

export function getFilterClass(filterName?: string): string {
  const found = FILTER_PRESETS.find((f) => f.name === filterName);
  return found ? found.className : 'filter-normal';
}

export function getAspectClass(ratio?: AspectRatioOption): string {
  switch (ratio) {
    case '4:5':
      return 'aspect-[4/5]';
    case '4:3':
      return 'aspect-[4/3]';
    case '16:9':
      return 'aspect-video';
    case '9:16':
      return 'aspect-[9/16]';
    default:
      return 'aspect-square';
  }
}

export function sanitizeUsername(raw: string, fallbackUid?: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, BLUEPRINT_LIMITS.USERNAME_MAX);
  if (BLUEPRINT_LIMITS.USERNAME_REGEX.test(cleaned)) {
    return cleaned;
  }
  const suffix = (fallbackUid || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
  return `vipaura.${suffix || 'istifadeci'}`.slice(0, BLUEPRINT_LIMITS.USERNAME_MAX);
}

export function normalizeUsernameInput(raw: string): string {
  return (raw || '').trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsernameInput(raw: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const value = normalizeUsernameInput(raw);
  if (!value) {
    return {
      valid: false,
      value,
      error: 'İstifadəçi adı boş buraxıla bilməz.',
    };
  }
  if (value.length < BLUEPRINT_LIMITS.USERNAME_MIN) {
    return {
      valid: false,
      value,
      error: `İstifadəçi adı ən azı ${BLUEPRINT_LIMITS.USERNAME_MIN} simvol olmalıdır.`,
    };
  }
  if (value.length > BLUEPRINT_LIMITS.USERNAME_MAX) {
    return {
      valid: false,
      value,
      error: `İstifadəçi adı ən çox ${BLUEPRINT_LIMITS.USERNAME_MAX} simvol ola bilər.`,
    };
  }
  if (!BLUEPRINT_LIMITS.USERNAME_REGEX.test(value)) {
    return {
      valid: false,
      value,
      error:
        'İstifadəçi adında yalnız kiçik latın hərfləri (a-z), rəqəmlər (0-9), nöqtə (.) və alt xətt (_) işlədə bilərsiniz (boşluq və ə, ş, ç, ğ, ı, ö, ü olmaz).',
    };
  }
  return { valid: true, value };
}

export function clampString(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function formatRelativeTimeAz(timestampMs: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'indi';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} dəq əvvəl`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} saat əvvəl`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} gün əvvəl`;
  return new Date(timestampMs).toLocaleDateString('az-AZ', {
    day: 'numeric',
    month: 'short',
  });
}

export const DM_LIMITS = {
  TEXT_MAX: 3500,
  GROUP_TITLE_MAX: 60,
  MAX_PARTICIPANTS: 25,
  REPORT_DETAILS_MAX: 500,
} as const;

export const CHAT_THEMES: {
  id: import('../types').ChatThemeId;
  name: string;
  bgClass: string;
  myBubbleClass: string;
  swatchClass: string;
}[] = [
  {
    id: 'classic',
    name: 'Klassik',
    bgClass: 'bg-white dark:bg-[#0B1014]',
    myBubbleClass:
      'bg-gradient-to-tr from-[#5B51D8] via-[#405DE6] to-[#0095F6] text-white',
    swatchClass: 'bg-gradient-to-tr from-[#5B51D8] to-[#0095F6]',
  },
  {
    id: 'neon',
    name: 'Gecə Neonu',
    bgClass:
      'bg-gradient-to-br from-fuchsia-50 via-white to-indigo-50 dark:from-fuchsia-950/35 dark:via-zinc-950 dark:to-indigo-950/40',
    myBubbleClass:
      'bg-gradient-to-r from-fuchsia-600 to-indigo-600 text-white',
    swatchClass: 'bg-gradient-to-r from-fuchsia-600 to-indigo-600',
  },
  {
    id: 'sunset',
    name: 'Qızıl Saat',
    bgClass:
      'bg-gradient-to-br from-amber-50 via-white to-rose-50 dark:from-amber-950/30 dark:via-zinc-950 dark:to-rose-950/30',
    myBubbleClass:
      'bg-gradient-to-r from-amber-500 to-rose-600 text-white',
    swatchClass: 'bg-gradient-to-r from-amber-500 to-rose-600',
  },
  {
    id: 'caspian',
    name: 'Xəzər Mavi',
    bgClass:
      'bg-gradient-to-br from-sky-50 via-white to-cyan-50 dark:from-sky-950/35 dark:via-zinc-950 dark:to-cyan-950/35',
    myBubbleClass:
      'bg-gradient-to-r from-sky-600 to-cyan-600 text-white',
    swatchClass: 'bg-gradient-to-r from-sky-600 to-cyan-600',
  },
  {
    id: 'emerald',
    name: 'Zümrüd',
    bgClass:
      'bg-gradient-to-br from-emerald-50 via-white to-teal-50 dark:from-emerald-950/30 dark:via-zinc-950 dark:to-teal-950/30',
    myBubbleClass:
      'bg-gradient-to-r from-emerald-600 to-teal-600 text-white',
    swatchClass: 'bg-gradient-to-r from-emerald-600 to-teal-600',
  },
  {
    id: 'volcanic',
    name: 'Vulkanik',
    bgClass:
      'bg-gradient-to-br from-zinc-100 via-stone-50 to-orange-50 dark:from-zinc-950 dark:via-stone-950 dark:to-orange-950/30',
    myBubbleClass:
      'bg-gradient-to-r from-zinc-900 to-orange-700 dark:from-orange-600 dark:to-red-700 text-white',
    swatchClass: 'bg-gradient-to-r from-zinc-800 to-orange-600',
  },
];

export const DISAPPEAR_OPTIONS: { seconds: number; label: string }[] = [
  { seconds: 0, label: 'Bağlı' },
  { seconds: 30, label: '30 saniyə' },
  { seconds: 300, label: '5 dəqiqə' },
  { seconds: 86400, label: '24 saat' },
];

export const STICKER_PACK: { id: string; emoji: string; label: string }[] = [
  { id: 'forsaj_fire', emoji: '🔥', label: 'Alov' },
  { id: 'forsaj_rocket', emoji: '🚀', label: 'VipAura' },
  { id: 'forsaj_heart', emoji: '❤️‍🔥', label: 'Sevgi' },
  { id: 'forsaj_laugh', emoji: '😂', label: 'Gülüş' },
  { id: 'forsaj_clap', emoji: '👏', label: 'Alqış' },
  { id: 'forsaj_cool', emoji: '😎', label: 'Əla' },
  { id: 'forsaj_100', emoji: '💯', label: '100%' },
  { id: 'forsaj_baku', emoji: '🏎️', label: 'Sürət' },
  { id: 'forsaj_party', emoji: '🥳', label: 'Təbrik' },
  { id: 'forsaj_star', emoji: '🌟', label: 'Ulduz' },
  { id: 'forsaj_coffee', emoji: '☕', label: 'Qəhvə' },
  { id: 'forsaj_wave', emoji: '👋', label: 'Salam' },
];

export const REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '🔥', '👍'];

export function looksLikeSpam(text: string): boolean {
  const lower = text.toLowerCase();
  const patterns = [
    /bit\.ly|tinyurl|t\.me\/\+|free\s+crypto|airdrop|casino|betting|qazanc\s+linki|pulsuz\s+pul/i,
    /(http:\/\/|https:\/\/).*(http:\/\/|https:\/\/)/i,
  ];
  return patterns.some((re) => re.test(lower));
}

export const ADMIN_TERMS_ERROR_AZ =
  'Profilin heç bir yerində "Admin", "Rəhbər", "Adminka", "Baş Admin" və oxşar ifadələr yazıla bilməz. Bu hüquq yalnız həm mavi tiki, həm də Admin səlahiyyəti olanlara aiddir.';

const RESERVED_ADMIN_STRIP_RE = /[\s._\-\u0307\u200b\u200c\u200d\ufeff]+/g;
const RESERVED_ADMIN_PATTERN =
  /([aа@4][dд][mм][iı1и][nн]|adminka|rehber|rəhbər|[mм][oö0о][dд][eе][rр][aа][tт][oö0о][rр])/i;

export function normalizeForAdminTermCheck(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(RESERVED_ADMIN_STRIP_RE, '')
    .replace(/[ıİI]/g, 'i')
    .replace(/[əƏ]/g, 'e')
    .replace(/[şŞ]/g, 's')
    .replace(/[çÇ]/g, 'c')
    .replace(/[ğĞ]/g, 'g')
    .replace(/[öÖ]/g, 'o')
    .replace(/[üÜ]/g, 'u')
    .replace(/а/g, 'a')
    .replace(/д/g, 'd')
    .replace(/м/g, 'm')
    .replace(/и/g, 'i')
    .replace(/н/g, 'n')
    .replace(/е/g, 'e')
    .replace(/о/g, 'o');
}

export function containsReservedAdminTerm(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const compact = normalizeForAdminTermCheck(raw);
  if (!compact) return false;
  return RESERVED_ADMIN_PATTERN.test(compact);
}

export function canWriteAdminTermsInProfile(
  isAdmin: boolean,
  isVerifiedBadge?: boolean
): boolean {
  return Boolean(isAdmin && isVerifiedBadge);
}

export function findProfileAdminTermField(fields: {
  username?: string;
  displayName?: string;
  bio?: string;
  website?: string;
  pronouns?: string;
  extraLinks?: string[];
  musicBanner?: string;
  accountCategory?: string;
}): string | null {
  if (containsReservedAdminTerm(fields.displayName)) return 'Ad və soyad';
  if (containsReservedAdminTerm(fields.username)) return 'İstifadəçi adı';
  if (containsReservedAdminTerm(fields.bio)) return 'Bio';
  if (containsReservedAdminTerm(fields.pronouns)) return 'Əvəzlik';
  if (containsReservedAdminTerm(fields.website)) return 'Veb sayt';
  if (
    Array.isArray(fields.extraLinks) &&
    fields.extraLinks.some((l) => containsReservedAdminTerm(l))
  ) {
    return 'Əlavə bağlantılar';
  }
  if (containsReservedAdminTerm(fields.musicBanner)) return 'Musiqi başlığı';
  if (containsReservedAdminTerm(fields.accountCategory)) return 'Kateqoriya';
  return null;
}

export const USERNAME_CHANGE_COOLDOWN_DAYS = 14;
export const USERNAME_CHANGE_COOLDOWN_MS =
  USERNAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export interface UsernameCooldownStatus {
  canChange: boolean;
  nextAllowedMs: number;
  remainingDays: number;
  remainingHours: number;
  formattedDate: string;
}

export function getUsernameChangeCooldown(
  usernameChangedAtMs?: number,
  nowMs = Date.now()
): UsernameCooldownStatus {
  if (!usernameChangedAtMs || usernameChangedAtMs <= 0) {
    return {
      canChange: true,
      nextAllowedMs: nowMs,
      remainingDays: 0,
      remainingHours: 0,
      formattedDate: '',
    };
  }
  const nextAllowedMs = usernameChangedAtMs + USERNAME_CHANGE_COOLDOWN_MS;
  const remainingMs = nextAllowedMs - nowMs;
  if (remainingMs <= 0) {
    return {
      canChange: true,
      nextAllowedMs,
      remainingDays: 0,
      remainingHours: 0,
      formattedDate: '',
    };
  }
  const totalHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  const remainingDays = Math.floor(totalHours / 24);
  const remainingHours = totalHours % 24;
  const formattedDate = new Date(nextAllowedMs).toLocaleDateString('az-AZ', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return {
    canChange: false,
    nextAllowedMs,
    remainingDays,
    remainingHours,
    formattedDate,
  };
}

export function formatUsernameCooldownErrorAz(
  status: UsernameCooldownStatus
): string {
  const waitText =
    status.remainingDays > 0
      ? `${status.remainingDays} gün${status.remainingHours > 0 ? ` ${status.remainingHours} saat` : ''}`
      : `${Math.max(1, status.remainingHours)} saat`;
  return `İstifadəçi adını hər ${USERNAME_CHANGE_COOLDOWN_DAYS} gündən bir dəyişə bilərsiniz. Yenidən dəyişmək üçün ${waitText} (${status.formattedDate}) gözləyin.`;
}

export function formatCompactCount(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000;
    const formatted = m >= 10 ? Math.floor(m).toString() : m.toFixed(1).replace(/\.0$/, '');
    return `${formatted}M`;
  }
  if (safe >= 10_000) {
    const k = safe / 1_000;
    const formatted = k >= 100 ? Math.floor(k).toString() : k.toFixed(1).replace(/\.0$/, '');
    return `${formatted}K`;
  }
  return safe.toLocaleString('az-AZ');
}
