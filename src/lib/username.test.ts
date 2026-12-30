import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  USERNAME_PATTERN,
  UsernameTakenError,
  buildUsernameCandidate,
  isUsernameTakenError,
  sanitizeUsername,
} from './username.ts';

describe('username helpers', () => {
  it('sanitizes accents, @ prefix, spaces, and short inputs', () => {
    assert.equal(sanitizeUsername('@Ângelo Francisco!'), 'angelo_francisco');
    assert.equal(sanitizeUsername('ics'), 'ics');
    assert.equal(sanitizeUsername('ab'), 'aluno_ab');
    assert.equal(sanitizeUsername(''), 'aluno_pl');
    assert.ok(sanitizeUsername('a'.repeat(50)).length <= 30);
  });

  it('generates valid unique candidates with bounded suffixes', () => {
    assert.equal(buildUsernameCandidate('maria', 0), 'maria');
    assert.equal(buildUsernameCandidate('maria', 1), 'maria_2');
    assert.equal(buildUsernameCandidate('maria', 2), 'maria_3');

    const longBase = 'utilizador_com_nome_muito_comprido_mesmo';
    const suffixed = buildUsernameCandidate(longBase, 1);
    assert.ok(suffixed.length <= 30);
    assert.match(suffixed, USERNAME_PATTERN);
    assert.ok(suffixed.endsWith('_2'));

    const fallback = buildUsernameCandidate(longBase, 25, 'AbC-123456');
    assert.ok(fallback.length <= 30);
    assert.match(fallback, USERNAME_PATTERN);
    assert.ok(fallback.endsWith('_abc123'));
  });

  it('detects UsernameTakenError across error shapes', () => {
    assert.equal(isUsernameTakenError(new UsernameTakenError()), true);
    assert.equal(
      isUsernameTakenError(new Error('Este nome de utilizador já está a ser utilizado.')),
      true
    );
    assert.equal(isUsernameTakenError(new Error('Outro erro qualquer')), false);
  });
});
