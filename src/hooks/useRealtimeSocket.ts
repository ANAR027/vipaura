import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallType } from '../types';

export interface IncomingCallSignal {
  callId: string;
  convId: string;
  fromUid: string;
  callerName: string;
  callerAvatar: string;
  callType: CallType;
  participantIds: string[];
}

export interface WebRtcSignalEvent {
  type:
    | 'call:accept'
    | 'call:decline'
    | 'call:end'
    | 'webrtc:offer'
    | 'webrtc:answer'
    | 'webrtc:ice';
  callId: string;
  fromUid: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface LiveSignalEvent {
  type:
    | 'live:room-state'
    | 'live:viewer-joined'
    | 'live:viewer-left'
    | 'live:ended'
    | 'live:tap'
    | 'live:heart'
    | 'live:emoji'
    | 'live:pk-event'
    | 'live:pk-request-stream'
    | 'live:pk-relay-state'
    | 'live:pk-frame'
    | 'live:voice-effect'
    | 'live:effect'
    | 'live:pause-state'
    | 'live:guest-request'
    | 'live:cohost-changed'
    | 'live:guest-decline'
    | 'live:offer'
    | 'live:answer'
    | 'live:ice';
  streamId: string;
  opponentStreamId?: string;
  fromUid?: string;
  targetUid?: string;
  viewerUid?: string;
  username?: string;
  avatarUrl?: string;
  viewersCount?: number;
  viewers?: { uid: string; username: string; avatarUrl: string; joinedAt: number }[];
  coHostUid?: string | null;
  faceEffectId?: string;
  faceEffectIntensity?: number;
  isPaused?: boolean;
  muted?: boolean;
  forceOffer?: boolean;
  delta?: number;
  screenTapsCount?: number;
  vaGiftsTotal?: number;
  xPct?: number;
  yPct?: number;
  reason?: string;
  blockedUntilMs?: number;
  color?: string;
  emoji?: string;
  combo?: number;
  tapPoints?: number;
  isSpecial?: boolean;
  giftId?: string;
  label?: string;
  mediaUrl?: string;
  animation?: 'burst' | 'rain' | 'rocket' | 'crown' | 'pulse' | 'firework';
  powerUp?: 'none' | 'x2' | 'x3' | 'fog' | 'hide' | 'freeze';
  vaCost?: number;
  side?: 'host' | 'opponent';
  pkAction?: 'start' | 'score' | 'powerup' | 'end' | 'rematch' | 'mute' | 'unmute';
  battleId?: string;
  points?: number;
  multiplier?: number;
  effectId?: string;
  streamRole?: 'host' | 'cohost' | 'opponent';
  pcId?: string;
  frameData?: string;
  needFrame?: boolean;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export function useRealtimeSocket(uid: string | undefined) {
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [lastSeenMap, setLastSeenMap] = useState<Record<string, number>>({});
  const [endedLiveStreamIds, setEndedLiveStreamIds] = useState<Set<string>>(
    new Set()
  );
  const [typingByConv, setTypingByConv] = useState<Record<string, string[]>>({});
  const [incomingCall, setIncomingCall] = useState<IncomingCallSignal | null>(null);
  const [wsOpenSeq, setWsOpenSeq] = useState(0);
  const [socketConnected, setSocketConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const pendingSignalsRef = useRef<Record<string, unknown>[]>([]);
  const typingTimersRef = useRef<Record<string, number>>({});
  const rtcListenerRef = useRef<((ev: WebRtcSignalEvent) => void) | null>(null);
  const liveListenerRef = useRef<((ev: LiveSignalEvent) => void) | null>(null);

  useEffect(() => {
    if (!uid) {
      pendingSignalsRef.current = [];
      setOnlineIds(new Set());
      setEndedLiveStreamIds(new Set());
      setTypingByConv({});
      setIncomingCall(null);
      setSocketConnected(false);
      return;
    }

    let closed = false;
    let reconnectTimer: number | undefined;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        ws.send(JSON.stringify({ type: 'auth', uid }));
        if (pendingSignalsRef.current.length > 0) {
          const queued = pendingSignalsRef.current.splice(0, pendingSignalsRef.current.length);
          for (const payload of queued) {
            try {
              ws.send(JSON.stringify(payload));
            } catch {
              // ignore transient send error
            }
          }
        }
        setSocketConnected(true);
        setWsOpenSeq((seq) => seq + 1);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as Record<string, unknown>;
          const type = String(data.type || '');

          if (type === 'presence:state') {
            const ids = Array.isArray(data.onlineIds)
              ? (data.onlineIds as string[])
              : [];
            setOnlineIds(new Set(ids));
            if (data.lastSeen && typeof data.lastSeen === 'object') {
              setLastSeenMap(data.lastSeen as Record<string, number>);
            }
            if (Array.isArray(data.endedLiveStreamIds)) {
              const serverEnded = data.endedLiveStreamIds as string[];
              setEndedLiveStreamIds((prev) => {
                const next = new Set(prev);
                for (const sid of serverEnded) {
                  if (typeof sid === 'string' && sid) next.add(sid);
                }
                return next;
              });
            }
            return;
          }

          if (type === 'typing') {
            const convId = String(data.convId || '');
            const fromUid = String(data.fromUid || '');
            const isTyping = Boolean(data.isTyping);
            if (!convId || !fromUid) return;

            const timerKey = `${convId}:${fromUid}`;
            if (typingTimersRef.current[timerKey]) {
              window.clearTimeout(typingTimersRef.current[timerKey]);
            }

            setTypingByConv((prev) => {
              const curr = prev[convId] || [];
              if (isTyping) {
                return curr.includes(fromUid)
                  ? prev
                  : { ...prev, [convId]: [...curr, fromUid] };
              }
              return { ...prev, [convId]: curr.filter((id) => id !== fromUid) };
            });

            if (isTyping) {
              typingTimersRef.current[timerKey] = window.setTimeout(() => {
                setTypingByConv((prev) => ({
                  ...prev,
                  [convId]: (prev[convId] || []).filter((id) => id !== fromUid),
                }));
              }, 3500);
            }
            return;
          }

          if (type === 'call:invite') {
            setIncomingCall({
              callId: String(data.callId || ''),
              convId: String(data.convId || ''),
              fromUid: String(data.fromUid || ''),
              callerName: String(data.callerName || 'İstifadəçi'),
              callerAvatar: String(data.callerAvatar || ''),
              callType: (data.callType as CallType) || 'audio',
              participantIds: Array.isArray(data.participantIds)
                ? (data.participantIds as string[])
                : [],
            });
            return;
          }

          if (
            type === 'call:accept' ||
            type === 'call:decline' ||
            type === 'call:end' ||
            type === 'webrtc:offer' ||
            type === 'webrtc:answer' ||
            type === 'webrtc:ice'
          ) {
            if (type === 'call:end' || type === 'call:decline') {
              setIncomingCall((prev) =>
                prev && prev.callId === String(data.callId || '') ? null : prev
              );
            }
            rtcListenerRef.current?.(data as unknown as WebRtcSignalEvent);
            return;
          }

          if (type.startsWith('live:')) {
            if (type === 'live:ended' && typeof data.streamId === 'string' && data.streamId) {
              const endedId = data.streamId;
              setEndedLiveStreamIds((prev) => {
                if (prev.has(endedId)) return prev;
                const next = new Set(prev);
                next.add(endedId);
                return next;
              });
            }
            liveListenerRef.current?.(data as unknown as LiveSignalEvent);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setSocketConnected(false);
        if (closed) return;
        const delay = Math.min(8000, 1000 * Math.pow(2, attempt++));
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    const ensureConnected = () => {
      if (closed) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        if (reconnectTimer) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = undefined;
        }
        attempt = 0;
        connect();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        ensureConnected();
      }
    };

    window.addEventListener('online', ensureConnected);
    document.addEventListener('visibilitychange', handleVisibility);

    connect();

    return () => {
      closed = true;
      window.removeEventListener('online', ensureConnected);
      document.removeEventListener('visibilitychange', handleVisibility);
      setSocketConnected(false);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      Object.values(typingTimersRef.current).forEach((t) => window.clearTimeout(t));
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [uid]);

  const sendSignal = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return;
    }
    const type = typeof payload.type === 'string' ? payload.type : '';
    const shouldQueue =
      type === 'live:join' ||
      type === 'live:host-start' ||
      type === 'live:pk-request-stream' ||
      type === 'live:offer' ||
      type === 'live:answer' ||
      type === 'live:ice';
    if (shouldQueue) {
      // Avoid piling up duplicate live:join / live:host-start entries
      if (type === 'live:join' || type === 'live:host-start') {
        pendingSignalsRef.current = pendingSignalsRef.current.filter(
          (item) => !(item.type === type && item.streamId === payload.streamId)
        );
      }
      if (pendingSignalsRef.current.length >= 40) {
        pendingSignalsRef.current.shift();
      }
      pendingSignalsRef.current.push(payload);
    }
  }, []);

  const sendTyping = useCallback(
    (convId: string, targetUids: string[], isTyping: boolean) => {
      sendSignal({ type: 'typing', convId, targetUids, isTyping });
    },
    [sendSignal]
  );

  const clearIncomingCall = useCallback(() => {
    setIncomingCall(null);
  }, []);

  const setRtcListener = useCallback(
    (fn: ((ev: WebRtcSignalEvent) => void) | null) => {
      rtcListenerRef.current = fn;
    },
    []
  );

  const setLiveListener = useCallback(
    (fn: ((ev: LiveSignalEvent) => void) | null) => {
      liveListenerRef.current = fn;
    },
    []
  );

  const markLiveStreamEnded = useCallback((streamId: string) => {
    if (!streamId) return;
    setEndedLiveStreamIds((prev) => {
      if (prev.has(streamId)) return prev;
      const next = new Set(prev);
      next.add(streamId);
      return next;
    });
  }, []);

  return {
    onlineIds,
    lastSeenMap,
    endedLiveStreamIds,
    typingByConv,
    incomingCall,
    wsOpenSeq,
    socketConnected,
    clearIncomingCall,
    markLiveStreamEnded,
    sendSignal,
    sendTyping,
    setRtcListener,
    setLiveListener,
  };
}
