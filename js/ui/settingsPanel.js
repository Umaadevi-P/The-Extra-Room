// Shared settings controls used by the title screen and the pause menu (Req 2.8, 2.9, 15.5, 16.2, 19.2).
// buildSoundSliders(audio)            master, ambience and effects sliders wired to audio.setBusVolume
// buildSettingsPanel({store, audio})  sound sliders plus sensitivity, head bob and graphics quality
import { SENSITIVITY_MIN, SENSITIVITY_MAX } from './settings.js';

const BUSES = [['master', 'Master volume'], ['music', 'Music'], ['ambience', 'Ambience'], ['effects', 'Effects']];

function row(labelText, control, id) {
  const label = document.createElement('label');
  label.className = 'fp-row';
  const span = document.createElement('span');
  span.textContent = labelText;
  if (id) control.id = id;
  label.append(span, control);
  return label;
}

function slider(min, max, step, value, onInput) {
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(value);
  input.addEventListener('input', () => onInput(Number(input.value)));
  return input;
}

function toggle(on, onChange) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toggle';
  b.setAttribute('role', 'switch');
  const set = (v) => b.setAttribute('aria-checked', v ? 'true' : 'false');
  set(on);
  b.addEventListener('click', () => { const v = b.getAttribute('aria-checked') !== 'true'; set(v); onChange(v); });
  return b;
}

export function buildSoundSliders(audio) {
  const box = document.createElement('div');
  box.className = 'fp-group';
  BUSES.forEach(([bus, label]) => {
    const cur = audio && audio.vol ? audio.vol[bus] : 1;
    box.appendChild(row(label, slider(0, 1, 0.05, cur, (v) => { if (audio) audio.setBusVolume(bus, v); }), `fp-vol-${bus}`));
  });
  return box;
}

export function buildSettingsPanel({ store, audio }) {
  const s = store.get();
  const box = document.createElement('div');
  box.className = 'fp-group';
  box.appendChild(buildSoundSliders(audio));
  box.appendChild(row('Mouse sensitivity', slider(SENSITIVITY_MIN, SENSITIVITY_MAX, 0.05, s.sensitivity, (v) => store.set({ sensitivity: v })), 'fp-sensitivity'));
  box.appendChild(row('Head bob', toggle(s.headBob, (v) => store.set({ headBob: v })), 'fp-headbob'));
  const sel = document.createElement('select');
  [['high', 'High'], ['low', 'Low']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
  sel.value = s.quality;
  sel.addEventListener('change', () => store.set({ quality: sel.value }));
  box.appendChild(row('Graphics quality', sel, 'fp-quality'));
  box.appendChild(row('Sound captions', toggle(s.subtitles, (v) => store.set({ subtitles: v })), 'fp-subtitles'));
  box.appendChild(row('Reduce motion', toggle(s.reduceMotion, (v) => store.set({ reduceMotion: v })), 'fp-reducemotion'));
  box.appendChild(row('Strict mode (no checklist or tips)', toggle(s.strict, (v) => store.set({ strict: v })), 'fp-strict'));
  // keep the select in step when the low-graphics offer is accepted elsewhere
  store.subscribe((n) => { sel.value = n.quality; });
  return box;
}
