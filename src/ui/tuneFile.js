/**
 * A calibration as JSON the player can save, load and hand to someone else.
 *
 * The file is the tables and the two Honda controls that move them (VTEC crossover and
 * VTC trim), plus boost and the MAF scalar those tables were written against. It is not
 * the whole car: loading it onto a different engine is the player's choice, and the
 * preset label comes off because the tables are no longer that preset's factory file.
 */

export const TUNE_FILE_KIND = 'ecu-lab-tune';
export const TUNE_FILE_VERSION = 1;

/**
 * @param {{ build: any, tune: any }} state
 */
export function exportTune(state) {
  const { build, tune } = state;
  return {
    kind: TUNE_FILE_KIND,
    version: TUNE_FILE_VERSION,
    presetId: build.presetId ?? null,
    savedAt: new Date().toISOString(),
    ve: tune.ve,
    timing: tune.timing,
    afr: tune.afr,
    ecu: tune.ecu,
    layout: tune.layout ?? null,
    boostCurve: build.boostCurve,
    mafScalar: build.mafScalar,
    vtecCrossoverRpm: build.engineConfig?.vtec?.crossoverRpm ?? null,
    vtcOffsetDeg: build.engineConfig?.vtcOffsetDeg ?? 0,
  };
}

/** @param {object} tune */
export function serialiseTune(tune) {
  return JSON.stringify(tune, null, 2);
}

/**
 * @param {unknown} value
 * @returns {value is number[][]}
 */
function table(value) {
  return Array.isArray(value) && value.length > 0
    && value.every((row) => Array.isArray(row) && row.length === value[0].length && row.every((n) => typeof n === 'number' && Number.isFinite(n)));
}

/**
 * @param {string} text
 * @returns {{ ok: true, tune: object } | { ok: false, error: string }}
 */
export function parseTune(text) {
  if (typeof text !== 'string' || text.length > 2_000_000) {
    return { ok: false, error: 'That file is empty or larger than a calibration should be.' };
  }
  let raw;
  try { raw = JSON.parse(text); }
  catch { return { ok: false, error: 'That file is not JSON.' }; }
  if (!raw || typeof raw !== 'object' || raw.kind !== TUNE_FILE_KIND) {
    return { ok: false, error: 'This JSON is not an ECU Lab tune. It needs "kind": "ecu-lab-tune".' };
  }
  if (raw.version !== TUNE_FILE_VERSION) {
    return { ok: false, error: `This tune is version ${raw.version}. This build reads version ${TUNE_FILE_VERSION}.` };
  }
  if (!table(raw.ve) || !table(raw.timing) || !table(raw.afr)) {
    return { ok: false, error: 'VE, spark or fuel is missing or has a cell that is not a number.' };
  }
  if (raw.boostCurve != null && !(Array.isArray(raw.boostCurve) && (raw.boostCurve.length === 8 || raw.boostCurve.length === 12) && raw.boostCurve.every((n) => typeof n === 'number' && Number.isFinite(n)))) {
    return { ok: false, error: 'The boost curve must be 8 or 12 numbers.' };
  }
  if (raw.ecu != null && (typeof raw.ecu !== 'object' || Array.isArray(raw.ecu))) {
    return { ok: false, error: 'The ECU block is not an object.' };
  }
  return {
    ok: true,
    tune: {
      ve: raw.ve,
      timing: raw.timing,
      afr: raw.afr,
      ecu: raw.ecu ?? null,
      layout: typeof raw.layout === 'string' || raw.layout == null ? raw.layout ?? null : null,
      boostCurve: raw.boostCurve ?? null,
      mafScalar: typeof raw.mafScalar === 'number' && Number.isFinite(raw.mafScalar) ? raw.mafScalar : null,
      vtecCrossoverRpm: typeof raw.vtecCrossoverRpm === 'number' && Number.isFinite(raw.vtecCrossoverRpm) ? raw.vtecCrossoverRpm : null,
      vtcOffsetDeg: typeof raw.vtcOffsetDeg === 'number' && Number.isFinite(raw.vtcOffsetDeg) ? raw.vtcOffsetDeg : null,
    },
  };
}
