// Anomaly engine: pure, DOM/Three.js-free room-change + Anomaly_Effect scheduler
// (Requirements 13.9, 14.1-14.7). All side effects go through injected callbacks and
// time comes from an injectable clock, so the module is Node-testable.
//
// Options:
//   rooms            RoomDef-like { id, kind, mutable }[]  (kind 'extra' is never changed;
//                    kind 'decoy' is always eligible; others need mutable !== false)
//   now()            clock in milliseconds (default Date.now)
//   isRoomInView(id) true when the room is currently visible to the player
//   isOverlayOpen()  true while Examination_View or Blueprint is open (postpones effects)
//   getCandidates(id) optional -> { props:[{id,x,z}], doors:[{id}], lights:[{id}] }
//   applyChange(change) -> boolean|void ; change = { roomId, type:'prop'|'door'|'light', targetId?, ... }
//                    Changes only alter state (position / open-closed / on-off), never the
//                    Level_Registry connections.
//   triggerEffect({ durationMs, startedAt }) fires a brief Anomaly_Effect
//   rng()            [0,1) random source (default Math.random)
export const AWAY_THRESHOLD_MS = 30000;
export const EFFECT_MIN_MS = 300;
export const EFFECT_MAX_MS = 1500;
export const EFFECT_INTERVAL_MS = 60000;
export const ENTRY_GRACE_MS = 1000;

export function isRoomChangeable(room) {
  if (!room || room.kind === 'extra') return false;
  if (room.kind === 'decoy') return true;
  return room.mutable !== false;
}

export function createAnomalyEngine(opts = {}) {
  const rooms = new Map((opts.rooms || []).map((r) => [r.id, r]));
  const now = opts.now || (() => Date.now());
  const isRoomInView = opts.isRoomInView || (() => false);
  const isOverlayOpen = opts.isOverlayOpen || (() => false);
  const getCandidates = opts.getCandidates || (() => null);
  const applyChange = opts.applyChange || (() => true);
  const triggerEffect = opts.triggerEffect || (() => {});
  const rng = opts.rng || Math.random;

  const leftAt = new Map();      // roomId -> time the player left it
  const changedSince = new Set(); // rooms already changed during the current absence
  let currentRoomId = null;
  let enteredAt = -Infinity;
  let lastEffectAt = null;
  let nextEffectAt = now() + EFFECT_INTERVAL_MS;
  let effectEndsAt = 0;

  function enterRoom(roomId) {
    const t = now();
    if (currentRoomId === roomId) return;
    if (currentRoomId !== null) {
      leftAt.set(currentRoomId, t);
      changedSince.delete(currentRoomId);
    }
    currentRoomId = roomId;
    leftAt.delete(roomId);
    changedSince.delete(roomId);
    enteredAt = t;
  }

  function pickChange(roomId) {
    const c = getCandidates(roomId) || {};
    const kinds = [];
    if (c.props && c.props.length) kinds.push('prop');
    if (c.doors && c.doors.length) kinds.push('door');
    if (c.lights && c.lights.length) kinds.push('light');
    if (!kinds.length) return null;
    const type = kinds[Math.floor(rng() * kinds.length) % kinds.length];
    const list = type === 'prop' ? c.props : type === 'door' ? c.doors : c.lights;
    const target = list[Math.floor(rng() * list.length) % list.length];
    const change = { roomId, type, targetId: target.id };
    if (type === 'prop') {
      // small shift that is visible but keeps the prop inside the room
      const a = rng() * Math.PI * 2;
      change.dx = Math.cos(a) * 0.5;
      change.dz = Math.sin(a) * 0.5;
    }
    return change;
  }

  // Apply at most one change per eligible room per absence, only while out of view.
  function updateRooms(t) {
    const applied = [];
    for (const [id, room] of rooms) {
      if (id === currentRoomId || !isRoomChangeable(room)) continue;
      if (changedSince.has(id) || !leftAt.has(id)) continue;
      if (t - leftAt.get(id) < AWAY_THRESHOLD_MS) continue;
      if (isRoomInView(id)) continue;
      const change = pickChange(id);
      if (!change) continue;
      if (applyChange(change) === false) continue;
      changedSince.add(id);
      applied.push(change);
    }
    return applied;
  }

  function effectAllowed(t) {
    if (isOverlayOpen()) return false;                 // 14.7
    if (t - enteredAt < ENTRY_GRACE_MS) return false;  // 13.9
    if (t < effectEndsAt) return false;
    if (lastEffectAt !== null && t - lastEffectAt < EFFECT_INTERVAL_MS) return false; // 14.3
    return true;
  }

  function updateEffects(t) {
    if (t < nextEffectAt || !effectAllowed(t)) return null; // stays due while postponed
    const durationMs = EFFECT_MIN_MS + rng() * (EFFECT_MAX_MS - EFFECT_MIN_MS);
    lastEffectAt = t;
    effectEndsAt = t + durationMs;
    nextEffectAt = t + EFFECT_INTERVAL_MS;
    const effect = { durationMs, startedAt: t };
    triggerEffect(effect);
    return effect;
  }

  // Call once per frame (or on a low-frequency timer).
  function update() {
    const t = now();
    return { changes: updateRooms(t), effect: updateEffects(t) };
  }

  return { enterRoom, update, get currentRoomId() { return currentRoomId; } };
}
