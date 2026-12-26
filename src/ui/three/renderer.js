/**
 * Shared WebGL renderer setup for the garage, dyno and drag stages.
 */

import * as THREE from 'three';

import { applyStudioEnvironment } from './environment.js';

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{alpha?: boolean}} [opts]
 */
export function createStageRenderer(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: !!opts.alpha,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.PerspectiveCamera} camera
 */
export function fitRenderer(canvas, renderer, camera) {
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

/**
 * @param {THREE.Scene} scene
 * @param {{sky: string, ground: string, key: string}} lights
 */
export function addStudioLights(scene, lights) {
  scene.add(new THREE.HemisphereLight(lights.sky, lights.ground, 0.55));
  const key = new THREE.DirectionalLight(lights.key, 1.35);
  key.position.set(4.2, 7.5, 3.4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 24;
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -6;
  scene.add(key);
  const fill = new THREE.DirectionalLight(lights.sky, 0.35);
  fill.position.set(-4, 3, -2);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(lights.key, 0.45);
  rim.position.set(-2, 2.5, 5);
  scene.add(rim);
}

export { applyStudioEnvironment };
