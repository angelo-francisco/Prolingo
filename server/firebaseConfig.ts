import fs from 'node:fs';
import path from 'node:path';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
}

type EnvRecord = Readonly<Record<string, string | undefined>>;

function pickValue(envVal: string | undefined, fileVal: string | undefined, fallback = ''): string {
  const trimmedEnv = envVal?.trim();
  if (trimmedEnv) return trimmedEnv;
  const trimmedFile = fileVal?.trim();
  if (trimmedFile) return trimmedFile;
  return fallback;
}

/**
 * Resolves Firebase configuration giving priority to server environment variables
 * and falling back to values from a local gitignored firebase-applet-config.json.
 */
export function resolveFirebaseConfig(
  env: EnvRecord,
  fileConfig: Partial<FirebaseAppletConfig> = {}
): FirebaseAppletConfig {
  const projectId = pickValue(env.FIREBASE_PROJECT_ID, fileConfig.projectId);
  const apiKey = pickValue(env.FIREBASE_API_KEY, fileConfig.apiKey);
  const firestoreDatabaseId = pickValue(
    env.FIREBASE_FIRESTORE_DATABASE_ID,
    fileConfig.firestoreDatabaseId
  );

  if (!projectId || !apiKey || !firestoreDatabaseId) {
    throw new Error(
      'Configuração Firebase incompleta. Define FIREBASE_PROJECT_ID, FIREBASE_API_KEY e FIREBASE_FIRESTORE_DATABASE_ID no .env ou cria firebase-applet-config.json a partir do ficheiro de exemplo.'
    );
  }

  return {
    projectId,
    appId: pickValue(env.FIREBASE_APP_ID, fileConfig.appId),
    apiKey,
    authDomain: pickValue(env.FIREBASE_AUTH_DOMAIN, fileConfig.authDomain),
    firestoreDatabaseId,
    storageBucket: pickValue(env.FIREBASE_STORAGE_BUCKET, fileConfig.storageBucket),
    messagingSenderId: pickValue(env.FIREBASE_MESSAGING_SENDER_ID, fileConfig.messagingSenderId),
  };
}

let cachedConfig: FirebaseAppletConfig | null = null;

export function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;

  let fileConfig: Partial<FirebaseAppletConfig> = {};
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    fileConfig = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
  }

  cachedConfig = resolveFirebaseConfig(process.env, fileConfig);
  return cachedConfig;
}
