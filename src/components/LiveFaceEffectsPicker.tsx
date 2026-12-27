import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Flame,
  Search,
  Shuffle,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  FACE_EFFECT_CATEGORIES,
  FaceEffectCategoryId,
  LIVE_FACE_EFFECTS,
  LiveFaceEffect,
} from '../lib/liveFaceEffects';
import {
  type FaceTrackerStatus,
  subscribeFaceTrackerStatus,
} from '../lib/faceMeshTracker';

interface LiveFaceEffectsPickerProps {
  selectedEffectId: string;
  intensity: number;
  onSelectEffect: (effectId: string) => void;
  onIntensityChange: (intensity: number) => void;
  onClose: () => void;
}

type ExtendedTabId = 'trending' | FaceEffectCategoryId;

const FAV_STORAGE_KEY = 'vipaura_fav_face_effects';
const PAGE_BATCH = 60;

export const LiveFaceEffectsPicker: React.FC<LiveFaceEffectsPickerProps> = ({
  selectedEffectId,
  intensity,
  onSelectEffect,
  onIntensityChange,
  onClose,
}) => {
  const [category, setCategory] = useState<ExtendedTabId>('trending');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_BATCH);
  const [trackerStatus, setTrackerStatus] = useState<FaceTrackerStatus>('idle');
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAV_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    return subscribeFaceTrackerStatus(setTrackerStatus);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // ignore storage errors
    }
  }, [favorites]);

  const toggleFavorite = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [id, ...prev]
    );
  };

  const filteredEffects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return LIVE_FACE_EFFECTS.filter((effect) => {
      if (category === 'trending' && !effect.isHot) return false;
      if (category === 'favorites' && !favorites.includes(effect.id)) return false;
      if (
        category !== 'all' &&
        category !== 'trending' &&
        category !== 'favorites' &&
        effect.category !== category
      ) {
        return false;
      }
      if (q) {
        return (
          effect.name.toLowerCase().includes(q) ||
          effect.id.toLowerCase().includes(q) ||
          effect.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [category, favorites, searchQuery]);

  const visibleEffects = useMemo(
    () => filteredEffects.slice(0, visibleLimit),
    [filteredEffects, visibleLimit]
  );

  const selectedEffect: LiveFaceEffect | undefined = useMemo(
    () => LIVE_FACE_EFFECTS.find((e) => e.id === selectedEffectId),
    [selectedEffectId]
  );

  const handleShuffle = () => {
    const pool = filteredEffects.length > 0 ? filteredEffects : LIVE_FACE_EFFECTS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) onSelectEffect(pick.id);
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex flex-col justify-end bg-transparent"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mx-auto flex max-h-[46vh] sm:max-h-[48vh] w-full max-w-2xl flex-col rounded-t-3xl border-t border-white/15 bg-zinc-950/88 backdrop-blur-xl text-white shadow-2xl">
        {/* Compact TikTok Drag Handle + Header */}
        <div className="flex flex-col pt-2 pb-2 px-3.5 border-b border-white/10">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/25" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#25F4EE] via-[#FE2C55] to-fuchsia-500 text-white shadow">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-xs font-black tracking-wide">AR Effektlər</h3>
                  <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-[#25F4EE] border border-[#25F4EE]/30">
                    {trackerStatus === 'ready' ? '3D İzləmə' : '1 000'}
                  </span>
                </div>
                <p className="text-[10px] text-white/60 truncate">
                  {selectedEffect
                    ? `${selectedEffect.icon} ${selectedEffect.name} · Ağzını aç, göz qırp və ya gül ✨`
                    : 'Canlı üz maskaları, gözəllik və reaksiyalar'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleShuffle}
                title="Təsadüfi effekt"
                aria-label="Təsadüfi effekt"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/85 hover:bg-white/20 active:scale-90 transition cursor-pointer"
              >
                <Shuffle className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen((prev) => !prev)}
                title="Axtar"
                aria-label="Axtar"
                className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                  searchOpen || searchQuery
                    ? 'bg-[#FE2C55] text-white'
                    : 'bg-white/10 text-white/85 hover:bg-white/20'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
              </button>
              {selectedEffect && (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full bg-gradient-to-r from-[#FE2C55] to-fuchsia-500 px-3 py-1 text-[10px] font-bold text-white shadow hover:opacity-90 cursor-pointer"
                >
                  Hazır
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Bağla"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Search input (toggleable for uncluttered TikTok feel) */}
          {(searchOpen || searchQuery) && (
            <div className="relative mt-2">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleLimit(PAGE_BATCH);
                  if (e.target.value.trim() && category === 'trending') {
                    setCategory('all');
                  }
                }}
                placeholder="Effekt axtar (Dovşan, Pişik, Neon, Tac, Ürək)..."
                className="w-full rounded-xl border border-white/15 bg-white/10 py-1.5 pl-8 pr-7 text-[11px] text-white placeholder:text-white/45 focus:border-[#25F4EE] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Compact intensity slider when an effect is active */}
          {selectedEffect && (
            <div className="mt-2 flex items-center gap-2.5 rounded-xl bg-white/6 px-2.5 py-1.5">
              <span className="text-[10px] font-bold text-white/75 whitespace-nowrap tabular-nums">
                Güc {intensity}%
              </span>
              <input
                type="range"
                min={15}
                max={100}
                value={intensity}
                onChange={(e) => onIntensityChange(Number(e.target.value))}
                className="h-1 w-full accent-[#FE2C55] cursor-pointer"
              />
            </div>
          )}
        </div>

        {/* TikTok-style Underline Category Tabs */}
        <div className="flex gap-1.5 overflow-x-auto px-3.5 py-2 border-b border-white/8 no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setCategory('trending');
              setVisibleLimit(PAGE_BATCH);
            }}
            className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
              category === 'trending'
                ? 'bg-gradient-to-r from-[#FE2C55] to-orange-500 text-white shadow'
                : 'bg-white/8 text-white/75 hover:bg-white/15'
            }`}
          >
            <Flame className="h-3 w-3" />
            <span>Trend</span>
          </button>

          {FACE_EFFECT_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategory(cat.id);
                  setVisibleLimit(PAGE_BATCH);
                }}
                className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-white text-zinc-950 shadow'
                    : 'bg-white/8 text-white/75 hover:bg-white/15'
                }`}
              >
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
                {cat.id === 'favorites' && favorites.length > 0 && (
                  <span className="ml-0.5 text-[9px] opacity-75">({favorites.length})</span>
                )}
              </button>
            );
          })}
        </div>

        {/* TikTok Effect Tile Grid */}
        <div
          className="flex-1 overflow-y-auto px-3.5 py-2.5"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (
              el.scrollTop + el.clientHeight >= el.scrollHeight - 140 &&
              visibleLimit < filteredEffects.length
            ) {
              setVisibleLimit((prev) => Math.min(filteredEffects.length, prev + PAGE_BATCH));
            }
          }}
        >
          <div className="grid grid-cols-5 gap-2">
            {/* Reset / Original */}
            <button
              type="button"
              onClick={() => onSelectEffect('none')}
              className="group flex flex-col items-center gap-1 text-center cursor-pointer"
            >
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-2xl border-2 transition ${
                  !selectedEffectId || selectedEffectId === 'none'
                    ? 'border-[#25F4EE] bg-white/15 text-white scale-105 shadow-lg shadow-cyan-500/25'
                    : 'border-white/15 bg-white/8 text-white/70 group-hover:border-white/35'
                }`}
              >
                <Ban className="h-5 w-5" />
              </div>
              <span className="text-[9.5px] font-semibold text-white/80 leading-tight line-clamp-1">
                Orijinal
              </span>
            </button>

            {visibleEffects.map((effect) => {
              const isSelected = effect.id === selectedEffectId;
              const isFav = favorites.includes(effect.id);

              return (
                <div
                  key={effect.id}
                  onClick={() => onSelectEffect(effect.id)}
                  className="group relative flex cursor-pointer flex-col items-center gap-1 text-center"
                >
                  <button
                    type="button"
                    onClick={(e) => toggleFavorite(e, effect.id)}
                    aria-label="Favorit"
                    className={`absolute right-0.5 -top-1 z-10 rounded-full p-0.5 bg-black/70 transition cursor-pointer ${
                      isFav
                        ? 'text-amber-400 opacity-100'
                        : 'text-white/50 opacity-0 group-hover:opacity-100 hover:text-amber-300'
                    }`}
                  >
                    <Star className={`h-2.5 w-2.5 ${isFav ? 'fill-amber-400' : ''}`} />
                  </button>

                  {effect.isHot && (
                    <span className="absolute left-0.5 -top-1 z-10 rounded bg-[#FE2C55] px-1 text-[7px] font-black uppercase text-white shadow">
                      HOT
                    </span>
                  )}

                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl text-2xl transition-all duration-150 ${
                      isSelected
                        ? 'ring-2 ring-[#25F4EE] ring-offset-2 ring-offset-zinc-950 scale-105 shadow-lg'
                        : 'border border-white/15 group-hover:scale-105 group-hover:border-white/40'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${effect.accentColor}55, ${effect.secondaryColor}44)`,
                    }}
                  >
                    {effect.icon}
                  </div>
                  <span
                    className={`line-clamp-1 text-[9.5px] leading-tight ${
                      isSelected ? 'font-bold text-[#25F4EE]' : 'font-medium text-white/80'
                    }`}
                  >
                    {effect.name}
                  </span>
                </div>
              );
            })}
          </div>

          {visibleLimit < filteredEffects.length && (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() =>
                  setVisibleLimit((prev) => Math.min(filteredEffects.length, prev + PAGE_BATCH))
                }
                className="rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                Daha çox göstər ({filteredEffects.length - visibleLimit} qalıb)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
