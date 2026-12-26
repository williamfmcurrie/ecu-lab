/**
 * Honda valvetrain names, and the words each screen uses for cam phasing.
 *
 * Saved tunes keep the `vvt` key. A Honda on screen says VTC. Any other engine
 * keeps VVT, because that same page is also VANOS and the other makers' phasers.
 */

/** @typedef {{ label: string, detail: string, parked: string }} HondaValveTrain */

/** @type {Record<string, HondaValveTrain>} */
export const HONDA_VALVE_TRAINS = {
  'k20a-dc5': {
    label: 'i-VTEC (VTEC + VTC)',
    detail: 'VTEC switches to the high lobe, and VTC continuously phases the intake cam.',
    parked: 'VTC is switched off. Select VTC (intake) on BUILD › ENGINE and these targets move the intake cam.',
  },
  'k20a-turbo': {
    label: 'i-VTEC (VTEC + VTC)',
    detail: 'VTEC switches to the high lobe, and VTC continuously phases the intake cam.',
    parked: 'VTC is switched off. Select VTC (intake) on BUILD › ENGINE and these targets move the intake cam.',
  },
  'l13z1-jazz': {
    label: 'i-VTEC',
    detail: 'SOHC i-VTEC. VTC phases the single cam. There is no second lobe to switch.',
    parked: 'VTC is switched off. Select VTC (intake) on BUILD › ENGINE and these targets move the single cam.',
  },
  'b18c-dc2': {
    label: 'DOHC VTEC',
    detail: 'Lobe-switching VTEC only. No continuous VTC cam phasing.',
    parked: 'Lobe-switching VTEC only — no continuous VTC — so these targets do not move the cams.',
  },
  'b18c-turbo': {
    label: 'DOHC VTEC',
    detail: 'Lobe-switching VTEC only. No continuous VTC cam phasing.',
    parked: 'Lobe-switching VTEC only — no continuous VTC — so these targets do not move the cams.',
  },
  'b18c-db8': {
    label: 'DOHC VTEC',
    detail: 'Lobe-switching VTEC only. The GSR high lobe locks in near 4,400 rpm. No continuous VTC cam phasing.',
    parked: 'Lobe-switching VTEC only — no continuous VTC — so these targets do not move the cams.',
  },
  'h22a-euror': {
    label: 'DOHC VTEC',
    detail: 'Lobe-switching VTEC only. No continuous VTC cam phasing.',
    parked: 'Lobe-switching VTEC only — no continuous VTC — so these targets do not move the cams.',
  },
  'h22a-eg6': {
    label: 'DOHC VTEC',
    detail: 'Lobe-switching VTEC only. No continuous VTC cam phasing.',
    parked: 'Lobe-switching VTEC only — no continuous VTC — so these targets do not move the cams.',
  },
  'h22a-turbo': {
    label: 'DOHC VTEC',
    detail: 'Lobe-switching VTEC only. No continuous VTC cam phasing.',
    parked: 'Lobe-switching VTEC only — no continuous VTC — so these targets do not move the cams.',
  },
  'd16a9-ed9': {
    label: 'DOHC 16v (Non-VTEC)',
    detail: 'No VTEC crossover and no VTC.',
    parked: 'No VTEC and no VTC, so these targets do not move the cams.',
  },
  'f20c-s2000': {
    label: 'DOHC VTEC',
    detail: 'Lobe-switching VTEC only. The F20C high lobe locks in near 6,000 rpm. No continuous VTC cam phasing.',
    parked: 'Lobe-switching VTEC only — no continuous VTC — so these targets do not move the cams.',
  },
};

/**
 * The crisp valvetrain name for a Honda preset, or null for every other engine.
 * @param {object|null|undefined} preset
 * @returns {HondaValveTrain|null}
 */
export function hondaValveTrain(preset) {
  if (preset?.manufacturer !== 'Honda') return null;
  return HONDA_VALVE_TRAINS[preset.id] ?? null;
}

/** @param {object|null|undefined} preset */
export function isHondaPreset(preset) {
  return preset?.manufacturer === 'Honda';
}

/**
 * Words for the cam-phasing tab, page title, gauges and log channels.
 * @param {object|null|undefined} preset
 */
export function camWords(preset) {
  const honda = isHondaPreset(preset);
  return {
    honda,
    tab: honda ? 'VTC' : 'VVT',
    title: honda ? 'VTC' : 'Variable cam timing',
    command: honda ? 'VTC' : 'Variable Cam Timing',
    tuneRef: honda ? 'TUNE › VTC' : 'TUNE › VVT',
    phaserHeading: honda ? 'VTC' : 'Cam Phasers',
    intakeLive: honda ? 'VTC Intake Cam' : 'Intake cam',
    targetLive: honda ? 'VTC Target' : 'Target',
    exhaustLive: 'Exhaust cam',
    channelIntake: honda ? 'VTC Intake Cam' : null,
    channelTarget: honda ? 'VTC Target' : null,
    gauge: honda ? 'VTC CAM ANGLE' : 'CAMS IN / EX',
    gaugeBoth: honda ? 'VTC IN / EX' : 'CAMS IN / EX',
  };
}

/** Segment labels for the BUILD phaser control. The ids stay the hardware ids. */
const HONDA_PHASE = {
  none: 'No VTC',
  intake: 'VTC (intake)',
  dual: 'Intake + exhaust',
};

/**
 * @param {object|null|undefined} preset
 * @param {{id: string, label: string}[]} opts
 * @returns {{id: string, label: string}[]}
 */
export function phaseOptions(preset, opts) {
  if (!isHondaPreset(preset)) return opts.map((o) => ({ id: o.id, label: o.label }));
  return opts.map((o) => ({ id: o.id, label: HONDA_PHASE[o.id] ?? o.label }));
}

/**
 * Honda display copy for ECU fields. `path` is not one of the keys here, so a
 * spread keeps the calibration path, the units and the stored table.
 */
const HONDA_FIELDS = {
  'vvt.intakeTarget': {
    label: 'VTC Cam Angle',
    tip: 'VTC target: how far the intake cam is advanced. More below 3500 RPM for low-down torque; less up top.',
    help: 'Degrees of VTC intake-cam advance. Earlier intake close traps more charge at low speed and less at high speed, and earlier opening adds overlap. K-series i-VTEC and the Jazz SOHC i-VTEC use this map. DOHC VTEC (B-series and H-series) and the non-VTEC D16 have no VTC, so the map does not move their cams.',
  },
  'vvt.exhaustTarget': {
    label: 'Exhaust cam retard',
    tip: 'How far an exhaust phaser retards the exhaust cam. Honda VTC on these engines is intake-only, so this stays at zero.',
  },
  'vvt.rateDegS': {
    label: 'VTC rate',
    tip: 'How fast VTC can move the intake cam.',
    help: 'How fast oil pressure can swing the cam under VTC.',
  },
  'vvt.gain': {
    label: 'VTC gain',
    tip: 'How hard the ECU drives VTC to its target. Too high and the cam overshoots.',
    help: 'How hard the controller drives VTC toward the target. Too high and the cam overshoots and hunts.',
  },
  'vvt.minOilC': {
    label: 'VTC unlocks above',
    tip: 'VTC stays on its lock pin until the oil is warm enough to move the cam predictably.',
    help: 'VTC stays on its lock pin until the oil is warm enough to move the cam predictably.',
  },
  'airflow.camVeCorr': {
    label: 'VE by VTC angle',
    yLabel: 'VTC °',
    tip: 'Corrects the AIRFLOW table as VTC moves the intake cam. Needs VTC.',
  },
};

/**
 * The field the screen shows. The path and the stored table stay the original.
 * @param {object} meta
 * @param {object|null|undefined} preset
 */
export function presentField(meta, preset) {
  if (!isHondaPreset(preset)) return meta;
  const over = HONDA_FIELDS[meta.path];
  return over ? { ...meta, ...over } : meta;
}

const HONDA_VVT_GUIDE = {
  does: 'Where VTC puts the intake cam at each speed and load.',
  when: 'On a Honda with VTC — K-series i-VTEC, and the Jazz SOHC i-VTEC. A first try is 15–25° of advance below 3500 RPM, then a pull to compare. DOHC VTEC (B-series and H-series) and the non-VTEC D16 have no VTC.',
  leave: 'Parked at zero, VTC leaves the cam on the grind.',
};

/**
 * @param {string} section
 * @param {object|null|undefined} preset
 * @param {Record<string, {does: string, when: string, leave: string}>} guides
 */
export function pageGuideFor(section, preset, guides) {
  if (section === 'vvt' && isHondaPreset(preset)) return HONDA_VVT_GUIDE;
  return guides[section];
}

/**
 * The note on the cam-phasing page when the cams cannot move.
 * @param {object|null|undefined} preset
 * @returns {string}
 */
export function fixedCamNote(preset) {
  const train = hondaValveTrain(preset);
  if (train) return `${train.label}. ${train.parked}`;
  return 'This engine has fixed cams. Fit cam phasers on BUILD → ENGINE and the targets below start moving the valve events.';
}

/**
 * Log-channel label. The channel id stays; only the words change on a Honda.
 * @param {{id: string, label: string}} channel
 * @param {object|null|undefined} preset
 * @returns {string}
 */
export function channelLabel(channel, preset) {
  const words = camWords(preset);
  if (channel.id === 'camIn' && words.channelIntake) return words.channelIntake;
  if (channel.id === 'camInTarget' && words.channelTarget) return words.channelTarget;
  return channel.label;
}
