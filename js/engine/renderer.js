// Three.js renderer shell: scene, first-person camera, render loop, resize,
// WebGL check, graphics quality, draw-call cap, FPS monitor and asset loaders.
// Three.js is resolved through the import map in index.html (pinned version).
import * as THREE from 'three';

export const EYE_HEIGHT = 1.65;          // metres, standing eye height (Req 1.1)
export const DRAW_CALL_CAP = 400;        // Req 19.1
export const LOW_FPS_THRESHOLD = 30;     // Req 19.3
export const LOW_FPS_SECONDS = 5;        // Req 19.3
export const QUALITY_LOW = 'low';
export const QUALITY_HIGH = 'high';

/* ---------- WebGL capability (Req 1.5) ---------- */

export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) {
    return false;
  }
}

export function showWebGLRequired(canvas) {
  const box = document.createElement('div');
  box.id = 'webgl-required';
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;' +
    'padding:2rem;text-align:center;color:#fff;background:#120a1f;font:600 1.4rem/1.4 system-ui,sans-serif;z-index:1000';
  box.textContent = 'WebGL is required to play The Extra Room. Please use a browser and device that support WebGL.';
  if (canvas && canvas.parentNode) canvas.parentNode.replaceChild(box, canvas);
  else document.body.appendChild(box);
  return box;
}

/* ---------- Rolling FPS average (Req 19.3) ---------- */

// Pure (no DOM/WebGL): feed it frame deltas; it reports when the rolling
// average has stayed below the threshold for the required continuous time.
export class FpsMonitor {
  constructor({ windowSeconds = 1, threshold = LOW_FPS_THRESHOLD, sustainSeconds = LOW_FPS_SECONDS } = {}) {
    this.windowSeconds = windowSeconds;
    this.threshold = threshold;
    this.sustainSeconds = sustainSeconds;
    this.reset();
  }
  reset() {
    this.samples = [];       // { dt }
    this.windowTime = 0;
    this.belowFor = 0;
    this.fps = 0;
    this.offered = false;
  }
  // Returns true exactly once, when the "offer low graphics" condition is met.
  sample(dt) {
    if (!(dt > 0) || !isFinite(dt)) return false;
    this.samples.push(dt);
    this.windowTime += dt;
    while (this.samples.length > 1 && this.windowTime - this.samples[0] >= this.windowSeconds) {
      this.windowTime -= this.samples.shift();
    }
    this.fps = this.samples.length / this.windowTime;
    if (this.fps < this.threshold) this.belowFor += dt;
    else this.belowFor = 0;
    if (!this.offered && this.belowFor >= this.sustainSeconds) {
      this.offered = true;
      return true;
    }
    return false;
  }
}

/* ---------- Texture / image loading with procedural fallback (Req 1.7) ---------- */

const warned = new Set();
function warnOnce(url, err) {
  if (warned.has(url)) return;
  warned.add(url);
  console.warn('[assets] Could not load "' + url + '", using a procedural fallback.', err && err.message ? err.message : '');
}

export function makeFallbackCanvas(size = 64, a = '#8a7f96', b = '#6b6178') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = a; g.fillRect(0, 0, size, size);
  g.fillStyle = b;
  const h = size / 2;
  g.fillRect(0, 0, h, h); g.fillRect(h, h, h, h);
  return c;
}

export function makeFallbackTexture(size = 64) {
  const tex = new THREE.CanvasTexture(makeFallbackCanvas(size));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Never rejects and never throws. `fallback` may be a () => Texture factory.
export function loadTexture(url, fallback = makeFallbackTexture) {
  return new Promise((resolve) => {
    const useFallback = (err) => {
      warnOnce(url, err);
      try { resolve(fallback()); } catch (e) { resolve(makeFallbackTexture()); }
    };
    try {
      new THREE.TextureLoader().load(
        url,
        (tex) => { tex.colorSpace = THREE.SRGBColorSpace; resolve(tex); },
        undefined,
        useFallback
      );
    } catch (e) { useFallback(e); }
  });
}

// Resolves to an HTMLImageElement, or a procedural canvas if loading fails.
export function loadImage(url, fallback = () => makeFallbackCanvas(128)) {
  return new Promise((resolve) => {
    const fail = (err) => {
      warnOnce(url, err);
      try { resolve(fallback()); } catch (e) { resolve(makeFallbackCanvas(128)); }
    };
    try {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => fail(new Error('image error'));
      img.src = url;
    } catch (e) { fail(e); }
  });
}

/* ---------- the grade: a touch of contrast and warmth, a vignette and film grain ---------- */
export const GRADE_SHADER = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.9 }, grain: { value: 0.022 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; uniform float vignette; uniform float grain; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      col = (col - 0.5) * 1.06 + 0.5;                                   // a little more contrast
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 0.92);                                     // slightly muted colour
      col *= mix(vec3(0.93, 0.97, 1.06), vec3(1.06, 1.0, 0.92), smoothstep(0.0, 0.6, l));   // cool shadows, warm lights
      vec2 d = vUv - 0.5;
      col *= 1.0 - vignette * smoothstep(0.32, 0.85, length(d * vec2(1.0, 0.85)));
      col += (hash(vUv * 917.0 + fract(time * 7.0)) - 0.5) * grain;
      gl_FragColor = vec4(max(col, 0.0), c.a);
    }`,
};

/* ---------- Renderer ---------- */

export function createRenderer({ canvas, quality = QUALITY_HIGH } = {}) {
  if (!canvas || !hasWebGL()) {
    showWebGLRequired(canvas);
    return null;
  }
  let gl;
  try {
    gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    showWebGLRequired(canvas);
    return null;
  }

  gl.info.autoReset = false;               // post-processing renders several passes a frame: count them all (Req 19.1)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0716);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 100);
  camera.position.set(0, EYE_HEIGHT, 0);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  const events = new EventTarget();
  const monitor = new FpsMonitor();
  const frameCallbacks = new Set();
  let currentQuality = QUALITY_HIGH;
  let running = false;
  let rafId = 0;
  let last = 0;
  let drawCallWarned = false;
  let viewCamera = null;                    // when set, frames are drawn from this camera instead of the player's

  function resize() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    gl.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (post) { post.composer.setPixelRatio(gl.getPixelRatio()); post.composer.setSize(w, h); }
  }

  function applyQuality(q) {
    currentQuality = q === QUALITY_LOW ? QUALITY_LOW : QUALITY_HIGH;
    const low = currentQuality === QUALITY_LOW;
    gl.shadowMap.enabled = !low;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    scene.traverse((o) => {
      if (o.isLight && o.castShadow !== undefined) o.userData.wantsShadow = o.userData.wantsShadow ?? o.castShadow;
      if (o.isLight && o.userData.wantsShadow !== undefined) o.castShadow = !low && o.userData.wantsShadow;
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; });
    });
    if (low) disablePost(); else enablePost();
    resize();
    events.dispatchEvent(new CustomEvent('qualitychange', { detail: currentQuality }));
  }

  // Draw-call cap check (Req 19.1). Call after a render.
  let lastCalls = 0;
  function checkDrawCalls() {
    const calls = gl.info.render.calls;
    lastCalls = calls;
    const ok = calls <= DRAW_CALL_CAP;
    if (!ok && !drawCallWarned) {
      drawCallWarned = true;
      console.warn('[renderer] ' + calls + ' draw calls exceeds the cap of ' + DRAW_CALL_CAP + '.');
    }
    return { calls, cap: DRAW_CALL_CAP, ok };
  }

  // ---- post-processing (High only): bloom on the lamps, then a grade with vignette and film grain ----
  // Loaded from the three.js addons on first use; if they cannot be fetched the plain renderer carries on.
  let post = null;
  let postLoading = null;
  function enablePost() {
    if (post || postLoading) return postLoading;
    postLoading = Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/ShaderPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
    ]).then(([EC, RP, UB, SP, OP]) => {
      postLoading = null;
      if (currentQuality !== QUALITY_HIGH) return null;
      const w = Math.max(1, canvas.clientWidth || window.innerWidth), h = Math.max(1, canvas.clientHeight || window.innerHeight);
      const composer = new EC.EffectComposer(gl);
      const renderPass = new RP.RenderPass(scene, camera);
      const bloom = new UB.UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.55, 0.82);
      const grade = new SP.ShaderPass(GRADE_SHADER);
      composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(grade); composer.addPass(new OP.OutputPass());
      composer.setSize(w, h);
      post = { composer, renderPass, bloom, grade };
      return post;
    }).catch((e) => { postLoading = null; console.warn('[renderer] post-processing unavailable, using the plain renderer.', e && e.message ? e.message : ''); return null; });
    return postLoading;
  }
  function disablePost() {
    if (!post) return;
    post.composer.dispose();
    post = null;
  }

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    const dt = last ? Math.min((now - last) / 1000, 0.25) : 0;
    last = now;
    gl.info.reset();
    frameCallbacks.forEach((cb) => cb(dt, now));
    const cam = viewCamera || camera;
    const fog = scene.fog;
    if (viewCamera) scene.fog = null;       // the overhead survey: same scene, seen from above, without fog
    if (post) {
      post.renderPass.camera = cam;
      post.grade.uniforms.time.value = now / 1000;
      post.grade.uniforms.vignette.value = viewCamera ? 0.15 : 0.9;
      post.composer.render(dt);
    } else gl.render(scene, cam);
    scene.fog = fog;
    checkDrawCalls();
    if (dt > 0 && monitor.sample(dt)) {
      events.dispatchEvent(new CustomEvent('offerlowgraphics', { detail: { fps: monitor.fps } }));
    }
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);

  const api = {
    THREE, scene, camera, gl, canvas, events, monitor,
    resize, checkDrawCalls,
    getQuality: () => currentQuality,
    setQuality: applyQuality,
    onFrame(cb) { frameCallbacks.add(cb); return () => frameCallbacks.delete(cb); },
    /** Draw from another camera (the overhead survey) until called with null. */
    setViewCamera(cam) { viewCamera = cam || null; },
    getViewCamera: () => viewCamera,
    start() {
      if (running) return;
      running = true; last = 0;
      monitor.reset();
      rafId = requestAnimationFrame(frame);
    },
    stop() { running = false; cancelAnimationFrame(rafId); },
    // Re-arm the low-fps offer (e.g. after the player declines).
    resetFpsMonitor() { monitor.reset(); },
    dispose() {
      api.stop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      disablePost();
      gl.dispose();
    },
    hasPost: () => !!post,
    /** Draw calls of the last finished frame, every pass included. */
    lastDrawCalls: () => lastCalls,
    loadTexture,
    loadImage
  };

  applyQuality(quality);
  return api;
}
