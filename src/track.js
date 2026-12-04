import * as THREE from 'three';

// ------------------------------------------------------------------ Grunddaten
// Stadion-Arena mit geschlossenem Supercross-Rundkurs: lange Startgerade,
// vier weite 180er mit Steilwand, Wellen, Rhythm- und Sprungsektionen.
export const TRACK_HALF = 5.0;
export const ARENA_X = 66;
export const ARENA_Z = 44;
export const ARENA_WALL = 1.7;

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
  let h = 0.22 * Math.sin(x * 0.06 + 1.1) * Math.cos(z * 0.05);

  if (ad < TRACK_HALF + 0.4) {
    const t01 = Math.min(1, ad / TRACK_HALF);
    const flat = 1 - smoothstep((t01 - 0.72) / 0.28);
    h += featureHeight(t.s * L) * flat;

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
    h += Math.min(off * 0.10, 1.2);
    h += Math.sin(x * 0.3 + z * 0.21) * 0.22 * Math.min(1, off * 0.1);
  }

  // Rand der Arena leicht anheben, damit nichts ins Nichts laeuft
  const edge = Math.max(0, (Math.abs(x) - (ARENA_X - 10)) / 10, (Math.abs(z) - (ARENA_Z - 8)) / 8);
  if (edge > 0) h += edge * edge * 1.6;
  return h;
}

// ------------------------------------------------------------------ Texturen
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function dirtTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#8a6a45';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * 256, y = Math.random() * 256;
    const r = 0.5 + Math.random() * 2.1;
    const v = Math.random();
    g.fillStyle = v < 0.4 ? 'rgba(70,52,33,0.22)'
      : v < 0.76 ? 'rgba(168,136,96,0.26)'
        : 'rgba(210,190,152,0.22)';
    g.beginPath();
    g.arc(x, y, r, 0, 6.2832);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function sponsorTexture(label, bg, accent) {
  const c = canvas(512, 64);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 64);
  g.fillStyle = accent;
  g.fillRect(0, 0, 512, 5);
  g.fillRect(0, 59, 512, 5);
  for (let i = 0; i < 512; i += 32) {
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 14, 0); g.lineTo(i - 16, 64); g.lineTo(i - 30, 64);
    g.closePath(); g.fill();
  }
  g.fillStyle = '#ffffff';
  g.font = 'bold 34px ui-sans-serif, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 256, 34);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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

// ------------------------------------------------------------------ Optik
// Abendhimmel als Verlauf, damit ueber der Arena kein schwarzes Loch bleibt
function skyGradient() {
  const c = canvas(8, 256);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#1b2942');
  grd.addColorStop(0.55, '#33465f');
  grd.addColorStop(1, '#5a6b80');
  g.fillStyle = grd;
  g.fillRect(0, 0, 8, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// main.js setzt Sonne, Fuelllicht und Himmel mit Exposure 1.15. Hier kommen die
// abgestimmten Werte mit Faktor 1.11 dazu - das entspricht dem helleren Stand
// (Exposure 1.28) und macht Boden, Fahrer und Bande deutlich lesbarer.
const LOOK_BOOST = 1.11;
function tuneLights(scene) {
  for (let i = 0; i < scene.children.length; i++) {
    const n = scene.children[i];
    if (n.isHemisphereLight) {
      n.color.set(0xa8c2e4);
      n.groundColor.set(0x5a4630);
      n.intensity = 1.3 * LOOK_BOOST;
    } else if (n.isDirectionalLight && n.castShadow) {
      n.color.set(0xfff0d2);
      n.intensity = 2.8 * LOOK_BOOST;
      n.shadow.mapSize.set(2048, 2048);
      n.shadow.bias = -0.0002;
      n.shadow.normalBias = 0.065;
    } else if (n.isDirectionalLight) {
      n.color.set(0xc6dcff);
      n.intensity = 0.6 * LOOK_BOOST;
    }
  }
}

// ------------------------------------------------------------------ Aufbau
function buildDeck(scene, texture) {
  const X0 = -ARENA_X, X1 = ARENA_X, Z0 = -ARENA_Z, Z1 = ARENA_Z;
  const D = 1.5;
  const nx = Math.round((X1 - X0) / D) + 1;
  const nz = Math.round((Z1 - Z0) / D) + 1;
  const positions = new Float32Array(nx * nz * 3);
  const uvs = new Float32Array(nx * nz * 2);
  const colors = new Float32Array(nx * nz * 3);
  let p = 0, u = 0, c = 0;
  for (let ix = 0; ix < nx; ix++) {
    const x = X0 + ix * D;
    for (let iz = 0; iz < nz; iz++) {
      const z = Z0 + iz * D;
      positions[p++] = x;
      positions[p++] = groundHeight(x, z);
      positions[p++] = z;
      uvs[u++] = x / 8;
      uvs[u++] = z / 8;
      const t = trackInfo(x, z);
      const sand = surfaceAt(t.s) === 'sand' && t.dist < TRACK_HALF;
      const onTrack = t.dist < TRACK_HALF ? 1 : 0;
      // Sand heller, Strecke etwas heller als das Umfeld
      const base = onTrack ? 1.0 : 0.82;
      colors[c++] = (sand ? 1.05 : 0.94) * base;
      colors[c++] = (sand ? 0.98 : 0.86) * base;
      colors[c++] = (sand ? 0.80 : 0.74) * base;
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
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: texture, vertexColors: true, roughness: 0.97, metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// Band direkt auf der Strecke (Fahrspur, Rillen, gelbe Randlinien)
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
      uvs[u++] = lat / 6;   // Querkoordinate statt Welt-X: sonst schmieren die Texturen in Kurven
      uvs[u++] = s.s / 6;
    }
  }
  // Schrittweiten zwischen den Reihen: an Bruchstellen der Abtastung wuerden
  // sonst lange Baender quer ueber die Arena gezogen.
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

// Tribuenen: Stufen rund um die Arena
function buildStands(scene) {
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x5d646b, roughness: 0.95 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c518, roughness: 0.8 });
  const tiers = 11;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const inst = [];
  const push = (x, y, z, sx, sy, sz, mat) => inst.push({ x, y, z, sx, sy, sz, mat });

  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < tiers; i++) {
      const depth = 2.4;
      const rise = 1.15;
      const y = ARENA_WALL * 0.4 + i * rise * 0.5;
      const outset = ARENA_WALL + 1.0 + i * depth;
      const mat = i === 4 || i === 5 ? yellow : i % 3 === 0 ? concrete : dark;
      if (side === 0 || side === 1) {
        // Nord/Sued
        const z = side === 0 ? -(ARENA_Z + outset) : (ARENA_Z + outset);
        push(0, y, z, ARENA_X * 2 + outset * 2, rise * 0.55, depth, mat);
      } else {
        const x = side === 2 ? -(ARENA_X + outset) : (ARENA_X + outset);
        push(x, y, 0, depth, rise * 0.55, ARENA_Z * 2 + outset * 2, mat);
      }
    }
  }
  // obere dunkle Wand
  push(0, tiers * 0.55 + 3.2, -(ARENA_Z + ARENA_WALL + tiers * 2.4), ARENA_X * 2 + 40, 8, 1.2, dark);
  push(0, tiers * 0.55 + 3.2, (ARENA_Z + ARENA_WALL + tiers * 2.4), ARENA_X * 2 + 40, 8, 1.2, dark);
  push(-(ARENA_X + ARENA_WALL + tiers * 2.4), tiers * 0.55 + 3.2, 0, 1.2, 8, ARENA_Z * 2 + 40, dark);
  push((ARENA_X + ARENA_WALL + tiers * 2.4), tiers * 0.55 + 3.2, 0, 1.2, 8, ARENA_Z * 2 + 40, dark);

  const byMat = new Map();
  for (const it of inst) {
    if (!byMat.has(it.mat)) byMat.set(it.mat, []);
    byMat.get(it.mat).push(it);
  }
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  for (const [mat, list] of byMat) {
    const mesh = new THREE.InstancedMesh(box, mat, list.length);
    list.forEach((it, i) => {
      v.set(it.x, it.y, it.z);
      sc.set(it.sx, it.sy, it.sz);
      m4.compose(v, q, sc);
      mesh.setMatrixAt(i, m4);
    });
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

// Banden rund um das Untergeschoss + Werbebanden an der Strecke
function buildBoards(scene) {
  const texA = sponsorTexture('MXFLOW • REDLINE RACER • MXC', '#2b2f7a', '#f2c518');
  const texB = sponsorTexture('STARK • MOTO EXTREME • FLOW', '#3f2a7a', '#e0311f');
  const geo = new THREE.PlaneGeometry(ARENA_X * 2, 2.2);
  const geoZ = new THREE.PlaneGeometry(ARENA_Z * 2, 2.2);
  const matA = new THREE.MeshStandardMaterial({ map: texA, roughness: 0.85, side: THREE.DoubleSide });
  const matB = new THREE.MeshStandardMaterial({ map: texB, roughness: 0.85, side: THREE.DoubleSide });
  matA.map.repeat.set(8, 1);
  matB.map.repeat.set(8, 1);

  const walls = [
    [0, -(ARENA_Z + ARENA_WALL + 0.1), geo],
    [0, (ARENA_Z + ARENA_WALL + 0.1), geo],
  ];
  walls.forEach(([x, z, g], i) => {
    const mesh = new THREE.Mesh(g, i % 2 ? matB : matA);
    mesh.position.set(x, 2.2, z);
    mesh.rotation.y = z > 0 ? Math.PI : 0;
    scene.add(mesh);
  });
  for (const sx of [-1, 1]) {
    const mesh = new THREE.Mesh(geoZ, sx < 0 ? matA : matB);
    mesh.position.set(sx * (ARENA_X + ARENA_WALL + 0.1), 2.2, 0);
    mesh.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(mesh);
  }

  // Werbebanden direkt an der Strecke (aussen)
  const trackMat = new THREE.MeshStandardMaterial({ map: texB, roughness: 0.9, side: THREE.DoubleSide });
  const count = 34;
  const boardGeo = new THREE.PlaneGeometry(6.5, 1.15);
  const inst = new THREE.InstancedMesh(boardGeo, trackMat, count);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < count; i++) {
    const s = sampleAt(i / count);
    const nx = -Math.sin(s.yaw), nz = Math.cos(s.yaw);
    const side = i % 2 === 0 ? 1 : -1;
    const lat = side * (TRACK_HALF + 2.6);
    const x = s.x + nx * lat, z = s.z + nz * lat;
    v.set(x, groundHeight(x, z) + 0.62, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -s.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2));
    m4.compose(v, q, sc);
    inst.setMatrixAt(i, m4);
  }
  inst.castShadow = false;
  scene.add(inst);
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
  banner.position.set(bx, groundHeight(bx, bz) + 4.0, bz);
  banner.rotation.y = -s.yaw + Math.PI / 2;
  banner.castShadow = true;
  scene.add(banner);

  const postMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.7, metalness: 0.3 });
  const postGeo = new THREE.CylinderGeometry(0.22, 0.22, 6.4, 10);
  for (const sgn of [-1, 1]) {
    const lat = sgn * (TRACK_HALF + 1.6);
    const px = s.x + nx * lat, pz = s.z + nz * lat;
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(px, groundHeight(px, pz) + 3.1, pz);
    post.castShadow = true;
    scene.add(post);
  }
  // Startlinie
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_HALF * 2, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.8 })
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -s.yaw + Math.PI / 2;
  line.position.set(bx, groundHeight(bx, bz) + 0.04, bz);
  scene.add(line);
}

function buildFloodlights(scene) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.6, metalness: 0.4 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff6e2, emissive: 0xfff2d8, emissiveIntensity: 2.4, roughness: 0.4,
  });
  const poleGeo = new THREE.CylinderGeometry(0.5, 0.7, 30, 8);
  const headGeo = new THREE.BoxGeometry(9, 1.2, 2.2);
  const spots = [
    [-ARENA_X - 8, -ARENA_Z - 8],
    [ARENA_X + 8, -ARENA_Z - 8],
    [-ARENA_X - 8, ARENA_Z + 8],
    [ARENA_X + 8, ARENA_Z + 8],
  ];
  for (const [x, z] of spots) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, 15, z);
    scene.add(pole);
    for (let i = 0; i < 2; i++) {
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.set(x, 29 + i * 2.4, z);
      head.rotation.x = 0.35;
      scene.add(head);
    }
  }
}

function buildTunnel(scene) {
  // Betonroehe in der Mitte, wie im Foto
  const mat = new THREE.MeshStandardMaterial({ color: 0x8d939a, roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x181b1f, roughness: 1 });
  const box = new THREE.BoxGeometry(10, 3.4, 6);
  const tunnel = new THREE.Mesh(box, mat);
  tunnel.position.set(12, 1.7, 12);
  tunnel.castShadow = true;
  tunnel.receiveShadow = true;
  scene.add(tunnel);
  for (const sz of [-1, 1]) {
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 2.4), dark);
    hole.position.set(12, 1.3, 12 + sz * 3.02);
    hole.rotation.y = sz > 0 ? 0 : Math.PI;
    scene.add(hole);
  }
}

export function buildTrack(scene) {
  // Himmel, Nebel und Licht: main.js laesst die Szene dunkel, hier wird sie
  // auf den abgestimmten Stand gebracht.
  scene.background = skyGradient();
  scene.fog = new THREE.Fog(0x3a4a60, 120, 520);
  tuneLights(scene);

  const dirt = dirtTexture();
  buildDeck(scene, dirt);

  // Fahrspur etwas heller und mit feineren Rillen
  const laneMat = new THREE.MeshStandardMaterial({
    map: dirt.clone(), color: 0xd2ad7e, roughness: 0.96, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  laneMat.map.repeat.set(1, 1);
  const lane = buildStripe(0, TRACK_HALF - 0.35, 0.035, laneMat, 6);
  if (lane) scene.add(lane);

  const rutMat = new THREE.MeshStandardMaterial({
    map: dirt.clone(), color: 0x8c6c4a, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  for (const off of [-1.6, 1.6]) {
    const rut = buildStripe(off, 0.2, 0.05, rutMat, 2);
    if (rut) scene.add(rut);
  }

  // gelbe Randlinien wie auf dem Foto
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xf2c518, roughness: 0.75,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  for (const off of [-(TRACK_HALF - 0.55), TRACK_HALF - 0.55]) {
    const line = buildStripe(off, 0.16, 0.06, yellowMat, 1);
    if (line) scene.add(line);
  }

  buildStands(scene);
  buildBoards(scene);
  buildGate(scene);
  buildFloodlights(scene);
  buildTunnel(scene);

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

  return { dirt };
}
