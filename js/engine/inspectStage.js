// A small 3D stage for looking at one object up close: the examination view shows the real object here, lit like a
// photograph, turning slowly. Drag to turn it; it settles back to a slow spin when let go.
// It owns its own WebGL renderer on its own canvas, so it never touches the game's camera, scene or render loop.
//
//   const stage = createInspectStage(THREE, { width, height });
//   container.appendChild(stage.canvas);
//   stage.show(object3D)   frames and starts turning the object (the stage disposes it on the next show or dispose)
//   stage.clear()          stops, drops the object
//   stage.dispose()
export const AUTO_SPIN = 0.45;        // radians per second while nobody is dragging
export const DRAG_SPEED = 0.01;       // radians per pixel
export const MAX_TILT = 0.6;

/** Turn and tilt after a drag of (dx, dy) pixels. Pure. */
export function dragTurn(yaw, tilt, dx, dy) {
  return { yaw: yaw + dx * DRAG_SPEED, tilt: Math.max(-MAX_TILT, Math.min(MAX_TILT, tilt + dy * DRAG_SPEED)) };
}

export function createInspectStage(THREE, { width = 420, height = 420, background = null, spin = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'inspect-stage';
  let gl;
  try {
    gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
  } catch { return null; }
  gl.setPixelRatio(Math.min(2, (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)));
  gl.setSize(width, height, false);
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  if (background !== null) scene.background = new THREE.Color(background);
  const camera = new THREE.PerspectiveCamera(30, width / height, 0.01, 50);
  scene.add(new THREE.HemisphereLight(0xfff3e0, 0x2a1c44, 1.1));
  const key = new THREE.DirectionalLight(0xffe2b8, 2.4); key.position.set(2, 3, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc6ff, 1.2); rim.position.set(-3, 1.5, -2); scene.add(rim);

  const pivot = new THREE.Group();
  scene.add(pivot);
  let object = null, yaw = 0.5, tilt = 0.12, dragging = false, lastX = 0, lastY = 0, raf = 0, last = 0, disposed = false;

  function frame(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    obj.position.sub(centre);                                  // centre it on the pivot
    const radius = Math.max(0.05, size.length() / 2);
    const dist = radius / Math.sin((camera.fov * Math.PI) / 360) * 1.08;
    camera.position.set(0, radius * 0.15, dist);
    camera.near = dist / 50; camera.far = dist * 10;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  function freeObject() {
    if (!object) return;
    pivot.remove(object);
    object.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const m of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) {
        if (m.map && !m.userData.sharedMap) m.map.dispose();
        m.dispose();
      }
    });
    object = null;
  }

  function render() { pivot.rotation.set(tilt, yaw, 0); gl.render(scene, camera); }
  function loop(now) {
    if (disposed || !object) { raf = 0; return; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
    if (!dragging && spin) yaw += AUTO_SPIN * dt;
    render();
    raf = requestAnimationFrame(loop);
  }

  const onDown = (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); };
  const onMove = (e) => { if (!dragging) return; ({ yaw, tilt } = dragTurn(yaw, tilt, e.clientX - lastX, e.clientY - lastY)); lastX = e.clientX; lastY = e.clientY; };
  const onUp = () => { dragging = false; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  return {
    canvas, scene, camera, renderer: gl,
    show(obj) {
      freeObject();
      if (!obj) return false;
      object = obj; yaw = 0.5; tilt = 0.12;
      pivot.add(obj);
      frame(obj);
      render();
      if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
      return true;
    },
    renderOnce: render,
    resize(w, h) { gl.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); render(); },
    clear() { freeObject(); cancelAnimationFrame(raf); raf = 0; },
    dispose() {
      disposed = true;
      freeObject();
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      gl.dispose();
      if (gl.forceContextLoss) gl.forceContextLoss();
      canvas.remove();
    },
  };
}
