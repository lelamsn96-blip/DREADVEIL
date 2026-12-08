// World art: three biomes, each a stack of baked parallax layers (sky, moon, clouds, far skyline, mid ruins), plus
// ground tiles, platforms, props and a foreground. Everything is generated from one palette per biome by the same
// painting rules as the characters (paint.js), baked lazily, and drawn with a handful of drawImage calls per frame.

import { Sprite, ramp, paint, texture, glow, poly, smooth, ellipse, rrect, INK, TAU, mixHex, rgba } from './paint.js';
import { makeRng } from '../../core/math.js';

export const BIOMES = [
  { id: 'gate', name: 'Ashen Gate', sky0: '#090c1d', sky1: '#33345a', moon: '#dbe5ff', haze: '#59608c', far: '#232846', mid: '#171a30', stone: '#7a7897', moss: '#62806a', accent: '#ffb060', fog: '205,212,255', win: '#ffbb70', bark: '#3a3248' },
  { id: 'cloister', name: 'Sunken Cloister', sky0: '#05130f', sky1: '#1c4c45', moon: '#bffbe6', haze: '#2f7a69', far: '#0f2e29', mid: '#0a201e', stone: '#5f8378', moss: '#6fe0a0', accent: '#7affc4', fog: '165,235,205', win: '#7affd0', bark: '#2a3a30' },
  { id: 'hall', name: "Warden's Hall", sky0: '#17050c', sky1: '#541628', moon: '#ffbba4', haze: '#9a3347', far: '#2e0f1c', mid: '#1f0a14', stone: '#86606c', moss: '#d06a78', accent: '#ff6a4a', fog: '255,170,150', win: '#ff6848', bark: '#3a2230' },
];
export const BIOME_X = [0, 3000, 5900];

/** Blend weights for the three biomes at world x (smooth 700 px transitions). */
export function biomeWeights(x) {
  const t = (edge, w = 350) => Math.min(1, Math.max(0, (x - (edge - w)) / (2 * w)));
  const b = t(BIOME_X[1]), c = t(BIOME_X[2]);
  return [1 - b, b * (1 - c), c];
}

const wrap = (W, x, fn, reach = 260) => { fn(x); if (x < reach) fn(x + W); if (x > W - reach) fn(x - W); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------------------------------------------------------------
// Sky: gradient, stars, horizon glow. Moon and clouds are separate so they can scroll at their own speeds.
function bakeSky(B) {
  const sp = new Sprite(960, 540, 0, 0, 1), c = sp.c, r = makeRng(11);
  const g = c.createLinearGradient(0, 0, 0, 540); g.addColorStop(0, B.sky0); g.addColorStop(0.6, B.sky1); g.addColorStop(1, mixHex(B.sky1, B.haze, 0.6));
  c.fillStyle = g; c.fillRect(0, 0, 960, 540);
  for (let i = 0; i < 90; i++) { const y = r() * 260, a = (1 - y / 300) * (0.3 + r() * 0.6); c.fillStyle = rgba('#ffffff', a); c.fillRect(r() * 960, y, r() < 0.15 ? 2 : 1, r() < 0.15 ? 2 : 1); }
  glow(c, 480, 470, 520, rgba(B.haze, 0.55), 0.9);
  return sp;
}
function bakeMoon(B) {
  const sp = new Sprite(360, 360, 180, 180, 1), c = sp.c;
  glow(c, 0, 0, 180, rgba(B.moon, 0.35), 1); glow(c, 0, 0, 90, rgba(B.moon, 0.35), 1);
  const g = c.createRadialGradient(-8, -8, 6, 0, 0, 40); g.addColorStop(0, '#ffffff'); g.addColorStop(1, B.moon);
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, 40, 0, TAU); c.fill();
  c.fillStyle = rgba(mixHex(B.moon, B.sky1, 0.5), 0.35);
  [[-14, -8, 9], [10, 12, 12], [14, -16, 6], [-6, 20, 5], [-22, 10, 4]].forEach(([x, y, rr]) => { c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill(); });
  return sp;
}
function bakeClouds(B) {
  const W = 1920, sp = new Sprite(W, 300, 0, 0, 1), c = sp.c, r = makeRng(23);
  for (let i = 0; i < 26; i++) {
    const x = r() * W, y = 40 + r() * 190, w = 220 + r() * 360, h = 24 + r() * 40;
    const col = mixHex(B.haze, B.sky1, 0.35 + r() * 0.3);
    wrap(W, x, (xx) => { for (let k = 0; k < 6; k++) { const px = xx + (k / 5) * w, py = y + Math.sin(k * 1.7 + i) * 6; const g = c.createRadialGradient(px, py, 0, px, py, h * 1.6); g.addColorStop(0, rgba(col, 0.34)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(px - h * 2, py - h * 2, h * 4, h * 4); } }, 500);
  }
  return sp;
}

// ---------------------------------------------------------------------------------------------------------------------
// Far skyline tile (1600 x 340). Haze-tinted so it recedes; moonlit edges; lit windows.
const FAR_W = 1600, FAR_H = 340;
function hazeFill(c, B, top, bot) { const g = c.createLinearGradient(0, top, 0, bot); g.addColorStop(0, mixHex(B.far, B.haze, 0.45)); g.addColorStop(1, mixHex(B.far, B.sky0, 0.2)); return g; }

function bakeFar(B, id) {
  const sp = new Sprite(FAR_W, FAR_H, 0, 0, 1), c = sp.c, r = makeRng(31 + id * 17);
  // distant ridge (periodic so the tile wraps)
  const ridge = (base, amp, col, ph) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, FAR_H); for (let x = 0; x <= FAR_W; x += 20) { const t = (x / FAR_W) * TAU; c.lineTo(x, base - amp * (0.5 + 0.5 * Math.sin(t * 2 + ph)) - amp * 0.45 * Math.sin(t * 5 + ph * 2) - amp * 0.2 * Math.sin(t * 11 + ph)); } c.lineTo(FAR_W, FAR_H); c.fill(); };
  ridge(230, 70, mixHex(B.far, B.haze, 0.55), 0.4); ridge(262, 50, mixHex(B.far, B.haze, 0.3), 2.1);
  const body = hazeFill(c, B, 40, FAR_H);
  const lit = (x, y, w = 4, h = 8) => { c.save(); c.fillStyle = rgba(B.win, 0.9); c.fillRect(x, y, w, h); glow(c, x + w / 2, y + h / 2, 12, rgba(B.win, 0.5), 0.6); c.restore(); };
  const rimLine = (path) => { c.save(); c.strokeStyle = rgba(B.moon, 0.28); c.lineWidth = 1.4; path(c); c.stroke(); c.restore(); };
  if (id === 0) {
    // castle complex: curtain wall, towers with spires, keep, flying buttress arches
    const place = (x0) => wrap(FAR_W, x0, (x) => {
      const gnd = FAR_H;
      c.fillStyle = body;
      // wall with crenels
      c.fillRect(x, gnd - 90, 420, 90); for (let k = 0; k < 28; k++) c.fillRect(x + k * 15, gnd - 100, 9, 10);
      // keep
      c.fillRect(x + 150, gnd - 230, 120, 140);
      for (let k = 0; k < 6; k++) c.fillRect(x + 150 + k * 21, gnd - 242, 12, 12);
      // towers
      [[x + 20, 54, 190], [x + 340, 60, 220], [x + 235, 40, 270]].forEach(([tx, tw, th], i) => {
        c.fillStyle = body; c.fillRect(tx, gnd - th, tw, th);
        c.beginPath(); c.moveTo(tx - 6, gnd - th); c.lineTo(tx + tw / 2, gnd - th - 70 - i * 14); c.lineTo(tx + tw + 6, gnd - th); c.fill();
        rimLine((cc) => { cc.beginPath(); cc.moveTo(tx - 6, gnd - th); cc.lineTo(tx + tw / 2, gnd - th - 70 - i * 14); });
        lit(tx + tw / 2 - 2, gnd - th + 30, 4, 9);
      });
      lit(x + 185, gnd - 190, 5, 11); lit(x + 225, gnd - 160, 5, 11); lit(x + 205, gnd - 120, 4, 9);
      // arched gate in the wall
      c.save(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.beginPath(); c.moveTo(x + 100, gnd); c.lineTo(x + 100, gnd - 36); c.arc(x + 112, gnd - 36, 12, Math.PI, 0); c.lineTo(x + 124, gnd); c.fill(); c.restore();
    });
    place(60); place(880);
  } else if (id === 1) {
    // flooded cathedral arcade: pointed arches, broken vaults, cold glow behind
    const place = (x0, n) => wrap(FAR_W, x0, (x) => {
      for (let k = 0; k < n; k++) {
        const ax = x + k * 112, h = 190 + (k % 3) * 38 - (r() < 0.2 ? 60 : 0);
        c.fillStyle = body; c.fillRect(ax, FAR_H - h, 26, h); c.fillRect(ax + 86, FAR_H - h, 26, h);
        c.beginPath(); c.moveTo(ax, FAR_H - h); c.quadraticCurveTo(ax + 6, FAR_H - h - 56, ax + 56, FAR_H - h - 78); c.quadraticCurveTo(ax + 106, FAR_H - h - 56, ax + 112, FAR_H - h); c.lineTo(ax + 86, FAR_H - h); c.quadraticCurveTo(ax + 84, FAR_H - h - 36, ax + 56, FAR_H - h - 48); c.quadraticCurveTo(ax + 28, FAR_H - h - 36, ax + 26, FAR_H - h); c.fill();
        if (k % 2 === 0) { const g = c.createLinearGradient(0, FAR_H - h - 40, 0, FAR_H); g.addColorStop(0, rgba(B.win, 0.0)); g.addColorStop(0.5, rgba(B.win, 0.22)); g.addColorStop(1, rgba(B.win, 0.05)); c.fillStyle = g; c.fillRect(ax + 28, FAR_H - h - 44, 56, h + 44); }
        rimLine((cc) => { cc.beginPath(); cc.moveTo(ax, FAR_H - h); cc.quadraticCurveTo(ax + 6, FAR_H - h - 56, ax + 56, FAR_H - h - 78); });
      }
    });
    place(30, 6); place(820, 7);
  } else {
    // great hall: lancet windows throwing red light, buttresses and a rose window
    const place = (x0) => wrap(FAR_W, x0, (x) => {
      c.fillStyle = body; c.fillRect(x, 70, 470, FAR_H - 70);
      for (let k = 0; k < 4; k++) {
        const wx = x + 34 + k * 112; c.save(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.beginPath(); c.moveTo(wx, 250); c.lineTo(wx, 140); c.quadraticCurveTo(wx + 2, 96, wx + 36, 76); c.quadraticCurveTo(wx + 70, 96, wx + 72, 140); c.lineTo(wx + 72, 250); c.fill(); c.restore();
        const g = c.createLinearGradient(0, 80, 0, 250); g.addColorStop(0, rgba(B.win, 0.85)); g.addColorStop(1, rgba(B.win, 0.25)); c.fillStyle = g; c.beginPath(); c.moveTo(wx + 4, 250); c.lineTo(wx + 4, 142); c.quadraticCurveTo(wx + 6, 102, wx + 36, 84); c.quadraticCurveTo(wx + 66, 102, wx + 68, 142); c.lineTo(wx + 68, 250); c.fill();
        c.strokeStyle = rgba('#12060b', 0.9); c.lineWidth = 3; c.beginPath(); c.moveTo(wx + 36, 84); c.lineTo(wx + 36, 250); c.moveTo(wx + 4, 170); c.lineTo(wx + 68, 170); c.stroke();
      }
      c.fillStyle = body; c.fillRect(x - 24, 130, 24, FAR_H - 130); c.fillRect(x + 470, 130, 24, FAR_H - 130);
    });
    place(40); place(840);
  }
  // distance haze toward the bottom so the skyline melts into the ground fog
  const hz = c.createLinearGradient(0, FAR_H - 120, 0, FAR_H); hz.addColorStop(0, rgba(B.haze, 0)); hz.addColorStop(1, rgba(B.haze, 0.55)); c.fillStyle = hz; c.fillRect(0, FAR_H - 120, FAR_W, 120);
  return sp;
}

// ---------------------------------------------------------------------------------------------------------------------
// Mid layer tile (1500 x 460): the world you almost walk through. Shaded with the house style (rim + shade + ink).
const MID_W = 1500, MID_H = 460;

function tree(sp, x, base, h, B, r) {
  const bark = ramp(B.bark, { rim: B.moon });
  const w0 = 16 + r() * 10;
  const trunk = smooth([x - w0, base, x - w0 * 0.55, base - h * 0.4, x - w0 * 0.3, base - h, x + w0 * 0.3, base - h, x + w0 * 0.5, base - h * 0.45, x + w0, base]);
  paint(sp, trunk, bark, [x - w0, base - h, w0 * 2, h], { ink: 1.2, shade: 2.5, rim: 1.8 });
  texture(sp, trunk, r, '#000000', 40, 2.5, 0.25);
  // roots
  [-1, 1].forEach((d) => paint(sp, smooth([x + d * w0 * 0.6, base - 24, x + d * (w0 + 18), base - 6, x + d * (w0 + 36), base + 2, x + d * (w0 + 10), base + 2, x + d * w0 * 0.3, base - 8]), bark, [x - w0 - 40, base - 24, w0 * 2 + 80, 30], { ink: 1, shade: 1.2, rim: 1 }));
  // twisted branches: tapered strokes with fork
  const branch = (bx, by, ang, len, wd, depth) => {
    if (depth > 3 || wd < 1) return;
    const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len, c = sp.c;
    c.strokeStyle = INK; c.lineWidth = wd + 1.8; c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo((bx + ex) / 2 + (r() - 0.5) * 18, (by + ey) / 2 + (r() - 0.5) * 18, ex, ey); c.stroke();
    c.strokeStyle = bark.base; c.lineWidth = wd; c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo((bx + ex) / 2 + (r() - 0.5) * 18, (by + ey) / 2 + (r() - 0.5) * 18, ex, ey); c.stroke();
    c.strokeStyle = rgba(bark.rim, 0.5); c.lineWidth = Math.max(0.6, wd * 0.25); c.beginPath(); c.moveTo(bx - 1, by - 1); c.lineTo(ex - 1, ey - 1); c.stroke();
    branch(ex, ey, ang - 0.5 - r() * 0.4, len * 0.7, wd * 0.62, depth + 1); branch(ex, ey, ang + 0.4 + r() * 0.4, len * 0.66, wd * 0.58, depth + 1);
  };
  for (let i = 0; i < 4; i++) branch(x + (r() - 0.5) * 8, base - h * (0.55 + i * 0.13), -Math.PI / 2 + (i % 2 ? 1 : -1) * (0.7 + r() * 0.5), 50 + r() * 40, w0 * 0.42, 0);
}

function gravestone(sp, x, base, B, r, kind) {
  const st = ramp(mixHex(B.stone, B.mid, 0.45), { rim: B.moon });
  const h = 34 + r() * 26;
  if (kind === 0) paint(sp, smooth([x - 14, base, x - 14, base - h + 12, x, base - h, x + 14, base - h + 12, x + 14, base]), st, [x - 14, base - h, 28, h], { ink: 1.1, shade: 2, rim: 1.4 });
  else { paint(sp, rrect(x - 4, base - h, 8, h, 1), st, [x - 4, base - h, 8, h], { ink: 1.1, shade: 1.5 }); paint(sp, rrect(x - 14, base - h * 0.78, 28, 7, 1), st, [x - 14, base - h * 0.78, 28, 7], { ink: 1.1, shade: 1.2 }); }
  sp.c.strokeStyle = rgba('#000', 0.45); sp.c.lineWidth = 0.8; sp.c.beginPath(); sp.c.moveTo(x - 4, base - h * 0.5); sp.c.lineTo(x + 3, base - h * 0.35); sp.c.stroke();
}

function ruinArch(sp, x, base, B, r, scale = 1) {
  const st = ramp(mixHex(B.stone, B.mid, 0.4), { rim: B.moon });
  const w = 150 * scale, h = 230 * scale, t = 30 * scale;
  paint(sp, rrect(x, base - h, t, h, 2), st, [x, base - h, t, h], { ink: 1.3, shade: 3, rim: 2 });
  paint(sp, rrect(x + w, base - h * 0.72, t, h * 0.72, 2), st, [x + w, base - h * 0.72, t, h * 0.72], { ink: 1.3, shade: 3, rim: 2 });
  const arch = (c) => { c.beginPath(); c.moveTo(x, base - h); c.quadraticCurveTo(x + w * 0.5, base - h - w * 0.55, x + w * 0.9, base - h * 0.78); c.lineTo(x + w * 0.9 - 8, base - h * 0.78 + 26); c.quadraticCurveTo(x + w * 0.5, base - h - w * 0.4 + 20, x + t, base - h + 28); c.closePath(); };
  paint(sp, arch, st, [x, base - h - w * 0.55, w, w * 0.6], { ink: 1.3, shade: 2.5, rim: 1.8 });
  texture(sp, rrect(x, base - h, t, h, 2), r, '#000', 30, 3, 0.22);
  // hanging moss
  sp.c.strokeStyle = B.moss; sp.c.globalAlpha = 0.55; sp.c.lineWidth = 2; for (let i = 0; i < 6; i++) { const vx = x + t * 0.3 + r() * w; sp.c.beginPath(); sp.c.moveTo(vx, base - h - 10 + r() * 24); sp.c.lineTo(vx + (r() - 0.5) * 6, base - h + 30 + r() * 50); sp.c.stroke(); } sp.c.globalAlpha = 1;
}

function mushroom(sp, x, base, B, r, s = 1) {
  const col = ramp(B.moss, { rim: '#ffffff' });
  paint(sp, rrect(x - 2 * s, base - 16 * s, 4 * s, 16 * s, 2), ramp('#cfe8d8'), [x - 2 * s, base - 16 * s, 4 * s, 16 * s], { ink: 0.9, shade: 0.8, rim: 0.6 });
  paint(sp, smooth([x - 13 * s, base - 14 * s, x - 6 * s, base - 26 * s, x + 6 * s, base - 26 * s, x + 13 * s, base - 14 * s, x, base - 11 * s]), col, [x - 13 * s, base - 26 * s, 26 * s, 15 * s], { ink: 1, shade: 1.5, rim: 1.2 });
  glow(sp.c, x, base - 18 * s, 30 * s, rgba(B.moss, 0.55), 0.7);
}

function statue(sp, x, base, B, r) {
  const st = ramp(mixHex(B.stone, B.mid, 0.45), { rim: B.moon });
  paint(sp, rrect(x - 30, base - 30, 60, 30, 2), st, [x - 30, base - 30, 60, 30], { ink: 1.3, shade: 3, rim: 2 });
  paint(sp, smooth([x - 13, base - 30, x - 15, base - 100, x - 9, base - 150, x + 9, base - 150, x + 15, base - 100, x + 13, base - 30]), st, [x - 15, base - 150, 30, 120], { ink: 1.3, shade: 3, rim: 2 });
  paint(sp, ellipse(x, base - 164, 11, 13), st, [x - 11, base - 177, 22, 26], { ink: 1.3, shade: 2, rim: 1.5 });
  paint(sp, poly([x - 4, base - 170, x + 4, base - 170, x + 3, base - 158, x - 3, base - 158]), ramp('#0b0710'), [x - 4, base - 170, 8, 12], { ink: 0.6, shade: 0, rim: 0 });
  // greatsword planted point-down
  paint(sp, poly([x + 22, base - 24, x + 26, base - 24, x + 26, base - 128, x + 24, base - 140, x + 22, base - 128]), ramp(mixHex(B.stone, '#9aa', 0.3), { rim: B.moon }), [x + 21, base - 140, 6, 116], { ink: 1, shade: 1, rim: 1 });
  paint(sp, rrect(x + 12, base - 118, 24, 5, 1.5), st, [x + 12, base - 118, 24, 5], { ink: 1, shade: 1, rim: 1 });
  glow(sp.c, x, base - 100, 90, rgba(B.accent, 0.12), 1);
}

function bakeMid(B, id) {
  const sp = new Sprite(MID_W, MID_H, 0, 0, 1), r = makeRng(77 + id * 31), base = MID_H - 6, c = sp.c;
  const place = (fn, x, ...a) => wrap(MID_W, x, (xx) => fn(sp, xx, base, ...a), 200);
  if (id === 0) {
    for (let x = 60; x < MID_W; x += 170 + r() * 140) { const k = r(); if (k < 0.5) place((s, xx, b) => tree(s, xx, b, 190 + r() * 120, B, r), x); else if (k < 0.8) place((s, xx, b) => gravestone(s, xx, b, B, r, r() < 0.5 ? 0 : 1), x); else place((s, xx, b) => ruinArch(s, xx, b, B, r, 0.8 + r() * 0.4), x); }
  } else if (id === 1) {
    for (let x = 40; x < MID_W; x += 130 + r() * 130) { const k = r(); if (k < 0.34) place((s, xx, b) => tree(s, xx, b, 240 + r() * 140, B, r), x); else if (k < 0.62) place((s, xx, b) => ruinArch(s, xx, b, B, r, 0.9 + r() * 0.5), x); else place((s, xx, b) => { for (let i = 0; i < 3; i++) mushroom(s, xx + i * 22 - 20, b - r() * 6, B, r, 0.8 + r() * 0.9); }, x); }
  } else {
    for (let x = 80; x < MID_W; x += 260 + r() * 100) place((s, xx, b) => statue(s, xx, b, B, r), x);
    for (let x = 200; x < MID_W; x += 300) place((s, xx, b) => { // banner
      paint(s, rrect(xx - 32, b - 340, 64, 5, 1), ramp('#3a2a2a'), [xx - 32, b - 340, 64, 5], { ink: 1, shade: 0.5 });
      paint(s, poly([xx - 26, b - 335, xx + 26, b - 335, xx + 26, b - 230, xx, b - 250, xx - 26, b - 230]), ramp('#7a1a30', { rim: '#ff8a8a' }), [xx - 26, b - 335, 52, 105], { ink: 1.2, shade: 2, rim: 1 });
      s.c.strokeStyle = '#d6ad4c'; s.c.lineWidth = 1.4; s.c.beginPath(); s.c.moveTo(xx, b - 320); s.c.lineTo(xx, b - 270); s.c.moveTo(xx - 10, b - 300); s.c.lineTo(xx + 10, b - 300); s.c.stroke(); }, x);
  }
  // depth haze at the base so the layer melts into the ground fog
  const hz = c.createLinearGradient(0, MID_H - 150, 0, MID_H); hz.addColorStop(0, rgba(B.haze, 0)); hz.addColorStop(1, rgba(B.haze, 0.38)); c.fillStyle = hz; c.fillRect(0, MID_H - 150, MID_W, 150);
  return sp;
}

// ---------------------------------------------------------------------------------------------------------------------
// Ground tiles and structures
function bakeGroundFace(B) {
  const W = 192, H = 150, sp = new Sprite(W, H, 0, 0, 2), r = makeRng(5), c = sp.c;
  const base = ramp(mixHex(B.stone, B.mid, 0.35), { rim: B.moon });
  c.fillStyle = base.dk2; c.fillRect(0, 0, W, H);
  const rowH = 26;
  for (let row = 0, y = 0; y < H; row++, y += rowH) {
    let x = -(row % 2) * 28 - 10;
    while (x < W) {
      const bw = 52 + r() * 34, tone = mixHex(B.stone, B.mid, 0.25 + r() * 0.4 + y / H * 0.25);
      paint(sp, rrect(x + 1, y + 1, bw - 2, rowH - 2, 3), ramp(tone, { rim: B.moon }), [x, y, bw, rowH], { ink: 1.1, shade: 1.6, rim: 1 });
      if (r() < 0.45) { c.strokeStyle = rgba('#000', 0.35); c.lineWidth = 0.8; c.beginPath(); const sx = x + 6 + r() * (bw - 12); c.moveTo(sx, y + 3); c.lineTo(sx + (r() - 0.5) * 10, y + rowH * 0.6); c.lineTo(sx + (r() - 0.5) * 14, y + rowH - 3); c.stroke(); }
      x += bw;
    }
  }
  // moss creeping down from the top, darkness toward the bottom
  c.fillStyle = rgba(B.moss, 0.45); for (let i = 0; i < 14; i++) { const x = r() * W; c.beginPath(); c.ellipse(x, 2, 10 + r() * 14, 5 + r() * 12, 0, 0, TAU); c.fill(); }
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgba('#000', 0)); g.addColorStop(1, rgba('#06050c', 0.72)); c.fillStyle = g; c.fillRect(0, 0, W, H);
  return sp;
}
function bakeGroundCap(B) {
  const W = 128, H = 46, sp = new Sprite(W, H, 0, 10, 2), r = makeRng(9), c = sp.c;
  const top = ramp(mixHex(B.stone, B.moss, 0.35), { rim: B.moon });
  paint(sp, rrect(0, 0, W, 14, 3), top, [0, 0, W, 14], { ink: 1.4, shade: 2, rim: 1.6 });
  c.fillStyle = rgba(B.moss, 0.9);
  for (let x = -4; x < W + 4; x += 6 + r() * 6) { const hh = 5 + r() * 11, lean = (r() - 0.5) * 8; c.beginPath(); c.moveTo(x - 2, 1); c.quadraticCurveTo(x + lean * 0.4, -hh * 0.6, x + lean, -hh); c.quadraticCurveTo(x + 2 + lean * 0.4, -hh * 0.4, x + 3, 1); c.fill(); }
  c.strokeStyle = rgba(INK, 0.9); c.lineWidth = 0.9; for (let x = 4; x < W; x += 10 + r() * 14) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + (r() - 0.5) * 3, -4 - r() * 7); c.stroke(); }
  c.fillStyle = rgba(B.moss, 0.55); for (let i = 0; i < 9; i++) { const x = r() * W, d = 8 + r() * 24; c.fillRect(x, 13, 2, d); }
  // drips of shadow under the lip
  const g = c.createLinearGradient(0, 14, 0, 34); g.addColorStop(0, rgba('#000', 0.5)); g.addColorStop(1, rgba('#000', 0)); c.fillStyle = g; c.fillRect(0, 14, W, 20);
  return sp;
}
function bakeSlab(B, w, h, hanging) {
  const sp = new Sprite(w + 20, h + 150, 10, 90, 2), r = makeRng(w * 7 + h), c = sp.c;
  const st = ramp(mixHex(B.stone, B.mid, 0.2), { rim: B.moon });
  if (hanging) { c.strokeStyle = INK; c.lineWidth = 4.5; [8, w - 8].forEach((x) => { c.beginPath(); c.moveTo(x, -90); c.lineTo(x, 0); c.stroke(); }); c.strokeStyle = '#6b6672'; c.lineWidth = 2.4; c.setLineDash([5, 3]); [8, w - 8].forEach((x) => { c.beginPath(); c.moveTo(x, -90); c.lineTo(x, 0); c.stroke(); }); c.setLineDash([]); }
  paint(sp, smooth([-4, 0, w * 0.5, -3, w + 4, 0, w + 2, h * 0.9, w * 0.7, h + 8, w * 0.3, h + 3, -2, h * 0.8]), st, [0, -3, w, h + 8], { ink: 1.4, shade: 2, rim: 1.6 });
  paint(sp, rrect(-2, -4, w + 4, 6, 2), ramp(mixHex(B.stone, B.moss, 0.4), { rim: B.moon }), [0, -4, w, 6], { ink: 1.2, shade: 1, rim: 1.2 });
  c.fillStyle = rgba(B.moss, 0.75); for (let x = 2; x < w - 2; x += 5 + r() * 6) { const hh = 3 + r() * 6; c.beginPath(); c.moveTo(x, -3); c.lineTo(x + 2, -3 - hh); c.lineTo(x + 4, -3); c.fill(); }
  return sp;
}
function bakeBlock(B, w, h, kind) {
  const sp = new Sprite(w + 12, h + 16, 6, 10, 2), r = makeRng(w + h), c = sp.c;
  const st = ramp(mixHex(B.stone, B.mid, 0.25), { rim: B.moon });
  paint(sp, rrect(0, 0, w, h, 3), st, [0, 0, w, h], { ink: 1.5, shade: 2.4, rim: 1.8 });
  c.strokeStyle = rgba('#000', 0.45); c.lineWidth = 1; for (let y = h / 3; y < h; y += h / 3) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); for (let x = (y / (h / 3)) % 2 ? 20 : 40; x < w; x += 44) { c.beginPath(); c.moveTo(x, y - h / 3); c.lineTo(x, y); c.stroke(); } }
  paint(sp, rrect(-3, -4, w + 6, 8, 2), ramp(mixHex(B.stone, B.moss, 0.4), { rim: B.moon }), [0, -4, w, 8], { ink: 1.2, shade: 1, rim: 1.2 });
  texture(sp, rrect(0, 0, w, h, 3), r, '#000', 24, 3, 0.22);
  return sp;
}
function bakePillar(B, w, broken) {
  const SW = w + 40, SH = 64, sp = new Sprite(SW, SH, 20, 0, 2), r = makeRng(w * 3 + (broken ? 1 : 0)), c = sp.c;
  const st = ramp(mixHex(B.stone, B.mid, 0.3), { rim: B.moon });
  paint(sp, rrect(0, 0, w, SH, 1), st, [0, 0, w, SH], { ink: 1.3, shade: 3, rim: 2 });
  c.strokeStyle = rgba('#000', 0.35); c.lineWidth = 0.9; for (let x = w / 4; x < w; x += w / 4) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, SH); c.stroke(); }
  texture(sp, rrect(0, 0, w, SH, 1), r, '#000', 20, 2.5, 0.25);
  return sp;
}
function bakeCap(B, w, kind) { // capital / base moulding
  const sp = new Sprite(w + 28, 24, 14, 12, 2);
  const st = ramp(mixHex(B.stone, B.mid, 0.2), { rim: B.moon });
  paint(sp, smooth([-6, 6, -4, -4, w + 4, -4, w + 6, 6, w + 3, 10, -3, 10]), st, [-6, -4, w + 12, 14], { ink: 1.4, shade: 2.2, rim: 1.8 });
  paint(sp, rrect(-3, 8, w + 6, 4, 1), st, [-3, 8, w + 6, 4], { ink: 1, shade: 1, rim: 1 });
  return sp;
}

function bakeLantern(B) { // wall torch with iron bracket
  const sp = new Sprite(40, 70, 20, 14, 2), c = sp.c;
  paint(sp, poly([-2, 0, 2, 0, 3, 52, -3, 52]), ramp('#2c2430', { rim: B.moon }), [-3, 0, 6, 52], { ink: 1.2, shade: 1, rim: 1 });
  paint(sp, smooth([-9, -2, -7, -8, 7, -8, 9, -2, 5, 6, -5, 6]), ramp('#4a3a2e', { rim: '#ffcf90' }), [-9, -8, 18, 14], { ink: 1.3, shade: 1.5, rim: 1.2 });
  paint(sp, poly([-3, 6, 3, 6, 2, 16, -2, 16]), ramp('#3b2c24'), [-3, 6, 6, 10], { ink: 1, shade: 0.5 });
  return sp;
}
function bakeGrassFg(B) { // near-camera silhouette tufts
  const W = 512, H = 120, sp = new Sprite(W, H, 0, H, 1), c = sp.c, r = makeRng(41);
  c.fillStyle = mixHex(B.mid, '#000000', 0.7);
  for (let x = -6; x < W + 6; x += 5 + r() * 9) { const hh = 22 + r() * 70, lean = (r() - 0.5) * 36; c.beginPath(); c.moveTo(x - 3, 0); c.quadraticCurveTo(x + lean * 0.3, -hh * 0.6, x + lean, -hh); c.quadraticCurveTo(x + 2 + lean * 0.3, -hh * 0.5, x + 5, 0); c.fill(); }
  c.fillStyle = rgba(B.moon, 0.22); for (let x = 0; x < W; x += 24 + r() * 30) { c.fillRect(x, -30 - r() * 30, 1.2, 14 + r() * 20); }
  return sp;
}
function bakeVineFg(B) {
  const W = 512, H = 200, sp = new Sprite(W, H, 0, 0, 1), c = sp.c, r = makeRng(47);
  c.strokeStyle = mixHex(B.mid, '#000000', 0.72); c.lineCap = 'round';
  for (let i = 0; i < 9; i++) { const x = r() * W, l = 50 + r() * 140; c.lineWidth = 2 + r() * 3; c.beginPath(); c.moveTo(x, -4); c.bezierCurveTo(x + (r() - 0.5) * 30, l * 0.3, x + (r() - 0.5) * 30, l * 0.7, x + (r() - 0.5) * 20, l); c.stroke(); c.fillStyle = c.strokeStyle; for (let k = 0; k < 4; k++) { c.beginPath(); c.ellipse(x + (r() - 0.5) * 14, l * (0.3 + k * 0.18), 5, 2.4, r() * 3, 0, TAU); c.fill(); } }
  return sp;
}

// ---------------------------------------------------------------------------------------------------------------------
export class World {
  constructor() { this.cache = new Map(); this.rngProps = null; }
  get(key, make) { let v = this.cache.get(key); if (!v) { v = make(); this.cache.set(key, v); } return v; }
  has(key) { return this.cache.has(key); }

  /** Bake everything needed for biome `i` (called from an idle queue so the first frame is not delayed). */
  ensureBiome(i, level) {
    const B = BIOMES[i];
    this.get(`sky${i}`, () => bakeSky(B)); this.get(`moon${i}`, () => bakeMoon(B)); this.get(`cloud${i}`, () => bakeClouds(B));
    this.get(`far${i}`, () => bakeFar(B, i)); this.get(`mid${i}`, () => bakeMid(B, i));
    this.get(`face${i}`, () => bakeGroundFace(B)); this.get(`cap${i}`, () => bakeGroundCap(B));
    this.get(`lantern${i}`, () => bakeLantern(B)); this.get(`grass${i}`, () => bakeGrassFg(B)); this.get(`vine${i}`, () => bakeVineFg(B));
    if (level) for (const p of level.platforms) this.get(`slab${i}|${p.w}|${p.h}`, () => bakeSlab(B, p.w, p.h, p.y < 380));
  }
  /** Ordered bake tasks for background warm-up: first biome is baked at boot, the rest are sliced one step per call. */
  tasks(level) {
    const out = [];
    for (let i = 0; i < BIOMES.length; i++) {
      const B = BIOMES[i];
      out.push(() => this.get(`sky${i}`, () => bakeSky(B)), () => this.get(`moon${i}`, () => bakeMoon(B)), () => this.get(`cloud${i}`, () => bakeClouds(B)), () => this.get(`far${i}`, () => bakeFar(B, i)), () => this.get(`mid${i}`, () => bakeMid(B, i)),
        () => { this.get(`face${i}`, () => bakeGroundFace(B)); this.get(`cap${i}`, () => bakeGroundCap(B)); },
        () => { this.get(`lantern${i}`, () => bakeLantern(B)); this.get(`grass${i}`, () => bakeGrassFg(B)); this.get(`vine${i}`, () => bakeVineFg(B)); },
        () => { for (const p of level.platforms) this.get(`slab${i}|${p.w}|${p.h}`, () => bakeSlab(B, p.w, p.h, p.y < 380)); for (const b of level.blocks) this.get(`block${i}|${b.w}|${b.h}`, () => bakeBlock(B, b.w, b.h, b.kind)); },
        () => { for (const p of level.pillars) { this.get(`pil${i}|${p.w}|${p.broken}`, () => bakePillar(B, p.w, p.broken)); this.get(`pcap${i}|${p.w}`, () => bakeCap(B, p.w)); } });
    }
    return out;
  }
  ready(i, names) { return names.every((n) => this.cache.has(`${n}${i}`)); }

  // ---- drawing -----------------------------------------------------------------------------------------------
  drawBackdrop(ctx, camX, camY, time, weights) {
    for (let i = 0; i < 3; i++) {
      const w = weights[i]; if (w < 0.01 || !this.ready(i, ['sky', 'moon', 'cloud', 'far', 'mid'])) continue;
      ctx.globalAlpha = i === this.baseBiome(weights) ? 1 : w;
      ctx.drawImage(this.cache.get(`sky${i}`).img, 0, 0, 960, 540);
      const mx = 700 - camX * 0.03, my = 118 - camY * 0.02; ctx.save(); ctx.translate(mx, my); this.cache.get(`moon${i}`).draw(ctx); ctx.restore();
      this.tile(ctx, this.cache.get(`cloud${i}`).img, camX * 0.04 + time * 6, 50 - camY * 0.05, 0.9);
      this.tile(ctx, this.cache.get(`far${i}`).img, camX * 0.1, 120 - camY * 0.07, 1);
      this.tile(ctx, this.cache.get(`mid${i}`).img, camX * 0.32, 130 - camY * 0.15, 1);
    }
    ctx.globalAlpha = 1;
  }
  baseBiome(w) { return w[2] > 0.5 ? 2 : w[1] > 0.5 ? 1 : 0; }
  tile(ctx, img, off, y, alpha) {
    const w = img.width, x0 = -(((off % w) + w) % w);
    ctx.save(); ctx.globalAlpha *= alpha; for (let x = x0; x < 960; x += w) ctx.drawImage(img, x, y); ctx.restore();
  }

  biomeAt(x) { return x < 3000 ? 0 : x < 5900 ? 1 : 2; }

  drawGround(ctx, level, camX, groundTone) {
    for (const s of level.ground) {
      if (s.x + s.w < camX - 20 || s.x > camX + 980) continue;
      const x0 = Math.max(s.x, camX - 130), x1 = Math.min(s.x + s.w, camX + 960 + 130);
      for (let x = Math.floor(x0 / 128) * 128; x < x1; x += 128) {
        const i = this.biomeAt(x + 64); if (!this.ready(i, ['face', 'cap'])) continue;
        const xx = Math.max(x, s.x), ww = Math.min(x + 128, s.x + s.w) - xx; if (ww <= 0) continue;
        const face = this.cache.get(`face${i}`).img;
        // draw face in 192-wide tiles offset so seams do not line up with caps
        ctx.drawImage(face, (xx - Math.floor(xx / 192) * 192) * 2, 0, Math.min(ww * 2, face.width - (xx - Math.floor(xx / 192) * 192) * 2), 300, xx, s.y + 8, Math.min(ww, 192 - (xx - Math.floor(xx / 192) * 192)), 150);
        if (ww > 0) { const rest = ww - Math.min(ww, 192 - (xx - Math.floor(xx / 192) * 192)); if (rest > 0) ctx.drawImage(face, 0, 0, rest * 2, 300, xx + ww - rest, s.y + 8, rest, 150); }
        ctx.save(); ctx.beginPath(); ctx.rect(xx, s.y - 40, ww, 80); ctx.clip(); ctx.translate(x, s.y - 10); this.cache.get(`cap${i}`).draw(ctx); ctx.restore();
      }
      // cliff edges: a darker vertical lip
      ctx.fillStyle = 'rgba(5,4,10,0.85)'; if (s.x > camX - 40) ctx.fillRect(s.x - 3, s.y, 5, 160);
      if (s.x + s.w < camX + 1000) ctx.fillRect(s.x + s.w - 2, s.y, 5, 160);
    }
  }

  drawPillars(ctx, level, camX) {
    for (const p of level.pillars) {
      if (p.x < camX - 100 || p.x > camX + 1060) continue;
      const i = this.biomeAt(p.x); if (!this.ready(i, ['sky'])) continue;
      const sh = this.cache.get(`pil${i}|${p.w}|${p.broken}`), cap = this.cache.get(`pcap${i}|${p.w}`); if (!sh || !cap) continue;
      const top = 430 - p.h;
      ctx.save(); ctx.globalAlpha = 0.92;
      for (let y = top + 6; y < 428; y += 62) { ctx.save(); ctx.translate(p.x, y); const hh = Math.min(64, 430 - y - 4); ctx.drawImage(sh.img, 0, 0, sh.img.width, hh * 2, 0, 0, p.w, hh); ctx.restore(); }
      ctx.save(); ctx.translate(p.x, 428); cap.draw(ctx); ctx.restore();
      ctx.save(); ctx.translate(p.x, top); if (p.broken) { ctx.fillStyle = '#0b0912'; ctx.beginPath(); ctx.moveTo(-2, 8); for (let k = 0; k <= 6; k++) ctx.lineTo(-2 + (k * (p.w + 4)) / 6, 8 - (k % 2) * 9 - (k === 3 ? 6 : 0)); ctx.lineTo(p.w + 2, 14); ctx.lineTo(-2, 14); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke(); } else cap.draw(ctx); ctx.restore();
      ctx.restore();
    }
  }

  drawPlatforms(ctx, level, camX) {
    for (const p of level.platforms) {
      if (p.x + p.w < camX - 40 || p.x > camX + 1000) continue;
      const i = this.biomeAt(p.x), sp = this.cache.get(`slab${i}|${p.w}|${p.h}`); if (!sp) continue;
      ctx.save(); ctx.translate(p.x, p.y); sp.draw(ctx); ctx.restore();
    }
    for (const b of level.blocks) {
      if (b.x + b.w < camX - 40 || b.x > camX + 1000) continue;
      const i = this.biomeAt(b.x), sp = this.cache.get(`block${i}|${b.w}|${b.h}`); if (!sp) continue;
      ctx.save(); ctx.translate(b.x, b.y); sp.draw(ctx); ctx.restore();
    }
  }

  drawTorches(ctx, level, camX, time, quality) {
    for (const t of level.torches) {
      if (t.x < camX - 50 || t.x > camX + 1010) continue;
      const i = this.biomeAt(t.x), lan = this.cache.get(`lantern${i}`); if (!lan) continue;
      ctx.save(); ctx.translate(t.x, t.y); lan.draw(ctx); ctx.restore();
      // layered flame: outer red, mid orange, hot core; flickers independently
      const fl = 0.82 + 0.18 * Math.sin(time * 11 + t.phase) + 0.1 * Math.sin(time * 23 + t.phase * 2);
      ctx.save(); ctx.translate(t.x, t.y - 10);
      const tongue = (s, col, dx = 0) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-6 * s, 4); ctx.quadraticCurveTo(-8 * s, -8 * s * fl, dx, -22 * s * fl); ctx.quadraticCurveTo(8 * s, -8 * s * fl, 6 * s, 4); ctx.closePath(); ctx.fill(); };
      tongue(1, '#d6381a', Math.sin(time * 9 + t.phase) * 2); tongue(0.72, '#ff8a28', Math.sin(time * 12 + t.phase) * 1.5); tongue(0.4, '#fff1a8');
      ctx.restore();
    }
  }

  /** Foreground silhouettes that move faster than the world (parallax > 1): grass along the bottom, vines at the top. */
  drawForeground(ctx, camX, camY, weights) {
    const i = this.baseBiome(weights), gr = this.cache.get(`grass${i}`), vi = this.cache.get(`vine${i}`);
    if (!gr || !vi) return;
    const off = camX * 1.25, w = 512, x0 = -(((off % w) + w) % w);
    for (let x = x0; x < 960; x += w) { ctx.drawImage(gr.img, x, 548 - camY * 0.4 - 118 + 60, w, 120); ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(vi.img, x - ((camX * 0.4) % 40), -50 - camY * 0.2, w, 200); ctx.restore(); }
  }
}
