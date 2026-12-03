import * as THREE from 'three';

// ---------------------------------------------------------------- Materialien
const red = new THREE.MeshStandardMaterial({ color: 0xd22a1e, roughness: 0.55, metalness: 0.05 });
const redDeep = new THREE.MeshStandardMaterial({ color: 0x9e1c13, roughness: 0.6, metalness: 0.05 });
const black = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.72, metalness: 0.05 });
const blackSoft = new THREE.MeshStandardMaterial({ color: 0x26282d, roughness: 0.85 });
const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.45, metalness: 0.05 });
const visorMat = new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: 0.1, metalness: 0.7 });
const helmetMat = new THREE.MeshStandardMaterial({ color: 0xd22a1e, roughness: 0.32, metalness: 0.12, flatShading: true });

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

// Sitzender Fahrer. Ursprung = Bodenkontakt (y = 0), damit die Figur
// zusammen mit dem Bike auf der Strecke sitzt und niemals darunter liegt.
export function buildRider() {
  const root = new THREE.Group();
  const figure = new THREE.Group();
  root.add(figure);

  // ---------------------------------------------------------------- Becken
  figure.add(box(0.27, 0.20, 0.30, black, -0.16, 0.98, 0));
  figure.add(box(0.28, 0.06, 0.31, red, -0.16, 1.07, 0));

  // ---------------------------------------------------------------- Torso
  const torso = new THREE.Group();
  torso.position.set(-0.10, 1.05, 0);
  torso.rotation.z = -0.42;
  figure.add(torso);

  torso.add(box(0.30, 0.40, 0.30, black, 0.05, 0.19, 0));
  torso.add(box(0.315, 0.13, 0.315, red, 0.05, 0.34, 0));
  torso.add(box(0.315, 0.08, 0.315, redDeep, 0.05, 0.04, 0));
  torso.add(box(0.31, 0.22, 0.02, red, 0.05, 0.19, 0.155));
  torso.add(box(0.31, 0.22, 0.02, red, 0.05, 0.19, -0.155));

  const boltGeo = boltGeometry();
  const boltFront = new THREE.Mesh(boltGeo, white);
  boltFront.rotation.y = Math.PI / 2;
  boltFront.position.set(0.205, 0.19, 0);
  boltFront.scale.setScalar(0.5);
  torso.add(boltFront);

  const boltBack = new THREE.Mesh(boltGeo, white);
  boltBack.rotation.y = -Math.PI / 2;
  boltBack.position.set(-0.105, 0.19, 0);
  boltBack.scale.setScalar(0.5);
  torso.add(boltBack);

  // ---------------------------------------------------------------- Kopf
  const head = new THREE.Group();
  head.position.set(0.15, 0.47, 0);
  torso.add(head);

  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.148, 1), helmetMat);
  shell.scale.set(1.03, 0.99, 0.94);
  shell.castShadow = true;
  head.add(shell);

  head.add(box(0.09, 0.11, 0.215, visorMat, 0.118, 0.005, 0));
  head.add(box(0.115, 0.075, 0.195, helmetMat, 0.105, -0.10, 0));
  const peak = box(0.14, 0.03, 0.225, helmetMat, 0.145, 0.10, 0);
  peak.rotation.z = 0.22;
  head.add(peak);
  head.add(box(0.045, 0.04, 0.16, white, 0.025, 0.132, 0));

  // ---------------------------------------------------------------- Arme (Haende am Lenker)
  for (const s of [1, -1]) {
    figure.add(tube(0.02, 1.38, 0.13 * s, 0.14, 1.25, 0.22 * s, 0.064, black));
    figure.add(box(0.11, 0.11, 0.10, redDeep, 0.15, 1.24, 0.225 * s));
    figure.add(tube(0.16, 1.23, 0.23 * s, 0.32, 1.15, 0.30 * s, 0.052, red));
    figure.add(box(0.10, 0.10, 0.09, blackSoft, 0.35, 1.14, 0.315 * s));
    figure.add(box(0.06, 0.055, 0.13, blackSoft, 0.35, 1.14, 0.315 * s));
  }

  // ---------------------------------------------------------------- Beine (aussen am Bike vorbei, Fuesse auf den Rasten)
  for (const s of [1, -1]) {
    figure.add(tube(-0.13, 0.93, 0.15 * s, 0.03, 0.74, 0.26 * s, 0.088, black));
    figure.add(box(0.15, 0.14, 0.15, red, 0.03, 0.73, 0.265 * s));
    figure.add(tube(0.03, 0.71, 0.26 * s, -0.09, 0.46, 0.235 * s, 0.072, black));
    figure.add(box(0.27, 0.13, 0.14, white, -0.10, 0.42, 0.23 * s));
    figure.add(box(0.29, 0.04, 0.15, black, -0.10, 0.355, 0.23 * s));
  }

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  return { root, torso, head };
}
