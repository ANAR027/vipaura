import { getCachedMediaUrl } from './mediaCache';

export const VIPAURA_LOGO_URL =
  '/assets/aistudio/file_000000002d6482109884b11465788ecd_b8535787.png';

function sanitizeFilePart(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || 'video';
}

function normalizeHandle(raw: string): string {
  const stripped = raw.trim().replace(/^@+/, '');
  return stripped ? `@${stripped.slice(0, 32)}` : '@vipaura';
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Renders a crisp transparent PNG watermark badge in TikTok style:
 * VipAura logo + bold brand wordmark + @username handle.
 */
export async function renderWatermarkBadgeCanvas(
  username: string
): Promise<HTMLCanvasElement> {
  const handle = normalizeHandle(username);
  const logoImg = await loadImage(VIPAURA_LOGO_URL);

  const height = 220;
  const paddingX = 24;
  const iconSize = 176;
  const gap = 22;
  const fontStack =
    "'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, 'DejaVu Sans', sans-serif";

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  let titleWidth = 230;
  let handleWidth = 200;
  if (mctx) {
    mctx.font = `800 54px ${fontStack}`;
    titleWidth = mctx.measureText('VipAura').width;
    mctx.font = `700 36px ${fontStack}`;
    handleWidth = mctx.measureText(handle).width;
  }

  const textWidth = Math.max(titleWidth, handleWidth, 210);
  const width = Math.max(
    490,
    Math.min(760, Math.ceil(paddingX * 2 + iconSize + gap + textWidth + 18))
  );

  const canvas = document.createElement('canvas');
  canvas.width = width % 2 === 0 ? width : width + 1;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const pad = 10;
  const pillX = pad;
  const pillY = pad;
  const pillW = canvas.width - pad * 2;
  const pillH = canvas.height - pad * 2;

  // Translucent dark TikTok-like glass badge with crisp shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = 'rgba(10, 10, 14, 0.6)';
  ctx.fill();
  ctx.restore();

  // Subtle dual-tone border inspired by TikTok cyan/pink aura
  const borderGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY + pillH);
  borderGrad.addColorStop(0, 'rgba(34, 211, 238, 0.78)');
  borderGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.5)');
  borderGrad.addColorStop(1, 'rgba(244, 63, 94, 0.8)');
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = borderGrad;
  ctx.stroke();

  // VipAura Logo (3x larger crisp rounded square)
  const iconX = pillX + paddingX - 4;
  const iconY = Math.round((canvas.height - iconSize) / 2);

  ctx.save();
  drawRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 38);
  ctx.clip();
  if (logoImg) {
    ctx.drawImage(logoImg, iconX, iconY, iconSize, iconSize);
  } else {
    const fallbackGrad = ctx.createLinearGradient(iconX, iconY, iconX + iconSize, iconY + iconSize);
    fallbackGrad.addColorStop(0, '#ec4899');
    fallbackGrad.addColorStop(1, '#f97316');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(iconX, iconY, iconSize, iconSize);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 72px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VA', iconX + iconSize / 2, iconY + iconSize / 2 + 4);
  }
  ctx.restore();

  drawRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 38);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.stroke();

  // Brand title ("VipAura")
  const textX = iconX + iconSize + gap;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;

  ctx.font = `800 54px ${fontStack}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('VipAura', textX, canvas.height / 2 - 22);

  // Creator handle ("@username")
  ctx.font = `700 36px ${fontStack}`;
  ctx.fillStyle = 'rgba(244, 244, 245, 0.94)';
  ctx.fillText(handle, textX, canvas.height / 2 + 30, canvas.width - textX - paddingX - 4);
  ctx.restore();

  return canvas;
}

export async function renderWatermarkBadgePngBase64(
  username: string
): Promise<string | null> {
  try {
    const canvas = await renderWatermarkBadgeCanvas(username);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 6000);
}

/**
 * Extracts `/api/media/<filename>` filename from a relative or same-origin URL.
 */
function extractLocalMediaFilename(mediaUrl: string): string | null {
  try {
    const url = new URL(mediaUrl, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    const match = /^\/api\/media\/([a-zA-Z0-9._-]+)$/.exec(url.pathname);
    return match ? match[1] : null;
  } catch {
    const raw = mediaUrl.split('?')[0];
    const match = /^\/api\/media\/([a-zA-Z0-9._-]+)$/.exec(raw);
    return match ? match[1] : null;
  }
}

/**
 * Browser canvas + MediaRecorder fallback for external videos or if server ffmpeg is unavailable.
 */
async function burnWatermarkClientSide(
  sourceBlob: Blob,
  username: string
): Promise<Blob> {
  const badgeCanvas = await renderWatermarkBadgeCanvas(username);
  const videoUrl = URL.createObjectURL(sourceBlob);
  const video = document.createElement('video');
  video.src = videoUrl;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.muted = false;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video timeout')), 12000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Video yüklənmədi'));
      };
    });

    const w = Math.max(320, Math.min(1080, video.videoWidth || 720));
    const h = Math.max(320, Math.min(1920, video.videoHeight || 1280));
    const evenW = w % 2 === 0 ? w : w - 1;
    const evenH = h % 2 === 0 ? h : h - 1;

    const canvas = document.createElement('canvas');
    canvas.width = evenW;
    canvas.height = evenH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas dəstəklənmir');

    const stream = canvas.captureStream(30);
    // Attach audio track from video if browser supports captureStream
    const videoCapture = (
      video as HTMLVideoElement & { captureStream?: () => MediaStream }
    ).captureStream;
    if (typeof videoCapture === 'function') {
      try {
        const audioTracks = videoCapture.call(video).getAudioTracks();
        audioTracks.forEach((t) => stream.addTrack(t));
      } catch {
        // non-fatal
      }
    }

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const mimeType =
      mimeCandidates.find(
        (m) =>
          typeof MediaRecorder !== 'undefined' &&
          typeof MediaRecorder.isTypeSupported === 'function' &&
          MediaRecorder.isTypeSupported(m)
      ) || '';

    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 })
      : new MediaRecorder(stream);

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const drawFrame = () => {
      ctx.drawImage(video, 0, 0, evenW, evenH);
      const badgeW = Math.min(evenW * 0.74, evenH * 0.56);
      const badgeH = (badgeCanvas.height / Math.max(1, badgeCanvas.width)) * badgeW;
      const marginX = Math.max(14, evenW * 0.032);
      const marginY = Math.max(14, evenH * 0.035);
      const topLeft = video.currentTime % 7 < 3.5;
      const x = topLeft ? marginX : evenW - badgeW - marginX;
      const y = topLeft ? marginY : evenH - badgeH - Math.max(18, evenH * 0.048);
      ctx.drawImage(badgeCanvas, x, y, badgeW, badgeH);
    };

    const stoppedPromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
      };
    });

    recorder.start(250);
    let rafId = 0;
    const renderLoop = () => {
      if (video.paused || video.ended) return;
      drawFrame();
      rafId = requestAnimationFrame(renderLoop);
    };

    video.currentTime = 0;
    await video.play();
    drawFrame();
    rafId = requestAnimationFrame(renderLoop);

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
      window.setTimeout(() => resolve(), Math.min(180000, (video.duration || 60) * 1000 + 3000));
    });

    cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    return await stoppedPromise;
  } finally {
    video.pause();
    video.src = '';
    URL.revokeObjectURL(videoUrl);
  }
}

export interface DownloadWatermarkedOptions {
  mediaUrl: string;
  username: string;
  prefix?: string;
}

/**
 * Downloads a VipAura video with a TikTok-style alternating logo + @username watermark.
 * Uses fast server-side ffmpeg MP4 rendering first, with automatic browser canvas fallback.
 */
export async function downloadWatermarkedVideo({
  mediaUrl,
  username,
  prefix = 'VipAura',
}: DownloadWatermarkedOptions): Promise<{ watermarked: boolean; ext: 'mp4' | 'webm' }> {
  const safeUser = sanitizeFilePart(username);
  const overlayPngBase64 = await renderWatermarkBadgePngBase64(username);
  const localFilename = extractLocalMediaFilename(mediaUrl);

  // Fast path: server-side ffmpeg watermarking into universal H.264/AAC MP4
  if (localFilename) {
    try {
      const resp = await fetch('/api/video/watermark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: localFilename,
          username,
          overlayPngBase64,
        }),
      });
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob.size > 0) {
          triggerBlobDownload(blob, `${prefix}-${safeUser}.mp4`);
          return { watermarked: true, ext: 'mp4' };
        }
      }
    } catch {
      // fall through to client-side fallback
    }
  }

  // Secondary path: fetch video blob and watermark via server upload or client canvas
  const cleanUrl = mediaUrl.split('?')[0];
  let sourceBlob: Blob | null = null;
  try {
    let res = await fetch(mediaUrl);
    if (!res.ok) {
      const cached = await getCachedMediaUrl(cleanUrl);
      if (cached) res = await fetch(cached);
    }
    if (res.ok) {
      sourceBlob = await res.blob();
    }
  } catch {
    sourceBlob = null;
  }

  if (sourceBlob && sourceBlob.size > 0) {
    // Try server upload watermark first for fast MP4 output
    try {
      const form = new FormData();
      form.append('video', sourceBlob, `${safeUser}.mp4`);
      form.append('username', username);
      if (overlayPngBase64) form.append('overlayPngBase64', overlayPngBase64);
      const resp = await fetch('/api/video/watermark-upload', {
        method: 'POST',
        body: form,
      });
      if (resp.ok) {
        const outBlob = await resp.blob();
        if (outBlob.size > 0) {
          triggerBlobDownload(outBlob, `${prefix}-${safeUser}.mp4`);
          return { watermarked: true, ext: 'mp4' };
        }
      }
    } catch {
      // continue to client-side fallback
    }

    // Client-side canvas fallback
    try {
      const wmBlob = await burnWatermarkClientSide(sourceBlob, username);
      const isMp4 = wmBlob.type.includes('mp4');
      triggerBlobDownload(wmBlob, `${prefix}-${safeUser}.${isMp4 ? 'mp4' : 'webm'}`);
      return { watermarked: true, ext: isMp4 ? 'mp4' : 'webm' };
    } catch {
      triggerBlobDownload(sourceBlob, `${prefix}-${safeUser}.mp4`);
      return { watermarked: false, ext: 'mp4' };
    }
  }

  throw new Error('Video endirilə bilmədi');
}

/**
 * Watermarks an in-memory recorded File/Blob (such as a Live replay) with VipAura logo + @username.
 */
export async function downloadWatermarkedBlob(
  file: Blob,
  username: string,
  prefix = 'VipAura-LIVE'
): Promise<{ watermarked: boolean; ext: 'mp4' | 'webm' }> {
  const safeUser = sanitizeFilePart(username);
  const overlayPngBase64 = await renderWatermarkBadgePngBase64(username);

  try {
    const form = new FormData();
    const extGuess = file.type.includes('mp4') ? 'mp4' : 'webm';
    form.append('video', file, `replay.${extGuess}`);
    form.append('username', username);
    if (overlayPngBase64) form.append('overlayPngBase64', overlayPngBase64);

    const resp = await fetch('/api/video/watermark-upload', {
      method: 'POST',
      body: form,
    });
    if (resp.ok) {
      const outBlob = await resp.blob();
      if (outBlob.size > 0) {
        triggerBlobDownload(outBlob, `${prefix}-${safeUser}.mp4`);
        return { watermarked: true, ext: 'mp4' };
      }
    }
  } catch {
    // fall through to browser fallback
  }

  try {
    const wmBlob = await burnWatermarkClientSide(file, username);
    const isMp4 = wmBlob.type.includes('mp4');
    triggerBlobDownload(wmBlob, `${prefix}-${safeUser}.${isMp4 ? 'mp4' : 'webm'}`);
    return { watermarked: true, ext: isMp4 ? 'mp4' : 'webm' };
  } catch {
    const fallbackExt = file.type.includes('mp4') ? 'mp4' : 'webm';
    triggerBlobDownload(file, `${prefix}-${safeUser}.${fallbackExt}`);
    return { watermarked: false, ext: fallbackExt };
  }
}
