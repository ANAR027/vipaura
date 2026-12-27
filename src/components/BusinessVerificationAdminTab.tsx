import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Clock,
  CreditCard,
  Download,
  FileText,
  Link2,
  Phone,
  Search,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { formatDisplayIntlPhone, normalizeBusinessLinkUrl } from '../lib/businessLocale';
import { downloadKycDocument } from '../lib/kycDocumentVault';
import { formatRelativeTimeAz } from '../lib/validation';
import {
  formatVerificationSlaAz,
  reviewBusinessVerificationRequest,
} from '../lib/verificationService';
import type {
  BusinessVerificationRequest,
  VerificationRequestStatus,
} from '../types';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import { KycDocumentImage } from './KycDocumentImage';
import { UserAvatar } from './MediaRenderer';

type FilterTab = 'pending' | 'approved' | 'rejected' | 'all';
type ZoomSide = 'voen' | 'front' | 'back';

interface BusinessVerificationAdminTabProps {
  requests: BusinessVerificationRequest[];
  adminEmail: string;
  currentAdminName: string;
  currentUserUid: string;
  isHeadAdmin: boolean;
  nowTickMs: number;
  onReviewCompleted?: () => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

const STATUS_META: Record<
  VerificationRequestStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'Gözləyir',
    className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  approved: {
    label: 'Təsdiqlənib',
    className: 'bg-amber-500/20 text-amber-700 dark:text-amber-300',
  },
  rejected: {
    label: 'Rədd edilib',
    className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
};

export const BusinessVerificationAdminTab: React.FC<
  BusinessVerificationAdminTabProps
> = ({
  requests,
  adminEmail,
  currentAdminName,
  currentUserUid,
  isHeadAdmin,
  nowTickMs,
  onReviewCompleted,
  onFeedback,
  onError,
}) => {
  const [filterTab, setFilterTab] = useState<FilterTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [notesByUid, setNotesByUid] = useState<Record<string, string>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [zoomDoc, setZoomDoc] = useState<{
    req: BusinessVerificationRequest;
    side: ZoomSide;
  } | null>(null);
  const [resolvedZoomSrc, setResolvedZoomSrc] = useState('');

  const counts = useMemo(() => {
    const pending = requests.filter((r) => r.status === 'pending').length;
    const approved = requests.filter((r) => r.status === 'approved').length;
    const rejected = requests.filter((r) => r.status === 'rejected').length;
    return { pending, approved, rejected, all: requests.length };
  }, [requests]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = q
      ? requests.filter(
          (r) =>
            r.username.toLowerCase().includes(q) ||
            r.displayName.toLowerCase().includes(q) ||
            r.businessName.toLowerCase().includes(q) ||
            r.voenNumber.toLowerCase().includes(q) ||
            r.ownerFullName.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q)
        )
      : filterTab === 'all'
        ? requests
        : requests.filter((r) => r.status === filterTab);
    return base;
  }, [requests, filterTab, searchQuery]);

  const handleDecision = async (
    req: BusinessVerificationRequest,
    decision: 'approved' | 'rejected'
  ) => {
    onError('');
    onFeedback('');
    setBusyUid(req.uid);
    try {
      const note = notesByUid[req.uid] ?? req.adminNote ?? '';
      await reviewBusinessVerificationRequest(
        req.uid,
        decision,
        req.businessName,
        note,
        adminEmail || currentUserUid,
        currentAdminName
      );
      onFeedback(
        decision === 'approved'
          ? `@${req.username} (${req.businessName}) Doğrulanmış Biznes kimi təsdiqləndi.`
          : `@${req.username} biznes müraciəti rədd edildi.`
      );
      if (onReviewCompleted) onReviewCompleted();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Əməliyyat yerinə yetirilmədi.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter tabs + permanent archive search */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tabular-nums">
            {(
              [
                { id: 'pending', label: 'Gözləyənlər', count: counts.pending },
                { id: 'approved', label: 'Təsdiqlənənlər', count: counts.approved },
                { id: 'rejected', label: 'Rədd edilənlər', count: counts.rejected },
                { id: 'all', label: 'Hamısı', count: counts.all },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  filterTab === t.id
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                }`}
              >
                {t.label} ({t.count})
              </button>
            ))}
          </div>
          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            VÖEN + ŞV sənədləri sistemdə daimi saxlanılır
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="İstifadəçi, biznes adı, VÖEN və ya sahib adı ilə axtar..."
            className="w-full min-h-[40px] pl-9 pr-9 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Axtarışı təmizlə"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
          Bu kateqoriyada Doğrulanmış Biznes müraciəti yoxdur.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((req) => {
            const isBusy = busyUid === req.uid;
            const meta = STATUS_META[req.status];
            const isProtectedHead =
              req.email.trim().toLowerCase() === 'anarm303@gmail.com' &&
              !isHeadAdmin;
            return (
              <article
                key={req.uid}
                className="rounded-2xl border border-amber-500/25 bg-zinc-50 dark:bg-zinc-900/50 p-4 space-y-4"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      src={req.avatarUrl}
                      name={req.displayName || req.username}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold truncate">
                          {req.businessName}
                        </span>
                        {req.status === 'approved' && (
                          <BusinessVerifiedBadge
                            size="sm"
                            businessName={req.businessName}
                          />
                        )}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        @{req.username} · {req.displayName}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                        VÖEN: <b className="text-zinc-900 dark:text-zinc-100">{req.voenNumber}</b> · Sahibi: <b className="text-zinc-900 dark:text-zinc-100">{req.ownerFullName}</b>
                      </div>
                      {(req.businessPhone || req.businessLink) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] mt-1">
                          {req.businessPhone && (
                            <a
                              href={`https://wa.me/${req.businessPhone.replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums hover:underline"
                            >
                              <Phone className="w-3 h-3 shrink-0" />
                              {formatDisplayIntlPhone(req.businessPhone)}
                            </a>
                          )}
                          {req.businessLink && (
                            <a
                              href={normalizeBusinessLinkUrl(req.businessLink)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold hover:underline truncate max-w-[220px]"
                            >
                              <Link2 className="w-3 h-3 shrink-0" />
                              {req.businessLink}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <span
                      className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold ${meta.className}`}
                    >
                      {meta.label}
                    </span>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center justify-end gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {req.status === 'pending'
                        ? formatVerificationSlaAz(req.slaDeadlineMs, nowTickMs)
                        : formatRelativeTimeAz(req.submittedAtMs)}
                    </div>
                  </div>
                </div>

                {/* 3 Document Previews */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        side: 'voen' as const,
                        label: 'VÖEN şəkli',
                        url: req.voenPhotoUrl,
                        Icon: FileText,
                      },
                      {
                        side: 'front' as const,
                        label: 'Sahibin ŞV (Ön)',
                        url: req.ownerIdFrontUrl,
                        Icon: CreditCard,
                      },
                      {
                        side: 'back' as const,
                        label: 'Sahibin ŞV (Arxa)',
                        url: req.ownerIdBackUrl,
                        Icon: CreditCard,
                      },
                    ] as const
                  ).map(({ side, label, url, Icon }) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setZoomDoc({ req, side })}
                      className="group relative rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 aspect-[16/10] text-left cursor-pointer"
                    >
                      <KycDocumentImage
                        collectionName="businessVerificationRequests"
                        userId={req.uid}
                        docKey={side}
                        fallbackUrl={url}
                        alt={label}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        autoArchiveIfLegacy
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2.5 py-2 flex items-center justify-between text-[11px] font-semibold text-white">
                        <span className="inline-flex items-center gap-1 truncate">
                          <Icon className="w-3 h-3 text-amber-400 shrink-0" />
                          {label}
                        </span>
                        <ZoomIn className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      </div>
                    </button>
                  ))}
                </div>

                {req.reviewedByName && (
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Yoxladı:{' '}
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {req.reviewedByName}
                    </span>
                  </div>
                )}

                {!isProtectedHead && (
                  <div className="space-y-2.5 pt-1">
                    <input
                      type="text"
                      value={notesByUid[req.uid] ?? req.adminNote ?? ''}
                      onChange={(e) =>
                        setNotesByUid((prev) => ({
                          ...prev,
                          [req.uid]: e.target.value,
                        }))
                      }
                      maxLength={300}
                      placeholder="Admin qeydi və ya rədd səbəbi (istəyə görə)..."
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {req.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => void handleDecision(req, 'approved')}
                          disabled={isBusy}
                          className="flex-1 min-w-[160px] min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Check className="w-4 h-4" />
                          {isBusy
                            ? 'İcra edilir...'
                            : 'Təsdiqlə (Biznes nişanı ver)'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDecision(req, 'rejected')}
                        disabled={isBusy}
                        className="flex-1 min-w-[130px] min-h-[44px] px-4 py-2 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <XCircle className="w-4 h-4" />
                        {req.status === 'approved'
                          ? 'Biznes nişanını ləğv et'
                          : 'Rədd et'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Lightbox zoom modal for VÖEN + ID Front + ID Back */}
      {zoomDoc && (
        <div
          className="fixed inset-0 z-[130] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomDoc(null)}
        >
          <div
            className="w-full max-w-3xl bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
                  <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{zoomDoc.req.businessName}</span>
                </div>
                <div className="text-[11px] text-zinc-400 tabular-nums truncate">
                  VÖEN: {zoomDoc.req.voenNumber} · {zoomDoc.req.ownerFullName}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {resolvedZoomSrc && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadKycDocument(
                        resolvedZoomSrc,
                        `${zoomDoc.req.username}_${zoomDoc.side}.jpg`
                      )
                    }
                    aria-label="Sənədi yüklə"
                    title="Sənədi yüklə"
                    className="h-9 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span className="hidden sm:inline">Yüklə</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setZoomDoc(null);
                    setResolvedZoomSrc('');
                  }}
                  aria-label="Bağla"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-zinc-800 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex items-center gap-1.5 p-2.5 border-b border-zinc-800 bg-zinc-900/60">
              {(
                [
                  { id: 'voen', label: 'VÖEN şəkli' },
                  { id: 'front', label: 'ŞV Ön tərəf' },
                  { id: 'back', label: 'ŞV Arxa tərəf' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setResolvedZoomSrc('');
                    setZoomDoc({ req: zoomDoc.req, side: tab.id });
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    zoomDoc.side === tab.id
                      ? 'bg-amber-500 text-zinc-950'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-auto p-3 flex items-center justify-center bg-black min-h-[260px]">
              <KycDocumentImage
                collectionName="businessVerificationRequests"
                userId={zoomDoc.req.uid}
                docKey={zoomDoc.side}
                fallbackUrl={
                  zoomDoc.side === 'voen'
                    ? zoomDoc.req.voenPhotoUrl
                    : zoomDoc.side === 'front'
                      ? zoomDoc.req.ownerIdFrontUrl
                      : zoomDoc.req.ownerIdBackUrl
                }
                alt={zoomDoc.side}
                className="max-h-[70vh] w-auto max-w-full object-contain rounded-lg"
                autoArchiveIfLegacy
                onResolvedSrc={setResolvedZoomSrc}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
