import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Film,
  Hash,
  ImagePlus,
  Loader2,
  MapPin,
  Music,
  Sparkles,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { uploadMediaFile } from '../lib/forsajService';
import {
  ASPECT_RATIOS,
  BLUEPRINT_LIMITS,
  FILTER_PRESETS,
  getAspectClass,
} from '../lib/validation';
import { formatRemainingBlockTimeAz } from '../lib/moderationService';
import type {
  AspectRatioOption,
  FilterPreset,
  MediaType,
  Post,
  PostVisibility,
  UserModerationState,
  UserProfile,
} from '../types';
import { InstagramVideoShareFlow } from './InstagramVideoShareFlow';
import { MediaRenderer, UserAvatar } from './MediaRenderer';
import { PostPrivacyControls } from './PostPrivacyControls';
import { extractMentions, TagAutocompletePopover } from './RichTagText';
import {
  StoryCameraStudio,
  type AudienceOption,
  type LiveSetupPayload,
  type StudioCaptureResult,
  type StudioCreationMode,
} from './StoryCameraStudio';

interface CreatePostModalProps {
  initialMode?: StudioCreationMode;
  initialMediaType?: MediaType;
  initialAspectRatio?: AspectRatioOption;
  initialFilterName?: FilterPreset;
  initialCaption?: string;
  templateNotice?: string;
  creators?: UserProfile[];
  posts?: Post[];
  currentUserId?: string;
  moderationState?: UserModerationState | null;
  onClose: () => void;
  onStartLive?: (payload: LiveSetupPayload) => void;
  onPublishPost: (payload: {
    mediaType: MediaType;
    mediaUrl: string;
    aspectRatio: AspectRatioOption;
    filterName: FilterPreset;
    caption: string;
    location: string;
    visibility?: PostVisibility;
    allowComments?: boolean;
    allowDownload?: boolean;
  }) => Promise<void>;
  onPublishStory: (payload: {
    mediaType: MediaType;
    mediaUrl: string;
    caption: string;
  }) => Promise<void>;
}

const AUDIENCE_LABELS: Record<AudienceOption, string> = {
  friends: 'Dostlar',
  everyone: 'Hər kəs',
  close_friends: 'Yaxın dostlar',
};

export function CreatePostModal({
  initialMode = 'post',
  initialMediaType = 'image',
  initialAspectRatio,
  initialFilterName = 'Normal',
  initialCaption = '',
  templateNotice,
  creators = [],
  posts = [],
  currentUserId,
  moderationState = null,
  onClose,
  onStartLive,
  onPublishPost,
  onPublishStory,
}: CreatePostModalProps) {
  const [studioMode, setStudioMode] = useState<StudioCreationMode>(initialMode);
  const [mediaType, setMediaType] = useState<MediaType>(initialMediaType);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadedUrl, setUploadedUrl] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>(
    initialAspectRatio || (initialMediaType === 'video' ? '9:16' : '4:5')
  );
  const [filterName, setFilterName] = useState<FilterPreset>(initialFilterName);
  const [caption, setCaption] = useState(initialCaption);
  const [location, setLocation] = useState('');
  const [audience, setAudience] = useState<AudienceOption>('friends');
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const [allowComments, setAllowComments] = useState<boolean>(true);
  const [allowDownload, setAllowDownload] = useState<boolean>(true);
  const [musicTrack, setMusicTrack] = useState('Musisiz');
  const [retouchActive, setRetouchActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [tagPeopleOpen, setTagPeopleOpen] = useState(false);
  const [mediaDimensions, setMediaDimensions] = useState<{
    width: number;
    height: number;
    ext: string;
    sizeMb: number;
    durationSec?: number;
  } | null>(null);
  const selectedFileSizeRef = useRef<number>(0);
  const selectedFileRef = useRef<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const uploadPromiseRef = useRef<Promise<{ url: string; mediaType: MediaType } | null> | null>(null);
  const uploadSeqRef = useRef(0);

  const isStoryStyleMode =
    studioMode === 'story' || studioMode === 'instants' || studioMode === 'canli';
  const isCameraStudioOpen = studioMode !== 'post' && !previewUrl;

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  const maxLimitMbFor = (targetMode: StudioCreationMode, isVideo: boolean) => {
    if (!isVideo) return 30;
    return targetMode === 'story' || targetMode === 'instants' ? 300 : 2048;
  };

  const formatDurationLabel = (sec?: number) => {
    if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
    const mins = Math.floor(sec / 60);
    const remSec = Math.round(sec % 60);
    return mins > 0 ? `${mins} dəq ${remSec} san` : `${remSec} san`;
  };

  const handleFileChange = (
    file: File | undefined,
    overrideMode?: StudioCreationMode
  ) => {
    if (!file) return;
    const effectiveMode = overrideMode || studioMode;
    setError('');
    const isVid =
      file.type.startsWith('video/') ||
      /\.(mp4|m4v|webm|mov|ogv|mkv|3gp)$/i.test(file.name);
    const maxMb = maxLimitMbFor(effectiveMode, isVid);

    if (file.size > maxMb * 1024 * 1024) {
      setError(
        (effectiveMode === 'story' || effectiveMode === 'instants') && isVid
          ? 'Hekayə (Story) videosu maksimum 300 MB ola bilər.'
          : isVid
            ? 'Reels və ya uzun video maksimum 2 GB ola bilər.'
            : 'Şəkil faylı maksimum 30 MB ola bilər.'
      );
      return;
    }

    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
    }
    const localPreview = URL.createObjectURL(file);
    blobUrlRef.current = localPreview;
    const seq = ++uploadSeqRef.current;
    const sizeMb = Math.round((file.size / (1024 * 1024)) * 10) / 10;
    selectedFileSizeRef.current = file.size;
    selectedFileRef.current = file;

    setPreviewUrl(localPreview);
    setUploadedUrl('');
    setMediaType(isVid ? 'video' : 'image');
    setMediaDimensions(null);
    const ext = (file.name.split('.').pop() || (isVid ? 'mp4' : 'jpg')).toUpperCase();

    if (isVid) {
      setAspectRatio('9:16');
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.src = localPreview;
      probe.onloadedmetadata = () => {
        const w = probe.videoWidth;
        const h = probe.videoHeight;
        const dur = Number.isFinite(probe.duration) ? probe.duration : undefined;
        if (w > 0 && h > 0) {
          setMediaDimensions({ width: w, height: h, ext, sizeMb, durationSec: dur });
          if (effectiveMode === 'post') {
            const ratio = w / h;
            if (ratio <= 0.68) setAspectRatio('9:16');
            else if (ratio <= 0.9) setAspectRatio('4:5');
            else if (ratio <= 1.15) setAspectRatio('1:1');
            else if (ratio <= 1.55) setAspectRatio('4:3');
            else setAspectRatio('16:9');
          }
        }
      };
    } else {
      if (effectiveMode !== 'post') {
        setAspectRatio(effectiveMode === 'instants' ? '1:1' : '9:16');
      }
      const imgProbe = new Image();
      imgProbe.src = localPreview;
      imgProbe.onload = () => {
        if (imgProbe.naturalWidth > 0 && imgProbe.naturalHeight > 0) {
          setMediaDimensions({
            width: imgProbe.naturalWidth,
            height: imgProbe.naturalHeight,
            ext,
            sizeMb,
          });
        }
      };
    }

    setUploading(true);
    setUploadProgress(2);
    const promise: Promise<{ url: string; mediaType: MediaType } | null> =
      uploadMediaFile(file, (pct) => {
        if (uploadSeqRef.current === seq) {
          setUploadProgress(pct);
        }
      })
        .then((result) => {
          if (uploadSeqRef.current === seq) {
            setUploadedUrl(result.url);
            setMediaType(result.mediaType);
            setUploading(false);
          }
          return result;
        })
        .catch((err) => {
          if (uploadSeqRef.current === seq) {
            setUploading(false);
            setUploadProgress(0);
            setError(err instanceof Error ? err.message : 'Fayl yüklənmədi.');
          }
          return null;
        });
    uploadPromiseRef.current = promise;
  };

  const handleStudioCapture = (result: StudioCaptureResult) => {
    setFilterName(result.filterName);
    setAudience(result.audience);
    setMusicTrack(result.musicTrack);
    setRetouchActive(result.retouch);
    handleFileChange(result.file, result.mode);
  };

  const handleGalleryFromStudio = (
    file: File,
    meta: Omit<StudioCaptureResult, 'file' | 'mediaType'>
  ) => {
    setFilterName(meta.filterName);
    setAudience(meta.audience);
    setMusicTrack(meta.musicTrack);
    setRetouchActive(meta.retouch);
    handleFileChange(file, meta.mode);
  };

  const resetPreviewToCamera = () => {
    uploadSeqRef.current += 1;
    uploadPromiseRef.current = null;
    selectedFileSizeRef.current = 0;
    selectedFileRef.current = null;
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setPreviewUrl('');
    setUploadedUrl('');
    setUploadProgress(0);
    setUploading(false);
    setMediaDimensions(null);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      moderationState?.accountBlockedUntilMs &&
      moderationState.accountBlockedUntilMs > Date.now()
    ) {
      setError(
        `Səhifəniz 5 günlük bloklanıb. Qalan müddət: ${formatRemainingBlockTimeAz(
          moderationState.accountBlockedUntilMs
        )}.`
      );
      return;
    }
    if (!previewUrl) {
      setError('Zəhmət olmasa şəkil və ya video əlavə edin.');
      return;
    }
    if (
      (studioMode === 'story' || studioMode === 'instants') &&
      mediaType === 'video' &&
      selectedFileSizeRef.current > 300 * 1024 * 1024
    ) {
      setError('Hekayə (Story) videosu maksimum 300 MB ola bilər.');
      return;
    }
    setError('');
    setPublishing(true);
    try {
      let finalUrl = uploadedUrl;
      let finalMediaType = mediaType;
      if (!finalUrl && uploadPromiseRef.current) {
        const res = await uploadPromiseRef.current;
        if (res) {
          finalUrl = res.url;
          finalMediaType = res.mediaType;
        }
      }
      if (!finalUrl && selectedFileRef.current) {
        const seq = ++uploadSeqRef.current;
        setUploading(true);
        setUploadProgress(2);
        try {
          const res = await uploadMediaFile(selectedFileRef.current, (pct) => {
            if (uploadSeqRef.current === seq) {
              setUploadProgress(pct);
            }
          });
          if (uploadSeqRef.current === seq) {
            setUploadedUrl(res.url);
            setMediaType(res.mediaType);
          }
          finalUrl = res.url;
          finalMediaType = res.mediaType;
        } finally {
          if (uploadSeqRef.current === seq) {
            setUploading(false);
          }
        }
      }
      if (!finalUrl) {
        setError((prev) => prev || 'Media yüklənməsi tamamlanmadı. Yenidən cəhd edin.');
        setPublishing(false);
        return;
      }

      if (isStoryStyleMode) {
        const prefixParts: string[] = [];
        if (studioMode === 'instants') prefixParts.push('Instants');
        if (studioMode === 'canli') prefixParts.push('Canlı');
        if (audience !== 'friends') prefixParts.push(AUDIENCE_LABELS[audience]);
        if (musicTrack && musicTrack !== 'Musisiz') prefixParts.push(`🎵 ${musicTrack}`);
        const prefix = prefixParts.length > 0 ? `${prefixParts.join(' · ')} — ` : '';
        const combinedCaption = `${prefix}${caption}`.slice(
          0,
          BLUEPRINT_LIMITS.STORY_CAPTION_MAX
        );

        await onPublishStory({
          mediaType: finalMediaType,
          mediaUrl: finalUrl,
          caption: combinedCaption,
        });
      } else {
        const musicSuffix =
          musicTrack && musicTrack !== 'Musisiz' ? `\n🎵 ${musicTrack}` : '';
        await onPublishPost({
          mediaType: finalMediaType,
          mediaUrl: finalUrl,
          aspectRatio: studioMode === 'reels' ? '9:16' : aspectRatio,
          filterName,
          caption: `${caption}${musicSuffix}`.slice(
            0,
            BLUEPRINT_LIMITS.CAPTION_MAX
          ),
          location: location.slice(0, BLUEPRINT_LIMITS.LOCATION_MAX),
          visibility,
          allowComments,
          allowDownload,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Paylaşım mümkün olmadı.');
    } finally {
      setPublishing(false);
    }
  };

  const publishVideoFromInstagramFlow = async (opts: {
    alsoShareToStory: boolean;
    muteOriginalAudio: boolean;
    playbackSpeed: number;
    trimStart: number;
    trimEnd: number;
    taggedUsernames: string[];
    visibility: PostVisibility;
    allowComments: boolean;
    allowDownload: boolean;
  }): Promise<boolean> => {
    if (
      moderationState?.accountBlockedUntilMs &&
      moderationState.accountBlockedUntilMs > Date.now()
    ) {
      setError(
        `Səhifəniz 5 günlük bloklanıb. Qalan müddət: ${formatRemainingBlockTimeAz(
          moderationState.accountBlockedUntilMs
        )}.`
      );
      return false;
    }
    if (!previewUrl) {
      setError('Zəhmət olmasa video faylı seçin.');
      return false;
    }
    setError('');
    setPublishing(true);
    try {
      let finalUrl = uploadedUrl;
      let finalMediaType = mediaType;
      if (!finalUrl && uploadPromiseRef.current) {
        const res = await uploadPromiseRef.current;
        if (res) {
          finalUrl = res.url;
          finalMediaType = res.mediaType;
        }
      }
      if (!finalUrl && selectedFileRef.current) {
        const seq = ++uploadSeqRef.current;
        setUploading(true);
        setUploadProgress(2);
        try {
          const res = await uploadMediaFile(selectedFileRef.current, (pct) => {
            if (uploadSeqRef.current === seq) {
              setUploadProgress(pct);
            }
          });
          if (uploadSeqRef.current === seq) {
            setUploadedUrl(res.url);
            setMediaType(res.mediaType);
          }
          finalUrl = res.url;
          finalMediaType = res.mediaType;
        } finally {
          if (uploadSeqRef.current === seq) {
            setUploading(false);
          }
        }
      }
      if (!finalUrl) {
        setError((prev) => prev || 'Video yüklənməsi tamamlanmadı. Yenidən cəhd edin.');
        setPublishing(false);
        return false;
      }

      const missingTags = opts.taggedUsernames
        .map((u) => `@${u}`)
        .filter((tag) => !caption.includes(tag));
      const tagsSuffix = missingTags.length > 0 ? ` ${missingTags.join(' ')}` : '';
      const musicSuffix =
        musicTrack && musicTrack !== 'Musisiz' ? `\n🎵 ${musicTrack}` : '';
      const finalCaption = `${caption}${tagsSuffix}${musicSuffix}`.slice(
        0,
        BLUEPRINT_LIMITS.CAPTION_MAX
      );

      await onPublishPost({
        mediaType: finalMediaType,
        mediaUrl: finalUrl,
        aspectRatio: studioMode === 'reels' ? '9:16' : aspectRatio,
        filterName,
        caption: finalCaption,
        location: location.slice(0, BLUEPRINT_LIMITS.LOCATION_MAX),
        visibility: opts.visibility,
        allowComments: opts.allowComments,
        allowDownload: opts.allowDownload,
      });

      if (opts.alsoShareToStory) {
        await onPublishStory({
          mediaType: finalMediaType,
          mediaUrl: finalUrl,
          caption: finalCaption.slice(0, BLUEPRINT_LIMITS.STORY_CAPTION_MAX),
        });
      }
      onClose();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Paylaşım mümkün olmadı.');
      return false;
    } finally {
      setPublishing(false);
    }
  };

  if (isCameraStudioOpen) {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full h-[100dvh] sm:h-auto sm:max-w-[440px] sm:max-h-[92dvh] sm:rounded-3xl overflow-hidden bg-black border border-zinc-800 shadow-2xl flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <StoryCameraStudio
            mode={studioMode}
            onModeChange={(nextMode) => setStudioMode(nextMode)}
            onClose={onClose}
            onCaptureReady={handleStudioCapture}
            onOpenGalleryFile={handleGalleryFromStudio}
            onStartLive={onStartLive}
            liveBlockedUntilMs={moderationState?.liveBlockedUntilMs || 0}
            accountBlockedUntilMs={moderationState?.accountBlockedUntilMs || 0}
          />
        </div>
      </div>
    );
  }

  if (previewUrl && mediaType === 'video' && !isStoryStyleMode) {
    return (
      <>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/x-m4v,video/webm,video/quicktime,video/x-matroska,.mp4,.m4v,.mov,.webm,.mkv"
          onChange={(e) => {
            handleFileChange(e.target.files?.[0]);
            e.target.value = '';
          }}
          className="hidden"
        />
        <InstagramVideoShareFlow
          studioMode={studioMode}
          previewUrl={previewUrl}
          aspectRatio={aspectRatio}
          filterName={filterName}
          caption={caption}
          location={location}
          audience={audience}
          visibility={visibility}
          allowComments={allowComments}
          allowDownload={allowDownload}
          musicTrack={musicTrack}
          retouchActive={retouchActive}
          uploading={uploading}
          uploadProgress={uploadProgress}
          uploadedUrl={uploadedUrl}
          publishing={publishing}
          error={error}
          templateNotice={templateNotice}
          mediaDimensions={mediaDimensions}
          creators={creators}
          posts={posts}
          currentUserId={currentUserId}
          onAspectRatioChange={setAspectRatio}
          onFilterChange={setFilterName}
          onCaptionChange={setCaption}
          onLocationChange={setLocation}
          onAudienceChange={setAudience}
          onVisibilityChange={setVisibility}
          onAllowCommentsChange={setAllowComments}
          onAllowDownloadChange={setAllowDownload}
          onMusicTrackChange={setMusicTrack}
          onRetouchChange={setRetouchActive}
          onPickAnotherFile={() => fileInputRef.current?.click()}
          onRetryUpload={
            !uploading && !uploadedUrl && selectedFileRef.current
              ? () => {
                  if (selectedFileRef.current) {
                    handleFileChange(selectedFileRef.current);
                  }
                }
              : undefined
          }
          onBackToCamera={studioMode === 'reels' ? resetPreviewToCamera : undefined}
          onClose={onClose}
          onPublish={publishVideoFromInstagramFlow}
        />
      </>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 overflow-x-auto no-scrollbar">
            {studioMode !== 'post' && previewUrl && (
              <button
                type="button"
                onClick={resetPreviewToCamera}
                aria-label="Kameraya qayıt"
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-50 whitespace-nowrap shrink-0">
              {studioMode === 'instants'
                ? 'Instants paylaş'
                : studioMode === 'reels'
                  ? 'Reels paylaş'
                  : studioMode === 'canli'
                    ? 'Canlı yayım'
                    : studioMode === 'story'
                      ? 'Hekayə paylaş'
                      : 'Yeni paylaşım'}
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 shrink-0">
              {(
                [
                  { id: 'post', label: 'Paylaşım' },
                  { id: 'story', label: 'Hekayə' },
                  { id: 'instants', label: 'Instants' },
                  { id: 'reels', label: 'Reels' },
                  { id: 'canli', label: 'Canlı' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id !== 'post' && tab.id !== studioMode && previewUrl) {
                      resetPreviewToCamera();
                    }
                    setStudioMode(tab.id);
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    studioMode === tab.id
                      ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2">
          {/* Left: Media Dropzone & Instant Preview */}
          <div className="p-5 border-b md:border-b-0 md:border-r border-zinc-200 dark:border-zinc-800 flex flex-col gap-4">
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/x-m4v,video/webm,video/quicktime,video/x-matroska,.mp4,.m4v,.mov,.webm,.mkv"
                onChange={(e) => {
                  handleFileChange(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />
              {!previewUrl ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleFileChange(e.dataTransfer.files?.[0]);
                    }}
                    className="w-full aspect-square max-h-[300px] md:max-h-none rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-rose-500 flex flex-col items-center justify-center gap-3 p-6 text-center transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-zinc-400">
                      <ImagePlus className="w-7 h-7" />
                      <Film className="w-7 h-7" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Şəkil və ya video seçin
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                        MP4 (tövsiyə), WEBM, MOV, MKV · JPG, PNG, WEBP
                      </p>
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1.5">
                        Reels / Uzun video: 30+ dəq · maks. 2 GB
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioMode('reels')}
                    className="w-full py-2.5 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Film className="w-4 h-4 text-rose-500" />
                    Reels kamerası ilə çək
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div
                    style={
                      retouchActive
                        ? { filter: 'brightness(1.07) contrast(1.02) saturate(1.08)' }
                        : undefined
                    }
                    className={`w-full ${
                      isStoryStyleMode ? 'aspect-[9/16]' : getAspectClass(aspectRatio)
                    } max-h-[360px] rounded-xl overflow-hidden bg-zinc-950 relative`}
                  >
                    <MediaRenderer
                      mediaType={mediaType}
                      mediaUrl={previewUrl}
                      filterName={filterName}
                      alt="Önizləmə"
                      autoPlayVideo
                      bypassModalLock
                    />
                    {musicTrack !== 'Musisiz' && (
                      <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-semibold inline-flex items-center gap-1.5">
                        <Music className="w-3 h-3 text-rose-400" />
                        {musicTrack}
                      </div>
                    )}
                  </div>
                  {mediaDimensions && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      Fayl: {mediaDimensions.width} × {mediaDimensions.height} px · {mediaDimensions.ext}
                      {mediaDimensions.durationSec ? ` · ${formatDurationLabel(mediaDimensions.durationSec)}` : ''} · {mediaDimensions.sizeMb} MB
                    </p>
                  )}
                  {uploading ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        <span>Serverə yüklənir...</span>
                        <span>{uploadProgress}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-rose-600 transition-all duration-150"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  ) : uploadedUrl ? (
                    <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      Paylaşıma hazırdır (100%)
                    </p>
                  ) : null}
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Başqa fayl seç
                    </button>
                    {!uploading && !uploadedUrl && selectedFileRef.current && (
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedFileRef.current) {
                            handleFileChange(selectedFileRef.current);
                          }
                        }}
                        className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        Yenidən yüklə
                      </button>
                    )}
                    {studioMode !== 'post' && (
                      <button
                        type="button"
                        onClick={resetPreviewToCamera}
                        className="text-xs font-semibold text-zinc-500 hover:underline cursor-pointer"
                      >
                        Kameraya qayıt
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Caption, Location, Aspect Ratio & Filter */}
          <div className="p-5 flex flex-col gap-4">
            {templateNotice && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                {templateNotice}
              </div>
            )}

            {isStoryStyleMode && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-xs font-semibold">
                  <Users className="w-3.5 h-3.5" />
                  {AUDIENCE_LABELS[audience]}
                </span>
                {filterName !== 'Normal' && (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold">
                    <Sparkles className="w-3.5 h-3.5" />
                    {filterName}
                  </span>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1.5">
                {isStoryStyleMode ? 'Hekayə mətni' : 'Açıqlama'}
              </label>
              <div className="relative">
                <textarea
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={
                    isStoryStyleMode
                      ? BLUEPRINT_LIMITS.STORY_CAPTION_MAX
                      : BLUEPRINT_LIMITS.CAPTION_MAX
                  }
                  rows={4}
                  placeholder="Bu kadr haqqında düşüncələrini yaz... (#teq və ya @istifadəçi)"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
                />
                <TagAutocompletePopover
                  value={caption}
                  onChange={setCaption}
                  creators={creators}
                  posts={posts}
                  currentUserId={currentUserId}
                  position="bottom"
                />
              </div>
              <div className="flex items-center justify-between gap-2 mt-1.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(['#vipaura', '#bakı', '#azərbaycan', '#kəşfet', '#foto', '#səyahət'] as const).map(
                    (tag) => {
                      const already = caption.toLowerCase().includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            if (already) return;
                            const maxLen = isStoryStyleMode
                              ? BLUEPRINT_LIMITS.STORY_CAPTION_MAX
                              : BLUEPRINT_LIMITS.CAPTION_MAX;
                            const next = caption.trimEnd()
                              ? `${caption.trimEnd()} ${tag} `
                              : `${tag} `;
                            setCaption(next.slice(0, maxLen));
                          }}
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                            already
                              ? 'bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                          }`}
                        >
                          <Hash className="w-2.5 h-2.5" />
                          {tag.slice(1)}
                        </button>
                      );
                    }
                  )}
                </div>
                <span className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                  {caption.length} /{' '}
                  {isStoryStyleMode
                    ? BLUEPRINT_LIMITS.STORY_CAPTION_MAX
                    : BLUEPRINT_LIMITS.CAPTION_MAX}
                </span>
              </div>

              {creators.some((c) => c.uid !== currentUserId) && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => setTagPeopleOpen((o) => !o)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Tag className="w-3.5 h-3.5 text-rose-500" />
                    İnsanları işarələ (@)
                    {extractMentions(caption).length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] tabular-nums">
                        {extractMentions(caption).length}
                      </span>
                    )}
                  </button>
                  {tagPeopleOpen && (
                    <div className="mt-2 p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                      {creators
                        .filter((c) => c.uid !== currentUserId)
                        .map((creator) => {
                          const mentionToken = `@${creator.username}`;
                          const isTagged = extractMentions(caption).includes(
                            creator.username.toLowerCase()
                          );
                          return (
                            <button
                              key={creator.uid}
                              type="button"
                              onClick={() => {
                                const maxLen = isStoryStyleMode
                                  ? BLUEPRINT_LIMITS.STORY_CAPTION_MAX
                                  : BLUEPRINT_LIMITS.CAPTION_MAX;
                                if (isTagged) {
                                  const cleaned = caption
                                    .replace(
                                      new RegExp(
                                        `(^|\\s)@${creator.username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$|[.,!?;:])`,
                                        'gi'
                                      ),
                                      ' '
                                    )
                                    .replace(/\s{2,}/g, ' ')
                                    .trimStart();
                                  setCaption(cleaned);
                                } else {
                                  const next = caption.trimEnd()
                                    ? `${caption.trimEnd()} ${mentionToken} `
                                    : `${mentionToken} `;
                                  setCaption(next.slice(0, maxLen));
                                }
                              }}
                              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                                isTagged
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-rose-500'
                              }`}
                            >
                              <UserAvatar
                                src={creator.avatarUrl}
                                name={creator.displayName}
                                size="xs"
                              />
                              <span>@{creator.username}</span>
                              {isTagged && <Check className="w-3 h-3" />}
                            </button>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {isStoryStyleMode && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Hekayə (Story) limiti: maksimum 300 MB (tövsiyə: 20–50 MB) · 1080 × 1920 px · MP4.
              </p>
            )}

            {!isStoryStyleMode && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Məkan
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      maxLength={BLUEPRINT_LIMITS.LOCATION_MAX}
                      placeholder="Məs: İçərişəhər, Bakı"
                      className="w-full pl-9 pr-3.5 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Çərçivə ölçüsü və nisbəti
                    </label>
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      {ASPECT_RATIOS.find((a) => a.value === aspectRatio)?.resolutionPx}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {ASPECT_RATIOS.map((ar) => (
                      <button
                        key={ar.value}
                        type="button"
                        onClick={() => setAspectRatio(ar.value)}
                        className={`px-2.5 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                          aspectRatio === ar.value
                            ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/30 text-rose-600'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        <div className="text-xs font-semibold flex items-center justify-between gap-1">
                          <span>{ar.label}</span>
                          {ar.value === '9:16' && mediaType === 'video' && (
                            <span className="text-[10px] font-bold">Ən yaxşı</span>
                          )}
                        </div>
                        <div className="text-[10px] opacity-75 tabular-nums mt-0.5">
                          {ar.resolutionPx}
                        </div>
                      </button>
                    ))}
                  </div>
                  {mediaType === 'video' && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1.5">
                      Məsləhət: Reels və Story üçün 1080 × 1920 px (9:16, MP4) tam ekran görüntü verir.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Filtr
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {FILTER_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => setFilterName(preset.name)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          filterName === preset.name
                            ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/30 text-rose-600'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-1 border-t border-zinc-200 dark:border-zinc-800">
                  <PostPrivacyControls
                    visibility={visibility}
                    allowComments={allowComments}
                    allowDownload={allowDownload}
                    isVideo={mediaType === 'video'}
                    onChangeVisibility={setVisibility}
                    onChangeAllowComments={setAllowComments}
                    onChangeAllowDownload={setAllowDownload}
                  />
                </div>
              </>
            )}

            {error && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
                {error}
              </div>
            )}

            <div className="mt-auto pt-3 pb-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200 whitespace-nowrap cursor-pointer"
              >
                Ləğv et
              </button>
              <button
                type="submit"
                disabled={publishing || !previewUrl}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
                {publishing && uploading
                  ? `Yüklənir (${uploadProgress}%)`
                  : studioMode === 'instants'
                      ? 'Instants paylaş'
                      : studioMode === 'canli'
                        ? 'Canlını paylaş'
                        : studioMode === 'reels'
                          ? 'Reels paylaş'
                          : studioMode === 'story'
                            ? 'Hekayəni paylaş'
                            : 'Paylaş'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
