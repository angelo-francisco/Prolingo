import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import { PrologOwl } from '@/src/lib/prolog-owl';
import { playSound } from '@/src/lib/soundEffects';

interface WhiteIrisOverlayProps {
  open: boolean;
  /** Optional greeting shown with centered grow-in owl after the screen turns white. */
  owlMessage?: string;
  /** Button label shown beneath the centered owl when owlMessage is present. */
  ctaLabel?: string;
  ariaLabel?: string;
  onComplete: () => void;
}

/**
 * Generates an organic, non-smooth radial closed SVG path centered at (500, 500)
 * in a 1000x1000 viewBox so the inward white iris fill feels playful and textured.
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

export function WhiteIrisOverlay({
  open,
  owlMessage,
  ctaLabel = 'Começar lição',
  ariaLabel = 'A iniciar lição no Prolingo',
  onComplete,
}: WhiteIrisOverlayProps) {
  const hasOwlStep = Boolean(owlMessage);
  const [phase, setPhase] = useState<'iris' | 'sealed' | 'owl'>('iris');
  const completedRef = useRef(false);
  const maskId = useId();
  const organicPath = useMemo(() => buildOrganicIrisPath(), []);

  useEffect(() => {
    if (!open) {
      setPhase('iris');
      completedRef.current = false;
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const irisMs = prefersReducedMotion ? 80 : 960;

    if (!hasOwlStep) {
      const sealTimer = window.setTimeout(() => {
        setPhase('sealed');
      }, irisMs);
      const finishTimer = window.setTimeout(() => {
        if (!completedRef.current) {
          completedRef.current = true;
          onComplete();
        }
      }, irisMs + (prefersReducedMotion ? 40 : 90));

      return () => {
        window.clearTimeout(sealTimer);
        window.clearTimeout(finishTimer);
      };
    }

    const owlHoldMs = prefersReducedMotion ? 1100 : 1950;
    const owlTimer = window.setTimeout(() => {
      setPhase('owl');
      playSound('owl_chirp');
    }, irisMs);

    const finishTimer = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
    }, irisMs + owlHoldMs);

    return () => {
      window.clearTimeout(owlTimer);
      window.clearTimeout(finishTimer);
    };
  }, [open, hasOwlStep, onComplete]);

  if (!open || typeof document === 'undefined') return null;

  const handleManualContinue = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      className={`fixed inset-0 z-50 overflow-hidden flex items-center justify-center transition-colors duration-200 ${
        phase === 'owl' || phase === 'sealed' ? 'bg-white' : 'bg-transparent'
      }`}
    >
      {phase === 'iris' && (
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 1000"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <mask id={maskId} maskUnits="userSpaceOnUse">
              <rect x="0" y="0" width="1000" height="1000" fill="white" />
              <g className="animate-iris-contract">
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

          <g className="animate-iris-contract">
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

      {phase === 'owl' && owlMessage && (
        <div className="relative z-10 px-6 max-w-md w-full flex flex-col items-center text-center gap-6 animate-owl-grow">
          <PrologOwl state="happy" size={212} speed={1.05} message={owlMessage} />

          <button
            type="button"
            onClick={handleManualContinue}
            className="btn-tactile-primary bg-primary hover:bg-primary-hover text-white font-display font-semibold text-sm px-6 py-3 rounded-2xl whitespace-nowrap shrink-0 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>,
    document.body
  );
}
