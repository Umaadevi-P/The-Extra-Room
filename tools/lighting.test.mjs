// Node tests for js/engine/lighting.js pure logic (Req 13.1-13.5). Run: node tools/lighting.test.mjs
import assert from 'node:assert/strict';
import {
  colourTemperatureFor, WARM_KELVIN, COLD_KELVIN, kelvinToRgb, lightColourFor, selectFlickerLights, maxFlickerCount,
  createFlickerState, flickerFactor, makeRng, MIN_FLICKER_INTERVAL, FLICKER_MIN_FACTOR, estimateAverageLuminance,
  MIN_AVERAGE_LUMINANCE, createLightingSystem,
} from '../js/engine/lighting.js';

// 13.1 warm rooms, cold institutional corridors; 13.4 override
assert.equal(colourTemperatureFor({ corridor: false, theme: 'lounge' }), WARM_KELVIN);
assert.equal(colourTemperatureFor({ corridor: true, theme: 'hall2' }), COLD_KELVIN);
assert.equal(colourTemperatureFor({ corridor: true, theme: 'hall1' }), WARM_KELVIN);
assert.equal(colourTemperatureFor({ corridor: true, theme: 'hall1', institutional: true }), COLD_KELVIN);
assert.equal(colourTemperatureFor({ corridor: false, colourTemperature: 9000 }), 9000);
assert.equal(colourTemperatureFor({ corridor: true, theme: 'hall2', colorTemperature: 2000 }), 2000);
const warm = kelvinToRgb(WARM_KELVIN), cold = kelvinToRgb(COLD_KELVIN);
assert.ok(warm[0] > warm[2] && cold[2] > cold[0] - 0.01 && cold[2] > warm[2]);
const ov = lightColourFor({ colourTemperature: 9000 }, '#ffb35a');
assert.ok(ov[2] > lightColourFor({}, '#ffb35a')[2]);

// 13.5 fewer than 25 % flicker, deterministic
for (let n = 0; n <= 200; n++) {
  const ids = Array.from({ length: n }, (_, i) => `l${i}`);
  for (const seed of [1, 7, 12345]) {
    const sel = selectFlickerLights(ids, seed);
    assert.ok(sel.length < n * 0.25 || n === 0 || sel.length === 0, `n=${n} sel=${sel.length}`);
    assert.equal(sel.length, maxFlickerCount(n));
    assert.equal(new Set(sel).size, sel.length);
    assert.deepEqual(sel, selectFlickerLights(ids, seed));
  }
}

// 13.5 flicker burst starts at least 4 s apart; never darker than the floor factor
const rng = makeRng(99);
const st = createFlickerState(0, rng());
const starts = [];
let last = -1;
for (let t = 0; t < 600; t += 0.016) {
  const f = flickerFactor(st, t, rng);
  assert.ok(f >= FLICKER_MIN_FACTOR - 1e-9 && f <= 1 + 1e-9);
  if (st.start !== last) { starts.push(st.start); last = st.start; }
}
assert.ok(starts[0] >= MIN_FLICKER_INTERVAL);
for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= MIN_FLICKER_INTERVAL, `${starts[i] - starts[i - 1]}`);

// 13.3 readability even with flicker at its dimmest
assert.ok(estimateAverageLuminance() >= MIN_AVERAGE_LUMINANCE);

// 19.2 / low graphics: system reports shadows off and works without a floor attached
const sys = createLightingSystem({ THREE: {}, quality: 'low' });
assert.equal(sys.shadowsEnabled(), false);
sys.setQuality('high');
assert.equal(sys.shadowsEnabled(), true);
sys.update(0.1);

console.log('lighting tests passed');
