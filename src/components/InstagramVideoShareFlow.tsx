import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Film,
  Gauge,
  Hash,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ASPECT_RATIOS,
  BLUEPRINT_LIMITS,
  FILTER_PRESETS,
  getAspectClass,
  getFilterClass,
} from '../lib/validation';
import type {
  AspectRatioOption,
  FilterPreset,
  Post,
  PostVisibility,
  UserProfile,
} from '../types';
import { UserAvatar } from './MediaRenderer';
import { MusicLibraryPicker } from './MusicLibraryPicker';
import { PostPrivacyControls } from './PostPrivacyControls';
import { TagAutocompletePopover } from './RichTagText';
import type { AudienceOption, StudioCreationMode } from './StoryCameraStudio';
import {
  FALLBACK_REAL_TRACKS,
  fetchTrendingMusic,
  formatMusicLabel,
  searchRealMusic,
  type RealMusicTrack,
} from '../lib/musicCatalog';

const DRAFT_STORAGE_KEY = 'vipaura_video_draft_v1';

const QUICK_LOCATIONS = [
  'Bakı, Azərbaycan',
  'İçərişəhər',
  'Dənizkənarı Bulvar',
  'Gəncə',
  'Şəki',
  'Qəbələ',
];

const SUGGESTED_HASHTAGS = [
  '#vipaura',
  '#baku',
  '#reels',
  '#azərbaycan',
  '#trend',
  '#kəşfet',
];

const QUICK_EMOJIS = ['🔥', '❤️', '🚀', '😍', '👏', '💯', '🎬', '✨'];

type EditorTab = 'trim' | 'cover' | 'filter' | 'audio';

interface VideoDraft {
  caption: string;
  location: string;
  musicTrack: string;
  filterName: FilterPreset;
  aspectRatio: AspectRatioOption;
  savedAt: number;
}

interface InstagramVideoShareFlowProps {
  studioMode: StudioCreationMode;
  previewUrl: string;
  aspectRatio: AspectRatioOption;
  filterName: FilterPreset;
  caption: string;
  location: string;
  audience: AudienceOption;
  visibility: PostVisibility;
  allowComments: boolean;
  allowDownload: boolean;
  musicTrack: string;
  retouchActive: boolean;
  uploading: boolean;
  uploadProgress: number;
  uploadedUrl: string;
  publishing: boolean;
  error: string;
  templateNotice?: string;
  mediaDimensions: {
    width: number;
    height: number;
    ext: string;
    sizeMb: number;
    durationSec?: number;
  } | null;
  creators: UserProfile[];
  posts?: Post[];
  currentUserId?: string;
  onAspectRatioChange: (next: AspectRatioOption) => void;
  onFilterChange: (next: FilterPreset) => void;
  onCaptionChange: (next: string) => void;
  onLocationChange: (next: string) => void;
  onAudienceChange: (next: AudienceOption) => void;
  onVisibilityChange: (next: PostVisibility) => void;
  onAllowCommentsChange: (next: boolean) => void;
  onAllowDownloadChange: (next: boolean) => void;
  onMusicTrackChange: (next: string) => void;
  onRetouchChange: (next: boolean) => void;
  onPickAnotherFile: () => void;
  onRetryUpload?: () => void;
  onBackToCamera?: () => void;
  onClose: () => void;
  onPublish: (options: {
    alsoShareToStory: boolean;
    muteOriginalAudio: boolean;
    playbackSpeed: number;
    trimStart: number;
    trimEnd: number;
    taggedUsernames: string[];
    visibility: PostVisibility;
    allowComments: boolean;
    allowDownload: boolean;
  }) => Promise<boolean | void>;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function InstagramVideoShareFlow({
  studioMode,
  previewUrl,
  aspectRatio,
  filterName,
  caption,
  location,
  audience: _audience,
  visibility,
  allowComments,
  allowDownload,
  musicTrack,
  retouchActive,
  uploading,
  uploadProgress,
  uploadedUrl,
  publishing,
  error,
  templateNotice,
  mediaDimensions,
  creators,
  posts = [],
  currentUserId,
  onAspectRatioChange,
  onFilterChange,
  onCaptionChange,
  onLocationChange,
  onAudienceChange: _onAudienceChange,
  onVisibilityChange,
  onAllowCommentsChange,
  onAllowDownloadChange,
  onMusicTrackChange,
  onRetouchChange,
  onPickAnotherFile,
  onRetryUpload,
  onBackToCamera,
  onClose,
  onPublish,
}: InstagramVideoShareFlowProps) {
  const [step, setStep] = useState<'edit' | 'share'>('edit');
  const [editorTab, setEditorTab] = useState<EditorTab>('trim');
  const [videoDuration, setVideoDuration] = useState<number>(
    mediaDimensions?.durationSec || 0
  );
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(
    mediaDimensions?.durationSec || 0
  );
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [muteOriginalAudio, setMuteOriginalAudio] = useState<boolean>(false);
  const [previewPlaying, setPreviewPlaying] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);

  const [coverTime, setCoverTime] = useState<number>(0);
  const [coverDataUrl, setCoverDataUrl] = useState<string>('');
  const [capturingCover, setCapturingCover] = useState<boolean>(false);

  const [alsoShareToStory, setAlsoShareToStory] = useState<boolean>(false);
  const [hideLikesCount, setHideLikesCount] = useState<boolean>(false);
  const [highQualityUpload, setHighQualityUpload] = useState<boolean>(true);
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [tagDrawerOpen, setTagDrawerOpen] = useState<boolean>(false);
  const [locationDrawerOpen, setLocationDrawerOpen] = useState<boolean>(false);
  const [audioDrawerOpen, setAudioDrawerOpen] = useState<boolean>(false);
  const [tagSearch, setTagSearch] = useState<string>('');
  const [taggedUsernames, setTaggedUsernames] = useState<string[]>([]);
  const [auditionTrackId, setAuditionTrackId] = useState<string | null>(null);
  const [musicPickerOpen, setMusicPickerOpen] = useState<boolean>(false);
  const [trendingTracks, setTrendingTracks] = useState<RealMusicTrack[]>(() =>
    FALLBACK_REAL_TRACKS.slice(0, 12)
  );
  const [draftNotice, setDraftNotice] = useState<string>('');
  const [savedDraft, setSavedDraft] = useState<VideoDraft | null>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as VideoDraft) : null;
    } catch {
      return null;
    }
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const captionInputRef = useRef<HTMLTextAreaElement | null>(null);

  const stopTrackAudition = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.src = '';
      audioPlayerRef.current = null;
    }
    setAuditionTrackId(null);
  };

  useEffect(() => {
    let cancelled = false;
    void fetchTrendingMusic('all', 0, 16)
      .then((res) => {
        if (!cancelled && res.tracks.length > 0) {
          setTrendingTracks(res.tracks);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      stopTrackAudition();
    };
  }, []);

  useEffect(() => {
    if (mediaDimensions?.durationSec && mediaDimensions.durationSec > 0) {
      setVideoDuration(mediaDimensions.durationSec);
      setTrimEnd((prev) =>
        prev > 0 ? Math.min(prev, mediaDimensions.durationSec!) : mediaDimensions.durationSec!
      );
    }
  }, [mediaDimensions?.durationSec]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackSpeed;
    vid.muted = muteOriginalAudio;
  }, [playbackSpeed, muteOriginalAudio, step]);

  const captureFrameAt = (seconds: number) => {
    if (!previewUrl) return;
    setCapturingCover(true);
    const offscreen = document.createElement('video');
    offscreen.muted = true;
    offscreen.playsInline = true;
    offscreen.crossOrigin = 'anonymous';
    offscreen.preload = 'auto';
    offscreen.src = previewUrl;

    const cleanup = () => {
      offscreen.removeAttribute('src');
      offscreen.load();
      setCapturingCover(false);
    };

    offscreen.onloadeddata = () => {
      const dur = Number.isFinite(offscreen.duration) ? offscreen.duration : 0;
      const target = dur > 0 ? Math.min(Math.max(0, seconds), Math.max(0, dur - 0.05)) : 0;
      try {
        offscreen.currentTime = target;
      } catch {
        cleanup();
      }
    };

    offscreen.onseeked = () => {
      try {
        const w = offscreen.videoWidth || 360;
        const h = offscreen.videoHeight || 640;
        const scale = Math.min(1, 420 / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(120, Math.round(w * scale));
        canvas.height = Math.max(120, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(offscreen, 0, 0, canvas.width, canvas.height);
          setCoverDataUrl(canvas.toDataURL('image/jpeg', 0.84));
        }
      } catch {
        // Ignore CORS or canvas capture errors silently
      } finally {
        cleanup();
      }
    };

    offscreen.onerror = cleanup;
  };

  useEffect(() => {
    if (previewUrl) {
      captureFrameAt(0.15);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewUrl]);

  const toggleTrackAudition = async (track: RealMusicTrack) => {
    const label = formatMusicLabel(track);
    if (auditionTrackId === label || auditionTrackId === track.id) {
      stopTrackAudition();
      return;
    }
    stopTrackAudition();
    let previewUrl = track.previewUrl;
    if (!previewUrl) {
      try {
        const res = await searchRealMusic(`${track.artist} ${track.title}`, 5);
        previewUrl = res.tracks.find((t) => Boolean(t.previewUrl))?.previewUrl || '';
      } catch {
        previewUrl = '';
      }
    }
    if (!previewUrl) return;
    try {
      const audio = new Audio(previewUrl);
      audio.volume = 0.85;
      audio.onended = () => setAuditionTrackId(null);
      audio.onerror = () => setAuditionTrackId(null);
      audioPlayerRef.current = audio;
      setAuditionTrackId(label);
      await audio.play();
    } catch {
      stopTrackAudition();
    }
  };

  const handleVideoLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const vid = e.currentTarget;
    if (Number.isFinite(vid.duration) && vid.duration > 0) {
      setVideoDuration(vid.duration);
      setTrimEnd((prev) => (prev <= 0 || prev > vid.duration ? vid.duration : prev));
    }
    vid.playbackRate = playbackSpeed;
    vid.muted = muteOriginalAudio;
  };

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const vid = e.currentTarget;
    setCurrentTime(vid.currentTime);
    const effectiveEnd = trimEnd > trimStart + 0.2 ? trimEnd : vid.duration;
    if (effectiveEnd > 0 && vid.currentTime >= effectiveEnd) {
      vid.currentTime = trimStart;
    }
  };

  const togglePlayPreview = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      if (vid.currentTime < trimStart || (trimEnd > 0 && vid.currentTime >= trimEnd)) {
        vid.currentTime = trimStart;
      }
      void vid.play();
      setPreviewPlaying(true);
    } else {
      vid.pause();
      setPreviewPlaying(false);
    }
  };

  const insertTokenToCaption = (token: string) => {
    const prefix = caption && !caption.endsWith(' ') && !caption.endsWith('\n') ? ' ' : '';
    const next = `${caption}${prefix}${token}`.slice(0, BLUEPRINT_LIMITS.CAPTION_MAX);
    onCaptionChange(next);
    window.setTimeout(() => captionInputRef.current?.focus(), 0);
  };

  const toggleTagCreator = (username: string) => {
    setTaggedUsernames((prev) =>
      prev.includes(username) ? prev.filter((u) => u !== username) : [...prev, username]
    );
  };

  const availableCreators = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    return creators
      .filter((c) => c.uid !== currentUserId)
      .filter(
        (c) =>
          !q ||
          c.username.toLowerCase().includes(q) ||
          c.displayName.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [creators, currentUserId, tagSearch]);

  const handleSaveDraft = () => {
    const draft: VideoDraft = {
      caption,
      location,
      musicTrack,
      filterName,
      aspectRatio,
      savedAt: Date.now(),
    };
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      setSavedDraft(draft);
      setDraftNotice('Qaralama cihazınızda saxlanıldı');
      window.setTimeout(() => setDraftNotice(''), 2500);
    } catch {
      setDraftNotice('Qaralama saxlanıla bilmədi');
    }
  };

  const handleRestoreDraft = () => {
    if (!savedDraft) return;
    onCaptionChange(savedDraft.caption || '');
    onLocationChange(savedDraft.location || '');
    onMusicTrackChange(savedDraft.musicTrack || 'Musisiz');
    onFilterChange(savedDraft.filterName || 'Normal');
    onAspectRatioChange(savedDraft.aspectRatio || '9:16');
    setDraftNotice('Qaralama bərpa edildi');
    window.setTimeout(() => setDraftNotice(''), 2500);
  };

  const handleClearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSavedDraft(null);
  };

  const triggerPublish = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    stopTrackAudition();
    const ok = await onPublish({
      alsoShareToStory,
      muteOriginalAudio,
      playbackSpeed,
      trimStart,
      trimEnd,
      taggedUsernames,
      visibility,
      allowComments,
      allowDownload,
    });
    if (ok !== false) {
      handleClearDraft();
    }
  };

  const effectiveDuration = Math.max(0.5, (trimEnd > 0 ? trimEnd : videoDuration) - trimStart);
  const selectedTrackLabel =
    !musicTrack || musicTrack === 'Musisiz' ? 'Orijinal səs' : musicTrack;
  const filterClass = getFilterClass(filterName);

  if (step === 'edit') {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full h-[100dvh] sm:h-auto sm:max-w-[540px] sm:max-h-[94dvh] sm:rounded-3xl overflow-hidden bg-zinc-950 text-white border border-zinc-800 shadow-2xl flex flex-col"
        >
          {/* Instagram Video Editor Top Header */}
          <div className="px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3 sm:py-3 border-b border-zinc-800/80 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={onBackToCamera || onPickAnotherFile}
              aria-label="Geri"
              className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-200 hover:bg-zinc-900 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="text-center min-w-0">
              <h2 className="text-sm font-bold tracking-tight">
                {studioMode === 'reels' ? 'Reels redaktəsi' : 'Videonu düzəlt'}
              </h2>
              <p className="text-[11px] text-zinc-400 tabular-nums">
                {uploading
                  ? `Arxa planda yüklənir: ${uploadProgress}%`
                  : uploadedUrl
                    ? 'Hazırdır · 100%'
                    : mediaDimensions
                      ? `${mediaDimensions.width}×${mediaDimensions.height} · ${mediaDimensions.sizeMb} MB`
                      : 'Önizləmə'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                stopTrackAudition();
                setStep('share');
              }}
              className="px-4 py-2 rounded-full bg-[#0095F6] hover:bg-[#1877F2] text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
            >
              İrəli →
            </button>
          </div>

          {/* Center Video Stage */}
          <div className="relative flex-1 min-h-[250px] max-h-[52vh] bg-black flex items-center justify-center overflow-hidden p-3">
            <div
              onClick={togglePlayPreview}
              style={
                retouchActive
                  ? { filter: 'brightness(1.07) contrast(1.02) saturate(1.08)' }
                  : undefined
              }
              className={`relative h-full max-h-full ${getAspectClass(aspectRatio)} max-w-full rounded-2xl overflow-hidden bg-zinc-900 shadow-2xl cursor-pointer`}
            >
              <video
                ref={videoRef}
                src={previewUrl}
                playsInline
                autoPlay
                loop
                muted={muteOriginalAudio}
                onLoadedMetadata={handleVideoLoadedMetadata}
                onTimeUpdate={handleVideoTimeUpdate}
                onPlay={() => setPreviewPlaying(true)}
                onPause={() => setPreviewPlaying(false)}
                className={`w-full h-full object-cover ${filterClass}`}
              />

              {!previewPlaying && (
                <div className="absolute inset-0 bg-black/25 flex items-center justify-center pointer-events-none">
                  <div className="w-14 h-14 rounded-full bg-black/65 backdrop-blur-md flex items-center justify-center">
                    <Play className="w-6 h-6 text-white fill-white ml-0.5" />
                  </div>
                </div>
              )}

              {/* Top-right Mute & Speed quick controls */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute top-2.5 right-2.5 flex items-center gap-1.5"
              >
                {playbackSpeed !== 1 && (
                  <span className="px-2 py-1 rounded-full bg-black/70 text-[11px] font-bold text-amber-300 tabular-nums">
                    {playbackSpeed}x
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setMuteOriginalAudio((m) => !m)}
                  aria-label={muteOriginalAudio ? 'Səsi aç' : 'Səssiz et'}
                  className="w-9 h-9 rounded-full bg-black/65 backdrop-blur-md flex items-center justify-center text-white hover:bg-black/85 cursor-pointer"
                >
                  {muteOriginalAudio ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
              </div>

              {/* Bottom Music / Trim chip */}
              <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                {musicTrack !== 'Musisiz' ? (
                  <div className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md text-[11px] font-semibold text-white inline-flex items-center gap-1.5 max-w-[70%] truncate">
                    <Music2 className="w-3 h-3 text-rose-400 shrink-0" />
                    <span className="truncate">{musicTrack}</span>
                  </div>
                ) : (
                  <span />
                )}
                <span className="px-2 py-1 rounded-full bg-black/70 text-[11px] font-semibold tabular-nums">
                  {formatClock(currentTime)} / {formatClock(videoDuration)}
                </span>
              </div>
            </div>
          </div>

          {/* Studio Tool Tabs + Controls */}
          <div className="bg-zinc-900 border-t border-zinc-800 shrink-0">
            {/* Tool Panel Content */}
            <div className="px-4 pt-3 pb-2 max-h-[195px] overflow-y-auto">
              {editorTab === 'trim' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-200">
                      Klip kəsmə ({formatClock(effectiveDuration)})
                    </span>
                    <span className="text-zinc-400 tabular-nums">
                      {formatClock(trimStart)} – {formatClock(trimEnd || videoDuration)}
                    </span>
                  </div>

                  {videoDuration > 1 ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1 tabular-nums">
                          <span>Başlanğıc</span>
                          <span>{formatClock(trimStart)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, (trimEnd || videoDuration) - 0.5)}
                          step={0.1}
                          value={trimStart}
                          onChange={(e) => {
                            const nextStart = Number(e.target.value);
                            setTrimStart(nextStart);
                            if (videoRef.current) {
                              videoRef.current.currentTime = nextStart;
                            }
                          }}
                          className="w-full accent-[#0095F6] cursor-pointer"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1 tabular-nums">
                          <span>Son</span>
                          <span>{formatClock(trimEnd || videoDuration)}</span>
                        </div>
                        <input
                          type="range"
                          min={Math.min(videoDuration, trimStart + 0.5)}
                          max={videoDuration}
                          step={0.1}
                          value={trimEnd || videoDuration}
                          onChange={(e) => {
                            const nextEnd = Number(e.target.value);
                            setTrimEnd(nextEnd);
                            if (videoRef.current && videoRef.current.currentTime > nextEnd) {
                              videoRef.current.currentTime = trimStart;
                            }
                          }}
                          className="w-full accent-[#0095F6] cursor-pointer"
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-400">
                      Video müddəti oxunur...
                    </p>
                  )}

                  {/* Speed + Aspect Ratio row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5 text-zinc-400 mr-1" />
                      {[0.5, 1, 1.5, 2].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => setPlaybackSpeed(spd)}
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold tabular-nums cursor-pointer ${
                            playbackSpeed === spd
                              ? 'bg-white text-zinc-950'
                              : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                      {ASPECT_RATIOS.slice(0, 4).map((ar) => (
                        <button
                          key={ar.value}
                          type="button"
                          onClick={() => onAspectRatioChange(ar.value)}
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                            aspectRatio === ar.value
                              ? 'bg-[#0095F6] text-white'
                              : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                          }`}
                        >
                          {ar.value}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {editorTab === 'cover' && (
                <div className="flex items-center gap-4">
                  <div className="w-16 aspect-[9/16] rounded-xl overflow-hidden bg-zinc-800 border border-zinc-700 shrink-0 flex items-center justify-center relative">
                    {coverDataUrl ? (
                      <img
                        src={coverDataUrl}
                        alt="Seçilmiş örtük"
                        className={`w-full h-full object-cover ${filterClass}`}
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-zinc-500" />
                    )}
                    {capturingCover && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-100">
                        Örtük kadrını seç
                      </span>
                      <span className="text-zinc-400 tabular-nums">
                        {formatClock(coverTime)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.5, videoDuration || 10)}
                      step={0.1}
                      value={coverTime}
                      onChange={(e) => {
                        const t = Number(e.target.value);
                        setCoverTime(t);
                        if (videoRef.current) {
                          videoRef.current.currentTime = t;
                        }
                      }}
                      onMouseUp={() => captureFrameAt(coverTime)}
                      onTouchEnd={() => captureFrameAt(coverTime)}
                      className="w-full accent-[#0095F6] cursor-pointer"
                    />
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] text-zinc-400">
                        Profil şəbəkəsində və lentdə görünəcək kadr
                      </p>
                      <button
                        type="button"
                        onClick={() => captureFrameAt(coverTime)}
                        className="text-[11px] font-semibold text-[#0095F6] hover:underline cursor-pointer"
                      >
                        Kadrı yenilə
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {editorTab === 'filter' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-200">
                      Video filtrləri
                    </span>
                    <button
                      type="button"
                      onClick={() => onRetouchChange(!retouchActive)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        retouchActive
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      Retuş {retouchActive ? 'Aktiv' : 'Bağlı'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {FILTER_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => onFilterChange(preset.name)}
                        className={`shrink-0 flex flex-col items-center gap-1 cursor-pointer`}
                      >
                        <div
                          className={`w-14 h-14 rounded-xl overflow-hidden border-2 ${
                            filterName === preset.name
                              ? 'border-[#0095F6]'
                              : 'border-zinc-700'
                          }`}
                        >
                          {coverDataUrl ? (
                            <img
                              src={coverDataUrl}
                              alt={preset.name}
                              className={`w-full h-full object-cover ${preset.className}`}
                            />
                          ) : (
                            <div
                              className={`w-full h-full bg-gradient-to-br from-rose-500 to-indigo-600 ${preset.className}`}
                            />
                          )}
                        </div>
                        <span
                          className={`text-[11px] font-medium ${
                            filterName === preset.name ? 'text-[#0095F6]' : 'text-zinc-400'
                          }`}
                        >
                          {preset.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {editorTab === 'audio' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        stopTrackAudition();
                        setMusicPickerOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow cursor-pointer"
                    >
                      <Music2 className="w-3.5 h-3.5" />
                      50K+ Trend Mahnı
                    </button>
                    <button
                      type="button"
                      onClick={() => setMuteOriginalAudio((m) => !m)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        muteOriginalAudio
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-800 text-zinc-200'
                      }`}
                    >
                      {muteOriginalAudio ? (
                        <VolumeX className="w-3 h-3" />
                      ) : (
                        <Volume2 className="w-3 h-3" />
                      )}
                      {muteOriginalAudio ? 'Orijinal səs bağlıdır' : 'Orijinal səs açıqdır'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        stopTrackAudition();
                        onMusicTrackChange('Musisiz');
                      }}
                      className={`shrink-0 px-3 py-2 rounded-xl border text-left cursor-pointer ${
                        musicTrack === 'Musisiz'
                          ? 'border-[#0095F6] bg-[#0095F6]/15 text-white'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      <div className="text-xs font-semibold whitespace-nowrap">Orijinal səs</div>
                      <div className="text-[10px] text-zinc-400 whitespace-nowrap">Musiqisiz</div>
                    </button>

                    {trendingTracks.map((track) => {
                      const label = formatMusicLabel(track);
                      const active = musicTrack === label;
                      const playingAudition = auditionTrackId === label;
                      return (
                        <div
                          key={track.id}
                          className={`shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                            active
                              ? 'border-[#0095F6] bg-[#0095F6]/15 text-white'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                          }`}
                        >
                          {track.artworkUrl && (
                            <img
                              src={track.artworkUrl}
                              alt={track.title}
                              className="w-8 h-8 rounded-lg object-cover shrink-0"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => onMusicTrackChange(label)}
                            className="text-left max-w-[140px] cursor-pointer"
                          >
                            <div className="text-xs font-semibold truncate">
                              {track.title}
                            </div>
                            <div className="text-[10px] text-zinc-400 truncate">
                              {track.artist}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onMusicTrackChange(label);
                              void toggleTrackAudition(track);
                            }}
                            aria-label="Dinlə"
                            className="w-7 h-7 rounded-full bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-white cursor-pointer shrink-0"
                          >
                            {playingAudition ? (
                              <Pause className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3 ml-0.5" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom 4-Tab Bar */}
            <div className="grid grid-cols-4 border-t border-zinc-800 bg-zinc-950 pb-[env(safe-area-inset-bottom)]">
              {(
                [
                  { id: 'trim', label: 'Kəsmə', icon: Scissors },
                  { id: 'cover', label: 'Örtük', icon: ImageIcon },
                  { id: 'filter', label: 'Filtr', icon: Sparkles },
                  { id: 'audio', label: 'Musiqi', icon: Music2 },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = editorTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setEditorTab(t.id)}
                    className={`min-h-[52px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'text-[#0095F6] bg-zinc-900/60'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        {musicPickerOpen && (
          <MusicLibraryPicker
            selectedLabel={musicTrack}
            onSelectTrack={(track) => {
              onMusicTrackChange(track ? formatMusicLabel(track) : 'Musisiz');
              setMusicPickerOpen(false);
            }}
            onClose={() => setMusicPickerOpen(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] sm:h-auto sm:max-w-[540px] sm:max-h-[94dvh] sm:rounded-3xl overflow-hidden bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 border border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col"
      >
        {/* Instagram "Yeni Reels" Header */}
        <div className="px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3 sm:py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setStep('edit')}
            aria-label="Redaktəyə qayıt"
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <h2 className="font-display text-base font-bold">
            {studioMode === 'reels' ? 'Yeni Reels' : 'Yeni video paylaşımı'}
          </h2>

          <button
            type="button"
            disabled={publishing}
            onClick={() => void triggerPublish()}
            className="text-sm font-bold text-[#0095F6] hover:text-[#1877F2] disabled:opacity-50 px-2 py-1 cursor-pointer whitespace-nowrap"
          >
            {publishing
              ? uploading
                ? `${uploadProgress}%`
                : 'Paylaşılır...'
              : 'Paylaş'}
          </button>
        </div>

        {/* Scrollable Instagram Share Sheet Body */}
        <form
          onSubmit={(e) => void triggerPublish(e)}
          className="flex-1 overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-800"
        >
          {/* Optional Template or Draft Restore Notice */}
          {error && (
            <div className="px-4 py-3 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}
          {templateNotice && (
            <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/30 text-xs font-medium text-rose-700 dark:text-rose-300">
              {templateNotice}
            </div>
          )}

          {savedDraft && !caption && (
            <div className="px-4 py-2.5 bg-sky-50 dark:bg-sky-950/30 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-sky-800 dark:text-sky-200 truncate">
                Yadda saxlanılmış qaralama var
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRestoreDraft}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#0095F6] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Bərpa et
                </button>
                <button
                  type="button"
                  onClick={handleClearDraft}
                  aria-label="Qaralamanı sil"
                  className="text-zinc-400 hover:text-zinc-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Top Cover Preview + Caption Area */}
          <div className="p-4 space-y-3">
            <div className="flex items-start gap-3.5">
              {/* 9:16 Cover Card */}
              <button
                type="button"
                onClick={() => {
                  setEditorTab('cover');
                  setStep('edit');
                }}
                className="relative w-24 aspect-[9/16] rounded-xl overflow-hidden bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0 group cursor-pointer"
              >
                {coverDataUrl ? (
                  <img
                    src={coverDataUrl}
                    alt="Örtük"
                    className={`w-full h-full object-cover ${filterClass}`}
                  />
                ) : (
                  <video
                    src={previewUrl}
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${filterClass}`}
                  />
                )}
                <div className="absolute inset-x-0 bottom-0 py-1.5 px-1 bg-black/70 text-white text-[10px] font-semibold text-center">
                  Örtüyü düzəlt
                </div>
              </button>

              {/* Caption Box */}
              <div className="flex-1 min-w-0 relative">
                <textarea
                  ref={captionInputRef}
                  value={caption}
                  onChange={(e) => onCaptionChange(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.CAPTION_MAX}
                  rows={5}
                  placeholder="Açıqlama yazın... Həştəq (#) və ya qeyd (@) əlavə edin"
                  className="w-full bg-transparent text-sm text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none resize-none"
                />
                <TagAutocompletePopover
                  value={caption}
                  onChange={onCaptionChange}
                  creators={creators}
                  posts={posts}
                  currentUserId={currentUserId}
                  position="bottom"
                />
                <div className="flex items-center justify-between text-[11px] text-zinc-400 mt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => insertTokenToCaption('#')}
                      className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 font-semibold inline-flex items-center gap-1 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                    >
                      <Hash className="w-3 h-3" />
                      Həştəq
                    </button>
                    <button
                      type="button"
                      onClick={() => setTagDrawerOpen((o) => !o)}
                      className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 font-semibold inline-flex items-center gap-1 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                    >
                      <span>@</span>
                      Qeyd et
                    </button>
                  </div>
                  <span className="tabular-nums">
                    {caption.length}/{BLUEPRINT_LIMITS.CAPTION_MAX}
                  </span>
                </div>
              </div>
            </div>

            {/* Suggested Hashtags & Quick Emojis */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
              {SUGGESTED_HASHTAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => insertTokenToCaption(tag)}
                  className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {tag}
                </button>
              ))}
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => insertTokenToCaption(em)}
                  className="w-7 h-7 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-900 text-sm flex items-center justify-center shrink-0 cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          {/* Row 1: Tag People */}
          <div>
            <button
              type="button"
              onClick={() => setTagDrawerOpen((o) => !o)}
              className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 text-sm font-medium">
                <Tag className="w-5 h-5 text-zinc-500" />
                İnsanları işarələ
              </span>
              <span className="flex items-center gap-1.5 text-xs text-zinc-500">
                {taggedUsernames.length > 0
                  ? `${taggedUsernames.length} nəfər`
                  : 'Seç'}
                <ChevronRight
                  className={`w-4 h-4 transition-transform ${
                    tagDrawerOpen ? 'rotate-90' : ''
                  }`}
                />
              </span>
            </button>

            {tagDrawerOpen && (
              <div className="px-4 pb-3 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-900/40">
                <input
                  type="text"
                  value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)}
                  placeholder="İstifadəçi axtar..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 focus:outline-none focus:border-[#0095F6]"
                />
                {availableCreators.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-1">İstifadəçi tapılmadı.</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {availableCreators.map((c) => {
                      const picked = taggedUsernames.includes(c.username);
                      return (
                        <button
                          key={c.uid}
                          type="button"
                          onClick={() => toggleTagCreator(c.username)}
                          className="w-full flex items-center justify-between px-2 py-1.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar
                              src={c.avatarUrl}
                              name={c.displayName}
                              size="xs"
                            />
                            <div className="text-left min-w-0">
                              <div className="text-xs font-semibold truncate">
                                @{c.username}
                              </div>
                              <div className="text-[11px] text-zinc-500 truncate">
                                {c.displayName}
                              </div>
                            </div>
                          </div>
                          {picked && <Check className="w-4 h-4 text-[#0095F6] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Row 2: Add Location */}
          <div>
            <button
              type="button"
              onClick={() => setLocationDrawerOpen((o) => !o)}
              className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 text-sm font-medium">
                <MapPin className="w-5 h-5 text-zinc-500" />
                Məkan əlavə et
              </span>
              <span className="flex items-center gap-1.5 text-xs text-zinc-500 truncate max-w-[170px]">
                {location ? location : 'Seç'}
                <ChevronRight
                  className={`w-4 h-4 shrink-0 transition-transform ${
                    locationDrawerOpen ? 'rotate-90' : ''
                  }`}
                />
              </span>
            </button>

            {locationDrawerOpen && (
              <div className="px-4 pb-3 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-900/40">
                <input
                  type="text"
                  value={location}
                  onChange={(e) => onLocationChange(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.LOCATION_MAX}
                  placeholder="Məs: İçərişəhər, Bakı"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 focus:outline-none focus:border-[#0095F6]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_LOCATIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => onLocationChange(loc)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer ${
                        location === loc
                          ? 'bg-[#0095F6] text-white'
                          : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Row 3: Audio */}
          <div>
            <button
              type="button"
              onClick={() => setAudioDrawerOpen((o) => !o)}
              className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 text-sm font-medium">
                <Music2 className="w-5 h-5 text-zinc-500" />
                Musiqi və səs
              </span>
              <span className="flex items-center gap-1.5 text-xs text-zinc-500 truncate max-w-[180px]">
                {selectedTrackLabel}
                <ChevronRight
                  className={`w-4 h-4 shrink-0 transition-transform ${
                    audioDrawerOpen ? 'rotate-90' : ''
                  }`}
                />
              </span>
            </button>

            {audioDrawerOpen && (
              <div className="px-4 pb-3 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-900/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-500">Videonun orijinal səsi</span>
                  <button
                    type="button"
                    onClick={() => setMuteOriginalAudio((m) => !m)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                      muteOriginalAudio
                        ? 'bg-rose-600 text-white'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {muteOriginalAudio ? 'Bağlı' : 'Açıq'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    stopTrackAudition();
                    setMusicPickerOpen(true);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white text-xs font-bold flex items-center justify-center gap-2 shadow cursor-pointer"
                >
                  <Music2 className="w-4 h-4" />
                  50 000+ Trend Mahnı Kataloqundan Seç
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onMusicTrackChange('Musisiz')}
                    className={`px-2.5 py-2 rounded-xl border text-left text-xs cursor-pointer ${
                      musicTrack === 'Musisiz'
                        ? 'border-[#0095F6] bg-[#0095F6]/10 font-semibold text-[#0095F6]'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="truncate">Orijinal səs</div>
                    <div className="text-[10px] opacity-70 truncate">Musiqisiz</div>
                  </button>
                  {trendingTracks.slice(0, 7).map((track) => {
                    const label = formatMusicLabel(track);
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => onMusicTrackChange(label)}
                        className={`px-2.5 py-2 rounded-xl border text-left text-xs flex items-center gap-2 cursor-pointer ${
                          musicTrack === label
                            ? 'border-[#0095F6] bg-[#0095F6]/10 font-semibold text-[#0095F6]'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {track.artworkUrl && (
                          <img
                            src={track.artworkUrl}
                            alt={track.title}
                            className="w-7 h-7 rounded-md object-cover shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="truncate">{track.title}</div>
                          <div className="text-[10px] opacity-70 truncate">{track.artist}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Row 4: Share to Story Switch */}
          <div className="min-h-[50px] px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Film className="w-5 h-5 text-zinc-500 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium">Hekayəyə də paylaş</div>
                <div className="text-[11px] text-zinc-500">
                  24 saatlıq Hekayədə avtomatik görünsün
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={alsoShareToStory}
              onClick={() => setAlsoShareToStory((v) => !v)}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                alsoShareToStory ? 'bg-[#0095F6]' : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  alsoShareToStory ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Row 5: TikTok-style Privacy & Interaction Controls */}
          <div className="px-4 py-4">
            <PostPrivacyControls
              visibility={visibility}
              allowComments={allowComments}
              allowDownload={allowDownload}
              isVideo
              onChangeVisibility={onVisibilityChange}
              onChangeAllowComments={onAllowCommentsChange}
              onChangeAllowDownload={onAllowDownloadChange}
            />
          </div>

          {/* Row 6: Advanced Settings */}
          <div>
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 text-sm font-medium">
                <SlidersHorizontal className="w-5 h-5 text-zinc-500" />
                Qabaqcıl parametrlər
              </span>
              <ChevronDown
                className={`w-4 h-4 text-zinc-500 transition-transform ${
                  advancedOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {advancedOpen && (
              <div className="px-4 pb-3 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-900/40 text-xs">
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span>Yüksək keyfiyyətdə yüklə (HD 1080p)</span>
                  <input
                    type="checkbox"
                    checked={highQualityUpload}
                    onChange={(e) => setHighQualityUpload(e.target.checked)}
                    className="accent-[#0095F6] w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span>Bəyənmə sayını gizlət</span>
                  <input
                    type="checkbox"
                    checked={hideLikesCount}
                    onChange={(e) => setHideLikesCount(e.target.checked)}
                    className="accent-[#0095F6] w-4 h-4"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Upload Status & File Swap */}
          <div className="px-4 py-3 space-y-2">
            {uploading ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-zinc-500 tabular-nums">
                  <span>Video serverə yüklənir...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-[#0095F6] transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            ) : uploadedUrl ? (
              <div className="flex items-center justify-between text-xs">
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                  Video yükləndi və paylaşıma hazırdır (100%)
                </span>
                <button
                  type="button"
                  onClick={onPickAnotherFile}
                  className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 font-semibold cursor-pointer"
                >
                  Dəyiş
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs">
                <span className="text-rose-600 font-medium">
                  Yükləmə tamamlanmadı
                </span>
                {onRetryUpload && (
                  <button
                    type="button"
                    onClick={onRetryUpload}
                    className="inline-flex items-center gap-1 font-semibold text-[#0095F6] cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Yenidən yüklə
                  </button>
                )}
              </div>
            )}

            {draftNotice && (
              <p className="text-xs font-medium text-[#0095F6]">{draftNotice}</p>
            )}
            {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
          </div>
        </form>

        {/* Bottom Instagram Action Bar */}
        <div className="px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:py-3 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Qaralama
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={() => void triggerPublish()}
            className="flex-1 py-3 px-4 rounded-xl bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
            {publishing && uploading
              ? `Yüklənir (${uploadProgress}%)`
              : studioMode === 'reels'
                ? 'Paylaş'
                : 'Videonu paylaş'}
          </button>
        </div>
      </div>
      {musicPickerOpen && (
        <MusicLibraryPicker
          selectedLabel={musicTrack}
          onSelectTrack={(track) => {
            onMusicTrackChange(track ? formatMusicLabel(track) : 'Musisiz');
            setMusicPickerOpen(false);
          }}
          onClose={() => setMusicPickerOpen(false)}
        />
      )}
    </div>
  );
}
