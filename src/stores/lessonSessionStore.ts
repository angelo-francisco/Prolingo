import { create } from 'zustand';
import type { LessonAnswerRecord } from '@/src/types/domain';
import type { QuestionAnswerInput, QuestionEvaluation } from '@/src/engine/questionEngine';

export interface ReviewSnapshot {
  questionId: string;
  userAnswerSummary: string;
  evaluation: QuestionEvaluation;
}

interface LessonSessionState {
  lessonId: string | null;
  currentIndex: number;
  draftAnswer: QuestionAnswerInput | null;
  evaluation: QuestionEvaluation | null;
  records: LessonAnswerRecord[];
  reviewSnapshots: ReviewSnapshot[];
  startedAtMs: number;
  heartsRemaining: number;
  startSession: (lessonId: string, initialHearts: number) => void;
  setDraftAnswer: (answer: QuestionAnswerInput | null) => void;
  recordEvaluation: (
    questionId: string,
    evaluation: QuestionEvaluation,
    userAnswerSummary?: string
  ) => void;
  retryCurrent: () => void;
  advance: () => void;
  reset: () => void;
}

export const useLessonSessionStore = create<LessonSessionState>((set) => ({
  lessonId: null,
  currentIndex: 0,
  draftAnswer: null,
  evaluation: null,
  records: [],
  reviewSnapshots: [],
  startedAtMs: 0,
  heartsRemaining: 5,

  startSession: (lessonId, initialHearts) =>
    set({
      lessonId,
      currentIndex: 0,
      draftAnswer: null,
      evaluation: null,
      records: [],
      reviewSnapshots: [],
      startedAtMs: Date.now(),
      heartsRemaining: Math.max(1, initialHearts),
    }),

  setDraftAnswer: (draftAnswer) => set({ draftAnswer }),

  recordEvaluation: (questionId, evaluation, userAnswerSummary = '') =>
    set((state) => {
      const existing = state.records.find((r) => r.questionId === questionId);
      const nextRecords: LessonAnswerRecord[] = existing
        ? state.records.map((r) =>
            r.questionId === questionId
              ? { ...r, isCorrect: r.isCorrect || evaluation.isCorrect, attempts: r.attempts + 1 }
              : r
          )
        : [
            ...state.records,
            { questionId, isCorrect: evaluation.isCorrect, attempts: 1 },
          ];

      const existingSnap = state.reviewSnapshots.find((s) => s.questionId === questionId);
      const nextSnapshot: ReviewSnapshot = { questionId, userAnswerSummary, evaluation };
      const nextSnapshots = existingSnap
        ? state.reviewSnapshots.map((s) => (s.questionId === questionId ? nextSnapshot : s))
        : [...state.reviewSnapshots, nextSnapshot];

      return {
        evaluation,
        records: nextRecords,
        reviewSnapshots: nextSnapshots,
        heartsRemaining: evaluation.isCorrect
          ? state.heartsRemaining
          : Math.max(0, state.heartsRemaining - 1),
      };
    }),

  retryCurrent: () =>
    set({
      evaluation: null,
    }),

  advance: () =>
    set((state) => ({
      currentIndex: state.currentIndex + 1,
      draftAnswer: null,
      evaluation: null,
    })),

  reset: () =>
    set({
      lessonId: null,
      currentIndex: 0,
      draftAnswer: null,
      evaluation: null,
      records: [],
      reviewSnapshots: [],
      startedAtMs: 0,
    }),
}));
