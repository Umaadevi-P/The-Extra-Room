import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPatrol, canSee, caughtCost, patrolPath, floorInfoFrom, patrolRuleFor, WARNING_S, NOTICE_S, DOORWAY_REACH, PATROL_RULES,
} from '../js/patrol.js';
import { LEVELS } from '../js/levelRegistry.js';

const hall = { x0: 0, z0: 8, x1: 24, z1: 12 };
const door = { id: 'd', roomId: 'r', x: 4, z: 8, open: false, isOpen() { return this.open; } };
const info = { hall, doors: [door], rooms: [{ id: 'r', x0: 0, z0: 0, x1: 8, z1: 8 }] };
const rule = { firstAfter: 5, every: [10, 10], speed: 2, sight: 8, blackout: false };
const run = (p, seconds, player, step = 0.1) => { const ev = []; for (let t = 0; t < seconds; t += step) ev.push(...p.update(step, { player })); return ev; };

test('no patrol on Levels 1 and 2; Level 4 is the hardest', () => {
  assert.equal(patrolRuleFor(1), null);
  assert.equal(patrolRuleFor(2), null);
  assert.ok(PATROL_RULES[4].firstAfter < PATROL_RULES[3].firstAfter && PATROL_RULES[4].speed > PATROL_RULES[3].speed);
  assert.equal(PATROL_RULES[4].blackout, true);
});

test('her path runs down the middle of the corridor, end to end', () => {
  const p = patrolPath(hall, true);
  assert.deepEqual(p.map((q) => q.z), [10, 10]);
  assert.ok(p[0].x < p[1].x);
  assert.ok(patrolPath(hall, false)[0].x > patrolPath(hall, false)[1].x);
});

test('she is always announced before she walks in', () => {
  const p = createPatrol(rule, info, { rand: () => 0.1 });
  const ev = run(p, 5 + WARNING_S + 0.5, { x: 100, z: 100 });
  const w = ev.findIndex((e) => e.type === 'warning'), en = ev.findIndex((e) => e.type === 'enter');
  assert.ok(w >= 0 && en > w);
});

test('in the corridor in front of her lantern you are seen; behind her, or far away, you are not', () => {
  const guard = { x: 2, z: 10, heading: Math.PI / 2 };       // facing +x
  assert.ok(canSee(guard, { x: 7, z: 10 }, info, 8));
  assert.ok(!canSee(guard, { x: -3, z: 10 }, info, 8), 'behind');
  assert.ok(!canSee(guard, { x: 20, z: 10 }, info, 8), 'too far');
});

test('a room hides you unless you stand in its open doorway where she can see it', () => {
  const guard = { x: 0.6, z: 10, heading: Math.PI / 2 };
  const nearDoor = { x: 4, z: 7 }, deep = { x: 4, z: 2 };
  door.open = false;
  assert.ok(!canSee(guard, nearDoor, info, 8), 'closed door');
  door.open = true;
  assert.ok(canSee(guard, nearDoor, info, 8), 'open door, standing in it');
  assert.ok(!canSee(guard, deep, info, 8), `more than ${DOORWAY_REACH} m into the room`);
  door.open = false;
});

test('a glance is survivable; being watched for long enough is not', () => {
  const p = createPatrol({ ...rule, speed: 0.5 }, info, { rand: () => 0 });   // enters from the west, walking east
  for (let i = 0; i < 500 && p.state !== 'walking'; i++) p.update(0.05, { player: null });
  assert.equal(p.state, 'walking');
  // seen for half the notice time, then hidden
  const glance = run(p, NOTICE_S * 0.5, { x: 4, z: 10 });
  assert.ok(glance.some((e) => e.type === 'notice') && !glance.some((e) => e.type === 'caught'));
  run(p, 3, { x: 4, z: 2 });
  assert.equal(p.noticing, 0, 'she forgets');
  const stare = run(p, NOTICE_S + 0.5, { x: p.position.x + 3, z: 10 });
  assert.equal(stare.filter((e) => e.type === 'caught').length, 1, 'counted once');
  assert.equal(p.state, 'leaving', 'and then she leaves');
});

test('hiding in a room with the door shut, she walks the whole corridor and leaves', () => {
  const p = createPatrol(rule, info, { rand: () => 0.9 });
  const ev = run(p, 5 + WARNING_S + 20, { x: 4, z: 3 });
  assert.ok(!ev.some((e) => e.type === 'caught'));
  assert.ok(ev.some((e) => e.type === 'leave'));
  assert.equal(p.state, 'idle');
});

test('nothing happens while the game is paused', () => {
  const p = createPatrol(rule, info);
  for (let i = 0; i < 1000; i++) p.update(0.1, { paused: true });
  assert.equal(p.state, 'idle');
});

test('being counted costs a hint, or the start of the floor; never the game', () => {
  assert.deepEqual(caughtCost(2), { kind: 'hint', hintsLeft: 1 });
  assert.deepEqual(caughtCost(0), { kind: 'moved', hintsLeft: 0 });
});

test('every patrolled floor in the registry has a corridor and doors she can pass', () => {
  for (const level of LEVELS.filter((l) => patrolRuleFor(l.id))) {
    for (const fl of level.floors) {
      const fi = floorInfoFrom(fl);
      assert.ok(fi && fi.hall.x1 - fi.hall.x0 > 6, `Level ${level.id} floor ${fl.floorIndex}`);
      assert.ok(fi.doors.length >= 2);
    }
  }
});
