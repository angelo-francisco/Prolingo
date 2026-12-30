import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useUiStore } from '@/src/stores/uiStore';
import { OwlMascot } from './OwlMascot';

const CONFETTI_COLORS = ['#E85B20', '#FBBF24', '#15803D', '#FB923C', '#171923'];

interface ToastViewportProps {
  /** Enable toast pop-in and confetti celebration animations. Defaults to true. */
  animated?: boolean;
}

export function ToastViewport({ animated = true }: ToastViewportProps) {
  const toast = useUiStore((s) => s.toast);
  const confettiKey = useUiStore((s) => s.confettiKey);

  return (
    <>
      {animated && confettiKey > 0 && (
        <div
          key={confettiKey}
          aria-hidden="true"
          className="fixed inset-x-0 top-0 z-50 pointer-events-none flex items-start justify-center gap-2 overflow-hidden h-56"
        >
          {Array.from({ length: 18 }).map((_, idx) => (
            <span
              key={idx}
              className="confetti-piece w-2.5 h-2.5 rounded-full"
              style={{
                backgroundColor: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
                animationDelay: `${idx * 0.035}s`,
              }}
            />
          ))}
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-ink text-white rounded-full shadow-float px-4 py-2.5 flex items-center gap-2.5 max-w-[92vw] ${animated ? 'animate-pop-in' : ''}`}
        >
          {toast.withOwl ? (
            <OwlMascot size="xs" />
          ) : toast.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          ) : null}
          <span className="text-xs sm:text-sm font-semibold truncate">{toast.message}</span>
        </div>
      )}
    </>
  );
}
