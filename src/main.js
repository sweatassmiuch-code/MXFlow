import * as THREE from 'three';
import { FINISH_X, TRACK_HALF, centerZ, groundHeight, groundNormal, buildTrack } from './track.js';
import { buildBike, loadBikeGLB } from './bike.js';
import { buildRider } from './rider.js';

// ---------------------------------------------------------------- Tuning
const G = 26;                 // Schwerkraft (etwas mehr als real, spielt sich besser)
const MAX_SPEED = 36;
const STEP = 1 / 120;
const START_X = -20;
const BIKE_GLB = 'assets/bike.glb';
const GLB_YAW = 0;
const SHOW_RIDER = true;
const RIDER_X = 0;            // Fahrer nach vorne/hinten schieben
const RIDER_Y = 0;            // Fahrer anheben/absenken
const CHARGE_TIME = 0.55;     // Sekunden bis der Sprung voll aufgeladen ist
const JUMP_MIN = 6.4;
const JUMP_MAX = 15.6;
const CRASH_ANGLE = 1.15;
const TAU = Math.PI * 2;

// Federweg: so weit kann das Rad dem Boden nach unten folgen, bevor das Bike
// wirklich abhebt. Kleine Rillen und Graeben werden geschluckt, grosse Kanten
// katapultieren das Bike in die Luft.
const SUSP_TRAVEL = 0.26;

const $ = (id) => document.getElementById(id);
const ui = {
  time: $('time'), best: $('best'), speed: $('speed'), points: $('points'),
  crashes: $('crashes'), air: $('airlabel'), flash: $('flash'),
  charge: $('charge'), chargeFill: $('chargeFill'), combo: $('combo'),
  start: $('start'), finish: $('finish'),
  finishTime: $('finishTime'), finishBest: $('finishBest'),
  finishPoints: $('finishPoints'), finishNote: $('finishNote'),
};

// ---------------------------------------------------------------- Renderer
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, powerPreference: 'high-performance', stencil: false, alpha: false,
});
const baseRatio = Math.min(window.devicePixelRatio || 1, 1.6);
let renderScale = 1;
renderer.setPixelRatio(baseRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc3d8ee, 170, 820);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 2200);

// ---------------------------------------------------------------- Himmel
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(1200, 20, 12),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1d5aa8) },
      bottomColor: { value: new THREE.Color(0xdcecfa) },
    },
    vertexShader: [
      'varying float vH;',
      'void main() {',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vH = normalize(wp.xyz).y;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 topColor;',
      'uniform vec3 bottomColor;',
      'varying float vH;',
      'void main() {',
      '  float t = clamp(vH * 1.3 + 0.12, 0.0, 1.0);',
      '  gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);',
      '}',
    ].join('\n'),
  })
);
sky.frustumCulled = false;
scene.add(sky);

const hemi = new THREE.HemisphereLight(0xbdd9ff, 0x5d4a33, 0.6);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2dd, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -26;
sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26;
sun.shadow.camera.bottom = -26;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 120;
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.02;
scene.add(sun);
scene.add(sun.target);

buildTrack(scene);

// ---------------------------------------------------------------- Bike + Fahrer
const bikeRoot = new THREE.Group();   // Position + Ausrichtung auf der Strecke
const bikeTilt = new THREE.Group();   // Rollen (Schraeglage, Whip)
const pitchGroup = new THREE.Group(); // Nicken (Flips) + Gewichtsverlagerung
const spinGroup = new THREE.Group();  // Drehung um die Hochachse (360) - nur Optik
const bikeModel = new THREE.Group();  // Bike-Modell (GLB oder prozedural)
bikeRoot.add(bikeTilt);
bikeTilt.add(pitchGroup);
pitchGroup.add(spinGroup);
spinGroup.add(bikeModel);
scene.add(bikeRoot);

const parts = buildBike();
bikeModel.add(parts.root);

const rider = buildRider();
rider.root.visible = SHOW_RIDER;
spinGroup.add(rider.root);
rider.root.position.set(RIDER_X, RIDER_Y, 0);

loadBikeGLB(bikeModel, parts.root, BIKE_GLB, { yaw: GLB_YAW });

// ---------------------------------------------------------------- State
const state = {
  pos: new THREE.Vector3(START_X, 0, centerZ(START_X)),
  yaw: 0,
  flightYaw: 0,
  speed: 0,
  vy: 0,
  grounded: true,
  pitch: 0,
  pitchVel: 0,
  airT: 0,
  airYaw: 0,
  crashT: 0,
  lean: 0,
  steer: 0,
  susp: 0,
  charge: 0,
  charging: false,
  whip: 0,
  whipT: 0,
  combo: 1,
  comboT: 0,
  noInputT: 0,
  surfVy: 0,      // geglaettete Hoehenaenderung des Bodens unter dem Bike
  spinVis: 0,     // sichtbare 360-Drehung (unabhaengig von der Fahrtrichtung)
  weightPitch: 0, // Gewichtsverlagerung beim Gasgeben/Bremsen
  holdW: false,   // GAS war beim Absprung schon gedrueckt -> kein ungewollter Flip
  holdS: false,
};
state.pos.y = groundHeight(state.pos.x, state.pos.z);
const lastSafe = state.pos.clone();

const keys = Object.create(null);
const touch = { gas: false, brake: false, left: false, right: false, jump: false };

let started = false;
let finished = false;
let runTime = 0;
let points = 0;
let crashes = 0;
let pitchVis = 0;
let shake = 0;
let safeTimer = 0;
let hudTimer = 0;

function fmt(t) {
  return t.toFixed(2).replace('.', ',') + ' s';
}

function readBest() {
  try {
    const raw = localStorage.getItem('mxflow.best');
    if (raw === null) return null;
    const v = parseFloat(raw);
    return isFinite(v) ? v : null;
  } catch (e) {
    return null;
  }
}
let bestCache = readBest();
function bestTime() { return bestCache; }

function flash(text) {
  if (!ui.flash) return;
  const el = document.createElement('div');
  el.className = 'flashmsg';
  el.textContent = text;
  ui.flash.appendChild(el);
  window.setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1600);
}

function startRun() {
  if (started || finished) return;
  started = true;
  if (ui.start) ui.start.classList.remove('show');
}

function finishRun() {
  if (finished) return;
  finished = true;
  state.charging = false;
  state.charge = 0;
  const prev = bestCache;
  let note = 'Durchgefahren \u2014 sauber! Punkte: ' + points;
  if (prev === null || runTime < prev) {
    bestCache = runTime;
    try { localStorage.setItem('mxflow.best', String(runTime)); } catch (e) { /* ignore */ }
    note = 'Neue Bestzeit! ' + (prev === null ? '' : '(' + fmt(prev) + ' unterboten)');
  }
  if (ui.finishTime) ui.finishTime.textContent = fmt(runTime);
  if (ui.finishBest) ui.finishBest.textContent = fmt(bestTime());
  if (ui.finishPoints) ui.finishPoints.textContent = String(points);
  if (ui.finishNote) ui.finishNote.textContent = note;
  if (ui.finish) ui.finish.classList.add('show');
  state.speed = 0;
}

function crash(reason) {
  if (state.crashT > 0) return;
  state.crashT = 1.2;
  crashes++;
  state.combo = 1;
  state.comboT = 0;
  state.charging = false;
  state.charge = 0;
  flash(reason);
  state.speed *= 0.2;
  shake = 0.5;
}

function respawn() {
  state.pos.copy(lastSafe);
  state.pos.y = groundHeight(state.pos.x, state.pos.z);
  state.speed = 0;
  state.vy = 0;
  state.pitch = 0;
  state.pitchVel = 0;
  state.grounded = true;
  state.crashT = 0;
  state.lean = 0;
  state.whip = 0;
  state.whipT = 0;
  state.airYaw = 0;
  state.airT = 0;
  state.charge = 0;
  state.charging = false;
  state.yaw = state.flightYaw;
  pitchVis = 0;
}

function reset() {
  started = false;
  finished = false;
  runTime = 0;
  points = 0;
  crashes = 0;
  shake = 0;
  pitchVis = 0;
  state.pos.set(START_X, 0, centerZ(START_X));
  state.pos.y = groundHeight(START_X, centerZ(START_X));
  state.yaw = 0;
  state.flightYaw = 0;
  state.speed = 0;
  state.vy = 0;
  state.grounded = true;
  state.pitch = 0;
  state.pitchVel = 0;
  state.airT = 0;
  state.airYaw = 0;
  state.crashT = 0;
  state.lean = 0;
  state.steer = 0;
  state.susp = 0;
  state.charge = 0;
  state.charging = false;
  state.whip = 0;
  state.whipT = 0;
  state.combo = 1;
  state.comboT = 0;
  state.noInputT = 0;
  state.surfVy = 0;
  state.spinVis = 0;
  state.weightPitch = 0;
  lastSafe.copy(state.pos);
  if (ui.start) ui.start.classList.remove('show');
  if (ui.finish) ui.finish.classList.remove('show');
  updateCamera(0.016, true);
}

const _fwd = new THREE.Vector3();

function readInput() {
  const gas = !!(keys['KeyW'] || keys['ArrowUp'] || touch.gas);
  const brake = !!(keys['KeyS'] || keys['ArrowDown'] || touch.brake);
  const right = !!(keys['KeyD'] || keys['ArrowRight'] || touch.right);
  const left = !!(keys['KeyA'] || keys['ArrowLeft'] || touch.left);
  const jump = !!(keys['Space'] || touch.jump);
  return {
    gas, brake, jump,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    any: gas || brake || right || left || jump,
  };
}

function takeOff(power) {
  state.grounded = false;
  state.holdW = !!(keys['KeyW'] || keys['ArrowUp'] || touch.gas);
  state.holdS = !!(keys['KeyS'] || keys['ArrowDown'] || touch.brake);
  state.vy = power + Math.max(0, state.vy) * 0.5;
  state.pos.y += 0.01;
  state.flightYaw = state.yaw;
  state.airT = 0;
  state.airYaw = 0;
  state.pitchVel = 0.9;
  state.whip = 0;
  state.whipT = 0;
  state.noInputT = 0;
  state.susp = 1;
}

function land(h, impact) {
  const residual = state.pitch - Math.round(state.pitch / TAU) * TAU;
  const flips = Math.round(Math.abs(state.pitch) / TAU);
  const spins = Math.round(Math.abs(state.airYaw) / TAU);
  const airT = state.airT;

  state.pos.y = h;
  state.grounded = true;
  state.yaw = state.flightYaw;
  state.susp = Math.min(1, 0.35 + impact * 0.05);
  shake = Math.min(0.45, impact * 0.022);

  if (Math.abs(residual) > CRASH_ANGLE) {
    state.pitch = 0;
    state.pitchVel = 0;
    state.airT = 0;
    state.whip = 0;
    state.whipT = 0;
    pitchVis = residual;
    crash('Sturz \u2014 schlecht gelandet');
    return;
  }

  let gained = 0;
  const names = [];
  if (airT > 0.45) gained += 80 + Math.round(airT * 200);
  if (flips > 0) { gained += 600 * flips; names.push((flips > 1 ? flips + 'x ' : '') + 'FLIP'); }
  if (spins > 0) { gained += 450 * spins; names.push((spins > 1 ? spins + 'x ' : '') + '360'); }
  if (state.whipT > 0.18) { gained += 220; names.push('WHIP'); }
  if (gained > 0 && airT > 0.45 && Math.abs(residual) < 0.3) {
    gained = Math.round(gained * 1.35);
    names.push('CLEAN');
  }

  if (gained > 0) {
    const mult = state.combo;
    const total = Math.round(gained * mult);
    points += total;
    state.combo = Math.min(5, state.combo + 0.5);
    state.comboT = 3.5;
    flash(names.join(' + ') + '  +' + total + (mult > 1.001 ? '  x' + mult.toFixed(1) : ''));
  }
  state.pitch = 0;
  state.pitchVel = 0;
  pitchVis = residual;
  state.airT = 0;
  state.airYaw = 0;
  state.whip = 0;
  state.whipT = 0;
  state.speed *= 0.97;
}

function physics(dt) {
  const inp = readInput();
  if (inp.any) startRun();

  if (state.crashT > 0) {
    state.crashT -= dt;
    _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));
    state.speed *= Math.max(0, 1 - 3.2 * dt);
    state.pos.x += _fwd.x * state.speed * dt;
    state.pos.z += _fwd.z * state.speed * dt;
    state.vy -= G * dt;
    state.pos.y += state.vy * dt;
    const hc = groundHeight(state.pos.x, state.pos.z);
    if (state.pos.y < hc) { state.pos.y = hc; state.vy = 0; }
    if (state.crashT <= 0) respawn();
    return;
  }

  if (state.comboT > 0) {
    state.comboT -= dt;
    if (state.comboT <= 0) state.combo = 1;
  }

  // ---- Sprung aufladen: Leertaste halten, loslassen springt
  if (state.grounded) {
    if (inp.jump && !state.charging) {
      state.charging = true;
      state.charge = 0;
    } else if (inp.jump) {
      state.charge = Math.min(1, state.charge + dt / CHARGE_TIME);
    } else if (state.charging) {
      const power = JUMP_MIN + state.charge * (JUMP_MAX - JUMP_MIN);
      state.charging = false;
      state.charge = 0;
      takeOff(power);
      return;
    }
  } else if (state.charging) {
    state.charging = false;
    state.charge = 0;
  }

  const onTrack = Math.abs(state.pos.z - centerZ(state.pos.x)) < TRACK_HALF + 1.0;
  const prevY = state.pos.y;

  if (state.grounded) {
    // ---------------------------------------------------------- am Boden
    const maxSpd = MAX_SPEED * (onTrack ? 1 : 0.62);
    let a = 0;
    if (inp.gas) a += onTrack ? 17 : 8;
    if (inp.brake) a -= onTrack ? 24 : 16;
    state.speed += a * dt;

    const resist = state.speed * Math.abs(state.speed) * 0.0016 + Math.sign(state.speed) * 0.8;
    state.speed -= resist * dt * (inp.gas || inp.brake ? 0.35 : 1);

    if (state.speed > maxSpd) state.speed += (maxSpd - state.speed) * Math.min(1, 3 * dt);
    if (state.speed < -7) state.speed = -7;
    if (Math.abs(state.speed) < 0.35 && !inp.gas && !inp.brake) state.speed = 0;

    const spd = Math.abs(state.speed);
    const agility = (2.8 - 1.9 * Math.min(1, spd / MAX_SPEED)) * Math.min(1, 0.4 + spd / 6);
    if (spd > 0.3) state.yaw += inp.steer * agility * Math.sign(state.speed) * dt;
    state.steer += (inp.steer - state.steer) * Math.min(1, 10 * dt);

    _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));
    state.flightYaw = state.yaw;
    state.pos.x += _fwd.x * state.speed * dt;
    state.pos.z += _fwd.z * state.speed * dt;

    safeTimer += dt;
    if (safeTimer > 0.35 && onTrack && Math.abs(state.speed) > 3) {
      safeTimer = 0;
      lastSafe.copy(state.pos);
    }
    state.weightPitch += ((-(inp.gas ? 1 : 0) + (inp.brake ? 1 : 0)) * 0.05 - state.weightPitch) * (1 - Math.exp(-6 * dt));
  } else {
    // ---------------------------------------------------------- in der Luft
    // Fahrtrichtung bleibt stehen: die Kamera schaut weiter nach vorne,
    // gedreht wird nur das Bike (360 / Whip).
    state.airYaw += inp.steer * 3.2 * dt;

    // Gas/Bremse loesen und neu druecken = Flip. Wer beim Absprung schon Gas
    // haelt, macht keinen ungewollten Backflip.
    const gasDown = !!(keys['KeyW'] || keys['ArrowUp'] || touch.gas);
    const brakeDown = !!(keys['KeyS'] || keys['ArrowDown'] || touch.brake);
    const pitchIn = ((gasDown && !state.holdW) ? 1 : 0) - ((brakeDown && !state.holdS) ? 1 : 0);
    if (pitchIn !== 0) state.noInputT = 0; else state.noInputT += dt;

    state.pitchVel += pitchIn * 12 * dt;
    state.pitchVel *= Math.max(0, 1 - 1.6 * dt);
    state.pitchVel = Math.max(-7, Math.min(7, state.pitchVel));
    state.pitch += state.pitchVel * dt;

    if (state.noInputT > 0.35) {
      const target = Math.round(state.pitch / TAU) * TAU;
      state.pitch += (target - state.pitch) * Math.min(1, 2.2 * dt);
      state.pitchVel *= Math.max(0, 1 - 3 * dt);
    }

    const whipTarget = inp.steer * 0.9;
    state.whip += (whipTarget - state.whip) * (1 - Math.exp(-7 * dt));
    if (Math.abs(state.whip) > 0.55) state.whipT += dt;
    else state.whipT = 0;

    _fwd.set(Math.cos(state.flightYaw), 0, Math.sin(state.flightYaw));
    state.pos.x += _fwd.x * state.speed * dt;
    state.pos.z += _fwd.z * state.speed * dt;

    state.weightPitch += (0 - state.weightPitch) * (1 - Math.exp(-6 * dt));
  }

  // ---------------------------------------------------------- Vertikal
  // Immer freie Bahn mit Schwerkraft; der Boden faengt nur ab, was das
  // Fahrwerk noch erreicht. Dadurch echte Flugphasen ueber Kanten und Graeben
  // statt Hoch-und-Runter-Kleben.
  state.vy -= G * dt;
  state.pos.y += state.vy * dt;

  const h = groundHeight(state.pos.x, state.pos.z);
  const surfVy = (h - prevY) / dt;
  state.surfVy += (surfVy - state.surfVy) * (1 - Math.exp(-18 * dt));

  const gap = state.pos.y - h;
  const reachable = gap <= SUSP_TRAVEL && state.vy <= 2.2;

  if (gap <= 0 || (state.grounded && reachable)) {
    const impact = -state.vy;
    const wasAir = !state.grounded;

    state.pos.y = h;
    state.grounded = true;
    // Rampe hoch: das Rad schiebt nach oben. Am Absprung nimmt das Bike diese
    // Geschwindigkeit mit - so entstehen echte Spruenge.
    state.vy = Math.max(0, Math.min(state.surfVy, 22));

    if (wasAir) land(h, impact);

    const absorb = Math.max(0, state.surfVy - state.vy);
    state.susp = Math.min(1, state.susp * 0.92 + impact * 0.03 + absorb * 0.02);
  } else {
    if (state.grounded) {
      state.grounded = false;
      state.airT = 0;
      state.airYaw = 0;
      state.whip = 0;
      state.whipT = 0;
      state.pitchVel = 0;
      state.holdW = !!(keys['KeyW'] || keys['ArrowUp'] || touch.gas);
      state.holdS = !!(keys['KeyS'] || keys['ArrowDown'] || touch.brake);
    }
    state.airT += dt;
  }

  if (state.pos.x < -55) {
    state.pos.x = -55;
    state.speed = Math.max(0, state.speed);
  }
  if (started && !finished && state.pos.x >= FINISH_X) finishRun();
}

const _n = new THREE.Vector3();
const _smoothN = new THREE.Vector3(0, 1, 0);
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _m = new THREE.Matrix4();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function updateBikeVisual(dt) {
  const ground = groundHeight(state.pos.x, state.pos.z);
  bikeRoot.position.set(state.pos.x, Math.max(state.pos.y, ground), state.pos.z);

  groundNormal(state.pos.x, state.pos.z, _n);
  const nk = 1 - Math.exp(-(state.grounded ? 9 : 3) * dt);
  _smoothN.lerp(state.grounded ? _n : WORLD_UP, nk).normalize();

  _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));
  _fwd.addScaledVector(_smoothN, -_fwd.dot(_smoothN)).normalize();
  _right.crossVectors(_fwd, _smoothN).normalize();
  _up.crossVectors(_right, _fwd).normalize();
  _m.makeBasis(_fwd, _up, _right);
  bikeRoot.quaternion.setFromRotationMatrix(_m);

  const targetLean = state.grounded
    ? state.steer * 0.30 * Math.min(1, Math.abs(state.speed) / 16)
    : 0;
  state.lean += (targetLean - state.lean) * (1 - Math.exp(-9 * dt));

  const targetPitch = state.grounded ? 0 : state.pitch;
  const k = 1 - Math.exp(-(state.grounded ? 18 : 60) * dt);
  pitchVis += (targetPitch - pitchVis) * k;

  let roll = state.lean + state.whip;
  if (state.crashT > 0) roll += Math.min(1, (1.2 - state.crashT) / 0.3) * 1.1;
  bikeTilt.rotation.x = roll;
  pitchGroup.rotation.z = pitchVis + state.weightPitch;

  // 360 dreht nur das Bike, nicht die Fahrtrichtung/Kamera.
  const spinTarget = state.grounded ? 0 : state.airYaw;
  state.spinVis += (spinTarget - state.spinVis) * (1 - Math.exp(-(state.grounded ? 14 : 40) * dt));
  spinGroup.rotation.y = state.spinVis;

  state.susp *= Math.exp(-6 * dt);
  // Federung: einsinken beim Landen und beim Aufladen des Sprungs
  const squat = state.charging ? state.charge * 0.10 : 0;
  spinGroup.position.y = -state.susp * 0.16 - squat;

  const spin = (state.speed * dt) / 0.36;
  parts.frontWheel.rotation.z -= spin;
  parts.rearWheel.rotation.z -= spin;
  parts.steer.rotation.y = -state.steer * 0.15;

  // Fahrerhaltung: beim Aufladen ducken, in der Luft leicht aufrichten.
  const crouch = state.grounded ? state.charge : 0;
  rider.root.position.set(RIDER_X, RIDER_Y + (state.grounded ? -crouch * 0.07 : 0.02), 0);
  rider.root.rotation.z = -crouch * 0.18 - Math.min(0.14, Math.abs(state.speed) * 0.0022);
  rider.root.rotation.y = -state.steer * 0.06;
}

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function updateCamera(dt, snap) {
  const spd = Math.abs(state.speed);
  _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));

  const dist = 5.3 + Math.min(2.4, spd * 0.06);
  const height = 2.15 + (state.grounded ? 0 : 0.35);

  _camTarget.copy(state.pos).addScaledVector(_fwd, -dist);
  _camTarget.y = state.pos.y + height;
  const minY = groundHeight(_camTarget.x, _camTarget.z) + 1.5;
  if (_camTarget.y < minY) _camTarget.y = minY;

  _lookTarget.copy(state.pos).addScaledVector(_fwd, 4.6);
  _lookTarget.y = state.pos.y + 1.15;

  if (snap) {
    camPos.copy(_camTarget);
    camLook.copy(_lookTarget);
  } else {
    camPos.lerp(_camTarget, 1 - Math.exp(-10 * dt));
    camLook.lerp(_lookTarget, 1 - Math.exp(-14 * dt));
  }

  camera.position.copy(camPos);
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-9 * dt);
  }
  camera.lookAt(camLook);
  camera.rotation.z += state.lean * 0.05;

  const targetFov = 60 + Math.min(16, spd * 0.42);
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-5 * dt));
  camera.updateProjectionMatrix();

  sky.position.copy(camera.position);
}

function updateSun() {
  sun.position.set(state.pos.x + 30, state.pos.y + 46, state.pos.z + 20);
  sun.target.position.copy(state.pos);
  sun.target.updateMatrixWorld();
}

function updateHud(dt) {
  hudTimer += dt;
  if (hudTimer < 0.06) return;
  hudTimer = 0;
  ui.time.textContent = fmt(runTime);
  ui.speed.textContent = String(Math.round(Math.abs(state.speed) * 3.6));
  ui.points.textContent = String(points);
  ui.crashes.textContent = String(crashes);
  const b = bestTime();
  ui.best.textContent = b === null ? '\u2014' : fmt(b);

  if (!state.grounded && state.airT > 0.12) {
    ui.air.style.opacity = '1';
    ui.air.textContent = 'AIR ' + fmt(state.airT);
  } else {
    ui.air.style.opacity = '0';
  }

  if (ui.charge) ui.charge.style.opacity = state.charging ? '1' : '0';
  if (ui.chargeFill) ui.chargeFill.style.width = Math.round(state.charge * 100) + '%';

  if (ui.combo) {
    if (state.combo > 1.001) {
      ui.combo.style.opacity = '1';
      ui.combo.textContent = 'COMBO x' + state.combo.toFixed(1);
    } else {
      ui.combo.style.opacity = '0';
    }
  }
}

// ---------------------------------------------------------------- Adaptive Aufloesung
let perfTime = 0;
let perfFrames = 0;
function updatePerf(dt) {
  perfTime += dt;
  perfFrames++;
  if (perfTime < 0.8) return;
  const fps = perfFrames / perfTime;
  perfTime = 0;
  perfFrames = 0;
  let next = renderScale;
  if (fps < 45) next = Math.max(0.6, renderScale - 0.12);
  else if (fps > 58) next = Math.min(1, renderScale + 0.06);
  if (next !== renderScale) {
    renderScale = next;
    renderer.setPixelRatio(baseRatio * renderScale);
  }
}

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') reset();
  if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) e.preventDefault();
  startRun();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') state.holdW = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') state.holdS = false;
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

const btnStart = $('btnStart');
if (btnStart) btnStart.addEventListener('click', () => { startRun(); canvas.focus(); });
const btnAgain = $('btnAgain');
if (btnAgain) btnAgain.addEventListener('click', () => reset());

const touchRoot = $('touch');
if (touchRoot) {
  const bind = (el) => {
    const key = el.getAttribute('data-k');
    const onStart = (e) => { e.preventDefault(); touch[key] = true; startRun(); };
    const onEnd = (e) => {
      e.preventDefault();
      touch[key] = false;
      if (key === 'gas') state.holdW = false;
      if (key === 'brake') state.holdS = false;
    };
    el.addEventListener('pointerdown', onStart);
    el.addEventListener('pointerup', onEnd);
    el.addEventListener('pointercancel', onEnd);
    el.addEventListener('pointerleave', onEnd);
  };
  const nodes = touchRoot.querySelectorAll('button');
  for (let i = 0; i < nodes.length; i++) bind(nodes[i]);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

updateCamera(0.016, true);
updateSun();
let lastTime = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  acc += dt;
  let guard = 0;
  while (acc >= STEP && guard < 8) {
    physics(STEP);
    acc -= STEP;
    guard++;
  }
  if (guard >= 8) acc = 0;

  if (started && !finished) runTime += dt;
  updateBikeVisual(dt);
  updateCamera(dt, false);
  updateSun();
  updateHud(dt);
  updatePerf(dt);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
