import * as THREE from 'three';

// Wald rund um die Strecke. Direkt an der Bahn stehen schlanke 3D-Fichten
// (nah, mit Schatten), alles dahinter sind gemalte Baumkarten aus drei
// gekreuzten Ebenen - das ist die einzige Moeglichkeit, ein paar tausend
// Baeume glaubwuerdig und trotzdem in wenigen Zeichenaufrufen zu zeigen.
// Ganz aussen liegt ein Kranz sehr hoher Tannen, damit der Horizont dicht ist.
const TAU = Math.PI * 2;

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
// Graustufen-Rauschen mit senkrechten Streifen: Nadelstruktur auf den Etagen,
// Rinde auf dem Stamm. Die Farbe kommt aus den Vertex- und Instanzfarben.
function needleTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = noise2(x / 11, y / 11) * 0.5 + noise2(x / 4.2, y / 4.2) * 0.32
        + noise2(x / 1.7, y / 1.7) * 0.18;
      const streak = Math.sin((x / S) * TAU * 19 + Math.sin((y / S) * TAU * 3) * 2.2) * 0.5 + 0.5;
      const k = 0.58 + n * 0.34 + streak * 0.16;
      const v = Math.round(Math.min(255, k * 255));
      const i = (y * S + x) * 4;
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ Baumkarten
// Gemalte Baeume fuer die Kreuzebenen. Fichten und Kiefern mit haengenden
// Zweigen, Laubbaeume mit lockeren Kronen - mit Licht von links oben, damit
// die Karten auch ohne Beleuchtung plastisch wirken.
function treeCard(kind, variant) {
  const W = 256, H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const rnd = seeded(977 + variant * 7919 + kind.length * 131);
  g.clearRect(0, 0, W, H);
  g.lineCap = 'round';
  g.lineJoin = 'round';

  const cx = W * 0.5;

  function green(base, t) {
    // base: 0 sehr dunkel .. 1 hell, t: 0 unten .. 1 oben
    const r = Math.round(38 + base * 58 + t * 16);
    const gg = Math.round(62 + base * 66 + t * 14);
    const b = Math.round(42 + base * 40 + t * 12);
    return 'rgb(' + r + ',' + gg + ',' + b + ')';
  }

  if (kind === 'broad') {
    // Stamm mit drei Aesten
    g.strokeStyle = 'rgb(78,62,46)';
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(cx, H * 0.99);
    g.lineTo(cx + (variant ? 6 : -5), H * 0.56);
    g.stroke();
    g.lineWidth = 7;
    for (const [dx, dy] of [[-72, 250], [66, 236], [-24, 190]]) {
      g.beginPath();
      g.moveTo(cx, H * 0.62);
      g.quadraticCurveTo(cx + dx * 0.4, H * 0.5, cx + dx, dy);
      g.stroke();
    }
    // Krone: viele kleine Blattklumpen, unten dunkel, oben hell
    for (let i = 0; i < 130; i++) {
      const a = rnd() * TAU;
      const rr = Math.pow(rnd(), 0.55);
      const x = cx + Math.cos(a) * rr * W * 0.44;
      const y = H * 0.34 + Math.sin(a) * rr * H * 0.26 + (rnd() - 0.5) * H * 0.05;
      const r = 7 + rnd() * 17;
      const t = 1 - Math.min(1, Math.max(0, (y - H * 0.1) / (H * 0.45)));
      const lit = 0.25 + Math.max(0, -Math.cos(a)) * 0.55 + t * 0.35;
      g.fillStyle = green(Math.min(1, lit), t);
      g.beginPath();
      g.ellipse(x, y, r * (0.8 + rnd() * 0.5), r * (0.6 + rnd() * 0.4), a, 0, TAU);
      g.fill();
    }
    // ein paar Luecken ins Licht
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 26; i++) {
      const a = rnd() * TAU, rr = 0.35 + rnd() * 0.6;
      const x = cx + Math.cos(a) * rr * W * 0.36;
      const y = H * 0.34 + Math.sin(a) * rr * H * 0.22;
      g.beginPath();
      g.arc(x, y, 3 + rnd() * 7, 0, TAU);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    return finishCard(c);
  }

  // ---------------- Nadelbaum (Fichte oder Kiefer)
  const pine = kind === 'pine';
  const trunkTop = pine ? H * 0.28 : H * 0.12;
  g.strokeStyle = 'rgb(72,58,44)';
  g.lineWidth = pine ? 11 : 8;
  g.beginPath();
  g.moveTo(cx + 2, H * 0.995);
  g.quadraticCurveTo(cx - 2, H * 0.6, cx + (variant ? 4 : -3), trunkTop);
  g.stroke();

  const tiers = pine ? 8 : (variant ? 17 : 15);
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);                    // 0 unten, 1 oben
    const yBase = pine
      ? H * (0.30 - t * 0.24)
      : H * (0.97 - t * 0.87);
    const span = pine
      ? W * (0.30 - t * 0.18) + 6
      : Math.pow(1 - t, 1.05) * W * 0.40 + 5;
    const droop = H * (pine ? 0.012 : 0.036 - t * 0.018);
    const branches = pine ? 7 : 9;

    for (let k = 0; k < branches; k++) {
      const u = (k + 0.5) / branches;
      for (const s of [-1, 1]) {
        const len = span * (0.55 + 0.45 * rnd());
        const tipX = cx + s * len;
        const tipY = yBase + droop * (0.4 + u * 2.2) + (rnd() - 0.5) * droop;
        // Schattenseite zuerst, dann die belichtete Oberseite
        g.strokeStyle = green(0.16 + rnd() * 0.26, t);
        g.lineWidth = Math.max(1.4, (1 - t) * 4.2 + 0.8);
        g.beginPath();
        g.moveTo(cx, yBase - droop * 0.8);
        g.quadraticCurveTo(cx + s * len * 0.55, yBase - droop * 1.1, tipX, tipY);
        g.stroke();
        g.strokeStyle = green(0.52 + rnd() * 0.40, t);
        g.lineWidth = Math.max(0.9, (1 - t) * 2.3 + 0.5);
        g.beginPath();
        g.moveTo(cx, yBase - droop * 1.5);
        g.quadraticCurveTo(cx + s * len * 0.5, yBase - droop * 1.9, tipX, tipY - droop * 0.9);
        g.stroke();
        // kurze Nadelbueschel am Zweig
        for (let n = 1; n < 4; n++) {
          const q = n / 4;
          const px = cx + s * len * q;
          const py = yBase - droop * (1.1 + q * 0.2) + (tipY - yBase) * q * q;
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(px + s * 4, py + 3 + rnd() * 3);
          g.stroke();
        }
      }
    }
  }
  // Spitze
  g.strokeStyle = green(0.6, 1);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(cx, H * (pine ? 0.20 : 0.03));
  g.lineTo(cx + 1, H * (pine ? 0.28 : 0.10));
  g.stroke();
  return finishCard(c);
}

// Die Karte wird als DataTexture hochgeladen: bei einer CanvasTexture sind die
// transparenten Pixel schwarz, und die Mipmaps ziehen diesen Rand beim
// Verkleinern in den Baum - genau daher kamen die schwarzen Tannen. Hier bleibt
// das RGB der unsichtbaren Pixel gruen, nur das Alpha ist null.
function finishCard(c) {
  const W = c.width, H = c.height;
  const src = c.getContext('2d').getImageData(0, 0, W, H).data;
  const out = new Uint8Array(src.length);
  for (let y = 0; y < H; y++) {
    const row = (H - 1 - y) * W * 4;
    for (let x = 0; x < W; x++) {
      const i = row + x * 4, o = (y * W + x) * 4;
      const a = src[i + 3];
      out[o + 3] = a;
      if (a < 10) {
        out[o] = 46; out[o + 1] = 64; out[o + 2] = 44;
      } else {
        out[o] = src[i]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + 2];
      }
    }
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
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

function trunk(top, bottom, h) {
  return new THREE.CylinderGeometry(top, bottom, h, 5, 1, true).translate(0, h * 0.5, 0);
}

function lobe(r, x, y, z) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.84 + hash2(i * 7 + x * 91, i * 13 + z * 57) * 0.34;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.translate(x, y, z);
  g.computeVertexNormals();
  return g;
}

// Farben: Stamm braun, Nadelwerk gedeckt gruen mit dunklem Fuss.
function paintTree(geo, trunkTop, leaf) {
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    const t = Math.min(1, Math.max(0, y));
    if (r < 0.05 && y < trunkTop) {
      colors[i * 3] = 0.40 + t * 0.10;
      colors[i * 3 + 1] = 0.31 + t * 0.08;
      colors[i * 3 + 2] = 0.22 + t * 0.05;
    } else {
      const k = 0.44 + 0.56 * Math.pow(t, 0.8);
      colors[i * 3] = leaf[0] * k;
      colors[i * 3 + 1] = leaf[1] * k;
      colors[i * 3 + 2] = leaf[2] * k;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

// Schlanke Fichte: neun gestaffelte Etagen mit haengendem, ausgezacktem Rand.
function spruceGeo() {
  const parts = [];
  const bottom = 0.14;
  const segs = 8;
  const tiers = 9;
  parts.push(trunk(0.010, 0.024, bottom + 0.14));
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y0 = bottom + (1 - bottom) * (i / tiers) * 0.97;
    const th = (1 - bottom) * (0.26 - 0.10 * t);
    const rad = 0.225 * Math.pow(1 - t, 0.92) + 0.012;
    const g = new THREE.ConeGeometry(rad, th, segs, 1, true);
    const p = g.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const y = p.getY(v);
      if (y < -th * 0.45) {
        const ang = Math.atan2(p.getZ(v), p.getX(v));
        const n = 0.76 + 0.46 * noise2(Math.cos(ang) * 3.3 + i * 1.7, Math.sin(ang) * 3.3 + i * 2.3);
        p.setX(v, p.getX(v) * n);
        p.setZ(v, p.getZ(v) * n);
        p.setY(v, y - th * (0.10 + 0.22 * noise2(i * 4.1, ang * 2.0)));
      }
    }
    g.computeVertexNormals();
    g.translate(0, y0 + th * 0.5, 0);
    parts.push(g);
  }
  const geo = mergeGeos(parts);
  paintTree(geo, bottom + 0.15, [0.24, 0.34, 0.19]);
  return geo;
}

function bushGeo() {
  const g = mergeGeos([
    lobe(0.88, 0, 0.52, 0, 0),
    lobe(0.60, 0.62, 0.32, 0.34),
    lobe(0.48, -0.50, 0.28, -0.32),
  ]);
  paintTree(g, 0, [0.30, 0.42, 0.21]);
  return g;
}

// Drei gekreuzte Ebenen je Baum. Die Normalen zeigen nach oben, damit alle
// Karten gleich (von der Sonne) beleuchtet werden und keine dunkle Kante
// entsteht, wenn man daran vorbeifaehrt.
function cardGeo() {
  const planes = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(1, 1);
    g.translate(0, 0.5, 0);
    g.rotateY((i * Math.PI) / 3);
    planes.push(g);
  }
  const geo = mergeGeos(planes);
  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return geo;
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
  const nrm = new Float32Array(pos.length);
  for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return g;
}

// ------------------------------------------------------------------ Aufbau
const NEAR_DIST = 62;         // bis hierher 3D-Fichten mit Schatten
const TREE_TARGET = 2600;

export function buildForest(scene, o) {
  const rnd = seeded(20261204);
  const { groundHeight, trackInfo, insideLoop, TRACK_HALF, ARENA_X, ARENA_Z } = o;

  const near = [], cards = [[], [], [], [], []], bushes = [], ferns = [], tufts = [];
  const maxX = ARENA_X - 3, maxZ = ARENA_Z - 3;

  for (let i = 0; i < 140000 && near.length + cards[0].length + cards[1].length
    + cards[2].length + cards[3].length + cards[4].length < TREE_TARGET; i++) {
    const x = (rnd() * 2 - 1) * maxX;
    const z = (rnd() * 2 - 1) * maxZ;
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 13) continue;              // Wiese neben der Strecke bleibt frei
    const edge = Math.min(ARENA_X - Math.abs(x), ARENA_Z - Math.abs(z));
    const y = groundHeight(x, z);
    const roll = rnd();

    // Infield: offene Lichtung, nur am Rand ein paar Baeume
    if (insideLoop(x, z) && d < TRACK_HALF + 34 && edge > 24) continue;

    // Dichte aus Rauschen: lichte Stellen und dichter Wald im Wechsel
    let dens = 0.34 + 0.66 * noise2(x * 0.017, z * 0.017);
    if (edge < 40) dens = 0.82 + 0.18 * noise2(x * 0.05, z * 0.05);   // Waldkante zum Kartenrand
    if (rnd() > dens) continue;

    if (d < TRACK_HALF + 20 && roll < 0.55 && bushes.length < 520) {
      bushes.push({ x, y, z, s: 0.75 + rnd() * 1.0, rot: rnd() * TAU, c: rnd() });
      continue;
    }
    if (d < NEAR_DIST) {
      near.push({ x, y, z, rot: rnd() * TAU, c: rnd(), h: 9 + rnd() * 16 });
      continue;
    }
    const r2 = rnd();
    let kind = 0;
    if (r2 > 0.93) kind = 3;
    else if (r2 > 0.82) kind = 2;
    else if (r2 > 0.40) kind = 1;
    else if (r2 > 0.28) kind = 4;
    const h = kind >= 3 ? 7 + rnd() * 6 : 12 + rnd() * 21;
    cards[kind].push({ x, y, z, rot: Math.atan2(-x, -z) + (rnd() - 0.5) * 0.6, c: rnd(), h });
  }

  // Kranz sehr hoher Tannen: zwei Reihen am und hinter dem Kartenrand. Sie
  // liegen im Nebel, schliessen aber den Horizont ueber der Huegelkette.
  for (const band of [[0.02, 0.10], [1.04, 1.42]]) {
    const count = band[0] < 1 ? 260 : 420;
    let placed = 0;
    for (let i = 0; i < 30000 && placed < count; i++) {
      const x = (rnd() * 2 - 1) * ARENA_X * (band[0] < 1 ? 1.01 : 1.42);
      const z = (rnd() * 2 - 1) * ARENA_Z * (band[0] < 1 ? 1.01 : 1.42);
      const e = band[0] < 1
        ? Math.min(1 - Math.abs(x) / ARENA_X, 1 - Math.abs(z) / ARENA_Z)
        : Math.max(Math.abs(x) / ARENA_X, Math.abs(z) / ARENA_Z);
      if (e < band[0] || e > band[1]) continue;
      if (band[0] < 1 && trackInfo(x, z).dist < TRACK_HALF + 9) continue;
      cards[rnd() < 0.5 ? 0 : 1].push({
        x, z, y: groundHeight(x, z), rot: Math.atan2(-x, -z) + (rnd() - 0.5) * 0.5, c: rnd(),
        h: (band[0] < 1 ? 27 : 36) + rnd() * 23,
      });
      placed++;
    }
  }

  // Unterwuchs direkt an der Strecke: Gras und Farne, keine Schatten
  for (let i = 0; i < 20000 && tufts.length < 1500; i++) {
    const x = (rnd() * 2 - 1) * (ARENA_X - 6);
    const z = (rnd() * 2 - 1) * (ARENA_Z - 6);
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 1.25 || d > TRACK_HALF + 9) continue;   // hinter dem Band
    tufts.push({ x, y: groundHeight(x, z), z, s: 0.55 + rnd() * 0.7, rot: rnd() * TAU, c: rnd() });
  }
  for (let i = 0; i < 26000 && ferns.length < 1250; i++) {
    const x = (rnd() * 2 - 1) * (ARENA_X - 4);
    const z = (rnd() * 2 - 1) * (ARENA_Z - 4);
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 7 || d > TRACK_HALF + 62) continue;
    ferns.push({ x, y: groundHeight(x, z), z, s: 0.55 + rnd() * 0.65, rot: rnd() * TAU, c: rnd() });
  }

  // Gras ueber die offene Lichtung: ohne das wirkt die Wiese zwischen Wald
  // und Strecke wie eine gruene Plane.
  for (let i = 0; i < 26000 && tufts.length < 3800; i++) {
    const x = (rnd() * 2 - 1) * (ARENA_X - 5);
    const z = (rnd() * 2 - 1) * (ARENA_Z - 5);
    const d = trackInfo(x, z).dist;
    if (d < TRACK_HALF + 1.3) continue;
    const edge = Math.min(ARENA_X - Math.abs(x), ARENA_Z - Math.abs(z));
    if (edge < 12) continue;
    if (rnd() > 0.45 + 0.45 * noise2(x * 0.06 + 3.1, z * 0.06 - 1.7)) continue;
    tufts.push({ x, y: groundHeight(x, z), z, s: 0.5 + rnd() * 0.9, rot: rnd() * TAU, c: rnd() });
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  // 3D-Fichten an der Strecke
  const firGeo = spruceGeo();
  const firMat = new THREE.MeshStandardMaterial({
    map: needleTexture(), color: 0xffffff, roughness: 0.98, metalness: 0, vertexColors: true,
  });
  {
    const mesh = new THREE.InstancedMesh(firGeo, firMat, Math.max(1, near.length));
    near.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      const w = t.h * (0.62 + t.c * 0.22);
      pos.set(t.x, t.y - 0.25, t.z);
      scl.set(w, t.h, w);
      m4.compose(pos, q, scl);
      mesh.setMatrixAt(i, m4);
      col.setHSL(0.30 + t.c * 0.03, 0.44 + t.c * 0.14, 0.42 + t.c * 0.18);
      mesh.setColorAt(i, col);
    });
    mesh.count = near.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // Der Wald wirft keinen Schatten: die geschlossene Baumwand legt sonst
    // eine grosse dunkle Flaeche ueber Startgerade und Strecke.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }

  // Gemalte Baumkarten: eine Instanzliste je Baumart
  const kinds = [
    { tex: treeCard('spruce', 0), w: 0.46, sat: 0.20 },
    { tex: treeCard('spruce', 1), w: 0.50, sat: 0.18 },
    { tex: treeCard('pine', 0), w: 0.44, sat: 0.16 },
    { tex: treeCard('broad', 0), w: 0.78, sat: 0.24 },
    { tex: treeCard('broad', 1), w: 0.72, sat: 0.22 },
  ];
  const geo = cardGeo();
  kinds.forEach((k, ki) => {
    const list = cards[ki];
    if (!list.length) return;
    // Kein Licht auf den Karten: die Schattierung ist in die Textur gemalt,
    // und bei DoubleSide wuerden die Rueckseiten von unten beleuchtet und
    // dadurch schwarz. Fog bleibt an, damit die Ferne im Dunst verschwindet.
    const mat = new THREE.MeshBasicMaterial({
      map: k.tex, alphaTest: 0.35, side: THREE.DoubleSide, color: 0xffffff, fog: true,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      const w = t.h * k.w * (0.86 + t.c * 0.3);
      pos.set(t.x, t.y - 0.1, t.z);
      scl.set(w, t.h, w);
      m4.compose(pos, q, scl);
      mesh.setMatrixAt(i, m4);
      col.setHSL(0.30 + t.c * 0.04, k.sat + t.c * 0.14, 0.50 + t.c * 0.22);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  });

  // Buesche
  const bushGeoN = bushGeo();
  const bushMesh = new THREE.InstancedMesh(bushGeoN, firMat, Math.max(1, bushes.length));
  bushes.forEach((b, i) => {
    q.setFromAxisAngle(up, b.rot);
    pos.set(b.x, b.y + b.s * 0.22, b.z);
    scl.set(b.s * 1.25, b.s * 0.8, b.s * 1.25);
    m4.compose(pos, q, scl);
    bushMesh.setMatrixAt(i, m4);
    col.setHSL(0.26 + b.c * 0.05, 0.24 + b.c * 0.14, 0.88 + b.c * 0.16);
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
  // Gras und Farne sind gekreuzte Ebenen: mit Beleuchtung waeren die
  // Rueckseiten schwarz. Die Farbe steckt in der Textur, Fog bleibt an.
  const plantMat = new THREE.MeshBasicMaterial({
    map: plantTexture('grass'), alphaTest: 0.45, side: THREE.DoubleSide, color: 0xffffff, fog: true,
  });
  const fernMat = new THREE.MeshBasicMaterial({
    map: plantTexture('fern'), alphaTest: 0.45, side: THREE.DoubleSide, color: 0xffffff, fog: true,
  });

  function scatter(list, geo2, mat, tint) {
    const mesh = new THREE.InstancedMesh(geo2, mat, Math.max(1, list.length));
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

  const fernsMesh = scatter(ferns, plantGeo(1.0, 0.85), fernMat, [0.25, 0.30, 0.34]);
  const tuftsMesh = scatter(tufts, plantGeo(0.46, 0.54), plantMat, [0.25, 0.38, 0.30]);

  const totalCards = cards.reduce((a, l) => a + l.length, 0);
  return {
    trees: near.length + totalCards,
    near: near.length,
    cards: totalCards,
    tufts: tufts.length,
    plants: [fernsMesh, tuftsMesh],
  };
}
