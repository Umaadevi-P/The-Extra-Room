// Blueprint view (Requirements 8.2, 10.9, 12.1 to 12.10, plus Tasks 8 and 9): the plan of one Floor at a time, and the
// overhead survey of the same Floor, opened with Tab.
//
//   Plan     the official drawing: room names and sizes, doors, stairs and the exit, where you are, and hatched areas
//            the plan does not account for, with their size. Click a room or an area to pencil a mark on it (? / yes / no).
//   Survey   the real Floor seen from above, through the game's own renderer. Rooms you have not been in stay dark.
//            The slider fades between the plan and the real thing, so a room that is not on the plan shows up as a
//            room inside a hatched area once you have walked it.
//
// Keys: Tab or Esc close; 1-5 choose the Floor; V switches Plan / Survey; [ and ] move the slider.
// The SVG is drawn in world metres (viewBox = the Floor plus a margin), and in Survey mode an orthographic camera is fitted
// to exactly the same rectangle, so the plan lines sit on the real walls.
//
// API (for game.js):
//   const bp = createBlueprintView(parent, { getState, setState, getLevel, renderer, describe, canOpen, onOpen, onClose, sound });
//   bp.open() / bp.close() / bp.toggle()   return true if a transition started
//   bp.isOpen()        true from open() until the close transition has finished (pause movement)
//   bp.refresh()       redraw from the current state
//   bp.setLevel(def)   a Level transition: the next opening redraws the lines in (Req 12.9)
//   bp.dispose()
import { deriveBlueprint, floorPlan, gapLabel, surveyVisible, nextMark } from './blueprintData.js';
import { setPlanMark } from '../progressionManager.js';

export { deriveBlueprint } from './blueprintData.js';

export const TRANSITION_MS = 350;       // within 0.2 to 0.6 s (Req 12.1, 12.2)
export const LEVEL_MORPH_MS = 1600;     // within 1 to 3 s (Req 12.9): the plan draws itself in after a Level change
export const MARGIN = 3;                // metres of paper around the Floor
const MARK_GLYPH = { '?': '?', yes: '\u2713', no: '\u2717' };

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, parent, text) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}
function h(tag, cls, parent, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

/** The viewBox for a Floor: its footprint plus a margin, widened on the left for the floor tabs. Pure. */
export function planViewBox(bounds, margin = MARGIN) {
  // more paper at the top for the title card and at the bottom for the legend
  return { x: bounds.x0 - margin * 1.6, y: bounds.z0 - margin * 2.4, w: bounds.x1 - bounds.x0 + margin * 2.6, h: bounds.z1 - bounds.z0 + margin * 3.6 };
}

/** The orthographic frustum that shows exactly what an SVG with this viewBox shows under preserveAspectRatio meet. Pure. */
export function fitOrtho(vb, screenW, screenH) {
  const sa = screenW / Math.max(1, screenH), va = vb.w / vb.h;
  const w = sa > va ? vb.h * sa : vb.w, hh = sa > va ? vb.h : vb.w / sa;
  return { cx: vb.x + vb.w / 2, cz: vb.y + vb.h / 2, left: -w / 2, right: w / 2, top: hh / 2, bottom: -hh / 2 };
}

export function createBlueprintView(parent, opts = {}) {
  parent = parent || document.getElementById('app') || document.body;
  const root = h('div', 'bp-view', parent);
  root.style.display = 'none';
  root.style.opacity = '0';
  root.style.transition = `opacity ${TRANSITION_MS}ms ease`;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Blueprint');

  const svg = el('svg', { class: 'bp-svg', preserveAspectRatio: 'xMidYMid meet' }, root);
  const head = h('header', 'bp-head', root);
  const title = h('h2', 'bp-title', head);
  const sub = h('p', 'bp-sub', head);
  const modes = h('div', 'bp-modes', head);
  const planBtn = h('button', 'bp-mode on', modes, 'Plan'); planBtn.type = 'button';
  const surveyBtn = h('button', 'bp-mode', modes, 'Survey'); surveyBtn.type = 'button';
  const fadeRow = h('label', 'bp-fade hidden', head);
  h('span', null, fadeRow, 'Plan');
  const fade = h('input', null, fadeRow); fade.type = 'range'; fade.min = '0'; fade.max = '1'; fade.step = '0.05'; fade.value = '0.5';
  h('span', null, fadeRow, 'Real');
  const tabs = h('nav', 'bp-tabs', root);
  tabs.setAttribute('aria-label', 'Floors');
  const legend = h('p', 'bp-legend', root);

  let phase = 'closed'; // closed | opening | open | closing
  let timer = 0;
  let viewFloor = null;
  let mode = 'plan';
  let lastLevelId = null;
  let drawIn = false;
  let ortho = null;

  const THREE = opts.renderer && opts.renderer.THREE;
  function surveyCamera() {
    if (!THREE) return null;
    if (!ortho) { ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.5, 80); ortho.up.set(0, 0, -1); }
    return ortho;
  }

  function fitSurvey(vb) {
    const cam = surveyCamera();
    if (!cam) return;
    const f = fitOrtho(vb, root.clientWidth || innerWidth, root.clientHeight || innerHeight);
    cam.left = f.left; cam.right = f.right; cam.top = f.top; cam.bottom = f.bottom;
    cam.position.set(f.cx, 40, f.cz);
    cam.lookAt(f.cx, 0, f.cz);
    cam.updateProjectionMatrix();
    opts.renderer.setViewCamera(cam);
  }

  function setMode(m) {
    mode = m === 'survey' && THREE ? 'survey' : 'plan';
    root.classList.toggle('survey', mode === 'survey');
    planBtn.classList.toggle('on', mode === 'plan');
    surveyBtn.classList.toggle('on', mode === 'survey');
    fadeRow.classList.toggle('hidden', mode !== 'survey');
    if (mode !== 'survey' && opts.renderer) opts.renderer.setViewCamera(null);
    if (opts.sound) opts.sound('paper');
    draw();
  }

  function draw() {
    const state = opts.getState();
    const level = opts.getLevel();
    const here = state.currentFloor;
    // only the player's own Floor can be surveyed: the others are not built, and the plan is all you have of them
    if (viewFloor == null || !level.floors.some((f) => f.floorIndex === viewFloor)) viewFloor = here;
    const plan = floorPlan(level, state, viewFloor);
    const bp = deriveBlueprint(level, state);
    const bf = bp.floors.find((f) => f.floorIndex === viewFloor);
    const marks = (state.journal && state.journal.marks) || {};
    const vb = planViewBox(plan.bounds);
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    svg.textContent = '';

    title.textContent = `Level ${level.id}: ${level.name}`;
    sub.textContent = `${plan.label}${viewFloor === here ? ' \u00b7 you are here' : ''} \u00b7 ${plan.unaccounted > 0 ? `${plan.unaccounted} m\u00b2 the plan does not account for` : 'every space accounted for'}`;
    const canSurvey = viewFloor === here && !!THREE;
    surveyBtn.disabled = !canSurvey;
    surveyBtn.title = canSurvey ? 'See the real floor from above (V)' : 'You can only survey the floor you are on';
    if (mode === 'survey' && !canSurvey) { mode = 'plan'; root.classList.remove('survey'); planBtn.classList.add('on'); surveyBtn.classList.remove('on'); fadeRow.classList.add('hidden'); if (opts.renderer) opts.renderer.setViewCamera(null); }

    // floor tabs, top floor first
    tabs.textContent = '';
    for (const f of [...level.floors].sort((a, b) => b.floorIndex - a.floorIndex)) {
      const fp = floorPlan(level, state, f.floorIndex);
      const b = h('button', `bp-tab${f.floorIndex === viewFloor ? ' view' : ''}${f.floorIndex === here ? ' here' : ''}`, tabs);
      b.type = 'button';
      h('b', null, b, String(f.floorIndex + 1));
      h('span', null, b, f.floorIndex === here ? 'You are here' : `Floor ${f.floorIndex + 1}`);
      h('em', null, b, fp.unaccounted > 0 ? `${fp.unaccounted} m\u00b2 missing` : 'complete');
      b.addEventListener('click', () => { viewFloor = f.floorIndex; draw(); });
    }

    const s = 0.06;                                     // stroke width in metres
    const defs = el('defs', {}, svg);
    const pat = el('pattern', { id: 'bp-hatch', width: '0.6', height: '0.6', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    el('line', { x1: '0', y1: '0', x2: '0', y2: '0.6', class: 'bp-hatch-line', 'stroke-width': '0.08' }, pat);
    const g = el('g', { class: drawIn ? 'bp-plan bp-drawin' : 'bp-plan' }, svg);
    if (mode === 'survey') g.style.opacity = String(1 - Number(fade.value) * 0.85);

    if (mode === 'survey') {                            // the dark: rooms you have not been in
      const dark = el('g', { class: 'bp-dark' }, svg);
      for (const d of surveyVisible(level, state, viewFloor).dark) el('rect', { x: d.rect.x0, y: d.rect.z0, width: d.rect.x1 - d.rect.x0, height: d.rect.z1 - d.rect.z0 }, dark);
      svg.insertBefore(dark, g);
    }

    const markAt = (key, x, y) => { const m = marks[key]; if (m) el('text', { x, y, class: `bp-mark bp-mark-${m === '?' ? 'q' : m}`, 'font-size': '1.1' }, g, MARK_GLYPH[m]); };
    const clickable = (node, key) => {
      node.classList.add('bp-clickable');
      node.addEventListener('click', () => {
        const st = opts.getState(), cur = ((st.journal && st.journal.marks) || {})[key] || null;
        if (opts.setState) opts.setState(setPlanMark(st, key, nextMark(cur)));
        if (opts.sound) opts.sound('paper');
        draw();
      });
    };

    for (const r of plan.rooms) {
      const { x0, z0, x1, z1 } = r.rect;
      const rect = el('rect', { x: x0, y: z0, width: x1 - x0, height: z1 - z0, class: `bp-room${r.corridor ? ' bp-corridor' : ''} ${r.explored ? 'bp-explored' : 'bp-unexplored'}`, 'stroke-width': s, 'data-room': r.id }, g);
      if (!r.corridor) {
        clickable(rect, r.id);
        const cx = (x0 + x1) / 2, cy = (z0 + z1) / 2;
        el('text', { x: cx, y: cy - 0.1, class: 'bp-name', 'font-size': '0.62', 'text-anchor': 'middle' }, g, r.name);
        el('text', { x: cx, y: cy + 0.75, class: 'bp-dims', 'font-size': '0.45', 'text-anchor': 'middle' }, g, `${r.w} \u00d7 ${r.d} m`);
        markAt(r.id, x1 - 0.9, z0 + 1.1);
      }
    }
    for (const gp of plan.gaps) {
      const { x0, z0, x1, z1 } = gp.rect;
      const rect = el('rect', { x: x0, y: z0, width: x1 - x0, height: z1 - z0, class: 'bp-gap', fill: 'url(#bp-hatch)', 'stroke-width': s, 'data-gap': gp.key }, g);
      clickable(rect, gp.key);
      el('text', { x: (x0 + x1) / 2, y: (z0 + z1) / 2 + 0.2, class: 'bp-gap-label', 'font-size': '0.55', 'text-anchor': 'middle' }, g, gapLabel(gp));
      markAt(gp.key, x1 - 0.9, z0 + 1.1);
    }
    for (const f of plan.found) {                        // your own pencil: unmarked rooms you have walked
      const { x0, z0, x1, z1 } = f.rect;
      el('rect', { x: x0 + 0.25, y: z0 + 0.25, width: x1 - x0 - 0.5, height: z1 - z0 - 0.5, class: 'bp-found', 'stroke-width': s * 0.8 }, g);
      el('text', { x: (x0 + x1) / 2, y: z1 - 0.6, class: 'bp-found-label', 'font-size': '0.48', 'text-anchor': 'middle' }, g, `you walked ${f.area} m\u00b2 here`);
    }
    for (const cn of bf ? bf.connections : []) {
      const isRoute = bp.exitRoute && cn.id === bp.exitRoute.doorId;
      el('circle', { cx: cn.at.x, cy: cn.at.z, r: isRoute ? 0.38 : 0.26, class: `bp-conn ${cn.accessible ? 'bp-ok' : 'bp-locked'}${isRoute ? ' bp-exitroute' : ''}`, 'stroke-width': s * 0.6 }, g);
      if (isRoute) el('text', { x: cn.at.x + 0.6, y: cn.at.z - 0.5, class: 'bp-exit-label', 'font-size': '0.6' }, g, 'EXIT');
    }
    for (const st of bp.staircases) {
      if (st.sourceFloor !== viewFloor && st.destFloor !== viewFloor) continue;
      const to = st.sourceFloor === viewFloor ? st.destFloor : st.sourceFloor;
      const onRoute = bp.exitRoute && bp.exitRoute.stairIds.includes(st.id);
      el('rect', { x: st.at.x - 0.75, y: st.at.z - 1, width: 1.5, height: 2, class: `bp-stair ${st.accessible ? 'bp-ok' : 'bp-locked'}${onRoute ? ' bp-exitroute' : ''}`, 'stroke-width': s }, g);
      el('text', { x: st.at.x, y: st.at.z + 1.7, class: 'bp-stair-label', 'font-size': '0.45', 'text-anchor': 'middle' }, g, `${st.accessible ? '' : 'locked \u00b7 '}to ${to + 1}`);
    }
    if (bp.player.floorIndex === viewFloor) {
      const deg = (bp.player.heading * 180) / Math.PI;
      const m = el('g', { transform: `translate(${bp.player.x} ${bp.player.z}) rotate(${-deg})`, class: 'bp-player' }, svg);
      el('circle', { r: '0.9', class: 'bp-player-halo' }, m);
      el('polygon', { points: '0,0.6 -0.42,-0.42 0,-0.15 0.42,-0.42', 'stroke-width': s * 0.6 }, m);
    }
    legend.innerHTML = mode === 'survey'
      ? 'The real floor from above. Dark: rooms you have not been in. Slide between the plan and the real floor. <kbd>V</kbd> plan &nbsp; <kbd>Tab</kbd> close'
      : 'Hatched: space the plan does not account for. Click a room or area to mark it. <kbd>1</kbd>-<kbd>5</kbd> floors &nbsp; <kbd>V</kbd> survey &nbsp; <kbd>Tab</kbd> close';
    if (mode === 'survey') fitSurvey(vb);
    if (drawIn) setTimeout(() => { drawIn = false; }, LEVEL_MORPH_MS);
  }

  planBtn.addEventListener('click', () => setMode('plan'));
  surveyBtn.addEventListener('click', () => setMode('survey'));
  fade.addEventListener('input', () => { const g = svg.querySelector('.bp-plan'); if (g) g.style.opacity = String(1 - Number(fade.value) * 0.85); });
  const onResize = () => { if (phase !== 'closed') draw(); };
  window.addEventListener('resize', onResize);

  const api = {
    root,
    isOpen: () => phase !== 'closed',

    open() {
      if (phase !== 'closed') return false;
      if (opts.canOpen && !opts.canOpen()) return false;
      viewFloor = opts.getState().currentFloor;
      phase = 'opening';
      root.style.display = '';
      draw();
      void root.offsetWidth; // flush so the opacity transition runs
      root.style.opacity = '1';
      clearTimeout(timer);
      timer = setTimeout(() => { phase = 'open'; }, TRANSITION_MS);
      if (opts.onOpen) opts.onOpen();
      return true;
    },

    close() {
      if (phase === 'closed' || phase === 'closing') return false;
      phase = 'closing';
      root.style.opacity = '0';
      if (opts.renderer) opts.renderer.setViewCamera(null);    // back to the player's eyes at once
      clearTimeout(timer);
      timer = setTimeout(() => {
        phase = 'closed';
        root.style.display = 'none'; // nothing of the plan remains on screen (Req 12.8)
      }, TRANSITION_MS);
      if (opts.onClose) opts.onClose();                       // inside the key press, so pointer lock can come back
      return true;
    },

    toggle() { return phase === 'open' || phase === 'opening' ? api.close() : api.open(); },
    refresh() { if (phase !== 'closed') draw(); },

    /** Level transition: the plan draws itself in the next time it is opened (Req 12.9). */
    setLevel(levelDef) {
      if (!levelDef || levelDef.id === lastLevelId) return;
      if (lastLevelId !== null) drawIn = true;
      lastLevelId = levelDef.id;
      viewFloor = null;
    },

    dispose() {
      clearTimeout(timer);
      if (opts.renderer && opts.renderer.getViewCamera && opts.renderer.getViewCamera() === ortho) opts.renderer.setViewCamera(null);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      root.remove();
    },
  };

  function onKey(e) {
    if (e.code === 'Tab' || e.key === 'Tab') {
      e.preventDefault(); // keep focus from leaving the canvas
      if (e.repeat) return;
      e.stopImmediatePropagation();
      api.toggle();
      return;
    }
    if (phase === 'closed') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation(); // pause menu must not react
      if (!e.repeat) api.close();
    } else if (/^Digit[1-9]$/.test(e.code)) {
      const n = Number(e.code.slice(5)) - 1, level = opts.getLevel();
      if (level.floors.some((f) => f.floorIndex === n)) { e.preventDefault(); e.stopImmediatePropagation(); viewFloor = n; draw(); }
    } else if (e.code === 'KeyV') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) setMode(mode === 'plan' ? 'survey' : 'plan');
    } else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      e.preventDefault(); e.stopImmediatePropagation();
      fade.value = String(Math.min(1, Math.max(0, Number(fade.value) + (e.code === 'BracketRight' ? 0.1 : -0.1))));
      fade.dispatchEvent(new Event('input'));
    } else if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyN', 'KeyR', 'KeyH', 'KeyB'].includes(e.code)) {
      e.stopImmediatePropagation();                            // the game stays still while the plan is open
    }
  }
  window.addEventListener('keydown', onKey, true);
  return api;
}
