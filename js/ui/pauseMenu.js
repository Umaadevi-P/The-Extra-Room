// Pause menu (Req 16.5, 16.6, 16.7, 16.8, 15.5, 17.4): resume, settings, sound sliders (master, ambience,
// effects), restart with confirmation, and a visible key-reference list.
//
// API
//   const menu = createPauseMenu({ controls, audio, store, onRestart, parent? })
//   menu.open() / menu.close() / menu.isOpen() / menu.dispose()
// It opens when `controls` emits the pause event (Escape or lost pointer lock) and resumes through
// controls.resume() (a click is a user gesture, so pointer lock can be re-acquired).
// "Restart" asks for confirmation, then calls saveSystem.clear() and onRestart() (which starts Level 1).
import { PAUSE_EVENT } from '../engine/firstPersonControls.js';
import { clear as clearSave } from '../saveSystem.js';
import { buildSoundSliders, buildSettingsPanel } from './settingsPanel.js';

export const KEY_REFERENCE = Object.freeze([
  ['W A S D', 'Move'],
  ['Mouse', 'Look'],
  ['Shift', 'Run'],
  ['E', 'Interact or examine (twice on a plaque to claim)'],
  ['Tab', 'Blueprint, floor by floor'],
  ['V', 'In the blueprint: the real floor from above'],
  ['R', 'Survey the room you are in'],
  ['H', 'Ask for a hint (three in the whole game)'],
  ['F', 'Turn a photograph over'],
  ['N', 'Notebook: case, ledger, people, clues, photos'],
  ['B', 'Case briefing'],
  ['Escape', 'Pause or close'],
  ['M', 'Mute'],
]);

export function buildKeyReference() {
  const dl = document.createElement('dl');
  dl.className = 'fp-keys';
  KEY_REFERENCE.forEach(([k, d]) => {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = d;
    dl.append(dt, dd);
  });
  return dl;
}

function button(text, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

export function createPauseMenu({ controls, audio, store, onRestart, onNotebook, onBriefing, parent, storage } = {}) {
  const host = parent || document.getElementById('app') || document.body;
  const root = document.createElement('section');
  root.id = 'fp-pause';
  root.className = 'fp-overlay hidden';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Paused');
  host.appendChild(root);
  let opened = false;

  function show(v) {
    view = v;
    root.textContent = '';
    const card = document.createElement('div');
    card.className = 'fp-card';
    root.appendChild(card);
    const h = document.createElement('h2');
    h.className = 'fp-heading';
    card.appendChild(h);
    if (v === 'main') {
      h.textContent = 'Paused';
      const first = button('Resume', 'btn big', () => api.close());
      card.append(first, buildSoundSliders(audio));
      if (onBriefing) card.append(button('Case briefing (B)', 'btn', () => { api.close(true); onBriefing(); }));
      if (onNotebook) card.append(button('Notebook (N)', 'btn', () => { api.close(true); onNotebook(); }));
      card.append(button('Settings', 'btn', () => show('settings')), button('Restart', 'btn danger', () => show('confirm')));
      const kh = document.createElement('h3'); kh.className = 'fp-sub'; kh.textContent = 'Keys';
      card.append(kh, buildKeyReference());
      first.focus();
    } else if (v === 'settings') {
      h.textContent = 'Settings';
      card.append(buildSettingsPanel({ store, audio }), button('Back', 'btn', () => show('main')));
    } else {
      h.textContent = 'Restart?';
      const p = document.createElement('p');
      p.className = 'fp-text';
      p.textContent = 'This erases your saved progress and starts again at Level 1.';
      const yes = button('Erase and restart', 'btn danger', () => { clearSave(storage); api.close(true); if (onRestart) onRestart(); });
      card.append(p, yes, button('Cancel', 'btn', () => show('main')));
    }
  }

  const onPause = () => api.open();
  if (controls && controls.events) controls.events.addEventListener(PAUSE_EVENT, onPause);

  let view = 'main';
  let openedAt = 0;
  const onKey = (e) => {
    if (!opened || e.code !== 'Escape') return;
    if (e.timeStamp < openedAt) return;              // the same Escape press that paused the game must not also close the menu
    e.preventDefault();
    if (view === 'main') api.close(); else show('main');
  };
  window.addEventListener('keydown', onKey);

  const api = {
    isOpen: () => opened,
    open() {
      if (opened) return;
      opened = true;
      openedAt = typeof performance !== 'undefined' ? performance.now() : 0;
      show('main');
      root.classList.remove('hidden');
      if (controls && !controls.state.paused) controls.pause();
    },
    close(skipResume = false) {
      if (!opened) return;
      opened = false;
      root.classList.add('hidden');
      root.textContent = '';
      if (!skipResume && controls) controls.resume();
    },
    dispose() {
      if (controls && controls.events) controls.events.removeEventListener(PAUSE_EVENT, onPause);
      window.removeEventListener('keydown', onKey);
      if (root.parentNode) root.parentNode.removeChild(root);
      opened = false;
    },
  };
  return api;
}
