// Save system: pure, engine-agnostic (no Three.js). DOM-free except for an injectable
// storage object (defaults to globalThis.localStorage when present).
//
// serialize(state) -> JSON string; parse(json, opts) -> { ok, state, reason }.
// parse never throws. Set/Map fields of ProgressionState are converted to/from JSON arrays.

import { getLevel } from './levelRegistry.js';
import { START_HINTS, emptyStats } from './progressionManager.js';

// Version 2 added the notebook journal (findings, people met, statements, trust marks). Version 3 adds strikes,
// hints, redrawn Levels, people who left, and the tells the player has checked. Older saves are discarded on load
// (see discardLegacySave); main.js tells the player once.
export const SAVE_VERSION = 3;
export const SAVE_KEY = `extraRoom.progression.v${SAVE_VERSION}`;
export const LEGACY_SAVE_KEYS = Object.freeze(['extraRoom.progression.v1', 'extraRoom.progression.v2']);
export const COMPLETION_KEY = 'extraRoom.completed.v1';   // a finished game stays recorded across save versions
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 5;
const FALLBACK_MAX_FLOORS = 4; // Req 7.1: a Level has 2-4 Floors

export const SAVE_REASONS = Object.freeze({
  MISSING: 'missing',
  BAD_JSON: 'bad_json',
  BAD_VERSION: 'bad_version',
  BAD_SHAPE: 'bad_shape',
  LEVEL_OUT_OF_RANGE: 'level_out_of_range',
  FLOOR_NOT_IN_LEVEL: 'floor_not_in_level',
});

const SET_FIELDS = ['discoveredConnections', 'completedObjectives', 'exploredRooms', 'cluesFound', 'completedLevels'];
const MAP_FIELDS = ['staircaseLocks', 'roomChangeState'];

/**
 * Default floor lookup: returns the array of valid floor indices for a Level, or null when the
 * Level is not (yet) in the registry. Replace via the `floorLookup` option for tests.
 */
export function defaultFloorLookup(levelId) {
  const def = getLevel(levelId);
  return def && Array.isArray(def.floors) ? def.floors.map((f) => f.floorIndex) : null;
}

function floorBelongsToLevel(levelId, floor, floorLookup) {
  if (!Number.isInteger(floor) || floor < 0) return false;
  const r = floorLookup(levelId);
  if (typeof r === 'number') return floor < r;               // floor count
  if (Array.isArray(r)) return r.includes(floor);            // explicit indices
  return floor < FALLBACK_MAX_FLOORS;                        // Level not authored yet
}

export function serialize(state) {
  const out = {
    currentLevel: state.currentLevel,
    currentFloor: state.currentFloor,
    playerPos: { ...state.playerPos },
    collectedKeys: state.collectedKeys.slice(),
  };
  for (const f of SET_FIELDS) out[f] = [...state[f]];
  for (const f of MAP_FIELDS) out[f] = [...state[f]].map(([k, v]) => [k, v]);
  const j = state.journal || { runId: '', findings: [], met: {}, answers: {}, trust: {} };
  out.journal = { runId: j.runId, findings: j.findings.map((f) => ({ ...f })), met: { ...j.met }, answers: { ...j.answers }, trust: { ...j.trust }, tells: { ...(j.tells || {}) }, misled: { ...(j.misled || {}) }, marks: { ...(j.marks || {}) } };
  out.strikes = state.strikes || 0;
  out.lockdowns = state.lockdowns || 0;
  out.hintsLeft = Number.isInteger(state.hintsLeft) ? state.hintsLeft : START_HINTS;
  out.hintsUsed = { ...(state.hintsUsed || {}) };
  out.rerolls = { ...(state.rerolls || {}) };
  out.left = { ...(state.left || {}) };
  out.stats = { ...emptyStats(), ...(state.stats || {}) };
  return JSON.stringify({ version: SAVE_VERSION, state: out });
}

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const isStr = (v) => typeof v === 'string';
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fail = (reason) => ({ ok: false, state: null, reason });

/** Validate and copy the journal; returns null when it is malformed. Unknown fields are dropped. */
function parseJournal(j) {
  if (!isObj(j) || !isStr(j.runId) || !j.runId || !Array.isArray(j.findings)) return null;
  if (!isObj(j.met) || !isObj(j.answers) || !isObj(j.trust)) return null;
  const findings = [];
  for (const f of j.findings) {
    if (!isObj(f) || !isStr(f.id) || !isStr(f.title) || !isStr(f.text) || !Number.isInteger(f.levelId) || !Number.isInteger(f.floorIndex)) return null;
    findings.push({ id: f.id, title: f.title, text: f.text, type: isStr(f.type) ? f.type : 'find', levelId: f.levelId, floorIndex: f.floorIndex });
  }
  const met = {}, answers = {}, trust = {}, tells = {}, misled = {};
  if (!isObj(j.tells) || !isObj(j.misled)) return null;
  for (const [k, v] of Object.entries(j.misled)) { if (!Number.isInteger(v) || v < 0) return null; misled[k] = v; }
  for (const [k, v] of Object.entries(j.tells)) {
    if (!isObj(v) || !Array.isArray(v.present) || !Array.isArray(v.absent) || ![...v.present, ...v.absent].every(isStr)) return null;
    tells[k] = { present: [...v.present], absent: [...v.absent] };
  }
  for (const [k, v] of Object.entries(j.met)) { if (!isObj(v) || !Number.isInteger(v.levelId)) return null; met[k] = { levelId: v.levelId }; }
  for (const [k, v] of Object.entries(j.answers)) {
    if (!isObj(v) || !isStr(v.text) || !Number.isInteger(v.levelId)) return null;
    answers[k] = { head: isStr(v.head) ? v.head : '', text: v.text, levelId: v.levelId, ...(isStr(v.fact) && v.fact ? { fact: v.fact } : {}) };
  }
  for (const [k, v] of Object.entries(j.trust)) { if (v !== 'h' && v !== '?' && v !== 'm') return null; trust[k] = v; }
  // plan marks arrived later: a save without them is still good, a malformed set is dropped rather than failing the save
  const marks = {};
  if (isObj(j.marks)) for (const [k, v] of Object.entries(j.marks)) if (isStr(k) && k.length <= 80 && ['?', 'yes', 'no'].includes(v)) marks[k] = v;
  return { runId: j.runId, findings, met, answers, trust, tells, misled, marks };
}

export function parse(json, { floorLookup = defaultFloorLookup } = {}) {
  if (json === null || json === undefined || json === '') return fail(SAVE_REASONS.MISSING);
  let env;
  try { env = JSON.parse(json); } catch { return fail(SAVE_REASONS.BAD_JSON); }
  try {
    if (!env || typeof env !== 'object') return fail(SAVE_REASONS.BAD_SHAPE);
    if (env.version !== SAVE_VERSION) return fail(SAVE_REASONS.BAD_VERSION);
    const s = env.state;
    if (!s || typeof s !== 'object') return fail(SAVE_REASONS.BAD_SHAPE);

    if (!Number.isInteger(s.currentLevel) || s.currentLevel < MIN_LEVEL || s.currentLevel > MAX_LEVEL) {
      return fail(SAVE_REASONS.LEVEL_OUT_OF_RANGE);
    }
    if (!floorBelongsToLevel(s.currentLevel, s.currentFloor, floorLookup)) {
      return fail(SAVE_REASONS.FLOOR_NOT_IN_LEVEL);
    }
    const p = s.playerPos;
    if (!p || !isNum(p.x) || !isNum(p.y) || !isNum(p.z) || !isNum(p.heading)) return fail(SAVE_REASONS.BAD_SHAPE);
    if (!Array.isArray(s.collectedKeys) || s.collectedKeys.length !== MAX_LEVEL
        || !s.collectedKeys.every((k) => typeof k === 'boolean')) return fail(SAVE_REASONS.BAD_SHAPE);
    for (const f of SET_FIELDS) if (!Array.isArray(s[f])) return fail(SAVE_REASONS.BAD_SHAPE);
    for (const f of MAP_FIELDS) {
      if (!Array.isArray(s[f]) || !s[f].every((e) => Array.isArray(e) && e.length === 2)) return fail(SAVE_REASONS.BAD_SHAPE);
    }

    const state = {
      currentLevel: s.currentLevel,
      currentFloor: s.currentFloor,
      playerPos: { x: p.x, y: p.y, z: p.z, heading: p.heading },
      collectedKeys: s.collectedKeys.slice(),
    };
    for (const f of SET_FIELDS) state[f] = new Set(s[f]);
    for (const f of MAP_FIELDS) state[f] = new Map(s[f]);
    const journal = parseJournal(s.journal);
    if (!journal) return fail(SAVE_REASONS.BAD_SHAPE);
    state.journal = journal;
    const counts = (o) => isObj(o) && Object.values(o).every((n) => Number.isInteger(n) && n >= 0);
    if (!Number.isInteger(s.strikes) || s.strikes < 0 || !Number.isInteger(s.lockdowns) || s.lockdowns < 0) return fail(SAVE_REASONS.BAD_SHAPE);
    if (!Number.isInteger(s.hintsLeft) || s.hintsLeft < 0 || !counts(s.hintsUsed) || !counts(s.rerolls)) return fail(SAVE_REASONS.BAD_SHAPE);
    if (!isObj(s.left) || !Object.values(s.left).every((v) => v === true)) return fail(SAVE_REASONS.BAD_SHAPE);
    Object.assign(state, { strikes: s.strikes, lockdowns: s.lockdowns, hintsLeft: s.hintsLeft, hintsUsed: { ...s.hintsUsed }, rerolls: { ...s.rerolls }, left: { ...s.left } });
    // statistics came later: missing or malformed ones start from zero rather than costing the player their save
    const st = emptyStats();
    if (isObj(s.stats)) for (const k of Object.keys(st)) if (isNum(s.stats[k]) && s.stats[k] >= 0) st[k] = s.stats[k];
    state.stats = st;
    return { ok: true, state, reason: null };
  } catch {
    return fail(SAVE_REASONS.BAD_SHAPE);
  }
}

/** Number of collected Keys (k). */
export function keyCount(state) {
  return state.collectedKeys.filter(Boolean).length;
}

/**
 * Exit-route unlock flags for Levels 1..5 as an array of 5 booleans: exactly Levels 1..k are
 * unlocked, where k is the collected key count (Req 17.7).
 */
export function restoreExitLocks(state) {
  const k = keyCount(state);
  return Array.from({ length: MAX_LEVEL }, (_, i) => i < k);
}

// ---- localStorage helpers ----

function getStorage(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage || null; } catch { return null; }
}

/** Store state (call after Key collected, Staircase unlocked, Level entered, Puzzle solved). */
export function save(state, storage) {
  const st = getStorage(storage);
  if (!st) return false;
  try { st.setItem(SAVE_KEY, serialize(state)); return true; } catch { return false; }
}

/** Remove saves from older versions. Returns true when one was found (so the player can be told). */
export function discardLegacySave(storage) {
  const st = getStorage(storage);
  if (!st) return false;
  let found = false;
  for (const key of LEGACY_SAVE_KEYS) {
    try { if (st.getItem(key) !== null && st.getItem(key) !== undefined) { found = true; st.removeItem(key); } } catch { /* ignore */ }
  }
  return found;
}

/**
 * Load saved state. Missing or invalid data is discarded (removed) and { ok:false } returned.
 * When an older-version save was found and removed, the failed result carries `legacyDiscarded: true`.
 */
export function load(storage, opts) {
  const st = getStorage(storage);
  if (!st) return fail(SAVE_REASONS.MISSING);
  const legacyDiscarded = discardLegacySave(st);
  let raw = null;
  try { raw = st.getItem(SAVE_KEY); } catch { /* treat as missing */ }
  const r = parse(raw, opts);
  if (!r.ok && raw !== null && raw !== undefined) {
    try { st.removeItem(SAVE_KEY); } catch { /* ignore */ }
  }
  if (!r.ok && legacyDiscarded) r.legacyDiscarded = true;
  return r;
}

/** Clear saved progression (restart). Completion record is kept. */
export function clear(storage) {
  const st = getStorage(storage);
  if (!st) return false;
  discardLegacySave(st);
  try { st.removeItem(SAVE_KEY); return true; } catch { return false; }
}

export function recordCompletion(storage) {
  const st = getStorage(storage);
  if (!st) return false;
  try { st.setItem(COMPLETION_KEY, '1'); return true; } catch { return false; }
}

export function isGameCompleted(storage) {
  const st = getStorage(storage);
  try { return !!st && st.getItem(COMPLETION_KEY) === '1'; } catch { return false; }
}
