import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withFallback, createAssetStore } from '../js/engine/assets.js';

test('withFallback returns the loaded value when loading works', async () => {
  const r = await withFallback(async () => 42, () => 0);
  assert.deepEqual({ value: r.value, fallback: r.fallback }, { value: 42, fallback: false });
});

test('withFallback uses the fallback when loading throws, and never rejects', async () => {
  const r = await withFallback(async () => { throw new Error('404'); }, () => 'procedural');
  assert.equal(r.value, 'procedural');
  assert.equal(r.fallback, true);
  assert.match(r.error.message, /404/);
});

test('withFallback treats an empty result as a failure', async () => {
  const r = await withFallback(async () => null, () => 'procedural');
  assert.equal(r.fallback, true);
  assert.equal(r.value, 'procedural');
});

test('withFallback times out a stalled load', async () => {
  const r = await withFallback(() => new Promise(() => {}), () => 'procedural', { timeoutMs: 20 });
  assert.equal(r.fallback, true);
  assert.match(r.error.message, /timed out/);
});

test('withFallback survives a fallback that throws', async () => {
  const r = await withFallback(async () => { throw new Error('x'); }, () => { throw new Error('y'); });
  assert.equal(r.fallback, true);
  assert.equal(r.value, null);
});

test('the store caches by path and loads each file once', async () => {
  let calls = 0;
  const store = createAssetStore({ loaders: { model: async () => { calls++; return { mesh: true }; } } });
  const [a, b] = await Promise.all([store.model('m/clock.glb', () => 'f'), store.model('m/clock.glb', () => 'f')]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  assert.deepEqual(store.report().loaded, ['model:m/clock.glb']);
});

test('the store prefixes relative paths with the base and leaves absolute URLs alone', async () => {
  const seen = [];
  const store = createAssetStore({ base: 'assets/', loaders: { json: async (url) => { seen.push(url); return {}; } } });
  await store.json('data/a.json', () => ({}));
  await store.json('https://example.com/b.json', () => ({}));
  assert.deepEqual(seen, ['assets/data/a.json', 'https://example.com/b.json']);
});

test('a missing loader or failing file falls back and is reported', async () => {
  const logged = [];
  const store = createAssetStore({
    loaders: { audio: async () => { throw new Error('HTTP 404'); } },
    log: (key, reason) => logged.push([key, reason]),
  });
  const a = await store.audio('music/theme.mp3', () => 'synth');
  const m = await store.model('x.glb', () => 'box');           // no model loader at all
  assert.equal(a.value, 'synth');
  assert.equal(m.value, 'box');
  const rep = store.report();
  assert.equal(rep.fallbacks.length, 2);
  assert.equal(rep.pending, 0);
  assert.equal(logged.length, 2);
});

test('a throwing log callback cannot break loading', async () => {
  const store = createAssetStore({ loaders: {}, log: () => { throw new Error('log failed'); } });
  const r = await store.model('x.glb', () => 'box');
  assert.equal(r.value, 'box');
});
