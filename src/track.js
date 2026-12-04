import * as THREE from 'three';
import { dirtMaps, grassMaps } from './ground.js';
import { buildForest } from './forest.js';

// ------------------------------------------------------------------ Grunddaten
// Naturstrecke im Wald: geschlossener Rundkurs mit langen Geraden, vier weiten
// 180ern mit Steilwand, Wellen, Rhythm- und Sprungsektionen.
export const TRACK_HALF = 5.0;
export const ARENA_X = 130;
export const ARENA_Z = 110;

// Kontrollpunkte des Rundkurses (x, z), im Uhrzeigersinn
const CP = [
  [-46, 30],
  [-18, 32],
  [10, 32],
  [34, 31],
  [48, 25],
  [52, 9],
  [50, -7],
  [40, -19],
  [22, -26],
  [6, -20],
  [-8, -10],
  [-24, -12],
  [-38, -20],
  [-50, -26],
  [-58, -12],
  [-58, 6],
  [-56, 20],
];

// ------------------------------------------------------------------ Kurve bauen
const STEP = 0.5;                 // Abtastschritt in Metern
const SAMP = [];
let LOOP_LEN = 0;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

(function buildSamples() {
  const n = CP.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = CP[(i - 1 + n) % n], p1 = CP[i], p2 = CP[(i + 1) % n], p3 = CP[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const sub = Math.max(4, Math.round(segLen / STEP));
    for (let k = 0; k < sub; k++) {
      const t = k / sub;
      pts.push([
        catmull(p0[0], p1[0], p2[0], p3[0], t),
        catmull(p0[1], p1[1], p2[1], p3[1], t),
      ]);
    }
  }
  // Laengen und Tangenten
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1e-6;
    SAMP.push({ x: a[0], z: a[1], yaw: Math.atan2(dz, dx), s, len, curv: 0 });
    s += len;
  }
  LOOP_LEN = s;
  // Kruemmung aus der Winkelaenderung
  for (let i = 0; i < SAMP.length; i++) {
    const a = SAMP[(i - 1 + SAMP.length) % SAMP.length];
    const b = SAMP[(i + 1) % SAMP.length];
    let dy = b.yaw - a.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const ds = a.len + b.len;
    SAMP[i].curv = dy / Math.max(ds, 1e-6);
  }
  // glaetten (Bermkanten sollen weich sein)
  const smoothCurv = SAMP.map((s2, i) => {
    let sum = 0, w = 0;
    for (let k = -6; k <= 6; k++) {
      const idx = (i + k + SAMP.length) % SAMP.length;
      const ww = 1 / (1 + Math.abs(k));
      sum += SAMP[idx].curv * ww;
      w += ww;
    }
    return sum / w;
  });
  for (let i = 0; i < SAMP.length; i++) SAMP[i].curv = smoothCurv[i];
})();

export const LOOP_LENGTH = LOOP_LEN;

// ------------------------------------------------------------------ Gitterzugriff
const CELL = 8;
const grid = new Map();
const cellKey = (ix, iz) => ix + ',' + iz;
for (let i = 0; i < SAMP.length; i++) {
  const ix = Math.floor(SAMP[i].x / CELL);
  const iz = Math.floor(SAMP[i].z / CELL);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const key = cellKey(ix + dx, iz + dz);
      let arr = grid.get(key);
      if (!arr) { arr = []; grid.set(key, arr); }
      arr.push(i);
    }
  }
}

const info = { dist: 999, signed: 999, s: 0, yaw: 0, curv: 0, index: 0 };

export function trackInfo(x, z) {
  const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
  let best = -1, bestD = Infinity;
  for (let r = 0; r <= 2 && best < 0; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (r > 0 && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const arr = grid.get(cellKey(ix + dx, iz + dz));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const i = arr[k];
          const d = (SAMP[i].x - x) * (SAMP[i].x - x) + (SAMP[i].z - z) * (SAMP[i].z - z);
          if (d < bestD) { bestD = d; best = i; }
        }
      }
    }
  }
  if (best < 0) {
    // weit weg: grobe Suche
    for (let i = 0; i < SAMP.length; i += 8) {
      const d = (SAMP[i].x - x) * (SAMP[i].x - x) + (SAMP[i].z - z) * (SAMP[i].z - z);
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  const p = SAMP[best];
  const nx = -Math.sin(p.yaw), nz = Math.cos(p.yaw);
  info.index = best;
  info.dist = Math.sqrt(bestD);
  info.signed = (x - p.x) * nx + (z - p.z) * nz;
  info.s = p.s / LOOP_LEN;
  info.yaw = p.yaw;
  info.curv = p.curv;
  return info;
}

export function sampleAt(frac) {
  const s = ((frac % 1) + 1) % 1 * LOOP_LEN;
  let lo = 0, hi = SAMP.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (SAMP[mid].s < s) lo = mid + 1; else hi = mid;
  }
  return SAMP[lo];
}

export function spawnPoint() {
  const p = sampleAt(0.03);
  return { x: p.x, z: p.z, yaw: p.yaw };
}

// ------------------------------------------------------------------ Streckenprofil
const L = LOOP_LEN;

function bumpAt(s, at, up, top, down, h) {
  const x1 = at + up, x2 = x1 + top, x3 = x2 + down;
  if (s <= at || s >= x3) return 0;
  if (s < x1) return h * smoothstep((s - at) / up);
  if (s < x2) return h;
  return h * (1 - smoothstep((s - x2) / down));
}

function smoothstep(t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

function whoops(s, at, len, amp, freq, fade) {
  if (s <= at || s >= at + len) return 0;
  const env = Math.min(1, (s - at) / (fade || 6), (at + len - s) / (fade || 6));
  return amp * Math.sin((s - at) * freq) * Math.max(0, env);
}

// Sandsektion (anderer Grip, hellere Farbe)
const SAND = [0.455, 0.53];

export function surfaceAt(frac) {
  const f = ((frac % 1) + 1) % 1;
  if (f > SAND[0] && f < SAND[1]) return 'sand';
  return 'dirt';
}

function featureHeight(s) {
  let h = 0;
  h += bumpAt(s, 0.055 * L, 6, 0, 3, 0.9);      // Kicker vor dem Sprung
  h += bumpAt(s, 0.085 * L, 9, 12, 10, 2.0);    // Tabletop
  h += bumpAt(s, 0.145 * L, 6, 0, 3, 1.2);      // Kicker
  h += bumpAt(s, 0.165 * L, 7, 8, 9, 1.9);      // Landung Double
  h += whoops(s, 0.205 * L, 34, 0.34, 1.35);    // Wellen
  h += bumpAt(s, 0.30 * L, 14, 5, 8, 2.9);      // Step-up
  h += bumpAt(s, 0.375 * L, 10, 12, 10, 2.3);   // grosser Tabletop
  // 0.45 - 0.53 Sand, flach
  h += bumpAt(s, 0.575 * L, 5, 2, 5, 1.1);      // Rhythm
  h += bumpAt(s, 0.60 * L, 5, 2, 5, 1.2);
  h += bumpAt(s, 0.625 * L, 5, 2, 5, 1.3);
  h += whoops(s, 0.675 * L, 26, 0.30, 1.5);     // zweite Wellensektion
  h += bumpAt(s, 0.755 * L, 8, 5, 3, 2.4);      // Step-down Kante
  h += bumpAt(s, 0.815 * L, 7, 4, 7, 1.6);      // Dragonback
  h += bumpAt(s, 0.845 * L, 7, 4, 7, 1.6);
  h += bumpAt(s, 0.905 * L, 9, 10, 10, 2.1);    // letzter Tabletop
  h += bumpAt(s, 0.97 * L, 5, 0, 3, 0.8);       // Kicker in die Startgerade
  return h;
}

// ------------------------------------------------------------------ Hoehenfeld
export function groundHeight(x, z) {
  const t = trackInfo(x, z);
  const ad = t.dist;
  let h = 0;

  if (ad < TRACK_HALF + 0.4) {
    const t01 = Math.min(1, ad / TRACK_HALF);
    const flat = 1 - smoothstep((t01 - 0.72) / 0.28);
    h += featureHeight(t.s * L) * flat;
    // leichte Bodenwelle auf der Strecke, kleine Unruhe wie auf einer Naturstrecke
    h += 0.10 * Math.sin(x * 0.21 + 0.4) * Math.cos(z * 0.17) * (ad / TRACK_HALF);

    // Steilwand auf der Aussenseite der Kurve
    const c = t.curv;
    const strength = Math.min(2.6, Math.abs(c) * 42);
    if (strength > 0.15) {
      const outward = -Math.sign(c);
      const u = (t.signed * outward) / TRACK_HALF;
      if (u > 0.35) {
        const k = Math.min(1, (u - 0.35) / 0.65);
        h += strength * k * k;
      }
    }
  } else {
    const off = ad - TRACK_HALF;
    // Waldboden: sanfte Huegel, die zur Strecke hin abflachen
    const k = Math.min(1, off / 14);
    h += k * (1.7 * Math.sin(x * 0.021 + 0.7) * Math.cos(z * 0.018)
      + 1.0 * Math.sin(x * 0.037 - z * 0.031));
    h += Math.min(off * 0.06, 0.9);
    h += Math.sin(x * 0.3 + z * 0.21) * 0.18 * Math.min(1, off * 0.1);
    // Rand: Wald wird zum Hang, damit man keine Kante sieht
    const r = Math.hypot(x, z);
    const far = smoothstep((r - 72) / 55);
    h += far * far * (16 + 6 * Math.sin(x * 0.05) * Math.cos(z * 0.045));
  }
  return h;
}

// ------------------------------------------------------------------ Texturen
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function bannerTexture(text, bg) {
  const c = canvas(1024, 256);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 256);
  g.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = -256; i < 1024; i += 64) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 30, 0); g.lineTo(i + 30 - 256, 256); g.lineTo(i - 256, 256);
    g.closePath(); g.fill();
  }
  g.fillStyle = '#ffffff';
  g.font = 'bold 132px ui-sans-serif, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 512, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ Aufbau
function buildDeck(scene, dirt, grass) {
  const X0 = -ARENA_X, X1 = ARENA_X, Z0 = -ARENA_Z, Z1 = ARENA_Z;
  const D = 2.2;
  const nx = Math.round((X1 - X0) / D) + 1;
  const nz = Math.round((Z1 - Z0) / D) + 1;
  const positions = new Float32Array(nx * nz * 3);
  const uvs = new Float32Array(nx * nz * 2);
  const mask = new Float32Array(nx * nz);
  let p = 0, u = 0, m = 0;
  for (let ix = 0; ix < nx; ix++) {
    const x = X0 + ix * D;
    for (let iz = 0; iz < nz; iz++) {
      const z = Z0 + iz * D;
      positions[p++] = x;
      positions[p++] = groundHeight(x, z);
      positions[p++] = z;
      uvs[u++] = x / 5;
      uvs[u++] = z / 5;
      // 0 auf dem Boden der Strecke, 1 im Wald
      const t = trackInfo(x, z);
      mask[m++] = smoothstep((t.dist - TRACK_HALF + 1.2) / 2.6);
    }
  }
  const idx = [];
  for (let ix = 0; ix < nx - 1; ix++) {
    for (let iz = 0; iz < nz - 1; iz++) {
      const a = ix * nz + iz, b = a + 1, cc = a + nz, d = cc + 1;
      idx.push(a, b, cc, b, d, cc);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aGrass', new THREE.BufferAttribute(mask, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: dirt.map, normalMap: dirt.normal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.95, metalness: 0.01,
  });
  // Zwei Boeden in einem Material: Strecke = Lehm, drumherum = Gras. Der Mix
  // laeuft ueber die Maske, damit die Uebergaenge weich und unregelmaessig sind.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.grassMap = { value: grass.map };
    shader.vertexShader = 'attribute float aGrass;\nvarying float vGrass;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGrass = aGrass;');
    shader.fragmentShader = 'uniform sampler2D grassMap;\nvarying float vGrass;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', [
        'vec4 dirtTexel = texture2D( map, vMapUv );',
        'vec4 grassTexel = texture2D( grassMap, vMapUv * 1.35 );',
        'diffuseColor *= mix( dirtTexel, grassTexel, vGrass );',
      ].join('\n'));
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// Band direkt auf der Strecke (Fahrspur, Rillen, Randlinien)
function buildStripe(offset, halfWidth, yOff, material, sub, from, to) {
  const cols = (sub || 4) + 1;
  const list = [];
  for (let i = 0; i < SAMP.length; i++) {
    const f = SAMP[i].s / LOOP_LEN;
    if (f < (from || 0) || f > (to || 1)) continue;
    list.push(i);
  }
  if (list.length < 2) return null;
  const positions = new Float32Array(list.length * cols * 3);
  const uvs = new Float32Array(list.length * cols * 2);
  let p = 0, u = 0;
  for (let k = 0; k < list.length; k++) {
    const s = SAMP[list[k]];
    const nx = -Math.sin(s.yaw), nz = Math.cos(s.yaw);
    for (let j = 0; j < cols; j++) {
      const lat = offset - halfWidth + (j / (cols - 1)) * halfWidth * 2;
      const x = s.x + nx * lat;
      const z = s.z + nz * lat;
      positions[p++] = x;
      positions[p++] = groundHeight(x, z) + yOff;
      positions[p++] = z;
      // Weltkoordinaten: so laufen Boden und Baender durch dieselbe Textur und
      // die schmalen Rillen werden nicht zu Schlieren gezogen.
      uvs[u++] = x / 5;
      uvs[u++] = z / 5;
    }
  }
  // Schrittweiten zwischen den Reihen: an Bruchstellen der Abtastung wuerden
  // sonst lange Baender quer ueber die Strecke gezogen.
  const steps = [];
  for (let k = 0; k < list.length - 1; k++) {
    const a = SAMP[list[k]], b = SAMP[list[k + 1]];
    steps.push(Math.hypot(a.x - b.x, a.z - b.z));
  }
  const sortedSteps = steps.slice().sort((x, y) => x - y);
  const medianStep = sortedSteps[Math.floor(sortedSteps.length / 2)] || 0;
  const maxStep = medianStep * 4 + 0.4;

  const idx = [];
  for (let k = 0; k < list.length - 1; k++) {
    if (steps[k] > maxStep) continue;
    for (let j = 0; j < cols - 1; j++) {
      const a = k * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

function buildGate(scene) {
  const tex = bannerTexture('MXFLOW', '#e0311f');
  const s = sampleAt(0.0);
  const nx = -Math.sin(s.yaw), nz = Math.cos(s.yaw);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_HALF * 2 + 3, 1.5),
    new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 })
  );
  const bx = s.x, bz = s.z;
  banner.position.set(bx, groundHeight(bx, bz) + 3.9, bz);
  banner.rotation.y = -s.yaw + Math.PI / 2;
  banner.castShadow = true;
  scene.add(banner);

  const postMat = new THREE.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.9 });
  const postGeo = new THREE.CylinderGeometry(0.16, 0.2, 5.6, 8);
  for (const sgn of [-1, 1]) {
    const lat = sgn * (TRACK_HALF + 1.6);
    const px = s.x + nx * lat, pz = s.z + nz * lat;
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(px, groundHeight(px, pz) + 2.8, pz);
    post.castShadow = true;
    scene.add(post);
  }
  // Startlinie
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_HALF * 2, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xe4e0d6, roughness: 0.85 })
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -s.yaw + Math.PI / 2;
  line.position.set(bx, groundHeight(bx, bz) + 0.04, bz);
  scene.add(line);
}

export function buildTrack(scene) {
  const dirt = dirtMaps();
  const grass = grassMaps();
  buildDeck(scene, dirt, grass);

  // Fahrspur etwas heller und mit feineren Rillen
  const laneMat = new THREE.MeshStandardMaterial({
    map: dirt.map.clone(), normalMap: dirt.normal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xc9ab8a, roughness: 0.94, metalness: 0.02,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  laneMat.map.repeat.set(1, 1);
  const lane = buildStripe(0, TRACK_HALF - 0.35, 0.035, laneMat, 6);
  if (lane) scene.add(lane);

  const rutMat = new THREE.MeshStandardMaterial({
    map: dirt.map.clone(), normalMap: dirt.normal,
    color: 0x8c6c4a, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  for (const off of [-1.6, 1.6]) {
    const rut = buildStripe(off, 0.2, 0.05, rutMat, 2);
    if (rut) scene.add(rut);
  }

  // helle Randlinie wie auf einer Naturstrecke abgesteckt
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xe6e2d8, roughness: 0.8,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  for (const off of [-(TRACK_HALF - 0.55), TRACK_HALF - 0.55]) {
    const line = buildStripe(off, 0.13, 0.06, lineMat, 1);
    if (line) scene.add(line);
  }

  buildGate(scene);
  buildForest(scene, { groundHeight, trackInfo, TRACK_HALF, ARENA_X, ARENA_Z });

  // Reifenstapel an den Kurvenausgaengen
  const tyreGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.32, 12);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.95 });
  const tyres = new THREE.InstancedMesh(tyreGeo, tyreMat, 120);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.3);
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3(1, 1, 1);
  let n = 0;
  for (let i = 0; i < 120; i++) {
    const s = sampleAt((i * 0.037) % 1);
    const nx = -Math.sin(s.yaw), nz = Math.cos(s.yaw);
    const side = i % 2 === 0 ? 1 : -1;
    const lat = side * (TRACK_HALF + 1.4 + Math.random() * 0.8);
    const x = s.x + nx * lat, z = s.z + nz * lat;
    v.set(x, groundHeight(x, z) + 0.16, z);
    m4.compose(v, q, sc);
    tyres.setMatrixAt(n++, m4);
  }
  tyres.count = n;
  tyres.castShadow = true;
  tyres.receiveShadow = true;
  scene.add(tyres);

  return { dirt, grass };
}
