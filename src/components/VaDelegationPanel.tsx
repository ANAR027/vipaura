import React, { useMemo, useState } from 'react';
import {
  Clock,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  X,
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
import {
  formatAzPhoneDisplay,
  HEAD_ADMIN_SELLER_ID,
  MAX_VA_TOPUP_SELLERS,
  normalizeAzWhatsAppPhone,
  VA_COIN_LOGO_URL,
  VA_WHATSAPP_DISPLAY,
  VA_WHATSAPP_NUMBER,
} from '../lib/vaWallet';
import {
  deleteVaTopupSeller,
  grantVaBalanceAdmin,
  revokeVaBalanceAdmin,
  upsertVaTopupSeller,
} from '../lib/vaWalletService';
import { VIPAURA_ADMIN_EMAIL } from '../lib/verificationService';
import type { UserProfile, VaBalanceAdmin, VaTopupSeller } from '../types';
import { AdminTermInlineSelect, AdminTermSelector } from './AdminTermSelector';
import { UserAvatar } from './MediaRenderer';

interface VaDelegationPanelProps {
  headAdminUid: string;
  headAdminEmail: string;
  creators: UserProfile[];
  vaBalanceAdmins: VaBalanceAdmin[];
  vaTopupSellers: VaTopupSeller[];
  onRefreshUsers?: () => Promise<void> | void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

export function VaDelegationPanel({
  headAdminUid,
  headAdminEmail,
  creators,
  vaBalanceAdmins,
  vaTopupSellers,
  onRefreshUsers,
  onFeedback,
  onError,
}: VaDelegationPanelProps) {
  const [search, setSearch] = useState('');
  const [directUid, setDirectUid] = useState('');
  const [directLabel, setDirectLabel] = useState('');
  const [directPhone, setDirectPhone] = useState('');
  const [labelByUid, setLabelByUid] = useState<Record<string, string>>({});
  const [phoneByUid, setPhoneByUid] = useState<Record<string, string>>({});
  const [selectedFinancePlanId, setSelectedFinancePlanId] =
    useState<AdminTermPlanId>(DEFAULT_ADMIN_TERM_PLAN_ID);
  const [financePlanByUid, setFinancePlanByUid] = useState<
    Record<string, AdminTermPlanId>
  >({});
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Seller redirect form state (max 50)
  const [editingSellerId, setEditingSellerId] = useState<string | null>(null);
  const [sellerLabel, setSellerLabel] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');
  const [sellerSortOrder, setSellerSortOrder] = useState('10');
  const [sellerActive, setSellerActive] = useState(true);
  const [sellerBusy, setSellerBusy] = useState(false);
  const [sellerBusyId, setSellerBusyId] = useState<string | null>(null);

  const vaAdminMap = useMemo(() => {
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

  const hasHeadAdminSeller = useMemo(
    () => vaTopupSellers.some((s) => s.id === HEAD_ADMIN_SELLER_ID),
    [vaTopupSellers]
  );

  const searchableUsers = useMemo(() => {
    const real = creators.filter(
      (u) => u.uid && !u.uid.startsWith('demo_') && u.uid !== headAdminUid
    );
    const q = search.trim().toLowerCase().replace(/^@/, '');
    if (!q) return real;
    return real.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [creators, headAdminUid, search]);

  const resetSellerForm = () => {
    setEditingSellerId(null);
    setSellerLabel('');
    setSellerPhone('');
    setSellerSortOrder(String(Math.min(999, (vaTopupSellers.length + 1) * 10)));
    setSellerActive(true);
  };

  const handleSaveSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    onFeedback('');
    const normalized = normalizeAzWhatsAppPhone(sellerPhone);
    if (!sellerLabel.trim()) {
      onError('Satıcı / Admin adını daxil edin.');
      return;
    }
    if (!normalized) {
      onError(
        'Düzgün WhatsApp nömrəsi daxil edin (məs: 994775799777 və ya 070 502 25 03).'
      );
      return;
    }
    if (!editingSellerId && vaTopupSellers.length >= MAX_VA_TOPUP_SELLERS) {
      onError(
        `Maksimum ${MAX_VA_TOPUP_SELLERS} yönləndirmə nömrəsi əlavə edilə bilər.`
      );
      return;
    }

    const existingSeller = editingSellerId
      ? vaTopupSellers.find((s) => s.id === editingSellerId)
      : undefined;

    setSellerBusy(true);
    try {
      const sortNum = Number.parseInt(sellerSortOrder, 10);
      await upsertVaTopupSeller({
        headAdminEmail,
        id: editingSellerId || undefined,
        label: sellerLabel.trim(),
        phoneRaw: sellerPhone.trim(),
        linkedUid: existingSeller?.linkedUid || '',
        linkedUsername: existingSeller?.linkedUsername || '',
        avatarUrl: existingSeller?.avatarUrl || '',
        active: sellerActive,
        sortOrder: Number.isFinite(sortNum) ? sortNum : 100,
        currentCount: vaTopupSellers.length,
      });
      onFeedback(
        editingSellerId
          ? `"${sellerLabel.trim()}" yönləndirmə nömrəsi yeniləndi (${formatAzPhoneDisplay(sellerPhone, normalized)}).`
          : `"${sellerLabel.trim()}" yönləndirmə nömrəsi əlavə edildi (${formatAzPhoneDisplay(sellerPhone, normalized)}).`
      );
      resetSellerForm();
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Yönləndirmə nömrəsi saxlanılarkən xəta baş verdi.'
      );
    } finally {
      setSellerBusy(false);
    }
  };

  const handleQuickAddHeadAdminSeller = async () => {
    setSellerBusy(true);
    onError('');
    onFeedback('');
    try {
      await upsertVaTopupSeller({
        headAdminEmail,
        id: HEAD_ADMIN_SELLER_ID,
        label: 'VİPaura Baş ADMİN',
        phoneRaw: VA_WHATSAPP_NUMBER,
        linkedUid: headAdminUid,
        linkedUsername: 'vipaura',
        avatarUrl: VA_COIN_LOGO_URL,
        active: true,
        sortOrder: 0,
        currentCount: vaTopupSellers.length,
      });
      onFeedback(
        `Baş Admin nömrəsi (${VA_WHATSAPP_DISPLAY}) siyahıya əlavə edildi.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Baş Admin nömrəsi əlavə edilə bilmədi.'
      );
    } finally {
      setSellerBusy(false);
    }
  };

  const handleToggleSellerActive = async (seller: VaTopupSeller) => {
    setSellerBusyId(seller.id);
    onError('');
    onFeedback('');
    try {
      await upsertVaTopupSeller({
        headAdminEmail,
        id: seller.id,
        label: seller.label,
        phoneRaw: seller.phone,
        linkedUid: seller.linkedUid,
        linkedUsername: seller.linkedUsername,
        avatarUrl: seller.avatarUrl,
        active: !seller.active,
        sortOrder: seller.sortOrder,
        currentCount: vaTopupSellers.length,
      });
      onFeedback(
        !seller.active
          ? `"${seller.label}" alıcılar üçün aktiv edildi.`
          : `"${seller.label}" alıcılardan müvəqqəti gizlədildi.`
      );
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Status dəyişdirilə bilmədi.'
      );
    } finally {
      setSellerBusyId(null);
    }
  };

  const handleDeleteSeller = async (seller: VaTopupSeller) => {
    setSellerBusyId(seller.id);
    onError('');
    onFeedback('');
    try {
      await deleteVaTopupSeller({ headAdminEmail, sellerId: seller.id });
      if (editingSellerId === seller.id) resetSellerForm();
      onFeedback(`"${seller.label}" yönləndirmə nömrəsi silindi.`);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Nömrə silinərkən xəta baş verdi.'
      );
    } finally {
      setSellerBusyId(null);
    }
  };

  const handleStartEditSeller = (seller: VaTopupSeller) => {
    setEditingSellerId(seller.id);
    setSellerLabel(seller.label);
    setSellerPhone(seller.displayPhone || seller.phone);
    setSellerSortOrder(String(seller.sortOrder));
    setSellerActive(seller.active);
    onError('');
    onFeedback('');
  };

  const handleGrant = async (target: UserProfile, explicitLabel?: string) => {
    const existingAdm = vaAdminMap.get(target.uid);
    const existingSeller = sellerByLinkedUid.get(target.uid);
    const chosenLabel =
      (explicitLabel ?? labelByUid[target.uid] ?? existingAdm?.adminLabel ?? '')
        .trim() ||
      target.displayName ||
      `@${target.username}`;
    const rawPhone = (
      phoneByUid[target.uid] !== undefined
        ? phoneByUid[target.uid]
        : existingAdm?.displayPhone ||
          existingAdm?.phone ||
          existingSeller?.displayPhone ||
          ''
    ).trim();

    const chosenPlan =
      getAdminPlanById(financePlanByUid[target.uid] || selectedFinancePlanId) ||
      ADMIN_TERM_PLANS[4];
    setBusyUid(target.uid);
    onError('');
    onFeedback('');
    try {
      await grantVaBalanceAdmin({
        headAdminUid,
        headAdminEmail,
        targetProfile: target,
        customLabel: chosenLabel,
        phone: rawPhone,
        plan: chosenPlan,
      });
      setLabelByUid((prev) => ({ ...prev, [target.uid]: '' }));
      setPhoneByUid((prev) => {
        const next = { ...prev };
        delete next[target.uid];
        return next;
      });
      const phoneNote = rawPhone
        ? ` WhatsApp yönləndirmə nömrəsi (${formatAzPhoneDisplay(rawPhone)}) da əlavə edildi.`
        : '';
      onFeedback(
        `"${chosenLabel}" (@${target.username}) hesabına "${formatAdminPlanOption(chosenPlan)}" müddətinə Maliyyə / VA Balans yetkisi verildi.${phoneNote}`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'VA balans yetkisi verilərkən xəta baş verdi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleRevoke = async (uid: string, label: string, username: string) => {
    setBusyUid(uid);
    onError('');
    onFeedback('');
    try {
      await revokeVaBalanceAdmin(headAdminUid, uid);
      const linkedSeller = vaTopupSellers.find((s) => s.id === `user_${uid}`);
      if (linkedSeller) {
        await deleteVaTopupSeller({
          headAdminEmail,
          sellerId: linkedSeller.id,
        }).catch(() => {});
      }
      onFeedback(
        `"${label}" (@${username}) hesabından VA balans artırma yetkisi ləğv edildi.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'VA balans yetkisi ləğv edilərkən xəta baş verdi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleGrantByUid = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = directUid.trim();
    if (!uid) return;
    setBusyUid('__direct__');
    onError('');
    onFeedback('');
    try {
      if (uid === headAdminUid) {
        throw new Error('Baş Admin hesabı artıq tam VA səlahiyyətinə malikdir.');
      }
      const profile = await fetchUserProfileById(uid);
      if (!profile) {
        throw new Error('Bu UID ilə istifadəçi profili tapılmadı.');
      }
      const chosenLabel =
        directLabel.trim() || profile.displayName || `@${profile.username}`;
      const chosenPlan =
        getAdminPlanById(selectedFinancePlanId) || ADMIN_TERM_PLANS[4];
      await grantVaBalanceAdmin({
        headAdminUid,
        headAdminEmail,
        targetProfile: profile,
        customLabel: chosenLabel,
        phone: directPhone.trim(),
        plan: chosenPlan,
      });
      setDirectUid('');
      setDirectLabel('');
      setDirectPhone('');
      onFeedback(
        `"${chosenLabel}" (@${profile.username}) hesabına "${formatAdminPlanOption(chosenPlan)}" müddətinə Maliyyə yetkisi verildi${
          directPhone.trim()
            ? ` və ${formatAzPhoneDisplay(directPhone.trim())} nömrəsi yönləndirmə siyahısına əlavə edildi`
            : ''
        }.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'UID üzrə VA yetkisi verilə bilmədi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleRefresh = async () => {
    if (!onRefreshUsers || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshUsers();
    } finally {
      setRefreshing(false);
    }
  };

  const normalizedPreview = normalizeAzWhatsAppPhone(sellerPhone);

  return (
    <div className="space-y-5">
      {/* Authority Notice */}
      <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-violet-950/90 via-zinc-950 to-amber-950/45 p-4 text-white space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300">
          <Crown className="w-4 h-4 shrink-0" />
          <img
            src={VA_COIN_LOGO_URL}
            alt="VA"
            className="w-5 h-5 rounded-full object-cover ring-1 ring-amber-400/80"
          />
          <span>
            VA Yetki & Yönləndirmə Nömrələri — Yalnız Baş Admin ({VIPAURA_ADMIN_EMAIL})
          </span>
        </div>
        <p className="text-xs text-zinc-200 leading-relaxed">
          Maksimum <strong>{MAX_VA_TOPUP_SELLERS} ədəd</strong> WhatsApp yönləndirmə nömrəsi əlavə edə bilərsiniz. VA almaq istəyən istifadəçi &ldquo;VA al&rdquo; bölməsində istədiyi admini seçib birbaşa həmin nömrəyə yönləndiriləcək. Aşağıdan istənilən adminə <strong>Maliyyə yetkisi</strong> verib nömrəsini təyin edə bilərsiniz.
        </p>
      </div>

      {/* Redirect Phone Numbers Manager (Max 50) */}
      <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-zinc-900/55 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-emerald-500 shrink-0" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-100 tabular-nums">
              VA Alış Yönləndirmə Nömrələri ({vaTopupSellers.length} / {MAX_VA_TOPUP_SELLERS})
            </h3>
          </div>
          {!hasHeadAdminSeller && (
            <button
              type="button"
              disabled={sellerBusy || vaTopupSellers.length >= MAX_VA_TOPUP_SELLERS}
              onClick={() => void handleQuickAddHeadAdminSeller()}
              className="min-h-[34px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Baş Admin ({VA_WHATSAPP_DISPLAY}) əlavə et</span>
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => void handleSaveSeller(e)}
          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
              {editingSellerId
                ? 'Yönləndirmə nömrəsini redaktə et'
                : 'Yeni yönləndirmə nömrəsi əlavə et'}
            </span>
            {editingSellerId && (
              <button
                type="button"
                onClick={resetSellerForm}
                className="text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Ləğv et
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_76px] gap-2">
            <input
              type="text"
              maxLength={60}
              value={sellerLabel}
              onChange={(e) => setSellerLabel(e.target.value)}
              placeholder="Ad (məs: VİPaura Baş ADMİN, Günel Adminka)"
              className="min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus:outline-none focus:border-emerald-500"
            />
            <input
              type="tel"
              maxLength={32}
              value={sellerPhone}
              onChange={(e) => setSellerPhone(e.target.value)}
              placeholder="Nömrə (məs: 070 502 25 03)"
              className="min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus:outline-none focus:border-emerald-500 tabular-nums"
            />
            <input
              type="number"
              min={0}
              max={1000}
              value={sellerSortOrder}
              onChange={(e) => setSellerSortOrder(e.target.value)}
              title="Sıra nömrəsi (kiçik olan yuxarıda görünür)"
              placeholder="Sıra"
              className="min-h-[42px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus:outline-none focus:border-emerald-500 tabular-nums"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={sellerActive}
                  onChange={(e) => setSellerActive(e.target.checked)}
                  className="rounded accent-emerald-500"
                />
                Alıcılara görünsün
              </label>
              {normalizedPreview && (
                <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                  wa.me/{normalizedPreview}
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={
                sellerBusy ||
                (!editingSellerId && vaTopupSellers.length >= MAX_VA_TOPUP_SELLERS)
              }
              className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {sellerBusy
                  ? 'Saxlanır...'
                  : editingSellerId
                    ? 'Yadda saxla'
                    : 'Nömrə əlavə et'}
              </span>
            </button>
          </div>
        </form>

        {vaTopupSellers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-4 text-xs text-zinc-500 dark:text-zinc-400">
            Hələ əlavə nömrə yoxdur. Standart olaraq alıcılar Baş Admin ({VA_WHATSAPP_DISPLAY}) nömrəsinə yönləndirilir. Yuxarıdan {MAX_VA_TOPUP_SELLERS} ədədə qədər admin/satıcı nömrəsi əlavə edə bilərsiniz.
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {vaTopupSellers.map((s) => {
              const rowBusy = sellerBusyId === s.id;
              return (
                <div
                  key={s.id}
                  className={`rounded-xl border p-2.5 flex flex-wrap items-center justify-between gap-2 ${
                    s.active
                      ? 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950'
                      : 'border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-100/70 dark:bg-zinc-900/40 opacity-70'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 overflow-hidden">
                      {s.avatarUrl ? (
                        <img
                          src={s.avatarUrl}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Phone className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100 truncate">
                          {s.label}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 tabular-nums">
                          #{s.sortOrder}
                        </span>
                        {!s.active && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300">
                            Gizli
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono truncate">
                        {s.displayPhone} · wa.me/{s.phone}
                        {s.linkedUsername ? ` · @${s.linkedUsername}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={rowBusy}
                      onClick={() => handleStartEditSeller(s)}
                      title="Redaktə et"
                      className="min-h-[34px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Düzəlt</span>
                    </button>
                    <button
                      type="button"
                      disabled={rowBusy}
                      onClick={() => void handleToggleSellerActive(s)}
                      title={s.active ? 'Gizlət' : 'Aktiv et'}
                      className="min-h-[34px] w-[34px] rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      {s.active ? (
                        <Eye className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={rowBusy}
                      onClick={() => void handleDeleteSeller(s)}
                      title="Sil"
                      className="min-h-[34px] w-[34px] rounded-lg border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Finance Term Plan Selector */}
      <AdminTermSelector
        title="Maliyyə yetkisi müddətini seçin"
        selectedPlanId={selectedFinancePlanId}
        onChange={setSelectedFinancePlanId}
        accent="violet"
      />

      {/* Active VA Balance Admins */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 tabular-nums">
          Maliyyə / VA Artırma Yetkisi Olan Adminlər ({vaBalanceAdmins.length})
        </h3>

        {vaBalanceAdmins.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-5 text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2">
            <KeyRound className="w-4 h-4 shrink-0 text-amber-500" />
            <span>
              Hazırda sizdən başqa VA balans artırma yetkisi olan şəxs yoxdur. Aşağıdan istifadəçi seçib ad, müddət və WhatsApp nömrəsi yazaraq yetki verə bilərsiniz.
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {vaBalanceAdmins.map((adm) => {
              const busy = busyUid === adm.uid;
              const linkedSeller = sellerByLinkedUid.get(adm.uid);
              const shownPhone =
                adm.displayPhone || linkedSeller?.displayPhone || '';
              const expired = isTermExpired(adm.expiresAtMs);
              const quota = getVaQuotaStatus(adm);
              const handleRenewFinance = async () => {
                const found = creators.find((c) => c.uid === adm.uid);
                const profile: UserProfile = found || {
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
                await handleGrant(profile, adm.adminLabel);
              };
              return (
                <div
                  key={adm.uid}
                  className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 ${
                    expired || quota.exhausted
                      ? 'border-rose-500/40 bg-rose-500/5'
                      : 'border-amber-500/30 bg-amber-500/5 dark:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        src={adm.avatarUrl}
                        name={adm.displayName || adm.username}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-zinc-950 dark:text-zinc-50 truncate">
                            {adm.adminLabel}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300 tabular-nums">
                            {adm.planLabel
                              ? `${adm.planLabel}${
                                  adm.planPriceAzn
                                    ? ` · ${formatAdminPlanPriceAzn(adm.planPriceAzn)}`
                                    : ''
                                }`
                              : 'Maliyyə yetkisi'}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded tabular-nums inline-flex items-center gap-1 ${
                              expired
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {formatRemainingTermAz(adm.expiresAtMs)}
                          </span>
                          {shownPhone && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 tabular-nums">
                              {shownPhone}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                          @{adm.username} · {adm.displayName} ·{' '}
                          {formatRelativeTimeAz(adm.createdAtMs)}
                          {adm.expiresAtMs && adm.expiresAtMs > 0
                            ? ` · Bitmə: ${formatExpiryDateAz(adm.expiresAtMs)}`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRenewFinance()}
                      className="min-h-[38px] px-3 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 text-violet-700 dark:text-violet-200 disabled:opacity-50 text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      Müddəti yenilə
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleRevoke(adm.uid, adm.adminLabel, adm.username)
                      }
                      className="min-h-[38px] px-3.5 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <UserMinus className="w-4 h-4" />
                      <span>{busy ? 'Gözləyin...' : 'Yetkini götür'}</span>
                    </button>
                    </div>
                  </div>

                  {quota.hasQuota ? (
                    <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white/70 dark:bg-zinc-950/70 p-2.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold tabular-nums">
                        <span className={quota.exhausted ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-700 dark:text-zinc-200'}>
                          Satış limiti: {formatAdminPlanPriceAzn(quota.usedSalesAzn)} / {formatAdminPlanPriceAzn(quota.maxSalesAzn)} ({quota.usedSalesVa.toLocaleString('az-AZ')} / {quota.maxSalesVa.toLocaleString('az-AZ')} VA)
                        </span>
                        <span className={quota.exhausted ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}>
                          {quota.exhausted
                            ? 'Limit dolub — yeniləmək lazımdır'
                            : `Qalan: ${formatAdminPlanPriceAzn(quota.remainingAzn)} (${quota.remainingVa.toLocaleString('az-AZ')} VA)`}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            quota.exhausted
                              ? 'bg-rose-500'
                              : quota.percentUsed >= 80
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                          style={{ width: `${quota.percentUsed}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Köhnə təyinat (limitsiz). Satış limiti tətbiq etmək üçün &ldquo;Müddəti yenilə&rdquo; düyməsini sıxın.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Grant by Direct UID */}
      <form
        onSubmit={(e) => void handleGrantByUid(e)}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2.5"
      >
        <div className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
          UID ilə birbaşa Maliyyə / VA yetkisi və əlaqə nömrəsi ver
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2">
          <input
            type="text"
            value={directUid}
            onChange={(e) => setDirectUid(e.target.value)}
            placeholder="İstifadəçi UID..."
            className="min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
          />
          <input
            type="text"
            maxLength={60}
            value={directLabel}
            onChange={(e) => setDirectLabel(e.target.value)}
            placeholder="Admin adı (məs: Günel Adminka)"
            className="min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
          />
          <input
            type="tel"
            maxLength={32}
            value={directPhone}
            onChange={(e) => setDirectPhone(e.target.value)}
            placeholder="WhatsApp (məs: 070 502 25 03)"
            className="min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-emerald-500 tabular-nums"
          />
          <button
            type="submit"
            disabled={!directUid.trim() || busyUid === '__direct__'}
            className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>{busyUid === '__direct__' ? 'Yoxlanır...' : 'Yetki ver'}</span>
          </button>
        </div>
      </form>

      {/* Registered Users Search & Assign */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 tabular-nums">
            İstifadəçilər ({searchableUsers.length})
          </h3>
          {onRefreshUsers && (
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>Yenilə</span>
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="@istifadəçi adı, ad və ya UID ilə axtar..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
          />
        </div>

        {searchableUsers.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
            Axtarışa uyğun qeydiyyatlı istifadəçi tapılmadı.
          </div>
        ) : (
          <div className="space-y-2">
            {searchableUsers.map((u) => {
              const existing = vaAdminMap.get(u.uid);
              const linkedSeller = sellerByLinkedUid.get(u.uid);
              const busy = busyUid === u.uid;
              return (
                <div
                  key={u.uid}
                  className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2.5 min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        src={u.avatarUrl}
                        name={u.displayName || u.username}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">
                          {u.displayName}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          @{u.username}
                          {existing ? ` · Aktiv: ${existing.adminLabel}` : ''}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={60}
                      value={
                        labelByUid[u.uid] !== undefined
                          ? labelByUid[u.uid]
                          : existing?.adminLabel || ''
                      }
                      onChange={(e) =>
                        setLabelByUid((prev) => ({
                          ...prev,
                          [u.uid]: e.target.value,
                        }))
                      }
                      placeholder="Ad (məs: Günel Adminka)"
                      className="flex-1 min-w-[140px] min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="tel"
                      maxLength={32}
                      value={
                        phoneByUid[u.uid] !== undefined
                          ? phoneByUid[u.uid]
                          : existing?.displayPhone ||
                            linkedSeller?.displayPhone ||
                            ''
                      }
                      onChange={(e) =>
                        setPhoneByUid((prev) => ({
                          ...prev,
                          [u.uid]: e.target.value,
                        }))
                      }
                      placeholder="WhatsApp (070 502 25 03)"
                      className="flex-1 min-w-[130px] min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:border-emerald-500 tabular-nums"
                    />
                    <AdminTermInlineSelect
                      ariaLabel="Maliyyə müddəti"
                      value={financePlanByUid[u.uid] || selectedFinancePlanId}
                      onChange={(nextPlan) =>
                        setFinancePlanByUid((prev) => ({
                          ...prev,
                          [u.uid]: nextPlan,
                        }))
                      }
                    />

                    {existing ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleGrant(u)}
                          className="min-h-[38px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          Yenilə
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleRevoke(
                              u.uid,
                              existing.adminLabel,
                              u.username
                            )
                          }
                          className="min-h-[38px] px-3 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          Götür
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleGrant(u)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-amber-500 hover:opacity-95 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{busy ? '...' : 'Maliyyə yetkisi ver'}</span>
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
  );
}
