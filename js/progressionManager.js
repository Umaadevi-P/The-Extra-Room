// Progression manager: pure, engine-agnostic state transitions (no Three.js, no DOM).
// Every operation returns { ok, state, reason }. On rejection `state` is the
// unchanged input object and `reason` is a code from REASONS. Operations never throw
// and never mutate their input.
//
// Level/staircase data is passed in as parameters so this module does not depend on
// levelRegistry.js. Shapes used:
//   StaircaseDef { id, levelId, sourceFloor, destFloor, locked }
//   ExitInfo     { requiredObjectives: string[], exitWalked: boolean }

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 5;

export const REASONS = Object.freeze({
  UNKNOWN_STAIRCASE: 'unknown_staircase',
  WRONG_LEVEL: 'wrong_level',
  NOT_ADJACENT: 'not_adjacent',
  LOCKED: 'locked',
  OBJECTIVES_INCOMPLETE: 'objectives_incomplete',
  EXIT_NOT_WALKED: 'exit_not_walked',
  FINAL_LEVEL: 'final_level',
  INVALID_ARGUMENT: 'invalid_argument',
});

// ---- Journal: what the player has found and heard, shown in the notebook (saved with the progression) ----
// findings:  [{ id, title, text, type, levelId, floorIndex }]   one pinned note per clue found
// met:       { [characterId]: { levelId } }                     people the player has spoken to, in order met
// answers:   { [key]: { head, text, levelId } }                 what each person said
// trust:     { [characterId]: 'h' | '?' | 'm' }                 the player's own mark on a person
// tells:     { [roomId]: { present: tellId[], absent: tellId[] } }  what the player has checked in each candidate room
// misled:    { [characterId]: n }                               times the player claimed a wrong room on that person's word
// answers may also carry `fact`: 'roomId|tellId|1' for a statement the player can check (see js/witness.js)
export const JOURNAL_MAX_FINDINGS = 200;
export const TRUST_MARKS = Object.freeze(['h', '?', 'm']);
export const STRIKE_LIMIT = 3;
export const START_HINTS = 3;

const clip = (v, n) => String(v == null ? '' : v).slice(0, n);

export function createJournal() {
  const runId = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  return { runId, findings: [], met: {}, answers: {}, trust: {}, tells: {}, misled: {}, marks: {} };
}

/** The player's pencil marks on the plan, keyed by room id or unaccounted-area key: '?', 'yes' or 'no'. */
export const PLAN_MARK_VALUES = Object.freeze(['?', 'yes', 'no']);
export function setPlanMark(state, key, mark) {
  if (typeof key !== 'string' || !key || key.length > 80) return state;
  if (mark !== null && !PLAN_MARK_VALUES.includes(mark)) return state;
  const cur = (state.journal && state.journal.marks) || {};
  if ((cur[key] || null) === mark) return state;
  const next = copyState(state);
  if (mark === null) delete next.journal.marks[key]; else next.journal.marks[key] = mark;
  return next;
}

function copyJournal(j) {
  if (!j) return createJournal();
  const met = {}, answers = {}, trust = {}, tells = {};
  for (const k of Object.keys(j.tells || {})) tells[k] = { present: [...j.tells[k].present], absent: [...j.tells[k].absent] };
  for (const k of Object.keys(j.met || {})) met[k] = { ...j.met[k] };
  for (const k of Object.keys(j.answers || {})) answers[k] = { ...j.answers[k] };
  for (const k of Object.keys(j.trust || {})) trust[k] = j.trust[k];
  return { runId: j.runId, findings: (j.findings || []).map((f) => ({ ...f })), met, answers, trust, tells, misled: { ...(j.misled || {}) }, marks: { ...(j.marks || {}) } };
}

export function createInitialState(startFloor = 0, playerPos = { x: 0, y: 0, z: 0, heading: 0 }) {
  return {
    currentLevel: 1,
    currentFloor: startFloor,
    playerPos: { ...playerPos },
    discoveredConnections: new Set(),
    staircaseLocks: new Map(),
    completedObjectives: new Set(),
    collectedKeys: [false, false, false, false, false],
    exploredRooms: new Set(),
    roomChangeState: new Map(),
    cluesFound: new Set(),
    completedLevels: new Set(),
    journal: createJournal(),
    strikes: 0,                 // wrong claims since the last lockdown
    lockdowns: 0,
    hintsLeft: START_HINTS,
    hintsUsed: {},              // { [levelId]: n } hints taken on each Level (each one is more specific)
    rerolls: {},                // { [levelId]: n } how many times a Level's tells were redrawn by a lockdown
    left: {},                   // { [characterId]: true } people who walked away from the player
    stats: emptyStats(),        // for the screen after the ending
  };
}

/** Play statistics shown after the ending: time in the building, times Mother counted you, wrong claims. */
export const emptyStats = () => ({ seconds: 0, counted: 0, wrongClaims: 0 });

/** Add play time (whole seconds are kept). */
export function addPlayTime(state, seconds) {
  if (!(seconds > 0)) return state;
  const s = { ...state, stats: { ...emptyStats(), ...(state.stats || {}) } };
  s.stats.seconds = Math.round((s.stats.seconds + seconds) * 10) / 10;
  return s;
}

/**
 * Mother's patrol counted the player. It costs a hint, or with none left the start of the Floor; it never ends the game.
 * Returns { state, cost: 'hint' | 'moved' }. The caller moves the player for 'moved'.
 */
export function applyCounted(state) {
  const hints = Number.isInteger(state.hintsLeft) ? state.hintsLeft : 0;
  const stats = { ...emptyStats(), ...(state.stats || {}) };
  stats.counted += 1;
  return hints > 0 ? { state: { ...state, hintsLeft: hints - 1, stats }, cost: 'hint' } : { state: { ...state, stats }, cost: 'moved' };
}

const ok = (state) => ({ ok: true, state, reason: null });
const reject = (state, reason) => ({ ok: false, state, reason });

function copyState(s) {
  return {
    ...s,
    playerPos: { ...s.playerPos },
    discoveredConnections: new Set(s.discoveredConnections),
    staircaseLocks: new Map(s.staircaseLocks),
    completedObjectives: new Set(s.completedObjectives),
    collectedKeys: s.collectedKeys.slice(),
    exploredRooms: new Set(s.exploredRooms),
    roomChangeState: new Map(s.roomChangeState),
    cluesFound: new Set(s.cluesFound),
    completedLevels: new Set(s.completedLevels),
    journal: copyJournal(s.journal),
    hintsUsed: { ...(s.hintsUsed || {}) },
    rerolls: { ...(s.rerolls || {}) },
    left: { ...(s.left || {}) },
  };
}

/** Effective lock: runtime override in state wins over the definition's initial state. */
export function isStaircaseLocked(state, staircase) {
  if (state.staircaseLocks.has(staircase.id)) return !!state.staircaseLocks.get(staircase.id);
  return !!staircase.locked;
}

/**
 * Take a staircase. Changes only currentFloor (never currentLevel).
 * Destination is staircase.destFloor (or sourceFloor when the player is already on destFloor,
 * since stairs are walkable both ways).
 */
export function useStaircase(state, staircase) {
  if (!staircase || typeof staircase.id === 'undefined') return reject(state, REASONS.UNKNOWN_STAIRCASE);
  if (staircase.levelId !== state.currentLevel) return reject(state, REASONS.WRONG_LEVEL);
  if (!Number.isInteger(staircase.sourceFloor) || !Number.isInteger(staircase.destFloor)
      || Math.abs(staircase.destFloor - staircase.sourceFloor) !== 1) {
    return reject(state, REASONS.NOT_ADJACENT);
  }
  if (isStaircaseLocked(state, staircase)) return reject(state, REASONS.LOCKED);

  const dest = state.currentFloor === staircase.destFloor ? staircase.sourceFloor : staircase.destFloor;
  const next = copyState(state);
  next.currentFloor = dest;
  next.discoveredConnections.add(staircase.id);
  return ok(next);
}

/**
 * Advance to the next Level. Requires every required objective complete and the exit walked.
 * Increments currentLevel by exactly one; never decreases it. Records the Level as completed.
 * @param {object} exitInfo { requiredObjectives: string[], exitWalked: boolean }
 */
export function advanceLevel(state, exitInfo) {
  if (!exitInfo || !Array.isArray(exitInfo.requiredObjectives)) return reject(state, REASONS.INVALID_ARGUMENT);
  if (state.currentLevel >= MAX_LEVEL) return reject(state, REASONS.FINAL_LEVEL);
  if (!exitInfo.requiredObjectives.every((o) => state.completedObjectives.has(o))) {
    return reject(state, REASONS.OBJECTIVES_INCOMPLETE);
  }
  if (exitInfo.exitWalked !== true) return reject(state, REASONS.EXIT_NOT_WALKED);

  const next = copyState(state);
  next.completedLevels.add(state.currentLevel);
  next.currentLevel = state.currentLevel + 1;
  next.currentFloor = typeof exitInfo.startFloor === 'number' ? exitInfo.startFloor : 0;
  return ok(next);
}

// ---- Tracking helpers (each returns a new state; idempotent) ----

export function discoverConnection(state, id) {
  if (state.discoveredConnections.has(id)) return state;
  const next = copyState(state);
  next.discoveredConnections.add(id);
  return next;
}

export function markRoomExplored(state, roomId) {
  if (state.exploredRooms.has(roomId)) return state;
  const next = copyState(state);
  next.exploredRooms.add(roomId);
  return next;
}

export function setStaircaseLock(state, staircaseId, locked) {
  const next = copyState(state);
  next.staircaseLocks.set(staircaseId, !!locked);
  return next;
}

export function completeObjective(state, objectiveId) {
  if (state.completedObjectives.has(objectiveId)) return state;
  const next = copyState(state);
  next.completedObjectives.add(objectiveId);
  return next;
}

/** Record a Clue as found (Req 5.4). Idempotent; a missing/invalid id leaves the state unchanged. */
export function recordClue(state, clueId) {
  if (typeof clueId !== 'string' || !clueId || state.cluesFound.has(clueId)) return state;
  const next = copyState(state);
  next.cluesFound.add(clueId);
  return next;
}

// ---- Journal helpers (each returns a new state; idempotent) ----

/** Pin a finding in the notebook. `f` needs a string id and text; a repeated id leaves the state unchanged. */
export function addFinding(state, f) {
  if (!f || typeof f.id !== 'string' || !f.id || typeof f.text !== 'string' || !f.text) return state;
  const cur = (state.journal && state.journal.findings) || [];
  if (cur.some((x) => x.id === f.id) || cur.length >= JOURNAL_MAX_FINDINGS) return state;
  const next = copyState(state);
  next.journal.findings.push({
    id: clip(f.id, 80), title: clip(f.title || 'Found', 60), text: clip(f.text, 400), type: clip(f.type || 'find', 12),
    levelId: Number.isInteger(f.levelId) ? f.levelId : state.currentLevel,
    floorIndex: Number.isInteger(f.floorIndex) ? f.floorIndex : state.currentFloor,
  });
  return next;
}

/** Note that the player has spoken to a character. */
export function recordMet(state, characterId, levelId = state.currentLevel) {
  if (typeof characterId !== 'string' || !characterId || (state.journal && state.journal.met[characterId])) return state;
  const next = copyState(state);
  next.journal.met[characterId] = { levelId };
  return next;
}

/** Keep what a character said. `key` is unique per statement, e.g. `${levelId}:${characterId}:${index}`. */
export function recordStatement(state, key, { head, text, levelId = state.currentLevel, fact = '' } = {}) {
  if (typeof key !== 'string' || !key || typeof text !== 'string' || !text || (state.journal && state.journal.answers[key])) return state;
  const next = copyState(state);
  next.journal.answers[key] = { head: clip(head, 60), text: clip(text, 400), levelId, ...(fact ? { fact: clip(fact, 80) } : {}) };
  return next;
}

/** The player claimed a wrong room on these people's word. */
export function recordMisled(state, characterIds) {
  const ids = (characterIds || []).filter(Boolean);
  if (!ids.length) return state;
  const next = copyState(state);
  for (const id of ids) next.journal.misled[id] = ((state.journal.misled || {})[id] || 0) + 1;
  return next;
}

/** The player's own mark on a person: 'h' (human), '?' (unsure), 'm' (machine). */
export function setTrust(state, characterId, mark) {
  if (typeof characterId !== 'string' || !characterId || !TRUST_MARKS.includes(mark)) return state;
  if (state.journal && state.journal.trust[characterId] === mark) return state;
  const next = copyState(state);
  next.journal.trust[characterId] = mark;
  return next;
}

/** Note what the player found out about one tell in one room. A newer reading replaces an older one. */
export function recordTell(state, roomId, tellId, present) {
  if (typeof roomId !== 'string' || !roomId || typeof tellId !== 'string' || !tellId) return state;
  const cur = (state.journal.tells || {})[roomId] || { present: [], absent: [] };
  const want = present ? 'present' : 'absent', other = present ? 'absent' : 'present';
  if (cur[want].includes(tellId) && !cur[other].includes(tellId)) return state;
  const next = copyState(state);
  const o = next.journal.tells[roomId] || { present: [], absent: [] };
  o[other] = o[other].filter((t) => t !== tellId);
  if (!o[want].includes(tellId)) o[want].push(tellId);
  next.journal.tells[roomId] = o;
  return next;
}

/** Forget what was checked: every tell (or just 	ellId) in the given rooms. Used when a floor rearranges or a lockdown redraws a Level. */
export function clearTells(state, roomIds, tellId = null) {
  const ids = (roomIds || []).filter((id) => state.journal.tells && state.journal.tells[id]);
  if (!ids.length) return state;
  const next = copyState(state);
  for (const id of ids) {
    const o = next.journal.tells[id];
    if (tellId) { o.present = o.present.filter((t) => t !== tellId); o.absent = o.absent.filter((t) => t !== tellId); } else { o.present = []; o.absent = []; }
  }
  return next;
}

/** A wrong claim. Returns { state, strikes, lockdown } where lockdown is true when this strike reaches the limit. */
export function addStrike(state) {
  const next = copyState(state);
  next.strikes = (state.strikes || 0) + 1;
  return { state: next, strikes: next.strikes, lockdown: next.strikes >= STRIKE_LIMIT };
}

/**
 * Strike three. The building takes back the latest key and the Level it opened is redrawn.
 *  - the latest key is the highest Level whose key is held (Level 1 has none to lose before it is taken);
 *  - that Level's key, extra-room and exit markers are removed, its tells are forgotten and redrawn (rerolls + 1);
 *  - with no key to lose the remaining hints go instead;
 *  - strikes reset, and the player is back at the start of that Level.
 * levelOf(id) returns a LevelDef ({ id, startFloor, startPosition, floors }).
 * @returns {{ state: object, lostKey: number|null, toLevel: number, hintsLost: number }}
 */
export function applyLockdown(state, levelOf) {
  const held = state.collectedKeys.map((k, i) => (k ? i + 1 : 0)).filter(Boolean);
  const lostKey = held.length ? Math.max(...held) : null;
  const toLevel = lostKey || state.currentLevel;
  const level = levelOf(toLevel);
  const next = copyState(state);
  next.strikes = 0;
  next.lockdowns = (state.lockdowns || 0) + 1;
  let hintsLost = 0;
  if (lostKey) {
    next.collectedKeys[lostKey - 1] = false;
    next.completedObjectives.delete(extraRoomObjectiveId(lostKey));
    next.completedObjectives.delete(exitUnlockedId(lostKey));
    next.completedLevels.delete(lostKey);
  } else { hintsLost = next.hintsLeft; next.hintsLeft = 0; }
  const roomIds = level.floors.flatMap((f) => f.rooms.map((r) => r.id));
  for (const id of roomIds) if (next.journal.tells[id]) next.journal.tells[id] = { present: [], absent: [] };
  next.rerolls[toLevel] = (state.rerolls[toLevel] || 0) + 1;
  next.currentLevel = toLevel;
  next.currentFloor = level.startFloor;
  next.playerPos = { x: level.startPosition.x, y: 0, z: level.startPosition.z, heading: level.startPosition.heading || 0 };
  return { state: next, lostKey, toLevel, hintsLost };
}

/** Walk back to an earlier Level (the building is one place). Only Levels the player has reached are open. */
export function returnToLevel(state, levelId, floorIndex, playerPos) {
  if (!Number.isInteger(levelId) || levelId < MIN_LEVEL || levelId >= state.currentLevel) return reject(state, REASONS.INVALID_ARGUMENT);
  const next = copyState(state);
  next.currentLevel = levelId;
  next.currentFloor = floorIndex;
  next.playerPos = { ...playerPos };
  return ok(next);
}

/** The most specific hint the player may take on a Level is the third; hints run out at zero. */
export const HINT_STAGES = 3;
export function useHint(state, levelId) {
  if (!(state.hintsLeft > 0)) return { ok: false, state, stage: 0 };
  const stage = Math.min(HINT_STAGES, ((state.hintsUsed || {})[levelId] || 0) + 1);
  const next = copyState(state);
  next.hintsLeft = state.hintsLeft - 1;
  next.hintsUsed[levelId] = (state.hintsUsed[levelId] || 0) + 1;
  return { ok: true, state: next, stage };
}

/** Someone has had enough of the player. They stay gone. */
export function markLeft(state, characterId) {
  if (!characterId || (state.left && state.left[characterId])) return state;
  const next = copyState(state);
  next.left[characterId] = true;
  return next;
}

// ---- Extra_Room, Key and exit rules (Req 8.7, 8.9, 10.3-10.6, 10.10) ----
// Pure rules only. The environmental reaction lives in engine/extraRoomFlow.js.

export const EXTRA_REASONS = Object.freeze({
  INCONCLUSIVE: 'inconclusive',
  NOT_EXTRA_ROOM: 'not_extra_room',
  EXTRA_ROOM_INCOMPLETE: 'extra_room_incomplete',
  ALREADY_COLLECTED: 'already_collected',
});

const validLevel = (n) => Number.isInteger(n) && n >= MIN_LEVEL && n <= MAX_LEVEL;

/** Objective id for a Level's Extra_Room objective. */
export const extraRoomObjectiveId = (levelId) => `extra_room:${levelId}`;
/** Objective-set marker recorded when a Level's exit route is unlocked. */
export const exitUnlockedId = (levelId) => `exit_unlocked:${levelId}`;

export const isExtraRoomComplete = (state, levelId) => state.completedObjectives.has(extraRoomObjectiveId(levelId));
export const isKeyCollected = (state, levelId) => validLevel(levelId) && state.collectedKeys[levelId - 1] === true;
export const isExitUnlocked = (state, levelId) => state.completedObjectives.has(exitUnlockedId(levelId));

/**
 * Complete the confirming examination for a Level's Extra_Room objective.
 * `room` is the examined room: { id, kind }. Only a true Extra_Room (kind 'extra') of the same Level completes it.
 * A Decoy_Room (kind 'decoy') returns result 'inconclusive' and leaves the state unchanged (Req 8.9).
 * Returns { ok, state, reason, result } with result 'confirmed' | 'inconclusive' | 'rejected'.
 * Idempotent: repeating a confirmed examination returns ok with the same state.
 */
export function completeExtraRoom(state, levelId, room) {
  const rej = (reason, result = 'rejected') => ({ ...reject(state, reason), result });
  if (!validLevel(levelId) || levelId !== state.currentLevel || !room || typeof room.id !== 'string') {
    return rej(REASONS.INVALID_ARGUMENT);
  }
  if (room.kind === 'decoy') return rej(EXTRA_REASONS.INCONCLUSIVE, 'inconclusive');
  if (room.kind !== 'extra') return rej(EXTRA_REASONS.NOT_EXTRA_ROOM);
  if (isExtraRoomComplete(state, levelId)) return { ...ok(state), result: 'confirmed' };
  return { ...ok(completeObjective(state, extraRoomObjectiveId(levelId))), result: 'confirmed' };
}

/**
 * Add the Level's Key and unlock its exit route. Rejected unless the same Level's Extra_Room objective is complete
 * (Req 10.10). Records the exit-unlocked marker so the exit stays open after save/load (Req 10.6).
 */
export function collectKey(state, levelId) {
  if (!validLevel(levelId) || levelId !== state.currentLevel) return reject(state, REASONS.INVALID_ARGUMENT);
  if (!isExtraRoomComplete(state, levelId)) return reject(state, EXTRA_REASONS.EXTRA_ROOM_INCOMPLETE);
  if (isKeyCollected(state, levelId)) return reject(state, EXTRA_REASONS.ALREADY_COLLECTED);
  const next = copyState(state);
  next.collectedKeys[levelId - 1] = true;
  next.completedObjectives.add(exitUnlockedId(levelId));
  return ok(next);
}

/**
 * HUD objective text (at most 12 words, Req 10.1). Never names the Extra_Room before it is confirmed (Req 8.5).
 * @param {{ exit?: { floorIndex: number } }} [levelDef]
 */
export function objectiveText(state, levelId, levelDef = {}) {
  if (isExitUnlocked(state, levelId)) {
    const f = levelDef.exit && Number.isInteger(levelDef.exit.floorIndex) ? levelDef.exit.floorIndex + 1 : null;
    return f ? `Exit unlocked: east end of the corridor, floor ${f}.` : 'Exit unlocked: east end of the top corridor.';
  }
  if (isExtraRoomComplete(state, levelId)) return 'Something in the building is changing.';
  return 'Find the room that does not belong.';
}
