import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../js/levelRegistry.js';
import {
  createInitialState, recordTell, recordMet, recordStatement, recordMisled, completeObjective,
} from '../js/progressionManager.js';
import { serialize, parse } from '../js/saveSystem.js';
import { tellPlanFor, describeRoom, candidateRooms } from '../js/tells.js';
import { readTell, surveyRoom, resolveClaim, reshuffleFloor, holdsStill, CLAIM_WINDOW_MS } from '../js/claims.js';
import {
  TRAITS, traitFor, factsFor, factText, encodeFact, decodeFact, verdict, witnessScore, statementsOf, whoPointsAt, witnessesOf, LEAVE_SCORE,
} from '../js/witness.js';
import { hintFor } from '../js/hints.js';
import { getStageRule } from '../js/data/clues.js';
import { solve } from '../js/clues.js';
import {
  LOCKDOWN_SECONDS, lockdownScene, createLockdownController, drawLockdown, costLine,
} from '../js/lockdown.js';

const stateFor = (level, runId = 'run-a') => {
  const s = createInitialState(level.startFloor, { y: 0, ...level.startPosition });
  s.currentLevel = level.id; s.journal.runId = runId;
  return s;
};
const CHARS = ['ines', 'tobias', 'wren', 'calder', 'priya', 'lior', 'noam', 'hollis', 'odette', 'silas'];
const RUNS = Array.from({ length: 30 }, (_, i) => `run-${i}`);

// ---------------------------------------------------------------- checking tells, surveying, claiming

test('checking a tell records what the room really shows and reads out the matching text', () => {
  for (const level of LEVELS) {
    const s0 = stateFor(level), plan = tellPlanFor(level, s0);
    for (const room of candidateRooms(level)) {
      for (const t of plan.rule.pool.filter((x) => x !== 'still')) {
        const def = { tellRoom: room.id, tell: t };
        const r = readTell(level, s0, def);
        assert.equal(r.present, plan.assignment.get(room.id).has(t));
        assert.ok(r.text.length > 10);
        assert.ok((r.present ? r.state.journal.tells[room.id].present : r.state.journal.tells[room.id].absent).includes(t));
      }
    }
  }
  assert.equal(readTell(LEVELS[0], stateFor(LEVELS[0]), { tellRoom: 'nowhere', tell: 'clock' }).ok, false);
});

test('surveying twice, with a visit away between, tells whether a room holds still', () => {
  for (const level of LEVELS.filter((l) => getStageRule(l.id).pool.includes('still'))) {
    for (const runId of RUNS.slice(0, 8)) {
      let s = stateFor(level, runId);
      for (const room of candidateRooms(level)) {
        let r = surveyRoom(level, s, room.id, undefined);
        assert.equal(r.recorded, false);
        assert.match(r.message, /Baseline/);
        r = surveyRoom(level, r.state, room.id, r.mem);
        assert.equal(r.recorded, false);
        assert.match(r.message, /not left/);
        r = surveyRoom(level, r.state, room.id, { ...r.mem, left: true });
        assert.equal(r.recorded, true);
        assert.equal(holdsStill(level, s, room.id), r.state.journal.tells[room.id].present.includes('still'));
        s = r.state;
      }
    }
  }
});

test('surveying a room on the plan, or a corridor, records nothing', () => {
  const level = LEVELS[0], s = stateFor(level);
  const plain = level.floors[0].rooms.find((r) => !r.corridor && r.kind === 'normal');
  assert.equal(surveyRoom(level, s, plain.id, undefined).recorded, false);
  assert.match(surveyRoom(level, s, plain.id, undefined).message, /on the plan/);
  assert.match(surveyRoom(level, s, level.floors[0].rooms.find((r) => r.corridor).id, undefined).message, /corridor/);
});

test('claiming the real room is right; any other is a strike, and the third asks for a lockdown', () => {
  const level = LEVELS[2];
  const real = resolveClaim(level, stateFor(level), level.extraRoomId);
  assert.equal(real.result, 'right');
  assert.equal(real.state.strikes, 0);
  const decoy = candidateRooms(level).find((r) => r.kind === 'decoy').id;
  let s = stateFor(level), r;
  for (const [n, lock] of [[1, false], [2, false], [3, true]]) {
    r = resolveClaim(level, s, decoy);
    assert.deepEqual([r.result, r.strikes, r.lockdown], ['wrong', n, lock]);
    s = r.state;
  }
  assert.ok(CLAIM_WINDOW_MS >= 3000 && CLAIM_WINDOW_MS <= 10000);
});

test('a wrong claim makes the floor forget what holds still, and never shuffles the real room or a still one', () => {
  for (const level of LEVELS) {
    const plan = tellPlanFor(level, stateFor(level));
    let s = stateFor(level);
    for (const room of candidateRooms(level)) s = recordTell(s, room.id, 'still', plan.assignment.get(room.id).has('still'));
    const floorIdx = level.floors.findIndex((f) => f.rooms.some((r) => r.kind === 'decoy'));
    const standing = level.floors[floorIdx].rooms.find((r) => !r.corridor).id;
    const r = reshuffleFloor(level, s, level.floors[floorIdx].floorIndex, standing);
    for (const id of r.forgotten) {
      const o = r.state.journal.tells[id];
      assert.ok(!o.present.includes('still') && !o.absent.includes('still'), `${id} forgot`);
    }
    assert.ok(!r.shuffle.includes(level.extraRoomId), 'the real room is never moved');
    assert.ok(!r.shuffle.includes(standing));
    for (const id of r.shuffle) assert.equal(holdsStill(level, s, id), false, `${id} holds still, so it is not moved`);
    const other = Object.keys(s.journal.tells).filter((id) => !r.forgotten.includes(id));
    for (const id of other) assert.deepEqual(r.state.journal.tells[id], s.journal.tells[id], 'other floors are not touched');
  }
});

// ---------------------------------------------------------------- witnesses

test('every witness has a fixed trait for the run, and all three kinds occur', () => {
  const seen = new Set();
  for (const runId of RUNS) for (const c of CHARS) { const t = traitFor(c, runId); assert.ok(TRAITS.includes(t)); assert.equal(t, traitFor(c, runId)); seen.add(t); }
  assert.deepEqual([...seen].sort(), [...TRAITS].sort());
});

test('statements are checkable facts that match the trait', () => {
  for (const level of LEVELS) {
    for (const runId of RUNS) {
      const s = stateFor(level, runId), plan = tellPlanFor(level, s);
      for (const c of CHARS) {
        const { trait, facts } = factsFor(level, s, c);
        assert.equal(facts.length, 2);
        const truth = facts.map((f) => plan.assignment.get(f.room).has(f.tell) === f.claim);
        if (trait === 'honest') assert.deepEqual(truth, [true, true], `${c} honest`);
        if (trait === 'mistaken') assert.equal(truth.filter(Boolean).length, 1, `${c} mistaken is wrong exactly once`);
        if (trait === 'deceptive') {
          assert.deepEqual(truth, [false, false], `${c} deceptive`);
          assert.ok(facts.some((f) => f.room === level.extraRoomId && !f.claim), 'says the real room lacks something');
        }
        for (const f of facts) assert.ok(factText(level, f).includes(describeRoom(level, f.room)));
      }
    }
  }
});

test('statements are reproducible for a run and change when the Level is redrawn', () => {
  const level = LEVELS[3], s = stateFor(level, 'same');
  assert.deepEqual(factsFor(level, s, 'silas'), factsFor(level, s, 'silas'));
  const redrawn = { ...s, rerolls: { 4: 1 } };
  const sig = (st) => CHARS.map((c) => JSON.stringify(factsFor(level, st, c).facts)).join('');
  assert.notEqual(sig(s), sig(redrawn));
});

test('facts survive encoding and the player can verify or contradict them', () => {
  const level = LEVELS[0], s0 = stateFor(level);
  const plan = tellPlanFor(level, s0);
  const f = { room: level.extraRoomId, tell: 'clock', claim: true };
  assert.deepEqual(decodeFact(encodeFact(f)), f);
  assert.equal(decodeFact('nonsense'), null);
  assert.equal(verdict(s0, f), 'unchecked');
  const truth = plan.assignment.get(f.room).has('clock');
  const checked = recordTell(s0, f.room, 'clock', truth);
  assert.equal(verdict(checked, f), truth ? 'verified' : 'contradicted');
  assert.equal(verdict(recordTell(s0, f.room, 'clock', !truth), f), truth ? 'contradicted' : 'verified');
});

test('a witness who is contradicted twice or followed to a wrong claim reaches the leaving score', () => {
  const level = LEVELS[0];
  let s = stateFor(level);
  assert.ok(!getStageRule(1).required.includes('object'), 'object is only noise on Level 1');
  const lie = { room: 'l1_utility', tell: 'object', claim: true };
  s = recordMet(s, 'wren');
  s = recordStatement(s, '1:wren:2', { head: 'x', text: 'Something in it is made wrongly.', fact: encodeFact(lie) });
  assert.equal(statementsOf(s, 'wren').length, 1);
  assert.equal(witnessScore(s, 'wren'), 0);
  s = recordTell(s, 'l1_utility', 'object', false);
  assert.equal(witnessScore(s, 'wren'), -1, 'contradicted');
  assert.deepEqual(whoPointsAt(level, s, 'l1_utility'), [], 'a tell that is not required does not point at the room');
  const req = { room: 'l1_utility', tell: getStageRule(1).required[0], claim: true };
  s = recordStatement(s, '1:wren:3', { head: 'y', text: 'It shows it.', fact: encodeFact(req) });
  assert.deepEqual(whoPointsAt(level, s, 'l1_utility'), ['wren']);
  s = recordMisled(s, ['wren']);
  assert.ok(witnessScore(s, 'wren') <= LEAVE_SCORE, `score ${witnessScore(s, 'wren')}`);
  assert.equal(recordMisled(s, []), s);
});

test('honest statements alone are enough to find the real room', () => {
  for (const level of LEVELS) {
    for (const runId of RUNS.slice(0, 15)) {
      const s = stateFor(level, runId), plan = tellPlanFor(level, s);
      const obs = {};
      for (const c of CHARS) {
        const { trait, facts } = factsFor(level, s, c);
        if (trait !== 'honest') continue;
        for (const f of facts) { const o = obs[f.room] || (obs[f.room] = { present: [], absent: [] }); (f.claim ? o.present : o.absent).push(f.tell); }
      }
      // whatever honest people said never contradicts the real room
      const r = solve(plan.rule, plan.ids, obs);
      assert.ok(r.candidates.includes(level.extraRoomId), `Level ${level.id} ${runId}: the real room is never ruled out`);
    }
  }
});

test('journal records the facts, who was misled, and survives a save', () => {
  const level = LEVELS[0];
  let s = stateFor(level);
  s = recordMet(s, 'ines');
  s = recordStatement(s, '1:ines:2', { head: 'About the rooms', text: 'Said.', fact: 'l1_extra|clock|1' });
  s = recordMisled(s, ['ines']);
  const back = parse(serialize(s));
  assert.ok(back.ok, back.reason);
  assert.equal(back.state.journal.answers['1:ines:2'].fact, 'l1_extra|clock|1');
  assert.deepEqual(back.state.journal.misled, { ines: 1 });
  assert.equal(completeObjective(s, 'x').journal.misled.ines, 1);
});

test('witnesses placed on a Level are on the plan, not in the start room or a candidate room', () => {
  for (const level of LEVELS) {
    const ws = witnessesOf(level);
    for (const w of ws) {
      const room = level.floors.flatMap((f) => f.rooms).find((r) => r.id === w.roomId);
      assert.ok(room.onBlueprint && room.kind !== 'extra' && room.kind !== 'decoy', `${w.id} in ${w.roomId}`);
      assert.notEqual(w.roomId, level.startRoomId);
    }
    assert.equal(ws.length, level.id === 1 ? 0 : 2, `Level ${level.id} has ${level.id === 1 ? 'nobody' : 'two people'}`);
  }
});

// ---------------------------------------------------------------- hints

test('hints get more specific and the last one names the room', () => {
  for (const level of LEVELS) {
    const h = [1, 2, 3].map((n) => hintFor(level, n));
    assert.match(h[0], /Floor \d+/);
    assert.match(h[1], /(north|south) side/);
    assert.ok(h[2].includes(describeRoom(level, level.extraRoomId)));
    assert.ok(h[0].length < h[2].length);
    assert.equal(hintFor(level, 9), h[2]);
  }
});

// ---------------------------------------------------------------- lockdown cinematic

test('the lockdown scene runs about eight seconds: lights fail, the eye opens, a lantern appears, then it fades', () => {
  assert.ok(LOCKDOWN_SECONDS >= 7 && LOCKDOWN_SECONDS <= 9);
  const at = (t) => lockdownScene(t, { lostKey: 2 });
  assert.equal(at(0).light > 0.5, true);
  assert.equal(at(3.4).light < 0.2, true, 'the lights are out');
  assert.equal(at(3.6).eye > 0.9, true, 'Mother is looking');
  assert.equal(at(5.5).eye < at(3.6).eye, true, 'and then looks away');
  assert.equal(at(1).lantern, 0);
  assert.equal(at(6.5).lantern, 1, 'the helper arrives');
  assert.equal(at(LOCKDOWN_SECONDS).fade, 1);
  assert.equal(at(LOCKDOWN_SECONDS).done, true);
  assert.equal(at(2).done, false);
  assert.match(at(7.5).caption, /Key 2 has been taken back/);
  assert.ok(at(5.2).caption.includes('hand'), 'rescue, not capture');
});

test('the cost line says what was lost', () => {
  assert.match(costLine({ lostKey: 3 }), /Key 3/);
  assert.match(costLine({ hintsLost: 3 }), /hints/);
  assert.match(costLine({}), /starts again/);
});

test('the controller finishes once, whether it ends, is skipped, or both', () => {
  let n = 0;
  const a = createLockdownController({ onDone: () => { n++; } });
  while (!a.update(0.5));
  a.skip(); a.update(1);
  assert.equal(n, 1);
  let m = 0;
  const b = createLockdownController({ onDone: () => { m++; } });
  b.update(1); assert.equal(b.finished, false);
  b.skip(); b.skip(); b.update(10);
  assert.equal(m, 1);
  assert.equal(b.finished, true);
  const c = createLockdownController({});
  assert.doesNotThrow(() => { c.skip(); c.update(20); });
});

test('every frame of the cinematic can be drawn', () => {
  const calls = [];
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get: (t, k) => (k === 'createRadialGradient' ? () => grad : (...a) => { calls.push(k); }),
    set: () => true,
  });
  for (let t = 0; t <= LOCKDOWN_SECONDS + 0.1; t += 0.25) {
    assert.doesNotThrow(() => drawLockdown(ctx, 1280, 720, lockdownScene(t, { lostKey: 1 })), `t=${t}`);
  }
  assert.ok(calls.length > 100);
});
