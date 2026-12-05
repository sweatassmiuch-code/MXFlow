import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Strecken-Deko wie auf einer echten MX-Bahn: Startanlage, Zielbogen,
// Werbeboegen, Kurven-Chevrons, Fahnen, Zuschauer und Schlammpfuetzen.
// Prozedural, in wenigen Zeichenaufrufen - ohne Einfluss auf das Hoehenfeld.

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function bannerTex(text, bg, fg) {
  return canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    for (let i = -h; i < w; i += 68) {
      g.beginPath();
      g.moveTo(i, 0); g.lineTo(i + 26, 0); g.lineTo(i + 26 - h, h); g.lineTo(i - h, h);
      g.closePath(); g.fill();
    }
    g.fillStyle = fg;
    g.font = 'bold 128px ui-sans-serif, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h * 0.55);
  });
}

function checkerTex(text) {
  return canvasTex(1024, 256, (g, w, h) => {
    const s = 32;
    for (let y = 0; y < h; y += s) {
      for (let x = 0; x < w; x += s) {
        g.fillStyle = ((x / s + y / s) % 2) ? '#15171b' : '#f1f0ea';
        g.fillRect(x, y, s, s);
      }
    }
    g.fillStyle = 'rgba(10,12,16,0.72)';
    g.fillRect(0, h * 0.3, w, h * 0.42);
    g.fillStyle = '#ffffff';
    g.font = 'bold 96px ui-sans-serif, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h * 0.52);
  });
}

function chevronTex() {
  return canvasTex(384, 192, (g, w, h) => {
    g.fillStyle = '#1b1c1f';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f0c31c';
    g.lineWidth = 26;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const x = w * 0.30 + k * w * 0.19;
      g.beginPath();
      g.moveTo(x - 30, h * 0.24);
      g.lineTo(x + 26, h * 0.5);
      g.lineTo(x - 30, h * 0.76);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.65)';
    g.lineWidth = 6;
    g.strokeRect(4, 4, w - 8, h - 8);
  });
}

export function buildProps(scene, api) {
  const { groundHeight, sampleAt, trackInfo, insideLoop, TRACK_HALF } = api;
  const L = api.LOOP_LENGTH;
  const rnd = seeded(0x51f3ab);
  const steel = [];       // Pfosten, Masten, Traeger
  const boards = [];      // Chevron-Tafeln
  const flags = [];       // Fahnenblaetter
  const lights = [];      // Startlampen

  // Lokales X = quer zur Strecke, lokales Z = gegen die Fahrtrichtung.
  const basis = (yaw) => Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
  const side = (s, lat) => ({
    x: s.x - Math.sin(s.yaw) * lat,
    z: s.z + Math.cos(s.yaw) * lat,
  });

  const add = (list, geo, x, y, z, rotY) => {
    if (rotY) geo.rotateY(rotY);
    geo.translate(x, y, z);
    list.push(geo);
  };
  // Banner von beiden Seiten lesbar: zwei Flaechen Ruecken an Ruecken. Eine
  // einzelne doppelseitige Flaeche zeigt auf der Rueckseite Spiegelschrift.
  const banner = (w, h, mat, x, y, z, rotY) => {
    for (const flip of [0, Math.PI]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = rotY + flip;
      scene.add(mesh);
    }
  };
  const mast = (r1, r2, h, seg) => new THREE.CylinderGeometry(r1, r2, h, seg || 8).translate(0, h / 2, 0);

  // ------------------------------------------------------------ Startanlage
  // Tuerme, Querbalken mit Werbeflaeche und die Lichtanlage (fuenf rote Lampen).
  const gate = sampleAt(0);
  const gb = basis(gate.yaw);
  const gNorm = { x: Math.sin(gb), z: Math.cos(gb) };
  const gCenter = side(gate, 0);
  const gGround = groundHeight(gCenter.x, gCenter.z);
  const towerLat = TRACK_HALF + 3.1;
  for (const sgn of [-1, 1]) {
    const p = side(gate, sgn * towerLat);
    add(steel, mast(0.22, 0.3, 6.3, 8), p.x, groundHeight(p.x, p.z) - 0.15, p.z, 0);
    add(steel, new THREE.BoxGeometry(0.85, 0.18, 0.85), p.x, groundHeight(p.x, p.z) + 0.1, p.z, gb);
  }
  add(steel, new THREE.BoxGeometry(towerLat * 2 + 0.5, 0.42, 0.55), gCenter.x, gGround + 6.0, gCenter.z, gb);
  add(steel, new THREE.BoxGeometry(3.9, 0.36, 0.12),
    gCenter.x + gNorm.x * 0.34, gGround + 5.58, gCenter.z + gNorm.z * 0.34, gb);
  for (let i = 0; i < 5; i++) {
    const lx = -1.44 + i * 0.72;
    const sph = new THREE.SphereGeometry(0.11, 8, 6);
    const ox = Math.cos(gb) * lx, oz = -Math.sin(gb) * lx;
    add(lights, sph, gCenter.x + ox + gNorm.x * 0.44, gGround + 5.58,
      gCenter.z + oz + gNorm.z * 0.44, 0);
  }

  // ------------------------------------------------------------ Zielbogen
  const fin = sampleAt(0.5);
  const finLat = TRACK_HALF + 1.5;
  for (const sgn of [-1, 1]) {
    const p = side(fin, sgn * finLat);
    add(steel, mast(0.12, 0.16, 5.0, 7), p.x, groundHeight(p.x, p.z) - 0.1, p.z, 0);
  }
  // Das karierte Zielbanner haengt als eigene Flaeche zwischen den Pfosten.

  // ------------------------------------------------------------ Werbeboegen
  const arches = [
    { f: 0.18, text: 'RIDE HARD', bg: '#1f4f8f' },
    { f: 0.78, text: 'FULL THROTTLE', bg: '#b8860b' },
  ];
  for (const a of arches) {
    const s = sampleAt(a.f);
    const rot = basis(s.yaw);
    const c = side(s, 0);
    const gy = groundHeight(c.x, c.z);
    const lat = TRACK_HALF + 1.2;
    for (const sgn of [-1, 1]) {
      const p = side(s, sgn * lat);
      add(steel, mast(0.09, 0.12, 4.4, 6), p.x, groundHeight(p.x, p.z) - 0.1, p.z, 0);
    }
    const tex = bannerTex(a.text, a.bg, '#ffffff');
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    banner(lat * 2, 0.95, mat, c.x, gy + 4.0, c.z, rot);
  }

  // Kurven-Chevrons: gelb-schwarze Richtungstafeln am Kurvenaussenrand.
  const corners = [];
  const seen = [];
  for (let sM = 0; sM < L; sM += 2) {
    const p = sampleAt(sM / L);
    const c = Math.abs(trackInfo(p.x, p.z).curv);
    corners.push({ sM, c, p });
  }
  corners.sort((a, b) => b.c - a.c);
  const chev = [];
  for (const c of corners) {
    if (c.c < 0.022) continue;
    let ok = true;
    for (const sM of seen) {
      const d = Math.abs(sM - c.sM);
      if (Math.min(d, L - d) < 42) { ok = false; break; }
    }
    if (!ok) continue;
    seen.push(c.sM);
    chev.push(c);
    if (chev.length >= 6) break;
  }
  const chevTex = chevronTex();
  for (const c of chev) {
    const s = c.p;
    const rot = basis(s.yaw);
    const curv = trackInfo(s.x, s.z).curv;
    const out = -Math.sign(curv);
    const p = side(s, out * (TRACK_HALF + 1.4));
    const gy = groundHeight(p.x, p.z);
    for (const sgn of [-1, 1]) {
      const q = side(s, out * (TRACK_HALF + 1.4) + sgn * 0.52);
      add(steel, mast(0.045, 0.055, 1.15, 5), q.x, groundHeight(q.x, q.z) - 0.05, q.z, 0);
    }
    const board = new THREE.PlaneGeometry(1.45, 0.78);
    // Der Pfeil zeigt im Bild nach rechts. Rechtskurven (curv > 0) passen
    // direkt, Linkskurven brauchen das gespiegelte Bild.
    if (curv < 0) {
      const uv = board.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    }
    add(boards, board, p.x, gy + 0.92, p.z, rot);
  }

  // ------------------------------------------------------------ Fahnen
  const flagCols = [0xc8371f, 0xd8c33a, 0xe8e4d8];
  for (let sM = 0; sM < L; sM += 55) {
    const s = sampleAt(sM / L);
    for (const sgn of [-1, 1]) {
      const p = side(s, sgn * (TRACK_HALF + 1.75));
      const gy = groundHeight(p.x, p.z);
      add(steel, mast(0.032, 0.045, 2.7, 5), p.x, gy - 0.05, p.z, 0);
      flags.push({
        x: p.x, y: gy + 2.35, z: p.z,
        rot: basis(s.yaw) + (sgn > 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.5,
        c: flagCols[Math.floor(rnd() * 3)],
      });
    }
  }
  const flagGeo = new THREE.PlaneGeometry(0.95, 0.58).translate(0.5, 0, 0);
  const flagMesh = new THREE.InstancedMesh(flagGeo,
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), Math.max(1, flags.length));
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const v4 = new THREE.Vector3();
  const s4 = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0);
  flags.forEach((f, i) => {
    q4.setFromAxisAngle(yAxis, f.rot);
    v4.set(f.x, f.y, f.z);
    m4.compose(v4, q4, s4);
    flagMesh.setMatrixAt(i, m4);
    flagMesh.setColorAt(i, col.setHex(f.c));
  });
  flagMesh.count = flags.length;
  flagMesh.instanceMatrix.needsUpdate = true;
  if (flagMesh.instanceColor) flagMesh.instanceColor.needsUpdate = true;
  flagMesh.castShadow = false;
  scene.add(flagMesh);

  // ------------------------------------------------------------ Zuschauer
  // Nur auf der Aussenseite der Startgeraden, hinter einem niedrigen Zaun.
  const outside = insideLoop(side(gate, 4).x, side(gate, 4).z) ? -1 : 1;
  const fenceLat = TRACK_HALF + 2.0;
  const fencePosts = [];
  for (let sM = -42; sM <= 42; sM += 3) {
    const s = sampleAt(sM / L);
    const p = side(s, outside * fenceLat);
    const gy = groundHeight(p.x, p.z);
    add(steel, mast(0.05, 0.06, 1.05, 5), p.x, gy - 0.05, p.z, 0);
    fencePosts.push({ p, gy });
  }
  for (let i = 0; i < fencePosts.length - 1; i++) {
    const a = fencePosts[i], b = fencePosts[i + 1];
    const dx = b.p.x - a.p.x, dz = b.p.z - a.p.z;
    const len = Math.hypot(dx, dz);
    if (len > 6) continue;
    const rot = -Math.atan2(dz, dx);
    for (const h of [0.55, 0.95]) {
      const rail = new THREE.BoxGeometry(len, 0.045, 0.045);
      rail.rotateY(rot);
      rail.translate((a.p.x + b.p.x) / 2, (a.gy + b.gy) / 2 + h, (a.p.z + b.p.z) / 2);
      steel.push(rail);
    }
  }
  const CROWD = 90;
  const bodyGeo = new THREE.CapsuleGeometry(0.16, 0.36, 3, 6).translate(0, 0.42, 0);
  const headGeo = new THREE.SphereGeometry(0.125, 6, 5).translate(0, 0.92, 0);
  const bodyMesh = new THREE.InstancedMesh(bodyGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.85 }), CROWD);
  const headMesh = new THREE.InstancedMesh(headGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.7 }), CROWD);
  const jacket = [0xb03a2a, 0x274b6d, 0x3d3f44, 0x9c8c5a, 0x5c6b46, 0xcfc9bb, 0x7a2f4d];
  const skin = [0xd8b08a, 0xb98a63, 0x8d6244, 0xe0c0a0];
  for (let i = 0; i < CROWD; i++) {
    // nicht direkt an die Starttuerme stellen (die stehen bei s = 0)
    let sM = 0;
    do { sM = -40 + rnd() * 80; } while (Math.abs(sM) < 6);
    const s = sampleAt(sM / L);
    const lat = outside * (fenceLat + 0.75 + rnd() * 3.2);
    const p = side(s, lat);
    const scale = 0.88 + rnd() * 0.3;
    v4.set(p.x, groundHeight(p.x, p.z), p.z);
    q4.setFromAxisAngle(yAxis, basis(s.yaw) + Math.PI + (rnd() - 0.5) * 0.6);
    s4.set(scale, scale, scale);
    m4.compose(v4, q4, s4);
    bodyMesh.setMatrixAt(i, m4);
    headMesh.setMatrixAt(i, m4);
    bodyMesh.setColorAt(i, col.setHex(jacket[Math.floor(rnd() * jacket.length)]));
    headMesh.setColorAt(i, col.setHex(skin[Math.floor(rnd() * skin.length)]));
  }
  s4.set(1, 1, 1);
  bodyMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
  bodyMesh.castShadow = false;
  bodyMesh.receiveShadow = true;
  headMesh.castShadow = false;
  scene.add(bodyMesh);
  scene.add(headMesh);

  // ------------------------------------------------------------ Pfuetzen
  // In der Sandpassage steht Wasser in den Senken: flache, dunkel glaenzende
  // Flecken ueber der Fahrspur (nur Optik, die Physik kennt nur groundHeight).
  let sandA = -1, sandB = -1;
  if (typeof api.surfaceAt === 'function') {
    for (let i = 0; i < 240; i++) {
      const f = i / 240;
      if (api.surfaceAt(f) === 'sand') {
        if (sandA < 0) sandA = f;
        sandB = f;
      }
    }
  }
  if (sandA < 0) { sandA = 0.82; sandB = 0.90; }
  const puddles = [];
  const lats = [-2.4, 2.1, 0.2, -1.2];
  for (let i = 0; i < 4; i++) {
    const f = sandA + (sandB - sandA) * (0.18 + i * 0.22);
    const s = sampleAt(f);
    const p = side(s, lats[i]);
    const g = new THREE.CircleGeometry(1.5 + rnd() * 1.1, 14);
    g.scale(1, 0.62, 1);
    g.rotateX(-Math.PI / 2);
    g.rotateY(s.yaw + rnd() * 0.5);
    g.translate(p.x, 0, p.z);
    // der Fleck folgt dem Boden, sonst schwebt er ueber der Kuppe
    const pp = g.attributes.position;
    for (let k = 0; k < pp.count; k++) pp.setY(k, groundHeight(pp.getX(k), pp.getZ(k)) + 0.15);
    puddles.push(g);
  }

  // ------------------------------------------------------------ Materialien
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x6c7178, roughness: 0.55, metalness: 0.55 });
  if (boards.length) {
    const boardMat = new THREE.MeshStandardMaterial({ map: chevTex, side: THREE.DoubleSide, roughness: 0.8 });
    const boardMesh = new THREE.Mesh(mergeGeometries(boards), boardMat);
    boardMesh.castShadow = false; // Bannerflaechen wuerden einen harten Schattenfleck auf die Strecke legen
    scene.add(boardMesh);
  }

  const steelMesh = new THREE.Mesh(mergeGeometries(steel), steelMat);
  steelMesh.castShadow = false; // grosse Sammel-Meshes werfen sonst harte Schattenflecken
  steelMesh.receiveShadow = true;
  scene.add(steelMesh);

  const lightMesh = new THREE.Mesh(mergeGeometries(lights), new THREE.MeshStandardMaterial({
    color: 0x3a0603, emissive: 0xff2a18, emissiveIntensity: 2.4, roughness: 0.4,
  }));
  scene.add(lightMesh);

  {
    const s = sampleAt(0.5);
    const c = side(s, 0);
    const finMat = new THREE.MeshStandardMaterial({ map: checkerTex('FINISH'), roughness: 0.85 });
    banner(TRACK_HALF * 2 + 3.0, 1.25, finMat, c.x, groundHeight(c.x, c.z) + 4.35, c.z, basis(s.yaw));
  }

  const startMat = new THREE.MeshStandardMaterial({
    map: bannerTex('MXFLOW', '#101216', '#ff4a2e'), roughness: 0.8,
  });
  banner(6.8, 0.8, startMat, gCenter.x + gNorm.x * 0.3, gGround + 6.0, gCenter.z + gNorm.z * 0.3, gb);

  const puddleMesh = new THREE.Mesh(mergeGeometries(puddles), new THREE.MeshStandardMaterial({
    color: 0x24211c, roughness: 0.12, metalness: 0.4,
    polygonOffset: true, polygonOffsetFactor: -20, polygonOffsetUnits: -20,
  }));
  puddleMesh.receiveShadow = true;
  scene.add(puddleMesh);

  return { corners: chev.length, spectators: CROWD };
}
