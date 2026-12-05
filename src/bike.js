import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// Gemessene Ankerpunkte am Meshy-Bike (Bike-Raum: x nach vorn, y hoch, z quer)
const GRIP = { x: 0.192, y: 1.183, z: 0.4246 };
const PEG = { x: -0.02, y: 0.44, z: 0.2 };

function defaultPoints() {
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
  // Attribute kopieren, nicht teilen: Rad und starre Flaeche bekommen sonst
  // denselben Puffer, und ein translate() an der Gabel verschiebt das Rad mit.
  for (const key in src.attributes) g.setAttribute(key, src.attributes[key].clone());
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(tris), 1));
  return g;
}

// Der Meshy-Knoten enthaelt Rad, Gabelholme, Bremssattel und Kettenspanner in
// einer einzigen Flaeche. Getrennt wird ueber die Radmittelebene: Reifen, Felge,
// Speichen, Nabe und Bremsscheibe liegen dicht an z = 0, Gabel und Sattel stehen
// deutlich daneben. Ein Dreieck bleibt starr, sobald eine Ecke auslenkt - sonst
// zerreisst die Trennkante und es flattern Splitter mit.
function splitWheelStatic(node) {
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
  return { mesh: rest, radius: R };
}

// ---------------------------------------------------------------- Materialien
// Das Modell bringt eine gemalte Albedo mit. Klarlack und Physik-Material
// lassen es wie Plastik aussehen; hier bleibt eine matte Standardflaeche mit
// der Originaltextur - so wie das Modell geliefert wurde.
function cleanMaterials(model) {
  const cache = new Map();
  model.traverse((n) => {
    if (!n.isMesh || !n.material) return;
    const old = n.material;
    let mat = cache.get(old);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        name: old.name || '',
        map: old.map || null,
        normalMap: old.normalMap || null,
        roughnessMap: old.roughnessMap || null,
        metalnessMap: old.metalnessMap || null,
        color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
        roughness: old.roughnessMap ? 1 : 0.72,
        metalness: old.metalnessMap ? 1 : 0.0,
        envMapIntensity: 0.45,
        side: THREE.FrontSide,
      });
      if (mat.normalMap && old.normalScale) mat.normalScale.copy(old.normalScale);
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

// ---------------------------------------------------------------- Vorderbau
// Gabel, Schutzblech, Nummerntafel und Lenker stecken in der Karosserie. Sie
// muessen mit dem Rad um dieselbe Achse drehen, sonst steht der Lenker bei
// vollem Einschlag still und das Rad kippt darunter weg. Getrennt wird ueber
// die Lage im Bike-Raum: alles oberhalb des Lenkers und alles im schmalen
// Mittelstreifen vor dem Steuerkopf gehoert zum Vorderbau.
function splitFrontAssembly(body, wrap) {
  const geom = body.geometry;
  const index = geom.index ? geom.index.array : null;
  if (!index) return null;

  const pos = geom.attributes.position;
  const v = new THREE.Vector3();
  const triCount = index.length / 3;
  const front = [];
  const rest = [];
  for (let t = 0; t < triCount; t++) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) {
      v.fromBufferAttribute(pos, index[t * 3 + k]);
      body.localToWorld(v);
      wrap.worldToLocal(v);
      cx += v.x; cy += v.y; cz += v.z;
    }
    cx /= 3; cy /= 3; cz /= 3;
    const isFront = cy > 1.13 || (cx > 0.33 && cy > 0.60 && Math.abs(cz) < 0.145);
    (isFront ? front : rest).push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
  }
  if (!front.length || !rest.length) return null;

  const frontGeom = subGeometry(geom, front);
  const mesh = new THREE.Mesh(frontGeom, body.material);
  mesh.name = body.name + '-steer';
  mesh.castShadow = body.castShadow;
  mesh.receiveShadow = body.receiveShadow;
  mesh.applyMatrix4(body.matrix);

  // Rest der Karosserie bleibt am Rahmen
  geom.setIndex(new THREE.BufferAttribute(new Uint32Array(rest), 1));
  geom.computeBoundingSphere();
  geom.computeBoundingBox();
  return { mesh, frontTris: front.length / 3 };
}

// Lenkerbreite und Vorderachse messen. Der Lenker ist die breiteste Stelle
// oberhalb der Tafel; die Achse laeuft von dort zur Radmitte. Damit liegt der
// Radmittelpunkt auf der Steuerachse: das Rad dreht an Ort und Stelle, statt
// seitlich aus der Gabel zu wandern.
function measureSteering(body, wrap, frontWheel) {
  const pos = body.geometry.attributes.position;
  const v = new THREE.Vector3();
  let maxZ = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i); body.localToWorld(v); wrap.worldToLocal(v);
    if (v.y > 1.05 && Math.abs(v.z) > maxZ) maxZ = Math.abs(v.z);
  }
  const bar = new THREE.Vector3();
  if (maxZ > 0.25) {
    let n = 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); body.localToWorld(v); wrap.worldToLocal(v);
      if (v.y > 1.05 && Math.abs(v.z) > maxZ - 0.02) { bar.add(v); n++; }
    }
    if (n) bar.multiplyScalar(1 / n);
  }
  if (bar.lengthSq() < 0.01) bar.set(0.19, 1.18, 0);
  bar.z = 0;

  const axle = new THREE.Vector3();
  frontWheel.getWorldPosition(axle);
  wrap.worldToLocal(axle);

  const axis = bar.clone().sub(axle);
  if (axis.y < 0.5) axis.set(-0.535, 0.845, 0);
  axis.normalize();
  return { bar, axle, axis };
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
    let body = null;
    model.traverse((n) => {
      if (n.isMesh) {
        n.castShadow = true;
        n.receiveShadow = true;
        if (n.material) n.material.side = THREE.FrontSide;
      }
      if (n.name === 'wheel-front' || n.name === 'wheel-rear') wheelNodes.push(n);
      if (n.name === 'body') body = n;
    });

    const points = defaultPoints();
    // Die Raeder bleiben die Originalgeometrie des Modells. Nur die starren
    // Anbauteile im selben Knoten (Gabelholm, Bremssattel, Kettenspanner)
    // werden abgetrennt, damit sie beim Rollen nicht mitdrehen.
    let frontWheel = null;
    let frontRigid = null;
    for (const node of wheelNodes) {
      node.updateMatrix();
      const isFront = /front/i.test(node.name);
      const split = splitWheelStatic(node);
      const R = split ? split.radius : points.wheelRadius;
      if (split && R > points.wheelRadius * 0.9) points.wheelRadius = R;
      if (split) {
        // Der starre Rest muss im selben Elternknoten haengen wie das Rad,
        // sonst fehlt ihm beim spaeteren attach() die Modell-Transformation.
        if (node.parent) node.parent.add(split.mesh);
      }
      if (isFront) {
        frontWheel = node;
        frontRigid = split ? split.mesh : null;
      }
    }
    cleanMaterials(model);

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
    wrap.updateMatrixWorld(true);

    // ---------------------------------------------------------- Lenkung
    // Ein Drehpunkt fuer die ganze Vorderbaugruppe. Die Achse kommt aus der
    // Geometrie (Lenker -> Vorderachse); der Drehpunkt liegt auf dieser Achse
    // am Lenker. Damit drehen Lenker, Gabel, Schutzblech, Tafel und Rad
    // gemeinsam, und der Radmittelpunkt bleibt an seinem Platz.
    let steer = null;
    let steerAxis = null;
    if (frontWheel) {
      const m = measureSteering(body, wrap, frontWheel);
      steer = new THREE.Group();
      steer.name = 'wheel-front-steer';
      steer.position.copy(m.bar);
      steer.userData.axis = m.axis.clone();
      wrap.add(steer);
      wrap.updateMatrixWorld(true);

      steer.attach(frontWheel);
      if (frontRigid) steer.attach(frontRigid);

      if (body) {
        const parts = splitFrontAssembly(body, wrap);
        if (parts) {
          body.parent.add(parts.mesh);
          body.parent.updateMatrixWorld(true);
          steer.attach(parts.mesh);
        }
      }
      steer.updateMatrixWorld(true);
      steerAxis = m.axis.clone();
    }

    if (bike) {
      if (bike.root && bike.root.parent === parent) parent.remove(bike.root);
      bike.wheels = wheelNodes.map((n) => ({ node: n, dir: 1 }));
      bike.steer = steer;
      bike.steerAxis = steerAxis;
      bike.points = points;
    }
    if (o.onLoad) o.onLoad(points);
  }, undefined, (err) => {
    console.warn('[MXFlow] Bike-Modell nicht geladen', err);
    if (o.onFail) o.onFail(bike && bike.points ? bike.points : defaultPoints());
  });
}
