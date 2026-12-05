import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { poseRider } from './pose.js';

// Marker im GLB: die Sitzpose steckt schon in der Geometrie und ist im
// Bike-Raum (Sitz, Griffe, Rasten) ausgerichtet. Dann wird nichts verbogen -
// der Fahrer sitzt genau so, wie das Modell geliefert wurde.
const PREPOSED = 'rider-posed';
const POSED_FILE = 'rider-v2.glb';

// ---------------------------------------------------------------- Ersatz-Fahrer
export function buildRider() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const red = new THREE.MeshStandardMaterial({ color: 0xd22a1e, roughness: 0.62 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.78 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 4, 8), red);
  torso.position.set(-0.16, 1.2, 0);
  torso.rotation.z = -0.32;
  torso.castShadow = true;
  body.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), red);
  head.position.set(0.02, 1.5, 0);
  head.castShadow = true;
  body.add(head);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), black);
  legs.position.set(-0.18, 0.85, 0);
  body.add(legs);
  body.traverse((n) => { if (n.isMesh) n.castShadow = true; });
  root.visible = false;
  return { root, body, head };
}

// ---------------------------------------------------------------- Materialien
// Kein Klarlack, kein Glanz: dieselbe matte Flaeche wie im Originalmodell.
function cleanRiderMaterials(root) {
  root.traverse((n) => {
    if (!n.isMesh || !n.material) return;
    const old = n.material;
    const mat = new THREE.MeshStandardMaterial({
      map: old.map || null,
      normalMap: old.normalMap || null,
      color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
      roughness: old.roughnessMap ? 1 : 0.66,
      metalness: old.metalnessMap ? 1 : 0.0,
      envMapIntensity: 0.4,
      side: THREE.FrontSide,
    });
    n.material = mat;
    if (old.dispose) old.dispose();
  });
}

// ---------------------------------------------------------------- Arm-Rig
// Der Fahrer kommt als starre Sitzpose: Arme und Handschuhe haengen an der
// Karosserie, nicht am Lenker. Damit der volle Einschlag sichtbar werden kann,
// bekommen beide Arme eine echte Kette (Schulter, Ellbogen, Handgelenk, Hand)
// und werden per Zwei-Knochen-IK auf die mitdrehenden Griffe gezogen. Der
// Handschuh haengt starr am Lenker, der Unterarm folgt ihm.
const ARM = {
  shoulder: [-0.10, 1.415, 0.215],
  elbow: [0.15, 1.205, 0.402],
  wrist: [0.285, 1.135, 0.377],
  // Griffpunkte aus dem Modell (Fahrerraum). Links ist minimal anders als
  // rechts, deshalb stehen beide Seiten einzeln hier.
  gripR: [0.203, 1.202, 0.425],
  gripL: [0.180, 1.208, -0.428],
};

const BONE_ROOT = 0;
const BONE_R_UPPER = 1;
const BONE_R_FORE = 2;
const BONE_R_HAND = 3;
const BONE_L_UPPER = 4;
const BONE_L_FORE = 5;
const BONE_L_HAND = 6;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _v6 = new THREE.Vector3();
const _v7 = new THREE.Vector3();
const _shift = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mBar = new THREE.Matrix4();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _qHand = new THREE.Quaternion();

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / Math.max(1e-6, b - a));
  return t * t * (3 - 2 * t);
};

function segmentDistance(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  let t = len2 > 1e-9 ? (apx * abx + apy * aby + apz * abz) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function armJoints(side) {
  const r = side > 0;
  return {
    side,
    S: new THREE.Vector3(ARM.shoulder[0], ARM.shoulder[1], side * ARM.shoulder[2]),
    E: new THREE.Vector3(ARM.elbow[0], ARM.elbow[1], side * ARM.elbow[2]),
    W: new THREE.Vector3(ARM.wrist[0], ARM.wrist[1], side * ARM.wrist[2]),
    H: r
      ? new THREE.Vector3(ARM.gripR[0], ARM.gripR[1], ARM.gripR[2])
      : new THREE.Vector3(ARM.gripL[0], ARM.gripL[1], ARM.gripL[2]),
  };
}

// Gewichte direkt an der Geometrie: Schulter/Unterarm ueber die Naehe zu den
// beiden Knochen, Handschuh ueber den Griff und den Bereich vor dem Handgelenk.
// Der Rest des Koerpers bleibt an der Wurzel.
function armWeights(p, j, out) {
  const dU = segmentDistance(p, j.S, j.E);
  const dF = segmentDistance(p, j.E, j.W);
  const dGrip = p.distanceTo(j.H);
  _v1.copy(j.W).sub(j.E).normalize();
  const over = _v2.copy(p).sub(j.W).dot(_v1);

  const handNear = 1 - smooth(0.10, 0.17, dGrip);
  const pastWrist = smooth(-0.005, 0.045, over);
  const hand = Math.max(handNear, pastWrist);
  const armGate = 1 - smooth(0.065, 0.17, Math.min(dU, dF));
  const u = 1 / ((dU + 0.015) * (dU + 0.015));
  const f = 1 / ((dF + 0.015) * (dF + 0.015));
  const sum = u + f;
  const rest = 1 - hand;

  out.upper = rest * armGate * (sum > 1e-9 ? u / sum : 0.5);
  out.fore = rest * armGate * (sum > 1e-9 ? f / sum : 0.5);
  out.hand = hand;
  out.root = Math.max(0, 1 - out.upper - out.fore - out.hand);
}

function setupArmRig(holder, posed, options) {
  const o = options || {};
  if (!o.steer) return null;
  const meshes = [];
  posed.traverse((n) => { if (n.isMesh) meshes.push(n); });
  if (!meshes.length) return null;

  const right = armJoints(1);
  const left = armJoints(-1);

  // Knochen: Wurzel plus je Seite Oberarm (Schulter), Unterarm (Ellbogen),
  // Hand (Griff). Die Ruhelage ist die gemessene Sitzpose; die Haut wird
  // darum gebunden. Damit bleibt der Fahrer im Stand unveraendert.
  const bones = [];
  for (let i = 0; i < 7; i++) bones.push(new THREE.Bone());
  bones[BONE_ROOT].position.set(0, 0, 0);
  bones[BONE_R_UPPER].position.copy(right.S);
  bones[BONE_R_FORE].position.copy(right.E);
  bones[BONE_R_HAND].position.copy(right.H);
  bones[BONE_L_UPPER].position.copy(left.S);
  bones[BONE_L_FORE].position.copy(left.E);
  bones[BONE_L_HAND].position.copy(left.H);
  for (const b of bones) holder.add(b);
  holder.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  // Geometrie -> SkinnedMesh. 159k geteilte Dreiecks-Vertices: die Gewichte
  // werden pro Vertex gerechnet, doppelte Punkte bekommen so automatisch
  // dieselben Werte und die Oberflaeche bleibt wasserdicht.
  const skinned = [];
  for (const mesh of meshes) {
    const geom = mesh.geometry;
    const pos = geom.attributes.position;
    if (!pos) continue;
    const n = pos.count;
    const indices = new Uint16Array(n * 4);
    const weights = new Float32Array(n * 4);
    const w = { root: 1, upper: 0, fore: 0, hand: 0 };
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      const side = p.z >= 0 ? 1 : -1;
      let b0 = BONE_ROOT, b1 = BONE_ROOT, b2 = BONE_ROOT, b3 = BONE_ROOT;
      if (Math.abs(p.z) >= 0.06) {
        const j = side > 0 ? right : left;
        armWeights(p, j, w);
        if (side > 0) {
          b0 = BONE_ROOT; b1 = BONE_R_UPPER; b2 = BONE_R_FORE; b3 = BONE_R_HAND;
        } else {
          b0 = BONE_ROOT; b1 = BONE_L_UPPER; b2 = BONE_L_FORE; b3 = BONE_L_HAND;
        }
      } else {
        w.root = 1; w.upper = 0; w.fore = 0; w.hand = 0;
      }
      const sum = w.root + w.upper + w.fore + w.hand;
      const inv = sum > 1e-9 ? 1 / sum : 1;
      indices[i * 4] = b0; weights[i * 4] = w.root * inv;
      indices[i * 4 + 1] = b1; weights[i * 4 + 1] = w.upper * inv;
      indices[i * 4 + 2] = b2; weights[i * 4 + 2] = w.fore * inv;
      indices[i * 4 + 3] = b3; weights[i * 4 + 3] = w.hand * inv;
    }
    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
    geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));

    const skin = new THREE.SkinnedMesh(geom, mesh.material);
    skin.name = mesh.name;
    skin.position.copy(mesh.position);
    skin.quaternion.copy(mesh.quaternion);
    skin.scale.copy(mesh.scale);
    skin.castShadow = mesh.castShadow;
    skin.receiveShadow = mesh.receiveShadow;
    skin.frustumCulled = false;
    mesh.parent.add(skin);
    mesh.parent.remove(mesh);
    skinned.push(skin);
  }
  if (!skinned.length) return null;
  holder.updateMatrixWorld(true);
  for (const s of skinned) s.bind(skeleton);

  // Ruhelage des Lenkers im Fahrerraum. Der Lenker wird fuer die Messung auf
  // Null gestellt; die Sitzpose ist dort ausgerichtet. Spaeter liefert die
  // Differenz dieser Matrix die Bewegung "Lenker relativ zum Fahrer" - damit
  // bleiben die Haende auch bei Gewichtsverlagerung und Federweg am Griff.
  const savedQ = o.steer.quaternion.clone();
  o.steer.quaternion.identity();
  o.steer.updateWorldMatrix(true, false);
  const barBind = new THREE.Matrix4().copy(holder.matrixWorld).invert().multiply(o.steer.matrixWorld);
  const barBindInv = barBind.clone().invert();
  o.steer.quaternion.copy(savedQ);
  o.steer.updateWorldMatrix(true, false);

  const rig = {
    holder,
    skeleton,
    bones,
    skinned,
    update() {
      const steer = o.steer;
      if (!steer || !steer.parent) return;
      holder.updateWorldMatrix(true, false);
      steer.updateWorldMatrix(true, false);

      // Lenkerbewegung im Fahrerraum: Ruhelage -> jetzt. Diese Matrix enthaelt
      // den Lenkeinschlag und die Bewegung des Fahrers relativ zum Bike.
      _mBar.copy(holder.matrixWorld).invert().multiply(steer.matrixWorld).multiply(barBindInv);
      _mBar.decompose(_shift, _qHand, _scale);
      const turnBone = (bone, joint, pos) => {
        bone.position.copy(pos);
        bone.quaternion.copy(joint);
      };

      // Handschuh: starr mit dem Lenker
      _v1.copy(right.H).applyMatrix4(_mBar);
      turnBone(bones[BONE_R_HAND], _qHand, _v1);
      _v1.copy(left.H).applyMatrix4(_mBar);
      turnBone(bones[BONE_L_HAND], _qHand, _v1);

      solveArm(right, BONE_R_UPPER, BONE_R_FORE);
      solveArm(left, BONE_L_UPPER, BONE_L_FORE);
    },
  };

  function solveArm(j, bUpper, bFore) {
    // Ziel des Handgelenks: derselbe starre Lenker-Dreh wie der Handschuh.
    _v1.copy(j.W).applyMatrix4(_mBar);
    _v2.copy(_v1).sub(j.S);
    const L1 = j.S.distanceTo(j.E);
    const L2 = j.E.distanceTo(j.W);
    let D = _v2.length();
    if (D > L1 + L2 - 0.008) D = L1 + L2 - 0.008;
    if (D < Math.abs(L1 - L2) + 0.008) D = Math.abs(L1 - L2) + 0.008;
    _v2.normalize();

    // Ellbogen bleibt in seiner alten Beugeebene, die mit dem Lenker dreht.
    _v3.copy(j.W).sub(j.S).normalize();
    _v4.copy(j.E).sub(j.S);
    _v4.addScaledVector(_v3, -_v4.dot(_v3));
    _v4.applyQuaternion(_qHand);
    _v4.addScaledVector(_v2, -_v4.dot(_v2));
    if (_v4.lengthSq() < 1e-8) _v4.set(0, 0, j.side * 0.1);
    _v4.normalize();

    const x = (L1 * L1 - L2 * L2 + D * D) / (2 * D);
    const h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
    _v5.copy(j.S).addScaledVector(_v2, x).addScaledVector(_v4, h);
    _v6.copy(j.E).sub(j.S).normalize();
    _v7.copy(_v5).sub(j.S).normalize();
    _q1.setFromUnitVectors(_v6, _v7);
    bones[bUpper].position.copy(j.S);
    bones[bUpper].quaternion.copy(_q1);

    _v6.copy(j.W).sub(j.E).normalize();
    _v7.copy(_v1).sub(_v5).normalize();
    _q2.setFromUnitVectors(_v6, _v7);
    bones[bFore].position.copy(_v5);
    bones[bFore].quaternion.copy(_q2);
  }

  return rig;
}

// ---------------------------------------------------------------- echtes Modell
export function loadRiderModel(fallbackRig, url, options) {
  const o = Object.assign({ height: 1.78, points: null, onLoad: null, onFail: null }, options || {});
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);

  // Der Asset-Host cached immutable: der geriggte Fahrer liegt unter eigenem Namen.
  const src = /rider\.glb$/.test(url) ? url.replace(/rider\.glb$/, POSED_FILE) : url;

  loader.load(src, (gltf) => {
    const pts = o.points || {};
    const prePosed = !!gltf.scene.getObjectByName(PREPOSED);
    let posed;

    if (prePosed) {
      // Originalmodell: fertige Sitzpose, exakt im Bike-Raum ausgerichtet.
      posed = gltf.scene;
      posed.userData.pose = null;
    } else {
      posed = poseRider(gltf.scene, {
        height: o.height,
        yaw: Math.PI / 2,                 // Blickrichtung +X (Fahrtrichtung)
        seat: new THREE.Vector3(-0.205, 0.945, 0),
        grips: pts.grips || [],
        pegs: pts.pegs || [],
        weightFeet: 2.2,
      });
    }

    cleanRiderMaterials(posed);

    const holder = new THREE.Group();
    holder.name = 'rider';
    holder.add(posed);

    if (fallbackRig && fallbackRig.root && fallbackRig.root.parent) {
      fallbackRig.root.parent.add(holder);
      fallbackRig.root.parent.remove(fallbackRig.root);
    } else if (fallbackRig && fallbackRig.root) {
      fallbackRig.root.add(holder);
      fallbackRig.root.visible = true;
    }

    holder.traverse((n) => {
      if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; }
    });

    // Nur die mitgelieferte Sitzpose passt zu den gemessenen Gelenken. Ein
    // selbst gebogener Ersatzkoerper behaelt seine feste Haltung.
    if (prePosed) {
      const rig = setupArmRig(holder, posed, o);
      if (rig) holder.userData.armRig = rig;
    }

    const pose = posed.userData.pose;
    if (prePosed) console.log('[MXFlow] Fahrer: Originalpose mit Arm-Rig', src);
    if (o.onLoad) o.onLoad(holder, pose);
  }, undefined, (err) => {
    console.warn('[MXFlow] Fahrer-Modell nicht geladen', err);
    if (fallbackRig && fallbackRig.root) fallbackRig.root.visible = true;
    if (o.onFail) o.onFail();
  });
}
