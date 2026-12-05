import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// ---------------------------------------------------------------- Ersatz-Fahrer
// Nur fuer den Fall, dass das geriggte Modell nicht kommt: eine schlichte
// Figur aus Kapseln, die auf dem Bike sitzt.
export function buildRider() {
  const root = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0xc42b1c, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.7 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 6, 12), suit);
  torso.position.set(-0.02, 1.32, 0);
  torso.rotation.z = -0.34;
  torso.castShadow = true;
  root.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), suit);
  head.position.set(0.19, 1.62, 0);
  head.castShadow = true;
  root.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.2), dark);
  visor.position.set(0.3, 1.6, 0);
  root.add(visor);

  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.42, 4, 8), suit);
    arm.position.set(0.16, 1.3, s * 0.26);
    arm.rotation.z = -1.1;
    arm.rotation.x = -s * 0.35;
    arm.castShadow = true;
    root.add(arm);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 4, 8), suit);
    leg.position.set(-0.06, 0.85, s * 0.18);
    leg.rotation.z = 0.5;
    leg.castShadow = true;
    root.add(leg);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.12), dark);
    boot.position.set(0.1, 0.52, s * 0.2);
    root.add(boot);
  }

  return { root };
}

// ---------------------------------------------------------------- Materialien
// Das Fahrermodell kommt mit gemalter Albedo und PBR-Werten, die im Spiel wie
// Klarlack glaenzen. Hier bleibt die Textur, aber ohne Glanz.
function cleanRiderMaterials(root) {
  const cache = new Map();
  root.traverse((n) => {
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
        roughness: old.roughnessMap ? 1 : 0.74,
        metalness: old.metalnessMap ? 1 : 0.0,
        envMapIntensity: 0.42,
        side: THREE.FrontSide,
      });
      if (mat.normalMap && old.normalScale) mat.normalScale.copy(old.normalScale);
      cache.set(old, mat);
    }
    n.material = mat;
    n.castShadow = true;
    n.receiveShadow = true;
    if (old.dispose) old.dispose();
  });
}

// ---------------------------------------------------------------- echtes Modell
export function loadRiderModel(fallbackRig, url, options) {
  const o = Object.assign({ height: 1.8, points: null, onLoad: null, onFail: null }, options || {});
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);

  loader.load(url, (gltf) => {
    const posed = gltf.scene;
    // Das Modell steht aufrecht; Sitz und Lenker sind schon eingebaut.
    posed.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(posed);
    const size = bb.getSize(new THREE.Vector3());
    const k = o.height / Math.max(size.y, 0.001);
    posed.scale.multiplyScalar(k);
    posed.updateMatrixWorld(true);
    const bb2 = new THREE.Box3().setFromObject(posed);
    posed.position.y -= bb2.min.y;
    posed.rotation.y = Math.PI;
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
    }
    if (o.onLoad) o.onLoad(holder);
  }, undefined, (err) => {
    console.warn('[MXFlow] Fahrer-Modell nicht geladen', err);
    window.__riderError = String((err && err.message) || err);
    if (o.onFail) o.onFail();
  });
}
