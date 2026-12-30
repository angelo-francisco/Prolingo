import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { createDefaultQuestion, flattenCourseLessons } from '@/src/lib/cms/courseCms';
import type {
  Course,
  Lesson,
  LessonNodeKind,
  Question,
} from '@/src/types/domain';

interface AdminLessonEditorProps {
  course: Course;
  selectedLessonId: string | null;
  saving: boolean;
  onSelectLessonId: (lessonId: string) => void;
  onSaveLesson: (lesson: Lesson) => Promise<void>;
  onDeleteLesson: (lessonId: string) => Promise<void>;
  onCreateNewLesson: (chapterId: string, unitId: string) => void;
}

const QUESTION_TYPE_LABELS: Record<Question['type'], string> = {
  concept_lesson: 'Conceito guiado',
  multiple_choice: 'Escolha múltipla',
  true_false: 'Verdadeiro / Falso',
  fill_blank: 'Completar código',
  matching_pairs: 'Associar pares',
  ordering: 'Ordenar blocos',
  predict_output: 'Prever resultado',
  write_code: 'Escrever código',
  fix_code: 'Corrigir erro',
  justify_answer: 'Justificar resposta',
};

const ALL_QUESTION_TYPES = Object.keys(QUESTION_TYPE_LABELS) as Question['type'][];

function cleanSafeId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : fallback;
}

export function AdminLessonEditor({
  course,
  selectedLessonId,
  saving,
  onSelectLessonId,
  onSaveLesson,
  onDeleteLesson,
  onCreateNewLesson,
}: AdminLessonEditorProps) {
  const allLessons = useMemo(() => flattenCourseLessons(course), [course]);

  const sourceLesson = useMemo(() => {
    if (allLessons.length === 0) return null;
    return allLessons.find((l) => l.id === selectedLessonId) ?? allLessons[0];
  }, [allLessons, selectedLessonId]);

  const [draft, setDraft] = useState<Lesson | null>(() =>
    sourceLesson ? structuredClone(sourceLesson) : null
  );
  const [newQuestionType, setNewQuestionType] = useState<Question['type']>('multiple_choice');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setDraft(sourceLesson ? structuredClone(sourceLesson) : null);
  }, [sourceLesson]);

  if (!draft) {
    const firstChapter = course.chapters[0];
    const firstUnit = firstChapter?.units[0];
    return (
      <div className="bg-surface border border-border-hairline rounded-2xl p-8 text-center space-y-4">
        <BookOpen className="w-8 h-8 text-primary mx-auto" />
        <p className="text-sm font-bold text-ink">Nenhuma lição selecionada ou disponível.</p>
        {firstChapter && firstUnit && (
          <button
            type="button"
            onClick={() => onCreateNewLesson(firstChapter.id, firstUnit.id)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Primeira Lição</span>
          </button>
        )}
      </div>
    );
  }

  const activeChapter = course.chapters.find((c) => c.id === draft.chapterId) ?? course.chapters[0];

  function updateDraft(patch: Partial<Lesson>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function updateQuestion(index: number, nextQuestion: Question) {
    setDraft((prev) => {
      if (!prev) return prev;
      const copy = [...prev.questions];
      copy[index] = nextQuestion;
      return { ...prev, questions: copy };
    });
  }

  function moveQuestion(index: number, dir: 'up' | 'down') {
    setDraft((prev) => {
      if (!prev) return prev;
      const target = dir === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= prev.questions.length) return prev;
      const copy = [...prev.questions];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return { ...prev, questions: copy };
    });
  }

  function duplicateQuestion(index: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      const original = structuredClone(prev.questions[index]);
      original.id = cleanSafeId(`${original.id}_copy_${Date.now().toString(36)}`, `q_${Date.now()}`);
      const copy = [...prev.questions];
      copy.splice(index + 1, 0, original);
      return { ...prev, questions: copy };
    });
  }

  function removeQuestion(index: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        questions: prev.questions.filter((_, i) => i !== index),
      };
    });
  }

  function addQuestion(type: Question['type']) {
    setDraft((prev) => {
      if (!prev) return prev;
      const existingIds = new Set(prev.questions.map((q) => q.id));
      let nextIdx = prev.questions.length + 1;
      let qId = cleanSafeId(`${prev.id}-q${nextIdx}`, `q-${nextIdx}`);
      while (existingIds.has(qId)) {
        nextIdx += 1;
        qId = cleanSafeId(`${prev.id}-q${nextIdx}`, `q-${nextIdx}`);
      }
      const created = createDefaultQuestion(type, qId);
      return {
        ...prev,
        questions: [...prev.questions, created],
      };
    });
  }

  return (
    <div className="space-y-6">
      {/* Top Lesson Selector & Save Bar */}
      <div className="bg-surface border border-border-hairline rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <label htmlFor="cms-lesson-picker" className="text-xs font-extrabold uppercase tracking-wider text-muted">
            Lição:
          </label>
          <select
            id="cms-lesson-picker"
            value={draft.id}
            onChange={(e) => onSelectLessonId(e.target.value)}
            className="h-10 flex-1 max-w-md rounded-xl border border-border-hairline bg-ground px-3 text-sm font-bold text-ink"
          >
            {course.chapters.map((ch) => (
              <optgroup key={ch.id} label={`${ch.kicker} — ${ch.title}`}>
                {ch.units.flatMap((u) =>
                  u.lessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.order}. {l.title} ({l.questions.length} ex.)
                    </option>
                  ))
                )}
              </optgroup>
            ))}
          </select>
          <button
            type="button"
            disabled={saving}
            onClick={() => onCreateNewLesson(draft.chapterId, draft.unitId)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border-hairline bg-surface hover:bg-surface-subtle text-xs font-bold text-ink"
          >
            <Plus className="w-3.5 h-3.5 text-primary" />
            <span>Nova Lição</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          {confirmDelete ? (
            <div className="inline-flex items-center gap-1.5 bg-error-soft border border-error/30 rounded-xl px-3 py-1.5">
              <span className="text-xs font-bold text-error">Eliminar lição?</span>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setConfirmDelete(false);
                  void onDeleteLesson(draft.id);
                }}
                className="px-2.5 py-1 rounded-lg bg-error text-white text-xs font-bold"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1 rounded-lg bg-surface text-ink text-xs font-bold"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-border-hairline bg-surface hover:bg-error-soft text-xs font-bold text-muted hover:text-error transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>Eliminar</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => void onSaveLesson(draft)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-xs font-display font-bold transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'A guardar...' : 'Guardar Lição no Firestore'}</span>
          </button>
        </div>
      </div>

      {/* Lesson Metadata Card */}
      <section className="bg-surface border border-border-hairline rounded-2xl p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-border-hairline pb-3">
          <h3 className="font-display text-base font-bold text-ink">Metadados da Lição</h3>
          <span className="font-code text-xs text-muted">ID: {draft.id}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label
              htmlFor="lesson-title-input"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Título Completo
            </label>
            <input
              id="lesson-title-input"
              type="text"
              value={draft.title}
              onChange={(e) => updateDraft({ title: e.target.value })}
              className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-sm font-bold text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="lesson-shortlabel-input"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Etiqueta Curta (Mapa)
            </label>
            <input
              id="lesson-shortlabel-input"
              type="text"
              value={draft.shortLabel}
              onChange={(e) => updateDraft({ shortLabel: e.target.value })}
              className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-sm font-semibold text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="lesson-chapter-select"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Capítulo & Unidade
            </label>
            <select
              id="lesson-chapter-select"
              value={`${draft.chapterId}::${draft.unitId}`}
              onChange={(e) => {
                const [chId, uId] = e.target.value.split('::');
                updateDraft({ chapterId: chId, unitId: uId });
              }}
              className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-bold text-ink"
            >
              {course.chapters.map((ch) =>
                ch.units.map((u) => (
                  <option key={`${ch.id}::${u.id}`} value={`${ch.id}::${u.id}`}>
                    {ch.title} → {u.title}
                  </option>
                ))
              )}
            </select>
            {activeChapter && (
              <p className="text-[10px] text-muted mt-1 truncate">{activeChapter.kicker}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="lesson-kind-select"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Tipo de Nó
            </label>
            <select
              id="lesson-kind-select"
              value={draft.kind}
              onChange={(e) => updateDraft({ kind: e.target.value as LessonNodeKind })}
              className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-bold text-ink"
            >
              <option value="lesson">Lição Normal</option>
              <option value="special">Bónus ★ (Desbloqueia após anterior)</option>
              <option value="boss">Desafio Chefe 🏆</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="lesson-offset-select"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Posição no Mapa
            </label>
            <select
              id="lesson-offset-select"
              value={draft.offset}
              onChange={(e) => updateDraft({ offset: e.target.value as Lesson['offset'] })}
              className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-bold text-ink"
            >
              <option value="left">Esquerda</option>
              <option value="center">Centro</option>
              <option value="right">Direita</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="lesson-xp-input"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Recompensa XP
            </label>
            <input
              id="lesson-xp-input"
              type="number"
              min={0}
              max={1000}
              value={draft.xpReward}
              onChange={(e) => updateDraft({ xpReward: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-sm font-bold text-ink tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="lesson-minutes-input"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Duração Estimada (min)
            </label>
            <input
              id="lesson-minutes-input"
              type="number"
              min={1}
              max={180}
              value={draft.estimatedMinutes}
              onChange={(e) =>
                updateDraft({ estimatedMinutes: Math.max(1, Number(e.target.value) || 1) })
              }
              className="w-full h-10 rounded-xl border border-border-hairline bg-ground px-3 text-sm font-bold text-ink tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="lesson-description-input"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Descrição Pedagógica
            </label>
            <textarea
              id="lesson-description-input"
              rows={3}
              value={draft.description}
              onChange={(e) => updateDraft({ description: e.target.value })}
              className="w-full rounded-xl border border-border-hairline bg-ground p-3 text-sm text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="lesson-codepreview-input"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
            >
              Pré-visualização de Código Prolog (Popover do Mapa)
            </label>
            <textarea
              id="lesson-codepreview-input"
              rows={3}
              value={draft.codePreview}
              onChange={(e) => updateDraft({ codePreview: e.target.value })}
              className="w-full rounded-xl border border-border-hairline bg-ground p-3 font-code text-xs text-ink"
            />
          </div>
        </div>

        {/* Learning Objectives */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
              Objetivos de Aprendizagem
            </span>
            <button
              type="button"
              onClick={() =>
                updateDraft({
                  learningObjectives: [...(draft.learningObjectives ?? []), 'Novo objetivo'],
                })
              }
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar objetivo</span>
            </button>
          </div>
          <div className="space-y-2">
            {(draft.learningObjectives ?? []).map((obj, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={obj}
                  onChange={(e) => {
                    const copy = [...(draft.learningObjectives ?? [])];
                    copy[idx] = e.target.value;
                    updateDraft({ learningObjectives: copy });
                  }}
                  className="flex-1 h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-medium text-ink"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateDraft({
                      learningObjectives: (draft.learningObjectives ?? []).filter((_, i) => i !== idx),
                    })
                  }
                  aria-label="Remover objetivo"
                  className="p-2 rounded-lg border border-border-hairline bg-surface text-muted hover:text-error"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Exercises Builder */}
      <section className="space-y-4">
        <div className="bg-surface border border-border-hairline rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-ink">
              Conteúdo & Exercícios ({draft.questions.length})
            </h3>
            <p className="text-xs font-medium text-muted">
              {draft.kind === 'special'
                ? 'Nós bónus atribuem XP diretamente ao abrir, ou podem incluir perguntas opcionais.'
                : 'Reordena, edita ou adiciona novos exercícios interativos de Prolog.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={newQuestionType}
              onChange={(e) => setNewQuestionType(e.target.value as Question['type'])}
              aria-label="Tipo de exercício a adicionar"
              className="h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-bold text-ink"
            >
              {ALL_QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {QUESTION_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => addQuestion(newQuestionType)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-white text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar Exercício</span>
            </button>
          </div>
        </div>

        {draft.questions.map((question, qIdx) => (
          <QuestionEditorCard
            key={question.id}
            question={question}
            index={qIdx}
            total={draft.questions.length}
            onChange={(next) => updateQuestion(qIdx, next)}
            onMove={(dir) => moveQuestion(qIdx, dir)}
            onDuplicate={() => duplicateQuestion(qIdx)}
            onRemove={() => removeQuestion(qIdx)}
          />
        ))}
      </section>
    </div>
  );
}

interface QuestionEditorCardProps {
  question: Question;
  index: number;
  total: number;
  onChange: (next: Question) => void;
  onMove: (dir: 'up' | 'down') => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

function QuestionEditorCard({
  question,
  index,
  total,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}: QuestionEditorCardProps) {
  function changeType(nextType: Question['type']) {
    if (nextType === question.type) return;
    const fresh = createDefaultQuestion(nextType, question.id);
    onChange({
      ...fresh,
      prompt: question.prompt || fresh.prompt,
      explanation: question.explanation || fresh.explanation,
      conceptTag: question.conceptTag ?? fresh.conceptTag,
    });
  }

  return (
    <div className="bg-surface border border-border-hairline rounded-2xl p-5 space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-hairline">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg bg-primary-soft text-primary font-code text-xs font-extrabold tabular-nums flex items-center justify-center">
            {index + 1}
          </span>
          <select
            value={question.type}
            onChange={(e) => changeType(e.target.value as Question['type'])}
            aria-label={`Tipo da questão ${index + 1}`}
            className="h-8 rounded-lg border border-border-hairline bg-ground px-2.5 text-xs font-bold text-ink"
          >
            {ALL_QUESTION_TYPES.map((t) => (
              <option key={t} value={t}>
                {QUESTION_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <span className="font-code text-[11px] text-muted">{question.id}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove('up')}
            aria-label="Mover exercício para cima"
            className="p-1.5 rounded-lg border border-border-hairline bg-ground text-ink disabled:opacity-35"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove('down')}
            aria-label="Mover exercício para baixo"
            className="p-1.5 rounded-lg border border-border-hairline bg-ground text-ink disabled:opacity-35"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            aria-label="Duplicar exercício"
            className="p-1.5 rounded-lg border border-border-hairline bg-ground text-ink hover:bg-surface-subtle"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label="Remover exercício"
            className="p-1.5 rounded-lg border border-border-hairline bg-ground text-muted hover:text-error"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Common Prompt & Concept Tag */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-3">
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1">
            Enunciado / Pergunta
          </label>
          <input
            type="text"
            value={question.prompt}
            onChange={(e) => onChange({ ...question, prompt: e.target.value })}
            className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-sm font-semibold text-ink"
          />
        </div>
        <div>
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1">
            Etiqueta Conceito
          </label>
          <input
            type="text"
            value={question.conceptTag ?? ''}
            onChange={(e) => onChange({ ...question, conceptTag: e.target.value || undefined })}
            className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-medium text-ink"
          />
        </div>
      </div>

      {/* Type-Specific Fields */}
      {question.type === 'concept_lesson' && (
        <div className="space-y-3 border-t border-border-hairline pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={question.fileName}
              onChange={(e) => onChange({ ...question, fileName: e.target.value })}
              placeholder="Ficheiro (ex: FACTOS.PL)"
              className="h-9 rounded-xl border border-border-hairline bg-ground px-3 font-code text-xs text-ink"
            />
            <input
              type="text"
              value={question.languageLabel}
              onChange={(e) => onChange({ ...question, languageLabel: e.target.value })}
              placeholder="Linguagem (ex: Prolog)"
              className="h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs text-ink"
            />
            <input
              type="text"
              value={question.highlightToken ?? ''}
              onChange={(e) =>
                onChange({ ...question, highlightToken: e.target.value || undefined })
              }
              placeholder="Palavra destaque"
              className="h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs text-ink"
            />
          </div>
          <textarea
            rows={2}
            value={question.description}
            onChange={(e) => onChange({ ...question, description: e.target.value })}
            placeholder="Descrição introdutória do conceito"
            className="w-full rounded-xl border border-border-hairline bg-ground p-3 text-xs text-ink"
          />
          <textarea
            rows={3}
            value={question.codeSnippet}
            onChange={(e) => onChange({ ...question, codeSnippet: e.target.value })}
            placeholder="Exemplo de código Prolog"
            className="w-full rounded-xl border border-border-hairline bg-ground p-3 font-code text-xs text-ink"
          />
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-muted uppercase">Passos Explicativos</span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...question,
                    steps: [...question.steps, { title: 'Novo passo', body: 'Detalhes...' }],
                  })
                }
                className="text-xs font-bold text-primary hover:underline"
              >
                + Passo
              </button>
            </div>
            {question.steps.map((s, sIdx) => (
              <div key={sIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={s.title}
                  onChange={(e) => {
                    const copy = [...question.steps];
                    copy[sIdx] = { ...s, title: e.target.value };
                    onChange({ ...question, steps: copy });
                  }}
                  className="sm:col-span-4 h-8 rounded-lg border border-border-hairline bg-ground px-2.5 text-xs font-bold"
                />
                <input
                  type="text"
                  value={s.body}
                  onChange={(e) => {
                    const copy = [...question.steps];
                    copy[sIdx] = { ...s, body: e.target.value };
                    onChange({ ...question, steps: copy });
                  }}
                  className="sm:col-span-7 h-8 rounded-lg border border-border-hairline bg-ground px-2.5 text-xs"
                />
                <button
                  type="button"
                  disabled={question.steps.length <= 1}
                  onClick={() =>
                    onChange({
                      ...question,
                      steps: question.steps.filter((_, i) => i !== sIdx),
                    })
                  }
                  className="sm:col-span-1 p-1.5 rounded-lg border border-border-hairline bg-ground text-muted hover:text-error disabled:opacity-35"
                >
                  <Trash2 className="w-3.5 h-3.5 mx-auto" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {(question.type === 'multiple_choice' || question.type === 'predict_output') && (
        <div className="space-y-3 border-t border-border-hairline pt-3">
          {question.type === 'predict_output' ? (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                value={question.fileName}
                onChange={(e) => onChange({ ...question, fileName: e.target.value })}
                placeholder="Ficheiro (ex: QUERY.PL)"
                className="h-9 rounded-xl border border-border-hairline bg-ground px-3 font-code text-xs"
              />
              <textarea
                rows={2}
                value={question.codeSnippet}
                onChange={(e) => onChange({ ...question, codeSnippet: e.target.value })}
                placeholder="Código Prolog"
                className="sm:col-span-3 rounded-xl border border-border-hairline bg-ground p-2.5 font-code text-xs"
              />
            </div>
          ) : (
            <textarea
              rows={2}
              value={question.codeSnippet ?? ''}
              onChange={(e) =>
                onChange({ ...question, codeSnippet: e.target.value || undefined })
              }
              placeholder="Código opcional de apoio"
              className="w-full rounded-xl border border-border-hairline bg-ground p-2.5 font-code text-xs"
            />
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-muted uppercase">
                Opções (clica em Correta para definir a resposta certa)
              </span>
              <button
                type="button"
                disabled={question.options.length >= 6}
                onClick={() => {
                  const nextId = `opt${question.options.length + 1}`;
                  onChange({
                    ...question,
                    options: [...question.options, { id: nextId, label: 'Nova opção' }],
                  });
                }}
                className="text-xs font-bold text-primary hover:underline disabled:opacity-40"
              >
                + Opção
              </button>
            </div>
            {question.options.map((opt, optIdx) => {
              const isCorrect = question.correctOptionId === opt.id;
              return (
                <div key={opt.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onChange({ ...question, correctOptionId: opt.id })}
                    className={`px-2.5 h-8 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 border ${
                      isCorrect
                        ? 'bg-success text-white border-success'
                        : 'bg-ground text-muted border-border-hairline hover:text-ink'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                    <span>{isCorrect ? 'Correta' : 'Marcar'}</span>
                  </button>
                  <input
                    type="text"
                    value={opt.label}
                    onChange={(e) => {
                      const copy = [...question.options];
                      copy[optIdx] = { ...opt, label: e.target.value };
                      onChange({ ...question, options: copy });
                    }}
                    className="flex-1 h-8 rounded-lg border border-border-hairline bg-ground px-2.5 text-xs font-medium"
                  />
                  <button
                    type="button"
                    disabled={question.options.length <= 2}
                    onClick={() => {
                      const remaining = question.options.filter((_, i) => i !== optIdx);
                      onChange({
                        ...question,
                        options: remaining,
                        correctOptionId:
                          question.correctOptionId === opt.id
                            ? remaining[0].id
                            : question.correctOptionId,
                      });
                    }}
                    className="p-1.5 rounded-lg border border-border-hairline bg-ground text-muted hover:text-error disabled:opacity-35"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {question.type === 'true_false' && (
        <div className="space-y-3 border-t border-border-hairline pt-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                Afirmação
              </label>
              <input
                type="text"
                value={question.statement ?? ''}
                onChange={(e) =>
                  onChange({ ...question, statement: e.target.value || undefined })
                }
                className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-medium"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...question, correctValue: true })}
                className={`flex-1 h-9 rounded-xl text-xs font-bold border ${
                  question.correctValue
                    ? 'bg-success text-white border-success'
                    : 'bg-ground text-muted border-border-hairline'
                }`}
              >
                Verdadeiro
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...question, correctValue: false })}
                className={`flex-1 h-9 rounded-xl text-xs font-bold border ${
                  !question.correctValue
                    ? 'bg-error text-white border-error'
                    : 'bg-ground text-muted border-border-hairline'
                }`}
              >
                Falso
              </button>
            </div>
          </div>
          <textarea
            rows={2}
            value={question.codeSnippet ?? ''}
            onChange={(e) =>
              onChange({ ...question, codeSnippet: e.target.value || undefined })
            }
            placeholder="Código opcional"
            className="w-full rounded-xl border border-border-hairline bg-ground p-2.5 font-code text-xs"
          />
        </div>
      )}

      {question.type === 'fill_blank' && (
        <div className="space-y-3 border-t border-border-hairline pt-3">
          <div>
            <label className="block text-[11px] font-bold text-muted uppercase mb-1">
              Modelo de Código (usa ___ para a lacuna)
            </label>
            <textarea
              rows={2}
              value={question.codeTemplate}
              onChange={(e) => onChange({ ...question, codeTemplate: e.target.value })}
              className="w-full rounded-xl border border-border-hairline bg-ground p-2.5 font-code text-xs"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                Respostas Aceites (separadas por vírgula)
              </label>
              <input
                type="text"
                value={question.acceptedAnswers.join(', ')}
                onChange={(e) => {
                  const arr = e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  onChange({ ...question, acceptedAnswers: arr.length ? arr : ['prolog'] });
                }}
                className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 font-code text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                Chips de Sugestão (separados por vírgula)
              </label>
              <input
                type="text"
                value={(question.chips ?? []).join(', ')}
                onChange={(e) =>
                  onChange({
                    ...question,
                    chips: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 font-code text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {question.type === 'matching_pairs' && (
        <div className="space-y-2 border-t border-border-hairline pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted uppercase">Pares de Associação</span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...question,
                  pairs: [
                    ...question.pairs,
                    { id: `p${question.pairs.length + 1}`, left: 'Termo', right: 'Significado' },
                  ],
                })
              }
              className="text-xs font-bold text-primary hover:underline"
            >
              + Par
            </button>
          </div>
          {question.pairs.map((p, pIdx) => (
            <div key={p.id} className="grid grid-cols-11 gap-2 items-center">
              <input
                type="text"
                value={p.left}
                onChange={(e) => {
                  const copy = [...question.pairs];
                  copy[pIdx] = { ...p, left: e.target.value };
                  onChange({ ...question, pairs: copy });
                }}
                className="col-span-5 h-8 rounded-lg border border-border-hairline bg-ground px-2.5 text-xs"
              />
              <input
                type="text"
                value={p.right}
                onChange={(e) => {
                  const copy = [...question.pairs];
                  copy[pIdx] = { ...p, right: e.target.value };
                  onChange({ ...question, pairs: copy });
                }}
                className="col-span-5 h-8 rounded-lg border border-border-hairline bg-ground px-2.5 text-xs"
              />
              <button
                type="button"
                disabled={question.pairs.length <= 2}
                onClick={() =>
                  onChange({
                    ...question,
                    pairs: question.pairs.filter((_, i) => i !== pIdx),
                  })
                }
                className="col-span-1 p-1.5 rounded-lg border border-border-hairline bg-ground text-muted hover:text-error disabled:opacity-35"
              >
                <Trash2 className="w-3.5 h-3.5 mx-auto" />
              </button>
            </div>
          ))}
        </div>
      )}

      {question.type === 'ordering' && (
        <div className="space-y-2 border-t border-border-hairline pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted uppercase">
              Blocos (na ordem correta de cima para baixo)
            </span>
            <button
              type="button"
              onClick={() => {
                const nextId = `i${question.items.length + 1}`;
                const nextItems = [...question.items, { id: nextId, label: 'Novo bloco' }];
                onChange({
                  ...question,
                  items: nextItems,
                  correctOrder: nextItems.map((it) => it.id),
                });
              }}
              className="text-xs font-bold text-primary hover:underline"
            >
              + Bloco
            </button>
          </div>
          {question.items.map((item, iIdx) => (
            <div key={item.id} className="flex items-center gap-2">
              <span className="w-6 text-center font-code text-xs text-muted">{iIdx + 1}.</span>
              <input
                type="text"
                value={item.label}
                onChange={(e) => {
                  const copy = [...question.items];
                  copy[iIdx] = { ...item, label: e.target.value };
                  onChange({ ...question, items: copy });
                }}
                className="flex-1 h-8 rounded-lg border border-border-hairline bg-ground px-2.5 font-code text-xs"
              />
              <button
                type="button"
                disabled={question.items.length <= 2}
                onClick={() => {
                  const remaining = question.items.filter((_, i) => i !== iIdx);
                  onChange({
                    ...question,
                    items: remaining,
                    correctOrder: remaining.map((it) => it.id),
                  });
                }}
                className="p-1.5 rounded-lg border border-border-hairline bg-ground text-muted hover:text-error disabled:opacity-35"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {(question.type === 'write_code' || question.type === 'fix_code') && (
        <div className="space-y-3 border-t border-border-hairline pt-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={question.fileName}
              onChange={(e) => onChange({ ...question, fileName: e.target.value })}
              placeholder="Ficheiro (ex: CODIGO.PL)"
              className="h-9 rounded-xl border border-border-hairline bg-ground px-3 font-code text-xs"
            />
            <input
              type="text"
              value={question.quickTokens.join(' ')}
              onChange={(e) =>
                onChange({
                  ...question,
                  quickTokens: e.target.value
                    .split(/\s+/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Tokens rápidos (separados por espaço)"
              className="h-9 rounded-xl border border-border-hairline bg-ground px-3 font-code text-xs"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                {question.type === 'write_code' ? 'Código Inicial' : 'Código com Bug'}
              </label>
              <textarea
                rows={3}
                value={question.type === 'write_code' ? question.starterCode : question.buggyCode}
                onChange={(e) =>
                  question.type === 'write_code'
                    ? onChange({ ...question, starterCode: e.target.value })
                    : onChange({ ...question, buggyCode: e.target.value })
                }
                className="w-full rounded-xl border border-border-hairline bg-ground p-2.5 font-code text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                Solução Esperada (Exemplo)
              </label>
              <textarea
                rows={3}
                value={question.solutionExample}
                onChange={(e) => onChange({ ...question, solutionExample: e.target.value })}
                className="w-full rounded-xl border border-border-hairline bg-ground p-2.5 font-code text-xs"
              />
            </div>
          </div>

          {question.type === 'fix_code' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                  Linha do Erro
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={question.errorLine}
                  onChange={(e) =>
                    onChange({ ...question, errorLine: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs font-bold tabular-nums"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                  Dica do Bug
                </label>
                <input
                  type="text"
                  value={question.bugHint}
                  onChange={(e) => onChange({ ...question, bugHint: e.target.value })}
                  className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs"
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-muted uppercase">
                Testes Automáticos (tokens obrigatórios separados por vírgula)
              </span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...question,
                    tests: [
                      ...question.tests,
                      {
                        id: `t${question.tests.length + 1}`,
                        label: 'Novo teste',
                        mustIncludeAll: ['.'],
                      },
                    ],
                  })
                }
                className="text-xs font-bold text-primary hover:underline"
              >
                + Teste
              </button>
            </div>
            {question.tests.map((tc, tIdx) => (
              <div key={tc.id} className="grid grid-cols-11 gap-2 items-center">
                <input
                  type="text"
                  value={tc.label}
                  onChange={(e) => {
                    const copy = [...question.tests];
                    copy[tIdx] = { ...tc, label: e.target.value };
                    onChange({ ...question, tests: copy });
                  }}
                  placeholder="Descrição do teste"
                  className="col-span-5 h-8 rounded-lg border border-border-hairline bg-ground px-2.5 text-xs"
                />
                <input
                  type="text"
                  value={tc.mustIncludeAll.join(', ')}
                  onChange={(e) => {
                    const tokens = e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const copy = [...question.tests];
                    copy[tIdx] = { ...tc, mustIncludeAll: tokens.length ? tokens : ['.'] };
                    onChange({ ...question, tests: copy });
                  }}
                  placeholder="Tokens obrigatórios (ex: gato(, .)"
                  className="col-span-5 h-8 rounded-lg border border-border-hairline bg-ground px-2.5 font-code text-xs"
                />
                <button
                  type="button"
                  disabled={question.tests.length <= 1}
                  onClick={() =>
                    onChange({
                      ...question,
                      tests: question.tests.filter((_, i) => i !== tIdx),
                    })
                  }
                  className="col-span-1 p-1.5 rounded-lg border border-border-hairline bg-ground text-muted hover:text-error disabled:opacity-35"
                >
                  <Trash2 className="w-3.5 h-3.5 mx-auto" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {question.type === 'justify_answer' && (
        <div className="space-y-3 border-t border-border-hairline pt-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                Palavras-chave obrigatórias (separadas por vírgula)
              </label>
              <input
                type="text"
                value={question.requiredKeywords.join(', ')}
                onChange={(e) => {
                  const arr = e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  onChange({ ...question, requiredKeywords: arr.length ? arr : ['prolog'] });
                }}
                className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                Placeholder
              </label>
              <input
                type="text"
                value={question.placeholder ?? ''}
                onChange={(e) =>
                  onChange({ ...question, placeholder: e.target.value || undefined })
                }
                className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={question.strengthMessage}
              onChange={(e) => onChange({ ...question, strengthMessage: e.target.value })}
              placeholder="Mensagem quando forte"
              className="h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs"
            />
            <input
              type="text"
              value={question.improveMessage}
              onChange={(e) => onChange({ ...question, improveMessage: e.target.value })}
              placeholder="Mensagem quando incompleta"
              className="h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs"
            />
          </div>
        </div>
      )}

      {/* Common Hint & Explanation Footer */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-border-hairline">
        {'hint' in question && (
          <div>
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1">
              Dica (Hint)
            </label>
            <input
              type="text"
              value={question.hint ?? ''}
              onChange={(e) =>
                onChange({
                  ...question,
                  hint:
                    question.type === 'fill_blank'
                      ? e.target.value || 'Revê a sintaxe.'
                      : e.target.value || undefined,
                } as Question)
              }
              className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs"
            />
          </div>
        )}
        <div className={'hint' in question ? '' : 'md:col-span-2'}>
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1">
            Explicação Pós-Resposta
          </label>
          <input
            type="text"
            value={question.explanation}
            onChange={(e) => onChange({ ...question, explanation: e.target.value })}
            className="w-full h-9 rounded-xl border border-border-hairline bg-ground px-3 text-xs"
          />
        </div>
      </div>
    </div>
  );
}
