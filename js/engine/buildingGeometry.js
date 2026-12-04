// Builds the Three.js scene graph for one Floor from levelRegistry.js data, plus the matching
// collider data for collision.js. Geometries and materials are shared within a Floor (cached by
// dimensions / theme / kind) so a Floor stays within a small number of draw resources (Req 19.1),
// and disposeFloor() frees everything a Floor allocated (Req 19.6).
//
// Meshes carry registry ids in userData: wallId is not a registry id, but doorId, furnitureId,
// staircaseId, roomId, interactableId and propId are.
// Floor numbers shown to the Player are 1-based (floorIndex 0 is "Floor 1") (Req 7.4).
import * as THREE from 'three';
import { THEMES } from '../data/themes.js';
import { WALL_HEIGHT, DOOR_HEIGHT, DOOR_WIDTH, getFloor } from '../levelRegistry.js';
import { createFloorTexture, createWallTexture, WALL_TEXTURE_HEIGHT } from './proceduralTextures.js';
import { objectKindFor, placeObject, openingsFrom } from '../data/objectCatalogue.js';
import { buildObject, buildFurniture, buildProp, kitMaterial } from './objectMeshes.js';
import { windowsForFloor } from './effects.js';

export const WALL_THICKNESS = 0.2;
export const DOOR_THICKNESS = 0.05;
export const STAIR_WIDTH = 2;
export const STAIR_RUN = 1.5;
export const STAIR_STEPS = 6;
export const STAIR_STEP_HEIGHT = 0.2;
export const SIGN_SHOW_DISTANCE = 3; // Req 7.4: signage is meant to be read from within 3 m


const toMinMax = (r) => ({ minX: r.x0, minZ: r.z0, maxX: r.x1, maxZ: r.z1 });

function themeFor(room) {
  const key = THEMES[room.theme] ? room.theme : Object.keys(THEMES)[0];
  return { key, ...THEMES[key] };
}

// ---------- colliders (pure data, no Three.js objects) ----------

/** Axis-aligned footprint of a staircase (run along its direction, STAIR_WIDTH across). */
export function staircaseFootprint(stair) {
  const { dx, dz } = staircaseDirection(stair);
  const alongX = Math.abs(dx) > Math.abs(dz);
  const hx = (alongX ? STAIR_RUN : STAIR_WIDTH) / 2;
  const hz = (alongX ? STAIR_WIDTH : STAIR_RUN) / 2;
  return { minX: stair.position.x - hx, minZ: stair.position.z - hz, maxX: stair.position.x + hx, maxZ: stair.position.z + hz };
}

/** Unit axis direction from the landing toward the staircase (the way the steps rise). */
export function staircaseDirection(stair) {
  const lx = stair.position.x - stair.landingA.x;
  const lz = stair.position.z - stair.landingA.z;
  return Math.abs(lx) >= Math.abs(lz) ? { dx: Math.sign(lx) || 1, dz: 0 } : { dx: 0, dz: Math.sign(lz) };
}

function floorStaircases(levelDef, floorIndex) {
  return (levelDef.staircases || []).filter((s) => s.sourceFloor === floorIndex || s.destFloor === floorIndex);
}

/** Collider data in the shape documented at the top of collision.js. */
export function buildFloorColliders(levelDef, floorIndex) {
  const fd = getFloor(levelDef, floorIndex);
  if (!fd) throw new Error(`level ${levelDef.id} has no floor ${floorIndex}`);
  const furniture = fd.furniture.map((f) => ({ id: f.id, footprint: toMinMax(f.footprint), height: f.height }));
  for (const s of floorStaircases(levelDef, floorIndex)) {
    furniture.push({ id: s.id, footprint: staircaseFootprint(s), height: STAIR_STEPS * STAIR_STEP_HEIGHT });
  }
  return {
    walls: fd.walls.map((w) => ({ a: { x: w.a.x, z: w.a.z }, b: { x: w.b.x, z: w.b.z }, height: w.height })),
    furniture,
    doors: fd.doors.map((d) => ({
      id: d.id,
      segment: { a: { x: d.segment.a.x, z: d.segment.a.z }, b: { x: d.segment.b.x, z: d.segment.b.z } },
      state: d.state,
      locked: !!d.locked,
    })),
    walkable: fd.rooms.map((r) => toMinMax(r.bounds)),
    surfaces: fd.rooms.map((r) => ({ ...toMinMax(r.bounds), y: 0 })),
    floorY: 0,
  };
}

// ---------- shared resource cache ----------

function makeCache() {
  return { geo: new Map(), mat: new Map() };
}
function cached(map, key, make) {
  let v = map.get(key);
  if (!v) { v = make(); map.set(key, v); }
  return v;
}
const fix = (n) => Math.round(n * 1000) / 1000;

function scaleUV(geometry, su, sv) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return geometry;
}

function wallGeometry(cache, len, height) {
  return cached(cache.geo, `wall:${fix(len)}:${fix(height)}`, () =>
    scaleUV(new THREE.BoxGeometry(len, height, WALL_THICKNESS), len, height / WALL_TEXTURE_HEIGHT));
}
function planeGeometry(cache, w, d) {
  return cached(cache.geo, `plane:${fix(w)}:${fix(d)}`, () => scaleUV(new THREE.PlaneGeometry(w, d), w, d));
}
function boxGeometry(cache, w, h, d) {
  return cached(cache.geo, `box:${fix(w)}:${fix(h)}:${fix(d)}`, () => new THREE.BoxGeometry(w, h, d));
}

function wallMaterial(cache, theme) {
  return cached(cache.mat, `wall:${theme.key}`, () => new THREE.MeshStandardMaterial({ map: createWallTexture(theme), roughness: 0.9 }));
}
function floorMaterial(cache, theme) {
  return cached(cache.mat, `floor:${theme.key}`, () => new THREE.MeshStandardMaterial({ map: createFloorTexture(theme), roughness: 0.8 }));
}
function plainMaterial(cache, key, colour, extra = {}) {
  return cached(cache.mat, key, () => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, ...extra }));
}

// ---------- builders ----------

function roomAt(rooms, x, z) {
  const e = 1e-6;
  let best = null;
  for (const r of rooms) {
    const b = r.bounds;
    if (x >= b.x0 - e && x <= b.x1 + e && z >= b.z0 - e && z <= b.z1 + e && (!best || (best.corridor && !r.corridor))) best = r;
  }
  return best || rooms[0];
}

function addRoomSurfaces(group, cache, room) {
  const b = room.bounds, w = b.x1 - b.x0, d = b.z1 - b.z0;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const geo = planeGeometry(cache, w, d);
  const floor = new THREE.Mesh(geo, floorMaterial(cache, themeFor(room)));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  floor.userData = { roomId: room.id, surface: 'floor' };
  const ceiling = new THREE.Mesh(geo, plainMaterial(cache, 'ceiling', 0xcfc6b8, { side: THREE.FrontSide }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, WALL_HEIGHT, cz);
  ceiling.userData = { roomId: room.id, surface: 'ceiling' };
  group.add(floor, ceiling);
}

function addWalls(group, cache, fd) {
  const corners = new Map();
  for (const wall of fd.walls) {
    const dx = wall.b.x - wall.a.x, dz = wall.b.z - wall.a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const mx = (wall.a.x + wall.b.x) / 2, mz = (wall.a.z + wall.b.z) / 2;
    const room = roomAt(fd.rooms, mx, mz);
    const mesh = new THREE.Mesh(wallGeometry(cache, len, wall.height), wallMaterial(cache, themeFor(room)));
    mesh.position.set(mx, wall.height / 2, mz);
    mesh.rotation.y = Math.abs(dz) > Math.abs(dx) ? Math.PI / 2 : 0;
    mesh.userData = { roomId: room.id, surface: 'wall' };
    group.add(mesh);
  }
  // Corner posts hide the notch where two walls of thickness WALL_THICKNESS meet.
  for (const r of fd.rooms) {
    if (r.corridor) continue;
    const b = r.bounds;
    for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]) corners.set(`${x},${z}`, [x, z, r]);
  }
  for (const [x, z, r] of corners.values()) {
    const post = new THREE.Mesh(boxGeometry(cache, WALL_THICKNESS, WALL_HEIGHT, WALL_THICKNESS), wallMaterial(cache, themeFor(r)));
    post.position.set(x, WALL_HEIGHT / 2, z);
    post.userData = { roomId: r.id, surface: 'wall' };
    group.add(post);
  }
}

function addDoors(group, cache, fd) {
  const doorMat = plainMaterial(cache, 'door', 0x5a3d26);
  const trimMat = plainMaterial(cache, 'doorTrim', 0x3a2a1c);
  for (const d of fd.doors) {
    const { a, b } = d.segment;
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || DOOR_WIDTH;
    const h = d.segment.height || DOOR_HEIGHT;
    const yaw = Math.atan2(-dz, dx);

    const hinge = new THREE.Group();      // fixed, at the hinge end, local +x runs along the doorway
    hinge.position.set(a.x, 0, a.z);
    hinge.rotation.y = yaw;
    hinge.userData = { doorId: d.id };

    const swing = new THREE.Group();      // animated by game code via userData.openAngle
    const openAngle = -Math.PI / 2;
    swing.rotation.y = d.state === 'open' ? openAngle : 0;
    swing.userData = { doorId: d.id, isDoorPivot: true, openAngle, state: d.state, locked: !!d.locked };
    const panel = new THREE.Mesh(boxGeometry(cache, len, h, DOOR_THICKNESS), doorMat);
    panel.position.set(len / 2, h / 2, 0);
    panel.userData = { doorId: d.id, requiresKeyLevel: d.requiresKeyLevel, locked: !!d.locked };
    swing.add(panel);
    hinge.add(swing);

    if (h < WALL_HEIGHT) {
      const header = new THREE.Mesh(boxGeometry(cache, len, WALL_HEIGHT - h, WALL_THICKNESS), trimMat);
      header.position.set(len / 2, h + (WALL_HEIGHT - h) / 2, 0);
      header.userData = { doorId: d.id, surface: 'doorHeader' };
      hinge.add(header);
    }
    group.add(hinge);
  }
}

/** Shared vertex-coloured material for furniture, props and side tables on this Floor (never highlighted). */
function kitShared(cache) {
  return cached(cache.mat, 'kit:shared', () => kitMaterial(THREE, { shared: true }));
}

function addFurniture(group, cache, fd) {
  const mat = kitShared(cache);
  for (const f of fd.furniture) {
    const room = fd.rooms.find((r) => r.id === f.roomId) || roomAt(fd.rooms, (f.footprint.x0 + f.footprint.x1) / 2, (f.footprint.z0 + f.footprint.z1) / 2);
    group.add(buildFurniture(THREE, f, room, mat));
  }
}

/**
 * Interactables become the objects they are (a wall clock, a ledger, a claim plaque), placed on a wall, on the furniture
 * under them, or on a small side table. Storytelling Props become the things the arrangement describes.
 * See js/data/objectCatalogue.js for what each item is and js/engine/objectMeshes.js for how it is built.
 */
function addObjects(group, cache, fd) {
  const openings = openingsFrom(fd.doors, windowsForFloor(fd));
  const taken = [];
  const texCache = cached(cache.mat, 'kit:faces', () => new Map());
  const shared = kitShared(cache);
  for (const room of fd.rooms) {
    for (const def of room.interactables || []) {
      const kind = objectKindFor(def);
      const place = placeObject(def, kind, room, { furniture: fd.furniture.filter((f) => f.roomId === room.id), openings, taken });
      group.add(buildObject(THREE, def, room, place, { texCache, standMaterial: shared }));
    }
    for (const def of room.props || []) {
      const p = def.position || { x: (room.bounds.x0 + room.bounds.x1) / 2, z: (room.bounds.z0 + room.bounds.z1) / 2 };
      let mesh = buildProp(THREE, def.kind, shared);
      if (!mesh) mesh = new THREE.Mesh(boxGeometry(cache, 0.3, 0.3, 0.3), plainMaterial(cache, 'marker:prop', 0x8a8f99));
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = ((hashId(def.id) % 628) / 100);
      mesh.userData = { propId: def.id, roomId: room.id, type: def.type, isProp: true };
      group.add(mesh);
    }
  }
}
function hashId(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }

function addLights(group, cache, fd) {
  const bulbGeo = cached(cache.geo, 'bulb', () => new THREE.SphereGeometry(0.08, 8, 6));
  for (const room of fd.rooms) {
    const b = room.bounds;
    const theme = themeFor(room);
    const colour = new THREE.Color(theme.light || '#ffd9a0');
    const n = room.corridor ? Math.max(1, Math.round((b.x1 - b.x0) / 12)) : 1;
    for (let i = 0; i < n; i++) {
      const x = b.x0 + ((b.x1 - b.x0) * (i + 0.5)) / n;
      const z = (b.z0 + b.z1) / 2;
      const y = WALL_HEIGHT - 0.3;
      const light = new THREE.PointLight(colour, 12, 14, 2);
      light.position.set(x, y, z);
      light.userData = { roomId: room.id, lightPlaceholder: true };
      const bulb = new THREE.Mesh(bulbGeo, cached(cache.mat, `bulb:${theme.key}`, () => new THREE.MeshBasicMaterial({ color: colour })));
      bulb.position.set(x, y + 0.2, z);
      bulb.userData = { roomId: room.id, lightPlaceholder: true };
      group.add(light, bulb);
    }
  }
}

function makeSignTexture(text, sub) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#1b1712'; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#d6b25e'; g.lineWidth = 8; g.strokeRect(10, 10, 492, 236);
  g.fillStyle = '#f2e6c4'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 40px sans-serif'; g.fillText(sub, 256, 80);
  g.font = 'bold 84px sans-serif'; g.fillText(text, 256, 170);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addStaircases(group, cache, levelDef, floorIndex) {
  const stepMat = plainMaterial(cache, 'stairStep', 0x6a5a48);
  for (const s of floorStaircases(levelDef, floorIndex)) {
    const { dx, dz } = staircaseDirection(s);
    const goesUp = s.sourceFloor === floorIndex;
    const destFloor = goesUp ? s.destFloor : s.sourceFloor;
    const stairs = new THREE.Group();
    stairs.position.set(s.position.x, 0, s.position.z);
    stairs.rotation.y = Math.atan2(-dz, dx); // local +x = direction of travel up the steps
    stairs.userData = { staircaseId: s.id, destFloor, locked: !!s.locked };

    const stepRun = STAIR_RUN / STAIR_STEPS;
    for (let i = 0; i < STAIR_STEPS; i++) {
      const h = STAIR_STEP_HEIGHT * (i + 1);
      const step = new THREE.Mesh(boxGeometry(cache, stepRun, h, STAIR_WIDTH), stepMat);
      step.position.set(-STAIR_RUN / 2 + stepRun * (i + 0.5), h / 2, 0);
      step.userData = { staircaseId: s.id, destFloor };
      stairs.add(step);
    }

    // Signage faces the approach (local -x) and states the destination Floor number (Req 7.4).
    const tex = makeSignTexture(`FLOOR ${destFloor + 1}`, goesUp ? 'UP TO' : 'DOWN TO');
    const sign = new THREE.Mesh(
      cached(cache.geo, 'sign', () => new THREE.PlaneGeometry(1.2, 0.6)),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    sign.position.set(-STAIR_RUN / 2 - 0.02, 2.3, 0);
    sign.rotation.y = -Math.PI / 2;
    sign.userData = { staircaseId: s.id, destFloor, signage: true, text: `FLOOR ${destFloor + 1}` };
    const board = new THREE.Mesh(boxGeometry(cache, 0.04, 0.7, 1.3), plainMaterial(cache, 'signBoard', 0x2a2118));
    board.position.set(-STAIR_RUN / 2 + 0.01, 2.3, 0);
    board.userData = { staircaseId: s.id };
    stairs.add(board, sign);
    group.add(stairs);
  }
}

/**
 * Build the Three.js group for one Floor.
 * group.userData = { levelId, floorIndex, colliders, resources } where colliders follows collision.js.
 */
export function buildFloor(levelDef, floorIndex) {
  const fd = getFloor(levelDef, floorIndex);
  if (!fd) throw new Error(`level ${levelDef.id} has no floor ${floorIndex}`);
  const cache = makeCache();
  const group = new THREE.Group();
  group.name = `floor:${levelDef.id}:${floorIndex}`;

  for (const r of fd.rooms) addRoomSurfaces(group, cache, r);
  addWalls(group, cache, fd);
  addDoors(group, cache, fd);
  addFurniture(group, cache, fd);
  addObjects(group, cache, fd);
  addStaircases(group, cache, levelDef, floorIndex);
  addLights(group, cache, fd);

  group.userData = {
    levelId: levelDef.id,
    floorIndex,
    colliders: buildFloorColliders(levelDef, floorIndex),
    resources: { geometries: cache.geo.size, materials: cache.mat.size },
  };
  return group;
}

/** Free every geometry, material, texture and light in a Floor group and detach it from its parent. */
export function disposeFloor(group) {
  if (!group) return;
  const geos = new Set(), mats = new Set(), lights = [];
  group.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
    if (o.isLight) lights.push(o);
  });
  for (const g of geos) g.dispose();
  for (const m of mats) {
    for (const key of Object.keys(m)) {
      const v = m[key];
      if (v && v.isTexture) v.dispose();
    }
    m.dispose();
  }
  for (const l of lights) { if (l.shadow && l.shadow.map) l.shadow.map.dispose(); if (l.dispose) l.dispose(); }
  group.removeFromParent();
  group.clear();
  if (group.userData) group.userData.disposed = true;
}
