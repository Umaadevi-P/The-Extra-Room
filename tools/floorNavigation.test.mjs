import test from 'node:test';
import assert from 'node:assert/strict';
import { headingToYaw, findRoomAt, staircaseAt, landingFor, STAIR_TRIGGER_MARGIN } from '../js/engine/floorNavigation.js';
import { LEVEL_1, getFloor } from '../js/levelRegistry.js';
import { createInitialState, useStaircase, markRoomExplored } from '../js/progressionManager.js';

// Footprints as buildFloorColliders produces them (staircase along x: 1.5 long, 2 wide).
const colliders = (s) => ({ furniture: [{ id: s.id, footprint: { minX: s.position.x - 0.75, maxX: s.position.x + 0.75, minZ: s.position.z - 1, maxZ: s.position.z + 1 } }] });

test('headingToYaw maps registry heading to a matching forward vector', () => {
  for (const h of [0, Math.PI / 2, -Math.PI / 2, 1]) {
    const y = headingToYaw(h);
    assert.ok(Math.abs(-Math.sin(y) - Math.sin(h)) < 1e-9);
    assert.ok(Math.abs(-Math.cos(y) - Math.cos(h)) < 1e-9);
  }
});

test('findRoomAt prefers rooms over corridors and finds the start room', () => {
  const fd = getFloor(LEVEL_1, 0);
  assert.equal(findRoomAt(fd, 4, 4).id, LEVEL_1.startRoomId);
  assert.ok(findRoomAt(fd, 12, 10).corridor);
  assert.equal(findRoomAt(fd, 4, 8).id, LEVEL_1.startRoomId); // shared edge: room wins
});

test('staircaseAt triggers near the stairs but not at the landing', () => {
  const s = LEVEL_1.staircases[0];
  const c = colliders(s);
  assert.equal(staircaseAt(LEVEL_1, 0, c, s.landingA.x, s.landingA.z), null);
  assert.equal(staircaseAt(LEVEL_1, 0, c, s.position.x - 0.75 - STAIR_TRIGGER_MARGIN + 0.01, s.position.z).id, s.id);
  assert.equal(staircaseAt(LEVEL_1, 2, c, s.position.x, s.position.z), null); // not on that floor
});

test('using a staircase moves to the destination landing and keeps the level', () => {
  const s = LEVEL_1.staircases[0];
  let st = createInitialState(0, LEVEL_1.startPosition);
  const r = useStaircase(st, s);
  assert.ok(r.ok);
  assert.equal(r.state.currentFloor, 1);
  assert.equal(r.state.currentLevel, 1);
  assert.deepEqual(landingFor(s, 1), s.landingB);
  assert.deepEqual(landingFor(s, 0), s.landingA);
  assert.equal(useStaircase(r.state, LEVEL_1.staircases[1]).ok, false); // locked
});

test('markRoomExplored records rooms', () => {
  const st = markRoomExplored(createInitialState(0), 'l1_lounge');
  assert.ok(st.exploredRooms.has('l1_lounge'));
});
