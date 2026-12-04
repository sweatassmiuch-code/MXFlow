import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// Gemessene Ankerpunkte am Meshy-Bike (Bike-Raum: x nach vorn, y hoch, z quer)
const GRIP = { x: 0.192, y: 1.183, z: 0.4246 };
const PEG = { x: -0.02, y: 0.44, z: 0.2 };

export function defaultPoints() {
  return {
    raw: { grip: GRIP, peg: PEG },
    wheelRadius: 0.36,
    grips: [
      new THREE.Vector3(GRIP.x, GRIP.y, -GRIP.z),
      new THREE.Vector3(GRIP.x, GRIP.y, GRIP.z),
    ],
    pegs: [
      new THREE.Vector3(PEG.x, PEG.y, -PEG.z),
      new THREE.Vector3(PEG.x, PEG.y, PEG.z),
    ],
  };
}

// ---------------------------------------------------------------- Ersatz-Bike
export function buildBike() {
  const root = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.7, metalness: 0.2 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd42a1c, roughness: 0.45, metalness: 0.1 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.95 });

  const wheel = () => {
    const g = new THREE.Group();
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 8, 20), rubber);
    t.castShadow = true;
    g.add(t);
    return g;
  };
  const rearWheel = wheel(); rearWheel.position.set(-0.72, 0.36, 0); root.add(rearWheel);
  const steer = new THREE.Group(); steer.position.set(0.36, 1.0, 0); root.add(steer);
  const frontWheel = wheel(); frontWheel.position.set(0.36, -0.64, 0); steer.add(frontWheel);

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.34, 0.3), red);
  body.position.set(-0.1, 0.76, 0); body.castShadow = true; root.add(body);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.24), dark);
  seat.position.set(-0.4, 0.92, 0); root.add(seat);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.66, 8), dark);
  bar.position.set(0.36, 0.05, 0); bar.rotation.x = Math.PI / 2; steer.add(bar);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.8, 8), dark);
  fork.position.set(0.2, -0.32, 0); fork.rotation.z = -0.34; steer.add(fork);

  return {
    root, steer,
    // dieses Modell schaut nach +X, das echte wird um 180 Grad gedreht
    wheels: [{ node: rearWheel, dir: -1 }, { node: frontWheel, dir: -1 }],
    points: {
      raw: { grip: { x: 0.36, y: 1.08, z: 0.33 }, peg: { x: -0.05, y: 0.55, z: 0.16 } },
      wheelRadius: 0.39,
      grips: [
        new THREE.Vector3(0.36, 1.08, -0.33),
        new THREE.Vector3(0.36, 1.08, 0.33),
      ],
      pegs: [
        new THREE.Vector3(-0.05, 0.55, -0.16),
        new THREE.Vector3(-0.05, 0.55, 0.16),
      ],
    },
  };
}

export function spinWheels(bike, radians) {
  for (let i = 0; i < bike.wheels.length; i++) {
    const w = bike.wheels[i];
    w.node.rotation.z += radians * w.dir;
  }
}

// ---------------------------------------------------------------- Geometrie-Hilfen

function subGeometry(src, tris) {
  const g = new THREE.BufferGeometry();
  for (const key in src.attributes) g.setAttribute(key, src.attributes[key]);
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(tris), 1));
  return g;
}

// Der Meshy-Knoten enthaelt Rad, Gabelholme, Bremssattel und Kettenspanner in
// einer einzigen Flaeche. Getrennt wird ueber die Radmittelebene: Reifen, Felge,
// Speichen, Nabe und Bremsscheibe liegen dicht an z = 0, Gabel und Sattel stehen
// deutlich daneben. Ein Dreieck bleibt starr, sobald eine Ecke auslenkt - sonst
// zerreisst die Trennkante und es flattern Splitter mit.
export function splitWheelStatic(node) {
  const geom = node.geometry;
  const pos = geom.attributes.position;
  if (!pos) return null;
  const index = geom.index ? geom.index.array : null;
  const triCount = (index ? index.length : pos.count) / 3;
  if (!triCount) return null;

  // Achse ist der Knotenursprung, R der Reifenradius
  let R = 0;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    if (r > R) R = r;
  }
  if (!(R > 0.05)) return null;
  const limit = Math.max(0.05, R * 0.19);

  // Bremsattel und Halter liegen teils dicht an der Mittelebene. Sie fallen
  // ueber ihre Dicke auf: in Polarkoordinaten ist das Rad in jedem Winkel
  // gleich dick, der Sattel steht als dicker Klotz ueber dem Median seines Rings.
  const AN = 72, RN = 20, cellMax = new Float32Array(AN * RN);
  const cellIndex = (x, y) => {
    let a = Math.atan2(y, x) + Math.PI;
    if (a < 0) a = 0;
    const ai = Math.min(AN - 1, Math.floor((a / (Math.PI * 2)) * AN));
    const ri = Math.min(RN - 1, Math.floor((Math.hypot(x, y) / R) * RN));
    return ai * RN + ri;
  };
  for (let i = 0; i < pos.count; i++) {
    const ci = cellIndex(pos.getX(i), pos.getY(i));
    const z = Math.abs(pos.getZ(i));
    if (z > cellMax[ci]) cellMax[ci] = z;
  }
  const ringMedian = new Float32Array(RN);
  const tmp = [];
  for (let ri = 0; ri < RN; ri++) {
    tmp.length = 0;
    for (let ai = 0; ai < AN; ai++) {
      const v = cellMax[ai * RN + ri];
      if (v > 0) tmp.push(v);
    }
    tmp.sort((p, q) => p - q);
    ringMedian[ri] = tmp.length ? tmp[tmp.length >> 1] : 0;
  }
  const thick = (i) => {
    const ci = cellIndex(pos.getX(i), pos.getY(i));
    return cellMax[ci] > ringMedian[ci % RN] + 0.018;
  };

  const spin = [];
  const rigid = [];
  for (let t = 0; t < triCount; t++) {
    const a = index ? index[t * 3] : t * 3;
    const b = index ? index[t * 3 + 1] : t * 3 + 1;
    const c = index ? index[t * 3 + 2] : t * 3 + 2;
    const out = Math.max(Math.abs(pos.getZ(a)), Math.abs(pos.getZ(b)), Math.abs(pos.getZ(c)));
    const dst = (out > limit || thick(a) || thick(b) || thick(c)) ? rigid : spin;
    dst.push(a, b, c);
  }
  if (!rigid.length || !spin.length) return null;

  node.geometry = subGeometry(geom, spin);
  node.geometry.computeBoundingBox();

  const rest = new THREE.Mesh(subGeometry(geom, rigid), node.material);
  rest.name = node.name + '-rigid';
  rest.castShadow = true;
  rest.receiveShadow = true;
  rest.applyMatrix4(node.matrix);
  rest.matrixAutoUpdate = true;
  return { mesh: rest, radius: R, rigidTris: rigid.length / 3, spinTris: spin.length / 3 };
}

// Die Reifenflanken des Meshy-Modells sind lueckenhaft: zwischen den Stollen
// scheint der Hintergrund durch, im Fahrbild sieht das Rad aus wie ein Sieb.
// Ein schmaler Guertel aus Gummi knapp unter den Stollen schliesst die Luecken,
// ohne die Stollen oder die Speichen zu verdecken. Er haengt am Radknoten und
// dreht sich mit.
function fillTread(node) {
  const pos = node.geometry && node.geometry.attributes.position;
  if (!pos) return null;
  let R = 0;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    if (r > R) R = r;
  }
  if (!(R > 0.05)) return null;
  const geo = new THREE.TorusGeometry(R * 0.86, R * 0.09, 8, 26);
  const mat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.94, metalness: 0.02 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = node.name + '-carcass';
  mesh.castShadow = true;
  node.add(mesh);
  return mesh;
}

// Das Meshy-Modell bringt nur eine Albedo mit (Rauheit 0.62 / Metall 0.25 fuer
// alles). Aus der Albedo wird eine Karte fuer Rauheit (G), Metall (B) und
// Klarlack (R) abgeleitet: Chrom glaenzt, Lack bekommt Klarlack, Gummi bleibt
// stumpf. Ohne das sieht das Bike unter dem neuen Licht wie Plastik aus.
function deriveSurfaceMaps(tex) {
  const img = tex && tex.image;
  if (!img || !img.width) return null;
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, S, S);
  const src = g.getImageData(0, 0, S, S);
  const out = g.createImageData(S, S);
  const d = src.data, o = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    const chroma = mx - mn;
    const luma = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    let rough, metal, coat;
    if (chroma > 0.09) { rough = 0.32; metal = 0.18; coat = 0.95; }      // Lack
    else if (luma > 0.74) { rough = 0.44; metal = 0.05; coat = 0.7; }    // weisser Kunststoff
    else if (luma > 0.32) { rough = 0.26; metal = 0.95; coat = 0.25; }   // Alu, Chrom
    else { rough = 0.86; metal = 0.02; coat = 0.0; }                     // Gummi, Schwarzplastik
    const n = (Math.random() - 0.5) * 0.05;
    o[i] = Math.round(coat * 255);
    o[i + 1] = Math.round(Math.min(1, Math.max(0, rough + n)) * 255);
    o[i + 2] = Math.round(metal * 255);
    o[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.flipY = tex.flipY;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

function upgradeMaterials(model) {
  const cache = new Map();
  model.traverse((n) => {
    if (!n.isMesh || !n.material) return;
    const old = n.material;
    let mat = cache.get(old);
    if (!mat) {
      const surf = deriveSurfaceMaps(old.map);
      mat = new THREE.MeshPhysicalMaterial({
        map: old.map || null,
        color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
        roughness: 1, metalness: 1,
        roughnessMap: surf, metalnessMap: surf, clearcoatMap: surf,
        clearcoat: 1, clearcoatRoughness: 0.16,
        envMapIntensity: 1.35,
        side: THREE.FrontSide,
      });
      if (!surf) { mat.roughness = 0.55; mat.metalness = 0.35; mat.clearcoat = 0.3; }
      cache.set(old, mat);
    }
    n.material = mat;
    if (old.dispose) old.dispose();
  });
}

// Fusrasten aus der Karosserie schaetzen: die breiteste Stelle auf Hoehe der
// Rasten. Bleibt der Fund unplausibel, gelten die gemessenen Werte.
function estimatePegs(root) {
  const box = new THREE.Box3().setFromObject(root);
  const len = box.max.x - box.min.x;
  const y0 = 0.155 * len, y1 = 0.255 * len;
  const found = [{ z: 0, x: 0, ok: false }, { z: 0, x: 0, ok: false }];
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((n) => {
    if (!n.isMesh || !n.geometry.attributes.position) return;
    const pos = n.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 2) {
      v.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld);
      if (v.y < y0 || v.y > y1) continue;
      const s = v.z >= 0 ? 1 : 0;
      if (Math.abs(v.z) > Math.abs(found[s].z)) {
        found[s].z = v.z;
        found[s].x = v.x;
        found[s].ok = true;
      }
    }
  });
  const out = { ...PEG };
  const side = Math.abs(found[0].z);
  if (found[0].ok && found[1].ok && side > 0.12 * len && side < 0.2 * len) {
    out.z = (Math.abs(found[0].z) + Math.abs(found[1].z)) * 0.5;
    out.x = (found[0].x + found[1].x) * 0.5;
    out.y = (y0 + y1) * 0.5;
  }
  return out;
}

// ---------------------------------------------------------------- echtes Modell
export function loadBikeModel(bike, parent, url, options) {
  const o = Object.assign({ length: 2.15, rotateY: Math.PI, onLoad: null, onFail: null }, options || {});
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);

  loader.load(url, (gltf) => {
    const model = gltf.scene;
    const wheelNodes = [];
    model.traverse((n) => {
      if (n.isMesh) {
        n.castShadow = true;
        n.receiveShadow = true;
        if (n.material) n.material.side = THREE.FrontSide;
      }
      if (n.name === 'wheel-front' || n.name === 'wheel-rear') wheelNodes.push(n);
    });

    const points = defaultPoints();
    // starre Teile aus den Rad-Knoten loesen, Reifenguertel einsetzen
    const splitInfo = [];
    for (const node of wheelNodes) {
      node.updateMatrix();
      const split = splitWheelStatic(node);
      fillTread(node);
      if (split) {
        if (node.parent) node.parent.add(split.mesh);
        if (split.radius > points.wheelRadius * 0.9) points.wheelRadius = split.radius;
        splitInfo.push({
          node: node.name,
          rigidTris: split.rigidTris,
          radius: +split.radius.toFixed(3),
        });
      }
    }
    upgradeMaterials(model);
    window.__bikeSplit = {
      splitInfo,
      pegs: points.pegs.map((p) => [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]),
      radius: +points.wheelRadius.toFixed(3),
    };

    const wrap = new THREE.Group();
    wrap.add(model);
    model.rotation.y = o.rotateY;
    wrap.updateMatrixWorld(true);

    let bb = new THREE.Box3().setFromObject(wrap);
    const size = bb.getSize(new THREE.Vector3());
    const scale = o.length / Math.max(size.x, 0.001);
    model.scale.multiplyScalar(scale);
    points.wheelRadius = (points.wheelRadius || 0.36) * scale;

    wrap.updateMatrixWorld(true);
    bb = new THREE.Box3().setFromObject(wrap);
    model.position.x -= (bb.min.x + bb.max.x) / 2;
    model.position.z -= (bb.min.z + bb.max.z) / 2;
    model.position.y -= bb.min.y;

    wrap.updateMatrixWorld(true);
    const peg = estimatePegs(wrap);
    points.raw = { grip: GRIP, peg };
    points.grips = [
      new THREE.Vector3(GRIP.x, GRIP.y, -GRIP.z),
      new THREE.Vector3(GRIP.x, GRIP.y, GRIP.z),
    ];
    points.pegs = [
      new THREE.Vector3(peg.x, peg.y, -peg.z),
      new THREE.Vector3(peg.x, peg.y, peg.z),
    ];

    parent.add(wrap);
    if (bike) {
      if (bike.root && bike.root.parent === parent) parent.remove(bike.root);
      bike.wheels = wheelNodes.map((n) => ({ node: n, dir: 1 }));
      bike.steer = null;
      bike.points = points;
    }
    if (o.onLoad) o.onLoad(points);
  }, undefined, (err) => {
    console.warn('[MXFlow] Bike-Modell nicht geladen', err);
    window.__bikeError = String((err && err.message) || err);
    if (o.onFail) o.onFail(bike && bike.points ? bike.points : defaultPoints());
  });
}
