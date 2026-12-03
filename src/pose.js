import * as THREE from 'three';

// Meshy liefert den Fahrer in T-Pose. Hier wird die Geometrie einmalig in eine
// Sitzhaltung gedreht: Arme nach unten/vorne zum Lenker, Beine nach vorne auf
// die Rasten. Alles relativ zur Koerpergroesse, damit es bei jedem Modell passt.

const DEG = Math.PI / 180;

function smooth(t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();

export function poseRider(root, options) {
  const o = Object.assign({
    shoulder: 69.7, // Grad: Arm nach unten drehen
    armFwd: 92.2,   // Grad: Arm nach vorne zum Lenker kippen
    elbow: 9.1,     // Grad: Unterarm zum Lenker beugen
    hip: 84,        // Grad: Oberschenkel nach vorne
    knee: 116,      // Grad: Unterschenkel wieder nach unten
  }, options || {});

  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((n) => { if (n.isMesh) meshes.push(n); });
  if (!meshes.length) return root;

  // alles in eine Geometrie backen (Meshy liefert genau ein Mesh)
  const geos = [];
  for (const m of meshes) {
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    geos.push({ g, mat: m.material });
  }

  for (const { g, mat } of geos) {
    const pos = g.attributes.position;
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const H = bb.max.y - bb.min.y;

    const shoulderY = bb.min.y + 0.721 * H;
    const hipY = bb.min.y + 0.353 * H;
    const kneeY = bb.min.y + 0.174 * H;
    const shoulderX = 0.105 * H;
    const elbowX = 0.242 * H;
    const hipX = 0.058 * H;

    const X = new THREE.Vector3(1, 0, 0);
    const Z = new THREE.Vector3(0, 0, 1);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ax = Math.abs(x);
      const side = x >= 0 ? 1 : -1;
      _p.set(x, y, z);

      // ---------------------------------------------------------- Arme
      const gate = smooth((y - (shoulderY - 0.16 * H)) / (0.10 * H));
      const wa = smooth((ax - shoulderX) / (0.05 * H)) * gate;
      if (wa > 0.001) {
        const sh = new THREE.Vector3(side * shoulderX, shoulderY, 0);
        _q.setFromAxisAngle(Z, -side * o.shoulder * DEG);
        _v.copy(_p).sub(sh).applyQuaternion(_q).add(sh);
        // nach vorne kippen
        _q.setFromAxisAngle(X, -o.armFwd * DEG);
        _v.sub(sh).applyQuaternion(_q).add(sh);
        _p.lerp(_v, wa);
      }

      const we = smooth((ax - elbowX) / (0.05 * H)) * gate;
      if (we > 0.001) {
        // Ellenbogen: im T-Pose-Raum um Y beugen, damit der Unterarm nach vorne zeigt
        const el = new THREE.Vector3(side * elbowX, shoulderY, 0);
        _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -side * o.elbow * DEG);
        _v.copy(_p).sub(el).applyQuaternion(_q).add(el);
        _p.lerp(_v, we);
      }

      // ---------------------------------------------------------- Beine
      const lg = smooth((hipY + 0.03 * H - y) / (0.05 * H));
      if (lg > 0.001 && ax < 0.22 * H) {
        const hip = new THREE.Vector3(side * hipX, hipY, 0);
        _q.setFromAxisAngle(X, -o.hip * DEG);
        _v.copy(_p).sub(hip).applyQuaternion(_q).add(hip);
        _p.lerp(_v, lg);

        const ws = smooth((kneeY - y) / (0.06 * H));
        if (ws > 0.001) {
          // Knie mitgedreht positionieren
          const knee = new THREE.Vector3(side * hipX, kneeY, 0);
          _q.setFromAxisAngle(X, -o.hip * DEG);
          knee.sub(hip).applyQuaternion(_q).add(hip);
          _q.setFromAxisAngle(X, o.knee * DEG);
          _v.copy(_p).sub(knee).applyQuaternion(_q).add(knee);
          _p.lerp(_v, ws);
        }
      }

      pos.setXYZ(i, _p.x, _p.y, _p.z);
    }

    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }

  // Ergebnis als ein Mesh zurueck
  const out = new THREE.Group();
  for (const { g, mat } of geos) {
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
