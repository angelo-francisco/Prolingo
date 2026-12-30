import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTrailScrollDuration,
  easeDuolingoTrail,
  findNextFocusLesson,
} from './mapNavigation';
import type { Chapter, Course, Lesson } from '@/src/types/domain';

function makeLesson(
  id: string,
  status: Lesson['status'],
  kind: Lesson['kind'] = 'lesson',
  order = 1
): Lesson {
  return {
    id,
    unitId: 'u1',
    chapterId: 'ch1',
    order,
    title: id,
    shortLabel: id,
    description: id,
    codePreview: 'ok.',
    kind,
    status,
    xpReward: 20,
    estimatedMinutes: 3,
    offset: 'center',
    questions: [],
  };
}

function makeChapter(id: string, order: number, lessons: Lesson[]): Chapter {
  return {
    id,
    courseId: 'c1',
    order,
    kicker: `Cap ${order}`,
    title: `Chapter ${order}`,
    subtitle: 'Prolog',
    queryTag: '?- ok.',
    units: [
      {
        id: `u-${order}`,
        chapterId: id,
        order: 1,
        title: `U${order}`,
        lessons,
      },
    ],
  };
}

function makeCourse(chapters: Chapter[]): Course {
  return {
    id: 'c1',
    slug: 'prolog',
    title: 'Prolog',
    description: 'Prolog course',
    chapters,
  };
}

test('findNextFocusLesson returns null when course is undefined or empty', () => {
  assert.equal(findNextFocusLesson(undefined), null);
  assert.equal(findNextFocusLesson(makeCourse([])), null);
});

test('findNextFocusLesson prioritizes playable current lesson over an unlocked special star node', () => {
  const course = makeCourse([
    makeChapter('ch-1', 1, [
      makeLesson('l-1', 'completed', 'lesson', 1),
      makeLesson('l-estrela', 'current', 'special', 2),
      makeLesson('l-2', 'locked', 'lesson', 3),
    ]),
    makeChapter('ch-2', 2, [
      makeLesson('l-3', 'current', 'lesson', 1),
      makeLesson('l-4', 'locked', 'lesson', 2),
    ]),
  ]);

  assert.deepEqual(findNextFocusLesson(course), {
    lessonId: 'l-3',
    chapterIndex: 1,
  });
});

test('findNextFocusLesson falls back to current special node if all playable lessons are completed', () => {
  const course = makeCourse([
    makeChapter('ch-1', 1, [
      makeLesson('l-1', 'completed', 'lesson', 1),
      makeLesson('l-estrela', 'current', 'special', 2),
    ]),
  ]);

  assert.deepEqual(findNextFocusLesson(course), {
    lessonId: 'l-estrela',
    chapterIndex: 0,
  });
});

test('findNextFocusLesson returns null when every lesson and bonus node is completed', () => {
  const course = makeCourse([
    makeChapter('ch-1', 1, [
      makeLesson('l-1', 'completed', 'lesson', 1),
      makeLesson('l-estrela', 'completed', 'special', 2),
    ]),
  ]);

  assert.equal(findNextFocusLesson(course), null);
});

test('computeTrailScrollDuration returns 0 for tiny distances and scales sublinearly on long trails', () => {
  assert.equal(computeTrailScrollDuration(0), 0);
  assert.equal(computeTrailScrollDuration(20), 0);

  const shortDur = computeTrailScrollDuration(250);
  const mediumDur = computeTrailScrollDuration(1000);
  const longDur = computeTrailScrollDuration(4000);

  assert.ok(shortDur >= 520);
  assert.ok(mediumDur > shortDur);
  assert.ok(longDur >= mediumDur);
  assert.ok(longDur <= 1850);

  // Average cruise speed (px/ms) accelerates significantly on longer trails
  const shortSpeed = 250 / shortDur;
  const longSpeed = 4000 / longDur;
  assert.ok(longSpeed > shortSpeed * 4);
});

test('easeDuolingoTrail starts at 0, ends at 1, and accelerates smoothly through the middle', () => {
  assert.equal(easeDuolingoTrail(0), 0);
  assert.equal(easeDuolingoTrail(0.5), 0.5);
  assert.equal(easeDuolingoTrail(1), 1);

  // Slow launch then fast cruise: progress at 0.2 < linear 0.2
  assert.ok(easeDuolingoTrail(0.2) < 0.2);
  // Soft landing: progress at 0.8 > linear 0.8
  assert.ok(easeDuolingoTrail(0.8) > 0.8);
});
