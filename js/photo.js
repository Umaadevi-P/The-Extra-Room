// The family photograph, painted procedurally: a faded, creased instant print of the player with a younger brother
// and sister in a sunflower yard. Handled with restraint: warm light, imperfect framing, a line of pencil on the back.
import { drawPerson } from './portraits.js';
import { Rng, rgba, shade, roundRect } from './util.js';
import { PHOTO, FAMILY, ALL_PHOTOS } from './data/story.js';

const TAU = Math.PI * 2;

export function drawPhoto(canvas, flipped, t = 0) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate(-0.026); ctx.translate(-W / 2, -H / 2);
  // paper
  const pg = ctx.createLinearGradient(0, 0, W, H);
  pg.addColorStop(0, '#f6eddb'); pg.addColorStop(1, '#e8dbbd');
  ctx.fillStyle = pg; roundRect(ctx, 36, 28, W - 72, H - 56, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(120,90,50,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  const rng = new Rng(404);
  for (let i = 0; i < 160; i++) { ctx.fillStyle = `rgba(120,90,50,${rng.next() * 0.05})`; ctx.fillRect(40 + rng.next() * (W - 80), 32 + rng.next() * (H - 64), 1 + rng.next() * 2, 1 + rng.next() * 2); }

  if (!flipped) {
    const x = 66, y = 62, w = W - 132, h = 500;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    // sky
    const sky = ctx.createLinearGradient(0, y, 0, y + h * 0.6);
    sky.addColorStop(0, '#f8d9a0'); sky.addColorStop(0.55, '#f5b78a'); sky.addColorStop(1, '#f1d0a8');
    ctx.fillStyle = sky; ctx.fillRect(x, y, w, h);
    // sun and light
    const sun = ctx.createRadialGradient(x + w * 0.82, y + 60, 0, x + w * 0.82, y + 60, 280);
    sun.addColorStop(0, 'rgba(255,248,215,0.95)'); sun.addColorStop(0.3, 'rgba(255,225,160,0.45)'); sun.addColorStop(1, 'rgba(255,200,130,0)');
    ctx.fillStyle = sun; ctx.fillRect(x, y, w, h);
    // hills
    ctx.fillStyle = '#c5a56e'; ctx.beginPath(); ctx.moveTo(x, y + 250); ctx.quadraticCurveTo(x + 150, y + 190, x + 300, y + 245); ctx.quadraticCurveTo(x + 440, y + 280, x + w, y + 220); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
    ctx.fillStyle = '#a98f58'; ctx.beginPath(); ctx.moveTo(x, y + 300); ctx.quadraticCurveTo(x + 200, y + 260, x + 380, y + 310); ctx.quadraticCurveTo(x + 460, y + 330, x + w, y + 290); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
    // kite
    ctx.strokeStyle = 'rgba(90,60,40,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 330, y + 330); ctx.quadraticCurveTo(x + 300, y + 220, x + 360, y + 100); ctx.stroke();
    ctx.fillStyle = '#d9533f'; ctx.beginPath(); ctx.moveTo(x + 360, y + 70); ctx.lineTo(x + 380, y + 100); ctx.lineTo(x + 360, y + 140); ctx.lineTo(x + 340, y + 100); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.moveTo(x + 360, y + 70); ctx.lineTo(x + 380, y + 100); ctx.lineTo(x + 360, y + 100); ctx.closePath(); ctx.fill();
    // fence
    ctx.fillStyle = '#e9d8b6';
    for (let i = 0; i < 16; i++) { ctx.fillRect(x + 8 + i * 34, y + 300, 14, 90); ctx.beginPath(); ctx.moveTo(x + 8 + i * 34, y + 300); ctx.lineTo(x + 15 + i * 34, y + 290); ctx.lineTo(x + 22 + i * 34, y + 300); ctx.fill(); }
    ctx.fillRect(x, y + 322, w, 8); ctx.fillRect(x, y + 360, w, 8);
    // grass
    const gg = ctx.createLinearGradient(0, y + 380, 0, y + h); gg.addColorStop(0, '#8aa24d'); gg.addColorStop(1, '#5d7a38');
    ctx.fillStyle = gg; ctx.fillRect(x, y + 385, w, h);
    // sunflowers
    const fr = new Rng(11);
    for (let i = 0; i < 12; i++) {
      const fx = x + 20 + fr.next() * (w - 40), fy = y + 400 + fr.next() * 90, s = 12 + fr.next() * 12;
      ctx.strokeStyle = '#4c6b2c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(fx, fy + s * 3); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.fillStyle = '#f2b926'; for (let p = 0; p < 10; p++) { const a = (p / 10) * TAU; ctx.beginPath(); ctx.ellipse(fx + Math.cos(a) * s * 0.9, fy + Math.sin(a) * s * 0.9, s * 0.5, s * 0.22, a, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#5a3a1c'; ctx.beginPath(); ctx.arc(fx, fy, s * 0.55, 0, TAU); ctx.fill();
    }
    // the three of them
    const base = y + 470;
    const ari = { skin: '#e4b999', hair: '#2b1b17', hairStyle: 'short', coat: '#f2c14e', inner: '#fff1cf', pants: '#4a5a7a', accent: null, seed: 5, eyes: '#3b2a22' };
    const juno = { skin: '#e8c0a0', hair: '#7a3f22', hairStyle: 'long', coat: '#e87a8a', inner: '#fff', pants: '#3b6a8a', seed: 9, height: 0.74, eyes: '#4a3524' };
    const bram = { skin: '#e4b999', hair: '#c98a3c', hairStyle: 'curly', coat: '#5aa0c8', inner: '#fff', pants: '#8a6a4a', seed: 14, height: 0.66, eyes: '#4a3524' };
    const sc = 5.1;
    ctx.save(); ctx.globalAlpha = 0.5; drawPerson(ctx, x + w * 0.31 + 6, base + 4, juno, { scale: sc, fx: 0, fy: 1, t: 0, mood: 'smile', moving: 0, noShadow: true }); ctx.restore(); // motion blur: she would not hold still
    drawPerson(ctx, x + w * 0.31, base, juno, { scale: sc, fx: 0, fy: 1, t: 0.2, mood: 'smile', moving: 0 });
    drawPerson(ctx, x + w * 0.5, base + 8, ari, { scale: sc, fx: 0, fy: 1, t: 1.1, mood: 'smile', moving: 0 });
    drawPerson(ctx, x + w * 0.7, base, bram, { scale: sc, fx: 0, fy: 1, t: 2.4, mood: 'smile', moving: 0 });
    // light leak, fade, grain
    const leak = ctx.createLinearGradient(x, y, x + 140, y + 200); leak.addColorStop(0, 'rgba(255,120,60,0.45)'); leak.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = leak; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,225,180,0.14)'; ctx.fillRect(x, y, w, h);
    const vg = ctx.createRadialGradient(x + w / 2, y + h / 2, h * 0.3, x + w / 2, y + h / 2, h * 0.8); vg.addColorStop(0, 'rgba(60,30,10,0)'); vg.addColorStop(1, 'rgba(60,30,10,0.4)');
    ctx.fillStyle = vg; ctx.fillRect(x, y, w, h);
    const gr = new Rng(2); for (let i = 0; i < 700; i++) { ctx.fillStyle = `rgba(${gr.next() > 0.5 ? '255,240,210' : '60,30,10'},${gr.next() * 0.12})`; ctx.fillRect(x + gr.next() * w, y + gr.next() * h, 1.3, 1.3); }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 60, y); ctx.lineTo(x + 52, y + 120); ctx.moveTo(x + w - 90, y + h); ctx.lineTo(x + w - 84, y + h - 160); ctx.stroke();
    ctx.restore();
    // caption on the white margin
    ctx.fillStyle = '#3a2c20'; ctx.font = '500 34px Caveat, "Segoe Script", "Bradley Hand", cursive'; ctx.textAlign = 'center';
    ctx.fillText('Sunday, before the rain', W / 2, y + h + 76);
  } else {
    // the back of the print: pencil, a ring from a cup, a corner of tape
    ctx.fillStyle = 'rgba(150,100,50,0.1)'; ctx.beginPath(); ctx.arc(W * 0.7, H * 0.72, 70, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(140,90,40,0.22)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#4b3a2c'; ctx.font = '500 38px Caveat, "Segoe Script", "Bradley Hand", cursive'; ctx.textAlign = 'left';
    PHOTO.back.forEach((line, i) => ctx.fillText(line, 100 + i * 4, 210 + i * 78));
    ctx.fillStyle = 'rgba(70,50,35,0.55)'; ctx.font = '500 22px Caveat, "Segoe Script", cursive';
    ctx.fillText(`${PHOTO.sister} \u00b7 ${PHOTO.brother} \u00b7 me`, 100, H - 130);
  }
  // crease and tape
  ctx.strokeStyle = 'rgba(90,60,30,0.28)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(40, H * 0.46); ctx.lineTo(W - 40, H * 0.5); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(40, H * 0.46 + 2); ctx.lineTo(W - 40, H * 0.5 + 2); ctx.stroke();
  ctx.fillStyle = 'rgba(235,222,170,0.65)'; ctx.save(); ctx.translate(W - 120, 56); ctx.rotate(0.6); ctx.fillRect(-46, -14, 92, 28); ctx.restore();
  ctx.restore();
}

/* ------------------------------------------------------------------ the five story photographs */
// Each is a print of the family in the room that is not on the plan, painted with the one detail that room really has
// (photo.tell, see PHOTOS in data/story.js). The back carries the family's own handwriting.

const SCENES = {
  /** a small parlour with patterned paper and a wall clock whose numerals run anticlockwise */
  parlour(ctx, x, y, w, h) {
    ctx.fillStyle = '#a5734f'; ctx.fillRect(x, y, w, h * 0.72);
    ctx.fillStyle = 'rgba(80,40,20,0.25)';
    for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { ctx.beginPath(); ctx.ellipse(x + 30 + i * 62 + (j % 2) * 31, y + 30 + j * 52, 6, 11, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#6b3d2a'; ctx.fillRect(x, y + h * 0.62, w, h * 0.1);
    ctx.fillStyle = '#5a3a26'; ctx.fillRect(x, y + h * 0.72, w, h * 0.28);
    clockFace(ctx, x + w * 0.78, y + h * 0.2, 46, true);
  },
  /** a hospital ward: two identical exposures side by side */
  ward(ctx, x, y, w, h) {
    ctx.fillStyle = '#c9d6d2'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#8fa7a2'; ctx.fillRect(x, y + h * 0.66, w, h * 0.34);
    ctx.fillStyle = '#eef2ee'; ctx.fillRect(x + w * 0.08, y + h * 0.5, w * 0.84, h * 0.2);
    ctx.fillStyle = '#7f8f8a'; ctx.fillRect(x + w * 0.08, y + h * 0.36, 12, h * 0.36); ctx.fillRect(x + w * 0.92 - 12, y + h * 0.36, 12, h * 0.36);
    ctx.fillStyle = '#e8eef0'; ctx.fillRect(x + w * 0.6, y + h * 0.08, w * 0.26, h * 0.22);
    ctx.strokeStyle = '#7f8f8a'; ctx.lineWidth = 3; ctx.strokeRect(x + w * 0.6, y + h * 0.08, w * 0.26, h * 0.22);
    ctx.fillStyle = '#b8484a'; ctx.fillRect(x + w * 0.18, y + h * 0.12, 20, 34);    // a fire bucket: the same in both
  },
  /** a hotel landing with a wainscot panel: four screw holes, one screw missing, dark behind the gap */
  panel(ctx, x, y, w, h) {
    ctx.fillStyle = '#6d5a43'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x, y + h * 0.6, w, h * 0.4);
    const px = x + w * 0.56, py = y + h * 0.18, pw = w * 0.34, ph = h * 0.36;
    ctx.fillStyle = '#7d6346'; ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#3a2a1c'; ctx.lineWidth = 4; ctx.strokeRect(px + 10, py + 10, pw - 20, ph - 20);
    ctx.fillStyle = '#0c0806'; ctx.beginPath(); ctx.moveTo(px + pw - 4, py + 4); ctx.lineTo(px + pw + 4, py + ph * 0.5); ctx.lineTo(px + pw - 6, py + ph * 0.3); ctx.fill();
    for (const [sx, sy, gone] of [[px + 14, py + 14, false], [px + pw - 14, py + 14, true], [px + 14, py + ph - 14, false], [px + pw - 14, py + ph - 14, false]]) {
      ctx.fillStyle = gone ? '#0c0806' : '#c9a24b'; ctx.beginPath(); ctx.arc(sx, sy, 6, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = '#3a2a1c'; ctx.lineWidth = 8;                                      // the banister
    ctx.beginPath(); ctx.moveTo(x, y + h * 0.5); ctx.lineTo(x + w * 0.45, y + h * 0.75); ctx.stroke();
  },
  /** a classroom: blackboard, desks, and a vent with pencilled sound lines */
  class(ctx, x, y, w, h) {
    ctx.fillStyle = '#8a8268'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#2e3a33'; ctx.fillRect(x + w * 0.06, y + h * 0.14, w * 0.5, h * 0.3);
    ctx.fillStyle = 'rgba(235,235,225,0.7)'; ctx.font = '500 26px Gaegu, cursive'; ctx.fillText('present', x + w * 0.1, y + h * 0.28);
    const vx = x + w * 0.74, vy = y + h * 0.1;
    ctx.fillStyle = '#9aa0a4'; ctx.fillRect(vx, vy, 90, 54);
    ctx.fillStyle = '#4a4e52'; for (let i = 0; i < 5; i++) ctx.fillRect(vx + 6, vy + 6 + i * 10, 78, 4);
    ctx.strokeStyle = 'rgba(40,30,25,0.7)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(vx + 45, vy + 54, 18 + i * 12, 0.25 * Math.PI, 0.75 * Math.PI); ctx.stroke(); }
    ctx.fillStyle = '#5a4030'; for (let i = 0; i < 3; i++) ctx.fillRect(x + 40 + i * 180, y + h * 0.74, 130, 18);
  },
  /** a kitchen: table, and the room's door with a number plate that has one numeral reversed */
  kitchen(ctx, x, y, w, h) {
    ctx.fillStyle = '#9c8a5e'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x + w * 0.66, y + h * 0.04, w * 0.26, h * 0.7);
    ctx.fillStyle = '#f0ede4'; ctx.fillRect(x + w * 0.72, y + h * 0.16, w * 0.14, h * 0.07);
    ctx.fillStyle = '#1f3e63'; ctx.font = '700 28px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center';
    ctx.save(); ctx.translate(x + w * 0.79, y + h * 0.215);
    ctx.fillText('1', -9, 0); ctx.scale(-1, 1); ctx.fillText('7', -9, 0); ctx.restore();     // "17" with the 7 mirrored
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x, y + h * 0.68, w, h * 0.08);
    ctx.fillStyle = '#e9e0cc'; ctx.fillRect(x + w * 0.1, y + h * 0.64, 60, 10); ctx.fillRect(x + w * 0.42, y + h * 0.64, 60, 10);
  },
};

function clockFace(ctx, cx, cy, r, backwards) {
  ctx.fillStyle = '#efe6cf'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3a2a1c'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#2b2118'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `600 ${Math.round(r * 0.3)}px Newsreader, Georgia, serif`;
  for (let i = 1; i <= 12; i++) { const a = ((backwards ? -i : i) / 12) * TAU - Math.PI / 2; ctx.fillText(String(i), cx + Math.cos(a) * r * 0.74, cy + Math.sin(a) * r * 0.74); }
  ctx.strokeStyle = '#2b2118'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - r * 0.4, cy - r * 0.2); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - r * 0.6); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

/** Draw a story photograph (front or back) onto a canvas about 620 x 720. `photo` is one of ALL_PHOTOS. */
export function drawStoryPhoto(canvas, photo, flipped = false) {
  const p = typeof photo === 'string' ? ALL_PHOTOS.find((x) => x.id === photo) : photo;
  if (!p) return false;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate(flipped ? 0.02 : -0.02); ctx.translate(-W / 2, -H / 2);
  const pg = ctx.createLinearGradient(0, 0, W, H); pg.addColorStop(0, '#f6eddb'); pg.addColorStop(1, '#e6d8b8');
  ctx.fillStyle = pg; roundRect(ctx, 30, 24, W - 60, H - 48, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(120,90,50,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  const x = 58, y = 54, w = W - 116, h = Math.round((H - 48) * 0.72);
  if (!flipped) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const twin = p.scene === 'ward';
    const frames = twin ? [[x, y, w / 2 - 4, h], [x + w / 2 + 4, y, w / 2 - 4, h]] : [[x, y, w, h]];
    frames.forEach(([fx, fy, fw, fh], fi) => {
      ctx.save(); ctx.beginPath(); ctx.rect(fx, fy, fw, fh); ctx.clip();
      ctx.save(); if (twin) { ctx.translate(fx, fy); ctx.scale(fw / w, 1); ctx.translate(-x, -fy); }
      (SCENES[p.scene] || SCENES.parlour)(ctx, x, y, w, h);
      ctx.restore();
      // the people, standing along the floor line; in the twin print Bram has moved between exposures
      const people = p.people || [];
      const n = people.length;
      people.forEach((who, i) => {
        const style = FAMILY[who]; if (!style) return;
        const shift = twin && fi === 1 ? 70 : 0;
        const px = fx + fw * ((i + 1) / (n + 1)) + shift * (fw / w), py = fy + fh * 0.97;
        const scratched = p.id === 'photo_class' && who === 'mother';
        drawPerson(ctx, px, py, style, { scale: (twin ? 4.6 * (fw / w) * 1.6 : 4.6), fx: 0, fy: 1, t: i * 0.7, mood: 'smile', moving: 0 });
        if (scratched) { ctx.strokeStyle = 'rgba(245,235,215,0.9)'; ctx.lineWidth = 3; for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.moveTo(px - 26 + k * 6, py - 330); ctx.lineTo(px - 14 + k * 5, py - 270); ctx.stroke(); } }
      });
      ctx.restore();
    });
    // age: warm cast, light leak, vignette and grain
    ctx.fillStyle = 'rgba(255,215,160,0.14)'; ctx.fillRect(x, y, w, h);
    const leak = ctx.createLinearGradient(x, y, x + 160, y + 220); leak.addColorStop(0, 'rgba(255,120,60,0.35)'); leak.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = leak; ctx.fillRect(x, y, w, h);
    const vg = ctx.createRadialGradient(x + w / 2, y + h / 2, h * 0.3, x + w / 2, y + h / 2, h * 0.85); vg.addColorStop(0, 'rgba(60,30,10,0)'); vg.addColorStop(1, 'rgba(60,30,10,0.45)');
    ctx.fillStyle = vg; ctx.fillRect(x, y, w, h);
    const gr = new Rng(p.id.length * 31 + 7); for (let i = 0; i < 600; i++) { ctx.fillStyle = `rgba(${gr.next() > 0.5 ? '255,240,210' : '60,30,10'},${gr.next() * 0.12})`; ctx.fillRect(x + gr.next() * w, y + gr.next() * h, 1.3, 1.3); }
    ctx.restore();
    ctx.fillStyle = '#3a2c20'; ctx.font = '500 30px Caveat, "Segoe Script", cursive'; ctx.textAlign = 'center';
    ctx.fillText(p.back[0], W / 2, y + h + 66);
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = 'rgba(150,100,50,0.1)'; ctx.beginPath(); ctx.arc(W * 0.72, H * 0.74, 64, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(140,90,40,0.22)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#4b3a2c'; ctx.font = '500 38px Caveat, "Segoe Script", cursive'; ctx.textAlign = 'left';
    let yy = 170;
    for (const line of p.back) {
      const words = line.split(' '); let cur = '';
      for (const wd of words) { const t = cur ? `${cur} ${wd}` : wd; if (ctx.measureText(t).width > W - 200) { ctx.fillText(cur, 96, yy); yy += 52; cur = wd; } else cur = t; }
      ctx.fillText(cur, 96, yy); yy += 72;
    }
    ctx.fillStyle = 'rgba(70,50,35,0.55)'; ctx.font = '500 24px Caveat, cursive';
    ctx.fillText(`Level ${p.level}`, 96, H - 110);
  }
  ctx.restore();
  return true;
}
