import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import dns from 'dns';
import net from 'net';
import { spawn } from 'child_process';
import multer from 'multer';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';

dotenv.config();

const PORT = 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DIST_UPLOADS_DIR = path.resolve(process.cwd(), 'dist', 'uploads');
const CHUNKS_TMP_DIR = path.join(UPLOADS_DIR, '.tmp');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(CHUNKS_TMP_DIR, { recursive: true });

const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB max (30+ minute videos)
const GENERATED_FILENAME_RE =
  /^[a-zA-Z0-9_-]{4,80}\.(jpg|jpeg|jfif|png|apng|webp|gif|heic|heif|avif|bmp|mp4|m4v|webm|mov|ogv|mkv|3gp|weba|ogg|m4a|mp3|wav|aac)$/i;

function resolveExistingMediaPath(filename: string): string | null {
  const safe = path.basename(filename);
  if (!/^[a-zA-Z0-9._-]+$/.test(safe)) return null;
  for (const dir of [UPLOADS_DIR, DIST_UPLOADS_DIR]) {
    const candidate = path.join(dir, safe);
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile() && stat.size > 0) {
        return candidate;
      }
    } catch {
      // ignore missing path
    }
  }
  return null;
}

let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

const ALLOWED_IMAGE_MIMES = new Map<string, string>([
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/pjpeg', '.jpg'],
  ['image/jfif', '.jpg'],
  ['image/png', '.png'],
  ['image/x-png', '.png'],
  ['image/apng', '.apng'],
  ['image/webp', '.webp'],
  ['image/x-webp', '.webp'],
  ['image/gif', '.gif'],
  ['image/x-gif', '.gif'],
  ['image/heic', '.heic'],
  ['image/heic-sequence', '.heic'],
  ['image/heif', '.heif'],
  ['image/heif-sequence', '.heif'],
  ['image/avif', '.avif'],
  ['image/bmp', '.bmp'],
  ['image/x-ms-bmp', '.bmp'],
]);

const ALLOWED_VIDEO_MIMES = new Map<string, string>([
  ['video/mp4', '.mp4'],
  ['video/x-m4v', '.m4v'],
  ['video/webm', '.webm'],
  ['video/quicktime', '.mov'],
  ['video/ogg', '.ogv'],
  ['video/3gpp', '.3gp'],
  ['video/x-matroska', '.mkv'],
]);

const ALLOWED_AUDIO_MIMES = new Map<string, string>([
  ['audio/webm', '.weba'],
  ['audio/ogg', '.ogg'],
  ['audio/mp4', '.m4a'],
  ['audio/x-m4a', '.m4a'],
  ['audio/mp4a-latm', '.m4a'],
  ['audio/mpeg', '.mp3'],
  ['audio/mp3', '.mp3'],
  ['audio/wav', '.wav'],
  ['audio/x-wav', '.wav'],
  ['audio/aac', '.aac'],
  ['audio/x-aac', '.aac'],
]);

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jpe': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.pjp': 'image/jpeg',
  '.pjpeg': 'image/jpeg',
  '.png': 'image/png',
  '.apng': 'image/apng',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.3gp': 'video/3gpp',
  '.mkv': 'video/x-matroska',
  '.weba': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.aac': 'audio/aac',
};

const DANGEROUS_UPLOAD_EXT_RE =
  /\.(svgz?|html?|xhtml|xml|js|mjs|cjs|ts|css|json|php|py|sh|bat|cmd|exe|dll|apk|ipa|jar|zip|rar|7z|pdf)$/i;

type DetectedMediaKind = {
  ext: string;
  mime: string;
  mediaType: 'image' | 'video' | 'audio';
};

function detectMediaKindFromBuffer(buf: Buffer): DetectedMediaKind | null {
  if (!buf || buf.length < 4) return null;

  // Reject HTML / XML / SVG text payloads
  const headText = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml')
  ) {
    return null;
  }

  // GIF87a / GIF89a
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { ext: '.gif', mime: 'image/gif', mediaType: 'image' };
  }

  // PNG
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png', mediaType: 'image' };
  }

  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg', mediaType: 'image' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp', mediaType: 'image' };
  }

  // WAV: RIFF....WAVE
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return { ext: '.wav', mime: 'audio/wav', mediaType: 'audio' };
  }

  // BMP
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return { ext: '.bmp', mime: 'image/bmp', mediaType: 'image' };
  }

  // WebM / Matroska (EBML header)
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: '.webm', mime: 'video/webm', mediaType: 'video' };
  }

  // ISO BMFF (ftyp): AVIF, HEIC, MOV, MP4, M4A, 3GP
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand === 'avif' || brand === 'avis') {
      return { ext: '.avif', mime: 'image/avif', mediaType: 'image' };
    }
    if (
      brand === 'heic' ||
      brand === 'heix' ||
      brand === 'hevc' ||
      brand === 'hevx' ||
      brand === 'mif1' ||
      brand === 'msf1' ||
      brand === 'heif'
    ) {
      return { ext: '.heic', mime: 'image/heic', mediaType: 'image' };
    }
    if (brand === 'qt  ') {
      return { ext: '.mov', mime: 'video/quicktime', mediaType: 'video' };
    }
    if (brand === 'm4a ' || brand === 'm4b ') {
      return { ext: '.m4a', mime: 'audio/mp4', mediaType: 'audio' };
    }
    if (brand.startsWith('3g')) {
      return { ext: '.3gp', mime: 'video/3gpp', mediaType: 'video' };
    }
    return { ext: '.mp4', mime: 'video/mp4', mediaType: 'video' };
  }

  // OGG
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
    return { ext: '.ogg', mime: 'audio/ogg', mediaType: 'audio' };
  }

  // MP3 (ID3 or MPEG frame sync)
  if (
    buf.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
  ) {
    return { ext: '.mp3', mime: 'audio/mpeg', mediaType: 'audio' };
  }

  return null;
}

async function readMagicHeader(filePath: string, len = 64): Promise<Buffer> {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(len);
    const { bytesRead } = await fh.read(buf, 0, len, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

function normalizeMime(raw: string): string {
  return raw.split(';')[0].trim().toLowerCase();
}

function resolveMediaKind(rawMime: string, originalName = ''): {
  ext: string;
  mediaType: 'image' | 'video' | 'audio';
} | null {
  const mime = normalizeMime(rawMime);
  const byMime = (m: string): { ext: string; mediaType: 'image' | 'video' | 'audio' } | null => {
    if (ALLOWED_IMAGE_MIMES.has(m)) {
      return { ext: ALLOWED_IMAGE_MIMES.get(m)!, mediaType: 'image' };
    }
    if (ALLOWED_VIDEO_MIMES.has(m)) {
      return { ext: ALLOWED_VIDEO_MIMES.get(m)!, mediaType: 'video' };
    }
    if (ALLOWED_AUDIO_MIMES.has(m)) {
      return { ext: ALLOWED_AUDIO_MIMES.get(m)!, mediaType: 'audio' };
    }
    return null;
  };

  if (mime && mime !== 'application/octet-stream') {
    const direct = byMime(mime);
    if (direct) return direct;
  }

  const ext = path.extname(originalName || '').toLowerCase();
  const mappedMime = EXT_TO_MIME[ext];
  if (mappedMime) {
    return byMime(mappedMime);
  }
  return null;
}

const chunkSessions = new Map<
  string,
  {
    dir: string;
    finalFilename: string;
    mediaType: 'image' | 'video' | 'audio';
    totalChunks: number;
    totalSize: number;
    createdAt: number;
    completing?: boolean;
  }
>();

const completedUploads = new Map<
  string,
  { url: string; mediaType: 'image' | 'video' | 'audio'; size: number; createdAt: number }
>();

const CHUNK_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const COMPLETED_UPLOAD_TTL_MS = 10 * 60 * 1000; // 10 minutes

function cleanupStaleChunkUploads() {
  const now = Date.now();
  for (const [id, session] of chunkSessions.entries()) {
    if (!session.completing && now - session.createdAt > CHUNK_SESSION_TTL_MS) {
      fs.rmSync(session.dir, { recursive: true, force: true });
      chunkSessions.delete(id);
    }
  }
  for (const [id, info] of completedUploads.entries()) {
    if (now - info.createdAt > COMPLETED_UPLOAD_TTL_MS) {
      completedUploads.delete(id);
    }
  }
  try {
    for (const entry of fs.readdirSync(CHUNKS_TMP_DIR)) {
      if (!chunkSessions.has(entry)) {
        const entryPath = path.join(CHUNKS_TMP_DIR, entry);
        const stat = fs.statSync(entryPath);
        if (now - stat.mtimeMs > CHUNK_SESSION_TTL_MS) {
          fs.rmSync(entryPath, { recursive: true, force: true });
        }
      }
    }
  } catch {
    // ignore cleanup errors on missing tmp dir
  }
}

cleanupStaleChunkUploads();
setInterval(cleanupStaleChunkUploads, 30 * 60 * 1000).unref();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const resolved = resolveMediaKind(file.mimetype, file.originalname);
    const ext = resolved?.ext || '.uploadtmp';
    const id = crypto.randomBytes(12).toString('hex');
    cb(null, `${Date.now()}-${id}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_VIDEO_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (resolveMediaKind(file.mimetype, file.originalname)) {
      cb(null, true);
      return;
    }
    const mime = normalizeMime(file.mimetype || '');
    const origName = file.originalname || '';
    // Android Chrome / WebAPK Downloads often report empty or octet-stream MIME
    // and strip file extensions. Allow temporary save so /api/upload can inspect magic bytes.
    if (
      (!mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream') &&
      !DANGEROUS_UPLOAD_EXT_RE.test(origName)
    ) {
      cb(null, true);
      return;
    }
    cb(
      new Error(
        'Yalnız JPG, PNG, WEBP, GIF, AVIF, HEIC, MP4, WEBM, MOV, MKV və səs faylları dəstəklənir.'
      )
    );
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'VipAura' });
  });

  const inFlightVoiceTranscodes = new Map<string, Promise<number>>();

  function transcodeVoiceToCleanM4a(
    inputPath: string,
    outputPath: string
  ): Promise<number> {
    const existingJob = inFlightVoiceTranscodes.get(outputPath);
    if (existingJob) return existingJob;

    const job = new Promise<number>((resolve, reject) => {
      const tempOut = `${outputPath}.${crypto.randomBytes(4).toString('hex')}.tmp.m4a`;
      const args = [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        inputPath,
        '-vn',
        '-af',
        'highpass=f=85,lowpass=f=12000,loudnorm=I=-16:TP=-1.5:LRA=11',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ac',
        '1',
        '-ar',
        '48000',
        '-movflags',
        '+faststart',
        tempOut,
      ];
      const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      const timer = setTimeout(() => {
        proc.kill('SIGKILL');
      }, 30_000);

      proc.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 1500) stderr += chunk.toString('utf8');
      });

      proc.on('error', (err) => {
        clearTimeout(timer);
        fs.rmSync(tempOut, { force: true });
        reject(err);
      });

      proc.on('close', async (code) => {
        clearTimeout(timer);
        try {
          if (code === 0 && fs.existsSync(tempOut)) {
            const stat = await fs.promises.stat(tempOut);
            if (stat.size > 0) {
              await fs.promises.rename(tempOut, outputPath);
              resolve(stat.size);
              return;
            }
          }
          fs.rmSync(tempOut, { force: true });
          reject(new Error(stderr.trim() || `ffmpeg exited with code ${code}`));
        } catch (err) {
          fs.rmSync(tempOut, { force: true });
          reject(err);
        }
      });
    }).finally(() => {
      inFlightVoiceTranscodes.delete(outputPath);
    });

    inFlightVoiceTranscodes.set(outputPath, job);
    return job;
  }

  app.post('/api/upload', (req, res) => {
    upload.single('file')(req, res, async (err) => {
      if (err) {
        const isSizeLimit =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE';
        return res.status(400).json({
          error: isSizeLimit
            ? 'Fayl ölçüsü maksimum 2 GB limitini keçir.'
            : err instanceof Error
              ? err.message
              : 'Fayl yüklənmədi.',
        });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Fayl seçilməyib.' });
      }
      try {
        const resolvedPath = path.resolve(req.file.path);
        if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
          fs.rmSync(resolvedPath, { force: true });
          return res.status(400).json({ error: 'Fayl yolu etibarsızdır.' });
        }

        const header = await readMagicHeader(resolvedPath, 64);
        const headText = header.toString('utf8').trimStart().toLowerCase();
        if (
          headText.startsWith('<!doctype') ||
          headText.startsWith('<html') ||
          headText.startsWith('<svg') ||
          headText.startsWith('<?xml')
        ) {
          fs.rmSync(resolvedPath, { force: true });
          return res.status(400).json({
            error: 'HTML və SVG faylları təhlükəsizlik səbəbilə qəbul edilmir.',
          });
        }
        const magic = detectMediaKindFromBuffer(header);
        const hinted = resolveMediaKind(req.file.mimetype, req.file.originalname);

        let finalFilename = req.file.filename;
        let mediaType: 'image' | 'video' | 'audio';

        if (!hinted) {
          if (!magic) {
            fs.rmSync(resolvedPath, { force: true });
            return res.status(400).json({
              error:
                'Bu fayl dəstəklənən GIF, şəkil və ya video formatında deyil.',
            });
          }
          finalFilename = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${magic.ext}`;
          const targetPath = path.resolve(UPLOADS_DIR, finalFilename);
          if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
            fs.rmSync(resolvedPath, { force: true });
            return res.status(400).json({ error: 'Fayl yolu etibarsızdır.' });
          }
          await fs.promises.rename(resolvedPath, targetPath);
          mediaType = magic.mediaType;
        } else if (
          magic &&
          magic.ext !== path.extname(finalFilename).toLowerCase() &&
          hinted.mediaType !== 'audio' &&
          (magic.mediaType === 'image' || magic.mediaType === 'video') &&
          path.extname(finalFilename).toLowerCase() !== '.mov' &&
          path.extname(finalFilename).toLowerCase() !== '.m4v'
        ) {
          // Correct mislabeled browser downloads (e.g., a GIF saved with .jpg/.png name)
          finalFilename = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${magic.ext}`;
          const targetPath = path.resolve(UPLOADS_DIR, finalFilename);
          if (targetPath.startsWith(UPLOADS_DIR + path.sep)) {
            await fs.promises.rename(resolvedPath, targetPath);
            mediaType = magic.mediaType;
          } else {
            mediaType = hinted.mediaType;
          }
        } else {
          mediaType = hinted.mediaType;
        }

        let finalSize = req.file.size;
        if (mediaType === 'audio') {
          const currentPath = path.resolve(UPLOADS_DIR, finalFilename);
          const m4aName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}.m4a`;
          const m4aPath = path.resolve(UPLOADS_DIR, m4aName);
          if (
            currentPath.startsWith(UPLOADS_DIR + path.sep) &&
            m4aPath.startsWith(UPLOADS_DIR + path.sep)
          ) {
            try {
              const transcodedSize = await transcodeVoiceToCleanM4a(
                currentPath,
                m4aPath
              );
              if (transcodedSize > 0) {
                fs.rmSync(currentPath, { force: true });
                finalFilename = m4aName;
                finalSize = transcodedSize;
              }
            } catch (convErr) {
              console.warn('Voice transcode fallback to original:', convErr);
              fs.rmSync(m4aPath, { force: true });
            }
          }
        }

        return res.json({
          url: `/api/media/${finalFilename}`,
          mediaType,
          size: finalSize,
        });
      } catch (innerErr) {
        fs.rmSync(req.file.path, { force: true });
        return res.status(500).json({
          error: innerErr instanceof Error ? innerErr.message : 'Fayl yoxlanılarkən xəta baş verdi.',
        });
      }
    });
  });

  app.post('/api/upload/init', (req, res) => {
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
    const totalSize = Number(req.body?.totalSize || 0);
    const totalChunks = Number(req.body?.totalChunks || 0);
    const requestedTarget =
      typeof req.body?.targetFilename === 'string'
        ? path.basename(req.body.targetFilename.trim())
        : '';

    const resolved = resolveMediaKind(mimeType, fileName);
    if (!resolved) {
      return res.status(400).json({
        error: 'Yalnız JPG, PNG, WEBP, GIF, MP4, WEBM, MOV, MKV və səs faylları dəstəklənir.',
      });
    }
    if (!Number.isFinite(totalSize) || totalSize <= 0 || totalSize > MAX_VIDEO_BYTES) {
      return res.status(400).json({
        error: 'Fayl ölçüsü 0-dan böyük və maksimum 2 GB olmalıdır.',
      });
    }
    if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 1000) {
      return res.status(400).json({ error: 'Hissə sayı düzgün deyil.' });
    }

    let finalFilename = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${resolved.ext}`;
    if (requestedTarget && GENERATED_FILENAME_RE.test(requestedTarget)) {
      const existingPath = resolveExistingMediaPath(requestedTarget);
      if (existingPath) {
        const stat = fs.statSync(existingPath);
        return res.json({
          alreadyExists: true,
          url: `/api/media/${requestedTarget}`,
          mediaType: resolved.mediaType,
          size: stat.size,
        });
      }
      finalFilename = requestedTarget;
    }

    const uploadId = crypto.randomBytes(16).toString('hex');
    const dir = path.join(CHUNKS_TMP_DIR, uploadId);
    fs.mkdirSync(dir, { recursive: true });
    chunkSessions.set(uploadId, {
      dir,
      finalFilename,
      mediaType: resolved.mediaType,
      totalChunks,
      totalSize,
      createdAt: Date.now(),
    });

    return res.json({ uploadId, finalFilename });
  });

  app.post('/api/media/missing', (req, res) => {
    const rawUrls = Array.isArray(req.body?.urls) ? req.body.urls : [];
    const missing: string[] = [];
    const seen = new Set<string>();
    for (const item of rawUrls.slice(0, 150)) {
      if (typeof item !== 'string') continue;
      const clean = item.split('?')[0].trim();
      if (!clean.startsWith('/api/media/') || seen.has(clean)) continue;
      seen.add(clean);
      const filename = path.basename(clean.slice('/api/media/'.length));
      if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) continue;
      if (!resolveExistingMediaPath(filename)) {
        missing.push(clean);
      }
    }
    return res.json({ missing });
  });

  app.post(
    '/api/upload/chunk/:uploadId/:chunkIndex',
    express.raw({ type: 'application/octet-stream', limit: '10mb' }),
    async (req, res) => {
      const { uploadId, chunkIndex } = req.params;
      const session = chunkSessions.get(uploadId);
      if (!session) {
        return res.status(404).json({ error: 'Yükləmə sessiyası tapılmadı.' });
      }
      if (session.completing) {
        return res.status(409).json({ error: 'Yükləmə artıq tamamlanır.' });
      }
      const idx = Number(chunkIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= session.totalChunks) {
        return res.status(400).json({ error: 'Hissə indeksi yanlışdır.' });
      }
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        return res.status(400).json({ error: 'Boş hissə göndərildi.' });
      }
      try {
        session.createdAt = Date.now();
        await fs.promises.writeFile(path.join(session.dir, `${idx}.part`), buf);
        return res.json({ ok: true, index: idx });
      } catch {
        return res.status(500).json({ error: 'Hissə yazıla bilmədi.' });
      }
    }
  );

  app.post('/api/upload/complete/:uploadId', async (req, res) => {
    const { uploadId } = req.params;
    const alreadyDone = completedUploads.get(uploadId);
    if (alreadyDone) {
      return res.json({
        url: alreadyDone.url,
        mediaType: alreadyDone.mediaType,
        size: alreadyDone.size,
      });
    }
    const session = chunkSessions.get(uploadId);
    if (!session) {
      return res.status(404).json({ error: 'Yükləmə sessiyası tapılmadı.' });
    }
    if (session.completing) {
      return res.status(409).json({ error: 'Yükləmə artıq birləşdirilir.' });
    }
    session.completing = true;

    const finalPath = path.join(UPLOADS_DIR, session.finalFilename);
    let writeStream: fs.WriteStream | null = null;
    try {
      for (let i = 0; i < session.totalChunks; i++) {
        const partPath = path.join(session.dir, `${i}.part`);
        if (!fs.existsSync(partPath)) {
          session.completing = false;
          return res.status(400).json({ error: `Faylın ${i + 1}-ci hissəsi çatışmır.` });
        }
      }

      const stream = fs.createWriteStream(finalPath);
      writeStream = stream;
      const writeErrorPromise = new Promise<never>((_, reject) => {
        stream.once('error', reject);
      });

      for (let i = 0; i < session.totalChunks; i++) {
        const partPath = path.join(session.dir, `${i}.part`);
        await Promise.race([
          writeErrorPromise,
          (async () => {
            for await (const chunk of fs.createReadStream(partPath)) {
              if (!stream.write(chunk)) {
                await new Promise<void>((resolve) => stream.once('drain', resolve));
              }
            }
          })(),
        ]);
      }

      await Promise.race([
        writeErrorPromise,
        new Promise<void>((resolve) => {
          stream.end(() => resolve());
        }),
      ]);

      const stat = await fs.promises.stat(finalPath);
      fs.rmSync(session.dir, { recursive: true, force: true });
      chunkSessions.delete(uploadId);

      const resultPayload = {
        url: `/api/media/${session.finalFilename}`,
        mediaType: session.mediaType,
        size: stat.size,
      };
      completedUploads.set(uploadId, { ...resultPayload, createdAt: Date.now() });

      return res.json(resultPayload);
    } catch (err) {
      writeStream?.destroy();
      fs.rmSync(finalPath, { force: true });
      fs.rmSync(session.dir, { recursive: true, force: true });
      chunkSessions.delete(uploadId);
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Fayl birləşdirilərkən xəta baş verdi.',
      });
    }
  });

  function serveFileWithRange(
    req: express.Request,
    res: express.Response,
    filePath: string,
    contentType: string
  ) {
    let fileSize = 0;
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) {
        return res.status(404).send('Media not found');
      }
      fileSize = stat.size;
    } catch {
      return res.status(404).send('Media not found');
    }

    if (fileSize === 0) {
      res.writeHead(200, {
        'Content-Length': 0,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end();
      return;
    }

    const range = req.headers.range;

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
      if (!match) {
        res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const rawStart = match[1];
      const rawEnd = match[2];
      let start: number;
      let end: number;

      if (!rawStart && rawEnd) {
        const suffixLen = parseInt(rawEnd, 10);
        if (Number.isNaN(suffixLen) || suffixLen <= 0) {
          res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        start = Math.max(0, fileSize - suffixLen);
        end = fileSize - 1;
      } else {
        start = parseInt(rawStart, 10);
        end = rawEnd ? Math.min(fileSize - 1, parseInt(rawEnd, 10)) : fileSize - 1;
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start >= fileSize ||
        end < start
      ) {
        res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=86400',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.destroy();
    });
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }

  app.get('/api/audio-compat/:filename', async (req, res) => {
    const rawName = req.params.filename;
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      return res.status(400).send('Invalid filename');
    }
    const sourcePath = resolveExistingMediaPath(rawName);
    if (!sourcePath) {
      return res.status(404).send('Audio not found');
    }
    const ext = path.extname(sourcePath).toLowerCase();
    const allowedAudioExts = new Set([
      '.weba',
      '.ogg',
      '.webm',
      '.wav',
      '.aac',
      '.m4a',
      '.mp3',
    ]);
    if (!allowedAudioExts.has(ext)) {
      return res.status(400).send('Not an audio file');
    }
    if (ext === '.m4a') {
      return serveFileWithRange(req, res, sourcePath, 'audio/mp4');
    }

    const baseName = path.basename(sourcePath, ext);
    const compatName = `${baseName}.compat.m4a`;
    const compatPath = path.resolve(UPLOADS_DIR, compatName);
    if (!compatPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).send('Invalid path');
    }
    if (fs.existsSync(compatPath)) {
      return serveFileWithRange(req, res, compatPath, 'audio/mp4');
    }
    try {
      await transcodeVoiceToCleanM4a(sourcePath, compatPath);
      return serveFileWithRange(req, res, compatPath, 'audio/mp4');
    } catch (err) {
      console.warn('audio-compat fallback to original:', err);
      const origMime = EXT_TO_MIME[ext] || 'audio/webm';
      return serveFileWithRange(req, res, sourcePath, origMime);
    }
  });

  app.get('/api/media/:filename', (req, res) => {
    const rawName = req.params.filename;
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      return res.status(400).send('Invalid filename');
    }
    const filePath = resolveExistingMediaPath(rawName);
    if (!filePath) {
      return res.status(404).send('Media not found');
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = EXT_TO_MIME[ext] || 'application/octet-stream';
    return serveFileWithRange(req, res, filePath, contentType);
  });

  // TikTok-style VipAura logo + @username video watermark helpers & endpoints
  const VIPAURA_LOGO_DISK_PATHS = [
    path.resolve(
      process.cwd(),
      'public/assets/aistudio/file_000000002d6482109884b11465788ecd_b8535787.png'
    ),
    path.resolve(
      process.cwd(),
      'dist/assets/aistudio/file_000000002d6482109884b11465788ecd_b8535787.png'
    ),
  ];
  const WM_FONT_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

  function resolveVipAuraLogoPath(): string | null {
    for (const p of VIPAURA_LOGO_DISK_PATHS) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  function saveValidatedOverlayPng(rawBase64: unknown): string | null {
    if (typeof rawBase64 !== 'string' || !rawBase64.startsWith('data:image/png;base64,')) {
      return null;
    }
    const base64Body = rawBase64.slice('data:image/png;base64,'.length);
    if (!base64Body || base64Body.length > 2_800_000) return null;
    const buf = Buffer.from(base64Body, 'base64');
    // Verify PNG magic signature
    if (
      buf.length < 16 ||
      buf[0] !== 0x89 ||
      buf[1] !== 0x50 ||
      buf[2] !== 0x4e ||
      buf[3] !== 0x47
    ) {
      return null;
    }
    const outPath = path.join(CHUNKS_TMP_DIR, `wm-badge-${crypto.randomUUID()}.png`);
    fs.writeFileSync(outPath, buf);
    return outPath;
  }

  function runFfmpegWatermark(opts: {
    inputPath: string;
    outputPath: string;
    username: string;
    overlayPngPath: string | null;
  }): Promise<void> {
    return new Promise((resolve, reject) => {
      const cleanHandle =
        '@' +
        (opts.username || 'vipaura')
          .trim()
          .replace(/^@+/, '')
          .slice(0, 32)
          .replace(/[\r\n\t\0]/g, '');

      let args: string[];
      let tempTextFile: string | null = null;

      if (opts.overlayPngPath && fs.existsSync(opts.overlayPngPath)) {
        const filterComplex =
          "[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2[base];" +
          "[1:v][base]scale2ref=w=trunc(min(main_w*0.74\\,main_h*0.56)/2)*2:h=trunc(ow/mdar/2)*2[wm][ref];" +
          "[ref][wm]overlay=x='if(lt(mod(t\\,7)\\,3.5)\\,max(14\\,W*0.032)\\,W-w-max(14\\,W*0.032))':y='if(lt(mod(t\\,7)\\,3.5)\\,max(14\\,H*0.032)\\,H-h-max(18\\,H*0.048))':format=auto[v]";

        args = [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          opts.inputPath,
          '-i',
          opts.overlayPngPath,
          '-filter_complex',
          filterComplex,
          '-map',
          '[v]',
          '-map',
          '0:a?',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          opts.outputPath,
        ];
      } else {
        const logoPath = resolveVipAuraLogoPath();
        tempTextFile = path.join(CHUNKS_TMP_DIR, `wm-txt-${crypto.randomUUID()}.txt`);
        fs.writeFileSync(tempTextFile, `VipAura\n${cleanHandle}`, 'utf8');
        const escapedTxt = tempTextFile.replace(/\\/g, '/').replace(/:/g, '\\:');
        const fontArg = fs.existsSync(WM_FONT_PATH)
          ? `fontfile='${WM_FONT_PATH}':`
          : '';

        if (logoPath) {
          const filterComplex =
            "[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2[base];" +
            "[1:v][base]scale2ref=w=trunc(min(main_w*0.27\\,main_h*0.195)/2)*2:h=trunc(ow/mdar/2)*2[logo][ref];" +
            "[ref][logo]overlay=x='if(lt(mod(t\\,7)\\,3.5)\\,18\\,W-w-220)':y='if(lt(mod(t\\,7)\\,3.5)\\,18\\,H-h-26)':format=auto[vlogo];" +
            `[vlogo]drawtext=${fontArg}textfile='${escapedTxt}':fontsize=34:fontcolor=white@0.95:shadowcolor=black@0.75:shadowx=2:shadowy=2:x='if(lt(mod(t\\,7)\\,3.5)\\,max(24\\,W*0.31)\\,W-205)':y='if(lt(mod(t\\,7)\\,3.5)\\,32\\,H-96)'[v]`;
          args = [
            '-y',
            '-hide_banner',
            '-loglevel',
            'error',
            '-i',
            opts.inputPath,
            '-i',
            logoPath,
            '-filter_complex',
            filterComplex,
            '-map',
            '[v]',
            '-map',
            '0:a?',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '23',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            opts.outputPath,
          ];
        } else {
          const vf =
            `scale=trunc(iw/2)*2:trunc(ih/2)*2,` +
            `drawtext=${fontArg}textfile='${escapedTxt}':fontsize=24:fontcolor=white@0.95:box=1:boxcolor=black@0.48:boxborderw=10:x='if(lt(mod(t\\,7)\\,3.5)\\,20\\,W-text_w-20)':y='if(lt(mod(t\\,7)\\,3.5)\\,20\\,H-text_h-24)'`;
          args = [
            '-y',
            '-hide_banner',
            '-loglevel',
            'error',
            '-i',
            opts.inputPath,
            '-vf',
            vf,
            '-map',
            '0:v:0',
            '-map',
            '0:a?',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '23',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            opts.outputPath,
          ];
        }
      }

      const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      const timer = setTimeout(() => {
        proc.kill('SIGKILL');
      }, 120_000);

      proc.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 2000) stderr += chunk.toString('utf8');
      });

      proc.on('error', (err) => {
        clearTimeout(timer);
        if (tempTextFile) fs.rmSync(tempTextFile, { force: true });
        reject(err);
      });

      proc.on('close', (code) => {
        clearTimeout(timer);
        if (tempTextFile) fs.rmSync(tempTextFile, { force: true });
        if (code === 0 && fs.existsSync(opts.outputPath)) {
          resolve();
        } else {
          reject(new Error(stderr.trim() || `ffmpeg exited with code ${code}`));
        }
      });
    });
  }

  function streamWatermarkedFileAndCleanup(
    res: express.Response,
    outputPath: string,
    safeUser: string,
    cleanupPaths: string[]
  ) {
    let cleaned = false;
    const cleanupAll = () => {
      if (cleaned) return;
      cleaned = true;
      for (const p of cleanupPaths) {
        fs.rmSync(p, { force: true });
      }
    };

    try {
      const stat = fs.statSync(outputPath);
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="VipAura-${safeUser}.mp4"`,
        'Cache-Control': 'no-store',
      });
      const outStream = fs.createReadStream(outputPath);
      outStream.on('error', () => {
        cleanupAll();
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      res.on('close', cleanupAll);
      res.on('finish', cleanupAll);
      outStream.pipe(res);
    } catch {
      cleanupAll();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Video hazırlana bilmədi.' });
      }
    }
  }

  app.post('/api/video/watermark', async (req, res) => {
    const rawFilename =
      typeof req.body?.filename === 'string' ? req.body.filename.trim() : '';
    const username =
      typeof req.body?.username === 'string' ? req.body.username.trim() : 'vipaura';
    const safeUser = username.replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, '_') || 'video';

    if (!rawFilename || !/^[a-zA-Z0-9._-]+$/.test(rawFilename)) {
      return res.status(400).json({ error: 'Yanlış video fayl adı.' });
    }
    const inputPath = resolveExistingMediaPath(rawFilename);
    if (!inputPath) {
      return res.status(404).json({ error: 'Video tapılmadı.' });
    }

    const overlayPngPath = saveValidatedOverlayPng(req.body?.overlayPngBase64);
    const outputPath = path.join(CHUNKS_TMP_DIR, `wm-out-${crypto.randomUUID()}.mp4`);
    const cleanupPaths = [outputPath, ...(overlayPngPath ? [overlayPngPath] : [])];

    try {
      await runFfmpegWatermark({
        inputPath,
        outputPath,
        username,
        overlayPngPath,
      });
      streamWatermarkedFileAndCleanup(res, outputPath, safeUser, cleanupPaths);
    } catch (err) {
      for (const p of cleanupPaths) fs.rmSync(p, { force: true });
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Videoya loqo əlavə edilərkən xəta baş verdi.',
      });
    }
  });

  app.post(
    '/api/video/watermark-upload',
    upload.single('video'),
    async (req, res) => {
      const uploaded = req.file;
      if (!uploaded) {
        return res.status(400).json({ error: 'Video faylı göndərilmədi.' });
      }
      const username =
        typeof req.body?.username === 'string' ? req.body.username.trim() : 'vipaura';
      const safeUser = username.replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, '_') || 'video';

      const overlayPngPath = saveValidatedOverlayPng(req.body?.overlayPngBase64);
      const outputPath = path.join(CHUNKS_TMP_DIR, `wm-out-${crypto.randomUUID()}.mp4`);
      const cleanupPaths = [
        uploaded.path,
        outputPath,
        ...(overlayPngPath ? [overlayPngPath] : []),
      ];

      try {
        await runFfmpegWatermark({
          inputPath: uploaded.path,
          outputPath,
          username,
          overlayPngPath,
        });
        streamWatermarkedFileAndCleanup(res, outputPath, safeUser, cleanupPaths);
      } catch (err) {
        for (const p of cleanupPaths) fs.rmSync(p, { force: true });
        return res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Videoya loqo əlavə edilərkən xəta baş verdi.',
        });
      }
    }
  );

  // Smart Translation Endpoint (Gemini 4 Hydrogen)
  app.post('/api/ai/translate', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        return res
          .status(503)
          .json({ error: 'Tərcümə xidməti üçün API açarı konfiqurasiya edilməyib.' });
      }
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const targetLang =
        typeof req.body?.targetLang === 'string' && req.body.targetLang.trim()
          ? req.body.targetLang.trim()
          : 'Azərbaycan dili';

      if (!text || text.length > 4000) {
        return res.status(400).json({ error: 'Tərcümə üçün mətn düzgün deyil.' });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate the following chat message naturally into ${targetLang}. Return ONLY the translated text without quotes or explanations.\n\nMessage:\n${text}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const translatedText = (response.text || '').trim();
      if (!translatedText) {
        return res.status(502).json({ error: 'Tərcümə nəticəsi alınmadı.' });
      }
      return res.json({ translatedText });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Tərcümə zamanı xəta baş verdi.';
      return res.status(500).json({ error: message });
    }
  });

  // Voice-to-Text Transcription Endpoint (Gemini 3.5 Transcribe)
  app.post('/api/ai/transcribe', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        return res
          .status(503)
          .json({ error: 'Səsdən mətnə çevirmə üçün API açarı təyin edilməyib.' });
      }
      const audioUrl =
        typeof req.body?.audioUrl === 'string' ? req.body.audioUrl.trim() : '';
      if (!audioUrl.startsWith('/api/media/')) {
        return res.status(400).json({ error: 'Yalnız yüklənmiş səs faylları dəstəklənir.' });
      }
      const filename = audioUrl.replace('/api/media/', '');
      if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
        return res.status(400).json({ error: 'Fayl adı etibarsızdır.' });
      }
      const filePath = resolveExistingMediaPath(filename);
      if (!filePath) {
        return res.status(404).json({ error: 'Səs faylı tapılmadı.' });
      }

      const ext = path.extname(filePath).toLowerCase();
      const mimeType = EXT_TO_MIME[ext] || 'audio/webm';
      const audioBuffer = await fs.promises.readFile(filePath);
      const base64Audio = audioBuffer.toString('base64');

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Audio,
              },
            },
            {
              text: 'Transcribe this voice message accurately in the original spoken language (for example Azerbaijani, Turkish, English, or Russian). Return only the spoken text.',
            },
          ],
        },
      });

      const transcript = (response.text || '').trim();
      if (!transcript) {
        return res.status(502).json({ error: 'Səsdən mətn çıxarıla bilmədi.' });
      }
      return res.json({ transcript });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Səs çevrilərkən xəta baş verdi.';
      return res.status(500).json({ error: message });
    }
  });

  // Multimodal Safety Moderation Endpoint (Live Streams & Video Uploads)
  const liveModerationBans = new Map<string, number>();

  const deleteLocalUploadedMedia = (mediaUrl: string): boolean => {
    if (!mediaUrl.startsWith('/api/media/')) return false;
    const rawName = mediaUrl.slice('/api/media/'.length).split('?')[0];
    const safeName = path.basename(rawName);
    if (!/^[a-zA-Z0-9._-]+$/.test(safeName)) return false;
    let deleted = false;
    for (const dir of [UPLOADS_DIR, DIST_UPLOADS_DIR]) {
      const candidate = path.join(dir, safeName);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          fs.unlinkSync(candidate);
          deleted = true;
        }
      } catch {
        // ignore deletion errors
      }
    }
    return deleted;
  };

  app.post('/api/moderation/scan-frames', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Təhlükəsizlik yoxlaması üçün server API açarı konfiqurasiya edilməyib.',
        });
      }

      const rawFrames = Array.isArray(req.body?.frames) ? req.body.frames : [];
      const context = req.body?.context === 'live' ? 'live' : 'video';
      const mediaUrl =
        typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim().slice(0, 1000) : '';
      const streamId =
        typeof req.body?.streamId === 'string' ? req.body.streamId.trim().slice(0, 128) : '';

      const parsedFrames: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }[] = [];
      for (const item of rawFrames.slice(0, 6)) {
        if (typeof item !== 'string' || item.length < 32 || item.length > 750_000) continue;
        const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(item.trim());
        if (match) {
          const rawMime = match[1].toLowerCase();
          const mimeType: 'image/jpeg' | 'image/png' | 'image/webp' =
            rawMime === 'image/png'
              ? 'image/png'
              : rawMime === 'image/webp'
                ? 'image/webp'
                : 'image/jpeg';
          parsedFrames.push({ mimeType, data: match[2] });
        } else if (/^[A-Za-z0-9+/=]+$/.test(item.trim())) {
          parsedFrames.push({ mimeType: 'image/jpeg', data: item.trim() });
        }
      }

      if (parsedFrames.length === 0) {
        return res.status(400).json({ error: 'Yoxlama üçün etibarlı kadr göndərilmədi.' });
      }

      const inputContents = [
        ...parsedFrames.map((f) => ({
          type: 'image' as const,
          mime_type: f.mimeType,
          data: f.data,
        })),
        {
          type: 'text' as const,
          text:
            'Inspect these video/live frames strictly under VipAura safety policy. ' +
            'Flag ONLY if ANY frame shows: ' +
            '(1) explicit nudity or exposed intimate/private body parts (genitals, bare female breasts/nipples, bare buttocks), OR ' +
            '(2) underwear / lingerie / bra / panties / briefs / boxers worn visibly as exposed attire. ' +
            'Do NOT flag normal clothed people, faces, hands, normal streetwear/dresses/shirts, scenery, or dark/empty frames. ' +
            'Set flagged=true ONLY when confidence >= 0.72 and a real violation is clearly visible. ' +
            'Return JSON with flagged, category ("clean" | "nudity" | "intimate_parts" | "underwear"), confidence (0..1), and reasonAz (concise Azerbaijani explanation if flagged, empty string if clean).',
        },
      ];

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        store: false,
        system_instruction:
          'You are a strict visual content safety classifier. Be accurate and conservative against false positives on normal clothing, while strictly catching nudity, exposed intimate areas, and visible underwear/lingerie.',
        input: inputContents,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              flagged: { type: 'boolean' },
              category: {
                type: 'string',
                enum: ['clean', 'nudity', 'intimate_parts', 'underwear'],
              },
              confidence: { type: 'number' },
              reasonAz: { type: 'string' },
            },
            required: ['flagged', 'category', 'confidence', 'reasonAz'],
            additionalProperties: false,
          },
        },
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Moderation cavabı alınmadı.' });
      }

      const parsed = JSON.parse(rawText) as {
        flagged?: boolean;
        category?: string;
        confidence?: number;
        reasonAz?: string;
      };

      const confidence =
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? Math.max(0, Math.min(1, parsed.confidence))
          : 0;
      const category =
        parsed.category === 'nudity' ||
        parsed.category === 'intimate_parts' ||
        parsed.category === 'underwear'
          ? parsed.category
          : 'clean';
      const flagged = Boolean(parsed.flagged) && category !== 'clean' && confidence >= 0.7;

      let deletedMedia = false;
      if (flagged && context === 'video' && mediaUrl) {
        deletedMedia = deleteLocalUploadedMedia(mediaUrl);
      }

      if (flagged && context === 'live' && streamId) {
        const activeRoom = liveRooms.get(streamId);
        if (activeRoom) {
          liveModerationBans.set(activeRoom.hostUid, Date.now() + 48 * 60 * 60 * 1000);
          sendToTargets(getRoomRecipientUids(activeRoom), {
            type: 'live:ended',
            streamId,
            reason: 'moderation',
          });
          liveRooms.delete(streamId);
        }
      }

      return res.json({
        flagged,
        category,
        confidence,
        reasonAz:
          flagged
            ? (typeof parsed.reasonAz === 'string' && parsed.reasonAz.trim()) ||
              'Çılpaq və ya alt paltarı / intim görüntülər aşkarlandı (Spam).'
            : '',
        deletedMedia,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Təhlükəsizlik yoxlaması zamanı xəta baş verdi.';
      return res.status(500).json({ error: message });
    }
  });

  // =========================================================================
  // Head Admin ONLY (anarm303@gmail.com) Gemini AI Studio endpoint
  // Strictly verifies Firebase ID token signature & claims server-side.
  // =========================================================================
  const HEAD_ADMIN_EMAIL = 'anarm303@gmail.com';
  const FIREBASE_PROJECT_ID = (() => {
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      const rawCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
      return typeof rawCfg.projectId === 'string' ? rawCfg.projectId.trim() : '';
    } catch {
      return (process.env.FIREBASE_PROJECT_ID || '').trim();
    }
  })();

  let cachedGoogleCerts: { certs: Record<string, string>; expiresAtMs: number } = {
    certs: {},
    expiresAtMs: 0,
  };

  async function getFirebasePublicCerts(): Promise<Record<string, string>> {
    const now = Date.now();
    if (cachedGoogleCerts.expiresAtMs > now && Object.keys(cachedGoogleCerts.certs).length > 0) {
      return cachedGoogleCerts.certs;
    }
    const certRes = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
    );
    if (!certRes.ok) {
      throw new Error('Autentifikasiya sertifikatları yüklənə bilmədi.');
    }
    const certs = (await certRes.json()) as Record<string, string>;
    const cacheControl = certRes.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
    cachedGoogleCerts = {
      certs,
      expiresAtMs: now + maxAgeSec * 1000,
    };
    return certs;
  }

  function decodeBase64UrlJson<T>(segment: string): T {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf-8')) as T;
  }

  async function verifyHeadAdminBearerToken(
    req: express.Request,
    res: express.Response
  ): Promise<{ uid: string; email: string } | null> {
    if (!FIREBASE_PROJECT_ID) {
      res.status(500).json({ error: 'Server Firebase layihə konfiqurasiyası tapılmadı.' });
      return null;
    }
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Giriş tələb olunur (token yoxdur).' });
      return null;
    }
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      res.status(401).json({ error: 'Keçərsiz autentifikasiya tokeni.' });
      return null;
    }

    try {
      const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(parts[0]);
      if (header.alg !== 'RS256' || !header.kid) {
        res.status(401).json({ error: 'Token formatı dəstəklənmir.' });
        return null;
      }

      const certs = await getFirebasePublicCerts();
      const certPem = certs[header.kid];
      if (!certPem) {
        // Force one refresh in case Google rotated keys
        cachedGoogleCerts.expiresAtMs = 0;
        const freshCerts = await getFirebasePublicCerts();
        if (!freshCerts[header.kid]) {
          res.status(401).json({ error: 'Token imzası təsdiqlənmədi (naməlum açar).' });
          return null;
        }
      }
      const activeCert = cachedGoogleCerts.certs[header.kid];
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      verifier.end();
      const sigNormalized = parts[2].replace(/-/g, '+').replace(/_/g, '/');
      const sigPadded = sigNormalized.padEnd(
        sigNormalized.length + ((4 - (sigNormalized.length % 4)) % 4),
        '='
      );
      const sigValid = verifier.verify(activeCert, Buffer.from(sigPadded, 'base64'));
      if (!sigValid) {
        res.status(401).json({ error: 'Token imzası etibarsızdır.' });
        return null;
      }

      const payload = decodeBase64UrlJson<{
        iss?: string;
        aud?: string;
        sub?: string;
        exp?: number;
        iat?: number;
        email?: string;
        email_verified?: boolean;
      }>(parts[1]);

      const nowSec = Math.floor(Date.now() / 1000);
      const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
      if (
        payload.iss !== expectedIss ||
        payload.aud !== FIREBASE_PROJECT_ID ||
        typeof payload.sub !== 'string' ||
        payload.sub.length < 1 ||
        typeof payload.exp !== 'number' ||
        payload.exp <= nowSec ||
        typeof payload.iat !== 'number' ||
        payload.iat > nowSec + 120
      ) {
        res.status(401).json({ error: 'Sessiyanın vaxtı bitib və ya token etibarsızdır.' });
        return null;
      }

      const tokenEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
      if (payload.email_verified !== true || tokenEmail !== HEAD_ADMIN_EMAIL) {
        res.status(403).json({
          error: 'Bu Gemini AI bölməsi yalnız Baş Admin (anarm303@gmail.com) üçündür.',
        });
        return null;
      }

      return { uid: payload.sub, email: tokenEmail };
    } catch {
      res.status(401).json({ error: 'Token yoxlanarkən xəta baş verdi.' });
      return null;
    }
  }

  const ALLOWED_ANNOUNCEMENT_TYPES = new Set(['info', 'update', 'warning', 'urgent']);
  const ALLOWED_BANNER_ACCENTS = new Set(['sky', 'emerald', 'amber', 'rose', 'violet']);
  const ALLOWED_FEATURE_KEYS = [
    'reelsEnabled',
    'storiesEnabled',
    'liveEnabled',
    'giftsEnabled',
    'uploadsEnabled',
    'commentsEnabled',
    'dmsEnabled',
    'registrationEnabled',
  ] as const;

  function sanitizeAdminString(val: unknown, maxLen: number): string | undefined {
    if (typeof val !== 'string') return undefined;
    const cleaned = val
      .replace(/<[^>]*>/g, '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .trim()
      .slice(0, maxLen);
    return cleaned;
  }

  function sanitizeProposedAppConfigPatch(raw: unknown): Record<string, unknown> | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const src = raw as Record<string, unknown>;
    const patch: Record<string, unknown> = {};

    const appVersion = sanitizeAdminString(src.appVersion, 24);
    if (appVersion && /^[0-9a-zA-Z._-]+$/.test(appVersion)) patch.appVersion = appVersion;

    if (typeof src.maintenanceMode === 'boolean') patch.maintenanceMode = src.maintenanceMode;

    const maintenanceTitle = sanitizeAdminString(src.maintenanceTitle, 80);
    if (maintenanceTitle !== undefined) patch.maintenanceTitle = maintenanceTitle;

    const maintenanceMessage = sanitizeAdminString(src.maintenanceMessage, 300);
    if (maintenanceMessage !== undefined) patch.maintenanceMessage = maintenanceMessage;

    if (typeof src.announcementEnabled === 'boolean') {
      patch.announcementEnabled = src.announcementEnabled;
    }

    const announcementTitle = sanitizeAdminString(src.announcementTitle, 80);
    if (announcementTitle !== undefined) patch.announcementTitle = announcementTitle;

    const announcementMessage = sanitizeAdminString(src.announcementMessage, 300);
    if (announcementMessage !== undefined) patch.announcementMessage = announcementMessage;

    if (typeof src.announcementType === 'string' && ALLOWED_ANNOUNCEMENT_TYPES.has(src.announcementType)) {
      patch.announcementType = src.announcementType;
    }

    if (typeof src.bannerAccent === 'string' && ALLOWED_BANNER_ACCENTS.has(src.bannerAccent)) {
      patch.bannerAccent = src.bannerAccent;
    }

    if (src.features && typeof src.features === 'object' && !Array.isArray(src.features)) {
      const fSrc = src.features as Record<string, unknown>;
      const fPatch: Record<string, boolean> = {};
      for (const k of ALLOWED_FEATURE_KEYS) {
        if (typeof fSrc[k] === 'boolean') {
          fPatch[k] = fSrc[k];
        }
      }
      if (Object.keys(fPatch).length > 0) {
        patch.features = fPatch;
      }
    }

    const changelogEntry = sanitizeAdminString(src.changelogEntry, 180);
    if (changelogEntry) {
      patch.changelogEntry = changelogEntry;
    }

    return Object.keys(patch).length > 0 ? patch : null;
  }

  app.post('/api/admin/gemini-assistant', async (req, res) => {
    const verifiedAdmin = await verifyHeadAdminBearerToken(req, res);
    if (!verifiedAdmin) return;

    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Serverdə Gemini API açarı (GEMINI_API_KEY) konfiqurasiya edilməyib.',
      });
    }

    try {
      const body = (req.body || {}) as {
        message?: unknown;
        errorLog?: unknown;
        currentConfig?: unknown;
        history?: unknown;
      };

      const message = sanitizeAdminString(body.message, 4000) || '';
      const errorLog = sanitizeAdminString(body.errorLog, 4000) || '';
      if (!message && !errorLog) {
        return res.status(400).json({ error: 'Zəhmət olmasa sorğu və ya xəta mətni yazın.' });
      }

      const safeHistory: Array<{ role: string; text: string }> = [];
      if (Array.isArray(body.history)) {
        for (const item of body.history.slice(-10)) {
          if (!item || typeof item !== 'object') continue;
          const h = item as { role?: unknown; text?: unknown };
          const role = h.role === 'assistant' ? 'assistant' : 'user';
          const text = sanitizeAdminString(h.text, 1200);
          if (text) safeHistory.push({ role, text });
        }
      }

      const configSnapshot =
        body.currentConfig && typeof body.currentConfig === 'object'
          ? JSON.stringify(body.currentConfig).slice(0, 3000)
          : '{}';

      const systemInstruction = [
        'Sən FORSAJ / VipAura sosial şəbəkə tətbiqinin yalnız Baş Admini (anarm303@gmail.com) üçün daxili Gemini AI köməkçisisən.',
        'Bütün cavabların təbii, aydın və peşəkar Azərbaycan dilində olmalıdır.',
        'Sənin 2 əsas vəzifən var:',
        '1) ANINDA CANLI DƏYİŞİKLİKLƏR: Admin bir funksiya açmaq/bağlamaq, texniki işlər (maintenance) rejimi, yeniləmə elanı, versiya nömrəsi, elan rəngi/tipi və ya changelog qeydi istəyəndə, uyğun təhlükəsiz suggestedPatch obyektini doldur. Admin bunu təsdiqlədikdə Firestore (appConfig/live) vasitəsilə bütün istifadəçilərə anında tətbiq olunacaq.',
        '2) XƏTA / BAQ TƏHLİLİ: Admin xəta loqu, Firestore permission error və ya tətbiq problemi göndərəndə, səbəbini sadə izah et, lazımdırsa bugFixStepsAz siyahısında konkret düzəliş addımları ver. Əgər istənilən dəyişiklik mənbə kodu (React/TypeScript/Firestore rules/server) dəyişdirilməsini və yenidən deploy tələb edirsə, requiresCodeDeploy: true qoy və bunu dürüst bildir (web admin paneldən diskdəki kodu birbaşa dəyişmək mümkün deyil, ancaq canlı ayarları anında dəyişmək mümkündür).',
        'Heç vaxt HTML, JavaScript və ya təhlükəli mətn yaratma.',
        'Mövcud suggestedPatch sahələri: appVersion (məs: "2.4.0"), maintenanceMode (bool), maintenanceTitle, maintenanceMessage, announcementEnabled (bool), announcementTitle, announcementMessage, announcementType ("info"|"update"|"warning"|"urgent"), bannerAccent ("sky"|"emerald"|"amber"|"rose"|"violet"), features ({ reelsEnabled, storiesEnabled, liveEnabled, giftsEnabled, uploadsEnabled, commentsEnabled, dmsEnabled, registrationEnabled } - yalnız dəyişilən açarları yaz), changelogEntry (qısa 1 cümləlik yeniləmə qeydi).',
        'Əgər heç bir canlı konfiqurasiya dəyişikliyi lazım deyilsə, hasPatch: false et və suggestedPatch sahələrini boş burax.',
      ].join('\n');

      const promptParts = [
        `Cari canlı konfiqurasiya (appConfig/live): ${configSnapshot}`,
      ];
      if (safeHistory.length > 0) {
        promptParts.push(
          'Əvvəlki söhbət:\n' +
            safeHistory.map((h) => `${h.role === 'assistant' ? 'AI' : 'Admin'}: ${h.text}`).join('\n')
        );
      }
      if (message) {
        promptParts.push(`Adminin sorğusu: ${message}`);
      }
      if (errorLog) {
        promptParts.push(`Yapışdırılmış xəta / baq loqu:\n${errorLog}`);
      }

      const responseSchema = {
        type: 'object',
        properties: {
          replyAz: { type: 'string' },
          hasPatch: { type: 'boolean' },
          requiresCodeDeploy: { type: 'boolean' },
          actionSummaryAz: {
            type: 'array',
            items: { type: 'string' },
          },
          bugFixStepsAz: {
            type: 'array',
            items: { type: 'string' },
          },
          suggestedPatch: {
            type: 'object',
            properties: {
              appVersion: { type: 'string' },
              maintenanceMode: { type: 'boolean' },
              maintenanceTitle: { type: 'string' },
              maintenanceMessage: { type: 'string' },
              announcementEnabled: { type: 'boolean' },
              announcementTitle: { type: 'string' },
              announcementMessage: { type: 'string' },
              announcementType: {
                type: 'string',
                enum: ['info', 'update', 'warning', 'urgent'],
              },
              bannerAccent: {
                type: 'string',
                enum: ['sky', 'emerald', 'amber', 'rose', 'violet'],
              },
              changelogEntry: { type: 'string' },
              features: {
                type: 'object',
                properties: {
                  reelsEnabled: { type: 'boolean' },
                  storiesEnabled: { type: 'boolean' },
                  liveEnabled: { type: 'boolean' },
                  giftsEnabled: { type: 'boolean' },
                  uploadsEnabled: { type: 'boolean' },
                  commentsEnabled: { type: 'boolean' },
                  dmsEnabled: { type: 'boolean' },
                  registrationEnabled: { type: 'boolean' },
                },
              },
            },
          },
        },
        required: ['replyAz', 'hasPatch', 'requiresCodeDeploy', 'actionSummaryAz', 'bugFixStepsAz'],
      };

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: systemInstruction,
        input: promptParts.join('\n\n'),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Gemini AI boş cavab qaytardı. Yenidən cəhd edin.' });
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return res.json({
          replyAz: rawText.slice(0, 2500),
          suggestedPatch: null,
          actionSummaryAz: [],
          bugFixStepsAz: [],
          requiresCodeDeploy: false,
          modelUsed: 'gemini-helium',
        });
      }

      const cleanPatch =
        parsed.hasPatch === true ? sanitizeProposedAppConfigPatch(parsed.suggestedPatch) : null;

      const cleanActionSummary = Array.isArray(parsed.actionSummaryAz)
        ? parsed.actionSummaryAz
            .map((s) => sanitizeAdminString(s, 180))
            .filter((s): s is string => Boolean(s))
            .slice(0, 8)
        : [];

      const cleanBugFixSteps = Array.isArray(parsed.bugFixStepsAz)
        ? parsed.bugFixStepsAz
            .map((s) => sanitizeAdminString(s, 260))
            .filter((s): s is string => Boolean(s))
            .slice(0, 8)
        : [];

      return res.json({
        replyAz: sanitizeAdminString(parsed.replyAz, 3000) || 'Sorğu təhlil edildi.',
        suggestedPatch: cleanPatch,
        actionSummaryAz: cleanActionSummary,
        bugFixStepsAz: cleanBugFixSteps,
        requiresCodeDeploy: parsed.requiresCodeDeploy === true,
        modelUsed: 'gemini-helium',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini AI sorğusu zamanı xəta baş verdi.';
      const statusCode =
        /429|quota|rate/i.test(msg)
          ? 429
          : /401|403|api key|unauth/i.test(msg)
            ? 403
            : /400|invalid/i.test(msg)
              ? 400
              : 500;
      const friendlyAz =
        statusCode === 429
          ? 'Gemini API sorğu limiti dolub. Biraz sonra yenidən cəhd edin.'
          : statusCode === 403
            ? 'Gemini API icazəsi və ya açarı ilə bağlı problem var.'
            : msg;
      return res.status(statusCode).json({ error: friendlyAz });
    }
  });

  // Real Trending Music & Search API (50K+ real tracks via iTunes Search + curated trending categories)
  interface ServerMusicTrack {
    id: string;
    title: string;
    artist: string;
    artworkUrl: string;
    previewUrl: string;
    genre: string;
    durationMs: number;
    category: string;
    playsLabel: string;
  }

  const MUSIC_CATEGORY_TERMS: Record<string, string[][]> = {
    all: [
      ['Uzeyir Mehdizade', 'Miro', 'Hiss', 'Jah Khalib', 'JONY', 'Semicenk', 'Mert Demir', 'The Weeknd'],
      ['Roya', 'Rauf Faik', 'BLOK3', 'Lvbel C5', 'Billie Eilish', 'Sabrina Carpenter', 'Kordhell', 'Travis Scott'],
      ['Ayaz Babayev', 'Reynmen', 'Edis', 'Dua Lipa', 'Central Cee', 'DVRST', 'Calvin Harris', 'SZA'],
      ['Miri Yusif', 'Tarkan', 'Sezen Aksu', 'Bruno Mars', 'Taylor Swift', 'Imagine Dragons', 'Fred again', 'Drake'],
    ],
    az: [
      ['Uzeyir Mehdizade', 'Hiss', 'Miro', 'Roya', 'Ayaz Babayev', 'Miri Yusif'],
      ['Jah Khalib', 'JONY', 'Rauf Faik', 'Elman', 'Tural Sedali', 'Nefes'],
      ['Eyyub Yaqubov', 'Zulfiyye Xanbabayeva', 'Aygün Kazımova', 'Cinare Melikzade', 'Perviz Bulbule', 'Orxan Lokbatanli'],
    ],
    tr: [
      ['Semicenk', 'Mert Demir', 'BLOK3', 'Lvbel C5', 'Reynmen', 'Edis'],
      ['Mabel Matiz', 'Tarkan', 'Sezen Aksu', 'Hande Yener', 'Uzi', 'Cakal'],
      ['Murat Boz', 'Simge', 'Duman', 'Mor ve Otesi', 'Ati242', 'Aleyna Tilki'],
    ],
    global: [
      ['The Weeknd', 'Billie Eilish', 'Sabrina Carpenter', 'Dua Lipa', 'Bruno Mars', 'Lady Gaga'],
      ['Taylor Swift', 'Ariana Grande', 'Coldplay', 'Ed Sheeran', 'Harry Styles', 'Miley Cyrus'],
      ['Bad Bunny', 'Karol G', 'Post Malone', 'Olivia Rodrigo', 'Benson Boone', 'Teddy Swims'],
    ],
    phonk: [
      ['Kordhell', 'DVRST', 'INTERWORLD', 'Hensonn', 'Ghostface Playa', 'Freddie Dredd'],
      ['MC Orsen', 'MoonDeity', 'Pharmacist', 'SXMPRA', 'PlayaPhonk', 'Slowboy'],
    ],
    hiphop: [
      ['Travis Scott', 'Central Cee', 'Kendrick Lamar', 'Drake', 'Metro Boomin', 'Future'],
      ['Eminem', '21 Savage', 'Playboi Carti', 'Kanye West', '50 Cent', 'Snoop Dogg'],
    ],
    club: [
      ['Calvin Harris', 'Fred again', 'Tiesto', 'David Guetta', 'Peggy Gou', 'Fisher'],
      ['Avicii', 'Swedish House Mafia', 'Martin Garrix', 'Alok', 'Anyma', 'Skrillex'],
    ],
    chill: [
      ['SZA', 'Frank Ocean', 'Lana Del Rey', 'Cigarettes After Sex', 'Arctic Monkeys', 'Joji'],
      ['The Neighbourhood', 'Tame Impala', 'Glass Animals', 'Khalid', 'Hozier', 'Daniel Caesar'],
    ],
  };

  const musicApiCache = new Map<string, { expiresAt: number; tracks: ServerMusicTrack[] }>();

  const formatPlaysLabel = (seedNum: number) => {
    const k = 120 + (seedNum % 8900);
    if (k >= 1000) {
      return `${(k / 1000).toFixed(1)}M`;
    }
    return `${k}K`;
  };

  const fetchItunesBatch = async (
    term: string,
    category: string,
    perTermLimit = 12
  ): Promise<ServerMusicTrack[]> => {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      term
    )}&entity=song&media=music&limit=${perTermLimit}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) return [];
      const json = (await resp.json()) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
          artworkUrl100?: string;
          previewUrl?: string;
          primaryGenreName?: string;
          trackTimeMillis?: number;
        }>;
      };
      if (!Array.isArray(json.results)) return [];
      return json.results
        .filter((item) => Boolean(item.trackId && item.trackName && item.artistName && item.previewUrl))
        .map((item) => {
          const trackId = Number(item.trackId);
          const rawArt = String(item.artworkUrl100 || '');
          const artworkUrl = rawArt
            ? rawArt.replace(/100x100bb\.(jpg|png|webp)/i, '300x300bb.$1')
            : '';
          return {
            id: `itunes_${trackId}`,
            title: String(item.trackName).trim(),
            artist: String(item.artistName).trim(),
            artworkUrl,
            previewUrl: String(item.previewUrl),
            genre: String(item.primaryGenreName || 'Pop'),
            durationMs: Number(item.trackTimeMillis || 30000),
            category,
            playsLabel: formatPlaysLabel(trackId),
          };
        });
    } catch {
      return [];
    } finally {
      clearTimeout(timeout);
    }
  };

  app.get('/api/music/trending', async (req, res) => {
    const rawCat = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : 'all';
    const category = MUSIC_CATEGORY_TERMS[rawCat] ? rawCat : 'all';
    const page = Math.max(0, Math.min(25, Number(req.query.page || 0) || 0));
    const limit = Math.max(10, Math.min(60, Number(req.query.limit || 40) || 40));

    const cacheKey = `trending:${category}:${page}`;
    const now = Date.now();
    const cached = musicApiCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return res.json({
        category,
        page,
        totalCatalogCount: 50000,
        tracks: cached.tracks.slice(0, limit),
        hasMore: page < 20,
      });
    }

    const batches = MUSIC_CATEGORY_TERMS[category];
    const terms = batches[page % batches.length];
    const perTerm = Math.max(6, Math.ceil(limit / Math.max(1, terms.length)) + 2);
    const settled = await Promise.all(terms.map((t) => fetchItunesBatch(t, category, perTerm)));

    // Interleave artist results so trending list stays diverse & TikTok-like
    const seenIds = new Set<string>();
    const interleaved: ServerMusicTrack[] = [];
    const maxLen = Math.max(0, ...settled.map((list) => list.length));
    for (let i = 0; i < maxLen; i++) {
      for (const list of settled) {
        const item = list[i];
        if (!item || seenIds.has(item.id)) continue;
        seenIds.add(item.id);
        interleaved.push(item);
      }
    }

    if (interleaved.length > 0) {
      musicApiCache.set(cacheKey, {
        expiresAt: now + 15 * 60 * 1000,
        tracks: interleaved,
      });
    }

    return res.json({
      category,
      page,
      totalCatalogCount: 50000,
      tracks: interleaved.slice(0, limit),
      hasMore: page < 20,
    });
  });

  app.get('/api/music/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const limit = Math.max(10, Math.min(60, Number(req.query.limit || 40) || 40));
    if (!q) {
      return res.json({ query: '', totalCatalogCount: 50000, tracks: [] });
    }
    const cacheKey = `search:${q.toLowerCase()}:${limit}`;
    const now = Date.now();
    const cached = musicApiCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return res.json({
        query: q,
        totalCatalogCount: 50000,
        tracks: cached.tracks,
      });
    }

    const tracks = await fetchItunesBatch(q, 'search', limit);
    if (tracks.length > 0) {
      musicApiCache.set(cacheKey, {
        expiresAt: now + 15 * 60 * 1000,
        tracks,
      });
    }

    return res.json({
      query: q,
      totalCatalogCount: 50000,
      tracks,
    });
  });

  let firebaseProjectId = '';
  try {
    const rawCfg = fs.readFileSync(
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      'utf8'
    );
    const parsedCfg = JSON.parse(rawCfg) as { projectId?: string };
    firebaseProjectId = typeof parsedCfg.projectId === 'string' ? parsedCfg.projectId : '';
  } catch {
    firebaseProjectId = '';
  }

  let googleCertsCache: { certs: Record<string, string>; expiresAt: number } = {
    certs: {},
    expiresAt: 0,
  };

  const getGooglePublicCerts = async (): Promise<Record<string, string>> => {
    const now = Date.now();
    if (now < googleCertsCache.expiresAt && Object.keys(googleCertsCache.certs).length > 0) {
      return googleCertsCache.certs;
    }
    const resp = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
    );
    if (!resp.ok) {
      throw new Error('Failed to fetch Firebase public certs');
    }
    const certs = (await resp.json()) as Record<string, string>;
    const cc = resp.headers.get('cache-control') || '';
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.max(300, Math.min(21600, Number(maxAgeMatch[1]))) : 3600;
    googleCertsCache = {
      certs,
      expiresAt: now + maxAgeSec * 1000,
    };
    return certs;
  };

  const verifyFirebaseIdTokenPayload = async (
    token: string
  ): Promise<{ uid: string; email: string; emailVerified: boolean } | null> => {
    if (!token || !firebaseProjectId) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
      if (header.alg !== 'RS256' || !header.kid) return null;
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        aud?: string;
        iss?: string;
        sub?: string;
        email?: string;
        email_verified?: boolean;
        exp?: number;
        iat?: number;
      };
      const nowSec = Math.floor(Date.now() / 1000);
      if (payload.aud !== firebaseProjectId) return null;
      if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
      if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
      if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) {
        return null;
      }
      const certs = await getGooglePublicCerts();
      const certPem = certs[header.kid];
      if (!certPem) return null;
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      verifier.end();
      const valid = verifier.verify(certPem, Buffer.from(parts[2], 'base64url'));
      if (!valid) return null;
      return {
        uid: payload.sub,
        email: typeof payload.email === 'string' ? payload.email.toLowerCase() : '',
        emailVerified: payload.email_verified === true,
      };
    } catch {
      return null;
    }
  };

  const verifyFirebaseIdToken = async (token: string): Promise<string | null> => {
    const info = await verifyFirebaseIdTokenPayload(token);
    return info ? info.uid : null;
  };

  const isPrivateOrBlockedIp = (ipRaw: string): boolean => {
    const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (ip.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(ip.slice(7));
    }
    const ver = net.isIP(ip);
    if (ver === 4) {
      const octets = ip.split('.').map((n) => Number(n));
      if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
        return true;
      }
      const [a, b] = octets;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a >= 224) return true;
      return false;
    }
    if (ver === 6) {
      if (ip === '::' || ip === '::1') return true;
      if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // unique local
      if (/^fe[89ab]/.test(ip)) return true; // link-local
      if (ip.startsWith('ff')) return true; // multicast
      return false;
    }
    return true;
  };

  const assertSafePublicUrl = async (rawUrl: string): Promise<URL> => {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('Düzgün URL formatı deyil.');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Yalnız http:// və https:// linkləri dəstəklənir.');
    }
    const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal'
    ) {
      throw new Error('Bu ünvandan fayl yüklənməsinə icazə verilmir.');
    }
    if (net.isIP(host)) {
      if (isPrivateOrBlockedIp(host)) {
        throw new Error('Bu IP ünvanından fayl yüklənməsinə icazə verilmir.');
      }
      return parsed;
    }
    const records = await dns.promises.lookup(host, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      throw new Error('Linkin domeni tapılmadı.');
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('Bu ünvandan fayl yüklənməsinə icazə verilmir.');
      }
    }
    return parsed;
  };

  const unwrapRedirectUrl = (rawUrl: string): string => {
    let current = rawUrl.trim();
    if (current.startsWith('//')) current = `https:${current}`;
    for (let i = 0; i < 3; i++) {
      let parsed: URL;
      try {
        parsed = new URL(current);
      } catch {
        break;
      }
      const next =
        parsed.searchParams.get('imgurl') ||
        parsed.searchParams.get('mediaurl') ||
        parsed.searchParams.get('img_url') ||
        parsed.searchParams.get('murl') ||
        (parsed.pathname === '/url' ? parsed.searchParams.get('url') || parsed.searchParams.get('q') : null);
      if (next && /^https?:\/\//i.test(next.trim())) {
        current = next.trim();
        continue;
      }
      break;
    }
    return current;
  };

  const decodeHtmlAttr = (s: string): string =>
    s
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .trim();

  const extractMediaCandidatesFromHtml = (
    html: string,
    pageUrl: string,
    allowVideo: boolean
  ): string[] => {
    const candidates: string[] = [];
    const pushCandidate = (raw?: string | null) => {
      if (!raw) return;
      const decoded = decodeHtmlAttr(raw);
      if (!decoded || decoded.startsWith('data:') || decoded.startsWith('javascript:')) return;
      try {
        const abs = new URL(decoded, pageUrl).toString();
        if (/^https?:\/\//i.test(abs) && !candidates.includes(abs)) {
          candidates.push(abs);
        }
      } catch {
        // ignore invalid relative url
      }
    };

    const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
    const byKey = new Map<string, string[]>();
    for (const tag of metaTags) {
      const propMatch = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag);
      const contentMatch = /\bcontent\s*=\s*["']([^"']+)["']/i.exec(tag);
      if (!propMatch || !contentMatch) continue;
      const key = propMatch[1].trim().toLowerCase();
      const val = contentMatch[1].trim();
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(val);
    }

    const keysOrder = [
      ...(allowVideo
        ? ['og:video:secure_url', 'og:video:url', 'og:video', 'twitter:player:stream']
        : []),
      'og:image:secure_url',
      'og:image:url',
      'og:image',
      'twitter:image:src',
      'twitter:image',
    ];
    for (const k of keysOrder) {
      for (const v of byKey.get(k) || []) {
        pushCandidate(v);
      }
    }

    // <link rel="image_src" href="...">
    const linkMatches = html.matchAll(/<link\b[^>]*rel=["']image_src["'][^>]*href=["']([^"']+)["'][^>]*>/gi);
    for (const m of linkMatches) pushCandidate(m[1]);

    // Direct Tenor / Giphy / ImgBB / Imgur GIF/WebP/MP4 URLs embedded in page HTML
    const cdnPatterns = [
      /https?:\/\/media\d*\.tenor\.com\/[^"'\\\s<>]+\.(?:gif|webp|mp4)/gi,
      /https?:\/\/(?:media\d*|i)\.giphy\.com\/media\/[^"'\\\s<>]+\.(?:gif|webp|mp4)/gi,
      /https?:\/\/i\.ibb\.co\/[^"'\\\s<>]+\.(?:gif|webp|png|jpe?g)/gi,
      /https?:\/\/i\.imgur\.com\/[^"'\\\s<>]+\.(?:gif|webp|png|jpe?g|mp4)/gi,
    ];
    for (const re of cdnPatterns) {
      const hits = html.match(re) || [];
      for (const hit of hits.slice(0, 6)) {
        if (allowVideo || !/\.mp4$/i.test(hit)) {
          pushCandidate(hit);
        }
      }
    }

    // Prefer animated GIF/WebP/MP4 over static JPG/PNG when multiple candidates exist
    candidates.sort((a, b) => {
      const score = (u: string) => {
        if (/\.gif(\?|#|$)/i.test(u)) return 0;
        if (/\.webp(\?|#|$)/i.test(u)) return 1;
        if (allowVideo && /\.(mp4|webm|mov)(\?|#|$)/i.test(u)) return 2;
        if (/\.png(\?|#|$)/i.test(u)) return 3;
        return 4;
      };
      return score(a) - score(b);
    });

    return candidates.slice(0, 8);
  };

  const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
  const MAX_HTML_BYTES = 512 * 1024;

  const fetchPublicWithRedirects = async (
    startUrl: string,
    maxBytes: number
  ): Promise<{ buffer: Buffer; contentType: string; finalUrl: string }> => {
    let currentUrl = startUrl;
    for (let hop = 0; hop < 5; hop++) {
      const safeUrl = await assertSafePublicUrl(currentUrl);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const resp = await fetch(safeUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
            Accept: 'image/gif,image/webp,image/apng,image/png,image/jpeg,video/mp4,video/webm,text/html;q=0.8,*/*;q=0.5',
            'Accept-Language': 'az,en;q=0.8',
          },
        });

        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          if (!location) {
            throw new Error('Link yönləndirməsi etibarsızdır.');
          }
          currentUrl = new URL(location, safeUrl).toString();
          continue;
        }

        if (!resp.ok) {
          throw new Error(`Link açılmadı (HTTP ${resp.status}).`);
        }

        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        const isHtml = contentType.includes('text/html') || contentType.includes('application/xhtml+xml');
        const effectiveCap = isHtml ? Math.min(maxBytes, MAX_HTML_BYTES) : maxBytes;

        const contentLengthHeader = Number(resp.headers.get('content-length') || '0');
        if (Number.isFinite(contentLengthHeader) && contentLengthHeader > maxBytes && !isHtml) {
          throw new Error('Fayl çox böyükdür (maksimum 20 MB).');
        }

        const reader = resp.body?.getReader();
        if (!reader) {
          const ab = await resp.arrayBuffer();
          const buf = Buffer.from(ab);
          if (!isHtml && buf.length > maxBytes) {
            throw new Error('Fayl çox böyükdür (maksimum 20 MB).');
          }
          return { buffer: buf.subarray(0, effectiveCap), contentType, finalUrl: safeUrl.toString() };
        }

        const chunks: Buffer[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          const chunk = Buffer.from(value);
          total += chunk.length;
          if (isHtml && total > effectiveCap) {
            chunks.push(chunk.subarray(0, Math.max(0, effectiveCap - (total - chunk.length))));
            await reader.cancel().catch(() => {});
            break;
          }
          if (!isHtml && total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new Error('Fayl çox böyükdür (maksimum 20 MB).');
          }
          chunks.push(chunk);
        }
        return {
          buffer: Buffer.concat(chunks),
          contentType,
          finalUrl: safeUrl.toString(),
        };
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error('Linkdə çox sayda yönləndirmə var.');
  };

  app.post('/api/gifts/import-url', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const tokenInfo = await verifyFirebaseIdTokenPayload(bearerToken);
      if (!tokenInfo || !tokenInfo.emailVerified || tokenInfo.email !== 'anarm303@gmail.com') {
        return res.status(403).json({ error: 'Bu əməliyyat yalnız Baş Admin üçündür.' });
      }

      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      const allowVideo = req.body?.allowVideo !== false;
      if (!rawUrl || rawUrl.length > 4000) {
        return res.status(400).json({ error: 'Düzgün link daxil edin.' });
      }

      const unwrapped = unwrapRedirectUrl(rawUrl);

      // Direct Giphy page URL fast-path
      const giphyPageMatch =
        /^https?:\/\/(?:www\.)?giphy\.com\/(?:gifs|stickers|clips)\/(?:[^/?#]*-)?([a-zA-Z0-9]+)(?:[/?#]|$)/i.exec(
          unwrapped
        );

      let result: { buffer: Buffer; contentType: string; finalUrl: string } | null = null;
      let detected: DetectedMediaKind | null = null;

      const trySaveBuffer = async (buf: Buffer): Promise<DetectedMediaKind | null> => {
        const kind = detectMediaKindFromBuffer(buf);
        if (!kind) return null;
        if (kind.mediaType === 'audio') return null;
        if (!allowVideo && kind.mediaType === 'video') return null;
        return kind;
      };

      const initialFetch = await fetchPublicWithRedirects(unwrapped, MAX_IMPORT_BYTES);
      const initialKind = await trySaveBuffer(initialFetch.buffer);
      if (initialKind) {
        result = initialFetch;
        detected = initialKind;
      } else {
        const candidates: string[] = [];
        if (giphyPageMatch?.[1]) {
          candidates.push(`https://media.giphy.com/media/${giphyPageMatch[1]}/giphy.gif`);
        }
        const looksHtml =
          initialFetch.contentType.includes('text/html') ||
          initialFetch.contentType.includes('xhtml') ||
          initialFetch.buffer.subarray(0, 64).toString('utf8').trimStart().startsWith('<');
        if (looksHtml) {
          const html = initialFetch.buffer.toString('utf8');
          for (const c of extractMediaCandidatesFromHtml(html, initialFetch.finalUrl, allowVideo)) {
            if (!candidates.includes(c)) candidates.push(c);
          }
        }

        for (const candidateUrl of candidates) {
          try {
            const fetched = await fetchPublicWithRedirects(candidateUrl, MAX_IMPORT_BYTES);
            const kind = await trySaveBuffer(fetched.buffer);
            if (kind) {
              result = fetched;
              detected = kind;
              break;
            }
          } catch {
            // Try next candidate
          }
        }
      }

      if (!result || !detected) {
        return res.status(400).json({
          error: allowVideo
            ? 'Bu linkdən GIF, şəkil və ya video tapılmadı. Birbaşa fayl linki və ya qalereyadan yükləmə istifadə edin.'
            : 'Bu linkdən şəkil (GIF, WebP, PNG, JPG) tapılmadı.',
        });
      }

      const finalFilename = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${detected.ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, finalFilename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        return res.status(500).json({ error: 'Fayl yolu etibarsızdır.' });
      }
      await fs.promises.writeFile(targetPath, result.buffer);

      return res.json({
        url: `/api/media/${finalFilename}`,
        mediaType: detected.mediaType,
        mimeType: detected.mime,
        size: result.buffer.length,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Linkin yüklənmə müddəti bitdi. Yenidən cəhd edin.'
          : err instanceof Error
            ? err.message
            : 'Linkdən fayl gətirilə bilmədi.';
      return res.status(400).json({ error: msg });
    }
  });

  app.post('/api/live/end', async (req, res) => {
    try {
      const rawBody =
        typeof req.body === 'string'
          ? (JSON.parse(req.body) as Record<string, unknown>)
          : ((req.body || {}) as Record<string, unknown>);
      const streamId =
        typeof rawBody.streamId === 'string' ? rawBody.streamId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(streamId)) {
        return res.status(400).json({ error: 'Keçərsiz streamId.' });
      }
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const idToken =
        bearerToken || (typeof rawBody.idToken === 'string' ? rawBody.idToken.trim() : '');
      const verifiedUid = await verifyFirebaseIdToken(idToken);
      if (!verifiedUid) {
        return res.status(401).json({ error: 'Autentifikasiya tələb olunur.' });
      }

      const room = liveRooms.get(streamId);
      if (room && room.hostUid !== verifiedUid) {
        return res.status(403).json({ error: 'Yalnız yayım sahibi bitirə bilər.' });
      }

      forceEndLiveRoom(streamId, 'host-exit');
      return res.json({ ok: true, streamId, ended: true });
    } catch {
      return res.status(400).json({ error: 'Sorğu emal edilə bilmədi.' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint tapılmadı.' });
  });

  const resolvePublicOrigin = (req: express.Request): string => {
    const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (configured && /^https?:\/\//i.test(configured)) return configured;
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
    const host = req.get('host') || '';
    return host ? `${proto}://${host}` : '';
  };

  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const sitemapLine = origin ? `\nSitemap: ${origin}/sitemap.xml\n` : '\n';
    res.type('text/plain; charset=utf-8').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /ws${sitemapLine}`
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const today = new Date().toISOString().slice(0, 10);
    const baseUrl = origin || '/';
    const safeUrl = baseUrl.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${safeUrl}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
    res.type('application/xml; charset=utf-8').send(xml);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);

  // Real-time WebSocket server for Presence, Typing Indicators & WebRTC Signaling
  const wss = new WebSocketServer({ server, path: '/ws' });
  const userSockets = new Map<string, Set<WebSocket>>();
  const lastSeenMap = new Map<string, number>();
  const socketAliveMap = new WeakMap<WebSocket, boolean>();

  interface LiveRoomParticipant {
    uid: string;
    username: string;
    avatarUrl: string;
    joinedAt: number;
  }
  interface LiveRoomState {
    streamId: string;
    hostUid: string;
    coHostUid: string | null;
    faceEffectId: string;
    faceEffectIntensity: number;
    screenTapsCount: number;
    vaGiftsTotal: number;
    isPaused?: boolean;
    pauseGraceTimer?: ReturnType<typeof setTimeout>;
    viewers: Map<string, LiveRoomParticipant>;
  }
  const liveRooms = new Map<string, LiveRoomState>();
  const recentlyEndedLiveStreams = new Map<string, number>();
  const ENDED_STREAM_TTL_MS = 2 * 60 * 60 * 1000;
  const PAUSE_DISCONNECT_GRACE_MS = 15 * 60 * 1000;

  const pruneEndedStreams = () => {
    const cutoff = Date.now() - ENDED_STREAM_TTL_MS;
    recentlyEndedLiveStreams.forEach((ts, id) => {
      if (ts < cutoff) recentlyEndedLiveStreams.delete(id);
    });
  };

  const broadcastAll = (payload: unknown) => {
    const msg = JSON.stringify(payload);
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    });
  };

  const forceEndLiveRoom = (streamId: string, reason?: string) => {
    pruneEndedStreams();
    recentlyEndedLiveStreams.set(streamId, Date.now());
    const existingRoom = liveRooms.get(streamId);
    if (existingRoom?.pauseGraceTimer) {
      clearTimeout(existingRoom.pauseGraceTimer);
      existingRoom.pauseGraceTimer = undefined;
    }
    const hadRoom = liveRooms.delete(streamId);
    broadcastAll({
      type: 'live:ended',
      streamId,
      ...(reason ? { reason } : {}),
    });
    return hadRoom;
  };

  wss.on('error', (err) => {
    console.warn('WebSocket server error:', err);
  });

  const broadcastPresence = () => {
    pruneEndedStreams();
    const onlineIds = Array.from(userSockets.keys());
    const lastSeen: Record<string, number> = {};
    lastSeenMap.forEach((ts, uid) => {
      lastSeen[uid] = ts;
    });
    const endedLiveStreamIds = Array.from(recentlyEndedLiveStreams.keys()).slice(-100);
    broadcastAll({
      type: 'presence:state',
      onlineIds,
      lastSeen,
      endedLiveStreamIds,
    });
  };

  const sendToTargets = (targetUids: string[], payload: unknown) => {
    const msg = JSON.stringify(payload);
    for (const uid of targetUids) {
      const sockets = userSockets.get(uid);
      if (!sockets) continue;
      sockets.forEach((ws) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(msg);
        }
      });
    }
  };

  const getRoomRecipientUids = (room: LiveRoomState): string[] => {
    const uids = new Set<string>([room.hostUid]);
    if (room.coHostUid) uids.add(room.coHostUid);
    room.viewers.forEach((_, vUid) => uids.add(vUid));
    return Array.from(uids);
  };

  const broadcastLiveRoomState = (room: LiveRoomState) => {
    const viewers = Array.from(room.viewers.values()).slice(0, 100);
    sendToTargets(getRoomRecipientUids(room), {
      type: 'live:room-state',
      streamId: room.streamId,
      viewersCount: room.viewers.size,
      coHostUid: room.coHostUid,
      faceEffectId: room.faceEffectId,
      faceEffectIntensity: room.faceEffectIntensity,
      screenTapsCount: room.screenTapsCount,
      vaGiftsTotal: room.vaGiftsTotal,
      isPaused: Boolean(room.isPaused),
      viewers,
    });
  };

  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (socketAliveMap.get(client) === false) {
        client.terminate();
        return;
      }
      socketAliveMap.set(client, false);
      try {
        client.ping();
      } catch {
        // ignore ping errors on closing sockets
      }
    });
  }, 30_000);
  heartbeatInterval.unref();

  wss.on('connection', (ws) => {
    let authedUid: string | null = null;
    let lastPkFrameAt = 0;
    const joinedLiveStreams = new Set<string>();
    const hostedLiveStreams = new Set<string>();
    socketAliveMap.set(ws, true);

    ws.on('pong', () => {
      socketAliveMap.set(ws, true);
    });

    ws.on('error', () => {
      // prevent unhandled WebSocket errors from crashing server
    });

    const detachFromLiveRooms = (uid: string) => {
      hostedLiveStreams.forEach((streamId) => {
        const room = liveRooms.get(streamId);
        if (room && room.hostUid === uid) {
          if (room.isPaused) {
            // Host is likely on a phone call or switched apps — keep room alive during grace window
            if (!room.pauseGraceTimer) {
              room.pauseGraceTimer = setTimeout(() => {
                const current = liveRooms.get(streamId);
                if (current && current.hostUid === uid && current.isPaused) {
                  forceEndLiveRoom(streamId, 'host-disconnect');
                }
              }, PAUSE_DISCONNECT_GRACE_MS);
            }
          } else {
            forceEndLiveRoom(streamId, 'host-disconnect');
          }
        }
      });
      hostedLiveStreams.clear();

      joinedLiveStreams.forEach((streamId) => {
        const room = liveRooms.get(streamId);
        if (!room) return;
        const removedViewer = room.viewers.delete(uid);
        if (room.coHostUid === uid) {
          room.coHostUid = null;
          sendToTargets(getRoomRecipientUids(room), {
            type: 'live:cohost-changed',
            streamId,
            coHostUid: null,
          });
        }
        if (removedViewer) {
          sendToTargets([room.hostUid], {
            type: 'live:viewer-left',
            streamId,
            viewerUid: uid,
          });
          broadcastLiveRoomState(room);
        }
      });
      joinedLiveStreams.clear();
    };

    const detachSocket = () => {
      if (!authedUid) return;
      const uid = authedUid;
      const set = userSockets.get(uid);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(uid);
          lastSeenMap.set(uid, Date.now());
          detachFromLiveRooms(uid);
        }
      }
      authedUid = null;
      broadcastPresence();
    };

    ws.on('message', (raw) => {
      socketAliveMap.set(ws, true);
      try {
        const data = JSON.parse(String(raw)) as Record<string, unknown>;
        const type = typeof data.type === 'string' ? data.type : '';

        if (type === 'auth') {
          const uid = typeof data.uid === 'string' ? data.uid.trim() : '';
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return;
          if (authedUid && authedUid !== uid) {
            const oldSet = userSockets.get(authedUid);
            if (oldSet) {
              oldSet.delete(ws);
              if (oldSet.size === 0) {
                userSockets.delete(authedUid);
                lastSeenMap.set(authedUid, Date.now());
                detachFromLiveRooms(authedUid);
              }
            }
          }
          authedUid = uid;
          let set = userSockets.get(uid);
          if (!set) {
            set = new Set();
            userSockets.set(uid, set);
          }
          set.add(ws);
          lastSeenMap.set(uid, Date.now());
          broadcastPresence();
          return;
        }

        if (!authedUid) return;

        // Live Broadcast Room Events
        if (type === 'live:host-start') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(streamId)) return;
          const banUntil = liveModerationBans.get(authedUid) || 0;
          if (banUntil > Date.now()) {
            sendToTargets([authedUid], {
              type: 'live:ended',
              streamId,
              reason: 'moderation',
              blockedUntilMs: banUntil,
            });
            return;
          }
          if (recentlyEndedLiveStreams.has(streamId)) {
            sendToTargets([authedUid], {
              type: 'live:ended',
              streamId,
            });
            return;
          }
          const existing = liveRooms.get(streamId);
          if (existing && existing.hostUid !== authedUid) return;
          const initialFaceEffectId =
            typeof data.faceEffectId === 'string' ? data.faceEffectId.slice(0, 32) : 'none';
          const rawInitialIntensity =
            typeof data.faceEffectIntensity === 'number' && Number.isFinite(data.faceEffectIntensity)
              ? data.faceEffectIntensity <= 1
                ? data.faceEffectIntensity * 100
                : data.faceEffectIntensity
              : 85;
          const initialFaceEffectIntensity = Math.round(Math.max(15, Math.min(100, rawInitialIntensity)));
          const initialTaps =
            typeof data.initialScreenTaps === 'number' && Number.isFinite(data.initialScreenTaps)
              ? Math.max(0, Math.floor(data.initialScreenTaps))
              : 0;
          const room: LiveRoomState = existing || {
            streamId,
            hostUid: authedUid,
            coHostUid: null,
            faceEffectId: initialFaceEffectId,
            faceEffectIntensity: initialFaceEffectIntensity,
            screenTapsCount: initialTaps,
            vaGiftsTotal: 0,
            viewers: new Map(),
          };
          if (typeof data.faceEffectId === 'string') {
            room.faceEffectId = initialFaceEffectId;
            room.faceEffectIntensity = initialFaceEffectIntensity;
          }
          if (room.pauseGraceTimer) {
            clearTimeout(room.pauseGraceTimer);
            room.pauseGraceTimer = undefined;
          }
          if (typeof data.isPaused === 'boolean' && room.isPaused !== data.isPaused) {
            room.isPaused = data.isPaused;
            sendToTargets(getRoomRecipientUids(room), {
              type: 'live:pause-state',
              streamId,
              isPaused: data.isPaused,
            });
          }
          liveRooms.set(streamId, room);
          hostedLiveStreams.add(streamId);
          broadcastLiveRoomState(room);
          return;
        }

        if (type === 'live:host-pause' || type === 'live:host-resume') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(streamId)) return;
          const room = liveRooms.get(streamId);
          if (!room || room.hostUid !== authedUid) return;
          const nextPaused = type === 'live:host-pause';
          room.isPaused = nextPaused;
          if (!nextPaused && room.pauseGraceTimer) {
            clearTimeout(room.pauseGraceTimer);
            room.pauseGraceTimer = undefined;
          }
          if (nextPaused) {
            if (room.pauseGraceTimer) clearTimeout(room.pauseGraceTimer);
            room.pauseGraceTimer = setTimeout(() => {
              const current = liveRooms.get(streamId);
              if (current && current.hostUid === authedUid && current.isPaused) {
                forceEndLiveRoom(streamId, 'host-disconnect');
              }
            }, PAUSE_DISCONNECT_GRACE_MS);
          }
          hostedLiveStreams.add(streamId);
          sendToTargets(getRoomRecipientUids(room), {
            type: 'live:pause-state',
            streamId,
            isPaused: nextPaused,
          });
          return;
        }

        if (type === 'live:effect') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room || room.hostUid !== authedUid) return;
          const faceEffectId =
            typeof data.faceEffectId === 'string' ? data.faceEffectId.slice(0, 32) : 'none';
          const rawEffectIntensity =
            typeof data.faceEffectIntensity === 'number' && Number.isFinite(data.faceEffectIntensity)
              ? data.faceEffectIntensity <= 1
                ? data.faceEffectIntensity * 100
                : data.faceEffectIntensity
              : 85;
          const faceEffectIntensity = Math.round(Math.max(15, Math.min(100, rawEffectIntensity)));
          room.faceEffectId = faceEffectId;
          room.faceEffectIntensity = faceEffectIntensity;
          sendToTargets(getRoomRecipientUids(room), {
            type: 'live:effect',
            streamId,
            faceEffectId,
            faceEffectIntensity,
          });
          return;
        }

        if (type === 'live:host-stop') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(streamId)) return;
          const room = liveRooms.get(streamId);
          if (room && room.hostUid !== authedUid) return;
          forceEndLiveRoom(streamId, 'host-stop');
          hostedLiveStreams.delete(streamId);
          return;
        }

        if (type === 'live:join') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(streamId)) return;
          const hostUidHint = typeof data.hostUid === 'string' ? data.hostUid.trim() : '';
          let room = liveRooms.get(streamId);
          if (!room && /^[a-zA-Z0-9_-]{1,128}$/.test(hostUidHint)) {
            room = {
              streamId,
              hostUid: hostUidHint,
              coHostUid: null,
              faceEffectId: 'none',
              faceEffectIntensity: 85,
              screenTapsCount: 0,
              vaGiftsTotal: 0,
              viewers: new Map(),
            };
            liveRooms.set(streamId, room);
          }
          if (!room) return;
          if (room.hostUid !== authedUid) {
            const username =
              typeof data.username === 'string' ? data.username.slice(0, 30) : 'istifadeci';
            const avatarUrl =
              typeof data.avatarUrl === 'string' ? data.avatarUrl.slice(0, 1000) : '';
            room.viewers.set(authedUid, {
              uid: authedUid,
              username,
              avatarUrl,
              joinedAt: Date.now(),
            });
            joinedLiveStreams.add(streamId);
            const broadcasters = [room.hostUid];
            if (room.coHostUid && room.coHostUid !== authedUid) {
              broadcasters.push(room.coHostUid);
            }
            sendToTargets(broadcasters, {
              type: 'live:viewer-joined',
              streamId,
              viewerUid: authedUid,
              username,
              avatarUrl,
              forceOffer: Boolean(data.forceOffer),
            });
          }
          broadcastLiveRoomState(room);
          return;
        }

        if (type === 'live:leave') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room) return;
          joinedLiveStreams.delete(streamId);
          const removed = room.viewers.delete(authedUid);
          if (room.coHostUid === authedUid) {
            room.coHostUid = null;
            sendToTargets(getRoomRecipientUids(room), {
              type: 'live:cohost-changed',
              streamId,
              coHostUid: null,
            });
          }
          if (removed) {
            sendToTargets([room.hostUid], {
              type: 'live:viewer-left',
              streamId,
              viewerUid: authedUid,
            });
          }
          broadcastLiveRoomState(room);
          return;
        }

        if (type === 'live:tap') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room) return;
          const delta =
            typeof data.delta === 'number' && Number.isFinite(data.delta)
              ? Math.max(1, Math.min(25, Math.floor(data.delta)))
              : 1;
          room.screenTapsCount += delta;
          const xPct =
            typeof data.xPct === 'number' && Number.isFinite(data.xPct)
              ? Math.max(5, Math.min(95, Math.round(data.xPct)))
              : 50;
          const yPct =
            typeof data.yPct === 'number' && Number.isFinite(data.yPct)
              ? Math.max(10, Math.min(85, Math.round(data.yPct)))
              : 65;
          sendToTargets(getRoomRecipientUids(room), {
            type: 'live:tap',
            streamId,
            fromUid: authedUid,
            delta,
            screenTapsCount: room.screenTapsCount,
            xPct,
            yPct,
          });
          return;
        }

        if (type === 'live:heart') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room) return;
          const color = typeof data.color === 'string' ? data.color.slice(0, 30) : 'rose';
          sendToTargets(getRoomRecipientUids(room), {
            type: 'live:heart',
            streamId,
            fromUid: authedUid,
            color,
          });
          return;
        }

        if (type === 'live:emoji') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room) return;
          const emoji = typeof data.emoji === 'string' ? data.emoji.slice(0, 16) : '';
          if (!emoji) return;
          const LIVE_EMOJI_TAP_POINTS: Record<string, number> = {
            '❤️': 30,
            '🔥': 30,
            '🌹': 30,
            '😂': 30,
            '👑': 100,
            '💎': 500,
            '👏': 100,
            '🎉': 200,
            '🥳': 200,
            '🚀': 500,
            '⚡': 300,
            '😍': 300,
            '💯': 100,
            '🤩': 200,
            '🎵': 150,
            '✨': 150,
            '😮': 50,
          };
          const rawTapPoints =
            typeof data.tapPoints === 'number' && Number.isFinite(data.tapPoints)
              ? Math.max(1, Math.min(1_000_000, Math.floor(data.tapPoints)))
              : 0;
          const tapPoints = rawTapPoints || LIVE_EMOJI_TAP_POINTS[emoji] || 1;
          const username =
            typeof data.username === 'string' ? data.username.slice(0, 30) : 'istifadeci';
          const avatarUrl =
            typeof data.avatarUrl === 'string' ? data.avatarUrl.slice(0, 1000) : '';
          const combo =
            typeof data.combo === 'number' && Number.isFinite(data.combo)
              ? Math.max(1, Math.min(9999, Math.floor(data.combo)))
              : 1;
          const isSpecial = Boolean(data.isSpecial);
          const giftId = typeof data.giftId === 'string' ? data.giftId.slice(0, 64) : '';
          const label = typeof data.label === 'string' ? data.label.slice(0, 40) : '';
          const mediaUrl =
            typeof data.mediaUrl === 'string' &&
            (data.mediaUrl.startsWith('http://') ||
              data.mediaUrl.startsWith('https://') ||
              data.mediaUrl.startsWith('/'))
              ? data.mediaUrl.slice(0, 1000)
              : '';
          const allowedAnims = ['burst', 'rain', 'rocket', 'crown', 'pulse', 'firework'];
          const animation =
            typeof data.animation === 'string' && allowedAnims.includes(data.animation)
              ? data.animation
              : 'burst';
          const allowedPowerUps = ['none', 'x2', 'x3', 'fog', 'hide', 'freeze'];
          const powerUp =
            typeof data.powerUp === 'string' && allowedPowerUps.includes(data.powerUp)
              ? data.powerUp
              : 'none';
          const vaCost =
            typeof data.vaCost === 'number' && Number.isFinite(data.vaCost) && data.vaCost > 0
              ? Math.max(1, Math.min(1_000_000, Math.floor(data.vaCost)))
              : 0;
          if (vaCost > 0) {
            room.vaGiftsTotal += vaCost;
          }
          const side = data.side === 'opponent' ? 'opponent' : 'host';
          sendToTargets(getRoomRecipientUids(room), {
            type: 'live:emoji',
            streamId,
            fromUid: authedUid,
            emoji,
            username,
            avatarUrl,
            combo,
            isSpecial,
            tapPoints,
            screenTapsCount: room.screenTapsCount,
            vaGiftsTotal: room.vaGiftsTotal,
            giftId,
            label,
            mediaUrl,
            animation,
            powerUp,
            vaCost,
            side,
          });
          return;
        }

        if (type === 'live:pk-event') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const opponentStreamId =
            typeof data.opponentStreamId === 'string' ? data.opponentStreamId.trim() : '';
          const recipients = new Set<string>();
          const room = liveRooms.get(streamId);
          if (room) {
            getRoomRecipientUids(room).forEach((id) => recipients.add(id));
          }
          if (opponentStreamId && opponentStreamId !== streamId) {
            const oppRoom = liveRooms.get(opponentStreamId);
            if (oppRoom) {
              getRoomRecipientUids(oppRoom).forEach((id) => recipients.add(id));
            }
          }
          if (recipients.size === 0) return;
          const allowedActions = ['start', 'score', 'powerup', 'end', 'rematch', 'mute', 'unmute'];
          const action =
            typeof data.pkAction === 'string' && allowedActions.includes(data.pkAction)
              ? data.pkAction
              : 'score';
          const battleId =
            typeof data.battleId === 'string' ? data.battleId.slice(0, 128) : '';
          const side = data.side === 'opponent' ? 'opponent' : 'host';
          const allowedPowerUps = ['none', 'x2', 'x3', 'fog', 'hide', 'freeze'];
          const powerUp =
            typeof data.powerUp === 'string' && allowedPowerUps.includes(data.powerUp)
              ? data.powerUp
              : 'none';
          const username =
            typeof data.username === 'string' ? data.username.slice(0, 30) : '';
          const points =
            typeof data.points === 'number' && Number.isFinite(data.points)
              ? Math.max(0, Math.min(100_000_000, Math.floor(data.points)))
              : 0;
          const multiplier =
            typeof data.multiplier === 'number' && Number.isFinite(data.multiplier)
              ? Math.max(1, Math.min(5, Math.floor(data.multiplier)))
              : 1;
          const muted = Boolean(data.muted);
          sendToTargets(Array.from(recipients), {
            type: 'live:pk-event',
            streamId,
            opponentStreamId,
            fromUid: authedUid,
            pkAction: action,
            battleId,
            side,
            powerUp,
            username,
            points,
            multiplier,
            muted,
          });
          return;
        }

        if (type === 'live:pk-request-stream') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const opponentStreamId =
            typeof data.opponentStreamId === 'string' ? data.opponentStreamId.trim() : '';
          const targetUid = typeof data.targetUid === 'string' ? data.targetUid.trim() : '';
          const forceOffer = Boolean(data.forceOffer);
          if (targetUid && targetUid !== authedUid) {
            sendToTargets([targetUid], {
              type: 'live:pk-request-stream',
              streamId,
              opponentStreamId,
              fromUid: authedUid,
              forceOffer,
            });
          } else if (opponentStreamId) {
            const oppRoom = liveRooms.get(opponentStreamId);
            if (oppRoom && oppRoom.hostUid !== authedUid) {
              sendToTargets([oppRoom.hostUid], {
                type: 'live:pk-request-stream',
                streamId,
                opponentStreamId,
                fromUid: authedUid,
                forceOffer,
              });
            }
          }
          return;
        }

        if (type === 'live:pk-relay-state') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const opponentStreamId =
            typeof data.opponentStreamId === 'string' ? data.opponentStreamId.trim() : '';
          const targetUid = typeof data.targetUid === 'string' ? data.targetUid.trim() : '';
          const needFrame = Boolean(data.needFrame);
          if (targetUid && targetUid !== authedUid) {
            sendToTargets([targetUid], {
              type: 'live:pk-relay-state',
              streamId,
              opponentStreamId,
              fromUid: authedUid,
              needFrame,
            });
          } else if (opponentStreamId) {
            const oppRoom = liveRooms.get(opponentStreamId);
            if (oppRoom && oppRoom.hostUid !== authedUid) {
              sendToTargets([oppRoom.hostUid], {
                type: 'live:pk-relay-state',
                streamId,
                opponentStreamId,
                fromUid: authedUid,
                needFrame,
              });
            }
          }
          return;
        }

        if (type === 'live:pk-frame') {
          const nowMs = Date.now();
          if (nowMs - lastPkFrameAt < 90) return;
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const opponentStreamId =
            typeof data.opponentStreamId === 'string' ? data.opponentStreamId.trim() : '';
          const targetUid = typeof data.targetUid === 'string' ? data.targetUid.trim() : '';
          const frameData = typeof data.frameData === 'string' ? data.frameData : '';
          if (
            !frameData.startsWith('data:image/jpeg;base64,') ||
            frameData.length > 90_000
          ) {
            return;
          }
          lastPkFrameAt = nowMs;
          const recipients = new Set<string>();
          if (targetUid && targetUid !== authedUid) {
            recipients.add(targetUid);
          }
          if (opponentStreamId) {
            const oppRoom = liveRooms.get(opponentStreamId);
            if (oppRoom) {
              getRoomRecipientUids(oppRoom).forEach((id) => {
                if (id !== authedUid) recipients.add(id);
              });
            }
          }
          if (recipients.size > 0) {
            sendToTargets(Array.from(recipients), {
              type: 'live:pk-frame',
              streamId,
              opponentStreamId,
              fromUid: authedUid,
              frameData,
            });
          }
          return;
        }

        if (type === 'live:voice-effect') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room || (room.hostUid !== authedUid && room.coHostUid !== authedUid)) return;
          const effectId =
            typeof data.effectId === 'string' ? data.effectId.slice(0, 24) : 'normal';
          sendToTargets(getRoomRecipientUids(room), {
            type: 'live:voice-effect',
            streamId,
            fromUid: authedUid,
            effectId,
          });
          return;
        }

        if (type === 'live:guest-request') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room || room.hostUid === authedUid) return;
          sendToTargets([room.hostUid], {
            type: 'live:guest-request',
            streamId,
            fromUid: authedUid,
            username: typeof data.username === 'string' ? data.username.slice(0, 30) : 'istifadeci',
            avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl.slice(0, 1000) : '',
          });
          return;
        }

        if (type === 'live:guest-accept') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const targetUid = typeof data.targetUid === 'string' ? data.targetUid.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room || room.hostUid !== authedUid || !targetUid) return;
          room.coHostUid = targetUid;
          sendToTargets(getRoomRecipientUids(room), {
            type: 'live:cohost-changed',
            streamId,
            coHostUid: targetUid,
            username: typeof data.username === 'string' ? data.username.slice(0, 30) : '',
            avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl.slice(0, 1000) : '',
          });
          broadcastLiveRoomState(room);
          return;
        }

        if (type === 'live:guest-decline') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const targetUid = typeof data.targetUid === 'string' ? data.targetUid.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room || room.hostUid !== authedUid || !targetUid) return;
          sendToTargets([targetUid], {
            type: 'live:guest-decline',
            streamId,
          });
          return;
        }

        if (type === 'live:guest-remove') {
          const streamId = typeof data.streamId === 'string' ? data.streamId.trim() : '';
          const room = liveRooms.get(streamId);
          if (!room) return;
          if (room.hostUid !== authedUid && room.coHostUid !== authedUid) return;
          const prevCoHost = room.coHostUid;
          room.coHostUid = null;
          const targets = new Set(getRoomRecipientUids(room));
          if (prevCoHost) targets.add(prevCoHost);
          sendToTargets(Array.from(targets), {
            type: 'live:cohost-changed',
            streamId,
            coHostUid: null,
          });
          broadcastLiveRoomState(room);
          return;
        }

        if (
          type === 'live:offer' ||
          type === 'live:answer' ||
          type === 'live:ice'
        ) {
          const targetUid = typeof data.targetUid === 'string' ? data.targetUid.trim() : '';
          if (targetUid && targetUid !== authedUid) {
            sendToTargets([targetUid], { ...data, fromUid: authedUid });
          }
          return;
        }

        if (
          type === 'typing' ||
          type === 'dm:ping' ||
          type === 'call:invite' ||
          type === 'call:accept' ||
          type === 'call:decline' ||
          type === 'call:end' ||
          type === 'webrtc:offer' ||
          type === 'webrtc:answer' ||
          type === 'webrtc:ice'
        ) {
          const targetUids = Array.isArray(data.targetUids)
            ? data.targetUids
                .filter(
                  (id): id is string =>
                    typeof id === 'string' && id !== authedUid
                )
                .slice(0, 50)
            : [];
          if (targetUids.length > 0) {
            sendToTargets(targetUids, { ...data, fromUid: authedUid });
          }
        }
      } catch {
        // ignore malformed websocket payloads
      }
    });

    ws.on('close', detachSocket);
  });

  server.requestTimeout = 5 * 60 * 1000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VipAura server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
