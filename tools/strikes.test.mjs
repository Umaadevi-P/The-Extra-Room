import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, getLevel } from '../js/levelRegistry.js';
import {
  createInitialState, addStrike, applyLockdown, returnToLevel, useHint, markLeft, recordTell, completeObjective,
  completeExtraRoom, collectKey, extraRoomObjectiveId, exitUnlockedId, advanceLevel, STRIKE_LIMIT, START_HINTS, HINT_STAGES,
} from '../js/progressionManager.js';
import { serialize, parse, SAVE_REASONS } from '../js/saveSystem.js';
import { tellPlanFor } from '../js/tells.js';

const fresh = (level = LEVELS[0]) => {
  const s = createInitialState(level.startFloor, { y: 0, ...level.startPosition });
  s.currentLevel = level.id;
  return s;
};
const withKey = (level) => {
  let s = fresh(level);
  s = completeExtraRoom(s, level.id, { id: level.extraRoomId, kind: 'extra' }).state;
  return collectKey(s, level.id).state;
};

test('a new run has no strikes, three hints and no redrawn Levels', () => {
  const s = fresh();
  assert.equal(s.strikes, 0);
  assert.equal(s.hintsLeft, START_HINTS);
  assert.deepEqual(s.rerolls, {});
  assert.equal(STRIKE_LIMIT, 3);
});

test('strikes add up and the third asks for a lockdown', () => {
  let s = fresh();
  let r = addStrike(s); assert.deepEqual([r.strikes, r.lockdown], [1, false]); s = r.state;
  r = addStrike(s); assert.deepEqual([r.strikes, r.lockdown], [2, false]); s = r.state;
  r = addStrike(s); assert.deepEqual([r.strikes, r.lockdown], [3, true]);
  assert.equal(fresh().strikes, 0, 'earlier states are not changed');
});

test('lockdown with no key held costs the hints and redraws the Level', () => {
  const l1 = LEVELS[0];
  let s = recordTell(fresh(l1), 'l1_extra', 'clock', true);
  s = { ...s, strikes: 3, currentFloor: 2 };
  const r = applyLockdown(s, getLevel);
  assert.equal(r.lostKey, null);
  assert.equal(r.toLevel, 1);
  assert.equal(r.hintsLost, START_HINTS);
  assert.equal(r.state.hintsLeft, 0);
  assert.equal(r.state.strikes, 0);
  assert.equal(r.state.lockdowns, 1);
  assert.equal(r.state.rerolls[1], 1);
  assert.deepEqual(r.state.journal.tells.l1_extra, { present: [], absent: [] }, 'what was checked is forgotten');
  assert.equal(r.state.currentFloor, l1.startFloor);
  assert.equal(r.state.playerPos.x, l1.startPosition.x);
  assert.equal(s.hintsLeft, START_HINTS, 'the old state is untouched');
});

test('lockdown takes back the latest key and re-locks its exit', () => {
  const l1 = LEVELS[0], l2 = LEVELS[1];
  let s = withKey(l1);
  s = advanceLevel(s, { requiredObjectives: [], exitWalked: true, startFloor: 0 }).state;     // now in Level 2
  s = { ...s, strikes: 3 };
  assert.equal(s.currentLevel, 2);
  const r = applyLockdown(s, getLevel);
  assert.equal(r.lostKey, 1, 'the latest key held is Level 1');
  assert.equal(r.toLevel, 1, 'the player goes back to the Level that key opened');
  assert.equal(r.state.collectedKeys[0], false);
  assert.equal(r.state.completedObjectives.has(extraRoomObjectiveId(1)), false);
  assert.equal(r.state.completedObjectives.has(exitUnlockedId(1)), false);
  assert.equal(r.state.completedLevels.has(1), false);
  assert.equal(r.state.currentLevel, 1);
  assert.equal(r.state.hintsLeft, START_HINTS, 'hints are kept when a key is lost instead');
  assert.equal(l2.id, 2);
});

test('with two keys it is the higher one that goes', () => {
  let s = fresh(LEVELS[1]);
  s.collectedKeys = [true, true, false, false, false];
  s.currentLevel = 3; s.strikes = 3;
  const r = applyLockdown(s, getLevel);
  assert.equal(r.lostKey, 2);
  assert.deepEqual(r.state.collectedKeys, [true, false, false, false, false]);
  assert.equal(r.state.currentLevel, 2);
});

test('a Level whose key was just taken is redrawn when the strikes come after it', () => {
  const l1 = LEVELS[0];
  const s = { ...withKey(l1), strikes: 3 };
  const r = applyLockdown(s, getLevel);
  assert.equal(r.lostKey, 1);
  assert.equal(r.state.collectedKeys[0], false);
  assert.equal(r.state.rerolls[1], 1);
});

test('the redrawn Level shows different tells to the decoys', () => {
  const l4 = LEVELS[3];
  const s0 = fresh(l4);
  const sig = (s) => [...tellPlanFor(l4, s).assignment].map(([id, t]) => `${id}:${[...t].sort()}`).join('|');
  const before = sig(s0);
  const seen = new Set([before]);
  let s = s0;
  for (let i = 0; i < 6; i++) { s = { ...s, rerolls: { ...s.rerolls, 4: i + 1 } }; seen.add(sig(s)); }
  assert.ok(seen.size > 1, 'rerolling changes the tells');
});

test('returning to an earlier Level is allowed, going forward by it is not', () => {
  const l1 = LEVELS[0];
  let s = withKey(l1);
  s = advanceLevel(s, { requiredObjectives: [], exitWalked: true, startFloor: 0 }).state;
  assert.equal(s.currentLevel, 2);
  const back = returnToLevel(s, 1, 2, { x: 20, y: 0, z: 10, heading: -Math.PI / 2 });
  assert.ok(back.ok);
  assert.equal(back.state.currentLevel, 1);
  assert.equal(back.state.currentFloor, 2);
  assert.equal(back.state.collectedKeys[0], true, 'nothing is lost by walking back');
  assert.equal(returnToLevel(s, 3, 0, { x: 0, y: 0, z: 0, heading: 0 }).ok, false);
  assert.equal(returnToLevel(s, 2, 0, { x: 0, y: 0, z: 0, heading: 0 }).ok, false);
  assert.equal(returnToLevel(fresh(), 1, 0, { x: 0, y: 0, z: 0, heading: 0 }).ok, false);
});

test('hints run from vague to specific and run out', () => {
  let s = fresh();
  const stages = [];
  for (let i = 0; i < 3; i++) { const r = useHint(s, 1); assert.ok(r.ok); stages.push(r.stage); s = r.state; }
  assert.deepEqual(stages, [1, 2, 3]);
  assert.equal(s.hintsLeft, 0);
  assert.equal(useHint(s, 1).ok, false);
  const again = { ...s, hintsLeft: 2 };
  assert.equal(useHint(again, 1).stage, HINT_STAGES, 'the most specific stays the most specific');
  assert.equal(useHint({ ...fresh(), hintsLeft: 1 }, 2).stage, 1, 'each Level starts vague');
});

test('someone who left stays gone', () => {
  const s = markLeft(fresh(), 'wren');
  assert.equal(s.left.wren, true);
  assert.equal(markLeft(s, 'wren'), s);
  assert.equal(markLeft(s, ''), s);
});

test('strikes, hints, redrawn Levels, people who left and tells all survive a save', () => {
  let s = fresh();
  s = { ...s, strikes: 2, lockdowns: 1, hintsLeft: 1, hintsUsed: { 1: 2 }, rerolls: { 1: 1 }, left: { wren: true } };
  s = recordTell(s, 'l1_extra', 'clock', true);
  const r = parse(serialize(s));
  assert.ok(r.ok, r.reason);
  for (const k of ['strikes', 'lockdowns', 'hintsLeft']) assert.equal(r.state[k], s[k], k);
  assert.deepEqual(r.state.hintsUsed, { 1: 2 });
  assert.deepEqual(r.state.rerolls, { 1: 1 });
  assert.deepEqual(r.state.left, { wren: true });
  assert.deepEqual(r.state.journal.tells, s.journal.tells);
});

test('a save with nonsense in the new fields is refused', () => {
  const good = JSON.parse(serialize(fresh()));
  for (const [k, v] of [['strikes', -1], ['hintsLeft', 'x'], ['rerolls', { 1: -2 }], ['left', { a: false }], ['lockdowns', 1.5]]) {
    const bad = JSON.parse(JSON.stringify(good)); bad.state[k] = v;
    assert.equal(parse(JSON.stringify(bad)).reason, SAVE_REASONS.BAD_SHAPE, k);
  }
  const noTells = JSON.parse(JSON.stringify(good)); delete noTells.state.journal.tells;
  assert.equal(parse(JSON.stringify(noTells)).reason, SAVE_REASONS.BAD_SHAPE);
});

test('completing the extra-room objective still needs the right room', () => {
  const l1 = LEVELS[0];
  assert.equal(completeExtraRoom(fresh(l1), 1, { id: 'l1_utility', kind: 'decoy' }).result, 'inconclusive');
  assert.equal(completeExtraRoom(fresh(l1), 1, { id: l1.extraRoomId, kind: 'extra' }).result, 'confirmed');
  assert.ok(completeObjective(fresh(), 'x').completedObjectives.has('x'));
});
