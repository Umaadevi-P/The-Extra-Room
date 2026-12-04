import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGE_RULES, TELLS } from '../js/data/clues.js';
import { assignTells, buildStage, checkAssignment, observeAll, solve, singleTellLeaks, solvabilityReport } from '../js/clues.js';
import { Rng } from '../js/util.js';

const SEEDS = 200;

test('stage rules are well formed', () => {
  assert.equal(STAGE_RULES.length, 5);
  for (const r of STAGE_RULES) {
    assert.ok(r.required.length >= 2, `stage ${r.stage} needs at least two required tells`);
    for (const t of r.pool) assert.ok(TELLS[t], `unknown tell ${t}`);
    for (const t of r.required) assert.ok(r.pool.includes(t), `required tell ${t} missing from pool`);
    assert.ok(r.decoys >= Math.ceil(r.required.length / (r.required.length - 1)));
  }
});

test('every generated stage keeps all guarantees (200 seeds per stage)', () => {
  for (const rule of STAGE_RULES) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const s = buildStage(rule.stage, seed);
      assert.deepEqual(checkAssignment(rule, s.assignment, s.trueId), [], `stage ${rule.stage} seed ${seed}`);
    }
  }
});

test('full observation names exactly the true room', () => {
  for (const rule of STAGE_RULES) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const s = buildStage(rule.stage, seed);
      const r = solve(rule, s.roomIds, observeAll(rule, s.assignment));
      assert.equal(r.answer, s.trueId);
      assert.deepEqual(r.confirmed, [s.trueId]);
    }
  }
});

test('no single tell identifies the true room, and one tell is never enough to answer', () => {
  for (const rule of STAGE_RULES) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const s = buildStage(rule.stage, seed);
      assert.deepEqual(singleTellLeaks(rule, s.assignment, s.trueId), []);
      for (const t of rule.required) {
        const obs = new Map();
        for (const [id, tells] of s.assignment) obs.set(id, tells.has(t) ? { present: [t], absent: [] } : { present: [], absent: [t] });
        assert.equal(solve(rule, s.roomIds, obs).answer, null, `stage ${rule.stage} seed ${seed} tell ${t}`);
      }
    }
  }
});

test('observing nothing leaves every room possible', () => {
  const s = buildStage(3, 1);
  const r = solve(s.rule, s.roomIds, new Map());
  assert.equal(r.candidates.length, s.roomIds.length);
  assert.equal(r.answer, null);
});

test('a room is ruled out by an absent required tell and confirmed by all present', () => {
  const rule = STAGE_RULES[0]; // clock + hollow
  const ids = ['a', 'b', 'c'];
  const r1 = solve(rule, ids, { a: { absent: ['clock'] }, b: { present: ['clock', 'hollow'] } });
  assert.deepEqual(r1.candidates, ['b', 'c']);
  assert.equal(r1.answer, 'b');
  const r2 = solve(rule, ids, { a: { absent: ['clock'] }, b: { absent: ['hollow'] } });
  assert.equal(r2.answer, 'c');
});

test('generation is deterministic for a seed and varies across seeds', () => {
  const a = buildStage(4, 42), b = buildStage(4, 42);
  assert.equal(a.trueId, b.trueId);
  assert.deepEqual([...a.assignment].map(([id, t]) => [id, [...t].sort()]), [...b.assignment].map(([id, t]) => [id, [...t].sort()]));
  const trueIds = new Set(Array.from({ length: 30 }, (_, i) => buildStage(4, i + 1).trueId));
  assert.ok(trueIds.size > 1, 'the true room should move between seeds');
});

test('assignTells rejects rules that cannot hide the answer', () => {
  assert.throws(() => assignTells({ required: ['clock'], pool: ['clock'] }, ['a', 'b'], 'a', new Rng(1)));
  assert.throws(() => assignTells({ required: ['clock', 'hollow'], pool: ['clock', 'hollow'] }, ['a', 'b'], 'a', new Rng(1)));
  assert.throws(() => assignTells(STAGE_RULES[0], ['a', 'b', 'c'], 'z', new Rng(1)));
});

test('checkAssignment reports a broken stage', () => {
  const rule = STAGE_RULES[0];
  const bad = new Map([['a', new Set(['clock', 'hollow'])], ['b', new Set(['clock', 'hollow'])], ['c', new Set(['object'])]]);
  const problems = checkAssignment(rule, bad, 'a');
  assert.ok(problems.some((p) => /decoy b shows every required tell/.test(p)));
  assert.ok(problems.some((p) => /decoy c shows no required tell/.test(p)));
});

test('solvability report has no problems for any stage', () => {
  for (const row of solvabilityReport(SEEDS)) {
    assert.equal(row.sound, SEEDS, `stage ${row.stage}: ${row.problems.slice(0, 2).join('; ')}`);
    assert.equal(row.leaks, 0);
    assert.equal(row.partialAnswers, 0);
  }
});
