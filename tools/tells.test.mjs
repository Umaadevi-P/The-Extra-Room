import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, allRooms } from '../js/levelRegistry.js';
import { createInitialState, recordTell, clearTells } from '../js/progressionManager.js';
import { checkAssignment, observeAll, solve } from '../js/clues.js';
import { getStageRule, TELLS, OBJECT_TELLS } from '../js/data/clues.js';
import { DECOYS } from '../js/data/candidates.js';
import {
  tellPlan, tellPlanFor, candidateRooms, describeRoom, tellText, caseBoard, tellProgress, hashSeed, floorIndexOf,
} from '../js/tells.js';

const stateFor = (level, runId = 'run-a') => {
  const s = createInitialState(level.startFloor, { y: 0, ...level.startPosition });
  s.currentLevel = level.id; s.journal.runId = runId;
  return s;
};
const RUNS = Array.from({ length: 40 }, (_, i) => `run-${i}`);

test('every Level has 3 to 6 candidate rooms: the real one plus the decoys its clue rule asks for', () => {
  for (const level of LEVELS) {
    const rule = getStageRule(level.id);
    const c = candidateRooms(level);
    assert.equal(c.length, rule.decoys + 1, `Level ${level.id}`);
    assert.ok(c.length >= 3 && c.length <= 6);
    assert.equal(c.filter((r) => r.kind === 'extra').length, 1);
    assert.equal(c.filter((r) => r.kind === 'decoy').length, DECOYS[level.id].length);
    assert.ok(c.every((r) => !r.onBlueprint), 'candidates are all left off the plan');
    assert.ok(new Set(c.map((r) => floorIndexOf(level, r.id))).size >= 2, 'candidates are spread over floors');
  }
});

test('every candidate has one thing to check per object tell and one claim plaque', () => {
  for (const level of LEVELS) {
    const rule = getStageRule(level.id);
    for (const r of candidateRooms(level)) {
      for (const t of rule.pool.filter((x) => OBJECT_TELLS.includes(x))) {
        assert.equal(r.interactables.filter((i) => i.type === 'tell' && i.tell === t).length, 1, `${r.id} ${t}`);
      }
      assert.equal(r.interactables.filter((i) => i.type === 'claim').length, 1);
      assert.equal(r.interactables.some((i) => i.type === 'tell' && i.tell === 'still'), false, 'still is read by surveying');
    }
    const claim = candidateRooms(level).flatMap((r) => r.interactables).filter((i) => i.confirmsExtra === true);
    assert.deepEqual(claim.map((i) => i.id), [level.confirmingInteractableId], 'only the real room claim plaque confirms');
  }
});

test('the tells of every run keep the clue guarantees (40 runs, rerolls included)', () => {
  for (const level of LEVELS) {
    for (const runId of RUNS) {
      for (const reroll of [0, 1, 2]) {
        const p = tellPlan(level, runId, reroll);
        assert.deepEqual(checkAssignment(p.rule, p.assignment, p.trueId), [], `Level ${level.id} ${runId} reroll ${reroll}`);
        assert.equal(p.trueId, level.extraRoomId);
      }
    }
  }
});

test('checking every tell in every candidate names exactly the real room', () => {
  for (const level of LEVELS) {
    for (const runId of RUNS.slice(0, 10)) {
      const s = stateFor(level, runId);
      const p = tellPlanFor(level, s);
      let st = s;
      for (const [room, tells] of p.assignment) for (const t of p.rule.pool) st = recordTell(st, room, t, tells.has(t));
      assert.equal(caseBoard(level, st).answer, level.extraRoomId, `Level ${level.id} ${runId}`);
      const tp = tellProgress(level, st);
      assert.equal(tp.n, tp.of);
    }
  }
});

test('no single check gives the room away', () => {
  for (const level of LEVELS) {
    const rule = getStageRule(level.id);
    for (const runId of RUNS.slice(0, 10)) {
      const p = tellPlan(level, runId);
      for (const t of rule.pool) {
        let st = stateFor(level, runId);
        for (const [room, tells] of p.assignment) st = recordTell(st, room, t, tells.has(t));
        assert.equal(caseBoard(level, st).answer, null, `Level ${level.id} ${runId} after only ${t}`);
      }
    }
  }
});

test('the tells depend on the run and on rerolls', () => {
  for (const level of LEVELS.filter((l) => getStageRule(l.id).decoys >= 3)) {
    const sig = (p) => [...p.assignment].map(([id, t]) => `${id}:${[...t].sort()}`).join('|');
    assert.ok(new Set(RUNS.map((r) => sig(tellPlan(level, r)))).size > 3, `Level ${level.id} varies by run`);
    const changed = RUNS.filter((r) => sig(tellPlan(level, r, 0)) !== sig(tellPlan(level, r, 1))).length;
    assert.ok(changed > RUNS.length / 2, `Level ${level.id}: a lockdown redraws the tells for most runs (${changed} of ${RUNS.length})`);
  }
  const l = LEVELS[3];
  assert.equal(JSON.stringify([...tellPlan(l, 'same').assignment].map(([k, v]) => [k, [...v].sort()])), JSON.stringify([...tellPlan(l, 'same').assignment].map(([k, v]) => [k, [...v].sort()])), 'same run, same tells');
  assert.notEqual(hashSeed('a'), hashSeed('b'));
});

test('room descriptions are unique within a Level and never give the real room away', () => {
  for (const level of LEVELS) {
    const labels = candidateRooms(level).map((r) => describeRoom(level, r.id));
    assert.equal(new Set(labels).size, labels.length, `Level ${level.id}: ${labels.join(' / ')}`);
    for (const r of candidateRooms(level)) {
      const text = describeRoom(level, r.id);
      assert.ok(!text.includes(r.id), 'no room id');
      assert.ok(!/extra/i.test(text), 'no mention of the extra theme');
      assert.match(text, /^Floor \d+, (north|south) side/);
    }
  }
});

test('every tell has distinct text for present and absent', () => {
  for (const t of Object.keys(TELLS)) {
    assert.ok(tellText(t, true).length > 10 && tellText(t, false).length > 10, t);
    assert.notEqual(tellText(t, true), tellText(t, false));
  }
  assert.equal(tellText('nonsense', true), '');
});

test('recordTell replaces an older reading and clearTells forgets it', () => {
  let s = stateFor(LEVELS[0]);
  s = recordTell(s, 'l1_extra', 'clock', true);
  assert.equal(recordTell(s, 'l1_extra', 'clock', true), s);
  s = recordTell(s, 'l1_extra', 'clock', false);
  assert.deepEqual(s.journal.tells.l1_extra, { present: [], absent: ['clock'] });
  s = recordTell(s, 'l1_extra', 'hollow', true);
  const cleared = clearTells(s, ['l1_extra'], 'clock');
  assert.deepEqual(cleared.journal.tells.l1_extra, { present: ['hollow'], absent: [] });
  assert.deepEqual(clearTells(s, ['l1_extra']).journal.tells.l1_extra, { present: [], absent: [] });
  assert.equal(clearTells(s, ['nowhere']), s);
});

test('solve is consistent with the board for a partly checked Level', () => {
  const level = LEVELS[0], s0 = stateFor(level);
  const p = tellPlanFor(level, s0);
  const obs = observeAll(p.rule, p.assignment);
  const ids = candidateRooms(level).map((r) => r.id);
  assert.equal(solve(p.rule, ids, obs).answer, level.extraRoomId);
  assert.ok(allRooms(level).filter((r) => r.kind === 'decoy').length === 2);
});
