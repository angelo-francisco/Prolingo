import assert from 'node:assert/strict';
import test from 'node:test';
import { getSoundNotes } from './soundEffects';

test('correct sound plays an ascending musical chime', () => {
  const notes = getSoundNotes('correct');
  assert.ok(notes.length >= 2);
  assert.ok(notes[notes.length - 1].frequencyHz > notes[0].frequencyHz);
});

test('wrong sound plays a gentle descending double-tone', () => {
  const notes = getSoundNotes('wrong');
  assert.ok(notes.length >= 2);
  assert.ok(notes[notes.length - 1].frequencyHz < notes[0].frequencyHz);
});

test('pair_match, lesson_complete, and owl_run sounds have valid positive durations and gains', () => {
  for (const kind of ['pair_match', 'lesson_complete', 'owl_run'] as const) {
    const notes = getSoundNotes(kind);
    assert.ok(notes.length > 0);
    for (const note of notes) {
      assert.ok(note.frequencyHz > 0);
      assert.ok(note.durationSec > 0);
      assert.ok(note.gain > 0 && note.gain <= 0.25);
    }
  }
});
