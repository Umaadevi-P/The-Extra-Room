// The detective's notebook: a pad seen from above with a floating pen (no hands).
// Pages: SKETCH (free drawing, optional traced floor plan), PEOPLE (one page per person met, their statements pinned),
// CLUES (a cork board of everything you have found) and PHOTO. Everything the player draws or writes is kept per run.
//
// The notebook knows nothing about the game. It reads the game through a `host` adapter (see js/ui/notebookView.js):
//   host.audio                  optional sound object (pageFlip, click, scratch, erase, stamp, paper, init); any may be missing
//   host.toast(text)            short message to the player
//   host.inkKey()               string that identifies this run (ink is stored per run in localStorage)
//   host.findings()             [{ title, text, type, meta }] pinned on the Clues board
//   host.met()                  [characterId] people spoken to, in the order met
//   host.statements(id)         [{ head, text, meta }] what a person said
//   host.trust(id) / host.setTrust(id, mark)   the player's own mark on a person ('h' | '?' | 'm')
//   host.photoUnlocked()        true once the photograph has been found (shows the Photo tab)
//   host.watchText()            pocket-watch reading for the page header, or null
//   host.planCount() / host.plan(i)   floor plans that can be traced: { label, lines: [{x1,y1,x2,y2,kind}], width, height }
//   host.onChange()             called when the notebook closes so the "new entry" dot can refresh
//   host.openBriefing()         optional: closes the notebook and shows the Level's case briefing
import { drawPortrait } from './portraits.js';
import { OCCUPANTS } from './data/story.js';
import { drawPhoto, drawStoryPhoto } from './photo.js';
import { Rng, roundRect } from './util.js';

const $ = (s, r = document) => r.querySelector(s);
const PW = 1100, PH = 740, SC = 1.6, TAU = Math.PI * 2;
const INKS = [['black', '#1d2433'], ['blue', '#2457c5'], ['red', '#c4372b'], ['green', '#2f7d4f']];
const MARKER = { black: '#ffe14a', blue: '#6fd3ff', red: '#ff8fb0', green: '#9be37a' };
const STAMPS = [
  { id: 'real', label: 'REAL?', kind: 'text' }, { id: 'fake', label: 'FAKE', kind: 'text' }, { id: 'human', label: 'HUMAN', kind: 'text' }, { id: 'ai', label: 'AI?', kind: 'text' },
  { id: 'hollow', label: 'HOLLOW', kind: 'text' }, { id: 'noplan', label: 'NOT ON PLAN', kind: 'text' }, { id: 'liar', label: 'LIAR?', kind: 'text' },
  { id: 'arrow', kind: 'mark' }, { id: 'ring', kind: 'mark' }, { id: 'check', kind: 'mark' }, { id: 'cross', kind: 'mark' }, { id: 'star', kind: 'mark' },
];
const TABS = [['sketch', 'Sketch', '#f0c75e'], ['case', 'Case', '#c9b6f0'], ['ledger', 'Ledger', '#f3b27a'], ['people', 'People', '#ef8f9d'], ['clues', 'Clues', '#8bd0da'], ['photo', 'Photo', '#b4d99a']];
const TOOLS = [['pen', 'Pen', 'i-pen'], ['marker', 'Marker', 'i-marker'], ['text', 'Write', 'i-text'], ['stamp', 'Stamp', 'i-stamp'], ['eraser', 'Eraser', 'i-eraser']];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AUDIO_CALLS = ['init', 'pageFlip', 'click', 'scratch', 'erase', 'stamp', 'paper'];
/** Sound that never throws and is silent when the game has no audio (or it has not started yet). */
function safeAudio(a) {
  const out = {};
  for (const n of AUDIO_CALLS) out[n] = (...args) => { try { if (a && typeof a[n] === 'function') a[n](...args); } catch { /* sound is optional */ } };
  return out;
}

function drawMark(ctx, id, col, s = 1) {
  ctx.save(); ctx.scale(s, s); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const w = () => (Math.random() - 0.5) * 2.2;
  ctx.beginPath();
  if (id === 'arrow') { ctx.moveTo(-40, 8 + w()); ctx.quadraticCurveTo(0, -16, 38, 4 + w()); ctx.moveTo(22, -12); ctx.lineTo(40, 4); ctx.lineTo(18, 16); }
  else if (id === 'ring') { for (let a = 0; a <= TAU * 1.08; a += 0.2) { const r = 36 + Math.sin(a * 2) * 3 + w(); ctx[a ? 'lineTo' : 'moveTo'](Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.9); } }
  else if (id === 'check') { ctx.moveTo(-30, 2 + w()); ctx.lineTo(-10, 24); ctx.lineTo(34, -26 + w()); }
  else if (id === 'cross') { ctx.moveTo(-26, -26); ctx.lineTo(26, 26 + w()); ctx.moveTo(26, -26 + w()); ctx.lineTo(-26, 26); }
  else if (id === 'star') { for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 14 : 34; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r + w(), Math.sin(a) * r + w()); } ctx.closePath(); }
  ctx.stroke(); ctx.restore();
}

export class Notebook {
  constructor(host) {
    this.host = host;
    this.audio = safeAudio(host.audio);
    this.attached = false;
    this.page = $('#nb-page'); this.bg = $('#nb-bg'); this.ink = $('#nb-ink'); this.input = $('#nb-input'); this.penEl = $('#nb-pen'); this.penRot = $('.pen-rot', this.penEl); this.probe = $('#nb-probe');
    [this.bg, this.ink].forEach((c) => { c.width = PW * SC; c.height = PH * SC; });
    this.bctx = this.bg.getContext('2d'); this.ictx = this.ink.getContext('2d');
    this.bctx.scale(SC, SC); this.ictx.scale(SC, SC);
    this.grain = this.makeGrain();
    this.tab = 'sketch'; this.idx = 0; this.tool = 'pen'; this.inkId = 'black'; this.stamp = STAMPS[0];
    this.store = { pages: {}, guides: {}, seen: { clues: 0, people: 0 } };
    this.hist = []; this.busy = false; this.opened = false; this.loadToken = 0;
    this.target = { x: -200, y: -200 }; this.pos = { x: -200, y: -200 }; this.lift = 1; this.hover = false; this.down = false; this.press = 0;
    this.buildCase(); this.bind();
  }

  // ------------------------------------------------------------ persistence
  /** Point the one notebook at a new game (after a restart or a new run). Call attach() afterwards. */
  setHost(host) {
    this.host = host; this.audio = safeAudio(host.audio); this.attached = false;
    this.cancelText(); this.opened = false; this.hist = [];
    this.store = { pages: {}, guides: {}, seen: { clues: 0, people: 0 } };
  }

  /** Call once per run (and again after a restart): loads this run's ink and clears other runs' notebooks. */
  attach() {
    this.attached = true; this.key = 'extraRoom.nb.' + this.host.inkKey();
    try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('extraRoom.nb.') && k !== this.key) localStorage.removeItem(k); } } catch { /* ignore */ }
    let s = null; try { s = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { /* ignore */ }
    this.store = s || { pages: {}, guides: {}, seen: { clues: 0, people: 0 } };
    this.store.seen = this.store.seen || { clues: 0, people: 0 };
  }
  persist() { try { localStorage.setItem(this.key, JSON.stringify(this.store)); } catch { this.host.toast('The notebook is full. Clear a page to keep writing.'); } }
  saveInk() { const p = this.curPage(); if (!p || !this.attached) return; this.store.pages[p.key] = this.ink.toDataURL('image/png'); this.persist(); }
  scheduleSave() { clearTimeout(this.saveT); this.saveT = setTimeout(() => this.saveInk(), 500); }
  clueCount() { return this.attached ? this.host.findings().length : 0; }
  peopleCount() { return this.attached ? this.host.met().length : 0; }
  hasNew() { return this.attached && (this.clueCount() > this.store.seen.clues || this.peopleCount() > this.store.seen.people); }

  // ------------------------------------------------------------ pages
  availableTabs() { return TABS.map((t) => t[0]).filter((t) => t !== 'photo' || (this.attached && this.host.photoUnlocked())); }
  pagesFor(tab) {
    if (tab === 'sketch') return [0, 1, 2].map((i) => ({ key: 's' + i, kind: 'sketch', n: i }));
    if (tab === 'case') return [{ key: 'case', kind: 'case' }];
    if (tab === 'ledger') return [{ key: 'ledger', kind: 'ledger' }];
    if (tab === 'people') { const ids = this.host.met(); return ids.length ? ids.map((id) => ({ key: 'p:' + id, kind: 'people', id })) : [{ key: 'p:none', kind: 'people-empty' }]; }
    if (tab === 'clues') { const n = Math.max(1, Math.ceil(this.host.findings().length / 6)); return Array.from({ length: n }, (_, i) => ({ key: 'c' + i, kind: 'clues', from: i * 6 })); }
    const ids = this.host.photos ? this.host.photos() : [];
    return ids.length ? ids.map((id) => ({ key: 'ph:' + id, kind: 'photo', photoId: id })) : [{ key: 'ph', kind: 'photo' }];
  }
  curPage() { if (!this.attached) return null; const pages = this.pagesFor(this.tab); return pages[Math.min(this.idx, pages.length - 1)]; }

  /** Prepare and draw the notebook. The caller (notebookView) has already shown the panel. */
  async open(o = {}) {
    if (!this.attached) return;
    this.tab = this.availableTabs().includes(o.tab) ? o.tab : this.tab;
    if (!this.availableTabs().includes(this.tab)) this.tab = 'sketch';
    const pages = this.pagesFor(this.tab);
    this.idx = o.id ? Math.max(0, pages.findIndex((p) => p.id === o.id)) : this.tab === 'clues' ? pages.length - 1 : Math.min(this.idx, pages.length - 1);
    this.opened = true; this.hist = [];
    this.audio.pageFlip();
    await Promise.race([Promise.all(['700 30px Gaegu', '15px "Special Elite"', '34px "Permanent Marker"'].map((f) => document.fonts.load(f))), sleep(1500)]);
    this.renderAll(); this.loopPen();
    document.fonts.ready.then(() => { if (this.opened) this.drawBg(); });
  }
  onClose() {
    this.opened = false; this.cancelText(); this.saveInk(); clearTimeout(this.saveT);
    this.markSeen(); this.penEl.style.opacity = 0; this.host.onChange();
  }
  markSeen() { this.store.seen.clues = this.clueCount(); this.store.seen.people = this.peopleCount(); this.persist(); }

  setTab(t) {
    if (t === this.tab || this.busy) return;
    this.saveInk(); this.tab = t; this.idx = t === 'clues' ? this.pagesFor(t).length - 1 : 0; this.hist = [];
    this.audio.pageFlip(); this.turn(); this.renderAll();
  }
  flip(d) {
    if (this.busy) return;
    const n = this.pagesFor(this.tab).length, i = Math.min(n - 1, Math.max(0, this.idx + d));
    if (i === this.idx) return;
    this.saveInk(); this.idx = i; this.hist = []; this.audio.pageFlip(); this.turn(); this.renderAll();
  }
  turn() { this.page.classList.remove('turn'); void this.page.offsetWidth; this.page.classList.add('turn'); }

  renderAll() {
    this.renderTabs(); this.renderPager(); this.drawBg(); this.loadInk(); this.renderGuess(); this.renderCase();
    this.markSeen();
  }
  renderTabs() {
    const nav = $('#nb-tabs'); nav.innerHTML = '';
    TABS.filter((t) => this.availableTabs().includes(t[0])).forEach(([id, label, col]) => {
      const b = document.createElement('button'); b.style.setProperty('--tab', col);
      const n = id === 'people' ? this.peopleCount() : id === 'clues' ? this.clueCount() : 0;
      const fresh = (id === 'people' && this.peopleCount() > this.store.seen.people && id !== this.tab) || (id === 'clues' && this.clueCount() > this.store.seen.clues && id !== this.tab);
      b.className = (id === this.tab ? 'on ' : '') + (fresh ? 'fresh' : '');
      b.innerHTML = `${label}${n ? `<span class="n">${n}</span>` : ''}`;
      b.addEventListener('click', () => this.setTab(id));
      nav.appendChild(b);
    });
  }
  renderPager() {
    const n = this.pagesFor(this.tab).length;
    $('#nb-pageno').textContent = `${this.idx + 1} / ${n}`;
    $('#nb-prev').disabled = this.idx <= 0; $('#nb-next').disabled = this.idx >= n - 1;
  }
  renderGuess() {
    const p = this.curPage(), box = $('#nb-guess');
    box.classList.toggle('hidden', !(p && p.kind === 'people'));
    if (!p || p.kind !== 'people') return;
    const cur = this.host.trust(p.id) || '?';
    [...box.querySelectorAll('button')].forEach((b) => b.classList.toggle('on', b.dataset.g === cur));
  }

  // ------------------------------------------------------------ toolbar
  buildCase() {
    const box = $('#nb-case');
    box.innerHTML = `
      <div class="nb-grp" id="nbg-ink">${INKS.map(([id, c]) => `<button class="nb-ink" data-ink="${id}" style="--c:${c}" aria-label="${id} ink"></button>`).join('')}</div>
      <div class="nb-grp">${TOOLS.map(([id, label, ic]) => `<button class="nb-tool" data-tool="${id}" title="${label}"><svg><use href="#${ic}"/></svg><span>${label}</span></button>`).join('')}</div>
      <div class="nb-grp nb-stamps hidden" id="nb-stamps"></div>
      <div class="nb-grp">
        <button class="nb-tool" id="nb-undo" title="Undo (Ctrl+Z)"><svg><use href="#i-undo"/></svg><span>Undo</span></button>
        <button class="nb-tool" id="nb-clear" title="Clear this page"><svg><use href="#i-trash"/></svg><span>Clear</span></button>
        <button class="nb-tool" id="nb-trace" title="Trace a floor plan under your drawing"><svg><use href="#i-plan"/></svg><span id="nb-trace-l">Trace</span></button>
        <button class="nb-tool" id="nb-brief" title="Read the case briefing again (B)"><svg><use href="#i-survey"/></svg><span>Case</span></button>
      </div>`;
    const st = $('#nb-stamps', box);
    STAMPS.forEach((s) => {
      const b = document.createElement('button'); b.dataset.stamp = s.id; b.title = s.label || s.id;
      if (s.kind === 'text') b.textContent = s.label;
      else { const c = document.createElement('canvas'); c.width = c.height = 48; const cx = c.getContext('2d'); cx.translate(24, 24); drawMark(cx, s.id, '#c4372b', 0.55); b.appendChild(c); }
      st.appendChild(b);
    });
  }
  renderCase() {
    const box = $('#nb-case');
    box.querySelectorAll('[data-ink]').forEach((b) => b.classList.toggle('on', b.dataset.ink === this.inkId));
    box.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === this.tool));
    box.querySelectorAll('[data-stamp]').forEach((b) => b.classList.toggle('on', b.dataset.stamp === this.stamp.id));
    $('#nb-stamps').classList.toggle('hidden', this.tool !== 'stamp');
    const p = this.curPage(), sketch = p && p.kind === 'sketch';
    $('#nb-trace').disabled = !sketch;
    const gi = sketch ? (this.store.guides[p.key] ?? -1) : -1;
    const plan = gi >= 0 ? this.host.plan(gi) : null;
    $('#nb-trace-l').textContent = plan ? plan.label : 'Trace';
    $('#nb-trace').classList.toggle('on', gi >= 0);
    this.penEl.dataset.tool = this.tool;
    this.penEl.style.setProperty('--ink', this.hex());
  }
  hex() { return INKS.find((i) => i[0] === this.inkId)[1]; }

  bind() {
    const box = $('#nb-case');
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || this.busy) return;
      this.audio.click();
      if (b.dataset.ink) this.inkId = b.dataset.ink;
      else if (b.dataset.tool) { this.tool = b.dataset.tool; this.cancelText(); }
      else if (b.dataset.stamp) this.stamp = STAMPS.find((s) => s.id === b.dataset.stamp);
      else if (b.id === 'nb-undo') this.undo();
      else if (b.id === 'nb-clear') { this.pushHist(); this.ictx.clearRect(0, 0, PW, PH); this.scheduleSave(); this.audio.erase(); }
      else if (b.id === 'nb-trace') this.cycleGuide();
      else if (b.id === 'nb-brief') { if (this.host.openBriefing) this.host.openBriefing(); }
      this.renderCase();
    });
    $('#nb-prev').addEventListener('click', () => this.flip(-1));
    $('#nb-next').addEventListener('click', () => this.flip(1));
    $('#nb-guess').addEventListener('click', (e) => {
      const b = e.target.closest('button'); const p = this.curPage(); if (!b || !p) return;
      this.host.setTrust(p.id, b.dataset.g); this.audio.stamp(); this.renderGuess();
    });
    const root = $('#notebook');
    root.addEventListener('pointermove', (e) => {
      this.target.x = e.clientX; this.target.y = e.clientY;
      this.hover = !!e.target.closest('#nb-page');
    });
    root.addEventListener('pointerleave', () => { this.hover = false; });
    const ink = this.ink;
    ink.addEventListener('pointerdown', (e) => this.onDown(e));
    ink.addEventListener('pointermove', (e) => this.onMove(e));
    ['pointerup', 'pointercancel'].forEach((ev) => ink.addEventListener(ev, (e) => this.onUp(e)));
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); this.commitText(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.cancelText(); }
    });
    this.input.addEventListener('blur', () => { setTimeout(() => this.commitText(), 80); });
  }

  // ------------------------------------------------------------ pen follow (the floating pen)
  loopPen() {
    if (this.penRAF) return;
    const step = (now) => {
      if (!this.opened) { this.penRAF = 0; return; }
      const active = this.down || this.writing;
      const k = active ? 0.85 : 0.3;
      const ox = this.pos.x;
      this.pos.x += (this.target.x - this.pos.x) * k; this.pos.y += (this.target.y - this.pos.y) * k;
      const vx = this.pos.x - ox;
      this.lift += ((active ? 0 : 1) - this.lift) * 0.25;
      this.press *= 0.86;
      const bob = active ? 0 : Math.sin(now / 420) * 2.4;
      const press = this.tool === 'stamp' ? this.press * 22 : 0;
      this.penEl.style.transform = `translate(${this.pos.x - 4}px, ${this.pos.y - 30 + bob * this.lift + press}px)`;
      this.penRot.style.transform = `rotate(${Math.max(14, Math.min(46, 30 + vx * 0.35 + this.lift * 6))}deg)`;
      const st = this.penEl.style;
      st.setProperty('--sx', (3 + this.lift * 14).toFixed(1) + 'px'); st.setProperty('--sy', (5 + this.lift * 20).toFixed(1) + 'px');
      st.setProperty('--sb', (2 + this.lift * 7).toFixed(1) + 'px'); st.setProperty('--sa', (0.5 - this.lift * 0.22).toFixed(2));
      st.opacity = this.hover || this.writing ? 1 : 0;
      this.penRAF = requestAnimationFrame(step);
    };
    this.penRAF = requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ drawing
  pt(e) { return [(e.offsetX * PW) / this.ink.clientWidth, (e.offsetY * PH) / this.ink.clientHeight]; }
  onDown(e) {
    if (this.busy || !this.opened) return;
    e.preventDefault(); this.audio.init();
    this.target.x = e.clientX; this.target.y = e.clientY; this.hover = true;
    const [x, y] = this.pt(e);
    if (this.tool === 'text') { this.beginText(e, x, y); return; }
    this.pushHist();
    if (this.tool === 'stamp') { this.placeStamp(x, y); this.scheduleSave(); return; }
    this.ink.setPointerCapture(e.pointerId);
    this.down = true;
    this.stroke = { pts: [[x, y]], last: [x, y], mid: [x, y], tick: 0 };
    if (this.tool === 'marker') { this.snap = document.createElement('canvas'); this.snap.width = this.ink.width; this.snap.height = this.ink.height; this.snap.getContext('2d').drawImage(this.ink, 0, 0); }
    if (this.tool === 'pen') { const c = this.ictx; c.fillStyle = this.hex(); c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill(); }
  }
  onMove(e) {
    if (!this.down || !this.stroke) return;
    const s = this.stroke, [x, y] = this.pt(e), c = this.ictx;
    const d = Math.hypot(x - s.last[0], y - s.last[1]); if (d < 0.8) return;
    if (this.tool === 'pen') {
      c.strokeStyle = this.hex(); c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 2.5 + Math.max(0, 1.4 - d * 0.1);
      const mx = (s.last[0] + x) / 2, my = (s.last[1] + y) / 2;
      c.beginPath(); c.moveTo(s.mid[0], s.mid[1]); c.quadraticCurveTo(s.last[0], s.last[1], mx, my); c.stroke(); s.mid = [mx, my];
    } else if (this.tool === 'marker') {
      s.pts.push([x, y]);
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.ink.width, this.ink.height); c.drawImage(this.snap, 0, 0); c.setTransform(SC, 0, 0, SC, 0, 0);
      c.strokeStyle = MARKER[this.inkId]; c.globalAlpha = 0.5; c.lineWidth = 26; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); s.pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke(); c.globalAlpha = 1;
    } else if (this.tool === 'eraser') {
      c.globalCompositeOperation = 'destination-out'; c.lineWidth = 34; c.lineCap = 'round'; c.strokeStyle = '#000';
      c.beginPath(); c.moveTo(s.last[0], s.last[1]); c.lineTo(x, y); c.stroke(); c.globalCompositeOperation = 'source-over';
    }
    s.last = [x, y];
    const now = performance.now();
    if (now - s.tick > 60) { s.tick = now; if (this.tool === 'eraser') this.audio.erase(); else this.audio.scratch(d / 14); }
  }
  onUp(e) {
    if (!this.down) return;
    this.down = false; this.stroke = null; this.snap = null;
    try { this.ink.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    this.scheduleSave();
  }
  pushHist() { try { this.hist.push(this.ink.toDataURL('image/png')); if (this.hist.length > 12) this.hist.shift(); } catch { /* ignore */ } }
  undo() {
    if (this.busy) return;
    const url = this.hist.pop(); if (!url) { this.host.toast('Nothing to undo'); return; }
    this.paintInk(url); this.audio.erase(); this.scheduleSave();
  }
  paintInk(url) {
    const tok = ++this.loadToken;
    this.ictx.clearRect(0, 0, PW, PH);
    if (!url) return;
    const img = new Image();
    img.onload = () => { if (tok === this.loadToken) { this.ictx.save(); this.ictx.setTransform(1, 0, 0, 1, 0, 0); this.ictx.drawImage(img, 0, 0); this.ictx.restore(); } };
    img.src = url;
  }
  loadInk() { const p = this.curPage(); this.paintInk(p ? this.store.pages[p.key] : null); }

  placeStamp(x, y) {
    const st = this.stamp, col = this.hex(), c = this.ictx;
    c.save(); c.translate(x, y); c.rotate((Math.random() - 0.5) * 0.3);
    if (st.kind === 'text') {
      c.font = '400 34px "Permanent Marker", cursive'; const w = c.measureText(st.label).width, pad = 12;
      c.strokeStyle = col; c.fillStyle = col; c.globalAlpha = 0.9; c.lineWidth = 4;
      roundRect(c, -w / 2 - pad, -26, w + pad * 2, 52, 6); c.stroke(); c.lineWidth = 1.5; roundRect(c, -w / 2 - pad + 5, -21, w + pad * 2 - 10, 42, 4); c.stroke();
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(st.label, 0, 2);
      c.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 70; i++) { c.globalAlpha = Math.random() * 0.7; c.beginPath(); c.arc((Math.random() - 0.5) * (w + pad * 2), (Math.random() - 0.5) * 52, Math.random() * 2.2, 0, TAU); c.fill(); }
    } else drawMark(c, st.id, col, 1);
    c.restore(); this.audio.stamp(); this.press = 1;
  }

  // ------------------------------------------------------------ writing text (the pen writes it out letter by letter)
  beginText(e, x, y) {
    this.cancelText();
    const inp = this.input; inp.classList.remove('hidden'); inp.value = '';
    inp.style.left = Math.min(e.offsetX, this.ink.clientWidth - 240) + 'px'; inp.style.top = e.offsetY - 18 + 'px'; inp.style.color = this.hex();
    this.textAt = [x, y]; inp.focus();
  }
  cancelText() { if (this.input) { this.input.classList.add('hidden'); this.input.value = ''; } this.textAt = null; }
  commitText() {
    if (!this.textAt || this.busy) { return; }
    const text = this.input.value.trim(), at = this.textAt;
    this.input.classList.add('hidden'); this.input.value = ''; this.textAt = null;
    if (text) this.writeText(text, at[0], at[1]);
  }
  localToScreen(lx, ly) {
    this.probe.style.left = (lx * this.ink.clientWidth) / PW + 'px'; this.probe.style.top = (ly * this.ink.clientHeight) / PH + 'px';
    const r = this.probe.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];
  }
  async writeText(text, x0, y0) {
    this.busy = true; this.writing = true; this.pushHist();
    const c = this.ictx, size = 32, lh = 38, maxW = PW - x0 - 50;
    c.font = `700 ${size}px Gaegu, "Segoe Script", cursive`; c.fillStyle = this.hex(); c.textBaseline = 'alphabetic';
    const lines = []; let cur = '';
    text.split(' ').forEach((w) => { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    lines.push(cur);
    let y = y0 + 8;
    for (const line of lines) {
      let x = x0;
      for (const ch of line) {
        const w = c.measureText(ch).width;
        c.save(); c.translate(x, y + (Math.random() - 0.5) * 2.4); c.rotate((Math.random() - 0.5) * 0.06); c.fillText(ch, 0, 0); c.restore();
        x += w;
        const [sx, sy] = this.localToScreen(x, y - 6); this.target.x = sx; this.target.y = sy;
        if (ch !== ' ') this.audio.scratch(0.4);
        await sleep(34);
        if (!this.opened) break;
      }
      y += lh;
    }
    this.writing = false; this.busy = false; this.scheduleSave();
  }

  // ------------------------------------------------------------ plan tracing
  cycleGuide() {
    const p = this.curPage(), n = this.host.planCount(); if (!p || p.kind !== 'sketch' || !n) return;
    const cur = this.store.guides[p.key] ?? -1;
    this.store.guides[p.key] = cur + 1 >= n ? -1 : cur + 1; this.persist(); this.audio.paper();
    this.drawBg();
  }

  // ------------------------------------------------------------ paper
  makeGrain() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); const r = new Rng(77);
    for (let i = 0; i < 1800; i++) { x.fillStyle = r.next() > 0.5 ? 'rgba(120,90,50,0.10)' : 'rgba(255,255,255,0.18)'; x.fillRect(r.next() * 256, r.next() * 256, 1 + r.next() * 2, 1 + r.next() * 2); }
    return c;
  }
  wrap(ctx, text, maxW) {
    const lines = []; let cur = '';
    String(text).split(' ').forEach((w) => { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur); return lines;
  }
  drawBg() {
    const p = this.curPage(), c = this.bctx; if (!p) return;
    c.save(); c.clearRect(0, 0, PW, PH);
    if (p.kind === 'clues') this.paintCork(c); else this.paintPaper(c, p.kind);
    if (p.kind === 'sketch') this.paintSketch(c, p);
    else if (p.kind === 'people') this.paintPerson(c, p);
    else if (p.kind === 'case') this.paintCase(c);
    else if (p.kind === 'people-empty') this.paintNote(c, 'No one to write about yet.', 'Talk to the people you meet. What they say lands here.');
    else if (p.kind === 'clues') this.paintClues(c, p);
    else if (p.kind === 'photo') this.paintPhotoPage(c, p);
    else if (p.kind === 'ledger') this.paintLedger(c);
    // binding shadow
    const sh = c.createLinearGradient(0, 0, 46, 0); sh.addColorStop(0, 'rgba(0,0,0,0.28)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = sh; c.fillRect(0, 0, 46, PH);
    c.restore();
  }
  paintPaper(c, kind) {
    const g = c.createLinearGradient(0, 0, PW, PH); g.addColorStop(0, '#f8f1de'); g.addColorStop(1, '#eee2c4'); c.fillStyle = g; c.fillRect(0, 0, PW, PH);
    c.globalAlpha = 0.8; c.fillStyle = c.createPattern(this.grain, 'repeat'); c.fillRect(0, 0, PW, PH); c.globalAlpha = 1;
    c.lineWidth = 1;
    if (kind === 'sketch' || kind === 'photo') {
      c.strokeStyle = 'rgba(70,110,160,0.18)';
      for (let x = 56; x < PW; x += 37) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, PH); c.stroke(); }
      for (let y = 20; y < PH; y += 37) { c.beginPath(); c.moveTo(0, y); c.lineTo(PW, y); c.stroke(); }
    } else {
      c.strokeStyle = 'rgba(70,110,160,0.28)';
      for (let y = 150; y < PH - 10; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(PW, y); c.stroke(); }
      c.strokeStyle = 'rgba(200,70,70,0.4)'; c.beginPath(); c.moveTo(78, 0); c.lineTo(78, PH); c.stroke();
    }
  }
  paintCork(c) {
    const r = new Rng(31), g = c.createLinearGradient(0, 0, PW, PH); g.addColorStop(0, '#c49a62'); g.addColorStop(1, '#a87f4a'); c.fillStyle = g; c.fillRect(0, 0, PW, PH);
    for (let i = 0; i < 2600; i++) { c.fillStyle = r.next() > 0.5 ? 'rgba(80,50,20,0.22)' : 'rgba(255,225,170,0.22)'; c.beginPath(); c.arc(r.next() * PW, r.next() * PH, 0.8 + r.next() * 2.2, 0, TAU); c.fill(); }
    c.strokeStyle = '#6b4a2b'; c.lineWidth = 16; c.strokeRect(8, 8, PW - 16, PH - 16); c.strokeStyle = 'rgba(255,230,190,0.25)'; c.lineWidth = 2; c.strokeRect(17, 17, PW - 34, PH - 34);
  }
  paintNote(c, big, small) {
    c.fillStyle = 'rgba(30,36,51,0.5)'; c.font = '700 40px Gaegu, cursive'; c.textAlign = 'center'; c.fillText(big, PW / 2, PH / 2 - 10);
    c.font = '24px Gaegu, cursive'; c.fillStyle = 'rgba(30,36,51,0.4)'; c.fillText(small, PW / 2, PH / 2 + 30); c.textAlign = 'left';
  }
  tape(c, x, y, rot, col = 'rgba(240,160,180,0.85)') {
    c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = col; c.fillRect(-34, -11, 68, 22); c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 1;
    for (let i = -30; i < 34; i += 10) { c.beginPath(); c.moveTo(i, -11); c.lineTo(i + 6, 11); c.stroke(); }
    c.restore();
  }
  pin(c, x, y, col = '#d9402f') {
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(x + 3, y + 5, 9, 6, 0, 0, TAU); c.fill();
    const g = c.createRadialGradient(x - 3, y - 3, 1, x, y, 9); g.addColorStop(0, '#fff'); g.addColorStop(0.3, col); g.addColorStop(1, '#7a1d12'); c.fillStyle = g; c.beginPath(); c.arc(x, y, 8, 0, TAU); c.fill();
  }
  slip(c, x, y, w, head, body, o = {}) {
    c.font = '15px "Special Elite", "Courier New", monospace';
    const maxLines = o.maxLines || 12, lines = this.wrap(c, body, w - 28); let ls = lines.slice(0, maxLines); if (lines.length > maxLines) ls[maxLines - 1] = ls[maxLines - 1].replace(/.{0,3}$/, '...');
    const h = 54 + ls.length * 19 + (o.meta ? 14 : 0);
    c.save(); c.translate(x + w / 2, y + h / 2); c.rotate(o.rot || 0); c.translate(-w / 2, -h / 2);
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(5, 7, w, h);
    c.fillStyle = o.color || '#fff7c9'; c.fillRect(0, 0, w, h);
    if (o.lined) { c.strokeStyle = 'rgba(80,120,170,0.25)'; for (let yy = 50; yy < h - 4; yy += 19) { c.beginPath(); c.moveTo(0, yy); c.lineTo(w, yy); c.stroke(); } }
    c.fillStyle = '#3a2a22'; c.font = '16px "Permanent Marker", cursive'; c.fillText(String(head).slice(0, 34), 14, 28);
    if (o.meta) { c.font = '12px "Special Elite", monospace'; c.fillStyle = 'rgba(58,42,34,0.65)'; c.fillText(o.meta, 14, 44); }
    c.font = '15px "Special Elite", "Courier New", monospace'; c.fillStyle = '#2b2430';
    ls.forEach((l, i) => c.fillText(l, 14, 50 + (o.meta ? 14 : 0) + i * 19 + 10));
    if (o.pin) this.pin(c, w / 2, 8); if (o.tape) this.tape(c, w / 2, 4, (Math.random() - 0.5) * 0.3);
    c.restore(); return h;
  }
  paintSketch(c, p) {
    // header, doodles and the pocket watch
    c.fillStyle = 'rgba(30,36,51,0.55)'; c.font = '700 30px Gaegu, cursive'; c.fillText(['Floor sketches', 'Where do the rooms sit?', 'Patterns'][p.n] || 'Sketch', 70, 52);
    const watch = this.host.watchText();
    c.font = '20px Gaegu, cursive'; c.fillStyle = 'rgba(30,36,51,0.4)'; if (watch) c.fillText(watch, PW - 250, 50);
    this.tape(c, PW - 60, 36, 0.7);
    if (p.n === 0) { c.strokeStyle = 'rgba(120,80,40,0.16)'; c.lineWidth = 6; c.beginPath(); c.arc(PW - 140, PH - 90, 36, 0.4, 5.4); c.stroke(); }
    // doodle: magnifying glass
    c.save(); c.translate(PW - 70, PH - 70); c.strokeStyle = 'rgba(30,36,51,0.35)'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, 22, 0, TAU); c.moveTo(16, 16); c.lineTo(38, 38); c.stroke(); c.restore();
    const gi = this.store.guides[p.key] ?? -1;
    const plan = gi >= 0 ? this.host.plan(gi) : null;
    if (plan) this.paintGuide(c, plan);
  }
  /** Faint copy of a floor of the blueprint, to draw over. `plan.lines` are in a plan.width x plan.height viewport. */
  paintGuide(c, plan) {
    const w = plan.width || 960, h = plan.height || 600;
    const s = Math.min(900 / w, 520 / h), ox = (PW - w * s) / 2 + 20, oy = 112 + (520 - h * s) / 2;
    c.save(); c.lineCap = 'round';
    for (const kind of ['wall', 'door', 'stair', 'exit']) {
      c.strokeStyle = kind === 'wall' ? 'rgba(40,80,170,0.38)' : kind === 'exit' ? 'rgba(170,110,20,0.6)' : 'rgba(40,120,90,0.55)';
      c.lineWidth = kind === 'wall' ? 2.5 : 4; c.beginPath();
      for (const g of plan.lines) if (g.kind === kind) { c.moveTo(ox + g.x1 * s, oy + g.y1 * s); c.lineTo(ox + g.x2 * s, oy + g.y2 * s); }
      c.stroke();
    }
    c.fillStyle = 'rgba(40,80,170,0.55)'; c.font = '700 24px Gaegu, cursive'; c.textAlign = 'left';
    c.fillText(`${plan.label} plan, traced. Draw over it, or look for what the plan leaves blank.`, 70, 88); c.restore();
  }
  /** The Case page: each unmarked room against each tell. Green tick = the room shows it, red cross = it does not. */
  paintCase(c) {
    const b = this.host.caseBoard ? this.host.caseBoard() : null;
    if (!b) { this.paintNote(c, 'No case yet.', ''); return; }
    c.fillStyle = 'rgba(30,36,51,0.6)'; c.font = '700 30px Gaegu, cursive'; c.textAlign = 'left';
    c.fillText(`Case file: ${b.levelName}`, 70, 52);
    const req = b.tells.filter((t) => t.required).map((t) => t.label).join(' + ');
    c.font = '22px Gaegu, cursive'; c.fillStyle = 'rgba(30,36,51,0.55)';
    c.fillText(`The real room shows ALL of: ${req}. A copy shows only some.`, 70, 86);
    const left = 70, labelW = 400, top = 118, n = b.tells.length;
    const colW = Math.min(110, (PW - left - labelW - 50) / n), rowH = Math.min(70, 440 / Math.max(1, b.rooms.length));
    // header
    c.textAlign = 'center'; c.font = '700 17px Gaegu, cursive';
    b.tells.forEach((t, i) => {
      const x = left + labelW + colW * i + colW / 2;
      c.fillStyle = t.required ? '#8a3a10' : 'rgba(30,36,51,0.55)';
      const words = t.label.split(' ');
      c.fillText(words[0], x, top + 14); if (words[1]) c.fillText(words.slice(1).join(' '), x, top + 32);
      if (t.required) { c.strokeStyle = '#c9852e'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - colW * 0.4, top + 40); c.lineTo(x + colW * 0.4, top + 40); c.stroke(); }
    });
    const y0 = top + 56;
    b.rooms.forEach((r, i) => {
      const y = y0 + i * rowH;
      if (r.confirmed) { c.fillStyle = 'rgba(255,211,106,0.35)'; c.fillRect(left - 10, y - 4, labelW + colW * n + 20, rowH - 6); }
      c.strokeStyle = 'rgba(70,110,160,0.3)'; c.lineWidth = 1; c.beginPath(); c.moveTo(left - 10, y + rowH - 8); c.lineTo(left + labelW + colW * n + 10, y + rowH - 8); c.stroke();
      c.textAlign = 'left'; c.font = '20px Gaegu, cursive'; c.fillStyle = r.ruledOut ? 'rgba(30,36,51,0.35)' : 'rgba(30,36,51,0.85)';
      const lines = this.wrap(c, r.label, labelW - 20);
      lines.slice(0, 2).forEach((ln, k) => c.fillText(ln, left, y + 22 + k * 22));
      if (r.ruledOut) { c.strokeStyle = 'rgba(196,55,43,0.6)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(left - 4, y + rowH / 2 - 8); c.lineTo(left + labelW - 30, y + rowH / 2 - 8); c.stroke(); }
      b.tells.forEach((t, k) => {
        const x = left + labelW + colW * k + colW / 2, yy = y + rowH / 2 - 10, v = r.cells[t.id];
        c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round';
        if (v === 'yes') { c.strokeStyle = '#2f7d4f'; c.beginPath(); c.moveTo(x - 12, yy); c.lineTo(x - 3, yy + 10); c.lineTo(x + 14, yy - 12); c.stroke(); }
        else if (v === 'no') { c.strokeStyle = '#c4372b'; c.beginPath(); c.moveTo(x - 10, yy - 10); c.lineTo(x + 10, yy + 10); c.moveTo(x + 10, yy - 10); c.lineTo(x - 10, yy + 10); c.stroke(); }
        else { c.fillStyle = 'rgba(30,36,51,0.25)'; c.beginPath(); c.arc(x, yy, 3, 0, TAU); c.fill(); }
      });
    });
    c.textAlign = 'left'; c.font = '700 22px Gaegu, cursive'; c.fillStyle = 'rgba(30,36,51,0.6)';
    c.fillText(`Checks made: ${b.progress.n} of ${b.progress.of}.   Strikes: ${b.strikes} of ${b.strikeLimit}.`, 70, PH - 52);
    c.font = '19px Gaegu, cursive'; c.fillStyle = 'rgba(30,36,51,0.45)';
    c.fillText(b.answer ? 'One room fits everything you have checked. Press E on its plaque twice to claim it.' : 'Check the clock, wall, keepsake and vent in each unmarked room. Survey (R) twice for stillness.', 70, PH - 26);
  }
  paintPerson(c, p) {
    const def = OCCUPANTS[p.id]; if (!def) return;
    // polaroid
    c.save(); c.translate(190, 220); c.rotate(-0.05);
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(-100, -120, 224, 292); c.fillStyle = '#fffdf6'; c.fillRect(-110, -130, 224, 292);
    const pc = document.createElement('canvas'); pc.width = 196; pc.height = 214; drawPortrait(pc, def.style, 0, def.mood, def.ai); c.drawImage(pc, -96, -116);
    c.fillStyle = '#2b2430'; c.font = '700 28px Gaegu, cursive'; c.textAlign = 'center'; c.fillText(def.name.split(' ')[0], 2, 146);
    this.tape(c, -4, -132, 0.1, 'rgba(250,220,120,0.85)'); c.restore();
    c.fillStyle = 'rgba(30,36,51,0.6)'; c.font = '700 22px Gaegu, cursive'; c.textAlign = 'left'; c.fillText(def.name, 70, 70);
    c.font = '18px Gaegu, cursive'; c.fillStyle = 'rgba(30,36,51,0.45)'; c.fillText(def.title, 70, 96);
    c.font = '700 26px Gaegu, cursive'; c.fillStyle = 'rgba(30,36,51,0.3)'; c.fillText('my notes:', 70, 450);
    // statements
    const list = this.host.statements(p.id).slice(-6), cols = [{ x: 350, y: 54 }, { x: 710, y: 54 }];
    if (!list.length) { c.fillStyle = 'rgba(30,36,51,0.4)'; c.font = '700 28px Gaegu, cursive'; c.fillText('Nothing said yet. Ask them something.', 360, 120); return; }
    const colors = ['#fff7c9', '#e4f1ff', '#ffe4e8', '#e7f6dc', '#fff0d2', '#efe4ff'];
    list.forEach((it, i) => {
      const col = cols[0].y <= cols[1].y ? cols[0] : cols[1];
      const h = this.slip(c, col.x, col.y, 330, it.head, it.text, { color: colors[i % 6], rot: ((i % 3) - 1) * 0.018, tape: true, maxLines: 9, meta: it.meta });
      col.y += h + 20;
    });
  }
  paintClues(c, p) {
    const list = this.host.findings().slice(p.from, p.from + 6);
    if (!list.length) { c.fillStyle = 'rgba(255,255,255,0.8)'; c.font = '700 38px Gaegu, cursive'; c.textAlign = 'center'; c.fillText('Nothing pinned yet.', PW / 2, PH / 2 - 10); c.font = '26px Gaegu, cursive'; c.fillText('Examine objects, knock on walls and survey rooms. Each result is pinned here.', PW / 2, PH / 2 + 30); c.textAlign = 'left'; return; }
    const colors = { find: '#fff7c9', paper: '#fdfaf0', hint: '#d6f2f7', clock: '#e4f3d8', story: '#f7e2ea', photo: '#efe6d2' };
    const rr = new Rng(p.from + 5);
    list.forEach((f, i) => {
      const cx = 44 + (i % 3) * 346, cy = 44 + Math.floor(i / 3) * 336;
      this.slip(c, cx, cy, 316, f.title, f.text, { color: colors[f.type || 'find'], rot: (rr.next() - 0.5) * 0.05, pin: true, lined: f.type === 'paper', maxLines: 11, meta: f.meta });
    });
  }
  /**
   * The area ledger: for each floor, how much the plan leaves out and how much of it you have walked. When a floor's
   * remainder is zero there is nothing left to find on it, which saves searching a finished floor for a hidden door.
   */
  paintLedger(c) {
    const rows = this.host.ledger ? this.host.ledger() : [];
    c.fillStyle = 'rgba(30,36,51,0.65)'; c.font = '700 30px Gaegu, cursive'; c.textAlign = 'left';
    c.fillText('Area ledger: what the plan leaves out', 96, 52);
    c.font = '22px Gaegu, cursive'; c.fillStyle = 'rgba(30,36,51,0.5)';
    c.fillText('Walk into a room the plan leaves out and its size is written here.', 96, 84);
    c.fillText('When a floor has nothing left unwalked, there is nothing more to find on it.', 96, 112);
    let y = 160;
    for (const r of rows) {
      const done = r.unaccounted > 0 && r.remaining <= 0;
      c.fillStyle = 'rgba(30,36,51,0.8)'; c.font = '700 30px Gaegu, cursive';
      c.fillText(r.label, 96, y + 28);
      c.font = '700 26px Gaegu, cursive';
      c.fillStyle = r.unaccounted > 0 ? '#a63a30' : 'rgba(30,36,51,0.45)';
      c.fillText(r.unaccounted > 0 ? `plan leaves ${r.unaccounted} m\u00b2 out` : 'nothing missing from the plan', 260, y + 28);
      c.fillStyle = done ? '#2f7a4a' : 'rgba(30,36,51,0.7)';
      if (r.unaccounted > 0) c.fillText(done ? '\u2713 all found' : `${r.remaining} m\u00b2 still unwalked`, 640, y + 28);
      y += 40;
      c.font = '24px Gaegu, cursive'; c.fillStyle = '#1f3e63';
      for (const f of r.found) { c.fillText(`\u2022 ${f.label}: ${f.area} m\u00b2`, 130, y + 26); y += 40; }
      y += 12;
      if (y > PH - 60) break;
    }
    c.textAlign = 'left';
  }
  /** A found photograph, front and back taped side by side; the old single print when none is found through the story. */
  paintPhotoPage(c, p = {}) {
    const front = document.createElement('canvas'); front.width = 620; front.height = 720;
    if (!p.photoId || !drawStoryPhoto(front, p.photoId, false)) {
      drawPhoto(front, false);
      c.save(); c.translate(PW / 2, PH / 2 + 4); c.rotate(-0.025); c.drawImage(front, -297, -345, 594, 690); c.restore();
      this.tape(c, PW / 2 - 150, 60, -0.5, 'rgba(250,220,120,0.85)'); this.tape(c, PW / 2 + 150, 60, 0.5, 'rgba(250,220,120,0.85)');
      return;
    }
    const back = document.createElement('canvas'); back.width = 620; back.height = 720; drawStoryPhoto(back, p.photoId, true);
    const w = 446, h = 518;
    c.save(); c.translate(PW * 0.3, PH / 2 + 10); c.rotate(-0.035); c.drawImage(front, -w / 2, -h / 2, w, h); c.restore();
    c.save(); c.translate(PW * 0.72, PH / 2 + 18); c.rotate(0.03); c.drawImage(back, -w / 2, -h / 2, w, h); c.restore();
    this.tape(c, PW * 0.3, PH / 2 - h / 2 + 8, -0.08, 'rgba(250,220,120,0.85)');
    this.tape(c, PW * 0.72, PH / 2 - h / 2 + 16, 0.06, 'rgba(250,220,120,0.85)');
    c.fillStyle = 'rgba(30,36,51,0.75)'; c.font = '700 28px Gaegu, cursive'; c.textAlign = 'center';
    c.fillText('front', PW * 0.3, PH - 34); c.fillText('back', PW * 0.72, PH - 34); c.textAlign = 'left';
  }
}
