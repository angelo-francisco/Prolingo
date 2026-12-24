import { AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import type { Question } from '@/src/types/domain';
import type { ReviewSnapshot } from '@/src/stores/lessonSessionStore';

interface ReviewScreenProps {
  questions: Question[];
  snapshots: ReviewSnapshot[];
  onBack: () => void;
  onExitToMap: () => void;
}

function getTypeLabel(type: Question['type']): string {
  switch (type) {
    case 'concept_lesson':
      return 'Conceito';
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
      return 'Escrever código';
    case 'fix_code':
      return 'Corrigir código';
    case 'justify_answer':
      return 'Justificar resposta';
  }
}

export function ReviewScreen({
  questions,
  snapshots,
  onBack,
  onExitToMap,
}: ReviewScreenProps) {
  const graded = questions.filter((q) => q.type !== 'concept_lesson');
  const snapMap = new Map(snapshots.map((s) => [s.questionId, s]));
  const correctCount = graded.filter((q) => snapMap.get(q.id)?.evaluation.isCorrect).length;

  return (
    <div className="min-h-screen bg-ground flex flex-col">
      <header className="sticky top-0 z-20 bg-ground/90 backdrop-blur-md border-b border-border-hairline/70 px-5 py-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Voltar ao resumo"
              className="w-10 h-10 rounded-full bg-surface shadow-soft text-ink flex items-center justify-center hover:bg-surface-subtle transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="font-display text-xl font-bold text-ink">Revisão de respostas</h1>
          </div>
          <span className="text-sm font-extrabold text-ink tabular-nums">
            {correctCount}/{graded.length}
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-5 py-6 pb-28 flex flex-col gap-4">
        {graded.map((q, idx) => {
          const snap = snapMap.get(q.id);
          const passed = Boolean(snap?.evaluation.isCorrect);
          const testResults = snap?.evaluation.testResults;
          const badgeText = testResults
            ? `${testResults.filter((t) => t.passed).length}/${testResults.length} testes`
            : passed
            ? 'Correta'
            : 'A rever';

          return (
            <article
              key={q.id}
              className="bg-surface rounded-3xl shadow-soft p-5 flex flex-col gap-3 animate-pop-in"
              style={{ animationDelay: `${idx * 40}ms` }}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                  {idx + 1}. {getTypeLabel(q.type)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-extrabold px-2.5 py-1 rounded-full ${
                    passed
                      ? 'bg-success-soft text-success'
                      : 'bg-error-soft text-error'
                  }`}
                >
                  {passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5" />
                  )}
                  {badgeText}
                </span>
              </div>

              <h2 className="font-display text-base sm:text-lg font-bold text-ink leading-snug">
                {q.prompt}
              </h2>

              {(q.type === 'write_code' || q.type === 'fix_code') && snap?.userAnswerSummary && (
                <pre className="editor-dark rounded-2xl p-3.5 font-code text-xs overflow-x-auto">
                  {snap.userAnswerSummary}
                </pre>
              )}

              {q.type !== 'write_code' && q.type !== 'fix_code' && snap && (
                <div className="space-y-1 text-sm">
                  {passed ? (
                    <p className="text-muted leading-relaxed">
                      A tua resposta:{' '}
                      <strong className="text-success">{snap.userAnswerSummary || 'Correta'}</strong>.{' '}
                      {snap.evaluation.explanation}
                    </p>
                  ) : (
                    <>
                      {snap.userAnswerSummary && (
                        <p className="text-ink">
                          <strong className="text-error">Escolheste:</strong>{' '}
                          {snap.userAnswerSummary}
                        </p>
                      )}
                      <p className="text-ink">
                        <strong className="text-success">Correto:</strong>{' '}
                        {snap.evaluation.correctSummary}
                      </p>
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 bg-ground/90 backdrop-blur-md border-t border-border-hairline/70 px-5 py-4">
        <div className="max-w-2xl mx-auto">
          <button
            type="button"
            onClick={onExitToMap}
            className="w-full h-14 rounded-full bg-[#C2410C] hover:bg-primary text-white font-display text-base font-bold shadow-soft transition-all active:scale-[0.98]"
          >
            Voltar ao mapa
          </button>
        </div>
      </div>
    </div>
  );
}
