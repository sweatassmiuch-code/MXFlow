import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { poseRider } from './pose.js';

// ---------------------------------------------------------------- Ersatz-Fahrer
export function buildRider() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const red = new THREE.MeshStandardMaterial({ color: 0xd22a1e, roughness: 0.5 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.75 });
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

// ---------------------------------------------------------------- Haende
// Das T-Pose-Modell bringt nur geschlossene Faeustlinge mit. Hier kommen
// echte Finger dazu, die sich um den Lenker legen: vier gekruemmte Finger auf
// der Oberseite, ein Daumen von unten. Sie sitzen genau auf den gemessenen
// Griffpunkten des Bikes und decken die Faustlinge ab.
const GLOVE_MAT = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.62, metalness: 0.04 });

function curlRing(radius, tube, arc, start, z) {
  const g = new THREE.TorusGeometry(radius, tube, 6, 12, arc);
  g.rotateZ(start);
  g.translate(0, 0, z);
  return g;
}

function buildGlove(grip, side) {
  const parts = [];
  const dir = side >= 0 ? -1 : 1;         // zum Bike-Inneren
  // Die Faustlinge des Modells sind rund 7 cm breit. Die Finger muessen
  // deshalb aussen um sie herum greifen, sonst verschwinden sie im Handschuh.
  for (let i = 0; i < 4; i++) {
    const z = dir * (0.004 + i * 0.021);
    parts.push(curlRing(0.048 - i * 0.002, 0.0125, 3.4, -1.52, z));
  }
  // Daumen: kuerzerer Bogen auf der Gegenseite, oben auf dem Griff
  parts.push(curlRing(0.046, 0.0135, 2.1, 1.85, dir * 0.03));
  // Knochen auf dem Handruecken: vier kleine Kugeln als Knoechel
  for (let i = 0; i < 4; i++) {
    const z = dir * (0.004 + i * 0.021);
    const knuckle = new THREE.SphereGeometry(0.0155, 6, 5);
    knuckle.translate(0.008, 0.045, z);
    parts.push(knuckle);
  }
  return parts;
}

export function addGloves(holder, grips) {
  if (!grips || grips.length < 2) return null;
  const parts = [];
  for (let s = 0; s < 2; s++) {
    const g = grips[s];
    const side = g.z >= 0 ? 1 : -1;
    for (const geo of buildGlove(g, side)) {
      geo.translate(g.x, g.y, g.z);
      parts.push(geo);
    }
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  if (!merged) return null;
  merged.computeVertexNormals();
  const mesh = new THREE.Mesh(merged, GLOVE_MAT);
  mesh.name = 'gloves';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  holder.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- echtes Modell
export function loadRiderModel(fallbackRig, url, options) {
  const o = Object.assign({ height: 1.78, points: null, onLoad: null, onFail: null }, options || {});
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);

  loader.load(url, (gltf) => {
    const pts = o.points || {};
    // T-Pose wird zur Sitzhaltung gebogen: Becken auf den Sitz, Haende auf die
    // Griffe, Fuesse auf die Rasten.
    const posed = poseRider(gltf.scene, {
      height: o.height,
      yaw: Math.PI / 2,                 // Blickrichtung +X (Fahrtrichtung)
      seat: new THREE.Vector3(-0.205, 0.945, 0),
      grips: pts.grips || [],
      pegs: pts.pegs || [],
      weightFeet: 2.2,
    });

    const holder = new THREE.Group();
    holder.name = 'rider';
    holder.add(posed);
    addGloves(holder, pts.grips);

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

    const pose = posed.userData.pose;
    if (pose) {
      console.log('[MXFlow] Fahrer-Pose', {
        lean: +pose.lean.toFixed(1),
        shoulder: +pose.arms[0].a1.toFixed(1),
        armFwd: +pose.arms[0].a2.toFixed(1),
        elbow: +pose.arms[0].a3.toFixed(1),
        hip: +pose.legs[0].hip.toFixed(1),
        knee: +pose.legs[0].knee.toFixed(1),
        handErr: Math.sqrt(pose.arms[0].err).toFixed(3),
        footErr: Math.sqrt(pose.legs[0].err).toFixed(3),
      });
    }

    if (o.onLoad) o.onLoad(holder, pose);
  }, undefined, (err) => {
    console.warn('[MXFlow] Fahrer-Modell nicht geladen', err);
    if (fallbackRig && fallbackRig.root) fallbackRig.root.visible = true;
    if (o.onFail) o.onFail();
  });
}
