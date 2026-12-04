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

// Ecken-Index aufbauen: pro Dreiecks-Ecke ein Eintrag, dabei gleiche Positionen
// zusammenfassen (Draco liefert je nach Datei unindizierte Puffer).
function buildCornerIndex(geom) {
  const pos = geom.attributes.position;
  const src = geom.index ? geom.index.array : null;
  const corners = src ? src.length : pos.count;
  const map = new Map();
  const out = new Uint32Array(corners);
  for (let i = 0; i < corners; i++) {
    const v = src ? src[i] : i;
    const key = Math.round(pos.getX(v) * 1000) + '|' +
      Math.round(pos.getY(v) * 1000) + '|' +
      Math.round(pos.getZ(v) * 1000);
    let id = map.get(key);
    if (id === undefined) { id = v; map.set(key, id); }
    out[i] = id;
  }
  return out;
}

function subGeometry(src, tris) {
  const g = new THREE.BufferGeometry();
  for (const key in src.attributes) g.setAttribute(key, src.attributes[key]);
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(tris), 1));
  return g;
}

// Die Meshy-Datei hat alles zu einem Knoten verschweisst. Hier wird geprueft,
// ob im Rad-Knoten Teile stecken, die nicht zum Rad gehoeren (Gabelholm,
// Radabdeckung): die Radmitte liegt in der Mitte der Reifenbreite, der tiefste
// Punkt ist die Reifenunterseite. Alles, was radial ueber den Reifen
// hinausragt, bleibt starr an der Karosserie.
function splitForkFromWheel(node) {
  const geom = node.geometry;
  const pos = geom.attributes.position;
  if (!pos) return null;

  geom.computeBoundingBox();
  const bb = geom.boundingBox;
  const rx = (bb.max.x - bb.min.x) / 2;
  if (!(rx > 0.05)) return null;
  const cx = (bb.min.x + bb.max.x) / 2;
  const cy = bb.min.y + rx;

  const index = buildCornerIndex(geom);
  const triCount = index.length / 3;

  const parent = new Uint32Array(pos.count);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = (a) => {
    while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; }
    return a;
  };
  const union = (a, b) => {
    a = find(a); b = find(b);
    if (a !== b) parent[b] = a;
  };
  for (let t = 0; t < triCount; t++) {
    const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2];
    union(a, b); union(b, c);
  }

  const radius = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    radius[i] = Math.hypot(pos.getX(i) - cx, pos.getY(i) - cy);
  }

  const compMax = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const r = find(i);
    if (radius[i] > compMax[r]) compMax[r] = radius[i];
  }

  const limit = rx * 1.02;
  const wheelTris = [];
  const staticTris = [];
  for (let t = 0; t < triCount; t++) {
    const root = find(index[t * 3]);
    const dst = compMax[root] <= limit ? wheelTris : staticTris;
    dst.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
  }
  if (!staticTris.length || !wheelTris.length) return null;

  node.geometry = subGeometry(geom, wheelTris);
  node.geometry.computeBoundingBox();

  const rest = new THREE.Mesh(subGeometry(geom, staticTris), node.material);
  rest.name = node.name + '-static';
  rest.castShadow = true;
  rest.receiveShadow = true;
  rest.applyMatrix4(node.matrix);
  rest.matrixAutoUpdate = true;
  return { mesh: rest, radius: rx, staticTris: staticTris.length / 3 };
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
    const splitInfo = [];
    for (const node of wheelNodes) {
      node.updateMatrix();
      const split = splitForkFromWheel(node);
      if (split) {
        if (node.parent) node.parent.add(split.mesh);
        if (split.radius > points.wheelRadius * 0.9) points.wheelRadius = split.radius;
        splitInfo.push({
          node: node.name,
          staticTris: split.staticTris,
          radius: +split.radius.toFixed(3),
        });
      }
    }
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
