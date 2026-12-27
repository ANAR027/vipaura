import React, { useEffect, useState } from 'react';
import {
  Archive,
  Check,
  Clock,
  Flag,
  Lock,
  Palette,
  ShieldAlert,
  ShieldBan,
  Star,
  Users,
  X,
} from 'lucide-react';
import {
  CHAT_THEMES,
  DISAPPEAR_OPTIONS,
  DM_LIMITS,
} from '../lib/validation';
import { acquireVideoModalLock } from '../lib/videoPlaybackState';
import type {
  ChatThemeId,
  Conversation,
  DirectMessage,
  SafetyReportReason,
  UserProfile,
} from '../types';
import { MediaRenderer, UserAvatar } from './MediaRenderer';

interface NewChatModalProps {
  currentUser: UserProfile;
  creators: UserProfile[];
  onClose: () => void;
  onStartDirect: (peer: UserProfile, isSecret: boolean) => Promise<void>;
  onStartGroup: (peerUids: string[], title: string) => Promise<void>;
}

export function NewChatModal({
  currentUser,
  creators,
  onClose,
  onStartDirect,
  onStartGroup,
}: NewChatModalProps) {
  const [mode, setMode] = useState<'direct' | 'secret' | 'group'>('direct');
  const [search, setSearch] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const realPeers = creators.filter(
    (c) => c.uid !== currentUser.uid && !c.uid.startsWith('demo_')
  );
  const filteredPeers = realPeers.filter(
    (c) =>
      c.username.toLowerCase().includes(search.toLowerCase()) ||
      c.displayName.toLowerCase().includes(search.toLowerCase())
  );

  const toggleMember = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid)
        ? prev.filter((id) => id !== uid)
        : prev.length < DM_LIMITS.MAX_PARTICIPANTS - 1
          ? [...prev, uid]
          : prev
    );
  };

  const handleCreateGroup = async () => {
    if (selectedUids.length === 0 || !groupTitle.trim()) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await onStartGroup(selectedUids, groupTitle.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Qrup yaradıla bilmədi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-zinc-50">
            Yeni söhbət
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800">
          {(
            [
              { id: 'direct', label: 'Şəxsi' },
              { id: 'secret', label: 'Gizli (E2EE)' },
              { id: 'group', label: 'Qrup çatı' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setMode(t.id);
                setSelectedUids([]);
              }}
              className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                mode === t.id
                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {mode === 'secret' && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Gizli söhbətlərdə mesajlar cihazınızda başdan-başa (E2EE AES-256) şifrələnir və 24 saat sonra avtomatik silinir.
            </span>
          </div>
        )}

        {mode === 'group' && (
          <input
            type="text"
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            maxLength={DM_LIMITS.GROUP_TITLE_MAX}
            placeholder="Qrupun adı (məs: Bakı Fotoqrafları)"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
          />
        )}

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="İstifadəçi axtar..."
          className="w-full px-3.5 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
        />

        <div className="max-h-60 overflow-y-auto space-y-1.5">
          {filteredPeers.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center py-6">
              Qeydiyyatlı başqa istifadəçi tapılmadı.
            </p>
          ) : (
            filteredPeers.map((peer) => {
              const selected = selectedUids.includes(peer.uid);
              return (
                <button
                  key={peer.uid}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (mode === 'group') {
                      toggleMember(peer.uid);
                    } else {
                      setErrorMsg('');
                      setBusy(true);
                      try {
                        await onStartDirect(peer, mode === 'secret');
                        onClose();
                      } catch (err) {
                        setErrorMsg(
                          err instanceof Error ? err.message : 'Söhbət açıla bilmədi.'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }
                  }}
                  className="w-full flex items-center justify-between gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar src={peer.avatarUrl} name={peer.displayName} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                        {peer.username}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {peer.displayName}
                      </p>
                    </div>
                  </div>
                  {mode === 'group' && (
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                        selected
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-zinc-300 dark:border-zinc-600'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" />}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {errorMsg && (
          <p className="text-xs text-rose-600 font-medium">{errorMsg}</p>
        )}

        {mode === 'group' && (
          <button
            type="button"
            disabled={busy || selectedUids.length === 0 || !groupTitle.trim()}
            onClick={() => void handleCreateGroup()}
            className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            Qrupu yarat ({selectedUids.length} üzv)
          </button>
        )}
      </div>
    </div>
  );
}

interface ChatSettingsModalProps {
  conv: Conversation;
  currentUid: string;
  peer: UserProfile | null;
  creators: UserProfile[];
  isBlocked: boolean;
  isStarred?: boolean;
  isArchived?: boolean;
  readReceiptsEnabled: boolean;
  secretFingerprint: string;
  onToggleReadReceipts: () => void;
  onToggleStar?: () => void;
  onToggleArchive?: () => void;
  onChangeTheme: (themeId: ChatThemeId) => void;
  onChangeDisappear: (seconds: number) => void;
  onToggleBlock: () => void;
  onReport: (reason: SafetyReportReason, details: string) => Promise<void>;
  onUpdateGroup: (updates: {
    title: string;
    participantIds: string[];
    adminIds: string[];
  }) => Promise<void>;
  onClose: () => void;
}

export function ChatSettingsModal({
  conv,
  currentUid,
  peer,
  creators,
  isBlocked,
  isStarred = false,
  isArchived = false,
  readReceiptsEnabled,
  secretFingerprint,
  onToggleReadReceipts,
  onToggleStar,
  onToggleArchive,
  onChangeTheme,
  onChangeDisappear,
  onToggleBlock,
  onReport,
  onUpdateGroup,
  onClose,
}: ChatSettingsModalProps) {
  const isGroupAdmin = conv.type === 'group' && conv.adminIds.includes(currentUid);
  const [groupTitle, setGroupTitle] = useState(conv.title);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<SafetyReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [settingsError, setSettingsError] = useState('');

  const realPeers = creators.filter((c) => !c.uid.startsWith('demo_'));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-zinc-50">
            Söhbət ayarları
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(onToggleStar || onToggleArchive) && (
          <div className="grid grid-cols-2 gap-2">
            {onToggleStar && (
              <button
                type="button"
                onClick={onToggleStar}
                className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  isStarred
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-current' : ''}`} />
                {isStarred ? 'Seçilmişdən çıxar' : 'Seçilmiş et'}
              </button>
            )}
            {onToggleArchive && (
              <button
                type="button"
                onClick={() => {
                  onToggleArchive();
                  onClose();
                }}
                className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  isArchived
                    ? 'border-[#0095F6] bg-sky-50 dark:bg-sky-950/30 text-[#0095F6]'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                {isArchived ? 'Arxivdən çıxar' : 'Arxivlə'}
              </button>
            )}
          </div>
        )}

        {conv.isSecret && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Lock className="w-4 h-4" />
              Başdan-başa şifrəli (E2EE)
            </div>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-300 font-mono">
              Təhlükəsizlik kodu: {secretFingerprint || 'E2EE-ACTIVE'}
            </p>
          </div>
        )}

        {/* Premium Chat Themes */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <Palette className="w-4 h-4 text-rose-500" />
            Premium Chat mövzusu
          </div>
          <div className="grid grid-cols-3 gap-2">
            {CHAT_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTheme(t.id)}
                className={`p-2 rounded-xl border text-left flex items-center gap-2 cursor-pointer transition-colors ${
                  conv.themeId === t.id
                    ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/30'
                    : 'border-zinc-200 dark:border-zinc-700'
                }`}
              >
                <span className={`w-4 h-4 rounded-full shrink-0 ${t.swatchClass}`} />
                <span className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  {t.name}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Disappearing messages */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <Clock className="w-4 h-4 text-rose-500" />
            Avtomatik yox olan mesajlar
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DISAPPEAR_OPTIONS.map((opt) => (
              <button
                key={opt.seconds}
                type="button"
                onClick={() => onChangeDisappear(opt.seconds)}
                className={`py-2 px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                  conv.disappearSeconds === opt.seconds
                    ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/30 text-rose-600'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Read receipts toggle */}
        <div className="flex items-center justify-between py-2 border-y border-zinc-200 dark:border-zinc-800">
          <div>
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Oxunma bildirişləri
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Mesajları oxuduğunuzu qarşı tərəfə göstər
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleReadReceipts}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              readReceiptsEnabled
                ? 'bg-emerald-600 text-white'
                : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200'
            }`}
          >
            {readReceiptsEnabled ? 'Açıq' : 'Bağlı'}
          </button>
        </div>

        {/* Group Management */}
        {conv.type === 'group' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <Users className="w-4 h-4 text-rose-500" />
              Qrup iştirakçıları ({conv.participantIds.length})
            </div>
            {isGroupAdmin && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={groupTitle}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  maxLength={DM_LIMITS.GROUP_TITLE_MAX}
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = groupTitle.trim();
                    if (!clean) {
                      setSettingsError('Qrup adı boş ola bilməz.');
                      return;
                    }
                    setSettingsError('');
                    void onUpdateGroup({
                      title: clean,
                      participantIds: conv.participantIds,
                      adminIds: conv.adminIds,
                    }).catch((err) =>
                      setSettingsError(
                        err instanceof Error ? err.message : 'Qrup adı yenilənmədi.'
                      )
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
                >
                  Saxla
                </button>
              </div>
            )}
            <div className="max-h-40 overflow-y-auto space-y-1.5">
              {realPeers
                .filter((u) => conv.participantIds.includes(u.uid) || isGroupAdmin)
                .map((u) => {
                  const inGroup = conv.participantIds.includes(u.uid);
                  const isSelf = u.uid === currentUid;
                  return (
                    <div
                      key={u.uid}
                      className="flex items-center justify-between text-xs py-1"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar src={u.avatarUrl} name={u.displayName} size="xs" />
                        <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                          {u.username}
                          {conv.adminIds.includes(u.uid) ? ' (Admin)' : ''}
                        </span>
                      </div>
                      {isGroupAdmin && !isSelf && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = inGroup
                              ? conv.participantIds.filter((id) => id !== u.uid)
                              : [...conv.participantIds, u.uid];
                            if (next.length >= 2) {
                              setSettingsError('');
                              void onUpdateGroup({
                                title: groupTitle,
                                participantIds: next,
                                adminIds: conv.adminIds.filter((id) => next.includes(id)),
                              }).catch((err) =>
                                setSettingsError(
                                  err instanceof Error
                                    ? err.message
                                    : 'İştirakçılar yenilənmədi.'
                                )
                              );
                            }
                          }}
                          className={`text-[11px] font-semibold cursor-pointer ${
                            inGroup ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {inGroup ? 'Çıxar' : 'Əlavə et'}
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Safety: Block & Report */}
        {peer && (
          <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              İstifadəçi təhlükəsizliyi
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleBlock}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  isBlocked
                    ? 'border-emerald-600 text-emerald-600'
                    : 'border-rose-300 dark:border-rose-900 text-rose-600'
                }`}
              >
                <ShieldBan className="w-3.5 h-3.5" />
                {isBlocked ? 'Bloku aç' : 'Blokla'}
              </button>
              <button
                type="button"
                onClick={() => setReportOpen((v) => !v)}
                className="py-2 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                Şikayət et
              </button>
            </div>

            {reportOpen && (
              <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800 p-3 space-y-2.5">
                {reportSent ? (
                  <p className="text-xs text-emerald-600 font-medium">
                    Şikayətiniz təhlükəsizlik komandasına göndərildi.
                  </p>
                ) : (
                  <>
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value as SafetyReportReason)}
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    >
                      <option value="spam">Spam və ya reklam</option>
                      <option value="harassment">Narahatlıq / Təhqir</option>
                      <option value="scam">Dələduzluq</option>
                      <option value="inappropriate">Uyğunsuz məzmun</option>
                    </select>
                    <textarea
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      rows={2}
                      maxLength={DM_LIMITS.REPORT_DETAILS_MAX}
                      placeholder="Qısa izah (istəyə görə)..."
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        setSettingsError('');
                        try {
                          await onReport(reportReason, reportDetails);
                          setReportSent(true);
                        } catch (err) {
                          setSettingsError(
                            err instanceof Error
                              ? err.message
                              : 'Şikayət göndərilmədi.'
                          );
                        }
                      }}
                      className="w-full py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Şikayəti göndər
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
        {settingsError && (
          <p className="text-xs text-rose-600 font-medium">{settingsError}</p>
        )}
      </div>
    </div>
  );
}

interface ForwardModalProps {
  conversations: Conversation[];
  creators: UserProfile[];
  currentUid: string;
  onSelect: (targetConv: Conversation) => Promise<void>;
  onClose: () => void;
}

export function ForwardModal({
  conversations,
  creators,
  currentUid,
  onSelect,
  onClose,
}: ForwardModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
            Mesajı yönləndir
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {errorMsg && (
          <p className="text-xs text-rose-600 font-medium">{errorMsg}</p>
        )}
        <div className="max-h-64 overflow-y-auto space-y-1.5">
          {conversations.map((c) => {
            const peerUid = c.participantIds.find((id) => id !== currentUid);
            const peer = creators.find((u) => u.uid === peerUid);
            const label =
              c.type === 'group'
                ? c.title
                : peer?.displayName || peer?.username || 'Söhbət';
            return (
              <button
                key={c.id}
                type="button"
                disabled={busyId !== null}
                onClick={async () => {
                  setErrorMsg('');
                  setBusyId(c.id);
                  try {
                    await onSelect(c);
                    onClose();
                  } catch (err) {
                    setErrorMsg(
                      err instanceof Error
                        ? err.message
                        : 'Mesaj yönləndirilmədi.'
                    );
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer text-left"
              >
                <UserAvatar
                  src={c.type === 'group' ? c.avatarUrl : peer?.avatarUrl}
                  name={label}
                  size="sm"
                />
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ViewOnceModalProps {
  message: DirectMessage;
  onClose: () => void;
}

export function ViewOnceModal({ message, onClose }: ViewOnceModalProps) {
  useEffect(() => {
    return acquireVideoModalLock();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="w-full max-w-lg flex items-center justify-between text-white mb-3">
        <span className="text-xs font-semibold text-amber-400">
          🔥 Bir dəfə baxılan media — bağlandıqdan sonra gizlənəcək
        </span>
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div
        className="w-full max-w-lg max-h-[78vh] rounded-2xl overflow-hidden bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <MediaRenderer
          mediaType={message.msgType === 'video' ? 'video' : 'image'}
          mediaUrl={message.mediaUrl}
          alt="Bir dəfə baxılan media"
          autoPlayVideo
          bypassModalLock
        />
      </div>
    </div>
  );
}
