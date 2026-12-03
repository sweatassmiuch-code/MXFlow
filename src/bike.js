import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// ---------------------------------------------------------------- Materialien
const plasticRed = new THREE.MeshStandardMaterial({ color: 0xd42a1c, roughness: 0.42, metalness: 0.06 });
const plasticWhite = new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.38, metalness: 0.05 });
const matteBlack = new THREE.MeshStandardMaterial({ color: 0x131519, roughness: 0.8, metalness: 0.08 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x0e0f12, roughness: 0.97 });
const metal = new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.28, metalness: 0.9 });
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x39404a, roughness: 0.45, metalness: 0.7 });
const engineMat = new THREE.MeshStandardMaterial({ color: 0x5c636d, roughness: 0.55, metalness: 0.65 });
const exhaustMat = new THREE.MeshStandardMaterial({ color: 0xc7cbd1, roughness: 0.22, metalness: 0.95 });

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();

function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function tube(ax, ay, az, bx, by, bz, r, material, seg) {
  _a.set(ax, ay, az);
  _b.set(bx, by, bz);
  _dir.subVectors(_b, _a);
  const len = _dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 10), material);
  m.position.copy(_a).addScaledVector(_dir, 0.5);
  m.quaternion.setFromUnitVectors(UP, _dir.normalize());
  m.castShadow = true;
  return m;
}

// ---------------------------------------------------------------- Rad
function buildWheel(radius, width) {
  const g = new THREE.Group();

  const tire = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.86, radius * 0.145, 8, 26), rubber);
  tire.castShadow = true;
  g.add(tire);

  // Stollen
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const knob = box(radius * 0.15, radius * 0.13, width * 1.22, rubber,
      Math.cos(a) * radius * 0.99, Math.sin(a) * radius * 0.99, 0);
    knob.rotation.z = a;
    knob.castShadow = false;
    g.add(knob);
  }

  // Felge
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.62, radius * 0.045, 6, 22), metal);
  rim.castShadow = true;
  g.add(rim);

  // Speichen
  for (let i = 0; i < 4; i++) {
    const spoke = box(radius * 1.2, 0.014, 0.014, metal, 0, 0, 0);
    spoke.rotation.z = (i * Math.PI) / 4;
    spoke.castShadow = false;
    g.add(spoke);
  }

  // Nabe
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.15, radius * 0.15, width, 10), darkMetal);
  hub.rotation.x = Math.PI / 2;
  hub.castShadow = true;
  g.add(hub);

  // Bremsscheibe
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, 0.012, 16), metal);
  disc.rotation.x = Math.PI / 2;
  disc.position.z = width * 0.55 + 0.012;
  g.add(disc);

  return g;
}

// ---------------------------------------------------------------- Bike
export function buildBike() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Heckrad
  const rearWheel = buildWheel(0.34, 0.14);
  rearWheel.position.set(-0.72, 0.34, 0);
  body.add(rearWheel);

  // Schwinge
  body.add(tube(-0.14, 0.45, 0.10, -0.72, 0.34, 0.10, 0.035, darkMetal));
  body.add(tube(-0.14, 0.45, -0.10, -0.72, 0.34, -0.10, 0.035, darkMetal));
  body.add(tube(-0.30, 0.52, 0.11, -0.70, 0.36, 0.11, 0.022, darkMetal));
  body.add(tube(-0.30, 0.52, -0.11, -0.70, 0.36, -0.11, 0.022, darkMetal));

  // Kette + Ritzel
  body.add(tube(-0.16, 0.51, -0.135, -0.72, 0.42, -0.135, 0.016, darkMetal, 6));
  body.add(tube(-0.16, 0.44, -0.135, -0.72, 0.27, -0.135, 0.016, darkMetal, 6));
  const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.014, 14), metal);
  sprocket.rotation.x = Math.PI / 2;
  sprocket.position.set(-0.72, 0.34, -0.135);
  body.add(sprocket);

  // Motor
  body.add(box(0.36, 0.38, 0.28, engineMat, 0.01, 0.57, 0));
  body.add(box(0.24, 0.18, 0.26, engineMat, 0.14, 0.77, 0));
  const clutch = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 14), darkMetal);
  clutch.rotation.x = Math.PI / 2;
  clutch.position.set(-0.03, 0.52, 0.16);
  clutch.castShadow = true;
  body.add(clutch);
  body.add(tube(0.20, 0.84, 0.06, 0.09, 0.42, 0.05, 0.03, darkMetal, 6));
  body.add(tube(0.20, 0.84, -0.06, 0.09, 0.42, -0.05, 0.03, darkMetal, 6));

  // Rahmen
  body.add(tube(-0.28, 0.87, 0.085, 0.30, 0.90, 0.095, 0.028, metal));
  body.add(tube(-0.28, 0.87, -0.085, 0.30, 0.90, -0.095, 0.028, metal));
  body.add(tube(0.29, 0.89, 0, 0.12, 0.48, 0, 0.03, metal));
  body.add(tube(-0.28, 0.87, 0.08, -0.60, 0.86, 0.06, 0.022, metal));
  body.add(tube(-0.28, 0.87, -0.08, -0.60, 0.86, -0.06, 0.022, metal));
  body.add(tube(-0.24, 0.88, 0.07, -0.24, 0.88, -0.07, 0.024, metal, 8));

  // Federbein
  body.add(tube(-0.30, 0.84, 0, -0.16, 0.50, 0, 0.045, darkMetal, 8));
  body.add(tube(-0.31, 0.82, 0, -0.26, 0.66, 0, 0.056, plasticRed, 8));

  // Tank
  const tank = box(0.34, 0.17, 0.28, plasticRed, 0.12, 0.94, 0);
  tank.rotation.z = -0.08;
  body.add(tank);

  // Kuehlerverkleidungen
  for (const s of [1, -1]) {
    const shroud = box(0.27, 0.25, 0.035, plasticRed, 0.15, 0.87, 0.172 * s);
    shroud.rotation.z = -0.14;
    shroud.rotation.y = 0.13 * s;
    body.add(shroud);
    body.add(box(0.06, 0.24, 0.20, darkMetal, 0.30, 0.79, 0.12 * s));
    // Startnummernfeld
    const plate = box(0.20, 0.15, 0.012, plasticWhite, 0.16, 0.86, 0.192 * s);
    plate.rotation.z = -0.14;
    plate.rotation.y = 0.13 * s;
    body.add(plate);
  }

  // Sitzbank
  const seat = box(0.60, 0.09, 0.24, matteBlack, -0.31, 0.88, 0);
  seat.rotation.z = 0.03;
  body.add(seat);
  body.add(box(0.30, 0.10, 0.20, matteBlack, -0.08, 0.91, 0));

  // Heckkotfluegel
  const rearFender = box(0.52, 0.04, 0.19, plasticRed, -0.72, 0.94, 0);
  rearFender.rotation.z = 0.12;
  body.add(rearFender);
  body.add(box(0.18, 0.05, 0.16, plasticWhite, -0.92, 0.99, 0));

  // Seitliche Nummerntafeln
  for (const s of [1, -1]) {
    const sidePlate = box(0.26, 0.22, 0.02, plasticWhite, -0.36, 0.78, 0.155 * s);
    sidePlate.rotation.z = 0.08;
    body.add(sidePlate);
  }

  // Auspuff
  body.add(tube(0.19, 0.71, -0.13, -0.08, 0.66, -0.19, 0.032, exhaustMat, 8));
  const silencer = box(0.34, 0.12, 0.11, exhaustMat, -0.36, 0.73, -0.19);
  silencer.rotation.z = 0.10;
  body.add(silencer);
  body.add(tube(-0.52, 0.75, -0.19, -0.60, 0.76, -0.19, 0.045, darkMetal, 8));

  // Fussrasten + Hebel
  for (const s of [1, -1]) {
    body.add(box(0.13, 0.03, 0.17, darkMetal, -0.09, 0.40, 0.22 * s));
    body.add(tube(-0.09, 0.40, 0.20 * s, -0.09, 0.52, 0.16 * s, 0.018, darkMetal, 6));
  }
  body.add(box(0.16, 0.025, 0.03, metal, -0.18, 0.36, 0.20));
  body.add(box(0.16, 0.025, 0.03, metal, -0.20, 0.36, -0.20));

  // ---------------------------------------------------------------- Gabel / Lenker
  const steer = new THREE.Group();
  steer.position.set(0.36, 1.04, 0);
  body.add(steer);

  const frontWheel = buildWheel(0.36, 0.12);
  frontWheel.position.set(0.38, -0.68, 0);
  steer.add(frontWheel);

  // Standrohre + Tauchrohre
  for (const s of [1, -1]) {
    steer.add(tube(0.0, 0.05, 0.085 * s, 0.20, -0.30, 0.085 * s, 0.038, darkMetal, 10));
    steer.add(tube(0.20, -0.28, 0.085 * s, 0.38, -0.70, 0.085 * s, 0.032, metal, 10));
    // Gabelschutz
    const guard = box(0.10, 0.24, 0.09, plasticRed, 0.30, -0.46, 0.085 * s);
    guard.rotation.z = -0.42;
    steer.add(guard);
  }

  // Gabelbruecke
  steer.add(box(0.11, 0.08, 0.26, darkMetal, 0.01, 0.03, 0));
  steer.add(box(0.11, 0.07, 0.26, darkMetal, 0.02, 0.12, 0));

  // Lenker
  steer.add(tube(0.02, 0.15, -0.36, 0.02, 0.15, 0.36, 0.018, metal, 8));
  for (const s of [1, -1]) {
    steer.add(box(0.09, 0.05, 0.11, matteBlack, 0.03, 0.15, 0.325 * s));
  }
  steer.add(box(0.09, 0.055, 0.15, plasticWhite, 0.03, 0.16, 0));
  steer.add(tube(0.03, 0.15, 0.28, 0.10, 0.10, 0.31, 0.012, metal, 6));

  // Frontnummerntafel
  const frontPlate = box(0.03, 0.26, 0.27, plasticWhite, 0.21, 0.01, 0);
  frontPlate.rotation.z = -0.26;
  steer.add(frontPlate);

  // vorderer Kotfluegel
  const frontFender = box(0.44, 0.035, 0.19, plasticRed, 0.30, -0.30, 0);
  frontFender.rotation.z = -0.30;
  steer.add(frontFender);

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  return { root, body, steer, frontWheel, rearWheel };
}

// ---------------------------------------------------------------- GLB (falls vorhanden)
export function loadBikeGLB(parent, proceduralRoot, url, options) {
  const opts = options || {};
  const yaw = opts.yaw || 0;
  const loader = new GLTFLoader();
  // Erlaubt auch komprimierte GLBs (Draco).
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);
  loader.load(
    url,
    (gltf) => {
      const model = gltf.scene;
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      // 1) Laengste Achse nach +X drehen (Fahrzeuglaenge = Spiel-Vorwaerts)
      let bb = new THREE.Box3().setFromObject(model);
      let size = bb.getSize(new THREE.Vector3());
      if (size.z >= size.x && size.z >= size.y) model.rotation.y = Math.PI / 2;
      else if (size.y > size.x && size.y >= size.z) model.rotation.z = -Math.PI / 2;
      if (yaw) model.rotation.y += yaw;

      const wrap = new THREE.Group();
      wrap.add(model);
      wrap.updateMatrixWorld(true);

      // 2) Auf 2,2 m Laenge skalieren
      bb = new THREE.Box3().setFromObject(wrap);
      size = bb.getSize(new THREE.Vector3());
      model.scale.setScalar(2.2 / Math.max(size.x, 0.001));

      // 3) Zentrieren und auf den Boden (y = 0) setzen
      wrap.updateMatrixWorld(true);
      bb = new THREE.Box3().setFromObject(wrap);
      model.position.x -= (bb.min.x + bb.max.x) / 2;
      model.position.z -= (bb.min.z + bb.max.z) / 2;
      model.position.y -= bb.min.y;

      wrap.updateMatrixWorld(true);
      const out = new THREE.Box3().setFromObject(wrap);
      console.info('[MXFlow] GLB-Bike geladen:', url, 'Hoehe', (out.max.y - out.min.y).toFixed(2), 'm');

      parent.add(wrap);
      if (proceduralRoot) proceduralRoot.visible = false;
    },
    undefined,
    () => {
      console.info('[MXFlow] Kein GLB unter ' + url + ' - prozedurales Bike bleibt aktiv.');
    }
  );
}
