import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { BOOTSTRAPPED_ADMIN_EMAIL, type PublicRole, type UserProfile } from '../../shared/types.ts';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { createInitialUserProfile, getUserProfile, syncEmailVerifiedFlag } from '../services/firestoreService.ts';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  needsRoleSelection: boolean;
  registerWithEmail: (params: {
    fullName: string;
    email: string;
    password: string;
    role: PublicRole;
  }) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile | null>;
  loginWithGoogle: (preferredRole?: PublicRole) => Promise<{ needsRole: boolean; profile: UserProfile | null }>;
  completeGoogleRoleSelection: (role: PublicRole, fullName?: string) => Promise<UserProfile>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  sendResetEmail: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsRoleSelection, setNeedsRoleSelection] = useState(false);
  const [, setAuthRevision] = useState(0);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setFirebaseUser(user);

      if (!user) {
        setProfile(null);
        setNeedsRoleSelection(false);
        setLoading(false);
        return;
      }

      try {
        // Ensure the cached JWT reflects email_verified if verification happened out-of-band
        if (user.emailVerified) {
          const tokenRes = await user.getIdTokenResult();
          if (tokenRes.claims.email_verified !== true) {
            await user.getIdToken(true);
          }
        }

        const existing = await getUserProfile(user.uid);
        if (!existing) {
          if (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified) {
            const adminProfile = await createInitialUserProfile({
              uid: user.uid,
              fullName: user.displayName || 'Platform Administrator',
              email: user.email,
              emailVerified: user.emailVerified,
              role: 'admin',
              profileImage: user.photoURL || '',
            });
            setProfile(adminProfile);
            setNeedsRoleSelection(false);
          } else {
            setProfile(null);
            setNeedsRoleSelection(true);
          }
        } else {
          if (user.emailVerified && !existing.emailVerified) {
            await syncEmailVerifiedFlag(user.uid, true);
          }
          setNeedsRoleSelection(false);
        }

        unsubProfile = onSnapshot(
          doc(db, 'users', user.uid),
          (snap) => {
            if (snap.exists()) {
              setProfile(snap.data() as UserProfile);
              setNeedsRoleSelection(false);
            }
            setLoading(false);
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          },
        );
      } catch (error) {
        console.error('Error hydrating authenticated user profile:', error);
        setLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const registerWithEmail = useCallback(
    async ({
      fullName,
      email,
      password,
      role,
    }: {
      fullName: string;
      email: string;
      password: string;
      role: PublicRole;
    }) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: fullName });
      await sendEmailVerification(cred.user);
      const created = await createInitialUserProfile({
        uid: cred.user.uid,
        fullName,
        email,
        emailVerified: cred.user.emailVerified,
        role,
        profileImage: cred.user.photoURL || '',
      });
      setProfile(created);
      setNeedsRoleSelection(false);
    },
    [],
  );

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    if (cred.user.emailVerified) {
      await cred.user.getIdToken(true);
    }
    const existing = await getUserProfile(cred.user.uid);
    if (existing) {
      setProfile(existing);
      setNeedsRoleSelection(false);
    }
    return existing;
  }, []);

  const loginWithGoogle = useCallback(async (preferredRole?: PublicRole) => {
    const cred = await signInWithPopup(auth, googleProvider);
    const existing = await getUserProfile(cred.user.uid);
    if (existing) {
      setProfile(existing);
      setNeedsRoleSelection(false);
      return { needsRole: false, profile: existing };
    }

    if (cred.user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && cred.user.emailVerified) {
      const createdAdmin = await createInitialUserProfile({
        uid: cred.user.uid,
        fullName: cred.user.displayName || 'Platform Administrator',
        email: cred.user.email,
        emailVerified: true,
        role: 'admin',
        profileImage: cred.user.photoURL || '',
      });
      setProfile(createdAdmin);
      setNeedsRoleSelection(false);
      return { needsRole: false, profile: createdAdmin };
    }

    if (preferredRole) {
      const created = await createInitialUserProfile({
        uid: cred.user.uid,
        fullName: cred.user.displayName || 'VentureSphere User',
        email: cred.user.email || '',
        emailVerified: cred.user.emailVerified,
        role: preferredRole,
        profileImage: cred.user.photoURL || '',
      });
      setProfile(created);
      setNeedsRoleSelection(false);
      return { needsRole: false, profile: created };
    }

    setNeedsRoleSelection(true);
    return { needsRole: true, profile: null };
  }, []);

  const completeGoogleRoleSelection = useCallback(
    async (role: PublicRole, fullName?: string) => {
      const current = auth.currentUser;
      if (!current) {
        throw new Error('No authenticated user session found.');
      }
      const created = await createInitialUserProfile({
        uid: current.uid,
        fullName: fullName?.trim() || current.displayName || 'VentureSphere Member',
        email: current.email || '',
        emailVerified: current.emailVerified,
        role,
        profileImage: current.photoURL || '',
      });
      setProfile(created);
      setNeedsRoleSelection(false);
      return created;
    },
    [],
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Sign in first to verify your email.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    // Force refresh token so Firestore rules receive email_verified: true immediately
    await auth.currentUser.getIdToken(true);
    const verified = auth.currentUser.emailVerified;
    if (verified) {
      await syncEmailVerifiedFlag(auth.currentUser.uid, true);
    }
    setFirebaseUser(auth.currentUser);
    setAuthRevision((rev) => rev + 1);
    return verified;
  }, []);

  const sendResetEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setNeedsRoleSelection(false);
  }, []);

  const getIdToken = useCallback(async (forceRefresh = false) => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken(forceRefresh);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        needsRoleSelection,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
        completeGoogleRoleSelection,
        resendVerificationEmail,
        refreshVerificationStatus,
        sendResetEmail,
        logout,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
