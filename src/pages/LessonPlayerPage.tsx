import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Award,
  BookOpen,
  Brain,
  Bug,
  Check,
  CheckCircle2,
  GripVertical,
  Lightbulb,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLesson, useSubmitLessonMutation } from '@/src/hooks/queries';
import { useLessonSessionStore } from '@/src/stores/lessonSessionStore';
import { useUiStore } from '@/src/stores/uiStore';
import {
  deterministicShuffle,
  evaluateQuestionAnswer,
  isAnswerReadyToSubmit,
  runCodeTests,
  type CodeTestResult,
  type QuestionAnswerInput,
} from '@/src/engine/questionEngine';
import { PrologOwl, getLessonIntroOwlState } from '@/src/lib/prolog-owl';
import { isSoundMuted, playSound, setSoundMuted } from '@/src/lib/soundEffects';
import { ErrorState, LoadingState } from '@/src/components/ui/States';
import { CodeCard } from '@/src/components/lesson/CodeCard';
import { FeedbackDrawer } from '@/src/components/lesson/FeedbackDrawer';
import { CompletionScreen } from '@/src/components/lesson/CompletionScreen';
import { ReviewScreen } from '@/src/components/lesson/ReviewScreen';
import { ROUTES } from '@/src/types/navigation';
import type {
  MatchingPairsQuestion,
  OrderingQuestion,
  Question,
  SubmitLessonResult,
} from '@/src/types/domain';

function renderPromptWithHighlight(prompt: string, highlightToken?: string) {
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

function getExerciseKicker(question: Question): string {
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

const MAX_MATCHING_ERRORS = 3;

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

export function LessonPlayerPage() {
  const { lessonId } = useParams();
  const navigate = useNavigate();
  const { data: lesson, isLoading, isError, refetch } = useLesson(lessonId);
  const submitMutation = useSubmitLessonMutation();
  const triggerConfetti = useUiStore((s) => s.triggerConfetti);
  const showToast = useUiStore((s) => s.showToast);

  const sessionLessonId = useLessonSessionStore((s) => s.lessonId);
  const currentIndex = useLessonSessionStore((s) => s.currentIndex);
  const draftAnswer = useLessonSessionStore((s) => s.draftAnswer);
  const evaluation = useLessonSessionStore((s) => s.evaluation);
  const reviewSnapshots = useLessonSessionStore((s) => s.reviewSnapshots);
  const startedAtMs = useLessonSessionStore((s) => s.startedAtMs);
  const startSession = useLessonSessionStore((s) => s.startSession);
  const resetTimer = useLessonSessionStore((s) => s.resetTimer);
  const setDraftAnswer = useLessonSessionStore((s) => s.setDraftAnswer);
  const recordEvaluation = useLessonSessionStore((s) => s.recordEvaluation);
  const retryCurrent = useLessonSessionStore((s) => s.retryCurrent);
  const advance = useLessonSessionStore((s) => s.advance);
  const reset = useLessonSessionStore((s) => s.reset);

  const [completedResult, setCompletedResult] = useState<SubmitLessonResult | null>(null);
  const [showIntro, setShowIntro] = useState(true);
  const [showReview, setShowReview] = useState(false);
  const [conceptStepIndex, setConceptStepIndex] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [hintUsedQuestionId, setHintUsedQuestionId] = useState<string | null>(null);
  const [liveTests, setLiveTests] = useState<CodeTestResult[] | null>(null);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());

  useEffect(() => {
    if (lesson && sessionLessonId !== lesson.id) {
      startSession(lesson.id);
      setShowIntro(true);
      setHintUsedQuestionId(null);
      setShowHint(false);
    }
  }, [lesson, sessionLessonId, startSession]);

  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);

  const questions = lesson?.questions ?? [];
  const totalQuestions = questions.length;
  const currentQuestion = questions[currentIndex];

  // Reset per-question ephemeral state and seed defaults for ordering/code questions
  useEffect(() => {
    setConceptStepIndex(0);
    setShowHint(false);
    setLiveTests(null);

    if (!currentQuestion) return;
    if (currentQuestion.type === 'ordering') {
      const shuffled = deterministicShuffle(
        currentQuestion.items.map((i) => i.id),
        `${currentQuestion.id}-seed`
      );
      setDraftAnswer({ type: 'ordering', order: shuffled });
    } else if (currentQuestion.type === 'write_code') {
      setDraftAnswer({ type: 'write_code', code: currentQuestion.starterCode });
    } else if (currentQuestion.type === 'fix_code') {
      setDraftAnswer({ type: 'fix_code', code: currentQuestion.buggyCode });
    }
  }, [currentIndex, currentQuestion, setDraftAnswer]);

  if (isLoading) return <LoadingState message="A preparar exercícios..." />;
  if (isError || !lesson) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <ErrorState
          title="Lição indisponível"
          message="Não encontrámos esta lição. Volta ao mapa para escolher outro desafio."
          onRetry={() => {
            void refetch();
            navigate(ROUTES.map);
          }}
        />
      </div>
    );
  }

  if (completedResult && showReview) {
    return (
      <ReviewScreen
        questions={questions}
        snapshots={reviewSnapshots}
        onBack={() => setShowReview(false)}
        onExitToMap={() => navigate(ROUTES.map)}
      />
    );
  }

  if (completedResult) {
    return (
      <CompletionScreen
        lesson={lesson}
        result={completedResult}
        questions={questions}
        snapshots={reviewSnapshots}
        onContinue={() => navigate(ROUTES.map)}
        onReview={() => setShowReview(true)}
        onGoToMissions={() => navigate(ROUTES.missions)}
      />
    );
  }

  if (showIntro && lesson.kind !== 'special') {
    const objectives =
      lesson.learningObjectives && lesson.learningObjectives.length > 0
        ? lesson.learningObjectives
        : [lesson.description];
    return (
      <div className="min-h-screen bg-ground flex flex-col justify-between">
        <header className="sticky top-0 z-20 bg-ground/90 backdrop-blur-md px-5 py-4">
          <div className="max-w-2xl mx-auto flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate(ROUTES.map)}
              aria-label="Voltar ao mapa"
              className="w-10 h-10 rounded-full bg-surface shadow-soft text-ink hover:bg-surface-subtle flex items-center justify-center transition-transform active:scale-95"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-xs font-extrabold text-muted tabular-nums">
              {lesson.questions.length} exercícios · ~{lesson.estimatedMinutes} min · +{lesson.xpReward} XP
            </span>
          </div>
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto px-5 pt-4 pb-36 flex flex-col gap-6 animate-slide-in-right">
          <div className="flex items-start gap-4">
            <PrologOwl
              state={getLessonIntroOwlState(lesson.status === 'completed')}
              size={112}
              message=""
              className="shrink-0"
            />
            <div className="space-y-1.5 min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#C2410C]">
                {lesson.status === 'completed' ? 'Revisão da aula' : 'Antes de começar'}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink leading-tight text-balance">
                {lesson.title}
              </h1>
              <p className="text-sm sm:text-base font-medium text-muted leading-relaxed">
                {lesson.description}
              </p>
            </div>
          </div>

          <CodeCard
            fileName="exemplo.pl"
            badgeText="Prolog"
            code={lesson.codePreview}
          />

          <section className="bg-surface rounded-3xl shadow-soft p-6 flex flex-col gap-4">
            <h2 className="font-display text-lg font-bold text-ink">
              O que vais aprender nesta aula
            </h2>
            <ul className="flex flex-col gap-3">
              {objectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-3 text-sm font-medium text-ink/90">
                  <span className="w-6 h-6 rounded-full bg-success-soft text-success flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                  <span className="leading-snug">{obj}</span>
                </li>
              ))}
            </ul>
          </section>
        </main>

        <footer className="fixed inset-x-0 bottom-0 z-30 bg-ground/90 backdrop-blur-md border-t border-border-hairline/70 px-5 py-4">
          <div className="max-w-2xl mx-auto">
            <button
              type="button"
              onClick={() => {
                resetTimer();
                setShowIntro(false);
              }}
              className="w-full h-14 rounded-full bg-[#C2410C] hover:bg-primary text-white font-display text-base font-bold shadow-soft transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>{lesson.status === 'completed' ? 'Praticar aula' : 'Começar aula'}</span>
            </button>
          </div>
        </footer>
      </div>
    );
  }

  if (!currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <LoadingState message="A guardar progresso..." />
      </div>
    );
  }

  const isConcept = currentQuestion.type === 'concept_lesson';
  const isMatching = currentQuestion.type === 'matching_pairs';
  const canCheck = isConcept
    ? true
    : isMatching
    ? false
    : isAnswerReadyToSubmit(currentQuestion, draftAnswer);
  const progressPercent = Math.round(
    ((currentIndex + (evaluation || isConcept ? 1 : 0)) / Math.max(1, totalQuestions)) * 100
  );
  const activeHint =
    'hint' in currentQuestion && currentQuestion.hint
      ? currentQuestion.hint
      : currentQuestion.type === 'fix_code'
      ? currentQuestion.bugHint
      : undefined;

  function summarizeUserAnswer(q: Question, ans: QuestionAnswerInput | null): string {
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

  function handleCheck() {
    if (!currentQuestion) return;
    if (isConcept) {
      recordEvaluation(
        currentQuestion.id,
        {
          isCorrect: true,
          explanation: currentQuestion.explanation,
          correctSummary: 'Conceito lido',
        },
        'Conceito lido'
      );
      void handleContinue();
      return;
    }
    if (!draftAnswer) return;
    const result = evaluateQuestionAnswer(currentQuestion, draftAnswer);
    if (result.testResults) {
      setLiveTests(result.testResults);
    }
    playSound(result.isCorrect ? 'correct' : 'wrong');
    recordEvaluation(currentQuestion.id, result, summarizeUserAnswer(currentQuestion, draftAnswer));
  }

  function handleRunTests() {
    if (currentQuestion.type !== 'write_code' && currentQuestion.type !== 'fix_code') return;
    const code =
      draftAnswer?.type === 'write_code' || draftAnswer?.type === 'fix_code'
        ? draftAnswer.code
        : '';
    const results = runCodeTests(code, currentQuestion.tests);
    setLiveTests(results);
    const passed = results.filter((r) => r.passed).length;
    showToast(
      passed === results.length
        ? `Todos os testes passaram (${passed}/${results.length})!`
        : `${passed}/${results.length} testes aprovados.`,
      passed === results.length ? 'success' : 'default'
    );
  }

  async function handleContinue() {
    if (!lesson) return;
    if (currentIndex + 1 < totalQuestions) {
      advance();
      return;
    }
    const durationSeconds = Math.max(15, Math.round((Date.now() - startedAtMs) / 1000));
    const finalRecords = useLessonSessionStore.getState().records;
    try {
      const res = await submitMutation.mutateAsync({
        lessonId: lesson.id,
        answers: finalRecords,
        durationSeconds,
      });
      setCompletedResult(res);
      playSound('lesson_complete');
      triggerConfetti();
      const missionNote =
        res.newlyClaimableMissions && res.newlyClaimableMissions.length > 0
          ? ` Tens ${res.newlyClaimableMissions.length} ${
              res.newlyClaimableMissions.length === 1 ? 'missão pronta' : 'missões prontas'
            } para recolher!`
          : '';
      showToast(`Boa! +${res.xpEarned} XP adicionados.${missionNote}`, 'success', true);
    } catch {
      showToast('Erro ao guardar o progresso da lição.', 'error');
    }
  }

  function updateAnswer(next: QuestionAnswerInput) {
    if (evaluation) return;
    setDraftAnswer(next);
  }

  function handleInsertToken(token: string) {
    if (evaluation) return;
    if (currentQuestion.type === 'write_code' || currentQuestion.type === 'fix_code') {
      const cur =
        draftAnswer?.type === currentQuestion.type
          ? draftAnswer.code
          : currentQuestion.type === 'write_code'
          ? currentQuestion.starterCode
          : currentQuestion.buggyCode;
      const spacer = cur.length > 0 && !cur.endsWith('(') && !cur.endsWith('\n') && token !== '.' && token !== ',' && token !== ')' ? ' ' : '';
      updateAnswer({
        type: currentQuestion.type,
        code: `${cur}${spacer}${token}`,
      });
    }
  }

  const ctaLabel =
    currentQuestion.type === 'concept_lesson'
      ? 'Continuar'
      : currentQuestion.type === 'matching_pairs'
      ? 'Seleciona os pares para avançar'
      : currentQuestion.type === 'ordering'
      ? 'Verificar ordem'
      : currentQuestion.type === 'predict_output'
      ? 'Revelar execução'
      : currentQuestion.type === 'fix_code'
      ? 'Submeter correção'
      : currentQuestion.type === 'justify_answer'
      ? 'Submeter'
      : currentQuestion.type === 'write_code'
      ? currentQuestion.isFinalChallenge
        ? 'Submeter desafio'
        : 'Submeter'
      : 'Verificar';

  const isWrong = Boolean(evaluation && !evaluation.isCorrect);

  return (
    <div className="min-h-screen bg-ground flex flex-col">
      {/* Screen Top Bar: circular X, orange progress bar, X/N */}
      <header className="sticky top-0 z-20 bg-ground/90 backdrop-blur-md px-5 py-4">
        <div className="max-w-2xl mx-auto flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigate(ROUTES.map)}
            aria-label="Sair da lição"
            className="w-10 h-10 rounded-full bg-surface shadow-soft text-ink hover:bg-surface-subtle flex items-center justify-center shrink-0 transition-transform active:scale-95"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex-1 h-2 rounded-full bg-border-hairline/70 overflow-hidden">
            <div
              className="h-full rounded-full progress-bar-gloss transition-all duration-500 ease-out"
              style={{ width: `${Math.max(6, progressPercent)}%` }}
            />
          </div>

          <span className="text-xs font-extrabold text-ink tabular-nums shrink-0">
            {currentIndex + 1}/{totalQuestions}
          </span>

          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setSoundMuted(next);
              if (!next) {
                playSound('pair_match');
              }
            }}
            aria-label={muted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
            title={muted ? 'Ativar som' : 'Silenciar som'}
            className="w-10 h-10 rounded-full bg-surface shadow-soft text-ink hover:bg-surface-subtle flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-muted" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Animated Exercise Body */}
      <main
        key={currentQuestion.id}
        className={`flex-1 w-full max-w-2xl mx-auto px-5 pt-3 pb-44 flex flex-col gap-5 animate-slide-in-right ${
          isWrong ? 'animate-shake' : ''
        }`}
      >
        {/* Final Challenge Banner (Screen 13) */}
        {currentQuestion.type === 'write_code' && currentQuestion.isFinalChallenge ? (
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
        ) : currentQuestion.type === 'concept_lesson' ? (
          <span className="self-start inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-3 py-1.5 rounded-full bg-primary-soft text-[#C2410C]">
            <BookOpen className="w-3.5 h-3.5" />
            {getExerciseKicker(currentQuestion)}
          </span>
        ) : (
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#C2410C]">
            {getExerciseKicker(currentQuestion)}
          </span>
        )}

        {/* Heading */}
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink leading-tight text-balance">
          {renderPromptWithHighlight(
            currentQuestion.prompt,
            'highlightToken' in currentQuestion ? currentQuestion.highlightToken : undefined
          )}
        </h1>

        {/* Optional subtitle */}
        {'subtitle' in currentQuestion && currentQuestion.subtitle && (
          <p className="text-sm font-medium text-muted -mt-2 leading-relaxed">
            {currentQuestion.subtitle}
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
        {currentQuestion.type === 'concept_lesson' && (
          <div className="flex flex-col gap-5">
            <p className="text-base font-medium text-muted leading-relaxed -mt-2">
              {currentQuestion.description}
            </p>
            <CodeCard
              fileName={currentQuestion.fileName}
              badgeText={currentQuestion.languageLabel}
              code={currentQuestion.codeSnippet}
            />
            <div className="flex items-center justify-between pt-1">
              <h2 className="font-display text-lg font-bold text-ink">Passo a passo</h2>
              <span className="text-xs font-extrabold text-[#C2410C]">
                Passo {conceptStepIndex + 1} de {currentQuestion.steps.length}
              </span>
            </div>
            <div className="bg-surface rounded-3xl shadow-soft p-5 flex flex-col gap-4 animate-pop-in">
              <div className="flex items-start gap-3">
                <PrologOwl
                  state={
                    conceptStepIndex === currentQuestion.steps.length - 1
                      ? 'happy'
                      : 'investigate'
                  }
                  size={62}
                  message=""
                  showShadow={false}
                  className="shrink-0"
                />
                <p className="text-sm text-ink leading-relaxed">
                  <strong>{currentQuestion.steps[conceptStepIndex].title}:</strong>{' '}
                  {currentQuestion.steps[conceptStepIndex].body}
                </p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border-hairline">
                <div className="flex items-center gap-1.5">
                  {currentQuestion.steps.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Ver passo ${i + 1}`}
                      onClick={() => setConceptStepIndex(i)}
                      className={`h-2 rounded-full transition-all ${
                        i === conceptStepIndex ? 'w-5 bg-[#C2410C]' : 'w-2 bg-border-hairline'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConceptStepIndex((i) => (i + 1) % currentQuestion.steps.length)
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
        {currentQuestion.type === 'multiple_choice' && (
          <div className="flex flex-col gap-3">
            {currentQuestion.codeSnippet && (
              <div className="editor-dark rounded-2xl px-5 py-3.5 font-code text-sm mb-1">
                {currentQuestion.codeSnippet}
              </div>
            )}
            {currentQuestion.options.map((opt) => {
              const selected =
                draftAnswer?.type === 'multiple_choice' && draftAnswer.optionId === opt.id;
              const isCorrectOption = evaluation && opt.id === currentQuestion.correctOptionId;
              const isWrongSelected = evaluation && !evaluation.isCorrect && selected;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={Boolean(evaluation)}
                  onClick={() => updateAnswer({ type: 'multiple_choice', optionId: opt.id })}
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
        {currentQuestion.type === 'true_false' && (
          <div className="flex flex-col gap-5">
            <div className="bg-surface rounded-3xl shadow-soft px-6 py-6 text-base font-medium text-ink leading-relaxed">
              «{currentQuestion.statement ?? currentQuestion.prompt}»
              {currentQuestion.codeSnippet && (
                <code className="block mt-3 font-code text-sm bg-primary-soft text-[#C2410C] rounded-xl px-3 py-2 w-fit">
                  {currentQuestion.codeSnippet}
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
                    onClick={() => updateAnswer({ type: 'true_false', value: choice.value })}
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

        {/* SCREEN 4: Fill in the blank with Token Chips */}
        {currentQuestion.type === 'fill_blank' && (
          <div className="flex flex-col gap-5">
            <p className="text-sm font-medium text-muted -mt-2">
              {currentQuestion.chips
                ? 'Toca numa ficha abaixo para preencher o espaço destacado.'
                : 'Escreve o símbolo ou termo em falta no espaço destacado.'}
            </p>
            <div className="bg-surface rounded-3xl shadow-soft px-6 py-7 font-code text-base sm:text-lg text-ink flex flex-wrap items-center gap-2">
              {currentQuestion.codeTemplate.split('___').map((part, idx, arr) => (
                <span key={idx} className="inline-flex items-center gap-2">
                  <span>{part}</span>
                  {idx < arr.length - 1 && (
                    currentQuestion.chips ? (
                      <button
                        type="button"
                        disabled={Boolean(evaluation)}
                        onClick={() => updateAnswer({ type: 'fill_blank', text: '' })}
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
                        onChange={(e) => updateAnswer({ type: 'fill_blank', text: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && canCheck && !evaluation) handleCheck();
                        }}
                        placeholder="..."
                        className="w-28 rounded-xl bg-ground border-2 border-[#C2410C]/40 px-3 py-1.5 text-center font-code text-sm font-semibold text-[#C2410C] focus:outline-none focus:border-[#C2410C]"
                      />
                    )
                  )}
                </span>
              ))}
            </div>
            {currentQuestion.chips && (
              <div className="flex flex-wrap gap-2.5">
                {currentQuestion.chips.map((chip) => {
                  const active =
                    draftAnswer?.type === 'fill_blank' && draftAnswer.text === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      disabled={Boolean(evaluation)}
                      onClick={() => updateAnswer({ type: 'fill_blank', text: chip })}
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

        {/* SCREEN 5: Matching Pairs (immediate evaluation, max 3 mistakes) */}
        {currentQuestion.type === 'matching_pairs' && (
          <MatchingPairsBoard
            question={currentQuestion}
            disabled={Boolean(evaluation)}
            onComplete={({ isCorrect, matches, wrongAttempts }) => {
              const matchedCount = Object.keys(matches).length;
              recordEvaluation(
                currentQuestion.id,
                {
                  isCorrect,
                  explanation: isCorrect
                    ? currentQuestion.explanation
                    : `Atingiste o limite de ${MAX_MATCHING_ERRORS} tentativas erradas. ${currentQuestion.explanation}`,
                  correctSummary: isCorrect
                    ? `${matchedCount}/${currentQuestion.pairs.length} pares corretos`
                    : currentQuestion.pairs.map((p) => `${p.left} → ${p.right}`).join(' · '),
                },
                isCorrect
                  ? `${matchedCount} pares associados${wrongAttempts > 0 ? ` (${wrongAttempts} ${wrongAttempts === 1 ? 'erro' : 'erros'})` : ''}`
                  : `${wrongAttempts}/${MAX_MATCHING_ERRORS} erros`
              );
            }}
          />
        )}

        {/* SCREEN 6: Ordering */}
        {currentQuestion.type === 'ordering' && (
          <OrderingBoard
            question={currentQuestion}
            order={
              draftAnswer?.type === 'ordering'
                ? draftAnswer.order
                : currentQuestion.items.map((i) => i.id)
            }
            disabled={Boolean(evaluation)}
            onChange={(order) => updateAnswer({ type: 'ordering', order })}
          />
        )}

        {/* SCREEN 7: Predict Output */}
        {currentQuestion.type === 'predict_output' && (
          <div className="flex flex-col gap-5">
            <CodeCard
              fileName={currentQuestion.fileName}
              badgeText={
                currentQuestion.highlightedLine
                  ? `Linha ${currentQuestion.highlightedLine} destacada`
                  : undefined
              }
              code={currentQuestion.codeSnippet}
              highlightedLine={currentQuestion.highlightedLine}
            />
            <div className="grid grid-cols-3 gap-3">
              {currentQuestion.options.map((opt) => {
                const selected =
                  draftAnswer?.type === 'predict_output' && draftAnswer.optionId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(evaluation)}
                    onClick={() => updateAnswer({ type: 'predict_output', optionId: opt.id })}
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
        {currentQuestion.type === 'write_code' && (
          <div className="flex flex-col gap-4">
            <CodeCard
              fileName={currentQuestion.fileName}
              code={
                draftAnswer?.type === 'write_code'
                  ? draftAnswer.code
                  : currentQuestion.starterCode
              }
              editable
              disabled={Boolean(evaluation)}
              onChange={(code) => updateAnswer({ type: 'write_code', code })}
              onRun={handleRunTests}
              quickTokens={currentQuestion.quickTokens}
              onInsertToken={handleInsertToken}
            />

            {!currentQuestion.isFinalChallenge && (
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
                  {currentQuestion.tests.map((test) => {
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
        {currentQuestion.type === 'fix_code' && (
          <div className="flex flex-col gap-4">
            <CodeCard
              fileName={currentQuestion.fileName}
              badgeText="1 erro detetado"
              code={
                draftAnswer?.type === 'fix_code' ? draftAnswer.code : currentQuestion.buggyCode
              }
              errorLine={currentQuestion.errorLine}
              editable
              disabled={Boolean(evaluation)}
              onChange={(code) => updateAnswer({ type: 'fix_code', code })}
              quickTokens={currentQuestion.quickTokens}
              onInsertToken={handleInsertToken}
            />
            <div className="rounded-3xl bg-surface-butter px-5 py-4 flex items-start gap-3 text-butter-ink">
              <Bug className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-extrabold">Erro na linha {currentQuestion.errorLine}</p>
                <p className="text-xs sm:text-sm font-medium leading-relaxed">
                  Corrige o problema diretamente no editor de código acima.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* SCREEN 10: Justify Answer */}
        {currentQuestion.type === 'justify_answer' && (
          <div className="flex flex-col gap-4">
            <div className="bg-surface rounded-3xl shadow-soft p-5 flex flex-col gap-2.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                A tua explicação
              </span>
              <textarea
                rows={4}
                disabled={Boolean(evaluation)}
                value={draftAnswer?.type === 'justify_answer' ? draftAnswer.text : ''}
                onChange={(e) => updateAnswer({ type: 'justify_answer', text: e.target.value })}
                placeholder={
                  currentQuestion.placeholder ?? 'Escreve a tua justificação em poucas frases...'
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

      {/* Bottom Sticky Action Bar OR Animated Slide-Up Feedback Drawer */}
      {evaluation ? (
        <FeedbackDrawer
          evaluation={evaluation}
          hint={activeHint}
          isLast={currentIndex + 1 >= totalQuestions}
          submitting={submitMutation.isPending}
          onContinue={() => void handleContinue()}
          onRetry={retryCurrent}
        />
      ) : (
        <footer className="fixed inset-x-0 bottom-0 z-30 bg-ground/90 backdrop-blur-md border-t border-border-hairline/70 px-5 py-4">
          <div className="max-w-2xl mx-auto flex items-center gap-3">
            {activeHint &&
              !(currentQuestion.type === 'write_code' && currentQuestion.isFinalChallenge) && (() => {
                const hintSpentElsewhere =
                  hintUsedQuestionId !== null && hintUsedQuestionId !== currentQuestion.id;
                const remaining = hintUsedQuestionId === null ? 1 : 0;
                return (
                  <button
                    type="button"
                    disabled={hintSpentElsewhere}
                    aria-label={
                      hintSpentElsewhere
                        ? 'Já usaste a única dica desta lição'
                        : showHint
                        ? 'Esconder dica'
                        : 'Mostrar dica (1 por lição)'
                    }
                    title={
                      hintSpentElsewhere
                        ? 'Já usaste a única dica desta lição (0/1)'
                        : hintUsedQuestionId === currentQuestion.id
                        ? 'Dica desta lição já utilizada'
                        : 'Usar a única dica desta lição (1/1)'
                    }
                    onClick={() => {
                      if (hintSpentElsewhere) return;
                      if (hintUsedQuestionId === null) {
                        setHintUsedQuestionId(currentQuestion.id);
                        setShowHint(true);
                        return;
                      }
                      setShowHint((h) => !h);
                    }}
                    className={`relative w-14 h-14 rounded-full shadow-soft flex items-center justify-center shrink-0 transition-all ${
                      hintSpentElsewhere
                        ? 'bg-surface text-muted opacity-45 cursor-not-allowed'
                        : showHint
                        ? 'bg-surface-butter text-butter-ink ring-2 ring-amber-400 active:scale-95 cursor-pointer'
                        : 'bg-surface text-ink hover:bg-surface-subtle active:scale-95 cursor-pointer'
                    }`}
                  >
                    <Lightbulb className="w-5 h-5" />
                    <span
                      className={`absolute -top-1 -right-1 w-5 h-5 rounded-full text-[10px] font-extrabold tabular-nums flex items-center justify-center shadow-sm ${
                        remaining > 0
                          ? 'bg-amber-400 text-butter-ink'
                          : 'bg-surface-subtle text-muted'
                      }`}
                    >
                      {remaining}
                    </span>
                  </button>
                );
              })()}

            <button
              type="button"
              disabled={!canCheck || submitMutation.isPending}
              onClick={handleCheck}
              className="flex-1 h-14 rounded-full bg-[#C2410C] hover:bg-primary disabled:opacity-45 text-white font-display text-base font-bold shadow-soft transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              <span>{ctaLabel}</span>
              {isConcept && <ArrowRight className="w-5 h-5" />}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
