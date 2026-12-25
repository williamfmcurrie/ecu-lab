/**
 * Chassis dyno cell. Wheel and roller speed, body pitch, vibration and exhaust
 * flames all read the live pull — this file does not simulate the engine.
 */

import React, { useEffect, useRef, useState } from 'react';

import * as THREE from 'three';

import { scene3d } from '../theme.js';
import { buildCar } from './carMesh.js';
import { chassisFor } from './chassis.js';
import { disposeObject, disposeRenderer } from './dispose.js';
import { buildDynoBay } from './dynoBay.js';
import { loadCar } from './loadCar.js';
import { addStudioLights, applyStudioEnvironment, createStageRenderer, fitRenderer } from './renderer.js';
import { canUseWebGL } from './webgl.js';

import styles from './DynoStage.module.css';

const CAMERAS = [
  { id: 'three-quarter', label: '3/4', yaw: 0.72, pitch: 0.26, radius: 6.6 },
  { id: 'side', label: 'SIDE', yaw: 1.57, pitch: 0.16, radius: 6.2 },
  { id: 'rear', label: 'REAR', yaw: 3.05, pitch: 0.2, radius: 5.8 },
];

/**
 * @param {object} props
 * @param {string|null} props.presetId
 * @param {number} [props.bodyIdx]
 * @param {number} [props.driveIdx]
 * @param {boolean} [props.turboOn]
 * @param {number} props.rpm
 * @param {number} [props.redline]
 * @param {boolean} props.running
 * @param {string|null} [props.phase]
 * @param {number} [props.loadKpa]
 * @param {number} [props.gearRatio]
 * @param {number} [props.finalDrive]
 * @returns {React.ReactElement}
 */
export function DynoStage({
  presetId, bodyIdx = 0, driveIdx = 0, turboOn = false,
  rpm, redline = 7000, running, phase = null, loadKpa = 100,
  gearRatio = 1.2, finalDrive = 4.2,
}) {
  const canvasRef = useRef(/** @type {HTMLCanvasElement|null} */ (null));
  const live = useRef({ rpm, redline, running, phase, loadKpa, gearRatio, finalDrive, presetId, bodyIdx, driveIdx, turboOn });
  live.current = { rpm, redline, running, phase, loadKpa, gearRatio, finalDrive, presetId, bodyIdx, driveIdx, turboOn };
  const [webgl] = useState(() => canUseWebGL());
  const [cam, setCam] = useState(0);
  const camRef = useRef(0);
  camRef.current = cam;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !webgl) return undefined;

    const renderer = createStageRenderer(canvas);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(scene3d.dynoWall);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 40);
    const disposeEnv = applyStudioEnvironment(renderer, scene);
    addStudioLights(scene, { sky: scene3d.workshopLamp, ground: scene3d.epoxy, key: scene3d.ledStrip });

    const bay = buildDynoBay(scene);

    const specNow = () => chassisFor({
      presetId: live.current.presetId, bodyIdx: live.current.bodyIdx,
      driveIdx: live.current.driveIdx, turboOn: live.current.turboOn,
    });

    let spec = specNow();
    let car = buildCar(spec);
    scene.add(car.group);
    bay.placeFor(spec, car.drivenZ, car.wheelRadius);
    let flames = makeFlames();
    scene.add(flames);
    let builtKey = keyOf(spec);
    let loadGen = 0;

    const swapCar = (nextSpec) => {
      const gen = ++loadGen;
      loadCar(nextSpec).then((next) => {
        if (gen !== loadGen) return;
        scene.remove(car.group);
        disposeObject(car.group);
        car = next;
        scene.add(car.group);
        const box = new THREE.Box3().setFromObject(car.group);
        bay.placeFor(nextSpec, car.drivenZ, car.wheelRadius, box.max.z);
        builtKey = keyOf(nextSpec);
      });
    };
    swapCar(spec);

    const resize = () => fitRenderer(canvas, renderer, camera);
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let raf = 0;
    let last = performance.now();
    let wheelAngle = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = live.current;
      spec = specNow();
      if (keyOf(spec) !== builtKey) {
        builtKey = keyOf(spec);
        swapCar(spec);
      }

      const wheelRpm = s.running
        ? s.rpm / Math.max(0.4, s.gearRatio * s.finalDrive)
        : 0;
      const omega = (wheelRpm * Math.PI * 2) / 60;
      wheelAngle += omega * dt;
      for (const spinner of car.spinners) spinner.rotation.x = wheelAngle;
      const rollers = bay.getRollers();
      const rollerR = rollers[0]?.geometry?.parameters?.radius ?? 0.12;
      const rollerOmega = omega * (car.wheelRadius / rollerR);
      for (const roller of rollers) roller.rotation.y = rollerOmega * (now / 1000);

      bay.fanBlades.rotation.z += dt * (s.running ? 18 : 4);

      const load = s.running ? Math.min(1, s.loadKpa / 100) : 0;
      const squat = s.running && s.phase === 'sweep' ? 0.03 * load : 0;
      const vibe = s.running ? Math.sin(now * 0.06) * (0.002 + (s.rpm / 9000) * 0.006) : 0;
      const recoil = s.phase === 'spooldown' ? -0.02 : 0;
      car.body.rotation.x = squat + recoil;
      car.body.position.y = vibe;
      const roller = bay.getRollers()[0];
      const rollerTop = roller ? roller.position.y + (roller.userData.radius ?? 0.12) : 0.12;
      car.group.position.y = rollerTop;

      const limiter = s.running && s.rpm > s.redline * 0.97;
      const overrun = s.phase === 'spooldown';
      flames.visible = limiter || overrun;
      if (flames.visible) {
        flames.position.copy(car.exhaust);
        car.group.localToWorld(flames.position);
        flames.scale.setScalar(0.7 + Math.random() * 0.6);
      }

      const view = CAMERAS[camRef.current] || CAMERAS[0];
      camera.position.set(
        Math.sin(view.yaw) * view.radius,
        1.15 + view.pitch * 2.1,
        Math.cos(view.yaw) * view.radius,
      );
      camera.lookAt(0, 0.7, -0.4);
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

  return (
    <div className={styles.stage} data-testid="dyno-3d">
      {webgl ? (
        <canvas ref={canvasRef} className={styles.canvas} aria-label="3D chassis dyno cell" />
      ) : (
        <div className={styles.fallback}>Chassis dyno</div>
      )}
      <div className={styles.cams}>
        {CAMERAS.map((c, i) => (
          <button
            key={c.id}
            type="button"
            className={styles.cam}
            data-on={cam === i ? 'true' : 'false'}
            onClick={() => setCam(i)}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** @param {import('./chassis.js').ChassisSpec} spec */
function keyOf(spec) {
  return `${spec.id}|${spec.family}|${spec.drive}`;
}

function makeFlames() {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.28, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(scene3d.flameCore) }),
  );
  core.rotation.x = Math.PI / 2;
  const outer = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.42, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(scene3d.flame), transparent: true, opacity: 0.75 }),
  );
  outer.rotation.x = Math.PI / 2;
  outer.position.z = -0.06;
  group.add(core, outer);
  group.visible = false;
  return group;
}
