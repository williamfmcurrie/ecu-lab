/**
 * VTEC is two cams and a pin. Below the crossover the low lobe is the whole engine;
 * above it, the high lobe. An engine with no `vtec` block is the single-cam model.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

/** @type {import('../src/sim/engine.js').EngineConfig} */
const base = {
  configuration: 'I4', bore: 81, stroke: 87.2, compression: 11.1,
  blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port',
  valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
  camDuration: 210, springRate: 80, redline: 8400,
};

describe('VTEC crossover', () => {
  it('is off well below the crossover and on well above it', () => {
    expect(S.vtecHighShare(4000, 5800)).toBe(0);
    expect(S.vtecHighShare(7500, 5800)).toBe(1);
    const mid = S.vtecHighShare(5800, 5800);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
  });

  it('breathes as the low cam below the crossover and the high cam above it', () => {
    const low = S.hardwareVeAt(base, S.DEFAULT_MODS, {});
    const high = S.hardwareVeAt({ ...base, camDuration: 260 }, S.DEFAULT_MODS, {});
    const both = S.hardwareVeAt({ ...base, vtec: { highCamDuration: 260, crossoverRpm: 5800 } }, S.DEFAULT_MODS, {});
    expect(both(3500, 100)).toBeCloseTo(low(3500, 100), 5);
    expect(both(8000, 100)).toBeCloseTo(high(8000, 100), 5);
    expect(both(8000, 100)).not.toBeCloseTo(low(8000, 100), 0);
  });

  it('rates valve float off the high lobe', () => {
    const plain = S.deriveEngine(base);
    const vtec = S.deriveEngine({ ...base, vtec: { highCamDuration: 280, crossoverRpm: 5800 } });
    expect(vtec.floatRpm).toBeLessThan(plain.floatRpm);
  });
});
