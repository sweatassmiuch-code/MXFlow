import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// ---------------------------------------------------------------- Ersatz-Bike
// Wird nur gezeigt, solange das echte Modell laedt (oder falls es fehlt).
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
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.8, 8), dark);
  fork.position.set(0.2, -0.32, 0); fork.rotation.z = -0.34; steer.add(fork);

  // Dieses Modell schaut nach +X, das echte Modell wird im Spiel um 180 Grad
  // gedreht - die Raeder drehen sich deshalb andersherum (dir -1).
  return {
    root, steer,
    wheels: [{ node: rearWheel, dir: -1 }, { node: frontWheel, dir: -1 }],
  };
}

// Dreht beide Raeder um die Achse (Radstand-Richtung Z).
export function spinWheels(bike, radians) {
  for (let i = 0; i < bike.wheels.length; i++) {
    const w = bike.wheels[i];
    w.node.rotation.z += radians * w.dir;
  }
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
    const wheels = [];
    model.traverse((n) => {
      if (n.isMesh) {
        n.castShadow = true;
        n.receiveShadow = true;
        if (n.material) n.material.side = THREE.FrontSide;
      }
      // Raddrillinge sind eigene Knoten im GLB (Pivot in der Nabenmitte)
      if (n.name === 'wheel-front' || n.name === 'wheel-rear') wheels.push({ node: n, dir: 1 });
    });

    const wrap = new THREE.Group();
    wrap.add(model);
    model.rotation.y = o.rotateY;
    wrap.updateMatrixWorld(true);

    let bb = new THREE.Box3().setFromObject(wrap);
    const size = bb.getSize(new THREE.Vector3());
    const scale = o.length / Math.max(size.x, 0.001);
    model.scale.multiplyScalar(scale);

    wrap.updateMatrixWorld(true);
    bb = new THREE.Box3().setFromObject(wrap);
    model.position.x -= (bb.min.x + bb.max.x) / 2;
    model.position.z -= (bb.min.z + bb.max.z) / 2;
    model.position.y -= bb.min.y;

    parent.add(wrap);
    if (bike) {
      if (bike.root && bike.root.parent === parent) parent.remove(bike.root);
      bike.wheels = wheels;
      bike.steer = null;
    }
    if (o.onLoad) o.onLoad();
  }, undefined, (err) => {
    console.warn('[MXFlow] Bike-Modell nicht geladen', err);
    if (o.onFail) o.onFail();
  });
}
