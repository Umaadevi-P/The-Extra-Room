// Lighting_System (Req 13.1-13.5, 19.2).
// The top half of this file is pure (no THREE, no DOM) so tools/lighting.test.mjs can run it in Node.
// The bottom half, createLightingSystem, takes the THREE namespace by injection (renderer.THREE) and
// adjusts the placeholder PointLights that buildingGeometry.addLights adds to every Floor group
// (light.userData = { roomId, lightPlaceholder: true }). It does not import three itself.

/* ---------- constants ---------- */

export const WARM_KELVIN = 2800;              // ordinary rooms (Req 13.1)
export const COLD_KELVIN = 6800;              // institutional corridors (Req 13.1)
export const MIN_KELVIN = 1500;
export const MAX_KELVIN = 12000;
export const MAX_FLICKER_FRACTION = 0.25;     // strictly fewer than 25 % of lights flicker (Req 13.5)
export const MIN_FLICKER_INTERVAL = 4;        // seconds between flickers of one light (Req 13.5)
export const MAX_FLICKER_INTERVAL = 12;
export const FLICKER_DURATION = 0.35;         // seconds a flicker burst lasts
export const FLICKER_MIN_FACTOR = 0.45;       // a flickering light never drops below this share of its intensity
export const AMBIENT_INTENSITY = 0.85;        // hemisphere fill so rooms read without a flashlight (Req 13.3)
export const MIN_AVERAGE_LUMINANCE = 0.25;    // 0..1 target floor for the mean scene luminance (Req 13.3)
export const LIGHT_INTENSITY = 12;
export const SHADOW_MAP_SIZE = 512;
export const JUNCTION_STRIP_WIDTH = 0.7;      // metres of baked darkening along each wall base
export const JUNCTION_STRIP_ALPHA = 0.5;

// Corridor themes that read as boarding-house halls rather than institutional ones.
const DOMESTIC_HALL_THEMES = new Set(['hall1', 'hall3']);

/* ---------- colour temperature (Req 13.1, 13.4) ---------- */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Override Kelvin defined on a RoomDef (`colourTemperature` or `colorTemperature`), or null. */
export function roomTemperatureOverride(room) {
  const v = room && (room.colourTemperature ?? room.colorTemperature);
  return typeof v === 'number' && isFinite(v) ? clamp(v, MIN_KELVIN, MAX_KELVIN) : null;
}

/** True for corridors that should light cold. `room.institutional` wins when set. */
export function isInstitutionalCorridor(room) {
  if (!room || !room.corridor) return false;
  if (typeof room.institutional === 'boolean') return room.institutional;
  return !DOMESTIC_HALL_THEMES.has(room.theme);
}

/** Colour temperature in Kelvin for a room: override, else cold for institutional corridors, else warm. */
export function colourTemperatureFor(room) {
  const o = roomTemperatureOverride(room);
  if (o !== null) return o;
  return isInstitutionalCorridor(room) ? COLD_KELVIN : WARM_KELVIN;
}

/** Kelvin to linear-ish sRGB triple in 0..1 (Tanner Helland approximation). */
export function kelvinToRgb(kelvin) {
  const t = clamp(kelvin, 1000, 40000) / 100;
  let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); }
  if (t >= 66) b = 255;
  else if (t <= 19) b = 0;
  else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255];
}

/** Parse '#rrggbb' to [r,g,b] 0..1; null if invalid. */
export function parseHex(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

/**
 * Light colour for a room: its theme glow tinted by the room's colour temperature. A per-room override
 * is applied strongly (0.85) so it is clearly visible; the default tint is subtle (0.35) so Level palettes survive.
 */
export function lightColourFor(room, themeHex) {
  const tint = kelvinToRgb(colourTemperatureFor(room));
  const base = parseHex(themeHex) || kelvinToRgb(WARM_KELVIN);
  const k = roomTemperatureOverride(room) !== null ? 0.85 : 0.35;
  return base.map((c, i) => c * (1 - k) + tint[i] * k);
}

/* ---------- readability (Req 13.3) ---------- */

export const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Pure estimate of mean scene luminance 0..1 given the ambient fill and the average light colour.
 * Used to assert the configured ambient level keeps rooms readable even with every flicker at its dimmest.
 */
export function estimateAverageLuminance({ ambient = AMBIENT_INTENSITY, lightColour = [1, 0.85, 0.65], lightShare = 0.5, dim = FLICKER_MIN_FACTOR } = {}) {
  const fill = Math.min(1, ambient * 0.5);
  const lamps = Math.min(1, luminance(lightColour) * lightShare * dim);
  return Math.min(1, fill + lamps * (1 - fill));
}

/* ---------- flicker selection and timing (Req 13.5) ---------- */

/** Most lights that may flicker among n: strictly less than 25 %. */
export function maxFlickerCount(n) {
  if (!(n > 0)) return 0;
  return Math.max(0, Math.ceil(n * MAX_FLICKER_FRACTION) - 1);
}

/** Small deterministic PRNG (mulberry32). */
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * Choose which lights flicker. `ids` is every light id in the Level (or Floor), `want` the desired count.
 * The result is deterministic for a seed, unique, and always strictly fewer than 25 % of `ids`.
 */
export function selectFlickerLights(ids, seed = 1, want = Infinity) {
  const unique = [...new Set(ids)];
  const count = Math.min(maxFlickerCount(unique.length), Math.max(0, Math.floor(want)));
  const rng = makeRng(seed);
  const pool = unique.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, count);
}

/** Seconds from the end of one flicker to the start of the next, always >= MIN_FLICKER_INTERVAL. */
export function nextFlickerGap(rand) {
  const r = clamp(Number.isFinite(rand) ? rand : 0, 0, 1);
  return MIN_FLICKER_INTERVAL + r * (MAX_FLICKER_INTERVAL - MIN_FLICKER_INTERVAL);
}

/** Initial flicker state; the first burst begins after at least MIN_FLICKER_INTERVAL. */
export function createFlickerState(now, rand) {
  const start = now + nextFlickerGap(rand);
  return { start, end: start + FLICKER_DURATION };
}

/**
 * Pure intensity factor (FLICKER_MIN_FACTOR..1) at time `now`. Mutates `state` to schedule the next burst
 * once the current one ends, so successive burst starts are always >= MIN_FLICKER_INTERVAL apart.
 */
export function flickerFactor(state, now, rand) {
  if (now >= state.end) {
    const start = state.end + nextFlickerGap(typeof rand === 'function' ? rand() : rand);
    state.start = Math.max(start, now);
    state.end = state.start + FLICKER_DURATION;
  }
  if (now < state.start) return 1;
  const u = (now - state.start) / FLICKER_DURATION;            // 0..1 through the burst
  const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 7);          // a few quick dips
  return FLICKER_MIN_FACTOR + (1 - FLICKER_MIN_FACTOR) * wave;
}

/* ---------- three.js controller ---------- */

/**
 * createLightingSystem({ THREE, quality, seed })
 *   attachFloor(floorGroup, floorDef)  prepares a freshly built Floor (call after buildFloor)
 *   update(dt)                         advances flicker
 *   setQuality('low'|'high')           low disables shadows (Req 19.2)
 *   setRoomTemperature(roomId, kelvin) runtime override (null clears)
 *   detachFloor()                      forget the current Floor (disposeFloor frees the objects)
 */
export function createLightingSystem({ THREE, quality = 'high', seed = 1 } = {}) {
  let low = quality === 'low';
  let time = 0;
  let floor = null;       // { group, rooms, lights: [{light, room, base, baseColour, flicker}], strips: [], meshes: [] }
  let ambient = null;
  const roomOverride = new Map();

  function roomOf(def) { const o = roomOverride.get(def.id); return o == null ? def : { ...def, colourTemperature: o }; }

  function shadowsOn() { return !low; }

  function applyShadowState() {
    if (!floor) return;
    const on = shadowsOn();
    for (const m of floor.meshes) { m.castShadow = on; m.receiveShadow = on; }
    for (const e of floor.lights) {
      e.light.castShadow = on && e.main;
      if (e.light.castShadow) {
        e.light.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
        e.light.shadow.bias = -0.002;
        e.light.shadow.camera.near = 0.2;
        e.light.shadow.camera.far = 16;
      } else if (e.light.shadow && e.light.shadow.map) {
        e.light.shadow.map.dispose();
        e.light.shadow.map = null;
      }
    }
    // Shadow state is compiled into materials; force a rebuild after a toggle.
    for (const m of floor.materials) m.needsUpdate = true;
  }

  function applyColours() {
    if (!floor) return;
    for (const e of floor.lights) {
      const def = floor.roomDefs.get(e.light.userData.roomId);
      if (!def) continue;
      const [r, g, b] = lightColourFor(roomOf(def), e.themeHex);
      e.light.color.setRGB(r, g, b);
      if (e.bulb && e.bulb.material && e.bulb.material.color) {
        if (!e.bulbOwned) { e.bulb.material = e.bulb.material.clone(); e.bulbOwned = true; }
        e.bulb.material.color.setRGB(r, g, b);
      }
    }
  }

  function junctionTexture() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 4; c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 64);        // top = at the wall, bottom = open floor
    grad.addColorStop(0, `rgba(0,0,0,${JUNCTION_STRIP_ALPHA})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 64);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  // Baked ambient-occlusion substitute: soft dark gradients on the floor along every wall base.
  function addJunctionDarkening(group, rooms) {
    const tex = junctionTexture();
    if (!tex) return [];
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    const w = JUNCTION_STRIP_WIDTH;
    const strips = [];
    for (const r of rooms) {
      const b = r.bounds;
      const lenX = b.x1 - b.x0, lenZ = b.z1 - b.z0;
      // In-plane angle rotates the gradient so its dark edge faces the wall; see layout note in the file header.
      const sides = [
        { len: lenX, rot: 0,            x: (b.x0 + b.x1) / 2, z: b.z0 + w / 2 },
        { len: lenX, rot: Math.PI,      x: (b.x0 + b.x1) / 2, z: b.z1 - w / 2 },
        { len: lenZ, rot: Math.PI / 2,  x: b.x0 + w / 2,      z: (b.z0 + b.z1) / 2 },
        { len: lenZ, rot: -Math.PI / 2, x: b.x1 - w / 2,      z: (b.z0 + b.z1) / 2 },
      ];
      for (const s of sides) {
        if (r.corridor && s.len < 1) continue;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(s.len, w), mat);
        m.rotation.set(-Math.PI / 2, 0, s.rot);
        m.position.set(s.x, 0.012, s.z);
        m.renderOrder = 1;
        m.userData = { junctionDarkening: true };
        group.add(m);
        strips.push(m);
      }
    }
    return strips;
  }

  function ensureAmbient(scene) {
    if (ambient || !scene) return;
    ambient = new THREE.HemisphereLight(0xfff1dd, 0x4a4036, AMBIENT_INTENSITY);
    ambient.userData = { lightingAmbient: true };
  }

  return {
    attachFloor(group, floorDef, { seedOffset = 0 } = {}) {
      floor = { group, rooms: floorDef.rooms, roomDefs: new Map(floorDef.rooms.map((r) => [r.id, r])), lights: [], strips: [], meshes: [], materials: new Set() };
      const bulbs = new Map();
      const placeholders = [];
      group.traverse((o) => {
        if (o.isLight && o.userData && o.userData.lightPlaceholder) placeholders.push(o);
        else if (o.isMesh && o.userData && o.userData.lightPlaceholder) bulbs.set(`${o.userData.roomId}@${o.position.x.toFixed(3)}`, o);
        else if (o.isMesh && !(o.userData && (o.userData.junctionDarkening))) floor.meshes.push(o);
      });
      const seen = new Set();
      for (const light of placeholders) {
        const roomId = light.userData.roomId;
        const first = !seen.has(roomId);
        seen.add(roomId);
        light.intensity = LIGHT_INTENSITY;
        floor.lights.push({
          light, main: first, base: light.intensity,
          themeHex: '#' + light.color.getHexString(),
          bulb: bulbs.get(`${roomId}@${light.position.x.toFixed(3)}`) || null,
          flicker: null,
        });
      }
      const ids = floor.lights.map((_, i) => `${floorDef.floorIndex}:${i}`);
      const chosen = new Set(selectFlickerLights(ids, hashString(`${seed}:${floorDef.floorIndex}:${seedOffset}`)));
      const rng = makeRng(hashString(`flk:${seed}:${floorDef.floorIndex}`));
      floor.lights.forEach((e, i) => { if (chosen.has(ids[i])) e.flicker = createFlickerState(time, rng()); });
      floor.rng = rng;
      for (const m of floor.meshes) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat) floor.materials.add(mat);
      floor.strips = addJunctionDarkening(group, floorDef.rooms);
      ensureAmbient(group);
      if (ambient && !ambient.parent) group.add(ambient);
      applyColours();
      applyShadowState();
      return { lights: floor.lights.length, flickering: chosen.size, shadows: shadowsOn() };
    },

    update(dt) {
      if (!floor || !(dt > 0)) return;
      time += dt;
      for (const e of floor.lights) {
        if (!e.flicker) continue;
        e.light.intensity = e.base * flickerFactor(e.flicker, time, floor.rng);
      }
    },

    setQuality(q) { low = q === 'low'; applyShadowState(); },
    shadowsEnabled: shadowsOn,
    setRoomTemperature(roomId, kelvin) {
      if (kelvin == null) roomOverride.delete(roomId); else roomOverride.set(roomId, kelvin);
      applyColours();
    },
    flickeringCount: () => (floor ? floor.lights.filter((e) => e.flicker).length : 0),
    lightCount: () => (floor ? floor.lights.length : 0),
    detachFloor() { floor = null; if (ambient && ambient.parent) ambient.removeFromParent(); },
  };
}
