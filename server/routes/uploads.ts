import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.ts';

export const UPLOAD_DIR = path.resolve(os.tmpdir(), 'venturesphere-uploads');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const uploadImageSchema = z.object({
  fileName: z.string().trim().min(1).max(160).optional(),
  mimeType: z.string().trim().max(80).optional(),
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

  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const safePrefix = (req.authUser?.uid || 'user').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    const filename = `img_${safePrefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
    const fullPath = path.join(UPLOAD_DIR, filename);

    await fs.writeFile(fullPath, buffer);
    const relativeUrl = `/api/uploads/${filename}`;

    res.status(201).json({
      url: relativeUrl,
      mimeType: detected.mime,
      size: buffer.length,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to save uploaded image on server.',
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
