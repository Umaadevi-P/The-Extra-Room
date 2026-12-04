// Clue engine: assigns tells to the off-plan rooms of a stage and decides which room is the true one from what the
// player has observed. Pure logic (no DOM, no Three.js), so it runs in Node tests.
//
// Guarantees for every assignment made by assignTells():
//   1. The true room shows every required tell.
//   2. Every decoy shows at least one but never all of the required tells.
//   3. Every required tell also appears on at least one decoy, so no single required tell identifies the true room.
//   4. Every other tell the true room shows (noise) also appears on at least one decoy.
import { STAGE_RULES, getStageRule } from './data/clues.js';
import { Rng } from './util.js';

const asSet = (v) => (v instanceof Set ? v : new Set(v || []));

/**
 * @param {{required: string[], pool: string[]}} rule
 * @param {string[]} roomIds ids of all off-plan rooms in the stage (true room included)
 * @param {string} trueId id of the true Extra Room
 * @param {Rng} rng seeded random source
 * @returns {Map<string, Set<string>>} tells shown by each room
 */
export function assignTells(rule, roomIds, trueId, rng) {
  const req = rule.required, k = req.length;
  if (k < 2) throw new Error('a stage rule needs at least two required tells');
  if (!roomIds.includes(trueId)) throw new Error('trueId is not one of the rooms');
  const decoys = roomIds.filter((id) => id !== trueId);
  const need = Math.ceil(k / (k - 1));                 // decoys needed so every required tell appears on one
  if (decoys.length < need) throw new Error(`need at least ${need} decoys for ${k} required tells`);
  const noise = rule.pool.filter((t) => !req.includes(t));

  const out = new Map();
  out.set(trueId, new Set(req));
  const order = rng.shuffle(req);
  let cur = 0;
  decoys.forEach((id, i) => {
    const set = new Set();
    if (i < need) {                                    // cover the required tells in a rotating window of size k-1
      for (let j = 0; j < k - 1; j++) set.add(order[(cur + j) % k]);
      cur = (cur + k - 1) % k;
    } else {                                           // extra decoys: a random partial combination
      const size = rng.int(1, k - 1);
      for (const t of rng.shuffle(req).slice(0, size)) set.add(t);
    }
    for (const t of noise) if (rng.chance(0.5)) set.add(t);
    out.set(id, set);
  });
  for (const t of noise) {
    if (rng.chance(0.4)) out.get(trueId).add(t);
  }
  // noise on the true room must never be unique to it
  for (const t of out.get(trueId)) {
    if (!decoys.some((id) => out.get(id).has(t))) out.get(rng.pick(decoys)).add(t);
  }
  return out;
}

/** Build the full set of observations a player would have after checking every tell in every room. */
export function observeAll(rule, assignment) {
  const obs = new Map();
  for (const [id, tells] of assignment) {
    const present = [], absent = [];
    for (const t of rule.pool) (tells.has(t) ? present : absent).push(t);
    obs.set(id, { present, absent });
  }
  return obs;
}

/**
 * Decide which room is the true one from observations so far.
 * `observations`: Map or object, roomId -> { present: tellId[], absent: tellId[] } (tells not observed are simply missing).
 * A room is ruled out once a required tell is observed absent. A room is confirmed once every required tell is observed present.
 * `answer` is set only when the evidence leaves exactly one possibility, otherwise null.
 */
export function solve(rule, roomIds, observations) {
  const get = (id) => (observations instanceof Map ? observations.get(id) : observations && observations[id]) || {};
  const candidates = [], confirmed = [];
  for (const id of roomIds) {
    const o = get(id), present = asSet(o.present), absent = asSet(o.absent);
    if (rule.required.some((t) => absent.has(t))) continue;
    candidates.push(id);
    if (rule.required.every((t) => present.has(t))) confirmed.push(id);
  }
  let answer = null;
  if (confirmed.length === 1) answer = confirmed[0];
  else if (candidates.length === 1) answer = candidates[0];
  return { candidates, confirmed, answer };
}

/** Pool tells that, observed alone in every room, would single out the true room. Should always be empty. */
export function singleTellLeaks(rule, assignment, trueId) {
  const leaks = [];
  for (const t of rule.pool) {
    const withTell = [...assignment].filter(([, tells]) => tells.has(t)).map(([id]) => id);
    if (withTell.length === 1 && withTell[0] === trueId) leaks.push(t);
  }
  return leaks;
}

/** List every way an assignment breaks the guarantees. An empty array means the stage is sound. */
export function checkAssignment(rule, assignment, trueId) {
  const problems = [];
  const ids = [...assignment.keys()];
  const trueTells = assignment.get(trueId);
  if (!trueTells) return ['true room has no tell record'];
  for (const t of rule.required) if (!trueTells.has(t)) problems.push(`true room lacks required tell ${t}`);
  for (const [id, tells] of assignment) {
    for (const t of tells) if (!rule.pool.includes(t)) problems.push(`room ${id} shows ${t}, which is not in the stage pool`);
    if (id === trueId) continue;
    const have = rule.required.filter((t) => tells.has(t)).length;
    if (have === rule.required.length) problems.push(`decoy ${id} shows every required tell`);
    if (have === 0) problems.push(`decoy ${id} shows no required tell`);
  }
  for (const t of singleTellLeaks(rule, assignment, trueId)) problems.push(`tell ${t} alone identifies the true room`);
  const full = solve(rule, ids, observeAll(rule, assignment));
  if (full.answer !== trueId) problems.push(`full observation gives ${full.answer || 'no single answer'}, expected ${trueId}`);
  if (full.confirmed.length !== 1) problems.push(`${full.confirmed.length} rooms confirmed after full observation`);
  return problems;
}

/** Generate one stage for a seed: room ids, which one is true, and the assignment. */
export function buildStage(stage, seed) {
  const rule = getStageRule(stage);
  if (!rule) throw new Error(`no clue rule for stage ${stage}`);
  const rng = new Rng((seed * 7919 + stage * 104729) >>> 0);
  const roomIds = Array.from({ length: rule.decoys + 1 }, (_, i) => `r${i + 1}`);
  const trueId = rng.pick(roomIds);
  return { rule, roomIds, trueId, assignment: assignTells(rule, roomIds, trueId, rng) };
}

/** Solvability table: for every stage, run `seeds` generated stages and count the ones that break a guarantee. */
export function solvabilityReport(seeds = 200) {
  return STAGE_RULES.map((rule) => {
    let sound = 0, leaks = 0, partialAnswers = 0;
    const problems = [];
    for (let seed = 1; seed <= seeds; seed++) {
      const s = buildStage(rule.stage, seed);
      const p = checkAssignment(rule, s.assignment, s.trueId);
      if (!p.length) sound++; else problems.push(`seed ${seed}: ${p[0]}`);
      leaks += singleTellLeaks(rule, s.assignment, s.trueId).length;
      // seeing only one required tell in every room must never be enough to name the room
      for (const t of rule.required) {
        const obs = new Map();
        for (const [id, tells] of s.assignment) obs.set(id, tells.has(t) ? { present: [t], absent: [] } : { present: [], absent: [t] });
        const r = solve(rule, s.roomIds, obs);
        if (r.answer) partialAnswers++;
      }
    }
    return { stage: rule.stage, rooms: rule.decoys + 1, required: rule.required.length, seeds, sound, leaks, partialAnswers, problems };
  });
}
