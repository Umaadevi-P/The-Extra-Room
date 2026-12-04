// Briefing card: shown when a Level begins and again on B. It says where the player is, what is wrong with the
// building, what is on this Level, and which tools help. Same overlay pattern as the examination view: movement
// pauses and the pointer is released while it is open. Closes on Enter, E, B, Escape or the button.
//
//   const view = createBriefingView({ getBriefing, canOpen, onOpen, onClose });
//   view.open({ force? })  view.close()  view.isOpen()  view.dispose()
//   `force` skips the paused check (the pause menu and the level start open it while the game is paused).
// getBriefing() returns the object built by caseFile.briefingFor().

function mk(tag, cls, parent, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

/** One line about the Level the player has just finished. */
export function previousLine(p) {
  if (!p) return '';
  return `Level ${p.levelId} done: ${p.rooms.n} of ${p.rooms.of} rooms checked, ${p.clues.n} of ${p.clues.of} clues found. Keys held: ${p.keys} of 5.`;
}

export function createBriefingView({ getBriefing, canOpen, onOpen, onClose, parent } = {}) {
  parent = parent || document.getElementById('app') || document.body;
  const root = mk('div', 'cs-view hidden', parent);
  root.id = 'cs-view';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'cs-heading');
  let opened = false;

  function render(b) {
    root.textContent = '';
    const card = mk('div', 'cs-card', root);
    mk('p', 'cs-kicker', card, b.heading);
    const h = mk('h2', 'cs-name', card, b.name);
    h.id = 'cs-heading';
    if (b.arrival) mk('p', 'cs-arrival', card, b.arrival);
    if (b.mother) mk('p', 'cs-mother', card, `MOTHER: ${b.mother}`);
    if (b.previous) mk('p', 'cs-prev', card, previousLine(b.previous));
    if (b.premise) mk('p', 'cs-premise', card, b.premise);
    const facts = mk('ul', 'cs-facts', card);
    b.facts.forEach((f) => mk('li', null, facts, f));
    if (b.people && b.people.length) {
      mk('h3', 'cs-sub', card, 'Other people here');
      const ul = mk('ul', 'cs-people', card);
      b.people.forEach((p) => mk('li', null, ul, `${p.name}${p.title ? `, ${p.title}` : ''}`));
    }
    mk('h3', 'cs-sub', card, 'What helps');
    const tools = mk('dl', 'cs-tools', card);
    b.tools.forEach((t) => { mk('dt', null, tools).appendChild(mk('kbd', null, null, t.key)); mk('dd', null, tools, t.text); });
    const foot = mk('div', 'cs-foot', card);
    const btn = mk('button', 'cs-close', foot, 'Begin');
    btn.type = 'button';
    btn.addEventListener('click', () => api.close());
    mk('span', 'cs-hint', foot, 'Enter or Esc');
    return btn;
  }

  const api = {
    root,
    isOpen: () => opened,
    open(o = {}) {
      if (opened || (canOpen && !canOpen(!!o.force))) return false;
      opened = true;
      const btn = render(getBriefing());
      root.classList.remove('hidden');
      btn.focus({ preventScroll: true });
      if (onOpen) onOpen();
      return true;
    },
    close() {
      if (!opened) return false;
      opened = false;
      root.classList.add('hidden');
      root.textContent = '';
      if (onClose) onClose();                      // inside the key press or click, so pointer lock can be re-acquired
      return true;
    },
    dispose() {
      window.removeEventListener('keydown', onKey, true);
      root.remove();
      opened = false;
    },
  };

  function onKey(e) {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (opened) {
      if (['Escape', 'Enter', 'KeyE', 'KeyB', 'Space'].includes(e.code)) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) api.close();
      }
      return;
    }
    if (e.code === 'KeyB' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (api.open()) { e.preventDefault(); e.stopImmediatePropagation(); }
    }
  }
  window.addEventListener('keydown', onKey, true);
  return api;
}
