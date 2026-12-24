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

let cachedConfig: FirebaseAppletConfig | null = null;

export function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;

  if (!parsed.projectId || !parsed.apiKey || !parsed.firestoreDatabaseId) {
    throw new Error('Configuração Firebase incompleta em firebase-applet-config.json.');
  }

  cachedConfig = {
    projectId: parsed.projectId,
    appId: parsed.appId ?? '',
    apiKey: parsed.apiKey,
    authDomain: parsed.authDomain ?? '',
    firestoreDatabaseId: parsed.firestoreDatabaseId,
    storageBucket: parsed.storageBucket ?? '',
    messagingSenderId: parsed.messagingSenderId ?? '',
  };

  return cachedConfig;
}
