/**
 * The boost target is a wastegate ceiling the player can wind up, not a safety limit
 * the sim enforces for them. Factory curves stay where they were written. Past what the
 * turbo, the fuel system or the bottom end can hold, the pull says so.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

const OPEN = {
  'protect.knockEnabled': false,
  'protect.dutyEnabled': false,
  'protect.leanEnabled': false,
  'protect.iatEnabled': false,
  'protect.egtEnabled': false,
  'protect.ectEnabled': false,
  'boost.overboostEnabled': false,
  'ignition.knockEnabled': false,
};

/** A flat target from mid-range up, the shape a player draws when they just want more. */
const flat = (psi) => S.RPM.map((r) => (r < 2500 ? 0 : r < 3500 ? Math.round(psi * 0.5) : psi));

const FINITE_KEYS = ['hp', 'torque', 'afr', 'map', 'duty', 'lambda', 'boostPsi', 'peakPressure', 'boostTarget'];

function assertFinite(pull) {
  expect(Number.isFinite(pull.peakHp)).toBe(true);
  expect(Number.isFinite(pull.peakTq)).toBe(true);
  for (const p of pull.points) {
    for (const key of FINITE_KEYS) {
      if (p[key] == null) continue;
      expect(Number.isFinite(p[key]), `${key} at ${p.rpm} RPM`).toBe(true);
    }
  }
}

describe('selectable boost', () => {
  it('lets the target, the gate and the gear limit reach at least 50 psi', () => {
    expect(S.BOOST_TARGET_MAX_PSI).toBeGreaterThanOrEqual(50);
    const duty = S.BOOST_CONTROLLER_MAX_DUTY_PCT;
    expect(S.gateHoldPsi({ type: 'electronic', springPsi: 7 }, duty)).toBeGreaterThanOrEqual(S.BOOST_TARGET_MAX_PSI);
    expect(S.gateHoldPsi({ type: 'pneumatic', springPsi: S.WASTEGATE_SPRING_MAX_PSI }, duty))
      .toBeGreaterThanOrEqual(S.BOOST_TARGET_MAX_PSI);
    expect(S.WASTEGATE_SPRING_MIN_PSI).toBeLessThanOrEqual(7);
    const cal = S.defaultEcuCalibration();
    expect(Math.min(...cal.boost.gearLimit.z)).toBeGreaterThanOrEqual(S.BOOST_TARGET_MAX_PSI);
    expect(S.BOOST_AXIS.at(-1)).toBe(S.BOOST_TARGET_MAX_PSI);
    // 50 psi is about 446 kPa absolute. The 5-bar sensor has to read it.
    const mapAt50 = S.BARO_KPA + 50 * S.PSI_TO_KPA;
    expect(mapAt50).toBeGreaterThan(440);
    expect(mapAt50).toBeLessThan(460);
    expect(S.LINEAR_SCALES.map['5bar'].max).toBeGreaterThanOrEqual(mapAt50);
  });

  it('leaves the Honda turbo presets on the boost they shipped with', () => {
    expect(S.presetById('d16a9-ed9').induction.boost).toEqual([0, 0, 2, 6, 10, 10, 10, 9.5]);
    expect(S.presetById('k20a-turbo').induction.boost).toEqual([0, 0, 4, 9, 15, 15, 14.5, 14]);
  });
});

describe('winding the target up', () => {
  it('asks the ED9 and the K20 for 50 psi instead of holding them near 14', () => {
    for (const id of ['d16a9-ed9', 'k20a-turbo']) {
      const stock = S.buildRig({ preset: id }).pull(100);
      const wound = S.buildRig({ preset: id, build: { boostCurve: flat(50) }, cal: OPEN }).pull(100);
      assertFinite(stock);
      assertFinite(wound);
      const asked = Math.max(...wound.points.map((p) => p.boostTarget));
      const made = Math.max(...wound.points.map((p) => p.boostPsi));
      const stockMade = Math.max(...stock.points.map((p) => p.boostPsi));
      // The old caps were a 40 psi gear limit and a gate that held about 30 psi at
      // full duty. A wide-open dyno point is 100 kPa against a 101.3 kPa barometer,
      // so the throttle-request table takes a couple of psi back; that is not a cap.
      expect(asked, id).toBeGreaterThan(45);
      expect(wound.points.some((p) => p.gateLimited === 'duty'), id).toBe(false);
      expect(made, id).toBeGreaterThan(stockMade);
      expect(made, id).toBeGreaterThan(14);
      expect(made, id).toBeLessThanOrEqual(50.05);
    }
  });

  it('lets the physics break an overboosted Honda instead of clamping the target', () => {
    // Large compressor and turbine, so the shortfall is the engine, not a tiny turbo
    // that was never going to make 50. Protections stay on: they may cut boost, and
    // the log has to say why.
    for (const id of ['d16a9-ed9', 'k20a-turbo']) {
      const pull = S.buildRig({
        preset: id,
        build: { boostCurve: flat(50), compressorIdx: 2, turbineIdx: 2, sensorHw: { map: '5bar' } },
      }).pull(100);
      assertFinite(pull);
      const made = Math.max(...pull.points.map((p) => p.boostPsi));
      const asked = Math.max(...pull.points.map((p) => p.boostTarget));
      expect(made, id).toBeGreaterThan(20);
      expect(asked, id).toBeGreaterThan(14);
      const types = new Set(pull.events.map((e) => e.type));
      const broke = pull.points.some((p) => p.knock || p.pressureRisk || p.fuelLimited || p.duty >= 90)
        || ['knock', 'fuel', 'bearing', 'compressor', 'misfire', 'rich', 'dutyprot', 'knockprot', 'underboost'].some((t) => types.has(t));
      expect(broke, `${id} events: ${[...types].join(',')}`).toBe(true);
      for (const e of pull.events) {
        expect(e.msg, e.type).toBeTruthy();
        expect(e.cause, e.type).toBeTruthy();
        expect(e.fix, e.type).toBeTruthy();
      }
    }
  });

  it('sizes the MAP axis past 450 kPa when the target is 50 psi', () => {
    const peak = S.peakMapKpaOf({ turboOn: true, boostCurve: flat(50) });
    expect(peak).toBeGreaterThan(440);
    const axes = S.engineAxes({ redline: 7600, peakMapKpa: peak });
    expect(axes.load[0]).toBeGreaterThanOrEqual(peak);
    expect(axes.load.every((k) => Number.isFinite(k))).toBe(true);
    const cal = S.defaultEcuCalibration();
    const duties = cal.boost.baseDuty.z.flat();
    expect(duties.every((d) => Number.isFinite(d) && d >= 0 && d <= 100)).toBe(true);
    expect(cal.boost.baseDuty.y.at(-1)).toBe(S.BOOST_TARGET_MAX_PSI);
  });
});
