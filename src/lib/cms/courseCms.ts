import type {
  Chapter,
  Course,
  Lesson,
  LessonStatus,
  Question,
  Unit,
} from '@/src/types/domain';

export const COURSE_DOC_ID = 'prolog_main';

export interface StoredUnitRef {
  id: string;
  chapterId: string;
  order: number;
  title: string;
  lessonIds: string[];
}

export interface StoredChapterRef {
  id: string;
  courseId: string;
  order: number;
  kicker: string;
  title: string;
  subtitle: string;
  queryTag: string;
  units: StoredUnitRef[];
}

export interface StoredCourseStructure {
  id: string;
  slug: string;
  title: string;
  description: string;
  chapters: StoredChapterRef[];
  updatedBy?: string;
}

export interface StoredCourseLessonDoc extends Omit<Lesson, 'status'> {
  courseId: string;
  updatedBy?: string;
}

export function slugifyCmsId(
  prefix: string,
  raw: string,
  existingIds: ReadonlySet<string>
): string {
  const cleaned = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const base = `${prefix}-${cleaned || 'item'}`.slice(0, 64);
  if (!existingIds.has(base)) return base;

  let counter = 2;
  while (existingIds.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`.slice(0, 128);
}

export function collectCourseIds(course: Course): {
  chapterIds: Set<string>;
  unitIds: Set<string>;
  lessonIds: Set<string>;
  questionIds: Set<string>;
} {
  const chapterIds = new Set<string>();
  const unitIds = new Set<string>();
  const lessonIds = new Set<string>();
  const questionIds = new Set<string>();

  for (const ch of course.chapters) {
    chapterIds.add(ch.id);
    for (const u of ch.units) {
      unitIds.add(u.id);
      for (const l of u.lessons) {
        lessonIds.add(l.id);
        for (const q of l.questions) {
          questionIds.add(q.id);
        }
      }
    }
  }

  return { chapterIds, unitIds, lessonIds, questionIds };
}

export function computePlayableLessonOrder(course: Course): string[] {
  const order: string[] = [];
  for (const chapter of course.chapters) {
    for (const unit of chapter.units) {
      for (const lesson of unit.lessons) {
        if (lesson.kind !== 'special') {
          order.push(lesson.id);
        }
      }
    }
  }
  return order;
}

export function flattenCourseLessons(course: Course): Lesson[] {
  return course.chapters.flatMap((ch) => ch.units.flatMap((u) => u.lessons));
}

export function resolveDynamicLessonStatus(
  course: Course,
  lesson: Lesson,
  completedSet: ReadonlySet<string>,
  claimedSet: ReadonlySet<string>,
  firstUncompletedId?: string | null
): LessonStatus {
  if (lesson.kind === 'special') {
    if (claimedSet.has(lesson.id)) return 'completed';
    const allLessons = flattenCourseLessons(course);
    const idx = allLessons.findIndex((l) => l.id === lesson.id);
    if (idx <= 0) return 'current';

    for (let i = idx - 1; i >= 0; i -= 1) {
      const prev = allLessons[i];
      if (prev.kind !== 'special') {
        return completedSet.has(prev.id) ? 'current' : 'locked';
      }
    }
    return 'current';
  }

  if (completedSet.has(lesson.id)) return 'completed';

  const targetCurrent =
    firstUncompletedId !== undefined
      ? firstUncompletedId
      : computePlayableLessonOrder(course).find((id) => !completedSet.has(id)) ?? null;

  return lesson.id === targetCurrent ? 'current' : 'locked';
}

export function applyCourseStatus(
  course: Course,
  completedIds: readonly string[],
  claimedBonusIds: readonly string[]
): Course {
  const completedSet = new Set(completedIds);
  const claimedSet = new Set(claimedBonusIds);
  const playableOrder = computePlayableLessonOrder(course);
  const firstUncompletedId = playableOrder.find((id) => !completedSet.has(id)) ?? null;

  return {
    ...course,
    chapters: course.chapters.map((chapter) => ({
      ...chapter,
      units: chapter.units.map((unit) => ({
        ...unit,
        lessons: unit.lessons.map((lesson) => ({
          ...lesson,
          status: resolveDynamicLessonStatus(
            course,
            lesson,
            completedSet,
            claimedSet,
            firstUncompletedId
          ),
        })),
      })),
    })),
  };
}

export function getLessonFromCourseById(
  course: Course,
  lessonId: string,
  completedIds: readonly string[],
  claimedBonusIds: readonly string[]
): Lesson | null {
  const withStatus = applyCourseStatus(course, completedIds, claimedBonusIds);
  for (const ch of withStatus.chapters) {
    for (const u of ch.units) {
      const found = u.lessons.find((l) => l.id === lessonId);
      if (found) return found;
    }
  }
  return null;
}

export function getDynamicBonusReward(course: Course, lessonId: string): number | null {
  for (const ch of course.chapters) {
    for (const u of ch.units) {
      const found = u.lessons.find((l) => l.id === lessonId);
      if (found && found.kind === 'special') {
        return Math.max(0, Math.round(found.xpReward));
      }
    }
  }
  return null;
}

export function recalculateOrders(course: Course): Course {
  let globalLessonOrder = 1;
  return {
    ...course,
    chapters: course.chapters.map((chapter, chIdx) => ({
      ...chapter,
      courseId: course.id,
      order: chIdx + 1,
      units: chapter.units.map((unit, uIdx) => ({
        ...unit,
        chapterId: chapter.id,
        order: uIdx + 1,
        lessons: unit.lessons.map((lesson) => {
          const updated: Lesson = {
            ...lesson,
            chapterId: chapter.id,
            unitId: unit.id,
            order: globalLessonOrder,
          };
          globalLessonOrder += 1;
          return updated;
        }),
      })),
    })),
  };
}

export function extractCourseStructure(
  course: Course,
  updatedBy: string
): StoredCourseStructure {
  const normalized = recalculateOrders(course);
  return {
    id: COURSE_DOC_ID,
    slug: normalized.slug || 'prolog-essencial',
    title: normalized.title || 'Prolog Essencial',
    description: normalized.description || 'Curso interativo de Prolog.',
    chapters: normalized.chapters.map((ch) => ({
      id: ch.id,
      courseId: COURSE_DOC_ID,
      order: ch.order,
      kicker: ch.kicker,
      title: ch.title,
      subtitle: ch.subtitle,
      queryTag: ch.queryTag,
      units: ch.units.map((u) => ({
        id: u.id,
        chapterId: ch.id,
        order: u.order,
        title: u.title,
        lessonIds: u.lessons.map((l) => l.id),
      })),
    })),
    updatedBy,
  };
}

export function extractLessonDocs(
  course: Course,
  updatedBy: string
): StoredCourseLessonDoc[] {
  const normalized = recalculateOrders(course);
  const docs: StoredCourseLessonDoc[] = [];

  for (const ch of normalized.chapters) {
    for (const u of ch.units) {
      for (const lesson of u.lessons) {
        const { status: _status, ...rest } = lesson;
        void _status;
        docs.push({
          ...rest,
          courseId: COURSE_DOC_ID,
          chapterId: ch.id,
          unitId: u.id,
          updatedBy,
        });
      }
    }
  }

  return docs;
}

export function assembleCourseFromDocs(
  structure: StoredCourseStructure | null,
  lessonDocs: readonly StoredCourseLessonDoc[],
  fallbackCourse: Course
): Course {
  if (!structure || !Array.isArray(structure.chapters) || structure.chapters.length === 0) {
    return fallbackCourse;
  }

  const lessonMap = new Map<string, StoredCourseLessonDoc>();
  for (const doc of lessonDocs) {
    if (doc && typeof doc.id === 'string') {
      lessonMap.set(doc.id, doc);
    }
  }

  // Fallback map from default catalog if any referenced lesson doc hasn't been written yet
  for (const ch of fallbackCourse.chapters) {
    for (const u of ch.units) {
      for (const l of u.lessons) {
        if (!lessonMap.has(l.id)) {
          const { status: _status, ...rest } = l;
          void _status;
          lessonMap.set(l.id, { ...rest, courseId: COURSE_DOC_ID });
        }
      }
    }
  }

  let runningOrder = 1;
  const chapters: Chapter[] = [...structure.chapters]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((ch, chIdx) => {
      const units: Unit[] = [...(ch.units ?? [])]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((u, uIdx) => {
          const lessons: Lesson[] = [];
          for (const lid of u.lessonIds ?? []) {
            const doc = lessonMap.get(lid);
            if (!doc) continue;
            const { courseId: _cId, updatedBy: _uBy, ...lessonFields } = doc;
            void _cId;
            void _uBy;
            lessons.push({
              ...lessonFields,
              chapterId: ch.id,
              unitId: u.id,
              order: runningOrder++,
              learningObjectives: Array.isArray(lessonFields.learningObjectives)
                ? lessonFields.learningObjectives
                : [],
              questions: Array.isArray(lessonFields.questions) ? lessonFields.questions : [],
              status: 'locked',
            });
          }
          return {
            id: u.id,
            chapterId: ch.id,
            order: uIdx + 1,
            title: u.title,
            lessons,
          };
        });

      return {
        id: ch.id,
        courseId: fallbackCourse.id,
        order: chIdx + 1,
        kicker: ch.kicker,
        title: ch.title,
        subtitle: ch.subtitle,
        queryTag: ch.queryTag,
        units,
      };
    });

  return {
    id: fallbackCourse.id,
    slug: structure.slug || fallbackCourse.slug,
    title: structure.title || fallbackCourse.title,
    description: structure.description || fallbackCourse.description,
    chapters,
  };
}

export function moveLessonInCourse(
  course: Course,
  lessonId: string,
  direction: 'up' | 'down'
): Course {
  const flat: Array<{ chapterIdx: number; unitIdx: number; lessonIdx: number; lesson: Lesson }> = [];
  course.chapters.forEach((ch, chapterIdx) => {
    ch.units.forEach((u, unitIdx) => {
      u.lessons.forEach((lesson, lessonIdx) => {
        flat.push({ chapterIdx, unitIdx, lessonIdx, lesson });
      });
    });
  });

  const pos = flat.findIndex((item) => item.lesson.id === lessonId);
  if (pos === -1) return course;

  const swapWith = direction === 'up' ? pos - 1 : pos + 1;
  if (swapWith < 0 || swapWith >= flat.length) return course;

  const cloned: Course = structuredClone(course);
  const a = flat[pos];
  const b = flat[swapWith];

  const lessonA = cloned.chapters[a.chapterIdx].units[a.unitIdx].lessons[a.lessonIdx];
  const lessonB = cloned.chapters[b.chapterIdx].units[b.unitIdx].lessons[b.lessonIdx];

  cloned.chapters[a.chapterIdx].units[a.unitIdx].lessons[a.lessonIdx] = {
    ...lessonB,
    chapterId: cloned.chapters[a.chapterIdx].id,
    unitId: cloned.chapters[a.chapterIdx].units[a.unitIdx].id,
  };
  cloned.chapters[b.chapterIdx].units[b.unitIdx].lessons[b.lessonIdx] = {
    ...lessonA,
    chapterId: cloned.chapters[b.chapterIdx].id,
    unitId: cloned.chapters[b.chapterIdx].units[b.unitIdx].id,
  };

  return recalculateOrders(cloned);
}

export function moveChapterInCourse(
  course: Course,
  chapterId: string,
  direction: 'up' | 'down'
): Course {
  const idx = course.chapters.findIndex((c) => c.id === chapterId);
  if (idx === -1) return course;
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= course.chapters.length) return course;

  const cloned: Course = structuredClone(course);
  const [moved] = cloned.chapters.splice(idx, 1);
  cloned.chapters.splice(target, 0, moved);
  return recalculateOrders(cloned);
}

export function upsertLessonInCourse(course: Course, nextLesson: Lesson): Course {
  const cloned: Course = structuredClone(course);
  let targetChapter = cloned.chapters.find((c) => c.id === nextLesson.chapterId);
  if (!targetChapter) {
    targetChapter = cloned.chapters[0];
    if (!targetChapter) return cloned;
  }

  let targetUnit = targetChapter.units.find((u) => u.id === nextLesson.unitId);
  if (!targetUnit) {
    targetUnit = targetChapter.units[0];
    if (!targetUnit) {
      targetUnit = {
        id: `unit-${targetChapter.id}-1`,
        chapterId: targetChapter.id,
        order: 1,
        title: 'Unidade Principal',
        lessons: [],
      };
      targetChapter.units.push(targetUnit);
    }
  }

  let replacedInSameUnit = false;
  for (const ch of cloned.chapters) {
    for (const u of ch.units) {
      const idx = u.lessons.findIndex((l) => l.id === nextLesson.id);
      if (idx !== -1) {
        if (u.id === targetUnit.id && ch.id === targetChapter.id) {
          u.lessons[idx] = {
            ...nextLesson,
            chapterId: targetChapter.id,
            unitId: targetUnit.id,
          };
          replacedInSameUnit = true;
        } else {
          u.lessons.splice(idx, 1);
        }
      }
    }
  }

  if (!replacedInSameUnit) {
    targetUnit.lessons.push({
      ...nextLesson,
      chapterId: targetChapter.id,
      unitId: targetUnit.id,
    });
  }

  return recalculateOrders(cloned);
}

export function removeLessonFromCourse(course: Course, lessonId: string): Course {
  const cloned: Course = structuredClone(course);
  for (const ch of cloned.chapters) {
    for (const u of ch.units) {
      u.lessons = u.lessons.filter((l) => l.id !== lessonId);
    }
  }
  return recalculateOrders(cloned);
}

export function createEmptyLessonTemplate(params: {
  chapterId: string;
  unitId: string;
  existingIds: ReadonlySet<string>;
  order: number;
  title?: string;
}): Lesson {
  const title = params.title?.trim() || 'Nova Lição de Prolog';
  const id = slugifyCmsId('l', title, params.existingIds);
  return {
    id,
    chapterId: params.chapterId,
    unitId: params.unitId,
    order: params.order,
    title,
    shortLabel: title.slice(0, 24),
    description: 'Explora novos predicados e consultas lógicas passo a passo.',
    codePreview: 'facto(prolog).\n?- facto(prolog).',
    xpReward: 30,
    kind: 'lesson',
    estimatedMinutes: 4,
    offset: 'center',
    learningObjectives: [
      'Compreender a estrutura da regra declarativa',
      'Testar consultas e respostas em Prolog',
    ],
    questions: [createDefaultQuestion('multiple_choice', `${id}-q1`)],
    status: 'locked',
  };
}

export function createDefaultQuestion(type: Question['type'], customId?: string): Question {
  const id = customId ?? `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  switch (type) {
    case 'concept_lesson':
      return {
        id,
        type: 'concept_lesson',
        prompt: 'Novo conceito Prolog',
        description: 'Explicação clara de como o Prolog avalia este conceito.',
        highlightToken: 'conceito',
        fileName: 'CONCEITO.PL',
        languageLabel: 'Prolog',
        codeSnippet: 'exemplo(valor).\n?- exemplo(X).\nX = valor.',
        steps: [
          { title: '1. Regra', body: 'Define o predicado com letras minúsculas.' },
          { title: '2. Consulta', body: 'Usa uma variável em maiúscula para unificar.' },
        ],
        conceptTag: 'Conceito',
        explanation: 'As variáveis em Prolog começam sempre por letra maiúscula.',
      };
    case 'multiple_choice':
      return {
        id,
        type: 'multiple_choice',
        prompt: 'Qual das opções está correta em Prolog?',
        options: [
          { id: 'a', label: 'Primeira opção' },
          { id: 'b', label: 'Segunda opção correta' },
          { id: 'c', label: 'Terceira opção' },
        ],
        correctOptionId: 'b',
        hint: 'Relembra a sintaxe de átomos e variáveis.',
        conceptTag: 'Sintaxe',
        explanation: 'Explicação apresentada após a resposta do aluno.',
      };
    case 'true_false':
      return {
        id,
        type: 'true_false',
        prompt: 'Avalia a afirmação seguinte:',
        statement: 'Em Prolog, átomos começam sempre por letra minúscula.',
        correctValue: true,
        hint: 'Maiúsculas representam variáveis livres.',
        conceptTag: 'Átomos',
        explanation: 'Átomos iniciam com minúscula (ou entre aspas simples).',
      };
    case 'fill_blank':
      return {
        id,
        type: 'fill_blank',
        prompt: 'Completa a cláusula Prolog:',
        codeTemplate: 'gosta(ana, ___).',
        acceptedAnswers: ['prolog'],
        chips: ['prolog', 'Prolog', 'X'],
        hint: 'Escolhe o átomo em minúsculas.',
        conceptTag: 'Completar',
        explanation: 'O átomo prolog fecha o facto corretamente.',
      };
    case 'matching_pairs':
      return {
        id,
        type: 'matching_pairs',
        prompt: 'Associa cada elemento à sua descrição:',
        pairs: [
          { id: 'p1', left: 'Átomo', right: 'Começa por minúscula' },
          { id: 'p2', left: 'Variável', right: 'Começa por maiúscula' },
          { id: 'p3', left: 'Ponto (.)', right: 'Termina a cláusula' },
        ],
        hint: 'Relaciona cada termo com a regra sintática.',
        conceptTag: 'Associação',
        explanation: 'Distinguir átomos de variáveis é essencial em Prolog.',
      };
    case 'ordering':
      return {
        id,
        type: 'ordering',
        prompt: 'Ordena os blocos para construir a regra:',
        subtitle: 'Coloca na ordem lógica correta.',
        items: [
          { id: 'i1', label: 'pai(X, Y) :-' },
          { id: 'i2', label: 'progenitor(X, Y),' },
          { id: 'i3', label: 'homem(X).' },
        ],
        correctOrder: ['i1', 'i2', 'i3'],
        hint: 'A cabeça da regra vem sempre antes de :-.',
        conceptTag: 'Ordenação',
        explanation: 'Em Prolog lê-se: X é pai de Y se X for progenitor de Y e homem.',
      };
    case 'predict_output':
      return {
        id,
        type: 'predict_output',
        prompt: 'Qual será o resultado da consulta?',
        fileName: 'CONSULTA.PL',
        codeSnippet: 'cor(ceu, azul).\n?- cor(ceu, C).',
        options: [
          { id: 'a', label: 'C = azul' },
          { id: 'b', label: 'false' },
          { id: 'c', label: 'C = ceu' },
        ],
        correctOptionId: 'a',
        hint: 'A variável C unifica com o segundo argumento.',
        conceptTag: 'Unificação',
        explanation: 'C recebe o átomo azul por correspondência posicional.',
      };
    case 'write_code':
      return {
        id,
        type: 'write_code',
        prompt: 'Escreve um facto simples em Prolog:',
        subtitle: 'Declara que lisboa é uma cidade.',
        fileName: 'EXERCICIO.PL',
        starterCode: 'cidade(',
        solutionExample: 'cidade(lisboa).',
        quickTokens: ['cidade', '(', 'lisboa', ')', '.'],
        tests: [
          { id: 't1', label: 'Usa o predicado cidade/1', mustIncludeAll: ['cidade(', 'lisboa', '.'] },
        ],
        hint: 'Termina sempre com ponto final.',
        conceptTag: 'Código',
        explanation: 'O facto cidade(lisboa). adiciona lisboa à base de conhecimento.',
      };
    case 'fix_code':
      return {
        id,
        type: 'fix_code',
        prompt: 'Corrige o erro de sintaxe neste código Prolog:',
        fileName: 'BUG.PL',
        buggyCode: 'Gato(tom).',
        errorLine: 1,
        bugHint: 'Predicados em Prolog nunca começam por letra maiúscula.',
        solutionExample: 'gato(tom).',
        quickTokens: ['gato', '(', 'tom', ')', '.'],
        tests: [{ id: 't1', label: 'Predicado em minúscula', mustIncludeAll: ['gato(', 'tom', '.'] }],
        conceptTag: 'Depuração',
        explanation: 'Alterar Gato para gato transforma o termo num predicado válido.',
      };
    case 'justify_answer':
      return {
        id,
        type: 'justify_answer',
        prompt: 'Explica por que razão X unifica com 42 em X = 42.',
        placeholder: 'Escreve a tua justificação...',
        requiredKeywords: ['variavel', 'unifica'],
        strengthMessage: 'Excelente explicação lógica!',
        improveMessage: 'Menciona como a variável livre X assume o valor 42.',
        conceptTag: 'Justificação',
        explanation: 'Uma variável não instanciada unifica com qualquer termo.',
      };
  }
}
