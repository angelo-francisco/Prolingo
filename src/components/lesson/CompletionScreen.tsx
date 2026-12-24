import { useEffect, useState } from 'react';
import { Flame, Flag, PartyPopper } from 'lucide-react';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import type { Lesson, Question, SubmitLessonResult } from '@/src/types/domain';
import type { ReviewSnapshot } from '@/src/stores/lessonSessionStore';

interface CompletionScreenProps {
  lesson: Lesson;
  result: SubmitLessonResult;
  questions: Question[];
  snapshots: ReviewSnapshot[];
  onContinue: () => void;
  onReview: () => void;
  onGoToMissions?: () => void;
}

const CONFETTI_COLORS = ['#E85B20', '#FBBF24', '#15803D', '#38BDF8', '#FB7185', '#A78BFA'];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CompletionScreen({
  lesson,
  result,
  questions,
  snapshots,
  onContinue,
  onReview,
  onGoToMissions,
}: CompletionScreenProps) {
  const [displayedXp, setDisplayedXp] = useState(0);

  useEffect(() => {
    const target = result.xpEarned;
    const steps = 20;
    let current = 0;
    const timer = window.setInterval(() => {
      current += 1;
      setDisplayedXp(Math.round((target * current) / steps));
      if (current >= steps) window.clearInterval(timer);
    }, 30);
    return () => window.clearInterval(timer);
  }, [result.xpEarned]);

  const gradedQuestions = questions.filter((q) => q.type !== 'concept_lesson');
  const accuracy = Math.round(
    (result.attempt.correctCount / Math.max(1, result.attempt.totalQuestions)) * 100
  );

  const snapMap = new Map(snapshots.map((s) => [s.questionId, s]));
  const masteredTags = Array.from(
    new Set(
      gradedQuestions
        .filter((q) => snapMap.get(q.id)?.evaluation.isCorrect)
        .map((q) => q.conceptTag ?? lesson.shortLabel)
    )
  ).slice(0, 4);

  const reviewTags = Array.from(
    new Set(
      gradedQuestions
        .filter((q) => snapMap.get(q.id) && !snapMap.get(q.id)?.evaluation.isCorrect)
        .map((q) => q.conceptTag ?? 'Conceito da lição')
    )
  ).slice(0, 4);

  const challengeCount = gradedQuestions.filter(
    (q) => q.type === 'write_code' || q.type === 'fix_code' || q.type === 'ordering'
  ).length;
  const challengePassed = gradedQuestions.filter(
    (q) =>
      (q.type === 'write_code' || q.type === 'fix_code' || q.type === 'ordering') &&
      snapMap.get(q.id)?.evaluation.isCorrect
  ).length;

  return (
    <div className="min-h-screen bg-ground relative overflow-hidden flex flex-col justify-between px-5 pt-10 pb-8">
      {/* Playful Confetti Burst */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-56 pointer-events-none overflow-hidden">
        {Array.from({ length: 18 }).map((_, i) => (
          <span
            key={i}
            className="confetti-piece absolute w-2.5 h-2.5 rounded-sm"
            style={{
              left: `${(i * 5.7) % 96}%`,
              top: `${(i % 4) * -10}px`,
              backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 6) * 0.12}s`,
            }}
          />
        ))}
      </div>

      <div className="relative z-10 w-full max-w-md mx-auto flex flex-col items-center gap-5 pb-32">
        {/* Owl Mascot Celebration Ring */}
        <div className="relative animate-celebrate-pop">
          <div className="w-28 h-28 rounded-full bg-surface ring-4 ring-primary-soft p-2 shadow-soft flex items-center justify-center animate-float-slow">
            <OwlMascot size="xl" className="w-full h-full" />
          </div>
          <span className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-success text-white shadow-soft flex items-center justify-center">
            <PartyPopper className="w-4 h-4" />
          </span>
        </div>

        {/* Title */}
        <div className="text-center space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">
            Aula concluída!
          </h1>
          <p className="text-sm font-semibold text-muted">{lesson.title}</p>
        </div>

        {/* XP Reward Highlight Card */}
        <div className="w-full rounded-3xl bg-primary-soft px-6 py-5 text-center animate-xp-pulse">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary-soft-ink">
            Recompensa conquistada
          </p>
          <p className="font-display text-4xl font-bold text-[#C2410C] tabular-nums mt-1">
            +{displayedXp} XP
          </p>
        </div>

        {/* 2x2 Stats Grid */}
        <div className="w-full grid grid-cols-2 gap-3">
          <div className="bg-surface rounded-2xl shadow-soft px-4 py-3.5 text-left">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
              Respostas corretas
            </p>
            <p className="font-display text-xl font-bold text-ink tabular-nums mt-0.5">
              {result.attempt.correctCount} / {result.attempt.totalQuestions}
            </p>
          </div>
          <div className="bg-surface rounded-2xl shadow-soft px-4 py-3.5 text-left">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
              Precisão
            </p>
            <p className="font-display text-xl font-bold text-success tabular-nums mt-0.5">
              {accuracy}%
            </p>
          </div>
          <div className="bg-surface rounded-2xl shadow-soft px-4 py-3.5 text-left">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
              Tempo total
            </p>
            <p className="font-display text-xl font-bold text-ink tabular-nums mt-0.5">
              {formatDuration(result.attempt.durationSeconds)}
            </p>
          </div>
          <div className="bg-surface rounded-2xl shadow-soft px-4 py-3.5 text-left">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
              Desafios
            </p>
            <p className="font-display text-xl font-bold text-ink tabular-nums mt-0.5">
              {challengeCount > 0 ? `${challengePassed} / ${challengeCount}` : `${result.attempt.correctCount}/${result.attempt.totalQuestions}`}
            </p>
          </div>
        </div>

        {/* Streak Butter Banner */}
        <div className="w-full rounded-2xl bg-surface-butter px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Flame className="w-5 h-5 text-primary fill-primary shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-butter-ink">Ofensiva atualizada</p>
              <p className="text-xs font-semibold text-butter-ink/80">
                {result.stats.streakDays} {result.stats.streakDays === 1 ? 'dia seguido' : 'dias seguidos'} a praticar
              </p>
            </div>
          </div>
          <span className="text-xs font-extrabold text-[#C2410C] shrink-0">+1 dia</span>
        </div>

        {result.leveledUp && (
          <div className="w-full rounded-2xl bg-primary text-white px-4 py-3 text-center text-sm font-extrabold shadow-soft animate-celebrate-pop">
            Subiste para o Nível {result.stats.level}!
          </div>
        )}

        {result.newlyClaimableMissions && result.newlyClaimableMissions.length > 0 && (
          <button
            type="button"
            onClick={onGoToMissions}
            className="w-full rounded-2xl bg-surface-butter px-4 py-3.5 flex items-center justify-between gap-3 text-left shadow-soft hover:brightness-95 transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-primary text-white flex items-center justify-center shrink-0">
                <Flag className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-butter-ink">
                  {result.newlyClaimableMissions.length === 1
                    ? 'Missão concluída!'
                    : `${result.newlyClaimableMissions.length} missões concluídas!`}
                </p>
                <p className="text-xs font-semibold text-butter-ink/80 truncate">
                  {result.newlyClaimableMissions.map((m) => m.title).join(' · ')}
                </p>
              </div>
            </div>
            <span className="text-xs font-extrabold text-[#C2410C] shrink-0 whitespace-nowrap">
              Recolher →
            </span>
          </button>
        )}

        {/* Concepts Mastered / Needs Review */}
        {(masteredTags.length > 0 || reviewTags.length > 0) && (
          <div className="w-full bg-surface rounded-3xl shadow-soft p-5 flex flex-col gap-4">
            {masteredTags.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-success">
                  Conceitos dominados
                </p>
                <div className="flex flex-wrap gap-2">
                  {masteredTags.map((tag) => (
                    <span
                      key={tag}
                      className="text-xs font-bold px-3 py-1.5 rounded-full bg-success-soft text-success"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {reviewTags.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border-hairline">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-warning">
                  Precisam de revisão
                </p>
                <div className="flex flex-wrap gap-2">
                  {reviewTags.map((tag) => (
                    <span
                      key={tag}
                      className="text-xs font-bold px-3 py-1.5 rounded-full bg-surface-butter text-butter-ink"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Sticky Actions */}
      <div className="fixed inset-x-0 bottom-0 z-30 bg-ground/90 backdrop-blur-md border-t border-border-hairline/70 px-5 py-4">
        <div className="max-w-md mx-auto flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onContinue}
            className="w-full h-14 rounded-full bg-[#C2410C] hover:bg-primary text-white font-display text-base font-bold shadow-soft transition-all active:scale-[0.98]"
          >
            Continuar
          </button>
          <button
            type="button"
            onClick={onReview}
            className="w-full h-12 rounded-full bg-surface hover:bg-surface-subtle text-ink font-display text-sm font-bold shadow-soft transition-all active:scale-[0.98]"
          >
            Rever respostas
          </button>
        </div>
      </div>
    </div>
  );
}
