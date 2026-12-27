import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  CUSTOM_VA_RATE_PER_AZN,
  formatAzn,
  formatVaAmount,
  VA_COIN_LOGO_URL,
  VA_PACKAGES,
} from '../lib/vaWallet';
import {
  deleteVaPackage,
  seedDefaultVaPackages,
  updateVaCustomRate,
  upsertVaPackage,
} from '../lib/vaWalletService';
import type { VaPackageConfig, VaPricingSettings } from '../types';

interface VaPricingAdminPanelProps {
  headAdminUid: string;
  headAdminEmail: string;
  vaPackages: VaPackageConfig[];
  vaPricingSettings: VaPricingSettings | null;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

interface PackageDraft {
  coins: string;
  priceAzn: string;
  bonusCoins: string;
  sortOrder: string;
  active: boolean;
  popular: boolean;
}

export function VaPricingAdminPanel({
  headAdminUid,
  headAdminEmail,
  vaPackages,
  vaPricingSettings,
  onFeedback,
  onError,
}: VaPricingAdminPanelProps) {
  const effectiveList = useMemo<VaPackageConfig[]>(() => {
    if (vaPackages.length > 0) return vaPackages;
    return VA_PACKAGES.map((p, idx) => ({
      id: p.id,
      coins: p.coins,
      priceAzn: p.priceAzn,
      bonusCoins: p.bonusCoins || 0,
      popular: Boolean(p.popular),
      active: true,
      sortOrder: (idx + 1) * 10,
      createdAtMs: 0,
      updatedAtMs: 0,
    }));
  }, [vaPackages]);

  const currentRate =
    vaPricingSettings?.customRateVaPerAzn ?? CUSTOM_VA_RATE_PER_AZN;

  const [rateInput, setRateInput] = useState<string>(String(currentRate));
  const [rateBusy, setRateBusy] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, PackageDraft>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  // Add new package form
  const [newCoins, setNewCoins] = useState('');
  const [newPriceAzn, setNewPriceAzn] = useState('');
  const [newBonusCoins, setNewBonusCoins] = useState('0');
  const [newSortOrder, setNewSortOrder] = useState(
    String((effectiveList.length + 1) * 10)
  );
  const [newBusy, setNewBusy] = useState(false);

  useEffect(() => {
    setRateInput(String(currentRate));
  }, [currentRate]);

  useEffect(() => {
    const next: Record<string, PackageDraft> = {};
    effectiveList.forEach((p) => {
      next[p.id] = {
        coins: String(p.coins),
        priceAzn: String(p.priceAzn),
        bonusCoins: String(p.bonusCoins || 0),
        sortOrder: String(p.sortOrder),
        active: p.active !== false,
        popular: Boolean(p.popular),
      };
    });
    setDrafts(next);
  }, [effectiveList]);

  const parsedRatePreview = useMemo(() => {
    const n = Math.floor(Number(rateInput));
    if (!Number.isFinite(n) || n < 1) return currentRate;
    return Math.min(100_000, n);
  }, [rateInput, currentRate]);

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    onFeedback('');
    const safeRate = Math.floor(Number(rateInput));
    if (!Number.isFinite(safeRate) || safeRate < 1 || safeRate > 100_000) {
      onError('1 AZN üçün VA sayı 1 ilə 100.000 arasında olmalıdır.');
      return;
    }
    setRateBusy(true);
    try {
      await updateVaCustomRate({
        headAdminUid,
        headAdminEmail,
        customRateVaPerAzn: safeRate,
      });
      onFeedback(
        `Xüsusi alış məzənnəsi yeniləndi: ${safeRate} VA = 1 AZN.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Məzənnə yadda saxlanıla bilmədi.'
      );
    } finally {
      setRateBusy(false);
    }
  };

  const updateDraft = (id: string, patch: Partial<PackageDraft>) => {
    setDrafts((prev) => {
      const existing = prev[id];
      if (!existing) return prev;
      return { ...prev, [id]: { ...existing, ...patch } };
    });
  };

  const handleSavePackage = async (pkg: VaPackageConfig) => {
    const draft = drafts[pkg.id];
    if (!draft) return;
    onError('');
    onFeedback('');
    const coins = Math.floor(Number(draft.coins));
    const priceAzn = Math.round(Number(draft.priceAzn) * 100) / 100;
    const bonusCoins = Math.max(0, Math.floor(Number(draft.bonusCoins) || 0));
    const sortOrder = Math.max(0, Math.floor(Number(draft.sortOrder) || 0));
    if (!Number.isFinite(coins) || coins < 1) {
      onError('Düzgün VA sayı daxil edin.');
      return;
    }
    if (!Number.isFinite(priceAzn) || priceAzn < 0.01) {
      onError('Düzgün AZN qiyməti daxil edin.');
      return;
    }
    setBusyId(pkg.id);
    try {
      await upsertVaPackage({
        headAdminEmail,
        id: pkg.id,
        coins,
        priceAzn,
        bonusCoins,
        popular: draft.popular,
        active: draft.active,
        sortOrder,
      });
      onFeedback(
        `${formatVaAmount(coins)} VA paketi yeniləndi: ${formatAzn(priceAzn)}${
          bonusCoins > 0 ? ` (+${bonusCoins} bonus)` : ''
        }.`
      );
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Paket yadda saxlanıla bilmədi.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (pkg: VaPackageConfig) => {
    const draft = drafts[pkg.id];
    const nextActive = !(draft?.active ?? pkg.active);
    onError('');
    onFeedback('');
    setBusyId(pkg.id);
    try {
      await upsertVaPackage({
        headAdminEmail,
        id: pkg.id,
        coins: Number(draft?.coins ?? pkg.coins),
        priceAzn: Number(draft?.priceAzn ?? pkg.priceAzn),
        bonusCoins: Number(draft?.bonusCoins ?? pkg.bonusCoins),
        popular: draft?.popular ?? pkg.popular,
        active: nextActive,
        sortOrder: Number(draft?.sortOrder ?? pkg.sortOrder),
      });
      updateDraft(pkg.id, { active: nextActive });
      onFeedback(
        nextActive
          ? `${formatVaAmount(pkg.coins)} VA paketi lövhədə göstərilir.`
          : `${formatVaAmount(pkg.coins)} VA paketi müvəqqəti gizlədildi.`
      );
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Status dəyişdirilə bilmədi.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePackage = async (pkg: VaPackageConfig) => {
    onError('');
    onFeedback('');
    if (vaPackages.length === 0) {
      onError(
        'Əvvəlcə "Standart qiymətləri yüklə" düyməsini sıxın, sonra istədiyiniz paketi silin.'
      );
      return;
    }
    setBusyId(pkg.id);
    try {
      await deleteVaPackage({ headAdminEmail, packageId: pkg.id });
      onFeedback(`${formatVaAmount(pkg.coins)} VA paketi lövhədən silindi.`);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Paket silinərkən xəta baş verdi.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAddPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    onFeedback('');
    const coins = Math.floor(Number(newCoins));
    const priceAzn = Math.round(Number(newPriceAzn) * 100) / 100;
    const bonusCoins = Math.max(0, Math.floor(Number(newBonusCoins) || 0));
    const sortOrder = Math.max(
      0,
      Math.floor(Number(newSortOrder) || (effectiveList.length + 1) * 10)
    );
    if (!Number.isFinite(coins) || coins < 1) {
      onError('Yeni paket üçün VA sayı daxil edin.');
      return;
    }
    if (!Number.isFinite(priceAzn) || priceAzn < 0.01) {
      onError('Yeni paket üçün AZN qiyməti daxil edin.');
      return;
    }
    setNewBusy(true);
    try {
      if (vaPackages.length === 0) {
        await seedDefaultVaPackages({ headAdminUid, headAdminEmail });
      }
      await upsertVaPackage({
        headAdminEmail,
        coins,
        priceAzn,
        bonusCoins,
        popular: false,
        active: true,
        sortOrder,
      });
      setNewCoins('');
      setNewPriceAzn('');
      setNewBonusCoins('0');
      setNewSortOrder(String((effectiveList.length + 2) * 10));
      onFeedback(
        `Yeni paket əlavə edildi: ${formatVaAmount(coins)} VA — ${formatAzn(priceAzn)}.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Yeni paket əlavə edilə bilmədi.'
      );
    } finally {
      setNewBusy(false);
    }
  };

  const handleSeedDefaults = async () => {
    onError('');
    onFeedback('');
    setResetBusy(true);
    try {
      await seedDefaultVaPackages({ headAdminUid, headAdminEmail });
      onFeedback(
        'Standart 11 VA paketi və 50 VA = 1 AZN məzənnəsi verilənlər bazasına yükləndi.'
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Standart qiymətlər yüklənə bilmədi.'
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-violet-950/90 via-zinc-950 to-amber-950/45 p-4 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={VA_COIN_LOGO_URL}
            alt="VA"
            className="w-10 h-10 rounded-full object-cover ring-2 ring-amber-400/80 shrink-0"
          />
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-amber-200 flex items-center gap-1.5">
              <Coins className="w-4 h-4 shrink-0" />
              <span>VA Qiyməti Tənzimləmə Paneli</span>
            </h3>
            <p className="text-[11px] text-zinc-300 leading-relaxed">
              Burada etdiyiniz bütün dəyişikliklər bütün istifadəçilərin VA Balans lövhəsində dərhal yenilənir.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={resetBusy}
          onClick={() => void handleSeedDefaults()}
          className="min-h-[38px] px-3 rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
        >
          <RotateCcw className={`w-3.5 h-3.5 ${resetBusy ? 'animate-spin' : ''}`} />
          <span>{resetBusy ? 'Yüklənir...' : 'Standartları yüklə'}</span>
        </button>
      </div>

      {/* Custom Rate Setting (e.g. 50 VA = 1 AZN) */}
      <form
        onSubmit={(e) => void handleSaveRate(e)}
        className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-zinc-900/55 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-100">
              Xüsusi miqdar məzənnəsi (kalkulyator üçün)
            </h4>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
              Hazırda: <strong>{currentRate} VA = 1 AZN</strong> · İstifadəçi öz miqdarını yazdıqda bu ədədə bölünərək qiymət çıxarılır.
            </p>
          </div>
          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            Nümunə: 250 VA = {formatAzn(Math.round((250 / parsedRatePreview) * 100) / 100)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 min-h-[42px]">
            <span className="text-xs font-bold text-zinc-500">1 AZN =</span>
            <input
              type="number"
              min={1}
              max={100000}
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              className="w-24 bg-transparent text-sm font-black text-zinc-900 dark:text-white outline-none tabular-nums"
            />
            <span className="text-xs font-extrabold text-amber-500">VA</span>
          </div>

          <button
            type="submit"
            disabled={rateBusy}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{rateBusy ? 'Saxlanır...' : 'Məzənnəni saxla'}</span>
          </button>
        </div>
      </form>

      {/* Add New Package */}
      <form
        onSubmit={(e) => void handleAddPackage(e)}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/45 p-4 space-y-2.5"
      >
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
          Lövhəyə yeni paket əlavə et
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_80px_auto] gap-2">
          <input
            type="number"
            min={1}
            max={10000000}
            value={newCoins}
            onChange={(e) => setNewCoins(e.target.value)}
            placeholder="VA sayı (məs: 2500)"
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums focus:outline-none focus:border-amber-500"
          />
          <input
            type="number"
            step="0.01"
            min={0.01}
            max={1000000}
            value={newPriceAzn}
            onChange={(e) => setNewPriceAzn(e.target.value)}
            placeholder="Qiymət AZN (məs: 45)"
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums focus:outline-none focus:border-amber-500"
          />
          <input
            type="number"
            min={0}
            max={10000000}
            value={newBonusCoins}
            onChange={(e) => setNewBonusCoins(e.target.value)}
            placeholder="Bonus (məs: 250)"
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums focus:outline-none focus:border-amber-500"
          />
          <input
            type="number"
            min={0}
            max={1000}
            value={newSortOrder}
            onChange={(e) => setNewSortOrder(e.target.value)}
            placeholder="Sıra"
            title="Sıra nömrəsi"
            className="min-h-[40px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={newBusy}
            className="col-span-2 sm:col-span-1 min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{newBusy ? '...' : 'Əlavə et'}</span>
          </button>
        </div>
      </form>

      {/* Editable Package List */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 tabular-nums">
            Lövhədəki VA Paketləri ({effectiveList.length})
          </h4>
          {vaPackages.length === 0 && (
            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              Hazırda standart qiymətlər göstərilir — istənilən paketi düzəldib saxlayın
            </span>
          )}
        </div>

        <div className="space-y-2">
          {effectiveList.map((pkg) => {
            const draft = drafts[pkg.id] || {
              coins: String(pkg.coins),
              priceAzn: String(pkg.priceAzn),
              bonusCoins: String(pkg.bonusCoins || 0),
              sortOrder: String(pkg.sortOrder),
              active: pkg.active !== false,
              popular: Boolean(pkg.popular),
            };
            const busy = busyId === pkg.id;
            return (
              <div
                key={pkg.id}
                className={`rounded-2xl border p-3 space-y-2.5 ${
                  draft.active
                    ? 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950'
                    : 'border-zinc-200/60 dark:border-zinc-800/60 bg-zinc-100/60 dark:bg-zinc-900/40 opacity-70'
                }`}
              >
                <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_76px] gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                      VA sayı
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={10000000}
                      value={draft.coins}
                      onChange={(e) =>
                        updateDraft(pkg.id, { coins: e.target.value })
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-extrabold tabular-nums focus:outline-none focus:border-amber-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                      Qiymət (AZN)
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      max={1000000}
                      value={draft.priceAzn}
                      onChange={(e) =>
                        updateDraft(pkg.id, { priceAzn: e.target.value })
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-extrabold tabular-nums focus:outline-none focus:border-emerald-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                      Bonus VA
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={10000000}
                      value={draft.bonusCoins}
                      onChange={(e) =>
                        updateDraft(pkg.id, { bonusCoins: e.target.value })
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-bold tabular-nums focus:outline-none focus:border-violet-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                      Sıra
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={draft.sortOrder}
                      onChange={(e) =>
                        updateDraft(pkg.id, { sortOrder: e.target.value })
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-bold tabular-nums focus:outline-none focus:border-amber-500"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/80">
                  <div className="flex items-center gap-3 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.popular}
                        onChange={(e) =>
                          updateDraft(pkg.id, { popular: e.target.checked })
                        }
                        className="rounded accent-violet-500"
                      />
                      Populyar
                    </label>
                    <span className="text-zinc-400 tabular-nums">
                      Önizləmə: <strong className="text-zinc-800 dark:text-zinc-100">{formatVaAmount(Number(draft.coins) || 0)} VA = {formatAzn(Number(draft.priceAzn) || 0)}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSavePackage(pkg)}
                      className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{busy ? '...' : 'Saxla'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleActive(pkg)}
                      title={draft.active ? 'Gizlət' : 'Göstər'}
                      className="min-h-[34px] w-[34px] rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      {draft.active ? (
                        <Eye className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeletePackage(pkg)}
                      title="Paketi sil"
                      className="min-h-[34px] w-[34px] rounded-lg border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
