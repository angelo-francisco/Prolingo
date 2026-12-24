import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStreakOnLessonComplete,
  computeStreakSnapshot,
  getWeekdayIndexMondayFirst,
} from './streakEngine.ts';

test('getWeekdayIndexMondayFirst maps Monday to 0 and Sunday to 6', () => {
  assert.equal(getWeekdayIndexMondayFirst(new Date('2026-12-21T12:00:00Z')), 0); // Monday
  assert.equal(getWeekdayIndexMondayFirst(new Date('2026-12-24T12:00:00Z')), 3); // Thursday
  assert.equal(getWeekdayIndexMondayFirst(new Date('2026-12-27T12:00:00Z')), 6); // Sunday
});

test('first lesson ever starts streak at 1 and marks today in current week', () => {
  const now = new Date('2026-12-24T10:00:00Z'); // Thursday (idx 3)
  const res = computeStreakOnLessonComplete({
    lessonTimestamps: [],
    storedStreakDays: 0,
    storedLongestStreakDays: 0,
    now,
  });

  assert.equal(res.streakDays, 1);
  assert.equal(res.longestStreakDays, 1);
  assert.equal(res.streakIncreased, true);
  assert.deepEqual(res.weekDaysCompleted, [false, false, false, true, false, false, false]);
});

test('second lesson on the same day does NOT increment streak or show streakIncreased', () => {
  const now = new Date('2026-12-24T15:00:00Z');
  const res = computeStreakOnLessonComplete({
    lessonTimestamps: ['2026-12-23T09:00:00Z', '2026-12-24T08:00:00Z'],
    storedStreakDays: 2,
    storedLongestStreakDays: 5,
    now,
  });

  assert.equal(res.streakDays, 2);
  assert.equal(res.longestStreakDays, 5);
  assert.equal(res.streakIncreased, false);
  assert.deepEqual(res.weekDaysCompleted, [false, false, true, true, false, false, false]);
});

test('consecutive day increments streak and updates longest streak', () => {
  const now = new Date('2026-12-24T10:00:00Z');
  const res = computeStreakOnLessonComplete({
    lessonTimestamps: ['2026-12-22T18:00:00Z', '2026-12-23T19:00:00Z'],
    storedStreakDays: 2,
    storedLongestStreakDays: 2,
    now,
  });

  assert.equal(res.streakDays, 3);
  assert.equal(res.longestStreakDays, 3);
  assert.equal(res.streakIncreased, true);
});

test('missed day resets current streak to 0 in snapshot and 1 on next lesson', () => {
  const now = new Date('2026-12-24T10:00:00Z');
  const snap = computeStreakSnapshot({
    lessonTimestamps: ['2026-12-21T10:00:00Z'], // 3 days ago (Monday)
    storedStreakDays: 10,
    storedLongestStreakDays: 10,
    now,
  });

  assert.equal(snap.effectiveStreakDays, 0);
  assert.equal(snap.longestStreakDays, 10);
  assert.deepEqual(snap.weekDaysCompleted, [true, false, false, false, false, false, false]);

  const afterLesson = computeStreakOnLessonComplete({
    lessonTimestamps: ['2026-12-21T10:00:00Z'],
    storedStreakDays: 10,
    storedLongestStreakDays: 10,
    now,
  });

  assert.equal(afterLesson.streakDays, 1);
  assert.equal(afterLesson.longestStreakDays, 10);
  assert.equal(afterLesson.streakIncreased, true);
  assert.deepEqual(afterLesson.weekDaysCompleted, [true, false, false, true, false, false, false]);
});

test('previous week timestamps do not leak into current week strip', () => {
  const now = new Date('2026-12-24T10:00:00Z'); // Thursday of week starting 2026-12-21
  const snap = computeStreakSnapshot({
    lessonTimestamps: ['2026-12-20T22:00:00Z'], // Sunday of previous week
    storedStreakDays: 4,
    storedLongestStreakDays: 4,
    now,
  });

  assert.deepEqual(snap.weekDaysCompleted, [false, false, false, false, false, false, false]);
  assert.equal(snap.effectiveStreakDays, 0);
});
