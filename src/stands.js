import * as THREE from 'three';

// Tribuenen rund um die Arena: Stufen, obere Wand und Zuschauer.
export function buildStands(scene, ARENA_X, ARENA_Z, ARENA_WALL) {
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa8adb2, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x848b93, roughness: 0.95 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c518, roughness: 0.8 });
  const tiers = 11;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const inst = [];
  const push = (x, y, z, sx, sy, sz, mat) => inst.push({ x, y, z, sx, sy, sz, mat });

  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < tiers; i++) {
      const depth = 2.4;
      const rise = 1.15;
      const y = ARENA_WALL * 0.4 + i * rise * 0.5;
      const outset = ARENA_WALL + 1.0 + i * depth;
      const mat = i === 4 || i === 5 ? yellow : i % 3 === 0 ? concrete : dark;
      if (side === 0 || side === 1) {
        // Nord/Sued
        const z = side === 0 ? -(ARENA_Z + outset) : (ARENA_Z + outset);
        push(0, y, z, ARENA_X * 2 + outset * 2, rise * 0.55, depth, mat);
      } else {
        const x = side === 2 ? -(ARENA_X + outset) : (ARENA_X + outset);
        push(x, y, 0, depth, rise * 0.55, ARENA_Z * 2 + outset * 2, mat);
      }
    }
  }
  // obere dunkle Wand
  push(0, tiers * 0.55 + 3.2, -(ARENA_Z + ARENA_WALL + tiers * 2.4), ARENA_X * 2 + 40, 8, 1.2, dark);
  push(0, tiers * 0.55 + 3.2, (ARENA_Z + ARENA_WALL + tiers * 2.4), ARENA_X * 2 + 40, 8, 1.2, dark);
  push(-(ARENA_X + ARENA_WALL + tiers * 2.4), tiers * 0.55 + 3.2, 0, 1.2, 8, ARENA_Z * 2 + 40, dark);
  push((ARENA_X + ARENA_WALL + tiers * 2.4), tiers * 0.55 + 3.2, 0, 1.2, 8, ARENA_Z * 2 + 40, dark);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();

  // Zuschauer: kleine Bloecke auf den Stufen, damit die Tribuene nicht wie eine
  // graue Wand wirkt. Ein InstancedMesh mit Farben pro Platz.
  const crowd = [];
  const shirt = [0xd23b2a, 0xe8e2d8, 0x2f4a72, 0x1b1d22, 0xe0a32a, 0x8ea6c4];
  const tierDepth = 2.4, tierRise = 1.15;
  for (let side = 0; side < 4; side++) {
    for (let i = 2; i < tiers; i++) {
      const y = ARENA_WALL * 0.4 + i * tierRise * 0.5 + 0.32;
      const outset = ARENA_WALL + 1.0 + i * tierDepth;
      const span = side < 2 ? ARENA_X : ARENA_Z;
      for (let t = -span + 2; t < span - 2; t += 1.7) {
        if (Math.random() < 0.28) continue;
        const along = t + (Math.random() - 0.5) * 0.5;
        const lat = (Math.random() - 0.5) * 0.7;
        let x, z;
        if (side === 0) { x = along; z = -(ARENA_Z + outset + lat); }
        else if (side === 1) { x = along; z = (ARENA_Z + outset + lat); }
        else if (side === 2) { x = -(ARENA_X + outset + lat); z = along; }
        else { x = (ARENA_X + outset + lat); z = along; }
        crowd.push({ x, y, z, c: shirt[(Math.random() * shirt.length) | 0] });
      }
    }
  }
  const people = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.44, 0.62, 0.42),
    new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 }),
    crowd.length
  );
  const col = new THREE.Color();
  crowd.forEach((p, i) => {
    v.set(p.x, p.y, p.z);
    sc.set(1, 0.85 + Math.random() * 0.3, 1);
    m4.compose(v, q, sc);
    people.setMatrixAt(i, m4);
    people.setColorAt(i, col.setHex(p.c));
  });
  people.instanceMatrix.needsUpdate = true;
  people.castShadow = false;
  people.receiveShadow = true;
  scene.add(people);

  const byMat = new Map();
  for (const it of inst) {
    if (!byMat.has(it.mat)) byMat.set(it.mat, []);
    byMat.get(it.mat).push(it);
  }
  for (const [mat, list] of byMat) {
    const mesh = new THREE.InstancedMesh(box, mat, list.length);
    list.forEach((it, i) => {
      v.set(it.x, it.y, it.z);
      sc.set(it.sx, it.sy, it.sz);
      m4.compose(v, q, sc);
      mesh.setMatrixAt(i, m4);
    });
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
