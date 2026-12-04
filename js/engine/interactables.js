// Interactable behaviours (Req 3.3, 3.4, 4.4, 4.6, 4.7, 4.8, 5.5).
//
// Handlers for door, locked door, drawer, switch, book and photograph, registered with
// interaction.js. Interacted objects stay where they are: no hand model, pickup animation
// or physics (Req 4.8). No three.js import; objects are used through duck-typed
// rotation/position/intensity fields so the pure helpers run in Node.
//
// Hooks (all optional) let other modules react without this file depending on them:
//   hooks.playSound(name, info)  'doorOpen' | 'doorClose' | 'doorLocked' | 'drawer' | 'switch'
//   hooks.examine(payload)       { kind: 'examine'|'book'|'photo'|'drawer', id, def, target }
//   hooks.puzzleInput(id)        true if the switch is a Puzzle input and the puzzle engine handled it
//   hooks.message(text)          one-off Prompt text (e.g. locked door requirement)

export const DOOR_SECONDS = 0.7;            // within the 0.4-1.0 s window (Req 4.6)
export const DOOR_MIN_SECONDS = 0.4;
export const DOOR_MAX_SECONDS = 1.0;
export const DRAWER_SECONDS = 0.3;
export const DRAWER_TRAVEL = 0.18;          // metres the drawer front slides out
export const DOORWAY_CLEARANCE = 0.3 + 0.2; // player radius + margin: do not close a door onto the Player

const clampDoorSeconds = (s) => Math.min(DOOR_MAX_SECONDS, Math.max(DOOR_MIN_SECONDS, s));
const smooth = (t) => t * t * (3 - 2 * t);

/** Text stating what a locked door needs (Req 4.7). */
export function lockedRequirement(door, keysCollected = 0) {
  if (!door) return 'Locked';
  if (door.requirement) return `Locked: ${door.requirement}`;
  if (door.requiresKeyLevel) return `Locked: requires the Level ${door.requiresKeyLevel} key`;
  if (door.isLevelExit) return 'Locked: the exit opens once the Level objectives are complete';
  if (door.unlockedBy) return 'Locked: something in the building opens it';
  return 'Locked: find the key or the mechanism that opens it';
}

/** Distance from point (px,pz) to the segment a-b. */
export function distanceToSegment(px, pz, a, b) {
  const abx = b.x - a.x, abz = b.z - a.z;
  const len2 = abx * abx + abz * abz;
  let t = len2 > 0 ? ((px - a.x) * abx + (pz - a.z) * abz) / len2 : 0;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(px - (a.x + abx * t), pz - (a.z + abz * t));
}

/** True if the Player stands so close to the doorway that closing would shove them. */
export function playerInDoorway(player, door, clearance = DOORWAY_CLEARANCE) {
  if (!player || !door || !door.segment) return false;
  return distanceToSegment(player.x, player.z, door.segment.a, door.segment.b) < clearance;
}

/** Prompt text for a targeted Interactable, or '' when none should show (Req 4.3, 4.9). */
export function promptText(kind, ctx = {}) {
  switch (kind) {
    case 'door':
      if (ctx.door && ctx.door.locked) return lockedRequirement(ctx.door);
      return ctx.door && ctx.door.state === 'open' ? 'Close door' : 'Open door';
    case 'drawer': return ctx.open ? 'Close drawer' : 'Open drawer';
    case 'switch': return 'Use switch';
    case 'book': return 'Read book';
    case 'photo': return 'Look at photograph';
    case 'examinable': return 'Examine';
    case 'tell': return ctx.prompt || 'Check';
    case 'claim': return ctx.prompt || 'Claim this room';
    case 'passage': return ctx.prompt || 'Go back';
    case 'character': return ctx.prompt || 'Talk';
    default: return '';
  }
}

/**
 * @param {object} opts
 * @param {() => object|null} opts.getColliders   current Floor colliders ({doors:[...]})
 * @param {() => object|null} opts.getFloorGroup  current Floor's scene group (traverse())
 * @param {() => object|null} opts.getFloorDef    current FloorDef (rooms[].interactables)
 * @param {() => {x:number,z:number}} opts.getPlayerPos
 * @param {object} [opts.hooks]
 */
export function createInteractables({ getColliders, getFloorGroup, getFloorDef, getPlayerPos, hooks = {} }) {
  const doorAnims = new Map();    // doorId -> { door, pivot, from, to, t, seconds }
  const drawerAnims = new Map();  // id -> { mesh, base, dir, from, to, t }
  const switchState = new Map();  // id -> boolean (on)
  const drawerState = new Map();  // id -> boolean (open)
  let h = hooks;

  const sound = (name, info) => { if (h.playSound) h.playSound(name, info); };
  const say = (text) => { if (h.message) h.message(text); };

  function findDoor(id) {
    const c = getColliders();
    return c && c.doors ? c.doors.find((d) => d.id === id) || null : null;
  }

  function findPivot(id) {
    const g = getFloorGroup();
    let pivot = null;
    if (g) g.traverse((o) => { if (o.userData && o.userData.isDoorPivot && o.userData.doorId === id) pivot = o; });
    return pivot;
  }

  function findDef(id) {
    const fd = getFloorDef();
    if (!fd) return null;
    for (const room of fd.rooms) for (const d of room.interactables || []) if (d.id === id) return { ...d, roomId: room.id };
    return null;
  }

  // ---- door ----
  function doorHandler(target) {
    const id = target.userData.doorId ?? target.id;
    const door = findDoor(id);
    if (!door) return;
    if (door.locked) {                                   // Req 4.7
      sound('doorLocked', { doorId: id });
      say(lockedRequirement(door));
      return;
    }
    if (doorAnims.has(id)) return;                       // mid-swing: blocking until finished (Req 3.4)
    const pivot = findPivot(id);
    if (!pivot) return;
    const opening = door.state !== 'open';
    if (!opening && playerInDoorway(getPlayerPos(), door)) { say('Step back from the doorway first'); return; }
    door.state = opening ? 'opening' : 'closing';
    pivot.userData.state = door.state;
    doorAnims.set(id, { door, pivot, from: opening ? 0 : 1, to: opening ? 1 : 0, t: 0, seconds: clampDoorSeconds(DOOR_SECONDS) });
    sound(opening ? 'doorOpen' : 'doorClose', { doorId: id });
  }

  // ---- drawer ----
  function drawerHandler(target) {
    const id = target.id;
    const mesh = target.object;
    const open = !drawerState.get(id);
    drawerState.set(id, open);
    const p = getPlayerPos();
    let dx = p.x - mesh.position.x, dz = p.z - mesh.position.z;
    const len = Math.hypot(dx, dz) || 1;
    const prev = drawerAnims.get(id);
    const base = prev ? prev.base : { x: mesh.position.x, z: mesh.position.z };
    const dir = prev ? prev.dir : { x: dx / len, z: dz / len };
    drawerAnims.set(id, { mesh, base, dir, from: prev ? prev.cur : (open ? 0 : 1), cur: prev ? prev.cur : (open ? 0 : 1), to: open ? 1 : 0, t: 0 });
    sound('drawer', { id, open });
    if (open && h.examine) h.examine({ kind: 'drawer', id, def: findDef(id), target });
  }

  // ---- switch ----
  function applySwitch(id, roomId, on) {
    const g = getFloorGroup();
    if (!g) return;
    g.traverse((o) => {
      if (!o.userData || !o.userData.lightPlaceholder || o.userData.roomId !== roomId) return;
      if (o.isLight) {
        if (o.userData.baseIntensity === undefined) o.userData.baseIntensity = o.intensity;
        o.intensity = on ? o.userData.baseIntensity : 0;
      } else if (o.material && o.material.color) {
        if (!o.userData.baseColor) o.userData.baseColor = o.material.color.clone();
        if (on) o.material.color.copy(o.userData.baseColor); else o.material.color.setRGB(0.15, 0.13, 0.1);
      }
    });
  }

  function switchHandler(target) {
    const id = target.id;
    // Puzzle inputs are owned by the puzzle engine (task 7.12): it decides the outcome, not the room light.
    if (h.puzzleInput && h.puzzleInput(id)) { sound('switch', { id }); return; }
    const on = !(switchState.has(id) ? switchState.get(id) : true);
    switchState.set(id, on);
    applySwitch(id, target.userData.roomId, on);
    const o = target.object;
    if (o && o.userData && typeof o.userData.setState === 'function') o.userData.setState(on ? 1 : 0, 2);   // the switch or lamp shows it
    sound('switch', { id, on });
  }

  // ---- book / photograph / examinable: show via the examine hook (Req 5.5) ----
  const showHandler = (kind) => (target) => {
    if (h.examine) h.examine({ kind, id: target.id, def: findDef(target.id), target });
  };

  /** Register every handler with an interaction.js instance. */
  function registerAll(interaction) {
    interaction.registerHandler('door', doorHandler);
    interaction.registerHandler('drawer', drawerHandler);
    interaction.registerHandler('switch', switchHandler);
    interaction.registerHandler('book', showHandler('book'));
    interaction.registerHandler('photo', showHandler('photo'));
    interaction.registerHandler('examinable', showHandler('examine'));
    // things to check in a room, the claim plaque and the way back down all go through the same examine hook
    interaction.registerHandler('tell', showHandler('tell'));
    interaction.registerHandler('claim', showHandler('claim'));
    interaction.registerHandler('passage', showHandler('passage'));
  }

  /** Advance door/drawer animations. Call once per frame. */
  function update(dt) {
    for (const [id, a] of doorAnims) {
      a.t = Math.min(1, a.t + dt / a.seconds);
      const v = a.from + (a.to - a.from) * smooth(a.t);
      a.pivot.rotation.y = a.pivot.userData.openAngle * v;
      if (a.t >= 1) {
        a.door.state = a.to === 1 ? 'open' : 'closed';   // blocking until 'open' (Req 3.4)
        a.pivot.userData.state = a.door.state;
        doorAnims.delete(id);
      }
    }
    for (const [id, a] of drawerAnims) {
      a.t = Math.min(1, a.t + dt / DRAWER_SECONDS);
      a.cur = a.from + (a.to - a.from) * smooth(a.t);
      a.mesh.position.x = a.base.x + a.dir.x * DRAWER_TRAVEL * a.cur;
      a.mesh.position.z = a.base.z + a.dir.z * DRAWER_TRAVEL * a.cur;
      if (a.t >= 1) a.from = a.to;
    }
  }

  /** Call after a Floor is (re)built: drops stale animations, restores switch states. */
  function onFloorLoaded() {
    doorAnims.clear();
    drawerAnims.clear();
    const fd = getFloorDef();
    if (!fd) return;
    for (const room of fd.rooms) {
      for (const d of room.interactables || []) {
        if (d.type === 'switch' && switchState.get(d.id) === false) applySwitch(d.id, room.id, false);
      }
    }
  }

  /** Prompt string for an interaction.js target (used for the HUD). */
  function describe(target) {
    if (!target || target.isProp) return '';
    const u = target.userData || {};
    if (u.doorId !== undefined && u.type === undefined) return promptText('door', { door: findDoor(u.doorId) });
    if (u.type === 'door') return promptText('door', { door: findDoor(u.doorId ?? target.id) });
    if (u.type === 'drawer') return promptText('drawer', { open: !!drawerState.get(target.id) });
    if (['tell', 'claim', 'passage', 'character'].includes(u.type)) {
      const d = findDef(target.id);
      return promptText(u.type, { prompt: d && d.prompt });
    }
    const def = u.type === 'character' || u.type === 'keyMechanism' ? null : findDef(target.id);
    if (u.type === 'examinable' || (def && def.examinable && !['switch', 'book', 'photo'].includes(u.type))) return promptText('examinable');
    return promptText(u.type);
  }

  return {
    registerAll, update, onFloorLoaded, describe,
    setHooks(next) { h = { ...h, ...next }; },
    isDoorMoving: (id) => doorAnims.has(id),
    isSwitchOn: (id) => (switchState.has(id) ? switchState.get(id) : true),
    isDrawerOpen: (id) => !!drawerState.get(id),
  };
}
