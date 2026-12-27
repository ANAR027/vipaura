import {
  FaceLandmarker,
  FilesetResolver,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export type FaceTrackerStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export interface Point2D {
  x: number;
  y: number;
}

export interface TrackedFaceMesh {
  // Normalized video coordinates [0..1]
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  leftEye: Point2D;
  rightEye: Point2D;
  leftIris: Point2D;
  rightIris: Point2D;
  noseTip: Point2D;
  noseBridge: Point2D;
  upperLip: Point2D;
  lowerLip: Point2D;
  mouthLeft: Point2D;
  mouthRight: Point2D;
  foreheadTop: Point2D;
  chinBottom: Point2D;
  leftCheek: Point2D;
  rightCheek: Point2D;
  oval: Point2D[];
  // Head orientation estimates
  rollAngle: number; // radians
  yawRatio: number; // ~ -1 (turned left) .. +1 (turned right)
  pitchRatio: number; // ~ -1 (up) .. +1 (down)
  // Live TikTok-style expression blendshapes [0..1]
  mouthOpen: number;
  smile: number;
  blinkLeft: number;
  blinkRight: number;
  browRaise: number;
  kiss: number;
}

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// MediaPipe 478-landmark indices for outer face oval contour
const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
];

let landmarkerInstance: FaceLandmarker | null = null;
let loadPromise: Promise<FaceLandmarker | null> | null = null;
let trackerStatus: FaceTrackerStatus = 'idle';
let lastVideoTimeMs = -1;

const statusListeners = new Set<(status: FaceTrackerStatus) => void>();

function setTrackerStatus(next: FaceTrackerStatus) {
  trackerStatus = next;
  statusListeners.forEach((fn) => fn(next));
}

export function getFaceTrackerStatus(): FaceTrackerStatus {
  return trackerStatus;
}

export function subscribeFaceTrackerStatus(
  fn: (status: FaceTrackerStatus) => void
): () => void {
  statusListeners.add(fn);
  fn(trackerStatus);
  return () => {
    statusListeners.delete(fn);
  };
}

function isBenignMediaPipeInfo(args: unknown[]): boolean {
  const first = args[0];
  if (typeof first !== 'string') return false;
  return (
    first.includes('Created TensorFlow Lite XNNPACK delegate for CPU') ||
    first.startsWith('INFO: ')
  );
}

async function withFilteredMediaPipeInfo<T>(fn: () => Promise<T>): Promise<T> {
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    if (isBenignMediaPipeInfo(args)) {
      console.info(...args);
      return;
    }
    origError.apply(console, args);
  };
  try {
    return await fn();
  } finally {
    console.error = origError;
  }
}

function withFilteredMediaPipeInfoSync<T>(fn: () => T): T {
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    if (isBenignMediaPipeInfo(args)) {
      console.info(...args);
      return;
    }
    origError.apply(console, args);
  };
  try {
    return fn();
  } finally {
    console.error = origError;
  }
}

let firstDetectDone = false;

export async function ensureFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (landmarkerInstance) return landmarkerInstance;
  if (trackerStatus === 'fallback') return null;
  if (loadPromise) return loadPromise;

  setTrackerStatus('loading');
  loadPromise = (async () => {
    try {
      const instance = await withFilteredMediaPipeInfo(async () => {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        try {
          return await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: FACE_LANDMARKER_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numFaces: 2,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          // GPU delegate unavailable (some WebViews / older phones) — try CPU fallback
          return await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: FACE_LANDMARKER_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numFaces: 2,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        }
      });
      landmarkerInstance = instance;
      setTrackerStatus('ready');
      return instance;
    } catch {
      landmarkerInstance = null;
      setTrackerStatus('fallback');
      return null;
    }
  })();

  return loadPromise;
}

function pt(lm: NormalizedLandmark[], idx: number, fallback: Point2D): Point2D {
  const p = lm[idx];
  if (!p) return fallback;
  return { x: p.x, y: p.y };
}

function avgPt(
  lm: NormalizedLandmark[],
  indices: number[],
  fallback: Point2D
): Point2D {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const idx of indices) {
    const p = lm[idx];
    if (p) {
      sx += p.x;
      sy += p.y;
      n++;
    }
  }
  return n > 0 ? { x: sx / n, y: sy / n } : fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function detectFaceMeshes(
  video: HTMLVideoElement,
  nowMs: number
): TrackedFaceMesh[] | null {
  const lmInst = landmarkerInstance;
  if (!lmInst || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }

  // MediaPipe requires strictly increasing timestamps in VIDEO mode
  const ts = Math.max(Math.round(nowMs), lastVideoTimeMs + 1);
  lastVideoTimeMs = ts;

  try {
    const result = firstDetectDone
      ? lmInst.detectForVideo(video, ts)
      : withFilteredMediaPipeInfoSync(() => {
          firstDetectDone = true;
          return lmInst.detectForVideo(video, ts);
        });
    if (!result.faceLandmarks || result.faceLandmarks.length === 0) {
      return [];
    }

    const meshes: TrackedFaceMesh[] = [];
    for (let fIdx = 0; fIdx < result.faceLandmarks.length; fIdx++) {
      const lm = result.faceLandmarks[fIdx];
      if (!lm || lm.length < 400) continue;

      let minX = 1;
      let minY = 1;
      let maxX = 0;
      let maxY = 0;
      for (const p of lm) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }

      const fallbackCenter: Point2D = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
      const leftEye = avgPt(lm, [33, 133, 159, 145], fallbackCenter);
      const rightEye = avgPt(lm, [362, 263, 386, 374], fallbackCenter);
      const leftIris = pt(lm, 468, leftEye);
      const rightIris = pt(lm, 473, rightEye);
      const noseTip = pt(lm, 1, fallbackCenter);
      const noseBridge = pt(lm, 6, fallbackCenter);
      const upperLip = pt(lm, 13, fallbackCenter);
      const lowerLip = pt(lm, 14, fallbackCenter);
      const mouthLeft = pt(lm, 61, fallbackCenter);
      const mouthRight = pt(lm, 291, fallbackCenter);
      const foreheadTop = pt(lm, 10, { x: fallbackCenter.x, y: minY });
      const chinBottom = pt(lm, 152, { x: fallbackCenter.x, y: maxY });
      // Cheekbone centerpoints slightly inward from face edge for realistic blush
      const leftCheek = avgPt(lm, [117, 118, 123, 50], { x: minX + (maxX - minX) * 0.25, y: fallbackCenter.y });
      const rightCheek = avgPt(lm, [346, 347, 352, 280], { x: minX + (maxX - minX) * 0.75, y: fallbackCenter.y });

      const oval = FACE_OVAL_INDICES.map((i) => pt(lm, i, fallbackCenter));

      const videoAspect = video.videoWidth / Math.max(1, video.videoHeight);
      const dx = (rightEye.x - leftEye.x) * videoAspect;
      const dy = rightEye.y - leftEye.y;
      const rollAngle = clamp(Math.atan2(dy, Math.max(0.01, Math.abs(dx))) * (dx < 0 ? -1 : 1), -0.65, 0.65);

      const eyeMidX = (leftEye.x + rightEye.x) / 2;
      const eyeMidY = (leftEye.y + rightEye.y) / 2;
      const eyeSpan = Math.max(0.04, Math.hypot((rightEye.x - leftEye.x) * videoAspect, rightEye.y - leftEye.y));
      const yawRatio = clamp(((noseTip.x - eyeMidX) * videoAspect) / (eyeSpan * 0.52), -1, 1);
      const faceH = Math.max(0.08, chinBottom.y - foreheadTop.y);
      const pitchRatio = clamp(((noseTip.y - eyeMidY) / faceH - 0.27) * 4.2, -1, 1);

      // Extract blendshapes if available
      const cats = result.faceBlendshapes?.[fIdx]?.categories;
      let mouthOpen = 0;
      let smile = 0;
      let blinkLeft = 0;
      let blinkRight = 0;
      let browRaise = 0;
      let kiss = 0;

      if (cats && cats.length > 0) {
        let smileL = 0;
        let smileR = 0;
        for (const c of cats) {
          switch (c.categoryName) {
            case 'jawOpen':
              mouthOpen = c.score;
              break;
            case 'mouthSmileLeft':
              smileL = c.score;
              break;
            case 'mouthSmileRight':
              smileR = c.score;
              break;
            case 'eyeBlinkLeft':
              blinkLeft = c.score;
              break;
            case 'eyeBlinkRight':
              blinkRight = c.score;
              break;
            case 'browInnerUp':
              browRaise = c.score;
              break;
            case 'mouthPucker':
              kiss = c.score;
              break;
            default:
              break;
          }
        }
        smile = (smileL + smileR) / 2;
      } else {
        // Geometry-based mouth open ratio fallback
        const mouthDist = Math.abs(lowerLip.y - upperLip.y);
        mouthOpen = clamp((mouthDist / Math.max(0.04, faceH) - 0.03) * 6.5, 0, 1);
      }

      meshes.push({
        boxX: minX,
        boxY: minY,
        boxW: Math.max(0.08, maxX - minX),
        boxH: Math.max(0.1, maxY - minY),
        leftEye,
        rightEye,
        leftIris,
        rightIris,
        noseTip,
        noseBridge,
        upperLip,
        lowerLip,
        mouthLeft,
        mouthRight,
        foreheadTop,
        chinBottom,
        leftCheek,
        rightCheek,
        oval,
        rollAngle,
        yawRatio,
        pitchRatio,
        mouthOpen,
        smile,
        blinkLeft,
        blinkRight,
        browRaise,
        kiss,
      });
    }

    return meshes;
  } catch {
    return null;
  }
}
