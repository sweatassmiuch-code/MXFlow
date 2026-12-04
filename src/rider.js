import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { poseRider } from './pose.js';

// Marker im GLB: die Sitzpose ist schon in die Geometrie gebacken und im
// Bike-Raum (Sitz, Griffe, Rasten) ausgerichtet - dann darf nicht mehr
// per IK verbogen werden.
const PREPOSED = 'rider-posed';
// Neuer Fahrer liegt unter eigenem Namen, weil der Asset-Host 'immutable' cached.
const POSED_FILE = 'rider-v2.glb';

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

// ---------------------------------------------------------------- echtes Modell
export function loadRiderModel(fallbackRig, url, options) {
  const o = Object.assign({ height: 1.78, points: null, onLoad: null, onFail: null }, options || {});
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);

  const src = /rider\.glb$/.test(url) ? url.replace(/rider\.glb$/, POSED_FILE) : url;

  loader.load(src, (gltf) => {
    const pts = o.points || {};
    const prePosed = !!gltf.scene.getObjectByName(PREPOSED);
    let posed;

    if (prePosed) {
      // Fertig geriggter Fahrer: Pose kommt aus dem Modell, steht schon auf dem Bike.
      posed = gltf.scene;
      posed.userData.pose = null;
      posed.traverse((n) => { if (n.isMesh && n.material) n.material.envMapIntensity = 0.4; });
    } else {
      posed = poseRider(gltf.scene, {
        height: o.height,
        yaw: Math.PI / 2,                 // Blickrichtung +X (Fahrtrichtung)
        seat: new THREE.Vector3(-0.17, 0.88, 0),
        grips: pts.grips || [],
        pegs: pts.pegs || [],
      });
    }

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
    } else if (prePosed) {
      console.log('[MXFlow] Fahrer v2 (gebackene Pose)', src);
    }

    if (o.onLoad) o.onLoad(holder, pose);
  }, undefined, (err) => {
    console.warn('[MXFlow] Fahrer-Modell nicht geladen', err);
    if (fallbackRig && fallbackRig.root) fallbackRig.root.visible = true;
    if (o.onFail) o.onFail();
  });
}
