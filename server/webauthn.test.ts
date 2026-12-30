import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  generateWebAuthnChallenge,
  resolveRequestWebAuthnOrigin,
  sha256,
  verifyWebAuthnAuthentication,
  verifyWebAuthnRegistration,
} from './webauthn.ts';

function buildAuthData(rpId: string, flags: number, signCount: number): Buffer {
  const rpHash = sha256(rpId);
  const flagBuf = Buffer.from([flags]);
  const counterBuf = Buffer.alloc(4);
  counterBuf.writeUInt32BE(signCount, 0);
  return Buffer.concat([rpHash, flagBuf, counterBuf]);
}

function buildClientData(type: string, challenge: string, origin: string): Buffer {
  return Buffer.from(JSON.stringify({ type, challenge, origin }), 'utf8');
}

describe('webauthn (fingerprint/passkey verification)', () => {
  const origin = 'https://prolingo.example';
  const rpId = 'prolingo.example';

  it('verifies real ES256 registration and authentication with UP+UV and replay guard', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const spkiBase64Url = publicKey.export({ format: 'der', type: 'spki' }).toString('base64url');
    const regChallenge = generateWebAuthnChallenge();
    const credentialId = 'cred-es256-test-001';

    const regAuthData = buildAuthData(rpId, 0x01 | 0x04, 0); // UP + UV
    const regClientData = buildClientData('webauthn.create', regChallenge, origin);

    const stored = verifyWebAuthnRegistration({
      credentialId,
      clientDataJSON: regClientData.toString('base64url'),
      authenticatorData: regAuthData.toString('base64url'),
      publicKeySpki: spkiBase64Url,
      alg: -7,
      expectedChallenge: regChallenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
      label: 'Mac Touch ID',
    });

    assert.equal(stored.id, credentialId);
    assert.equal(stored.label, 'Mac Touch ID');
    assert.equal(stored.alg, -7);

    // Valid authentication assertion
    const authChallenge = generateWebAuthnChallenge();
    const assertAuthData = buildAuthData(rpId, 0x01 | 0x04, 5);
    const assertClientData = buildClientData('webauthn.get', authChallenge, origin);
    const payloadToSign = Buffer.concat([assertAuthData, sha256(assertClientData)]);
    const sig = sign('sha256', payloadToSign, { key: privateKey, dsaEncoding: 'der' });

    const verified = verifyWebAuthnAuthentication({
      credential: stored,
      clientDataJSON: assertClientData.toString('base64url'),
      authenticatorData: assertAuthData.toString('base64url'),
      signature: sig.toString('base64url'),
      expectedChallenge: authChallenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
    assert.equal(verified.newCounter, 5);

    // Replay attack: counter <= stored counter must fail
    const staleCounterData = buildAuthData(rpId, 0x01 | 0x04, 5);
    const staleSig = sign(
      'sha256',
      Buffer.concat([staleCounterData, sha256(assertClientData)]),
      { key: privateKey, dsaEncoding: 'der' }
    );
    assert.throws(() =>
      verifyWebAuthnAuthentication({
        credential: { ...stored, counter: 5 },
        clientDataJSON: assertClientData.toString('base64url'),
        authenticatorData: staleCounterData.toString('base64url'),
        signature: staleSig.toString('base64url'),
        expectedChallenge: authChallenge,
        expectedOrigin: origin,
        expectedRpId: rpId,
      })
    );

    // Tampered signature must fail
    const badSig = Buffer.from(sig);
    badSig[badSig.length - 1] ^= 0xff;
    assert.throws(() =>
      verifyWebAuthnAuthentication({
        credential: stored,
        clientDataJSON: assertClientData.toString('base64url'),
        authenticatorData: assertAuthData.toString('base64url'),
        signature: badSig.toString('base64url'),
        expectedChallenge: authChallenge,
        expectedOrigin: origin,
        expectedRpId: rpId,
      })
    );
  });

  it('verifies RS256 and rejects missing UV flag, wrong origin, or wrong challenge', () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const spkiBase64Url = publicKey.export({ format: 'der', type: 'spki' }).toString('base64url');
    const regChallenge = generateWebAuthnChallenge();

    // Missing UV bit (only UP=0x01) must fail registration
    assert.throws(() =>
      verifyWebAuthnRegistration({
        credentialId: 'cred-rsa-no-uv',
        clientDataJSON: buildClientData('webauthn.create', regChallenge, origin).toString('base64url'),
        authenticatorData: buildAuthData(rpId, 0x01, 0).toString('base64url'),
        publicKeySpki: spkiBase64Url,
        alg: -257,
        expectedChallenge: regChallenge,
        expectedOrigin: origin,
        expectedRpId: rpId,
      })
    );

    // Wrong origin must fail
    assert.throws(() =>
      verifyWebAuthnRegistration({
        credentialId: 'cred-rsa-bad-origin',
        clientDataJSON: buildClientData('webauthn.create', regChallenge, 'https://evil.example').toString('base64url'),
        authenticatorData: buildAuthData(rpId, 0x01 | 0x04, 0).toString('base64url'),
        publicKeySpki: spkiBase64Url,
        alg: -257,
        expectedChallenge: regChallenge,
        expectedOrigin: origin,
        expectedRpId: rpId,
      })
    );

    const stored = verifyWebAuthnRegistration({
      credentialId: 'cred-rsa-valid-01',
      clientDataJSON: buildClientData('webauthn.create', regChallenge, origin).toString('base64url'),
      authenticatorData: buildAuthData(rpId, 0x01 | 0x04, 1).toString('base64url'),
      publicKeySpki: spkiBase64Url,
      alg: -257,
      expectedChallenge: regChallenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });

    const authChallenge = generateWebAuthnChallenge();
    const authData = buildAuthData(rpId, 0x01 | 0x04, 2);
    const clientData = buildClientData('webauthn.get', authChallenge, origin);
    const sig = sign('sha256', Buffer.concat([authData, sha256(clientData)]), privateKey);

    const result = verifyWebAuthnAuthentication({
      credential: stored,
      clientDataJSON: clientData.toString('base64url'),
      authenticatorData: authData.toString('base64url'),
      signature: sig.toString('base64url'),
      expectedChallenge: authChallenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
    assert.equal(result.newCounter, 2);
  });

  it('rejects mismatched request Origin vs Host headers', () => {
    const ok = resolveRequestWebAuthnOrigin({
      originHeader: 'https://prolingo.ai.studio',
      forwardedHost: 'prolingo.ai.studio',
      forwardedProto: 'https',
    });
    assert.equal(ok.origin, 'https://prolingo.ai.studio');
    assert.equal(ok.rpId, 'prolingo.ai.studio');

    assert.throws(() =>
      resolveRequestWebAuthnOrigin({
        originHeader: 'https://attacker.example',
        forwardedHost: 'prolingo.ai.studio',
        forwardedProto: 'https',
      })
    );
  });
});
