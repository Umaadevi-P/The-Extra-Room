// Player settings (Req 2.8, 2.9, 19.2, 15.5): mouse sensitivity (0.2 to 3), head bob on/off and graphics
// quality (low/high), persisted in localStorage. Volume buses are owned and persisted by js/audio.js.
// The pure helpers and the storage functions have no DOM imports and run under Node.
export const SETTINGS_KEY = 'extraRoom.settings';
export const SENSITIVITY_MIN = 0.2;
export const SENSITIVITY_MAX = 3;
export const QUALITIES = Object.freeze(['low', 'high']);
export const DEFAULT_SETTINGS = Object.freeze({ sensitivity: 1, headBob: true, quality: 'high', hintSeen: false, strict: false, reduceMotion: false, subtitles: true });

export function normalizeSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const s = Number(r.sensitivity);
  return {
    sensitivity: Number.isFinite(s) ? Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, s)) : DEFAULT_SETTINGS.sensitivity,
    headBob: typeof r.headBob === 'boolean' ? r.headBob : DEFAULT_SETTINGS.headBob,
    quality: QUALITIES.includes(r.quality) ? r.quality : DEFAULT_SETTINGS.quality,
    hintSeen: r.hintSeen === true,
    strict: r.strict === true,           // strict mode: no checklist, objective line or Level 1 tips
    reduceMotion: r.reduceMotion === true,                                    // calmer title, no camera sway or flicker in menus and films
    subtitles: typeof r.subtitles === 'boolean' ? r.subtitles : DEFAULT_SETTINGS.subtitles,   // captions for sounds that carry information
  };
}

function getStorage(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function loadSettings(storage) {
  const st = getStorage(storage);
  if (!st) return normalizeSettings(null);
  try { return normalizeSettings(JSON.parse(st.getItem(SETTINGS_KEY) || 'null')); } catch { return normalizeSettings(null); }
}

export function saveSettings(settings, storage) {
  const st = getStorage(storage);
  if (!st) return false;
  try { st.setItem(SETTINGS_KEY, JSON.stringify(normalizeSettings(settings))); return true; } catch { return false; }
}

/**
 * Settings store: get() returns a copy, set(patch) validates, persists, applies to the attached targets
 * and notifies subscribers. attach({ controls, renderer }) may be called again after each new game.
 */
export function createSettingsStore({ storage } = {}) {
  let current = loadSettings(storage);
  const targets = {};
  const listeners = new Set();

  function apply() {
    if (targets.controls) {
      targets.controls.setSensitivity(current.sensitivity);
      targets.controls.setHeadBob(current.headBob);
    }
    if (targets.renderer && targets.renderer.getQuality() !== current.quality) targets.renderer.setQuality(current.quality);
  }

  const api = {
    get: () => ({ ...current }),
    set(patch) {
      current = normalizeSettings({ ...current, ...patch });
      saveSettings(current, storage);
      apply();
      listeners.forEach((fn) => fn({ ...current }));
      return { ...current };
    },
    attach(t = {}) { Object.assign(targets, t); apply(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  return api;
}
