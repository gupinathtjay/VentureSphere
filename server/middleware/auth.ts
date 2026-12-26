import type { NextFunction, Request, Response } from 'express';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../../shared/types.ts';
import { getAdminAuth, getAdminFirestore, getFirebaseAppletConfig } from '../config/firebaseAdmin.ts';

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
  idToken?: string;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Provide a Bearer Firebase ID token.' });
    return;
  }

  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Invalid Authorization header.' });
    return;
  }

  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    res.status(503).json({ error: 'Firebase authentication is not configured on the server.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email ?? null,
      emailVerified: Boolean(decoded.email_verified),
    };
    req.idToken = idToken;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}

export async function isAdminUser(req: AuthenticatedRequest): Promise<boolean> {
  const user = req.authUser;
  if (!user) return false;
  if (user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }

  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const snap = await adminDb.collection('admins').doc(user.uid).get();
      if (snap.exists) return true;
    } catch {
      // Fallback to authenticated Firestore REST API check on Starter Tier projects
    }
  }

  const config = getFirebaseAppletConfig();
  if (config && req.idToken) {
    try {
      const databaseId = config.firestoreDatabaseId || '(default)';
      const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/admins/${encodeURIComponent(user.uid)}`;
      const res = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${req.idToken}` },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const ok = await isAdminUser(req);
  if (!ok) {
    res.status(403).json({ error: 'Administrator permission is required for this action.' });
    return;
  }
  next();
}

