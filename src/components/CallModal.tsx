import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { updateCallRecordStatus } from '../lib/dmService';
import { markMediaPermissionsPromptedOnce } from '../lib/mediaPermissions';
import { acquireVideoModalLock } from '../lib/videoPlaybackState';
import type { WebRtcSignalEvent } from '../hooks/useRealtimeSocket';
import type { CallType } from '../types';
import { UserAvatar } from './MediaRenderer';

export interface ActiveCallSession {
  callId: string;
  convId: string;
  callType: CallType;
  direction: 'outgoing' | 'incoming';
  peerName: string;
  peerAvatar: string;
  targetUids: string[];
  participantCount: number;
}

interface CallModalProps {
  session: ActiveCallSession;
  sendSignal: (payload: Record<string, unknown>) => void;
  setRtcListener: (fn: ((ev: WebRtcSignalEvent) => void) | null) => void;
  onClose: () => void;
}

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60)
    .toString()
    .padStart(2, '0');
  const s = (totalSec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function CallModal({
  session,
  sendSignal,
  setRtcListener,
  onClose,
}: CallModalProps) {
  useEffect(() => {
    return acquireVideoModalLock();
  }, []);

  const [status, setStatus] = useState<'ringing' | 'active' | 'ended'>(
    session.direction === 'outgoing' ? 'ringing' : 'ringing'
  );
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(session.callType === 'audio');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [mediaNotice, setMediaNotice] = useState('');
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const mediaInitPromiseRef = useRef<Promise<RTCPeerConnection> | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const elapsedRef = useRef(0);
  const endedRef = useRef(false);

  const cleanupMedia = () => {
    pendingIceRef.current = [];
    mediaInitPromiseRef.current = null;
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  };

  const flushPendingIce = async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    const queued = pendingIceRef.current.splice(0);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    }
  };

  const ensureMediaAndPeer = (isVideo: boolean): Promise<RTCPeerConnection> => {
    if (pcRef.current) return Promise.resolve(pcRef.current);
    if (mediaInitPromiseRef.current) return mediaInitPromiseRef.current;

    const promise = (async () => {
      if (!localStreamRef.current && navigator.mediaDevices?.getUserMedia) {
        markMediaPermissionsPromptedOnce();
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: isVideo,
          });
          if (endedRef.current) {
            stream.getTracks().forEach((t) => t.stop());
          } else {
            localStreamRef.current = stream;
            if (localVideoRef.current && isVideo) {
              localVideoRef.current.srcObject = stream;
              void localVideoRef.current.play().catch(() => {});
            }
          }
        } catch {
          if (!endedRef.current) {
            setMediaNotice('Mikrofon və ya kamera icazəsi alınmadı; səs əlaqəsi məhduddur.');
          }
        }
      }

      if (!pcRef.current) {
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        });
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => {
            pc.addTrack(track, localStreamRef.current!);
          });
        }
        pc.ontrack = (event) => {
          const remoteStream = event.streams[0] || new MediaStream([event.track]);
          if (session.callType !== 'audio') {
            if (remoteStream.getVideoTracks().length > 0 || event.track.kind === 'video') {
              setHasRemoteVideo(true);
            }
            event.track.onunmute = () => {
              if (event.track.kind === 'video') setHasRemoteVideo(true);
            };
            event.track.onmute = () => {
              if (event.track.kind === 'video') {
                setHasRemoteVideo(
                  remoteStream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted)
                );
              }
            };
            if (remoteVideoRef.current) {
              remoteVideoRef.current.srcObject = remoteStream;
              void remoteVideoRef.current.play().catch(() => {});
            }
          }
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = remoteStream;
            void remoteAudioRef.current.play().catch(() => {});
          }
        };
        pc.onicecandidate = (event) => {
          if (event.candidate) {
            sendSignal({
              type: 'webrtc:ice',
              callId: session.callId,
              targetUids: session.targetUids,
              candidate: event.candidate.toJSON(),
            });
          }
        };
        pcRef.current = pc;
      }
      return pcRef.current;
    })();

    mediaInitPromiseRef.current = promise;
    return promise;
  };

  useEffect(() => {
    endedRef.current = false;
    const wantsVideo = session.callType !== 'audio';
    void ensureMediaAndPeer(wantsVideo);

    setRtcListener(async (ev) => {
      if (ev.callId !== session.callId || endedRef.current) return;

      try {
        if (ev.type === 'call:accept') {
          setStatus('active');
          void updateCallRecordStatus(session.callId, 'active', 0);
          const pc = await ensureMediaAndPeer(wantsVideo);
          if (endedRef.current) return;
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal({
            type: 'webrtc:offer',
            callId: session.callId,
            targetUids: session.targetUids,
            sdp: offer,
          });
        } else if (ev.type === 'webrtc:offer' && ev.sdp) {
          setStatus('active');
          const pc = await ensureMediaAndPeer(wantsVideo);
          if (endedRef.current) return;
          await pc.setRemoteDescription(new RTCSessionDescription(ev.sdp));
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({
            type: 'webrtc:answer',
            callId: session.callId,
            targetUids: session.targetUids,
            sdp: answer,
          });
        } else if (ev.type === 'webrtc:answer' && ev.sdp && pcRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(ev.sdp));
          await flushPendingIce(pcRef.current);
        } else if (ev.type === 'webrtc:ice' && ev.candidate) {
          if (pcRef.current?.remoteDescription) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(ev.candidate));
            } catch {
              // ignore stale ICE
            }
          } else {
            pendingIceRef.current.push(ev.candidate);
          }
        } else if (ev.type === 'call:decline' || ev.type === 'call:end') {
          if (!endedRef.current) {
            endedRef.current = true;
            setStatus('ended');
            cleanupMedia();
            onClose();
          }
        }
      } catch {
        setMediaNotice('Bağlantı qurularkən xəta baş verdi.');
      }
    });

    return () => {
      endedRef.current = true;
      setRtcListener(null);
      cleanupMedia();
    };
  }, [session.callId]);

  useEffect(() => {
    if (status !== 'active') return;
    const id = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  useEffect(() => {
    if (session.direction !== 'outgoing' || status !== 'ringing') return;
    const timer = window.setTimeout(() => {
      void handleDeclineOrEnd();
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [session.direction, status]);

  const handleAccept = async () => {
    setStatus('active');
    try {
      await ensureMediaAndPeer(session.callType !== 'audio');
      if (endedRef.current) return;
      sendSignal({
        type: 'call:accept',
        callId: session.callId,
        targetUids: session.targetUids,
      });
      void updateCallRecordStatus(session.callId, 'active', 0);
    } catch {
      setMediaNotice('Zəngə qoşulmaq mümkün olmadı.');
    }
  };

  const handleDeclineOrEnd = async () => {
    if (endedRef.current) return;
    endedRef.current = true;
    const isDecline = session.direction === 'incoming' && status === 'ringing';
    sendSignal({
      type: isDecline ? 'call:decline' : 'call:end',
      callId: session.callId,
      targetUids: session.targetUids,
    });
    const finalStatus = isDecline
      ? 'declined'
      : status === 'active'
        ? 'ended'
        : 'missed';
    void updateCallRecordStatus(session.callId, finalStatus, elapsedRef.current);
    cleanupMedia();
    onClose();
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    if (remoteAudioRef.current) remoteAudioRef.current.muted = !next;
    if (remoteVideoRef.current) remoteVideoRef.current.muted = !next;
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/95 backdrop-blur-md flex flex-col items-center justify-between px-6 pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] text-white">
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* Top info */}
      <div className="w-full max-w-xl flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-zinc-300">
          {session.callType === 'group' && <Users className="w-4 h-4 text-rose-500" />}
          <span>
            {session.callType === 'video'
              ? 'Video zəng'
              : session.callType === 'group'
                ? `Qrup zəngi (${session.participantCount})`
                : 'Səsli zəng'}
          </span>
        </div>
        <span className="text-xs font-mono tabular-nums text-zinc-400">
          {status === 'active'
            ? formatDuration(elapsedSec)
            : status === 'ringing'
              ? session.direction === 'incoming'
                ? 'Gələn zəng...'
                : 'Zəng edilir...'
              : 'Bitdi'}
        </span>
      </div>

      {/* Main stage */}
      <div className="relative w-full max-w-2xl flex-1 my-6 rounded-3xl overflow-hidden bg-zinc-900 border border-zinc-800 flex items-center justify-center">
        {session.callType !== 'audio' && (
          <video
            ref={remoteVideoRef}
            data-allow-multi-play="true"
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
        )}

        {!(session.callType !== 'audio' && status === 'active' && hasRemoteVideo) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 pointer-events-none">
            <UserAvatar src={session.peerAvatar} name={session.peerName} size="xl" />
            <div className="text-center">
              <h2 className="font-display text-2xl font-bold">{session.peerName}</h2>
              <p className="text-sm text-zinc-400 mt-1">
                {status === 'active'
                  ? `Bağlantı aktiv · ${formatDuration(elapsedSec)}`
                  : session.direction === 'incoming'
                    ? 'Zəngi qəbul etmək üçün cavab verin'
                    : 'Qarşı tərəfin cavabı gözlənilir...'}
              </p>
              {mediaNotice && (
                <p className="text-xs text-amber-400 mt-2 max-w-xs mx-auto">
                  {mediaNotice}
                </p>
              )}
            </div>
          </div>
        )}

        {session.callType !== 'audio' && status === 'active' && hasRemoteVideo && mediaNotice && (
          <div className="absolute top-3 left-3 right-3 text-center pointer-events-none">
            <span className="inline-block px-3 py-1 rounded-full bg-black/65 text-[11px] text-amber-300">
              {mediaNotice}
            </span>
          </div>
        )}

        {session.callType !== 'audio' && (
          <video
            ref={localVideoRef}
            data-allow-multi-play="true"
            autoPlay
            muted
            playsInline
            className={`absolute bottom-4 right-4 w-28 sm:w-36 aspect-[3/4] rounded-2xl object-cover border border-zinc-700 bg-zinc-950 shadow-xl ${
              camOff ? 'opacity-20' : ''
            }`}
          />
        )}
      </div>

      {/* Call Controls */}
      <div className="flex items-center gap-4">
        {session.direction === 'incoming' && status === 'ringing' ? (
          <>
            <button
              type="button"
              onClick={() => void handleDeclineOrEnd()}
              aria-label="Rədd et"
              className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-700 flex items-center justify-center cursor-pointer transition-colors"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => void handleAccept()}
              aria-label="Cavab ver"
              className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center cursor-pointer transition-colors"
            >
              <Phone className="w-6 h-6" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micMuted ? 'Mikrofonu aç' : 'Mikrofonu bağla'}
              className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                micMuted ? 'bg-rose-600 text-white' : 'bg-zinc-800 hover:bg-zinc-700'
              }`}
            >
              {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            {session.callType !== 'audio' && (
              <button
                type="button"
                onClick={toggleCam}
                aria-label={camOff ? 'Kameranı aç' : 'Kameranı bağla'}
                className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  camOff ? 'bg-rose-600 text-white' : 'bg-zinc-800 hover:bg-zinc-700'
                }`}
              >
                {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
            )}
            <button
              type="button"
              onClick={toggleSpeaker}
              aria-label={speakerOn ? 'Səsi bağla' : 'Səsi aç'}
              className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                !speakerOn ? 'bg-zinc-700 text-zinc-300' : 'bg-zinc-800 hover:bg-zinc-700'
              }`}
            >
              {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => void handleDeclineOrEnd()}
              aria-label="Zəngi bitir"
              className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-700 flex items-center justify-center cursor-pointer transition-colors"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
