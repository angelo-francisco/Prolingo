import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Lightbulb, Volume2, VolumeX, X } from 'lucide-react';
import {
  evaluateQuestionAnswer,
  isAnswerReadyToSubmit,
  type QuestionAnswerInput,
  type QuestionEvaluation,
} from '@/src/engine/questionEngine';
import {
  TRIAL_LESSON,
  computeTrialSummary,
  type TrialPerformanceSummary,
} from '@/src/lib/trialLesson';
import { TRIAL_INTRO_GREETING } from '@/src/components/landing/TrialTransitionOverlay';
import { PrologOwl } from '@/src/lib/prolog-owl';
import { isSoundMuted, playSound, setSoundMuted } from '@/src/lib/soundEffects';
import { FeedbackDrawer } from '@/src/components/lesson/FeedbackDrawer';
import {
  QuestionExerciseView,
  getQuestionCtaLabel,
} from '@/src/components/lesson/QuestionExerciseView';
import { TrialCompletionScreen } from '@/src/components/lesson/TrialCompletionScreen';
import { ROUTES } from '@/src/types/navigation';
import type { LessonAnswerRecord } from '@/src/types/domain';

export function TrialLessonPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const autostart = searchParams.get('autostart') === '1';

  const [showIntro, setShowIntro] = useState(!autostart);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [draftAnswer, setDraftAnswer] = useState<QuestionAnswerInput | null>(null);
  const [evaluation, setEvaluation] = useState<QuestionEvaluation | null>(null);
  const [records, setRecords] = useState<LessonAnswerRecord[]>([]);
  const [startedAtMs, setStartedAtMs] = useState<number>(() => Date.now());
  const [conceptStepIndex, setConceptStepIndex] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const [summary, setSummary] = useState<TrialPerformanceSummary | null>(null);

  const questions = TRIAL_LESSON.questions;
  const totalQuestions = questions.length;
  const currentQuestion = questions[currentIndex];

  const activeHint = useMemo(() => {
    if (!currentQuestion) return undefined;
    if ('hint' in currentQuestion && currentQuestion.hint) {
      return currentQuestion.hint;
    }
    if (currentQuestion.type === 'fix_code') {
      return currentQuestion.bugHint;
    }
    return undefined;
  }, [currentQuestion]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
    if (!next) {
      playSound('pair_match');
    }
  };

  const handleStartFromIntro = () => {
    setStartedAtMs(Date.now());
    setShowIntro(false);
  };

  const handleReplay = () => {
    setCurrentIndex(0);
    setDraftAnswer(null);
    setEvaluation(null);
    setRecords([]);
    setConceptStepIndex(0);
    setShowHint(false);
    setStartedAtMs(Date.now());
    setSummary(null);
    setShowIntro(false);
  };

  if (summary) {
    return (
      <TrialCompletionScreen
        summary={summary}
        onJoin={() => navigate(ROUTES.login)}
        onReplay={handleReplay}
        onHome={() => navigate(ROUTES.home)}
      />
    );
  }

  if (showIntro) {
    return (
      <div className="min-h-screen bg-white flex flex-col justify-between px-6 py-6">
        <header className="max-w-2xl w-full mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(ROUTES.home)}
            aria-label="Voltar ao início"
            className="w-10 h-10 rounded-full bg-surface-subtle text-ink hover:bg-border-hairline flex items-center justify-center transition-transform active:scale-95"
          >
            <X className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
            className="w-10 h-10 rounded-full bg-surface-subtle text-ink hover:bg-border-hairline flex items-center justify-center transition-transform active:scale-95"
          >
            {muted ? <VolumeX className="w-4 h-4 text-muted" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </header>

        <main className="max-w-md w-full mx-auto flex flex-col items-center text-center gap-6 animate-owl-grow">
          <PrologOwl state="happy" size={212} speed={1.05} message={TRIAL_INTRO_GREETING} />
          <p className="text-sm font-medium text-muted leading-relaxed">
            {TRIAL_LESSON.subtitle}
          </p>
          <button
            type="button"
            onClick={handleStartFromIntro}
            className="btn-tactile-primary bg-primary hover:bg-primary-hover text-white font-display font-semibold text-base px-8 py-3.5 rounded-2xl whitespace-nowrap shrink-0 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <span>Começar lição</span>
            <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
          </button>
        </main>

        <div className="h-6" aria-hidden="true" />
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

  function recordOutcome(questionId: string, nextEval: QuestionEvaluation) {
    setEvaluation(nextEval);
    setRecords((prev) => {
      const existing = prev.find((r) => r.questionId === questionId);
      if (existing) {
        return prev.map((r) =>
          r.questionId === questionId
            ? { ...r, isCorrect: r.isCorrect || nextEval.isCorrect, attempts: r.attempts + 1 }
            : r
        );
      }
      return [...prev, { questionId, isCorrect: nextEval.isCorrect, attempts: 1 }];
    });
  }

  function finishOrAdvance(nextRecords: LessonAnswerRecord[]) {
    if (currentIndex + 1 < totalQuestions) {
      setCurrentIndex((i) => i + 1);
      setDraftAnswer(null);
      setEvaluation(null);
      setConceptStepIndex(0);
      setShowHint(false);
      return;
    }

    const durationSeconds = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
    const computed = computeTrialSummary(questions, nextRecords, durationSeconds);
    playSound('owl_fly');
    setSummary(computed);
  }

  function handleCheck() {
    if (!currentQuestion) return;
    if (isConcept) {
      const conceptEval: QuestionEvaluation = {
        isCorrect: true,
        explanation: currentQuestion.explanation,
        correctSummary: 'Conceito lido',
      };
      const nextRecords = records.some((r) => r.questionId === currentQuestion.id)
        ? records
        : [...records, { questionId: currentQuestion.id, isCorrect: true, attempts: 1 }];
      setRecords(nextRecords);
      finishOrAdvance(nextRecords);
      void conceptEval;
      return;
    }

    if (!draftAnswer) return;
    const result = evaluateQuestionAnswer(currentQuestion, draftAnswer);
    playSound(result.isCorrect ? 'correct' : 'wrong');
    recordOutcome(currentQuestion.id, result);
  }

  return (
    <div className="min-h-screen bg-ground flex flex-col">
      <header className="sticky top-0 z-20 bg-ground/90 backdrop-blur-md px-5 py-4">
        <div className="max-w-2xl mx-auto flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigate(ROUTES.home)}
            aria-label="Sair da lição de teste"
            className="w-10 h-10 rounded-full bg-surface shadow-soft text-ink hover:bg-surface-subtle flex items-center justify-center shrink-0 transition-transform active:scale-95"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex-1 h-2 rounded-full bg-border-hairline/70 overflow-hidden">
            <div
              className="h-full rounded-full progress-bar-gloss transition-all duration-500 ease-out"
              style={{ width: `${Math.max(8, progressPercent)}%` }}
            />
          </div>

          <span className="text-xs font-extrabold text-ink tabular-nums shrink-0">
            {currentIndex + 1}/{totalQuestions}
          </span>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
            title={muted ? 'Ativar som' : 'Silenciar som'}
            className="w-10 h-10 rounded-full bg-surface shadow-soft text-ink hover:bg-surface-subtle flex items-center justify-center shrink-0 transition-transform active:scale-95"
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
        liveTests={null}
        canCheck={canCheck}
        onConceptStepChange={setConceptStepIndex}
        onUpdateAnswer={(next) => {
          if (!evaluation) setDraftAnswer(next);
        }}
        onInsertToken={() => {}}
        onCheck={handleCheck}
        onMatchingComplete={({ isCorrect, matches, wrongAttempts }) => {
          recordOutcome(currentQuestion.id, {
            isCorrect,
            explanation: currentQuestion.explanation,
            correctSummary: `${Object.keys(matches).length} pares (${wrongAttempts} erros)`,
          });
        }}
      />

      {evaluation ? (
        <FeedbackDrawer
          evaluation={evaluation}
          hint={activeHint}
          isLast={currentIndex + 1 >= totalQuestions}
          submitting={false}
          hideXpPenalty
          onContinue={() => finishOrAdvance(records)}
        />
      ) : (
        <footer className="fixed inset-x-0 bottom-0 z-30 bg-ground/90 backdrop-blur-md border-t border-border-hairline/70 px-5 py-4">
          <div className="max-w-2xl mx-auto flex items-center gap-3">
            {activeHint && (
              <button
                type="button"
                aria-label={showHint ? 'Esconder dica' : 'Mostrar dica'}
                onClick={() => setShowHint((h) => !h)}
                className={`w-14 h-14 rounded-full shadow-soft flex items-center justify-center shrink-0 transition-all active:scale-95 ${
                  showHint
                    ? 'bg-surface-butter text-butter-ink ring-2 ring-amber-400'
                    : 'bg-surface text-ink hover:bg-surface-subtle'
                }`}
              >
                <Lightbulb className="w-5 h-5" />
              </button>
            )}

            <button
              type="button"
              disabled={!canCheck}
              onClick={handleCheck}
              className="flex-1 h-14 rounded-full bg-[#C2410C] hover:bg-primary disabled:opacity-45 text-white font-display text-base font-bold shadow-soft transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              <span>{getQuestionCtaLabel(currentQuestion)}</span>
              {isConcept && <ArrowRight className="w-5 h-5" />}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
