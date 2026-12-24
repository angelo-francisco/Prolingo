import type { CodeTestCase, Question } from '@/src/types/domain';

/**
 * Pure, UI-independent question validation and scoring engine.
 * Safe to reuse unchanged in React Native, Node, or web workers.
 */

export type QuestionAnswerInput =
  | { type: 'concept_lesson'; acknowledged: boolean }
  | { type: 'multiple_choice'; optionId: string }
  | { type: 'true_false'; value: boolean }
  | { type: 'fill_blank'; text: string }
  | { type: 'matching_pairs'; matches: Record<string, string> }
  | { type: 'ordering'; order: string[] }
  | { type: 'predict_output'; optionId: string }
  | { type: 'write_code'; code: string }
  | { type: 'fix_code'; code: string }
  | { type: 'justify_answer'; text: string };

export interface CodeTestResult {
  id: string;
  label: string;
  passed: boolean;
}

export interface QuestionEvaluation {
  isCorrect: boolean;
  explanation: string;
  correctSummary: string;
  testResults?: CodeTestResult[];
  rubricScore?: number;
  strengthMessage?: string;
  improveMessage?: string;
}

/**
 * Preserves letter case because in Prolog lowercase starts atoms/predicates
 * (e.g. `ladra`, `gato`) while uppercase starts variables (e.g. `Ladra`, `X`).
 */
export function normalizeTextAnswer(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\.+$/, '');
}

export function normalizeCodeForChecks(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function runCodeTests(code: string, tests: CodeTestCase[]): CodeTestResult[] {
  const compact = code.replace(/\s+/g, '');
  const normalized = normalizeCodeForChecks(code);
  return tests.map((t) => {
    const passed = t.mustIncludeAll.every((token) => {
      const needle = token.trim();
      const needleCompact = needle.replace(/\s+/g, '');
      return normalized.includes(needle) || compact.includes(needleCompact);
    });
    return { id: t.id, label: t.label, passed };
  });
}

export function evaluateQuestionAnswer(
  question: Question,
  answer: QuestionAnswerInput
): QuestionEvaluation {
  switch (question.type) {
    case 'concept_lesson':
      return {
        isCorrect: true,
        explanation: question.explanation,
        correctSummary: 'Conceito revisto',
      };

    case 'multiple_choice': {
      const selected = answer.type === 'multiple_choice' ? answer.optionId : '';
      const isCorrect = selected === question.correctOptionId;
      const correctOption = question.options.find((opt) => opt.id === question.correctOptionId);
      return {
        isCorrect,
        explanation: question.explanation,
        correctSummary: correctOption?.label ?? '',
      };
    }

    case 'true_false': {
      const selected = answer.type === 'true_false' ? answer.value : null;
      const isCorrect = selected === question.correctValue;
      return {
        isCorrect,
        explanation: question.explanation,
        correctSummary: question.correctValue ? 'Verdadeiro' : 'Falso',
      };
    }

    case 'fill_blank': {
      const raw = answer.type === 'fill_blank' ? answer.text : '';
      const normalized = normalizeTextAnswer(raw);
      const isCorrect = question.acceptedAnswers.some(
        (candidate) => normalizeTextAnswer(candidate) === normalized
      );
      return {
        isCorrect,
        explanation: question.explanation,
        correctSummary: question.acceptedAnswers[0] ?? '',
      };
    }

    case 'matching_pairs': {
      const matches = answer.type === 'matching_pairs' ? answer.matches : {};
      const isCorrect =
        question.pairs.length > 0 &&
        question.pairs.every((pair) => matches[pair.id] === pair.id);
      return {
        isCorrect,
        explanation: question.explanation,
        correctSummary: question.pairs.map((p) => `${p.left} → ${p.right}`).join(' · '),
      };
    }

    case 'ordering': {
      const order = answer.type === 'ordering' ? answer.order : [];
      const isCorrect =
        order.length === question.correctOrder.length &&
        question.correctOrder.every((id, idx) => order[idx] === id);
      const labelMap = new Map(question.items.map((i) => [i.id, i.label]));
      return {
        isCorrect,
        explanation: question.explanation,
        correctSummary: question.correctOrder.map((id) => labelMap.get(id) ?? id).join(' → '),
      };
    }

    case 'predict_output': {
      const selected = answer.type === 'predict_output' ? answer.optionId : '';
      const isCorrect = selected === question.correctOptionId;
      const correctOption = question.options.find((opt) => opt.id === question.correctOptionId);
      return {
        isCorrect,
        explanation: question.explanation,
        correctSummary: correctOption?.label ?? '',
      };
    }

    case 'write_code':
    case 'fix_code': {
      const code =
        answer.type === 'write_code' || answer.type === 'fix_code' ? answer.code : '';
      const testResults = runCodeTests(code, question.tests);
      const isCorrect = testResults.length > 0 && testResults.every((t) => t.passed);
      return {
        isCorrect,
        explanation: question.explanation,
        correctSummary: question.solutionExample,
        testResults,
      };
    }

    case 'justify_answer': {
      const text = answer.type === 'justify_answer' ? answer.text : '';
      const lower = text.toLowerCase();
      const matchedCount = question.requiredKeywords.filter((kw) =>
        lower.includes(kw.toLowerCase())
      ).length;
      const ratio =
        question.requiredKeywords.length > 0
          ? matchedCount / question.requiredKeywords.length
          : 1;
      const hasEnoughLength = text.trim().length >= 16;
      const rubricScore = hasEnoughLength
        ? Math.min(100, Math.round(55 + ratio * 45))
        : Math.round(ratio * 40);
      const isCorrect = rubricScore >= 65;
      return {
        isCorrect,
        explanation: question.explanation,
        correctSummary: question.strengthMessage,
        rubricScore,
        strengthMessage: question.strengthMessage,
        improveMessage: question.improveMessage,
      };
    }
  }
}

export function isAnswerReadyToSubmit(
  question: Question,
  answer: QuestionAnswerInput | null
): boolean {
  if (!answer || answer.type !== question.type) return false;

  switch (answer.type) {
    case 'concept_lesson':
      return true;
    case 'multiple_choice':
    case 'predict_output':
      return answer.optionId.length > 0;
    case 'true_false':
      return typeof answer.value === 'boolean';
    case 'fill_blank':
      return answer.text.trim().length > 0;
    case 'matching_pairs':
      return question.type === 'matching_pairs'
        ? Object.keys(answer.matches).length === question.pairs.length
        : false;
    case 'ordering':
      return question.type === 'ordering'
        ? answer.order.length === question.items.length
        : false;
    case 'write_code':
    case 'fix_code':
      return answer.code.trim().length > 0;
    case 'justify_answer':
      return answer.text.trim().length >= 8;
  }
}

export const WRONG_ANSWER_XP_PENALTY = 5;

export function calculateLessonXp(
  baseXp: number,
  correctCount: number,
  totalQuestions: number,
  wrongCount?: number
): number {
  if (totalQuestions <= 0 || correctCount <= 0) return 0;
  const accuracy = correctCount / totalQuestions;
  const mistakes = wrongCount ?? Math.max(0, totalQuestions - correctCount);
  const perfectBonus = accuracy === 1 && mistakes === 0 ? 10 : 0;
  const earned = Math.round(baseXp * accuracy) + perfectBonus - mistakes * WRONG_ANSWER_XP_PENALTY;
  return Math.max(5, earned);
}

/**
 * Deterministic shuffle helper using a string seed so matching/ordering options don't jump around.
 */
export function deterministicShuffle<T>(items: readonly T[], seed: string): T[] {
  const result = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let i = result.length - 1; i > 0; i--) {
    hash ^= i + 1;
    hash = Math.imul(hash, 16777619);
    const j = Math.abs(hash) % (i + 1);
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }

  return result;
}
