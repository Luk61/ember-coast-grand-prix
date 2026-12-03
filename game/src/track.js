// The Ember Coast Circuit: one closed Catmull-Rom loop through the control
// points, sampled densely so the road, the AI racing line, lap counting and the
// minimap all read from the same centreline.
import { BOOST_PAD_DISTANCES, CONTROL_POINTS, LIGHTHOUSE, TIDE } from './config.js';
import { clamp, wrapDistance } from './random.js';

const SAMPLES_PER_SEGMENT = 26;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const points = [];
  const count = CONTROL_POINTS.length;
  for (let i = 0; i < count; i += 1) {
    const p0 = CONTROL_POINTS[(i - 1 + count) % count];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % count];
    const p3 = CONTROL_POINTS[(i + 2) % count];
    for (let step = 0; step < SAMPLES_PER_SEGMENT; step += 1) {
      points.push(catmullRom(p0, p1, p2, p3, step / SAMPLES_PER_SEGMENT));
    }
  }
  const n = points.length;
  const tangents = new Array(n);
  const normals = new Array(n);
  const cumDist = new Array(n);
  let length = 0;
  for (let i = 0; i < n; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const seg = Math.hypot(dx, dy);
    cumDist[i] = length;
    length += seg;
    const angle = Math.atan2(dy, dx);
    tangents[i] = angle;
    // Left normal of the direction of travel.
    normals[i] = [-Math.sin(angle), Math.cos(angle)];
  }
  // Curvature at each sample: how fast the heading turns per pixel of road,
  // smoothed over a few neighbours so one sharp sample cannot spike it.
  const curvature = new Array(n);
  for (let i = 0; i < n; i += 1) {
    let turn = 0;
    for (let k = -2; k <= 2; k += 1) {
      const a = tangents[(i + k + n) % n];
      const b = tangents[(i + k + 1 + n) % n];
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      turn += Math.abs(d);
    }
    curvature[i] = turn / (5 * (length / n));
  }

  const track = {
    points, tangents, normals, cumDist, curvature, length, count: n,
    sampleDist: length / n,
    bounds: { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
    centre: { x: 0, y: 0 },
    hairpinDist: 0,
    startPoint: points[0],
    pads: BOOST_PAD_DISTANCES,
  };
  for (const [x, y] of points) {
    track.bounds.minX = Math.min(track.bounds.minX, x);
    track.bounds.minY = Math.min(track.bounds.minY, y);
    track.bounds.maxX = Math.max(track.bounds.maxX, x);
    track.bounds.maxY = Math.max(track.bounds.maxY, y);
  }
  track.centre.x = (track.bounds.minX + track.bounds.maxX) / 2;
  track.centre.y = (track.bounds.minY + track.bounds.maxY) / 2;
  // The hairpin apex is the sharpest bend in the last quarter of the lap,
  // where the road folds back on itself beside the lighthouse.
  let best = -1;
  let bestCurve = -1;
  for (let i = Math.floor(n * 0.72); i < n; i += 1) {
    if (curvature[i] > bestCurve) {
      bestCurve = curvature[i];
      best = i;
    }
  }
  track.hairpinDist = cumDist[best];
  track.hairpinIndex = best;
  return track;
}

// Centreline point, tangent and left normal at an arc distance (wraps).
export function pointAtDistance(track, distance) {
  const d = ((distance % track.length) + track.length) % track.length;
  let low = 0;
  let high = track.count - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (track.cumDist[mid] <= d) low = mid;
    else high = mid - 1;
  }
  const i = low;
  const j = (i + 1) % track.count;
  const segLen = track.cumDist[j] > track.cumDist[i]
    ? track.cumDist[j] - track.cumDist[i]
    : track.length - track.cumDist[i];
  const t = segLen > 0 ? clamp((d - track.cumDist[i]) / segLen, 0, 1) : 0;
  const a = track.points[i];
  const b = track.points[j];
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: track.tangents[i],
    normal: track.normals[i],
    index: i,
    dist: d,
  };
}

// Nearest centreline sample to a world point. Searches a window around the
// last known index first (a car cannot teleport between frames); falls back
// to a full scan when the window finds nothing close.
export function nearestOnTrack(track, x, y, hintIndex = 0) {
  let bestIndex = hintIndex;
  let bestSq = Infinity;
  const search = (from, to) => {
    for (let k = from; k <= to; k += 1) {
      const i = ((k % track.count) + track.count) % track.count;
      const p = track.points[i];
      const dx = p[0] - x;
      const dy = p[1] - y;
      const sq = dx * dx + dy * dy;
      if (sq < bestSq) {
        bestSq = sq;
        bestIndex = i;
      }
    }
  };
  search(hintIndex - 80, hintIndex + 80);
  if (bestSq > 120 * 120) {
    bestSq = Infinity;
    search(0, track.count - 1);
  }
  const p = track.points[bestIndex];
  const normal = track.normals[bestIndex];
  const lateral = (x - p[0]) * normal[0] + (y - p[1]) * normal[1];
  return {
    index: bestIndex,
    dist: track.cumDist[bestIndex],
    lateral,
    x: p[0],
    y: p[1],
    angle: track.tangents[bestIndex],
    normal,
    distance: Math.sqrt(bestSq),
  };
}

// Sharpest bend in the road ahead of an arc distance, over a window that
// grows with speed so a fast car brakes earlier.
export function curvatureAhead(track, distance, window) {
  let max = 0;
  const steps = Math.ceil(window / track.sampleDist);
  const start = Math.floor(distance / track.sampleDist);
  for (let k = 0; k <= steps; k += 1) {
    const c = track.curvature[((start + k) % track.count + track.count) % track.count];
    if (c > max) max = c;
  }
  return max;
}

// Signed arc gap from one distance to another, wrapped to (-length/2, length/2].
export function arcGap(track, fromDist, toDist) {
  return wrapDistance(toDist - fromDist, track.length);
}

// The tide: a deterministic sine of the race clock. Returns -1 (low) to 1
// (high); a section is wet while the level sits above the threshold.
export function tideLevelAt(raceTime) {
  const t = (raceTime + TIDE.phaseSeconds) % TIDE.periodSeconds;
  return Math.sin((t / TIDE.periodSeconds) * Math.PI * 2);
}

export function isTideWetAt(dist, level) {
  if (level <= TIDE.wetThreshold) return false;
  for (const [from, to] of TIDE.zones) {
    if (dist >= from && dist <= to) return true;
  }
  return false;
}

// How wet an arc distance is, 0 (dry) to 1 (fully flooded): the wetness
// ramps over wetEdgeRamp units at each zone edge instead of snapping, so a
// car never gains or loses grip mid-corner in a single frame.
export function tideWetnessAt(dist, level) {
  if (level <= TIDE.wetThreshold) return 0;
  let w = 0;
  for (const [from, to] of TIDE.zones) {
    const edge = TIDE.wetEdgeRamp;
    const inside = Math.min(dist - (from - edge), (to + edge) - dist);
    const ramp = clamp(inside / edge, 0, 1);
    if (ramp > w) w = ramp;
  }
  return w;
}

export { LIGHTHOUSE };
