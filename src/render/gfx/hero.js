// The Veilwalker: a layered skeletal figure. Every part (head, torso, pauldron, limbs, boots, weapon) is baked once into
// a 2x sprite in the house style, then posed each frame from pose.js and drawn with plain drawImage calls.
// Equipment is visible: armour level 0-3 and weapon level 0-3 change shapes, materials and glow; appearance picks body type.

import { Sprite, ramp, paint, texture, glow, poly, smooth, ellipse, rrect, INK, TAU, mixHex, rgba } from './paint.js';
import { RIG, heroPose, shoulderOf, ik } from './pose.js';
import { makeRng } from '../../core/math.js';

export const ARMOR_NAMES = ["Wanderer's Rags", 'Tarnished Mail', 'Veilguard Plate', 'Dreadforged Harness'];

const SETS = [
  { name: 'rags', metal: '#6f6a64', cloth: '#6a5645', leather: '#4a3526', tabard: '#4d4258', cape: '#3d3552', trim: null, glow: null, hood: '#524762', skin: '#d9b59b', hair: '#2a1d18' },
  { name: 'mail', metal: '#788294', cloth: '#4a3d58', leather: '#5a3f2b', tabard: '#3b3057', cape: '#3a2a58', trim: '#a78542', glow: null, hood: '#7c8698', skin: '#d9b59b', hair: '#2a1d18' },
  { name: 'plate', metal: '#9aa5b8', cloth: '#2f2a58', leather: '#3d2c24', tabard: '#2d2764', cape: '#3b2470', trim: '#d6ad4c', glow: '#8fd8ff', hood: '#9aa5b8', skin: '#d9b59b', hair: '#2a1d18' },
  { name: 'dread', metal: '#454456', cloth: '#1c1626', leather: '#2a2230', tabard: '#1f1830', cape: '#241338', trim: '#9b6bff', glow: '#b48cff', hood: '#454456', skin: '#d9b59b', hair: '#2a1d18' },
];

const BLADES = [
  { name: 'Rustbrand', steel: '#8d939c', guard: '#6b5a3a', edge: null, rune: null, len: 56, rust: true },
  { name: 'Ashfang', steel: '#b4bdcb', guard: '#8a6a34', edge: '#ff8a3a', rune: null, len: 60 },
  { name: 'Gravewhisper', steel: '#646680', guard: '#43364f', edge: '#9b6bff', rune: '#b48cff', len: 64 },
  { name: 'Dreadveil Edge', steel: '#eef4ff', guard: '#d6ad4c', edge: '#7fe8ff', rune: '#7fe8ff', len: 68 },
];

const cache = new Map();

function bakeSet(sex, armor, weapon) {
  const S = SETS[armor], W = BLADES[weapon], F = sex === 'female';
  const rnd = makeRng(1000 + armor * 13 + weapon * 7 + (F ? 5 : 0));
  const metal = ramp(S.metal), cloth = ramp(S.cloth), leather = ramp(S.leather), tab = ramp(S.tabard);
  const trim = S.trim ? ramp(S.trim) : null;
  const skin = ramp(S.skin, { shadow: '#5a2a3a' }), hair = ramp(S.hair);
  const P = {};

  // ---- thigh (origin hip joint, pointing down) -------------------------------------------------------------
  {
    const sp = new Sprite(18, 32, 9, 4); P.thigh = sp;
    const rm = armor === 0 ? cloth : armor === 1 ? leather : metal;
    const hw = F ? 4.4 : 4.9;
    const path = smooth([-hw, 0, hw, 0, hw - 0.6, 11, 3.1, 23, -3.1, 23, -hw + 0.8, 11]);
    paint(sp, path, rm, [-6, 0, 12, 23]);
    if (armor === 1) texture(sp, path, rnd, '#000', 20, 1.1, 0.2);
    if (armor >= 2 && trim) { paint(sp, rrect(-5, 4, 10, 2, 1), trim, [-5, 4, 10, 2], { ink: 0.7, shade: 0.8, rim: 0.8 }); }
    if (armor >= 2) paint(sp, ellipse(0.5, 23.5, 4.2, 3.6), armor === 3 ? ramp('#2c2a3a') : metal, [-5, 19, 10, 9], { ink: 1.1 });
  }
  // ---- shin (origin knee) ----------------------------------------------------------------------------------
  {
    const sp = new Sprite(16, 30, 8, 3); P.shin = sp;
    const rm = armor >= 1 ? (armor === 1 ? leather : metal) : cloth;
    const path = smooth([-3.3, 0, 3.3, 0, 2.7, 12, 2.6, 24, -2.6, 24, -3, 12]);
    paint(sp, path, rm, [-4, 0, 8, 24]);
    // boot cuff
    paint(sp, rrect(-3.7, 14, 7.4, 9, 2), armor === 0 ? leather : ramp(mixHex(S.leather, '#000000', 0.2)), [-4, 14, 8, 9], { ink: 1 });
    if (trim) paint(sp, rrect(-3.9, 14, 7.8, 1.6, 0.8), trim, [-4, 14, 8, 2], { ink: 0.6, shade: 0.5, rim: 0.5 });
    if (armor >= 2) paint(sp, poly([-2.8, 1, 2.8, 1, 2.2, 13, -2.2, 13]), metal, [-3, 1, 6, 12], { ink: 0.9, shade: 1 });
  }
  // ---- foot (origin ankle) ---------------------------------------------------------------------------------
  {
    const sp = new Sprite(20, 14, 7, 6); P.foot = sp;
    paint(sp, smooth([-4, -2, 3, -3, 8.5, 0.2, 9.5, 3.2, -4, 4]), ramp(armor === 3 ? '#2a2230' : '#3b2a22'), [-4, -3, 14, 8], { ink: 1.2 });
    paint(sp, rrect(-4.2, 3.2, 14, 1.8, 0.8), ramp('#17121a'), [-4, 3, 14, 2], { ink: 0.5, shade: 0, rim: 0.3 });
  }
  // ---- torso (origin pelvis centre, shoulders at y = -29) --------------------------------------------------
  {
    const sp = new Sprite(40, 64, 20, 46); P.torso = sp;
    const sw = F ? 6.8 : 8.4, ww = F ? 4.2 : 5.6, hw = F ? 6 : 5.6;
    const body = smooth([-hw, 1, -ww - 0.5, -10, -sw + 0.5, -24, -3, -30, 3.5, -30.5, sw + (F ? 1 : 2), -22, ww + 1.5, -10, hw, 1]);
    // undergarment
    paint(sp, body, armor === 3 ? cloth : armor === 0 ? ramp(S.cloth) : cloth, [-10, -30, 20, 32]);
    // tabard / skirt / tassets hanging below the belt
    const drop = F ? 20 : 13;
    const skirt = smooth([-hw - 1, -2, hw + 2, -2, hw + (F ? 6 : 3), drop * 0.6, hw + (F ? 5 : 2), drop, -hw - (F ? 3 : 1), drop - 1, -hw - (F ? 4 : 2), drop * 0.5]);
    paint(sp, skirt, armor === 0 ? leather : tab, [-hw, -2, 14, drop + 2]);
    if (trim) paint(sp, rrect(-hw - 2, drop - 2.4, hw * 2 + 7, 2, 1), trim, [-hw, drop - 2, 14, 2], { ink: 0.6, shade: 0.4, rim: 0.4 });
    // chest armour
    if (armor === 0) {
      paint(sp, smooth([-sw + 2, -24, -3, -28, 4, -28, sw, -21, ww + 1, -9, -ww, -9]), ramp(mixHex(S.cloth, '#8a7a60', 0.25)), [-8, -28, 16, 19], { ink: 1 });
      sp.c.strokeStyle = rgba('#1b130e', 0.7); sp.c.lineWidth = 0.7; for (let i = 0; i < 5; i++) { sp.c.beginPath(); sp.c.moveTo(2, -26 + i * 3.4); sp.c.lineTo(5.2, -25 + i * 3.4); sp.c.moveTo(5.2, -26 + i * 3.4); sp.c.lineTo(2, -25 + i * 3.4); sp.c.stroke(); }
    } else {
      const ch = smooth([-sw + 1.5, -25, -3, -29.5, 4, -29.5, sw + 0.5, -22, ww + 1, -8, -ww + 0.5, -8]);
      paint(sp, ch, armor === 1 ? leather : metal, [-8, -30, 18, 22]);
      if (armor === 1) { texture(sp, ch, rnd, '#fff', 40, 0.9, 0.12); sp.c.strokeStyle = rgba('#000', 0.45); sp.c.lineWidth = 0.7; for (let i = 0; i < 4; i++) { sp.c.beginPath(); sp.c.arc(0.5, -27 + i * 5, 7, 0.3, 2.7); sp.c.stroke(); } }
      if (armor >= 2) {
        // central ridge, plate lines, collar
        sp.c.strokeStyle = rgba('#000', 0.5); sp.c.lineWidth = 0.8;
        sp.c.beginPath(); sp.c.moveTo(1.5, -28); sp.c.lineTo(2.8, -9); sp.c.stroke();
        for (let i = 0; i < 3; i++) { sp.c.beginPath(); sp.c.moveTo(-5, -22 + i * 5.5); sp.c.quadraticCurveTo(3, -20.5 + i * 5.5, sw + 0, -23 + i * 5.5); sp.c.stroke(); }
        if (trim) { sp.c.strokeStyle = trim.base; sp.c.lineWidth = 1.1; sp.c.beginPath(); sp.c.moveTo(-sw + 1.8, -24.6); sp.c.quadraticCurveTo(-2, -30, 4, -29.2); sp.c.quadraticCurveTo(sw, -26, sw + 0.3, -22); sp.c.stroke(); }
        if (S.glow && armor === 3) { glow(sp.c, 3, -19, 8, rgba(S.glow, 0.75), 0.9); sp.c.strokeStyle = S.glow; sp.c.lineWidth = 0.9; sp.c.beginPath(); sp.c.moveTo(3, -24); sp.c.lineTo(3, -14); sp.c.moveTo(-1, -19); sp.c.lineTo(7, -19); sp.c.stroke(); }
        if (S.glow && armor === 2) { sp.c.fillStyle = S.glow; sp.c.beginPath(); sp.c.arc(3, -19, 1.6, 0, TAU); sp.c.fill(); glow(sp.c, 3, -19, 6, rgba(S.glow, 0.6), 0.7); }
      }
    }
    // belt + buckle
    paint(sp, rrect(-hw - 0.4, -4, hw * 2 + 1.6, 4.2, 1), ramp(armor === 3 ? '#2b2432' : '#3b2a22'), [-7, -4, 14, 4], { ink: 1, shade: 0.8 });
    paint(sp, rrect(2.2, -4.4, 4, 5, 1), trim || metal, [2, -4, 4, 5], { ink: 0.8, shade: 0.5, rim: 0.6 });
    // neck scarf / gorget
    paint(sp, smooth([-3.5, -29, 4.5, -29.5, 5, -32.5, -3, -32.5]), armor >= 2 ? metal : tab, [-3, -33, 8, 4], { ink: 1, shade: 1 });
  }
  // ---- pauldron (origin shoulder) --------------------------------------------------------------------------
  {
    const sp = new Sprite(30, 26, 14, 12); P.pauldron = sp;
    if (armor === 0) {
      paint(sp, smooth([-6, -3, 2, -6, 8, -1, 6, 5, -4, 5]), tab, [-6, -6, 14, 11], { ink: 1.1 });
    } else if (armor === 1) {
      paint(sp, smooth([-8, -4, 2, -8, 10, -2, 9, 6, -6, 6]), leather, [-8, -8, 18, 14], { ink: 1.2 });
      sp.c.strokeStyle = rgba('#000', 0.45); sp.c.lineWidth = 0.7; sp.c.beginPath(); sp.c.arc(1, 5, 8, 3.4, 5.9); sp.c.stroke();
      paint(sp, ellipse(2, -1, 1.2, 1.2), metal, [1, -2, 2, 2], { ink: 0.5, shade: 0, rim: 0.3 });
    } else {
      const lame = (y, w, rm) => paint(sp, smooth([-w, y, 0, y - 4.5, w + 1, y, w - 1, y + 5, -w + 1, y + 5]), rm, [-w, y - 4, 2 * w, 9], { ink: 1.1, shade: 1.4 });
      lame(5, 8, metal); lame(1, 9, metal); lame(-3, 9.5, armor === 3 ? ramp('#3a3a4c') : metal);
      if (trim) { sp.c.strokeStyle = trim.base; sp.c.lineWidth = 1; sp.c.beginPath(); sp.c.moveTo(-8.5, -3); sp.c.quadraticCurveTo(0, -9, 10, -3); sp.c.stroke(); }
      if (armor === 3) { paint(sp, poly([-3, -7, 0, -15, 3, -7]), ramp('#2a2938'), [-3, -15, 6, 8], { ink: 1, shade: 0.8 }); glow(sp.c, 0, -9, 6, rgba('#b48cff', 0.6), 0.8); }
    }
  }
  // ---- upper arm / forearm+hand ---------------------------------------------------------------------------
  {
    const up = new Sprite(14, 22, 7, 4); P.upper = up;
    const rm = armor === 0 ? cloth : armor === 1 ? leather : cloth;
    paint(up, smooth([-3.1, 0, 3.1, 0, 2.5, 14, -2.5, 14]), rm, [-4, 0, 8, 14], { ink: 1.1 });
    if (armor >= 1) paint(up, rrect(-3.2, 6, 6.4, 3.2, 1.2), armor === 1 ? ramp('#3a3f4c') : metal, [-4, 6, 8, 4], { ink: 0.9, shade: 0.8 });
    const fo = new Sprite(14, 24, 7, 4); P.fore = fo;
    paint(fo, smooth([-2.6, 0, 2.6, 0, 2.7, 11, -2.4, 11]), cloth, [-3, 0, 6, 11], { ink: 1 });
    paint(fo, smooth([-3.1, 3, 3.2, 3, 2.8, 13, -2.7, 13]), armor === 0 ? leather : armor === 1 ? leather : metal, [-4, 3, 8, 10], { ink: 1.1, shade: 1 });
    if (trim) paint(fo, rrect(-3.3, 3, 6.6, 1.4, 0.7), trim, [-4, 3, 8, 2], { ink: 0.5, shade: 0.3, rim: 0.3 });
    paint(fo, ellipse(0.2, 15, 3, 2.9), ramp(armor === 0 ? '#4a3526' : '#2a2230'), [-3, 12, 7, 7], { ink: 1.1, shade: 0.8 });
  }
  // ---- head (origin neck base, facing +x) ------------------------------------------------------------------
  {
    const sp = new Sprite(44, 48, 18, 34); P.head = sp; const c = sp.c;
    const faceShape = F
      ? smooth([-5.5, -12, -3, -19, 3, -20, 6.4, -16, 7, -13, 8.6, -11.2, 7, -9.6, 7.2, -8, 5.6, -4.4, 2, -2.2, -2.6, -3])
      : smooth([-5.6, -12, -3, -19.5, 3, -20, 6.6, -16.5, 7.2, -13.5, 9.3, -11.4, 7.4, -9.8, 7.6, -7.6, 6.4, -3.6, 2.4, -1.6, -2.8, -3]);
    const helmed = armor >= 2;
    if (!helmed) {
      paint(sp, faceShape, skin, [-6, -20, 15, 18], { ink: 1.1, shade: 1.5 });
      // brow shadow, eye, mouth
      c.fillStyle = rgba('#2a1520', 0.55); c.beginPath(); c.moveTo(3.2, -14.4); c.lineTo(7.3, -14); c.lineTo(7, -13); c.lineTo(3.4, -13.3); c.fill();
      c.fillStyle = '#f4efe6'; c.beginPath(); c.ellipse(5.1, -12.3, 1.5, 1.1, 0, 0, TAU); c.fill();
      c.fillStyle = armor === 1 ? '#5d93b8' : '#3d5a4c'; c.beginPath(); c.arc(5.5, -12.3, 0.95, 0, TAU); c.fill();
      c.fillStyle = '#0a0810'; c.beginPath(); c.arc(5.7, -12.3, 0.5, 0, TAU); c.fill();
      c.strokeStyle = rgba('#5a2a2a', 0.8); c.lineWidth = 0.7; c.beginPath(); c.moveTo(5.2, -7.6); c.lineTo(7.2, -7.8); c.stroke();
      // hair
      const hairCap = smooth([-6.5, -11, -5, -19, 0, -22.5, 5, -20.5, 6, -17.6, 3, -17.2, -1, -15.5, -3, -10]);
      paint(sp, hairCap, hair, [-7, -23, 14, 14], { ink: 1.1, shade: 1.2 });
      if (!F) { c.strokeStyle = rgba('#000', 0.4); c.lineWidth = 0.6; c.beginPath(); c.moveTo(-3, -20); c.quadraticCurveTo(0, -17, 2, -20); c.stroke(); }
    }
    if (armor === 0) {
      // cloth hood framing the face
      paint(sp, smooth([-9, -4, -9.5, -16, -3, -24, 5.5, -23, 7.8, -17, 3.4, -18.5, -2.4, -16, -4.4, -8, -2.6, -2]), ramp(S.hood), [-10, -24, 18, 22], { ink: 1.2 });
    } else if (armor === 1) {
      // mail coif
      const coif = smooth([-9, -3, -10, -16, -3, -24, 5, -23.5, 7.6, -17, 3.6, -18, -2, -16, -4.5, -8, -3.4, -1]);
      paint(sp, coif, ramp(S.hood), [-10, -24, 18, 23], { ink: 1.2 });
      texture(sp, coif, rnd, '#fff', 60, 0.9, 0.16); texture(sp, coif, rnd, '#000', 60, 0.9, 0.2);
    } else {
      // closed helm with visor slit
      const helm = smooth([-7.8, -3, -9, -15, -3.5, -23.5, 4.5, -23.5, 8.4, -17, 9.6, -9.5, 8.2, -3.5, 2, -1.4]);
      paint(sp, helm, armor === 3 ? ramp('#3f3e52') : metal, [-9, -24, 19, 23], { ink: 1.3, shade: 2.2 });
      c.save(); helm(c); c.clip(); c.fillStyle = '#07060b'; c.fillRect(2.2, -13.6, 8, 2.8); c.restore();
      c.strokeStyle = INK; c.lineWidth = 0.8; c.beginPath(); c.moveTo(2, -13.8); c.lineTo(10, -13.8); c.moveTo(2, -10.8); c.lineTo(10, -10.8); c.stroke();
      c.strokeStyle = rgba('#000', 0.45); c.lineWidth = 0.7; c.beginPath(); c.moveTo(6.4, -10.4); c.lineTo(8.6, -4.5); c.stroke();
      const eye = S.glow || '#8fd8ff'; c.fillStyle = eye; c.fillRect(5, -13, 5, 1.2); glow(c, 7.5, -12.4, armor === 3 ? 9 : 6, rgba(eye, 0.85), armor === 3 ? 0.9 : 0.6);
      if (trim) { c.strokeStyle = trim.base; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-8.4, -9); c.quadraticCurveTo(0, -22, 8.8, -12.6); c.stroke(); }
      if (armor === 2) paint(sp, smooth([-3, -23, -9, -30, -14, -25, -9, -21]), ramp('#8a2d4a'), [-14, -30, 12, 9], { ink: 1, shade: 1 }); // plume
      if (armor === 3) { // horns
        paint(sp, smooth([-2, -23, -4, -30, -2, -36, 1.5, -30, 2.6, -23.5]), ramp('#2a2634'), [-4, -36, 7, 14], { ink: 1.1, shade: 1.4 });
        paint(sp, smooth([4.5, -22.5, 7, -28, 12, -32, 10, -26, 8.4, -21.6]), ramp('#2a2634'), [4, -32, 9, 11], { ink: 1.1, shade: 1.4 });
      }
    }
  }
  // ---- weapon (origin grip, blade along +x) ---------------------------------------------------------------
  {
    const L = W.len, sp = new Sprite(L + 26, 30, 13, 15); P.weapon = sp; const c = sp.c;
    // grip + pommel
    paint(sp, rrect(-8, -1.6, 12.5, 3.2, 1.2), ramp('#3a2c26'), [-8, -2, 12, 4], { ink: 1, shade: 0.8 });
    c.strokeStyle = rgba('#000', 0.5); c.lineWidth = 0.6; for (let x = -6.5; x < 4; x += 2.2) { c.beginPath(); c.moveTo(x, -1.6); c.lineTo(x + 1, 1.6); c.stroke(); }
    paint(sp, ellipse(-9.4, 0, 2.6, 2.6), ramp(W.guard), [-12, -3, 5, 6], { ink: 1, shade: 0.8 });
    // crossguard
    const guard = smooth([3.6, -7, 6.2, -6, 6.4, 6, 3.6, 7, 2.6, 0]);
    paint(sp, guard, ramp(W.guard), [2, -7, 5, 14], { ink: 1.1, shade: 1 });
    // blade
    const bl = W.name === 'Gravewhisper'
      ? poly([6.4, -3.4, L - 12, -3.8, L - 2, -1, L + 3, 0.6, L - 6, 3.4, 6.4, 3.4])
      : poly([6.4, -3.4, L - 10, -3, L + 4, 0.3, L - 10, 3.2, 6.4, 3.4]);
    paint(sp, bl, ramp(W.steel), [6, -4, L, 8], { ink: 1.2, shade: 1.2, rim: 1.2 });
    c.strokeStyle = rgba('#000', 0.38); c.lineWidth = 0.8; c.beginPath(); c.moveTo(9, 0.2); c.lineTo(L - 6, 0.2); c.stroke();
    c.strokeStyle = rgba('#fff', 0.55); c.lineWidth = 0.6; c.beginPath(); c.moveTo(9, -1.1); c.lineTo(L - 8, -1.1); c.stroke();
    if (W.rust) texture(sp, bl, rnd, '#8b4a2a', 40, 1.6, 0.55);
    if (W.edge) { c.save(); bl(c); c.clip(); c.strokeStyle = W.edge; c.globalAlpha = 0.85; c.lineWidth = 1.3; c.beginPath(); c.moveTo(7, 3); c.lineTo(L + 3, 0.5); c.stroke(); c.restore(); glow(c, L * 0.6, 0, 16, rgba(W.edge, 0.38), 0.7); }
    if (W.rune) { c.fillStyle = W.rune; for (let i = 0; i < 4; i++) c.fillRect(14 + i * (L - 26) / 3, -0.7 + (i % 2) * 0.1, 3.4, 1.4); glow(c, L / 2, 0, L / 2 + 6, rgba(W.rune, 0.18), 0.8); }
  }
  // ---- healing flask --------------------------------------------------------------------------------------
  {
    const sp = new Sprite(14, 18, 7, 12); P.flask = sp; const c = sp.c;
    paint(sp, rrect(-3.4, -8, 6.8, 9, 3), ramp('#6fe7a0'), [-4, -8, 8, 9], { ink: 1, shade: 0.8 });
    paint(sp, rrect(-1.6, -11, 3.2, 3.6, 1), ramp('#5a4030'), [-2, -11, 4, 4], { ink: 0.9, shade: 0.5 });
    glow(c, 0, -3, 9, 'rgba(154,255,176,0.8)', 0.7);
  }
  return P;
}

export function heroSprites(appearance = 'male', armor = 0, weapon = 0) {
  const key = `${appearance}|${armor}|${weapon}`;
  let p = cache.get(key);
  if (!p) { p = bakeSet(appearance, armor, weapon); cache.set(key, p); }
  return p;
}

const HERO_SCALE = 1.08; // drawn figure is larger than the 84 px hitbox, like most action games

/**
 * Draw the hero at the current transform origin (feet, facing +x; the caller mirrors for facing left).
 * `h` is the Hero from the simulation; `opts.appearance` selects body type.
 */
export function drawHeroFigure(ctx, h, time, opts = {}) {
  const sex = opts.appearance || 'male';
  const armor = Math.min(3, Math.max(0, h.armorLevel | 0)), weapon = Math.min(3, Math.max(0, h.weaponLevel | 0));
  const S = SETS[armor], SP = heroSprites(sex, armor, weapon);
  const P = heroPose(h);
  const flash = h.invulnT > 0 && h.state !== 'dodge' && Math.floor(time * 24) % 2 === 0;

  ctx.save();
  ctx.scale(HERO_SCALE, HERO_SCALE);
  if (flash) ctx.globalAlpha = 0.55;
  if (P.dead) { const k = Math.min(1, h.deathT * 2.2); ctx.rotate(-k * Math.PI * 0.47); ctx.translate(k * 4, 0); }
  if (P.spin) { ctx.translate(0, -26); ctx.rotate(P.spin); ctx.scale(1, P.squash); ctx.translate(0, 26); }

  const hip = { x: P.hipX, y: P.hipY };
  const sh = shoulderOf(P);
  const at = (x, y, a, fn) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); fn(); ctx.restore(); };
  const limb = (sx, sy, tx, ty, a, b, up, lo, bend) => {
    const j = ik(sx, sy, tx, ty, a, b, bend);
    const a1 = Math.atan2(j.y - sy, j.x - sx) - Math.PI / 2, a2 = Math.atan2(j.ey - j.y, j.ex - j.x) - Math.PI / 2;
    at(sx, sy, a1, () => up.draw(ctx)); at(j.x, j.y, a2, () => lo.draw(ctx));
    return { j, a2 };
  };
  const leg = (f) => {
    const r = limb(hip.x + 1, hip.y, f.x, f.y - 4.5, RIG.thigh, RIG.shin, SP.thigh, SP.shin, 1);
    const air = h.state === 'jump' || h.state === 'fall' || h.state === 'dodge';
    at(r.j.ex, r.j.ey, Math.max(-0.7, Math.min(0.7, -(r.a2) * 0.55)) + (air ? 0.35 : 0), () => SP.foot.draw(ctx));
  };

  // cape and hair streams (drawn first, behind the body)
  drawCape(ctx, P, sh, S, armor, h, time);
  const sw = h.state === 'dodge' ? 0 : 1;

  // back arm
  const armTarget = (front) => {
    if (P.sp || P.twoHand) {
      const a = P.weaponAng, r = P.sp && P.sp.swinging ? 23 : 17;
      const hx = sh.x + Math.cos(a) * r * 0.62 + 3, hy = sh.y + 4 + Math.sin(a) * r * 0.62;
      return front ? { x: hx, y: hy } : { x: hx - Math.cos(a) * 8 + 1, y: hy - Math.sin(a) * 8 + 1 };
    }
    if (P.flask) return front ? { x: sh.x + 11, y: sh.y - 14 } : { x: sh.x + 2, y: sh.y + 16 };
    if (front) { const a = P.weaponAng; return { x: sh.x + Math.cos(a) * 12 + 3, y: sh.y + 4 + Math.sin(a) * 11 }; }
    const a = P.handFree ? P.handFree.ang : 1.7;
    return { x: sh.x - 1 + Math.cos(a) * 20, y: sh.y + Math.sin(a) * 20 };
  };
  const tb = armTarget(false);
  ctx.save(); ctx.filter = 'none'; const rb = limb(sh.x - 1, sh.y + 1, tb.x, tb.y, RIG.upper, RIG.fore, SP.upper, SP.fore, -1); ctx.restore();

  leg(P.footB);
  at(hip.x, hip.y, P.torsoRot, () => SP.torso.draw(ctx));
  leg(P.footF);

  // head
  at(sh.x + 1, sh.y - 2, P.headRot, () => { ctx.scale(1.16, 1.16); SP.head.draw(ctx); });
  if (sex === 'female' && armor < 2) drawPonytail(ctx, P, sh, h, S);

  // front arm + weapon
  const tf = armTarget(true);
  const rf = limb(sh.x + 1, sh.y + 1, tf.x, tf.y, RIG.upper, RIG.fore, SP.upper, SP.fore, -1);
  if (P.flask) { at(rf.j.ex, rf.j.ey, -0.4, () => SP.flask.draw(ctx)); }
  else at(rf.j.ex, rf.j.ey, P.weaponAng, () => SP.weapon.draw(ctx));
  at(sh.x + 1, sh.y + 1, P.torsoRot * 0.5, () => SP.pauldron.draw(ctx));
  ctx.restore();
  return P;
}

function drawCape(ctx, P, sh, S, armor, h, time) {
  const wind = P.capeWind, flap = P.capeFlap, st = h.state;
  const c1 = ramp(S.cape), len = armor === 0 ? 40 : armor === 3 ? 50 : 46;
  const lift = st === 'fall' ? -10 : st === 'jump' ? 6 : 0;
  const sx = sh.x - 4, sy = sh.y - 1;
  const tipX = sx - 10 - wind * 26 + flap * 2.2 - (P.sp ? 6 : 0), tipY = sy + len + lift - Math.abs(wind) * 6;
  const midX = sx - 8 - wind * 14 + flap * 1.4, midY = sy + len * 0.5;
  ctx.save();
  ctx.fillStyle = c1.dk; ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(sx + 2, sy - 2); ctx.quadraticCurveTo(midX - 6, midY, tipX - 3, tipY);
  // tattered hem
  const n = 5; for (let i = 1; i <= n; i++) { const t = i / n; ctx.lineTo(tipX - 3 + (tipX + 12 - (tipX - 3)) * t, tipY - (i % 2 ? 0 : 6) + Math.sin(time * 5 + i) * 1.2); }
  ctx.quadraticCurveTo(midX + 6, midY - 2, sx + 8, sy + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = c1.base; ctx.globalAlpha *= 0.9;
  ctx.beginPath(); ctx.moveTo(sx + 2, sy - 1); ctx.quadraticCurveTo(midX - 3, midY, tipX + 1, tipY - 5); ctx.quadraticCurveTo(midX + 5, midY - 4, sx + 6, sy + 3); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 0.8; ctx.strokeStyle = c1.lt; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(sx + 1, sy); ctx.quadraticCurveTo(midX - 5, midY - 2, tipX - 2, tipY - 6); ctx.stroke();
  if (S.trim) { ctx.globalAlpha = 0.9; ctx.strokeStyle = S.trim; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tipX - 3, tipY - 1); for (let i = 1; i <= n; i++) { const t = i / n; ctx.lineTo(tipX - 3 + (15) * t, tipY - (i % 2 ? 0 : 6)); } ctx.stroke(); }
  ctx.restore();
}

function drawPonytail(ctx, P, sh, h, S) {
  const wind = P.capeWind, hx = sh.x - 4, hy = sh.y - 14, hr = ramp(S.hair);
  const ex = hx - 12 - wind * 20 + P.capeFlap * 2, ey = hy + 14 + Math.abs(wind) * -4 + Math.sin(h.anim * 6) * 1.5;
  ctx.save(); ctx.fillStyle = hr.base; ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(hx + 2, hy - 3); ctx.quadraticCurveTo(hx - 12, hy - 2, ex, ey); ctx.quadraticCurveTo(hx - 4, hy + 8, hx + 3, hy + 3); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = hr.lt; ctx.globalAlpha = 0.7; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(hx, hy - 1); ctx.quadraticCurveTo(hx - 8, hy + 1, ex + 2, ey - 2); ctx.stroke();
  ctx.restore();
}

/** Where the blade tip and base are in hero-local, unmirrored world-ish space (for weapon trails). Uses the same pose. */
export function bladeSegment(h) {
  const P = heroPose(h); const sh = shoulderOf(P);
  const a = P.weaponAng, r = P.sp && P.sp.swinging ? 23 : 17;
  const hx = sh.x + Math.cos(a) * r * 0.62 + 3, hy = sh.y + 4 + Math.sin(a) * r * 0.62;
  const L = BLADES[Math.min(3, Math.max(0, h.weaponLevel | 0))].len;
  return { x0: hx * HERO_SCALE, y0: hy * HERO_SCALE, x1: (hx + Math.cos(a) * L) * HERO_SCALE, y1: (hy + Math.sin(a) * L) * HERO_SCALE, angle: a, len: L * HERO_SCALE, sp: P.sp };
}
