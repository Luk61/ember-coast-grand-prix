// The race itself: the grid, the countdown, laps, positions, timing, and the
// particles that make speed visible. It knows nothing about the canvas or the
// speakers — the main loop reads its state and draws it, and its event list
// tells the sound module what just happened.
import { AI, GRID, GRID_COLUMN_OFFSET, GRID_ROW_SPACING, PLAYER_CARS, RACE, RIVALS, TIDE } from './config.js';
import { clamp, formatGap, mulberry32, range } from './random.js';
import { buildTrack, tideLevelAt, tideWetnessAt } from './track.js';
import { applySlipstream, createCar, placeCarOnTrack, stepCar } from './vehicle.js';

export const STATE_MENU = 'menu';
export const STATE_COUNTDOWN = 'countdown';
export const STATE_RACING = 'racing';
export const STATE_FINISHED = 'finished';

export function createRace(seed = 1) {
  const track = buildTrack();
  const race = {
    track,
    seed,
    rng: mulberry32(seed),
    state: STATE_MENU,
    cars: [],
    player: null,
    playerCarIndex: 0,
    countdownT: 0,
    lastLight: 0,
    raceTime: 0,
    paused: false,
    finishBannerT: 0,
    finalLapT: 0,
    goFlashT: 0,
    tideFlashT: 0,
    tideWasWet: false,
    events: [],
    fx: { skids: [], smoke: [], sparks: [], confetti: [], speedLines: [], spray: [] },
    allFinished: false,
  };
  resetRace(race, 0);
  return race;
}

export function resetRace(race, playerCarIndex) {
  const track = race.track;
  race.playerCarIndex = playerCarIndex;
  race.cars = [];
  race.state = STATE_MENU;
  race.countdownT = 0;
  race.lastLight = 0;
  race.raceTime = 0;
  race.paused = false;
  race.finishBannerT = 0;
  race.finalLapT = 0;
  race.goFlashT = 0;
  race.tideFlashT = 0;
  race.tideWasWet = false;
  race.events = [];
  race.fx = { skids: [], smoke: [], sparks: [], confetti: [], speedLines: [], spray: [] };
  race.allFinished = false;
  const rivalByName = new Map(RIVALS.map((r) => [r.name, r]));
  GRID.forEach((slot, i) => {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const distance = -(45 + row * GRID_ROW_SPACING);
    const lateral = col === 0 ? -GRID_COLUMN_OFFSET : GRID_COLUMN_OFFSET;
    let car;
    if (slot === 'YOU') {
      car = createCar(PLAYER_CARS[playerCarIndex], { isPlayer: true });
    } else {
      car = createCar(rivalByName.get(slot));
    }
    placeCarOnTrack(track, car, distance, lateral, 0);
    race.cars.push(car);
    if (car.isPlayer) race.player = car;
  });
}

export function startRace(race) {
  resetRace(race, race.playerCarIndex);
  race.state = STATE_COUNTDOWN;
  race.countdownT = 0;
  race.lastLight = 0;
}

export function standings(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

export function playerPosition(race) {
  return standings(race).indexOf(race.player) + 1;
}

// The rival closest to the player on the road, for the gap callout pill.
export function nearestRival(race) {
  const player = race.player;
  let best = null;
  let bestGap = Infinity;
  for (const car of race.cars) {
    if (car === player || car.finished) continue;
    const gap = car.progress - player.progress;
    if (Math.abs(gap) < Math.abs(bestGap)) {
      bestGap = gap;
      best = car;
    }
  }
  if (!best) return null;
  const speed = Math.max(60, player.speed);
  return { car: best, gapSeconds: bestGap / speed, ahead: bestGap > 0 };
}

export function lapProgress(race, car) {
  return car.progress;
}

function lapCompleted(race, car) {
  const lapTime = race.raceTime - car.lapStart;
  car.lapTimes.push(lapTime);
  if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
  car.lapStart = race.raceTime;
  car.lap += 1;
  if (car.isPlayer) {
    race.events.push({ type: 'lap', car, lapTime });
    if (car.lap === RACE.laps) race.finalLapT = 2.5;
  }
  if (car.lap > RACE.laps) {
    car.finished = true;
    car.finishTime = race.raceTime;
    if (car.isPlayer) {
      race.events.push({ type: 'finish', car });
      race.finishBannerT = 1.1;
      spawnConfetti(race);
    }
  }
}

function spawnConfetti(race) {
  const rng = mulberry32(race.seed + 77);
  const colors = ['#ffd21f', '#ff4d2e', '#2e7dff', '#2fd672', '#ff5fa2', '#29d3e8'];
  for (let i = 0; i < 220; i += 1) {
    race.fx.confetti.push({
      x: range(rng, 80, 1200), y: range(rng, -40, 200),
      vx: range(rng, -24, 24), vy: range(rng, 40, 130),
      life: range(rng, 2.5, 4.5), maxLife: 4.5,
      color: colors[i % colors.length], rot: range(rng, 0, Math.PI * 2),
      vr: range(rng, -4, 4), size: range(rng, 4, 8),
    });
  }
}

function spawnEffects(race, car, dt) {
  const fx = race.fx;
  if (car.drifting && car.forwardSpeed > 120) {
    // Skid marks stay on the tarmac where the rear wheels slid.
    const bx = Math.cos(car.heading);
    const by = Math.sin(car.heading);
    const rx = car.x - bx * 12;
    const ry = car.y - by * 12;
    const px = -by;
    const py = bx;
    for (const side of [-7, 7]) {
      fx.skids.push({ x: rx + px * side, y: ry + py * side, life: 6, maxLife: 6 });
    }
    if (fx.skids.length > 500) fx.skids.splice(0, fx.skids.length - 500);
    // Drift smoke is small and faint, so it never hides the cars.
    for (let i = 0; i < 2; i += 1) {
      fx.smoke.push({
        x: rx + (race.rng() - 0.5) * 14, y: ry + (race.rng() - 0.5) * 14,
        vx: (race.rng() - 0.5) * 20 - car.vx * 0.08,
        vy: (race.rng() - 0.5) * 20 - car.vy * 0.08,
        life: 0.7, maxLife: 0.7, size: range(race.rng, 4, 9), color: car.color,
      });
    }
    if (fx.smoke.length > 320) fx.smoke.splice(0, fx.smoke.length - 320);
  }
  if (car.boosting) {
    const bx = Math.cos(car.heading);
    const by = Math.sin(car.heading);
    fx.smoke.push({
      x: car.x - bx * 20, y: car.y - by * 20,
      vx: -bx * 60 + (race.rng() - 0.5) * 30,
      vy: -by * 60 + (race.rng() - 0.5) * 30,
      life: 0.35, maxLife: 0.35, size: range(race.rng, 5, 10), color: '#ff7a1a',
    });
  }
  // Tide spray: a wet car at speed throws pale water off its rear wheels.
  if (car.wet && car.speed > 120) {
    const bx = Math.cos(car.heading);
    const by = Math.sin(car.heading);
    for (let i = 0; i < 2; i += 1) {
      fx.spray.push({
        x: car.x - bx * 16 + (race.rng() - 0.5) * 16,
        y: car.y - by * 16 + (race.rng() - 0.5) * 16,
        vx: -bx * 50 + (race.rng() - 0.5) * 40,
        vy: -by * 50 + (race.rng() - 0.5) * 40,
        life: 0.4, maxLife: 0.4, size: range(race.rng, 2, 4.5),
      });
    }
    if (fx.spray.length > 240) fx.spray.splice(0, fx.spray.length - 240);
  }
  if (car.wallScrape > 0 && car.speed > 100 && race.rng() < 0.6) {
    fx.sparks.push({
      x: car.x + (race.rng() - 0.5) * 20, y: car.y + (race.rng() - 0.5) * 20,
      vx: (race.rng() - 0.5) * 160, vy: (race.rng() - 0.5) * 160,
      life: 0.35, maxLife: 0.35,
    });
  }
}

function ageFx(race, dt) {
  const fx = race.fx;
  const age = (list, rate = 1) => {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.life -= dt * rate;
      if (p.x !== undefined && p.vx !== undefined) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.vy !== undefined && p.life > 0 && list === fx.confetti) p.vy += 30 * dt;
      }
      if (p.rot !== undefined) p.rot += p.vr * dt;
      if (p.life <= 0) list.splice(i, 1);
    }
  };
  age(fx.smoke);
  age(fx.sparks);
  age(fx.confetti);
  age(fx.speedLines);
  age(fx.spray);
  for (let i = fx.skids.length - 1; i >= 0; i -= 1) {
    fx.skids[i].life -= dt;
    if (fx.skids[i].life <= 0) fx.skids.splice(i, 1);
  }
}

// One race step. `playerCtrl` is the player's input; rivals drive themselves.
// In 'finished' the world keeps rolling behind the results panel until every
// car has crossed the line, so the standings can show real times.
export function updateRace(race, playerCtrl, aiDrive, dt) {
  dt = Math.min(dt, 0.05);
  race.events = [];
  if (race.paused || race.state === STATE_MENU) {
    ageFx(race, dt);
    return;
  }
  if (race.state === STATE_COUNTDOWN) {
    race.countdownT += dt;
    const light = Math.min(3, Math.floor(race.countdownT) + 1);
    if (light > race.lastLight) {
      race.lastLight = light;
      race.events.push({ type: 'beep', light });
    }
    if (race.countdownT >= 3) {
      race.state = STATE_RACING;
      race.raceTime = 0;
      race.goFlashT = 0.9;
      for (const car of race.cars) car.lapStart = 0;
      race.events.push({ type: 'go' });
    }
    ageFx(race, dt);
    return;
  }
  if (race.state !== STATE_RACING && race.state !== STATE_FINISHED) return;

  race.raceTime += dt;
  if (race.goFlashT > 0) race.goFlashT -= dt;
  if (race.finalLapT > 0) race.finalLapT -= dt;
  if (race.finishBannerT > 0) race.finishBannerT -= dt;
  if (race.tideFlashT > 0) race.tideFlashT -= dt;

  // The tide, from the race clock: when it comes in, the low sections go
  // wet for every car at once, and the banner calls it out.
  const tideLevel = tideLevelAt(race.raceTime);
  const tideWet = tideLevel > TIDE.wetThreshold;
  if (tideWet && !race.tideWasWet) race.tideFlashT = 2.0;
  race.tideWasWet = tideWet;

  for (const car of race.cars) {
    if (car.finished) continue;
    let ctrl;
    if (car.isPlayer) {
      ctrl = race.state === STATE_FINISHED ? { throttle: 0, brake: 1, steer: 0, boost: false } : playerCtrl;
    } else {
      ctrl = aiDrive(car, race, race.track, dt);
    }
    // Wet here means on a flooded section right now; the physics reads it.
    // Wetness ramps at the zone edges, and wet (for spray) is past halfway.
    const wetness = tideWetnessAt(car.lastDist, tideLevel);
    car.wetness = wetness;
    car.wet = wetness > 0.5;
    const beforeLap = car.lap;
    stepCar(car, ctrl, race.track, dt, race.events);
    applySlipstream(car, race.cars, race.track);
    spawnEffects(race, car, dt);
    if (car.progress >= race.track.length * car.lap) lapCompleted(race, car);
    if (car.isPlayer && beforeLap !== car.lap && car.lap > RACE.laps) {
      // Player crossed the line: rivals get projected times so the panel
      // can show a full standings at once.
      for (const other of race.cars) {
        if (other.finished || other === car) continue;
        const remaining = RACE.laps * race.track.length - other.progress;
        other.finishTime = race.raceTime + remaining / Math.max(120, other.speed || 200);
        other.projected = true;
      }
    }
  }
  race.allFinished = race.cars.every((car) => car.finished);
  ageFx(race, dt);
}

// Projected finish times for rivals still on track when the player finishes.
export function finalStandings(race) {
  return standings(race).map((car) => ({
    name: car.name,
    color: car.color,
    isPlayer: car.isPlayer,
    time: car.finished ? car.finishTime : car.finishTime,
    projected: !!car.projected,
  }));
}

export { formatGap };
