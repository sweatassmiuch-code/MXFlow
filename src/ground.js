import * as THREE from 'three';

// Kachelbare Bodenstruktur fuer die Strecke: ein Hoehenfeld aus mehreren
// Rauschoktaven liefert Farbe, Koernung und ein Normalenbild. Ohne das
// Normalenbild wirkt der Boden unter der tiefen Sonne wie eine braune Flaeche.
const S = 1024;

function tileNoise(seed, period) {
  const g = new Float32Array(period * period);
  let s = seed;
  for (let i = 0; i < g.length; i++) {
    s = (s * 16807) % 2147483647;
    g[i] = s / 2147483647;
  }
  const at = (i, j) => g[(((j % period) + period) % period) * period + (((i % period) + period) % period)];
  return (u, v) => {
    const fx = u * period, fy = v * period;
    const i0 = Math.floor(fx), j0 = Math.floor(fy);
    let tx = fx - i0, ty = fy - j0;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);
    const a = at(i0, j0), b = at(i0 + 1, j0), c = at(i0, j0 + 1), d = at(i0 + 1, j0 + 1);
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  };
}

export function dirtMaps() {
  const n1 = tileNoise(17, 8), n2 = tileNoise(91, 26), n3 = tileNoise(233, 74), n4 = tileNoise(7, 160);
  const color = new Float32Array(S * S);
  const relief = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      // Farbe lebt von grossen Flecken, die Struktur von feinen Koernern
      color[y * S + x] = n1(u, v) * 0.6 + n2(u, v) * 0.4;
      relief[y * S + x] = n3(u, v) * 0.55 + n4(u, v) * 0.45 +
        0.18 * Math.sin(v * Math.PI * 2 * 34 + n2(u, v) * 8.0);
    }
  }

  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  const nc = document.createElement('canvas');
  nc.width = nc.height = S;
  const ng = nc.getContext('2d');
  const nimg = ng.createImageData(S, S);
  const nd = nimg.data;

  let seed = 12345;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const at = (f, x, y) => f[(((y % S) + S) % S) * S + (((x % S) + S) % S)];

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const t = Math.min(1, Math.max(0, (color[y * S + x] - 0.22) / 0.56));
      // Grundton zwischen dunklem Lehm und hellem Staub
      let r = 130 + t * 42;
      let gg = 111 + t * 38;
      let b = 88 + t * 32;
      if (rnd() < 0.012) { r += 20; gg += 18; b += 14; }   // helle Steinchen
      else if (rnd() < 0.010) { r -= 12; gg -= 10; b -= 8; }
      const i = (y * S + x) * 4;
      d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;

      // nur die feine Koernung in die Normale, sonst entstehen dunkle Mulden
      const dx = (at(relief, x + 1, y) - at(relief, x - 1, y)) * 3.2;
      const dy = (at(relief, x, y + 1) - at(relief, x, y - 1)) * 3.2;
      const len = Math.hypot(dx, dy, 1);
      nd[i] = (-dx / len * 0.5 + 0.5) * 255;
      nd[i + 1] = (-dy / len * 0.5 + 0.5) * 255;
      nd[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      nd[i + 3] = 255;
    }
  }

  g.putImageData(img, 0, 0);
  ng.putImageData(nimg, 0, 0);

  const map = new THREE.CanvasTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normal = new THREE.CanvasTexture(nc);
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.colorSpace = THREE.NoColorSpace;
  normal.anisotropy = 8;

  return { map, normal };
}

// Waldboden neben der Strecke: Gras, trockene Stellen, feine Halme.
export function grassMaps() {
  const n1 = tileNoise(53, 10), n2 = tileNoise(151, 34), n3 = tileNoise(223, 96), n4 = tileNoise(89, 220);
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  let seed = 777;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const a = n1(u, v), b = n2(u, v), c = n3(u, v), e = n4(u, v);
      const dry = Math.max(0, a * 1.5 - 0.6);
      const blade = (e - 0.5) * 26;
      let r = 41 + dry * 64 + (b - 0.5) * 24 + blade * 0.35;
      let gg = 66 + dry * 38 + (b - 0.5) * 28 + blade;
      let bb = 27 + dry * 24 + (c - 0.5) * 16 + blade * 0.25;
      if (rnd() < 0.02) { r += 12; gg += 16; bb += 6; }
      const i = (y * S + x) * 4;
      d[i] = Math.max(0, Math.min(255, r));
      d[i + 1] = Math.max(0, Math.min(255, gg));
      d[i + 2] = Math.max(0, Math.min(255, bb));
      d[i + 3] = 255;
    }
  }

  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map };
}
