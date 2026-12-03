import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const plasticRed = new THREE.MeshStandardMaterial({ color: 0xd62a1e, roughness: 0.45, metalness: 0.1 });
const matteBlack = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.7, metalness: 0.15 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.95 });
const metal = new THREE.MeshStandardMaterial({ color: 0xa9b0b8, roughness: 0.35, metalness: 0.85 });
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x353a42, roughness: 0.5, metalness: 0.6 });
const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();

function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function tube(ax, ay, az, bx, by, bz, r, material, seg) {
  _a.set(ax, ay, az);
  _b.set(bx, by, bz);
  _dir.subVectors(_b, _a);
  const len = _dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 10), material);
  m.position.copy(_a).addScaledVector(_dir, 0.5);
  m.quaternion.setFromUnitVectors(UP, _dir.normalize());
  m.castShadow = true;
  return m;
}

function wheel(radius, width) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.84, radius * 0.17, 8, 22), rubber);
  tire.castShadow = true;
  g.add(tire);
  g.add(new THREE.Mesh(new THREE.TorusGeometry(radius * 0.66, radius * 0.045, 6, 20), metal));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, width, 10), darkMetal);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < 6; i++) {
    const spoke = box(radius * 1.3, 0.014, 0.014, metal, 0, 0, 0);
    spoke.rotation.z = (i * Math.PI) / 6;
    g.add(spoke);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const knob = box(radius * 0.13, radius * 0.11, width * 1.15, rubber,
      Math.cos(a) * radius * 0.98, Math.sin(a) * radius * 0.98, 0);
    knob.rotation.z = a;
    g.add(knob);
  }
  return g;
}

export function buildBike() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const rearWheel = wheel(0.35, 0.12);
  rearWheel.position.set(-0.74, 0.35, 0);
  body.add(rearWheel);

  const steer = new THREE.Group();
  steer.position.set(0.62, 1.06, 0);
  body.add(steer);

  const frontWheel = wheel(0.37, 0.10);
  frontWheel.position.set(0.16, -0.69, 0);
  steer.add(frontWheel);

  steer.add(tube(0.02, -0.04, 0.10, 0.16, -0.69, 0.10, 0.038, metal));
  steer.add(tube(0.02, -0.04, -0.10, 0.16, -0.69, -0.10, 0.038, metal));
  steer.add(box(0.10, 0.08, 0.28, darkMetal, 0.02, 0.02, 0));
  steer.add(tube(0.04, 0.20, -0.34, 0.04, 0.20, 0.34, 0.025, darkMetal, 8));
  steer.add(box(0.07, 0.06, 0.11, matteBlack, 0.04, 0.20, 0.31));
  steer.add(box(0.07, 0.06, 0.11, matteBlack, 0.04, 0.20, -0.31));
  const plate = box(0.04, 0.26, 0.26, white, 0.10, 0.14, 0);
  plate.rotation.z = -0.3;
  steer.add(plate);
  const fenderFront = box(0.50, 0.05, 0.22, plasticRed, 0.26, -0.22, 0);
  fenderFront.rotation.z = -0.2;
  steer.add(fenderFront);

  body.add(box(0.40, 0.38, 0.30, darkMetal, -0.02, 0.56, 0));
  body.add(box(0.22, 0.24, 0.26, metal, 0.14, 0.64, 0));
  body.add(tube(-0.36, 0.80, 0.09, 0.46, 0.98, 0.09, 0.035, metal));
  body.add(tube(-0.36, 0.80, -0.09, 0.46, 0.98, -0.09, 0.035, metal));
  body.add(tube(-0.22, 0.54, 0.10, -0.74, 0.35, 0.10, 0.045, darkMetal));
  body.add(tube(-0.22, 0.54, -0.10, -0.74, 0.35, -0.10, 0.045, darkMetal));
  body.add(tube(-0.30, 0.98, 0, -0.50, 0.55, 0, 0.055, darkMetal));

  const tank = box(0.44, 0.28, 0.36, plasticRed, 0.14, 1.0, 0);
  tank.rotation.z = -0.12;
  body.add(tank);
  body.add(box(0.30, 0.32, 0.05, plasticRed, 0.16, 0.92, 0.19));
  body.add(box(0.30, 0.32, 0.05, plasticRed, 0.16, 0.92, -0.19));

  const seat = box(0.64, 0.10, 0.28, matteBlack, -0.34, 1.12, 0);
  seat.rotation.z = 0.05;
  body.add(seat);

  const fenderRear = box(0.58, 0.05, 0.22, plasticRed, -0.80, 1.04, 0);
  fenderRear.rotation.z = 0.24;
  body.add(fenderRear);

  body.add(tube(-0.10, 0.72, 0.17, -0.78, 0.94, 0.19, 0.055, metal));
  body.add(box(0.16, 0.10, 0.10, darkMetal, -0.82, 0.94, 0.19));

  body.add(box(0.12, 0.04, 0.20, metal, -0.12, 0.52, 0.24));
  body.add(box(0.12, 0.04, 0.20, metal, -0.12, 0.52, -0.24));

  body.add(box(0.22, 0.22, 0.03, white, -0.44, 0.95, 0.17));
  body.add(box(0.22, 0.22, 0.03, white, -0.44, 0.95, -0.17));

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  return { root, body, steer, frontWheel, rearWheel };
}

export function loadBikeGLB(parent, proceduralRoot, url, options) {
  const opts = options || {};
  const yaw = opts.yaw || 0;
  const loader = new GLTFLoader();
  loader.load(
    url,
    (gltf) => {
      const model = gltf.scene;
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      const wrap = new THREE.Group();
      model.rotation.y = yaw;
      wrap.add(model);
      wrap.updateMatrixWorld(true);

      let bb = new THREE.Box3().setFromObject(wrap);
      const size = bb.getSize(new THREE.Vector3());
      const longest = Math.max(size.x, size.z, 0.001);
      model.scale.setScalar(2.2 / longest);

      wrap.updateMatrixWorld(true);
      bb = new THREE.Box3().setFromObject(wrap);
      model.position.x -= (bb.min.x + bb.max.x) / 2;
      model.position.z -= (bb.min.z + bb.max.z) / 2;
      model.position.y -= bb.min.y;

      parent.add(wrap);
      if (proceduralRoot) proceduralRoot.visible = false;
      console.info('[MXFlow] GLB-Bike geladen:', url);
    },
    undefined,
    () => {
      console.info('[MXFlow] Kein GLB unter ' + url + ' - prozedurales Bike bleibt aktiv.');
    }
  );
}
