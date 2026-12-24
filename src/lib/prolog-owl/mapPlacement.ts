import type { OwlState } from './owlState';

export type MapLessonOffset = 'left' | 'center' | 'right';
export type MapLessonStatus = 'completed' | 'current' | 'locked';
export type MapLessonKind = 'lesson' | 'special' | 'boss';

export interface MapLessonNodeInput {
  id: string;
  offset: MapLessonOffset;
  status: MapLessonStatus;
  kind: MapLessonKind;
}

export type MapOwlSide = 'left' | 'right';
export type MapOwlBubbleMode = 'always' | 'hover';
export type MapOwlBubblePosition = 'top' | 'bottom';

export interface MapOwlPlacement {
  lessonId: string;
  rowIndex: number;
  side: MapOwlSide;
  /** True when the node itself sits centered so the owl hugs slightly outside the road. */
  isOuter: boolean;
  state: OwlState;
  message: string;
  /** 'always' keeps the popup open permanently; 'hover' reveals only the popup on hover. */
  bubbleMode: MapOwlBubbleMode;
  /** Places the popup below the owl if the row above shares the same horizontal column. */
  bubblePosition: MapOwlBubblePosition;
  size: number;
}

// Fixed character lines (no Prolog tips) — selected once per page load via reloadSeed.
const CURRENT_LINES = [
  'Pronto para mais uma?',
  'Vamos avançar nesta!',
  'A pista está mesmo à frente.',
  'Segue em frente, investigador!',
];

const CURRENT_BOSS_LINES = [
  'Chefe à vista!',
  'Grande desafio à espera!',
];

const COMPLETED_LINES = [
  'Caso encerrado!',
  'Excelente trabalho!',
  'Mais uma concluída!',
  'Caminho limpo por aqui.',
];

const LOCKED_SLEEP_LINES = [
  'Zzz... à espera.',
  'Zzz... acorda-me depois.',
  'Zzz... por desbloquear.',
];

const LOCKED_INVESTIGATE_LINES = [
  'Há mistérios mais à frente.',
  'Ainda estou a vigiar este setor.',
  'Em breve chegas aqui.',
];

const LOCKED_BOSS_LINES = [
  'O chefe aguarda aqui.',
  'Último posto da estrada.',
];

/**
 * Strips leading numeric prefixes like "1 · " or "Nível 3: " from lesson labels on the map.
 */
export function stripLessonNumber(label: string): string {
  return label
    .replace(/^\d+\s*[·\-:.]\s*/u, '')
    .replace(/^Nível\s+\d+\s*[:·\-]\s*/iu, '')
    .trim();
}

function chooseOpenSide(offset: MapLessonOffset, seed: number): MapOwlSide {
  if (offset === 'left') return 'right';
  if (offset === 'right') return 'left';
  return seed % 2 === 0 ? 'right' : 'left';
}

function pickLine(lines: readonly string[], index: number): string {
  const safe = Math.abs(Math.floor(index)) % lines.length;
  return lines[safe];
}

function resolveBubblePosition(
  lessons: readonly MapLessonNodeInput[],
  rowIndex: number,
  side: MapOwlSide,
  isOuter: boolean
): MapOwlBubblePosition {
  if (isOuter) return 'top';
  const prev = rowIndex > 0 ? lessons[rowIndex - 1] : null;
  if (prev && prev.offset === side) return 'bottom';
  return 'top';
}

/**
 * Systematically places autonomous Inspector Owl companions along a chapter's winding road.
 * Messages are fixed for the current session and can vary across reloads via `reloadSeed`.
 * Some owls keep their popup permanently open (`always`) while others show only the popup on hover (`hover`).
 */
export function computeChapterOwlPlacements(
  lessons: readonly MapLessonNodeInput[],
  chapterIndex: number,
  reloadSeed = 0
): MapOwlPlacement[] {
  const placements: MapOwlPlacement[] = [];
  const lastIndex = lessons.length - 1;
  const chosenIndices = new Set<number>();

  // Always anchor an owl next to the current playable lesson.
  lessons.forEach((lesson, idx) => {
    if (lesson.status === 'current' && lesson.kind !== 'special') {
      chosenIndices.add(idx);
    }
  });

  // Add rhythmic companions along the road (avoiding consecutive rows).
  lessons.forEach((lesson, idx) => {
    if (chosenIndices.has(idx)) return;
    if (chosenIndices.has(idx - 1) || chosenIndices.has(idx + 1)) return;

    const isRhythmSpot = idx === 1 || (idx > 1 && (idx - 1) % 3 === 0);
    const isBossSpot = lesson.kind === 'boss' && idx === lastIndex;
    const isFirstWhenAllLocked =
      idx === 0 && lessons.every((item) => item.status === 'locked');

    if (isRhythmSpot || isBossSpot || isFirstWhenAllLocked) {
      chosenIndices.add(idx);
    }
  });

  const sortedIndices = Array.from(chosenIndices).sort((a, b) => a - b);
  let lastSide: MapOwlSide | null = null;
  let owlOrder = 0;

  for (const rowIndex of sortedIndices) {
    const lesson = lessons[rowIndex];
    const side: MapOwlSide =
      lesson.offset === 'left'
        ? 'right'
        : lesson.offset === 'right'
        ? 'left'
        : lastSide === 'right'
        ? 'left'
        : lastSide === 'left'
        ? 'right'
        : chooseOpenSide(lesson.offset, chapterIndex + rowIndex);
    lastSide = side;
    const isOuter = lesson.offset === 'center';
    const bubblePosition = resolveBubblePosition(lessons, rowIndex, side, isOuter);
    const seed = reloadSeed + chapterIndex * 7 + rowIndex * 3;
    const currentOwlOrder = owlOrder;
    owlOrder += 1;

    if (lesson.status === 'current') {
      const isBoss = lesson.kind === 'boss';
      placements.push({
        lessonId: lesson.id,
        rowIndex,
        side,
        isOuter,
        state: isBoss ? 'surprised' : 'wave',
        message: pickLine(isBoss ? CURRENT_BOSS_LINES : CURRENT_LINES, seed),
        bubbleMode: 'always',
        bubblePosition,
        size: isBoss ? 84 : 80,
      });
      continue;
    }

    if (lesson.status === 'completed') {
      const celebrate = (chapterIndex + rowIndex) % 2 === 0;
      placements.push({
        lessonId: lesson.id,
        rowIndex,
        side,
        isOuter,
        state: celebrate ? 'celebrate' : 'happy',
        message: pickLine(COMPLETED_LINES, seed),
        // Keep the first owl in a chapter permanently open; subsequent ones reveal on hover.
        bubbleMode: currentOwlOrder === 0 ? 'always' : 'hover',
        bubblePosition,
        size: 74,
      });
      continue;
    }

    if (lesson.kind === 'boss') {
      placements.push({
        lessonId: lesson.id,
        rowIndex,
        side,
        isOuter,
        state: 'investigate',
        message: pickLine(LOCKED_BOSS_LINES, seed),
        bubbleMode: 'hover',
        bubblePosition,
        size: 78,
      });
      continue;
    }

    const sleeping = (chapterIndex + rowIndex) % 2 === 0;
    placements.push({
      lessonId: lesson.id,
      rowIndex,
      side,
      isOuter,
      state: sleeping ? 'sleep' : 'investigate',
      message: pickLine(sleeping ? LOCKED_SLEEP_LINES : LOCKED_INVESTIGATE_LINES, seed),
      // Keep the leading section owl always open so sections feel alive; others show on hover.
      bubbleMode: currentOwlOrder === 0 ? 'always' : 'hover',
      bubblePosition,
      size: 74,
    });
  }

  return placements;
}
