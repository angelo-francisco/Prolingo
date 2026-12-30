import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ADMIN_PRIMARY_EMAIL = 'ics20080729@gmail.com';
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const ELEVATION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

let cachedVaultKey: Buffer | null = null;

function resolveVaultKey(): Buffer {
  if (cachedVaultKey) return cachedVaultKey;

  const envSecret = process.env.ADMIN_VAULT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    cachedVaultKey = createHash('sha256').update(envSecret).digest();
    return cachedVaultKey;
  }

  const keyFile = path.resolve(process.cwd(), '.prolingo-admin-vault.key');
  try {
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        cachedVaultKey = Buffer.from(hex, 'hex');
        return cachedVaultKey;
      }
    }
    const fresh = randomBytes(32);
    fs.writeFileSync(keyFile, fresh.toString('hex'), { mode: 0o600 });
    cachedVaultKey = fresh;
    return cachedVaultKey;
  } catch {
    // Fallback to process-local ephemeral key if filesystem is read-only
    cachedVaultKey = randomBytes(32);
    return cachedVaultKey;
  }
}

export function isAllowedAdminEmail(email: string | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === ADMIN_PRIMARY_EMAIL;
}

export function encodeBase32(buffer: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i += 1) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(base32: string): Buffer {
  const cleaned = base32.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new Error('Segredo TOTP inválido.');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function buildOtpAuthUri(params: {
  secret: string;
  email: string;
  issuer?: string;
}): string {
  const issuer = params.issuer ?? 'Prolingo Admin';
  const label = encodeURIComponent(`${issuer}:${params.email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(
    params.secret
  )}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function computeTotpCode(
  secret: string,
  timeMs = Date.now(),
  stepSeconds = 30,
  digits = 6
): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(timeMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, '0');
}

export function verifyTotpCode(
  secret: string,
  candidate: string,
  options: { nowMs?: number; windowSteps?: number; stepSeconds?: number } = {}
): boolean {
  const sanitized = candidate.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(sanitized)) return false;

  const nowMs = options.nowMs ?? Date.now();
  const windowSteps = options.windowSteps ?? 1;
  const stepSeconds = options.stepSeconds ?? 30;
  const candidateBuf = Buffer.from(sanitized, 'utf8');

  for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
    const expected = computeTotpCode(secret, nowMs + offset * stepSeconds * 1000, stepSeconds, 6);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (candidateBuf.length === expectedBuf.length && timingSafeEqual(candidateBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function sealTotpSecret(secret: string): {
  totpCipher: string;
  totpIv: string;
  totpTag: string;
} {
  const key = resolveVaultKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    totpCipher: encrypted.toString('base64'),
    totpIv: iv.toString('base64'),
    totpTag: tag.toString('base64'),
  };
}

export function unsealTotpSecret(payload: {
  totpCipher: string;
  totpIv: string;
  totpTag: string;
}): string {
  const key = resolveVaultKey();
  const iv = Buffer.from(payload.totpIv, 'base64');
  const tag = Buffer.from(payload.totpTag, 'base64');
  const encrypted = Buffer.from(payload.totpCipher, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

export type AdminElevationMethod = 'firebase_mfa' | 'server_totp' | 'webauthn';

export interface AdminElevationClaims {
  uid: string;
  email: string;
  method: AdminElevationMethod;
  iat: number;
  exp: number;
}

export function issueAdminElevationToken(params: {
  uid: string;
  email: string;
  method: AdminElevationMethod;
  nowMs?: number;
  ttlMs?: number;
}): { token: string; expiresAt: number } {
  const nowMs = params.nowMs ?? Date.now();
  const ttlMs = params.ttlMs ?? ELEVATION_TTL_MS;
  const expiresAt = nowMs + ttlMs;
  const claims: AdminElevationClaims = {
    uid: params.uid,
    email: params.email.trim().toLowerCase(),
    method: params.method,
    iat: nowMs,
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = createHmac('sha256', resolveVaultKey()).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, expiresAt };
}

export function verifyAdminElevationToken(
  token: string | undefined,
  expected: { uid: string; email: string },
  nowMs = Date.now()
): AdminElevationClaims | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = createHmac('sha256', resolveVaultKey()).update(encoded).digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const claims = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminElevationClaims;
    if (
      claims.uid !== expected.uid ||
      claims.email !== expected.email.trim().toLowerCase() ||
      (claims.method !== 'firebase_mfa' &&
        claims.method !== 'server_totp' &&
        claims.method !== 'webauthn') ||
      typeof claims.exp !== 'number' ||
      claims.exp <= nowMs
    ) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}
