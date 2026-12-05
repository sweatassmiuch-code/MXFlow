import * as THREE from 'three';
import {
  groundHeight, trackInfo, surfaceAt, spawnPoint, TRACK_HALF, ARENA_X, ARENA_Z,
} from './track.js';

// ===================================================================== Daten
// Referenz: aktuelle 450er-Motocross-Maschinen (Herstellerangaben / Messwerte):
// 53-60 PS bei 9.200-9.600/min, 45-49 Nm bei ~7.000/min, fahrfertig 108 kg,
// Radstand 1.49 m, Federweg 305/310 mm, Nachlauf 116 mm, Rake 26-27 Grad.
// Mit 78-kg-Fahrer sind das 186 kg, Schwerpunkt 0.72 m hoch und 54 % der Last
// statisch auf dem Hinterrad.
export const SPEC = {
  mass: 186,
  wheelbase: 1.7,          // wie das Modell im Spiel (Modellaenge 2.15 m)
  cgFront: 0.92,           // Schwerpunkt -> Vorderachse
  cgRear: 0.78,            // Schwerpunkt -> Hinterachse
  cgHeight: 0.72,
  torque: 46,              // Nm an der Kurbel (Spitze)
  torqueRpm: 7000,
  redline: 11400,
  idle: 2300,
  gears: [2.85, 2.06, 1.60, 1.32, 1.12],
  finalDrive: 16.0,        // Getriebe + Kette; 5. Gang bei Rotationsgrenze ~26 m/s
  wheelRadius: 0.35,       // 21 Zoll vorn / 19 Zoll hinten
  travel: 0.31,            // Federweg vorn 310 mm
  springRate: 11000,       // N/m am Rad (Feder mal Umlenkung)
  damping: 1150,           // Ns/m, etwa 0.55 der kritischen Daempfung
};

// Reibbeiwerte losem Boden: trockene Strecke, Sand weicher, neben der Strecke
// weniger verdichtet.
const MU_TRACK = 0.95;
const MU_SAND = 0.70;
const MU_OFF = 0.80;
const DRAG = 0.34;         // 0.5 * rho * cw * A (Fahrer aufrecht)
const ROLL = 0.035;        // Rollwiderstand auf losem Untergrund
const G = 9.81;

export const SIM_STEP = 1 / 120;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;

function torqueAt(rpm) {
  // Drehmomentkurve eines 450er-Einzylinders: fette Mitte, oben abfallend
  const x = (rpm - SPEC.torqueRpm) / 4200;
  return SPEC.torque * Math.max(0.32, 1 - 0.42 * x * x);
}

export function createSim(hooks) {
  const h = hooks || {};
  const emit = (name, arg) => { if (typeof h[name] === 'function') h[name](arg); };

  const state = {
    pos: new THREE.Vector3(),
    yaw: 0, flightYaw: 0,
    speed: 0,                 // m/s in Fahrtrichtung, negativ = rueckwaerts
    vy: 0,
    grounded: true,
    pitch: 0, pitchVel: 0,
    airT: 0, airYaw: 0,
    crashT: 0,
    lean: 0, steer: 0, steerAngle: 0,
    charge: 0, charging: false,
    whip: 0, whipT: 0,
    roll: 0, rollVel: 0,     // Tabletop / Barrel Roll um die Fahrtrichtung
    wheelieT: 0, stoppieT: 0, stoppie: 0,
    weight: 0,                // -1 hinten, +1 vorn
    frontLoad: 0.54,          // Anteil der Last auf dem Vorderrad
    suspF: 0, suspR: 0,       // Federweg in m (visual + Durchschlagen)
    suspVF: 0, suspVR: 0,
    wheelie: 0,
    yawRate: 0,
    gear: 1, rpm: SPEC.idle,
    slip: 0,                  // 0..1 Schlupf am Hinterrad
    slope: 0, surfVy: 0,
    onTrack: true,
    half: false, lapS: 0,
    shiftT: 0, groundCool: 0, bottomed: false,
  };

  const contact = { hf: 0, hr: 0, slope: 0 };
  const lastSafe = new THREE.Vector3();
  let safeTimer = 0;
  let prevH = 0;
  let aLong = 0;              // fuer die Lastverlagerung im naechsten Schritt

  function spawn() {
    const p = spawnPoint();
    state.pos.set(p.x, groundHeight(p.x, p.z), p.z);
    state.yaw = p.yaw;
    state.flightYaw = p.yaw;
    state.speed = 0;
    state.vy = 0;
    state.grounded = true;
    state.pitch = 0; state.pitchVel = 0;
    state.airT = 0; state.airYaw = 0; state.crashT = 0;
    state.lean = 0; state.steer = 0; state.steerAngle = 0;
    state.charge = 0; state.charging = false;
    state.whip = 0; state.whipT = 0;
    state.roll = 0; state.rollVel = 0;
    state.wheelieT = 0; state.stoppieT = 0; state.stoppie = 0;
    state.weight = 0; state.frontLoad = 0.54;
    state.suspF = 0; state.suspR = 0; state.suspVF = 0; state.suspVR = 0;
    state.wheelie = 0; state.yawRate = 0;
    state.gear = 1; state.rpm = SPEC.idle; state.slip = 0; state.shiftT = 0;
    state.slope = 0; state.surfVy = 0;
    state.half = false; state.lapS = 0;
    aLong = 0;
    prevH = state.pos.y;
    lastSafe.copy(state.pos);
    updateContact();
  }

  function updateContact() {
    const fx = Math.cos(state.yaw), fz = Math.sin(state.yaw);
    const half = SPEC.wheelbase * 0.5;
    contact.hf = groundHeight(state.pos.x + fx * half, state.pos.z + fz * half);
    contact.hr = groundHeight(state.pos.x - fx * half, state.pos.z - fz * half);
    contact.slope = Math.atan2(contact.hf - contact.hr, SPEC.wheelbase);
    state.slope = contact.slope;
  }

  function respawn() {
    state.pos.copy(lastSafe);
    state.pos.y = groundHeight(state.pos.x, state.pos.z);
    state.speed = 0; state.vy = 0;
    state.pitch = 0; state.pitchVel = 0;
    state.grounded = true; state.crashT = 0;
    state.lean = 0; state.whip = 0; state.whipT = 0; state.steerAngle = 0;
    state.airYaw = 0; state.airT = 0;
    state.charge = 0; state.charging = false;
    state.roll = 0; state.rollVel = 0;
    state.wheelieT = 0; state.stoppieT = 0; state.stoppie = 0;
    state.yaw = state.flightYaw;
    state.suspF = 0; state.suspR = 0; state.suspVF = 0; state.suspVR = 0;
    state.wheelie = 0; state.weight = 0;
    state.gear = 1; state.rpm = SPEC.idle;
    prevH = state.pos.y;
    updateContact();
    emit('onRespawn');
  }

  function crash(reason) {
    if (state.crashT > 0) return;
    // Chill: kurzer Ausrutscher statt Vollbremsung, danach geht es weiter
    state.crashT = 0.8;
    state.charging = false;
    state.charge = 0;
    state.speed *= 0.4;
    emit('onCrash', reason);
  }

  // ------------------------------------------------------------ Federung
  // Ein Viertel der Masse je Achse, Feder-Daempfer-Kreis mit dem echten
  // Federweg. Die Kompression traegt die Optik und erkennt das Durchschlagen.
  function suspension(dt, loadF, loadR) {
    const mq = SPEC.mass * 0.5;
    const k = SPEC.springRate, c = SPEC.damping;
    state.suspVF += ((loadF - k * state.suspF - c * state.suspVF) / mq) * dt;
    state.suspF += state.suspVF * dt;
    if (state.suspF < 0) { state.suspF = 0; if (state.suspVF < 0) state.suspVF = 0; }
    if (state.suspF > SPEC.travel * 1.15) { state.suspF = SPEC.travel * 1.15; if (state.suspVF > 0) state.suspVF = 0; }

    state.suspVR += ((loadR - k * state.suspR - c * state.suspVR) / mq) * dt;
    state.suspR += state.suspVR * dt;
    if (state.suspR < 0) { state.suspR = 0; if (state.suspVR < 0) state.suspVR = 0; }
    if (state.suspR > SPEC.travel * 1.15) { state.suspR = SPEC.travel * 1.15; if (state.suspVR > 0) state.suspVR = 0; }
  }

  // ------------------------------------------------------------ Luftphase
  function airStep(dt, inp) {
    state.airT += dt;

    // Fahrergewicht als Drehmoment um die Querachse (Flip) - oben/unten
    const pitchIn = inp.fwd - inp.back;
    state.pitchVel += pitchIn * 5.2 * dt;
    // Kreisel der Raeder stabilisiert: das Bike legt sich nicht selbst auf die Nase
    state.pitchVel -= 0.55 * dt;
    state.pitchVel *= Math.max(0, 1 - 0.85 * dt);
    state.pitchVel = clamp(state.pitchVel, -4.4, 4.4);
    state.pitch += state.pitchVel * dt;

    // Whip/Spin: Lenkimpuls dreht das Heck
    state.airYaw += inp.steer * 2.7 * dt;
    const whipTarget = inp.steer * 0.95;
    state.whip += (whipTarget - state.whip) * (1 - Math.exp(-6 * dt));
    if (Math.abs(state.whip) > 0.55) state.whipT += dt; else state.whipT = 0;

    // Tabletop und Barrel Roll: Q/E rollen das Bike um die Fahrtrichtung.
    // Ohne Impuls richtet es sich wieder auf, damit die Landung nicht zufaellig
    // quer wird. Mehr als zwei Umdrehungen sind nicht drin.
    const rollTarget = (inp.roll || 0) * 5.4;
    state.rollVel += (rollTarget - state.rollVel) * (1 - Math.exp(-9 * dt));
    state.roll += state.rollVel * dt;
    state.roll = clamp(state.roll, -TAU * 2, TAU * 2);

    const fx = Math.cos(state.flightYaw), fz = Math.sin(state.flightYaw);
    const drag = DRAG * state.speed * Math.abs(state.speed);
    const decel = drag / SPEC.mass;
    state.speed -= decel * dt * Math.sign(state.speed || 1);
    state.pos.x += fx * state.speed * dt;
    state.pos.z += fz * state.speed * dt;
    state.vy -= G * dt;
    state.pos.y += state.vy * dt;

    // Raeder drehen im Flug weiter (Kreiselwirkung fuer die Optik)
    state.wheelRad = (state.wheelRad || 0) + (state.speed / SPEC.wheelRadius) * dt;

    state.suspF = Math.max(0, state.suspF - 0.9 * dt);
    state.suspR = Math.max(0, state.suspR - 0.9 * dt);
    state.wheelie *= Math.max(0, 1 - 3 * dt);
    state.lean *= Math.max(0, 1 - 4 * dt);
  }

  // ------------------------------------------------------------ Landung
  function landing(inp, ti, mu) {
    const residual = state.pitch - Math.round(state.pitch / TAU) * TAU;
    const slope = state.slope;
    const slopeDiff = Math.abs(residual - slope);
    const flips = Math.round(Math.abs(state.pitch) / TAU);
    const spins = Math.round(Math.abs(state.airYaw) / TAU);
    const airT = state.airT;
    const impact = Math.max(0, -state.vy);

    const rollTurns = Math.round(Math.abs(state.roll) / TAU);
    const rollRes = state.roll - Math.round(state.roll / TAU) * TAU;
    const rollDone = Math.abs(state.roll) > 0.55;

    state.grounded = true;
    state.groundCool = 0.12;
    state.yaw = state.flightYaw;
    state.airYaw = 0;
    state.pitch = 0;
    state.pitchVel = 0;
    state.vy = 0;
    state.bottomed = false;
    state.roll = 0;
    state.rollVel = 0;

    // Der Aufprall geht in die Federung: Impuls in die Daempfungsgeschwindigkeit.
    // Die Feder schluckt bis etwa 7 m/s, darueber wird es ungemuetlich.
    const hit = Math.min(impact, 22);
    state.suspVF += hit * 0.30;
    state.suspVR += hit * 0.34;

    if (slopeDiff > 1.55 || (impact > 9.5 && slopeDiff > 1.0) || impact > 21
      || (airT > 0.25 && rollTurns === 0 && Math.abs(rollRes) > 1.05)) {
      state.airT = 0;
      state.whip = 0; state.whipT = 0;
      crash(rollTurns === 0 && Math.abs(rollRes) > 1.05 ? 'Sturz - quer gelandet' : 'Sturz - schlecht gelandet');
      return;
    }

    // Tempo: schraeg auf eine abfallende Landung kostet fast nichts,
    // flach und schief einige Prozent. Kein harter Abzug mehr.
    const lose = clamp((slopeDiff - 0.18) * 0.45, 0, 0.30)
      + clamp((impact - 9) * 0.012, 0, 0.08);
    state.speed *= 1 - lose;

    const clean = slopeDiff < 0.34 && impact < 7;
    // Mikro-Huepfer ueber Bodenwellen sind keine Landung: keine Punkte, kein Sturz
    if (airT < 0.10) { state.airT = 0; state.whip = 0; state.whipT = 0; return; }
    const whip = state.whipT;
    state.airT = 0;
    state.whip = 0; state.whipT = 0;
    emit('onLand', {
      airT, flips, spins, whip, impact, clean, slopeDiff, slope, residual,
      rolls: rollTurns, tabletop: rollTurns === 0 && rollDone, rollRes,
    });
  }

  // ------------------------------------------------------------ Hauptschritt
  function step(dt, inp) {
    // Gewichtsverlagerung: Ctrl/S nach hinten, Shift/W nach vorn
    const weightTarget = clamp(inp.fwd - inp.back, -1, 1);
    state.weight += (weightTarget - state.weight) * (1 - Math.exp(-8 * dt));
    state.steer += (inp.steer - state.steer) * Math.min(1, 12 * dt);

    if (state.crashT > 0) {
      state.crashT -= dt;
      const drag = DRAG * state.speed * Math.abs(state.speed);
      state.speed += (-Math.sign(state.speed) * (ROLL * SPEC.mass * G) - drag) / SPEC.mass * dt;
      const fx = Math.cos(state.yaw), fz = Math.sin(state.yaw);
      state.pos.x += fx * state.speed * dt;
      state.pos.z += fz * state.speed * dt;
      state.vy -= G * dt;
      state.pos.y += state.vy * dt;
      const gh = groundHeight(state.pos.x, state.pos.z);
      if (state.pos.y < gh) { state.pos.y = gh; state.vy = 0; }
      state.pitch += 1.9 * dt;                    // Bike kippt weg
      if (state.crashT <= 0) respawn();
      return;
    }

    const ti = trackInfo(state.pos.x, state.pos.z);
    state.onTrack = ti.dist < TRACK_HALF + 1.0;
    const surface = ti.dist < TRACK_HALF ? surfaceAt(ti.s) : 'dirt';
    const mu = ti.dist < TRACK_HALF
      ? (surface === 'sand' ? MU_SAND : MU_TRACK)
      : MU_OFF;

    // Rundenzaehlung
    if (ti.dist < TRACK_HALF + 3) {
      if (ti.s > 0.5) state.half = true;
      if (state.half && ti.s < 0.12 && state.lapS > 0.5) {
        state.half = false;
        emit('onLap');
      }
      state.lapS = ti.s;
    }

    if (!state.grounded) { airStep(dt, inp); }
    else {
      // ------------------------------------------------------ am Boden
      const throttle = inp.gas ? 1 : 0;
      const brake = inp.brake ? 1 : 0;

      // Getriebe: Automatik mit kurzer Schaltpause
      state.shiftT = Math.max(0, state.shiftT - dt);
      const ratio = SPEC.finalDrive * SPEC.gears[state.gear - 1];
      const wheelOmega = Math.abs(state.speed) / SPEC.wheelRadius;
      const rpmRaw = wheelOmega * ratio * 60 / TAU;
      state.rpm = clamp(rpmRaw, SPEC.idle, SPEC.redline + 200);
      if (state.shiftT <= 0) {
        if (state.rpm > SPEC.redline - 250 && state.gear < 5) { state.gear++; state.shiftT = 0.14; }
        else if (state.rpm < 4000 && state.gear > 1) { state.gear--; state.shiftT = 0.14; }
      }

      // Lastverteilung: statisch 54/46, plus Moment aus der Beschleunigung
      const transfer = SPEC.mass * aLong * SPEC.cgHeight / SPEC.wheelbase;
      let nRear = SPEC.mass * G * (SPEC.cgFront / SPEC.wheelbase) + transfer;
      let nFront = SPEC.mass * G * (SPEC.cgRear / SPEC.wheelbase) - transfer;
      if (state.weight > 0) { nFront += state.weight * 120; nRear -= state.weight * 120; }
      if (state.weight < 0) { nRear -= state.weight * 90; nFront += state.weight * 90; }
      nFront = Math.max(0, nFront);
      nRear = Math.max(0, nRear);
      state.frontLoad = nFront / Math.max(1, nFront + nRear);

      // Motor: Moment * Uebersetzung, begrenzt durch die Traktion am Hinterrad
      // Drehzahlbegrenzer: oben nimmt der Motor das Gas weg
      const limiter = state.rpm >= SPEC.redline ? 0 : state.rpm > SPEC.redline - 400 ? 0.45 : 1;
      const tq = torqueAt(state.rpm) * throttle * limiter;
      const fEngine = tq * ratio * 0.92 / SPEC.wheelRadius;
      const tractionMax = mu * nRear;
      const fDrive = Math.min(fEngine, tractionMax) * (state.shiftT > 0 ? 0.25 : 1);
      state.slip = fEngine > tractionMax ? Math.min(1, (fEngine / Math.max(1, tractionMax) - 1) * 0.5 + 0.2) : 0;

      // Bremsen: vorn 70 %, hinten 30 %, beide an der Reifengrenze
      const fBrake = brake * (0.7 * mu * nFront + 0.3 * mu * nRear);

      // Lenken wie in MXGP/Trials: der Lenkeinschlag wird so gewaehlt, dass die
      // Seitenfuehrung (mu * g) ihn gerade traegt. Bei Schrittgeschwindigkeit
      // dreht das Bike dadurch eng, bei Tempo weit - und ein Lenkimpuls kostet
      // kein Tempo mehr, weil die Kinematik nicht dauernd ueber der Haftgrenze
      // liegt und die Reglung deshalb staendig Tempo wegnehmen muesste.
      const spd = Math.abs(state.speed);
      const latMax = mu * G * 1.15;
      const yawMax = latMax / Math.max(1.3, spd);
      const deltaMax = Math.atan((yawMax * SPEC.wheelbase) / Math.max(spd, 0.8));
      const lock = Math.min(0.62, deltaMax * 1.06);
      const delta = state.steer * lock;
      // Im Stand rangieren: kleiner Drehimpuls unabhaengig vom Tempo
      const pivot = state.steer * 0.7 * (1 - Math.min(1, spd / 2.4)) * (state.speed < -0.2 ? -1 : 1);
      let yawRate = (state.speed * Math.tan(delta)) / SPEC.wheelbase + pivot;
      const cap = yawMax * 1.08;
      const over = Math.abs(yawRate) - cap;
      if (over > 0) {
        // Erst ueber der Haftgrenze schiebt das Rad ueber die Seite und kostet
        // etwas Tempo; innerhalb der Grenze bleibt das Tempo unangetastet.
        yawRate = Math.sign(yawRate) * cap;
        state.speed -= Math.sign(state.speed) * Math.min(1.6, over * 1.2) * dt;
      }
      if (spd > 0.2 || Math.abs(pivot) > 0.01) state.yaw += yawRate * dt;
      state.yawRate = yawRate;
      state.steerAngle = delta;
      state.lean += (Math.atan2(state.speed * yawRate, G) - state.lean) * Math.min(1, 10 * dt);
      state.lean = clamp(state.lean, -0.95, 0.95);

      // Laengs
      updateContact();
      // Senkrechte Geschwindigkeit des Bodens unter dem Rad. Aus der Neigung
      // gerechnet ist sie glatt; climb/dt liefert an jedem Buckel Spitzen und
      // hat das Bike dauernd ungewollt abheben lassen.
      // Auf einer Kuppe liegt der Mittelwert beider Raeder unter der Fahrbahn -
      // ohne den Vergleich mit der Mitte versinkt das Bike im Sprungkopf.
      const groundNow = Math.max(groundHeight(state.pos.x, state.pos.z), (contact.hr + contact.hf) * 0.5);
      // Absprungneigung vom Hinterrad zur Mitte. Der Kontaktwinkel haengt an
      // einer Kante schon mit dem Vorderrad ueber dem Abhang und ist dort
      // negativ - damit hob das Bike ohne Space kaum ab und fiel auf die
      // Kante des naechsten Huegels. Der Rueckblick auf die Rampe ist an der
      // Kante positiv und liefert die Hoehe, die der Absprung wirklich hat.
      const bx = state.pos.x - Math.cos(state.yaw) * 1.6;
      const bz = state.pos.z - Math.sin(state.yaw) * 1.6;
      const rampSlope = Math.atan2(groundNow - groundHeight(bx, bz), 1.6);
      const vyGround = state.speed * Math.tan(clamp(rampSlope, -1.1, 1.1));
      state.surfVy += (vyGround - state.surfVy) * (1 - Math.exp(-30 * dt));
      prevH = groundNow;

      // Motorbremsung: vom Gas gehen verzoegert beim Viertakt spuerbar
      const engineBrake = (!inp.gas && Math.abs(state.speed) > 1.5) ? 0.55 : 0;
      aLong = (fDrive - fBrake) / SPEC.mass
        - G * Math.sin(state.slope) * 0.85
        - Math.sign(state.speed) * (ROLL * G + engineBrake);
      let v = state.speed + aLong * dt;
      const drag = DRAG * v * Math.abs(v);
      v -= (drag / SPEC.mass) * dt * Math.sign(v || 1);
      if (brake && Math.abs(v) < 0.4 && !inp.gas) v = 0;
      if (v < -3) v = -3;
      state.speed = v;

      const fx = Math.cos(state.yaw), fz = Math.sin(state.yaw);
      state.pos.x += fx * state.speed * dt;
      state.pos.z += fz * state.speed * dt;
      state.flightYaw = state.yaw;
      updateContact();

      const groundH = groundNow;

      // Springen: aufladen und abspringen
      if (inp.jump) {
        if (!state.charging) { state.charging = true; state.charge = 0; }
        state.charge = Math.min(1, state.charge + dt / 0.55);
      } else if (state.charging) {
        const charge = state.charge;
        state.charging = false;
        state.charge = 0;
        state.grounded = false;
        // Sprunghoehe: Aufladen plus Kuppe ergibt hoechstens gut einen Meter.
        // Vorher waren es ueber drei Meter, das wirkte wie ein Trampolin.
        state.vy = clamp(1.8 + charge * 2.8 + Math.max(0, state.surfVy) * 0.30, 2.0, 5.0);
        state.pos.y = groundH + 0.02;
        state.airT = 0;
        state.airYaw = 0;
        state.pitchVel = 0.5 + Math.max(0, state.slope) * 1.1;
        state.whip = 0; state.whipT = 0;
        state.roll = 0; state.rollVel = 0;
        state.suspF = 0; state.suspR = 0;
        state.suspVF = -2.5; state.suspVR = -2.5;
        emit('onTakeoff', charge);
        return;
      }

      // Wheelie kommt vom Fahrer: nach hinten lehnen und Gas. Reine Motorleistung
      // reicht auf losem Boden nicht (Traktionsgrenze ~0.55 g, Kippgrenze 1.08 g).
      const leanBack = Math.max(0, -state.weight);
      const throttleNow = inp.gas ? 1 : 0;
      const wheelieTarget = leanBack * Math.min(1, spd / 5) * (0.5 + 0.6 * throttleNow);
      state.wheelie += (wheelieTarget - state.wheelie) * (1 - Math.exp(-5.5 * dt));
      if (state.wheelie > 1.5) crash('Looping - zu weit zurueckgelehnt');

      // Wheelie und Stoppie zaehlen: gehaltene Tricks geben Punkte, sobald sie
      // wieder sauber auf beiden Raedern stehen.
      if (state.wheelie > 0.6 && spd > 2) state.wheelieT += dt;
      else if (state.wheelieT > 0) {
        if (state.wheelieT > 0.9) emit('onWheelie', state.wheelieT);
        state.wheelieT = 0;
      }
      const stoppieNow = brake && state.weight > 0.3 && spd > 3.5;
      state.stoppie += ((stoppieNow ? 1 : 0) - state.stoppie) * (1 - Math.exp(-9 * dt));
      if (state.stoppie > 0.6) state.stoppieT += dt;
      else if (state.stoppieT > 0) {
        if (state.stoppieT > 0.55) emit('onStoppie', state.stoppieT);
        state.stoppieT = 0;
      }

      // Abheben: physikalisch, wenn die Kuppe schneller wegfaellt, als die
      // Schwerkraft das Bike auf dem Boden halten kann (v^2 * Kuppenkruemmung
      // > g). Ein gleichmaessiges Gefaelle hebt damit nicht mehr ab.
      state.pos.y = groundH;
      state.vy = state.surfVy;
      state.pitch = state.slope + state.wheelie * 0.35;
      state.groundCool = Math.max(0, state.groundCool - dt);
      const look = 2.2 + Math.abs(state.speed) * 0.06;
      const hAhead = groundHeight(state.pos.x + fx * look, state.pos.z + fz * look);
      const slopeAhead = Math.atan2(hAhead - groundH, look);
      const crest = (state.slope - slopeAhead) / look;
      const v2 = state.speed * state.speed;
      // Nur echte Kanten heben ab: die Kuppe muss deutlich tiefer liegen als die
      // verlaengerte Linie. Ueber Wellen rollt das Bike, statt dauernd zu huepfen.
      const drop = (groundH + Math.tan(state.slope) * look) - hAhead;
      // Zusatzprobe ueber 5 m: eine Welle liegt dahinter schon wieder auf
      // gleicher Hoehe, eine echte Kante faellt weiter ab. Ohne das hüpfte das
      // Bike auf jeder Welle.
      const far = 5.0;
      const bigDrop = (groundH + Math.tan(state.slope) * far)
        - groundHeight(state.pos.x + fx * far, state.pos.z + fz * far);
      if (state.groundCool <= 0 && Math.abs(state.speed) > 5 && state.surfVy > 0.7
        && v2 * crest > G * 0.85 && drop > 0.38 && bigDrop > 0.65) {
        state.grounded = false;
        state.vy = clamp(state.surfVy, 0.4, 4.2);
        state.airT = 0;
        state.airYaw = 0;
        state.pitchVel = 0.3 + Math.max(0, state.slope) * 0.8;
        state.roll = 0; state.rollVel = 0;
        state.suspF = 0; state.suspR = 0;
        state.suspVF = -1.5; state.suspVR = -1.5;
        emit('onTakeoff', 0);
        return;
      }

      suspension(dt, nFront, nRear);

      // Durchschlagen: ein Stoss, keine Dauerbremse. Frueher wurde hier in jedem
      // 1/120-s-Schritt 30 % Tempo abgezogen, solange die Feder auf Block lag -
      // daher das extreme Abbremsen nach jeder Landung.
      const bottom = state.suspF >= SPEC.travel * 1.02 || state.suspR >= SPEC.travel * 1.02;
      if (bottom && !state.bottomed) {
        state.bottomed = true;
        state.speed *= 0.965;
      } else if (!bottom && state.suspF < SPEC.travel * 0.85 && state.suspR < SPEC.travel * 0.85) {
        state.bottomed = false;
      }
    }

    // ------------------------------------------------------ zusammenfuehren
    if (!state.grounded) {
      // Radhoehen im Flug mitziehen: standen sie noch vom Absprung, lag das
      // Bike beim naechsten Schritt schon wieder auf und sprang nur 2 Frames.
      updateContact();
      const groundH = Math.max(groundHeight(state.pos.x, state.pos.z), (contact.hr + contact.hf) * 0.5);
      if (state.pos.y <= groundH) {
        state.pos.y = groundH;
        landing(inp, trackInfo(state.pos.x, state.pos.z), mu);
      }
    }

    // Arena-Begrenzung
    const bx = ARENA_X - 1.2, bz = ARENA_Z - 1.2;
    if (Math.abs(state.pos.x) > bx || Math.abs(state.pos.z) > bz) {
      state.pos.x = clamp(state.pos.x, -bx, bx);
      state.pos.z = clamp(state.pos.z, -bz, bz);
      if (Math.abs(state.speed) > 9) crash('Bande getroffen');
      state.speed *= 0.2;
    }

    // Sicherungspunkt fuer den Respawn
    safeTimer += dt;
    if (safeTimer > 0.4 && state.onTrack && Math.abs(state.speed) > 3) {
      safeTimer = 0;
      lastSafe.copy(state.pos);
    }
  }

  spawn();

  return {
    state,
    contact,
    step,
    reset: spawn,
    respawn,
    spec: SPEC,
  };
}
