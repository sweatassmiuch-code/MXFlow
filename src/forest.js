import * as THREE from 'three';

// Wald rund um die Strecke: Fichten, Laub- und Birkenbaeume, Buesche, Farne
// und Grasbueschel. Alles als InstancedMesh - ein paar tausend Pflanzen kosten
// damit nur eine Handvoll Zeichenaufrufe. Der Wald beginnt erst weit hinter dem
// Streckenrand, das Infield bleibt frei: eine Lichtung mit Waldkante drumherum.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2(x, y) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

// ------------------------------------------------------------------ Texturen
// Feines Blattwerk als Karte: bricht die glatten Kegel- und Kugelflaechen auf,
// ohne dass Alpha-Test oder Overdraw dazukommt.
function foliageTexture(base) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = noise2(x / 22, y / 22) * 0.55 + noise2(x / 7, y / 7) * 0.3
        + noise2(x / 2.4, y / 2.4) * 0.15;
      const k = 0.62 + n * 0.75;
      d[(y * S + x) * 4] = base[0] * k;
      d[(y * S + x) * 4 + 1] = base[1] * k;
      d[(y * S + x) * 4 + 2] = base[2] * k;
      d[(y * S + x) * 4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Farn und Gras: Halme bzw. Wedel auf durchsichtigem Grund
function plantTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 128);
  if (kind === 'fern') {
    for (let i = 0; i < 9; i++) {
      const x0 = 6 + i * 6.5;
      const bend = (i - 4) * 6;
      const tipX = x0 + bend;
      g.beginPath();
      g.moveTo(32, 128);
      g.quadraticCurveTo(32 + bend * 0.5, 70, tipX, 14);
      g.lineWidth = 3;
      g.strokeStyle = 'rgb(96,134,64)';
      g.stroke();
      for (let k = 1; k < 9; k++) {
        const t = k / 9;
        const px = 32 + bend * 0.5 * t + (tipX - 32) * t * t;
        const py = 128 - t * 112;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + (i % 2 ? 11 : -11), py - 6);
        g.lineWidth = 2.6;
        g.strokeStyle = 'rgb(112,152,74)';
        g.stroke();
      }
    }
  } else {
    for (let i = 0; i < 15; i++) {
      const x0 = 6 + Math.random() * 52;
      const bend = (Math.random() - 0.5) * 34;
      const h = 44 + Math.random() * 76;
      g.beginPath();
      g.moveTo(x0, 128);
      g.quadraticCurveTo(x0 + bend * 0.4, 128 - h * 0.6, x0 + bend, 128 - h);
      g.lineWidth = 1.6 + Math.random() * 2.2;
      const shade = 116 + Math.random() * 74;
      g.strokeStyle = 'rgb(' + Math.round(shade * 0.52) + ',' + Math.round(shade) + ',' + Math.round(shade * 0.4) + ')';
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ Geometrie
function mergeGeos(list) {
  let vc = 0, ic = 0;
  for (const g of list) {
    vc += g.attributes.position.count;
    // Kugelgeometrien sind nicht indiziert, Kegel und Zylinder schon
    ic += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vc * 3);
  const nor = new Float32Array(vc * 3);
  const uvs = new Float32Array(vc * 2);
  const index = vc > 65535 ? new Uint32Array(ic) : new Uint16Array(ic);
  let vo = 0, io = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, ix = g.index;
    pos.set(p.array, vo * 3);
    nor.set(n.array, vo * 3);
    if (uv) uvs.set(uv.array, vo * 2);
    if (ix) {
      for (let i = 0; i < ix.count; i++) index[io + i] = ix.array[i] + vo;
      io += ix.count;
    } else {
      for (let i = 0; i < p.count; i++) index[io + i] = i + vo;
      io += p.count;
    }
    vo += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

function cone(r, h, y, segs) {
  const g = new THREE.ConeGeometry(r, h, segs || 8, 1, true);
  g.translate(0, y + h * 0.5, 0);
  return g;
}

function trunk(top, bottom, h) {
  return new THREE.CylinderGeometry(top, bottom, h, 6, 1, true).translate(0, h * 0.5, 0);
}

function lobe(r, x, y, z, sx, sy) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.scale(sx || 1, sy || 1, sx || 1);
  g.translate(x, y, z);
  return g;
}

// Helligkeit von unten nach oben als Vertexfarbe: billige Verschattung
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

// Alle Baumgeometrien sind auf Hoehe 1 normiert und werden mit der Baumhoehe
// skaliert - Stammdurchmesser und Kronenbreite stehen also im echten Verhaeltnis
// zur Hoehe (eine 15-m-Fichte hat rund 6 m Kronenbreite).

// Fichte: vier Etagen, nach oben schmaler - die Silhouette eines echten Baums
function firGeo(detail) {
  const parts = [trunk(0.013, 0.03, 0.46)];
  if (detail > 1) {
    parts.push(cone(0.25, 0.36, 0.10, 8));
    parts.push(cone(0.21, 0.33, 0.31, 8));
    parts.push(cone(0.16, 0.30, 0.53, 8));
    parts.push(cone(0.10, 0.27, 0.73, 7));
  } else {
    parts.push(cone(0.25, 0.58, 0.14, 6));
    parts.push(cone(0.15, 0.42, 0.56, 6));
  }
  const g = mergeGeos(parts);
  tintByHeight(g, 0.1, 1.05, 0.55, 1.0);
  return g;
}

// Laubbaum: drei versetzte Kronen statt einer Kugel
function broadGeo(detail) {
  const parts = [trunk(0.018, 0.033, 0.58)];
  if (detail > 1) {
    parts.push(lobe(0.20, 0.17, 0.66, 0.10, 1, 0.85));
    parts.push(lobe(0.27, 0, 0.78, 0, 1, 0.9));
    parts.push(lobe(0.18, -0.15, 0.70, -0.11, 1, 0.8));
  } else {
    parts.push(lobe(0.30, 0, 0.74, 0, 1, 0.86));
  }
  const g = mergeGeos(parts);
  tintByHeight(g, 0.2, 1.05, 0.5, 1.0);
  return g;
}

// Birke: heller duenner Stamm, luftige Krone
function birchGeo(detail) {
  const parts = [trunk(0.009, 0.016, 0.70)];
  if (detail > 1) {
    parts.push(lobe(0.19, 0, 0.84, 0, 0.85, 1.15));
    parts.push(lobe(0.13, 0.11, 0.72, 0.08, 1, 1.1));
    parts.push(lobe(0.12, -0.10, 0.76, -0.07, 1, 1.05));
  } else {
    parts.push(lobe(0.20, 0, 0.82, 0, 0.85, 1.1));
  }
  const g = mergeGeos(parts);
  tintByHeight(g, 0.2, 1.05, 0.72, 1.0);
  return g;
}

function bushGeo() {
  const g = mergeGeos([
    lobe(1, 0, 0.55, 0, 1.1, 0.8),
    lobe(0.66, 0.68, 0.36, 0.38, 1.1, 0.72),
  ]);
  // ohne Vertexfarbe liest der Shader Null und der Busch wird schwarz
  tintByHeight(g, 0, 1.1, 0.55, 1.05);
  return g;
}

function plantGeo(w, h) {
  const g = new THREE.BufferGeometry();
  const pos = [], uv = [], idx = [];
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
  // Normale nach oben: Gras wird wie der Boden von oben beleuchtet und
  // leuchtet nicht als helle Karte im Gegenlicht.
  const nrm = new Float32Array(pos.length);
  for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return g;
}

// ------------------------------------------------------------------ Aufbau
const NEAR_RANGE = 42;        // bis hierher volle Baumdetails und Schatten

export function buildForest(scene, o) {
  const rnd = seeded(20261204);
  const { groundHeight, trackInfo, insideLoop, TRACK_HALF, ARENA_X, ARENA_Z } = o;

  const firs = [], broads = [], birches = [], bushes = [], ferns = [], tufts = [];
  const maxX = ARENA_X - 3, maxZ = ARENA_Z - 3;

  for (let i = 0; i < 60000 && firs.length + broads.length + birches.length < 2200; i++) {
    const x = (rnd() * 2 - 1) * maxX;
    const z = (rnd() * 2 - 1) * maxZ;
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 15) continue;              // Wiese neben der Strecke bleibt frei
    const edge = Math.min(ARENA_X - Math.abs(x), ARENA_Z - Math.abs(z));
    const y = groundHeight(x, z);
    const roll = rnd();

    // Infield: offene Lichtung, nur am Rand ein paar Baeume
    if (insideLoop(x, z) && d < TRACK_HALF + 34 && edge > 24) continue;

    // Dichte aus Rauschen: lichte Stellen und dichter Wald im Wechsel
    let dens = 0.30 + 0.70 * noise2(x * 0.017, z * 0.017);
    if (edge < 34) dens = 1;                         // Waldkante zum Kartenrand
    if (rnd() > dens) continue;

    if (d < TRACK_HALF + 22 && roll < 0.5 && bushes.length < 600) {
      bushes.push({ x, y, z, s: 0.8 + rnd() * 1.1, rot: rnd() * 6.28, c: rnd() });
      continue;
    }
    const item = { x, y, z, rot: rnd() * 6.28, c: rnd(), d };
    if (roll < 0.50) { item.h = 8 + rnd() * 8; firs.push(item); }
    else if (roll < 0.80) { item.h = 7 + rnd() * 8; broads.push(item); }
    else { item.h = 7 + rnd() * 6; birches.push(item); }
  }

  // Unterwuchs direkt an der Strecke: Gras und Farne, keine Schatten
  for (let i = 0; i < 20000 && tufts.length < 1500; i++) {
    const x = (rnd() * 2 - 1) * (ARENA_X - 6);
    const z = (rnd() * 2 - 1) * (ARENA_Z - 6);
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 1.25 || d > TRACK_HALF + 9) continue;   // hinter dem Band
    tufts.push({ x, y: groundHeight(x, z), z, s: 0.55 + rnd() * 0.7, rot: rnd() * 6.28, c: rnd() });
  }
  for (let i = 0; i < 20000 && ferns.length < 900; i++) {
    const x = (rnd() * 2 - 1) * (ARENA_X - 4);
    const z = (rnd() * 2 - 1) * (ARENA_Z - 4);
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 8 || d > TRACK_HALF + 46) continue;
    ferns.push({ x, y: groundHeight(x, z), z, s: 0.55 + rnd() * 0.65, rot: rnd() * 6.28, c: rnd() });
  }

  const leafMap = foliageTexture([168, 186, 138]);
  const barkMap = foliageTexture([196, 172, 140]);
  const leafMat = new THREE.MeshStandardMaterial({
    map: leafMap, color: 0xffffff, roughness: 0.92, metalness: 0, vertexColors: true,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkMap, color: 0xffffff, roughness: 0.95, metalness: 0, vertexColors: true,
  });
  const bushMat = new THREE.MeshStandardMaterial({
    map: leafMap, color: 0xffffff, roughness: 0.95, metalness: 0, vertexColors: true,
  });

  const nearFir = firGeo(2), farFir = firGeo(1);
  const nearBroad = broadGeo(2), farBroad = broadGeo(1);
  const nearBirch = birchGeo(2), farBirch = birchGeo(1);
  const shrub = bushGeo();
  const tuftG = plantGeo(0.44, 0.52);
  const fernG = plantGeo(1.0, 0.85);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  function place(list, geoNear, geoFar, matNear, hue, sat, litBase) {
    // zwei Ebenen: nah mit Details und Schatten, fern grob ohne Schatten
    const nearList = [], farList = [];
    for (const t of list) {
      if (t.d < NEAR_RANGE) nearList.push(t); else farList.push(t);
    }
    const groups = [
      { items: nearList, geo: geoNear, shadow: true },
      { items: farList, geo: geoFar, shadow: false },
    ];
    for (const grp of groups) {
      if (!grp.items.length) continue;
      const mesh = new THREE.InstancedMesh(grp.geo, matNear, grp.items.length);
      grp.items.forEach((t, i) => {
        q.setFromAxisAngle(up, t.rot);
        pos.set(t.x, t.y - 0.25, t.z);
        const w = t.h * (0.86 + t.c * 0.3);
        scl.set(w, t.h, w);
        m4.compose(pos, q, scl);
        mesh.setMatrixAt(i, m4);
        col.setHSL(hue + t.c * 0.045, sat + t.c * 0.14, litBase + t.c * 0.1);
        mesh.setColorAt(i, col);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = grp.shadow;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  }

  place(firs, nearFir, farFir, leafMat, 0.29, 0.30, 0.10);
  place(broads, nearBroad, farBroad, leafMat, 0.23, 0.38, 0.16);
  place(birches, nearBirch, farBirch, leafMat, 0.22, 0.26, 0.24);

  // Buesche
  const bushMesh = new THREE.InstancedMesh(shrub, bushMat, Math.max(1, bushes.length));
  bushes.forEach((b, i) => {
    q.setFromAxisAngle(up, b.rot);
    pos.set(b.x, b.y + b.s * 0.25, b.z);
    scl.set(b.s * 1.3, b.s * 0.8, b.s * 1.3);
    m4.compose(pos, q, scl);
    bushMesh.setMatrixAt(i, m4);
    col.setHSL(0.25 + b.c * 0.07, 0.40 + b.c * 0.16, 0.13 + b.c * 0.11);
    bushMesh.setColorAt(i, col);
  });
  bushMesh.count = bushes.length;
  bushMesh.instanceMatrix.needsUpdate = true;
  if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
  bushMesh.castShadow = false;
  bushMesh.receiveShadow = true;
  bushMesh.matrixAutoUpdate = false;
  bushMesh.computeBoundingSphere();
  scene.add(bushMesh);

  // Farne und Grasbueschel: ein Draw-Call je Art, kein Schatten
  const plantMat = new THREE.MeshLambertMaterial({
    map: plantTexture('grass'), alphaTest: 0.45, side: THREE.DoubleSide, color: 0xffffff,
  });
  const fernMat = new THREE.MeshLambertMaterial({
    map: plantTexture('fern'), alphaTest: 0.45, side: THREE.DoubleSide, color: 0xffffff,
  });

  function scatter(list, geo, mat, tint) {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      pos.set(t.x, t.y - 0.03, t.z);
      scl.set(t.s, t.s * (0.85 + t.c * 0.5), t.s);
      m4.compose(pos, q, scl);
      mesh.setMatrixAt(i, m4);
      col.setHSL(tint[0] + t.c * 0.07, tint[1] + t.c * 0.14, tint[2] + t.c * 0.16);
      mesh.setColorAt(i, col);
    });
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  }

  const fernsMesh = scatter(ferns, fernG, fernMat, [0.25, 0.34, 0.34]);
  const tuftsMesh = scatter(tufts, tuftG, plantMat, [0.26, 0.44, 0.26]);

  return {
    trees: firs.length + broads.length + birches.length,
    near: firs.length + broads.length + birches.length,
    tufts: tufts.length,
    plants: [fernsMesh, tuftsMesh],
  };
}
