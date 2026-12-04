// Asset store: loads models (glTF), audio and generic files from assets/, with a procedural fallback for every one.
// Nothing here ever throws or rejects: a missing, slow or broken file gives { value: fallback(), fallback: true }, the
// failure is recorded for the QA report, and the game carries on. The core has no Three.js or DOM imports, so Node can test it.
// Texture and image loading with fallback already lives in engine/renderer.js (loadTexture, loadImage).
//
//   const assets = createAssetStore({ loaders: browserLoaders(THREE), base: 'assets/' });
//   const { value, fallback } = await assets.model('clock', () => buildProceduralClock());
//   assets.report()   { loaded: [...], fallbacks: [{ key, reason }], pending }
export const DEFAULT_TIMEOUT_MS = 8000;

/** Run `load`; on error, timeout or an empty result return the fallback instead. Never rejects. */
export async function withFallback(load, fallback, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  let timer;
  try {
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timed out')), timeoutMs); });
    const value = await Promise.race([Promise.resolve().then(load), timeout]);
    if (value === null || value === undefined) throw new Error('empty result');
    return { value, fallback: false, error: null };
  } catch (error) {
    let value = null;
    try { value = fallback ? fallback() : null; } catch { value = null; }
    return { value, fallback: true, error };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {object} o
 * @param {{model?:Function, audio?:Function, json?:Function}} o.loaders  each (url) => Promise<value>
 * @param {string} [o.base]        prefix for relative paths (default 'assets/')
 * @param {number} [o.timeoutMs]
 * @param {Function} [o.log]       called once per failed asset
 */
export function createAssetStore({ loaders = {}, base = 'assets/', timeoutMs = DEFAULT_TIMEOUT_MS, log = null } = {}) {
  const cache = new Map();            // key -> Promise<{ value, fallback, error }>
  const loaded = new Set();
  const fallbacks = new Map();        // key -> reason

  const resolveUrl = (path) => (/^(https?:)?\/\//.test(path) || path.startsWith('data:') ? path : base + path);

  function request(kind, path, fallback, options = {}) {
    const key = `${kind}:${path}`;
    if (cache.has(key)) return cache.get(key);
    const loader = loaders[kind];
    const job = withFallback(
      () => { if (!loader) throw new Error(`no ${kind} loader`); return loader(resolveUrl(path), options); },
      fallback,
      { timeoutMs },
    ).then((res) => {
      if (res.fallback) {
        const reason = res.error && res.error.message ? res.error.message : String(res.error);
        fallbacks.set(key, reason);
        if (log) { try { log(key, reason); } catch { /* logging must never break loading */ } }
      } else loaded.add(key);
      return res;
    });
    cache.set(key, job);
    return job;
  }

  return {
    model: (path, fallback, options) => request('model', path, fallback, options),
    audio: (path, fallback, options) => request('audio', path, fallback, options),
    json: (path, fallback, options) => request('json', path, fallback, options),
    /** Start loading several assets without waiting. Useful while a cinematic plays. */
    preload(list) {
      return Promise.all(list.map(({ kind, path, fallback }) => (this[kind] ? this[kind](path, fallback) : null)));
    },
    report() {
      return {
        loaded: [...loaded].sort(),
        fallbacks: [...fallbacks].map(([key, reason]) => ({ key, reason })).sort((a, b) => a.key.localeCompare(b.key)),
        pending: cache.size - loaded.size - fallbacks.size,
      };
    },
  };
}

/**
 * Browser loaders. Pass the Three.js namespace. GLTFLoader is imported on first use, so a failure to fetch the
 * addon only affects models (which then fall back), not the rest of the game.
 */
export function browserLoaders(THREE, { audioContext = () => null } = {}) {
  let gltfLoader = null;
  return {
    async model(url) {
      if (!gltfLoader) {
        const mod = await import('three/addons/loaders/GLTFLoader.js');
        gltfLoader = new mod.GLTFLoader();
      }
      const gltf = await gltfLoader.loadAsync(url);
      return gltf.scene;
    },
    async audio(url) {
      const ctx = audioContext();
      if (!ctx) throw new Error('no audio context yet');
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return ctx.decodeAudioData(await res.arrayBuffer());
    },
    async json(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  };
}
