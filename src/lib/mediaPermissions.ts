const PERMISSION_ASKED_KEY = 'vipaura_media_permissions_prompted_v2';

export function hasPromptedMediaPermissionsOnce(): boolean {
  try {
    return localStorage.getItem(PERMISSION_ASKED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markMediaPermissionsPromptedOnce(): void {
  try {
    localStorage.setItem(PERMISSION_ASKED_KEY, '1');
  } catch {
    // ignore storage restrictions
  }
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message || '').toLowerCase() : '';
  return (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError' ||
    msg.includes('permission denied') ||
    msg.includes('not allowed')
  );
}

async function querySinglePermissionState(
  name: 'camera' | 'microphone'
): Promise<PermissionState | 'unknown'> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return 'unknown';
    }
    const status = await navigator.permissions.query({
      name: name as PermissionName,
    });
    return status.state;
  } catch {
    return 'unknown';
  }
}

export async function shouldOfferOneTimePermissionSetup(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return false;
  }

  if (hasPromptedMediaPermissionsOnce()) {
    return false;
  }

  const [camState, micState] = await Promise.all([
    querySinglePermissionState('camera'),
    querySinglePermissionState('microphone'),
  ]);

  // If both permissions are already granted or permanently denied, remember and never prompt again
  if (
    camState !== 'unknown' &&
    micState !== 'unknown' &&
    camState !== 'prompt' &&
    micState !== 'prompt'
  ) {
    markMediaPermissionsPromptedOnce();
    return false;
  }

  return true;
}

export async function requestAllMediaPermissionsOnce(): Promise<{
  camera: boolean;
  microphone: boolean;
}> {
  markMediaPermissionsPromptedOnce();

  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return { camera: false, microphone: false };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true,
    });
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore stop errors
      }
    });
    return { camera: true, microphone: true };
  } catch {
    // Request each permission independently so one blocked or missing device
    // does not prevent granting the other.
    let camera = false;
    let microphone = false;
    try {
      const vStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      camera = true;
      vStream.getTracks().forEach((t) => t.stop());
    } catch {
      camera = false;
    }
    try {
      const aStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
      microphone = true;
      aStream.getTracks().forEach((t) => t.stop());
    } catch {
      microphone = false;
    }
    return { camera, microphone };
  }
}
