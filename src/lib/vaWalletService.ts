import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isTransientOfflineError,
  OperationType,
} from './firebase';
import {
  computeExpiryMsFromPlan,
  isTermExpired,
  type AdminTermPlan,
} from './adminPlans';
import { BLUEPRINT_LIMITS, clampString, sanitizeUsername } from './validation';
import {
  CUSTOM_VA_RATE_PER_AZN,
  estimateAznFromVa,
  formatAzPhoneDisplay,
  generateVaWalletCode,
  isValidVaGiftCostAmount,
  MAX_VA_TOPUP_SELLERS,
  normalizeAzWhatsAppPhone,
  normalizeVaWalletCode,
  VA_PACKAGES,
  VA_WALLET_ID_RE,
} from './vaWallet';
import { VIPAURA_ADMIN_EMAIL } from './verificationService';
import type {
  UserProfile,
  VaBalanceAdmin,
  VaFinanceLog,
  VaPackageConfig,
  VaPricingSettings,
  VaTopupSeller,
  VaTransaction,
  VaTransactionType,
  VaWallet,
} from '../types';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function toOptionalMillis(val: unknown): number | undefined {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  return undefined;
}

function mapVaWallet(id: string, d: Record<string, unknown>): VaWallet {
  return {
    uid: String(d.uid || id),
    walletId: String(d.walletId || ''),
    balance: typeof d.balance === 'number' ? Math.max(0, Math.floor(d.balance)) : 0,
    totalReceived:
      typeof d.totalReceived === 'number' ? Math.max(0, Math.floor(d.totalReceived)) : 0,
    totalSpent:
      typeof d.totalSpent === 'number' ? Math.max(0, Math.floor(d.totalSpent)) : 0,
    lastGiftEventId:
      typeof d.lastGiftEventId === 'string' ? d.lastGiftEventId : '',
    lastFinanceLogId:
      typeof d.lastFinanceLogId === 'string' ? d.lastFinanceLogId : '',
    lastTopupAtMs: toOptionalMillis(d.lastTopupAt),
    lastTopupAmount:
      typeof d.lastTopupAmount === 'number' && Number.isFinite(d.lastTopupAmount)
        ? Math.max(0, Math.floor(d.lastTopupAmount))
        : undefined,
    lastTopupAdminUid:
      typeof d.lastTopupAdminUid === 'string' && d.lastTopupAdminUid.trim()
        ? d.lastTopupAdminUid.trim()
        : undefined,
    lastTopupAdminName:
      typeof d.lastTopupAdminName === 'string' ? d.lastTopupAdminName : undefined,
    lastTopupAdminUsername:
      typeof d.lastTopupAdminUsername === 'string'
        ? d.lastTopupAdminUsername
        : undefined,
    lastDeductAtMs: toOptionalMillis(d.lastDeductAt),
    lastDeductAmount:
      typeof d.lastDeductAmount === 'number' && Number.isFinite(d.lastDeductAmount)
        ? Math.max(0, Math.floor(d.lastDeductAmount))
        : undefined,
    lastDeductAdminName:
      typeof d.lastDeductAdminName === 'string' ? d.lastDeductAdminName : undefined,
    username: String(d.username || 'istifadeci'),
    displayName: String(d.displayName || 'İstifadəçi'),
    avatarUrl: String(d.avatarUrl || ''),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapVaTransaction(id: string, d: Record<string, unknown>): VaTransaction {
  return {
    id,
    uid: String(d.uid || ''),
    walletId: String(d.walletId || ''),
    type: (d.type as VaTransactionType) || 'admin_topup',
    amount: typeof d.amount === 'number' ? Math.max(0, Math.floor(d.amount)) : 0,
    balanceAfter:
      typeof d.balanceAfter === 'number' ? Math.max(0, Math.floor(d.balanceAfter)) : 0,
    note: String(d.note || ''),
    actorUid: String(d.actorUid || ''),
    actorLabel: String(d.actorLabel || ''),
    createdAtMs: toMillis(d.createdAt),
  };
}

const walletEnsureInFlight = new Map<string, Promise<VaWallet>>();

/**
 * Ensures the signed-in user has exactly one permanent VA wallet with a unique
 * walletId (VA-XXX-YYY-ZZZ) locked forever in both vaWallets/{uid} and vaWalletCodes/{walletId}.
 */
export async function ensureUserVaWallet(profile: UserProfile): Promise<VaWallet> {
  if (!profile.uid || profile.uid.startsWith('demo_')) {
    throw new Error('Keçərsiz istifadəçi hesabı.');
  }
  const existingPromise = walletEnsureInFlight.get(profile.uid);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<VaWallet> => {
    const walletRef = doc(db, 'vaWallets', profile.uid);
    const cleanUsername = sanitizeUsername(profile.username, profile.uid);
    const cleanDisplayName = clampString(profile.displayName || cleanUsername, 60) || 'İstifadəçi';
    const cleanAvatar = clampString(profile.avatarUrl || '', 1000);

    try {
      const snap = await getDoc(walletRef);
      if (snap.exists()) {
        const mapped = mapVaWallet(snap.id, snap.data() as Record<string, unknown>);
        if (
          mapped.username !== cleanUsername ||
          mapped.displayName !== cleanDisplayName ||
          mapped.avatarUrl !== cleanAvatar
        ) {
          void updateDoc(walletRef, {
            username: cleanUsername,
            displayName: cleanDisplayName,
            avatarUrl: cleanAvatar,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return {
          ...mapped,
          username: cleanUsername,
          displayName: cleanDisplayName,
          avatarUrl: cleanAvatar,
        };
      }

      // Generate a globally unique VA-XXX-YYY-ZZZ wallet code once
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const candidateCode = generateVaWalletCode();
        const codeRef = doc(db, 'vaWalletCodes', candidateCode);
        const codeSnap = await getDoc(codeRef);
        if (codeSnap.exists()) continue;

        const batch = writeBatch(db);
        batch.set(codeRef, {
          walletId: candidateCode,
          uid: profile.uid,
          createdAt: serverTimestamp(),
        });
        batch.set(walletRef, {
          uid: profile.uid,
          walletId: candidateCode,
          balance: 0,
          totalReceived: 0,
          totalSpent: 0,
          lastGiftEventId: '',
          username: cleanUsername,
          displayName: cleanDisplayName,
          avatarUrl: cleanAvatar,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        try {
          await batch.commit();
          const now = Date.now();
          return {
            uid: profile.uid,
            walletId: candidateCode,
            balance: 0,
            totalReceived: 0,
            totalSpent: 0,
            lastGiftEventId: '',
            username: cleanUsername,
            displayName: cleanDisplayName,
            avatarUrl: cleanAvatar,
            createdAtMs: now,
            updatedAtMs: now,
          };
        } catch (err) {
          // Concurrent creation or rare code collision: re-check wallet first
          const recheck = await getDoc(walletRef);
          if (recheck.exists()) {
            return mapVaWallet(recheck.id, recheck.data() as Record<string, unknown>);
          }
          if (attempt === 11) throw err;
        }
      }

      throw new Error('VA Kaşlok İD yaradıla bilmədi. Yenidən cəhd edin.');
    } catch (error) {
      if (isTransientOfflineError(error) || !auth.currentUser) {
        throw error;
      }
      handleFirestoreError(error, OperationType.WRITE, `vaWallets/${profile.uid}`);
      throw error;
    }
  })().finally(() => {
    walletEnsureInFlight.delete(profile.uid);
  });

  walletEnsureInFlight.set(profile.uid, task);
  return task;
}

export function subscribeUserVaWallet(
  uid: string,
  onData: (wallet: VaWallet | null) => void
): () => void {
  if (!uid) {
    onData(null);
    return () => {};
  }
  const path = `vaWallets/${uid}`;
  return onSnapshot(
    doc(db, 'vaWallets', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapVaWallet(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (isTransientOfflineError(error) || !auth.currentUser) {
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeUserVaTransactions(
  uid: string,
  onData: (txs: VaTransaction[]) => void,
  maxCount = 60,
  onError?: (err: unknown) => void
): () => void {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const path = `vaWallets/${uid}/transactions`;
  const q = query(
    collection(db, 'vaWallets', uid, 'transactions'),
    where('uid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(maxCount)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => mapVaTransaction(d.id, d.data() as Record<string, unknown>))
      );
    },
    (error) => {
      if (onError) onError(error);
      if (isTransientOfflineError(error) || !auth.currentUser) {
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// FIFO queue per sender to serialize rapid gift taps cleanly
const giftSendQueue = new Map<string, Promise<unknown>>();

export async function sendLiveVaGift(params: {
  streamId: string;
  targetStreamId?: string;
  sender: UserProfile;
  hostUid: string;
  emoji: string;
  label: string;
  cost: number;
}): Promise<{ newBalance: number; eventId: string }> {
  const { streamId, targetStreamId, sender, hostUid, emoji, label, cost } = params;
  const safeCost = Math.floor(cost);
  if (!isValidVaGiftCostAmount(safeCost)) {
    throw new Error('Keçərsiz hədiyyə dəyəri.');
  }
  const safeEmoji = clampString((emoji || '').trim() || '🎁', 16) || '🎁';
  if (!sender.uid || !hostUid || sender.uid === hostUid) {
    throw new Error('Öz canlı yayımınıza ödənişli hədiyyə göndərilmir.');
  }
  const activeUser = auth.currentUser;
  if (!activeUser || activeUser.uid !== sender.uid) {
    throw new Error('Hədiyyə göndərmək üçün daxil olun.');
  }

  const prev = giftSendQueue.get(sender.uid) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const eventRef = doc(collection(db, 'vaGiftEvents'));
      const senderWalletRef = doc(db, 'vaWallets', sender.uid);
      const hostWalletRef = doc(db, 'vaWallets', hostUid);
      const senderUsername = sanitizeUsername(sender.username, sender.uid);

      try {
        const senderSnap = await getDoc(senderWalletRef);
        if (!senderSnap.exists()) {
          throw new Error('VA kaşlokunuz tapılmadı. Səhifəni yeniləyin.');
        }
        const sData = senderSnap.data() as Record<string, unknown>;
        const sBalance =
          typeof sData.balance === 'number' ? Math.floor(sData.balance) : 0;

        if (sBalance < safeCost) {
          throw new Error(`INSUFFICIENT_VA:${safeCost}:${sBalance}`);
        }

        const newSenderBalance = sBalance - safeCost;

        const batch = writeBatch(db);
        const eventPayload: Record<string, unknown> = {
          id: eventRef.id,
          streamId,
          senderUid: sender.uid,
          senderUsername,
          hostUid,
          emoji: safeEmoji,
          cost: safeCost,
          createdAt: serverTimestamp(),
        };
        if (targetStreamId && targetStreamId !== streamId) {
          eventPayload.targetStreamId = targetStreamId;
        }
        batch.set(eventRef, eventPayload);

        // Immediately debit sender and credit recipient VA balance (without cluttering VA Tarixçə)
        batch.update(senderWalletRef, {
          balance: increment(-safeCost),
          totalSpent: increment(safeCost),
          lastGiftEventId: eventRef.id,
          updatedAt: serverTimestamp(),
        });

        batch.update(hostWalletRef, {
          balance: increment(safeCost),
          totalReceived: increment(safeCost),
          lastGiftEventId: eventRef.id,
          updatedAt: serverTimestamp(),
        });

        // Atomically credit the live stream's persisted VA gift counter in the exact same batch
        const vaStreamId =
          targetStreamId && targetStreamId !== streamId ? targetStreamId : streamId;
        const vaStreamRef = doc(db, 'liveStreams', vaStreamId);
        batch.update(vaStreamRef, {
          vaGiftsTotal: increment(safeCost),
          lastGiftEventId: eventRef.id,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        return { newBalance: newSenderBalance, eventId: eventRef.id };
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('INSUFFICIENT_VA:')) {
          throw error;
        }
        const errCode =
          error && typeof error === 'object' && 'code' in error
            ? String((error as { code?: unknown }).code || '')
            : '';
        if (errCode === 'not-found') {
          throw new Error('Yayımçının VA hesabı hələ aktivləşməyib. Bir az sonra yenidən cəhd edin.');
        }
        if (isTransientOfflineError(error)) {
          throw new Error('İnternet bağlantısı yoxdur. Yenidən cəhd edin.');
        }
        handleFirestoreError(error, OperationType.WRITE, `vaGiftEvents/${eventRef.id}`);
        throw error;
      }
    });

  giftSendQueue.set(sender.uid, next);
  return next as Promise<{ newBalance: number; eventId: string }>;
}

/**
 * Head Admin: fetch all VA wallets (up to 150) for the VA top-up dashboard.
 */
export async function listAllVaWalletsForAdmin(maxCount = 150): Promise<VaWallet[]> {
  try {
    const q = query(
      collection(db, 'vaWallets'),
      orderBy('updatedAt', 'desc'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapVaWallet(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'vaWallets');
    return [];
  }
}

/**
 * Head Admin: resolve a user's VA wallet by either exact Wallet ID (VA-XXX-YYY-ZZZ) or UID.
 */
export async function lookupVaWalletForAdmin(
  rawInput: string
): Promise<VaWallet | null> {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const maybeCode = normalizeVaWalletCode(trimmed);
  if (VA_WALLET_ID_RE.test(maybeCode)) {
    const codeSnap = await getDoc(doc(db, 'vaWalletCodes', maybeCode));
    if (!codeSnap.exists()) return null;
    const ownerUid = String((codeSnap.data() as { uid?: string }).uid || '');
    if (!ownerUid) return null;
    const walletSnap = await getDoc(doc(db, 'vaWallets', ownerUid));
    if (!walletSnap.exists()) return null;
    return mapVaWallet(walletSnap.id, walletSnap.data() as Record<string, unknown>);
  }

  const directSnap = await getDoc(doc(db, 'vaWallets', trimmed));
  if (!directSnap.exists()) return null;
  return mapVaWallet(directSnap.id, directSnap.data() as Record<string, unknown>);
}

/**
 * Head Admin or Delegated VA Balance Admin: credit VA balance (recording the seller admin UID)
 * or deduct/cashout VA balance ONLY for wallets where the acting admin is the original seller.
 * Head Admin retains a fallback solely if the original delegated admin record no longer exists.
 */
export async function adjustUserVaBalanceByAdmin(params: {
  targetUid: string;
  amount: number;
  mode: 'topup' | 'deduct';
  note?: string;
  adminUid: string;
  adminLabel: string;
  adminUsername?: string;
  isHeadAdmin?: boolean;
}): Promise<VaWallet> {
  const {
    targetUid,
    amount,
    mode,
    note,
    adminUid,
    adminLabel,
    adminUsername,
    isHeadAdmin = false,
  } = params;
  const safeAmount = Math.floor(amount);
  if (!Number.isFinite(safeAmount) || safeAmount <= 0 || safeAmount > 10_000_000) {
    throw new Error('VA məbləği 1 ilə 10.000.000 arasında olmalıdır.');
  }

  const actingAsHeadAdmin =
    isHeadAdmin &&
    (auth.currentUser?.email || '').trim().toLowerCase() === VIPAURA_ADMIN_EMAIL;

  const walletRef = doc(db, 'vaWallets', targetUid);
  const vaAdminRef = doc(db, 'vaBalanceAdmins', adminUid);
  const txRef = doc(collection(db, 'vaWallets', targetUid, 'transactions'));
  const financeLogRef = doc(db, 'vaFinanceLogs', txRef.id);
  const cleanNote = clampString(
    note?.trim() ||
      (mode === 'topup'
        ? 'VA balans artırıldı'
        : 'VA nağdlaşdırıldı (balans azaldıldı)'),
    200
  );
  const cleanActorLabel = clampString(adminLabel || 'VA Admin', 80) || 'VA Admin';
  const cleanAdminUsername = clampString(
    (adminUsername || '').trim().toLowerCase().replace(/^@/, ''),
    40
  );

  try {
    const updated = await runTransaction(db, async (tx) => {
      // Read phase: all tx.get() calls before any writes
      const snap = await tx.get(walletRef);
      const vaAdminSnap = actingAsHeadAdmin ? null : await tx.get(vaAdminRef);

      if (!snap.exists()) {
        throw new Error('Bu istifadəçinin VA kaşloku hələ yaradılmayıb.');
      }
      const data = snap.data() as Record<string, unknown>;
      const mapped = mapVaWallet(snap.id, data);

      const originalSellerUid = (mapped.lastTopupAdminUid || '').trim();
      const originalSellerName = mapped.lastTopupAdminName || 'satıcı admin';

      // Head Admin fallback read ONLY when cashout targets a wallet last topped up by another admin
      const origAdminRef =
        mode === 'deduct' &&
        actingAsHeadAdmin &&
        originalSellerUid &&
        originalSellerUid !== adminUid
          ? doc(db, 'vaBalanceAdmins', originalSellerUid)
          : null;
      const origAdminSnap = origAdminRef ? await tx.get(origAdminRef) : null;

      if (mode === 'deduct') {
        if (originalSellerUid && originalSellerUid !== adminUid) {
          const sellerStillExists = Boolean(origAdminSnap && origAdminSnap.exists());
          if (!actingAsHeadAdmin || sellerStillExists) {
            throw new Error(
              `Qayda: Bu istifadəçinin VA-sını ${originalSellerName} satıb. Nağdlaşdırmanı yalnız o admin edə bilər.`
            );
          }
        } else if (!originalSellerUid && !actingAsHeadAdmin) {
          throw new Error(
            'Qayda: Nağdlaşdırmanı yalnız istifadəçiyə VA satan admin edə bilər.'
          );
        }
      }

      const nextBalance =
        mode === 'topup'
          ? mapped.balance + safeAmount
          : Math.max(0, mapped.balance - safeAmount);
      const actualDelta = Math.abs(nextBalance - mapped.balance);
      if (mode === 'deduct' && actualDelta === 0) {
        throw new Error('İstifadəçinin balansı artıq 0 VA-dır.');
      }

      const aznEstimate = estimateAznFromVa(actualDelta);

      // Enforce term expiration & sales quota for delegated finance admins
      let quotaUpdatePayload: {
        usedSalesVa: number;
        usedSalesAzn: number;
      } | null = null;
      if (!actingAsHeadAdmin) {
        if (!vaAdminSnap || !vaAdminSnap.exists()) {
          throw new Error('Maliyyə yetkiniz tapılmadı və ya ləğv edilib.');
        }
        const admData = vaAdminSnap.data() as Record<string, unknown>;
        if (admData.active === false) {
          throw new Error('Maliyyə yetkiniz deaktiv edilib.');
        }
        const expiresAtMs =
          typeof admData.expiresAtMs === 'number' ? admData.expiresAtMs : undefined;
        if (isTermExpired(expiresAtMs)) {
          throw new Error('Maliyyə yetkinizin müddəti bitib. Baş Adminlə əlaqə saxlayın.');
        }
        if (mode === 'topup') {
          const maxSalesVa =
            typeof admData.maxSalesVa === 'number' && Number.isFinite(admData.maxSalesVa)
              ? Math.max(0, Math.floor(admData.maxSalesVa))
              : 0;
          const maxSalesAzn =
            typeof admData.maxSalesAzn === 'number' && Number.isFinite(admData.maxSalesAzn)
              ? Math.max(0, admData.maxSalesAzn)
              : 0;

          if (maxSalesVa > 0) {
            const currentUsedVa =
              typeof admData.usedSalesVa === 'number' && Number.isFinite(admData.usedSalesVa)
                ? Math.max(0, Math.floor(admData.usedSalesVa))
                : 0;
            const currentUsedAzn =
              typeof admData.usedSalesAzn === 'number' && Number.isFinite(admData.usedSalesAzn)
                ? Math.max(0, admData.usedSalesAzn)
                : 0;
            const nextUsedVa = currentUsedVa + actualDelta;
            const nextUsedAzn = Math.round((currentUsedAzn + aznEstimate) * 100) / 100;
            const remainingVa = Math.max(0, maxSalesVa - currentUsedVa);
            const remainingAzn =
              maxSalesAzn > 0
                ? Math.max(0, Math.round((maxSalesAzn - currentUsedAzn) * 100) / 100)
                : Math.max(0, Math.round((remainingVa / 50) * 100) / 100);

            if (nextUsedVa > maxSalesVa || (maxSalesAzn > 0 && nextUsedAzn > maxSalesAzn)) {
              throw new Error(
                `Satış limitini aşır! Qalan limitiniz: ${remainingAzn.toLocaleString('az-AZ')} AZN (${remainingVa.toLocaleString('az-AZ')} VA).`
              );
            }

            quotaUpdatePayload = {
              usedSalesVa: nextUsedVa,
              usedSalesAzn: nextUsedAzn,
            };
          }
        }
      }

      const nextTotalReceived =
        mode === 'topup'
          ? mapped.totalReceived + actualDelta
          : mapped.totalReceived;

      const walletUpdatePayload: Record<string, unknown> = {
        balance: nextBalance,
        lastFinanceLogId: txRef.id,
        updatedAt: serverTimestamp(),
      };
      if (mode === 'topup') {
        walletUpdatePayload.totalReceived = nextTotalReceived;
        walletUpdatePayload.lastTopupAt = serverTimestamp();
        walletUpdatePayload.lastTopupAmount = actualDelta;
        walletUpdatePayload.lastTopupAdminUid = adminUid;
        walletUpdatePayload.lastTopupAdminName = cleanActorLabel;
        walletUpdatePayload.lastTopupAdminUsername = cleanAdminUsername;
      } else {
        walletUpdatePayload.lastDeductAt = serverTimestamp();
        walletUpdatePayload.lastDeductAmount = actualDelta;
        walletUpdatePayload.lastDeductAdminName = cleanActorLabel;
      }

      tx.update(walletRef, walletUpdatePayload);

      if (quotaUpdatePayload) {
        tx.update(vaAdminRef, {
          usedSalesVa: quotaUpdatePayload.usedSalesVa,
          usedSalesAzn: quotaUpdatePayload.usedSalesAzn,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(txRef, {
        id: txRef.id,
        uid: targetUid,
        walletId: mapped.walletId,
        type: mode === 'topup' ? 'admin_topup' : 'admin_deduct',
        amount: actualDelta,
        balanceAfter: nextBalance,
        note: cleanNote,
        actorUid: adminUid,
        actorLabel: cleanActorLabel,
        createdAt: serverTimestamp(),
      });

      tx.set(financeLogRef, {
        id: txRef.id,
        mode,
        amount: actualDelta,
        aznEstimate,
        adminUid,
        adminName: cleanActorLabel,
        adminUsername: cleanAdminUsername,
        targetUid,
        targetWalletId: mapped.walletId,
        targetUsername: mapped.username,
        targetDisplayName: clampString(mapped.displayName || mapped.username, 60),
        targetBalanceBefore: mapped.balance,
        targetBalanceAfter: nextBalance,
        note: cleanNote,
        settled: false,
        settledByUid: '',
        createdAt: serverTimestamp(),
      });

      const nowMs = Date.now();
      return {
        ...mapped,
        balance: nextBalance,
        totalReceived: nextTotalReceived,
        lastFinanceLogId: txRef.id,
        ...(mode === 'topup'
          ? {
              lastTopupAtMs: nowMs,
              lastTopupAmount: actualDelta,
              lastTopupAdminUid: adminUid,
              lastTopupAdminName: cleanActorLabel,
              lastTopupAdminUsername: cleanAdminUsername,
            }
          : {
              lastDeductAtMs: nowMs,
              lastDeductAmount: actualDelta,
              lastDeductAdminName: cleanActorLabel,
            }),
        updatedAtMs: nowMs,
      };
    });

    return updated;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('VA') ||
        error.message.includes('Qayda:') ||
        error.message.includes('limit') ||
        error.message.includes('müddəti') ||
        error.message.includes('Maliyyə') ||
        error.message.includes('Baş Admin'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `vaWallets/${targetUid}`);
    throw error;
  }
}

function mapVaBalanceAdmin(
  id: string,
  d: Record<string, unknown>
): VaBalanceAdmin {
  return {
    uid: String(d.uid || id),
    username: String(d.username || 'istifadeci'),
    displayName: String(d.displayName || 'İstifadəçi'),
    adminLabel: String(d.adminLabel || d.displayName || d.username || 'VA Admin'),
    avatarUrl: String(d.avatarUrl || ''),
    phone: typeof d.phone === 'string' ? d.phone : '',
    displayPhone: typeof d.displayPhone === 'string' ? d.displayPhone : '',
    active: d.active !== false,
    grantedByUid: String(d.grantedByUid || ''),
    grantedByEmail: String(d.grantedByEmail || VIPAURA_ADMIN_EMAIL),
    planId: typeof d.planId === 'string' ? d.planId : '',
    planLabel: typeof d.planLabel === 'string' ? d.planLabel : '',
    planPriceAzn:
      typeof d.planPriceAzn === 'number' && Number.isFinite(d.planPriceAzn)
        ? Math.max(0, Math.floor(d.planPriceAzn))
        : undefined,
    expiresAtMs:
      typeof d.expiresAtMs === 'number' && Number.isFinite(d.expiresAtMs)
        ? d.expiresAtMs
        : undefined,
    maxSalesAzn:
      typeof d.maxSalesAzn === 'number' && Number.isFinite(d.maxSalesAzn)
        ? Math.max(0, d.maxSalesAzn)
        : undefined,
    maxSalesVa:
      typeof d.maxSalesVa === 'number' && Number.isFinite(d.maxSalesVa)
        ? Math.max(0, Math.floor(d.maxSalesVa))
        : undefined,
    usedSalesAzn:
      typeof d.usedSalesAzn === 'number' && Number.isFinite(d.usedSalesAzn)
        ? Math.max(0, d.usedSalesAzn)
        : undefined,
    usedSalesVa:
      typeof d.usedSalesVa === 'number' && Number.isFinite(d.usedSalesVa)
        ? Math.max(0, Math.floor(d.usedSalesVa))
        : undefined,
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapVaTopupSeller(
  id: string,
  d: Record<string, unknown>
): VaTopupSeller {
  const phone = normalizeAzWhatsAppPhone(String(d.phone || ''));
  const rawDisplay = String(d.displayPhone || '');
  return {
    id: String(d.id || id),
    label: String(d.label || 'VA Satıcı'),
    phone,
    displayPhone: rawDisplay || formatAzPhoneDisplay(phone, phone),
    linkedUid: typeof d.linkedUid === 'string' ? d.linkedUid : '',
    linkedUsername: typeof d.linkedUsername === 'string' ? d.linkedUsername : '',
    avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : '',
    active: d.active !== false,
    sortOrder:
      typeof d.sortOrder === 'number' && Number.isFinite(d.sortOrder)
        ? Math.max(0, Math.min(1000, Math.floor(d.sortOrder)))
        : 100,
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapVaFinanceLog(
  id: string,
  d: Record<string, unknown>
): VaFinanceLog {
  return {
    id: String(d.id || id),
    mode: d.mode === 'deduct' ? 'deduct' : 'topup',
    amount: typeof d.amount === 'number' ? Math.max(0, Math.floor(d.amount)) : 0,
    aznEstimate: typeof d.aznEstimate === 'number' ? Math.max(0, d.aznEstimate) : 0,
    adminUid: String(d.adminUid || ''),
    adminName: String(d.adminName || 'VA Admin'),
    adminUsername: String(d.adminUsername || ''),
    targetUid: String(d.targetUid || ''),
    targetWalletId: String(d.targetWalletId || ''),
    targetUsername: String(d.targetUsername || 'istifadeci'),
    targetDisplayName: String(d.targetDisplayName || 'İstifadəçi'),
    targetBalanceBefore:
      typeof d.targetBalanceBefore === 'number'
        ? Math.max(0, Math.floor(d.targetBalanceBefore))
        : 0,
    targetBalanceAfter:
      typeof d.targetBalanceAfter === 'number'
        ? Math.max(0, Math.floor(d.targetBalanceAfter))
        : 0,
    note: String(d.note || ''),
    settled: Boolean(d.settled),
    settledByUid: String(d.settledByUid || ''),
    settledAtMs:
      d.settledAt !== undefined && d.settledAt !== null
        ? toMillis(d.settledAt)
        : undefined,
    createdAtMs: toMillis(d.createdAt),
  };
}

export function subscribeMyVaBalanceAdmin(
  uid: string,
  onData: (assignment: VaBalanceAdmin | null) => void
): () => void {
  if (!uid) {
    onData(null);
    return () => {};
  }
  const path = `vaBalanceAdmins/${uid}`;
  let expiryTimer: number | null = null;
  const clearTimer = () => {
    if (expiryTimer !== null) {
      window.clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  };
  const unsub = onSnapshot(
    doc(db, 'vaBalanceAdmins', uid),
    (snap) => {
      clearTimer();
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const mapped = mapVaBalanceAdmin(
        snap.id,
        snap.data() as Record<string, unknown>
      );
      const valid =
        mapped.active &&
        mapped.grantedByEmail.trim().toLowerCase() === VIPAURA_ADMIN_EMAIL &&
        !isTermExpired(mapped.expiresAtMs);
      onData(valid ? mapped : null);
      if (valid && mapped.expiresAtMs && mapped.expiresAtMs > 0) {
        const remaining = mapped.expiresAtMs - Date.now();
        if (remaining > 0 && remaining < 2_147_483_647) {
          expiryTimer = window.setTimeout(() => onData(null), remaining + 500);
        }
      }
    },
    (error) => {
      clearTimer();
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      onData(null);
    }
  );
  return () => {
    clearTimer();
    unsub();
  };
}

export function subscribeAllVaBalanceAdmins(
  onData: (list: VaBalanceAdmin[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'vaBalanceAdmins';
  const q = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) =>
          mapVaBalanceAdmin(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (error) => {
      if (onError) onError(error);
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function grantVaBalanceAdmin(params: {
  headAdminUid: string;
  headAdminEmail: string;
  targetProfile: UserProfile;
  customLabel?: string;
  phone?: string;
  plan?: AdminTermPlan | null;
}): Promise<void> {
  const {
    headAdminUid,
    headAdminEmail,
    targetProfile,
    customLabel,
    phone,
    plan,
  } = params;
  if (headAdminEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error('Yalnız Baş Admin (anarm303@gmail.com) VA balans yetkisi verə bilər.');
  }
  if (!targetProfile.uid || targetProfile.uid.startsWith('demo_')) {
    throw new Error('Demo profillərə VA yetkisi verilə bilməz.');
  }
  if (targetProfile.uid === headAdminUid) {
    throw new Error('Baş Admin hesabı artıq tam VA səlahiyyətinə malikdir.');
  }

  const ref = doc(db, 'vaBalanceAdmins', targetProfile.uid);
  const username = sanitizeUsername(targetProfile.username, targetProfile.uid);
  const displayName =
    clampString(
      targetProfile.displayName || username,
      BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
    ) || 'İstifadəçi';
  const adminLabel =
    clampString(
      customLabel?.trim() || displayName || `@${username}`,
      60
    ) || displayName;
  const avatarUrl = clampString(targetProfile.avatarUrl, BLUEPRINT_LIMITS.URL_MAX);
  const hasPhoneInput = phone !== undefined;
  const trimmedPhone = (phone || '').trim();
  const normalizedPhone = trimmedPhone
    ? normalizeAzWhatsAppPhone(trimmedPhone)
    : '';
  if (hasPhoneInput && trimmedPhone && !normalizedPhone) {
    throw new Error(
      'Düzgün WhatsApp nömrəsi daxil edin (məs: 994775799777 və ya 070 502 25 03).'
    );
  }
  const displayPhone = normalizedPhone
    ? formatAzPhoneDisplay(trimmedPhone, normalizedPhone)
    : '';
  const termFields: Record<string, unknown> = plan
    ? {
        planId: plan.id,
        planLabel: clampString(plan.label, 40),
        planPriceAzn: Math.max(0, Math.floor(plan.priceAzn)),
        expiresAtMs: computeExpiryMsFromPlan(plan),
        maxSalesAzn: Math.max(0, plan.maxSalesAzn),
        maxSalesVa: Math.max(0, Math.floor(plan.maxSalesVa)),
        usedSalesAzn: 0,
        usedSalesVa: 0,
      }
    : {};

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const updatePayload: Record<string, unknown> = {
        username,
        displayName,
        adminLabel,
        avatarUrl,
        active: true,
        ...termFields,
        updatedAt: serverTimestamp(),
      };
      if (hasPhoneInput) {
        updatePayload.phone = normalizedPhone;
        updatePayload.displayPhone = displayPhone;
      }
      await updateDoc(ref, updatePayload);
    } else {
      const batch = writeBatch(db);
      const createPayload: Record<string, unknown> = {
        uid: targetProfile.uid,
        username,
        displayName,
        adminLabel,
        avatarUrl,
        active: true,
        grantedByUid: headAdminUid,
        grantedByEmail: VIPAURA_ADMIN_EMAIL,
        ...termFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (normalizedPhone) {
        createPayload.phone = normalizedPhone;
        createPayload.displayPhone = displayPhone;
      }
      batch.set(ref, createPayload);
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `vaBalanceAdmins/${targetProfile.uid}`);
    throw error;
  }

  // Sync buyer redirect contact automatically when a valid phone number is provided
  if (normalizedPhone) {
    await upsertVaTopupSeller({
      headAdminEmail,
      id: `user_${targetProfile.uid}`,
      label: adminLabel,
      phoneRaw: trimmedPhone,
      linkedUid: targetProfile.uid,
      linkedUsername: username,
      avatarUrl,
      active: true,
      sortOrder: 50,
    });
  }
}

export async function revokeVaBalanceAdmin(
  headAdminUid: string,
  targetUid: string
): Promise<void> {
  if (!targetUid || targetUid === headAdminUid) {
    throw new Error('Baş Adminin VA yetkisi ləğv edilə bilməz.');
  }
  try {
    await deleteDoc(doc(db, 'vaBalanceAdmins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `vaBalanceAdmins/${targetUid}`);
    throw error;
  }
}

export function subscribeVaTopupSellers(
  onData: (sellers: VaTopupSeller[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'vaTopupSellers';
  const q = query(
    collection(db, path),
    orderBy('sortOrder', 'asc'),
    limit(MAX_VA_TOPUP_SELLERS)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) =>
          mapVaTopupSeller(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (error) => {
      if (onError) onError(error);
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      onData([]);
    }
  );
}

export async function upsertVaTopupSeller(params: {
  headAdminEmail: string;
  id?: string;
  label: string;
  phoneRaw: string;
  linkedUid?: string;
  linkedUsername?: string;
  avatarUrl?: string;
  active?: boolean;
  sortOrder?: number;
  currentCount?: number;
}): Promise<string> {
  if (params.headAdminEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error(
      'Yalnız Baş Admin (anarm303@gmail.com) VA yönləndirmə nömrələrini idarə edə bilər.'
    );
  }
  const cleanLabel = clampString(params.label.trim(), 60);
  if (!cleanLabel) {
    throw new Error('Satıcı / Admin adını daxil edin.');
  }
  const normalizedPhone = normalizeAzWhatsAppPhone(params.phoneRaw);
  if (!normalizedPhone) {
    throw new Error(
      'Düzgün WhatsApp nömrəsi daxil edin (məs: 994775799777 və ya 070 502 25 03).'
    );
  }
  const displayPhone = formatAzPhoneDisplay(params.phoneRaw, normalizedPhone);
  const sellerId =
    (params.id && params.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128)) ||
    `seller_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const ref = doc(db, 'vaTopupSellers', sellerId);
  const linkedUid = clampString((params.linkedUid || '').trim(), 128);
  const linkedUsername = clampString(
    (params.linkedUsername || '').trim().replace(/^@/, '').toLowerCase(),
    30
  );
  const avatarUrl = clampString((params.avatarUrl || '').trim(), BLUEPRINT_LIMITS.URL_MAX);
  const active = params.active !== false;
  const sortOrder =
    typeof params.sortOrder === 'number' && Number.isFinite(params.sortOrder)
      ? Math.max(0, Math.min(1000, Math.floor(params.sortOrder)))
      : 100;

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      let existingCount = params.currentCount;
      if (existingCount === undefined) {
        const allSnap = await getDocs(
          query(collection(db, 'vaTopupSellers'), limit(MAX_VA_TOPUP_SELLERS + 1))
        );
        existingCount = allSnap.size;
      }
      if (existingCount >= MAX_VA_TOPUP_SELLERS) {
        throw new Error(
          `Maksimum ${MAX_VA_TOPUP_SELLERS} yönləndirmə nömrəsi əlavə edilə bilər.`
        );
      }
      const batch = writeBatch(db);
      batch.set(ref, {
        id: sellerId,
        label: cleanLabel,
        phone: normalizedPhone,
        displayPhone,
        linkedUid,
        linkedUsername,
        avatarUrl,
        active,
        sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(ref, {
        label: cleanLabel,
        phone: normalizedPhone,
        displayPhone,
        linkedUid,
        linkedUsername,
        avatarUrl,
        active,
        sortOrder,
        updatedAt: serverTimestamp(),
      });
    }
    return sellerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `vaTopupSellers/${sellerId}`);
    throw error;
  }
}

export async function deleteVaTopupSeller(params: {
  headAdminEmail: string;
  sellerId: string;
}): Promise<void> {
  if (params.headAdminEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error(
      'Yalnız Baş Admin (anarm303@gmail.com) yönləndirmə nömrəsini silə bilər.'
    );
  }
  if (!params.sellerId) return;
  try {
    await deleteDoc(doc(db, 'vaTopupSellers', params.sellerId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `vaTopupSellers/${params.sellerId}`
    );
    throw error;
  }
}

export function subscribeVaFinanceLogs(
  onData: (logs: VaFinanceLog[]) => void,
  maxCount = 250,
  onError?: (err: unknown) => void
): () => void {
  const path = 'vaFinanceLogs';
  const q = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(maxCount)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) =>
          mapVaFinanceLog(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (error) => {
      if (onError) onError(error);
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function setVaFinanceLogSettled(
  logId: string,
  settled: boolean,
  headAdminUid: string
): Promise<void> {
  const path = `vaFinanceLogs/${logId}`;
  try {
    await updateDoc(doc(db, 'vaFinanceLogs', logId), {
      settled,
      settledByUid: settled ? headAdminUid : '',
      settledAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function setManyVaFinanceLogsSettled(
  logIds: string[],
  settled: boolean,
  headAdminUid: string
): Promise<void> {
  const uniqueIds = Array.from(new Set(logIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  try {
    for (let i = 0; i < uniqueIds.length; i += 400) {
      const chunk = uniqueIds.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.update(doc(db, 'vaFinanceLogs', id), {
          settled,
          settledByUid: settled ? headAdminUid : '',
          settledAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vaFinanceLogs');
    throw error;
  }
}

function mapVaPackageConfig(
  id: string,
  d: Record<string, unknown>
): VaPackageConfig {
  return {
    id: String(d.id || id),
    coins:
      typeof d.coins === 'number' && Number.isFinite(d.coins)
        ? Math.max(1, Math.floor(d.coins))
        : 50,
    priceAzn:
      typeof d.priceAzn === 'number' && Number.isFinite(d.priceAzn)
        ? Math.max(0.01, Math.round(d.priceAzn * 100) / 100)
        : 1,
    bonusCoins:
      typeof d.bonusCoins === 'number' && Number.isFinite(d.bonusCoins)
        ? Math.max(0, Math.floor(d.bonusCoins))
        : 0,
    popular: Boolean(d.popular),
    active: d.active !== false,
    sortOrder:
      typeof d.sortOrder === 'number' && Number.isFinite(d.sortOrder)
        ? Math.max(0, Math.min(1000, Math.floor(d.sortOrder)))
        : 100,
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapVaPricingSettings(
  id: string,
  d: Record<string, unknown>
): VaPricingSettings {
  return {
    id: String(d.id || id),
    customRateVaPerAzn:
      typeof d.customRateVaPerAzn === 'number' &&
      Number.isFinite(d.customRateVaPerAzn)
        ? Math.max(1, Math.min(100_000, Math.floor(d.customRateVaPerAzn)))
        : CUSTOM_VA_RATE_PER_AZN,
    updatedByUid: String(d.updatedByUid || ''),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

export function subscribeVaPackages(
  onData: (packages: VaPackageConfig[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'vaPackages';
  const q = query(collection(db, path), orderBy('sortOrder', 'asc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) =>
          mapVaPackageConfig(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (error) => {
      if (onError) onError(error);
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      onData([]);
    }
  );
}

export function subscribeVaPricingSettings(
  onData: (settings: VaPricingSettings | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'vaSettings/default';
  return onSnapshot(
    doc(db, 'vaSettings', 'default'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapVaPricingSettings(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) onError(error);
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      onData(null);
    }
  );
}

export async function upsertVaPackage(params: {
  headAdminEmail: string;
  id?: string;
  coins: number;
  priceAzn: number;
  bonusCoins?: number;
  popular?: boolean;
  active?: boolean;
  sortOrder?: number;
}): Promise<string> {
  if (params.headAdminEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error(
      'Yalnız Baş Admin (anarm303@gmail.com) VA qiymətlərini dəyişə bilər.'
    );
  }
  const safeCoins = Math.floor(params.coins);
  if (!Number.isFinite(safeCoins) || safeCoins < 1 || safeCoins > 10_000_000) {
    throw new Error('VA sayı 1 ilə 10.000.000 arasında olmalıdır.');
  }
  const safePrice = Math.round(Number(params.priceAzn) * 100) / 100;
  if (!Number.isFinite(safePrice) || safePrice < 0.01 || safePrice > 1_000_000) {
    throw new Error('Qiymət 0.01 ilə 1.000.000 AZN arasında olmalıdır.');
  }
  const safeBonus = Math.max(
    0,
    Math.min(10_000_000, Math.floor(Number(params.bonusCoins) || 0))
  );
  const safeOrder = Math.max(
    0,
    Math.min(1000, Math.floor(Number(params.sortOrder) || 100))
  );
  const packageId =
    (params.id &&
      params.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128)) ||
    `va_${safeCoins}_${Date.now().toString(36)}`;
  const ref = doc(db, 'vaPackages', packageId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        coins: safeCoins,
        priceAzn: safePrice,
        bonusCoins: safeBonus,
        popular: Boolean(params.popular),
        active: params.active !== false,
        sortOrder: safeOrder,
        updatedAt: serverTimestamp(),
      });
    } else {
      const batch = writeBatch(db);
      batch.set(ref, {
        id: packageId,
        coins: safeCoins,
        priceAzn: safePrice,
        bonusCoins: safeBonus,
        popular: Boolean(params.popular),
        active: params.active !== false,
        sortOrder: safeOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }
    return packageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `vaPackages/${packageId}`);
    throw error;
  }
}

export async function deleteVaPackage(params: {
  headAdminEmail: string;
  packageId: string;
}): Promise<void> {
  if (params.headAdminEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error(
      'Yalnız Baş Admin (anarm303@gmail.com) VA paketini silə bilər.'
    );
  }
  if (!params.packageId) return;
  try {
    await deleteDoc(doc(db, 'vaPackages', params.packageId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `vaPackages/${params.packageId}`
    );
    throw error;
  }
}

export async function seedDefaultVaPackages(params: {
  headAdminUid: string;
  headAdminEmail: string;
}): Promise<void> {
  if (params.headAdminEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error(
      'Yalnız Baş Admin (anarm303@gmail.com) standart qiymətləri yükləyə bilər.'
    );
  }
  try {
    const batch = writeBatch(db);
    for (let i = 0; i < VA_PACKAGES.length; i += 1) {
      const pkg = VA_PACKAGES[i];
      const ref = doc(db, 'vaPackages', pkg.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        batch.update(ref, {
          coins: pkg.coins,
          priceAzn: pkg.priceAzn,
          bonusCoins: pkg.bonusCoins || 0,
          popular: Boolean(pkg.popular),
          active: true,
          sortOrder: (i + 1) * 10,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          id: pkg.id,
          coins: pkg.coins,
          priceAzn: pkg.priceAzn,
          bonusCoins: pkg.bonusCoins || 0,
          popular: Boolean(pkg.popular),
          active: true,
          sortOrder: (i + 1) * 10,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    const settingsRef = doc(db, 'vaSettings', 'default');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists()) {
      batch.update(settingsRef, {
        customRateVaPerAzn: CUSTOM_VA_RATE_PER_AZN,
        updatedByUid: params.headAdminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(settingsRef, {
        id: 'default',
        customRateVaPerAzn: CUSTOM_VA_RATE_PER_AZN,
        updatedByUid: params.headAdminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vaPackages');
    throw error;
  }
}

export async function updateVaCustomRate(params: {
  headAdminUid: string;
  headAdminEmail: string;
  customRateVaPerAzn: number;
}): Promise<void> {
  if (params.headAdminEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error(
      'Yalnız Baş Admin (anarm303@gmail.com) VA məzənnəsini dəyişə bilər.'
    );
  }
  const safeRate = Math.floor(params.customRateVaPerAzn);
  if (!Number.isFinite(safeRate) || safeRate < 1 || safeRate > 100_000) {
    throw new Error('1 AZN üçün VA sayı 1 ilə 100.000 arasında olmalıdır.');
  }
  const ref = doc(db, 'vaSettings', 'default');
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        customRateVaPerAzn: safeRate,
        updatedByUid: params.headAdminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      const batch = writeBatch(db);
      batch.set(ref, {
        id: 'default',
        customRateVaPerAzn: safeRate,
        updatedByUid: params.headAdminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vaSettings/default');
    throw error;
  }
}
