/**
 * Maps an ECU Lab engine onto a Meenic/firing-order voice.
 *
 * The firing-order catalogue is a set of voiced engines (cylinder layout, firing
 * order, pipe lengths, redline). ECU Lab's catalogue is a set of physical engines.
 * This file is the seam: every Honda Garage preset and every other catalogue engine
 * names the closest firing-order voice, then the live hardware (displacement,
 * redline, compression, boost) is written over that voice so a K20 still sounds
 * like a high-revving four after the player changes the redline.
 *
 * Presentation only. Nothing here feeds torque, knock or fuelling.
 */

/** @typedef {'firing-order'|'pulse'} NoteEngine */

export const NOTE_ENGINE_FIRING_ORDER = 'firing-order';
export const NOTE_ENGINE_PULSE = 'pulse';

/**
 * Catalogue preset id → firing-order engine name.
 *
 * Honda fours share a 1-3-4-2 even-fire layout. Naturally aspirated VTEC engines
 * take the high-revving hot-hatch voice; the Jazz is the same four scaled down.
 * Turbo Hondas take the EA888 turbo-four voice. The rest of the catalogue maps
 * by layout: VQ V6, turbo straight-six, EA888, cross-plane V8.
 *
 * @type {Record<string, string>}
 */
export const PRESET_FIRING_ORDER = {
  'k20a-dc5': 'Hot Hatch Four',
  'l13z1-jazz': 'Hot Hatch Four',
  'd16a9-ed9': '2.0 TSI EA888',
  'b18c-dc2': 'Hot Hatch Four',
  'h22a-euror': 'Hot Hatch Four',
  'b18c-turbo': '2.0 TSI EA888',
  'h22a-turbo': '2.0 TSI EA888',
  'k20a-turbo': '2.0 TSI EA888',
  'b18c-db8': 'Hot Hatch Four',
  'h22a-eg6': 'Hot Hatch Four',
  'f20c-s2000': 'Hot Hatch Four',
  'vq35de-revup': 'VQ35 Trumpet V6',
  vq35hr: 'VQ35 Trumpet V6',
  n54: 'Turbo Straight-six',
  'b58-m0': 'Turbo Straight-six',
  'b58-m1': 'Turbo Straight-six',
  'ea888-gti': '2.0 TSI EA888',
  'ea888-r': '2.0 TSI EA888',
  ls1: 'Muscle V8',
  ls6: 'Muscle V8',
  lq4: 'Muscle V8',
  lm7: 'Muscle V8',
  lr4: 'Muscle V8',
  'hemi-392': 'Muscle V8',
};

/**
 * Voice used when the bench has no catalogue preset: layout first, then boost.
 *
 * @param {{configuration?: string, turboOn?: boolean, supercharged?: boolean}} hw
 * @returns {string} a firing-order engine name
 */
export function firingOrderNameForLayout(hw = {}) {
  const configuration = hw.configuration || 'I4';
  if (configuration === 'V8') return 'Muscle V8';
  if (configuration === 'V6') return 'VQ35 Trumpet V6';
  if (configuration === 'I6') return 'Turbo Straight-six';
  if (hw.turboOn) return '2.0 TSI EA888';
  if (hw.supercharged) return 'Hot Hatch Four';
  return 'Hot Hatch Four';
}

/**
 * @param {unknown} value
 * @param {number} fallback
 * @returns {number}
 */
export function finiteOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Clamp a live audio parameter. A NaN written into the synth is silence or a
 * thrown frame, so every number that crosses into firing-order goes through here.
 *
 * @param {unknown} value
 * @param {number} lo
 * @param {number} hi
 * @param {number} fallback
 * @returns {number}
 */
export function clampAudio(value, lo, hi, fallback) {
  const n = finiteOr(value, fallback);
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Live drive the synth is allowed to see. Shifts, limiter cuts and a dropped
 * frame can hand over NaN or a negative RPM; none of those may reach the DSP.
 *
 * @param {Record<string, unknown>} frame
 * @returns {{rpm: number, throttle: number, cut: boolean, cranking: boolean,
 *   audible: boolean, boostPsi: number, vtecShare: number, volume: number,
 *   mapKpa: number}}
 */
export function sanitizeDrive(frame = {}) {
  return {
    rpm: clampAudio(frame.rpm, 0, 20000, 0),
    throttle: clampAudio(frame.throttle ?? frame.load, 0, 1, 0),
    cut: Boolean(frame.cut),
    cranking: Boolean(frame.cranking),
    audible: Boolean(frame.audible),
    boostPsi: clampAudio(frame.boostPsi, 0, 80, 0),
    vtecShare: clampAudio(frame.vtecShare, 0, 1, 0),
    volume: clampAudio(frame.volume, 0, 2, 1),
    mapKpa: clampAudio(frame.mapKpa, 10, 400, 101),
  };
}

/**
 * Hardware the voice is rebuilt from. Separate from the per-frame drive so a
 * redline change rebuilds the engine and a throttle change does not.
 *
 * @param {Record<string, unknown>} hw
 * @returns {{presetId: string|null, configuration: string, litres: number,
 *   redline: number, compression: number, bore: number, stroke: number,
 *   turboOn: boolean, supercharged: boolean, firingOrderName: string}}
 */
export function sanitizeHardware(hw = {}) {
  const presetId = typeof hw.presetId === 'string' && hw.presetId ? hw.presetId : null;
  const configuration = typeof hw.configuration === 'string' ? hw.configuration : 'I4';
  const turboOn = Boolean(hw.turboOn);
  const supercharged = Boolean(hw.supercharged);
  const firingOrderName = (presetId && PRESET_FIRING_ORDER[presetId])
    || firingOrderNameForLayout({ configuration, turboOn, supercharged });
  return {
    presetId,
    configuration,
    litres: clampAudio(hw.litres ?? hw.displacementL, 0.4, 12, 2),
    redline: clampAudio(hw.redline, 2000, 16000, 7000),
    compression: clampAudio(hw.compression, 6, 16, 10.5),
    bore: clampAudio(hw.bore, 50, 120, 86),
    stroke: clampAudio(hw.stroke, 50, 120, 86),
    turboOn,
    supercharged,
    firingOrderName,
  };
}

/**
 * Stable key for "does the worklet need a new engine?". Temperature and throttle
 * are not in it; layout, size, boost hardware and the catalogue voice are.
 *
 * @param {ReturnType<typeof sanitizeHardware>} hw
 * @returns {string}
 */
export function hardwareKey(hw) {
  return [
    hw.firingOrderName, hw.configuration, hw.litres.toFixed(3), hw.redline,
    hw.compression.toFixed(2), hw.bore.toFixed(1), hw.stroke.toFixed(1),
    hw.turboOn ? 'T' : 'N', hw.supercharged ? 'S' : 'N',
  ].join('|');
}

/**
 * Which note engine should actually run.
 *
 * @param {{preferred?: string, firingOrderReady?: boolean, firingOrderFailed?: boolean}} state
 * @returns {NoteEngine}
 */
export function resolveNoteEngine(state = {}) {
  if (state.preferred === NOTE_ENGINE_PULSE) return NOTE_ENGINE_PULSE;
  if (state.firingOrderFailed || !state.firingOrderReady) return NOTE_ENGINE_PULSE;
  return NOTE_ENGINE_FIRING_ORDER;
}
