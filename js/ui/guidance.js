// First-run controls hint (Req 16.9, 2.x) and the low-graphics offer dialog (Req 19.3).
//
//   showControlsHint({ store, parent? })        shown on the first run only, for at most 8 s or until the
//                                              first movement key press, whichever is sooner. Returns { dismiss }.
//   bindLowGraphicsOffer({ renderer, store })   listens for the renderer's 'offerlowgraphics' event and asks
//                                              the Player; "Switch" sets quality low, "Keep" re-arms the monitor.
//                                              Enter accepts, N declines. Returns an unbind function.
export const HINT_MAX_SECONDS = 8;
export const MOVE_CODES = Object.freeze(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export const HINT_LINES = Object.freeze([
  ['W A S D', 'Move'],
  ['Mouse', 'Look'],
  ['Shift', 'Run'],
  ['E', 'Interact'],
  ['Tab', 'Blueprint'],
  ['N', 'Notebook'],
  ['B', 'Briefing'],
  ['Escape', 'Pause'],
]);

export function showControlsHint({ store, parent, seconds = HINT_MAX_SECONDS } = {}) {
  if (store && store.get().hintSeen) return { dismiss() {} };
  if (store) store.set({ hintSeen: true });
  const host = parent || document.getElementById('app') || document.body;
  const box = document.createElement('div');
  box.id = 'fp-hint';
  box.setAttribute('role', 'status');
  HINT_LINES.forEach(([k, d]) => {
    const item = document.createElement('span');
    item.className = 'fp-hint-item';
    const kbd = document.createElement('kbd'); kbd.textContent = k;
    item.append(kbd, document.createTextNode(' ' + d));
    box.appendChild(item);
  });
  host.appendChild(box);

  let done = false;
  let timer = 0;
  const onKey = (e) => { if (MOVE_CODES.includes(e.code)) dismiss(); };
  function dismiss() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    window.removeEventListener('keydown', onKey);
    if (box.parentNode) box.parentNode.removeChild(box);
  }
  window.addEventListener('keydown', onKey);
  timer = setTimeout(dismiss, Math.min(seconds, HINT_MAX_SECONDS) * 1000);
  return { dismiss };
}

/** Overlays the offer must never cover or steal keys from. */
const BUSY_SELECTORS = ['#fp-title', '#fp-prologue', '#fp-arrival', '#ld-view', '#fp-wake', '#cs-view:not(.hidden)', '#ex-view:not(.hidden)', '#notebook:not(.hidden)', '#fp-pause:not(.hidden)', '.bp-view[style*="opacity: 1"]', '#final-ending'];
export const OFFER_SECONDS = 14;     // the card goes away on its own (that counts as "keep")

/** Pure: may the offer be shown now? Not over another panel, and not in the first seconds of play, when shaders compile. */
export function canOffer({ busy, secondsPlaying, quality }) {
  return !busy && quality !== 'low' && secondsPlaying >= 20;
}

export function bindLowGraphicsOffer({ renderer, store, parent } = {}) {
  const host = parent || document.getElementById('app') || document.body;
  let box = null, pending = false, poll = 0, autoClose = 0;
  const started = performance.now();
  const busy = () => BUSY_SELECTORS.some((s) => document.querySelector(s));

  function close() {
    window.removeEventListener('keydown', onKey, true);
    clearTimeout(autoClose);
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = null;
  }
  function accept() { close(); if (store) store.set({ quality: 'low' }); else renderer.setQuality('low'); }
  function decline() { close(); renderer.resetFpsMonitor(); }
  function onKey(e) {
    // Enter only, and only while nothing else is open: N and Escape belong to the game
    if (e.code === 'Enter' && !busy()) { e.preventDefault(); e.stopImmediatePropagation(); accept(); }
  }

  function tryOffer() {
    if (!pending) return;
    if (!canOffer({ busy: busy(), secondsPlaying: (performance.now() - started) / 1000, quality: renderer.getQuality() })) return;
    pending = false; clearInterval(poll); poll = 0;
    show();
  }

  function offer() {
    if (box || pending || renderer.getQuality() === 'low') return;
    pending = true;
    tryOffer();
    if (pending && !poll) poll = setInterval(tryOffer, 2000);
  }

  function show() {
    box = document.createElement('div');
    box.id = 'fp-lowgfx';
    box.className = 'fp-card';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-label', 'Low graphics');
    const p = document.createElement('p');
    p.className = 'fp-text';
    p.textContent = 'The game is running slowly. Switch to low graphics?';
    const row = document.createElement('div');
    row.className = 'fp-actions';
    const yes = document.createElement('button'); yes.type = 'button'; yes.className = 'btn'; yes.textContent = 'Switch (Enter)';
    const no = document.createElement('button'); no.type = 'button'; no.className = 'ghost'; no.textContent = 'Keep';
    yes.addEventListener('click', accept);
    no.addEventListener('click', decline);
    row.append(yes, no);
    box.append(p, row);
    host.appendChild(box);
    window.addEventListener('keydown', onKey, true);
    autoClose = setTimeout(decline, OFFER_SECONDS * 1000);
  }

  const handler = () => offer();
  renderer.events.addEventListener('offerlowgraphics', handler);
  return () => { renderer.events.removeEventListener('offerlowgraphics', handler); clearInterval(poll); close(); };
}
