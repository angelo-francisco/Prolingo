import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { PrologOwl } from '@/src/lib/prolog-owl';
import { useUiStore } from '@/src/stores/uiStore';
import { ROUTES } from '@/src/types/navigation';

/**
 * Generates an organic, radial SVG path centered at (500, 500) in a 1000x1000 viewBox
 * matching the map-to-lesson white iris style.
 */
function buildOrganicIrisPath(cx = 500, cy = 500, baseRadius = 515, lobes = 18): string {
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < lobes; i += 1) {
    const angle = (i / lobes) * Math.PI * 2;
    const wobble =
      Math.sin(angle * 5 + 0.6) * 24 +
      Math.cos(angle * 3 - 0.9) * 18 +
      Math.sin(angle * 9 + 1.4) * 10;
    const r = baseRadius + wobble;
    points.push({
      x: Number((cx + Math.cos(angle) * r).toFixed(2)),
      y: Number((cy + Math.sin(angle) * r).toFixed(2)),
    });
  }

  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: Number(((a.x + b.x) / 2).toFixed(2)),
    y: Number(((a.y + b.y) / 2).toFixed(2)),
  });

  const start = mid(points[points.length - 1], points[0]);
  const segments: string[] = [`M ${start.x} ${start.y}`];
  for (let i = 0; i < points.length; i += 1) {
    const curr = points[i];
    const next = points[(i + 1) % points.length];
    const m = mid(curr, next);
    segments.push(`Q ${curr.x} ${curr.y} ${m.x} ${m.y}`);
  }
  segments.push('Z');
  return segments.join(' ');
}

/**
 * Persistent app-level transition overlay that bridges the Learning Map
 * and the Lesson Player smoothly across route unmounts:
 *  1. closing  — organic white iris contracts toward the tapped lesson node
 *  2. holding  — solid white canvas while the lesson route mounts & paints
 *  3. opening  — organic white iris expands back out, unveiling the lesson in motion
 */
export function LessonTransitionOverlay() {
  const navigate = useNavigate();
  const transition = useUiStore((s) => s.lessonTransition);
  const setPhase = useUiStore((s) => s.setLessonTransitionPhase);
  const clearTransition = useUiStore((s) => s.clearLessonTransition);
  const maskId = useId();
  const organicPath = useMemo(() => buildOrganicIrisPath(), []);
  const [showHoldingBadge, setShowHoldingBadge] = useState(false);

  const { phase, lessonId, lessonTitle, lessonReady, originX, originY } = transition;

  useEffect(() => {
    if (phase === 'idle') {
      setShowHoldingBadge(false);
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (phase === 'closing' && lessonId) {
      setShowHoldingBadge(false);
      const closeMs = prefersReducedMotion ? 50 : 560;
      const timer = window.setTimeout(() => {
        setPhase('holding');
        navigate(ROUTES.lesson(lessonId));
      }, closeMs);
      return () => window.clearTimeout(timer);
    }

    if (phase === 'holding') {
      // Only show a calm title badge on pure white if the lesson takes a moment to load.
      const badgeTimer = window.setTimeout(() => {
        setShowHoldingBadge(true);
      }, 220);

      // Safety fallback so a slow/failed load can never trap the user behind the curtain.
      const maxHoldTimer = window.setTimeout(() => {
        setPhase('opening');
      }, 4000);

      return () => {
        window.clearTimeout(badgeTimer);
        window.clearTimeout(maxHoldTimer);
      };
    }

    if (phase === 'opening') {
      setShowHoldingBadge(false);
      const openMs = prefersReducedMotion ? 60 : 540;
      const timer = window.setTimeout(() => {
        clearTransition();
      }, openMs);
      return () => window.clearTimeout(timer);
    }
  }, [phase, lessonId, navigate, setPhase, clearTransition]);

  // Open the white iris smoothly once the lesson route has finished mounting & loading.
  useEffect(() => {
    if (phase !== 'holding' || !lessonReady) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase('opening');
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [phase, lessonReady, setPhase]);

  if (phase === 'idle' || typeof document === 'undefined') return null;

  // Map the clicked viewport center lightly toward the SVG center for a grounded close.
  const originTransform =
    phase === 'closing'
      ? { transformOrigin: `${Math.round(originX * 10)}px ${Math.round(originY * 10)}px` }
      : { transformOrigin: '500px 500px' };

  return createPortal(
    <div
      role="presentation"
      aria-hidden="true"
      className={`fixed inset-0 z-50 overflow-hidden flex items-center justify-center pointer-events-none ${
        phase === 'holding' ? 'bg-white' : 'bg-transparent'
      }`}
    >
      {(phase === 'closing' || phase === 'opening') && (
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <mask id={maskId} maskUnits="userSpaceOnUse">
              <rect x="0" y="0" width="1000" height="1000" fill="white" />
              <g
                className={
                  phase === 'closing'
                    ? 'animate-iris-contract-lesson'
                    : 'animate-iris-expand'
                }
                style={originTransform}
              >
                <path d={organicPath} fill="black" />
              </g>
            </mask>
          </defs>

          <rect
            x="0"
            y="0"
            width="1000"
            height="1000"
            fill="#ffffff"
            mask={`url(#${maskId})`}
          />

          <g
            className={
              phase === 'closing'
                ? 'animate-iris-contract-lesson'
                : 'animate-iris-expand animate-iris-rim-fade'
            }
            style={originTransform}
          >
            <path
              d={organicPath}
              fill="none"
              stroke="#ffd9c7"
              strokeWidth="12"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      )}

      {phase === 'holding' && showHoldingBadge && (
        <div className="relative z-10 flex flex-col items-center gap-4 px-6 text-center animate-veil-badge-in">
          <PrologOwl state="fly" size={116} speed={1.15} message="" />
          {lessonTitle && (
            <p className="font-display text-lg font-bold text-ink">{lessonTitle}</p>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
