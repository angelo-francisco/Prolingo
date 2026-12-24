import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Flame, Heart, Lock, Play, Star, Trophy, Zap } from 'lucide-react';
import {
  useClaimBonusMutation,
  useCourse,
  useUserProfile,
  useUserStats,
} from '@/src/hooks/queries';
import { Avatar } from '@/src/components/ui/Avatar';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { Modal } from '@/src/components/ui/Modal';
import { Button } from '@/src/components/ui/Button';
import { ErrorState, LoadingState } from '@/src/components/ui/States';
import { useUiStore } from '@/src/stores/uiStore';
import { formatNumberPt } from '@/src/engine/levelEngine';
import { ROUTES } from '@/src/types/navigation';
import type { Chapter, Lesson } from '@/src/types/domain';

const OWL_TIPS = [
  'Mais uma lição para dominar unificação!',
  'Dica: variáveis em Prolog começam com MAIÚSCULA.',
  'Mantém a tua ofensiva ativa todos os dias.',
  'Átomos como tom e ana começam em minúsculas.',
];

function getNodeX(offset: Lesson['offset']): number {
  if (offset === 'left') return 110;
  if (offset === 'right') return 290;
  return 200;
}

function ChapterWindingPath({ lessons }: { lessons: Lesson[] }) {
  if (lessons.length < 2) return null;

  const stepY = 148;
  const startY = 64;
  const totalHeight = startY * 2 + (lessons.length - 1) * stepY;

  const points = lessons.map((lesson, idx) => ({
    x: getNodeX(lesson.offset),
    y: startY + idx * stepY,
    completed: lesson.status === 'completed',
  }));

  const fullPath = points
    .map((pt, idx) => {
      if (idx === 0) return `M ${pt.x} ${pt.y}`;
      const prev = points[idx - 1];
      const midY = (prev.y + pt.y) / 2;
      return `C ${prev.x} ${midY}, ${pt.x} ${midY}, ${pt.x} ${pt.y}`;
    })
    .join(' ');

  const completedSegments: string[] = [];
  for (let i = 1; i < points.length; i += 1) {
    if (points[i - 1].completed) {
      const prev = points[i - 1];
      const cur = points[i];
      const midY = (prev.y + cur.y) / 2;
      completedSegments.push(`M ${prev.x} ${prev.y} C ${prev.x} ${midY}, ${cur.x} ${midY}, ${cur.x} ${cur.y}`);
    }
  }

  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none"
      viewBox={`0 0 400 ${totalHeight}`}
      preserveAspectRatio="none"
      fill="none"
    >
      <path d={fullPath} stroke="#EBE3DC" strokeWidth="6" strokeLinecap="round" />
      {completedSegments.map((seg, i) => (
        <path key={i} d={seg} stroke="#F6AD85" strokeWidth="6" strokeLinecap="round" />
      ))}
    </svg>
  );
}

export function LearningMapPage() {
  const navigate = useNavigate();
  const { data: course, isLoading, isError, refetch } = useCourse();
  const { data: stats } = useUserStats();
  const { data: profile } = useUserProfile();
  const claimBonusMutation = useClaimBonusMutation();
  const showToast = useUiStore((s) => s.showToast);
  const triggerConfetti = useUiStore((s) => s.triggerConfetti);

  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const [tipIndex, setTipIndex] = useState(0);

  if (isLoading) return <LoadingState message="A preparar o mapa de aventura..." />;
  if (isError || !course) return <ErrorState onRetry={() => void refetch()} />;

  const allLessons = course.chapters.flatMap((c) => c.units.flatMap((u) => u.lessons));
  const totalCompleted = allLessons.filter((l) => l.status === 'completed').length;

  async function handleNodeClick(lesson: Lesson) {
    if (lesson.kind === 'special') {
      if (lesson.status === 'locked') {
        showToast('Conclui o Nível 2 para desbloquear este Desafio Estrela.');
        return;
      }
      if (lesson.status === 'completed') {
        showToast('Já recolheste a recompensa deste Desafio Estrela.');
        return;
      }
      try {
        const res = await claimBonusMutation.mutateAsync(lesson.id);
        if (res.xpEarned > 0) {
          triggerConfetti();
          showToast(`Desafio Estrela aberto! +${res.xpEarned} XP`, 'success', true);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Não foi possível resgatar o bónus.', 'error');
      }
      return;
    }
    setSelectedLesson(lesson);
  }

  function getOffsetClass(offset: Lesson['offset']) {
    if (offset === 'left') return '-translate-x-14 sm:-translate-x-24';
    if (offset === 'right') return 'translate-x-14 sm:translate-x-24';
    return '';
  }

  function renderNode(lesson: Lesson, showOwlCompanion: boolean) {
    // STRICT CHECKMARK RULE: Only completed lessons/claimed bonuses show Check.
    const isCompleted = lesson.status === 'completed';
    const isCurrent = lesson.status === 'current';
    const isLocked = lesson.status === 'locked';
    const isSpecial = lesson.kind === 'special';
    const isBoss = lesson.kind === 'boss';

    return (
      <div
        key={lesson.id}
        className={`relative flex flex-col items-center gap-2.5 ${getOffsetClass(lesson.offset)}`}
      >
        {showOwlCompanion && isCurrent && !isSpecial && (
          <button
            type="button"
            onClick={() => setTipIndex((i) => (i + 1) % OWL_TIPS.length)}
            className="hidden md:flex items-center gap-3 bg-surface rounded-2xl p-2.5 pr-4 shadow-soft absolute left-full ml-8 top-6 w-56 text-left animate-float-slow hover:scale-[1.02] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <OwlMascot size="md" />
            <p className="text-xs font-semibold text-ink leading-snug">{OWL_TIPS[tipIndex]}</p>
          </button>
        )}

        {isCurrent && (
          <span className="text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-surface text-primary shadow-soft">
            {isSpecial ? 'Bónus disponível' : 'Começar agora'}
          </span>
        )}

        <div className="relative flex items-center justify-center">
          {isCurrent && (
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-primary/25 animate-pulse-ring"
            />
          )}

          <button
            type="button"
            onClick={() => void handleNodeClick(lesson)}
            aria-label={`${lesson.title} (${
              isCompleted ? 'Concluído' : isCurrent ? 'Atual' : 'Bloqueado'
            })`}
            className={`relative z-10 rounded-full flex items-center justify-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/30 cursor-pointer ${
              isCompleted
                ? 'node-success w-16 h-16 bg-success text-white'
                : isSpecial && isCurrent
                ? 'node-special w-20 h-20 text-white'
                : isSpecial && isLocked
                ? 'node-locked w-16 h-16 bg-surface text-muted'
                : isCurrent
                ? 'node-primary w-24 h-24 bg-primary text-white'
                : isBoss
                ? 'node-locked w-22 h-22 bg-surface text-muted'
                : 'node-locked w-16 h-16 bg-surface text-muted'
            }`}
          >
            {isCompleted ? (
              <Check className="w-8 h-8 stroke-[3]" />
            ) : isSpecial ? (
              isCurrent ? (
                <Star className="w-9 h-9 fill-white" />
              ) : (
                <Lock className="w-6 h-6" />
              )
            ) : isBoss ? (
              <Trophy className={`w-9 h-9 ${isCurrent ? 'text-white' : 'text-amber-600/70'}`} />
            ) : isCurrent ? (
              <Play className="w-10 h-10 fill-white ml-1" />
            ) : (
              <Lock className="w-6 h-6" />
            )}
          </button>
        </div>

        <span
          className={`text-xs font-extrabold px-3.5 py-1.5 rounded-full bg-surface shadow-soft whitespace-nowrap ${
            isCompleted
              ? 'text-success'
              : isSpecial && isCurrent
              ? 'text-butter-ink bg-surface-butter'
              : isLocked
              ? 'text-muted'
              : 'text-ink'
          }`}
        >
          {lesson.shortLabel}
        </span>
      </div>
    );
  }

  function renderChapter(chapter: Chapter, chapterIndex: number) {
    const chapterLessons = chapter.units.flatMap((u) => u.lessons);
    const chapterCompleted = chapterLessons.filter((l) => l.status === 'completed').length;
    const isAltBg = chapterIndex % 2 === 1;
    const badgeColor =
      chapterIndex === 0
        ? 'text-primary'
        : chapterIndex === 1
        ? 'text-warning'
        : 'text-ink';

    return (
      <section
        key={chapter.id}
        aria-label={chapter.kicker}
        className={`w-full pt-12 pb-20 px-4 ${
          chapterIndex > 0 ? 'border-t border-border-hairline' : ''
        } ${isAltBg ? 'bg-surface-subtle/50' : ''}`}
      >
        <div className="max-w-xl mx-auto text-center flex flex-col items-center gap-2 mb-12">
          <span
            className={`text-[11px] font-extrabold uppercase tracking-wider px-3.5 py-1.5 rounded-full bg-surface shadow-soft ${badgeColor}`}
          >
            {chapter.kicker}
          </span>
          {chapterIndex === 0 ? (
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink text-balance mt-1">
              {chapter.title}
            </h1>
          ) : (
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink text-balance mt-1">
              {chapter.title}
            </h2>
          )}
          <p className="text-sm sm:text-base font-medium text-muted">
            {chapterCompleted} de {chapterLessons.length} concluídos ·{' '}
            <code className="font-code text-xs sm:text-sm text-primary font-semibold">
              {chapter.queryTag}
            </code>
          </p>
        </div>

        <div className="relative max-w-xl mx-auto flex flex-col items-center">
          <ChapterWindingPath lessons={chapterLessons} />
          <div className="relative z-10 w-full flex flex-col items-center gap-12 py-4">
            {chapterLessons.map((lesson) => renderNode(lesson, true))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="w-full flex flex-col">
      {/* Floating HUD */}
      <div className="sticky top-0 z-30 px-4 sm:px-6 lg:px-8 py-3 pointer-events-none">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <Link
            to={ROUTES.profile}
            className="pointer-events-auto lg:invisible bg-surface shadow-soft rounded-full p-1 pr-3 flex items-center gap-2 hover:-translate-y-0.5 transition-transform"
          >
            <Avatar
              avatarKey={profile?.avatarKey ?? 'owl'}
              photoURL={profile?.photoURL}
              name={profile?.displayName ?? 'Estudante'}
              size="sm"
            />
            <span className="text-xs font-extrabold text-ink hidden sm:inline">
              {profile?.displayName.split(' ')[0] ?? 'Estudante'}
            </span>
          </Link>

          <div className="pointer-events-auto flex items-center gap-2">
            <div
              className="bg-surface shadow-soft rounded-full px-3.5 py-2 flex items-center gap-1.5 text-xs font-extrabold tabular-nums"
              title="Progresso total"
            >
              <Check className="w-4 h-4 text-success stroke-[3]" />
              <span>
                {totalCompleted}/{allLessons.length}
              </span>
            </div>
            <div
              className="bg-surface shadow-soft rounded-full px-3.5 py-2 flex items-center gap-1.5 text-xs font-extrabold tabular-nums"
              title="Ofensiva atual"
            >
              <Flame className="w-4 h-4 text-primary fill-primary" />
              <span>{stats?.streakDays ?? 0}</span>
            </div>
            <div
              className="bg-surface shadow-soft rounded-full px-3.5 py-2 flex items-center gap-1.5 text-xs font-extrabold tabular-nums"
              title="XP total"
            >
              <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
              <span>{formatNumberPt(stats?.totalXp ?? 0)} XP</span>
            </div>
            <div
              className="bg-surface shadow-soft rounded-full px-3.5 py-2 flex items-center gap-1.5 text-xs font-extrabold tabular-nums"
              title="Vidas restantes"
            >
              <Heart className="w-4 h-4 text-error fill-error" />
              <span>{stats?.hearts ?? 5}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Render ALL 3 chapters (12 levels total) */}
      {course.chapters.map((chapter, idx) => renderChapter(chapter, idx))}

      {/* Lesson Preview Modal */}
      <Modal
        open={Boolean(selectedLesson)}
        onClose={() => setSelectedLesson(null)}
        subtitle={
          selectedLesson
            ? selectedLesson.status === 'completed'
              ? `Concluído · +${selectedLesson.xpReward} XP`
              : selectedLesson.status === 'current'
              ? `Lição Atual · +${selectedLesson.xpReward} XP`
              : 'Bloqueado · Completa o nível anterior'
            : undefined
        }
        title={selectedLesson?.title ?? ''}
      >
        {selectedLesson && (
          <div className="flex flex-col gap-4">
            <pre className="font-code text-xs sm:text-sm bg-ground text-ink rounded-2xl p-4 overflow-x-auto border border-border-hairline">
              {selectedLesson.codePreview}
            </pre>
            <p className="text-sm text-muted leading-relaxed">{selectedLesson.description}</p>
            <p className="text-xs font-bold text-muted">
              {selectedLesson.questions.length} exercícios · ~{selectedLesson.estimatedMinutes} min
            </p>
            {selectedLesson.status === 'locked' ? (
              <Button variant="surface" fullWidth onClick={() => setSelectedLesson(null)}>
                Voltar ao mapa
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => {
                  const target = ROUTES.lesson(selectedLesson.id);
                  setSelectedLesson(null);
                  navigate(target);
                }}
              >
                <Play className="w-4 h-4 fill-white" />
                {selectedLesson.status === 'completed' ? 'Praticar novamente' : 'Iniciar lição'}
              </Button>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
