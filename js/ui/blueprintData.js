// Blueprint data derivation (Requirements 8.2, 10.9, 12.3 to 12.7, 12.9). Pure and DOM-free so it runs in Node.
//
// Everything is derived from the LevelDef registry data plus a ProgressionState. Connections are never
// invented: each one is a registry door (between its two rooms) or a registry Staircase (between its two
// floors). The only divergence from the 3D building is the Extra_Room, which is omitted (onBlueprint false)
// or drawn with blueprintBounds. Output order is deterministic, so a connection's endpoints are stable for
// the lifetime of a Level (Req 12.7).
import { isStaircaseLocked, isExitUnlocked, isKeyCollected } from '../progressionManager.js';

const mid = (s) => ({ x: (s.a.x + s.b.x) / 2, z: (s.a.z + s.b.z) / 2 });
const byId = (p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0);
const toSet = (v) => (v instanceof Set ? v : new Set(v || []));

/** Is the door usable right now? Level exit doors follow the exit-unlocked marker (Req 10.6). */
export function isDoorAccessible(levelDef, state, door) {
  if (door.isLevelExit) return isExitUnlocked(state, levelDef.id) && (!door.finalExit || state.collectedKeys.every(Boolean));
  if (door.requiresKeyLevel && !isKeyCollected(state, door.requiresKeyLevel)) return false;
  const opened = state.unlockedDoors ? toSet(state.unlockedDoors).has(door.id) : false;
  return !door.locked || opened;
}

/** Floors (by index) on the shortest staircase path from `from` to `to`, ignoring locks. Stair ids in order. */
export function floorPath(levelDef, from, to) {
  if (from === to) return [];
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const f = queue.shift();
    for (const s of levelDef.staircases) {
      const n = s.sourceFloor === f ? s.destFloor : s.destFloor === f ? s.sourceFloor : null;
      if (n === null || prev.has(n)) continue;
      prev.set(n, { floor: f, stairId: s.id });
      if (n === to) {
        const ids = [];
        for (let c = to; prev.get(c); c = prev.get(c).floor) ids.unshift(prev.get(c).stairId);
        return ids;
      }
      queue.push(n);
    }
  }
  return null;
}

/**
 * @returns {{
 *  levelId, levelName, currentFloor, floors: {floorIndex, label, rooms: object[], connections: object[]}[],
 *  staircases: object[], player: {floorIndex, x, z, heading}, exitRoute: null | {floorIndex, doorId, point, stairIds}
 * }}
 */
export function deriveBlueprint(levelDef, state) {
  const explored = toSet(state.exploredRooms);
  const discovered = toSet(state.discoveredConnections);
  const hidden = new Set(); // rooms the plan omits
  const drawn = new Map();  // roomId -> room entry on the plan

  const floors = [...levelDef.floors].sort((a, b) => a.floorIndex - b.floorIndex).map((fl) => {
    const rooms = [];
    for (const r of [...fl.rooms].sort(byId)) {
      if (!r.onBlueprint) { hidden.add(r.id); continue; }
      const b = r.blueprintBounds || r.bounds;
      const entry = {
        id: r.id, theme: r.theme, corridor: !!r.corridor,
        rect: { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 },
        explored: explored.has(r.id),
      };
      drawn.set(r.id, entry);
      rooms.push(entry);
    }
    return { floorIndex: fl.floorIndex, label: `Floor ${fl.floorIndex + 1}`, rooms, connections: [], _doors: fl.doors };
  });

  for (const fl of floors) {
    const conns = [];
    for (const d of [...fl._doors].sort(byId)) {
      if (hidden.has(d.from) || hidden.has(d.to)) continue; // a door into an omitted room would reveal it
      const isExit = !!d.isLevelExit;
      const seen = explored.has(d.from) || (d.to != null && explored.has(d.to)) || discovered.has(d.id);
      if (!seen && !(isExit && isExitUnlocked(state, levelDef.id))) continue;
      conns.push({
        id: d.id, kind: isExit ? 'exit' : 'door', from: d.from, to: d.to,
        at: mid(d.segment), accessible: isDoorAccessible(levelDef, state, d),
      });
    }
    fl.connections = conns;
    delete fl._doors;
  }

  const here = state.currentFloor;
  const staircases = [...levelDef.staircases].sort(byId)
    .filter((s) => discovered.has(s.id) || s.sourceFloor === here || s.destFloor === here)
    .map((s) => ({
      id: s.id, kind: 'stair', sourceFloor: s.sourceFloor, destFloor: s.destFloor,
      at: { x: s.position.x, z: s.position.z },
      accessible: !isStaircaseLocked(state, s), discovered: discovered.has(s.id),
    }));

  let exitRoute = null;
  if (levelDef.exit && isExitUnlocked(state, levelDef.id)) {
    const exitDoor = floors.flatMap((f) => f.connections).find((c) => c.id === levelDef.exit.doorId);
    const stairIds = floorPath(levelDef, here, levelDef.exit.floorIndex) || [];
    exitRoute = {
      floorIndex: levelDef.exit.floorIndex, doorId: levelDef.exit.doorId,
      point: exitDoor ? exitDoor.at : null, stairIds,
    };
  }

  const p = state.playerPos || { x: 0, z: 0, heading: 0 };
  return {
    levelId: levelDef.id, levelName: levelDef.name || `Level ${levelDef.id}`, currentFloor: here,
    floors, staircases,
    player: { floorIndex: here, x: p.x, z: p.z, heading: p.heading || 0 },
    exitRoute,
  };
}

// ---------- layout to line primitives (used for the Level-transition morph, Req 12.9) ----------

/**
 * Lay the derived plan out in a width x height viewport as straight lines.
 * Line: { x1, y1, x2, y2, kind: 'wall'|'door'|'stair'|'exit' }.  Also returns per-floor transforms.
 */
export function layoutBlueprint(bp, width = 960, height = 600, pad = 24) {
  const n = Math.max(1, bp.floors.length);
  const cols = n <= 2 ? n : 2;
  const rows = Math.ceil(n / cols);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const f of bp.floors) for (const r of f.rooms) {
    x0 = Math.min(x0, r.rect.x0); z0 = Math.min(z0, r.rect.z0);
    x1 = Math.max(x1, r.rect.x1); z1 = Math.max(z1, r.rect.z1);
  }
  if (!isFinite(x0)) { x0 = 0; z0 = 0; x1 = 1; z1 = 1; }
  const cellW = (width - pad * (cols + 1)) / cols;
  const cellH = (height - pad * (rows + 1) - 18 * rows) / rows;
  const scale = Math.min(cellW / (x1 - x0), cellH / (z1 - z0));
  const cells = new Map();
  bp.floors.forEach((f, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const ox = pad + c * (cellW + pad) + (cellW - (x1 - x0) * scale) / 2;
    const oy = pad + r * (cellH + pad + 18) + 18;
    cells.set(f.floorIndex, { ox, oy, labelX: pad + c * (cellW + pad), labelY: oy - 6 });
  });
  const pt = (floorIndex, x, z) => {
    const c = cells.get(floorIndex);
    return { x: c.ox + (x - x0) * scale, y: c.oy + (z - z0) * scale };
  };
  const lines = [];
  const seg = (a, b, kind) => lines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind });
  for (const f of bp.floors) {
    for (const r of f.rooms) {
      const { x0: a, z0: b, x1: c, z1: d } = r.rect;
      const p1 = pt(f.floorIndex, a, b), p2 = pt(f.floorIndex, c, b), p3 = pt(f.floorIndex, c, d), p4 = pt(f.floorIndex, a, d);
      seg(p1, p2, 'wall'); seg(p2, p3, 'wall'); seg(p3, p4, 'wall'); seg(p4, p1, 'wall');
    }
    for (const cn of f.connections) {
      const p = pt(f.floorIndex, cn.at.x, cn.at.z);
      seg({ x: p.x - 3, y: p.y - 3 }, { x: p.x + 3, y: p.y + 3 }, cn.kind === 'exit' ? 'exit' : 'door');
    }
  }
  for (const s of bp.staircases) {
    for (const fi of [s.sourceFloor, s.destFloor]) {
      if (!cells.has(fi)) continue;
      const p = pt(fi, s.at.x, s.at.z);
      seg({ x: p.x - 4, y: p.y }, { x: p.x + 4, y: p.y }, 'stair');
    }
  }
  return { lines, cells, scale, pt, width, height };
}

/**
 * Interpolate between two line lists at t in [0,1]. Lines are paired by index within their kind; surplus
 * lines grow from / shrink to their own midpoint. Pure.
 */
export function morphLines(from, to, t) {
  const k = Math.min(1, Math.max(0, t));
  const lerp = (a, b) => a + (b - a) * k;
  const group = (ls) => { const m = new Map(); for (const l of ls) { if (!m.has(l.kind)) m.set(l.kind, []); m.get(l.kind).push(l); } return m; };
  const gf = group(from), gt = group(to);
  const out = [];
  for (const kind of new Set([...gf.keys(), ...gt.keys()])) {
    const a = gf.get(kind) || [], b = gt.get(kind) || [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const p = a[i] || collapse(b[i]);
      const q = b[i] || collapse(a[i]);
      out.push({ kind, x1: lerp(p.x1, q.x1), y1: lerp(p.y1, q.y1), x2: lerp(p.x2, q.x2), y2: lerp(p.y2, q.y2) });
    }
  }
  return out;
}
function collapse(l) {
  const x = (l.x1 + l.x2) / 2, y = (l.y1 + l.y2) / 2;
  return { x1: x, y1: y, x2: x, y2: y };
}

// ---------- one floor at a time: names, sizes, unaccounted areas (Tasks 8 and 9) ----------
// The building is fully tiled by rooms (both sides of every corridor have the same length), so whatever the plan does not
// draw is exactly the unmarked rooms. They are shown as hatched "unaccounted" areas with their size in square metres.
// Neighbouring unmarked rooms on the same side merge into one area, so the plan says how much is missing, not how many
// rooms make it up: walking the area and the ledger together tell the player when a floor has nothing left to find.

const area = (b) => Math.round((b.x1 - b.x0) * (b.z1 - b.z0) * 10) / 10;
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** A readable name for an on-plan room from its id ('l2_ward_a' -> 'Ward A'). Never used for unmarked rooms. */
export function roomName(room) {
  if (room.corridor) return 'Corridor';
  const short = String(room.id).replace(/^l\d+_/, '').replace(/^f\d+_/, '');
  return short.split('_').map((w) => (w.length <= 1 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ');
}

/** Merge rects that share a full edge along x (same z-range, touching). Pure. */
export function mergeAlongX(rects) {
  const out = [];
  for (const r of [...rects].sort((a, b) => a.z0 - b.z0 || a.x0 - b.x0)) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.z0 - r.z0) < 1e-6 && Math.abs(last.z1 - r.z1) < 1e-6 && Math.abs(last.x1 - r.x0) < 1e-6) { last.x1 = r.x1; last.ids.push(...r.ids); }
    else out.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, ids: [...r.ids] });
  }
  return out;
}

/**
 * One Floor of the plan with everything the Blueprint draws. Pure.
 * rooms:  on-plan rooms { id, name, rect, w, d, area, explored, corridor, here }
 * gaps:   unaccounted areas { key, rect, area }   (never names or counts the rooms inside)
 * found:  unmarked rooms the player has walked into { key, rect, area }   (the player's own knowledge, sketched in pencil)
 * bounds: the floor footprint
 */
export function floorPlan(levelDef, state, floorIndex) {
  const fl = levelDef.floors.find((f) => f.floorIndex === floorIndex);
  if (!fl) return null;
  const explored = toSet(state.exploredRooms);
  const p = state.playerPos || { x: 0, z: 0 };
  const inside = (b) => p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1;
  const rooms = [], hidden = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of [...fl.rooms].sort(byId)) {
    const b = r.bounds;
    x0 = Math.min(x0, b.x0); z0 = Math.min(z0, b.z0); x1 = Math.max(x1, b.x1); z1 = Math.max(z1, b.z1);
    if (!r.onBlueprint) { hidden.push({ ...b, ids: [r.id] }); continue; }
    const pb = r.blueprintBounds || b;
    rooms.push({
      id: r.id, name: roomName(r), corridor: !!r.corridor, rect: { ...pb }, w: Math.round((pb.x1 - pb.x0) * 10) / 10, d: Math.round((pb.z1 - pb.z0) * 10) / 10,
      area: area(pb), explored: explored.has(r.id), here: state.currentFloor === floorIndex && inside(b),
    });
  }
  const gaps = mergeAlongX(hidden).map((g) => ({ key: `gap:${floorIndex}:${Math.round(g.x0 * 10)}:${Math.round(g.z0 * 10)}`, rect: { x0: g.x0, z0: g.z0, x1: g.x1, z1: g.z1 }, area: area(g) }));
  const found = hidden.filter((h) => explored.has(h.ids[0])).map((h) => ({ key: `found:${h.ids[0]}`, rect: { x0: h.x0, z0: h.z0, x1: h.x1, z1: h.z1 }, area: area(h), roomId: h.ids[0] }));
  return {
    floorIndex, label: `Floor ${floorIndex + 1}`, bounds: { x0, z0, x1, z1 },
    rooms, gaps, found, unaccounted: Math.round(gaps.reduce((s, g) => s + g.area, 0) * 10) / 10,
  };
}

/** Text for an unaccounted area's label, e.g. "64 m\u00b2 not on the plan". */
export const gapLabel = (g) => `${fmt(g.area)} m\u00b2 not on the plan`;

/**
 * The area ledger: per Floor, how much the plan leaves out and how much of it the player has walked. Pure.
 * When `remaining` reaches 0 every unmarked room on that Floor has been found. Entries never say which room is real:
 * extra rooms and decoys produce identical records.
 * @param {(roomId:string)=>string} describe  how to name an unmarked room (tells.describeRoom), injected to keep this pure
 */
export function areaLedger(levelDef, state, describe = (id) => id) {
  const explored = toSet(state.exploredRooms);
  return [...levelDef.floors].sort((a, b) => a.floorIndex - b.floorIndex).map((fl) => {
    const plan = floorPlan(levelDef, state, fl.floorIndex);
    const found = fl.rooms.filter((r) => !r.onBlueprint && explored.has(r.id)).sort(byId)
      .map((r) => ({ roomId: r.id, label: describe(r.id), area: area(r.bounds) }));
    const foundArea = Math.round(found.reduce((s, f) => s + f.area, 0) * 10) / 10;
    return { floorIndex: fl.floorIndex, label: plan.label, unaccounted: plan.unaccounted, found, foundArea, remaining: Math.round((plan.unaccounted - foundArea) * 10) / 10 };
  });
}

/** Rooms the overhead survey may show: the ones the player has been in. Everything else stays in the dark. Pure. */
export function surveyVisible(levelDef, state, floorIndex) {
  const fl = levelDef.floors.find((f) => f.floorIndex === floorIndex);
  if (!fl) return { shown: [], dark: [] };
  const explored = toSet(state.exploredRooms);
  const shown = [], dark = [];
  for (const r of fl.rooms) (explored.has(r.id) ? shown : dark).push({ id: r.id, rect: { ...r.bounds } });
  return { shown, dark };
}

/** The player's marks on the plan ('?' | 'yes' | 'no'), cycled by clicking. Pure. */
export const PLAN_MARKS = Object.freeze(['?', 'yes', 'no']);
export function nextMark(cur) {
  const i = PLAN_MARKS.indexOf(cur);
  return i < 0 ? PLAN_MARKS[0] : i === PLAN_MARKS.length - 1 ? null : PLAN_MARKS[i + 1];
}
