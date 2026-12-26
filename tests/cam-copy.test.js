/**
 * Honda screens say VTC and name each valvetrain. The calibration path stays `vvt`.
 */

import { describe, expect, it } from 'vitest';

import { presetById } from '../src/sim/index.js';
import {
  camWords, channelLabel, fixedCamNote, hondaValveTrain, phaseOptions, presentField,
} from '../src/ui/camCopy.js';

/** @type {Record<string, string>} */
const LABELS = {
  'k20a-dc5': 'i-VTEC (VTEC + VTC)',
  'k20a-turbo': 'i-VTEC (VTEC + VTC)',
  'l13z1-jazz': 'i-VTEC',
  'b18c-dc2': 'DOHC VTEC',
  'b18c-turbo': 'DOHC VTEC',
  'b18c-db8': 'DOHC VTEC',
  'h22a-euror': 'DOHC VTEC',
  'h22a-eg6': 'DOHC VTEC',
  'h22a-turbo': 'DOHC VTEC',
  'f20c-s2000': 'DOHC VTEC',
  'd16a9-ed9': 'DOHC 16v (Non-VTEC)',
};

describe('Honda valvetrain names', () => {
  it('names each Honda preset, and none of that copy says VVT', () => {
    for (const [id, label] of Object.entries(LABELS)) {
      const preset = presetById(id);
      const train = hondaValveTrain(preset);
      expect(train?.label).toBe(label);
      const copy = `${train.label} ${train.detail} ${train.parked} ${fixedCamNote(preset)}`;
      expect(copy).not.toMatch(/\bVVT\b/);
      expect(copy).not.toMatch(/Variable Valve Timing/);
      expect(camWords(preset).tab).toBe('VTC');
      expect(camWords(preset).tuneRef).toBe('TUNE › VTC');
    }
  });

  it('says the Jazz is SOHC i-VTEC with one cam, and B/H/ED9 have no VTC', () => {
    expect(hondaValveTrain(presetById('l13z1-jazz')).detail).toMatch(/SOHC i-VTEC/);
    expect(hondaValveTrain(presetById('l13z1-jazz')).detail).toMatch(/no second lobe/);
    for (const id of ['b18c-dc2', 'b18c-turbo', 'b18c-db8', 'h22a-euror', 'h22a-eg6', 'h22a-turbo', 'f20c-s2000']) {
      expect(hondaValveTrain(presetById(id)).detail).toMatch(/No continuous VTC/);
    }
    expect(hondaValveTrain(presetById('d16a9-ed9')).detail).toMatch(/No VTEC crossover and no VTC/);
  });

  it('leaves a non-Honda engine on VVT', () => {
    const bmw = { manufacturer: 'BMW', id: 'b58' };
    expect(hondaValveTrain(bmw)).toBeNull();
    expect(camWords(bmw).tab).toBe('VVT');
    expect(camWords(bmw).title).toBe('Variable cam timing');
    expect(presentField({ path: 'vvt.intakeTarget', label: 'Intake cam advance' }, bmw).label)
      .toBe('Intake cam advance');
    expect(fixedCamNote(bmw)).toMatch(/cam phasers/);
    expect(fixedCamNote(bmw)).not.toMatch(/\bVTC\b/);
  });

  it('renames the Honda table and the log channel without changing the key', () => {
    const k = presetById('k20a-dc5');
    const shown = presentField({ path: 'vvt.intakeTarget', label: 'Intake cam advance', help: 'x' }, k);
    expect(shown.path).toBe('vvt.intakeTarget');
    expect(shown.label).toBe('VTC Cam Angle');
    expect(channelLabel({ id: 'camIn', label: 'Intake cam' }, k)).toBe('VTC Intake Cam');
    expect(channelLabel({ id: 'camInTarget', label: 'Intake cam target' }, k)).toBe('VTC Target');
    expect(channelLabel({ id: 'rpm', label: 'RPM' }, k)).toBe('RPM');
    expect(phaseOptions(k, [{ id: 'none', label: 'Fixed cams' }, { id: 'intake', label: 'Inlet cam phaser' }]))
      .toEqual([{ id: 'none', label: 'No VTC' }, { id: 'intake', label: 'VTC (intake)' }]);
  });
});
