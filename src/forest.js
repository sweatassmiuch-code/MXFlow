import * as THREE from 'three';

// Wald rund um die Strecke: Fichten, Laubbaeume, Buesche. Alles als
// InstancedMesh, damit ein paar tausend Pflanzen nur vier Zeichenaufrufe kosten.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildForest(scene, o) {
  const rnd = seeded(20261204);
  const { groundHeight, trackInfo, TRACK_HALF, ARENA_X, ARENA_Z } = o;

  const spruce = [];
  const broad = [];
  const bushes = [];
  const maxX = ARENA_X - 10, maxZ = ARENA_Z - 10;

  for (let i = 0; i < 12000; i++) {
    if (spruce.length + broad.length > 1500) break;
    const x = (rnd() * 2 - 1) * maxX;
    const z = (rnd() * 2 - 1) * maxZ;
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 4.2) continue;
    const y = groundHeight(x, z);
    const roll = rnd();

    // direkt am Streckenrand nur niedriges Gebuesch, damit man die Linie sieht
    if (d < TRACK_HALF + 9 && roll < 0.75) {
      bushes.push({ x, y, z, s: 0.7 + rnd() * 1.1, rot: rnd() * 6.28, c: rnd() });
      continue;
    }
    const item = { x, y, z, s: 0.72 + rnd() * 0.75, rot: rnd() * 6.28, c: rnd() };
    if (roll < 0.62) spruce.push(item); else broad.push(item);
  }

  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const coneGeo = new THREE.ConeGeometry(1, 1, 12);
  coneGeo.translate(0, 0.5, 0);
  const ballGeo = new THREE.IcosahedronGeometry(1, 2);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spruce.length + broad.length);
  const conifers = new THREE.InstancedMesh(coneGeo, leafMat, spruce.length * 2);
  const leafs = new THREE.InstancedMesh(ballGeo, leafMat, broad.length * 2);

  let ti = 0;
  spruce.forEach((t, i) => {
    const h = (7 + t.s * 6);
    q.setFromAxisAngle(up, t.rot);
    pos.set(t.x, t.y - 0.2, t.z);
    scl.set(0.85 + t.s * 0.45, h * 0.55, 0.85 + t.s * 0.45);
    m4.compose(pos, q, scl);
    trunks.setMatrixAt(ti++, m4);
    // Nadelbaum in zwei Etagen: unten breite Aeste, oben die Spitze
    col.setHSL(0.30 + t.c * 0.05, 0.34 + t.c * 0.14, 0.09 + t.c * 0.06);
    pos.set(t.x, t.y + h * 0.24, t.z);
    scl.set(1.45 + t.s * 1.15, h * 0.55, 1.45 + t.s * 1.15);
    m4.compose(pos, q, scl);
    conifers.setMatrixAt(i * 2, m4);
    conifers.setColorAt(i * 2, col);
    pos.set(t.x, t.y + h * 0.52, t.z);
    scl.set(1.0 + t.s * 0.75, h * 0.48, 1.0 + t.s * 0.75);
    m4.compose(pos, q, scl);
    conifers.setMatrixAt(i * 2 + 1, m4);
    col.setHSL(0.30 + t.c * 0.05, 0.36 + t.c * 0.14, 0.11 + t.c * 0.07);
    conifers.setColorAt(i * 2 + 1, col);
    col.setHSL(0.07, 0.3, 0.15 + t.c * 0.05);
    trunks.setColorAt(ti - 1, col);
  });

  broad.forEach((t, i) => {
    const h = (6 + t.s * 6);
    q.setFromAxisAngle(up, t.rot);
    pos.set(t.x, t.y - 0.2, t.z);
    scl.set(0.85 + t.s * 0.4, h * 0.62, 0.85 + t.s * 0.4);
    m4.compose(pos, q, scl);
    trunks.setMatrixAt(ti++, m4);
    // Laubbaum: zwei versetzte Kronen, damit die Silhouette nicht kugelrund ist
    const r = 1.9 + t.s * 1.5;
    col.setHSL(0.23 + t.c * 0.07, 0.42 + t.c * 0.16, 0.17 + t.c * 0.11);
    pos.set(t.x, t.y + h * 0.82, t.z);
    scl.set(r, r * 0.8, r);
    m4.compose(pos, q, scl);
    leafs.setMatrixAt(i * 2, m4);
    leafs.setColorAt(i * 2, col);
    col.setHSL(0.24 + t.c * 0.07, 0.44 + t.c * 0.16, 0.2 + t.c * 0.1);
    pos.set(t.x + Math.cos(t.rot) * r * 0.5, t.y + h * 0.64, t.z + Math.sin(t.rot) * r * 0.5);
    scl.set(r * 0.72, r * 0.6, r * 0.72);
    m4.compose(pos, q, scl);
    leafs.setMatrixAt(i * 2 + 1, m4);
    leafs.setColorAt(i * 2 + 1, col);
    col.setHSL(0.08, 0.28, 0.17 + t.c * 0.05);
    trunks.setColorAt(ti - 1, col);
  });

  const bushGeo = new THREE.IcosahedronGeometry(1, 1);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  const shrub = new THREE.InstancedMesh(bushGeo, bushMat, bushes.length);
  bushes.forEach((b, i) => {
    q.setFromAxisAngle(up, b.rot);
    pos.set(b.x, b.y + b.s * 0.3, b.z);
    scl.set(b.s * 1.15, b.s * 0.7, b.s * 1.15);
    m4.compose(pos, q, scl);
    shrub.setMatrixAt(i, m4);
    col.setHSL(0.25 + b.c * 0.08, 0.42 + b.c * 0.18, 0.14 + b.c * 0.12);
    shrub.setColorAt(i, col);
  });

  for (const m of [trunks, conifers, leafs, shrub]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = true;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    scene.add(m);
  }

  return { trees: spruce.length + broad.length, bushes: bushes.length };
}
