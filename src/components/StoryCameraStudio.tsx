import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Film,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  Users,
  UserCheck,
  Globe,
  Wand2,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { FILTER_PRESETS, getFilterClass } from '../lib/validation';
import {
  isPermissionDeniedError,
  markMediaPermissionsPromptedOnce,
} from '../lib/mediaPermissions';
import type { FilterPreset, LiveAudience, MediaType } from '../types';
import {
  FALLBACK_REAL_TRACKS,
  fetchTrendingMusic,
  formatMusicLabel,
  type RealMusicTrack,
} from '../lib/musicCatalog';
import {
  buildEffectiveVideoFilter,
  getLiveFaceEffectById,
} from '../lib/liveFaceEffects';
import { LiveFaceEffectsOverlay } from './LiveFaceEffectsOverlay';
import { LiveFaceEffectsPicker } from './LiveFaceEffectsPicker';
import { MusicLibraryPicker } from './MusicLibraryPicker';
import { formatRemainingBlockTimeAz } from '../lib/moderationService';

export type StudioCreationMode =
  | 'post'
  | 'story'
  | 'instants'
  | 'reels'
  | 'canli';

export type AudienceOption = 'everyone' | 'friends' | 'close_friends';

export interface StudioCaptureResult {
  file: File;
  mediaType: MediaType;
  mode: StudioCreationMode;
  filterName: FilterPreset;
  audience: AudienceOption;
  musicTrack: string;
  retouch: boolean;
  greenScreen: string;
}

export interface LiveSetupPayload {
  stream: MediaStream | null;
  title: string;
  audience: LiveAudience;
  filterName: FilterPreset;
  retouch: boolean;
  faceEffectId?: string;
  faceEffectIntensity?: number;
}

interface StoryCameraStudioProps {
  mode: StudioCreationMode;
  onModeChange: (next: StudioCreationMode) => void;
  onClose: () => void;
  onCaptureReady: (result: StudioCaptureResult) => void;
  onOpenGalleryFile: (file: File, studioMeta: Omit<StudioCaptureResult, 'file' | 'mediaType'>) => void;
  onStartLive?: (payload: LiveSetupPayload) => void;
  liveBlockedUntilMs?: number;
  accountBlockedUntilMs?: number;
}

const STUDIO_MODES: { id: StudioCreationMode; label: string }[] = [
  { id: 'post', label: 'PAYLAŞIM' },
  { id: 'story', label: 'HEKAYƏ' },
  { id: 'instants', label: 'INSTANTS' },
  { id: 'reels', label: 'REELS VİDEOSU' },
  { id: 'canli', label: 'CANLI' },
];

const AUDIENCE_OPTIONS: {
  id: AudienceOption;
  label: string;
  desc: string;
}[] = [
  { id: 'friends', label: 'Dostlar', desc: 'Səni izləyən dostların' },
  { id: 'everyone', label: 'Hər kəs', desc: 'Bütün VipAura istifadəçiləri' },
  { id: 'close_friends', label: 'Yaxın dostlar', desc: 'Seçilmiş yaxın çevrən' },
];

// Music tracks are loaded dynamically from the 50K+ real music catalog

const GREEN_SCREENS: { id: string; label: string; bgClass: string }[] = [
  { id: 'none', label: 'Yoxdur', bgClass: 'bg-black' },
  {
    id: 'baku',
    label: 'Gecə Bakı',
    bgClass: 'bg-gradient-to-br from-slate-950 via-blue-950 to-amber-900',
  },
  {
    id: 'neon',
    label: 'Neon Aura',
    bgClass: 'bg-gradient-to-br from-fuchsia-950 via-purple-900 to-indigo-950',
  },
  {
    id: 'gold',
    label: 'Qızıl Saat',
    bgClass: 'bg-gradient-to-br from-amber-900 via-rose-900 to-zinc-950',
  },
  {
    id: 'studio',
    label: 'Studiyada',
    bgClass: 'bg-gradient-to-b from-zinc-800 via-zinc-900 to-black',
  },
];

const DURATION_OPTIONS = [15, 30, 60, 1800] as const;

const LIVE_AUDIENCE_OPTIONS: {
  id: LiveAudience;
  label: string;
  desc: string;
}[] = [
  { id: 'everyone', label: 'İctimai', desc: 'Hər kəs qoşula bilər' },
  { id: 'friends', label: 'Dostlar', desc: 'Səni izləyənlər görə bilər' },
  { id: 'close_friends', label: 'Yaxın dostlar', desc: 'Yalnız yaxın çevrə' },
  { id: 'practice', label: 'Məşq', desc: 'Yalnız özün üçün sınaq yayımı' },
];

export function StoryCameraStudio({
  mode,
  onModeChange,
  onClose,
  onCaptureReady,
  onOpenGalleryFile,
  onStartLive,
  liveBlockedUntilMs = 0,
  accountBlockedUntilMs = 0,
}: StoryCameraStudioProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const keepStreamOnUnmountRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const teleprompterScrollRef = useRef<HTMLDivElement | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const liveCountdownRef = useRef<number | null>(null);
  const abortOnStopRef = useRef(false);
  const cameraSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraLoading, setCameraLoading] = useState(true);

  const [flashOn, setFlashOn] = useState(false);
  const [flashPulse, setFlashPulse] = useState(false);
  const [torchActive, setTorchActive] = useState(false);
  const [torchSupported, setTorchSupported] = useState<boolean | null>(null);
  const [flashNotice, setFlashNotice] = useState('');
  const flashNoticeTimerRef = useRef<number | null>(null);
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const [timerSec, setTimerSec] = useState<0 | 3 | 10>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [ultraHd, setUltraHd] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [mirrorFront, setMirrorFront] = useState(true);

  const [audience, setAudience] = useState<AudienceOption>('friends');
  const [audienceOpen, setAudienceOpen] = useState(false);

  const [liveTitle, setLiveTitle] = useState('');
  const [liveAudience, setLiveAudience] = useState<LiveAudience>('everyone');
  const [liveCountdown, setLiveCountdown] = useState<number | null>(null);

  const [activeToolPanel, setActiveToolPanel] = useState<
    'none' | 'music' | 'effects' | 'greenscreen' | 'teleprompter' | 'settings' | 'live_title' | 'live_audience'
  >('none');
  const [musicTrack, setMusicTrack] = useState('Musisiz');
  const [quickTracks, setQuickTracks] = useState<RealMusicTrack[]>(() =>
    FALLBACK_REAL_TRACKS.slice(0, 8)
  );
  const [musicPickerOpen, setMusicPickerOpen] = useState(false);
  const [filterName, setFilterName] = useState<FilterPreset>('Normal');
  const [faceEffectId, setFaceEffectId] = useState<string>('none');
  const [faceEffectIntensity, setFaceEffectIntensity] = useState<number>(85);
  const [facePickerOpen, setFacePickerOpen] = useState(false);
  const [greenScreen, setGreenScreen] = useState('none');
  const [retouch, setRetouch] = useState(false);
  const [maxDurationSec, setMaxDurationSec] = useState<(typeof DURATION_OPTIONS)[number]>(15);

  const [captureKind, setCaptureKind] = useState<'photo' | 'video'>(
    mode === 'reels' || mode === 'canli' ? 'video' : 'photo'
  );
  const [recording, setRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const [liveActive, setLiveActive] = useState(false);

  const [teleprompterOn, setTeleprompterOn] = useState(false);
  const [teleprompterPlaying, setTeleprompterPlaying] = useState(false);
  const [teleprompterText, setTeleprompterText] = useState(
    'Salam dostlar! Bu gün VipAura-da yeni anları sizinlə bölüşürəm...'
  );

  useEffect(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdown(null);
    }
    if (liveCountdownRef.current !== null) {
      window.clearInterval(liveCountdownRef.current);
      liveCountdownRef.current = null;
      setLiveCountdown(null);
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      abortOnStopRef.current = true;
      mediaRecorderRef.current.stop();
      setRecording(false);
      setLiveActive(false);
    }
    if (mode === 'reels' || mode === 'canli') {
      setCaptureKind('video');
    } else if (mode === 'instants') {
      setCaptureKind('photo');
    }
    setActiveToolPanel('none');
    setAudienceOpen(false);
  }, [mode]);

  useEffect(() => {
    let cancelled = false;
    void fetchTrendingMusic('all', 0, 10)
      .then((res) => {
        if (!cancelled && res.tracks.length > 0) {
          setQuickTracks(res.tracks);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const showFlashNotice = useCallback((message: string, durationMs = 2600) => {
    setFlashNotice(message);
    if (flashNoticeTimerRef.current !== null) {
      window.clearTimeout(flashNoticeTimerRef.current);
    }
    flashNoticeTimerRef.current = window.setTimeout(() => {
      flashNoticeTimerRef.current = null;
      if (isMountedRef.current) {
        setFlashNotice('');
      }
    }, durationMs);
  }, []);

  const applyTorchToTrack = useCallback(
    async (
      track: MediaStreamTrack | undefined,
      enable: boolean
    ): Promise<'on' | 'off' | 'unsupported'> => {
      if (!track || track.readyState !== 'live') {
        return 'unsupported';
      }
      const caps = track.getCapabilities?.() as
        | (MediaTrackCapabilities & { torch?: boolean })
        | undefined;

      // On Chrome/Android some devices expose torch in capabilities, while others
      // accept applyConstraints({ advanced: [{ torch }] }) directly on rear lenses.
      if (caps && 'torch' in caps && caps.torch === false && enable) {
        return 'unsupported';
      }
      try {
        await track.applyConstraints({
          advanced: [{ torch: enable } as MediaTrackConstraintSet],
        });
        const settings = track.getSettings?.() as
          | (MediaTrackSettings & { torch?: boolean })
          | undefined;
        if (settings && typeof settings.torch === 'boolean' && settings.torch !== enable) {
          return enable ? 'unsupported' : 'off';
        }
        return enable ? 'on' : 'off';
      } catch {
        return enable ? 'unsupported' : 'off';
      }
    },
    []
  );

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          if (t.kind === 'video' && t.readyState === 'live') {
            const caps = t.getCapabilities?.() as
              | (MediaTrackCapabilities & { torch?: boolean })
              | undefined;
            if (caps?.torch) {
              void t
                .applyConstraints({
                  advanced: [{ torch: false } as MediaTrackConstraintSet],
                })
                .catch(() => {});
            }
          }
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    setTorchActive(false);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const attachStreamToVideo = useCallback(async (stream: MediaStream) => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = true;
    vid.playsInline = true;
    if (vid.srcObject !== stream) {
      vid.srcObject = stream;
    }
    await vid.play().catch(() => {});
  }, []);

  const startCamera = useCallback(async () => {
    const seq = ++cameraSeqRef.current;
    setCameraLoading(true);
    setCameraError('');
    stopCameraStream();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      if (cameraSeqRef.current === seq && isMountedRef.current) {
        setCameraReady(false);
        setCameraLoading(false);
        setCameraError('Bu cihazda və ya brauzerdə kamera dəstəklənmir. Qalereyadan fayl seçin.');
      }
      return;
    }

    const attempts: MediaStreamConstraints[] = [
      {
        video: {
          facingMode: { ideal: facingMode },
          width: ultraHd ? { ideal: 1920 } : { ideal: 1280 },
          height: ultraHd ? { ideal: 1080 } : { ideal: 720 },
        },
        audio: micEnabled,
      },
      {
        video: { facingMode: { ideal: facingMode } },
        audio: false,
      },
      ...(micEnabled ? [{ video: true, audio: true } as MediaStreamConstraints] : []),
      { video: true, audio: false },
    ];

    let acquiredStream: MediaStream | null = null;
    let lastError: unknown = null;
    markMediaPermissionsPromptedOnce();

    for (const constraints of attempts) {
      try {
        const candidate = await navigator.mediaDevices.getUserMedia(constraints);
        if (!isMountedRef.current || cameraSeqRef.current !== seq) {
          candidate.getTracks().forEach((t) => t.stop());
          return;
        }
        acquiredStream = candidate;
        break;
      } catch (err) {
        lastError = err;
        // If audio+video was denied, still try video-only before declaring camera blocked
        if (isPermissionDeniedError(err) && !constraints.audio) {
          break;
        }
      }
    }

    if (!isMountedRef.current || cameraSeqRef.current !== seq) {
      return;
    }

    if (acquiredStream) {
      streamRef.current = acquiredStream;
      await attachStreamToVideo(acquiredStream);
      const videoTrack = acquiredStream.getVideoTracks()[0];
      const caps = videoTrack?.getCapabilities?.() as
        | (MediaTrackCapabilities & { torch?: boolean })
        | undefined;
      if (isMountedRef.current && cameraSeqRef.current === seq) {
        setTorchSupported(caps && 'torch' in caps ? Boolean(caps.torch) : null);
        setTorchActive(false);
        setCameraReady(true);
        setCameraError('');
        setCameraLoading(false);
      }
      return;
    }

    const errName =
      lastError && typeof lastError === 'object' && 'name' in lastError
        ? String((lastError as { name?: unknown }).name)
        : '';

    let message = 'Kamera açılmadı. İcazə verin və ya qalereyadan şəkil/video seçin.';
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
      message = 'Kamera və ya mikrofon icazəsi bloklanıb. Telefon / brauzer parametrlərindən (⋮ → Sayt parametrləri) Kamera və Mikrofon icazəsini aktiv edib yenidən açın.';
    } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      message = 'Bu cihazda aktiv kamera tapılmadı. Qalereyadan şəkil və ya video seçə bilərsiniz.';
    } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
      message = 'Kamera hazırda başqa tətbiq tərəfindən istifadə olunur. Bağlayıb yenidən cəhd edin.';
    }

    setCameraReady(false);
    setCameraError(message);
    setCameraLoading(false);
  }, [attachStreamToVideo, facingMode, micEnabled, stopCameraStream, ultraHd]);

  useEffect(() => {
    isMountedRef.current = true;
    keepStreamOnUnmountRef.current = false;
    void startCamera();
    return () => {
      isMountedRef.current = false;
      cameraSeqRef.current += 1;
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (liveCountdownRef.current !== null) {
        window.clearInterval(liveCountdownRef.current);
        liveCountdownRef.current = null;
      }
      if (flashNoticeTimerRef.current !== null) {
        window.clearTimeout(flashNoticeTimerRef.current);
        flashNoticeTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        abortOnStopRef.current = true;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (!keepStreamOnUnmountRef.current) {
        stopCameraStream();
      }
    };
  }, [startCamera, stopCameraStream]);

  // Rebind active stream whenever switching between Instants and fullscreen video elements (including Canlı)
  useEffect(() => {
    const stream = streamRef.current;
    const hasLiveTrack = Boolean(
      stream && stream.getVideoTracks().some((t) => t.readyState === 'live')
    );
    if (hasLiveTrack && stream) {
      void attachStreamToVideo(stream);
    } else if (!cameraLoading && !cameraError) {
      void startCamera();
    }
  }, [mode, cameraReady, cameraLoading, cameraError, attachStreamToVideo, startCamera]);

  // Re-apply flash/torch whenever flashOn, cameraReady, or facingMode changes
  useEffect(() => {
    if (!cameraReady) {
      setTorchActive(false);
      return;
    }
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') {
      setTorchActive(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        if (!flashOn) {
          await applyTorchToTrack(track, false);
          if (!cancelled && isMountedRef.current) {
            setTorchActive(false);
          }
          return;
        }
        const res = await applyTorchToTrack(track, true);
        if (cancelled || !isMountedRef.current) return;
        if (res === 'on') {
          setTorchActive(true);
          setTorchSupported(true);
        } else {
          setTorchActive(false);
          if (facingMode === 'environment') {
            setTorchSupported(false);
          }
        }
      })();
    }, flashOn ? 160 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [applyTorchToTrack, cameraReady, facingMode, flashOn]);

  const handleToggleFlash = useCallback(async () => {
    const next = !flashOn;
    setFlashOn(next);

    const track = streamRef.current?.getVideoTracks()[0];
    if (!next) {
      await applyTorchToTrack(track, false);
      if (isMountedRef.current) {
        setTorchActive(false);
        showFlashNotice('Fənər söndürüldü', 1600);
      }
      return;
    }

    if (!cameraReady || !track || track.readyState !== 'live') {
      showFlashNotice('Kamera açılan kimi fənər aktiv olacaq');
      return;
    }

    // Execute directly inside the user click gesture for best Android Chrome compatibility
    const res = await applyTorchToTrack(track, true);
    if (!isMountedRef.current) return;

    if (res === 'on') {
      setTorchActive(true);
      setTorchSupported(true);
      showFlashNotice('Fənər yandırıldı', 1800);
      return;
    }

    // Graceful fallback when hardware torch isn't available (e.g. front camera / unsupported lens)
    setTorchActive(false);
    if (facingMode === 'user') {
      showFlashNotice('Ön kamera: ekran işığı aktivdir', 3200);
    } else {
      setTorchSupported(false);
      showFlashNotice('Bu brauzer/kamera fənəri dəstəkləmir — ekran işığı aktivdir', 3200);
    }
  }, [applyTorchToTrack, cameraReady, facingMode, flashOn, showFlashNotice]);

  // Teleprompter auto-scroll
  useEffect(() => {
    if (!teleprompterOn || !teleprompterPlaying) return;
    const id = window.setInterval(() => {
      const el = teleprompterScrollRef.current;
      if (!el) return;
      el.scrollTop += 1;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight) {
        el.scrollTop = 0;
      }
    }, 45);
    return () => window.clearInterval(id);
  }, [teleprompterOn, teleprompterPlaying]);

  const finishRecordingAndEmit = useCallback(() => {
    const chunks = recordedChunksRef.current;
    if (chunks.length === 0) return;
    const mimeType =
      mediaRecorderRef.current?.mimeType || 'video/webm';
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type: mimeType });
    const file = new File([blob], `vipaura-${mode}-${Date.now()}.${ext}`, {
      type: mimeType,
    });
    recordedChunksRef.current = [];
    onCaptureReady({
      file,
      mediaType: 'video',
      mode,
      filterName,
      audience,
      musicTrack,
      retouch,
      greenScreen,
    });
  }, [audience, filterName, greenScreen, mode, musicTrack, onCaptureReady, retouch]);

  const stopRecording = useCallback(() => {
    setRecording(false);
    setLiveActive(false);
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
  }, []);

  // Recording elapsed timer
  useEffect(() => {
    if (!recording) {
      setRecordElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setRecordElapsedSec((prev) => {
        const next = prev + 1;
        if (next >= maxDurationSec && mode !== 'canli') {
          stopRecording();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [recording, maxDurationSec, mode, stopRecording]);

  const capturePhoto = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !cameraReady || video.videoWidth === 0) {
      fileInputRef.current?.click();
      return;
    }
    if (flashOn) {
      setFlashPulse(true);
      window.setTimeout(() => setFlashPulse(false), 220);
    }

    const canvas = document.createElement('canvas');
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    canvas.width = vw;
    canvas.height = vh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const filterParts: string[] = [];
    if (filterName === 'Clarendon') filterParts.push('contrast(1.18) saturate(1.25)');
    if (filterName === 'Gingham') filterParts.push('brightness(1.05) hue-rotate(-8deg) saturate(0.88)');
    if (filterName === 'Lark') filterParts.push('contrast(0.95) brightness(1.08) saturate(1.12)');
    if (filterName === 'Moon') filterParts.push('grayscale(1) contrast(1.12) brightness(1.04)');
    if (filterName === 'Valencia') filterParts.push('contrast(1.08) brightness(1.04) sepia(0.14) saturate(1.18)');
    if (retouch) filterParts.push('brightness(1.07) contrast(1.02) saturate(1.08)');
    ctx.filter = filterParts.length > 0 ? filterParts.join(' ') : 'none';

    ctx.save();
    if (facingMode === 'user' && mirrorFront) {
      ctx.translate(vw, 0);
      ctx.scale(-1, 1);
    }
    const cropW = vw / zoom;
    const cropH = vh / zoom;
    const sx = (vw - cropW) / 2;
    const sy = (vh - cropH) / 2;
    ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, vw, vh);
    ctx.restore();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (!blob) return;
    const file = new File([blob], `vipaura-${mode}-${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    onCaptureReady({
      file,
      mediaType: 'image',
      mode,
      filterName,
      audience,
      musicTrack,
      retouch,
      greenScreen,
    });
  }, [
    audience,
    cameraReady,
    facingMode,
    filterName,
    flashOn,
    greenScreen,
    mirrorFront,
    mode,
    musicTrack,
    onCaptureReady,
    retouch,
    zoom,
  ]);

  const startVideoRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || !cameraReady) {
      void startCamera();
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setCameraError('Bu brauzerdə canlı video qeydi dəstəklənmir. Qalereyadan video seçin.');
      return;
    }
    try {
      const candidateMimes = [
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9',
        'video/webm',
      ];
      const preferredMime = candidateMimes.find((m) =>
        typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)
      );
      let recorder: MediaRecorder;
      try {
        recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }
      recordedChunksRef.current = [];
      abortOnStopRef.current = false;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        if (abortOnStopRef.current) {
          abortOnStopRef.current = false;
          recordedChunksRef.current = [];
          return;
        }
        finishRecordingAndEmit();
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      if (mode === 'canli') {
        setLiveActive(true);
      }
    } catch {
      fileInputRef.current?.click();
    }
  }, [cameraReady, finishRecordingAndEmit, mode, startCamera]);

  const nowMs = Date.now();
  const isAccountBlocked = accountBlockedUntilMs > nowMs;
  const isLiveBlocked = liveBlockedUntilMs > nowMs;
  const activeModeBlocked = isAccountBlocked || (mode === 'canli' && isLiveBlocked);

  const startLiveBroadcastCountdown = useCallback(() => {
    if (isAccountBlocked || isLiveBlocked) return;
    if (!onStartLive) {
      startVideoRecording();
      return;
    }
    if (liveCountdownRef.current !== null) return;
    setActiveToolPanel('none');
    setLiveCountdown(3);
    let rem = 3;
    liveCountdownRef.current = window.setInterval(() => {
      rem -= 1;
      if (rem <= 0) {
        if (liveCountdownRef.current !== null) {
          window.clearInterval(liveCountdownRef.current);
          liveCountdownRef.current = null;
        }
        setLiveCountdown(null);
        keepStreamOnUnmountRef.current = true;
        onStartLive({
          stream: streamRef.current,
          title: liveTitle.trim(),
          audience: liveAudience,
          filterName,
          retouch,
          faceEffectId,
          faceEffectIntensity,
        });
      } else {
        setLiveCountdown(rem);
      }
    }, 1000);
  }, [faceEffectId, faceEffectIntensity, filterName, liveAudience, liveTitle, onStartLive, retouch, startVideoRecording]);

  const executeShutterAction = useCallback(() => {
    if (recording) {
      stopRecording();
      return;
    }
    if (mode === 'canli') {
      startLiveBroadcastCountdown();
      return;
    }
    if (mode === 'reels' || captureKind === 'video') {
      startVideoRecording();
    } else {
      void capturePhoto();
    }
  }, [
    captureKind,
    capturePhoto,
    mode,
    recording,
    startLiveBroadcastCountdown,
    startVideoRecording,
    stopRecording,
  ]);

  const handleShutterClick = () => {
    if (activeModeBlocked) return;
    if (countdown !== null || liveCountdown !== null) return;
    if (recording) {
      stopRecording();
      return;
    }
    if (!cameraReady) {
      if (mode === 'canli') {
        void startCamera();
      } else {
        fileInputRef.current?.click();
      }
      return;
    }
    if (mode === 'canli') {
      startLiveBroadcastCountdown();
      return;
    }
    if (timerSec > 0) {
      setCountdown(timerSec);
      let rem = timerSec;
      countdownTimerRef.current = window.setInterval(() => {
        rem -= 1;
        if (rem <= 0) {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setCountdown(null);
          executeShutterAction();
        } else {
          setCountdown(rem);
        }
      }, 1000);
      return;
    }
    executeShutterAction();
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const cycleDuration = () => {
    const idx = DURATION_OPTIONS.indexOf(maxDurationSec);
    setMaxDurationSec(DURATION_OPTIONS[(idx + 1) % DURATION_OPTIONS.length]);
  };

  const durationBadgeLabel =
    maxDurationSec >= 60
      ? maxDurationSec === 1800
        ? '30d'
        : `${maxDurationSec / 60}d`
      : String(maxDurationSec);

  const selectedAudience =
    AUDIENCE_OPTIONS.find((a) => a.id === audience) || AUDIENCE_OPTIONS[0];
  const selectedGreenScreen =
    GREEN_SCREENS.find((g) => g.id === greenScreen) || GREEN_SCREENS[0];

  const isInstants = mode === 'instants';
  const showLeftTools = mode === 'story' || mode === 'reels' || mode === 'canli';
  const liveFilterClass = getFilterClass(filterName);
  const activeFaceEffect = getLiveFaceEffectById(faceEffectId);
  const effectiveVideoFilter = buildEffectiveVideoFilter(
    undefined,
    retouch ? 45 : 0,
    activeFaceEffect,
    faceEffectIntensity
  );

  return (
    <div
      className={`relative w-full h-full min-h-[580px] sm:min-h-[680px] flex flex-col justify-between overflow-hidden select-none text-white ${selectedGreenScreen.bgClass}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/x-m4v,video/webm,video/quicktime,video/x-matroska,.mp4,.m4v,.mov,.webm,.mkv"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onOpenGalleryFile(f, {
              mode,
              filterName,
              audience,
              musicTrack,
              retouch,
              greenScreen,
            });
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Flash white pulse */}
      {flashPulse && (
        <div className="absolute inset-0 z-40 bg-white/95 pointer-events-none" />
      )}

      {/* Front-camera / fallback screen fill-light ring when flash is on without LED torch */}
      {flashOn && !torchActive && cameraReady && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-10 pointer-events-none border-[14px] sm:border-[18px] border-white/85 shadow-[inset_0_0_80px_40px_rgba(255,255,255,0.65)] transition-opacity duration-200"
        />
      )}

      {/* Fullscreen Video Layer (for Story, Reels, Canli) */}
      {!isInstants && (
        <div
          className={`absolute inset-0 flex items-center justify-center ${
            greenScreen !== 'none' ? 'p-6 sm:p-10' : ''
          }`}
        >
          <div
            className={`relative w-full h-full overflow-hidden ${
              greenScreen !== 'none'
                ? 'rounded-3xl border-2 border-white/25 shadow-2xl'
                : ''
            } bg-zinc-950`}
          >
            <video
              ref={videoRef}
              data-allow-multi-play="true"
              autoPlay
              playsInline
              muted
              style={{
                transform: `${
                  facingMode === 'user' && mirrorFront ? 'scaleX(-1) ' : ''
                }scale(${zoom})`,
                filter: effectiveVideoFilter !== 'none' ? effectiveVideoFilter : undefined,
              }}
              className={`w-full h-full object-cover transition-transform duration-200 ${liveFilterClass} ${
                cameraReady ? 'opacity-100' : 'opacity-0'
              }`}
            />

            <LiveFaceEffectsOverlay
              videoRef={videoRef}
              effect={activeFaceEffect}
              intensity={faceEffectIntensity}
              mirrored={facingMode === 'user' && mirrorFront}
              active={cameraReady && Boolean(activeFaceEffect)}
            />

            {!cameraReady && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center px-5 py-20 text-center bg-gradient-to-b from-zinc-900 via-zinc-950 to-black">
                {cameraLoading ? (
                  <div className="flex flex-col items-center gap-3">
                    <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
                    <p className="text-xs text-zinc-400">Kamera hazırlanır...</p>
                  </div>
                ) : (
                  <div className="w-full max-w-[300px] rounded-2xl border border-white/10 bg-zinc-900/95 p-5 shadow-2xl flex flex-col items-center gap-3.5">
                    <div className="w-14 h-14 rounded-full bg-white/10 flex items-center justify-center">
                      <Camera className="w-6 h-6 text-zinc-200" />
                    </div>
                    <p className="text-xs text-zinc-200 leading-relaxed">
                      {cameraError}
                    </p>
                    <div className="w-full flex flex-col gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                        Kameranı yenidən aç
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-white text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4" />
                        Qalereyadan şəkil / video seç
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top Controls Bar */}
      <div className="relative z-20 px-4 pt-4 pb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Bağla"
          className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center hover:bg-black/70 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {isInstants ? (
          <div className="text-sm font-bold tracking-tight">Yeni Instants</div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleFlash()}
              aria-label={flashOn ? 'Fənəri söndür' : 'Fənəri yandır'}
              aria-pressed={flashOn}
              title={
                flashOn
                  ? torchActive
                    ? 'Fənər açıqdır'
                    : 'Ekran işığı açıqdır'
                  : 'Fənəri yandır'
              }
              className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer transition-all active:scale-90 ${
                flashOn
                  ? 'bg-amber-400 text-zinc-950 ring-2 ring-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.8)]'
                  : 'bg-black/45 text-white hover:bg-black/65'
              }`}
            >
              {flashOn ? (
                <Zap className="w-4 h-4 fill-zinc-950" />
              ) : (
                <ZapOff className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))
              }
              aria-label="Yaxınlaşdırma"
              className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-md text-xs font-bold flex items-center justify-center cursor-pointer tabular-nums"
            >
              {zoom}x
            </button>
            <button
              type="button"
              onClick={() =>
                setTimerSec((t) => (t === 0 ? 3 : t === 3 ? 10 : 0))
              }
              aria-label="Taymer"
              className={`px-2.5 h-9 rounded-full backdrop-blur-md text-xs font-bold flex items-center justify-center gap-1 cursor-pointer tabular-nums ${
                timerSec > 0 ? 'bg-rose-600 text-white' : 'bg-black/45 text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              {timerSec > 0 && <span>{timerSec}s</span>}
            </button>
          </div>
        )}

        {isInstants ? (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Qalereya"
            className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center hover:bg-black/70 cursor-pointer"
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              setActiveToolPanel((p) => (p === 'settings' ? 'none' : 'settings'))
            }
            aria-label="Kamera tənzimləmələri"
            className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center hover:bg-black/70 cursor-pointer"
          >
            <Settings className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Active Music / Live Title / Recording Badges */}
      <div className="relative z-20 px-4 flex flex-col items-center gap-2 pointer-events-none">
        {flashNotice && (
          <div className="pointer-events-auto px-3.5 py-1.5 rounded-full bg-black/80 backdrop-blur-md border border-amber-400/50 text-[11px] font-semibold text-amber-100 flex items-center gap-2 shadow-lg">
            {flashOn ? (
              <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0" />
            ) : (
              <ZapOff className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            )}
            <span>{flashNotice}</span>
            {flashOn && !torchActive && facingMode === 'user' && (
              <button
                type="button"
                onClick={() => {
                  setFacingMode('environment');
                  showFlashNotice('Arxa kameraya keçilir...', 1600);
                }}
                className="ml-0.5 px-2 py-0.5 rounded-full bg-amber-400 text-zinc-950 text-[10px] font-bold hover:bg-amber-300 cursor-pointer whitespace-nowrap"
              >
                Arxa kamera
              </button>
            )}
          </div>
        )}
        {mode === 'canli' && liveTitle.trim() && (
          <div className="px-3.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs font-semibold flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-rose-400" />
            <span className="truncate max-w-[240px]">{liveTitle}</span>
          </div>
        )}
        {mode === 'canli' && (
          <div className="px-3 py-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-[11px] font-medium text-zinc-200">
            Kütlə: {LIVE_AUDIENCE_OPTIONS.find((a) => a.id === liveAudience)?.label}
          </div>
        )}
        {recording && (
          <div className="px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center gap-2 shadow-lg tabular-nums">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            {mode === 'canli' ? 'CANLI' : 'QEYD'}{' '}
            {formatTimer(recordElapsedSec)}
            {mode !== 'canli' && ` / ${durationBadgeLabel}`}
          </div>
        )}
        {musicTrack !== 'Musisiz' && mode !== 'canli' && (
          <div className="px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-xs font-medium flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5 text-rose-400" />
            <span className="truncate max-w-[200px]">{musicTrack}</span>
          </div>
        )}
        {activeFaceEffect && (
          <div className="px-3 py-1 rounded-full bg-fuchsia-600/80 backdrop-blur-md border border-fuchsia-300/40 text-xs font-semibold flex items-center gap-1.5 shadow">
            <span>{activeFaceEffect.icon}</span>
            <span className="truncate max-w-[200px]">{activeFaceEffect.name}</span>
          </div>
        )}
      </div>

      {/* Center Section: Instants Squircle OR Left Tools + Teleprompter */}
      {isInstants ? (
        <div className="relative z-20 flex-1 flex flex-col items-center justify-center px-6 py-2">
          <div className="relative w-full max-w-[310px] aspect-square rounded-[46px] overflow-hidden border border-white/15 bg-zinc-900 shadow-2xl">
            <video
              ref={videoRef}
              data-allow-multi-play="true"
              autoPlay
              playsInline
              muted
              style={{
                transform: `${
                  facingMode === 'user' && mirrorFront ? 'scaleX(-1) ' : ''
                }scale(${zoom})`,
              }}
              className={`w-full h-full object-cover ${liveFilterClass} ${
                cameraReady ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {!cameraReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-3 bg-zinc-900">
                {cameraLoading ? (
                  <Loader2 className="w-7 h-7 animate-spin text-zinc-400" />
                ) : (
                  <>
                    <Camera className="w-7 h-7 text-zinc-400" />
                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                      {cameraError}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Yenidən aç
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold cursor-pointer"
                      >
                        Qalereyadan seç
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="relative z-20 flex-1 flex items-center justify-between px-3 py-2 pointer-events-none">
          {/* Left Vertical Studio Toolbar */}
          {cameraReady && showLeftTools && mode === 'canli' && (
            <div className="flex flex-col gap-3 pointer-events-auto">
              <button
                type="button"
                onClick={() =>
                  setActiveToolPanel((p) => (p === 'live_title' ? 'none' : 'live_title'))
                }
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    liveTitle.trim() || activeToolPanel === 'live_title'
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <AlignLeft className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold drop-shadow">Başlıq</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveToolPanel((p) =>
                    p === 'live_audience' ? 'none' : 'live_audience'
                  )
                }
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    liveAudience === 'practice' || activeToolPanel === 'live_audience'
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  {liveAudience === 'practice' ? (
                    <Shield className="w-4 h-4" />
                  ) : (
                    <Users className="w-4 h-4" />
                  )}
                </span>
                <span className="text-xs font-semibold drop-shadow">
                  {LIVE_AUDIENCE_OPTIONS.find((a) => a.id === liveAudience)?.label || 'Kütlə'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFacePickerOpen(true)}
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`relative w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    activeFaceEffect
                      ? 'bg-gradient-to-tr from-fuchsia-500 to-cyan-500 text-white'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span className="absolute -top-1 -right-1 rounded-full bg-fuchsia-600 px-1 text-[8px] font-black text-white border border-black">
                    1K
                  </span>
                </span>
                <span className="text-xs font-semibold drop-shadow">
                  Üz Effekti
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveToolPanel((p) =>
                    p === 'effects' ? 'none' : 'effects'
                  )
                }
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    filterName !== 'Normal' || activeToolPanel === 'effects'
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <Film className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold drop-shadow">
                  Rəng Filtri
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRetouch((r) => !r)}
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    retouch
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <Wand2 className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold drop-shadow">Retuş</span>
              </button>
            </div>
          )}

          {cameraReady && showLeftTools && mode !== 'canli' && (
            <div className="flex flex-col gap-3 pointer-events-auto">
              <button
                type="button"
                onClick={() =>
                  setActiveToolPanel((p) => (p === 'music' ? 'none' : 'music'))
                }
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    musicTrack !== 'Musisiz' || activeToolPanel === 'music'
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <Music className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold drop-shadow">Musiqi</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveToolPanel((p) =>
                    p === 'effects' ? 'none' : 'effects'
                  )
                }
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    filterName !== 'Normal' || activeToolPanel === 'effects'
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold drop-shadow">
                  Effektlər
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveToolPanel((p) =>
                    p === 'greenscreen' ? 'none' : 'greenscreen'
                  )
                }
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    greenScreen !== 'none' || activeToolPanel === 'greenscreen'
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold drop-shadow">
                  Yaşıl Ekran
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRetouch((r) => !r)}
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    retouch
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <Wand2 className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold drop-shadow">Retuş</span>
              </button>

              <button
                type="button"
                onClick={cycleDuration}
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center text-[11px] font-bold tabular-nums group-hover:bg-black/65">
                  {durationBadgeLabel}
                </span>
                <span className="text-xs font-semibold drop-shadow">
                  Müddət
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTeleprompterOn((v) => !v);
                  setActiveToolPanel((p) =>
                    p === 'teleprompter' ? 'none' : 'teleprompter'
                  );
                }}
                className="flex items-center gap-2.5 text-left group cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-colors ${
                    teleprompterOn
                      ? 'bg-white text-zinc-950'
                      : 'bg-black/45 text-white group-hover:bg-black/65'
                  }`}
                >
                  <ScrollText className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold drop-shadow">
                  Teleprompter
                </span>
              </button>
            </div>
          )}

          {/* Teleprompter Floating Overlay */}
          {teleprompterOn && (
            <div className="pointer-events-auto max-w-[230px] sm:max-w-xs ml-auto rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-300 uppercase tracking-wider">
                  Teleprompter
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setTeleprompterPlaying((p) => !p)}
                    className="w-6 h-6 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    {teleprompterPlaying ? (
                      <Pause className="w-3 h-3" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTeleprompterOn(false);
                      setActiveToolPanel('none');
                    }}
                    className="w-6 h-6 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div
                ref={teleprompterScrollRef}
                className="max-h-28 overflow-y-auto text-xs leading-relaxed text-white/95"
              >
                <textarea
                  value={teleprompterText}
                  onChange={(e) => setTeleprompterText(e.target.value)}
                  rows={3}
                  className="w-full bg-transparent text-xs text-white focus:outline-none resize-none"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Countdown Overlay */}
      {countdown !== null && (
        <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none bg-black/30">
          <div className="w-24 h-24 rounded-full bg-black/65 backdrop-blur-md flex items-center justify-center text-4xl font-black tabular-nums">
            {countdown}
          </div>
        </div>
      )}

      {/* Instagram Live Pre-Start Countdown Overlay */}
      {liveCountdown !== null && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 pointer-events-none bg-black/45 backdrop-blur-xs">
          <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-[#FF0069] via-[#E1306C] to-[#F77737] flex items-center justify-center text-4xl font-black tabular-nums shadow-2xl">
            {liveCountdown}
          </div>
          <p className="text-xs font-semibold text-white/90 tracking-wide">
            Bağlantı yoxlanılır...
          </p>
        </div>
      )}

      {/* Active Tool Sub-Panels (Music / Effects / Green Screen / Live Title / Live Audience / Settings) */}
      {activeToolPanel !== 'none' && activeToolPanel !== 'teleprompter' && (
        <div className="relative z-30 mx-3 mb-2 rounded-2xl bg-zinc-950/90 backdrop-blur-md border border-white/15 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">
              {activeToolPanel === 'music'
                ? 'Musiqi seçimi'
                : activeToolPanel === 'effects'
                  ? 'Effektlər'
                  : activeToolPanel === 'greenscreen'
                    ? 'Yaşıl Ekran fonu'
                    : activeToolPanel === 'live_title'
                      ? 'Canlı yayım başlığı'
                      : activeToolPanel === 'live_audience'
                        ? 'Canlı yayım kütləsi'
                        : 'Kamera tənzimləmələri'}
            </span>
            <button
              type="button"
              onClick={() => setActiveToolPanel('none')}
              className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {activeToolPanel === 'live_title' && (
            <div className="space-y-2">
              <input
                type="text"
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                maxLength={80}
                placeholder="Canlı yayım üçün başlıq yazın..."
                className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-rose-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveToolPanel('none')}
                  className="px-3 py-1 rounded-lg bg-[#0095F6] text-xs font-semibold cursor-pointer"
                >
                  Hazırdır
                </button>
              </div>
            </div>
          )}

          {activeToolPanel === 'live_audience' && (
            <div className="space-y-1.5">
              {LIVE_AUDIENCE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setLiveAudience(opt.id);
                    setActiveToolPanel('none');
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer ${
                    liveAudience === opt.id ? 'bg-white/15' : 'hover:bg-white/10'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {opt.label}
                    </div>
                    <div className="text-[10px] text-zinc-400">{opt.desc}</div>
                  </div>
                  {liveAudience === opt.id && (
                    <Check className="w-4 h-4 text-[#0095F6] shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}

          {activeToolPanel === 'music' && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setMusicPickerOpen(true)}
                className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow cursor-pointer"
              >
                <Music className="w-3.5 h-3.5" />
                50 000+ Trend Mahnı Kataloqundan Seç
              </button>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setMusicTrack('Musisiz')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    musicTrack === 'Musisiz'
                      ? 'bg-rose-600 text-white'
                      : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                  }`}
                >
                  Musiqisiz
                </button>
                {quickTracks.slice(0, 6).map((track) => {
                  const label = formatMusicLabel(track);
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => setMusicTrack(label)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 max-w-[180px] cursor-pointer ${
                        musicTrack === label
                          ? 'bg-rose-600 text-white'
                          : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                      }`}
                    >
                      <Music className="w-3 h-3 shrink-0" />
                      <span className="truncate">{track.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeToolPanel === 'effects' && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {FILTER_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => setFilterName(preset.name)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    filterName === preset.name
                      ? 'bg-white text-zinc-950'
                      : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                  }`}
                >
                  {preset.name}
                </button>
              ))}
            </div>
          )}

          {activeToolPanel === 'greenscreen' && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {GREEN_SCREENS.map((gs) => (
                <button
                  key={gs.id}
                  type="button"
                  onClick={() => setGreenScreen(gs.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    greenScreen === gs.id
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                  }`}
                >
                  {gs.label}
                </button>
              ))}
            </div>
          )}

          {activeToolPanel === 'settings' && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setUltraHd((v) => !v)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  ultraHd ? 'bg-amber-400 text-zinc-950' : 'bg-white/10 text-white'
                }`}
              >
                4K Ultra HD: {ultraHd ? 'Aktiv' : 'Standart'}
              </button>
              <button
                type="button"
                onClick={() => setMicEnabled((m) => !m)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  micEnabled ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white'
                }`}
              >
                {micEnabled ? (
                  <Mic className="w-3.5 h-3.5" />
                ) : (
                  <MicOff className="w-3.5 h-3.5" />
                )}
                Mikrofon: {micEnabled ? 'Açıq' : 'Bağlı'}
              </button>
              <button
                type="button"
                onClick={() => setMirrorFront((m) => !m)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  mirrorFront ? 'bg-sky-500 text-white' : 'bg-white/10 text-white'
                }`}
              >
                Ön kamera güzgüsü: {mirrorFront ? 'Bəli' : 'Xeyr'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Bottom Controls Area */}
      <div className="relative z-20 px-4 pb-4 pt-2 space-y-3 bg-gradient-to-t from-black/90 via-black/55 to-transparent">
        {/* Photo / Video quick toggle inside Story mode */}
        {mode === 'story' && !recording && (
          <div className="flex justify-center">
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15">
              <button
                type="button"
                onClick={() => setCaptureKind('photo')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                  captureKind === 'photo'
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-300'
                }`}
              >
                Foto
              </button>
              <button
                type="button"
                onClick={() => setCaptureKind('video')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                  captureKind === 'video'
                    ? 'bg-rose-600 text-white'
                    : 'text-zinc-300'
                }`}
              >
                Video
              </button>
            </div>
          </div>
        )}

        {/* Shutter Row */}
        <div className="flex items-center justify-between gap-4 max-w-sm mx-auto">
          {isInstants ? (
            <button
              type="button"
              onClick={() => void handleToggleFlash()}
              aria-label={flashOn ? 'Fənəri söndür' : 'Fənəri yandır'}
              aria-pressed={flashOn}
              className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-90 ${
                flashOn
                  ? 'bg-amber-400 text-zinc-950 ring-2 ring-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.8)]'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {flashOn ? (
                <Zap className="w-5 h-5 fill-zinc-950" />
              ) : (
                <ZapOff className="w-5 h-5" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Qalereyadan seç"
              className="w-11 h-11 rounded-xl border-2 border-white/60 bg-zinc-900/80 flex items-center justify-center hover:border-white cursor-pointer"
            >
              <ImagePlus className="w-5 h-5 text-white" />
            </button>
          )}

          {/* Shutter / Record Button */}
          <button
            type="button"
            disabled={activeModeBlocked}
            onClick={handleShutterClick}
            aria-label={recording ? 'Dayandır' : 'Çək'}
            className={`relative w-[74px] h-[74px] rounded-full border-[4px] border-white flex items-center justify-center transition-transform ${
              activeModeBlocked
                ? 'opacity-40 cursor-not-allowed'
                : 'cursor-pointer active:scale-95'
            }`}
          >
            {recording ? (
              <span className="w-7 h-7 rounded-md bg-rose-600 flex items-center justify-center">
                <Square className="w-3.5 h-3.5 fill-white text-white" />
              </span>
            ) : mode === 'canli' ? (
              <span className="w-[58px] h-[58px] rounded-full bg-gradient-to-tr from-[#FF0069] via-[#E1306C] to-[#F77737] flex items-center justify-center shadow-lg">
                <Radio className="w-6 h-6 text-white" />
              </span>
            ) : mode === 'reels' || captureKind === 'video' ? (
              <span className="w-[58px] h-[58px] rounded-full bg-rose-600 flex items-center justify-center">
                <Film className="w-5 h-5 text-white" />
              </span>
            ) : (
              <span className="w-[58px] h-[58px] rounded-full bg-white" />
            )}
          </button>

          {/* Right Controls: 4K Badge + Flip Camera */}
          <div className="flex items-center gap-2">
            {!isInstants && (
              <button
                type="button"
                onClick={() => setUltraHd((v) => !v)}
                className={`px-2 py-1 rounded-lg border text-[9px] font-black leading-tight text-center cursor-pointer ${
                  ultraHd
                    ? 'border-amber-400 text-amber-300 bg-amber-400/15'
                    : 'border-white/25 text-zinc-400 bg-black/40'
                }`}
              >
                <div>4K</div>
                <div className="text-[7px]">ULTRA HD</div>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))
              }
              aria-label="Kameranı çevir"
              className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className="w-5 h-5 text-white" />
            </button>
          </div>
        </div>

        {/* Audience Pill (or Live Go Hint) */}
        {activeModeBlocked ? (
          <div className="mx-auto max-w-xs rounded-2xl border border-rose-500/40 bg-rose-950/85 px-3.5 py-2.5 text-center space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-200">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                {isAccountBlocked
                  ? 'Səhifə 5 günlük bloklanıb'
                  : 'Canlı yayım 48 saatlıq bloklanıb'}
              </span>
            </div>
            <p className="text-[11px] text-rose-100/85 leading-snug">
              Qalan müddət:{' '}
              {formatRemainingBlockTimeAz(
                isAccountBlocked ? accountBlockedUntilMs : liveBlockedUntilMs
              )}
            </p>
          </div>
        ) : mode === 'canli' ? (
          <div className="text-center text-[11px] text-white/80 font-medium">
            Canlı yayıma başlamaq üçün düyməyə toxunun
          </div>
        ) : (
          <div className="relative flex justify-center">
            <button
              type="button"
              onClick={() => setAudienceOpen((o) => !o)}
              className="px-3.5 py-1.5 rounded-full bg-zinc-900/90 border border-white/15 text-xs font-semibold inline-flex items-center gap-2 hover:bg-zinc-800 cursor-pointer"
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center ${
                  audience === 'close_friends'
                    ? 'bg-emerald-500 text-white'
                    : audience === 'everyone'
                      ? 'bg-rose-600 text-white'
                      : 'bg-indigo-500 text-white'
                }`}
              >
                {audience === 'close_friends' ? (
                  <UserCheck className="w-3 h-3" />
                ) : audience === 'everyone' ? (
                  <Globe className="w-3 h-3" />
                ) : (
                  <Users className="w-3 h-3" />
                )}
              </span>
              <span>{selectedAudience.label}</span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </button>

          {audienceOpen && (
            <div className="absolute bottom-10 z-40 w-64 rounded-2xl bg-zinc-900 border border-white/15 shadow-2xl p-1.5 space-y-1">
              {AUDIENCE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAudience(opt.id);
                    setAudienceOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer ${
                    audience === opt.id ? 'bg-white/10' : 'hover:bg-white/5'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {opt.label}
                    </div>
                    <div className="text-[10px] text-zinc-400">{opt.desc}</div>
                  </div>
                  {audience === opt.id && (
                    <Check className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
          </div>
        )}

        {/* Bottom Creation Mode Bar: PAYLAŞIM · HEKAYƏ · INSTANTS · REELS VİDEOSU · CANLI */}
        <div className="flex items-center justify-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar rounded-full bg-zinc-900/85 border border-white/10 px-3 py-2">
          {STUDIO_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onModeChange(m.id)}
              className={`px-2.5 py-1 text-[11px] font-bold tracking-wide whitespace-nowrap rounded-full transition-colors cursor-pointer ${
                mode === m.id
                  ? 'text-white bg-white/15'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {liveActive && (
          <div className="text-center text-[11px] text-emerald-400 font-medium">
            Canlı yayım qeydə alınır — bitirmək üçün qırmızı düyməyə toxunun.
          </div>
        )}
      </div>

      {musicPickerOpen && (
        <MusicLibraryPicker
          selectedLabel={musicTrack}
          onSelectTrack={(track) => {
            setMusicTrack(track ? formatMusicLabel(track) : 'Musisiz');
            setMusicPickerOpen(false);
          }}
          onClose={() => setMusicPickerOpen(false)}
        />
      )}

      {facePickerOpen && (
        <LiveFaceEffectsPicker
          selectedEffectId={faceEffectId}
          intensity={faceEffectIntensity}
          onSelectEffect={(id) => setFaceEffectId(id)}
          onIntensityChange={setFaceEffectIntensity}
          onClose={() => setFacePickerOpen(false)}
        />
      )}
    </div>
  );
}
