import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BookOpen,
  Brain,
  Bug,
  Check,
  CheckCircle2,
  GripVertical,
  Lightbulb,
  X,
} from 'lucide-react';
import {
  deterministicShuffle,
  type CodeTestResult,
  type QuestionAnswerInput,
  type QuestionEvaluation,
} from '@/src/engine/questionEngine';
import { PrologOwl } from '@/src/lib/prolog-owl';
import { playSound } from '@/src/lib/soundEffects';
import { CodeCard } from '@/src/components/lesson/CodeCard';
import type {
  MatchingPairsQuestion,
  OrderingQuestion,
  Question,
} from '@/src/types/domain';

export const MAX_MATCHING_ERRORS = 3;

export function renderPromptWithHighlight(prompt: string, highlightToken?: string) {
  if (!highlightToken || !prompt.includes(highlightToken)) {
    return prompt;
  }
  const parts = prompt.split(highlightToken);
  return (
    <>
      {parts.map((part, idx) => (
        <span key={idx}>
          {part}
          {idx < parts.length - 1 && (
            <code className="font-code text-[#C2410C] font-bold">{highlightToken}</code>
          )}
        </span>
      ))}
    </>
  );
}

export function getExerciseKicker(question: Question): string {
  switch (question.type) {
    case 'concept_lesson':
      return 'Novo conceito';
    case 'multiple_choice':
      return 'Escolha múltipla';
    case 'true_false':
      return 'Verdadeiro ou falso';
    case 'fill_blank':
      return 'Completar espaços';
    case 'matching_pairs':
      return 'Associar conceitos';
    case 'ordering':
      return 'Ordenar elementos';
    case 'predict_output':
      return 'Interpretar e prever';
    case 'write_code':
      return question.isFinalChallenge ? 'Desafio final' : 'Escrever código';
    case 'fix_code':
      return 'Corrigir código';
    case 'justify_answer':
      return 'Justificar resposta';
  }
}

export function getQuestionCtaLabel(question: Question): string {
  switch (question.type) {
    case 'concept_lesson':
      return 'Continuar';
    case 'matching_pairs':
      return 'Seleciona os pares para avançar';
    case 'ordering':
      return 'Verificar ordem';
    case 'predict_output':
      return 'Revelar execução';
    case 'fix_code':
      return 'Submeter correção';
    case 'justify_answer':
      return 'Submeter';
    case 'write_code':
      return question.isFinalChallenge ? 'Submeter desafio' : 'Submeter';
    default:
      return 'Verificar';
  }
}

export function summarizeQuestionAnswer(q: Question, ans: QuestionAnswerInput | null): string {
  if (!ans) return '';
  switch (ans.type) {
    case 'multiple_choice':
    case 'predict_output': {
      if (q.type === 'multiple_choice' || q.type === 'predict_output') {
        return q.options.find((o) => o.id === ans.optionId)?.label ?? ans.optionId;
      }
      return ans.optionId;
    }
    case 'true_false':
      return ans.value ? 'Verdadeiro' : 'Falso';
    case 'fill_blank':
      return ans.text;
    case 'write_code':
    case 'fix_code':
      return ans.code;
    case 'justify_answer':
      return ans.text;
    case 'ordering': {
      if (q.type === 'ordering') {
        const map = new Map(q.items.map((i) => [i.id, i.label]));
        return ans.order.map((id) => map.get(id) ?? id).join(' ');
      }
      return '';
    }
    case 'matching_pairs':
      return `${Object.keys(ans.matches).length} pares associados`;
    case 'concept_lesson':
      return 'Conceito lido';
  }
}

function MatchingPairsBoard({
  question,
  disabled,
  onComplete,
}: {
  question: MatchingPairsQuestion;
  disabled: boolean;
  onComplete: (outcome: {
    isCorrect: boolean;
    matches: Record<string, string>;
    wrongAttempts: number;
  }) => void;
}) {
  const [activeLeft, setActiveLeft] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<Record<string, string>>({});
  const [wrongFlash, setWrongFlash] = useState<{ leftId: string; rightId: string } | null>(null);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [lockedOut, setLockedOut] = useState(false);
  const flashTimerRef = useRef<number | null>(null);

  const shuffledRight = useMemo(
    () => deterministicShuffle(question.pairs, question.id),
    [question.pairs, question.id]
  );

  useEffect(() => {
    setActiveLeft(null);
    setMatchedPairs({});
    setWrongFlash(null);
    setWrongAttempts(0);
    setLockedOut(false);
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, [question.id]);

  const usedRightIds = new Set(Object.values(matchedPairs));
  const isBoardLocked = disabled || lockedOut || Boolean(wrongFlash);

  function handleSelectLeft(id: string) {
    if (isBoardLocked || matchedPairs[id]) return;
    setActiveLeft(activeLeft === id ? null : id);
  }

  function handleSelectRight(rightId: string) {
    if (isBoardLocked || !activeLeft || usedRightIds.has(rightId)) return;

    if (activeLeft === rightId) {
      const nextMatches = { ...matchedPairs, [activeLeft]: rightId };
      setMatchedPairs(nextMatches);
      setActiveLeft(null);
      if (Object.keys(nextMatches).length === question.pairs.length) {
        playSound('correct');
        setLockedOut(true);
        onComplete({ isCorrect: true, matches: nextMatches, wrongAttempts });
      } else {
        playSound('pair_match');
      }
      return;
    }

    playSound('wrong');
    const nextWrong = wrongAttempts + 1;
    setWrongAttempts(nextWrong);
    setWrongFlash({ leftId: activeLeft, rightId });

    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }

    if (nextWrong >= MAX_MATCHING_ERRORS) {
      setLockedOut(true);
      flashTimerRef.current = window.setTimeout(() => {
        setWrongFlash(null);
        setActiveLeft(null);
      }, 650);
      onComplete({ isCorrect: false, matches: matchedPairs, wrongAttempts: nextWrong });
      return;
    }

    flashTimerRef.current = window.setTimeout(() => {
      setWrongFlash(null);
      setActiveLeft(null);
    }, 650);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted">
          Toca num termo à esquerda e depois na definição correspondente à direita.
        </p>
        <span
          className={`text-xs font-extrabold tabular-nums ${
            wrongAttempts >= MAX_MATCHING_ERRORS
              ? 'text-error'
              : wrongAttempts > 0
              ? 'text-warning'
              : 'text-muted'
          }`}
        >
          Erros: {wrongAttempts} / {MAX_MATCHING_ERRORS}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2.5">
          {question.pairs.map((pair) => {
            const isMatched = Boolean(matchedPairs[pair.id]);
            const isFlashingWrong = wrongFlash?.leftId === pair.id;
            const isSelected = activeLeft === pair.id && !isFlashingWrong;
            return (
              <button
                key={pair.id}
                type="button"
                disabled={disabled || lockedOut || isMatched}
                onClick={() => handleSelectLeft(pair.id)}
                className={`card-interactive rounded-2xl px-4 py-4 text-left text-sm font-extrabold flex items-center justify-between gap-2 border-2 transition-colors ${
                  isFlashingWrong
                    ? 'bg-error-soft border-error text-error animate-shake'
                    : isMatched
                    ? 'bg-success-soft border-success text-success animate-chip-pop'
                    : isSelected
                    ? 'bg-primary-soft border-[#C2410C] text-[#C2410C]'
                    : 'bg-surface border-transparent text-ink shadow-soft'
                }`}
              >
                <span>{pair.left}</span>
                {isMatched && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                {isFlashingWrong && <X className="w-4 h-4 shrink-0 stroke-[3]" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5">
          {shuffledRight.map((pair) => {
            const isMatched = usedRightIds.has(pair.id);
            const isFlashingWrong = wrongFlash?.rightId === pair.id;
            return (
              <button
                key={pair.id}
                type="button"
                disabled={disabled || lockedOut || isMatched || !activeLeft}
                onClick={() => handleSelectRight(pair.id)}
                className={`card-interactive rounded-2xl px-4 py-4 text-left text-xs sm:text-sm font-semibold border-2 flex items-center justify-between gap-2 transition-colors ${
                  isFlashingWrong
                    ? 'bg-error-soft border-error text-error animate-shake'
                    : isMatched
                    ? 'bg-success-soft/70 border-success text-ink animate-chip-pop'
                    : activeLeft
                    ? 'bg-surface border-[#C2410C]/30 text-ink shadow-soft'
                    : 'bg-surface border-transparent text-ink shadow-soft opacity-85'
                }`}
              >
                <span>{pair.right}</span>
                {isMatched && <CheckCircle2 className="w-4 h-4 text-success shrink-0" />}
                {isFlashingWrong && <X className="w-4 h-4 text-error shrink-0 stroke-[3]" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function OrderingBoard({
  question,
  order,
  disabled,
  onChange,
}: {
  question: OrderingQuestion;
  order: string[];
  disabled: boolean;
  onChange: (nextOrder: string[]) => void;
}) {
  const itemMap = useMemo(
    () => new Map(question.items.map((item) => [item.id, item])),
    [question.items]
  );

  function move(index: number, delta: number) {
    if (disabled) return;
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-3">
      {order.map((id, idx) => {
        const item = itemMap.get(id);
        if (!item) return null;
        return (
          <div
            key={id}
            className="bg-surface rounded-2xl shadow-soft px-4 py-4 flex items-center justify-between gap-3 animate-pop-in"
          >
            <div className="flex items-center gap-3 min-w-0">
              <GripVertical className="w-4 h-4 text-muted shrink-0" />
              <code className="font-code text-sm font-bold text-ink truncate">
                {item.label}
              </code>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Mover para cima"
                disabled={disabled || idx === 0}
                onClick={() => move(idx, -1)}
                className="w-9 h-9 rounded-full bg-surface-subtle hover:bg-primary-soft text-ink hover:text-primary flex items-center justify-center transition-all active:scale-90 disabled:opacity-30"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Mover para baixo"
                disabled={disabled || idx === order.length - 1}
                onClick={() => move(idx, 1)}
                className="w-9 h-9 rounded-full bg-surface-subtle hover:bg-primary-soft text-ink hover:text-primary flex items-center justify-center transition-all active:scale-90 disabled:opacity-30"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface QuestionExerciseViewProps {
  question: Question;
  draftAnswer: QuestionAnswerInput | null;
  evaluation: QuestionEvaluation | null;
  showHint: boolean;
  activeHint?: string;
  conceptStepIndex: number;
  liveTests: CodeTestResult[] | null;
  canCheck: boolean;
  onConceptStepChange: (nextIndex: number) => void;
  onUpdateAnswer: (next: QuestionAnswerInput) => void;
  onInsertToken: (token: string) => void;
  onRunTests?: () => void;
  onCheck: () => void;
  onMatchingComplete: (outcome: {
    isCorrect: boolean;
    matches: Record<string, string>;
    wrongAttempts: number;
  }) => void;
}

export function QuestionExerciseView({
  question,
  draftAnswer,
  evaluation,
  showHint,
  activeHint,
  conceptStepIndex,
  liveTests,
  canCheck,
  onConceptStepChange,
  onUpdateAnswer,
  onInsertToken,
  onRunTests,
  onCheck,
  onMatchingComplete,
}: QuestionExerciseViewProps) {
  const isWrong = Boolean(evaluation && !evaluation.isCorrect);

  return (
    <main
      key={question.id}
      className={`flex-1 w-full max-w-2xl mx-auto px-5 pt-3 pb-44 flex flex-col gap-5 animate-slide-in-right ${
        isWrong ? 'animate-shake' : ''
      }`}
    >
      {/* Final Challenge Banner OR Kicker */}
      {question.type === 'write_code' && question.isFinalChallenge ? (
        <div className="rounded-3xl bg-primary-soft px-4 py-3.5 flex items-center gap-3">
          <span className="w-10 h-10 rounded-full bg-[#C2410C] text-white flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2410C]">
              Desafio final
            </p>
            <p className="text-xs sm:text-sm font-semibold text-ink">
              Sem pistas automáticas — aplica tudo o que aprendeste
            </p>
          </div>
        </div>
      ) : question.type === 'concept_lesson' ? (
        <span className="self-start inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-3 py-1.5 rounded-full bg-primary-soft text-[#C2410C]">
          <BookOpen className="w-3.5 h-3.5" />
          {getExerciseKicker(question)}
        </span>
      ) : (
        <span className="text-xs font-extrabold uppercase tracking-wider text-[#C2410C]">
          {getExerciseKicker(question)}
        </span>
      )}

      {/* Heading */}
      <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink leading-tight text-balance">
        {renderPromptWithHighlight(
          question.prompt,
          'highlightToken' in question ? question.highlightToken : undefined
        )}
      </h1>

      {/* Optional subtitle */}
      {'subtitle' in question && question.subtitle && (
        <p className="text-sm font-medium text-muted -mt-2 leading-relaxed">
          {question.subtitle}
        </p>
      )}

      {/* Optional on-demand Hint card (from lightbulb button) */}
      {showHint && activeHint && !evaluation && (
        <div className="rounded-2xl bg-surface-butter px-4 py-3 flex items-start gap-2.5 text-butter-ink animate-pop-in">
          <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm font-semibold leading-snug">{activeHint}</p>
        </div>
      )}

      {/* SCREEN 1: Concept Lesson */}
      {question.type === 'concept_lesson' && (
        <div className="flex flex-col gap-5">
          <p className="text-base font-medium text-muted leading-relaxed -mt-2">
            {question.description}
          </p>
          <CodeCard
            fileName={question.fileName}
            badgeText={question.languageLabel}
            code={question.codeSnippet}
          />
          <div className="flex items-center justify-between pt-1">
            <h2 className="font-display text-lg font-bold text-ink">Passo a passo</h2>
            <span className="text-xs font-extrabold text-[#C2410C]">
              Passo {conceptStepIndex + 1} de {question.steps.length}
            </span>
          </div>
          <div className="bg-surface rounded-3xl shadow-soft p-5 flex flex-col gap-4 animate-pop-in">
            <div className="flex items-start gap-3">
              <PrologOwl
                state={
                  conceptStepIndex === question.steps.length - 1 ? 'happy' : 'investigate'
                }
                size={62}
                message=""
                showShadow={false}
                className="shrink-0"
              />
              <p className="text-sm text-ink leading-relaxed">
                <strong>{question.steps[conceptStepIndex].title}:</strong>{' '}
                {question.steps[conceptStepIndex].body}
              </p>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-border-hairline">
              <div className="flex items-center gap-1.5">
                {question.steps.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Ver passo ${i + 1}`}
                    onClick={() => onConceptStepChange(i)}
                    className={`h-2 rounded-full transition-all ${
                      i === conceptStepIndex ? 'w-5 bg-[#C2410C]' : 'w-2 bg-border-hairline'
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  onConceptStepChange((conceptStepIndex + 1) % question.steps.length)
                }
                className="text-xs font-extrabold text-ink bg-surface-subtle hover:bg-border-hairline px-3.5 py-1.5 rounded-full transition-colors"
              >
                Próximo passo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCREEN 2: Multiple Choice */}
      {question.type === 'multiple_choice' && (
        <div className="flex flex-col gap-3">
          {question.codeSnippet && (
            <div className="editor-dark rounded-2xl px-5 py-3.5 font-code text-sm mb-1">
              {question.codeSnippet}
            </div>
          )}
          {question.options.map((opt) => {
            const selected =
              draftAnswer?.type === 'multiple_choice' && draftAnswer.optionId === opt.id;
            const isCorrectOption = evaluation && opt.id === question.correctOptionId;
            const isWrongSelected = evaluation && !evaluation.isCorrect && selected;

            return (
              <button
                key={opt.id}
                type="button"
                disabled={Boolean(evaluation)}
                onClick={() => onUpdateAnswer({ type: 'multiple_choice', optionId: opt.id })}
                className={`card-interactive w-full rounded-2xl px-5 py-4 text-left text-sm sm:text-base font-semibold border-2 flex items-center justify-between gap-3 ${
                  isCorrectOption
                    ? 'bg-success-soft border-success text-success'
                    : isWrongSelected
                    ? 'bg-error-soft border-error text-error'
                    : selected
                    ? 'bg-primary-soft border-[#C2410C] text-[#9C340B]'
                    : 'bg-surface border-transparent text-ink shadow-soft'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all ${
                    isCorrectOption
                      ? 'bg-success text-white'
                      : isWrongSelected
                      ? 'bg-error text-white'
                      : selected
                      ? 'border-2 border-[#C2410C] bg-white'
                      : 'border-2 border-border-hairline'
                  }`}
                >
                  {isCorrectOption ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : isWrongSelected ? (
                    <X className="w-3.5 h-3.5 stroke-[3]" />
                  ) : selected ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#C2410C]" />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* SCREEN 3: True or False */}
      {question.type === 'true_false' && (
        <div className="flex flex-col gap-5">
          <div className="bg-surface rounded-3xl shadow-soft px-6 py-6 text-base font-medium text-ink leading-relaxed">
            «{question.statement ?? question.prompt}»
            {question.codeSnippet && (
              <code className="block mt-3 font-code text-sm bg-primary-soft text-[#C2410C] rounded-xl px-3 py-2 w-fit">
                {question.codeSnippet}
              </code>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { value: true, label: 'Verdadeiro' },
              { value: false, label: 'Falso' },
            ].map((choice) => {
              const selected =
                draftAnswer?.type === 'true_false' && draftAnswer.value === choice.value;
              return (
                <button
                  key={String(choice.value)}
                  type="button"
                  disabled={Boolean(evaluation)}
                  onClick={() => onUpdateAnswer({ type: 'true_false', value: choice.value })}
                  className={`card-interactive rounded-3xl py-8 px-4 flex flex-col items-center gap-3 border-2 ${
                    selected
                      ? 'bg-primary-soft border-[#C2410C] text-[#9C340B]'
                      : 'bg-surface border-transparent text-ink shadow-soft'
                  }`}
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center ${
                      choice.value
                        ? 'bg-success-soft text-success'
                        : 'bg-surface-subtle text-muted'
                    }`}
                  >
                    {choice.value ? (
                      <Check className="w-5 h-5 stroke-[3]" />
                    ) : (
                      <X className="w-5 h-5 stroke-[3]" />
                    )}
                  </span>
                  <span className="font-display text-base font-bold">{choice.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SCREEN 4: Fill in the blank */}
      {question.type === 'fill_blank' && (
        <div className="flex flex-col gap-5">
          <p className="text-sm font-medium text-muted -mt-2">
            {question.chips
              ? 'Toca numa ficha abaixo para preencher o espaço destacado.'
              : 'Escreve o símbolo ou termo em falta no espaço destacado.'}
          </p>
          <div className="bg-surface rounded-3xl shadow-soft px-6 py-7 font-code text-base sm:text-lg text-ink flex flex-wrap items-center gap-2">
            {question.codeTemplate.split('___').map((part, idx, arr) => (
              <span key={idx} className="inline-flex items-center gap-2">
                <span>{part}</span>
                {idx < arr.length - 1 &&
                  (question.chips ? (
                    <button
                      type="button"
                      disabled={Boolean(evaluation)}
                      onClick={() => onUpdateAnswer({ type: 'fill_blank', text: '' })}
                      className={`min-w-[76px] px-3 py-1.5 rounded-xl font-code text-sm font-bold border-2 transition-all ${
                        draftAnswer?.type === 'fill_blank' && draftAnswer.text
                          ? 'bg-primary-soft border-[#C2410C] text-[#C2410C] animate-chip-pop'
                          : 'bg-primary-soft/50 border-dashed border-[#C2410C] text-[#C2410C]'
                      }`}
                    >
                      {draftAnswer?.type === 'fill_blank' && draftAnswer.text
                        ? draftAnswer.text
                        : '___'}
                    </button>
                  ) : (
                    <input
                      type="text"
                      aria-label="Resposta em falta"
                      disabled={Boolean(evaluation)}
                      value={draftAnswer?.type === 'fill_blank' ? draftAnswer.text : ''}
                      onChange={(e) =>
                        onUpdateAnswer({ type: 'fill_blank', text: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && canCheck && !evaluation) onCheck();
                      }}
                      placeholder="..."
                      className="w-28 rounded-xl bg-ground border-2 border-[#C2410C]/40 px-3 py-1.5 text-center font-code text-sm font-semibold text-[#C2410C] focus:outline-none focus:border-[#C2410C]"
                    />
                  ))}
              </span>
            ))}
          </div>
          {question.chips && (
            <div className="flex flex-wrap gap-2.5">
              {question.chips.map((chip) => {
                const active =
                  draftAnswer?.type === 'fill_blank' && draftAnswer.text === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    disabled={Boolean(evaluation)}
                    onClick={() => onUpdateAnswer({ type: 'fill_blank', text: chip })}
                    className={`card-interactive font-code text-sm font-bold px-4 py-2.5 rounded-full border-2 ${
                      active
                        ? 'bg-primary-soft border-[#C2410C] text-[#C2410C] opacity-60'
                        : 'bg-surface border-transparent text-ink shadow-soft'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SCREEN 5: Matching Pairs */}
      {question.type === 'matching_pairs' && (
        <MatchingPairsBoard
          question={question}
          disabled={Boolean(evaluation)}
          onComplete={onMatchingComplete}
        />
      )}

      {/* SCREEN 6: Ordering */}
      {question.type === 'ordering' && (
        <OrderingBoard
          question={question}
          order={
            draftAnswer?.type === 'ordering'
              ? draftAnswer.order
              : question.items.map((i) => i.id)
          }
          disabled={Boolean(evaluation)}
          onChange={(order) => onUpdateAnswer({ type: 'ordering', order })}
        />
      )}

      {/* SCREEN 7: Predict Output */}
      {question.type === 'predict_output' && (
        <div className="flex flex-col gap-5">
          <CodeCard
            fileName={question.fileName}
            badgeText={
              question.highlightedLine
                ? `Linha ${question.highlightedLine} destacada`
                : undefined
            }
            code={question.codeSnippet}
            highlightedLine={question.highlightedLine}
          />
          <div className="grid grid-cols-3 gap-3">
            {question.options.map((opt) => {
              const selected =
                draftAnswer?.type === 'predict_output' && draftAnswer.optionId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={Boolean(evaluation)}
                  onClick={() => onUpdateAnswer({ type: 'predict_output', optionId: opt.id })}
                  className={`card-interactive rounded-2xl py-5 px-3 font-display text-lg font-bold border-2 ${
                    selected
                      ? 'bg-primary-soft border-[#C2410C] text-[#C2410C]'
                      : 'bg-surface border-transparent text-ink shadow-soft'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SCREEN 8 & 13: Write Code */}
      {question.type === 'write_code' && (
        <div className="flex flex-col gap-4">
          <CodeCard
            fileName={question.fileName}
            code={
              draftAnswer?.type === 'write_code' ? draftAnswer.code : question.starterCode
            }
            editable
            disabled={Boolean(evaluation)}
            onChange={(code) => onUpdateAnswer({ type: 'write_code', code })}
            onRun={onRunTests}
            quickTokens={question.quickTokens}
            onInsertToken={onInsertToken}
          />

          {!question.isFinalChallenge && (
            <div className="bg-surface rounded-3xl shadow-soft p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                  Testes automáticos
                </span>
                {liveTests && (
                  <span className="text-xs font-extrabold text-success">
                    {liveTests.filter((t) => t.passed).length}/{liveTests.length} aprovados
                  </span>
                )}
              </div>
              <div className="divide-y divide-border-hairline">
                {question.tests.map((test) => {
                  const res = liveTests?.find((t) => t.id === test.id);
                  return (
                    <div key={test.id} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="font-code text-xs sm:text-sm text-ink">{test.label}</span>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          res?.passed
                            ? 'bg-success-soft text-success'
                            : res && !res.passed
                            ? 'bg-error-soft text-error'
                            : 'border border-border-hairline'
                        }`}
                      >
                        {res?.passed && <Check className="w-3 h-3 stroke-[3]" />}
                        {res && !res.passed && <X className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SCREEN 9: Fix Code */}
      {question.type === 'fix_code' && (
        <div className="flex flex-col gap-4">
          <CodeCard
            fileName={question.fileName}
            badgeText="1 erro detetado"
            code={draftAnswer?.type === 'fix_code' ? draftAnswer.code : question.buggyCode}
            errorLine={question.errorLine}
            editable
            disabled={Boolean(evaluation)}
            onChange={(code) => onUpdateAnswer({ type: 'fix_code', code })}
            quickTokens={question.quickTokens}
            onInsertToken={onInsertToken}
          />
          <div className="rounded-3xl bg-surface-butter px-5 py-4 flex items-start gap-3 text-butter-ink">
            <Bug className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-extrabold">Erro na linha {question.errorLine}</p>
              <p className="text-xs sm:text-sm font-medium leading-relaxed">
                Corrige o problema diretamente no editor de código acima.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SCREEN 10: Justify Answer */}
      {question.type === 'justify_answer' && (
        <div className="flex flex-col gap-4">
          <div className="bg-surface rounded-3xl shadow-soft p-5 flex flex-col gap-2.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
              A tua explicação
            </span>
            <textarea
              rows={4}
              disabled={Boolean(evaluation)}
              value={draftAnswer?.type === 'justify_answer' ? draftAnswer.text : ''}
              onChange={(e) =>
                onUpdateAnswer({ type: 'justify_answer', text: e.target.value })
              }
              placeholder={
                question.placeholder ?? 'Escreve a tua justificação em poucas frases...'
              }
              className="w-full rounded-2xl bg-surface-subtle/70 px-4 py-3 text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-[#C2410C]/40 resize-none"
            />
          </div>

          {evaluation && evaluation.rubricScore !== undefined && (
            <div className="bg-surface rounded-3xl shadow-soft p-5 flex flex-col gap-3 animate-pop-in">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-ink">
                  <Brain className="w-4 h-4 text-[#C2410C]" />
                  {evaluation.rubricScore >= 80
                    ? 'Raciocínio excelente'
                    : 'Raciocínio parcialmente completo'}
                </span>
                <span className="text-xs font-extrabold text-[#C2410C] tabular-nums">
                  {evaluation.rubricScore}%
                </span>
              </div>
              <div className="rounded-2xl bg-success-soft px-4 py-3 text-xs sm:text-sm text-ink flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                <span>
                  <strong className="text-success">Bem conseguido:</strong>{' '}
                  {evaluation.strengthMessage}
                </span>
              </div>
              <div className="rounded-2xl bg-surface-butter px-4 py-3 text-xs sm:text-sm text-butter-ink flex items-start gap-2">
                <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Para melhorar:</strong> {evaluation.improveMessage}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
