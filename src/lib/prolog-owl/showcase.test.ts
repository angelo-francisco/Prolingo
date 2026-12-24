import assert from 'node:assert/strict';
import test from 'node:test';
import { getSoundNotes } from '../soundEffects';
import { isOwlState } from './owlState';
import {
  LOGIN_OWL_MOODS,
  PLAYGROUND_MOODS,
  PROLOG_SHOWCASE_ITEMS,
  getNextMoodIndex,
} from './showcase';

test('getNextMoodIndex wraps cleanly across any sequence length', () => {
  assert.equal(getNextMoodIndex(0, 5), 1);
  assert.equal(getNextMoodIndex(4, 5), 0);
  assert.equal(getNextMoodIndex(-1, 5), 0);
  assert.equal(getNextMoodIndex(0, 0), 0);
});

test('LOGIN_OWL_MOODS only references valid OwlState values and non-empty Portuguese copy', () => {
  assert.ok(LOGIN_OWL_MOODS.length >= 3);
  for (const mood of LOGIN_OWL_MOODS) {
    assert.equal(isOwlState(mood.state), true);
    assert.ok(mood.message.trim().length > 0);
  }
});

test('PLAYGROUND_MOODS pairs valid OwlState values with playable Web Audio sounds', () => {
  const ids = new Set<string>();
  for (const mood of PLAYGROUND_MOODS) {
    assert.equal(isOwlState(mood.state), true);
    assert.ok(getSoundNotes(mood.sound).length > 0);
    assert.ok(!ids.has(mood.id), `Duplicate playground mood id: ${mood.id}`);
    ids.add(mood.id);
  }
});

test('PROLOG_SHOWCASE_ITEMS contains valid true and false interactive queries', () => {
  assert.equal(PROLOG_SHOWCASE_ITEMS.length, 2);
  for (const item of PROLOG_SHOWCASE_ITEMS) {
    assert.equal(isOwlState(item.initialOwlState), true);
    assert.ok(item.code.length > 0);
    assert.ok(item.queries.some((q) => q.isTrue));
    assert.ok(item.queries.some((q) => !q.isTrue));
    for (const query of item.queries) {
      assert.equal(isOwlState(query.owlState), true);
      assert.ok(getSoundNotes(query.sound).length > 0);
    }
  }
});
