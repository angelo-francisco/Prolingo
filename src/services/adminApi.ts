import { auth } from '@/src/services/firebaseAuth';
import type { Course, Lesson } from '@/src/types/domain';

const API_ADMIN_PREFIX = '/api/v1/admin';

interface MemoryElevation {
  uid: string;
  token: string;
  expiresAt: number;
}

// Keep elevation token strictly in JS memory (cleared on reload/lock/sign-out)
let memoryElevation: MemoryElevation | null = null;

export interface WebAuthnCredentialSummary {
  id: string;
  label: string;
  createdAt: string;
}

export interface AdminSessionStatus {
  email: string;
  uid: string;
  totpMode: 'none' | 'firebase_mfa' | 'server_totp';
  firebaseMfaTotpEnrolled: boolean;
  serverTotpEnrolled: boolean;
  webauthnEnrolled: boolean;
  webauthnCount: number;
  webauthnCredentials: WebAuthnCredentialSummary[];
  elevated: boolean;
  elevationMethod: 'firebase_mfa' | 'server_totp' | 'webauthn' | null;
  elevationExpiresAt: number | null;
}

export function getStoredElevationToken(uid: string | undefined): string | null {
  if (!uid || !memoryElevation) return null;
  if (memoryElevation.uid !== uid || memoryElevation.expiresAt <= Date.now()) {
    memoryElevation = null;
    return null;
  }
  return memoryElevation.token;
}

export function setStoredElevationToken(uid: string, token: string, expiresAt: number): void {
  memoryElevation = { uid, token, expiresAt };
}

export function clearStoredElevationToken(): void {
  memoryElevation = null;
}

async function adminRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown; forceTokenRefresh?: boolean } = {}
): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessão Firebase não iniciada.');
  }

  const idToken = await user.getIdToken(Boolean(options.forceTokenRefresh));
  const elevationToken = getStoredElevationToken(user.uid);

  const response = await fetch(`${API_ADMIN_PREFIX}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      ...(elevationToken ? { 'X-Admin-Elevation': elevationToken } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (!response.ok) {
    let message = 'Erro ao comunicar com o painel de administração.';
    try {
      const errBody = (await response.json()) as { error?: string };
      if (typeof errBody.error === 'string' && errBody.error.trim()) {
        message = errBody.error;
      }
    } catch {
      // Ignore invalid JSON error
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const adminApi = {
  fetchSession: (forceRefresh = false) =>
    adminRequest<AdminSessionStatus>('/session', { forceTokenRefresh: forceRefresh }),

  setupServerTotp: () =>
    adminRequest<{ secret: string; otpauthUri: string; expiresInSeconds: number }>(
      '/auth/totp/setup',
      { method: 'POST', forceTokenRefresh: true }
    ),

  confirmServerTotp: async (code: string) => {
    const uid = auth.currentUser?.uid;
    const res = await adminRequest<{
      ok: boolean;
      elevationToken: string;
      expiresAt: number;
      method: 'server_totp';
    }>('/auth/totp/confirm', {
      method: 'POST',
      body: { code },
    });
    if (uid && res.elevationToken) {
      setStoredElevationToken(uid, res.elevationToken, res.expiresAt);
    }
    return res;
  },

  markFirebaseMfaTotp: async () => {
    const uid = auth.currentUser?.uid;
    const res = await adminRequest<{
      ok: boolean;
      elevationToken: string;
      expiresAt: number;
      method: 'firebase_mfa';
    }>('/auth/totp/mark-firebase-mfa', {
      method: 'POST',
      forceTokenRefresh: true,
    });
    if (uid && res.elevationToken) {
      setStoredElevationToken(uid, res.elevationToken, res.expiresAt);
    }
    return res;
  },

  verifyTotpChallenge: async (params: { code?: string; mode?: 'firebase_mfa' | 'server_totp' }) => {
    const uid = auth.currentUser?.uid;
    const res = await adminRequest<{
      ok: boolean;
      elevationToken: string;
      expiresAt: number;
      method: 'firebase_mfa' | 'server_totp';
    }>('/auth/totp/verify', {
      method: 'POST',
      body: params.code ? { code: params.code } : {},
      forceTokenRefresh: params.mode === 'firebase_mfa',
    });
    if (uid && res.elevationToken) {
      setStoredElevationToken(uid, res.elevationToken, res.expiresAt);
    }
    return res;
  },

  getWebAuthnRegisterOptions: () =>
    adminRequest<{
      challenge: string;
      rp: { name: string; id: string };
      user: { id: string; name: string; displayName: string };
      excludeCredentials: Array<{ id: string }>;
    }>('/auth/webauthn/register-options', { method: 'POST' }),

  confirmWebAuthnRegister: async (payload: {
    credentialId: string;
    clientDataJSON: string;
    authenticatorData: string;
    publicKeySpki: string;
    alg: number;
    label?: string;
  }) => {
    const uid = auth.currentUser?.uid;
    const res = await adminRequest<{
      ok: boolean;
      elevationToken: string;
      expiresAt: number;
      method: 'webauthn';
      credential: WebAuthnCredentialSummary;
    }>('/auth/webauthn/register-confirm', {
      method: 'POST',
      body: payload,
    });
    if (uid && res.elevationToken) {
      setStoredElevationToken(uid, res.elevationToken, res.expiresAt);
    }
    return res;
  },

  getWebAuthnAuthOptions: () =>
    adminRequest<{
      challenge: string;
      rpId: string;
      allowCredentials: Array<{ id: string }>;
    }>('/auth/webauthn/auth-options', { method: 'POST' }),

  verifyWebAuthn: async (payload: {
    credentialId: string;
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
  }) => {
    const uid = auth.currentUser?.uid;
    const res = await adminRequest<{
      ok: boolean;
      elevationToken: string;
      expiresAt: number;
      method: 'webauthn';
    }>('/auth/webauthn/verify', {
      method: 'POST',
      body: payload,
    });
    if (uid && res.elevationToken) {
      setStoredElevationToken(uid, res.elevationToken, res.expiresAt);
    }
    return res;
  },

  deleteWebAuthnCredential: (credentialId: string) =>
    adminRequest<{ ok: boolean; webauthnCredentials: WebAuthnCredentialSummary[] }>(
      `/auth/webauthn/${encodeURIComponent(credentialId)}`,
      { method: 'DELETE' }
    ),

  fetchCourse: () =>
    adminRequest<{ course: Course; isSeededInFirestore: boolean }>('/course'),

  saveCourseStructure: (course: Course) =>
    adminRequest<{ course: Course; isSeededInFirestore: boolean }>('/course/structure', {
      method: 'PUT',
      body: {
        slug: course.slug,
        title: course.title,
        description: course.description,
        chapters: course.chapters.map((ch) => ({
          id: ch.id,
          kicker: ch.kicker,
          title: ch.title,
          subtitle: ch.subtitle,
          queryTag: ch.queryTag,
          units: ch.units.map((u) => ({
            id: u.id,
            title: u.title,
            lessonIds: u.lessons.map((l) => l.id),
          })),
        })),
        lessonLayouts: course.chapters.flatMap((ch) =>
          ch.units.flatMap((u) =>
            u.lessons.map((l) => ({
              id: l.id,
              offset: l.offset,
              kind: l.kind,
              xpReward: l.xpReward,
              shortLabel: l.shortLabel,
            }))
          )
        ),
      },
    }),

  saveLesson: (lesson: Lesson) =>
    adminRequest<{ lesson: Lesson; course: Course }>(`/lessons/${encodeURIComponent(lesson.id)}`, {
      method: 'PUT',
      body: {
        id: lesson.id,
        chapterId: lesson.chapterId,
        unitId: lesson.unitId,
        order: lesson.order,
        title: lesson.title,
        shortLabel: lesson.shortLabel,
        description: lesson.description,
        codePreview: lesson.codePreview,
        xpReward: lesson.xpReward,
        kind: lesson.kind,
        estimatedMinutes: lesson.estimatedMinutes,
        offset: lesson.offset,
        learningObjectives: lesson.learningObjectives ?? [],
        questions: lesson.questions,
      },
    }),

  deleteLesson: (lessonId: string) =>
    adminRequest<{ course: Course }>(`/lessons/${encodeURIComponent(lessonId)}`, {
      method: 'DELETE',
    }),

  resetCourse: () =>
    adminRequest<{ course: Course }>('/course/reset', {
      method: 'POST',
    }),
};
