// Lockdown cinematic (about 8 seconds): the building notices the player, the lights fail, Mother's attention
// sweeps the corridor, and then the building's own reset takes the player out. Nobody is caught.
//
// Three layers, so the logic can be tested without a browser:
//   lockdownScene(t, info)       pure timeline: what is on screen at time t
//   createLockdownController()   pure: advances time, can be skipped, always calls onDone exactly once
//   showLockdown({ parent, ... }) the canvas overlay (needs a DOM); Space, Enter or Escape skips it
export const LOCKDOWN_SECONDS = 8;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ramp = (t, a, b) => clamp01((t - a) / (b - a));

/** One line about what the lockdown cost. */
export function costLine(info = {}) {
  if (info.lostKey) return `Key ${info.lostKey} has been taken back. The Level it opened starts again.`;
  if (info.hintsLost) return 'Your hints are gone. The Level starts again.';
  return 'The Level starts again.';
}

const CAPTIONS = [
  [0.3, 'Three wrong doors. The building has stopped pretending.'],
  [2.4, 'MOTHER: Resident located.'],
  [4.0, 'MOTHER: Floor sealed.'],
  [5.0, 'A hand on your sleeve. "Not that way. Back, quickly." A door that was not there opens.'],
  [6.6, null],     // the cost line, filled in from `info`
];

/**
 * What is on screen at time t.
 * @returns {{ t, light: number, eye: number, sweep: number, lantern: number, fade: number, caption: string, done: boolean }}
 *   light 1..0 how much of the corridor is lit; eye 0..1 how open Mother's eye is; sweep -1..1 where it looks;
 *   lantern 0..1 the helper's light; fade 0..1 to black.
 */
export function lockdownScene(t, info = {}) {
  let caption = '';
  for (const [at, text] of CAPTIONS) if (t >= at) caption = text === null ? costLine(info) : text;
  const fail = ramp(t, 1.0, 3.2);                       // the corridor lights go out
  const flicker = t < 3.2 ? 0.5 + 0.5 * Math.sin(t * 38) * Math.sin(t * 11) : 0;
  const relit = ramp(t, 5.2, 6.6) * 0.5;                 // the helper's lantern brings a little light back
  return {
    t,
    light: clamp01(1 - fail + 0.12 * flicker * (1 - fail) + relit),
    eye: ramp(t, 2.0, 3.4) * (1 - ramp(t, 5.0, 5.8)),
    sweep: Math.sin(t * 1.7) * ramp(t, 2.0, 3.0),
    lantern: ramp(t, 5.0, 6.0),
    fade: ramp(t, 7.0, LOCKDOWN_SECONDS),
    caption,
    done: t >= LOCKDOWN_SECONDS,
  };
}

/** Time keeper. `onDone` runs exactly once, whether the scene ends or is skipped. */
export function createLockdownController({ info = {}, onDone } = {}) {
  let t = 0, finished = false;
  const finish = () => { if (finished) return false; finished = true; if (onDone) onDone(); return true; };
  return {
    get time() { return t; },
    get finished() { return finished; },
    scene: () => lockdownScene(t, info),
    update(dt) { if (finished) return true; t += dt; if (t >= LOCKDOWN_SECONDS) finish(); return finished; },
    skip: finish,
  };
}

/** Draw one frame. `ctx` is a 2D canvas context. */
export function drawLockdown(ctx, w, h, scene, { reduceMotion = false } = {}) {
  const s = scene, cx = w / 2, cy = h * 0.46;
  ctx.fillStyle = '#05030a'; ctx.fillRect(0, 0, w, h);
  // corridor: walls, floor and ceiling lines meeting at the vanishing point
  const glow = 0.1 + 0.9 * s.light;
  ctx.strokeStyle = `rgba(232,207,138,${(0.12 + 0.4 * glow).toFixed(3)})`; ctx.lineWidth = 2;
  for (let i = -6; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(cx + i * 6, cy); ctx.lineTo(cx + i * w * 0.12, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx + i * 6, cy); ctx.lineTo(cx + i * w * 0.12, 0); ctx.stroke(); }
  for (let k = 1; k <= 8; k++) { const f = k / 8, hh = (h / 2) * f * f, ww = (w / 2) * f * f; ctx.strokeRect(cx - ww, cy - hh, ww * 2, hh * 2); }
  // ceiling lights going out one by one
  for (let k = 0; k < 6; k++) {
    const f = (k + 1) / 7, y = cy - (h * 0.42) * f * f, r = 8 + 40 * f * f;
    const on = clamp01(s.light * 6 - k * 0.7);
    if (on <= 0) continue;
    ctx.fillStyle = `rgba(255,236,190,${(0.15 + 0.7 * on).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(cx, y, r * 1.6, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Mother's eye
  if (s.eye > 0.02) {
    const ex = cx + s.sweep * w * 0.18, ey = cy - h * 0.12, rw = w * 0.11, rh = rw * 0.5 * s.eye;
    ctx.fillStyle = `rgba(20,8,14,${(0.6 * s.eye).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(ex, ey, rw * 1.15, rh * 1.3 + 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(232,112,106,${s.eye.toFixed(3)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(ex, ey, rw, rh + 2, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = `rgba(232,112,106,${s.eye.toFixed(3)})`; ctx.beginPath(); ctx.arc(ex + s.sweep * rw * 0.5, ey, rh * 0.45 + 2, 0, Math.PI * 2); ctx.fill();
    if (!reduceMotion) { ctx.fillStyle = `rgba(232,112,106,${(0.08 * s.eye).toFixed(3)})`; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(cx - w * 0.3 + s.sweep * w * 0.3, h); ctx.lineTo(cx + w * 0.3 + s.sweep * w * 0.3, h); ctx.fill(); }
  }
  // the helper: a lantern and the shape holding it, low in the frame
  if (s.lantern > 0.02) {
    const lx = cx - w * 0.16, ly = h * 0.7, a = s.lantern;
    const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, w * 0.22);
    g.addColorStop(0, `rgba(255,214,140,${(0.85 * a).toFixed(3)})`); g.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = `rgba(8,4,12,${a.toFixed(3)})`; ctx.beginPath(); ctx.ellipse(lx + 28, ly + 70, 34, 90, 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(lx + 30, ly - 26, 24, 0, Math.PI * 2); ctx.fill();
  }
  // caption
  if (s.caption) {
    ctx.font = `${Math.round(Math.max(16, w * 0.019))}px Georgia, serif`; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(s.caption, cx + 2, h * 0.88 + 2);
    ctx.fillStyle = '#f4e8d0'; ctx.fillText(s.caption, cx, h * 0.88);
  }
  if (s.fade > 0) { ctx.fillStyle = `rgba(5,3,10,${s.fade.toFixed(3)})`; ctx.fillRect(0, 0, w, h); }
}

/** The overlay. Resolves nothing: `onDone` runs once when it ends or is skipped, after the overlay is gone. */
export function showLockdown({ parent, info = {}, audio = null, onDone } = {}) {
  const host = parent || document.getElementById('app') || document.body;
  const root = document.createElement('div');
  root.id = 'ld-view';
  root.setAttribute('role', 'alert');
  root.style.cssText = 'position:absolute;inset:0;z-index:40;background:#05030a';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block';
  const hint = document.createElement('div');
  hint.textContent = 'Space to skip';
  hint.style.cssText = 'position:absolute;right:16px;top:12px;color:rgba(244,232,208,.5);font:600 11px sans-serif;letter-spacing:.2em;text-transform:uppercase';
  root.append(canvas, hint);
  host.appendChild(root);
  const ctx = canvas.getContext('2d');
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, last = performance.now(), disposed = false;
  const resize = () => { canvas.width = root.clientWidth || innerWidth; canvas.height = root.clientHeight || innerHeight; };
  resize();
  const ctl = createLockdownController({ info, onDone: () => { dispose(); if (onDone) onDone(); } });
  const loop = (now) => {
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (ctl.update(dt)) return;
    drawLockdown(ctx, canvas.width, canvas.height, ctl.scene(), { reduceMotion });
    raf = requestAnimationFrame(loop);
  };
  const onKey = (e) => {
    if (['Space', 'Enter', 'Escape'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); ctl.skip(); }
  };
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', resize);
    root.remove();
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', resize);
  if (audio && typeof audio.stinger === 'function') { try { audio.stinger(1); } catch { /* sound is optional */ } }
  raf = requestAnimationFrame(loop);
  return { skip: ctl.skip, dispose };
}
