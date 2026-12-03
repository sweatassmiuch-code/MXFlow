import * as THREE from 'three';

export const FINISH_X = 900;
export const TRACK_HALF = 15;

export function centerZ(x) {
  return Math.sin(x * 0.0042) * 26 + Math.sin(x * 0.0101 + 1.7) * 10;
}

function sstep(t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

function bump(x, s, up, top, down, h) {
  const x1 = s + up, x2 = x1 + top, x3 = x2 + down;
  if (x <= s || x >= x3) return 0;
  if (x < x1) return h * sstep((x - s) / up);
  if (x < x2) return h;
  return h * (1 - sstep((x - x2) / down));
}

// Absatz: Rampe hinauf, Plateau, dann senkrechter Absturz (Step-down)
function stepDown(x, s, h) {
  const up = 8, top = 7, down = 2.5;
  if (x <= s || x >= s + up + top + down) return 0;
  if (x < s + up) return h * sstep((x - s) / up);
  if (x < s + up + top) return h;
  return h * (1 - (x - s - up - top) / down);
}

function whoops(x, s, len, amp, freq) {
  if (x <= s || x >= s + len) return 0;
  const env = Math.max(0, Math.min(1, (x - s) / 8, (s + len - x) / 8));
  return amp * Math.sin((x - s) * freq) * env;
}

// ---------------------------------------------------------------- Streckenlayout
function featureHeight(x) {
  let h = 0;
  h += bump(x, 85, 9, 14, 11, 2.2);      // Tabletop 1
  h += bump(x, 145, 7, 0, 3, 2.1);       // Kicker
  h += bump(x, 166, 8, 10, 12, 2.4);     // Landung (Double)
  h += whoops(x, 210, 55, 0.70, 1.5);    // Wellen
  h += bump(x, 300, 16, 6, 9, 3.2);      // Step-up
  h += bump(x, 352, 8, 2, 7, 1.7);       // Sprung in die Kurve
  h += bump(x, 445, 10, 16, 12, 3.8);    // grosser Tabletop
  h += bump(x, 520, 6, 0, 3, 1.9);       // kleiner Kicker
  h += bump(x, 538, 7, 9, 11, 2.0);      // Landung
  h += whoops(x, 575, 60, 0.55, 1.25);   // Rhythmus-Wellen
  h += stepDown(x, 672, 3.2);            // Step-down
  h += bump(x, 745, 10, 2, 5, 3.4);      // Ski-Jump
  h += bump(x, 835, 10, 10, 12, 2.6);    // Zielsprung
  return h;
}

function curveEnv(x, a, b) {
  if (x <= a || x >= b) return 0;
  const t = (x - a) / (b - a);
  return Math.sin(t * Math.PI);
}

// Kurven mit Steilwand (Berm)
function bermStrength(x) {
  return Math.max(curveEnv(x, 348, 438), curveEnv(x, 610, 668));
}

export function groundHeight(x, z) {
  const s = z - centerZ(x);
  let h = 1.1 * Math.sin(x * 0.016) + 0.7 * Math.sin(x * 0.041 + 2.0);
  h += featureHeight(x);
  // Woelbung nur innerhalb der Strecke - unbegrenzt ergab das riesige
  // Canyon-Waende direkt neben dem Kurs.
  h += 0.008 * Math.min(s * s, TRACK_HALF * TRACK_HALF);

  const absS = Math.abs(s);
  const bank = bermStrength(x);
  if (bank > 0) {
    const edge = TRACK_HALF - 5.0;
    if (absS > edge) {
      const t = Math.min(1, (absS - edge) / 5.0);
      h += t * t * 2.8 * bank;
    }
  }

  const off = absS - TRACK_HALF;
  if (off > 0) {
    // Sanfte Haenge statt Canyon-Waende
    h += Math.min(off * 0.16, 3.6);
    h += Math.sin(x * 0.35 + z * 0.2) * 0.35 * Math.min(1, off * 0.08);
    h += Math.sin(x * 0.055 + 1.3) * Math.sin(z * 0.045) * Math.min(3.2, off * 0.10);
  }
  return h;
}

export function groundNormal(x, z, target = new THREE.Vector3()) {
  const d = 1.2;
  const hL = groundHeight(x - d, z);
  const hR = groundHeight(x + d, z);
  const hD = groundHeight(x, z - d);
  const hU = groundHeight(x, z + d);
  return target.set(hL - hR, 2 * d, hD - hU).normalize();
}

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dirtTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#8a6a45';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256, y = Math.random() * 256;
    const r = 0.5 + Math.random() * 1.9;
    const v = Math.random();
    g.fillStyle = v < 0.45 ? 'rgba(58,41,26,0.35)' : v < 0.8 ? 'rgba(163,132,92,0.32)' : 'rgba(214,193,152,0.26)';
    g.beginPath();
    g.arc(x, y, r, 0, 6.2832);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  const cols = 16, rows = 2, cw = c.width / cols, ch = c.height / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? '#f4f4f4' : '#15171a';
      g.fillRect(x * cw, y * ch, cw, ch);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function bannerTexture(text, bg) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 256);
  g.fillStyle = 'rgba(255,255,255,0.14)';
  for (let i = -256; i < 1024; i += 64) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 32, 0); g.lineTo(i + 32 - 256, 256); g.lineTo(i - 256, 256);
    g.closePath(); g.fill();
  }
  g.fillStyle = '#ffffff';
  g.font = 'bold 132px ui-sans-serif, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 512, 138);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Die Flaeche folgt dem Gelaende in der Breite (mehrere Stuetzpunkte).
function buildRibbon(offset, halfWidth, yOff, material, sub) {
  const cols = (sub || 8) + 1;
  const xs = [];
  for (let x = -30; x <= FINISH_X + 60; x += 2) xs.push(x);
  const positions = new Float32Array(xs.length * cols * 3);
  const uvs = new Float32Array(xs.length * cols * 2);
  let p = 0, u = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const cz = centerZ(x) + offset;
    for (let j = 0; j < cols; j++) {
      const z = cz - halfWidth + (j / (cols - 1)) * halfWidth * 2;
      positions[p++] = x; positions[p++] = groundHeight(x, z) + yOff; positions[p++] = z;
      uvs[u++] = x / 5; uvs[u++] = z / 5;
    }
  }
  const idx = [];
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

// Startlinie: folgt dem Gelaende in der Breite, damit sie nicht als Brett
// in der Luft haengt.
function startLine(scene, x, depth, material) {
  const cols = 9;
  const half = TRACK_HALF - 0.8;
  const xs = [x - depth / 2, x + depth / 2];
  const positions = [];
  const uvs = [];
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < cols; j++) {
      const z = centerZ(xs[i]) - half + (j / (cols - 1)) * half * 2;
      positions.push(xs[i], groundHeight(xs[i], z) + 0.05, z);
      uvs.push(i, j / (cols - 1));
    }
  }
  const idx = [];
  for (let j = 0; j < cols - 1; j++) {
    const a = j, b = j + 1, c = cols + j, d = cols + j + 1;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const line = new THREE.Mesh(geo, material);
  line.receiveShadow = true;
  scene.add(line);
}

// Strohballen an den Kurvenausgaengen
function hayBales(scene) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xd8bf7a, roughness: 0.95 });
  const geo = new THREE.CylinderGeometry(0.62, 0.62, 1.2, 10);
  const spots = [];
  const push = (x, side) => {
    const z = centerZ(x) + side * (TRACK_HALF + 2.4);
    spots.push([x, z]);
  };
  for (let i = 0; i < 10; i++) {
    push(352 + i * 8, -1);
    push(618 + i * 6, 1);
    push(440 + i * 7, 1);
  }
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < spots.length; i++) {
    const [x, z] = spots[i];
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i % 4) * 0.2);
    v.set(x, groundHeight(x, z) + 0.6, z);
    m4.compose(v, q, sc);
    mesh.setMatrixAt(i, m4);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

// Werbebanden seitlich der Strecke
function sponsorBoards(scene, texA, texB) {
  const mats = [
    new THREE.MeshStandardMaterial({ map: texA, side: THREE.DoubleSide, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ map: texB, side: THREE.DoubleSide, roughness: 0.85 }),
  ];
  const geo = new THREE.PlaneGeometry(5.2, 1.1);
  const xs = [60, 120, 190, 260, 330, 420, 500, 590, 680, 760, 850];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const dzdx = (centerZ(x + 1) - centerZ(x - 1)) / 2;
    const yaw = Math.atan2(1, dzdx);
    const side = i % 2 === 0 ? 1 : -1;
    const z = centerZ(x) + side * (TRACK_HALF + 3.4);
    const board = new THREE.Mesh(geo, mats[i % 2]);
    board.position.set(x, groundHeight(x, z) + 1.0, z);
    board.rotation.y = yaw + Math.PI;
    board.castShadow = true;
    scene.add(board);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.8 });
    for (const s2 of [-1, 1]) {
      const pz = z + s2 * 0.9 * Math.sin(yaw);
      const px = x + s2 * 0.9 * Math.cos(yaw);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6), postMat);
      post.position.set(px, groundHeight(px, pz) + 0.5, pz);
      scene.add(post);
    }
  }
}

function edgeMarkers(scene) {
  const red = new THREE.MeshStandardMaterial({ color: 0xe0311f, roughness: 0.7 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.7 });
  const geo = new THREE.CylinderGeometry(0.09, 0.09, 1.15, 6);
  const count = 72;
  const a = new THREE.InstancedMesh(geo, red, count);
  const b = new THREE.InstancedMesh(geo, white, count);
  const m4 = new THREE.Matrix4();
  let ia = 0, ib = 0;
  for (let i = 0; i < 36; i++) {
    const x = 8 + i * 25;
    for (const side of [-1, 1]) {
      const z = centerZ(x) + side * (TRACK_HALF + 1.1);
      const y = groundHeight(x, z);
      m4.makeTranslation(x, y + 0.55, z);
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) { a.setMatrixAt(ia++, m4); }
      else { b.setMatrixAt(ib++, m4); }
    }
  }
  a.count = ia;
  b.count = ib;
  a.castShadow = false;
  b.castShadow = false;
  scene.add(a);
  scene.add(b);
}

function gate(scene, x, texture, width, height) {
  const cz = centerZ(x);
  const dzdx = (centerZ(x + 1) - centerZ(x - 1)) / 2;
  const yaw = Math.atan2(1, dzdx);
  const ground = groundHeight(x, cz);
  const bannerMat = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.9 });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(width, height), bannerMat);
  banner.position.set(x, ground + 4.6, cz);
  // Die Plane schaut sonst vom Fahrer weg - dadurch war das Logo gespiegelt.
  banner.rotation.y = yaw + Math.PI;
  banner.castShadow = true;
  scene.add(banner);

  const postMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.7, metalness: 0.3 });
  const postGeo = new THREE.CylinderGeometry(0.28, 0.28, 8.2, 10);
  const nx = dzdx, nz = -1;
  const nl = Math.hypot(nx, nz);
  for (const sgn of [-1, 1]) {
    const px = x + (nx / nl) * (width / 2 + 0.5) * sgn;
    const pz = cz + (nz / nl) * (width / 2 + 0.5) * sgn;
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(px, groundHeight(px, pz) + 4.0, pz);
    post.castShadow = true;
    scene.add(post);
  }
}

export function buildTrack(scene) {
  const dirt = dirtTexture();

  const X0 = -80, X1 = FINISH_X + 180, DX = 5;
  const Z0 = -230, Z1 = 230, DZ = 6;
  const nx = Math.round((X1 - X0) / DX) + 1;
  const nz = Math.round((Z1 - Z0) / DZ) + 1;

  const positions = new Float32Array(nx * nz * 3);
  const uvs = new Float32Array(nx * nz * 2);
  let p = 0, u = 0;
  for (let ix = 0; ix < nx; ix++) {
    const x = X0 + ix * DX;
    for (let iz = 0; iz < nz; iz++) {
      const z = Z0 + iz * DZ;
      positions[p++] = x;
      positions[p++] = groundHeight(x, z);
      positions[p++] = z;
      uvs[u++] = x / 9;
      uvs[u++] = z / 9;
    }
  }

  const idx = [];
  for (let ix = 0; ix < nx - 1; ix++) {
    for (let iz = 0; iz < nz - 1; iz++) {
      const a = ix * nz + iz;
      const b = a + 1;
      const c = a + nz;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const groundMat = new THREE.MeshStandardMaterial({ map: dirt, roughness: 1, metalness: 0 });
  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  const trackMat = new THREE.MeshStandardMaterial({
    map: dirt.clone(), color: 0xdcc09a, roughness: 0.95, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  trackMat.map.repeat.set(1, 1);
  scene.add(buildRibbon(0, TRACK_HALF - 0.4, 0.06, trackMat, 10));

  const rutMat = new THREE.MeshStandardMaterial({
    color: 0x5c452c, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  scene.add(buildRibbon(-3.6, 0.45, 0.09, rutMat, 2));
  scene.add(buildRibbon(3.4, 0.45, 0.09, rutMat, 2));

  gate(scene, 0, bannerTexture('MXFLOW', '#e0311f'), 17, 2.6);
  gate(scene, FINISH_X, checkerTexture(), 19, 2.2);

  // Streckenbegrenzung links/rechts
  edgeMarkers(scene);
  hayBales(scene);
  sponsorBoards(scene, bannerTexture('REDLINE RACER', '#15171b'), bannerTexture('MOTOCROSS', '#e0311f'));

  const rand = mulberry32(0x4d58466c);
  const m4 = new THREE.Matrix4();

  // ---------------------------------------------------------------- Reifenstapel
  const tyreGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.34, 12);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.95 });
  const tyreCount = 80;
  const tyres = new THREE.InstancedMesh(tyreGeo, tyreMat, tyreCount);
  for (let i = 0; i < tyreCount; i++) {
    const x = 20 + (i / tyreCount) * (FINISH_X + 40);
    const side = i % 2 === 0 ? 1 : -1;
    const z = centerZ(x) + side * (TRACK_HALF + 1.6 + rand() * 1.2);
    const y = groundHeight(x, z) + 0.18 + (i % 5 === 0 ? 0.34 : 0);
    m4.makeTranslation(x, y, z);
    tyres.setMatrixAt(i, m4);
  }
  tyres.castShadow = true;
  tyres.receiveShadow = true;
  scene.add(tyres);

  // ---------------------------------------------------------------- Baeume
  const treeGeo = new THREE.ConeGeometry(2.1, 6.2, 6);
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x2c5734, roughness: 0.95, flatShading: true });
  const trunkGeo = new THREE.CylinderGeometry(0.26, 0.34, 1.8, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3726, roughness: 1 });
  const treeCount = 150;
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, treeCount);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  for (let i = 0; i < treeCount; i++) {
    const x = -40 + rand() * (FINISH_X + 120);
    const side = rand() < 0.5 ? 1 : -1;
    const z = centerZ(x) + side * (TRACK_HALF + 10 + rand() * 30);
    const y = groundHeight(x, z);
    const s = 0.7 + rand() * 0.8;
    m4.makeScale(s, s, s);
    m4.setPosition(x, y + 1.5 * s + 5.6 * s * 0.5, z);
    trees.setMatrixAt(i, m4);
    m4.makeScale(s, s, s);
    m4.setPosition(x, y + 0.9 * s, z);
    trunks.setMatrixAt(i, m4);
  }
  trees.castShadow = true;
  trunks.castShadow = true;
  scene.add(trees);
  scene.add(trunks);

  // ---------------------------------------------------------------- Fahnen (instanced)
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xe0311f, roughness: 0.8, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8dde4, roughness: 0.6 });
  const flagCount = 12;
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6), poleMat, flagCount);
  const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 0.7), flagMat, flagCount);
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < flagCount; i++) {
    const x = 40 + i * 72;
    const side = i % 2 === 0 ? 1 : -1;
    const z = centerZ(x) + side * (TRACK_HALF + 2.6);
    const y = groundHeight(x, z);
    m4.makeTranslation(x, y + 1.7, z);
    poles.setMatrixAt(i, m4);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5 * side);
    v.set(x + 0.55, y + 3.0, z);
    m4.compose(v, q, sc);
    flags.setMatrixAt(i, m4);
  }
  scene.add(poles);
  scene.add(flags);

  // ---------------------------------------------------------------- Ferne Berge
  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x93a9c0, roughness: 1, flatShading: true, fog: false });
  const mountainCount = 26;
  const mountains = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 5), mountainMat, mountainCount);
  for (let i = 0; i < mountainCount; i++) {
    const a = (i / mountainCount) * Math.PI * 2 + rand() * 0.12;
    const rad = 470 + rand() * 220;
    const mx = 430 + Math.cos(a) * rad;
    const mz = Math.sin(a) * rad;
    const h = 90 + rand() * 130;
    const w = 110 + rand() * 120;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
    v.set(mx, h * 0.5 - 18, mz);
    sc.set(w, h, w);
    m4.compose(v, q, sc);
    mountains.setMatrixAt(i, m4);
  }
  mountains.castShadow = false;
  mountains.receiveShadow = false;
  scene.add(mountains);

  return { ground, dirt };
}
