import type { Course } from '@/src/types/domain';

export interface NextFocusLesson {
  lessonId: string;
  chapterIndex: number;
}

/**
 * Finds the next lesson the learner should complete when opening the learning map.
 * Prioritizes playable lessons (`kind !== 'special'`) with `status === 'current'`,
 * falling back to any `'current'` node (e.g. an unclaimed star reward after finishing
 * every regular lesson). Returns `null` when all nodes are completed or locked.
 */
export function findNextFocusLesson(course: Course | undefined): NextFocusLesson | null {
  if (!course) return null;

  let fallbackSpecial: NextFocusLesson | null = null;

  for (let chapterIndex = 0; chapterIndex < course.chapters.length; chapterIndex += 1) {
    const chapter = course.chapters[chapterIndex];
    for (const unit of chapter.units) {
      for (const lesson of unit.lessons) {
        if (lesson.status !== 'current') continue;
        if (lesson.kind !== 'special') {
          return { lessonId: lesson.id, chapterIndex };
        }
        if (!fallbackSpecial) {
          fallbackSpecial = { lessonId: lesson.id, chapterIndex };
        }
      }
    }
  }

  return fallbackSpecial;
}

/**
 * Computes an adaptive scroll duration that stays brisk on long trails by
 * scaling with sqrt(distance) instead of linearly (faster cruise speed on long maps).
 */
export function computeTrailScrollDuration(distancePx: number): number {
  const absDistance = Math.abs(distancePx);
  if (absDistance < 28) return 0;
  return Math.round(Math.min(1850, Math.max(520, 460 + Math.sqrt(absDistance) * 24)));
}

/**
 * Symmetric-launch, high-speed-cruise, velvety-landing easing curve inspired by
 * Duolingo's map traversal animation.
 */
export function easeDuolingoTrail(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  if (x < 0.5) {
    return 8 * x * x * x * x;
  }
  const inv = -2 * x + 2;
  return 1 - (inv * inv * inv * inv) / 2;
}

/**
 * Finds the nearest vertically scrollable ancestor (e.g. AppShell's desktop rail
 * content container), returning null when the document window itself scrolls.
 */
export function getScrollContainer(element: HTMLElement): HTMLElement | null {
  let parent = element.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      parent.scrollHeight > parent.clientHeight + 2
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

/**
 * Runs a cancelable, accelerated trail scroll animation centering `targetEl`
 * inside its active scroll container. Returns a cleanup function that stops
 * the animation and detaches user-interrupt listeners.
 */
export function animateScrollToLesson(
  targetEl: HTMLElement,
  options: { animated?: boolean; onArrive?: () => void } = {}
): () => void {
  const animated = options.animated ?? true;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const container = getScrollContainer(targetEl);
  const currentTop = container ? container.scrollTop : window.scrollY;
  const viewportHeight = container ? container.clientHeight : window.innerHeight;
  const maxScroll = container
    ? Math.max(0, container.scrollHeight - container.clientHeight)
    : Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

  const targetRect = targetEl.getBoundingClientRect();
  const containerTop = container ? container.getBoundingClientRect().top : 0;
  const rawTargetTop =
    currentTop + (targetRect.top - containerTop) - viewportHeight / 2 + targetRect.height / 2;
  const targetTop = Math.max(0, Math.min(maxScroll, rawTargetTop));
  const distance = targetTop - currentTop;

  const applyScrollTop = (y: number) => {
    if (container) {
      container.scrollTop = y;
    } else {
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    }
  };

  if (Math.abs(distance) < 28) {
    options.onArrive?.();
    return () => undefined;
  }

  if (!animated || prefersReducedMotion) {
    applyScrollTop(targetTop);
    options.onArrive?.();
    return () => undefined;
  }

  const duration = computeTrailScrollDuration(distance);
  let rafId = 0;
  let cancelled = false;
  let startTime: number | null = null;

  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    detachListeners();
  };

  const interruptEvents: (keyof WindowEventMap)[] = [
    'wheel',
    'touchstart',
    'pointerdown',
    'keydown',
  ];

  const detachListeners = () => {
    for (const evt of interruptEvents) {
      window.removeEventListener(evt, stop);
    }
  };

  for (const evt of interruptEvents) {
    window.addEventListener(evt, stop, { passive: true, once: true });
  }

  const step = (now: number) => {
    if (cancelled) return;
    if (startTime === null) startTime = now;
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = easeDuolingoTrail(progress);
    applyScrollTop(currentTop + distance * eased);

    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      stop();
      options.onArrive?.();
    }
  };

  rafId = window.requestAnimationFrame(step);
  return stop;
}

