import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ReceiptText,
  Search,
  Undo2,
  Users,
} from 'lucide-react';
import { formatAzn, formatVaAmount, VA_COIN_LOGO_URL } from '../lib/vaWallet';
import {
  setManyVaFinanceLogsSettled,
  setVaFinanceLogSettled,
} from '../lib/vaWalletService';
import type { VaFinanceLog } from '../types';

interface VaFinancePanelProps {
  headAdminUid: string;
  logs: VaFinanceLog[];
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

interface AdminSummaryRow {
  adminUid: string;
  adminName: string;
  adminUsername: string;
  topupCount: number;
  deductCount: number;
  totalTopupVa: number;
  totalTopupAzn: number;
  totalDeductVa: number;
  unsettledTopupVa: number;
  unsettledTopupAzn: number;
  unsettledLogIds: string[];
  lastAtMs: number;
}

function formatFullDateTimeAz(ms: number): string {
  try {
    return new Date(ms).toLocaleString('az-AZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function VaFinancePanel({
  headAdminUid,
  logs,
  onFeedback,
  onError,
}: VaFinancePanelProps) {
  const [selectedAdminUid, setSelectedAdminUid] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unsettled' | 'settled'>('all');
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const summary = useMemo(() => {
    let totalTopupVa = 0;
    let totalTopupAzn = 0;
    let totalDeductVa = 0;
    let unsettledVa = 0;
    let unsettledAzn = 0;
    let unsettledCount = 0;

    const byAdminMap = new Map<string, AdminSummaryRow>();

    logs.forEach((log) => {
      let row = byAdminMap.get(log.adminUid);
      if (!row) {
        row = {
          adminUid: log.adminUid,
          adminName: log.adminName,
          adminUsername: log.adminUsername,
          topupCount: 0,
          deductCount: 0,
          totalTopupVa: 0,
          totalTopupAzn: 0,
          totalDeductVa: 0,
          unsettledTopupVa: 0,
          unsettledTopupAzn: 0,
          unsettledLogIds: [],
          lastAtMs: 0,
        };
        byAdminMap.set(log.adminUid, row);
      }
      if (log.createdAtMs > row.lastAtMs) {
        row.lastAtMs = log.createdAtMs;
        row.adminName = log.adminName;
      }

      if (log.mode === 'topup') {
        totalTopupVa += log.amount;
        totalTopupAzn += log.aznEstimate;
        row.topupCount += 1;
        row.totalTopupVa += log.amount;
        row.totalTopupAzn += log.aznEstimate;
        if (!log.settled) {
          unsettledVa += log.amount;
          unsettledAzn += log.aznEstimate;
          unsettledCount += 1;
          row.unsettledTopupVa += log.amount;
          row.unsettledTopupAzn += log.aznEstimate;
          row.unsettledLogIds.push(log.id);
        }
      } else {
        totalDeductVa += log.amount;
        row.deductCount += 1;
        row.totalDeductVa += log.amount;
        if (!log.settled) {
          row.unsettledLogIds.push(log.id);
        }
      }
    });

    const adminRows = Array.from(byAdminMap.values()).sort(
      (a, b) => b.totalTopupVa - a.totalTopupVa || b.lastAtMs - a.lastAtMs
    );

    return {
      totalTopupVa,
      totalTopupAzn: Math.round(totalTopupAzn * 100) / 100,
      totalDeductVa,
      unsettledVa,
      unsettledAzn: Math.round(unsettledAzn * 100) / 100,
      unsettledCount,
      adminRows,
    };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@/, '');
    return logs.filter((log) => {
      if (selectedAdminUid !== 'all' && log.adminUid !== selectedAdminUid) {
        return false;
      }
      if (statusFilter === 'unsettled' && log.settled) return false;
      if (statusFilter === 'settled' && !log.settled) return false;
      if (!q) return true;
      return (
        log.adminName.toLowerCase().includes(q) ||
        log.adminUsername.toLowerCase().includes(q) ||
        log.targetUsername.toLowerCase().includes(q) ||
        log.targetDisplayName.toLowerCase().includes(q) ||
        log.targetWalletId.toLowerCase().includes(q) ||
        log.note.toLowerCase().includes(q)
      );
    });
  }, [logs, selectedAdminUid, statusFilter, search]);

  const handleToggleOne = async (log: VaFinanceLog) => {
    setBusyKey(log.id);
    onError('');
    onFeedback('');
    try {
      const nextSettled = !log.settled;
      await setVaFinanceLogSettled(log.id, nextSettled, headAdminUid);
      onFeedback(
        nextSettled
          ? `${log.adminName} → @${log.targetUsername} (${formatVaAmount(log.amount)} VA) açot edildi kimi qeyd olundu.`
          : 'Qeyd yenidən "Açot gözləyir" statusuna qaytarıldı.'
      );
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Açot statusu yenilənə bilmədi.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleSettleAdminAll = async (row: AdminSummaryRow) => {
    if (row.unsettledLogIds.length === 0) return;
    setBusyKey(`admin:${row.adminUid}`);
    onError('');
    onFeedback('');
    try {
      await setManyVaFinanceLogsSettled(row.unsettledLogIds, true, headAdminUid);
      onFeedback(
        `"${row.adminName}" üzrə ${row.unsettledLogIds.length} gözləyən əməliyyat (${formatVaAmount(row.unsettledTopupVa)} VA / ${formatAzn(row.unsettledTopupAzn)}) açot edildi!`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Admin açotu icra edilə bilmədi.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Tarix',
      'Admin',
      'Admin username',
      'Emeliyyat',
      'Istifadeci username',
      'Kaslok ID',
      'VA miqdari',
      'AZN deyer',
      'Evvelki balans',
      'Yeni balans',
      'Qeyd',
      'Acot status',
    ];
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = filteredLogs.map((l) => [
      formatFullDateTimeAz(l.createdAtMs),
      l.adminName,
      l.adminUsername,
      l.mode === 'topup' ? 'Artirma' : 'Azaltma',
      `@${l.targetUsername}`,
      l.targetWalletId,
      l.amount,
      l.aznEstimate,
      l.targetBalanceBefore,
      l.targetBalanceAfter,
      l.note,
      l.settled ? 'Acot edildi' : 'Gozleyir',
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vipaura-va-maliyye-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950/90 via-zinc-950 to-amber-950/40 p-4 text-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <img
              src={VA_COIN_LOGO_URL}
              alt="VA"
              className="w-9 h-9 rounded-full object-cover ring-2 ring-amber-400/80 bg-black shrink-0"
            />
            <div>
              <h3 className="text-sm font-extrabold text-emerald-200 flex items-center gap-1.5">
                <ReceiptText className="w-4 h-4" />
                Maliyyə və Admin Açot Sistemi
              </h3>
              <p className="text-[11px] text-zinc-300">
                Hansı adminin hansı istifadəçiyə nə qədər VA artırdığını real vaxtda izləyin və açot edin.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={filteredLogs.length === 0}
            onClick={handleExportCsv}
            className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV yüklə</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
          <div className="rounded-xl bg-black/45 border border-emerald-500/25 p-3">
            <div className="text-[11px] text-zinc-400">Ümumi artırılan</div>
            <div className="text-base font-black text-emerald-300 mt-0.5">
              +{formatVaAmount(summary.totalTopupVa)} VA
            </div>
            <div className="text-[11px] font-semibold text-amber-300">
              {formatAzn(summary.totalTopupAzn)}
            </div>
          </div>

          <div className="rounded-xl bg-black/45 border border-amber-500/35 p-3">
            <div className="text-[11px] text-zinc-400">Açot gözləyən</div>
            <div className="text-base font-black text-amber-300 mt-0.5">
              {formatVaAmount(summary.unsettledVa)} VA
            </div>
            <div className="text-[11px] font-semibold text-amber-200">
              {formatAzn(summary.unsettledAzn)} · {summary.unsettledCount} ədəd
            </div>
          </div>

          <div className="rounded-xl bg-black/45 border border-rose-500/25 p-3">
            <div className="text-[11px] text-zinc-400">Azaldılan VA</div>
            <div className="text-base font-black text-rose-300 mt-0.5">
              -{formatVaAmount(summary.totalDeductVa)} VA
            </div>
            <div className="text-[11px] text-zinc-400">Baş Admin</div>
          </div>

          <div className="rounded-xl bg-black/45 border border-zinc-700 p-3">
            <div className="text-[11px] text-zinc-400">Ümumi əməliyyat</div>
            <div className="text-base font-black text-white mt-0.5">
              {logs.length}
            </div>
            <div className="text-[11px] text-zinc-400">
              {summary.adminRows.length} admin
            </div>
          </div>
        </div>
      </div>

      {/* Per-Admin Breakdown Table */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Adminlər üzrə açot</span>
          </h4>
          {selectedAdminUid !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedAdminUid('all')}
              className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
            >
              Hamısını göstər
            </button>
          )}
        </div>

        {summary.adminRows.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 text-xs text-zinc-500 dark:text-zinc-400 text-center">
            Hələ heç bir VA balans artırma əməliyyatı qeydə alınmayıb.
          </div>
        ) : (
          <div className="space-y-2">
            {summary.adminRows.map((row) => {
              const isSelected = selectedAdminUid === row.adminUid;
              const isSettling = busyKey === `admin:${row.adminUid}`;
              return (
                <div
                  key={row.adminUid}
                  className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    isSelected
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedAdminUid(isSelected ? 'all' : row.adminUid)
                    }
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-sm font-extrabold text-zinc-950 dark:text-zinc-50 truncate">
                      {row.adminName}
                      {row.adminUsername && (
                        <span className="text-xs font-medium text-zinc-500 ml-1.5">
                          @{row.adminUsername}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>
                        Artırma: <strong className="text-emerald-600 dark:text-emerald-400">+{formatVaAmount(row.totalTopupVa)} VA</strong> ({formatAzn(row.totalTopupAzn)})
                      </span>
                      <span>· {row.topupCount} əməliyyat</span>
                      {row.unsettledTopupVa > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-bold">
                          Açot gözləyir: {formatVaAmount(row.unsettledTopupVa)} VA ({formatAzn(row.unsettledTopupAzn)})
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          Açot tamamdır
                        </span>
                      )}
                    </div>
                  </button>

                  {row.unsettledLogIds.length > 0 && (
                    <button
                      type="button"
                      disabled={isSettling}
                      onClick={() => void handleSettleAdminAll(row)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {isSettling
                          ? 'Gözləyin...'
                          : `Açot et (${row.unsettledLogIds.length})`}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Admin adı, @natik1122, Kaşlok İD və ya qeyd axtar..."
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
          />
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {(
            [
              { id: 'all', label: 'Hamısı' },
              { id: 'unsettled', label: 'Gözləyən' },
              { id: 'settled', label: 'Açot edildi' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStatusFilter(item.id)}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                statusFilter === item.id
                  ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chronological Audit Log */}
      <div className="space-y-2.5">
        {filteredLogs.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center text-xs text-zinc-500">
            Seçilmiş filtr üzrə maliyyə qeydi tapılmadı.
          </div>
        ) : (
          filteredLogs.map((log) => {
            const busy = busyKey === log.id;
            const isTopup = log.mode === 'topup';
            return (
              <article
                key={log.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-100 leading-snug">
                      <strong className="font-extrabold text-violet-700 dark:text-violet-300">
                        {log.adminName}
                      </strong>{' '}
                      <span className="text-zinc-500">→</span>{' '}
                      <strong className="font-bold text-zinc-950 dark:text-white">
                        @{log.targetUsername}
                      </strong>{' '}
                      <span className="text-zinc-500 dark:text-zinc-400">
                        istifadəçisinə
                      </span>{' '}
                      <strong
                        className={`font-black tabular-nums ${
                          isTopup
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isTopup ? '+' : '-'}
                        {formatVaAmount(log.amount)} VA
                      </strong>{' '}
                      <span className="text-zinc-500 dark:text-zinc-400">
                        {isTopup ? 'balans artırdı' : 'balans azaltdı'}
                      </span>
                    </p>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                        {log.targetWalletId}
                      </span>
                      <span className="font-bold text-zinc-700 dark:text-zinc-300">
                        {formatAzn(log.aznEstimate)}
                      </span>
                      <span>
                        {formatVaAmount(log.targetBalanceBefore)} →{' '}
                        {formatVaAmount(log.targetBalanceAfter)} VA
                      </span>
                      <span>· {formatFullDateTimeAz(log.createdAtMs)}</span>
                    </div>

                    {log.note && (
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 italic">
                        Qeyd: {log.note}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleOne(log)}
                    className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50 ${
                      log.settled
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                    }`}
                  >
                    {log.settled ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Açot edildi</span>
                        <Undo2 className="w-3 h-3 opacity-65 ml-0.5" />
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        <span>{busy ? '...' : 'Açot et'}</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
