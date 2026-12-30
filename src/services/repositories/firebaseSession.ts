import type { User as FirebaseUser } from 'firebase/auth';
import type { AuthSession } from '@/src/types/domain';

export type FederatedProvider = 'google' | 'github' | 'microsoft' | 'apple';

export function detectFirebaseProvider(fbUser: FirebaseUser): FederatedProvider {
  for (const info of fbUser.providerData) {
    if (info.providerId === 'github.com') return 'github';
    if (info.providerId === 'microsoft.com') return 'microsoft';
    if (info.providerId === 'apple.com') return 'apple';
    if (info.providerId === 'google.com') return 'google';
  }
  return 'google';
}

export function buildFirebaseSession(
  fbUser: FirebaseUser,
  preferredProvider?: FederatedProvider
): AuthSession {
  const detectedProvider = preferredProvider ?? detectFirebaseProvider(fbUser);

  return {
    userId: fbUser.uid,
    provider: detectedProvider,
    tokens: {
      accessToken: fbUser.uid,
      refreshToken: fbUser.refreshToken ?? '',
    },
    signedInAt: new Date().toISOString(),
  };
}
