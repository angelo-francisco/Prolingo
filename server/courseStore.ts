import { COURSE_CATALOG } from '../src/services/repositories/courseCatalog.ts';
import {
  COURSE_DOC_ID,
  assembleCourseFromDocs,
  extractCourseStructure,
  extractLessonDocs,
  type StoredCourseLessonDoc,
  type StoredCourseStructure,
} from '../src/lib/cms/courseCms.ts';
import { serverReadCache } from './domain.ts';
import {
  fsCommit,
  fsGetDoc,
  fsRunQuery,
  type CommitWrite,
} from './firestoreRest.ts';
import type { Course, Lesson } from '../src/types/domain.ts';

const COURSE_CACHE_KEY = 'cms:published_course';
const COURSE_CACHE_TTL_MS = 60_000;

export function invalidatePublishedCourseCache(): void {
  serverReadCache.invalidatePrefix('cms:');
}

export async function getPublishedCourseState(idToken: string): Promise<{
  course: Course;
  isSeededInFirestore: boolean;
}> {
  return serverReadCache.getOrFetch(
    COURSE_CACHE_KEY,
    async () => {
      const structure = await fsGetDoc<StoredCourseStructure>(
        `courses/${COURSE_DOC_ID}`,
        idToken
      );

      if (!structure) {
        return {
          course: COURSE_CATALOG,
          isSeededInFirestore: false,
        };
      }

      const lessonDocs = await fsRunQuery<StoredCourseLessonDoc>({
        collectionId: 'course_lessons',
        whereField: 'courseId',
        whereValue: COURSE_DOC_ID,
        limit: 100,
        idToken,
      });

      return {
        course: assembleCourseFromDocs(structure, lessonDocs, COURSE_CATALOG),
        isSeededInFirestore: true,
      };
    },
    COURSE_CACHE_TTL_MS
  );
}

export async function getPublishedCourse(idToken: string): Promise<Course> {
  const { course } = await getPublishedCourseState(idToken);
  return course;
}

async function commitInChunks(writes: CommitWrite[], idToken: string, chunkSize = 20): Promise<void> {
  for (let i = 0; i < writes.length; i += chunkSize) {
    await fsCommit(writes.slice(i, i + chunkSize), idToken);
  }
}

export async function persistFullCourseToFirestore(
  course: Course,
  adminUid: string,
  idToken: string
): Promise<void> {
  const structure = extractCourseStructure(course, adminUid);
  const lessonDocs = extractLessonDocs(course, adminUid);

  // CRITICAL Master Gate: /courses/{courseId} MUST exist BEFORE any /course_lessons/{lessonId} create.
  await fsCommit(
    [
      {
        docPath: `courses/${COURSE_DOC_ID}`,
        mode: 'set',
        data: structure as unknown as Record<string, unknown>,
        serverTimestamps: ['updatedAt'],
      },
    ],
    idToken
  );

  const lessonWrites: CommitWrite[] = lessonDocs.map((lessonDoc) => ({
    docPath: `course_lessons/${lessonDoc.id}`,
    mode: 'set',
    data: lessonDoc as unknown as Record<string, unknown>,
    serverTimestamps: ['updatedAt'],
  }));

  await commitInChunks(lessonWrites, idToken);
  invalidatePublishedCourseCache();
}

export async function persistLessonAndStructureToFirestore(params: {
  nextCourse: Course;
  lesson: Lesson;
  adminUid: string;
  idToken: string;
  wasSeeded: boolean;
}): Promise<void> {
  if (!params.wasSeeded) {
    await persistFullCourseToFirestore(params.nextCourse, params.adminUid, params.idToken);
    return;
  }

  const structure = extractCourseStructure(params.nextCourse, params.adminUid);
  const lessonDocs = extractLessonDocs(params.nextCourse, params.adminUid);
  const targetDoc = lessonDocs.find((l) => l.id === params.lesson.id);

  await fsCommit(
    [
      {
        docPath: `courses/${COURSE_DOC_ID}`,
        mode: 'set',
        data: structure as unknown as Record<string, unknown>,
        serverTimestamps: ['updatedAt'],
      },
    ],
    params.idToken
  );

  if (targetDoc) {
    await fsCommit(
      [
        {
          docPath: `course_lessons/${targetDoc.id}`,
          mode: 'set',
          data: targetDoc as unknown as Record<string, unknown>,
          serverTimestamps: ['updatedAt'],
        },
      ],
      params.idToken
    );
  }

  invalidatePublishedCourseCache();
}

export async function deleteLessonFromFirestore(params: {
  nextCourse: Course;
  lessonId: string;
  adminUid: string;
  idToken: string;
  wasSeeded: boolean;
}): Promise<void> {
  if (!params.wasSeeded) {
    await persistFullCourseToFirestore(params.nextCourse, params.adminUid, params.idToken);
    return;
  }

  const structure = extractCourseStructure(params.nextCourse, params.adminUid);
  await fsCommit(
    [
      {
        docPath: `courses/${COURSE_DOC_ID}`,
        mode: 'set',
        data: structure as unknown as Record<string, unknown>,
        serverTimestamps: ['updatedAt'],
      },
      {
        docPath: `course_lessons/${params.lessonId}`,
        mode: 'delete',
        data: {},
      },
    ],
    params.idToken
  );

  invalidatePublishedCourseCache();
}
