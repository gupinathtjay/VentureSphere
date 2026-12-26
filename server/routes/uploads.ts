import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { getAdminFirestore, getFirebaseAppletConfig } from '../config/firebaseAdmin.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';

export const UPLOAD_DIR = path.resolve(os.tmpdir(), 'venturesphere-uploads');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const CHUNK_CHAR_LIMIT = 450_000;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{2,128}$/;

interface CachedMediaEntry {
  buffer: Buffer;
  mimeType: string;
  etag: string;
  size: number;
}

const MAX_CACHE_TOTAL_BYTES = 48 * 1024 * 1024; // 48 MB in-memory LRU cache
const mediaCache = new Map<string, CachedMediaEntry>();
let cachedTotalBytes = 0;

function getCachedMedia(mediaId: string): CachedMediaEntry | undefined {
  const hit = mediaCache.get(mediaId);
  if (!hit) return undefined;
  // Refresh LRU recency
  mediaCache.delete(mediaId);
  mediaCache.set(mediaId, hit);
  return hit;
}

function setCachedMedia(mediaId: string, entry: CachedMediaEntry): void {
  if (entry.size > 10 * 1024 * 1024) return;
  const existing = mediaCache.get(mediaId);
  if (existing) {
    cachedTotalBytes -= existing.size;
    mediaCache.delete(mediaId);
  }
  while (cachedTotalBytes + entry.size > MAX_CACHE_TOTAL_BYTES && mediaCache.size > 0) {
    const oldestKey = mediaCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = mediaCache.get(oldestKey);
    if (oldest) cachedTotalBytes -= oldest.size;
    mediaCache.delete(oldestKey);
  }
  mediaCache.set(mediaId, entry);
  cachedTotalBytes += entry.size;
}

const uploadImageSchema = z.object({
  fileName: z.string().trim().min(1).max(160).optional(),
  mimeType: z.string().trim().max(80).optional(),
  folder: z.enum(['product-images', 'profile-images']).default('product-images'),
  dataBase64: z.string().min(8).max(8 * 1024 * 1024),
});

export interface DetectedImage {
  ext: 'jpg' | 'png' | 'webp';
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

export function detectImageTypeFromBuffer(buf: Buffer): DetectedImage | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

interface FirestoreDocFields {
  [key: string]: {
    stringValue?: string;
    integerValue?: string;
    doubleValue?: number;
  };
}

function getFirestoreDocUrl(documentPath: string): string | null {
  const config = getFirebaseAppletConfig();
  if (!config) return null;
  const databaseId = config.firestoreDatabaseId || '(default)';
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${documentPath}`;
  return config.apiKey ? `${base}?key=${encodeURIComponent(config.apiKey)}` : base;
}

function getFirestoreCommitUrl(): { url: string; dbRoot: string } | null {
  const config = getFirebaseAppletConfig();
  if (!config) return null;
  const databaseId = config.firestoreDatabaseId || '(default)';
  const dbRoot = `projects/${config.projectId}/databases/${databaseId}`;
  const base = `https://firestore.googleapis.com/v1/${dbRoot}/documents:commit`;
  const url = config.apiKey ? `${base}?key=${encodeURIComponent(config.apiKey)}` : base;
  return { url, dbRoot };
}

async function fetchFirestoreFields(documentPath: string): Promise<FirestoreDocFields | null> {
  const endpoint = getFirestoreDocUrl(documentPath);
  if (!endpoint) return null;
  const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status}) for ${documentPath}`);
  }
  const body = (await res.json()) as { fields?: FirestoreDocFields };
  return body.fields ?? null;
}

async function persistMediaToFirestoreRest(params: {
  mediaId: string;
  ownerId: string;
  folder: 'product-images' | 'profile-images';
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  buffer: Buffer;
  idToken: string;
}): Promise<void> {
  const commitInfo = getFirestoreCommitUrl();
  if (!commitInfo) {
    throw new Error('Firebase configuration is unavailable.');
  }

  const base64All = params.buffer.toString('base64');
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const chunks: string[] = [];
  for (let offset = 0; offset < base64All.length; offset += CHUNK_CHAR_LIMIT) {
    chunks.push(base64All.slice(offset, offset + CHUNK_CHAR_LIMIT));
  }
  if (chunks.length === 0 || chunks.length > 20) {
    throw new Error('Image exceeds storage chunk limit.');
  }

  const metaDocName = `${commitInfo.dbRoot}/documents/mediaAssets/${params.mediaId}`;
  const metaCommit = await fetch(commitInfo.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: metaDocName,
            fields: {
              id: { stringValue: params.mediaId },
              ownerId: { stringValue: params.ownerId },
              folder: { stringValue: params.folder },
              fileName: { stringValue: params.fileName.slice(0, 120) },
              mimeType: { stringValue: params.mimeType },
              byteLength: { integerValue: String(params.buffer.length) },
              chunkCount: { integerValue: String(chunks.length) },
              sha256: { stringValue: sha256 },
            },
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: false },
        },
      ],
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!metaCommit.ok) {
    const errText = await metaCommit.text().catch(() => '');
    throw new Error(errText || `Failed to store image metadata (${metaCommit.status}).`);
  }

  // Write chunks sequentially in small groups so Firestore rules `get(mediaAssets/mediaId)` sees committed parent
  const chunkWrites = chunks.map((chunkData, index) => ({
    update: {
      name: `${commitInfo.dbRoot}/documents/mediaAssets/${params.mediaId}/chunks/chunk_${index}`,
      fields: {
        index: { integerValue: String(index) },
        ownerId: { stringValue: params.ownerId },
        data: { stringValue: chunkData },
      },
    },
    currentDocument: { exists: false },
  }));

  const chunkCommit = await fetch(commitInfo.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({ writes: chunkWrites }),
    signal: AbortSignal.timeout(20000),
  });

  if (!chunkCommit.ok) {
    // Clean up orphaned metadata document on failure
    await fetch(commitInfo.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({ writes: [{ delete: metaDocName }] }),
    }).catch(() => {});

    const errText = await chunkCommit.text().catch(() => '');
    throw new Error(errText || `Failed to store image data chunks (${chunkCommit.status}).`);
  }
}

export async function handleProductImageUpload(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = uploadImageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid image upload payload.',
    });
    return;
  }

  if (!req.authUser?.uid || !req.idToken) {
    res.status(401).json({ error: 'Authentication required to upload images.' });
    return;
  }

  const rawPayload = parsed.data.dataBase64.trim();
  const base64Body = rawPayload.includes(',') ? rawPayload.split(',').pop() || '' : rawPayload;
  if (!base64Body) {
    res.status(400).json({ error: 'Uploaded image data is empty.' });
    return;
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0) {
    res.status(400).json({ error: 'Uploaded image file is empty or corrupted.' });
    return;
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    res.status(413).json({
      error: 'Image exceeds the 5 MB size limit. Please choose a smaller file.',
    });
    return;
  }

  const detected = detectImageTypeFromBuffer(buffer);
  if (!detected) {
    res.status(415).json({
      error: 'Unsupported image format. Please upload a valid JPG, JPEG, PNG, or WebP file.',
    });
    return;
  }

  const mediaId = `med_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const cleanName = (parsed.data.fileName || `image.${detected.ext}`)
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .slice(0, 120);

  try {
    await persistMediaToFirestoreRest({
      mediaId,
      ownerId: req.authUser.uid,
      folder: parsed.data.folder,
      fileName: cleanName || `image.${detected.ext}`,
      mimeType: detected.mime,
      buffer,
      idToken: req.idToken,
    });

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    setCachedMedia(mediaId, {
      buffer,
      mimeType: detected.mime,
      etag: `"${sha256}"`,
      size: buffer.length,
    });

    res.status(201).json({
      url: `/api/media/${mediaId}`,
      mediaId,
      mimeType: detected.mime,
      size: buffer.length,
      persistent: true,
    });
  } catch (err) {
    const isProd = process.env.NODE_ENV === 'production';
    res.status(500).json({
      error: isProd
        ? 'Unable to persist uploaded image. Please try again.'
        : err instanceof Error
          ? err.message
          : 'Unable to persist uploaded image.',
    });
  }
}

export async function handleServeMediaAsset(req: Request, res: Response): Promise<void> {
  const mediaId = String(req.params.mediaId || '').trim();
  if (!SAFE_ID_REGEX.test(mediaId)) {
    res.status(400).json({ error: 'Invalid media ID.' });
    return;
  }

  const sendEntry = (entry: CachedMediaEntry) => {
    if (req.headers['if-none-match'] === entry.etag) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', entry.mimeType);
    res.setHeader('Content-Length', String(entry.buffer.length));
    res.setHeader('ETag', entry.etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).send(entry.buffer);
  };

  const cached = getCachedMedia(mediaId);
  if (cached) {
    sendEntry(cached);
    return;
  }

  // Try Admin Firestore first if available, otherwise Firestore REST API
  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const metaSnap = await adminDb.collection('mediaAssets').doc(mediaId).get();
      if (metaSnap.exists) {
        const meta = metaSnap.data() as {
          mimeType?: string;
          chunkCount?: number;
          sha256?: string;
        };
        const count = Math.max(1, Math.min(20, Number(meta.chunkCount || 1)));
        const chunkSnaps = await Promise.all(
          Array.from({ length: count }, (_, idx) =>
            adminDb.collection('mediaAssets').doc(mediaId).collection('chunks').doc(`chunk_${idx}`).get(),
          ),
        );
        const b64 = chunkSnaps
          .map((s) => (s.exists ? String(s.data()?.data || '') : ''))
          .join('');
        if (b64) {
          const buffer = Buffer.from(b64, 'base64');
          const entry: CachedMediaEntry = {
            buffer,
            mimeType: meta.mimeType || 'image/jpeg',
            etag: `"${meta.sha256 || mediaId}"`,
            size: buffer.length,
          };
          setCachedMedia(mediaId, entry);
          sendEntry(entry);
          return;
        }
      }
    } catch {
      // Fallback to Firestore REST API on Starter Tier projects
    }
  }

  try {
    const metaFields = await fetchFirestoreFields(`mediaAssets/${encodeURIComponent(mediaId)}`);
    if (!metaFields) {
      res.status(404).json({ error: 'Media asset not found.' });
      return;
    }
    const mimeType = metaFields.mimeType?.stringValue || 'image/jpeg';
    const chunkCount = Math.max(1, Math.min(20, Number(metaFields.chunkCount?.integerValue || 1)));
    const sha256 = metaFields.sha256?.stringValue || mediaId;

    const chunkDocs = await Promise.all(
      Array.from({ length: chunkCount }, (_, idx) =>
        fetchFirestoreFields(`mediaAssets/${encodeURIComponent(mediaId)}/chunks/chunk_${idx}`),
      ),
    );

    if (chunkDocs.some((c) => !c || !c.data?.stringValue)) {
      res.status(404).json({ error: 'Media asset data incomplete.' });
      return;
    }

    const base64Combined = chunkDocs.map((c) => c!.data!.stringValue!).join('');
    const buffer = Buffer.from(base64Combined, 'base64');
    if (buffer.length === 0) {
      res.status(404).json({ error: 'Media asset empty.' });
      return;
    }

    const entry: CachedMediaEntry = {
      buffer,
      mimeType,
      etag: `"${sha256}"`,
      size: buffer.length,
    };
    setCachedMedia(mediaId, entry);
    sendEntry(entry);
  } catch (err) {
    const isProd = process.env.NODE_ENV === 'production';
    res.status(500).json({
      error: isProd
        ? 'Unable to load media asset.'
        : err instanceof Error
          ? err.message
          : 'Unable to load media asset.',
    });
  }
}

const SAFE_UPLOAD_FILENAME = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/;

export async function handleServeUploadedImage(req: Request, res: Response): Promise<void> {
  const filename = String(req.params.filename || '');
  if (!SAFE_UPLOAD_FILENAME.test(filename)) {
    res.status(400).json({ error: 'Invalid image filename.' });
    return;
  }

  const fullPath = path.resolve(UPLOAD_DIR, filename);
  if (!fullPath.startsWith(UPLOAD_DIR + path.sep)) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }

  try {
    const data = await fs.readFile(fullPath);
    const ext = path.extname(filename).toLowerCase();
    const contentType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).send(data);
  } catch {
    res.status(404).json({ error: 'Uploaded image not found.' });
  }
}
