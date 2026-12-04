// Interaction targeting (Req 4.2-4.5, 4.9).
//
// The targeting predicate and helpers are pure and have no imports, so they run in
// Node without Three.js. The raycaster is injected by the caller (game.js creates a
// THREE.Raycaster), which keeps this module free of Three.js side effects.

export const INTERACT_RANGE = 2.5;                 // metres (Req 4.2, 4.5)
export const CENTRE_CONE_DEG = 6;                  // half-angle of "at view centre" for point targets
export const CLEAR_DEADLINE_S = 0.2;               // highlight/Prompt removal limit (Req 4.5)

const CONE_COS = Math.cos((CENTRE_CONE_DEG * Math.PI) / 180);

/**
 * Pure targeting predicate. A candidate is targeted iff it is not a Prop, lies within
 * `range` metres of the player, and is inside the centred cone around the view direction.
 * @param {{x,y,z}} eye        player eye position
 * @param {{x,y,z}} forward    view direction (need not be normalised)
 * @param {{x,y,z}} pos        candidate position
 * @param {boolean} isProp     Props are never targeted (Req 4.9)
 */
export function isTargeted(eye, forward, pos, isProp, range = INTERACT_RANGE, coneCos = CONE_COS) {
  if (isProp) return false;
  const dx = pos.x - eye.x, dy = pos.y - eye.y, dz = pos.z - eye.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > range) return false;
  if (dist === 0) return true;
  const fl = Math.hypot(forward.x, forward.y, forward.z);
  if (fl === 0) return false;
  const cos = (dx * forward.x + dy * forward.y + dz * forward.z) / (dist * fl);
  return cos >= coneCos;
}

/** Distance-only form used on raycast hits, where the ray itself is the view-centre test. */
export function isHitTargetable(distance, isProp, range = INTERACT_RANGE) {
  return !isProp && distance <= range;
}

/** Resolve the interactable id and Prop flag from a mesh or its ancestors. */
export function resolveInteractable(object) {
  for (let o = object; o; o = o.parent) {
    const u = o.userData;
    if (!u) continue;
    if (u.propId !== undefined || u.isProp) return { id: u.propId ?? u.interactableId ?? null, isProp: true, object: o, userData: u };
    const id = u.interactableId ?? u.doorId;
    if (id !== undefined && !u.surface) return { id, isProp: false, object: o, userData: u };
  }
  return null;
}

/**
 * Pure selection: nearest eligible hit. Props and out-of-range hits are skipped,
 * but a nearer non-target solid (wall) hit is not: hits are assumed sorted by distance
 * and anything non-interactable in front occludes what is behind it.
 * @param {{distance:number, object:any}[]} hits sorted ascending
 */
export function pickTarget(hits, range = INTERACT_RANGE) {
  for (const hit of hits) {
    if (hit.distance > range) return null;
    const r = resolveInteractable(hit.object);
    if (!r) return null;                         // opaque geometry blocks the view
    if (r.isProp) continue;                      // Props never targeted, see-through for targeting
    if (isHitTargetable(hit.distance, r.isProp, range)) return { ...r, distance: hit.distance };
  }
  return null;
}

/**
 * Create the interaction system.
 * @param {object} opts
 * @param {object} opts.raycaster   THREE.Raycaster (injected)
 * @param {object} opts.camera      THREE.Camera
 * @param {object} [opts.domTarget] element for mouse activation (default: document)
 * @param {Function} [opts.isEnabled] returns false to suppress targeting/activation (e.g. overlays open)
 */
export function createInteraction({ raycaster, camera, domTarget, isEnabled = () => true } = {}) {
  const listeners = new Map();      // event -> Set<fn>
  const handlers = new Map();       // interactable type -> fn(target, ctx)
  let scene = null;
  let current = null;
  let disposed = false;

  const emit = (name, payload) => {
    const set = listeners.get(name);
    if (set) for (const fn of [...set]) fn(payload);
  };

  function on(name, fn) {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(fn);
    return () => listeners.get(name)?.delete(fn);
  }

  function setTarget(next) {
    const same = (current?.id ?? null) === (next?.id ?? null) && current?.object === next?.object;
    if (same) { current = next; return; }
    const previous = current;
    current = next;
    emit('targetchange', { target: current, previous });
  }

  /** Call every frame (>= 5 Hz keeps the 0.2 s clear deadline). */
  function updateTarget() {
    if (disposed) return null;
    if (!scene || !isEnabled()) { setTarget(null); return null; }
    raycaster.setFromCamera({ x: 0, y: 0 }, camera);
    raycaster.far = INTERACT_RANGE;
    const hits = raycaster.intersectObjects(scene.children, true)
      .filter((h) => {
        const u = h.object.userData;
        // decorative polish (dust, curtains, window panes, floor grime, junction darkening) never blocks or takes a target
        return h.object.visible !== false && !(u && (u.lightPlaceholder || u.effect || u.junctionDarkening));
      });
    setTarget(pickTarget(hits));
    return current;
  }

  function activate() {
    if (!current || !isEnabled()) return false;
    const type = current.userData.type ?? (current.userData.doorId !== undefined ? 'door' : undefined);
    const fn = handlers.get(type);
    emit('activate', { target: current });
    if (fn) fn(current, { type });
    return true;
  }

  function registerHandler(type, fn) { handlers.set(type, fn); }

  const onKey = (e) => { if (e.code === 'KeyE' && !e.repeat) activate(); };
  const onMouse = (e) => {
    if (e.button !== 0) return;
    if (typeof document !== 'undefined' && document.pointerLockElement == null) return; // click only captures pointer
    activate();
  };
  const mouseTarget = domTarget ?? (typeof document !== 'undefined' ? document : null);
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKey);
  mouseTarget?.addEventListener('mousedown', onMouse);

  return {
    on,
    registerHandler,
    setScene(root) { scene = root; setTarget(null); },
    updateTarget,
    activate,
    getTarget: () => current,
    dispose() {
      disposed = true;
      setTarget(null);
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey);
      mouseTarget?.removeEventListener('mousedown', onMouse);
      listeners.clear();
      handlers.clear();
    },
  };
}
