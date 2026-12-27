import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  Copy,
  Crown,
  Eye,
  EyeOff,
  History,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { useVaBalanceVisibility } from '../hooks/useVaBalanceVisibility';
import {
  buildVaCashoutWhatsAppUrl,
  buildVaWhatsAppUrl,
  calculateCustomVaPriceAzn,
  calculateVaCashout,
  CUSTOM_VA_RATE_PER_AZN,
  formatAzn,
  formatVaAmount,
  HEAD_ADMIN_SELLER_ID,
  MIN_VA_PURCHASE,
  normalizeAzWhatsAppPhone,
  VA_COIN_LOGO_URL,
  VA_PACKAGES,
  VA_WHATSAPP_DISPLAY,
  VA_WHATSAPP_NUMBER,
  type VaPackage,
} from '../lib/vaWallet';
import { subscribeUserVaTransactions } from '../lib/vaWalletService';
import { resolveWalletLastEvents, VaHistoryPanel } from './VaHistoryPanel';
import type {
  UserProfile,
  VaPackageConfig,
  VaTopupSeller,
  VaTransaction,
  VaWallet,
} from '../types';

export type VaWalletModalTab = 'buy' | 'cashout' | 'history';

interface VaWalletModalProps {
  profile: UserProfile;
  wallet: VaWallet | null;
  sellers?: VaTopupSeller[];
  packages?: VaPackageConfig[];
  customRateVaPerAzn?: number;
  minSuggestedCoins?: number;
  initialTab?: VaWalletModalTab;
  notice?: string;
  onClose: () => void;
}

export function VaWalletModal({
  profile,
  wallet,
  sellers = [],
  packages = [],
  customRateVaPerAzn,
  minSuggestedCoins,
  initialTab = 'buy',
  notice,
  onClose,
}: VaWalletModalProps) {
  const effectivePackages = useMemo<VaPackage[]>(() => {
    const activeRemote = packages.filter((p) => p.active);
    if (activeRemote.length > 0) {
      return activeRemote.map((p) => ({
        id: p.id,
        coins: p.coins,
        priceAzn: p.priceAzn,
        bonusCoins: p.bonusCoins > 0 ? p.bonusCoins : undefined,
        popular: p.popular,
      }));
    }
    return VA_PACKAGES;
  }, [packages]);

  const effectiveCustomRate =
    customRateVaPerAzn &&
    Number.isFinite(customRateVaPerAzn) &&
    customRateVaPerAzn >= 1
      ? Math.floor(customRateVaPerAzn)
      : CUSTOM_VA_RATE_PER_AZN;

  const [tab, setTab] = useState<VaWalletModalTab>(initialTab);
  const [selectedPkgId, setSelectedPkgId] = useState<string>(() => {
    if (minSuggestedCoins && minSuggestedCoins > 0) {
      const match = effectivePackages.find((p) => p.coins >= minSuggestedCoins);
      if (match) return match.id;
    }
    return effectivePackages.find((p) => p.id === 'va_600')?.id || effectivePackages[0]?.id || 'va_600';
  });
  const [selectedSellerId, setSelectedSellerId] = useState<string>(
    HEAD_ADMIN_SELLER_ID
  );
  const [customVaInput, setCustomVaInput] = useState<string>('');
  const [cashoutInput, setCashoutInput] = useState<string>(() =>
    String(Math.max(0, wallet?.balance ?? 0) || '')
  );
  const [copied, setCopied] = useState(false);
  const [transactions, setTransactions] = useState<VaTransaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const { balanceHidden, toggleBalanceHidden } = useVaBalanceVisibility();

  const currentBalance = wallet?.balance ?? 0;

  useEffect(() => {
    if (tab === 'cashout' && !cashoutInput && currentBalance > 0) {
      setCashoutInput(String(currentBalance));
    }
  }, [tab, cashoutInput, currentBalance]);

  useEffect(() => {
    if ((tab !== 'history' && tab !== 'cashout') || !profile.uid) return;
    setHistoryLoading(true);
    setHistoryError('');
    const unsub = subscribeUserVaTransactions(
      profile.uid,
      (txs) => {
        setTransactions(txs);
        setHistoryLoading(false);
      },
      60,
      () => {
        setHistoryLoading(false);
        setHistoryError('Tarixçə yüklənərkən xəta baş verdi.');
      }
    );
    return () => unsub();
  }, [tab, profile.uid]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isCustomSelected = selectedPkgId === 'custom';

  const customCoins = useMemo(() => {
    const parsed = Math.floor(Number(customVaInput));
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.min(10_000_000, parsed);
  }, [customVaInput]);

  const customPriceAzn = useMemo(
    () => calculateCustomVaPriceAzn(customCoins, effectiveCustomRate),
    [customCoins, effectiveCustomRate]
  );

  const selectedPkg: VaPackage = useMemo(() => {
    if (isCustomSelected) {
      return {
        id: 'custom',
        coins: customCoins,
        priceAzn: customPriceAzn,
      };
    }
    return (
      effectivePackages.find((p) => p.id === selectedPkgId) ||
      effectivePackages[0] ||
      VA_PACKAGES[0]
    );
  }, [
    isCustomSelected,
    customCoins,
    customPriceAzn,
    effectivePackages,
    selectedPkgId,
  ]);

  const isCustomBelowMin =
    isCustomSelected && customCoins > 0 && customCoins < MIN_VA_PURCHASE;

  const canBuySelected = !isCustomSelected || customCoins >= MIN_VA_PURCHASE;

  const requestedCashoutVa = useMemo(() => {
    const parsed = Math.floor(Number(cashoutInput));
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return parsed;
  }, [cashoutInput]);

  const cashoutOverBalance =
    currentBalance > 0 && requestedCashoutVa > currentBalance;
  const effectiveCashoutVa =
    requestedCashoutVa > 0 ? Math.min(requestedCashoutVa, currentBalance) : 0;

  const cashoutCalc = useMemo(
    () =>
      calculateVaCashout(
        effectiveCashoutVa,
        effectivePackages,
        effectiveCustomRate
      ),
    [effectiveCashoutVa, effectivePackages, effectiveCustomRate]
  );

  const defaultHeadAdminSeller = useMemo<VaTopupSeller>(
    () => ({
      id: HEAD_ADMIN_SELLER_ID,
      label: 'VİPaura Baş ADMİN',
      phone: VA_WHATSAPP_NUMBER,
      displayPhone: VA_WHATSAPP_DISPLAY,
      linkedUid: '',
      linkedUsername: 'vipaura',
      avatarUrl: VA_COIN_LOGO_URL,
      active: true,
      sortOrder: 0,
      createdAtMs: 0,
      updatedAtMs: 0,
    }),
    []
  );

  const activeSellers = useMemo<VaTopupSeller[]>(() => {
    const valid = sellers.filter(
      (s) => s.active && normalizeAzWhatsAppPhone(s.phone)
    );
    const hasCustomHead = sellers.some((s) => s.id === HEAD_ADMIN_SELLER_ID);
    const list = hasCustomHead ? valid : [defaultHeadAdminSeller, ...valid];
    return list.length > 0 ? list : [defaultHeadAdminSeller];
  }, [sellers, defaultHeadAdminSeller]);

  const selectedSeller = useMemo<VaTopupSeller>(
    () =>
      activeSellers.find((s) => s.id === selectedSellerId) || activeSellers[0],
    [activeSellers, selectedSellerId]
  );

  const { lastTopup: resolvedLastTopup } = useMemo(
    () => resolveWalletLastEvents(wallet, transactions),
    [wallet, transactions]
  );

  const cashoutSellerInfo = useMemo(() => {
    const head =
      sellers.find(
        (s) =>
          s.id === HEAD_ADMIN_SELLER_ID &&
          s.active &&
          normalizeAzWhatsAppPhone(s.phone)
      ) || defaultHeadAdminSeller;

    const sellerUid = (resolvedLastTopup?.adminUid || wallet?.lastTopupAdminUid || '').trim();
    const sellerUsername = (
      resolvedLastTopup?.adminUsername ||
      wallet?.lastTopupAdminUsername ||
      ''
    )
      .trim()
      .toLowerCase()
      .replace(/^@/, '');
    const sellerDisplayName = (
      resolvedLastTopup?.adminName ||
      wallet?.lastTopupAdminName ||
      ''
    ).trim();

    if (sellerUid || sellerUsername) {
      const matched = sellers.find((s) => {
        if (!s.active || !normalizeAzWhatsAppPhone(s.phone)) return false;
        if (sellerUid && s.linkedUid && s.linkedUid === sellerUid) return true;
        if (
          sellerUsername &&
          s.linkedUsername &&
          s.linkedUsername.toLowerCase().replace(/^@/, '') === sellerUsername
        ) {
          return true;
        }
        return false;
      });
      if (matched) {
        return {
          seller: matched,
          hasRecordedTopup: true,
          sellerName: sellerDisplayName || matched.label,
          sellerUsername,
          matchedRegisteredSeller: true,
        };
      }
      return {
        seller: head,
        hasRecordedTopup: true,
        sellerName: sellerDisplayName || head.label,
        sellerUsername,
        matchedRegisteredSeller: false,
      };
    }

    return {
      seller: head,
      hasRecordedTopup: false,
      sellerName: head.label,
      sellerUsername: head.linkedUsername,
      matchedRegisteredSeller: true,
    };
  }, [sellers, defaultHeadAdminSeller, resolvedLastTopup, wallet]);

  const cashoutSeller = cashoutSellerInfo.seller;

  const whatsappUrl = useMemo(
    () =>
      buildVaWhatsAppUrl({
        pkg: selectedPkg,
        walletId: wallet?.walletId,
        username: profile.username,
        phoneNumber: selectedSeller.phone,
        sellerLabel: selectedSeller.label,
        rateVaPerAzn: effectiveCustomRate,
      }),
    [
      selectedPkg,
      wallet?.walletId,
      profile.username,
      selectedSeller,
      effectiveCustomRate,
    ]
  );

  const cashoutWhatsappUrl = useMemo(
    () =>
      buildVaCashoutWhatsAppUrl({
        coins: effectiveCashoutVa,
        walletId: wallet?.walletId,
        username: profile.username,
        phoneNumber: cashoutSeller.phone,
        sellerLabel: cashoutSellerInfo.hasRecordedTopup
          ? `${cashoutSellerInfo.sellerName}${cashoutSellerInfo.sellerUsername ? ` (@${cashoutSellerInfo.sellerUsername})` : ''}`
          : cashoutSeller.label,
        packages: effectivePackages,
        rateVaPerAzn: effectiveCustomRate,
      }),
    [
      effectiveCashoutVa,
      wallet?.walletId,
      profile.username,
      cashoutSeller,
      cashoutSellerInfo,
      effectivePackages,
      effectiveCustomRate,
    ]
  );

  const handleCopyWalletId = async () => {
    if (!wallet?.walletId) return;
    try {
      await navigator.clipboard.writeText(wallet.walletId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="va-wallet-title"
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-zinc-950 text-white border border-amber-500/30 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Gold/Purple VA Coin Identity */}
        <div className="relative px-5 pt-4 pb-4 border-b border-zinc-800/90 bg-gradient-to-br from-violet-950/80 via-zinc-950 to-amber-950/40 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-14 h-14 shrink-0 rounded-full ring-2 ring-amber-400/70 shadow-[0_0_24px_rgba(245,158,11,0.38)] overflow-hidden bg-black">
                <img
                  src={VA_COIN_LOGO_URL}
                  alt="VA Coin"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2
                    id="va-wallet-title"
                    className="font-display text-lg font-extrabold tracking-tight text-white"
                  >
                    VA Balans
                  </h2>
                </div>
                <div className="flex items-center gap-2 mt-0.5 tabular-nums">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-black bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-500 bg-clip-text text-transparent">
                      {balanceHidden ? '••••' : formatVaAmount(currentBalance)}
                    </span>
                    <span className="text-xs font-extrabold tracking-wider text-amber-300">
                      VA
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleBalanceHidden}
                    aria-label={balanceHidden ? 'Balansı göstər' : 'Balansı gizlət'}
                    title={balanceHidden ? 'Balansı göstər' : 'Balansı gizlət'}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-amber-200 transition-colors cursor-pointer shrink-0"
                  >
                    {balanceHidden ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Bağla"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/85 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Permanent Unique Wallet ID Bar */}
          <div className="mt-3.5 rounded-2xl border border-amber-400/25 bg-black/55 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <Wallet className="w-3 h-3 text-amber-400" />
                <span>Şəxsi Kaşlok İD (1 dəfəlik, dəyişməz)</span>
              </div>
              <div className="font-mono text-sm sm:text-base font-bold tracking-wider text-amber-200 truncate mt-0.5">
                {wallet?.walletId || 'Yaradılır...'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyWalletId()}
              disabled={!wallet?.walletId}
              className="min-h-[36px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Kopyala</span>
                </>
              )}
            </button>
          </div>

          {/* Stats strip */}
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums px-0.5">
            <span>
              Alınan hədiyyə:{' '}
              <strong className="text-emerald-400 font-bold">
                {balanceHidden ? '••••' : `${formatVaAmount(wallet?.totalReceived ?? 0)} VA`}
              </strong>
            </span>
            <span>
              Xərclənən:{' '}
              <strong className="text-rose-400 font-bold">
                {balanceHidden ? '••••' : `${formatVaAmount(wallet?.totalSpent ?? 0)} VA`}
              </strong>
            </span>
          </div>
        </div>

        {/* Notice if redirected from insufficient live gift balance */}
        {notice && (
          <div className="mx-4 mt-3 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200">
            {notice}
          </div>
        )}

        {/* Tabs */}
        <div className="flex items-center gap-1.5 px-4 pt-3 pb-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('buy')}
            className={`flex-1 min-h-[38px] rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              tab === 'buy'
                ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-zinc-950'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>VA al</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('cashout')}
            className={`flex-1 min-h-[38px] rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              tab === 'cashout'
                ? 'bg-gradient-to-r from-emerald-400 to-teal-500 text-zinc-950'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 shrink-0" />
            <span>Nağdlaşdır</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex-1 min-h-[38px] rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              tab === 'history'
                ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
            }`}
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>Tarixçə</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 pb-4 pt-1">
          {tab === 'buy' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {effectivePackages.map((pkg) => {
                  const active = pkg.id === selectedPkg.id;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => setSelectedPkgId(pkg.id)}
                      className={`relative flex flex-col items-center justify-center rounded-2xl border p-3 transition-all cursor-pointer tabular-nums ${
                        active
                          ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 to-violet-950/50 shadow-[0_0_20px_-6px_rgba(245,158,11,0.75)] scale-[1.01]'
                          : 'border-zinc-800 bg-zinc-900/90 hover:border-amber-500/40 hover:bg-zinc-900'
                      }`}
                    >
                      {pkg.bonusCoins && (
                        <span className="absolute -top-2 right-2 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
                          +{pkg.bonusCoins} bonus
                        </span>
                      )}
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <img
                          src={VA_COIN_LOGO_URL}
                          alt=""
                          className="w-6 h-6 rounded-full object-cover ring-1 ring-amber-400/60"
                        />
                        <span className="text-base font-black text-white">
                          {formatVaAmount(pkg.coins)}
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold text-amber-300 -mt-0.5">
                        VA
                      </span>
                      <span
                        className={`mt-1.5 rounded-lg px-2.5 py-0.5 text-xs font-extrabold ${
                          active
                            ? 'bg-amber-400 text-zinc-950'
                            : 'bg-zinc-800 text-zinc-100'
                        }`}
                      >
                        {formatAzn(pkg.priceAzn)}
                      </span>
                    </button>
                  );
                })}

                {/* Custom VA Amount Card */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedPkgId('custom')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedPkgId('custom');
                    }
                  }}
                  className={`relative flex flex-col items-center justify-center rounded-2xl border p-3 transition-all cursor-pointer tabular-nums ${
                    isCustomSelected
                      ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 to-violet-950/50 shadow-[0_0_20px_-6px_rgba(245,158,11,0.75)] scale-[1.01]'
                      : 'border-dashed border-amber-500/45 bg-zinc-900/90 hover:border-amber-400/75 hover:bg-zinc-900'
                  }`}
                >
                  <span className="absolute -top-2 right-2 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-1.5 py-0.5 text-[9px] font-black text-zinc-950 shadow">
                    {effectiveCustomRate} VA = 1 AZN
                  </span>
                  <div className="flex items-center gap-1.5 w-full mt-1">
                    <img
                      src={VA_COIN_LOGO_URL}
                      alt=""
                      className="w-5 h-5 rounded-full object-cover ring-1 ring-amber-400/60 shrink-0"
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={MIN_VA_PURCHASE}
                      max={10000000}
                      aria-label="Öz VA miqdarınızı daxil edin"
                      value={customVaInput}
                      onFocus={() => setSelectedPkgId('custom')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPkgId('custom');
                      }}
                      onChange={(e) => {
                        setSelectedPkgId('custom');
                        setCustomVaInput(e.target.value);
                      }}
                      placeholder={`Min ${MIN_VA_PURCHASE} VA`}
                      className="w-full min-w-0 rounded-lg bg-black/60 border border-zinc-700 focus:border-amber-400 px-2 py-1 text-center text-sm font-black text-white placeholder:text-zinc-500 placeholder:font-semibold placeholder:text-xs outline-none tabular-nums"
                    />
                  </div>
                  <span
                    className={`text-[10px] font-semibold mt-1 ${
                      isCustomBelowMin ? 'text-rose-400' : 'text-amber-300'
                    }`}
                  >
                    {isCustomBelowMin
                      ? `Minimum ${MIN_VA_PURCHASE} VA`
                      : `Öz seçimin (min ${MIN_VA_PURCHASE})`}
                  </span>
                  <span
                    className={`mt-1 rounded-lg px-2.5 py-0.5 text-xs font-extrabold ${
                      isCustomSelected && customCoins >= MIN_VA_PURCHASE
                        ? 'bg-amber-400 text-zinc-950'
                        : isCustomBelowMin
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-zinc-800 text-zinc-200'
                    }`}
                  >
                    {customCoins > 0 ? formatAzn(customPriceAzn) : '0 AZN'}
                  </span>
                </div>
              </div>

              {/* Seller / Admin Selector (up to 50) */}
              <div className="rounded-2xl border border-emerald-500/30 bg-zinc-900/85 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>Hansı admindən VA almaq istəyirsiniz?</span>
                  </div>
                  <span className="text-[10px] font-bold text-zinc-400 tabular-nums">
                    {activeSellers.length} admin
                  </span>
                </div>

                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                  {activeSellers.map((seller) => {
                    const isSelected = seller.id === selectedSeller.id;
                    const isHead = seller.id === HEAD_ADMIN_SELLER_ID;
                    const directUrl = buildVaWhatsAppUrl({
                      pkg: selectedPkg,
                      walletId: wallet?.walletId,
                      username: profile.username,
                      phoneNumber: seller.phone,
                      sellerLabel: seller.label,
                      rateVaPerAzn: effectiveCustomRate,
                    });
                    return (
                      <div
                        key={seller.id}
                        onClick={() => setSelectedSellerId(seller.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedSellerId(seller.id);
                          }
                        }}
                        className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          isSelected
                            ? 'border-amber-400 bg-amber-500/10'
                            : 'border-zinc-800 bg-black/40 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 ring-1 ring-amber-400/50 bg-zinc-900 flex items-center justify-center">
                            {seller.avatarUrl ? (
                              <img
                                src={seller.avatarUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : isHead ? (
                              <Crown className="w-4 h-4 text-amber-400" />
                            ) : (
                              <MessageCircle className="w-4 h-4 text-emerald-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-extrabold text-white truncate">
                                {seller.label}
                              </span>
                              {isSelected && (
                                <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-400 font-mono truncate tabular-nums">
                              {seller.displayPhone}
                            </div>
                          </div>
                        </div>

                        <a
                          href={canBuySelected ? directUrl : undefined}
                          target={canBuySelected ? '_blank' : undefined}
                          rel={canBuySelected ? 'noopener noreferrer' : undefined}
                          aria-disabled={!canBuySelected}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSellerId(seller.id);
                            if (!canBuySelected) {
                              e.preventDefault();
                            }
                          }}
                          className={`min-h-[34px] px-3 rounded-lg text-[11px] font-black inline-flex items-center gap-1 shrink-0 transition-colors ${
                            canBuySelected
                              ? 'bg-[#25D366] hover:bg-[#1fb959] text-zinc-950'
                              : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5 fill-zinc-950/15" />
                          <span>VA AL</span>
                        </a>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3 text-[11px] text-zinc-400 leading-relaxed">
                Seçilmiş admin: <strong className="text-white">{selectedSeller.label}</strong> (
                <strong className="text-emerald-300 tabular-nums">{selectedSeller.displayPhone}</strong>
                ). Paket və <strong className="text-amber-300">Kaşlok İD</strong> WhatsApp mesajına
                avtomatik əlavə olunur.
              </div>
            </div>
          )}

          {tab === 'cashout' && (
            <div className="space-y-3 py-1">
              <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/45 via-zinc-900 to-zinc-950 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="va-cashout-input"
                    className="text-xs font-bold text-emerald-200"
                  >
                    Nağdlaşdırılacaq məbləğ (VA)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentBalance <= 0}
                      onClick={() =>
                        setCashoutInput(String(Math.max(1, Math.floor(currentBalance / 2))))
                      }
                      className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold text-zinc-200 disabled:opacity-40 cursor-pointer"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      disabled={currentBalance <= 0}
                      onClick={() => setCashoutInput(String(currentBalance))}
                      className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-[10px] font-bold text-emerald-200 disabled:opacity-40 cursor-pointer"
                    >
                      100% ({formatVaAmount(currentBalance)})
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <img
                    src={VA_COIN_LOGO_URL}
                    alt=""
                    className="w-6 h-6 rounded-full object-cover ring-1 ring-amber-400/60 absolute left-3 top-1/2 -translate-y-1/2"
                  />
                  <input
                    id="va-cashout-input"
                    type="number"
                    min={1}
                    max={Math.max(1, currentBalance)}
                    value={cashoutInput}
                    onChange={(e) => setCashoutInput(e.target.value)}
                    placeholder={
                      currentBalance > 0
                        ? `Maksimum ${currentBalance} VA`
                        : 'Balans 0 VA'
                    }
                    className="w-full min-h-[46px] pl-11 pr-12 rounded-xl bg-black/60 border border-zinc-700 focus:border-emerald-400 outline-none text-base font-black text-white tabular-nums"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-amber-300">
                    VA
                  </span>
                </div>

                {cashoutOverBalance && (
                  <div className="text-[11px] font-semibold text-rose-400">
                    Daxil etdiyiniz məbləğ balansınızdan ({formatVaAmount(currentBalance)} VA)
                    böyükdür. Hesablamada maksimum balansınız götürüldü.
                  </div>
                )}

                {currentBalance <= 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                    Hazırda balansınızda nağdlaşdırılacaq VA yoxdur. Canlı yayımda və ya PK
                    yarışlarında hədiyyə qazandıqdan sonra buradan çıxarış edə bilərsiniz.
                  </div>
                )}
              </div>

              {/* Automatic 30% Commission Breakdown */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/85 p-3.5 space-y-2.5 text-xs tabular-nums">
                <div className="flex items-center justify-between text-zinc-300">
                  <span>Ümumi məbləğ</span>
                  <span className="font-bold text-white">
                    {formatVaAmount(cashoutCalc.grossVa)} VA ({formatAzn(cashoutCalc.grossAzn)})
                  </span>
                </div>
                <div className="flex items-center justify-between text-rose-400">
                  <span>Avtomatik komissiya ({cashoutCalc.commissionRatePercent}%)</span>
                  <span className="font-bold">
                    -{formatVaAmount(cashoutCalc.commissionVa)} VA (-
                    {formatAzn(cashoutCalc.commissionAzn)})
                  </span>
                </div>
                <div className="border-t border-zinc-800 pt-2.5 flex items-center justify-between">
                  <span className="font-bold text-emerald-300">
                    Sizə çatacaq xalis (70%)
                  </span>
                  <span className="text-base font-black text-emerald-400">
                    {formatVaAmount(cashoutCalc.netVa)} VA ({formatAzn(cashoutCalc.netAzn)})
                  </span>
                </div>
              </div>

              {/* Mandatory Seller Rule Notice */}
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] text-amber-100 leading-relaxed flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="font-extrabold text-amber-200">
                    Qayda: VA nağdlaşdırılması yalnız VA-nı aldığınız admin tərəfindən edilə bilər.
                  </div>
                  {cashoutSellerInfo.hasRecordedTopup ? (
                    <div className="text-amber-100/90">
                      Sizin son VA satıcınız:{' '}
                      <strong className="text-white">
                        {cashoutSellerInfo.sellerName}
                        {cashoutSellerInfo.sellerUsername
                          ? ` (@${cashoutSellerInfo.sellerUsername})`
                          : ''}
                      </strong>
                      {!cashoutSellerInfo.matchedRegisteredSeller && (
                        <span className="text-amber-200/80">
                          {' '}
                          — WhatsApp nömrəsi tapılmadığı üçün Baş Adminə yönləndirilir.
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="text-amber-100/80">
                      Hələ qeydə alınmış admin satışı yoxdur — sorğu Baş Adminə yönləndirilir.
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3 text-[11px] text-zinc-400 leading-relaxed space-y-1">
                <div>
                  <strong className="text-amber-300">Avtomatik mesaj:</strong> Aşağıdakı düymə
                  sizi WhatsApp ({cashoutSeller.displayPhone}) ünvanına yönləndirir və balansınız,
                  30% komissiya hesablanması, <strong className="text-white">@{profile.username}</strong>{' '}
                  və <strong className="text-amber-200">{wallet?.walletId || 'Kaşlok İD'}</strong>{' '}
                  avtomatik qeyd olunur.
                </div>
                <div className="text-zinc-500">
                  Balansınız siz təsdiqləyib uyğun satıcı admin ödənişi tamamladıqdan sonra
                  sistemdən çıxılır.
                </div>
              </div>
            </div>
          )}

          {tab === 'history' && (
            <VaHistoryPanel
              wallet={wallet}
              transactions={transactions}
              loading={historyLoading}
              errorMsg={historyError}
              tone="dark"
            />
          )}
        </div>

        {/* Sticky WhatsApp Checkout / Cashout Footer */}
        <div className="px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-zinc-800 bg-zinc-950/95 shrink-0">
          {tab === 'cashout' ? (
            effectiveCashoutVa > 0 ? (
              <a
                href={cashoutWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#25D366] hover:bg-[#1fb959] active:scale-[0.99] text-zinc-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition-all tabular-nums"
              >
                <MessageCircle className="w-5 h-5 fill-zinc-950/15" />
                <span>
                  WhatsApp-da nağdlaşdır · {formatVaAmount(cashoutCalc.netVa)} VA (
                  {formatAzn(cashoutCalc.netAzn)})
                </span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-zinc-800 text-zinc-500 font-extrabold text-sm flex items-center justify-center gap-2 cursor-not-allowed"
              >
                <Banknote className="w-5 h-5" />
                <span>Nağdlaşdırmaq üçün məbləğ daxil edin</span>
              </button>
            )
          ) : canBuySelected ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#25D366] hover:bg-[#1fb959] active:scale-[0.99] text-zinc-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition-all tabular-nums"
            >
              <MessageCircle className="w-5 h-5 fill-zinc-950/15" />
              <span>
                WhatsApp ilə al · {formatVaAmount(selectedPkg.coins)} VA (
                {formatAzn(selectedPkg.priceAzn)})
              </span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-zinc-800 text-zinc-400 font-extrabold text-sm flex items-center justify-center gap-2 cursor-not-allowed"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {isCustomBelowMin
                  ? `Minimum alış ${MIN_VA_PURCHASE} VA olmalıdır`
                  : `Minimum ${MIN_VA_PURCHASE} VA daxil edin (${effectiveCustomRate} VA = 1 AZN)`}
              </span>
            </button>
          )}
          <div className="text-center text-[10px] text-zinc-400 mt-1.5 tabular-nums truncate">
            {tab === 'cashout'
              ? `${cashoutSeller.label} · ${cashoutSeller.displayPhone}`
              : `${selectedSeller.label} · ${selectedSeller.displayPhone}`}
          </div>
        </div>
      </div>
    </div>
  );
}

