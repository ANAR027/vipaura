import { useEffect, useState } from 'react';

export type AppLang = 'az' | 'en' | 'ru' | 'tr' | 'ar' | 'zh';

export interface LanguageOption {
  code: AppLang;
  shortLabel: string;
  label: string;
  flag: string;
  dir: 'ltr' | 'rtl';
  defaultDialCode: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: 'az',
    shortLabel: 'AZ',
    label: 'Azərbaycan',
    flag: '🇦🇿',
    dir: 'ltr',
    defaultDialCode: '994',
  },
  {
    code: 'en',
    shortLabel: 'EN',
    label: 'English',
    flag: '🇬🇧',
    dir: 'ltr',
    defaultDialCode: '1',
  },
  {
    code: 'ru',
    shortLabel: 'RU',
    label: 'Русский',
    flag: '🇷🇺',
    dir: 'ltr',
    defaultDialCode: '7',
  },
  {
    code: 'tr',
    shortLabel: 'TR',
    label: 'Türkçe',
    flag: '🇹🇷',
    dir: 'ltr',
    defaultDialCode: '90',
  },
  {
    code: 'ar',
    shortLabel: 'AR',
    label: 'العربية',
    flag: '🇦🇪',
    dir: 'rtl',
    defaultDialCode: '971',
  },
  {
    code: 'zh',
    shortLabel: 'ZH',
    label: '中文',
    flag: '🇨🇳',
    dir: 'ltr',
    defaultDialCode: '86',
  },
];

export interface CountryDialOption {
  dial: string;
  iso: string;
  flag: string;
  label: string;
  lang: AppLang;
  placeholder: string;
}

/**
 * International dial codes covering Azerbaijan, English-speaking, Russia, Turkey, Arab world, and China.
 * Ordered by longest dial prefix matching safety inside splitIntlPhone().
 */
export const COUNTRY_DIAL_CODES: CountryDialOption[] = [
  { dial: '994', iso: 'AZ', flag: '🇦🇿', label: 'Azərbaycan', lang: 'az', placeholder: '51 557 79 79' },
  { dial: '90', iso: 'TR', flag: '🇹🇷', label: 'Türkiye', lang: 'tr', placeholder: '555 123 45 67' },
  { dial: '7', iso: 'RU', flag: '🇷🇺', label: 'Россия', lang: 'ru', placeholder: '999 123 45 67' },
  { dial: '1', iso: 'US', flag: '🇺🇸', label: 'USA / Canada', lang: 'en', placeholder: '202 555 0147' },
  { dial: '44', iso: 'GB', flag: '🇬🇧', label: 'United Kingdom', lang: 'en', placeholder: '7700 900123' },
  { dial: '971', iso: 'AE', flag: '🇦🇪', label: 'UAE · الإمارات', lang: 'ar', placeholder: '50 123 4567' },
  { dial: '966', iso: 'SA', flag: '🇸🇦', label: 'Saudi · السعودية', lang: 'ar', placeholder: '50 123 4567' },
  { dial: '20', iso: 'EG', flag: '🇪🇬', label: 'Egypt · مصر', lang: 'ar', placeholder: '10 1234 5678' },
  { dial: '974', iso: 'QA', flag: '🇶🇦', label: 'Qatar · قطر', lang: 'ar', placeholder: '50 123 456' },
  { dial: '965', iso: 'KW', flag: '🇰🇼', label: 'Kuwait · الكويت', lang: 'ar', placeholder: '50 123 456' },
  { dial: '973', iso: 'BH', flag: '🇧🇭', label: 'Bahrain · البحرين', lang: 'ar', placeholder: '39 123 456' },
  { dial: '968', iso: 'OM', flag: '🇴🇲', label: 'Oman · عمان', lang: 'ar', placeholder: '92 123 456' },
  { dial: '962', iso: 'JO', flag: '🇯🇴', label: 'Jordan · الأردن', lang: 'ar', placeholder: '79 123 4567' },
  { dial: '964', iso: 'IQ', flag: '🇮🇶', label: 'Iraq · العراق', lang: 'ar', placeholder: '770 123 4567' },
  { dial: '86', iso: 'CN', flag: '🇨🇳', label: 'China · 中国', lang: 'zh', placeholder: '138 0013 8000' },
  { dial: '852', iso: 'HK', flag: '🇭🇰', label: 'Hong Kong · 香港', lang: 'zh', placeholder: '9123 4567' },
  { dial: '886', iso: 'TW', flag: '🇹🇼', label: 'Taiwan · 台灣', lang: 'zh', placeholder: '912 345 678' },
];

export interface BusinessLocaleStrings {
  verifiedBusiness: string;
  phone: string;
  whatsapp: string;
  businessLink: string;
  businessContactTitle: string;
  businessContactHint: string;
  whatsappLabel: string;
  linkLabel: string;
  linkPlaceholder: string;
  countryCodeLabel: string;
  saveBtn: string;
  savingBtn: string;
  savedMsg: string;
  languageLabel: string;
  posts: string;
  followers: string;
  following: string;
  likes: string;
  businessBadgeSub: string;
}

export const BUSINESS_STRINGS: Record<AppLang, BusinessLocaleStrings> = {
  az: {
    verifiedBusiness: 'Doğrulanmış Biznes',
    phone: 'Telefon',
    whatsapp: 'WhatsApp',
    businessLink: 'Link',
    businessContactTitle: 'Biznes əlaqə məlumatları (WhatsApp və Link)',
    businessContactHint:
      'Azərbaycan, İngilis, Rus, Türk, Ərəb və Çin nömrələrini ölkə kodu ilə əlavə edə bilərsiniz.',
    whatsappLabel: 'WhatsApp / Telefon nömrəsi',
    linkLabel: 'Biznes / WhatsApp Kanal linki',
    linkPlaceholder: 'https://whatsapp.com/channel/... və ya sayt linki',
    countryCodeLabel: 'Ölkə kodu',
    saveBtn: 'Əlaqə məlumatlarını saxla',
    savingBtn: 'Saxlanılır...',
    savedMsg: 'WhatsApp nömrəsi və biznes linki yadda saxlanıldı.',
    languageLabel: 'Dil',
    posts: 'paylaşım',
    followers: 'izləyici',
    following: 'izlənilən',
    likes: 'bəyənmə',
    businessBadgeSub: 'Doğrulanmış rəsmi biznes hesabı',
  },
  en: {
    verifiedBusiness: 'Verified Business',
    phone: 'Phone',
    whatsapp: 'WhatsApp',
    businessLink: 'Link',
    businessContactTitle: 'Business Contact (WhatsApp & Link)',
    businessContactHint:
      'Add WhatsApp/phone numbers from Azerbaijan, US/UK, Russia, Turkey, Arab countries, or China.',
    whatsappLabel: 'WhatsApp / Phone number',
    linkLabel: 'Business / WhatsApp Channel link',
    linkPlaceholder: 'https://whatsapp.com/channel/... or website URL',
    countryCodeLabel: 'Country code',
    saveBtn: 'Save contact details',
    savingBtn: 'Saving...',
    savedMsg: 'WhatsApp number and business link saved.',
    languageLabel: 'Language',
    posts: 'posts',
    followers: 'followers',
    following: 'following',
    likes: 'likes',
    businessBadgeSub: 'Verified official business account',
  },
  ru: {
    verifiedBusiness: 'Подтверждённый бизнес',
    phone: 'Телефон',
    whatsapp: 'WhatsApp',
    businessLink: 'Ссылка',
    businessContactTitle: 'Контакты бизнеса (WhatsApp и ссылка)',
    businessContactHint:
      'Можно добавить номера Азербайджана, США/Великобритании, России, Турции, арабских стран и Китая.',
    whatsappLabel: 'Номер WhatsApp / телефона',
    linkLabel: 'Ссылка на бизнес / канал WhatsApp',
    linkPlaceholder: 'https://whatsapp.com/channel/... или сайт',
    countryCodeLabel: 'Код страны',
    saveBtn: 'Сохранить контакты',
    savingBtn: 'Сохранение...',
    savedMsg: 'Номер WhatsApp и ссылка сохранены.',
    languageLabel: 'Язык',
    posts: 'публикаций',
    followers: 'подписчиков',
    following: 'подписок',
    likes: 'лайков',
    businessBadgeSub: 'Подтверждённый официальный бизнес-аккаунт',
  },
  tr: {
    verifiedBusiness: 'Doğrulanmış işletme',
    phone: 'Telefon',
    whatsapp: 'WhatsApp',
    businessLink: 'Bağlantı',
    businessContactTitle: 'İşletme İletişimi (WhatsApp ve Bağlantı)',
    businessContactHint:
      'Azerbaycan, İngilizce konuşulan ülkeler, Rusya, Türkiye, Arap ülkeleri ve Çin numaraları eklenebilir.',
    whatsappLabel: 'WhatsApp / Telefon numarası',
    linkLabel: 'İşletme / WhatsApp Kanal bağlantısı',
    linkPlaceholder: 'https://whatsapp.com/channel/... veya web sitesi',
    countryCodeLabel: 'Ülke kodu',
    saveBtn: 'İletişim bilgilerini kaydet',
    savingBtn: 'Kaydediliyor...',
    savedMsg: 'WhatsApp numarası ve işletme bağlantısı kaydedildi.',
    languageLabel: 'Dil',
    posts: 'gönderi',
    followers: 'takipçi',
    following: 'takipte',
    likes: 'beğeni',
    businessBadgeSub: 'Doğrulanmış resmi işletme hesabı',
  },
  ar: {
    verifiedBusiness: 'نشاط تجاري موثّق',
    phone: 'هاتف',
    whatsapp: 'واتساب',
    businessLink: 'رابط',
    businessContactTitle: 'بيانات التواصل التجاري (واتساب والرابط)',
    businessContactHint:
      'يمكن إضافة أرقام أذربيجان وأمريكا وبريطانيا وروسيا وتركيا والدول العربية والصين.',
    whatsappLabel: 'رقم واتساب / الهاتف',
    linkLabel: 'رابط المتجر / قناة واتساب',
    linkPlaceholder: 'https://whatsapp.com/channel/... أو رابط الموقع',
    countryCodeLabel: 'رمز الدولة',
    saveBtn: 'حفظ بيانات التواصل',
    savingBtn: 'جاري الحفظ...',
    savedMsg: 'تم حفظ رقم واتساب ورابط النشاط التجاري.',
    languageLabel: 'اللغة',
    posts: 'منشور',
    followers: 'متابع',
    following: 'يتابع',
    likes: 'إعجاب',
    businessBadgeSub: 'حساب نشاط تجاري رسمي موثّق',
  },
  zh: {
    verifiedBusiness: '已认证企业',
    phone: '电话',
    whatsapp: 'WhatsApp',
    businessLink: '链接',
    businessContactTitle: '企业联系方式（WhatsApp 与链接）',
    businessContactHint:
      '支持添加阿塞拜疆、英美、俄罗斯、土耳其、阿拉伯国家及中国号码。',
    whatsappLabel: 'WhatsApp / 电话号码',
    linkLabel: '企业 / WhatsApp 频道链接',
    linkPlaceholder: 'https://whatsapp.com/channel/... 或官网链接',
    countryCodeLabel: '国家区号',
    saveBtn: '保存联系方式',
    savingBtn: '保存中...',
    savedMsg: 'WhatsApp 号码和企业链接已保存。',
    languageLabel: '语言',
    posts: '帖子',
    followers: '粉丝',
    following: '关注',
    likes: '获赞',
    businessBadgeSub: '官方已认证企业账号',
  },
};

const LANG_STORAGE_KEY = 'vipaura_app_lang';
const LANG_EVENT = 'vipaura:lang-change';

export function isAppLang(val: unknown): val is AppLang {
  return (
    val === 'az' ||
    val === 'en' ||
    val === 'ru' ||
    val === 'tr' ||
    val === 'ar' ||
    val === 'zh'
  );
}

export function getSavedAppLang(): AppLang {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (isAppLang(raw)) return raw;
  } catch {
    // ignore storage access issues
  }
  return 'az';
}

export function setSavedAppLang(lang: AppLang): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AppLang>(LANG_EVENT, { detail: lang }));
  }
}

export function useAppLanguage(): [AppLang, (lang: AppLang) => void] {
  const [lang, setLangState] = useState<AppLang>(() =>
    typeof window !== 'undefined' ? getSavedAppLang() : 'az'
  );

  useEffect(() => {
    const handler = (ev: Event) => {
      const next = (ev as CustomEvent<AppLang>).detail;
      if (isAppLang(next)) setLangState(next);
    };
    window.addEventListener(LANG_EVENT, handler);
    return () => window.removeEventListener(LANG_EVENT, handler);
  }, []);

  const setLang = (next: AppLang) => {
    setLangState(next);
    setSavedAppLang(next);
  };

  return [lang, setLang];
}

export function getLanguageOption(lang: AppLang): LanguageOption {
  return (
    SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0]
  );
}

/**
 * Strips non-digits and combines country dial code with local number into E.164 digits (no leading '+').
 * Accepts inputs with or without leading '0' or '+' (e.g. '051 557 79 79' with dial '994' -> '994515577979').
 */
export function normalizeIntlPhone(dialCode: string, localInput: string): string {
  const cleanDial = dialCode.replace(/\D/g, '');
  let local = localInput.replace(/\D/g, '');
  if (!local) return '';
  if (local.startsWith('00')) {
    local = local.slice(2);
  }
  // If user already pasted full number starting with dialCode and reasonable total length
  if (
    cleanDial &&
    local.startsWith(cleanDial) &&
    local.length >= cleanDial.length + 7
  ) {
    return local.slice(0, 15);
  }
  // Strip single domestic trunk '0' (AZ 051, TR 0555, UK 07700, EG 010, etc.)
  if (local.startsWith('0') && local.length >= 8) {
    local = local.slice(1);
  }
  const combined = `${cleanDial}${local}`.replace(/\D/g, '');
  return combined.slice(0, 15);
}

export function sanitizeStoredPhoneDigits(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '').slice(0, 15);
  return digits.length >= 6 ? digits : '';
}

export function splitIntlPhone(digits: string): {
  dialCode: string;
  localNumber: string;
} {
  const clean = digits.replace(/\D/g, '');
  if (!clean) return { dialCode: '994', localNumber: '' };
  const sorted = [...COUNTRY_DIAL_CODES].sort(
    (a, b) => b.dial.length - a.dial.length
  );
  for (const c of sorted) {
    if (clean.startsWith(c.dial) && clean.length > c.dial.length + 4) {
      return {
        dialCode: c.dial,
        localNumber: clean.slice(c.dial.length),
      };
    }
  }
  return { dialCode: '994', localNumber: clean };
}

export function formatDisplayIntlPhone(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (!clean) return '';
  const { dialCode, localNumber } = splitIntlPhone(clean);
  const grouped = localNumber.replace(/(\d{2,3})(?=\d{2})/g, '$1 ').trim();
  return `+${dialCode} ${grouped}`.trim();
}

export function buildBusinessWhatsAppUrl(
  digits: string,
  businessName?: string
): string {
  const clean = digits.replace(/\D/g, '');
  if (!clean) return '';
  const msg = businessName
    ? `Salam, ${businessName} haqqında məlumat almaq istəyirəm.`
    : 'Salam, məlumat almaq istəyirəm.';
  return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`;
}

export function normalizeBusinessLinkUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 300);
  return `https://${trimmed}`.slice(0, 300);
}

export function formatLinkPreview(rawUrl: string): string {
  const clean = rawUrl.trim();
  if (clean.length <= 42) return clean;
  return `${clean.slice(0, 39)}...`;
}
