export type OwlState =
  | 'idle'
  | 'happy'
  | 'surprised'
  | 'sad'
  | 'comfort'
  | 'investigate'
  | 'celebrate'
  | 'wave'
  | 'sleep'
  | 'walk'
  | 'run'
  | 'fly';

export const OWL_STATES: readonly OwlState[] = [
  'idle',
  'happy',
  'surprised',
  'sad',
  'comfort',
  'investigate',
  'celebrate',
  'wave',
  'sleep',
  'walk',
  'run',
  'fly',
] as const;

export const DEFAULT_OWL_MESSAGES: Record<OwlState, string> = {
  idle: 'Olá! Pronto para inferir factos?',
  happy: 'true. Solução encontrada!',
  surprised: 'Uau! Unificação inesperada!',
  sad: 'false. Não encontrei solução...',
  comfort: 'Calma, fazemos backtracking e tentamos de novo.',
  investigate: 'A analisar a base de conhecimento...',
  celebrate: 'Yes! Todas as cláusulas passaram!',
  wave: 'Olá, programador!',
  sleep: 'Zzz... à espera da próxima query...',
  walk: 'A preparar o próximo caso...',
  run: 'A correr direto ao objetivo!',
  fly: 'A levantar voo com a lógica!',
};

export const OWL_STATE_LABELS: Record<OwlState, string> = {
  idle: 'Coruja Prolog no estado idle',
  happy: 'Coruja Prolog no estado happy',
  surprised: 'Coruja Prolog no estado surprised',
  sad: 'Coruja Prolog no estado sad',
  comfort: 'Coruja Prolog no estado comfort',
  investigate: 'Coruja Prolog no estado investigate',
  celebrate: 'Coruja Prolog no estado celebrate',
  wave: 'Coruja Prolog no estado wave',
  sleep: 'Coruja Prolog no estado sleep',
  walk: 'Coruja Prolog no estado walk',
  run: 'Coruja Prolog no estado run',
  fly: 'Coruja Prolog no estado fly',
};

export function isOwlState(value: string): value is OwlState {
  return (OWL_STATES as readonly string[]).includes(value);
}

/**
 * Picks the appropriate Inspector Owl emotion for the lesson completion screen.
 */
export function getCompletionOwlState(accuracyPercent: number): OwlState {
  if (!Number.isFinite(accuracyPercent)) return 'happy';
  if (accuracyPercent >= 80) return 'celebrate';
  if (accuracyPercent >= 50) return 'happy';
  return 'comfort';
}

/**
 * Picks the appropriate Inspector Owl emotion for the lesson feedback drawer.
 */
export function getFeedbackOwlState(isCorrect: boolean, hasHint = false): OwlState {
  if (isCorrect) return 'celebrate';
  return hasHint ? 'comfort' : 'sad';
}

/**
 * Picks the appropriate Inspector Owl emotion for the lesson intro screen.
 */
export function getLessonIntroOwlState(isCompleted: boolean): OwlState {
  return isCompleted ? 'happy' : 'investigate';
}
