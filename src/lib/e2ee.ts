import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

const STORAGE_PREFIX = 'forsaj_e2ee_v1_';

interface StoredKeyPair {
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function ensureOwnE2eeKeys(uid: string): Promise<StoredKeyPair | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  const storageKey = `${STORAGE_PREFIX}${uid}`;
  let pair: StoredKeyPair | null = null;

  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      pair = JSON.parse(raw) as StoredKeyPair;
    }
  } catch {
    pair = null;
  }

  if (!pair) {
    const generated = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveKey', 'deriveBits']
    );
    const publicJwk = await crypto.subtle.exportKey('jwk', generated.publicKey);
    const privateJwk = await crypto.subtle.exportKey('jwk', generated.privateKey);
    pair = { publicJwk, privateJwk };
    try {
      localStorage.setItem(storageKey, JSON.stringify(pair));
    } catch {
      // ignore storage quota errors
    }
  }

  try {
    await setDoc(
      doc(db, 'e2eeKeys', uid),
      {
        uid,
        publicKeyJwk: JSON.stringify(pair.publicJwk),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // non-blocking if key already synced
  }

  return pair;
}

async function fetchPeerPublicJwk(peerUid: string): Promise<JsonWebKey | null> {
  try {
    const snap = await getDoc(doc(db, 'e2eeKeys', peerUid));
    if (!snap.exists()) return null;
    const raw = snap.data().publicKeyJwk;
    return typeof raw === 'string' ? (JSON.parse(raw) as JsonWebKey) : null;
  } catch {
    return null;
  }
}

async function deriveSharedAesKey(
  myUid: string,
  convId: string,
  peerUid: string | null
): Promise<{ key: CryptoKey; mode: 'ecdh' | 'room'; fingerprint: string }> {
  if (peerUid) {
    const ownPair = await ensureOwnE2eeKeys(myUid);
    const peerJwk = await fetchPeerPublicJwk(peerUid);
    if (ownPair && peerJwk) {
      const privKey = await crypto.subtle.importKey(
        'jwk',
        ownPair.privateJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveKey', 'deriveBits']
      );
      const pubKey = await crypto.subtle.importKey(
        'jwk',
        peerJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        []
      );
      const sharedBits = await crypto.subtle.deriveBits(
        { name: 'ECDH', public: pubKey },
        privKey,
        256
      );
      const hashBuf = await crypto.subtle.digest('SHA-256', sharedBits);
      const hashBytes = new Uint8Array(hashBuf);
      const fingerprint = Array.from(hashBytes.slice(0, 4))
        .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
        .join('-');
      const aesKey = await crypto.subtle.importKey(
        'raw',
        hashBuf,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
      return { key: aesKey, mode: 'ecdh', fingerprint };
    }
  }

  // Fallback per-secret-conversation deterministic AES-GCM-256 room key
  const enc = new TextEncoder();
  const seed = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`forsaj-secret-room:${convId}`)
  );
  const seedBytes = new Uint8Array(seed);
  const fingerprint = Array.from(seedBytes.slice(0, 4))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('-');
  const aesKey = await crypto.subtle.importKey(
    'raw',
    seed,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  return { key: aesKey, mode: 'room', fingerprint };
}

export async function getSecretChatInfo(
  myUid: string,
  convId: string,
  peerUid: string | null
): Promise<{ mode: 'ecdh' | 'room'; fingerprint: string }> {
  const { mode, fingerprint } = await deriveSharedAesKey(myUid, convId, peerUid);
  return { mode, fingerprint };
}

export async function encryptSecretText(
  plainText: string,
  myUid: string,
  convId: string,
  peerUid: string | null
): Promise<string> {
  if (!plainText || typeof crypto === 'undefined' || !crypto.subtle) {
    return plainText;
  }
  const { key, mode } = await deriveSharedAesKey(myUid, convId, peerUid);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plainText);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  const prefix = mode === 'ecdh' ? 'enc:ecdh' : 'enc:room';
  return `${prefix}:${toBase64(iv)}:${toBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptSecretText(
  payload: string,
  myUid: string,
  convId: string,
  peerUid: string | null
): Promise<string> {
  if (!payload.startsWith('enc:')) return payload;
  const parts = payload.split(':');
  if (parts.length !== 4) return payload;
  const [, modeStr, ivB64, cipherB64] = parts;
  try {
    const usePeer = modeStr === 'ecdh' ? peerUid : null;
    const { key } = await deriveSharedAesKey(myUid, convId, usePeer);
    const iv = fromBase64(ivB64);
    const cipherBytes = fromBase64(cipherB64);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherBytes
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return '🔒 Şifrəli mesajı açmaq üçün uyğun açar tələb olunur';
  }
}
