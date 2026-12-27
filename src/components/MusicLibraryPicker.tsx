import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Flame,
  Loader2,
  Music2,
  Pause,
  Play,
  Search,
  VolumeX,
  X,
} from 'lucide-react';
import {
  fetchTrendingMusic,
  formatMusicLabel,
  formatTrackDuration,
  MUSIC_CATEGORIES,
  searchRealMusic,
  type MusicCategoryId,
  type RealMusicTrack,
} from '../lib/musicCatalog';

interface MusicLibraryPickerProps {
  selectedLabel: string;
  onSelectTrack: (track: RealMusicTrack | null) => void;
  onClose: () => void;
}

export function MusicLibraryPicker({
  selectedLabel,
  onSelectTrack,
  onClose,
}: MusicLibraryPickerProps) {
  const [category, setCategory] = useState<MusicCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [tracks, setTracks] = useState<RealMusicTrack[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [audioErrorId, setAudioErrorId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeSearchSeqRef = useRef(0);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    setPlayingTrackId(null);
  };

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    const seq = ++activeSearchSeqRef.current;

    if (trimmed) {
      setLoading(true);
      const timer = window.setTimeout(() => {
        void searchRealMusic(trimmed, 45).then((res) => {
          if (activeSearchSeqRef.current !== seq) return;
          setTracks(res.tracks);
          setHasMore(false);
          setLoading(false);
        });
      }, 280);
      return () => window.clearTimeout(timer);
    }

    setLoading(true);
    setPage(0);
    void fetchTrendingMusic(category, 0, 40).then((res) => {
      if (activeSearchSeqRef.current !== seq) return;
      setTracks(res.tracks);
      setHasMore(res.hasMore);
      setLoading(false);
    });
  }, [category, searchQuery]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || searchQuery.trim()) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await fetchTrendingMusic(category, nextPage, 40);
      setTracks((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const merged = [...prev];
        for (const t of res.tracks) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            merged.push(t);
          }
        }
        return merged;
      });
      setPage(nextPage);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const togglePlayPreview = (track: RealMusicTrack) => {
    if (playingTrackId === track.id) {
      stopAudio();
      return;
    }
    stopAudio();
    if (!track.previewUrl) {
      setAudioErrorId(track.id);
      return;
    }
    setAudioErrorId(null);
    const audio = new Audio(track.previewUrl);
    audio.volume = 0.85;
    audioRef.current = audio;
    setPlayingTrackId(track.id);

    audio.onended = () => {
      setPlayingTrackId((curr) => (curr === track.id ? null : curr));
    };
    audio.onerror = () => {
      setPlayingTrackId((curr) => (curr === track.id ? null : curr));
      setAudioErrorId(track.id);
    };
    void audio.play().catch(() => {
      setPlayingTrackId(null);
      setAudioErrorId(track.id);
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[88dvh] sm:h-[82dvh] sm:max-w-[480px] rounded-t-3xl sm:rounded-3xl overflow-hidden bg-zinc-950 text-white border border-zinc-800 shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-4 pt-3 pb-2.5 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-rose-600 to-amber-500 flex items-center justify-center shrink-0">
              <Music2 className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold flex items-center gap-1.5">
                <span>Trend Mahnılar</span>
                <span className="px-1.5 py-0.5 rounded-full bg-rose-600/20 border border-rose-500/40 text-rose-400 text-[10px] font-bold">
                  50 000+ kataloq
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 truncate">
                Real musiqi seç · 30 san dinlə və videoya əlavə et
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopAudio();
              onClose();
            }}
            aria-label="Bağla"
            className="w-9 h-9 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Categories */}
        <div className="px-4 pt-3 pb-2 space-y-2.5 border-b border-zinc-800/80 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="50 000+ real mahnı və ya sənətçi axtar..."
              className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Axtarışı təmizlə"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {MUSIC_CATEGORIES.map((cat) => {
              const active = category === cat.id && !searchQuery.trim();
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategory(cat.id);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-zinc-950'
                      : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Original Audio Option */}
        <div className="px-4 py-2 border-b border-zinc-900 flex items-center justify-between gap-2 shrink-0 bg-zinc-950">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              onSelectTrack(null);
              onClose();
            }}
            className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between cursor-pointer ${
              selectedLabel === 'Musisiz'
                ? 'border-[#0095F6] bg-[#0095F6]/15 text-[#38BDF8]'
                : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-900'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <VolumeX className="w-4 h-4" />
              Musiqisiz (Yalnız videonun orijinal səsi)
            </span>
            {selectedLabel === 'Musisiz' && <Check className="w-4 h-4" />}
          </button>
        </div>

        {/* Track List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {loading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-2.5 text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-rose-500" />
              <span className="text-xs">Real trend mahnılar yüklənir...</span>
            </div>
          ) : tracks.length === 0 ? (
            <div className="py-14 text-center space-y-2 text-zinc-400">
              <Music2 className="w-8 h-8 mx-auto opacity-50" />
              <p className="text-xs">Bu sorğuya uyğun mahnı tapılmadı.</p>
            </div>
          ) : (
            <>
              {tracks.map((track, idx) => {
                const label = formatMusicLabel(track);
                const isSelected = selectedLabel === label;
                const isPlaying = playingTrackId === track.id;

                return (
                  <div
                    key={track.id}
                    className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-colors ${
                      isSelected
                        ? 'border-[#0095F6] bg-[#0095F6]/10'
                        : 'border-zinc-800/80 bg-zinc-900/60 hover:bg-zinc-900'
                    }`}
                  >
                    {/* Cover + Play Button */}
                    <button
                      type="button"
                      onClick={() => togglePlayPreview(track)}
                      aria-label={isPlaying ? 'Dayandır' : 'Dinlə'}
                      className="relative w-12 h-12 rounded-xl overflow-hidden bg-zinc-800 shrink-0 cursor-pointer group"
                    >
                      {track.artworkUrl ? (
                        <img
                          src={track.artworkUrl}
                          alt={track.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-rose-600 to-indigo-700 flex items-center justify-center">
                          <Music2 className="w-5 h-5 text-white" />
                        </div>
                      )}
                      <div
                        className={`absolute inset-0 flex items-center justify-center transition-colors ${
                          isPlaying
                            ? 'bg-black/55'
                            : 'bg-black/35 group-hover:bg-black/55'
                        }`}
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 text-white fill-white" />
                        ) : (
                          <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                        )}
                      </div>
                    </button>

                    {/* Track Meta */}
                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        onSelectTrack(track);
                        onClose();
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        {idx < 10 && !searchQuery.trim() && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600/20 text-rose-400 text-[10px] font-bold shrink-0">
                            <Flame className="w-2.5 h-2.5" />
                            #{idx + 1}
                          </span>
                        )}
                        <span className="text-xs sm:text-sm font-semibold text-white truncate">
                          {track.title}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {track.artist} · {track.genre}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-zinc-500 mt-0.5 tabular-nums">
                        <span>{formatTrackDuration(track.durationMs)}</span>
                        <span>·</span>
                        <span>{track.playsLabel} video</span>
                        {audioErrorId === track.id && (
                          <span className="text-amber-400">Önizləmə yoxdur</span>
                        )}
                      </div>
                    </button>

                    {/* Select Action */}
                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        onSelectTrack(track);
                        onClose();
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                        isSelected
                          ? 'bg-[#0095F6] text-white'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                      }`}
                    >
                      {isSelected ? 'Seçilib' : 'Seç'}
                    </button>
                  </div>
                );
              })}

              {hasMore && !searchQuery.trim() && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                  className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Daha çox trend mahnı yüklə (50K+ kataloq)
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
