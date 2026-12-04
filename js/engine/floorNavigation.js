// Pure helpers for floor loading and staircase transitions (no Three.js, no DOM).

/** Distance beyond a staircase footprint at which the Player counts as using it (m). */
export const STAIR_TRIGGER_MARGIN = 0.45;

/**
 * Registry headings use 0 = +z, pi/2 = +x. Controls yaw uses 0 = -z, positive turns left.
 * Both describe the same facing when yaw = heading + pi.
 */
export function headingToYaw(heading) {
  return heading + Math.PI;
}

/** Room containing (x, z) on a Floor. Enterable rooms win over the corridor they touch. */
export function findRoomAt(floorDef, x, z) {
  const e = 1e-6;
  let best = null;
  for (const r of floorDef.rooms) {
    const b = r.bounds;
    if (x >= b.x0 - e && x <= b.x1 + e && z >= b.z0 - e && z <= b.z1 + e && (!best || (best.corridor && !r.corridor))) best = r;
  }
  return best;
}

/**
 * The Staircase whose trigger zone contains (x, z), or null. `colliders` is the Floor's collider
 * data; each Staircase appears in `colliders.furniture` with its own id and footprint.
 */
export function staircaseAt(levelDef, floorIndex, colliders, x, z) {
  const m = STAIR_TRIGGER_MARGIN;
  for (const s of levelDef.staircases || []) {
    if (s.sourceFloor !== floorIndex && s.destFloor !== floorIndex) continue;
    const entry = (colliders.furniture || []).find((f) => f.id === s.id);
    if (!entry) continue;
    const f = entry.footprint;
    if (x >= f.minX - m && x <= f.maxX + m && z >= f.minZ - m && z <= f.maxZ + m) return s;
  }
  return null;
}

/** Landing the Player arrives at after using `staircase` to reach `destFloor`. */
export function landingFor(staircase, destFloor) {
  return destFloor === staircase.destFloor ? staircase.landingB : staircase.landingA;
}
