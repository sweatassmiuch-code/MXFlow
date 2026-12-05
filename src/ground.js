import * as THREE from 'three';

// ------------------------------------------------------------------ Texturen
// Kachelbare Bodenstruktur fuer die Strecke. Ein 1024er Feld mit drei
// Groessenordnungen: grosse feuchte und staubige Flecken (brechen die Kachel),
// mittlere Verdichtung und feine Koernung. Kiesel werden als kleine Kuppen in
// die Hoehe gemalt - dadurch sitzen sie im Normalenbild und werfen Schatten,
// statt als helle Punkte auf dem Lehm zu kleben.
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

// Feld vorab ausrechnen: die Textur wird nur einmal gebaut, kostet dafuer
// rund 1 Mio Bildpunkte je Oktave. Als 1024er Float-Feld bleibt es schnell.
function noiseField(seed, period) {
  const fn = tileNoise(seed, period);
  const out = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) out[y * S + x] = fn(x / S, v);
  }
  return out;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Kiesel in die Hoehe malen (mit Rand, damit sie als Kuppen im Normal stehen)
function paintPebbles(height, rnd) {
  const pebbles = 2400;
  for (let i = 0; i < pebbles; i++) {
    const cx = rnd() * S, cy = rnd() * S;
    const r = 0.7 + rnd() * rnd() * 4.6;
    const strength = 0.35 + rnd() * 0.75;
    const r2 = r * r;
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
    for (let y = y0; y <= y1; y++) {
      const yy = ((y % S) + S) % S;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const d2 = (dx * dx + dy * dy) / r2;
        if (d2 >= 1) continue;
        const xx = ((x % S) + S) % S;
        const k = (1 - d2) * (1 - d2) * strength;
        const idx = yy * S + xx;
        if (k > height[idx]) height[idx] = k;
      }
    }
  }
}

function heightToNormal(height, strength) {
  const n = new Uint8ClampedArray(S * S * 4);
  const at = (x, y) => height[(((y % S) + S) % S) * S + (((x % S) + S) % S)];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * S + x) * 4;
      n[i] = (-dx / len * 0.5 + 0.5) * 255;
      n[i + 1] = (-dy / len * 0.5 + 0.5) * 255;
      n[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      n[i + 3] = 255;
    }
  }
  return n;
}

function makeTexture(data, srgb) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const img = g.createImageData(S, S);
  img.data.set(data);
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ------------------------------------------------------------------ Strecke
// Lehm: dunkle feuchte Flecken, helle Staubflaechen, rote Tonspuren dazwischen,
// feine Koerner und eingedrueckte Kiesel. Die Rauheit liegt fast ueberall bei
// 0.95 - feuchter Lehm glaenzt nur ganz leicht, Oel oder Lack gibt es hier nicht.
export function dirtMaps() {
  const big = noiseField(17, 5);       // 100 m - grosse Flecken
  const mid = noiseField(91, 19);      // 22 m - Verdichtung
  const fine = noiseField(233, 77);    // 5 m  - Koernung
  const grain = noiseField(7, 260);    // 1.4 m - Grieß
  const height = new Float32Array(S * S);

  const rnd = mulberry(918273);
  for (let i = 0; i < height.length; i++) {
    height[i] = grain[i] * 0.32 + fine[i] * 0.30 + mid[i] * 0.12;
  }
  paintPebbles(height, rnd);

  const color = new Uint8ClampedArray(S * S * 4);
  const rough = new Uint8ClampedArray(S * S * 4);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const fi = i * 4;
      const damp = smooth((big[i] - 0.34) / 0.46);
      const dust = smooth((mid[i] - 0.46) / 0.40);
      const clay = smooth((fine[i] - 0.52) / 0.4) * (1 - damp);
      const clod = smooth((fine[i] - 0.46) / 0.30);
      const g2 = grain[i] - 0.5;

      // Grundton: nasser Lehm -> trockener Staub
      let r = 80 + dust * 44 - damp * 14;
      let gg = 59 + dust * 32 - damp * 11;
      let b = 42 + dust * 24 - damp * 8;
      // rote Tonspuren
      r += clay * 24; gg -= clay * 8; b -= clay * 14;
      // grobe Schollen: helle und dunkle Klumpen
      r += (clod - 0.5) * 14; gg += (clod - 0.5) * 12; b += (clod - 0.5) * 9;
      // feine Koernung
      r += g2 * 9; gg += g2 * 8; b += g2 * 6;

      // Kiesel: heller Stein mit dunklem Rand (der Rand kommt aus der Hoehe)
      const h = height[i];
      if (h > 0.06) {
        const stone = smooth((h - 0.06) / 0.5);
        const mixv = 0.55 + 0.45 * smooth((grain[i] - 0.4) / 0.4);
        r = r + (150 - r) * stone * mixv;
        gg = gg + (136 - gg) * stone * mixv;
        b = b + (114 - b) * stone * mixv;
        // Schattenkante an der Unterseite
        const edge = smooth((h - 0.06) / 0.16) * (1 - stone);
        r -= edge * 26; gg -= edge * 24; b -= edge * 20;
      }

      color[fi] = r;
      color[fi + 1] = gg;
      color[fi + 2] = b;
      color[fi + 3] = 255;

      // Rauheit: Lehm fast matt, feuchte Stellen minimal glaenzender
      const rv = 0.97 - damp * 0.10 - (h > 0.1 ? 0.03 : 0);
      rough[fi] = 255;
      rough[fi + 1] = rv * 255;
      rough[fi + 2] = 255;
      rough[fi + 3] = 255;
    }
  }

  return {
    map: makeTexture(color, true),
    normal: makeTexture(heightToNormal(height, 5.2), false),
    rough: makeTexture(rough, false),
  };
}

// ------------------------------------------------------------------ Wiese
// Gras neben der Strecke: dunkle Bueschel, trockene gelbe Stellen, einzelne
// Lehmflaechen, die durchstossen. Feine Halmstreifen geben die Richtung.
export function grassMaps() {
  const big = noiseField(53, 7);
  const mid = noiseField(151, 27);
  const fine = noiseField(223, 90);
  const grain = noiseField(89, 210);
  const color = new Uint8ClampedArray(S * S * 4);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const fi = i * 4;
      const clump = smooth((mid[i] - 0.30) / 0.55);
      const dry = smooth((big[i] - 0.46) / 0.36);
      const dirt = smooth((fine[i] - 0.74) / 0.22);
      const blade = (grain[i] - 0.5);

      let r = 46 + clump * 30 + dry * 66 + blade * 15;
      let gg = 66 + clump * 32 + dry * 44 + blade * 22;
      let b = 30 + clump * 16 + dry * 32 + blade * 6;

      // durchgestossene Erde
      r = r + (110 - r) * dirt * 0.8;
      gg = gg + (92 - gg) * dirt * 0.8;
      b = b + (68 - b) * dirt * 0.8;

      // sehr dunkle Stellen unter Bueschen
      const shade = smooth((big[i] - 0.62) / 0.3);
      r -= shade * 16; gg -= shade * 14; b -= shade * 10;

      color[fi] = r;
      color[fi + 1] = gg;
      color[fi + 2] = b;
      color[fi + 3] = 255;
    }
  }

  return { map: makeTexture(color, true) };
}
