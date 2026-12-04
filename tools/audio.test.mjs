// Node tests for js/audioLogic.js and the js/audio.js module surface (Req 15). Run: node tools/audio.test.mjs
import assert from 'node:assert/strict';
import {
  footstepInterval, createFootstepClock, stepProfile, STEP_PROFILES, distanceGain, directionGain, crossfadeDuration,
  createVolumeState, withVolume, toggleMute, effectiveMaster, isMuteKey, isQuietAt, quietWindows, QUIET_WINDOW_S,
  QUIET_CYCLE_S, ambienceBusTarget, SOUND_EVENTS, isKnownSoundEvent,
} from '../js/audioLogic.js';
import { AudioEngine } from '../js/audio.js';

const FLOOR_PATTERNS = ['parquet', 'checker', 'carpet', 'concrete', 'marble', 'plank', 'tile']; // mirrors proceduralTextures.js (imports three)
// 15.2 footsteps: interval shrinks with speed, none when still, one profile per floor material
assert.equal(footstepInterval(0), Infinity);
assert.ok(footstepInterval(1.5) > footstepInterval(3));
for (let v = 0.2; v < 10; v += 0.1) { const i = footstepInterval(v); assert.ok(i >= 0.22 && i <= 0.9); }
for (const m of FLOOR_PATTERNS) assert.ok(STEP_PROFILES[m], `profile for ${m}`);
assert.notDeepEqual(stepProfile('carpet'), stepProfile('marble'));
assert.deepEqual(stepProfile('nope'), stepProfile('concrete'));
{
  const c = createFootstepClock(); let steps = 0;
  for (let t = 0; t < 10; t += 1 / 60) steps += c.advance(1 / 60, 2.5);
  const expected = 10 / footstepInterval(2.5);
  assert.ok(Math.abs(steps - expected) <= 1.5, `${steps} vs ${expected}`);
  assert.equal(c.advance(0.016, 0), 0);
}

// 15.3 falloff
assert.ok(distanceGain(2) > distanceGain(10) && distanceGain(10) > distanceGain(25));
assert.equal(distanceGain(0), 1);
assert.ok(directionGain(0, { x: 0, z: 0 }, { x: 0, z: -5 }) > directionGain(0, { x: 0, z: 0 }, { x: 0, z: 5 }));

// 15.4 crossfade clamp
for (const r of [undefined, -1, 0, 0.1, 0.5, 1, 2, 5, NaN]) { const d = crossfadeDuration(r); assert.ok(d >= 0.5 && d <= 2, String(r)); }

// 15.5 / 15.6 volumes and mute
{
  let s = createVolumeState({});
  s = withVolume(s, 'ambience', 2); assert.equal(s.ambience, 1);
  s = withVolume(s, 'effects', -1); assert.equal(s.effects, 0);
  assert.throws(() => withVolume(s, 'bogus', 1));
  assert.equal(effectiveMaster(toggleMute(s)), 0);
  assert.equal(effectiveMaster(toggleMute(toggleMute(s))), s.master);
  assert.equal(createVolumeState({ volume: 0.4 }).master, 0.4);
}
assert.ok(isMuteKey({ code: 'KeyM', target: { tagName: 'DIV' } }));
assert.ok(!isMuteKey({ code: 'KeyM', target: { tagName: 'INPUT' } }));
assert.ok(!isMuteKey({ code: 'KeyN', key: 'n' }));
assert.ok(!isMuteKey({ code: 'KeyM', ctrlKey: true }));

// 15.8 near-silence: every Level has a window >= 10 s, and sampling agrees with the windows
for (let level = 1; level <= 5; level++) {
  const w = quietWindows(level, 600);
  assert.ok(w.length >= 1);
  for (const [s, e] of w.slice(0, -1)) assert.ok(e - s >= 10 && e - s === QUIET_WINDOW_S);
  const [s, e] = w[0];
  assert.ok(e - s >= 10 && e <= QUIET_CYCLE_S);
  for (let t = s; t < e; t += 0.5) assert.equal(isQuietAt(level, t), true);
  assert.equal(isQuietAt(level, s - 0.01), false); assert.equal(isQuietAt(level, e), false);
  assert.ok(ambienceBusTarget(level, s + 1) < 0.1 && ambienceBusTarget(level, 0) === 1);
}

// sound events emitted by game hooks are all handled by an engine method
const names = ['doorOpen', 'doorClose', 'doorLocked', 'drawer', 'switch', 'extraReaction', 'keyTurn', 'exitUnlocked'];
const eng = new AudioEngine();
for (const n of names) { assert.ok(isKnownSoundEvent(n)); assert.equal(typeof eng[SOUND_EVENTS[n].effect], 'function', n); }
assert.equal(eng.playEvent('doorOpen'), false); // not started yet: no context, no throw
assert.equal(eng.playEvent('unknown'), false);
eng.setMuted(true); assert.equal(eng.muted, true);
eng.setBusVolume('ambience', 0.3); assert.equal(eng.vol.ambience, 0.3);

console.log('audio tests passed');

// ---------------------------------------------------------------- Task 7: sounds that mean something, and the score
{
  const L = await import('../js/audioLogic.js');
  const { OBJECT_KINDS } = await import('../js/data/objectCatalogue.js');
  const { TELLS } = await import('../js/data/clues.js');
  // every tell has a different sound for yes and no, each with a caption
  for (const tell of Object.keys(TELLS)) {
    const yes = L.tellCue(tell, true), no = L.tellCue(tell, false);
    assert.ok(yes && no, tell);
    assert.notEqual(yes.cue, no.cue, `${tell}: yes and no must sound different`);
    assert.ok(/^\[.+\]$/.test(yes.caption) && /^\[.+\]$/.test(no.caption), `${tell} captions`);
  }
  assert.equal(L.tellCue('nope', true), null);
  // every object kind has a material, and the engine can play every cue and event
  for (const k of Object.keys(OBJECT_KINDS)) assert.ok(['paper', 'clock', 'glass', 'metal', 'cloth', 'wood'].includes(L.objectMaterial(k)), k);
  for (const [n, d] of Object.entries(L.SOUND_EVENTS)) assert.equal(typeof eng[d.effect], 'function', `event ${n} -> ${d.effect}`);
  // the music bus exists and is clamped like the others
  let s = L.createVolumeState({});
  assert.equal(s.music, 0.6);
  s = L.withVolume(s, 'music', 3); assert.equal(s.music, 1);
  // the score: chords and melody stay in key, the melody keeps moving, Mother's figure falls
  for (const key of ['menu', 1, 2, 3, 4, 5]) {
    const sc = L.scoreFor(key);
    for (let i = 0; i < 8; i++) for (const f of L.padChord(key, i)) assert.ok(f > 40 && f < 600, `${key} chord ${f}`);
    let deg = 4, seen = new Set();
    for (let i = 0; i < 200; i++) { const n = L.melodyNote(key, deg, (i * 0.37) % 1); deg = n.degree; seen.add(Math.round(n.freq)); assert.ok(n.wait > 0.5 && n.wait < sc.step * 2); assert.ok(n.freq >= sc.root && n.freq < sc.root * 8); }
    assert.ok(seen.size >= 4, `${key} melody wanders`);
    const m = L.motherPhrase(key);
    assert.ok(m[0] > m[1] && m[1] > m[2], 'Mother\u2019s figure falls');
  }
  // moods
  assert.equal(L.musicMood({ patrol: true, inExtraCandidate: true }), 'patrol');
  assert.equal(L.musicMood({ inExtraCandidate: true }), 'extra');
  assert.equal(L.musicMood({ quiet: true }), 'quiet');
  assert.equal(L.musicMood({}), 'explore');
  assert.equal(L.moodMix('patrol').melody, 0);
  assert.equal(L.moodMix('extra').mother > L.moodMix('explore').mother, true);
  // music before audio is allowed is remembered, not an error
  eng.startMusic(2, 'explore'); assert.deepEqual(eng._musicWanted, { key: 2, mood: 'explore' });
  eng.setMusicMood('patrol'); assert.equal(eng._musicWanted.mood, 'patrol');
  console.log('audio Task 7 tests passed');
}
