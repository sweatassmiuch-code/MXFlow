import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { poseRider } from './pose.js';

// Armhaltung: Haende liegen auf den Lenkergriffen (gemessen am Bike-Modell).
const POSE = {
  shoulder: 69.7,
  armFwd: 92.2,
  elbow: 9.1,
  hip: 84,
  knee: 116,
};

// ---------------------------------------------------------------- Ersatz-Fahrer
export function buildRider() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const red = new THREE.MeshStandardMaterial({ color: 0xd22a1e, roughness: 0.5 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.75 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 4, 8), red);
  torso.position.set(-0.08, 1.2, 0);
  torso.rotation.z = -0.32;
  torso.castShadow = true;
  body.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), red);
  head.position.set(0.1, 1.48, 0);
  head.castShadow = true;
  body.add(head);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), black);
  legs.position.set(-0.12, 0.85, 0);
  body.add(legs);
  body.traverse((n) => { if (n.isMesh) n.castShadow = true; });
  root.visible = false;
  return { root, body, head };
}

// ---------------------------------------------------------------- echtes Modell
export function loadRiderModel(fallbackRig, url, options) {
  const o = Object.assign({ height: 1.78, seatX: -0.19, onLoad: null, onFail: null }, options || {});
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);

  loader.load(url, (gltf) => {
    const posed = poseRider(gltf.scene, POSE);
    posed.rotation.y = Math.PI / 2;      // Blickrichtung +X (Fahrtrichtung)

    // auf Koerpergroesse bringen und auf dem Boden abstellen
    let bb = new THREE.Box3().setFromObject(posed);
    const size = bb.getSize(new THREE.Vector3());
    posed.scale.multiplyScalar(o.height / Math.max(size.y, 0.001));
    posed.updateMatrixWorld(true);
    bb = new THREE.Box3().setFromObject(posed);
    posed.position.y -= bb.min.y;
    posed.position.x -= (bb.min.x + bb.max.x) / 2;
    posed.position.z -= (bb.min.z + bb.max.z) / 2;

    const holder = new THREE.Group();
    holder.add(posed);
    holder.position.x = o.seatX;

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

    if (o.onLoad) o.onLoad(holder);
  }, undefined, (err) => {
    console.warn('[MXFlow] Fahrer-Modell nicht geladen', err);
    if (fallbackRig && fallbackRig.root) fallbackRig.root.visible = true;
    if (o.onFail) o.onFail();
  });
}
