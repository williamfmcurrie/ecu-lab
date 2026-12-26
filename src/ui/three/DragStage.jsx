/**
 * 1/4 mile strip in perspective. Position, speed, gear and wheelspin are read from
 * the solved trace — the same rule the 2D strip already followed.
 */

import React, { useEffect, useRef, useState } from 'react';

import * as THREE from 'three';

import { QUARTER_MILE_M, clamp } from '../../sim/index.js';
import { scene3d } from '../theme.js';
import { buildCar } from './carMesh.js';
import { chassisFor } from './chassis.js';
import { disposeObject, disposeRenderer } from './dispose.js';
import { loadCar } from './loadCar.js';
import { addStudioLights, applyStudioEnvironment, createStageRenderer, fitRenderer } from './renderer.js';
import { canUseWebGL } from './webgl.js';

import styles from './DragStage.module.css';

/**
 * @param {object} props
 * @param {string|null} [props.presetId]
 * @param {number} [props.bodyIdx]
 * @param {number} [props.driveIdx]
 * @param {boolean} [props.turboOn]
 * @param {number} props.frac 0..1 along the quarter mile
 * @param {number} props.mph
 * @param {number} props.rpm
 * @param {number} props.gear
 * @param {number} props.accel
 * @param {boolean} props.spinning
 * @param {boolean} props.limiter
 * @param {boolean} props.running
 * @param {number} props.treePhase
 * @param {number} [props.tireDiameterIn]
 * @returns {React.ReactElement}
 */
export function DragStage({
  presetId = null, bodyIdx = 0, driveIdx = 0, turboOn = false,
  frac, mph, rpm, gear, accel, spinning, limiter, running, treePhase,
  tireDiameterIn = 25,
}) {
  const canvasRef = useRef(/** @type {HTMLCanvasElement|null} */ (null));
  const live = useRef({
    presetId, bodyIdx, driveIdx, turboOn, frac, mph, rpm, gear, accel,
    spinning, limiter, running, treePhase, tireDiameterIn,
  });
  live.current = {
    presetId, bodyIdx, driveIdx, turboOn, frac, mph, rpm, gear, accel,
    spinning, limiter, running, treePhase, tireDiameterIn,
  };
  const [webgl] = useState(() => canUseWebGL());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !webgl) return undefined;

    const renderer = createStageRenderer(canvas);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(scene3d.skyDay);
    scene.fog = new THREE.Fog(scene3d.skyHaze, 28, 90);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 160);
    const disposeEnv = applyStudioEnvironment(renderer, scene);
    addStudioLights(scene, { sky: scene3d.skyHaze, ground: scene3d.tarmac, key: scene3d.workshopLamp });

    const track = new THREE.Group();
    scene.add(track);

    const tarmac = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 120),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.tarmac), roughness: 0.92 }),
    );
    tarmac.rotation.x = -Math.PI / 2;
    tarmac.position.z = 40;
    tarmac.receiveShadow = true;
    track.add(tarmac);

    const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(scene3d.tarmacLine) });
    for (const x of [-1.7, 1.7]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 120), lineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(x, 0.01, 40);
      track.add(line);
    }
    for (let z = 0; z < 110; z += 6) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 2.2), lineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.012, z);
      track.add(dash);
    }

    const wallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.wallConcrete), roughness: 0.85 });
    for (const x of [-4.3, 4.3]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, 120), wallMat);
      wall.position.set(x, 0.55, 40);
      track.add(wall);
    }

    for (const [z, labelW] of [[18.3, 1.2], [201, 1.2], [402, 1.6]]) {
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(labelW, 0.7, 0.08),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.tarmacLine) }),
      );
      board.position.set(-3.4, 0.7, z * (80 / QUARTER_MILE_M));
      track.add(board);
    }

    const tree = buildTree();
    tree.position.set(2.6, 0, 2.2);
    scene.add(tree);

    const specNow = () => chassisFor({
      presetId: live.current.presetId, bodyIdx: live.current.bodyIdx,
      driveIdx: live.current.driveIdx, turboOn: live.current.turboOn,
    });
    let spec = specNow();
    let car = buildCar(spec);
    scene.add(car.group);
    let builtKey = `${spec.id}|${spec.family}`;
    let loadGen = 0;
    const swapCar = (nextSpec) => {
      const gen = ++loadGen;
      loadCar(nextSpec).then((next) => {
        if (gen !== loadGen) return;
        scene.remove(car.group);
        disposeObject(car.group);
        car = next;
        scene.add(car.group);
        builtKey = `${nextSpec.id}|${nextSpec.family}`;
      });
    };
    swapCar(spec);

    const smoke = makeSmoke();
    scene.add(smoke.points);
    const flames = makeShiftFlame();
    scene.add(flames);

    const resize = () => fitRenderer(canvas, renderer, camera);
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let raf = 0;
    let last = performance.now();
    let wheelAngle = 0;
    let lastGear = 1;
    let shiftFlash = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = live.current;
      spec = specNow();
      const nextKey = `${spec.id}|${spec.family}`;
      if (nextKey !== builtKey) {
        builtKey = nextKey;
        swapCar(spec);
      }

      const radius = Math.max(0.22, (s.tireDiameterIn * 0.0254) / 2);
      const speedMs = s.mph / 2.237;
      const spinBoost = s.spinning ? 18 : 0;
      wheelAngle += ((speedMs / radius) + spinBoost) * dt;
      for (const spinner of car.spinners) spinner.rotation.x = wheelAngle;

      const squat = clamp(s.accel / 8, 0, 1) * 0.05;
      car.body.rotation.x = squat;
      car.group.position.set(0, 0, 0.4);

      // Track slides backward under a car that stays near the camera, so speed reads
      // as motion down the strip rather than a sprite sliding across a picture.
      const z = s.frac * 80;
      track.position.z = -z;

      lightTree(tree, s.treePhase);

      smoke.update(dt, s.spinning && s.running, car.drivenZ);
      if (s.gear !== lastGear && s.running) shiftFlash = 0.18;
      lastGear = s.gear;
      shiftFlash = Math.max(0, shiftFlash - dt);
      flames.visible = s.limiter || shiftFlash > 0;
      flames.position.copy(car.exhaust);
      flames.scale.setScalar(0.8 + Math.random() * 0.5);

      camera.position.set(2.8, 1.35, -3.8);
      camera.lookAt(0.1, 0.55, 1.6);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      loadGen += 1;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      disposeObject(scene);
      disposeEnv();
      disposeRenderer(renderer);
    };
  }, [webgl]);

  if (!webgl) return null;

  return (
    <div className={styles.stage} data-testid="drag-3d">
      <canvas ref={canvasRef} className={styles.canvas} aria-label="3D quarter mile drag strip" />
    </div>
  );
}

function buildTree() {
  const group = new THREE.Group();
  const post = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 2.4, 0.12),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.treePost) }),
  );
  post.position.y = 1.2;
  group.add(post);
  const colors = [
    scene3d.tarmacLine, scene3d.tarmacLine,
    scene3d.indicator, scene3d.indicator, scene3d.indicator,
    scene3d.taillight,
  ];
  colors.forEach((hex, i) => {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(i < 2 ? 0.10 : 0.16, 12, 12),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        emissive: new THREE.Color(hex),
        emissiveIntensity: 0.05,
      }),
    );
    bulb.position.set(0, 2.15 - i * 0.28, 0.1);
    bulb.userData.lamp = i;
    group.add(bulb);
  });
  return group;
}

/**
 * @param {THREE.Group} tree
 * @param {number} phase
 */
function lightTree(tree, phase) {
  tree.traverse((node) => {
    const mesh = /** @type {THREE.Mesh} */ (node);
    if (mesh.userData.lamp == null) return;
    const i = mesh.userData.lamp;
    const on = (i < 2 && phase >= 1)
      || (i === 2 && phase === 2)
      || (i === 3 && phase === 3)
      || (i === 4 && phase === 4)
      || (i === 5 && phase >= 5);
    const mat = /** @type {THREE.MeshStandardMaterial} */ (mesh.material);
    mat.emissiveIntensity = on ? 1.4 : 0.05;
  });
}

function makeSmoke() {
  const count = 80;
  const positions = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: new THREE.Color(scene3d.smoke), size: 0.28, transparent: true, opacity: 0.45, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  const life = new Float32Array(count);
  return {
    points,
    /**
     * @param {number} dt
     * @param {boolean} spawn
     * @param {number} drivenZ
     */
    update(dt, spawn, drivenZ) {
      for (let i = 0; i < count; i++) {
        if (life[i] > 0) {
          life[i] -= dt;
          positions[i * 3] += (Math.random() - 0.5) * 0.4 * dt;
          positions[i * 3 + 1] += 0.35 * dt;
          positions[i * 3 + 2] -= 1.4 * dt;
        } else if (spawn && Math.random() < 0.35) {
          life[i] = 0.5 + Math.random() * 0.4;
          positions[i * 3] = (Math.random() - 0.5) * 1.4;
          positions[i * 3 + 1] = 0.12;
          positions[i * 3 + 2] = drivenZ - 0.2;
        } else {
          positions[i * 3 + 1] = -10;
        }
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

function makeShiftFlame() {
  const mesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.32, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(scene3d.flame) }),
  );
  mesh.rotation.x = Math.PI / 2;
  mesh.visible = false;
  return mesh;
}
