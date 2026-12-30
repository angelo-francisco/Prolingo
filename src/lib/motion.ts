import { useEffect, useRef, useState } from 'react';

export const MOTION_DURATIONS = {
  fast: 140,
  dropdown: 170,
  normal: 200,
  modal: 200,
  drawer: 260,
} as const;

export type MotionPreset =
  | 'dropdown-up'
  | 'dropdown-down'
  | 'pop'
  | 'fade-up'
  | 'fade'
  | 'drawer-up'
  | 'slide-right';

export type PresenceState = 'open' | 'closing' | 'closed';

const ENTER_CLASSES: Record<MotionPreset, string> = {
  'dropdown-up': 'animate-dropdown-up-in origin-bottom',
  'dropdown-down': 'animate-dropdown-down-in origin-top',
  pop: 'animate-pop-in',
  'fade-up': 'animate-fade-up',
  fade: 'animate-backdrop-in',
  'drawer-up': 'animate-drawer-up',
  'slide-right': 'animate-slide-in-right',
};

const EXIT_CLASSES: Record<MotionPreset, string> = {
  'dropdown-up': 'animate-dropdown-up-out origin-bottom pointer-events-none',
  'dropdown-down': 'animate-dropdown-down-out origin-top pointer-events-none',
  pop: 'animate-pop-out pointer-events-none',
  'fade-up': 'animate-fade-out pointer-events-none',
  fade: 'animate-backdrop-out pointer-events-none',
  'drawer-up': 'animate-drawer-down pointer-events-none',
  'slide-right': 'animate-fade-out pointer-events-none',
};

/**
 * Pure helper returning the Tailwind/CSS animation class for a given preset and state.
 * Returns an empty string when `animated` is false.
 */
export function getMotionClass(
  preset: MotionPreset,
  state: Exclude<PresenceState, 'closed'> = 'open',
  animated = true
): string {
  if (!animated) return '';
  return state === 'closing' ? EXIT_CLASSES[preset] : ENTER_CLASSES[preset];
}

/**
 * Pure helper returning enter duration/exit cleanup timing for a preset.
 */
export function getExitDurationMs(preset: MotionPreset, animated = true): number {
  if (!animated) return 0;
  switch (preset) {
    case 'dropdown-up':
    case 'dropdown-down':
      return MOTION_DURATIONS.dropdown;
    case 'drawer-up':
      return MOTION_DURATIONS.drawer;
    case 'pop':
      return MOTION_DURATIONS.modal;
    default:
      return MOTION_DURATIONS.fast;
  }
}

/**
 * Keeps an element mounted during its exit animation when `animated` is true.
 * When `animated` is false, mounts/unmounts instantaneously.
 */
export function useAnimatedPresence(
  open: boolean,
  exitDurationMs: number = MOTION_DURATIONS.dropdown,
  animated = true
): { shouldRender: boolean; state: PresenceState } {
  const [phase, setPhase] = useState<PresenceState>(open ? 'open' : 'closed');
  const prevOpenRef = useRef(open);

  useEffect(() => {
    if (!animated || exitDurationMs <= 0) {
      prevOpenRef.current = open;
      setPhase(open ? 'open' : 'closed');
      return;
    }

    if (open) {
      prevOpenRef.current = true;
      setPhase('open');
      return;
    }

    if (prevOpenRef.current) {
      prevOpenRef.current = false;
      setPhase('closing');
      const timer = window.setTimeout(() => {
        setPhase('closed');
      }, exitDurationMs);
      return () => window.clearTimeout(timer);
    }

    setPhase('closed');
  }, [open, exitDurationMs, animated]);

  if (!animated) {
    return {
      shouldRender: open,
      state: open ? 'open' : 'closed',
    };
  }

  const effectiveState: PresenceState = open ? 'open' : phase === 'open' ? 'closing' : phase;
  return {
    shouldRender: open || phase !== 'closed',
    state: effectiveState,
  };
}
