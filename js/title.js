// Splash and home screen over a living 3D corridor (js/engine/homeScene.js).
//
//   splash   the title, "press any key" (this press also unlocks audio, which browsers block until a gesture)
//   home     Continue / Begin or New game / Chapters / Settings / Credits (items come from ui/menuModel.js)
//   views    settings, chapters, credits, and a confirmation before an existing save is erased
//
//   const title = showTitle({ renderer, saved, store, audio, onStart, onContinue, onChapter, onPrologue? });
//   title.dispose()
// Starting anything calls the handler immediately, so the first-person view is reached well inside 3 s (Req 17.4).
import { buildSettingsPanel } from './ui/settingsPanel.js';
import { menuItems, continueSummary, chapterList, stepFocus } from './ui/menuModel.js';
import { createHomeScene } from './engine/homeScene.js';
import { CREDITS } from './data/credits.js';

const el = (tag, cls, text, parent) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
};

export function showTitle({ renderer, saved = null, store, audio, onStart, onContinue, onChapter, onPrologue, parent } = {}) {
  const host = parent || document.getElementById('app') || document.body;
  const state = saved && saved.ok ? saved.state : null;
  const settings = store ? store.get() : {};
  const reduceMotion = !!settings.reduceMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

  const root = el('section', 'fp-home is-splash');
  root.id = 'fp-title';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'The Extra Room');
  if (reduceMotion) root.classList.add('calm');
  host.appendChild(root);

  // ---- the world behind the menu ----
  let scene = null;
  let offFocus = null;
  if (renderer) {
    try {
      scene = createHomeScene({ renderer, reduceMotion });
      let f = 0;
      offFocus = renderer.onFrame((dt) => { f += ((root.classList.contains('is-splash') ? 0 : 1) - f) * Math.min(1, dt * 1.5); scene.setFocus(f); });
    } catch (e) { console.warn('[title] the 3D backdrop could not be built; using a plain background.', e); scene = null; }
  }

  // ---- brand ----
  el('div', 'fp-vignette', null, root);
  const brand = el('header', 'fp-brand', null, root);
  el('span', 'fp-brand-the', 'The', brand);
  const extra = el('h1', 'fp-brand-extra', 'Extra', brand);
  extra.setAttribute('aria-label', 'The Extra Room');
  el('span', 'fp-brand-room', 'Room', brand);
  el('p', 'fp-tagline', 'Five floors. Five keys. One room that is not on the plan.', brand);

  const cta = el('p', 'fp-cta', 'Press any key', root);
  const menu = el('nav', 'fp-menu', null, root);
  menu.setAttribute('aria-label', 'Main menu');
  const sub = el('div', 'fp-sub-view hidden', null, root);
  el('footer', 'fp-foot', 'Headphones recommended', root);

  let view = 'splash';
  let disposed = false;

  const begin = (fn) => () => { if (audio) audio.init(); dispose(); if (fn) fn(); };

  // ---- views ----
  function renderMenu() {
    menu.textContent = '';
    const items = menuItems({ hasSave: !!state, currentLevel: state ? state.currentLevel : 1, hasPrologue: typeof onPrologue === 'function' });
    for (const it of items) {
      const b = el('button', 'fp-menu-btn', null, menu);
      b.type = 'button';
      b.dataset.id = it.id;
      el('span', 'lbl', it.label, b);
      if (it.id === 'continue') el('span', 'note', continueSummary(state), b);
      b.addEventListener('click', () => choose(it.id));
    }
  }

  function choose(id) {
    if (id === 'continue') begin(onContinue)();
    else if (id === 'new') { if (state) setView('confirm'); else begin(onStart)(); }
    else if (id === 'prologue') begin(onPrologue)();
    else setView(id);
  }

  function closeButton(label = 'Back') {
    const b = el('button', 'btn', label);
    b.type = 'button';
    b.addEventListener('click', () => setView('home'));
    return b;
  }

  function renderSubView(v) {
    sub.textContent = '';
    const card = el('div', 'fp-card fp-sub-card', null, sub);
    if (v === 'settings') {
      el('h2', 'fp-heading', 'Settings', card);
      card.append(buildSettingsPanel({ store, audio }), closeButton());
    } else if (v === 'credits') {
      el('h2', 'fp-heading', 'Credits', card);
      for (const c of CREDITS) {
        const g = el('div', 'fp-credit', null, card);
        el('h3', 'fp-sub', c.heading, g);
        for (const line of c.lines) el('p', 'fp-credit-line', line, g);
      }
      card.appendChild(closeButton());
    } else if (v === 'confirm') {
      el('h2', 'fp-heading', 'Start over?', card);
      el('p', 'fp-text', 'This erases your saved progress and begins again at Level 1.', card);
      const yes = el('button', 'btn danger', 'Erase and begin', card);
      yes.type = 'button';
      yes.addEventListener('click', begin(onStart));
      card.appendChild(closeButton('Keep my save'));
    } else if (v === 'chapters') {
      el('h2', 'fp-heading', 'Chapters', card);
      el('p', 'fp-text', 'Go back to a level you have reached. Your keys and clues stay with you.', card);
      const grid = el('div', 'fp-chapters', null, card);
      for (const c of chapterList(state)) {
        const b = el('button', `fp-chapter ${c.status}`, null, grid);
        b.type = 'button';
        b.disabled = !c.open;
        el('span', 'fp-chapter-n', String(c.n), b);
        el('span', 'fp-chapter-name', c.name, b);
        el('span', 'fp-chapter-state', ({ done: 'Finished', current: 'You are here', revisit: 'Go back', locked: 'Not reached' })[c.status] + (c.hasKey ? ' · key' : ''), b);
        if (c.open) b.addEventListener('click', begin(c.status === 'current' ? onContinue : () => onChapter && onChapter(c.n)));
      }
      card.appendChild(closeButton());
    }
    const first = card.querySelector('button:not(:disabled)');
    if (first) first.focus();
  }

  function setView(v) {
    view = v;
    root.classList.toggle('is-splash', v === 'splash');
    root.classList.toggle('is-home', v === 'home');
    root.classList.toggle('has-sub', !['splash', 'home'].includes(v));
    sub.classList.toggle('hidden', ['splash', 'home'].includes(v));
    menu.classList.toggle('hidden', v === 'splash');
    cta.classList.toggle('hidden', v !== 'splash');
    if (v === 'home') {
      renderMenu();
      const first = menu.querySelector('button');
      if (first) first.focus();
    } else if (v !== 'splash') renderSubView(v);
  }

  // ---- input ----
  function onKey(e) {
    if (disposed) return;
    if (view === 'splash') {
      if (['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'F5', 'F12'].includes(e.key)) return;
      e.preventDefault();
      enterHome();
      return;
    }
    if (e.key === 'Escape' && view !== 'home') { e.preventDefault(); setView('home'); return; }
    if (view === 'home' && ['ArrowDown', 'ArrowUp', 's', 'w', 'S', 'W'].includes(e.key)) {
      const btns = [...menu.querySelectorAll('button')];
      if (!btns.length) return;
      const cur = btns.indexOf(document.activeElement);
      const dir = e.key === 'ArrowDown' || e.key.toLowerCase() === 's' ? 1 : -1;
      e.preventDefault();
      btns[stepFocus(cur < 0 ? 0 : cur, dir, btns.length)].focus();
    }
  }
  function onSplashClick() { if (view === 'splash') enterHome(); }

  function enterHome() {
    if (audio) {
      audio.init();
      try { audio.startLevel(1); audio.enterRoom('corridor', 2); audio.startMusic('menu', 'menu'); } catch { /* audio is optional */ }
    }
    setView('home');
  }

  window.addEventListener('keydown', onKey);
  root.addEventListener('pointerdown', onSplashClick);

  function dispose() {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('keydown', onKey);
    if (offFocus) offFocus();
    if (scene) scene.dispose();
    if (root.parentNode) root.parentNode.removeChild(root);
  }

  setView('splash');
  return { dispose, element: root };
}
