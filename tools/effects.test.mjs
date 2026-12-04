import assert from 'node:assert/strict';
import { windowForRoom, windowsForFloor, curtainedRooms, curtainOffset, CURTAIN_SWAY, dustBudget, DUST_MAX_TOTAL, DUST_MAX_EMITTERS, seedDust, advanceDust, DUST_RADIUS, refinementFor, LEVEL_REFINEMENTS } from '../js/engine/effects.js';
import { getLevel } from '../js/levelRegistry.js';

const hall = { id: 'h', corridor: true, bounds: { x0: 0, z0: 8, x1: 24, z1: 11 } };
const north = { id: 'n', curtains: true, bounds: { x0: 0, z0: 0, x1: 8, z1: 8 } };
const south = { id: 's', windows: true, bounds: { x0: 0, z0: 11, x1: 8, z1: 19 } };
assert.deepEqual([windowForRoom(north, hall).nz, windowForRoom(south, hall).nz], [1, -1]);
assert.equal(windowForRoom({ ...north, curtains: false }, hall), null);
assert.equal(windowForRoom(hall, hall), null);

for (let i = 0; i < 500; i++) {
  const u = Math.random(), v = Math.random(), t = Math.random() * 100;
  assert.ok(Math.abs(curtainOffset(u, v, t)) <= CURTAIN_SWAY + 1e-9);
}
assert.equal(Math.abs(curtainOffset(0.5, 0, 3)), 0);

for (const q of ['high', 'low']) for (const n of [0, 1, 5, 40, 100]) {
  const b = dustBudget(q, n);
  assert.ok(b.total <= DUST_MAX_TOTAL[q] && b.emitters <= DUST_MAX_EMITTERS);
}
const d = seedDust([{ x: 3, y: 1, z: 4 }], 10, 7);
for (const t of [0, 5, 123.4]) {
  advanceDust(d.positions, d.home, d.phase, t);
  for (let i = 0; i < 10; i++) assert.ok(Math.abs(d.positions[i * 3] - d.home[i * 3]) < DUST_RADIUS);
}
assert.equal(new Set(LEVEL_REFINEMENTS.map((r) => r.name)).size, 5);
assert.equal(refinementFor(3).name, 'moss');

let curtained = 0;
for (let id = 1; id <= 5; id++) {
  const lv = getLevel(id);
  for (const f of lv.floors) curtained += curtainedRooms(f).length;
}
assert.ok(curtained >= 3, 'registry defines curtains');
console.log('effects OK, curtained rooms:', curtained);
