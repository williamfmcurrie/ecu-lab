/**
 * Procedural studio reflections. `RoomEnvironment` ships inside the `three` package,
 * so the paint and glass pick up real environment lighting with no CDN HDRI.
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @returns {() => void} dispose the generated env map
 */
export function applyStudioEnvironment(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envMap = pmrem.fromScene(envScene, 0.04).texture;
  scene.environment = envMap;
  envScene.traverse((node) => {
    const mesh = /** @type {THREE.Mesh} */ (node);
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (material && !Array.isArray(material)) material.dispose();
  });
  pmrem.dispose();
  return () => {
    if (scene.environment === envMap) scene.environment = null;
    envMap.dispose();
  };
}
