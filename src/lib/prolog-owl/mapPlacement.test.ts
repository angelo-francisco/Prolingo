import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeChapterOwlPlacements,
  stripLessonNumber,
  type MapLessonNodeInput,
} from './mapPlacement';

test('stripLessonNumber removes numeric prefixes without altering lesson titles', () => {
  assert.equal(stripLessonNumber('1 · Fatos Básicos'), 'Fatos Básicos');
  assert.equal(stripLessonNumber('13 · DCGs (-->)'), 'DCGs (-->)');
  assert.equal(stripLessonNumber('Nível 5: Igualdade Estrutural'), 'Igualdade Estrutural');
  assert.equal(stripLessonNumber('Estrela · +40 XP'), 'Estrela · +40 XP');
  assert.equal(stripLessonNumber('Chefe · Backtracking'), 'Chefe · Backtracking');
});

test('computeChapterOwlPlacements always places owl on the open side opposite the node', () => {
  const lessons: MapLessonNodeInput[] = [
    { id: 'a', offset: 'left', status: 'completed', kind: 'lesson' },
    { id: 'b', offset: 'right', status: 'current', kind: 'lesson' },
    { id: 'c', offset: 'left', status: 'locked', kind: 'lesson' },
    { id: 'd', offset: 'center', status: 'locked', kind: 'boss' },
  ];
  const placements = computeChapterOwlPlacements(lessons, 0, 1);
  const current = placements.find((p) => p.lessonId === 'b');
  assert.ok(current);
  assert.equal(current.side, 'left');
  assert.equal(current.state, 'wave');
  assert.equal(current.bubbleMode, 'always');
  assert.equal(current.bubblePosition, 'bottom');
  assert.equal(current.isOuter, false);

  const boss = placements.find((p) => p.lessonId === 'd');
  assert.ok(boss);
  assert.equal(boss.isOuter, true);
  assert.equal(boss.state, 'investigate');
  assert.equal(boss.bubbleMode, 'hover');
  assert.equal(boss.bubblePosition, 'top');
});

test('computeChapterOwlPlacements never places owls on consecutive rows', () => {
  const lessons: MapLessonNodeInput[] = [
    { id: 'l1', offset: 'center', status: 'completed', kind: 'lesson' },
    { id: 'l2', offset: 'right', status: 'completed', kind: 'lesson' },
    { id: 'l3', offset: 'left', status: 'current', kind: 'lesson' },
    { id: 'l4', offset: 'center', status: 'locked', kind: 'lesson' },
    { id: 'l5', offset: 'right', status: 'locked', kind: 'lesson' },
    { id: 'l6', offset: 'left', status: 'locked', kind: 'lesson' },
    { id: 'l7', offset: 'center', status: 'locked', kind: 'boss' },
  ];
  const placements = computeChapterOwlPlacements(lessons, 1, 2);
  assert.ok(placements.length >= 2);
  for (let i = 1; i < placements.length; i += 1) {
    assert.ok(
      placements[i].rowIndex - placements[i - 1].rowIndex >= 2,
      `Owls placed too close: row ${placements[i - 1].rowIndex} and ${placements[i].rowIndex}`
    );
  }
});

test('computeChapterOwlPlacements picks reload-stable lines with no Prolog tips and mixes always/hover modes', () => {
  const lessons: MapLessonNodeInput[] = [
    { id: 'l1', offset: 'left', status: 'completed', kind: 'lesson' },
    { id: 'l2', offset: 'right', status: 'locked', kind: 'lesson' },
    { id: 'l3', offset: 'left', status: 'locked', kind: 'lesson' },
    { id: 'l4', offset: 'center', status: 'locked', kind: 'lesson' },
    { id: 'l5', offset: 'right', status: 'locked', kind: 'lesson' },
    { id: 'l6', offset: 'left', status: 'locked', kind: 'boss' },
  ];

  const firstRun = computeChapterOwlPlacements(lessons, 0, 0);
  const sameSeed = computeChapterOwlPlacements(lessons, 0, 0);
  const differentSeed = computeChapterOwlPlacements(lessons, 0, 1);

  assert.deepEqual(firstRun, sameSeed);
  assert.ok(firstRun.some((p) => p.bubbleMode === 'always'));
  assert.ok(firstRun.some((p) => p.bubbleMode === 'hover'));
  assert.ok(firstRun.every((p) => !/dica:/i.test(p.message)));
  assert.ok(
    firstRun.some((p, idx) => p.message !== differentSeed[idx]?.message),
    'Reload seed should allow messages to vary across page reloads'
  );
});
