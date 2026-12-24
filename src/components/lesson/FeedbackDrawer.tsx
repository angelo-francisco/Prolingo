import { AlertCircle, ArrowRight, CheckCircle2, Heart, Lightbulb } from 'lucide-react';
import { WRONG_ANSWER_XP_PENALTY, type QuestionEvaluation } from '@/src/engine/questionEngine';

interface FeedbackDrawerProps {
  evaluation: QuestionEvaluation;
  hint?: string;
  isLast: boolean;
  submitting: boolean;
  onContinue: () => void;
  onRetry?: () => void;
}

export function FeedbackDrawer({
  evaluation,
  hint,
  isLast,
  submitting,
  onContinue,
}: FeedbackDrawerProps) {
  const isCorrect = evaluation.isCorrect;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-40 animate-drawer-up"
    >
      <div
        className={`w-full rounded-t-[28px] shadow-float border-t px-5 pt-5 pb-7 ${
          isCorrect
            ? 'bg-surface border-success/20'
            : 'bg-surface border-error/20'
        }`}
      >
        <div className="max-w-2xl mx-auto flex flex-col gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 animate-celebrate-pop ${
                isCorrect
                  ? 'bg-success-soft text-success'
                  : 'bg-error-soft text-error'
              }`}
            >
              {isCorrect ? (
                <CheckCircle2 className="w-6 h-6 stroke-[2.5]" />
              ) : (
                <AlertCircle className="w-6 h-6 stroke-[2.5]" />
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  className={`font-display text-xl font-bold ${
                    isCorrect ? 'text-success' : 'text-error'
                  }`}
                >
                  {isCorrect ? 'Muito bem!' : 'Resposta incorreta'}
                </h2>
                {!isCorrect && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-soft text-error text-xs font-extrabold tabular-nums">
                    <Heart className="w-3.5 h-3.5 fill-error" />
                    -1 vida · -{WRONG_ANSWER_XP_PENALTY} XP
                  </span>
                )}
              </div>

              {!isCorrect && evaluation.correctSummary && (
                <p className="text-xs sm:text-sm font-bold text-ink">
                  Resposta correta:{' '}
                  <code className="px-1.5 py-0.5 rounded bg-surface-subtle text-primary font-mono text-xs sm:text-sm">
                    {evaluation.correctSummary}
                  </code>
                </p>
              )}

              <p className="text-sm font-medium text-ink/85 leading-relaxed">
                {evaluation.explanation}
              </p>
            </div>
          </div>

          {!isCorrect && hint && (
            <div className="rounded-2xl bg-surface-butter px-4 py-3 flex items-start gap-2.5 text-butter-ink">
              <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm font-semibold leading-snug">
                <strong>Pista:</strong> {hint}
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={onContinue}
            className={`w-full h-14 rounded-full text-white font-display text-base font-bold shadow-soft transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-60 ${
              isCorrect
                ? 'bg-success hover:bg-success-dark'
                : 'bg-error hover:bg-error/90'
            }`}
          >
            <span>
              {submitting ? 'A guardar...' : isLast ? 'Ver resultado' : 'Continuar'}
            </span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
