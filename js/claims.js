// Checking tells, surveying rooms and claiming a room: the rules, kept apart from the 3D game so they can be tested.
// Pure (no DOM, no three.js). game.js calls these and does the visible part (messages, rearranging, cinematics).
import { recordTell, addStrike, clearTells } from './progressionManager.js';
import { tellPlanFor, tellText, candidateRooms, floorIndexOf, isCandidate } from './tells.js';
import { allRooms } from './levelRegistry.js';

export const CLAIM_WINDOW_MS = 6000;

/** The player checks one tell in one room. Returns the new state and what they read. */
export function readTell(level, state, def) {
  const plan = tellPlanFor(level, state);
  const tells = plan.assignment.get(def.tellRoom);
  if (!tells) return { state, present: false, text: '', ok: false };
  const present = tells.has(def.tell);
  return { state: recordTell(state, def.tellRoom, def.tell, present), present, text: tellText(def.tell, present), ok: true };
}

/**
 * Surveying a room twice, with a visit away in between, shows whether it holds still.
 * `mem` is what the game remembers about this room's earlier survey: { set: boolean, left: boolean } or undefined.
 * Returns { state, mem, message, recorded }.
 */
export function surveyRoom(level, state, roomId, mem) {
  const room = allRooms(level).find((r) => r.id === roomId);
  if (!room || room.corridor) return { state, mem, message: 'You are in a corridor. Step into a room to survey it.', recorded: false };
  if (!isCandidate(room)) return { state, mem, message: 'This room is on the plan and matches it. Nothing to compare.', recorded: false };
  if (!mem || !mem.set) {
    return { state, mem: { set: true, left: false }, recorded: false, message: 'Baseline recorded. Leave the room, come back and survey again to see if it holds still.' };
  }
  if (!mem.left) return { state, mem, recorded: false, message: 'You have not left the room since your last survey. Leave it, then come back.' };
  const still = tellPlanFor(level, state).assignment.get(roomId).has('still');
  return {
    state: recordTell(state, roomId, 'still', still), mem: { set: true, left: false }, recorded: true, present: still,
    message: tellText('still', still),
  };
}

/** What claiming a room does. `right` is the real room; anything else is a strike (and maybe a lockdown). */
export function resolveClaim(level, state, roomId) {
  if (roomId === level.extraRoomId) return { result: 'right', state, strikes: state.strikes || 0, lockdown: false };
  const s = addStrike(state);
  return { result: 'wrong', state: s.state, strikes: s.strikes, lockdown: s.lockdown };
}

/**
 * A wrong claim rearranges the floor it was made on: what the player knew about stillness there is no longer good.
 * Returns the state with those 'still' readings forgotten, and the ids of the rooms on that floor that may be shuffled
 * (never the real room, never a room that holds still, never the room the player is standing in).
 */
export function reshuffleFloor(level, state, floorIndex, standingIn) {
  const here = candidateRooms(level).filter((r) => floorIndexOf(level, r.id) === floorIndex).map((r) => r.id);
  const plan = tellPlanFor(level, state);
  const fl = level.floors.find((f) => f.floorIndex === floorIndex);
  const shuffle = fl.rooms
    .filter((r) => !r.corridor && r.kind !== 'extra' && r.id !== standingIn && !(plan.assignment.get(r.id) && plan.assignment.get(r.id).has('still')))
    .map((r) => r.id);
  return { state: clearTells(state, here, 'still'), shuffle, forgotten: here };
}

/** Does this candidate room hold still in this run? Rooms that do are never moved. */
export function holdsStill(level, state, roomId) {
  const t = tellPlanFor(level, state).assignment.get(roomId);
  return !!t && t.has('still');
}
