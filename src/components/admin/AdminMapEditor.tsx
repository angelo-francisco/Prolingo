import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Crown,
  Edit3,
  FolderPlus,
  Layers,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  moveChapterInCourse,
  moveLessonInCourse,
  recalculateOrders,
  slugifyCmsId,
} from '@/src/lib/cms/courseCms';
import type { Chapter, Course, Lesson, LessonNodeKind, Unit } from '@/src/types/domain';

interface AdminMapEditorProps {
  course: Course;
  dirty: boolean;
  saving: boolean;
  onChangeCourse: (next: Course) => void;
  onSaveStructure: () => Promise<void>;
  onSelectLesson: (lessonId: string) => void;
  onCreateLesson: (chapterId: string, unitId: string) => void;
  onDeleteLesson: (lessonId: string) => Promise<void>;
  onResetCourse: () => Promise<void>;
}

const NODE_KIND_LABELS: Record<LessonNodeKind, string> = {
  lesson: 'Lição',
  special: 'Bónus ★',
  boss: 'Chefe 🏆',
};

const OFFSET_LABELS: Record<Lesson['offset'], string> = {
  left: 'Esq',
  center: 'Centro',
  right: 'Dir',
};

export function AdminMapEditor({
  course,
  dirty,
  saving,
  onChangeCourse,
  onSaveStructure,
  onSelectLesson,
  onCreateLesson,
  onDeleteLesson,
  onResetCourse,
}: AdminMapEditorProps) {
  const [confirmDeleteLessonId, setConfirmDeleteLessonId] = useState<string | null>(null);
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const allLessonsFlat = course.chapters.flatMap((c) => c.units.flatMap((u) => u.lessons));
  const totalLessons = allLessonsFlat.length;

  function updateCourseField<K extends 'title' | 'slug' | 'description'>(key: K, value: Course[K]) {
    onChangeCourse({ ...course, [key]: value });
  }

  function updateChapterField(
    chapterId: string,
    patch: Partial<Pick<Chapter, 'kicker' | 'title' | 'subtitle' | 'queryTag'>>
  ) {
    onChangeCourse({
      ...course,
      chapters: course.chapters.map((ch) => (ch.id === chapterId ? { ...ch, ...patch } : ch)),
    });
  }

  function handleAddChapter() {
    const existingIds = new Set(course.chapters.map((c) => c.id));
    const nextNum = course.chapters.length + 1;
    const chId = slugifyCmsId('cap', `capitulo-${nextNum}`, existingIds);
    const existingUnitIds = new Set(course.chapters.flatMap((c) => c.units.map((u) => u.id)));
    const unitId = slugifyCmsId('u', `${chId}-principal`, existingUnitIds);

    const newChapter: Chapter = {
      id: chId,
      courseId: course.id,
      order: nextNum,
      kicker: `CAPÍTULO ${nextNum}`,
      title: `Novo Capítulo ${nextNum}`,
      subtitle: 'Descreve o foco lógico e os novos predicados deste capítulo.',
      queryTag: `?- cap_${nextNum}(X).`,
      units: [
        {
          id: unitId,
          chapterId: chId,
          order: 1,
          title: 'Unidade Principal',
          lessons: [],
        },
      ],
    };

    onChangeCourse(
      recalculateOrders({
        ...course,
        chapters: [...course.chapters, newChapter],
      })
    );
  }

  function handleDeleteChapter(chapterId: string) {
    if (course.chapters.length <= 1) return;
    setConfirmDeleteChapterId(null);
    onChangeCourse(
      recalculateOrders({
        ...course,
        chapters: course.chapters.filter((ch) => ch.id !== chapterId),
      })
    );
  }

  function handleAddUnit(chapterId: string) {
    const existingUnitIds = new Set(course.chapters.flatMap((c) => c.units.map((u) => u.id)));
    const targetChapter = course.chapters.find((c) => c.id === chapterId);
    const nextOrder = (targetChapter?.units.length ?? 0) + 1;
    const unitId = slugifyCmsId('u', `${chapterId}-${nextOrder}`, existingUnitIds);

    const nextUnit: Unit = {
      id: unitId,
      chapterId,
      order: nextOrder,
      title: `Unidade ${nextOrder}`,
      lessons: [],
    };

    onChangeCourse(
      recalculateOrders({
        ...course,
        chapters: course.chapters.map((ch) =>
          ch.id === chapterId ? { ...ch, units: [...ch.units, nextUnit] } : ch
        ),
      })
    );
  }

  function updateUnitTitle(chapterId: string, unitId: string, title: string) {
    onChangeCourse({
      ...course,
      chapters: course.chapters.map((ch) =>
        ch.id === chapterId
          ? {
              ...ch,
              units: ch.units.map((u) => (u.id === unitId ? { ...u, title } : u)),
            }
          : ch
      ),
    });
  }

  function updateLessonInline(
    lessonId: string,
    patch: Partial<Pick<Lesson, 'offset' | 'kind' | 'xpReward' | 'shortLabel'>>
  ) {
    onChangeCourse({
      ...course,
      chapters: course.chapters.map((ch) => ({
        ...ch,
        units: ch.units.map((u) => ({
          ...u,
          lessons: u.lessons.map((l) => (l.id === lessonId ? { ...l, ...patch } : l)),
        })),
      })),
    });
  }

  return (
    <div className="space-y-6">
      {/* Action Toolbar */}
      <div className="bg-surface border border-border-hairline rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg font-bold text-ink">Estrutura & Mapa do Curso</h2>
              {dirty && (
                <span className="px-2 py-0.5 rounded-md bg-warning/15 text-warning text-[11px] font-extrabold uppercase tracking-wider">
                  Por guardar
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-muted tabular-nums">
              {course.chapters.length} capítulos · {totalLessons} lições e nós no mapa
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleAddChapter}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-border-hairline bg-surface hover:bg-surface-subtle text-xs font-bold text-ink transition-colors"
          >
            <FolderPlus className="w-4 h-4 text-primary" />
            <span>Novo Capítulo</span>
          </button>

          {confirmReset ? (
            <div className="inline-flex items-center gap-1.5 bg-error-soft border border-error/30 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px] font-bold text-error">Repor original?</span>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setConfirmReset(false);
                  void onResetCourse();
                }}
                className="px-2 py-1 rounded-lg bg-error text-white text-[11px] font-bold"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 rounded-lg bg-surface text-ink text-[11px] font-bold"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-border-hairline bg-surface hover:bg-surface-subtle text-xs font-bold text-muted hover:text-ink transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Repor Padrão</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => void onSaveStructure()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-xs font-display font-bold transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'A guardar...' : 'Guardar Mapa no Firestore'}</span>
          </button>
        </div>
      </div>

      {/* Course Metadata Strip */}
      <section className="bg-surface border border-border-hairline rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label
            htmlFor="cms-course-title"
            className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1.5"
          >
            Título do Curso
          </label>
          <input
            id="cms-course-title"
            type="text"
            value={course.title}
            onChange={(e) => updateCourseField('title', e.target.value)}
            className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label
            htmlFor="cms-course-slug"
            className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1.5"
          >
            Slug
          </label>
          <input
            id="cms-course-slug"
            type="text"
            value={course.slug}
            onChange={(e) => updateCourseField('slug', e.target.value)}
            className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 font-code text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label
            htmlFor="cms-course-desc"
            className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1.5"
          >
            Descrição Curta
          </label>
          <input
            id="cms-course-desc"
            type="text"
            value={course.description}
            onChange={(e) => updateCourseField('description', e.target.value)}
            className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </section>

      {/* Main Split: Chapters/Lessons Editor + Live Winding Map Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Chapters, Units & Lesson Rows */}
        <div className="xl:col-span-8 space-y-5">
          {course.chapters.map((chapter, chIdx) => (
            <section
              key={chapter.id}
              className="bg-surface border border-border-hairline rounded-2xl overflow-hidden"
            >
              {/* Chapter Header & Controls */}
              <div className="p-4 sm:p-5 border-b border-border-hairline bg-surface-subtle/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-primary-soft text-primary font-code text-[11px] font-extrabold tabular-nums">
                      CAP {chIdx + 1}
                    </span>
                    <span className="font-code text-xs text-muted">{chapter.id}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={chIdx === 0 || saving}
                      onClick={() => onChangeCourse(moveChapterInCourse(course, chapter.id, 'up'))}
                      aria-label={`Mover capítulo ${chapter.title} para cima`}
                      className="p-1.5 rounded-lg border border-border-hairline bg-surface text-ink hover:bg-surface-subtle disabled:opacity-40"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={chIdx === course.chapters.length - 1 || saving}
                      onClick={() => onChangeCourse(moveChapterInCourse(course, chapter.id, 'down'))}
                      aria-label={`Mover capítulo ${chapter.title} para baixo`}
                      className="p-1.5 rounded-lg border border-border-hairline bg-surface text-ink hover:bg-surface-subtle disabled:opacity-40"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddUnit(chapter.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border-hairline bg-surface text-[11px] font-bold text-ink hover:bg-surface-subtle"
                    >
                      <Layers className="w-3.5 h-3.5 text-primary" />
                      <span>+ Unidade</span>
                    </button>
                    {course.chapters.length > 1 &&
                      (confirmDeleteChapterId === chapter.id ? (
                        <div className="inline-flex items-center gap-1 bg-error-soft rounded-lg px-2 py-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteChapter(chapter.id)}
                            className="text-[11px] font-bold text-error hover:underline"
                          >
                            Apagar cap?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteChapterId(null)}
                            className="text-[11px] font-bold text-muted"
                          >
                            Não
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteChapterId(chapter.id)}
                          aria-label={`Eliminar capítulo ${chapter.title}`}
                          className="p-1.5 rounded-lg border border-border-hairline bg-surface text-muted hover:text-error"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={chapter.kicker}
                    onChange={(e) => updateChapterField(chapter.id, { kicker: e.target.value })}
                    placeholder="Kicker (ex: CAPÍTULO 1)"
                    aria-label="Kicker do capítulo"
                    className="h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-bold text-ink"
                  />
                  <input
                    type="text"
                    value={chapter.title}
                    onChange={(e) => updateChapterField(chapter.id, { title: e.target.value })}
                    placeholder="Título do capítulo"
                    aria-label="Título do capítulo"
                    className="h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-bold text-ink"
                  />
                  <input
                    type="text"
                    value={chapter.queryTag}
                    onChange={(e) => updateChapterField(chapter.id, { queryTag: e.target.value })}
                    placeholder="Tag Prolog (ex: ?- factos(X).)"
                    aria-label="Tag Prolog do capítulo"
                    className="h-9 rounded-xl border border-border-hairline bg-ground px-3 font-code text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={chapter.subtitle}
                    onChange={(e) => updateChapterField(chapter.id, { subtitle: e.target.value })}
                    placeholder="Subtítulo do capítulo"
                    aria-label="Subtítulo do capítulo"
                    className="h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs text-ink"
                  />
                </div>
              </div>

              {/* Units & Lesson Rows */}
              <div className="divide-y divide-border-hairline">
                {chapter.units.map((unit) => (
                  <div key={unit.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                          Unidade
                        </span>
                        <input
                          type="text"
                          value={unit.title}
                          onChange={(e) => updateUnitTitle(chapter.id, unit.id, e.target.value)}
                          aria-label={`Título da unidade ${unit.title}`}
                          className="h-8 flex-1 max-w-xs rounded-lg border border-border-hairline bg-ground px-2.5 text-xs font-bold text-ink"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => onCreateLesson(chapter.id, unit.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary-soft hover:bg-primary/15 text-primary text-xs font-bold transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Lição</span>
                      </button>
                    </div>

                    {unit.lessons.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border-hairline py-4 px-3 text-center text-xs font-medium text-muted">
                        Esta unidade ainda não tem lições. Clica em &ldquo;Adicionar Lição&rdquo;.
                      </div>
                    ) : (
                      <div className="divide-y divide-border-hairline border border-border-hairline rounded-xl overflow-hidden">
                        {unit.lessons.map((lesson) => {
                          const globalIdx = allLessonsFlat.findIndex((x) => x.id === lesson.id);
                          const isFirst = globalIdx === 0;
                          const isLast = globalIdx === allLessonsFlat.length - 1;

                          return (
                            <div
                              key={lesson.id}
                              className="bg-ground/50 hover:bg-surface-subtle/50 px-3 py-2.5 flex flex-wrap items-center gap-2.5 transition-colors"
                            >
                              <span className="w-6 text-center font-code text-xs font-bold text-muted tabular-nums">
                                {lesson.order}
                              </span>

                              {/* Reorder Buttons */}
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isFirst || saving}
                                  onClick={() =>
                                    onChangeCourse(moveLessonInCourse(course, lesson.id, 'up'))
                                  }
                                  aria-label={`Mover ${lesson.title} para cima`}
                                  className="p-1 rounded-lg border border-border-hairline bg-surface text-ink disabled:opacity-35 hover:bg-surface-subtle"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isLast || saving}
                                  onClick={() =>
                                    onChangeCourse(moveLessonInCourse(course, lesson.id, 'down'))
                                  }
                                  aria-label={`Mover ${lesson.title} para baixo`}
                                  className="p-1 rounded-lg border border-border-hairline bg-surface text-ink disabled:opacity-35 hover:bg-surface-subtle"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {/* Short Label & Full Title */}
                              <div className="flex-1 min-w-[170px] space-y-0.5">
                                <input
                                  type="text"
                                  value={lesson.shortLabel}
                                  onChange={(e) =>
                                    updateLessonInline(lesson.id, { shortLabel: e.target.value })
                                  }
                                  aria-label={`Etiqueta no mapa para ${lesson.title}`}
                                  className="w-full h-7 rounded-lg border border-border-hairline bg-surface px-2 text-xs font-bold text-ink"
                                />
                                <p className="text-[11px] font-medium text-muted truncate px-1">
                                  {lesson.title} · {lesson.questions.length} ex.
                                </p>
                              </div>

                              {/* Node Type Selector */}
                              <select
                                value={lesson.kind}
                                onChange={(e) =>
                                  updateLessonInline(lesson.id, {
                                    kind: e.target.value as LessonNodeKind,
                                  })
                                }
                                aria-label={`Tipo de nó para ${lesson.title}`}
                                className="h-8 rounded-lg border border-border-hairline bg-surface px-2 text-[11px] font-bold text-ink"
                              >
                                {(['lesson', 'special', 'boss'] as const).map((k) => (
                                  <option key={k} value={k}>
                                    {NODE_KIND_LABELS[k]}
                                  </option>
                                ))}
                              </select>

                              {/* Winding Path Offset */}
                              <div
                                role="group"
                                aria-label={`Posição horizontal de ${lesson.title}`}
                                className="inline-flex rounded-lg border border-border-hairline bg-surface p-0.5"
                              >
                                {(['left', 'center', 'right'] as const).map((pos) => (
                                  <button
                                    key={pos}
                                    type="button"
                                    onClick={() => updateLessonInline(lesson.id, { offset: pos })}
                                    className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition-colors ${
                                      lesson.offset === pos
                                        ? 'bg-primary text-white'
                                        : 'text-muted hover:text-ink'
                                    }`}
                                  >
                                    {OFFSET_LABELS[pos]}
                                  </button>
                                ))}
                              </div>

                              {/* XP Reward */}
                              <label className="inline-flex items-center gap-1 text-[11px] font-bold text-muted">
                                <input
                                  type="number"
                                  min={0}
                                  max={1000}
                                  value={lesson.xpReward}
                                  onChange={(e) =>
                                    updateLessonInline(lesson.id, {
                                      xpReward: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  aria-label={`XP de ${lesson.title}`}
                                  className="w-14 h-8 rounded-lg border border-border-hairline bg-surface px-2 text-xs font-bold text-ink text-right tabular-nums"
                                />
                                <span>XP</span>
                              </label>

                              {/* Edit & Delete Actions */}
                              <div className="flex items-center gap-1.5 ml-auto">
                                <button
                                  type="button"
                                  onClick={() => onSelectLesson(lesson.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-soft hover:bg-primary/20 text-primary text-[11px] font-bold transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Editar</span>
                                </button>

                                {confirmDeleteLessonId === lesson.id ? (
                                  <div className="inline-flex items-center gap-1 bg-error-soft px-2 py-1 rounded-lg">
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => {
                                        setConfirmDeleteLessonId(null);
                                        void onDeleteLesson(lesson.id);
                                      }}
                                      className="text-[11px] font-bold text-error hover:underline"
                                    >
                                      Apagar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteLessonId(null)}
                                      className="text-[11px] font-bold text-muted"
                                    >
                                      Não
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => setConfirmDeleteLessonId(lesson.id)}
                                    aria-label={`Eliminar lição ${lesson.title}`}
                                    className="p-1.5 rounded-lg border border-border-hairline bg-surface text-muted hover:text-error"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* Right: Live Winding Map Preview */}
        <aside className="xl:col-span-4 bg-surface border border-border-hairline rounded-2xl p-5 xl:sticky xl:top-6 space-y-4">
          <div className="flex items-center justify-between border-b border-border-hairline pb-3">
            <div>
              <h3 className="font-display text-sm font-bold text-ink">Pré-visualização do Mapa</h3>
              <p className="text-[11px] font-medium text-muted">
                Ziguezague e sequência reais dos nós
              </p>
            </div>
            <span className="font-code text-[11px] font-bold text-primary tabular-nums">
              {totalLessons} nós
            </span>
          </div>

          <div className="max-h-[540px] overflow-y-auto pr-1 space-y-4">
            {course.chapters.map((ch, idx) => (
              <div key={ch.id} className="space-y-3">
                <div className="rounded-xl bg-surface-subtle px-3 py-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-primary">
                    {ch.kicker || `Capítulo ${idx + 1}`}
                  </p>
                  <p className="text-xs font-bold text-ink truncate">{ch.title}</p>
                </div>

                <div className="space-y-2.5 py-1">
                  {ch.units.flatMap((u) =>
                    u.lessons.map((l) => {
                      const alignClass =
                        l.offset === 'left'
                          ? '-translate-x-10'
                          : l.offset === 'right'
                            ? 'translate-x-10'
                            : 'translate-x-0';

                      const NodeIcon =
                        l.kind === 'special' ? Sparkles : l.kind === 'boss' ? Crown : BookOpen;

                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => onSelectLesson(l.id)}
                          className={`w-full flex flex-col items-center group ${alignClass} transition-transform`}
                        >
                          <span
                            className={`w-10 h-10 rounded-full border-2 flex items-center justify-center transition-colors ${
                              l.kind === 'special'
                                ? 'bg-amber-50 border-amber-400 text-amber-600'
                                : l.kind === 'boss'
                                  ? 'bg-primary-soft border-primary text-primary'
                                  : 'bg-surface border-border-hairline text-ink group-hover:border-primary'
                            }`}
                          >
                            <NodeIcon className="w-4 h-4" />
                          </span>
                          <span className="mt-1 text-[11px] font-bold text-ink max-w-[130px] truncate group-hover:text-primary">
                            {l.order}. {l.shortLabel}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
