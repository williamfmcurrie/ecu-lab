/**
 * Chassis dyno cell. Wheel and roller speed, body pitch, vibration and exhaust
 * flames all read the live pull — this file does not simulate the engine.
 */

import React, { useEffect, useRef, useState } from 'react';

import * as THREE from 'three';

import { scene3d } from '../theme.js';
import { buildCar, buildDynoRollers } from './carMesh.js';
import { chassisFor } from './chassis.js';
import { disposeObject, disposeRenderer } from './dispose.js';
import { addStudioLights, applyStudioEnvironment, createStageRenderer, fitRenderer } from './renderer.js';
import { canUseWebGL } from './webgl.js';

import styles from './DynoStage.module.css';

const CAMERAS = [
  { id: 'three-quarter', label: '3/4', yaw: 0.85, pitch: 0.32, radius: 6.4 },
  { id: 'side', label: 'SIDE', yaw: 1.57, pitch: 0.18, radius: 6.0 },
  { id: 'rear', label: 'REAR', yaw: 3.05, pitch: 0.22, radius: 5.6 },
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
    addStudioLights(scene, { sky: scene3d.workshopLamp, ground: scene3d.dynoFloor, key: scene3d.workshopLamp });

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.concrete), roughness: 0.88, metalness: 0.04 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const pit = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.18, 1.4),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.dynoPit), roughness: 0.6 }),
    );
    pit.position.set(0, -0.02, 0);
    scene.add(pit);

    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 6),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.dynoWall), roughness: 0.9 }),
    );
    wall.position.set(0, 3, -6);
    scene.add(wall);

    for (const x of [-2.4, 2.4]) {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.06, 0.3),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(scene3d.workshopLamp),
          emissive: new THREE.Color(scene3d.workshopLamp),
          emissiveIntensity: 0.9,
        }),
      );
      lamp.position.set(x, 3.4, 0.4);
      scene.add(lamp);
    }

    const specNow = () => chassisFor({
      presetId: live.current.presetId, bodyIdx: live.current.bodyIdx,
      driveIdx: live.current.driveIdx, turboOn: live.current.turboOn,
    });

    let spec = specNow();
    let car = buildCar(spec);
    scene.add(car.group);
    let rollers = placeRollers(scene, spec);
    let straps = placeStraps(scene, spec);
    let flames = makeFlames();
    scene.add(flames);
    let builtKey = keyOf(spec);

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
      const nextKey = keyOf(spec);
      if (nextKey !== builtKey) {
        scene.remove(car.group);
        disposeObject(car.group);
        scene.remove(rollers.group);
        disposeObject(rollers.group);
        scene.remove(straps);
        disposeObject(straps);
        car = buildCar(spec);
        scene.add(car.group);
        rollers = placeRollers(scene, spec);
        straps = placeStraps(scene, spec);
        builtKey = nextKey;
      }

      const wheelRpm = s.running
        ? s.rpm / Math.max(0.4, s.gearRatio * s.finalDrive)
        : 0;
      const omega = (wheelRpm * Math.PI * 2) / 60;
      wheelAngle += omega * dt;
      for (const spinner of car.spinners) spinner.rotation.x = wheelAngle;
      const rollerOmega = omega * (car.wheelRadius / 0.11);
      for (const roller of rollers.rollers) roller.rotation.y = rollerOmega * (now / 1000);

      const load = s.running ? Math.min(1, s.loadKpa / 100) : 0;
      const squat = s.running && s.phase === 'sweep' ? 0.035 * load : 0;
      const vibe = s.running ? Math.sin(now * 0.06) * (0.002 + (s.rpm / 9000) * 0.006) : 0;
      const recoil = s.phase === 'spooldown' ? -0.02 : 0;
      car.body.rotation.x = squat + recoil;
      car.body.position.y = vibe;
      car.group.position.y = 0.12;

      const limiter = s.running && s.rpm > s.redline * 0.97;
      const overrun = s.phase === 'spooldown';
      flames.visible = limiter || overrun;
      if (flames.visible) {
        flames.position.copy(car.exhaust);
        flames.position.y += 0.11;
        flames.scale.setScalar(0.7 + Math.random() * 0.6);
        flames.rotation.z = Math.random() * 0.4;
      }

      const view = CAMERAS[camRef.current] || CAMERAS[0];
      camera.position.set(
        Math.sin(view.yaw) * view.radius,
        1.05 + view.pitch * 2.0,
        Math.cos(view.yaw) * view.radius,
      );
      camera.lookAt(0, 0.55, 0);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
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
  return `${spec.id}|${spec.paint}|${spec.fmic}|${spec.drive}`;
}

/**
 * @param {THREE.Scene} scene
 * @param {import('./chassis.js').ChassisSpec} spec
 */
function placeRollers(scene, spec) {
  const z = spec.drive === 'rwd' ? -spec.wheelbase * 0.5 : spec.wheelbase * 0.5;
  const built = buildDynoRollers(z, spec.track);
  if (spec.drive === 'awd') {
    const rear = buildDynoRollers(-spec.wheelbase * 0.5, spec.track);
    built.group.add(rear.group);
    built.rollers.push(...rear.rollers);
  }
  scene.add(built.group);
  return built;
}

/**
 * @param {THREE.Scene} scene
 * @param {import('./chassis.js').ChassisSpec} spec
 */
function placeStraps(scene, spec) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.strap), roughness: 0.55 });
  for (const z of [spec.wheelbase * 0.42, -spec.wheelbase * 0.42]) {
    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.7), mat);
      strap.position.set(side * spec.track * 0.42, 0.22, z);
      strap.rotation.x = z > 0 ? 0.5 : -0.5;
      group.add(strap);
    }
  }
  scene.add(group);
  return group;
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
