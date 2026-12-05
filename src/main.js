import * as THREE from 'three';
import { TRACK_HALF, ARENA_X, ARENA_Z, groundHeight, buildTrack, trackInfo, sampleAt, insideLoop, surfaceAt, LOOP_LENGTH } from './track.js';
import { buildProps } from './props.js';
import { buildBike, loadBikeModel, spinWheels, defaultPoints } from './bike.js';
import { buildRider, loadRiderModel } from './rider.js';
import { createSim, SIM_STEP, SPEC } from './physics.js';
import { setupSky, setupLighting, buildEnvironment, SUN_DIR } from './look.js';

// ---------------------------------------------------------------- Tuning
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
const baseRatio = Math.min(window.devicePixelRatio || 1, 1.5);
let renderScale = 0.9;
renderer.setPixelRatio(baseRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(57, window.innerWidth / window.innerHeight, 0.15, 1800);

setupSky(scene);
scene.environment = buildEnvironment(renderer);
const { sun } = setupLighting(scene);

const track = buildTrack(scene);
// Strecken-Deko (Startanlage, Zielbogen, Werbeboegen, Chevrons, Fahnen,
// Zuschauer, Pfuetzen) - eigene Datei, damit track.js ueberschaubar bleibt.
buildProps(scene, {
  groundHeight, sampleAt, trackInfo, insideLoop, TRACK_HALF,
  LOOP_LENGTH, ARENA_X, ARENA_Z, surfaceAt,
});
// Notstufe der Bildraten-Regel: Farn und Grasbueschel aus, wenn es sonst ruckelt.
window.__fx = (on) => {
  if (!track.plants) return;
  for (let i = 0; i < track.plants.length; i++) track.plants[i].visible = on;
};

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
// Das Ersatz-Bike bleibt unsichtbar: lieber kurz nichts als die alten
// Fake-Reifen. Fehlt das Modell, wird es nachgeladen.
bike.root.visible = false;
const fallbackRider = buildRider();
spinGroup.add(fallbackRider.root);

let bikeLoaded = false;
let riderLoaded = false;
let riderHolder = null;
let wheelRadius = 0.36;
function modelReady() {
  if (ui.load && bikeLoaded && riderLoaded) ui.load.classList.remove('show');
}

let bikeAttempt = 0;
// Modell laden, bei Fehlschlag erneut versuchen - ohne Ersatz-Bike dazwischen.
function loadBikeAssets() {
  bikeAttempt++;
  loadBikeModel(bike, bikeModel, BIKE_URL, {
    length: 2.15,
    onLoad: (points) => {
      bikeLoaded = true;
      modelReady();
      if (points) wheelRadius = points.wheelRadius || wheelRadius;
      loadRiderModel(fallbackRider, RIDER_URL, {
        height: 1.80,
        points,
        onLoad: (holder) => { riderHolder = holder; riderLoaded = true; modelReady(); },
        onFail: () => { riderLoaded = true; modelReady(); },
      });
    },
    onFail: () => {
      const sub = ui.load && ui.load.querySelector('.sub');
      if (sub) sub.textContent = 'Modelle werden nachgeladen\u2026';
      if (bikeAttempt <= 60) setTimeout(loadBikeAssets, 1600);
      else if (sub) sub.textContent = 'Modelle nicht erreichbar \u2014 bitte Seite neu laden';
    },
  });
}
loadBikeAssets();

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

// ---------------------------------------------------------------- Spielstand
const keys = Object.create(null);
const touch = { gas: false, brake: false, left: false, right: false, jump: false, lean: false };

let started = false, finished = false;
let runTime = 0, lapTime = 0, lap = 1, points = 0, crashes = 0;
let combo = 1, comboT = 0;
let pitchVis = 0, shake = 0;

const fmt = (t) => t.toFixed(2).replace('.', ',') + ' s';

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

// Meldungen aus einem festen Vorrat: kein createElement (und damit kein
// Layout-Ausschlag) im Frame, in dem man landet.
const flashPool = [];
function flash(text) {
  if (!ui.flash) return;
  let el = null;
  for (let i = 0; i < flashPool.length; i++) {
    if (!flashPool[i].busy) { el = flashPool[i]; break; }
  }
  if (!el) {
    const node = document.createElement('div');
    node.className = 'flashmsg';
    node.style.display = 'none';
    ui.flash.appendChild(node);
    el = { node, busy: false, t: 0 };
    flashPool.push(el);
  }
  el.busy = true;
  el.t = 1.5;
  el.node.textContent = text;
  el.node.style.display = 'block';
}

function updateFlash(dt) {
  for (let i = 0; i < flashPool.length; i++) {
    const e = flashPool[i];
    if (!e.busy) continue;
    e.t -= dt;
    if (e.t <= 0) {
      e.busy = false;
      e.node.style.display = 'none';
      e.node.textContent = '';
    }
  }
}

function startRun() {
  if (started || finished) return;
  started = true;
  if (ui.start) ui.start.classList.remove('show');
}

function finishRun() {
  if (finished) return;
  finished = true;
  if (ui.finishTime) ui.finishTime.textContent = fmt(runTime);
  if (ui.finishBest) ui.finishBest.textContent = bestCache === null ? '\u2014' : fmt(bestCache);
  if (ui.finishPoints) ui.finishPoints.textContent = String(points);
  if (ui.finishNote) ui.finishNote.textContent = LAPS + ' Runden gefahren \u2014 Punkte: ' + points;
  if (ui.finish) ui.finish.classList.add('show');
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
  crashes++;
  combo = 1;
  comboT = 0;
  flash(reason);
  shake = 0.5;
}

// Punkte mit Combo: jeder frische Trick erhoeht den Multiplikator, ein Sturz
// setzt ihn zurueck.
function award(gained, names) {
  if (!(gained > 0)) return;
  const total = Math.round(gained * combo);
  points += total;
  combo = Math.min(5, combo + 0.5);
  comboT = 3.5;
  flash(names.join(' + ') + '  +' + total + (combo > 1.001 ? '  x' + combo.toFixed(1) : ''));
}

// ---------------------------------------------------------------- Simulation
const sim = createSim({
  onCrash: (reason) => crash(reason),
  onRespawn: () => { pitchVis = 0; },
  onLap: () => { if (started && !finished) completeLap(); },
  onTakeoff: () => { lastPitch = sim.state.pitch; },
  onLand: (ev) => {
    let gained = 0;
    const names = [];
    if (ev.airT > 0.45) gained += 80 + Math.round(ev.airT * 200);
    if (ev.flips > 0) { gained += 600 * ev.flips; names.push((ev.flips > 1 ? ev.flips + 'x ' : '') + 'FLIP'); }
    if (ev.rolls > 0) { gained += 700 * ev.rolls; names.push((ev.rolls > 1 ? ev.rolls + 'x ' : '') + 'BARREL ROLL'); }
    else if (ev.tabletop) { gained += 260; names.push('TABLETOP'); }
    if (ev.spins > 0) { gained += 450 * ev.spins; names.push((ev.spins > 1 ? ev.spins + 'x ' : '') + '360'); }
    if (ev.whip > 0.18) { gained += 220; names.push('WHIP'); }
    if (gained > 0 && ev.clean) { gained = Math.round(gained * 1.35); names.push('CLEAN'); }
    award(gained, names);
    // Die Optik rechnet am Boden mit der Bodenneigung: hier den Restwinkel
    // abziehen, sonst springt die Nase beim Aufsetzen.
    pitchVis = ev.residual - ev.slope;
    shake = Math.max(shake, Math.min(0.45, ev.impact * 0.018));
  },
  onWheelie: (t) => award(Math.round(90 + t * 150), [(t > 2.5 ? 'LONG ' : '') + 'WHEELIE']),
  onStoppie: (t) => award(Math.round(120 + t * 170), ['STOPPIE']),
});
const state = sim.state;
let lastPitch = 0;

function reset() {
  started = false; finished = false;
  runTime = 0; lapTime = 0; lap = 1; points = 0; crashes = 0;
  combo = 1; comboT = 0;
  shake = 0; pitchVis = 0;
  sim.reset();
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
  const roll = (keys['KeyE'] ? 1 : 0) - (keys['KeyQ'] ? 1 : 0);
  return {
    gas: gas ? 1 : 0, brake: brake ? 1 : 0, jump,
    back: back ? 1 : 0, fwd: fwd ? 1 : 0, roll,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    any: gas || brake || right || left || jump || back || fwd || roll !== 0,
  };
}

// ---------------------------------------------------------------- Optik Bike
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _steerQ = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);

function updateBikeVisual(dt) {
  bikeRoot.position.copy(state.pos);

  if (!state.grounded) lastPitch = state.pitch;
  const targetPitch = state.pitch;
  const k = 1 - Math.exp(-(state.grounded ? 14 : 45) * dt);
  pitchVis += (targetPitch - pitchVis) * k;

  _fwd.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));
  _up.set(0, 1, 0);
  if (state.grounded) {
    const tilt = sim.contact.slope;
    _up.set(-Math.sin(tilt) * Math.cos(state.yaw), Math.cos(tilt), -Math.sin(tilt) * Math.sin(state.yaw)).normalize();
    _fwd.addScaledVector(_up, -_fwd.dot(_up)).normalize();
  }
  _right.crossVectors(_fwd, _up).normalize();
  _m.makeBasis(_fwd, _up, _right);
  bikeRoot.quaternion.setFromRotationMatrix(_m);

  let roll = state.lean + state.whip + state.roll;
  if (state.crashT > 0) roll += Math.min(1, (1.15 - state.crashT) / 0.3) * 1.1;
  bikeTilt.rotation.x = roll;

  // Federweg: vorn eintauchen hebt die Nase nicht, es senkt nur das Rad
  const dive = (state.suspF - state.suspR) * 0.35;
  pitchGroup.rotation.z = pitchVis + dive;

  const spinTarget = state.grounded ? 0 : state.airYaw;
  const spinVis = (state.spinVis || 0) + (spinTarget - (state.spinVis || 0)) * (1 - Math.exp(-(state.grounded ? 14 : 40) * dt));
  state.spinVis = spinVis;
  spinGroup.rotation.y = spinVis;

  const lift = Math.sin(Math.max(0, Math.min(1.4, pitchVis))) * SPEC.wheelbase * 0.5;
  spinGroup.position.y = -Math.max(0, state.suspR) * 0.45 - Math.max(0, lift) * 0.6;
  spinGroup.rotation.x = -Math.max(0, state.suspF) * 0.3;

  spinWheels(bike, (state.speed * dt) / Math.max(0.2, wheelRadius));
  // Lenkoptik: gedreht wird um die Steuerkopfachse, nicht um die Radmitte.
  // Der sichtbare Einschlag bleibt bei 15 Grad - Gabelholme und Lenker stecken
  // im statischen Modell und wuerden bei 35 Grad nicht mitdrehen.
  if (bike.steer) {
    const a = Math.max(-0.26, Math.min(0.26, state.steerAngle || 0));
    _steerQ.setFromAxisAngle(bike.steerAxis || _upAxis, -a);
    bike.steer.quaternion.copy(_steerQ);
  }

  // Der Fahrer lebt mit: Gewichtsverlagerung schiebt ihn nach vorn/hinten, die
  // Federung nimmt ihn beim Einfedern mit. Ohne das klebte er wie eine Figur
  // am Bike.
  if (riderHolder) {
    riderHolder.position.x = state.weight * 0.075;
    riderHolder.position.y = -Math.min(0.07, (state.suspF + state.suspR) * 0.14);
    riderHolder.rotation.z = -state.weight * 0.05;
  }

  if (state.grounded && Math.abs(state.speed) > 2.5) {
    dustSpawn += dt * (1 + state.slip * 2);
    const rate = Math.min(0.06, 1.6 / (6 + Math.abs(state.speed)));
    while (dustSpawn > rate) {
      dustSpawn -= rate;
      const back = -1.0;
      const px = state.pos.x + _fwd.x * back + (Math.random() - 0.5) * 0.4;
      const pz = state.pos.z + _fwd.z * back + (Math.random() - 0.5) * 0.4;
      spawnDust(px, state.pos.y + 0.12, pz,
        -_fwd.x * Math.random() * 1.8 + (Math.random() - 0.5),
        0.6 + Math.random() * 1.2,
        -_fwd.z * Math.random() * 1.8 + (Math.random() - 0.5));
    }
  }
  updateDust(dt);
}

// ---------------------------------------------------------------- Kamera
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

  // Kamera bleibt dicht am Fahrer und zieht bei Tempo nur leicht zurueck
  const dist = 4.1 + Math.min(0.85, spd * 0.03);
  const height = 1.8 + (state.grounded ? 0 : 0.28);

  _camTarget.copy(state.pos).addScaledVector(_fwd, -dist);
  _camTarget.y = state.pos.y + height;
  const minY = groundHeight(_camTarget.x, _camTarget.z) + 1.2;
  if (_camTarget.y < minY) _camTarget.y = minY;

  _lookTarget.copy(state.pos).addScaledVector(_fwd, 3.4);
  _lookTarget.y = state.pos.y + 1.0;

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

  const targetFov = 54 + Math.min(8, spd * 0.28);
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-5 * dt));
  camera.updateProjectionMatrix();
}

function updateSun() {
  sun.position.copy(state.pos).addScaledVector(SUN_DIR, 70);
  sun.target.position.copy(state.pos);
  sun.target.updateMatrixWorld();
}

// ---------------------------------------------------------------- HUD
let hudTimer = 0;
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
    if (combo > 1.001) {
      ui.combo.style.opacity = '1';
      ui.combo.textContent = 'COMBO x' + combo.toFixed(1);
    } else {
      ui.combo.style.opacity = '0';
    }
  }
}

// Aufloesung nachregeln: Ziel sind konstante 60 fps. Faellt die Bildrate,
// geht zuerst die interne Aufloesung runter, nicht die Bildrate.
let perfTime = 0, perfFrames = 0;
let fpsNow = 60;
let slowWindows = 0;
let lowMode = false;
function updatePerf(dt) {
  perfTime += dt;
  perfFrames++;
  if (perfTime < 0.5) return;
  const fps = perfFrames / perfTime;
  fpsNow = fps;
  perfTime = 0;
  perfFrames = 0;
  let next = renderScale;
  if (fps < 57) next = Math.max(0.45, renderScale - 0.1);
  else if (fps > 59.5) next = Math.min(1, renderScale + 0.05);
  if (next !== renderScale) {
    renderScale = next;
    renderer.setPixelRatio(baseRatio * renderScale);
  }
  // Notstufe, wenn selbst die kleinste Aufloesung nicht reicht: Schatten aus,
  // Unterwuchs aus. Bleibt aus, damit es nicht hin und her schaltet.
  if (fps < 46) slowWindows++; else slowWindows = 0;
  if (slowWindows >= 3 && !lowMode) {
    lowMode = true;
    renderer.shadowMap.enabled = false;
    sun.castShadow = false;
    if (typeof window.__fx === 'function') window.__fx(false);
  }
}

// ---------------------------------------------------------------- Eingabe
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') reset();
  if (e.code === 'Space' || e.code.indexOf('Arrow') === 0 || e.code.indexOf('Control') === 0) e.preventDefault();
  startRun();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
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
    const onEnd = (e) => { e.preventDefault(); touch[key] = false; };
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
  scene, bike, state, camera, sim, spec: SPEC,
  sample: (f) => sampleAt(f),
  ground: (x, z) => groundHeight(x, z),
  look(px, py, pz, tx, ty, tz) {
    camOverride = { pos: new THREE.Vector3(px, py, pz), target: new THREE.Vector3(tx, ty, tz) };
  },
  unlock() { camOverride = null; },
};

window.__info = {
  ready: true,
  get fps() { return +fpsNow.toFixed(1); },
  get render() { return { scale: renderScale, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, low: lowMode }; },
  get bikeLoaded() { return bikeLoaded; },
  get riderLoaded() { return riderLoaded; },
  get state() {
    return {
      x: state.pos.x, y: state.pos.y, z: state.pos.z,
      speed: state.speed, kmh: Math.round(Math.abs(state.speed) * 3.6),
      grounded: state.grounded, gear: state.gear, rpm: Math.round(state.rpm),
      lean: +state.lean.toFixed(2), pitch: +state.pitch.toFixed(2), roll: +state.roll.toFixed(2),
      steer: +((state.steerAngle || 0) * 57.2958).toFixed(1),
      suspF: +state.suspF.toFixed(3), suspR: +state.suspR.toFixed(3),
    };
  },
  get wheels() { return bike.wheels.length; },
  get track() { return trackInfo(state.pos.x, state.pos.z).s; },
};

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const inp = readInput();
  if (inp.any) startRun();
  if (comboT > 0) { comboT -= dt; if (comboT <= 0) combo = 1; }

  acc += dt;
  let guard = 0;
  while (acc >= SIM_STEP && guard < 10) {
    sim.step(SIM_STEP, inp);
    acc -= SIM_STEP;
    guard++;
  }
  if (guard >= 10) acc = 0;

  if (started && !finished) { runTime += dt; lapTime += dt; }
  updateBikeVisual(dt);
  updateCamera(dt, false);
  updateSun();
  updateHud(dt);
  updateFlash(dt);
  updatePerf(dt);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
