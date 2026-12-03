// The four staged scenes behind ?shot=start|hairpin|boost|end. Each one sets
// the real race state to a chosen moment — grid, hairpin, boost straight,
// results — and then freezes it, so the same seed always gives the same
// frame. Nothing here is faked art: the cars sit on the real track, at real
// race distances, with the real HUD.
import { RACE } from './config.js';
import { mulberry32, range } from './random.js';
import { pointAtDistance } from './track.js';
import { STATE_COUNTDOWN, STATE_FINISHED, STATE_RACING, resetRace } from './race.js';
import { placeCarOnTrack } from './vehicle.js';

function placeField(race, placements) {
  // placements: [{ name, dist, lateral, speed }] — dist is arc distance
  // past the start line within the car's current lap.
  for (const car of race.cars) {
    const spot = placements.find((p) => p.name === car.name || (p.name === 'YOU' && car.isPlayer));
    if (!spot) continue;
    const lapBase = (spot.lap - 1) * race.track.length;
    placeCarOnTrack(race.track, car, spot.dist, spot.lateral, spot.speed);
    car.progress = lapBase + spot.dist;
    car.lap = spot.lap;
    car.lapStart = spot.lapStart ?? 0;
    car.bestLap = spot.bestLap ?? null;
    car.lapTimes = spot.lapTimes ?? [];
  }
}

function laySkidCrescent(race) {
  // A crescent of skid marks wrapping the hairpin: the drift that just
  // happened there, still on the tarmac.
  const rng = mulberry32(race.seed + 31);
  const apex = race.track.hairpinDist;
  for (let d = -150; d < 40; d += 7) {
    const spot = pointAtDistance(race.track, apex + d);
    const px = -Math.sin(spot.angle);
    const py = Math.cos(spot.angle);
    for (const side of [-7, 7]) {
      race.fx.skids.push({
        x: spot.x + px * side + (rng() - 0.5) * 3,
        y: spot.y + py * side + (rng() - 0.5) * 3,
        life: 5, maxLife: 6,
      });
    }
  }
}

function puffSmoke(race, car, count) {
  const rng = mulberry32(race.seed + 47);
  for (let i = 0; i < count; i += 1) {
    race.fx.smoke.push({
      x: car.x + range(rng, -26, 6), y: car.y + range(rng, -16, 16),
      vx: range(rng, -14, 14), vy: range(rng, -14, 14),
      life: 0.6, maxLife: 0.7, size: range(rng, 4, 9), color: car.color,
    });
  }
}

function puffSpray(race, car, count) {
  // Pale water thrown off a wet car's rear wheels.
  const rng = mulberry32(race.seed + 53);
  for (let i = 0; i < count; i += 1) {
    race.fx.spray.push({
      x: car.x + range(rng, -30, 2), y: car.y + range(rng, -18, 18),
      vx: range(rng, -40, 20), vy: range(rng, -40, 20),
      life: 0.4, maxLife: 0.4, size: range(rng, 2, 4.5),
    });
  }
}

export function stageShot(name, race) {
  resetRace(race, 0);
  race.frozen = true;
  if (name === 'hairpin') {
    // The money shot: lap 2, tide HIGH (raceTime 24.2), the player diving
    // inside JADE at the flooded hairpin — full drift, wet sheen, spray.
    race.state = STATE_RACING;
    race.raceTime = 24.2;
    race.tideFlashT = 1.5;
    const apex = race.track.hairpinDist;
    placeField(race, [
      { name: 'NOVA', lap: 2, dist: apex + 150, lateral: -18, speed: 205, lapTimes: [16.0], bestLap: 16.0, lapStart: 16.0 },
      { name: 'JADE', lap: 2, dist: apex - 25, lateral: 20, speed: 230, lapTimes: [16.4], bestLap: 16.4, lapStart: 16.4 },
      { name: 'YOU', lap: 2, dist: apex - 45, lateral: -22, speed: 225, lapTimes: [16.1], bestLap: 16.1, lapStart: 16.1 },
      { name: 'ROSE', lap: 2, dist: apex - 180, lateral: -20, speed: 250, lapTimes: [16.5], bestLap: 16.5, lapStart: 16.5 },
      { name: 'AZURE', lap: 2, dist: apex - 280, lateral: 24, speed: 262, lapTimes: [16.9], bestLap: 16.9, lapStart: 16.9 },
      { name: 'ASH', lap: 2, dist: apex - 390, lateral: -22, speed: 268, lapTimes: [17.2], bestLap: 17.2, lapStart: 17.2 },
    ]);
    const player = race.player;
    player.drifting = true;
    player.charging = true;
    player.meter = 78;
    player.wet = true;
    player.heading += 0.5;
    laySkidCrescent(race);
    puffSmoke(race, player, 26);
    puffSpray(race, player, 30);
    const jade = race.cars.find((c) => c.name === 'JADE');
    if (jade) {
      jade.wet = true;
      puffSpray(race, jade, 18);
    }
    return;
  }
  if (name === 'boost') {
    // Final lap, flat out on the straight: the player boosting past NOVA
    // for the lead, JADE right behind — the overtake, not a lonely run.
    race.state = STATE_RACING;
    race.raceTime = 43.5;
    race.finalLapT = 2.5;
    const pad = race.track.pads[1];
    placeField(race, [
      { name: 'NOVA', lap: 3, dist: pad + 60, lateral: -18, speed: 432, lapTimes: [16.0, 15.3], bestLap: 15.3, lapStart: 31.3 },
      { name: 'YOU', lap: 3, dist: pad + 10, lateral: 16, speed: 445, lapTimes: [16.1, 15.4], bestLap: 15.4, lapStart: 31.5 },
      { name: 'JADE', lap: 3, dist: pad - 70, lateral: -20, speed: 440, lapTimes: [16.4, 15.6], bestLap: 15.6, lapStart: 32.0 },
      { name: 'ROSE', lap: 3, dist: pad - 190, lateral: -22, speed: 425, lapTimes: [16.5, 15.8], bestLap: 15.8, lapStart: 32.3 },
      { name: 'AZURE', lap: 3, dist: pad - 300, lateral: 22, speed: 418, lapTimes: [16.9, 15.9], bestLap: 15.9, lapStart: 32.8 },
      { name: 'ASH', lap: 3, dist: pad - 420, lateral: -20, speed: 410, lapTimes: [17.2, 16.1], bestLap: 16.1, lapStart: 33.3 },
    ]);
    const player = race.player;
    player.boosting = true;
    player.meter = 62;
    player.forwardSpeed = 445;
    player.speed = 445;
    return;
  }
  if (name === 'end') {
    race.state = STATE_FINISHED;
    race.raceTime = 46.9;
    race.finishBannerT = 0;
    const total = race.track.length * RACE.laps;
    const times = { YOU: 46.9, NOVA: 47.5, JADE: 48.1, ROSE: 48.6, AZURE: 49.0, ASH: 49.4 };
    for (const car of race.cars) {
      const key = car.isPlayer ? 'YOU' : car.name;
      const slot = race.cars.indexOf(car);
      car.finished = true;
      car.finishTime = times[key];
      car.lap = RACE.laps;
      car.progress = total;
      car.bestLap = 15.4 + slot * 0.3;
      car.lapTimes = [16.1, 15.4, 15.4];
      // Park the field just past the line, spread across the straight.
      placeCarOnTrack(race.track, car, 40 + slot * 45, slot % 2 === 0 ? -20 : 20, 0);
      car.progress = total;
    }
    race.player.bestLap = 15.4;
    race.player.lapTimes = [16.1, 15.4, 15.4];
    const rng = mulberry32(race.seed + 77);
    const colors = ['#ffd21f', '#ff4d2e', '#2e7dff', '#2fd672', '#ff5fa2', '#29d3e8'];
    for (let i = 0; i < 220; i += 1) {
      race.fx.confetti.push({
        x: range(rng, 80, 1200), y: range(rng, -40, 260),
        vx: range(rng, -24, 24), vy: range(rng, 40, 130),
        life: range(rng, 2.5, 4.5), maxLife: 4.5,
        color: colors[i % colors.length], rot: range(rng, 0, Math.PI * 2),
        vr: range(rng, -4, 4), size: range(rng, 4, 8),
      });
    }
    return;
  }
  // start: the countdown grid, two lights lit.
  race.state = STATE_COUNTDOWN;
  race.countdownT = 1.5;
  race.lastLight = 2;
  race.raceTime = 0;
}
