import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROLOGUE_SECONDS, BEATS, CAPTIONS, CUES, prologueFrame, createPrologueController, drawPrologue,
  hasSeenPrologue, markPrologueSeen, wakePitch, WAKE_SECONDS,
} from '../js/prologue.js';

test('the film is under a minute', () => {
  assert.ok(PROLOGUE_SECONDS < 60, `${PROLOGUE_SECONDS}s`);
  assert.ok(PROLOGUE_SECONDS >= 30, 'long enough to tell the story');
});

test('four beats cover the film with no gaps or overlaps', () => {
  assert.equal(BEATS.length, 4);
  assert.equal(BEATS[0].start, 0);
  for (let i = 1; i < BEATS.length; i++) assert.equal(BEATS[i].start, BEATS[i - 1].end);
  assert.equal(BEATS[3].end, PROLOGUE_SECONDS);
});

test('captions are in order, inside the film, and each is short enough to read', () => {
  let prevEnd = 0;
  for (const c of CAPTIONS) {
    assert.ok(c.start >= prevEnd, `"${c.text}" overlaps the one before`);
    assert.ok(c.end <= PROLOGUE_SECONDS);
    const words = c.text.split(/\s+/).length;
    assert.ok((c.end - c.start) >= Math.min(3, words / 3.5), `"${c.text}" is on screen too briefly to read`);
    prevEnd = c.end;
  }
});

test('every caption sits inside one beat', () => {
  for (const c of CAPTIONS) {
    const beat = BEATS.find((b) => c.start >= b.start && c.start < b.end);
    assert.ok(beat && c.end <= beat.end, `"${c.text}" crosses a beat boundary`);
  }
});

test('the timeline starts from black and ends in a flash', () => {
  assert.equal(prologueFrame(0).dark, 1);
  assert.equal(prologueFrame(0).beat, 'census');
  assert.ok(prologueFrame(PROLOGUE_SECONDS - 0.2).flash > 0.9);
  assert.equal(prologueFrame(PROLOGUE_SECONDS).done, true);
  assert.equal(prologueFrame(30).beat, 'night');
  assert.equal(prologueFrame(45).beat, 'wake');
});

test('captions type out and then fade', () => {
  const c = CAPTIONS[0];
  const start = prologueFrame(c.start + 0.1).caption;
  const mid = prologueFrame(c.start + 2).caption;
  const end = prologueFrame(c.end - 0.1).caption;
  assert.ok(start.shown.length < c.text.length);
  assert.equal(mid.shown, c.text);
  assert.ok(end.alpha < 0.5);
  assert.equal(prologueFrame(0.5).caption, null);
});

test('the story beats say what the premise needs: census, mother, hidden children, waking alone, the missing room', () => {
  const all = CAPTIONS.map((c) => c.text).join(' ').toLowerCase();
  for (const word of ['census', 'mother', 'children', 'wake', 'plan', 'room']) assert.ok(all.includes(word), word);
});

test('the controller finishes exactly once, whether it ends, is skipped, or both', () => {
  let done = 0;
  const a = createPrologueController({ onDone: () => done++ });
  a.update(PROLOGUE_SECONDS + 1); a.update(1); a.skip();
  assert.equal(done, 1);
  const b = createPrologueController({ onDone: () => done++ });
  b.skip(); b.skip(); b.update(5);
  assert.equal(done, 2);
  assert.equal(b.finished, true);
});

test('sound cues fire once each, in order, as time passes them', () => {
  const seen = [];
  const c = createPrologueController({ onCue: (cue) => seen.push(cue.at) });
  for (let t = 0; t < PROLOGUE_SECONDS; t += 0.5) c.update(0.5);
  assert.deepEqual(seen, CUES.map((x) => x.at));
});

test('the seen flag round-trips and survives broken storage', () => {
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  assert.equal(hasSeenPrologue(storage), false);
  assert.equal(markPrologueSeen(storage), true);
  assert.equal(hasSeenPrologue(storage), true);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(hasSeenPrologue(broken), false);
  assert.equal(markPrologueSeen(broken), false);
});

test('every frame of the film can be drawn, calm or not', () => {
  const grad = { addColorStop() {} };
  const calls = [];
  const ctx = new Proxy({}, {
    get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : (k in t ? t[k] : (...a) => { calls.push(String(k)); })),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  for (const calm of [false, true]) {
    for (let t = 0; t <= PROLOGUE_SECONDS; t += 0.25) drawPrologue(ctx, 1280, 720, prologueFrame(t), { calm });
  }
  assert.ok(calls.length > 1000, 'something was drawn');
});

test('the wake-up lifts the head from the floor to level and never overshoots', () => {
  assert.ok(wakePitch(0) < -0.5);
  assert.equal(wakePitch(WAKE_SECONDS), 0);
  assert.equal(wakePitch(WAKE_SECONDS * 3), 0);
  let prev = wakePitch(0);
  for (let t = 0.1; t <= WAKE_SECONDS; t += 0.1) { const p = wakePitch(t); assert.ok(p >= prev - 1e-9 && p <= 0); prev = p; }
});
