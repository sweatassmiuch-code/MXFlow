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

function whoops(x, s, len, amp, freq) {
  if (x <= s || x >= s + len) return 0;
  const env = Math.max(0, Math.min(1, (x - s) / 8, (s + len - x) / 8));
  return amp * Math.sin((x - s) * freq) * env;
}

function featureHeight(x) {
  let h = 0;
  h += bump(x, 30, 26, 18, 26, 1.7);
  h += bump(x, 120, 16, 8, 16, 2.5);
  h += whoops(x, 205, 65, 0.85, 1.35);
  h += bump(x, 300, 20, 16, 20, 4.6);
  h += bump(x, 390, 15, 2, 5, 5.2);
  h += bump(x, 425, 14, 0, 16, 3.4);
  h += bump(x, 500, 12, 12, 18, 3.2);
  h += bump(x, 590, 20, 3, 6, 6.4);
  h += bump(x, 632, 18, 0, 22, 4.2);
  h += whoops(x, 705, 60, 0.75, 1.2);
  h += bump(x, 800, 18, 20, 18, 4.0);
  return h;
}

export function groundHeight(x, z) {
  const s = z - centerZ(x);
  let h = 1.3 * Math.sin(x * 0.016) + 0.8 * Math.sin(x * 0.041 + 2.0);
  h += featureHeight(x);
  h += 0.011 * s * s;
  const off = Math.abs(s) - TRACK_HALF;
  if (off > 0) {
    h += Math.min(off * 0.28, 7);
    h += Math.sin(x * 0.35 + z * 0.2) * 0.4 * Math.min(1, off * 0.08);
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
  for (let i = 0; i < 5200; i++) {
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

function buildRibbon(offset, halfWidth, yOff, material) {
  const xs = [];
  for (let x = -30; x <= FINISH_X + 60; x += 2) xs.push(x);
  const positions = new Float32Array(xs.length * 2 * 3);
  const uvs = new Float32Array(xs.length * 2 * 2);
  let p = 0, u = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const cz = centerZ(x) + offset;
    const zL = cz - halfWidth, zR = cz + halfWidth;
    positions[p++] = x; positions[p++] = groundHeight(x, zL) + yOff; positions[p++] = zL;
    positions[p++] = x; positions[p++] = groundHeight(x, zR) + yOff; positions[p++] = zR;
    uvs[u++] = x / 5; uvs[u++] = zL / 5;
    uvs[u++] = x / 5; uvs[u++] = zR / 5;
  }
  const idx = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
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

function gate(scene, x, texture, width, height) {
  const cz = centerZ(x);
  const dzdx = (centerZ(x + 1) - centerZ(x - 1)) / 2;
  const yaw = Math.atan2(1, dzdx);
  const ground = groundHeight(x, cz);

  const bannerMat = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.9 });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(width, height), bannerMat);
  banner.position.set(x, ground + 4.6, cz);
  banner.rotation.y = yaw;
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

  const X0 = -70, X1 = FINISH_X + 170, DX = 4;
  const Z0 = -150, Z1 = 150, DZ = 4;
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
    map: dirt.clone(), color: 0xd9b489, roughness: 0.95, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  trackMat.map.repeat.set(1, 1);
  scene.add(buildRibbon(0, TRACK_HALF - 0.4, 0.06, trackMat));

  const rutMat = new THREE.MeshStandardMaterial({
    color: 0x5c452c, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  scene.add(buildRibbon(-3.6, 0.45, 0.09, rutMat));
  scene.add(buildRibbon(3.4, 0.45, 0.09, rutMat));

  gate(scene, 0, bannerTexture('MXFlow', '#e0311f'), 17, 2.6);
  gate(scene, FINISH_X, checkerTexture(), 19, 2.2);

  const rand = mulberry32(0x4d58466c);

  const tyreGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.34, 12);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.95 });
  const tyreCount = 96;
  const tyres = new THREE.InstancedMesh(tyreGeo, tyreMat, tyreCount);
  const m4 = new THREE.Matrix4();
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
    const z = centerZ(x) + side * (TRACK_HALF + 9 + rand() * 34);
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

  const flagMat = new THREE.MeshStandardMaterial({ color: 0xe0311f, roughness: 0.8, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8dde4, roughness: 0.6 });
  for (let i = 0; i < 12; i++) {
    const x = 40 + i * 72;
    const side = i % 2 === 0 ? 1 : -1;
    const z = centerZ(x) + side * (TRACK_HALF + 2.6);
    const y = groundHeight(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6), poleMat);
    pole.position.set(x, y + 1.7, z);
    scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), flagMat);
    flag.position.set(x + 0.55, y + 3.0, z);
    flag.rotation.y = 0.5 * side;
    scene.add(flag);
  }

  return { ground, dirt };
}
