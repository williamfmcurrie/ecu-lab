/**
 * Prefer a bundled GLB Honda; fall back to the procedural chassis when WebGL
 * cannot load the file or the family has no bundled mesh.
 */

import { buildCar } from './carMesh.js';
import { loadGltfCar } from './gltfCar.js';

/**
 * @param {import('./chassis.js').ChassisSpec} spec
 * @returns {Promise<import('./carMesh.js').BuiltCar>}
 */
export async function loadCar(spec) {
  const gltf = await loadGltfCar(spec);
  return gltf ?? buildCar(spec);
}
