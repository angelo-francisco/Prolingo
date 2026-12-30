import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TRIAL_LESSON,
  computeTrialSummary,
  formatTrialDuration,
} from './trialLesson';
import type { LessonAnswerRecord } from '@/src/types/domain';

test('TRIAL_LESSON starts with a concept intro followed by graded Prolog questions', () => {
  assert.ok(TRIAL_LESSON.questions.length >= 4);
  assert.equal(TRIAL_LESSON.questions[0].type, 'concept_lesson');
  const graded = TRIAL_LESSON.questions.filter((q) => q.type !== 'concept_lesson');
  assert.equal(graded.length, 4);
});

test('formatTrialDuration formats seconds as MM:SS', () => {
  assert.equal(formatTrialDuration(0), '00:00');
  assert.equal(formatTrialDuration(42), '00:42');
  assert.equal(formatTrialDuration(125), '02:05');
});

test('computeTrialSummary computes graded accuracy excluding concept_lesson and returns encouraging copy', () => {
  const allCorrect: LessonAnswerRecord[] = [
    { questionId: 'trial-q1-concept', isCorrect: true, attempts: 1 },
    { questionId: 'trial-q2-mc', isCorrect: true, attempts: 1 },
    { questionId: 'trial-q3-tf', isCorrect: true, attempts: 1 },
    { questionId: 'trial-q4-fill', isCorrect: true, attempts: 1 },
    { questionId: 'trial-q5-predict', isCorrect: true, attempts: 1 },
  ];

  const perfect = computeTrialSummary(TRIAL_LESSON.questions, allCorrect, 58);
  assert.equal(perfect.correctCount, 4);
  assert.equal(perfect.totalEvaluated, 4);
  assert.equal(perfect.accuracyPercent, 100);
  assert.equal(perfect.formattedDuration, '00:58');
  assert.equal(perfect.headline, 'Arranque perfeito!');

  const partial: LessonAnswerRecord[] = [
    { questionId: 'trial-q2-mc', isCorrect: true, attempts: 1 },
    { questionId: 'trial-q3-tf', isCorrect: false, attempts: 1 },
    { questionId: 'trial-q4-fill', isCorrect: false, attempts: 1 },
    { questionId: 'trial-q5-predict', isCorrect: true, attempts: 1 },
  ];

  const mid = computeTrialSummary(TRIAL_LESSON.questions, partial, 75);
  assert.equal(mid.correctCount, 2);
  assert.equal(mid.totalEvaluated, 4);
  assert.equal(mid.accuracyPercent, 50);
  assert.equal(mid.formattedDuration, '01:15');
  assert.equal(mid.headline, 'Bom começo em Prolog!');
});
