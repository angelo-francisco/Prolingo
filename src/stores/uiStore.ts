import { create } from 'zustand';

export type ToastTone = 'default' | 'success' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  withOwl?: boolean;
}

export type LessonTransitionPhase = 'idle' | 'closing' | 'holding' | 'opening';

export interface LessonTransitionState {
  phase: LessonTransitionPhase;
  lessonId: string | null;
  lessonTitle: string | null;
  lessonReady: boolean;
  originX: number;
  originY: number;
}

const IDLE_LESSON_TRANSITION: LessonTransitionState = {
  phase: 'idle',
  lessonId: null,
  lessonTitle: null,
  lessonReady: false,
  originX: 50,
  originY: 50,
};

interface UiState {
  toast: ToastItem | null;
  showToast: (message: string, tone?: ToastTone, withOwl?: boolean) => void;
  dismissToast: () => void;
  confettiKey: number;
  triggerConfetti: () => void;
  lessonTransition: LessonTransitionState;
  startLessonTransition: (payload: {
    lessonId: string;
    lessonTitle: string;
    originX?: number;
    originY?: number;
  }) => void;
  setLessonTransitionPhase: (phase: LessonTransitionPhase) => void;
  markLessonTransitionReady: (lessonId: string) => void;
  clearLessonTransition: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiState>((set) => ({
  toast: null,
  confettiKey: 0,
  lessonTransition: IDLE_LESSON_TRANSITION,

  showToast: (message, tone = 'default', withOwl = false) => {
    if (toastTimer) clearTimeout(toastTimer);
    const id = `toast-${Date.now()}`;
    set({ toast: { id, message, tone, withOwl } });
    toastTimer = setTimeout(() => {
      set((state) => (state.toast?.id === id ? { toast: null } : state));
    }, 3000);
  },

  dismissToast: () => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: null });
  },

  triggerConfetti: () => set((state) => ({ confettiKey: state.confettiKey + 1 })),

  startLessonTransition: ({ lessonId, lessonTitle, originX = 50, originY = 50 }) =>
    set({
      lessonTransition: {
        phase: 'closing',
        lessonId,
        lessonTitle,
        lessonReady: false,
        originX,
        originY,
      },
    }),

  setLessonTransitionPhase: (phase) =>
    set((state) => ({
      lessonTransition: {
        ...state.lessonTransition,
        phase,
      },
    })),

  markLessonTransitionReady: (lessonId) =>
    set((state) => {
      if (state.lessonTransition.lessonId !== lessonId || state.lessonTransition.lessonReady) {
        return state;
      }
      return {
        lessonTransition: {
          ...state.lessonTransition,
          lessonReady: true,
        },
      };
    }),

  clearLessonTransition: () => set({ lessonTransition: IDLE_LESSON_TRANSITION }),
}));
