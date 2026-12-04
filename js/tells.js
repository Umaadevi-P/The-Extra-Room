// Tells in the live levels: which rooms are candidates for "the room that does not belong", which tells each one
// shows in this run, what the player reads when they check a tell, and how a room is described without naming it.
// Pure (no DOM, no three.js).
//
// The real room is authored per Level (it holds the key mount). What changes per run is which decoys show which
// partial combination of tells, so the deduction has to be redone every time. See clues.js for the guarantees.
import { getStageRule, TELLS, OBJECT_TELLS } from './data/clues.js';
import { assignTells, solve } from './clues.js';
import { allRooms } from './levelRegistry.js';
import { Rng } from './util.js';

export { OBJECT_TELLS };

/** Stable 32-bit hash of a string (FNV-1a). */
export function hashSeed(str) {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export const isCandidate = (room) => room.kind === 'extra' || room.kind === 'decoy';
export const candidateRooms = (level) => allRooms(level).filter(isCandidate);
export const roomsByFloor = (level) => level.floors.map((f) => ({ floorIndex: f.floorIndex, rooms: f.rooms }));
export function floorIndexOf(level, roomId) {
  const f = level.floors.find((fl) => fl.rooms.some((r) => r.id === roomId));
  return f ? f.floorIndex : -1;
}

/**
 * The tells for this Level in this run. `runId` comes from the journal; `reroll` goes up after a lockdown so the
 * decoys show a different combination next time.
 * @returns {{ rule: object, ids: string[], trueId: string, assignment: Map<string, Set<string>> }}
 */
export function tellPlan(level, runId, reroll = 0) {
  const rule = getStageRule(level.id);
  if (!rule) throw new Error(`no tell rule for Level ${level.id}`);
  const ids = candidateRooms(level).map((r) => r.id);
  const seed = (hashSeed(`${runId}`) ^ Math.imul(level.id, 7919) ^ Math.imul(reroll + 1, 104729)) >>> 0;
  return { rule, ids, trueId: level.extraRoomId, assignment: assignTells(rule, ids, level.extraRoomId, new Rng(seed)) };
}

/** The plan for the state's own run. */
export const tellPlanFor = (level, state) => tellPlan(level, state.journal.runId, (state.rerolls && state.rerolls[level.id]) || 0);

// ---- what the player reads ----

const TEXT = {
  clock: [
    'The second hand sweeps backwards. Every other clock in the building runs forwards.',
    'The clock runs forwards and keeps the same time as the one in the corridor.',
  ],
  hollow: [
    'You knock. The wall answers with a deep, empty sound, as if there is no building behind it.',
    'You knock. The wall is solid all the way through.',
  ],
  object: [
    'The object is joined together wrongly: a handle on the wrong side, a seam that does not close.',
    'You turn the object over. Nothing about it is wrong.',
  ],
  hum: [
    'You press your ear to the vent. A low, steady hum, too even to be the pipes.',
    'You press your ear to the vent. Only the ordinary silence of the building.',
  ],
  plate: [
    'The door plate is wrong: a numeral is reversed and a letter does not belong.',
    'The door plate is plain and correct.',
  ],
  still: [
    'Nothing in here has moved since your last survey.',
    'Something in here has moved since your last survey.',
  ],
};

/** Text for a tell. `present` is whether the room shows it. */
export function tellText(tellId, present) {
  const t = TEXT[tellId];
  return t ? t[present ? 0 : 1] : '';
}

export const CLAIM_TEXT = Object.freeze({
  warn: 'Claim this room as the one that does not belong? A wrong claim is a strike. Press E again to be sure.',
  wrong: 'Nothing happens. The plaque is only a plaque. This is not the room.',
  right: 'The plaque turns warm under your hand. This is the room.',
});

// ---- describing rooms without naming them ----

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const centre = (r) => ({ x: (r.bounds.x0 + r.bounds.x1) / 2, z: (r.bounds.z0 + r.bounds.z1) / 2 });

/**
 * A player-facing label for a candidate room: floor, side of the corridor and the nearest room the plan lists.
 * Never uses the room's id or theme, so it does not give away which one is real.
 */
export function describeRoom(level, roomId) {
  const fl = level.floors.find((f) => f.rooms.some((r) => r.id === roomId));
  if (!fl) return roomId;
  const room = fl.rooms.find((r) => r.id === roomId);
  const base = describeBase(level, fl, room);
  // two unmarked rooms can share a neighbour: tell them apart by position along the corridor
  const same = fl.rooms.filter((r) => isCandidate(r) && r.id !== roomId && describeBase(level, fl, r) === base);
  if (!same.length) return base;
  const order = [room, ...same].sort((a, b) => centre(a).x - centre(b).x).indexOf(room);
  return `${base} (${['west', 'next', 'far', 'last'][order] || order + 1})`;
}
function describeBase(level, fl, room) {
  const hall = fl.rooms.find((r) => r.corridor);
  const c = centre(room);
  const side = hall ? (c.z < (hall.bounds.z0 + hall.bounds.z1) / 2 ? 'north' : 'south') : '';
  const near = fl.rooms
    .filter((r) => !r.corridor && !isCandidate(r))
    .sort((a, b) => Math.hypot(centre(a).x - c.x, centre(a).z - c.z) - Math.hypot(centre(b).x - c.x, centre(b).z - c.z))[0];
  return `Floor ${fl.floorIndex + 1}, ${side} side${near ? `, by the ${near.theme} room` : ''}`;
}

// ---- the case board ----

/** What the player has checked. Rows: candidate rooms. Cells: 'yes' | 'no' | null (not checked yet). */
export function caseBoard(level, state) {
  const rule = getStageRule(level.id);
  const obs = state.journal.tells || {};
  const res = solve(rule, candidateRooms(level).map((r) => r.id), obs);
  const rooms = candidateRooms(level).map((r) => {
    const o = obs[r.id] || { present: [], absent: [] };
    const cells = {};
    for (const t of rule.pool) cells[t] = o.present.includes(t) ? 'yes' : o.absent.includes(t) ? 'no' : null;
    return {
      id: r.id, label: describeRoom(level, r.id), floorIndex: floorIndexOf(level, r.id), cells,
      ruledOut: !res.candidates.includes(r.id), confirmed: res.confirmed.includes(r.id),
    };
  });
  return { rule, tells: rule.pool.map((t) => ({ id: t, label: TELLS[t].label, required: rule.required.includes(t) })), rooms, answer: res.answer };
}

/** How many tell checks the player has made, and how many there are (candidate rooms x pool tells). */
export function tellProgress(level, state) {
  const rule = getStageRule(level.id), obs = state.journal.tells || {};
  const ids = candidateRooms(level).map((r) => r.id);
  let n = 0;
  for (const id of ids) { const o = obs[id]; if (o) n += rule.pool.filter((t) => o.present.includes(t) || o.absent.includes(t)).length; }
  return { n, of: ids.length * rule.pool.length };
}
