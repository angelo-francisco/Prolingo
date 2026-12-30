import { Router, type Response } from 'express';
import { z } from 'zod';
import { COURSE_CATALOG } from '../src/services/repositories/courseCatalog.ts';
import {
  COURSE_DOC_ID,
  flattenCourseLessons,
  recalculateOrders,
  removeLessonFromCourse,
  upsertLessonInCourse,
} from '../src/lib/cms/courseCms.ts';
import {
  buildOtpAuthUri,
  generateTotpSecret,
  issueAdminElevationToken,
  sealTotpSecret,
  unsealTotpSecret,
  verifyAdminElevationToken,
  verifyTotpCode,
} from './adminSecurity.ts';
import {
  generateWebAuthnChallenge,
  resolveRequestWebAuthnOrigin,
  verifyWebAuthnAuthentication,
  verifyWebAuthnRegistration,
  type StoredWebAuthnCredential,
} from './webauthn.ts';
import {
  isValidId,
  requireAdminIdentity,
  requireFullAdminSession,
  type AuthedRequest,
} from './auth.ts';
import {
  deleteLessonFromFirestore,
  getPublishedCourseState,
  persistFullCourseToFirestore,
  persistLessonAndStructureToFirestore,
} from './courseStore.ts';
import { FirestoreRestError, fsCommit, fsGetDoc, fsRunQuery } from './firestoreRest.ts';
import { createRateLimiter } from './rateLimit.ts';
import type { Course, Lesson } from '../src/types/domain.ts';

export const adminRouter = Router();

interface StoredAdminSecurityDoc {
  userId: string;
  email: string;
  totpMode: 'none' | 'firebase_mfa' | 'server_totp';
  totpCipher?: string;
  totpIv?: string;
  totpTag?: string;
  totpEnrolledAt?: string;
  webauthnCredentials?: StoredWebAuthnCredential[];
}

const pendingTotpSetups = new Map<string, { secret: string; expiresAt: number }>();
const pendingWebAuthnChallenges = new Map<
  string,
  { challenge: string; purpose: 'register' | 'auth'; rpId: string; origin: string; expiresAt: number }
>();

const adminAuthRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  keyPrefix: 'admin-auth',
});

const safeIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/);

const questionSchema = z.discriminatedUnion('type', [
  z.object({
    id: safeIdSchema,
    type: z.literal('concept_lesson'),
    prompt: z.string().trim().min(1).max(300),
    description: z.string().trim().min(1).max(800),
    highlightToken: z.string().trim().max(80).optional(),
    fileName: z.string().trim().min(1).max(60),
    languageLabel: z.string().trim().min(1).max(40),
    codeSnippet: z.string().max(2000),
    steps: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(120),
          body: z.string().trim().min(1).max(600),
        })
      )
      .min(1)
      .max(8),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('multiple_choice'),
    prompt: z.string().trim().min(1).max(400),
    highlightToken: z.string().trim().max(80).optional(),
    codeSnippet: z.string().max(2000).optional(),
    options: z
      .array(z.object({ id: safeIdSchema, label: z.string().trim().min(1).max(240) }))
      .min(2)
      .max(6),
    correctOptionId: safeIdSchema,
    hint: z.string().trim().max(400).optional(),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('true_false'),
    prompt: z.string().trim().min(1).max(400),
    statement: z.string().trim().max(500).optional(),
    codeSnippet: z.string().max(2000).optional(),
    correctValue: z.boolean(),
    hint: z.string().trim().max(400).optional(),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('fill_blank'),
    prompt: z.string().trim().min(1).max(400),
    codeTemplate: z.string().trim().min(1).max(600),
    acceptedAnswers: z.array(z.string().trim().min(1).max(120)).min(1).max(12),
    chips: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
    hint: z.string().trim().min(1).max(400),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('matching_pairs'),
    prompt: z.string().trim().min(1).max(400),
    pairs: z
      .array(
        z.object({
          id: safeIdSchema,
          left: z.string().trim().min(1).max(160),
          right: z.string().trim().min(1).max(200),
        })
      )
      .min(2)
      .max(8),
    hint: z.string().trim().max(400).optional(),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('ordering'),
    prompt: z.string().trim().min(1).max(400),
    subtitle: z.string().trim().max(300).optional(),
    items: z
      .array(z.object({ id: safeIdSchema, label: z.string().trim().min(1).max(200) }))
      .min(2)
      .max(10),
    correctOrder: z.array(safeIdSchema).min(2).max(10),
    hint: z.string().trim().max(400).optional(),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('predict_output'),
    prompt: z.string().trim().min(1).max(400),
    fileName: z.string().trim().min(1).max(60),
    codeSnippet: z.string().min(1).max(2000),
    highlightedLine: z.number().int().min(1).max(100).optional(),
    options: z
      .array(z.object({ id: safeIdSchema, label: z.string().trim().min(1).max(240) }))
      .min(2)
      .max(6),
    correctOptionId: safeIdSchema,
    hint: z.string().trim().max(400).optional(),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('write_code'),
    prompt: z.string().trim().min(1).max(400),
    subtitle: z.string().trim().max(300).optional(),
    fileName: z.string().trim().min(1).max(60),
    starterCode: z.string().max(1500),
    solutionExample: z.string().min(1).max(1500),
    quickTokens: z.array(z.string().max(40)).max(20),
    tests: z
      .array(
        z.object({
          id: safeIdSchema,
          label: z.string().trim().min(1).max(160),
          mustIncludeAll: z.array(z.string().min(1).max(120)).min(1).max(10),
        })
      )
      .min(1)
      .max(8),
    isFinalChallenge: z.boolean().optional(),
    hint: z.string().trim().max(400).optional(),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('fix_code'),
    prompt: z.string().trim().min(1).max(400),
    fileName: z.string().trim().min(1).max(60),
    buggyCode: z.string().min(1).max(1500),
    errorLine: z.number().int().min(1).max(100),
    bugHint: z.string().trim().min(1).max(400),
    solutionExample: z.string().min(1).max(1500),
    quickTokens: z.array(z.string().max(40)).max(20),
    tests: z
      .array(
        z.object({
          id: safeIdSchema,
          label: z.string().trim().min(1).max(160),
          mustIncludeAll: z.array(z.string().min(1).max(120)).min(1).max(10),
        })
      )
      .min(1)
      .max(8),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
  z.object({
    id: safeIdSchema,
    type: z.literal('justify_answer'),
    prompt: z.string().trim().min(1).max(400),
    highlightToken: z.string().trim().max(80).optional(),
    placeholder: z.string().trim().max(200).optional(),
    requiredKeywords: z.array(z.string().trim().min(1).max(80)).min(1).max(12),
    strengthMessage: z.string().trim().min(1).max(300),
    improveMessage: z.string().trim().min(1).max(300),
    conceptTag: z.string().trim().max(60).optional(),
    explanation: z.string().trim().min(1).max(800),
  }),
]);

const lessonSaveSchema = z.object({
  id: safeIdSchema.optional(),
  chapterId: safeIdSchema,
  unitId: safeIdSchema,
  order: z.number().int().min(1).max(500).default(1),
  title: z.string().trim().min(1).max(120),
  shortLabel: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(600),
  codePreview: z.string().max(2000),
  xpReward: z.number().int().min(0).max(1000),
  kind: z.enum(['lesson', 'special', 'boss']),
  estimatedMinutes: z.number().int().min(1).max(180),
  offset: z.enum(['left', 'center', 'right']),
  learningObjectives: z.array(z.string().trim().min(1).max(200)).max(12).optional(),
  questions: z.array(questionSchema).max(60),
});

const structureSaveSchema = z.object({
  slug: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(500),
  chapters: z
    .array(
      z.object({
        id: safeIdSchema,
        kicker: z.string().trim().min(1).max(100),
        title: z.string().trim().min(1).max(120),
        subtitle: z.string().trim().min(1).max(300),
        queryTag: z.string().trim().min(1).max(80),
        units: z
          .array(
            z.object({
              id: safeIdSchema,
              title: z.string().trim().min(1).max(120),
              lessonIds: z.array(safeIdSchema).max(60),
            })
          )
          .min(1)
          .max(12),
      })
    )
    .min(1)
    .max(30),
  lessonLayouts: z
    .array(
      z.object({
        id: safeIdSchema,
        offset: z.enum(['left', 'center', 'right']),
        kind: z.enum(['lesson', 'special', 'boss']),
        xpReward: z.number().int().min(0).max(1000),
        shortLabel: z.string().trim().min(1).max(60),
      })
    )
    .max(200)
    .optional(),
});

const totpCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Introduz um código numérico de 6 dígitos.'),
});

const webauthnRegisterConfirmSchema = z.object({
  credentialId: z.string().trim().min(8).max(512).regex(/^[A-Za-z0-9_-]+$/),
  clientDataJSON: z.string().trim().min(10).max(4096),
  authenticatorData: z.string().trim().min(37).max(4096),
  publicKeySpki: z.string().trim().min(20).max(4096),
  alg: z.number().int().refine((n) => n === -7 || n === -257, 'Algoritmo inválido.'),
  label: z.string().trim().max(60).optional(),
});

const webauthnVerifySchema = z.object({
  credentialId: z.string().trim().min(8).max(512).regex(/^[A-Za-z0-9_-]+$/),
  clientDataJSON: z.string().trim().min(10).max(4096),
  authenticatorData: z.string().trim().min(37).max(4096),
  signature: z.string().trim().min(16).max(2048),
});

function handleAdminError(res: Response, error: unknown): void {
  if (error instanceof FirestoreRestError) {
    const status = error.status === 403 ? 403 : error.status === 404 ? 404 : 502;
    res.status(status).json({ error: 'Erro de permissão ou comunicação com o Firestore.' });
    return;
  }
  console.error('Admin API error:', error instanceof Error ? error.message : String(error));
  res.status(500).json({ error: 'Erro interno no painel de administração.' });
}

function getSafeStoredCredentials(secDoc: StoredAdminSecurityDoc | null): StoredWebAuthnCredential[] {
  if (!secDoc || !Array.isArray(secDoc.webauthnCredentials)) return [];
  return secDoc.webauthnCredentials.filter(
    (c): c is StoredWebAuthnCredential =>
      Boolean(c && typeof c.id === 'string' && typeof c.publicKeySpki === 'string')
  );
}

function buildAdminSecurityPayload(
  user: NonNullable<AuthedRequest['auth']>,
  secDoc: StoredAdminSecurityDoc | null,
  overrides: Partial<Omit<StoredAdminSecurityDoc, 'userId' | 'email'>>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    userId: user.uid,
    email: user.email.trim().toLowerCase(),
    totpMode: overrides.totpMode ?? secDoc?.totpMode ?? (user.mfaTotpEnrolled ? 'firebase_mfa' : 'none'),
  };

  const totpCipher = overrides.totpCipher ?? secDoc?.totpCipher;
  const totpIv = overrides.totpIv ?? secDoc?.totpIv;
  const totpTag = overrides.totpTag ?? secDoc?.totpTag;
  const totpEnrolledAt = overrides.totpEnrolledAt ?? secDoc?.totpEnrolledAt;
  const webauthnCredentials =
    overrides.webauthnCredentials ?? getSafeStoredCredentials(secDoc);

  if (totpCipher) payload.totpCipher = totpCipher;
  if (totpIv) payload.totpIv = totpIv;
  if (totpTag) payload.totpTag = totpTag;
  if (totpEnrolledAt) payload.totpEnrolledAt = totpEnrolledAt;
  if (webauthnCredentials.length > 0) {
    payload.webauthnCredentials = webauthnCredentials.slice(0, 5);
  }
  return payload;
}

function getRpContext(req: AuthedRequest) {
  return resolveRequestWebAuthnOrigin({
    originHeader: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
    forwardedHost:
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : undefined,
    hostHeader: typeof req.headers.host === 'string' ? req.headers.host : undefined,
    forwardedProto:
      typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto']
        : undefined,
    protocol: req.protocol,
  });
}

adminRouter.use(requireAdminIdentity);

adminRouter.get('/session', async (req: AuthedRequest, res) => {
  try {
    const user = req.auth!;
    const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
      `admin_security/${user.uid}`,
      user.idToken
    );

    const elevationHeader =
      typeof req.headers['x-admin-elevation'] === 'string'
        ? req.headers['x-admin-elevation'].trim()
        : undefined;

    const validElevation = verifyAdminElevationToken(elevationHeader, {
      uid: user.uid,
      email: user.email,
    });

    const hasFirebaseTotpElevation = user.signInSecondFactor === 'totp';
    const serverTotpEnrolled = Boolean(
      secDoc?.totpMode === 'server_totp' && secDoc.totpCipher && secDoc.totpIv && secDoc.totpTag
    );

    const effectiveTotpMode = user.mfaTotpEnrolled
      ? 'firebase_mfa'
      : serverTotpEnrolled
        ? 'server_totp'
        : 'none';

    const credentials = getSafeStoredCredentials(secDoc);

    res.json({
      email: user.email,
      uid: user.uid,
      totpMode: effectiveTotpMode,
      firebaseMfaTotpEnrolled: user.mfaTotpEnrolled,
      serverTotpEnrolled,
      webauthnEnrolled: credentials.length > 0,
      webauthnCount: credentials.length,
      webauthnCredentials: credentials.map((c) => ({
        id: c.id,
        label: c.label,
        createdAt: c.createdAt,
      })),
      elevated: Boolean(hasFirebaseTotpElevation || validElevation),
      elevationMethod: validElevation?.method ?? (hasFirebaseTotpElevation ? 'firebase_mfa' : null),
      elevationExpiresAt: validElevation?.exp ?? null,
    });
  } catch (error) {
    handleAdminError(res, error);
  }
});

adminRouter.post('/auth/totp/setup', adminAuthRateLimiter, async (req: AuthedRequest, res) => {
  try {
    const user = req.auth!;
    const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
      `admin_security/${user.uid}`,
      user.idToken
    );

    if (secDoc?.totpMode === 'server_totp' && secDoc.totpCipher) {
      res.status(409).json({
        error: 'O Authenticator já está configurado nesta conta de administrador.',
      });
      return;
    }

    const secret = generateTotpSecret();
    pendingTotpSetups.set(user.uid, {
      secret,
      expiresAt: Date.now() + 10 * 60_000,
    });

    const otpauthUri = buildOtpAuthUri({
      secret,
      email: user.email,
      issuer: 'Prolingo Admin',
    });

    res.json({
      secret,
      otpauthUri,
      expiresInSeconds: 600,
    });
  } catch (error) {
    handleAdminError(res, error);
  }
});

adminRouter.post('/auth/totp/confirm', adminAuthRateLimiter, async (req: AuthedRequest, res) => {
  const parsed = totpCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Código inválido.' });
    return;
  }

  try {
    const user = req.auth!;
    const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
      `admin_security/${user.uid}`,
      user.idToken
    );

    const pending = pendingTotpSetups.get(user.uid);
    if (!pending || pending.expiresAt <= Date.now()) {
      pendingTotpSetups.delete(user.uid);
      res.status(410).json({
        error: 'O QR Code expirou. Gera uma nova chave Authenticator.',
      });
      return;
    }

    if (!verifyTotpCode(pending.secret, parsed.data.code)) {
      res.status(401).json({
        error: 'Código de 6 dígitos incorreto. Confirma a hora do telemóvel e tenta novamente.',
      });
      return;
    }

    const sealed = sealTotpSecret(pending.secret);
    const enrolledAt = new Date().toISOString();

    await fsCommit(
      [
        {
          docPath: `admin_security/${user.uid}`,
          mode: 'set',
          data: buildAdminSecurityPayload(user, secDoc, {
            totpMode: 'server_totp',
            totpCipher: sealed.totpCipher,
            totpIv: sealed.totpIv,
            totpTag: sealed.totpTag,
            totpEnrolledAt: enrolledAt,
          }),
          serverTimestamps: ['updatedAt'],
        },
      ],
      user.idToken
    );

    pendingTotpSetups.delete(user.uid);

    const elevation = issueAdminElevationToken({
      uid: user.uid,
      email: user.email,
      method: 'server_totp',
    });

    res.json({
      ok: true,
      elevationToken: elevation.token,
      expiresAt: elevation.expiresAt,
      method: 'server_totp',
    });
  } catch (error) {
    handleAdminError(res, error);
  }
});

adminRouter.post(
  '/auth/totp/mark-firebase-mfa',
  adminAuthRateLimiter,
  async (req: AuthedRequest, res) => {
    try {
      const user = req.auth!;
      const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
        `admin_security/${user.uid}`,
        user.idToken
      );

      if (!user.mfaTotpEnrolled) {
        res.status(400).json({
          error: 'O fator TOTP ainda não aparece ativo na conta Firebase.',
        });
        return;
      }

      await fsCommit(
        [
          {
            docPath: `admin_security/${user.uid}`,
            mode: 'set',
            data: buildAdminSecurityPayload(user, secDoc, {
              totpMode: 'firebase_mfa',
              totpEnrolledAt: new Date().toISOString(),
            }),
            serverTimestamps: ['updatedAt'],
          },
        ],
        user.idToken
      );

      const elevation = issueAdminElevationToken({
        uid: user.uid,
        email: user.email,
        method: 'firebase_mfa',
      });

      res.json({
        ok: true,
        elevationToken: elevation.token,
        expiresAt: elevation.expiresAt,
        method: 'firebase_mfa',
      });
    } catch (error) {
      handleAdminError(res, error);
    }
  }
);

adminRouter.post('/auth/totp/verify', adminAuthRateLimiter, async (req: AuthedRequest, res) => {
  try {
    const user = req.auth!;
    const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
      `admin_security/${user.uid}`,
      user.idToken
    );

    if (user.signInSecondFactor === 'totp') {
      const elevation = issueAdminElevationToken({
        uid: user.uid,
        email: user.email,
        method: 'firebase_mfa',
      });
      res.json({
        ok: true,
        elevationToken: elevation.token,
        expiresAt: elevation.expiresAt,
        method: 'firebase_mfa',
      });
      return;
    }

    const parsed = totpCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Código inválido.' });
      return;
    }

    if (
      !secDoc ||
      secDoc.totpMode !== 'server_totp' ||
      !secDoc.totpCipher ||
      !secDoc.totpIv ||
      !secDoc.totpTag
    ) {
      res.status(400).json({
        error: 'O Authenticator ainda não está configurado. Conclui a associação primeiro.',
      });
      return;
    }

    const secret = unsealTotpSecret({
      totpCipher: secDoc.totpCipher,
      totpIv: secDoc.totpIv,
      totpTag: secDoc.totpTag,
    });

    if (!verifyTotpCode(secret, parsed.data.code)) {
      res.status(401).json({ error: 'Código do Authenticator inválido ou expirado.' });
      return;
    }

    const elevation = issueAdminElevationToken({
      uid: user.uid,
      email: user.email,
      method: 'server_totp',
    });

    res.json({
      ok: true,
      elevationToken: elevation.token,
      expiresAt: elevation.expiresAt,
      method: 'server_totp',
    });
  } catch (error) {
    handleAdminError(res, error);
  }
});

// WebAuthn / Impressão Digital (Passkey Plataforma)
adminRouter.post(
  '/auth/webauthn/register-options',
  adminAuthRateLimiter,
  async (req: AuthedRequest, res) => {
    try {
      const user = req.auth!;
      const { rpId, origin } = getRpContext(req);
      const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
        `admin_security/${user.uid}`,
        user.idToken
      );
      const existingCreds = getSafeStoredCredentials(secDoc);
      if (existingCreds.length >= 5) {
        res.status(400).json({
          error: 'Já tens 5 dispositivos biométricos registados. Remove um nas definições de segurança.',
        });
        return;
      }

      const challenge = generateWebAuthnChallenge();
      pendingWebAuthnChallenges.set(user.uid, {
        challenge,
        purpose: 'register',
        rpId,
        origin,
        expiresAt: Date.now() + 5 * 60_000,
      });

      res.json({
        challenge,
        rp: { name: 'Prolingo Admin', id: rpId },
        user: {
          id: Buffer.from(user.uid, 'utf8').toString('base64url'),
          name: user.email,
          displayName: user.displayName || 'Administrador Prolingo',
        },
        excludeCredentials: existingCreds.map((c) => ({ id: c.id })),
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Não foi possível preparar a biometria.',
      });
    }
  }
);

adminRouter.post(
  '/auth/webauthn/register-confirm',
  adminAuthRateLimiter,
  async (req: AuthedRequest, res) => {
    const parsed = webauthnRegisterConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Dados biométricos inválidos.',
      });
      return;
    }

    try {
      const user = req.auth!;
      const pending = pendingWebAuthnChallenges.get(user.uid);
      if (!pending || pending.purpose !== 'register' || pending.expiresAt <= Date.now()) {
        pendingWebAuthnChallenges.delete(user.uid);
        res.status(410).json({
          error: 'O pedido biométrico expirou. Tenta novamente.',
        });
        return;
      }
      pendingWebAuthnChallenges.delete(user.uid);

      const newCredential = verifyWebAuthnRegistration({
        credentialId: parsed.data.credentialId,
        clientDataJSON: parsed.data.clientDataJSON,
        authenticatorData: parsed.data.authenticatorData,
        publicKeySpki: parsed.data.publicKeySpki,
        alg: parsed.data.alg,
        expectedChallenge: pending.challenge,
        expectedOrigin: pending.origin,
        expectedRpId: pending.rpId,
        label: parsed.data.label,
      });

      const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
        `admin_security/${user.uid}`,
        user.idToken
      );
      const existingCreds = getSafeStoredCredentials(secDoc).filter(
        (c) => c.id !== newCredential.id
      );

      await fsCommit(
        [
          {
            docPath: `admin_security/${user.uid}`,
            mode: 'set',
            data: buildAdminSecurityPayload(user, secDoc, {
              webauthnCredentials: [...existingCreds, newCredential].slice(0, 5),
            }),
            serverTimestamps: ['updatedAt'],
          },
        ],
        user.idToken
      );

      const elevation = issueAdminElevationToken({
        uid: user.uid,
        email: user.email,
        method: 'webauthn',
      });

      res.json({
        ok: true,
        elevationToken: elevation.token,
        expiresAt: elevation.expiresAt,
        method: 'webauthn',
        credential: {
          id: newCredential.id,
          label: newCredential.label,
          createdAt: newCredential.createdAt,
        },
      });
    } catch (error) {
      res.status(401).json({
        error:
          error instanceof Error
            ? error.message
            : 'Falha ao validar registo de impressão digital.',
      });
    }
  }
);

adminRouter.post(
  '/auth/webauthn/auth-options',
  adminAuthRateLimiter,
  async (req: AuthedRequest, res) => {
    try {
      const user = req.auth!;
      const { rpId, origin } = getRpContext(req);
      const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
        `admin_security/${user.uid}`,
        user.idToken
      );
      const credentials = getSafeStoredCredentials(secDoc);
      if (credentials.length === 0) {
        res.status(400).json({
          error: 'Ainda não registaste nenhuma impressão digital neste dispositivo.',
        });
        return;
      }

      const challenge = generateWebAuthnChallenge();
      pendingWebAuthnChallenges.set(user.uid, {
        challenge,
        purpose: 'auth',
        rpId,
        origin,
        expiresAt: Date.now() + 5 * 60_000,
      });

      res.json({
        challenge,
        rpId,
        allowCredentials: credentials.map((c) => ({ id: c.id })),
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Erro ao iniciar validação biométrica.',
      });
    }
  }
);

adminRouter.post(
  '/auth/webauthn/verify',
  adminAuthRateLimiter,
  async (req: AuthedRequest, res) => {
    const parsed = webauthnVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Assinatura biométrica inválida.',
      });
      return;
    }

    try {
      const user = req.auth!;
      const pending = pendingWebAuthnChallenges.get(user.uid);
      if (!pending || pending.purpose !== 'auth' || pending.expiresAt <= Date.now()) {
        pendingWebAuthnChallenges.delete(user.uid);
        res.status(410).json({
          error: 'O desafio biométrico expirou. Tenta novamente.',
        });
        return;
      }
      pendingWebAuthnChallenges.delete(user.uid);

      const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
        `admin_security/${user.uid}`,
        user.idToken
      );
      const credentials = getSafeStoredCredentials(secDoc);
      const matched = credentials.find((c) => c.id === parsed.data.credentialId);
      if (!matched) {
        res.status(401).json({
          error: 'Dispositivo biométrico não reconhecido nesta conta de administrador.',
        });
        return;
      }

      const { newCounter } = verifyWebAuthnAuthentication({
        credential: matched,
        clientDataJSON: parsed.data.clientDataJSON,
        authenticatorData: parsed.data.authenticatorData,
        signature: parsed.data.signature,
        expectedChallenge: pending.challenge,
        expectedOrigin: pending.origin,
        expectedRpId: pending.rpId,
      });

      const updatedCreds = credentials.map((c) =>
        c.id === matched.id ? { ...c, counter: newCounter } : c
      );

      await fsCommit(
        [
          {
            docPath: `admin_security/${user.uid}`,
            mode: 'set',
            data: buildAdminSecurityPayload(user, secDoc, {
              webauthnCredentials: updatedCreds,
            }),
            serverTimestamps: ['updatedAt'],
          },
        ],
        user.idToken
      );

      const elevation = issueAdminElevationToken({
        uid: user.uid,
        email: user.email,
        method: 'webauthn',
      });

      res.json({
        ok: true,
        elevationToken: elevation.token,
        expiresAt: elevation.expiresAt,
        method: 'webauthn',
      });
    } catch (error) {
      res.status(401).json({
        error:
          error instanceof Error ? error.message : 'Verificação de impressão digital recusada.',
      });
    }
  }
);

// All curriculum & device-management endpoints below require FULL Google + 2FA/Fingerprint elevation
adminRouter.use(requireFullAdminSession);

adminRouter.delete('/auth/webauthn/:credentialId', async (req: AuthedRequest, res) => {
  const credentialId = String(req.params.credentialId ?? '');
  if (!/^[A-Za-z0-9_-]{8,512}$/.test(credentialId)) {
    res.status(400).json({ error: 'Identificador biométrico inválido.' });
    return;
  }

  try {
    const user = req.auth!;
    const secDoc = await fsGetDoc<StoredAdminSecurityDoc>(
      `admin_security/${user.uid}`,
      user.idToken
    );
    const remaining = getSafeStoredCredentials(secDoc).filter((c) => c.id !== credentialId);

    await fsCommit(
      [
        {
          docPath: `admin_security/${user.uid}`,
          mode: 'set',
          data: buildAdminSecurityPayload(user, secDoc, {
            webauthnCredentials: remaining,
          }),
          serverTimestamps: ['updatedAt'],
        },
      ],
      user.idToken
    );

    res.json({
      ok: true,
      webauthnCredentials: remaining.map((c) => ({
        id: c.id,
        label: c.label,
        createdAt: c.createdAt,
      })),
    });
  } catch (error) {
    handleAdminError(res, error);
  }
});

adminRouter.get('/course', async (req: AuthedRequest, res) => {
  try {
    const state = await getPublishedCourseState(req.auth!.idToken);
    res.json(state);
  } catch (error) {
    handleAdminError(res, error);
  }
});

adminRouter.put('/course/structure', async (req: AuthedRequest, res) => {
  const parsed = structureSaveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Estrutura do mapa inválida. Verifica os campos obrigatórios.' });
    return;
  }

  try {
    const user = req.auth!;
    const { course: currentCourse } = await getPublishedCourseState(user.idToken);
    const existingLessonMap = new Map(
      flattenCourseLessons(currentCourse).map((l) => [l.id, l] as const)
    );
    const layoutOverrides = new Map(
      (parsed.data.lessonLayouts ?? []).map((item) => [item.id, item] as const)
    );

    const updatedChapters: Course['chapters'] = parsed.data.chapters.map((chInput, chIdx) => ({
      id: chInput.id,
      courseId: currentCourse.id,
      order: chIdx + 1,
      kicker: chInput.kicker,
      title: chInput.title,
      subtitle: chInput.subtitle,
      queryTag: chInput.queryTag,
      units: chInput.units.map((uInput, uIdx) => ({
        id: uInput.id,
        chapterId: chInput.id,
        order: uIdx + 1,
        title: uInput.title,
        lessons: uInput.lessonIds
          .map((lid) => existingLessonMap.get(lid))
          .filter((l): l is Lesson => Boolean(l))
          .map((l) => {
            const ov = layoutOverrides.get(l.id);
            return ov
              ? {
                  ...l,
                  offset: ov.offset,
                  kind: ov.kind,
                  xpReward: ov.xpReward,
                  shortLabel: ov.shortLabel,
                }
              : l;
          }),
      })),
    }));

    const nextCourse = recalculateOrders({
      ...currentCourse,
      slug: parsed.data.slug,
      title: parsed.data.title,
      description: parsed.data.description,
      chapters: updatedChapters,
    });

    const totalLessons = flattenCourseLessons(nextCourse).length;
    if (totalLessons === 0) {
      res.status(400).json({ error: 'O mapa precisa de pelo menos 1 lição.' });
      return;
    }

    await persistFullCourseToFirestore(nextCourse, user.uid, user.idToken);

    res.json({ course: nextCourse, isSeededInFirestore: true });
  } catch (error) {
    handleAdminError(res, error);
  }
});

adminRouter.put('/lessons/:lessonId', async (req: AuthedRequest, res) => {
  const paramLessonId = String(req.params.lessonId ?? '');
  if (!isValidId(paramLessonId)) {
    res.status(400).json({ error: 'Identificador de lição inválido.' });
    return;
  }

  const parsed = lessonSaveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Conteúdo da lição inválido.',
    });
    return;
  }

  try {
    const user = req.auth!;
    const { course: currentCourse, isSeededInFirestore } = await getPublishedCourseState(user.idToken);

    const nextLesson: Lesson = {
      id: paramLessonId,
      chapterId: parsed.data.chapterId,
      unitId: parsed.data.unitId,
      order: parsed.data.order,
      title: parsed.data.title,
      shortLabel: parsed.data.shortLabel,
      description: parsed.data.description,
      codePreview: parsed.data.codePreview,
      xpReward: parsed.data.xpReward,
      kind: parsed.data.kind,
      estimatedMinutes: parsed.data.estimatedMinutes,
      offset: parsed.data.offset,
      learningObjectives: parsed.data.learningObjectives ?? [],
      questions: parsed.data.questions as Lesson['questions'],
      status: 'locked',
    };

    const nextCourse = upsertLessonInCourse(currentCourse, nextLesson);
    const savedLesson =
      flattenCourseLessons(nextCourse).find((l) => l.id === paramLessonId) ?? nextLesson;

    await persistLessonAndStructureToFirestore({
      nextCourse,
      lesson: savedLesson,
      adminUid: user.uid,
      idToken: user.idToken,
      wasSeeded: isSeededInFirestore,
    });

    res.json({ lesson: savedLesson, course: nextCourse });
  } catch (error) {
    handleAdminError(res, error);
  }
});

adminRouter.delete('/lessons/:lessonId', async (req: AuthedRequest, res) => {
  const lessonId = String(req.params.lessonId ?? '');
  if (!isValidId(lessonId)) {
    res.status(400).json({ error: 'Identificador de lição inválido.' });
    return;
  }

  try {
    const user = req.auth!;
    const { course: currentCourse, isSeededInFirestore } = await getPublishedCourseState(user.idToken);
    const currentLessons = flattenCourseLessons(currentCourse);
    if (!currentLessons.some((l) => l.id === lessonId)) {
      res.status(404).json({ error: 'Lição não encontrada no mapa.' });
      return;
    }
    if (currentLessons.length <= 1) {
      res.status(400).json({ error: 'Não é possível eliminar a única lição restante do mapa.' });
      return;
    }

    const nextCourse = removeLessonFromCourse(currentCourse, lessonId);
    await deleteLessonFromFirestore({
      nextCourse,
      lessonId,
      adminUid: user.uid,
      idToken: user.idToken,
      wasSeeded: isSeededInFirestore,
    });

    res.json({ course: nextCourse });
  } catch (error) {
    handleAdminError(res, error);
  }
});

adminRouter.post('/course/reset', async (req: AuthedRequest, res) => {
  try {
    const user = req.auth!;
    const existingDocs = await fsRunQuery<{ id?: string }>({
      collectionId: 'course_lessons',
      whereField: 'courseId',
      whereValue: COURSE_DOC_ID,
      limit: 100,
      idToken: user.idToken,
    });

    const defaultIds = new Set(flattenCourseLessons(COURSE_CATALOG).map((l) => l.id));
    const orphanDeletes = existingDocs
      .map((d) => d.id)
      .filter((id): id is string => Boolean(id && isValidId(id) && !defaultIds.has(id)))
      .map((id) => ({
        docPath: `course_lessons/${id}`,
        mode: 'delete' as const,
        data: {},
      }));

    if (orphanDeletes.length > 0) {
      await fsCommit(orphanDeletes, user.idToken);
    }

    await persistFullCourseToFirestore(COURSE_CATALOG, user.uid, user.idToken);
    res.json({ course: COURSE_CATALOG });
  } catch (error) {
    handleAdminError(res, error);
  }
});
