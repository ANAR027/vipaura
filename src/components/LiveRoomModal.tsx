import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  BadgeCheck,
  Camera,
  Check,
  Download,
  Eye,
  Film,
  Heart,
  Loader2,
  Megaphone,
  MessageSquare,
  MessageSquareOff,
  Mic,
  MicOff,
  MousePointerClick,
  Pin,
  PinOff,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Smile,
  Sparkles,
  Swords,
  Trash2,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import type { LiveSignalEvent } from '../hooks/useRealtimeSocket';
import { auth } from '../lib/firebase';
import {
  deleteLiveComment,
  endLiveStream,
  endLiveStreamKeepalive,
  incrementLiveLikes,
  incrementLiveShares,
  incrementLiveTaps,
  sendLiveComment,
  subscribeLiveComments,
  subscribeLiveStreamDoc,
  updateLiveStreamControls,
} from '../lib/liveService';
import {
  LivePausedOverlay,
  TikTokBubbleArrowIcon,
  TikTokGiftBoxIcon,
  TikTokGuestsIcon,
  TikTokRoseIcon,
  TikTokShareIcon,
  TikTokWaveBadge,
} from './LiveTikTokChrome';
import {
  captureLiveVideoFrameBase64,
  formatRemainingBlockTimeAz,
  scanFramesForViolation,
} from '../lib/moderationService';
import { FILTER_PRESETS, getFilterClass } from '../lib/validation';
import {
  isPermissionDeniedError,
  markMediaPermissionsPromptedOnce,
} from '../lib/mediaPermissions';
import { acquireVideoModalLock } from '../lib/videoPlaybackState';
import type {
  FilterPreset,
  LiveBanner,
  LiveComment,
  LiveGiftPowerUp,
  LiveGuestRequest,
  LivePkBattle,
  LivePkSide,
  LiveStream,
  LiveViewerInfo,
  UserProfile,
  VaWallet,
} from '../types';
import { UserAvatar } from './MediaRenderer';
import { LiveFaceEffectsOverlay } from './LiveFaceEffectsOverlay';
import { LiveFaceEffectsPicker } from './LiveFaceEffectsPicker';
import {
  LiveAnimatedCommentText,
  LiveEmojiBar,
  LiveFloatingReactionsOverlay,
  type LiveEmojiComboBanner,
  type LiveFloatingEmoji,
  type LiveHeroBurst,
} from './LiveEmojiEffects';
import {
  LivePkBattleOverlay,
  LivePkScoreBar,
  StartPkBattleModal,
} from './LivePkBattleOverlay';
import {
  LiveBannerCard,
  LiveBannerEditorModal,
} from './LiveBannerOverlay';
import { LiveVoiceEffectsPicker } from './LiveVoiceEffectsPicker';
import {
  getLiveEmojiPreset,
  getLiveEmojiTapPoints,
  getLiveEmojiVaCost,
  type LiveEmojiPreset,
} from '../lib/liveReactions';
import {
  activatePkPowerUp,
  consumePkTapPointsForUser,
  createLivePkBattle,
  endLivePkBattle,
  recordPkBattleGiftPoints,
  recordPkBattleTapPoints,
  subscribeStreamPkBattle,
} from '../lib/liveBattleService';
import { sendLiveVaGift } from '../lib/vaWalletService';
import { VA_COIN_LOGO_URL } from '../lib/vaWallet';
import {
  LiveVoiceProcessor,
  getVoiceEffectById,
  type VoiceEffectId,
} from '../lib/voiceEffects';
import {
  buildEffectiveVideoFilter,
  getLiveFaceEffectById,
} from '../lib/liveFaceEffects';
import { downloadWatermarkedBlob } from '../lib/videoWatermark';

interface LiveRoomModalProps {
  stream: LiveStream;
  currentUser: UserProfile | null;
  initialStream?: MediaStream | null;
  initialRetouch?: boolean;
  initialFaceEffectId?: string;
  initialFaceEffectIntensity?: number;
  followingIds: Set<string>;
  creators: UserProfile[];
  wsOpenSeq?: number;
  sendSignal: (payload: Record<string, unknown>) => void;
  setLiveListener: (fn: ((ev: LiveSignalEvent) => void) | null) => void;
  onToggleFollow: (targetUid: string) => Promise<void>;
  onShareLiveToFriend?: (target: UserProfile, stream: LiveStream) => Promise<void>;
  onPublishReplay?: (file: File, target: 'story' | 'reels', stream: LiveStream) => Promise<void>;
  onModerationViolation?: (
    kind: 'live' | 'video',
    reasonAz: string,
    targetId?: string
  ) => Promise<{
    warningsInWeek: number;
    liveBlockedUntilMs: number;
    accountBlockedUntilMs: number;
  } | void>;
  onSelectAuthor: (authorId: string) => void;
  onRequireAuth: () => void;
  vaWallet?: VaWallet | null;
  liveGifts?: LiveEmojiPreset[];
  activeLiveStreams?: LiveStream[];
  onOpenVaWallet?: (
    notice?: string,
    minSuggestedCoins?: number,
    initialTab?: 'buy' | 'cashout' | 'history'
  ) => void;
  onLiveEnded?: (streamId: string) => void;
  onClose: () => void;
}

interface FloatingHeart {
  id: number;
  offset: number;
  gradient: string;
}

interface TapBurst {
  id: number;
  xPct: number;
  yPct: number;
  label?: string;
}

const RTC_CONFIG: RTCConfiguration = (() => {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.services.mozilla.com:3478' },
  ];
  const turnUrls = import.meta.env.VITE_TURN_URLS;
  if (typeof turnUrls === 'string' && turnUrls.trim()) {
    iceServers.push({
      urls: turnUrls.split(',').map((u) => u.trim()).filter(Boolean),
      username: import.meta.env.VITE_TURN_USERNAME || undefined,
      credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined,
    });
  }
  return {
    iceServers,
    bundlePolicy: 'max-bundle',
    iceCandidatePoolSize: 4,
  };
})();

const HEART_GRADIENTS = [
  'from-rose-500 to-pink-500',
  'from-pink-500 to-amber-400',
  'from-fuchsia-500 to-rose-600',
  'from-red-500 to-orange-500',
];

export function LiveRoomModal({
  stream,
  currentUser,
  initialStream = null,
  initialRetouch = false,
  initialFaceEffectId = 'none',
  initialFaceEffectIntensity = 85,
  followingIds,
  creators,
  wsOpenSeq = 0,
  sendSignal,
  setLiveListener,
  onToggleFollow,
  onShareLiveToFriend,
  onPublishReplay,
  onModerationViolation,
  onSelectAuthor,
  onRequireAuth,
  vaWallet = null,
  liveGifts,
  activeLiveStreams = [],
  onOpenVaWallet,
  onLiveEnded,
  onClose,
}: LiveRoomModalProps) {
  useEffect(() => {
    return acquireVideoModalLock();
  }, []);

  const [liveDoc, setLiveDoc] = useState<LiveStream>(stream);
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const [roomViewers, setRoomViewers] = useState<LiveViewerInfo[]>([]);
  const [guestRequests, setGuestRequests] = useState<LiveGuestRequest[]>([]);
  const [coHostUid, setCoHostUid] = useState<string | null>(
    stream.coHostId || null
  );
  const [requestedToJoin, setRequestedToJoin] = useState(false);

  // Local media & controls (host or co-host)
  const [localMediaReady, setLocalMediaReady] = useState(Boolean(initialStream));
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [filterName, setFilterName] = useState<FilterPreset>(
    stream.filterName || 'Normal'
  );
  const [retouch, setRetouch] = useState(initialRetouch);
  const [faceEffectId, setFaceEffectId] = useState(initialFaceEffectId || 'none');
  const [faceEffectIntensity, setFaceEffectIntensity] = useState(initialFaceEffectIntensity || 85);
  const [facePickerOpen, setFacePickerOpen] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');

  // Remote media streams
  const [hostRemoteStream, setHostRemoteStream] = useState<MediaStream | null>(null);
  const [hostStreamMuted, setHostStreamMuted] = useState(false);
  const [hostConnectDelayed, setHostConnectDelayed] = useState(false);
  const [coHostRemoteStream, setCoHostRemoteStream] = useState<MediaStream | null>(null);
  const [coHostLocalStream, setCoHostLocalStream] = useState<MediaStream | null>(null);
  const [coHostVideoReady, setCoHostVideoReady] = useState(false);
  const [opponentRemoteStream, setOpponentRemoteStream] = useState<MediaStream | null>(null);
  const [opponentVideoReady, setOpponentVideoReady] = useState(false);
  const [opponentRelayFrame, setOpponentRelayFrame] = useState<string | null>(null);
  const [opponentConnectDelayed, setOpponentConnectDelayed] = useState(false);
  const [pkRelayActive, setPkRelayActive] = useState(false);
  const [opponentMuted, setOpponentMuted] = useState(false);
  const [opponentMutedByHost, setOpponentMutedByHost] = useState(false);

  // Room state & summary
  const [elapsedSec, setElapsedSec] = useState(0);
  const [peakViewers, setPeakViewers] = useState(
    Math.max(stream.peakViewersCount || 0, stream.viewersCount || 0)
  );
  const [localHeartsDelta, setLocalHeartsDelta] = useState(0);
  const [screenTapsCount, setScreenTapsCount] = useState<number>(
    Math.max(0, stream.screenTapsCount || 0)
  );
  const [sharesCount, setSharesCount] = useState<number>(
    Math.max(0, stream.sharesCount || 0)
  );
  const [hostPaused, setHostPaused] = useState<boolean>(Boolean(stream.isPaused));
  const [giftSheetOpen, setGiftSheetOpen] = useState(false);
  const [commentEmojiOpen, setCommentEmojiOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [liveVaTotal, setLiveVaTotal] = useState<number>(
    Math.max(0, stream.vaGiftsTotal || 0)
  );
  const [hostSessionVaReceived, setHostSessionVaReceived] = useState<number>(0);
  const [flyingVaCoins, setFlyingVaCoins] = useState<{ id: number; amount: number }[]>([]);
  const [vaPulse, setVaPulse] = useState(false);
  const [vaCreditToast, setVaCreditToast] = useState<string>('');
  const prevWalletReceivedRef = useRef<number | null>(null);
  const vaPulseTimerRef = useRef<number | null>(null);
  const vaToastTimerRef = useRef<number | null>(null);
  const [tapBursts, setTapBursts] = useState<TapBurst[]>([]);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeart[]>([]);
  const [floatingEmojis, setFloatingEmojis] = useState<LiveFloatingEmoji[]>([]);
  const [comboBanners, setComboBanners] = useState<LiveEmojiComboBanner[]>([]);
  const [heroBurst, setHeroBurst] = useState<LiveHeroBurst | null>(null);
  const [voiceEffectId, setVoiceEffectId] = useState<VoiceEffectId>('normal');
  const [voiceIntensity, setVoiceIntensity] = useState(85);
  const [voiceMonitor, setVoiceMonitor] = useState(false);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [remoteHostVoiceEffectId, setRemoteHostVoiceEffectId] =
    useState<VoiceEffectId>('normal');
  const [endingConfirmOpen, setEndingConfirmOpen] = useState(false);
  const [endedSummaryOpen, setEndedSummaryOpen] = useState(
    stream.status === 'ended'
  );
  const [moderationEndedNotice, setModerationEndedNotice] = useState('');
  const [recordedReplayFile, setRecordedReplayFile] = useState<File | null>(null);
  const [publishingReplay, setPublishingReplay] = useState<
    'story' | 'reels' | null
  >(null);
  const [downloadingReplay, setDownloadingReplay] = useState(false);
  const [replayFeedback, setReplayFeedback] = useState('');

  // Sheets
  const [viewersSheetOpen, setViewersSheetOpen] = useState(false);
  const [requestsSheetOpen, setRequestsSheetOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [shareSearch, setShareSearch] = useState('');
  const [sharedToUids, setSharedToUids] = useState<Set<string>>(new Set());
  const [selectedCommentId, setSelectedCommentId] = useState<string | null>(null);
  const [pkBattle, setPkBattle] = useState<LivePkBattle | null>(null);
  const [pkStartModalOpen, setPkStartModalOpen] = useState(false);
  const [bannerEditorOpen, setBannerEditorOpen] = useState(false);
  const [selectedPkSide, setSelectedPkSide] = useState<LivePkSide>('host');
  const [dismissedPkBattleId, setDismissedPkBattleId] = useState<string | null>(null);

  const isHost = Boolean(currentUser && currentUser.uid === liveDoc.hostId);
  const isCoHost = Boolean(currentUser && coHostUid && coHostUid === currentUser.uid);

  const isPkActive = Boolean(pkBattle && pkBattle.status === 'active');
  const isViewingPrimaryPkRoom = !pkBattle || pkBattle.streamId === liveDoc.id;
  const pkOpponentUid = pkBattle
    ? isViewingPrimaryPkRoom
      ? pkBattle.opponentUid
      : pkBattle.hostUid
    : '';
  const pkOpponentStreamId = pkBattle
    ? isViewingPrimaryPkRoom
      ? pkBattle.opponentStreamId || ''
      : pkBattle.streamId
    : '';
  const pkOpponentUsername = pkBattle
    ? isViewingPrimaryPkRoom
      ? pkBattle.opponentUsername
      : pkBattle.hostUsername
    : '';
  const pkOpponentAvatarUrl = pkBattle
    ? isViewingPrimaryPkRoom
      ? pkBattle.opponentAvatarUrl
      : pkBattle.hostAvatarUrl
    : '';
  const pkOpponentIsCoHost = Boolean(
    isPkActive && coHostUid && pkOpponentUid && coHostUid === pkOpponentUid
  );
  const pkSplitActive = Boolean(isPkActive && pkOpponentUid && !endedSummaryOpen);
  const effectiveOpponentMuted = opponentMuted || opponentMutedByHost;

  const hostVideoRef = useRef<HTMLVideoElement | null>(null);
  const coHostVideoRef = useRef<HTMLVideoElement | null>(null);
  const opponentVideoRef = useRef<HTMLVideoElement | null>(null);
  const commentsEndRef = useRef<HTMLDivElement | null>(null);

  const localStreamRef = useRef<MediaStream | null>(initialStream);
  const coHostLocalStreamRef = useRef<MediaStream | null>(null);
  const rawAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const voiceProcessorRef = useRef<LiveVoiceProcessor | null>(null);
  const replayRecorderRef = useRef<MediaRecorder | null>(null);
  const replayChunksRef = useRef<Blob[]>([]);

  // Outgoing WebRTC connections (key = `${targetUid}:${streamRole}`)
  const outPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const outPcIdsRef = useRef<Map<string, string>>(new Map());
  const outPcCreatedAtRef = useRef<Map<string, number>>(new Map());
  // Incoming WebRTC connections (key = `${fromUid}:${streamRole}`)
  const inPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const inPcIdsRef = useRef<Map<string, string>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const pkRelayConsumersRef = useRef<Map<string, number>>(new Map());
  const lastRelayFrameAtRef = useRef<number>(0);

  const roomViewersRef = useRef<LiveViewerInfo[]>([]);
  roomViewersRef.current = roomViewers;
  const coHostUidRef = useRef<string | null>(coHostUid);
  coHostUidRef.current = coHostUid;
  const pkBattleRef = useRef<LivePkBattle | null>(pkBattle);
  pkBattleRef.current = pkBattle;
  const pkOpponentStreamIdRef = useRef<string>(pkOpponentStreamId);
  pkOpponentStreamIdRef.current = pkOpponentStreamId;
  const pkOpponentUidRef = useRef<string>(pkOpponentUid);
  pkOpponentUidRef.current = pkOpponentUid;
  const pkOpponentIsCoHostRef = useRef<boolean>(pkOpponentIsCoHost);
  pkOpponentIsCoHostRef.current = pkOpponentIsCoHost;
  const opponentVideoReadyRef = useRef<boolean>(opponentVideoReady);
  opponentVideoReadyRef.current = opponentVideoReady;
  const peakViewersRef = useRef<number>(peakViewers);
  peakViewersRef.current = peakViewers;
  const isCoHostRef = useRef<boolean>(isCoHost);
  isCoHostRef.current = isCoHost;
  const currentUserRef = useRef<UserProfile | null>(currentUser);
  currentUserRef.current = currentUser;
  const endedSummaryOpenRef = useRef<boolean>(endedSummaryOpen);
  endedSummaryOpenRef.current = endedSummaryOpen;
  const prevWsSeqRef = useRef<number>(wsOpenSeq);
  const voiceEffectIdRef = useRef<VoiceEffectId>(voiceEffectId);
  voiceEffectIdRef.current = voiceEffectId;
  const micMutedRef = useRef<boolean>(micMuted);
  micMutedRef.current = micMuted;
  const cameraOffRef = useRef<boolean>(cameraOff);
  cameraOffRef.current = cameraOff;
  const hostPausedRef = useRef<boolean>(hostPaused);
  hostPausedRef.current = hostPaused;

  const heartBufferRef = useRef(0);
  const heartFlushTimerRef = useRef<number | null>(null);
  const tapBufferRef = useRef(0);
  const tapFlushTimerRef = useRef<number | null>(null);
  const pkTapBufferRef = useRef(0);
  const pkScoreBufferRef = useRef(0);
  const pkTapTargetRef = useRef<{ battleId: string; side: LivePkSide } | null>(null);
  const pkTapFlushTimerRef = useRef<number | null>(null);
  const tapHeartCycleRef = useRef(0);
  const moderationTriggeredRef = useRef(false);
  const hostEndedRef = useRef(stream.status === 'ended');
  const hostIdTokenRef = useRef<string>('');
  const isHostRef = useRef<boolean>(isHost);
  isHostRef.current = isHost;
  const streamIdRef = useRef<string>(stream.id);
  streamIdRef.current = stream.id;
  const onLiveEndedRef = useRef(onLiveEnded);
  onLiveEndedRef.current = onLiveEnded;
  const sendSignalRef = useRef(sendSignal);
  sendSignalRef.current = sendSignal;
  const joinAnnouncedRef = useRef(false);
  const emojiComboRef = useRef<Map<string, { count: number; lastAt: number }>>(
    new Map()
  );
  const comboTimersRef = useRef<Map<string, number>>(new Map());
  const heroBurstTimerRef = useRef<number | null>(null);
  const reactionTimersRef = useRef<Set<number>>(new Set());

  const destroyVoiceProcessor = useCallback(() => {
    if (voiceProcessorRef.current) {
      voiceProcessorRef.current.destroy();
      voiceProcessorRef.current = null;
    }
    rawAudioTrackRef.current = null;
  }, []);

  const replaceOutgoingAudioTrack = useCallback((track: MediaStreamTrack | null) => {
    if (!track) return;
    outPcsRef.current.forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
      if (sender) {
        void sender.replaceTrack(track).catch(() => {});
      }
    });
  }, []);

  const getVoiceLevel = useCallback(() => {
    return voiceProcessorRef.current ? voiceProcessorRef.current.getLevel() : 0;
  }, []);

  const spawnFloatingHeart = useCallback((gradientOverride?: string) => {
    const id = Date.now() + Math.random();
    const gradient =
      gradientOverride ||
      HEART_GRADIENTS[Math.floor(Math.random() * HEART_GRADIENTS.length)];
    const offset = Math.round((Math.random() - 0.5) * 34);
    setFloatingHearts((prev) => [...prev.slice(-18), { id, offset, gradient }]);
    const t = window.setTimeout(() => {
      reactionTimersRef.current.delete(t);
      setFloatingHearts((prev) => prev.filter((h) => h.id !== id));
    }, 1500);
    reactionTimersRef.current.add(t);
  }, []);

  const spawnTapBurst = useCallback((xPct: number, yPct: number, label?: string) => {
    const id = Date.now() + Math.random();
    setTapBursts((prev) => [...prev.slice(-14), { id, xPct, yPct, label }]);
    const t = window.setTimeout(() => {
      reactionTimersRef.current.delete(t);
      setTapBursts((prev) => prev.filter((b) => b.id !== id));
    }, 680);
    reactionTimersRef.current.add(t);
  }, []);

  const spawnEmojiReaction = useCallback(
    (payload: {
      emoji: string;
      giftId?: string;
      label?: string;
      mediaUrl?: string;
      animation?: LiveEmojiPreset['animation'];
      powerUp?: LiveGiftPowerUp;
      senderUid: string;
      username: string;
      avatarUrl: string;
      combo?: number;
      tapPoints?: number;
      vaCost?: number;
      isSpecial?: boolean;
    }) => {
      const preset = getLiveEmojiPreset(payload.emoji, liveGifts, payload.giftId);
      const tapPoints = Math.max(1, payload.tapPoints ?? preset.tapPoints);
      const vaCost = Math.max(0, Math.floor(payload.vaCost || 0));
      const isSpecial = Boolean(payload.isSpecial || preset.isSpecial);
      const mediaUrl =
        (payload.mediaUrl && payload.mediaUrl.trim()) ||
        preset.mediaUrl ||
        preset.iconUrl;
      const animation = payload.animation ?? preset.animation;
      const powerUp = payload.powerUp ?? preset.powerUp;
      const label = (payload.label && payload.label.trim()) || preset.label;
      const lanes: ('a' | 'b' | 'c')[] = ['a', 'b', 'c'];

      // Spawn 1–2 lively curved floating emojis (special reactions emit a richer burst)
      const burstCount = isSpecial ? 3 : 2;
      const newItems: LiveFloatingEmoji[] = Array.from(
        { length: burstCount },
        (_, idx) => ({
          id: Date.now() + Math.random() + idx * 0.01,
          emoji: payload.emoji,
          mediaUrl,
          animation,
          rightPx: Math.round(6 + Math.random() * 52),
          sizePx: Math.round((isSpecial ? 30 : 25) + Math.random() * 11),
          lane: lanes[(Math.floor(Math.random() * lanes.length) + idx) % 3],
          glow: preset.glow,
          gradient: preset.gradient,
          isSpecial,
        })
      );

      setFloatingEmojis((prev) => [...prev.slice(-28), ...newItems]);
      newItems.forEach((item) => {
        const t = window.setTimeout(() => {
          reactionTimersRef.current.delete(t);
          setFloatingEmojis((prev) => prev.filter((x) => x.id !== item.id));
        }, 2400);
        reactionTimersRef.current.add(t);
      });

      // Update left-sliding combo banner
      const comboKey = `${payload.senderUid}:${payload.giftId || payload.emoji}`;
      const count = Math.max(1, payload.combo || 1);
      setComboBanners((prev) => {
        const existing = prev.find((b) => b.key === comboKey);
        if (existing) {
          return prev.map((b) =>
            b.key === comboKey
              ? {
                  ...b,
                  count: Math.max(b.count + 1, count),
                  tapPoints,
                  vaCost,
                  mediaUrl,
                  bumpSeq: b.bumpSeq + 1,
                }
              : b
          );
        }
        return [
          ...prev.slice(-2),
          {
            key: comboKey,
            emoji: payload.emoji,
            mediaUrl,
            username: payload.username,
            avatarUrl: payload.avatarUrl,
            count,
            tapPoints,
            vaCost,
            bumpSeq: 1,
            gradient: preset.gradient,
            glow: preset.glow,
          },
        ];
      });

      const prevTimer = comboTimersRef.current.get(comboKey);
      if (prevTimer) window.clearTimeout(prevTimer);
      const comboTimer = window.setTimeout(() => {
        comboTimersRef.current.delete(comboKey);
        setComboBanners((prev) => prev.filter((b) => b.key !== comboKey));
      }, 2800);
      comboTimersRef.current.set(comboKey, comboTimer);

      // Center hero burst for special reactions or power-up gifts
      if (isSpecial || (powerUp && powerUp !== 'none') || mediaUrl) {
        if (heroBurstTimerRef.current) {
          window.clearTimeout(heroBurstTimerRef.current);
        }
        const burstId = Date.now() + Math.random();
        setHeroBurst({
          id: burstId,
          emoji: payload.emoji,
          mediaUrl,
          animation,
          powerUp,
          label,
          tapPoints,
          vaCost,
          username: payload.username,
          gradient: preset.gradient,
          glow: preset.glow,
        });
        heroBurstTimerRef.current = window.setTimeout(() => {
          heroBurstTimerRef.current = null;
          setHeroBurst((curr) => (curr && curr.id === burstId ? null : curr));
        }, 1680);
      }
    },
    [liveGifts]
  );

  const stopReplayRecorder = useCallback(async (): Promise<File | null> => {
    const rec = replayRecorderRef.current;
    if (!rec || rec.state === 'inactive') {
      if (replayChunksRef.current.length > 0) {
        const blob = new Blob(replayChunksRef.current, { type: 'video/webm' });
        replayChunksRef.current = [];
        return new File([blob], `vipaura-live-${Date.now()}.webm`, {
          type: 'video/webm',
        });
      }
      return null;
    }
    return new Promise<File | null>((resolve) => {
      const mimeType = rec.mimeType || 'video/webm';
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      rec.onstop = () => {
        const chunks = replayChunksRef.current;
        replayChunksRef.current = [];
        if (chunks.length === 0) {
          resolve(null);
          return;
        }
        const blob = new Blob(chunks, { type: mimeType });
        resolve(
          new File([blob], `vipaura-live-${Date.now()}.${ext}`, {
            type: mimeType,
          })
        );
      };
      try {
        rec.stop();
      } catch {
        resolve(null);
      }
    });
  }, []);

  const closeAllPeerConnections = useCallback(() => {
    outPcsRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // ignore
      }
    });
    outPcsRef.current.clear();
    outPcIdsRef.current.clear();
    outPcCreatedAtRef.current.clear();
    inPcsRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // ignore
      }
    });
    inPcsRef.current.clear();
    inPcIdsRef.current.clear();
    pendingIceRef.current.clear();
    pkRelayConsumersRef.current.clear();
  }, []);

  const stopTracks = (s: MediaStream | null) => {
    if (!s) return;
    s.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
  };

  // Acquire/attach host local camera stream & start local replay recorder
  useEffect(() => {
    if (!isHost || endedSummaryOpen) return;
    let cancelled = false;

    const initHostStream = async () => {
      let active = localStreamRef.current;
      const hasLive = Boolean(
        active && active.getVideoTracks().some((t) => t.readyState === 'live')
      );
      if (!hasLive) {
        markMediaPermissionsPromptedOnce();
        try {
          active = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: true,
          });
        } catch (err) {
          if (isPermissionDeniedError(err)) {
            if (!cancelled) {
              setMediaNotice('Kamera və mikrofon icazəsi verilmədi.');
            }
            return;
          }
          try {
            active = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          } catch {
            if (!cancelled) {
              setMediaNotice('Kamera və ya mikrofon aktivləşmədi.');
            }
            return;
          }
        }
      }
      if (hasLive && active) {
        const hasLiveAudio = active
          .getAudioTracks()
          .some((t) => t.readyState === 'live');
        if (!hasLiveAudio && navigator.mediaDevices?.getUserMedia) {
          try {
            const micStream = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: true,
            });
            if (cancelled) {
              stopTracks(micStream);
              return;
            }
            const micTrack = micStream.getAudioTracks()[0];
            if (micTrack) {
              micTrack.enabled = !micMutedRef.current;
              active.addTrack(micTrack);
              rawAudioTrackRef.current = micTrack;
              replaceOutgoingAudioTrack(micTrack);
            }
          } catch {
            // Mic unavailable or blocked; continue with video-only
          }
        } else {
          const existingAudio = active
            .getAudioTracks()
            .find((t) => t.readyState === 'live');
          if (existingAudio) {
            existingAudio.enabled = !micMutedRef.current;
            if (!rawAudioTrackRef.current) {
              rawAudioTrackRef.current = existingAudio;
            }
          }
        }
      }
      if (cancelled) {
        if (active && active !== initialStream) stopTracks(active);
        return;
      }
      localStreamRef.current = active;
      setLocalMediaReady(true);

      // Start background replay recording if supported
      if (!replayRecorderRef.current && active && typeof MediaRecorder !== 'undefined') {
        try {
          const mimes = [
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm',
            'video/mp4',
          ];
          const preferred = mimes.find(
            (m) =>
              typeof MediaRecorder.isTypeSupported === 'function' &&
              MediaRecorder.isTypeSupported(m)
          );
          const rec = preferred
            ? new MediaRecorder(active, { mimeType: preferred })
            : new MediaRecorder(active);
          replayChunksRef.current = [];
          rec.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              replayChunksRef.current.push(ev.data);
            }
          };
          replayRecorderRef.current = rec;
          rec.start(1000);
        } catch {
          // Non-fatal if browser skips live replay recorder
        }
      }
    };

    void initHostStream();
    return () => {
      cancelled = true;
    };
  }, [endedSummaryOpen, facingMode, initialStream, isHost]);

  // Attach host video element (only mute on genuine NotAllowedError autoplay block, never on AbortError)
  useEffect(() => {
    const vid = hostVideoRef.current;
    if (!vid) return;
    const targetStream = isHost ? localStreamRef.current : hostRemoteStream;
    if (targetStream && vid.srcObject !== targetStream) {
      vid.srcObject = targetStream;
    }
    const shouldMute = isHost || hostStreamMuted;
    vid.muted = shouldMute;
    if (!shouldMute) {
      vid.volume = 1;
    }
    if (targetStream) {
      void vid.play().catch((err: unknown) => {
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: unknown }).name)
            : '';
        if (!isHost && !hostStreamMuted && errName === 'NotAllowedError') {
          vid.muted = true;
          setHostStreamMuted(true);
          void vid.play().catch(() => {});
        }
      });
    }
  }, [isHost, localMediaReady, hostRemoteStream, hostStreamMuted, coHostUid, pkSplitActive]);

  // Attach co-host video element (and apply opponent mute toggle during PK; ignore AbortError)
  useEffect(() => {
    const vid = coHostVideoRef.current;
    if (!vid || !coHostUid) {
      setCoHostVideoReady(false);
      return;
    }
    const targetStream = isCoHost ? coHostLocalStream : coHostRemoteStream;
    if (!targetStream) {
      setCoHostVideoReady(false);
      return;
    }
    if (vid.srcObject !== targetStream) {
      vid.srcObject = targetStream;
    }
    const shouldMute = isCoHost || (pkOpponentIsCoHost && effectiveOpponentMuted);
    vid.muted = shouldMute;
    if (!shouldMute) {
      vid.volume = 1;
    }
    if (vid.videoWidth > 0) {
      setCoHostVideoReady(true);
    }
    void vid.play().catch((err: unknown) => {
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      if (!isCoHost && pkOpponentIsCoHost && !effectiveOpponentMuted && errName === 'NotAllowedError') {
        vid.muted = true;
        setOpponentMuted(true);
        void vid.play().catch(() => {});
      }
    });
  }, [
    coHostUid,
    isCoHost,
    coHostLocalStream,
    coHostRemoteStream,
    pkSplitActive,
    pkOpponentIsCoHost,
    effectiveOpponentMuted,
  ]);

  // Attach remote PK opponent video element (separate live host; ignore AbortError)
  useEffect(() => {
    const vid = opponentVideoRef.current;
    if (!vid || !pkSplitActive || pkOpponentIsCoHost) return;
    if (!opponentRemoteStream) {
      setOpponentVideoReady(false);
      return;
    }
    if (vid.srcObject !== opponentRemoteStream) {
      vid.srcObject = opponentRemoteStream;
    }
    vid.muted = effectiveOpponentMuted;
    if (!effectiveOpponentMuted) {
      vid.volume = 1;
    }
    if (vid.videoWidth > 0) {
      setOpponentVideoReady(true);
    }
    void vid.play().catch((err: unknown) => {
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      if (!effectiveOpponentMuted && errName === 'NotAllowedError') {
        vid.muted = true;
        setOpponentMuted(true);
        void vid.play().catch(() => {});
      }
    });
  }, [pkSplitActive, pkOpponentIsCoHost, opponentRemoteStream, effectiveOpponentMuted]);

  // Create outgoing WebRTC offer for a peer (with pcId generation guard & no glare clobbering)
  const sendOfferToPeer = useCallback(
    async (
      targetUid: string,
      role: 'host' | 'cohost' | 'opponent',
      mediaStream: MediaStream | null,
      options?: { force?: boolean }
    ) => {
      if (!mediaStream || !currentUser || targetUid === currentUser.uid) return;
      const pcKey = `${targetUid}:${role}`;
      const existing = outPcsRef.current.get(pcKey);
      const existingAgeMs = Date.now() - (outPcCreatedAtRef.current.get(pcKey) || 0);
      if (existing) {
        const isDead =
          existing.connectionState === 'failed' ||
          existing.connectionState === 'closed' ||
          existing.iceConnectionState === 'failed' ||
          existing.iceConnectionState === 'closed';
        const isActiveOrNegotiating =
          existing.connectionState === 'connected' ||
          existing.connectionState === 'connecting' ||
          existing.iceConnectionState === 'connected' ||
          existing.iceConnectionState === 'completed' ||
          existing.iceConnectionState === 'checking' ||
          (existing.connectionState === 'new' && existingAgeMs < 7500);
        const isEstablished =
          existing.connectionState === 'connected' ||
          existing.iceConnectionState === 'connected' ||
          existing.iceConnectionState === 'completed';
        // Never clobber a brand-new offer during handshake (fixes PK dual-host glare)
        if (
          !isDead &&
          isActiveOrNegotiating &&
          (!options?.force || existingAgeMs < (isEstablished ? 8000 : 5000))
        ) {
          return;
        }
        try {
          existing.close();
        } catch {
          // ignore
        }
      }

      const pcId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const pc = new RTCPeerConnection(RTC_CONFIG);
      outPcsRef.current.set(pcKey, pc);
      outPcIdsRef.current.set(pcKey, pcId);
      outPcCreatedAtRef.current.set(pcKey, Date.now());
      pendingIceRef.current.delete(`out:${pcKey}`);

      const processedAudio =
        voiceEffectIdRef.current !== 'normal'
          ? voiceProcessorRef.current?.getOutputTrack()
          : null;
      const useProcessedAudio = Boolean(
        processedAudio && processedAudio.readyState === 'live'
      );

      mediaStream.getTracks().forEach((track) => {
        if (track.kind === 'audio' && useProcessedAudio && processedAudio) {
          pc.addTrack(processedAudio, mediaStream);
        } else {
          pc.addTrack(track, mediaStream);
        }
      });

      pc.onicecandidate = (ev) => {
        if (outPcIdsRef.current.get(pcKey) !== pcId) return;
        if (ev.candidate) {
          sendSignal({
            type: 'live:ice',
            streamId: liveDoc.id,
            targetUid,
            streamRole: role,
            pcId,
            direction: 'to-viewer',
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (outPcIdsRef.current.get(pcKey) !== pcId) return;
        if (pc.iceConnectionState === 'failed') {
          try {
            pc.restartIce();
          } catch {
            // ignore restartIce errors on older browsers
          }
        }
      };

      try {
        const offer = await pc.createOffer();
        if (outPcIdsRef.current.get(pcKey) !== pcId) return;
        await pc.setLocalDescription(offer);
        if (outPcIdsRef.current.get(pcKey) !== pcId) return;
        sendSignal({
          type: 'live:offer',
          streamId: liveDoc.id,
          targetUid,
          streamRole: role,
          pcId,
          sdp: offer,
        });
      } catch {
        // ignore transient offer error
      }
    },
    [currentUser, liveDoc.id, sendSignal]
  );

  const sendOfferToPeerRef = useRef(sendOfferToPeer);
  sendOfferToPeerRef.current = sendOfferToPeer;
  const spawnFloatingHeartRef = useRef(spawnFloatingHeart);
  spawnFloatingHeartRef.current = spawnFloatingHeart;
  const spawnTapBurstRef = useRef(spawnTapBurst);
  spawnTapBurstRef.current = spawnTapBurst;
  const spawnEmojiReactionRef = useRef(spawnEmojiReaction);
  spawnEmojiReactionRef.current = spawnEmojiReaction;

  // Co-host stream lifecycle when promoted or demoted
  useEffect(() => {
    if (!isCoHost || endedSummaryOpen) {
      if (coHostLocalStreamRef.current) {
        if (!isHost) {
          destroyVoiceProcessor();
          setVoiceEffectId('normal');
        }
        stopTracks(coHostLocalStreamRef.current);
        coHostLocalStreamRef.current = null;
        setCoHostLocalStream(null);
      }
      if (!isHost && outPcsRef.current.size > 0) {
        outPcsRef.current.forEach((pc) => {
          try {
            pc.close();
          } catch {
            // ignore
          }
        });
        outPcsRef.current.clear();
      }
      return;
    }

    let cancelled = false;
    const initCoHost = async () => {
      markMediaPermissionsPromptedOnce();
      try {
        const streamObj = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'user' }, width: { ideal: 960 }, height: { ideal: 720 } },
          audio: true,
        });
        if (cancelled) {
          stopTracks(streamObj);
          return;
        }
        coHostLocalStreamRef.current = streamObj;
        setCoHostLocalStream(streamObj);
        await sendOfferToPeer(liveDoc.hostId, 'cohost', streamObj);
        for (const v of roomViewersRef.current) {
          if (v.uid !== currentUser?.uid) {
            await sendOfferToPeer(v.uid, 'cohost', streamObj);
          }
        }
      } catch {
        setMediaNotice('Qonaq yayımı üçün kamera icazəsi alınmadı.');
      }
    };

    void initCoHost();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid, endedSummaryOpen, isCoHost, liveDoc.hostId, sendOfferToPeer]);

  // Firestore stream & comments listeners
  useEffect(() => {
    const unsubDoc = subscribeLiveStreamDoc(stream.id, (docData) => {
      if (!docData) return;
      setLiveDoc(docData);
      setFilterName(docData.filterName || 'Normal');
      if (typeof docData.screenTapsCount === 'number') {
        setScreenTapsCount((prev) => Math.max(prev, docData.screenTapsCount || 0));
      }
      if (typeof docData.sharesCount === 'number') {
        setSharesCount((prev) => Math.max(prev, docData.sharesCount || 0));
      }
      if (!isHostRef.current && typeof docData.isPaused === 'boolean') {
        setHostPaused(docData.isPaused);
      }
      if (typeof docData.vaGiftsTotal === 'number') {
        setLiveVaTotal((prev) => {
          const next = Math.max(prev, docData.vaGiftsTotal || 0);
          return next;
        });
      }
      if (docData.coHostId) {
        setCoHostUid(docData.coHostId);
      } else if (!docData.coHostId && coHostUidRef.current) {
        setCoHostUid(null);
      }
      if (docData.status === 'ended') {
        setEndedSummaryOpen(true);
      }
    });
    const unsubComments = subscribeLiveComments(stream.id, setComments);
    return () => {
      unsubDoc();
      unsubComments();
    };
  }, [stream.id]);

  // Trigger golden pulse, flying coin & toast helper whenever real VA gift lands
  const spawnFlyingVaCoin = useCallback((amount: number) => {
    const safe = Math.max(0, Math.floor(amount));
    if (safe <= 0) return;
    const id = Date.now() + Math.random();
    setFlyingVaCoins((prev) => [...prev.slice(-8), { id, amount: safe }]);
    const t = window.setTimeout(() => {
      reactionTimersRef.current.delete(t);
      setFlyingVaCoins((prev) => prev.filter((c) => c.id !== id));
    }, 1150);
    reactionTimersRef.current.add(t);
  }, []);

  const triggerVaCreditFeedback = useCallback(
    (toastText?: string, coinAmount?: number) => {
      setVaPulse(true);
      if (vaPulseTimerRef.current) window.clearTimeout(vaPulseTimerRef.current);
      vaPulseTimerRef.current = window.setTimeout(() => setVaPulse(false), 1400);
      if (coinAmount && coinAmount > 0) {
        spawnFlyingVaCoin(coinAmount);
      }
      if (toastText) {
        setVaCreditToast(toastText);
        if (vaToastTimerRef.current) window.clearTimeout(vaToastTimerRef.current);
        vaToastTimerRef.current = window.setTimeout(() => setVaCreditToast(''), 2800);
      }
    },
    [spawnFlyingVaCoin]
  );

  // Host/Co-host: immediately reflect real Firestore vaWallet.totalReceived credits inside the live room
  useEffect(() => {
    if (!vaWallet || (!isHost && !isCoHost)) return;
    const currentReceived = Math.max(0, Math.floor(vaWallet.totalReceived || 0));
    if (prevWalletReceivedRef.current === null) {
      prevWalletReceivedRef.current = currentReceived;
      return;
    }
    const delta = currentReceived - prevWalletReceivedRef.current;
    if (delta > 0) {
      prevWalletReceivedRef.current = currentReceived;
      setHostSessionVaReceived((prev) => prev + delta);
      triggerVaCreditFeedback(`+${delta.toLocaleString('az-AZ')} VA hesabınıza köçdü`, delta);
    } else if (currentReceived < prevWalletReceivedRef.current) {
      prevWalletReceivedRef.current = currentReceived;
    }
  }, [vaWallet, isHost, isCoHost, triggerVaCreditFeedback]);

  useEffect(() => {
    return () => {
      if (vaPulseTimerRef.current) window.clearTimeout(vaPulseTimerRef.current);
      if (vaToastTimerRef.current) window.clearTimeout(vaToastTimerRef.current);
    };
  }, []);

  // Scroll comments to bottom smoothly
  useEffect(() => {
    commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [comments.length]);

  // Live elapsed clock
  useEffect(() => {
    if (endedSummaryOpen) return;
    const baseMs = liveDoc.startedAtMs || Date.now();
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [endedSummaryOpen, liveDoc.startedAtMs]);

  // Keep a fresh Firebase ID token cached while hosting so unload/exit keepalive commits pass security rules
  useEffect(() => {
    if (!isHost || endedSummaryOpen || liveDoc.status === 'ended') return;
    let cancelled = false;
    const refreshToken = async () => {
      try {
        const token = await auth.currentUser?.getIdToken(false);
        if (!cancelled && token) {
          hostIdTokenRef.current = token;
        }
      } catch {
        // ignore token refresh failure
      }
    };
    void refreshToken();
    const timer = window.setInterval(() => {
      void refreshToken();
    }, 40 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isHost, endedSummaryOpen, liveDoc.status]);

  // Immediately terminate a hosted live stream when host exits app/tab/account
  const terminateHostLiveImmediately = useCallback(
    (showEndedUi = false) => {
      if (!isHostRef.current || hostEndedRef.current) return;
      hostEndedRef.current = true;
      const sid = streamIdRef.current;
      const peak = Math.max(peakViewersRef.current, roomViewersRef.current.length);

      if (
        replayRecorderRef.current &&
        replayRecorderRef.current.state !== 'inactive'
      ) {
        try {
          replayRecorderRef.current.onstop = null;
          replayRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      destroyVoiceProcessor();
      stopTracks(localStreamRef.current);
      stopTracks(coHostLocalStreamRef.current);
      closeAllPeerConnections();

      sendSignalRef.current({ type: 'live:host-stop', streamId: sid });
      onLiveEndedRef.current?.(sid);
      endLiveStreamKeepalive(sid, {
        idToken: hostIdTokenRef.current,
        peakViewersCount: peak,
      });
      void endLiveStream(sid, { peakViewersCount: peak }).catch(() => {});

      if (showEndedUi) {
        setEndedSummaryOpen(true);
      }
    },
    [closeAllPeerConnections, destroyVoiceProcessor]
  );

  const terminateHostRef = useRef(terminateHostLiveImmediately);
  terminateHostRef.current = terminateHostLiveImmediately;

  // Pause live broadcast (with TikTok-style overlay) when host gets a phone call or backgrounds the app;
  // resume automatically when the host returns, and only terminate on actual close/unload.
  const applyHostPauseState = useCallback((nextPaused: boolean) => {
    if (!isHostRef.current || hostEndedRef.current) return;
    setHostPaused(nextPaused);
    hostPausedRef.current = nextPaused;
    const localStream = localStreamRef.current;
    if (localStream) {
      localStream.getVideoTracks().forEach((t) => {
        t.enabled = nextPaused ? false : !cameraOffRef.current;
      });
      localStream.getAudioTracks().forEach((t) => {
        t.enabled = nextPaused ? false : !micMutedRef.current;
      });
    }
    if (rawAudioTrackRef.current) {
      rawAudioTrackRef.current.enabled = nextPaused ? false : !micMutedRef.current;
    }
    if (!nextPaused && hostVideoRef.current) {
      void hostVideoRef.current.play().catch(() => {});
    }
    const sid = streamIdRef.current;
    sendSignalRef.current({
      type: nextPaused ? 'live:host-pause' : 'live:host-resume',
      streamId: sid,
    });
    void updateLiveStreamControls(sid, { isPaused: nextPaused }).catch(() => {});
  }, []);

  const applyHostPauseRef = useRef(applyHostPauseState);
  applyHostPauseRef.current = applyHostPauseState;

  useEffect(() => {
    if (!isHost || endedSummaryOpen || liveDoc.status === 'ended') return;

    const handleBeforeUnload = () => {
      terminateHostRef.current(false);
    };

    const handlePageHide = (ev: PageTransitionEvent) => {
      if (ev.persisted) {
        applyHostPauseRef.current(true);
      } else {
        terminateHostRef.current(false);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        applyHostPauseRef.current(true);
      } else if (document.visibilityState === 'visible') {
        applyHostPauseRef.current(false);
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isHost, endedSummaryOpen, liveDoc.status]);

  // End live broadcast immediately if the host modal unmounts while still live
  useEffect(() => {
    return () => {
      if (isHostRef.current && !hostEndedRef.current && !endedSummaryOpenRef.current) {
        terminateHostRef.current(false);
      }
    };
  }, []);

  // Live WebSocket room join & signaling listener
  useEffect(() => {
    const activeUser = currentUserRef.current;
    if (!activeUser) return;

    if (isHost) {
      sendSignal({
        type: 'live:host-start',
        streamId: stream.id,
        faceEffectId,
        faceEffectIntensity,
        initialScreenTaps: stream.screenTapsCount || 0,
        isPaused: hostPausedRef.current,
      });
    } else {
      sendSignal({
        type: 'live:join',
        streamId: stream.id,
        hostUid: stream.hostId,
        username: activeUser.username,
        avatarUrl: activeUser.avatarUrl,
      });
      if (!joinAnnouncedRef.current) {
        joinAnnouncedRef.current = true;
        void sendLiveComment(stream.id, activeUser, 'qoşuldu 👋', 'join').catch(
          () => {}
        );
      }
    }

    setLiveListener((ev) => {
      const isSameStream = ev.streamId === stream.id;
      const isPairedPkEvent =
        ev.type === 'live:pk-event' &&
        (isSameStream || ev.opponentStreamId === stream.id);
      const isPkStreamRequest =
        (ev.type === 'live:pk-request-stream' ||
          ev.type === 'live:pk-relay-state' ||
          ev.type === 'live:pk-frame') &&
        (isSameStream || ev.opponentStreamId === stream.id);
      const isOpponentRtc =
        (ev.type === 'live:offer' ||
          ev.type === 'live:answer' ||
          ev.type === 'live:ice') &&
        ev.streamRole === 'opponent';
      if (!isSameStream && !isPairedPkEvent && !isPkStreamRequest && !isOpponentRtc) {
        return;
      }

      if (ev.type === 'live:pause-state') {
        if (!isHost && typeof ev.isPaused === 'boolean') {
          setHostPaused(ev.isPaused);
        }
        return;
      }

      if (ev.type === 'live:room-state') {
        const viewers = ev.viewers || [];
        setRoomViewers(viewers);
        setCoHostUid(ev.coHostUid ?? null);
        if (!isHost && typeof ev.isPaused === 'boolean') {
          setHostPaused(ev.isPaused);
        }
        if (typeof ev.screenTapsCount === 'number') {
          setScreenTapsCount((prev) => Math.max(prev, ev.screenTapsCount!));
        }
        if (typeof ev.vaGiftsTotal === 'number') {
          setLiveVaTotal((prev) => Math.max(prev, ev.vaGiftsTotal!));
        }
        if (!isHost && typeof ev.faceEffectId === 'string') {
          setFaceEffectId(ev.faceEffectId);
          if (typeof ev.faceEffectIntensity === 'number') {
            const norm =
              ev.faceEffectIntensity <= 1
                ? Math.round(ev.faceEffectIntensity * 100)
                : Math.round(ev.faceEffectIntensity);
            setFaceEffectIntensity(Math.max(15, Math.min(100, norm)));
          }
        }
        const count = viewers.length;
        if (count > peakViewersRef.current) {
          peakViewersRef.current = count;
          setPeakViewers(count);
        }
        if (isHost) {
          void updateLiveStreamControls(stream.id, {
            viewersCount: count,
            peakViewersCount: Math.max(peakViewersRef.current, count),
          }).catch(() => {});
          // Ensure every connected viewer gets an offer if missing or failed
          viewers.forEach((v) => {
            const existingPc = outPcsRef.current.get(`${v.uid}:host`);
            const needsOffer =
              !existingPc ||
              existingPc.connectionState === 'failed' ||
              existingPc.connectionState === 'closed' ||
              existingPc.connectionState === 'disconnected' ||
              existingPc.iceConnectionState === 'failed' ||
              existingPc.iceConnectionState === 'closed';
            if (needsOffer && localStreamRef.current) {
              void sendOfferToPeerRef.current(v.uid, 'host', localStreamRef.current, {
                force: Boolean(existingPc),
              });
            }
          });
        }
        return;
      }

      if (ev.type === 'live:effect') {
        if (!isHost && typeof ev.faceEffectId === 'string') {
          setFaceEffectId(ev.faceEffectId);
          if (typeof ev.faceEffectIntensity === 'number') {
            const norm =
              ev.faceEffectIntensity <= 1
                ? Math.round(ev.faceEffectIntensity * 100)
                : Math.round(ev.faceEffectIntensity);
            setFaceEffectIntensity(Math.max(15, Math.min(100, norm)));
          }
        }
        return;
      }

      if (ev.type === 'live:viewer-joined' && ev.viewerUid) {
        if (isHost && localStreamRef.current) {
          void sendOfferToPeerRef.current(
            ev.viewerUid,
            'host',
            localStreamRef.current,
            { force: Boolean(ev.forceOffer) }
          );
        } else if (isCoHostRef.current && coHostLocalStreamRef.current) {
          void sendOfferToPeerRef.current(
            ev.viewerUid,
            'cohost',
            coHostLocalStreamRef.current,
            { force: Boolean(ev.forceOffer) }
          );
        }
        return;
      }

      if (ev.type === 'live:viewer-left' && ev.viewerUid) {
        (['host', 'cohost', 'opponent'] as const).forEach((role) => {
          const pcKey = `${ev.viewerUid}:${role}`;
          const outPc = outPcsRef.current.get(pcKey);
          if (outPc) {
            try {
              outPc.close();
            } catch {
              // ignore
            }
            outPcsRef.current.delete(pcKey);
          }
        });
        return;
      }

      if (ev.type === 'live:tap') {
        if (typeof ev.screenTapsCount === 'number') {
          setScreenTapsCount((prev) => Math.max(prev, ev.screenTapsCount!));
        }
        // Do NOT render viewers' finger-position tap hearts on the host's or other users' monitors
        return;
      }

      if (ev.type === 'live:heart') {
        spawnFloatingHeartRef.current();
        return;
      }

      if (ev.type === 'live:emoji' && ev.emoji) {
        if (typeof ev.vaGiftsTotal === 'number') {
          setLiveVaTotal((prev) => {
            if (ev.vaGiftsTotal! > prev) {
              triggerVaCreditFeedback(undefined, ev.vaCost && ev.vaCost > 0 ? ev.vaCost : undefined);
              return ev.vaGiftsTotal!;
            }
            return prev;
          });
        } else if (typeof ev.vaCost === 'number' && ev.vaCost > 0) {
          setLiveVaTotal((prev) => prev + ev.vaCost!);
          triggerVaCreditFeedback(undefined, ev.vaCost);
        }
        if (ev.fromUid && ev.fromUid === currentUserRef.current?.uid) return;
        spawnEmojiReactionRef.current({
          emoji: ev.emoji,
          giftId: ev.giftId,
          label: ev.label,
          mediaUrl: ev.mediaUrl,
          animation: ev.animation as LiveEmojiPreset['animation'],
          powerUp: ev.powerUp as LiveGiftPowerUp | undefined,
          senderUid: ev.fromUid || 'viewer',
          username: ev.username || 'izləyici',
          avatarUrl: ev.avatarUrl || '',
          combo: ev.combo,
          tapPoints: ev.tapPoints,
          vaCost: ev.vaCost,
          isSpecial: ev.isSpecial,
        });
        return;
      }

      if (ev.type === 'live:pk-event') {
        if (ev.pkAction === 'powerup' && ev.powerUp && ev.powerUp !== 'none') {
          const names: Record<string, string> = {
            x2: '2 QAT (×2)',
            x3: '3 QAT (×3)',
            fog: 'DUMAN',
            hide: 'XAL GİZLƏTMƏ',
            freeze: 'DONDURMA',
          };
          const label = names[ev.powerUp] || ev.powerUp.toUpperCase();
          setMediaNotice(`⚔️ PK Effekti: ${label} aktivləşdi!`);
          window.setTimeout(() => setMediaNotice(''), 2500);
        } else if (ev.pkAction === 'start') {
          setOpponentMuted(false);
          setOpponentMutedByHost(false);
          setMediaNotice('⚔️ Canlı PK Yarışı başladı!');
          window.setTimeout(() => setMediaNotice(''), 2500);
        } else if (ev.pkAction === 'mute') {
          setOpponentMutedByHost(true);
        } else if (ev.pkAction === 'unmute') {
          setOpponentMutedByHost(false);
        }
        return;
      }

      if (ev.type === 'live:pk-request-stream' && ev.fromUid) {
        if (isHost && localStreamRef.current) {
          void sendOfferToPeerRef.current(
            ev.fromUid,
            'opponent',
            localStreamRef.current,
            { force: Boolean(ev.forceOffer) }
          );
        }
        return;
      }

      if (ev.type === 'live:pk-relay-state' && ev.fromUid) {
        if (isHost) {
          if (ev.needFrame) {
            pkRelayConsumersRef.current.set(ev.fromUid, Date.now());
          } else {
            pkRelayConsumersRef.current.delete(ev.fromUid);
          }
          const nowMs = Date.now();
          pkRelayConsumersRef.current.forEach((ts, uid) => {
            if (nowMs - ts > 12_000) pkRelayConsumersRef.current.delete(uid);
          });
          setPkRelayActive(pkRelayConsumersRef.current.size > 0);
        }
        return;
      }

      if (ev.type === 'live:pk-frame' && ev.frameData) {
        if (
          !pkOpponentIsCoHostRef.current &&
          (!pkOpponentUidRef.current || ev.fromUid === pkOpponentUidRef.current)
        ) {
          lastRelayFrameAtRef.current = Date.now();
          if (!opponentVideoReadyRef.current) {
            setOpponentRelayFrame(ev.frameData);
          }
        }
        return;
      }

      if (ev.type === 'live:voice-effect' && typeof ev.effectId === 'string') {
        if (ev.fromUid === stream.hostId && !isHost) {
          setRemoteHostVoiceEffectId(getVoiceEffectById(ev.effectId).id);
        }
        return;
      }

      if (ev.type === 'live:guest-request' && ev.fromUid && isHost) {
        const reqUid = ev.fromUid;
        setGuestRequests((prev) => {
          if (prev.some((r) => r.uid === reqUid)) return prev;
          return [
            ...prev,
            {
              uid: reqUid,
              username: ev.username || 'istifadeci',
              avatarUrl: ev.avatarUrl || '',
              requestedAt: Date.now(),
            },
          ];
        });
        return;
      }

      if (ev.type === 'live:guest-decline') {
        setRequestedToJoin(false);
        return;
      }

      if (ev.type === 'live:cohost-changed') {
        const nextCoHost = ev.coHostUid ?? null;
        setCoHostUid(nextCoHost);
        if (!nextCoHost) {
          setCoHostRemoteStream(null);
          setRequestedToJoin(false);
        }
        return;
      }

      if (ev.type === 'live:ended') {
        if (ev.reason === 'moderation') {
          const untilText =
            ev.blockedUntilMs && ev.blockedUntilMs > Date.now()
              ? ` (${formatRemainingBlockTimeAz(ev.blockedUntilMs)} qalıb)`
              : '';
          setModerationEndedNotice(
            `Canlı yayım icazəsiz çılpaq/alt paltarı görüntüsü səbəbindən spam kimi dayandırıldı və canlı yayım açmaq 48 saatlıq bloklandı${untilText}.`
          );
          destroyVoiceProcessor();
          stopTracks(localStreamRef.current);
          stopTracks(coHostLocalStreamRef.current);
          closeAllPeerConnections();
        }
        setEndedSummaryOpen(true);
        return;
      }

      // Incoming offer from host, co-host, or PK opponent
      if (ev.type === 'live:offer' && ev.fromUid && ev.sdp) {
        const role: 'host' | 'cohost' | 'opponent' =
          ev.streamRole === 'opponent'
            ? 'opponent'
            : ev.streamRole === 'cohost'
              ? 'cohost'
              : 'host';
        const key = `${ev.fromUid}:${role}`;
        const offerPcId =
          typeof ev.pcId === 'string' && ev.pcId.trim()
            ? ev.pcId.trim()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        if (ev.pcId && inPcIdsRef.current.get(key) === offerPcId) {
          // Duplicate delivery of the same offer — ignore
          return;
        }
        const prevPc = inPcsRef.current.get(key);
        if (prevPc) {
          try {
            prevPc.close();
          } catch {
            // ignore
          }
        }
        const pc = new RTCPeerConnection(RTC_CONFIG);
        inPcsRef.current.set(key, pc);
        inPcIdsRef.current.set(key, offerPcId);
        pendingIceRef.current.delete(`in:${key}`);

        if (role === 'opponent') {
          setOpponentVideoReady(false);
        } else if (role === 'cohost') {
          setCoHostVideoReady(false);
        }

        const inboundTracks = new MediaStream();
        const pushRemoteStream = () => {
          if (inPcIdsRef.current.get(key) !== offerPcId) return;
          const nextStream = new MediaStream(inboundTracks.getTracks());
          if (role === 'host') {
            setHostRemoteStream(nextStream);
          } else if (role === 'opponent') {
            setOpponentRemoteStream(nextStream);
          } else {
            setCoHostRemoteStream(nextStream);
          }
        };

        pc.ontrack = (trackEv) => {
          if (inPcIdsRef.current.get(key) !== offerPcId) return;
          const addedTrack = trackEv.track;
          if (addedTrack && !inboundTracks.getTracks().some((t) => t.id === addedTrack.id)) {
            inboundTracks.addTrack(addedTrack);
            addedTrack.onunmute = () => {
              pushRemoteStream();
              if (role === 'opponent' && opponentVideoRef.current) {
                void opponentVideoRef.current.play().catch(() => {});
                if (opponentVideoRef.current.videoWidth > 0) {
                  setOpponentVideoReady(true);
                }
              } else if (role === 'cohost' && coHostVideoRef.current) {
                void coHostVideoRef.current.play().catch(() => {});
                if (coHostVideoRef.current.videoWidth > 0) {
                  setCoHostVideoReady(true);
                }
              }
            };
          }
          const source = trackEv.streams[0];
          if (source) {
            source.getTracks().forEach((t) => {
              if (!inboundTracks.getTracks().some((existing) => existing.id === t.id)) {
                inboundTracks.addTrack(t);
              }
            });
          }
          pushRemoteStream();
        };

        pc.oniceconnectionstatechange = () => {
          if (inPcIdsRef.current.get(key) !== offerPcId) return;
          if (pc.iceConnectionState === 'failed') {
            if (role === 'opponent') {
              setOpponentVideoReady(false);
              sendSignal({
                type: 'live:pk-request-stream',
                streamId: stream.id,
                opponentStreamId: pkOpponentStreamIdRef.current || undefined,
                targetUid: ev.fromUid,
                forceOffer: true,
              });
            } else if (role === 'host' && !isHost && currentUserRef.current) {
              sendSignal({
                type: 'live:join',
                streamId: stream.id,
                hostUid: stream.hostId,
                username: currentUserRef.current.username,
                avatarUrl: currentUserRef.current.avatarUrl,
                forceOffer: true,
              });
            }
          } else if (pc.iceConnectionState === 'disconnected') {
            if (role === 'opponent') {
              setOpponentVideoReady(false);
            }
          }
        };

        pc.onicecandidate = (iceEv) => {
          if (inPcIdsRef.current.get(key) !== offerPcId) return;
          if (iceEv.candidate) {
            sendSignal({
              type: 'live:ice',
              streamId: stream.id,
              targetUid: ev.fromUid,
              streamRole: role,
              pcId: offerPcId,
              direction: 'to-broadcaster',
              candidate: iceEv.candidate.toJSON(),
            });
          }
        };

        void (async () => {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(ev.sdp!));
            if (inPcIdsRef.current.get(key) !== offerPcId) return;
            const queued = pendingIceRef.current.get(`in:${key}`) || [];
            pendingIceRef.current.delete(`in:${key}`);
            for (const c of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
            const answer = await pc.createAnswer();
            if (inPcIdsRef.current.get(key) !== offerPcId) return;
            await pc.setLocalDescription(answer);
            sendSignal({
              type: 'live:answer',
              streamId: stream.id,
              targetUid: ev.fromUid,
              streamRole: role,
              pcId: offerPcId,
              sdp: answer,
            });
          } catch {
            // ignore offer handling error
          }
        })();
        return;
      }

      if (ev.type === 'live:answer' && ev.fromUid && ev.sdp) {
        const role: 'host' | 'cohost' | 'opponent' =
          ev.streamRole === 'opponent'
            ? 'opponent'
            : ev.streamRole === 'cohost'
              ? 'cohost'
              : 'host';
        const pcKey = `${ev.fromUid}:${role}`;
        if (ev.pcId && outPcIdsRef.current.get(pcKey) !== ev.pcId) {
          // Stale answer from a superseded offer — ignore
          return;
        }
        const pc = outPcsRef.current.get(pcKey);
        if (!pc) return;
        void (async () => {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(ev.sdp!));
            const queued = pendingIceRef.current.get(`out:${pcKey}`) || [];
            pendingIceRef.current.delete(`out:${pcKey}`);
            for (const c of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
          } catch {
            // ignore answer error
          }
        })();
        return;
      }

      if (ev.type === 'live:ice' && ev.fromUid && ev.candidate) {
        const role: 'host' | 'cohost' | 'opponent' =
          ev.streamRole === 'opponent'
            ? 'opponent'
            : ev.streamRole === 'cohost'
              ? 'cohost'
              : 'host';
        const direction =
          (ev as unknown as { direction?: string }).direction || '';
        if (direction === 'to-broadcaster') {
          const pcKey = `${ev.fromUid}:${role}`;
          if (ev.pcId && outPcIdsRef.current.get(pcKey) !== ev.pcId) return;
          const pc = outPcsRef.current.get(pcKey);
          if (pc && pc.remoteDescription) {
            void pc.addIceCandidate(new RTCIceCandidate(ev.candidate)).catch(() => {});
          } else {
            const k = `out:${pcKey}`;
            pendingIceRef.current.set(k, [
              ...(pendingIceRef.current.get(k) || []),
              ev.candidate,
            ]);
          }
        } else {
          const key = `${ev.fromUid}:${role}`;
          if (ev.pcId && inPcIdsRef.current.get(key) !== ev.pcId) return;
          const pc = inPcsRef.current.get(key);
          if (pc && pc.remoteDescription) {
            void pc.addIceCandidate(new RTCIceCandidate(ev.candidate)).catch(() => {});
          } else {
            const k = `in:${key}`;
            pendingIceRef.current.set(k, [
              ...(pendingIceRef.current.get(k) || []),
              ev.candidate,
            ]);
          }
        }
      }
    });

    return () => {
      setLiveListener(null);
      if (!isHost) {
        sendSignal({ type: 'live:leave', streamId: stream.id });
      }
    };
  }, [
    currentUser?.uid,
    isHost,
    sendSignal,
    setLiveListener,
    stream.hostId,
    stream.id,
  ]);

  // Re-announce live room membership automatically after transient WebSocket reconnect
  useEffect(() => {
    if (wsOpenSeq <= 0 || wsOpenSeq === prevWsSeqRef.current) return;
    prevWsSeqRef.current = wsOpenSeq;
    const activeUser = currentUserRef.current;
    if (!activeUser || endedSummaryOpenRef.current) return;
    if (isHost) {
      sendSignal({
        type: 'live:host-start',
        streamId: stream.id,
        faceEffectId,
        faceEffectIntensity,
        isPaused: hostPausedRef.current,
      });
    } else {
      sendSignal({
        type: 'live:join',
        streamId: stream.id,
        hostUid: stream.hostId,
        username: activeUser.username,
        avatarUrl: activeUser.avatarUrl,
      });
    }
  }, [wsOpenSeq, isHost, sendSignal, stream.hostId, stream.id]);

  // Auto-retry live:join on viewer side while host video stream hasn't arrived yet
  useEffect(() => {
    if (isHost || endedSummaryOpen || hostRemoteStream) {
      setHostConnectDelayed(false);
      return;
    }
    const delayedTimer = window.setTimeout(() => {
      setHostConnectDelayed(true);
    }, 6000);
    const retryInterval = window.setInterval(() => {
      const activeUser = currentUserRef.current;
      if (!activeUser) return;
      sendSignal({
        type: 'live:join',
        streamId: stream.id,
        hostUid: stream.hostId,
        username: activeUser.username,
        avatarUrl: activeUser.avatarUrl,
        forceOffer: true,
      });
    }, 5000);
    return () => {
      window.clearTimeout(delayedTimer);
      window.clearInterval(retryInterval);
    };
  }, [isHost, endedSummaryOpen, hostRemoteStream, sendSignal, stream.hostId, stream.id]);

  // If localStreamRef becomes ready after viewers already joined, send offers
  useEffect(() => {
    if (!isHost || !localMediaReady || !localStreamRef.current) return;
    roomViewers.forEach((v) => {
      const existingPc = outPcsRef.current.get(`${v.uid}:host`);
      const needsOffer =
        !existingPc ||
        existingPc.connectionState === 'failed' ||
        existingPc.connectionState === 'closed' ||
        existingPc.connectionState === 'disconnected';
      if (needsOffer) {
        void sendOfferToPeer(v.uid, 'host', localStreamRef.current, {
          force: Boolean(existingPc),
        });
      }
    });
  }, [isHost, localMediaReady, roomViewers, sendOfferToPeer]);

  // Subscribe to active / latest PK Battle for this live room
  useEffect(() => {
    const unsub = subscribeStreamPkBattle(liveDoc.id, (battle) => {
      setPkBattle(battle);
    });
    return unsub;
  }, [liveDoc.id]);

  // Establish / tear down two-way WebRTC video+audio stream with PK opponent host
  useEffect(() => {
    if (!isPkActive || !pkOpponentUid || pkOpponentIsCoHost) {
      setOpponentRemoteStream(null);
      setOpponentVideoReady(false);
      setOpponentRelayFrame(null);
      setOpponentConnectDelayed(false);
      setPkRelayActive(false);
      setOpponentMutedByHost(false);
      pkRelayConsumersRef.current.clear();
      Array.from(outPcsRef.current.keys()).forEach((k) => {
        if (k.endsWith(':opponent')) {
          try {
            outPcsRef.current.get(k)?.close();
          } catch {
            // ignore
          }
          outPcsRef.current.delete(k);
          outPcIdsRef.current.delete(k);
          outPcCreatedAtRef.current.delete(k);
          pendingIceRef.current.delete(`out:${k}`);
        }
      });
      Array.from(inPcsRef.current.keys()).forEach((k) => {
        if (k.endsWith(':opponent')) {
          try {
            inPcsRef.current.get(k)?.close();
          } catch {
            // ignore
          }
          inPcsRef.current.delete(k);
          inPcIdsRef.current.delete(k);
          pendingIceRef.current.delete(`in:${k}`);
        }
      });
      return;
    }

    const requestOpponent = (forceOffer: boolean) => {
      sendSignal({
        type: 'live:pk-request-stream',
        streamId: liveDoc.id,
        opponentStreamId: pkOpponentStreamId || undefined,
        targetUid: pkOpponentUid,
        ...(forceOffer ? { forceOffer: true } : {}),
      });
    };

    if (isHost && localMediaReady && localStreamRef.current) {
      void sendOfferToPeer(pkOpponentUid, 'opponent', localStreamRef.current);
      requestOpponent(false);
      if (!opponentVideoReady && !endedSummaryOpen) {
        const retryTimer = window.setInterval(() => {
          if (localStreamRef.current) {
            void sendOfferToPeer(pkOpponentUid, 'opponent', localStreamRef.current, {
              force: false,
            });
          }
          requestOpponent(true);
        }, 5000);
        return () => window.clearInterval(retryTimer);
      }
      return;
    }

    if (!isHost && currentUser && currentUser.uid !== pkOpponentUid) {
      requestOpponent(false);
      if (!opponentVideoReady && !endedSummaryOpen) {
        const retryTimer = window.setInterval(() => {
          requestOpponent(true);
        }, 4500);
        return () => window.clearInterval(retryTimer);
      }
    }
  }, [
    isPkActive,
    pkOpponentUid,
    pkOpponentStreamId,
    pkOpponentIsCoHost,
    isHost,
    localMediaReady,
    opponentVideoReady,
    endedSummaryOpen,
    currentUser?.uid,
    liveDoc.id,
    wsOpenSeq,
    sendOfferToPeer,
    sendSignal,
  ]);

  // Automatic WebSocket live camera relay fallback when mobile 4G CGNAT blocks WebRTC video
  useEffect(() => {
    if (!isPkActive || !pkOpponentUid || pkOpponentIsCoHost || endedSummaryOpen) {
      setOpponentConnectDelayed(false);
      return;
    }
    if (opponentVideoReady) {
      setOpponentConnectDelayed(false);
      setOpponentRelayFrame(null);
      sendSignal({
        type: 'live:pk-relay-state',
        streamId: liveDoc.id,
        opponentStreamId: pkOpponentStreamId || undefined,
        targetUid: pkOpponentUid,
        needFrame: false,
      });
      return;
    }
    if (!isHost && currentUser?.uid === pkOpponentUid) return;

    const sendNeed = () => {
      sendSignal({
        type: 'live:pk-relay-state',
        streamId: liveDoc.id,
        opponentStreamId: pkOpponentStreamId || undefined,
        targetUid: pkOpponentUid,
        needFrame: true,
      });
    };
    const startRelayTimer = window.setTimeout(sendNeed, 2200);
    const delayedTimer = window.setTimeout(() => setOpponentConnectDelayed(true), 5500);
    const keepaliveTimer = window.setInterval(() => {
      sendNeed();
      if (Date.now() - lastRelayFrameAtRef.current > 4500) {
        setOpponentRelayFrame(null);
      }
    }, 4500);

    return () => {
      window.clearTimeout(startRelayTimer);
      window.clearTimeout(delayedTimer);
      window.clearInterval(keepaliveTimer);
    };
  }, [
    isPkActive,
    pkOpponentUid,
    pkOpponentStreamId,
    pkOpponentIsCoHost,
    opponentVideoReady,
    endedSummaryOpen,
    isHost,
    currentUser?.uid,
    liveDoc.id,
    sendSignal,
  ]);

  // Host side: stream lightweight live JPEG frames over /ws ONLY while opponent/viewers need fallback
  useEffect(() => {
    if (
      !isHost ||
      !isPkActive ||
      !pkOpponentUid ||
      pkOpponentIsCoHost ||
      !pkRelayActive ||
      !localMediaReady ||
      cameraOff ||
      hostPaused ||
      endedSummaryOpen
    ) {
      return;
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sendFrame = () => {
      const nowMs = Date.now();
      pkRelayConsumersRef.current.forEach((ts, uid) => {
        if (nowMs - ts > 12_000) pkRelayConsumersRef.current.delete(uid);
      });
      if (pkRelayConsumersRef.current.size === 0) {
        setPkRelayActive(false);
        return;
      }
      const vid = hostVideoRef.current;
      if (!vid || vid.videoWidth < 2 || vid.videoHeight < 2) return;
      const targetW = 320;
      const targetH = Math.max(
        180,
        Math.min(560, Math.round((vid.videoHeight / vid.videoWidth) * targetW))
      );
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      try {
        ctx.drawImage(vid, 0, 0, targetW, targetH);
        const frameData = canvas.toDataURL('image/jpeg', 0.52);
        if (frameData.length <= 88_000) {
          sendSignal({
            type: 'live:pk-frame',
            streamId: liveDoc.id,
            opponentStreamId: pkOpponentStreamId || undefined,
            targetUid: pkOpponentUid,
            frameData,
          });
        }
      } catch {
        // ignore transient frame capture error
      }
    };

    sendFrame();
    const timer = window.setInterval(sendFrame, 165);
    return () => window.clearInterval(timer);
  }, [
    isHost,
    isPkActive,
    pkOpponentUid,
    pkOpponentStreamId,
    pkOpponentIsCoHost,
    pkRelayActive,
    localMediaReady,
    cameraOff,
    hostPaused,
    endedSummaryOpen,
    liveDoc.id,
    sendSignal,
  ]);

  // Reset opponent mute states whenever a new PK battle starts so viewers always hear audio
  useEffect(() => {
    if (!pkBattle || pkBattle.status !== 'active') return;
    setOpponentMuted(false);
    setOpponentMutedByHost(false);
  }, [pkBattle?.id, pkBattle?.status]);

  // Host heartbeat so active live rooms remain fresh in Discover (and crashed streams drop out quickly)
  useEffect(() => {
    if (!isHost || endedSummaryOpen || liveDoc.status === 'ended') return;
    const hb = window.setInterval(() => {
      if (hostEndedRef.current || endedSummaryOpenRef.current) return;
      void updateLiveStreamControls(streamIdRef.current, {}).catch(() => {});
    }, 60_000);
    return () => window.clearInterval(hb);
  }, [isHost, endedSummaryOpen, liveDoc.status]);

  // Immediately inform parent/Discover whenever liveDoc flips to ended
  useEffect(() => {
    if (liveDoc.status === 'ended') {
      onLiveEndedRef.current?.(liveDoc.id);
    }
  }, [liveDoc.id, liveDoc.status]);

  // Resolve the PK side belonging to the live room currently being watched (TikTok rule: each room scores for its own host)
  const resolveRoomPkSide = useCallback(
    (battle: LivePkBattle | null, uid?: string): LivePkSide => {
      if (!battle) return 'host';
      if (battle.opponentStreamId) {
        return battle.streamId === liveDoc.id ? 'host' : 'opponent';
      }
      if (uid && uid === battle.hostUid) return 'host';
      if (uid && uid === battle.opponentUid) return 'opponent';
      return selectedPkSide;
    },
    [liveDoc.id, selectedPkSide]
  );

  // Auto-select the current live room's own host side whenever a PK battle starts/switches
  useEffect(() => {
    if (!pkBattle) return;
    if (pkBattle.opponentStreamId) {
      setSelectedPkSide(pkBattle.streamId === liveDoc.id ? 'host' : 'opponent');
      return;
    }
    if (isHost) {
      setSelectedPkSide('host');
    } else if (currentUser && currentUser.uid === pkBattle.opponentUid) {
      setSelectedPkSide('opponent');
    } else {
      setSelectedPkSide('host');
    }
  }, [pkBattle?.id, pkBattle?.streamId, pkBattle?.opponentStreamId, liveDoc.id, isHost, currentUser]);

  // Live Host Camera Auto-Moderation (nudity / intimate / underwear detection)
  useEffect(() => {
    if (
      !isHost ||
      endedSummaryOpen ||
      !localMediaReady ||
      cameraOff ||
      liveDoc.status === 'ended'
    ) {
      return;
    }

    let cancelled = false;
    let scanning = false;

    const runLiveSafetyScan = async () => {
      if (cancelled || scanning || moderationTriggeredRef.current) return;
      const frame = captureLiveVideoFrameBase64(hostVideoRef.current);
      if (!frame) return;
      scanning = true;
      try {
        const res = await scanFramesForViolation({
          frames: [frame],
          context: 'live',
          streamId: liveDoc.id,
        });
        if (cancelled || moderationTriggeredRef.current) return;
        if (res.flagged) {
          moderationTriggeredRef.current = true;
          if (
            replayRecorderRef.current &&
            replayRecorderRef.current.state !== 'inactive'
          ) {
            try {
              replayRecorderRef.current.onstop = null;
              replayRecorderRef.current.stop();
            } catch {
              // ignore
            }
          }
          replayChunksRef.current = [];
          setRecordedReplayFile(null);

          hostEndedRef.current = true;
          sendSignal({ type: 'live:host-stop', streamId: liveDoc.id });
          onLiveEndedRef.current?.(liveDoc.id);
          endLiveStreamKeepalive(liveDoc.id, {
            idToken: hostIdTokenRef.current,
            peakViewersCount: Math.max(
              peakViewersRef.current,
              roomViewersRef.current.length
            ),
          });
          destroyVoiceProcessor();
          stopTracks(localStreamRef.current);
          stopTracks(coHostLocalStreamRef.current);
          closeAllPeerConnections();
          await endLiveStream(liveDoc.id, {
            peakViewersCount: Math.max(
              peakViewersRef.current,
              roomViewersRef.current.length
            ),
          }).catch(() => {});

          const outcome = await onModerationViolation?.(
            'live',
            res.reasonAz,
            liveDoc.id
          );
          const extra5Day =
            outcome && outcome.accountBlockedUntilMs > Date.now()
              ? ' 1 həftədə 3-cü xəbərdarlıq olduğu üçün səhifəniz 5 günlük bloklandı!'
              : outcome
                ? ` (Həftəlik xəbərdarlıq: ${outcome.warningsInWeek}/3)`
                : '';
          setModerationEndedNotice(
            `Spam və qayda pozuntusu: ${res.reasonAz} Canlı yayım açmağınız 48 saatlıq bloklandı.${extra5Day}`
          );
          setEndedSummaryOpen(true);
        }
      } finally {
        scanning = false;
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runLiveSafetyScan();
    }, 3500);
    const intervalId = window.setInterval(() => {
      void runLiveSafetyScan();
    }, 14000);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [
    cameraOff,
    closeAllPeerConnections,
    destroyVoiceProcessor,
    endedSummaryOpen,
    isHost,
    liveDoc.id,
    liveDoc.status,
    localMediaReady,
    onModerationViolation,
    sendSignal,
  ]);

  // Cleanup everything on unmount
  useEffect(() => {
    const timers = reactionTimersRef.current;
    const comboTimers = comboTimersRef.current;
    return () => {
      if (heartFlushTimerRef.current) {
        window.clearTimeout(heartFlushTimerRef.current);
      }
      if (tapFlushTimerRef.current) {
        window.clearTimeout(tapFlushTimerRef.current);
      }
      if (pkTapFlushTimerRef.current) {
        window.clearTimeout(pkTapFlushTimerRef.current);
      }
      if (heroBurstTimerRef.current) {
        window.clearTimeout(heroBurstTimerRef.current);
      }
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
      comboTimers.forEach((t) => window.clearTimeout(t));
      comboTimers.clear();
      if (replayRecorderRef.current && replayRecorderRef.current.state !== 'inactive') {
        try {
          replayRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      destroyVoiceProcessor();
      stopTracks(localStreamRef.current);
      stopTracks(coHostLocalStreamRef.current);
      closeAllPeerConnections();
    };
  }, [closeAllPeerConnections, destroyVoiceProcessor]);

  const handleToggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    if (voiceProcessorRef.current) {
      voiceProcessorRef.current.setMuted(next);
    }
    if (rawAudioTrackRef.current) {
      rawAudioTrackRef.current.enabled = !next;
    }
    const active = isHost ? localStreamRef.current : coHostLocalStreamRef.current;
    active?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const handleToggleCam = () => {
    const next = !cameraOff;
    setCameraOff(next);
    const active = isHost ? localStreamRef.current : coHostLocalStreamRef.current;
    active?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const handleFlipCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    const currentStream = isHost ? localStreamRef.current : coHostLocalStreamRef.current;
    if (!currentStream) return;
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      });
      const newTrack = fresh.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTrack = currentStream.getVideoTracks()[0];
      if (oldTrack) {
        currentStream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      currentStream.addTrack(newTrack);
      newTrack.enabled = !cameraOff;
      outPcsRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          void sender.replaceTrack(newTrack).catch(() => {});
        }
      });
      const vid = isHost ? hostVideoRef.current : coHostVideoRef.current;
      if (vid) {
        vid.srcObject = currentStream;
        void vid.play().catch(() => {});
      }
    } catch {
      setMediaNotice('Arxa/ön kamera dəyişdirilə bilmədi.');
    }
  };

  const handleCycleFilter = () => {
    const idx = FILTER_PRESETS.findIndex((f) => f.name === filterName);
    const next = FILTER_PRESETS[(idx + 1) % FILTER_PRESETS.length].name;
    setFilterName(next);
    if (isHost) {
      void updateLiveStreamControls(liveDoc.id, { filterName: next }).catch(() => {});
    }
  };

  const handleSendHeart = () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    spawnFloatingHeart();
    setLocalHeartsDelta((n) => n + 1);
    setScreenTapsCount((n) => n + 1);
    sendSignal({ type: 'live:heart', streamId: liveDoc.id, color: 'rose' });
    sendSignal({ type: 'live:tap', streamId: liveDoc.id, delta: 1, xPct: 86, yPct: 78 });
    heartBufferRef.current += 1;
    tapBufferRef.current += 1;
    if (pkBattle && pkBattle.status === 'active') {
      const grantedPkPt = consumePkTapPointsForUser(pkBattle.id, currentUser.uid, 1);
      const tapSide: LivePkSide = resolveRoomPkSide(pkBattle, currentUser.uid);
      if (
        pkTapTargetRef.current &&
        (pkTapTargetRef.current.battleId !== pkBattle.id ||
          pkTapTargetRef.current.side !== tapSide) &&
        pkTapBufferRef.current > 0
      ) {
        const prevTarget = pkTapTargetRef.current;
        const prevTaps = pkTapBufferRef.current;
        const prevScore = pkScoreBufferRef.current;
        pkTapBufferRef.current = 0;
        pkScoreBufferRef.current = 0;
        if (pkTapFlushTimerRef.current) {
          window.clearTimeout(pkTapFlushTimerRef.current);
          pkTapFlushTimerRef.current = null;
        }
        void recordPkBattleTapPoints({
          battleId: prevTarget.battleId,
          side: prevTarget.side,
          taps: prevTaps,
          scorePoints: prevScore,
          sourceStreamId: liveDoc.id,
          actorUid: currentUser.uid,
        });
      }
      pkTapTargetRef.current = { battleId: pkBattle.id, side: tapSide };
      pkTapBufferRef.current += 1;
      pkScoreBufferRef.current += grantedPkPt;
      if (!pkTapFlushTimerRef.current) {
        const battleId = pkBattle.id;
        const streamIdAtTap = liveDoc.id;
        const actorUidAtTap = currentUser.uid;
        pkTapFlushTimerRef.current = window.setTimeout(() => {
          const pkDelta = pkTapBufferRef.current;
          const pkScoreDelta = pkScoreBufferRef.current;
          const targetSide = pkTapTargetRef.current?.side ?? tapSide;
          pkTapBufferRef.current = 0;
          pkScoreBufferRef.current = 0;
          pkTapTargetRef.current = null;
          pkTapFlushTimerRef.current = null;
          if (pkDelta > 0) {
            // Only each user's first 5 taps credit PK score; all taps count in screen/PK taps (never VA balance)
            void recordPkBattleTapPoints({
              battleId,
              side: targetSide,
              taps: pkDelta,
              scorePoints: pkScoreDelta,
              sourceStreamId: streamIdAtTap,
              actorUid: actorUidAtTap,
            });
          }
        }, 950);
      }
    }
    if (!heartFlushTimerRef.current) {
      heartFlushTimerRef.current = window.setTimeout(() => {
        const heartDelta = heartBufferRef.current;
        const tapDelta = tapBufferRef.current;
        heartBufferRef.current = 0;
        tapBufferRef.current = 0;
        heartFlushTimerRef.current = null;
        if (tapDelta > 0) {
          void incrementLiveTaps(liveDoc.id, tapDelta, heartDelta);
        } else if (heartDelta > 0) {
          void incrementLiveLikes(liveDoc.id, heartDelta);
        }
      }, 900);
    }
  };

  const handleSendEmoji = (emoji: string, giftId?: string) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const preset = getLiveEmojiPreset(emoji, liveGifts, giftId);
    const tapPoints = getLiveEmojiTapPoints(emoji, liveGifts, giftId);
    const vaCost = getLiveEmojiVaCost(emoji, liveGifts, giftId);
    const activePk = pkBattle && pkBattle.status === 'active' ? pkBattle : null;

    // Determine PK side and gift recipient (each live room defaults to its own host)
    const targetSide: LivePkSide = activePk
      ? activePk.opponentStreamId
        ? activePk.streamId === liveDoc.id
          ? 'host'
          : 'opponent'
        : currentUser.uid === activePk.hostUid
          ? 'host'
          : currentUser.uid === activePk.opponentUid
            ? 'opponent'
            : selectedPkSide
      : 'host';

    const targetHostUid = activePk
      ? targetSide === 'opponent'
        ? activePk.opponentUid
        : activePk.hostUid
      : liveDoc.hostId;
    const targetStreamId = activePk
      ? targetSide === 'opponent'
        ? activePk.opponentStreamId || undefined
        : activePk.streamId
      : undefined;

    // Block self-gifting completely during an active PK battle
    if (activePk && currentUser.uid === targetHostUid) {
      setMediaNotice('PK zamanı öz-özünüzə hədiyyə ata bilməzsiniz.');
      window.setTimeout(() => setMediaNotice(''), 3000);
      return;
    }

    // Viewers (and anyone gifting the rival) pay VA coins transferred atomically to recipient's real VA wallet
    const shouldPayVa = vaCost > 0 && currentUser.uid !== targetHostUid;
    if (shouldPayVa) {
      const currentBal = vaWallet?.balance ?? 0;
      if (currentBal < vaCost) {
        const msg = `${emoji} ${preset.label} göndərmək üçün ${vaCost} VA lazımdır (balansınız: ${currentBal} VA).`;
        setMediaNotice(msg);
        window.setTimeout(() => setMediaNotice(''), 3000);
        onOpenVaWallet?.(msg, vaCost, 'buy');
        return;
      }

      void sendLiveVaGift({
        streamId: liveDoc.id,
        targetStreamId,
        sender: currentUser,
        hostUid: targetHostUid,
        emoji,
        label: preset.label,
        cost: vaCost,
      }).then(() => {
        triggerVaCreditFeedback(`+${vaCost.toLocaleString('az-AZ')} VA canlı hesaba əlavə olundu`, vaCost);
      }).catch((err) => {
        const errMsg = err instanceof Error ? err.message : '';
        if (errMsg.startsWith('INSUFFICIENT_VA:')) {
          const [, needStr, balStr] = errMsg.split(':');
          const msg = `${emoji} ${preset.label} üçün ${needStr} VA lazımdır (balans: ${balStr} VA).`;
          onOpenVaWallet?.(msg, Number(needStr) || vaCost, 'buy');
        } else {
          setMediaNotice(errMsg || 'Hədiyyə göndərilmədi.');
          window.setTimeout(() => setMediaNotice(''), 3000);
        }
      });
    } else if (vaCost > 0 && currentUser.uid === targetHostUid) {
      setMediaNotice('Öz yayımında pulsuz sınaqdır — real VA yalnız izləyicilər atanda Atılan VA və Balansa əlavə olunur.');
      window.setTimeout(() => setMediaNotice(''), 3200);
    }

    // Update live PK battle points & trigger power-up effects in real time
    if (activePk) {
      void recordPkBattleGiftPoints({
        battleId: activePk.id,
        side: targetSide,
        basePoints: tapPoints,
        vaCost: shouldPayVa ? vaCost : 0,
        powerUp: preset.powerUp || 'none',
        sender: {
          uid: currentUser.uid,
          username: currentUser.username,
          avatarUrl: currentUser.avatarUrl,
        },
      }).then((res) => {
        sendSignal({
          type: 'live:pk-event',
          streamId: liveDoc.id,
          opponentStreamId: activePk.opponentStreamId || undefined,
          pkAction: preset.powerUp && preset.powerUp !== 'none' ? 'powerup' : 'score',
          battleId: activePk.id,
          side: targetSide,
          points: res.appliedPoints || tapPoints,
          multiplier: res.multiplier,
          powerUp: preset.powerUp || 'none',
        });
      });
    }

    const now = Date.now();
    const key = `${currentUser.uid}:${preset.id || emoji}`;
    const prev = emojiComboRef.current.get(key);
    const nextCombo = prev && now - prev.lastAt < 3000 ? prev.count + 1 : 1;
    emojiComboRef.current.set(key, { count: nextCombo, lastAt: now });

    // Gifted emojis/VA do NOT increment screenTapsCount — screen taps are tracked strictly separately.

    const resolvedGiftMediaUrl = preset.mediaUrl || preset.iconUrl || undefined;
    spawnEmojiReaction({
      emoji,
      giftId: preset.id,
      label: preset.label,
      mediaUrl: resolvedGiftMediaUrl,
      animation: preset.animation,
      powerUp: preset.powerUp,
      senderUid: currentUser.uid,
      username: currentUser.username,
      avatarUrl: currentUser.avatarUrl,
      combo: nextCombo,
      tapPoints,
      vaCost: shouldPayVa ? vaCost : 0,
      isSpecial: Boolean(preset.isSpecial),
    });

    sendSignal({
      type: 'live:emoji',
      streamId: liveDoc.id,
      emoji,
      giftId: preset.id,
      label: preset.label,
      mediaUrl: resolvedGiftMediaUrl,
      animation: preset.animation,
      powerUp: preset.powerUp,
      vaCost: shouldPayVa ? vaCost : 0,
      side: activePk ? targetSide : undefined,
      tapPoints,
      username: currentUser.username,
      avatarUrl: currentUser.avatarUrl,
      combo: nextCombo,
      isSpecial: Boolean(preset.isSpecial),
    });
  };

  const handleStartPkBattle = async (params: {
    opponentUid: string;
    opponentUsername: string;
    opponentAvatarUrl: string;
    opponentStreamId?: string;
    durationSec: number;
  }) => {
    if (!isHost || !currentUser) return;
    const created = await createLivePkBattle({
      streamId: liveDoc.id,
      opponentStreamId: params.opponentStreamId,
      hostUid: currentUser.uid,
      hostUsername: currentUser.username,
      hostAvatarUrl: currentUser.avatarUrl,
      opponentUid: params.opponentUid,
      opponentUsername: params.opponentUsername,
      opponentAvatarUrl: params.opponentAvatarUrl,
      durationSec: params.durationSec,
    });
    setPkBattle(created);
    setPkStartModalOpen(false);
    sendSignal({
      type: 'live:pk-event',
      streamId: liveDoc.id,
      opponentStreamId: params.opponentStreamId || undefined,
      pkAction: 'start',
      battleId: created.id,
    });
  };

  const handleActivatePkPowerUp = async (
    powerUp: LiveGiftPowerUp,
    sideOverride?: LivePkSide
  ) => {
    if (!pkBattle || pkBattle.status !== 'active' || powerUp === 'none') return;
    const side: LivePkSide = sideOverride ?? resolveRoomPkSide(pkBattle, currentUser?.uid);
    await activatePkPowerUp({
      battleId: pkBattle.id,
      side,
      powerUp,
      sourceStreamId: liveDoc.id,
      actorUid: currentUser?.uid,
    });
    sendSignal({
      type: 'live:pk-event',
      streamId: liveDoc.id,
      opponentStreamId: pkBattle.opponentStreamId || undefined,
      pkAction: 'powerup',
      battleId: pkBattle.id,
      side,
      powerUp,
    });
  };

  const handleEndPkBattle = async () => {
    if (!pkBattle || pkBattle.status !== 'active') return;
    await endLivePkBattle(
      pkBattle.id,
      pkBattle.hostScore,
      pkBattle.opponentScore
    );
    sendSignal({
      type: 'live:pk-event',
      streamId: liveDoc.id,
      opponentStreamId: pkBattle.opponentStreamId || undefined,
      pkAction: 'end',
      battleId: pkBattle.id,
    });
  };

  const handleToggleOpponentMuteLocal = () => {
    setOpponentMuted((prev) => {
      const next = !prev;
      const vid = pkOpponentIsCoHost ? coHostVideoRef.current : opponentVideoRef.current;
      if (vid) {
        vid.muted = next || opponentMutedByHost;
        if (!next && !opponentMutedByHost) {
          void vid.play().catch(() => {});
        }
      }
      if (!next && opponentMutedByHost) {
        setOpponentMutedByHost(false);
      }
      return next;
    });
  };

  const handleToggleOpponentRoomMute = () => {
    if (!isHost) {
      handleToggleOpponentMuteLocal();
      return;
    }
    const nextMuted = !(opponentMuted || opponentMutedByHost);
    setOpponentMuted(nextMuted);
    setOpponentMutedByHost(nextMuted);
    const vid = pkOpponentIsCoHost ? coHostVideoRef.current : opponentVideoRef.current;
    if (vid) {
      vid.muted = nextMuted;
      if (!nextMuted) {
        void vid.play().catch(() => {});
      }
    }
    sendSignal({
      type: 'live:pk-event',
      streamId: liveDoc.id,
      opponentStreamId: pkBattle?.opponentStreamId || undefined,
      pkAction: nextMuted ? 'mute' : 'unmute',
      battleId: pkBattle?.id,
      muted: nextMuted,
    });
    setMediaNotice(
      nextMuted ? `🔇 @${pkOpponentUsername} səssizə qoyuldu` : `🔊 @${pkOpponentUsername} səsi açıldı`
    );
    window.setTimeout(() => setMediaNotice(''), 2000);
  };

  const handleSaveBanner = async (nextBanner: LiveBanner | null) => {
    if (!isHost) return;
    await updateLiveStreamControls(liveDoc.id, { banner: nextBanner });
    setLiveDoc((prev) => ({ ...prev, banner: nextBanner }));
  };

  const applyVoiceEffect = async (
    nextId: VoiceEffectId,
    nextIntensity = voiceIntensity,
    nextMonitor = voiceMonitor
  ) => {
    setVoiceEffectId(nextId);
    setVoiceIntensity(nextIntensity);
    setVoiceMonitor(nextMonitor);
    setMediaNotice('');

    const activeStream = isHost ? localStreamRef.current : coHostLocalStreamRef.current;
    const rawTrack = rawAudioTrackRef.current || activeStream?.getAudioTracks()[0] || null;
    if (!rawTrack || rawTrack.readyState !== 'live') {
      if (nextId !== 'normal') {
        setMediaNotice('Səs effektləri üçün mikrofon aktiv olmalıdır.');
      }
      return;
    }
    if (!rawAudioTrackRef.current) {
      rawAudioTrackRef.current = rawTrack;
    }

    if (nextId === 'normal') {
      if (voiceProcessorRef.current) {
        await voiceProcessorRef.current.setEffect('normal', nextIntensity);
        voiceProcessorRef.current.setMonitor(false);
      }
      rawTrack.enabled = !micMutedRef.current;
      replaceOutgoingAudioTrack(rawTrack);
      sendSignal({
        type: 'live:voice-effect',
        streamId: liveDoc.id,
        effectId: 'normal',
      });
      return;
    }

    try {
      let proc = voiceProcessorRef.current;
      if (!proc) {
        proc = new LiveVoiceProcessor(rawTrack);
        voiceProcessorRef.current = proc;
      }
      const processedTrack = await proc.init();
      proc.setMuted(micMutedRef.current);
      proc.setMonitor(nextMonitor);
      await proc.setEffect(nextId, nextIntensity);
      if (processedTrack && processedTrack.readyState === 'live') {
        replaceOutgoingAudioTrack(processedTrack);
      }
      sendSignal({
        type: 'live:voice-effect',
        streamId: liveDoc.id,
        effectId: nextId,
      });
    } catch {
      setMediaNotice('Səs effekti tətbiq edilə bilmədi.');
    }
  };

  const handleVoiceIntensityChange = (val: number) => {
    setVoiceIntensity(val);
    if (voiceProcessorRef.current) {
      voiceProcessorRef.current.setIntensity(val);
    }
  };

  const handleVoiceMonitorToggle = (enabled: boolean) => {
    setVoiceMonitor(enabled);
    if (voiceProcessorRef.current) {
      voiceProcessorRef.current.setMonitor(enabled);
    }
  };

  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (endedSummaryOpen) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct =
      rect.width > 0
        ? Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / rect.width) * 100)))
        : 50;
    const yPct =
      rect.height > 0
        ? Math.max(12, Math.min(84, Math.round(((e.clientY - rect.top) / rect.height) * 100)))
        : 55;

    const grantedPkPt =
      pkBattle && pkBattle.status === 'active'
        ? consumePkTapPointsForUser(pkBattle.id, currentUser.uid, 1)
        : 0;
    const tapLabel =
      pkBattle && pkBattle.status === 'active'
        ? grantedPkPt > 0
          ? '+1 xal'
          : 'tık'
        : undefined;
    spawnTapBurst(xPct, yPct, tapLabel);
    tapHeartCycleRef.current += 1;
    if (tapHeartCycleRef.current % 3 === 0) {
      spawnFloatingHeart();
    }
    setScreenTapsCount((n) => n + 1);
    sendSignal({
      type: 'live:tap',
      streamId: liveDoc.id,
      delta: 1,
      xPct,
      yPct,
    });

    tapBufferRef.current += 1;
    if (!tapFlushTimerRef.current) {
      tapFlushTimerRef.current = window.setTimeout(() => {
        const delta = tapBufferRef.current;
        tapBufferRef.current = 0;
        tapFlushTimerRef.current = null;
        if (delta > 0) {
          void incrementLiveTaps(liveDoc.id, delta, 0);
        }
      }, 950);
    }
    if (pkBattle && pkBattle.status === 'active') {
      const tapSide: LivePkSide = resolveRoomPkSide(pkBattle, currentUser.uid);
      if (
        pkTapTargetRef.current &&
        (pkTapTargetRef.current.battleId !== pkBattle.id ||
          pkTapTargetRef.current.side !== tapSide) &&
        pkTapBufferRef.current > 0
      ) {
        const prevTarget = pkTapTargetRef.current;
        const prevTaps = pkTapBufferRef.current;
        const prevScore = pkScoreBufferRef.current;
        pkTapBufferRef.current = 0;
        pkScoreBufferRef.current = 0;
        if (pkTapFlushTimerRef.current) {
          window.clearTimeout(pkTapFlushTimerRef.current);
          pkTapFlushTimerRef.current = null;
        }
        void recordPkBattleTapPoints({
          battleId: prevTarget.battleId,
          side: prevTarget.side,
          taps: prevTaps,
          scorePoints: prevScore,
          sourceStreamId: liveDoc.id,
          actorUid: currentUser.uid,
        });
      }
      pkTapTargetRef.current = { battleId: pkBattle.id, side: tapSide };
      pkTapBufferRef.current += 1;
      pkScoreBufferRef.current += grantedPkPt;
      if (!pkTapFlushTimerRef.current) {
        const battleId = pkBattle.id;
        const streamIdAtTap = liveDoc.id;
        const actorUidAtTap = currentUser.uid;
        pkTapFlushTimerRef.current = window.setTimeout(() => {
          const pkDelta = pkTapBufferRef.current;
          const pkScoreDelta = pkScoreBufferRef.current;
          const targetSide = pkTapTargetRef.current?.side ?? tapSide;
          pkTapBufferRef.current = 0;
          pkScoreBufferRef.current = 0;
          pkTapTargetRef.current = null;
          pkTapFlushTimerRef.current = null;
          if (pkDelta > 0) {
            // Only each user's first 5 taps credit PK score; all taps count in screen/PK taps (never VA balance)
            void recordPkBattleTapPoints({
              battleId,
              side: targetSide,
              taps: pkDelta,
              scorePoints: pkScoreDelta,
              sourceStreamId: streamIdAtTap,
              actorUid: actorUidAtTap,
            });
          }
        }, 950);
      }
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!commentInput.trim() || sendingComment) return;
    if (liveDoc.commentsDisabled && !isHost) return;
    const text = commentInput.trim();
    setCommentInput('');
    setSendingComment(true);
    try {
      await sendLiveComment(liveDoc.id, currentUser, text, 'comment');
    } catch {
      setCommentInput(text);
    } finally {
      setSendingComment(false);
    }
  };

  const handlePinComment = async (c: LiveComment) => {
    if (!isHost) return;
    const isSame =
      liveDoc.pinnedCommentText === c.text &&
      liveDoc.pinnedCommentAuthor === c.authorUsername;
    await updateLiveStreamControls(liveDoc.id, {
      pinnedCommentText: isSame ? '' : c.text,
      pinnedCommentAuthor: isSame ? '' : c.authorUsername,
    }).catch(() => {});
    setSelectedCommentId(null);
  };

  const handleAcceptGuest = async (req: LiveGuestRequest) => {
    if (!isHost) return;
    sendSignal({
      type: 'live:guest-accept',
      streamId: liveDoc.id,
      targetUid: req.uid,
      username: req.username,
      avatarUrl: req.avatarUrl,
    });
    setCoHostUid(req.uid);
    setGuestRequests((prev) => prev.filter((r) => r.uid !== req.uid));
    setRequestsSheetOpen(false);
    await updateLiveStreamControls(liveDoc.id, {
      coHostId: req.uid,
      coHostUsername: req.username,
      coHostAvatarUrl: req.avatarUrl,
    }).catch(() => {});
  };

  const handleRemoveCoHost = async () => {
    if (!isHost && !isCoHost) return;
    sendSignal({ type: 'live:guest-remove', streamId: liveDoc.id });
    setCoHostUid(null);
    setCoHostRemoteStream(null);
    if (isHost) {
      await updateLiveStreamControls(liveDoc.id, {
        coHostId: '',
        coHostUsername: '',
        coHostAvatarUrl: '',
      }).catch(() => {});
    }
  };

  const handleEndLiveHost = async () => {
    setEndingConfirmOpen(false);
    hostEndedRef.current = true;
    const replay = await stopReplayRecorder();
    if (replay && replay.size > 1000) {
      setRecordedReplayFile(replay);
    }
    const peak = Math.max(peakViewersRef.current, roomViewers.length);
    sendSignal({ type: 'live:host-stop', streamId: liveDoc.id });
    onLiveEndedRef.current?.(liveDoc.id);
    endLiveStreamKeepalive(liveDoc.id, {
      idToken: hostIdTokenRef.current,
      peakViewersCount: peak,
    });
    destroyVoiceProcessor();
    stopTracks(localStreamRef.current);
    stopTracks(coHostLocalStreamRef.current);
    closeAllPeerConnections();
    await endLiveStream(liveDoc.id, {
      peakViewersCount: peak,
    }).catch(() => {});
    setEndedSummaryOpen(true);
  };

  const handleDownloadReplay = async () => {
    if (!recordedReplayFile || downloadingReplay) return;
    setDownloadingReplay(true);
    setReplayFeedback('Video loqo və @istifadəçi adı ilə hazırlanır...');
    try {
      const result = await downloadWatermarkedBlob(
        recordedReplayFile,
        liveDoc.hostUsername || 'vipaura',
        'VipAura-LIVE'
      );
      setReplayFeedback(
        result.watermarked
          ? 'Video VipAura loqosu və @istifadəçi adı ilə yükləndi!'
          : 'Video yüklənməyə başladı!'
      );
    } catch {
      setReplayFeedback('Video yüklənərkən xəta baş verdi.');
    } finally {
      setDownloadingReplay(false);
    }
  };

  const handleShareReplay = async (target: 'story' | 'reels') => {
    if (!recordedReplayFile || !onPublishReplay || publishingReplay) return;
    setPublishingReplay(target);
    setReplayFeedback('');
    try {
      await onPublishReplay(recordedReplayFile, target, liveDoc);
      setReplayFeedback(
        target === 'story'
          ? 'Canlı təkrarı Hekayədə paylaşıldı!'
          : 'Canlı təkrarı Reels olaraq paylaşıldı!'
      );
    } catch (err) {
      setReplayFeedback(
        err instanceof Error ? err.message : 'Paylaşım mümkün olmadı.'
      );
    } finally {
      setPublishingReplay(null);
    }
  };

  const formatClock = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const activeViewerCount = Math.max(roomViewers.length, liveDoc.viewersCount || 0);
  const totalLikes = Math.max(liveDoc.likesCount || 0, localHeartsDelta);
  const coHostProfile = useMemo(() => {
    if (!coHostUid) return null;
    const fromRoom = roomViewers.find((v) => v.uid === coHostUid);
    if (fromRoom) {
      return { username: fromRoom.username, avatarUrl: fromRoom.avatarUrl };
    }
    const fromCreators = creators.find((c) => c.uid === coHostUid);
    if (fromCreators) {
      return {
        username: fromCreators.username,
        avatarUrl: fromCreators.avatarUrl,
      };
    }
    return {
      username: liveDoc.coHostUsername || 'qonaq',
      avatarUrl: liveDoc.coHostAvatarUrl || '',
    };
  }, [coHostUid, creators, liveDoc.coHostAvatarUrl, liveDoc.coHostUsername, roomViewers]);

  const shareCandidates = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    return creators
      .filter(
        (c) =>
          c.uid !== currentUser?.uid &&
          !c.uid.startsWith('demo_') &&
          (!q ||
            c.username.toLowerCase().includes(q) ||
            c.displayName.toLowerCase().includes(q))
      )
      .slice(0, 20);
  }, [creators, currentUser?.uid, shareSearch]);

  const isFollowingHost = followingIds.has(liveDoc.hostId);
  const filterClass = getFilterClass(filterName);
  const activeFaceEffect = getLiveFaceEffectById(faceEffectId);
  const activeVoiceEffect = getVoiceEffectById(
    isHost || isCoHost ? voiceEffectId : remoteHostVoiceEffectId
  );
  const effectiveHostFilter = buildEffectiveVideoFilter(
    undefined,
    retouch && isHost ? 45 : 0,
    activeFaceEffect,
    faceEffectIntensity
  );

  const handleFaceEffectChange = (nextId: string, nextIntensity = faceEffectIntensity) => {
    setFaceEffectId(nextId);
    setFaceEffectIntensity(nextIntensity);
    if (isHost) {
      sendSignal({
        type: 'live:effect',
        streamId: liveDoc.id,
        faceEffectId: nextId,
        faceEffectIntensity: nextIntensity,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center sm:p-4"
      onClick={() => {
        if (!isHost) onClose();
      }}
    >
      <div
        className="relative w-full h-[100dvh] sm:h-auto sm:max-w-[440px] sm:aspect-[9/16] sm:max-h-[92dvh] sm:rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col justify-between text-white select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* VIDEO STAGE (Single, Vertical Co-Host, or TikTok 50/50 Side-by-Side PK Split) */}
        <div
          className={
            pkSplitActive
              ? 'relative order-4 w-full grid grid-cols-2 h-[46.5vh] min-h-[264px] max-h-[420px] shrink-0 overflow-hidden bg-zinc-950 border-y border-white/20 cursor-pointer z-10'
              : 'absolute inset-0 flex flex-col bg-zinc-950 cursor-pointer'
          }
          onClick={handleStageTap}
        >
          {/* TikTok-style PK Score Bar + VA/Taps overlaid flush on the top edge of the split monitors */}
          {pkSplitActive && pkBattle && pkBattle.status === 'active' && !endedSummaryOpen && (
            <div className="pointer-events-none absolute top-0 inset-x-0 z-20">
              <LivePkScoreBar battle={pkBattle} overlay swapped={!isViewingPrimaryPkRoom} />
            </div>
          )}
          {/* Host Camera Pane (Left 50% during PK) */}
          <div
            className={`relative overflow-hidden bg-zinc-900 ${
              pkSplitActive ? 'w-full h-full border-r border-white/20' : 'flex-1 w-full'
            }`}
          >
            <video
              ref={hostVideoRef}
              data-allow-multi-play="true"
              autoPlay
              playsInline
              muted={isHost}
              style={{
                transform: isHost && facingMode === 'user' ? 'scaleX(-1)' : undefined,
                filter: effectiveHostFilter !== 'none' ? effectiveHostFilter : undefined,
              }}
              className={`w-full h-full object-cover ${filterClass}`}
            />
            <LiveFaceEffectsOverlay
              videoRef={hostVideoRef}
              effect={activeFaceEffect}
              intensity={faceEffectIntensity}
              mirrored={isHost && facingMode === 'user'}
              active={
                !endedSummaryOpen &&
                Boolean(activeFaceEffect) &&
                !(isHost && cameraOff) &&
                (isHost || Boolean(hostRemoteStream))
              }
            />
            {!hostPaused && ((isHost && cameraOff) || (!isHost && !hostRemoteStream)) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-900/95 gap-2.5 p-4 text-center">
                <UserAvatar
                  src={liveDoc.hostAvatarUrl}
                  name={liveDoc.hostDisplayName || liveDoc.hostUsername}
                  size={pkSplitActive ? 'lg' : 'xl'}
                />
                <p className="text-[11px] text-zinc-300 font-medium">
                  {isHost && cameraOff
                    ? 'Kamera müvəqqəti bağlıdır'
                    : 'Canlı video axınına qoşulur...'}
                </p>
                {!isHost && hostConnectDelayed && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const activeUser = currentUserRef.current;
                      if (!activeUser) return;
                      sendSignal({
                        type: 'live:join',
                        streamId: stream.id,
                        hostUid: stream.hostId,
                        username: activeUser.username,
                        avatarUrl: activeUser.avatarUrl,
                        forceOffer: true,
                      });
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Yenidən qoşul</span>
                  </button>
                )}
              </div>
            )}
            {!isHost && hostRemoteStream && hostStreamMuted && !endedSummaryOpen && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setHostStreamMuted(false);
                  const vid = hostVideoRef.current;
                  if (vid) {
                    vid.muted = false;
                    void vid.play().catch(() => {});
                  }
                }}
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black shadow-2xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                <span>Səsi aç</span>
              </button>
            )}
            {pkSplitActive && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-center justify-between gap-1">
                <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-[10px] font-bold truncate max-w-[82%]">
                  @{liveDoc.hostUsername}
                </span>
                {isHost && micMuted && (
                  <span className="w-5 h-5 rounded-full bg-rose-600/95 flex items-center justify-center shrink-0">
                    <MicOff className="w-3 h-3 text-white" />
                  </span>
                )}
              </div>
            )}
            {pkSplitActive && hostPaused && !endedSummaryOpen && <LivePausedOverlay />}
          </div>

          {/* PK Opponent Split Pane (Right 50% — Co-Host or Separate Live Host) */}
          {pkSplitActive && (
            <div
              className="relative w-full h-full overflow-hidden bg-zinc-900"
              onClick={(e) => e.stopPropagation()}
            >
              <video
                ref={pkOpponentIsCoHost ? coHostVideoRef : opponentVideoRef}
                data-allow-multi-play="true"
                autoPlay
                playsInline
                muted={
                  (pkOpponentIsCoHost && isCoHost) || effectiveOpponentMuted
                }
                onLoadedData={(e) => {
                  if (e.currentTarget.videoWidth > 0) {
                    if (pkOpponentIsCoHost) setCoHostVideoReady(true);
                    else setOpponentVideoReady(true);
                  }
                }}
                onPlaying={(e) => {
                  if (e.currentTarget.videoWidth > 0) {
                    if (pkOpponentIsCoHost) setCoHostVideoReady(true);
                    else setOpponentVideoReady(true);
                  }
                }}
                onResize={(e) => {
                  if (e.currentTarget.videoWidth > 0) {
                    if (pkOpponentIsCoHost) setCoHostVideoReady(true);
                    else setOpponentVideoReady(true);
                  }
                }}
                style={{
                  transform:
                    pkOpponentIsCoHost && isCoHost ? 'scaleX(-1)' : undefined,
                }}
                className="w-full h-full object-cover"
              />
              {!pkOpponentIsCoHost && !opponentVideoReady && opponentRelayFrame && (
                <img
                  src={opponentRelayFrame}
                  alt={`@${pkOpponentUsername}`}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />
              )}
              {((pkOpponentIsCoHost && !coHostLocalStream && !coHostVideoReady) ||
                (!pkOpponentIsCoHost && !opponentVideoReady && !opponentRelayFrame)) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center bg-gradient-to-b from-slate-900 via-zinc-900 to-zinc-950">
                  <div className="relative">
                    <span className="absolute inset-[-5px] rounded-full border-2 border-sky-400/50 animate-pulse" />
                    <UserAvatar
                      src={pkOpponentAvatarUrl}
                      name={pkOpponentUsername || 'reqib'}
                      size="lg"
                    />
                  </div>
                  <div className="text-xs font-extrabold text-white truncate max-w-full">
                    @{pkOpponentUsername}
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-[10px] text-sky-200/85 font-medium">
                    <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
                    <span>Rəqibin görüntüsü gözlənilir...</span>
                  </div>
                  {!pkOpponentIsCoHost && opponentConnectDelayed && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        sendSignal({
                          type: 'live:pk-request-stream',
                          streamId: liveDoc.id,
                          opponentStreamId: pkOpponentStreamId || undefined,
                          targetUid: pkOpponentUid,
                          forceOffer: true,
                        });
                        sendSignal({
                          type: 'live:pk-relay-state',
                          streamId: liveDoc.id,
                          opponentStreamId: pkOpponentStreamId || undefined,
                          targetUid: pkOpponentUid,
                          needFrame: true,
                        });
                        if (isHost && localStreamRef.current) {
                          void sendOfferToPeer(pkOpponentUid, 'opponent', localStreamRef.current, {
                            force: true,
                          });
                        }
                      }}
                      className="mt-1 px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[10px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Yenidən qoşul</span>
                    </button>
                  )}
                </div>
              )}

              {/* Prominent unmute prompt if mobile autoplay blocked opponent audio for viewers */}
              {!isHost &&
                !endedSummaryOpen &&
                effectiveOpponentMuted &&
                !opponentMutedByHost &&
                ((pkOpponentIsCoHost && Boolean(coHostRemoteStream)) ||
                  (!pkOpponentIsCoHost && Boolean(opponentRemoteStream))) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpponentMuted(false);
                      const vid = pkOpponentIsCoHost
                        ? coHostVideoRef.current
                        : opponentVideoRef.current;
                      if (vid) {
                        vid.muted = false;
                        vid.volume = 1;
                        void vid.play().catch(() => {});
                      }
                    }}
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 px-3.5 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-[11px] font-black shadow-2xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Səsi aç</span>
                  </button>
                )}

              {/* Co-host remove button placed safely below the top score/VA strip */}
              {pkOpponentIsCoHost && (isHost || isCoHost) && (
                <button
                  type="button"
                  onClick={() => void handleRemoveCoHost()}
                  className="absolute top-[74px] right-2 z-20 w-7 h-7 rounded-full bg-black/65 hover:bg-rose-600 flex items-center justify-center border border-white/20 cursor-pointer"
                  title="Qonağı çıxar"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Opponent bottom name & Audio Controls (Səssiz / Onu eşit) */}
              <div className="absolute inset-x-0 bottom-0 z-20 p-2 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex items-center justify-between gap-1">
                <span className="pointer-events-none px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-[10px] font-bold truncate max-w-[54%]">
                  @{pkOpponentUsername}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    isHost
                      ? handleToggleOpponentRoomMute()
                      : handleToggleOpponentMuteLocal()
                  }
                  title={
                    effectiveOpponentMuted
                      ? 'Rəqibin səsini aç (Onu eşit)'
                      : 'Rəqibi səssizə qoy'
                  }
                  aria-label={
                    effectiveOpponentMuted ? 'Onu eşit' : 'Rəqibi səssizə qoy'
                  }
                  className={`h-6 px-2 rounded-full backdrop-blur-md text-[9.5px] font-extrabold inline-flex items-center gap-1 shadow-lg border transition-colors cursor-pointer shrink-0 ${
                    effectiveOpponentMuted
                      ? 'bg-emerald-500/95 hover:bg-emerald-400 text-zinc-950 border-emerald-200/60'
                      : 'bg-black/70 hover:bg-black/90 text-white border-white/25'
                  }`}
                >
                  {effectiveOpponentMuted ? (
                    <>
                      <Volume2 className="w-3 h-3 shrink-0" />
                      <span>Onu eşit</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3 h-3 shrink-0" />
                      <span>Səssiz</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Co-Host Split Pane (Instagram 50/50 Vertical Split when NOT in PK) */}
          {!pkSplitActive && coHostUid && (
            <div className="relative flex-1 w-full overflow-hidden bg-zinc-900 border-t border-white/20">
              <video
                ref={coHostVideoRef}
                data-allow-multi-play="true"
                autoPlay
                playsInline
                muted={isCoHost}
                style={{
                  transform: isCoHost ? 'scaleX(-1)' : undefined,
                }}
                className="w-full h-full object-cover"
              />
              {!coHostLocalStream && !coHostRemoteStream && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-900">
                  <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
                  <span className="text-xs text-zinc-400">
                    @{coHostProfile?.username} qoşulur...
                  </span>
                </div>
              )}
              <div className="absolute top-2 left-3 right-3 flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[11px] font-semibold">
                  @{coHostProfile?.username}
                </span>
                {(isHost || isCoHost) && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveCoHost()}
                    className="w-7 h-7 rounded-full bg-black/60 hover:bg-rose-600 flex items-center justify-center cursor-pointer"
                    title="Qonağı çıxar"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TikTok-style Pause Overlay shown when host receives a call or backgrounds the app */}
          {!pkSplitActive && hostPaused && !endedSummaryOpen && <LivePausedOverlay />}
        </div>

        {/* TOP INSTAGRAM LIVE HUD */}
        <div
          className={`relative order-1 z-20 px-3.5 pt-[max(14px,env(safe-area-inset-top))] flex items-start justify-between gap-2 ${
            pkSplitActive
              ? 'pb-1.5 bg-zinc-950'
              : 'pb-6 bg-gradient-to-b from-black/80 via-black/35 to-transparent'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (!isHost) {
                  onClose();
                  onSelectAuthor(liveDoc.hostId);
                }
              }}
              className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
            >
              <UserAvatar
                src={liveDoc.hostAvatarUrl}
                name={liveDoc.hostDisplayName || liveDoc.hostUsername}
                size="sm"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold truncate max-w-[110px]">
                    {liveDoc.hostUsername}
                  </span>
                  <BadgeCheck className="w-3.5 h-3.5 text-[#0095F6] shrink-0" />
                </div>
                {liveDoc.title ? (
                  <div className="text-[11px] text-white/80 truncate max-w-[140px]">
                    {liveDoc.title}
                  </div>
                ) : (
                  <div className="text-[10px] text-white/70 tabular-nums">
                    {formatClock(elapsedSec)}
                  </div>
                )}
              </div>
            </button>

            {!isHost && currentUser && !isFollowingHost && (
              <button
                type="button"
                onClick={() => void onToggleFollow(liveDoc.hostId)}
                className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 backdrop-blur-md text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                İzlə
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`px-2 py-1 rounded-md text-[10px] font-black tracking-wider uppercase shadow ${
                liveDoc.audience === 'practice'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-gradient-to-r from-[#FF0069] via-[#E1306C] to-[#F77737] text-white'
              }`}
            >
              {liveDoc.audience === 'practice' ? 'MƏŞQ' : 'CANLI'}
            </span>

            <button
              type="button"
              onClick={() => setViewersSheetOpen(true)}
              className="px-2 py-1 rounded-md bg-black/55 backdrop-blur-md text-[11px] font-bold inline-flex items-center gap-1 tabular-nums hover:bg-black/75 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              {activeViewerCount}
            </button>

            {isHost ? (
              <button
                type="button"
                onClick={() => setEndingConfirmOpen(true)}
                className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-[11px] font-bold cursor-pointer"
              >
                Bitir
              </button>
            ) : (
              <>
                {hostRemoteStream && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !hostStreamMuted;
                      setHostStreamMuted(next);
                      const vid = hostVideoRef.current;
                      if (vid) {
                        vid.muted = next;
                        if (!next) void vid.play().catch(() => {});
                      }
                    }}
                    aria-label={hostStreamMuted ? 'Səsi aç' : 'Səssizə qoy'}
                    title={hostStreamMuted ? 'Səsi aç' : 'Səssizə qoy'}
                    className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      hostStreamMuted
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'bg-black/45 hover:bg-black/75 text-white'
                    }`}
                  >
                    {hostStreamMuted ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Bağla"
                  className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* TIKTOK-STYLE SEPARATE TAPS, LIVE VA & HOST WALLET STRIP */}
        {!endedSummaryOpen && (() => {
          const pkVaSum = pkBattle
            ? (pkBattle.hostVaEarned || 0) + (pkBattle.opponentVaEarned || 0)
            : 0;
          const displayedLiveVaTotal = Math.max(
            liveVaTotal,
            hostSessionVaReceived,
            pkVaSum
          );
          return (
          <div
            className={`relative order-2 z-20 px-3.5 space-y-1.5 pointer-events-none ${
              pkSplitActive ? 'mt-0 pb-1 bg-zinc-950' : '-mt-3'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <div
                title="Ekran tıklaması — PK-da hər istifadəçinin ilk 5 tıkı xal verir, qalanı ekran tıkına sayılır (VA balansına sayılmır)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md border border-rose-400/35 text-[11px] font-semibold text-white/95 tabular-nums"
              >
                <MousePointerClick className="w-3 h-3 text-rose-300" />
                <span>Tıklama: {screenTapsCount.toLocaleString('az-AZ')}</span>
              </div>
              <div
                title="Oyunda atılan real VA hədiyyələri (yalnız bu balansa oturur)"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full backdrop-blur-md text-[11px] font-bold tabular-nums transition-all duration-300 ${
                  vaPulse
                    ? 'bg-amber-400/35 border border-amber-300 text-amber-100 scale-105 shadow-[0_0_16px_rgba(251,191,36,0.75)]'
                    : 'bg-black/55 border border-amber-400/45 text-amber-200'
                }`}
              >
                <img
                  src={VA_COIN_LOGO_URL}
                  alt=""
                  className="w-3 h-3 rounded-full object-cover"
                />
                <span>Atılan VA: {displayedLiveVaTotal.toLocaleString('az-AZ')}</span>
              </div>
              {(isHost || isCoHost) && vaWallet && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenVaWallet?.(
                      'Canlı yayımda qəbul edilən VA hədiyyələri dərhal balansınıza oturur.',
                      undefined,
                      'cashout'
                    )
                  }
                  title="Sizin real VA balansınız (hədiyyələr dərhal əlavə olunur)"
                  className={`pointer-events-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-full backdrop-blur-md text-[11px] font-extrabold tabular-nums cursor-pointer transition-all duration-300 ${
                    vaPulse
                      ? 'bg-emerald-500/35 border border-emerald-300 text-emerald-100 scale-105 shadow-[0_0_14px_rgba(52,211,153,0.65)]'
                      : 'bg-emerald-950/65 hover:bg-emerald-900/75 border border-emerald-400/45 text-emerald-200'
                  }`}
                >
                  <span>Balans: {vaWallet.balance.toLocaleString('az-AZ')} VA</span>
                </button>
              )}
            </div>
            {vaCreditToast && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-500/90 to-emerald-500/90 text-zinc-950 text-[11px] font-black shadow-lg animate-bounce">
                <img
                  src={VA_COIN_LOGO_URL}
                  alt=""
                  className="w-3.5 h-3.5 rounded-full object-cover"
                />
                <span>{vaCreditToast}</span>
              </div>
            )}
            {flyingVaCoins.length > 0 && (
              <div className="pointer-events-none fixed inset-x-0 bottom-[16rem] z-40">
                {flyingVaCoins.map((c) => (
                  <div
                    key={c.id}
                    className="animate-tiktok-va-fly-up absolute left-[42%] inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-2.5 py-1 text-[11px] font-black text-zinc-950 shadow-[0_0_20px_rgba(251,191,36,0.9)]"
                  >
                    <img
                      src={VA_COIN_LOGO_URL}
                      alt=""
                      className="w-3.5 h-3.5 rounded-full object-cover"
                    />
                    <span>+{c.amount.toLocaleString('az-AZ')} VA</span>
                  </div>
                ))}
              </div>
            )}
            {liveDoc.banner?.enabled && !(pkBattle && pkBattle.status === 'active') && (
              <div className={isHost || isCoHost ? 'pr-12' : ''}>
                <LiveBannerCard
                  banner={liveDoc.banner}
                  isHost={isHost}
                  onEdit={() => setBannerEditorOpen(true)}
                />
              </div>
            )}
          </div>
          );
        })()}

        {/* SCREEN TAP BURSTS */}
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {tapBursts.map((b) => (
            <div
              key={b.id}
              style={{ left: `${b.xPct}%`, top: `${b.yPct}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 animate-ping"
            >
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-amber-400/50 via-rose-500/55 to-pink-500/50 border border-white/50 flex items-center justify-center">
                <Heart className="w-4 h-4 text-white fill-white" />
              </div>
              {b.label && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-black text-amber-200 drop-shadow">
                  {b.label}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* HOST SIDE QUICK TOOLS (Flip, Mic, Cam, Effects, Retouch) */}
        {(isHost || isCoHost) && !endedSummaryOpen && (
          <div
            className={`absolute right-2 z-20 flex flex-col ${
              pkSplitActive
                ? 'bottom-[4.5rem] gap-1.5 max-h-[21vh] overflow-y-auto no-scrollbar py-0.5 scale-[0.86] origin-bottom-right'
                : 'top-20 gap-2'
            }`}
          >
            <button
              type="button"
              onClick={() => void handleFlipCamera()}
              aria-label="Kameranı çevir"
              className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center hover:bg-black/70 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleMic}
              aria-label="Mikrofon"
              className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
                micMuted ? 'bg-rose-600 text-white' : 'bg-black/45 hover:bg-black/70'
              }`}
            >
              {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleToggleCam}
              aria-label="Kamera"
              className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
                cameraOff ? 'bg-rose-600 text-white' : 'bg-black/45 hover:bg-black/70'
              }`}
            >
              {cameraOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setVoicePickerOpen(true)}
              aria-label="Səs Effektləri"
              title="Səs dəyişdirici effektlər"
              className={`relative w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
                voiceEffectId !== 'normal'
                  ? `bg-gradient-to-tr ${activeVoiceEffect.accent} text-white shadow-lg`
                  : 'bg-black/45 hover:bg-black/70'
              }`}
            >
              <AudioLines className="w-4 h-4" />
              {voiceEffectId !== 'normal' && (
                <span className="absolute -top-1 -right-1 rounded-full bg-cyan-500 px-1 text-[9px] leading-tight text-white border border-black">
                  {activeVoiceEffect.icon}
                </span>
              )}
            </button>
            {isHost && (
              <>
                <button
                  type="button"
                  onClick={() => setFacePickerOpen(true)}
                  aria-label="1K Üz Effektləri"
                  title="1 000 Üz Effekti"
                  className={`relative w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
                    activeFaceEffect
                      ? 'bg-gradient-to-tr from-fuchsia-500 to-cyan-500 text-white shadow'
                      : 'bg-black/45 hover:bg-black/70'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span className="absolute -top-1 -right-1 rounded-full bg-fuchsia-600 px-1 text-[8px] font-black text-white border border-black">
                    1K
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleCycleFilter}
                  aria-label="Filtr"
                  title={`Filtr: ${filterName}`}
                  className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
                    filterName !== 'Normal'
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 hover:bg-black/70'
                  }`}
                >
                  <Film className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRetouch((r) => !r)}
                  aria-label="Retuş"
                  className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
                    retouch ? 'bg-white text-zinc-950' : 'bg-black/45 hover:bg-black/70'
                  }`}
                >
                  <Wand2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPkStartModalOpen(true)}
                  aria-label="PK Yarış"
                  title="Canlı PK Yarışı"
                  className={`relative w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
                    pkBattle && pkBattle.status === 'active'
                      ? 'bg-gradient-to-tr from-rose-600 to-amber-500 text-white shadow-lg'
                      : 'bg-black/45 hover:bg-black/70 text-amber-300'
                  }`}
                >
                  <Swords className="w-4 h-4" />
                  {pkBattle && pkBattle.status === 'active' && (
                    <span className="absolute -top-1 -right-1 rounded-full bg-rose-600 px-1 text-[8px] font-black text-white border border-black">
                      PK
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setBannerEditorOpen(true)}
                  aria-label="Banner"
                  title="Canlı Banner əlavə et"
                  className={`relative w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
                    liveDoc.banner?.enabled
                      ? 'bg-gradient-to-tr from-amber-400 to-rose-500 text-zinc-950 shadow-lg'
                      : 'bg-black/45 hover:bg-black/70 text-white'
                  }`}
                >
                  <Megaphone className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        )}

        {((isHost && activeFaceEffect && !facePickerOpen) ||
          (activeVoiceEffect.id !== 'normal' && !voicePickerOpen)) &&
          !endedSummaryOpen && (
            <div className="relative z-20 px-3.5 -mt-3 flex flex-wrap items-center gap-1.5">
              {isHost && activeFaceEffect && !facePickerOpen && (
                <button
                  type="button"
                  onClick={() => setFacePickerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/20 px-3 py-1 text-[11px] font-semibold text-white hover:bg-black/70 cursor-pointer"
                >
                  <span>{activeFaceEffect.icon}</span>
                  <span className="truncate max-w-[140px]">{activeFaceEffect.name}</span>
                  <span className="text-fuchsia-300 text-[10px]">· Dəyiş</span>
                </button>
              )}
              {activeVoiceEffect.id !== 'normal' && !voicePickerOpen && (
                isHost || isCoHost ? (
                  <button
                    type="button"
                    onClick={() => setVoicePickerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-md border border-cyan-400/40 px-3 py-1 text-[11px] font-semibold text-white hover:bg-black/75 cursor-pointer"
                  >
                    <AudioLines className="w-3 h-3 text-cyan-300" />
                    <span>{activeVoiceEffect.icon}</span>
                    <span>{activeVoiceEffect.name}</span>
                    <span className="text-cyan-300 text-[10px]">· Dəyiş</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-md border border-cyan-400/35 px-3 py-1 text-[11px] font-semibold text-cyan-100 pointer-events-none">
                    <AudioLines className="w-3 h-3 text-cyan-300" />
                    <span>{activeVoiceEffect.icon}</span>
                    <span>Səs: {activeVoiceEffect.name}</span>
                  </div>
                )
              )}
            </div>
          )}

        {mediaNotice && (
          <div className="relative z-20 mx-4 px-3 py-1.5 rounded-xl bg-rose-600/90 text-xs font-medium text-center">
            {mediaNotice}
          </div>
        )}

        {/* FLOATING GRADIENT HEARTS */}
        <div className="pointer-events-none absolute right-5 bottom-24 z-30 w-16 h-64 overflow-hidden">
          {floatingHearts.map((h) => (
            <div
              key={h.id}
              style={{ marginRight: `${h.offset}px` }}
              className="absolute bottom-0 right-2 animate-vipaura-float-up"
            >
              <div
                className={`w-8 h-8 rounded-full bg-gradient-to-tr ${h.gradient} flex items-center justify-center shadow-lg`}
              >
                <Heart className="w-4 h-4 text-white fill-white" />
              </div>
            </div>
          ))}
        </div>

        {/* TIKTOK-STYLE LIVE PK BATTLE HUD (In-flow right above the 50/50 split video stage) */}
        {pkBattle &&
          !endedSummaryOpen &&
          !(pkBattle.status === 'ended' && dismissedPkBattleId === pkBattle.id) && (
          <div className={pkBattle.status === 'active' ? 'order-3 shrink-0 bg-zinc-950' : 'contents'}>
            <LivePkBattleOverlay
              battle={pkBattle}
              isHost={isHost}
              mySide={resolveRoomPkSide(pkBattle, currentUser?.uid)}
              swapped={!isViewingPrimaryPkRoom}
              scoreBarPosition={pkSplitActive ? 'stage-top' : 'inline'}
              topActionsSlot={
                isHost && pkSplitActive ? (
                  <div className="rounded-xl border border-white/15 bg-zinc-900/90 px-1.5 py-1 flex items-center justify-center gap-1 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => {
                        void updateLiveStreamControls(liveDoc.id, {
                          commentsDisabled: !liveDoc.commentsDisabled,
                        }).catch(() => {});
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                        liveDoc.commentsDisabled
                          ? 'bg-rose-600 text-white'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      {liveDoc.commentsDisabled ? (
                        <MessageSquareOff className="w-3 h-3" />
                      ) : (
                        <MessageSquare className="w-3 h-3" />
                      )}
                      {liveDoc.commentsDisabled ? 'Şərhləri aç' : 'Şərhləri bağla'}
                    </button>
                    <button
                      type="button"
                      onClick={() => applyHostPauseState(!hostPaused)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                        hostPaused
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500/25 text-amber-200 hover:bg-amber-500/35'
                      }`}
                    >
                      <Radio className="w-3 h-3" />
                      {hostPaused ? 'Davam et' : 'Fasilə ver'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPkStartModalOpen(true)}
                      className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-amber-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Swords className="w-3 h-3" />
                      PK Yarış
                    </button>
                    <button
                      type="button"
                      onClick={() => setBannerEditorOpen(true)}
                      className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Megaphone className="w-3 h-3" />
                      Banner
                    </button>
                  </div>
                ) : undefined
              }
              isParticipant={Boolean(
                currentUser &&
                  (currentUser.uid === pkBattle.hostUid ||
                    currentUser.uid === pkBattle.opponentUid)
              )}
              selectedGiftSide={selectedPkSide}
              onSelectGiftSide={setSelectedPkSide}
              onTriggerPowerUp={(p, side) => void handleActivatePkPowerUp(p, side)}
              onEndBattle={() => void handleEndPkBattle()}
              onRematch={() => setPkStartModalOpen(true)}
              onDismissEnded={() => setDismissedPkBattleId(pkBattle.id)}
              opponentMuted={opponentMuted}
              opponentMutedByHost={opponentMutedByHost}
              onToggleOpponentMute={handleToggleOpponentMuteLocal}
              onToggleOpponentRoomMute={handleToggleOpponentRoomMute}
              onOpenCashout={() =>
                onOpenVaWallet?.(
                  'PK yarışından qazandığınız VA balansını 30% komissiya ilə nağdlaşdıra bilərsiniz.',
                  undefined,
                  'cashout'
                )
              }
            />
          </div>
        )}

        {/* TIKTOK-STYLE LIVE FLOATING EMOJIS, COMBO BANNERS & HERO BURST */}
        {!endedSummaryOpen && (
          <LiveFloatingReactionsOverlay
            floatingEmojis={floatingEmojis}
            comboBanners={comboBanners}
            heroBurst={heroBurst}
          />
        )}

        {/* BOTTOM OVERLAY: PINNED COMMENT + LIVE CHAT STREAM + INPUT BAR */}
        {!endedSummaryOpen && (
          <div
            className={`relative order-5 z-20 px-3.5 pb-[max(16px,env(safe-area-inset-bottom))] space-y-2.5 ${
              pkSplitActive
                ? 'flex-1 min-h-0 flex flex-col justify-end pt-2 bg-zinc-950'
                : 'mt-auto pt-12 bg-gradient-to-t from-black/95 via-black/60 to-transparent'
            }`}
          >
            {liveDoc.audience === 'practice' && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[11px] font-medium text-emerald-200">
                <Radio className="w-3 h-3" />
                Məşq rejimi — yalnız siz görürsünüz
              </div>
            )}

            {/* Compact Live Banner above chat when PK battle occupies the top slot */}
            {liveDoc.banner?.enabled && pkBattle && pkBattle.status === 'active' && (
              <LiveBannerCard
                banner={liveDoc.banner}
                isHost={isHost}
                compact
                onEdit={() => setBannerEditorOpen(true)}
              />
            )}

            {/* Pinned Comment */}
            {liveDoc.pinnedCommentText && (
              <div className="rounded-xl bg-black/55 backdrop-blur-md border border-white/15 px-3 py-2 flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 text-xs">
                    <span className="font-bold mr-1.5 text-amber-200">
                      @{liveDoc.pinnedCommentAuthor}
                    </span>
                    <span className="text-white/95 break-words">
                      <LiveAnimatedCommentText text={liveDoc.pinnedCommentText} />
                    </span>
                  </div>
                </div>
                {isHost && (
                  <button
                    type="button"
                    onClick={() =>
                      void updateLiveStreamControls(liveDoc.id, {
                        pinnedCommentText: '',
                        pinnedCommentAuthor: '',
                      }).catch(() => {})
                    }
                    className="text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                    aria-label="Pin-i sil"
                  >
                    <PinOff className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Scrollable Live Comments — TikTok LIVE layout */}
            <div className="max-h-48 overflow-y-auto space-y-2.5 pr-4 no-scrollbar">
              {comments.map((c) => {
                const isVerifiedAuthor = creators.some(
                  (cr) => cr.uid === c.authorId && cr.isVerifiedBadge
                );
                if (c.kind === 'join') {
                  return (
                    <div
                      key={c.id}
                      className="flex items-center gap-2.5 text-left w-full"
                    >
                      <TikTokWaveBadge />
                      <div className="min-w-0 text-[13px] leading-snug truncate">
                        <span className="font-semibold text-white/55 inline-flex items-center gap-1 align-middle">
                          <span className="truncate">{c.authorUsername}</span>
                          {isVerifiedAuthor && (
                            <BadgeCheck
                              aria-label="Mavi tik"
                              className="w-3.5 h-3.5 text-[#0095F6] shrink-0"
                            />
                          )}
                        </span>{' '}
                        <span className="font-medium text-white/95">qoşuldu</span>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={c.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (isHost && c.kind === 'comment') {
                          setSelectedCommentId((prev) =>
                            prev === c.id ? null : c.id
                          );
                        }
                      }}
                      className="flex items-start gap-2.5 text-left w-full group cursor-pointer"
                    >
                      <div className="shrink-0 pt-0.5">
                        <UserAvatar
                          src={c.authorAvatarUrl}
                          name={c.authorUsername}
                          size="xs"
                        />
                      </div>
                      <div className="min-w-0 flex-1 leading-tight space-y-0.5">
                        <div className="text-[12px] font-semibold text-white/55 flex items-center gap-1">
                          <span className="truncate">{c.authorUsername}</span>
                          {isVerifiedAuthor && (
                            <BadgeCheck
                              aria-label="Mavi tik"
                              className="w-3.5 h-3.5 text-[#0095F6] shrink-0"
                            />
                          )}
                        </div>
                        <div className="text-[13px] font-medium text-white break-words leading-snug">
                          <LiveAnimatedCommentText text={c.text} />
                        </div>
                      </div>
                    </button>

                    {isHost && selectedCommentId === c.id && (
                      <div className="flex items-center gap-1.5 pl-9">
                        <button
                          type="button"
                          onClick={() => void handlePinComment(c)}
                          className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pin className="w-3 h-3" />
                          Bərkit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void deleteLiveComment(liveDoc.id, c.id).catch(() => {});
                            setSelectedCommentId(null);
                          }}
                          className="px-2 py-0.5 rounded-md bg-rose-600/80 hover:bg-rose-600 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Sil
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={commentsEndRef} />
            </div>

            {/* Expandable Gift Drawer (triggered by the pink Gift Box button) */}
            <LiveEmojiBar
              onSendEmoji={(emoji, giftId) => {
                handleSendEmoji(emoji, giftId);
              }}
              gifts={liveGifts}
              vaBalance={vaWallet?.balance ?? 0}
              isHost={isHost}
              open={giftSheetOpen}
              onOpenChange={setGiftSheetOpen}
              hideStrip
              onOpenWallet={
                onOpenVaWallet
                  ? () => onOpenVaWallet(undefined, undefined, 'buy')
                  : undefined
              }
            />

            {/* Compact Comment Emoji Picker Popover */}
            {commentEmojiOpen && (
              <div className="rounded-2xl border border-white/15 bg-zinc-900/95 backdrop-blur-xl px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-xl">
                {['😂', '❤️', '🔥', '👏', '😍', '🙌', '😢', '😮', '🤣', '💯', '👑', '🎉'].map(
                  (em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setCommentInput((prev) =>
                          prev.length < 295 ? `${prev}${em}` : prev
                        );
                      }}
                      className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-lg shrink-0 active:scale-110 transition-transform cursor-pointer"
                    >
                      {em}
                    </button>
                  )
                )}
              </div>
            )}

            {/* Quick Action Popover (moved up into PK bar for hosts during active PK) */}
            {quickMenuOpen && !(isHost && pkSplitActive) && (
              <div className="rounded-2xl border border-white/15 bg-zinc-900/95 backdrop-blur-xl p-2 flex flex-wrap items-center gap-1.5 shadow-xl">
                {isHost ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void updateLiveStreamControls(liveDoc.id, {
                          commentsDisabled: !liveDoc.commentsDisabled,
                        }).catch(() => {});
                        setQuickMenuOpen(false);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        liveDoc.commentsDisabled
                          ? 'bg-rose-600 text-white'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      {liveDoc.commentsDisabled ? (
                        <MessageSquareOff className="w-3.5 h-3.5" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" />
                      )}
                      {liveDoc.commentsDisabled ? 'Şərhləri aç' : 'Şərhləri bağla'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyHostPauseState(!hostPaused);
                        setQuickMenuOpen(false);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        hostPaused
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500/25 text-amber-200 hover:bg-amber-500/35'
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      {hostPaused ? 'Yayıma davam et' : 'Fasilə ver'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPkStartModalOpen(true);
                        setQuickMenuOpen(false);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      PK Yarış
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBannerEditorOpen(true);
                        setQuickMenuOpen(false);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Megaphone className="w-3.5 h-3.5" />
                      Banner
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        handleSendHeart();
                        setQuickMenuOpen(false);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-[11px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Heart className="w-3.5 h-3.5 fill-white" />
                      Ürək göndər
                    </button>
                    {onOpenVaWallet && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenVaWallet(undefined, undefined, 'buy');
                          setQuickMenuOpen(false);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-[11px] font-bold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                      >
                        <img
                          src={VA_COIN_LOGO_URL}
                          alt=""
                          className="w-3.5 h-3.5 rounded-full object-cover"
                        />
                        VA al ({(vaWallet?.balance ?? 0).toLocaleString('az-AZ')})
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* EXACT TIKTOK LIVE BOTTOM ACTION BAR */}
            <div className="flex items-center gap-1.5 pt-0.5">
              {/* 1. Yellow bubble-arrow quick interact button */}
              <button
                type="button"
                onClick={() => {
                  setQuickMenuOpen((v) => !v);
                  setGiftSheetOpen(false);
                  setCommentEmojiOpen(false);
                }}
                aria-label="Sürətli menyu"
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  quickMenuOpen
                    ? 'bg-amber-500/30 ring-1 ring-amber-400/70'
                    : 'bg-zinc-800/90 hover:bg-zinc-700/90'
                }`}
              >
                <TikTokBubbleArrowIcon className="w-5 h-5" />
              </button>

              {/* 2. Pill comment input ("Yazın..." + Smile icon) */}
              <form
                onSubmit={(e) => {
                  setCommentEmojiOpen(false);
                  void handleSendComment(e);
                }}
                className="flex-1 min-w-0 h-10 rounded-full bg-zinc-800/90 px-3.5 flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  disabled={liveDoc.commentsDisabled && !isHost}
                  maxLength={300}
                  placeholder={
                    liveDoc.commentsDisabled && !isHost
                      ? 'Bağlıdır'
                      : 'Yazın...'
                  }
                  className="flex-1 min-w-0 bg-transparent text-[13px] text-white placeholder:text-white/50 focus:outline-none disabled:opacity-60"
                />
                {commentInput.trim().length > 0 ? (
                  <button
                    type="submit"
                    disabled={sendingComment}
                    className="text-xs font-bold text-[#0095F6] hover:text-sky-300 cursor-pointer shrink-0"
                  >
                    Göndər
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setCommentEmojiOpen((v) => !v);
                      setGiftSheetOpen(false);
                      setQuickMenuOpen(false);
                    }}
                    aria-label="Emoji"
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      commentEmojiOpen
                        ? 'text-amber-300'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Smile className="w-[18px] h-[18px]" />
                  </button>
                )}
              </form>

              {/* 3. Pink & Cyan Co-Host / Guests button */}
              <button
                type="button"
                disabled={!isHost && (requestedToJoin || Boolean(coHostUid) || isCoHost)}
                onClick={() => {
                  if (isHost) {
                    setRequestsSheetOpen(true);
                    return;
                  }
                  if (!currentUser) {
                    onRequireAuth();
                    return;
                  }
                  if (isCoHost || requestedToJoin || coHostUid) return;
                  setRequestedToJoin(true);
                  sendSignal({
                    type: 'live:guest-request',
                    streamId: liveDoc.id,
                    username: currentUser.username,
                    avatarUrl: currentUser.avatarUrl,
                  });
                }}
                aria-label={isHost ? 'Qonaq sorğuları' : 'Yayına qoşul'}
                title={
                  isHost
                    ? 'Qonaq sorğuları'
                    : coHostUid
                      ? 'Hazırda qonaq var'
                      : requestedToJoin
                        ? 'Sorğu göndərildi'
                        : 'Qoşulmaq üçün sorğu göndər'
                }
                className={`relative w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-55 ${
                  requestedToJoin
                    ? 'bg-emerald-600/35 ring-1 ring-emerald-400'
                    : 'bg-zinc-800/90 hover:bg-zinc-700/90'
                }`}
              >
                <TikTokGuestsIcon className="w-6 h-6" />
                {isHost && guestRequests.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {guestRequests.length}
                  </span>
                )}
              </button>

              {/* 4. Quick Rose gift button */}
              <button
                type="button"
                onClick={() => {
                  const roseGift = liveGifts?.find(
                    (g) => g.id === 'rose' || g.emoji === '🌹'
                  );
                  handleSendEmoji(roseGift?.emoji || '🌹', roseGift?.id);
                }}
                aria-label="Qızılgül göndər"
                title="Qızılgül göndər"
                className="w-10 h-10 rounded-full bg-zinc-800/90 hover:bg-zinc-700/90 active:scale-90 transition-transform flex items-center justify-center shrink-0 cursor-pointer"
              >
                <TikTokRoseIcon className="w-6 h-6" />
              </button>

              {/* 5. Pink Gift Box button (opens full VA gifts drawer) */}
              <button
                type="button"
                onClick={() => {
                  setGiftSheetOpen((v) => !v);
                  setCommentEmojiOpen(false);
                  setQuickMenuOpen(false);
                }}
                aria-label="Hədiyyələr"
                title="Hədiyyələr"
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-all ${
                  giftSheetOpen
                    ? 'bg-rose-500/30 ring-1 ring-rose-400'
                    : 'bg-zinc-800/90 hover:bg-zinc-700/90'
                }`}
              >
                <TikTokGiftBoxIcon className="w-[22px] h-[22px]" />
              </button>

              {/* 6. Share arrow button with counter badge */}
              <button
                type="button"
                onClick={() => {
                  if (onShareLiveToFriend) {
                    setShareSheetOpen(true);
                  } else {
                    const url = window.location.href;
                    void navigator.clipboard?.writeText(url).catch(() => {});
                    setSharesCount((prev) => prev + 1);
                    void incrementLiveShares(liveDoc.id, 1);
                    setMediaNotice('Yayım linki kopyalandı!');
                    window.setTimeout(() => setMediaNotice(''), 2000);
                  }
                }}
                aria-label="Paylaş"
                title="Canlı yayımı paylaş"
                className="relative w-10 h-10 rounded-full bg-zinc-800/90 hover:bg-zinc-700/90 active:scale-95 transition-transform flex items-center justify-center shrink-0 cursor-pointer"
              >
                <TikTokShareIcon className="w-[22px] h-[22px]" />
                {sharesCount > 0 && (
                  <span className="absolute right-1.5 bottom-1 text-[10px] font-extrabold leading-none text-white drop-shadow tabular-nums">
                    {sharesCount > 99 ? '99+' : sharesCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* END LIVE CONFIRM DIALOG */}
        {endingConfirmOpen && (
          <div className="absolute inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-6">
            <div className="w-full max-w-xs rounded-2xl bg-zinc-900 border border-zinc-800 p-5 text-center space-y-4 shadow-2xl">
              <h3 className="text-base font-bold">Canlı yayımı bitirmək istəyirsiniz?</h3>
              <p className="text-xs text-zinc-400">
                Yayım dayandırılacaq və izləyicilərə nəticə göstəriləcək.
              </p>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void handleEndLiveHost()}
                  className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-sm font-bold cursor-pointer"
                >
                  Canlı yayımı bitir
                </button>
                <button
                  type="button"
                  onClick={() => setEndingConfirmOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold cursor-pointer"
                >
                  Davam et
                </button>
              </div>
            </div>
          </div>
        )}

        {/* INSTAGRAM POST-LIVE SUMMARY SCREEN ("Canlı yayım bitdi") */}
        {endedSummaryOpen && (
          <div className="absolute inset-0 z-40 bg-zinc-950/95 backdrop-blur-xl flex flex-col justify-between px-6 pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] text-center overflow-y-auto">
            <div className="pt-8 space-y-3">
              <div className="mx-auto w-20 h-20 rounded-full p-[3px] bg-gradient-to-tr from-[#F77737] via-[#E1306C] to-[#833AB4]">
                <div className="w-full h-full rounded-full bg-zinc-950 p-1 flex items-center justify-center">
                  <UserAvatar
                    src={liveDoc.hostAvatarUrl}
                    name={liveDoc.hostDisplayName || liveDoc.hostUsername}
                    size="lg"
                  />
                </div>
              </div>
              <h2 className="text-xl font-bold">
                {moderationEndedNotice ? 'Canlı yayım dayandırıldı' : 'Canlı yayım bitdi'}
              </h2>
              <p className="text-xs text-zinc-400">
                @{liveDoc.hostUsername}
                {liveDoc.title ? ` · ${liveDoc.title}` : ''}
              </p>

              {moderationEndedNotice && (
                <div className="rounded-2xl border border-rose-500/40 bg-rose-950/70 p-3.5 text-left flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-rose-100 leading-relaxed font-medium">
                    {moderationEndedNotice}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3">
                <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
                  <div className="text-sm font-bold tabular-nums">
                    {formatClock(elapsedSec)}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">Müddət</div>
                </div>
                <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
                  <div className="text-sm font-bold tabular-nums">
                    {peakViewers}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">Maks. izləyici</div>
                </div>
                <div className="rounded-xl bg-zinc-900 border border-rose-500/30 p-3">
                  <div className="text-sm font-bold tabular-nums text-rose-200">
                    {screenTapsCount.toLocaleString('az-AZ')}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">Tıklama</div>
                </div>
                <div className="rounded-xl bg-zinc-900 border border-amber-500/35 p-3">
                  <div className="text-sm font-bold tabular-nums text-amber-300">
                    {Math.max(
                      liveVaTotal,
                      hostSessionVaReceived,
                      pkBattle
                        ? (pkBattle.hostVaEarned || 0) + (pkBattle.opponentVaEarned || 0)
                        : 0
                    ).toLocaleString('az-AZ')}{' '}
                    VA
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">Atılan VA</div>
                </div>
              </div>
              <p className="text-[10px] text-zinc-400 pt-2">
                Ekran tıklamaları VA balansına oturmur — yalnız hədiyyə VA-ları hesaba alınır.
              </p>
            </div>

            <div className="space-y-2.5 pb-4">
              {replayFeedback && (
                <p className="text-xs text-emerald-400 font-medium">
                  {replayFeedback}
                </p>
              )}

              {isHost && recordedReplayFile && onPublishReplay && !moderationEndedNotice && (
                <>
                  <button
                    type="button"
                    disabled={publishingReplay !== null}
                    onClick={() => void handleShareReplay('story')}
                    className="w-full py-3 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {publishingReplay === 'story' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                    Hekayədə paylaş
                  </button>
                  <button
                    type="button"
                    disabled={publishingReplay !== null}
                    onClick={() => void handleShareReplay('reels')}
                    className="w-full py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-50 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {publishingReplay === 'reels' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Film className="w-4 h-4" />
                    )}
                    Reels olaraq paylaş
                  </button>
                  <button
                    type="button"
                    disabled={downloadingReplay}
                    onClick={() => void handleDownloadReplay()}
                    className="w-full py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-50 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {downloadingReplay ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    {downloadingReplay ? 'Hazırlanır...' : 'Videonu yüklə'}
                  </button>
                </>
              )}

              {!isHost && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectAuthor(liveDoc.hostId);
                  }}
                  className="w-full py-3 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] text-sm font-bold cursor-pointer"
                >
                  Profilə bax
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold cursor-pointer"
              >
                Bağla
              </button>
            </div>
          </div>
        )}

        {/* VIEWERS SHEET */}
        {viewersSheetOpen && (
          <div
            className="absolute inset-0 z-40 bg-black/60 flex items-end"
            onClick={() => setViewersSheetOpen(false)}
          >
            <div
              className="w-full max-h-[65%] rounded-t-3xl bg-zinc-900 border-t border-zinc-800 p-4 space-y-3 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Users className="w-4 h-4 text-zinc-400" />
                  İzləyicilər ({roomViewers.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setViewersSheetOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {roomViewers.length === 0 ? (
                <p className="text-xs text-zinc-400 text-center py-6">
                  Hazırda qoşulmuş izləyici yoxdur.
                </p>
              ) : (
                <div className="space-y-2">
                  {roomViewers.map((v) => (
                    <div
                      key={v.uid}
                      className="flex items-center justify-between gap-2 py-1"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          src={v.avatarUrl}
                          name={v.username}
                          size="sm"
                        />
                        <span className="text-xs font-semibold truncate">
                          @{v.username}
                        </span>
                      </div>
                      {isHost && coHostUid !== v.uid && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleAcceptGuest({
                              uid: v.uid,
                              username: v.username,
                              avatarUrl: v.avatarUrl,
                              requestedAt: Date.now(),
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#0095F6] text-[11px] font-bold cursor-pointer"
                        >
                          Dəvət et
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* HOST GUEST REQUESTS SHEET */}
        {requestsSheetOpen && isHost && (
          <div
            className="absolute inset-0 z-40 bg-black/60 flex items-end"
            onClick={() => setRequestsSheetOpen(false)}
          >
            <div
              className="w-full max-h-[65%] rounded-t-3xl bg-zinc-900 border-t border-zinc-800 p-4 space-y-3 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Yayına qoşulma sorğuları</h3>
                <button
                  type="button"
                  onClick={() => setRequestsSheetOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {guestRequests.length === 0 ? (
                <p className="text-xs text-zinc-400 text-center py-6">
                  Hələ qoşulma sorğusu yoxdur.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {guestRequests.map((req) => (
                    <div
                      key={req.uid}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          src={req.avatarUrl}
                          name={req.username}
                          size="sm"
                        />
                        <span className="text-xs font-semibold truncate">
                          @{req.username}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleAcceptGuest(req)}
                          className="px-3 py-1 rounded-lg bg-[#0095F6] text-[11px] font-bold cursor-pointer"
                        >
                          Qəbul et
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sendSignal({
                              type: 'live:guest-decline',
                              streamId: liveDoc.id,
                              targetUid: req.uid,
                            });
                            setGuestRequests((prev) =>
                              prev.filter((r) => r.uid !== req.uid)
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg bg-zinc-800 text-[11px] font-semibold cursor-pointer"
                        >
                          Rədd et
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SHARE LIVE TO DM SHEET */}
        {shareSheetOpen && onShareLiveToFriend && (
          <div
            className="absolute inset-0 z-40 bg-black/60 flex items-end"
            onClick={() => setShareSheetOpen(false)}
          >
            <div
              className="w-full max-h-[70%] rounded-t-3xl bg-zinc-900 border-t border-zinc-800 p-4 space-y-3 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Canlı yayımı paylaş</h3>
                <button
                  type="button"
                  onClick={() => setShareSheetOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                value={shareSearch}
                onChange={(e) => setShareSearch(e.target.value)}
                placeholder="Dost axtar..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-800 text-xs text-white placeholder:text-zinc-400 focus:outline-none"
              />
              <div className="space-y-2">
                {shareCandidates.map((friend) => {
                  const sent = sharedToUids.has(friend.uid);
                  return (
                    <div
                      key={friend.uid}
                      className="flex items-center justify-between gap-2 py-1"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          src={friend.avatarUrl}
                          name={friend.displayName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {friend.username}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {friend.displayName}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={sent}
                        onClick={async () => {
                          await onShareLiveToFriend(friend, liveDoc);
                          setSharedToUids((prev) => new Set(prev).add(friend.uid));
                          setSharesCount((prev) => prev + 1);
                          void incrementLiveShares(liveDoc.id, 1);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                          sent
                            ? 'bg-emerald-600/25 text-emerald-300'
                            : 'bg-[#0095F6] hover:bg-[#1877F2] text-white'
                        }`}
                      >
                        {sent && <Check className="w-3 h-3" />}
                        {sent ? 'Göndərildi' : 'Göndər'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {facePickerOpen && isHost && (
          <LiveFaceEffectsPicker
            selectedEffectId={faceEffectId}
            intensity={faceEffectIntensity}
            onSelectEffect={(id) => handleFaceEffectChange(id, faceEffectIntensity)}
            onIntensityChange={(val) => handleFaceEffectChange(faceEffectId, val)}
            onClose={() => setFacePickerOpen(false)}
          />
        )}

        {voicePickerOpen && (isHost || isCoHost) && (
          <LiveVoiceEffectsPicker
            selectedEffectId={voiceEffectId}
            intensity={voiceIntensity}
            monitorEnabled={voiceMonitor}
            getLevel={getVoiceLevel}
            onSelectEffect={(id) => void applyVoiceEffect(id, voiceIntensity, voiceMonitor)}
            onIntensityChange={handleVoiceIntensityChange}
            onToggleMonitor={handleVoiceMonitorToggle}
            onClose={() => setVoicePickerOpen(false)}
          />
        )}

        {pkStartModalOpen && isHost && (
          <StartPkBattleModal
            currentStream={
              coHostUid
                ? {
                    ...liveDoc,
                    coHostId: coHostUid,
                    coHostUsername: coHostProfile?.username || liveDoc.coHostUsername,
                    coHostAvatarUrl: coHostProfile?.avatarUrl || liveDoc.coHostAvatarUrl,
                  }
                : liveDoc
            }
            activeLiveStreams={activeLiveStreams}
            onStart={handleStartPkBattle}
            onClose={() => setPkStartModalOpen(false)}
          />
        )}

        {bannerEditorOpen && isHost && (
          <LiveBannerEditorModal
            initialBanner={liveDoc.banner}
            onSave={handleSaveBanner}
            onClose={() => setBannerEditorOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
