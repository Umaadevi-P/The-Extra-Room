// Mother's patrol (the Count): a figure with a cold lantern who walks the corridor of the Floor you are on.
// Pure rules, no DOM and no three.js, so the path, the sight test and the consequence are Node-tested (tools/patrol.test.mjs).
//
// What the player can always rely on:
//   - She is announced: the lights flicker and slow steps sound for WARNING_S before she enters, and she enters from a
//     corridor end, never from a room.
//   - She only sees along the corridor: a person in the corridor in front of her lantern, or standing in an open doorway
//     she is passing. Go into a room and shut the door, or stand away from the doorway, and she walks by.
//   - She has to see you for NOTICE_S before she counts you, and the HUD shows her noticing, so a glance is survivable.
//   - Being counted is never the end: it costs one hint, or if you have none it puts you back at the start of the Floor.
//
// const p = createPatrol(rule, floorInfo, { rand })
//   p.update(dt, { player: {x,z}, paused }) -> [{ type: 'warning'|'enter'|'notice'|'caught'|'leave', ... }]
//   p.state            'idle' | 'warning' | 'walking' | 'leaving'
//   p.position, p.heading, p.noticing (0..1), p.alarmed()
//   p.force()          start the next patrol now (Level set pieces)

export const WARNING_S = 6;          // lights flicker and steps sound this long before she walks in
export const NOTICE_S = 0.9;         // seconds of being seen before she counts you
export const FORGET_RATE = 0.6;      // noticing drains this fast (per second) when she cannot see you
export const DOORWAY_REACH = 2.2;    // metres into a room from an open door that she can see from the corridor
export const LANTERN_HALF_ANGLE = (38 * Math.PI) / 180;

/** Per Level. Levels 1 and 2 have no patrol. Level 3 is a light first taste, Level 4 is the core, Level 5 keeps it up. */
export const PATROL_RULES = Object.freeze({
  3: { firstAfter: 150, every: [200, 280], speed: 1.0, sight: 7, blackout: false },
  4: { firstAfter: 45, every: [80, 130], speed: 1.35, sight: 9, blackout: true },
  5: { firstAfter: 90, every: [140, 210], speed: 1.25, sight: 8, blackout: false },
});
export const patrolRuleFor = (levelId) => PATROL_RULES[levelId] || null;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * What she needs to know about a Floor, from a FloorDef: the corridor and the doors between it and the rooms.
 * @returns {{ hall: {x0,z0,x1,z1}, doors: {id, roomId, x, z, isOpen: () => boolean}[] }}
 */
export function floorInfoFrom(floorDef) {
  const hall = floorDef.rooms.find((r) => r.corridor);
  if (!hall) return null;
  const doors = floorDef.doors.filter((d) => d.from === hall.id && d.to).map((d) => ({
    id: d.id, roomId: d.to, x: (d.segment.a.x + d.segment.b.x) / 2, z: (d.segment.a.z + d.segment.b.z) / 2,
    isOpen: () => d.state === 'open' || d.state === 'opening',
  }));
  return { hall: { ...hall.bounds }, doors, rooms: floorDef.rooms.filter((r) => !r.corridor).map((r) => ({ id: r.id, ...r.bounds })) };
}

/** Her walk: in at one end of the corridor, down its middle, out at the other. Pure. */
export function patrolPath(hall, fromWest = true) {
  const z = (hall.z0 + hall.z1) / 2, a = hall.x0 + 0.6, b = hall.x1 - 0.6;
  return fromWest ? [{ x: a, z }, { x: b, z }] : [{ x: b, z }, { x: a, z }];
}

const insideRect = (p, r, m = 0) => p.x >= r.x0 - m && p.x <= r.x1 + m && p.z >= r.z0 - m && p.z <= r.z1 + m;

/**
 * Can she see the player? Pure.
 * In the corridor: within `sight` metres and inside her lantern's cone.
 * In a room: only through an open door of that room, standing within DOORWAY_REACH of it, and with that door in her cone.
 */
export function canSee(guard, player, info, sight) {
  const inCone = (pt) => {
    const dx = pt.x - guard.x, dz = pt.z - guard.z, d = Math.hypot(dx, dz);
    if (d > sight) return false;
    if (d < 0.8) return true;                                  // right beside her lantern
    const fx = Math.sin(guard.heading), fz = Math.cos(guard.heading);
    return (dx * fx + dz * fz) / d >= Math.cos(LANTERN_HALF_ANGLE);
  };
  if (insideRect(player, info.hall, 0.05)) return inCone(player);
  const room = (info.rooms || []).find((r) => insideRect(player, r));
  if (!room) return false;
  return info.doors.some((d) => d.roomId === room.id && d.isOpen() && Math.hypot(player.x - d.x, player.z - d.z) <= DOORWAY_REACH && inCone(d));
}

/** What being counted costs: a hint if any are left, otherwise the start of the Floor. Never the end of the game. Pure. */
export function caughtCost(hintsLeft) {
  return hintsLeft > 0 ? { kind: 'hint', hintsLeft: hintsLeft - 1 } : { kind: 'moved', hintsLeft: 0 };
}

export function createPatrol(rule, info, { rand = Math.random } = {}) {
  if (!rule || !info) return null;
  let state = 'idle', timer = rule.firstAfter, path = null, seg = 0, noticing = 0, caughtThisWalk = false;
  const pos = { x: info.hall.x0, z: (info.hall.z0 + info.hall.z1) / 2 };
  let heading = Math.PI / 2;
  const nextGap = () => rule.every[0] + rand() * (rule.every[1] - rule.every[0]);

  function begin(events) {
    state = 'warning'; timer = WARNING_S; caughtThisWalk = false; noticing = 0;
    path = patrolPath(info.hall, rand() < 0.5);
    seg = 0; pos.x = path[0].x; pos.z = path[0].z;
    heading = Math.atan2(path[1].x - path[0].x, path[1].z - path[0].z);
    events.push({ type: 'warning', from: { ...path[0] }, seconds: WARNING_S });
  }

  const api = {
    get state() { return state; },
    get position() { return { ...pos }; },
    get heading() { return heading; },
    get noticing() { return noticing; },
    get blackout() { return !!rule.blackout && (state === 'walking' || state === 'warning'); },
    alarmed: () => state === 'warning' || state === 'walking',
    force() { if (state === 'idle') timer = 0; },

    update(dt, { player, paused = false } = {}) {
      const events = [];
      if (paused || !(dt > 0)) return events;
      dt = Math.min(dt, 0.25);
      if (state === 'idle') {
        timer -= dt;
        if (timer <= 0) begin(events);
        return events;
      }
      if (state === 'warning') {
        timer -= dt;
        if (timer <= 0) { state = 'walking'; events.push({ type: 'enter', at: { ...pos } }); }
        return events;
      }
      if (state === 'walking' || state === 'leaving') {
        const target = path[seg + 1];
        const dx = target.x - pos.x, dz = target.z - pos.z, d = Math.hypot(dx, dz);
        const step = rule.speed * dt * (state === 'leaving' ? 1.6 : 1);
        if (d <= step) {
          pos.x = target.x; pos.z = target.z;
          state = 'idle'; timer = nextGap(); noticing = 0;
          events.push({ type: 'leave' });
          return events;
        }
        pos.x += (dx / d) * step; pos.z += (dz / d) * step;
        heading = Math.atan2(dx, dz);
        if (state === 'walking' && player) {
          const seen = canSee({ x: pos.x, z: pos.z, heading }, player, info, rule.sight);
          const before = noticing;
          noticing = clamp(noticing + (seen ? dt / NOTICE_S : -dt * FORGET_RATE), 0, 1);
          if (seen && before === 0) events.push({ type: 'notice' });
          if (noticing >= 1 && !caughtThisWalk) {
            caughtThisWalk = true; noticing = 0; state = 'leaving';
            events.push({ type: 'caught', at: { ...pos } });
          }
        }
      }
      return events;
    },
  };
  return api;
}
