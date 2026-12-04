// Procedural Web Audio system (Requirement 15). No sample files: ambience and effects are synthesised.
//
// Graph:  ambience layers -> ambienceBus -+
//         positional emitters (Panner) ---+-> ambienceBus -> master -> compressor -> destination
//         one-shots / footsteps -> fxBus ---------------------^
//
// Pure rules (footstep timing, crossfade range, quiet windows, volume state) live in js/audioLogic.js and are Node-tested.
// Wiring is done by js/game.js (task 9.7): call audio.bindInput() once, audio.playEvent(name, info) for each sound event,
// audio.startLevel(levelId), audio.enterRoom(roomTone), audio.update(dt, { position, yaw, speed, material }),
// audio.setEmitters([{ id, kind: 'hum'|'clock'|'door', x, y, z }]) when a floor loads.
import {
  createVolumeState, withVolume, toggleMute, effectiveMaster, isMuteKey, createFootstepClock, stepProfile,
  crossfadeDuration, ambienceProfile, ambienceBusTarget, QUIET_RAMP_S, distanceGain, nextEmitterDelay, SOUND_EVENTS,
  objectMaterial, scoreFor, padChord, melodyNote, motherPhrase, moodMix,
} from './audioLogic.js';

const STORE_KEY = 'extraRoom.audio';

export class AudioEngine {
  constructor() {
    this.ctx = null; this.ready = false;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch { /* no storage */ }
    this.vol = createVolumeState(saved);
    this.levelId = 1; this.levelTime = 0; this.roomKind = 'default';
    this.layers = new Set(); this.emitters = new Map();
    this.footsteps = createFootstepClock();
    this._dest = null; this._inputBound = false;
  }

  // Back-compat accessors used by the existing UI (ui.js).
  get volume() { return this.vol.master; }
  get muted() { return this.vol.muted; }

  // ------------------------------------------------------------ lifecycle (15.7)
  /** Create / resume the context. Must be called from a user gesture; safe to call repeatedly. */
  init() {
    if (this.ready) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.amb = ctx.createGain(); this.amb.connect(this.master);
    this.fx = ctx.createGain(); this.fx.connect(this.master);
    // music: dry into its bus, and a long hall reverb that the effects also send a little into
    this.mus = ctx.createGain(); this.mus.connect(this.master);
    this.verb = ctx.createConvolver(); this.verb.buffer = this._impulse(3.2, 2.4);
    this.verbOut = ctx.createGain(); this.verbOut.gain.value = 0.55;
    this.verb.connect(this.verbOut); this.verbOut.connect(this.mus);
    this.fxSend = ctx.createGain(); this.fxSend.gain.value = 0.18; this.fx.connect(this.fxSend); this.fxSend.connect(this.verb);
    this.applyVolume();
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.ready = true;
    this.enterRoom(this.roomKind, 3);
    this._rebuildEmitters();
    if (this._musicWanted) this.startMusic(this._musicWanted.key, this._musicWanted.mood);
  }

  /** A stereo impulse response: decaying noise, darker as it fades. */
  _impulse(seconds, decay) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.9 - 0.75 * t); d[i] = lp * Math.pow(1 - t, decay); }
    }
    return b;
  }

  // ------------------------------------------------------------ the score
  /** Start (or switch) the generative score for a Level id or 'menu'. Safe before init: it starts once audio is allowed. */
  startMusic(key = 1, mood = 'explore') {
    this._musicWanted = { key, mood };
    if (!this.ready) return;
    if (this.music && this.music.key === key) { this.setMusicMood(mood); return; }
    this.stopMusic(2.5);
    const ctx = this.ctx;
    const m = { key, mood, step: 0, degree: 4, timers: [], parts: {}, stopped: false };
    for (const part of ['pad', 'melody', 'mother', 'pulse']) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(this.mus); g.connect(this.verb);
      m.parts[part] = g;
    }
    this.music = m;
    this.setMusicMood(mood, 4);
    this._padLoop(m);
    this._melodyLoop(m);
    this._motherLoop(m);
    this._pulseLoop(m);
  }
  setMusicMood(mood, seconds = 2.5) {
    if (this._musicWanted) this._musicWanted.mood = mood;
    const m = this.music;
    if (!m || !this.ready) return;
    m.mood = mood;
    const mix = moodMix(mood), t = this.ctx.currentTime;
    for (const [part, g] of Object.entries(m.parts)) g.gain.setTargetAtTime(mix[part] * 0.5, t, seconds / 3);
  }
  stopMusic(seconds = 2) {
    const m = this.music;
    if (!m) return;
    m.stopped = true;
    m.timers.forEach(clearTimeout);
    const t = this.ctx.currentTime;
    for (const g of Object.values(m.parts)) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, seconds / 3); setTimeout(() => g.disconnect(), seconds * 1000 + 600); }
    this.music = null;
  }
  _after(m, sec, fn) { if (!m.stopped) m.timers.push(setTimeout(() => { if (!m.stopped) fn(); }, sec * 1000)); }

  /** Slow chords: three detuned voices per note, filtered, swelling in and out over 14 s. */
  _padLoop(m) {
    const ctx = this.ctx, t = ctx.currentTime, dur = 14, sc = scoreFor(m.key);
    for (const f of padChord(m.key, m.step++)) {
      for (const det of [-6, 0, 7]) {
        const o = ctx.createOscillator(); o.type = det === 0 ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = sc.brightness * 0.6; lp.Q.value = 0.4;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(det === 0 ? 0.05 : 0.018, t + 5); g.gain.linearRampToValueAtTime(0.0001, t + dur + 4);
        o.connect(lp); lp.connect(g); g.connect(m.parts.pad); o.start(t); o.stop(t + dur + 4.2);
      }
    }
    this._after(m, dur, () => this._padLoop(m));
  }
  /** A felt-piano voice: a sine with a soft attack of harmonics, long decay into the reverb. */
  _pianoNote(dest, freq, peak = 0.05, len = 3.2, delay = 0) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    for (const [mult, amp] of [[1, 1], [2, 0.28], [3, 0.08]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * mult;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak * amp, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len / mult);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + len + 0.1);
    }
  }
  _melodyLoop(m) {
    const n = melodyNote(m.key, m.degree, Math.random());
    m.degree = n.degree;
    if (Math.random() > 0.18) this._pianoNote(m.parts.melody, n.freq, 0.05, 3.4);     // and sometimes a rest
    this._after(m, n.wait, () => this._melodyLoop(m));
  }
  /** Mother's figure, every 40 to 70 s: three falling notes. Louder inside an unmarked room. */
  _motherLoop(m) {
    this._after(m, 18 + Math.random() * 20, () => {
      motherPhrase(m.key).forEach((f, i) => this._pianoNote(m.parts.mother, f, 0.06, 4.2, i * 0.75));
      this._after(m, 22 + Math.random() * 30, () => this._motherLoop(m));
    });
  }
  /** The patrol pulse: two low notes like a slow heartbeat, a semitone apart. Silent unless the mood brings it up. */
  _pulseLoop(m) {
    const ctx = this.ctx, t = ctx.currentTime, root = scoreFor(m.key).root / 2;
    for (const [f, d] of [[root, 0], [root * Math.pow(2, 1 / 12), 0.42]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + d); g.gain.linearRampToValueAtTime(0.16, t + d + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.6);
      o.connect(g); g.connect(m.parts.pulse); o.start(t + d); o.stop(t + d + 0.7);
    }
    this._after(m, 1.6, () => this._pulseLoop(m));
  }

  /** Start audio on the first user click / key press (browsers block it earlier) and bind the M mute key. */
  bindInput(target = typeof window !== 'undefined' ? window : null) {
    if (!target || this._inputBound) return;
    this._inputBound = true;
    const start = () => { this.init(); };
    target.addEventListener('pointerdown', start, { once: true });
    target.addEventListener('click', start, { once: true });
    target.addEventListener('keydown', (e) => { if (isMuteKey(e)) this.setMuted(!this.vol.muted); });
  }

  // ------------------------------------------------------------ volumes (15.5, 15.6)
  applyVolume() {
    if (!this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(effectiveMaster(this.vol), t, 0.03);
    this.fx.gain.setTargetAtTime(this.vol.effects, t, 0.03);
    if (this.mus) this.mus.gain.setTargetAtTime(this.vol.music, t, 0.03);
    this._applyAmbienceBus(0.03);
  }
  _applyAmbienceBus(tc = QUIET_RAMP_S / 3) {
    if (!this.amb) return;
    this.amb.gain.setTargetAtTime(this.vol.ambience * ambienceBusTarget(this.levelId, this.levelTime), this.ctx.currentTime, tc);
  }
  setVolume(v) { this.setBusVolume('master', v); }
  setBusVolume(bus, v) { this.vol = withVolume(this.vol, bus, v); this.applyVolume(); this.save(); }
  setMuted(m) { if (m !== this.vol.muted) this.vol = toggleMute(this.vol); this.applyVolume(); this.save(); }
  toggleMute() { this.setMuted(!this.vol.muted); return this.vol.muted; }
  save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ master: this.vol.master, music: this.vol.music, ambience: this.vol.ambience, effects: this.vol.effects, muted: this.vol.muted })); } catch { /* ignore */ }
  }

  // ------------------------------------------------------------ level / room ambience (15.4, 15.8)
  /** Reset the near-silence schedule for a new Level. */
  startLevel(levelId) { this.levelId = levelId; this.levelTime = 0; this._applyAmbienceBus(); }

  /** Crossfade to the ambience of a room tone over 0.5-2 s. */
  enterRoom(kind = 'default', seconds) {
    this.roomKind = kind || 'default';
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = crossfadeDuration(seconds);
    for (const old of this.layers) this._fadeOut(old, t, dur);
    const layer = this._buildLayer(ambienceProfile(this.roomKind));
    layer.gain.gain.setValueAtTime(0, t);
    layer.gain.gain.linearRampToValueAtTime(1, t + dur);
    this.layers.add(layer);
  }
  /** Legacy name used by the 2D prototype. */
  setTone(kind) { this.enterRoom(kind); }

  _fadeOut(layer, t, dur) {
    this.layers.delete(layer);
    layer.gain.gain.cancelScheduledValues(t);
    layer.gain.gain.setValueAtTime(layer.gain.gain.value, t);
    layer.gain.gain.linearRampToValueAtTime(0, t + dur);
    setTimeout(() => { layer.nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } }); layer.gain.disconnect(); }, (dur + 0.2) * 1000);
  }

  _buildLayer(p) {
    const ctx = this.ctx, nodes = [];
    const gain = ctx.createGain(); gain.connect(this.amb);
    const air = ctx.createBufferSource(); air.buffer = this.noiseBuf; air.loop = true;
    const af = ctx.createBiquadFilter(); af.type = 'bandpass'; af.frequency.value = p.filter; af.Q.value = 0.5;
    const ag = ctx.createGain(); ag.gain.value = p.air;
    air.connect(af); af.connect(ag); ag.connect(gain); air.start(); nodes.push(air);
    [55, 82.5, 110.4].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = i === 1 ? 'triangle' : 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = p.drone / (i + 1);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + i * 0.03;
      const lg = ctx.createGain(); lg.gain.value = 0.02 / (i + 1);
      lfo.connect(lg); lg.connect(g.gain); lfo.start(); nodes.push(lfo);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 360;
      o.connect(lp); lp.connect(g); g.connect(gain); o.start(); nodes.push(o);
    });
    const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 100;
    const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 200; hf.Q.value = 8;
    const hg = ctx.createGain(); hg.gain.value = p.hum;
    hum.connect(hf); hf.connect(hg); hg.connect(gain); hum.start(); nodes.push(hum);
    return { gain: { gain: gain.gain, disconnect: () => gain.disconnect() }, nodes };
  }

  // ------------------------------------------------------------ per-frame update
  /**
   * @param {number} dt seconds since last frame
   * @param {{position?:{x:number,y?:number,z:number}, yaw?:number, speed?:number, material?:string, running?:boolean}} s
   */
  update(dt, s = {}) {
    this.levelTime += dt;
    if (!this.ready) return;
    this._applyAmbienceBus();
    if (s.position) this._setListener(s.position, s.yaw || 0);
    if (this.footsteps.advance(dt, s.speed || 0)) this.footstep(s.material, !!s.running);
    for (const e of this.emitters.values()) {
      if (e.delay == null) continue;
      e.delay -= dt;
      if (e.delay <= 0) { this._emitterPulse(e); e.delay = nextEmitterDelay(e.kind); }
    }
  }

  _setListener(p, yaw) {
    const L = this.ctx.listener, y = p.y == null ? 1.6 : p.y, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = y; L.positionZ.value = p.z;
      L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(p.x, y, p.z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
  }

  // ------------------------------------------------------------ positional sources (15.3)
  _panner(x, y, z) {
    const pn = this.ctx.createPanner();
    pn.panningModel = 'HRTF'; pn.distanceModel = 'inverse';
    pn.refDistance = 1.5; pn.maxDistance = 30; pn.rolloffFactor = 1.4;
    if (pn.positionX) { pn.positionX.value = x; pn.positionY.value = y; pn.positionZ.value = z; } else pn.setPosition(x, y, z);
    return pn;
  }

  /** Replace the positional emitters, e.g. when a floor loads. Each: { id, kind: 'hum'|'clock'|'door', x, y?, z }. */
  setEmitters(list = []) {
    this._emitterDefs = list;
    this._rebuildEmitters();
  }
  _rebuildEmitters() {
    for (const e of this.emitters.values()) this._disposeEmitter(e);
    this.emitters.clear();
    if (!this.ready || !this._emitterDefs) return;
    for (const d of this._emitterDefs) {
      const pn = this._panner(d.x, d.y == null ? 1.5 : d.y, d.z); pn.connect(this.amb);
      const e = { ...d, pn, nodes: [], delay: nextEmitterDelay(d.kind) };
      if (d.kind === 'hum') {
        const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 100 + ((d.x * 7 + d.z * 3) % 20);
        const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 220; f.Q.value = 10;
        const g = this.ctx.createGain(); g.gain.value = 0.05;
        o.connect(f); f.connect(g); g.connect(pn); o.start(); e.nodes.push(o);
      }
      this.emitters.set(d.id, e);
    }
  }
  _disposeEmitter(e) { e.nodes.forEach((n) => { try { n.stop(); } catch { /* ignore */ } }); try { e.pn.disconnect(); } catch { /* ignore */ } }
  _emitterPulse(e) {
    if (e.kind === 'clock') this._with(e.pn, () => this._tone(1800, 0.03, 'square', 0.03));
    else if (e.kind === 'door') this._with(e.pn, () => { this._noise(0.3, 300, 1, 0.12); this._tone(70, 0.25, 'sine', 0.1); });
  }
  /** Run a one-shot with its output redirected to `node`. */
  _with(node, fn) { const prev = this._dest; this._dest = node; try { fn(); } finally { this._dest = prev; } }

  /** Linear volume a source at `source` would have for a listener at `listener` (matches the Panner distance curve). */
  static gainAt(listener, source) { return distanceGain(Math.hypot(source.x - listener.x, (source.z ?? 0) - (listener.z ?? 0))); }

  // ------------------------------------------------------------ game sound events
  /** Play one of the events emitted by game.events / hooks.playSound. Unknown names are ignored. */
  playEvent(name, info = {}) {
    const def = SOUND_EVENTS[name];
    if (!def || !this.ready) return false;
    const run = () => this[def.effect] && this[def.effect](info);
    const p = info && info.position;
    if (def.positional && p) { const pn = this._panner(p.x, p.y == null ? 1.2 : p.y, p.z); pn.connect(this.fx); this._with(pn, run); setTimeout(() => pn.disconnect(), 3000); } else run();
    return true;
  }
  drawer() { this._noise(0.22, 900, 0.8, 0.06); this._tone(110, 0.2, 'triangle', 0.03, 0, 80); this._noise(0.06, 2200, 1.5, 0.05, 'bandpass', 0.2); }
  switch() { this._tone(1100, 0.03, 'square', 0.04); this._noise(0.04, 3000, 2, 0.05, 'bandpass', 0.03); }
  doorLocked() { this._noise(0.05, 1600, 3, 0.07); this._noise(0.05, 1300, 3, 0.07, 'bandpass', 0.09); this._tone(140, 0.1, 'sine', 0.04); }
  extraReaction() { this._tone(52, 2.2, 'sine', 0.12); this._tone(78, 1.8, 'triangle', 0.04, 0.2, 40); this._noise(1.6, 350, 0.6, 0.04, 'bandpass', 0.1); }
  keyTurn() { this._noise(0.05, 2400, 3, 0.07); this._tone(220, 0.25, 'triangle', 0.06, 0.05, 150); this.key(); }
  exitUnlocked() { this._tone(60, 1.2, 'sawtooth', 0.05, 0, 45); this._noise(0.5, 500, 1.5, 0.07); this._tone(330, 1.5, 'sine', 0.04, 0.3); }

  /** Footstep for a floor material (pattern name) at the current pace. */
  footstep(material, run = false) {
    const p = stepProfile(material, run);
    this._noise(p.dur, p.freq * (0.9 + Math.random() * 0.2), p.q, p.peak);
    this._tone(p.thump, 0.06, 'sine', p.peak * 0.6);
  }

  // ---------------------------------------------------------------- one-shots
  _env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _noise(dur, freq, q, peak, type = 'bandpass', delay = 0) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); this._env(g, t, 0.005, dur, peak);
    s.connect(f); f.connect(g); g.connect(this._dest || this.fx); s.start(t, Math.random()); s.stop(t + dur + 0.1);
  }
  _tone(freq, dur, type, peak, delay = 0, slideTo = null) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain(); this._env(g, t, 0.008, dur, peak);
    o.connect(g); g.connect(this._dest || this.fx); o.start(t); o.stop(t + dur + 0.1);
  }

  step(run, theme) { this.footstep(theme, run); }
  doorOpen() { this._noise(0.28, 700, 0.8, 0.07); this._tone(140, 0.2, 'triangle', 0.03, 0, 90); }
  doorClose() { this._noise(0.12, 500, 1, 0.08); this._tone(70, 0.12, 'sine', 0.07); }
  click() { this._tone(900, 0.04, 'square', 0.025); }
  hover() { this._tone(1400, 0.03, 'sine', 0.012); }
  paper() { this._noise(0.18, 3000, 0.7, 0.05); }
  blueprint(open) { this._noise(0.35, open ? 1500 : 900, 0.6, 0.05); this._tone(open ? 520 : 380, 0.2, 'sine', 0.025, 0.02, open ? 720 : 240); }
  key() { [880, 1318, 1760].forEach((f, i) => this._tone(f, 1.4, 'sine', 0.07 - i * 0.015, i * 0.09)); this._tone(220, 1.8, 'sine', 0.08); }
  chime() { this._tone(660, 1, 'sine', 0.04); this._tone(990, 1.2, 'sine', 0.025, 0.06); }
  mother() { this._tone(440, 0.9, 'sine', 0.03); this._tone(330, 1.2, 'sine', 0.03, 0.16); this._tone(220, 1.6, 'triangle', 0.02, 0.34); }
  settle() { this._noise(0.12, 260, 3, 0.05); this._tone(96, 0.18, 'sine', 0.035, 0.05); }
  reject() { this._tone(180, 0.25, 'sawtooth', 0.04, 0, 90); }
  heartbeat() { this._tone(60, 0.14, 'sine', 0.16); this._tone(54, 0.16, 'sine', 0.12, 0.2); }
  type() { this._tone(1500 + Math.random() * 300, 0.02, 'square', 0.008); }
  glitch(intensity = 1) {
    this._noise(0.25 * intensity + 0.1, 3200, 1.5, 0.09 * intensity, 'bandpass');
    this._noise(0.18, 220, 4, 0.08 * intensity, 'bandpass', 0.05);
    this._tone(1200, 0.2, 'sawtooth', 0.025 * intensity, 0, 80);
  }
  reconstruct() { for (let i = 0; i < 14; i++) this._tone(180 + i * 70, 0.5, 'sine', 0.012, i * 0.12, 260 + i * 90); this._noise(2, 900, 0.4, 0.04); }
  sealed() { this._tone(60, 0.9, 'sawtooth', 0.05, 0, 40); this._noise(0.4, 400, 2, 0.08); }
  vault(n) { this._tone(200 + n * 40, 0.5, 'square', 0.04); this._noise(0.2, 1800, 2, 0.06); }
  dawn() { [262, 330, 392, 523, 659].forEach((f, i) => this._tone(f, 4, 'sine', 0.05, i * 0.5)); }
  stinger(power = 1) { this._tone(48, 1.6, 'sine', 0.2 * power); this._tone(96, 1.2, 'triangle', 0.06 * power, 0.02, 40); this._noise(1.4, 500, 0.5, 0.07 * power); for (let i = 0; i < 6; i++) this._tone(300 + i * 90, 0.9, 'sine', 0.012, 0.1 + i * 0.07, 120 + i * 40); }
  swoosh(up = true) { this._noise(0.5, up ? 900 : 500, 0.5, 0.07); this._tone(up ? 140 : 220, 0.5, 'sine', 0.05, 0, up ? 380 : 90); }
  pageFlip() { this._noise(0.22, 4200, 0.6, 0.07); this._noise(0.14, 1200, 0.8, 0.05, 'bandpass', 0.05); }

  // ---- sounds that say what happened ----
  paper() { this._noise(0.16, 3600, 0.7, 0.06); this._noise(0.1, 1800, 1, 0.04, 'bandpass', 0.09); }
  memory() { this.paper(); if (this.music) motherPhrase(this.music.key).forEach((f, i) => this._pianoNote(this.music.parts.mother, f, 0.05, 3.5, 0.3 + i * 0.6)); else this.chime(); }
  wrongClaim() { this._tone(110, 0.8, 'sawtooth', 0.06, 0, 55); this._noise(0.5, 300, 1.2, 0.08); this._tone(233, 0.6, 'square', 0.02, 0.05, 116); }
  puzzleSolved() { [392, 494, 587, 784].forEach((f, i) => this._tone(f, 1.4, 'sine', 0.045, i * 0.12)); this._noise(0.3, 600, 1, 0.05); }
  stairs() { for (let i = 0; i < 4; i++) { this._noise(0.06, 900, 1.2, 0.07, 'bandpass', i * 0.28); this._tone(110, 0.08, 'sine', 0.05, i * 0.28); } }
  blackout() { this._tone(120, 0.5, 'sawtooth', 0.05, 0, 40); this._noise(0.35, 2600, 2, 0.05); this._tone(50, 1.6, 'sine', 0.12, 0.2); }
  patrolNear() { this._tone(41, 1.4, 'sine', 0.16); this._noise(0.9, 200, 1.5, 0.06); this._tone(330, 1.2, 'sine', 0.015, 0.3, 311); }
  patrolCaught() { this.stinger(0.8); }

  /** Handling an object: the sound of what it is made of (paper, a clock, glass, metal, cloth or wood). */
  handle(info = {}) {
    const m = objectMaterial(info.kind);
    if (m === 'paper') this.paper();
    else if (m === 'clock') { this._tone(1700, 0.03, 'square', 0.03); this._tone(1300, 0.03, 'square', 0.025, 0.5); }
    else if (m === 'glass') { this._tone(2400, 0.5, 'sine', 0.025); this._tone(3600, 0.35, 'sine', 0.012, 0.01); }
    else if (m === 'metal') { this._tone(900, 0.35, 'triangle', 0.03); this._noise(0.05, 3000, 2, 0.04); }
    else if (m === 'cloth') this._noise(0.28, 700, 0.5, 0.05);
    else { this._noise(0.07, 600, 1.4, 0.07); this._tone(160, 0.1, 'sine', 0.05); }
  }

  /** The sound of a tell's answer (see TELL_CUES in audioLogic.js). */
  cue(info = {}) {
    switch (info.cue) {
      case 'clockBack': for (let i = 0; i < 4; i++) this._tone(i % 2 ? 1700 : 1150, 0.035, 'square', 0.035, i * 0.55); break;   // tock-tick, reversed
      case 'clockFwd': for (let i = 0; i < 4; i++) this._tone(i % 2 ? 1150 : 1700, 0.035, 'square', 0.035, i * 0.55); break;
      case 'knockHollow': for (let i = 0; i < 3; i++) { this._tone(140, 0.5, 'sine', 0.12, i * 0.3, 120); this._noise(0.3, 260, 3, 0.07, 'bandpass', i * 0.3); } break;
      case 'knockSolid': for (let i = 0; i < 3; i++) { this._tone(95, 0.07, 'sine', 0.12, i * 0.3); this._noise(0.04, 700, 1, 0.07, 'bandpass', i * 0.3); } break;
      case 'objectWrong': for (let i = 0; i < 6; i++) this._tone(2200 + Math.random() * 900, 0.03, 'triangle', 0.025, 0.05 + i * 0.07); break;
      case 'objectRight': this._noise(0.05, 1500, 2, 0.05); this._tone(500, 0.06, 'sine', 0.03, 0.02); break;
      case 'humYes': this._tone(100, 2.2, 'sawtooth', 0.025); this._tone(50, 2.2, 'sine', 0.06); break;
      case 'humNo': this._noise(1.2, 500, 0.4, 0.04); break;
      case 'plateWrong': this._tone(1240, 1.0, 'sine', 0.03); this._tone(1275, 1.0, 'sine', 0.03); break;          // a beating, off-true ring
      case 'plateRight': this._tone(1240, 1.0, 'sine', 0.04); this._tone(2480, 0.6, 'sine', 0.012); break;
      case 'stillYes': this._tone(440, 1.6, 'sine', 0.035); break;
      case 'stillNo': this._tone(440, 1.6, 'sine', 0.035, 0, 392); break;
      default: this.click();
    }
  }
  stamp() { this._tone(90, 0.16, 'sine', 0.2); this._noise(0.08, 900, 1, 0.12); }
  scratch(v = 0.5) { this._noise(0.05, 2600 + Math.random() * 900, 1.2, 0.03 + 0.03 * Math.min(1, v)); }
  erase() { this._noise(0.07, 1500, 0.6, 0.035); }
}
