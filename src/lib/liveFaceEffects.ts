export type FaceEffectCategoryId =
  | 'all'
  | 'favorites'
  | 'masks'
  | 'beauty'
  | 'neon'
  | 'love'
  | 'fun'
  | 'nature'
  | 'fantasy'
  | 'cinema'
  | 'music'
  | 'vip';

export type FaceAccessoryType =
  | 'none'
  | 'neon_glasses'
  | 'cyber_visor'
  | 'heart_glasses'
  | 'star_shades'
  | 'pixel_shades'
  | 'cat_ears'
  | 'bunny_ears'
  | 'bear_ears'
  | 'devil_horns'
  | 'angel_halo'
  | 'gold_crown'
  | 'tiara'
  | 'butterfly_crown'
  | 'flower_crown'
  | 'samurai_horns'
  | 'headphones'
  | 'vr_headset'
  | 'monocle'
  | 'clown_nose'
  | 'vampire_fangs'
  | 'whiskers'
  | 'cyber_hud'
  | 'laser_eyes'
  | 'third_eye'
  | 'flame_crown'
  | 'ice_crown'
  | 'disco_visor'
  | 'anime_sparkles'
  | 'pirate_patch';

export type FaceCheekEffect =
  | 'none'
  | 'blush'
  | 'hearts'
  | 'stars'
  | 'freckles'
  | 'glitter'
  | 'lightning'
  | 'sakura'
  | 'neon_stripes'
  | 'gold_flakes'
  | 'whiskers';

export type FaceParticleType =
  | 'none'
  | 'hearts'
  | 'sparkles'
  | 'snow'
  | 'sakura'
  | 'money'
  | 'fire'
  | 'rain'
  | 'stars'
  | 'notes'
  | 'matrix'
  | 'bubbles'
  | 'gold_dust';

export type FaceFrameStyle =
  | 'none'
  | 'neon_border'
  | 'vhs_scan'
  | 'rainbow_aura'
  | 'spotlight'
  | 'cyber_corners'
  | 'holo_grid'
  | 'vip_gold';

export interface LiveFaceEffect {
  id: string;
  index: number;
  name: string;
  category: Exclude<FaceEffectCategoryId, 'all' | 'favorites'>;
  icon: string;
  accentColor: string;
  secondaryColor: string;
  videoCssFilter: string;
  beautyGlow: number;
  accessory: FaceAccessoryType;
  cheekEffect: FaceCheekEffect;
  particleType: FaceParticleType;
  frameStyle: FaceFrameStyle;
  isHot?: boolean;
}

export interface FaceEffectCategoryMeta {
  id: FaceEffectCategoryId;
  label: string;
  icon: string;
}

export const FACE_EFFECT_CATEGORIES: FaceEffectCategoryMeta[] = [
  { id: 'all', label: 'Hamısı (1 000)', icon: '✨' },
  { id: 'favorites', label: 'Favoritlər', icon: '⭐' },
  { id: 'masks', label: 'AR Maskalar', icon: '🎭' },
  { id: 'beauty', label: 'Gözəllik & Parlaqlıq', icon: '💎' },
  { id: 'neon', label: 'Neon & Kiber', icon: '⚡' },
  { id: 'love', label: 'Sevgi & Ürəklər', icon: '💖' },
  { id: 'fun', label: 'Əyləncə & Meme', icon: '😜' },
  { id: 'nature', label: 'Təbiət & Çiçək', icon: '🌸' },
  { id: 'fantasy', label: 'Fantaziya', icon: '🐉' },
  { id: 'cinema', label: 'Kino & Retro', icon: '🎬' },
  { id: 'music', label: 'Musiqi & Rəqs', icon: '🎧' },
  { id: 'vip', label: 'VIP & Qızıl', icon: '👑' },
];

type EffectCategoryKey = Exclude<FaceEffectCategoryId, 'all' | 'favorites'>;

interface CoreSpec {
  name: string;
  icon: string;
  accessory: FaceAccessoryType;
  cheek?: FaceCheekEffect;
  particle?: FaceParticleType;
}

interface CategoryBlueprint {
  category: EffectCategoryKey;
  count: number;
  prefixes: string[];
  cores: CoreSpec[];
  suffixes: string[];
  palettes: Array<[string, string]>;
  filters: string[];
  cheeks: FaceCheekEffect[];
  particles: FaceParticleType[];
  frames: FaceFrameStyle[];
  beautyRange: [number, number];
}

const BLUEPRINTS: CategoryBlueprint[] = [
  {
    category: 'masks',
    count: 125,
    prefixes: ['', 'Parlaq', '3D', 'Sehirli', 'Kristal', 'Lüks', 'Şirin', 'Gecə', 'Dinamik', 'Ultra'],
    cores: [
      { name: 'Dovşan', icon: '🐰', accessory: 'bunny_ears', cheek: 'blush', particle: 'hearts' },
      { name: 'Pişik Qulağı', icon: '🐱', accessory: 'cat_ears', cheek: 'whiskers', particle: 'sparkles' },
      { name: 'Ayı', icon: '🐻', accessory: 'bear_ears', cheek: 'blush', particle: 'stars' },
      { name: 'Şeytan Buynuzu', icon: '😈', accessory: 'devil_horns', cheek: 'neon_stripes', particle: 'fire' },
      { name: 'Mələk Haləsi', icon: '😇', accessory: 'angel_halo', cheek: 'glitter', particle: 'sparkles' },
      { name: 'Vampir', icon: '🧛', accessory: 'vampire_fangs', cheek: 'none', particle: 'stars' },
      { name: 'Korsan', icon: '🏴‍☠️', accessory: 'pirate_patch', cheek: 'none', particle: 'sparkles' },
      { name: 'Pixel Eynək', icon: '🕶️', accessory: 'pixel_shades', cheek: 'neon_stripes', particle: 'stars' },
      { name: 'Samuray', icon: '⚔️', accessory: 'samurai_horns', cheek: 'lightning', particle: 'fire' },
      { name: 'Monokl', icon: '🧐', accessory: 'monocle', cheek: 'gold_flakes', particle: 'gold_dust' },
    ],
    suffixes: ['Efekti', 'Pro', 'HD', 'Aura', 'V2', 'Maks', 'Glow', 'X', 'Lite', 'Prime'],
    palettes: [
      ['#FF4D8D', '#FFE066'],
      ['#60A5FA', '#A78BFA'],
      ['#F97316', '#FDE047'],
      ['#34D399', '#22D3EE'],
      ['#F43F5E', '#FB7185'],
    ],
    filters: [
      'contrast(1.06) saturate(1.14)',
      'brightness(1.06) contrast(1.04) saturate(1.1)',
      'brightness(1.04) saturate(1.18)',
      'contrast(1.1) saturate(1.08)',
    ],
    cheeks: ['whiskers', 'blush', 'hearts', 'stars', 'none'],
    particles: ['sparkles', 'stars', 'hearts', 'none'],
    frames: ['none', 'spotlight', 'neon_border'],
    beautyRange: [0.18, 0.36],
  },
  {
    category: 'beauty',
    count: 125,
    prefixes: ['', 'İpək', 'Məxmər', 'Porselen', 'Kristal', 'Bakı', 'Səhər', 'Qızıl', 'Büllur', 'Studio'],
    cores: [
      { name: 'Dəri Hamar', icon: '💎', accessory: 'none', cheek: 'blush', particle: 'sparkles' },
      { name: 'Parlaq Üz', icon: '✨', accessory: 'anime_sparkles', cheek: 'glitter', particle: 'sparkles' },
      { name: 'Göz İşığı', icon: '💫', accessory: 'anime_sparkles', cheek: 'glitter', particle: 'gold_dust' },
      { name: 'Zərif Tiara', icon: '👸', accessory: 'tiara', cheek: 'blush', particle: 'sparkles' },
      { name: 'Kəpənək Parıltısı', icon: '🦋', accessory: 'butterfly_crown', cheek: 'sakura', particle: 'sparkles' },
      { name: 'Təbii Ton', icon: '🤍', accessory: 'none', cheek: 'blush', particle: 'none' },
      { name: 'Şaftalı Yanaq', icon: '🍑', accessory: 'none', cheek: 'blush', particle: 'bubbles' },
      { name: 'Lüks Retuş', icon: '🪞', accessory: 'none', cheek: 'gold_flakes', particle: 'gold_dust' },
      { name: 'Çil & İşıq', icon: '🌷', accessory: 'none', cheek: 'freckles', particle: 'sparkles' },
      { name: 'Süd Dərisi', icon: '🕊️', accessory: 'angel_halo', cheek: 'blush', particle: 'sparkles' },
    ],
    suffixes: ['Efekti', 'Silk', 'HD', 'Natural', 'Bloom', 'Plus', '24K', 'Soft', 'Clean', 'Pure'],
    palettes: [
      ['#FDA4AF', '#FFF1F2'],
      ['#F9A8D4', '#FDE68A'],
      ['#FDBA74', '#FEF3C7'],
      ['#E9D5FF', '#FCE7F3'],
      ['#FECDD3', '#F5D0FE'],
    ],
    filters: [
      'brightness(1.1) contrast(0.95) saturate(1.08)',
      'brightness(1.12) contrast(0.94) saturate(1.14) sepia(0.06)',
      'brightness(1.08) contrast(0.97) saturate(1.12)',
      'brightness(1.14) contrast(0.92) saturate(1.05)',
    ],
    cheeks: ['blush', 'freckles', 'glitter', 'sakura', 'gold_flakes'],
    particles: ['sparkles', 'gold_dust', 'bubbles', 'none'],
    frames: ['spotlight', 'none'],
    beautyRange: [0.44, 0.72],
  },
  {
    category: 'neon',
    count: 125,
    prefixes: ['', 'Cyber', 'Neon', 'Laser', 'Matrix', 'Synth', 'Holo', 'Bakı Night', 'Plasma', 'Hyper'],
    cores: [
      { name: 'Vizor', icon: '🕶️', accessory: 'cyber_visor', cheek: 'neon_stripes', particle: 'matrix' },
      { name: 'Göz Şüası', icon: '⚡', accessory: 'laser_eyes', cheek: 'lightning', particle: 'sparks' as FaceParticleType },
      { name: 'HUD Skayner', icon: '💠', accessory: 'cyber_hud', cheek: 'neon_stripes', particle: 'matrix' },
      { name: 'VR Başlıq', icon: '🥽', accessory: 'vr_headset', cheek: 'neon_stripes', particle: 'sparkles' },
      { name: 'İşıq Eynək', icon: '😎', accessory: 'neon_glasses', cheek: 'glitter', particle: 'stars' },
      { name: 'Disko Vizor', icon: '🪩', accessory: 'disco_visor', cheek: 'glitter', particle: 'sparkles' },
      { name: 'Kiber Üz', icon: '👾', accessory: 'cyber_hud', cheek: 'lightning', particle: 'matrix' },
      { name: 'Alovlu Neon', icon: '🎆', accessory: 'neon_glasses', cheek: 'lightning', particle: 'stars' },
      { name: 'Kvant', icon: '🔋', accessory: 'cyber_visor', cheek: 'neon_stripes', particle: 'matrix' },
      { name: 'Krom', icon: '🛸', accessory: 'vr_headset', cheek: 'glitter', particle: 'rain' },
    ],
    suffixes: ['Efekti', '2077', '999', 'LED', 'Pulse', 'RGB', 'DX', 'Zero', 'Nova', 'Core'],
    palettes: [
      ['#22D3EE', '#EC4899'],
      ['#A855F7', '#38BDF8'],
      ['#10B981', '#06B6D4'],
      ['#F43F5E', '#6366F1'],
      ['#FACC15', '#22D3EE'],
    ],
    filters: [
      'contrast(1.18) saturate(1.45) brightness(1.04)',
      'contrast(1.22) saturate(1.35) hue-rotate(-10deg)',
      'contrast(1.15) saturate(1.5) hue-rotate(12deg)',
      'contrast(1.2) saturate(1.3)',
    ],
    cheeks: ['neon_stripes', 'lightning', 'glitter'],
    particles: ['matrix', 'sparkles', 'stars', 'rain'],
    frames: ['neon_border', 'cyber_corners', 'holo_grid', 'rainbow_aura'],
    beautyRange: [0.14, 0.3],
  },
  {
    category: 'love',
    count: 100,
    prefixes: ['', 'Sevgi', 'Ürək', 'Romantik', 'Qızılgül', 'Öpüş', 'Aşk', 'Şirin', 'Gül', 'Mələk'],
    cores: [
      { name: 'Ürək Eynək', icon: '😍', accessory: 'heart_glasses', cheek: 'hearts', particle: 'hearts' },
      { name: 'Sevgi Yağışı', icon: '💖', accessory: 'none', cheek: 'hearts', particle: 'hearts' },
      { name: 'Ürək Yanaqlar', icon: '💕', accessory: 'anime_sparkles', cheek: 'hearts', particle: 'hearts' },
      { name: 'Mələk Aurası', icon: '😇', accessory: 'angel_halo', cheek: 'blush', particle: 'hearts' },
      { name: 'Kəpənək Tacı', icon: '🦋', accessory: 'butterfly_crown', cheek: 'hearts', particle: 'sakura' },
      { name: 'Pırıltılı Sevgi', icon: '💘', accessory: 'heart_glasses', cheek: 'glitter', particle: 'sparkles' },
      { name: 'Qızılgül', icon: '🌹', accessory: 'flower_crown', cheek: 'blush', particle: 'sakura' },
      { name: 'Şirin Baxış', icon: '🫶', accessory: 'anime_sparkles', cheek: 'blush', particle: 'hearts' },
      { name: 'Atəşli Ürək', icon: '❤️‍🔥', accessory: 'heart_glasses', cheek: 'hearts', particle: 'hearts' },
      { name: 'Zərif Tac', icon: '🎀', accessory: 'tiara', cheek: 'hearts', particle: 'sparkles' },
    ],
    suffixes: ['Efekti', 'Sevgi', 'Ürək', 'Şirin', '100%', 'Sonsuz', 'Gül', 'Pink', 'Xəyal', 'Mələk'],
    palettes: [
      ['#FB7185', '#F43F5E'],
      ['#EC4899', '#FDE047'],
      ['#F472B6', '#FDA4AF'],
      ['#E11D48', '#FB923C'],
    ],
    filters: [
      'brightness(1.08) saturate(1.25) sepia(0.08)',
      'brightness(1.1) contrast(0.96) saturate(1.3)',
      'brightness(1.06) saturate(1.2)',
    ],
    cheeks: ['hearts', 'blush', 'glitter'],
    particles: ['hearts', 'sakura', 'sparkles'],
    frames: ['spotlight', 'rainbow_aura', 'none'],
    beautyRange: [0.35, 0.62],
  },
  {
    category: 'fun',
    count: 100,
    prefixes: ['', 'Şən', 'Komik', 'Mega', 'Əyləncəli', 'Parti', 'Dəli', 'Məzəli', 'Pop', 'Super'],
    cores: [
      { name: 'Kloun Burun', icon: '🤡', accessory: 'clown_nose', cheek: 'freckles', particle: 'bubbles' },
      { name: 'Ulduz Eynək', icon: '🤩', accessory: 'star_shades', cheek: 'stars', particle: 'stars' },
      { name: 'Pul Yağışı', icon: '🤑', accessory: 'pixel_shades', cheek: 'gold_flakes', particle: 'money' },
      { name: 'Pixel Eynək', icon: '😎', accessory: 'pixel_shades', cheek: 'lightning', particle: 'stars' },
      { name: 'Şimşək', icon: '⚡', accessory: 'neon_glasses', cheek: 'lightning', particle: 'stars' },
      { name: 'Bığlı Pişik', icon: '😜', accessory: 'whiskers', cheek: 'whiskers', particle: 'bubbles' },
      { name: 'Şən Pişik', icon: '😸', accessory: 'cat_ears', cheek: 'whiskers', particle: 'sparkles' },
      { name: 'Şən Dovşan', icon: '🐰', accessory: 'bunny_ears', cheek: 'blush', particle: 'stars' },
      { name: 'Parti Şeytan', icon: '😈', accessory: 'devil_horns', cheek: 'lightning', particle: 'sparkles' },
      { name: 'Sürpriz', icon: '🥳', accessory: 'star_shades', cheek: 'stars', particle: 'bubbles' },
    ],
    suffixes: ['Efekti', 'Şən', 'Boom', '2.0', 'Parti', 'Vay', 'Pop', 'Plus', 'Turbo', 'Max'],
    palettes: [
      ['#FACC15', '#EF4444'],
      ['#4ADE80', '#3B82F6'],
      ['#FB923C', '#EC4899'],
      ['#22D3EE', '#FACC15'],
    ],
    filters: [
      'contrast(1.12) saturate(1.4)',
      'brightness(1.06) saturate(1.5)',
      'contrast(1.15) saturate(1.25) hue-rotate(8deg)',
    ],
    cheeks: ['freckles', 'lightning', 'stars', 'blush'],
    particles: ['money', 'stars', 'bubbles', 'sparkles'],
    frames: ['rainbow_aura', 'neon_border', 'none'],
    beautyRange: [0.08, 0.25],
  },
  {
    category: 'nature',
    count: 100,
    prefixes: ['', 'Bahar', 'Sakura', 'Kəpənək', 'Qar', 'Günəş', 'Okean', 'Meşə', 'Payız', 'Göyqurşağı'],
    cores: [
      { name: 'Çiçək Tacı', icon: '🌸', accessory: 'flower_crown', cheek: 'sakura', particle: 'sakura' },
      { name: 'Kəpənək Tacı', icon: '🦋', accessory: 'butterfly_crown', cheek: 'blush', particle: 'sakura' },
      { name: 'Qar Dənəsi', icon: '❄️', accessory: 'ice_crown', cheek: 'glitter', particle: 'snow' },
      { name: 'Yağış Damlası', icon: '🌧️', accessory: 'none', cheek: 'freckles', particle: 'rain' },
      { name: 'Dəniz Köpüyü', icon: '🌊', accessory: 'none', cheek: 'glitter', particle: 'bubbles' },
      { name: 'Günəş Şüası', icon: '☀️', accessory: 'anime_sparkles', cheek: 'freckles', particle: 'gold_dust' },
      { name: 'Sakura Ləçəyi', icon: '🌺', accessory: 'flower_crown', cheek: 'sakura', particle: 'sakura' },
      { name: 'Təbiət', icon: '🌿', accessory: 'flower_crown', cheek: 'freckles', particle: 'sparkles' },
      { name: 'Payız Yarpağı', icon: '🍂', accessory: 'none', cheek: 'freckles', particle: 'gold_dust' },
      { name: 'Göyqurşağı', icon: '🌈', accessory: 'butterfly_crown', cheek: 'blush', particle: 'sparkles' },
    ],
    suffixes: ['Efekti', 'Bahar', 'Təravət', 'Saf', 'Flora', 'Səma', 'Şeh', 'Yarpaq', 'Zərif', 'Təbii'],
    palettes: [
      ['#F472B6', '#FBCFE8'],
      ['#34D399', '#A7F3D0'],
      ['#38BDF8', '#E0F2FE'],
      ['#FBBF24', '#FDE68A'],
    ],
    filters: [
      'brightness(1.07) saturate(1.18)',
      'brightness(1.05) contrast(1.04) saturate(1.22)',
      'brightness(1.08) contrast(0.96) saturate(1.15)',
    ],
    cheeks: ['sakura', 'freckles', 'blush'],
    particles: ['sakura', 'snow', 'rain', 'bubbles', 'sparkles'],
    frames: ['none', 'spotlight'],
    beautyRange: [0.25, 0.5],
  },
  {
    category: 'fantasy',
    count: 100,
    prefixes: ['', 'Əjdaha', 'Alov', 'Buz', 'Mistik', 'Qalaktika', 'Sehrli', 'Ay', 'Kraliça', 'Titan'],
    cores: [
      { name: 'Alov Tacı', icon: '🔥', accessory: 'flame_crown', cheek: 'lightning', particle: 'fire' },
      { name: 'Buz Tacı', icon: '❄️', accessory: 'ice_crown', cheek: 'glitter', particle: 'snow' },
      { name: 'Üçüncü Göz', icon: '👁️', accessory: 'third_eye', cheek: 'stars', particle: 'sparkles' },
      { name: 'Qaranlıq Buynuz', icon: '🐉', accessory: 'devil_horns', cheek: 'lightning', particle: 'fire' },
      { name: 'Samuray Ruhu', icon: '⚔️', accessory: 'samurai_horns', cheek: 'neon_stripes', particle: 'fire' },
      { name: 'Mələk Qanadı', icon: '🦄', accessory: 'angel_halo', cheek: 'glitter', particle: 'stars' },
      { name: 'Kainat Ulduzu', icon: '🔮', accessory: 'third_eye', cheek: 'stars', particle: 'sparkles' },
      { name: 'Ay İşığı', icon: '🌙', accessory: 'tiara', cheek: 'glitter', particle: 'stars' },
      { name: 'Fırtına', icon: '☄️', accessory: 'flame_crown', cheek: 'lightning', particle: 'fire' },
      { name: 'Sehrli Tac', icon: '🧙', accessory: 'ice_crown', cheek: 'stars', particle: 'sparkles' },
    ],
    suffixes: ['Efekti', 'Əfsanə', 'Alov', 'Buz', 'Omeqa', 'Astral', 'Sehr', 'Mistik', 'Qüvvə', 'Nur'],
    palettes: [
      ['#F97316', '#EF4444'],
      ['#38BDF8', '#818CF8'],
      ['#C084FC', '#F472B6'],
      ['#14B8A6', '#FDE047'],
    ],
    filters: [
      'contrast(1.18) saturate(1.32)',
      'contrast(1.2) saturate(1.2) hue-rotate(-14deg)',
      'contrast(1.14) saturate(1.35) brightness(0.98)',
    ],
    cheeks: ['lightning', 'stars', 'glitter', 'neon_stripes'],
    particles: ['fire', 'snow', 'stars', 'sparkles'],
    frames: ['holo_grid', 'neon_border', 'spotlight'],
    beautyRange: [0.15, 0.38],
  },
  {
    category: 'cinema',
    count: 100,
    prefixes: ['', 'VHS', 'Retro', 'Kino', 'Noir', '90s', 'Kodak', 'Bakı 1995', 'Dram', 'Analog'],
    cores: [
      { name: 'Kamera Kadrı', icon: '🎬', accessory: 'none', cheek: 'none', particle: 'gold_dust' },
      { name: 'Retro Lent', icon: '🎞️', accessory: 'none', cheek: 'freckles', particle: 'gold_dust' },
      { name: 'Monokl Klassik', icon: '🧐', accessory: 'monocle', cheek: 'none', particle: 'gold_dust' },
      { name: 'Ulduz Portreti', icon: '📷', accessory: 'star_shades', cheek: 'gold_flakes', particle: 'sparkles' },
      { name: 'Qara-Ağ Film', icon: '🖤', accessory: 'none', cheek: 'none', particle: 'rain' },
      { name: 'VHS Xatirəsi', icon: '📼', accessory: 'none', cheek: 'none', particle: 'none' },
      { name: 'Qürub İşığı', icon: '🌆', accessory: 'none', cheek: 'freckles', particle: 'gold_dust' },
      { name: 'Gecə Səhnəsi', icon: '🌃', accessory: 'star_shades', cheek: 'none', particle: 'rain' },
      { name: 'Proyektor', icon: '📽️', accessory: 'monocle', cheek: 'gold_flakes', particle: 'gold_dust' },
      { name: 'Şam İşığı', icon: '🕯️', accessory: 'none', cheek: 'gold_flakes', particle: 'gold_dust' },
    ],
    suffixes: ['Efekti', '35mm', 'VHS', 'REC', 'B&W', 'Film', 'Klassik', 'Lent', 'Kadr', 'Retro'],
    palettes: [
      ['#F59E0B', '#0EA5E9'],
      ['#E5E7EB', '#9CA3AF'],
      ['#FB923C', '#78350F'],
      ['#A855F7', '#F43F5E'],
    ],
    filters: [
      'contrast(1.18) saturate(0.85) sepia(0.22)',
      'grayscale(1) contrast(1.28) brightness(1.04)',
      'contrast(1.14) saturate(1.15) sepia(0.18)',
      'contrast(1.22) brightness(0.94) saturate(1.2)',
    ],
    cheeks: ['none', 'freckles', 'gold_flakes'],
    particles: ['gold_dust', 'rain', 'none'],
    frames: ['vhs_scan', 'spotlight', 'none'],
    beautyRange: [0.12, 0.32],
  },
  {
    category: 'music',
    count: 75,
    prefixes: ['', 'DJ', 'Bass', 'Disko', 'Klub', 'Ritim', 'Bakı Beat', 'Remiks', 'Festival', 'Səs'],
    cores: [
      { name: 'Qulaqlıq', icon: '🎧', accessory: 'headphones', cheek: 'neon_stripes', particle: 'notes' },
      { name: 'Disko Vizor', icon: '🪩', accessory: 'disco_visor', cheek: 'glitter', particle: 'notes' },
      { name: 'Neon Eynək', icon: '🎵', accessory: 'neon_glasses', cheek: 'stars', particle: 'notes' },
      { name: 'Konsert Ulduzu', icon: '🎤', accessory: 'star_shades', cheek: 'glitter', particle: 'notes' },
      { name: 'Ritim Dalğası', icon: '🔊', accessory: 'headphones', cheek: 'lightning', particle: 'notes' },
      { name: 'Səhnə İşığı', icon: '🎹', accessory: 'disco_visor', cheek: 'stars', particle: 'sparkles' },
      { name: 'Rok Səhnəsi', icon: '🎸', accessory: 'star_shades', cheek: 'lightning', particle: 'notes' },
      { name: 'Rəqs Ritmi', icon: '💃', accessory: 'neon_glasses', cheek: 'glitter', particle: 'notes' },
    ],
    suffixes: ['Efekti', 'BPM', 'Klub', 'Bass', 'Canlı', 'DJ', 'Mikser', '808', 'Səs', 'Səhnə'],
    palettes: [
      ['#EC4899', '#8B5CF6'],
      ['#22D3EE', '#FACC15'],
      ['#EF4444', '#F97316'],
      ['#10B981', '#6366F1'],
    ],
    filters: [
      'contrast(1.15) saturate(1.38)',
      'contrast(1.2) saturate(1.42) brightness(1.03)',
      'contrast(1.12) saturate(1.28)',
    ],
    cheeks: ['neon_stripes', 'stars', 'glitter'],
    particles: ['notes', 'sparkles', 'stars'],
    frames: ['rainbow_aura', 'neon_border', 'cyber_corners'],
    beautyRange: [0.15, 0.35],
  },
  {
    category: 'vip',
    count: 50,
    prefixes: ['', '24K Qızıl', 'VIP', 'Sultan', 'Şah', 'Almaz', 'Platin', 'Elit', 'Lüks', 'Zirvə'],
    cores: [
      { name: 'Qızıl Tac', icon: '👑', accessory: 'gold_crown', cheek: 'gold_flakes', particle: 'gold_dust' },
      { name: 'Almaz Tiara', icon: '💎', accessory: 'tiara', cheek: 'glitter', particle: 'sparkles' },
      { name: 'Ulduz Parıltısı', icon: '🌟', accessory: 'star_shades', cheek: 'stars', particle: 'gold_dust' },
      { name: 'Aristokrat Monokl', icon: '⚜️', accessory: 'monocle', cheek: 'gold_flakes', particle: 'gold_dust' },
      { name: 'Sərvət Yağışı', icon: '💰', accessory: 'gold_crown', cheek: 'gold_flakes', particle: 'money' },
    ],
    suffixes: ['Efekti', 'VIP', '24K', 'Qızıl', 'Elit', 'Lüks', 'Kral', 'Şah', 'Zirvə', 'Maks'],
    palettes: [
      ['#FACC15', '#F59E0B'],
      ['#FDE047', '#FEF08A'],
      ['#F59E0B', '#EC4899'],
    ],
    filters: [
      'brightness(1.08) contrast(1.08) saturate(1.2) sepia(0.1)',
      'brightness(1.1) contrast(1.06) saturate(1.24)',
    ],
    cheeks: ['gold_flakes', 'glitter', 'stars'],
    particles: ['gold_dust', 'money', 'sparkles'],
    frames: ['vip_gold', 'spotlight'],
    beautyRange: [0.35, 0.6],
  },
];

function buildAll1000Effects(): LiveFaceEffect[] {
  const result: LiveFaceEffect[] = [];
  let globalIdx = 1;

  for (const bp of BLUEPRINTS) {
    for (let i = 0; i < bp.count; i++) {
      const pIdx = i % bp.prefixes.length;
      const cIdx = Math.floor(i / bp.prefixes.length) % bp.cores.length;
      const sIdx = (i * 3 + Math.floor(i / 10)) % bp.suffixes.length;
      const core = bp.cores[cIdx];
      const pal = bp.palettes[i % bp.palettes.length];
      const filter = bp.filters[i % bp.filters.length];
      const cheekEffect = core.cheek || bp.cheeks[(i * 2) % bp.cheeks.length];
      const rawParticle = core.particle || bp.particles[(i * 3) % bp.particles.length];
      const particleType: FaceParticleType =
        (rawParticle as string) === 'sparks' ? 'stars' : rawParticle;
      const frameStyle = bp.frames[(i * 5) % bp.frames.length];
      const beautyT = (i % 10) / 9;
      const beautyGlow = Number(
        (bp.beautyRange[0] + beautyT * (bp.beautyRange[1] - bp.beautyRange[0])).toFixed(2)
      );

      const padded = String(globalIdx).padStart(4, '0');
      const variantNum = Math.floor(i / (bp.prefixes.length * bp.cores.length));
      const prefix = bp.prefixes[pIdx];
      const suffix = bp.suffixes[sIdx];
      const parts = [prefix, core.name, suffix].filter(Boolean);
      const baseName = parts.join(' ');
      const name = variantNum > 0 ? `${baseName} #${variantNum + 1}` : baseName;

      result.push({
        id: `fx_${padded}`,
        index: globalIdx,
        name,
        category: bp.category,
        icon: core.icon,
        accentColor: pal[0],
        secondaryColor: pal[1],
        videoCssFilter: filter,
        beautyGlow,
        accessory: core.accessory,
        cheekEffect,
        particleType,
        frameStyle,
        isHot: i < 4 || (bp.category === 'masks' && pIdx === 0 && cIdx < 4),
      });

      globalIdx += 1;
    }
  }

  return result;
}

export const LIVE_FACE_EFFECTS: LiveFaceEffect[] = buildAll1000Effects();

const EFFECT_MAP = new Map<string, LiveFaceEffect>(
  LIVE_FACE_EFFECTS.map((effect) => [effect.id, effect])
);

export function getLiveFaceEffectById(id?: string | null): LiveFaceEffect | null {
  if (!id || id === 'none') return null;
  return EFFECT_MAP.get(id) || null;
}

export function buildEffectiveVideoFilter(
  baseCssFilter: string | undefined,
  retouch: number,
  effect: LiveFaceEffect | null,
  intensity = 85
): string {
  const parts: string[] = [];
  if (baseCssFilter && baseCssFilter !== 'none') {
    parts.push(baseCssFilter);
  }
  if (retouch > 0) {
    parts.push(
      `brightness(${(1 + retouch * 0.002).toFixed(2)}) saturate(${(1 + retouch * 0.0025).toFixed(2)})`
    );
  }
  if (effect && effect.videoCssFilter) {
    const scale = Math.max(0.2, Math.min(1, intensity / 100));
    if (scale >= 0.45) {
      parts.push(effect.videoCssFilter);
    } else {
      parts.push(`brightness(${(1 + 0.06 * scale).toFixed(2)}) saturate(${(1 + 0.14 * scale).toFixed(2)})`);
    }
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}
