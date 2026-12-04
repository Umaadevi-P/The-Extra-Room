// Node tests for js/ending.js pure logic (Req 11.1-11.6). Run: node tools/ending.test.mjs
import assert from 'node:assert/strict';
import {
  finalExitStatus, openFinalExit, createEscapeSequence, buildEndingContent, ENDING_OPTIONS, completeGame, DEFAULT_ESCAPE_ROUTE,
} from '../js/ending.js';
import { isGameCompleted } from '../js/saveSystem.js';

const st = (keys) => ({ collectedKeys: keys });
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

// 11.1 / 11.3: every key count 0..5
for (let k = 0; k <= 5; k++) {
  const s = finalExitStatus(st([0, 1, 2, 3, 4].map((i) => i < k)));
  assert.equal(s.unlocked, k === 5);
  assert.equal(s.required, 5 - k);
  if (k < 5) assert.ok(s.prompt.includes(String(5 - k)), s.prompt);
}
assert.match(finalExitStatus(st([true, false, true, true, true])).prompt, /1 Key still required \(Level 2\)/);

// 11.2
assert.equal(openFinalExit(st([true, true, true, true, false])).opened, false);
const r = openFinalExit(st([true, true, true, true, true]));
assert.ok(r.opened && r.sequence);
const seq = r.sequence;
const start = seq.position();
assert.deepEqual([start.x, start.z], [DEFAULT_ESCAPE_ROUTE[0].x, DEFAULT_ESCAPE_ROUTE[0].z]);
let guard = 0;
while (!seq.done && guard++ < 10000) seq.advance(0.1);
const end = seq.position();
const last = DEFAULT_ESCAPE_ROUTE.at(-1);
assert.ok(seq.done && Math.hypot(end.x - last.x, end.z - last.z) < 1e-9);

// 11.4
const c = buildEndingContent();
assert.ok(c.lines.some((l) => l.includes('Juno') && l.includes('Bram')));
assert.ok(c.survivors.includes('Ines Marlow'));

// 11.5
assert.deepEqual(ENDING_OPTIONS.map((o) => o.id), ['title', 'newGame']);

// 11.6
const store = mem();
assert.equal(isGameCompleted(store), false);
completeGame(store);
assert.equal(isGameCompleted(store), true);

console.log('ending tests passed');

// ---------------------------------------------------------------- Task 14: the walk out, the film, the stats
{
  const E = await import('../js/epilogue.js');
  const { ENDING } = await import('../js/data/story.js');
  const { createInitialState, applyCounted, addPlayTime } = await import('../js/progressionManager.js');
  // the ending is the walk out, with both siblings, and never a choice
  const content = buildEndingContent();
  for (const l of ENDING.lines) assert.ok(content.lines.includes(l));
  assert.ok(!content.lines.some((l) => /\b(choose|choice)\b/i.test(l)));
  assert.equal(ENDING_OPTIONS.length, 2, 'after the ending: back to the title or a new game, nothing else');
  // the film: under 40 seconds, beats in order, every caption inside it, skippable once
  assert.ok(E.EPILOGUE_SECONDS <= 40);
  let prev = 0;
  for (const c of E.EPILOGUE_CAPTIONS) { assert.ok(c.start >= prev && c.end <= E.EPILOGUE_SECONDS); prev = c.end; }
  assert.equal(E.EPILOGUE_CAPTIONS.length, ENDING.lines.length);
  let done = 0;
  const ctl = E.createEpilogueController({ onDone: () => done++ });
  ctl.skip(); ctl.update(100); ctl.skip();
  assert.equal(done, 1);
  assert.equal(E.epilogueFrame(0).dark, 1);
  assert.equal(E.epilogueFrame(E.EPILOGUE_SECONDS).done, true);
  // every frame draws
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, { get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : k === 'measureText' ? (s) => ({ width: String(s).length * 10 }) : (k in t ? t[k] : () => {})), set: (t, k, v) => { t[k] = v; return true; } });
  for (let t = 0; t <= E.EPILOGUE_SECONDS; t += 0.5) E.drawEpilogue(ctx, 1280, 720, E.epilogueFrame(t));
  // the stats say what happened
  let s = createInitialState();
  s = addPlayTime(s, 3725);
  s = applyCounted(s).state;
  s.collectedKeys = [true, true, true, true, true];
  s.completedObjectives.add('memory:l1_card'); s.completedObjectives.add('photo:photo_step');
  const rows = Object.fromEntries(E.formatStats(s).map((r) => [r.label, r.value]));
  assert.equal(rows['Time in the building'], '1 h 02 min');
  assert.equal(rows.Keys, '5 of 5');
  assert.equal(rows['Family memories found'], '2 of 20');
  assert.equal(rows['Times Mother counted you'], '1');
  // being counted costs a hint first, then nothing but your place on the floor
  let t2 = createInitialState();
  const a = applyCounted(t2); assert.equal(a.cost, 'hint'); assert.equal(a.state.hintsLeft, t2.hintsLeft - 1);
  t2 = { ...t2, hintsLeft: 0 };
  const b = applyCounted(t2); assert.equal(b.cost, 'moved'); assert.equal(b.state.hintsLeft, 0);
  console.log('ending Task 14 tests passed');
}
