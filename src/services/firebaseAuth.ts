import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GithubAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  getAuth,
  type Auth,
} from 'firebase/auth';

export interface FirebaseClientConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
}

// Optional local config file (gitignored for public repositories).
// Using import.meta.glob lets Vite build cleanly even when the file is absent.
const localConfigModules = import.meta.glob<Partial<FirebaseClientConfig>>(
  '../../firebase-applet-config.json',
  { eager: true, import: 'default' }
);
const localConfig = localConfigModules['../../firebase-applet-config.json'] ?? {};

export const firebaseConfig: FirebaseClientConfig = {
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID || localConfig.projectId || '').trim(),
  appId: (import.meta.env.VITE_FIREBASE_APP_ID || localConfig.appId || '').trim(),
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY || localConfig.apiKey || '').trim(),
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || localConfig.authDomain || '').trim(),
  firestoreDatabaseId: (
    import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    localConfig.firestoreDatabaseId ||
    '(default)'
  ).trim(),
  storageBucket: (
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    localConfig.storageBucket ||
    ''
  ).trim(),
  messagingSenderId: (
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    localConfig.messagingSenderId ||
    ''
  ).trim(),
};

export const hasFirebaseConfig = Boolean(
  firebaseConfig.projectId && firebaseConfig.apiKey && firebaseConfig.authDomain
);

export const firebaseApp: FirebaseApp | null = hasFirebaseConfig
  ? initializeApp(firebaseConfig)
  : null;

export const auth = (firebaseApp ? getAuth(firebaseApp) : undefined) as unknown as Auth;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const githubProvider = new GithubAuthProvider();
githubProvider.addScope('read:user');
githubProvider.addScope('user:email');

export const microsoftProvider = new OAuthProvider('microsoft.com');
microsoftProvider.setCustomParameters({ prompt: 'select_account' });

export const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');
