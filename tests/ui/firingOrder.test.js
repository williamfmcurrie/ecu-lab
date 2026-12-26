/**
 * firing-order integration: preset mapping, NaN-safe drive, and fallback.
 *
 * The DSP itself is Meenic's; these tests hold the seam ECU Lab added around it.
 */

import { describe, expect, it } from 'vitest';

import { ENGINE_PRESETS } from '../../src/sim/index.js';
import { HONDA_CARD_ORDER } from '../../src/ui/hondaGarage.js';
import {
  NOTE_ENGINE_FIRING_ORDER, NOTE_ENGINE_PULSE, PRESET_FIRING_ORDER,
  clampAudio, firingOrderNameForLayout, hardwareKey, resolveNoteEngine,
  sanitizeDrive, sanitizeHardware,
} from '../../src/ui/audio/firingOrderMap.js';
import { createFiringOrderHost, loadFiringOrderRuntime } from '../../src/ui/audio/firingOrderHost.js';
import { attachFiringOrder, createEngineAudio, updateEngineAudio } from '../../src/ui/audio/engineAudio.js';
import { acousticDrive, deriveEngine, exhaustGeometry, DEFAULT_ENGINE_CONFIG, DEFAULT_MODS,
  BARO_KPA, COMPRESSOR_OPTS, TURBINE_OPTS, OCTANE_OPTS, DEFAULT_VE, interp2,
  evaluatePoint } from '../../src/sim/index.js';
import { stubContext } from './audioStub.js';

const CATALOGUE_IDS = ENGINE_PRESETS
  .map((p) => p.id)
  .filter((id) => id !== 'custom' && id !== 'stock');

describe('preset mapping', () => {
  it('names a firing-order voice for every catalogue engine', () => {
    expect(CATALOGUE_IDS.length).toBeGreaterThanOrEqual(24);
    for (const id of CATALOGUE_IDS) {
      expect(PRESET_FIRING_ORDER[id], id).toBeTruthy();
    }
  });

  it('maps every Honda Garage preset', () => {
    for (const card of HONDA_CARD_ORDER) {
      expect(PRESET_FIRING_ORDER[card.id], card.id).toBeTruthy();
    }
  });

  it('gives the high-revving Honda fours an inline-four voice', () => {
    for (const id of ['k20a-dc5', 'b18c-dc2', 'h22a-euror', 'l13z1-jazz', 'b18c-db8', 'h22a-eg6', 'f20c-s2000']) {
      expect(PRESET_FIRING_ORDER[id]).toBe('Hot Hatch Four');
    }
  });

  it('keeps the S2000 F20C on the hot-hatch four with its own 9,600 rpm limiter', () => {
    const hw = sanitizeHardware({
      presetId: 'f20c-s2000', configuration: 'I4', displacementL: 1.997,
      redline: 9600, compression: 11.0, bore: 87, stroke: 84, turboOn: false,
    });
    expect(hw.firingOrderName).toBe('Hot Hatch Four');
    expect(hw.litres).toBeCloseTo(1.997, 3);
    expect(hw.redline).toBe(9600);
    expect(hw.compression).toBe(11);
  });

  it('gives the turbo Hondas and the EA888s the turbo-four voice', () => {
    for (const id of ['d16a9-ed9', 'b18c-turbo', 'h22a-turbo', 'k20a-turbo', 'ea888-gti', 'ea888-r']) {
      expect(PRESET_FIRING_ORDER[id]).toBe('2.0 TSI EA888');
    }
  });

  it('maps V6, turbo six and V8 catalogue engines onto matching layouts', () => {
    expect(PRESET_FIRING_ORDER['vq35de-revup']).toBe('VQ35 Trumpet V6');
    expect(PRESET_FIRING_ORDER.n54).toBe('Turbo Straight-six');
    expect(PRESET_FIRING_ORDER.ls1).toBe('Muscle V8');
    expect(PRESET_FIRING_ORDER['hemi-392']).toBe('Muscle V8');
  });

  it('falls back from layout when the bench has no catalogue preset', () => {
    expect(firingOrderNameForLayout({ configuration: 'V8' })).toBe('Muscle V8');
    expect(firingOrderNameForLayout({ configuration: 'I6', turboOn: true })).toBe('Turbo Straight-six');
    expect(firingOrderNameForLayout({ configuration: 'I4', turboOn: true })).toBe('2.0 TSI EA888');
    expect(firingOrderNameForLayout({ configuration: 'I4' })).toBe('Hot Hatch Four');
  });
});

describe('parameter clamping and NaN safety', () => {
  it('replaces NaN, Infinity and missing values with a safe fallback', () => {
    expect(clampAudio(NaN, 0, 1, 0.25)).toBe(0.25);
    expect(clampAudio(Infinity, 0, 1, 0)).toBe(0);
    expect(clampAudio(undefined, 0, 1, 0.5)).toBe(0.5);
    expect(clampAudio(-4, 0, 1, 0)).toBe(0);
    expect(clampAudio(9, 0, 1, 0)).toBe(1);
  });

  it('sanitizes a limiter cut and a gearchange without producing NaN', () => {
    const cut = sanitizeDrive({
      rpm: NaN, load: Infinity, cut: true, cranking: false, audible: true,
      boostPsi: -3, vtecShare: 4, volume: NaN,
    });
    expect(cut.rpm).toBe(0);
    expect(cut.throttle).toBe(0);
    expect(cut.cut).toBe(true);
    expect(cut.boostPsi).toBe(0);
    expect(cut.vtecShare).toBe(1);
    expect(cut.volume).toBe(1);
    for (const v of [cut.rpm, cut.throttle, cut.boostPsi, cut.vtecShare, cut.volume, cut.mapKpa]) {
      expect(Number.isFinite(v)).toBe(true);
    }

    const shift = sanitizeDrive({ rpm: 7200, throttle: 0.2, cut: false, audible: true });
    expect(shift.rpm).toBe(7200);
    expect(shift.throttle).toBe(0.2);
  });

  it('keeps hardware finite when the build hands over junk', () => {
    const hw = sanitizeHardware({
      presetId: 'k20a-dc5', configuration: 'I4', displacementL: NaN,
      redline: Infinity, compression: -2, bore: 0, stroke: NaN, turboOn: false,
    });
    expect(hw.firingOrderName).toBe('Hot Hatch Four');
    expect(Number.isFinite(hw.litres)).toBe(true);
    expect(hw.redline).toBe(7000);
    expect(hw.compression).toBe(6);
    expect(hardwareKey(hw)).toContain('Hot Hatch Four');
  });
});

describe('fallback behaviour', () => {
  it('uses the pulse-exhaust note when firing-order is not ready or has failed', () => {
    expect(resolveNoteEngine({ preferred: NOTE_ENGINE_FIRING_ORDER, firingOrderReady: false }))
      .toBe(NOTE_ENGINE_PULSE);
    expect(resolveNoteEngine({
      preferred: NOTE_ENGINE_FIRING_ORDER, firingOrderReady: true, firingOrderFailed: true,
    })).toBe(NOTE_ENGINE_PULSE);
    expect(resolveNoteEngine({ preferred: NOTE_ENGINE_PULSE, firingOrderReady: true }))
      .toBe(NOTE_ENGINE_PULSE);
    expect(resolveNoteEngine({ preferred: NOTE_ENGINE_FIRING_ORDER, firingOrderReady: true }))
      .toBe(NOTE_ENGINE_FIRING_ORDER);
  });

  it('returns no host when the context has neither AudioWorklet nor ScriptProcessor', async () => {
    const ctx = stubContext();
    const host = await createFiringOrderHost(ctx);
    expect(host).toBeNull();
  });

  it('leaves the existing pulse-exhaust graph in place when attach fails', async () => {
    const ctx = stubContext();
    const graph = createEngineAudio(ctx);
    const host = await attachFiringOrder(graph);
    expect(host).toBeNull();
    expect(graph.firingOrderFailed).toBe(true);
    expect(graph.exhaust).toBeTruthy();

    const derived = deriveEngine(DEFAULT_ENGINE_CONFIG);
    const rpm = 4500;
    const pt = evaluatePoint({
      rpm, mapKpa: BARO_KPA, boostPsi: 0, veVal: interp2(DEFAULT_VE, rpm, BARO_KPA),
      timingVal: 26, afrCommanded: 12.8, fuel: OCTANE_OPTS[0],
      mods: { ...DEFAULT_MODS, turboFitted: false },
      mafScalar: 1, mafErrorBase: 1, injectorCc: 550, ecuInjectorCc: 550,
      derived, compressor: COMPRESSOR_OPTS[1], turbine: TURBINE_OPTS[1],
    });
    ctx.currentTime = 0.2;
    updateEngineAudio(graph, {
      drive: acousticDrive({ rpm, derived, point: pt }),
      rpm, configuration: DEFAULT_ENGINE_CONFIG.configuration, load: 1, audible: true,
      cut: false, cranking: false, openExhaust: false, intakeFitted: false, boostPsi: 0,
      geometry: exhaustGeometry({
        displacementL: derived.displacementL, cyl: derived.cyl, bore: DEFAULT_ENGINE_CONFIG.bore,
        compression: DEFAULT_ENGINE_CONFIG.compression,
        configuration: DEFAULT_ENGINE_CONFIG.configuration,
        pipeDiaIn: 2.5, gasTempK: pt.egt + 273.15,
      }),
      audioEngine: NOTE_ENGINE_FIRING_ORDER,
    });
    expect(graph.exhaustGain.gain.value).toBeGreaterThan(0);
    expect(graph.firingGain.gain.value).toBe(0);
  });
});

describe('the DSP runtime', () => {
  it('loads offline and holds a Honda four through a limiter cut without NaN samples', () => {
    const runtime = loadFiringOrderRuntime();
    const hw = sanitizeHardware({
      presetId: 'k20a-dc5', configuration: 'I4', displacementL: 1.998,
      redline: 9400, compression: 11.5, bore: 86, stroke: 86,
    });
    const spec = runtime.applyHardware(runtime.cloneSpec(runtime.findEngine(hw.firingOrderName)), hw);
    expect(spec.cyl.length).toBe(4);
    expect(spec.redline).toBe(9400);
    const voice = runtime.createVoice(spec, false);
    runtime.applyDrive(voice, sanitizeDrive({
      rpm: 8800, throttle: 1, cut: true, audible: true, vtecShare: 1, volume: 1,
    }));
    const left = new Float32Array(256);
    const right = new Float32Array(256);
    runtime.render(voice, left, right, 44100);
    for (let i = 0; i < left.length; i++) {
      expect(Number.isFinite(left[i])).toBe(true);
      expect(Number.isFinite(right[i])).toBe(true);
    }

    runtime.applyDrive(voice, sanitizeDrive({
      rpm: NaN, throttle: NaN, cut: true, audible: true,
    }));
    runtime.render(voice, left, right, 48000);
    for (let i = 0; i < left.length; i++) {
      expect(Number.isFinite(left[i])).toBe(true);
    }
  });

  it('holds the S2000 F20C at its 9,600 rpm limiter on the hot-hatch four', () => {
    const runtime = loadFiringOrderRuntime();
    const hw = sanitizeHardware({
      presetId: 'f20c-s2000', configuration: 'I4', displacementL: 1.997,
      redline: 9600, compression: 11.0, bore: 87, stroke: 84,
    });
    const spec = runtime.applyHardware(runtime.cloneSpec(runtime.findEngine(hw.firingOrderName)), hw);
    expect(spec.name).toBe('Hot Hatch Four');
    expect(spec.cyl.length).toBe(4);
    expect(spec.litres).toBeCloseTo(1.997, 3);
    expect(spec.redline).toBe(9600);
    const voice = runtime.createVoice(spec, false);
    runtime.applyDrive(voice, sanitizeDrive({
      rpm: 9000, throttle: 1, cut: false, audible: true, vtecShare: 1, volume: 1,
    }));
    const left = new Float32Array(256);
    const right = new Float32Array(256);
    runtime.render(voice, left, right, 48000);
    for (let i = 0; i < left.length; i++) {
      expect(Number.isFinite(left[i])).toBe(true);
      expect(Number.isFinite(right[i])).toBe(true);
    }
  });
});
