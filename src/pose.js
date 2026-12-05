import * as THREE from 'three';

// Meshy liefert den Fahrer in T-Pose. Hier wird die Geometrie in eine Sitzhaltung
// gebogen und per IK auf die echten Ankerpunkte des Bikes gezogen:
// Haende auf die Griffe, Fuesse auf die Rasten, Becken auf den Sitz.

const DEG = Math.PI / 180;
const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);

function smooth(t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

function rotateAbout(p, c, axis, ang) {
  const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  if (axis === AX) {
    p.set(c.x + dx, c.y + dy * cos - dz * sin, c.z + dy * sin + dz * cos);
  } else if (axis === AY) {
    p.set(c.x + dx * cos + dz * sin, c.y + dy, c.z - dx * sin + dz * cos);
  } else {
    p.set(c.x + dx * cos - dy * sin, c.y + dx * sin + dy * cos, c.z + dz);
  }
  return p;
}

const _p = new THREE.Vector3();
const _c = new THREE.Vector3();

// ---------------------------------------------------------------- rig vermessen
function buildRig(parts) {
  const bb = new THREE.Box3();
  for (const p of parts) { p.g.computeBoundingBox(); bb.union(p.g.boundingBox); }
  const H = bb.max.y - bb.min.y;

  // Handmitte: aeusserste Spitze der T-Pose-Arme
  let maxAx = 0;
  for (const { g } of parts) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(pos.getX(i));
      if (ax > maxAx) maxAx = ax;
    }
  }
  const lim = maxAx * 0.9;
  let hx = 0, hy = 0, hz = 0, hn = 0;
  for (const { g } of parts) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(pos.getX(i));
      if (ax < lim) continue;
      hx += ax; hy += pos.getY(i); hz += pos.getZ(i); hn++;
    }
  }
  const handX = hn ? hx / hn : maxAx * 0.95;
  const handY = hn ? hy / hn : bb.min.y + 0.72 * H;
  const handZ = hn ? hz / hn : 0;

  // Fusspunkt: Sohle je Seite
  const lim2 = bb.min.y + 0.05 * H;
  let fx = 0, fn = 0;
  for (const { g } of parts) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > lim2) continue;
      fx += Math.abs(pos.getX(i)); fn++;
    }
  }
  const footX = fn ? fx / fn : 0.06 * H;

  return {
    H,
    minY: bb.min.y,
    zc: (bb.min.z + bb.max.z) / 2,
    shoulderY: bb.min.y + 0.721 * H,
    hipY: bb.min.y + 0.353 * H,
    kneeY: bb.min.y + 0.174 * H,
    shoulderX: 0.105 * H,
    elbowX: 0.242 * H,
    hipX: 0.058 * H,
    handX, handY, handZ,
    footX,
    footY: bb.min.y + 0.02 * H,
  };
}

// ---------------------------------------------------------------- Ketten
function armChain(out, rig, side, lean, a1, a2, a3) {
  const leanR = lean * DEG;
  out.set(side * rig.handX, rig.handY, rig.handZ);
  rotateAbout(out, _c.set(0, rig.hipY, rig.zc), AX, leanR);
  const sh = _sh.set(side * rig.shoulderX, rig.shoulderY, 0);
  rotateAbout(sh, _c, AX, leanR);
  rotateAbout(out, sh, AZ, -side * a1 * DEG);
  rotateAbout(out, sh, AX, -a2 * DEG);
  const el = _el.set(side * rig.elbowX, rig.shoulderY, 0);
  rotateAbout(el, _c, AX, leanR);
  rotateAbout(el, sh, AZ, -side * a1 * DEG);
  rotateAbout(el, sh, AX, -a2 * DEG);
  rotateAbout(out, el, AY, -side * a3 * DEG);
  return out;
}
const _sh = new THREE.Vector3();
const _el = new THREE.Vector3();

function legChain(out, rig, side, hip, knee, splay) {
  out.set(side * rig.footX, rig.footY, 0);
  const hp = _c.set(side * rig.hipX, rig.hipY, 0);
  const kn = _kn.set(side * rig.hipX, rig.kneeY, 0);
  rotateAbout(kn, hp, AX, -hip);
  rotateAbout(kn, hp, AZ, side * splay);
  rotateAbout(out, hp, AX, -hip);
  rotateAbout(out, hp, AZ, side * splay);
  rotateAbout(out, kn, AX, knee);
  return out;
}
const _kn = new THREE.Vector3();

function solveArm(rig, side, lean, target) {
  let a1 = 62, a2 = 92, a3 = 10;
  const p = new THREE.Vector3();
  const steps = [26, 14, 8, 4, 2, 1, 0.5, 0.25];
  let cur = armChain(p, rig, side, lean, a1, a2, a3).distanceToSquared(target);
  for (const st of steps) {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      const vars = [0, 1, 2];
      for (const v of vars) {
        for (const sgn of [-1, 1]) {
          const t1 = a1 + (v === 0 ? sgn * st : 0);
          const t2 = a2 + (v === 1 ? sgn * st : 0);
          const t3 = a3 + (v === 2 ? sgn * st : 0);
          if (t1 < -25 || t1 > 145 || t2 < -20 || t2 > 160 || t3 < -80 || t3 > 110) continue;
          const e = armChain(p, rig, side, lean, t1, t2, t3).distanceToSquared(target);
          if (e < cur - 1e-9) { a1 = t1; a2 = t2; a3 = t3; cur = e; moved = true; }
        }
      }
      if (!moved) break;
    }
  }
  return { a1, a2, a3, err: cur };
}

function solveLeg(rig, side, target) {
  let hip = 70, knee = 110, splay = 10;
  let cur = legChain(_p, rig, side, hip, knee, splay).distanceToSquared(target);
  const steps = [20, 10, 5, 2.5, 1.2, 0.6, 0.3];
  for (const st of steps) {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const v of [0, 1, 2]) {
        for (const sgn of [-1, 1]) {
          const th = hip + (v === 0 ? sgn * st : 0);
          const tk = knee + (v === 1 ? sgn * st : 0);
          const ts = splay + (v === 2 ? sgn * st : 0);
          if (th < -20 || th > 168 || tk < 0 || tk > 178 || ts < -8 || ts > 62) continue;
          const e = legChain(_p, rig, side, th, tk, ts).distanceToSquared(target);
          if (e < cur - 1e-9) { hip = th; knee = tk; splay = ts; cur = e; moved = true; }
        }
      }
      if (!moved) break;
    }
  }
  return { hip, knee, splay, err: cur };
}

// ---------------------------------------------------------------- Hauptfunktion
export function poseRider(root, options) {
  const o = Object.assign({
    height: 1.78,
    yaw: Math.PI / 2,
    seat: new THREE.Vector3(-0.19, 0.95, 0),
    grips: [],
    pegs: [],
  }, options || {});

  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((n) => {
    if (!n.isMesh) return;
    const g = n.geometry.clone();
    g.applyMatrix4(n.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    parts.push({ g, mat: n.material });
  });
  if (!parts.length) return root;

  // auf Koerpergroesse bringen
  const box = new THREE.Box3();
  for (const p of parts) { p.g.computeBoundingBox(); box.union(p.g.boundingBox); }
  const s = o.height / Math.max(box.max.y - box.min.y, 1e-3);
  for (const p of parts) p.g.scale(s, s, s);

  const rig = buildRig(parts);
  const rot = new THREE.Matrix4().makeRotationY(o.yaw);
  const rotInv = new THREE.Matrix4().makeRotationY(-o.yaw);
  const hipC = new THREE.Vector3(0, rig.hipY, rig.zc);

  // Anker aus dem Bike-Raum in den Modellraum (vor der Drehung) holen
  const toLocal = (v, P) => v.clone().sub(P).applyMatrix4(rotInv);
  const grips = o.grips.length === 2 ? o.grips : null;
  const pegs = o.pegs.length === 2 ? o.pegs : null;

  // Sitzposition und Oberkoerperneigung so suchen, dass Haende und Fuesse
  // wirklich ankommen.
  let best = null;
  const leans = [12, 16, 20, 24, 28, 32, 36];
  const dxs = [-0.06, -0.03, 0, 0.03, 0.06, 0.09, 0.12];
  for (const lean of leans) {
    for (const dx of dxs) {
      const P = o.seat.clone().add(new THREE.Vector3(dx, 0, 0));
      P.sub(hipC.clone().applyMatrix4(rot));
      const tl = grips ? [toLocal(grips[0], P), toLocal(grips[1], P)] : null;
      const fl = pegs ? [toLocal(pegs[0], P), toLocal(pegs[1], P)] : null;
      const pick = (list, side) => (list[0].x * side >= list[1].x * side ? list[0] : list[1]);
      let err = 0;
      const arms = [];
      for (const side of [1, -1]) {
        const t = tl ? pick(tl, side) : null;
        const sol = solveArm(rig, side, lean, t || new THREE.Vector3(side * rig.handX, rig.handY, 0.2));
        arms.push(sol);
        err += sol.err;
      }
      const legs = [];
      for (const side of [1, -1]) {
        const t = fl ? pick(fl, side) : null;
        const sol = solveLeg(rig, side, t || new THREE.Vector3(side * rig.footX, rig.footY, 0));
        legs.push(sol);
        err += sol.err * (o.weightFeet || 1.5);
      }
      if (!best || err < best.err) best = { err, lean, P, arms, legs };
    }
  }

  const { lean, P, arms, legs } = best;
  const armL = arms[0], armR = arms[1];
  const legL = legs[0], legR = legs[1];

  // Zwischenziele fuer die Deformation
  const torsoGate = (y) => smooth((y - (rig.hipY - 0.06 * rig.H)) / (0.10 * rig.H));
  const armGate = (y) => smooth((y - (rig.shoulderY - 0.16 * rig.H)) / (0.10 * rig.H));

  const hipV = new THREE.Vector3(0, rig.hipY, rig.zc);

  for (const { g } of parts) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      _p.set(x, y, z);
      const ax = Math.abs(x);
      const side = x >= 0 ? 1 : -1;
      const arm = side > 0 ? armL : armR;
      const leg = side > 0 ? legL : legR;

      // 1. Oberkoerper neigen
      const wt = torsoGate(y);
      if (wt > 0.001) {
        rotateAbout(_p, hipV, AX, lean * DEG * wt);
      }

      // 2. Handgelenk einrollen: Finger legen sich um den Lenker
      const handGate = smooth((ax - (rig.handX - 0.055 * rig.H)) / (0.045 * rig.H));
      if (handGate > 0.001) {
        _c.set(side * rig.handX, rig.handY, rig.handZ);
        rotateAbout(_c, hipV, AX, lean * DEG);
        rotateAbout(_p, _c, AZ, -side * 62 * DEG * handGate);
      }

      // 3. Arme
      const gate = armGate(y);
      const wa = smooth((ax - rig.shoulderX) / (0.05 * rig.H)) * gate;
      const sh = _sh.set(side * rig.shoulderX, rig.shoulderY, 0);
      rotateAbout(sh, hipV, AX, lean * DEG);
      if (wa > 0.001) {
        _c.copy(_p);
        rotateAbout(_p, sh, AZ, -side * arm.a1 * DEG);
        _c.lerp(_p, wa);
        _p.copy(_c);
        rotateAbout(_p, sh, AX, -arm.a2 * DEG * wa);
      }
      const we = smooth((ax - rig.elbowX) / (0.05 * rig.H)) * gate;
      if (we > 0.001) {
        const el = _el.set(side * rig.elbowX, rig.shoulderY, 0);
        rotateAbout(el, hipV, AX, lean * DEG);
        rotateAbout(el, sh, AZ, -side * arm.a1 * DEG);
        rotateAbout(el, sh, AX, -arm.a2 * DEG);
        rotateAbout(_p, el, AY, -side * arm.a3 * DEG * we);
      }

      // 4. Beine
      const lg = smooth((rig.hipY + 0.03 * rig.H - y) / (0.05 * rig.H));
      if (lg > 0.001 && ax < 0.22 * rig.H) {
        const hp = _kn.set(side * rig.hipX, rig.hipY, 0);
        rotateAbout(_p, hp, AX, -leg.hip * DEG * lg);
        rotateAbout(_p, hp, AZ, side * leg.splay * DEG * lg);
        const kn = _sh.set(side * rig.hipX, rig.kneeY, 0);
        rotateAbout(kn, hp, AX, -leg.hip * DEG);
        rotateAbout(kn, hp, AZ, side * leg.splay * DEG);
        const ws = smooth((rig.kneeY - y) / (0.06 * rig.H));
        if (ws > 0.001) rotateAbout(_p, kn, AX, leg.knee * DEG * ws);
      }

      // 5. zurueck in den Bike-Raum
      _c.copy(_p).applyMatrix4(rot).add(P);
      pos.setXYZ(i, _c.x, _c.y, _c.z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }

  const out = new THREE.Group();
  for (const { g, mat } of parts) {
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  out.userData.pose = { lean, seat: P, arms, legs, rig };
  return out;
}
