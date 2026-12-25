/**
 * Drive adapter for the Meenic/firing-order DSP.
 *
 * Classic script, no imports: the same text is evaluated on the main thread for
 * the ScriptProcessor fallback and concatenated into the AudioWorklet blob.
 * Expects `FiringOrder` to already be on the global.
 *
 * muteExtras is set so ECU Lab's own turbo whistle, blow-off, flutter and knock
 * ping stay the voices for those events. firing-order supplies the cylinder and
 * exhaust note, held at ECU Lab's RPM rather than running its own drivetrain.
 */
(function (root) {
  'use strict';

  const PSI_TO_BAR = 0.0689475729;

  function finite(v, fallback) {
    return typeof v === 'number' && isFinite(v) ? v : fallback;
  }
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }
  function safe(v, lo, hi, fallback) {
    return clamp(finite(v, fallback), lo, hi);
  }

  function cloneSpec(spec) {
    return JSON.parse(JSON.stringify(spec));
  }

  function findEngine(name) {
    const list = root.FiringOrder.ENGINES;
    for (let i = 0; i < list.length; i++) if (list[i].name === name) return list[i];
    for (let i = 0; i < list.length; i++) if (list[i].name === 'Hot Hatch Four') return list[i];
    return list[0];
  }

  function applyHardware(spec, hw) {
    spec.litres = safe(hw.litres, 0.4, 12, spec.litres);
    spec.redline = safe(hw.redline, 2000, 16000, spec.redline);
    spec.compression = safe(hw.compression, 6, 16, spec.compression);
    const bore = safe(hw.bore, 50, 120, 86);
    const stroke = safe(hw.stroke, 50, 120, 86);
    spec.boreStroke = clamp(bore / stroke, 0.5, 2.2);
    spec.idle = clamp(finite(spec.idle, 850), 500, 1800);
    if (hw.turboOn) {
      spec.blown = 'Turbo';
      spec.boostBar = Math.max(finite(spec.boostBar, 0), 0.7);
      if (spec.bov === 'None') spec.bov = 'BlowOff';
    } else if (hw.supercharged) {
      spec.blown = 'Roots';
      spec.boostBar = Math.max(finite(spec.boostBar, 0), 0.5);
    } else {
      spec.blown = 'None';
      spec.boostBar = 0;
      spec.bov = 'None';
    }
    return spec;
  }

  function createVoice(spec, calibrate, gains) {
    const engine = new root.FiringOrder.Engine(spec, calibrate !== false);
    const studio = new root.FiringOrder.Studio();
    engine.muteExtras = true;
    if (gains) {
      if (isFinite(gains.gEx)) engine.gEx = gains.gEx;
      if (isFinite(gains.gIn)) engine.gIn = gains.gIn;
      if (isFinite(gains.gMech)) engine.gMech = gains.gMech;
    }
    engine.warmStart();
    engine.hold(spec.idle, 0.08, false, true);
    return {
      engine: engine,
      studio: studio,
      spec: spec,
      interleaved: null,
      vtecShare: -1,
      baseInLevel: spec.inLevel,
      baseHiss: spec.intakeHiss,
      baseExNoise: spec.exNoise,
    };
  }

  function measureGains(spec) {
    const engine = new root.FiringOrder.Engine(spec, true);
    return { gEx: engine.gEx, gIn: engine.gIn, gMech: engine.gMech };
  }

  function applyDrive(voice, drive) {
    const e = voice.engine;
    const rpm = safe(drive.rpm, 0, 20000, 0);
    const throttle = safe(drive.throttle, 0, 1, 0);
    const cut = Boolean(drive.cut);
    const cranking = Boolean(drive.cranking);
    const audible = Boolean(drive.audible);
    const boostPsi = safe(drive.boostPsi, 0, 80, 0);
    const vtecShare = safe(drive.vtecShare, 0, 1, 0);
    const volume = safe(drive.volume, 0, 2, 1);

    voice.studio.volume = audible ? volume * 0.85 : 0;
    voice.audible = audible && rpm >= 40;

    if (!voice.audible) {
      e.ignition = false;
      e.starter = 0;
      e.hold(0, 0, true, false);
      return;
    }

    if (cranking) {
      if (!e.ignition || e.starter <= 0) e.start();
      e.release();
      e.setThrottle(0.04);
      e.omega = Math.max(rpm, 80) * 2 * Math.PI / 60;
    } else {
      e.starter = 0;
      e.catchT = 0;
      e.hold(Math.max(rpm, 60), throttle, cut, true);
    }

    // Boost comes from ECU Lab's measured point, not from firing-order's own spool.
    const boostBar = boostPsi * PSI_TO_BAR;
    e.boost = boostBar * 1e5;
    if (e.spec.blown === 'Turbo' && e.spec.boostBar > 0) {
      e.turbo = clamp(Math.sqrt(Math.max(0, boostBar / e.spec.boostBar)), 0, 1.4);
    } else if (e.spec.blown === 'Roots' && e.spec.boostBar > 0) {
      e.turbo = clamp(boostBar / e.spec.boostBar, 0, 1.4);
    } else {
      e.turbo = 0;
      e.boost = 0;
    }

    // VTEC high lobe: more intake howl, a brighter bark. Live spec fields only,
    // so the crossover does not rebuild the pipe network mid-rev.
    if (Math.abs(vtecShare - voice.vtecShare) > 0.005) {
      voice.vtecShare = vtecShare;
      e.spec.inLevel = voice.baseInLevel * (1 + 0.55 * vtecShare);
      e.spec.intakeHiss = voice.baseHiss * (1 + 0.70 * vtecShare);
      e.spec.exNoise = voice.baseExNoise * (1 + 0.18 * vtecShare);
    }
  }

  function render(voice, left, right, sampleRate) {
    const n = left.length;
    if (!voice.audible) {
      for (let i = 0; i < n; i++) { left[i] = 0; right[i] = 0; }
      return;
    }
    if (!voice.interleaved || voice.interleaved.length !== n * 2) {
      voice.interleaved = new Float32Array(n * 2);
    }
    const rate = safe(sampleRate, 8000, 192000, 48000);
    voice.studio.render(voice.engine, voice.interleaved, n, 1, 1, rate);
    for (let i = 0; i < n; i++) {
      const L = voice.interleaved[i * 2];
      const R = voice.interleaved[i * 2 + 1];
      left[i] = isFinite(L) ? L : 0;
      right[i] = isFinite(R) ? R : 0;
    }
  }

  root.FiringOrderRuntime = {
    cloneSpec: cloneSpec,
    findEngine: findEngine,
    applyHardware: applyHardware,
    createVoice: createVoice,
    measureGains: measureGains,
    applyDrive: applyDrive,
    render: render,
    safe: safe,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
