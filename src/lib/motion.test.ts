import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MOTION_DURATIONS, getExitDurationMs, getMotionClass } from './motion.ts';

describe('motion helpers', () => {
  it('returns enter and exit animation classes when animated is true', () => {
    assert.match(getMotionClass('dropdown-up', 'open', true), /animate-dropdown-up-in/);
    assert.match(getMotionClass('dropdown-up', 'closing', true), /animate-dropdown-up-out/);
    assert.match(getMotionClass('pop', 'open', true), /animate-pop-in/);
    assert.match(getMotionClass('pop', 'closing', true), /animate-pop-out/);
    assert.match(getMotionClass('fade-up', 'open', true), /animate-fade-up/);
  });

  it('returns empty string and 0ms exit duration when animated is false', () => {
    assert.equal(getMotionClass('dropdown-up', 'open', false), '');
    assert.equal(getMotionClass('dropdown-up', 'closing', false), '');
    assert.equal(getMotionClass('pop', 'open', false), '');
    assert.equal(getExitDurationMs('dropdown-up', false), 0);
    assert.equal(getExitDurationMs('pop', false), 0);
  });

  it('maps presets to configured exit durations', () => {
    assert.equal(getExitDurationMs('dropdown-up', true), MOTION_DURATIONS.dropdown);
    assert.equal(getExitDurationMs('pop', true), MOTION_DURATIONS.modal);
    assert.equal(getExitDurationMs('drawer-up', true), MOTION_DURATIONS.drawer);
  });
});
