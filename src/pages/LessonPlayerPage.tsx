import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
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
import {
  MAX_MATCHING_ERRORS,
  QuestionExerciseView,
  getQuestionCtaLabel,
  summarizeQuestionAnswer,
} from '@/src/components/lesson/QuestionExerciseView';
import { ROUTES } from '@/src/types/navigation';
import type { SubmitLessonResult } from '@/src/types/domain';

export function LessonPlayerPage() {
  const { lessonId } = useParams();
  const navigate = useNavigate();
  const { data: lesson, isLoading, isError, refetch } = useLesson(lessonId);
  const submitMutation = useSubmitLessonMutation();
  const triggerConfetti = useUiStore((s) => s.triggerConfetti);
  const showToast = useUiStore((s) => s.showToast);
  const lessonTransitionPhase = useUiStore((s) => s.lessonTransition.phase);
  const lessonTransitionId = useUiStore((s) => s.lessonTransition.lessonId);
  const markLessonTransitionReady = useUiStore((s) => s.markLessonTransitionReady);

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

  useEffect(() => {
    if (!lessonId) return;
    if (lessonTransitionId !== lessonId) return;
    if (!isLoading && (lesson || isError)) {
      markLessonTransitionReady(lessonId);
    }
  }, [lessonId, lessonTransitionId, isLoading, lesson, isError, markLessonTransitionReady]);

  if (isLoading) {
    if (lessonTransitionId === lessonId && lessonTransitionPhase !== 'idle') {
      return <div className="min-h-screen bg-white" />;
    }
    return <LoadingState message="A preparar exercícios..." />;
  }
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

        <main
          className={`flex-1 w-full max-w-2xl mx-auto px-5 pt-4 pb-36 flex flex-col gap-6 ${
            lessonTransitionId === lessonId && lessonTransitionPhase === 'holding'
              ? 'opacity-0'
              : 'animate-lesson-emerge'
          }`}
        >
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
    recordEvaluation(currentQuestion.id, result, summarizeQuestionAnswer(currentQuestion, draftAnswer));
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

  const ctaLabel = getQuestionCtaLabel(currentQuestion);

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

      <QuestionExerciseView
        question={currentQuestion}
        draftAnswer={draftAnswer}
        evaluation={evaluation}
        showHint={showHint}
        activeHint={activeHint}
        conceptStepIndex={conceptStepIndex}
        liveTests={liveTests}
        canCheck={canCheck}
        onConceptStepChange={setConceptStepIndex}
        onUpdateAnswer={updateAnswer}
        onInsertToken={handleInsertToken}
        onRunTests={handleRunTests}
        onCheck={handleCheck}
        onMatchingComplete={({ isCorrect, matches, wrongAttempts }) => {
          if (currentQuestion.type !== 'matching_pairs') return;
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
