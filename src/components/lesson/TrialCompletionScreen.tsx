import { ArrowRight, RotateCcw } from 'lucide-react';
import { PrologOwl } from '@/src/lib/prolog-owl';
import type { TrialPerformanceSummary } from '@/src/lib/trialLesson';

interface TrialCompletionScreenProps {
  summary: TrialPerformanceSummary;
  onJoin: () => void;
  onReplay: () => void;
  onHome: () => void;
}

export function TrialCompletionScreen({
  summary,
  onJoin,
  onReplay,
  onHome,
}: TrialCompletionScreenProps) {
  return (
    <div className="min-h-screen bg-ground relative overflow-hidden flex flex-col justify-between px-5 pt-10 pb-10">
      <main className="relative z-10 w-full max-w-md mx-auto my-auto flex flex-col items-center gap-6">
        {/* Diagonal-Right Flying Owl (Impulse & Freedom) */}
        <div className="relative flex items-center justify-center pt-2 animate-celebrate-pop">
          <PrologOwl
            state="fly"
            size={186}
            speed={1.08}
            message={summary.owlMessage}
          />
        </div>

        {/* Concise Heading */}
        <div className="text-center space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink tracking-tight text-balance">
            {summary.headline}
          </h1>
          <p className="text-sm sm:text-base font-medium text-muted leading-relaxed">
            {summary.subheadline}
          </p>
        </div>

        {/* Concise 3-Metric Performance Summary (Zero XP / Level / Streak) */}
        <div
          aria-label="Resumo do desempenho"
          className="w-full grid grid-cols-3 gap-3"
        >
          <div className="bg-surface rounded-2xl shadow-soft px-3.5 py-4 text-center">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
              Acertos
            </p>
            <p className="font-display text-xl font-bold text-ink tabular-nums mt-1">
              {summary.correctCount}/{summary.totalEvaluated}
            </p>
          </div>
          <div className="bg-surface rounded-2xl shadow-soft px-3.5 py-4 text-center">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
              Precisão
            </p>
            <p className="font-display text-xl font-bold text-success tabular-nums mt-1">
              {summary.accuracyPercent}%
            </p>
          </div>
          <div className="bg-surface rounded-2xl shadow-soft px-3.5 py-4 text-center">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
              Tempo
            </p>
            <p className="font-display text-xl font-bold text-ink tabular-nums mt-1">
              {summary.formattedDuration}
            </p>
          </div>
        </div>

        {/* Invitation to Join Prolingo */}
        <section className="w-full bg-surface rounded-3xl shadow-soft p-6 flex flex-col gap-4 text-center">
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-ink text-balance">
              Pronto para continuar a voar em Prolog?
            </h2>
            <p className="text-sm font-medium text-muted leading-relaxed">
              Junta-te ao Prolingo para desbloquear todo o percurso interativo e guardar a tua evolução.
            </p>
          </div>

          <button
            type="button"
            onClick={onJoin}
            className="btn-tactile-primary w-full h-14 rounded-2xl bg-primary hover:bg-primary-hover text-white font-display text-base font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <span>Juntar-me ao Prolingo</span>
            <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
          </button>

          <div className="flex items-center justify-center gap-4 pt-1">
            <button
              type="button"
              onClick={onReplay}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Repetir lição</span>
            </button>
            <span className="text-border-hairline" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={onHome}
              className="text-xs font-bold text-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              Voltar ao início
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
