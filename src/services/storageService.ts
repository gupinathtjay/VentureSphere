import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from '../lib/firebase.ts';

// Prevent Firebase Storage SDK from retrying silently for 10 minutes when Storage is uninitialized or blocked
storage.maxUploadRetryTime = 7500;
storage.maxOperationRetryTime = 7500;

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const EXTENSION_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const STORAGE_TIMEOUT_MS = 7500;

function resolveImageMimeType(file: File): string {
  const rawType = (file.type || '').toLowerCase().trim();
  if (rawType) {
    return rawType === 'image/jpg' ? 'image/jpeg' : rawType;
  }
  const match = file.name.toLowerCase().match(/\.(jpg|jpeg|png|webp)$/);
  return match ? EXTENSION_TO_MIME[`.${match[1]}`] || '' : '';
}

export function validateImageFile(file: File): string | null {
  const resolvedMime = resolveImageMimeType(file);
  if (!ALLOWED_IMAGE_MIME_TYPES.has(resolvedMime)) {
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
    .slice(0, 64);
  return cleaned || 'image.jpg';
}

function mapStorageError(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('storage/unauthorized')) {
    return new Error(
      'Permission denied uploading image. Ensure your email is verified and Firebase Storage rules are deployed.',
    );
  }
  if (message.includes('storage/bucket-not-found') || message.includes('storage/unknown')) {
    return new Error(
      'Firebase Storage bucket is not initialized yet. Enable Storage in your Firebase Console to upload files.',
    );
  }
  if (message.includes('storage/retry-limit-exceeded') || message.includes('timed out')) {
    return new Error('Image upload timed out. Please check your connection or paste an image URL below.');
  }
  return new Error(message || 'Image upload failed. Please try again.');
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(timeoutMessage)), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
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

async function uploadViaBackendApi(file: File, explicitToken?: string): Promise<string> {
  const token = explicitToken || (await auth.currentUser?.getIdToken().catch(() => null));
  if (!token) {
    throw new Error('Authentication required to upload images.');
  }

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
      dataBase64: dataUrl,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const payload = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!resp.ok || !payload.url) {
    throw new Error(payload.error || `Server image upload failed (HTTP ${resp.status}).`);
  }
  return payload.url;
}

async function uploadToFirebaseWithFallback(
  objectPath: string,
  file: File,
  idToken?: string,
): Promise<string> {
  const resolvedMime = resolveImageMimeType(file) || 'image/jpeg';
  try {
    const storageRef = ref(storage, objectPath);
    const snapshot = await withTimeout(
      uploadBytes(storageRef, file, {
        contentType: resolvedMime,
        cacheControl: 'public,max-age=3600',
      }),
      STORAGE_TIMEOUT_MS,
      'Firebase Storage upload timed out.',
    );
    return await withTimeout(
      getDownloadURL(snapshot.ref),
      5000,
      'Retrieving uploaded image URL timed out.',
    );
  } catch (storageErr) {
    try {
      return await uploadViaBackendApi(file, idToken);
    } catch (fallbackErr) {
      if (fallbackErr instanceof Error && fallbackErr.message) {
        throw fallbackErr;
      }
      throw mapStorageError(storageErr);
    }
  }
}

export async function uploadProfileImage(userId: string, file: File, idToken?: string): Promise<string> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }
  const objectPath = `profile-images/${userId}/${Date.now()}_${sanitizeFileName(file.name)}`;
  return uploadToFirebaseWithFallback(objectPath, file, idToken);
}

export async function uploadProductImage(sellerId: string, file: File, idToken?: string): Promise<string> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }
  const objectPath = `product-images/${sellerId}/${Date.now()}_${sanitizeFileName(file.name)}`;
  return uploadToFirebaseWithFallback(objectPath, file, idToken);
}

export async function deleteStorageFileByUrl(fileUrl?: string | null): Promise<void> {
  if (!fileUrl) return;
  if (!fileUrl.includes('firebasestorage.googleapis.com') && !fileUrl.startsWith('gs://')) {
    return;
  }
  try {
    const fileRef = ref(storage, fileUrl);
    await deleteObject(fileRef);
  } catch {
    // Ignore already-deleted or external objects cleanly
  }
}
