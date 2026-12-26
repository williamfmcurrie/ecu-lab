/**
 * Host for the firing-order engine note.
 *
 * Loads the MIT DSP into an AudioWorklet when the browser can run one, falls
 * back to a ScriptProcessor on the main thread, and reports failure so the
 * existing pulse-exhaust synth can keep playing. Nothing is fetched from the
 * network: the DSP and the processor are bundled as source and turned into a
 * blob: URL, which works in the Vite build and in Electron's app:// origin.
 */

import dspSource from './vendor/firing-order-dsp.js?raw';
import runtimeSource from './vendor/firing-order-runtime.js?raw';
import workletSource from './firingOrderWorklet.js?raw';
import {
  hardwareKey, NOTE_ENGINE_FIRING_ORDER, sanitizeDrive, sanitizeHardware,
} from './firingOrderMap.js';

const WORKLET_NAME = 'firing-order';

/**
 * Evaluate a classic script against the current global. Used for the DSP IIFE
 * and the runtime adapter on the main thread (ScriptProcessor fallback, tests).
 *
 * @param {string} source
 */
function evaluateClassic(source) {
  const run = new Function(`${source}\n`);
  run();
}

/**
 * Make sure `FiringOrder` and `FiringOrderRuntime` exist on this thread.
 *
 * @returns {any}
 */
export function loadFiringOrderRuntime() {
  const g = /** @type {any} */ (globalThis);
  if (!g.FiringOrder) evaluateClassic(dspSource);
  if (!g.FiringOrderRuntime) evaluateClassic(runtimeSource);
  return g.FiringOrderRuntime;
}

/**
 * Worklet module source: DSP, runtime, processor. One blob, no imports.
 *
 * @returns {string}
 */
export function firingOrderWorkletModuleSource() {
  return `${dspSource}\n${runtimeSource}\n${workletSource}\n`;
}

/**
 * @typedef {object} FiringOrderHost
 * @property {'worklet'|'script'} backend
 * @property {AudioNode} out
 * @property {boolean} ready
 * @property {boolean} failed
 * @property {(hw: Record<string, unknown>) => void} setHardware
 * @property {(drive: Record<string, unknown>) => void} setDrive
 * @property {() => void} silence
 * @property {() => void} dispose
 */

/**
 * Build a firing-order voice on `ctx`. Resolves to null when neither an
 * AudioWorklet nor a ScriptProcessor can be created.
 *
 * @param {AudioContext} ctx
 * @param {{onFallback?: (reason: string) => void}} [opts]
 * @returns {Promise<FiringOrderHost|null>}
 */
export async function createFiringOrderHost(ctx, opts = {}) {
  const onFallback = opts.onFallback || (() => {});
  try {
    loadFiringOrderRuntime();
  } catch (err) {
    onFallback(`dsp: ${err && err.message ? err.message : err}`);
    return null;
  }

  if (ctx.audioWorklet && typeof ctx.audioWorklet.addModule === 'function'
      && typeof AudioWorkletNode === 'function') {
    try {
      const host = await createWorkletHost(ctx, onFallback);
      if (host) return host;
    } catch (err) {
      onFallback(`worklet: ${err && err.message ? err.message : err}`);
    }
  }

  try {
    return createScriptHost(ctx, onFallback);
  } catch (err) {
    onFallback(`script: ${err && err.message ? err.message : err}`);
    return null;
  }
}

/**
 * @param {AudioContext} ctx
 * @param {(reason: string) => void} onFallback
 * @returns {Promise<FiringOrderHost|null>}
 */
async function createWorkletHost(ctx, onFallback) {
  const blob = new Blob([firingOrderWorkletModuleSource()], { type: 'text/javascript' });
  const url = URL.createObjectURL(blob);
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const node = new AudioWorkletNode(ctx, WORKLET_NAME, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  const host = makeHost('worklet', node, (msg) => node.port.postMessage(msg));
  node.port.onmessage = (event) => {
    const msg = event.data || {};
    if (msg.type === 'ready') host.ready = true;
    if (msg.type === 'error' || msg.type === 'slow') {
      host.failed = true;
      host.ready = false;
      onFallback(msg.type === 'slow' ? 'worklet-underrun' : `worklet: ${msg.message || 'error'}`);
    }
  };
  node.onprocessorerror = () => {
    host.failed = true;
    host.ready = false;
    onFallback('worklet-processorerror');
  };
  return host;
}

/**
 * @param {AudioContext} ctx
 * @param {(reason: string) => void} onFallback
 * @returns {FiringOrderHost|null}
 */
function createScriptHost(ctx, onFallback) {
  if (typeof ctx.createScriptProcessor !== 'function') return null;
  const runtime = loadFiringOrderRuntime();
  const processor = ctx.createScriptProcessor(2048, 0, 2);
  /** @type {any} */
  let voice = null;
  let drive = sanitizeDrive({});
  let failed = false;
  let slow = 0;

  processor.onaudioprocess = (event) => {
    const left = event.outputBuffer.getChannelData(0);
    const right = event.outputBuffer.numberOfChannels > 1
      ? event.outputBuffer.getChannelData(1) : left;
    if (!voice || failed) {
      left.fill(0);
      if (right !== left) right.fill(0);
      return;
    }
    const started = Date.now();
    try {
      runtime.applyDrive(voice, drive);
      runtime.render(voice, left, right, ctx.sampleRate);
    } catch {
      left.fill(0);
      if (right !== left) right.fill(0);
      failed = true;
      onFallback('script-render');
      return;
    }
    const budgetMs = (left.length / ctx.sampleRate) * 1000;
    if (Date.now() - started > budgetMs * 1.8) {
      slow += 1;
      if (slow >= 6) {
        failed = true;
        onFallback('script-underrun');
      }
    } else if (slow > 0) {
      slow -= 1;
    }
  };

  const host = makeHost('script', processor, (msg) => {
    if (msg.type === 'engine') {
      try {
        const base = runtime.findEngine(msg.name);
        const spec = runtime.applyHardware(runtime.cloneSpec(base), msg.hardware || {});
        voice = runtime.createVoice(spec, false, msg.gains || null);
        host.ready = true;
        failed = false;
      } catch (err) {
        voice = null;
        host.ready = false;
        host.failed = true;
        onFallback(`script-engine: ${err && err.message ? err.message : err}`);
      }
    } else if (msg.type === 'drive') {
      drive = msg.drive;
    } else if (msg.type === 'silence') {
      drive = sanitizeDrive({ audible: false });
    }
  });
  host.failed = false;
  Object.defineProperty(host, 'failed', {
    get: () => failed,
    set: (v) => { failed = Boolean(v); },
  });
  return host;
}

/**
 * @param {'worklet'|'script'} backend
 * @param {AudioNode} node
 * @param {(msg: object) => void} post
 * @returns {FiringOrderHost}
 */
function makeHost(backend, node, post) {
  let lastKey = '';
  const host = {
    backend,
    out: node,
    ready: false,
    failed: false,
    setHardware(hw) {
      const clean = sanitizeHardware(hw);
      const key = hardwareKey(clean);
      if (key === lastKey) return;
      lastKey = key;
      host.ready = false;
      const runtime = loadFiringOrderRuntime();
      const spec = runtime.applyHardware(runtime.cloneSpec(runtime.findEngine(clean.firingOrderName)), clean);
      let gains = null;
      try { gains = runtime.measureGains(spec); } catch { gains = null; }
      post({ type: 'engine', name: clean.firingOrderName, hardware: clean, gains });
    },
    setDrive(drive) {
      post({ type: 'drive', drive: sanitizeDrive(drive) });
    },
    silence() {
      post({ type: 'silence' });
    },
    dispose() {
      try { node.disconnect(); } catch { /* already gone */ }
      if (backend === 'script') {
        /** @type {any} */ (node).onaudioprocess = null;
      }
    },
  };
  return host;
}

export { NOTE_ENGINE_FIRING_ORDER };
