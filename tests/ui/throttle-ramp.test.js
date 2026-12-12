// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import {
  THROTTLE_FALL_S,
  THROTTLE_RISE_S,
  THROTTLE_RISE_SHIFT_S,
  isThrottleKey,
  stepThrottlePedal,
  throttleFall,
  throttleKeyIgnored,
  throttleRiseShape,
} from '../../src/ui/throttleRamp.js';

/** Hold from closed, in `dt` steps, and return the throttle percent at `seconds`. */
function holdFor(seconds, { shift = false, origin = 0, dt = 0.01 } = {}) {
  let state = { holding: true, shift, progress: 0, origin, current: origin };
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) state = { ...state, ...stepThrottlePedal(state, dt), holding: true, shift, origin };
  return state.current;
}

describe('throttle rise', () => {
  it('is gentle at the start and reaches wide open in about three quarters of a second', () => {
    expect(throttleRiseShape(0)).toBe(0);
    expect(throttleRiseShape(1)).toBeCloseTo(1, 8);
    expect(holdFor(THROTTLE_RISE_S)).toBeGreaterThan(99);
  });

  it('lets a short tap feather between about 15% and 40%', () => {
    const tap80 = holdFor(0.08);
    const tap150 = holdFor(0.15);
    const tap250 = holdFor(0.25);
    expect(tap80).toBeGreaterThan(14);
    expect(tap80).toBeLessThan(25);
    expect(tap150).toBeGreaterThan(tap80);
    expect(tap150).toBeLessThan(40);
    expect(tap250).toBeGreaterThan(30);
    expect(tap250).toBeLessThan(50);
    // Still climbing well before the end: a half-second hold is not already wide open.
    const mid = holdFor(0.45);
    expect(mid).toBeGreaterThan(40);
    expect(mid).toBeLessThan(90);
  });

  it('climbs monotonically and does not step', () => {
    let prev = 0;
    for (let t = 0.02; t <= THROTTLE_RISE_S + 0.01; t += 0.02) {
      const now = holdFor(t);
      expect(now).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = now;
    }
  });

  it('opens faster with Shift, and a tap is still only a partial throttle', () => {
    const quick = holdFor(0.08, { shift: true });
    const normal = holdFor(0.08, { shift: false });
    expect(quick).toBeGreaterThan(normal);
    expect(quick).toBeLessThan(45);
    expect(holdFor(THROTTLE_RISE_SHIFT_S, { shift: true })).toBeGreaterThan(99);
    expect(holdFor(0.2, { shift: true })).toBeGreaterThan(holdFor(0.2));
  });

  it('keeps climbing from a latched slider position instead of restarting at zero', () => {
    const from40 = holdFor(0.05, { origin: 40 });
    expect(from40).toBeGreaterThan(40);
    expect(from40).toBeLessThan(70);
  });
});

describe('throttle lift-off', () => {
  it('closes a wide-open throttle in about 0.3s, and a partial one in proportion', () => {
    expect(throttleFall(100, THROTTLE_FALL_S)).toBe(0);
    expect(throttleFall(100, THROTTLE_FALL_S / 2)).toBeCloseTo(50, 5);
    expect(throttleFall(30, 0.09)).toBeCloseTo(0, 5);
    // No step: one 50 ms tick from wide open is still mostly open.
    expect(throttleFall(100, 0.05)).toBeGreaterThan(80);
  });

  it('decays on release and stays at zero', () => {
    let state = { holding: false, progress: 1, origin: 0, current: 100 };
    let sawPartial = false;
    for (let i = 0; i < 20; i += 1) {
      state = { ...state, ...stepThrottlePedal(state, 0.05) };
      if (state.current > 0 && state.current < 100) sawPartial = true;
    }
    expect(sawPartial).toBe(true);
    expect(state.current).toBe(0);
    expect(stepThrottlePedal(state, 0.05).current).toBe(0);
  });
});

describe('which keys drive the throttle', () => {
  it('takes Space, Up and W, and leaves Shift itself alone', () => {
    expect(isThrottleKey({ code: 'Space', key: ' ' })).toBe(true);
    expect(isThrottleKey({ code: 'ArrowUp', key: 'ArrowUp' })).toBe(true);
    expect(isThrottleKey({ code: 'KeyW', key: 'w' })).toBe(true);
    expect(isThrottleKey({ code: 'ShiftLeft', key: 'Shift' })).toBe(false);
    expect(isThrottleKey({ code: 'ArrowDown', key: 'ArrowDown' })).toBe(false);
  });

  it('ignores the key while the player is typing, on the grid, or in the palette', () => {
    const input = document.createElement('input');
    const grid = document.createElement('div');
    grid.dataset.testid = 'tuning-grid';
    const cell = document.createElement('button');
    grid.append(cell);
    document.body.append(input, grid);

    expect(throttleKeyIgnored({ key: 'w', target: input })).toBe(true);
    expect(throttleKeyIgnored({ key: 'ArrowUp', target: cell })).toBe(true);
    expect(throttleKeyIgnored({ key: ' ', metaKey: true, target: document.body })).toBe(true);
    expect(throttleKeyIgnored({ key: ' ', target: document.body }, { paletteOpen: true })).toBe(true);
    expect(throttleKeyIgnored({ key: ' ', target: document.body }, { appView: 'start' })).toBe(true);
    expect(throttleKeyIgnored({ key: 'w', code: 'KeyW', target: document.body })).toBe(false);

    const button = document.createElement('button');
    document.body.append(button);
    expect(throttleKeyIgnored({ key: ' ', code: 'Space', target: button })).toBe(true);
    expect(throttleKeyIgnored({ key: 'w', code: 'KeyW', target: button })).toBe(false);
  });
});
