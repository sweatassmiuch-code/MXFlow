import * as THREE from 'three';

const red = new THREE.MeshStandardMaterial({ color: 0xd22a1e, roughness: 0.55, metalness: 0.05 });
const redDeep = new THREE.MeshStandardMaterial({ color: 0xa01d14, roughness: 0.6, metalness: 0.05 });
const black = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.7, metalness: 0.05 });
const blackSoft = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.85 });
const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.45, metalness: 0.05 });
const visorMat = new THREE.MeshStandardMaterial({ color: 0x090a0c, roughness: 0.12, metalness: 0.7 });
const helmetMat = new THREE.MeshStandardMaterial({ color: 0xd22a1e, roughness: 0.35, metalness: 0.12, flatShading: true });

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
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 8), material);
  m.position.copy(_a).addScaledVector(_dir, 0.5);
  m.quaternion.setFromUnitVectors(UP, _dir.normalize());
  m.castShadow = true;
  return m;
}

function boltGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0.07, 0.30);
  s.lineTo(-0.11, 0.03);
  s.lineTo(0.0, 0.03);
  s.lineTo(-0.08, -0.30);
  s.lineTo(0.13, 0.05);
  s.lineTo(0.01, 0.05);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

export function buildRider() {
  const root = new THREE.Group();
  const figure = new THREE.Group();
  root.add(figure);

  figure.add(box(0.30, 0.24, 0.40, black, -0.14, 1.10, 0));
  figure.add(box(0.31, 0.08, 0.42, red, -0.14, 1.20, 0));

  const torso = new THREE.Group();
  torso.position.set(-0.06, 1.26, 0);
  torso.rotation.z = -0.32;
  figure.add(torso);

  torso.add(box(0.34, 0.54, 0.42, black, 0, 0.26, 0));
  torso.add(box(0.36, 0.16, 0.44, red, 0, 0.46, 0));
  torso.add(box(0.36, 0.10, 0.44, redDeep, 0, 0.09, 0));
  torso.add(box(0.355, 0.28, 0.02, red, 0, 0.28, 0.212));
  torso.add(box(0.355, 0.28, 0.02, red, 0, 0.28, -0.212));

  const boltGeo = boltGeometry();
  const boltFront = new THREE.Mesh(boltGeo, white);
  boltFront.rotation.y = Math.PI / 2;
  boltFront.position.set(0.176, 0.28, 0);
  boltFront.scale.setScalar(0.62);
  torso.add(boltFront);

  const boltBack = new THREE.Mesh(boltGeo, white);
  boltBack.rotation.y = -Math.PI / 2;
  boltBack.position.set(-0.176, 0.28, 0);
  boltBack.scale.setScalar(0.62);
  torso.add(boltBack);

  const head = new THREE.Group();
  head.position.set(0.02, 0.60, 0);
  torso.add(head);

  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.185, 1), helmetMat);
  shell.scale.set(1.0, 0.97, 0.94);
  shell.castShadow = true;
  head.add(shell);
  head.add(box(0.10, 0.13, 0.27, visorMat, 0.145, -0.01, 0));
  head.add(box(0.14, 0.09, 0.24, helmetMat, 0.13, -0.13, 0));
  const peak = box(0.17, 0.035, 0.28, helmetMat, 0.18, 0.12, 0);
  peak.rotation.z = 0.22;
  head.add(peak);
  head.add(box(0.03, 0.05, 0.19, white, 0.0, 0.17, 0));

  figure.add(tube(-0.02, 1.52, 0.16, 0.0, 1.62, 0.04, 0.07, black, 6));

  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? 1 : -1;
    figure.add(tube(-0.02, 1.54, 0.16 * s, 0.30, 1.36, 0.30 * s, 0.085, black));
    figure.add(box(0.14, 0.14, 0.12, blackSoft, 0.30, 1.36, 0.30 * s));
    figure.add(tube(0.30, 1.36, 0.30 * s, 0.60, 1.24, 0.33 * s, 0.07, red));
    figure.add(box(0.13, 0.11, 0.11, blackSoft, 0.62, 1.23, 0.33 * s));

    figure.add(tube(-0.10, 1.06, 0.15 * s, 0.26, 0.80, 0.24 * s, 0.10, black));
    figure.add(box(0.17, 0.17, 0.17, red, 0.27, 0.79, 0.24 * s));
    figure.add(tube(0.27, 0.78, 0.24 * s, -0.02, 0.52, 0.26 * s, 0.075, black));
    figure.add(box(0.36, 0.17, 0.17, white, 0.06, 0.47, 0.26 * s));
    figure.add(box(0.38, 0.05, 0.18, black, 0.06, 0.40, 0.26 * s));
  }

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  return { root, torso, head };
}
