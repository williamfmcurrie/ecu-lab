/**
 * AudioWorklet processor body for firing-order.
 *
 * Classic script. Concatenated after the DSP IIFE and the runtime adapter, then
 * loaded from a blob: URL so the synth stays offline in the Vite build and in
 * Electron's app:// origin.
 */
class FiringOrderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voice = null;
    this.drive = { rpm: 0, throttle: 0, cut: false, cranking: false, audible: false,
      boostPsi: 0, vtecShare: 0, volume: 1 };
    this.errors = 0;
    this.port.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === 'engine') this.loadEngine(msg);
      else if (msg.type === 'drive') this.drive = msg.drive || this.drive;
      else if (msg.type === 'silence') {
        this.drive = Object.assign({}, this.drive, { audible: false, rpm: 0 });
      }
    };
  }

  loadEngine(msg) {
    try {
      const runtime = globalThis.FiringOrderRuntime;
      const base = runtime.findEngine(msg.name);
      const spec = runtime.applyHardware(runtime.cloneSpec(base), msg.hardware || {});
      this.voice = runtime.createVoice(spec, false, msg.gains || null);
      this.errors = 0;
      this.port.postMessage({ type: 'ready', name: spec.name });
    } catch (err) {
      this.voice = null;
      this.port.postMessage({ type: 'error', message: String(err && err.message || err) });
    }
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || !out[0]) return true;
    const left = out[0];
    const right = out[1] || out[0];
    if (!this.voice) {
      left.fill(0);
      if (right !== left) right.fill(0);
      return true;
    }
    try {
      globalThis.FiringOrderRuntime.applyDrive(this.voice, this.drive);
      globalThis.FiringOrderRuntime.render(this.voice, left, right, sampleRate);
      this.errors = 0;
    } catch (_err) {
      left.fill(0);
      if (right !== left) right.fill(0);
      this.errors += 1;
      // Repeated render failures mean this device cannot run the synth. The host
      // hears `slow` and puts the pulse-exhaust note back.
      if (this.errors === 4) this.port.postMessage({ type: 'slow' });
    }
    return true;
  }
}

registerProcessor('firing-order', FiringOrderProcessor);
