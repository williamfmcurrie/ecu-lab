// Firing Order engine synthesis, ported to JavaScript for Web Audio.
// Ported from Meenic/firing-order firing-order.cpp v1.2.0 (commit 75ff544), MIT License,
// Copyright (c) 2026 Meenic. The MIT notice is kept in LICENSE-firing-order.txt.
// Plain ES2019 JavaScript, no imports, so the same file can be inlined into an AudioWorklet Blob.
(function (root) {
"use strict";

const PI = 3.14159265358979323846;
const RATE = 48000;
const SR = RATE * 2.0;
const DT = 1.0 / SR;
const PATM = 101325.0;
const RGAS = 287.0;
const GAM = 1.33;
const KICK = 0.80;

const clampd = (x, lo, hi) => x < lo ? lo : (x > hi ? hi : x);
const smooth01 = (x) => { x = clampd(x, 0, 1); return x * x * (3 - 2 * x); };
const lpCoef = (fc, sr = SR) => 1.0 - Math.exp(-2 * PI * fc / sr);

class Rng {
  constructor(s = 0x9E3779B9) { this.s = s >>> 0; }
  next() { let s = this.s; s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0; this.s = s; return s; }
  uni() { return this.next() * (1.0 / 4294967296.0); }
  bi() { return this.uni() * 2.0 - 1.0; }
  gauss() { return (this.uni() + this.uni() + this.uni() + this.uni() - 2.0) * 1.732; }
}

class OnePole {
  constructor() { this.a = 1; this.z = 0; }
  set(fc, sr = SR) { this.a = lpCoef(fc, sr); }
  lp(x) { this.z += this.a * (x - this.z); return this.z; }
  hp(x) { this.z += this.a * (x - this.z); return x - this.z; }
}

class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
  bandpass(f, q, sr) {
    const w = 2 * PI * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    this.b0 = al / a0; this.b1 = 0; this.b2 = -this.b0; this.a1 = -2 * Math.cos(w) / a0; this.a2 = (1 - al) / a0;
  }
  lowpass(f, q, sr) {
    const w = 2 * PI * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, c = Math.cos(w);
    this.b1 = (1 - c) / a0; this.b0 = this.b2 = this.b1 / 2; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

class Delay {
  constructor() { this.buf = new Float32Array(16); this.mask = 15; this.w = 0; }
  init(maxSamples) {
    let n = 16;
    while (n < Math.floor(maxSamples) + 8) n <<= 1;   // size_t truncation in the C++
    this.buf = new Float32Array(n); this.mask = n - 1; this.w = 0;
  }
  write(x) { this.buf[this.w & this.mask] = x; this.w = (this.w + 1) >>> 0; }
  read(d) {
    const i = Math.floor(d);
    const f = d - i;
    const b = this.buf, m = this.mask, w = this.w;
    return b[(w - i) & m] * (1 - f) + b[(w - i - 1) & m] * f;
  }
}

class Pipe {
  constructor() {
    this.fwd = new Delay(); this.bwd = new Delay();
    this.lossF = new OnePole(); this.lossB = new OnePole();
    this.D = 10; this.S = 1e-3; this.Z = 1; this.Y = 1; this.g = 1;
    this.steep = 0; this.shF = 0; this.outF = 0; this.outB = 0;
  }
  init(len, area, c, rho, lossHz, gain, steepness) {
    this.S = area; this.Z = rho * c / this.S; this.Y = 1 / this.Z;
    this.D = Math.max(3.0, len / c * SR);
    this.fwd.init(this.D * 1.5 + 8); this.bwd.init(this.D * 1.5 + 8);
    this.lossF.set(lossHz); this.lossB.set(lossHz);
    this.g = gain; this.steep = steepness;
  }
  arrive(speed) {
    const d = this.D / speed;
    const k = clampd(this.outF * 8.9e-6 * this.steep, -0.14, 0.14);
    this.shF += 0.25 * (k - this.shF);
    this.outF = this.lossF.lp(this.fwd.read(Math.max(1.0, d * (1 - this.shF)))) * this.g;
    this.outB = this.lossB.lp(this.bwd.read(Math.max(1.0, d))) * this.g;
  }
  send(inF, inB) { this.fwd.write(inF); this.bwd.write(inB); }
}

const _U = { v: 0 };
function valveFlow(Pc, Tc, V, Pp, Tp, Z, A) {
  if (Pp < 0.1 * PATM) Pp = 0.1 * PATM;
  const d = Pc - Pp;
  const out = d >= 0;
  const Pu = out ? Pc : Pp, Pd = out ? Pp : Pc, Tu = out ? Tc : Tp;
  const rho = Pu / (RGAS * Tu);
  const rat = Math.min(6.0, Pu / Pd) * (out ? Tp / Tc : 1.0);
  const comp = GAM * Pc * DT / V;
  const Zt = out ? Z * rat + comp : Z + comp * rat;
  const k = 2 * A * A / rho;
  let U = 0.5 * (-k * Zt + Math.sqrt(k * k * Zt * Zt + 4 * k * Math.abs(d)));
  U = Math.min(U, 0.67 * A * Math.sqrt(RGAS * Tu));
  if (!out) {
    _U.v = -U;
    return -U * Math.max(0.1 * PATM, Pp - Z * U) / (RGAS * Tp);
  }
  _U.v = U * rat;
  return U * rho;
}

// ---------------------------------------------------------------- engine specs
const layout = (deg, bank, headerLen) => deg.map((d, i) => ({ fireDeg: d, bank: bank[i % bank.length], headerLen: headerLen[i % headerLen.length], header: -1 }));
const even = (n, cycle = 720) => { const d = []; for (let i = 0; i < n; i++) d.push(i * cycle / n); return d; };

function baseSpec() {
  return {
    name: "", blurb: "", kind: "FourStroke", diesel: false, pumpInjector: false, cyl: [],
    litres: 2, boreStroke: 1.0, compression: 10.5, rodRatio: 1.7,
    idle: 850, redline: 6500, inertia: 0.12, breath: 1.0,
    evo: 128, evc: 374, ivo: 346, ivc: 588, friction: 1.0, burnVar: 0.03, burnDur: 52, flap: false,
    headerDia: 0.042, exhaust: [], crossAfter: -1, crossMix: 0, steep: 1.0, exNoise: 1.0,
    intakeHiss: 1.0, turboHiss: 1.0, airHz: 11000,
    runnerLen: 0.32, plenum: 3.0, ductLen: 0.45,
    blown: "None", boostBar: 0, spool: 1.0, whistle: 1.0, bov: "None",
    plain: false, bare: 0, crackle: 0.0, catalyst: 0.0,
    exLevel: 1, inLevel: 0.35, mechLevel: 0.18, gearWhine: 0, block: [850, 1900, 3600],
    mass: 1400, vmax: 260, gears: 6, spread: 4.2, shiftTime: 0.22, grip: 0.9, squeal: 1.0, pedalTime: 0.20,
    propeller: false, propGear: 1.0, propBlades: 3, propLevel: 0.5,
  };
}
const P = (len, dia, lossHz, gain) => ({ len, dia, lossHz, gain });

function makeEngines() {
  const list = [];
  const add = (name, blurb, f) => { const s = baseSpec(); s.name = name; s.blurb = blurb; f(s); list.push(s); };

  add("Muscle V8", "6.2 L cross-plane, X-pipe, street mufflers", (s) => {
    s.cyl = layout(even(8), [0, 1, 1, 0, 1, 0, 0, 1], [0.62, 0.78, 0.55, 0.85, 0.70, 0.60, 0.90, 0.66]);
    s.litres = 6.2; s.boreStroke = 1.12; s.idle = 680; s.redline = 6600; s.inertia = 0.38;
    s.evo = 118; s.evc = 384; s.ivo = 338; s.ivc = 598; s.burnVar = 0.05;
    s.headerDia = 0.046;
    s.exhaust = [P(1.3, 0.070, 8000, 0.97), P(0.9, 0.068, 7000, 0.97), P(0.50, 0.150, 2600, 0.93), P(0.75, 0.066, 7000, 0.97)];
    s.crossAfter = 0; s.crossMix = 0.45; s.crackle = 0.35; s.steep = 0.9;
    s.mass = 1700; s.vmax = 285; s.gears = 6; s.inLevel = 0.30;
    s.grip = 0.80;
  });

  add("Supercharged V8", "6.6 L drag car, open headers, Roots blower", (s) => {
    s.cyl = layout(even(8), [0, 1, 1, 0, 1, 0, 0, 1], [0.75, 0.80, 0.70, 0.85, 0.78, 0.72, 0.88, 0.76]);
    s.litres = 6.6; s.boreStroke = 1.15; s.compression = 8.8; s.idle = 950; s.redline = 7200; s.inertia = 0.42;
    s.evo = 108; s.evc = 392; s.ivo = 328; s.ivc = 604; s.burnVar = 0.09;
    s.headerDia = 0.052;
    s.exhaust = [P(0.45, 0.089, 12000, 0.99), P(0.35, 0.089, 12000, 0.99)];
    s.steep = 1.25; s.exNoise = 1.3; s.crackle = 0.55; s.bare = 1;
    s.blown = "Roots"; s.boostBar = 0.8; s.inLevel = 0.5; s.whistle = 1.3;
    s.mass = 1450; s.vmax = 300; s.gears = 4; s.spread = 2.9; s.shiftTime = 0.16;
    s.grip = 1.30;
  });

  add("Flat-plane V8", "4.5 L exotic, 9000 rpm scream", (s) => {
    s.cyl = layout(even(8), [0, 1], [0.620, 0.624, 0.628, 0.618, 0.622, 0.630, 0.625, 0.619]);
    s.litres = 4.5; s.boreStroke = 1.16; s.compression = 12.3; s.idle = 950; s.redline = 9000; s.inertia = 0.17;
    s.breath = 1.2; s.evo = 122; s.evc = 380; s.ivo = 340; s.ivc = 600;
    s.headerDia = 0.044;
    s.exhaust = [P(0.85, 0.064, 11000, 0.98), P(0.30, 0.115, 5500, 0.95), P(0.45, 0.058, 11000, 0.98)];
    s.crossAfter = 0; s.crossMix = 0.25; s.steep = 1.15; s.crackle = 0.45;
    s.runnerLen = 0.24; s.inLevel = 0.42; s.mass = 1450; s.vmax = 325; s.gears = 7; s.shiftTime = 0.08;
    s.grip = 0.95; s.pedalTime = 0.16;
  });

  add("Exotic V10", "5.2 L, even-firing, two five-cylinder banks", (s) => {
    s.cyl = layout(even(10), [0, 1], [0.600, 0.606, 0.612, 0.597, 0.609, 0.603, 0.598, 0.614, 0.607, 0.601]);
    s.litres = 5.2; s.boreStroke = 0.91; s.compression = 12.5; s.idle = 900; s.redline = 8700; s.inertia = 0.19;
    s.breath = 1.2; s.evo = 122; s.evc = 380; s.ivo = 342; s.ivc = 600;
    s.headerDia = 0.042;
    s.exhaust = [P(1.0, 0.066, 10000, 0.98), P(0.35, 0.125, 4500, 0.94), P(0.5, 0.060, 10000, 0.98)];
    s.crossAfter = 0; s.crossMix = 0.35; s.steep = 1.1; s.crackle = 0.6;
    s.inLevel = 0.42; s.mass = 1500; s.vmax = 325; s.gears = 7; s.shiftTime = 0.08;
    s.grip = 1.15; s.pedalTime = 0.16;
  });

  add("Grand Tourer V12", "6.5 L, silky, six cylinders per side", (s) => {
    s.cyl = layout(even(12), [0, 1], [0.575, 0.580, 0.586, 0.572, 0.588, 0.581, 0.577, 0.585, 0.583, 0.574, 0.590, 0.579]);
    s.litres = 6.5; s.boreStroke = 1.2; s.compression = 12; s.idle = 850; s.redline = 8500; s.inertia = 0.24;
    s.breath = 1.15; s.evo = 124; s.evc = 378; s.ivo = 344; s.ivc = 596;
    s.headerDia = 0.042;
    s.exhaust = [P(1.1, 0.066, 10000, 0.98), P(0.40, 0.130, 4500, 0.94), P(0.55, 0.060, 10000, 0.98)];
    s.crossAfter = 0; s.crossMix = 0.2; s.steep = 1.1; s.crackle = 0.4;
    s.inLevel = 0.45; s.mass = 1600; s.vmax = 340; s.gears = 7; s.shiftTime = 0.10;
    s.grip = 0.95; s.pedalTime = 0.17;
  });

  add("Grand Prix V10", "3.0 L race engine, 18,500 rpm", (s) => {
    s.cyl = layout(even(10), [0, 1], [0.420, 0.421, 0.422, 0.419, 0.420, 0.422, 0.421, 0.419, 0.422, 0.420]);
    s.litres = 3.0; s.boreStroke = 2.3; s.compression = 13; s.rodRatio = 2.6; s.idle = 4200; s.redline = 18500; s.inertia = 0.036;
    s.breath = 1.35; s.evo = 112; s.evc = 396; s.ivo = 324; s.ivc = 612; s.burnVar = 0.05; s.burnDur = 60; s.friction = 1.7;
    s.headerDia = 0.050;
    s.exhaust = [P(0.22, 0.074, 18000, 0.99), P(0.18, 0.078, 18000, 0.99)];
    s.steep = 1.4; s.exNoise = 0.8; s.crackle = 0.5; s.runnerLen = 0.13; s.plenum = 9; s.ductLen = 0.25;
    s.inLevel = 0.40; s.mechLevel = 0.14; s.gearWhine = 0.9; s.mass = 620; s.vmax = 350; s.gears = 7; s.spread = 3.1; s.shiftTime = 0.045;
    s.block = [1400, 2900, 5200];
    s.grip = 1.60; s.pedalTime = 0.12;
  });

  add("Air-cooled Flat-six", "3.6 L sports car, raspy, fan and valve clatter", (s) => {
    s.cyl = layout(even(6), [0, 1], [0.40, 0.44, 0.52, 0.42, 0.47, 0.50]);
    s.litres = 3.6; s.boreStroke = 1.31; s.compression = 11.3; s.idle = 850; s.redline = 7600; s.inertia = 0.15;
    s.evo = 122; s.evc = 380; s.ivo = 342; s.ivc = 596; s.burnVar = 0.045;
    s.headerDia = 0.044;
    s.exhaust = [P(0.55, 0.060, 9000, 0.97), P(0.32, 0.130, 3600, 0.93), P(0.35, 0.062, 9000, 0.97)];
    s.crossAfter = 1; s.crossMix = 0.6; s.steep = 1.1; s.crackle = 0.4;
    s.inLevel = 0.45; s.mechLevel = 0.30; s.mass = 1370; s.vmax = 300; s.gears = 6; s.shiftTime = 0.18;
    s.block = [1100, 2400, 4300];
    s.grip = 1.00;
  });

  add("Turbo Straight-six", "3.0 L big single turbo, blow-off valve", (s) => {
    s.cyl = layout(even(6), [0], [0.45, 0.42, 0.50, 0.44, 0.52, 0.47]);
    s.litres = 3.0; s.boreStroke = 1.0; s.compression = 8.8; s.idle = 820; s.redline = 7800; s.inertia = 0.2;
    s.headerDia = 0.044;
    s.exhaust = [P(0.18, 0.055, 3500, 0.82), P(1.8, 0.089, 7000, 0.97), P(0.45, 0.170, 3000, 0.94), P(0.55, 0.089, 8000, 0.97)];
    s.steep = 1.0; s.crackle = 0.7; s.exNoise = 1.2;
    s.blown = "Turbo"; s.boostBar = 1.4; s.spool = 1.35; s.bov = "BlowOff"; s.whistle = 1.2;
    s.inLevel = 0.40; s.mass = 1550; s.vmax = 300; s.gears = 6;
    s.grip = 0.85;
  });

  add("Rally Five-cylinder", "2.2 L turbo, offbeat warble, flutter, bangs", (s) => {
    s.cyl = layout(even(5), [0], [0.40, 0.52, 0.46, 0.58, 0.43]);
    s.litres = 2.2; s.boreStroke = 0.94; s.compression = 8.0; s.idle = 1050; s.redline = 8000; s.inertia = 0.11;
    s.evo = 116; s.evc = 386; s.ivo = 334; s.ivc = 600; s.burnVar = 0.07;
    s.headerDia = 0.044;
    s.exhaust = [P(0.16, 0.055, 5000, 0.86), P(1.7, 0.080, 10000, 0.98), P(0.5, 0.076, 10000, 0.98)];
    s.steep = 1.25; s.crackle = 1.0; s.exNoise = 1.2;
    s.blown = "Turbo"; s.boostBar = 1.5; s.spool = 1.2; s.bov = "Flutter"; s.whistle = 1.2;
    s.inLevel = 0.45; s.gearWhine = 0.7; s.mass = 1150; s.vmax = 220; s.gears = 6; s.spread = 3.6; s.shiftTime = 0.12;
    s.grip = 0.95; s.squeal = 0.2; s.pedalTime = 0.14;
  });

  add("Hot Hatch Four", "2.0 L naturally aspirated, 8400 rpm", (s) => {
    s.cyl = layout(even(4), [0], [0.60, 0.64, 0.62, 0.66]);
    s.litres = 2.0; s.boreStroke = 1.0; s.compression = 11.5; s.idle = 850; s.redline = 8400; s.inertia = 0.105;
    s.breath = 1.15; s.evo = 124; s.evc = 378; s.ivo = 344; s.ivc = 598;
    s.headerDia = 0.042;
    s.exhaust = [P(1.9, 0.060, 8000, 0.97), P(0.45, 0.150, 3000, 0.93), P(0.40, 0.056, 8000, 0.97)];
    s.steep = 1.0; s.crackle = 0.3; s.inLevel = 0.60; s.mass = 1250; s.vmax = 235; s.gears = 6;
    s.grip = 0.65;
  });

  add("Boxer Four Turbo", "2.5 L, unequal headers, that off-beat rumble", (s) => {
    s.cyl = layout(even(4), [0], [0.50, 0.58, 1.35, 1.48]);
    s.litres = 2.5; s.boreStroke = 1.26; s.compression = 8.4; s.idle = 780; s.redline = 6900; s.inertia = 0.165;
    s.burnVar = 0.06; s.headerDia = 0.044;
    s.exhaust = [P(0.22, 0.055, 3500, 0.88), P(1.9, 0.076, 6500, 0.97), P(0.45, 0.165, 2600, 0.94), P(0.45, 0.076, 7000, 0.97)];
    s.steep = 0.9; s.crackle = 0.6;
    s.blown = "Turbo"; s.boostBar = 1.0; s.spool = 0.9; s.bov = "BlowOff";
    s.inLevel = 0.32; s.mass = 1450; s.vmax = 250; s.gears = 6;
    s.grip = 1.05;
  });

  add("Twin-rotor Rotary", "1.3 L peripheral port, brapping idle", (s) => {
    s.kind = "Rotary";
    for (let r = 0; r < 2; ++r) for (let f = 0; f < 3; ++f)
      s.cyl.push({ fireDeg: r * 180.0 + f * 360.0, bank: 0, headerLen: r ? 0.62 : 0.56, header: r });
    s.cyl.sort((a, b) => a.header - b.header);
    s.litres = 1.3; s.compression = 9.4; s.idle = 1150; s.redline = 9200; s.inertia = 0.082; s.breath = 1.1;
    s.evo = 112; s.evc = 380; s.ivo = 338; s.ivc = 592; s.burnVar = 0.08; s.burnDur = 66;
    s.headerDia = 0.050;
    s.exhaust = [P(1.7, 0.070, 11000, 0.98), P(0.35, 0.120, 6000, 0.95), P(0.35, 0.070, 11000, 0.98)];
    s.steep = 1.4; s.crackle = 0.8; s.exNoise = 1.2; s.inLevel = 0.45; s.mechLevel = 0.08;
    s.mass = 1200; s.vmax = 260; s.gears = 5; s.spread = 3.6;
    s.grip = 0.85; s.pedalTime = 0.16;
  });

  add("Cruiser V-twin", "1.8 L, 45 degree, uneven potato-potato beat", (s) => {
    s.cyl = layout([0, 315], [0, 0], [0.45, 0.62]);
    s.litres = 1.8; s.boreStroke = 0.9; s.compression = 9.6; s.idle = 780; s.redline = 5600; s.inertia = 0.18;
    s.evo = 116; s.evc = 388; s.ivo = 332; s.ivc = 604; s.burnVar = 0.09;
    s.headerDia = 0.046;
    s.exhaust = [P(0.50, 0.050, 12000, 0.98), P(0.45, 0.070, 9000, 0.96), P(0.08, 0.054, 12000, 0.99)];
    s.steep = 1.4; s.exNoise = 1.5; s.crackle = 0.35; s.inLevel = 0.35; s.mechLevel = 0.22;
    s.runnerLen = 0.16; s.plenum = 0.7; s.mass = 400; s.vmax = 185; s.gears = 6; s.spread = 3.3;
    s.block = [700, 1500, 3100];
    s.grip = 0.85; s.squeal = 0.7;
  });

  add("Superbike Four", "1.0 L, 14,000 rpm, race can", (s) => {
    s.cyl = layout(even(4), [0], [0.480, 0.484, 0.478, 0.486]);
    s.litres = 1.0; s.boreStroke = 1.55; s.compression = 13; s.rodRatio = 2.0; s.idle = 1300; s.redline = 14000; s.inertia = 0.023;
    s.breath = 1.3; s.evo = 118; s.evc = 386; s.ivo = 334; s.ivc = 606; s.friction = 1.4;
    s.headerDia = 0.036;
    s.exhaust = [P(0.70, 0.052, 13000, 0.98), P(0.30, 0.085, 6500, 0.95), P(0.08, 0.052, 13000, 0.99)];
    s.steep = 1.25; s.crackle = 0.6; s.runnerLen = 0.15; s.plenum = 2.2; s.ductLen = 0.3;
    s.inLevel = 0.55; s.mass = 270; s.vmax = 299; s.gears = 6; s.spread = 2.6; s.shiftTime = 0.055;
    s.block = [1300, 2700, 4800];
    s.grip = 1.00; s.squeal = 0.7; s.pedalTime = 0.13;
  });

  add("Two-stroke Dirt Bike", "200 cc single with an expansion chamber", (s) => {
    s.kind = "TwoStroke";
    s.cyl = layout([0], [0], [0.18]);
    s.litres = 0.20; s.friction = 1.5; s.boreStroke = 0.92; s.compression = 8.5; s.idle = 1700; s.redline = 9200; s.inertia = 0.011;
    s.breath = 1.6; s.evo = 86; s.ivo = 116; s.burnVar = 0.10; s.burnDur = 46;
    s.headerDia = 0.040;
    s.exhaust = [P(0.20, 0.052, 12000, 0.99), P(0.16, 0.078, 12000, 0.99), P(0.22, 0.110, 12000, 0.99),
                 P(0.10, 0.060, 12000, 0.99), P(0.22, 0.026, 12000, 0.98), P(0.24, 0.036, 6500, 0.95)];
    s.steep = 1.2; s.crackle = 0.25; s.runnerLen = 0.12; s.plenum = 0.6; s.ductLen = 0.25;
    s.inLevel = 0.40; s.mechLevel = 0.20; s.mass = 180; s.vmax = 125; s.gears = 5; s.spread = 2.7; s.shiftTime = 0.09;
    s.block = [1300, 2800, 5000];
    s.grip = 0.60; s.squeal = 0; s.pedalTime = 0.12;
  });

  add("Semi-truck Diesel", "13 L turbo six, clatter and whistle", (s) => {
    s.diesel = true;
    s.cyl = layout(even(6), [0], [0.40, 0.45, 0.50, 0.42, 0.48, 0.52]);
    s.litres = 13; s.boreStroke = 0.81; s.compression = 16.5; s.idle = 600; s.redline = 2150; s.inertia = 3.4;
    s.evo = 126; s.evc = 372; s.ivo = 348; s.ivc = 580; s.burnVar = 0.05; s.friction = 1.3;
    s.headerDia = 0.055;
    s.exhaust = [P(0.25, 0.080, 2600, 0.85), P(2.2, 0.127, 5000, 0.97), P(0.9, 0.260, 2200, 0.93), P(1.6, 0.127, 5000, 0.97)];
    s.steep = 0.8; s.blown = "Turbo"; s.boostBar = 1.9; s.spool = 1.9; s.whistle = 1.8; s.plenum = 12;
    s.inLevel = 0.30; s.mechLevel = 0.62; s.mass = 17000; s.vmax = 105; s.gears = 9; s.spread = 7.5; s.shiftTime = 0.45;
    s.block = [620, 1450, 2700];
    s.grip = 0.35; s.pedalTime = 0.30;
  });

  add("Radial Aircraft", "30 L nine-cylinder and a big propeller", (s) => {
    s.cyl = layout(even(9), [0], [0.35, 0.48, 0.62, 0.75, 0.90, 0.42, 0.55, 0.70, 0.82]);
    s.litres = 30; s.boreStroke = 0.89; s.compression = 6.7; s.idle = 520; s.redline = 2400; s.inertia = 11;
    s.evo = 112; s.evc = 390; s.ivo = 338; s.ivc = 600; s.burnVar = 0.13;
    s.headerDia = 0.072;
    s.exhaust = [P(0.60, 0.120, 9000, 0.98), P(0.40, 0.120, 9000, 0.98)];
    s.steep = 1.1; s.crackle = 0.3; s.exNoise = 0.7; s.airHz = 3200; s.plenum = 14; s.runnerLen = 0.6;
    s.inLevel = 0.2; s.mechLevel = 0.22; s.propeller = true; s.propGear = 0.5625; s.propBlades = 3; s.propLevel = 0.75;
    s.block = [520, 1200, 2400];
    s.pedalTime = 0.9;
  });

  add("Fighter-plane V12", "27 L supercharged, twelve open stub exhausts", (s) => {
    s.cyl = layout(even(12), [0, 11, 4, 7, 2, 9, 5, 6, 1, 10, 3, 8], [0.16]);
    s.litres = 27; s.boreStroke = 0.9; s.compression = 6.0; s.idle = 600; s.redline = 3000; s.inertia = 8;
    s.evo = 114; s.evc = 384; s.ivo = 340; s.ivc = 598; s.burnVar = 0.10;
    s.headerDia = 0.062;
    s.exhaust = [P(0.16, 0.066, 14000, 0.99)];
    s.steep = 1.3; s.crackle = 0.35; s.exNoise = 0.35; s.airHz = 1600; s.plenum = 14; s.runnerLen = 0.4;
    s.blown = "Roots"; s.boostBar = 0.6; s.whistle = 0.35;
    s.inLevel = 0.25; s.mechLevel = 0.20; s.propeller = true; s.propGear = 0.477; s.propBlades = 4; s.propLevel = 0.5;
    s.block = [600, 1300, 2600];
    s.pedalTime = 0.8;
  });

  add("Fart Engine", "100 cc natural gas single, one loose valve, no muffler", (s) => {
    s.kind = "TwoStroke";
    s.cyl = layout([0], [0], [0.05]);
    s.litres = 0.10; s.compression = 7; s.idle = 1500; s.redline = 8000; s.inertia = 0.006; s.friction = 1.5;
    s.breath = 1.6; s.evo = 86; s.ivo = 116; s.burnVar = 0.25; s.burnDur = 60; s.flap = true;
    s.headerDia = 0.040;
    s.exhaust = [P(0.10, 0.034, 2600, 0.90), P(0.05, 0.045, 2600, 0.90)];
    s.crackle = 0.4;
    s.runnerLen = 0.12; s.plenum = 0.6; s.ductLen = 0.25; s.inLevel = 0; s.mechLevel = 0;
    s.mass = 80; s.vmax = 40; s.gears = 3; s.spread = 3.4; s.shiftTime = 0.15; s.grip = 0.70; s.squeal = 0; s.pedalTime = 0.10;
  });

  add("1.9 TDI", "1.9 L pump-injector diesel, clatter and early boost", (s) => {
    s.diesel = true;
    s.cyl = layout(even(4), [0], [0.24, 0.20, 0.21, 0.25]);
    s.litres = 1.9; s.boreStroke = 0.83; s.compression = 19; s.idle = 900; s.redline = 4700; s.inertia = 0.15;
    s.breath = 0.85; s.evo = 128; s.evc = 372; s.ivo = 348; s.ivc = 578; s.burnVar = 0.05;
    s.headerDia = 0.036;
    s.exhaust = [P(0.15, 0.045, 2800, 0.84), P(1.9, 0.055, 5500, 0.97), P(0.50, 0.160, 2400, 0.93), P(0.60, 0.054, 6000, 0.97)];
    s.steep = 0.8; s.blown = "Turbo"; s.boostBar = 1.2; s.spool = 0.75; s.whistle = 1.4;
    s.inLevel = 0.32; s.mechLevel = 0.50; s.plain = true; s.pumpInjector = true;
    s.mass = 1350; s.vmax = 255; s.gears = 6; s.spread = 5.6; s.shiftTime = 0.25;
    s.block = [800, 1750, 3300];
    s.grip = 0.65;
  });

  add("Street Triple", "765 cc inline three, growl low down, howl up top", (s) => {
    s.cyl = layout(even(3), [0], [0.470, 0.455, 0.475]);
    s.litres = 0.765; s.boreStroke = 1.46; s.compression = 13.2; s.rodRatio = 1.9; s.idle = 1250; s.redline = 12600; s.inertia = 0.021;
    s.breath = 1.25; s.evo = 120; s.evc = 382; s.ivo = 338; s.ivc = 602; s.friction = 1.3; s.burnVar = 0.04;
    s.headerDia = 0.038;
    s.exhaust = [P(0.60, 0.050, 12000, 0.98), P(0.32, 0.090, 5500, 0.95), P(0.08, 0.048, 12000, 0.99)];
    s.steep = 1.2; s.crackle = 0.5; s.runnerLen = 0.17; s.plenum = 1.8; s.ductLen = 0.3;
    s.inLevel = 0.60; s.mechLevel = 0.20; s.gearWhine = 0.15;
    s.mass = 265; s.vmax = 250; s.gears = 6; s.spread = 2.7; s.shiftTime = 0.06;
    s.block = [1150, 2400, 4400];
    s.grip = 1.00; s.squeal = 0.7; s.pedalTime = 0.13;
  });

  add("2.0 TSI EA888", "2.0 L turbo hot hatch, quick spool, dual-clutch", (s) => {
    s.cyl = [{ fireDeg: 0, bank: 0, headerLen: 0.16, header: 0 }, { fireDeg: 180, bank: 0, headerLen: 0.12, header: 1 },
             { fireDeg: 360, bank: 0, headerLen: 0.16, header: 0 }, { fireDeg: 540, bank: 0, headerLen: 0.12, header: 1 }];
    s.litres = 2.0; s.boreStroke = 0.89; s.compression = 9.6; s.idle = 800; s.redline = 6800; s.inertia = 0.14;
    s.breath = 0.80; s.headerDia = 0.040;
    s.exhaust = [P(0.15, 0.050, 3200, 0.85), P(1.9, 0.070, 6500, 0.97), P(0.45, 0.160, 2700, 0.94), P(0.50, 0.066, 7000, 0.97)];
    s.steep = 0.95; s.crackle = 0.5;
    s.blown = "Turbo"; s.boostBar = 0.9; s.spool = 0.65; s.bov = "BlowOff"; s.whistle = 1.1;
    s.inLevel = 0.40; s.mechLevel = 0.22;
    s.mass = 1450; s.vmax = 285; s.gears = 6; s.spread = 5.0; s.shiftTime = 0.08;
    s.grip = 0.65;
  });

  add("VW Type 1 Flat-four", "1.6 L air-cooled bus engine, putters and clatters", (s) => {
    s.cyl = layout(even(4), [0], [0.85, 0.25, 0.88, 0.23]);
    s.litres = 1.584; s.boreStroke = 1.24; s.compression = 7.5; s.rodRatio = 1.99; s.idle = 850; s.redline = 4800; s.inertia = 0.13;
    s.breath = 0.70; s.evo = 135.5; s.evc = 364; s.ivo = 352.5; s.ivc = 577; s.burnDur = 62;
    s.burnVar = 0.25;
    s.friction = 1.8;
    s.headerDia = 0.034;
    s.exhaust = [P(0.50, 0.130, 2600, 0.93), P(0.22, 0.040, 8000, 0.97)];
    s.steep = 0.9; s.crackle = 0.12; s.runnerLen = 0.28; s.plenum = 0.6; s.ductLen = 0.25;
    s.inLevel = 0.30; s.mechLevel = 0.32; s.gearWhine = 0.3; s.plain = true;
    s.mass = 1350; s.vmax = 132; s.gears = 4; s.spread = 4.63; s.shiftTime = 0.40;
    s.block = [950, 2100, 3900];
    s.grip = 0.65;
  });

  add("4-Rotor Wankel", "2.6 L peripheral port, 9500 rpm Le Mans scream", (s) => {
    s.kind = "Rotary";
    const hdrLen = [0.58, 0.61, 0.60, 0.59];
    for (let r = 0; r < 4; ++r) for (let f = 0; f < 3; ++f)
      s.cyl.push({ fireDeg: r * 90.0 + f * 360.0, bank: 0, headerLen: hdrLen[r], header: r });
    s.cyl.sort((a, b) => a.header - b.header);
    s.litres = 2.6; s.compression = 10.0; s.idle = 1400; s.redline = 9500; s.inertia = 0.14; s.breath = 1.25;
    s.evo = 110; s.evc = 382; s.ivo = 336; s.ivc = 594; s.burnVar = 0.05; s.burnDur = 58;
    s.headerDia = 0.048;
    s.exhaust = [P(1.5, 0.075, 13000, 0.99), P(0.25, 0.105, 8000, 0.97), P(0.25, 0.075, 13000, 0.99)];
    s.steep = 1.35; s.crackle = 0.85; s.exNoise = 1.3;
    s.runnerLen = 0.24; s.plenum = 4.0; s.ductLen = 0.35;
    s.inLevel = 0.55; s.mechLevel = 0.10; s.gearWhine = 0.25;
    s.mass = 850; s.vmax = 340; s.gears = 5; s.spread = 3.6; s.shiftTime = 0.09;
    s.grip = 1.35; s.pedalTime = 0.12;
  });

  add("Cosworth GMA V12", "4.0 L, 12,100 rpm, the Gordon Murray T.50", (s) => {
    s.cyl = layout(even(12), [0, 1], [0.433, 0.436, 0.439, 0.431, 0.435, 0.438, 0.432, 0.437, 0.434, 0.440, 0.433, 0.436]);
    s.litres = 3.994; s.boreStroke = 1.277; s.compression = 14; s.idle = 1050; s.redline = 12100; s.inertia = 0.105;
    s.breath = 1.55; s.evo = 127; s.evc = 374; s.ivo = 356; s.ivc = 590; s.friction = 0.65; s.burnDur = 56; s.burnVar = 0.02;
    s.headerDia = 0.045;
    s.exhaust = [P(0.39, 0.068, 13000, 0.98), P(0.30, 0.110, 6500, 0.96), P(0.35, 0.060, 13000, 0.98)];
    s.steep = 1.12; s.catalyst = 1;
    s.runnerLen = 0.26; s.plenum = 7; s.ductLen = 0.45; s.inLevel = 0.55; s.mechLevel = 0.16; s.gearWhine = 0.25;
    s.block = [1100, 2400, 4400];
    s.mass = 997; s.vmax = 364; s.gears = 6; s.spread = 3.9; s.shiftTime = 0.16;
    s.grip = 1.10; s.pedalTime = 0.10;
  });

  add("VQ35 Trumpet V6", "3.5 L V6, test pipes, Y-pipe, straight-piped", (s) => {
    s.cyl = layout(even(6), [0, 1], [0.52, 0.56, 0.60, 0.54, 0.58, 0.62]);
    s.litres = 3.5; s.boreStroke = 1.17; s.compression = 10.3; s.idle = 750; s.redline = 7100; s.inertia = 0.16;
    s.evo = 120; s.evc = 382; s.ivo = 340; s.ivc = 598; s.burnVar = 0.055;
    s.headerDia = 0.044;
    s.exhaust = [P(0.85, 0.060, 11000, 0.985), P(1.65, 0.076, 12000, 0.99), P(0.35, 0.105, 11000, 0.985)];
    s.crossAfter = 0; s.crossMix = 0.85;
    s.steep = 1.45; s.exNoise = 1.3; s.crackle = 0.85;
    s.inLevel = 0.45;
    s.mass = 1520; s.vmax = 250; s.gears = 6; s.shiftTime = 0.20;
    s.grip = 0.72;
  });

  add("2 AM Fart Can Civic", "1.6 L SOHC, cat-delete, eBay 4-inch coffee can", (s) => {
    s.cyl = layout(even(4), [0], [0.45, 0.52, 0.48, 0.55]);
    s.litres = 1.6; s.boreStroke = 0.83; s.compression = 9.6; s.idle = 760; s.redline = 7200; s.inertia = 0.085;
    s.evo = 122; s.evc = 380; s.ivo = 342; s.ivc = 598; s.burnVar = 0.06;
    s.headerDia = 0.038;
    s.exhaust = [P(2.2, 0.058, 12000, 0.985), P(0.42, 0.135, 9500, 0.98), P(0.18, 0.102, 14000, 0.99)];
    s.steep = 1.45; s.exNoise = 1.35; s.crackle = 0.75;
    s.inLevel = 0.55;
    s.mass = 1080; s.vmax = 195; s.gears = 5; s.spread = 3.5; s.shiftTime = 0.25;
    s.grip = 0.60;
  });

  return list;
}

// ---------------------------------------------------------------- the engine simulation
const _sig = { exL: 0, exR: 0, in: 0, mech: 0 };

class Engine {
  constructor(spec, calibrate = true, seed = 0) {
    this.spec = spec;
    this.cyls = []; this.headers = []; this.banks = [];
    this.duct = new Pipe(); this.ductTip = new OnePole(); this.inNoise = new OnePole();
    this.rng = new Rng();
    this.camNoise = new Rng(0x94ac3721); this.grit = new Rng();
    this.cam = 0; this.seat = 0;
    this.head = new Biquad(); this.needle = new Biquad();

    this.cycle = 720; this.norm = 1;
    this.Vd = 0; this.Vc = 0; this.crankR = 0; this.rodL = 0; this.pistonA = 0;
    this.Aex = 0; this.Ain = 0; this.Athr = 0; this.Vpl = 0;

    this.omega = 0; this.thetaDeg = 0;
    this.pedal = 0; this.thr = 0; this.thrLP = 0; this.idleTrim = 0.02; this.idleAir = 0; this.idleSpark = 1;
    this.rateLP = 0; this.lastRpm = 0; this.brake = 0;
    this.gasTarget = 0; this.brakeTarget = 0; this.clutchTarget = 0; this.clutchPedal = 0; this.want = 0; this.alpha = 0; this.lastOmega = 0;
    this.pPlenum = PATM; this.boost = 0; this.turbo = 0; this.exFlow = 0; this.exFlowRef = 1; this.throttleFlow = 0;
    this.plain = spec.flap || spec.plain;
    this.loose = this.plain ? 1 : 0;
    this.running = 0;
    this.ease = 1;
    this.fresh = 0;
    this.still = 1;
    this.air = 1; this.hush = 1; this.warm = 1; this.calm = 0.2; this.rush = 0; this.rushRef = 1;
    this.exDull = 1; this.exBright = 1; this.inDull = 1; this.inBright = 1;
    this.heat = 0.4; this.torqueLP = 0; this.peakTorque = 100;
    this.ignition = false;
    this.firstFuel = false;
    this.plate = 1;
    this.cold = 1; this.startT = -1; this.catching = 1; this.goal = 1;
    this.catchT = 0; this.starter = 0; this.kickT = 0; this.coolT = 0; this.coasting = 0; this.fuelCut = 0; this.limitHold = 0;
    this.settling = false;
    this.limiting = false; this.overrun = false; this.cutSpark = false;
    this.holdRpm = false;
    this.gear = 0; this.shiftFrom = 0; this.shiftTo = 0; this.queued = 0;
    this.shifting = false; this.swapped = false; this.quick = false; this.locked = false; this.automatic = false;
    this.launchHold = false; this.stallMode = false;
    this.shiftT = 0; this.bite = 1; this.twist = 0; this.shaftT = 0; this.autoWait = 0; this.userHold = 0; this.matchedT = 0; this.flatT = 0; this.launchAssist = 0;
    this.vel = 0; this.accel = 0; this.wheel = 0; this.slip = 0; this.tyreF = 0; this.gTop = 1; this.tcCut = 0; this.tcHeld = 0; this.showT = 0;
    this.tcOn = true;
    this.bovPhase = 0; this.bovT = 0; this.bovAmp = 0; this.lastThr = 0;
    this.phTurbo = 0; this.phBlower = 0; this.phGear = 0; this.phTooth = 0; this.phProp = 0;
    this.bovLp = new OnePole(); this.bovHp = new OnePole(); this.propLp = new OnePole(); this.propHp = new OnePole(); this.whLp = new OnePole();
    this.roadLp = new OnePole(); this.windLp = new OnePole(); this.windHp = new OnePole(); this.scrubLp = new OnePole();
    this.sq1 = new Biquad(); this.sq2 = new Biquad();
    this.sqEnv = 0; this.clunk = 0;
    this.wob = 0;
    this.push = 0; this.gut = 0; this.tank = 1; this.flapX = -1; this.flapV = 0; this.flowWas = 0; this.leak = 0; this.grip = 1;
    this.sway = new OnePole(); this.soft = new OnePole(); this.wet = new OnePole(); this.cheeks = new Biquad();
    this.res = [new Biquad(), new Biquad(), new Biquad()]; this.cog = [new Biquad(), new Biquad(), new Biquad()];
    this.grind = 0; this.pullAvg = 8; this.tooth = 0; this.thud = 0; this.breath = 0; this.cogLp = new OnePole();
    this.tick = 0; this.ringing = 0; this.tickLp = new OnePole(); this.knockHp = new OnePole(); this.mechLp = new OnePole();
    this.ringLp1 = new OnePole(); this.ringLp2 = new OnePole();
    this.gEx = 1; this.gIn = 1; this.gMech = 1;
    this.muteExtras = false;
    this.spark = false;
    this.kOpen = 0; this.kClose = 0;
    this.road = 0; this.inCabin = false;
    this.motor = { turn: 1, wait: 0.35, pitch: 1, lug: 0.6, kick: false, teeth: 130, tone: 0.4 };

    for (const r of [this.rng, this.camNoise, this.grit]) r.s = Math.imul(r.s, 2 * seed + 1) >>> 0;
    this.build();
    if (calibrate) this.calibrateLevels();
  }

  setThrottle(t) { this.gasTarget = clampd(t, 0, 1); }
  setBrake(b) { this.brakeTarget = clampd(b, 0, 1); }
  setClutch(c) { this.clutchTarget = clampd(c, 0, 1); }
  setAutomatic(on) { this.automatic = on && !this.spec.propeller; }
  setTraction(on) { this.tcOn = on; }
  setStall(on) { this.stallMode = on; }
  toggleIgnition() { if (this.ignition) { this.ignition = false; this.starter = 0; } else this.start(); }
  setCold(c) { this.cold = c; }
  coldStart() { this.neutral(); this.ignition = false; this.starter = 0; this.coolT = 0.4; }
  start() {
    const motor = this.motor;
    this.ignition = true; this.starter = 5.0; this.startT = this.kickT = this.coolT = 0;
    this.catchT = motor.kick ? (this.cold > 0.5 ? KICK : 0) + 0.06 : 0.35 + motor.wait * this.cold + 0.30 * this.grit.uni();
  }
  warmStart() { this.ignition = true; this.catchT = this.cold = 0; this.omega = this.spec.idle * 2 * PI / 60; }

  hold(rpm, gas, cut = false, on = true) {
    this.holdRpm = true; this.ignition = on; this.limiting = cut;
    this.omega = Math.max(0.0, rpm) * 2 * PI / 60;
    this.gasTarget = this.pedal = clampd(gas, 0, 1);
  }
  release() { this.holdRpm = false; }
  click(strength = 9) { this.clunk = strength; }
  setFiring(cylinder, on) { this.cyls[cylinder].fires = on; }

  shift(dir) {
    const spec = this.spec;
    if (spec.propeller) return "AtEnd";
    const from = this.shifting ? this.shiftTo : this.gear;
    const to = Math.max(0, Math.min(spec.gears, from + dir));
    if (to === from) return "AtEnd";
    if (from === 0) { let t = to; while (t < spec.gears && this.gearRpm(t) > spec.redline * 0.85) ++t; return this._shiftTo(from, t, dir); }
    if (dir < 0 && to > 0 && this.gearRpm(to) > spec.redline * 1.02) return "TooFast";
    return this._shiftTo(from, to, dir);
  }
  _shiftTo(from, to, dir) {
    if (this.shifting && this.swapped) { this.queued = dir; return "Ok"; }
    if (this.shifting) { this.shiftTo = to; return "Ok"; }
    this.beginShift(to);
    return "Ok";
  }
  userShift(dir) { this.userHold = 2.5; return this.shift(dir); }
  neutral() { if (this.gear || this.shifting) { this.queued = 0; this.beginShift(0); } }
  gearRpm(g) { return this.wheel * this.ratio(g) * 60 / (2 * PI); }

  telemetry() {
    const t = {};
    t.rpm = this.rpm(); t.throttle = this.thr; t.pedal = this.pedal; t.brake = this.brake; t.clutch = 1 - this.clutchPedal;
    t.map = this.pPlenum / PATM; t.boost = this.boost / 1e5;
    t.kmh = this.vel * 3.6; t.nm = this.showT; t.kw = Math.max(0.0, this.showT * this.omega / 1000);
    t.gear = this.shifting && this.swapped ? this.shiftTo : this.gear;
    t.starting = this.ignition && (this.starter > 0 || this.rpm() < this.spec.idle * 0.35);
    t.running = this.ignition && !t.starting; t.limiter = this.limiting;
    t.shifting = this.shifting; t.clutchSlip = this.gear > 0 && !this.shifting && !this.locked && this.pedal > 0.03 && this.ignition;
    t.slip = this.slip; t.g = this.accel / 9.81; t.traction = this.tcCut > 0.08; t.launch = this.launchHold; t.automatic = this.automatic; t.tcOn = this.tcOn;
    return t;
  }
  rpm() { return this.omega * 60 / (2 * PI); }

  step() {
    const spec = this.spec;
    this.pedals();
    this.gearbox();
    this.controls();
    const dTheta = this.omega * DT;
    this.thetaDeg += dTheta * (180 / PI);
    if (this.thetaDeg >= this.cycle) this.thetaDeg -= this.cycle;

    const gasSpeed = 0.86 + 0.18 * this.heat;
    for (const h of this.headers) { h.pipe.arrive(gasSpeed); h.U = 0; }
    for (const b of this.banks) for (const p of b.pipes) p.arrive(gasSpeed);

    let torque = 0, knock = 0, runnerFlow = 0;
    const two = spec.kind === "TwoStroke";
    for (const c of this.cyls) {
      if (two) this.stepTwoStroke(c, dTheta); else this.stepFourStroke(c, dTheta);
      torque += this._torque; knock += this._knock; runnerFlow += this._runner;
    }

    if (spec.pumpInjector) this.running += ((this.starter > 0 || this.catchT > 0 ? 0.0 : 1.0) - this.running) * DT * 24;
    this.stepIntake(runnerFlow);
    let inSig = this._in;
    this.stepExhaust();
    let exL = this._exL, exR = this._exR;
    if (spec.flap) exL = exR = this.flapSound();
    this.stepCrank(torque);
    let mech = this.stepMechanical(knock);
    this.road = this.roadSound();

    this.breath += this.catchT > 0 && this.cranking() ? (1 - this.breath) * DT * 5 : -this.breath * DT * 60;
    exL *= 1 + 1.5 * this.breath; exR *= 1 + 1.5 * this.breath;
    this.hush += ((this.overrun && !this.plain ? 0.3 : 1) - this.hush) * DT * (this.thrLP > 0.05 ? 30 : 2);
    exL *= this.hush * this.gEx * spec.exLevel; exR *= this.hush * this.gEx * spec.exLevel;
    inSig = inSig * this.gIn * spec.inLevel + this.blowerSound();
    if (spec.propeller) { const p = this.propSound(); exL += p; exR += p; }
    this.still = clampd(this.still + DT * (this.ignition || this.omega > 1 ? 10 : -1), 0, 1);
    exL *= this.still; exR *= this.still; inSig *= this.still; mech *= this.still; this.road *= this.still;
    _sig.exL = exL; _sig.exR = exR; _sig.in = inSig; _sig.mech = mech;
  }

  build() {
    const spec = this.spec;
    const n = spec.cyl.length;
    this.cycle = spec.kind === "Rotary" ? 1080 : (spec.kind === "TwoStroke" ? 360 : 720);
    this.norm = spec.kind === "Rotary" ? 720.0 / 1080.0 : 1.0;
    this.Vd = spec.litres * 1e-3 / n;
    if (spec.kind === "Rotary") this.Vd = spec.litres * 1e-3 / (n / 3.0);
    this.Vc = this.Vd / (spec.compression - 1);
    const bore = Math.cbrt(4 * this.Vd * spec.boreStroke / PI);
    this.pistonA = PI * bore * bore / 4;
    this.crankR = this.Vd / this.pistonA / 2;
    this.rodL = this.crankR * 2 * spec.rodRatio;
    this.Aex = 0.120 * this.pistonA * spec.breath;
    this.Ain = 0.155 * this.pistonA * spec.breath;
    const breathers = spec.kind === "Rotary" ? n / 3 : n;
    this.Athr = 0.085 * this.pistonA * breathers * spec.breath * Math.pow(Math.max(1.0, 4.0 / breathers), 0.7);
    if (spec.kind === "TwoStroke") this.Athr *= 1.4;
    this.Vpl = spec.plenum * 1e-3;

    const cEx = 575, rhoEx = 0.40, cIn = 345, rhoIn = 1.19;

    let nb = 0;
    for (const c of spec.cyl) nb = Math.max(nb, c.bank + 1);
    for (let b = 0; b < nb; b++) this.banks.push({
      pipes: [], heads: [], tip: new OnePole(), n1: new OnePole(), n2: new OnePole(), air: new OnePole(),
      flow: 0, fuel: 0, popEnv: 0, popTail: 0, popAmp: 0, popRise: 0, popTau: 0.002, panL: 0.7, panR: 0.7, pj: 0, fIn: 0,
    });
    const Sh = PI * spec.headerDia * spec.headerDia / 4;

    for (let i = 0; i < n; ++i) {
      const c = {
        s: spec.cyl[i], header: 0, V: 0, P: PATM, T: 400, m: 0, mf: 0, back: 0,
        Q: 0, xb: 0, burnStart: 0, burnDur: 50, armed: true, burning: false, fires: true,
        Ux: 0, trim: 1, Pcc: PATM, lastPh: 0, runner: new Pipe(),
      };
      c.trim = 1 + 0.012 * this.rng.bi();
      c.V = this.volume((this.cycle - c.s.fireDeg) * this.norm); c.m = PATM * c.V / (RGAS * 400);
      const Sr = 0.28 * this.pistonA * spec.breath;
      c.runner.init(spec.runnerLen * (1 + 0.008 * this.rng.bi()), Sr, cIn, rhoIn, 6500, 1.0, 0);
      let h = c.s.header;
      if (h < 0) h = this.headers.length;
      if (h >= this.headers.length) {
        while (this.headers.length <= h) this.headers.push({ pipe: new Pipe(), bank: 0, U: 0, Ulast: 0 });
        this.headers[h].bank = c.s.bank;
        this.headers[h].pipe.init(c.s.headerLen * (1 + 0.004 * this.rng.bi()), Sh, cEx * 1.06, rhoEx, 14000, 0.985, spec.steep);
        this.banks[c.s.bank].heads.push(h);
      }
      c.header = h;
      this.cyls.push(c);
    }
    for (let b = 0; b < nb; ++b) {
      const bk = this.banks[b];
      for (const p of spec.exhaust) {
        const pipe = new Pipe();
        pipe.init(p.len * (1 + 0.035 * b / Math.max(1, nb)), PI * p.dia * p.dia / 4, cEx * 0.95, rhoEx, p.lossHz, p.gain, spec.steep);
        bk.pipes.push(pipe);
      }
      const rTip = spec.exhaust[spec.exhaust.length - 1].dia / 2;
      bk.tip.set(clampd(0.18 * cEx / rTip, 800, 9000));
      bk.n2.set(260); bk.air.set(spec.airHz);
      const pan = nb === 1 ? 0 : (2.0 * b / (nb - 1) - 1) * 0.55;
      bk.panL = Math.cos((pan + 1) * PI / 4); bk.panR = Math.sin((pan + 1) * PI / 4);
    }

    this.duct.init(spec.ductLen, this.Athr * 1.7, cIn, rhoIn, 7000, 0.97, 0);
    this.ductTip.set(clampd(0.18 * cIn / Math.sqrt(this.Athr * 1.7 / PI), 500, 6000));
    this.exDull = this.inDull = lpCoef(1200); this.exBright = lpCoef(3200); this.inBright = lpCoef(3500);

    for (let i = 0; i < 3; ++i) this.res[i].bandpass(spec.block[i], i === 0 ? 2.2 : 3.0, SR);
    if (spec.pumpInjector) { this.head.bandpass(690, 1.1, SR); this.needle.bandpass(2150, 1.4, SR); }
    this.grit.s = (this.grit.s ^ ((Math.trunc(spec.redline * 977 + spec.litres * 1e5)) >>> 0)) >>> 0;
    this.motor = this.pickStarter();
    const mp = this.motor.pitch;
    this.cog[0].bandpass(620 * mp, 0.9, SR); this.cog[1].bandpass(1350 * mp, 0.8, SR); this.cog[2].bandpass(2800 * mp, 0.8, SR); this.cogLp.set(2200 * mp);
    this.tickLp.set(5500); this.knockHp.set(700); this.mechLp.set(9000); this.ringLp1.set(1000); this.ringLp2.set(1000);
    this.kOpen = lpCoef(25); this.kClose = lpCoef(spec.shiftTime < 0.1 ? 18 : 11);
    this.bovLp.set(5200); this.bovHp.set(900); this.propLp.set(700); this.propHp.set(60); this.whLp.set(9000);
    this.roadLp.set(260); this.windLp.set(900); this.windHp.set(250); this.scrubLp.set(2600);
    this.sway.set(2.5); this.soft.set(2600); this.wet.set(3500); this.cheeks.bandpass(250, 1.1, SR);
    this.sq1.bandpass(815, 14, SR); this.sq2.bandpass(1240, 11, SR);

    const perCycle = spec.kind === "TwoStroke" ? 2 : 1;
    const shown = spec.litres * (spec.kind === "Rotary" ? 2 : 1);
    this.peakTorque = 95 * shown * perCycle * (1 + 0.8 * spec.boostBar);
    this.exFlowRef = shown * 1e-3 * perCycle * 1.1 * spec.redline / 120 * 0.42;
    this.rushRef = this.exFlowRef / 0.42 * 0.7 * (1 + spec.boostBar);
    this.calm = this.plain ? 1 : 0.20;
    this.gTop = spec.redline * 2 * PI / 60 / (spec.vmax / 3.6);
  }

  calibrateLevels() {
    const spec = this.spec;
    const t = new Engine(spec, false);
    t.ignition = true; t.holdRpm = true; t.gasTarget = t.pedal = 1; t.heat = 1; t.turbo = 1; t.cold = 0;
    t.omega = spec.redline * 0.7 * 2 * PI / 60;
    let e = 0, i = 0, m = 0, k = 0;
    const hL = new OnePole(), hR = new OnePole(), hI = new OnePole(); hL.set(35); hR.set(35); hI.set(35);
    const warm = Math.trunc(SR * 0.45), total = Math.trunc(SR * 0.85);
    t.spec = Object.assign({}, spec);
    t.spec.exLevel = t.spec.inLevel = t.spec.mechLevel = t.spec.intakeHiss = 1; t.muteExtras = true;
    for (let s = 0; s < total; ++s) {
      t.step();
      const a = hL.hp(_sig.exL), b = hR.hp(_sig.exR), c = hI.hp(_sig.in), d = _sig.mech;
      if (s > warm) { e += a * a + b * b; i += c * c; m += d * d; ++k; }
    }
    this.gEx = 1 / Math.sqrt(e / k + 1e-12);
    this.gIn = 1 / Math.sqrt(i / k + 1e-12);
    this.gMech = 1 / Math.sqrt(m / k + 1e-12);
  }

  volume(deg) {
    const a = deg * PI / 180;
    if (this.spec.kind === "Rotary") return this.Vc + this.Vd * 0.5 * (1 - Math.cos(a));
    const s = this.crankR * Math.sin(a);
    return this.Vc + this.pistonA * (this.crankR + this.rodL - this.crankR * Math.cos(a) - Math.sqrt(this.rodL * this.rodL - s * s));
  }
  opening(ph, open, close) {
    const u = (ph - open) / (close - open);
    if (u <= 0 || u >= 1) return 0;
    const s = Math.sin(PI * u);
    return this.spec.kind === "FourStroke" ? s * s * (1.35 - 0.35 * s * s) : Math.sqrt(s);
  }

  static travel(now, to, secondsUp, secondsDown) {
    return now + clampd(to - now, -DT / secondsDown, DT / secondsUp);
  }
  pedals() {
    const spec = this.spec;
    this.pedal = Engine.travel(this.pedal, this.gasTarget, spec.pedalTime, spec.pedalTime * 0.55);
    this.brake = Engine.travel(this.brake, this.brakeTarget, 0.25, 0.12);
    this.clutchPedal = Engine.travel(this.clutchPedal, this.clutchTarget, 0.09, 0.11);
  }

  beginShift(to) {
    this.shiftFrom = this.gear; this.shiftTo = to; this.shifting = true; this.swapped = false; this.shiftT = this.matchedT = 0;
    this.quick = this.spec.shiftTime < 0.1 && this.gear > 0 && to > this.gear;
    if (this.gear === 0) { this.bite = 0; this.locked = false; }
  }
  swapGear() {
    this.gear = this.shiftTo; this.swapped = true; this.twist = 0;
    this.clunk = 6.0 + 9.0 * clampd(Math.abs(this.shaftT) / this.peakTorque, 0, 1);
  }
  finishShift() {
    this.shifting = false; this.autoWait = Math.max(0.30, this.userHold); this.userHold = 0;
    if (this.queued) { const q = this.queued; this.queued = 0; this.shift(q); }
  }
  gearbox() {
    const spec = this.spec;
    this.alpha += ((this.omega - this.lastOmega) / DT - this.alpha) * DT * 70; this.lastOmega = this.omega;
    this.want = this.pedal; this.cutSpark = false;
    let biteTo = 1, open = 0.045, close = 0.12;
    this.launchHold = spec.crackle >= 0.3 && !spec.diesel && this.ignition && this.gear === 1 && !this.shifting
                   && this.brake > 0.35 && this.pedal > 0.75 && this.vel < 0.7;
    if (this.launchHold) this.launchAssist = 2.0; else if (this.launchAssist > 0) this.launchAssist -= DT;

    if (this.shifting) {
      this.shiftT += DT;
      const S = spec.shiftTime, idleW = spec.idle * 2 * PI / 60, redW = spec.redline * 2 * PI / 60;
      const wt = Math.max(this.wheel * this.ratio(this.shiftTo), idleW);
      if (this.shiftTo === 0) {
        biteTo = 0; open = 0.025;
        if (this.bite < 0.05 || this.gear === 0) { this.swapGear(); this.bite = 1; this.locked = false; this.finishShift(); }
      } else if (this.quick) {
        this.cutSpark = !(this.swapped && this.omega < wt * 1.05) && this.shiftT < S * 1.2 + 0.15;
        open = S * 0.3; close = S * 0.6;
        biteTo = this.swapped ? 1 : 0;
        if (!this.swapped && this.bite < 0.1 && this.shiftT > S * 0.5) { this.swapGear(); this.locked = wt > idleW * 1.1; }
        if (this.swapped && this.bite > 0.99 && !this.cutSpark) this.finishShift();
      } else if (this.shiftTo > this.shiftFrom && this.shiftFrom > 0) {
        this.want = this.swapped ? this.pedal * smooth01((this.bite - 0.25) / 0.6) : 0;
        biteTo = this.swapped || this.shiftT < 0.03 ? 1 : 0;
        close = S * 0.8;
        if (!this.swapped && this.bite < 0.05 && this.shiftT > S * 0.6) { this.swapGear(); this.locked = wt > idleW * 1.1; }
        if (this.swapped && this.bite > 0.99) this.finishShift();
      } else {
        if (!this.swapped && this.bite < 0.05 && this.shiftT > S * 0.5) { this.swapGear(); this.locked = wt > idleW * 1.1; this.bite = 0; }
        const ahead = this.omega + this.alpha * 0.050;
        if (Math.abs(this.omega - wt) < 0.030 * redW) this.matchedT += DT;
        const ready = this.swapped && (this.matchedT > 0.012 || this.shiftT > S + 0.50);
        biteTo = ready ? 1 : 0; close = 0.10;
        const blip = clampd(9.0 * (wt * 1.01 - ahead) / redW + 0.05, 0, 0.95);
        this.want = ready ? Math.max(this.pedal * smooth01((this.bite - 0.2) / 0.6), blip * (1 - this.bite) * 0.4) : blip;
        if (ready && this.bite > 0.99) this.finishShift();
      }
    } else if (this.automatic) this.automaticShifts();
    this.bite = Engine.travel(this.bite, biteTo, close, open);

    if (this.tcOn && this.gear > 0 && !this.launchHold && this.pedal > 0.03) {
      const over = this.slip - 0.17;
      this.tcHeld = clampd(this.tcHeld + over * DT * (over > 0 ? 9 : 14), 0, 0.8);
      this.tcCut = clampd(this.tcHeld + 0.6 * over, 0, 0.9) * (this.tcHeld > 0 ? 1 : 0);
    } else this.tcHeld = this.tcCut = 0;
    this.want *= 1 - 0.8 * this.tcCut;
  }
  automaticShifts() {
    const spec = this.spec;
    if (this.autoWait > 0) { this.autoWait -= DT; this.flatT = 0; return; }
    const red = spec.redline, r = this.rpm();
    if (!this.ignition || r < spec.idle * 0.7) return;
    if (this.gear === 0) { if (this.pedal > 0.03) this.shift(+1); return; }
    const up = Math.max(spec.idle * 1.8, red * (0.29 + 0.685 * this.pedal));
    const down = red * Math.max(0.17 + 0.55 * this.pedal, this.brake > 0.1 ? 0.32 + 0.34 * this.brake : 0.0);
    this.flatT = this.pedal > 0.02 && this.brake < 0.05 && r > red * 0.8 && this.accel < 0.1 ? this.flatT + DT : 0;
    if (this.gear < spec.gears && this.locked && this.pedal > 0.02 && (r > up || this.flatT > 0.5) && Math.abs(this.slip) < 0.25) this.shift(+1);
    else if (this.gear > 1 && this.gearRpm(this.gear - 1) < down) this.shift(-1);
  }

  warmUp() {
    const spec = this.spec;
    if (this.coolT > 0 && this.omega < 1 && (this.coolT -= DT) <= 0) { this.cold = 1; this.start(); }
    this.cold += this.ignition && this.catchT <= 0 ? -this.cold * DT / 3.5 : (1 - this.cold) * DT / 60;
    const room = clampd((spec.redline / spec.idle - 2) / 7, 0.2, 1);
    this.catching = this.goal = 1;
    if (this.holdRpm) return;
    this.goal += 0.25 * room * this.cold;
    if (this.startT < 0) return;
    if (this.catchT <= 0) this.startT += DT;
    const rise = 0.20, t = this.startT - rise - 0.25;
    this.catching = smooth01(this.startT / rise);
    this.goal += (0.45 + 0.95 * this.cold) * room * (t > 0 ? Math.exp(-t / 0.80) : 1);
    this.goal = 0.8 + (this.goal - 0.8) * this.catching;
    if (this.startT > 5) this.startT = -1;
  }

  controls() {
    const spec = this.spec;
    this.warmUp();
    const r = this.rpm(), red = spec.redline;
    this.thrLP += (this.want > this.thrLP ? this.kOpen : this.kClose) * (this.want - this.thrLP);

    const err = clampd((spec.idle * this.goal - r) / spec.idle, -1, 1);
    this.rateLP += ((r - this.lastRpm) / (DT * spec.idle) - this.rateLP) * DT * 12;
    this.lastRpm = r;
    if (this.ignition && !this.holdRpm && r < spec.idle * 2.2 && (this.thrLP < 0.03 || (spec.diesel && r < spec.idle)) && this.catchT <= 0 && !(this.gear > 0 && this.locked)
        && !(spec.diesel && this.idleTrim + 0.30 * err <= 0))
      this.idleTrim = clampd(this.idleTrim + clampd(err, -0.3, 0.4) * DT * (this.startT >= 0 ? 3 : 1) * (spec.diesel ? 0.35 : 0.014), 0.0005, spec.diesel ? 0.45 : 0.08);
    if (this.starter > 0) this.firstFuel = spec.diesel && !this.plain;
    if (this.firstFuel && r > spec.idle * 0.97) { this.firstFuel = false; this.idleTrim = Math.max(this.idleTrim, 0.16); }
    if (spec.diesel) { this.thr = clampd(Math.max(this.thrLP, clampd(this.idleTrim + 0.30 * err, 0, 0.5)), 0, 1); this.idleAir = 0; }
    else             { this.thr = clampd(this.thrLP, 0, 1); this.idleAir = clampd(this.idleTrim + 0.012 * err - 0.002 * this.rateLP, 0, 0.12); }
    if (this.firstFuel) this.thr = Math.max(this.thr, clampd(1.3 - 1.17 * r / spec.idle, 0.16, 0.7));
    this.idleSpark = (r < spec.idle * 1.5 || this.settling) && this.thr < 0.05 ? clampd(1 + 2.5 * err, this.startT >= 0 ? 0.15 : 0.45, 1.25) : 1;
    this.plate = this.ignition ? Math.min(1.0, this.plate + DT / 0.15) : 0;
    this.thr *= this.plate; this.idleAir *= this.plate;

    const lim = this.launchHold ? spec.idle + 0.42 * (red - spec.idle) : red;
    if (this.limiting) { this.limitHold -= DT; if (!this.holdRpm && this.limitHold <= 0 && r < lim * 0.978) this.limiting = false; }
    else if (r > lim && !this.holdRpm) { this.limiting = true; this.limitHold = 0.012; }

    this.settling = this.starter > 0 || this.catchT > 0 || (this.settling && this.want < 0.02 && (this.warm < 1 || r > spec.idle * 1.5));
    this.overrun = !this.settling && this.want < 0.02 && this.thrLP < 0.08 && !spec.diesel && r > spec.idle * (this.overrun ? 1.5 : 2.0);
    this.fuelCut = clampd(this.fuelCut + DT * (this.overrun ? 7.0 : (this.want > 0.02 ? -40.0 : -4.0)), 0, 1);
    this.coasting = this.plain ? 0 : this.overrun || this.fuelCut > 0 ? this.coasting + DT : 0;
    if (this.catchT > 0) this.catchT -= DT;
    this.spark = this.ignition && !this.cutSpark && !this.limiting && this.catchT <= 0;

    if (this.starter > 0) { this.starter -= DT; this.kickT += DT; if (r > spec.idle * 0.7) this.starter = 0; }
    else if (this.ignition && !this.holdRpm && r < spec.idle * 0.35) {
      if (this.stallMode && !this.automatic) this.ignition = false;
      else this.starter = 2.0;
    }

    if (spec.blown === "Turbo") {
      const drive = clampd(this.exFlow / this.exFlowRef, 0, 1.6);
      const target = Math.min(1.0, Math.pow(drive, 0.8) * (0.25 + 0.75 * this.thr));
      const tau = (target > this.turbo ? 0.55 : 0.85) * spec.spool;
      this.turbo += (target - this.turbo) * DT / tau;
      this.boost = spec.boostBar * 1e5 * this.turbo * this.turbo;
      if (this.lastThr - this.thrLP > 0.35 && this.boost > 0.22e5 && this.bovT <= 0 && spec.bov !== "None") {
        this.bovT = spec.bov === "BlowOff" ? 0.55 : 0.95;
        this.bovAmp = clampd(this.boost / (spec.boostBar * 1e5), 0, 1); this.bovPhase = 0;
        if (spec.bov === "BlowOff") this.turbo *= 0.8;
      }
      this.lastThr += (this.thrLP - this.lastThr) * DT * 9;
    } else if (spec.blown === "Roots") {
      this.boost = spec.boostBar * 1e5 * smooth01(this.thr * 1.3) * clampd(r / red * 1.8, 0, 1);
    }
    const load = clampd(this.exFlow / this.exFlowRef, 0, 1);
    this.heat += (load - this.heat) * DT * 1.2;
  }

  armCombustion(c) {
    const spec = this.spec, rng = this.rng;
    const n = clampd(this.rpm() / spec.redline, 0, 1);
    const fresh = clampd(c.mf / Math.max(c.m, 1e-9), 0, 1), residual = 1 - fresh;
    const fuelMix = 2.55e6;
    let eff = 1, late = 0;
    c.burning = false;

    if (spec.diesel) {
      if (!this.ignition || this.limiting || this.catchT > 0 || !c.fires) return;
      const full = c.mf * 1.75e6;
      c.Q = full * Math.min(1.0, this.thr) * (1 + spec.burnVar * rng.gauss()) * c.trim;
      if (this.rpm() > spec.redline * 0.97) c.Q *= clampd((spec.redline * 1.03 - this.rpm()) / (spec.redline * 0.06), 0, 1);
      c.burnStart = -9 - 7 * n; c.burnDur = 62;
      c.burning = c.Q > 0; c.xb = 0;
      c.mf *= 1 - 0.9 * clampd(c.Q / Math.max(full, 1e-9), 0, 1);
      return;
    }
    const dil = clampd((residual - 0.16) / 0.40, 0, 1);
    const steady = 1 - 0.65 * clampd(this.pPlenum / PATM, 0, 1), luck = clampd(rng.gauss(), -2.5, 2.5), least = this.plain ? 0 : 1 - this.loose;
    const vary = spec.kind === "Rotary" ? 0 : 0.14 * least;
    eff = 1 - 0.45 * dil + (Math.max(vary, spec.burnVar * steady * 1.4) + 0.16 * dil + 0.10 * this.cold) * luck;
    let cough = false;
    const fire = this.spark && !(rng.uni() < (dil - 0.62) * 0.9) && !(rng.uni() < this.tcCut * 0.5)
                && !(cough = this.startT >= 0 && rng.uni() < 0.55 * (1 - this.catching) + 0.05 * this.cold);

    if (fire && this.fuelCut > 0) {
      const crackle = spec.crackle * Math.max(0.0, 1 - this.coasting);
      if (rng.uni() < crackle * 0.45 * this.fuelCut) { late = 48 + 25 * rng.uni(); eff *= 0.95; }
      else if (rng.uni() < this.fuelCut) { this.banks[c.s.bank].fuel += c.mf * crackle * 0.6; return; }
    }
    if (!fire || !c.fires) {
      if (this.startT < 0 || (this.startT > 0 && this.thrLP > 0.05 && !cough)) this.banks[c.s.bank].fuel += c.mf * (0.25 + spec.crackle);
      return;
    }
    c.Q = c.mf * fuelMix * clampd(eff, 0.1, 1.25) * c.trim * this.idleSpark;
    let adv = 9 + 17 * n + 6 * (1 - clampd(this.pPlenum / PATM, 0, 1)) - 6 * dil;
    if (spec.boostBar > 0) adv -= 5 * this.boost / (spec.boostBar * 1e5);
    c.burnStart = -adv + late - 7 * least * luck;
    c.burnDur = spec.burnDur * (1 + 0.55 * dil) * (1 + 0.08 * steady * rng.gauss());
    c.burning = true; c.xb = 0;
    c.mf *= 0.02;
  }

  burnHeat(c, ph) {
    if (!c.burning || ph < c.burnStart) return 0;
    const u = (ph - c.burnStart) / c.burnDur;
    let x;
    if (u >= 1) { x = 1; c.burning = false; }
    else {
      x = 1 - Math.exp(-6 * u * u * u);
      if (this.spec.diesel) {
        const p = clampd(u / 0.085, 0, 1);
        const share = 0.34 - 0.20 * this.thr;
        x = share * p * p * (3 - 2 * p) + (1 - share) * (1 - Math.exp(-4.6 * u));
      }
    }
    const dq = c.Q * Math.max(0.0, x - c.xb);
    c.xb = Math.max(c.xb, x);
    return dq;
  }

  compress(c, Vn, ph, dTheta, under) {
    const P0 = c.P, r = (Vn - c.V) / Vn;
    c.P *= 1 - GAM * r + 0.5 * GAM * (GAM - 1) * r * r;
    let dq = this.burnHeat(c, ph);
    c.T = c.P * Vn / (c.m * RGAS);
    const hA = 1500 * this.pistonA * (0.25 + c.P * 4e-7) * (0.4 + this.omega * 2.2e-3);
    dq -= hA * (c.T - 460) * DT * 2.2;
    c.P += (GAM - 1) * dq / Vn;
    if (c.P < 3000) c.P = 3000;
    if (dTheta > 1e-7) this._torque += (0.5 * (P0 + c.P) - under) * (Vn - c.V) / dTheta;
    this._knock += c.P - P0;
    c.V = Vn;
  }

  exhaustFlow(c, A) {
    const h = this.headers[c.header];
    if (A <= 1e-9) { c.Ux = 0; return; }
    const Pp = PATM + 2 * h.pipe.outB + h.pipe.Z * (h.Ulast - c.Ux);
    const md = valveFlow(c.P, c.T, c.V, Pp, 850, h.pipe.Z, A);
    let Up = _U.v;
    this.moveMass(c, md, 850, 0);
    Up *= (1 + 0.04 * this.rush * this.spec.exNoise * this.rng.bi());
    c.Ux = Up; h.U += Up;
    this.exFlow += Math.max(0.0, md) * DT * 6;
  }

  moveMass(c, md, Tin, fresh) {
    const dm = md * DT;
    if (dm >= 0) {
      const f = Math.min(0.5, dm / c.m);
      c.P -= GAM * RGAS * c.T * dm / c.V;
      const lost = this.spec.kind === "TwoStroke" ? 0.3 : 1.0;
      c.m *= 1 - f; c.mf = Math.min(c.mf * (1 - f * lost), c.m * 0.97);
    } else {
      c.P -= GAM * RGAS * Tin * dm / c.V;
      c.m -= dm; c.mf -= dm * fresh;
    }
    c.P = Math.max(c.P, 3000.0);
    c.T = c.P * c.V / (c.m * RGAS);
  }

  stepFourStroke(c, dTheta) {
    const spec = this.spec;
    this._torque = 0; this._knock = 0; this._runner = 0;
    let sh = this.thetaDeg - c.s.fireDeg;
    if (sh < 0) sh += this.cycle;
    const a = sh * this.norm;
    const ph = a > 360 ? a - 720 : a;
    if (c.lastPh < -75 && ph >= -75) this.armCombustion(c);
    if (spec.pumpInjector && this.running > 0 && !this.muteExtras) {
      if (c.lastPh < -14 && ph >= -14)
        this.cam += this.running * c.trim * (0.8 + 0.3 * this.camNoise.bi());
      if (c.lastPh < 8 && ph >= 8 && c.Q > 0 && c.burning)
        this.seat += this.running * (0.6 + 0.8 * this.thr) * (1 + 0.25 * this.camNoise.bi());
    }
    this.valveTicks(c, a);
    c.lastPh = ph;

    this.compress(c, this.volume(a), ph, dTheta, PATM);
    this.exhaustFlow(c, this.Aex * this.opening(a, spec.evo, spec.evc));

    c.runner.arrive(1.0);
    let Up = 0;
    const Aiv = this.Ain * this.opening(a, spec.ivo, spec.ivc);
    if (Aiv > 1e-9) {
      const Pp = PATM + 2 * c.runner.outB;
      const md = valveFlow(c.P, c.T, c.V, Pp, 315, c.runner.Z, Aiv);
      Up = _U.v;
      this.intakeMass(c, md);
    }
    this.finishRunner(c, Up);
  }

  intakeMass(c, md) {
    if (md >= 0) { c.back += md * DT * (1 - c.mf / c.m); this.moveMass(c, md, 315, 1); }
    else {
      const burnt = Math.min(c.back, -md * DT);
      c.back -= burnt;
      this.moveMass(c, md, 315 + 250 * burnt / Math.max(1e-12, -md * DT), 1 - burnt / Math.max(1e-12, -md * DT));
    }
  }
  finishRunner(c, Up) {
    const plen = this.pPlenum - PATM;
    const inF = c.runner.outB + c.runner.Z * Up;
    const inB = plen - c.runner.outF;
    this._runner += (c.runner.outF - inB) * c.runner.Y;
    c.runner.send(inF, inB);
  }

  stepTwoStroke(c, dTheta) {
    const spec = this.spec;
    this._torque = 0; this._knock = 0; this._runner = 0;
    let a = this.thetaDeg - c.s.fireDeg;
    if (a < 0) a += 360;
    const ph = a > 180 ? a - 360 : a;
    if (c.lastPh < -75 && ph >= -75) this.armCombustion(c);
    c.lastPh = ph;

    const Vn = this.volume(a);
    const Vcc = 2.5 * this.Vd - (Vn - this.Vc), VccOld = 2.5 * this.Vd - (c.V - this.Vc);
    c.Pcc *= Math.pow(VccOld / Vcc, 1.35);
    this.compress(c, Vn, ph, dTheta, c.Pcc);
    this.exhaustFlow(c, this.Aex * 2.3 * this.opening(a, spec.evo, 360 - spec.evo));

    const At = this.Ain * 1.9 * this.opening(a, spec.ivo, 360 - spec.ivo);
    if (At > 1e-9) {
      const md = valveFlow(c.P, c.T, c.V, c.Pcc, 330, GAM * c.Pcc * DT / Vcc, At);
      this.intakeMass(c, md);
      c.Pcc += GAM * RGAS * 330 * md * DT / Vcc;
    }
    c.runner.arrive(1.0);
    let Up = 0;
    const Pp = PATM + 2 * c.runner.outB;
    if (Pp > c.Pcc) {
      const md = valveFlow(c.Pcc, 330, Vcc, Pp, 305, c.runner.Z, this.Ain * 1.1);
      Up = _U.v;
      c.Pcc -= GAM * RGAS * 305 * md * DT / Vcc;
    }
    this.finishRunner(c, Up);
  }

  stepIntake(runnerFlow) {
    const spec = this.spec;
    this.duct.arrive(1.0);
    const open = spec.diesel ? 1.0 : Math.min(1.0, 0.0004 + this.idleAir + Math.pow(this.thr, 1.7));
    const md = valveFlow(this.pPlenum, 320, this.Vpl, PATM + this.boost + 2 * this.duct.outB, 310, this.duct.Z, this.Athr * open);
    const Ud = _U.v;
    const Pup = md >= 0 ? this.pPlenum : PATM + this.boost + 2 * this.duct.outB;
    this.pPlenum += 1.4 * DT / this.Vpl * (runnerFlow * this.pPlenum - md / Math.max(1e-3, Pup) * RGAS * 312 * Pup);
    if (this.omega < 5) this.pPlenum += (PATM - this.pPlenum) * DT * 3;
    this.pPlenum = clampd(this.pPlenum, 0.12 * PATM, 6 * PATM);
    this.throttleFlow += 0.02 * (-md - this.throttleFlow);

    this.inNoise.a = this.inDull + (this.inBright - this.inDull) * this.rush;
    const hiss = this.inNoise.lp(this.rng.bi()) * Math.abs(Ud) * this.duct.Z * 0.05 * this.rush * spec.intakeHiss;
    const back = -this.ductTip.lp(this.duct.outF) * 0.96;
    const inside = this.muteExtras || this.plain ? 0 : this.ease * (1 - this.loose);
    this._in = this.duct.outF + back + hiss * (1 - inside);
    this.duct.send(this.duct.outB + this.duct.Z * Ud + hiss * inside, back);
  }

  stepExhaust() {
    const spec = this.spec;
    let exL = 0, exR = 0;
    this.exFlow -= this.exFlow * DT * 6;
    this.fresh = this.plain || spec.diesel ? 0 : this.starter > 0 || this.catchT > 0 ? 1 : Math.max(0.0, this.fresh - DT / 1.5);
    const pull = clampd(this.exFlow / this.rushRef, 0, 1), load = this.inCabin || this.plain ? 1 : Math.max(pull, this.fresh);
    if (!this.plain) this.loose += (spec.bare * clampd(2 * pull - 1, 0, 1) - this.loose) * DT / 0.4;
    this.ease = this.plain ? 0 : !spec.diesel ? 1 - this.fresh : this.inCabin ? 0 : clampd(this.vel / 5, 0, 1) * clampd(2 - 2 * load, 0, 1);
    this.warm = this.plain ? 1 : this.starter > 0 || this.catchT > 0 ? 0 : Math.min(1.0, this.warm + DT / 2);
    const least = 0.20 + 0.24 * this.warm;
    this.calm += (least + (1 - least) * load * load - this.calm) * DT / 0.15;
    this.rush = load + this.ease * (this.calm - load);
    if (spec.pumpInjector && !this.muteExtras) this.rush += this.running * (0.09 + 0.59 * pull - this.rush);
    this.air += ((this.catchT > 0 ? 0.3 : 1) - this.air) * DT * 20;
    this.rush *= this.air;
    const bright = this.exDull + (this.exBright - this.exDull) * this.rush;
    const held = (0.12 - 0.064 * this.ease) * (1 - load), burble = 1 + this.ease * (1 - load) * (1 - load);
    const banks = this.banks, headers = this.headers;
    for (const b of banks) {
      const p0 = b.pipes[0];
      let num = p0.Y * p0.outB, den = p0.Y;
      for (const h of b.heads) { num += headers[h].pipe.Y * headers[h].pipe.outF; den += headers[h].pipe.Y; }
      b.pj = (2 * num + this.afterfire(b)) / den;
    }
    const np = banks[0].pipes.length;
    for (const b of banks) for (const h of b.heads) {
      const H = headers[h];
      H.pipe.send(H.pipe.outB + H.pipe.Z * H.U, b.pj - H.pipe.outF);
      H.Ulast = H.U;
    }
    for (const b of banks) b.fIn = b.pj - b.pipes[0].outB;

    for (let k = 0; k < np; ++k) {
      if (k + 1 < np) {
        let avg = 0;
        for (const b of banks) {
          const p = b.pipes[k], q = b.pipes[k + 1];
          b.pj = 2 * (p.Y * p.outF + q.Y * q.outB) / (p.Y + q.Y);
          avg += b.pj;
        }
        avg /= banks.length;
        const mix = k === spec.crossAfter ? spec.crossMix : 0;
        for (const b of banks) {
          const p = b.pipes[k], q = b.pipes[k + 1];
          const pj = b.pj + mix * (avg - b.pj);
          const nextIn = pj - q.outB;
          p.send(b.fIn, pj - p.outF);
          b.fIn = nextIn;
        }
      } else {
        for (const b of banks) {
          const p = b.pipes[k];
          const low = b.tip.lp(p.outF), back = -low * 0.88;
          let rad = (p.outF - low) * burble + (0.12 - held) * low;
          const flow = Math.abs(p.outF - back);
          b.flow += (flow - b.flow) * DT * 6;
          const gust = 0.8 * this.ease * (1 - load), puff = 1 - gust + gust * Math.min(flow / (b.flow + 1e-9), 4.0);
          b.n1.a = bright;
          let nz = b.n1.lp(this.rng.bi()); nz -= b.n2.lp(nz);
          nz *= flow * puff * 0.022 * this.rush * spec.exNoise;
          const inside = this.muteExtras || this.plain ? 0 : this.ease * (1 - this.loose);
          rad += nz * (1 - inside); b.fIn += nz * inside / burble;
          p.send(b.fIn, back);
          rad = b.air.lp(rad);
          exL += rad * b.panL; exR += rad * b.panR;
        }
      }
    }
    this._exL = exL; this._exR = exR;
  }

  afterfire(b) {
    const spec = this.spec;
    b.fuel -= b.fuel * DT * (1.6 + 40 * spec.catalyst);
    if (b.popEnv < 0.02) {
      const unit = this.Vd * 1.2;
      const f = b.fuel / unit;
      if (f > 0.15 && this.heat > 0.12 && this.rng.uni() < DT * Math.min(f, 6.0) * 7.0 * (0.15 + spec.crackle)) {
        b.popAmp = Math.min(f, 4.0) * (0.25 + this.rng.uni()) * unit * 55000;
        b.popEnv = b.popTail = 1; b.popRise = 0; b.popTau = 0.0010 + 0.0022 * this.rng.uni();
        b.fuel *= 0.35;
      }
    }
    if (b.popTail <= 1e-4) return 0;
    b.popEnv -= b.popEnv * DT / b.popTau;
    b.popTail -= b.popTail * DT / (b.popTau * 4);
    b.popRise += (1 - b.popRise) * DT / 0.00012;
    const swell = (b.popEnv - 0.25 * b.popTail) * b.popRise;
    return clampd(b.popAmp * 1.25 * swell, -0.25, 0.60) * (1 + 0.5 * this.rng.bi()) * (0.25 + 0.75 * this.warm) * (this.plain || spec.kind === "Rotary" ? 1 : clampd(this.rpm() / spec.idle - 1, 0.3, 1));
  }

  flapSound() {
    const n = clampd(this.rpm() / this.spec.redline, 0, 1);
    this.tank += DT * (this.thr > 0.05 ? (0.25 - this.tank) / 3.0 : (1 - this.tank) / 1.2);
    if (this.leak > 0) this.leak -= DT; else if (this.thr < 0.05 && this.rng.uni() < DT * 0.35) this.leak = 0.05 + 0.15 * this.rng.uni();
    const to = Math.sqrt(this.thr) * (1.3 + 1.7 * this.tank) * (this.spark ? 1 : 0.3) + (this.leak > 0 ? 1.25 : 0);
    this.push += (to - this.push) * DT / (to > this.push ? 0.02 : 0.25);

    const tune = (50 + 45 * n) * (0.45 + 0.35 * Math.min(this.push, 3.0)) * Math.exp(30 * this.sway.lp(this.rng.bi()));
    const w = 2 * PI * tune, open = 0.1 * Math.tanh(25 * Math.max(0.0, this.flapX)), flow = open * Math.sqrt(this.gut);
    this.gut = Math.max(0.0, this.gut + DT * (90 * (this.push - this.gut) - 3500 * flow));
    const shut = this.flapX < 0;
    this.flapV += DT * (w * w * (this.gut - this.grip - this.flapX * (shut ? 4 : 1)) - w * (shut ? 1.6 : 0.25) * this.flapV);
    this.flapX += DT * this.flapV;
    if (!shut && this.flapX < 0) this.grip = 1 + 0.22 * this.rng.uni() * (this.rng.uni() < 0.12 * (1.6 - this.tank) ? 2 : 1);

    const jet = flow * (1 + 0.10 * this.wet.lp(this.rng.bi()));
    const y = this.soft.lp((jet - this.flowWas) * SR / 2000); this.flowWas = jet;
    return y + 0.7 * this.cheeks.run(y);
  }

  ratio(g) {
    const spec = this.spec;
    if (g <= 0) return 0;
    if (spec.gears === 1) return this.gTop;
    const u = (spec.gears - g) / (spec.gears - 1);
    return this.gTop * Math.pow(spec.spread, Math.pow(u, 1.12));
  }
  stepCrank(gasTorque) {
    const spec = this.spec;
    const n = this.omega * 60 / (2 * PI) / spec.redline;
    const vol = spec.litres * 1e-3 * (spec.kind === "Rotary" ? 2 : 1);
    const fmep = (0.55 + 0.45 * n + 0.75 * n * n) * 1e5 * spec.friction;
    const strokes = spec.kind === "TwoStroke" ? 2 * PI : 4 * PI;
    let T = gasTorque;
    const drag = fmep * vol / strokes;
    let dr = drag;
    if (spec.blown === "Roots") dr += 0.10 * this.boost * vol / strokes * 4;
    T -= this.omega > 0.5 ? dr : dr * this.omega * 2;

    if (this.cranking()) T += Math.max(0.0, this.starterFree() - this.omega) * this.peakTorque * (0.09 - 0.022 * this.cold) / this.motor.turn;
    this.torqueLP += (T - this.torqueLP) * DT * 14;
    this.showT += (T - this.showT) * DT * 5;

    let load = 0;
    if (spec.propeller) {
      const wr = spec.redline * 0.97 * 2 * PI / 60;
      load = this.peakTorque * 0.92 * (this.omega / wr) * (this.omega / wr);
    } else {
      load = this.clutchTorque();
      this.stepCar(load * this.ratio(this.gear) * 0.94);
    }
    if (!this.holdRpm) this.omega = Math.max(0.0, this.omega + (T - load) / spec.inertia * DT);
  }

  clutchTorque() {
    const spec = this.spec;
    if (this.gear === 0) { this.twist = this.shaftT = 0; this.locked = false; return 0; }
    const idleW = spec.idle * 2 * PI / 60, redW = spec.redline * 2 * PI / 60;
    const wg = this.wheel * this.ratio(this.gear), d = this.omega - wg;
    let engage = this.bite * (1 - smooth01(this.clutchPedal * 1.15));
    if (this.locked && !this.shifting && (wg < idleW * 0.90 || (this.pedal < 0.03 && wg < idleW * 1.12))) this.locked = false;
    if (!this.locked) {
      if (this.automatic || !this.stallMode || this.launchAssist > 0) {
        const lift = Math.pow(this.pedal, 1.3);
        const bitePoint = idleW * 1.42 * (1 - lift) + (idleW + 0.34 * (redW - idleW)) * lift;
        engage *= this.launchHold ? 0 : smooth01((this.omega - 0.82 * bitePoint) / (0.55 * bitePoint));
      } else if (this.launchHold) engage = 0;
      if (Math.abs(d) < 0.012 * redW && wg > idleW * 1.15 && this.bite > 0.9 && this.clutchPedal < 0.1) this.locked = true;
    }
    const cap = this.peakTorque * 2.3 * engage * Math.sqrt(engage);
    if (cap < 1e-6) { this.twist = this.shaftT = 0; return 0; }
    const wn = 2 * PI * (3.6 + 0.9 * this.gear), K = spec.inertia * wn * wn, C = 2 * 0.24 * spec.inertia * wn;
    this.twist += d * DT;
    let Ts = K * this.twist + C * d;
    if (Math.abs(Ts) > cap) { Ts = Ts > 0 ? cap : -cap; this.twist = (Ts - C * d) / K; }
    this.shaftT = Ts;
    return Ts;
  }

  stepCar(drive) {
    const spec = this.spec;
    const m = spec.mass, mw = m * 0.05;
    this.slip = (this.wheel - this.vel) / Math.max(1.5, Math.max(this.wheel, this.vel));
    this.tyreF = m * 9.81 * spec.grip * Math.sin(1.5 * Math.atan(8.5 * this.slip));
    const stop = this.brake * Math.min(9.0, spec.grip * 10.5) * m;
    const top = spec.vmax / 3.6, dragK = this.peakTorque * 0.85 * this.gTop / (top * top);
    const before = this.vel;
    this.wheel += DT / mw * (drive - this.tyreF - 0.35 * stop * clampd(this.wheel * 8, 0, 1));
    this.vel += DT / m * (this.tyreF - 0.65 * stop * clampd(this.vel * 8, 0, 1) - 0.12 * m * clampd(this.vel * 4, 0, 1) - dragK * this.vel * this.vel);
    if (this.wheel < 0) this.wheel = 0;
    if (this.vel < 0) this.vel = 0;
    this.accel += ((this.vel - before) / DT - this.accel) * DT * 12;
  }

  valveTicks(c, a) {
    const spec = this.spec;
    const prev = c.lastPh < 0 ? c.lastPh + 720 : c.lastPh;
    if (spec.kind !== "FourStroke") return;
    const n = 0.25 + this.rpm() / spec.redline, loud = spec.diesel || spec.propeller || this.plain ? n * n : n * (1 + 0.2 * n);
    if (prev < spec.ivc && a >= spec.ivc) this.tick += loud * (0.7 + 0.5 * this.rng.uni());
    if (prev < spec.evc && a >= spec.evc && prev > 90) this.tick += loud * (0.5 + 0.5 * this.rng.uni());
  }

  stepMechanical(knock) {
    const spec = this.spec;
    const k = this.knockHp.hp(knock) * 2.2e-4;
    this.clunk -= this.clunk * DT * 420;
    let low = 1, knocks = k, ring = 0;
    if (spec.diesel && !this.plain) {
      const top = 0.7 * spec.redline;
      low = 1 + (Math.max(1.0, top / Math.max(this.rpm(), 0.9 * spec.idle)) - 1) * (1 - this.ease * (0.2 + 0.8 * this.thrLP));
      const f = this.inCabin ? 0 : clampd((low - 1) / (top / spec.idle - 1), 0, 1);
      knocks *= 1 + 3 * f;
      this.ringing = Math.max(this.ringing * (1 - DT / 0.014), Math.abs(k));
      ring = this.ringLp2.lp(this.ringLp1.lp(this.rng.bi())) * this.ringing * 3 * f * (1 + 3 * f) * low;
    }
    const ex = (knocks + this.tickLp.lp(this.tick * (0.6 + this.rng.bi())) * 2.0) * low + this.clunk * (0.7 + 0.6 * this.rng.bi());
    this.tick -= this.tick * DT * 2600;
    const y = ring + this.res[0].run(ex) * 1.2 + this.res[1].run(ex) + this.res[2].run(ex) * 0.8;
    let mech = this.mechLp.lp(y) * this.gMech * spec.mechLevel;
    if (this.muteExtras) return mech;
    if (spec.pumpInjector) {
      this.cam -= this.cam * DT / 0.007;
      this.seat -= this.seat * DT / 0.0016;
      const rattle = this.head.run(this.camNoise.bi() * this.cam);
      const tap = this.needle.run(this.camNoise.bi() * this.seat);
      const speed = this.rpm() / spec.redline;
      mech *= 1 - this.running * (0.48 + 0.33 * this.turbo);
      mech += (0.30 + 1.65 * speed + 0.45 * this.turbo) * (2.5 * rattle + 1.16 * tap);
    }

    mech += this.starterSound();
    if (spec.gearWhine > 0 && this.gear > 0 && !spec.propeller) {
      this.phGear += this.wheel * this.gTop * (1.6 + 0.12 * this.gear) * 7.0 * DT;
      if (this.phGear > 2 * PI) this.phGear -= 2 * PI * Math.floor(this.phGear / (2 * PI));
      const l = 0.3 + clampd(Math.abs(this.shaftT) / this.peakTorque, 0, 1);
      mech += (Math.sin(this.phGear) + 0.4 * Math.sin(2 * this.phGear)) * spec.gearWhine * l * 0.05 * clampd(this.vel / 25, 0, 1);
    }
    return mech;
  }

  pickStarter() {
    const spec = this.spec;
    let m = { turn: 1, wait: 0.35, pitch: 1, lug: 0.6, kick: false, teeth: 130, tone: 0.4 };
    const each = spec.litres / spec.cyl.length;
    if (spec.flap) m.wait = 0;
    else if (spec.propeller) m = { turn: 0.42, wait: 1.00, pitch: 1.15, lug: 0.6, kick: false, teeth: 130, tone: 0.4 };
    else if (spec.diesel && spec.litres > 6) m = { turn: 0.72, wait: 0.55, pitch: 1.20, lug: 0.3, kick: false, teeth: 130, tone: 0.4 };
    else if (spec.kind === "TwoStroke") m = { turn: 1.70, wait: 0.00, pitch: 0.60, lug: 0.6, kick: true, teeth: 130, tone: 0.4 };
    else {
      if (spec.mass < 450) { m.turn = 1.20; m.wait = 0.05; m.pitch = 1.20; }
      m.turn *= clampd(1 - 0.022 * (spec.compression - 10) - 0.25 * (each - 0.55), 0.78, 1.15);
    }
    m.teeth = clampd(110 + 9.5 * spec.litres, 110, 176);
    m.pitch = clampd(m.pitch * Math.pow(3 / spec.litres, 0.30) * Math.sqrt(spec.block[0] / 850)
                     * clampd(Math.pow(0.05 * spec.litres / spec.inertia, 0.35), 0.8, 1.25), 0.60, 1.75);
    m.tone = clampd(2.4 / (each * spec.compression), 0.2, 0.9);
    return m;
  }
  cranking() { return this.starter > 0 && (!this.motor.kick || (this.kickT % KICK) < 0.28); }
  starterSound() {
    const motor = this.motor;
    const on = this.cranking() && !this.spec.flap;
    if (on && this.grind < 1e-3) { this.thud = 1; this.pullAvg = 45 * motor.turn; }
    this.grind += ((on ? 1 : 0) - this.grind) * DT * (on ? 40 : 25);
    if (this.grind < 1e-3) return 0;
    const pull = Math.max(0.0, this.starterFree() - this.omega);
    this.pullAvg += (pull - this.pullAvg) * DT * 5;
    const wobble = 1 + 0.22 * Math.cos(this.thetaDeg * PI / 180);
    const strain = clampd(1 - motor.lug + motor.lug * pull / (this.pullAvg + 0.3), 0.3, 1.6) * wobble;
    this.phTooth += this.omega * motor.teeth / (2 * PI) * DT;
    if (this.phTooth >= 1) { this.phTooth -= 1; this.tooth = 0.45 + 0.8 * this.grit.uni(); }
    this.tooth -= this.tooth * DT * 1100;
    this.thud -= this.thud * DT * 45;
    const x = this.cogLp.lp((this.tooth * (motor.tone + this.grit.bi()) + 0.55 * this.grit.bi()) * strain + 0.15 * this.thud * this.grit.bi());
    const y = this.cog[0].run(x) + this.cog[1].run(x) * 0.9 + this.cog[2].run(x) * 0.7;
    return this.grind * 0.46 * y;
  }
  starterFree() { return this.motor.turn * (33.75 - 10.5 * this.cold); }
  roadSound() {
    const spec = this.spec;
    if (this.muteExtras || spec.propeller) return 0;
    const n = this.rng.bi(), sp = this.vel / 40;
    let y = this.roadLp.lp(n) * (0.6 + 2.4 * this.loose) * Math.min(1.5, sp) + this.windHp.hp(this.windLp.lp(n)) * (0.2 + 0.75 * this.loose) * sp * sp;
    const over = clampd((Math.abs(this.slip) - 0.16) * 4, 0, 1) * clampd(Math.abs(this.wheel - this.vel) / 2.0, 0, 1);
    this.sqEnv += (over - this.sqEnv) * DT * (over > this.sqEnv ? 25 : 12);
    if (this.sqEnv > 0.002) y += this.sqEnv * ((this.sq1.run(n) * 17.0 + this.sq2.run(n) * 9.0) * spec.squeal + this.scrubLp.lp(n) * 1.3);
    return y;
  }

  blowerSound() {
    const spec = this.spec;
    if (this.muteExtras || spec.blown === "None") return 0;
    this.wob += 0.0006 * (this.rng.bi() - this.wob);
    let y = 0;
    if (spec.blown === "Turbo") {
      const rps = (250 + 2150 * this.turbo) / Math.sqrt(spec.spool);
      this.phTurbo += rps * (1 + 0.05 * this.wob) * DT; this.phTurbo -= Math.floor(this.phTurbo);
      const lvl = Math.pow(this.turbo, 1.6) * (0.35 + 0.65 * this.thr);
      y += (Math.sin(2 * PI * this.phTurbo) * 0.55 + 0.30 * Math.sin(4 * PI * this.phTurbo)) * lvl * 0.075 * spec.whistle;
      y += this.whLp.lp(this.rng.bi()) * lvl * this.turbo * 0.045 * spec.whistle * spec.turboHiss;
      if (this.bovT > 0) {
        this.bovT -= DT;
        let nz = this.bovLp.lp(this.rng.bi()); nz = this.bovHp.hp(nz);
        if (spec.bov === "BlowOff") {
          const t = 0.55 - this.bovT;
          y += nz * this.bovAmp * Math.exp(-t * 8.5) * (1 - Math.exp(-t * 220)) * 0.95;
        } else {
          const t = 0.95 - this.bovT;
          this.bovPhase += (27 - 15 * t) * DT; this.bovPhase -= Math.floor(this.bovPhase);
          const chop = Math.exp(-this.bovPhase * 5.5) * (1 - Math.exp(-this.bovPhase * 60));
          y += nz * this.bovAmp * chop * Math.exp(-t * 2.6) * 1.5;
          y += Math.sin(2 * PI * this.phTurbo * 0.5) * chop * this.bovAmp * Math.exp(-t * 3) * 0.10;
        }
      }
    } else {
      this.phBlower += this.omega / (2 * PI) * 2.15 * 6 * (1 + 0.004 * this.wob) * DT; this.phBlower -= Math.floor(this.phBlower);
      const p = 2 * PI * this.phBlower;
      const lvl = (0.10 + 0.9 * this.boost / (spec.boostBar * 1e5)) * clampd(this.rpm() / spec.redline * 1.5, 0, 1);
      y += (Math.sin(p) + 0.55 * Math.sin(2 * p + 0.7) + 0.32 * Math.sin(3 * p + 1.9) + 0.15 * Math.sin(4 * p)) * lvl * 0.13 * spec.whistle;
    }
    return y;
  }
  propSound() {
    const spec = this.spec;
    if (this.muteExtras) return 0;
    const n = this.rpm() / spec.redline;
    this.phProp += this.omega / (2 * PI) * spec.propGear * spec.propBlades * DT;
    if (this.phProp >= 1) { this.phProp -= Math.floor(this.phProp); this.wob = 0.18 * this.rng.bi(); }
    const w = 0.11 - 0.05 * clampd(n, 0, 1);
    const x = (this.phProp - 0.5) / w, bump = -x * Math.exp(-0.5 * x * x);
    const swish = this.propHp.hp(this.propLp.lp(this.rng.bi())) * (0.35 + 1.4 * Math.exp(-0.5 * x * x));
    return (bump * (1 + this.wob) + swish * 1.6) * Math.pow(clampd(n, 0, 1.1), 2.1) * spec.propLevel * 1.3;
  }
}

// ---------------------------------------------------------------- microphones, space and mastering
class Studio {
  constructor() {
    this.mic = 0;
    this.volume = 0.8;
    this.levelControl = 1.0;
    this.TAPS = 47;
    this.fdn = [new Delay(), new Delay(), new Delay(), new Delay()];
    this.fl = [0, 0, 0, 0];
    this.fdLp = [new OnePole(), new OnePole(), new OnePole(), new OnePole()];
    this.ground = [new Delay(), new Delay()];
    this.dcOut = [new OnePole(), new OnePole()];
    this.boom = [new Biquad(), new Biquad()]; this.wall = [new Biquad(), new Biquad()]; this.exLp = [new Biquad(), new Biquad()];
    this.inLp = new Biquad(); this.meLp = new Biquad();
    this.fir = new Float64Array(47);
    this.hist = [new Float64Array(47), new Float64Array(47), new Float64Array(47), new Float64Array(47), new Float64Array(47)];
    this.pos = 0;
    this.env = 0.0; this.gain = 0.3;
    const len = [0.0297, 0.0371, 0.0411, 0.0437];
    for (let i = 0; i < 4; ++i) { this.fdn[i].init(len[i] * RATE); this.fl[i] = len[i] * RATE; this.fdLp[i].set(2600, RATE); }
    this.ground[0].init(400); this.ground[1].init(400);
    for (let c = 0; c < 2; ++c) {
      this.dcOut[c].set(30, RATE); this.boom[c].bandpass(95, 0.9, RATE); this.wall[c].lowpass(620, 0.6, RATE); this.exLp[c].lowpass(1500, 0.6, RATE);
    }
    this.inLp.lowpass(1500, 0.6, RATE); this.meLp.lowpass(1400, 0.6, RATE);
    let sum = 0;
    const TAPS = this.TAPS;
    for (let i = 0; i < TAPS; ++i) {
      const x = i - (TAPS - 1) / 2.0;
      let h = x === 0 ? 0.46 : Math.sin(PI * 0.46 * x) / (PI * x);
      h *= 0.42 - 0.5 * Math.cos(2 * PI * i / (TAPS - 1)) + 0.08 * Math.cos(4 * PI * i / (TAPS - 1));
      this.fir[i] = h; sum += h;
    }
    for (let i = 0; i < TAPS; ++i) this.fir[i] /= sum;
    this._s = new Float64Array(5);
    this._f = new Float64Array(4);
  }

  render(e, out, frames, fade0 = 1, fade1 = 1, outRate = RATE) {
    // outRate: the context sample rate. RATE (48 kHz) keeps the original path; other rates resample linearly.
    if (outRate !== RATE) return this.renderResampled(e, out, frames, fade0, fade1, outRate);
    const m = this.mic;
    const vol = this.volume, power = -0.55 * this.levelControl;
    e.inCabin = m === 2;
    const TAPS = this.TAPS, hist = this.hist, fir = this.fir, s = this._s;
    for (let n = 0; n < frames; ++n) {
      for (let k = 0; k < 2; ++k) {
        e.step();
        const p = this.pos;
        hist[0][p] = _sig.exL; hist[1][p] = _sig.exR; hist[2][p] = _sig.in; hist[3][p] = _sig.mech; hist[4][p] = e.road;
        this.pos = p + 1 === TAPS ? 0 : p + 1;
      }
      s[0] = s[1] = s[2] = s[3] = s[4] = 0;
      let j = this.pos;
      for (let i = 0; i < TAPS; ++i) {
        const h = fir[i];
        s[0] += h * hist[0][j]; s[1] += h * hist[1][j]; s[2] += h * hist[2][j]; s[3] += h * hist[3][j]; s[4] += h * hist[4][j];
        if (++j === TAPS) j = 0;
      }
      this.master(s, m, vol, power, fade0 + (fade1 - fade0) * n / frames, out, 2 * n);
    }
  }

  // Output at another sample rate: produce 48 kHz frames and linearly interpolate.
  renderResampled(e, out, frames, fade0, fade1, outRate) {
    const ratio = RATE / outRate;
    if (!this._rs) { this._rs = new Float32Array(2); this._prev = new Float32Array(2); this._frac = 0; this._have = false; }
    for (let n = 0; n < frames; ++n) {
      const f0 = fade0 + (fade1 - fade0) * n / frames, f1 = fade0 + (fade1 - fade0) * (n + 1) / frames;
      while (!this._have || this._frac >= 1) {
        this._prev[0] = this._rs[0]; this._prev[1] = this._rs[1];
        this.render(e, this._rs, 1, f0, f1);
        if (!this._have) { this._prev[0] = this._rs[0]; this._prev[1] = this._rs[1]; this._have = true; this._frac = 0; }
        else this._frac -= 1;
      }
      const t = this._frac;
      out[2 * n] = this._prev[0] + (this._rs[0] - this._prev[0]) * t;
      out[2 * n + 1] = this._prev[1] + (this._rs[1] - this._prev[1]) * t;
      this._frac += ratio;
    }
  }

  master(s, m, vol, power, fade, out, o) {
    let L, R, wet;
    if (m === 0)      { L = s[0] + 0.55 * s[2] + 0.8 * s[3]; R = s[1] + 0.55 * s[2] + 0.8 * s[3]; L += 0.6 * s[4]; R += 0.6 * s[4]; wet = 0.16; }
    else if (m === 1) { const x = 1.5 * s[2] + 2.6 * s[3] + 0.3 * s[4]; L = 0.45 * this.exLp[0].run(s[0]) + x; R = 0.45 * this.exLp[1].run(s[1]) + x; wet = 0.10; }
    else {
      const x = 1.2 * this.inLp.run(s[2]) + 1.2 * this.meLp.run(s[3]) + 0.10 * s[2] + 0.8 * s[4];
      L = this.wall[0].run(s[0]) * 0.85 + 0.05 * s[0] + x; R = this.wall[1].run(s[1]) * 0.85 + 0.05 * s[1] + x;
      L += 0.9 * this.boom[0].run(L); R += 0.9 * this.boom[1].run(R); wet = 0.05;
    }
    this.ground[0].write(L); this.ground[1].write(R);
    if (m === 0) { L += 0.30 * this.ground[0].read(173); R += 0.30 * this.ground[1].read(191); }
    const f = this._f;
    let sum = 0;
    for (let i = 0; i < 4; ++i) { f[i] = this.fdLp[i].lp(this.fdn[i].read(this.fl[i])) * 0.80; sum += f[i]; }
    for (let i = 0; i < 4; ++i) this.fdn[i].write((i & 1 ? R : L) * 0.5 + f[i] - 0.5 * sum);
    L += wet * (f[0] + f[2] - f[3]) * 1.4; R += wet * (f[1] + f[3] - f[2]) * 1.4;
    L = this.dcOut[0].hp(L); R = this.dcOut[1].hp(R);

    const pk = 0.5 * (L * L + R * R);
    this.env += (pk > this.env ? 0.0009 : 0.00010) * (pk - this.env);
    const lvl = Math.sqrt(this.env) + 1e-4;
    const g = Math.pow(lvl / 0.9, power) * 0.24;
    this.gain += 0.002 * (Math.min(g, 1.6) - this.gain);
    L *= this.gain * vol * fade * 1.15; R *= this.gain * vol * fade * 1.15;
    out[o] = Studio.limit(L);
    out[o + 1] = Studio.limit(R);
  }

  static limit(x) {
    const a = Math.abs(x);
    if (a <= 0.6) return x;
    const y = 0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38);
    return x < 0 ? -y : y;
  }
}

// ---------------------------------------------------------------- auto-driver (the demo / WAV render driver)
class AutoDriver {
  constructor() { this.tp = 0; this.phase = 0; this.top = 0; }
  reset() { this.tp = 0; this.phase = 0; this.top = 0; }
  drive(e, dt) {
    const tm = e.telemetry();
    const s = e.spec;
    this.tp += dt;
    let gas = 0, brk = 0;
    const next = () => { ++this.phase; this.tp = 0; };
    e.setClutch(0); e.setAutomatic(false); e.setStall(false);
    if (s.propeller) {
      switch (this.phase) {
        case 0: gas = 0;                              if (this.tp > 5)  next(); break;
        case 1: gas = 0.40 * smooth01(this.tp / 3);   if (this.tp > 5)  next(); break;
        case 2: gas = 0.40 * (1 - this.tp);           if (this.tp > 3)  next(); break;
        case 3: gas = smooth01(this.tp / 4);          if (this.tp > 10) next(); break;
        case 4: gas = 0.55;                           if (this.tp > 4)  next(); break;
        default: gas = 0;                             if (this.tp > 5) { this.phase = 0; this.tp = 0; } break;
      }
      e.setThrottle(gas); e.setBrake(0);
      return;
    }
    if (s.flap) {
      const act = [[0, 1.6], [0.7, 0.25], [0, 1.1], [1, 1.3], [0, 1.4], [0.45, 0.6], [0, 0.35], [0.5, 0.12], [0, 0.16],
                   [0.5, 0.12], [0, 0.16], [0.6, 0.2], [0, 1.6], [1, 3.6], [0, 1.0], [0.4, 0.9], [0, 1.5]];
      const steps = act.length;
      if (this.tp > act[this.phase % steps][1]) next();
      e.setThrottle(act[this.phase % steps][0]); e.setBrake(0);
      return;
    }
    const canShift = !tm.shifting && this.tp > 0.35;
    const last = Math.min(s.diesel ? 6 : 4, s.gears);
    switch (this.phase) {
      case 0: if (this.tp > 3.2) next(); break;
      case 1: gas = this.tp < 0.22 ? 0.40 : 0; if (this.tp > 1.3) next(); break;
      case 2: gas = this.tp < 0.34 ? 0.80 : 0; if (this.tp > 1.6) next(); break;
      case 3:
        if (this.top === 0 && (tm.limiter || this.tp > 3)) this.top = this.tp;
        gas = this.top === 0 || this.tp < this.top + 0.65 ? 1.0 : 0;
        if (this.top > 0 && this.tp > this.top + 2.3) { this.top = 0; next(); e.shift(+1); }
        break;
      case 4:
        gas = this.tp > 0.35 ? 1.0 : 0; brk = 1.0;
        if (this.tp > (tm.launch ? 1.5 : 0.55)) next();
        break;
      case 5:
        gas = 1.0;
        if (canShift && tm.gear > 0 && tm.rpm > s.redline * 0.975 && Math.abs(tm.slip) < 0.3) {
          if (tm.gear < last) { e.shift(+1); this.tp = 0.36 + 0.001 * tm.gear; } else next();
        }
        if (this.tp > 9) next();
        break;
      case 6: gas = 0; if (this.tp > 1.0) { next(); if (tm.gear < s.gears) e.shift(+1); } break;
      case 7: gas = 0.25; if (this.tp > 1.8) { next(); e.shift(-1); } break;
      case 8:
        gas = 1.0;
        if (this.tp > 1.9 || (this.tp > 0.5 && tm.rpm > s.redline * 0.985)) next();
        break;
      case 9:
        brk = 0.75;
        if (canShift && tm.gear > 1 && e.gearRpm(tm.gear - 1) < s.redline * 0.80) { e.shift(-1); this.tp = 0.01; }
        if (tm.kmh < 2) { e.neutral(); next(); }
        if (this.tp > 10) { e.neutral(); next(); }
        break;
      default: brk = 0.5; if (this.tp > 2.2) { this.phase = 1; this.tp = 0; } break;
    }
    e.setThrottle(gas); e.setBrake(brk);
  }
}

const ENGINES = makeEngines();

root.FiringOrder = { RATE, ENGINES, Engine, Studio, AutoDriver, makeEngines, signals: _sig };
})(typeof globalThis !== "undefined" ? globalThis : this);
