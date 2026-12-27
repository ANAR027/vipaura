import React, { useEffect, useRef, useState } from 'react';
import { LiveFaceEffect } from '../lib/liveFaceEffects';
import {
  detectFaceMeshes,
  ensureFaceLandmarker,
  type Point2D,
  type TrackedFaceMesh,
} from '../lib/faceMeshTracker';

interface LiveFaceEffectsOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  effect: LiveFaceEffect | null;
  intensity?: number;
  mirrored?: boolean;
  active?: boolean;
}

interface ViewportFace {
  x: number;
  y: number;
  w: number;
  h: number;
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
  rollAngle: number;
  yawRatio: number;
  pitchRatio: number;
  mouthOpen: number;
  smile: number;
  blinkLeft: number;
  blinkRight: number;
  browRaise: number;
  kiss: number;
  confidence: number;
  hasMesh: boolean;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  rot: number;
  vRot: number;
  hueShift: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  kind: 'heart' | 'star' | 'fire' | 'money' | 'sparkle' | 'petal';
  color: string;
}

interface NativeFaceDetectorResult {
  boundingBox: { x: number; y: number; width: number; height: number };
  landmarks?: Array<{ type?: string; locations?: Array<{ x: number; y: number }> }>;
}

interface NativeFaceDetector {
  detect(source: HTMLVideoElement): Promise<NativeFaceDetectorResult[]>;
}

declare global {
  interface Window {
    FaceDetector?: new (options?: {
      fastMode?: boolean;
      maxDetectedFaces?: number;
    }) => NativeFaceDetector;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createEmptyFace(confidence = 0.25): ViewportFace {
  const x = 0.28;
  const y = 0.22;
  const w = 0.44;
  const h = 0.44;
  return {
    x,
    y,
    w,
    h,
    leftEye: { x: x + w * 0.31, y: y + h * 0.37 },
    rightEye: { x: x + w * 0.69, y: y + h * 0.37 },
    leftIris: { x: x + w * 0.31, y: y + h * 0.37 },
    rightIris: { x: x + w * 0.69, y: y + h * 0.37 },
    noseTip: { x: x + w * 0.5, y: y + h * 0.54 },
    noseBridge: { x: x + w * 0.5, y: y + h * 0.38 },
    upperLip: { x: x + w * 0.5, y: y + h * 0.7 },
    lowerLip: { x: x + w * 0.5, y: y + h * 0.73 },
    mouthLeft: { x: x + w * 0.38, y: y + h * 0.72 },
    mouthRight: { x: x + w * 0.62, y: y + h * 0.72 },
    foreheadTop: { x: x + w * 0.5, y },
    chinBottom: { x: x + w * 0.5, y: y + h },
    leftCheek: { x: x + w * 0.24, y: y + h * 0.56 },
    rightCheek: { x: x + w * 0.76, y: y + h * 0.56 },
    oval: [],
    rollAngle: 0,
    yawRatio: 0,
    pitchRatio: 0,
    mouthOpen: 0,
    smile: 0,
    blinkLeft: 0,
    blinkRight: 0,
    browRaise: 0,
    kiss: 0,
    confidence,
    hasMesh: false,
  };
}

function lerpPt(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function smoothFace(cur: ViewportFace, tgt: ViewportFace, alpha: number): ViewportFace {
  cur.x += (tgt.x - cur.x) * alpha;
  cur.y += (tgt.y - cur.y) * alpha;
  cur.w += (tgt.w - cur.w) * alpha;
  cur.h += (tgt.h - cur.h) * alpha;
  cur.leftEye = lerpPt(cur.leftEye, tgt.leftEye, alpha);
  cur.rightEye = lerpPt(cur.rightEye, tgt.rightEye, alpha);
  cur.leftIris = lerpPt(cur.leftIris, tgt.leftIris, alpha);
  cur.rightIris = lerpPt(cur.rightIris, tgt.rightIris, alpha);
  cur.noseTip = lerpPt(cur.noseTip, tgt.noseTip, alpha);
  cur.noseBridge = lerpPt(cur.noseBridge, tgt.noseBridge, alpha);
  cur.upperLip = lerpPt(cur.upperLip, tgt.upperLip, alpha);
  cur.lowerLip = lerpPt(cur.lowerLip, tgt.lowerLip, alpha);
  cur.mouthLeft = lerpPt(cur.mouthLeft, tgt.mouthLeft, alpha);
  cur.mouthRight = lerpPt(cur.mouthRight, tgt.mouthRight, alpha);
  cur.foreheadTop = lerpPt(cur.foreheadTop, tgt.foreheadTop, alpha);
  cur.chinBottom = lerpPt(cur.chinBottom, tgt.chinBottom, alpha);
  cur.leftCheek = lerpPt(cur.leftCheek, tgt.leftCheek, alpha);
  cur.rightCheek = lerpPt(cur.rightCheek, tgt.rightCheek, alpha);
  cur.rollAngle += (tgt.rollAngle - cur.rollAngle) * alpha;
  cur.yawRatio += (tgt.yawRatio - cur.yawRatio) * alpha;
  cur.pitchRatio += (tgt.pitchRatio - cur.pitchRatio) * alpha;
  cur.mouthOpen += (tgt.mouthOpen - cur.mouthOpen) * 0.45;
  cur.smile += (tgt.smile - cur.smile) * 0.35;
  cur.blinkLeft += (tgt.blinkLeft - cur.blinkLeft) * 0.55;
  cur.blinkRight += (tgt.blinkRight - cur.blinkRight) * 0.55;
  cur.browRaise += (tgt.browRaise - cur.browRaise) * 0.4;
  cur.kiss += (tgt.kiss - cur.kiss) * 0.45;
  cur.confidence = tgt.confidence;
  cur.hasMesh = tgt.hasMesh;
  cur.oval = tgt.oval;
  return cur;
}

export const LiveFaceEffectsOverlay: React.FC<LiveFaceEffectsOverlayProps> = ({
  videoRef,
  effect,
  intensity = 85,
  mirrored = false,
  active = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const nativeDetectorRef = useRef<NativeFaceDetector | null>(null);
  const smoothedFacesRef = useRef<ViewportFace[]>([]);
  const ambientParticlesRef = useRef<AmbientParticle[]>([]);
  const burstParticlesRef = useRef<BurstParticle[]>([]);
  const lastDetectTsRef = useRef<number>(0);
  const lastFaceSeenTsRef = useRef<number>(0);
  const lastMouthBurstRef = useRef<number>(0);
  const lastBlinkLBurstRef = useRef<number>(0);
  const lastBlinkRBurstRef = useRef<number>(0);
  const lastKissBurstRef = useRef<number>(0);
  const meshReadyRef = useRef<boolean>(false);
  const noFaceGuideRef = useRef<boolean>(false);

  const [showNoFaceGuide, setShowNoFaceGuide] = useState(false);

  // Lazy-load 478-point MediaPipe FaceLandmarker when overlay becomes active
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void ensureFaceLandmarker().then((inst) => {
      if (alive) meshReadyRef.current = Boolean(inst);
    });
    if (typeof window !== 'undefined' && window.FaceDetector && !nativeDetectorRef.current) {
      try {
        nativeDetectorRef.current = new window.FaceDetector({
          fastMode: true,
          maxDetectedFaces: 2,
        });
      } catch {
        nativeDetectorRef.current = null;
      }
    }
    return () => {
      alive = false;
    };
  }, [active]);

  useEffect(() => {
    ambientParticlesRef.current = [];
    burstParticlesRef.current = [];
  }, [effect?.id]);

  useEffect(() => {
    if (!active || !effect) {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      if (noFaceGuideRef.current) {
        noFaceGuideRef.current = false;
        setShowNoFaceGuide(false);
      }
      return;
    }

    let rafId = 0;
    let cancelled = false;
    lastFaceSeenTsRef.current = performance.now();

    const getCoverTransform = (
      videoW: number,
      videoH: number,
      viewW: number,
      viewH: number
    ) => {
      const videoAspect = videoW / Math.max(1, videoH);
      const viewAspect = viewW / Math.max(1, viewH);
      let scale = 1;
      let offsetX = 0;
      let offsetY = 0;
      if (videoAspect > viewAspect) {
        scale = viewH / Math.max(1, videoH);
        offsetX = (videoW * scale - viewW) / 2;
      } else {
        scale = viewW / Math.max(1, videoW);
        offsetY = (videoH * scale - viewH) / 2;
      }
      return { scale, offsetX, offsetY };
    };

    const mapNormVideoPt = (
      p: Point2D,
      videoW: number,
      videoH: number,
      viewW: number,
      viewH: number,
      scale: number,
      offsetX: number,
      offsetY: number
    ): Point2D => {
      const nx = (p.x * videoW * scale - offsetX) / Math.max(1, viewW);
      const ny = (p.y * videoH * scale - offsetY) / Math.max(1, viewH);
      return {
        x: clamp(mirrored ? 1 - nx : nx, -0.15, 1.15),
        y: clamp(ny, -0.15, 1.15),
      };
    };

    const convertMeshToViewportFace = (
      m: TrackedFaceMesh,
      videoW: number,
      videoH: number,
      viewW: number,
      viewH: number
    ): ViewportFace => {
      const { scale, offsetX, offsetY } = getCoverTransform(videoW, videoH, viewW, viewH);
      const mp = (p: Point2D) =>
        mapNormVideoPt(p, videoW, videoH, viewW, viewH, scale, offsetX, offsetY);

      const rawX = (m.boxX * videoW * scale - offsetX) / Math.max(1, viewW);
      const rawY = (m.boxY * videoH * scale - offsetY) / Math.max(1, viewH);
      const normW = clamp((m.boxW * videoW * scale) / Math.max(1, viewW), 0.1, 0.92);
      const normH = clamp((m.boxH * videoH * scale) / Math.max(1, viewH), 0.12, 0.94);
      const x = mirrored ? 1 - rawX - normW : rawX;

      let leftEye = mp(m.leftEye);
      let rightEye = mp(m.rightEye);
      let leftIris = mp(m.leftIris);
      let rightIris = mp(m.rightIris);
      let leftCheek = mp(m.leftCheek);
      let rightCheek = mp(m.rightCheek);
      let mouthLeft = mp(m.mouthLeft);
      let mouthRight = mp(m.mouthRight);
      let blinkLeft = m.blinkLeft;
      let blinkRight = m.blinkRight;

      // Mirror swaps anatomical left/right so screen-left stays `leftEye`
      if (mirrored) {
        [leftEye, rightEye] = [rightEye, leftEye];
        [leftIris, rightIris] = [rightIris, leftIris];
        [leftCheek, rightCheek] = [rightCheek, leftCheek];
        [mouthLeft, mouthRight] = [mouthRight, mouthLeft];
        [blinkLeft, blinkRight] = [blinkRight, blinkLeft];
      }

      const dxPx = (rightEye.x - leftEye.x) * viewW;
      const dyPx = (rightEye.y - leftEye.y) * viewH;
      const rollAngle = clamp(Math.atan2(dyPx, Math.max(8, dxPx)), -0.65, 0.65);

      return {
        x,
        y: rawY,
        w: normW,
        h: normH,
        leftEye,
        rightEye,
        leftIris,
        rightIris,
        noseTip: mp(m.noseTip),
        noseBridge: mp(m.noseBridge),
        upperLip: mp(m.upperLip),
        lowerLip: mp(m.lowerLip),
        mouthLeft,
        mouthRight,
        foreheadTop: mp(m.foreheadTop),
        chinBottom: mp(m.chinBottom),
        leftCheek,
        rightCheek,
        oval: m.oval.map(mp),
        rollAngle,
        yawRatio: mirrored ? -m.yawRatio : m.yawRatio,
        pitchRatio: m.pitchRatio,
        mouthOpen: m.mouthOpen,
        smile: m.smile,
        blinkLeft,
        blinkRight,
        browRaise: m.browRaise,
        kiss: m.kiss,
        confidence: 1,
        hasMesh: true,
      };
    };

    const runSkinFallbackFace = (
      video: HTMLVideoElement,
      viewW: number,
      viewH: number
    ): ViewportFace | null => {
      const videoW = video.videoWidth;
      const videoH = video.videoHeight;
      if (videoW === 0 || videoH === 0) return null;
      const gw = 48;
      const gh = clamp(Math.round(gw / Math.max(0.4, videoW / videoH)), 32, 84);
      if (!scratchCanvasRef.current) {
        scratchCanvasRef.current = document.createElement('canvas');
      }
      const sc = scratchCanvasRef.current;
      if (sc.width !== gw || sc.height !== gh) {
        sc.width = gw;
        sc.height = gh;
      }
      const sctx = sc.getContext('2d', { willReadFrequently: true });
      if (!sctx) return null;
      sctx.drawImage(video, 0, 0, gw, gh);
      const data = sctx.getImageData(0, 0, gw, gh).data;

      let sx = 0;
      let sy = 0;
      let count = 0;
      let minX = gw;
      let maxX = 0;
      let minY = gh;
      let maxY = 0;
      for (let py = 2; py < Math.floor(gh * 0.78); py++) {
        for (let px = 3; px < gw - 3; px++) {
          const idx = (py * gw + px) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          if (r > 55 && g > 30 && b > 18 && r > g && r > b && cb >= 76 && cb <= 130 && cr >= 131 && cr <= 179) {
            sx += px;
            sy += py;
            count++;
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
        }
      }
      if (count < 28) return null;

      const { scale, offsetX, offsetY } = getCoverTransform(videoW, videoH, viewW, viewH);
      const cx = (sx / count) / gw;
      const cy = (sy / count) / gh;
      const fw = clamp(((maxX - minX) / gw) * 0.85, 0.24, 0.58);
      const fh = clamp(((maxY - minY) / gh) * 0.9, fw * 1.1, fw * 1.4);
      const rawX = ((cx - fw / 2) * videoW * scale - offsetX) / Math.max(1, viewW);
      const rawY = ((cy - fh / 2) * videoH * scale - offsetY) / Math.max(1, viewH);
      const nw = clamp((fw * videoW * scale) / Math.max(1, viewW), 0.2, 0.62);
      const nh = clamp((fh * videoH * scale) / Math.max(1, viewH), 0.22, 0.68);
      const x = clamp(mirrored ? 1 - rawX - nw : rawX, 0.04, 0.96 - nw);
      const y = clamp(rawY, 0.04, 0.96 - nh);

      const f = createEmptyFace(0.65);
      f.x = x;
      f.y = y;
      f.w = nw;
      f.h = nh;
      f.leftEye = { x: x + nw * 0.31, y: y + nh * 0.36 };
      f.rightEye = { x: x + nw * 0.69, y: y + nh * 0.36 };
      f.leftIris = f.leftEye;
      f.rightIris = f.rightEye;
      f.noseTip = { x: x + nw * 0.5, y: y + nh * 0.54 };
      f.noseBridge = { x: x + nw * 0.5, y: y + nh * 0.37 };
      f.upperLip = { x: x + nw * 0.5, y: y + nh * 0.7 };
      f.lowerLip = { x: x + nw * 0.5, y: y + nh * 0.74 };
      f.mouthLeft = { x: x + nw * 0.37, y: y + nh * 0.72 };
      f.mouthRight = { x: x + nw * 0.63, y: y + nh * 0.72 };
      f.foreheadTop = { x: x + nw * 0.5, y };
      f.chinBottom = { x: x + nw * 0.5, y: y + nh };
      f.leftCheek = { x: x + nw * 0.23, y: y + nh * 0.56 };
      f.rightCheek = { x: x + nw * 0.77, y: y + nh * 0.56 };
      return f;
    };

    const spawnExpressionBurst = (
      x: number,
      y: number,
      count: number,
      kind: BurstParticle['kind'],
      color: string,
      upward = true
    ) => {
      for (let i = 0; i < count; i++) {
        const angle = upward
          ? -Math.PI / 2 + (Math.random() - 0.5) * 1.45
          : Math.random() * Math.PI * 2;
        const speed = 1.6 + Math.random() * 3.8;
        burstParticlesRef.current.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (upward ? 1.2 : 0),
          size: 7 + Math.random() * 10,
          life: 0,
          maxLife: 42 + Math.random() * 28,
          kind,
          color,
        });
      }
      if (burstParticlesRef.current.length > 90) {
        burstParticlesRef.current.splice(0, burstParticlesRef.current.length - 90);
      }
    };

    const updateDetection = (
      now: number,
      video: HTMLVideoElement,
      W: number,
      H: number
    ) => {
      if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;

      // Primary: real-time 478-point MediaPipe FaceLandmarker every frame (~30-60fps)
      if (meshReadyRef.current) {
        const meshes = detectFaceMeshes(video, now);
        if (meshes !== null) {
          if (meshes.length > 0) {
            lastFaceSeenTsRef.current = now;
            const converted = meshes.map((m) =>
              convertMeshToViewportFace(m, video.videoWidth, video.videoHeight, W, H)
            );
            const nextSmoothed: ViewportFace[] = [];
            for (let i = 0; i < converted.length; i++) {
              const prev = smoothedFacesRef.current[i];
              nextSmoothed.push(
                prev ? smoothFace(prev, converted[i], 0.42) : converted[i]
              );
            }
            smoothedFacesRef.current = nextSmoothed;
          } else if (now - lastFaceSeenTsRef.current > 450) {
            smoothedFacesRef.current = [];
          }
          return;
        }
      }

      // Secondary fallback while MediaPipe loads or on unsupported WebViews
      if (now - lastDetectTsRef.current < 90) return;
      lastDetectTsRef.current = now;

      if (nativeDetectorRef.current) {
        void nativeDetectorRef.current
          .detect(video)
          .then((faces) => {
            if (cancelled || meshReadyRef.current) return;
            if (faces.length > 0) {
              lastFaceSeenTsRef.current = performance.now();
              const { scale, offsetX, offsetY } = getCoverTransform(
                video.videoWidth,
                video.videoHeight,
                W,
                H
              );
              const box = faces[0].boundingBox;
              const rawX = (box.x * scale - offsetX) / Math.max(1, W);
              const rawY = (box.y * scale - offsetY) / Math.max(1, H);
              const nw = clamp((box.width * scale) / Math.max(1, W), 0.14, 0.78);
              const nh = clamp((box.height * scale) / Math.max(1, H), 0.16, 0.82);
              const x = clamp(mirrored ? 1 - rawX - nw : rawX, 0.03, 0.97 - nw);
              const y = clamp(rawY, 0.03, 0.97 - nh);
              const f = createEmptyFace(0.85);
              f.x = x;
              f.y = y;
              f.w = nw;
              f.h = nh;
              f.leftEye = { x: x + nw * 0.31, y: y + nh * 0.37 };
              f.rightEye = { x: x + nw * 0.69, y: y + nh * 0.37 };
              f.leftIris = f.leftEye;
              f.rightIris = f.rightEye;
              f.noseTip = { x: x + nw * 0.5, y: y + nh * 0.55 };
              f.noseBridge = { x: x + nw * 0.5, y: y + nh * 0.38 };
              f.upperLip = { x: x + nw * 0.5, y: y + nh * 0.7 };
              f.lowerLip = { x: x + nw * 0.5, y: y + nh * 0.74 };
              f.mouthLeft = { x: x + nw * 0.38, y: y + nh * 0.72 };
              f.mouthRight = { x: x + nw * 0.62, y: y + nh * 0.72 };
              f.foreheadTop = { x: x + nw * 0.5, y };
              f.chinBottom = { x: x + nw * 0.5, y: y + nh };
              f.leftCheek = { x: x + nw * 0.24, y: y + nh * 0.56 };
              f.rightCheek = { x: x + nw * 0.76, y: y + nh * 0.56 };
              const prev = smoothedFacesRef.current[0];
              smoothedFacesRef.current = [prev ? smoothFace(prev, f, 0.3) : f];
            } else {
              const skin = runSkinFallbackFace(video, W, H);
              if (skin) {
                lastFaceSeenTsRef.current = performance.now();
                const prev = smoothedFacesRef.current[0];
                smoothedFacesRef.current = [prev ? smoothFace(prev, skin, 0.24) : skin];
              }
            }
          })
          .catch(() => {
            nativeDetectorRef.current = null;
          });
      } else {
        const skin = runSkinFallbackFace(video, W, H);
        if (skin) {
          lastFaceSeenTsRef.current = now;
          const prev = smoothedFacesRef.current[0];
          smoothedFacesRef.current = [prev ? smoothFace(prev, skin, 0.24) : skin];
        }
      }
    };

    const renderFrame = (now: number) => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const video = videoRef.current;

      if (canvas && video) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const tw = Math.max(1, Math.round(rect.width * dpr));
        const th = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = rect.width;
          const H = rect.height;
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, W, H);

          updateDetection(now, video, W, H);

          const alphaScale = clamp(intensity / 100, 0.25, 1);
          const tSec = now * 0.001;
          const faces = smoothedFacesRef.current;

          // Update subtle TikTok "show your face" guide only if no face for >1.4s
          const shouldShowGuide = faces.length === 0 && now - lastFaceSeenTsRef.current > 1400;
          if (shouldShowGuide !== noFaceGuideRef.current) {
            noFaceGuideRef.current = shouldShowGuide;
            setShowNoFaceGuide(shouldShowGuide);
          }

          // 1. Frame border / vignette / VHS / holo grid
          drawFrameStyle(ctx, W, H, effect, alphaScale, tSec);

          // 2. Render each tracked face (up to 2 faces simultaneously!)
          for (const face of faces) {
            drawTrackedFaceEffect(ctx, W, H, face, effect, alphaScale, tSec);

            // TikTok-style expression triggers (active on real FaceMesh!)
            if (face.hasMesh) {
              const mouthPxX = ((face.upperLip.x + face.lowerLip.x) / 2) * W;
              const mouthPxY = ((face.upperLip.y + face.lowerLip.y) / 2) * H;
              if (face.mouthOpen > 0.34 && now - lastMouthBurstRef.current > 180) {
                lastMouthBurstRef.current = now;
                const burstKind: BurstParticle['kind'] =
                  effect.particleType === 'fire'
                    ? 'fire'
                    : effect.particleType === 'money'
                      ? 'money'
                      : effect.particleType === 'sakura'
                        ? 'petal'
                        : effect.category === 'love' || effect.cheekEffect === 'hearts'
                          ? 'heart'
                          : 'sparkle';
                spawnExpressionBurst(mouthPxX, mouthPxY, 3, burstKind, effect.accentColor, true);
              }
              if (face.blinkLeft > 0.56 && now - lastBlinkLBurstRef.current > 420) {
                lastBlinkLBurstRef.current = now;
                spawnExpressionBurst(
                  face.leftEye.x * W,
                  face.leftEye.y * H,
                  4,
                  effect.category === 'love' ? 'heart' : 'star',
                  effect.secondaryColor,
                  false
                );
              }
              if (face.blinkRight > 0.56 && now - lastBlinkRBurstRef.current > 420) {
                lastBlinkRBurstRef.current = now;
                spawnExpressionBurst(
                  face.rightEye.x * W,
                  face.rightEye.y * H,
                  4,
                  effect.category === 'love' ? 'heart' : 'star',
                  effect.accentColor,
                  false
                );
              }
              if (face.kiss > 0.56 && now - lastKissBurstRef.current > 360) {
                lastKissBurstRef.current = now;
                spawnExpressionBurst(mouthPxX, mouthPxY, 2, 'heart', '#FB7185', true);
              }
            }
          }

          // 3. Ambient particles
          drawAmbientParticles(
            ctx,
            W,
            H,
            ambientParticlesRef.current,
            effect,
            alphaScale,
            tSec
          );

          // 4. Interactive expression-triggered burst particles
          drawBurstParticles(ctx, burstParticlesRef.current, alphaScale);

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [active, effect, intensity, mirrored, videoRef]);

  if (!active || !effect) return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      />
      {showNoFaceGuide && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex justify-center">
          <div className="rounded-full bg-black/55 backdrop-blur-md border border-white/20 px-3.5 py-1.5 text-[11px] font-semibold text-white/95 shadow-lg">
            Üzünüzü kameraya göstərin ✨
          </div>
        </div>
      )}
    </>
  );
};

function drawTrackedFaceEffect(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  face: ViewportFace,
  effect: LiveFaceEffect,
  alphaScale: number,
  tSec: number
) {
  const lx = face.leftEye.x * W;
  const ly = face.leftEye.y * H;
  const rx = face.rightEye.x * W;
  const ry = face.rightEye.y * H;
  const eyeMidX = (lx + rx) / 2;
  const eyeMidY = (ly + ry) / 2;
  const ipd = Math.max(24, Math.hypot(rx - lx, ry - ly));
  const fw = Math.max(face.w * W, ipd / 0.42);
  const fh = Math.max(face.h * H, fw * 1.18);

  // 1. Contour-accurate beauty soft glow (tracks real 3D face oval when available)
  if (effect.beautyGlow > 0.04) {
    ctx.save();
    if (face.oval.length > 10) {
      ctx.beginPath();
      ctx.moveTo(face.oval[0].x * W, face.oval[0].y * H);
      for (let i = 1; i < face.oval.length; i++) {
        ctx.lineTo(face.oval[i].x * W, face.oval[i].y * H);
      }
      ctx.closePath();
      const grad = ctx.createRadialGradient(
        face.noseTip.x * W,
        face.noseTip.y * H,
        fw * 0.05,
        face.noseTip.x * W,
        face.noseTip.y * H,
        fw * 0.65
      );
      grad.addColorStop(0, hexToRgba('#FFFFFF', effect.beautyGlow * 0.24 * alphaScale));
      grad.addColorStop(0.55, hexToRgba(effect.accentColor, effect.beautyGlow * 0.12 * alphaScale));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fill();
    } else {
      const cx = (face.x + face.w / 2) * W;
      const cy = (face.y + face.h / 2) * H;
      const grad = ctx.createRadialGradient(cx, cy, fw * 0.08, cx, cy, fw * 0.68);
      grad.addColorStop(0, hexToRgba('#FFFFFF', effect.beautyGlow * 0.22 * alphaScale));
      grad.addColorStop(0.55, hexToRgba(effect.accentColor, effect.beautyGlow * 0.12 * alphaScale));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, fw * 0.6, fh * 0.58, face.rollAngle, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft nose-bridge highlighter for beauty filters
    if (effect.category === 'beauty' || effect.category === 'vip') {
      const nbX = face.noseBridge.x * W;
      const nbY = face.noseBridge.y * H;
      const ntX = face.noseTip.x * W;
      const ntY = face.noseTip.y * H;
      const hGrad = ctx.createLinearGradient(nbX, nbY, ntX, ntY);
      hGrad.addColorStop(0, `rgba(255,255,255,${0.22 * alphaScale})`);
      hGrad.addColorStop(1, `rgba(255,255,255,${0.32 * alphaScale})`);
      ctx.strokeStyle = hGrad;
      ctx.lineWidth = Math.max(2, fw * 0.025);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(nbX, nbY);
      ctx.lineTo(ntX, ntY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Cheek effects anchored to REAL cheekbone landmarks (boosted by smile!)
  const smileBoost = 1 + face.smile * 0.5;
  drawCheekAtLandmarks(
    ctx,
    face.leftCheek.x * W,
    face.leftCheek.y * H,
    face.rightCheek.x * W,
    face.rightCheek.y * H,
    fw,
    face.rollAngle,
    effect,
    clamp(alphaScale * smileBoost, 0.25, 1),
    tSec
  );

  // 3. Laser eyes anchored to exact iris centers
  if (effect.accessory === 'laser_eyes') {
    ctx.save();
    ctx.strokeStyle = effect.accentColor;
    ctx.shadowColor = effect.accentColor;
    ctx.shadowBlur = 24;
    ctx.lineWidth = Math.max(3, fw * 0.024);
    for (const [ix, iy, dir] of [
      [face.leftIris.x * W, face.leftIris.y * H, -1],
      [face.rightIris.x * W, face.rightIris.y * H, 1],
    ] as Array<[number, number, number]>) {
      ctx.beginPath();
      ctx.arc(ix, iy, Math.max(5, fw * 0.042), 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ix, iy);
      ctx.lineTo(ix + (dir * 190 + face.yawRatio * 240), iy + 320 + face.pitchRatio * 140);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // 4. Vampire fangs anchored directly to real upper lip corners
  if (effect.accessory === 'vampire_fangs') {
    const mlX = face.mouthLeft.x * W;
    const mlY = face.mouthLeft.y * H;
    const mrX = face.mouthRight.x * W;
    const mrY = face.mouthRight.y * H;
    const mouthW = Math.hypot(mrX - mlX, mrY - mlY);
    const fangLen = mouthW * (0.17 + face.mouthOpen * 0.14);
    const fangW = Math.max(4, mouthW * 0.075);
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 4;
    for (const t of [0.24, 0.76]) {
      const fx = mlX + (mrX - mlX) * t;
      const fy = face.upperLip.y * H + 1;
      ctx.beginPath();
      ctx.moveTo(fx - fangW / 2, fy);
      ctx.lineTo(fx + fangW / 2, fy);
      ctx.lineTo(fx, fy + fangLen);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // 5. Clown nose / whiskers anchored directly to real nose tip
  if (effect.accessory === 'clown_nose') {
    const nx = face.noseTip.x * W;
    const ny = face.noseTip.y * H;
    ctx.save();
    ctx.fillStyle = '#EF4444';
    ctx.shadowColor = '#EF4444';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(nx, ny, fw * 0.088, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(nx - fw * 0.025, ny - fw * 0.025, fw * 0.026, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (effect.accessory === 'whiskers') {
    ctx.save();
    ctx.fillStyle = effect.accentColor;
    ctx.beginPath();
    ctx.arc(face.noseTip.x * W, face.noseTip.y * H, fw * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 6. Head-tilt & yaw-aware accessories centered on eye midpoint
  const foreheadOffsetY =
    face.hasMesh
      ? -Math.hypot(
          eyeMidX - face.foreheadTop.x * W,
          eyeMidY - face.foreheadTop.y * H
        )
      : -fh * 0.37;
  const clampedHeadTopY = Math.max(foreheadOffsetY, -(eyeMidY - fh * 0.14));
  const yawShiftX = face.yawRatio * fw * 0.06;
  const browPop = 1 + face.browRaise * 0.18;

  ctx.save();
  ctx.translate(eyeMidX + yawShiftX * 0.35, eyeMidY);
  ctx.rotate(face.rollAngle);
  drawFaceAccessoryLocal(
    ctx,
    clampedHeadTopY,
    fw,
    fh,
    ipd,
    browPop,
    face.yawRatio,
    effect,
    alphaScale,
    tSec
  );
  ctx.restore();
}

function drawCheekAtLandmarks(
  ctx: CanvasRenderingContext2D,
  leftX: number,
  leftY: number,
  rightX: number,
  rightY: number,
  fw: number,
  rollAngle: number,
  effect: LiveFaceEffect,
  alphaScale: number,
  tSec: number
) {
  if (effect.cheekEffect === 'none') return;
  const r = fw * 0.115;

  ctx.save();
  if (effect.cheekEffect === 'blush' || effect.cheekEffect === 'sakura') {
    for (const [cx, cy] of [
      [leftX, leftY],
      [rightX, rightY],
    ]) {
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 1.4);
      g.addColorStop(0, hexToRgba(effect.accentColor, 0.56 * alphaScale));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.4, 0, Math.PI * 2);
      ctx.fill();
      if (effect.cheekEffect === 'sakura') {
        drawMiniShape(ctx, cx, cy - r * 0.18, fw * 0.044, '#F9A8D4', alphaScale, 'petal');
      }
    }
  } else if (effect.cheekEffect === 'hearts') {
    drawMiniShape(ctx, leftX, leftY, fw * 0.056, effect.accentColor, alphaScale, 'heart');
    drawMiniShape(ctx, rightX, rightY, fw * 0.056, effect.accentColor, alphaScale, 'heart');
  } else if (effect.cheekEffect === 'stars' || effect.cheekEffect === 'gold_flakes') {
    const col = effect.cheekEffect === 'gold_flakes' ? '#FACC15' : effect.accentColor;
    drawMiniShape(ctx, leftX, leftY, fw * 0.05, col, alphaScale, 'star');
    drawMiniShape(ctx, rightX, rightY, fw * 0.05, col, alphaScale, 'star');
  } else if (effect.cheekEffect === 'freckles') {
    ctx.fillStyle = hexToRgba('#92400E', 0.48 * alphaScale);
    for (const [cx, cy] of [
      [leftX, leftY],
      [rightX, rightY],
    ]) {
      for (let i = 0; i < 6; i++) {
        const dx = ((i % 3) - 1) * fw * 0.04;
        const dy = Math.floor(i / 3) * fw * 0.03;
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (effect.cheekEffect === 'glitter') {
    for (const [cx, cy] of [
      [leftX, leftY],
      [rightX, rightY],
    ]) {
      for (let i = 0; i < 7; i++) {
        const pulse = 0.4 + 0.6 * Math.abs(Math.sin(tSec * 4 + i));
        const ox = Math.sin(i * 1.9) * fw * 0.068;
        const oy = Math.cos(i * 2.3) * fw * 0.038;
        ctx.fillStyle = hexToRgba(
          i % 2 === 0 ? '#FFFFFF' : effect.secondaryColor,
          pulse * alphaScale
        );
        ctx.beginPath();
        ctx.arc(cx + ox, cy + oy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (effect.cheekEffect === 'lightning') {
    ctx.strokeStyle = hexToRgba(effect.accentColor, 0.92 * alphaScale);
    ctx.lineWidth = 2.4;
    for (const [cx, cy] of [
      [leftX, leftY],
      [rightX, rightY],
    ]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rollAngle);
      ctx.beginPath();
      ctx.moveTo(-3, -9);
      ctx.lineTo(4, -1);
      ctx.lineTo(-2, 1);
      ctx.lineTo(3, 10);
      ctx.stroke();
      ctx.restore();
    }
  } else if (effect.cheekEffect === 'neon_stripes') {
    ctx.strokeStyle = hexToRgba(effect.accentColor, 0.88 * alphaScale);
    ctx.shadowColor = effect.accentColor;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2.5;
    for (const [cx, cy] of [
      [leftX, leftY],
      [rightX, rightY],
    ]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rollAngle);
      ctx.beginPath();
      ctx.moveTo(-fw * 0.055, -3);
      ctx.lineTo(fw * 0.055, 3);
      ctx.moveTo(-fw * 0.055, 4);
      ctx.lineTo(fw * 0.055, 10);
      ctx.stroke();
      ctx.restore();
    }
  } else if (effect.cheekEffect === 'whiskers') {
    ctx.strokeStyle = hexToRgba('#FFFFFF', 0.86 * alphaScale);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (const [cx, cy, dir] of [
      [leftX, leftY, -1],
      [rightX, rightY, 1],
    ]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rollAngle);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(-dir * fw * 0.04, i * 6);
        ctx.lineTo(dir * fw * 0.14, i * 10);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawFaceAccessoryLocal(
  ctx: CanvasRenderingContext2D,
  headTopY: number,
  fw: number,
  fh: number,
  ipd: number,
  browPop: number,
  yawRatio: number,
  effect: LiveFaceEffect,
  alphaScale: number,
  tSec: number
) {
  const acc = effect.accessory;
  if (acc === 'none' || acc === 'whiskers') return;

  const leftEyeX = -ipd / 2;
  const rightEyeX = ipd / 2;
  const yawSquish = 1 - Math.abs(yawRatio) * 0.18;

  ctx.save();
  ctx.globalAlpha = alphaScale;

  if (
    acc === 'neon_glasses' ||
    acc === 'pixel_shades' ||
    acc === 'cyber_visor' ||
    acc === 'disco_visor' ||
    acc === 'vr_headset'
  ) {
    ctx.scale(yawSquish, 1);
    ctx.shadowColor = effect.accentColor;
    ctx.shadowBlur = 14;
    if (acc === 'cyber_visor' || acc === 'disco_visor' || acc === 'vr_headset') {
      const visorW = Math.max(fw * 0.82, ipd * 2.08);
      const visorH = fh * 0.175;
      const g = ctx.createLinearGradient(-visorW / 2, -visorH / 2, visorW / 2, visorH / 2);
      g.addColorStop(0, hexToRgba(effect.accentColor, 0.8));
      g.addColorStop(0.5, hexToRgba(effect.secondaryColor, 0.7));
      g.addColorStop(1, hexToRgba(effect.accentColor, 0.8));
      ctx.fillStyle = g;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.4;
      roundRectPath(ctx, -visorW / 2, -visorH / 2, visorW, visorH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.moveTo(-visorW * 0.36, -visorH * 0.22);
      ctx.lineTo(-visorW * 0.06, -visorH * 0.22);
      ctx.stroke();
    } else {
      ctx.strokeStyle = effect.accentColor;
      ctx.fillStyle =
        acc === 'pixel_shades'
          ? 'rgba(15,23,42,0.9)'
          : hexToRgba(effect.accentColor, 0.25);
      ctx.lineWidth = 3;
      const lensW = Math.max(fw * 0.28, ipd * 0.68);
      const lensH = fh * 0.135;
      for (const ex of [leftEyeX, rightEyeX]) {
        roundRectPath(
          ctx,
          ex - lensW / 2,
          -lensH / 2,
          lensW,
          lensH,
          acc === 'pixel_shades' ? 2 : 8
        );
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(leftEyeX + lensW / 2, -2);
      ctx.lineTo(rightEyeX - lensW / 2, -2);
      ctx.stroke();
    }
  } else if (acc === 'heart_glasses') {
    ctx.scale(yawSquish, 1);
    for (const ex of [leftEyeX, rightEyeX]) {
      drawMiniShape(
        ctx,
        ex,
        0,
        Math.max(fw * 0.145, ipd * 0.35),
        effect.accentColor,
        0.92,
        'heart'
      );
    }
    ctx.strokeStyle = effect.secondaryColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(leftEyeX + ipd * 0.22, -3);
    ctx.lineTo(rightEyeX - ipd * 0.22, -3);
    ctx.stroke();
  } else if (acc === 'star_shades') {
    ctx.scale(yawSquish, 1);
    for (const ex of [leftEyeX, rightEyeX]) {
      drawMiniShape(
        ctx,
        ex,
        0,
        Math.max(fw * 0.145, ipd * 0.35),
        effect.accentColor,
        0.92,
        'star'
      );
    }
  } else if (
    acc === 'cat_ears' ||
    acc === 'bunny_ears' ||
    acc === 'bear_ears' ||
    acc === 'devil_horns' ||
    acc === 'samurai_horns'
  ) {
    const lx = -Math.max(fw * 0.24, ipd * 0.62) * yawSquish;
    const rx = Math.max(fw * 0.24, ipd * 0.62) * yawSquish;
    const scalePop = browPop;
    if (acc === 'cat_ears') {
      drawEarTriangle(ctx, lx, headTopY + fh * 0.05, fw * 0.17 * scalePop, fh * 0.22 * scalePop, -0.22, effect.accentColor, effect.secondaryColor);
      drawEarTriangle(ctx, rx, headTopY + fh * 0.05, fw * 0.17 * scalePop, fh * 0.22 * scalePop, 0.22, effect.accentColor, effect.secondaryColor);
    } else if (acc === 'bunny_ears') {
      const earH = fh * 0.21 * scalePop;
      const sway = Math.sin(tSec * 2.5) * 0.05;
      for (const [ex, rot] of [
        [lx * 0.85, -0.16 + sway],
        [rx * 0.85, 0.16 - sway],
      ] as Array<[number, number]>) {
        ctx.save();
        ctx.translate(ex, headTopY - earH * 0.56);
        ctx.rotate(rot);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = effect.secondaryColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, fw * 0.072, earH, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = effect.accentColor;
        ctx.beginPath();
        ctx.ellipse(0, earH * 0.1, fw * 0.036, earH * 0.68, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (acc === 'bear_ears') {
      for (const ex of [lx, rx]) {
        ctx.fillStyle = effect.accentColor;
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ex, headTopY + fh * 0.02, fw * 0.1 * scalePop, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = effect.secondaryColor;
        ctx.beginPath();
        ctx.arc(ex, headTopY + fh * 0.02, fw * 0.055 * scalePop, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = effect.accentColor;
      ctx.shadowColor = effect.accentColor;
      ctx.shadowBlur = 14;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * fw * 0.22 * yawSquish, headTopY + fh * 0.05);
        ctx.quadraticCurveTo(
          dir * fw * 0.38 * yawSquish,
          headTopY - fh * 0.09,
          dir * fw * (acc === 'samurai_horns' ? 0.45 : 0.27) * yawSquish,
          headTopY - fh * 0.25 * scalePop
        );
        ctx.quadraticCurveTo(
          dir * fw * 0.18 * yawSquish,
          headTopY - fh * 0.05,
          dir * fw * 0.14 * yawSquish,
          headTopY + fh * 0.05
        );
        ctx.fill();
      }
    }
  } else if (acc === 'angel_halo') {
    const bob = Math.sin(tSec * 3) * 4;
    ctx.strokeStyle = '#FDE047';
    ctx.shadowColor = '#FACC15';
    ctx.shadowBlur = 20;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, headTopY - fh * 0.12 + bob, fw * 0.28 * browPop, fh * 0.06, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (
    acc === 'gold_crown' ||
    acc === 'tiara' ||
    acc === 'flame_crown' ||
    acc === 'ice_crown'
  ) {
    const baseY = headTopY + fh * 0.03;
    const crownW = fw * 0.54 * yawSquish * browPop;
    const crownH = (acc === 'tiara' ? fh * 0.16 : fh * 0.22) * browPop;
    ctx.fillStyle =
      acc === 'ice_crown' ? '#38BDF8' : acc === 'flame_crown' ? '#F97316' : '#FACC15';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.shadowColor = effect.accentColor;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(-crownW / 2, baseY);
    ctx.lineTo(-crownW * 0.42, baseY - crownH * 0.72);
    ctx.lineTo(-crownW * 0.18, baseY - crownH * 0.35);
    ctx.lineTo(0, baseY - crownH);
    ctx.lineTo(crownW * 0.18, baseY - crownH * 0.35);
    ctx.lineTo(crownW * 0.42, baseY - crownH * 0.72);
    ctx.lineTo(crownW / 2, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (acc === 'flower_crown' || acc === 'butterfly_crown') {
    for (let i = -2; i <= 2; i++) {
      const px = i * fw * 0.12 * yawSquish;
      const py = headTopY + Math.abs(i) * 5;
      if (acc === 'flower_crown') {
        ctx.fillStyle = i % 2 === 0 ? effect.accentColor : effect.secondaryColor;
        ctx.beginPath();
        ctx.arc(px, py, fw * 0.054, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(px, py, fw * 0.022, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const flap = Math.sin(tSec * 6.5 + i) * 0.3;
        ctx.fillStyle = i % 2 === 0 ? effect.accentColor : effect.secondaryColor;
        ctx.beginPath();
        ctx.ellipse(px - 6, py, 8, 5 * (1 + flap), -0.4, 0, Math.PI * 2);
        ctx.ellipse(px + 6, py, 8, 5 * (1 + flap), 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (acc === 'headphones') {
    ctx.strokeStyle = effect.accentColor;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, -fh * 0.05, fw * 0.56, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.fillStyle = effect.secondaryColor;
    for (const side of [-fw * 0.55, fw * 0.55]) {
      roundRectPath(ctx, side - 9, -fh * 0.05, 18, fh * 0.24, 8);
      ctx.fill();
    }
  } else if (acc === 'third_eye') {
    const ty = -fh * 0.18;
    ctx.strokeStyle = effect.accentColor;
    ctx.fillStyle = effect.secondaryColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, ty, fw * 0.09, fh * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(0, ty, fw * 0.032, 0, Math.PI * 2);
    ctx.fill();
  } else if (acc === 'cyber_hud') {
    ctx.strokeStyle = effect.accentColor;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(rightEyeX, 0, fw * 0.145, tSec * 1.5, tSec * 1.5 + Math.PI * 1.6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = effect.accentColor;
    ctx.font = 'bold 10px monospace';
    ctx.fillText('3D-LOCK', rightEyeX + fw * 0.16, -6);
  } else if (acc === 'monocle') {
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(rightEyeX, 0, fw * 0.125, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rightEyeX + fw * 0.125, 4);
    ctx.lineTo(rightEyeX + fw * 0.145, fh * 0.35);
    ctx.stroke();
  } else if (acc === 'pirate_patch') {
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(leftEyeX, 0, fw * 0.115, fh * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-fw * 0.48, -fh * 0.12);
    ctx.lineTo(fw * 0.48, fh * 0.12);
    ctx.stroke();
  } else if (acc === 'anime_sparkles') {
    for (let i = 0; i < 5; i++) {
      const a = tSec * 2.1 + i * 1.25;
      const sx = Math.cos(a) * fw * 0.56;
      const sy = fh * 0.02 + Math.sin(a) * fh * 0.33;
      drawMiniShape(ctx, sx, sy, 9.5, i % 2 === 0 ? effect.accentColor : '#FFFFFF', 0.92, 'star');
    }
  }

  ctx.restore();
}

function drawFrameStyle(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  effect: LiveFaceEffect,
  alphaScale: number,
  tSec: number
) {
  if (effect.frameStyle === 'none') return;
  ctx.save();
  if (effect.frameStyle === 'neon_border' || effect.frameStyle === 'vip_gold') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, hexToRgba(effect.accentColor, 0.85 * alphaScale));
    grad.addColorStop(0.5, hexToRgba(effect.secondaryColor, 0.75 * alphaScale));
    grad.addColorStop(1, hexToRgba(effect.accentColor, 0.85 * alphaScale));
    ctx.strokeStyle = grad;
    ctx.lineWidth = effect.frameStyle === 'vip_gold' ? 5 : 3.5;
    ctx.shadowColor = effect.accentColor;
    ctx.shadowBlur = 16;
    ctx.strokeRect(8, 8, W - 16, H - 16);
  } else if (effect.frameStyle === 'cyber_corners') {
    const len = Math.min(W, H) * 0.1;
    ctx.strokeStyle = hexToRgba(effect.accentColor, 0.9 * alphaScale);
    ctx.lineWidth = 3;
    ctx.shadowColor = effect.accentColor;
    ctx.shadowBlur = 10;
    const pad = 14;
    for (const [cx, cy, dx, dy] of [
      [pad, pad, 1, 1],
      [W - pad, pad, -1, 1],
      [pad, H - pad, 1, -1],
      [W - pad, H - pad, -1, -1],
    ] as Array<[number, number, number, number]>) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * len, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * len);
      ctx.stroke();
    }
  } else if (effect.frameStyle === 'vhs_scan') {
    ctx.fillStyle = `rgba(255,255,255,${0.05 * alphaScale})`;
    for (let y = (tSec * 40) % 8; y < H; y += 8) {
      ctx.fillRect(0, y, W, 1.5);
    }
    ctx.fillStyle = hexToRgba('#EF4444', 0.85 * alphaScale);
    ctx.font = 'bold 12px monospace';
    ctx.fillText('● REC  VHS-HQ', 18, H - 18);
  } else if (effect.frameStyle === 'rainbow_aura') {
    const hue = Math.floor((tSec * 90) % 360);
    ctx.strokeStyle = `hsla(${hue}, 95%, 62%, ${0.72 * alphaScale})`;
    ctx.lineWidth = 5;
    ctx.shadowColor = `hsl(${hue}, 95%, 60%)`;
    ctx.shadowBlur = 22;
    ctx.strokeRect(6, 6, W - 12, H - 12);
  } else if (effect.frameStyle === 'spotlight') {
    const vig = ctx.createRadialGradient(
      W / 2,
      H * 0.45,
      W * 0.25,
      W / 2,
      H * 0.45,
      Math.max(W, H) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${0.48 * alphaScale})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  } else if (effect.frameStyle === 'holo_grid') {
    ctx.strokeStyle = hexToRgba(effect.accentColor, 0.14 * alphaScale);
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    const scanY = (tSec * 120) % H;
    ctx.strokeStyle = hexToRgba(effect.secondaryColor, 0.55 * alphaScale);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, scanY);
    ctx.lineTo(W, scanY);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAmbientParticles(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  particles: AmbientParticle[],
  effect: LiveFaceEffect,
  alphaScale: number,
  tSec: number
) {
  const pType = effect.particleType;
  if (pType === 'none') return;

  const targetCount = pType === 'sparkles' || pType === 'snow' || pType === 'gold_dust' ? 24 : 16;
  while (particles.length < targetCount) {
    particles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 1.1,
      vy:
        pType === 'hearts' || pType === 'fire' || pType === 'bubbles'
          ? -(0.8 + Math.random() * 1.6)
          : 0.9 + Math.random() * 1.8,
      size: 6 + Math.random() * 9,
      alpha: 0.45 + Math.random() * 0.5,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.05,
      hueShift: Math.random() * 40,
    });
  }

  ctx.save();
  for (const p of particles) {
    p.x += p.vx + Math.sin(tSec * 2 + p.rot) * 0.35;
    p.y += p.vy;
    p.rot += p.vRot;
    if (p.vy < 0 && p.y < -20) {
      p.y = H + 15;
      p.x = Math.random() * W;
    } else if (p.vy > 0 && p.y > H + 20) {
      p.y = -15;
      p.x = Math.random() * W;
    }
    const a = p.alpha * alphaScale;
    if (pType === 'hearts') {
      drawMiniShape(ctx, p.x, p.y, p.size, effect.accentColor, a, 'heart');
    } else if (pType === 'stars' || pType === 'sparkles') {
      drawMiniShape(ctx, p.x, p.y, p.size * 0.85, p.hueShift > 20 ? effect.secondaryColor : effect.accentColor, a, 'star');
    } else if (pType === 'snow' || pType === 'bubbles' || pType === 'gold_dust') {
      ctx.fillStyle = pType === 'gold_dust' ? hexToRgba('#FACC15', a) : `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.38, 0, Math.PI * 2);
      ctx.fill();
    } else if (pType === 'sakura') {
      drawMiniShape(ctx, p.x, p.y, p.size * 0.8, '#F9A8D4', a, 'petal');
    } else if (pType === 'money') {
      ctx.font = `${Math.round(p.size * 1.5)}px sans-serif`;
      ctx.fillText('💵', p.x, p.y);
    } else if (pType === 'notes') {
      ctx.font = `${Math.round(p.size * 1.5)}px sans-serif`;
      ctx.fillText(p.hueShift > 20 ? '🎵' : '🎶', p.x, p.y);
    } else if (pType === 'fire') {
      ctx.fillStyle = hexToRgba(p.hueShift > 20 ? '#FACC15' : '#F97316', a);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    } else if (pType === 'rain' || pType === 'matrix') {
      ctx.strokeStyle = pType === 'matrix' ? hexToRgba('#10B981', a) : hexToRgba('#38BDF8', a);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y + p.size * 1.4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawBurstParticles(
  ctx: CanvasRenderingContext2D,
  bursts: BurstParticle[],
  alphaScale: number
) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const p = bursts[i];
    p.life += 1;
    if (p.life >= p.maxLife) {
      bursts.splice(i, 1);
      continue;
    }
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.kind === 'fire' ? -0.05 : 0.08;
    const progress = p.life / p.maxLife;
    const alpha = (1 - progress) * alphaScale;
    const scale = 0.8 + Math.sin(progress * Math.PI) * 0.45;
    if (p.kind === 'heart') {
      drawMiniShape(ctx, p.x, p.y, p.size * scale, p.color, alpha, 'heart');
    } else if (p.kind === 'star' || p.kind === 'sparkle') {
      drawMiniShape(ctx, p.x, p.y, p.size * scale * 0.9, p.color, alpha, 'star');
    } else if (p.kind === 'petal') {
      drawMiniShape(ctx, p.x, p.y, p.size * scale, '#F9A8D4', alpha, 'petal');
    } else if (p.kind === 'money') {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `${Math.round(p.size * 1.6)}px sans-serif`;
      ctx.fillText('💵', p.x, p.y);
      ctx.restore();
    } else {
      ctx.fillStyle = hexToRgba(progress < 0.4 ? '#FDE047' : '#F97316', alpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * scale * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawMiniShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  alpha: number,
  shape: 'heart' | 'star' | 'petal'
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = hexToRgba(color, clamp(0.92 * alpha, 0, 1));
  if (shape === 'heart') {
    ctx.beginPath();
    ctx.moveTo(0, size * 0.45);
    ctx.bezierCurveTo(-size, -size * 0.35, -size * 0.55, -size, 0, -size * 0.35);
    ctx.bezierCurveTo(size * 0.55, -size, size, -size * 0.35, 0, size * 0.45);
    ctx.fill();
  } else if (shape === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? size : size * 0.44;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.85, size * 0.45, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEarTriangle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rot: number,
  outerColor: string,
  innerColor: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = outerColor;
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0);
  ctx.lineTo(0, -h);
  ctx.lineTo(w / 2, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = innerColor;
  ctx.beginPath();
  ctx.moveTo(-w * 0.26, -2);
  ctx.lineTo(0, -h * 0.65);
  ctx.lineTo(w * 0.26, -2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(255,255,255,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
