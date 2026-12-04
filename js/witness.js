// Witnesses: people who tell the player something about the unmarked rooms, and may be wrong or lying.
// Every statement is a fact about one tell in one room, so the player can check it and the notebook can mark it
// verified or contradicted. Pure (no DOM, no three.js).
import { getStageRule } from './data/clues.js';
import { tellPlanFor, candidateRooms, describeRoom, hashSeed } from './tells.js';
import { Rng } from './util.js';

export const TRAITS = Object.freeze(['honest', 'mistaken', 'deceptive']);
/** Contradicted statements and followed lies add up. At this score or lower the person walks away. */
export const LEAVE_SCORE = -2;

const CLAIMS = {
  clock: ['its clock runs backwards', 'its clock runs forwards like the rest'],
  hollow: ['the wall sounds hollow', 'the wall is solid'],
  object: ['something in it is put together wrongly', 'nothing in it is made wrongly'],
  hum: ['there is a hum at the vent', 'the vent is silent'],
  plate: ['the door plate is wrong', 'the door plate is correct'],
  still: ['nothing in it ever moves', 'things in it shift when you are away'],
};

/** What kind of witness this person is in this run. Fixed for the run, not per Level, so it can be learned. */
export function traitFor(characterId, runId) {
  const r = hashSeed(`trait:${runId}:${characterId}`) % 100;
  return r < 50 ? 'honest' : r < 78 ? 'mistaken' : 'deceptive';
}

/** { room, tell, claim } where `claim` says whether the room shows the tell. */
const fact = (room, tell, claim) => ({ room, tell, claim });

/**
 * Two facts for a person to tell on this Level.
 *  honest:    both true.
 *  mistaken:  one of them is the wrong way round, by accident.
 *  deceptive: a copy is said to show a tell it lacks, and the real room to lack one it shows.
 */
export function factsFor(level, state, characterId) {
  const plan = tellPlanFor(level, state), rule = plan.rule;
  const trait = traitFor(characterId, state.journal.runId);
  const rng = new Rng(hashSeed(`facts:${state.journal.runId}:${characterId}:${level.id}:${(state.rerolls || {})[level.id] || 0}`));
  const has = (room, t) => plan.assignment.get(room).has(t);
  const decoys = plan.ids.filter((id) => id !== plan.trueId);
  const real = plan.trueId;

  if (trait === 'deceptive') {
    const copy = rng.pick(decoys.filter((d) => rule.required.some((t) => !has(d, t))));
    const lacks = rule.required.filter((t) => !has(copy, t));
    return { trait, facts: [fact(copy, rng.pick(lacks), true), fact(real, rng.pick(rule.required), false)] };
  }
  // true facts: one about the real room's required tells, one about a copy's partial match
  const a = fact(real, rng.pick(rule.required), true);
  const copy = rng.pick(decoys);
  const t2 = rng.pick(rule.pool);
  const b = fact(copy, t2, has(copy, t2));
  if (trait === 'honest') return { trait, facts: [a, b] };
  const flip = rng.chance(0.5) ? a : b;
  return { trait, facts: [a, b].map((f) => (f === flip ? { ...f, claim: !f.claim } : f)) };
}

/** What the person says for one fact. */
export function factText(level, f) {
  return `${describeRoom(level, f.room)}: ${CLAIMS[f.tell][f.claim ? 0 : 1]}.`;
}

export const encodeFact = (f) => `${f.room}|${f.tell}|${f.claim ? 1 : 0}`;
export function decodeFact(s) {
  const [room, tell, c] = String(s || '').split('|');
  return room && tell && (c === '0' || c === '1') ? { room, tell, claim: c === '1' } : null;
}

/** Has the player found out whether this is true? */
export function verdict(state, f) {
  const o = state.journal.tells && state.journal.tells[f.room];
  if (!o) return 'unchecked';
  if (o.present.includes(f.tell)) return f.claim ? 'verified' : 'contradicted';
  if (o.absent.includes(f.tell)) return f.claim ? 'contradicted' : 'verified';
  return 'unchecked';
}

/** Statements the player has been told, with what they have learned since. */
export function statementsOf(state, characterId) {
  return Object.entries(state.journal.answers)
    .filter(([key, v]) => key.split(':')[1] === characterId && v.fact)
    .map(([, v]) => ({ fact: decodeFact(v.fact), text: v.text }))
    .filter((s) => s.fact);
}

/** verified - contradicted, minus 2 for each time the player followed their advice to a wrong claim. */
export function witnessScore(state, characterId) {
  let score = 0;
  for (const s of statementsOf(state, characterId)) {
    const v = verdict(state, s.fact);
    if (v === 'verified') score += 1; else if (v === 'contradicted') score -= 1;
  }
  return score - 2 * ((state.journal.misled && state.journal.misled[characterId]) || 0);
}

/** People whose statements point at this room as the real one (they say it shows a required tell). */
export function whoPointsAt(level, state, roomId) {
  const rule = getStageRule(level.id), out = [];
  for (const id of Object.keys(state.journal.met)) {
    if (statementsOf(state, id).some((s) => s.fact.room === roomId && s.fact.claim && rule.required.includes(s.fact.tell))) out.push(id);
  }
  return out;
}

/** The people on a Level, as the room they stand in and who they are. */
export function witnessesOf(level) {
  const out = [];
  for (const r of level.floors.flatMap((f) => f.rooms)) for (const i of r.interactables || []) if (i.dialogueId) out.push({ id: i.dialogueId, roomId: r.id, interactableId: i.id });
  return out;
}

export { candidateRooms };
