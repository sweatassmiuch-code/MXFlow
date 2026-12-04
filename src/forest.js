import * as THREE from 'three';

// Wald rund um die Strecke: Fichten, Laubbaeume, Buesche und Grasbueschel.
// Alles als InstancedMesh, damit ein paar tausend Pflanzen nur wenige
// Zeichenaufrufe kosten. Baeume nahe der Strecke werfen Schatten, der Rest
// nicht - das halbiert den Schatten-Durchlauf, ohne dass man es am Bild sieht.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const SHADOW_RANGE = 26;

// Eine Grasscholle als Textur: ein paar Halme auf durchsichtigem Grund.
function tuftTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 128);
  for (let i = 0; i < 14; i++) {
    const x0 = 6 + Math.random() * 52;
    const bend = (Math.random() - 0.5) * 34;
    const h = 46 + Math.random() * 74;
    g.beginPath();
    g.moveTo(x0, 128);
    g.quadraticCurveTo(x0 + bend * 0.4, 128 - h * 0.6, x0 + bend, 128 - h);
    g.lineWidth = 1.6 + Math.random() * 2.2;
    const shade = 112 + Math.random() * 74;
    g.strokeStyle = 'rgb(' + Math.round(shade * 0.48) + ',' + Math.round(shade) + ',' + Math.round(shade * 0.36) + ')';
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Helligkeitsverlauf entlang der Hoehe als Vertexfarbe (unten dunkel).
function tintByHeight(geo, lo, hi, kLo, kHi) {
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - lo) / (hi - lo)));
    const k = kLo + (kHi - kLo) * t;
    colors[i * 3] = k;
    colors[i * 3 + 1] = k;
    colors[i * 3 + 2] = k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function tuftGeometry() {
  const g = new THREE.BufferGeometry();
  const pos = [], uv = [], idx = [];
  const w = 0.52, h = 0.66;
  const dirs = [[1, 0], [0, 1]];
  for (let k = 0; k < dirs.length; k++) {
    const d = dirs[k];
    const b = pos.length / 3;
    pos.push(-d[0] * w / 2, 0, -d[1] * w / 2,
      d[0] * w / 2, 0, d[1] * w / 2,
      d[0] * w / 2, h, d[1] * w / 2,
      -d[0] * w / 2, h, -d[1] * w / 2);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildForest(scene, o) {
  const rnd = seeded(20261204);
  const { groundHeight, trackInfo, TRACK_HALF, ARENA_X, ARENA_Z } = o;

  const near = { spruce: [], broad: [], bush: [] };
  const far = { spruce: [], broad: [], bush: [] };
  const tufts = [];

  const maxX = ARENA_X - 10, maxZ = ARENA_Z - 10;
  for (let i = 0; i < 14000; i++) {
    if (near.spruce.length + far.spruce.length + near.broad.length + far.broad.length > 1300) break;
    const x = (rnd() * 2 - 1) * maxX;
    const z = (rnd() * 2 - 1) * maxZ;
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 4.2) continue;
    const y = groundHeight(x, z);
    const roll = rnd();
    const set = d < SHADOW_RANGE ? near : far;

    // direkt am Streckenrand nur niedriges Gebuesch, damit man die Linie sieht
    if (d < TRACK_HALF + 9 && roll < 0.75) {
      set.bush.push({ x, y, z, s: 0.7 + rnd() * 1.1, rot: rnd() * 6.28, c: rnd() });
      continue;
    }
    const item = { x, y, z, s: 0.72 + rnd() * 0.75, rot: rnd() * 6.28, c: rnd() };
    if (roll < 0.62) set.spruce.push(item); else set.broad.push(item);
  }

  // Grasbueschel am Rand der Fahrspur: ein Draw-Call, kein Schatten
  for (let i = 0; i < 9000 && tufts.length < 1400; i++) {
    const x = (rnd() * 2 - 1) * (ARENA_X - 40);
    const z = (rnd() * 2 - 1) * (ARENA_Z - 34);
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 0.3 || d > TRACK_HALF + 6.5) continue;
    tufts.push({ x, y: groundHeight(x, z), z, s: 0.5 + rnd() * 0.62, rot: rnd() * 6.28, c: rnd() });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1, 5);
  trunkGeo.translate(0, 0.5, 0);
  const coneGeo = new THREE.ConeGeometry(1, 1, 10);
  coneGeo.translate(0, 0.5, 0);
  const ballGeo = new THREE.IcosahedronGeometry(1, 1);

  // Kronen von unten dunkler: billige Verschattung, kostet nichts zur Laufzeit
  tintByHeight(coneGeo, 0, 1, 0.58, 1.0);
  tintByHeight(ballGeo, -1, 1, 0.46, 1.0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, vertexColors: true });
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  function buildLayer(set, shadow) {
    const treeCount = set.spruce.length + set.broad.length;
    if (treeCount === 0 && set.bush.length === 0) return;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeCount));
    const conifers = new THREE.InstancedMesh(coneGeo, leafMat, Math.max(1, set.spruce.length * 2));
    const leafs = new THREE.InstancedMesh(ballGeo, leafMat, Math.max(1, set.broad.length * 2));
    const shrub = new THREE.InstancedMesh(ballGeo, bushMat, Math.max(1, set.bush.length));

    let ti = 0;
    set.spruce.forEach((t, i) => {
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
      col.setHSL(0.07, 0.34, 0.085 + t.c * 0.035);
      trunks.setColorAt(ti - 1, col);
    });

    set.broad.forEach((t, i) => {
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
      col.setHSL(0.08, 0.32, 0.1 + t.c * 0.04);
      trunks.setColorAt(ti - 1, col);
    });

    set.bush.forEach((b, i) => {
      q.setFromAxisAngle(up, b.rot);
      pos.set(b.x, b.y + b.s * 0.3, b.z);
      scl.set(b.s * 1.15, b.s * 0.7, b.s * 1.15);
      m4.compose(pos, q, scl);
      shrub.setMatrixAt(i, m4);
      col.setHSL(0.25 + b.c * 0.08, 0.42 + b.c * 0.18, 0.14 + b.c * 0.12);
      shrub.setColorAt(i, col);
    });

    trunks.count = ti;
    conifers.count = set.spruce.length * 2;
    leafs.count = set.broad.length * 2;
    shrub.count = set.bush.length;

    for (const m of [trunks, conifers, leafs, shrub]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.computeBoundingSphere();
      scene.add(m);
    }
  }

  buildLayer(near, true);
  buildLayer(far, false);

  const tuftMat = new THREE.MeshLambertMaterial({
    map: tuftTexture(), alphaTest: 0.42, side: THREE.DoubleSide, color: 0xffffff,
  });
  const grass = new THREE.InstancedMesh(tuftGeometry(), tuftMat, Math.max(1, tufts.length));
  tufts.forEach((t, i) => {
    q.setFromAxisAngle(up, t.rot);
    pos.set(t.x, t.y - 0.02, t.z);
    scl.set(t.s, t.s * (0.85 + t.c * 0.5), t.s);
    m4.compose(pos, q, scl);
    grass.setMatrixAt(i, m4);
    // Instanzfarbe multipliziert die Textur: hell halten, sonst wird das Gras schwarz
    col.setHSL(0.24 + t.c * 0.07, 0.28 + t.c * 0.14, 0.78 + t.c * 0.18);
    grass.setColorAt(i, col);
  });
  grass.count = tufts.length;
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  grass.castShadow = false;
  grass.receiveShadow = false;
  grass.matrixAutoUpdate = false;
  grass.computeBoundingSphere();
  scene.add(grass);

  return {
    trees: near.spruce.length + far.spruce.length + near.broad.length + far.broad.length,
    near: near.spruce.length + near.broad.length,
    tufts: tufts.length,
  };
}
