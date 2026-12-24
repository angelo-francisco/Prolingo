import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getFirebaseConfig } from './firebaseConfig.ts';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  photoURL?: string;
  idToken: string;
}

export interface AuthedRequest extends Request {
  auth?: AuthenticatedUser;
}

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const TOKEN_CACHE_TTL_MS = 60_000;
const tokenCache = new Map<string, { user: Omit<AuthenticatedUser, 'idToken'>; expiresAt: number }>();

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function pruneTokenCache(now: number): void {
  if (tokenCache.size <= 200) return;
  for (const [key, entry] of tokenCache.entries()) {
    if (entry.expiresAt <= now) {
      tokenCache.delete(key);
    }
  }
}

export function isValidId(value: string): boolean {
  return SAFE_ID_PATTERN.test(value);
}

interface IdentityToolkitLookupResponse {
  users?: Array<{
    localId?: string;
    email?: string;
    emailVerified?: boolean;
    displayName?: string;
    photoUrl?: string;
  }>;
}

/**
 * Verifies the caller's Firebase ID Token against Google Identity Toolkit REST API.
 * Enforces emailVerified === true to match firestore.rules.
 * Uses a short 60s SHA-256-keyed cache to avoid redundant network latency on rapid requests.
 */
async function verifyFirebaseIdToken(idToken: string): Promise<AuthenticatedUser | null> {
  const now = Date.now();
  const cacheKey = hashToken(idToken);
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { ...cached.user, idToken };
  }

  const { apiKey } = getFirebaseConfig();
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  if (!response.ok) {
    tokenCache.delete(cacheKey);
    return null;
  }

  const data = (await response.json()) as IdentityToolkitLookupResponse;
  const user = data.users?.[0];
  if (!user?.localId || !isValidId(user.localId)) {
    return null;
  }

  const verifiedUser: Omit<AuthenticatedUser, 'idToken'> = {
    uid: user.localId,
    email: user.email ?? '',
    emailVerified: Boolean(user.emailVerified),
    displayName: user.displayName,
    photoURL: user.photoUrl,
  };

  pruneTokenCache(now);
  tokenCache.set(cacheKey, { user: verifiedUser, expiresAt: now + TOKEN_CACHE_TTL_MS });

  return {
    ...verifiedUser,
    idToken,
  };
}

export async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token || token.length > 4096) {
      res.status(401).json({ error: 'Token de autenticação inválido.' });
      return;
    }

    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Sessão inválida ou expirada.' });
      return;
    }

    if (!verified.emailVerified) {
      res.status(403).json({ error: 'A tua conta precisa de ter o e-mail verificado.' });
      return;
    }

    req.auth = verified;
    next();
  } catch (error) {
    console.error('Auth verification error:', error instanceof Error ? error.message : String(error));
    res.status(500).json({ error: 'Erro ao validar a sessão.' });
  }
}
