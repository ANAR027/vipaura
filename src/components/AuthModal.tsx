import React, { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
  type ConfirmationResult,
} from 'firebase/auth';
import {
  Calendar,
  CheckCircle2,
  Link2,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { sendEmailSignInLink } from '../lib/emailLinkAuth';
import {
  appleProvider,
  auth,
  facebookProvider,
  googleProvider,
} from '../lib/firebase';
import type { RegistrationDetails } from '../lib/forsajService';
import {
  ADMIN_TERMS_ERROR_AZ,
  BLUEPRINT_LIMITS,
  containsReservedAdminTerm,
  sanitizeUsername,
} from '../lib/validation';

interface AuthModalProps {
  registrationEnabled?: boolean;
  onClose: () => void;
  onSetRegistrationDetails: (details: RegistrationDetails) => void;
  onAuthenticated: () => Promise<boolean> | boolean | void;
}

type AuthTab = 'login' | 'register';
type MethodTab = 'phone' | 'email' | 'emailLink';

export function AuthModal({
  registrationEnabled = true,
  onClose,
  onSetRegistrationDetails,
  onAuthenticated,
}: AuthModalProps) {
  const [authTab, setAuthTab] = useState<AuthTab>(registrationEnabled ? 'register' : 'login');
  const [method, setMethod] = useState<MethodTab>('email');

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+994');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');

  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [emailVerificationSent, setEmailVerificationSent] = useState(false);
  const [emailLinkSent, setEmailLinkSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [providerNotEnabled, setProviderNotEnabled] = useState(false);

  const busyRef = useRef(false);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // ignore cleanup errors
        }
        recaptchaRef.current = null;
      }
    };
  }, []);

  const mapAuthError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/operation-not-allowed') {
      setProviderNotEnabled(true);
      return 'Bu giriş üsulu Firebase Console-da hələ aktivləşdirilməyib. Hazırda dərhal Google (Gmail) ilə daxil ola bilərsiniz.';
    }
    setProviderNotEnabled(false);
    switch (code) {
      case 'auth/email-already-in-use':
        return 'Bu e-poçt artıq qeydiyyatdan keçib. "Daxil ol" bölməsindən istifadə edin.';
      case 'auth/invalid-email':
        return 'Düzgün e-poçt ünvanı daxil edin.';
      case 'auth/weak-password':
        return 'Şifrə ən azı 8 simvoldan ibarət olmalıdır.';
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'E-poçt və ya şifrə yanlışdır.';
      case 'auth/invalid-phone-number':
        return 'Telefon nömrəsini beynəlxalq formatda daxil edin (məs: +994501234567).';
      case 'auth/invalid-verification-code':
        return 'SMS təsdiq kodu yanlışdır.';
      case 'auth/popup-blocked':
        return 'Brauzer açılan pəncərəni (popup) blokladı. Zəhmət olmasa pop-up icazəsi verib yenidən cəhd edin.';
      case 'auth/unauthorized-domain':
        return 'Bu domen Firebase Authentication icazəli domenlər siyahısında deyil.';
      case 'auth/network-request-failed':
        return 'İnternet bağlantısı xətası. Şəbəkəni yoxlayıb yenidən cəhd edin.';
      case 'auth/account-exists-with-different-credential':
        return 'Bu e-poçt artıq başqa giriş üsulu ilə qeydiyyatdan keçib. E-poçt və şifrə ilə daxil olun.';
      case 'auth/too-many-requests':
        return 'Çox sayda cəhd edildi. Bir neçə dəqiqə sonra yenidən cəhd edin.';
      case 'auth/user-disabled':
        return 'Bu hesab deaktiv edilib.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return '';
      default: {
        const msg = err instanceof Error ? err.message : '';
        if (
          msg.includes('Pending promise was never set') ||
          msg.includes('INTERNAL ASSERTION FAILED')
        ) {
          return 'Giriş pəncərəsi yarımçıq bağlandı. Zəhmət olmasa yenidən cəhd edin.';
        }
        return msg || 'Giriş zamanı xəta baş verdi.';
      }
    }
  };

  const finishAuth = async () => {
    const ok = await onAuthenticated();
    if (ok !== false) {
      onClose();
    } else {
      setError('Serverlə bağlantı qurmaq mümkün olmadı. Yenidən cəhd edin.');
    }
  };

  const isTopLevelWindow = (): boolean => {
    try {
      return window.self === window.top;
    } catch {
      return false;
    }
  };

  const handleOAuth = async (providerName: 'google' | 'facebook' | 'apple') => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setProviderNotEnabled(false);
    const provider =
      providerName === 'google'
        ? googleProvider
        : providerName === 'facebook'
          ? facebookProvider
          : appleProvider;

    try {
      await signInWithPopup(auth, provider);
      await finishAuth();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const rawMsg = err instanceof Error ? err.message : String(err);
      const isPopupRaceOrBlocked =
        code === 'auth/popup-blocked' ||
        rawMsg.includes('Pending promise was never set') ||
        rawMsg.includes('INTERNAL ASSERTION FAILED');

      if (isPopupRaceOrBlocked && isTopLevelWindow()) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr) {
          const rMsg = mapAuthError(redirectErr);
          if (rMsg) setError(rMsg);
          return;
        }
      }

      const msg = mapAuthError(err);
      if (msg) setError(msg);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    setError('');
    setProviderNotEnabled(false);

    if (authTab === 'register') {
      if (!fullName.trim() || !username.trim() || !birthDate) {
        setError('Ad və soyad, istifadəçi adı və doğum tarixini doldurun.');
        return;
      }
      if (
        containsReservedAdminTerm(fullName) ||
        containsReservedAdminTerm(username)
      ) {
        setError(ADMIN_TERMS_ERROR_AZ);
        return;
      }
      const birthYear = new Date(birthDate).getFullYear();
      const currentYear = new Date().getFullYear();
      if (Number.isNaN(birthYear) || currentYear - birthYear < 13) {
        setError('VipAura-da qeydiyyat üçün yaş həddi minimum 13 olmalıdır.');
        return;
      }
      if (password.length < 8) {
        setError('Şifrə ən azı 8 simvoldan ibarət olmalıdır.');
        return;
      }
    }

    busyRef.current = true;
    setBusy(true);
    try {
      if (authTab === 'register') {
        if (!registrationEnabled) {
          setError('Yeni qeydiyyat texniki yeniləmə səbəbilə müvəqqəti dayandırılıb.');
          return;
        }
        const cleanUser = sanitizeUsername(username);
        onSetRegistrationDetails({
          displayName: fullName.trim(),
          username: cleanUser,
          birthDate,
        });
        const cred = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        await updateProfile(cred.user, { displayName: fullName.trim() });
        await sendEmailVerification(cred.user);
        setEmailVerificationSent(true);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        await finishAuth();
      }
    } catch (err) {
      const msg = mapAuthError(err);
      if (msg) setError(msg);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleCheckEmailVerified = async () => {
    if (!auth.currentUser) return;
    setBusy(true);
    setError('');
    try {
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        await finishAuth();
      } else {
        setError('E-poçt hələ təsdiqlənməyib. Gələn qutunu (və Spam qovluğunu) yoxlayın.');
      }
    } catch (err) {
      const msg = mapAuthError(err);
      setError(msg || 'Təsdiq yoxlanılarkən xəta baş verdi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendEmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    setError('');
    setProviderNotEnabled(false);

    if (
      authTab === 'register' &&
      (containsReservedAdminTerm(fullName) ||
        containsReservedAdminTerm(username))
    ) {
      setError(ADMIN_TERMS_ERROR_AZ);
      return;
    }
    if (!email.trim()) {
      setError('Düzgün e-poçt ünvanı daxil edin.');
      return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      if (authTab === 'register' && (fullName.trim() || username.trim() || birthDate)) {
        onSetRegistrationDetails({
          displayName: fullName.trim() || undefined,
          username: username.trim() ? sanitizeUsername(username) : undefined,
          birthDate: birthDate || undefined,
        });
      }
      await sendEmailSignInLink(email.trim(), 'signin');
      setEmailLinkSent(true);
    } catch (err) {
      const msg = mapAuthError(err);
      if (msg) setError(msg);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    setError('');
    setProviderNotEnabled(false);

    if (authTab === 'register' && (!fullName.trim() || !username.trim() || !birthDate)) {
      setError('Ad və soyad, istifadəçi adı və doğum tarixini doldurun.');
      return;
    }
    if (
      authTab === 'register' &&
      (containsReservedAdminTerm(fullName) ||
        containsReservedAdminTerm(username))
    ) {
      setError(ADMIN_TERMS_ERROR_AZ);
      return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(
          auth,
          'forsaj-recaptcha-container',
          { size: 'invisible' }
        );
      }
      onSetRegistrationDetails({
        displayName: fullName.trim() || undefined,
        username: username.trim() ? sanitizeUsername(username) : undefined,
        birthDate: birthDate || undefined,
        phone: phone.trim(),
      });
      const res = await signInWithPhoneNumber(
        auth,
        phone.trim(),
        recaptchaRef.current
      );
      setConfirmation(res);
    } catch (err) {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // ignore
        }
        recaptchaRef.current = null;
      }
      const msg = mapAuthError(err);
      if (msg) setError(msg);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await confirmation.confirm(otpCode.trim());
      await finishAuth();
    } catch (err) {
      const msg = mapAuthError(err);
      if (msg) setError(msg);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/file_000000002d6482109884b11465788ecd_b8535787.png"
              alt="VipAura loqosu"
              className="w-11 h-11 rounded-xl object-cover shrink-0"
            />
            <div>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-zinc-950 dark:text-zinc-50">
                VipAura
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Şəkil və videolarını paylaşmaq üçün hesab yarat və ya daxil ol
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!busy) onClose();
            }}
            aria-label="Bağla"
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Mode Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800">
          <button
            type="button"
            onClick={() => {
              setAuthTab('register');
              setError('');
              setConfirmation(null);
              setEmailVerificationSent(false);
              setEmailLinkSent(false);
            }}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              authTab === 'register'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            Qeydiyyat
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab('login');
              setError('');
              setConfirmation(null);
              setEmailVerificationSent(false);
              setEmailLinkSent(false);
            }}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              authTab === 'login'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            Daxil ol
          </button>
        </div>

        {/* Quick OAuth Providers (Google, Facebook, Apple) */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => void handleOAuth('google')}
            disabled={busy}
            className="w-full py-2.5 px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 disabled:opacity-50 text-white dark:text-zinc-950 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Google (Gmail) ilə davam et
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleOAuth('facebook')}
              disabled={busy}
              className="py-2 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              Facebook
            </button>
            <button
              type="button"
              onClick={() => void handleOAuth('apple')}
              disabled={busy}
              className="py-2 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              Apple hesabı
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-zinc-400">
          <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
          <span>və ya</span>
          <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
        </div>

        {/* Email vs Email Link vs Phone Method Switcher */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMethod('email');
              setError('');
              setProviderNotEnabled(false);
              setConfirmation(null);
              setEmailLinkSent(false);
            }}
            className={`py-2 px-2 text-[11px] font-semibold rounded-xl border flex items-center justify-center gap-1 cursor-pointer ${
              method === 'email'
                ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/30 text-rose-600'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">E-poçt</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMethod('emailLink');
              setError('');
              setProviderNotEnabled(false);
              setConfirmation(null);
              setEmailVerificationSent(false);
            }}
            className={`py-2 px-2 text-[11px] font-semibold rounded-xl border flex items-center justify-center gap-1 cursor-pointer ${
              method === 'emailLink'
                ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/30 text-rose-600'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Linklə giriş</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMethod('phone');
              setError('');
              setProviderNotEnabled(false);
              setEmailVerificationSent(false);
              setEmailLinkSent(false);
            }}
            className={`py-2 px-2 text-[11px] font-semibold rounded-xl border flex items-center justify-center gap-1 cursor-pointer ${
              method === 'phone'
                ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/30 text-rose-600'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">SMS</span>
          </button>
        </div>

        {emailLinkSent ? (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-sm font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Giriş linki göndərildi
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              <strong>{email}</strong> ünvanına şifrəsiz giriş linki göndərildi. E-poçt qutusunu (və Spam qovluğunu) açıb linkə toxunun.
            </p>
            <button
              type="button"
              onClick={() => setEmailLinkSent(false)}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Başqa e-poçt ilə göndər
            </button>
          </div>
        ) : emailVerificationSent ? (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-sm font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Təsdiq linki göndərildi
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              <strong>{email}</strong> ünvanına təsdiq linki göndərildi. Linkə kliklədikdən sonra aşağıdakı düyməni sıxın.
            </p>
            <button
              type="button"
              onClick={() => void handleCheckEmailVerified()}
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
            >
              Təsdiqlədim, davam et
            </button>
          </div>
        ) : method === 'emailLink' ? (
          <form onSubmit={handleSendEmailLink} className="space-y-3">
            {authTab === 'register' && (
              <>
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                    placeholder="Ad və soyad (istəyə bağlı)"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.USERNAME_MAX}
                    placeholder="İstifadəçi adı"
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    aria-label="Doğum tarixi"
                    className="w-full px-3 py-2.5 text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </>
            )}
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="E-poçt ünvanı"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
              />
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Şifrə tələb olunmur — təsdiq linki e-poçtunuza göndəriləcək və eyni cihazdan klikləyib daxil ola biləcəksiniz.
            </p>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Giriş linkini göndər
            </button>
          </form>
        ) : method === 'email' ? (
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {authTab === 'register' && (
              <>
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                    placeholder="Ad və soyad"
                    required
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.USERNAME_MAX}
                    placeholder="İstifadəçi adı"
                    required
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      required
                      aria-label="Doğum tarixi"
                      className="w-full pl-9 pr-2 py-2.5 text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="E-poçt ünvanı"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={authTab === 'register' ? 8 : undefined}
                placeholder={
                  authTab === 'register' ? 'Şifrə (ən azı 8 simvol)' : 'Şifrə'
                }
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {authTab === 'register' ? 'Qeydiyyatdan keç' : 'Daxil ol'}
            </button>
          </form>
        ) : confirmation ? (
          <form onSubmit={handleVerifyOtp} className="space-y-3">
            <div className="relative">
              <ShieldCheck className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="6 rəqəmli SMS təsdiq kodu"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              Kodu təsdiqlə
            </button>
          </form>
        ) : (
          <form onSubmit={handleSendSms} className="space-y-3">
            {authTab === 'register' && (
              <>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                  placeholder="Ad və soyad"
                  required
                  className="w-full px-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.USERNAME_MAX}
                    placeholder="İstifadəçi adı"
                    required
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    required
                    aria-label="Doğum tarixi"
                    className="w-full px-3 py-2.5 text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </>
            )}

            <div className="relative">
              <Phone className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+994501234567"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 tabular-nums"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              SMS təsdiq kodu göndər
            </button>
          </form>
        )}

        <div id="forsaj-recaptcha-container" />

        {error &&
          (providerNotEnabled ? (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 leading-relaxed">
                {error}
              </p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Admin üçün: Firebase Console → Authentication → Sign-in method bölməsindən bu üsulu aktiv edin (layihə: <span className="font-mono font-semibold">fundamental-partition-xxhgq</span>).
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOAuth('google')}
                className="w-full py-2 px-3 rounded-lg bg-white text-zinc-950 hover:bg-zinc-100 disabled:opacity-50 text-xs font-bold cursor-pointer transition-colors"
              >
                Google (Gmail) ilə indi daxil ol
              </button>
            </div>
          ) : (
            <p className="text-xs font-medium text-rose-600 leading-relaxed">
              {error}
            </p>
          ))}
      </div>
    </div>
  );
}
