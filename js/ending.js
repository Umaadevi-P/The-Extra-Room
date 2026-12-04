// The final exit and the ending: five keys open the last door, the walk out, the epilogue film, the stats and the credits.
// There is no choice at the end. Ari leaves with Juno and Bram, and Mother lets them go.
import { OCCUPANTS, PHOTO, PLAYER_NAME, ENDING, MOTHER } from './data/story.js';
import { CREDITS } from './data/credits.js';
import { recordCompletion } from './saveSystem.js';
import { createEpilogueController, drawEpilogue, formatStats } from './epilogue.js';

// ---------------------------------------------------------------------------------------------
// Final exit door, escape route and ending content (Req 11.1 to 11.6). Everything above the DOM
// section is pure and runs in Node.
// ---------------------------------------------------------------------------------------------

export const TOTAL_KEYS = 5;

/** Pure: Levels (1-based) whose Key has not been collected. */
export function missingKeyLevels(state) {
  const keys = (state && Array.isArray(state.collectedKeys)) ? state.collectedKeys : [];
  const out = [];
  for (let i = 0; i < TOTAL_KEYS; i++) if (keys[i] !== true) out.push(i + 1);
  return out;
}

/**
 * Pure: status of the Level 5 final exit door.
 * Unlocked only with all five Keys (Req 11.1). Otherwise locked, with a Prompt that states how many
 * Keys are still required and which ones (Req 11.3).
 * @returns {{ unlocked: boolean, required: number, missing: number[], prompt: string }}
 */
export function finalExitStatus(state) {
  const missing = missingKeyLevels(state);
  const required = missing.length;
  if (required === 0) return { unlocked: true, required: 0, missing, prompt: 'Open the exit' };
  const names = missing.map((l) => `Level ${l}`).join(', ');
  const prompt = `Locked. ${required} ${required === 1 ? 'Key' : 'Keys'} still required (${names}).`;
  return { unlocked: false, required, missing, prompt };
}

/**
 * Pure: try to open the final exit door. Returns { opened, status, sequence }, where `sequence` is a
 * new escape sequence when the door opened (Req 11.2) and null otherwise.
 */
export function openFinalExit(state, route) {
  const status = finalExitStatus(state);
  if (!status.unlocked) return { opened: false, status, sequence: null };
  return { opened: true, status, sequence: createEscapeSequence(route) };
}

/** Default physical route out: through the door, along a hall, down to the street (metres, y up). */
export const DEFAULT_ESCAPE_ROUTE = Object.freeze([
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 0, z: -3 },
  { x: 0, y: 0, z: -9 },
  { x: 2, y: -1.5, z: -13 },
  { x: 2, y: -3, z: -17 },
  { x: 2, y: -3, z: -24 },
]);

export const ESCAPE_SPEED = 1.6; // m/s, the walking speed (Req 2.4)

/**
 * Pure: a walk-through sequence along `route` (array of {x,y,z}, at least two points).
 * advance(dt) moves the Player along the route; the sequence ends at the last waypoint.
 */
export function createEscapeSequence(route = DEFAULT_ESCAPE_ROUTE, speed = ESCAPE_SPEED) {
  const pts = Array.isArray(route) && route.length >= 2 ? route : DEFAULT_ESCAPE_ROUTE;
  const lens = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, (pts[i].y || 0) - (pts[i - 1].y || 0), pts[i].z - pts[i - 1].z);
    lens.push(l); total += l;
  }
  let dist = 0;
  const at = () => {
    let d = Math.min(dist, total), i = 0;
    while (i < lens.length - 1 && d > lens[i]) { d -= lens[i]; i++; }
    const a = pts[i], b = pts[i + 1], f = lens[i] > 0 ? Math.min(1, d / lens[i]) : 1;
    return {
      x: a.x + (b.x - a.x) * f,
      y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * f,
      z: a.z + (b.z - a.z) * f,
      heading: Math.atan2(-(b.x - a.x), -(b.z - a.z)),
    };
  };
  return {
    total,
    get distance() { return Math.min(dist, total); },
    get done() { return dist >= total; },
    position: at,
    advance(dt) { if (Number.isFinite(dt) && dt > 0) dist = Math.min(total, dist + dt * speed); return at(); },
  };
}

/**
 * Pure: ending text resolved from the cast and photograph content in js/data/story.js (Req 11.4).
 * Returns { title, lines: string[], photo: { sister, brother, back: string[] }, survivors: string[] }.
 */
export function buildEndingContent(occupants = OCCUPANTS, photo = PHOTO, playerName = PLAYER_NAME) {
  const cast = Object.values(occupants || {});
  const names = cast.map((o) => o.name);
  // the walk out (data/story.js ENDING), then a word for the people who were in the building with you
  const lines = [...ENDING.lines];
  if (names.length) lines.push(`${names.length} other people were in the building. Some were tired, some were afraid, and some were the Count's, and never people at all.`);
  lines.push(`${playerName}, ${photo && photo.sister ? photo.sister : 'Juno'} and ${photo && photo.brother ? photo.brother : 'Bram'} are not on any register now.`);
  return { title: ENDING.title, lines, photo: photo || null, survivors: names };
}

/** Pure: the options offered once the ending is dismissed (Req 11.5). */
export const ENDING_OPTIONS = Object.freeze([
  Object.freeze({ id: 'title', label: 'Return to title' }),
  Object.freeze({ id: 'newGame', label: 'New game' }),
]);

/**
 * Pure: record that the game is completed (Req 11.6). Returns true if the record was written.
 * `storage` is injectable (defaults to localStorage inside saveSystem).
 */
export function completeGame(storage) {
  return recordCompletion(storage);
}

// ---- DOM overlay for the ending screen (browser only) ----

/**
 * Show the ending overlay. Records completion immediately (Req 11.6), prints the story lines, and
 * once dismissed offers return-to-title and new-game buttons (Req 11.5).
 * @param {{ onTitle?: Function, onNewGame?: Function, storage?: Storage, parent?: HTMLElement, content?: object }} opts
 * @returns {{ el: HTMLElement, dismiss: Function, close: Function }}
 */
export function showEndingScreen({ onTitle, onNewGame, storage, parent, content, state = null, audio = null } = {}) {
  completeGame(storage);
  const c = content || buildEndingContent();
  const doc = globalThis.document;
  const root = doc.createElement('div');
  root.id = 'final-ending';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Ending');
  (parent || doc.getElementById('app') || doc.body).appendChild(root);
  const close = () => { cleanup(); if (root.parentNode) root.parentNode.removeChild(root); };
  const handlers = { title: onTitle, newGame: onNewGame };

  // ---- 1. the epilogue film ----
  const canvas = doc.createElement('canvas');
  canvas.className = 'end-film';
  const skip = doc.createElement('button');
  skip.type = 'button'; skip.className = 'ghost fp-skip'; skip.innerHTML = 'Skip <kbd>Space</kbd>';
  root.append(canvas, skip);
  const ctx = canvas.getContext('2d');
  const size = () => { canvas.width = root.clientWidth || innerWidth; canvas.height = root.clientHeight || innerHeight; };
  size();
  let raf = 0, last = performance.now(), stopped = false;
  if (audio) { try { audio.startMusic(5, 'reveal'); } catch { /* sound is optional */ } }
  const ctl = createEpilogueController({ onDone: () => showCredits() });
  const loop = (now) => {
    if (stopped) return;
    const dt = Math.min(0.5, Math.max(0, (now - last) / 1000)); last = now;
    if (ctl.update(dt)) return;
    drawEpilogue(ctx, canvas.width, canvas.height, ctl.frame());
    raf = requestAnimationFrame(loop);
  };
  const onKey = (e) => { if (['Space', 'Enter', 'Escape'].includes(e.code) && !ctl.finished) { e.preventDefault(); e.stopImmediatePropagation(); ctl.skip(); } };
  skip.addEventListener('click', () => ctl.skip());
  doc.defaultView.addEventListener('keydown', onKey, true);
  doc.defaultView.addEventListener('resize', size);
  raf = requestAnimationFrame(loop);
  function cleanup() {
    stopped = true; cancelAnimationFrame(raf);
    doc.defaultView.removeEventListener('keydown', onKey, true);
    doc.defaultView.removeEventListener('resize', size);
  }

  // ---- 2. what it took, who made it, and the way back to the start ----
  function showCredits() {
    cleanup();
    root.textContent = '';
    root.classList.add('end-credits');
    const page = doc.createElement('div'); page.className = 'end-page';
    const h = doc.createElement('h1'); h.className = 'end-title'; h.textContent = c.title;
    const mother = doc.createElement('p'); mother.className = 'end-mother'; mother.textContent = `MOTHER: ${MOTHER.letGo}`;
    const closing = doc.createElement('p'); closing.className = 'end-closing'; closing.textContent = c.lines[c.lines.length - 1];
    page.append(h, mother, closing);
    if (state) {
      const dl = doc.createElement('dl'); dl.className = 'end-stats';
      for (const s of formatStats(state)) { const dt = doc.createElement('dt'); dt.textContent = s.label; const dd = doc.createElement('dd'); dd.textContent = s.value; dl.append(dt, dd); }
      page.appendChild(dl);
    }
    const roll = doc.createElement('div'); roll.className = 'end-roll';
    for (const g of CREDITS) {
      const sec = doc.createElement('section');
      const hh = doc.createElement('h3'); hh.textContent = g.heading; sec.appendChild(hh);
      for (const l of g.lines) { const p = doc.createElement('p'); p.textContent = l; sec.appendChild(p); }
      roll.appendChild(sec);
    }
    page.appendChild(roll);
    const btns = doc.createElement('div'); btns.className = 'end-actions';
    for (const o of ENDING_OPTIONS) {
      const b = doc.createElement('button');
      b.type = 'button'; b.dataset.option = o.id; b.textContent = o.label; b.className = o.id === 'title' ? 'btn big' : 'btn';
      b.addEventListener('click', () => { close(); if (typeof handlers[o.id] === 'function') handlers[o.id](); });
      btns.appendChild(b);
    }
    page.appendChild(btns);
    root.appendChild(page);
    const first = btns.querySelector('button'); if (first) first.focus({ preventScroll: true });
    root.scrollTop = 0;                                   // start at the title and the stats, not at the buttons
  }
  return { el: root, dismiss: close, close, skipFilm: () => ctl.skip() };
}
