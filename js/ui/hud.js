// First-person HUD (Requirements 4.1, 4.3, 7.4, 10.1, 10.2, 16.1, 16.3, 16.4).
// Contains only: Reticle, Prompt, objective, Level indicator, five-slot Key indicator, Blueprint key hint, Notebook button.
// Pure DOM/CSS; no three.js import. Highlight works on any object exposing traverse() and meshes with materials.

export const MAX_OBJECTIVE_WORDS = 12;
export const KEY_SLOTS = 5;
export const MIN_REVEAL_S = 0.2;
export const MAX_REVEAL_S = 1.5;
const REVEAL_S_PER_CHAR = 0.03;

/** Trim text to at most `max` whitespace-separated words. */
export function limitWords(text, max = MAX_OBJECTIVE_WORDS) {
  const words = String(text == null ? '' : text).trim().split(/\s+/).filter(Boolean);
  return words.slice(0, max).join(' ');
}

/** Character-reveal duration in seconds, clamped to 0.2..1.5 (Req 16.3). */
export function revealDuration(length) {
  const d = (length || 0) * REVEAL_S_PER_CHAR;
  return Math.min(MAX_REVEAL_S, Math.max(MIN_REVEAL_S, d));
}

/** Prompt visibility rule: nothing for Props, Staircases or missing targets (Req 4.9, 7.4). */
export function promptFor(target) {
  if (!target || target.isProp || target.type === 'prop' || target.type === 'staircase') return '';
  return target.prompt ? String(target.prompt) : '';
}

const timers = new WeakMap();

/** Reveal text into `el` one character at a time over 0.2-1.5 s. Returns a cancel function. */
export function revealText(el, text) {
  const prev = timers.get(el);
  if (prev) prev();
  const str = String(text == null ? '' : text);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!str || reduced) { el.textContent = str; return () => {}; }
  const total = revealDuration(str.length) * 1000;
  const start = performance.now();
  let raf = 0, done = false;
  const step = (now) => {
    if (done) return;
    const t = Math.min(1, (now - start) / total);
    el.textContent = str.slice(0, Math.ceil(t * str.length));
    if (t < 1) raf = requestAnimationFrame(step); else done = true;
  };
  el.textContent = '';
  raf = requestAnimationFrame(step);
  const cancel = () => { done = true; cancelAnimationFrame(raf); timers.delete(el); };
  timers.set(el, cancel);
  return cancel;
}

function el(tag, id, cls, parent) {
  const n = document.createElement(tag);
  if (id) n.id = id;
  if (cls) n.className = cls;
  if (parent) parent.appendChild(n);
  return n;
}

export function createHud(parent) {
  parent = parent || document.getElementById('app') || document.body;
  const root = el('div', 'fp-hud', 'hidden', parent);
  root.setAttribute('aria-hidden', 'true');
  const reticle = el('div', 'fp-reticle', '', root);
  const prompt = el('div', 'fp-prompt', 'hidden', root);
  prompt.setAttribute('aria-live', 'polite');
  const top = el('div', 'fp-top', '', root);
  const level = el('div', 'fp-level', '', top);
  const keys = el('div', 'fp-keys', '', top);
  keys.setAttribute('aria-label', 'Keys collected');
  const strikesEl = el('div', 'fp-strikes', 'hidden', top);
  strikesEl.setAttribute('aria-label', 'Strikes');
  const pips = el('div', 'fp-pips', '', top);
  pips.setAttribute('aria-hidden', 'true');
  const memEl = el('div', 'fp-memories', 'hidden', top);
  let caseTimer = 0;
  const objective = el('div', 'fp-objective', '', root);
  const stepList = el('ol', 'fp-steps', 'hidden', root);
  stepList.setAttribute('aria-label', 'Case progress');
  const tip = el('div', 'fp-tip', 'hidden', root);
  tip.setAttribute('aria-live', 'polite');
  let tipTimer = 0;
  const noticeEl = el('div', 'fp-noticing', 'hidden', root);
  const captionEl = el('div', 'fp-caption', 'hidden', root);
  captionEl.setAttribute('aria-live', 'polite');
  let captionTimer = 0;
  let strict = false;
  const hint = el('div', 'fp-bphint', '', root);
  hint.innerHTML = '<kbd>Tab</kbd> Blueprint';
  const nbBtn = el('button', 'fp-nbhint', '', root);
  nbBtn.type = 'button';
  nbBtn.title = 'Notebook (N)';
  nbBtn.innerHTML = '<kbd>N</kbd> Notebook<i class="fp-dot" aria-hidden="true"></i>';

  const slots = [];
  for (let i = 0; i < KEY_SLOTS; i++) {
    const s = el('span', null, 'fp-key', keys);
    s.innerHTML = '<svg viewBox="0 0 40 16"><use href="#i-key"/></svg>';
    slots.push(s);
  }

  let highlighted = []; // [{ material, emissive, intensity }]
  const state = { target: null };

  function clearHighlight() {
    for (const h of highlighted) {
      if (h.material.emissive) h.material.emissive.copy(h.emissive);
      if ('emissiveIntensity' in h.material) h.material.emissiveIntensity = h.intensity;
    }
    highlighted = [];
  }

  function applyHighlight(object3D) {
    clearHighlight();
    if (!object3D || typeof object3D.traverse !== 'function') return;
    object3D.traverse((m) => {
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const material of mats) {
        // shared materials (furniture, side tables, readable faces) never glow, or every object using them would
        if (!material.emissive || (material.userData && material.userData.noHighlight) || highlighted.some((h) => h.material === material)) continue;
        highlighted.push({ material, emissive: material.emissive.clone(), intensity: material.emissiveIntensity });
        material.emissive.setRGB(0.45, 0.36, 0.14); // subtle warm outline-like glow
        material.emissiveIntensity = 1;
      }
    });
  }

  const api = {
    root,
    show() { root.classList.remove('hidden'); },
    hide() { root.classList.add('hidden'); },

    /** target: { prompt, type?, isProp?, object? } or null. Clears highlight and Prompt immediately. */
    setTarget(target) {
      const text = promptFor(target);
      state.target = text ? target : null;
      if (!text) {
        prompt.classList.add('hidden');
        prompt.textContent = '';
        reticle.classList.remove('targeted');
        clearHighlight();
        return;
      }
      reticle.classList.add('targeted');
      applyHighlight(target.object);
      if (prompt.classList.contains('hidden') || prompt.dataset.text !== text) {
        prompt.dataset.text = text;
        prompt.classList.remove('hidden');
        revealText(prompt, text);
      }
    },

    /** One-off message in the Prompt slot, e.g. "Requires the brass key". */
    showMessage(text) {
      prompt.dataset.text = text;
      prompt.classList.remove('hidden');
      revealText(prompt, text);
    },

    setObjective(text) {
      const t = limitWords(text);
      if (objective.dataset.text === t) return;
      objective.dataset.text = t;
      objective.classList.toggle('hidden', !t);
      revealText(objective, t);
    },

    setLevel(n) { level.textContent = 'Level ' + n; },

    /** Wrong claims so far, as filled marks out of `limit`. Hidden until the first strike. */
    setStrikes(n, limit = 3) {
      strikesEl.classList.toggle('hidden', !(n > 0));
      strikesEl.setAttribute('aria-label', `Strikes: ${n} of ${limit}`);
      strikesEl.textContent = '';
      for (let i = 0; i < limit; i++) el('span', null, `fp-strike${i < n ? ' on' : ''}`, strikesEl).textContent = '\u2715';
    },

    /** Strict mode: no checklist and no objective line. Briefing, notebook and hints still work. */
    setStrict(on) {
      strict = !!on;
      stepList.classList.toggle('strict-hidden', strict);
      objective.classList.toggle('strict-hidden', strict);
    },
    isStrict: () => strict,

    /** Mother noticing you, 0..1: a cold edge closes in from the sides of the screen. */
    setNoticing(v) {
      const n = Math.max(0, Math.min(1, Number(v) || 0));
      noticeEl.style.opacity = n.toFixed(3);
      noticeEl.classList.toggle('hidden', n <= 0.001);
    },

    /** A sound caption ("[a hollow knock echoes]") low in the frame, for players who cannot hear or have sound off. */
    caption(text, ms = 4500) {
      clearTimeout(captionTimer);
      captionEl.textContent = String(text || '');
      captionEl.classList.toggle('hidden', !text);
      if (text) captionTimer = setTimeout(() => captionEl.classList.add('hidden'), ms);
    },

    /** A short tip above the prompt. Unlike showMessage it is not cleared when the target changes; it fades after `ms`. */
    showTip(text, ms = 7000) {
      clearTimeout(tipTimer);
      tip.textContent = String(text || '');
      tip.classList.toggle('hidden', !text);
      if (text) tipTimer = setTimeout(() => tip.classList.add('hidden'), ms);
    },

    /**
     * The case checklist under the Level badge. `steps`: [{ id, label, done, count, total, current }].
     * Only rewrites the DOM when the visible text changes, so it is cheap to call often.
     */
    setCase(steps) {
      const sig = (steps || []).map((s) => `${s.id}|${s.done ? 1 : 0}|${s.current ? 1 : 0}|${s.count}|${s.total}`).join(';');
      if (stepList.dataset.sig === sig) return;
      const doneBefore = (stepList.dataset.sig || '').split(';').filter((x) => x.split('|')[1] === '1').length;
      const firstTime = !stepList.dataset.sig;
      stepList.dataset.sig = sig;
      stepList.textContent = '';
      stepList.classList.toggle('hidden', !steps || !steps.length);
      // the progress pips under the keys are always there; the full list only opens up when something changes
      pips.textContent = '';
      for (const s of steps || []) el('i', null, `fp-pip${s.done ? ' done' : ''}${s.current ? ' current' : ''}`, pips);
      const doneNow = (steps || []).filter((s) => s.done).length;
      if (firstTime || doneNow !== doneBefore) api.peekCase();
      for (const s of steps || []) {
        const li = el('li', null, `fp-step${s.done ? ' done' : ''}${s.current ? ' current' : ''}`, stepList);
        const mark = el('span', null, 'fp-step-mark', li);
        mark.textContent = s.done ? '\u2713' : s.current ? '\u25B8' : '\u00B7';
        const text = el('span', null, 'fp-step-text', li);
        text.textContent = s.count !== null && s.count !== undefined ? `${s.label} (${s.count}/${s.total})` : s.label;
      }
    },

    /** Show the full checklist for a few seconds (it opens by itself when a step is done, and on Level start). */
    peekCase(ms = 7000) {
      clearTimeout(caseTimer);
      stepList.classList.add('peek');
      caseTimer = setTimeout(() => stepList.classList.remove('peek'), ms);
    },

    /** Family memories found on this Level, e.g. 2 of 4. Hidden until the first one. */
    setMemories(m) {
      const show = m && m.of > 0 && m.n > 0;
      memEl.classList.toggle('hidden', !show);
      if (show) memEl.textContent = `Memories ${m.n}/${m.of}`;
    },

    /** The Notebook button (works whenever the pointer is free, e.g. in the pause menu). `fn` runs on click. */
    onNotebook(fn) { nbBtn.onclick = fn ? () => fn() : null; },
    /** Show the "new entry" dot on the Notebook button. */
    setNotebookDot(on) { nbBtn.classList.toggle('has-new', !!on); },

    /** collected: boolean[5] */
    setKeys(collected) {
      slots.forEach((s, i) => s.classList.toggle('lit', !!(collected && collected[i])));
    },

    /** Convenience: sync from a ProgressionState-shaped object. */
    sync(p) {
      if (!p) return;
      api.setLevel(p.currentLevel);
      api.setKeys(p.collectedKeys);
    },

    clearHighlight,
    dispose() { clearHighlight(); clearTimeout(tipTimer); clearTimeout(caseTimer); clearTimeout(captionTimer); root.remove(); },
  };
  api.setKeys([]);
  return api;
}
