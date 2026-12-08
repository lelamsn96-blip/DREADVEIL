// Pure animation logic for the hero rig (no drawing, no DOM): turns the gameplay state machine into joint targets.
// Units are rig units, origin at the feet, facing +x, y up is negative. Tested in Node.

export const RIG = { thigh: 23, shin: 24, torso: 29, upper: 14, fore: 13, hipStand: 51 };

const TAU = Math.PI * 2;
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const SWING = {
  atk1: { from: -2.35, to: 0.75, raise: -2.7 },
  atk2: { from: 1.1, to: -1.55, raise: 1.5 },
  atk3: { from: -3.0, to: 1.35, raise: -3.3 },
  heavy: { from: -3.35, to: 1.45, raise: -3.5 },
  air: { from: -2.2, to: 1.2, raise: -2.5 },
};

/** Sword angle + phase for the current attack. phase: 'wind' | 'act' | 'rec'. p = progress within the phase. */
export function swordPose(h) {
  const k = SWING[h.atkName], a = h.atk;
  if (!a || !k || !(h.state === 'atk1' || h.state === 'atk2' || h.state === 'atk3' || h.state === 'heavy' || h.state === 'air')) return null;
  const t = h.stateT, w = a.windup, ac = a.active;
  if (t < w) return { angle: lerp(k.from, k.raise, ease(t / w)), phase: 'wind', p: t / w, swinging: false, name: h.atkName };
  if (t < w + ac) { const p = (t - w) / ac; return { angle: lerp(k.raise, k.to, 1 - (1 - p) * (1 - p)), phase: 'act', p, swinging: true, name: h.atkName }; }
  const p = clamp01((t - w - ac) / a.recover);
  return { angle: lerp(k.to, 0.5, ease(p)), phase: 'rec', p, swinging: false, name: h.atkName };
}

/** Two-bone IK. Returns the joint position; `bend` picks which way the knee/elbow points. */
export function ik(x1, y1, x2, y2, a, b, bend = 1) {
  let dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
  const max = a + b - 0.01;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  if (d < 0.5) d = 0.5;
  const base = Math.atan2(dy, dx);
  const cos = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
  const ang = base + bend * Math.acos(cos);
  return { x: x1 + Math.cos(ang) * a, y: y1 + Math.sin(ang) * a, ex: x1 + dx, ey: y1 + dy };
}

const rot = (x, y, a) => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });

/**
 * Compute the full pose for hero `h` at time `time`. Returned joints are absolute rig positions.
 * Everything is a smooth function of state + timers, so transitions blend instead of popping.
 */
export function heroPose(h) {
  const st = h.state, A = h.anim;
  const sp = swordPose(h);
  const P = {
    hipX: 0, hipY: -RIG.hipStand, torsoRot: 0, headRot: 0, spin: 0, squash: 1,
    footF: { x: 8, y: 0 }, footB: { x: -7, y: 0 },
    weaponAng: 0.6, twoHand: false, handFree: null, flask: false, dead: false, sp,
    capeWind: Math.max(-1, Math.min(1, -h.vx / 300)), capeFlap: Math.sin(A * 7),
  };

  if (st === 'run') {
    const ph = A * 13;
    P.footF = { x: Math.sin(ph) * 17, y: -Math.max(0, Math.cos(ph)) * 12 };
    P.footB = { x: -Math.sin(ph) * 17, y: -Math.max(0, -Math.cos(ph)) * 12 };
    P.hipY = -RIG.hipStand + 2 + Math.abs(Math.sin(ph)) * -3.2; P.torsoRot = 0.16; P.headRot = -0.08;
    P.weaponAng = 0.9 + Math.sin(ph) * 0.15; P.capeFlap = Math.sin(ph * 1.0) * 1.4;
    P.handFree = { ang: 1.9 - Math.sin(ph) * 0.9 };
  } else if (st === 'jump') {
    P.footF = { x: 9, y: -17 }; P.footB = { x: -7, y: -9 }; P.hipY = -RIG.hipStand + 3; P.torsoRot = 0.05; P.weaponAng = -0.5; P.handFree = { ang: -0.7 };
  } else if (st === 'fall') {
    P.footF = { x: 8, y: -4 }; P.footB = { x: -10, y: -12 }; P.hipY = -RIG.hipStand + 1; P.torsoRot = 0.1; P.weaponAng = 0.2; P.handFree = { ang: -1.2 };
  } else if (st === 'dodge') {
    const pr = clamp01(h.stateT / 0.3);
    P.spin = pr * TAU; P.squash = 0.72; P.footF = { x: 6, y: -16 }; P.footB = { x: -6, y: -13 }; P.hipY = -34; P.weaponAng = 0.3; P.handFree = { ang: 2.2 };
  } else if (st === 'block') {
    P.footF = { x: 13, y: 0 }; P.footB = { x: -11, y: 0 }; P.hipY = -RIG.hipStand + 5; P.torsoRot = -0.05; P.weaponAng = -1.3; P.twoHand = true;
  } else if (st === 'hurt') {
    const k = 1 - clamp01(h.stateT / 0.32);
    P.footF = { x: 10, y: 0 }; P.footB = { x: -12, y: 0 }; P.hipY = -RIG.hipStand + 4; P.torsoRot = -0.38 * k - 0.05; P.headRot = -0.4 * k; P.weaponAng = 1.3; P.handFree = { ang: 2.4 };
  } else if (st === 'heal') {
    P.flask = true; P.footF = { x: 9, y: 0 }; P.footB = { x: -8, y: 0 }; P.hipY = -RIG.hipStand + 3; P.torsoRot = -0.08; P.headRot = -0.35; P.weaponAng = 1.2;
  } else if (st === 'dead') {
    P.dead = true; P.footF = { x: 6, y: 0 }; P.footB = { x: -6, y: 0 }; P.hipY = -RIG.hipStand + 8; P.weaponAng = 1.5;
  } else if (sp) {
    // Attack: anticipation (lean back, plant), strike (lunge, lean in, step), recovery (settle).
    const lean = sp.phase === 'wind' ? -0.16 * ease(sp.p) : sp.phase === 'act' ? lerp(-0.16, 0.3, ease(sp.p)) : lerp(0.3, 0.02, ease(sp.p));
    P.torsoRot = lean; P.weaponAng = sp.angle; P.twoHand = true; P.headRot = -lean * 0.4;
    const step = sp.phase === 'wind' ? 0 : sp.phase === 'act' ? sp.p : 1 - ease(sp.p);
    const heavy = sp.name === 'heavy';
    P.footF = { x: 11 + step * (heavy ? 14 : 9), y: 0 }; P.footB = { x: -11 - (sp.phase === 'wind' ? 2 : 0), y: 0 };
    P.hipY = -RIG.hipStand + 4 + (sp.phase === 'wind' ? 2 : 0) + (sp.phase === 'act' ? 4 * step : 0);
    if (sp.name === 'air') { P.footF = { x: 10, y: -12 }; P.footB = { x: -8, y: -8 }; P.hipY = -RIG.hipStand + 2; }
  } else {
    // idle: breathing, weight shift
    const br = Math.sin(A * 2.4);
    P.hipY = -RIG.hipStand + 2 + br * 0.5; P.torsoRot = 0.03 + br * 0.015; P.headRot = br * 0.02;
    P.weaponAng = 0.62 + br * 0.04; P.handFree = { ang: 1.75 + br * 0.08 };
  }
  P.hipY += 0; return P;
}

/** Shoulder world position for a given pose (after torso rotation). */
export function shoulderOf(P) {
  const r = rot(1, -RIG.torso, P.torsoRot);
  return { x: P.hipX + r.x, y: P.hipY + r.y };
}
