/**
 * Which 3D chassis a preset or strip body wears, and the dimensions the mesh builder
 * sculpts from. Presentation only: none of these numbers feed the physics.
 */

import { CAR_BODIES, DRIVETRAIN_OPTS, presetById } from '../../sim/index.js';
import { scene3d } from '../theme.js';

/**
 * @typedef {object} ChassisSpec
 * @property {string} id
 * @property {string} family
 * @property {string} paint
 * @property {boolean} turbo
 * @property {boolean} wing
 * @property {boolean} fmic
 * @property {boolean} bigExhaust
 * @property {number} doors 2 | 4 | 5
 * @property {number} length m
 * @property {number} width m
 * @property {number} height m
 * @property {number} wheelbase m
 * @property {number} track m
 * @property {number} wheelRadius m
 * @property {number} rideHeight m
 * @property {'fwd'|'rwd'|'awd'} drive
 * @property {string} caliper
 * @property {'fastback'|'wedge'|'tallhatch'|'saloon'|'coupe'|'supercar'|'van'|'truck'} silhouette
 */

/** @type {Record<string, Partial<ChassisSpec> & {silhouette: ChassisSpec['silhouette']}>} */
const HONDA = {
  'k20a-dc5': {
    family: 'dc5', silhouette: 'fastback', paint: scene3d.championshipWhite,
    turbo: false, wing: true, fmic: false, bigExhaust: false, doors: 2,
    length: 4.39, width: 1.73, height: 1.33, wheelbase: 2.57, track: 1.48,
    wheelRadius: 0.31, rideHeight: 0.13, caliper: scene3d.caliper,
  },
  'k20a-turbo': {
    family: 'dc5', silhouette: 'fastback', paint: scene3d.nighthawkBlack,
    turbo: true, wing: true, fmic: true, bigExhaust: true, doors: 2,
    length: 4.39, width: 1.73, height: 1.33, wheelbase: 2.57, track: 1.48,
    wheelRadius: 0.31, rideHeight: 0.12, caliper: scene3d.caliper,
  },
  'l13z1-jazz': {
    family: 'jazz', silhouette: 'tallhatch', paint: scene3d.newFormulaRed,
    turbo: false, wing: false, fmic: false, bigExhaust: false, doors: 5,
    length: 4.10, width: 1.69, height: 1.53, wheelbase: 2.50, track: 1.46,
    wheelRadius: 0.29, rideHeight: 0.15, caliper: scene3d.caliperDark,
  },
  'd16a9-ed9': {
    family: 'crx', silhouette: 'wedge', paint: scene3d.newFormulaRed,
    turbo: true, wing: false, fmic: true, bigExhaust: true, doors: 2,
    length: 3.76, width: 1.68, height: 1.27, wheelbase: 2.30, track: 1.44,
    wheelRadius: 0.28, rideHeight: 0.12, caliper: scene3d.caliperDark,
  },
  'b18c-dc2': {
    family: 'dc2', silhouette: 'coupe', paint: scene3d.championshipWhite,
    turbo: false, wing: true, fmic: false, bigExhaust: false, doors: 2,
    length: 4.38, width: 1.70, height: 1.32, wheelbase: 2.57, track: 1.47,
    wheelRadius: 0.30, rideHeight: 0.12, caliper: scene3d.caliper,
  },
  'b18c-turbo': {
    family: 'dc2', silhouette: 'coupe', paint: scene3d.championshipWhite,
    turbo: true, wing: true, fmic: true, bigExhaust: true, doors: 2,
    length: 4.38, width: 1.70, height: 1.32, wheelbase: 2.57, track: 1.47,
    wheelRadius: 0.30, rideHeight: 0.12, caliper: scene3d.caliper,
  },
  'b18c-db8': {
    family: 'db8', silhouette: 'saloon', paint: scene3d.championshipWhite,
    turbo: false, wing: true, fmic: false, bigExhaust: false, doors: 4,
    length: 4.38, width: 1.70, height: 1.34, wheelbase: 2.57, track: 1.47,
    wheelRadius: 0.30, rideHeight: 0.13, caliper: scene3d.caliper,
  },
  'h22a-euror': {
    family: 'accord', silhouette: 'saloon', paint: scene3d.milanoRed,
    turbo: false, wing: false, fmic: false, bigExhaust: false, doors: 4,
    length: 4.67, width: 1.76, height: 1.45, wheelbase: 2.67, track: 1.50,
    wheelRadius: 0.31, rideHeight: 0.14, caliper: scene3d.caliper,
  },
  'h22a-eg6': {
    family: 'eg6', silhouette: 'wedge', paint: scene3d.newFormulaRed,
    turbo: false, wing: false, fmic: false, bigExhaust: false, doors: 2,
    length: 4.07, width: 1.70, height: 1.30, wheelbase: 2.57, track: 1.47,
    wheelRadius: 0.29, rideHeight: 0.13, caliper: scene3d.caliperDark,
  },
  'h22a-turbo': {
    family: 'accord', silhouette: 'saloon', paint: scene3d.nighthawkBlack,
    turbo: true, wing: false, fmic: true, bigExhaust: true, doors: 4,
    length: 4.67, width: 1.76, height: 1.45, wheelbase: 2.67, track: 1.50,
    wheelRadius: 0.31, rideHeight: 0.13, caliper: scene3d.caliper,
  },
  'f20c-s2000': {
    family: 's2000', silhouette: 'coupe', paint: scene3d.newFormulaRed,
    turbo: false, wing: true, fmic: false, bigExhaust: false, doors: 2,
    length: 4.14, width: 1.90, height: 1.28, wheelbase: 2.40, track: 1.56,
    wheelRadius: 0.32, rideHeight: 0.11, caliper: scene3d.caliper,
  },
};

/** @type {Record<string, Partial<ChassisSpec> & {silhouette: ChassisSpec['silhouette']}>} */
const BODIES = {
  jazz: HONDA['l13z1-jazz'],
  crx: HONDA['d16a9-ed9'],
  dc2: HONDA['b18c-dc2'],
  dc5: HONDA['k20a-dc5'],
  prelude: HONDA['h22a-euror'],
  db8: HONDA['b18c-db8'],
  eg6: HONDA['h22a-eg6'],
  s2000: HONDA['f20c-s2000'],
  coupe: {
    family: 'coupe', silhouette: 'coupe', paint: scene3d.fallbackPaint,
    turbo: false, wing: false, fmic: false, bigExhaust: false, doors: 2,
    length: 4.40, width: 1.78, height: 1.32, wheelbase: 2.65, track: 1.52,
    wheelRadius: 0.32, rideHeight: 0.13, caliper: scene3d.caliperDark,
  },
  supercar: {
    family: 'supercar', silhouette: 'supercar', paint: scene3d.electronBlue,
    turbo: false, wing: true, fmic: false, bigExhaust: true, doors: 2,
    length: 4.50, width: 1.90, height: 1.18, wheelbase: 2.70, track: 1.62,
    wheelRadius: 0.33, rideHeight: 0.10, caliper: scene3d.caliper,
  },
  sedan: {
    family: 'sedan', silhouette: 'saloon', paint: scene3d.satinSilver,
    turbo: false, wing: false, fmic: false, bigExhaust: false, doors: 4,
    length: 4.70, width: 1.80, height: 1.44, wheelbase: 2.85, track: 1.54,
    wheelRadius: 0.32, rideHeight: 0.14, caliper: scene3d.caliperDark,
  },
  van: {
    family: 'van', silhouette: 'van', paint: scene3d.vogueSilver,
    turbo: false, wing: false, fmic: false, bigExhaust: false, doors: 5,
    length: 4.90, width: 1.88, height: 1.82, wheelbase: 3.10, track: 1.58,
    wheelRadius: 0.34, rideHeight: 0.18, caliper: scene3d.caliperDark,
  },
  truck: {
    family: 'truck', silhouette: 'truck', paint: scene3d.nighthawkBlack,
    turbo: false, wing: false, fmic: false, bigExhaust: true, doors: 2,
    length: 5.20, width: 1.92, height: 1.78, wheelbase: 3.55, track: 1.64,
    wheelRadius: 0.38, rideHeight: 0.22, caliper: scene3d.caliperDark,
  },
};

/**
 * @param {number|undefined} driveIdx
 * @returns {'fwd'|'rwd'|'awd'}
 */
export function driveOf(driveIdx) {
  const drive = DRIVETRAIN_OPTS[driveIdx ?? 0]?.drive;
  return drive === 'fwd' || drive === 'awd' ? drive : 'rwd';
}

/**
 * @param {object} [input]
 * @param {string|null} [input.presetId]
 * @param {number} [input.bodyIdx]
 * @param {number} [input.driveIdx]
 * @param {boolean} [input.turboOn]
 * @returns {ChassisSpec}
 */
export function chassisFor(input = {}) {
  const preset = input.presetId ? presetById(input.presetId) : null;
  const honda = preset && HONDA[preset.id];
  const body = CAR_BODIES[input.bodyIdx ?? 0];
  const fromBody = body ? BODIES[body.body] : BODIES.coupe;
  // The drag-strip body picker is the car on the rollers and the lane. A Honda
  // preset only chooses the chassis when the bench car is still that preset's body.
  const hondaBodies = new Set(['jazz', 'crx', 'dc2', 'dc5', 'prelude', 'db8', 'eg6', 's2000']);
  const base = (body && hondaBodies.has(body.body) && fromBody)
    ? fromBody
    : (honda || fromBody || BODIES.coupe);
  const turbo = honda ? !!honda.turbo : !!input.turboOn;
  return {
    id: preset?.id ?? body?.body ?? 'coupe',
    family: base.family ?? 'coupe',
    paint: base.paint ?? scene3d.fallbackPaint,
    turbo,
    wing: !!base.wing,
    fmic: (honda && base === honda) ? !!honda.fmic : turbo,
    bigExhaust: (honda && base === honda) ? !!honda.bigExhaust : turbo,
    doors: /** @type {2|4|5} */ (base.doors ?? 2),
    length: base.length ?? 4.4,
    width: base.width ?? 1.75,
    height: base.height ?? 1.32,
    wheelbase: base.wheelbase ?? 2.6,
    track: base.track ?? 1.5,
    wheelRadius: base.wheelRadius ?? 0.31,
    rideHeight: base.rideHeight ?? 0.13,
    drive: driveOf(input.driveIdx ?? preset?.car?.driveIdx ?? (honda ? 2 : 0)),
    caliper: base.caliper ?? scene3d.caliperDark,
    silhouette: base.silhouette,
  };
}

/** Every Honda garage preset id, in garage order. */
export const HONDA_CHASSIS_IDS = Object.keys(HONDA);

/**
 * Bundled GLB for a chassis family, or null when the procedural fallback should draw.
 * @param {string} family
 * @returns {string|null}
 */
export function glbFileFor(family) {
  if (family === 'dc5') return 'dc5-integra-type-r-jdm.glb';
  if (family === 'dc2') return 'dc2-integra-type-r-1995.glb';
  if (family === 'jazz') return 'jazz-ge8-fit-sport.glb';
  if (family === 'accord') return 'accord-euror-cl7.glb';
  if (family === 'crx') return 'alt-civic-eg6-hatch.glb';
  if (family === 'db8') return 'integra-db8-4door-updated.glb';
  if (family === 'eg6') return 'alt-civic-eg6-hatch.glb';
  if (family === 's2000') return 's2000-pandem-widebody.glb';
  return null;
}
