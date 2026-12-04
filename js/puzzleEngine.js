// Puzzle engine (task 7.7). Pure logic, no Three.js, so it runs in Node.
// Drives an in-world PuzzleDef (see levelRegistry.js / data/levelSpecs.js):
//   PuzzleDef { id, levelId, mode: 'sequence'|'arrangement', inputs: [{interactableId, states, initialState}],
//               steps, solution: [{interactableId, value}], outcome, onSolve, onFail }
// The Puzzle is solved by acting on the world's Interactables directly (no separate window, no arithmetic).
//
// Events (via on(type, fn) or the `listeners` option):
//   'input'  { puzzleId, interactableId, value }        an input changed state (drive its visual/movement)
//   'wrong'  { puzzleId, feedback, reset: true }        wrong action: play sound/movement feedback
//   'reset'  { puzzleId, inputs: {id: state} }          every input returned to its starting state
//   'solved' { puzzleId, outcome, feedback }            correct solution; outcome e.g. {type:'unlockStaircase', targetId}
//
// Sequence mode: each input is pressed once, in solution order; any out-of-order press resets.
// Arrangement mode: inputs are cycled to a state; once every input has been touched and the
// arrangement is not the solution, the puzzle fails and resets. 'observe' steps never gate or fail.

import { completeObjective, setStaircaseLock } from './progressionManager.js';
import { save } from './saveSystem.js';

export const RESULT = Object.freeze({
  IGNORED: 'ignored', ADVANCED: 'advanced', WRONG: 'wrong', SOLVED: 'solved', ALREADY_SOLVED: 'already_solved',
});

export function createPuzzleEngine(def, { listeners = {} } = {}) {
  if (!def || !Array.isArray(def.solution) || !Array.isArray(def.inputs)) throw new Error('invalid PuzzleDef');
  const handlers = {};
  for (const [k, fn] of Object.entries(listeners)) handlers[k] = [fn];
  const emit = (type, payload) => (handlers[type] || []).forEach((fn) => fn(payload));
  const inputById = new Map(def.inputs.map((i) => [i.interactableId, i]));
  const initial = () => Object.fromEntries(def.inputs.map((i) => [i.interactableId, i.initialState ?? i.states[0]]));

  let values = initial();
  let progress = 0;           // sequence: next solution index
  let touched = new Set();    // arrangement: inputs acted on since last reset
  let solved = false;

  function reset() {
    values = initial(); progress = 0; touched = new Set();
    emit('reset', { puzzleId: def.id, inputs: { ...values } });
  }
  function fail() {
    emit('wrong', { puzzleId: def.id, feedback: def.onFail && def.onFail.feedback, reset: true });
    reset();
    return RESULT.WRONG;
  }
  function win() {
    solved = true;
    emit('solved', { puzzleId: def.id, outcome: def.outcome, feedback: def.onSolve && def.onSolve.feedback });
    return RESULT.SOLVED;
  }

  /** Player acts on an input. `value` is the chosen state (optional for sequence presses). */
  function act(interactableId, value) {
    if (solved) return RESULT.ALREADY_SOLVED;
    const input = inputById.get(interactableId);
    if (!input) return RESULT.IGNORED;

    if (def.mode === 'sequence') {
      const want = def.solution[progress];
      const v = value === undefined ? want.value : value;
      if (!want || want.interactableId !== interactableId || want.value !== v) return fail();
      values[interactableId] = v;
      emit('input', { puzzleId: def.id, interactableId, value: v });
      progress += 1;
      return progress >= def.solution.length ? win() : RESULT.ADVANCED;
    }

    // arrangement: no value given means cycle to the next state
    const v = value !== undefined ? value
      : input.states[(input.states.indexOf(values[interactableId]) + 1) % input.states.length];
    if (!input.states.includes(v)) return RESULT.IGNORED;
    values[interactableId] = v;
    touched.add(interactableId);
    emit('input', { puzzleId: def.id, interactableId, value: v });
    if (def.solution.every((s) => values[s.interactableId] === s.value)) return win();
    return touched.size >= def.inputs.length ? fail() : RESULT.ADVANCED;
  }

  return {
    act, reset,
    on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    isSolved: () => solved,
    getValues: () => ({ ...values }),
    /** Restore a solved puzzle (e.g. from a save) without emitting events. */
    markSolved() { solved = true; },
    def,
  };
}

/**
 * Wire an engine to progression and save. `getState`/`setState` give access to the game's
 * ProgressionState; `storage` is optional (saveSystem falls back to localStorage).
 * On solve: completes the objective (puzzle id), applies the outcome, then saves (Req 9.4, 9.5, 17.1).
 */
export function bindProgression(engine, { getState, setState, storage } = {}) {
  engine.on('solved', ({ puzzleId, outcome }) => {
    let state = completeObjective(getState(), puzzleId);
    if (outcome && outcome.type === 'unlockStaircase') state = setStaircaseLock(state, outcome.targetId, false);
    setState(state);
    save(state, storage);
  });
  return engine;
}

/** Create engines for every Puzzle of a LevelDef, keyed by puzzle id. Puzzles without steps are skipped. */
export function createLevelPuzzles(levelDef, opts) {
  const map = new Map();
  for (const p of levelDef.puzzles || []) {
    if (Array.isArray(p.solution) && p.solution.length) map.set(p.id, createPuzzleEngine(p, opts));
  }
  return map;
}

/** Route an interaction to whichever engine owns the interactable. Returns the result or null. */
export function routeInteraction(engines, interactableId, value) {
  for (const e of engines.values()) {
    if (e.def.inputs.some((i) => i.interactableId === interactableId)) return e.act(interactableId, value);
  }
  return null;
}
