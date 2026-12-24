import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { create } from 'zustand';
import { APP_CONFIG } from '@/src/config/env';
import { auth, hasFirebaseConfig } from '@/src/services/firebase';
import { repositories } from '@/src/services/repositories';
import { buildFirebaseSession } from '@/src/services/repositories/firebaseRepositories';
import type { AuthSession } from '@/src/types/domain';

interface AuthState {
  session: AuthSession | null;
  firebaseUser: FirebaseUser | null;
  hydrated: boolean;
  hydrate: () => () => void;
  setSession: (session: AuthSession | null) => void;
  clearSession: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  firebaseUser: null,
  hydrated: false,

  hydrate: () => {
    if (APP_CONFIG.dataSource !== 'firebase' && APP_CONFIG.dataSource !== 'api') {
      void repositories.auth
        .getSession()
        .then((session) => set({ session, hydrated: true }))
        .catch(() => set({ session: null, hydrated: true }));
      return () => undefined;
    }

    if (!hasFirebaseConfig) {
      set({ firebaseUser: null, session: null, hydrated: true });
      return () => undefined;
    }

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        set({
          firebaseUser: fbUser,
          session: buildFirebaseSession(fbUser),
          hydrated: true,
        });
      } else {
        set({
          firebaseUser: null,
          session: null,
          hydrated: true,
        });
      }
    });

    return unsubscribe;
  },

  setSession: (session) => set({ session, hydrated: true }),

  clearSession: async () => {
    await repositories.auth.logout();
    set({ session: null, firebaseUser: null });
  },
}));
