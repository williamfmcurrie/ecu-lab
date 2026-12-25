/**
 * The Honda garage: which catalogue engines are the front door, and the tools that
 * belong with them. Display order lives here so the catalogue itself (`ENGINE_PRESETS`,
 * `PRESET_GROUPS`) stays in first-appearance order for the physics tests.
 */

import { ENGINE_PRESETS, presetById } from '../sim/index.js';

/** The car the garage launches when a tool is opened before an engine is loaded. */
export const HONDA_FEATURED_ID = 'k20a-dc5';

/**
 * Closest Forza garage car for each Honda preset. Street-turbo builds share the
 * naturally aspirated car's picture: they are the same shell.
 *
 * `related` is true when Forza has no exact match for the preset's car, so the
 * garage can name the stand-in without pretending it is the same model.
 *
 * @typedef {object} HondaForzaArt
 * @property {string} file basename under `public/cars/`
 * @property {string} forza short Forza car name shown on the card
 * @property {boolean} related
 */

/**
 * Where the dyno rollers sit under each 3/4 Forza render, as percentages of the
 * picture. The rear wheel is higher in the frame than the front one, so the two
 * drums cannot share a ground line.
 *
 * @typedef {object} HondaDynoStaging
 * @property {number} rearX rear drum centre, % of picture width
 * @property {number} frontX front drum centre, % of picture width
 * @property {number} rearBottom rear drum offset from the picture bottom, %
 * @property {number} frontBottom front drum offset from the picture bottom, %
 */

/** @type {Record<string, HondaDynoStaging>} */
export const HONDA_DYNO_STAGING = {
  dc5: { rearX: 22, frontX: 66, rearBottom: 26, frontBottom: 12 },
  jazz: { rearX: 22, frontX: 70, rearBottom: 18, frontBottom: 14 },
  crx: { rearX: 20, frontX: 60, rearBottom: 26, frontBottom: 15 },
  dc2: { rearX: 21, frontX: 67, rearBottom: 26, frontBottom: 12 },
  prelude: { rearX: 22, frontX: 67, rearBottom: 26, frontBottom: 12 },
};

/** @type {Record<string, HondaForzaArt>} */
export const HONDA_FORZA_ART = {
  'k20a-dc5': { file: 'dc5', forza: 'Forza RSX Type S', related: true },
  'l13z1-jazz': { file: 'jazz', forza: 'Forza Fit Sport', related: true },
  'd16a9-ed9': { file: 'crx', forza: 'Forza CR-X SiR', related: true },
  'b18c-dc2': { file: 'dc2', forza: 'Forza Integra Type R', related: false },
  'h22a-euror': { file: 'prelude', forza: 'Forza Prelude Type SH', related: true },
  'b18c-turbo': { file: 'dc2', forza: 'Forza Integra Type R', related: false },
  'h22a-turbo': { file: 'prelude', forza: 'Forza Prelude Type SH', related: true },
  'k20a-turbo': { file: 'dc5', forza: 'Forza RSX Type S', related: true },
};

/** Short names, in the order the garage shows them. The first is the featured launch. */
export const HONDA_CARD_ORDER = [
  { id: 'k20a-dc5', short: 'DC5 Integra Type R' },
  { id: 'l13z1-jazz', short: 'Jazz 1.4 i-VTEC' },
  { id: 'd16a9-ed9', short: 'ED9 D16A9 Turbo' },
  { id: 'b18c-dc2', short: 'DC2 B18C' },
  { id: 'h22a-euror', short: 'H22A Euro R' },
  { id: 'b18c-turbo', short: 'B18C Street Turbo' },
  { id: 'h22a-turbo', short: 'H22A Street Turbo' },
  { id: 'k20a-turbo', short: 'K20A Street Turbo' },
];

/**
 * Bundled Forza thumbnail for a Honda preset, or null when that preset has none.
 * Uses Vite's relative base so GitHub Pages and the Electron `file://` build both
 * resolve the file from `public/cars/`.
 *
 * @param {string|null|undefined} presetId
 * @returns {string|null}
 */
export function hondaCarImage(presetId) {
  const art = presetId ? HONDA_FORZA_ART[presetId] : null;
  if (!art) return null;
  return `./cars/${art.file}.webp`;
}

/**
 * Dyno roller anchors for a Honda preset, or null when that preset has no picture.
 *
 * @param {string|null|undefined} presetId
 * @returns {HondaDynoStaging|null}
 */
export function hondaDynoStaging(presetId) {
  const art = presetId ? HONDA_FORZA_ART[presetId] : null;
  if (!art) return null;
  return HONDA_DYNO_STAGING[art.file] ?? null;
}

/**
 * One Honda tuning tool and the screen it opens.
 * @typedef {object} HondaTool
 * @property {string} id
 * @property {string} label
 * @property {string} detail
 * @property {string} tab
 * @property {string} section
 */

/** @type {HondaTool[]} */
export const HONDA_TOOLS = [
  { id: 'vtec', label: 'VTEC crossover', detail: 'Low lobe to high lobe', tab: 'build', section: 'engine' },
  { id: 'vtc', label: 'VTC cam angle', detail: 'Intake phaser trim', tab: 'build', section: 'engine' },
  { id: 'logs', label: 'Real logs', detail: 'Link G4 .llg and OBD CSV', tab: 'dyno', section: 'logs' },
  { id: 'tune', label: 'Tune JSON', detail: 'Save and load', tab: 'tune', section: 'airflow' },
  { id: 'bolts', label: 'Bolt-ons', detail: 'Intake, headers, exhaust', tab: 'build', section: 'induction' },
];

/** Discreet credit. The MIT license in LICENSE is the full notice. */
export const PHYSICS_CREDIT = 'Engine physics based on ECU Lab by DNiev, MIT';

/**
 * Honda cards resolved against the catalogue. A missing id is dropped rather than
 * rendering a button that cannot load.
 */
export function hondaCards() {
  return HONDA_CARD_ORDER.flatMap((card) => {
    const preset = presetById(card.id);
    if (!preset) return [];
    const art = HONDA_FORZA_ART[card.id];
    return [{
      ...card,
      preset,
      image: hondaCarImage(card.id),
      forza: art?.forza ?? null,
    }];
  });
}

/** The original non-Honda catalogue, in catalogue order. */
export function otherEngines() {
  return ENGINE_PRESETS.filter((p) => p.manufacturer !== 'Honda');
}

/** Honda first, then everyone else in the order they already had. */
export function hondaFirstGroups(groups) {
  const honda = groups.filter((g) => g.manufacturer === 'Honda');
  const rest = groups.filter((g) => g.manufacturer !== 'Honda');
  return [...honda, ...rest];
}
