// Character art. Every figure is drawn from articulated parts (limbs, armour plates, cloth, glow) driven by the
// real gameplay state, so animation always matches hitboxes and timing. Origin = feet, facing right; the caller
// mirrors for facing left. This is procedural vector art, not hand-painted sprite sheets.

import { ATTACKS } from '../combat/combat.js';

const TAU = Math.PI * 2;
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function limb(ctx, x1, y1, x2, y2, w, color) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

/** Two-bone IK: returns the middle joint for a limb from (x1,y1) to (x2,y2) with segment lengths a, b. */
function ik(x1, y1, x2, y2, a, b, bend = 1) {
  let dx = x2 - x1, dy = y2 - y1;
  let d = Math.hypot(dx, dy);
  const max = a + b - 0.01;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  const base = Math.atan2(dy, dx);
  const cos = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d || 1)));
  const ang = base + bend * Math.acos(cos);
  return { x: x1 + Math.cos(ang) * a, y: y1 + Math.sin(ang) * a, ex: x1 + dx, ey: y1 + dy };
}

function glowDot(ctx, x, y, r, color, a = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = a; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------------------------------------------------------
// Sword angle keyframes per attack, in radians (0 = forward, negative = up, positive = down), over normalised phases.
const SWING = {
  atk1: { from: -2.35, to: 0.75, raise: -2.7 },
  atk2: { from: 1.1, to: -1.55, raise: 1.5 },
  atk3: { from: -3.0, to: 1.35, raise: -3.3 },
  heavy: { from: -3.35, to: 1.45, raise: -3.5 },
  air: { from: -2.2, to: 1.2, raise: -2.5 },
};

/** Where is the sword in an attack? Returns {angle, p (0..1 swing progress), trail}. */
export function swordPose(h) {
  const name = h.atkName, a = h.atk, k = SWING[name];
  if (!a || !k) return null;
  const t = h.stateT, w = a.windup, ac = a.active, r = a.recover;
  if (t < w) return { angle: lerp(k.from, k.raise, ease(t / w)) , p: 0, swinging: false, name };
  if (t < w + ac) { const p = (t - w) / ac; return { angle: lerp(k.raise, k.to, 1 - (1 - p) * (1 - p)), p, swinging: true, name }; }
  const p = clamp01((t - w - ac) / r);
  return { angle: lerp(k.to, 0.5, ease(p)), p: 1, swinging: false, name };
}

// ------------------------------------------------------------------------------------------------------------------
export function drawHero(ctx, h, time, opts = {}) {
  const { quality = 'high' } = opts;
  const st = h.state;
  const flash = h.invulnT > 0 && st !== 'dodge' && Math.floor(time * 24) % 2 === 0;
  const run = st === 'run' ? Math.sin(h.anim * 15) : 0;
  const bob = st === 'idle' ? Math.sin(h.anim * 2.4) * 1.5 : st === 'run' ? Math.abs(Math.sin(h.anim * 15)) * -3 : 0;
  const sp = swordPose(h);

  ctx.save();
  if (flash) ctx.globalAlpha = 0.5;
  if (st === 'dead') { ctx.rotate(-Math.min(1, h.deathT * 2.2) * Math.PI / 2 * 0.95); ctx.translate(0, 4); }
  if (st === 'dodge') {
    const pr = clamp01(h.stateT / 0.3);
    ctx.translate(0, -34); ctx.rotate(pr * TAU); ctx.scale(1, 0.75); ctx.translate(0, 34);
  }
  const lean = st === 'run' ? 0.12 : st === 'hurt' ? -0.25 : st === 'block' ? -0.05 : sp && sp.swinging ? 0.12 : 0;
  ctx.translate(0, bob); ctx.translate(0, -2); ctx.rotate(lean);

  const C = { cloak: '#2a1f3a', cloakHi: '#44335c', steel: '#8c93a3', steelDk: '#515a6b', trim: '#c9a557', skin: '#d8b7a0', cloth: '#1d1a26', blade: '#dfe8f5' };
  const hipY = -41, shY = -66;

  // Cloak (behind): flowing tail reacts to velocity.
  const wind = Math.max(-1, Math.min(1, -h.vx / 300));
  const flap = Math.sin(h.anim * 7) * 3 + (st === 'run' ? Math.sin(h.anim * 15) * 4 : 0);
  ctx.fillStyle = C.cloak;
  ctx.beginPath();
  ctx.moveTo(-3, shY - 2);
  ctx.quadraticCurveTo(-18 - wind * 22, shY + 14, -20 - wind * 34 + flap, -8 + (st === 'fall' ? -10 : 0));
  ctx.lineTo(-6 - wind * 10, -18);
  ctx.quadraticCurveTo(0, shY + 10, 6, shY - 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.cloakHi; ctx.globalAlpha *= 0.5;
  ctx.beginPath(); ctx.moveTo(-3, shY); ctx.quadraticCurveTo(-12 - wind * 16, shY + 18, -12 - wind * 24 + flap * 0.6, -16); ctx.lineTo(-4, -20); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = flash ? 0.5 : 1;

  // Legs with IK
  let fx1, fy1, fx2, fy2;
  if (st === 'run') { fx1 = run * 20; fy1 = Math.max(-10, -Math.cos(h.anim * 15) * 9) ; fx2 = -run * 20; fy2 = Math.max(-10, Math.cos(h.anim * 15) * 9); }
  else if (st === 'jump' || st === 'fall') { fx1 = 10; fy1 = -14; fx2 = -6; fy2 = -6; }
  else if (st === 'dodge') { fx1 = 12; fy1 = -10; fx2 = -10; fy2 = -10; }
  else if (st === 'block') { fx1 = 12; fy1 = 0; fx2 = -10; fy2 = 0; }
  else if (sp) { fx1 = 14; fy1 = 0; fx2 = -12; fy2 = 0; }
  else { fx1 = 7; fy1 = 0; fx2 = -6; fy2 = 0; }
  for (const [fx, fy, col] of [[fx2, fy2, C.steelDk], [fx1, fy1, C.steel]]) {
    const j = ik(0, hipY, fx, fy, 22, 21, 1);
    limb(ctx, 0, hipY, j.x, j.y, 10, C.cloth);
    limb(ctx, j.x, j.y, j.ex, j.ey, 9, col);
    ctx.fillStyle = C.steelDk; ctx.beginPath(); ctx.ellipse(j.ex + 4, j.ey - 1, 8, 4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(j.x, j.y, 5, 0, TAU); ctx.fill();
  }

  // Torso: armour with gold trim and belt
  ctx.fillStyle = C.cloth; ctx.beginPath(); ctx.roundRect(-9, shY, 18, 28, 4); ctx.fill();
  ctx.fillStyle = C.steel; ctx.beginPath(); ctx.moveTo(-10, shY - 1); ctx.lineTo(10, shY - 1); ctx.lineTo(8, shY + 22); ctx.lineTo(-8, shY + 22); ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.steelDk; ctx.fillRect(-9, shY + 8, 18, 3);
  ctx.fillStyle = C.trim; ctx.fillRect(-9, shY + 20, 18, 3); ctx.fillRect(-1.5, shY + 1, 3, 20);
  // Pauldron
  ctx.fillStyle = C.steel; ctx.beginPath(); ctx.ellipse(2, shY + 2, 9, 7, -0.2, 0, TAU); ctx.fill();
  ctx.strokeStyle = C.trim; ctx.lineWidth = 1.4; ctx.stroke();

  // Head: hooded helm with glowing eye slit
  const headY = shY - 12 + (st === 'heal' ? 3 : 0);
  ctx.fillStyle = C.cloak; ctx.beginPath(); ctx.moveTo(-9, headY + 8); ctx.quadraticCurveTo(-12, headY - 10, 2, headY - 13); ctx.quadraticCurveTo(14, headY - 8, 10, headY + 8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#121019'; ctx.beginPath(); ctx.ellipse(4, headY + 1, 6, 7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7fe8ff'; ctx.fillRect(4, headY - 1, 6, 2);
  glowDot(ctx, 8, headY, 8, 'rgba(127,232,255,0.9)', 0.55);

  // Sword arm + sword
  let ang, handX, handY;
  if (sp) { ang = sp.angle; }
  else if (st === 'block') ang = -1.25;
  else if (st === 'run') ang = 0.55 + run * 0.15;
  else if (st === 'jump' || st === 'fall') ang = -0.4;
  else if (st === 'dodge') ang = 0.3;
  else if (st === 'hurt') ang = 1.1;
  else if (st === 'heal') ang = 1.2;
  else ang = 0.6 + Math.sin(h.anim * 2.4) * 0.05;
  const reach = st === 'block' ? 16 : sp && sp.swinging ? 24 : 18;
  handX = 4 + Math.cos(ang) * reach * 0.55;
  handY = shY + 6 + Math.sin(ang) * reach * 0.55;
  if (st === 'block') { handX = 14; handY = shY + 10; }
  const arm = ik(2, shY + 4, handX, handY, 15, 14, -1);
  limb(ctx, 2, shY + 4, arm.x, arm.y, 8, C.steelDk);
  limb(ctx, arm.x, arm.y, arm.ex, arm.ey, 7, C.steel);
  ctx.fillStyle = C.skin; ctx.beginPath(); ctx.arc(arm.ex, arm.ey, 4, 0, TAU); ctx.fill();

  // Blade: Rustbrand, upgraded levels glow stronger
  ctx.save();
  ctx.translate(arm.ex, arm.ey); ctx.rotate(ang);
  const L = 56 + h.weaponLevel * 4;
  ctx.fillStyle = '#3a2f26'; ctx.fillRect(-9, -2.2, 12, 4.4);
  ctx.fillStyle = C.trim; ctx.fillRect(2, -7, 4, 14); ctx.beginPath(); ctx.arc(-9, 0, 3, 0, TAU); ctx.fill();
  const bg = ctx.createLinearGradient(6, 0, 6 + L, 0);
  bg.addColorStop(0, '#9aa5b8'); bg.addColorStop(0.5, C.blade); bg.addColorStop(1, '#ffffff');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.moveTo(6, -3.6); ctx.lineTo(6 + L - 8, -3.2); ctx.lineTo(6 + L, 0); ctx.lineTo(6 + L - 8, 3.2); ctx.lineTo(6, 3.6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(80,100,130,0.8)'; ctx.fillRect(8, -0.5, L - 16, 1);
  if (h.weaponLevel > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(120,200,255,${0.15 + 0.1 * h.weaponLevel})`; ctx.fillRect(8, -2, L - 10, 4); ctx.globalCompositeOperation = 'source-over'; }
  ctx.restore();

  // Healing flask glow
  if (st === 'heal') glowDot(ctx, 12, headY + 8, 20, 'rgba(154,255,176,0.9)', 0.4 + 0.3 * Math.sin(h.anim * 12));
  ctx.restore();
}

/** Crescent slash trail drawn in hero-local space (feet origin, facing right) while the blade is active. */
export function drawSwordTrail(ctx, h) {
  const sp = swordPose(h);
  if (!sp || !sp.swinging) return;
  const k = SWING[sp.name];
  const L = 62 + h.weaponLevel * 4;
  const cx = 6, cy = -58;
  const a1 = k.raise, a2 = sp.angle;
  const heavy = sp.name === 'heavy' || sp.name === 'atk3';
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const grad = ctx.createRadialGradient(cx, cy, L * 0.3, cx, cy, L + 14);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.7, heavy ? 'rgba(255,190,120,0.65)' : 'rgba(170,220,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, L + 12, a1, a2, a2 < a1);
  ctx.arc(cx, cy, L * 0.45, a2, a1, a2 >= a1);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------------------------------------------------------
export function drawThrall(ctx, e, time) {
  const st = e.state;
  const flash = e.flash > 0;
  const walk = Math.abs(e.vx) > 8 ? Math.sin(e.anim * 9) : 0;
  const wu = st === 'windup' ? Math.min(1, e.stateT / 0.6) : 0;
  const sw = st === 'swing' ? Math.min(1, e.stateT / 0.14) : 0;
  const stag = st === 'stagger' ? 1 : 0;
  ctx.save();
  if (e.dead) { ctx.rotate(Math.min(1, e.deathT * 3) * -1.35 * 0.9); ctx.globalAlpha = Math.max(0, 1 - e.deathT / 2.4); }
  const lean = 0.28 + walk * 0.04 + wu * -0.2 + sw * 0.4 - stag * 0.4;
  ctx.translate(0, -2); ctx.rotate(lean);
  const col = flash ? '#fff' : '#5b5a4c', dk = flash ? '#fff' : '#33322b', rag = flash ? '#fff' : '#4a3c34';
  // Legs
  for (const s of [-1, 1]) {
    const j = ik(0, -34, s * 5 + walk * s * 9, Math.max(-6, -walk * s * 4), 18, 17, 1);
    limb(ctx, 0, -34, j.x, j.y, 8, dk); limb(ctx, j.x, j.y, j.ex, j.ey, 7, col);
  }
  // Hunched torso with ribs and rags
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-10, -34); ctx.quadraticCurveTo(-14, -60, -4, -70); ctx.lineTo(10, -66); ctx.lineTo(8, -34); ctx.closePath(); ctx.fill();
  if (!flash) { ctx.strokeStyle = '#8a8670'; ctx.lineWidth = 1.2; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-3, -62 + i * 7); ctx.quadraticCurveTo(4, -60 + i * 7, 8, -62 + i * 7); ctx.stroke(); } }
  ctx.fillStyle = rag; ctx.beginPath(); ctx.moveTo(-10, -38); ctx.lineTo(10, -38); ctx.lineTo(13 + walk * 3, -14); ctx.lineTo(4, -20); ctx.lineTo(-4, -12); ctx.lineTo(-12, -22); ctx.closePath(); ctx.fill();
  // Head with rusted helm and glowing eyes
  ctx.fillStyle = flash ? '#fff' : '#6d6455'; ctx.beginPath(); ctx.arc(8, -76, 10, Math.PI, 0); ctx.lineTo(18, -70); ctx.lineTo(0, -70); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#15130f'; ctx.fillRect(4, -76, 13, 6);
  if (!flash) { glowDot(ctx, 12, -73, 9, 'rgba(255,90,60,0.9)', 0.6); ctx.fillStyle = '#ff6a3a'; ctx.fillRect(10, -74, 3, 2); ctx.fillRect(15, -74, 2, 2); }
  // Arms and cleaver
  const ang = st === 'windup' ? -2.6 + wu * -0.5 : st === 'swing' ? lerp(-3.0, 0.9, sw) : st === 'stagger' ? -0.5 : 0.7;
  const hx = 12 + Math.cos(ang) * 6, hy = -58 + Math.sin(ang) * 6;
  limb(ctx, 4, -62, hx - 2, hy + 4, 7, dk);
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang);
  ctx.fillStyle = '#4a3a2a'; ctx.fillRect(-6, -2, 16, 4);
  ctx.fillStyle = flash ? '#fff' : '#9b8f7f'; ctx.beginPath(); ctx.moveTo(10, -4); ctx.lineTo(44, -9); ctx.lineTo(52, 8); ctx.lineTo(10, 5); ctx.closePath(); ctx.fill();
  if (!flash) { ctx.fillStyle = '#6b3a2a'; ctx.fillRect(24, -3, 12, 4); }
  ctx.restore();
  // Telegraph glow before the chop
  if (st === 'windup' && wu > 0.35) glowDot(ctx, 22, -90, 28, 'rgba(255,70,40,0.9)', (wu - 0.35) * 0.9);
  ctx.restore();
}

export function drawCaster(ctx, e, time) {
  const flash = e.flash > 0;
  ctx.save();
  ctx.globalAlpha = e.dead ? Math.max(0, 1 - e.deathT / 1.2) : e.alpha;
  const charge = e.state === 'windup' ? Math.min(1, e.stateT / 0.9) : 0;
  const sway = Math.sin(e.anim * 3) * 3;
  // Spectral tail
  const g = ctx.createLinearGradient(0, -60, 0, 8);
  g.addColorStop(0, flash ? '#fff' : '#4b2a72'); g.addColorStop(1, 'rgba(40,20,70,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(-18, -50);
  for (let i = 0; i <= 6; i++) { const t = i / 6; ctx.lineTo(-18 + t * 36 + Math.sin(e.anim * 5 + i) * 3, -4 - Math.sin(e.anim * 4 + i * 1.7) * 7 + (i % 2) * 8); }
  ctx.lineTo(18, -50); ctx.quadraticCurveTo(0, -74, -18, -50); ctx.closePath(); ctx.fill();
  // Robe body
  ctx.fillStyle = flash ? '#fff' : '#2c1745'; ctx.beginPath(); ctx.moveTo(-16, -48); ctx.quadraticCurveTo(0, -70 + sway * 0.3, 16, -48); ctx.lineTo(12, -18 + sway); ctx.lineTo(-12, -18 - sway); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(190,140,255,0.5)'; ctx.lineWidth = 1.3; ctx.stroke();
  // Hood and face void
  ctx.fillStyle = flash ? '#fff' : '#1b0f2d'; ctx.beginPath(); ctx.arc(2, -58, 11, 0, TAU); ctx.fill();
  ctx.fillStyle = '#05030a'; ctx.beginPath(); ctx.ellipse(6, -57, 6, 7, 0, 0, TAU); ctx.fill();
  glowDot(ctx, 8, -58, 12, 'rgba(210,120,255,1)', 0.9); ctx.fillStyle = '#f2c7ff'; ctx.fillRect(7, -59, 3, 2); ctx.fillRect(12, -59, 2, 2);
  // Hands raised, charging orb
  const hx = 18, hy = -40 - charge * 12;
  limb(ctx, 8, -44, hx, hy, 5, flash ? '#fff' : '#3a2158');
  if (charge > 0) {
    const r = 6 + charge * 14;
    glowDot(ctx, hx + 6, hy - 10, r * 2.2, 'rgba(200,110,255,0.95)', 0.5 + charge * 0.5);
    ctx.fillStyle = '#f1d8ff'; ctx.beginPath(); ctx.arc(hx + 6, hy - 10, r * 0.45, 0, TAU); ctx.fill();
    // Warning ring so the incoming shot is readable
    ctx.strokeStyle = `rgba(255,120,255,${charge * 0.8})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hx + 6, hy - 10, r * 1.5, 0, TAU); ctx.stroke();
  }
  ctx.restore();
}

export function drawBulwark(ctx, e, time) {
  const st = e.state, flash = e.flash > 0;
  const walk = Math.abs(e.vx) > 8 ? Math.sin(e.anim * 6) : 0;
  const slamP = st === 'slamWindup' ? Math.min(1, e.stateT / 0.85) : st === 'slam' ? 1 : 0;
  const bashP = st === 'bashWindup' ? Math.min(1, e.stateT / 0.38) : st === 'bash' ? 1.4 : 0;
  ctx.save();
  if (e.dead) { ctx.rotate(Math.min(1, e.deathT * 2.5) * -1.2); ctx.globalAlpha = Math.max(0, 1 - e.deathT / 2.6); }
  const steel = flash ? '#fff' : '#6a7384', dk = flash ? '#fff' : '#3d4352', trim = flash ? '#fff' : '#b08d4a';
  ctx.translate(0, -2 + Math.abs(walk) * -2); ctx.rotate(st === 'stagger' ? -0.3 : slamP * 0.2);
  for (const s of [-1, 1]) {
    const j = ik(0, -44, s * 8 + walk * s * 10, Math.max(-5, -walk * s * 4), 24, 22, 1);
    limb(ctx, 0, -44, j.x, j.y, 13, dk); limb(ctx, j.x, j.y, j.ex, j.ey, 12, steel);
    ctx.fillStyle = dk; ctx.beginPath(); ctx.ellipse(j.ex + 5, j.ey, 11, 5, 0, 0, TAU); ctx.fill();
  }
  // Breastplate
  ctx.fillStyle = steel; ctx.beginPath(); ctx.moveTo(-20, -44); ctx.lineTo(-24, -86); ctx.lineTo(22, -88); ctx.lineTo(18, -44); ctx.closePath(); ctx.fill();
  ctx.fillStyle = dk; ctx.fillRect(-20, -62, 38, 4); ctx.fillStyle = trim; ctx.fillRect(-20, -46, 38, 4);
  ctx.beginPath(); ctx.arc(-2, -76, 5, 0, TAU); ctx.fill();
  // Pauldrons
  ctx.fillStyle = steel; ctx.beginPath(); ctx.ellipse(-16, -84, 13, 10, -0.3, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.ellipse(18, -84, 13, 10, 0.3, 0, TAU); ctx.fill();
  ctx.strokeStyle = trim; ctx.lineWidth = 2; ctx.stroke();
  // Great helm with crest
  ctx.fillStyle = steel; ctx.beginPath(); ctx.roundRect(-9, -112, 26, 28, 7); ctx.fill();
  ctx.fillStyle = trim; ctx.beginPath(); ctx.moveTo(-4, -112); ctx.lineTo(4, -128); ctx.lineTo(12, -112); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0c0b10'; ctx.fillRect(3, -102, 14, 4);
  if (!flash) { glowDot(ctx, 12, -100, 10, 'rgba(255,170,60,0.9)', 0.5); }
  // Slam hammer (right side) / bash (left hand)
  const hAng = st === 'slamWindup' ? lerp(-0.4, -2.7, ease(slamP)) : st === 'slam' ? Math.min(1.3, 0.4 + e.stateT * 9) : st === 'slamRecover' ? 1.3 : 0.2 + walk * 0.1;
  ctx.save(); ctx.translate(22, -80); ctx.rotate(hAng);
  ctx.fillStyle = '#4a3a2a'; ctx.fillRect(0, -3, 60, 6);
  ctx.fillStyle = steel; ctx.fillRect(52, -16, 24, 32); ctx.fillStyle = dk; ctx.fillRect(52, -16, 24, 6);
  ctx.restore();
  // Tower shield on the facing side: drops when slamming or staggered
  const shieldDown = e.shieldUp ? 0 : 1;
  ctx.save(); ctx.translate(30 + bashP * 12, -62 + shieldDown * 20);
  ctx.fillStyle = flash ? '#fff' : '#51596b'; ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(18, -34); ctx.lineTo(16, 34); ctx.lineTo(0, 46); ctx.lineTo(-10, 30); ctx.lineTo(-10, -34); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = trim; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = trim; ctx.beginPath(); ctx.arc(4, 0, 6, 0, TAU); ctx.fill();
  ctx.restore();
  // Slam telegraph
  if (st === 'slamWindup' && slamP > 0.3) glowDot(ctx, 40, -100, 40, 'rgba(255,120,50,0.9)', (slamP - 0.3) * 0.9);
  ctx.restore();
}

export function drawWarden(ctx, e, time) {
  const st = e.state, enraged = e.phase === 2, flash = e.flash > 0;
  const stride = Math.abs(e.vx) > 10 ? Math.sin(e.anim * 5) : 0;
  const wind = (n, t) => (st === n ? Math.min(1, e.stateT / t) : 0);
  const slam = wind('slamWindup', 0.85), sweep = wind('sweepWindup', 0.62), thrust = wind('thrustWindup', 0.5);
  const swung = st === 'slam' || st === 'sweep' || st === 'thrust';
  ctx.save();
  if (e.dead) { ctx.rotate(Math.min(1, e.deathT * 1.2) * -0.5); ctx.globalAlpha = Math.max(0, 1 - e.deathT / 5); }
  const steel = flash ? '#fff' : enraged ? '#4a3036' : '#3c4150', dk = flash ? '#fff' : '#22252f', trim = flash ? '#fff' : enraged ? '#c04a30' : '#8b7a4e';
  const ember = enraged ? 'rgba(255,70,30,0.95)' : 'rgba(120,200,255,0.95)';
  const bobY = Math.sin(e.anim * 2) * 2;
  const phaseShake = st === 'transition' ? (Math.random() - 0.5) * 6 : 0;
  ctx.translate(phaseShake, 0);

  // Tattered cape
  const flow = Math.sin(e.anim * 3) * 6;
  ctx.fillStyle = flash ? '#fff' : enraged ? '#3a0f14' : '#1d1830';
  ctx.beginPath(); ctx.moveTo(-14, -140 + bobY); ctx.quadraticCurveTo(-62 + flow - e.vx * 0.1, -80, -52 + flow, -4);
  for (let i = 0; i < 5; i++) ctx.lineTo(-52 + i * 10 + flow, -4 - (i % 2) * 14);
  ctx.lineTo(0, -90); ctx.closePath(); ctx.fill();
  // Legs
  for (const s of [-1, 1]) {
    const j = ik(0, -62, s * 12 + stride * s * 16, Math.max(-6, -stride * s * 6), 34, 32, 1);
    limb(ctx, 0, -62, j.x, j.y, 20, dk); limb(ctx, j.x, j.y, j.ex, j.ey, 18, steel);
    ctx.fillStyle = dk; ctx.beginPath(); ctx.ellipse(j.ex + 7, j.ey, 16, 7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = trim; ctx.beginPath(); ctx.arc(j.x, j.y, 8, 0, TAU); ctx.fill();
  }
  // Torso with the veil crack
  ctx.translate(0, bobY);
  ctx.fillStyle = steel; ctx.beginPath(); ctx.moveTo(-30, -62); ctx.lineTo(-38, -128); ctx.lineTo(34, -132); ctx.lineTo(28, -62); ctx.closePath(); ctx.fill();
  ctx.fillStyle = dk; ctx.fillRect(-30, -84, 58, 5); ctx.fillStyle = trim; ctx.fillRect(-30, -66, 58, 6);
  const pulse = 0.7 + 0.3 * Math.sin(e.anim * 5);
  glowDot(ctx, -2, -104, 34 + pulse * 6, ember, 0.55 + pulse * 0.25);
  ctx.strokeStyle = enraged ? '#ffd0a0' : '#d9f4ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-6, -126); ctx.lineTo(2, -112); ctx.lineTo(-8, -102); ctx.lineTo(4, -90); ctx.lineTo(-4, -78); ctx.stroke();
  // Shoulders
  for (const [px, ps] of [[-34, -1], [34, 1]]) {
    ctx.fillStyle = steel; ctx.beginPath(); ctx.ellipse(px, -126, 22, 16, ps * 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = trim; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(px + i * 9 - 3, -138); ctx.lineTo(px + i * 9, -156); ctx.lineTo(px + i * 9 + 3, -138); ctx.fill(); }
  }
  // Helm with horns
  ctx.fillStyle = steel; ctx.beginPath(); ctx.roundRect(-16, -170, 36, 42, 9); ctx.fill();
  ctx.fillStyle = dk; ctx.fillRect(2, -154, 20, 7);
  ctx.strokeStyle = trim; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-12, -164); ctx.quadraticCurveTo(-34, -176, -30, -204); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(16, -164); ctx.quadraticCurveTo(38, -176, 34, -204); ctx.stroke();
  glowDot(ctx, 12, -151, 16, ember, 0.9); ctx.fillStyle = '#fff'; ctx.fillRect(8, -152, 6, 3); ctx.fillRect(16, -152, 4, 3);
  // Greatsword arm
  let ang;
  if (st === 'slamWindup') ang = lerp(-0.3, -2.9, ease(slam));
  else if (st === 'slam') ang = Math.min(1.45, -2.9 + e.stateT * 30);
  else if (st === 'slamRecover') ang = 1.45;
  else if (st === 'sweepWindup') ang = lerp(0.6, -2.0, ease(sweep));
  else if (st === 'sweep') ang = lerp(-2.0, 1.1, Math.min(1, e.stateT / 0.2));
  else if (st === 'thrustWindup') ang = lerp(0.2, -0.9, ease(thrust));
  else if (st === 'thrust') ang = 0;
  else if (st === 'leapWindup' || st === 'leap') ang = -2.4;
  else if (st === 'fireWindup' || st === 'fireCast') ang = -1.6;
  else ang = 0.75 + stride * 0.1;
  const handX = 36 + Math.cos(ang) * 16, handY = -108 + Math.sin(ang) * 16;
  const arm = ik(32, -118, handX, handY, 34, 30, -1);
  limb(ctx, 32, -118, arm.x, arm.y, 17, dk); limb(ctx, arm.x, arm.y, arm.ex, arm.ey, 15, steel);
  ctx.save(); ctx.translate(arm.ex, arm.ey); ctx.rotate(ang);
  ctx.fillStyle = '#2a2028'; ctx.fillRect(-14, -4, 28, 8);
  ctx.fillStyle = trim; ctx.fillRect(12, -14, 7, 28);
  const L = 150;
  const bg = ctx.createLinearGradient(18, 0, 18 + L, 0); bg.addColorStop(0, '#6c7384'); bg.addColorStop(1, enraged ? '#ffcfa8' : '#dfeeff');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(18, -9); ctx.lineTo(18 + L - 22, -8); ctx.lineTo(18 + L, 0); ctx.lineTo(18 + L - 22, 8); ctx.lineTo(18, 9); ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = enraged ? 'rgba(255,90,40,0.35)' : 'rgba(110,190,255,0.25)'; ctx.fillRect(22, -5, L - 30, 10); ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
  // Telegraphs
  if (slam > 0.3) glowDot(ctx, 60, -190, 60, 'rgba(255,120,60,0.9)', (slam - 0.3));
  if (sweep > 0.3) glowDot(ctx, 30, -120, 70, 'rgba(255,230,120,0.9)', (sweep - 0.3));
  if (thrust > 0.3) glowDot(ctx, 90, -110, 60, 'rgba(255,60,60,0.9)', (thrust - 0.3));
  if (st === 'leapWindup' || st === 'fireWindup') glowDot(ctx, 0, -130, 100, ember, Math.min(1, e.stateT / 0.6) * 0.8);
  ctx.restore();
}
