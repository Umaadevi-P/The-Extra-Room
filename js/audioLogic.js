// Pure audio rules (no Web Audio, no DOM). Imported by js/audio.js and unit-tested in Node (tools/audio.test.mjs).
// Covers Requirements 15.2 (footstep timing/material), 15.3 (distance falloff), 15.4 (crossfade range),
// 15.5 (bus volumes), 15.6 (mute toggle) and 15.8 (near-silence periods).

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// ---------------------------------------------------------------- footsteps (15.2)
/** Distance covered per step, metres. Interval = stride / speed, so faster movement gives faster steps. */
export const STRIDE_M = 0.8;
export const MIN_STEP_INTERVAL = 0.22;
export const MAX_STEP_INTERVAL = 0.9;
/** Movement below this speed (m/s) produces no footsteps. */
export const MIN_STEP_SPEED = 0.2;

/** Seconds between footsteps for a ground speed in m/s, or Infinity when the Player is effectively still. */
export function footstepInterval(speed) {
  const s = num(speed, 0);
  if (s < MIN_STEP_SPEED) return Infinity;
  return clamp(STRIDE_M / s, MIN_STEP_INTERVAL, MAX_STEP_INTERVAL);
}

/**
 * Footstep timer. Call advance(dt, speed) every frame; it returns the number of steps (0 or 1 per call in practice)
 * that should sound this frame. The first step after standing still lands after half an interval so it feels immediate.
 */
export function createFootstepClock() {
  let acc = 0;
  return {
    advance(dt, speed) {
      const iv = footstepInterval(speed);
      if (iv === Infinity) { acc = 0; return 0; }
      if (acc === 0) acc = iv * 0.5;
      acc -= Math.max(0, num(dt, 0));
      if (acc > 0) return 0;
      acc += iv;
      return 1;
    },
    reset() { acc = 0; },
  };
}

/** Footstep sound profiles by floor material. Keys cover FLOOR_PATTERNS in js/engine/proceduralTextures.js. */
export const STEP_PROFILES = {
  parquet:  { freq: 1500, q: 1.2, dur: 0.07, peak: 0.10, thump: 120 },
  plank:    { freq: 1100, q: 1.0, dur: 0.08, peak: 0.10, thump: 95 },
  checker:  { freq: 2400, q: 1.4, dur: 0.05, peak: 0.12, thump: 130 },
  tile:     { freq: 2600, q: 1.5, dur: 0.05, peak: 0.12, thump: 125 },
  marble:   { freq: 3000, q: 1.8, dur: 0.06, peak: 0.13, thump: 140 },
  concrete: { freq: 1800, q: 1.0, dur: 0.06, peak: 0.10, thump: 110 },
  carpet:   { freq: 450,  q: 0.7, dur: 0.09, peak: 0.05, thump: 70 },
};
export const DEFAULT_STEP_MATERIAL = 'concrete';
/** Legacy room-theme keys (js/data/themes.js) mapped to a material for callers that only know the theme. */
const THEME_MATERIAL = {
  utility: 'concrete', storage: 'concrete', stairs: 'concrete', hall2: 'tile', hall5: 'tile', infirmary: 'tile',
  cafeteria: 'tile', kitchen: 'tile', gallery: 'marble',
};
export function stepProfile(material, run = false) {
  const base = STEP_PROFILES[material] || STEP_PROFILES[THEME_MATERIAL[material]] || STEP_PROFILES[DEFAULT_STEP_MATERIAL];
  return run ? { ...base, peak: base.peak * 1.35, dur: base.dur * 0.9 } : { ...base };
}

// ---------------------------------------------------------------- positional falloff (15.3)
/** Inverse-distance gain, the same curve as PannerNode distanceModel 'inverse' with clamped distance. */
export function distanceGain(dist, refDistance = 1.5, maxDistance = 30, rolloff = 1.4) {
  const d = clamp(num(dist, 0), refDistance, maxDistance);
  return refDistance / (refDistance + rolloff * (d - refDistance));
}

/** Directional weight in [0.4, 1]: sources behind the listener are slightly duller/quieter than ones in front. */
export function directionGain(yaw, listener, source) {
  const dx = num(source.x, 0) - num(listener.x, 0), dz = num(source.z, 0) - num(listener.z, 0);
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return 1;
  // Forward vector for yaw: Three.js camera looks down -Z when yaw = 0 and rotates about Y.
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const cos = (dx * fx + dz * fz) / len;
  return 0.7 + 0.3 * cos;
}

// ---------------------------------------------------------------- crossfade (15.4)
export const CROSSFADE_MIN = 0.5;
export const CROSSFADE_MAX = 2;
export const CROSSFADE_DEFAULT = 1.2;
/** Always returns a duration in [0.5, 2] seconds. */
export function crossfadeDuration(requested) {
  return clamp(num(requested, CROSSFADE_DEFAULT), CROSSFADE_MIN, CROSSFADE_MAX);
}

/** Ambience profile per room tone. filter = air bandpass Hz, air = air level, hum = mains hum level, drone = drone level. */
export const AMBIENCE_PROFILES = {
  default:    { filter: 420, air: 0.07, hum: 0.006, drone: 0.05 },
  utility:    { filter: 260, air: 0.08, hum: 0.016, drone: 0.06 },
  records:    { filter: 520, air: 0.05, hum: 0.008, drone: 0.04 },
  infirmary:  { filter: 700, air: 0.05, hum: 0.010, drone: 0.03 },
  extra:      { filter: 300, air: 0.03, hum: 0.002, drone: 0.07 },
  stairs:     { filter: 380, air: 0.06, hum: 0.006, drone: 0.05 },
  corridor:   { filter: 440, air: 0.06, hum: 0.008, drone: 0.04 },
};
export function ambienceProfile(kind) { return AMBIENCE_PROFILES[kind] || AMBIENCE_PROFILES.default; }

// ---------------------------------------------------------------- buses and mute (15.5, 15.6)
export const BUS_NAMES = ['master', 'music', 'ambience', 'effects'];
export function createVolumeState(saved = {}) {
  const v = (k, d) => clamp(num(saved[k], d), 0, 1);
  return {
    master: v('master', num(saved.volume, 0.7)),
    music: v('music', 0.6),
    ambience: v('ambience', 0.8),
    effects: v('effects', 0.9),
    muted: saved.muted === true,
  };
}
/** Returns a new state with one bus volume changed. Throws on an unknown bus. */
export function withVolume(state, bus, value) {
  if (!BUS_NAMES.includes(bus)) throw new Error(`Unknown audio bus: ${bus}`);
  return { ...state, [bus]: clamp(num(value, state[bus]), 0, 1) };
}
export const toggleMute = (state) => ({ ...state, muted: !state.muted });
/** Gain actually applied to the master node. */
export const effectiveMaster = (state) => (state.muted ? 0 : state.master);

/** True for a key event that should toggle mute (M key, not while typing in a form field, no modifier). */
export function isMuteKey(e) {
  if (!e || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  const t = e.target && e.target.tagName;
  if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || (e.target && e.target.isContentEditable)) return false;
  return e.code === 'KeyM' || e.key === 'm' || e.key === 'M';
}

// ---------------------------------------------------------------- near-silence (15.8)
export const QUIET_CYCLE_S = 80;      // length of one ambience cycle
export const QUIET_WINDOW_S = 14;     // near-silence length, always >= 10 s (Req 15.8)
export const QUIET_GAIN = 0.03;       // ambience bus gain inside a quiet window
export const QUIET_RAMP_S = 2;        // ramp into/out of the quiet window, not counted towards the window length

/** Offset of the quiet window inside each cycle for a Level (deterministic, differs per Level). */
export function quietOffset(levelId) {
  const id = Number.isInteger(levelId) ? levelId : 1;
  return 24 + ((id * 11) % 30);       // 24..53 s into the cycle; offset + window + ramp stays inside the cycle
}

/** Is `t` seconds since Level start inside a near-silence window? Deterministic and pure. */
export function isQuietAt(levelId, t) {
  if (!(t >= 0)) return false;
  const p = t % QUIET_CYCLE_S, o = quietOffset(levelId);
  return p >= o && p < o + QUIET_WINDOW_S;
}

/** All near-silence windows [start, end) for a Level from time 0 until `horizon` seconds. */
export function quietWindows(levelId, horizon) {
  const out = [], o = quietOffset(levelId);
  for (let c = 0; c * QUIET_CYCLE_S + o < horizon; c++) {
    const s = c * QUIET_CYCLE_S + o;
    out.push([s, Math.min(s + QUIET_WINDOW_S, horizon)]);
  }
  return out;
}

/** Ambience bus target gain for a time since Level start (quiet windows duck it to QUIET_GAIN). */
export function ambienceBusTarget(levelId, t) { return isQuietAt(levelId, t) ? QUIET_GAIN : 1; }

// ---------------------------------------------------------------- positional emitters (15.3)
/** Seconds until an emitter's next discrete sound; continuous emitters (hum) return null. */
export function nextEmitterDelay(kind, rand = Math.random) {
  if (kind === 'clock') return 1;                      // one tick per second
  if (kind === 'door') return 18 + rand() * 30;        // distant door thump, irregular
  return null;
}

// ---------------------------------------------------------------- sound events emitted by game.events
/**
 * Event name -> effect id and bus. `positional` events use info.position ({x,y,z}) when present.
 * Names come from js/engine/interactables.js and js/engine/extraRoomFlow.js.
 */
export const SOUND_EVENTS = {
  doorOpen:      { effect: 'doorOpen',  positional: true },
  doorClose:     { effect: 'doorClose', positional: true },
  doorLocked:    { effect: 'doorLocked', positional: true },
  drawer:        { effect: 'drawer',    positional: true },
  switch:        { effect: 'switch',    positional: true },
  extraReaction: { effect: 'extraReaction', positional: false },
  keyTurn:       { effect: 'keyTurn',   positional: false },
  exitUnlocked:  { effect: 'exitUnlocked', positional: false },
  wrongClaim:    { effect: 'wrongClaim', positional: false },
  puzzleWrong:   { effect: 'reject',     positional: false },
  puzzleSolved:  { effect: 'puzzleSolved', positional: false },
  paper:         { effect: 'paper',      positional: false },
  memory:        { effect: 'memory',     positional: false },
  handle:        { effect: 'handle',     positional: false },   // info.kind: an object's own sound (see objectSound)
  cue:           { effect: 'cue',        positional: false },   // info.cue: what a tell or a survey sounded like
  stairs:        { effect: 'stairs',     positional: false },
  patrolNear:    { effect: 'patrolNear', positional: true },
  patrolCaught:  { effect: 'patrolCaught', positional: false },
  blackout:      { effect: 'blackout',   positional: false },
};
export const isKnownSoundEvent = (name) => Object.prototype.hasOwnProperty.call(SOUND_EVENTS, name);

// ---------------------------------------------------------------- what things sound like
/** Each object kind (js/data/objectCatalogue.js) has the sound of what it is made of when it is handled. */
const MATERIAL_OF = {
  paper: ['notice', 'ledger', 'letter', 'diary', 'slip', 'papers', 'card_tent', 'plan_frame', 'calendar', 'clipboard', 'menu_board', 'spike', 'tags', 'sheet_music', 'slate'],
  clock: ['wall_clock', 'puzzle_clock', 'clock_faces', 'tall_clock'],
  glass: ['mirror', 'jars', 'keepsake', 'photo_frame', 'frame_down', 'portrait', 'thermometer', 'globe', 'inkwell', 'tray', 'place_setting'],
  metal: ['key_box', 'service_door', 'air_vent', 'gauge', 'dial', 'chute', 'door_plate', 'claim_plaque', 'light_switch', 'call_button', 'bell_pull', 'lamp', 'gramophone'],
  cloth: ['garment', 'rope', 'boots', 'suitcase', 'hook_board'],
  wood: ['drawers', 'trunk', 'wall_panel', 'easel', 'plant', 'stone_rim'],
};
const KIND_MATERIAL = Object.fromEntries(Object.entries(MATERIAL_OF).flatMap(([m, kinds]) => kinds.map((k) => [k, m])));
/** Material of an object kind: paper, clock, glass, metal, cloth or wood. */
export function objectMaterial(kind) { return KIND_MATERIAL[kind] || 'wood'; }

/**
 * What each tell sounds like when checked, present or absent, with the caption shown when sound captions are on.
 * The sound itself carries the answer: a player listening with eyes closed could tell a backwards clock from a normal one.
 */
export const TELL_CUES = Object.freeze({
  clock:  { yes: { cue: 'clockBack', caption: '[the clock ticks backwards: tock... tick]' }, no: { cue: 'clockFwd', caption: '[an ordinary tick, tick]' } },
  hollow: { yes: { cue: 'knockHollow', caption: '[a hollow knock echoes: there is space behind]' }, no: { cue: 'knockSolid', caption: '[a dull, solid knock]' } },
  object: { yes: { cue: 'objectWrong', caption: '[a small, wrong rattle inside it]' }, no: { cue: 'objectRight', caption: '[it settles back with a soft click]' } },
  hum:    { yes: { cue: 'humYes', caption: '[a low hum rises behind the vent]' }, no: { cue: 'humNo', caption: '[only moving air in the vent]' } },
  plate:  { yes: { cue: 'plateWrong', caption: '[the plate rings flat, a little out of true]' }, no: { cue: 'plateRight', caption: '[the plate gives a clean, bright ring]' } },
  still:  { yes: { cue: 'stillYes', caption: '[a steady tone: nothing has moved]' }, no: { cue: 'stillNo', caption: '[a bending tone: the room has shifted]' } },
});
export function tellCue(tell, present) {
  const t = TELL_CUES[tell];
  return t ? (present ? t.yes : t.no) : null;
}

// ---------------------------------------------------------------- the score
// Music is synthesised (js/audio.js) from these rules: a slow pad, a sparse melody drawn from each Level's scale, and
// Mother's three-note figure, which belongs to her alone. Moods change what plays: explore (the default), extra (inside an
// unmarked room: only the pad and Mother's figure), patrol (a low pulse and the melody stops), reveal (a short swell),
// quiet (the near-silence windows of 15.8) and menu.
export const MUSIC_MOODS = Object.freeze(['menu', 'explore', 'extra', 'patrol', 'reveal', 'quiet']);
/** Semitones above the root for Mother's figure: falling, like someone calling a name down a stairwell. */
export const MOTHER_MOTIF = Object.freeze([7, 3, 0]);
/** Per Level: root frequency (Hz), scale (semitones), seconds per melody step, chord roots (scale degrees) and character. */
export const SCORES = Object.freeze({
  menu: { root: 146.83, scale: [0, 2, 3, 7, 10], step: 2.6, chords: [0, 3, 4, 2], brightness: 900 },
  1: { root: 146.83, scale: [0, 2, 3, 5, 7, 8, 10], step: 2.4, chords: [0, 5, 3, 4], brightness: 1100 },   // D minor, warm
  2: { root: 164.81, scale: [0, 2, 3, 5, 7, 9, 10], step: 2.8, chords: [0, 3, 5, 4], brightness: 1500 },   // E dorian, clinical
  3: { root: 130.81, scale: [0, 2, 4, 6, 7, 9, 11], step: 2.2, chords: [0, 4, 1, 5], brightness: 1300 },   // C lydian, gilded and wrong
  4: { root: 123.47, scale: [0, 1, 3, 5, 7, 8, 10], step: 3.0, chords: [0, 1, 5, 3], brightness: 800 },    // B phrygian, dark
  5: { root: 138.59, scale: [0, 2, 3, 6, 7, 8, 11], step: 2.6, chords: [0, 3, 5, 6], brightness: 1000 },   // C# hungarian minor
});
export const scoreFor = (key) => SCORES[key] || SCORES[1];
const semi = (f, s) => f * Math.pow(2, s / 12);

/** Frequencies of the pad chord for a progression step: root, third-ish and fifth of the scale degree, an octave down. */
export function padChord(key, step) {
  const sc = scoreFor(key), deg = sc.chords[((step % sc.chords.length) + sc.chords.length) % sc.chords.length];
  const n = sc.scale.length, at = (d) => sc.scale[d % n] + 12 * Math.floor(d / n);
  return [at(deg), at(deg + 2), at(deg + 4)].map((s) => semi(sc.root / 2, s));
}

/** Next melody note: { freq, wait } with wait the seconds until the following one. `rand` is 0..1. Pure. */
export function melodyNote(key, prevDegree, rand) {
  const sc = scoreFor(key), n = sc.scale.length;
  const r = clamp(num(rand, 0.5), 0, 0.999);
  const move = [-2, -1, -1, 0, 1, 1, 2, 3][Math.floor(r * 8)];                 // mostly steps, sometimes a leap
  const degree = clamp(num(prevDegree, 4) + move, 0, n * 2 - 1);
  const s = sc.scale[degree % n] + 12 * Math.floor(degree / n);
  return { degree, freq: semi(sc.root, s + 12), wait: sc.step * (0.6 + r * 1.2) };
}

/** Mother's figure as frequencies, in a Level's key. */
export function motherPhrase(key) { const sc = scoreFor(key); return MOTHER_MOTIF.map((s) => semi(sc.root, s + 12)); }

/** Which mood should play now. Pure; the game passes what it knows. */
export function musicMood({ menu = false, patrol = false, inExtraCandidate = false, quiet = false, reveal = false } = {}) {
  if (menu) return 'menu';
  if (patrol) return 'patrol';
  if (reveal) return 'reveal';
  if (inExtraCandidate) return 'extra';
  if (quiet) return 'quiet';
  return 'explore';
}

/** Gains for each part of the score in a mood. */
export function moodMix(mood) {
  return ({
    menu: { pad: 0.9, melody: 0.8, mother: 0.6, pulse: 0 },
    explore: { pad: 0.7, melody: 0.55, mother: 0.25, pulse: 0 },
    extra: { pad: 0.45, melody: 0, mother: 0.8, pulse: 0 },
    patrol: { pad: 0.25, melody: 0, mother: 0, pulse: 1 },
    reveal: { pad: 1, melody: 0.7, mother: 1, pulse: 0 },
    quiet: { pad: 0.12, melody: 0, mother: 0, pulse: 0 },
  })[mood] || { pad: 0.7, melody: 0.55, mother: 0.25, pulse: 0 };
}
