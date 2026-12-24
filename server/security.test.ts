import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BONUS_XP_REWARDS,
  buildActivityWrite,
  safePhotoURL,
  validateLessonAnswers,
} from './domain.ts';
import { isValidId } from './auth.ts';
import { fsCommit } from './firestoreRest.ts';

test('safePhotoURL accepts only HTTPS URLs up to 600 chars', () => {
  assert.equal(
    safePhotoURL('https://lh3.googleusercontent.com/a/avatar.png'),
    'https://lh3.googleusercontent.com/a/avatar.png'
  );
  assert.equal(safePhotoURL('http://example.com/avatar.png'), undefined);
  assert.equal(safePhotoURL('javascript:alert(1)'), undefined);
  assert.equal(safePhotoURL('data:image/png;base64,abc'), undefined);
  assert.equal(safePhotoURL(`https://example.com/${'a'.repeat(600)}`), undefined);
});

test('BONUS_XP_REWARDS strictly allowlists only real bonus nodes', () => {
  assert.equal(BONUS_XP_REWARDS['l-estrela-1'], 40);
  assert.equal(BONUS_XP_REWARDS['l-estrela-2'], 50);
  assert.equal(BONUS_XP_REWARDS['arbitrary-fake-node'], undefined);
  assert.equal(Object.hasOwn(BONUS_XP_REWARDS, '__proto__'), false);
});

test('validateLessonAnswers rejects unknown, empty, duplicate, and oversized submissions', () => {
  const validQuestionIds = ['q-1', 'q-2', 'q-3'];

  assert.deepEqual(
    validateLessonAnswers(validQuestionIds, [
      { questionId: 'q-1', isCorrect: true, attempts: 1 },
      { questionId: 'q-2', isCorrect: false, attempts: 2 },
    ]),
    { ok: true }
  );

  assert.equal(validateLessonAnswers(validQuestionIds, []).ok, false);
  assert.equal(
    validateLessonAnswers(validQuestionIds, [
      { questionId: 'q-1', isCorrect: true, attempts: 1 },
      { questionId: 'q-1', isCorrect: true, attempts: 1 },
    ]).ok,
    false
  );
  assert.equal(
    validateLessonAnswers(validQuestionIds, [
      { questionId: 'forged-question', isCorrect: true, attempts: 1 },
    ]).ok,
    false
  );
  assert.equal(
    validateLessonAnswers(validQuestionIds, [
      { questionId: 'q-1', isCorrect: true, attempts: 1 },
      { questionId: 'q-2', isCorrect: true, attempts: 1 },
      { questionId: 'q-3', isCorrect: true, attempts: 1 },
      { questionId: 'q-4', isCorrect: true, attempts: 1 },
    ]).ok,
    false
  );
});

test('isValidId blocks path traversal and oversized segments', () => {
  assert.equal(isValidId('user_123-abc'), true);
  assert.equal(isValidId('../users/victim'), false);
  assert.equal(isValidId('a/b'), false);
  assert.equal(isValidId('x'.repeat(129)), false);
});

test('fsCommit rejects update writes without a non-empty updateMask', async () => {
  await assert.rejects(
    () =>
      fsCommit(
        [
          {
            docPath: 'users/testUser',
            mode: 'update',
            data: {},
            updateMask: [],
            serverTimestamps: ['updatedAt'],
          },
        ],
        'dummy-token'
      ),
    /Máscara de atualização obrigatória/
  );
});

test('buildActivityWrite generates unique non-predictable activity IDs', () => {
  const first = buildActivityWrite('user1', 'xp', 'Test 1');
  const second = buildActivityWrite('user1', 'xp', 'Test 2');
  assert.notEqual(first.data.activityId, second.data.activityId);
  assert.match(String(first.data.activityId), /^act_\d+_[a-f0-9]{8}$/);
});
