// The epilogue: the last 36 seconds, then the stats and the credits. Same layered approach as js/prologue.js.
//
//   Beat 1  The room: small, warm, one red window, exactly as a child drew it. Two shapes stand up from the bed.
//   Beat 2  Mother lets go: the building's windows go dark one by one, her rings fade, the exit stands open.
//   Beat 3  Out: three figures walk out of the door into rain that is starting to clear.
//
//   epilogueFrame(t)            pure timeline
//   createEpilogueController()  pure: advances, can be skipped, onDone once
//   drawEpilogue(ctx, w, h, f)  one frame on a 2D canvas
//   formatStats(state)          pure: the numbers shown after the film
import { ENDING, ALL_REVEALS, ALL_PHOTOS } from './data/story.js';
import { grain, vignette, silhouette, corridor } from './prologue.js';

export const EPILOGUE_SECONDS = 36;
export const EPILOGUE_BEATS = Object.freeze([
  { id: 'room', start: 0, end: 12 },
  { id: 'letgo', start: 12, end: 24 },
  { id: 'out', start: 24, end: EPILOGUE_SECONDS },
]);
/** Captions are the ending text from data/story.js, one per window. */
export const EPILOGUE_CAPTIONS = Object.freeze(ENDING.lines.map((text, i) => {
  const slots = [[1, 6.5], [7, 11.6], [13, 19], [19.6, 23.6], [25.5, 34]];
  const [start, end] = slots[i] || [34, 35.5];
  return { start, end, text };
}));

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ramp = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);

export function epilogueFrame(t) {
  const beat = EPILOGUE_BEATS.find((b) => t >= b.start && t < b.end) || EPILOGUE_BEATS[EPILOGUE_BEATS.length - 1];
  const local = clamp01((t - beat.start) / (beat.end - beat.start));
  let caption = null;
  for (const c of EPILOGUE_CAPTIONS) if (t >= c.start && t < c.end) {
    caption = { text: c.text, shown: c.text.slice(0, Math.ceil(c.text.length * clamp01((t - c.start) / 1.2))), alpha: 1 - ramp(t, c.end - 0.5, c.end) };
  }
  let dark = 1 - ramp(t, 0, 1.5);
  for (const b of EPILOGUE_BEATS.slice(1)) dark = Math.max(dark, 1 - Math.abs(t - b.start) / 0.6);
  dark = Math.max(dark, ramp(t, EPILOGUE_SECONDS - 1.5, EPILOGUE_SECONDS));
  return { t, beat: beat.id, local, caption, dark: clamp01(dark), done: t >= EPILOGUE_SECONDS };
}

export function createEpilogueController({ onDone } = {}) {
  let t = 0, finished = false;
  const finish = () => { if (finished) return false; finished = true; if (onDone) onDone(); return true; };
  return {
    get time() { return t; }, get finished() { return finished; },
    frame: () => epilogueFrame(t),
    update(dt) { if (finished) return true; t += dt; if (t >= EPILOGUE_SECONDS) finish(); return finished; },
    skip: finish,
  };
}

/** The numbers for the screen after the film. Pure. */
export function formatStats(state) {
  const st = (state && state.stats) || {};
  const secs = Math.round(st.seconds || 0), h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60);
  const done = state && state.completedObjectives ? state.completedObjectives : new Set();
  const memories = ALL_REVEALS.filter((r) => done.has(`memory:${r.id}`)).length + ALL_PHOTOS.filter((p) => done.has(`photo:${p.id}`)).length;
  const keys = state && state.collectedKeys ? state.collectedKeys.filter(Boolean).length : 0;
  const hintsUsed = Object.values((state && state.hintsUsed) || {}).reduce((a, b) => a + b, 0);
  return [
    { label: 'Time in the building', value: h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min` },
    { label: 'Keys', value: `${keys} of 5` },
    { label: 'Family memories found', value: `${memories} of ${ALL_REVEALS.length + ALL_PHOTOS.length}` },
    { label: 'Wrong doors claimed', value: String(st.wrongClaims || 0) },
    { label: 'Times Mother counted you', value: String(st.counted || 0) },
    { label: 'Hints asked for', value: String(hintsUsed) },
  ];
}

/* ------------------------------------------------------------------ drawing */

function drawRoom(ctx, w, h, p) {
  // a small warm room: lamplight, a bed, and the red window from the crayon drawing
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, w * 0.7);
  bg.addColorStop(0, '#6b4632'); bg.addColorStop(1, '#1a0e0a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#2a1812'; ctx.fillRect(0, h * 0.72, w, h * 0.28);
  const win = ease(clamp01(p * 2));
  ctx.fillStyle = `rgba(196,71,58,${0.4 + 0.5 * win})`; ctx.fillRect(w * 0.62, h * 0.2, w * 0.14, h * 0.2);
  ctx.strokeStyle = '#3a2418'; ctx.lineWidth = 6; ctx.strokeRect(w * 0.62, h * 0.2, w * 0.14, h * 0.2);
  ctx.beginPath(); ctx.moveTo(w * 0.69, h * 0.2); ctx.lineTo(w * 0.69, h * 0.4); ctx.moveTo(w * 0.62, h * 0.3); ctx.lineTo(w * 0.76, h * 0.3); ctx.stroke();
  const glow = ctx.createRadialGradient(w * 0.69, h * 0.3, 10, w * 0.69, h * 0.3, h * 0.6);
  glow.addColorStop(0, `rgba(255,120,90,${0.35 * win})`); glow.addColorStop(1, 'rgba(255,120,90,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#d9cbb2'; ctx.fillRect(w * 0.16, h * 0.6, w * 0.34, h * 0.1);
  ctx.fillStyle = '#5a3a26'; ctx.fillRect(w * 0.15, h * 0.68, w * 0.36, h * 0.06);
  // Juno and Bram, standing up as Ari comes in
  const rise = ease(clamp01((p - 0.35) / 0.4));
  silhouette(ctx, w * 0.27, h * 0.72, h * 0.3 * (0.6 + 0.4 * rise), { fill: '#120a0c', hair: true, reach: 1, alpha: 0.3 + 0.7 * rise });
  silhouette(ctx, w * 0.38, h * 0.72, h * 0.24 * (0.6 + 0.4 * rise), { fill: '#120a0c', hood: true, reach: -1, alpha: 0.3 + 0.7 * rise });
  silhouette(ctx, w * 0.86, h * 0.95, h * 0.62, { fill: '#05030a', reach: -1 });       // Ari, in the doorway, from behind
}

function drawLetGo(ctx, w, h, p) {
  ctx.fillStyle = '#0a0f1c'; ctx.fillRect(0, 0, w, h);
  const bw = w * 0.36, bx = (w - bw) / 2, by = h * 0.1, bh = h * 0.84;
  ctx.fillStyle = '#05040a'; ctx.fillRect(bx, by, bw, bh);
  const cols = 6, rows = 13, total = cols * rows, cw = bw / (cols + 1), ch = bh * 0.92 / (rows + 0.4);
  const off = Math.floor(total * ease(clamp01(p * 1.3)));
  for (let i = 0; i < total; i++) {
    const r = Math.floor(i / cols), c = i % cols, x = bx + cw * (c + 0.5), y = by + ch * (r + 0.4);
    const order = (i * 37) % total;                       // windows go dark in a scattered order
    const ours = i === 33;                                // the one that was never lit is lit now, and stays
    const lit = ours ? true : order >= off;
    ctx.fillStyle = lit ? (ours ? '#ff9a7a' : '#ffcf7a') : '#151020';
    ctx.globalAlpha = lit ? 0.9 : 1;
    ctx.fillRect(x, y, cw * 0.62, ch * 0.58);
  }
  ctx.globalAlpha = 1;
  // Mother's rings, fading for the last time
  const fade = 1 - ease(clamp01(p * 1.2));
  ctx.strokeStyle = `rgba(255,201,221,${0.55 * fade})`; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(w * 0.5, h * 0.06, 20 + ((p * 3 + i * 0.25) % 1) * 160, 0, Math.PI); ctx.stroke(); }
  // the exit, opening at the foot of the building
  const open = ease(clamp01((p - 0.5) / 0.4));
  ctx.fillStyle = `rgba(255,240,210,${0.25 + 0.6 * open})`; ctx.fillRect(w * 0.5 - 18, by + bh - 52, 36 * (0.2 + 0.8 * open), 52);
}

function drawOut(ctx, w, h, p) {
  corridor(ctx, w, h, 0.35, 0);
  // the open exit at the far end, bright, with rain thinning in front of daylight
  const vx = w / 2, vy = h * 0.5;
  const day = ctx.createRadialGradient(vx, vy, 4, vx, vy, h * 0.55);
  day.addColorStop(0, `rgba(255,246,225,${0.6 + 0.35 * p})`); day.addColorStop(1, 'rgba(255,246,225,0)');
  ctx.fillStyle = day; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = `rgba(220,235,255,${0.35 * (1 - p)})`; ctx.lineWidth = 1;
  for (let i = 0; i < 60; i++) { const x = (i * 97.3) % w, y = ((i * 53.1) + p * 900) % h; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 14); ctx.stroke(); }
  // three of them, walking away from us, smaller as they go
  const k = ease(p), s = h * (0.48 - 0.3 * k), y = h * (0.92 - 0.36 * k);
  silhouette(ctx, w * 0.5 - s * 0.5, y, s * 0.78, { fill: '#05030a', hair: true, reach: 1 });
  silhouette(ctx, w * 0.5, y, s, { fill: '#05030a', reach: -1 });
  silhouette(ctx, w * 0.5 + s * 0.45, y, s * 0.6, { fill: '#05030a', hood: true, reach: -1 });
}

const SCENES = { room: drawRoom, letgo: drawLetGo, out: drawOut };

export function drawEpilogue(ctx, w, h, f) {
  SCENES[f.beat](ctx, w, h, f.local);
  grain(ctx, w, h, f.t);
  vignette(ctx, w, h, 0.6);
  if (f.caption) {
    ctx.save();
    ctx.globalAlpha = f.caption.alpha; ctx.textAlign = 'center';
    const size = Math.max(18, Math.round(h * 0.036));
    ctx.font = `italic 400 ${size}px 'Newsreader', Georgia, serif`;
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 14; ctx.fillStyle = '#f6ecd8';
    const words = f.caption.shown.split(' '), maxW = w * 0.8, lines = [];
    let cur = '';
    for (const wd of words) { const tt = cur ? `${cur} ${wd}` : wd; if (ctx.measureText(tt).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = tt; }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => ctx.fillText(l, w / 2, h * 0.86 + (i - (lines.length - 1)) * size * 1.3));
    ctx.restore();
  }
  if (f.dark > 0) { ctx.fillStyle = `rgba(5,3,10,${f.dark})`; ctx.fillRect(0, 0, w, h); }
}
