import * as THREE from 'three';
import { dirtMaps, grassMaps } from './ground.js';
import { buildForest } from './forest.js';

// ------------------------------------------------------------------ Grunddaten
// Naturstrecke im Wald, aufgebaut wie eine echte Motocross-Bahn: lange
// Startgerade ohne Sprung (FIM), danach Bremsbuckel, Wellen auf den Geraden,
// Tischsprung, Double mit Landehuegel, Step-up, Step-down, Dragonback,
// Sandpassage und enge wie weite Kurven im Wechsel.
export const TRACK_HALF = 6.3;
export const ARENA_X = 150;
export const ARENA_Z = 135;

// Kontrollpunkte (x, z) gegen den Uhrzeigersinn. Kein Oval: Geraden mit
// Sprungsektionen wechseln sich mit Haarnadel, S-Kurven und weiten Bermen ab.
const CP = [
  [-64, -90],     // 0  Gate, Startgerade
  [-30, -88],
  [6, -86],
  [40, -80],
  [66, -68],      // 4  Ende Startgerade, Bremsbuckel
  [88, -50],      // 5  weite Kurve 1
  [99, -27],
  [103, -3],      // 7  Ost-Gerade mit Wellen
  [98, 20],
  [88, 40],       // 9
  [86, 60],
  [64, 70],       // 11 Kurve 2
  [52, 74],       // 12 Nord-Gerade, Tischsprung
  [28, 72],
  [8, 58],
  [-16, 66],      // 15 Zickzack
  [-38, 54],
  [-32, 31],      // 17 S-Kurve nach innen
  [-46, 10],
  [-32, -14],
  [-44, -38],     // 20
  [-64, -52],     // 21 West-Gerade mit Rollern
  [-90, -58],
  [-110, -72],    // 23 Haarnadel
  [-100, -96],
];

// ------------------------------------------------------------------ Kurve bauen
const STEP = 0.5;                 // Abtastschritt in Metern
const SAMP = [];
const MARK = [];                  // Bogenlaenge an jedem Kontrollpunkt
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
  const segStart = [];
  for (let i = 0; i < n; i++) {
    const p0 = CP[(i - 1 + n) % n], p1 = CP[i], p2 = CP[(i + 1) % n], p3 = CP[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const sub = Math.max(4, Math.round(segLen / STEP));
    segStart.push(pts.length);
    for (let k = 0; k < sub; k++) {
      const t = k / sub;
      pts.push([
        catmull(p0[0], p1[0], p2[0], p3[0], t),
        catmull(p0[1], p1[1], p2[1], p3[1], t),
      ]);
    }
  }
  // Ecken glaetten: Catmull-Rom ueberschiesst an engen Kontrollpunkten und
  // baut dann Knicks mit zwei Metern Radius. Ein paar Durchlaeufe eines
  // [1,2,1]-Filters machen daraus fahrbare Kurven.
  const tmp = pts.map((p) => [p[0], p[1]]);
  for (let pass = 0; pass < 26; pass++) {
    for (let i = 0; i < pts.length; i++) {
      const a = tmp[(i - 1 + pts.length) % pts.length];
      const b = tmp[i];
      const c = tmp[(i + 1) % pts.length];
      pts[i][0] = (a[0] + 2 * b[0] + c[0]) * 0.25;
      pts[i][1] = (a[1] + 2 * b[1] + c[1]) * 0.25;
    }
    for (let i = 0; i < pts.length; i++) { tmp[i][0] = pts[i][0]; tmp[i][1] = pts[i][1]; }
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
  SAMP.push({ x: pts[0][0], z: pts[0][1], yaw: SAMP[0].yaw, s: s, len: 0.0001, curv: 0 });
  for (let i = 0; i < segStart.length; i++) MARK.push(SAMP[segStart[i]].s);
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
  const rawCurv = SAMP.map((s2) => s2.curv);
  for (let i = 0; i < SAMP.length; i++) {
    let sum = 0, w = 0;
    for (let k = -6; k <= 6; k++) {
      const idx = (i + k + SAMP.length) % SAMP.length;
      const ww = 1 / (1 + Math.abs(k));
      sum += rawCurv[idx] * ww;
      w += ww;
    }
    SAMP[i].curv = sum / w;
  }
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
    for (let i = 0; i < SAMP.length; i += 6) {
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

// Liegt der Punkt innerhalb der Runde? Damit bleibt das Infield frei.
export function insideLoop(x, z) {
  let inside = false;
  // jeder dritte Punkt reicht fuer die Frage "drinnen oder draussen"
  const step = 3;
  for (let i = 0, j = SAMP.length - step; i < SAMP.length; j = i, i += step) {
    const a = SAMP[i], b = SAMP[j];
    if ((a.z > z) !== (b.z > z)) {
      const t = (z - a.z) / (b.z - a.z);
      if (x < a.x + t * (b.x - a.x)) inside = !inside;
    }
  }
  return inside;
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
  const p = sampleAt(0.035);
  return { x: p.x, z: p.z, yaw: p.yaw };
}

// ------------------------------------------------------------------ Streckenprofil
const L = LOOP_LEN;
const M = MARK;

function smoothstep(t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

function bumpAt(s, at, up, top, down, h) {
  const x1 = at + up, x2 = x1 + top, x3 = x2 + down;
  if (s <= at || s >= x3) return 0;
  if (s < x1) return h * smoothstep((s - at) / up);
  if (s < x2) return h;
  return h * (1 - smoothstep((s - x2) / down));
}

function whoops(s, at, len, amp, freq, fade) {
  if (s <= at || s >= at + len) return 0;
  const env = Math.min(1, (s - at) / (fade || 6), (at + len - s) / (fade || 6));
  return amp * Math.sin((s - at) * freq) * Math.max(0, env);
}

// Sandpassage: anderer Grip, hellerer Boden
const SAND = [M[21], M[22]];  // West-Gerade: weicher Sand

export function surfaceAt(frac) {
  const s = ((frac % 1) + 1) % 1 * L;
  if (s > SAND[0] && s < SAND[1]) return 'sand';
  return 'dirt';
}

// Hoehenverlauf der Runde: die Strecke steigt und faellt wie im Gelaende
function trackElevation(s) {
  const u = (s / L) * Math.PI * 2;
  return 2.3 * Math.sin(u * 2 + 0.7) + 1.1 * Math.sin(u * 5 + 2.1);
}

// Ein ganzer Sprung in einem Stueck: Auftritt, Kante, Luecke, Landehuegel mit
// langer Abfahrt. Die Absprunghoehe ist im Fahrwerk auf rund einen Meter
// gedeckelt (vy hoechstens 5 m/s), also fliegt das Bike je nach Tempo 13 bis
// 28 m weit. Der Landehuegel liegt mit seiner Krone bei Kante + 10 m und faellt
// danach 16 m flach ab - dort kommt jedes Tempo auf der Abfahrt auf, nicht auf
// der Kante. Die Abfahrt bleibt unter 7 Grad, sonst hebt die Kuppe selbst wieder
// ab und macht aus der Landung einen zweiten Sprung.
function jumpAt(s, at, kick, gap, land, back) {
  const up = 8;                       // Auftritt
  const rise = 4, top = 2;            // Auffahrt und Krone des Landehuegels
  const lip = at + up;
  const l0 = lip + gap;
  const crest = l0 + rise + top;
  let h = 0;
  if (s <= at || s >= crest + back) return 0;
  if (s < lip) h += kick * smoothstep((s - at) / up);
  else if (s < l0) h += kick * (1 - smoothstep((s - lip) / gap));
  if (s > l0 && s < l0 + rise) h += land * smoothstep((s - l0) / rise);
  else if (s >= l0 + rise && s < crest) h += land;
  else if (s >= crest) h += land * (1 - smoothstep((s - crest) / back));
  return h;
}

// Sprungsektionen in Metern Bogenlaenge ab dem Gate. Flanken bleiben flacher
// als 20 Grad - so wie auf einer gebauten Bahn, sonst wird jede Kante zur Rampe.
function featureHeight(s) {
  let h = 0;

  // Bremsbuckel vor Kurve 1 (kurz, flach)
  h += whoops(s, M[4] - 8, 26, 0.14, 1.9, 5);
  // Wellen auf der Ost-Geraden: kurz und hoch, werden ueberfahren
  h += whoops(s, M[6] + 4, Math.max(16, M[8] - M[6] - 12), 0.28, 1.30, 6);
  // Rhythm-Roller vor der Schikane
  h += bumpAt(s, M[8] + 4, 5, 3, 5, 0.55);
  h += bumpAt(s, M[8] + 14, 5, 3, 5, 0.7);
  // Tischsprung auf der Nord-Geraden: Auftritt, flache Krone, lange Abfahrt
  h += bumpAt(s, M[12] - 32, 10, 12, 18, 1.7);
  // Double: Kante bei 333, Landehuegel 335-363
  h += jumpAt(s, M[13] - 14, 1.5, 2, 1.0, 22);
  // Sprung in die S-Kurve: Kante bei 374, Landehuegel 376-404
  h += jumpAt(s, M[14] + 2, 1.6, 2, 1.05, 22);
  // Step-down nach dem Knick: Kante, danach 14 m Gefaelle
  h += bumpAt(s, M[16] + 8, 5, 3, 14, 1.1);
  // Roller auf der West-Geraden
  h += bumpAt(s, M[20] - 30, 5, 3, 5, 0.6);
  h += bumpAt(s, M[20] - 20, 5, 3, 5, 0.75);
  h += bumpAt(s, M[20] - 10, 5, 3, 5, 0.9);
  // Dragonback vor der Haarnadel: ein weiter Sprung statt zwei Kuppen
  h += jumpAt(s, M[22] - 28, 1.5, 2, 1.0, 22);
  // Kicker in die Startgerade: der Boden steigt dort um 5 Grad an, ein
  // Landehuegel darauf waere eine Rampe. Also nur die Kante - gelandet wird
  // auf der ansteigenden Bahn dahinter.
  h += jumpAt(s, M[24] - 20, 1.5, 4, 0, 0);
  return h;
}

// ------------------------------------------------------------------ Hoehenfeld
export function groundHeight(x, z) {
  const t = trackInfo(x, z);
  const ad = t.dist;
  const off = ad - TRACK_HALF;
  const sM = t.s * L;

  // Gelaende: sanfte Huegel ueber die ganze Karte
  let h = 2.2 * Math.sin(x * 0.0165 + 0.4) * Math.cos(z * 0.0142 - 0.3)
    + 1.15 * Math.sin(x * 0.031 - z * 0.027 + 1.2)
    + 0.40 * Math.sin(x * 0.087 + z * 0.071);

  const fade = 1 - smoothstep((off - 3) / 24);
  if (fade > 0.001) {
    // Strecke: Sprungprofil plus Hoehenverlauf der Runde
    let prof = featureHeight(sM) + trackElevation(sM);
    if (ad > TRACK_HALF * 0.7) {
      prof *= 1 - smoothstep((ad / TRACK_HALF - 0.72) / 0.28);
    }
    h += prof * fade;

    // Steilwand aussen in der Kurve (Berm)
    const c = t.curv;
    const strength = Math.min(2.3, Math.abs(c) * 38);
    if (strength > 0.18 && off < 1.7) {
      const outward = -Math.sign(c);
      const u = (t.signed * outward) / TRACK_HALF;
      if (u > 0.28) {
        const k = Math.min(1, (u - 0.28) / 0.72);
        h += strength * k * k * (1 - smoothstep((off + 1.7) / 1.7));
      }
    }
  }

  // Rand: Huegelkette zum Kartenende, damit man keine Kante sieht
  const edge = Math.max(Math.abs(x) / ARENA_X, Math.abs(z) / ARENA_Z);
  const rim = smoothstep((edge - 0.70) / 0.32);
  h += rim * rim * (18 + 7 * Math.sin(x * 0.06 + 1.3) * Math.cos(z * 0.05));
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
  const D = 1.6;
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
      uvs[u++] = x / 4.2;
      uvs[u++] = z / 4.2;
      // 0 auf dem Boden der Strecke, 1 im Wald
      const t = trackInfo(x, z);
      mask[m++] = smoothstep((t.dist - TRACK_HALF + 0.9) / 2.6);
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
function buildStripe(offset, halfWidth, yOff, material, sub) {
  const cols = (sub || 4) + 1;
  const list = [];
  for (let i = 0; i < SAMP.length; i++) list.push(i);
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
      uvs[u++] = x / 2.6;
      uvs[u++] = z / 2.6;
    }
  }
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
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_HALF * 2, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xe4e0d6, roughness: 0.85 })
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -s.yaw + Math.PI / 2;
  line.position.set(bx, groundHeight(bx, bz) + 0.04, bz);
  scene.add(line);
}

// ---------------------------------------------------- Streckenrand wie echt
// Was eine MX-Bahn am Rand hat: Absperrband auf rot-weissen Pfosten,
// Reifenstapel an den Kurvenausgaengen und Strohballen als Polster. Alles
// instanziert, kostet zusammen vier Zeichenaufrufe.
function buildRoadside(scene) {
  const lateral = TRACK_HALF + 1.15;
  const at = (s, lat) => ({
    x: s.x - Math.sin(s.yaw) * lat,
    z: s.z + Math.cos(s.yaw) * lat,
  });

  // Absperrband: ein durchgehendes Band in Kniehoehe, beidseitig
  const pos = [], uvs = [], idx = [];
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i < SAMP.length; i++) {
      const p = at(SAMP[i], side * lateral);
      const g = groundHeight(p.x, p.z);
      pos.push(p.x, g + 0.66, p.z, p.x, g + 0.82, p.z);
      uvs.push(i * 0.5, 0, i * 0.5, 1);
    }
    for (let i = 0; i < SAMP.length - 1; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const tapeGeo = new THREE.BufferGeometry();
  tapeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tapeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  tapeGeo.setIndex(idx);
  tapeGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(tapeGeo, new THREE.MeshStandardMaterial({
    color: 0xd9d5c6, roughness: 0.95, side: THREE.DoubleSide,
  })));

  // Pfosten alle 11 m, rot-weiss im Wechsel
  const posts = [];
  const cyc = new THREE.Color();
  for (let sM = 0; sM < LOOP_LEN; sM += 11) {
    const s = sampleAt(sM / LOOP_LEN);
    for (const side of [-1, 1]) {
      const p = at(s, side * lateral);
      posts.push({ x: p.x, z: p.z, y: groundHeight(p.x, p.z), c: (posts.length % 4 < 2) ? 0xe8ded2 : 0xc8371f });
    }
  }
  const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.0, 5).translate(0, 0.5, 0);
  const postMesh = new THREE.InstancedMesh(postGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.8 }), posts.length);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(1, 1, 1);
  posts.forEach((p, i) => {
    v4.set(p.x, p.y, p.z);
    m4.compose(v4, q4, s4);
    postMesh.setMatrixAt(i, m4);
    postMesh.setColorAt(i, cyc.setHex(p.c));
  });
  postMesh.instanceColor.needsUpdate = true;
  postMesh.castShadow = true;
  scene.add(postMesh);

  // Reifenstapel und Strohballen an den Kurvenausgaengen
  const tyres = [], bales = [];
  let lastS = -99;
  for (let sM = 0; sM < LOOP_LEN; sM += 4) {
    const s = sampleAt(sM / LOOP_LEN);
    const curv = trackInfo(s.x, s.z).curv;
    if (Math.abs(curv) < 0.02 || sM - lastS < 24) continue;
    lastS = sM;
    const out = -Math.sign(curv);
    const p = at(s, out * (lateral + 1.0));
    const g = groundHeight(p.x, p.z);
    for (let k = 0; k < 3; k++) tyres.push({ x: p.x, z: p.z, y: g + 0.14 + k * 0.27 });
    if ((tyres.length / 3) % 2 === 0) {
      const b = at(s, out * (lateral + 2.6));
      bales.push({ x: b.x, z: b.z, y: groundHeight(b.x, b.z) + 0.5, rot: s.yaw });
    }
  }
  const tyreGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.26, 10);
  const tyreMesh = new THREE.InstancedMesh(tyreGeo,
    new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.95 }), Math.max(1, tyres.length));
  tyres.forEach((p, i) => {
    v4.set(p.x, p.y, p.z);
    q4.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.7);
    m4.compose(v4, q4, s4);
    tyreMesh.setMatrixAt(i, m4);
  });
  tyreMesh.count = tyres.length;
  tyreMesh.castShadow = true;
  tyreMesh.receiveShadow = true;
  scene.add(tyreMesh);

  const baleGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.95, 10);
  const baleMesh = new THREE.InstancedMesh(baleGeo,
    new THREE.MeshStandardMaterial({ color: 0xa98c4e, roughness: 1 }), Math.max(1, bales.length));
  bales.forEach((p, i) => {
    v4.set(p.x, p.y, p.z);
    q4.setFromEuler(new THREE.Euler(0, p.rot, Math.PI / 2));
    m4.compose(v4, q4, s4);
    baleMesh.setMatrixAt(i, m4);
  });
  baleMesh.count = bales.length;
  baleMesh.castShadow = true;
  scene.add(baleMesh);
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
    polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8,
  });
  laneMat.map.repeat.set(1, 1);
  // 9 cm ueber dem Boden: das Deck ist ein 1.6-m-Raster und stach sonst mit
  // einzelnen Dreiecken durch die Fahrspur.
  const lane = buildStripe(0, TRACK_HALF - 0.35, 0.055, laneMat, 6);
  if (lane) scene.add(lane);

  const rutMat = new THREE.MeshStandardMaterial({
    map: dirt.map.clone(), normalMap: dirt.normal,
    color: 0x8c6c4a, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -12,
  });
  for (const off of [-1.6, 1.6]) {
    const rut = buildStripe(off, 0.2, 0.13, rutMat, 2);
    if (rut) scene.add(rut);
  }

  // helle Randlinie wie auf einer Naturstrecke abgesteckt
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xe6e2d8, roughness: 0.8,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  // Die Randlinie liegt genau auf der Kante der Fahrspur und deutlich darueber:
  // tiefer gesetzt blitzte sie als helle Dreiecke durch den Lehm.
  for (const off of [-(TRACK_HALF - 0.35), TRACK_HALF - 0.35]) {
    const line = buildStripe(off, 0.13, 0.11, lineMat, 1);
    if (line) scene.add(line);
  }

  buildGate(scene);
  const forest = buildForest(scene, { groundHeight, trackInfo, insideLoop, TRACK_HALF, ARENA_X, ARENA_Z });

  buildRoadside(scene);

  return { dirt, grass, plants: forest.plants };
}
