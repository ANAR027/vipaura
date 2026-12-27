import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Clock,
  Coffee,
  Flame,
  Heart,
  Loader2,
  Pause,
  Play,
  Search,
  Smile,
  Sparkles,
  ThumbsUp,
  Trash2,
  Trees,
  Trophy,
  X,
  Zap,
} from 'lucide-react';

export interface EmojiItem {
  char: string;
  keywords: string;
}

export interface RichStickerItem {
  id: string;
  emoji: string;
  label: string;
  badgeText?: string;
  gradientClass: string;
  animated?: boolean;
}

const EMOJI_CATEGORIES: {
  id:
    | 'recent'
    | 'faces'
    | 'hearts'
    | 'hands'
    | 'nature'
    | 'food'
    | 'activity'
    | 'symbols';
  label: string;
  icon: React.ReactNode;
  items: EmojiItem[];
}[] = [
  {
    id: 'recent',
    label: 'Son',
    icon: <Clock className="w-4 h-4" />,
    items: [],
  },
  {
    id: 'faces',
    label: 'Üzlər',
    icon: <Smile className="w-4 h-4" />,
    items: [
      { char: '😀', keywords: 'gülüş sevincli xoşbəxt smile' },
      { char: '😃', keywords: 'xoşbəxt sevincli happy' },
      { char: '😄', keywords: 'gülən şən smile' },
      { char: '😁', keywords: 'diş gülüş grin' },
      { char: '😆', keywords: 'qəhqəhə gülmək' },
      { char: '😅', keywords: 'tər gülmək rahat' },
      { char: '🤣', keywords: 'yerə yıxılmaq gülmək lol' },
      { char: '😂', keywords: 'gülmək qəhqəhə lol haha' },
      { char: '🙂', keywords: 'yüngül təbəssüm' },
      { char: '🙃', keywords: 'tərs üz zarafat' },
      { char: '😉', keywords: 'göz vurmaq wink' },
      { char: '😊', keywords: 'utancaq xoşbəxt' },
      { char: '😇', keywords: 'mələk yaxşı angel' },
      { char: '🥰', keywords: 'sevgi ürək aşiq' },
      { char: '😍', keywords: 'aşiq sevgi göz ürək love' },
      { char: '🤩', keywords: 'ulduz heyran əla star' },
      { char: '😘', keywords: 'öpüş öpücük kiss' },
      { char: '😗', keywords: 'öpüş' },
      { char: '😚', keywords: 'öpüş xoş' },
      { char: '😋', keywords: 'dadlı ləzzət' },
      { char: '😛', keywords: 'dil zarafat' },
      { char: '😜', keywords: 'zarafat göz vurmaq' },
      { char: '🤪', keywords: 'dəli zarafat crazy' },
      { char: '😝', keywords: 'zarafat' },
      { char: '🤑', keywords: 'pul varlı money' },
      { char: '🤗', keywords: 'qucaq isti hug' },
      { char: '🤭', keywords: 'utancaq gülüş' },
      { char: '🤫', keywords: 'sakit sirr shh' },
      { char: '🤔', keywords: 'düşüncə sual think' },
      { char: '🫡', keywords: 'salam hörmət' },
      { char: '🤐', keywords: 'susmaq sirr' },
      { char: '🤨', keywords: 'şübhə təəccüb' },
      { char: '😐', keywords: 'neytral səssiz' },
      { char: '😑', keywords: 'ifadəsız' },
      { char: '😶', keywords: 'səssiz' },
      { char: '😏', keywords: 'hiyləgər gülümsəmə' },
      { char: '😒', keywords: 'narazı' },
      { char: '🙄', keywords: 'göz çevirmək' },
      { char: '😬', keywords: 'narahat' },
      { char: '😌', keywords: 'rahat dinc' },
      { char: '😔', keywords: 'qəmgin kədər' },
      { char: '😪', keywords: 'yuxulu' },
      { char: '🤤', keywords: 'dadlı ləzzət' },
      { char: '😴', keywords: 'yuxu yatmaq sleep' },
      { char: '😷', keywords: 'maska xəstə' },
      { char: '🤒', keywords: 'hərarət xəstə' },
      { char: '🤕', keywords: 'yaralı' },
      { char: '🤢', keywords: 'pis' },
      { char: '🤧', keywords: 'asqırmaq' },
      { char: '🥵', keywords: 'isti alov' },
      { char: '🥶', keywords: 'soyuq buz' },
      { char: '🥴', keywords: 'başgicəllənmə' },
      { char: '😵‍💫', keywords: 'şok başgicəllənmə' },
      { char: '🤯', keywords: 'beyin partlama şok' },
      { char: '🤠', keywords: 'kovboy şlyapa' },
      { char: '🥳', keywords: 'bayram təbrik parti' },
      { char: '😎', keywords: 'eynək əla cool' },
      { char: '🤓', keywords: 'eynək ağıllı' },
      { char: '🧐', keywords: 'maraq araşdırma' },
      { char: '😕', keywords: 'çaşqın' },
      { char: '😟', keywords: 'narahat' },
      { char: '🙁', keywords: 'kədərli' },
      { char: '😮', keywords: 'təəccüb vah wow' },
      { char: '😯', keywords: 'səssiz təəccüb' },
      { char: '😲', keywords: 'şok heyrət' },
      { char: '😳', keywords: 'utanmaq qızarmaq' },
      { char: '🥺', keywords: 'xahiş yazıq please' },
      { char: '🥹', keywords: 'kövrək sevincli göz yaşı' },
      { char: '😦', keywords: 'təəccüb' },
      { char: '😨', keywords: 'qorxu' },
      { char: '😰', keywords: 'gərgin təlaş' },
      { char: '😥', keywords: 'kədərli rahat' },
      { char: '😢', keywords: 'kədər ağlamaq cry' },
      { char: '😭', keywords: 'hönkürtü ağlamaq' },
      { char: '😱', keywords: 'qışqırıq şok' },
      { char: '😖', keywords: 'sıxıntı' },
      { char: '😣', keywords: 'dözüm' },
      { char: '😞', keywords: 'məyus' },
      { char: '😓', keywords: 'yorğun' },
      { char: '😩', keywords: 'yorğun bezgin' },
      { char: '🥱', keywords: 'əsnəmək yuxu' },
      { char: '😤', keywords: 'əsəb qəzəb' },
      { char: '😡', keywords: 'hirslənmək əsəb angry' },
      { char: '😠', keywords: 'qəzəbli' },
      { char: '🤬', keywords: 'əsəbi' },
      { char: '😈', keywords: 'şeytan zarafat' },
      { char: '💀', keywords: 'kəllə gülüş dead' },
      { char: '🤡', keywords: 'kloun' },
      { char: '👻', keywords: 'kabus' },
      { char: '👽', keywords: 'yadplanetli' },
      { char: '🤖', keywords: 'robot' },
    ],
  },
  {
    id: 'hearts',
    label: 'Ürəklər',
    icon: <Heart className="w-4 h-4" />,
    items: [
      { char: '❤️', keywords: 'qırmızı ürək sevgi heart love' },
      { char: '🩷', keywords: 'çəhrayı ürək' },
      { char: '🧡', keywords: 'narıncı ürək' },
      { char: '💛', keywords: 'sarı ürək' },
      { char: '💚', keywords: 'yaşıl ürək' },
      { char: '🩵', keywords: 'açıq mavi ürək' },
      { char: '💙', keywords: 'mavi ürək' },
      { char: '💜', keywords: 'bənövşəyi ürək' },
      { char: '🖤', keywords: 'qara ürək' },
      { char: '🩶', keywords: 'boz ürək' },
      { char: '🤍', keywords: 'ağ ürək' },
      { char: '🤎', keywords: 'qəhvəyi ürək' },
      { char: '❤️‍🔥', keywords: 'alovlu ürək ehtiras' },
      { char: '❤️‍🩹', keywords: 'sağalan ürək' },
      { char: '💔', keywords: 'qırıq ürək' },
      { char: '❣️', keywords: 'nida ürək' },
      { char: '💕', keywords: 'iki ürək' },
      { char: '💞', keywords: 'fırlanan ürəklər' },
      { char: '💓', keywords: 'döyünən ürək' },
      { char: '💗', keywords: 'böyüyən ürək' },
      { char: '💖', keywords: 'parıltılı ürək' },
      { char: '💘', keywords: 'oxlu ürək' },
      { char: '💝', keywords: 'hədiyyə ürək' },
      { char: '💋', keywords: 'dodaq öpüş' },
      { char: '💌', keywords: 'sevgi məktubu' },
      { char: '🫶', keywords: 'əl ürək sevgi' },
      { char: '💐', keywords: 'buket gül' },
      { char: '🌹', keywords: 'qızılgül çiçək' },
      { char: '🥀', keywords: 'solmuş gül' },
      { char: '🌺', keywords: 'çiçək' },
      { char: '🌸', keywords: 'yaz çiçək' },
      { char: '🌷', keywords: 'lalə' },
    ],
  },
  {
    id: 'hands',
    label: 'Jestlər',
    icon: <ThumbsUp className="w-4 h-4" />,
    items: [
      { char: '👍', keywords: 'bəyən əla super like' },
      { char: '👎', keywords: 'pis bəyənmədim' },
      { char: '👏', keywords: 'alqış afərin clap' },
      { char: '🙌', keywords: 'əllər yuxarı ura' },
      { char: '🫶', keywords: 'əl ürək sevgi' },
      { char: '👐', keywords: 'açıq əllər' },
      { char: '🤝', keywords: 'əl sıxmaq razı' },
      { char: '🙏', keywords: 'xahiş dua təşəkkür' },
      { char: '👌', keywords: 'tamam ok' },
      { char: '🤌', keywords: 'əla şef' },
      { char: '🤏', keywords: 'azca' },
      { char: '✌️', keywords: 'sülh qələbə peace' },
      { char: '🤞', keywords: 'uğur şans' },
      { char: '🫰', keywords: 'sevgi barmaq' },
      { char: '🤟', keywords: 'sevgi işarəsi' },
      { char: '🤘', keywords: 'rok əl' },
      { char: '🤙', keywords: 'zəng et əla' },
      { char: '👈', keywords: 'sola işarə' },
      { char: '👉', keywords: 'sağa işarə' },
      { char: '👆', keywords: 'yuxarı işarə' },
      { char: '👇', keywords: 'aşağı işarə' },
      { char: '☝️', keywords: 'birinci diqqət' },
      { char: '👋', keywords: 'salam sağ ol əl wave' },
      { char: '🤚', keywords: 'dayan əl' },
      { char: '✋', keywords: 'beşlik əl' },
      { char: '🖖', keywords: 'salam' },
      { char: '💪', keywords: 'güc əzələ' },
      { char: '🫂', keywords: 'qucaqlaşmaq' },
      { char: '👀', keywords: 'göz baxmaq' },
      { char: '👁️', keywords: 'göz' },
    ],
  },
  {
    id: 'nature',
    label: 'Təbiət',
    icon: <Trees className="w-4 h-4" />,
    items: [
      { char: '🐶', keywords: 'it bala' },
      { char: '🐱', keywords: 'pişik' },
      { char: '🦁', keywords: 'şir aslan' },
      { char: '🐯', keywords: 'pələng' },
      { char: '🐻', keywords: 'ayı' },
      { char: '🐼', keywords: 'panda' },
      { char: '🦊', keywords: 'tülkü' },
      { char: '🦋', keywords: 'kəpənək' },
      { char: '🐝', keywords: 'arı' },
      { char: '🦅', keywords: 'qartal' },
      { char: '🕊️', keywords: 'göyərçin sülh' },
      { char: '🐺', keywords: 'canavar bozqurd' },
      { char: '☀️', keywords: 'günəş səhər' },
      { char: '🌤️', keywords: 'günəş bulud' },
      { char: '🌈', keywords: 'göy qurşağı' },
      { char: '⭐', keywords: 'ulduz' },
      { char: '🌟', keywords: 'parlaq ulduz' },
      { char: '✨', keywords: 'parıltı ulduz' },
      { char: '⚡', keywords: 'ildırım enerji' },
      { char: '🔥', keywords: 'alov atəş super fire' },
      { char: '💧', keywords: 'su damcı' },
      { char: '🌊', keywords: 'dalğa dəniz xəzər' },
      { char: '❄️', keywords: 'qar qış' },
      { char: '🌙', keywords: 'ay gecə' },
      { char: '🌍', keywords: 'dünya yer' },
    ],
  },
  {
    id: 'food',
    label: 'Yemək',
    icon: <Coffee className="w-4 h-4" />,
    items: [
      { char: '☕', keywords: 'qəhvə çay kofe' },
      { char: '🍵', keywords: 'yaşıl çay armudu' },
      { char: '🧋', keywords: 'soyuq içki' },
      { char: '🥤', keywords: 'içki kola' },
      { char: '🧃', keywords: 'şirə' },
      { char: '🍕', keywords: 'pizza yemək' },
      { char: '🍔', keywords: 'burger yemək' },
      { char: '🍟', keywords: 'kartof fri' },
      { char: '🥙', keywords: 'dönər lavaş' },
      { char: '🍣', keywords: 'suşi' },
      { char: '🍰', keywords: 'tort desert' },
      { char: '🎂', keywords: 'ad günü tort' },
      { char: '🍫', keywords: 'şokolad' },
      { char: '🍩', keywords: 'ponçik şirniyyat' },
      { char: '🍪', keywords: 'peçenye' },
      { char: '🍓', keywords: 'çiyələk meyvə' },
      { char: '🍒', keywords: 'gilas albalı' },
      { char: '🍉', keywords: 'qarpız' },
      { char: '🍇', keywords: 'üzüm' },
      { char: '🍎', keywords: 'alma' },
    ],
  },
  {
    id: 'activity',
    label: 'Aktivlik',
    icon: <Trophy className="w-4 h-4" />,
    items: [
      { char: '⚽', keywords: 'futbol top' },
      { char: '🏀', keywords: 'basketbol' },
      { char: '🏎️', keywords: 'maşın sürət forsaj' },
      { char: '🚗', keywords: 'avtomobil maşın' },
      { char: '🏍️', keywords: 'motosiklet' },
      { char: '✈️', keywords: 'təyyarə səyahət' },
      { char: '🚀', keywords: 'raket sürət' },
      { char: '🎮', keywords: 'oyun konsol game' },
      { char: '🎧', keywords: 'musiqi qulaqlıq' },
      { char: '🎵', keywords: 'musiqi not' },
      { char: '🎶', keywords: 'mahnı' },
      { char: '🎤', keywords: 'mikrofon mahnı' },
      { char: '🎬', keywords: 'kino film reels' },
      { char: '📸', keywords: 'foto kamera' },
      { char: '🏆', keywords: 'kubok çempion' },
      { char: '🥇', keywords: 'qızıl medal birinci' },
      { char: '🎯', keywords: 'hədəf dəqiq' },
      { char: '🎉', keywords: 'konfetti təbrik bayram' },
      { char: '🎊', keywords: 'bayram şənlik' },
      { char: '🎁', keywords: 'hədiyyə' },
    ],
  },
  {
    id: 'symbols',
    label: 'Simvollar',
    icon: <Sparkles className="w-4 h-4" />,
    items: [
      { char: '💯', keywords: 'yüz tam əla 100' },
      { char: '✅', keywords: 'təsdiq düzgün ok' },
      { char: '❌', keywords: 'xəta ləğv yox' },
      { char: '❗', keywords: 'nida vacib' },
      { char: '❓', keywords: 'sual' },
      { char: '💬', keywords: 'mesaj şərh' },
      { char: '💭', keywords: 'düşüncə' },
      { char: '🔔', keywords: 'zəng bildiriş' },
      { char: '🔒', keywords: 'kilid gizli' },
      { char: '👑', keywords: 'tac kral vip' },
      { char: '💎', keywords: 'almaz brilyant' },
      { char: '🧿', keywords: 'nəzər göz muncuğu' },
      { char: '🪬', keywords: 'qoruyucu' },
      { char: '📍', keywords: 'məkan yer konum' },
      { char: '⏳', keywords: 'vaxt saat' },
      { char: '➕', keywords: 'plus əlavə' },
      { char: '♾️', keywords: 'sonsuz' },
      { char: '🔴', keywords: 'qırmızı canlı live' },
      { char: '🟢', keywords: 'yaşıl aktiv' },
      { char: '🏁', keywords: 'finiş yarış' },
    ],
  },
];

export const RICH_STICKERS: RichStickerItem[] = [
  {
    id: 'ig_salam',
    emoji: '👋',
    label: 'Salam!',
    badgeText: 'SALAM!',
    gradientClass: 'from-sky-500 to-indigo-600',
  },
  {
    id: 'ig_fire',
    emoji: '🔥',
    label: 'Atəş',
    badgeText: 'ALOV',
    gradientClass: 'from-orange-500 to-rose-600',
    animated: true,
  },
  {
    id: 'ig_love',
    emoji: '❤️‍🔥',
    label: 'Sevgi',
    badgeText: 'SEVİRƏM',
    gradientClass: 'from-pink-500 to-rose-600',
    animated: true,
  },
  {
    id: 'ig_100',
    emoji: '💯',
    label: '100%',
    badgeText: '100%',
    gradientClass: 'from-red-500 to-amber-500',
  },
  {
    id: 'ig_laugh',
    emoji: '😂',
    label: 'Haha',
    badgeText: 'HAHA',
    gradientClass: 'from-amber-400 to-orange-500',
    animated: true,
  },
  {
    id: 'ig_party',
    emoji: '🥳',
    label: 'Təbrik',
    badgeText: 'TƏBRİKLƏR',
    gradientClass: 'from-fuchsia-500 to-purple-600',
    animated: true,
  },
  {
    id: 'ig_clap',
    emoji: '👏',
    label: 'Afərin',
    badgeText: 'AFƏRİN',
    gradientClass: 'from-emerald-500 to-teal-600',
  },
  {
    id: 'ig_cool',
    emoji: '😎',
    label: 'Super',
    badgeText: 'SUPER',
    gradientClass: 'from-blue-600 to-cyan-500',
  },
  {
    id: 'ig_rocket',
    emoji: '🚀',
    label: 'VipAura',
    badgeText: 'VİPAURA',
    gradientClass: 'from-violet-600 to-pink-600',
    animated: true,
  },
  {
    id: 'ig_coffee',
    emoji: '☕',
    label: 'Qəhvə?',
    badgeText: 'QƏHVƏ?',
    gradientClass: 'from-amber-700 to-stone-700',
  },
  {
    id: 'ig_car',
    emoji: '🏎️',
    label: 'Gəlirəm',
    badgeText: 'YOLDAYAM',
    gradientClass: 'from-zinc-800 to-rose-700',
  },
  {
    id: 'ig_night',
    emoji: '🌙',
    label: 'Gecən xeyrə',
    badgeText: 'GECƏN XEYRƏ',
    gradientClass: 'from-indigo-800 to-slate-900',
  },
];

export const ANIMATED_REACTION_PACK: RichStickerItem[] = [
  {
    id: 'anim_heart_pulse',
    emoji: '💖',
    label: 'Ürəyim',
    badgeText: 'ÜRƏYİM',
    gradientClass: 'from-rose-500 via-pink-500 to-fuchsia-600',
    animated: true,
  },
  {
    id: 'anim_lol',
    emoji: '🤣',
    label: 'Öldüm gülməkdən',
    badgeText: 'AHAHA',
    gradientClass: 'from-amber-400 to-red-500',
    animated: true,
  },
  {
    id: 'anim_wow',
    emoji: '🤩',
    label: 'Möhtəşəm',
    badgeText: 'MÖHTƏŞƏM',
    gradientClass: 'from-indigo-500 to-purple-600',
    animated: true,
  },
  {
    id: 'anim_hug',
    emoji: '🫂',
    label: 'Qucaq',
    badgeText: 'QUCAQ',
    gradientClass: 'from-teal-500 to-sky-600',
    animated: true,
  },
  {
    id: 'anim_crown',
    emoji: '👑',
    label: 'Kral / Kraliça',
    badgeText: 'VIP',
    gradientClass: 'from-amber-500 to-yellow-600',
    animated: true,
  },
  {
    id: 'anim_nazar',
    emoji: '🧿',
    label: 'Maşallah',
    badgeText: 'MAŞALLAH',
    gradientClass: 'from-sky-600 to-blue-800',
    animated: true,
  },
  {
    id: 'anim_boom',
    emoji: '🤯',
    label: 'Şok',
    badgeText: 'BOMBA!',
    gradientClass: 'from-orange-500 to-red-600',
    animated: true,
  },
  {
    id: 'anim_kiss',
    emoji: '😘',
    label: 'Öpücük',
    badgeText: 'MUAH',
    gradientClass: 'from-pink-500 to-rose-500',
    animated: true,
  },
];

export const INSTAGRAM_QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '😡', '👍'];

export const EXTENDED_REACTION_EMOJIS = [
  '❤️',
  '😂',
  '😮',
  '😢',
  '😡',
  '👍',
  '🔥',
  '😍',
  '🥳',
  '👏',
  '💯',
  '🙏',
  '🫶',
  '🤯',
  '😭',
  '😘',
  '😎',
  '✨',
];

const RECENT_EMOJIS_KEY = 'vipaura_recent_emojis';
const DEFAULT_RECENT_EMOJIS = [
  '❤️',
  '😂',
  '🔥',
  '😍',
  '👍',
  '🥳',
  '🫶',
  '✨',
  '😘',
  '🙏',
  '😭',
  '😎',
];

interface InstagramEmojiDrawerProps {
  onSelectEmoji: (emoji: string) => void;
  onSendSticker: (stickerId: string, emoji: string) => void;
  onClose: () => void;
}

export function InstagramEmojiDrawer({
  onSelectEmoji,
  onSendSticker,
  onClose,
}: InstagramEmojiDrawerProps) {
  const [activeTab, setActiveTab] = useState<'emojis' | 'stickers' | 'reactions'>('emojis');
  const [category, setCategory] = useState<
    (typeof EMOJI_CATEGORIES)[number]['id']
  >('faces');
  const [search, setSearch] = useState('');
  const [instantSendMode, setInstantSendMode] = useState(false);
  const [recents, setRecents] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_EMOJIS_KEY);
      const parsed = raw ? (JSON.parse(raw) as string[]) : [];
      return parsed.length > 0 ? parsed : DEFAULT_RECENT_EMOJIS;
    } catch {
      return DEFAULT_RECENT_EMOJIS;
    }
  });

  const handlePickEmoji = (emoji: string) => {
    setRecents((prev) => {
      const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 32);
      try {
        localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });

    if (instantSendMode) {
      onSendSticker(`emoji_${emoji.codePointAt(0) || 'x'}`, emoji);
    } else {
      onSelectEmoji(emoji);
    }
  };

  const displayedEmojis = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      const all = EMOJI_CATEGORIES.flatMap((c) => c.items);
      return all
        .filter((it) => it.keywords.includes(q) || it.char.includes(q))
        .map((it) => it.char);
    }
    if (category === 'recent') {
      return recents;
    }
    return (
      EMOJI_CATEGORIES.find((c) => c.id === category)?.items.map(
        (i) => i.char
      ) || []
    );
  }, [category, recents, search]);

  const filteredStickers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return RICH_STICKERS;
    return RICH_STICKERS.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        (s.badgeText || '').toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#12161C] shadow-2xl overflow-hidden">
      {/* Instagram Handle & Tab Bar */}
      <div className="pt-1.5 flex justify-center">
        <span className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
      </div>

      <div className="px-3 pt-2 pb-2 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-800/90">
          <button
            type="button"
            onClick={() => setActiveTab('emojis')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              activeTab === 'emojis'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            Emojilər
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stickers')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              activeTab === 'stickers'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            Stikerlər
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reactions')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1 ${
              activeTab === 'reactions'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Zap className="w-3 h-3 text-amber-500" />
            Canlı
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {activeTab === 'emojis' && (
            <button
              type="button"
              onClick={() => setInstantSendMode((v) => !v)}
              title="Bir toxunuşla böyük emoji göndər"
              className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                instantSendMode
                  ? 'bg-[#0095F6] text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {instantSendMode ? 'Tez göndər: Açıq' : 'Mətnə yaz'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search bar (Emojis & Stickers like Instagram) */}
      {activeTab !== 'reactions' && (
        <div className="px-3 pt-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'stickers' ? 'Stiker axtar...' : 'Emoji axtar...'
              }
              className="w-full pl-8 pr-8 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {activeTab === 'emojis' ? (
        <div className="p-2.5 space-y-2">
          {/* Emoji Grid */}
          <div className="h-48 overflow-y-auto grid grid-cols-8 sm:grid-cols-10 gap-0.5 py-0.5 pr-1">
            {displayedEmojis.length === 0 ? (
              <div className="col-span-full text-center text-xs text-zinc-400 py-10">
                Uyğun emoji tapılmadı
              </div>
            ) : (
              displayedEmojis.map((char, i) => (
                <button
                  key={`${char}-${i}`}
                  type="button"
                  onClick={() => handlePickEmoji(char)}
                  className="h-9 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[22px] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
                >
                  {char}
                </button>
              ))
            )}
          </div>

          {/* Category Bottom Bar (Instagram keyboard style) */}
          {!search.trim() && (
            <div className="flex items-center justify-between pt-1.5 border-t border-zinc-100 dark:border-zinc-800 overflow-x-auto no-scrollbar gap-1">
              {EMOJI_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  title={cat.label}
                  className={`flex-1 min-w-[34px] py-1.5 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                    category === cat.id
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {cat.icon}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'stickers' ? (
        <div className="p-3 h-56 overflow-y-auto grid grid-cols-3 sm:grid-cols-4 gap-2">
          {filteredStickers.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSendSticker(s.id, s.emoji)}
              className="rounded-2xl p-2.5 bg-zinc-50 dark:bg-zinc-800/70 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex flex-col items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer border border-zinc-200/60 dark:border-zinc-700/50"
            >
              <span className="text-3xl leading-none">{s.emoji}</span>
              <span
                className={`px-2 py-0.5 rounded-full bg-gradient-to-r ${s.gradientClass} text-white text-[10px] font-black tracking-wide shadow-xs`}
              >
                {s.badgeText || s.label}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="p-3 h-56 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-2">
          {ANIMATED_REACTION_PACK.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSendSticker(s.id, s.emoji)}
              className={`rounded-2xl p-3 bg-gradient-to-tr ${s.gradientClass} text-white flex flex-col items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer shadow-md`}
            >
              <span className="text-4xl leading-none animate-bounce">{s.emoji}</span>
              <span className="text-[11px] font-black tracking-wide uppercase">
                {s.badgeText}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface InstagramVoiceRecorderBarProps {
  recordSec: number;
  paused: boolean;
  levels: number[];
  uploading: boolean;
  locked: boolean;
  slideCancelHint?: boolean;
  previewPlaying?: boolean;
  onTogglePreview?: () => void;
  onCancel: () => void;
  onTogglePause: () => void;
  onSend: () => void;
}

export function InstagramVoiceRecorderBar({
  recordSec,
  paused,
  levels,
  uploading,
  locked,
  slideCancelHint = false,
  previewPlaying = false,
  onTogglePreview,
  onCancel,
  onTogglePause,
  onSend,
}: InstagramVoiceRecorderBarProps) {
  const mins = Math.floor(recordSec / 60);
  const secs = recordSec % 60;
  const formatted = `${mins}:${String(secs).padStart(2, '0')}`;

  return (
    <div
      className={`rounded-full px-2 py-1.5 flex items-center gap-2 text-white shadow-lg transition-colors ${
        slideCancelHint
          ? 'bg-rose-600'
          : 'bg-gradient-to-r from-[#5B51D8] via-[#833AB4] to-[#E1306C]'
      }`}
    >
      <button
        type="button"
        onClick={onCancel}
        aria-label="Səs yazmanı ləğv et"
        title="Sil və ləğv et"
        className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center shrink-0 cursor-pointer"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      <div className="flex-1 min-w-0 flex items-center gap-2.5 px-1">
        {slideCancelHint ? (
          <span className="text-xs font-bold tracking-wide truncate">
            Silmək üçün barmağınızı buraxın...
          </span>
        ) : (
          <>
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                paused ? 'bg-amber-300' : 'bg-white animate-pulse'
              }`}
            />
            <span className="text-xs font-bold tabular-nums shrink-0 w-9">
              {formatted}
            </span>
            {/* Scrolling Live Mic Analyser Waveform Timeline */}
            <div className="flex-1 h-7 flex items-center justify-end gap-[2.5px] overflow-hidden">
              {levels.map((lvl, idx) => (
                <span
                  key={idx}
                  style={{ height: `${Math.max(16, Math.min(100, lvl))}%` }}
                  className="w-[2.5px] rounded-full bg-white/95 transition-[height] duration-75 shrink-0"
                />
              ))}
            </div>
          </>
        )}
      </div>

      {locked && paused && onTogglePreview && (
        <button
          type="button"
          onClick={onTogglePreview}
          aria-label={previewPlaying ? 'Dinləməni dayandır' : 'Səsini dinlə'}
          title={previewPlaying ? 'Dinləməni dayandır' : 'Göndərmədən əvvəl dinlə'}
          className={`px-2 h-8 rounded-full text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
            previewPlaying
              ? 'bg-emerald-400 text-zinc-950'
              : 'bg-white/25 hover:bg-white/35 text-white'
          }`}
        >
          {previewPlaying ? (
            <Pause className="w-3 h-3 fill-current" />
          ) : (
            <Play className="w-3 h-3 fill-current" />
          )}
          <span>{previewPlaying ? 'Dayan' : 'Dinlə'}</span>
        </button>
      )}

      {locked && (
        <button
          type="button"
          onClick={onTogglePause}
          aria-label={paused ? 'Davam etdir' : 'Fasilə'}
          title={paused ? 'Davam etdir' : 'Dayandır / Fasilə'}
          className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center shrink-0 cursor-pointer"
        >
          {paused ? (
            <Play className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Pause className="w-3.5 h-3.5 fill-current" />
          )}
        </button>
      )}

      <button
        type="button"
        disabled={uploading}
        onClick={onSend}
        aria-label="Səsli mesajı göndər"
        className="w-9 h-9 rounded-full bg-white text-[#5B51D8] hover:scale-105 disabled:opacity-60 flex items-center justify-center shrink-0 transition-transform cursor-pointer shadow"
      >
        {uploading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <ArrowUp className="w-4 h-4 stroke-[2.5]" />
        )}
      </button>
    </div>
  );
}

interface InstagramVoicePlayerProps {
  messageId: string;
  mediaUrl: string;
  isMine: boolean;
}

const SPEED_OPTIONS = [1, 1.5, 2] as const;
const WAVEFORM_BARS_COUNT = 30;
const waveformCache = new Map<string, number[]>();

function computeDeterministicBars(seedKey: string): number[] {
  let seed = 0;
  for (let i = 0; i < seedKey.length; i++) {
    seed = (seed * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  const list: number[] = [];
  for (let i = 0; i < WAVEFORM_BARS_COUNT; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const envelope = Math.sin((i / (WAVEFORM_BARS_COUNT - 1)) * Math.PI) * 0.45 + 0.55;
    const pct = Math.round(22 + (seed % 76) * envelope);
    list.push(Math.min(100, Math.max(20, pct)));
  }
  return list;
}

function getPreferredVoiceSources(mediaUrl: string): {
  primary: string;
  fallback: string;
} {
  const trimmed = (mediaUrl || '').trim();
  const m = /^\/api\/media\/([a-zA-Z0-9._-]+\.(?:weba|ogg|webm))(?:\?.*)?$/i.exec(
    trimmed
  );
  if (m && m[1]) {
    return {
      primary: `/api/audio-compat/${m[1]}`,
      fallback: trimmed,
    };
  }
  return { primary: trimmed, fallback: trimmed };
}

export function InstagramVoicePlayer({
  messageId,
  mediaUrl,
  isMine,
}: InstagramVoicePlayerProps) {
  const sources = useMemo(() => getPreferredVoiceSources(mediaUrl), [mediaUrl]);
  const [activeSrc, setActiveSrc] = useState(sources.primary);
  const triedFallbackRef = useRef(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);

  // Web Audio fallback state (used only if HTML <audio> fails to play in a WebView/browser)
  const webAudioBufferRef = useRef<AudioBuffer | null>(null);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const webAudioSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const webAudioStartCtxTimeRef = useRef(0);
  const webAudioOffsetRef = useRef(0);
  const webAudioRafRef = useRef<number | null>(null);
  const usingWebAudioRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [loadingPlay, setLoadingPlay] = useState(false);
  const [playError, setPlayError] = useState('');
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [bars, setBars] = useState<number[]>(
    () =>
      waveformCache.get(sources.primary) ||
      waveformCache.get(mediaUrl) ||
      computeDeterministicBars(messageId)
  );

  const stopWebAudio = (resetOffset = false) => {
    if (webAudioRafRef.current) {
      window.cancelAnimationFrame(webAudioRafRef.current);
      webAudioRafRef.current = null;
    }
    if (webAudioSrcRef.current) {
      try {
        webAudioSrcRef.current.onended = null;
        webAudioSrcRef.current.stop();
        webAudioSrcRef.current.disconnect();
      } catch {
        // ignore
      }
      webAudioSrcRef.current = null;
    }
    if (resetOffset) {
      webAudioOffsetRef.current = 0;
      setCurrentTime(0);
    }
    usingWebAudioRef.current = false;
  };

  useEffect(() => {
    setActiveSrc(sources.primary);
    triedFallbackRef.current = false;
    webAudioBufferRef.current = null;
    stopWebAudio(true);
    setPlayError('');
    setPlaying(false);
    setLoadingPlay(false);
  }, [sources.primary]);

  // Extract genuine waveform peaks & exact duration from the audio buffer
  useEffect(() => {
    if (!activeSrc) return;
    if (waveformCache.has(activeSrc) && webAudioBufferRef.current) return;
    let cancelled = false;

    const decodeRealPeaks = async () => {
      try {
        const res = await fetch(activeSrc);
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        try {
          const decoded = await ctx.decodeAudioData(buf);
          if (cancelled) return;
          webAudioBufferRef.current = decoded;
          const channel = decoded.getChannelData(0);
          const blockSize = Math.max(1, Math.floor(channel.length / WAVEFORM_BARS_COUNT));
          const rawPeaks: number[] = [];
          let maxPeak = 0.01;
          for (let i = 0; i < WAVEFORM_BARS_COUNT; i++) {
            const start = i * blockSize;
            let peak = 0;
            for (let j = 0; j < blockSize && start + j < channel.length; j++) {
              const v = Math.abs(channel[start + j]);
              if (v > peak) peak = v;
            }
            if (peak > maxPeak) maxPeak = peak;
            rawPeaks.push(peak);
          }
          const normalized = rawPeaks.map((p) =>
            Math.max(18, Math.min(100, Math.round((p / maxPeak) * 100)))
          );
          waveformCache.set(activeSrc, normalized);
          setBars(normalized);
          if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
            setDuration((prev) =>
              Number.isFinite(prev) && prev > 0 ? prev : decoded.duration
            );
          }
        } finally {
          void ctx.close().catch(() => {});
        }
      } catch {
        // Keep smooth deterministic fallback bars if decoding fails
      }
    };

    void decodeRealPeaks();
    return () => {
      cancelled = true;
    };
  }, [activeSrc]);

  // Pause this player if another voice note starts playing
  useEffect(() => {
    const onOtherPlay = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      if (custom.detail !== messageId) {
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
        }
        if (usingWebAudioRef.current) {
          const ctx = webAudioCtxRef.current;
          if (ctx) {
            webAudioOffsetRef.current = Math.min(
              webAudioBufferRef.current?.duration || 0,
              webAudioOffsetRef.current +
                Math.max(0, ctx.currentTime - webAudioStartCtxTimeRef.current) *
                  SPEED_OPTIONS[speedIdx]
            );
          }
          stopWebAudio(false);
        }
        setPlaying(false);
      }
    };
    window.addEventListener('vipaura-voice-play', onOtherPlay);
    return () => window.removeEventListener('vipaura-voice-play', onOtherPlay);
  }, [messageId, speedIdx]);

  useEffect(() => {
    const rate = SPEED_OPTIONS[speedIdx];
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = rate;
    }
    if (webAudioSrcRef.current) {
      try {
        webAudioSrcRef.current.playbackRate.value = rate;
      } catch {
        // ignore
      }
    }
  }, [speedIdx]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
      }
      stopWebAudio(false);
      if (webAudioCtxRef.current) {
        void webAudioCtxRef.current.close().catch(() => {});
        webAudioCtxRef.current = null;
      }
    };
  }, []);

  const playViaWebAudioFallback = async (): Promise<boolean> => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return false;

      let ctx = webAudioCtxRef.current;
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioCtx();
        webAudioCtxRef.current = ctx;
      }
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      let decoded = webAudioBufferRef.current;
      if (!decoded) {
        const res = await fetch(activeSrc);
        if (!res.ok) return false;
        const raw = await res.arrayBuffer();
        decoded = await ctx.decodeAudioData(raw);
        webAudioBufferRef.current = decoded;
        if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
          setDuration(decoded.duration);
        }
      }

      stopWebAudio(false);
      const safeDur = decoded.duration || 0;
      const startAt =
        webAudioOffsetRef.current >= safeDur - 0.05
          ? 0
          : Math.max(0, webAudioOffsetRef.current);
      webAudioOffsetRef.current = startAt;

      const srcNode = ctx.createBufferSource();
      srcNode.buffer = decoded;
      const rate = SPEED_OPTIONS[speedIdx];
      srcNode.playbackRate.value = rate;
      srcNode.connect(ctx.destination);
      srcNode.onended = () => {
        if (!usingWebAudioRef.current) return;
        stopWebAudio(true);
        setPlaying(false);
      };
      webAudioSrcRef.current = srcNode;
      webAudioStartCtxTimeRef.current = ctx.currentTime;
      usingWebAudioRef.current = true;
      srcNode.start(0, startAt);
      setPlaying(true);
      setPlayError('');

      const tick = () => {
        if (!usingWebAudioRef.current || !webAudioCtxRef.current) return;
        const elapsed =
          Math.max(0, webAudioCtxRef.current.currentTime - webAudioStartCtxTimeRef.current) *
          SPEED_OPTIONS[speedIdx];
        const pos = Math.min(safeDur, startAt + elapsed);
        setCurrentTime(pos);
        if (pos < safeDur) {
          webAudioRafRef.current = window.requestAnimationFrame(tick);
        }
      };
      webAudioRafRef.current = window.requestAnimationFrame(tick);
      return true;
    } catch {
      return false;
    }
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (playing) {
      if (audio && !audio.paused) {
        audio.pause();
      }
      if (usingWebAudioRef.current) {
        const ctx = webAudioCtxRef.current;
        if (ctx) {
          webAudioOffsetRef.current = Math.min(
            webAudioBufferRef.current?.duration || 0,
            webAudioOffsetRef.current +
              Math.max(0, ctx.currentTime - webAudioStartCtxTimeRef.current) *
                SPEED_OPTIONS[speedIdx]
          );
        }
        stopWebAudio(false);
      }
      setPlaying(false);
      return;
    }

    setPlayError('');
    setLoadingPlay(true);
    window.dispatchEvent(
      new CustomEvent('vipaura-voice-play', { detail: messageId })
    );

    if (!audio) {
      void playViaWebAudioFallback().then((ok) => {
        setLoadingPlay(false);
        if (!ok) setPlayError('Səs oxudula bilmədi');
      });
      return;
    }

    audio.muted = false;
    audio.volume = 1;
    audio.playbackRate = SPEED_OPTIONS[speedIdx];
    if (
      audio.ended ||
      (Number.isFinite(duration) && duration > 0 && audio.currentTime >= duration - 0.05)
    ) {
      try {
        audio.currentTime = 0;
      } catch {
        // ignore seek error before metadata
      }
    }

    void audio
      .play()
      .then(() => {
        setLoadingPlay(false);
        setPlaying(true);
        setPlayError('');
      })
      .catch(async () => {
        // First try Web Audio decoded playback immediately (works even when <audio> rejects WebM/Opus)
        const okWebAudio = await playViaWebAudioFallback();
        if (okWebAudio) {
          setLoadingPlay(false);
          return;
        }
        if (sources.fallback !== activeSrc && !triedFallbackRef.current) {
          triedFallbackRef.current = true;
          setActiveSrc(sources.fallback);
          setLoadingPlay(false);
          setPlayError('Yenidən toxunun');
          return;
        }
        setLoadingPlay(false);
        setPlaying(false);
        setPlayError('Səs oxudula bilmədi');
      });
  };

  const seekByClientX = (clientX: number) => {
    const track = trackRef.current;
    if (!track || !duration || !Number.isFinite(duration)) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const nextTime = ratio * duration;
    setCurrentTime(nextTime);
    if (usingWebAudioRef.current) {
      webAudioOffsetRef.current = nextTime;
      void playViaWebAudioFallback();
      return;
    }
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.currentTime = nextTime;
      } catch {
        // ignore
      }
    }
  };

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const progress = safeDuration > 0 ? Math.min(1, currentTime / safeDuration) : 0;
  const displaySec =
    playing || currentTime > 0
      ? Math.max(0, Math.round(safeDuration - currentTime))
      : Math.round(safeDuration);
  const formattedTime = `${Math.floor(displaySec / 60)}:${String(
    displaySec % 60
  ).padStart(2, '0')}`;

  return (
    <div className="space-y-1">
    <div className="flex items-center gap-2.5 min-w-[225px] sm:min-w-[250px]">
      <audio
        ref={audioRef}
        src={activeSrc}
        preload="auto"
        playsInline
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          if (usingWebAudioRef.current) return;
          setCurrentTime(e.currentTarget.currentTime);
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0 && d !== duration) setDuration(d);
        }}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => {
          if (!usingWebAudioRef.current) setPlaying(false);
        }}
        onPlay={() => {
          setLoadingPlay(false);
          setPlaying(true);
          setPlayError('');
        }}
        onError={() => {
          if (sources.fallback !== activeSrc && !triedFallbackRef.current) {
            triedFallbackRef.current = true;
            setActiveSrc(sources.fallback);
            return;
          }
          if (!usingWebAudioRef.current) {
            setLoadingPlay(false);
            setPlaying(false);
          }
        }}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Dayandır' : 'Oxut'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
          isMine
            ? 'bg-white text-[#405DE6] shadow-xs'
            : 'bg-[#0095F6] text-white shadow-xs'
        }`}
      >
        {loadingPlay ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Drag & Click Scrubbable Real-Waveform Progress */}
      <div
        ref={trackRef}
        role="slider"
        aria-label="Səs irəliləməsi"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(currentTime)}
        tabIndex={0}
        onPointerDown={(e) => {
          scrubbingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekByClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (scrubbingRef.current) {
            seekByClientX(e.clientX);
          }
        }}
        onPointerUp={(e) => {
          scrubbingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        className="flex-1 h-8 flex items-center justify-between gap-[2px] cursor-pointer touch-none"
      >
        {bars.map((h, idx) => {
          const barRatio = (idx + 0.5) / bars.length;
          const active = barRatio <= progress;
          return (
            <span
              key={idx}
              style={{ height: `${h}%` }}
              className={`w-[2.5px] rounded-full transition-colors ${
                active
                  ? isMine
                    ? 'bg-white'
                    : 'bg-[#0095F6]'
                  : isMine
                    ? 'bg-white/40'
                    : 'bg-zinc-300 dark:bg-zinc-600'
              }`}
            />
          );
        })}
      </div>

      <span
        className={`text-[11px] font-semibold tabular-nums shrink-0 ${
          isMine ? 'text-white/95' : 'text-zinc-600 dark:text-zinc-300'
        }`}
      >
        {formattedTime}
      </span>

      <button
        type="button"
        onClick={() => setSpeedIdx((i) => (i + 1) % SPEED_OPTIONS.length)}
        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 cursor-pointer ${
          isMine
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-900 dark:text-zinc-100'
        }`}
      >
        {SPEED_OPTIONS[speedIdx]}x
      </button>
    </div>
    {playError && (
      <div
        className={`text-[10px] font-semibold ${
          isMine ? 'text-rose-200' : 'text-rose-500'
        }`}
      >
        {playError}
      </div>
    )}
    </div>
  );
}

export function isPureEmojiMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 16) return false;
  if (/[a-zA-Z0-9\u00C0-\u024F\u0400-\u04FFəƏöÖüÜğĞçÇşŞıİ]/.test(trimmed)) {
    return false;
  }
  return /\p{Extended_Pictographic}/u.test(trimmed);
}
