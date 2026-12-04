// Level registry: pure, engine-agnostic data (no Three.js). Consumed by buildingGeometry.js,
// progressionManager.js, blueprintView.js and tools/validate.mjs.
//
// Units are metres. Rects are { x0, z0, x1, z1 } with x0 < x1 and z0 < z1.
//
// LevelDef     { id, name, paletteIndex, palette, style, startRoomId, startFloor, exit,
//                floors: FloorDef[], staircases: StaircaseDef[], extraRoomId, decoyRoomId?,
//                clues: ClueDef[], puzzles: PuzzleDef[] }
// FloorDef     { floorIndex, rooms: RoomDef[], walls: WallSegment[], doors: DoorDef[], furniture: FurnitureDef[] }
// RoomDef      { id, theme, bounds, curtains?, blueprintBounds?, onBlueprint, kind, corridor, atmosphereOnly, mutable,
//                interactables, props }
//                kind: 'normal' | 'extra' | 'decoy' | 'optional'
//                Corridors/halls are RoomDefs with corridor: true; they do not count as enterable rooms.
//                atmosphereOnly rooms carry no Puzzle and no Clue (Req 9.6).
// StaircaseDef { id, levelId, sourceFloor, destFloor, locked, unlockedBy?, position, landingA, landingB }
//                landingA is on sourceFloor, landingB on destFloor; each is { x, z, heading } where
//                heading (radians, 0 = +z) faces away from the staircase (Req 6.10).
// DoorDef      { id, from, to, segment: { a, b, height }, locked, requiresKeyLevel?, state }

import { PALETTES } from './data/themes.js';
import { LEVEL_BEATS, ALL_REVEALS, ALL_PHOTOS } from './data/story.js';
import { LEVEL_2_SPEC, LEVEL_3_SPEC, LEVEL_4_SPEC, LEVEL_5_SPEC } from './data/levelSpecs.js';
import { getStageRule } from './data/clues.js';
import { DECOYS, TELL_ITEMS, CLAIM_ITEM, WITNESSES } from './data/candidates.js';

export const WALL_HEIGHT = 3;
export const DOOR_HEIGHT = 2.2;
export const DOOR_WIDTH = 1;

const rect = (x0, z0, x1, z1) => ({ x0, z0, x1, z1 });

// ---------- helpers that expand compact authoring data into plain data ----------

function room(id, theme, bounds, opts = {}) {
  const r = {
    id, theme, bounds,
    onBlueprint: true,
    kind: 'normal',
    corridor: false,
    atmosphereOnly: false,
    mutable: true,
    interactables: [],
    props: [],
    ...opts,
  };
  // Blueprint bounds default to the real bounds; only the Extra_Room diverges (Req 8.2).
  if (r.onBlueprint && !r.blueprintBounds) r.blueprintBounds = { ...bounds };
  return r;
}

// Door in the shared edge between a corridor and a room, centred at `at` along the edge.
function doorBetween(id, hall, rm, at, extra = {}) {
  const b = rm.bounds;
  let a, c;
  if (Math.abs(b.z1 - hall.bounds.z0) < 1e-9) { a = { x: at - DOOR_WIDTH / 2, z: b.z1 }; c = { x: at + DOOR_WIDTH / 2, z: b.z1 }; }
  else if (Math.abs(b.z0 - hall.bounds.z1) < 1e-9) { a = { x: at - DOOR_WIDTH / 2, z: b.z0 }; c = { x: at + DOOR_WIDTH / 2, z: b.z0 }; }
  else throw new Error(`room ${rm.id} does not touch hall ${hall.id}`);
  return { id, from: hall.id, to: rm.id, segment: { a, b: c, height: DOOR_HEIGHT }, locked: false, state: 'closed', ...extra };
}

// Door in the short east wall of a corridor (used for the Level exit).
function endDoor(id, hall, z, extra = {}) {
  const x = hall.bounds.x1;
  return { id, from: hall.id, to: null, segment: { a: { x, z: z - DOOR_WIDTH / 2 }, b: { x, z: z + DOOR_WIDTH / 2 }, height: DOOR_HEIGHT }, locked: false, state: 'closed', ...extra };
}

const segKey = (s) => {
  const p = [s.a, s.b].sort((u, v) => u.x - v.x || u.z - v.z);
  return `${p[0].x},${p[0].z}|${p[1].x},${p[1].z}`;
};

// Axis-aligned wall edge from (ax,az) to (bx,bz), with gaps cut where doors lie on it.
function edgeWithGaps(edge, doors) {
  const horizontal = edge.a.z === edge.b.z;
  const fixed = horizontal ? edge.a.z : edge.a.x;
  const lo = horizontal ? Math.min(edge.a.x, edge.b.x) : Math.min(edge.a.z, edge.b.z);
  const hi = horizontal ? Math.max(edge.a.x, edge.b.x) : Math.max(edge.a.z, edge.b.z);
  const gaps = [];
  for (const d of doors) {
    const s = d.segment;
    const dHoriz = s.a.z === s.b.z;
    if (dHoriz !== horizontal) continue;
    if ((dHoriz ? s.a.z : s.a.x) !== fixed) continue;
    const g0 = dHoriz ? Math.min(s.a.x, s.b.x) : Math.min(s.a.z, s.b.z);
    const g1 = dHoriz ? Math.max(s.a.x, s.b.x) : Math.max(s.a.z, s.b.z);
    if (g1 > lo && g0 < hi) gaps.push([Math.max(g0, lo), Math.min(g1, hi)]);
  }
  gaps.sort((p, q) => p[0] - q[0]);
  const out = [];
  let cur = lo;
  for (const [g0, g1] of gaps) {
    if (g0 > cur) out.push([cur, g0]);
    cur = Math.max(cur, g1);
  }
  if (cur < hi) out.push([cur, hi]);
  return out.map(([u, v]) => horizontal
    ? { a: { x: u, z: fixed }, b: { x: v, z: fixed }, height: WALL_HEIGHT }
    : { a: { x: fixed, z: u }, b: { x: fixed, z: v }, height: WALL_HEIGHT });
}

// Walls for every room (real bounds) plus the two short ends of each corridor. Door gaps are cut out.
function buildWalls(rooms, doors) {
  const seen = new Map();
  const add = (segs) => { for (const s of segs) seen.set(segKey(s), s); };
  for (const r of rooms) {
    const b = r.bounds;
    const edges = r.corridor
      ? [{ a: { x: b.x0, z: b.z0 }, b: { x: b.x0, z: b.z1 } }, { a: { x: b.x1, z: b.z0 }, b: { x: b.x1, z: b.z1 } }]
      : [
        { a: { x: b.x0, z: b.z0 }, b: { x: b.x1, z: b.z0 } },
        { a: { x: b.x1, z: b.z0 }, b: { x: b.x1, z: b.z1 } },
        { a: { x: b.x0, z: b.z1 }, b: { x: b.x1, z: b.z1 } },
        { a: { x: b.x0, z: b.z0 }, b: { x: b.x0, z: b.z1 } },
      ];
    for (const e of edges) add(edgeWithGaps(e, doors));
  }
  return [...seen.values()];
}

function furnitureFor(rooms, table) {
  const out = [];
  for (const r of rooms) {
    (table[r.id] || []).forEach(([kind, dx, dz, w, d, h], i) => {
      const cx = (r.bounds.x0 + r.bounds.x1) / 2 + dx;
      const cz = (r.bounds.z0 + r.bounds.z1) / 2 + dz;
      out.push({ id: `${r.id}_f${i}`, roomId: r.id, kind, footprint: rect(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2), height: h });
    });
  }
  return out;
}

function floor(floorIndex, rooms, doors, furnitureTable) {
  return { floorIndex, rooms, walls: buildWalls(rooms, doors), doors, furniture: furnitureFor(rooms, furnitureTable) };
}

// ---------- Level 1: an ordinary three-storey boarding house ----------
// Every floor shares a 24 x 20 m footprint: a 4 m corridor (z 8..12) with three 8 m rooms on each side.

const L1 = 'l1';
const N = (x0) => rect(x0, 0, x0 + 8, 8);    // north-side room
const S = (x0) => rect(x0, 12, x0 + 8, 20);  // south-side room
const hallRect = rect(0, 8, 24, 12);

// --- Floor 0 (ground) ---
const f0Hall = room(`${L1}_f0_hall`, 'hall1', hallRect, { corridor: true });
const f0Lounge = room(`${L1}_lounge`, 'lounge', N(0), { curtains: true });                                // start room, no Puzzle
const f0Kitchen = room(`${L1}_kitchen`, 'kitchen', N(8));
const f0Study = room(`${L1}_study`, 'study', N(16), { curtains: true });
const f0Storage = room(`${L1}_storage`, 'storage', S(0), { kind: 'optional' });
const f0Utility = room(`${L1}_utility`, 'utility', S(8), { atmosphereOnly: true });
const f0Bedroom = room(`${L1}_bedroom`, 'bedroom', S(16), { atmosphereOnly: true, curtains: true });
const f0Rooms = [f0Hall, f0Lounge, f0Kitchen, f0Study, f0Storage, f0Utility, f0Bedroom];
const f0Doors = [
  doorBetween(`${L1}_d_lounge`, f0Hall, f0Lounge, 4),
  doorBetween(`${L1}_d_kitchen`, f0Hall, f0Kitchen, 12),
  doorBetween(`${L1}_d_study`, f0Hall, f0Study, 20),
  doorBetween(`${L1}_d_storage`, f0Hall, f0Storage, 4),
  doorBetween(`${L1}_d_utility`, f0Hall, f0Utility, 12),
  doorBetween(`${L1}_d_bedroom`, f0Hall, f0Bedroom, 20),
];

// --- Floor 1 ---
const f1Hall = room(`${L1}_f1_hall`, 'hall2', hallRect, { corridor: true });
const f1Records = room(`${L1}_records`, 'records', N(0));
const f1Office = room(`${L1}_office`, 'office', N(8));
const f1Gallery = room(`${L1}_gallery`, 'gallery', N(16), { kind: 'optional' });
const f1Infirmary = room(`${L1}_infirmary`, 'infirmary', S(0), { kind: 'optional' });
const f1Clocks = room(`${L1}_clocks`, 'clocks', S(8), { atmosphereOnly: true });
// The Extra_Room is physically present but absent from the Blueprint (Req 8.2).
const f1Extra = room(`${L1}_extra`, 'extra', S(16), { kind: 'extra', onBlueprint: false, mutable: false });
const f1Rooms = [f1Hall, f1Records, f1Office, f1Gallery, f1Infirmary, f1Clocks, f1Extra];
const f1Doors = [
  doorBetween(`${L1}_d_records`, f1Hall, f1Records, 4),
  doorBetween(`${L1}_d_office`, f1Hall, f1Office, 12),
  doorBetween(`${L1}_d_gallery`, f1Hall, f1Gallery, 20),
  doorBetween(`${L1}_d_infirmary`, f1Hall, f1Infirmary, 4),
  doorBetween(`${L1}_d_clocks`, f1Hall, f1Clocks, 12),
  doorBetween(`${L1}_d_extra`, f1Hall, f1Extra, 20),
];

// --- Floor 2 (top) ---
const f2Hall = room(`${L1}_f2_hall`, 'hall3', hallRect, { corridor: true });
const f2Archive = room(`${L1}_archive`, 'archive', N(0));
const f2Chapel = room(`${L1}_chapel`, 'chapel', N(8), { atmosphereOnly: true });
const f2Rooms = [f2Hall, f2Archive, f2Chapel];
const f2Doors = [
  doorBetween(`${L1}_d_archive`, f2Hall, f2Archive, 4),
  doorBetween(`${L1}_d_chapel`, f2Hall, f2Chapel, 12),
  // Level exit: stays locked until all Level objectives are complete (Req 6.6).
  endDoor(`${L1}_exit`, f2Hall, 10, { locked: true, isLevelExit: true }),
];

// ---------- Level 1 interactables and clues (Req 5.6, 8.3) ----------
// Positions are offsets from the room centre. Observations are at most 40 words (Req 5.1).
// The start room (lounge) and atmosphere-only rooms carry no Clue and no Puzzle (Req 9.6, 9.9).

function addInteractables(rm, list) {
  const cx = (rm.bounds.x0 + rm.bounds.x1) / 2;
  const cz = (rm.bounds.z0 + rm.bounds.z1) / 2;
  for (const [key, type, dx, dz, extra = {}] of list) {
    const examinable = !!extra.observation;
    rm.interactables.push({
      id: `${rm.id}_${key}`, type, position: { x: cx + dx, y: 1, z: cz + dz },
      examinable, prompt: examinable ? 'Examine' : ({ drawer: 'Open', switch: 'Toggle' }[type] || 'Use'),
      ...extra,
    });
  }
}

addInteractables(f0Lounge, [
  ['photo', 'photo', -3, 3, { title: 'Framed photograph', illustration: 'photo', observation: 'A family on a front step, squinting into the sun. Someone has written a date on the mount, then rubbed it out with a thumb.' }],
  ['lamp', 'switch', 3.5, 0],
  ['drawer', 'drawer', 0, -3.5],
]);
addInteractables(f0Kitchen, [
  ['clock', 'examinable', 3.5, -3.5, { title: 'Kitchen clock', illustration: 'clock', observation: 'A plain wall clock. The second hand sweeps smoothly, and the time agrees with the one on the hall table.' }],
  ['drawer', 'drawer', -3, -3],
  ['switch', 'switch', 3.8, 3],
  ['rota', 'examinable', -3.5, 1, { title: 'Pinned lamp card', illustration: 'note',
    observation: 'Study lights after dark: the window lamp and the desk lamp lit, the shelf lamp always dark, so the ledger can be read without waking the house.' }],
]);
addInteractables(f0Study, [
  ['ledger', 'book', 3, 1.5, { title: 'Boarding house ledger', illustration: 'book', clueId: 'l1_clue_ledger',
    observation: 'Rooms are listed floor by floor. For the first floor the ledger lists six doors, each with a tenant. The plan pinned above it shows only five.' }],
  ['drawer', 'drawer', 0, -3],
  ['lamp', 'switch', -3.5, -1],
  // Puzzle inputs (Req 9.1): three lamps. The pinned card in the kitchen says which burn after dark.
  ['lamp_window', 'switch', -3.2, 2.8, { prompt: 'Toggle window lamp', puzzleId: `${L1}_puzzle_study`, states: ['off', 'on'], initialState: 'off' }],
  ['lamp_desk', 'switch', -1.8, 2.8, { prompt: 'Toggle desk lamp', puzzleId: `${L1}_puzzle_study`, states: ['off', 'on'], initialState: 'off' }],
  ['lamp_shelf', 'switch', 2, 3.2, { prompt: 'Toggle shelf lamp', puzzleId: `${L1}_puzzle_study`, states: ['off', 'on'], initialState: 'off' }],
]);
addInteractables(f0Storage, [
  ['slip', 'examinable', -2, 2, { title: 'Inventory slip', illustration: 'note', clueId: 'l1_clue_slip',
    observation: 'A mug, a vase, a clock, all counted twice. At the bottom, in pencil: "South-east, first floor. Everything in there is ordinary. Only one thing is not."' }],
  ['crate', 'drawer', 1, -2],
]);
addInteractables(f0Utility, [
  ['gauge', 'examinable', 2, 2, { title: 'Boiler gauge', illustration: 'clock', observation: 'The needle sits at the same mark as yesterday. A tag on the pipe reads "do not adjust".' }],
]);
addInteractables(f0Bedroom, [
  ['letter', 'book', -2.5, 3, { title: 'Folded letter', illustration: 'note', observation: 'A tenant writes home about the long corridor and the stairs at the far end. Nothing in it is unusual, except how cheerful it is.' }],
  ['drawer', 'drawer', 2, -3],
]);
addInteractables(f1Records, [
  ['register', 'book', 1, 0.5, { title: 'Room register', illustration: 'book', clueId: 'l1_clue_register',
    observation: 'Each page is a door number and a name. One entry on the first floor has a number but no name, and the ink has been scratched away with a knife.' }],
  ['drawer', 'drawer', -2, 3],
]);
addInteractables(f1Office, [
  ['plan', 'examinable', 0, -2.5, { title: 'Pinned floor plan', illustration: 'note', clueId: 'l1_clue_plan',
    observation: 'The first floor is drawn with care. In the south-east corner, a pencilled measurement of eight metres has been written beside blank paper.' }],
  ['switch', 'switch', -3.8, 0],
  ['cabinet', 'drawer', 3, 2],
]);
addInteractables(f1Gallery, [
  ['portrait', 'photo', 0, -3.5, { title: 'Portrait', illustration: 'photo', lore: true, observation: 'A stern landlady in a high collar. The brass plate reads: M., Keeper of the Register. The frame is straightened often, as if someone cannot bear it crooked.' }],
  ['plinth', 'examinable', 0, 0, { title: 'Plinth card', illustration: 'note', observation: 'A small card reads "On loan." There is no object on the plinth and no dust where one stood.' }],
]);
addInteractables(f1Infirmary, [
  ['chart', 'examinable', -2, 3, { title: 'Bedside chart', illustration: 'note', observation: 'Temperatures recorded every hour for a week. The last entry is yesterday, in a neat steady hand.' }],
  ['cabinet', 'drawer', 3, -3],
]);
addInteractables(f1Clocks, [
  ['clock', 'examinable', 3, 0, { title: 'Grandfather clock', illustration: 'clock', observation: 'The pendulum swings evenly. It agrees with every other clock in the house, to the minute.' }],
]);

// Extra_Room: one confirming examination and one key mechanism mounted in a cabinet (Req 8.6, 10.5).
// Presented like any other examinable and fixture: no glow, marker or colour cue (Req 8.4).
addInteractables(f1Extra, [
  ['calendar', 'examinable', -3.2, -2.8, { title: 'Wall calendar', illustration: 'note', confirmsExtra: true,
    observation: 'Every page is the same month. Beside it hangs the missing sixth door number from the ledger, and the paper behind it has never been papered over.' }],
  ['cabinet', 'keyMechanism', 3.6, -2, { prompt: 'Turn the key', requiresConfirmation: true }],
]);
f1Extra.anomaly = { kind: 'absent-from-blueprint' };

const furnitureTable = {
  [`${L1}_lounge`]: [['sofa', 0, -2, 3, 1, 0.9], ['table', 0, 0.5, 1.4, 0.8, 0.5]],
  [`${L1}_kitchen`]: [['counter', 0, -3, 5, 0.8, 0.9], ['table', 0, 0.5, 2, 1.2, 0.8]],
  [`${L1}_study`]: [['desk', 0, -2.5, 2, 1, 0.8], ['shelf', 3, 0, 0.5, 4, 2]],
  [`${L1}_storage`]: [['crate', -2, -2, 1, 1, 1], ['shelf', 3, 0, 0.5, 5, 2]],
  [`${L1}_utility`]: [['boiler', 2, -2, 1.5, 1.5, 1.8]],
  [`${L1}_bedroom`]: [['bed', 0, -2, 2, 2.2, 0.6], ['wardrobe', 3, 2, 0.8, 1.6, 2]],
  [`${L1}_records`]: [['shelf', -3, 0, 0.5, 5, 2], ['desk', 1, 0, 2, 1, 0.8]],
  [`${L1}_office`]: [['desk', 0, -2, 2.2, 1.1, 0.8], ['cabinet', 3, 2, 0.8, 1.6, 1.4]],
  [`${L1}_gallery`]: [['plinth', 0, 0, 1, 1, 1.1]],
  [`${L1}_infirmary`]: [['cot', -2, -2, 0.9, 2, 0.5], ['cot', 2, -2, 0.9, 2, 0.5]],
  [`${L1}_clocks`]: [['grandfather_clock', 3, 0, 0.6, 0.5, 2.2]],
  [`${L1}_extra`]: [['table', 0, 0, 1.6, 1, 0.8], ['chair', 1.5, 0, 0.5, 0.5, 0.9]],
  [`${L1}_archive`]: [['shelf', -3, 0, 0.5, 6, 2.2], ['shelf', 3, 0, 0.5, 6, 2.2]],
  [`${L1}_chapel`]: [['pew', -1.5, 0, 1.2, 4, 0.9], ['pew', 1.5, 0, 1.2, 4, 0.9]],
};

const level1Floors = [
  floor(0, f0Rooms, f0Doors, furnitureTable),
  floor(1, f1Rooms, f1Doors, furnitureTable),
  floor(2, f2Rooms, f2Doors, furnitureTable),
];

// Staircases sit at the east end of each corridor, visible when walking the main route (Req 7.3).
// Landings are 3 m west of the stairs and face away from them. Heading 0 = +z, +x = pi/2, so -x = -pi/2.
const level1Staircases = [
  {
    id: `${L1}_stair_0_1`, levelId: 1, sourceFloor: 0, destFloor: 1, locked: false,
    position: { x: 22.5, z: 10 },
    landingA: { x: 19.5, z: 10, heading: -Math.PI / 2 },
    landingB: { x: 19.5, z: 10, heading: -Math.PI / 2 },
  },
  {
    // Upper staircase is locked until the study Puzzle is solved.
    id: `${L1}_stair_1_2`, levelId: 1, sourceFloor: 1, destFloor: 2, locked: true, unlockedBy: `${L1}_puzzle_study`,
    position: { x: 22.5, z: 10 },
    landingA: { x: 19.5, z: 10, heading: -Math.PI / 2 },
    landingB: { x: 19.5, z: 10, heading: -Math.PI / 2 },
  },
];

export const LEVEL_1 = {
  id: 1,
  name: 'The Boarding House',
  paletteIndex: 0,
  palette: PALETTES[0], // 'amber'
  style: {
    architecture: 'ordinary-boarding-house',
    roomShapes: 'rectangular',
    materials: ['parquet', 'damask paper', 'painted wainscot'],
    furnitureSet: 'victorian-domestic',
    impossibility: 0, // Level 1 is ordinary (Req 7.7)
  },
  startFloor: 0,
  startRoomId: `${L1}_lounge`,
  startPosition: { x: 4, z: 4, heading: 0 }, // heading 0 = +z, facing the lounge door at z = 8
  exit: { floorIndex: 2, doorId: `${L1}_exit` },
  floors: level1Floors,
  staircases: level1Staircases,
  extraRoomId: `${L1}_extra`,
  confirmingInteractableId: `${L1}_extra_calendar`,
  key: { levelId: 1, mountInteractableId: `${L1}_extra_cabinet` },
  // Each Clue points toward the south-east room of floor 1 (the Extra_Room) and is obtained by examination (Req 8.3).
  clues: [
    { id: 'l1_clue_ledger', levelId: 1, sourceInteractableId: `${L1}_study_ledger`, observedBy: 'examine', text: 'The ledger lists six doors on the first floor; the plan shows five.' },
    { id: 'l1_clue_slip', levelId: 1, sourceInteractableId: `${L1}_storage_slip`, observedBy: 'examine', text: 'An inventory slip describes a south-east room on the first floor.' },
    { id: 'l1_clue_register', levelId: 1, sourceInteractableId: `${L1}_records_register`, observedBy: 'examine', text: 'A first-floor door number in the register has had its name scratched out.' },
    { id: 'l1_clue_plan', levelId: 1, sourceInteractableId: `${L1}_office_plan`, observedBy: 'examine', text: 'The plan has an eight metre measurement beside blank paper, south-east, first floor.' },
  ],
  // Study lamps: arrangement with exactly one solution (Req 9.7). Information is in the kitchen (Req 9.3).
  // The Puzzle is outside the start room (Req 9.9).
  puzzles: [{
    id: `${L1}_puzzle_study`, levelId: 1, roomId: `${L1}_study`, requiredForExit: true, mode: 'arrangement',
    inputs: ['lamp_window', 'lamp_desk', 'lamp_shelf'].map((k) => ({ interactableId: `${L1}_study_${k}`, states: ['off', 'on'], initialState: 'off' })),
    steps: [
      { id: `${L1}_puzzle_study_obs0`, kind: 'observe', interactableId: `${L1}_kitchen_rota` },
      { id: `${L1}_puzzle_study_act0`, kind: 'act', interactableId: `${L1}_study_lamp_window`, value: 'on', order: null },
      { id: `${L1}_puzzle_study_act1`, kind: 'act', interactableId: `${L1}_study_lamp_desk`, value: 'on', order: null },
      { id: `${L1}_puzzle_study_act2`, kind: 'act', interactableId: `${L1}_study_lamp_shelf`, value: 'off', order: null },
    ],
    solution: [
      { interactableId: `${L1}_study_lamp_window`, value: 'on' },
      { interactableId: `${L1}_study_lamp_desk`, value: 'on' },
      { interactableId: `${L1}_study_lamp_shelf`, value: 'off' },
    ],
    solutionCount: 1,
    outcome: { type: 'unlockStaircase', targetId: `${L1}_stair_1_2` },
    onSolve: { effect: 'unlock', feedback: 'The lamps hum together, and the gate on the upper stair clicks open.' },
    onFail: { effect: 'reset', reset: true, feedback: 'The lamps flicker out one by one.' },
  }],
};

// ---------- Levels 2 to 5: expanded from compact specs in js/data/levelSpecs.js ----------
// Extra fields on Levels 2 to 5 (Level 1 keeps its original shape):
//   LevelDef.key                       { levelId, mountInteractableId }  key mechanism inside the Extra_Room (Req 10.5)
//   LevelDef.confirmingInteractableId  examination in the Extra_Room that completes the objective (Req 8.6)
//   LevelDef.storytelling              [{ id, roomId, summary, propIds, interactableIds }]  (Req 13.10)
//   LevelDef.impossibleFeatures        Level 5 only (Req 7.7)
//   RoomDef.anomaly                    Extra_Room: how it is hidden from the Blueprint (Req 8.2)
//   RoomDef.inconsistency              Decoy_Room: detectable inconsistency, differs from the Extra_Room's anomaly (Req 8.8)
//   PuzzleDef                          { id, levelId, roomId, requiredForExit, mode: 'sequence'|'arrangement', inputs, steps,
//                                        solution, outcome, onSolve, onFail } with exactly one solution (Req 9.7)
//   DoorDef.portal                     Level 5 looping corridor: walking through places the Player at { x, z, heading }

const GAP_FROM_EDGE = 0.3; // interactables stay this far inside their room (player capsule radius)

function westDoor(id, hall, z, extra = {}) {
  const x = hall.bounds.x0;
  return { id, from: hall.id, to: null, segment: { a: { x, z: z - DOOR_WIDTH / 2 }, b: { x, z: z + DOOR_WIDTH / 2 }, height: DOOR_HEIGHT }, locked: false, state: 'closed', ...extra };
}

function buildLevelFromSpec(spec) {
  const P = `l${spec.id}`;
  const fail = (m) => { throw new Error(`levelSpecs ${P}: ${m}`); };
  const rooms = new Map();           // short id -> RoomDef
  const furnTable = {};
  const floors = [];
  const halls = [];
  let startRoom = null;
  let startSide = 'n';
  let extraRoom = null;
  let decoyRoom = null;

  const makeRoom = (rs, bounds) => {
    const opts = {
      kind: rs.kind || 'normal',
      atmosphereOnly: !!rs.atm,
      mutable: rs.mutable !== undefined ? rs.mutable : true,
    };
    for (const k of ['anomaly', 'inconsistency', 'impossible', 'ceilingHeight', 'openToBelow', 'curtains']) if (rs[k] !== undefined) opts[k] = rs[k];
    if (rs.bp === 'absent') opts.onBlueprint = false;
    else if (Array.isArray(rs.bp)) opts.blueprintBounds = rect(bounds.x0 + rs.bp[0], bounds.z0 + rs.bp[1], bounds.x1 + rs.bp[2], bounds.z1 + rs.bp[3]);
    const rm = room(`${P}_${rs.id}`, rs.theme, bounds, opts);
    if (rooms.has(rs.id)) fail(`duplicate room ${rs.id}`);
    rooms.set(rs.id, rm);
    addInteractables(rm, rs.items || []);
    for (const it of rm.interactables) {
      const p = it.position;
      if (p.x < bounds.x0 + GAP_FROM_EDGE || p.x > bounds.x1 - GAP_FROM_EDGE || p.z < bounds.z0 + GAP_FROM_EDGE || p.z > bounds.z1 - GAP_FROM_EDGE) {
        fail(`interactable ${it.id} lies outside room bounds`);
      }
    }
    furnTable[rm.id] = rs.furn || [];
    if (rs.start) { startRoom = rm; }
    if (rm.kind === 'extra') extraRoom = rm;
    if (rm.kind === 'decoy') decoyRoom = rm;
    return rm;
  };

  const topFloor = spec.floors.length - 1;
  spec.floors.forEach((fs, fi) => {
    const nLen = fs.n.reduce((a, r) => a + r.w, 0);
    const sLen = fs.s.reduce((a, r) => a + r.w, 0);
    if (nLen !== sLen) fail(`floor ${fi}: north width ${nLen} differs from south width ${sLen}`);
    const nDepth = Math.max(...fs.n.map((r) => r.d ?? spec.depth));
    const hz0 = nDepth;
    const hz1 = hz0 + spec.hallWidth;
    const hall = room(`${P}_f${fi}_hall`, spec.hallTheme, rect(0, hz0, nLen, hz1), { corridor: true });
    halls.push(hall);
    const fRooms = [hall];
    const fDoors = [];
    let x = 0;
    for (const rs of fs.n) {
      const rm = makeRoom(rs, rect(x, hz0 - (rs.d ?? spec.depth), x + rs.w, hz0));
      if (rs.start) startSide = 'n';
      fRooms.push(rm);
      fDoors.push(doorBetween(`${P}_d_${rs.id}`, hall, rm, x + rs.w / 2));
      x += rs.w;
    }
    x = 0;
    for (const rs of fs.s) {
      const rm = makeRoom(rs, rect(x, hz1, x + rs.w, hz1 + (rs.d ?? spec.depth)));
      if (rs.start) startSide = 's';
      fRooms.push(rm);
      fDoors.push(doorBetween(`${P}_d_${rs.id}`, hall, rm, x + rs.w / 2));
      x += rs.w;
    }
    const mid = (hz0 + hz1) / 2;
    if (fs.loop) {
      // Impossible geometry (Level 5): the west end of the corridor leads back into the corridor, further east.
      fDoors.push(westDoor(`${P}_loop`, hall, mid, { portal: { floorIndex: fi, x: nLen - 8, z: mid, heading: -Math.PI / 2 } }));
    }
    if (fi === topFloor) {
      fDoors.push(endDoor(`${P}_exit`, hall, mid, {
        locked: true, isLevelExit: true, requiresKeyLevel: spec.id, ...(spec.id === 5 ? { finalExit: true, requiresAllKeys: true } : {}),
      }));
    }
    floors.push(floor(fi, fRooms, fDoors, furnTable));
  });

  // Staircases at the east end of the corridor, visible on the main route (Req 7.3).
  const puz = spec.puzzle;
  const puzzleId = `${P}_puzzle_${puz.id}`;
  const staircases = spec.stairs.map(({ from, to }) => {
    const hf = halls[from]; const ht = halls[to];
    if (Math.abs(to - from) !== 1) fail(`staircase ${from}->${to} not adjacent`);
    const sx = Math.min(hf.bounds.x1, ht.bounds.x1) - 1.5;
    const zf = (hf.bounds.z0 + hf.bounds.z1) / 2;
    const zt = (ht.bounds.z0 + ht.bounds.z1) / 2;
    const locked = puz.locksStairFrom === from;
    return {
      id: `${P}_stair_${from}_${to}`, levelId: spec.id, sourceFloor: from, destFloor: to, locked,
      ...(locked ? { unlockedBy: puzzleId } : {}),
      position: { x: sx, z: zf },
      landingA: { x: sx - 3, z: zf, heading: -Math.PI / 2 },
      landingB: { x: sx - 3, z: zt, heading: -Math.PI / 2 },
    };
  });
  if (!staircases.some((s) => s.locked)) fail('no staircase is locked by the puzzle');

  // Clues: mark the source interactable (Req 8.3). Atmosphere-only rooms never carry Clues (Req 9.6).
  const findItem = (short) => {
    for (const rm of rooms.values()) for (const it of rm.interactables) if (it.id === `${P}_${short}`) return [rm, it];
    return fail(`unknown interactable ${short}`);
  };
  const clues = spec.clues.map((c) => {
    const [rm, it] = findItem(c.source);
    if (rm.atmosphereOnly) fail(`clue ${c.id} is in atmosphere-only room ${rm.id}`);
    if (!it.examinable) fail(`clue source ${it.id} is not examinable`);
    const id = `${P}_clue_${c.id}`;
    it.clueId = id;
    return { id, levelId: spec.id, sourceInteractableId: it.id, observedBy: 'examine', text: c.text };
  });
  if (clues.length < 3) fail('fewer than three clues');

  // Puzzle: inputs are simple-action switches in the puzzle room; information comes from examinable objects (Req 9.1, 9.3).
  const puzzleRoom = rooms.get(puz.room);
  if (!puzzleRoom || puzzleRoom.atmosphereOnly || puzzleRoom === startRoom) fail('puzzle room invalid');
  addInteractables(puzzleRoom, puz.inputs.map((i) => [i.key, 'switch', i.dx, i.dz, { prompt: i.label, puzzleId, states: i.states, initialState: i.states[0] }]));
  for (const it of puzzleRoom.interactables) {
    if (it.puzzleId === puzzleId && (it.position.x < puzzleRoom.bounds.x0 + GAP_FROM_EDGE || it.position.x > puzzleRoom.bounds.x1 - GAP_FROM_EDGE
      || it.position.z < puzzleRoom.bounds.z0 + GAP_FROM_EDGE || it.position.z > puzzleRoom.bounds.z1 - GAP_FROM_EDGE)) fail(`puzzle input ${it.id} outside room`);
  }
  const inputById = new Map(puz.inputs.map((i) => [`${P}_${puz.room}_${i.key}`, i]));
  const observeSteps = puz.observe.map((short, n) => {
    const [rm, it] = findItem(short);
    if (rm.atmosphereOnly) fail(`puzzle information in atmosphere-only room ${rm.id}`);
    if (!it.examinable) fail(`puzzle information ${it.id} is not examinable`);
    it.informs = puzzleId;
    return { id: `${puzzleId}_obs${n}`, kind: 'observe', interactableId: it.id };
  });
  const solution = puz.solution.map(([key, value]) => {
    const interactableId = `${P}_${puz.room}_${key}`;
    const input = inputById.get(interactableId);
    if (!input || !input.states.includes(value)) fail(`bad solution step ${key}=${value}`);
    return { interactableId, value };
  });
  if (new Set(solution.map((s) => s.interactableId)).size !== solution.length) fail('solution repeats an input');
  if (puz.mode === 'arrangement' && solution.length !== puz.inputs.length) fail('arrangement must set every input');
  if (puz.mode === 'sequence' && solution.length !== puz.inputs.length) fail('sequence must press every input once');
  const actSteps = solution.map((s, n) => ({ id: `${puzzleId}_act${n}`, kind: 'act', interactableId: s.interactableId, value: s.value, order: puz.mode === 'sequence' ? n : null }));
  const lockedStair = staircases.find((s) => s.locked);
  const puzzle = {
    id: puzzleId, levelId: spec.id, roomId: puzzleRoom.id, requiredForExit: true, mode: puz.mode,
    inputs: puz.inputs.map((i) => ({ interactableId: `${P}_${puz.room}_${i.key}`, states: i.states.slice(), initialState: i.states[0] })),
    steps: [...observeSteps, ...actSteps],
    solution,
    solutionCount: 1,
    outcome: { type: 'unlockStaircase', targetId: lockedStair.id },
    onSolve: { effect: 'unlock', feedback: puz.onSolve },
    onFail: { effect: 'reset', reset: true, feedback: puz.onFail },
  };

  // Extra_Room: confirming Interactable and key mechanism (Req 8.6, 10.5).
  if (!extraRoom) fail('no Extra_Room');
  const confirming = extraRoom.interactables.filter((i) => i.confirmsExtra === true);
  const mechanisms = extraRoom.interactables.filter((i) => i.type === 'keyMechanism');
  if (confirming.length < 1) fail('Extra_Room has no confirming Interactable');
  if (mechanisms.length !== 1) fail('Extra_Room needs exactly one key mechanism');
  if (extraRoom.onBlueprint && JSON.stringify(extraRoom.blueprintBounds) === JSON.stringify(extraRoom.bounds)) fail('Extra_Room is drawn correctly on the Blueprint');
  if (extraRoom.mutable) fail('Extra_Room must not be mutable');
  if (spec.id >= 4) {
    if (!decoyRoom) fail('Level 4+ needs a Decoy_Room');
    if (!decoyRoom.inconsistency || decoyRoom.inconsistency.kind === (extraRoom.anomaly && extraRoom.anomaly.kind)) fail('Decoy_Room inconsistency must differ from the Extra_Room anomaly');
    if (!decoyRoom.interactables.some((i) => i.decoy && i.confirmsExtra === false)) fail('Decoy_Room needs an inconclusive examination');
  }

  // Environmental storytelling arrangements: Props plus Interactables that imply events (Req 13.10).
  const storytelling = spec.storytelling.map((a) => {
    const rm = rooms.get(a.room);
    if (!rm) fail(`storytelling ${a.id}: unknown room ${a.room}`);
    const propIds = a.props.map(([kind, dx, dz], n) => {
      const id = `${P}_story_${a.id}_p${n}`;
      const cx = (rm.bounds.x0 + rm.bounds.x1) / 2;
      const cz = (rm.bounds.z0 + rm.bounds.z1) / 2;
      rm.props.push({ id, kind, position: { x: cx + dx, y: 0, z: cz + dz }, arrangementId: `${P}_story_${a.id}` });
      return id;
    });
    const interactableIds = a.uses.map((short) => {
      const id = `${rm.id}_${short}`;
      if (!rm.interactables.some((i) => i.id === id)) fail(`storytelling ${a.id}: unknown interactable ${id}`);
      return id;
    });
    return { id: `${P}_story_${a.id}`, roomId: rm.id, summary: a.summary, propIds, interactableIds };
  });
  if (storytelling.length < 5) fail('fewer than five storytelling arrangements');

  if (!startRoom) fail('no start room');
  const sb = startRoom.bounds;
  const level = {
    id: spec.id,
    name: spec.name,
    paletteIndex: spec.paletteIndex,
    palette: PALETTES[spec.paletteIndex],
    style: { ...spec.style },
    startFloor: 0,
    startRoomId: startRoom.id,
    startPosition: { x: (sb.x0 + sb.x1) / 2, z: (sb.z0 + sb.z1) / 2, heading: startSide === 'n' ? 0 : Math.PI },
    exit: { floorIndex: topFloor, doorId: `${P}_exit` },
    floors,
    staircases,
    extraRoomId: extraRoom.id,
    ...(decoyRoom ? { decoyRoomId: decoyRoom.id } : {}),
    clues,
    puzzles: [puzzle],
    key: { levelId: spec.id, mountInteractableId: mechanisms[0].id },
    confirmingInteractableId: confirming[0].id,
    storytelling,
    ...(spec.impossibleFeatures ? { impossibleFeatures: spec.impossibleFeatures.map((f) => ({ ...f })) } : {}),
  };
  return level;
}

export const LEVEL_2 = buildLevelFromSpec(LEVEL_2_SPEC);
export const LEVEL_3 = buildLevelFromSpec(LEVEL_3_SPEC);
export const LEVEL_4 = buildLevelFromSpec(LEVEL_4_SPEC);
export const LEVEL_5 = buildLevelFromSpec(LEVEL_5_SPEC);

// ---------- candidates: the real room and its decoys all look the same from the corridor ----------
// Every candidate is left off the plan. Each gets a thing to check for every tell in the Level's pool (clock, wall,
// keepsake, vent, door plate) and a claim plaque. What those things say depends on the run (see js/tells.js).

const TELL_GRID = 0.9;

/** Free floor points inside a room, nearest the walls first: clear of furniture, doors and other interactables. */
function freeSpots(floorDef, rm, count) {
  const b = rm.bounds, M = 0.7;
  const furn = floorDef.furniture.filter((f) => f.roomId === rm.id);
  const doors = floorDef.doors.filter((d) => d.from === rm.id || d.to === rm.id);
  const taken = rm.interactables.map((i) => i.position);
  const pts = [];
  for (let x = b.x0 + M; x <= b.x1 - M + 1e-9; x += TELL_GRID) {
    for (let z = b.z0 + M; z <= b.z1 - M + 1e-9; z += TELL_GRID) {
      const p = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 };
      if (furn.some((f) => p.x > f.footprint.x0 - 0.45 && p.x < f.footprint.x1 + 0.45 && p.z > f.footprint.z0 - 0.45 && p.z < f.footprint.z1 + 0.45)) continue;
      if (taken.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < TELL_GRID)) continue;
      if (doors.some((d) => Math.hypot((d.segment.a.x + d.segment.b.x) / 2 - p.x, (d.segment.a.z + d.segment.b.z) / 2 - p.z) < 1.4)) continue;
      pts.push({ ...p, wall: Math.min(p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z) });
    }
  }
  pts.sort((p, q) => p.wall - q.wall || p.x - q.x || p.z - q.z);
  const out = [];
  for (const p of pts) {
    if (out.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= TELL_GRID)) out.push(p);
    if (out.length === count) break;
  }
  if (out.length < count) throw new Error(`room ${rm.id} has space for ${out.length} of ${count} items`);
  return out;
}

function makeCandidates(levels) {
  for (const level of levels) {
    const rule = getStageRule(level.id);
    const decoyIds = DECOYS[level.id] || [];
    if (!rule || decoyIds.length !== rule.decoys) throw new Error(`Level ${level.id}: ${decoyIds.length} decoys, the clue rule needs ${rule ? rule.decoys : '?'}`);
    const located = (id) => {
      for (const f of level.floors) { const r = f.rooms.find((x) => x.id === id); if (r) return { f, r }; }
      throw new Error(`Level ${level.id}: unknown decoy room ${id}`);
    };
    for (const id of decoyIds) {
      const { r } = located(id);
      if (r.kind === 'extra' || r.corridor || id === level.startRoomId) throw new Error(`Level ${level.id}: ${id} cannot be a decoy`);
      if (r.interactables.some((i) => i.clueId || i.puzzleId || i.informs || i.type === 'keyMechanism')) throw new Error(`Level ${level.id}: ${id} holds a clue, puzzle or key`);
      r.kind = 'decoy'; r.atmosphereOnly = false; r.mutable = true;
      r.inconsistency = r.inconsistency || { kind: 'off-plan-copy', detail: 'a copy of the room that does not belong' };
    }
    for (const rm of candidateRoomsOf(level)) {
      const { f } = located(rm.id);
      rm.onBlueprint = false;                                   // every candidate is missing from the plan
      if (rm.kind === 'extra') rm.anomaly = { kind: 'absent-from-blueprint' };
      // the old confirming examination becomes ordinary evidence; the claim plaque is what confirms
      for (const it of rm.interactables) if (it.confirmsExtra === true) delete it.confirmsExtra;
      const slots = freeSpots(f, rm, rule.pool.filter((t) => TELL_ITEMS[t]).length + 1);
      let n = 0;
      for (const tell of rule.pool) {
        const meta = TELL_ITEMS[tell];
        if (!meta) continue;
        const p = slots[n++];
        rm.interactables.push({
          id: `${rm.id}_tell_${tell}`, type: 'tell', tell, tellRoom: rm.id, examinable: true, prompt: meta.prompt,
          title: meta.title, illustration: meta.illustration, observation: 'Check it.', position: { x: p.x, y: 1, z: p.z },
        });
      }
      const p = slots[n];
      rm.interactables.push({
        id: `${rm.id}_claim`, type: 'claim', claim: true, claimRoom: rm.id, examinable: true, prompt: CLAIM_ITEM.prompt,
        title: CLAIM_ITEM.title, illustration: CLAIM_ITEM.illustration, observation: CLAIM_ITEM.observation,
        confirmsExtra: rm.kind === 'extra', ...(rm.kind === 'extra' ? {} : { decoy: true, result: 'inconclusive' }),
        position: { x: p.x, y: 1, z: p.z },
      });
      if (rm.kind === 'extra') level.confirmingInteractableId = `${rm.id}_claim`;
    }
    level.candidateIds = candidateRoomsOf(level).map((r) => r.id);
  }
}
function candidateRoomsOf(level) {
  return level.floors.flatMap((f) => f.rooms).filter((r) => r.kind === 'extra' || r.kind === 'decoy');
}

makeCandidates([LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5]);

// ---------- people and the way back ----------
// Witnesses stand in rooms that are on the plan. Every Level after the first has a way back down, in its start room.

function makePeopleAndPassages(levels) {
  for (const level of levels) {
    const where = (id) => {
      for (const f of level.floors) { const r = f.rooms.find((x) => x.id === id); if (r) return { f, r }; }
      throw new Error(`Level ${level.id}: unknown room ${id}`);
    };
    for (const w of WITNESSES[level.id] || []) {
      const { f, r } = where(w.room);
      if (!r.onBlueprint || r.kind !== 'normal' || r.id === level.startRoomId) throw new Error(`Level ${level.id}: ${w.id} cannot stand in ${w.room}`);
      const spots = freeSpots(f, r, 6).sort((p, q) => Math.hypot(p.x - (r.bounds.x0 + r.bounds.x1) / 2, p.z - (r.bounds.z0 + r.bounds.z1) / 2) - Math.hypot(q.x - (r.bounds.x0 + r.bounds.x1) / 2, q.z - (r.bounds.z0 + r.bounds.z1) / 2));
      const p = spots[0];
      r.interactables.push({
        id: `${r.id}_${w.id}`, type: 'character', dialogueId: w.id, examinable: false, prompt: 'Talk',
        position: { x: p.x, y: 1, z: p.z },
      });
    }
    if (level.id > 1) {
      const { f, r } = where(level.startRoomId);
      const p = freeSpots(f, r, 1)[0];
      r.interactables.push({
        id: `${r.id}_back`, type: 'passage', passage: { toLevel: level.id - 1 }, examinable: false,
        prompt: `Go back down to Level ${level.id - 1}`, position: { x: p.x, y: 1, z: p.z },
      });
    }
  }
}

makePeopleAndPassages([LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5]);

// ---------- the family's story: three documents and a photograph on every Level ----------
// They sit in rooms that are on the plan and are not unmarked rooms, side rooms first, so exploring off the main route is
// where the story is. None is a clue to which room is real; each photograph shows one of the real room's tells.

function placeStory(levels) {
  for (const level of levels) {
    const beat = LEVEL_BEATS[level.id];
    if (!beat) continue;
    const photo = ALL_PHOTOS.find((p) => p.id === beat.photo.id);
    const photoDef = (extra) => ({
      type: 'photo', storyPhoto: photo.id, examinable: true, prompt: 'Look at photograph', title: 'Photograph',
      observation: photo.caption, objectKind: 'photo_frame', ...extra,
    });
    const items = [];
    // Level 1's start room already has a framed photograph on a side table: it becomes the family photograph.
    const existing = level.floors.flatMap((f) => f.rooms).find((r) => r.id === level.startRoomId).interactables.find((i) => i.type === 'photo' && !i.clueId && !i.informs);
    if (existing && level.id === 1) Object.assign(existing, photoDef({}));
    else items.push({ kind: 'photo' });
    for (const r of ALL_REVEALS.filter((x) => x.level === level.id)) items.push({ kind: 'doc', r });

    const rank = (r) => (r.atmosphereOnly ? 0 : r.kind === 'optional' ? 1 : 2);
    const rooms = level.floors.flatMap((f) => f.rooms.map((r) => ({ f, r })))
      .filter(({ r }) => !r.corridor && r.onBlueprint && r.kind !== 'extra' && r.kind !== 'decoy' && !(level.candidateIds || []).includes(r.id))
      .sort((a, b) => rank(a.r) - rank(b.r) || a.f.floorIndex - b.f.floorIndex || a.r.id.localeCompare(b.r.id));
    // spread over floors: take rooms round-robin by floor within the side-room preference
    const byFloor = new Map();
    for (const x of rooms) { if (!byFloor.has(x.f.floorIndex)) byFloor.set(x.f.floorIndex, []); byFloor.get(x.f.floorIndex).push(x); }
    const order = [];
    for (let i = 0; order.length < rooms.length; i++) for (const list of byFloor.values()) if (list[i]) order.push(list[i]);
    let k = 0;
    for (const it of items) {
      let placed = false;
      for (let tries = 0; tries < order.length && !placed; tries++) {
        const { f, r } = order[(k + tries) % order.length];
        const spot = freeSpots(f, r, 1)[0];
        if (!spot) continue;
        const position = { x: spot.x, y: 1, z: spot.z };
        if (it.kind === 'photo') r.interactables.push({ id: `${r.id}_photo_${photo.id}`, position, ...photoDef({}) });
        else {
          r.interactables.push({
            id: `${r.id}_memory_${it.r.id}`, type: 'examinable', reveal: it.r.id, docStyle: it.r.style, objectKind: it.r.object,
            examinable: true, prompt: 'Read', title: it.r.title, observation: it.r.text, position,
          });
        }
        k = (k + tries + 1) % order.length;
        placed = true;
      }
      if (!placed) throw new Error(`Level ${level.id}: no room for ${it.kind === 'photo' ? photo.id : it.r.id}`);
    }
  }
}

placeStory([LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5]);

// ---------- registry access ----------

export const LEVELS = [LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5];

export function getLevel(id) { return LEVELS.find((l) => l.id === id) || null; }
export function getFloor(levelDef, floorIndex) { return levelDef.floors.find((f) => f.floorIndex === floorIndex) || null; }
export function allRooms(levelDef) { return levelDef.floors.flatMap((f) => f.rooms); }
export function enterableRooms(levelDef) { return allRooms(levelDef).filter((r) => !r.corridor); }
export function getStaircase(levelDef, id) { return levelDef.staircases.find((s) => s.id === id) || null; }
