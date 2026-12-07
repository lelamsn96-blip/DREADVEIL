// Particle and floating-text system. Pure data (no drawing) so it is cheap to test; the renderer draws it.
// `budget` caps live particles by graphics quality to protect phone frame rates.

import { makeRng } from '../core/math.js';

export const QUALITY = {
  low: { particles: 90, fog: false, lights: false, shadows: false, bloom: false },
  medium: { particles: 220, fog: true, lights: true, shadows: false, bloom: false },
  high: { particles: 450, fog: true, lights: true, shadows: true, bloom: true },
};

export class Fx {
  constructor(quality = 'high', seed = 7) {
    this.quality = quality;
    this.parts = [];
    this.texts = [];
    this.rng = makeRng(seed);
    this.trails = [];
  }
  get budget() { return QUALITY[this.quality].particles; }
  setQuality(q) { this.quality = QUALITY[q] ? q : 'high'; if (this.parts.length > this.budget) this.parts.length = this.budget; }

  add(p) {
    if (this.parts.length >= this.budget) return;
    this.parts.push({ g: 0, drag: 0, size: 3, life: 0.5, t: 0, color: '#fff', glow: false, shape: 'dot', rot: 0, vr: 0, ...p });
  }

  burst(x, y, n, o = {}) {
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? 0) + (r() - 0.5) * (o.spread ?? Math.PI * 2);
      const sp = (o.speed ?? 200) * (0.3 + r() * 0.9);
      this.add({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: (o.life ?? 0.5) * (0.6 + r() * 0.7),
        size: (o.size ?? 3) * (0.6 + r() * 0.8), color: o.color ?? '#ffd9a0', g: o.g ?? 600, drag: o.drag ?? 1.5,
        glow: o.glow ?? true, shape: o.shape ?? 'dot', rot: r() * 6, vr: (r() - 0.5) * 10,
      });
    }
  }

  sparks(x, y, dir, heavy) { this.burst(x, y, heavy ? 18 : 10, { angle: dir > 0 ? 0 : Math.PI, spread: 1.9, speed: heavy ? 480 : 340, life: 0.35, size: 2.4, color: '#ffe2a8', shape: 'streak' }); }
  blood(x, y, dir, heavy) { this.burst(x, y, heavy ? 16 : 9, { angle: dir > 0 ? 0 : Math.PI, spread: 1.6, speed: 260, life: 0.6, size: 3, color: '#7d1f33', g: 900, glow: false }); }
  dust(x, y, n = 8) { this.burst(x, y, n, { angle: -Math.PI / 2, spread: Math.PI, speed: 110, life: 0.55, size: 5, color: '#8a7d70', g: -20, drag: 2.6, glow: false, shape: 'puff' }); }
  embers(x, y, n = 3) { this.burst(x, y, n, { angle: -Math.PI / 2, spread: 1.2, speed: 60, life: 1.4, size: 2, color: '#ff9a4a', g: -40, drag: 0.4 }); }
  soul(x, y, n = 14) { this.burst(x, y, n, { speed: 180, life: 0.9, size: 3, color: '#9ae8ff', g: -160, drag: 2 }); }
  ring(x, y, color = '#fff', r = 60, life = 0.3) { this.parts.push({ x, y, vx: 0, vy: 0, g: 0, drag: 0, life, t: 0, shape: 'ring', size: r, color, glow: true, rot: 0, vr: 0 }); }
  text(x, y, str, color = '#fff', big = false) { this.texts.push({ x, y, str, color, big, t: 0, life: 0.9 }); }

  update(dt) {
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.t += dt;
      if (p.t >= p.life) { P[i] = P[P.length - 1]; P.pop(); continue; }
      p.vy += p.g * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.t += dt; t.y -= 38 * dt;
      if (t.t >= t.life) this.texts.splice(i, 1);
    }
  }
}
