// Validation command for the five-Level registry (js/levelRegistry.js, js/data/levelSpecs.js).
// Checks Staircase and Level transitions (Req 6), layout, reachability and softlocks (Req 7),
// Extra_Room / Decoy_Room / Clue authoring (Req 8) and Puzzle authoring (Req 9).
// Prints a per-transition report. Exits non-zero when any check fails, reporting each failure by Level and Staircase id.
// Run with:  npm test
import { LEVELS } from '../js/levelRegistry.js';
import { solvabilityReport } from '../js/clues.js';
import { OBJECT_KINDS, objectKindFor, isUnmapped, propKindFor, placeObject, openingsFrom, FURNITURE_ORIENT } from '../js/data/objectCatalogue.js';
import { windowsForFloor } from '../js/engine/effects.js';
import { ALL_REVEALS, ALL_PHOTOS } from '../js/data/story.js';
import { floorPlan, areaLedger, surveyVisible } from '../js/ui/blueprintData.js';
import { describeRoom, candidateRooms } from '../js/tells.js';
import { INTERACT_RANGE } from '../js/engine/interaction.js';
import { getStageRule, OBJECT_TELLS } from '../js/data/clues.js';
import {
  MAX_LEVEL, REASONS, EXTRA_REASONS, createInitialState, useStaircase, advanceLevel, setStaircaseLock,
  completeObjective, completeExtraRoom, collectKey, extraRoomObjectiveId, exitUnlockedId,
} from '../js/progressionManager.js';

let failures = 0;
const failLog = [];
function fail(levelId, staircaseId, msg) {
  failures++;
  const where = `[Level ${levelId}]${staircaseId ? ` [Staircase ${staircaseId}]` : ''}`;
  failLog.push(`${where} ${msg}`);
  console.log(`    FAIL ${where} ${msg}`);
}
const EPS = 1e-6;
const inRect = (p, b) => p.x >= b.x0 - EPS && p.x <= b.x1 + EPS && p.z >= b.z0 - EPS && p.z <= b.z1 + EPS;
const onEdge = (p, b) => inRect(p, b) && (Math.abs(p.x - b.x0) < EPS || Math.abs(p.x - b.x1) < EPS || Math.abs(p.z - b.z0) < EPS || Math.abs(p.z - b.z1) < EPS);

// ---------- per-Level index ----------
function index(level) {
  const rooms = new Map();
  const floorOf = new Map();
  const halls = new Map();
  for (const f of level.floors) {
    for (const r of f.rooms) {
      rooms.set(r.id, r); floorOf.set(r.id, f.floorIndex);
      if (r.corridor && !halls.has(f.floorIndex)) halls.set(f.floorIndex, r);
    }
  }
  const items = new Map();
  for (const r of rooms.values()) for (const it of r.interactables) items.set(it.id, { room: r, it });
  return { rooms, floorOf, halls, items, doors: level.floors.flatMap((f) => f.doors.map((d) => ({ ...d, floor: f.floorIndex }))) };
}

// ---------- structure: Level count, floors, rooms, styles ----------
console.log('Level structure');
if (LEVELS.length !== 5) fail('-', null, `registry has ${LEVELS.length} Levels, expected exactly 5`);
LEVELS.forEach((l, i) => { if (l.id !== i + 1) fail(l.id, null, `Level at position ${i + 1} has id ${l.id}`); });
const styleKeys = new Set();
const ctx = new Map();

for (const level of LEVELS) {
  const n = level.id;
  const c = index(level);
  ctx.set(n, c);
  const before = failures;
  const { rooms, floorOf, halls, items } = c;
  const enterable = [...rooms.values()].filter((r) => !r.corridor);

  if (level.floors.length < 2 || level.floors.length > 4) fail(n, null, `${level.floors.length} Floors, expected 2 to 4`);
  level.floors.forEach((f, i) => { if (f.floorIndex !== i) fail(n, null, `floor at position ${i} has floorIndex ${f.floorIndex}`); if (!halls.has(i)) fail(n, null, `floor ${i} has no corridor`); });
  if (enterable.length < 8) fail(n, null, `${enterable.length} enterable rooms, expected at least 8`);
  if (new Set(rooms.keys()).size !== [...level.floors.flatMap((f) => f.rooms)].length) fail(n, null, 'duplicate room ids');
  styleKeys.add(`${level.paletteIndex}|${level.style.architecture}|${level.style.roomShapes}|${level.style.furnitureSet}|${(level.style.materials || []).join(',')}`);

  // Doors: both ends exist on the same floor and the door lies on both rooms' boundaries.
  for (const d of c.doors) {
    const a = rooms.get(d.from);
    const b = d.to ? rooms.get(d.to) : null;
    if (!a) { fail(n, null, `door ${d.id} starts in unknown room ${d.from}`); continue; }
    if (d.to && !b) { fail(n, null, `door ${d.id} leads to unknown room ${d.to}`); continue; }
    const mid = { x: (d.segment.a.x + d.segment.b.x) / 2, z: (d.segment.a.z + d.segment.b.z) / 2 };
    if (!onEdge(mid, a.bounds)) fail(n, null, `door ${d.id} is not on the wall of ${a.id}`);
    if (b && !onEdge(mid, b.bounds)) fail(n, null, `door ${d.id} is not on the wall of ${b.id}`);
    if (b && floorOf.get(a.id) !== floorOf.get(b.id)) fail(n, null, `door ${d.id} joins rooms on different Floors`);
    if (d.locked && !d.isLevelExit) fail(n, null, `door ${d.id} is locked but is not the Level exit and has no unlock rule`);
  }

  // Optional rooms (>= 2) and atmosphere rooms (>= 3) (Req 7.5, 9.6).
  const optional = enterable.filter((r) => r.kind === 'optional');
  const atmosphere = enterable.filter((r) => r.atmosphereOnly);
  // Side rooms that nothing depends on: optional and atmosphere rooms, plus decoys (which started life as side rooms).
  const decoyRooms = enterable.filter((r) => r.kind === 'decoy');
  if (optional.length + decoyRooms.length < 2) fail(n, null, `${optional.length} optional + ${decoyRooms.length} decoy rooms, expected at least 2`);
  if (atmosphere.length + decoyRooms.length < 3) fail(n, null, `${atmosphere.length} atmosphere-only + ${decoyRooms.length} decoy rooms, expected at least 3`);
  const clueIds = new Set(level.clues.map((x) => x.id));
  const puzzleRooms = new Set(level.puzzles.map((p) => p.roomId));
  const infoItems = new Set(level.puzzles.flatMap((p) => p.steps.filter((s) => s.kind === 'observe').map((s) => s.interactableId)));
  for (const r of atmosphere) {
    if (r.kind !== 'normal') fail(n, null, `atmosphere room ${r.id} has kind ${r.kind}`);
    if (puzzleRooms.has(r.id)) fail(n, null, `atmosphere room ${r.id} hosts a Puzzle`);
    for (const it of r.interactables) {
      if (it.clueId || clueIds.has(it.clueId)) fail(n, null, `atmosphere room ${r.id} carries Clue ${it.clueId}`);
      if (it.puzzleId || infoItems.has(it.id) || it.confirmsExtra !== undefined || it.type === 'keyMechanism') fail(n, null, `atmosphere room ${r.id} carries Puzzle or objective object ${it.id}`);
    }
    if (r.id === level.startRoomId) fail(n, null, `start room ${r.id} is an atmosphere room`);
  }
  // Optional rooms must not hold anything the Level objectives need.
  for (const r of optional) {
    if (puzzleRooms.has(r.id)) fail(n, null, `optional room ${r.id} hosts a required Puzzle`);
    for (const it of r.interactables) {
      if (it.puzzleId || infoItems.has(it.id) || it.confirmsExtra !== undefined || it.type === 'keyMechanism') fail(n, null, `optional room ${r.id} holds objective object ${it.id}`);
    }
    if (r.id === level.startRoomId) fail(n, null, `start room ${r.id} is an optional room`);
  }

  // Examinable ratio (Req 5.6).
  const all = [...items.values()].map((x) => x.it);
  const exam = all.filter((it) => it.examinable).length;
  if (all.length === 0 || exam / all.length < 0.25) fail(n, null, `only ${exam} of ${all.length} Interactables are examinable (${all.length ? Math.round(100 * exam / all.length) : 0}%), expected at least 25%`);

  // Clues: at least 3 distinct, each obtainable by examination (Req 8.3).
  if (clueIds.size !== level.clues.length) fail(n, null, 'duplicate Clue ids');
  if (level.clues.length < 3) fail(n, null, `${level.clues.length} Clues, expected at least 3`);
  for (const cl of level.clues) {
    const src = items.get(cl.sourceInteractableId);
    if (!src) { fail(n, null, `Clue ${cl.id} has unknown source ${cl.sourceInteractableId}`); continue; }
    if (!src.it.examinable) fail(n, null, `Clue ${cl.id} source ${src.it.id} is not examinable`);
    if (src.it.clueId !== cl.id) fail(n, null, `Clue ${cl.id} source ${src.it.id} does not carry the Clue id`);
  }

  // Extra_Room: exactly one, confirmable, with one key mechanism (Req 8.1, 8.6, 10.5).
  const extras = enterable.filter((r) => r.kind === 'extra');
  if (extras.length !== 1) fail(n, null, `${extras.length} Extra_Rooms, expected exactly 1`);
  const extra = rooms.get(level.extraRoomId);
  if (!extra || extra.kind !== 'extra') fail(n, null, `extraRoomId ${level.extraRoomId} is not an Extra_Room`);
  else {
    if (!extra.interactables.some((it) => it.confirmsExtra === true && it.examinable && it.id === level.confirmingInteractableId)) fail(n, null, `Extra_Room ${extra.id} lacks its confirming examinable Interactable`);
    const km = extra.interactables.filter((it) => it.type === 'keyMechanism');
    if (km.length !== 1) fail(n, null, `Extra_Room ${extra.id} has ${km.length} key mechanisms, expected 1`);
    else if (!level.key || level.key.mountInteractableId !== km[0].id) fail(n, null, `Level key is not mounted in the Extra_Room mechanism`);
    const drawnSame = extra.onBlueprint && JSON.stringify(extra.blueprintBounds) === JSON.stringify(extra.bounds);
    if (drawnSame) fail(n, null, `Extra_Room ${extra.id} is drawn correctly on the Blueprint`);
    if (extra.id === level.startRoomId) fail(n, null, 'Extra_Room is the start room');
  }

  // Decoy rooms: as many as the Level's clue rule says, each with an inconsistency that differs from the Extra_Room anomaly.
  const decoys = enterable.filter((r) => r.kind === 'decoy');
  const clueRule = getStageRule(n);
  if (!clueRule) fail(n, null, 'no clue rule for this Level');
  else if (decoys.length !== clueRule.decoys) fail(n, null, `${decoys.length} decoy rooms, the clue rule for this Level needs ${clueRule.decoys}`);
  {
    if (decoys.length < 1) fail(n, null, 'no Decoy_Room');
    for (const dr of decoys) {
      if (!dr.inconsistency || !dr.inconsistency.kind) fail(n, null, `Decoy_Room ${dr.id} has no detectable inconsistency`);
      else if (extra && extra.anomaly && dr.inconsistency.kind === extra.anomaly.kind) fail(n, null, `Decoy_Room ${dr.id} inconsistency matches the Extra_Room anomaly`);
      if (dr.interactables.some((it) => it.confirmsExtra === true)) fail(n, null, `Decoy_Room ${dr.id} confirms the Extra_Room`);
      if (!dr.interactables.some((it) => it.decoy && it.confirmsExtra === false)) fail(n, null, `Decoy_Room ${dr.id} has no inconclusive examination`);
    }
    if (level.decoyRoomId && !rooms.get(level.decoyRoomId)) fail(n, null, `decoyRoomId ${level.decoyRoomId} is unknown`);
  }

  // Candidates (the real room and every decoy): off the plan, each with a thing to check per tell and a claim plaque.
  const candidates = enterable.filter((r) => r.kind === 'extra' || r.kind === 'decoy');
  if (candidates.length < 3 || candidates.length > 6) fail(n, null, `${candidates.length} candidate rooms, expected 3 to 6`);
  if (new Set(candidates.map((r) => floorOf.get(r.id))).size < 2) fail(n, null, 'candidate rooms are all on one Floor');
  for (const cr of candidates) {
    if (cr.onBlueprint) fail(n, null, `candidate ${cr.id} is drawn on the plan`);
    if (cr.id === level.startRoomId) fail(n, null, `candidate ${cr.id} is the start room`);
    for (const t of (clueRule ? clueRule.pool : [])) {
      if (!OBJECT_TELLS.includes(t)) continue;
      const it = cr.interactables.filter((i) => i.type === 'tell' && i.tell === t);
      if (it.length !== 1) fail(n, null, `candidate ${cr.id} has ${it.length} things for the ${t} tell, expected 1`);
    }
    const claims = cr.interactables.filter((i) => i.type === 'claim');
    if (claims.length !== 1) fail(n, null, `candidate ${cr.id} has ${claims.length} claim plaques, expected 1`);
    else if ((claims[0].confirmsExtra === true) !== (cr.kind === 'extra')) fail(n, null, `claim plaque of ${cr.id} confirms the wrong thing`);
    for (const i of cr.interactables) if (i.type === 'tell' || i.type === 'claim') {
      if (!inRect(i.position, cr.bounds)) fail(n, null, `item ${i.id} lies outside its room`);
    }
  }
  if (level.confirmingInteractableId !== `${level.extraRoomId}_claim`) fail(n, null, 'the confirming Interactable is not the real room claim plaque');

  // Start room, exit.
  const start = rooms.get(level.startRoomId);
  if (!start) fail(n, null, `unknown start room ${level.startRoomId}`);
  else if (!inRect(level.startPosition, start.bounds)) fail(n, null, 'start position lies outside the start room');
  const exitHall = halls.get(level.exit.floorIndex);
  const exitDoor = c.doors.find((d) => d.id === level.exit.doorId);
  if (!exitDoor || !exitDoor.isLevelExit) fail(n, null, `exit door ${level.exit.doorId} missing or not flagged isLevelExit`);
  else if (!exitHall || exitDoor.from !== exitHall.id || exitDoor.floor !== level.exit.floorIndex) fail(n, null, 'exit door is not on the exit Floor corridor');
  if (n >= 2 && exitDoor && exitDoor.requiresKeyLevel !== n) fail(n, null, `exit door requires Key of Level ${exitDoor.requiresKeyLevel}, expected ${n}`);

  // Puzzles: required, exactly one solution, none in the start room (Req 9.7, 9.9).
  if (!level.puzzles.some((p) => p.requiredForExit)) fail(n, null, 'no Puzzle is required for the Level objectives');
  for (const p of level.puzzles) {
    if (p.roomId === level.startRoomId) fail(n, null, `Puzzle ${p.id} is in the start room`);
    if (!rooms.has(p.roomId)) fail(n, null, `Puzzle ${p.id} is in unknown room ${p.roomId}`);
  }
  console.log(`  Level ${n} (${level.name}): ${level.floors.length} floors, ${enterable.length} rooms, ${optional.length} optional, ${atmosphere.length} atmosphere, ${level.clues.length} clues, ${exam}/${all.length} examinable  ${failures === before ? 'PASS' : 'FAIL'}`);
}
if (styleKeys.size !== LEVELS.length) fail('-', null, 'Levels do not each have a distinct style/palette/furniture combination');

// ---------- Puzzles: exactly one solution, solvable from objects reachable beforehand ----------
console.log('Puzzles');
function graph(level, c, flags) {
  const adj = new Map();
  const link = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set()); adj.get(a).add(b); adj.get(b).add(a); };
  for (const r of c.rooms.values()) adj.set(r.id, new Set());
  for (const d of c.doors) if (d.to && c.rooms.has(d.from) && c.rooms.has(d.to) && !d.locked) link(d.from, d.to);
  for (const s of level.staircases) {
    const a = c.halls.get(s.sourceFloor); const b = c.halls.get(s.destFloor);
    if (!a || !b) continue;
    const open = !s.locked || (s.unlockedBy && flags.solved.has(s.unlockedBy));
    if (open) link(a.id, b.id);
  }
  return adj;
}
function reach(adj, from) {
  const seen = new Set([from]); const q = [from];
  while (q.length) for (const nx of adj.get(q.shift()) || []) if (!seen.has(nx)) { seen.add(nx); q.push(nx); }
  return seen;
}
for (const level of LEVELS) {
  const n = level.id; const c = ctx.get(n);
  const before = failures;
  const R0 = reach(graph(level, c, { solved: new Set() }), level.startRoomId);
  for (const p of level.puzzles) {
    const inputIds = p.inputs.map((i) => i.interactableId);
    if (p.solutionCount !== 1) fail(n, null, `Puzzle ${p.id} does not declare exactly one solution`);
    if (!R0.has(p.roomId)) fail(n, null, `Puzzle ${p.id} room ${p.roomId} is not reachable before the Puzzle is solved`);
    if (p.inputs.length < 2) fail(n, null, `Puzzle ${p.id} has fewer than 2 inputs`);
    if (new Set(inputIds).size !== inputIds.length) fail(n, null, `Puzzle ${p.id} repeats an input`);
    for (const i of p.inputs) {
      const it = c.items.get(i.interactableId);
      if (!it) { fail(n, null, `Puzzle ${p.id} input ${i.interactableId} does not exist`); continue; }
      if (it.room.id !== p.roomId) fail(n, null, `Puzzle ${p.id} input ${it.it.id} is outside the Puzzle room`);
      if (it.it.puzzleId !== p.id) fail(n, null, `Puzzle ${p.id} input ${it.it.id} is not tagged with the Puzzle`);
      if (!Array.isArray(i.states) || i.states.length < 2 || !i.states.includes(i.initialState)) fail(n, null, `Puzzle ${p.id} input ${i.interactableId} has invalid states`);
    }
    const sol = p.solution.map((s) => s.interactableId);
    if (p.solution.length !== p.inputs.length || new Set(sol).size !== sol.length || sol.some((id) => !inputIds.includes(id))) fail(n, null, `Puzzle ${p.id} solution does not set each input exactly once`);
    for (const s of p.solution) { const inp = p.inputs.find((i) => i.interactableId === s.interactableId); if (!inp || !inp.states.includes(s.value)) fail(n, null, `Puzzle ${p.id} solution value ${s.value} is not a state of ${s.interactableId}`); }
    if (p.mode === 'arrangement' && p.solution.every((s) => { const inp = p.inputs.find((i) => i.interactableId === s.interactableId); return inp && inp.initialState === s.value; })) fail(n, null, `Puzzle ${p.id} starts already solved`);
    // Information the Player needs must be examinable and reachable before the Puzzle is solved (Req 9.8).
    const obs = p.steps.filter((s) => s.kind === 'observe');
    if (!obs.length) fail(n, null, `Puzzle ${p.id} has no information source`);
    for (const s of obs) {
      const it = c.items.get(s.interactableId);
      if (!it) fail(n, null, `Puzzle ${p.id} information ${s.interactableId} does not exist`);
      else {
        if (!it.it.examinable) fail(n, null, `Puzzle ${p.id} information ${s.interactableId} is not examinable`);
        if (!R0.has(it.room.id)) fail(n, null, `Puzzle ${p.id} information ${s.interactableId} is only reachable after the Puzzle is solved`);
      }
    }
    // Outcome must unlock a real, locked, same-Level Staircase.
    const target = level.staircases.find((s) => s.id === (p.outcome && p.outcome.targetId));
    if (!target) fail(n, null, `Puzzle ${p.id} outcome targets unknown Staircase`);
    else if (!target.locked || target.unlockedBy !== p.id) fail(n, target.id, `Staircase is not locked by Puzzle ${p.id}`);
  }
  console.log(`  Level ${n}: ${level.puzzles.length} Puzzle(s)  ${failures === before ? 'PASS' : 'FAIL'}`);
}

// ---------- Reachability and softlock freedom (Req 7.2, 7.8) ----------
console.log('Reachability and softlocks');
for (const level of LEVELS) {
  const n = level.id; const c = ctx.get(n);
  const before = failures;
  const puzzles = level.puzzles.filter((p) => p.requiredForExit);
  const extraId = level.extraRoomId;
  const exitHall = c.halls.get(level.exit.floorIndex);
  if (!c.rooms.has(level.startRoomId) || !exitHall || !c.rooms.has(extraId)) { fail(n, null, 'cannot run reachability without start, exit and Extra_Room'); continue; }
  const exitDoor = c.doors.find((d) => d.id === level.exit.doorId);
  const infoRooms = (p) => p.steps.filter((s) => s.kind === 'observe').map((s) => c.items.get(s.interactableId)).filter(Boolean).map((x) => x.room.id);

  // State = [room, solvedMask, extraDone, keyHeld]. Moves are walking and the three Level objectives.
  const key = (st) => `${st.room}|${st.mask}|${st.e}|${st.k}`;
  const adjFor = (st) => graph(level, c, { solved: new Set(puzzles.filter((_, i) => st.mask & (1 << i)).map((p) => p.id)) });
  const succ = (st) => {
    const out = [];
    const adj = adjFor(st);
    for (const nx of adj.get(st.room) || []) out.push({ ...st, room: nx });
    const comp = reach(adj, st.room);
    puzzles.forEach((p, i) => {
      if (!(st.mask & (1 << i)) && st.room === p.roomId && infoRooms(p).every((r) => comp.has(r))) out.push({ ...st, mask: st.mask | (1 << i) });
    });
    if (st.room === extraId && !st.e) out.push({ ...st, e: 1 });
    if (st.room === extraId && st.e && !st.k) out.push({ ...st, k: 1 });
    return out;
  };
  const goal = (st) => st.room === exitHall.id && st.k && st.e && st.mask === (1 << puzzles.length) - 1 && exitDoor;
  const s0 = { room: level.startRoomId, mask: 0, e: 0, k: 0 };
  const states = new Map([[key(s0), s0]]);
  const edges = new Map();
  const queue = [s0];
  while (queue.length) {
    const st = queue.shift();
    const outs = succ(st);
    edges.set(key(st), outs.map(key));
    for (const o of outs) if (!states.has(key(o))) { states.set(key(o), o); queue.push(o); }
  }
  const visitedRooms = new Set([...states.values()].map((s) => s.room));
  for (const r of c.rooms.values()) if (!visitedRooms.has(r.id)) fail(n, null, `room ${r.id} is unreachable from the start position`);
  for (const s of level.staircases) {
    const ha = c.halls.get(s.sourceFloor); const hb = c.halls.get(s.destFloor);
    if (ha && !visitedRooms.has(ha.id)) fail(n, s.id, 'Staircase is unreachable');
    if (hb && !visitedRooms.has(hb.id)) fail(n, s.id, 'Staircase destination is unreachable');
  }
  const winners = new Set([...states].filter(([, st]) => goal(st)).map(([k]) => k));
  if (!winners.size) fail(n, null, 'the Level exit cannot be reached (Puzzle, Extra_Room, Key and exit chain is broken)');
  // Softlock: every reachable state must still reach the exit.
  const good = new Set(winners);
  for (let changed = true; changed;) {
    changed = false;
    for (const [k, outs] of edges) if (!good.has(k) && outs.some((o) => good.has(o))) { good.add(k); changed = true; }
  }
  const stuck = [...states].filter(([k]) => !good.has(k));
  if (stuck.length) fail(n, null, `softlock: ${stuck.length} reachable states cannot reach the exit (first: room ${stuck[0][1].room})`);
  console.log(`  Level ${n}: ${states.size} states explored, ${visitedRooms.size}/${c.rooms.size} rooms reachable, exit ${winners.size ? 'reachable' : 'UNREACHABLE'}  ${failures === before ? 'PASS' : 'FAIL'}`);
}

// ---------- Staircase transitions (Req 6.4, 6.9, 6.11) ----------
console.log('Staircase transition report');
for (const level of LEVELS) {
  const n = level.id; const c = ctx.get(n);
  for (const s of level.staircases) {
    const before = failures;
    const ha = c.halls.get(s.sourceFloor); const hb = c.halls.get(s.destFloor);
    if (s.levelId !== n) fail(n, s.id, `Staircase belongs to Level ${s.levelId}`);
    if (!Number.isInteger(s.sourceFloor) || !Number.isInteger(s.destFloor) || Math.abs(s.destFloor - s.sourceFloor) !== 1) fail(n, s.id, `Floors ${s.sourceFloor} to ${s.destFloor} are not adjacent`);
    if (!ha || !hb) fail(n, s.id, 'source or destination Floor does not exist in this Level');
    else {
      if (!inRect(s.position, ha.bounds)) fail(n, s.id, 'Staircase lies outside the source Floor corridor');
      if (!inRect(s.landingA, ha.bounds)) fail(n, s.id, 'source landing lies outside the source Floor corridor');
      if (!inRect(s.landingB, hb.bounds)) fail(n, s.id, 'destination landing lies outside the destination Floor corridor');
    }
    if (s.locked && !s.unlockedBy) fail(n, s.id, 'Staircase is locked with no Puzzle that unlocks it');
    if (s.unlockedBy && !level.puzzles.some((p) => p.id === s.unlockedBy)) fail(n, s.id, `unlocked by unknown Puzzle ${s.unlockedBy}`);
    // Progression_Manager rules.
    const base = { ...createInitialState(s.sourceFloor), currentLevel: n };
    const other = { ...base, currentLevel: (n % MAX_LEVEL) + 1 };
    const wrong = useStaircase(other, s);
    if (wrong.ok || wrong.reason !== REASONS.WRONG_LEVEL || wrong.state !== other) fail(n, s.id, `use from another Level was not rejected (${wrong.reason})`);
    let st = base;
    if (s.locked) {
      const r = useStaircase(base, s);
      if (r.ok || r.reason !== REASONS.LOCKED || r.state !== base) fail(n, s.id, `locked Staircase was not rejected (${r.reason})`);
      st = setStaircaseLock(base, s.id, false);
    }
    const up = useStaircase(st, s);
    if (!up.ok || up.state.currentFloor !== s.destFloor) fail(n, s.id, `use did not reach Floor ${s.destFloor} (${up.reason})`);
    else if (up.state.currentLevel !== n) fail(n, s.id, 'use changed the Level');
    else {
      const down = useStaircase(up.state, s);
      if (!down.ok || down.state.currentFloor !== s.sourceFloor || down.state.currentLevel !== n) fail(n, s.id, 'return trip did not reach the source Floor');
    }
    console.log(`  ${failures === before ? 'PASS' : 'FAIL'}  Level ${n} ${s.id}: floor ${s.sourceFloor} -> ${s.destFloor}${s.locked ? ` (locked by ${s.unlockedBy}, unlock verified)` : ''}`);
  }
}

// ---------- Level transitions (Req 6.5 to 6.8, 6.12, 10.10) ----------
console.log('Level transition report');
for (const level of LEVELS) {
  const n = level.id;
  const before = failures;
  const c = ctx.get(n);
  const extra = c.rooms.get(level.extraRoomId);
  const required = [extraRoomObjectiveId(n), exitUnlockedId(n), ...level.puzzles.filter((p) => p.requiredForExit).map((p) => p.id)];
  const exitInfo = (walked) => ({ requiredObjectives: required, exitWalked: walked, startFloor: 0 });
  let st = { ...createInitialState(0), currentLevel: n };

  const early = collectKey(st, n);
  if (early.ok || early.reason !== EXTRA_REASONS.EXTRA_ROOM_INCOMPLETE) fail(n, null, 'Key was collectable before the Extra_Room objective');
  const decoy = c.rooms.get(level.decoyRoomId);
  if (decoy) {
    const d = completeExtraRoom(st, n, decoy);
    if (d.ok || d.result !== 'inconclusive') fail(n, null, 'Decoy_Room examination was not inconclusive');
  }
  if (!extra) { fail(n, null, 'no Extra_Room to confirm'); continue; }
  const conf = completeExtraRoom(st, n, extra);
  if (!conf.ok) { fail(n, null, 'Extra_Room confirmation was rejected'); continue; }
  st = conf.state;
  const key = collectKey(st, n);
  if (!key.ok) { fail(n, null, `Key collection failed (${key.reason})`); continue; }
  st = key.state;
  const noPuzzle = advanceLevel(st, exitInfo(true));
  if (level.puzzles.some((p) => p.requiredForExit) && (noPuzzle.ok || (n < MAX_LEVEL && noPuzzle.reason !== REASONS.OBJECTIVES_INCOMPLETE && noPuzzle.reason !== REASONS.FINAL_LEVEL))) fail(n, null, 'Level advanced without the Puzzle objective');
  for (const p of level.puzzles.filter((q) => q.requiredForExit)) st = completeObjective(st, p.id);
  const notWalked = advanceLevel(st, exitInfo(false));
  if (notWalked.ok) fail(n, null, 'Level advanced before the exit was walked through');
  const adv = advanceLevel(st, exitInfo(true));
  let label;
  if (n < MAX_LEVEL) {
    label = `Level ${n} -> Level ${n + 1}`;
    if (!adv.ok) fail(n, null, `advance failed (${adv.reason})`);
    else {
      if (adv.state.currentLevel !== n + 1) fail(n, null, `advance went to Level ${adv.state.currentLevel}`);
      if (!adv.state.completedLevels.has(n) || adv.state.completedLevels.size !== 1) fail(n, null, 'completed Levels do not match exits walked');
      if (adv.state.currentFloor !== 0) fail(n, null, 'next Level does not start on Floor 0');
    }
  } else {
    label = `Level ${n} final exit (ending)`;
    if (adv.ok || adv.reason !== REASONS.FINAL_LEVEL) fail(n, null, 'Level 5 exit advanced beyond the final Level');
  }
  console.log(`  ${failures === before ? 'PASS' : 'FAIL'}  ${label}: objectives ${required.length}, key and exit verified`);
}

// ---------- Clue model: every stage must be solvable by combining tells, never by one tell ----------
console.log('Clue solvability (200 seeds per stage)');
for (const row of solvabilityReport(200)) {
  const ok = row.sound === row.seeds && row.leaks === 0 && row.partialAnswers === 0;
  if (!ok) fail('-', null, `clue stage ${row.stage}: ${row.seeds - row.sound} unsound seed(s), ${row.leaks} single-tell leak(s), ${row.partialAnswers} early answer(s); ${row.problems[0] || ''}`);
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  Stage ${row.stage}: ${row.rooms} off-plan rooms, ${row.required} tells needed together, ${row.sound}/${row.seeds} seeds sound, ${row.leaks} single-tell leaks`);
}

// ---------- Plan, survey and ledger: the tools find every unmarked room, and none of them names the real one ----------
console.log('Plan, survey and area ledger');
for (const level of LEVELS) {
  const n = level.id, before = failures;
  const fresh = createInitialState(level.startFloor || 0, { ...level.startPosition, y: 0 });
  const walkedAll = { ...fresh, exploredRooms: new Set(level.floors.flatMap((f) => f.rooms.map((r) => r.id))) };
  let gapTotal = 0;
  for (const fl of level.floors) {
    const plan = floorPlan(level, fresh, fl.floorIndex);
    const hidden = fl.rooms.filter((r) => !r.onBlueprint);
    const hiddenArea = hidden.reduce((s, r) => s + (r.bounds.x1 - r.bounds.x0) * (r.bounds.z1 - r.bounds.z0), 0);
    if (Math.abs(plan.unaccounted - hiddenArea) > 0.11) fail(n, null, `Floor ${fl.floorIndex + 1}: the plan shows ${plan.unaccounted} m\u00b2 unaccounted, but ${hiddenArea} m\u00b2 of rooms are missing from it`);
    for (const g of plan.gaps) for (const r of plan.rooms) {
      const a = g.rect, b = r.rect;
      if (a.x0 < b.x1 - EPS && a.x1 > b.x0 + EPS && a.z0 < b.z1 - EPS && a.z1 > b.z0 + EPS) fail(n, null, `Floor ${fl.floorIndex + 1}: an unaccounted area overlaps ${r.id}`);
    }
    // the survey keeps every room you have not been in dark, so it cannot show the answer before you walk it
    const sv = surveyVisible(level, fresh, fl.floorIndex);
    for (const r of hidden) if (!sv.dark.some((d) => d.id === r.id)) fail(n, null, `the survey shows unmarked room ${r.id} before it has been visited`);
    gapTotal += plan.gaps.length;
  }
  // once everything is walked, every floor's ledger reaches zero, and the real room's entry looks like any other
  const ledger = areaLedger(level, walkedAll, (id) => describeRoom(level, id));
  for (const row of ledger) if (row.remaining !== 0) fail(n, null, `${row.label}: ledger still shows ${row.remaining} m\u00b2 after walking every room`);
  const entries = ledger.flatMap((r) => r.found);
  const shape = (e) => Object.keys(e).sort().join(',');
  if (new Set(entries.map(shape)).size > 1) fail(n, null, 'ledger entries for the real room and the copies differ in shape');
  if (entries.some((e) => /extra|decoy|real|copy/i.test(e.label))) fail(n, null, 'a ledger label gives away which room is real');
  if (entries.length !== candidateRooms(level).length) fail(n, null, `ledger lists ${entries.length} unmarked rooms, the Level has ${candidateRooms(level).length}`);
  console.log(`  Level ${n}: ${gapTotal} unaccounted areas, ${entries.length} unmarked rooms, every floor reaches zero, survey dark until walked  ${failures === before ? 'PASS' : 'FAIL'}`);
}

// ---------- Story: every photograph and document means something ----------
console.log('Story documents and photographs');
for (const level of LEVELS) {
  const n = level.id, before = failures;
  const items = level.floors.flatMap((f) => f.rooms.flatMap((r) => r.interactables.map((i) => ({ i, r }))));
  const reveals = items.filter(({ i }) => i.reveal), photos = items.filter(({ i }) => i.storyPhoto);
  const wantReveals = ALL_REVEALS.filter((x) => x.level === n).map((x) => x.id).sort();
  if (JSON.stringify(reveals.map(({ i }) => i.reveal).sort()) !== JSON.stringify(wantReveals)) fail(n, null, `story documents placed: ${reveals.map(({ i }) => i.reveal).join(', ')}; expected ${wantReveals.join(', ')}`);
  const photo = ALL_PHOTOS.find((p) => p.level === n);
  if (photos.length !== 1 || photos[0].i.storyPhoto !== photo.id) fail(n, null, `expected exactly one photograph (${photo.id}), found ${photos.length}`);
  if (photo && !getStageRule(n).required.includes(photo.tell)) fail(n, null, `photograph ${photo.id} shows "${photo.tell}", which is not one of this Level's required tells`);
  for (const { i, r } of [...reveals, ...photos]) {
    if (r.kind === 'extra' || r.kind === 'decoy' || !r.onBlueprint) fail(n, null, `${i.id} sits in an unmarked room, where it would point at the answer`);
    if (i.clueId) fail(n, null, `${i.id} is both a story item and a clue`);
  }
  // any other photograph or framed picture must be evidence or part of a storytelling arrangement
  const used = new Set((level.storytelling || []).flatMap((a) => a.interactableIds || []));
  for (const { i } of items) {
    const kind = objectKindFor(i);
    if (!['photo_frame', 'frame_down', 'portrait'].includes(kind) || i.storyPhoto) continue;
    if (i.lore && !/census|register|mother|\bm\.|count/i.test(i.observation || '')) fail(n, null, `${i.id} is marked as story but its text says nothing about the Census, the register or Mother`);
    if (!(i.clueId || i.informs || i.lore || used.has(i.id))) fail(n, null, `${i.id} ("${i.title}") is a picture that proves nothing: make it a clue, puzzle information or part of a scene`);
  }
  console.log(`  Level ${n}: ${reveals.length} documents, ${photos.length} photograph (shows the ${photo ? photo.tell : '?'} tell)  ${failures === before ? 'PASS' : 'FAIL'}`);
}

// ---------- Objects: every item is a recognisable thing, placed where it can be seen and reached ----------
console.log('Objects');
for (const level of LEVELS) {
  const n = level.id, before = failures;
  let placed = 0, wall = 0, stand = 0;
  for (const fl of level.floors) {
    const openings = openingsFrom(fl.doors, windowsForFloor(fl));
    const taken = [];
    for (const f of fl.furniture) if (!FURNITURE_ORIENT[f.kind]) fail(n, null, `furniture ${f.id} has kind "${f.kind}" with no model`);
    for (const room of fl.rooms) {
      const b = room.bounds;
      for (const p of room.props || []) if (!propKindFor(p.kind).kind) fail(n, null, `prop ${p.id} has kind "${p.kind}" with no model`);
      for (const def of room.interactables || []) {
        if (isUnmapped(def)) { fail(n, null, `${def.id} ("${def.title || def.type}") has no object in the catalogue`); continue; }
        const kind = objectKindFor(def);
        if (!OBJECT_KINDS[kind]) { fail(n, null, `${def.id} maps to unknown kind ${kind}`); continue; }
        if (kind === 'none') continue;
        const pl = placeObject(def, kind, room, { furniture: fl.furniture.filter((f) => f.roomId === room.id), openings, taken });
        placed++;
        if (pl.x < b.x0 - EPS || pl.x > b.x1 + EPS || pl.z < b.z0 - EPS || pl.z > b.z1 + EPS) fail(n, null, `${def.id} is placed outside room ${room.id}`);
        if (pl.mount === 'wall') {
          wall++;
          const half = OBJECT_KINDS[kind].w / 2;
          const along = pl.wall === 'n' || pl.wall === 's' ? pl.x : pl.z;
          const line = { n: b.z0, s: b.z1, w: b.x0, e: b.x1 }[pl.wall];
          const axis = pl.wall === 'n' || pl.wall === 's' ? 'z' : 'x';
          for (const o of openings) if (o.axis === axis && Math.abs(o.at - line) < EPS && along + half > o.lo && along - half < o.hi) fail(n, null, `${def.id} hangs over a doorway or window`);
          // reachable: the player can stand 0.35 m from the wall in front of it and be within interaction range
          const dy = pl.y - 1.65;
          if (Math.hypot(0.45, dy) > INTERACT_RANGE) fail(n, null, `${def.id} hangs out of reach`);
        }
        if (pl.stand) stand++;
      }
      // wall objects in one room never overlap each other
      const mine = taken.filter((t) => t.roomId === room.id);
      for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
        const a = mine[i], c = mine[j];
        if (a.side === c.side && Math.abs(a.t - c.t) < a.half + c.half - EPS) fail(n, null, `two wall objects overlap in ${room.id}`);
      }
    }
  }
  console.log(`  Level ${n}: ${placed} objects (${wall} on walls, ${stand} on side tables), every item, prop and furniture kind modelled  ${failures === before ? 'PASS' : 'FAIL'}`);
}

if (failures) {
  console.log(`\n${failures} problem(s):`);
  failLog.forEach((m) => console.log(`  ${m}`));
} else console.log('\nAll Levels, Staircases and transitions OK');
process.exit(failures ? 1 : 0);
