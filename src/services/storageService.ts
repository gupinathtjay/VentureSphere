import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, db, storage } from '../lib/firebase.ts';

// Prevent Firebase Storage SDK from retrying silently when Cloud Storage bucket is unprovisioned
storage.maxUploadRetryTime = 5000;
storage.maxOperationRetryTime = 5000;

export type UploadProgressCallback = (percent: number, stage: string) => void;

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const EXTENSION_TO_MIME: Record<string, 'image/jpeg' | 'image/png' | 'image/webp'> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const CHUNK_CHAR_LIMIT = 450_000;
const STORAGE_STALL_TIMEOUT_MS = 4000;

let storageBucketUnavailable = false;

export function resolveImageMimeType(file: File): 'image/jpeg' | 'image/png' | 'image/webp' | '' {
  const rawType = (file.type || '').toLowerCase().trim();
  if (rawType === 'image/jpg' || rawType === 'image/jpeg') return 'image/jpeg';
  if (rawType === 'image/png') return 'image/png';
  if (rawType === 'image/webp') return 'image/webp';
  const match = file.name.toLowerCase().match(/\.(jpg|jpeg|png|webp)$/);
  return match ? EXTENSION_TO_MIME[`.${match[1]}`] || '' : '';
}

export function validateImageFile(file: File): string | null {
  const resolvedMime = resolveImageMimeType(file);
  if (!resolvedMime || !ALLOWED_IMAGE_MIME_TYPES.has(resolvedMime)) {
    return 'Unsupported file format. Please upload a JPG, JPEG, PNG, or WebP image.';
  }
  if (file.size <= 0) {
    return 'Selected image file is empty. Please choose a valid image.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image exceeds the 5 MB size limit. Please choose a smaller file.';
  }
  return null;
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
  return cleaned || 'image.jpg';
}

function generateMediaId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `med_${Date.now()}_${hex}`;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `len_${buffer.byteLength}_${Date.now()}`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Optimizes large images (> 850 KB or > 1600 px) client-side before persistent upload,
 * preserving aspect ratio and keeping the original file if compression doesn't save space.
 * Note: Any temporary Object URL is strictly scoped and immediately revoked in `finally`.
 */
async function optimizeImageFile(file: File): Promise<File> {
  const mime = resolveImageMimeType(file);
  if (!mime || typeof document === 'undefined' || typeof URL === 'undefined') {
    return file;
  }

  const shouldConsiderResize = file.size > 850 * 1024;
  let tempObjectUrl: string | null = null;
  try {
    tempObjectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for preview check.'));
      el.src = tempObjectUrl!;
    });

    const maxDim = 1600;
    const needsScale = img.naturalWidth > maxDim || img.naturalHeight > maxDim;
    if (!needsScale && !shouldConsiderResize) {
      return file;
    }

    const scale = needsScale ? Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight) : 1;
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const outputMime = mime === 'image/png' ? 'image/png' : 'image/webp';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outputMime, outputMime === 'image/png' ? undefined : 0.86),
    );

    if (!blob || blob.size === 0) return file;
    if (!needsScale && blob.size >= file.size * 0.92) return file;
    if (blob.size > MAX_IMAGE_BYTES) return file;

    const ext = outputMime === 'image/png' ? 'png' : 'webp';
    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.${ext}`, {
      type: outputMime,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    if (tempObjectUrl) {
      URL.revokeObjectURL(tempObjectUrl);
    }
  }
}

async function tryFirebaseStorageUpload(
  objectPath: string,
  file: File,
  onProgress?: UploadProgressCallback,
): Promise<string> {
  const mime = resolveImageMimeType(file) || 'image/jpeg';
  const storageRef = ref(storage, objectPath);

  return new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType: mime,
      cacheControl: 'public,max-age=31536000',
    });

    let settled = false;
    let lastProgressBytes = -1;
    const stallTimer = window.setInterval(() => {
      if (settled) return;
      if (task.snapshot.bytesTransferred === lastProgressBytes || lastProgressBytes === -1) {
        settled = true;
        window.clearInterval(stallTimer);
        task.cancel();
        storageBucketUnavailable = true;
        reject(new Error('Firebase Storage bucket is unavailable or timed out.'));
      } else {
        lastProgressBytes = task.snapshot.bytesTransferred;
      }
    }, STORAGE_STALL_TIMEOUT_MS);

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.bytesTransferred > 0) {
          lastProgressBytes = snapshot.bytesTransferred;
        }
        const pct = snapshot.totalBytes > 0 ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 85) : 15;
        onProgress?.(Math.max(10, Math.min(85, pct)), 'Uploading to cloud storage...');
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearInterval(stallTimer);
        const msg = err?.message || '';
        if (msg.includes('bucket-not-found') || msg.includes('retry-limit-exceeded') || msg.includes('404')) {
          storageBucketUnavailable = true;
        }
        reject(err);
      },
      async () => {
        if (settled) return;
        settled = true;
        window.clearInterval(stallTimer);
        try {
          onProgress?.(92, 'Generating permanent download URL...');
          const url = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100, 'Upload complete');
          resolve(url);
        } catch (urlErr) {
          reject(urlErr);
        }
      },
    );
  });
}

async function persistMediaToFirestoreSdk(params: {
  ownerId: string;
  folder: 'product-images' | 'profile-images';
  file: File;
  onProgress?: UploadProgressCallback;
}): Promise<string> {
  const mime = resolveImageMimeType(params.file) || 'image/jpeg';
  const mediaId = generateMediaId();

  params.onProgress?.(18, 'Preparing persistent media asset...');
  const arrayBuffer = await params.file.arrayBuffer();
  if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error('Image size must be between 1 byte and 5 MB.');
  }

  const sha256 = await computeSha256Hex(arrayBuffer);
  const base64All = arrayBufferToBase64(arrayBuffer);
  const chunks: string[] = [];
  for (let offset = 0; offset < base64All.length; offset += CHUNK_CHAR_LIMIT) {
    chunks.push(base64All.slice(offset, offset + CHUNK_CHAR_LIMIT));
  }

  if (chunks.length === 0 || chunks.length > 20) {
    throw new Error('Image exceeds maximum database chunk limit.');
  }

  const metaRef = doc(db, 'mediaAssets', mediaId);
  params.onProgress?.(25, 'Saving image metadata to database...');
  await setDoc(metaRef, {
    id: mediaId,
    ownerId: params.ownerId,
    folder: params.folder,
    fileName: sanitizeFileName(params.file.name),
    mimeType: mime,
    byteLength: arrayBuffer.byteLength,
    chunkCount: chunks.length,
    sha256,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    // Write chunks in batches of up to 4 docs so progress advances smoothly and payload stays modest
    const batchSize = 4;
    for (let start = 0; start < chunks.length; start += batchSize) {
      const batch = writeBatch(db);
      const end = Math.min(start + batchSize, chunks.length);
      for (let i = start; i < end; i += 1) {
        const chunkRef = doc(db, 'mediaAssets', mediaId, 'chunks', `chunk_${i}`);
        batch.set(chunkRef, {
          index: i,
          ownerId: params.ownerId,
          data: chunks[i],
        });
      }
      await batch.commit();
      const progress = 25 + Math.round((end / chunks.length) * 65);
      params.onProgress?.(progress, `Storing persistent image data (${end}/${chunks.length})...`);
    }
  } catch (chunkErr) {
    await deleteDoc(metaRef).catch(() => {});
    throw chunkErr;
  }

  const permanentUrl = `/api/media/${mediaId}`;
  params.onProgress?.(95, 'Verifying permanent image URL...');
  const verified = await verifyMediaUrlAvailable(permanentUrl);
  if (!verified) {
    throw new Error('Image was saved, but verification of the permanent image URL failed. Please retry.');
  }

  params.onProgress?.(100, 'Upload complete');
  return permanentUrl;
}

async function verifyMediaUrlAvailable(url: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      if (res.ok) return true;
    } catch {
      // retry once briefly
    }
    if (attempt === 0) {
      await new Promise((r) => window.setTimeout(r, 250));
    }
  }
  return false;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length > 0) {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.onabort = () => reject(new Error('Reading the selected image file was cancelled.'));
    reader.readAsDataURL(file);
  });
}

async function uploadViaBackendApi(
  file: File,
  folder: 'product-images' | 'profile-images',
  explicitToken?: string,
  onProgress?: UploadProgressCallback,
): Promise<string> {
  const token = explicitToken || (await auth.currentUser?.getIdToken().catch(() => null));
  if (!token) {
    throw new Error('Authentication required to upload images.');
  }

  onProgress?.(35, 'Uploading image through server...');
  const dataUrl = await readFileAsDataUrl(file);
  const resolvedMime = resolveImageMimeType(file) || 'image/jpeg';

  const resp = await fetch('/api/products/upload-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      fileName: file.name,
      mimeType: resolvedMime,
      folder,
      dataBase64: dataUrl,
    }),
    signal: AbortSignal.timeout(25000),
  });

  const payload = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!resp.ok || !payload.url) {
    throw new Error(payload.error || `Server image upload failed (HTTP ${resp.status}).`);
  }

  onProgress?.(100, 'Upload complete');
  return payload.url;
}

async function uploadPersistentImage(params: {
  ownerId: string;
  folder: 'product-images' | 'profile-images';
  file: File;
  idToken?: string;
  onProgress?: UploadProgressCallback;
}): Promise<string> {
  const validationError = validateImageFile(params.file);
  if (validationError) {
    throw new Error(validationError);
  }

  params.onProgress?.(8, 'Validating & optimizing image...');
  const preparedFile = await optimizeImageFile(params.file);
  const objectPath = `${params.folder}/${params.ownerId}/${Date.now()}_${sanitizeFileName(preparedFile.name)}`;

  if (!storageBucketUnavailable) {
    try {
      return await tryFirebaseStorageUpload(objectPath, preparedFile, params.onProgress);
    } catch {
      // Fall through to persistent Firestore MediaStore
    }
  }

  try {
    if (auth.currentUser && auth.currentUser.uid === params.ownerId) {
      return await persistMediaToFirestoreSdk({
        ownerId: params.ownerId,
        folder: params.folder,
        file: preparedFile,
        onProgress: params.onProgress,
      });
    }
  } catch (sdkErr) {
    // Fall back to authenticated backend upload endpoint
    try {
      return await uploadViaBackendApi(preparedFile, params.folder, params.idToken, params.onProgress);
    } catch (apiErr) {
      throw apiErr instanceof Error ? apiErr : sdkErr;
    }
  }

  return uploadViaBackendApi(preparedFile, params.folder, params.idToken, params.onProgress);
}

export async function uploadProfileImage(
  userId: string,
  file: File,
  idToken?: string,
  onProgress?: UploadProgressCallback,
): Promise<string> {
  return uploadPersistentImage({
    ownerId: userId,
    folder: 'profile-images',
    file,
    idToken,
    onProgress,
  });
}

export async function uploadProductImage(
  sellerId: string,
  file: File,
  idToken?: string,
  onProgress?: UploadProgressCallback,
): Promise<string> {
  return uploadPersistentImage({
    ownerId: sellerId,
    folder: 'product-images',
    file,
    idToken,
    onProgress,
  });
}

export function extractMediaIdFromUrl(fileUrl?: string | null): string | null {
  if (!fileUrl) return null;
  const trimmed = fileUrl.trim();
  const prefix = '/api/media/';
  if (!trimmed.startsWith(prefix)) return null;
  const mediaId = trimmed.slice(prefix.length).split(/[?#]/)[0]?.trim() || '';
  return /^[a-zA-Z0-9_-]{2,128}$/.test(mediaId) ? mediaId : null;
}

export async function deleteStorageFileByUrl(fileUrl?: string | null): Promise<void> {
  if (!fileUrl) return;

  if (fileUrl.includes('firebasestorage.googleapis.com') || fileUrl.startsWith('gs://')) {
    try {
      const fileRef = ref(storage, fileUrl);
      await deleteObject(fileRef);
    } catch {
      // Ignore already-deleted or permission-restricted objects cleanly
    }
    return;
  }

  const mediaId = extractMediaIdFromUrl(fileUrl);
  if (!mediaId) return;

  try {
    const metaRef = doc(db, 'mediaAssets', mediaId);
    const metaSnap = await getDoc(metaRef);
    if (!metaSnap.exists()) return;
    const data = metaSnap.data() as { chunkCount?: number };
    const chunkCount = Math.max(0, Math.min(20, Number(data.chunkCount || 0)));

    if (chunkCount > 0) {
      const batch = writeBatch(db);
      for (let i = 0; i < chunkCount; i += 1) {
        batch.delete(doc(db, 'mediaAssets', mediaId, 'chunks', `chunk_${i}`));
      }
      await batch.commit();
    }
    await deleteDoc(metaRef);
  } catch {
    // Ignore if already deleted, owned by another user, or offline
  }
}
