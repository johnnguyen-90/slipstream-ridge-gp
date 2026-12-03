// The Slipstream Ridge circuit: a closed Catmull-Rom spline through the control points in
// config.js, resampled evenly so every sample knows its centre, tangent, normal, curvature
// and arc length. Everything else — physics, AI, progress, the minimap — reads this table.

import { TRACK, TRACK_POINTS } from './config.js';

/** One point of the spline between p1 and p2, with p0 and p3 shaping the curve. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sample table: samples are TRACK.sampleSpacing units apart along the curve. */
export function createTrack() {
  const pts = TRACK_POINTS;
  const raw = [];
  for (let i = 0; i < pts.length; i += 1) {
    const p0 = pts[(i + pts.length - 1) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let j = 0; j < 24; j += 1) raw.push(catmullRom(p0, p1, p2, p3, j / 24));
  }
  // Walk the raw curve at a steady spacing.
  const samples = [];
  let carry = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = carry > 0 ? carry / segLen : 0;
    while (t < 1) {
      samples.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t });
      t += TRACK.sampleSpacing / segLen;
    }
    carry = (t - 1) * segLen;
  }
  const count = samples.length;
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    a.s = length;
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    length += segLen;
    const c = samples[(i + 2) % count];
    const tx = c.x - samples[(i + count - 1) % count].x;
    const ty = c.y - samples[(i + count - 1) % count].y;
    const tl = Math.hypot(tx, ty) || 1;
    a.tx = tx / tl;
    a.ty = ty / tl;
    a.nx = -a.ty;
    a.ny = a.tx;
    a.curvature = 0; // filled in below, once every tangent exists
    a.segLen = segLen;
  }
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const prev = samples[(i + count - 1) % count];
    const next = samples[(i + 1) % count];
    let dAng = Math.atan2(next.ty, next.tx) - Math.atan2(prev.ty, prev.tx);
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    a.curvature = dAng / (2 * TRACK.sampleSpacing);
  }
  // World bounds, for the scenery painter and the minimap.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }
  return { samples, count, length, halfWidth: TRACK.halfWidth, bounds: { minX, minY, maxX, maxY } };
}

/** The sample at arc distance d (wrapping), interpolated between its two neighbours. */
export function pointAt(track, d) {
  const count = track.count;
  let dist = d % track.length;
  if (dist < 0) dist += track.length;
  // Binary search over the s table.
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.samples[mid].s <= dist) lo = mid;
    else hi = mid - 1;
  }
  const a = track.samples[lo];
  const b = track.samples[(lo + 1) % count];
  const frac = a.segLen > 0 ? (dist - a.s) / a.segLen : 0;
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny,
    curvature: a.curvature,
    index: lo,
  };
}

/**
 * The nearest sample to (x, y), searching a window around `hint` (a sample index the caller
 * remembers per car). Returns the sample index, the signed lateral offset (positive to the
 * left of travel) and the distance from the centre line.
 */
export function nearestOnTrack(track, x, y, hint) {
  const count = track.count;
  const WINDOW = 60;
  let best = hint;
  let bestD2 = Infinity;
  for (let k = -WINDOW; k <= WINDOW; k += 1) {
    const i = (((hint + k) % count) + count) % count;
    const s = track.samples[i];
    const dx = x - s.x;
    const dy = y - s.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const s = track.samples[best];
  const dx = x - s.x;
  const dy = y - s.y;
  const lateral = dx * s.nx + dy * s.ny;
  return { index: best, lateral, distance: Math.abs(lateral), along: dx * s.tx + dy * s.ty };
}

/** Grid slot i: two columns behind the start line, in race order. */
export function gridSlot(track, i) {
  const back = 46 + Math.floor(i / 2) * 56;
  const side = i % 2 === 0 ? -34 : 34;
  const start = pointAt(track, -back);
  return {
    x: start.x + start.nx * side,
    y: start.y + start.ny * side,
    angle: Math.atan2(start.ty, start.tx),
  };
}
