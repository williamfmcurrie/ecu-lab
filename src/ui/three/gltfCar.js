/**
 * Load a bundled Honda GLB, normalise it onto the ground plane, and give every
 * wheel a centred pivot so the dyno and drag strip can spin them.
 *
 * MeshoptDecoder ships inside the `three` package, so compressed models decode
 * offline in Vite and Electron. Loaded scenes are cached; each stage gets a clone.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

import { glbFileFor } from './chassis.js';

/** @type {Promise<typeof MeshoptDecoder>|null} */
let decoderReady = null;

/** @type {Map<string, Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>>} */
const cache = new Map();

function loader() {
  const gltf = new GLTFLoader();
  gltf.setMeshoptDecoder(MeshoptDecoder);
  return gltf;
}

function readyDecoder() {
  if (!decoderReady) decoderReady = MeshoptDecoder.ready.then(() => MeshoptDecoder);
  return decoderReady;
}

/**
 * @param {string} file
 * @returns {string}
 */
export function modelUrl(file) {
  return `./models/${file}`;
}

/**
 * @param {string} file
 */
function loadGltf(file) {
  const url = modelUrl(file);
  if (!cache.has(url)) {
    cache.set(url, readyDecoder().then(() => loader().loadAsync(url)));
  }
  return cache.get(url);
}

/**
 * @param {THREE.Object3D} root
 */
function markCached(root) {
  root.traverse((node) => {
    node.userData.cachedAsset = true;
  });
}

/**
 * Scale, ground and face the car so +Z is the nose and the tyres sit on y = 0.
 * @param {THREE.Object3D} root
 * @param {number} targetLength
 */
function normalizeCar(root, targetLength) {
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(root);
  let size = box.getSize(new THREE.Vector3());
  if (size.x > size.z * 1.15) {
    root.rotation.y += Math.PI / 2;
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(root);
    size = box.getSize(new THREE.Vector3());
  }
  const length = Math.max(size.z, 0.001);
  root.scale.multiplyScalar(targetLength / length);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;
  root.updateMatrixWorld(true);
}

/**
 * Yaw that puts each model's nose on +Z after `normalizeCar`. Measured from the
 * bundled files: Sketchfab exports do not share a forward axis.
 * @type {Record<string, number>}
 */
const MODEL_YAW = {
  'dc5-integra-type-r-jdm.glb': 0,
  'dc2-integra-type-r-1995.glb': 0,
  'jazz-ge8-fit-sport.glb': 0,
  'accord-euror-cl7.glb': Math.PI / 2,
  'alt-civic-eg6-hatch.glb': 0,
  'integra-db8-4door-updated.glb': 0,
  's2000-pandem-widebody.glb': 0,
};

/**
 * Wheel groups on the bundled cars. Steering-wheel interior nodes are excluded
 * so a cabin mesh is never treated as a road wheel.
 * @param {string} name
 */
function isWheelNode(name) {
  if (!name || /steering[_ ]?wheel|SK_Tyre/i.test(name)) return false;
  // Jazz wheel assemblies are WL_/WR_. Matching their rim children as well
  // reparents the rims and leaves a tyre floating over the roof.
  if (/^(WL_|WR_)/i.test(name) || /:(WL_|WR_)$/i.test(name)) return true;
  if (/^(WL_|WR_)\d/i.test(name)) return true;
  return /^(Circle(\.\d+|\d+)?|rim_wheel_|on_teker|arka_teker|wheelF[LR]|wheelR[LR])$/i.test(name)
    || /tire1|Steel_Wheel|3DWheel |Wheel(FL|FR|BL|BR)|rim_wheel_/i.test(name);
}

/**
 * @param {THREE.Object3D} object
 * @returns {THREE.Group}
 */
function pivotAtCenter(object) {
  object.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  const pivot = new THREE.Group();
  const parent = object.parent;
  if (!parent) return pivot;
  parent.add(pivot);
  parent.worldToLocal(center);
  pivot.position.copy(center);
  pivot.attach(object);
  return pivot;
}

/**
 * Split a mesh whose vertices occupy more than one wheel well into four spinners.
 * Used when a model merges all four wheels into one buffer.
 * @param {THREE.Mesh} mesh
 * @param {THREE.Group} host
 * @returns {THREE.Object3D[]}
 */
function splitMeshByQuadrant(mesh, host) {
  const geom = mesh.geometry;
  const pos = geom.getAttribute('position');
  if (!pos) return [];
  mesh.updateWorldMatrix(true, false);
  /** @type {number[][]} */
  const buckets = [[], [], [], []];
  const v = new THREE.Vector3();
  const index = geom.getIndex();
  const triCount = index ? index.count / 3 : pos.count / 3;
  for (let t = 0; t < triCount; t++) {
    const ids = [0, 1, 2].map((k) => (index ? index.getX(t * 3 + k) : t * 3 + k));
    const c = new THREE.Vector3();
    for (const id of ids) {
      v.fromBufferAttribute(pos, id).applyMatrix4(mesh.matrixWorld);
      c.add(v);
    }
    c.multiplyScalar(1 / 3);
    const q = (c.x >= 0 ? 1 : 0) + (c.z >= 0 ? 2 : 0);
    buckets[q].push(...ids);
  }
  /** @type {THREE.Object3D[]} */
  const spinners = [];
  buckets.forEach((ids, q) => {
    if (ids.length < 30) return;
    const next = geom.clone();
    next.setIndex(ids);
    const piece = new THREE.Mesh(next, mesh.material);
    piece.userData.cachedAsset = true;
    mesh.parent?.add(piece);
    piece.applyMatrix4(mesh.matrixWorld);
    host.attach(piece);
    const pivot = pivotAtCenter(piece);
    pivot.userData.quadrant = q;
    spinners.push(pivot);
  });
  if (spinners.length) mesh.visible = false;
  return spinners;
}

/**
 * @param {THREE.Object3D} root
 * @param {'fwd'|'rwd'|'awd'} [drive]
 * @returns {{spinners: THREE.Object3D[], wheelRadius: number, drivenZ: number, exhaust: THREE.Vector3}}
 */
function prepareWheels(root, drive = 'fwd') {
  root.updateMatrixWorld(true);
  const carBox = new THREE.Box3().setFromObject(root);
  const carSize = carBox.getSize(new THREE.Vector3());
  const exhaust = new THREE.Vector3(0.35, 0.18, carBox.min.z + 0.04);
  // Nose is +Z. Half a typical wheelbase is about 0.29 of the body length.
  const axleZ = carSize.z * 0.29;
  const fallbackZ = drive === 'rwd' ? -axleZ : axleZ;

  // Named wheel groups first: Civic circles, Accord rims, Jazz tyres, DC5 corners,
  // S2000 assemblies. The Lexyc16 Integras have no wheel names, and splitting their
  // merged tyre meshes throws wheels into the air, so those cars keep the authored mesh.
  const named = [];
  root.traverse((node) => {
    if (isWheelNode(node.name)) named.push(node);
  });
  if (!named.length) {
    return { spinners: [], wheelRadius: 0.3, drivenZ: fallbackZ, exhaust };
  }

  /** @type {THREE.Object3D[]} */
  const spinners = [];
  const namedSet = new Set(named);
  const sources = named.filter((node) => {
    let parent = node.parent;
    while (parent) {
      if (namedSet.has(parent)) return false;
      parent = parent.parent;
    }
    return true;
  });
  const seen = new Set();
  for (const node of sources) {
    if (seen.has(node)) continue;
    seen.add(node);
    const box = new THREE.Box3().setFromObject(node);
    const size = box.getSize(new THREE.Vector3());
    // A front or rear pair spanning the track: spin the pair about the axle centre.
    if (size.x > carSize.x * 0.55) {
      spinners.push(pivotAtCenter(node));
      continue;
    }
    if (size.x > carSize.x * 0.4 && size.z > carSize.z * 0.4) {
      const mesh = /** @type {THREE.Mesh} */ (node);
      if (mesh.isMesh) spinners.push(...splitMeshByQuadrant(mesh, /** @type {THREE.Group} */ (root)));
      continue;
    }
    spinners.push(pivotAtCenter(node));
  }

  let wheelRadius = 0.3;
  let drivenZ = fallbackZ;
  if (spinners.length) {
    const box = new THREE.Box3().setFromObject(spinners[0]);
    wheelRadius = Math.max(0.18, box.getSize(new THREE.Vector3()).y * 0.5);
    const zs = spinners.map((s) => new THREE.Box3().setFromObject(s).getCenter(new THREE.Vector3()).z);
    drivenZ = drive === 'rwd' ? Math.min(...zs) : Math.max(...zs);
  }

  return { spinners, wheelRadius, drivenZ, exhaust };
}

/**
 * @param {import('./chassis.js').ChassisSpec} spec
 * @returns {Promise<import('./carMesh.js').BuiltCar|null>}
 */
export async function loadGltfCar(spec) {
  const file = glbFileFor(spec.family);
  if (!file) return null;
  try {
    const gltf = await loadGltf(file);
    const model = gltf.scene.clone(true);
    markCached(model);
    const group = new THREE.Group();
    const body = new THREE.Group();
    body.add(model);
    group.add(body);
    normalizeCar(group, spec.length);
    group.rotation.y += MODEL_YAW[file] ?? 0;
    group.updateMatrixWorld(true);
    const grounded = new THREE.Box3().setFromObject(group);
    group.position.y -= grounded.min.y;
    const wheels = prepareWheels(group, spec.drive);
    group.traverse((node) => {
      const mesh = /** @type {THREE.Mesh} */ (node);
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    return {
      group,
      body,
      spinners: wheels.spinners,
      rollers: [],
      exhaust: wheels.exhaust,
      wheelRadius: wheels.wheelRadius,
      drivenZ: wheels.drivenZ,
    };
  } catch (err) {
    console.warn('Honda GLB failed to load, using the procedural chassis.', err);
    return null;
  }
}
