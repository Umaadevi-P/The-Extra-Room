import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OBJECT_KINDS, objectKindFor, isUnmapped, colourWordIn, propKindFor, furnitureFacing, placeObject, openingsFrom,
  STAND_HEIGHT, WALL_INSET, SURFACE_KINDS,
} from '../js/data/objectCatalogue.js';
import { dragTurn, MAX_TILT } from '../js/engine/inspectStage.js';
import { LEVELS } from '../js/levelRegistry.js';

const room = { id: 'r', bounds: { x0: 0, z0: 0, x1: 8, z1: 8 } };

test('tells, claims, keys and passages become the objects the game talks about', () => {
  assert.equal(objectKindFor({ type: 'tell', tell: 'clock' }), 'wall_clock');
  assert.equal(objectKindFor({ type: 'tell', tell: 'hollow' }), 'wall_panel');
  assert.equal(objectKindFor({ type: 'tell', tell: 'object' }), 'keepsake');
  assert.equal(objectKindFor({ type: 'tell', tell: 'hum' }), 'air_vent');
  assert.equal(objectKindFor({ type: 'tell', tell: 'plate' }), 'door_plate');
  assert.equal(objectKindFor({ type: 'claim' }), 'claim_plaque');
  assert.equal(objectKindFor({ type: 'keyMechanism' }), 'key_box');
  assert.equal(objectKindFor({ type: 'passage' }), 'service_door');
  assert.equal(objectKindFor({ type: 'character' }), 'none');
});

test('switches: room lights, lamps, ward bells, dials, bell pulls and puzzle clocks', () => {
  assert.equal(objectKindFor({ type: 'switch', prompt: 'Toggle' }), 'light_switch');
  assert.equal(objectKindFor({ type: 'switch', title: 'Toggle desk lamp' }), 'lamp');
  assert.equal(objectKindFor({ type: 'switch', title: 'Ring bed 2' }), 'call_button');
  assert.equal(objectKindFor({ type: 'switch', title: 'Turn glasses dial' }), 'dial');
  assert.equal(objectKindFor({ type: 'switch', title: 'Pull blue bell' }), 'bell_pull');
  assert.equal(objectKindFor({ type: 'switch', title: 'Turn middle clock' }), 'puzzle_clock');
  assert.equal(colourWordIn({ title: 'Pull blue bell' }), 'blue');
});

test('titles pick the right thing, and an authored objectKind wins', () => {
  const cases = { 'Evacuation plan': 'plan_frame', 'Grandfather clock': 'tall_clock', 'Wall calendar': 'calendar', 'Guest register': 'ledger',
    'Face-down frame': 'frame_down', 'Class photograph': 'photo_frame', 'Founder portrait': 'portrait', 'Backbar mirror': 'mirror',
    'Small boots': 'boots', 'Boarders\u2019 trunk': 'trunk', 'Labelled jar': 'jars', 'Gramophone': 'gramophone', 'Order spike': 'spike' };
  for (const [title, kind] of Object.entries(cases)) assert.equal(objectKindFor({ type: 'examinable', title }), kind, title);
  assert.equal(objectKindFor({ type: 'examinable', title: 'Evacuation plan', objectKind: 'globe' }), 'globe');
  assert.equal(objectKindFor({ type: 'examinable', title: 'Evacuation plan', objectKind: 'nonsense' }), 'plan_frame');
});

test('nothing in any Level is drawn as a placeholder', () => {
  for (const level of LEVELS) for (const fl of level.floors) for (const r of fl.rooms) {
    for (const i of r.interactables) assert.ok(!isUnmapped(i), `${i.id} "${i.title}"`);
    for (const p of r.props) assert.ok(propKindFor(p.kind).kind, p.kind);
  }
});

test('prop kinds keep the detail that tells the story', () => {
  assert.deepEqual(propKindFor('umbrella_wet'), { kind: 'umbrella', variant: 'wet' });
  assert.deepEqual(propKindFor('chair_row'), { kind: 'chair_row', variant: 'row' });
  assert.equal(propKindFor('table_laid_two').kind, 'place_setting');
  assert.equal(propKindFor('nonsense').kind, null);
});

test('a wall object snaps to the nearest wall, faces into the room and sits on the wall face', () => {
  const p = placeObject({ position: { x: 3, z: 0.6 } }, 'wall_clock', room, { openings: [], taken: [] });
  assert.equal(p.mount, 'wall');
  assert.equal(p.wall, 'n');
  assert.equal(p.x, 3);
  assert.ok(Math.abs(p.z - (WALL_INSET + OBJECT_KINDS.wall_clock.d / 2)) < 1e-9);
  assert.equal(p.rotY, 0);                                    // front (+z) faces into the room
  const e = placeObject({ position: { x: 7.6, z: 4 } }, 'notice', room, { openings: [], taken: [] });
  assert.equal(e.wall, 'e');
  assert.ok(Math.abs(e.rotY + Math.PI / 2) < 1e-9);           // faces -x, back into the room
});

test('wall objects slide clear of doors and of each other, and fall back to a side table', () => {
  const door = { segment: { a: { x: 2.5, z: 8 }, b: { x: 3.5, z: 8 } } };
  const openings = openingsFrom([door], []);
  const taken = [];
  const p = placeObject({ position: { x: 3, z: 7.5 } }, 'notice', room, { openings, taken });
  assert.equal(p.wall, 's');
  const half = OBJECT_KINDS.notice.w / 2;
  assert.ok(p.x + half <= 2.5 - 0.29 || p.x - half >= 3.5 + 0.29, `notice at ${p.x} overlaps the door`);
  const q = placeObject({ position: { x: p.x, z: 7.5 } }, 'notice', room, { openings, taken });
  assert.ok(q.wall !== 's' || Math.abs(q.x - p.x) >= half * 2 - 1e-9, 'second notice overlaps the first');
  const tiny = { id: 't', bounds: { x0: 0, z0: 0, x1: 0.9, z1: 0.9 } };
  const s = placeObject({ position: { x: 0.45, z: 0.45 } }, 'plan_frame', tiny, { openings: [], taken: [] });
  assert.equal(s.stand, true);
  assert.equal(s.y, STAND_HEIGHT);
});

test('a wall object does not hang behind a wardrobe', () => {
  const wardrobe = { kind: 'wardrobe', footprint: { x0: 2, z0: 0.05, x1: 4, z1: 0.65 }, height: 2.1 };
  const p = placeObject({ position: { x: 3, z: 0.7 } }, 'notice', room, { furniture: [wardrobe], openings: [], taken: [] });
  assert.ok(p.wall !== 'n' || p.x + OBJECT_KINDS.notice.w / 2 <= 2 - 0.29 || p.x - OBJECT_KINDS.notice.w / 2 >= 4 + 0.29);
});

test('table objects sit on the furniture under them, or on a side table', () => {
  const desk = { kind: 'desk', footprint: { x0: 2, z0: 2, x1: 4, z1: 3 }, height: 0.76 };
  const on = placeObject({ position: { x: 3, z: 2.5 } }, 'ledger', room, { furniture: [desk] });
  assert.deepEqual([on.stand, on.y], [false, 0.76 * SURFACE_KINDS.desk]);
  const off = placeObject({ position: { x: 6, z: 6 } }, 'ledger', room, { furniture: [desk] });
  assert.deepEqual([off.stand, off.y], [true, STAND_HEIGHT]);
  const bed = { kind: 'bed', footprint: { x0: 5, z0: 5, x1: 7, z1: 7 }, height: 0.5 };
  assert.equal(placeObject({ position: { x: 6, z: 6 } }, 'ledger', room, { furniture: [bed] }).stand, true, 'a bed is not a table');
});

test('floor objects stand on the floor facing the room centre', () => {
  const p = placeObject({ position: { x: 4, z: 0.6 } }, 'drawers', room);
  assert.equal(p.y, 0);
  assert.ok(Math.abs(p.rotY) < 1e-9);                          // the centre is towards +z
});

test('furniture turns its back to the wall', () => {
  const sofa = { kind: 'sofa', footprint: { x0: 2, z0: 0.2, x1: 4, z1: 1.1 } };
  assert.deepEqual(furnitureFacing(sofa, room), { rotY: 0, w: 2, d: 0.9000000000000001 });
  const bed = { kind: 'bed', footprint: { x0: 0.2, z0: 3, x1: 2.2, z1: 4 } };     // long along x, against the west wall
  const f = furnitureFacing(bed, room);
  assert.ok(Math.abs(f.rotY - Math.PI / 2) < 1e-9);
  assert.equal(f.d, 2);                                         // the bed's length runs away from the wall
});

test('dragging turns the inspected object and the tilt is clamped', () => {
  assert.deepEqual(dragTurn(0, 0, 100, 0), { yaw: 1, tilt: 0 });
  assert.equal(dragTurn(0, 0, 0, 10000).tilt, MAX_TILT);
  assert.equal(dragTurn(0, 0, 0, -10000).tilt, -MAX_TILT);
});
