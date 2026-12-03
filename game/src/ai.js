// The AI drivers: each one chases a point on the racing line ahead of it,
// brakes for corners it can see coming, and paces itself against the player
// so the field stays close for the whole race instead of spreading out.
import { AI } from './config.js';
import { clamp, wrapAngle } from './random.js';
import { curvatureAhead, pointAtDistance, tideLevelAt, tideWetnessAt } from './track.js';

export function driveAI(car, race, track, dt) {
  const ctrl = { throttle: 1, brake: 0, steer: 0, boost: false };

  // Stuck recovery: if the car has barely moved for a second, reverse out
  // for a beat, then carry on.
  if (car.reverseTimer > 0) {
    car.reverseTimer -= dt;
    return { throttle: 0, brake: 1, steer: -car.stuckSteer, boost: false };
  }
  if (car.speed < AI.stuckSpeed) {
    car.stuckTime += dt;
    if (car.stuckTime > AI.stuckSeconds) {
      car.stuckTime = 0;
      car.reverseTimer = AI.reverseSeconds;
      car.stuckSteer = ctrl.steer;
      return { throttle: 0, brake: 1, steer: 0, boost: false };
    }
  } else {
    car.stuckTime = 0;
  }

  // Aim at the racing line ahead: further ahead the faster the car goes,
  // on the side of the road this driver prefers — unless a rival is right
  // in front on the same line, in which case it swings to the other side
  // to get past instead of sitting in a queue.
  let lane = car.lane;
  for (const other of race.cars) {
    if (other === car) continue;
    const gap = other.progress - car.progress;
    if (gap > 0 && gap < 170 && other.speed < car.speed - 10
      && Math.abs((other.lateral ?? 0) - (car.lateral ?? 0)) < 36) {
      lane = -car.lane;
      break;
    }
  }
  const ahead = AI.lookAheadBase + car.speed * AI.lookAheadSpeed;
  const target = pointAtDistance(track, car.lastDist + ahead);
  const aimX = target.x + target.normal[0] * lane;
  const aimY = target.y + target.normal[1] * lane;
  const want = Math.atan2(aimY - car.y, aimX - car.x);
  ctrl.steer = clamp(wrapAngle(want - car.heading) * 2.4, -1, 1);
  car.stuckSteer = ctrl.steer;

  // Brake before corners: read the sharpest bend in a window that grows
  // with speed, and cap the speed for it. Gentle bends stay flat out.
  // Wet tarmac needs a slower entry: scale the cap down by up to ~16%
  // (sqrt of the 0.7 wet grip factor) in proportion to wetness.
  const window = Math.max(AI.cornerWindowBase, car.speed * AI.cornerWindowSpeed + AI.cornerWindowExtra);
  const curve = curvatureAhead(track, car.lastDist, window);
  let cap = car.pace;
  if (curve > AI.curveTight) cap = AI.capTight;
  else if (curve > AI.curveMedium) cap = AI.capMedium;
  else if (curve > AI.curveGentle) cap = AI.capGentle;
  const wetness = tideWetnessAt(car.lastDist, tideLevelAt(race.raceTime));
  cap *= 1 - 0.16 * wetness;

  // Bounded rubber-band, measured against the race leader: a car a long
  // way behind the leader runs faster, and a leader pulling clear is reined
  // back, so the pack never strings out. The pull grows with the gap up to
  // its cap, so a car half a lap down still has to drive to catch up — the
  // band shapes the race without deciding it.
  const ordered = [...race.cars].sort((a, b) => b.progress - a.progress);
  const leader = ordered[0];
  let band = 1;
  if (car === leader && ordered[1]) {
    const clear = car.progress - ordered[1].progress;
    if (clear > AI.rubberBandGap) band = 1 - (1 - AI.rubberBandAhead) * Math.min(1, clear / 600);
  } else if (leader) {
    const behind = leader.progress - car.progress;
    if (behind > AI.rubberBandGap) band = 1 + (AI.rubberBandBehind - 1) * Math.min(1, behind / 600);
  }
  cap *= band;
  cap *= car.skill;

  if (car.forwardSpeed > cap) {
    ctrl.throttle = 0;
    if (car.forwardSpeed > cap * 1.04) ctrl.brake = 1;
  }

  // Boost only on a straight with a full meter: it is for the run to the
  // line, not for scrubbing speed off in a corner.
  if (car.meter > AI.boostMeterThreshold && curve < AI.curveGentle && car.forwardSpeed > 200) {
    ctrl.boost = true;
  }
  return ctrl;
}
