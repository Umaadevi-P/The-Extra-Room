import test from 'node:test';
import assert from 'node:assert/strict';
import { requiredObjectivesFor, applyRestoredExitLocks } from '../js/levelFlow.js';
import { LEVELS } from '../js/levelRegistry.js';
import {
  createInitialState, advanceLevel, completeObjective, extraRoomObjectiveId, exitUnlockedId, collectKey, completeExtraRoom,
} from '../js/progressionManager.js';
import { serialize, parse } from '../js/saveSystem.js';

test('required objectives are the Level puzzle ids plus extra_room:N', () => {
  for (const l of LEVELS) {
    const ids = requiredObjectivesFor(l);
    assert.ok(ids.includes(extraRoomObjectiveId(l.id)));
    for (const p of l.puzzles) assert.ok(ids.includes(p.id));
  }
});

test('advanceLevel is rejected until every required objective is complete, then moves to the next Level', () => {
  const l = LEVELS[0];
  let s = createInitialState(0, l.startPosition);
  const info = { requiredObjectives: requiredObjectivesFor(l), exitWalked: true, startFloor: 0 };
  assert.equal(advanceLevel(s, info).ok, false);
  for (const id of info.requiredObjectives) s = completeObjective(s, id);
  const r = advanceLevel(s, info);
  assert.ok(r.ok);
  assert.equal(r.state.currentLevel, 2);
});

test('restoring a save with k Keys unlocks exactly the exits of Levels 1..k', () => {
  for (let k = 0; k <= 5; k++) {
    let s = createInitialState(0, { x: 1, y: 0, z: 1, heading: 0 });
    s.collectedKeys = [0, 1, 2, 3, 4].map((i) => i < k);
    const back = parse(serialize(s));
    assert.ok(back.ok);
    const r = applyRestoredExitLocks(back.state);
    for (let n = 1; n <= 5; n++) assert.equal(r.completedObjectives.has(exitUnlockedId(n)), n <= k);
  }
});

test('a Key collected in play survives save and restore with its exit unlocked', () => {
  let s = createInitialState(0, { x: 1, y: 0, z: 1, heading: 0 });
  s = completeExtraRoom(s, 1, { id: LEVELS[0].extraRoomId, kind: 'extra' }).state;
  s = collectKey(s, 1).state;
  const r = applyRestoredExitLocks(parse(serialize(s)).state);
  assert.ok(r.completedObjectives.has(exitUnlockedId(1)));
  assert.equal(r.collectedKeys[0], true);
});
