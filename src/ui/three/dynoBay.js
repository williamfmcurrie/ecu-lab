/**
 * Pro dyno bay: recessed roller pit, cooling fan, exhaust hose, ratchet straps,
 * shop props and the Honda ECU Lab wall banner.
 */

import * as THREE from 'three';

import { scene3d } from '../theme.js';
import { makeBannerMesh } from './banner.js';

/**
 * @param {THREE.Scene} scene
 * @returns {{
 *   rollers: THREE.Mesh[],
 *   fanBlades: THREE.Object3D,
   *   placeFor: (spec: import('./chassis.js').ChassisSpec, drivenZ: number, wheelRadius: number, noseZ?: number) => void,
 *   getRollers: () => THREE.Mesh[],
 * }}
 */
export function buildDynoBay(scene) {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 16),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(scene3d.epoxy), roughness: 0.28, metalness: 0.35, envMapIntensity: 0.8,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.acoustic), roughness: 0.92 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 6.2), wallMat);
  back.position.set(0, 3.1, -6.2);
  scene.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(12, 6.2), wallMat);
  left.position.set(-7.2, 3.1, -0.4);
  left.rotation.y = Math.PI / 2;
  scene.add(left);

  const banner = makeBannerMesh(5.2, 1.3);
  banner.position.set(0, 2.55, -6.15);
  scene.add(banner);

  for (const x of [-2.6, 0, 2.6]) {
    const led = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.05, 0.18),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(scene3d.ledStrip),
        emissive: new THREE.Color(scene3d.ledStrip),
        emissiveIntensity: 1.15,
      }),
    );
    led.position.set(x, 3.55, 0.2);
    scene.add(led);
    const light = new THREE.PointLight(scene3d.ledStrip, 0.55, 9);
    light.position.set(x, 3.4, 0.2);
    scene.add(light);
  }

  const pit = new THREE.Group();
  scene.add(pit);

  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 1.05, 0.48),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.toolChest), roughness: 0.4, metalness: 0.25 }),
  );
  chest.position.set(-3.4, 0.52, -4.6);
  chest.castShadow = true;
  scene.add(chest);

  const cart = new THREE.Group();
  const cartTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.04, 0.45),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.laptopCart), metalness: 0.4, roughness: 0.4 }),
  );
  cartTop.position.y = 0.85;
  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.28, 0.03),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(scene3d.glassDeep),
      emissive: new THREE.Color(scene3d.electronBlue),
      emissiveIntensity: 0.45,
    }),
  );
  screen.position.set(0, 1.05, -0.05);
  cart.add(cartTop, screen);
  cart.position.set(3.3, 0, -4.4);
  scene.add(cart);

  const telemetry = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 0.75),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(scene3d.glassDeep),
      emissive: new THREE.Color(scene3d.ledStrip),
      emissiveIntensity: 0.25,
    }),
  );
  telemetry.position.set(3.4, 2.3, -6.14);
  scene.add(telemetry);

  const fan = buildFan();
  scene.add(fan.group);

  const hose = buildHose();
  scene.add(hose);

  const straps = new THREE.Group();
  scene.add(straps);

  /** @type {THREE.Mesh[]} */
  let rollers = [];

  /**
   * @param {import('./chassis.js').ChassisSpec} spec
   * @param {number} drivenZ
   * @param {number} wheelRadius
   * @param {number} [noseZ]
   */
  const placeFor = (spec, drivenZ, wheelRadius, noseZ = spec.length * 0.5) => {
    while (pit.children.length) pit.remove(pit.children[0]);
    while (straps.children.length) straps.remove(straps.children[0]);
    rollers = [];

    const pitW = spec.track + 1.1;
    const pitL = 1.35;
    const pitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(pitW, 0.22, pitL),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.dynoPit), roughness: 0.55, metalness: 0.3 }),
    );
    pitMesh.position.set(0, -0.12, drivenZ);
    pit.add(pitMesh);

    const stripe = (z) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(pitW + 0.3, 0.16),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.hazard), roughness: 0.6 }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, 0.005, z);
      pit.add(mesh);
    };
    stripe(drivenZ + pitL * 0.55);
    stripe(drivenZ - pitL * 0.55);

    const rollerR = Math.max(0.11, wheelRadius * 0.38);
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(scene3d.knurl), metalness: 0.85, roughness: 0.28,
    });
    for (const dz of [-rollerR * 1.15, rollerR * 1.15]) {
      const roller = new THREE.Mesh(
        new THREE.CylinderGeometry(rollerR, rollerR, spec.track + 0.5, 28),
        mat,
      );
      roller.rotation.z = Math.PI / 2;
      roller.position.set(0, rollerR, drivenZ + dz);
      roller.userData.radius = rollerR;
      roller.castShadow = true;
      pit.add(roller);
      rollers.push(roller);
    }

    const rampMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(scene3d.diamond), metalness: 0.55, roughness: 0.4,
    });
    for (const z of [drivenZ + pitL * 0.85, drivenZ - pitL * 0.85]) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(pitW, 0.04, 0.45), rampMat);
      ramp.position.set(0, 0.02, z);
      pit.add(ramp);
    }

    const strapMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.strapRed), roughness: 0.55 });
    const ringMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.chrome), metalness: 0.8, roughness: 0.3 });
    for (const z of [spec.wheelbase * 0.42, -spec.wheelbase * 0.42]) {
      for (const side of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 8, 16), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(side * (spec.track * 0.55), 0.02, z);
        straps.add(ring);
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.85), strapMat);
        strap.position.set(side * spec.track * 0.38, 0.28, z);
        strap.rotation.x = z > 0 ? 0.55 : -0.55;
        straps.add(strap);
      }
    }

    fan.group.position.set(0, 0, noseZ + 1.15);
    hose.position.set(0.38, 0.22, -(Math.abs(noseZ)) - 0.15);
  };

  return { rollers, fanBlades: fan.blades, placeFor, getRollers: () => rollers };
}

function buildFan() {
  const group = new THREE.Group();
  const shroud = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.05, 10, 28),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.fanShroud), metalness: 0.6, roughness: 0.35 }),
  );
  shroud.position.y = 0.62;
  group.add(shroud);
  const cage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, 0.12, 24, 1, true),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(scene3d.fanShroud), metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide, wireframe: true,
    }),
  );
  cage.rotation.x = Math.PI / 2;
  cage.position.y = 0.62;
  group.add(cage);

  const blades = new THREE.Group();
  blades.position.y = 0.62;
  const bladeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.chrome), metalness: 0.7, roughness: 0.3 });
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.02), bladeMat);
    blade.position.y = 0.2;
    const arm = new THREE.Group();
    arm.rotation.z = (i / 5) * Math.PI * 2;
    arm.add(blade);
    blades.add(arm);
  }
  group.add(blades);

  const stand = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.55, 0.12),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.trim), metalness: 0.4, roughness: 0.45 }),
  );
  stand.position.y = 0.28;
  group.add(stand);
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.06, 0.45),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.plastic), roughness: 0.6 }),
  );
  base.position.y = 0.03;
  group.add(base);
  return { group, blades };
}

function buildHose() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.15, 0.05, -0.45),
    new THREE.Vector3(0.55, 0.2, -1.1),
    new THREE.Vector3(1.4, 0.55, -2.2),
  ]);
  const mesh = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 24, 0.09, 10, false),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(scene3d.hose), roughness: 0.7, metalness: 0.15 }),
  );
  return mesh;
}
