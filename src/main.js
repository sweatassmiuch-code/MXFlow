import * as THREE from 'three';
import {
  TRACK_HALF, ARENA_X, ARENA_Z,
  groundHeight, buildTrack, trackInfo, spawnPoint, surfaceAt,
} from './track.js';
import { buildBike, loadBikeModel, spinWheels, defaultPoints } from './bike.js';
import { buildRider, loadRiderModel } from './rider.js';

// ---------------------------------------------------------------- Tuning
const G = 26;
const MAX_SPEED = 40;
const STEP = 1 / 120;
const WHEELBASE = 1.7;
const SUSP_TRAVEL = 0.30;
const CHARGE_TIME = 0.5;
const JUMP_MIN = 6.2;
const JUMP_MAX = 16.4;
const CRASH_ANGLE = 1.15;
const LAPS = 3;
const TAU = Math.PI * 2;

const BIKE_URL = 'https://mxflow-models-0uqyqm-preview.freebuff.site/bike-v3.glb';
const RIDER_URL = 'https://mxflow-models-0uqyqm-preview.freebuff.site/rider.glb';

const $ = (id) => document.getElementById(id);
const ui = {
  time: $('time'), best: $('best'), speed: $('speed'), points: $('points'),
  crashes: $('crashes'), air: $('airlabel'), flash: $('flash'),
  charge: $('charge'), chargeFill: $('chargeFill'), combo: $('combo'),
  start: $('start'), finish: $('finish'), load: $('loading'), lap: $('lap'),
  finishTime: $('finishTime'), finishBest: $('finishBest'),
  finishPoints: $('finishPoints'), finishNote: $('finishNote'),
};

// ---------------------------------------------------------------- Renderer
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, powerPreference: 'high-performance', stencil: false, alpha: false,
});
const baseRatio = Math.min(window.devicePixelRatio || 1, 1.7);
let renderScale = 1;
renderer.setPixelRatio(baseRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080b12);
scene.fog = new THREE.Fog(0x0a0f18, 150, 620);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 1800);

scene.add(new THREE.HemisphereLight(0x8fa8c8, 0x2a2118, 0.85));
const SUN_DIR = new THREE.Vector3(0.32, 0.94, 0.42).normalize();
const sun = new THREE.DirectionalLight(0xfff2da, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
sun.shadow.camera.left = -34;
sun.shadow.camera.right = 34;
sun.shadow.camera.top = 34;
sun.shadow.camera.bottom = -34;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 140;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.024;
scene.add(sun);
scene.add(sun.target);
const fill = new THREE.DirectionalLight(0xbcd4ff, 0.45);
fill.position.set(-40, 30, -50);
scene.add(fill);

buildTrack(scene);

// ---------------------------------------------------------------- Bike + Fahrer
const bikeRoot = new THREE.Group();
const bikeTilt = new THREE.Group();
const pitchGroup = new THREE.Group();
const spinGroup = new THREE.Group();
const bikeModel = new THREE.Group();
bikeRoot.add(bikeTilt);
bikeTilt.add(pitchGroup);
pitchGroup.add(spinGroup);
spinGroup.add(bikeModel);
scene.add(bikeRoot);

const bike = buildBike();
bikeModel.add(bike.root);
const fallbackRider = buildRider();
spinGroup.add(fallbackRider.root);

let bikeLoaded = false;
let riderLoaded = false;
let wheelRadius = 0.36;
function modelReady() {
  if (ui.load && bikeLoaded && riderLoaded) ui.load.classList.remove('show');
}

loadBikeModel(bike, bikeModel, BIKE_URL, {
  length: 2.15,
  onLoad: (points) => {
    bikeLoaded = true;
    modelReady();
    if (points) wheelRadius = points.wheelRadius || wheelRadius;
    loadRiderModel(fallbackRider, RIDER_URL, {
      height: 1.78,
      points,
      onLoad: () => { riderLoaded = true; modelReady(); },
      onFail: () => { riderLoaded = true; modelReady(); },
    });
  },
  onFail: (points) => {
    bikeLoaded = true;
    modelReady();
    const pts = points || defaultPoints();
    loadRiderModel(fallbackRider, RIDER_URL, {
      height: 1.78,
      points: pts,
      onLoad: () => { riderLoaded = true; modelReady(); },
      onFail: () => { riderLoaded = true; modelReady(); },
    });
  },
});

// ---------------------------------------------------------------- Staub
const DUST_MAX = 90;
const dustGeo = new THREE.BufferGeometry();
const dustPos = new Float32Array(DUST_MAX * 3);
const dustAlpha = new Float32Array(DUST_MAX);
const dustSize = new Float32Array(DUST_MAX);
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
dustGeo.setAttribute('aAlpha', new THREE.BufferAttribute(dustAlpha, 1));
dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));
const dustMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uColor: { value: new THREE.Color(0xd8c39c) } },
  vertexShader: [
    'attribute float aAlpha; attribute float aSize;',
    'varying float vA;',
    'void main() {',
    '  vA = aAlpha;',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_PointSize = aSize * 260.0 / max(-mv.z, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '}',
  ].join('\n'),
  fragmentShader: [
    'uniform vec3 uColor; varying float vA;',
    'void main() {',
    '  vec2 d = gl_PointCoord - vec2(0.5);',
    '  float r = dot(d, d);',
    '  if (r > 0.25) discard;',
    '  float a = vA * (1.0 - r * 4.0);',
    '  gl_FragColor = vec4(uColor, a * 0.55);',
    '}',
  ].join('\n'),
});
const dustPoints = new THREE.Points(dustGeo, dustMat);
dustPoints.frustumCulled = false;
scene.add(dustPoints);
const dustVel = new Float32Array(DUST_MAX * 3);
const dustLife = new Float32Array(DUST_MAX);
let dustHead = 0;
let dustSpawn = 0;

function spawnDust(x, y, z, vx, vy, vz) {
  const i = dustHead;
  dustHead = (dustHead + 1) % DUST_MAX;
  dustPos[i * 3] = x; dustPos[i * 3 + 1] = y; dustPos[i * 3 + 2] = z;
  dustVel[i * 3] = vx; dustVel[i * 3 + 1] = vy; dustVel[i * 3 + 2] = vz;
  dustLife[i] = 0.85;
  dustSize[i] = 0.35 + Math.random() * 0.5;
}

function updateDust(dt) {
  for (let i = 0; i < DUST_MAX; i++) {
    if (dustLife[i] <= 0) { dustAlpha[i] = 0; continue; }
    dustLife[i] -= dt;
    dustPos[i * 3] += dustVel[i * 3] * dt;
    dustPos[i * 3 + 1] += dustVel[i * 3 + 1] * dt;
    dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;
    dustVel[i * 3] *= 0.94;
    dustVel[i * 3 + 1] = dustVel[i * 3 + 1] * 0.94 + 0.9 * dt;
    dustVel[i * 3 + 2] *= 0.94;
    dustSize[i] += dt * 1.4;
    dustAlpha[i] = Math.max(0, dustLife[i] / 0.85) * 0.8;
  }
  dustGeo.attributes.position.needsUpdate = true;
  dustGeo.attributes.aAlpha.needsUpdate = true;
  dustGeo.attributes.aSize.needsUpdate = true;
}

// ---------------------------------------------------------------- State
const start = spawnPoint();
const state = {
  pos: new THREE.Vector3(start.x, 0, start.z),
  yaw: start.yaw, flightYaw: start.yaw, speed: 0, vy: 0, grounded: true,
  pitch: 0, pitchVel: 0, airT: 0, airYaw: 0, crashT: 0,
  lean: 0, steer: 0, charge: 0, charging: false,
  whip: 0, whipT: 0, combo: 1, comboT: 0, noInputT: 0,
  surfVy: 0, spinVis: 0, weightPitch: 0, holdW: false, holdS: false,
  slope: 0, suspY: 0, suspV: 0, wheelie: 0, yawRate: 0, prevH: 0,
  weight: 0, frontLoad: 0.5, onTrack: true, half: false, lapS: 0,
};
state.pos.y = groundHeight(state.pos.x, state.pos.z);
state.prevH = state.pos.y;
const lastSafe = state.pos.clone();

const keys = Object.create(null);
const touch = { gas: false, brake: false, left: false, right: false, jump: false, lean: false };

let started = false, finished = false;
let runTime = 0, lapTime = 0, lap = 1, points = 0, crashes = 0;
let pitchVis = 0, shake = 0, safeTimer = 0, hudTimer = 0;

const fmt = (t) => t.toFixed(2).replace('.', ',') + ' s';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function readBest() {
  try {
    const raw = localStorage.getItem('mxflow.bestlap');
    if (raw === null) return null;
    const v = parseFloat(raw);
    return isFinite(v) ? v : null;
  } catch (e) { return null; }
}
let bestCache = readBest();
const bestTime = () => bestCache;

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
  if (ui.finishTime) ui.finishTime.textContent = fmt(runTime);
  if (ui.finishBest) ui.finishBest.textContent = bestCache === null ? '\u2014' : fmt(bestCache);
  if (ui.finishPoints) ui.finishPoints.textContent = String(points);
  if (ui.finishNote) ui.finishNote.textContent = LAPS + ' Runden gefahren \u2014 Punkte: ' + points;
  if (ui.finish) ui.finish.classList.add('show');
  state.speed = 0;
}

function completeLap() {
  const prev = bestCache;
  if (prev === null || lapTime < prev) {
    bestCache = lapTime;
    try { localStorage.setItem('mxflow.bestlap', String(lapTime)); } catch (e) { /* ignore */ }
    flash('BESTE RUNDE ' + fmt(lapTime));
  } else {
    flash('RUNDE ' + fmt(lapTime));
  }
  lapTime = 0;
  lap++;
  if (lap > LAPS) finishRun();
}

function crash(reason) {
  if (state.crashT > 0) return;
  state.crashT = 1.1;
  crashes++;
  state.combo = 1;
  state.comboT = 0;
  state.charging = false;
  state.charge = 0;
  flash(reason);
  state.speed *= 0.15;
  shake = 0.5;
}

function respawn() {
  state.pos.copy(lastSafe);
  state.pos.y = groundHeight(state.pos.x, state.pos.z);
  state.speed = 0; state.vy = 0; state.pitch = 0; state.pitchVel = 0;
  state.grounded = true; state.crashT = 0; state.lean = 0;
  state.whip = 0; state.whipT = 0; state.airYaw = 0; state.airT = 0;
  state.charge = 0; state.charging = false;
  state.yaw = state.flightYaw;
  state.suspY = 0; state.suspV = 0; state.wheelie = 0; state.weight = 0;
  state.prevH = state.pos.y;
  pitchVis = 0;
}

function reset() {
  const p = spawnPoint();
  started = false; finished = false; runTime = 0; lapTime = 0; lap = 1; points = 0; crashes = 0;
  shake = 0; pitchVis = 0;
  state.pos.set(p.x, 0, p.z);
  state.pos.y = groundHeight(p.x, p.z);
  state.yaw = p.yaw; state.flightYaw = p.yaw; state.speed = 0; state.vy = 0;
  state.grounded = true; state.pitch = 0; state.pitchVel = 0;
  state.airT = 0; state.airYaw = 0; state.crashT = 0; state.lean = 0;
  state.steer = 0; state.charge = 0; state.charging = false;
  state.whip = 0; state.whipT = 0; state.combo = 1; state.comboT = 0;
  state.noInputT = 0; state.surfVy = 0; state.spinVis = 0;
  state.weightPitch = 0; state.suspY = 0; state.suspV = 0; state.wheelie = 0;
  state.weight = 0; state.half = false; state.lapS = 0;
  state.prevH = state.pos.y;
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
  const back = !!(keys['ControlLeft'] || keys['ControlRight'] || keys['KeyC'] || touch.lean);
  const fwd = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  return {
    gas, brake, jump, back, fwd,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    any: gas || brake || right || left || jump || back || fwd,
  };
}

function probeGround(x, z, yaw) {
  const fx = Math.cos(yaw), fz = Math.sin(yaw);
  const hF = groundHeight(x + fx * (WHEELBASE * 0.5), z + fz * (WHEELBASE * 0.5));
  const hR = groundHeight(x - fx * (WHEELBASE * 0.5), z - fz * (WHEELBASE * 0.5));
  return { hF, hR, h: (hF + hR) * 0.5, slope: Math.atan2(hF - hR, WHEELBASE) };
}

function contactHeight(g, frontLoad) {
  return g.hR + (g.hF - g.hR) * frontLoad;
}

function takeOff(power) {
  state.grounded = false;
  state.holdW = !!(keys['KeyW'] || keys['ArrowUp'] || touch.gas);
  state.holdS = !!(keys['KeyS'] || keys['ArrowDown'] || touch.brake);
  state.vy = power + Math.max(0, state.vy) * 0.55;
  state.pos.y += 0.01;
  state.flightYaw = state.yaw;
  state.airT = 0;
  state.airYaw = 0;
  state.pitchVel = 0.85 + Math.max(0, state.slope) * 1.6 + state.wheelie * 1.2;
  state.whip = 0;
  state.whipT = 0;
  state.noInputT = 0;
  state.suspV += 1.2;
}

function land(h, impact, slope) {
  const residual = state.pitch - Math.round(state.pitch / TAU) * TAU;
  const slopeDiff = Math.abs(residual - slope);
  const flips = Math.round(Math.abs(state.pitch) / TAU);
  const spins = Math.round(Math.abs(state.airYaw) / TAU);
  const airT = state.airT;

  state.pos.y = h;
  state.grounded = true;
  state.yaw = state.flightYaw;
  state.suspV -= Math.min(9, impact * 0.55);
  state.suspY = Math.min(SUSP_TRAVEL, state.suspY + Math.min(0.2, impact * 0.02));
  shake = Math.min(0.5, impact * 0.024);

  if (slopeDiff > CRASH_ANGLE || (impact > 21 && slopeDiff > 0.55)) {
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
  if (gained > 0 && airT > 0.45 && slopeDiff < 0.25) {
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
  state.speed *= 0.99;
}

function physics(dt) {
  const inp = readInput();
  if (inp.any) startRun();

  const weightTarget = (inp.back ? -1 : 0) + (inp.fwd ? 1 : 0);
  state.weight += (weightTarget - state.weight) * (1 - Math.exp(-9 * dt));

  if (state.crashT > 0) {
    state.crashT -= dt;
    _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));
    state.speed *= Math.max(0, 1 - 3.2 * dt);
    state.pos.x += _fwd.x * state.speed * dt;
    state.pos.z += _fwd.z * state.speed * dt;
    state.vy -= G * dt;
    state.pos.y += state.vy * dt;
    const g = probeGround(state.pos.x, state.pos.z, state.yaw);
    if (state.pos.y < g.h) { state.pos.y = g.h; state.vy = 0; }
    if (state.crashT <= 0) respawn();
    return;
  }

  if (state.comboT > 0) {
    state.comboT -= dt;
    if (state.comboT <= 0) state.combo = 1;
  }

  if (state.grounded) {
    if (inp.jump && !state.charging) {
      state.charging = true;
      state.charge = 0;
    } else if (inp.jump) {
      state.charge = Math.min(1, state.charge + dt / CHARGE_TIME);
      state.suspY = Math.min(SUSP_TRAVEL, state.suspY + dt * 0.5);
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

  const ti = trackInfo(state.pos.x, state.pos.z);
  state.onTrack = ti.dist < TRACK_HALF + 1.0;
  const surface = ti.dist < TRACK_HALF ? surfaceAt(ti.s) : 'dirt';
  const grip = surface === 'sand' ? 0.74 : 1;

  if (ti.dist < TRACK_HALF + 3) {
    if (ti.s > 0.5) state.half = true;
    if (state.half && ti.s < 0.12 && state.lapS > 0.5) {
      state.half = false;
      if (started && !finished) completeLap();
    }
    state.lapS = ti.s;
  }

  const accel = inp.gas ? 1 : inp.brake ? -1 : 0;
  const frontTarget = clamp(0.5 + state.weight * 0.5 - accel * 0.12 - Math.max(0, state.speed) * 0.004, 0.02, 0.98);
  state.frontLoad += (frontTarget - state.frontLoad) * (1 - Math.exp(-7 * dt));

  const before = probeGround(state.pos.x, state.pos.z, state.yaw);

  if (state.grounded) {
    const maxSpd = MAX_SPEED * (state.onTrack ? 1 : 0.62) * grip;
    let a = 0;
    if (inp.gas) a += (state.onTrack ? 19 : 8) * grip;
    if (inp.brake) a -= (state.onTrack ? 28 : 16) * grip;
    a -= Math.sin(before.slope) * 10 * (state.speed > 2 ? 1 : 0);
    state.speed += a * dt;

    const resist = state.speed * Math.abs(state.speed) * 0.0014 + Math.sign(state.speed) * 0.7;
    state.speed -= resist * dt * (inp.gas || inp.brake ? 0.3 : 1);

    if (state.speed > maxSpd) state.speed += (maxSpd - state.speed) * Math.min(1, 3.2 * dt);
    if (state.speed < -8) state.speed = -8;
    if (Math.abs(state.speed) < 0.35 && !inp.gas && !inp.brake) state.speed = 0;

    const spd = Math.abs(state.speed);
    const agility = (3.1 - 2.3 * Math.min(1, spd / MAX_SPEED)) * Math.min(1, 0.35 + spd / 5);
    const load = 0.72 + state.frontLoad * 0.55;
    state.yawRate = inp.steer * agility * load * Math.sign(state.speed || 1) * grip;
    if (spd > 0.3) state.yaw += state.yawRate * dt;
    state.steer += (inp.steer - state.steer) * Math.min(1, 10 * dt);

    _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));
    state.flightYaw = state.yaw;
    state.pos.x += _fwd.x * state.speed * dt;
    state.pos.z += _fwd.z * state.speed * dt;

    safeTimer += dt;
    if (safeTimer > 0.35 && state.onTrack && Math.abs(state.speed) > 3) {
      safeTimer = 0;
      lastSafe.copy(state.pos);
    }

    const thr = inp.gas ? 1 : 0;
    const wheelieTarget = Math.max(0, -state.weight) * (0.10 + 0.20 * thr) * Math.min(1, spd / 4);
    const dive = Math.max(0, state.weight) * 0.12 * Math.min(1, spd / 6);
    state.weightPitch += ((wheelieTarget - dive) - state.weightPitch) * (1 - Math.exp(-6 * dt));
    state.wheelie = state.weightPitch;
    if (state.wheelie > 1.05) crash('Looping \u2014 zu weit zurueckgelehnt');
  } else {
    state.airYaw += inp.steer * 3.3 * dt;

    const pitchIn = (inp.fwd ? 1 : 0) - (inp.back ? 1 : 0);
    if (pitchIn !== 0) state.noInputT = 0; else state.noInputT += dt;

    state.pitchVel += pitchIn * 12.5 * dt;
    state.pitchVel *= Math.max(0, 1 - 1.5 * dt);
    state.pitchVel = Math.max(-7.5, Math.min(7.5, state.pitchVel));
    state.pitch += state.pitchVel * dt;

    if (state.noInputT > 0.35) {
      const target = Math.round(state.pitch / TAU) * TAU;
      state.pitch += (target - state.pitch) * Math.min(1, 2.4 * dt);
      state.pitchVel *= Math.max(0, 1 - 3 * dt);
    }

    const whipTarget = inp.steer * 0.9;
    state.whip += (whipTarget - state.whip) * (1 - Math.exp(-7 * dt));
    if (Math.abs(state.whip) > 0.55) state.whipT += dt; else state.whipT = 0;

    _fwd.set(Math.cos(state.flightYaw), 0, Math.sin(state.flightYaw));
    state.pos.x += _fwd.x * state.speed * dt;
    state.pos.z += _fwd.z * state.speed * dt;

    state.weightPitch += (0 - state.weightPitch) * (1 - Math.exp(-6 * dt));
    state.wheelie *= Math.max(0, 1 - 4 * dt);
  }

  const now = probeGround(state.pos.x, state.pos.z, state.grounded ? state.yaw : state.flightYaw);
  state.slope = Math.atan2(now.hF - now.hR, WHEELBASE);
  const contact = contactHeight(now, state.frontLoad);

  const climb = (contact - state.prevH) / dt;
  state.prevH = contact;
  state.surfVy += (climb - state.surfVy) * (1 - Math.exp(-18 * dt));

  state.vy -= G * dt;
  state.pos.y += state.vy * dt;

  const gap = state.pos.y - contact;
  const softBump = Math.abs(state.surfVy) < 7 && Math.abs(state.speed) > 9;
  if (gap <= 0 || (state.grounded && gap <= SUSP_TRAVEL && state.vy <= 2.2)) {
    const impact = -state.vy;
    const wasAir = !state.grounded && state.airT > 0.02;
    state.pos.y = contact;
    state.vy = softBump
      ? Math.max(0, Math.min(state.surfVy * 0.25, 3.2))
      : Math.max(0, Math.min(state.surfVy, 22));
    if (wasAir) land(contact, impact, state.slope);
    state.grounded = true;
    state.suspY = Math.min(SUSP_TRAVEL, state.suspY * 0.9 + Math.max(0, impact) * 0.012);
    if (state.frontLoad < 0.42) {
      state.pitch = Math.max(0, state.pitch);
    }
  } else {
    if (state.grounded) {
      state.grounded = false;
      state.airT = 0;
      state.airYaw = 0;
      state.whip = 0;
      state.whipT = 0;
      state.pitchVel = 0;
      state.flightYaw = state.yaw;
      state.holdW = !!(keys['KeyW'] || keys['ArrowUp'] || touch.gas);
      state.holdS = !!(keys['KeyS'] || keys['ArrowDown'] || touch.brake);
    }
    state.airT += dt;
  }

  const bx = ARENA_X - 1.2, bz = ARENA_Z - 1.2;
  if (Math.abs(state.pos.x) > bx || Math.abs(state.pos.z) > bz) {
    state.pos.x = clamp(state.pos.x, -bx, bx);
    state.pos.z = clamp(state.pos.z, -bz, bz);
    if (Math.abs(state.speed) > 16) crash('Bande getroffen');
    state.speed *= 0.25;
  }
}

const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _m = new THREE.Matrix4();

function updateBikeVisual(dt) {
  const g = probeGround(state.pos.x, state.pos.z, state.yaw);
  bikeRoot.position.set(state.pos.x, state.pos.y, state.pos.z);

  const slopePitch = state.grounded ? Math.atan2(g.hR - g.hF, WHEELBASE) : state.slope;
  const targetPitch = state.grounded ? slopePitch + state.wheelie : state.pitch;
  const k = 1 - Math.exp(-(state.grounded ? 16 : 60) * dt);
  pitchVis += (targetPitch - pitchVis) * k;

  const targetLean = state.grounded
    ? state.steer * 0.26 * Math.min(1, Math.abs(state.speed) / 14)
    : 0;
  state.lean += (targetLean - state.lean) * (1 - Math.exp(-9 * dt));

  _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));
  _up.set(0, 1, 0);
  if (state.grounded) {
    const tilt = Math.atan2(g.hF - g.hR, WHEELBASE);
    _up.set(-Math.sin(tilt) * Math.cos(state.yaw), Math.cos(tilt), -Math.sin(tilt) * Math.sin(state.yaw)).normalize();
    _fwd.addScaledVector(_up, -_fwd.dot(_up)).normalize();
  }
  _right.crossVectors(_fwd, _up).normalize();
  _m.makeBasis(_fwd, _up, _right);
  bikeRoot.quaternion.setFromRotationMatrix(_m);

  let roll = state.lean + state.whip;
  if (state.crashT > 0) roll += Math.min(1, (1.1 - state.crashT) / 0.3) * 1.1;
  bikeTilt.rotation.x = roll;
  pitchGroup.rotation.z = pitchVis;

  const spinTarget = state.grounded ? 0 : state.airYaw;
  state.spinVis += (spinTarget - state.spinVis) * (1 - Math.exp(-(state.grounded ? 14 : 40) * dt));
  spinGroup.rotation.y = state.spinVis;

  const half = WHEELBASE * 0.5;
  const lift = Math.sin(clamp(pitchVis, -1.4, 1.4)) * half;
  const squat = state.charging ? state.charge * 0.11 : 0;
  spinGroup.position.y = -Math.max(0, state.suspY) * 0.25 - squat + Math.max(0, lift);
  spinGroup.rotation.x = -Math.max(0, state.suspY) * 0.35;

  spinWheels(bike, (state.speed * dt) / Math.max(0.2, wheelRadius));
  if (bike.steer) bike.steer.rotation.y = -state.steer * 0.16;

  if (state.grounded && Math.abs(state.speed) > 5) {
    dustSpawn += dt;
    const rate = Math.min(0.05, 1.6 / (6 + Math.abs(state.speed)));
    while (dustSpawn > rate) {
      dustSpawn -= rate;
      const back = -1.0;
      const px = state.pos.x + _fwd.x * back + (Math.random() - 0.5) * 0.4;
      const pz = state.pos.z + _fwd.z * back + (Math.random() - 0.5) * 0.4;
      spawnDust(px, state.pos.y + 0.12, pz,
        -_fwd.x * Math.random() * 2.2 + (Math.random() - 0.5),
        0.6 + Math.random() * 1.4,
        -_fwd.z * Math.random() * 2.2 + (Math.random() - 0.5));
    }
  }
  updateDust(dt);
}

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

let camOverride = null;

function updateCamera(dt, snap) {
  if (camOverride) {
    camera.position.copy(camOverride.pos);
    camera.lookAt(camOverride.target);
    return;
  }
  const spd = Math.abs(state.speed);
  _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));

  const dist = 5.9 + Math.min(2.8, spd * 0.064);
  const height = 2.3 + (state.grounded ? 0 : 0.45);

  _camTarget.copy(state.pos).addScaledVector(_fwd, -dist);
  _camTarget.y = state.pos.y + height;
  const minY = groundHeight(_camTarget.x, _camTarget.z) + 1.7;
  if (_camTarget.y < minY) _camTarget.y = minY;

  _lookTarget.copy(state.pos).addScaledVector(_fwd, 4.8);
  _lookTarget.y = state.pos.y + 1.2;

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

  const targetFov = 60 + Math.min(17, spd * 0.42);
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-5 * dt));
  camera.updateProjectionMatrix();
}

function updateSun() {
  sun.position.copy(state.pos).addScaledVector(SUN_DIR, 70);
  sun.target.position.copy(state.pos);
  sun.target.updateMatrixWorld();
}

function updateHud(dt) {
  hudTimer += dt;
  if (hudTimer < 0.06) return;
  hudTimer = 0;
  ui.time.textContent = fmt(lapTime);
  ui.speed.textContent = String(Math.round(Math.abs(state.speed) * 3.6));
  ui.points.textContent = String(points);
  ui.crashes.textContent = String(crashes);
  const b = bestTime();
  ui.best.textContent = b === null ? '\u2014' : fmt(b);
  if (ui.lap) ui.lap.textContent = 'Runde ' + Math.min(lap, LAPS) + ' / ' + LAPS;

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

let perfTime = 0, perfFrames = 0;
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
  if (e.code === 'Space' || e.code.indexOf('Arrow') === 0 || e.code.indexOf('Control') === 0) e.preventDefault();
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

window.__game = {
  scene, bike, state, camera,
  look(px, py, pz, tx, ty, tz) {
    camOverride = { pos: new THREE.Vector3(px, py, pz), target: new THREE.Vector3(tx, ty, tz) };
  },
  unlock() { camOverride = null; },
};

window.__info = {
  ready: true,
  get bikeLoaded() { return bikeLoaded; },
  get riderLoaded() { return riderLoaded; },
  get state() { return { x: state.pos.x, y: state.pos.y, z: state.pos.z, speed: state.speed, grounded: state.grounded }; },
  get wheels() { return bike.wheels.length; },
  get track() { return trackInfo(state.pos.x, state.pos.z).s; },
};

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

  if (started && !finished) { runTime += dt; lapTime += dt; }
  updateBikeVisual(dt);
  updateCamera(dt, false);
  updateSun();
  updateHud(dt);
  updatePerf(dt);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
