import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  Clock,
  CreditCard,
  FileText,
  Globe,
  Link2,
  Phone,
  Save,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  BUSINESS_STRINGS,
  COUNTRY_DIAL_CODES,
  formatDisplayIntlPhone,
  getLanguageOption,
  normalizeBusinessLinkUrl,
  normalizeIntlPhone,
  splitIntlPhone,
  SUPPORTED_LANGUAGES,
  useAppLanguage,
} from '../lib/businessLocale';
import {
  updateUserBusinessContact,
  uploadMediaFile,
} from '../lib/forsajService';
import { formatRelativeTimeAz } from '../lib/validation';
import {
  formatVerificationSlaAz,
  submitBusinessVerificationRequest,
  subscribeMyBusinessVerificationRequest,
} from '../lib/verificationService';
import {
  makeKycVaultMarkerUrl,
  saveKycDocumentToVault,
} from '../lib/kycDocumentVault';
import type { BusinessVerificationRequest, UserProfile } from '../types';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import { KycDocumentImage } from './KycDocumentImage';
import { UserAvatar } from './MediaRenderer';

interface BusinessVerificationPanelProps {
  profile: UserProfile;
  userEmail: string;
  avatarUrl: string;
  displayName: string;
  username: string;
}

type BizUploadField = 'voen' | 'front' | 'back';

export const BusinessVerificationPanel: React.FC<
  BusinessVerificationPanelProps
> = ({ profile, userEmail, avatarUrl, displayName, username }) => {
  const [appLang, setAppLang] = useAppLanguage();
  const t = BUSINESS_STRINGS[appLang];
  const langMeta = getLanguageOption(appLang);

  const initialSplit = splitIntlPhone(profile.businessPhone || '');
  const [bizReq, setBizReq] = useState<BusinessVerificationRequest | null>(null);
  const [businessName, setBusinessName] = useState(profile.businessName || '');
  const [voenNumber, setVoenNumber] = useState('');
  const [ownerFullName, setOwnerFullName] = useState('');
  const [dialCode, setDialCode] = useState(
    profile.businessPhone ? initialSplit.dialCode : langMeta.defaultDialCode
  );
  const [localPhone, setLocalPhone] = useState(initialSplit.localNumber);
  const [businessLink, setBusinessLink] = useState(profile.businessLink || '');
  const [voenPhotoUrl, setVoenPhotoUrl] = useState('');
  const [ownerIdFrontUrl, setOwnerIdFrontUrl] = useState('');
  const [ownerIdBackUrl, setOwnerIdBackUrl] = useState('');
  const [uploadingField, setUploadingField] = useState<BizUploadField | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  const voenInputRef = useRef<HTMLInputElement | null>(null);
  const frontInputRef = useRef<HTMLInputElement | null>(null);
  const backInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = subscribeMyBusinessVerificationRequest(profile.uid, (req) => {
      setBizReq(req);
      if (req) {
        setBusinessName((prev) => prev || req.businessName);
        setVoenNumber((prev) => prev || req.voenNumber);
        setOwnerFullName((prev) => prev || req.ownerFullName);
        setVoenPhotoUrl((prev) => prev || req.voenPhotoUrl);
        setOwnerIdFrontUrl((prev) => prev || req.ownerIdFrontUrl);
        setOwnerIdBackUrl((prev) => prev || req.ownerIdBackUrl);
        if (req.businessPhone && !localPhone) {
          const sp = splitIntlPhone(req.businessPhone);
          setDialCode(sp.dialCode);
          setLocalPhone(sp.localNumber);
        }
        if (req.businessLink) {
          setBusinessLink((prev) => prev || req.businessLink || '');
        }
      }
    });
    return () => unsub();
  }, [profile.uid]);

  useEffect(() => {
    if (bizReq?.status !== 'pending') return;
    const timer = window.setInterval(() => setNowTickMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [bizReq?.status]);

  const handleSelectLanguage = (code: typeof appLang) => {
    setAppLang(code);
    if (!localPhone.trim()) {
      setDialCode(getLanguageOption(code).defaultDialCode);
    }
  };

  const handleUpload = async (field: BizUploadField, file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Təsdiq sənədi üçün yalnız şəkil faylı seçin.');
      return;
    }
    setErrorMsg('');
    setNoticeMsg('');
    setUploadingField(field);
    try {
      await saveKycDocumentToVault(
        'businessVerificationRequests',
        profile.uid,
        field,
        file
      );
      let persistedUrl = makeKycVaultMarkerUrl(
        'businessVerificationRequests',
        profile.uid,
        field
      );
      try {
        const res = await uploadMediaFile(file);
        if (res.mediaType === 'image' && res.url) {
          persistedUrl = res.url;
        }
      } catch {
        // Vault copy in Firestore is already saved permanently.
      }
      if (field === 'voen') setVoenPhotoUrl(persistedUrl);
      else if (field === 'front') setOwnerIdFrontUrl(persistedUrl);
      else setOwnerIdBackUrl(persistedUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Şəkil yüklənərkən xəta baş verdi.'
      );
    } finally {
      setUploadingField(null);
    }
  };

  const normalizedPhoneDigits = normalizeIntlPhone(dialCode, localPhone);
  const selectedCountry =
    COUNTRY_DIAL_CODES.find((c) => c.dial === dialCode) ||
    COUNTRY_DIAL_CODES[0];

  const handleSaveContactOnly = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    const safeLink = businessLink.trim()
      ? normalizeBusinessLinkUrl(businessLink)
      : '';
    if (localPhone.trim() && normalizedPhoneDigits.length < 6) {
      setErrorMsg('Düzgün beynəlxalq telefon/WhatsApp nömrəsi daxil edin.');
      return;
    }
    setSavingContact(true);
    try {
      await updateUserBusinessContact(profile.uid, {
        businessPhone: normalizedPhoneDigits,
        businessLink: safeLink,
        businessLang: appLang,
      });
      setBusinessLink(safeLink);
      setNoticeMsg(t.savedMsg);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Əlaqə məlumatları saxlanıla bilmədi.'
      );
    } finally {
      setSavingContact(false);
    }
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    if (businessName.trim().length < 2) {
      setErrorMsg('Biznesin rəsmi adını və ya brend adını daxil edin.');
      return;
    }
    if (voenNumber.replace(/\s+/g, '').trim().length < 4) {
      setErrorMsg('Düzgün VÖEN nömrəsi daxil edin.');
      return;
    }
    if (ownerFullName.trim().length < 2) {
      setErrorMsg('VÖEN sahibinin ad və soyadını daxil edin.');
      return;
    }
    if (!voenPhotoUrl || !ownerIdFrontUrl || !ownerIdBackUrl) {
      setErrorMsg(
        'VÖEN şəkli və VÖEN sahibinin şəxsiyyət vəsiqəsinin hər 2 tərəfini yükləyin.'
      );
      return;
    }

    const safeLink = businessLink.trim()
      ? normalizeBusinessLinkUrl(businessLink)
      : '';

    setSubmitting(true);
    try {
      await submitBusinessVerificationRequest(profile, userEmail, {
        businessName,
        voenNumber,
        ownerFullName,
        businessPhone: normalizedPhoneDigits,
        businessLink: safeLink,
        voenPhotoUrl,
        ownerIdFrontUrl,
        ownerIdBackUrl,
      });
      await updateUserBusinessContact(profile.uid, {
        businessPhone: normalizedPhoneDigits,
        businessLink: safeLink,
        businessLang: appLang,
      });
      setNoticeMsg(
        'Biznes müraciətiniz qəbul edildi! 48 saat ərzində sənədlər yoxlanılaraq Doğrulanmış Biznes nişanı aktiv ediləcək.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Biznes müraciəti göndərilə bilmədi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isApproved =
    Boolean(profile.isBusinessVerified) || bizReq?.status === 'approved';
  const activeBusinessName =
    profile.businessName || bizReq?.businessName || '';
  const approvedBy =
    profile.businessVerifiedByName ||
    bizReq?.reviewedByName ||
    bizReq?.reviewedByEmail ||
    '';

  const contactEditorBlock = (
    <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-zinc-950/70 p-4 space-y-3">
      <div className="flex items-start gap-2.5">
        <Phone className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
            {t.businessContactTitle}
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {t.businessContactHint}
          </p>
        </div>
      </div>

      {/* Country code + WhatsApp number */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          {t.whatsappLabel}
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={dialCode}
            onChange={(e) => setDialCode(e.target.value)}
            aria-label={t.countryCodeLabel}
            className="sm:w-[190px] min-h-[44px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-semibold text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-amber-500"
          >
            {COUNTRY_DIAL_CODES.map((c) => (
              <option key={`${c.iso}-${c.dial}`} value={c.dial}>
                {c.flag} +{c.dial} · {c.label}
              </option>
            ))}
          </select>
          <input
            type="tel"
            inputMode="tel"
            maxLength={22}
            value={localPhone}
            onChange={(e) => setLocalPhone(e.target.value)}
            placeholder={selectedCountry.placeholder}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-sm tabular-nums text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-amber-500"
            dir="ltr"
          />
        </div>
        {normalizedPhoneDigits.length >= 6 && (
          <div
            className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums"
            dir="ltr"
          >
            WhatsApp: {formatDisplayIntlPhone(normalizedPhoneDigits)}
          </div>
        )}
      </div>

      {/* Business Link / WhatsApp Channel */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
          <Link2 className="w-3.5 h-3.5 text-amber-500" />
          <span>{t.linkLabel}</span>
        </label>
        <input
          type="url"
          maxLength={300}
          value={businessLink}
          onChange={(e) => setBusinessLink(e.target.value)}
          placeholder={t.linkPlaceholder}
          dir="ltr"
          className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-amber-500"
        />
      </div>

      {isApproved && (
        <button
          type="button"
          onClick={() => void handleSaveContactOnly()}
          disabled={savingContact}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Save className="w-4 h-4" />
          {savingContact ? t.savingBtn : t.saveBtn}
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-5" dir={langMeta.dir}>
      {/* 6-language switcher bar */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider px-1">
          <Globe className="w-3.5 h-3.5 text-amber-500" />
          <span>{t.languageLabel} · AZ · EN · RU · TR · AR · ZH</span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {SUPPORTED_LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => handleSelectLanguage(l.code)}
              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                appLang === l.code
                  ? 'bg-amber-500 text-zinc-950'
                  : 'bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:border-amber-500/60'
              }`}
            >
              <span>{l.flag}</span>
              <span>{l.shortLabel}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Account summary header */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] dark:bg-amber-500/10 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <UserAvatar
            src={avatarUrl}
            name={displayName || profile.username}
            size="lg"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-base font-bold truncate">
                @{username || profile.username}
              </span>
              {isApproved && (
                <BusinessVerifiedBadge
                  size="md"
                  businessName={activeBusinessName}
                />
              )}
            </div>
            <div className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
              {isApproved
                ? t.verifiedBusiness
                : activeBusinessName || displayName || profile.displayName}
            </div>
          </div>
        </div>
        <div className="text-right shrink-0 space-y-1">
          <span
            className={`inline-block text-xs font-semibold px-2.5 py-1 rounded-lg ${
              isApproved
                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                : bizReq?.status === 'pending'
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : bizReq?.status === 'rejected'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            {isApproved
              ? 'Aktiv'
              : bizReq?.status === 'pending'
                ? 'Yoxlanılır'
                : bizReq?.status === 'rejected'
                  ? 'Rədd edilib'
                  : 'Təsdiqsiz'}
          </span>
          {isApproved && approvedBy && (
            <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
              {approvedBy}
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {noticeMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {isApproved ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto">
              <BusinessVerifiedBadge
                size="lg"
                businessName={activeBusinessName}
              />
            </div>
            <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              {t.verifiedBusiness}
            </div>
            {activeBusinessName && (
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                {activeBusinessName}
              </div>
            )}
            {approvedBy && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{approvedBy}</span>
              </div>
            )}
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              {t.businessBadgeSub}
            </p>
          </div>

          {contactEditorBlock}
        </div>
      ) : (
        <div className="space-y-4">
          {/* SLA & requirements notice */}
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 flex items-start gap-3">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                {t.verifiedBusiness} (VÖEN)
              </div>
              <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                Qızılı <b>Doğrulanmış Biznes</b> nişanı üçün <b>VÖEN şəhadətnaməsinin şəkli</b> və <b>VÖEN kimin adınadırsa onun şəxsiyyət vəsiqəsinin hər 2 tərəfi</b> (ön və arxa) tələb olunur. Yoxlama müddəti: 48 saat.
              </p>
              {bizReq?.status === 'pending' && (
                <div className="pt-1 font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                  Qalan vaxt:{' '}
                  {formatVerificationSlaAz(bizReq.slaDeadlineMs, nowTickMs)} ·{' '}
                  {formatRelativeTimeAz(bizReq.submittedAtMs)}
                </div>
              )}
            </div>
          </div>

          {bizReq?.status === 'rejected' && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  Əvvəlki müraciət rədd edilib
                </div>
                <div>
                  {bizReq.adminNote
                    ? `Səbəb: ${bizReq.adminNote}`
                    : 'VÖEN və sahibinin şəxsiyyət vəsiqəsi şəkillərini aydın çəkib yenidən göndərin.'}
                </div>
              </div>
            </div>
          )}

          {/* Hidden file inputs */}
          <input
            ref={voenInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              void handleUpload('voen', e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={frontInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              void handleUpload('front', e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={backInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              void handleUpload('back', e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />

          {/* Business Details Inputs */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3 bg-white dark:bg-zinc-950/60">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <Building2 className="w-4 h-4 text-amber-500" />
              <span>Biznes məlumatları</span>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Biznesin adı (rəsmi və ya brend)
              </label>
              <input
                type="text"
                maxLength={80}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Məs: Nuri Watch / Xəzər Group MMC"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  VÖEN nömrəsi
                </label>
                <input
                  type="text"
                  maxLength={20}
                  inputMode="numeric"
                  value={voenNumber}
                  onChange={(e) => setVoenNumber(e.target.value)}
                  placeholder="Məs: 1234567891"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-sm tabular-nums text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  VÖEN sahibinin Ad / Soyadı
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={ownerFullName}
                  onChange={(e) => setOwnerFullName(e.target.value)}
                  placeholder="Vəsiqədəki ad və soyad"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          {/* WhatsApp & Business Link block (also editable before approval!) */}
          {contactEditorBlock}

          {/* 1. VÖEN Certificate Photo */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3 bg-white dark:bg-zinc-950/60">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-500 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    1. VÖEN şəhadətnaməsinin şəkli
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    VÖEN nömrəsi və sahibinin adı aydın oxunmalıdır
                  </div>
                </div>
              </div>
              {voenPhotoUrl && (
                <button
                  type="button"
                  onClick={() => setVoenPhotoUrl('')}
                  aria-label="VÖEN şəklini sil"
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {voenPhotoUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 aspect-[16/10] max-h-[200px]">
                <KycDocumentImage
                  collectionName="businessVerificationRequests"
                  userId={profile.uid}
                  docKey="voen"
                  fallbackUrl={voenPhotoUrl}
                  alt="VÖEN şəhadətnaməsi"
                  className="w-full h-full object-contain"
                  autoArchiveIfLegacy
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => voenInputRef.current?.click()}
                disabled={uploadingField !== null}
                className="w-full min-h-[84px] rounded-xl border border-dashed border-amber-500/45 bg-amber-500/[0.04] hover:bg-amber-500/[0.09] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Upload className="w-5 h-5" />
                {uploadingField === 'voen'
                  ? 'Yüklənir...'
                  : 'VÖEN şəklini yüklə'}
              </button>
            )}
          </div>

          {/* 2 & 3. Owner ID Card Front & Back */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3 bg-white dark:bg-zinc-950/60">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-amber-500 shrink-0" />
              <div>
                <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  2. VÖEN sahibinin Şəxsiyyət Vəsiqəsi (2 tərəf)
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  VÖEN kimin adınadırsa, onun vəsiqəsinin ön və arxa tərəfini yükləyin
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  <span>Ön tərəf</span>
                  {ownerIdFrontUrl && (
                    <button
                      type="button"
                      onClick={() => setOwnerIdFrontUrl('')}
                      aria-label="ŞV ön tərəfini sil"
                      className="text-zinc-500 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {ownerIdFrontUrl ? (
                  <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 aspect-[16/10]">
                    <KycDocumentImage
                      collectionName="businessVerificationRequests"
                      userId={profile.uid}
                      docKey="front"
                      fallbackUrl={ownerIdFrontUrl}
                      alt="VÖEN sahibinin ŞV ön tərəf"
                      className="w-full h-full object-cover"
                      autoArchiveIfLegacy
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => frontInputRef.current?.click()}
                    disabled={uploadingField !== null}
                    className="w-full min-h-[100px] rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-amber-500/60 bg-zinc-50 dark:bg-zinc-900/60 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Upload className="w-4 h-4 text-amber-500" />
                    {uploadingField === 'front' ? 'Yüklənir...' : 'ŞV Ön tərəf'}
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  <span>Arxa tərəf</span>
                  {ownerIdBackUrl && (
                    <button
                      type="button"
                      onClick={() => setOwnerIdBackUrl('')}
                      aria-label="ŞV arxa tərəfini sil"
                      className="text-zinc-500 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {ownerIdBackUrl ? (
                  <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 aspect-[16/10]">
                    <KycDocumentImage
                      collectionName="businessVerificationRequests"
                      userId={profile.uid}
                      docKey="back"
                      fallbackUrl={ownerIdBackUrl}
                      alt="VÖEN sahibinin ŞV arxa tərəf"
                      className="w-full h-full object-cover"
                      autoArchiveIfLegacy
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => backInputRef.current?.click()}
                    disabled={uploadingField !== null}
                    className="w-full min-h-[100px] rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-amber-500/60 bg-zinc-50 dark:bg-zinc-900/60 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Upload className="w-4 h-4 text-amber-500" />
                    {uploadingField === 'back' ? 'Yüklənir...' : 'ŞV Arxa tərəf'}
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={
              submitting ||
              uploadingField !== null ||
              businessName.trim().length < 2 ||
              voenNumber.replace(/\s+/g, '').trim().length < 4 ||
              ownerFullName.trim().length < 2 ||
              !voenPhotoUrl ||
              !ownerIdFrontUrl ||
              !ownerIdBackUrl
            }
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Building2 className="w-4 h-4" />
            {submitting
              ? 'Göndərilir...'
              : bizReq?.status === 'pending'
                ? 'Biznes müraciətini yenilə (48 saat)'
                : bizReq?.status === 'rejected'
                  ? 'Yenidən Doğrulanmış Biznes üçün göndər'
                  : 'Doğrulanmış Biznes üçün göndər'}
          </button>
        </div>
      )}
    </div>
  );
};
