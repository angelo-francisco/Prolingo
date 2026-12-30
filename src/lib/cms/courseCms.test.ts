import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_CATALOG } from '../../services/repositories/courseCatalog.ts';
import {
  applyCourseStatus,
  assembleCourseFromDocs,
  createDefaultQuestion,
  createEmptyLessonTemplate,
  extractCourseStructure,
  extractLessonDocs,
  flattenCourseLessons,
  getDynamicBonusReward,
  moveChapterInCourse,
  moveLessonInCourse,
  removeLessonFromCourse,
  upsertLessonInCourse,
} from './courseCms.ts';
import type { Question } from '../../types/domain.ts';

describe('courseCms', () => {
  it('roundtrips COURSE_CATALOG cleanly through Firestore structure and lesson documents', () => {
    const structure = extractCourseStructure(COURSE_CATALOG, 'admin-1');
    const lessonDocs = extractLessonDocs(COURSE_CATALOG, 'admin-1');
    const reassembled = assembleCourseFromDocs(structure, lessonDocs, COURSE_CATALOG);

    const originalLessons = flattenCourseLessons(COURSE_CATALOG);
    const reassembledLessons = flattenCourseLessons(reassembled);

    assert.equal(reassembled.chapters.length, COURSE_CATALOG.chapters.length);
    assert.equal(reassembledLessons.length, originalLessons.length);
    assert.deepEqual(
      reassembledLessons.map((l) => l.id),
      originalLessons.map((l) => l.id)
    );
    assert.deepEqual(
      reassembledLessons.map((l) => l.questions.length),
      originalLessons.map((l) => l.questions.length)
    );
  });

  it('reorders lessons and chapters deterministically', () => {
    const originalIds = flattenCourseLessons(COURSE_CATALOG).map((l) => l.id);
    const movedDown = moveLessonInCourse(COURSE_CATALOG, originalIds[0], 'down');
    const afterIds = flattenCourseLessons(movedDown).map((l) => l.id);

    assert.equal(afterIds[0], originalIds[1]);
    assert.equal(afterIds[1], originalIds[0]);
    assert.equal(flattenCourseLessons(movedDown)[0].order, 1);
    assert.equal(flattenCourseLessons(movedDown)[1].order, 2);

    const movedChapter = moveChapterInCourse(COURSE_CATALOG, COURSE_CATALOG.chapters[0].id, 'down');
    assert.equal(movedChapter.chapters[0].id, COURSE_CATALOG.chapters[1].id);
    assert.equal(movedChapter.chapters[0].order, 1);
    assert.equal(movedChapter.chapters[1].order, 2);
  });

  it('creates, updates, moves across chapters, and deletes lessons cleanly', () => {
    const ch1 = COURSE_CATALOG.chapters[0];
    const ch2 = COURSE_CATALOG.chapters[1];
    const existingIds = new Set(flattenCourseLessons(COURSE_CATALOG).map((l) => l.id));

    const created = createEmptyLessonTemplate({
      chapterId: ch1.id,
      unitId: ch1.units[0].id,
      existingIds,
      order: existingIds.size + 1,
      title: 'Recursão Avançada',
    });

    const withAdded = upsertLessonInCourse(COURSE_CATALOG, created);
    assert.equal(flattenCourseLessons(withAdded).length, existingIds.size + 1);

    // Move created lesson to chapter 2
    const movedToCh2 = upsertLessonInCourse(withAdded, {
      ...created,
      chapterId: ch2.id,
      unitId: ch2.units[0].id,
      xpReward: 75,
    });
    const inCh2 = movedToCh2.chapters[1].units[0].lessons.find((l) => l.id === created.id);
    assert.ok(inCh2);
    assert.equal(inCh2.xpReward, 75);
    assert.equal(movedToCh2.chapters[0].units[0].lessons.some((l) => l.id === created.id), false);

    // Remove lesson
    const removed = removeLessonFromCourse(movedToCh2, created.id);
    assert.equal(flattenCourseLessons(removed).length, existingIds.size);
  });

  it('computes dynamic lesson status and dynamic special bonus XP rewards', () => {
    const playable = flattenCourseLessons(COURSE_CATALOG).filter((l) => l.kind !== 'special');
    const special = flattenCourseLessons(COURSE_CATALOG).find((l) => l.kind === 'special');
    assert.ok(special);

    const statusInitial = applyCourseStatus(COURSE_CATALOG, [], []);
    const flatInitial = flattenCourseLessons(statusInitial);
    assert.equal(flatInitial[0].status, 'current');
    assert.equal(flatInitial[1].status, 'locked');

    const withThreeCompleted = applyCourseStatus(
      COURSE_CATALOG,
      [playable[0].id, playable[1].id, playable[2].id],
      []
    );
    const specialUpdated = flattenCourseLessons(withThreeCompleted).find((l) => l.id === special.id);
    assert.equal(specialUpdated?.status, 'current');

    const withClaimed = applyCourseStatus(
      COURSE_CATALOG,
      [playable[0].id, playable[1].id, playable[2].id],
      [special.id]
    );
    const specialClaimed = flattenCourseLessons(withClaimed).find((l) => l.id === special.id);
    assert.equal(specialClaimed?.status, 'completed');
    assert.equal(getDynamicBonusReward(COURSE_CATALOG, special.id), special.xpReward);
    assert.equal(getDynamicBonusReward(COURSE_CATALOG, playable[0].id), null);
  });

  it('creates valid default templates for all 10 question types', () => {
    const types: Question['type'][] = [
      'concept_lesson',
      'multiple_choice',
      'true_false',
      'fill_blank',
      'matching_pairs',
      'ordering',
      'predict_output',
      'write_code',
      'fix_code',
      'justify_answer',
    ];
    for (const type of types) {
      const q = createDefaultQuestion(type, `test-${type}`);
      assert.equal(q.id, `test-${type}`);
      assert.equal(q.type, type);
      assert.ok(q.prompt.length > 0);
      assert.ok(q.explanation.length > 0);
    }
  });
});
