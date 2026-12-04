// Procedural CanvasTextures built from the `floor` and `wall` descriptors in js/data/themes.js.
// A floor texture covers 1 m x 1 m and tiles in both directions.
// A wall texture covers 1 m of wall length x WALL_TEXTURE_HEIGHT m of height
// (wainscot at the bottom, paper above) and tiles along the length only.
// Every build is deterministic (seeded noise), so no external assets are needed (Req 1.7).
import * as THREE from 'three';

export const FLOOR_PX = 256;                 // pixels per metre
export const WALL_PX = 256;
export const WALL_TEXTURE_HEIGHT = 2.7;      // metres covered by one wall texture
export const WAINSCOT_HEIGHT = 0.9;          // metres

export const FLOOR_PATTERNS = ['parquet', 'checker', 'carpet', 'concrete', 'marble', 'plank', 'tile'];
export const WALL_PATTERNS = ['damask', 'tile', 'stripes', 'pipes', 'panels', 'plain'];

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function speckle(g, w, h, rand, count, alpha) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = (rand() < 0.5 ? 'rgba(0,0,0,' : 'rgba(255,255,255,') + (rand() * alpha).toFixed(3) + ')';
    g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
  }
}

/* ---------- floors ---------- */

const FLOOR_DRAW = {
  parquet(g, S, a, b, rand) {
    // 4 x 4 blocks, each a pair of plank groups running in alternating directions.
    const n = 4, c = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const horiz = (i + j) % 2 === 0;
      for (let k = 0; k < 4; k++) {
        g.fillStyle = rand() < 0.5 ? a : b;
        if (horiz) g.fillRect(i * c, j * c + (k * c) / 4, c, c / 4);
        else g.fillRect(i * c + (k * c) / 4, j * c, c / 4, c);
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
        if (horiz) g.strokeRect(i * c, j * c + (k * c) / 4, c, c / 4);
        else g.strokeRect(i * c + (k * c) / 4, j * c, c / 4, c);
      }
    }
  },
  plank(g, S, a, b, rand) {
    const n = 8, h = S / n;
    for (let r = 0; r < n; r++) {
      const off = rand() * S;
      for (let seg = 0; seg < 2; seg++) {
        g.fillStyle = rand() < 0.5 ? a : b;
        g.fillRect(off + seg * S * 0.5 - S, r * h, S * 0.5, h);
        g.fillRect(off + seg * S * 0.5, r * h, S * 0.5, h);
        g.strokeStyle = 'rgba(0,0,0,0.4)';
        g.strokeRect(off + seg * S * 0.5 - S, r * h, S * 0.5, h);
        g.strokeRect(off + seg * S * 0.5, r * h, S * 0.5, h);
      }
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, r * h, S, 1);
    }
  },
  checker(g, S, a, b) {
    const n = 4, c = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = (i + j) % 2 ? a : b;
      g.fillRect(i * c, j * c, c, c);
    }
  },
  tile(g, S, a, b) {
    const n = 4, c = S / n;
    g.fillStyle = b; g.fillRect(0, 0, S, S);
    g.fillStyle = a;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) g.fillRect(i * c + 2, j * c + 2, c - 4, c - 4);
  },
  carpet(g, S, a, b, rand) {
    g.fillStyle = a; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rand() < 0.5 ? b : 'rgba(255,255,255,0.05)';
      g.fillRect(rand() * S, rand() * S, 2, 2);
    }
  },
  concrete(g, S, a, b, rand) {
    g.fillStyle = a; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = b; g.globalAlpha = 0.12 + rand() * 0.15;
      g.beginPath(); g.arc(rand() * S, rand() * S, 10 + rand() * 40, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, S, 2); g.fillRect(0, 0, 2, S);
  },
  marble(g, S, a, b, rand) {
    const n = 2, c = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * c, j * c, c, c);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
      for (let v = 0; v < 4; v++) {
        g.beginPath();
        let x = i * c + rand() * c, y = j * c;
        g.moveTo(x, y);
        for (let k = 0; k < 6; k++) { x += (rand() - 0.5) * 30; y += c / 6; g.lineTo(Math.min(Math.max(x, i * c), (i + 1) * c), y); }
        g.stroke();
      }
      g.strokeStyle = 'rgba(0,0,0,0.3)'; g.strokeRect(i * c, j * c, c, c);
    }
  },
};

/* ---------- walls ---------- */

const WALL_PAPER = {
  plain() {},
  stripes(g, W, y0, y1, c) {
    const n = 8, w = W / n;
    g.fillStyle = c.paper2;
    for (let i = 0; i < n; i += 2) g.fillRect(i * w, y0, w, y1 - y0);
  },
  damask(g, W, y0, y1, c) {
    g.fillStyle = c.paper2;
    const s = 64;
    for (let y = y0 + s / 2; y < y1; y += s) {
      for (let x = s / 2; x < W + s; x += s) {
        const ox = (Math.round((y - y0) / s) % 2) * (s / 2);
        const px = (x + ox) % W;
        g.beginPath();
        g.moveTo(px, y - 14); g.quadraticCurveTo(px + 12, y, px, y + 14); g.quadraticCurveTo(px - 12, y, px, y - 14);
        g.fill();
      }
    }
  },
  tile(g, W, y0, y1, c) {
    g.strokeStyle = c.paper2; g.lineWidth = 2;
    const s = 64;
    for (let y = y0; y <= y1; y += s) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let x = 0; x <= W; x += s) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); }
  },
  panels(g, W, y0, y1, c) {
    g.strokeStyle = c.paper2; g.lineWidth = 4;
    const m = 14;
    g.strokeRect(m, y0 + m, W - 2 * m, y1 - y0 - 2 * m);
    g.fillStyle = c.paper2; g.globalAlpha = 0.35;
    g.fillRect(m * 2, y0 + m * 2, W - 4 * m, y1 - y0 - 4 * m);
    g.globalAlpha = 1;
  },
  pipes(g, W, y0, y1, c) {
    g.fillStyle = c.paper2;
    const s = 64;
    for (let x = 0; x < W; x += s) g.fillRect(x, y0, 3, y1 - y0);
    g.fillStyle = c.trim;
    g.fillRect(0, y0 + (y1 - y0) * 0.45, W, 4);
  },
};

/** Floor descriptor: [pattern, colourA, colourB]. Tiles at 1 m. */
export function buildFloorCanvas(descriptor, size = FLOOR_PX) {
  const [pattern, a, b] = descriptor || ['concrete', '#888', '#777'];
  const canvas = makeCanvas(size, size);
  const g = canvas.getContext('2d');
  const rand = rng(hash(pattern + a + b));
  (FLOOR_DRAW[pattern] || FLOOR_DRAW.concrete)(g, size, a, b, rand);
  speckle(g, size, size, rand, 220, 0.06);
  return canvas;
}

/** Wall descriptor: { paper, paper2, wain, trim, pattern }. Covers 1 m x WALL_TEXTURE_HEIGHT m. */
export function buildWallCanvas(descriptor, px = WALL_PX) {
  const d = descriptor || { paper: '#aaa', paper2: '#999', wain: '#666', trim: '#eee', pattern: 'plain' };
  const W = px, H = Math.round(px * WALL_TEXTURE_HEIGHT);
  const canvas = makeCanvas(W, H);
  const g = canvas.getContext('2d');
  const rand = rng(hash(d.pattern + d.paper + d.wain));
  const wainTop = H - Math.round(px * WAINSCOT_HEIGHT);   // canvas y grows downward
  g.fillStyle = d.paper; g.fillRect(0, 0, W, wainTop);
  (WALL_PAPER[d.pattern] || WALL_PAPER.plain)(g, W, 0, wainTop, d);
  speckle(g, W, wainTop, rand, 300, 0.04);
  g.fillStyle = d.wain; g.fillRect(0, wainTop, W, H - wainTop);
  // wainscot panel grooves
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
  g.strokeRect(10, wainTop + 22, W - 20, H - wainTop - 32);
  // chair rail
  g.fillStyle = d.trim; g.fillRect(0, wainTop - 4, W, 8);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, wainTop + 4, W, 3);
  return canvas;
}

const cache = new Map();

function finish(tex, repeatV) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = repeatV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createFloorTexture(theme) {
  const key = 'f:' + (theme.key || theme.floor.join());
  if (!cache.has(key)) cache.set(key, finish(new THREE.CanvasTexture(buildFloorCanvas(theme.floor)), true));
  return cache.get(key);
}

export function createWallTexture(theme) {
  const key = 'w:' + (theme.key || JSON.stringify(theme.wall));
  if (!cache.has(key)) cache.set(key, finish(new THREE.CanvasTexture(buildWallCanvas(theme.wall)), false));
  return cache.get(key);
}

/** Convenience: both textures for a THEMES entry. */
export function createThemeTextures(theme) {
  return { floor: createFloorTexture(theme), wall: createWallTexture(theme) };
}
