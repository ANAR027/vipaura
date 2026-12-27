export type AdminTermPlanId =
  | '3d'
  | '7d'
  | '14d'
  | '22d'
  | '30d'
  | '3m'
  | '6m'
  | '1y';

export const VA_BASE_PER_AZN = 50;

export interface AdminTermPlan {
  id: AdminTermPlanId;
  label: string;
  days: number;
  priceAzn: number;
  maxSalesAzn: number;
  maxSalesVa: number;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export const ADMIN_TERM_PLANS: AdminTermPlan[] = [
  { id: '3d', label: '3 gün', days: 3, priceAzn: 100, maxSalesAzn: 200, maxSalesVa: 200 * VA_BASE_PER_AZN },
  { id: '7d', label: '7 gün', days: 7, priceAzn: 200, maxSalesAzn: 400, maxSalesVa: 400 * VA_BASE_PER_AZN },
  { id: '14d', label: '14 gün', days: 14, priceAzn: 400, maxSalesAzn: 800, maxSalesVa: 800 * VA_BASE_PER_AZN },
  { id: '22d', label: '22 gün', days: 22, priceAzn: 600, maxSalesAzn: 1200, maxSalesVa: 1200 * VA_BASE_PER_AZN },
  { id: '30d', label: '30 gün', days: 30, priceAzn: 800, maxSalesAzn: 1600, maxSalesVa: 1600 * VA_BASE_PER_AZN },
  { id: '3m', label: '3 aylıq', days: 90, priceAzn: 2350, maxSalesAzn: 4700, maxSalesVa: 4700 * VA_BASE_PER_AZN },
  { id: '6m', label: '6 ay', days: 180, priceAzn: 4700, maxSalesAzn: 9400, maxSalesVa: 9400 * VA_BASE_PER_AZN },
  { id: '1y', label: '1 il', days: 365, priceAzn: 9300, maxSalesAzn: 19000, maxSalesVa: 19000 * VA_BASE_PER_AZN },
];

export const DEFAULT_ADMIN_TERM_PLAN_ID: AdminTermPlanId = '30d';

export function getAdminPlanById(
  id?: string | null
): AdminTermPlan | undefined {
  if (!id) return undefined;
  return ADMIN_TERM_PLANS.find((p) => p.id === id);
}

export function formatAdminPlanPriceAzn(price: number): string {
  const safe = Number.isFinite(price) ? Math.max(0, price) : 0;
  return `${safe.toLocaleString('az-AZ', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} AZN`;
}

export function formatAdminPlanOption(plan: AdminTermPlan): string {
  return `${plan.label} — ${formatAdminPlanPriceAzn(plan.priceAzn)} (Limit: ${formatAdminPlanPriceAzn(plan.maxSalesAzn)})`;
}

export interface VaQuotaStatus {
  hasQuota: boolean;
  maxSalesAzn: number;
  maxSalesVa: number;
  usedSalesAzn: number;
  usedSalesVa: number;
  remainingAzn: number;
  remainingVa: number;
  percentUsed: number;
  exhausted: boolean;
}

export function getVaQuotaStatus(adm?: {
  maxSalesAzn?: number;
  maxSalesVa?: number;
  usedSalesAzn?: number;
  usedSalesVa?: number;
} | null): VaQuotaStatus {
  const maxSalesVa =
    adm && typeof adm.maxSalesVa === 'number' && Number.isFinite(adm.maxSalesVa)
      ? Math.max(0, Math.floor(adm.maxSalesVa))
      : 0;
  const maxSalesAzn =
    adm && typeof adm.maxSalesAzn === 'number' && Number.isFinite(adm.maxSalesAzn)
      ? Math.max(0, adm.maxSalesAzn)
      : maxSalesVa > 0
        ? Math.round((maxSalesVa / VA_BASE_PER_AZN) * 100) / 100
        : 0;
  if (!adm || maxSalesVa <= 0) {
    return {
      hasQuota: false,
      maxSalesAzn: 0,
      maxSalesVa: 0,
      usedSalesAzn: 0,
      usedSalesVa: 0,
      remainingAzn: Infinity,
      remainingVa: Infinity,
      percentUsed: 0,
      exhausted: false,
    };
  }
  const usedSalesVa =
    typeof adm.usedSalesVa === 'number' && Number.isFinite(adm.usedSalesVa)
      ? Math.max(0, Math.floor(adm.usedSalesVa))
      : 0;
  const usedSalesAzn =
    typeof adm.usedSalesAzn === 'number' && Number.isFinite(adm.usedSalesAzn)
      ? Math.max(0, Math.round(adm.usedSalesAzn * 100) / 100)
      : 0;
  const remainingVa = Math.max(0, maxSalesVa - usedSalesVa);
  const remainingAzn =
    maxSalesAzn > 0
      ? Math.max(0, Math.round((maxSalesAzn - usedSalesAzn) * 100) / 100)
      : Math.max(0, Math.round((remainingVa / VA_BASE_PER_AZN) * 100) / 100);
  const percentUsed = Math.min(
    100,
    Math.max(0, Math.round((usedSalesVa / maxSalesVa) * 100))
  );
  return {
    hasQuota: true,
    maxSalesAzn,
    maxSalesVa,
    usedSalesAzn,
    usedSalesVa,
    remainingAzn,
    remainingVa,
    percentUsed,
    exhausted: remainingVa <= 0 || (maxSalesAzn > 0 && remainingAzn <= 0),
  };
}

export function computeExpiryMsFromPlan(
  plan: AdminTermPlan,
  fromMs = Date.now()
): number {
  return Math.floor(fromMs + plan.days * DAY_MS);
}

export function isTermExpired(
  expiresAtMs?: number,
  nowMs = Date.now()
): boolean {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs) || expiresAtMs <= 0) {
    return false;
  }
  return nowMs >= expiresAtMs;
}

export function formatRemainingTermAz(
  expiresAtMs?: number,
  nowMs = Date.now()
): string {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs) || expiresAtMs <= 0) {
    return 'Müddətsiz';
  }
  const diff = expiresAtMs - nowMs;
  if (diff <= 0) {
    return 'Müddəti bitib';
  }
  const totalMinutes = Math.ceil(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return hours > 0 ? `${days} gün ${hours} saat qalıb` : `${days} gün qalıb`;
  }
  if (hours > 0) {
    return `${hours} saat ${minutes} dəq qalıb`;
  }
  return `${minutes} dəqiqə qalıb`;
}

export function formatExpiryDateAz(expiresAtMs?: number): string {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs) || expiresAtMs <= 0) {
    return '';
  }
  const d = new Date(expiresAtMs);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
}
