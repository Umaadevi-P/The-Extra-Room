// First-person shell: creates the renderer, offers continue / new game, and starts the game, which loads
// Floors from the level registry (Req 1.1, 6.10, 17.2, 17.3, 20.4). Title screen: js/title.js; pause menu: js/ui/pauseMenu.js (task 9.5).
// Also installs the top-level error handlers: on an uncaught error or unhandled rejection the state is
// saved and the Player is offered a reload (Req 19.5).
import { createRenderer } from './engine/renderer.js';
import { createGame } from './game.js';
import { load, clear } from './saveSystem.js';
import { getLevel } from './levelRegistry.js';
import { returnToLevel, createInitialState } from './progressionManager.js';
import { showPrologue, hasSeenPrologue, wakeUp } from './prologue.js';
import { AudioEngine } from './audio.js';
import { showTitle } from './title.js';
import { createPauseMenu } from './ui/pauseMenu.js';
import { createSettingsStore } from './ui/settings.js';
import { showControlsHint, bindLowGraphicsOffer } from './ui/guidance.js';

let renderer = null;
let game = null;
let entry = null;
let failed = false;

// ---- top-level error handling (Req 19.5) ----
function reportFatal(err) {
  if (failed) return;
  failed = true;
  try { console.error('[fatal]', err); } catch { /* ignore */ }
  try { if (game) game.saveNow(); } catch { /* saving must never mask the original error */ }
  try { if (game && game.controls) game.controls.setPaused(true); } catch { /* ignore */ }
  try { if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch { /* ignore */ }
  const box = document.createElement('div');
  box.id = 'fatal-error';
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-label', 'Something went wrong');
  box.style.cssText = 'position:fixed;inset:0;z-index:2000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:2rem;text-align:center;background:rgba(10,6,18,0.95);color:#f4e8d0;font:500 1.2rem/1.5 var(--body)';
  const p = document.createElement('p');
  p.textContent = 'Something went wrong. Your progress has been saved. Reload to continue.';
  p.style.maxWidth = '30em';
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = 'Reload';
  b.style.cssText = 'padding:10px 24px;background:transparent;color:#ffd36a;border:1px solid #ffd36a;font:inherit;cursor:pointer';
  b.addEventListener('click', () => location.reload());
  box.append(p, b);
  document.body.appendChild(box);
  b.focus();
}

window.addEventListener('error', (e) => {
  if (e && typeof e.message === 'string' && e.message.startsWith('ResizeObserver')) return;
  reportFatal(e && (e.error || e.message));
});
window.addEventListener('unhandledrejection', (e) => reportFatal(e && e.reason));

// ---- entry: title screen, game start, pause menu ----
let title = null;
let pauseMenu = null;
let audio = null;
const store = createSettingsStore();

function closeEntry() {
  if (title) { title.dispose(); title = null; }
  const sec = document.getElementById('fp-secret'); if (sec) sec.remove();
}

/** Hidden shortcut: a near-invisible dot at the bottom-left of the home screen. Starts a fresh game at Level 2, where people appear. */
function addSecretButton() {
  if (document.getElementById('fp-secret')) return;
  const b = document.createElement('button');
  b.id = 'fp-secret'; b.type = 'button'; b.title = 'Level 2'; b.setAttribute('aria-label', 'Secret: jump to Level 2');
  b.style.cssText = 'position:fixed;left:6px;bottom:6px;width:22px;height:22px;z-index:60;border:0;border-radius:50%;background:rgba(255,211,106,0.06);cursor:pointer;opacity:0.25';
  const jump = () => {
    const lvl = getLevel(2);
    const st = createInitialState(lvl.startFloor || 0, lvl.startPosition);
    st.currentLevel = 2; st.collectedKeys[0] = true; st.completedLevels.add(1);
    startGame(st);
  };
  b.addEventListener('click', jump);
  // Press B on the home screen. The button is removed with the title, so the key does nothing once a game starts.
  window.addEventListener('keydown', function onB(e) {
    if (!document.getElementById('fp-secret')) { window.removeEventListener('keydown', onB, true); return; }
    if (e.code !== 'KeyB' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    e.preventDefault(); e.stopImmediatePropagation(); jump();
  }, true);
  document.body.appendChild(b);
}

function disposeGame() {
  if (pauseMenu) { pauseMenu.dispose(); pauseMenu = null; }
  if (game) { game.dispose(); game = null; }
}

/** Play the prologue film over everything, then run `then`. The title is closed first so the film has the screen. */
function playPrologue(then) {
  closeEntry();
  showPrologue({ audio, store, onDone: then });
}

function startGame(savedState, { wake = false } = {}) {
  closeEntry();
  disposeGame();
  game = createGame({ renderer, canvas: document.getElementById('gl'), savedState, audio, settings: store });
  store.attach({ controls: game.controls, renderer });
  pauseMenu = createPauseMenu({
    controls: game.controls, audio, store,
    onRestart: () => { startGame(null); },       // the menu has already cleared the save; Level 1 starts fresh
    onNotebook: () => { if (game) game.openNotebook({ force: true }); },
    onBriefing: () => { if (game) game.openBriefing({ force: true }); },
  });
  showControlsHint({ store });
  game.controls.resume();                         // inside the click that started the game: re-acquires pointer lock
  if (wake) wakeUp({ controls: game.controls, renderer, calm: store.get().reduceMotion });
  game.events.addEventListener('endingchoice', (e) => {
    const choice = e.detail && e.detail.choice;
    disposeGame();
    if (choice === 'newGame') { clear(); startGame(null); } else showEntry();
  });
  window.__game = { renderer, game };
}

/** One-off message on the title screen, e.g. when an older save could not be kept. */
function showNotice(text, ms = 9000) {
  const n = document.createElement('div');
  n.id = 'fp-notice';
  n.setAttribute('role', 'status');
  n.textContent = text;
  (document.getElementById('app') || document.body).appendChild(n);
  setTimeout(() => n.remove(), ms);
}

function showEntry() {
  closeEntry();
  const saved = load();                            // missing or invalid data is discarded (Req 17.3)
  if (saved.legacyDiscarded) showNotice('The game has changed: your notebook, clues and people are now saved with your progress. An older save could not be kept, so you start again.');
  title = showTitle({
    renderer, saved,
    store, audio,
    onStart: () => {                                 // a new game: the film the first time, then the wake-up
      clear();
      const go = () => startGame(null, { wake: true });
      if (hasSeenPrologue()) go(); else playPrologue(go);
    },
    onPrologue: () => playPrologue(() => showEntry()),
    onContinue: () => startGame(saved.state),
    onChapter: (n) => {                              // go back to a level already reached; keys and clues are kept
      const lvl = getLevel(n);
      const r = lvl ? returnToLevel(saved.state, n, lvl.startFloor || 0, lvl.startPosition) : null;
      startGame(r && r.ok ? r.state : saved.state);
    },
  });
  addSecretButton();
}
function start() {
  renderer = createRenderer({ canvas: document.getElementById('gl') });
  if (!renderer) return;                          // WebGL missing: message already shown (Req 1.5)
  store.attach({ renderer });                     // apply the saved graphics quality before the first frame
  audio = new AudioEngine();
  audio.bindInput();                              // audio starts on the first click or key press (Req 15.7)
  bindLowGraphicsOffer({ renderer, store });      // Req 19.3
  renderer.start();
  window.__renderer = renderer;                   // for the browser smoke tests (tools/smoke.mjs)
  showEntry();
}

start();
