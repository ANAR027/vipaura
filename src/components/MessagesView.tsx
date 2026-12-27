import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  ChevronDown,
  Clock,
  Copy,
  Edit3,
  Eye,
  Flame,
  Forward,
  Heart,
  ImagePlus,
  Info,
  Languages,
  Loader2,
  Lock,
  Mic,
  MoreHorizontal,
  Phone,
  Pin,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Smile,
  SquarePen,
  Star,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { evaluateDirectMessagePermission } from '../lib/dmPrivacy';
import {
  decryptSecretText,
  encryptSecretText,
  ensureOwnE2eeKeys,
  getSecretChatInfo,
} from '../lib/e2ee';
import {
  createCallRecord,
  createGroupConversation,
  createOrGetDirectConversation,
  deleteDirectMessageForAll,
  editDirectMessage,
  markConversationRead,
  markViewOnceViewed,
  sendDirectMessage,
  submitSafetyReport,
  subscribeMessages,
  toggleBlockUser,
  toggleMessageReaction,
  transcribeVoiceMessage,
  translateMessageText,
  updateConversationPrefs,
  updateConversationThemeOrTimer,
  updateGroupSettings,
  uploadAudioBlob,
} from '../lib/dmService';
import { uploadMediaFile } from '../lib/forsajService';
import { markMediaPermissionsPromptedOnce } from '../lib/mediaPermissions';
import {
  CHAT_THEMES,
  DM_LIMITS,
  formatRelativeTimeAz,
  looksLikeSpam,
} from '../lib/validation';
import type {
  CallRecord,
  CallType,
  ChatThemeId,
  Conversation,
  DirectMessage,
  MessageFolder,
  SafetyReportReason,
  UserProfile,
} from '../types';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import type { ActiveCallSession } from './CallModal';
import {
  ChatSettingsModal,
  ForwardModal,
  NewChatModal,
  ViewOnceModal,
} from './DmModals';
import {
  ANIMATED_REACTION_PACK,
  EXTENDED_REACTION_EMOJIS,
  INSTAGRAM_QUICK_REACTIONS,
  InstagramEmojiDrawer,
  InstagramVoicePlayer,
  InstagramVoiceRecorderBar,
  isPureEmojiMessage,
  RICH_STICKERS,
} from './InstagramDmWidgets';
import { MediaRenderer, UserAvatar } from './MediaRenderer';

interface MessagesViewProps {
  currentUser: UserProfile | null;
  creators: UserProfile[];
  conversations: Conversation[];
  calls: CallRecord[];
  blockedIds: Set<string>;
  followingIds?: Set<string>;
  followerIds?: Set<string>;
  onlineIds: Set<string>;
  lastSeenMap: Record<string, number>;
  typingByConv: Record<string, string[]>;
  initialConversationId?: string | null;
  onSelectConversationClear?: () => void;
  onSendTyping: (convId: string, targetUids: string[], isTyping: boolean) => void;
  onStartCall: (session: ActiveCallSession) => void;
  onSendSignal: (payload: Record<string, unknown>) => void;
  onSelectAuthor?: (uid: string) => void;
  onRequireAuth: () => void;
}

export function MessagesView({
  currentUser,
  creators,
  conversations,
  calls,
  blockedIds,
  followingIds,
  followerIds,
  onlineIds,
  lastSeenMap,
  typingByConv,
  initialConversationId,
  onSelectConversationClear,
  onSendTyping,
  onStartCall,
  onSendSignal,
  onSelectAuthor,
  onRequireAuth,
}: MessagesViewProps) {
  const [leftTab, setLeftTab] = useState<'chats' | 'calls'>('chats');
  const [folder, setFolder] = useState<MessageFolder>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [spamFilterEnabled, setSpamFilterEnabled] = useState(true);
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('forsaj_read_receipts') !== 'false';
    } catch {
      return true;
    }
  });

  // Personal Instagram-style DM Note (persisted locally per user)
  const [myNote, setMyNote] = useState<string>('');
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  useEffect(() => {
    if (!currentUser) return;
    try {
      const saved = localStorage.getItem(`vipaura_dm_note_${currentUser.uid}`) || '';
      setMyNote(saved);
    } catch {
      setMyNote('');
    }
  }, [currentUser?.uid]);

  const [activeConvId, setActiveConvId] = useState<string | null>(
    initialConversationId || null
  );
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [secretInfo, setSecretInfo] = useState<{
    mode: 'ecdh' | 'room';
    fingerprint: string;
  } | null>(null);

  const [textInput, setTextInput] = useState('');
  const [replyTo, setReplyTo] = useState<DirectMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<DirectMessage | null>(null);
  const [viewOnceToggle, setViewOnceToggle] = useState(false);
  const [scheduleInput, setScheduleInput] = useState('');
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);
  const [reactionBarMsgId, setReactionBarMsgId] = useState<string | null>(null);
  const [showMoreReactions, setShowMoreReactions] = useState(false);

  const [recording, setRecording] = useState(false);
  const [voiceLocked, setVoiceLocked] = useState(false);
  const [slideCancelActive, setSlideCancelActive] = useState(false);
  const [recordPaused, setRecordPaused] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [recordLevels, setRecordLevels] = useState<number[]>(
    () => Array(30).fill(20)
  );
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [transcribingId, setTranscribingId] = useState<string | null>(null);
  const [translateTargetLang, setTranslateTargetLang] = useState('Azərbaycan dili');

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [forwardingMsg, setForwardingMsg] = useState<DirectMessage | null>(null);
  const [viewOnceModalMsg, setViewOnceModalMsg] = useState<DirectMessage | null>(
    null
  );
  const [startingPeerUid, setStartingPeerUid] = useState<string | null>(null);

  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const cancelVoiceRef = useRef(false);
  const startingVoiceRef = useRef(false);
  const voiceGestureRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    locked: boolean;
    cancelled: boolean;
  } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rawMicStreamRef = useRef<MediaStream | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const rafLevelRef = useRef<number | undefined>(undefined);
  const recordTimerRef = useRef<number | undefined>(undefined);
  const typingStopRef = useRef<number | undefined>(undefined);
  const inFlightReadRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialConversationId) {
      setActiveConvId(initialConversationId);
      setLeftTab('chats');
      onSelectConversationClear?.();
    }
  }, [initialConversationId, onSelectConversationClear]);

  useEffect(() => {
    if (!currentUser) return;
    void ensureOwnE2eeKeys(currentUser.uid);
  }, [currentUser?.uid]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const getPeerProfile = (conv: Conversation): UserProfile | null => {
    if (!currentUser || conv.type === 'group') return null;
    const peerId = conv.participantIds.find((id) => id !== currentUser.uid);
    return creators.find((c) => c.uid === peerId) || null;
  };

  useEffect(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      cancelVoiceRecording();
    }
    if (!activeConv) {
      setMessages([]);
    }
    setReplyTo(null);
    setEditingMsg(null);
    setActiveActionMsgId(null);
    setReactionBarMsgId(null);
    setShowMoreReactions(false);
    setShowStickers(false);
    setShowSchedulePicker(false);
    setErrorMsg('');
    setDecryptedMap({});
    if (!activeConv) return;
    const unsub = subscribeMessages(activeConv.id, setMessages);
    return unsub;
  }, [activeConv?.id]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
      }
      if (rafLevelRef.current) {
        window.cancelAnimationFrame(rafLevelRef.current);
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
      if (typingStopRef.current) {
        window.clearTimeout(typingStopRef.current);
      }
      if (rawMicStreamRef.current) {
        rawMicStreamRef.current.getTracks().forEach((t) => t.stop());
        rawMicStreamRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          cancelVoiceRef.current = true;
          recorderRef.current.onstop = null;
          recorderRef.current.stream.getTracks().forEach((t) => t.stop());
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!currentUser || !activeConv || !activeConv.isSecret) {
      setSecretInfo(null);
      return;
    }
    const peerId =
      activeConv.participantIds.find((id) => id !== currentUser.uid) || null;
    void getSecretChatInfo(currentUser.uid, activeConv.id, peerId).then(
      setSecretInfo
    );

    const encryptedMsgs = messages.filter(
      (m) => m.encrypted && m.text.startsWith('enc:') && !decryptedMap[m.id]
    );
    if (encryptedMsgs.length === 0) return;

    let cancelled = false;
    void (async () => {
      const next: Record<string, string> = {};
      for (const m of encryptedMsgs) {
        next[m.id] = await decryptSecretText(
          m.text,
          currentUser.uid,
          activeConv.id,
          peerId
        );
      }
      if (!cancelled) {
        setDecryptedMap((prev) => ({ ...prev, ...next }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeConv?.id, activeConv?.isSecret, messages, currentUser?.uid]);

  const unreadKey = activeConv?.unreadFor.join(',') || '';
  useEffect(() => {
    if (!currentUser || !activeConv || !readReceiptsEnabled) return;
    if (!activeConv.acceptedBy.includes(currentUser.uid)) return;

    const unreadMsgs = messages.filter(
      (m) =>
        m.senderId !== currentUser.uid &&
        !m.readBy.includes(currentUser.uid) &&
        (!m.scheduledForMs || m.scheduledForMs <= nowTick)
    );
    if (activeConv.unreadFor.includes(currentUser.uid) || unreadMsgs.length > 0) {
      if (inFlightReadRef.current === activeConv.id) return;
      inFlightReadRef.current = activeConv.id;
      void markConversationRead(activeConv, currentUser.uid, unreadMsgs)
        .catch(() => {})
        .finally(() => {
          if (inFlightReadRef.current === activeConv.id) {
            inFlightReadRef.current = null;
          }
        });
    }
  }, [
    activeConv?.id,
    unreadKey,
    messages.length,
    currentUser?.uid,
    readReceiptsEnabled,
    nowTick,
  ]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.id, messages.length]);

  const currentUid = currentUser?.uid || '';

  const noteFriends = useMemo(() => {
    if (!currentUid) return [];
    return creators
      .filter(
        (c) =>
          c.uid !== currentUid &&
          !c.uid.startsWith('demo_') &&
          !blockedIds.has(c.uid)
      )
      .sort((a, b) => {
        const ao = onlineIds.has(a.uid) ? 1 : 0;
        const bo = onlineIds.has(b.uid) ? 1 : 0;
        if (ao !== bo) return bo - ao;
        return b.updatedAtMs - a.updatedAtMs;
      })
      .slice(0, 14);
  }, [creators, currentUid, blockedIds, onlineIds]);

  const visibleConversations = useMemo(() => {
    if (!currentUid) return [];
    const q = searchQuery.trim().toLowerCase();
    return conversations
      .filter((c) => {
        const peer = getPeerProfile(c);
        if (peer && blockedIds.has(peer.uid) && folder !== 'archived') {
          return false;
        }
        const isArchived = c.archivedBy.includes(currentUid);
        const isStarred = c.starredBy.includes(currentUid);
        const isAccepted = c.acceptedBy.includes(currentUid);
        const isUnread = c.unreadFor.includes(currentUid);

        if (folder === 'archived' && !isArchived) return false;
        if (folder !== 'archived' && isArchived) return false;
        if (folder === 'requests' && isAccepted) return false;
        if (folder === 'all' && !isAccepted) return false;
        if (folder === 'unread' && (!isUnread || !isAccepted)) return false;
        if (folder === 'starred' && !isStarred) return false;

        if (!q) return true;
        const name =
          c.type === 'group'
            ? c.title
            : `${peer?.username || ''} ${peer?.displayName || ''}`;
        return (
          name.toLowerCase().includes(q) ||
          c.lastMessageText.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aStar = a.starredBy.includes(currentUid) ? 1 : 0;
        const bStar = b.starredBy.includes(currentUid) ? 1 : 0;
        if (aStar !== bStar) return bStar - aStar;
        return b.lastMessageAtMs - a.lastMessageAtMs;
      });
  }, [conversations, folder, searchQuery, blockedIds, currentUid, creators]);

  const folderCounts = useMemo(() => {
    if (!currentUid) return { unread: 0, requests: 0 };
    let unread = 0;
    let requests = 0;
    for (const c of conversations) {
      if (c.archivedBy.includes(currentUid)) continue;
      if (!c.acceptedBy.includes(currentUid)) requests += 1;
      else if (c.unreadFor.includes(currentUid)) unread += 1;
    }
    return { unread, requests };
  }, [conversations, currentUid]);

  const visibleMessages = useMemo(() => {
    if (!currentUid) return [];
    return messages.filter((m) => {
      if (blockedIds.has(m.senderId)) return false;
      if (m.expiresAtMs > 0 && m.expiresAtMs <= nowTick) return false;
      if (
        m.scheduledForMs > 0 &&
        m.scheduledForMs > nowTick &&
        m.senderId !== currentUid
      ) {
        return false;
      }
      return true;
    });
  }, [messages, blockedIds, nowTick, currentUid]);

  const lastMyMessageId = useMemo(() => {
    if (!currentUid) return null;
    for (let i = visibleMessages.length - 1; i >= 0; i--) {
      if (visibleMessages[i].senderId === currentUid) {
        return visibleMessages[i].id;
      }
    }
    return null;
  }, [visibleMessages, currentUid]);

  const stopVoicePreview = () => {
    const a = previewAudioRef.current;
    if (a) {
      try {
        a.pause();
        a.src = '';
      } catch {
        // ignore
      }
      previewAudioRef.current = null;
    }
    if (previewUrlRef.current) {
      try {
        URL.revokeObjectURL(previewUrlRef.current);
      } catch {
        // ignore
      }
      previewUrlRef.current = null;
    }
    setPreviewPlaying(false);
  };

  const stopVoiceTimersAndPreview = () => {
    stopVoicePreview();
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = undefined;
    }
    if (rafLevelRef.current) {
      window.cancelAnimationFrame(rafLevelRef.current);
      rafLevelRef.current = undefined;
    }
  };

  const cleanupVoiceMeter = () => {
    stopVoiceTimersAndPreview();
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (rawMicStreamRef.current) {
      rawMicStreamRef.current.getTracks().forEach((t) => t.stop());
      rawMicStreamRef.current = null;
    }
  };

  const cancelVoiceRecording = () => {
    cancelVoiceRef.current = true;
    voiceGestureRef.current = null;
    setRecording(false);
    setVoiceLocked(false);
    setSlideCancelActive(false);
    setRecordPaused(false);
    stopVoiceTimersAndPreview();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupVoiceMeter();
      }
    } else {
      cleanupVoiceMeter();
    }
  };

  const togglePauseVoiceRecording = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    try {
      if (rec.state === 'recording' && typeof rec.pause === 'function') {
        try {
          if (typeof rec.requestData === 'function') {
            rec.requestData();
          }
        } catch {
          // ignore if requestData unsupported while pausing
        }
        rec.pause();
        setRecordPaused(true);
      } else if (rec.state === 'paused' && typeof rec.resume === 'function') {
        stopVoicePreview();
        rec.resume();
        setRecordPaused(false);
      }
    } catch {
      // ignore unsupported pause
    }
  };

  const togglePreviewVoiceRecording = () => {
    if (previewPlaying && previewAudioRef.current) {
      stopVoicePreview();
      return;
    }
    stopVoicePreview();
    const chunks = audioChunksRef.current;
    if (!chunks || chunks.length === 0) {
      setErrorMsg('Dinləmək üçün hələ səs yazılmayıb.');
      return;
    }
    const mime = recorderRef.current?.mimeType || chunks[0]?.type || 'audio/webm';
    const blob = new Blob(chunks, { type: mime });
    if (blob.size < 100) {
      setErrorMsg('Səs yazısı çox qısadır.');
      return;
    }
    const url = URL.createObjectURL(blob);
    previewUrlRef.current = url;
    const audio = new Audio(url);
    audio.muted = false;
    audio.volume = 1;
    previewAudioRef.current = audio;
    audio.onended = () => {
      stopVoicePreview();
    };
    audio.onerror = () => {
      stopVoicePreview();
      setErrorMsg('Səs yazısı oxudula bilmədi.');
    };
    setPreviewPlaying(true);
    void audio.play().catch(() => {
      stopVoicePreview();
      setErrorMsg('Səs yazısı oxudula bilmədi.');
    });
  };

  const sendVoiceRecording = () => {
    cancelVoiceRef.current = false;
    voiceGestureRef.current = null;
    setRecording(false);
    setVoiceLocked(false);
    setSlideCancelActive(false);
    setRecordPaused(false);
    // Keep AudioContext & mic tracks alive until MediaRecorder finishes flushing final chunk in onstop
    stopVoiceTimersAndPreview();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        if (rec.state === 'recording' && typeof rec.requestData === 'function') {
          rec.requestData();
        }
      } catch {
        // ignore if requestData unsupported
      }
      try {
        rec.stop();
      } catch {
        cleanupVoiceMeter();
      }
    } else {
      cleanupVoiceMeter();
    }
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const g = voiceGestureRef.current;
      if (!g || !g.active || g.locked) return;
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      if (dy < -45) {
        g.locked = true;
        g.cancelled = false;
        setVoiceLocked(true);
        setSlideCancelActive(false);
        return;
      }
      if (dx < -65) {
        g.cancelled = true;
        setSlideCancelActive(true);
      } else {
        g.cancelled = false;
        setSlideCancelActive(false);
      }
    };

    const onPointerFinish = () => {
      const g = voiceGestureRef.current;
      if (!g || !g.active) return;
      g.active = false;
      if (g.locked) {
        setVoiceLocked(true);
        setSlideCancelActive(false);
        return;
      }
      if (g.cancelled) {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          cancelVoiceRecording();
        } else {
          setSlideCancelActive(false);
        }
        return;
      }
      const heldMs = Date.now() - g.startTime;
      if (heldMs < 280) {
        // Quick tap on Mic locks into hands-free Instagram voice bar with Pause & Send
        g.locked = true;
        setVoiceLocked(true);
        setSlideCancelActive(false);
      } else if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        // Long press released -> auto-send immediately like Instagram
        sendVoiceRecording();
      } else {
        g.locked = true;
        setVoiceLocked(true);
      }
    };

    const onPointerCancel = () => {
      const g = voiceGestureRef.current;
      if (!g || !g.active || g.locked) return;
      g.active = false;
      cancelVoiceRecording();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerFinish);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerFinish);
      window.removeEventListener('pointercancel', onPointerCancel);
      stopVoicePreview();
    };
  }, []);

  if (!currentUser) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B1014] p-10 text-center space-y-4">
        <div className="w-20 h-20 rounded-full border-2 border-zinc-900 dark:border-zinc-100 mx-auto flex items-center justify-center">
          <Send className="w-9 h-9 text-zinc-900 dark:text-zinc-100 -rotate-12" />
        </div>
        <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50">
          Mesajlarınız
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Dostlarınıza şəxsi mesajlar, foto və səsli qeydlər göndərmək, görüntülü zəng etmək üçün hesabınıza daxil olun.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-6 py-2.5 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] text-white text-sm font-semibold cursor-pointer"
        >
          Daxil ol və ya qeydiyyat
        </button>
      </div>
    );
  }

  const activePeer = activeConv ? getPeerProfile(activeConv) : null;
  const activeTitle = activeConv
    ? activeConv.type === 'group'
      ? activeConv.title || 'Qrup çatı'
      : activePeer?.displayName || activePeer?.username || 'İstifadəçi'
    : '';
  const activeTargetUids = activeConv
    ? activeConv.participantIds.filter((id) => id !== currentUser.uid)
    : [];
  const activeTheme =
    CHAT_THEMES.find((t) => t.id === activeConv?.themeId) || CHAT_THEMES[0];

  const activeDmPerm = useMemo(() => {
    if (!activeConv || activeConv.type !== 'direct' || !currentUser || !activePeer) {
      return null;
    }
    return evaluateDirectMessagePermission({
      senderUid: currentUser.uid,
      peer: activePeer,
      senderFollowsPeer: Boolean(followingIds?.has(activePeer.uid)),
      peerFollowsSender: Boolean(followerIds?.has(activePeer.uid)),
      conversation: activeConv,
    });
  }, [activeConv, currentUser, activePeer, followingIds, followerIds]);

  const activePrivacyCtx =
    activeConv?.type === 'direct' && activePeer
      ? {
          peer: activePeer,
          senderFollowsPeer: followingIds
            ? followingIds.has(activePeer.uid)
            : undefined,
          peerFollowsSender: followerIds
            ? followerIds.has(activePeer.uid)
            : undefined,
        }
      : undefined;

  const resolveDisplayText = (m: DirectMessage): string => {
    if (m.deletedForAll) return 'Bu mesaj silindi';
    if (m.encrypted) return decryptedMap[m.id] || '🔒 Şifrə açılır...';
    return m.text;
  };

  const handleOpenFriendChat = async (peer: UserProfile) => {
    if (startingPeerUid) return;
    setStartingPeerUid(peer.uid);
    setErrorMsg('');
    try {
      const conv = await createOrGetDirectConversation(
        currentUser,
        peer,
        false,
        true
      );
      setActiveConvId(conv.id);
      setLeftTab('chats');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Söhbət açıla bilmədi.'
      );
    } finally {
      setStartingPeerUid(null);
    }
  };

  const handleSaveNote = () => {
    const clean = noteDraft.trim().slice(0, 60);
    setMyNote(clean);
    try {
      if (clean) {
        localStorage.setItem(`vipaura_dm_note_${currentUser.uid}`, clean);
      } else {
        localStorage.removeItem(`vipaura_dm_note_${currentUser.uid}`);
      }
    } catch {
      // ignore storage errors
    }
    setNoteEditorOpen(false);
  };

  const handleEmitTyping = (val: string) => {
    setTextInput(val);
    if (!activeConv || activeTargetUids.length === 0) return;
    onSendTyping(activeConv.id, activeTargetUids, val.trim().length > 0);
    if (typingStopRef.current) window.clearTimeout(typingStopRef.current);
    typingStopRef.current = window.setTimeout(() => {
      onSendTyping(activeConv.id, activeTargetUids, false);
    }, 2000);
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !textInput.trim() || sending) return;
    if (activePeer && blockedIds.has(activePeer.uid)) {
      setErrorMsg('Bu istifadəçini bloklamısınız. Mesaj göndərmək üçün bloku açın.');
      return;
    }
    if (!editingMsg && activeDmPerm && !activeDmPerm.allowed) {
      setErrorMsg(activeDmPerm.reasonAz);
      return;
    }

    setErrorMsg('');
    setSending(true);
    try {
      const plain = textInput.trim().slice(0, DM_LIMITS.TEXT_MAX);
      if (editingMsg) {
        const finalText = activeConv.isSecret
          ? await encryptSecretText(
              plain,
              currentUser.uid,
              activeConv.id,
              activePeer?.uid || null
            )
          : plain;
        await editDirectMessage(activeConv.id, editingMsg.id, finalText);
        setEditingMsg(null);
      } else {
        const payloadText = activeConv.isSecret
          ? await encryptSecretText(
              plain,
              currentUser.uid,
              activeConv.id,
              activePeer?.uid || null
            )
          : plain;
        const scheduledMs = scheduleInput
          ? new Date(scheduleInput).getTime()
          : 0;
        await sendDirectMessage(
          activeConv,
          currentUser,
          {
            msgType: 'text',
            text: payloadText,
            encrypted: activeConv.isSecret,
            replyToId: replyTo?.id,
            replyToSnippet: replyTo ? resolveDisplayText(replyTo).slice(0, 120) : '',
            scheduledForMs: scheduledMs > Date.now() ? scheduledMs : 0,
          },
          activePrivacyCtx
        );
        onSendTyping(activeConv.id, activeTargetUids, false);
        setReplyTo(null);
        setScheduleInput('');
        setShowSchedulePicker(false);
      }
      setTextInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mesaj göndərilmədi.');
    } finally {
      setSending(false);
    }
  };

  const handleUploadMedia = async (file: File | undefined) => {
    if (!file || !activeConv) return;
    if (activeDmPerm && !activeDmPerm.allowed) {
      setErrorMsg(activeDmPerm.reasonAz);
      return;
    }
    setErrorMsg('');
    setUploadingMedia(true);
    try {
      const { url, mediaType } = await uploadMediaFile(file);
      await sendDirectMessage(
        activeConv,
        currentUser,
        {
          msgType: mediaType === 'video' ? 'video' : 'image',
          text: '',
          mediaUrl: url,
          viewOnce: viewOnceToggle,
          replyToId: replyTo?.id,
          replyToSnippet: replyTo ? resolveDisplayText(replyTo).slice(0, 120) : '',
        },
        activePrivacyCtx
      );
      setViewOnceToggle(false);
      setReplyTo(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Media göndərilmədi.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSendSticker = async (stickerId: string, emoji: string) => {
    if (!activeConv) return;
    if (activeDmPerm && !activeDmPerm.allowed) {
      setErrorMsg(activeDmPerm.reasonAz);
      return;
    }
    setShowStickers(false);
    setErrorMsg('');
    try {
      await sendDirectMessage(
        activeConv,
        currentUser,
        {
          msgType: 'sticker',
          text: emoji,
          stickerId,
        },
        activePrivacyCtx
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Stiker göndərilmədi.');
    }
  };

  const startVoiceRecording = async (options?: { holdMode?: boolean }) => {
    if (!activeConv || !currentUser || recording || startingVoiceRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      voiceGestureRef.current = null;
      setErrorMsg('Bu brauzer səs yazmanı dəstəkləmir.');
      return;
    }

    const targetConv = activeConv;
    const targetUser = currentUser;
    const holdMode = Boolean(options?.holdMode);
    startingVoiceRef.current = true;
    setErrorMsg('');

    try {
      markMediaPermissionsPromptedOnce();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: { ideal: true },
            noiseSuppression: { ideal: true },
            autoGainControl: { ideal: true },
            channelCount: { ideal: 1 },
            sampleRate: { ideal: 48000 },
            sampleSize: { ideal: 16 },
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      rawMicStreamRef.current = stream;

      const gesture = voiceGestureRef.current;
      if (holdMode && gesture?.cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        rawMicStreamRef.current = null;
        voiceGestureRef.current = null;
        return;
      }

      // Build clean voice processing chain (cuts low rumble/wind, softens hiss, adds clarity & prevents clipping)
      let recordStream: MediaStream = stream;
      let analyserNode: AnalyserNode | null = null;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          let ctx: AudioContext;
          try {
            ctx = new AudioCtx({ sampleRate: 48000 });
          } catch {
            ctx = new AudioCtx();
          }
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          audioCtxRef.current = ctx;

          const src = ctx.createMediaStreamSource(stream);
          const highpass = ctx.createBiquadFilter();
          highpass.type = 'highpass';
          highpass.frequency.value = 85;
          highpass.Q.value = 0.707;

          const lowpass = ctx.createBiquadFilter();
          lowpass.type = 'lowpass';
          lowpass.frequency.value = 14000;
          lowpass.Q.value = 0.707;

          const presence = ctx.createBiquadFilter();
          presence.type = 'peaking';
          presence.frequency.value = 3000;
          presence.Q.value = 1.0;
          presence.gain.value = 2.0;

          const compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -18;
          compressor.knee.value = 20;
          compressor.ratio.value = 3;
          compressor.attack.value = 0.004;
          compressor.release.value = 0.18;

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          analyser.smoothingTimeConstant = 0.72;
          analyserNode = analyser;

          src.connect(highpass);
          highpass.connect(lowpass);
          lowpass.connect(presence);
          presence.connect(compressor);
          compressor.connect(analyser);

          // Only route the filtered stream to MediaRecorder when AudioContext is actively running
          if (
            ctx.state === 'running' &&
            typeof ctx.createMediaStreamDestination === 'function'
          ) {
            const dest = ctx.createMediaStreamDestination();
            compressor.connect(dest);
            if (dest.stream.getAudioTracks().length > 0) {
              recordStream = dest.stream;
            }
          }
        }
      } catch {
        // Fallback smoothly to raw mic stream if Web Audio is unavailable
        recordStream = stream;
      }

      const preferredAudioMime = [
        'audio/webm;codecs=opus',
        'audio/ogg;codecs=opus',
        'audio/mp4',
        'audio/webm',
      ].find(
        (m) =>
          typeof MediaRecorder.isTypeSupported === 'function' &&
          MediaRecorder.isTypeSupported(m)
      );
      let rec: MediaRecorder;
      try {
        rec = preferredAudioMime
          ? new MediaRecorder(recordStream, {
              mimeType: preferredAudioMime,
              audioBitsPerSecond: 128_000,
            })
          : new MediaRecorder(recordStream, { audioBitsPerSecond: 128_000 });
      } catch {
        try {
          rec = preferredAudioMime
            ? new MediaRecorder(recordStream, { mimeType: preferredAudioMime })
            : new MediaRecorder(recordStream);
        } catch {
          rec = new MediaRecorder(stream);
        }
      }

      audioChunksRef.current = [];
      cancelVoiceRef.current = false;

      // Live microphone AnalyserNode for reactive 30-bar waveform timeline
      if (analyserNode) {
        const analyser = analyserNode;
        const data = new Uint8Array(analyser.frequencyBinCount);
        let lastSample = 0;
        const loop = (ts: number) => {
          if (!recorderRef.current || recorderRef.current.state === 'inactive') {
            return;
          }
          if (ts - lastSample > 75 && recorderRef.current.state === 'recording') {
            lastSample = ts;
            analyser.getByteFrequencyData(data);
            const avg =
              data.reduce((sum, v) => sum + v, 0) / Math.max(1, data.length);
            const norm = Math.max(18, Math.min(100, Math.round((avg / 120) * 100)));
            setRecordLevels((prev) => [...prev.slice(1), norm]);
          }
          rafLevelRef.current = window.requestAnimationFrame(loop);
        };
        rafLevelRef.current = window.requestAnimationFrame(loop);
      }

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      rec.onstop = async () => {
        setVoiceLocked(false);
        setSlideCancelActive(false);
        recordStream.getTracks().forEach((t) => t.stop());
        stream.getTracks().forEach((t) => t.stop());
        cleanupVoiceMeter();
        if (cancelVoiceRef.current) {
          cancelVoiceRef.current = false;
          audioChunksRef.current = [];
          return;
        }
        const blob = new Blob(audioChunksRef.current, {
          type: rec.mimeType || preferredAudioMime || 'audio/webm',
        });
        audioChunksRef.current = [];
        if (blob.size < 300) return;
        setUploadingMedia(true);
        try {
          const url = await uploadAudioBlob(blob);
          await sendDirectMessage(
            targetConv,
            targetUser,
            {
              msgType: 'audio',
              text: '',
              mediaUrl: url,
            },
            activePrivacyCtx
          );
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Səs göndərilmədi.');
        } finally {
          setUploadingMedia(false);
        }
      };

      recorderRef.current = rec;
      rec.start(500);
      setRecording(true);
      setVoiceLocked(!holdMode || Boolean(voiceGestureRef.current?.locked));
      setSlideCancelActive(false);
      setRecordPaused(false);
      setRecordSec(0);
      setRecordLevels(Array(30).fill(20));
      setShowStickers(false);
      recordTimerRef.current = window.setInterval(() => {
        if (recorderRef.current?.state === 'recording') {
          setRecordSec((s) => s + 1);
        }
      }, 1000);
    } catch {
      voiceGestureRef.current = null;
      setVoiceLocked(false);
      setSlideCancelActive(false);
      setErrorMsg('Mikrofona icazə verilmədi.');
    } finally {
      startingVoiceRef.current = false;
    }
  };

  const handleMicPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (recording || startingVoiceRef.current) return;
    voiceGestureRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      locked: false,
      cancelled: false,
    };
    void startVoiceRecording({ holdMode: true });
  };

  const handleInsertEmoji = (emoji: string) => {
    const el = textInputRef.current;
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const next = textInput.slice(0, start) + emoji + textInput.slice(end);
      handleEmitTyping(next);
      window.requestAnimationFrame(() => {
        el.focus();
        const pos = start + emoji.length;
        el.setSelectionRange(pos, pos);
      });
    } else {
      handleEmitTyping(textInput + emoji);
    }
  };

  const handleInitiateCall = async (callType: CallType) => {
    if (!activeConv || activeTargetUids.length === 0) return;
    setErrorMsg('');
    const finalType: CallType =
      activeConv.type === 'group' ? 'group' : callType;
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      await createCallRecord({
        id: callId,
        convId: activeConv.id,
        caller: currentUser,
        participantIds: activeConv.participantIds,
        callType: finalType,
      });

      onSendSignal({
        type: 'call:invite',
        callId,
        convId: activeConv.id,
        callerName: currentUser.displayName || currentUser.username,
        callerAvatar: currentUser.avatarUrl,
        callType: finalType,
        participantIds: activeConv.participantIds,
        targetUids: activeTargetUids,
      });

      onStartCall({
        callId,
        convId: activeConv.id,
        callType: finalType,
        direction: 'outgoing',
        peerName: activeTitle,
        peerAvatar:
          activeConv.type === 'group'
            ? activeConv.avatarUrl
            : activePeer?.avatarUrl || '',
        targetUids: activeTargetUids,
        participantCount: activeConv.participantIds.length,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Zəng başladılmadı.');
    }
  };

  const activeTypingUsers = activeConv ? typingByConv[activeConv.id] || [] : [];
  const isPeerOnline = activePeer ? onlineIds.has(activePeer.uid) : false;
  const peerLastSeen = activePeer ? lastSeenMap[activePeer.uid] : undefined;

  return (
    <div className="max-w-6xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] h-[calc(100dvh-138px)] min-h-[480px] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B1014] overflow-hidden shadow-sm">
        {/* LEFT PANE: Instagram Direct Inbox */}
        <aside
          className={`flex flex-col border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B1014] min-h-0 ${
            activeConv ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Instagram Inbox Header: @username + Calls Toggle + Compose Icon */}
          <div className="px-4 pt-4 pb-3 space-y-3 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setLeftTab((prev) => (prev === 'chats' ? 'calls' : 'chats'))
                }
                className="flex items-center gap-1.5 min-w-0 cursor-pointer group"
              >
                <span className="text-lg font-bold tracking-tight text-zinc-950 dark:text-zinc-50 truncate">
                  {currentUser.username}
                </span>
                {currentUser.isVerifiedBadge && (
                  <BadgeCheck className="w-4 h-4 text-[#0095F6] shrink-0" />
                )}
                {currentUser.isBusinessVerified && (
                  <BusinessVerifiedBadge
                    size="md"
                    businessName={currentUser.businessName}
                  />
                )}
                <ChevronDown className="w-4 h-4 text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-100 shrink-0" />
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setLeftTab((prev) => (prev === 'chats' ? 'calls' : 'chats'))
                  }
                  aria-label="Zəng tarixçəsi"
                  title="Zəng tarixçəsi"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    leftTab === 'calls'
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                  }`}
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setNewChatOpen(true)}
                  aria-label="Yeni mesaj"
                  title="Yeni mesaj"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                >
                  <SquarePen className="w-5 h-5" />
                </button>
              </div>
            </div>

            {leftTab === 'chats' && (
              <>
                {/* Instagram Search Bar + Spam Filter */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Axtar"
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-300 dark:focus:ring-zinc-700"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setSpamFilterEnabled((v) => !v)}
                    title="Spam filtri"
                    aria-label="Spam filtri"
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      spamFilterEnabled
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    <ShieldAlert className="w-4 h-4" />
                  </button>
                </div>

                {/* Instagram Notes & Active Friends Strip */}
                <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pt-3 pb-1">
                  {/* Own Note */}
                  <button
                    type="button"
                    onClick={() => {
                      setNoteDraft(myNote);
                      setNoteEditorOpen(true);
                    }}
                    className="relative flex flex-col items-center gap-1.5 shrink-0 w-[68px] cursor-pointer group"
                  >
                    <div className="px-2 py-1 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-[10px] leading-tight text-zinc-700 dark:text-zinc-200 max-w-[68px] truncate shadow-sm -mb-2.5 z-10">
                      {myNote || 'Qeyd...'}
                    </div>
                    <UserAvatar
                      src={currentUser.avatarUrl}
                      name={currentUser.displayName}
                      size="lg"
                    />
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate w-full text-center">
                      Qeydin
                    </span>
                  </button>

                  {noteFriends.map((friend) => {
                    const isOnline = onlineIds.has(friend.uid);
                    return (
                      <button
                        key={friend.uid}
                        type="button"
                        disabled={startingPeerUid === friend.uid}
                        onClick={() => void handleOpenFriendChat(friend)}
                        className="relative flex flex-col items-center gap-1.5 shrink-0 w-[68px] pt-3.5 cursor-pointer group"
                      >
                        <div className="relative">
                          <UserAvatar
                            src={friend.avatarUrl}
                            name={friend.displayName}
                            size="lg"
                          />
                          {isOnline && (
                            <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B1014]" />
                          )}
                        </div>
                        <span className="text-[11px] text-zinc-700 dark:text-zinc-300 truncate w-full text-center group-hover:text-zinc-950 dark:group-hover:text-white">
                          {friend.displayName.split(' ')[0] || friend.username}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Messages / Requests Header + Filter Pills */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[15px] font-bold text-zinc-950 dark:text-zinc-50">
                      Mesajlar
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setFolder((prev) =>
                          prev === 'requests' ? 'all' : 'requests'
                        )
                      }
                      className={`text-xs font-semibold cursor-pointer ${
                        folder === 'requests'
                          ? 'text-zinc-900 dark:text-zinc-100 underline'
                          : 'text-[#0095F6] hover:text-[#1877F2]'
                      }`}
                    >
                      Sorğular{folderCounts.requests ? ` (${folderCounts.requests})` : ''}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'all', label: 'Əsas' },
                        {
                          id: 'unread',
                          label: `Oxunmamış${folderCounts.unread ? ` (${folderCounts.unread})` : ''}`,
                        },
                        { id: 'starred', label: 'Seçilmiş' },
                        { id: 'archived', label: 'Arxiv' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFolder(tab.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                          folder === tab.id
                            ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                            : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {leftTab === 'calls' && (
              <div className="flex items-center justify-between pt-1">
                <h2 className="text-[15px] font-bold text-zinc-950 dark:text-zinc-50">
                  Zənglər
                </h2>
                <button
                  type="button"
                  onClick={() => setLeftTab('chats')}
                  className="text-xs font-semibold text-[#0095F6] cursor-pointer"
                >
                  Mesajlara qayıt
                </button>
              </div>
            )}
          </div>

          {/* Conversation List OR Call History */}
          <div className="flex-1 overflow-y-auto">
            {leftTab === 'chats' ? (
              visibleConversations.length === 0 ? (
                <div className="p-8 text-center space-y-2.5">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Bu bölmədə hələ söhbət yoxdur.
                  </p>
                  <button
                    type="button"
                    onClick={() => setNewChatOpen(true)}
                    className="text-xs font-semibold text-[#0095F6] hover:underline cursor-pointer"
                  >
                    Yeni mesaj göndər
                  </button>
                </div>
              ) : (
                visibleConversations.map((c) => {
                  const peer = getPeerProfile(c);
                  const title =
                    c.type === 'group'
                      ? c.title || 'Qrup çatı'
                      : peer?.displayName || peer?.username || 'İstifadəçi';
                  const online = peer ? onlineIds.has(peer.uid) : false;
                  const unread = c.unreadFor.includes(currentUser.uid);
                  const starred = c.starredBy.includes(currentUser.uid);
                  const isTyping = (typingByConv[c.id] || []).length > 0;

                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveConvId(c.id)}
                      className={`w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/70 transition-colors cursor-pointer ${
                        activeConvId === c.id
                          ? 'bg-zinc-100/90 dark:bg-zinc-900'
                          : ''
                      }`}
                    >
                      <div className="relative shrink-0">
                        <UserAvatar
                          src={c.type === 'group' ? c.avatarUrl : peer?.avatarUrl}
                          name={title}
                          size="lg"
                        />
                        {online && (
                          <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B1014]" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {c.isSecret && (
                            <Lock className="w-3 h-3 text-emerald-500 shrink-0" />
                          )}
                          {c.type === 'group' && (
                            <Users className="w-3 h-3 text-zinc-400 shrink-0" />
                          )}
                          <span
                            className={`text-sm truncate ${
                              unread
                                ? 'font-bold text-zinc-950 dark:text-zinc-50'
                                : 'font-medium text-zinc-900 dark:text-zinc-100'
                            }`}
                          >
                            {title}
                          </span>
                          {peer?.isVerifiedBadge && (
                            <BadgeCheck className="w-3.5 h-3.5 text-[#0095F6] shrink-0" />
                          )}
                          {peer?.isBusinessVerified && (
                            <BusinessVerifiedBadge
                              size="sm"
                              businessName={peer.businessName}
                            />
                          )}
                          {starred && (
                            <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 mt-0.5 text-xs">
                          <span
                            className={`truncate ${
                              isTyping
                                ? 'text-[#0095F6] font-medium'
                                : unread
                                  ? 'text-zinc-950 dark:text-zinc-100 font-semibold'
                                  : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {isTyping ? 'Yazır...' : c.lastMessageText || 'Söhbətə başla'}
                          </span>
                          <span className="text-zinc-400 shrink-0">·</span>
                          <span className="text-zinc-400 shrink-0 tabular-nums">
                            {formatRelativeTimeAz(c.lastMessageAtMs)}
                          </span>
                        </div>
                      </div>

                      {unread && (
                        <span className="w-2.5 h-2.5 rounded-full bg-[#0095F6] shrink-0" />
                      )}
                    </button>
                  );
                })
              )
            ) : calls.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Hələ zəng tarixçəsi yoxdur.
              </div>
            ) : (
              calls.map((call) => {
                const isCaller = call.callerId === currentUser.uid;
                return (
                  <div
                    key={call.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        src={call.callerAvatar}
                        name={call.callerName}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                          {call.callerName}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {call.callType === 'video'
                            ? 'Video zəng'
                            : call.callType === 'group'
                              ? 'Qrup zəngi'
                              : 'Səsli zəng'}{' '}
                          · {isCaller ? 'Gedən' : 'Gələn'} ·{' '}
                          {call.durationSec > 0
                            ? `${call.durationSec}s`
                            : call.status === 'declined'
                              ? 'Rədd edildi'
                              : call.status === 'missed'
                                ? 'Cavabsız'
                                : formatRelativeTimeAz(call.createdAtMs)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveConvId(call.convId);
                        setLeftTab('chats');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                    >
                      Aç
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANE: Instagram Active Conversation */}
        <section
          className={`flex flex-col min-w-0 h-full min-h-0 ${activeTheme.bgClass} ${
            activeConv ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3.5">
              <div className="w-24 h-24 rounded-full border-2 border-zinc-900 dark:border-zinc-100 flex items-center justify-center text-zinc-900 dark:text-zinc-100">
                <Send className="w-10 h-10 -rotate-12" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-semibold text-zinc-950 dark:text-zinc-50">
                  Mesajlarınız
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-xs">
                  Dostunuza və ya qrupa şəxsi foto və mesaj göndərin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                className="px-5 py-2 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] text-white text-sm font-semibold cursor-pointer"
              >
                Mesaj göndər
              </button>
            </div>
          ) : (
            <>
              {/* Instagram Thread Header */}
              <div className="px-4 h-16 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/90 dark:bg-[#0B1014]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveConvId(null)}
                    aria-label="Geri"
                    className="lg:hidden w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (activePeer && onSelectAuthor) {
                        onSelectAuthor(activePeer.uid);
                      } else {
                        setSettingsOpen(true);
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      <UserAvatar
                        src={
                          activeConv.type === 'group'
                            ? activeConv.avatarUrl
                            : activePeer?.avatarUrl
                        }
                        name={activeTitle}
                        size="sm"
                      />
                      {isPeerOnline && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B1014]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate flex items-center gap-1">
                        {activeTitle}
                        {activePeer?.isVerifiedBadge && (
                          <BadgeCheck className="w-3.5 h-3.5 text-[#0095F6] shrink-0" />
                        )}
                        {activePeer?.isBusinessVerified && (
                          <BusinessVerifiedBadge
                            size="sm"
                            businessName={activePeer.businessName}
                          />
                        )}
                        {activeConv.isSecret && (
                          <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        )}
                      </h2>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {activeTypingUsers.length > 0 ? (
                          <span className="text-[#0095F6] font-semibold">
                            Yazır...
                          </span>
                        ) : activeConv.type === 'group' ? (
                          `Qrup · ${activeConv.participantIds.length} iştirakçı`
                        ) : isPeerOnline ? (
                          'İndi aktiv'
                        ) : peerLastSeen ? (
                          `Son aktivlik: ${formatRelativeTimeAz(peerLastSeen)}`
                        ) : activePeer ? (
                          `@${activePeer.username}`
                        ) : (
                          'VipAura DM'
                        )}
                      </p>
                    </div>
                  </button>
                </div>

                {/* Instagram Thread Actions: Phone, Video, Info */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleInitiateCall('audio')}
                    aria-label="Səsli zəng"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    <Phone className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleInitiateCall('video')}
                    aria-label="Video zəng"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    <Video className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    aria-label="Söhbət məlumatı və ayarları"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    <Info className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Pinned Message Banner */}
              {activeConv.pinnedMessageId && (
                <div className="px-4 py-2 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/50 flex items-center justify-between gap-3 text-xs shrink-0">
                  <div className="flex items-center gap-2 min-w-0 text-amber-900 dark:text-amber-200">
                    <Pin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">
                      Bərkidilmiş: {activeConv.pinnedPreview}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void updateConversationThemeOrTimer(activeConv.id, {
                        pinnedMessageId: '',
                        pinnedPreview: '',
                      }).catch(() => setErrorMsg('Bərkitmə ləğv edilmədi.'))
                    }
                    className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                  >
                    Ləğv et
                  </button>
                </div>
              )}

              {/* Message Request Prompt */}
              {!activeConv.acceptedBy.includes(currentUser.uid) && (
                <div className="px-4 py-3 bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <p className="text-xs text-zinc-700 dark:text-zinc-200">
                    Bu istifadəçidən mesaj sorğusu gəlib. Yazışmaya davam etmək istəyirsiniz?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void updateConversationPrefs(activeConv.id, {
                          acceptedBy: [...activeConv.acceptedBy, currentUser.uid],
                        }).catch(() => setErrorMsg('Sorğu qəbul edilmədi.'))
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-[#0095F6] text-white text-xs font-semibold cursor-pointer"
                    >
                      Qəbul et
                    </button>
                    {activePeer && (
                      <button
                        type="button"
                        onClick={() =>
                          void toggleBlockUser(currentUser.uid, activePeer.uid, false).catch(
                            () => setErrorMsg('Bloklama mümkün olmadı.')
                          )
                        }
                        className="px-3.5 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-semibold cursor-pointer"
                      >
                        Blokla
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto px-4 py-5 space-y-1">
                {/* Instagram Peer Profile Intro at Top */}
                <div className="pt-2 pb-6 flex flex-col items-center text-center space-y-2">
                  <UserAvatar
                    src={
                      activeConv.type === 'group'
                        ? activeConv.avatarUrl
                        : activePeer?.avatarUrl
                    }
                    name={activeTitle}
                    size="xl"
                  />
                  <div>
                    <div className="text-base font-bold text-zinc-950 dark:text-zinc-50 flex items-center justify-center gap-1">
                      {activeTitle}
                      {activePeer?.isVerifiedBadge && (
                        <BadgeCheck className="w-4 h-4 text-[#0095F6]" />
                      )}
                      {activePeer?.isBusinessVerified && (
                        <BusinessVerifiedBadge
                          size="md"
                          businessName={activePeer.businessName}
                        />
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {activeConv.type === 'group'
                        ? `VipAura Qrup · ${activeConv.participantIds.length} üzv`
                        : `${activePeer?.username || ''} · VipAura`}
                    </div>
                  </div>
                  {activePeer && onSelectAuthor ? (
                    <button
                      type="button"
                      onClick={() => onSelectAuthor(activePeer.uid)}
                      className="px-4 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100 cursor-pointer"
                    >
                      Profilə bax
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="px-4 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100 cursor-pointer"
                    >
                      Söhbət ayarları
                    </button>
                  )}
                </div>

                {activeConv.isSecret && (
                  <div className="mx-auto max-w-md mb-4 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2 text-center text-[11px] text-emerald-800 dark:text-emerald-200">
                    🔒 Gizli söhbət aktivdir. Mesajlar başdan-başa şifrələnir (Kod:{' '}
                    <span className="font-mono font-bold">
                      {secretInfo?.fingerprint || 'E2EE'}
                    </span>
                    ).
                  </div>
                )}

                {visibleMessages.map((m, idx) => {
                  const prevMsg = visibleMessages[idx - 1];
                  const nextMsg = visibleMessages[idx + 1];
                  const isMine = m.senderId === currentUser.uid;
                  const sameAsPrev = Boolean(prevMsg && prevMsg.senderId === m.senderId);
                  const sameAsNext = Boolean(nextMsg && nextMsg.senderId === m.senderId);
                  const bodyText = resolveDisplayText(m);
                  const isScheduledFuture =
                    m.scheduledForMs > 0 && m.scheduledForMs > nowTick;
                  const isSpam =
                    spamFilterEnabled && !isMine && !m.encrypted && looksLikeSpam(bodyText);
                  const hasViewedOnce =
                    m.viewOnce && m.viewedBy.includes(currentUser.uid);
                  const otherParticipants = activeConv.participantIds.filter(
                    (id) => id !== currentUser.uid
                  );
                  const isReadByPeer = otherParticipants.some((id) =>
                    m.readBy.includes(id)
                  );

                  const reactionCounts = m.reactions.reduce<Record<string, number>>(
                    (acc, r) => {
                      const emoji = r.split(':')[1];
                      if (emoji) acc[emoji] = (acc[emoji] || 0) + 1;
                      return acc;
                    },
                    {}
                  );
                  const hasReactions = Object.keys(reactionCounts).length > 0;

                  // Instagram grouped bubble corners
                  const bubbleRadius = isMine
                    ? `${sameAsPrev ? 'rounded-tr-md' : 'rounded-tr-[22px]'} ${
                        sameAsNext ? 'rounded-br-md' : 'rounded-br-[22px]'
                      } rounded-l-[22px]`
                    : `${sameAsPrev ? 'rounded-tl-md' : 'rounded-tl-[22px]'} ${
                        sameAsNext ? 'rounded-bl-md' : 'rounded-bl-[22px]'
                      } rounded-r-[22px]`;

                  const isStickerOnly = m.msgType === 'sticker' && !m.deletedForAll;
                  const isEmojiOnly =
                    m.msgType === 'text' &&
                    !m.deletedForAll &&
                    !m.encrypted &&
                    !m.replyToSnippet &&
                    !m.forwardedFrom &&
                    isPureEmojiMessage(bodyText);
                  const richStickerMeta = isStickerOnly
                    ? [...RICH_STICKERS, ...ANIMATED_REACTION_PACK].find(
                        (s) => s.id === m.stickerId
                      )
                    : undefined;

                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} ${
                        sameAsPrev ? 'mt-0.5' : 'mt-3'
                      } ${hasReactions ? 'mb-3' : ''}`}
                    >
                      {activeConv.type === 'group' && !isMine && !sameAsPrev && (
                        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 pl-10 mb-1">
                          {m.senderName}
                        </span>
                      )}

                      <div
                        className={`group flex items-end gap-2 max-w-[85%] sm:max-w-[74%] ${
                          isMine ? 'flex-row-reverse' : 'flex-row'
                        }`}
                      >
                        {/* Incoming Peer Avatar on last message of group */}
                        {!isMine && (
                          <div className="w-7 shrink-0">
                            {!sameAsNext && (
                              <UserAvatar
                                src={m.senderAvatar || activePeer?.avatarUrl}
                                name={m.senderName}
                                size="xs"
                              />
                            )}
                          </div>
                        )}

                        <div className="relative flex flex-col">
                          <div
                            onDoubleClick={() => {
                              if (m.deletedForAll) return;
                              void toggleMessageReaction(
                                activeConv.id,
                                m.id,
                                m.reactions,
                                currentUser.uid,
                                '❤️'
                              ).catch(() => setErrorMsg('Reaksiya yenilənmədi.'));
                            }}
                            className={`text-sm ${
                              isStickerOnly || isEmojiOnly
                                ? 'py-1 px-1'
                                : `px-3.5 py-2.5 ${bubbleRadius} ${
                                    m.deletedForAll
                                      ? 'bg-zinc-200/70 dark:bg-zinc-800/70 text-zinc-500 italic'
                                      : isMine
                                        ? activeTheme.myBubbleClass
                                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50'
                                  }`
                            }`}
                          >
                            {m.forwardedFrom && !m.deletedForAll && (
                              <p className="text-[10px] opacity-75 mb-1 flex items-center gap-1">
                                <Forward className="w-3 h-3" />
                                Yönləndirilib: {m.forwardedFrom}
                              </p>
                            )}

                            {m.replyToSnippet && !m.deletedForAll && (
                              <div className="mb-1.5 px-2.5 py-1 rounded-xl bg-black/10 dark:bg-white/10 text-xs opacity-90 truncate">
                                {m.replyToSnippet}
                              </div>
                            )}

                            {isSpam && (
                              <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 mb-1">
                                ⚠️ Şübhəli link / Spam xəbərdarlığı
                              </p>
                            )}

                            {m.deletedForAll ? (
                              <p className="text-xs">Bu mesaj hamı üçün silindi</p>
                            ) : m.msgType === 'sticker' ? (
                              <div className="flex flex-col items-center gap-1 py-1 select-none">
                                <span
                                  className={`text-5xl leading-none ${
                                    richStickerMeta?.animated ? 'animate-bounce' : ''
                                  }`}
                                >
                                  {m.text || '❤️'}
                                </span>
                                {richStickerMeta?.badgeText && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full bg-gradient-to-r ${richStickerMeta.gradientClass} text-white text-[10px] font-black tracking-wide shadow-sm`}
                                  >
                                    {richStickerMeta.badgeText}
                                  </span>
                                )}
                              </div>
                            ) : isEmojiOnly ? (
                              <div className="text-4xl leading-tight select-none">
                                {bodyText}
                              </div>
                            ) : m.msgType === 'audio' ? (
                              <div className="space-y-2">
                                <InstagramVoicePlayer
                                  messageId={m.id}
                                  mediaUrl={m.mediaUrl}
                                  isMine={isMine}
                                />
                                {m.transcript ? (
                                  <p className="text-xs opacity-90 bg-black/10 dark:bg-white/10 rounded-lg px-2.5 py-1.5 leading-relaxed max-w-[260px]">
                                    {m.transcript}
                                  </p>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={transcribingId === m.id}
                                    onClick={async () => {
                                      setTranscribingId(m.id);
                                      try {
                                        await transcribeVoiceMessage(
                                          activeConv.id,
                                          m.id,
                                          m.mediaUrl
                                        );
                                      } catch (err) {
                                        setErrorMsg(
                                          err instanceof Error
                                            ? err.message
                                            : 'Səs yazıya çevrilmədi.'
                                        );
                                      } finally {
                                        setTranscribingId(null);
                                      }
                                    }}
                                    className="text-[11px] font-semibold underline opacity-90 hover:opacity-100 cursor-pointer flex items-center gap-1"
                                  >
                                    {transcribingId === m.id && (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    )}
                                    Səsdən mətnə çevir
                                  </button>
                                )}
                              </div>
                            ) : (m.msgType === 'image' || m.msgType === 'video') &&
                              m.viewOnce ? (
                              <button
                                type="button"
                                disabled={hasViewedOnce && !isMine}
                                onClick={async () => {
                                  if (!isMine && !hasViewedOnce) {
                                    try {
                                      await markViewOnceViewed(
                                        activeConv.id,
                                        m.id,
                                        m.viewedBy,
                                        currentUser.uid
                                      );
                                    } catch {
                                      setErrorMsg('Media statusu yenilənmədi.');
                                      return;
                                    }
                                  }
                                  setViewOnceModalMsg(m);
                                }}
                                className="flex items-center gap-2 text-xs font-semibold py-1 cursor-pointer disabled:opacity-60"
                              >
                                <Flame className="w-4 h-4" />
                                {hasViewedOnce && !isMine
                                  ? 'Baxıldı (Artıq gizlidir)'
                                  : m.msgType === 'video'
                                    ? 'Bir dəfə baxılan video — Aç'
                                    : 'Bir dəfə baxılan şəkil — Aç'}
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            ) : m.msgType === 'image' || m.msgType === 'video' ? (
                              <div className="w-56 sm:w-64 rounded-2xl overflow-hidden bg-zinc-950">
                                <MediaRenderer
                                  mediaType={m.msgType}
                                  mediaUrl={m.mediaUrl}
                                  alt="DM media"
                                />
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <p className="whitespace-pre-wrap break-words leading-relaxed">
                                  {bodyText}
                                </p>
                                {translations[m.id] && (
                                  <p className="text-xs opacity-90 pt-1 border-t border-current/20">
                                    🌐 {translations[m.id]}
                                  </p>
                                )}
                              </div>
                            )}

                            {(isScheduledFuture || m.expiresAtMs > 0 || m.edited) && (
                              <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] opacity-75 tabular-nums">
                                {isScheduledFuture && (
                                  <span>
                                    ⏰{' '}
                                    {new Date(m.scheduledForMs).toLocaleTimeString('az-AZ', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                )}
                                {m.expiresAtMs > 0 && <span>⏳</span>}
                                {m.edited && <span>redaktə</span>}
                              </div>
                            )}
                          </div>

                          {/* Overlapping Instagram Corner Reaction Badges */}
                          {hasReactions && (
                            <div
                              className={`flex flex-wrap gap-1 -mt-2 z-10 ${
                                isMine ? 'justify-end pr-2' : 'justify-start pl-2'
                              }`}
                            >
                              {Object.entries(reactionCounts).map(([emoji, count]) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() =>
                                    void toggleMessageReaction(
                                      activeConv.id,
                                      m.id,
                                      m.reactions,
                                      currentUser.uid,
                                      emoji
                                    ).catch(() => setErrorMsg('Reaksiya yenilənmədi.'))
                                  }
                                  className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 ring-2 ring-white dark:ring-[#0B1014] text-xs shadow-sm cursor-pointer"
                                >
                                  {emoji} {count > 1 ? count : ''}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Instagram Side Hover / Tap Quick Actions */}
                        {!m.deletedForAll && (
                          <div className="flex items-center gap-0.5 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0 self-center">
                            <button
                              type="button"
                              onClick={() => {
                                setReactionBarMsgId((prev) =>
                                  prev === m.id ? null : m.id
                                );
                                setActiveActionMsgId(null);
                                setShowMoreReactions(false);
                              }}
                              aria-label="Reaksiya bildir"
                              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <Smile className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setReplyTo(m)}
                              aria-label="Cavabla"
                              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveActionMsgId((prev) =>
                                  prev === m.id ? null : m.id
                                );
                                setReactionBarMsgId(null);
                                setShowMoreReactions(false);
                              }}
                              aria-label="Mesaj əməliyyatları"
                              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <MoreHorizontal className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Instagram Floating Quick-Reaction Pill */}
                      {reactionBarMsgId === m.id && !m.deletedForAll && (
                        <div className="mt-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 py-1 shadow-2xl flex flex-wrap items-center gap-0.5 z-20 max-w-xs">
                          {(showMoreReactions
                            ? EXTENDED_REACTION_EMOJIS
                            : INSTAGRAM_QUICK_REACTIONS
                          ).map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                void toggleMessageReaction(
                                  activeConv.id,
                                  m.id,
                                  m.reactions,
                                  currentUser.uid,
                                  emoji
                                ).catch(() => setErrorMsg('Reaksiya yenilənmədi.'));
                                setReactionBarMsgId(null);
                                setShowMoreReactions(false);
                              }}
                              className="w-8 h-8 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:scale-125 transition-transform text-lg flex items-center justify-center cursor-pointer"
                            >
                              {emoji}
                            </button>
                          ))}
                          {!showMoreReactions && (
                            <button
                              type="button"
                              onClick={() => setShowMoreReactions(true)}
                              aria-label="Daha çox reaksiya"
                              className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer"
                            >
                              +
                            </button>
                          )}
                        </div>
                      )}

                      {/* Expanded Message Action Menu */}
                      {activeActionMsgId === m.id && !m.deletedForAll && (
                        <div className="mt-1.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 shadow-xl z-20 max-w-xs">
                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTo(m);
                                setActiveActionMsgId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                            >
                              <Reply className="w-3 h-3" /> Cavabla
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setForwardingMsg(m);
                                setActiveActionMsgId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                            >
                              <Forward className="w-3 h-3" /> Yönləndir
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void updateConversationThemeOrTimer(activeConv.id, {
                                  pinnedMessageId: m.id,
                                  pinnedPreview: bodyText.slice(0, 120) || 'Media',
                                }).catch(() => setErrorMsg('Mesaj bərkidilmədi.'));
                                setActiveActionMsgId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                            >
                              <Pin className="w-3 h-3" /> Bərkit
                            </button>
                            {m.msgType === 'text' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(bodyText);
                                    setActiveActionMsgId(null);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" /> Kopyala
                                </button>
                                <button
                                  type="button"
                                  disabled={translatingId === m.id}
                                  onClick={async () => {
                                    setTranslatingId(m.id);
                                    setActiveActionMsgId(null);
                                    try {
                                      const t = await translateMessageText(
                                        bodyText,
                                        translateTargetLang
                                      );
                                      setTranslations((prev) => ({
                                        ...prev,
                                        [m.id]: t,
                                      }));
                                    } catch (err) {
                                      setErrorMsg(
                                        err instanceof Error
                                          ? err.message
                                          : 'Tərcümə mümkün olmadı.'
                                      );
                                    } finally {
                                      setTranslatingId(null);
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                                >
                                  <Languages className="w-3 h-3" /> Tərcümə et
                                </button>
                              </>
                            )}
                            {isMine && m.msgType === 'text' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsg(m);
                                  setTextInput(bodyText);
                                  setActiveActionMsgId(null);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" /> Redaktə
                              </button>
                            )}
                            {isMine && (
                              <button
                                type="button"
                                onClick={() => {
                                  void deleteDirectMessageForAll(
                                    activeConv.id,
                                    m.id
                                  ).catch(() => setErrorMsg('Mesaj silinmədi.'));
                                  setActiveActionMsgId(null);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-rose-600 flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" /> Sil
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Instagram "Görüldü" / "Göndərildi" indicator under last outgoing message */}
                      {isMine && m.id === lastMyMessageId && (
                        <div className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1 pr-1 tabular-nums">
                          {isReadByPeer
                            ? 'Görüldü'
                            : `Göndərildi · ${new Date(m.createdAtMs).toLocaleTimeString('az-AZ', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {/* Instagram Pill Composer Area */}
              <div className="px-3 py-3 bg-white/95 dark:bg-[#0B1014]/95 backdrop-blur-md space-y-2 shrink-0">
                {errorMsg && (
                  <p className="text-xs text-rose-600 font-medium px-2">{errorMsg}</p>
                )}

                {(replyTo || editingMsg) && (
                  <div className="flex items-center justify-between gap-2 px-4 py-2 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {editingMsg ? 'Mesaj redaktə edilir' : `${replyTo?.senderName} cavablanır`}
                      </div>
                      <div className="truncate text-zinc-500 dark:text-zinc-400">
                        {editingMsg
                          ? resolveDisplayText(editingMsg)
                          : resolveDisplayText(replyTo!)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(null);
                        setEditingMsg(null);
                        setTextInput('');
                      }}
                      aria-label="Ləğv et"
                      className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {showStickers && (
                  <InstagramEmojiDrawer
                    onSelectEmoji={handleInsertEmoji}
                    onSendSticker={(id, emoji) => void handleSendSticker(id, emoji)}
                    onClose={() => setShowStickers(false)}
                  />
                )}

                {showSchedulePicker && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-xs">
                    <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                      Planlaşdırılan vaxt:
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="datetime-local"
                        value={scheduleInput}
                        onChange={(e) => setScheduleInput(e.target.value)}
                        className="px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                      />
                      <select
                        value={translateTargetLang}
                        onChange={(e) => setTranslateTargetLang(e.target.value)}
                        aria-label="Tərcümə dili"
                        className="px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                      >
                        <option value="Azərbaycan dili">AZ</option>
                        <option value="English">EN</option>
                        <option value="Türkçe">TR</option>
                        <option value="Русский">RU</option>
                      </select>
                    </div>
                  </div>
                )}

                {activeDmPerm && activeDmPerm.allowed && activeDmPerm.shouldTrackLimit && activeDmPerm.requestLimit !== null && (
                  <div className="mb-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-medium text-amber-700 dark:text-amber-300 flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Mesaj sorğusu limiti: {activeDmPerm.requestUsed}/{activeDmPerm.requestLimit} göndərilib (qalan: {activeDmPerm.remaining}). Qarşı tərəf sorğunu qəbul etdikdə limit götürülür.
                    </span>
                  </div>
                )}

                {activeDmPerm && !activeDmPerm.allowed ? (
                  <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 px-4 py-3 text-center flex flex-col items-center gap-1.5">
                    <Lock className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      {activeDmPerm.reasonAz}
                    </p>
                  </div>
                ) : recording ? (
                  <InstagramVoiceRecorderBar
                    recordSec={recordSec}
                    paused={recordPaused}
                    previewPlaying={previewPlaying}
                    levels={recordLevels}
                    uploading={uploadingMedia}
                    locked={voiceLocked}
                    slideCancelHint={slideCancelActive}
                    onCancel={cancelVoiceRecording}
                    onTogglePause={togglePauseVoiceRecording}
                    onTogglePreview={togglePreviewVoiceRecording}
                    onSend={sendVoiceRecording}
                  />
                ) : (
                  <form
                    onSubmit={handleSendText}
                    className="rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-2 py-1.5 flex items-center gap-1"
                  >
                    <input
                      ref={mediaInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                      onChange={(e) => {
                        void handleUploadMedia(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => mediaInputRef.current?.click()}
                      disabled={uploadingMedia}
                      aria-label="Kamera və ya qalereya"
                      className="w-9 h-9 rounded-full bg-[#0095F6] hover:bg-[#1877F2] text-white flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {uploadingMedia ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Camera className="w-4 h-4" />
                      )}
                    </button>

                    <input
                      ref={textInputRef}
                      type="text"
                      value={textInput}
                      onChange={(e) => handleEmitTyping(e.target.value)}
                      maxLength={DM_LIMITS.TEXT_MAX}
                      placeholder={
                        activeConv.isSecret
                          ? 'Şifrəli mesaj yaz...'
                          : 'Mesaj yaz...'
                      }
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-sm bg-transparent text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-500 focus:outline-none"
                    />

                    {textInput.trim().length > 0 ? (
                      <div className="flex items-center gap-1 pr-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowStickers((v) => !v)}
                          aria-label="Emojilər"
                          className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                            showStickers
                              ? 'text-[#0095F6] bg-[#0095F6]/10'
                              : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <Smile className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSchedulePicker((v) => !v)}
                          aria-label="Mesajı planlaşdır"
                          className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                            scheduleInput
                              ? 'text-[#0095F6]'
                              : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                          }`}
                        >
                          <Clock className="w-4 h-4" />
                        </button>
                        <button
                          type="submit"
                          disabled={sending}
                          className="px-3 py-1.5 rounded-full text-sm font-semibold text-[#0095F6] hover:text-[#1877F2] disabled:opacity-40 cursor-pointer"
                        >
                          Göndər
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-0.5 pr-1 shrink-0">
                        <button
                          type="button"
                          onPointerDown={handleMicPointerDown}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void startVoiceRecording({ holdMode: false });
                            }
                          }}
                          title="Basıb saxlayaraq danışın və ya kilidləmək üçün toxunun"
                          aria-label="Səsli mesaj yaz"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer touch-none select-none"
                        >
                          <Mic className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => mediaInputRef.current?.click()}
                          disabled={uploadingMedia}
                          aria-label="Şəkil və ya video əlavə et"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <ImagePlus className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setViewOnceToggle((v) => !v)}
                          title="Bir dəfə baxılan media"
                          aria-label="Bir dəfə baxılan media"
                          className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                            viewOnceToggle
                              ? 'bg-amber-500 text-white'
                              : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <Flame className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowStickers((v) => !v)}
                          aria-label="Emojilər və Stikerlər"
                          className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                            showStickers
                              ? 'text-[#0095F6] bg-[#0095F6]/10'
                              : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <Smile className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSendSticker('ig_love', '❤️')}
                          aria-label="Ürək göndər"
                          title="❤️ göndər"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Heart className="w-4 h-4 fill-current" />
                        </button>
                      </div>
                    )}
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Personal Note Editor Modal */}
      {noteEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setNoteEditorOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                Yeni qeyd
              </h3>
              <button
                type="button"
                onClick={() => setNoteEditorOpen(false)}
                aria-label="Bağla"
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-center">
              <UserAvatar
                src={currentUser.avatarUrl}
                name={currentUser.displayName}
                size="lg"
              />
            </div>
            <input
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              maxLength={60}
              placeholder="Ağlından keçəni paylaş..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 text-center focus:outline-none focus:border-[#0095F6]"
            />
            <div className="flex items-center gap-2">
              {myNote && (
                <button
                  type="button"
                  onClick={() => {
                    setMyNote('');
                    setNoteDraft('');
                    try {
                      localStorage.removeItem(`vipaura_dm_note_${currentUser.uid}`);
                    } catch {
                      // ignore
                    }
                    setNoteEditorOpen(false);
                  }}
                  className="flex-1 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-rose-600 cursor-pointer"
                >
                  Sil
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveNote}
                className="flex-1 py-2 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] text-white text-xs font-semibold cursor-pointer"
              >
                Paylaş
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {newChatOpen && (
        <NewChatModal
          currentUser={currentUser}
          creators={creators}
          onClose={() => setNewChatOpen(false)}
          onStartDirect={async (peer, isSecret) => {
            const conv = await createOrGetDirectConversation(
              currentUser,
              peer,
              isSecret,
              true
            );
            setActiveConvId(conv.id);
            setLeftTab('chats');
          }}
          onStartGroup={async (peerUids, title) => {
            const conv = await createGroupConversation(
              currentUser,
              peerUids,
              title
            );
            setActiveConvId(conv.id);
            setLeftTab('chats');
          }}
        />
      )}

      {settingsOpen && activeConv && (
        <ChatSettingsModal
          conv={activeConv}
          currentUid={currentUser.uid}
          peer={activePeer}
          creators={creators}
          isBlocked={activePeer ? blockedIds.has(activePeer.uid) : false}
          isStarred={activeConv.starredBy.includes(currentUser.uid)}
          isArchived={activeConv.archivedBy.includes(currentUser.uid)}
          readReceiptsEnabled={readReceiptsEnabled}
          secretFingerprint={secretInfo?.fingerprint || ''}
          onToggleReadReceipts={() => {
            const next = !readReceiptsEnabled;
            setReadReceiptsEnabled(next);
            try {
              localStorage.setItem('forsaj_read_receipts', String(next));
            } catch {
              // ignore
            }
          }}
          onToggleStar={() => {
            const starred = activeConv.starredBy.includes(currentUser.uid);
            const next = starred
              ? activeConv.starredBy.filter((id) => id !== currentUser.uid)
              : [...activeConv.starredBy, currentUser.uid];
            void updateConversationPrefs(activeConv.id, { starredBy: next }).catch(
              () => setErrorMsg('Söhbət yenilənmədi.')
            );
          }}
          onToggleArchive={() => {
            const archived = activeConv.archivedBy.includes(currentUser.uid);
            const next = archived
              ? activeConv.archivedBy.filter((id) => id !== currentUser.uid)
              : [...activeConv.archivedBy, currentUser.uid];
            void updateConversationPrefs(activeConv.id, { archivedBy: next })
              .then(() => {
                if (!archived) setActiveConvId(null);
              })
              .catch(() => setErrorMsg('Arxivləmə zamanı xəta baş verdi.'));
          }}
          onChangeTheme={(themeId: ChatThemeId) =>
            void updateConversationThemeOrTimer(activeConv.id, { themeId }).catch(
              () => setErrorMsg('Mövzu dəyişdirilmədi.')
            )
          }
          onChangeDisappear={(disappearSeconds) =>
            void updateConversationThemeOrTimer(activeConv.id, {
              disappearSeconds,
            }).catch(() => setErrorMsg('Müddət yenilənmədi.'))
          }
          onToggleBlock={() => {
            if (!activePeer) return;
            void toggleBlockUser(
              currentUser.uid,
              activePeer.uid,
              blockedIds.has(activePeer.uid)
            ).catch(() => setErrorMsg('Blok əməliyyatı uğursuz oldu.'));
          }}
          onReport={async (reason: SafetyReportReason, details: string) => {
            if (!activePeer) return;
            await submitSafetyReport({
              reporterId: currentUser.uid,
              targetId: activePeer.uid,
              convId: activeConv.id,
              reason,
              details,
            });
          }}
          onUpdateGroup={(updates) => updateGroupSettings(activeConv.id, updates)}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {forwardingMsg && (
        <ForwardModal
          conversations={conversations}
          creators={creators}
          currentUid={currentUser.uid}
          onSelect={async (targetConv) => {
            await sendDirectMessage(targetConv, currentUser, {
              msgType: forwardingMsg.msgType,
              text: forwardingMsg.encrypted
                ? resolveDisplayText(forwardingMsg)
                : forwardingMsg.text,
              mediaUrl: forwardingMsg.mediaUrl,
              stickerId: forwardingMsg.stickerId,
              forwardedFrom: forwardingMsg.senderName,
            });
          }}
          onClose={() => setForwardingMsg(null)}
        />
      )}

      {viewOnceModalMsg && (
        <ViewOnceModal
          message={viewOnceModalMsg}
          onClose={() => setViewOnceModalMsg(null)}
        />
      )}
    </div>
  );
}
