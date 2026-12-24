export { PrologOwl, type PrologOwlProps } from './PrologOwl';
export {
  DEFAULT_OWL_MESSAGES,
  OWL_STATES,
  OWL_STATE_LABELS,
  getCompletionOwlState,
  getFeedbackOwlState,
  getLessonIntroOwlState,
  isOwlState,
  type OwlState,
} from './owlState';
export {
  computeChapterOwlPlacements,
  stripLessonNumber,
  type MapLessonKind,
  type MapLessonNodeInput,
  type MapLessonOffset,
  type MapLessonStatus,
  type MapOwlBubbleMode,
  type MapOwlPlacement,
  type MapOwlSide,
} from './mapPlacement';
