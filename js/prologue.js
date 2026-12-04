// The prologue: a 52-second motion comic that explains the premise, then a wake-up into the first-person view.
//
//   Beat 1  The Census counts the building, window by window.
//   Beat 2  Your mother draws the plan, and leaves one room off it.
//   Beat 3  The night the Census came: the family is separated.
//   Beat 4  You wake alone in a corridor, holding the plan.
//
// Layers, so the logic can be tested without a browser (same pattern as lockdown.js):
//   prologueFrame(t)               pure timeline: beat, caption, fades, sound cues at time t
//   createPrologueController()     pure: advances time, can be skipped, calls onDone exactly once
//   drawPrologue(ctx, w, h, f)     draws one frame on a 2D canvas (no external images; all procedural)
//   showPrologue({ ... })          the overlay: canvas, captions, skip button
//   wakeUp({ controls, renderer }) the eyes-open sequence that hands over to the player
import { PREMISE } from './data/story.js';

export const PROLOGUE_SECONDS = 52;
export const SEEN_KEY = 'extraRoom.prologueSeen';

export const BEATS = Object.freeze([
  { id: 'census', start: 0, end: 12 },
  { id: 'plan', start: 12, end: 25 },
  { id: 'night', start: 25, end: 39 },
  { id: 'wake', start: 39, end: PROLOGUE_SECONDS },
]);

/** Captions: typed out over their first second, then held. Short, plain, and in the order the story happens. */
export const CAPTIONS = Object.freeze([
  { start: 1.2, end: 5.6, text: 'In Haven Block 7, the Census counts every resident, every night.' },
  { start: 6.2, end: 11.2, text: 'Anyone who is not on the register is taken away.' },
  { start: 13.0, end: 18.4, text: 'Your mother built one room that was never written down.' },
  { start: 19.0, end: 24.2, text: 'She hid her children in it.' },
  { start: 26.0, end: 31.6, text: 'The Census came on a night of rain.' },
  { start: 32.6, end: 38.2, text: 'Then the building went quiet, and you slept for a very long time.' },
  { start: 40.6, end: 45.6, text: 'You wake alone, holding a plan that is perfect.' },
  { start: 46.2, end: 50.6, text: 'Find the room that is not on it.' },
]);

/** Sound cues, played through the audio engine's existing events. A proper score arrives with the sound pass. */
export const CUES = Object.freeze([
  { at: 0.4, ambience: 'extra' },
  { at: 25.2, sound: 'extraReaction' },
  { at: 39.2, sound: 'exitUnlocked' },
  { at: 50.4, sound: 'keyTurn', ambience: 'corridor' },
]);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ramp = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);

/** What is on screen at time t. All values are plain numbers and strings. */
export function prologueFrame(t) {
  const beat = BEATS.find((b) => t >= b.start && t < b.end) || BEATS[BEATS.length - 1];
  const local = clamp01((t - beat.start) / (beat.end - beat.start));
  let caption = null;
  for (const c of CAPTIONS) {
    if (t >= c.start && t < c.end) {
      const typed = Math.ceil(c.text.length * clamp01((t - c.start) / 1.0));
      const fadeOut = 1 - ramp(t, c.end - 0.5, c.end);
      caption = { text: c.text, shown: c.text.slice(0, typed), alpha: fadeOut };
    }
  }
  // dip to black at the seams between beats, and from black at the very start
  let dark = 1 - ramp(t, 0, 1.2);
  for (const b of BEATS.slice(1)) dark = Math.max(dark, 1 - Math.abs(t - b.start) / 0.6);
  const flash = ramp(t, PROLOGUE_SECONDS - 1.6, PROLOGUE_SECONDS - 0.2);
  return { t, beat: beat.id, local, caption, dark: clamp01(dark), flash, done: t >= PROLOGUE_SECONDS };
}

/** Time keeper. `onDone` runs exactly once, whether the film ends or is skipped. `onCue` gets each cue as time passes it. */
export function createPrologueController({ onDone, onCue } = {}) {
  let t = 0, finished = false;
  const fired = new Set();
  const finish = () => { if (finished) return false; finished = true; if (onDone) onDone(); return true; };
  return {
    get time() { return t; },
    get finished() { return finished; },
    frame: () => prologueFrame(t),
    update(dt) {
      if (finished) return true;
      t += dt;
      CUES.forEach((c, i) => { if (t >= c.at && !fired.has(i)) { fired.add(i); if (onCue) onCue(c); } });
      if (t >= PROLOGUE_SECONDS) finish();
      return finished;
    },
    skip: finish,
  };
}

/** Has the player seen the prologue on this device? The film plays automatically only the first time. */
export function hasSeenPrologue(storage = globalThis.localStorage) {
  try { return !!storage && storage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}
export function markPrologueSeen(storage = globalThis.localStorage) {
  try { if (storage) storage.setItem(SEEN_KEY, '1'); return true; } catch { return false; }
}

/* ------------------------------------------------------------------ drawing */

const PAL = { ink: '#0c0814', night: '#101a2c', warm: '#ffcf7a', paper: '#e9dcc0', red: '#c4473a', cold: '#cfe6ff', brass: '#e8cf8a' };
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export function grain(ctx, w, h, t) {
  ctx.save();
  ctx.globalAlpha = 0.07;
  for (let i = 0; i < 220; i++) {
    const x = hash(i + Math.floor(t * 12) * 7) * w, y = hash(i * 3 + Math.floor(t * 12) * 13) * h;
    ctx.fillStyle = i % 2 ? '#fff' : '#000';
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  ctx.restore();
}

export function vignette(ctx, w, h, strength = 0.7) {
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Beat 1: the block at night. Windows light up one by one as they are counted; one stays dark. */
function drawCensus(ctx, w, h, p, calm) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0a1020'); sky.addColorStop(1, '#1b1630');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  const zoom = calm ? 1 : 1 + p * 0.07;
  ctx.save();
  ctx.translate(w / 2, h * 0.58); ctx.scale(zoom, zoom); ctx.translate(-w / 2, -h * 0.58);
  const bw = w * 0.36, bh = h * 0.8, bx = (w - bw) / 2, by = h * 0.12;
  ctx.fillStyle = '#0a0812'; ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = '#15111f'; ctx.fillRect(bx - bw * 0.16, by + bh * 0.28, bw * 0.16, bh * 0.72); ctx.fillRect(bx + bw, by + bh * 0.4, bw * 0.14, bh * 0.6);
  const cols = 6, rows = 13, total = cols * rows, counted = Math.floor(total * ease(clamp01(p * 1.25)));
  const cw = bw / (cols + 1), ch = bh * 0.92 / (rows + 0.4);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c, x = bx + cw * (c + 0.5), y = by + ch * (r + 0.4);
    const missing = i === 33;                                   // the one that is never lit
    const lit = i < counted && !missing && hash(i + 4) > 0.12;
    ctx.fillStyle = lit ? PAL.warm : '#1a1626';
    ctx.globalAlpha = lit ? 0.85 + 0.15 * hash(i) : 1;
    ctx.fillRect(x, y, cw * 0.62, ch * 0.58);
  }
  ctx.globalAlpha = 1;
  // the Census beam sweeping the facade
  const sweep = (Math.sin(p * Math.PI * 2.2) * 0.5 + 0.5);
  const beam = ctx.createLinearGradient(0, 0, w, 0);
  beam.addColorStop(Math.max(0, sweep - 0.12), 'rgba(207,230,255,0)'); beam.addColorStop(sweep, 'rgba(207,230,255,0.22)'); beam.addColorStop(Math.min(1, sweep + 0.12), 'rgba(207,230,255,0)');
  ctx.fillStyle = beam; ctx.fillRect(bx, by, bw, bh);
  ctx.restore();
  // banner
  ctx.save();
  ctx.fillStyle = PAL.red; ctx.fillRect(0, h * 0.04, w, h * 0.075);
  ctx.fillStyle = PAL.paper; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * 0.036)}px 'Barlow Condensed', sans-serif`;
  ctx.fillText('HAVEN BLOCK 7  \u00b7  EVERY RESIDENT COUNTED  \u00b7  EVERY NIGHT', w / 2, h * 0.0775);
  ctx.restore();
  // tally marks
  ctx.strokeStyle = PAL.paper; ctx.lineWidth = 2; ctx.globalAlpha = 0.7;
  const marks = Math.floor(counted / 3);
  for (let i = 0; i < Math.min(marks, 20); i++) { const gx = w * 0.06 + (i % 5) * 9 + Math.floor(i / 5) * 56, gy = h * 0.86; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + 28); ctx.stroke(); }
  ctx.globalAlpha = 1;
}

/** Beat 2: a lamp, a sheet of paper, and a hand drawing a plan that leaves one room out. */
function drawPlan(ctx, w, h, p, calm) {
  ctx.fillStyle = '#1a0f0a'; ctx.fillRect(0, 0, w, h);
  const lamp = ctx.createRadialGradient(w * 0.28, h * 0.12, 10, w * 0.28, h * 0.12, h * 1.0);
  lamp.addColorStop(0, 'rgba(255,205,130,0.55)'); lamp.addColorStop(1, 'rgba(255,205,130,0)');
  ctx.fillStyle = lamp; ctx.fillRect(0, 0, w, h);
  const drift = calm ? 0 : Math.sin(p * 3) * 4;
  ctx.save();
  ctx.translate(w / 2 + drift, h * 0.52); ctx.rotate(-0.04);
  const pw = w * 0.56, ph = h * 0.7;
  ctx.fillStyle = PAL.paper; ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 40; ctx.fillRect(-pw / 2, -ph / 2, pw, ph); ctx.shadowBlur = 0;
  // plan: rooms drawn in order by progress
  const rooms = [[-0.42, -0.36, 0.22, 0.3], [-0.18, -0.36, 0.2, 0.3], [0.04, -0.36, 0.38, 0.3], [-0.42, 0.06, 0.28, 0.3], [-0.12, 0.06, 0.2, 0.3], [0.2, 0.06, 0.22, 0.3]];
  ctx.strokeStyle = '#2a3b57'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  const drawn = ease(clamp01(p * 1.6)) * rooms.length;
  rooms.forEach((r, i) => {
    const k = clamp01(drawn - i); if (k <= 0) return;
    const x = r[0] * pw, y = r[1] * ph, rw = r[2] * pw, rh = r[3] * ph;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rw * Math.min(1, k * 2), y);
    if (k > 0.5) { ctx.lineTo(x + rw, y + rh * Math.min(1, (k - 0.5) * 2)); }
    if (k >= 1) { ctx.lineTo(x, y + rh); ctx.closePath(); }
    ctx.stroke();
  });
  // the gap the plan never draws, and a child's red crayon house tucked into it
  const gx = 0.16 * pw, gy = -0.04 * ph;
  const crayon = ease(clamp01((p - 0.55) / 0.3));
  if (crayon > 0) {
    ctx.globalAlpha = crayon; ctx.strokeStyle = PAL.red; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(gx, gy + 34); ctx.lineTo(gx, gy + 6); ctx.lineTo(gx + 20, gy - 8); ctx.lineTo(gx + 40, gy + 6); ctx.lineTo(gx + 40, gy + 34); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = PAL.red; ctx.fillRect(gx + 15, gy + 10, 10, 10); ctx.globalAlpha = 1;
  }
  // pen and the hand holding it, coming in from the lower right with a shirt cuff
  const px = (-0.3 + 0.6 * ease(clamp01(p * 1.4))) * pw, py = (-0.2 + 0.25 * Math.sin(p * 9)) * ph;
  drawWritingHand(ctx, px, py, Math.min(w, h) * 0.0028);
  ctx.restore();
}

/** A hand writing with a fountain pen, nib at (x, y). Pen and fingers point up-right, sleeve leaves the frame bottom-right. */
function drawWritingHand(ctx, x, y, k) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(k, k); ctx.rotate(-0.7);
  // sleeve
  ctx.fillStyle = '#2a2236'; ctx.beginPath(); ctx.moveTo(60, -40); ctx.lineTo(420, -70); ctx.lineTo(420, 80); ctx.lineTo(70, 46); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8dcc6'; ctx.fillRect(56, -42, 18, 88);                       // cuff
  // pen: nib, body, clip
  ctx.fillStyle = '#c9a24b'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(22, -5); ctx.lineTo(22, 5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0c0814'; ctx.fillRect(22, -7, 120, 14);
  ctx.fillStyle = '#c9a24b'; ctx.fillRect(100, -9, 30, 3);
  // fingers wrapped round the pen, and the back of the hand
  ctx.fillStyle = '#b98a6a';
  ctx.beginPath(); ctx.ellipse(48, 9, 24, 10, 0.15, 0, Math.PI * 2); ctx.fill();   // index
  ctx.beginPath(); ctx.ellipse(52, -10, 22, 9, -0.2, 0, Math.PI * 2); ctx.fill();  // thumb
  ctx.fillStyle = '#c49a7a';
  ctx.beginPath(); ctx.moveTo(40, -24); ctx.quadraticCurveTo(70, -40, 90, -36); ctx.lineTo(90, 40); ctx.quadraticCurveTo(60, 38, 40, 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(50, 18, 22, 6, 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** One-point perspective corridor shared by beats 3 and 4. `warm` 0..1 shifts it from cold to lamp-lit. */
export function corridor(ctx, w, h, warm, depth = 0) {
  const vx = w / 2, vy = h * 0.5, fw = w * 0.1, fh = h * 0.2;
  const wall = (a, b) => `rgb(${Math.round(a + warm * 60)},${Math.round(b + warm * 30)},${Math.round(b + 14 - warm * 20)})`;
  ctx.fillStyle = wall(18, 30); ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = wall(26, 40);                                  // left and right walls
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(vx - fw, vy - fh); ctx.lineTo(vx - fw, vy + fh); ctx.lineTo(0, h); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(vx + fw, vy - fh); ctx.lineTo(vx + fw, vy + fh); ctx.lineTo(w, h); ctx.fill();
  ctx.fillStyle = wall(14, 22); ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(vx - fw, vy + fh); ctx.lineTo(vx + fw, vy + fh); ctx.lineTo(w, h); ctx.fill();   // floor
  ctx.fillStyle = wall(10, 16); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(vx - fw, vy - fh); ctx.lineTo(vx + fw, vy - fh); ctx.lineTo(w, 0); ctx.fill();  // ceiling
  // doors along both walls
  for (let i = 0; i < 4; i++) {
    const k = (i + depth) % 4 / 4, f = 1 - k * 0.78;
    for (const side of [-1, 1]) {
      const x = vx + side * (fw + (w / 2 - fw) * f * 0.92), dh = (fh + (h / 2 - fh) * f) * 0.78, dw = 32 + 70 * f;
      ctx.fillStyle = `rgba(${40 + warm * 40},${24 + warm * 18},16,${0.9})`;
      ctx.fillRect(x - dw / 2, vy - dh * 0.55, dw, dh);
    }
  }
  const glow = ctx.createRadialGradient(vx, vy, 4, vx, vy, h * 0.5);
  glow.addColorStop(0, `rgba(255,214,150,${0.25 + 0.4 * warm})`); glow.addColorStop(1, 'rgba(255,214,150,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  return { vx, vy, fw, fh };
}

/**
 * A standing figure in silhouette, feet at (x, y), `h` tall: head, neck, sloped shoulders and a coat that flares to the hem.
 * `hair` adds a fall of hair, `hood` a hood, `reach` (-1 left, 1 right) lifts one arm a little towards a neighbour.
 */
export function silhouette(ctx, x, y, h, { alpha = 1, hair = false, hood = false, reach = 0, fill = '#05030a' } = {}) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.fillStyle = fill;
  const hr = h * 0.085, hy = y - h + hr;               // head radius and centre
  const sh = h * 0.2, shy = y - h * 0.8;              // shoulder half-width and height
  const hem = h * 0.25;
  ctx.beginPath();
  ctx.moveTo(x - h * 0.03, hy + hr * 0.9);
  ctx.lineTo(x - h * 0.035, shy - h * 0.02);
  ctx.quadraticCurveTo(x - sh * 0.9, shy - h * 0.01, x - sh, shy + h * 0.06);
  ctx.lineTo(x - hem, y - h * 0.08);
  ctx.quadraticCurveTo(x - hem * 0.6, y - h * 0.04, x - h * 0.08, y - h * 0.06);
  ctx.lineTo(x - h * 0.075, y); ctx.lineTo(x - h * 0.02, y); ctx.lineTo(x - h * 0.02, y - h * 0.06);
  ctx.lineTo(x + h * 0.02, y - h * 0.06); ctx.lineTo(x + h * 0.02, y); ctx.lineTo(x + h * 0.075, y);
  ctx.lineTo(x + h * 0.08, y - h * 0.06);
  ctx.quadraticCurveTo(x + hem * 0.6, y - h * 0.04, x + hem, y - h * 0.08);
  ctx.lineTo(x + sh, shy + h * 0.06);
  ctx.quadraticCurveTo(x + sh * 0.9, shy - h * 0.01, x + h * 0.035, shy - h * 0.02);
  ctx.lineTo(x + h * 0.03, hy + hr * 0.9);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x, hy, hr * 0.92, hr, 0, 0, Math.PI * 2); ctx.fill();
  if (hair) { ctx.beginPath(); ctx.moveTo(x - hr, hy - hr * 0.2); ctx.quadraticCurveTo(x - hr * 1.5, hy + hr * 2.4, x - hr * 0.2, shy + h * 0.02); ctx.lineTo(x + hr * 0.6, hy); ctx.fill(); }
  if (hood) { ctx.beginPath(); ctx.ellipse(x, hy - hr * 0.1, hr * 1.25, hr * 1.3, 0, Math.PI * 0.95, Math.PI * 2.05); ctx.fill(); }
  if (reach) {
    ctx.strokeStyle = fill; ctx.lineWidth = Math.max(2.5, h * 0.05); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + reach * sh * 0.85, shy + h * 0.08); ctx.quadraticCurveTo(x + reach * sh * 1.25, shy + h * 0.32, x + reach * sh * 1.6, shy + h * 0.38); ctx.stroke();
  }
  ctx.restore();
}

/** Beat 3: the Count sweeps the corridor; three children stand hand in hand; two are taken through a door. */
function drawNight(ctx, w, h, p, calm) {
  const c = corridor(ctx, w, h, 0, 0);
  // rain on the far window
  ctx.strokeStyle = 'rgba(180,210,255,0.35)'; ctx.lineWidth = 1;
  for (let i = 0; i < 40; i++) { const x = c.vx - c.fw + hash(i) * c.fw * 2, y0 = c.vy - c.fh + ((hash(i + 9) + p * 3) % 1) * c.fh * 2; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x - 2, y0 + 10); ctx.stroke(); }
  // three silhouettes
  const gx = w / 2, gy = h * 0.66, s = h * 0.13;
  const taken = ease(clamp01((p - 0.62) / 0.22));
  ctx.globalAlpha = 1;
  silhouette(ctx, gx, gy, s * 1.5, { alpha: 1, reach: taken < 0.3 ? 1 : -1 });                     // you, the eldest
  silhouette(ctx, gx - s * 0.75 - taken * w * 0.22, gy, s * 1.05, { alpha: 1 - taken, hair: true, reach: 1 });   // Juno, led away
  silhouette(ctx, gx + s * 0.72 - taken * w * 0.26, gy, s * 0.78, { alpha: 1 - taken, hood: true, reach: -1 });  // Bram
  // joined hands, until they are pulled apart
  if (taken < 0.3) {
    ctx.strokeStyle = '#05030a'; ctx.lineWidth = Math.max(3, s * 0.05); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(gx - s * 0.55, gy - s * 0.62); ctx.quadraticCurveTo(gx - s * 0.3, gy - s * 0.52, gx - s * 0.18, gy - s * 0.66); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gx + s * 0.18, gy - s * 0.66); ctx.quadraticCurveTo(gx + s * 0.38, gy - s * 0.5, gx + s * 0.55, gy - s * 0.5); ctx.stroke();
  }
  // the warm door that the two are led through, and closes
  const door = ease(clamp01((p - 0.7) / 0.1)) * (1 - ease(clamp01((p - 0.86) / 0.08)));
  if (door > 0) { ctx.fillStyle = `rgba(255,200,120,${0.55 * door})`; ctx.fillRect(w * 0.08, h * 0.28, w * 0.1, h * 0.5); }
  // the beam of the Count
  const sw = (Math.sin(p * 5.5) * 0.5 + 0.5) * w;
  const beam = ctx.createRadialGradient(sw, h * 0.1, 10, sw, h * 0.55, h * 0.75);
  beam.addColorStop(0, 'rgba(207,230,255,0.38)'); beam.addColorStop(1, 'rgba(207,230,255,0)');
  ctx.fillStyle = beam; ctx.fillRect(0, 0, w, h);
  // Mother's voice: a speaker grille and rings, once the building goes quiet
  const ring = clamp01((p - 0.82) / 0.18);
  if (ring > 0) { ctx.strokeStyle = `rgba(255,201,221,${0.5 * (1 - ring)})`; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(w * 0.88, h * 0.18, 14 + (ring + i * 0.25) * 90, 0, Math.PI * 2); ctx.stroke(); } }
  ctx.fillStyle = '#1b1624'; ctx.fillRect(w * 0.86, h * 0.15, 36, 36);
}

/** Beat 4: eyelids open on the corridor, and the hand holding the plan comes into focus. */
function drawWake(ctx, w, h, p, calm) {
  corridor(ctx, w, h, 0.55 * ease(clamp01(p * 2)), calm ? 0 : p * 0.6);
  // the plan, held low in the frame, with its one missing room trembling red
  const px = w / 2, py = h * 0.86, pw = w * 0.34, ph = h * 0.3;
  ctx.save(); ctx.translate(px, py); ctx.rotate(-0.03);
  ctx.fillStyle = PAL.paper; ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  ctx.strokeStyle = '#2a3b57'; ctx.lineWidth = 2;
  for (const r of [[-0.46, -0.4, 0.28, 0.35], [-0.16, -0.4, 0.24, 0.35], [0.1, -0.4, 0.34, 0.35], [-0.46, 0.0, 0.3, 0.38], [-0.14, 0.0, 0.22, 0.38]]) ctx.strokeRect(r[0] * pw, r[1] * ph, r[2] * pw, r[3] * ph);
  const tremble = 0.5 + 0.5 * Math.sin(p * 40);
  ctx.strokeStyle = `rgba(196,71,58,${0.25 + 0.5 * tremble * ease(clamp01((p - 0.5) / 0.3))})`; ctx.setLineDash([5, 4]); ctx.strokeRect(0.12 * pw, 0.0, 0.3 * pw, 0.38 * ph); ctx.setLineDash([]);
  ctx.restore();
  // eyelids: two dark shapes that part
  const open = ease(clamp01(p / 0.22)), blink = p > 0.12 && p < 0.16 ? 0.5 : 0;
  const gap = (open * 0.5 - blink * 0.2) * h;
  ctx.fillStyle = '#05030a';
  ctx.beginPath(); ctx.ellipse(w / 2, -h * 0.02, w * 0.75, h * 0.5 - gap + h * 0.02 + 0.0001, 0, 0, Math.PI); ctx.fill();
  ctx.beginPath(); ctx.ellipse(w / 2, h * 1.02, w * 0.75, h * 0.5 - gap + h * 0.02 + 0.0001, 0, Math.PI, Math.PI * 2); ctx.fill();
  // the title, in the last seconds
  const t = ease(clamp01((p - 0.82) / 0.14));
  if (t > 0) {
    ctx.save(); ctx.globalAlpha = t; ctx.textAlign = 'center'; ctx.fillStyle = PAL.brass;
    ctx.font = `700 ${Math.round(h * 0.09)}px 'Fraunces', Georgia, serif`; ctx.fillText('THE EXTRA ROOM', w / 2, h * 0.3);
    ctx.restore();
  }
}

const SCENES = { census: drawCensus, plan: drawPlan, night: drawNight, wake: drawWake };

/** Draw one frame. `ctx` is a 2D canvas context. Captions are drawn here too, so the film is a single canvas. */
export function drawPrologue(ctx, w, h, f, { calm = false } = {}) {
  SCENES[f.beat](ctx, w, h, f.local, calm);
  grain(ctx, w, h, f.t);
  vignette(ctx, w, h, 0.65);
  if (f.caption) {
    ctx.save();
    ctx.globalAlpha = f.caption.alpha;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const size = Math.max(18, Math.round(h * 0.042));
    ctx.font = `italic 400 ${size}px 'Newsreader', Georgia, serif`;
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#f6ecd8';
    ctx.fillText(f.caption.shown, w / 2, h * 0.9);
    ctx.restore();
  }
  if (f.dark > 0) { ctx.fillStyle = `rgba(5,3,10,${f.dark})`; ctx.fillRect(0, 0, w, h); }
  if (f.flash > 0 && !calm) { ctx.fillStyle = `rgba(255,250,240,${f.flash})`; ctx.fillRect(0, 0, w, h); }
}

/* ------------------------------------------------------------------ overlay */

/** The film, full screen. `onDone` runs once when it ends or is skipped, after the overlay is gone. */
export function showPrologue({ parent, audio = null, store = null, onDone } = {}) {
  const host = parent || document.getElementById('app') || document.body;
  const root = document.createElement('div');
  root.id = 'fp-prologue';
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', PREMISE);
  const canvas = document.createElement('canvas');
  const skip = document.createElement('button');
  skip.type = 'button'; skip.className = 'ghost fp-skip'; skip.innerHTML = 'Skip <kbd>Space</kbd>';
  root.append(canvas, skip);
  host.appendChild(root);
  const ctx = canvas.getContext('2d');
  const calm = !!(store && store.get().reduceMotion) || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let raf = 0, last = performance.now(), disposed = false;
  const resize = () => { canvas.width = root.clientWidth || innerWidth; canvas.height = root.clientHeight || innerHeight; };
  resize();

  const ctl = createPrologueController({
    onDone: () => { markPrologueSeen(); dispose(); if (onDone) onDone(); },
    onCue: (c) => {
      if (!audio) return;
      try {
        if (c.ambience) audio.enterRoom(c.ambience, 2);
        if (c.sound) audio.playEvent(c.sound);
      } catch { /* sound is optional */ }
    },
  });
  const loop = (now) => {
    if (disposed) return;
    // Wall-clock time, so the film keeps its length (and stays in step with its sound) on a slow machine.
    // Capped at 0.5 s so a background tab coming back does not jump a whole beat.
    const dt = Math.min(0.5, Math.max(0, (now - last) / 1000)); last = now;
    if (ctl.update(dt)) return;
    drawPrologue(ctx, canvas.width, canvas.height, ctl.frame(), { calm });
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
  skip.addEventListener('click', () => ctl.skip());
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', resize);
  if (audio) { try { audio.init(); audio.startMusic('menu', 'reveal'); } catch { /* ignore */ } }
  raf = requestAnimationFrame(loop);
  return { dispose, skip: () => ctl.skip(), element: root };
}

/* ------------------------------------------------------------------ wake-up */

export const WAKE_SECONDS = 2.6;

/** Pitch for the wake-up head lift: looking at the floor, then up. Pure. */
export function wakePitch(t) {
  const k = ease(clamp01(t / WAKE_SECONDS));
  return (k - 1) * 0.75;
}

/**
 * The hand-over from film to game: eyelids open over the live 3D view while the head lifts from the floor.
 * Needs the game's `controls` (setHeading, state.yaw) and the `renderer`'s onFrame. Skips the lift when `calm`.
 */
export function wakeUp({ controls, renderer, parent, calm = false } = {}) {
  const host = parent || document.getElementById('app') || document.body;
  const veil = document.createElement('div');
  veil.id = 'fp-wake';
  veil.setAttribute('aria-hidden', 'true');
  host.appendChild(veil);
  let t = 0, done = false;
  const yaw = controls && controls.state ? controls.state.yaw : 0;
  const off = renderer.onFrame((dt) => {
    if (done) return;
    t += dt;
    if (controls && !calm) controls.setHeading(yaw, wakePitch(t));
    const open = ease(clamp01(t / (WAKE_SECONDS * 0.8)));
    veil.style.setProperty('--open', String(open));
    if (t >= WAKE_SECONDS) finish();
  });
  function finish() {
    if (done) return;
    done = true; off(); veil.remove();
    if (controls) controls.setHeading(yaw, 0);
  }
  return { finish };
}
