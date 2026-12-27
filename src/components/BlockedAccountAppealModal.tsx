import React, { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  LogOut,
  MessageSquare,
  Send,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  formatRemainingBlockTimeAz,
  submitAccountAppeal,
  subscribeMyAccountAppeals,
} from '../lib/moderationService';
import { formatRelativeTimeAz } from '../lib/validation';
import type { AccountAppeal, UserModerationState, UserProfile } from '../types';

interface BlockedAccountAppealModalProps {
  uid: string;
  profile: UserProfile | null;
  fallbackEmail?: string;
  moderationState: UserModerationState;
  onSignOut: () => Promise<void> | void;
}

export function BlockedAccountAppealModal({
  uid,
  profile,
  fallbackEmail = '',
  moderationState,
  onSignOut,
}: BlockedAccountAppealModalProps) {
  const [appeals, setAppeals] = useState<AccountAppeal[]>([]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    return subscribeMyAccountAppeals(uid, setAppeals);
  }, [uid]);

  const isDeleted = Boolean(moderationState.accountDeleted);
  const isBlocked =
    !isDeleted && moderationState.accountBlockedUntilMs > nowMs;
  const displayReason =
    moderationState.accountBlockReason?.trim() ||
    moderationState.lastViolationReason?.trim() ||
    '';
  const durationLabel =
    moderationState.accountBlockDurationLabel?.trim() ||
    (isDeleted ? 'Hesab silinib' : 'Müvəqqəti blok');

  const hasPendingAppeal = appeals.some((a) => a.status === 'pending');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const trimmed = message.trim();
    if (trimmed.length < 5) {
      setErrorMsg('Zəhmət olmasa etirazınızı ən azı 5 simvolla yazın.');
      return;
    }

    setSubmitting(true);
    try {
      const safeUsername =
        profile?.username ||
        fallbackEmail.split('@')[0]?.replace(/[^a-zA-Z0-9._]/g, '').slice(0, 30) ||
        'istifadeci';
      const safeDisplayName = profile?.displayName || safeUsername;

      await submitAccountAppeal({
        uid,
        username: safeUsername,
        displayName: safeDisplayName,
        avatarUrl: profile?.avatarUrl || '',
        message: trimmed,
        blockReasonSnapshot: displayReason,
        blockDurationLabel: durationLabel,
        blockedUntilMs: moderationState.accountBlockedUntilMs || 0,
        isDeletedSnapshot: isDeleted,
      });
      setMessage('');
      setSuccessMsg(
        'Etirazınız Rəhbər Adminə göndərildi. Qərar verildikdə burada görünəcək.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Etiraz göndərilə bilmədi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!isDeleted && !isBlocked) return null;

  return (
    <div className="fixed inset-0 z-[90] bg-zinc-950/95 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-lg rounded-3xl border border-rose-500/35 bg-zinc-900 text-zinc-50 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-gradient-to-br from-rose-950 via-zinc-900 to-zinc-900 border-b border-rose-500/25 p-5 sm:p-6 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/35 text-rose-400 flex items-center justify-center shrink-0">
                {isDeleted ? (
                  <Trash2 className="w-6 h-6" />
                ) : (
                  <Ban className="w-6 h-6" />
                )}
              </div>
              <div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                  {durationLabel}
                </span>
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                  {isDeleted
                    ? 'Hesabınız silinib'
                    : 'Hesabınız müvəqqəti bloklanıb'}
                </h2>
              </div>
            </div>
          </div>

          {!isDeleted && (
            <div className="inline-flex items-center gap-2 rounded-xl bg-black/40 border border-rose-500/25 px-3 py-2 text-xs text-rose-200 tabular-nums">
              <Clock className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                Qalan blok müddəti:{' '}
                <strong className="text-white">
                  {formatRemainingBlockTimeAz(
                    moderationState.accountBlockedUntilMs
                  )}
                </strong>
              </span>
            </div>
          )}

          {displayReason && (
            <div className="rounded-2xl bg-black/45 border border-zinc-800 p-3.5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Adminin qeydi / səbəb</span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                {displayReason}
              </p>
              {moderationState.accountBlockedByName && (
                <div className="text-[11px] text-zinc-400 pt-1">
                  İcra edən: {moderationState.accountBlockedByName}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Body: Appeal Form + History */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[60vh] overflow-y-auto">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="blocked-appeal-textarea"
                className="text-xs font-extrabold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5"
              >
                <MessageSquare className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Adminə etiraz yaz</span>
              </label>
              <span className="text-[11px] text-zinc-400 tabular-nums">
                {message.length}/1000
              </span>
            </div>

            <textarea
              id="blocked-appeal-textarea"
              rows={4}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Bloklanmanın səhv olduğunu düşünürsünüzsə, ətraflı izah yazıb Rəhbər Adminə göndərin..."
              className="w-full rounded-2xl border border-zinc-700 bg-zinc-950/90 px-3.5 py-3 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-500 resize-none"
            />

            {errorMsg && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-300">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3 py-2 text-xs text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || message.trim().length < 5}
              className="w-full min-h-[44px] rounded-2xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-zinc-950 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Göndərilir...'
                  : hasPendingAppeal
                    ? 'Əlavə etiraz göndər'
                    : 'Etirazı adminə göndər'}
              </span>
            </button>
          </form>

          {/* My Appeals Status */}
          {appeals.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-zinc-800">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Göndərdiyiniz etirazlar ({appeals.length})
              </div>
              <div className="space-y-2">
                {appeals.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                          a.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : a.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {a.status === 'approved' ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" /> Təsdiqləndi
                          </>
                        ) : a.status === 'rejected' ? (
                          <>
                            <XCircle className="w-3 h-3" /> Rədd edildi
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3" /> Yoxlanılır
                          </>
                        )}
                      </span>
                      <span className="text-[10px] text-zinc-500 tabular-nums">
                        {formatRelativeTimeAz(a.createdAtMs)}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                      {a.message}
                    </p>
                    {a.adminReply && (
                      <div className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-[11px] text-sky-200 space-y-0.5">
                        <div className="font-bold text-sky-400">
                          Admin cavabı
                          {a.reviewedByName ? ` (${a.reviewedByName})` : ''}:
                        </div>
                        <p className="whitespace-pre-wrap">{a.adminReply}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-950/70 flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-500 truncate">
            {profile?.username ? `@${profile.username}` : fallbackEmail || uid}
          </span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[38px] px-3.5 rounded-xl border border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Hesabdan çıx</span>
          </button>
        </div>
      </div>
    </div>
  );
}
