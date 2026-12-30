import type { User as FirebaseUser } from 'firebase/auth';
import { create } from 'zustand';
import { APP_CONFIG } from '@/src/config/env';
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
    let active = true;
    let unsubscribeAuth: (() => void) | null = null;
    let settled = false;

    const finishTimeout = setTimeout(() => {
      if (!settled && active) {
        settled = true;
        set({ hydrated: true });
      }
    }, 1500);

    if (APP_CONFIG.dataSource !== 'firebase' && APP_CONFIG.dataSource !== 'api') {
      void import('@/src/services/repositories')
        .then(({ repositories }) => repositories.auth.getSession())
        .then((session) => {
          if (!active) return;
          settled = true;
          clearTimeout(finishTimeout);
          set({ session, hydrated: true });
        })
        .catch(() => {
          if (!active) return;
          settled = true;
          clearTimeout(finishTimeout);
          set({ session: null, hydrated: true });
        });

      return () => {
        active = false;
        clearTimeout(finishTimeout);
      };
    }

    void Promise.all([
      import('firebase/auth'),
      import('@/src/services/firebaseAuth'),
      import('@/src/services/repositories/firebaseSession'),
    ])
      .then(([{ onAuthStateChanged }, { auth, hasFirebaseConfig }, { buildFirebaseSession }]) => {
        if (!active) return;
        if (!hasFirebaseConfig || !auth) {
          settled = true;
          clearTimeout(finishTimeout);
          set({ firebaseUser: null, session: null, hydrated: true });
          return;
        }

        unsubscribeAuth = onAuthStateChanged(
          auth,
          (fbUser) => {
            if (!active) return;
            settled = true;
            clearTimeout(finishTimeout);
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
          },
          () => {
            if (!active) return;
            settled = true;
            clearTimeout(finishTimeout);
            set({
              firebaseUser: null,
              session: null,
              hydrated: true,
            });
          }
        );
      })
      .catch(() => {
        if (!active) return;
        settled = true;
        clearTimeout(finishTimeout);
        set({
          firebaseUser: null,
          session: null,
          hydrated: true,
        });
      });

    return () => {
      active = false;
      clearTimeout(finishTimeout);
      unsubscribeAuth?.();
    };
  },

  setSession: (session) => set({ session, hydrated: true }),

  clearSession: async () => {
    try {
      const { repositories } = await import('@/src/services/repositories');
      await repositories.auth.logout();
    } finally {
      set({ session: null, firebaseUser: null });
    }
  },
}));
