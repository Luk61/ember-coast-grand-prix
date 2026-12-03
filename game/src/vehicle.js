// One racing car: its state, and one fixed step of driving physics. The car
// carries a velocity vector and a heading separately, so a slide has a real
// slip angle: the heading points where the nose points, the velocity where the
// car is actually going, and grip pulls the two back together.
import { DRIFT, PHYSICS, RACE, TIDE } from './config.js';
import { clamp, wrapDistance } from './random.js';
import { nearestOnTrack, pointAtDistance } from './track.js';

export function createCar(spec, options = {}) {
  return {
    name: spec.name,
    shape: spec.shape,
    color: spec.color,
    dark: spec.dark,
    topSpeed: spec.topSpeed ?? spec.pace ?? 400,
    accel: spec.accel ?? 300,
    grip: spec.grip ?? 7.5,
    steerRate: spec.steerRate ?? 2.9,
    pace: spec.pace ?? spec.topSpeed,
    skill: spec.skill ?? 1,
    lane: spec.lane ?? 0,
    isPlayer: options.isPlayer ?? false,
    x: 0, y: 0, heading: 0, vx: 0, vy: 0,
    speed: 0, forwardSpeed: 0, lateralSpeed: 0, slipAngle: 0,
    meter: 0,
    boosting: false,
    drifting: false,
    charging: false,
    slipstream: false,
    wet: false,
    wetness: 0,
    offTrack: false,
    wallScrape: 0,
    padCooldown: 0,
    driftHold: 0,
    driftGrace: 0,
    lap: 1,
    progress: 0,
    lastDist: 0,
    lastIndex: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    finishTime: null,
    stuckTime: 0,
    reverseTimer: 0,
  };
}

// Put a car on the road at an arc distance (negative = behind the line) with a
// sideways offset, rolling at a speed along the road. Seeds lastDist/lastIndex
// from the grid spot itself, so the first progress step measures real movement
// instead of jumping from sample zero.
export function placeCarOnTrack(track, car, distance, lateral, speed) {
  const spot = pointAtDistance(track, distance);
  car.x = spot.x + spot.normal[0] * lateral;
  car.y = spot.y + spot.normal[1] * lateral;
  car.heading = spot.angle;
  car.vx = Math.cos(spot.angle) * speed;
  car.vy = Math.sin(spot.angle) * speed;
  car.lastDist = spot.dist;
  car.lastIndex = spot.index;
  car.progress = distance;
  car.speed = Math.abs(speed);
  car.forwardSpeed = speed;
}

// One physics step. `ctrl` is { throttle: 0|1, brake: 0|1, steer: -1..1,
// boost: bool }. `events` collects one-shot notes for sound and effects.
export function stepCar(car, ctrl, track, dt, events) {
  dt = Math.min(dt, 0.05);
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  // Left normal of the heading.
  const lx = -fy;
  const ly = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vl = car.vx * lx + car.vy * ly;

  // Steering turns the nose; authority fades at a standstill and flips when
  // the car rolls backwards.
  const authority = clamp(Math.abs(vf) / 70, 0, 1) * (vf < -1 ? -1 : 1);
  const slip = Math.atan2(vl, vf);
  const sliding = Math.abs(slip) > 0.18 && vf > 150;
  car.heading += ctrl.steer * car.steerRate * dt * authority * (sliding ? 1.12 : 1);

  // Re-split the velocity against the new heading.
  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  const nlx = -nfy;
  const nly = nfx;
  vf = car.vx * nfx + car.vy * nfy;
  vl = car.vx * nlx + car.vy * nly;
  car.slipAngle = Math.atan2(vl, vf);

  // Where the car sits on the road, before it moves.
  const near = nearestOnTrack(track, car.x, car.y, car.lastIndex);
  car.offTrack = Math.abs(near.lateral) > RACE.roadHalf;

  // Drift-to-charge: a real slide, fast, sideways, sustained, on the tarmac,
  // and not while boosting or scraping the wall. A short grace keeps a slide
  // alive through a steering correction instead of resetting the meter.
  const driftNow = Math.abs(car.slipAngle) >= DRIFT.slipMin
    && Math.abs(car.slipAngle) <= DRIFT.slipMax
    && vf > DRIFT.minSpeed
    && Math.abs(vl) > DRIFT.minLateralSpeed
    && !car.offTrack
    && !car.boosting
    && car.wallScrape <= 0;
  if (driftNow) {
    car.driftHold += dt;
    car.driftGrace = DRIFT.graceSeconds;
    if (car.driftHold >= DRIFT.holdSeconds) {
      if (!car.charging) {
        // Retroactive: the qualifying slide already earned its first moments.
        car.meter = clamp(car.meter + DRIFT.chargePerSecond * DRIFT.holdSeconds, 0, 100);
        car.charging = true;
      }
      // Wet tarmac charges the meter faster: the tide rewards the slide.
      // The bonus scales with wetness, so the ramped zone edges stay fair.
      const charge = DRIFT.chargePerSecond * (1 + (TIDE.wetChargeFactor - 1) * (car.wetness ?? 0));
      car.meter = clamp(car.meter + charge * dt, 0, 100);
    }
  } else if (car.driftGrace > 0) {
    car.driftGrace -= dt;
  } else {
    car.driftHold = 0;
    car.charging = false;
  }
  car.drifting = driftNow || (car.driftGrace > 0 && car.driftHold >= DRIFT.holdSeconds);

  // Grip drags the velocity back in line with the nose. A slide grips far
  // less, which is what lets it keep sliding. Wet tarmac grips less still,
  // scaled by wetness so the zone edges never snap the handling.
  const wetness = car.wetness ?? 0;
  const gripNow = (car.drifting ? PHYSICS.driftGrip : car.grip)
    * (1 - (1 - TIDE.wetGripFactor) * wetness);
  vl *= Math.exp(-gripNow * dt);

  // Boost: a faster ceiling while the meter drains; it ends the moment the
  // meter empties.
  if (ctrl.boost && car.meter > 0 && vf > 50) car.boosting = true;
  if (car.boosting) {
    car.meter -= RACE.boostDrainPerSecond * dt;
    if (car.meter <= 0) {
      car.meter = 0;
      car.boosting = false;
    }
  }

  // Pedals, then drag. Sand drags hard; the wall is not here yet.
  // Wet tarmac costs a little top speed, the price of the faster charge.
  const top = car.topSpeed * (car.boosting ? RACE.boostTopSpeedFactor : 1)
    * (1 - (1 - TIDE.wetTopSpeedFactor) * wetness);
  if (ctrl.throttle) {
    vf += car.accel * dt;
    if (vf > top) vf = top;
  }
  if (ctrl.brake) {
    vf -= PHYSICS.brakeDecel * dt;
    if (vf < -PHYSICS.reverseMax) vf = -PHYSICS.reverseMax;
  }
  const drag = PHYSICS.dragPerSecond + (car.offTrack ? PHYSICS.offTrackDragPerSecond : 0);
  vf *= Math.exp(-drag * dt);
  vl *= Math.exp(-drag * dt * 0.5);

  car.vx = nfx * vf + nlx * vl;
  car.vy = nfy * vf + nly * vl;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.forwardSpeed = vf;
  car.lateralSpeed = vl;
  car.speed = Math.hypot(car.vx, car.vy);
  if (car.padCooldown > 0) car.padCooldown -= dt;

  // Road edge and wall. The wall sits 20 px past the tarmac: running wide
  // onto the sand costs time first, and only then does the wall catch the car.
  // The bounce removes exactly the outward part of the velocity — v -= n*vn
  // with n the outward normal — and adds nothing back, so it can never
  // inject energy or fling a car across the map.
  const after = nearestOnTrack(track, car.x, car.y, near.index);
  car.lastIndex = after.index;
  car.lateral = after.lateral;
  const wallAt = RACE.roadHalf + RACE.wallExtra;
  if (Math.abs(after.lateral) > wallAt) {
    const ox = car.x - after.x;
    const oy = car.y - after.y;
    const len = Math.hypot(ox, oy) || 1;
    const nx = ox / len;
    const ny = oy / len;
    const vn = car.vx * nx + car.vy * ny;
    if (vn > 0) {
      car.vx -= nx * vn;
      car.vy -= ny * vn;
      if (vn > 60 && events) events.push({ type: 'scrape', car });
    }
    car.x = after.x + nx * wallAt;
    car.y = after.y + ny * wallAt;
    car.wallScrape = 1;
  } else {
    car.wallScrape = Math.max(0, car.wallScrape - dt * 3);
  }

  // Boost pads on the main straight: a full pad is worth 45 meter.
  for (const pad of track.pads ?? []) {
    if (car.padCooldown <= 0 && Math.abs(wrapDistance(after.dist - pad, track.length)) < 45
      && Math.abs(after.lateral) < 42) {
      car.meter = clamp(car.meter + RACE.padBonus, 0, 100);
      car.padCooldown = 2;
      if (events) events.push({ type: 'pad', car });
    }
  }

  // Lap progress from centreline movement: forward adds, backward subtracts,
  // and a whole lap is one track length. The step is capped at what the car
  // could actually have travelled, so a nearest-sample snap across the
  // hairpin bowl can never jump the progress by a whole straight.
  let moved = wrapDistance(after.dist - car.lastDist, track.length);
  const maxStep = Math.max(60, car.speed) * dt + 30;
  if (moved > maxStep) moved = maxStep;
  else if (moved < -maxStep) moved = -maxStep;
  car.progress += moved;
  car.lastDist = after.dist;
  return after;
}

// Slipstream: a car tucked close behind a rival, both flat out, charges its
// meter from the tow. Called by the race, which can see the whole field.
export function applySlipstream(car, others, track) {
  car.slipstream = false;
  if (car.speed < DRIFT.slipstreamMinSpeed || car.boosting) return;
  for (const other of others) {
    if (other === car || other.finished) continue;
    const gap = other.progress - car.progress;
    if (gap > 0 && gap < DRIFT.slipstreamDistance && other.speed > DRIFT.slipstreamMinSpeed) {
      car.slipstream = true;
      car.meter = clamp(car.meter + DRIFT.slipstreamChargePerSecond / 60, 0, 100);
      return;
    }
  }
}
