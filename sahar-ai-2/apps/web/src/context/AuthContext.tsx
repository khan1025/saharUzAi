import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import type { AuthMeResponse, UserProfile } from '@sahar-ai/contracts';
import { apiBaseUrl, getFirebaseAuth, googleProvider, isFirebaseConfigured } from '../lib/firebase';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  isSuperAdmin: boolean;
  loading: boolean;
  previewMode: boolean;
  error: string | null;
  isConfigured: boolean;
  signInWithGoogle: () => Promise<void>;
  enterPreviewMode: () => void;
  signOut: () => Promise<void>;
  fetchWithAuth: (path: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [previewMode, setPreviewMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Short-lived ID token fetched strictly on demand — never persisted to localStorage
  const fetchWithAuth = useCallback(
    async (path: string, init: RequestInit = {}): Promise<Response> => {
      const token = firebaseUser ? await firebaseUser.getIdToken() : '';
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(`${apiBaseUrl}${path}`, {
        ...init,
        headers,
      });
    },
    [firebaseUser]
  );

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setLoading(false);
      return;
    }

    return onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setError(null);
      if (!user) {
        setProfile(null);
        setIsSuperAdmin(false);
        setLoading(false);
        return;
      }

      try {
        const token = await user.getIdToken();
        const res = await fetch(`${apiBaseUrl}/api/v1/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as AuthMeResponse;
        setProfile(data.user);
        setIsSuperAdmin(Boolean(data.isSuperAdmin));
        setPreviewMode(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to verify session');
        setProfile(null);
        setIsSuperAdmin(false);
      } finally {
        setLoading(false);
      }
    });
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase configuration is missing');
      return;
    }
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    }
  }, []);

  const enterPreviewMode = useCallback(() => {
    setPreviewMode(true);
    setError(null);
  }, []);

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (firebaseUser && auth) {
      try {
        const token = await firebaseUser.getIdToken();
        await fetch(`${apiBaseUrl}/api/v1/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Best-effort audit logout
      }
      await fbSignOut(auth);
    }
    setPreviewMode(false);
    setProfile(null);
    setIsSuperAdmin(false);
  }, [firebaseUser]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        isSuperAdmin,
        loading,
        previewMode,
        error,
        isConfigured: isFirebaseConfigured,
        signInWithGoogle,
        enterPreviewMode,
        signOut,
        fetchWithAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
