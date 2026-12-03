// Everything the eye sees: the sunset coast, the road, the cars, the effects,
// the HUD in fixed margins off the road, and the menu and results screens.
// The camera holds the whole circuit in frame and pulls back a little at
// speed, so the track stays recognisable in every screenshot.
import { LIGHTHOUSE, PLAYER_CARS, RACE, TIDE, VIEW } from './config.js';
import { clamp, formatGap, formatTime, mulberry32, range } from './random.js';
import { nearestOnTrack, pointAtDistance, tideLevelAt, tideWetnessAt } from './track.js';
import { finalStandings, nearestRival, playerPosition, standings } from './race.js';

export const MENU_CARDS = [
  { x: 140, y: 200, w: 300, h: 270 },
  { x: 490, y: 200, w: 300, h: 270 },
  { x: 840, y: 200, w: 300, h: 270 },
];
export const MENU_START_BUTTON = { x: 510, y: 510, w: 260, h: 62 };

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function cameraFor(race) {
  const b = race.track.bounds;
  const pad = 120;
  const fit = Math.min(VIEW.width / (b.maxX - b.minX + pad * 2), VIEW.height / (b.maxY - b.minY + pad * 2));
  const speedFactor = clamp((race.player?.speed ?? 0) / 450, 0, 1);
  const zoom = fit * (1 - 0.07 * speedFactor);
  const focusX = lerp(race.track.centre.x, race.player ? race.player.x : race.track.centre.x, 0.15);
  const focusY = lerp(race.track.centre.y, race.player ? race.player.y : race.track.centre.y, 0.15);
  return { scale: zoom, ox: VIEW.width / 2 - focusX * zoom, oy: VIEW.height / 2 - focusY * zoom };
}

function toScreen(cam, x, y) {
  return [x * cam.scale + cam.ox, y * cam.scale + cam.oy];
}

function trackPath(ctx, track, cam) {
  ctx.beginPath();
  track.points.forEach(([x, y], i) => {
    const [sx, sy] = toScreen(cam, x, y);
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  });
  ctx.closePath();
}

function getDecor(race) {
  if (race._decor) return race._decor;
  const rng = mulberry32(race.seed + 5);
  const palms = [];
  const umbrellas = [];
  let guard = 0;
  while (palms.length < 16 && guard < 400) {
    guard += 1;
    const x = range(rng, 120, 1620);
    const y = range(rng, 180, 980);
    const near = nearestOnTrack(race.track, x, y, 0);
    if (Math.abs(near.lateral) < 85) continue;
    if (Math.hypot(x - LIGHTHOUSE.x, y - LIGHTHOUSE.y) < 90) continue;
    palms.push({ x, y, s: range(rng, 0.8, 1.25), lean: range(rng, -0.25, 0.25) });
  }
  umbrellas.push({ x: 1180, y: 560, color: '#ff5fa2' });
  umbrellas.push({ x: 1300, y: 640, color: '#ffd21f' });
  umbrellas.push({ x: 1080, y: 660, color: '#29d3e8' });
  race._decor = { palms, umbrellas };
  return race._decor;
}

function drawBackground(ctx, race, cam) {
  ctx.fillStyle = '#e9cd96';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // The sea, top-right, with two slow wave lines.
  ctx.fillStyle = '#1d4e89';
  ctx.beginPath();
  ctx.moveTo(VIEW.width, 0);
  ctx.lineTo(1020, 0);
  ctx.bezierCurveTo(1150, 90, 1120, 190, 1280, 260);
  ctx.lineTo(VIEW.width, 260);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(1080, 60);
  ctx.bezierCurveTo(1160, 100, 1200, 130, 1280, 150);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(1130, 140);
  ctx.bezierCurveTo(1190, 170, 1230, 190, 1280, 210);
  ctx.stroke();
  // Wet-sand lip where the beach meets the sea.
  ctx.strokeStyle = '#d9b878';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(1020, 0);
  ctx.bezierCurveTo(1150, 90, 1120, 190, 1280, 260);
  ctx.stroke();
  // Grass infield: the centreline shrunk toward its centre, twice.
  for (const [scale, color] of [[0.56, '#4d8a3f'], [0.4, '#5a9a48']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    race.track.points.forEach(([x, y], i) => {
      const px = race.track.centre.x + (x - race.track.centre.x) * scale;
      const py = race.track.centre.y + (y - race.track.centre.y) * scale;
      const [sx, sy] = toScreen(cam, px, py);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fill();
  }
  // Mowing stripes across the infield, clipped to its outline.
  ctx.save();
  ctx.beginPath();
  race.track.points.forEach(([x, y], i) => {
    const px = race.track.centre.x + (x - race.track.centre.x) * 0.56;
    const py = race.track.centre.y + (y - race.track.centre.y) * 0.56;
    const [sx, sy] = toScreen(cam, px, py);
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  });
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = -200; x < 1600; x += 150) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.rotate(0.5);
    ctx.fillRect(0, -400, 72, 1600);
    ctx.restore();
  }
  ctx.restore();
  drawLagoon(ctx, race, cam);
  const decor = getDecor(race);
  for (const palm of decor.palms) drawPalm(ctx, cam, palm);
  for (const um of decor.umbrellas) drawUmbrella(ctx, cam, um);
  drawGrandstand(ctx, race, cam);
  drawSponsorBoards(ctx, race, cam);
}

function drawLagoon(ctx, race, cam) {
  // The infield centrepiece: a turquoise lagoon with a sandy rim and a
  // tiny island, shaped by the circuit itself so it never touches the road.
  const cx = race.track.centre.x;
  const cy = race.track.centre.y;
  const scaledPath = (scale) => {
    ctx.beginPath();
    race.track.points.forEach(([x, y], i) => {
      const [sx, sy] = toScreen(cam, cx + (x - cx) * scale, cy + (y - cy) * scale);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
  };
  scaledPath(0.27);
  ctx.fillStyle = '#e8d5a0';
  ctx.fill();
  scaledPath(0.22);
  ctx.fillStyle = '#2fb3c9';
  ctx.fill();
  scaledPath(0.19);
  ctx.fillStyle = '#37c4d8';
  ctx.fill();
  // Island with two palms, and a short boardwalk to the shore.
  const [ix, iy] = toScreen(cam, cx - 30, cy + 10);
  const s = cam.scale;
  ctx.fillStyle = '#e8d5a0';
  ctx.beginPath();
  ctx.ellipse(ix, iy, 34 * s, 20 * s, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2f7d32';
  ctx.beginPath();
  ctx.ellipse(ix - 6 * s, iy - 8 * s, 10 * s, 5 * s, 0.6, 0, Math.PI * 2);
  ctx.ellipse(ix + 8 * s, iy - 4 * s, 9 * s, 4 * s, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a9804f';
  for (let i = 0; i < 5; i += 1) {
    const [bx, by] = toScreen(cam, cx + 120 + i * 26, cy + 78);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(0.5);
    ctx.fillRect(-11 * s, -4 * s, 22 * s, 8 * s);
    ctx.restore();
  }
}

function drawGrandstand(ctx, race, cam) {
  // Crowd stand outside the main straight, south side, past the wall so
  // the road never covers it, and clear of the HUD panels and help text.
  const s = cam.scale;
  const [x0, y0] = toScreen(cam, 860, 1000);
  const [x1, y1] = toScreen(cam, 1160, 1000);
  const w = x1 - x0;
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse((x0 + x1) / 2, y0 + 26 * s, w / 2, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a3f47';
  ctx.fillRect(x0, y0 - 26 * s, w, 26 * s);
  ctx.fillStyle = '#ffd21f';
  ctx.fillRect(x0, y0 - 30 * s, w, 4 * s);
  // The crowd: three rows of coloured dots, seeded so they never move.
  const rng = mulberry32(99);
  const colors = ['#ff5fa2', '#ffd21f', '#2fd672', '#29d3e8', '#f2f2f2', '#ff4d2e'];
  for (let row = 0; row < 3; row += 1) {
    for (let i = 0; i < 26; i += 1) {
      const dx = x0 + 8 + (i + 0.5) * ((w - 16) / 26);
      const dy = y0 - 6 * s - row * 8 * s;
      ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
      ctx.beginPath();
      ctx.arc(dx, dy, 2.6 * s + 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSponsorBoards(ctx, race, cam) {
  // Trackside advertising boards just outside the wall along the straight,
  // skipping the grandstand's span.
  const s = cam.scale;
  const colors = ['#29d3e8', '#ffd21f', '#ff5fa2', '#2fd672'];
  let i = 0;
  for (let x = 180; x <= 1120; x += 92) {
    if (x >= 840 && x <= 1180) continue;
    const [sx, sy] = toScreen(cam, x, 985);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(sx - 18 * s, sy - 5 * s, 36 * s, 10 * s);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(sx - 18 * s, sy + 3 * s, 36 * s, 2 * s);
    i += 1;
  }
}

function drawPalm(ctx, cam, palm) {
  const [x, y] = toScreen(cam, palm.x, palm.y);
  const s = cam.scale * palm.s;
  // Long directional shadow, same sun for every palm.
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.beginPath();
  ctx.ellipse(x + 9 * s, y + 3 * s, 13 * s, 4 * s, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a6a3b';
  ctx.lineWidth = Math.max(2, 4 * s);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + 8 * s * palm.lean * 4, y - 14 * s, x + 14 * s * palm.lean * 4, y - 22 * s);
  ctx.stroke();
  ctx.fillStyle = '#2f7d32';
  const topX = x + 14 * s * palm.lean * 4;
  const topY = y - 22 * s;
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + palm.lean;
    ctx.beginPath();
    ctx.ellipse(topX + Math.cos(a) * 10 * s, topY + Math.sin(a) * 5 * s, 12 * s, 4 * s, a, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawUmbrella(ctx, cam, um) {
  const [x, y] = toScreen(cam, um.x, um.y);
  const s = cam.scale;
  ctx.strokeStyle = '#7a5a30';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 16 * s);
  ctx.stroke();
  ctx.fillStyle = um.color;
  ctx.beginPath();
  ctx.moveTo(x - 13 * s, y - 14 * s);
  ctx.quadraticCurveTo(x, y - 28 * s, x + 13 * s, y - 14 * s);
  ctx.closePath();
  ctx.fill();
}

function drawRoad(ctx, race, cam, frame) {
  const track = race.track;
  // Border, then asphalt, then white edges left by a narrower asphalt pass.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  trackPath(ctx, track, cam);
  ctx.strokeStyle = '#20242a';
  ctx.lineWidth = RACE.roadWidth * cam.scale;
  ctx.stroke();
  trackPath(ctx, track, cam);
  ctx.strokeStyle = '#33373e';
  ctx.lineWidth = (RACE.roadWidth - 8) * cam.scale;
  ctx.stroke();
  // Centre dashes.
  trackPath(ctx, track, cam);
  ctx.strokeStyle = '#d8b13c';
  ctx.lineWidth = 3 * cam.scale;
  ctx.setLineDash([18 * cam.scale, 26 * cam.scale]);
  ctx.stroke();
  ctx.setLineDash([]);
  drawWetSheen(ctx, race, cam);
  drawStaticSkids(ctx, race, cam);
  drawCurbs(ctx, race, cam);
  drawStartLine(ctx, race, cam);
  drawGantry(ctx, race, cam);
  drawBoostPads(ctx, race, cam, frame);
  drawBrakingBoards(ctx, race, cam);
  drawLighthouse(ctx, race, cam, frame);
}

function drawWetSheen(ctx, race, cam) {
  // At high tide the flooded sections go dark and glossy, not pale: a dark
  // wet-asphalt wash plus a thin bright specular streak along the racing
  // line, fading out over the ramp at each zone edge so the wet never snaps.
  const level = tideLevelAt(race.raceTime);
  if (level <= TIDE.wetThreshold) return;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const [from, to] of TIDE.zones) {
    const start = from - TIDE.wetEdgeRamp;
    const end = to + TIDE.wetEdgeRamp;
    for (let d = start; d < end; d += 40) {
      const w = tideWetnessAt(d + 20, level);
      if (w <= 0) continue;
      const a = pointAtDistance(race.track, d);
      const b = pointAtDistance(race.track, d + 40);
      const [ax, ay] = toScreen(cam, a.x, a.y);
      const [bx, by] = toScreen(cam, b.x, b.y);
      ctx.strokeStyle = `rgba(16,22,30,${0.42 * w})`;
      ctx.lineWidth = (RACE.roadWidth - 10) * cam.scale;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.strokeStyle = `rgba(190,220,245,${0.30 * w})`;
      ctx.lineWidth = (RACE.roadWidth - 10) * cam.scale * 0.16;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }
}

function drawStaticSkids(ctx, race, cam) {
  // Old rubber already on the tarmac: two arcs, hairpin entry and sweeper.
  ctx.fillStyle = 'rgba(15,15,18,0.35)';
  const arcs = [[race.track.hairpinDist - 260, race.track.hairpinDist - 40], [1000, 1250]];
  for (const [from, to] of arcs) {
    for (let d = from; d < to; d += 12) {
      const spot = pointAtDistance(race.track, d);
      const px = -Math.sin(spot.angle);
      const py = Math.cos(spot.angle);
      for (const side of [-7, 7]) {
        const [sx, sy] = toScreen(cam, spot.x + px * side, spot.y + py * side);
        ctx.beginPath();
        ctx.arc(sx, sy, 2.6 * cam.scale + 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawGantry(ctx, race, cam) {
  // Start/finish gantry over the line: a checkered beam across the road,
  // posts at both edges, pennant flags. Local x runs along the road, so
  // the beam spans local y, just before the checkered line.
  const track = race.track;
  const spot = pointAtDistance(track, 0);
  const [sx, sy] = toScreen(cam, spot.x, spot.y);
  const s = cam.scale;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(spot.angle);
  const half = (RACE.roadHalf + 8) * s;
  for (let c = 0; c < 10; c += 1) {
    ctx.fillStyle = c % 2 === 0 ? '#f5f5f5' : '#111111';
    ctx.fillRect(-16 * s, -half + c * ((half * 2) / 10), 10 * s, (half * 2) / 10);
  }
  ctx.fillStyle = '#22262d';
  ctx.fillRect(-18 * s, -half - 14 * s, 14 * s, 14 * s);
  ctx.fillRect(-18 * s, half, 14 * s, 14 * s);
  ctx.fillStyle = '#ff4d2e';
  ctx.beginPath();
  ctx.moveTo(-18 * s, -half - 14 * s);
  ctx.lineTo(-30 * s, -half - 9 * s);
  ctx.lineTo(-18 * s, -half - 4 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd21f';
  ctx.beginPath();
  ctx.moveTo(-18 * s, half + 14 * s);
  ctx.lineTo(-30 * s, half + 9 * s);
  ctx.lineTo(-18 * s, half + 4 * s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function offsetPathPoints(track, cam, distance, lateral) {
  const spot = pointAtDistance(track, distance);
  return [spot.x + spot.normal[0] * lateral, spot.y + spot.normal[1] * lateral];
}

function drawCurbs(ctx, race, cam) {
  // Red-white apex curbs wrapping the hairpin, both edges.
  const track = race.track;
  const apex = track.hairpinDist;
  for (const side of [-1, 1]) {
    for (let d = -130; d < 130; d += 26) {
      const [x1, y1] = offsetPathPoints(track, cam, apex + d, side * (RACE.roadHalf - 4));
      const [x2, y2] = offsetPathPoints(track, cam, apex + d + 26, side * (RACE.roadHalf - 4));
      const [sx1, sy1] = toScreen(cam, x1, y1);
      const [sx2, sy2] = toScreen(cam, x2, y2);
      ctx.strokeStyle = (Math.floor((d + 130) / 26) % 2 === 0) ? '#e23b2e' : '#f5f5f5';
      ctx.lineWidth = 7 * cam.scale;
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();
    }
  }
}

function drawStartLine(ctx, race, cam) {
  const track = race.track;
  const spot = pointAtDistance(track, 0);
  ctx.save();
  const [sx, sy] = toScreen(cam, spot.x, spot.y);
  ctx.translate(sx, sy);
  ctx.rotate(spot.angle);
  const w = RACE.roadWidth * cam.scale;
  const cell = w / 8;
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f5f5' : '#111111';
      ctx.fillRect(-7 * cam.scale + r * 7 * cam.scale, -w / 2 + c * cell, 7 * cam.scale, cell);
    }
  }
  ctx.restore();
}

function drawBoostPads(ctx, race, cam, frame) {
  const pulse = 0.75 + 0.25 * Math.sin(frame * 0.12);
  for (const padDist of race.track.pads) {
    const spot = pointAtDistance(race.track, padDist);
    const [sx, sy] = toScreen(cam, spot.x, spot.y);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(spot.angle);
    const w = 64 * cam.scale;
    const h = 56 * cam.scale;
    ctx.shadowColor = '#29d3e8';
    ctx.shadowBlur = 22 * pulse;
    ctx.fillStyle = `rgba(41,211,232,${0.85 * pulse})`;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 8 * cam.scale);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#eafcff';
    ctx.font = `bold ${Math.max(14, 26 * cam.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('>>>', 0, 1);
    ctx.restore();
  }
}

function drawBrakingBoards(ctx, race, cam) {
  const track = race.track;
  // Staggered out from the road as well as along it, so the three boards
  // never stack on top of each other where the approach bends.
  const labels = [[380, '100', -62], [240, '50', -80], [110, '25', -98]];
  for (const [back, label, lateral] of labels) {
    const spot = pointAtDistance(track, track.hairpinDist - back);
    const x = spot.x + spot.normal[0] * lateral;
    const y = spot.y + spot.normal[1] * lateral;
    const [sx, sy] = toScreen(cam, x, y);
    ctx.fillStyle = '#141414';
    ctx.strokeStyle = '#f5f5f5';
    ctx.lineWidth = 2;
    const w = 30 * cam.scale + 14;
    const h = 22 * cam.scale + 8;
    ctx.beginPath();
    ctx.roundRect(sx - w / 2, sy - h / 2, w, h, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd21f';
    ctx.font = `bold ${Math.max(11, 15 * cam.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, sx, sy + 1);
  }
}

function drawLighthouse(ctx, race, cam, frame) {
  const [x, y] = toScreen(cam, LIGHTHOUSE.x, LIGHTHOUSE.y);
  const s = cam.scale;
  // Rotating beam, slow and soft.
  const beamAngle = frame * 0.01;
  ctx.save();
  ctx.translate(x, y - 34 * s);
  ctx.rotate(beamAngle);
  const grad = ctx.createLinearGradient(0, 0, 150 * s, 0);
  grad.addColorStop(0, 'rgba(255,240,170,0.35)');
  grad.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(150 * s, -14 * s);
  ctx.lineTo(150 * s, 14 * s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Tower: red-white bands, gallery, lamp.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x, y + 4 * s, 20 * s, 6 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const bands = ['#e23b2e', '#f5f5f5', '#e23b2e', '#f5f5f5'];
  for (let i = 0; i < 4; i += 1) {
    ctx.fillStyle = bands[i];
    const bw = (16 - i * 2) * s;
    const by = y - (8 + i * 11) * s;
    ctx.fillRect(x - bw / 2, by, bw, 11 * s);
  }
  ctx.fillStyle = '#222';
  ctx.fillRect(x - 11 * s, y - 54 * s, 22 * s, 6 * s);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(x, y - 58 * s, 5 * s, 0, Math.PI * 2);
  ctx.fill();
}

function drawCar(ctx, cam, car, frame, isPlayer) {
  const [x, y] = toScreen(cam, car.x, car.y);
  const s = cam.scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(car.heading);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(2 * s, 3 * s, 20 * s, 11 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Boost flame behind the car.
  if (car.boosting) {
    const flick = 1 + 0.25 * Math.sin(frame * 0.9);
    ctx.fillStyle = '#ff7a1a';
    ctx.beginPath();
    ctx.moveTo(-18 * s, -6 * s);
    ctx.lineTo((-18 - 16 * flick) * s, 0);
    ctx.lineTo(-18 * s, 6 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd21f';
    ctx.beginPath();
    ctx.moveTo(-18 * s, -3.5 * s);
    ctx.lineTo((-18 - 10 * flick) * s, 0);
    ctx.lineTo(-18 * s, 3.5 * s);
    ctx.closePath();
    ctx.fill();
  }
  // Wheels.
  ctx.fillStyle = '#141414';
  for (const [wx, wy] of [[10, -10], [10, 10], [-11, -10], [-11, 10]]) {
    ctx.fillRect(wx * s - 4 * s, wy * s - 3 * s, 8 * s, 6 * s);
  }
  // Body by silhouette: wedge = long pointed nose, coupe = boxy with a
  // cabin, prototype = wide with a big rear wing.
  ctx.fillStyle = car.color;
  ctx.strokeStyle = car.dark;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (car.shape === 'wedge') {
    ctx.moveTo(21 * s, 0);
    ctx.lineTo(8 * s, -9 * s);
    ctx.lineTo(-16 * s, -9 * s);
    ctx.lineTo(-19 * s, -5 * s);
    ctx.lineTo(-19 * s, 5 * s);
    ctx.lineTo(-16 * s, 9 * s);
    ctx.lineTo(8 * s, 9 * s);
    ctx.closePath();
  } else if (car.shape === 'coupe') {
    ctx.moveTo(17 * s, -8 * s);
    ctx.lineTo(19 * s, -4 * s);
    ctx.lineTo(19 * s, 4 * s);
    ctx.lineTo(17 * s, 8 * s);
    ctx.lineTo(-18 * s, 8 * s);
    ctx.lineTo(-18 * s, -8 * s);
    ctx.closePath();
  } else {
    ctx.moveTo(20 * s, -11 * s);
    ctx.lineTo(10 * s, -11 * s);
    ctx.lineTo(-14 * s, -11 * s);
    ctx.lineTo(-19 * s, -8 * s);
    ctx.lineTo(-19 * s, 8 * s);
    ctx.lineTo(-14 * s, 11 * s);
    ctx.lineTo(10 * s, 11 * s);
    ctx.lineTo(20 * s, 11 * s);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  // Windshield and roof.
  ctx.fillStyle = 'rgba(20,30,44,0.85)';
  if (car.shape === 'wedge') {
    ctx.beginPath();
    ctx.moveTo(10 * s, -6 * s);
    ctx.lineTo(2 * s, -6 * s);
    ctx.lineTo(-2 * s, 6 * s);
    ctx.lineTo(10 * s, 6 * s);
    ctx.closePath();
    ctx.fill();
  } else if (car.shape === 'coupe') {
    ctx.fillRect(-2 * s, -7 * s, 11 * s, 14 * s);
    ctx.fillStyle = car.dark;
    ctx.fillRect(-4 * s, -7 * s, 3 * s, 14 * s);
  } else {
    ctx.beginPath();
    ctx.moveTo(12 * s, -8 * s);
    ctx.lineTo(-2 * s, -8 * s);
    ctx.lineTo(-6 * s, 8 * s);
    ctx.lineTo(12 * s, 8 * s);
    ctx.closePath();
    ctx.fill();
    // Big rear wing.
    ctx.fillStyle = car.dark;
    ctx.fillRect(-22 * s, -13 * s, 5 * s, 26 * s);
  }
  // Headlights.
  ctx.fillStyle = '#fff6c8';
  ctx.beginPath();
  ctx.arc(17 * s, -5 * s, 1.8 * s, 0, Math.PI * 2);
  ctx.arc(17 * s, 5 * s, 1.8 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Drift glow: cyan ring while the meter charges.
  if (car.charging) {
    ctx.strokeStyle = 'rgba(41,211,232,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 26 * s, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (isPlayer) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 24 * s, 0, Math.PI * 2);
    ctx.stroke();
    // Marker triangle above the player.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x, y - 34 * s);
    ctx.lineTo(x - 6, y - 26 * s);
    ctx.lineTo(x + 6, y - 26 * s);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFx(ctx, race, cam) {
  const fx = race.fx;
  // Skid marks: dark, fading, laid on the tarmac.
  for (const skid of fx.skids) {
    const [x, y] = toScreen(cam, skid.x, skid.y);
    ctx.fillStyle = `rgba(15,15,18,${0.5 * (skid.life / skid.maxLife)})`;
    ctx.beginPath();
    ctx.arc(x, y, 3.2 * cam.scale + 1, 0, Math.PI * 2);
    ctx.fill();
  }
  // Smoke: small, faint, tinted by the car that made it.
  for (const p of fx.smoke) {
    const [x, y] = toScreen(cam, p.x, p.y);
    const a = 0.16 * (p.life / p.maxLife);
    ctx.fillStyle = p.color === '#ff7a1a' ? `rgba(255,122,26,${a + 0.12})` : `rgba(220,225,235,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, p.size * cam.scale, 0, Math.PI * 2);
    ctx.fill();
  }
  // Wall sparks.
  ctx.strokeStyle = '#ffd21f';
  ctx.lineWidth = 2;
  for (const p of fx.sparks) {
    const [x, y] = toScreen(cam, p.x, p.y);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - p.vx * 0.02 * cam.scale, y - p.vy * 0.02 * cam.scale);
    ctx.stroke();
  }
  // Tide spray: pale blue-white water thrown off wet wheels.
  for (const p of fx.spray) {
    const [x, y] = toScreen(cam, p.x, p.y);
    const a = 0.5 * (p.life / p.maxLife);
    ctx.fillStyle = `rgba(190,225,245,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, p.size * cam.scale, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSpeedLines(ctx, race, cam, frame) {
  const player = race.player;
  if (!player || player.speed < 300) return;
  const count = player.boosting ? 14 : 8;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < count; i += 1) {
    const seed = (frame * 7 + i * 137) % 1000;
    const angle = (seed / 1000) * Math.PI * 2;
    const dist = 260 + (seed % 160);
    const x = player.x + Math.cos(angle) * dist;
    const y = player.y + Math.sin(angle) * dist;
    const [sx, sy] = toScreen(cam, x, y);
    const len = 26 + (seed % 30);
    const dir = Math.atan2(player.vy, player.vx);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(dir) * len, sy + Math.sin(dir) * len);
    ctx.stroke();
  }
}

function drawNameTags(ctx, race, cam) {
  if (race.state !== 'racing' && race.state !== 'finished') return;
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (const car of race.cars) {
    if (car.isPlayer) continue;
    const [x, y] = toScreen(cam, car.x, car.y);
    ctx.fillStyle = 'rgba(10,12,16,0.75)';
    const w = ctx.measureText(car.name).width + 12;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 52 * cam.scale - 4, w, 16, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.name, x, y - 52 * cam.scale + 11);
  }
}

function drawGapPill(ctx, race, cam) {
  const rival = nearestRival(race);
  if (!rival || race.state !== 'racing') return;
  // Fixed under the time panel, so it can never cover a car or a board.
  const pos = standings(race).indexOf(rival.car) + 1;
  const text = `P${pos} ${rival.car.name} ${formatGap(rival.gapSeconds)}`;
  ctx.font = 'bold 13px sans-serif';
  const w = ctx.measureText(text).width + 18;
  const py = 88;
  ctx.fillStyle = rival.ahead ? 'rgba(10,12,16,0.8)' : 'rgba(20,80,60,0.85)';
  ctx.beginPath();
  ctx.roundRect(640 - w / 2, py, w, 22, 11);
  ctx.fill();
  ctx.fillStyle = rival.ahead ? '#ffd21f' : '#7dffb0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 640, py + 11);
  ctx.textBaseline = 'alphabetic';
}

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(18,20,26,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
}

function drawHUD(ctx, race) {
  const player = race.player;
  const pos = playerPosition(race);
  const speedKmh = Math.round(Math.abs(player.forwardSpeed) * RACE.kmhPerSpeed);
  // Top-left: lap and position.
  panel(ctx, 16, 14, 212, 76);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 30, 46);
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#ffd21f';
  ctx.fillText(`POS  P${pos}/6`, 30, 74);
  // Top-centre: race time and best lap.
  panel(ctx, 490, 14, 300, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(formatTime(race.raceTime), 640, 42);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#ffd21f';
  ctx.fillText(`BEST LAP  ${formatTime(player.bestLap)}`, 640, 66);
  // Top-right: speed and boost.
  panel(ctx, 1054, 14, 210, 76);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.boosting ? '#ff7a1a' : '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(String(speedKmh), 1208, 56);
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#cccccc';
  ctx.fillText('km/h', 1252, 56);
  ctx.textAlign = 'left';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = player.boosting ? '#ff7a1a' : player.charging ? '#29d3e8' : '#aaaaaa';
  ctx.fillText(player.boosting ? 'BOOST!' : player.charging ? 'DRIFT CHARGING' : player.slipstream ? 'SLIPSTREAM' : 'BOOST — SPACE', 1068, 72);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(1068, 78, 182, 8, 4);
  ctx.fill();
  ctx.fillStyle = player.boosting ? '#ff7a1a' : '#29d3e8';
  ctx.beginPath();
  ctx.roundRect(1068, 78, 182 * clamp(player.meter / 100, 0, 1), 8, 4);
  ctx.fill();
  // Bottom-left: controls.
  ctx.fillStyle = 'rgba(20,20,24,0.55)';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('↑/W accelerate · ↓/S brake · ←/→ steer · SPACE boost · P pause · R restart', 16, 706);
  drawTideGauge(ctx, race);
  drawMinimap(ctx, race);
}

function drawTideGauge(ctx, race) {
  // The tide, under the speed panel: state word, arrow, and a cycle bar.
  const level = tideLevelAt(race.raceTime);
  const rising = Math.cos(((race.raceTime + TIDE.phaseSeconds) / TIDE.periodSeconds) * Math.PI * 2) > 0;
  const wet = level > TIDE.wetThreshold;
  const label = wet ? 'TIDE HIGH · WET ROAD' : level < -TIDE.wetThreshold ? 'TIDE OUT · DRY' : rising ? 'TIDE RISING ▲' : 'TIDE FALLING ▼';
  panel(ctx, 1054, 98, 210, 30, 0.72);
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = wet ? '#7dd7f0' : '#ffd21f';
  ctx.fillText(label, 1066, 117);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(1066, 121, 186, 4, 2);
  ctx.fill();
  ctx.fillStyle = wet ? '#29d3e8' : '#e9cd96';
  ctx.beginPath();
  ctx.roundRect(1066, 121, 186 * clamp((level + 1) / 2, 0, 1), 4, 2);
  ctx.fill();
}

function drawMinimap(ctx, race) {
  const bx = 1050;
  const by = 588;
  const bw = 214;
  const bh = 116;
  panel(ctx, bx, by, bw, bh, 0.95);
  const b = race.track.bounds;
  const scale = Math.min((bw - 24) / (b.maxX - b.minX), (bh - 24) / (b.maxY - b.minY));
  const ox = bx + 12 + ((bw - 24) - (b.maxX - b.minX) * scale) / 2;
  const oy = by + 12 + ((bh - 24) - (b.maxY - b.minY) * scale) / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  race.track.points.forEach(([x, y], i) => {
    const px = ox + (x - b.minX) * scale;
    const py = oy + (y - b.minY) * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of race.cars) {
    const px = ox + (car.x - b.minX) * scale;
    const py = oy + (car.y - b.minY) * scale;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(px, py, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

function drawCountdown(ctx, race) {
  const t = race.countdownT;
  const lit = Math.min(3, Math.floor(t) + 1);
  const number = 3 - Math.floor(t);
  // The big number: huge, luminous, impossible to miss.
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#ff4d2e';
  ctx.shadowBlur = 40;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = 'bold 150px sans-serif';
  ctx.fillText(String(Math.max(1, number)), 640, 330);
  ctx.restore();
  // The three lights.
  panel(ctx, 545, 108, 190, 62, 0.72);
  for (let i = 0; i < 3; i += 1) {
    const cx = 585 + i * 55;
    ctx.beginPath();
    ctx.arc(cx, 139, 22, 0, Math.PI * 2);
    if (i < lit) {
      ctx.fillStyle = '#ff2e1f';
      ctx.shadowColor = '#ff2e1f';
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = '#3a3f47';
      ctx.fill();
      ctx.strokeStyle = '#666';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GET READY', 640, 200);
}

function drawBanners(ctx, race) {
  ctx.textAlign = 'center';
  if (race.goFlashT > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(race.goFlashT, 0, 1);
    ctx.fillStyle = '#2fd672';
    ctx.font = 'bold 84px sans-serif';
    ctx.shadowColor = '#2fd672';
    ctx.shadowBlur = 30;
    ctx.fillText('GO!', 640, 330);
    ctx.restore();
  }
  if (race.finalLapT > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(race.finalLapT, 0, 1);
    ctx.fillStyle = '#ffd21f';
    ctx.font = 'bold 52px sans-serif';
    ctx.shadowColor = '#ffd21f';
    ctx.shadowBlur = 24;
    ctx.fillText('FINAL LAP', 640, 150);
    ctx.restore();
  }
  if (race.tideFlashT > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(race.tideFlashT, 0, 1);
    ctx.fillStyle = '#29d3e8';
    ctx.font = 'bold 44px sans-serif';
    ctx.shadowColor = '#29d3e8';
    ctx.shadowBlur = 22;
    ctx.fillText('TIDE IN — WET ROAD', 640, 210);
    ctx.restore();
  }
  if (race.state === 'finished' && race.finishBannerT > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(race.finishBannerT, 0, 1);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 72px sans-serif';
    ctx.shadowColor = '#ffd21f';
    ctx.shadowBlur = 28;
    ctx.fillText('FINISH!', 640, 300);
    ctx.restore();
  }
}

function drawMenu(ctx, race, ui) {
  ctx.fillStyle = 'rgba(8,12,20,0.66)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 62px sans-serif';
  ctx.shadowColor = '#ff4d2e';
  ctx.shadowBlur = 26;
  ctx.fillText('EMBER COAST', 640, 96);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd21f';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('GRAND PRIX', 640, 140);
  ctx.fillStyle = '#e8e8e8';
  ctx.font = '18px sans-serif';
  ctx.fillText('Drift to charge. Draft to charge. Boost down the straight.', 640, 168);
  ctx.fillStyle = '#7dd7f0';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Watch the tide: high water floods two corners — less grip, faster drift charge.', 640, 192);
  PLAYER_CARS.forEach((spec, i) => {
    const rect = MENU_CARDS[i];
    const hovered = ui.mouse.x >= rect.x && ui.mouse.x <= rect.x + rect.w
      && ui.mouse.y >= rect.y && ui.mouse.y <= rect.y + rect.h;
    const selected = ui.selectedCar === i;
    ctx.fillStyle = selected ? 'rgba(40,44,54,0.95)' : 'rgba(18,20,26,0.85)';
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 14);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd21f' : hovered ? '#ffffff' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected ? 3 : 2;
    ctx.stroke();
    // The car itself, drawn big and pointing up.
    ctx.save();
    ctx.translate(rect.x + rect.w / 2, rect.y + 74);
    ctx.rotate(-Math.PI / 2);
    ctx.scale(1.7, 1.7);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 20, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = spec.dark;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (spec.shape === 'wedge') {
      ctx.moveTo(21, 0); ctx.lineTo(8, -9); ctx.lineTo(-16, -9); ctx.lineTo(-19, -5);
      ctx.lineTo(-19, 5); ctx.lineTo(-16, 9); ctx.lineTo(8, 9); ctx.closePath();
    } else if (spec.shape === 'coupe') {
      ctx.moveTo(17, -8); ctx.lineTo(19, -4); ctx.lineTo(19, 4); ctx.lineTo(17, 8);
      ctx.lineTo(-18, 8); ctx.lineTo(-18, -8); ctx.closePath();
    } else {
      ctx.moveTo(20, -11); ctx.lineTo(10, -11); ctx.lineTo(-14, -11); ctx.lineTo(-19, -8);
      ctx.lineTo(-19, 8); ctx.lineTo(-14, 11); ctx.lineTo(10, 11); ctx.lineTo(20, 11); ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(20,30,44,0.85)';
    ctx.fillRect(-2, -7, 11, 14);
    ctx.restore();
    ctx.fillStyle = spec.color;
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(spec.name, rect.x + rect.w / 2, rect.y + 158);
    const stats = [
      ['TOP SPEED', spec.topSpeed / 445],
      ['ACCEL', spec.accel / 350],
      ['GRIP', spec.grip / 8.6],
    ];
    stats.forEach(([label, value], j) => {
      const y = rect.y + 182 + j * 20;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#bbbbbb';
      ctx.font = '11px sans-serif';
      ctx.fillText(label, rect.x + 22, y);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.roundRect(rect.x + 108, y - 9, 150, 8, 4);
      ctx.fill();
      ctx.fillStyle = spec.color;
      ctx.beginPath();
      ctx.roundRect(rect.x + 108, y - 9, 150 * clamp(value, 0, 1), 8, 4);
      ctx.fill();
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#dddddd';
    ctx.font = '13px sans-serif';
    ctx.fillText(spec.blurb, rect.x + rect.w / 2, rect.y + 252, rect.w - 24);
  });
  // Start button.
  const btn = MENU_START_BUTTON;
  const hovered = ui.mouse.x >= btn.x && ui.mouse.x <= btn.x + btn.w
    && ui.mouse.y >= btn.y && ui.mouse.y <= btn.y + btn.h;
  ctx.fillStyle = hovered ? '#ffe14d' : '#ffd21f';
  ctx.beginPath();
  ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 12);
  ctx.fill();
  ctx.fillStyle = '#181818';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START RACE', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#cccccc';
  ctx.font = '14px sans-serif';
  ctx.fillText('3 LAPS · 6 CARS · KEYS 1-2-3 PICK A CAR · CLICK A CARD OR PRESS ENTER', 640, 620);
}

function drawResults(ctx, race) {
  const player = race.player;
  const pos = playerPosition(race);
  const rows = finalStandings(race);
  const won = pos === 1;
  ctx.fillStyle = 'rgba(8,10,16,0.45)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const px = 360;
  const py = 96;
  const pw = 560;
  const ph = 512;
  ctx.fillStyle = 'rgba(14,16,22,0.95)';
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = won ? '#ffd21f' : 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // The winner's own car, big, on a gold podium strip.
  ctx.save();
  ctx.translate(640, py + 118);
  ctx.rotate(-Math.PI / 2);
  ctx.scale(2.1, 2.1);
  ctx.fillStyle = player.color;
  ctx.strokeStyle = player.dark;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (player.shape === 'wedge') {
    ctx.moveTo(21, 0); ctx.lineTo(8, -9); ctx.lineTo(-16, -9); ctx.lineTo(-19, -5);
    ctx.lineTo(-19, 5); ctx.lineTo(-16, 9); ctx.lineTo(8, 9); ctx.closePath();
  } else if (player.shape === 'coupe') {
    ctx.moveTo(17, -8); ctx.lineTo(19, -4); ctx.lineTo(19, 4); ctx.lineTo(17, 8);
    ctx.lineTo(-18, 8); ctx.lineTo(-18, -8); ctx.closePath();
  } else {
    ctx.moveTo(20, -11); ctx.lineTo(10, -11); ctx.lineTo(-14, -11); ctx.lineTo(-19, -8);
    ctx.lineTo(-19, 8); ctx.lineTo(-14, 11); ctx.lineTo(10, 11); ctx.lineTo(20, 11); ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(20,30,44,0.85)';
  ctx.fillRect(-2, -7, 11, 14);
  ctx.restore();
  ctx.fillStyle = '#ffd21f';
  ctx.beginPath();
  ctx.roundRect(560, py + 148, 160, 8, 4);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#ffd21f' : '#ffffff';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(won ? 'YOU WIN!' : `P${pos} — RACE OVER`, 640, py + 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px sans-serif';
  ctx.fillText(`Total time  ${formatTime(player.finishTime)}      Best lap  ${formatTime(player.bestLap)}`, 640, py + 196);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px + 40, py + 214);
  ctx.lineTo(px + pw - 40, py + 214);
  ctx.stroke();
  rows.forEach((row, i) => {
    const y = py + 252 + i * 38;
    ctx.textAlign = 'left';
    ctx.fillStyle = row.isPlayer ? '#ffd21f' : '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`P${i + 1}`, px + 56, y);
    ctx.fillStyle = row.color;
    ctx.fillRect(px + 104, y - 16, 18, 18);
    ctx.fillStyle = row.isPlayer ? '#ffd21f' : '#ffffff';
    ctx.fillText(`${row.name}${row.isPlayer ? '  (YOU)' : ''}`, px + 134, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatTime(row.time), px + pw - 56, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#aaaaaa';
  ctx.font = '15px sans-serif';
  ctx.fillText('Press R to race again', 640, py + ph - 22);
}

function drawConfetti(ctx, race) {
  for (const p of race.fx.confetti) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawPause(ctx) {
  ctx.fillStyle = 'rgba(8,10,16,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 56px sans-serif';
  ctx.fillText('PAUSED', 640, 330);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#cccccc';
  ctx.fillText('Press P to resume · R to restart', 640, 372);
}

// The one draw call per frame. `ui` carries menu hover/selection state.
export function drawRace(ctx, race, ui, frame) {
  const cam = cameraFor(race);
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  drawBackground(ctx, race, cam);
  drawRoad(ctx, race, cam, frame);
  drawFx(ctx, race, cam);
  for (const car of race.cars) drawCar(ctx, cam, car, frame, car.isPlayer);
  drawNameTags(ctx, race, cam);
  drawSpeedLines(ctx, race, cam, frame);
  drawGapPill(ctx, race, cam);
  drawHUD(ctx, race);
  if (race.state === 'countdown') drawCountdown(ctx, race);
  drawBanners(ctx, race);
  drawConfetti(ctx, race);
  if (race.state === 'finished' && race.finishBannerT <= 0) drawResults(ctx, race);
  if (race.paused) drawPause(ctx);
  if (race.state === 'menu') drawMenu(ctx, race, ui);
}
