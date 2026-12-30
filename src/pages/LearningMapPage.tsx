import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Flame, Lock, Play, Star, Trophy, Zap } from 'lucide-react';
import {
  QUERY_KEYS,
  useClaimBonusMutation,
  useCourse,
  useUserProfile,
  useUserStats,
} from '@/src/hooks/queries';
import { repositories } from '@/src/services/repositories';
import { Avatar } from '@/src/components/ui/Avatar';
import { ErrorState, LoadingState } from '@/src/components/ui/States';
import { animateScrollToLesson, findNextFocusLesson } from '@/src/lib/mapNavigation';
import {
  PrologOwl,
  computeChapterOwlPlacements,
  stripLessonNumber,
  type MapOwlPlacement,
} from '@/src/lib/prolog-owl';
import { playSound } from '@/src/lib/soundEffects';
import { useUiStore } from '@/src/stores/uiStore';
import { formatNumberPt } from '@/src/engine/levelEngine';
import { ROUTES } from '@/src/types/navigation';
import type { Chapter, Lesson } from '@/src/types/domain';

// Shared 1:1 coordinate system between the SVG road and the circular node buttons.
const MAP_WIDTH = 360;
const ROW_HEIGHT = 196;

function getNodeCenter(offset: Lesson['offset'], index: number): { x: number; y: number } {
  const x = offset === 'left' ? 72 : offset === 'right' ? 288 : 180;
  const y = ROW_HEIGHT / 2 + index * ROW_HEIGHT;
  return { x, y };
}

const ChapterWindingPath = memo(function ChapterWindingPath({
  lessons,
  totalHeight,
}: {
  lessons: Lesson[];
  totalHeight: number;
}) {
  const { fullPath, completedSegments } = useMemo(() => {
    if (lessons.length < 2) {
      return { fullPath: '', completedSegments: [] as string[] };
    }
    const points = lessons.map((lesson, idx) => ({
      ...getNodeCenter(lesson.offset, idx),
      completed: lesson.status === 'completed',
    }));

    const full = points
      .map((pt, idx) => {
        if (idx === 0) return `M ${pt.x} ${pt.y}`;
        const prev = points[idx - 1];
        const midY = (prev.y + pt.y) / 2;
        return `C ${prev.x} ${midY}, ${pt.x} ${midY}, ${pt.x} ${pt.y}`;
      })
      .join(' ');

    const completed: string[] = [];
    for (let i = 1; i < points.length; i += 1) {
      if (points[i - 1].completed) {
        const prev = points[i - 1];
        const cur = points[i];
        const midY = (prev.y + cur.y) / 2;
        completed.push(
          `M ${prev.x} ${prev.y} C ${prev.x} ${midY}, ${cur.x} ${midY}, ${cur.x} ${cur.y}`
        );
      }
    }

    return { fullPath: full, completedSegments: completed };
  }, [lessons]);

  if (lessons.length < 2) return null;

  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none"
      width={MAP_WIDTH}
      height={totalHeight}
      viewBox={`0 0 ${MAP_WIDTH} ${totalHeight}`}
      fill="none"
    >
      <path d={fullPath} stroke="#EBE3DC" strokeWidth="8" strokeLinecap="round" />
      {completedSegments.map((seg, i) => (
        <path key={i} d={seg} stroke="#F6AD85" strokeWidth="8" strokeLinecap="round" />
      ))}
    </svg>
  );
});

const MapOwlMarker = memo(function MapOwlMarker({
  placement,
  isHovered,
  onHoverChange,
}: {
  placement: MapOwlPlacement;
  isHovered: boolean;
  onHoverChange: (lessonId: string | null, expectedId?: string) => void;
}) {
  const nodeCenter = getNodeCenter(
    placement.isOuter ? 'center' : placement.side === 'right' ? 'left' : 'right',
    placement.rowIndex
  );

  const owlX = placement.isOuter
    ? placement.side === 'right'
      ? MAP_WIDTH + 68
      : -68
    : placement.side === 'right'
    ? 282
    : 78;

  const showBubble = placement.bubbleMode === 'always' || isHovered;
  const bubblePosClass =
    placement.bubblePosition === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2';

  return (
    <div
      className={`absolute -translate-x-1/2 -translate-y-1/2 ${
        isHovered ? 'z-30' : 'z-10'
      } ${placement.isOuter ? 'hidden md:flex' : 'flex'} flex-col items-center`}
      style={{ left: owlX, top: nodeCenter.y }}
      onMouseEnter={
        placement.bubbleMode === 'hover' ? () => onHoverChange(placement.lessonId) : undefined
      }
      onMouseLeave={
        placement.bubbleMode === 'hover'
          ? () => onHoverChange(null, placement.lessonId)
          : undefined
      }
    >
      <div className="relative flex flex-col items-center">
        <div
          className={`absolute ${bubblePosClass} left-1/2 -translate-x-1/2 w-40 rounded-2xl bg-surface border-2 border-[#2b3a4a] shadow-[0_3px_0_#2b3a4a] px-3 py-1.5 text-center text-[11px] font-bold leading-snug text-ink pointer-events-none transition-opacity duration-150 ${
            showBubble ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {placement.message}
        </div>
        <PrologOwl
          state={placement.state}
          size={placement.size}
          message=""
          showShadow={true}
          label={`Inspetor Coruja (${placement.state})`}
        />
      </div>
    </div>
  );
});

const MapNode = memo(function MapNode({
  lesson,
  rowIndex,
  isHovered,
  isFocusTarget,
  focusRef,
  onSelect,
  onHoverChange,
}: {
  lesson: Lesson;
  rowIndex: number;
  isHovered: boolean;
  isFocusTarget: boolean;
  focusRef?: RefObject<HTMLDivElement | null>;
  onSelect: (lesson: Lesson, event: MouseEvent<HTMLButtonElement>) => void;
  onHoverChange: (lessonId: string | null, expectedId?: string) => void;
}) {
  const isCompleted = lesson.status === 'completed';
  const isCurrent = lesson.status === 'current';
  const isLocked = lesson.status === 'locked';
  const isSpecial = lesson.kind === 'special';
  const isBoss = lesson.kind === 'boss';
  const center = getNodeCenter(lesson.offset, rowIndex);
  const cleanTitle = stripLessonNumber(lesson.title);
  const cleanShortLabel = stripLessonNumber(lesson.shortLabel);
  const statusText = isCompleted ? 'Concluído' : isCurrent ? 'Disponível' : 'Bloqueado';
  const statusColor = isCompleted
    ? 'text-success'
    : isCurrent
    ? 'text-primary'
    : 'text-muted';
  const showBelow = rowIndex === 0;

  return (
    <div
      ref={isFocusTarget ? focusRef : undefined}
      data-lesson-id={lesson.id}
      data-next-lesson={isFocusTarget ? 'true' : undefined}
      className={`absolute -translate-x-1/2 -translate-y-1/2 ${
        isHovered ? 'z-50' : 'z-20'
      }`}
      style={{ left: center.x, top: center.y }}
      onMouseEnter={() => onHoverChange(lesson.id)}
      onMouseLeave={() => onHoverChange(null, lesson.id)}
    >
      {/* Anchor wrapper strictly wraps the circle so its geometric center sits at (center.x, center.y). */}
      <div className="relative flex items-center justify-center">
        {isCurrent && !isHovered && (
          <span className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-surface text-primary shadow-soft whitespace-nowrap pointer-events-none">
            {isSpecial ? 'Bónus disponível' : 'Começar agora'}
          </span>
        )}

        {isHovered && (
          <div
            role="tooltip"
            className={`absolute left-1/2 -translate-x-1/2 z-40 w-56 bg-surface rounded-2xl shadow-float border border-border-hairline px-4 py-3 text-left pointer-events-none animate-pop-in ${
              showBelow ? 'top-full mt-12' : 'bottom-full mb-10'
            }`}
          >
            <p className={`text-[10px] font-extrabold uppercase tracking-wider ${statusColor}`}>
              {statusText}
            </p>
            <p className="font-display text-sm font-bold text-ink leading-snug mt-0.5">
              {cleanTitle}
            </p>
            <p className="text-xs font-bold text-muted tabular-nums mt-1.5">
              +{lesson.xpReward} XP
              {lesson.kind !== 'special'
                ? ` · ${lesson.questions.length} exercícios · ~${lesson.estimatedMinutes} min`
                : ' · Recompensa especial'}
            </p>
          </div>
        )}

        {isCurrent && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-primary/25 animate-pulse-ring pointer-events-none"
          />
        )}

        <button
          type="button"
          onClick={(e) => onSelect(lesson, e)}
          onFocus={() => onHoverChange(lesson.id)}
          onBlur={() => onHoverChange(null, lesson.id)}
          aria-label={`${cleanTitle} (${
            isCompleted ? 'Concluído' : isCurrent ? 'Atual' : 'Bloqueado'
          }) · +${lesson.xpReward} XP`}
          className={`relative z-10 rounded-full flex items-center justify-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/30 cursor-pointer ${
            isCompleted
              ? 'node-success w-16 h-16 bg-success text-white'
              : isSpecial && isCurrent
              ? 'node-special w-20 h-20 text-white'
              : isSpecial && isLocked
              ? 'node-locked w-16 h-16 bg-surface text-muted'
              : isCurrent
              ? 'node-primary w-20 h-20 bg-primary text-white'
              : isBoss
              ? 'node-locked w-[76px] h-[76px] bg-surface text-muted'
              : 'node-locked w-16 h-16 bg-surface text-muted'
          }`}
        >
          {isCompleted ? (
            <Check className="w-8 h-8 stroke-[3]" />
          ) : isSpecial ? (
            isCurrent ? (
              <Star className="w-8 h-8 fill-white" />
            ) : (
              <Lock className="w-6 h-6" />
            )
          ) : isBoss ? (
            <Trophy className={`w-8 h-8 ${isCurrent ? 'text-white' : 'text-amber-600/70'}`} />
          ) : isCurrent ? (
            <Play className="w-9 h-9 fill-white ml-1" />
          ) : (
            <Lock className="w-6 h-6" />
          )}
        </button>

        <span
          className={`absolute top-full mt-2.5 left-1/2 -translate-x-1/2 text-xs font-extrabold px-3.5 py-1 rounded-full bg-surface shadow-soft whitespace-nowrap pointer-events-none ${
            isCompleted
              ? 'text-success'
              : isSpecial && isCurrent
              ? 'text-butter-ink bg-surface-butter'
              : isLocked
              ? 'text-muted'
              : 'text-ink'
          }`}
        >
          {cleanShortLabel}
        </span>
      </div>
    </div>
  );
});

const ChapterSection = memo(function ChapterSection({
  chapter,
  chapterIndex,
  reloadSeed,
  hoveredLessonId,
  hoveredOwlId,
  focusLessonId,
  focusRef,
  eagerLayout,
  onSelectLesson,
  onHoverLesson,
  onHoverOwl,
}: {
  chapter: Chapter;
  chapterIndex: number;
  reloadSeed: number;
  hoveredLessonId: string | null;
  hoveredOwlId: string | null;
  focusLessonId: string | null;
  focusRef: RefObject<HTMLDivElement | null>;
  eagerLayout: boolean;
  onSelectLesson: (lesson: Lesson, event: MouseEvent<HTMLButtonElement>) => void;
  onHoverLesson: (lessonId: string | null, expectedId?: string) => void;
  onHoverOwl: (lessonId: string | null, expectedId?: string) => void;
}) {
  const chapterLessons = useMemo(
    () => chapter.units.flatMap((u) => u.lessons),
    [chapter.units]
  );
  const chapterCompleted = useMemo(
    () => chapterLessons.filter((l) => l.status === 'completed').length,
    [chapterLessons]
  );
  const owlPlacements = useMemo(
    () => computeChapterOwlPlacements(chapterLessons, chapterIndex, reloadSeed),
    [chapterLessons, chapterIndex, reloadSeed]
  );

  const isAltBg = chapterIndex % 2 === 1;
  const totalHeight = Math.max(ROW_HEIGHT, chapterLessons.length * ROW_HEIGHT);
  const badgeColor =
    chapterIndex === 0
      ? 'text-primary'
      : chapterIndex === 1
      ? 'text-warning'
      : 'text-ink';

  return (
    <section
      aria-label={chapter.kicker}
      className={`${eagerLayout ? '' : 'chapter-perf-section '}w-full pt-12 pb-24 px-4 overflow-x-clip ${
        chapterIndex > 0 ? 'border-t border-border-hairline' : ''
      } ${isAltBg ? 'bg-surface-subtle/50' : ''}`}
    >
      <div className="max-w-xl mx-auto text-center flex flex-col items-center gap-2 mb-10">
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

      <div className="relative mx-auto" style={{ width: MAP_WIDTH, height: totalHeight }}>
        <ChapterWindingPath lessons={chapterLessons} totalHeight={totalHeight} />
        <div className="relative z-10 w-full h-full">
          {owlPlacements.map((placement) => (
            <MapOwlMarker
              key={`owl-${placement.lessonId}`}
              placement={placement}
              isHovered={hoveredOwlId === placement.lessonId}
              onHoverChange={onHoverOwl}
            />
          ))}
          {chapterLessons.map((lesson, idx) => {
            const isFocusTarget = focusLessonId === lesson.id;
            return (
              <MapNode
                key={lesson.id}
                lesson={lesson}
                rowIndex={idx}
                isHovered={hoveredLessonId === lesson.id}
                isFocusTarget={isFocusTarget}
                focusRef={isFocusTarget ? focusRef : undefined}
                onSelect={onSelectLesson}
                onHoverChange={onHoverLesson}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
});

export interface LearningMapPageProps {
  /** Enable Duolingo-style accelerated trail auto-scroll. Defaults to true. */
  animated?: boolean;
}

export function LearningMapPage({ animated = true }: LearningMapPageProps) {
  const queryClient = useQueryClient();
  const { data: course, isLoading, isError, refetch } = useCourse();
  const { data: stats } = useUserStats();
  const { data: profile } = useUserProfile();
  const claimBonusMutation = useClaimBonusMutation();
  const showToast = useUiStore((s) => s.showToast);
  const triggerConfetti = useUiStore((s) => s.triggerConfetti);
  const startLessonTransition = useUiStore((s) => s.startLessonTransition);
  const transitionPhase = useUiStore((s) => s.lessonTransition.phase);

  const [hoveredLessonId, setHoveredLessonId] = useState<string | null>(null);
  const [hoveredOwlId, setHoveredOwlId] = useState<string | null>(null);
  const [reloadSeed] = useState(() => Math.floor(Math.random() * 1000));
  const nextLessonRef = useRef<HTMLDivElement | null>(null);
  const hasAutoScrolledRef = useRef(false);

  const nextFocus = useMemo(() => findNextFocusLesson(course), [course]);

  useEffect(() => {
    if (isLoading || !course || !nextFocus || hasAutoScrolledRef.current) return;
    const targetEl = nextLessonRef.current;
    if (!targetEl) return;

    let cancelScroll: (() => void) | null = null;
    let rafId = 0;

    // Brief entrance pause lets the map settle at the top before sweeping down the trail.
    const startDelayMs = animated ? 180 : 0;
    const timerId = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(() => {
        if (hasAutoScrolledRef.current || !nextLessonRef.current) return;
        hasAutoScrolledRef.current = true;
        cancelScroll = animateScrollToLesson(nextLessonRef.current, { animated });
      });
    }, startDelayMs);

    return () => {
      window.clearTimeout(timerId);
      if (rafId) window.cancelAnimationFrame(rafId);
      cancelScroll?.();
    };
  }, [animated, course, isLoading, nextFocus]);

  const { totalLessonsCount, totalCompleted } = useMemo(() => {
    if (!course) return { totalLessonsCount: 0, totalCompleted: 0 };
    let count = 0;
    let done = 0;
    for (const ch of course.chapters) {
      for (const u of ch.units) {
        for (const l of u.lessons) {
          count += 1;
          if (l.status === 'completed') done += 1;
        }
      }
    }
    return { totalLessonsCount: count, totalCompleted: done };
  }, [course]);

  const handleHoverLesson = useCallback((lessonId: string | null, expectedId?: string) => {
    if (lessonId !== null) {
      setHoveredLessonId(lessonId);
    } else if (expectedId !== undefined) {
      setHoveredLessonId((cur) => (cur === expectedId ? null : cur));
    } else {
      setHoveredLessonId(null);
    }
  }, []);

  const handleHoverOwl = useCallback((lessonId: string | null, expectedId?: string) => {
    if (lessonId !== null) {
      setHoveredOwlId(lessonId);
    } else if (expectedId !== undefined) {
      setHoveredOwlId((cur) => (cur === expectedId ? null : cur));
    } else {
      setHoveredOwlId(null);
    }
  }, []);

  const handleNodeClick = useCallback(
    async (lesson: Lesson, event: MouseEvent<HTMLButtonElement>) => {
      if (lesson.kind === 'special') {
        if (lesson.status === 'locked') {
          showToast(
            lesson.id === 'l-estrela-2'
              ? 'Derrota o Chefe de Backtracking para desbloquear este Desafio Estrela.'
              : 'Conclui Consultas Simples para desbloquear este Desafio Estrela.'
          );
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
          showToast(
            err instanceof Error ? err.message : 'Não foi possível resgatar o bónus.',
            'error'
          );
        }
        return;
      }

      if (lesson.status === 'locked') {
        showToast('Completa o nível anterior para desbloquear esta lição.');
        return;
      }

      if (transitionPhase !== 'idle') return;
      const rect = event.currentTarget.getBoundingClientRect();
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const rawX = ((rect.left + rect.width / 2) / vw) * 100;
      const rawY = ((rect.top + rect.height / 2) / vh) * 100;
      // Blend slightly toward center so the organic iris stays balanced on ultrawide/mobile viewports.
      const originX = Math.max(28, Math.min(72, 50 + (rawX - 50) * 0.45));
      const originY = Math.max(28, Math.min(72, 50 + (rawY - 50) * 0.45));

      playSound('pair_match');
      void import('@/src/pages/LessonPlayerPage');
      void queryClient.prefetchQuery({
        queryKey: QUERY_KEYS.lesson(lesson.id),
        queryFn: () => repositories.learning.getLessonById(lesson.id),
        staleTime: 60_000,
      });
      startLessonTransition({
        lessonId: lesson.id,
        lessonTitle: stripLessonNumber(lesson.title),
        originX,
        originY,
      });
    },
    [claimBonusMutation, queryClient, showToast, startLessonTransition, transitionPhase, triggerConfetti]
  );

  if (isLoading) return <LoadingState message="A preparar o mapa de aventura..." />;
  if (isError || !course) return <ErrorState onRetry={() => void refetch()} />;

  return (
    <div className="w-full flex flex-col overflow-x-clip">
      {/* Floating HUD (no lives/hearts) */}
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
                {totalCompleted}/{totalLessonsCount}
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
          </div>
        </div>
      </div>

      {course.chapters.map((chapter, idx) => {
        const chapterContainsHoveredLesson =
          hoveredLessonId !== null &&
          chapter.units.some((u) => u.lessons.some((l) => l.id === hoveredLessonId));
        const chapterContainsHoveredOwl =
          hoveredOwlId !== null &&
          chapter.units.some((u) => u.lessons.some((l) => l.id === hoveredOwlId));
        const chapterHasFocus = nextFocus?.chapterIndex === idx;
        const eagerLayout = nextFocus ? idx <= nextFocus.chapterIndex : idx === 0;

        return (
          <ChapterSection
            key={chapter.id}
            chapter={chapter}
            chapterIndex={idx}
            reloadSeed={reloadSeed}
            hoveredLessonId={chapterContainsHoveredLesson ? hoveredLessonId : null}
            hoveredOwlId={chapterContainsHoveredOwl ? hoveredOwlId : null}
            focusLessonId={chapterHasFocus ? nextFocus.lessonId : null}
            focusRef={nextLessonRef}
            eagerLayout={eagerLayout}
            onSelectLesson={handleNodeClick}
            onHoverLesson={handleHoverLesson}
            onHoverOwl={handleHoverOwl}
          />
        );
      })}
    </div>
  );
}
