import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { fetchUserProfileById } from '../lib/forsajService';
import {
  ADMIN_BLOCK_DURATIONS,
  adminDeleteUserAccount,
  adminSetAccountBlock,
  deleteAccountAppeal,
  formatRemainingBlockTimeAz,
  reviewAccountAppeal,
  subscribeAllUserModerations,
} from '../lib/moderationService';
import { formatRelativeTimeAz } from '../lib/validation';
import type {
  AccountAppeal,
  AdminAssignment,
  UserModerationState,
  UserProfile,
  VaBalanceAdmin,
} from '../types';
import { UserAvatar } from './MediaRenderer';

interface AccountModerationAdminPanelProps {
  headAdminUid: string;
  headAdminName: string;
  creators: UserProfile[];
  admins: AdminAssignment[];
  vaBalanceAdmins: VaBalanceAdmin[];
  appeals: AccountAppeal[];
  onRefreshUsers?: () => Promise<void> | void;
  onReviewCompleted?: () => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

type SubTab = 'accounts' | 'appeals';
type AccountFilter = 'all' | 'admins' | 'blocked' | 'deleted';
type AppealFilter = 'pending' | 'approved' | 'rejected' | 'all';

interface TargetAccountRow {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  isAdmin: boolean;
  isFinanceAdmin: boolean;
}

export function AccountModerationAdminPanel({
  headAdminUid,
  headAdminName,
  creators,
  admins,
  vaBalanceAdmins,
  appeals,
  onRefreshUsers,
  onReviewCompleted,
  onFeedback,
  onError,
}: AccountModerationAdminPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('accounts');
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('all');
  const [appealFilter, setAppealFilter] = useState<AppealFilter>('pending');
  const [search, setSearch] = useState('');
  const [directUidInput, setDirectUidInput] = useState('');
  const [moderationMap, setModerationMap] = useState<
    Record<string, UserModerationState>
  >({});
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [durationByUid, setDurationByUid] = useState<
    Record<string, '1d' | '3d' | '7d'>
  >({});
  const [reasonByUid, setReasonByUid] = useState<Record<string, string>>({});
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [replyByAppealId, setReplyByAppealId] = useState<Record<string, string>>(
    {}
  );
  const [appealBusyId, setAppealBusyId] = useState<string | null>(null);
  const [confirmDeleteAppealId, setConfirmDeleteAppealId] = useState<
    string | null
  >(null);
  const [refreshing, setRefreshing] = useState(false);
  const [manualTargets, setManualTargets] = useState<TargetAccountRow[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    return subscribeAllUserModerations(setModerationMap);
  }, []);

  const adminUidSet = useMemo(
    () => new Set(admins.map((a) => a.uid)),
    [admins]
  );
  const finAdminUidSet = useMemo(
    () => new Set(vaBalanceAdmins.map((a) => a.uid)),
    [vaBalanceAdmins]
  );

  const allTargets = useMemo<TargetAccountRow[]>(() => {
    const map = new Map<string, TargetAccountRow>();

    const upsert = (row: Partial<TargetAccountRow> & { uid: string }) => {
      if (!row.uid || row.uid === headAdminUid || row.uid.startsWith('demo_')) {
        return;
      }
      const prev = map.get(row.uid);
      map.set(row.uid, {
        uid: row.uid,
        username: row.username || prev?.username || 'istifadeci',
        displayName:
          row.displayName || prev?.displayName || row.username || 'İstifadəçi',
        avatarUrl: row.avatarUrl || prev?.avatarUrl || '',
        isAdmin: adminUidSet.has(row.uid) || Boolean(prev?.isAdmin),
        isFinanceAdmin:
          finAdminUidSet.has(row.uid) || Boolean(prev?.isFinanceAdmin),
      });
    };

    admins.forEach((a) =>
      upsert({
        uid: a.uid,
        username: a.username,
        displayName: a.displayName,
        avatarUrl: a.avatarUrl,
      })
    );
    vaBalanceAdmins.forEach((a) =>
      upsert({
        uid: a.uid,
        username: a.username,
        displayName: a.displayName,
        avatarUrl: a.avatarUrl,
      })
    );
    creators.forEach((c) =>
      upsert({
        uid: c.uid,
        username: c.username,
        displayName: c.displayName,
        avatarUrl: c.avatarUrl,
      })
    );
    manualTargets.forEach((m) => upsert(m));
    Object.keys(moderationMap).forEach((uid) => {
      const m = moderationMap[uid];
      if (!map.has(uid) && (m.accountBlockedUntilMs > nowMs || m.accountDeleted)) {
        upsert({
          uid,
          username: uid.slice(0, 12),
          displayName: `Hesab (${uid.slice(0, 8)})`,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const aMod = moderationMap[a.uid];
      const bMod = moderationMap[b.uid];
      const aBlocked = Boolean(
        aMod && (aMod.accountDeleted || aMod.accountBlockedUntilMs > nowMs)
      );
      const bBlocked = Boolean(
        bMod && (bMod.accountDeleted || bMod.accountBlockedUntilMs > nowMs)
      );
      if (aBlocked !== bBlocked) return aBlocked ? -1 : 1;
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, 'az');
    });
  }, [
    admins,
    vaBalanceAdmins,
    creators,
    manualTargets,
    moderationMap,
    headAdminUid,
    adminUidSet,
    finAdminUidSet,
    nowMs,
  ]);

  const counts = useMemo(() => {
    let adminCount = 0;
    let blockedCount = 0;
    let deletedCount = 0;
    allTargets.forEach((t) => {
      if (t.isAdmin || t.isFinanceAdmin) adminCount++;
      const mod = moderationMap[t.uid];
      if (mod?.accountDeleted) deletedCount++;
      else if (mod && mod.accountBlockedUntilMs > nowMs) blockedCount++;
    });
    return {
      all: allTargets.length,
      admins: adminCount,
      blocked: blockedCount,
      deleted: deletedCount,
    };
  }, [allTargets, moderationMap, nowMs]);

  const filteredTargets = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@/, '');
    return allTargets.filter((t) => {
      const mod = moderationMap[t.uid];
      const isDel = Boolean(mod?.accountDeleted);
      const isBlk = !isDel && Boolean(mod && mod.accountBlockedUntilMs > nowMs);
      if (accountFilter === 'admins' && !t.isAdmin && !t.isFinanceAdmin) {
        return false;
      }
      if (accountFilter === 'blocked' && !isBlk) return false;
      if (accountFilter === 'deleted' && !isDel) return false;
      if (!q) return true;
      return (
        t.username.toLowerCase().includes(q) ||
        t.displayName.toLowerCase().includes(q) ||
        t.uid.toLowerCase().includes(q)
      );
    });
  }, [allTargets, moderationMap, accountFilter, search, nowMs]);

  const appealCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    appeals.forEach((a) => {
      if (a.status === 'pending') pending++;
      else if (a.status === 'approved') approved++;
      else rejected++;
    });
    return { pending, approved, rejected, all: appeals.length };
  }, [appeals]);

  const filteredAppeals = useMemo(() => {
    if (appealFilter === 'all') return appeals;
    return appeals.filter((a) => a.status === appealFilter);
  }, [appeals, appealFilter]);

  const handleLoadByUid = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = directUidInput.trim();
    if (!uid) return;
    if (uid === headAdminUid) {
      onError('Rəhbər Admin hesabı bloklana və ya silinə bilməz.');
      return;
    }
    onError('');
    onFeedback('');
    setBusyUid('__lookup__');
    try {
      const profile = await fetchUserProfileById(uid);
      const targetRow: TargetAccountRow = profile
        ? {
            uid: profile.uid,
            username: profile.username,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl,
            isAdmin: adminUidSet.has(profile.uid),
            isFinanceAdmin: finAdminUidSet.has(profile.uid),
          }
        : {
            uid,
            username: uid.slice(0, 12),
            displayName: `Hesab (${uid.slice(0, 8)})`,
            avatarUrl: '',
            isAdmin: adminUidSet.has(uid),
            isFinanceAdmin: finAdminUidSet.has(uid),
          };
      setManualTargets((prev) => [
        targetRow,
        ...prev.filter((p) => p.uid !== targetRow.uid),
      ]);
      setSelectedUid(targetRow.uid);
      setSearch(targetRow.uid);
      setDirectUidInput('');
      onFeedback(
        profile
          ? `@${profile.username} idarə etmə üçün açıldı.`
          : `UID (${uid.slice(0, 10)}...) idarə etmə üçün açıldı.`
      );
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'UID axtarışı zamanı xəta baş verdi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleBlock = async (target: TargetAccountRow) => {
    onError('');
    onFeedback('');
    const chosenId = durationByUid[target.uid] || '1d';
    const opt =
      ADMIN_BLOCK_DURATIONS.find((d) => d.id === chosenId) ||
      ADMIN_BLOCK_DURATIONS[0];
    const reason = (reasonByUid[target.uid] || '').trim();
    if (!reason) {
      onError('Zəhmət olmasa blok səbəbini / şərhinizi yazın.');
      return;
    }
    setBusyUid(target.uid);
    try {
      await adminSetAccountBlock({
        targetUid: target.uid,
        durationMs: opt.ms,
        durationLabel: opt.durationLabel,
        reason,
        adminUid: headAdminUid,
        adminName: headAdminName,
      });
      setConfirmDeleteUid(null);
      onFeedback(
        `@${target.username} hesabı ${opt.durationLabel} bloklandı və şərh qeydə alındı.`
      );
      onReviewCompleted?.();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Hesab bloklanarkən xəta baş verdi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleUnblock = async (target: TargetAccountRow) => {
    onError('');
    onFeedback('');
    setBusyUid(target.uid);
    try {
      await adminSetAccountBlock({
        targetUid: target.uid,
        durationMs: 0,
        durationLabel: '',
        reason: '',
        adminUid: headAdminUid,
        adminName: headAdminName,
      });
      setReasonByUid((prev) => ({ ...prev, [target.uid]: '' }));
      setConfirmDeleteUid(null);
      onFeedback(`@${target.username} hesabının bloku açıldı.`);
      onReviewCompleted?.();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Blok açılarkən xəta baş verdi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeleteAccount = async (target: TargetAccountRow) => {
    onError('');
    onFeedback('');
    const reason =
      (reasonByUid[target.uid] || '').trim() ||
      'Hesab Rəhbərlik tərəfindən silinib.';
    setBusyUid(target.uid);
    try {
      await adminDeleteUserAccount({
        targetUid: target.uid,
        reason,
        adminUid: headAdminUid,
        adminName: headAdminName,
      });
      setConfirmDeleteUid(null);
      setSelectedUid(null);
      onFeedback(
        `@${target.username} hesabı silindi və bütün admin səlahiyyətləri ləğv edildi.`
      );
      onReviewCompleted?.();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Hesab silinərkən xəta baş verdi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleAppealDecision = async (
    appeal: AccountAppeal,
    decision: 'approved' | 'rejected'
  ) => {
    onError('');
    onFeedback('');
    setAppealBusyId(appeal.id);
    try {
      const reply = (replyByAppealId[appeal.id] || '').trim();
      await reviewAccountAppeal({
        appealId: appeal.id,
        targetUid: appeal.uid,
        decision,
        adminReply: reply,
        adminUid: headAdminUid,
        adminName: headAdminName,
      });
      setReplyByAppealId((prev) => ({ ...prev, [appeal.id]: '' }));
      onFeedback(
        decision === 'approved'
          ? `@${appeal.username} etirazı təsdiqləndi və hesabın bloku açıldı.`
          : `@${appeal.username} etirazı rədd edildi.`
      );
      onReviewCompleted?.();
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Etiraz cavablanarkən xəta baş verdi.'
      );
    } finally {
      setAppealBusyId(null);
    }
  };

  const handleDeleteAppeal = async (appealId: string) => {
    onError('');
    setAppealBusyId(appealId);
    try {
      await deleteAccountAppeal(appealId);
      setConfirmDeleteAppealId(null);
      onFeedback('Etiraz qeydi silindi.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Etiraz silinə bilmədi.'
      );
    } finally {
      setAppealBusyId(null);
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

  return (
    <div className="space-y-4">
      {/* Authority Notice */}
      <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-br from-rose-950/90 via-zinc-950 to-amber-950/35 p-4 text-white space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-extrabold text-rose-300">
          <Crown className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Rəhbərlik Paneli — Bloklama, Hesab Silmə və Etirazlar</span>
        </div>
        <p className="text-xs text-zinc-200 leading-relaxed">
          İstənilən <strong>admini və ya istifadəçini</strong> 1 günlük, 3 günlük və ya 1 həftəlik bloklaya, şərh/səbəb yaza, hesabı silə və göndərilən etirazlara cavab verə bilərsiniz.
        </p>
      </div>

      {/* Sub Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('accounts')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums ${
            subTab === 'accounts'
              ? 'bg-rose-600 text-white'
              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
          }`}
        >
          <Ban className="w-4 h-4" />
          <span>Hesablar ({counts.all})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('appeals')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums ${
            subTab === 'appeals'
              ? 'bg-sky-600 text-white'
              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300 dark:hover:bg-zinc-700'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>Etirazlar ({appealCounts.pending})</span>
        </button>
      </div>

      {subTab === 'accounts' ? (
        <div className="space-y-4">
          {/* Direct UID lookup */}
          <form
            onSubmit={(e) => void handleLoadByUid(e)}
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2"
          >
            <label
              htmlFor="mod-direct-uid"
              className="block text-xs font-bold text-zinc-700 dark:text-zinc-200"
            >
              UID ilə birbaşa admin və ya istifadəçi tap
            </label>
            <div className="flex gap-2">
              <input
                id="mod-direct-uid"
                type="text"
                value={directUidInput}
                onChange={(e) => setDirectUidInput(e.target.value)}
                placeholder="İstifadəçi və ya admin UID daxil edin..."
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-rose-500"
              />
              <button
                type="submit"
                disabled={!directUidInput.trim() || busyUid === '__lookup__'}
                className="min-h-[40px] px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {busyUid === '__lookup__' ? '...' : 'Aç'}
              </button>
            </div>
          </form>

          {/* Filters + Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
              {(
                [
                  { id: 'all', label: 'Hamısı', count: counts.all },
                  { id: 'admins', label: 'Adminlər', count: counts.admins },
                  { id: 'blocked', label: 'Bloklanan', count: counts.blocked },
                  { id: 'deleted', label: 'Silinən', count: counts.deleted },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAccountFilter(f.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    accountFilter === f.id
                      ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  {f.label} ({f.count})
                </button>
              ))}
            </div>
            {onRefreshUsers && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefresh()}
                className="min-h-[34px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-rose-500"
            />
          </div>

          {filteredTargets.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Bu filtrə uyğun admin və ya istifadəçi tapılmadı.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTargets.map((target) => {
                const mod = moderationMap[target.uid];
                const isDeleted = Boolean(mod?.accountDeleted);
                const isBlocked =
                  !isDeleted &&
                  Boolean(mod && mod.accountBlockedUntilMs > nowMs);
                const isOpen = selectedUid === target.uid;
                const isBusy = busyUid === target.uid;
                const selectedDuration = durationByUid[target.uid] || '1d';
                const currentReason =
                  reasonByUid[target.uid] !== undefined
                    ? reasonByUid[target.uid]
                    : mod?.accountBlockReason || '';

                return (
                  <div
                    key={target.uid}
                    className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
                      isDeleted
                        ? 'border-rose-600/50 bg-rose-500/10'
                        : isBlocked
                          ? 'border-amber-500/45 bg-amber-500/5'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          src={target.avatarUrl}
                          name={target.displayName || target.username}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold truncate">
                              {target.displayName}
                            </span>
                            {target.isAdmin && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400">
                                <ShieldCheck className="w-3 h-3" />
                                Admin
                              </span>
                            )}
                            {target.isFinanceAdmin && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300">
                                Maliyyə
                              </span>
                            )}
                            {isDeleted && (
                              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                                Silinib
                              </span>
                            )}
                            {isBlocked && mod && (
                              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 tabular-nums">
                                Bloklanıb (
                                {mod.accountBlockDurationLabel || 'Aktiv'}) ·{' '}
                                {formatRemainingBlockTimeAz(
                                  mod.accountBlockedUntilMs
                                )}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate font-mono">
                            @{target.username} · {target.uid}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(isBlocked || isDeleted) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUnblock(target)}
                            className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>{isDeleted ? 'Bərpa et' : 'Bloku aç'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUid(isOpen ? null : target.uid);
                            setConfirmDeleteUid(null);
                          }}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                            isOpen
                              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                              : 'border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                          }`}
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>{isOpen ? 'Bağla' : 'Blok / Sil'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Saved block reason preview */}
                    {(isBlocked || isDeleted) && mod?.accountBlockReason && (
                      <div className="rounded-xl bg-black/5 dark:bg-white/5 px-3 py-2 text-[11px] text-zinc-700 dark:text-zinc-300">
                        <span className="font-bold text-rose-600 dark:text-rose-400">
                          Səbəb:{' '}
                        </span>
                        {mod.accountBlockReason}
                      </div>
                    )}

                    {/* Expanded Block / Delete Controls */}
                    {isOpen && (
                      <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                            Blok müddətini seçin
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {ADMIN_BLOCK_DURATIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setDurationByUid((prev) => ({
                                    ...prev,
                                    [target.uid]: opt.id,
                                  }))
                                }
                                className={`min-h-[38px] px-4 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${
                                  selectedDuration === opt.id
                                    ? 'bg-rose-600 border-rose-600 text-white'
                                    : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-rose-500/60'
                                }`}
                              >
                                {opt.durationLabel}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`block-reason-${target.uid}`}
                              className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                            >
                              Şərh / Blok səbəbi (istifadəçi görəcək)
                            </label>
                            <span className="text-[10px] text-zinc-400 tabular-nums">
                              {currentReason.length}/500
                            </span>
                          </div>
                          <textarea
                            id={`block-reason-${target.uid}`}
                            rows={2}
                            maxLength={500}
                            value={currentReason}
                            onChange={(e) =>
                              setReasonByUid((prev) => ({
                                ...prev,
                                [target.uid]: e.target.value,
                              }))
                            }
                            placeholder="Məs: Qayda pozuntusu, təhqir və ya saxta profil..."
                            className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs focus:outline-none focus:border-rose-500 resize-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleBlock(target)}
                            className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Ban className="w-4 h-4" />
                            <span>
                              {isBusy
                                ? 'İcra edilir...'
                                : `${
                                    ADMIN_BLOCK_DURATIONS.find(
                                      (d) => d.id === selectedDuration
                                    )?.durationLabel || '1 günlük'
                                  } blokla`}
                            </span>
                          </button>

                          {confirmDeleteUid === target.uid ? (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                Əminsiniz?
                              </span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteAccount(target)}
                                className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
                              >
                                {isBusy ? '...' : 'Bəli, sil'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteUid(null)}
                                className="min-h-[38px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold cursor-pointer"
                              >
                                Ləğv et
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteUid(target.uid)}
                              className="min-h-[40px] px-4 rounded-xl border border-rose-500/45 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                              <span>Hesabı sil</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* APPEALS SUB-TAB */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
            {(
              [
                { id: 'pending', label: 'Gözləyənlər', count: appealCounts.pending },
                { id: 'approved', label: 'Təsdiqlənənlər', count: appealCounts.approved },
                { id: 'rejected', label: 'Rədd edilənlər', count: appealCounts.rejected },
                { id: 'all', label: 'Hamısı', count: appealCounts.all },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAppealFilter(f.id)}
                className={`min-h-[34px] px-3 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                  appealFilter === f.id
                    ? 'bg-sky-600 text-white'
                    : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                }`}
              >
                {f.label} ({f.count})
              </button>
            ))}
          </div>

          {filteredAppeals.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-10 text-center space-y-2">
              <MessageSquare className="w-8 h-8 text-zinc-400 mx-auto" />
              <div className="text-sm font-semibold">Bu bölmədə etiraz yoxdur</div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Bloklanmış və ya silinmiş istifadəçilər etiraz yazdıqda burada görünəcək.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAppeals.map((appeal) => {
                const isBusy = appealBusyId === appeal.id;
                return (
                  <article
                    key={appeal.id}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/55 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          src={appeal.avatarUrl}
                          name={appeal.displayName || appeal.username}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold truncate">
                              {appeal.displayName}
                            </span>
                            {appeal.isDeletedSnapshot && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                                Silinmiş hesab
                              </span>
                            )}
                            {appeal.blockDurationLabel && !appeal.isDeletedSnapshot && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                                {appeal.blockDurationLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono truncate">
                            @{appeal.username} · {appeal.uid}
                          </div>
                        </div>
                      </div>

                      <div className="text-right space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                            appeal.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : appeal.status === 'rejected'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {appeal.status === 'approved' ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" /> Təsdiqlənib
                            </>
                          ) : appeal.status === 'rejected' ? (
                            <>
                              <XCircle className="w-3 h-3" /> Rədd edilib
                            </>
                          ) : (
                            <>
                              <Clock className="w-3 h-3" /> Gözləyir
                            </>
                          )}
                        </span>
                        <div className="text-[10px] text-zinc-400 tabular-nums">
                          {formatRelativeTimeAz(appeal.createdAtMs)}
                        </div>
                      </div>
                    </div>

                    {appeal.blockReasonSnapshot && (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                        <span className="font-bold">Əvvəlki blok səbəbi: </span>
                        {appeal.blockReasonSnapshot}
                      </div>
                    )}

                    <div className="rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                        İstifadəçinin etirazı
                      </div>
                      <p className="text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 leading-relaxed whitespace-pre-wrap">
                        {appeal.message}
                      </p>
                    </div>

                    {appeal.status === 'pending' ? (
                      <div className="space-y-2.5 pt-1">
                        <textarea
                          rows={2}
                          maxLength={500}
                          value={replyByAppealId[appeal.id] || ''}
                          onChange={(e) =>
                            setReplyByAppealId((prev) => ({
                              ...prev,
                              [appeal.id]: e.target.value,
                            }))
                          }
                          placeholder="İstifadəçiyə cavab / şərh (istəyə görə)..."
                          className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs focus:outline-none focus:border-sky-500 resize-none"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAppealDecision(appeal, 'approved')
                            }
                            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>
                              {isBusy
                                ? 'İcra edilir...'
                                : appeal.isDeletedSnapshot
                                  ? 'Təsdiqlə və Bərpa et'
                                  : 'Təsdiqlə və Bloku aç'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAppealDecision(appeal, 'rejected')
                            }
                            className="min-h-[40px] px-4 rounded-xl border border-rose-500/45 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Rədd et</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0">
                          {appeal.adminReply ? (
                            <span>
                              <strong className="text-zinc-700 dark:text-zinc-200">
                                Cavab ({appeal.reviewedByName || 'Admin'}):
                              </strong>{' '}
                              {appeal.adminReply}
                            </span>
                          ) : (
                            <span>
                              Yoxladı: {appeal.reviewedByName || 'Rəhbər Admin'}
                            </span>
                          )}
                        </div>
                        {confirmDeleteAppealId === appeal.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteAppeal(appeal.id)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Sil
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAppealId(null)}
                              className="min-h-[32px] px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] cursor-pointer"
                            >
                              Ləğv et
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAppealId(appeal.id)}
                            className="min-h-[32px] px-2.5 rounded-lg text-[11px] text-zinc-500 hover:text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Sil</span>
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
