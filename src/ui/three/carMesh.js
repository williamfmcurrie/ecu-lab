/**
 * Sculpted Three.js car meshes. Each chassis is a lofted body with a separate cabin
 * glass volume, lights, wheels, brakes and the Type R / turbo hardware that tells
 * the Honda presets apart. No external models: everything is built here so the app
 * stays offline.
 *
 * Every station uses the SAME cross-section topology. Mixing a cabin ring with a
 * hood ring of a different point count twists the loft into the ribbed blob this
 * file used to draw.
 */

import * as THREE from 'three';

import { scene3d } from '../theme.js';

/**
 * @typedef {import('./chassis.js').ChassisSpec} ChassisSpec
 */

/**
 * @typedef {object} BuiltCar
 * @property {THREE.Group} group
 * @property {THREE.Group} body
 * @property {THREE.Object3D[]} spinners wheels that rotate with road speed
 * @property {THREE.Object3D[]} rollers dyno rollers, empty until a stage adds them
 * @property {THREE.Vector3} exhaust local exhaust tip, for flames
 * @property {number} wheelRadius
 * @property {number} drivenZ z of the driven axle
 */

/** Shared ring size. Changing this without changing `profile` breaks the loft. */
const RING = 16;

/**
 * @param {string} hex
 * @returns {THREE.Color}
 */
const col = (hex) => new THREE.Color(hex);

/**
 * PBR clearcoat paint. The clearcoat is what makes the body read as car paint rather
 * than a plastic toy under the studio env map.
 * @param {string} hex
 */
function paintMaterial(hex) {
  return new THREE.MeshPhysicalMaterial({
    color: col(hex),
    metalness: 0.45,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.15,
  });
}

function glassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: col(scene3d.glassDeep),
    metalness: 0.25,
    roughness: 0.08,
    transparent: true,
    opacity: 0.72,
    envMapIntensity: 1.8,
    side: THREE.DoubleSide,
  });
}

function rubberMaterial() {
  return new THREE.MeshStandardMaterial({
    color: col(scene3d.rubber), roughness: 0.92, metalness: 0.04,
  });
}

function metalMaterial(hex, roughness = 0.28) {
  return new THREE.MeshStandardMaterial({
    color: col(hex), roughness, metalness: 0.82, envMapIntensity: 1.1,
  });
}

/**
 * Closed cross-section, always {@link RING} points, clockwise from the floor centre.
 * Cabin points collapse onto the hood/deck when `cabin` is near 0, so a nose and a
 * greenhouse share one topology.
 *
 * @param {{halfW: number, sillY: number, beltY: number, roofY: number, cabin: number}} st
 * @returns {number[][]}
 */
function profile(st) {
  const hw = st.halfW;
  const cabin = Math.min(1, Math.max(0, st.cabin));
  const ch = hw * (0.62 + 0.28 * (1 - cabin));
  const roof = st.beltY + (st.roofY - st.beltY) * (0.18 + 0.82 * cabin);
  const shoulder = st.beltY + (roof - st.beltY) * 0.22;
  /** @type {number[][]} */
  const right = [
    [0, st.sillY],
    [hw * 0.55, st.sillY],
    [hw * 0.92, st.sillY + 0.03],
    [hw, st.sillY + (st.beltY - st.sillY) * 0.45],
    [hw * 0.98, st.beltY],
    [hw * 0.90 - (hw * 0.90 - ch) * cabin, shoulder],
    [ch * 0.92, st.beltY + (roof - st.beltY) * 0.55],
    [ch * 0.55, roof - 0.01],
    [0, roof],
  ];
  const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
  const ring = [...right, ...left];
  if (ring.length !== RING) {
    throw new Error(`car profile must have ${RING} points, got ${ring.length}`);
  }
  return ring;
}

/**
 * @param {{z: number, halfW: number, sillY: number, beltY: number, roofY: number, cabin: number}[]} stations
 * @param {THREE.Material} material
 */
function loft(stations, material) {
  const rings = stations.map(profile);
  const positions = [];
  const indices = [];
  for (let s = 0; s < stations.length; s++) {
    for (const [x, y] of rings[s]) positions.push(x, y, stations[s].z);
  }
  for (let s = 0; s < stations.length - 1; s++) {
    for (let i = 0; i < RING; i++) {
      const a = s * RING + i;
      const b = s * RING + ((i + 1) % RING);
      const c = (s + 1) * RING + i;
      const d = (s + 1) * RING + ((i + 1) % RING);
      indices.push(a, b, c, b, d, c);
    }
  }
  const cap = (stationIndex, flip) => {
    const st = stations[stationIndex];
    const center = positions.length / 3;
    positions.push(0, (st.sillY + st.roofY) * 0.5, st.z);
    for (let i = 0; i < RING; i++) {
      const a = stationIndex * RING + i;
      const b = stationIndex * RING + ((i + 1) % RING);
      if (flip) indices.push(center, a, b);
      else indices.push(center, b, a);
    }
  };
  cap(0, true);
  cap(stations.length - 1, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Key stations for each silhouette, nose at +Z.
 * @param {ChassisSpec} spec
 */
function stationsFor(spec) {
  const L = spec.length;
  const hw = spec.width * 0.5;
  const ride = spec.rideHeight;
  const roof = spec.height;
  const tall = spec.silhouette === 'tallhatch' || spec.silhouette === 'van';
  const belt = ride + (roof - ride) * (tall ? 0.50 : 0.56);
  const rear = -L * 0.5;
  const front = L * 0.5;

  /** @type {{t: number, w: number, roof: number, cabin: number, belt?: number}[]} */
  let keys;
  if (spec.silhouette === 'tallhatch' || spec.silhouette === 'van') {
    keys = [
      { t: 0.00, w: 0.88, roof: ride + 0.28, cabin: 0.15 },
      { t: 0.08, w: 0.98, roof: roof * 0.94, cabin: 0.85 },
      { t: 0.22, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.58, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.74, w: 0.99, roof: roof * 0.98, cabin: 0.95 },
      { t: 0.84, w: 0.97, roof: belt + 0.12, cabin: 0.25 },
      { t: 0.94, w: 0.92, roof: belt + 0.04, cabin: 0 },
      { t: 1.00, w: 0.84, roof: ride + 0.22, cabin: 0 },
    ];
  } else if (spec.silhouette === 'wedge') {
    keys = [
      { t: 0.00, w: 0.90, roof: ride + 0.20, cabin: 0.1 },
      { t: 0.10, w: 0.99, roof: roof * 0.82, cabin: 0.7 },
      { t: 0.28, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.50, w: 1.00, roof: roof * 0.98, cabin: 1 },
      { t: 0.66, w: 0.99, roof: belt + 0.14, cabin: 0.35 },
      { t: 0.82, w: 0.97, roof: belt + 0.05, cabin: 0 },
      { t: 0.94, w: 0.92, roof: belt, cabin: 0 },
      { t: 1.00, w: 0.82, roof: ride + 0.16, cabin: 0 },
    ];
  } else if (spec.silhouette === 'saloon') {
    keys = [
      { t: 0.00, w: 0.90, roof: ride + 0.24, cabin: 0 },
      { t: 0.08, w: 0.99, roof: belt + 0.10, cabin: 0.1 },
      { t: 0.18, w: 1.00, roof: roof * 0.88, cabin: 0.75 },
      { t: 0.34, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.64, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.76, w: 0.99, roof: belt + 0.16, cabin: 0.4 },
      { t: 0.88, w: 0.97, roof: belt + 0.06, cabin: 0 },
      { t: 1.00, w: 0.86, roof: ride + 0.22, cabin: 0 },
    ];
  } else if (spec.silhouette === 'truck') {
    keys = [
      { t: 0.00, w: 0.98, roof: belt + 0.04, cabin: 0 },
      { t: 0.30, w: 0.99, roof: belt + 0.05, cabin: 0 },
      { t: 0.42, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.62, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.74, w: 0.98, roof: belt + 0.12, cabin: 0.3 },
      { t: 0.90, w: 0.96, roof: belt + 0.05, cabin: 0 },
      { t: 1.00, w: 0.88, roof: ride + 0.26, cabin: 0 },
    ];
  } else if (spec.silhouette === 'fastback') {
    keys = [
      { t: 0.00, w: 0.88, roof: ride + 0.22, cabin: 0.05 },
      { t: 0.08, w: 0.99, roof: roof * 0.74, cabin: 0.55 },
      { t: 0.20, w: 1.00, roof: roof * 0.96, cabin: 0.95 },
      { t: 0.40, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.58, w: 1.00, roof: roof * 0.98, cabin: 1 },
      { t: 0.70, w: 0.99, roof: belt + 0.16, cabin: 0.4 },
      { t: 0.84, w: 0.97, roof: belt + 0.06, cabin: 0 },
      { t: 0.94, w: 0.93, roof: belt + 0.02, cabin: 0 },
      { t: 1.00, w: 0.84, roof: ride + 0.18, cabin: 0 },
    ];
  } else if (spec.silhouette === 'supercar') {
    keys = [
      { t: 0.00, w: 0.92, roof: ride + 0.16, cabin: 0 },
      { t: 0.12, w: 1.00, roof: roof * 0.72, cabin: 0.45 },
      { t: 0.32, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.52, w: 1.00, roof: roof * 0.96, cabin: 1 },
      { t: 0.68, w: 0.99, roof: belt + 0.10, cabin: 0.3 },
      { t: 0.84, w: 0.97, roof: belt + 0.02, cabin: 0 },
      { t: 1.00, w: 0.86, roof: ride + 0.14, cabin: 0 },
    ];
  } else {
    keys = [
      { t: 0.00, w: 0.88, roof: ride + 0.20, cabin: 0.05 },
      { t: 0.10, w: 0.99, roof: roof * 0.82, cabin: 0.7 },
      { t: 0.26, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.48, w: 1.00, roof: roof, cabin: 1 },
      { t: 0.64, w: 0.99, roof: belt + 0.14, cabin: 0.4 },
      { t: 0.80, w: 0.97, roof: belt + 0.05, cabin: 0 },
      { t: 0.93, w: 0.92, roof: belt, cabin: 0 },
      { t: 1.00, w: 0.82, roof: ride + 0.16, cabin: 0 },
    ];
  }

  const keyed = keys.map((k) => ({
    z: rear + (front - rear) * k.t,
    halfW: hw * k.w,
    sillY: ride,
    beltY: belt + (k.belt ?? 0),
    roofY: k.roof,
    cabin: k.cabin,
  }));

  const samples = 36;
  /** @type {typeof keyed} */
  const out = [];
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    const z = rear + (front - rear) * t;
    let k = 0;
    while (k < keyed.length - 2 && keyed[k + 1].z < z) k++;
    const a = keyed[k];
    const b = keyed[k + 1];
    const u = (z - a.z) / Math.max(1e-6, b.z - a.z);
    const mix = (p, q) => p + (q - p) * u;
    const halfW = mix(a.halfW, b.halfW);
    // Wheel arches: pinch the lower body at each axle so the tyres sit in openings.
    const frontZ = spec.wheelbase * 0.5;
    const rearZ = -spec.wheelbase * 0.5;
    const arch = Math.max(
      archPinch(z, frontZ, spec.wheelRadius),
      archPinch(z, rearZ, spec.wheelRadius),
    );
    out.push({
      z,
      halfW: halfW * (1 - arch * 0.08),
      sillY: mix(a.sillY, b.sillY) + arch * 0.10,
      beltY: mix(a.beltY, b.beltY),
      roofY: mix(a.roofY, b.roofY),
      cabin: mix(a.cabin, b.cabin),
    });
  }
  return out;
}

/** @param {number} z @param {number} axle @param {number} radius */
function archPinch(z, axle, radius) {
  const d = Math.abs(z - axle) / (radius * 1.35);
  return d >= 1 ? 0 : (1 - d) * (1 - d);
}

/**
 * Cabin glass, lofted from the stations that actually have a greenhouse.
 * @param {ReturnType<typeof stationsFor>} stations
 */
function glassLoft(stations) {
  const cabin = stations.filter((s) => s.cabin > 0.45);
  if (cabin.length < 2) return null;
  const glassStations = cabin.map((s) => ({
    z: s.z,
    halfW: s.halfW * 0.78,
    sillY: s.beltY + 0.01,
    beltY: s.beltY + 0.03,
    roofY: s.roofY - 0.02,
    cabin: 1,
  }));
  const mesh = loft(glassStations, glassMaterial());
  mesh.castShadow = false;
  return mesh;
}

/**
 * @param {ChassisSpec} spec
 * @param {number} x
 * @param {number} z
 */
function buildWheel(spec, x, z) {
  const group = new THREE.Group();
  group.position.set(x, spec.wheelRadius, z);

  const spinner = new THREE.Group();
  const r = spec.wheelRadius;
  const width = 0.22;

  const tyre = new THREE.Mesh(
    new THREE.TorusGeometry(r * 0.72, r * 0.28, 12, 28),
    rubberMaterial(),
  );
  tyre.rotation.y = Math.PI / 2;
  tyre.castShadow = true;
  spinner.add(tyre);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.62, r * 0.62, width * 0.55, 24),
    metalMaterial(scene3d.rim, 0.22),
  );
  rim.rotation.z = Math.PI / 2;
  spinner.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.16, r * 0.16, width * 0.7, 16),
    metalMaterial(scene3d.rimDark, 0.3),
  );
  hub.rotation.z = Math.PI / 2;
  spinner.add(hub);

  const spokeMat = metalMaterial(scene3d.chrome, 0.25);
  const spokes = spec.family === 'jazz' ? 5 : 7;
  for (let i = 0; i < spokes; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, r * 1.05, 0.045), spokeMat);
    spoke.rotation.x = (i / spokes) * Math.PI;
    spinner.add(spoke);
  }

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.48, r * 0.48, 0.028, 24),
    metalMaterial(scene3d.disc, 0.35),
  );
  disc.rotation.z = Math.PI / 2;
  spinner.add(disc);

  group.add(spinner);

  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.13, 0.16),
    new THREE.MeshStandardMaterial({ color: col(spec.caliper), roughness: 0.4, metalness: 0.35 }),
  );
  caliper.position.set(x > 0 ? 0.09 : -0.09, 0.02, 0.10);
  group.add(caliper);

  return { group, spinner };
}

/**
 * @param {THREE.Group} body
 * @param {ChassisSpec} spec
 */
function addDetails(body, spec) {
  const hw = spec.width * 0.5;
  const nose = spec.length * 0.5;
  const tail = -spec.length * 0.5;
  const belt = spec.rideHeight + (spec.height - spec.rideHeight) * 0.56;
  const paint = paintMaterial(spec.paint);

  const lamp = (hex, emissive, x, y, z, w, h, d) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color: col(hex), emissive: col(emissive), emissiveIntensity: 1.1,
        roughness: 0.18, metalness: 0.1,
      }),
    );
    mesh.position.set(x, y, z);
    body.add(mesh);
  };

  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.92, 0.16, 0.18), paint);
  bumperF.position.set(0, spec.rideHeight + 0.12, nose - 0.06);
  body.add(bumperF);
  const bumperR = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.90, 0.14, 0.16), paint);
  bumperR.position.set(0, spec.rideHeight + 0.12, tail + 0.05);
  body.add(bumperR);

  lamp(scene3d.headlight, scene3d.headlight, hw * 0.62, belt - 0.04, nose - 0.02, 0.30, 0.11, 0.06);
  lamp(scene3d.headlight, scene3d.headlight, -hw * 0.62, belt - 0.04, nose - 0.02, 0.30, 0.11, 0.06);
  lamp(scene3d.taillight, scene3d.taillight, hw * 0.60, belt + 0.01, tail + 0.02, 0.28, 0.10, 0.05);
  lamp(scene3d.taillight, scene3d.taillight, -hw * 0.60, belt + 0.01, tail + 0.02, 0.28, 0.10, 0.05);

  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(hw * 0.72, 0.09, 0.04),
    metalMaterial(scene3d.trim, 0.45),
  );
  grille.position.set(0, spec.rideHeight + 0.18, nose + 0.02);
  body.add(grille);

  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.94, 0.05, spec.wheelbase * 0.70),
    paint,
  );
  skirt.position.set(0, spec.rideHeight + 0.02, 0);
  body.add(skirt);

  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 0.14), paint);
    mirror.position.set(side * (hw + 0.05), belt + 0.10, spec.wheelbase * 0.16);
    body.add(mirror);
  }

  const tipR = spec.bigExhaust ? 0.048 : 0.032;
  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(tipR, tipR, 0.12, 16),
    metalMaterial(scene3d.exhaust, 0.3),
  );
  tip.rotation.x = Math.PI / 2;
  const exhaustX = spec.family === 'jazz' ? 0.28 : 0.38;
  tip.position.set(exhaustX, spec.rideHeight + 0.08, tail - 0.02);
  body.add(tip);

  if (spec.wing) {
    for (const side of [-1, 1]) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.05), paint);
      stand.position.set(side * hw * 0.52, spec.height * 0.78, tail + 0.28);
      body.add(stand);
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.80, 0.03, 0.20), paint);
    blade.position.set(0, spec.height * 0.90, tail + 0.26);
    blade.rotation.x = -0.14;
    body.add(blade);
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.20), paint);
      plate.position.set(side * spec.width * 0.40, spec.height * 0.90, tail + 0.26);
      body.add(plate);
    }
  }

  if (spec.fmic) {
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(hw * 0.95, 0.16, 0.08),
      metalMaterial(scene3d.intercooler, 0.4),
    );
    core.position.set(0, spec.rideHeight + 0.18, nose - 0.14);
    body.add(core);
    for (let i = 0; i < 7; i++) {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(hw * 0.9, 0.008, 0.07),
        metalMaterial(scene3d.chrome, 0.35),
      );
      fin.position.set(0, spec.rideHeight + 0.12 + i * 0.02, nose - 0.14);
      body.add(fin);
    }
  }

  if (spec.doors >= 4) {
    const seamMat = new THREE.MeshStandardMaterial({ color: col(scene3d.trim), roughness: 0.6 });
    const seamZ = spec.doors === 5 ? 0.02 : -0.08;
    for (const side of [-1, 1]) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.42, 0.012), seamMat);
      seam.position.set(side * hw * 0.99, belt - 0.12, seamZ);
      body.add(seam);
    }
  }

  return new THREE.Vector3(exhaustX, spec.rideHeight + 0.08, tail - 0.04);
}

/**
 * Build a complete car for a chassis spec.
 * @param {ChassisSpec} spec
 * @returns {BuiltCar}
 */
export function buildCar(spec) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const stations = stationsFor(spec);
  body.add(loft(stations, paintMaterial(spec.paint)));
  const glass = glassLoft(stations);
  if (glass) body.add(glass);

  const interior = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.52, spec.height * 0.20, spec.wheelbase * 0.40),
    new THREE.MeshStandardMaterial({ color: col(scene3d.glassDeep), roughness: 0.8 }),
  );
  interior.scale.set(0.85, 0.7, 0.85);
  interior.position.set(0, spec.height * 0.58, spec.silhouette === 'wedge' ? -0.05 : 0.02);
  body.add(interior);

  const exhaust = addDetails(body, spec);
  group.add(body);

  /** @type {THREE.Object3D[]} */
  const spinners = [];
  const halfTrack = spec.width * 0.46;
  const frontZ = spec.wheelbase * 0.5;
  const rearZ = -spec.wheelbase * 0.5;
  for (const [x, z] of [[halfTrack, frontZ], [-halfTrack, frontZ], [halfTrack, rearZ], [-halfTrack, rearZ]]) {
    const wheel = buildWheel(spec, x, z);
    group.add(wheel.group);
    spinners.push(wheel.spinner);
  }

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(spec.length * 0.42, 32),
    new THREE.MeshBasicMaterial({
      color: col(scene3d.shadow), transparent: true, opacity: 0.42, depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  shadow.scale.set(1, spec.width / spec.length, 1);
  group.add(shadow);

  const drivenZ = spec.drive === 'rwd' ? rearZ : frontZ;
  return { group, body, spinners, rollers: [], exhaust, wheelRadius: spec.wheelRadius, drivenZ };
}

/**
 * Twin dyno rollers under one axle.
 * @param {number} z
 * @param {number} track
 * @returns {{group: THREE.Group, rollers: THREE.Mesh[]}}
 */
export function buildDynoRollers(z, track) {
  const group = new THREE.Group();
  /** @type {THREE.Mesh[]} */
  const rollers = [];
  const mat = metalMaterial(scene3d.roller, 0.22);
  const hubMat = metalMaterial(scene3d.rollerHub, 0.3);
  for (const dz of [-0.16, 0.16]) {
    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, track + 0.45, 24), mat);
    roller.rotation.z = Math.PI / 2;
    roller.position.set(0, 0.12, z + dz);
    roller.castShadow = true;
    group.add(roller);
    rollers.push(roller);
    for (const side of [-1, 1]) {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 12), hubMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(side * (track * 0.5 + 0.24), 0.12, z + dz);
      group.add(hub);
    }
  }
  return { group, rollers };
}
