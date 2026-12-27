import {
  EmailAuthProvider,
  isSignInWithEmailLink,
  linkWithCredential,
  reauthenticateWithCredential,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { auth } from './firebase';

export type EmailLinkIntent = 'signin' | 'link' | 'reauth';

const EMAIL_STORAGE_KEY = 'vipaura_email_for_signin';
const INTENT_STORAGE_KEY = 'vipaura_email_link_intent';

export function getSavedEmailForSignIn(): string {
  try {
    return window.localStorage.getItem(EMAIL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function getSavedEmailLinkIntent(): EmailLinkIntent {
  try {
    const raw = window.localStorage.getItem(INTENT_STORAGE_KEY);
    if (raw === 'link' || raw === 'reauth') return raw;
  } catch {
    // ignore storage errors
  }
  return 'signin';
}

export function clearSavedEmailLinkState(): void {
  try {
    window.localStorage.removeItem(EMAIL_STORAGE_KEY);
    window.localStorage.removeItem(INTENT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function extractEmailLinkIntentFromUrl(
  href: string = typeof window !== 'undefined' ? window.location.href : ''
): EmailLinkIntent {
  try {
    const url = new URL(href);
    const param = url.searchParams.get('emailLinkIntent');
    if (param === 'link' || param === 'reauth' || param === 'signin') {
      return param;
    }
  } catch {
    // ignore invalid URL
  }
  return getSavedEmailLinkIntent();
}

export function isIncomingEmailSignInLink(
  href: string = typeof window !== 'undefined' ? window.location.href : ''
): boolean {
  if (!href) return false;
  try {
    return isSignInWithEmailLink(auth, href);
  } catch {
    return false;
  }
}

export async function sendEmailSignInLink(
  email: string,
  intent: EmailLinkIntent = 'signin'
): Promise<void> {
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('Zəhmət olmasa düzgün e-poçt ünvanı daxil edin.');
  }

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://www.example.com';

  const actionCodeSettings = {
    url: `${origin}/?emailLinkIntent=${encodeURIComponent(intent)}`,
    handleCodeInApp: true,
  };

  await sendSignInLinkToEmail(auth, cleanEmail, actionCodeSettings);

  try {
    window.localStorage.setItem(EMAIL_STORAGE_KEY, cleanEmail);
    window.localStorage.setItem(INTENT_STORAGE_KEY, intent);
  } catch {
    // ignore storage errors
  }
}

function stripEmailLinkParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const paramsToClear = [
      'apiKey',
      'oobCode',
      'mode',
      'lang',
      'continueUrl',
      'emailLinkIntent',
    ];
    let changed = false;
    for (const key of paramsToClear) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      const next =
        url.pathname +
        (url.searchParams.toString() ? `?${url.searchParams.toString()}` : '') +
        url.hash;
      window.history.replaceState({}, document.title, next);
    }
  } catch {
    // ignore history errors
  }
}

export async function completeIncomingEmailLink(
  email: string,
  href: string = typeof window !== 'undefined' ? window.location.href : '',
  intentOverride?: EmailLinkIntent
): Promise<{ intent: EmailLinkIntent; credential: UserCredential }> {
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('Təsdiqləmək üçün e-poçt ünvanını daxil edin.');
  }

  const intent = intentOverride || extractEmailLinkIntentFromUrl(href);
  const emailCredential = EmailAuthProvider.credentialWithLink(cleanEmail, href);

  let result: UserCredential;
  if (intent === 'link' && auth.currentUser) {
    result = await linkWithCredential(auth.currentUser, emailCredential);
  } else if (intent === 'reauth' && auth.currentUser) {
    result = await reauthenticateWithCredential(auth.currentUser, emailCredential);
  } else {
    result = await signInWithEmailLink(auth, cleanEmail, href);
  }

  clearSavedEmailLinkState();
  stripEmailLinkParamsFromUrl();

  return { intent, credential: result };
}

export async function signOutCurrentUser(): Promise<void> {
  clearSavedEmailLinkState();
  await signOut(auth);
}
