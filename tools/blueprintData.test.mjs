import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveBlueprint, layoutBlueprint, morphLines } from '../js/ui/blueprintData.js';
import { LEVELS, LEVEL_1, allRooms } from '../js/levelRegistry.js';
import { createInitialState, markRoomExplored, completeObjective, exitUnlockedId } from '../js/progressionManager.js';

const stateFor = (lv) => ({ ...createInitialState(lv.startFloor || 0, lv.startPosition), currentLevel: lv.id });
const connKey = (bp) => bp.floors.flatMap((f) => f.connections.map((c) => `${f.floorIndex}:${c.id}:${c.from}>${c.to}`));

test('Extra_Room is omitted or misdrawn per registry data, and no connection reaches an omitted room', () => {
  for (const lv of LEVELS) {
    const extra = allRooms(lv).find((r) => r.id === lv.extraRoomId);
    let s = stateFor(lv);
    for (const r of allRooms(lv)) s = markRoomExplored(s, r.id);
    const bp = deriveBlueprint(lv, s);
    const drawn = bp.floors.flatMap((f) => f.rooms);
    const e = drawn.find((r) => r.id === extra.id);
    if (!extra.onBlueprint) {
      assert.equal(e, undefined);
      for (const c of bp.floors.flatMap((f) => f.connections)) { assert.notEqual(c.from, extra.id); assert.notEqual(c.to, extra.id); }
    } else {
      assert.notDeepEqual(e.rect, { x0: extra.bounds.x0, z0: extra.bounds.z0, x1: extra.bounds.x1, z1: extra.bounds.z1 });
    }
  }
});

test('every connection exists in the registry between the same two places', () => {
  for (const lv of LEVELS) {
    let s = stateFor(lv);
    for (const r of allRooms(lv)) s = markRoomExplored(s, r.id);
    const bp = deriveBlueprint(lv, s);
    const doors = new Map(lv.floors.flatMap((f) => f.doors).map((d) => [d.id, d]));
    for (const c of bp.floors.flatMap((f) => f.connections)) {
      const d = doors.get(c.id);
      assert.ok(d); assert.equal(d.from, c.from); assert.equal(d.to, c.to);
    }
    for (const st of bp.staircases) {
      const d = lv.staircases.find((x) => x.id === st.id);
      assert.ok(d); assert.equal(d.sourceFloor, st.sourceFloor); assert.equal(d.destFloor, st.destFloor);
    }
  }
});

test('connections are stable across derivations and as exploration grows', () => {
  const s0 = markRoomExplored(stateFor(LEVEL_1), LEVEL_1.startRoomId);
  const a = deriveBlueprint(LEVEL_1, s0), b = deriveBlueprint(LEVEL_1, s0);
  assert.deepEqual(a, b);
  const s1 = markRoomExplored(s0, 'l1_kitchen');
  const later = connKey(deriveBlueprint(LEVEL_1, s1));
  for (const k of connKey(a)) assert.ok(later.includes(k));
});

test('exit route appears only after the exit is unlocked (Key collected)', () => {
  const s = markRoomExplored(stateFor(LEVEL_1), LEVEL_1.startRoomId);
  assert.equal(deriveBlueprint(LEVEL_1, s).exitRoute, null);
  const u = completeObjective(s, exitUnlockedId(1));
  const bp = deriveBlueprint(LEVEL_1, u);
  assert.equal(bp.exitRoute.doorId, LEVEL_1.exit.doorId);
  assert.ok(bp.exitRoute.stairIds.length > 0);
  assert.ok(bp.floors.flatMap((f) => f.connections).find((c) => c.id === LEVEL_1.exit.doorId).accessible);
});

test('morphLines hits both endpoints and keeps surplus lines', () => {
  const a = layoutBlueprint(deriveBlueprint(LEVELS[0], stateFor(LEVELS[0]))).lines;
  const b = layoutBlueprint(deriveBlueprint(LEVELS[1], stateFor(LEVELS[1]))).lines;
  assert.equal(morphLines(a, b, 0).length, morphLines(a, b, 1).length);
  const end = morphLines(a, b, 1);
  const sorted = (ls) => ls.map((l) => [l.kind, +l.x1.toFixed(6), +l.y1.toFixed(6)].join()).sort();
  assert.deepEqual(sorted(end.filter((l) => l.x1 !== l.x2 || l.y1 !== l.y2)), sorted(b.filter((l) => l.x1 !== l.x2 || l.y1 !== l.y2)));
});

// ---------------------------------------------------------------- Tasks 8 and 9: one floor, the ledger, the survey
import { floorPlan, areaLedger, surveyVisible, mergeAlongX, roomName, nextMark, gapLabel } from '../js/ui/blueprintData.js';
import { planViewBox, fitOrtho } from '../js/ui/blueprintView.js';
import { setPlanMark, createInitialState as freshState } from '../js/progressionManager.js';
import { serialize, parse } from '../js/saveSystem.js';

test('a floor plan names on-plan rooms, sizes them, and hatches what it leaves out', () => {
  const lv = LEVELS[0], s = stateFor(lv);
  const plan = floorPlan(lv, s, 1);
  assert.ok(plan.rooms.every((r) => r.name && r.area > 0));
  assert.ok(plan.rooms.find((r) => r.corridor).name === 'Corridor');
  assert.ok(plan.gaps.length >= 1);
  assert.ok(!plan.rooms.some((r) => r.id === lv.extraRoomId), 'the real room is never drawn as a room');
  assert.match(gapLabel(plan.gaps[0]), /m\u00b2 not on the plan$/);
  assert.equal(floorPlan(lv, s, 99), null);
});

test('neighbouring unaccounted rooms merge into one area', () => {
  const m = mergeAlongX([{ x0: 0, z0: 0, x1: 8, z1: 8, ids: ['a'] }, { x0: 8, z0: 0, x1: 16, z1: 8, ids: ['b'] }, { x0: 0, z0: 12, x1: 8, z1: 20, ids: ['c'] }]);
  assert.equal(m.length, 2);
  assert.deepEqual(m[0].ids, ['a', 'b']);
  assert.equal(roomName({ id: 'l2_ward_a' }), 'Ward A');
});

test('the ledger reaches zero only when every unmarked room on a floor has been walked', () => {
  const lv = LEVELS[0];
  let s = stateFor(lv);
  const row = (st) => areaLedger(lv, st).find((r) => r.floorIndex === 1);
  assert.ok(row(s).remaining > 0);
  for (const r of lv.floors[1].rooms.filter((x) => !x.onBlueprint)) s = markRoomExplored(s, r.id);
  assert.equal(row(s).remaining, 0);
  assert.ok(row(s).found.every((f) => Object.keys(f).sort().join() === 'area,label,roomId'));
});

test('the survey keeps unvisited rooms dark', () => {
  const lv = LEVELS[0];
  let s = stateFor(lv);
  assert.ok(surveyVisible(lv, s, 1).dark.some((d) => d.id === lv.extraRoomId));
  s = markRoomExplored(s, lv.extraRoomId);
  assert.ok(surveyVisible(lv, s, 1).shown.some((d) => d.id === lv.extraRoomId));
});

test('marks cycle ? -> yes -> no -> none, and survive a save', () => {
  assert.equal(nextMark(null), '?'); assert.equal(nextMark('?'), 'yes'); assert.equal(nextMark('yes'), 'no'); assert.equal(nextMark('no'), null);
  let s = freshState();
  s = setPlanMark(s, 'gap:1:0:120', 'yes');
  assert.equal(setPlanMark(s, 'x', 'bogus'), s);
  const back = parse(serialize(s));
  assert.ok(back.ok, back.reason);
  assert.equal(back.state.journal.marks['gap:1:0:120'], 'yes');
  s = setPlanMark(s, 'gap:1:0:120', null);
  assert.equal(s.journal.marks['gap:1:0:120'], undefined);
});

test('the survey camera shows exactly what the plan shows', () => {
  const vb = planViewBox({ x0: 0, z0: 0, x1: 24, z1: 20 });
  for (const [w, h] of [[1280, 720], [800, 1000], [1000, 1000]]) {
    const f = fitOrtho(vb, w, h);
    const fw = f.right - f.left, fh = f.top - f.bottom;
    assert.ok(Math.abs(fw / fh - w / h) < 1e-9, 'same aspect as the screen');
    assert.ok(fw >= vb.w - 1e-9 && fh >= vb.h - 1e-9, 'the whole plan fits');
    assert.ok(Math.abs(fw - vb.w) < 1e-9 || Math.abs(fh - vb.h) < 1e-9, 'and touches on one axis, like SVG meet');
    assert.equal(f.cx, vb.x + vb.w / 2);
  }
});
