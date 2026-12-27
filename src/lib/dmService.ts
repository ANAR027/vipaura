import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  evaluateDirectMessagePermission,
  getDmAllowedUsers,
} from './dmPrivacy';
import {
  db,
  handleFirestoreError,
  isTransientOfflineError,
  OperationType,
} from './firebase';
import { clampString, DM_LIMITS } from './validation';
import type {
  CallRecord,
  CallStatus,
  CallType,
  ChatThemeId,
  Conversation,
  DirectMessage,
  DirectMessageType,
  SafetyReportReason,
  UserProfile,
} from '../types';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapConversation(id: string, d: Record<string, unknown>): Conversation {
  return {
    id,
    type: d.type === 'group' ? 'group' : 'direct',
    title: String(d.title || ''),
    avatarUrl: String(d.avatarUrl || ''),
    createdBy: String(d.createdBy || ''),
    participantIds: Array.isArray(d.participantIds) ? (d.participantIds as string[]) : [],
    adminIds: Array.isArray(d.adminIds) ? (d.adminIds as string[]) : [],
    isSecret: Boolean(d.isSecret),
    themeId: (d.themeId as ChatThemeId) || 'classic',
    disappearSeconds: Number(d.disappearSeconds || 0),
    pinnedMessageId: String(d.pinnedMessageId || ''),
    pinnedPreview: String(d.pinnedPreview || ''),
    lastMessageText: String(d.lastMessageText || ''),
    lastMessageSenderId: String(d.lastMessageSenderId || ''),
    lastMessageType: (d.lastMessageType as Conversation['lastMessageType']) || 'text',
    archivedBy: Array.isArray(d.archivedBy) ? (d.archivedBy as string[]) : [],
    starredBy: Array.isArray(d.starredBy) ? (d.starredBy as string[]) : [],
    acceptedBy: Array.isArray(d.acceptedBy) ? (d.acceptedBy as string[]) : [],
    unreadFor: Array.isArray(d.unreadFor) ? (d.unreadFor as string[]) : [],
    requestMessageCount:
      typeof d.requestMessageCount === 'number' ? d.requestMessageCount : 0,
    lastMessageAtMs: toMillis(d.lastMessageAt),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapDirectMessage(id: string, d: Record<string, unknown>): DirectMessage {
  return {
    id,
    convId: String(d.convId || ''),
    senderId: String(d.senderId || ''),
    senderName: String(d.senderName || 'İstifadəçi'),
    senderAvatar: String(d.senderAvatar || ''),
    msgType: (d.msgType as DirectMessageType) || 'text',
    text: String(d.text || ''),
    encrypted: Boolean(d.encrypted),
    mediaUrl: String(d.mediaUrl || ''),
    stickerId: String(d.stickerId || ''),
    transcript: String(d.transcript || ''),
    replyToId: String(d.replyToId || ''),
    replyToSnippet: String(d.replyToSnippet || ''),
    forwardedFrom: String(d.forwardedFrom || ''),
    viewOnce: Boolean(d.viewOnce),
    viewedBy: Array.isArray(d.viewedBy) ? (d.viewedBy as string[]) : [],
    readBy: Array.isArray(d.readBy) ? (d.readBy as string[]) : [],
    reactions: Array.isArray(d.reactions) ? (d.reactions as string[]) : [],
    scheduledForMs: Number(d.scheduledForMs || 0),
    expiresAtMs: Number(d.expiresAtMs || 0),
    edited: Boolean(d.edited),
    deletedForAll: Boolean(d.deletedForAll),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapCallRecord(id: string, d: Record<string, unknown>): CallRecord {
  return {
    id,
    convId: String(d.convId || ''),
    callerId: String(d.callerId || ''),
    callerName: String(d.callerName || 'İstifadəçi'),
    callerAvatar: String(d.callerAvatar || ''),
    participantIds: Array.isArray(d.participantIds) ? (d.participantIds as string[]) : [],
    callType: (d.callType as CallType) || 'audio',
    status: (d.status as CallStatus) || 'ended',
    durationSec: Number(d.durationSec || 0),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

export async function uploadAudioBlob(blob: Blob): Promise<string> {
  const mimeLower = (blob.type || '').toLowerCase();
  const ext = mimeLower.includes('mp4') || mimeLower.includes('m4a')
    ? '.m4a'
    : mimeLower.includes('aac')
      ? '.aac'
      : mimeLower.includes('ogg')
        ? '.ogg'
        : '.weba';
  const file = new File([blob], `voice-${Date.now()}${ext}`, {
    type: blob.type || 'audio/webm',
  });

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        credentials: 'same-origin',
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (res.ok && data.url) {
        return data.url;
      }
      const retryable = [408, 429, 502, 503, 504].includes(res.status);
      lastErr = new Error(data.error || 'Səsli mesaj yüklənmədi.');
      if (!retryable || attempt === 1) {
        throw lastErr;
      }
    } catch (err) {
      lastErr = err;
      if (attempt === 1) {
        throw err instanceof Error ? err : new Error('Səsli mesaj yüklənmədi.');
      }
    }
    await new Promise((resolve) => window.setTimeout(resolve, 600));
  }
  throw lastErr instanceof Error ? lastErr : new Error('Səsli mesaj yüklənmədi.');
}

export async function translateMessageText(
  text: string,
  targetLang = 'Azərbaycan dili'
): Promise<string> {
  const res = await fetch('/api/ai/translate', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, targetLang }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    translatedText?: string;
    error?: string;
  };
  if (!res.ok || !data.translatedText) {
    throw new Error(data.error || 'Tərcümə mümkün olmadı.');
  }
  return data.translatedText;
}

export async function transcribeVoiceMessage(
  convId: string,
  msgId: string,
  audioUrl: string
): Promise<string> {
  const res = await fetch('/api/ai/transcribe', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioUrl }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    transcript?: string;
    error?: string;
  };
  if (!res.ok || !data.transcript) {
    throw new Error(data.error || 'Səs yazıya çevrilmədi.');
  }
  const cleanTranscript = clampString(data.transcript, 2000);
  const msgPath = `conversations/${convId}/messages/${msgId}`;
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msgId), {
      transcript: cleanTranscript,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, msgPath);
  }
  return cleanTranscript;
}

export function subscribeConversations(
  uid: string,
  onUpdate: (items: Conversation[]) => void
): () => void {
  const path = 'conversations';
  const q = query(
    collection(db, path),
    where('participantIds', 'array-contains', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapConversation(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
      onUpdate(list);
    },
    (err) => {
      if (isTransientOfflineError(err)) {
        console.warn(`Firestore listener offline (${path}):`, err);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeMessages(
  convId: string,
  onUpdate: (items: DirectMessage[]) => void
): () => void {
  const path = `conversations/${convId}/messages`;
  const q = query(
    collection(db, 'conversations', convId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        mapDirectMessage(d.id, d.data() as Record<string, unknown>)
      );
      onUpdate(list);
    },
    (err) => {
      if (isTransientOfflineError(err)) {
        console.warn(`Firestore listener offline (${path}):`, err);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeCallHistory(
  uid: string,
  onUpdate: (items: CallRecord[]) => void
): () => void {
  const path = 'calls';
  const q = query(
    collection(db, path),
    where('participantIds', 'array-contains', uid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapCallRecord(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (err) => {
      if (isTransientOfflineError(err)) {
        console.warn(`Firestore listener offline (${path}):`, err);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeBlockedUsers(
  uid: string,
  onUpdate: (blockedIds: Set<string>) => void
): () => void {
  const path = `users/${uid}/blocked`;
  const q = query(
    collection(db, 'users', uid, 'blocked'),
    where('userId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const set = new Set<string>();
      snap.docs.forEach((d) => set.add(d.id));
      onUpdate(set);
    },
    (err) => {
      if (isTransientOfflineError(err)) {
        console.warn(`Firestore listener offline (${path}):`, err);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

async function fetchFollowPairStatus(
  senderUid: string,
  peerUid: string
): Promise<{ senderFollowsPeer: boolean; peerFollowsSender: boolean }> {
  const [senderFollowsSnap, peerFollowsSnap] = await Promise.all([
    getDoc(doc(db, 'users', peerUid, 'followers', senderUid)).catch(() => null),
    getDoc(doc(db, 'users', senderUid, 'followers', peerUid)).catch(() => null),
  ]);
  return {
    senderFollowsPeer: Boolean(senderFollowsSnap?.exists()),
    peerFollowsSender: Boolean(peerFollowsSnap?.exists()),
  };
}

export async function createOrGetDirectConversation(
  currentUser: UserProfile,
  peerUser: UserProfile,
  isSecret = false,
  _legacyIsPeerFollower = true
): Promise<Conversation> {
  if (currentUser.uid === peerUser.uid) {
    throw new Error('Özünüzə mesaj göndərə bilməzsiniz.');
  }
  const sorted = [currentUser.uid, peerUser.uid].sort();
  const convId = `${isSecret ? 'sec' : 'dm'}_${sorted[0].slice(0, 20)}_${sorted[1].slice(0, 20)}`;
  const path = `conversations/${convId}`;

  try {
    const directRef = doc(db, 'conversations', convId);
    const directSnap = await getDoc(directRef);
    if (directSnap.exists()) {
      return mapConversation(directSnap.id, directSnap.data() as Record<string, unknown>);
    }

    const existingQ = query(
      collection(db, 'conversations'),
      where('participantIds', 'array-contains', currentUser.uid),
      limit(50)
    );
    const existingSnap = await getDocs(existingQ);
    const matched = existingSnap.docs.find((d) => {
      const data = d.data();
      return (
        d.id === convId ||
        (data.type === 'direct' &&
          Boolean(data.isSecret) === isSecret &&
          Array.isArray(data.participantIds) &&
          data.participantIds.length === 2 &&
          data.participantIds.includes(peerUser.uid))
      );
    });
    if (matched) {
      return mapConversation(matched.id, matched.data() as Record<string, unknown>);
    }

    // Verify TikTok-style DM privacy & real follow edges before creating
    const { senderFollowsPeer, peerFollowsSender } = await fetchFollowPairStatus(
      currentUser.uid,
      peerUser.uid
    );
    const perm = evaluateDirectMessagePermission({
      senderUid: currentUser.uid,
      peer: peerUser,
      senderFollowsPeer,
      peerFollowsSender,
      conversation: null,
    });
    if (!perm.allowed) {
      throw new Error(perm.reasonAz);
    }

    const isAllowed = getDmAllowedUsers(peerUser).includes(currentUser.uid);
    const autoAccepted = peerFollowsSender || isAllowed;
    const acceptedBy = autoAccepted
      ? [currentUser.uid, peerUser.uid]
      : [currentUser.uid];
    const payload = {
      id: convId,
      type: 'direct' as const,
      title: '',
      avatarUrl: '',
      createdBy: currentUser.uid,
      participantIds: [currentUser.uid, peerUser.uid],
      adminIds: [currentUser.uid, peerUser.uid],
      isSecret,
      themeId: isSecret ? ('neon' as const) : ('classic' as const),
      disappearSeconds: isSecret ? 86400 : 0,
      pinnedMessageId: '',
      pinnedPreview: '',
      lastMessageText: isSecret ? '🔒 Gizli söhbət yaradıldı' : 'Yeni söhbət',
      lastMessageSenderId: currentUser.uid,
      lastMessageType: 'text' as const,
      archivedBy: [],
      starredBy: [],
      acceptedBy,
      unreadFor: [],
      requestMessageCount: 0,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(directRef, payload);
    return {
      ...payload,
      lastMessageAtMs: Date.now(),
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('mesaj qəbul') ||
        err.message.includes('mesaj sorğu') ||
        err.message.includes('Özünüzə mesaj'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createGroupConversation(
  currentUser: UserProfile,
  peerUids: string[],
  title: string
): Promise<Conversation> {
  const uniquePeers = Array.from(
    new Set([currentUser.uid, ...peerUids.filter((id) => Boolean(id) && id !== currentUser.uid)])
  ).slice(0, DM_LIMITS.MAX_PARTICIPANTS);
  if (uniquePeers.length < 2) {
    throw new Error('Qrup söhbəti üçün ən azı 2 iştirakçı lazımdır.');
  }
  const convRef = doc(collection(db, 'conversations'));
  const cleanTitle = clampString(title || 'Yeni Qrup', DM_LIMITS.GROUP_TITLE_MAX) || 'Yeni Qrup';
  const path = `conversations/${convRef.id}`;

  const payload = {
    id: convRef.id,
    type: 'group' as const,
    title: cleanTitle,
    avatarUrl: '',
    createdBy: currentUser.uid,
    participantIds: uniquePeers,
    adminIds: [currentUser.uid],
    isSecret: false,
    themeId: 'classic' as const,
    disappearSeconds: 0,
    pinnedMessageId: '',
    pinnedPreview: '',
    lastMessageText: `${currentUser.username} qrupu yaratdı`,
    lastMessageSenderId: currentUser.uid,
    lastMessageType: 'text' as const,
    archivedBy: [],
    starredBy: [],
    acceptedBy: uniquePeers,
    unreadFor: uniquePeers.filter((id) => id !== currentUser.uid),
    lastMessageAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(convRef, payload);
    return {
      ...payload,
      lastMessageAtMs: Date.now(),
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function sendDirectMessage(
  conv: Conversation,
  sender: UserProfile,
  payload: {
    msgType: DirectMessageType;
    text: string;
    encrypted?: boolean;
    mediaUrl?: string;
    stickerId?: string;
    replyToId?: string;
    replyToSnippet?: string;
    forwardedFrom?: string;
    viewOnce?: boolean;
    scheduledForMs?: number;
  },
  privacyContext?: {
    peer?: UserProfile | null;
    senderFollowsPeer?: boolean;
    peerFollowsSender?: boolean;
  }
): Promise<string> {
  const msgRef = doc(collection(db, 'conversations', conv.id, 'messages'));
  const path = `conversations/${conv.id}/messages/${msgRef.id}`;
  const now = Date.now();
  const scheduledForMs = payload.scheduledForMs && payload.scheduledForMs > now ? payload.scheduledForMs : 0;
  const expiresAtMs =
    conv.disappearSeconds > 0 && !scheduledForMs
      ? now + conv.disappearSeconds * 1000
      : 0;

  let shouldIncrementRequestCount = false;
  if (conv.type === 'direct') {
    const peerUid = conv.participantIds.find((id) => id !== sender.uid);
    if (peerUid) {
      let peerProfile = privacyContext?.peer || null;
      if (!peerProfile || peerProfile.uid !== peerUid) {
        try {
          const pSnap = await getDoc(doc(db, 'users', peerUid));
          if (pSnap.exists()) {
            const d = pSnap.data();
            peerProfile = {
              uid: peerUid,
              username: String(d.username || ''),
              displayName: String(d.displayName || ''),
              avatarUrl: String(d.avatarUrl || ''),
              bio: String(d.bio || ''),
              website: String(d.website || ''),
              dmPrivacy: d.dmPrivacy,
              dmNonFollowerLimit: d.dmNonFollowerLimit,
              dmAllowedUsers: Array.isArray(d.dmAllowedUsers) ? d.dmAllowedUsers : [],
              visibility: 'public',
              postsCount: Number(d.postsCount || 0),
              followersCount: Number(d.followersCount || 0),
              followingCount: Number(d.followingCount || 0),
              createdAtMs: now,
              updatedAtMs: now,
            };
          }
        } catch {
          // fallback to rules enforcement
        }
      }
      if (peerProfile) {
        const followStatus =
          privacyContext?.senderFollowsPeer !== undefined &&
          privacyContext?.peerFollowsSender !== undefined
            ? {
                senderFollowsPeer: privacyContext.senderFollowsPeer,
                peerFollowsSender: privacyContext.peerFollowsSender,
              }
            : await fetchFollowPairStatus(sender.uid, peerUid);
        const perm = evaluateDirectMessagePermission({
          senderUid: sender.uid,
          peer: peerProfile,
          senderFollowsPeer: followStatus.senderFollowsPeer,
          peerFollowsSender: followStatus.peerFollowsSender,
          conversation: conv,
        });
        if (!perm.allowed) {
          throw new Error(perm.reasonAz);
        }
        shouldIncrementRequestCount = perm.shouldTrackLimit;
      }
    }
  }

  const cleanText = clampString(payload.text, 4000);
  const summary =
    payload.encrypted
      ? '🔒 Şifrəli mesaj'
      : payload.msgType === 'audio'
        ? '🎤 Səsli mesaj'
        : payload.msgType === 'image'
          ? payload.viewOnce
            ? '🔥 Bir dəfə baxılan şəkil'
            : '📷 Şəkil'
          : payload.msgType === 'video'
            ? payload.viewOnce
              ? '🔥 Bir dəfə baxılan video'
              : '🎬 Video'
            : payload.msgType === 'sticker'
              ? '✨ Stiker'
              : clampString(cleanText, 120);

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, {
      id: msgRef.id,
      convId: conv.id,
      senderId: sender.uid,
      senderName: clampString(sender.displayName || sender.username, 60),
      senderAvatar: clampString(sender.avatarUrl, 1000),
      msgType: payload.msgType,
      text: cleanText,
      encrypted: Boolean(payload.encrypted),
      mediaUrl: clampString(payload.mediaUrl || '', 1000),
      stickerId: clampString(payload.stickerId || '', 60),
      transcript: '',
      replyToId: clampString(payload.replyToId || '', 128),
      replyToSnippet: clampString(payload.replyToSnippet || '', 200),
      forwardedFrom: clampString(payload.forwardedFrom || '', 60),
      viewOnce: Boolean(payload.viewOnce),
      viewedBy: [],
      readBy: [sender.uid],
      reactions: [],
      scheduledForMs,
      expiresAtMs,
      edited: false,
      deletedForAll: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (!scheduledForMs) {
      const nextUnread = conv.participantIds
        .filter((id) => id !== sender.uid)
        .slice(0, DM_LIMITS.MAX_PARTICIPANTS);
      const convUpdate: Record<string, unknown> = {
        lastMessageText: clampString(summary, 500),
        lastMessageSenderId: sender.uid,
        lastMessageType: payload.msgType,
        lastMessageAt: serverTimestamp(),
        unreadFor: nextUnread,
        updatedAt: serverTimestamp(),
      };
      if (shouldIncrementRequestCount) {
        convUpdate.requestMessageCount = increment(1);
      }
      batch.update(doc(db, 'conversations', conv.id), convUpdate);
    } else if (shouldIncrementRequestCount) {
      batch.update(doc(db, 'conversations', conv.id), {
        requestMessageCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return msgRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function editDirectMessage(
  convId: string,
  msgId: string,
  newText: string
): Promise<void> {
  const path = `conversations/${convId}/messages/${msgId}`;
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msgId), {
      text: clampString(newText, 4000),
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDirectMessageForAll(
  convId: string,
  msgId: string
): Promise<void> {
  const path = `conversations/${convId}/messages/${msgId}`;
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msgId), {
      deletedForAll: true,
      text: '',
      mediaUrl: '',
      stickerId: '',
      transcript: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleMessageReaction(
  convId: string,
  msgId: string,
  currentReactions: string[],
  uid: string,
  emoji: string
): Promise<void> {
  const path = `conversations/${convId}/messages/${msgId}`;
  const entry = `${uid}:${emoji}`;
  const withoutUser = currentReactions.filter((r) => !r.startsWith(`${uid}:`));
  const next = currentReactions.includes(entry)
    ? withoutUser
    : [...withoutUser, entry].slice(0, 50);

  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msgId), {
      reactions: next,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markConversationRead(
  conv: Conversation,
  uid: string,
  unreadMessages: DirectMessage[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    let hasWrites = false;

    if (conv.unreadFor.includes(uid)) {
      batch.update(doc(db, 'conversations', conv.id), {
        unreadFor: conv.unreadFor.filter((id) => id !== uid),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    unreadMessages.slice(-15).forEach((m) => {
      if (!m.readBy.includes(uid) && m.readBy.length < 25) {
        batch.update(doc(db, 'conversations', conv.id, 'messages', m.id), {
          readBy: [...m.readBy, uid],
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    });

    if (hasWrites) {
      await batch.commit();
    }
  } catch (err) {
    if (isTransientOfflineError(err)) {
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conv.id}`);
  }
}

export async function markViewOnceViewed(
  convId: string,
  msgId: string,
  viewedBy: string[],
  uid: string
): Promise<void> {
  if (viewedBy.includes(uid) || viewedBy.length >= 25) return;
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msgId), {
      viewedBy: [...viewedBy, uid],
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${convId}/messages/${msgId}`
    );
  }
}

export async function updateConversationPrefs(
  convId: string,
  updates: Partial<{
    unreadFor: string[];
    acceptedBy: string[];
    archivedBy: string[];
    starredBy: string[];
  }>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', convId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
  }
}

export async function updateConversationThemeOrTimer(
  convId: string,
  updates: Partial<{
    themeId: ChatThemeId;
    disappearSeconds: number;
    pinnedMessageId: string;
    pinnedPreview: string;
  }>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', convId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
  }
}

export async function updateGroupSettings(
  convId: string,
  updates: {
    title: string;
    participantIds: string[];
    adminIds: string[];
  }
): Promise<void> {
  const cleanTitle = clampString(updates.title, DM_LIMITS.GROUP_TITLE_MAX);
  if (!cleanTitle) {
    throw new Error('Qrup adı boş ola bilməz.');
  }
  const cleanParticipants = Array.from(new Set(updates.participantIds.filter(Boolean))).slice(
    0,
    DM_LIMITS.MAX_PARTICIPANTS
  );
  if (cleanParticipants.length < 2) {
    throw new Error('Qrupda ən azı 2 iştirakçı olmalıdır.');
  }
  const cleanAdmins = Array.from(
    new Set(updates.adminIds.filter((id) => cleanParticipants.includes(id)))
  ).slice(0, DM_LIMITS.MAX_PARTICIPANTS);
  if (cleanAdmins.length < 1) {
    throw new Error('Qrupda ən azı 1 admin olmalıdır.');
  }
  try {
    await updateDoc(doc(db, 'conversations', convId), {
      title: cleanTitle,
      participantIds: cleanParticipants,
      adminIds: cleanAdmins,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
  }
}

export async function createCallRecord(payload: {
  id: string;
  convId: string;
  caller: UserProfile;
  participantIds: string[];
  callType: CallType;
}): Promise<void> {
  const path = `calls/${payload.id}`;
  try {
    await setDoc(doc(db, 'calls', payload.id), {
      id: payload.id,
      convId: payload.convId,
      callerId: payload.caller.uid,
      callerName: clampString(
        payload.caller.displayName || payload.caller.username,
        60
      ),
      callerAvatar: clampString(payload.caller.avatarUrl, 1000),
      participantIds: payload.participantIds.slice(0, 25),
      callType: payload.callType,
      status: 'ringing',
      durationSec: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCallRecordStatus(
  callId: string,
  status: CallStatus,
  durationSec = 0
): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status,
      durationSec: Math.max(0, Math.round(durationSec)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleBlockUser(
  uid: string,
  targetId: string,
  currentlyBlocked: boolean
): Promise<void> {
  const path = `users/${uid}/blocked/${targetId}`;
  const ref = doc(db, 'users', uid, 'blocked', targetId);
  try {
    if (currentlyBlocked) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        userId: uid,
        targetId,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function submitSafetyReport(payload: {
  reporterId: string;
  targetId: string;
  convId: string;
  reason: SafetyReportReason;
  details: string;
}): Promise<void> {
  const ref = doc(collection(db, 'reports'));
  const path = `reports/${ref.id}`;
  try {
    await setDoc(ref, {
      reporterId: payload.reporterId,
      targetId: payload.targetId,
      convId: clampString(payload.convId, 128),
      reason: payload.reason,
      details: clampString(payload.details, DM_LIMITS.REPORT_DETAILS_MAX),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
