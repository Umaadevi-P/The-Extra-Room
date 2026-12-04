// Pure capsule-vs-geometry collision resolver. No Three.js or DOM imports,
// so it can be unit/property tested in Node.
//
// Coordinates: x/z are the horizontal plane, y is the feet height (up).
// The capsule is vertical, so horizontal tests reduce to a circle of
// PLAYER_RADIUS against 2D segments and rectangles.
//
// floorColliders shape (every field optional):
// {
//   walls:     [{ a:{x,z}, b:{x,z}, height }],
//   furniture: [{ id, footprint: Rect, height }],
//   doors:     [{ id, segment:{a:{x,z}, b:{x,z}}, blocking?:boolean,
//                 state?:'closed'|'opening'|'open'|'closing', locked?:boolean }],
//   walkable:  [Rect],   // union of regions the capsule centre may occupy;
//                        // omitted or empty = unbounded
//   surfaces:  [Surface] // walking surfaces giving floor height (see below)
//   floorY:    number    // height used where no surface matches (default 0)
// }
// Rect    = { minX, minZ, maxX, maxZ } or { x, z, w, d } (x,z = min corner)
// Surface = Rect & { y } for flat floor, or
//           Rect & { y0, y1, axis:'x'|'z', steps?:number } for a staircase:
//           height rises from y0 at the min edge of `axis` to y1 at the max
//           edge. With `steps` (>=2) the height is quantised into treads.

export const PLAYER_RADIUS = 0.3;
const MAX_SUBSTEP = 0.1;
const MAX_ITERATIONS = 4;
const EPS = 1e-6;

function toRect(r) {
  if (r.minX !== undefined) return r;
  return { minX: r.x, minZ: r.z, maxX: r.x + r.w, maxZ: r.z + r.d };
}

function inRect(r, x, z) {
  return x >= r.minX - EPS && x <= r.maxX + EPS && z >= r.minZ - EPS && z <= r.maxZ + EPS;
}

/** True if the capsule centre (x,z) lies in the walkable volume. */
export function isWalkable(x, z, floorColliders) {
  const regions = floorColliders && floorColliders.walkable;
  if (!regions || regions.length === 0) return true;
  for (const r of regions) if (inRect(toRect(r), x, z)) return true;
  return false;
}

/** Door blocks unless it has fully reached the open state (Req 3.3, 3.4). */
export function doorBlocks(door) {
  if (typeof door.blocking === 'boolean') return door.blocking;
  if (door.locked) return true;
  return door.state !== 'open';
}

/** Floor height at (x,z), following flat floors and staircase treads (Req 3.5). */
export function floorHeightAt(x, z, currentY, floorColliders) {
  const fallback = (floorColliders && floorColliders.floorY) || 0;
  const surfaces = floorColliders && floorColliders.surfaces;
  if (!surfaces || surfaces.length === 0) return fallback;
  let best = null;
  let bestDist = Infinity;
  for (const s of surfaces) {
    const r = toRect(s);
    if (!inRect(r, x, z)) continue;
    let y;
    if (s.y !== undefined) {
      y = s.y;
    } else {
      const lo = s.axis === 'x' ? r.minX : r.minZ;
      const hi = s.axis === 'x' ? r.maxX : r.maxZ;
      const v = s.axis === 'x' ? x : z;
      let t = hi > lo ? (v - lo) / (hi - lo) : 0;
      t = Math.min(1, Math.max(0, t));
      if (s.steps && s.steps >= 2) {
        const i = Math.min(s.steps - 1, Math.floor(t * s.steps));
        t = i / (s.steps - 1);
      }
      y = s.y0 + (s.y1 - s.y0) * t;
    }
    const d = Math.abs(y - currentY);
    if (d < bestDist) { bestDist = d; best = y; }
  }
  return best === null ? fallback : best;
}

// Push the circle at p out of segment a-b. Returns penetration depth (0 if none).
function pushFromSegment(p, a, b, r) {
  const abx = b.x - a.x, abz = b.z - a.z;
  const len2 = abx * abx + abz * abz;
  let t = len2 > EPS ? ((p.x - a.x) * abx + (p.z - a.z) * abz) / len2 : 0;
  t = Math.min(1, Math.max(0, t));
  const cx = a.x + abx * t, cz = a.z + abz * t;
  let dx = p.x - cx, dz = p.z - cz;
  const dist = Math.hypot(dx, dz);
  if (dist >= r) return 0;
  if (dist < EPS) {
    // Centre lies on the segment: push along the segment normal.
    const len = Math.sqrt(len2) || 1;
    dx = -abz / len; dz = abx / len;
  } else {
    dx /= dist; dz /= dist;
  }
  const depth = r - dist;
  p.x += dx * depth;
  p.z += dz * depth;
  return depth;
}

// Push the circle at p out of rectangle rc. Returns penetration depth.
function pushFromRect(p, rc, r) {
  const cx = Math.min(rc.maxX, Math.max(rc.minX, p.x));
  const cz = Math.min(rc.maxZ, Math.max(rc.minZ, p.z));
  let dx = p.x - cx, dz = p.z - cz;
  const dist = Math.hypot(dx, dz);
  if (dist >= r) return 0;
  if (dist < EPS) {
    // Centre inside the rectangle: exit through the nearest face.
    const l = p.x - rc.minX, rt = rc.maxX - p.x, tp = p.z - rc.minZ, bt = rc.maxZ - p.z;
    const m = Math.min(l, rt, tp, bt);
    if (m === l) p.x = rc.minX - r;
    else if (m === rt) p.x = rc.maxX + r;
    else if (m === tp) p.z = rc.minZ - r;
    else p.z = rc.maxZ + r;
    return m + r;
  }
  dx /= dist; dz /= dist;
  const depth = r - dist;
  p.x += dx * depth;
  p.z += dz * depth;
  return depth;
}

function buildObstacles(fc) {
  const segs = [];
  const rects = [];
  for (const w of (fc && fc.walls) || []) segs.push([w.a, w.b]);
  for (const d of (fc && fc.doors) || []) if (doorBlocks(d)) segs.push([d.segment.a, d.segment.b]);
  for (const f of (fc && fc.furniture) || []) rects.push(toRect(f.footprint));
  return { segs, rects };
}

function pushOutAll(p, obs, r) {
  let total = 0;
  for (let i = 0; i < MAX_ITERATIONS; i++) {
    let worst = 0;
    for (const [a, b] of obs.segs) worst = Math.max(worst, pushFromSegment(p, a, b, r));
    for (const rc of obs.rects) worst = Math.max(worst, pushFromRect(p, rc, r));
    total = worst;
    if (worst < EPS) break;
  }
  return total;
}

function penetrates(p, obs, r) {
  const q = { x: p.x, z: p.z };
  const probe = r - 1e-4;
  for (const [a, b] of obs.segs) if (pushFromSegment(q, a, b, probe) > 0) return true;
  for (const rc of obs.rects) if (pushFromRect(q, rc, probe) > 0) return true;
  return false;
}

/**
 * Resolve an attempted move.
 * @param {{x:number,y:number,z:number}} position current (valid) position, y = feet height
 * @param {{x:number,z:number}} delta attempted horizontal displacement
 * @param {object} floorColliders see header
 * @param {{x:number,y:number,z:number}} [lastValid] position to fall back to if
 *        `position` itself is outside the walkable volume (Req 3.6)
 * @returns {{x:number,y:number,z:number}} resolved position (a new object)
 */
export function resolveMove(position, delta, floorColliders, lastValid) {
  const fc = floorColliders || {};
  const r = PLAYER_RADIUS;

  // Fallback: starting point already outside the walkable volume.
  if (!isWalkable(position.x, position.z, fc) || !Number.isFinite(position.x + position.z)) {
    if (lastValid && isWalkable(lastValid.x, lastValid.z, fc)) {
      return { x: lastValid.x, y: lastValid.y, z: lastValid.z };
    }
    return { x: position.x, y: position.y, z: position.z };
  }

  const dx = Number.isFinite(delta.x) ? delta.x : 0;
  const dz = Number.isFinite(delta.z) ? delta.z : 0;
  const obs = buildObstacles(fc);
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_SUBSTEP));
  const sx = dx / n, sz = dz / n;

  let cur = { x: position.x, z: position.z };
  // If an obstacle (e.g. a door that just closed) overlaps the start, eject first.
  const ejected = { x: cur.x, z: cur.z };
  pushOutAll(ejected, obs, r);
  if (isWalkable(ejected.x, ejected.z, fc)) cur = ejected;

  for (let i = 0; i < n; i++) {
    const next = { x: cur.x + sx, z: cur.z + sz };
    pushOutAll(next, obs, r);
    // Reject the substep if it leaves the walkable volume or is still
    // penetrating (e.g. wedged in a corner); stay at the last valid point.
    if (!isWalkable(next.x, next.z, fc) || penetrates(next, obs, r)) {
      // Try sliding along each axis alone before giving up on the substep.
      const tryX = { x: cur.x + sx, z: cur.z };
      const tryZ = { x: cur.x, z: cur.z + sz };
      let ok = null;
      for (const c of [tryX, tryZ]) {
        pushOutAll(c, obs, r);
        if (isWalkable(c.x, c.z, fc) && !penetrates(c, obs, r)) { ok = c; break; }
      }
      if (!ok) break;
      cur = ok;
      continue;
    }
    cur = next;
  }

  const y = floorHeightAt(cur.x, cur.z, position.y, fc);
  return { x: cur.x, y, z: cur.z };
}
