// The case: what the player is doing on a Level and how far along they are. Pure (no DOM, no three.js).
//
// A Level is a case with seven steps. Each step has a plain label, a counter where counting helps, and a done flag
// worked out from the ProgressionState. The first step that is not done is the current one and drives the HUD
// objective. Nothing here ever names or points at the Extra_Room before it is confirmed.
import { getLevel, enterableRooms } from './levelRegistry.js';
import { OCCUPANTS, LEVEL_BEATS } from './data/story.js';
import { PREMISES, TIPS, TOOLS } from './data/caseText.js';
import { isExtraRoomComplete, isKeyCollected, isExitUnlocked, objectiveText, STRIKE_LIMIT } from './progressionManager.js';
import { getStageRule, TELLS } from './data/clues.js';
import { caseBoard, tellProgress, candidateRooms } from './tells.js';

export const STEP_IDS = Object.freeze(['plan', 'rooms', 'clues', 'tells', 'puzzle', 'extra', 'key', 'exit']);
/** Steps the player may skip: they help, but the way on does not need them. */
const OPTIONAL = new Set(['plan', 'rooms', 'clues', 'tells']);
export const MAX_OBJECTIVE_WORDS = 12;

export const planSeenId = (levelId) => `plan_seen:${levelId}`;
export const briefedId = (levelId) => `briefed:${levelId}`;
export const tipId = (levelId, stepId) => `tip:${levelId}:${stepId}`;

/** Rooms the plan lists and the player can enter (the room that does not belong is not counted). */
export function planRooms(level) {
  return enterableRooms(level).filter((r) => r.onBlueprint && r.kind !== 'extra');
}

function counts(level, state) {
  const rooms = planRooms(level);
  const puzzles = (level.puzzles || []).filter((p) => p.requiredForExit !== false);
  return {
    rooms: { n: rooms.filter((r) => state.exploredRooms.has(r.id)).length, of: rooms.length },
    clues: { n: (level.clues || []).filter((c) => state.cluesFound.has(c.id)).length, of: (level.clues || []).length },
    puzzles: { n: puzzles.filter((p) => state.completedObjectives.has(p.id)).length, of: puzzles.length },
  };
}

/**
 * @returns {{ levelId: number, steps: {id: string, label: string, done: boolean, count: number|null, total: number|null, current: boolean}[],
 *   current: object|null, objective: string }}
 */
export function buildCase(level, state) {
  const c = counts(level, state);
  const extraDone = isExtraRoomComplete(state, level.id);
  const raw = [
    { id: 'plan', label: 'Read the blueprint', done: state.completedObjectives.has(planSeenId(level.id)) },
    { id: 'rooms', label: 'Check the rooms on the plan', done: c.rooms.n >= c.rooms.of, count: c.rooms.n, total: c.rooms.of },
    { id: 'clues', label: 'Collect the clues', done: c.clues.n >= c.clues.of, count: c.clues.n, total: c.clues.of },
    // done once the checks made so far single out one room; the counter shows how many checks exist
    { id: 'tells', label: 'Check the unmarked rooms', done: caseBoard(level, state).answer !== null, count: tellProgress(level, state).n, total: tellProgress(level, state).of },
    { id: 'puzzle', label: 'Solve the puzzle', done: c.puzzles.n >= c.puzzles.of, count: c.puzzles.of > 1 ? c.puzzles.n : null, total: c.puzzles.of > 1 ? c.puzzles.of : null },
    { id: 'extra', label: 'Find the room that does not belong', done: extraDone },
    { id: 'key', label: 'Take the key', done: isKeyCollected(state, level.id) },
    { id: 'exit', label: 'Go through the exit', done: state.completedLevels.has(level.id) },
  ].map((s) => ({ count: null, total: null, ...s }));
  const current = raw.find((s) => !s.done && !(OPTIONAL.has(s.id) && extraDone)) || null;
  const steps = raw.map((s) => ({ ...s, current: s === current }));
  const cur = steps.find((s) => s.current) || null;
  return { levelId: level.id, steps, current: cur, objective: objectiveFor(level, state, cur), memories: memoriesFor(level, state) };
}

/** Family memories on a Level: its three documents and its photograph. Optional, never needed to finish. */
export function memoriesFor(level, state) {
  const items = level.floors.flatMap((f) => f.rooms.flatMap((r) => r.interactables)).filter((i) => i.reveal || i.storyPhoto);
  const n = items.filter((i) => state.completedObjectives.has(i.reveal ? `memory:${i.reveal}` : `photo:${i.storyPhoto}`)).length;
  return { n, of: items.length };
}

/** One line for the HUD, at most 12 words. */
export function objectiveFor(level, state, step) {
  if (!step) return 'Go through the exit.';
  const k = step.count !== null ? ` ${step.count} of ${step.total}.` : '';
  switch (step.id) {
    case 'plan': return 'Open the blueprint (Tab) and read the plan.';
    case 'rooms': return `Check every room on the plan:${k}`;
    case 'clues': return `Examine objects for clues:${k}`;
    case 'tells': return `Check unmarked rooms for tells:${k}`;
    case 'puzzle': return 'Solve the puzzle to open the way on.';
    case 'extra': return 'Claim the room that does not belong.';
    case 'key': return 'Take the key from its mount.';
    default: return isExitUnlocked(state, level.id) ? objectiveText(state, level.id, level) : 'Go through the exit.';
  }
}

/** The tip for a step in Level 1, or null (other Levels have none, and each tip is shown once). */
export function tipFor(level, state, step) {
  if (!step || level.id !== 1 || state.completedObjectives.has(tipId(level.id, step.id))) return null;
  return TIPS[step.id] || null;
}

/** What the player did on a finished (or current) Level. */
export function levelSummary(level, state) {
  const c = counts(level, state);
  return {
    levelId: level.id, name: level.name,
    rooms: c.rooms, clues: c.clues,
    keys: state.collectedKeys.filter(Boolean).length,
    keyTaken: isKeyCollected(state, level.id),
  };
}

/** Everything the briefing card shows for a Level. `previous` is the summary of the Level just finished, if any. */
export function briefingFor(level, state) {
  const n = level.id, c = counts(level, state);
  const rule = getStageRule(n), cand = candidateRooms(level).length;
  const label = (t) => TELLS[t].label.toLowerCase();
  const facts = [
    `${level.floors.length} floors. Your plan lists ${c.rooms.of} rooms.`,
    `${cand} more rooms are missing from the plan. Only one is real. The others are copies.`,
    `The real room shows all of these together: ${rule.required.map(label).join(' and ')}. A copy shows only some of them.`,
    `In each unmarked room you can check: ${rule.pool.map(label).join(', ')}.${rule.pool.includes('still') ? ' To see whether a room holds still, survey it (R), leave, come back and survey again.' : ''}`,
    `Claim a room by pressing E on its plaque twice. A wrong claim is a strike and the floor rearranges. ${STRIKE_LIMIT} strikes cause a lockdown.`,
  ];
  facts.push(`${c.clues.of} clues to find. ${c.puzzles.of === 1 ? 'One puzzle holds' : `${c.puzzles.of} puzzles hold`} the way on shut.`);
  facts.push(n === 5 ? 'The key is in the room that does not belong. All five keys open the final door.' : `Key ${n} of 5 is in the room that does not belong. It opens the exit.`);
  const people = [];
  for (const r of level.floors.flatMap((f) => f.rooms)) {
    for (const i of r.interactables || []) {
      const o = i.dialogueId && OCCUPANTS[i.dialogueId];
      if (o && !people.some((p) => p.id === i.dialogueId)) people.push({ id: i.dialogueId, name: o.name, title: o.title });
    }
  }
  const prev = n > 1 ? getLevel(n - 1) : null;
  return {
    levelId: n, heading: `Level ${n}`, name: level.name, premise: PREMISES[n] || '',
    arrival: (LEVEL_BEATS[n] && LEVEL_BEATS[n].arrival) || '', mother: (LEVEL_BEATS[n] && LEVEL_BEATS[n].mother) || '',
    facts, tools: TOOLS.map(([key, text]) => ({ key, text })), people,
    previous: prev ? levelSummary(prev, state) : null,
  };
}
