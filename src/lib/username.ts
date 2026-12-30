export const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
export const USERNAME_MAX_LENGTH = 30;
export const USERNAME_MIN_LENGTH = 3;

export const USERNAME_TAKEN_MESSAGE =
  'Este nome de utilizador já está a ser utilizado. Escolhe outro.';

export class UsernameTakenError extends Error {
  readonly code = 'USERNAME_TAKEN';
  constructor(message = USERNAME_TAKEN_MESSAGE) {
    super(message);
    this.name = 'UsernameTakenError';
  }
}

export function isUsernameTakenError(error: unknown): boolean {
  if (error instanceof UsernameTakenError) return true;
  if (error && typeof error === 'object') {
    const rec = error as { code?: unknown; message?: unknown };
    if (rec.code === 'USERNAME_TAKEN') return true;
    if (typeof rec.message === 'string' && rec.message.includes('já está a ser utilizado')) {
      return true;
    }
  }
  return false;
}

export function sanitizeUsername(raw: string): string {
  const normalized = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (normalized.length >= USERNAME_MIN_LENGTH) {
    return normalized.slice(0, USERNAME_MAX_LENGTH);
  }
  return `aluno_${normalized || 'pl'}`.slice(0, USERNAME_MAX_LENGTH);
}

/**
 * Generates deterministic unique username candidates derived from a base handle.
 * Attempt 0 returns the sanitized base handle; attempts 1..N append `_2`, `_3`, ...
 * while strictly keeping length within 3..30 chars matching `^[a-z0-9_]+$`.
 */
export function buildUsernameCandidate(
  baseRaw: string,
  attempt: number,
  uidFallback = ''
): string {
  const base = sanitizeUsername(baseRaw);
  if (attempt <= 0) return base;

  if (attempt <= 20) {
    const suffix = `_${attempt + 1}`;
    const trimmedBase = base.slice(0, USERNAME_MAX_LENGTH - suffix.length).replace(/_+$/g, '');
    const safeBase = trimmedBase.length >= 2 ? trimmedBase : 'aluno';
    return `${safeBase}${suffix}`.slice(0, USERNAME_MAX_LENGTH);
  }

  const cleanUid = uidFallback
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 6);
  const tail = `_${cleanUid || String(attempt)}`;
  const trimmedBase = base.slice(0, USERNAME_MAX_LENGTH - tail.length).replace(/_+$/g, '');
  const safeBase = trimmedBase.length >= 2 ? trimmedBase : 'aluno';
  return `${safeBase}${tail}`.slice(0, USERNAME_MAX_LENGTH);
}
