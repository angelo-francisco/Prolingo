import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';

export interface StoredWebAuthnCredential {
  id: string;
  publicKeySpki: string; // base64url DER SPKI
  alg: number; // -7 (ES256) or -257 (RS256)
  counter: number;
  label: string;
  createdAt: string;
}

export interface ParsedAuthData {
  rpIdHash: Buffer;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  signCount: number;
}

export function generateWebAuthnChallenge(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256(input: Buffer | string): Buffer {
  return createHash('sha256').update(input).digest();
}

export function parseAuthenticatorData(authData: Buffer): ParsedAuthData {
  if (authData.length < 37) {
    throw new Error('Dados do autenticador inválidos.');
  }
  const rpIdHash = authData.subarray(0, 32);
  const flags = authData[32];
  const signCount = authData.readUInt32BE(33);
  return {
    rpIdHash,
    flags,
    userPresent: Boolean(flags & 0x01),
    userVerified: Boolean(flags & 0x04),
    signCount,
  };
}

function parseClientDataJson(clientDataJSONBase64Url: string): {
  rawBytes: Buffer;
  type: string;
  challenge: string;
  origin: string;
} {
  const rawBytes = Buffer.from(clientDataJSONBase64Url, 'base64url');
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawBytes.toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new Error('clientDataJSON inválido.');
  }
  if (
    typeof parsed.type !== 'string' ||
    typeof parsed.challenge !== 'string' ||
    typeof parsed.origin !== 'string'
  ) {
    throw new Error('Campos WebAuthn em falta em clientDataJSON.');
  }
  return {
    rawBytes,
    type: parsed.type,
    challenge: parsed.challenge,
    origin: parsed.origin,
  };
}

function assertRpIdAndChallenge(params: {
  clientChallenge: string;
  expectedChallenge: string;
  clientOrigin: string;
  expectedOrigin: string;
  authData: ParsedAuthData;
  expectedRpId: string;
}): void {
  const candCh = Buffer.from(params.clientChallenge, 'utf8');
  const expCh = Buffer.from(params.expectedChallenge, 'utf8');
  if (candCh.length !== expCh.length || !timingSafeEqual(candCh, expCh)) {
    throw new Error('Desafio WebAuthn inválido ou expirado.');
  }

  if (params.clientOrigin !== params.expectedOrigin) {
    throw new Error('Origem WebAuthn não autorizada.');
  }

  const expectedRpHash = sha256(params.expectedRpId);
  if (
    params.authData.rpIdHash.length !== expectedRpHash.length ||
    !timingSafeEqual(params.authData.rpIdHash, expectedRpHash)
  ) {
    throw new Error('RP ID WebAuthn não corresponde a este domínio.');
  }

  if (!params.authData.userPresent || !params.authData.userVerified) {
    throw new Error('É obrigatória a verificação biométrica (impressão digital/rosto/PIN).');
  }
}

export function verifyWebAuthnRegistration(params: {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  publicKeySpki: string;
  alg: number;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
  label?: string;
}): StoredWebAuthnCredential {
  if (!/^[A-Za-z0-9_-]{8,512}$/.test(params.credentialId)) {
    throw new Error('Identificador de credencial biométrica inválido.');
  }
  if (params.alg !== -7 && params.alg !== -257) {
    throw new Error('Algoritmo biométrico não suportado (usa ES256 ou RS256).');
  }

  const clientData = parseClientDataJson(params.clientDataJSON);
  if (clientData.type !== 'webauthn.create') {
    throw new Error('Tipo de operação WebAuthn incorreto.');
  }

  const authDataBytes = Buffer.from(params.authenticatorData, 'base64url');
  const parsedAuth = parseAuthenticatorData(authDataBytes);

  assertRpIdAndChallenge({
    clientChallenge: clientData.challenge,
    expectedChallenge: params.expectedChallenge,
    clientOrigin: clientData.origin,
    expectedOrigin: params.expectedOrigin,
    authData: parsedAuth,
    expectedRpId: params.expectedRpId,
  });

  // Validate DER SPKI public key integrity via Node crypto
  const spkiBytes = Buffer.from(params.publicKeySpki, 'base64url');
  const keyObj = createPublicKey({
    key: spkiBytes,
    format: 'der',
    type: 'spki',
  });

  if (params.alg === -7 && keyObj.asymmetricKeyType !== 'ec') {
    throw new Error('A chave pública não corresponde ao algoritmo ES256.');
  }
  if (params.alg === -257 && keyObj.asymmetricKeyType !== 'rsa') {
    throw new Error('A chave pública não corresponde ao algoritmo RS256.');
  }

  return {
    id: params.credentialId,
    publicKeySpki: params.publicKeySpki,
    alg: params.alg,
    counter: parsedAuth.signCount,
    label: (params.label?.trim() || 'Dispositivo Biométrico').slice(0, 60),
    createdAt: new Date().toISOString(),
  };
}

export function verifyWebAuthnAuthentication(params: {
  credential: StoredWebAuthnCredential;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}): { newCounter: number } {
  const clientData = parseClientDataJson(params.clientDataJSON);
  if (clientData.type !== 'webauthn.get') {
    throw new Error('Tipo de asserção WebAuthn incorreto.');
  }

  const authDataBytes = Buffer.from(params.authenticatorData, 'base64url');
  const parsedAuth = parseAuthenticatorData(authDataBytes);

  assertRpIdAndChallenge({
    clientChallenge: clientData.challenge,
    expectedChallenge: params.expectedChallenge,
    clientOrigin: clientData.origin,
    expectedOrigin: params.expectedOrigin,
    authData: parsedAuth,
    expectedRpId: params.expectedRpId,
  });

  if (
    (params.credential.counter > 0 || parsedAuth.signCount > 0) &&
    parsedAuth.signCount <= params.credential.counter
  ) {
    throw new Error('Possível reutilização detetada no contador biométrico.');
  }

  const spkiBytes = Buffer.from(params.credential.publicKeySpki, 'base64url');
  const keyObj = createPublicKey({
    key: spkiBytes,
    format: 'der',
    type: 'spki',
  });

  const clientDataHash = sha256(clientData.rawBytes);
  const signedPayload = Buffer.concat([authDataBytes, clientDataHash]);
  const signatureBytes = Buffer.from(params.signature, 'base64url');

  const isValid =
    params.credential.alg === -7
      ? verify('sha256', signedPayload, { key: keyObj, dsaEncoding: 'der' }, signatureBytes)
      : verify('sha256', signedPayload, keyObj, signatureBytes);

  if (!isValid) {
    throw new Error('Assinatura biométrica inválida.');
  }

  return { newCounter: parsedAuth.signCount };
}

export function resolveRequestWebAuthnOrigin(params: {
  originHeader?: string;
  forwardedHost?: string;
  hostHeader?: string;
  forwardedProto?: string;
  protocol?: string;
}): { origin: string; rpId: string } {
  const rawHost = (params.forwardedHost || params.hostHeader || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (!rawHost) {
    throw new Error('Cabeçalho Host ausente para validar biometria.');
  }

  const proto = (params.forwardedProto || params.protocol || 'http')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const expectedHostOrigin = `${proto === 'https' ? 'https' : 'http'}://${rawHost}`;

  if (params.originHeader) {
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(params.originHeader);
    } catch {
      throw new Error('Origem WebAuthn inválida.');
    }
    if (parsedOrigin.host.toLowerCase() !== rawHost) {
      throw new Error('Origem WebAuthn não corresponde ao domínio do servidor.');
    }
    return {
      origin: parsedOrigin.origin,
      rpId: parsedOrigin.hostname.toLowerCase(),
    };
  }

  const parsedFallback = new URL(expectedHostOrigin);
  return {
    origin: parsedFallback.origin,
    rpId: parsedFallback.hostname.toLowerCase(),
  };
}
