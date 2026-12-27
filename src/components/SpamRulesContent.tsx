import React from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Radio,
  ShieldAlert,
  Video,
  X,
} from 'lucide-react';
import {
  formatRemainingBlockTimeAz,
  STRIKES_FOR_ACCOUNT_BAN,
} from '../lib/moderationService';
import type { UserModerationState } from '../types';

interface SpamRulesContentProps {
  moderationState?: UserModerationState | null;
}

export function SpamRulesContent({ moderationState = null }: SpamRulesContentProps) {
  const now = Date.now();
  const isAccountBlocked = Boolean(
    moderationState?.accountBlockedUntilMs &&
      moderationState.accountBlockedUntilMs > now
  );
  const isLiveBlocked = Boolean(
    moderationState?.liveBlockedUntilMs &&
      moderationState.liveBlockedUntilMs > now
  );
  const warningsInWeek = moderationState?.warningsInWeek ?? 0;

  return (
    <div className="space-y-4">
      {/* Live Account Moderation Status */}
      {moderationState && (
        <div
          className={`rounded-xl border p-3.5 space-y-2 ${
            isAccountBlocked || isLiveBlocked
              ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35'
              : warningsInWeek > 0
                ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30'
                : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/25'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold flex items-center gap-1.5 text-zinc-900 dark:text-zinc-50">
              {isAccountBlocked || isLiveBlocked ? (
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              ) : warningsInWeek > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <span>Hesabınızın cari statusu</span>
            </span>
            <span className="text-xs font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
              {warningsInWeek}/{STRIKES_FOR_ACCOUNT_BAN} həftəlik xəbərdarlıq
            </span>
          </div>

          {isAccountBlocked ? (
            <p className="text-xs text-rose-700 dark:text-rose-200 leading-relaxed">
              Səhifəniz 1 həftədə {STRIKES_FOR_ACCOUNT_BAN} qayda pozuntusuna görə 5 günlük bloklanıb. Qalan müddət:{' '}
              <strong>
                {formatRemainingBlockTimeAz(moderationState.accountBlockedUntilMs)}
              </strong>
              .
            </p>
          ) : isLiveBlocked ? (
            <p className="text-xs text-rose-700 dark:text-rose-200 leading-relaxed">
              Canlı yayım açmağınız 48 saatlıq bloklanıb. Qalan müddət:{' '}
              <strong>
                {formatRemainingBlockTimeAz(moderationState.liveBlockedUntilMs)}
              </strong>
              .
            </p>
          ) : warningsInWeek > 0 ? (
            <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              Son 1 həftə ərzində {warningsInWeek} qayda pozuntusu qeydə alınıb.{' '}
              {STRIKES_FOR_ACCOUNT_BAN} dəfə təkrarlanarsa, səhifə avtomatik 5 günlük bloklanacaq.
            </p>
          ) : (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
              Hesabınız təmizdir və heç bir aktiv spam məhdudiyyəti yoxdur.
            </p>
          )}
        </div>
      )}

      {/* Prohibited Content */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-4 space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
          <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>Qadağan olunmuş məzmun</span>
        </h3>
        <ul className="space-y-2 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <li className="flex items-start gap-2">
            <span className="text-rose-600 dark:text-rose-400 font-bold mt-0.5">1.</span>
            <span>
              <strong>Çılpaq və ya intim görüntülər:</strong> Açıq çılpaqlıq və ya bədənin intim hissələrinin (cinsiyyət orqanları, çılpaq sinə, çılpaq omba və s.) göstərilməsi qəti qadağandır.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-rose-600 dark:text-rose-400 font-bold mt-0.5">2.</span>
            <span>
              <strong>Alt paltarı ilə açıq görüntülər:</strong> Büstqalter, külot, bokser, gecəlik və digər alt paltarlarında açıq şəkildə çəkilmiş video və canlı yayımlar spam sayılır.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">✓</span>
            <span>
              <strong>İcazə verilən məzmun:</strong> Normal gündəlik geyimdə insanlar, üz, əllər, geyim/don, mənzərə və adi paylaşımlar qayda pozuntusu sayılmır.
            </span>
          </li>
        </ul>
      </div>

      {/* How Video & Live Checks Work */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
          <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          <span>Yoxlanış qaydası</span>
        </h3>

        <div className="space-y-2.5 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <div className="flex items-start gap-2.5">
            <Video className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <strong className="text-zinc-900 dark:text-zinc-100">
                Video paylaşımları, Reels, Hekayə (Story) və Canlı təkrarları:
              </strong>{' '}
              Video yükləndikdən <strong>30 saniyə sonra</strong> arxa planda avtomatik yoxlanılır. Yoxlanış prosesi gedərkən istifadəçiyə heç bir proses mesajı göstərilmir. Qayda pozuntusu aşkarlanarsa, video dərhal silinir və istifadəçiyə məlumat verilir.
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Radio className="w-4 h-4 text-pink-500 shrink-0 mt-0.5" />
            <div>
              <strong className="text-zinc-900 dark:text-zinc-100">
                Canlı yayımlar:
              </strong>{' '}
              Yayım zamanı avtomatik yoxlanılır. Qayda pozuntusu aşkarlanarsa, canlı yayım dərhal dayandırılır və istifadəçinin canlı yayım açması <strong>48 saatlıq</strong> bloklanır.
            </div>
          </div>
        </div>
      </div>

      {/* Penalty Ladder */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-4 space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
          <span>Xəbərdarlıq və bloklanma müddətləri</span>
        </h3>
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800 text-xs text-zinc-700 dark:text-zinc-300">
          <div className="py-2 flex items-center justify-between gap-3">
            <span>Video pozuntusu (yükləmədən 30 san sonra)</span>
            <span className="font-semibold text-rose-600 dark:text-rose-400 text-right shrink-0">
              Video silinir + 1 xəbərdarlıq
            </span>
          </div>
          <div className="py-2 flex items-center justify-between gap-3">
            <span>Canlı yayım pozuntusu</span>
            <span className="font-semibold text-rose-600 dark:text-rose-400 text-right shrink-0">
              48 saat canlı blok + 1 xəbərdarlıq
            </span>
          </div>
          <div className="py-2 flex items-center justify-between gap-3">
            <span>1 həftə ərzində 3 qayda pozuntusu</span>
            <span className="font-bold text-rose-600 dark:text-rose-400 text-right shrink-0">
              Səhifə 5 günlük bloklanır
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SpamRulesModalProps {
  moderationState?: UserModerationState | null;
  onClose: () => void;
}

export function SpamRulesModal({
  moderationState = null,
  onClose,
}: SpamRulesModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="spam-rules-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88dvh] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B1014] text-zinc-950 dark:text-zinc-50 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <h2
              id="spam-rules-modal-title"
              className="font-display text-base sm:text-lg font-bold truncate"
            >
              VipAura — Spam qaydaları
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <SpamRulesContent moderationState={moderationState} />
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
          >
            Aydındır
          </button>
        </div>
      </div>
    </div>
  );
}
