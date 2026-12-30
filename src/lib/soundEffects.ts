export type SoundEffectKind =
  | 'correct'
  | 'wrong'
  | 'pair_match'
  | 'lesson_complete'
  | 'owl_chirp'
  | 'owl_curious'
  | 'owl_pop'
  | 'owl_soft'
  | 'owl_sleep'
  | 'owl_run'
  | 'owl_fly';

export interface SoundNote {
  frequencyHz: number;
  startOffsetSec: number;
  durationSec: number;
  gain: number;
  wave: OscillatorType;
}

const MUTE_STORAGE_KEY = 'prolingo:sound_muted';

const SOUND_SEQUENCES: Record<SoundEffectKind, readonly SoundNote[]> = {
  // Bright ascending triad chime inspired by classic learning apps.
  correct: [
    { frequencyHz: 523.25, startOffsetSec: 0, durationSec: 0.14, gain: 0.14, wave: 'triangle' },
    { frequencyHz: 659.25, startOffsetSec: 0.08, durationSec: 0.16, gain: 0.15, wave: 'triangle' },
    { frequencyHz: 783.99, startOffsetSec: 0.16, durationSec: 0.24, gain: 0.14, wave: 'sine' },
  ],
  // Soft, light pop chime for individual matching pairs.
  pair_match: [
    { frequencyHz: 587.33, startOffsetSec: 0, durationSec: 0.1, gain: 0.1, wave: 'sine' },
    { frequencyHz: 880.0, startOffsetSec: 0.06, durationSec: 0.14, gain: 0.1, wave: 'sine' },
  ],
  // Gentle, non-harsh descending double-tone for incorrect answers.
  wrong: [
    { frequencyHz: 233.08, startOffsetSec: 0, durationSec: 0.15, gain: 0.12, wave: 'triangle' },
    { frequencyHz: 196.0, startOffsetSec: 0.11, durationSec: 0.24, gain: 0.11, wave: 'triangle' },
  ],
  // Short celebratory arpeggio when finishing a lesson.
  lesson_complete: [
    { frequencyHz: 523.25, startOffsetSec: 0, durationSec: 0.14, gain: 0.14, wave: 'triangle' },
    { frequencyHz: 659.25, startOffsetSec: 0.09, durationSec: 0.14, gain: 0.14, wave: 'triangle' },
    { frequencyHz: 783.99, startOffsetSec: 0.18, durationSec: 0.16, gain: 0.15, wave: 'triangle' },
    { frequencyHz: 1046.5, startOffsetSec: 0.28, durationSec: 0.34, gain: 0.16, wave: 'sine' },
  ],
  // Friendly greeting chirp.
  owl_chirp: [
    { frequencyHz: 659.25, startOffsetSec: 0, durationSec: 0.09, gain: 0.11, wave: 'sine' },
    { frequencyHz: 987.77, startOffsetSec: 0.07, durationSec: 0.12, gain: 0.11, wave: 'sine' },
  ],
  // Curious questioning upward interval.
  owl_curious: [
    { frequencyHz: 392.0, startOffsetSec: 0, durationSec: 0.12, gain: 0.1, wave: 'triangle' },
    { frequencyHz: 523.25, startOffsetSec: 0.1, durationSec: 0.18, gain: 0.1, wave: 'sine' },
  ],
  // Bright surprised pop.
  owl_pop: [
    { frequencyHz: 440.0, startOffsetSec: 0, durationSec: 0.07, gain: 0.11, wave: 'sine' },
    { frequencyHz: 880.0, startOffsetSec: 0.05, durationSec: 0.14, gain: 0.12, wave: 'triangle' },
  ],
  // Warm comforting tone.
  owl_soft: [
    { frequencyHz: 349.23, startOffsetSec: 0, durationSec: 0.16, gain: 0.09, wave: 'sine' },
    { frequencyHz: 440.0, startOffsetSec: 0.12, durationSec: 0.22, gain: 0.09, wave: 'sine' },
  ],
  // Quiet descending lullaby third.
  owl_sleep: [
    { frequencyHz: 329.63, startOffsetSec: 0, durationSec: 0.22, gain: 0.08, wave: 'sine' },
    { frequencyHz: 261.63, startOffsetSec: 0.16, durationSec: 0.34, gain: 0.07, wave: 'sine' },
  ],
  // Brisk rhythmic forward sprint pattern.
  owl_run: [
    { frequencyHz: 440.0, startOffsetSec: 0, durationSec: 0.055, gain: 0.09, wave: 'triangle' },
    { frequencyHz: 554.37, startOffsetSec: 0.065, durationSec: 0.055, gain: 0.1, wave: 'triangle' },
    { frequencyHz: 659.25, startOffsetSec: 0.13, durationSec: 0.075, gain: 0.11, wave: 'sine' },
  ],
  // Airy uplifting upward glide for flying forward.
  owl_fly: [
    { frequencyHz: 440.0, startOffsetSec: 0, durationSec: 0.1, gain: 0.09, wave: 'sine' },
    { frequencyHz: 587.33, startOffsetSec: 0.07, durationSec: 0.12, gain: 0.1, wave: 'sine' },
    { frequencyHz: 880.0, startOffsetSec: 0.15, durationSec: 0.22, gain: 0.11, wave: 'triangle' },
  ],
};

export function getSoundNotes(kind: SoundEffectKind): readonly SoundNote[] {
  return SOUND_SEQUENCES[kind];
}

export function isSoundMuted(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

let sharedContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!sharedContext || sharedContext.state === 'closed') {
      sharedContext = new AudioCtx();
    }
    if (sharedContext.state === 'suspended') {
      void sharedContext.resume().catch(() => {});
    }
    return sharedContext;
  } catch {
    return null;
  }
}

/**
 * Plays a synthesized sound effect using the Web Audio API.
 * Silently no-ops when muted or when audio playback is unavailable.
 */
export function playSound(kind: SoundEffectKind): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = getSoundNotes(kind);

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const start = now + note.startOffsetSec;
      const end = start + note.durationSec;

      osc.type = note.wave;
      osc.frequency.setValueAtTime(note.frequencyHz, start);

      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, start + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(start);
      osc.stop(end + 0.02);
    }
  } catch {
    // Never interrupt lesson flow if audio fails on a restricted device.
  }
}
