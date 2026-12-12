import { describe, expect, it } from 'vitest';

import { DRIVETRAIN_EFF } from '../src/sim/constants.js';
import {
  DRIVETRAIN_LOSS_PRESETS,
  MODEL_DRIVETRAIN_LOSS_PCT,
  lossFraction,
  wheelToCrank,
  wheelToCrankRounded,
} from '../src/sim/drivetrainLoss.js';

describe('drivetrain loss', () => {
  it('treats the model factor as 15%, the same 0.85 evaluatePoint multiplies by', () => {
    expect(DRIVETRAIN_EFF).toBe(0.85);
    expect(MODEL_DRIVETRAIN_LOSS_PCT).toBe(15);
    expect(1 - lossFraction(15)).toBe(DRIVETRAIN_EFF);
  });

  it('recovers crank as wheel / (1 − loss), and at 15% that is wheel / DRIVETRAIN_EFF', () => {
    // The accuracy table uses Math.round(wheel / DRIVETRAIN_EFF). The dyno card
    // has to land on the same integer or the two published crank figures disagree.
    expect(wheelToCrank(85, 15)).toBeCloseTo(85 / DRIVETRAIN_EFF, 10);
    expect(wheelToCrankRounded(200, 15)).toBe(Math.round(200 / DRIVETRAIN_EFF));
    // Round trip: the wheel figure is what a 15% drivetrain leaves of that crank.
    expect(wheelToCrank(170, 15) * DRIVETRAIN_EFF).toBeCloseTo(170, 8);
  });

  it('re-estimates crank from the same wheel figure when the shop factor changes', () => {
    // 200 whp at 20% loss is a higher crank estimate than the model's own 15%.
    // The wheel number itself is not rescaled — the dyno measured it.
    expect(wheelToCrankRounded(200, 20)).toBe(Math.round(200 / 0.8));
    expect(wheelToCrankRounded(200, 20)).toBeGreaterThan(wheelToCrankRounded(200, 15));
    expect(wheelToCrankRounded(200, 12)).toBe(Math.round(200 / 0.88));
  });

  it('falls back to the model loss for a nonsense selection, and never divides by zero', () => {
    expect(lossFraction(Number.NaN)).toBeCloseTo(1 - DRIVETRAIN_EFF, 10);
    expect(wheelToCrank(100, 100)).toBeCloseTo(100 / 0.6, 8);
    expect(Number.isFinite(wheelToCrank(100, 100))).toBe(true);
  });

  it('offers FWD 15% — the model — plus the usual RWD and AWD shop factors', () => {
    const ids = DRIVETRAIN_LOSS_PRESETS.map((p) => p.id);
    expect(ids).toEqual([12, 15, 16, 18, 20]);
    expect(DRIVETRAIN_LOSS_PRESETS.find((p) => p.id === 15)?.label).toMatch(/FWD/);
    expect(DRIVETRAIN_LOSS_PRESETS.find((p) => p.id === 16)?.label).toMatch(/RWD/);
    expect(DRIVETRAIN_LOSS_PRESETS.find((p) => p.id === 20)?.label).toMatch(/AWD/);
  });
});
