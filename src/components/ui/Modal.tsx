import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { MOTION_DURATIONS, getMotionClass, useAnimatedPresence } from '@/src/lib/motion';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
  /** Enable enter/exit animation. Defaults to true. */
  animated?: boolean;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidthClass = 'max-w-md',
  animated = true,
}: ModalProps) {
  const { shouldRender, state } = useAnimatedPresence(open, MOTION_DURATIONS.modal, animated);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!shouldRender || state === 'closed') return null;

  const backdropMotion = getMotionClass('fade', state, animated);
  const panelMotion = getMotionClass('pop', state, animated);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`fixed inset-0 z-50 bg-ink/40 backdrop-blur-[2px] flex items-center justify-center p-4 ${backdropMotion}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && open) onClose();
      }}
    >
      <div
        className={`bg-surface text-ink rounded-3xl shadow-float w-full ${maxWidthClass} p-6 flex flex-col gap-5 ${panelMotion}`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            {subtitle && (
              <p className="text-xs font-extrabold uppercase tracking-wider text-primary mb-1">
                {subtitle}
              </p>
            )}
            <h2 className="font-display text-2xl font-semibold text-ink leading-tight">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 rounded-full bg-surface-subtle text-muted hover:text-ink flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
