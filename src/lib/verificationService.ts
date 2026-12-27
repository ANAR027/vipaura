import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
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
import type {
  AdminAssignment,
  BusinessVerificationRequest,
  UserProfile,
  VerificationRequest,
  VerificationRequestStatus,
} from '../types';

export const VIPAURA_ADMIN_EMAIL = 'anarm303@gmail.com';
export const VERIFICATION_SLA_MS = 48 * 60 * 60 * 1000;

export function isVipAuraHeadAdmin(
  email?: string | null,
  emailVerified?: boolean | null
): boolean {
  if (!emailVerified || !email) return false;
  return email.trim().toLowerCase() === VIPAURA_ADMIN_EMAIL;
}

export const isVipAuraAdmin = isVipAuraHeadAdmin;

export function formatVerificationSlaAz(
  deadlineMs: number,
  nowMs = Date.now()
): string {
  const diff = deadlineMs - nowMs;
  if (diff <= 0) {
    return '48 saatlıq müddət tamamlanıb';
  }
  const totalMinutes = Math.ceil(diff / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours} saat ${minutes} dəq qalıb`;
  }
  return `${minutes} dəqiqə qalıb`;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapVerificationDoc(
  id: string,
  d: Record<string, unknown>
): VerificationRequest {
  const statusRaw = String(d.status || 'pending');
  const status: VerificationRequestStatus =
    statusRaw === 'approved' || statusRaw === 'rejected'
      ? statusRaw
      : 'pending';
  return {
    uid: String(d.uid || id),
    username: String(d.username || 'istifadeci'),
    displayName: String(d.displayName || 'İstifadəçi'),
    avatarUrl: String(d.avatarUrl || ''),
    email: String(d.email || ''),
    idFrontUrl: String(d.idFrontUrl || ''),
    idBackUrl: String(d.idBackUrl || ''),
    selfieUrl: String(d.selfieUrl || ''),
    status,
    adminNote: String(d.adminNote || ''),
    reviewedByEmail: String(d.reviewedByEmail || ''),
    reviewedByName: typeof d.reviewedByName === 'string' ? d.reviewedByName : '',
    slaDeadlineMs:
      typeof d.slaDeadlineMs === 'number' && d.slaDeadlineMs > 0
        ? d.slaDeadlineMs
        : Date.now() + VERIFICATION_SLA_MS,
    submittedAtMs: toMillis(d.submittedAt),
    reviewedAtMs:
      d.reviewedAt !== undefined && d.reviewedAt !== null
        ? toMillis(d.reviewedAt)
        : undefined,
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function mapAdminAssignmentDoc(
  id: string,
  d: Record<string, unknown>
): AdminAssignment {
  return {
    uid: String(d.uid || id),
    username: String(d.username || 'istifadeci'),
    displayName: String(d.displayName || 'İstifadəçi'),
    avatarUrl: String(d.avatarUrl || ''),
    role: 'admin',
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
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

export function subscribeMyAdminAssignment(
  uid: string,
  onData: (isDelegatedAdmin: boolean) => void
): () => void {
  if (!uid) {
    onData(false);
    return () => {};
  }
  const path = `admins/${uid}`;
  const ref = doc(db, 'admins', uid);
  let expiryTimer: number | null = null;
  const clearTimer = () => {
    if (expiryTimer !== null) {
      window.clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  };
  const unsub = onSnapshot(
    ref,
    (snap) => {
      clearTimer();
      if (!snap.exists()) {
        onData(false);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const expiresAtMs =
        typeof data?.expiresAtMs === 'number' && Number.isFinite(data.expiresAtMs)
          ? data.expiresAtMs
          : undefined;
      const valid =
        data?.role === 'admin' &&
        String(data?.grantedByEmail || '').trim().toLowerCase() ===
          VIPAURA_ADMIN_EMAIL &&
        !isTermExpired(expiresAtMs);
      onData(valid);
      if (valid && expiresAtMs && expiresAtMs > 0) {
        const remaining = expiresAtMs - Date.now();
        if (remaining > 0 && remaining < 2_147_483_647) {
          expiryTimer = window.setTimeout(() => onData(false), remaining + 500);
        }
      }
    },
    (error) => {
      clearTimer();
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      onData(false);
    }
  );
  return () => {
    clearTimer();
    unsub();
  };
}

export function subscribeAllAdminAssignments(
  onData: (admins: AdminAssignment[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'admins';
  const q = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapAdminAssignmentDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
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

export async function grantDelegatedAdmin(
  headAdminUid: string,
  headAdminEmail: string,
  targetProfile: UserProfile,
  headAdminName = '',
  plan?: AdminTermPlan | null
): Promise<void> {
  if (headAdminEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error('Yalnız Rəhbər admin yeni admin təyin edə bilər.');
  }
  if (!targetProfile.uid || targetProfile.uid.startsWith('demo_')) {
    throw new Error('Demo profillərə adminlik verilə bilməz.');
  }
  if (targetProfile.uid === headAdminUid) {
    throw new Error('Rəhbər admin hesabı artıq əsas admindir.');
  }

  const path = `admins/${targetProfile.uid}`;
  const ref = doc(db, 'admins', targetProfile.uid);
  const userRef = doc(db, 'users', targetProfile.uid);
  const username = sanitizeUsername(targetProfile.username, targetProfile.uid);
  const displayName =
    clampString(
      targetProfile.displayName || targetProfile.username,
      BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
    ) || 'İstifadəçi';
  const avatarUrl = clampString(
    targetProfile.avatarUrl,
    BLUEPRINT_LIMITS.URL_MAX
  );
  const safeHeadAdminName =
    clampString(headAdminName || headAdminEmail || VIPAURA_ADMIN_EMAIL, 80) ||
    VIPAURA_ADMIN_EMAIL;

  const termFields: Record<string, unknown> = plan
    ? {
        planId: plan.id,
        planLabel: clampString(plan.label, 40),
        planPriceAzn: Math.max(0, Math.floor(plan.priceAzn)),
        expiresAtMs: computeExpiryMsFromPlan(plan),
      }
    : {};

  try {
    const existing = await getDoc(ref);
    const batch = writeBatch(db);
    if (existing.exists()) {
      batch.update(ref, {
        username,
        displayName,
        avatarUrl,
        ...termFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        uid: targetProfile.uid,
        username,
        displayName,
        avatarUrl,
        role: 'admin',
        grantedByUid: headAdminUid,
        grantedByEmail: VIPAURA_ADMIN_EMAIL,
        ...termFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(userRef, {
      isVerifiedBadge: true,
      verifiedByName: safeHeadAdminName,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeDelegatedAdmin(
  headAdminUid: string,
  targetUid: string
): Promise<void> {
  if (!targetUid || targetUid === headAdminUid) {
    throw new Error('Rəhbər adminin səlahiyyəti ləğv edilə bilməz.');
  }
  const path = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMyVerificationRequest(
  uid: string,
  onData: (request: VerificationRequest | null) => void
): () => void {
  if (!uid) {
    onData(null);
    return () => {};
  }
  const path = `verificationRequests/${uid}`;
  const ref = doc(db, 'verificationRequests', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapVerificationDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function submitVerificationRequest(
  profile: UserProfile,
  email: string,
  payload: {
    idFrontUrl: string;
    idBackUrl: string;
    selfieUrl: string;
  }
): Promise<void> {
  const path = `verificationRequests/${profile.uid}`;
  const ref = doc(db, 'verificationRequests', profile.uid);

  const idFrontUrl = clampString(payload.idFrontUrl, BLUEPRINT_LIMITS.URL_MAX);
  const idBackUrl = clampString(payload.idBackUrl, BLUEPRINT_LIMITS.URL_MAX);
  const selfieUrl = clampString(payload.selfieUrl, BLUEPRINT_LIMITS.URL_MAX);

  if (!idFrontUrl || !idBackUrl || !selfieUrl) {
    throw new Error(
      'Şəxsiyyət vəsiqəsinin ön, arxa tərəfini və selfi şəklini əlavə edin.'
    );
  }

  try {
    const existingSnap = await getDoc(ref);
    const baseData = {
      uid: profile.uid,
      username: sanitizeUsername(profile.username, profile.uid),
      displayName:
        clampString(
          profile.displayName || profile.username,
          BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
        ) || 'İstifadəçi',
      avatarUrl: clampString(profile.avatarUrl, BLUEPRINT_LIMITS.URL_MAX),
      email: clampString(email, 160),
      idFrontUrl,
      idBackUrl,
      selfieUrl,
      status: 'pending' as const,
      adminNote: '',
      reviewedByEmail: '',
      reviewedByName: '',
      slaDeadlineMs: Math.round(Date.now() + VERIFICATION_SLA_MS),
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData?.status === 'approved') {
        throw new Error('Hesabınız artıq Mavi tik ilə təsdiqlənib.');
      }
      await updateDoc(ref, baseData);
    } else {
      await setDoc(ref, baseData);
    }
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Mavi tik') ||
        error.message.includes('Şəxsiyyət vəsiqəsinin'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllVerificationRequests(
  onData: (requests: VerificationRequest[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'verificationRequests';
  const q = query(
    collection(db, path),
    orderBy('submittedAt', 'desc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapVerificationDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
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

export async function reviewVerificationRequest(
  targetUid: string,
  decision: 'approved' | 'rejected',
  adminNote = '',
  reviewerIdentifier = VIPAURA_ADMIN_EMAIL,
  reviewerName = ''
): Promise<void> {
  const path = `verificationRequests/${targetUid}`;
  const safeReviewerEmail =
    clampString(reviewerIdentifier || VIPAURA_ADMIN_EMAIL, 160) ||
    VIPAURA_ADMIN_EMAIL;
  const safeReviewerName =
    clampString(reviewerName || safeReviewerEmail, 80) || safeReviewerEmail;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'verificationRequests', targetUid), {
      status: decision,
      adminNote: clampString(adminNote, 300),
      reviewedByEmail: safeReviewerEmail,
      reviewedByName: safeReviewerName,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', targetUid), {
      isVerifiedBadge: decision === 'approved',
      verifiedByName: decision === 'approved' ? safeReviewerName : '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setAdminUserVerifiedBadge(
  targetUid: string,
  verified: boolean,
  reviewerName = '',
  actorEmail = ''
): Promise<void> {
  if (actorEmail && actorEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error(
      'Sorğusuz mavi tik yalnız Rəhbər admin tərəfindən verilə bilər.'
    );
  }
  if (!targetUid || targetUid.startsWith('demo_')) {
    throw new Error('Demo profillərə mavi tik verilə bilməz.');
  }
  const path = `users/${targetUid}`;
  const safeReviewerName = verified
    ? clampString(reviewerName || VIPAURA_ADMIN_EMAIL, 80) ||
      VIPAURA_ADMIN_EMAIL
    : '';
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isVerifiedBadge: Boolean(verified),
      verifiedByName: safeReviewerName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export const HEAD_ADMIN_MIN_FOLLOWERS = 1_000_000;

export async function setHeadAdminFollowersCount(
  targetUid: string,
  followersCount: number
): Promise<number | null> {
  if (!targetUid || targetUid.startsWith('demo_')) return null;
  const safeCount = Math.max(0, Math.min(100_000_000, Math.floor(followersCount)));
  const userRef = doc(db, 'users', targetUid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;
    const liveCountRaw = snap.data()?.followersCount;
    const liveCount =
      typeof liveCountRaw === 'number' && Number.isFinite(liveCountRaw)
        ? Math.floor(liveCountRaw)
        : 0;
    if (liveCount >= safeCount) {
      return liveCount;
    }
    await updateDoc(userRef, {
      followersCount: safeCount,
      updatedAt: serverTimestamp(),
    });
    return safeCount;
  } catch (error) {
    try {
      const recheck = await getDoc(userRef);
      if (recheck.exists()) {
        const recheckRaw = recheck.data()?.followersCount;
        const recheckCount =
          typeof recheckRaw === 'number' && Number.isFinite(recheckRaw)
            ? Math.floor(recheckRaw)
            : 0;
        if (recheckCount >= safeCount) {
          return recheckCount;
        }
      }
    } catch {
      // ignore recheck error
    }
    console.warn('Head admin izləyici sayı sinxronizasiyası alınmadı:', error);
    return null;
  }
}

function mapBusinessVerificationDoc(
  id: string,
  d: Record<string, unknown>
): BusinessVerificationRequest {
  const statusRaw = String(d.status || 'pending');
  const status: VerificationRequestStatus =
    statusRaw === 'approved' || statusRaw === 'rejected'
      ? statusRaw
      : 'pending';
  return {
    uid: String(d.uid || id),
    username: String(d.username || 'istifadeci'),
    displayName: String(d.displayName || 'İstifadəçi'),
    avatarUrl: String(d.avatarUrl || ''),
    email: String(d.email || ''),
    businessName: String(d.businessName || ''),
    voenNumber: String(d.voenNumber || ''),
    ownerFullName: String(d.ownerFullName || ''),
    businessPhone: typeof d.businessPhone === 'string' ? d.businessPhone : '',
    businessLink: typeof d.businessLink === 'string' ? d.businessLink : '',
    voenPhotoUrl: String(d.voenPhotoUrl || ''),
    ownerIdFrontUrl: String(d.ownerIdFrontUrl || ''),
    ownerIdBackUrl: String(d.ownerIdBackUrl || ''),
    status,
    adminNote: String(d.adminNote || ''),
    reviewedByEmail: String(d.reviewedByEmail || ''),
    reviewedByName: typeof d.reviewedByName === 'string' ? d.reviewedByName : '',
    slaDeadlineMs:
      typeof d.slaDeadlineMs === 'number' && d.slaDeadlineMs > 0
        ? d.slaDeadlineMs
        : Date.now() + VERIFICATION_SLA_MS,
    submittedAtMs: toMillis(d.submittedAt),
    reviewedAtMs:
      d.reviewedAt !== undefined && d.reviewedAt !== null
        ? toMillis(d.reviewedAt)
        : undefined,
    updatedAtMs: toMillis(d.updatedAt),
  };
}

export function subscribeMyBusinessVerificationRequest(
  uid: string,
  onData: (request: BusinessVerificationRequest | null) => void
): () => void {
  if (!uid) {
    onData(null);
    return () => {};
  }
  const path = `businessVerificationRequests/${uid}`;
  const ref = doc(db, 'businessVerificationRequests', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(
        mapBusinessVerificationDoc(snap.id, snap.data() as Record<string, unknown>)
      );
    },
    (error) => {
      if (isTransientOfflineError(error)) {
        console.warn(`Firestore listener offline (${path}):`, error);
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function submitBusinessVerificationRequest(
  profile: UserProfile,
  email: string,
  payload: {
    businessName: string;
    voenNumber: string;
    ownerFullName: string;
    businessPhone?: string;
    businessLink?: string;
    voenPhotoUrl: string;
    ownerIdFrontUrl: string;
    ownerIdBackUrl: string;
  }
): Promise<void> {
  const path = `businessVerificationRequests/${profile.uid}`;
  const ref = doc(db, 'businessVerificationRequests', profile.uid);

  const businessName = clampString(payload.businessName.trim(), 80);
  const voenNumber = clampString(
    payload.voenNumber.replace(/\s+/g, '').trim(),
    20
  );
  const ownerFullName = clampString(payload.ownerFullName.trim(), 80);
  const rawPhoneDigits = (payload.businessPhone || '').replace(/\D/g, '').slice(0, 15);
  const businessPhone = rawPhoneDigits.length >= 6 ? rawPhoneDigits : '';
  const businessLink = clampString((payload.businessLink || '').trim(), 300);
  const voenPhotoUrl = clampString(payload.voenPhotoUrl, BLUEPRINT_LIMITS.URL_MAX);
  const ownerIdFrontUrl = clampString(
    payload.ownerIdFrontUrl,
    BLUEPRINT_LIMITS.URL_MAX
  );
  const ownerIdBackUrl = clampString(
    payload.ownerIdBackUrl,
    BLUEPRINT_LIMITS.URL_MAX
  );

  if (businessName.length < 2) {
    throw new Error('Biznesin adını daxil edin (ən azı 2 simvol).');
  }
  if (voenNumber.length < 4) {
    throw new Error('Düzgün VÖEN nömrəsi daxil edin.');
  }
  if (ownerFullName.length < 2) {
    throw new Error('VÖEN sahibinin ad və soyadını daxil edin.');
  }
  if (!voenPhotoUrl || !ownerIdFrontUrl || !ownerIdBackUrl) {
    throw new Error(
      'VÖEN şəkli və VÖEN sahibinin şəxsiyyət vəsiqəsinin hər 2 tərəfini əlavə edin.'
    );
  }

  try {
    const existingSnap = await getDoc(ref);
    const baseData = {
      uid: profile.uid,
      username: sanitizeUsername(profile.username, profile.uid),
      displayName:
        clampString(
          profile.displayName || profile.username,
          BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
        ) || 'İstifadəçi',
      avatarUrl: clampString(profile.avatarUrl, BLUEPRINT_LIMITS.URL_MAX),
      email: clampString(email, 160),
      businessName,
      voenNumber,
      ownerFullName,
      businessPhone,
      businessLink,
      voenPhotoUrl,
      ownerIdFrontUrl,
      ownerIdBackUrl,
      status: 'pending' as const,
      adminNote: '',
      reviewedByEmail: '',
      reviewedByName: '',
      slaDeadlineMs: Math.round(Date.now() + VERIFICATION_SLA_MS),
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData?.status === 'approved') {
        throw new Error('Hesabınız artıq Doğrulanmış Biznes kimi təsdiqlənib.');
      }
      await updateDoc(ref, baseData);
    } else {
      await setDoc(ref, baseData);
    }
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Doğrulanmış Biznes') ||
        error.message.includes('VÖEN') ||
        error.message.includes('Biznesin'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllBusinessVerificationRequests(
  onData: (requests: BusinessVerificationRequest[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'businessVerificationRequests';
  const q = query(
    collection(db, path),
    orderBy('submittedAt', 'desc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapBusinessVerificationDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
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

export async function reviewBusinessVerificationRequest(
  targetUid: string,
  decision: 'approved' | 'rejected',
  businessName = '',
  adminNote = '',
  reviewerIdentifier = VIPAURA_ADMIN_EMAIL,
  reviewerName = ''
): Promise<void> {
  const path = `businessVerificationRequests/${targetUid}`;
  const safeReviewerEmail =
    clampString(reviewerIdentifier || VIPAURA_ADMIN_EMAIL, 160) ||
    VIPAURA_ADMIN_EMAIL;
  const safeReviewerName =
    clampString(reviewerName || safeReviewerEmail, 80) || safeReviewerEmail;
  const safeBusinessName =
    decision === 'approved' ? clampString(businessName.trim(), 80) : '';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'businessVerificationRequests', targetUid), {
      status: decision,
      adminNote: clampString(adminNote, 300),
      reviewedByEmail: safeReviewerEmail,
      reviewedByName: safeReviewerName,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', targetUid), {
      isBusinessVerified: decision === 'approved',
      businessName: safeBusinessName,
      businessVerifiedByName: decision === 'approved' ? safeReviewerName : '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setAdminUserBusinessVerifiedBadge(
  targetUid: string,
  verified: boolean,
  businessName = '',
  reviewerName = '',
  actorEmail = ''
): Promise<void> {
  if (actorEmail && actorEmail.trim().toLowerCase() !== VIPAURA_ADMIN_EMAIL) {
    throw new Error(
      'Sorğusuz biznes təsdiqi yalnız Rəhbər admin tərəfindən verilə bilər.'
    );
  }
  if (!targetUid || targetUid.startsWith('demo_')) {
    throw new Error('Demo profillərə biznes təsdiqi verilə bilməz.');
  }
  const path = `users/${targetUid}`;
  const safeReviewerName = verified
    ? clampString(reviewerName || VIPAURA_ADMIN_EMAIL, 80) ||
      VIPAURA_ADMIN_EMAIL
    : '';
  const safeBusinessName = verified ? clampString(businessName.trim(), 80) : '';
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isBusinessVerified: Boolean(verified),
      businessName: safeBusinessName,
      businessVerifiedByName: safeReviewerName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

