export const VA_COIN_LOGO_URL =
  '/assets/aistudio/b3cb5e65-39ee-436d-9a6a-c06e32a62a3c_397f35a4.png';

export const VA_WHATSAPP_NUMBER = '994775799777';
export const VA_WHATSAPP_DISPLAY = '+994 77 579 97 77';
export const MAX_VA_TOPUP_SELLERS = 50;
export const HEAD_ADMIN_SELLER_ID = 'head_admin';

export const VA_WALLET_ID_RE = /^VA-[0-9]{3}-[0-9]{3}-[A-Z]{3}$/;

export function normalizeAzWhatsAppPhone(raw: string): string {
  let digits = (raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length === 10 && digits.startsWith('0')) {
    digits = `994${digits.slice(1)}`;
  } else if (digits.length === 9) {
    digits = `994${digits}`;
  }
  if (digits.length < 9 || digits.length > 15) return '';
  return digits;
}

export function formatAzPhoneDisplay(raw: string, normalized?: string): string {
  const trimmed = (raw || '').trim();
  const digits = normalized || normalizeAzWhatsAppPhone(trimmed);
  if (digits.length === 12 && digits.startsWith('994')) {
    const op = digits.slice(3, 5);
    const p1 = digits.slice(5, 8);
    const p2 = digits.slice(8, 10);
    const p3 = digits.slice(10, 12);
    return `+994 ${op} ${p1} ${p2} ${p3}`;
  }
  if (trimmed) return trimmed.slice(0, 32);
  return digits ? `+${digits}` : '';
}

export interface VaPackage {
  id: string;
  coins: number;
  priceAzn: number;
  bonusCoins?: number;
  popular?: boolean;
}

export const VA_PACKAGES: VaPackage[] = [
  { id: 'va_50', coins: 50, priceAzn: 1 },
  { id: 'va_100', coins: 100, priceAzn: 2 },
  { id: 'va_200', coins: 200, priceAzn: 4 },
  { id: 'va_300', coins: 300, priceAzn: 6 },
  { id: 'va_400', coins: 400, priceAzn: 8 },
  { id: 'va_600', coins: 600, priceAzn: 10, bonusCoins: 100, popular: true },
  { id: 'va_700', coins: 700, priceAzn: 12, bonusCoins: 100 },
  { id: 'va_800', coins: 800, priceAzn: 14, bonusCoins: 100 },
  { id: 'va_900', coins: 900, priceAzn: 16, bonusCoins: 100 },
  { id: 'va_1000', coins: 1000, priceAzn: 18, bonusCoins: 100 },
  { id: 'va_1150', coins: 1150, priceAzn: 20, bonusCoins: 150, popular: true },
];

export const ALLOWED_VA_GIFT_COSTS = new Set<number>([1, 2, 5, 10, 15, 25, 50]);

function randomInt(max: number): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Generates a unique-format permanent VA Wallet ID such as "VA-777-765-ALH".
 * The "VA-" prefix never changes; the remaining digits and uppercase letters
 * are generated randomly once per user and locked in Firestore.
 */
export function generateVaWalletCode(): string {
  const part1 = String(randomInt(1000)).padStart(3, '0');
  const part2 = String(randomInt(1000)).padStart(3, '0');
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const part3 =
    letters[randomInt(26)] + letters[randomInt(26)] + letters[randomInt(26)];
  return `VA-${part1}-${part2}-${part3}`;
}

export function normalizeVaWalletCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^VA(?!-)/, 'VA-');
}

export function formatVaAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  return safe.toLocaleString('az-AZ');
}

export const CUSTOM_VA_RATE_PER_AZN = 50;
export const MIN_VA_PURCHASE = 50;

export function calculateCustomVaPriceAzn(
  coins: number,
  rateVaPerAzn: number = CUSTOM_VA_RATE_PER_AZN
): number {
  const safe = Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;
  const safeRate =
    Number.isFinite(rateVaPerAzn) && rateVaPerAzn >= 1
      ? Math.floor(rateVaPerAzn)
      : CUSTOM_VA_RATE_PER_AZN;
  if (safe === 0) return 0;
  return Math.round((safe / safeRate) * 100) / 100;
}

export function buildVaWhatsAppUrl(params: {
  pkg?: VaPackage | null;
  walletId?: string;
  username?: string;
  phoneNumber?: string;
  sellerLabel?: string;
  rateVaPerAzn?: number;
}): string {
  const targetPhone =
    normalizeAzWhatsAppPhone(params.phoneNumber || '') || VA_WHATSAPP_NUMBER;
  const safeRate =
    params.rateVaPerAzn &&
    Number.isFinite(params.rateVaPerAzn) &&
    params.rateVaPerAzn >= 1
      ? Math.floor(params.rateVaPerAzn)
      : CUSTOM_VA_RATE_PER_AZN;
  const walletLine = params.walletId ? `Kaşlok İD: ${params.walletId}` : '';
  const userLine = params.username ? `İstifadəçi: @${params.username}` : '';
  const sellerLine = params.sellerLabel ? `Satıcı: ${params.sellerLabel}` : '';
  const pkgLine = params.pkg
    ? params.pkg.id === 'custom'
      ? `Xüsusi miqdar: ${formatVaAmount(params.pkg.coins)} VA — ${formatAzn(params.pkg.priceAzn)} (${safeRate} VA = 1 AZN)`
      : `Paket: ${formatVaAmount(params.pkg.coins)} VA — ${formatAzn(params.pkg.priceAzn)}`
    : 'VA balans paketi almaq istəyirəm.';

  const lines = [
    'Salam! VipAura hesabıma VA balans almaq istəyirəm.',
    sellerLine,
    pkgLine,
    userLine,
    walletLine,
  ].filter(Boolean);

  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(
    lines.join('\n')
  )}`;
}

export function estimateAznFromVa(
  coins: number,
  packages: VaPackage[] = VA_PACKAGES,
  rateVaPerAzn: number = CUSTOM_VA_RATE_PER_AZN
): number {
  const safe = Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;
  if (safe === 0) return 0;
  const list = packages.length > 0 ? packages : VA_PACKAGES;
  const exact = list.find((p) => p.coins === safe);
  if (exact) return exact.priceAzn;
  const safeRate =
    Number.isFinite(rateVaPerAzn) && rateVaPerAzn >= 1
      ? Math.floor(rateVaPerAzn)
      : CUSTOM_VA_RATE_PER_AZN;
  return Math.round((safe / safeRate) * 100) / 100;
}

export const VA_CASHOUT_COMMISSION_RATE = 0.3;

export function isValidVaGiftCostAmount(cost: number): boolean {
  return Number.isInteger(cost) && cost >= 1 && cost <= 1_000_000;
}

export interface VaCashoutCalculation {
  grossVa: number;
  grossAzn: number;
  commissionVa: number;
  commissionAzn: number;
  netVa: number;
  netAzn: number;
  commissionRatePercent: number;
}

export function calculateVaCashout(
  coins: number,
  packages: VaPackage[] = VA_PACKAGES,
  rateVaPerAzn: number = CUSTOM_VA_RATE_PER_AZN
): VaCashoutCalculation {
  const grossVa = Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;
  const grossAzn = estimateAznFromVa(grossVa, packages, rateVaPerAzn);
  const commissionVa = Math.round(grossVa * VA_CASHOUT_COMMISSION_RATE);
  const netVa = Math.max(0, grossVa - commissionVa);
  const commissionAzn =
    Math.round(grossAzn * VA_CASHOUT_COMMISSION_RATE * 100) / 100;
  const netAzn = Math.max(0, Math.round((grossAzn - commissionAzn) * 100) / 100);
  return {
    grossVa,
    grossAzn,
    commissionVa,
    commissionAzn,
    netVa,
    netAzn,
    commissionRatePercent: Math.round(VA_CASHOUT_COMMISSION_RATE * 100),
  };
}

export function buildVaCashoutWhatsAppUrl(params: {
  coins: number;
  walletId?: string;
  username?: string;
  phoneNumber?: string;
  sellerLabel?: string;
  packages?: VaPackage[];
  rateVaPerAzn?: number;
}): string {
  const targetPhone =
    normalizeAzWhatsAppPhone(params.phoneNumber || '') || VA_WHATSAPP_NUMBER;
  const calc = calculateVaCashout(
    params.coins,
    params.packages,
    params.rateVaPerAzn
  );
  const sellerLine = params.sellerLabel ? `Satıcı admin: ${params.sellerLabel}` : '';
  const userLine = params.username ? `İstifadəçi: @${params.username}` : '';
  const walletLine = params.walletId ? `Kaşlok İD: ${params.walletId}` : '';

  const lines = [
    `Salam! Balansımda ${formatVaAmount(calc.grossVa)} VA var, nağdlaşdırmaq istəyirəm.`,
    `Ümumi məbləğ: ${formatVaAmount(calc.grossVa)} VA (${formatAzn(calc.grossAzn)})`,
    `Komissiya (${calc.commissionRatePercent}%): -${formatVaAmount(calc.commissionVa)} VA (-${formatAzn(calc.commissionAzn)})`,
    `Çatacaq xalis məbləğ: ${formatVaAmount(calc.netVa)} VA (${formatAzn(calc.netAzn)})`,
    sellerLine,
    userLine,
    walletLine,
  ].filter(Boolean);

  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(
    lines.join('\n')
  )}`;
}

export function formatAzn(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  const isWhole = Math.abs(safe - Math.round(safe)) < 0.005;
  return `${safe.toLocaleString('az-AZ', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })} AZN`;
}

