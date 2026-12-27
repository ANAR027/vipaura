import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatVaAmount } from '../lib/vaWallet';
import { formatRelativeTimeAz } from '../lib/validation';
import type { VaFinanceLog, VaTransaction, VaWallet } from '../types';

export type VaHistoryFilter = 'all' | 'topup' | 'deduct';

export interface VaLastEventSummary {
  atMs: number;
  amount: number;
  adminUid?: string;
  adminName: string;
  adminUsername?: string;
}

export function formatVaDateTimeAz(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  try {
    return new Date(ms).toLocaleString('az-AZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function resolveWalletLastEvents(
  wallet: VaWallet | null | undefined,
  transactions: VaTransaction[] = [],
  financeLogs: VaFinanceLog[] = []
): {
  lastTopup: VaLastEventSummary | null;
  lastDeduct: VaLastEventSummary | null;
} {
  let lastTopup: VaLastEventSummary | null = null;
  let lastDeduct: VaLastEventSummary | null = null;

  const considerTopup = (item: VaLastEventSummary) => {
    if (!lastTopup || item.atMs > lastTopup.atMs) {
      lastTopup = item;
    }
  };
  const considerDeduct = (item: VaLastEventSummary) => {
    if (!lastDeduct || item.atMs > lastDeduct.atMs) {
      lastDeduct = item;
    }
  };

  if (wallet?.lastTopupAtMs && wallet.lastTopupAtMs > 0) {
    considerTopup({
      atMs: wallet.lastTopupAtMs,
      amount: wallet.lastTopupAmount ?? 0,
      adminUid: wallet.lastTopupAdminUid || undefined,
      adminName: wallet.lastTopupAdminName || 'VA Admin',
      adminUsername: wallet.lastTopupAdminUsername || '',
    });
  }
  if (wallet?.lastDeductAtMs && wallet.lastDeductAtMs > 0) {
    considerDeduct({
      atMs: wallet.lastDeductAtMs,
      amount: wallet.lastDeductAmount ?? 0,
      adminName: wallet.lastDeductAdminName || 'VA Admin',
    });
  }

  for (const tx of transactions) {
    if (tx.type === 'admin_topup') {
      considerTopup({
        atMs: tx.createdAtMs,
        amount: tx.amount,
        adminUid: tx.actorUid || undefined,
        adminName: tx.actorLabel || 'VA Admin',
      });
    } else if (tx.type === 'admin_deduct') {
      considerDeduct({
        atMs: tx.createdAtMs,
        amount: tx.amount,
        adminUid: tx.actorUid || undefined,
        adminName: tx.actorLabel || 'VA Admin',
      });
    }
  }

  if (wallet?.uid && financeLogs.length > 0) {
    for (const log of financeLogs) {
      if (log.targetUid !== wallet.uid) continue;
      if (log.mode === 'topup') {
        considerTopup({
          atMs: log.createdAtMs,
          amount: log.amount,
          adminUid: log.adminUid || undefined,
          adminName: log.adminName || 'VA Admin',
          adminUsername: log.adminUsername || '',
        });
      } else {
        considerDeduct({
          atMs: log.createdAtMs,
          amount: log.amount,
          adminUid: log.adminUid || undefined,
          adminName: log.adminName || 'VA Admin',
          adminUsername: log.adminUsername || '',
        });
      }
    }
  }

  return { lastTopup, lastDeduct };
}

interface VaHistoryPanelProps {
  wallet?: VaWallet | null;
  transactions: VaTransaction[];
  financeLogs?: VaFinanceLog[];
  loading?: boolean;
  errorMsg?: string;
  tone?: 'dark' | 'adaptive';
  emptyText?: string;
}

export function VaHistoryPanel({
  wallet,
  transactions,
  financeLogs = [],
  loading = false,
  errorMsg = '',
  tone = 'dark',
  emptyText = 'Hələ VA əməliyyatı yoxdur.',
}: VaHistoryPanelProps) {
  const [filter, setFilter] = useState<VaHistoryFilter>('all');

  const isAdaptive = tone === 'adaptive';

  const { lastTopup, lastDeduct } = useMemo(
    () => resolveWalletLastEvents(wallet, transactions, financeLogs),
    [wallet, transactions, financeLogs]
  );

  // Build admin username lookup map from financeLogs (if available)
  const adminUsernameByLogId = useMemo(() => {
    const map = new Map<string, string>();
    for (const log of financeLogs) {
      if (log.id && log.adminUsername) {
        map.set(log.id, log.adminUsername);
      }
    }
    return map;
  }, [financeLogs]);

  // Exclude gift entries from VA Tarixçə — only VA alışı & VA satışı appear here
  const historyTransactions = useMemo(
    () =>
      transactions.filter(
        (tx) => tx.type === 'admin_topup' || tx.type === 'admin_deduct'
      ),
    [transactions]
  );

  const counts = useMemo(() => {
    let topup = 0;
    let deduct = 0;
    for (const tx of historyTransactions) {
      if (tx.type === 'admin_topup') topup += 1;
      else if (tx.type === 'admin_deduct') deduct += 1;
    }
    return { all: historyTransactions.length, topup, deduct };
  }, [historyTransactions]);

  const filtered = useMemo(() => {
    if (filter === 'all') return historyTransactions;
    if (filter === 'topup') return historyTransactions.filter((t) => t.type === 'admin_topup');
    return historyTransactions.filter((t) => t.type === 'admin_deduct');
  }, [historyTransactions, filter]);

  const cardBase = isAdaptive
    ? 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90'
    : 'border-zinc-800 bg-zinc-900/85';
  const titleText = isAdaptive ? 'text-zinc-950 dark:text-white' : 'text-white';
  const subText = isAdaptive ? 'text-zinc-600 dark:text-zinc-400' : 'text-zinc-400';
  const dimText = isAdaptive ? 'text-zinc-500 dark:text-zinc-500' : 'text-zinc-500';

  const filters: Array<{ id: VaHistoryFilter; label: string; count: number }> = [
    { id: 'all', label: 'Hamısı', count: counts.all },
    { id: 'topup', label: 'VA alışı', count: counts.topup },
    { id: 'deduct', label: 'VA satışı', count: counts.deduct },
  ];

  return (
    <div className="space-y-3 py-1">
      {/* Last Buy / Last Sell Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* Last Topup (VA Alışı) */}
        <div
          className={`rounded-2xl border p-3 space-y-1.5 ${
            isAdaptive
              ? 'border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/30'
              : 'border-emerald-500/30 bg-emerald-950/30'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
              <TrendingUp className="w-3.5 h-3.5" />
              Son VA alışı
            </span>
            {lastTopup && (
              <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                +{formatVaAmount(lastTopup.amount)} VA
              </span>
            )}
          </div>
          {lastTopup ? (
            <>
              <div
                className={`text-[11px] font-semibold flex items-center gap-1 tabular-nums ${titleText}`}
              >
                <Clock className="w-3 h-3 text-emerald-500 shrink-0" />
                <span>{formatVaDateTimeAz(lastTopup.atMs)}</span>
                <span className={`font-normal ${subText}`}>
                  · {formatRelativeTimeAz(lastTopup.atMs)}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-200 max-w-full">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  Admin: {lastTopup.adminName}
                  {lastTopup.adminUsername ? ` (@${lastTopup.adminUsername})` : ''}
                </span>
              </div>
            </>
          ) : (
            <div className={`text-[11px] ${subText}`}>Hələ VA alışı qeydə alınmayıb.</div>
          )}
        </div>

        {/* Last Deduct (VA Satışı / Çıxarış) */}
        <div
          className={`rounded-2xl border p-3 space-y-1.5 ${
            isAdaptive
              ? 'border-rose-500/35 bg-rose-50/70 dark:bg-rose-950/30'
              : 'border-rose-500/30 bg-rose-950/30'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-rose-700 dark:text-rose-300">
              <TrendingDown className="w-3.5 h-3.5" />
              Son VA satışı / çıxarış
            </span>
            {lastDeduct && (
              <span className="text-xs font-black text-rose-600 dark:text-rose-400 tabular-nums">
                -{formatVaAmount(lastDeduct.amount)} VA
              </span>
            )}
          </div>
          {lastDeduct ? (
            <>
              <div
                className={`text-[11px] font-semibold flex items-center gap-1 tabular-nums ${titleText}`}
              >
                <Clock className="w-3 h-3 text-rose-500 shrink-0" />
                <span>{formatVaDateTimeAz(lastDeduct.atMs)}</span>
                <span className={`font-normal ${subText}`}>
                  · {formatRelativeTimeAz(lastDeduct.atMs)}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-500/25 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-200 max-w-full">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  Admin: {lastDeduct.adminName}
                  {lastDeduct.adminUsername ? ` (@${lastDeduct.adminUsername})` : ''}
                </span>
              </div>
            </>
          ) : (
            <div className={`text-[11px] ${subText}`}>
              Hələ VA satışı / çıxarış qeydə alınmayıb.
            </div>
          )}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
        {filters.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? isAdaptive
                    ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                    : 'bg-amber-400 text-zinc-950'
                  : isAdaptive
                    ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <span>{f.label}</span>
              <span className="opacity-70 tabular-nums">({f.count})</span>
            </button>
          );
        })}
      </div>

      {/* Error Message */}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Chronological Transaction List */}
      {loading && historyTransactions.length === 0 ? (
        <div className={`rounded-2xl border px-4 py-10 text-center text-xs ${cardBase} ${subText}`}>
          Tarixçə yüklənir...
        </div>
      ) : filtered.length === 0 ? (
        <div className={`rounded-2xl border px-4 py-10 text-center text-xs ${cardBase} ${subText}`}>
          {historyTransactions.length === 0
            ? emptyText
            : 'Seçilmiş filtr üzrə əməliyyat tapılmadı.'}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((tx) => {
            const isTopup = tx.type === 'admin_topup';
            const isDeduct = tx.type === 'admin_deduct';
            const isCredit = isTopup;
            const adminUsername = adminUsernameByLogId.get(tx.id);

            const badgeLabel = isTopup ? 'VA alışı' : 'VA satışı';

            const badgeCls = isTopup
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25';

            const iconWrapCls = isTopup
              ? 'bg-emerald-500/15 text-emerald-500'
              : 'bg-rose-500/15 text-rose-500';

            return (
              <div
                key={tx.id}
                className={`rounded-2xl border px-3 py-2.5 flex items-start justify-between gap-2.5 ${cardBase}`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${iconWrapCls}`}
                  >
                    {isCredit ? (
                      <ArrowDownLeft className="w-4 h-4" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${badgeCls}`}
                      >
                        {badgeLabel}
                      </span>
                      <span className={`text-xs font-semibold truncate ${titleText}`}>
                        {tx.note}
                      </span>
                    </div>

                    {(isTopup || isDeduct) && tx.actorLabel && (
                      <div
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold max-w-full ${
                          isTopup
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {isTopup ? 'Verən admin:' : 'İcra edən admin:'} {tx.actorLabel}
                          {adminUsername ? ` (@${adminUsername})` : ''}
                        </span>
                      </div>
                    )}

                    <div className={`text-[10px] tabular-nums flex flex-wrap items-center gap-1 ${subText}`}>
                      <span>{formatVaDateTimeAz(tx.createdAtMs)}</span>
                      <span className={dimText}>
                        · {formatRelativeTimeAz(tx.createdAtMs)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 tabular-nums pt-0.5">
                  <div
                    className={`text-xs font-black ${
                      isCredit
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isCredit ? '+' : '-'}
                    {formatVaAmount(tx.amount)} VA
                  </div>
                  <div className={`text-[10px] ${dimText}`}>
                    Qalıq: {formatVaAmount(tx.balanceAfter)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
