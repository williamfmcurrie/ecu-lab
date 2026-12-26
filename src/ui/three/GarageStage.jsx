/**
 * Honda Garage hero: one WebGL showroom for the active car. The preset grid stays
 * as buttons — spinning up a context per card would hitch the first screen.
 */

import React, { useEffect, useRef, useState } from 'react';

import * as THREE from 'three';

import { scene3d } from '../theme.js';
import { makeBannerMesh } from './banner.js';
import { buildCar } from './carMesh.js';
import { chassisFor } from './chassis.js';
import { disposeObject, disposeRenderer } from './dispose.js';
import { loadCar } from './loadCar.js';
import { addStudioLights, applyStudioEnvironment, createStageRenderer, fitRenderer } from './renderer.js';
import { canUseWebGL } from './webgl.js';

import styles from './GarageStage.module.css';

/**
 * @param {object} props
 * @param {string} props.presetId
 * @param {string} props.label
 * @returns {React.ReactElement}
 */
export function GarageStage({ presetId, label }) {
  const canvasRef = useRef(/** @type {HTMLCanvasElement|null} */ (null));
  const [webgl] = useState(() => canUseWebGL());
  const specRef = useRef(chassisFor({ presetId }));
  specRef.current = chassisFor({ presetId });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !webgl) return undefined;

    const renderer = createStageRenderer(canvas);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(scene3d.garageCove);
    scene.fog = new THREE.Fog(scene3d.garageCove, 10, 22);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40);
    const disposeEnv = applyStudioEnvironment(renderer, scene);
    addStudioLights(scene, { sky: scene3d.workshopLamp, ground: scene3d.garageFloor, key: scene3d.workshopLamp });

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6.5, 64),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(scene3d.garageFloorHi),
        metalness: 0.82,
        roughness: 0.18,
        envMapIntensity: 1.1,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const cove = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.2, 4.2, 48, 1, true),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(scene3d.garageWall), roughness: 0.85, metalness: 0.05, side: THREE.BackSide,
      }),
    );
    cove.position.y = 2.1;
    scene.add(cove);

    const banner = makeBannerMesh(3.8, 0.95);
    banner.position.set(0, 2.35, -6.4);
    scene.add(banner);

    let car = buildCar(specRef.current);
    scene.add(car.group);
    let builtId = specRef.current.id;
    let loadGen = 0;

    const swapCar = (spec) => {
      const gen = ++loadGen;
      loadCar(spec).then((next) => {
        if (gen !== loadGen) return;
        scene.remove(car.group);
        disposeObject(car.group);
        car = next;
        scene.add(car.group);
        builtId = spec.id;
      });
    };
    swapCar(specRef.current);

    const orbit = { yaw: 0.85, pitch: 0.18, dragging: false, lastX: 0, lastY: 0, auto: true };
    const onDown = (e) => {
      orbit.dragging = true;
      orbit.auto = false;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e) => {
      if (!orbit.dragging) return;
      orbit.yaw -= (e.clientX - orbit.lastX) * 0.008;
      orbit.pitch = Math.min(0.7, Math.max(0.08, orbit.pitch + (e.clientY - orbit.lastY) * 0.005));
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
    };
    const onUp = () => { orbit.dragging = false; };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    const resize = () => fitRenderer(canvas, renderer, camera);
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let raf = 0;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const spec = specRef.current;
      if (spec.id !== builtId) {
        builtId = spec.id;
        swapCar(spec);
      }
      if (orbit.auto) orbit.yaw += dt * 0.28;
      const radius = 7.4;
      camera.position.set(
        Math.sin(orbit.yaw) * radius,
        0.95 + orbit.pitch * 2.2,
        Math.cos(orbit.yaw) * radius,
      );
      camera.lookAt(0, 0.55, 0);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      loadGen += 1;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      disposeObject(scene);
      disposeEnv();
      disposeRenderer(renderer);
    };
  }, [webgl]);

  return (
    <div className={styles.stage} data-testid="garage-3d">
      {webgl ? (
        <canvas ref={canvasRef} className={styles.canvas} aria-label={`${label} in the 3D showroom`} />
      ) : (
        <div className={styles.fallback} role="img" aria-label={`${label} showroom`}>
          {label}
        </div>
      )}
      <div className={styles.caption}>{label} · drag to orbit</div>
    </div>
  );
}
