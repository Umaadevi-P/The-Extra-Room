import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, allRooms } from '../js/levelRegistry.js';
import {
  createInitialState, completeObjective, markRoomExplored, recordClue, completeExtraRoom, collectKey, recordTell,
} from '../js/progressionManager.js';
import { tellPlanFor } from '../js/tells.js';
import { getStageRule } from '../js/data/clues.js';
import {
  STEP_IDS, MAX_OBJECTIVE_WORDS, buildCase, briefingFor, tipFor, levelSummary, planRooms, planSeenId, tipId,
} from '../js/caseFile.js';
import { TIPS, PREMISES } from '../js/data/caseText.js';
import { MAX_OBJECTIVE_WORDS as HUD_LIMIT } from '../js/ui/hud.js';
import { previousLine } from '../js/ui/briefingView.js';

const stateFor = (level) => ({ ...createInitialState(level.startFloor, { y: 0, ...level.startPosition }), currentLevel: level.id });
const words = (s) => s.trim().split(/\s+/).length;
const currentId = (level, state) => (buildCase(level, state).current || {}).id || null;

/** Walk a Level to completion step by step, yielding the state after each step. */
function* playthrough(level) {
  let s = stateFor(level);
  yield ['start', s];
  s = completeObjective(s, planSeenId(level.id)); yield ['plan', s];
  for (const r of planRooms(level)) s = markRoomExplored(s, r.id);
  yield ['rooms', s];
  for (const c of level.clues) s = recordClue(s, c.id);
  yield ['clues', s];
  const plan = tellPlanFor(level, s);
  for (const [room, tells] of plan.assignment) for (const t of plan.rule.pool) s = recordTell(s, room, t, tells.has(t));
  yield ['tells', s];
  for (const p of level.puzzles) s = completeObjective(s, p.id);
  yield ['puzzle', s];
  const extra = allRooms(level).find((r) => r.kind === 'extra');
  s = completeExtraRoom(s, level.id, extra).state; yield ['extra', s];
  s = collectKey(s, level.id).state; yield ['key', s];
  s = { ...s, completedLevels: new Set([...s.completedLevels, level.id]) }; yield ['exit', s];
}

test('the HUD word limit and the case limit agree', () => {
  assert.equal(MAX_OBJECTIVE_WORDS, HUD_LIMIT);
});

test('every Level is a case of eight steps with exactly one current step', () => {
  for (const level of LEVELS) {
    const c = buildCase(level, stateFor(level));
    assert.deepEqual(c.steps.map((s) => s.id), [...STEP_IDS]);
    assert.equal(c.steps.filter((s) => s.current).length, 1);
    assert.equal(c.current.id, 'plan', `Level ${level.id} starts with reading the blueprint`);
  }
});

test('the current step moves on as the player makes progress', () => {
  for (const level of LEVELS) {
    const got = [...playthrough(level)].map(([name, s]) => [name, currentId(level, s)]);
    assert.deepEqual(got, [
      ['start', 'plan'], ['plan', 'rooms'], ['rooms', 'clues'], ['clues', 'tells'], ['tells', 'puzzle'],
      ['puzzle', 'extra'], ['extra', 'key'], ['key', 'exit'], ['exit', null],
    ], `Level ${level.id}`);
  }
});

test('counters follow what the player has actually done', () => {
  const level = LEVELS[0];
  let s = completeObjective(stateFor(level), planSeenId(1));
  const rooms = planRooms(level);
  assert.ok(rooms.length >= 3);
  let c = buildCase(level, s);
  assert.equal(c.current.count, 0);
  assert.equal(c.current.total, rooms.length);
  s = markRoomExplored(s, rooms[0].id); s = markRoomExplored(s, rooms[1].id);
  c = buildCase(level, s);
  assert.equal(c.current.count, 2);
  assert.match(c.objective, new RegExp(`2 of ${rooms.length}`));
  s = markRoomExplored(s, rooms[1].id);
  assert.equal(buildCase(level, s).current.count, 2, 'entering a room twice counts once');
});

test('the room that does not belong is never counted among the rooms on the plan', () => {
  for (const level of LEVELS) {
    assert.ok(planRooms(level).every((r) => r.kind !== 'extra' && !r.corridor && r.onBlueprint), `Level ${level.id}`);
    assert.ok(planRooms(level).length > 0);
  }
});

test('once the room is confirmed the optional steps stop being asked for', () => {
  for (const level of LEVELS) {
    let s = stateFor(level);
    for (const p of level.puzzles) s = completeObjective(s, p.id);
    const extra = allRooms(level).find((r) => r.kind === 'extra');
    s = completeExtraRoom(s, level.id, extra).state;
    const c = buildCase(level, s);
    assert.equal(c.current.id, 'key', `Level ${level.id}: rooms and clues left undone must not block the key step`);
    assert.equal(c.steps.find((x) => x.id === 'rooms').done, false, 'and they are still shown honestly as not done');
  }
});

test('the objective line fits the HUD and never names the room that does not belong', () => {
  for (const level of LEVELS) {
    const extra = allRooms(level).find((r) => r.kind === 'extra');
    for (const [name, s] of playthrough(level)) {
      const text = buildCase(level, s).objective;
      assert.ok(words(text) <= MAX_OBJECTIVE_WORDS, `Level ${level.id} after ${name}: "${text}"`);
      assert.ok(!text.includes(extra.id), `Level ${level.id} after ${name} names the room`);
    }
  }
  const before = buildCase(LEVELS[0], stateFor(LEVELS[0]));
  const shown = [before.objective, ...before.steps.map((s) => s.label)].join(' | ');
  assert.ok(!/extra/i.test(shown), `nothing the player reads says "extra": ${shown}`);
});

test('tips exist for every step, appear only in Level 1, and only once', () => {
  assert.deepEqual(Object.keys(TIPS).sort(), [...STEP_IDS].sort());
  const l1 = LEVELS[0], l2 = LEVELS[1];
  const c = buildCase(l1, stateFor(l1));
  assert.equal(tipFor(l1, stateFor(l1), c.current), TIPS.plan);
  assert.equal(tipFor(l2, stateFor(l2), buildCase(l2, stateFor(l2)).current), null, 'no tips after Level 1');
  const seen = completeObjective(stateFor(l1), tipId(1, 'plan'));
  assert.equal(tipFor(l1, seen, c.current), null, 'a shown tip is not shown again');
  assert.equal(tipFor(l1, stateFor(l1), null), null);
  for (const t of Object.values(TIPS)) assert.ok(words(t) <= 24, `tips stay short: ${t}`);
});

test('the briefing numbers match the Level', () => {
  for (const level of LEVELS) {
    const b = briefingFor(level, stateFor(level));
    assert.equal(b.levelId, level.id);
    assert.equal(b.name, level.name);
    assert.ok(b.premise && b.premise === PREMISES[level.id]);
    assert.match(b.facts[0], new RegExp(`${level.floors.length} floors`));
    assert.match(b.facts[0], new RegExp(`lists ${planRooms(level).length} rooms`));
    const rule = getStageRule(level.id);
    assert.match(b.facts.find((f) => /missing from the plan/.test(f)), new RegExp(`^${rule.decoys + 1} more rooms`), `Level ${level.id} says how many rooms are missing`);
    const together = b.facts.find((f) => /together/.test(f));
    assert.ok(together, 'the rule for the real room is stated');
    assert.equal(rule.required.length >= 2, true);
    assert.ok(b.facts.some((f) => /strike/.test(f)), 'the cost of a wrong claim is stated');
    assert.ok(b.facts.some((f) => f.includes(`${level.clues.length} clues`)));
    assert.ok(b.tools.some((t) => t.key === 'Tab') && b.tools.some((t) => t.key === 'E') && b.tools.some((t) => t.key === 'B'));
    const all = JSON.stringify(b);
    for (const r of allRooms(level)) assert.ok(!all.includes(r.id), `the briefing never names room ${r.id}`);
  }
});

test('the briefing reports the Level just finished', () => {
  assert.equal(briefingFor(LEVELS[0], stateFor(LEVELS[0])).previous, null);
  const l1 = LEVELS[0], l2 = LEVELS[1];
  let s = stateFor(l1);
  for (const r of planRooms(l1)) s = markRoomExplored(s, r.id);
  s = recordClue(s, l1.clues[0].id);
  const b = briefingFor(l2, { ...s, currentLevel: 2 });
  assert.equal(b.previous.levelId, 1);
  assert.equal(b.previous.rooms.n, planRooms(l1).length);
  assert.equal(b.previous.clues.n, 1);
  assert.equal(b.previous.clues.of, l1.clues.length);
  assert.match(previousLine(b.previous), /Level 1 done: \d+ of \d+ rooms checked/);
  assert.equal(previousLine(null), '');
});

test('levelSummary counts keys held', () => {
  const l1 = LEVELS[0];
  const done = [...playthrough(l1)].pop()[1];
  const sum = levelSummary(l1, done);
  assert.equal(sum.keys, 1);
  assert.equal(sum.keyTaken, true);
  assert.equal(levelSummary(l1, stateFor(l1)).keys, 0);
});
