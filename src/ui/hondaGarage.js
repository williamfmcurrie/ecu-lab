/**
 * The Honda garage: which catalogue engines are the front door, and the tools that
 * belong with them. Display order lives here so the catalogue itself (`ENGINE_PRESETS`,
 * `PRESET_GROUPS`) stays in first-appearance order for the physics tests.
 */

import { ENGINE_PRESETS, presetById } from '../sim/index.js';

/** The car the garage launches when a tool is opened before an engine is loaded. */
export const HONDA_FEATURED_ID = 'k20a-dc5';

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
  { id: 'b18c-db8', short: 'DB8 B18C GSR' },
  { id: 'h22a-eg6', short: 'EG6 H2B' },
  { id: 'f20c-s2000', short: 'S2000 F20C' },
];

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
    return preset ? [{ ...card, preset }] : [];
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
