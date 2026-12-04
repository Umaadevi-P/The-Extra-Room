// First-person controls: pointer lock, mouse look, WASD movement, head bob.
// The pure helpers (computeVelocity, stepVelocity, headBobOffset, clampPitch,
// clampSensitivity) have no Three.js or DOM imports and run under Node.
// DOM access happens only inside createFirstPersonControls().

export const WALK_SPEED = 1.6;                 // m/s (Req 2.4)
export const RUN_SPEED = 3.2;                  // m/s (Req 2.4)
export const STOP_TIME = 0.15;                 // s, max time to stop (Req 2.5)
export const MAX_PITCH_DEG = 85;               // Req 2.2
export const MAX_PITCH = (MAX_PITCH_DEG * Math.PI) / 180;
export const SENSITIVITY_MIN = 0.2;            // Req 2.8
export const SENSITIVITY_MAX = 3;
export const BASE_RADIANS_PER_PIXEL = 0.0022;
export const HEAD_BOB_MAX = 0.02;              // metres, amplitude cap (Req 2.9)
export const HEAD_BOB_AMPLITUDE = 0.015;
export const STRIDE_LENGTH = 1.4;              // metres per full bob cycle
export const PAUSE_EVENT = 'pause';

export function clampPitch(pitch) {
  if (!isFinite(pitch)) return 0;
  return Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));
}

export function clampSensitivity(s) {
  if (!isFinite(s)) return 1;
  return Math.max(SENSITIVITY_MIN, Math.min(SENSITIVITY_MAX, s));
}

const KEY_ALIASES = {
  forward: ['KeyW', 'w', 'W', 'forward'],
  back: ['KeyS', 's', 'S', 'back'],
  left: ['KeyA', 'a', 'A', 'left'],
  right: ['KeyD', 'd', 'D', 'right']
};

function isHeld(held, names) {
  if (!held) return false;
  if (typeof held.has === 'function') return names.some((n) => held.has(n));
  if (Array.isArray(held)) return names.some((n) => held.includes(n));
  return names.some((n) => !!held[n]);
}

// heldKeys: Set / array of key codes ('KeyW' or 'w') or an object map.
// heading: yaw in radians; 0 faces -Z (Three.js convention), positive turns left.
// Returns the world-space velocity {x, z} in m/s. Opposite keys cancel, and
// the magnitude never exceeds the walk (or run) speed.
export function computeVelocity(heldKeys, heading, running) {
  const f = (isHeld(heldKeys, KEY_ALIASES.forward) ? 1 : 0) - (isHeld(heldKeys, KEY_ALIASES.back) ? 1 : 0);
  const r = (isHeld(heldKeys, KEY_ALIASES.right) ? 1 : 0) - (isHeld(heldKeys, KEY_ALIASES.left) ? 1 : 0);
  if (f === 0 && r === 0) return { x: 0, z: 0 };
  const h = isFinite(heading) ? heading : 0;
  const len = Math.hypot(f, r);              // 1 for single axis, sqrt(2) diagonal
  const speed = running ? RUN_SPEED : WALK_SPEED;
  const lf = f / len, lr = r / len;
  const sin = Math.sin(h), cos = Math.cos(h);
  // forward = (-sin, -cos), right = (cos, -sin)
  let x = (-sin * lf + cos * lr) * speed;
  let z = (-cos * lf - sin * lr) * speed;
  // Guard against floating-point overshoot of the cap.
  const m = Math.hypot(x, z);
  if (m > speed) { x *= speed / m; z *= speed / m; }
  return { x, z };
}

// Moves `current` toward `target` by at most RUN_SPEED / STOP_TIME * dt, so any
// velocity (up to run speed) reaches zero within STOP_TIME seconds.
export function stepVelocity(current, target, dt) {
  if (!(dt > 0)) return { x: current.x, z: current.z };
  const maxDelta = (RUN_SPEED / STOP_TIME) * dt;
  const dx = target.x - current.x, dz = target.z - current.z;
  const d = Math.hypot(dx, dz);
  if (d <= maxDelta) return { x: target.x, z: target.z };
  return { x: current.x + (dx / d) * maxDelta, z: current.z + (dz / d) * maxDelta };
}

// Vertical camera offset in metres; |result| <= HEAD_BOB_MAX. `phase` is in radians.
export function headBobOffset(phase, speed, enabled = true) {
  if (!enabled || !(speed > 0)) return 0;
  const scale = Math.min(1, speed / WALK_SPEED);
  return Math.sin(phase) * HEAD_BOB_AMPLITUDE * scale;
}

/* ---------- Controller (browser only) ---------- */

// renderer: object from createRenderer() ({ camera, canvas, onFrame }), or any
// object with { camera, canvas }. Collision is optional: pass `resolveMove(pos, delta)`
// returning the resolved {x, z} position (task 1.4 supplies it).
export function createFirstPersonControls({ camera, canvas, onFrame, eyeHeight = 1.65, resolveMove = null } = {}) {
  const events = new EventTarget();
  const held = new Set();
  const velocity = { x: 0, z: 0 };
  const state = {
    yaw: 0, pitch: 0, sensitivity: 1, headBob: true,
    running: false, paused: false, enabled: true, bobPhase: 0, locked: false
  };
  const base = { x: camera.position.x, z: camera.position.z };

  function applyRotation() {
    camera.rotation.order = 'YXZ';
    camera.rotation.set(state.pitch, state.yaw, 0);
  }

  function setPaused(p) {
    state.paused = !!p;
    if (state.paused) { held.clear(); }
  }

  function onClick() {
    if (!state.enabled || state.paused) return;
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ }
    }
  }

  function onMouseMove(e) {
    if (document.pointerLockElement !== canvas || state.paused || !state.enabled) return;
    const k = BASE_RADIANS_PER_PIXEL * state.sensitivity;
    state.yaw -= (e.movementX || 0) * k;
    state.pitch = clampPitch(state.pitch - (e.movementY || 0) * k);
    applyRotation();
  }

  function onLockChange() {
    state.locked = document.pointerLockElement === canvas;
    // Lock lost by any means other than our own pause (e.g. browser Escape): pause.
    if (!state.locked && !state.paused && state.enabled) pause();
  }

  function pause() {
    if (state.paused) return;
    setPaused(true);
    if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
    events.dispatchEvent(new CustomEvent(PAUSE_EVENT));
  }

  function onKeyDown(e) {
    if (e.code === 'Escape') {
      if (state.enabled && !state.paused) pause();
      return;
    }
    if (state.paused || !state.enabled) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') state.running = true;
    else held.add(e.code);
  }

  function onKeyUp(e) {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') state.running = false;
    else held.delete(e.code);
  }

  function onBlur() { held.clear(); state.running = false; }

  function update(dt) {
    if (!(dt > 0)) return;
    const active = state.enabled && !state.paused;
    const target = active ? computeVelocity(held, state.yaw, state.running) : { x: 0, z: 0 };
    const v = stepVelocity(velocity, target, dt);
    velocity.x = v.x; velocity.z = v.z;
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed > 0) {
      const dx = velocity.x * dt, dz = velocity.z * dt;
      if (resolveMove) {
        const p = resolveMove({ x: camera.position.x, z: camera.position.z }, { x: dx, z: dz });
        camera.position.x = p.x; camera.position.z = p.z;
      } else {
        camera.position.x += dx; camera.position.z += dz;
      }
      state.bobPhase += (speed * dt / STRIDE_LENGTH) * Math.PI * 2;
    } else {
      state.bobPhase = 0;
    }
    camera.position.y = eyeHeight + headBobOffset(state.bobPhase, speed, state.headBob);
  }

  canvas.addEventListener('click', onClick);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onLockChange);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  const offFrame = onFrame ? onFrame((dt) => update(dt)) : null;
  applyRotation();

  return {
    events, state, update,
    setSensitivity(s) { state.sensitivity = clampSensitivity(s); },
    getSensitivity: () => state.sensitivity,
    setHeadBob(on) { state.headBob = !!on; if (!on) camera.position.y = eyeHeight; },
    setEnabled(on) { state.enabled = !!on; if (!on) held.clear(); },
    setPaused,
    resume() { setPaused(false); onClick(); },   // call from a user gesture to re-lock
    pause,
    getVelocity: () => ({ x: velocity.x, z: velocity.z }),
    setHeading(yaw, pitch = 0) { state.yaw = yaw; state.pitch = clampPitch(pitch); applyRotation(); },
    dispose() {
      canvas.removeEventListener('click', onClick);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      if (offFrame) offFrame();
    }
  };
}
