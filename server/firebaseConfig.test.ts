import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFirebaseConfig } from './firebaseConfig.ts';

test('uses environment variables when provided without a local config file', () => {
  const cfg = resolveFirebaseConfig({
    FIREBASE_PROJECT_ID: 'demo-proj',
    FIREBASE_APP_ID: '1:123:web:abc',
    FIREBASE_API_KEY: 'test-key',
    FIREBASE_AUTH_DOMAIN: 'demo-proj.firebaseapp.com',
    FIREBASE_FIRESTORE_DATABASE_ID: '(default)',
    FIREBASE_STORAGE_BUCKET: 'demo-proj.firebasestorage.app',
    FIREBASE_MESSAGING_SENDER_ID: '123',
  });

  assert.equal(cfg.projectId, 'demo-proj');
  assert.equal(cfg.apiKey, 'test-key');
  assert.equal(cfg.firestoreDatabaseId, '(default)');
  assert.equal(cfg.authDomain, 'demo-proj.firebaseapp.com');
});

test('environment variables override values from local config file', () => {
  const cfg = resolveFirebaseConfig(
    {
      FIREBASE_PROJECT_ID: 'env-proj',
      FIREBASE_API_KEY: '   ',
    },
    {
      projectId: 'file-proj',
      apiKey: 'file-key',
      firestoreDatabaseId: 'file-db',
      appId: 'file-app',
    }
  );

  assert.equal(cfg.projectId, 'env-proj');
  assert.equal(cfg.apiKey, 'file-key');
  assert.equal(cfg.firestoreDatabaseId, 'file-db');
  assert.equal(cfg.appId, 'file-app');
});

test('throws clear error when required Firebase settings are missing', () => {
  assert.throws(
    () => resolveFirebaseConfig({}, { projectId: 'only-project' }),
    /Configuração Firebase incompleta/
  );
});
