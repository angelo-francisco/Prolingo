import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_OWL_MESSAGES,
  OWL_STATES,
  OWL_STATE_LABELS,
  getCompletionOwlState,
  getFeedbackOwlState,
  getLessonIntroOwlState,
  isOwlState,
} from './owlState';

test('supports all 12 required Inspector Owl states and default messages', () => {
  const expected = [
    'idle',
    'happy',
    'surprised',
    'sad',
    'comfort',
    'investigate',
    'celebrate',
    'wave',
    'sleep',
    'walk',
    'run',
    'fly',
  ] as const;
  assert.deepEqual([...OWL_STATES], [...expected]);
  for (const state of expected) {
    assert.equal(isOwlState(state), true);
    assert.ok(OWL_STATE_LABELS[state].length > 0);
    assert.ok(DEFAULT_OWL_MESSAGES[state].length > 0);
  }
  assert.equal(isOwlState('unknown'), false);
});

test('getCompletionOwlState maps accuracy bands to celebrate, happy, and comfort', () => {
  assert.equal(getCompletionOwlState(100), 'celebrate');
  assert.equal(getCompletionOwlState(80), 'celebrate');
  assert.equal(getCompletionOwlState(79), 'happy');
  assert.equal(getCompletionOwlState(50), 'happy');
  assert.equal(getCompletionOwlState(49), 'comfort');
  assert.equal(getCompletionOwlState(0), 'comfort');
  assert.equal(getCompletionOwlState(Number.NaN), 'happy');
});

test('getFeedbackOwlState reacts to correct answers and hints', () => {
  assert.equal(getFeedbackOwlState(true, false), 'celebrate');
  assert.equal(getFeedbackOwlState(true, true), 'celebrate');
  assert.equal(getFeedbackOwlState(false, true), 'comfort');
  assert.equal(getFeedbackOwlState(false, false), 'sad');
});

test('getLessonIntroOwlState investigates new lessons and greets completed ones', () => {
  assert.equal(getLessonIntroOwlState(false), 'investigate');
  assert.equal(getLessonIntroOwlState(true), 'happy');
});
