// The object catalogue: what every Interactable, storytelling Prop and piece of furniture looks like, and where it sits.
// Pure data and placement maths, no Three.js, so the validator and Node tests can check that nothing in any Level
// falls back to a placeholder. The meshes themselves are built in js/engine/objectMeshes.js from these kinds.
//
//   objectKindFor(def)              catalogue kind for an InteractableDef
//   propKindFor(kind)               catalogue kind for a storytelling Prop's authored kind ('suitcase_open', ...)
//   placeObject(def, kind, room, o) where the object goes: on a wall, on furniture, on a side table, or on the floor
//   furnitureFacing(f, room)        which way a piece of furniture faces (its back to the nearest wall)
//
// Mounts:
//   wall   fixed to the nearest free wall, facing into the room, centre at `y`
//   table  on the furniture under it, or on a small side table (the stand) when there is none
//   floor  standing on the floor, facing the room centre
//   none   no visible object (characters are drawn by characters.js)
export const WALL_INSET = 0.1;        // half the wall thickness: the room-side face of a wall
export const STAND_HEIGHT = 0.72;     // the side table that carries a table object with no furniture under it
export const WALL_END_MARGIN = 0.35;  // keep wall objects this far from a corner
export const OPENING_MARGIN = 0.3;    // and this far from the edge of a door or window

/**
 * Every kind. w and d are the object's width and depth in metres (front faces +z), y the mounting height:
 * the centre for wall objects, unused for table and floor objects.
 */
export const OBJECT_KINDS = Object.freeze({
  // ---- clocks and instruments ----
  wall_clock:     { mount: 'wall',  w: 0.42, d: 0.08, y: 1.95, label: 'wall clock' },
  puzzle_clock:   { mount: 'wall',  w: 0.42, d: 0.08, y: 1.6,  label: 'clock with settable hands' },
  clock_faces:    { mount: 'wall',  w: 1.1,  d: 0.08, y: 1.85, label: 'row of clock faces' },
  tall_clock:     { mount: 'floor', w: 0.5,  d: 0.34, label: 'grandfather clock' },
  thermometer:    { mount: 'wall',  w: 0.12, d: 0.05, y: 1.5,  label: 'wall thermometer' },
  gauge:          { mount: 'wall',  w: 0.3,  d: 0.12, y: 1.4,  label: 'pressure gauge on a pipe' },
  // ---- tells and the deduction game ----
  wall_panel:     { mount: 'wall',  w: 0.8,  d: 0.05, y: 0.75, label: 'wainscot panel held by four screws' },
  air_vent:       { mount: 'wall',  w: 0.5,  d: 0.05, y: 2.45, label: 'louvred air vent' },
  door_plate:     { mount: 'wall',  w: 0.3,  d: 0.03, y: 1.55, label: 'enamel room-number plate' },
  claim_plaque:   { mount: 'wall',  w: 0.5,  d: 0.06, y: 1.3,  label: 'brass plaque with a push-button' },
  keepsake:       { mount: 'table', w: 0.18, d: 0.18, label: 'snow globe on a wooden base' },
  key_box:        { mount: 'table', w: 0.4,  d: 0.3,  label: 'locked brass key box' },
  service_door:   { mount: 'wall',  w: 0.8,  d: 0.06, y: 1.0,  label: 'narrow service door marked DOWN' },
  // ---- paper ----
  notice:         { mount: 'wall',  w: 0.42, d: 0.02, y: 1.5,  label: 'notice pinned to a cork board' },
  plan_frame:     { mount: 'wall',  w: 0.8,  d: 0.04, y: 1.55, label: 'framed floor plan' },
  calendar:       { mount: 'wall',  w: 0.36, d: 0.02, y: 1.55, label: 'wall calendar' },
  clipboard:      { mount: 'wall',  w: 0.26, d: 0.03, y: 1.3,  label: 'clipboard on a hook' },
  menu_board:     { mount: 'wall',  w: 0.7,  d: 0.04, y: 1.6,  label: 'board with chalked or slotted letters' },
  ledger:         { mount: 'table', w: 0.46, d: 0.32, label: 'open ledger' },
  letter:         { mount: 'table', w: 0.22, d: 0.28, label: 'folded letter with a wax seal' },
  diary:          { mount: 'table', w: 0.16, d: 0.22, label: 'closed diary with a ribbon' },
  papers:         { mount: 'table', w: 0.5,  d: 0.34, label: 'desk blotter with loose papers' },
  slip:           { mount: 'table', w: 0.14, d: 0.2,  label: 'single slip of paper under a weight' },
  spike:          { mount: 'table', w: 0.1,  d: 0.1,  label: 'order spike with tickets' },
  card_tent:      { mount: 'table', w: 0.16, d: 0.1,  label: 'folded card' },
  tags:           { mount: 'table', w: 0.3,  d: 0.2,  label: 'tray of numbered cloakroom tags' },
  // ---- pictures ----
  photo_frame:    { mount: 'table', w: 0.2,  d: 0.12, label: 'standing photo frame' },
  frame_down:     { mount: 'table', w: 0.22, d: 0.28, label: 'photo frame lying face down' },
  portrait:       { mount: 'wall',  w: 0.6,  d: 0.06, y: 1.7,  label: 'framed portrait' },
  mirror:         { mount: 'wall',  w: 0.6,  d: 0.05, y: 1.55, label: 'mirror' },
  // ---- switches and puzzle inputs ----
  lamp:           { mount: 'table', w: 0.3,  d: 0.3,  label: 'table lamp with a pull chain' },
  light_switch:   { mount: 'wall',  w: 0.09, d: 0.03, y: 1.25, label: 'brass light switch for the room lights' },
  call_button:    { mount: 'wall',  w: 0.12, d: 0.05, y: 1.2,  label: 'bedside call button' },
  dial:           { mount: 'wall',  w: 0.3,  d: 0.08, y: 1.35, label: 'numbered dial' },
  bell_pull:      { mount: 'wall',  w: 0.12, d: 0.06, y: 1.6,  label: 'bell pull with a coloured tassel' },
  // ---- things on hooks and shelves ----
  hook_board:     { mount: 'wall',  w: 0.6,  d: 0.06, y: 1.65, label: 'board of hooks' },
  garment:        { mount: 'wall',  w: 0.5,  d: 0.16, y: 1.55, label: 'clothes on a hook' },
  rope:           { mount: 'wall',  w: 0.1,  d: 0.1,  y: 1.6,  label: 'hanging rope' },
  jars:           { mount: 'table', w: 0.4,  d: 0.14, label: 'row of labelled jars' },
  plant:          { mount: 'table', w: 0.3,  d: 0.3,  label: 'dead fern in a pot' },
  globe:          { mount: 'table', w: 0.3,  d: 0.3,  label: 'desk globe' },
  gramophone:     { mount: 'table', w: 0.4,  d: 0.4,  label: 'gramophone with a horn' },
  inkwell:        { mount: 'table', w: 0.14, d: 0.14, label: 'inkwell and pen' },
  slate:          { mount: 'table', w: 0.3,  d: 0.22, label: 'chalk slate in a wooden frame' },
  sheet_music:    { mount: 'table', w: 0.34, d: 0.08, label: 'sheet music on a stand' },
  tray:           { mount: 'table', w: 0.46, d: 0.32, label: 'tray with cups' },
  place_setting:  { mount: 'table', w: 0.5,  d: 0.36, label: 'place setting under a cloche' },
  // ---- on the floor ----
  drawers:        { mount: 'floor', w: 0.6,  d: 0.42, label: 'small chest of drawers' },
  suitcase:       { mount: 'floor', w: 0.62, d: 0.22, label: 'suitcase' },
  trunk:          { mount: 'floor', w: 0.8,  d: 0.45, label: 'travelling trunk' },
  boots:          { mount: 'floor', w: 0.3,  d: 0.26, label: "pair of small boots" },
  easel:          { mount: 'floor', w: 0.6,  d: 0.5,  label: 'blank canvases on an easel' },
  stone_rim:      { mount: 'floor', w: 0.9,  d: 0.3,  label: 'stone coping at an edge' },
  chute:          { mount: 'wall',  w: 0.5,  d: 0.1,  y: 0.9,  label: 'linen chute hatch' },
  // ---- nothing drawn ----
  none:           { mount: 'none',  w: 0,    d: 0,    label: 'no object (a person stands here)' },
});

/** Kinds that should never appear: if an item resolves here, the catalogue is missing a rule. */
export const FALLBACK_KIND = 'slip';

// Ordered: the first matching rule wins. Matched against the lower-cased title.
const TITLE_RULES = [
  [/clock faces/, 'clock_faces'],
  [/grandfather/, 'tall_clock'],
  [/clock/, 'wall_clock'],
  [/thermometer/, 'thermometer'],
  [/gauge/, 'gauge'],
  [/mirror/, 'mirror'],
  [/portrait/, 'portrait'],
  [/face-down frame/, 'frame_down'],
  [/photograph/, 'photo_frame'],
  [/plan\b|drawing|survey/, 'plan_frame'],
  [/calendar/, 'calendar'],
  [/menu board|hymn board|assembly board|ward board|bell rota|night rota/, 'menu_board'],
  [/chart|numbered beds|made bed/, 'clipboard'],
  [/notice|lamp card/, 'notice'],
  [/key board|empty hooks|coat hooks/, 'hook_board'],
  [/uniform|gown|suit\b/, 'garment'],
  [/rope/, 'rope'],
  [/chute/, 'chute'],
  [/jar/, 'jars'],
  [/fern/, 'plant'],
  [/globe/, 'globe'],
  [/gramophone/, 'gramophone'],
  [/inkwell/, 'inkwell'],
  [/slate/, 'slate'],
  [/piano/, 'sheet_music'],
  [/tray/, 'tray'],
  [/tables|table for one/, 'place_setting'],
  [/canvas/, 'easel'],
  [/rim|brink/, 'stone_rim'],
  [/boots/, 'boots'],
  [/trunk/, 'trunk'],
  [/suitcase|luggage/, 'suitcase'],
  [/blotter|desk/, 'papers'],
  [/spike/, 'spike'],
  [/tags/, 'tags'],
  [/plinth card|cocktail menu/, 'card_tent'],
  [/diary/, 'diary'],
  [/letter/, 'letter'],
  [/ledger|register|book|log\b|roll/, 'ledger'],
  [/plaque|plate/, 'door_plate'],
  [/slip|ticket|tab\b|note\b/, 'slip'],
];

// Switch titles: lamp toggles, ward call buttons, the hotel dials, the school bells, the impossible house clocks.
const SWITCH_RULES = [
  [/ring bed/, 'call_button'],
  [/dial/, 'dial'],
  [/bell/, 'bell_pull'],
  [/clock/, 'puzzle_clock'],
];

const titleOf = (def) => String(def.title || def.prompt || '').toLowerCase();
const firstMatch = (rules, text) => { for (const [re, kind] of rules) if (re.test(text)) return kind; return null; };

/** The catalogue kind for an InteractableDef. */
export function objectKindFor(def) {
  if (!def) return FALLBACK_KIND;
  if (def.objectKind && OBJECT_KINDS[def.objectKind]) return def.objectKind;   // authored override
  switch (def.type) {
    case 'character': return 'none';
    case 'claim': return 'claim_plaque';
    case 'keyMechanism': return 'key_box';
    case 'passage': return 'service_door';
    case 'drawer': return 'drawers';
    case 'tell':
      return ({ clock: 'wall_clock', hollow: 'wall_panel', object: 'keepsake', hum: 'air_vent', plate: 'door_plate' })[def.tell] || FALLBACK_KIND;
    case 'switch': return firstMatch(SWITCH_RULES, titleOf(def)) || (/lamp/.test(titleOf(def)) ? 'lamp' : 'light_switch');
    case 'photo': return firstMatch(TITLE_RULES, titleOf(def)) || 'photo_frame';
    case 'book': return firstMatch(TITLE_RULES, titleOf(def)) || 'ledger';
    default: return firstMatch(TITLE_RULES, titleOf(def)) || FALLBACK_KIND;
  }
}

/** True when an item would be drawn as the fallback, so a rule is missing. Deliberate slips are fine. */
export function isUnmapped(def) {
  if (def && def.objectKind && OBJECT_KINDS[def.objectKind]) return false;
  const kind = objectKindFor(def);
  return kind === FALLBACK_KIND && !/slip|ticket|tab\b|note\b/.test(titleOf(def));
}

/** A colour named in a title ('Pull red bell'), used for tassels and bells. */
export function colourWordIn(def) {
  const m = /\b(red|blue|green|yellow|white|black)\b/.exec(titleOf(def));
  return m ? m[1] : null;
}

// ---- storytelling Props (never targetable) ----

/** Prop kinds: authored names map onto a small set of builders, with a variant for the details that tell the story. */
export const PROP_KINDS = Object.freeze([
  'chair', 'chair_row', 'coat', 'shoes', 'suitcase', 'bed', 'glass', 'candle', 'mug', 'umbrella', 'jar', 'canvas',
  'rope', 'puddle', 'tray', 'record', 'pan', 'iron', 'ironing_board', 'sheets', 'slippers', 'hat', 'mat', 'stool',
  'sheet_music', 'frame', 'till', 'place_setting', 'apron', 'book', 'shoe_ring',
]);

const PROP_RULES = [
  [/^chair_row/, 'chair_row'], [/^chair/, 'chair'], [/^stool/, 'stool'],
  [/^coat|^gown|^uniform/, 'coat'], [/^apron/, 'apron'], [/^hat/, 'hat'],
  [/^shoe_ring/, 'shoe_ring'], [/^shoe|^boots/, 'shoes'], [/^slippers/, 'slippers'],
  [/^suitcase|^case_/, 'suitcase'], [/^bed/, 'bed'], [/^sheets/, 'sheets'],
  [/^glass/, 'glass'], [/^candle/, 'candle'], [/^mug/, 'mug'], [/^umbrella/, 'umbrella'],
  [/^jar/, 'jar'], [/^canvas/, 'canvas'], [/^rope/, 'rope'], [/^puddle/, 'puddle'],
  [/^tray/, 'tray'], [/^record/, 'record'], [/^pan/, 'pan'], [/^ironing/, 'ironing_board'], [/^iron/, 'iron'],
  [/^mat/, 'mat'], [/^sheet_music/, 'sheet_music'], [/^frame/, 'frame'], [/^till/, 'till'],
  [/^table_laid|^place_setting/, 'place_setting'], [/^visitors/, 'book'],
];

/** Builder kind and the variant word for an authored prop kind, e.g. 'umbrella_wet' -> { kind: 'umbrella', variant: 'wet' }. */
export function propKindFor(authored) {
  const a = String(authored || '');
  const kind = firstMatch(PROP_RULES, a);
  const variant = a.includes('_') ? a.slice(a.indexOf('_') + 1) : '';
  return { kind: kind || null, variant };
}

// ---- furniture ----

/**
 * How each furniture kind is oriented. 'wide': the long side faces into the room (sofa, desk, shelf).
 * 'long': the short end faces into the room, the other end against the wall (bed, cot).
 * 'face': faces the room centre on whichever axis points there (chair, clock, stove).
 */
export const FURNITURE_ORIENT = Object.freeze({
  sofa: 'wide', table: 'wide', counter: 'wide', desk: 'wide', shelf: 'wide', crate: 'face', boiler: 'face',
  bed: 'long', wardrobe: 'wide', cabinet: 'wide', plinth: 'face', cot: 'long', grandfather_clock: 'face',
  chair: 'face', pew: 'wide', bench: 'wide', dryer: 'face', stool: 'face', stove: 'face', press: 'wide',
  box: 'face', mat: 'wide', piano: 'wide',
});

/** Furniture you can put something on, and the height of that surface (fraction of its height, default 1). */
export const SURFACE_KINDS = Object.freeze({ table: 1, desk: 1, counter: 1, cabinet: 1, plinth: 1, crate: 1, box: 1, press: 1, piano: 1, shelf: 0.55, wardrobe: 0, dryer: 1, stove: 1 });

const centre = (b) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });

/**
 * Facing of a footprint inside a room: { rotY, w, d } where rotY turns the local front (+z) to face into the room,
 * and w, d are the local width (x) and depth (z) after that turn.
 */
export function furnitureFacing(f, room) {
  const fp = f.footprint, c = centre(fp), rc = centre(room.bounds);
  const ex = fp.x1 - fp.x0, ez = fp.z1 - fp.z0;
  const mode = FURNITURE_ORIENT[f.kind] || 'face';
  const dx = rc.x - c.x, dz = rc.z - c.z;
  let axis;                                   // 'x' means the front faces along +-x
  if (mode === 'wide') axis = ex >= ez ? 'z' : 'x';
  else if (mode === 'long') axis = ex >= ez ? 'x' : 'z';
  else axis = Math.abs(dx) > Math.abs(dz) ? 'x' : 'z';
  if (axis === 'z') {
    const sign = dz >= 0 ? 1 : -1;
    return { rotY: sign > 0 ? 0 : Math.PI, w: ex, d: ez };
  }
  const sign = dx >= 0 ? 1 : -1;
  return { rotY: sign > 0 ? Math.PI / 2 : -Math.PI / 2, w: ez, d: ex };
}

// ---- placement ----

const WALLS = [
  // side, which coordinate is fixed, inward normal
  { side: 'n', axis: 'z', at: (b) => b.z0, nx: 0, nz: 1 },
  { side: 's', axis: 'z', at: (b) => b.z1, nx: 0, nz: -1 },
  { side: 'w', axis: 'x', at: (b) => b.x0, nx: 1, nz: 0 },
  { side: 'e', axis: 'x', at: (b) => b.x1, nx: -1, nz: 0 },
];

/**
 * Spans along each wall where nothing may hang: doors and windows. Pure.
 * @param {{segment:{a,b}}[]} doors
 * @param {{x,z,nx,nz,width}[]} windows
 * @returns {{ axis:'x'|'z', at:number, lo:number, hi:number }[]} axis = the fixed coordinate of the wall line
 */
export function openingsFrom(doors = [], windows = []) {
  const out = [];
  for (const d of doors) {
    const s = d.segment;
    if (Math.abs(s.a.z - s.b.z) < 1e-9) out.push({ axis: 'z', at: s.a.z, lo: Math.min(s.a.x, s.b.x), hi: Math.max(s.a.x, s.b.x) });
    else out.push({ axis: 'x', at: s.a.x, lo: Math.min(s.a.z, s.b.z), hi: Math.max(s.a.z, s.b.z) });
  }
  for (const w of windows) {
    if (w.nz !== 0) out.push({ axis: 'z', at: w.z, lo: w.x - w.width / 2, hi: w.x + w.width / 2 });
    else out.push({ axis: 'x', at: w.x, lo: w.z - w.width / 2, hi: w.z + w.width / 2 });
  }
  return out;
}

/** Slide `t` along [lo, hi] to the nearest position where an object of half-width `half` clears every blocked span. */
function freeAlong(t, half, lo, hi, blocked) {
  const min = lo + WALL_END_MARGIN + half, max = hi - WALL_END_MARGIN - half;
  if (min > max) return null;
  const clear = (v) => blocked.every(([b0, b1]) => v + half <= b0 - OPENING_MARGIN || v - half >= b1 + OPENING_MARGIN);
  const start = Math.min(max, Math.max(min, t));
  if (clear(start)) return start;
  const candidates = [];
  for (const [b0, b1] of blocked) candidates.push(b0 - OPENING_MARGIN - half, b1 + OPENING_MARGIN + half);
  const ok = candidates.filter((v) => v >= min - 1e-9 && v <= max + 1e-9 && clear(v)).sort((a, b) => Math.abs(a - t) - Math.abs(b - t));
  return ok.length ? ok[0] : null;
}

/**
 * Where an object goes. Pure.
 * @param {{position:{x,z}}} def
 * @param {string} kind              from objectKindFor
 * @param {{bounds}} room
 * @param {object} o
 * @param {object[]} [o.furniture]   the Floor's furniture ({ kind, footprint, height })
 * @param {object[]} [o.openings]    from openingsFrom()
 * @param {object[]} [o.taken]       wall spots already used: [{ side, t, half }] (filled in as objects are placed)
 * @returns {{ x, y, z, rotY, mount, wall?:string, stand:boolean, surfaceY:number }}
 */
export function placeObject(def, kind, room, { furniture = [], openings = [], taken = [] } = {}) {
  const meta = OBJECT_KINDS[kind] || OBJECT_KINDS[FALLBACK_KIND];
  const p = def.position, b = room.bounds, rc = centre(b);
  const faceCentre = Math.atan2(rc.x - p.x, rc.z - p.z);

  if (meta.mount === 'wall') {
    const half = meta.w / 2;
    const walls = WALLS.map((w) => ({ ...w, dist: Math.abs((w.axis === 'z' ? p.z : p.x) - w.at(b)) })).sort((a, c) => a.dist - c.dist);
    for (const w of walls) {
      const at = w.at(b);
      const lo = w.axis === 'z' ? b.x0 : b.z0, hi = w.axis === 'z' ? b.x1 : b.z1;
      const along = w.axis === 'z' ? p.x : p.z;
      const blocked = openings.filter((o) => o.axis === w.axis && Math.abs(o.at - at) < 1e-6).map((o) => [o.lo, o.hi]);
      // furniture standing against this wall and tall enough to cover the object hides it, so that stretch is taken too
      for (const f of furniture) {
        const fp = f.footprint;
        const gap = w.side === 'n' ? fp.z0 - at : w.side === 's' ? at - fp.z1 : w.side === 'w' ? fp.x0 - at : at - fp.x1;
        if (gap > 0.6 || f.height < meta.y - 0.35) continue;
        blocked.push(w.axis === 'z' ? [fp.x0, fp.x1] : [fp.z0, fp.z1]);
      }
      for (const t of taken) if (t.side === w.side && t.roomId === room.id) blocked.push([t.t - t.half, t.t + t.half]);
      const t = freeAlong(along, half, lo, hi, blocked);
      if (t === null) continue;
      taken.push({ side: w.side, roomId: room.id, t, half });
      const off = WALL_INSET + meta.d / 2;
      const x = w.axis === 'z' ? t : at + w.nx * off;
      const z = w.axis === 'z' ? at + w.nz * off : t;
      return { x, y: meta.y, z, rotY: Math.atan2(w.nx, w.nz), mount: 'wall', wall: w.side, stand: false, surfaceY: 0 };
    }
    // nowhere free on any wall: stand it on a side table instead
    return { x: p.x, y: STAND_HEIGHT, z: p.z, rotY: faceCentre, mount: 'table', stand: true, surfaceY: STAND_HEIGHT };
  }

  if (meta.mount === 'table') {
    const under = furniture.find((f) => SURFACE_KINDS[f.kind] && p.x > f.footprint.x0 + 0.05 && p.x < f.footprint.x1 - 0.05 && p.z > f.footprint.z0 + 0.05 && p.z < f.footprint.z1 - 0.05);
    if (under) {
      const y = under.height * SURFACE_KINDS[under.kind];
      return { x: p.x, y, z: p.z, rotY: faceCentre, mount: 'table', stand: false, surfaceY: y };
    }
    return { x: p.x, y: STAND_HEIGHT, z: p.z, rotY: faceCentre, mount: 'table', stand: true, surfaceY: STAND_HEIGHT };
  }

  return { x: p.x, y: 0, z: p.z, rotY: faceCentre, mount: meta.mount, stand: false, surfaceY: 0 };
}
