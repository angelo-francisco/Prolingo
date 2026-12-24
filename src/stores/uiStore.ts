import { create } from 'zustand';

export type ToastTone = 'default' | 'success' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  withOwl?: boolean;
}

interface UiState {
  toast: ToastItem | null;
  showToast: (message: string, tone?: ToastTone, withOwl?: boolean) => void;
  dismissToast: () => void;
  confettiKey: number;
  triggerConfetti: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiState>((set) => ({
  toast: null,
  confettiKey: 0,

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
}));
