// Canvas 2D people: the procedural illustrated figures used by the dialogue portraits, notebook, photo and ending.
// Kept free of any three import so it loads under Node (tools/ending.test.mjs).
import { shade, rgba } from './util.js';

const TAU = Math.PI * 2;

export function drawPerson(ctx, X, Y, s, st = {}) {
  const sc = (st.scale || 1) * (s.height || 1);
  const t = st.t || 0;
  const mv = st.moving || 0;
  const ph = st.phase || 0;
  const fx = st.fx || 0;
  const fy = st.fy === undefined ? 1 : st.fy;
  const back = fy < -0.25;
  const side = Math.min(1, Math.abs(fx) * 1.5) * (back ? 0.6 : 1) > 0.62 ? 1 : 0;
  const ai = !!st.ai;
  const seed = s.seed || 1;
  const big = sc > 2;

  ctx.save();
  ctx.translate(X, Y);
  if (st.alpha !== undefined) ctx.globalAlpha = st.alpha;
  // contact shadow
  if (!st.noShadow) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 15 * sc);
    g.addColorStop(0, 'rgba(8,4,20,0.38)'); g.addColorStop(1, 'rgba(8,4,20,0)');
    ctx.save(); ctx.scale(1, 0.42); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 15 * sc, 0, TAU); ctx.fill(); ctx.restore();
  }
  ctx.scale(sc * (fx < 0 ? -1 : 1), sc);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  const breathe = ai ? Math.sin(t * 1.6) * 0.55 : Math.sin(t * 1.9 + seed) * 0.5 + Math.sin(t * 0.43 + seed * 3) * 0.25;
  const bob = mv * Math.abs(Math.sin(ph)) * 1.7;
  const sw = Math.sin(ph) * mv;
  const skin = s.skin, skinD = shade(skin, 0.82);
  const coat = s.coat, coatD = shade(coat, 0.78), coatL = shade(coat, 1.15);
  const pants = s.pants;

  // ---- legs
  const legs = (dir, front) => {
    const hipX = side ? dir * 0.8 : dir * 3.1;
    const swing = side ? sw * dir * 5.2 : 0;
    const lift = Math.max(0, sw * dir) * 2.6 * (side ? 1 : 0.9);
    const fxp = hipX + swing, fyp = -lift - (side ? 0 : Math.max(0, sw * dir) * 1.2);
    ctx.strokeStyle = front ? pants : shade(pants, 0.82); ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(hipX, -21 - bob * 0.3); ctx.quadraticCurveTo(hipX + swing * 0.4, -11, fxp, fyp - 2.5); ctx.stroke();
    ctx.fillStyle = s.shoes || '#1c1620';
    ctx.beginPath(); ctx.ellipse(fxp + (side ? 1.6 : 0), fyp - 1.2, side ? 4.4 : 3.5, 2.4, 0, 0, TAU); ctx.fill();
  };
  const nearFirst = sw >= 0;
  legs(nearFirst ? -1 : 1, false);
  legs(nearFirst ? 1 : -1, true);

  // ---- back arm (drawn behind torso when in profile)
  const arm = (dir, front) => {
    const shX = side ? dir * 1.2 : dir * 7.2;
    const armSw = side ? -sw * dir * 5 : 0;
    const handY = -26 + (side ? 0 : Math.max(0, -sw * dir) * -1);
    ctx.strokeStyle = front ? coat : coatD; ctx.lineWidth = 4.2;
    ctx.beginPath(); ctx.moveTo(shX, -41 - bob * 0.5); ctx.quadraticCurveTo(shX + dir * 1.4 + armSw * 0.4, -33, shX + dir * (side ? 0 : 1.4) + armSw, handY); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(shX + dir * (side ? 0 : 1.4) + armSw, handY + 1.2, 2.1, 0, TAU); ctx.fill();
  };
  if (side) arm(nearFirst ? 1 : -1, false);

  // ---- torso / coat
  const tw = side ? 5.6 : 7.4;
  ctx.save();
  ctx.translate(0, -bob * 0.6 + breathe * 0.25);
  const tg = ctx.createLinearGradient(-tw, 0, tw, 0);
  tg.addColorStop(0, coatL); tg.addColorStop(0.55, coat); tg.addColorStop(1, coatD);
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.moveTo(-tw, -42); ctx.quadraticCurveTo(0, -45.5 - breathe * 0.2, tw, -42);
  ctx.lineTo(tw + 0.9, -17.5); ctx.quadraticCurveTo(0, -15.5, -tw - 0.9, -17.5); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = rgba(coatD, 0.6); ctx.lineWidth = 0.7; ctx.stroke();
  if (!back) {
    if (s.inner) { ctx.fillStyle = s.inner; ctx.beginPath(); ctx.moveTo(-1.8, -43); ctx.lineTo(1.8, -43); ctx.lineTo(side ? 2.6 : 1.6, -21); ctx.lineTo(side ? -0.4 : -1.6, -21); ctx.closePath(); ctx.fill(); }
    ctx.strokeStyle = rgba(coatD, 0.8); ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(0, -43); ctx.lineTo(0.2, -17.5); ctx.stroke();
    ctx.fillStyle = s.accent2 || '#d9c08a'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(side ? 1.8 : 1.6, -37 + i * 6, 0.8, 0, TAU); ctx.fill(); }
  }
  // belt
  ctx.fillStyle = rgba('#120b16', 0.55); ctx.fillRect(-tw - 0.6, -26, tw * 2 + 1.2, 1.6);
  ctx.restore();

  if (!side) { arm(-1, true); arm(1, true); } else arm(nearFirst ? -1 : 1, true);

  // ---- scarf / collar
  if (s.accent) {
    ctx.fillStyle = s.accent;
    ctx.beginPath(); ctx.ellipse(0, -44.5 - bob * 0.6, tw * 0.95, 3.1, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = shade(s.accent, 0.8);
    ctx.beginPath(); ctx.ellipse(0, -43.6 - bob * 0.6, tw * 0.9, 1.6, 0, 0, Math.PI); ctx.fill();
    if (s.scarfTail) {
      const sway = Math.sin(t * 2.2 + ph) * (1 + mv * 2.5);
      ctx.fillStyle = s.accent;
      ctx.beginPath(); ctx.moveTo(side ? -2 : 3, -44); ctx.quadraticCurveTo((side ? -6 : 6) + sway, -38, (side ? -8 : 7) + sway * 1.6, -30); ctx.lineTo((side ? -4.5 : 4) + sway * 1.5, -29); ctx.quadraticCurveTo((side ? -3 : 2) + sway, -37, (side ? -1 : 0), -42); ctx.closePath(); ctx.fill();
    }
  }

  // ---- head
  ctx.save();
  const hy = -52.2 - bob * 0.9 + breathe * 0.35;
  const hx = side ? 0.9 : 0;
  ctx.fillStyle = skinD; ctx.fillRect(-2, hy + 5, 4, 5);
  // hair (back layer)
  const hair = s.hair || '#2b1b17', hairL = shade(hair, 1.35);
  const hs = s.hairStyle || 'short';
  if (hs === 'long' || hs === 'braid') {
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.moveTo(hx - 8.2, hy); ctx.quadraticCurveTo(hx - 9.6, hy + 14, hx - 6.5, hy + 19);
    ctx.lineTo(hx + 6.5, hy + 19); ctx.quadraticCurveTo(hx + 9.6, hy + 14, hx + 8.2, hy); ctx.closePath(); ctx.fill();
  }
  if (hs === 'bun' || hs === 'braid') { ctx.fillStyle = hair; ctx.beginPath(); ctx.arc(hx + (side ? -5.5 : 0), hy - 8.5, 3.6, 0, TAU); ctx.fill(); }
  // face
  const fg = ctx.createRadialGradient(hx - 2, hy - 2, 1, hx, hy, 9);
  fg.addColorStop(0, shade(skin, 1.12)); fg.addColorStop(1, skin);
  ctx.fillStyle = fg;
  ctx.beginPath(); ctx.ellipse(hx, hy, 7.2, 7.9, 0, 0, TAU); ctx.fill();
  if (side) { ctx.fillStyle = skin; ctx.beginPath(); ctx.moveTo(hx + 6.8, hy - 0.5); ctx.lineTo(hx + 9, hy + 2); ctx.lineTo(hx + 6.8, hy + 3); ctx.closePath(); ctx.fill(); }
  // ears
  if (!back && !side) { ctx.fillStyle = skinD; ctx.beginPath(); ctx.ellipse(hx - 7.2, hy + 0.6, 1.5, 2.2, 0, 0, TAU); ctx.ellipse(hx + 7.2, hy + 0.6, 1.5, 2.2, 0, 0, TAU); ctx.fill(); }
  // hair (front layer)
  ctx.fillStyle = hair;
  if (back) {
    ctx.beginPath(); ctx.ellipse(hx, hy - 0.3, 7.6, 8.3, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(hairL, 0.35); ctx.beginPath(); ctx.ellipse(hx - 2, hy - 3, 3, 2, 0.4, 0, TAU); ctx.fill();
  } else if (hs !== 'bald') {
    ctx.beginPath();
    if (hs === 'curly') {
      for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 8) * Math.PI; ctx.moveTo(hx + Math.cos(a) * 7.4 + 3, hy - 1 + Math.sin(a) * 8); ctx.arc(hx + Math.cos(a) * 7.4, hy - 1 + Math.sin(a) * 8, 3.4, 0, TAU); }
    } else {
      ctx.moveTo(hx - 7.9, hy + 1.5);
      ctx.bezierCurveTo(hx - 9, hy - 10, hx + 9, hy - 10, hx + 7.9, hy + 1.5);
      ctx.bezierCurveTo(hx + 6.5, hy - 3.5, hx + 2, hy - 5.4, hx - 1.5, hy - 5);
      ctx.bezierCurveTo(hx - 4.5, hy - 4.6, hx - 6.8, hy - 2.6, hx - 7.9, hy + 1.5);
    }
    ctx.fill();
    ctx.fillStyle = rgba(hairL, 0.4); ctx.beginPath(); ctx.ellipse(hx - 2.5, hy - 6.2, 3.2, 1.2, -0.2, 0, TAU); ctx.fill();
  }
  if (hs === 'cap' && !back) { ctx.fillStyle = s.accent || '#355'; ctx.beginPath(); ctx.moveTo(hx - 8, hy - 1); ctx.bezierCurveTo(hx - 8, hy - 11, hx + 8, hy - 11, hx + 8, hy - 1); ctx.closePath(); ctx.fill(); ctx.fillRect(hx - 1, hy - 2.4, 11, 1.8); }
  // face details
  if (!back) {
    const eyeY = hy + 0.6;
    const blink = !ai && (((t * 0.9 + seed * 1.7) % 4.3) < 0.13);
    const eyes = side ? [hx + 3.6] : [hx - 2.9, hx + 2.9];
    eyes.forEach((ex) => {
      if (big) {
        ctx.fillStyle = '#f6f1ea'; ctx.beginPath(); ctx.ellipse(ex, eyeY, 1.9, blink ? 0.2 : 1.6, 0, 0, TAU); ctx.fill();
        if (!blink) {
          ctx.fillStyle = s.eyes || '#3a2a22'; ctx.beginPath(); ctx.arc(ex + (side ? 0.5 : 0), eyeY, 1.1, 0, TAU); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.fillRect(ex - 0.2, eyeY - 0.7, 0.5, 0.5);
        }
      } else {
        ctx.fillStyle = '#2a1c22'; ctx.beginPath(); ctx.ellipse(ex, eyeY, 1.0, blink ? 0.2 : 1.35, 0, 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = rgba(hair, 0.9); ctx.lineWidth = 0.8;
      const tilt = st.mood === 'worry' ? -0.9 : st.mood === 'cold' ? 0.9 : 0;
      ctx.beginPath(); ctx.moveTo(ex - 1.9, eyeY - 2.7 + (ex < hx ? -tilt : tilt) * 0.5); ctx.lineTo(ex + 1.9, eyeY - 2.9 + (ex < hx ? tilt : -tilt) * 0.5); ctx.stroke();
    });
    // nose + mouth
    ctx.strokeStyle = rgba(skinD, 0.9); ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(hx + (side ? 5.2 : 0), hy + 1.2); ctx.lineTo(hx + (side ? 5.8 : -0.6), hy + 3.6); ctx.lineTo(hx + (side ? 4.6 : 0.6), hy + 3.7); ctx.stroke();
    const mood = st.mood || 'neutral';
    const curve = mood === 'smile' ? 1.3 : mood === 'worry' ? -0.8 : mood === 'cold' ? 0 : 0.3;
    ctx.strokeStyle = '#7b3b45'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(hx + (side ? 2.8 : -2), hy + 5.5); ctx.quadraticCurveTo(hx + (side ? 3.9 : 0), hy + 5.5 + curve, hx + (side ? 5.2 : 2), hy + 5.5); ctx.stroke();
    if (big) { ctx.fillStyle = rgba('#e07a7a', 0.18); ctx.beginPath(); ctx.ellipse(hx - 4.2, hy + 3.4, 1.8, 1.1, 0, 0, TAU); ctx.ellipse(hx + 4.2, hy + 3.4, 1.8, 1.1, 0, 0, TAU); ctx.fill(); }
    if (s.glasses) {
      ctx.strokeStyle = s.glassColor || '#2b2530'; ctx.lineWidth = 0.9;
      ctx.beginPath();
      if (side) ctx.arc(hx + 3.6, eyeY, 2.7, 0, TAU);
      else { ctx.arc(hx - 2.9, eyeY, 2.6, 0, TAU); ctx.moveTo(hx + 5.5, eyeY); ctx.arc(hx + 2.9, eyeY, 2.6, 0, TAU); ctx.moveTo(hx - 0.3, eyeY); ctx.lineTo(hx + 0.3, eyeY); }
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.restore();
}

/** Large bust for the dialogue UI. opts.cutout draws only the person (no backdrop) so the world shows behind. */
export function drawPortrait(canvas, style, t, mood = 'neutral', ai = false, opts = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (!opts.cutout) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, style.bg1 || '#3a2c4d'); bg.addColorStop(1, style.bg2 || '#1b1426');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const gl = ctx.createRadialGradient(w * 0.35, h * 0.3, 0, w * 0.35, h * 0.3, w * 0.9);
    gl.addColorStop(0, 'rgba(255,200,140,0.35)'); gl.addColorStop(1, 'rgba(255,200,140,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, w, h);
  } else {
    const rim = ctx.createRadialGradient(w * 0.5, h * 0.36, 0, w * 0.5, h * 0.36, w * 0.5);
    rim.addColorStop(0, (style.bg1 || '#5a4a7a') + 'aa'); rim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rim; ctx.fillRect(0, 0, w, h);
  }
  const sc = h / (opts.cutout ? 62 : 66);
  drawPerson(ctx, w / 2, h * 1.12 + 20, style, { scale: sc, fx: 0, fy: 1, t, ai, mood, moving: 0, noShadow: true });
  if (!opts.cutout) {
    const vg = ctx.createLinearGradient(0, h * 0.7, 0, h); vg.addColorStop(0, 'rgba(10,6,20,0)'); vg.addColorStop(1, 'rgba(10,6,20,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  }
}
