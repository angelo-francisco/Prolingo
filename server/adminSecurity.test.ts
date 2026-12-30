import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_PRIMARY_EMAIL,
  buildOtpAuthUri,
  computeTotpCode,
  decodeBase32,
  encodeBase32,
  generateTotpSecret,
  isAllowedAdminEmail,
  issueAdminElevationToken,
  sealTotpSecret,
  unsealTotpSecret,
  verifyAdminElevationToken,
  verifyTotpCode,
} from './adminSecurity.ts';

describe('adminSecurity (single-account Google + 2FA / WebAuthn)', () => {
  it('verifies Base32 encoding and RFC 6238 TOTP vectors', () => {
    const seed = Buffer.from('12345678901234567890', 'ascii');
    const b32 = encodeBase32(seed);
    assert.equal(b32, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    assert.deepEqual(decodeBase32(b32), seed);

    assert.equal(computeTotpCode(b32, 59 * 1000), '287082');
    assert.equal(computeTotpCode(b32, 1111111109 * 1000), '081804');
    assert.equal(computeTotpCode(b32, 1234567890 * 1000), '005924');
  });

  it('validates TOTP codes with +-1 step skew and rejects wrong/expired codes', () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    const currentCode = computeTotpCode(secret, now);
    const prevCode = computeTotpCode(secret, now - 30_000);
    const staleCode = computeTotpCode(secret, now - 120_000);

    assert.equal(verifyTotpCode(secret, currentCode, { nowMs: now }), true);
    assert.equal(verifyTotpCode(secret, prevCode, { nowMs: now }), true);
    assert.equal(verifyTotpCode(secret, staleCode, { nowMs: now }), false);
    assert.equal(verifyTotpCode(secret, 'abcdef', { nowMs: now }), false);
    assert.equal(verifyTotpCode(secret, '12345', { nowMs: now }), false);

    const uri = buildOtpAuthUri({ secret, email: ADMIN_PRIMARY_EMAIL });
    assert.match(uri, /^otpauth:\/\/totp\//);
    assert.match(uri, /issuer=Prolingo%20Admin/);
  });

  it('seals and unseals TOTP secrets with AES-256-GCM and rejects tampering', () => {
    const secret = generateTotpSecret();
    const sealed = sealTotpSecret(secret);
    assert.notEqual(sealed.totpCipher, secret);
    assert.equal(unsealTotpSecret(sealed), secret);

    const tampered = {
      ...sealed,
      totpTag: Buffer.from('0000000000000000').toString('base64'),
    };
    assert.throws(() => unsealTotpSecret(tampered));
  });

  it('issues and verifies HMAC-SHA256 elevation tokens for TOTP and WebAuthn without phone', () => {
    const now = 1_700_000_000_000;
    for (const method of ['firebase_mfa', 'server_totp', 'webauthn'] as const) {
      const { token, expiresAt } = issueAdminElevationToken({
        uid: 'admin-uid-1',
        email: ADMIN_PRIMARY_EMAIL,
        method,
        nowMs: now,
        ttlMs: 60_000,
      });
      assert.equal(expiresAt, now + 60_000);

      const ok = verifyAdminElevationToken(
        token,
        { uid: 'admin-uid-1', email: ADMIN_PRIMARY_EMAIL },
        now + 5_000
      );
      assert.ok(ok);
      assert.equal(ok.method, method);

      // Wrong UID / Email / Expired / Tampered
      assert.equal(
        verifyAdminElevationToken(
          token,
          { uid: 'other-uid', email: ADMIN_PRIMARY_EMAIL },
          now + 5_000
        ),
        null
      );
      assert.equal(
        verifyAdminElevationToken(
          token,
          { uid: 'admin-uid-1', email: 'other@gmail.com' },
          now + 5_000
        ),
        null
      );
      assert.equal(
        verifyAdminElevationToken(
          token,
          { uid: 'admin-uid-1', email: ADMIN_PRIMARY_EMAIL },
          now + 61_000
        ),
        null
      );
      assert.equal(
        verifyAdminElevationToken(
          `${token}x`,
          { uid: 'admin-uid-1', email: ADMIN_PRIMARY_EMAIL },
          now + 5_000
        ),
        null
      );
    }
  });

  it('restricts admin access strictly to ics20080729@gmail.com', () => {
    assert.equal(isAllowedAdminEmail('ics20080729@gmail.com'), true);
    assert.equal(isAllowedAdminEmail('ICS20080729@GMAIL.COM'), true);
    assert.equal(isAllowedAdminEmail('student@example.com'), false);
    assert.equal(isAllowedAdminEmail('another.admin@gmail.com'), false);
    assert.equal(isAllowedAdminEmail(''), false);
    assert.equal(isAllowedAdminEmail(undefined), false);
  });
});
