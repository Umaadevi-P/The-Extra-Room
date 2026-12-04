// First-person world characters (three.js) and optional Character_Image loading.
// The canvas 2D people used by portraits, notebook, photo and ending live in portraits.js.
import * as THREE from 'three';

const TAU = Math.PI * 2;

// ======================================================================================================
// First-person world characters (Requirement 18).
// createCharacter() returns a THREE.Group holding a procedurally built humanoid. When a Character_Image is
// configured for that character and loads, a transparent billboard replaces the figure. If it is not
// configured, or it fails to load, the procedural figure stays. No image file is ever required.
// ======================================================================================================

/** Folder the user uploads Character_Image files into (see assets/characters/MANIFEST.md). */
export const CHARACTER_IMAGE_DIR = 'assets/characters/';

/**
 * Character id -> filename. Images are only requested for ids listed in CHARACTER_IMAGES_ENABLED, so a
 * fresh checkout with no image files makes no requests and logs no 404s (Requirements 18.6, 19.10).
 */
export const CHARACTER_IMAGES = {
  player: 'player.png',
  ines: 'ines.png', tobias: 'tobias.png', wren: 'wren.png', calder: 'calder.png', priya: 'priya.png',
  lior: 'lior.png', noam: 'noam.png', hollis: 'hollis.png', odette: 'odette.png', silas: 'silas.png',
};
export const CHARACTER_IMAGES_ENABLED = new Set();

/** Enable image loading for the given character ids (or all listed ids when called with no argument). */
export function enableCharacterImages(ids = Object.keys(CHARACTER_IMAGES)) {
  ids.forEach((id) => { if (CHARACTER_IMAGES[id]) CHARACTER_IMAGES_ENABLED.add(id); });
}

const BODY_HEIGHT = 1.7; // metres, before style.height scaling
const imageCache = new Map(); // id -> Promise<THREE.Texture | null>

/** Load the Character_Image for an id. Resolves null (never rejects) when none is configured or loading fails. */
export function loadCharacterImage(id) {
  if (!CHARACTER_IMAGES_ENABLED.has(id) || !CHARACTER_IMAGES[id]) return Promise.resolve(null);
  if (!imageCache.has(id)) {
    imageCache.set(id, new Promise((resolve) => {
      try {
        new THREE.TextureLoader().load(
          CHARACTER_IMAGE_DIR + CHARACTER_IMAGES[id],
          (tex) => { tex.colorSpace = THREE.SRGBColorSpace; resolve(tex); },
          undefined,
          () => resolve(null),
        );
      } catch (e) { resolve(null); }
    }));
  }
  return imageCache.get(id);
}

function mat(color, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra }); }

/** Build the procedural humanoid from a cast style sheet. Feet at y = 0, facing +z. */
export function buildProceduralFigure(style = {}) {
  const g = new THREE.Group();
  g.name = 'figure';
  const skin = mat(style.skin || '#e4b999'), coat = mat(style.coat || '#5a6a86'), pants = mat(style.pants || '#33323f');
  const shoes = mat(style.shoes || '#1d1722'), hair = mat(style.hair || '#2b1b17');
  const add = (geo, m, x, y, z, parent = g) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); parent.add(mesh); return mesh; };

  // legs (pivot at hip so they can swing)
  const legs = [-1, 1].map((d) => {
    const hip = new THREE.Group(); hip.position.set(d * 0.1, 0.82, 0); g.add(hip);
    add(new THREE.CylinderGeometry(0.075, 0.065, 0.78, 8), pants, 0, -0.39, 0, hip);
    add(new THREE.BoxGeometry(0.12, 0.07, 0.24), shoes, 0, -0.8, 0.05, hip);
    return hip;
  });
  // torso
  const torso = add(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 10), coat, 0, 1.13, 0);
  if (style.inner) add(new THREE.BoxGeometry(0.1, 0.5, 0.01), mat(style.inner), 0, 1.15, 0.18);
  // arms (pivot at shoulder)
  const arms = [-1, 1].map((d) => {
    const sh = new THREE.Group(); sh.position.set(d * 0.27, 1.38, 0); g.add(sh);
    add(new THREE.CylinderGeometry(0.05, 0.045, 0.58, 8), coat, 0, -0.29, 0, sh);
    add(new THREE.SphereGeometry(0.05, 8, 6), skin, 0, -0.6, 0, sh);
    return sh;
  });
  // scarf / collar
  if (style.accent) {
    add(new THREE.TorusGeometry(0.16, 0.05, 6, 12), mat(style.accent), 0, 1.45, 0).rotation.x = Math.PI / 2;
    if (style.scarfTail) add(new THREE.BoxGeometry(0.08, 0.38, 0.03), mat(style.accent), 0.1, 1.25, 0.17);
  }
  // head
  const head = new THREE.Group(); head.position.set(0, 1.58, 0); g.add(head);
  add(new THREE.SphereGeometry(0.12, 14, 12), skin, 0, 0, 0, head).scale.set(1, 1.1, 1);
  add(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 8), skin, 0, -0.14, 0, head);
  const eyeM = mat('#1c1418');
  [-0.045, 0.045].forEach((x) => add(new THREE.SphereGeometry(0.015, 6, 5), eyeM, x, 0.015, 0.11, head));
  const hs = style.hairStyle || 'short';
  if (hs !== 'bald') {
    const cap = add(new THREE.SphereGeometry(0.13, 14, 10, 0, TAU, 0, Math.PI * (hs === 'cap' ? 0.42 : 0.55)), hs === 'cap' ? mat(style.accent || '#355') : hair, 0, 0.02, -0.005, head);
    cap.scale.set(1, 1.05, 1.02);
    if (hs === 'cap') add(new THREE.BoxGeometry(0.2, 0.01, 0.1), mat(style.accent || '#355'), 0, 0.05, 0.14, head);
  }
  if (hs === 'long' || hs === 'braid') add(new THREE.BoxGeometry(0.25, 0.3, 0.07), hair, 0, -0.08, -0.09, head);
  if (hs === 'bun' || hs === 'braid') add(new THREE.SphereGeometry(0.06, 8, 6), hair, 0, 0.15, -0.06, head);
  if (hs === 'curly') for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; add(new THREE.SphereGeometry(0.05, 6, 5), hair, Math.cos(a) * 0.1, 0.08 + (i % 2) * 0.04, Math.sin(a) * 0.1, head); }
  if (style.glasses) {
    const gm = mat(style.glassColor || '#2b2530');
    [-0.045, 0.045].forEach((x) => add(new THREE.TorusGeometry(0.03, 0.005, 5, 12), gm, x, 0.015, 0.115, head));
  }

  const s = style.height || 1;
  g.scale.setScalar(s);
  g.userData.parts = { legs, arms, torso, head };
  return g;
}

// ---- painted figures: the same illustrated people as the portraits and photographs, standing in the room ----
const PAINT_W = 256, PAINT_H = 512;
const PERSON_UNITS = 62;                    // drawPerson's figure height, feet to crown, in its own units
let blobTexture = null;

/** A soft round shadow for under the feet. */
function contactShadow() {
  if (!blobTexture) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgba(8,4,14,0.55)'); r.addColorStop(1, 'rgba(8,4,14,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    blobTexture = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.01;
  return m;
}

/**
 * A painted standee: a canvas drawn with drawPerson on an upright plane that turns to face the viewer, lit by the room.
 * It breathes (the canvas is repainted a few times a second when someone is near). Feet at y = 0.
 */
export function buildPaintedFigure(style = {}, { drawPerson, mood = 'neutral', ai = false } = {}) {
  if (typeof document === 'undefined' || !drawPerson) return null;
  const canvas = document.createElement('canvas');
  canvas.width = PAINT_W; canvas.height = PAINT_H;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const h = BODY_HEIGHT * (style.height || 1) * 1.04;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(h * PAINT_W / PAINT_H, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9 }));
  plane.position.y = h / 2;
  const g = new THREE.Group();
  g.name = 'painted';
  g.add(plane, contactShadow());
  const paint = (t) => {
    ctx.clearRect(0, 0, PAINT_W, PAINT_H);
    const sc = (PAINT_H * 0.93) / PERSON_UNITS / (style.height || 1);
    drawPerson(ctx, PAINT_W / 2, PAINT_H - 6, { ...style, height: style.height || 1 }, { scale: sc, fx: 0, fy: 1, t, mood, ai, moving: 0, noShadow: true });
    tex.needsUpdate = true;
  };
  paint(0);
  g.userData = { painted: true, plane, paint, lastPaint: 0 };
  return g;
}

/**
 * Create a world character. `def` is an OCCUPANTS entry ({ id, style }) or { id, style } for the player.
 * opts.drawPerson (from portraits.js) makes it a painted figure; without it the older primitive figure is used.
 * Returns a THREE.Group (feet at y = 0). group.userData = { characterId, usingImage, ready }, where `ready`
 * resolves once the image attempt has settled (the figure is shown immediately and swapped if an image loads).
 */
export function createCharacter(def, opts = {}) {
  const style = def.style || {};
  const group = new THREE.Group();
  group.name = `character:${def.id}`;
  const painted = buildPaintedFigure(style, { drawPerson: opts.drawPerson, mood: def.mood, ai: def.ai });
  const figure = painted || buildProceduralFigure(style);
  group.add(figure);
  group.userData = { characterId: def.id, usingImage: false, figure, painted: !!painted, seed: style.seed || 1 };

  group.userData.ready = loadCharacterImage(def.id).then((tex) => {
    if (!tex || !tex.image) return false;
    const h = (opts.height || BODY_HEIGHT) * (style.height || 1);
    const aspect = tex.image.width && tex.image.height ? tex.image.width / tex.image.height : 0.5;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.02 }));
    sprite.center.set(0.5, 0);
    sprite.scale.set(h * aspect, h, 1);
    sprite.name = 'billboard';
    group.add(sprite);
    group.add(contactShadow());
    figure.visible = false;
    group.userData.usingImage = true;
    return true;
  });
  return group;
}

/** Idle breathing, walking swing and head turn toward a target. Safe to call for image billboards (no-op). */
export function updateCharacter(group, t, { moving = 0, phase = 0, lookAt = null } = {}) {
  const ud = group.userData;
  if (!ud || ud.usingImage || !ud.figure) return;
  if (ud.painted) {
    const f = ud.figure.userData;
    // the standee turns to face you, and breathes: repainted about eight times a second
    if (lookAt) {
      const p = new THREE.Vector3(); group.getWorldPosition(p);
      f.plane.rotation.y = Math.atan2(lookAt.x - p.x, lookAt.z - p.z) - group.rotation.y;
    }
    if (t - f.lastPaint > 0.12) { f.lastPaint = t; f.paint(t); }
    return;
  }
  const { legs, arms, torso, head } = ud.figure.userData.parts;
  const sw = Math.sin(phase) * moving;
  legs[0].rotation.x = sw * 0.6; legs[1].rotation.x = -sw * 0.6;
  arms[0].rotation.x = -sw * 0.5; arms[1].rotation.x = sw * 0.5;
  torso.scale.y = 1 + Math.sin(t * 1.9 + ud.seed) * 0.012;
  if (lookAt) {
    const p = new THREE.Vector3(); group.getWorldPosition(p);
    head.rotation.y = THREE.MathUtils.clamp(Math.atan2(lookAt.x - p.x, lookAt.z - p.z) - group.rotation.y, -0.9, 0.9);
  }
}


