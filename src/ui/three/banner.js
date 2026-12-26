/**
 * Offline Honda ECU Lab wall banner. Drawn onto a canvas so the dyno and garage
 * stay readable without fetching a logo image.
 */

import * as THREE from 'three';

import { T, scene3d } from '../theme.js';
import { tokens } from '../tokens.js';

/**
 * @returns {THREE.CanvasTexture}
 */
export function makeBannerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = scene3d.bannerCarbon;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = tokens.acc;
  ctx.fillRect(0, 0, 28, canvas.height);
  ctx.fillRect(canvas.width - 28, 0, 28, canvas.height);
  ctx.fillRect(0, 0, canvas.width, 18);
  ctx.fillRect(0, canvas.height - 18, canvas.width, 18);

  // Grommets
  ctx.fillStyle = scene3d.chrome;
  for (const [x, y] of [[56, 56], [canvas.width - 56, 56], [56, canvas.height - 56], [canvas.width - 56, canvas.height - 56]]) {
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = scene3d.bannerCarbon;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = scene3d.chrome;
  }

  // Tach dial
  const cx = 280;
  const cy = 256;
  ctx.strokeStyle = tokens.acc;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(cx, cy, 150, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();
  ctx.strokeStyle = scene3d.chrome;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 92, cy - 78);
  ctx.stroke();
  ctx.fillStyle = tokens.acc;
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = T.ink;
  ctx.font = '800 92px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('HONDA', 500, 200);
  ctx.fillStyle = tokens.acc;
  ctx.font = '800 108px sans-serif';
  ctx.fillText('ECU LAB', 500, 330);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * @param {number} [width]
 * @param {number} [height]
 * @returns {THREE.Group}
 */
export function makeBannerMesh(width = 4.6, height = 1.15) {
  const texture = makeBannerTexture();
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.45,
      metalness: 0.08,
      emissive: new THREE.Color(scene3d.bannerCarbon),
      emissiveIntensity: 0.15,
      side: THREE.DoubleSide,
    }),
  );
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.08, height + 0.08, 0.04),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.trim), metalness: 0.4, roughness: 0.4 }),
  );
  frame.position.z = -0.03;
  const group = new THREE.Group();
  group.add(frame, mesh);
  return group;
}
