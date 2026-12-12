/**
 * Wheel horsepower on a dyno pull, and the crank figure that produced it.
 *
 * `evaluatePoint` computes brake power at the crank, then multiplies by
 * {@link DRIVETRAIN_EFF} before anything is stored or drawn:
 *
 *   hp_wheel = hp_crank × DRIVETRAIN_EFF
 *   torque_wheel = torque_crank × DRIVETRAIN_EFF
 *
 * So every `hp` and `peakHp` the sweep returns is wheel horsepower, and the
 * flywheel number is that wheel figure divided back out. `tests/accuracy-claims.test.js`
 * and `tests/presets.test.js` already use this pair (`crank = wheel / 0.85`,
 * `wheel = crank × 0.85`). A drivetrain-loss control on the dyno is the same
 * division with the loss written out: crank = wheel / (1 − loss). At 15% the
 * divisor is `DRIVETRAIN_EFF` itself, so the crank number is the flywheel power
 * the model computed. Any other loss re-estimates crank from the same measured
 * wheel figure; it does not re-run the engine.
 */

import { DRIVETRAIN_EFF } from './constants.js';

/** Loss the point evaluator applies, in percent. 15 while `DRIVETRAIN_EFF` is 0.85. */
export const MODEL_DRIVETRAIN_LOSS_PCT = Math.round((1 - DRIVETRAIN_EFF) * 100);

/**
 * Shop presets for the dyno selector.
 *
 * 15% is both the usual front-drive allowance and the model's own factor, so it
 * is the default — Honda presets are front-drive, and at 15% crank matches the
 * flywheel. 16% and 20% are the figures a chassis-dyno shop often quotes for
 * rear-drive and all-wheel drive. 12% and 18% are the neighbouring steps.
 *
 * @type {ReadonlyArray<{id: number, label: string}>}
 */
export const DRIVETRAIN_LOSS_PRESETS = Object.freeze([
  { id: 12, label: '12%' },
  { id: MODEL_DRIVETRAIN_LOSS_PCT, label: `${MODEL_DRIVETRAIN_LOSS_PCT}% FWD` },
  { id: 16, label: '16% RWD' },
  { id: 18, label: '18%' },
  { id: 20, label: '20% AWD' },
]);

/**
 * Loss as a fraction in `[0, 0.4]`. Anything unusable falls back to the model.
 *
 * @param {number} lossPct
 * @returns {number}
 */
export function lossFraction(lossPct) {
  const n = Number(lossPct);
  if (!Number.isFinite(n)) return 1 - DRIVETRAIN_EFF;
  // Cap at 40% so a bad selection cannot divide by zero (100% loss) or invert
  // the crank estimate into something smaller than the wheel figure.
  return Math.min(40, Math.max(0, n)) / 100;
}

/**
 * Flywheel power or torque from a wheel figure.
 *
 * `crank = wheel / (1 − loss)`. At {@link MODEL_DRIVETRAIN_LOSS_PCT} this is
 * `wheel / DRIVETRAIN_EFF`, the inverse of the multiplication in `evaluatePoint`.
 *
 * @param {number} wheel wheel horsepower, or wheel torque in the same call
 * @param {number} [lossPct] drivetrain loss, percent
 * @returns {number}
 */
export function wheelToCrank(wheel, lossPct = MODEL_DRIVETRAIN_LOSS_PCT) {
  if (!Number.isFinite(wheel)) return wheel;
  return wheel / (1 - lossFraction(lossPct));
}

/**
 * {@link wheelToCrank}, rounded the way the dyno already rounds wheel figures
 * (`Math.round` in `evaluatePoint`) and the way the accuracy table recovers crank.
 *
 * @param {number} wheel
 * @param {number} [lossPct]
 * @returns {number}
 */
export function wheelToCrankRounded(wheel, lossPct = MODEL_DRIVETRAIN_LOSS_PCT) {
  return Math.round(wheelToCrank(wheel, lossPct));
}
