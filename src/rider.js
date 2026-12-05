import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
    // Die Haende des Originals liegen bereits um die Griffe; zusaetzliche
    // Fingerringe lagen daneben und sahen wie ein Schlauch aus. Deshalb bleibt
    // die Originalhand.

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
    if (prePosed) console.log('[MXFlow] Fahrer: Originalpose', src);
    if (o.onLoad) o.onLoad(holder, pose);
  }, undefined, (err) => {
    console.warn('[MXFlow] Fahrer-Modell nicht geladen', err);
    if (fallbackRig && fallbackRig.root) fallbackRig.root.visible = true;
    if (o.onFail) o.onFail();
  });
}
