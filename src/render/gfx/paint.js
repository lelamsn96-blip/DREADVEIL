// Art pipeline core. Every sprite in DREADVEIL is baked once (at load or first use) into an offscreen canvas using
// the same painting rules, so the whole game shares one look:
//   * colours come from hue-shifted ramps (cool violet shadows, warm highlights),
//   * every shape gets a moonlit rim light on its upper-left edge, a shade crescent on the lower-right, and an ink outline,
//   * sprites are baked at 2x and drawn with a single drawImage per part (cheap on phones).

export const TAU = Math.PI * 2;
export const INK = '#0b0912';

export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}

const hex = (h) => { if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; };
export function mixHex(a, b, t) {
  const A = hex(a), B = hex(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
export const rgba = (h, a) => { const c = hex(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };

/** Five-step colour ramp from one base colour: shadows shift cool/violet, lights shift warm, rim is moonlight. */
export function ramp(base, o = {}) {
  return {
    base,
    dk: mixHex(base, o.shadow ?? '#1b1233', 0.46),
    dk2: mixHex(base, '#0b0912', 0.74),
    lt: mixHex(base, o.warm ?? '#fff1cf', 0.3),
    rim: mixHex(base, o.rim ?? '#cfe6ff', 0.62),
  };
}

/** A sprite: an offscreen canvas baked at `s` x resolution with the origin at (ox, oy) in logical units. */
export class Sprite {
  constructor(w, h, ox, oy, s = 2) {
    this.w = w; this.h = h; this.ox = ox; this.oy = oy; this.s = s;
    this.img = makeCanvas(Math.ceil(w * s), Math.ceil(h * s));
    this.scratch = makeCanvas(this.img.width, this.img.height);
    this.c = this.img.getContext('2d');
    this.c.setTransform(s, 0, 0, s, ox * s, oy * s);
    this.c.lineJoin = 'round'; this.c.lineCap = 'round';
  }
  /** Draw into `ctx` with the sprite origin at the current transform origin. */
  draw(ctx) { ctx.drawImage(this.img, -this.ox, -this.oy, this.w, this.h); }
}

function crescent(sp, pathFn, color, dx, dy, alpha, b) {
  const c = sp.c, s = sp.scratch.getContext('2d'), T = c.getTransform();
  // Work only inside the shape's bounding box (plus margin): keeps big background tiles cheap to bake.
  let X = 0, Y = 0, W = sp.scratch.width, H = sp.scratch.height;
  if (b) { X = Math.max(0, Math.floor((b[0] - 6) * T.a + T.e)); Y = Math.max(0, Math.floor((b[1] - 6) * T.d + T.f)); W = Math.min(sp.scratch.width - X, Math.ceil((b[2] + 12) * T.a)); H = Math.min(sp.scratch.height - Y, Math.ceil((b[3] + 12) * T.d)); if (W <= 0 || H <= 0) return; }
  s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = 'source-over'; s.clearRect(X, Y, W, H);
  s.setTransform(T);
  s.fillStyle = '#fff'; pathFn(s); s.fill();
  s.globalCompositeOperation = 'destination-out'; s.save(); s.translate(dx, dy); pathFn(s); s.fill(); s.restore();
  s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = color; s.fillRect(X, Y, W, H);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = alpha; c.drawImage(sp.scratch, X, Y, W, H, X, Y, W, H); c.restore();
}

/**
 * Paint one shape the house way. `pathFn(ctx)` must build (beginPath + segments) but not fill.
 * `b` = [x, y, w, h] bounds used for the base gradient. Options: rim, shade (crescent thickness), ink (outline width), flat.
 */
export function paint(sp, pathFn, rm, b, o = {}) {
  const c = sp.c, rim = o.rim ?? 1.5, shade = o.shade ?? 2.0, ink = o.ink ?? 1.3;
  const g = c.createLinearGradient(b[0], b[1], b[0] + b[2] * 0.35, b[1] + b[3]);
  g.addColorStop(0, rm.lt); g.addColorStop(0.45, rm.base); g.addColorStop(1, rm.dk);
  c.fillStyle = o.flat ? rm.base : g; pathFn(c); c.fill();
  if (shade > 0) crescent(sp, pathFn, rm.dk2, -shade, -shade * 1.1, 0.55, b);
  if (rim > 0) crescent(sp, pathFn, rm.rim, rim, rim * 1.15, 0.95, b);
  if (ink > 0) { c.strokeStyle = INK; c.lineWidth = ink; pathFn(c); c.stroke(); }
}

/** Scatter fine speckle/scratches inside a shape (stone, rust, cloth weave) without leaving its outline. */
export function texture(sp, pathFn, rnd, color, n, size = 1.2, alpha = 0.25) {
  const c = sp.c; c.save(); pathFn(c); c.clip(); c.fillStyle = color; c.globalAlpha = alpha;
  for (let i = 0; i < n; i++) c.fillRect(rnd() * sp.w - sp.ox, rnd() * sp.h - sp.oy, size * (0.5 + rnd()), size * (0.4 + rnd() * 0.8));
  c.restore();
}

export function glow(c, x, y, r, color, a = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.save(); c.globalAlpha = a; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore();
}

/** Path helpers: polygon from flat [x,y,...] list; smooth blob through points. */
export const poly = (pts) => (c) => { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); };
export const rrect = (x, y, w, h, r) => (c) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
export const ellipse = (x, y, rx, ry, rot = 0) => (c) => { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); };
export function smooth(pts, closed = true) {
  return (c) => {
    c.beginPath();
    const n = pts.length / 2, P = (i) => [pts[((i + n) % n) * 2], pts[((i + n) % n) * 2 + 1]];
    const m0 = [(P(0)[0] + P(1)[0]) / 2, (P(0)[1] + P(1)[1]) / 2];
    c.moveTo(m0[0], m0[1]);
    for (let i = 1; i <= n; i++) { const p = P(i), q = P(i + 1); c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
    if (closed) c.closePath();
  };
}
