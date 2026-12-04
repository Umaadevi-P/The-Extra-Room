// Examination_View (Requirements 5.1, 5.2, 5.3, 5.4, 5.7, 5.8): a custom DOM overlay composited over the
// WebGL canvas. Shows an enlarged illustration plus an observation of at most 40 words, or a character's
// lines. The backdrop is translucent so the world stays visible, and the view never touches the render loop.
// Pure DOM/CSS; no three.js import and no browser dialogs.
//
// API (for interactables.js / game.js):
//   const view = createExaminationView(parent, { getState, setState, getOccupants, getRound, getContext, onOpen, onClose });
//   getWitness(def, occupant) -> [{ speaker, text, head, fact, index }] extra lines a person says about the rooms
//   getContext(def) -> { levelId, floorIndex, title, clueText } used to pin the notebook entry for a clue or a conversation.
//   view.open(def)   def: InteractableDef (+ optional title, observation, illustration). Returns true if opened.
//   view.close()     closes immediately (well under 0.2 s). Returns true if it was open.
//   view.isOpen()    true while visible. Game should skip movement input while this is true.
//   view.dispose()
// Closes on E, Escape (captured so the pause menu does not also react) or the close control.
import { limitWords } from './hud.js';
import { recordClue, addFinding, recordMet, recordStatement, completeObjective } from '../progressionManager.js';
import { characterLines } from '../dialogue.js';
import { OCCUPANTS, ALL_PHOTOS } from '../data/story.js';

export const MAX_OBSERVATION_WORDS = 40;

/** Observation text actually displayed: trimmed to at most 40 words (Req 5.1). */
export function observationFor(def) {
  return limitWords(def && def.observation ? def.observation : '', MAX_OBSERVATION_WORDS);
}

/**
 * Pure: apply the Clue rule of Req 5.4 to a ProgressionState. Returns the (possibly new) state.
 * Characters and non-clue Interactables leave the state unchanged.
 */
export function applyExamination(state, def, ctx = {}) {
  if (!state || !def || !def.clueId) return state;
  const found = recordClue(state, def.clueId);
  // Pin the clue in the notebook. The Level's own clue text wins over the short observation shown in the view.
  return addFinding(found, {
    id: `clue:${def.clueId}`, title: def.title || ctx.title || 'Clue', text: ctx.clueText || observationFor(def), type: 'find',
    levelId: ctx.levelId, floorIndex: ctx.floorIndex,
  });
}

/** Objective ids that record which family memories and photographs have been found (kept with the save). */
export const memoryId = (revealId) => `memory:${revealId}`;
export const photoId = (id) => `photo:${id}`;
export const PHOTO_FOUND = 'photo_found';

/**
 * Pure: a family document or photograph was read. It is filed in the notebook (Clues board for documents, the Photo tab for
 * photographs) and remembered for the stats screen. Reading it twice changes nothing.
 */
export function applyStory(state, def, ctx = {}) {
  if (!state || !def || !(def.reveal || def.storyPhoto)) return state;
  let s = state;
  if (def.reveal) {
    s = completeObjective(s, memoryId(def.reveal));
    s = addFinding(s, { id: `story:${def.reveal}`, title: def.title || 'Found', text: def.observation || '', type: 'story', levelId: ctx.levelId, floorIndex: ctx.floorIndex });
  } else {
    const p = ALL_PHOTOS.find((x) => x.id === def.storyPhoto);
    s = completeObjective(completeObjective(s, PHOTO_FOUND), photoId(def.storyPhoto));
    if (p) s = addFinding(s, { id: `story:${p.id}`, title: 'Photograph', text: `${p.caption} ${p.detail}`, type: 'photo', levelId: ctx.levelId, floorIndex: ctx.floorIndex });
  }
  return s;
}

export const STATEMENT_HEADS = Object.freeze(['First words', 'About themselves', 'Did they see me?', 'Anything strange?', 'The time']);

/** Pure: note that a character was spoken to and keep what they said, for the notebook's People pages. */
export function applyConversation(state, characterId, lines, ctx = {}) {
  if (!state || !characterId || !Array.isArray(lines)) return state;
  const levelId = Number.isInteger(ctx.levelId) ? ctx.levelId : state.currentLevel;
  let s = recordMet(state, characterId, levelId);
  lines.forEach((l, i) => {
    // lines that carry a `fact` are claims about the rooms the player can check; they are keyed from 100 up
    s = recordStatement(s, `${levelId}:${characterId}:${Number.isInteger(l.index) ? l.index : i}`, {
      head: l.head || STATEMENT_HEADS[i] || 'Said', text: l.text, levelId, fact: l.fact || '',
    });
  });
  return s;
}

const SVG_OPEN = '<svg viewBox="0 0 200 140" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">';
const ART = {
  book: '<rect x="35" y="25" width="130" height="90" rx="4"/><path d="M100 25v90M50 45h35M50 60h35M50 75h30M115 45h35M115 60h35M115 75h25"/>',
  photo: '<rect x="45" y="20" width="110" height="100" rx="3"/><rect x="58" y="33" width="84" height="62"/><circle cx="85" cy="55" r="9"/><path d="M58 90l28-22 22 16 14-10 20 16"/>',
  note: '<path d="M50 20h100v100H50z"/><path d="M65 42h70M65 58h70M65 74h55M65 90h40"/>',
  clock: '<circle cx="100" cy="70" r="48"/><path d="M100 70V38M100 70l22 12M100 26v6M100 108v6M56 70h6M138 70h6"/>',
  drawer: '<rect x="40" y="25" width="120" height="90" rx="3"/><path d="M40 70h120M88 47h24M88 93h24"/>',
  switch: '<rect x="75" y="25" width="50" height="90" rx="6"/><path d="M100 45v30"/><circle cx="100" cy="95" r="5"/>',
  door: '<rect x="62" y="15" width="76" height="115" rx="2"/><circle cx="125" cy="75" r="4"/><path d="M75 30h50M75 62h50"/>',
  generic: '<rect x="50" y="30" width="100" height="80" rx="6"/><path d="M50 60h100"/>',
};
export function illustrationSvg(kind) {
  return SVG_OPEN + (ART[kind] || ART.generic) + '</svg>';
}

function mk(tag, cls, parent, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

export function createExaminationView(parent, opts = {}) {
  parent = parent || document.getElementById('app') || document.body;
  const root = mk('div', 'ex-view hidden', parent);
  root.id = 'ex-view';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'ex-title');
  const card = mk('div', 'ex-card', root);
  const art = mk('div', 'ex-art', card);
  const body = mk('div', 'ex-body', card);
  const title = mk('h2', 'ex-title', body);
  title.id = 'ex-title';
  const text = mk('p', 'ex-text', body);
  const lines = mk('div', 'ex-lines', body);
  const foot = mk('div', 'ex-foot', body);
  const closeBtn = mk('button', 'ex-close', foot, 'Close');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close');
  const hint = mk('span', 'ex-hint', foot);
  const HINT_OBJECT = '<kbd>E</kbd> or <kbd>Esc</kbd> &middot; drag to turn';
  const HINT_PHOTO = '<kbd>F</kbd> turn it over &middot; <kbd>E</kbd> or <kbd>Esc</kbd>';
  hint.innerHTML = HINT_OBJECT;

  let opened = false;
  let current = null;

  let artCleanup = null;
  let flipPhoto = null;
  /** The object itself (3D, via opts.renderArt) when the game can show it, else the line drawing. */
  function showArt(def) {
    if (artCleanup) { try { artCleanup(); } catch { /* ignore */ } artCleanup = null; }
    hint.innerHTML = def.storyPhoto ? HINT_PHOTO : HINT_OBJECT;
    art.classList.remove('ex-art-photo');
    if (def.storyPhoto && opts.renderPhoto) {
      try {
        const r = opts.renderPhoto(def, art);
        if (r) { artCleanup = r.cleanup || null; flipPhoto = r.flip || null; art.classList.add('ex-art-photo'); art.classList.remove('ex-art-3d'); return; }
      } catch { /* fall through to the object */ }
    }
    flipPhoto = null;
    let done = false;
    if (opts.renderArt) {
      try { const r = opts.renderArt(def, art); if (r) { artCleanup = typeof r === 'function' ? r : null; done = true; } } catch { done = false; }
    }
    art.classList.toggle('ex-art-3d', done);
    if (!done) art.innerHTML = illustrationSvg(def.illustration || def.type);
  }

  /** Fill the card for `def`. Returns the character's spoken lines when `def` is a person, else null. */
  function build(def) {
    showArt(def);
    lines.textContent = '';
    const occ = def.dialogueId ? (opts.getOccupants ? opts.getOccupants() : OCCUPANTS)[def.dialogueId] : null;
    if (occ) {
      title.textContent = def.title || occ.name;
      text.textContent = occ.title || '';
      const st = opts.getState ? opts.getState() : null;
      const ls = [
        ...characterLines(occ, { round: opts.getRound ? opts.getRound() : 1, cluesFound: st ? st.cluesFound : null }),
        ...(opts.getWitness ? opts.getWitness(def, occ) : []),     // claims about the rooms, which may be wrong
      ];
      for (const l of ls) {
        const row = mk('p', 'ex-line', lines);
        mk('b', null, row, l.speaker + ': ');
        row.appendChild(document.createTextNode(l.text));
      }
      return ls;
    }
    title.textContent = def.title || '';
    text.textContent = observationFor(def);
    // documents read in their own hand: typed forms, handwriting, a child's crayon, chalk, a ruled ledger
    text.className = `ex-text${def.reveal ? ` ex-doc ex-doc-${def.docStyle || 'typed'}` : ''}`;
    if (def.storyPhoto) {
      const p = ALL_PHOTOS.find((x) => x.id === def.storyPhoto);
      if (p) mk('p', 'ex-detail', lines, p.detail);
    }
    return null;
  }

  const api = {
    root,
    isOpen: () => opened,

    /** Open for an InteractableDef. Records its Clue (if any) via getState/setState. */
    open(def) {
      if (opened || !def) return false;
      current = def;
      const spoken = build(def);
      if (opts.getState && opts.setState) {
        const ctx = opts.getContext ? opts.getContext(def) : {};
        const before = opts.getState();
        let after = before;
        if (def.clueId) after = applyExamination(after, def, ctx);
        if (def.reveal || def.storyPhoto) after = applyStory(after, def, ctx);
        if (spoken && def.dialogueId) after = applyConversation(after, def.dialogueId, spoken, ctx);
        if (after !== before) opts.setState(after);
      }
      opened = true;
      root.classList.remove('hidden');
      closeBtn.focus({ preventScroll: true });
      if (opts.onOpen) opts.onOpen(def);
      return true;
    },

    close() {
      if (!opened) return false;
      opened = false;
      root.classList.add('hidden'); // synchronous: control returns well inside 0.2 s (Req 5.3)
      if (artCleanup) { try { artCleanup(); } catch { /* ignore */ } artCleanup = null; }
      const def = current;
      current = null;
      if (opts.onClose) opts.onClose(def);
      return true;
    },

    dispose() {
      window.removeEventListener('keydown', onKey, true);
      root.remove();
    },
  };

  function onKey(e) {
    if (!opened) return;
    if (e.code === 'KeyF' && flipPhoto) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) flipPhoto(); return; }
    if (e.code === 'KeyE' || e.key === 'e' || e.key === 'E' || e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation(); // keep the pause menu / re-interaction from also reacting
      if (!e.repeat) api.close();
    }
  }
  window.addEventListener('keydown', onKey, true);
  closeBtn.addEventListener('click', () => api.close());
  return api;
}
