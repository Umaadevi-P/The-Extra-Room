// Environmental polish (Req 13.6, 13.7, 13.8): dust particles in lit areas near windows and lights,
// animated curtains in rooms that define `curtains`, and per-Level floor texture refinements.
// The top half is pure (no THREE, no DOM) so it can be tested in Node. createEffects takes the THREE
// namespace by injection (renderer.THREE), like lighting.js. All objects are added to the Floor group,
// so buildingGeometry.disposeFloor also frees them; dispose() here frees them without the group.

import { THEMES, PALETTES } from '../data/themes.js';

/* ---------- constants ---------- */

export const DUST_PER_EMITTER = { high: 22, low: 8 };
export const DUST_MAX_TOTAL = { high: 520, low: 140 };
export const DUST_MAX_EMITTERS = 40;
export const DUST_RADIUS = 1.1;               // half-width of the box a particle drifts inside
export const DUST_HEIGHT = 2.2;               // vertical extent of that box
export const DUST_SIZE = 0.045;
export const WINDOW_WIDTH = 1.6;
export const WINDOW_HEIGHT = 1.4;
export const WINDOW_SILL = 0.9;
export const CURTAIN_WIDTH = 0.7;
export const CURTAIN_HEIGHT = 1.9;
export const CURTAIN_INSET = 0.16;            // metres in front of the wall centre line (wall is 0.2 thick)
export const PANE_INSET = 0.11;
export const CURTAIN_SEGMENTS = { high: [8, 12], low: [3, 4] };
export const CURTAIN_SWAY = 0.09;             // metres of maximum billow

/** Per-Level refinement of floor surfaces and dust colour (Req 13.8). Index = levelId - 1. */
export const LEVEL_REFINEMENTS = [
  { name: 'amber',  grime: '#3b2410', stain: '#6a4a24', dust: '#ffe2b0', alpha: 0.22, specks: 220, stains: 5 },
  { name: 'cyan',   grime: '#0e2f38', stain: '#2f7a86', dust: '#cffaff', alpha: 0.24, specks: 160, stains: 9 },
  { name: 'moss',   grime: '#1d3320', stain: '#5f8a45', dust: '#e8ffcc', alpha: 0.26, specks: 260, stains: 7 },
  { name: 'rose',   grime: '#2e0f1c', stain: '#8c2b49', dust: '#ffd2d8', alpha: 0.26, specks: 180, stains: 8 },
  { name: 'bleach', grime: '#6b7d88', stain: '#aebfd0', dust: '#ffffff', alpha: 0.16, specks: 90,  stains: 4 },
];

export function refinementFor(levelId) {
  const n = LEVEL_REFINEMENTS.length;
  const i = Number.isInteger(levelId) ? ((levelId - 1) % n + n) % n : 0;
  return LEVEL_REFINEMENTS[i];
}

/* ---------- small helpers ---------- */

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const qualityKey = (q) => (q === 'low' ? 'low' : 'high');

/* ---------- windows and curtains (pure) ---------- */

/** True when a room should get a window (and curtains, if it defines them). */
export function roomHasWindow(room) {
  return !!room && !room.corridor && (room.curtains === true || room.windows === true);
}

/**
 * Window on the room's outer wall (the one facing away from the hall), or null.
 * Returns { roomId, x, y, z, nx, nz, width, height } where (x,z) is the wall centre line point,
 * (nx,nz) the unit normal pointing into the room and y the window centre height.
 */
export function windowForRoom(room, hall) {
  if (!roomHasWindow(room) || !hall || !hall.bounds) return null;
  const b = room.bounds, h = hall.bounds, eps = 1e-6;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const base = { roomId: room.id, width: WINDOW_WIDTH, height: WINDOW_HEIGHT, y: WINDOW_SILL + WINDOW_HEIGHT / 2 };
  if (b.z1 <= h.z0 + eps) return { ...base, x: cx, z: b.z0, nx: 0, nz: 1 };
  if (b.z0 >= h.z1 - eps) return { ...base, x: cx, z: b.z1, nx: 0, nz: -1 };
  return null;
}

/** Every window on a Floor, one per room that defines windows or curtains. */
export function windowsForFloor(floorDef) {
  const rooms = (floorDef && floorDef.rooms) || [];
  const hall = rooms.find((r) => r.corridor);
  return rooms.map((r) => windowForRoom(r, hall)).filter(Boolean);
}

/** Rooms of a Floor that define curtains and have somewhere to hang them. */
export function curtainedRooms(floorDef) {
  const rooms = (floorDef && floorDef.rooms) || [];
  const hall = rooms.find((r) => r.corridor);
  return rooms.filter((r) => r.curtains === true && windowForRoom(r, hall));
}

/**
 * Horizontal billow of a curtain point. u in 0..1 across (0 = pinned edge), v in 0..1 down (0 = rail).
 * Zero at the rail (v = 0) and the pinned edge, growing towards the free hem; bounded by CURTAIN_SWAY.
 */
export function curtainOffset(u, v, t, phase = 0) {
  const amp = CURTAIN_SWAY * v * v * (0.35 + 0.65 * u);
  const wave = 0.6 * Math.sin(t * 1.3 + phase + v * 2.4 + u * 1.7) + 0.4 * Math.sin(t * 0.55 + phase * 1.7 + v * 1.1);
  return amp * wave;
}

/* ---------- dust (pure) ---------- */

/** Particles per emitter and total, clamped by quality and emitter cap. */
export function dustBudget(quality, emitterCount) {
  const q = qualityKey(quality);
  const emitters = Math.max(0, Math.min(emitterCount | 0, DUST_MAX_EMITTERS));
  const per = Math.min(DUST_PER_EMITTER[q], Math.floor(DUST_MAX_TOTAL[q] / Math.max(1, emitters)));
  return { emitters, perEmitter: emitters ? per : 0, total: emitters * (emitters ? per : 0) };
}

/** Dust emitter centres: a point 0.7 m inside each window and the position of each light. */
export function dustEmitters(windows, lightPositions) {
  const out = [];
  for (const w of windows) out.push({ kind: 'window', roomId: w.roomId, x: w.x + w.nx * 0.7, y: 1.3, z: w.z + w.nz * 0.7 });
  for (const p of lightPositions) out.push({ kind: 'light', roomId: p.roomId, x: p.x, y: Math.min(p.y, 2.4) - 0.5, z: p.z });
  return out.slice(0, DUST_MAX_EMITTERS);
}

/** Seed particle positions and phases around emitters. Returns { positions, home, phase } typed arrays. */
export function seedDust(emitters, perEmitter, seed) {
  const n = emitters.length * perEmitter;
  const positions = new Float32Array(n * 3), home = new Float32Array(n * 3), phase = new Float32Array(n);
  const rand = makeRng(seed);
  let k = 0;
  for (const e of emitters) {
    for (let i = 0; i < perEmitter; i++, k++) {
      const x = e.x + (rand() * 2 - 1) * DUST_RADIUS;
      const y = Math.max(0.2, e.y + (rand() - 0.5) * DUST_HEIGHT);
      const z = e.z + (rand() * 2 - 1) * DUST_RADIUS;
      home[k * 3] = x; home[k * 3 + 1] = y; home[k * 3 + 2] = z;
      positions[k * 3] = x; positions[k * 3 + 1] = y; positions[k * 3 + 2] = z;
      phase[k] = rand() * Math.PI * 2;
    }
  }
  return { positions, home, phase };
}

/**
 * Drift every particle on a slow lissajous around its home point (stateless in t, so it never leaves
 * a DUST_RADIUS-wide box around home). Writes into `positions` and returns it.
 */
export function advanceDust(positions, home, phase, t) {
  const n = phase.length;
  for (let i = 0; i < n; i++) {
    const p = phase[i], j = i * 3;
    positions[j] = home[j] + 0.18 * Math.sin(t * 0.21 + p) + 0.08 * Math.sin(t * 0.53 + p * 2.1);
    positions[j + 1] = home[j + 1] + 0.14 * Math.sin(t * 0.17 + p * 1.3);
    positions[j + 2] = home[j + 2] + 0.18 * Math.cos(t * 0.19 + p * 0.7) + 0.08 * Math.sin(t * 0.47 + p);
  }
  return positions;
}

/* ---------- three.js controller ---------- */

/**
 * createEffects({ THREE, quality, seed })
 *   attachFloor(group, floorDef, { levelId })  adds dust, window panes, curtains and floor refinement to a built Floor
 *   update(dt)                                  animates dust and curtains
 *   setQuality('low'|'high')                    rebuilds the current Floor's effects at the new detail
 *   dispose()                                   removes and frees everything this controller created
 */
export function createEffects({ THREE, quality = 'high', seed = 1 } = {}) {
  let q = qualityKey(quality);
  let time = 0;
  let current = null;     // { group, floorDef, opts, objects: Object3D[], disposables: [], dust, curtains }

  function softDotTexture() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }

  function grimeTexture(ref, rand) {
    if (typeof document === 'undefined') return null;
    const S = 128, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    for (let i = 0; i < ref.stains; i++) {
      const x = rand() * S, y = rand() * S, r = 10 + rand() * 24;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, ref.stain + '99');
      grad.addColorStop(1, ref.stain + '00');
      g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.fillStyle = ref.grime;
    for (let i = 0; i < ref.specks; i++) {
      g.globalAlpha = 0.15 + rand() * 0.5;
      g.fillRect(rand() * S, rand() * S, 1 + rand() * 1.5, 1 + rand() * 1.5);
    }
    g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  function track(entry, obj, ...disposables) {
    entry.objects.push(obj);
    for (const d of disposables) if (d) entry.disposables.push(d);
    entry.group.add(obj);
    return obj;
  }

  function lightPositions(group) {
    const out = [];
    group.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    group.traverse((o) => {
      if (o.isLight && o.userData && o.userData.lightPlaceholder) {
        o.getWorldPosition(v);
        group.worldToLocal(v);
        out.push({ roomId: o.userData.roomId, x: v.x, y: v.y, z: v.z });
      }
    });
    return out;
  }

  function buildRefinement(entry, ref) {
    const tex = grimeTexture(ref, makeRng(hashString(`grime:${seed}:${ref.name}`)));
    if (!tex) return;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: ref.alpha * 3, depthWrite: false, toneMapped: false });
    const geo = new THREE.PlaneGeometry(1, 1);
    for (const r of entry.floorDef.rooms) {
      const b = r.bounds;
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.scale.set(b.x1 - b.x0, b.z1 - b.z0, 1);
      m.position.set((b.x0 + b.x1) / 2, 0.006, (b.z0 + b.z1) / 2);
      m.renderOrder = 0;
      m.userData = { effect: 'refinement', roomId: r.id };
      track(entry, m);
    }
    entry.disposables.push(geo, mat, tex);
  }

  function buildWindowsAndCurtains(entry, palette) {
    const rooms = new Map(entry.floorDef.rooms.map((r) => [r.id, r]));
    const sky = (palette && palette.sky) || ['#f6a35a', '#d9627a', '#3a2a5e'];
    const paneMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(sky[0]), toneMapped: false, side: THREE.DoubleSide });
    const paneGeo = new THREE.PlaneGeometry(WINDOW_WIDTH, WINDOW_HEIGHT);
    entry.disposables.push(paneGeo, paneMat);
    const [sx, sy] = CURTAIN_SEGMENTS[q];
    const curtainGeo = new THREE.PlaneGeometry(CURTAIN_WIDTH, CURTAIN_HEIGHT, sx, sy);
    entry.disposables.push(curtainGeo);
    const base = Float32Array.from(curtainGeo.attributes.position.array);
    entry.curtainBase = base;
    entry.curtainGeo = curtainGeo;
    entry.curtainUV = [];
    const pos = curtainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      entry.curtainUV.push([(base[i * 3] + CURTAIN_WIDTH / 2) / CURTAIN_WIDTH, (CURTAIN_HEIGHT / 2 - base[i * 3 + 1]) / CURTAIN_HEIGHT]);
    }
    const curtainMats = new Map();
    for (const w of windowsForFloor(entry.floorDef)) {
      const room = rooms.get(w.roomId);
      const yaw = w.nz < 0 ? Math.PI : 0;
      const pane = new THREE.Mesh(paneGeo, paneMat);
      pane.position.set(w.x + w.nx * PANE_INSET, w.y, w.z + w.nz * PANE_INSET);
      pane.rotation.y = yaw;
      pane.userData = { effect: 'window', roomId: w.roomId };
      track(entry, pane);
      if (room.curtains !== true) continue;
      let mat = curtainMats.get(room.theme);
      if (!mat) {
        const t = THEMES[room.theme];
        const colour = (t && t.wall.wain) || '#9b3f4a';
        mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(colour), roughness: 0.95, side: THREE.DoubleSide });
        curtainMats.set(room.theme, mat);
        entry.disposables.push(mat);
      }
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(curtainGeo, mat);
        // Panels hang either side of the pane, mirrored so the pinned edge (u = 0) is the outer edge.
        const lateral = side * (WINDOW_WIDTH / 2 + CURTAIN_WIDTH / 2 - 0.15);
        m.position.set(w.x + lateral * (w.nz !== 0 ? 1 : 0) + w.nx * CURTAIN_INSET, WINDOW_SILL + WINDOW_HEIGHT - CURTAIN_HEIGHT / 2 + 0.4, w.z + lateral * (w.nx !== 0 ? 1 : 0) + w.nz * CURTAIN_INSET);
        m.rotation.y = yaw;
        m.scale.x = -side;
        m.userData = { effect: 'curtain', roomId: w.roomId };
        track(entry, m);
        entry.curtains++;
      }
    }
  }

  function buildDust(entry, ref) {
    const dot = softDotTexture();
    const emitters = dustEmitters(windowsForFloor(entry.floorDef), lightPositions(entry.group));
    const { perEmitter } = dustBudget(q, emitters.length);
    if (!perEmitter) return;
    const data = seedDust(emitters, perEmitter, hashString(`dust:${seed}:${entry.floorDef.floorIndex}`));
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(data.positions, 3);
    if (attr.setUsage && THREE.DynamicDrawUsage) attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color(ref.dust), size: DUST_SIZE, sizeAttenuation: true, map: dot || null,
      transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.userData = { effect: 'dust' };
    track(entry, pts);
    entry.disposables.push(geo, mat, dot);
    entry.dust = { attr, data };
  }

  function build(group, floorDef, opts) {
    const entry = { group, floorDef, opts, objects: [], disposables: [], dust: null, curtains: 0 };
    const ref = refinementFor(opts.levelId);
    if (!opts.palette && Number.isInteger(opts.levelId)) opts = { ...opts, palette: PALETTES[(opts.levelId - 1) % PALETTES.length] };
    buildRefinement(entry, ref);
    buildWindowsAndCurtains(entry, opts.palette);
    buildDust(entry, ref);
    return entry;
  }

  function teardown() {
    if (!current) return;
    for (const o of current.objects) o.removeFromParent();
    const seen = new Set();
    for (const d of current.disposables) if (d && !seen.has(d)) { seen.add(d); if (d.dispose) d.dispose(); }
    current = null;
  }

  return {
    attachFloor(group, floorDef, opts = {}) {
      teardown();
      current = build(group, floorDef, opts);
      return { dust: current.dust ? current.dust.data.phase.length : 0, curtains: current.curtains, objects: current.objects.length };
    },

    update(dt) {
      if (!current || !(dt > 0)) return;
      time += dt;
      if (current.dust) {
        const { attr, data } = current.dust;
        advanceDust(data.positions, data.home, data.phase, time);
        attr.needsUpdate = true;
      }
      if (current.curtains) {
        const pos = current.curtainGeo.attributes.position, base = current.curtainBase;
        for (let i = 0; i < pos.count; i++) {
          const [u, v] = current.curtainUV[i];
          pos.setZ(i, base[i * 3 + 2] + curtainOffset(u, v, time, 0));
        }
        pos.needsUpdate = true;
      }
    },

    setQuality(next) {
      const nq = qualityKey(next);
      if (nq === q) return;
      q = nq;
      if (current) {
        const { group, floorDef, opts } = current;
        teardown();
        current = build(group, floorDef, opts);
      }
    },

    quality: () => q,
    stats: () => (current ? { dust: current.dust ? current.dust.data.phase.length : 0, curtains: current.curtains, objects: current.objects.length } : { dust: 0, curtains: 0, objects: 0 }),
    dispose() { teardown(); },
  };
}
