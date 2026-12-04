// Meshes for the object catalogue (js/data/objectCatalogue.js): every Interactable, storytelling Prop and piece of furniture.
// Each object is built from shaped primitives merged into ONE vertex-coloured geometry, so an object costs one draw call
// (plus one for a readable surface such as a clock face, a notice or a photograph). No files are loaded, so nothing can
// fail to download; later tasks can swap a kind for a model through engine/assets.js and keep this as the fallback.
//
//   buildObject(THREE, def, place, { texCache, standMaterial })   an Interactable's object, positioned by placeObject()
//   buildInspectObject(THREE, def, { texCache })                   the same object, centred, for the examination view
//   buildFurniture(THREE, f, room, material)                       a piece of furniture over its footprint
//   buildProp(THREE, authoredKind, material)                       a storytelling Prop
// Interactable roots get their own material, so highlighting one object never lights another.
// Some roots carry userData.setState(index, count) to show a puzzle input's state, and userData.swingPart (the key box lid).
import { OBJECT_KINDS, objectKindFor, colourWordIn, propKindFor, furnitureFacing, STAND_HEIGHT } from '../data/objectCatalogue.js';

/* ------------------------------------------------------------------ palette */
const C = {
  oak: 0x6b4a2f, walnut: 0x4a3221, dark: 0x2b1d14, pine: 0x9a7448, brass: 0xb8923a, brassDark: 0x7a5f24, iron: 0x3a3d42,
  steel: 0x8a9096, cream: 0xeadfc6, paper: 0xf1e7d0, cork: 0x9c7a52, black: 0x161219, red: 0xa63a30, green: 0x3f6b4a,
  blue: 0x2f4f7a, yellow: 0xd9b23a, white: 0xe8e4da, cloth: 0x7a3b3b, linen: 0xd8d0be, leather: 0x5a3422, glass: 0xa8c4c8,
  porcelain: 0xe9e6df, plant: 0x6b5a32, chalk: 0x2e3a33, stone: 0x8d8a82, enamel: 0xf0ede4, rope: 0xb59a6a, wool: 0x6a5e72,
};
const TASSEL = { red: 0xb3342b, blue: 0x2f5aa0, green: 0x2f7a4a, yellow: 0xd8b23a, white: 0xe8e4da, black: 0x1b1a1f };

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => { let s = seed || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/* ------------------------------------------------------------------ the kit: primitives merged into one geometry */
function createKit(THREE) {
  const parts = [];
  const faces = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  function push(geo, x, y, z, colour, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    e.set(rx, ry, rz); q.setFromEuler(e); p.set(x, y, z); sc.set(sx, sy, sz); m4.compose(p, q, sc);
    g.applyMatrix4(m4);
    parts.push({ g, c: new THREE.Color(colour) });
  }
  const k = {
    box(w, h, d, x, y, z, c, rx, ry, rz) { push(new THREE.BoxGeometry(w, h, d), x, y, z, c, rx, ry, rz); return k; },
    cyl(rt, rb, h, x, y, z, c, seg = 14, rx = 0, ry = 0, rz = 0) { push(new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, c, rx, ry, rz); return k; },
    sphere(r, x, y, z, c, sx = 1, sy = 1, sz = 1, seg = 12) { push(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.66 | 0)), x, y, z, c, 0, 0, 0, sx, sy, sz); return k; },
    torus(r, t, x, y, z, c, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2) { push(new THREE.TorusGeometry(r, t, 8, 20, arc), x, y, z, c, rx, ry, rz); return k; },
    lathe(points, x, y, z, c, seg = 18) { push(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), seg), x, y, z, c); return k; },
    cone(r, h, x, y, z, c, seg = 14, rx = 0, ry = 0, rz = 0) { push(new THREE.ConeGeometry(r, h, seg), x, y, z, c, rx, ry, rz); return k; },
    /** A readable surface: a plane textured from a canvas drawing, `key` caches the texture. */
    face(key, draw, w, h, x, y, z, ry = 0, rx = 0, px = 256) { faces.push({ key, draw, w, h, x, y, z, ry, rx, px }); return k; },
    get empty() { return parts.length === 0; },
    geometry() {
      let n = 0;
      for (const { g } of parts) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
      let o = 0;
      for (const { g, c } of parts) {
        const pa = g.attributes.position.array, na = g.attributes.normal.array, cnt = g.attributes.position.count;
        pos.set(pa, o * 3); nor.set(na, o * 3);
        for (let i = 0; i < cnt; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; }
        o += cnt;
        g.dispose();
      }
      parts.length = 0;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeBoundingSphere();
      return geo;
    },
    faces,
  };
  return k;
}

/** A vertex-coloured material. `shared` ones are reused (furniture, props, stands) and never highlighted. */
export function kitMaterial(THREE, { shared = false, roughness = 0.75, metalness = 0.05 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  if (shared) m.userData.noHighlight = true;
  return m;
}

/** Turn a kit into a Mesh, with its readable faces as children. */
function finish(THREE, k, material, texCache) {
  const mesh = new THREE.Mesh(k.empty ? new THREE.BufferGeometry() : k.geometry(), material);
  for (const f of k.faces) {
    let entry = texCache && texCache.get(f.key);
    if (!entry) {
      const canvas = document.createElement('canvas');
      canvas.width = f.px; canvas.height = Math.max(16, Math.round(f.px * f.h / f.w));
      const ctx = canvas.getContext('2d');
      f.draw(ctx, canvas.width, canvas.height);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
      mat.userData.noHighlight = true;
      entry = { mat };
      if (texCache) texCache.set(f.key, entry);
    }
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.h), entry.mat);
    plane.position.set(f.x, f.y, f.z);
    plane.rotation.set(f.rx, f.ry, 0);
    mesh.add(plane);
  }
  return mesh;
}

/* ------------------------------------------------------------------ canvas drawings for readable faces */
const SERIF = "'Newsreader', Georgia, serif", COND = "'Barlow Condensed', 'Arial Narrow', sans-serif";

function paperBase(g, w, h, tint = '#f1e7d0') {
  g.fillStyle = tint; g.fillRect(0, 0, w, h);
  const grd = g.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.8);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(90,60,20,0.25)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
}
function lines(g, x, y, w, n, gap, colour = 'rgba(40,30,25,0.55)') {
  g.strokeStyle = colour; g.lineWidth = Math.max(1, gap * 0.12);
  const r = rng(n * 7 + x);
  for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(x, y + i * gap); g.lineTo(x + w * (0.55 + 0.45 * r()), y + i * gap); g.stroke(); }
}
function wrapTitle(g, text, x, y, maxW, size, font = SERIF, weight = '600') {
  g.font = `${weight} ${size}px ${font}`;
  const words = String(text).split(' '); let line = '', yy = y;
  for (const wd of words) { const t = line ? `${line} ${wd}` : wd; if (g.measureText(t).width > maxW && line) { g.fillText(line, x, yy); line = wd; yy += size * 1.15; } else line = t; }
  if (line) g.fillText(line, x, yy);
  return yy;
}

const DRAW = {
  clock: (g, w, h) => {
    const cx = w / 2, cy = h / 2, r = w * 0.46;
    g.fillStyle = '#efe6cf'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2b2118'; g.lineWidth = w * 0.012; g.stroke();
    g.fillStyle = '#2b2118'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${Math.round(w * 0.085)}px ${SERIF}`;
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2 - Math.PI / 2; g.fillText(String(i), cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78); }
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; const r0 = r * (i % 5 ? 0.93 : 0.89); g.lineWidth = i % 5 ? 1 : 2.5; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r * 0.97, cy + Math.sin(a) * r * 0.97); g.stroke(); }
  },
  dialFace: (g, w, h) => {
    g.fillStyle = '#e9dfc6'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.46, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2b2118'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(w * 0.12)}px ${COND}`;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 - Math.PI / 2; g.fillText(String(i + 1), w / 2 + Math.cos(a) * w * 0.33, h / 2 + Math.sin(a) * w * 0.33); }
  },
  notice: (title) => (g, w, h) => {
    paperBase(g, w, h);
    g.fillStyle = '#2b2118'; g.textAlign = 'left'; g.textBaseline = 'top';
    const y = wrapTitle(g, title.toUpperCase(), w * 0.1, h * 0.07, w * 0.8, Math.round(w * 0.09), COND, '700');
    g.fillStyle = '#a63a30'; g.fillRect(w * 0.1, y + w * 0.12, w * 0.8, 2);
    lines(g, w * 0.1, y + w * 0.22, w * 0.8, 9, h * 0.065);
    g.fillStyle = '#a63a30'; g.beginPath(); g.arc(w / 2, h * 0.035, w * 0.03, 0, Math.PI * 2); g.fill();
  },
  plan: (title, seed) => (g, w, h) => {
    g.fillStyle = '#1f3e63'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(220,236,255,0.85)'; g.lineWidth = 2;
    const r = rng(seed), cols = 3, rows = 2, mx = w * 0.08, my = h * 0.22, cw = (w - mx * 2) / cols, ch = (h - my - h * 0.1) / rows;
    for (let i = 0; i < cols * rows; i++) { if (i === (seed % 6) && r() > 0.2) continue; g.strokeRect(mx + (i % cols) * cw, my + Math.floor(i / cols) * ch, cw, ch); }
    g.fillStyle = 'rgba(220,236,255,0.9)'; g.textBaseline = 'top'; g.textAlign = 'left';
    wrapTitle(g, title.toUpperCase(), mx, h * 0.06, w - mx * 2, Math.round(h * 0.075), COND, '600');
  },
  calendar: (g, w, h) => {
    paperBase(g, w, h, '#f4ecd8');
    g.fillStyle = '#a63a30'; g.fillRect(0, 0, w, h * 0.2);
    g.fillStyle = '#f4ecd8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(h * 0.1)}px ${COND}`; g.fillText('NOVEMBER', w / 2, h * 0.1);
    g.fillStyle = '#2b2118'; g.font = `500 ${Math.round(h * 0.055)}px ${SERIF}`;
    for (let i = 0; i < 30; i++) { const x = w * 0.1 + (i % 7) * w * 0.13, y = h * 0.3 + Math.floor(i / 7) * h * 0.13; g.fillText(String(i + 1), x + w * 0.05, y); if (i < 17) { g.strokeStyle = 'rgba(40,30,25,0.6)'; g.beginPath(); g.moveTo(x, y + 6); g.lineTo(x + w * 0.1, y - 6); g.stroke(); } }
    g.strokeStyle = '#a63a30'; g.lineWidth = 3; g.beginPath(); g.arc(w * 0.1 + (17 % 7) * w * 0.13 + w * 0.05, h * 0.3 + 2 * h * 0.13, w * 0.065, 0, Math.PI * 2); g.stroke();
  },
  board: (title) => (g, w, h) => {
    g.fillStyle = '#23272a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8e4da'; g.textAlign = 'center'; g.textBaseline = 'top';
    wrapTitle(g, title.toUpperCase(), w / 2, h * 0.08, w * 0.9, Math.round(h * 0.13), COND, '700');
    g.textAlign = 'left'; g.font = `500 ${Math.round(h * 0.085)}px ${COND}`;
    const r = rng(hash(title));
    for (let i = 0; i < 5; i++) { let s = ''; for (let j = 0; j < 5 + (r() * 9 | 0); j++) s += 'ABCDEFGHKLMNPRSTW'[(r() * 17) | 0]; g.fillText(`${i + 1}  ${s}`, w * 0.08, h * (0.36 + i * 0.12)); }
  },
  plate: (num) => (g, w, h) => {
    g.fillStyle = '#f0ede4'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1f3e63'; g.lineWidth = h * 0.08; g.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h - h * 0.16);
    g.fillStyle = '#1f3e63'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(h * 0.55)}px ${COND}`; g.fillText(num, w / 2, h * 0.54);
  },
  plaque: (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#d8b35a'); grd.addColorStop(1, '#8a6a2a');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(40,25,5,0.85)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${Math.round(h * 0.2)}px ${COND}`; g.fillText('REGISTER THIS ROOM', w / 2, h * 0.36);
    g.font = `italic 500 ${Math.round(h * 0.15)}px ${SERIF}`; g.fillText('press twice to confirm', w / 2, h * 0.68);
  },
  photo: (seed) => (g, w, h) => {
    g.fillStyle = '#f2ead6'; g.fillRect(0, 0, w, h);
    const m = w * 0.07, iw = w - m * 2, ih = h - m * 2.6;
    const grd = g.createLinearGradient(0, m, 0, m + ih); grd.addColorStop(0, '#b9a07a'); grd.addColorStop(1, '#6e5a40');
    g.fillStyle = grd; g.fillRect(m, m, iw, ih);
    const r = rng(seed), n = 2 + (seed % 3);
    for (let i = 0; i < n; i++) {
      const x = m + iw * (0.2 + 0.6 * (i + 0.5) / n), s = ih * (0.35 + 0.25 * r());
      g.fillStyle = 'rgba(45,32,22,0.85)';
      g.beginPath(); g.arc(x, m + ih - s, s * 0.14, 0, Math.PI * 2); g.fill();
      g.fillRect(x - s * 0.16, m + ih - s * 0.86, s * 0.32, s * 0.86);
    }
  },
  portrait: (seed) => (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h * 0.5, h * 0.7); grd.addColorStop(0, '#5a4630'); grd.addColorStop(1, '#1d140d');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = seed % 2 ? '#2a1f1a' : '#3a2a3e'; g.beginPath(); g.ellipse(w / 2, h * 0.95, w * 0.42, h * 0.38, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#c49a7a'; g.beginPath(); g.ellipse(w / 2, h * 0.42, w * 0.17, h * 0.15, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a1a12'; g.beginPath(); g.ellipse(w / 2, h * 0.33, w * 0.19, h * 0.09, 0, Math.PI, 0); g.fill();
    g.fillStyle = 'rgba(255,230,180,0.08)'; g.fillRect(0, 0, w, h);
  },
  pages: (seed) => (g, w, h) => {
    paperBase(g, w, h, '#efe5cc');
    g.fillStyle = 'rgba(60,40,20,0.35)'; g.fillRect(w / 2 - 1, 0, 2, h);
    lines(g, w * 0.06, h * 0.12, w * 0.38, 12, h * 0.065, 'rgba(30,30,60,0.6)');
    lines(g, w * 0.56, h * 0.12, w * 0.38, 10 + (seed % 3), h * 0.065, 'rgba(30,30,60,0.6)');
  },
  slip: (g, w, h) => { paperBase(g, w, h); lines(g, w * 0.12, h * 0.16, w * 0.76, 6, h * 0.12); },
  blotter: (g, w, h) => {
    g.fillStyle = '#3d5a4a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#efe5cc'; g.save(); g.translate(w * 0.5, h * 0.5); g.rotate(-0.08); g.fillRect(-w * 0.28, -h * 0.36, w * 0.56, h * 0.72); g.restore();
    lines(g, w * 0.3, h * 0.24, w * 0.4, 8, h * 0.07);
  },
  slate: (g, w, h) => {
    g.fillStyle = '#2e3a33'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(235,235,225,0.8)'; g.lineWidth = 3; g.font = `500 ${Math.round(h * 0.18)}px 'Gaegu', cursive`; g.fillStyle = 'rgba(235,235,225,0.85)';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('3 + 1 = ?', w / 2, h / 2);
  },
  music: (g, w, h) => {
    paperBase(g, w, h, '#f2ead6');
    g.strokeStyle = 'rgba(30,25,25,0.7)'; g.lineWidth = 1;
    for (let s = 0; s < 4; s++) for (let l = 0; l < 5; l++) { const y = h * (0.15 + s * 0.21) + l * h * 0.025; g.beginPath(); g.moveTo(w * 0.06, y); g.lineTo(w * 0.94, y); g.stroke(); }
    g.fillStyle = 'rgba(20,15,15,0.85)'; const r = rng(9);
    for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(w * (0.1 + (i % 10) * 0.085), h * (0.15 + Math.floor(i / 10) * 0.21) + r() * h * 0.1, 4, 3, -0.4, 0, Math.PI * 2); g.fill(); }
  },
  down: (g, w, h) => {
    g.fillStyle = '#1b1712'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2e6c4'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${Math.round(h * 0.42)}px ${COND}`; g.fillText('DOWN', w / 2, h * 0.42);
    g.font = `700 ${Math.round(h * 0.34)}px ${COND}`; g.fillText('\u2193', w / 2, h * 0.8);
  },
  tags: (g, w, h) => {
    g.fillStyle = '#5a3a24'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(h * 0.16)}px ${COND}`;
    for (let i = 0; i < 12; i++) { const x = w * (0.1 + (i % 4) * 0.27), y = h * (0.2 + Math.floor(i / 4) * 0.3); g.fillStyle = '#d9c9a0'; g.fillRect(x - w * 0.09, y - h * 0.11, w * 0.18, h * 0.22); g.fillStyle = '#2b2118'; g.fillText(String(11 + i * 3), x, y); }
  },
};

/* ------------------------------------------------------------------ object builders (front faces +z) */
// Wall objects: origin at the object's centre. Table and floor objects: origin at the bottom centre.
const B = {
  wall_clock(k, def) {
    k.cyl(0.21, 0.21, 0.06, 0, 0, 0, C.walnut, 28, Math.PI / 2).torus(0.2, 0.014, 0, 0, 0.032, C.brass);
    k.face('clock', DRAW.clock, 0.36, 0.36, 0, 0, 0.031);
    k.box(0.012, 0.13, 0.006, 0, 0.05, 0.04, C.black).box(0.09, 0.012, 0.006, 0.035, 0, 0.042, C.black).sphere(0.012, 0, 0, 0.044, C.brass);
  },
  puzzle_clock(k) {
    k.cyl(0.21, 0.21, 0.06, 0, 0, 0, C.dark, 28, Math.PI / 2).torus(0.2, 0.014, 0, 0, 0.032, C.brass);
    k.face('clock', DRAW.clock, 0.36, 0.36, 0, 0, 0.031);
    k.sphere(0.014, 0, 0, 0.045, C.brass);
  },
  clock_faces(k) {
    for (const x of [-0.38, 0, 0.38]) { k.cyl(0.16, 0.16, 0.05, x, 0, 0, C.walnut, 24, Math.PI / 2); k.face('clock', DRAW.clock, 0.28, 0.28, x, 0, 0.026); k.box(0.01, 0.1, 0.005, x, 0.035, 0.032, C.black); }
    k.box(1.12, 0.04, 0.06, 0, -0.2, 0, C.oak);
  },
  tall_clock(k) {
    k.box(0.5, 0.3, 0.34, 0, 0.15, 0, C.walnut).box(0.4, 1.3, 0.28, 0, 0.95, 0, C.walnut).box(0.5, 0.5, 0.34, 0, 1.85, 0, C.walnut);
    k.box(0.54, 0.06, 0.38, 0, 2.12, 0, C.dark).box(0.18, 0.7, 0.01, 0, 0.95, 0.141, C.dark).cyl(0.06, 0.06, 0.01, 0, 0.75, 0.145, C.brass, 16, Math.PI / 2);
    k.face('clock', DRAW.clock, 0.34, 0.34, 0, 1.85, 0.172);
  },
  thermometer(k) { k.box(0.1, 0.42, 0.02, 0, 0, 0, C.oak).cyl(0.008, 0.008, 0.32, 0, 0.02, 0.016, C.glass, 8).sphere(0.018, 0, -0.15, 0.016, C.red).cyl(0.005, 0.005, 0.14, 0, -0.07, 0.022, C.red, 6); },
  gauge(k) {
    k.cyl(0.03, 0.03, 0.6, -0.2, 0, -0.02, C.iron, 10, 0, 0, Math.PI / 2).cyl(0.03, 0.03, 0.12, 0, 0, 0.0, C.iron, 10, Math.PI / 2);
    k.cyl(0.1, 0.1, 0.05, 0, 0, 0.07, C.brass, 20, Math.PI / 2); k.face('dialFace', DRAW.dialFace, 0.17, 0.17, 0, 0, 0.096); k.box(0.008, 0.07, 0.004, 0.015, 0.02, 0.1, C.red, 0, 0, -0.6);
  },
  wall_panel(k) {
    k.box(0.8, 0.6, 0.03, 0, 0, 0, C.oak).box(0.66, 0.46, 0.02, 0, 0, 0.018, C.walnut);
    for (const [x, y] of [[-0.35, 0.25], [0.35, 0.25], [-0.35, -0.25], [0.35, -0.25]]) k.cyl(0.014, 0.014, 0.01, x, y, 0.02, C.brass, 8, Math.PI / 2);
  },
  air_vent(k) { k.box(0.5, 0.3, 0.02, 0, 0, 0, C.steel); for (let i = 0; i < 6; i++) k.box(0.44, 0.03, 0.02, 0, -0.11 + i * 0.045, 0.012, C.iron, -0.5); },
  door_plate(k, def) { k.box(0.3, 0.12, 0.012, 0, 0, 0, C.brassDark); k.face(`plate:${plateNumber(def)}`, DRAW.plate(plateNumber(def)), 0.27, 0.095, 0, 0, 0.007, 0, 0, 192); },
  claim_plaque(k) {
    k.box(0.5, 0.26, 0.03, 0, 0.06, 0, C.walnut).face('plaque', DRAW.plaque, 0.44, 0.18, 0, 0.07, 0.016, 0, 0, 320);
    k.cyl(0.04, 0.045, 0.03, 0, -0.14, 0.02, C.brassDark, 18, Math.PI / 2).cyl(0.028, 0.028, 0.02, 0, -0.14, 0.04, C.red, 16, Math.PI / 2);
  },
  keepsake(k) {
    k.cyl(0.07, 0.08, 0.05, 0, 0.025, 0, C.walnut, 18).sphere(0.075, 0, 0.115, 0, C.glass);
    k.box(0.04, 0.05, 0.03, 0, 0.075, 0, C.red).cone(0.03, 0.03, 0, 0.115, 0, C.red, 4, 0, Math.PI / 4);   // a tiny house inside
  },
  key_box(k) { k.box(0.4, 0.16, 0.3, 0, 0.08, 0, C.brassDark).box(0.05, 0.05, 0.02, 0, 0.1, 0.155, C.dark); },
  service_door(k) {
    k.box(0.8, 2.0, 0.04, 0, 0, 0, C.iron).box(0.86, 0.04, 0.06, 0, 1.01, 0, C.dark).box(0.04, 2.04, 0.06, -0.43, 0, 0, C.dark).box(0.04, 2.04, 0.06, 0.43, 0, 0, C.dark);
    k.cyl(0.02, 0.02, 0.12, 0.3, -0.05, 0.05, C.steel, 8, 0, 0, Math.PI / 2);
    k.face('down', DRAW.down, 0.36, 0.3, 0, 0.55, 0.022, 0, 0, 192);
  },
  notice(k, def) {
    k.box(0.5, 0.62, 0.02, 0, 0, -0.01, C.cork).box(0.54, 0.66, 0.012, 0, 0, -0.022, C.oak);
    k.face(`notice:${def.title}`, DRAW.notice(def.title || 'Notice'), 0.38, 0.5, 0, 0, 0.002, 0, 0, 256);
  },
  plan_frame(k, def) {
    k.box(0.84, 0.62, 0.03, 0, 0, 0, C.dark);
    k.face(`plan:${def.title}`, DRAW.plan(def.title || 'Plan', hash(def.id || 'p')), 0.76, 0.54, 0, 0, 0.016, 0, 0, 384);
  },
  calendar(k) { k.box(0.36, 0.5, 0.008, 0, 0, 0, C.cream); k.face('calendar', DRAW.calendar, 0.34, 0.48, 0, 0, 0.005); k.cyl(0.006, 0.006, 0.02, 0, 0.26, 0.01, C.brass, 6, Math.PI / 2); },
  clipboard(k, def) {
    k.box(0.26, 0.36, 0.012, 0, 0, 0, C.pine).box(0.1, 0.035, 0.02, 0, 0.17, 0.01, C.steel).cyl(0.006, 0.006, 0.04, 0, 0.22, -0.01, C.brass, 6, Math.PI / 2);
    k.face(`notice:${def.title}`, DRAW.notice(def.title || 'Chart'), 0.22, 0.3, 0, -0.01, 0.008);
  },
  menu_board(k, def) { k.box(0.74, 0.54, 0.03, 0, 0, 0, C.oak); k.face(`board:${def.title}`, DRAW.board(def.title || 'Board'), 0.66, 0.46, 0, 0, 0.016, 0, 0, 320); },
  ledger(k, def) {
    k.box(0.48, 0.03, 0.34, 0, 0.015, 0, C.leather, 0, 0, 0).box(0.46, 0.02, 0.32, 0, 0.035, 0, C.paper);
    k.face(`pages:${def.id}`, DRAW.pages(hash(def.id || 'l')), 0.44, 0.3, 0, 0.046, 0, 0, -Math.PI / 2);
    k.box(0.01, 0.002, 0.2, 0.12, 0.047, 0.02, C.red);
  },
  letter(k) { k.box(0.22, 0.008, 0.28, 0, 0.004, 0, C.paper).face('slip', DRAW.slip, 0.2, 0.26, 0, 0.009, 0, 0, -Math.PI / 2).cyl(0.025, 0.025, 0.006, 0.05, 0.012, -0.08, C.red, 14); },
  diary(k) { k.box(0.16, 0.04, 0.22, 0, 0.02, 0, C.cloth).box(0.15, 0.03, 0.005, 0, 0.02, 0.112, C.paper).box(0.012, 0.002, 0.26, 0.03, 0.041, 0, C.yellow); },
  papers(k) { k.box(0.52, 0.01, 0.36, 0, 0.005, 0, C.green).face('blotter', DRAW.blotter, 0.5, 0.34, 0, 0.011, 0, 0, -Math.PI / 2).cyl(0.02, 0.025, 0.05, 0.2, 0.035, -0.12, C.black, 12); },
  slip(k) { k.box(0.14, 0.004, 0.2, 0, 0.002, 0, C.paper).face('slip', DRAW.slip, 0.13, 0.19, 0, 0.005, 0, 0, -Math.PI / 2).sphere(0.025, 0.03, 0.02, -0.05, C.stone, 1, 0.6, 1); },
  spike(k) { k.cyl(0.05, 0.05, 0.02, 0, 0.01, 0, C.iron, 14).cyl(0.004, 0.004, 0.16, 0, 0.1, 0, C.steel, 6); for (let i = 0; i < 5; i++) k.box(0.08, 0.002, 0.1, 0, 0.03 + i * 0.012, 0, C.paper, 0, i * 0.5); },
  card_tent(k, def) { k.box(0.16, 0.12, 0.004, 0, 0.055, 0.02, C.cream, -0.35).box(0.16, 0.12, 0.004, 0, 0.055, -0.02, C.cream, 0.35); k.face(`slip`, DRAW.slip, 0.14, 0.1, 0, 0.056, 0.043, 0, -0.35); },
  tags(k) { k.box(0.3, 0.03, 0.2, 0, 0.015, 0, C.walnut).face('tags', DRAW.tags, 0.28, 0.18, 0, 0.031, 0, 0, -Math.PI / 2); },
  photo_frame(k, def) {
    k.box(0.2, 0.25, 0.02, 0, 0.125, 0, C.dark, -0.2).box(0.02, 0.18, 0.02, 0, 0.08, -0.05, C.dark, 0.5);
    k.face(`photo:${def.id}`, DRAW.photo(hash(def.id || 'f')), 0.17, 0.22, 0, 0.125, 0.011, 0, -0.2, 192);
  },
  frame_down(k) { k.box(0.22, 0.02, 0.28, 0, 0.01, 0, C.dark).box(0.18, 0.003, 0.24, 0, 0.021, 0, C.pine); },
  portrait(k, def) {
    k.box(0.62, 0.8, 0.05, 0, 0, 0, C.brassDark).box(0.56, 0.74, 0.02, 0, 0, 0.02, C.dark);
    k.face(`portrait:${def.id}`, DRAW.portrait(hash(def.id || 'p')), 0.5, 0.68, 0, 0, 0.032, 0, 0, 256);
  },
  mirror(k) {
    k.box(0.62, 0.92, 0.04, 0, 0, 0, C.brassDark).box(0.54, 0.84, 0.01, 0, 0, 0.022, 0x9fb1b9);
    k.box(0.5, 0.06, 0.004, -0.04, 0.2, 0.028, 0xcfdce2, 0, 0, 0.6);   // a highlight streak
  },
  lamp(k) {
    k.cyl(0.08, 0.1, 0.03, 0, 0.015, 0, C.brass, 18).cyl(0.012, 0.012, 0.32, 0, 0.18, 0, C.brass, 8);
    k.cyl(0.003, 0.003, 0.12, 0.05, 0.27, 0, C.brassDark, 4).sphere(0.01, 0.05, 0.21, 0, C.brass);
  },
  light_switch(k) { k.box(0.09, 0.13, 0.012, 0, 0, 0, C.brass).cyl(0.018, 0.018, 0.01, 0, 0, 0.01, C.brassDark, 14, Math.PI / 2); },
  call_button(k) { k.box(0.12, 0.12, 0.02, 0, 0, 0, C.white).cyl(0.03, 0.03, 0.012, 0, 0, 0.015, C.steel, 14, Math.PI / 2); },
  dial(k) { k.cyl(0.15, 0.15, 0.04, 0, 0, 0, C.brassDark, 28, Math.PI / 2); k.face('dialFace', DRAW.dialFace, 0.26, 0.26, 0, 0, 0.021); },
  bell_pull(k, def) {
    k.box(0.08, 0.06, 0.04, 0, 0.62, 0, C.brass).cyl(0.012, 0.012, 1.0, 0, 0.1, 0.02, C.rope, 6);
  },
  hook_board(k, def) {
    const t = String(def.title || '').toLowerCase();
    k.box(0.64, 0.12, 0.03, 0, 0, 0, C.oak);
    for (let i = 0; i < 5; i++) {
      const x = -0.24 + i * 0.12;
      k.cyl(0.008, 0.008, 0.06, x, -0.02, 0.04, C.brass, 6, Math.PI / 2.6);
      if (t.includes('key') && i % 2 === 0) k.torus(0.016, 0.004, x, -0.07, 0.06, C.brass).box(0.008, 0.05, 0.004, x, -0.11, 0.06, C.brass);
      if (t.includes('coat') && i !== 2) k.box(0.1, 0.4, 0.06, x, -0.25, 0.07, [C.cloth, C.wool, C.blue, C.green][i % 4]);
    }
  },
  garment(k, def) {
    const t = String(def.title || '').toLowerCase(), many = /five|uniforms/.test(t) ? 3 : 1;
    k.cyl(0.008, 0.008, 0.1, 0, 0.36, 0.04, C.brass, 6, Math.PI / 2.4);
    for (let i = 0; i < many; i++) {
      const x = (i - (many - 1) / 2) * 0.16, col = /gown/.test(t) ? [C.cloth, C.wool, C.linen][i % 3] : [C.blue, C.dark, C.wool][i % 3];
      k.box(0.36, 0.06, 0.12, x, 0.29, 0.07, col).box(0.32, 0.78, 0.1, x, -0.12, 0.07, col).box(0.07, 0.6, 0.08, x - 0.2, -0.04, 0.07, col, 0, 0, 0.08).box(0.07, 0.6, 0.08, x + 0.2, -0.04, 0.07, col, 0, 0, -0.08);
    }
  },
  rope(k) { k.cyl(0.02, 0.02, 1.4, 0, 0.0, 0.05, C.rope, 8); k.torus(0.05, 0.02, 0, -0.72, 0.05, C.rope, Math.PI / 2); k.box(0.08, 0.06, 0.06, 0, 0.72, 0.03, C.iron); },
  chute(k) { k.box(0.5, 0.5, 0.06, 0, 0, 0, C.steel).box(0.42, 0.42, 0.02, 0, 0, 0.035, C.iron).box(0.12, 0.03, 0.04, 0, -0.12, 0.06, C.dark); },
  jars(k, def) {
    const gap = /gap/.test(String(def.title)) ? 2 : -1;
    const tints = [0xb36a3a, 0x7a8a3a, 0xa33a3a, 0xc9a23a, 0x5a6a8a];
    for (let i = 0; i < 5; i++) { if (i === gap) continue; const x = -0.16 + i * 0.08; k.cyl(0.032, 0.032, 0.11, x, 0.055, 0, tints[i], 12).cyl(0.034, 0.034, 0.02, x, 0.12, 0, C.brass, 12).box(0.05, 0.035, 0.002, x, 0.06, 0.033, C.paper); }
  },
  plant(k) { k.lathe([[0.0, 0], [0.09, 0], [0.12, 0.16], [0.13, 0.17], [0.0, 0.17]], 0, 0, 0, C.red); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; k.box(0.012, 0.22, 0.05, Math.cos(a) * 0.05, 0.25, Math.sin(a) * 0.05, C.plant, Math.sin(a) * 0.6, a, Math.cos(a) * 0.6); } },
  globe(k) { k.cyl(0.07, 0.09, 0.03, 0, 0.015, 0, C.walnut, 16).cyl(0.01, 0.01, 0.12, 0, 0.08, 0, C.brass, 6).sphere(0.12, 0, 0.24, 0, C.blue).torus(0.13, 0.006, 0, 0.24, 0, C.brass, 0, Math.PI / 2, 0.4); k.sphere(0.06, 0.05, 0.27, 0.07, C.green, 1, 0.6, 0.6); },
  gramophone(k) { k.box(0.34, 0.14, 0.34, 0, 0.07, 0, C.walnut).cyl(0.13, 0.13, 0.01, 0, 0.145, 0, C.black, 24).cone(0.17, 0.32, 0.06, 0.38, -0.08, C.brass, 18, -0.9); k.cyl(0.01, 0.01, 0.2, 0.1, 0.22, -0.06, C.brassDark, 6, 0.5); },
  inkwell(k) { k.cyl(0.04, 0.05, 0.05, 0, 0.025, 0, 0x1b2a3a, 14).cyl(0.015, 0.015, 0.015, 0, 0.055, 0, C.brass, 10).cyl(0.004, 0.004, 0.17, 0.02, 0.1, 0, C.black, 6, 0, 0, -0.35); },
  slate(k) { k.box(0.32, 0.02, 0.24, 0, 0.01, 0, C.pine).face('slate', DRAW.slate, 0.28, 0.2, 0, 0.021, 0, 0, -Math.PI / 2).box(0.06, 0.012, 0.012, 0.1, 0.026, 0.1, C.white); },
  sheet_music(k) { k.box(0.02, 0.7, 0.02, 0, 0.35, -0.03, C.iron).box(0.36, 0.02, 0.04, 0, 0.72, 0.0, C.iron).face('music', DRAW.music, 0.34, 0.24, 0, 0.84, 0.0, 0, -0.25); },
  tray(k) { k.box(0.46, 0.02, 0.32, 0, 0.01, 0, C.steel).box(0.46, 0.03, 0.01, 0, 0.025, 0.16, C.steel).box(0.46, 0.03, 0.01, 0, 0.025, -0.16, C.steel); for (const [x, z] of [[-0.12, -0.06], [0.1, 0.05], [0.02, -0.08]]) k.cyl(0.04, 0.03, 0.06, x, 0.05, z, C.porcelain, 12).torus(0.018, 0.005, x + 0.045, 0.05, z, C.porcelain, 0, Math.PI / 2); },
  place_setting(k) { k.cyl(0.13, 0.13, 0.01, 0, 0.005, 0, C.porcelain, 24).box(0.02, 0.005, 0.18, -0.17, 0.003, 0, C.steel).box(0.02, 0.005, 0.18, 0.17, 0.003, 0, C.steel).lathe([[0.0, 0.16], [0.05, 0.155], [0.1, 0.11], [0.12, 0.02], [0.125, 0.01], [0.0, 0.01]], 0, 0, 0, C.steel); },
  drawers(k) {
    k.box(0.6, 0.86, 0.42, 0, 0.45, 0, C.oak).box(0.64, 0.03, 0.46, 0, 0.895, 0, C.walnut);
    for (let i = 0; i < 3; i++) { const y = 0.2 + i * 0.25; k.box(0.54, 0.21, 0.02, 0, y, 0.215, C.walnut).cyl(0.016, 0.016, 0.025, 0, y, 0.235, C.brass, 10, Math.PI / 2); }
    for (const x of [-0.26, 0.26]) for (const z of [-0.17, 0.17]) k.cyl(0.02, 0.015, 0.05, x, 0.025, z, C.dark, 8);
  },
  suitcase(k, def) {
    const many = /five/.test(String(def.title).toLowerCase()) ? 3 : 1;
    for (let i = 0; i < many; i++) { const y = i * 0.2; const col = [C.leather, C.cloth, C.blue][i % 3]; k.box(0.62 - i * 0.06, 0.2, 0.42 - i * 0.04, 0, 0.1 + y, 0, col, 0, i * 0.2).box(0.14, 0.03, 0.03, 0, 0.215 + y, 0, C.dark, 0, i * 0.2).box(0.03, 0.2, 0.43 - i * 0.04, -0.2, 0.1 + y, 0, C.brassDark, 0, i * 0.2); }
  },
  trunk(k) { k.box(0.8, 0.42, 0.45, 0, 0.21, 0, C.green).box(0.82, 0.04, 0.47, 0, 0.44, 0, C.dark); for (const x of [-0.3, 0, 0.3]) k.box(0.04, 0.46, 0.47, x, 0.23, 0, C.brassDark); k.box(0.08, 0.08, 0.02, 0, 0.36, 0.235, C.brass); },
  boots(k) { for (const x of [-0.07, 0.07]) k.box(0.1, 0.2, 0.12, x, 0.1, -0.04, C.leather).box(0.1, 0.07, 0.22, x, 0.035, 0.02, C.leather).box(0.11, 0.015, 0.23, x, 0.007, 0.02, C.dark); k.cyl(0.14, 0.14, 0.004, 0, 0.002, 0.04, 0x2a3440, 18); },
  easel(k) {
    k.box(0.04, 1.6, 0.04, -0.25, 0.78, 0, C.pine, 0.1, 0, 0.12).box(0.04, 1.6, 0.04, 0.25, 0.78, 0, C.pine, 0.1, 0, -0.12).box(0.04, 1.5, 0.04, 0, 0.72, -0.35, C.pine, -0.35);
    k.box(0.6, 0.03, 0.06, 0, 0.62, 0.06, C.pine).box(0.5, 0.64, 0.03, 0, 0.96, 0.07, C.white, -0.08);
    k.box(0.5, 0.6, 0.03, 0.35, 0.3, -0.05, C.linen, 0, 0.3, 0.15).box(0.45, 0.55, 0.03, 0.38, 0.28, -0.12, C.white, 0, 0.3, 0.2);
  },
  stone_rim(k) { k.box(0.9, 0.3, 0.3, 0, 0.15, 0, C.stone).box(0.94, 0.06, 0.34, 0, 0.32, 0, 0x9c988f); for (let i = 0; i < 3; i++) k.box(0.005, 0.24, 0.31, -0.3 + i * 0.3, 0.15, 0, 0x6a675f); },
  none() {},
};

/** A stable two-digit room number for a door plate. */
function plateNumber(def) { return String(10 + (hash(String(def.tellRoom || def.id || '')) % 89)); }

/** Puzzle and switch states shown on the object itself. */
function attachState(THREE, root, kind, def) {
  if (kind === 'dial' || kind === 'puzzle_clock') {
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.014, kind === 'dial' ? 0.11 : 0.14, 0.008), new THREE.MeshStandardMaterial({ color: kind === 'dial' ? C.red : C.black }));
    needle.geometry.translate(0, kind === 'dial' ? 0.05 : 0.065, 0);
    needle.position.set(0, 0, kind === 'dial' ? 0.03 : 0.04);
    needle.material.userData.noHighlight = true;
    root.add(needle);
    root.userData.setState = (i, n) => { needle.rotation.z = -((i % Math.max(1, n)) / Math.max(1, n)) * Math.PI * 2; };
  } else if (kind === 'bell_pull') {
    const col = TASSEL[colourWordIn(def)] || C.red;
    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 10), new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 }));
    tassel.position.set(0, -0.44, 0.02);
    tassel.rotation.x = Math.PI;
    root.add(tassel);
    root.userData.setState = (i) => { tassel.position.y = i > 0 ? -0.52 : -0.44; };
  } else if (kind === 'call_button' || kind === 'lamp' || kind === 'light_switch') {
    const lit = new THREE.MeshStandardMaterial({ color: kind === 'call_button' ? 0xffd9a0 : 0xf3dcae, emissive: kind === 'call_button' ? 0xff7a40 : 0xffcf8a, emissiveIntensity: 0, roughness: 0.6, side: THREE.DoubleSide });
    lit.userData.noHighlight = true;
    let part;
    if (kind === 'lamp') { part = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.15, 0.17, 18, 1, true), lit); part.position.set(0, 0.34, 0); lit.emissiveIntensity = 0.8; }
    else if (kind === 'call_button') { part = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), lit); part.position.set(0, 0.04, 0.012); }
    else { part = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.035, 0.02), new THREE.MeshStandardMaterial({ color: C.dark })); part.material.userData.noHighlight = true; part.position.set(0, 0, 0.02); part.rotation.x = -0.35; }
    root.add(part);
    root.userData.setState = (i) => {
      if (kind === 'light_switch') part.rotation.x = i > 0 ? -0.35 : 0.35;
      else lit.emissiveIntensity = i > 0 ? (kind === 'lamp' ? 0.8 : 1.2) : 0;
    };
  } else if (kind === 'key_box') {
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.32), new THREE.MeshStandardMaterial({ color: C.brass, metalness: 0.5, roughness: 0.4 }));
    lid.geometry.translate(0, 0.025, 0.16);                  // hinge along the back edge
    lid.position.set(0, 0.16, -0.16);
    root.add(lid);
    root.userData.swingPart = lid;
  }
}

/** A small round side table under a table object that has no furniture to stand on. */
function addStand(THREE, root, material) {
  const k = createKit(THREE);
  const h = STAND_HEIGHT;
  k.cyl(0.24, 0.24, 0.03, 0, -0.015, 0, C.walnut, 22).cyl(0.03, 0.04, h - 0.08, 0, -h / 2, 0, C.dark, 10).cyl(0.16, 0.18, 0.05, 0, -h + 0.025, 0, C.dark, 16);
  const stand = finish(THREE, k, material);
  root.add(stand);
}

function buildKind(THREE, kind, def, material, texCache) {
  const k = createKit(THREE);
  (B[kind] || B.slip)(k, def || {});
  const root = finish(THREE, k, material, texCache);
  attachState(THREE, root, kind, def || {});
  return root;
}

/** An Interactable's object, placed by placeObject(). userData matches what the old markers carried. */
export function buildObject(THREE, def, room, place, { texCache, standMaterial } = {}) {
  const kind = objectKindFor(def);
  const material = kitMaterial(THREE, { roughness: kind === 'mirror' ? 0.2 : 0.7, metalness: /key_box|service_door/.test(kind) ? 0.3 : 0.05 });
  const root = buildKind(THREE, kind, def, material, texCache);
  root.position.set(place.x, place.y, place.z);
  root.rotation.y = place.rotY;
  if (place.stand && standMaterial) addStand(THREE, root, standMaterial);
  root.userData = { ...root.userData, interactableId: def.id, roomId: room.id, type: def.type, isProp: false, objectKind: kind, label: OBJECT_KINDS[kind] ? OBJECT_KINDS[kind].label : '' };
  root.castShadow = kind !== 'none';
  return root;
}

/** The same object for the 3D examination view: centred on the origin, no stand. */
export function buildInspectObject(THREE, def, { texCache } = {}) {
  const kind = objectKindFor(def);
  if (kind === 'none') return null;
  const root = buildKind(THREE, kind, def, kitMaterial(THREE, { roughness: 0.65 }), texCache);
  if (root.userData.setState) root.userData.setState(1, 2);
  return root;
}

/* ------------------------------------------------------------------ furniture (origin bottom centre, front +z) */
const F = {
  table(k, w, d, h) { k.box(w, 0.05, d, 0, h - 0.025, 0, C.oak); for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.06, h - 0.05, 0.06, x * (w / 2 - 0.08), (h - 0.05) / 2, z * (d / 2 - 0.08), C.walnut); k.box(w - 0.16, 0.08, 0.02, 0, h - 0.09, d / 2 - 0.08, C.walnut); },
  desk(k, w, d, h) { k.box(w, 0.05, d, 0, h - 0.025, 0, C.walnut); k.box(w * 0.32, h - 0.05, d - 0.06, w * 0.32, (h - 0.05) / 2, 0, C.oak); for (let i = 0; i < 3; i++) k.box(w * 0.28, 0.18, 0.02, w * 0.32, h - 0.17 - i * 0.22, d / 2 - 0.02, C.walnut).sphere(0.015, w * 0.32, h - 0.17 - i * 0.22, d / 2, C.brass); k.box(0.05, h - 0.05, d - 0.06, -w / 2 + 0.06, (h - 0.05) / 2, 0, C.oak); },
  counter(k, w, d, h) { k.box(w, h - 0.06, d - 0.04, 0, (h - 0.06) / 2, -0.02, C.oak); k.box(w + 0.04, 0.06, d, 0, h - 0.03, 0, 0xc9c2b2); k.box(w, 0.08, 0.02, 0, 0.04, d / 2 - 0.03, C.dark); const n = Math.max(1, Math.round(w / 0.6)); for (let i = 0; i < n; i++) k.box(w / n - 0.04, h - 0.22, 0.015, -w / 2 + (i + 0.5) * w / n, (h - 0.06) / 2 + 0.03, d / 2 - 0.035, C.walnut); },
  shelf(k, w, d, h, seed) {
    k.box(w, h, 0.03, 0, h / 2, -d / 2 + 0.015, C.walnut).box(0.04, h, d, -w / 2 + 0.02, h / 2, 0, C.oak).box(0.04, h, d, w / 2 - 0.02, h / 2, 0, C.oak);
    const n = Math.max(2, Math.round(h / 0.42)), r = rng(seed), spines = [C.cloth, C.blue, C.green, C.leather, 0x7a6a3a, 0x4a3a5a, C.cream];
    for (let i = 0; i <= n; i++) {
      const y = 0.04 + i * (h - 0.08) / n;
      k.box(w - 0.06, 0.03, d - 0.02, 0, y, 0, C.oak);
      if (i === n) break;
      let x = -w / 2 + 0.06;
      while (x < w / 2 - 0.1) { const bw = 0.03 + r() * 0.04, bh = 0.18 + r() * 0.12; if (r() > 0.12) k.box(bw, bh, d * 0.7, x + bw / 2, y + 0.015 + bh / 2, 0, spines[(r() * spines.length) | 0]); x += bw + 0.004; }
    }
  },
  cabinet(k, w, d, h) { k.box(w, h - 0.08, d, 0, h / 2, 0, C.oak).box(w + 0.04, 0.04, d + 0.04, 0, h - 0.02, 0, C.walnut).box(w, 0.08, d, 0, 0.04, 0, C.dark); for (const x of [-1, 1]) k.box(w / 2 - 0.04, h - 0.24, 0.02, x * w / 4, h / 2, d / 2, C.walnut).sphere(0.016, x * 0.04, h / 2, d / 2 + 0.01, C.brass); },
  sofa(k, w, d, h) { const sh = Math.min(0.45, h * 0.55); k.box(w, sh, d, 0, sh / 2, 0, C.cloth).box(w, h, 0.2, 0, h / 2, -d / 2 + 0.1, C.cloth).box(0.16, sh + 0.18, d, -w / 2 + 0.08, (sh + 0.18) / 2, 0, C.cloth).box(0.16, sh + 0.18, d, w / 2 - 0.08, (sh + 0.18) / 2, 0, C.cloth); const n = Math.max(2, Math.round(w / 0.7)); for (let i = 0; i < n; i++) k.box((w - 0.34) / n - 0.02, 0.1, d - 0.28, -w / 2 + 0.17 + (i + 0.5) * (w - 0.34) / n, sh + 0.05, 0.05, 0x8a4848); },
  bed(k, w, d) { k.box(w, 0.22, d, 0, 0.18, 0, C.walnut).box(w - 0.06, 0.18, d - 0.08, 0, 0.38, 0.02, C.white).box(w - 0.02, 0.06, d * 0.62, 0, 0.48, d * 0.18, C.blue).box(w * 0.7, 0.1, 0.3, 0, 0.52, -d / 2 + 0.25, C.linen).box(w, 0.95, 0.06, 0, 0.475, -d / 2 + 0.03, C.walnut).box(w, 0.4, 0.05, 0, 0.2, d / 2 - 0.025, C.walnut); for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.06, 0.12, 0.06, x * (w / 2 - 0.04), 0.06, z * (d / 2 - 0.04), C.dark); },
  cot(k, w, d, h) { const top = Math.min(0.6, Math.max(0.4, h)); k.box(w - 0.04, 0.12, d - 0.04, 0, top - 0.06, 0, C.white).box(w * 0.6, 0.08, 0.26, 0, top + 0.02, -d / 2 + 0.2, C.linen); for (const x of [-1, 1]) for (const z of [-1, 1]) k.cyl(0.02, 0.02, top + 0.3, x * (w / 2 - 0.03), (top + 0.3) / 2, z * (d / 2 - 0.03), C.steel, 8); for (const z of [-1, 1]) k.cyl(0.015, 0.015, w, 0, top + 0.28, z * (d / 2 - 0.03), C.steel, 6, 0, 0, Math.PI / 2); for (const x of [-1, 1]) k.cyl(0.015, 0.015, d, x * (w / 2 - 0.03), top - 0.1, 0, C.steel, 6, Math.PI / 2); },
  wardrobe(k, w, d, h) { F.cabinet(k, w, d, h); k.box(w + 0.08, 0.08, d + 0.06, 0, h + 0.02, 0, C.walnut); },
  press(k, w, d, h) { F.cabinet(k, w, d, h); },
  chair(k, w, d, h) { const s = Math.min(0.46, h * 0.5); k.box(w, 0.04, d, 0, s, 0, C.oak); for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.04, s, 0.04, x * (w / 2 - 0.03), s / 2, z * (d / 2 - 0.03), C.walnut); k.box(w, Math.max(0.3, h - s), 0.04, 0, s + Math.max(0.3, h - s) / 2, -d / 2 + 0.02, C.oak); },
  stool(k, w, d, h) { k.cyl(Math.min(w, d) / 2, Math.min(w, d) / 2, 0.04, 0, h - 0.02, 0, C.oak, 16); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; k.cyl(0.02, 0.02, h - 0.04, Math.cos(a) * w * 0.32, (h - 0.04) / 2, Math.sin(a) * d * 0.32, C.walnut, 6); } },
  pew(k, w, d, h) { k.box(w, 0.05, d * 0.6, 0, 0.45, 0.05, C.walnut).box(w, h - 0.45, 0.05, 0, 0.45 + (h - 0.45) / 2, -d / 2 + 0.05, C.walnut); for (const x of [-1, 1]) k.box(0.06, h, d, x * (w / 2 - 0.03), h / 2, 0, C.dark); k.box(w, 0.04, 0.12, 0, 0.72, -d / 2 - 0.02, C.walnut); },
  bench(k, w, d, h) { k.box(w, 0.06, d, 0, h - 0.03, 0, C.oak); for (const x of [-1, 1]) k.box(0.06, h - 0.06, d - 0.06, x * (w / 2 - 0.1), (h - 0.06) / 2, 0, C.walnut); },
  crate(k, w, d, h) { k.box(w, h, d, 0, h / 2, 0, C.pine); for (let i = 0; i < 3; i++) k.box(w + 0.01, 0.04, d + 0.01, 0, 0.08 + i * (h - 0.16) / 2, 0, 0x7a5a32); k.box(0.04, h + 0.01, d + 0.01, -w / 2 + 0.03, h / 2, 0, 0x7a5a32).box(0.04, h + 0.01, d + 0.01, w / 2 - 0.03, h / 2, 0, 0x7a5a32); },
  box(k, w, d, h) { k.box(w, h, d, 0, h / 2, 0, 0x8b6b3d).box(w + 0.02, 0.04, d + 0.02, 0, h - 0.02, 0, 0x6b4b2d); },
  boiler(k, w, d, h) { const r = Math.min(w, d) / 2; k.cyl(r, r, h - r * 0.5, 0, (h - r * 0.5) / 2, 0, C.iron, 18).sphere(r, 0, h - r * 0.5, 0, C.iron, 1, 0.5, 1).cyl(0.04, 0.04, 1.2, r * 0.6, h + 0.3, 0, 0x5a3a2a, 10).cyl(0.08, 0.08, 0.04, 0, h * 0.6, r, C.brass, 18, Math.PI / 2); for (let i = 0; i < 3; i++) k.torus(r + 0.01, 0.015, 0, 0.3 + i * (h - 0.6) / 2, 0, 0x2a2c30, Math.PI / 2); },
  dryer(k, w, d, h) { k.box(w, h, d, 0, h / 2, 0, C.enamel).torus(Math.min(w, h) * 0.28, 0.03, 0, h * 0.5, d / 2 + 0.01, C.steel).cyl(Math.min(w, h) * 0.26, Math.min(w, h) * 0.26, 0.01, 0, h * 0.5, d / 2 + 0.01, 0x2a3440, 20, Math.PI / 2).box(w - 0.04, 0.1, 0.02, 0, h - 0.07, d / 2, 0xc9c2b2); },
  stove(k, w, d, h) { k.box(w, h - 0.04, d, 0, (h - 0.04) / 2, 0, C.black).box(w, 0.04, d, 0, h - 0.02, 0, C.iron); for (const x of [-1, 1]) for (const z of [-1, 1]) k.cyl(0.08, 0.08, 0.02, x * w / 4, h + 0.01, z * d / 4, 0x2a2a2a, 16); k.box(w * 0.7, h * 0.4, 0.02, 0, h * 0.35, d / 2, 0x2a2a2a).cyl(0.012, 0.012, w * 0.5, 0, h * 0.58, d / 2 + 0.03, C.steel, 6, 0, 0, Math.PI / 2); },
  plinth(k, w, d, h) { k.box(w, 0.08, d, 0, 0.04, 0, C.stone).box(w * 0.8, h - 0.16, d * 0.8, 0, h / 2, 0, 0xd8d2c4).box(w, 0.08, d, 0, h - 0.04, 0, C.stone); },
  grandfather_clock(k, w, d, h) { k.box(w, h * 0.12, d, 0, h * 0.06, 0, C.walnut).box(w * 0.8, h * 0.6, d * 0.8, 0, h * 0.42, 0, C.walnut).box(w, h * 0.26, d, 0, h * 0.85, 0, C.walnut).box(w * 1.06, 0.05, d * 1.06, 0, h - 0.02, 0, C.dark).cyl(w * 0.32, w * 0.32, 0.01, 0, h * 0.85, d / 2 + 0.005, C.cream, 22, Math.PI / 2).box(w * 0.3, h * 0.4, 0.01, 0, h * 0.42, d * 0.4 + 0.005, C.dark).cyl(0.05, 0.05, 0.01, 0, h * 0.3, d * 0.4 + 0.01, C.brass, 14, Math.PI / 2); },
  mat(k, w, d, h) { k.box(w, Math.max(0.01, h), d, 0, Math.max(0.01, h) / 2, 0, 0x7a3b3b).box(w * 0.86, Math.max(0.012, h) + 0.002, d * 0.8, 0, Math.max(0.01, h) / 2, 0, 0x9a5a3a); },
  piano(k, w, d, h) { k.box(w, h, d * 0.55, 0, h / 2, -d * 0.22, C.black).box(w, 0.06, d * 0.45, 0, h * 0.58, d * 0.27, C.black).box(w - 0.1, 0.02, d * 0.3, 0, h * 0.62, d * 0.25, C.white); for (let i = 0; i < 18; i++) k.box(0.012, 0.012, d * 0.16, -w / 2 + 0.1 + i * (w - 0.2) / 18, h * 0.64, d * 0.2, C.black); for (const x of [-1, 1]) k.box(0.06, h * 0.58, 0.06, x * (w / 2 - 0.05), h * 0.29, d * 0.4, C.black); },
};

/** A piece of furniture over its footprint, facing into its room. One draw call. */
export function buildFurniture(THREE, f, room, material) {
  const face = furnitureFacing(f, room);
  const k = createKit(THREE);
  const build = F[f.kind] || F.box;
  build(k, Math.max(0.1, face.w), Math.max(0.1, face.d), Math.max(0.02, f.height), hash(f.id || 'f'));
  const mesh = finish(THREE, k, material);
  const fp = f.footprint;
  mesh.position.set((fp.x0 + fp.x1) / 2, 0, (fp.z0 + fp.z1) / 2);
  mesh.rotation.y = face.rotY;
  mesh.userData = { furnitureId: f.id, roomId: f.roomId, kind: f.kind };
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

/* ------------------------------------------------------------------ storytelling props (origin on the floor) */
const P = {
  chair(k) { F.chair(k, 0.44, 0.44, 0.9); },
  chair_row(k) { for (const x of [-0.6, 0, 0.6]) { k.box(0.42, 0.04, 0.42, x, 0.45, 0, C.oak).box(0.42, 0.45, 0.04, x, 0.68, -0.2, C.oak); for (const dx of [-0.18, 0.18]) for (const dz of [-0.18, 0.18]) k.box(0.035, 0.45, 0.035, x + dx, 0.225, dz, C.walnut); } },
  stool(k) { F.stool(k, 0.34, 0.34, 0.5); },
  coat(k, v) { if (/tall|draped/.test(v)) { k.cyl(0.02, 0.02, 1.7, 0, 0.85, 0, C.walnut, 8).cyl(0.18, 0.2, 0.03, 0, 0.015, 0, C.walnut, 12).box(0.42, 0.9, 0.18, 0, 1.1, 0.06, C.wool); } else { const s = /small/.test(v) ? 0.6 : 1; k.box(0.5 * s, 0.08, 0.36 * s, 0, 0.04, 0, /small/.test(v) ? C.blue : C.wool).box(0.3 * s, 0.06, 0.3 * s, 0.05, 0.1, 0.02, /small/.test(v) ? C.blue : C.wool, 0, 0.3); } },
  apron(k) { k.box(0.5, 0.02, 0.6, 0, 0.01, 0, C.linen, 0, 0.4).box(0.04, 0.01, 0.5, 0.3, 0.005, 0.2, C.linen, 0, 1.1); },
  hat(k) { k.cyl(0.16, 0.16, 0.01, 0, 0.005, 0, C.blue, 18).cyl(0.08, 0.09, 0.08, 0, 0.05, 0, C.blue, 16); },
  shoes(k, v) { const one = /single/.test(v), col = /muddy|wet/.test(v) ? 0x4a3a2a : C.leather, s = /small/.test(v) ? 0.75 : 1; for (const x of one ? [0] : [-0.07, 0.07]) k.box(0.09 * s, 0.08 * s, 0.26 * s, x, 0.04 * s, 0, col).box(0.09 * s, 0.1 * s, 0.1 * s, x, 0.08 * s, -0.08 * s, col); if (/wet/.test(v)) P.puddle(k); },
  shoe_ring(k) { for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.box(0.09, 0.08, 0.26, Math.cos(a) * 0.4, 0.04, Math.sin(a) * 0.4, [C.leather, C.black, C.cloth][i % 3], 0, -a); } },
  slippers(k, v) { const s = /small/.test(v) ? 0.7 : 1; for (const x of [-0.08, 0.08]) k.box(0.1 * s, 0.05, 0.26 * s, x, 0.025, 0, C.cloth).box(0.1 * s, 0.05, 0.1 * s, x, 0.06, 0.07 * s, C.cloth); },
  suitcase(k, v) { if (/open/.test(v)) { k.box(0.62, 0.12, 0.42, 0, 0.06, 0, C.leather).box(0.58, 0.04, 0.38, 0, 0.1, 0, C.linen).box(0.62, 0.42, 0.04, 0, 0.3, -0.23, C.leather, -0.25); } else B.suitcase(k, { title: '' }); },
  bed(k, v) { F.bed(k, 0.95, 2.0, 0.5); if (/stripped/.test(v)) k.box(0.9, 0.02, 1.9, 0, 0.475, 0.02, C.white); if (/rumpled/.test(v)) k.box(0.7, 0.1, 0.6, 0.1, 0.55, 0.2, C.blue, 0.3, 0.4); },
  sheets(k, v) { const col = /wet/.test(v) ? 0xbcc4c0 : C.white; for (let i = 0; i < 4; i++) k.box(0.6 - i * 0.05, 0.08, 0.45 - i * 0.04, (i % 2) * 0.03, 0.04 + i * 0.08, 0, col, 0, i * 0.3); if (/wet/.test(v)) P.puddle(k); },
  glass(k, v) { if (/row/.test(v)) { for (let i = 0; i < 5; i++) k.cyl(0.035, 0.028, 0.11, -0.2 + i * 0.1, 0.055, 0, C.glass, 12); } else if (/overturned/.test(v)) k.cyl(0.035, 0.028, 0.11, 0, 0.035, 0, C.glass, 12, 0, 0, Math.PI / 2).cyl(0.15, 0.15, 0.003, 0.12, 0.0015, 0, 0x7a2a3a, 16); else k.cyl(0.035, 0.028, 0.11, 0, 0.055, 0, C.glass, 12); },
  candle(k, v) { const many = /candles/.test(v) ? 3 : 1, h = /stub|burnt/.test(v) ? 0.05 : 0.18; for (let i = 0; i < many; i++) k.cyl(0.06, 0.07, 0.015, i * 0.12, 0.008, 0, C.brass, 14).cyl(0.022, 0.022, h, i * 0.12, 0.015 + h / 2, 0, C.cream, 10).cyl(0.002, 0.002, 0.02, i * 0.12, 0.025 + h, 0, C.black, 4); },
  mug(k) { k.cyl(0.045, 0.04, 0.1, 0, 0.05, 0, C.porcelain, 14).torus(0.025, 0.007, 0.05, 0.05, 0, C.porcelain, 0, Math.PI / 2); },
  umbrella(k, v) { k.cone(0.06, 0.85, 0, 0.47, 0, 0x1f2a3a, 10).cyl(0.008, 0.008, 0.2, 0, 0.96, 0, C.walnut, 6).torus(0.04, 0.008, 0.04, 1.06, 0, C.walnut, 0, 0, 0, Math.PI); if (/wet/.test(v)) P.puddle(k); },
  jar(k, v) { B.jars(k, { title: /gap/.test(v) ? 'gap' : '' }); },
  canvas(k) { k.box(0.6, 0.8, 0.03, 0, 0.4, 0, C.white, -0.12).box(0.04, 0.8, 0.04, -0.28, 0.4, -0.03, C.pine, -0.12).box(0.04, 0.8, 0.04, 0.28, 0.4, -0.03, C.pine, -0.12); },
  rope(k, v) { k.torus(0.16, 0.025, 0, 0.025, 0, C.rope, Math.PI / 2).torus(0.12, 0.025, 0, 0.06, 0, C.rope, Math.PI / 2); if (/cut/.test(v)) k.cyl(0.025, 0.025, 0.4, 0.3, 0.025, 0, C.rope, 6, 0, 0, Math.PI / 2); if (/knot/.test(v)) k.sphere(0.06, 0.2, 0.05, 0, C.rope); },
  puddle(k) { k.cyl(0.32, 0.32, 0.004, 0.05, 0.002, 0.08, 0x1b2532, 22); },
  tray(k) { B.tray(k); },
  record(k) { k.box(0.4, 0.12, 0.34, 0, 0.06, 0, C.walnut).cyl(0.14, 0.14, 0.01, 0, 0.125, 0, C.black, 24).cyl(0.04, 0.04, 0.012, 0, 0.127, 0, C.red, 14).box(0.02, 0.01, 0.2, 0.13, 0.135, -0.02, C.steel, 0, 0.4); },
  pan(k, v) { k.cyl(0.16, 0.13, 0.06, 0, 0.03, 0, /burnt/.test(v) ? 0x1a1410 : C.iron, 18).cyl(0.015, 0.015, 0.25, 0.27, 0.05, 0, C.dark, 6, 0, 0, Math.PI / 2); },
  iron(k) { k.box(0.12, 0.08, 0.22, 0, 0.04, 0, C.iron).box(0.03, 0.06, 0.14, 0, 0.11, 0, C.dark); },
  ironing_board(k) { k.box(0.38, 0.03, 1.2, 0, 0.85, 0, C.linen).box(0.03, 1.0, 0.03, 0, 0.42, -0.3, C.steel, 0.6).box(0.03, 1.0, 0.03, 0, 0.42, 0.3, C.steel, -0.6); },
  mat(k) { F.mat(k, 1.1, 0.7, 0.012); },
  sheet_music(k) { k.box(0.36, 0.004, 0.26, 0, 0.002, 0, C.paper).box(0.36, 0.004, 0.26, 0.2, 0.004, 0.05, C.paper, 0, 0.5); },
  frame(k) { B.frame_down(k); },
  till(k) { k.box(0.4, 0.26, 0.36, 0, 0.13, 0, C.brassDark).box(0.36, 0.08, 0.3, 0, 0.04, 0.2, C.walnut); for (let i = 0; i < 4; i++) k.box(0.05, 0.03, 0.05, -0.12 + i * 0.08, 0.28, 0.1, C.cream); },
  place_setting(k, v) { F.table(k, 1.0, 0.7, 0.75); const two = /two/.test(v); for (const x of two ? [-0.25, 0.25] : [0]) k.cyl(0.12, 0.12, 0.01, x, 0.755, 0, C.porcelain, 20).box(0.015, 0.004, 0.16, x - 0.16, 0.752, 0, C.steel).box(0.015, 0.004, 0.16, x + 0.16, 0.752, 0, C.steel); },
  book(k) { k.box(0.32, 0.03, 0.24, 0, 0.015, 0, C.leather).box(0.3, 0.012, 0.22, 0, 0.036, 0, C.paper); },
};

/** A storytelling Prop. Null when the kind is unknown (the validator makes sure none are). */
export function buildProp(THREE, authored, material) {
  const { kind, variant } = propKindFor(authored);
  if (!kind || !P[kind]) return null;
  const k = createKit(THREE);
  P[kind](k, variant);
  if (k.empty) return null;
  const mesh = finish(THREE, k, material);
  mesh.castShadow = true;
  return mesh;
}
