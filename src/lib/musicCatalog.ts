export type MusicCategoryId =
  | 'all'
  | 'az'
  | 'tr'
  | 'global'
  | 'phonk'
  | 'hiphop'
  | 'club'
  | 'chill';

export interface RealMusicTrack {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string;
  previewUrl: string;
  genre: string;
  durationMs: number;
  category: string;
  playsLabel: string;
}

export const MUSIC_CATEGORIES: { id: MusicCategoryId; label: string }[] = [
  { id: 'all', label: '50K+ Trend' },
  { id: 'az', label: 'Azərbaycan' },
  { id: 'tr', label: 'Türk' },
  { id: 'global', label: 'Qlobal Hit' },
  { id: 'phonk', label: 'Phonk & Drift' },
  { id: 'hiphop', label: 'Hip-Hop & Rap' },
  { id: 'club', label: 'Club & Remix' },
  { id: 'chill', label: 'Chill & R&B' },
];

export const FALLBACK_REAL_TRACKS: RealMusicTrack[] = [
  {
    id: 'seed_az_1',
    title: 'Medina',
    artist: 'Jah Khalib',
    artworkUrl: '',
    previewUrl: '',
    genre: 'Hip-Hop / Pop',
    durationMs: 30000,
    category: 'az',
    playsLabel: '4.8M',
  },
  {
    id: 'seed_az_2',
    title: 'Kometa',
    artist: 'JONY',
    artworkUrl: '',
    previewUrl: '',
    genre: 'Pop',
    durationMs: 30000,
    category: 'az',
    playsLabel: '6.2M',
  },
  {
    id: 'seed_tr_1',
    title: 'Ateşe Düştüm',
    artist: 'Mert Demir',
    artworkUrl: '',
    previewUrl: '',
    genre: 'Turkish Pop',
    durationMs: 30000,
    category: 'tr',
    playsLabel: '5.1M',
  },
  {
    id: 'seed_tr_2',
    title: 'Pişman Değilim',
    artist: 'Semicenk',
    artworkUrl: '',
    previewUrl: '',
    genre: 'Turkish Pop',
    durationMs: 30000,
    category: 'tr',
    playsLabel: '3.9M',
  },
  {
    id: 'seed_az_3',
    title: 'Baku',
    artist: 'Hiss',
    artworkUrl: '',
    previewUrl: '',
    genre: 'Azərbaycan Pop',
    durationMs: 30000,
    category: 'az',
    playsLabel: '1.8M',
  },
  {
    id: 'seed_gl_1',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    artworkUrl: '',
    previewUrl: '',
    genre: 'Synth-Pop',
    durationMs: 30000,
    category: 'global',
    playsLabel: '8.7M',
  },
  {
    id: 'seed_ph_1',
    title: 'Murder In My Mind',
    artist: 'Kordhell',
    artworkUrl: '',
    previewUrl: '',
    genre: 'Phonk',
    durationMs: 30000,
    category: 'phonk',
    playsLabel: '7.3M',
  },
  {
    id: 'seed_tr_3',
    title: 'Aklına Ben Geleceğim',
    artist: 'BLOK3',
    artworkUrl: '',
    previewUrl: '',
    genre: 'Turkish Rap',
    durationMs: 30000,
    category: 'tr',
    playsLabel: '4.2M',
  },
];

export function formatMusicLabel(track: Pick<RealMusicTrack, 'artist' | 'title'>): string {
  return `${track.artist} — ${track.title}`;
}

export function formatTrackDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:30';
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const trendingMemoryCache = new Map<string, RealMusicTrack[]>();

export async function fetchTrendingMusic(
  category: MusicCategoryId = 'all',
  page = 0,
  limit = 40
): Promise<{
  tracks: RealMusicTrack[];
  totalCatalogCount: number;
  hasMore: boolean;
}> {
  const key = `${category}:${page}:${limit}`;
  const mem = trendingMemoryCache.get(key);
  if (mem) {
    return { tracks: mem, totalCatalogCount: 50000, hasMore: page < 20 };
  }

  try {
    const res = await fetch(
      `/api/music/trending?category=${encodeURIComponent(category)}&page=${page}&limit=${limit}`
    );
    if (!res.ok) throw new Error('Music API error');
    const data = (await res.json()) as {
      tracks?: RealMusicTrack[];
      totalCatalogCount?: number;
      hasMore?: boolean;
    };
    const tracks = Array.isArray(data.tracks) ? data.tracks : [];
    if (tracks.length > 0) {
      trendingMemoryCache.set(key, tracks);
      return {
        tracks,
        totalCatalogCount: Number(data.totalCatalogCount || 50000),
        hasMore: Boolean(data.hasMore),
      };
    }
  } catch {
    // Fallback below
  }

  const fallback =
    category === 'all'
      ? FALLBACK_REAL_TRACKS
      : FALLBACK_REAL_TRACKS.filter((t) => t.category === category);
  return {
    tracks: fallback.length > 0 ? fallback : FALLBACK_REAL_TRACKS,
    totalCatalogCount: 50000,
    hasMore: false,
  };
}

export async function searchRealMusic(
  query: string,
  limit = 40
): Promise<{
  tracks: RealMusicTrack[];
  totalCatalogCount: number;
}> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { tracks: [], totalCatalogCount: 50000 };
  }
  try {
    const res = await fetch(
      `/api/music/search?q=${encodeURIComponent(trimmed)}&limit=${limit}`
    );
    if (!res.ok) throw new Error('Search API error');
    const data = (await res.json()) as {
      tracks?: RealMusicTrack[];
      totalCatalogCount?: number;
    };
    return {
      tracks: Array.isArray(data.tracks) ? data.tracks : [],
      totalCatalogCount: Number(data.totalCatalogCount || 50000),
    };
  } catch {
    const lower = trimmed.toLowerCase();
    return {
      tracks: FALLBACK_REAL_TRACKS.filter(
        (t) =>
          t.title.toLowerCase().includes(lower) ||
          t.artist.toLowerCase().includes(lower)
      ),
      totalCatalogCount: 50000,
    };
  }
}
