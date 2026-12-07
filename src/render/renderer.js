// Renderer: draws the world, lighting, fog, effects and HUD from game state. Static backdrops are rendered once
// into offscreen canvases and scrolled with parallax, so each frame is mostly cheap blits.

import { VIEW_W, VIEW_H } from '../game.js';
import { GROUND_Y, SHRINE_X, ARENA_X0, ARENA_X1 } from '../world/level.js';
import { QUALITY } from '../world/fx.js';
import { AdaptiveQuality } from '../core/perf.js';
import { makeRng } from '../core/math.js';
import { drawHero, drawSwordTrail, drawThrall, drawCaster, drawBulwark, drawWarden } from './art.js';

const TAU = Math.PI * 2;
// Tint per area, blended by hero position.
const THEMES = [
  { x: 0, sky0: '#0b0d1a', sky1: '#2b2a45', moon: '#cfd8ff', ground: '#454259', top: '#9aa3c4', fog: '210,215,255', light: '#ffb060' },
  { x: 3000, sky0: '#07130f', sky1: '#1c3a35', moon: '#b8ffe4', ground: '#34493f', top: '#79c4a2', fog: '170,230,205', light: '#9bff9b' },
  { x: 5900, sky0: '#16060c', sky1: '#4a1426', moon: '#ffb7a0', ground: '#52353f', top: '#c26a76', fog: '255,170,150', light: '#ff6a4a' },
];
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };

function theme(x) {
  let i = 0;
  while (i < THEMES.length - 1 && x > THEMES[i + 1].x) i++;
  const a = THEMES[i], b = THEMES[Math.min(i + 1, THEMES.length - 1)];
  const span = Math.max(1, b.x - a.x);
  const t = a === b ? 0 : Math.min(1, Math.max(0, (x - (b.x - 500)) / 500));
  const m = (k) => mix(a[k], b[k], t);
  return { sky0: m('sky0'), sky1: m('sky1'), moon: m('moon'), ground: m('ground'), top: m('top'), light: m('light'), fog: t > 0.5 ? b.fog : a.fog, a, b, t };
}

function layerCanvas(w, h, draw) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d'), w, h);
  return c;
}

export class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.game = game;
    this.scale = 1; this.ox = 0; this.oy = 0; this.resScale = 1;
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    this.adaptive = new AdaptiveQuality({ start: AdaptiveQuality.startFor({ deviceMemory: nav.deviceMemory, hardwareConcurrency: nav.hardwareConcurrency }) });
    this.adaptive.enabled = game.save.settings.quality === 'auto';
    this.onQualityChange = null;
    this.buildArt();
    this.lightCanvas = layerCanvas(VIEW_W / 2, VIEW_H / 2, () => {});
    this.fogT = 0;
  }

  buildArt() {
    const rng = makeRng(99);
    // Far: castle skyline silhouette, tiled
    this.far = layerCanvas(1600, 360, (c, w, h) => {
      c.fillStyle = '#000'; let x = 0;
      while (x < w) {
        const bw = 60 + rng() * 120, bh = 80 + rng() * 200;
        c.fillRect(x, h - bh, bw, bh);
        if (rng() < 0.6) { c.beginPath(); c.moveTo(x + 8, h - bh); c.lineTo(x + bw / 2, h - bh - 50 - rng() * 70); c.lineTo(x + bw - 8, h - bh); c.fill(); }
        for (let t = 0; t < 4; t++) c.fillRect(x + t * (bw / 4), h - bh - 12, bw / 8, 12);
        x += bw - 10;
      }
      c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000';
      for (let i = 0; i < 40; i++) { const wx = rng() * w, wy = 120 + rng() * 200; c.fillRect(wx, wy, 5, 9); }
    });
    // Mid: dead trees and broken arches
    this.mid = layerCanvas(1400, 420, (c, w, h) => {
      c.fillStyle = '#000'; c.strokeStyle = '#000'; c.lineCap = 'round';
      for (let x = 40; x < w; x += 130 + rng() * 160) {
        if (rng() < 0.5) {
          c.lineWidth = 12; const th = 160 + rng() * 120; c.beginPath(); c.moveTo(x, h); c.quadraticCurveTo(x + 12, h - th * 0.5, x - 6, h - th); c.stroke();
          for (let b = 0; b < 5; b++) { c.lineWidth = 4; const by = h - th * (0.45 + rng() * 0.5); c.beginPath(); c.moveTo(x - 2, by); c.quadraticCurveTo(x + (rng() - 0.5) * 100, by - 30, x + (rng() - 0.5) * 140, by - 60 - rng() * 30); c.stroke(); }
        } else {
          const aw = 110 + rng() * 60, ah = 190 + rng() * 80;
          c.fillRect(x, h - ah, 26, ah); c.fillRect(x + aw, h - ah * 0.7, 26, ah * 0.7);
          c.beginPath(); c.arc(x + aw / 2 + 13, h - ah, aw / 2 + 13, Math.PI, 0.5 * Math.PI * (rng() < 0.5 ? 2 : 1.4)); c.lineWidth = 22; c.stroke();
        }
      }
    });
    // Ground tile with stone bricks and moss
    this.groundTile = layerCanvas(256, 140, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff'); g.addColorStop(1, '#6a6a6a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 2;
      for (let y = 26, row = 0; y < h + 30; y += 34, row++) {
        c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
        for (let x = (row % 2) * 40; x < w; x += 80) { c.beginPath(); c.moveTo(x, y - 34); c.lineTo(x, y); c.stroke(); }
      }
      c.fillStyle = 'rgba(0,0,0,0.18)'; for (let i = 0; i < 60; i++) c.fillRect(rng() * w, rng() * h, 2 + rng() * 6, 1 + rng() * 3);
      c.fillStyle = 'rgba(255,255,255,0.1)'; for (let i = 0; i < 40; i++) c.fillRect(rng() * w, rng() * h, 1 + rng() * 4, 1);
    });
    // Soft fog puff
    this.puff = layerCanvas(256, 128, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.save(); c.scale(1, 0.5); c.translate(0, h / 2 + 4); c.fillStyle = g; c.beginPath(); c.arc(w / 2, h / 2, w / 2, 0, TAU); c.fill(); c.restore();
    });
    // Vignette
    this.vignette = layerCanvas(VIEW_W, VIEW_H, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.95); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.78)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
  }

  resize(w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, this.game.fx.quality === 'low' ? 1.25 : 2) * this.resScale;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.scale = Math.min(this.canvas.width / VIEW_W, this.canvas.height / VIEW_H);
    this.ox = (this.canvas.width - VIEW_W * this.scale) / 2; this.oy = (this.canvas.height - VIEW_H * this.scale) / 2;
    this.dpr = dpr; this.cssW = w; this.cssH = h;
  }

  setResScale(s) {
    if (Math.abs(s - this.resScale) < 0.01) return;
    this.resScale = s;
    this.resize(this.cssW, this.cssH);
  }

  /** Apply the player's Graphics setting: 'auto' follows the adaptive ladder, anything else is fixed at full resolution. */
  applyQuality(setting) {
    const g = this.game;
    if (setting === 'auto') {
      this.adaptive.enabled = true;
      g.fx.setQuality(this.adaptive.level.tier);
      this.setResScale(this.adaptive.level.res);
    } else {
      this.adaptive.enabled = false;
      g.fx.setQuality(setting);
      this.setResScale(1);
    }
    this.resize(this.cssW, this.cssH);
  }

  /** Called once per rendered frame with the real frame interval and CPU work time (ms). */
  onFrame(intervalMs, workMs) {
    const r = this.adaptive.sample(intervalMs, workMs);
    if (!r) return;
    this.game.fx.setQuality(r.tier);
    this.setResScale(r.res);
    if (this.onQualityChange) this.onQualityChange(r);
  }

  /** CSS pixel → logical 960x540 coordinates (for touch). */
  toLogical(cx, cy) {
    return { x: (cx * this.dpr - this.ox) / this.scale, y: (cy * this.dpr - this.oy) / this.scale };
  }

  // -------------------------------------------------------------------------------------------------------------------
  draw(ui) {
    const g = this.game, ctx = this.ctx, q = QUALITY[g.fx.quality];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, this.ox, this.oy);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VIEW_W, VIEW_H); ctx.clip();

    const sh = g.shake, camX = g.cam.x + (sh ? (Math.random() - 0.5) * sh : 0), camY = g.cam.y + (sh ? (Math.random() - 0.5) * sh : 0);
    const th = theme(g.scene === 'title' ? g.cam.x + 400 : g.hero.x);
    this.drawBackdrop(ctx, th, camX, camY, g.time);

    ctx.save(); ctx.translate(-Math.round(camX), -Math.round(camY));
    this.drawStage(ctx, th, camX, camY, q);
    this.drawEntities(ctx, th, q);
    this.drawFx(ctx, camX, camY);
    ctx.restore();

    if (q.fog) this.drawFog(ctx, th, camX, g.time);
    if (q.lights) this.drawLights(ctx, th, camX, camY);
    ctx.drawImage(this.vignette, 0, 0);
    if (g.flashT > 0) { ctx.fillStyle = `rgba(160,0,0,${g.flashT * 0.8})`; ctx.fillRect(0, 0, VIEW_W, VIEW_H); }
    if (g.hero.hp / g.hero.maxHp < 0.3 && g.scene === 'play') { ctx.fillStyle = `rgba(120,0,0,${0.12 + Math.sin(g.time * 6) * 0.05})`; ctx.fillRect(0, 0, VIEW_W, VIEW_H); }
    ctx.restore();
    ui.draw(ctx);
  }

  drawBackdrop(ctx, th, camX, camY, time) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, th.sky0); g.addColorStop(1, th.sky1); ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Stars
    const rng = makeRng(5); ctx.fillStyle = '#fff';
    for (let i = 0; i < 60; i++) { const x = (rng() * 1600 - camX * 0.02) % VIEW_W, y = rng() * 220; ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(time * (0.5 + rng()) + i)); ctx.fillRect((x + VIEW_W) % VIEW_W, y, 1.5, 1.5); }
    ctx.globalAlpha = 1;
    // Moon with halo
    const mx = 700 - camX * 0.03, my = 110;
    const mg = ctx.createRadialGradient(mx, my, 10, mx, my, 150); mg.addColorStop(0, th.moon); mg.addColorStop(0.18, th.moon); mg.addColorStop(0.2, 'rgba(255,255,255,0.18)'); mg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 0.9; ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 150, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    this.tileLayer(ctx, this.far, camX * 0.12, 140 - camY * 0.08, 0.5);
    this.tileLayer(ctx, this.mid, camX * 0.3, 190 - camY * 0.15, 0.82);
  }

  /** Tile a black silhouette layer with parallax; alpha blends it into the sky so distance reads as haze. */
  tileLayer(ctx, img, off, y, alpha) {
    const w = img.width;
    const x0 = -(((off % w) + w) % w);
    ctx.save(); ctx.globalAlpha = alpha;
    for (let x = x0; x < VIEW_W; x += w) ctx.drawImage(img, x, y);
    ctx.restore();
  }

  drawStage(ctx, th, camX, camY, q) {
    const g = this.game, L = g.level;
    // Pillars behind the action
    for (const p of L.pillars) {
      if (p.x < camX - 80 || p.x > camX + VIEW_W + 80) continue;
      const top = GROUND_Y - p.h;
      const gr = ctx.createLinearGradient(p.x, 0, p.x + p.w, 0); gr.addColorStop(0, '#15141b'); gr.addColorStop(0.5, '#34323f'); gr.addColorStop(1, '#17161d');
      ctx.fillStyle = gr; ctx.fillRect(p.x, top, p.w, p.h + 10);
      ctx.fillStyle = '#403e4d'; ctx.fillRect(p.x - 6, top - 8, p.w + 12, 10); ctx.fillRect(p.x - 6, GROUND_Y - 6, p.w + 12, 10);
      if (p.broken) { ctx.fillStyle = '#0b0a10'; ctx.beginPath(); ctx.moveTo(p.x - 6, top - 8); for (let i = 0; i <= 5; i++) ctx.lineTo(p.x - 6 + (i * (p.w + 12)) / 5, top - 8 - (i % 2) * 10); ctx.lineTo(p.x + p.w + 6, top + 4); ctx.lineTo(p.x - 6, top + 4); ctx.fill(); }
    }
    // Arena gate and boss hall backdrop
    if (camX + VIEW_W > 6300) this.drawHall(ctx, th);

    // Ground segments
    ctx.fillStyle = th.ground;
    for (const s of L.ground) {
      if (s.x + s.w < camX - 20 || s.x > camX + VIEW_W + 20) continue;
      const x0 = Math.max(s.x, camX - 20), x1 = Math.min(s.x + s.w, camX + VIEW_W + 20);
      ctx.fillStyle = th.ground; ctx.fillRect(x0, s.y, x1 - x0, 360);
      ctx.save(); ctx.beginPath(); ctx.rect(x0, s.y, x1 - x0, 140); ctx.clip();
      ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.55;
      for (let x = Math.floor(x0 / 256) * 256; x < x1; x += 256) ctx.drawImage(this.groundTile, x, s.y);
      ctx.restore();
      ctx.fillStyle = th.top; ctx.fillRect(x0, s.y - 2, x1 - x0, 6);
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x0, s.y + 6, x1 - x0, 4);
      // Cliff edges
      if (s.x > camX - 20) { ctx.fillStyle = th.ground; ctx.fillRect(s.x - 4, s.y, 8, 380); }
      // Grass tufts / moss
      const rng = makeRng(Math.floor(s.x));
      ctx.fillStyle = th.top; for (let x = x0; x < x1; x += 22 + rng() * 30) { const hh = 4 + rng() * 9; ctx.beginPath(); ctx.moveTo(x, s.y); ctx.lineTo(x + 2, s.y - hh); ctx.lineTo(x + 5, s.y); ctx.fill(); }
    }
    // Pits: darkness
    ctx.fillStyle = '#05050a'; ctx.fillRect(camX - 20, GROUND_Y + 150, VIEW_W + 40, 400);
    // Blocks
    for (const b of L.blocks) {
      ctx.fillStyle = '#3a3846'; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.fillStyle = th.top; ctx.fillRect(b.x, b.y - 2, b.w, 5);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1); ctx.beginPath(); ctx.moveTo(b.x, b.y + b.h / 2); ctx.lineTo(b.x + b.w, b.y + b.h / 2); ctx.stroke();
    }
    // Platforms (broken stone slabs and wooden planks)
    for (const p of L.platforms) {
      ctx.fillStyle = '#4b4756'; ctx.fillRect(p.x, p.y, p.w, p.h); ctx.fillStyle = th.top; ctx.fillRect(p.x, p.y - 1, p.w, 4);
      ctx.fillStyle = '#222029'; ctx.fillRect(p.x + 4, p.y + p.h, 6, 8); ctx.fillRect(p.x + p.w - 10, p.y + p.h, 6, 6);
    }
    // Torches
    for (const t of L.torches) {
      if (t.x < camX - 40 || t.x > camX + VIEW_W + 40) continue;
      ctx.fillStyle = '#2a1e18'; ctx.fillRect(t.x - 3, t.y, 6, 44); ctx.fillStyle = '#4b3a2c'; ctx.fillRect(t.x - 8, t.y - 4, 16, 8);
      const fl = 0.8 + 0.2 * Math.sin(g.time * 11 + t.phase) + 0.1 * Math.sin(g.time * 23 + t.phase * 2);
      const fg = ctx.createRadialGradient(t.x, t.y - 10, 0, t.x, t.y - 10, 16 * fl); fg.addColorStop(0, '#fff6c0'); fg.addColorStop(0.4, '#ffb040'); fg.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.ellipse(t.x, t.y - 12, 9 * fl, 18 * fl, 0, 0, TAU); ctx.fill();
    }
    this.drawShrine(ctx, L.shrine, g);
    this.drawChest(ctx, L.chest, g);
    // Gate
    const gate = L.walls.find((w) => w.id === 'gate');
    if (gate.active) this.drawFogGate(ctx, gate, g.time);
  }

  drawHall(ctx, th) {
    const g = this.game;
    // Huge windows glowing behind the arena
    for (let i = 0; i < 6; i++) {
      const x = 6560 + i * 290, y = 150;
      const gg = ctx.createLinearGradient(0, y, 0, y + 220); gg.addColorStop(0, 'rgba(255,90,70,0.55)'); gg.addColorStop(1, 'rgba(80,10,30,0.05)');
      ctx.fillStyle = '#0b0710'; ctx.fillRect(x - 56, y - 20, 112, 270);
      ctx.fillStyle = gg; ctx.beginPath(); ctx.moveTo(x - 40, y + 220); ctx.lineTo(x - 40, y + 40); ctx.quadraticCurveTo(x, y - 40, x + 40, y + 40); ctx.lineTo(x + 40, y + 220); ctx.fill();
      ctx.strokeStyle = '#0b0710'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 220); ctx.moveTo(x - 40, y + 110); ctx.lineTo(x + 40, y + 110); ctx.stroke();
    }
    // Statues flanking
    for (const x of [6700, 7500, 8100]) { ctx.fillStyle = '#17141d'; ctx.fillRect(x - 30, GROUND_Y - 220, 60, 220); ctx.beginPath(); ctx.arc(x, GROUND_Y - 236, 24, 0, TAU); ctx.fill(); ctx.fillStyle = '#211d2a'; ctx.fillRect(x - 40, GROUND_Y - 12, 80, 12); }
    // Arena banner
    ctx.fillStyle = '#4a0f1c'; ctx.fillRect(7440, 60, 120, 210); ctx.fillStyle = '#c04a30'; ctx.beginPath(); ctx.moveTo(7440, 270); ctx.lineTo(7500, 300); ctx.lineTo(7560, 270); ctx.fill();
    ctx.strokeStyle = '#c9a557'; ctx.lineWidth = 3; ctx.strokeRect(7448, 68, 104, 194); ctx.beginPath(); ctx.arc(7500, 150, 26, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(7490, 130); ctx.lineTo(7506, 150); ctx.lineTo(7492, 170); ctx.stroke();
  }

  drawShrine(ctx, s, g) {
    const lit = g.save.checkpoint === 'shrine';
    ctx.fillStyle = '#2a2833'; ctx.fillRect(s.x - 34, s.y - 16, 68, 16); ctx.fillStyle = '#3d3a4b'; ctx.fillRect(s.x - 22, s.y - 40, 44, 24);
    ctx.fillStyle = '#4b4860'; ctx.beginPath(); ctx.moveTo(s.x - 14, s.y - 40); ctx.lineTo(s.x, s.y - 78); ctx.lineTo(s.x + 14, s.y - 40); ctx.fill();
    const fl = 0.8 + 0.2 * Math.sin(g.time * 9);
    const col = lit ? '255,170,70' : '120,160,255';
    const fg = ctx.createRadialGradient(s.x, s.y - 90, 0, s.x, s.y - 90, 24 * fl); fg.addColorStop(0, `rgba(255,255,230,1)`); fg.addColorStop(0.35, `rgba(${col},0.95)`); fg.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = fg; ctx.beginPath(); ctx.ellipse(s.x, s.y - 92, 12 * fl, 26 * fl, 0, 0, TAU); ctx.fill();
    if (g.nearShrine() && g.scene === 'play') { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = '16px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText('Rest at the shrine', s.x, s.y - 128); }
  }

  drawChest(ctx, c, g) {
    if (g.save.charm) { ctx.fillStyle = '#2a2318'; ctx.fillRect(c.x - 20, c.y - 18, 40, 18); return; }
    ctx.fillStyle = '#5a3d22'; ctx.fillRect(c.x - 20, c.y - 20, 40, 20); ctx.fillStyle = '#6e4a2a'; ctx.beginPath(); ctx.moveTo(c.x - 20, c.y - 20); ctx.quadraticCurveTo(c.x, c.y - 40, c.x + 20, c.y - 20); ctx.fill();
    ctx.fillStyle = '#c9a557'; ctx.fillRect(c.x - 3, c.y - 22, 6, 10);
    const gl = ctx.createRadialGradient(c.x, c.y - 20, 0, c.x, c.y - 20, 36); gl.addColorStop(0, 'rgba(255,200,100,0.55)'); gl.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.fillStyle = gl; ctx.fillRect(c.x - 40, c.y - 60, 80, 80);
    if (g.nearChest()) { ctx.fillStyle = '#fff'; ctx.font = '16px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText('Open', c.x, c.y - 50); }
  }

  drawFogGate(ctx, w, time) {
    const g = ctx.createLinearGradient(w.x, 0, w.x + w.w, 0); g.addColorStop(0, 'rgba(200,220,255,0)'); g.addColorStop(0.5, 'rgba(220,235,255,0.55)'); g.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = g; ctx.fillRect(w.x - 20, 60, w.w + 40, 380);
    for (let i = 0; i < 14; i++) { const y = 80 + ((i * 41 + time * 60) % 340); ctx.fillStyle = `rgba(240,248,255,${0.25 + 0.2 * Math.sin(time * 3 + i)})`; ctx.fillRect(w.x + 8 + Math.sin(time * 2 + i) * 8, y, 18, 3); }
  }

  drawEntities(ctx, th, q) {
    const g = this.game;
    const shadow = (x, y, w) => { if (!q.shadows) return; ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, y + 1, w, 5, 0, 0, TAU); ctx.fill(); };
    const put = (e, fn, scale = 1) => {
      if (e.x < g.cam.x - 200 || e.x > g.cam.x + VIEW_W + 200) return;
      shadow(e.x, e.flying ? 430 : e.y, e.w * 0.6);
      ctx.save(); ctx.translate(e.x, e.y); ctx.scale(e.facing * scale, scale); fn(ctx, e, g.time); ctx.restore();
    };
    for (const e of g.enemies) {
      if (e.type === 'thrall') put(e, drawThrall); else if (e.type === 'caster') put(e, drawCaster); else if (e.type === 'bulwark') put(e, drawBulwark);
    }
    if (g.boss && g.boss.active) put(g.boss, drawWarden);
    // Hazards (falling veil fire pillars with telegraph)
    for (const z of g.hazards) {
      const warn = z.t < z.delay, live = !warn && z.t < z.delay + z.active;
      if (warn) { const p = z.t / z.delay; ctx.fillStyle = `rgba(255,80,40,${0.2 + p * 0.5})`; ctx.fillRect(z.x - z.w / 2 * p, z.y - 4, z.w * p, 4); ctx.strokeStyle = `rgba(255,140,80,${p})`; ctx.beginPath(); ctx.arc(z.x, z.y - 2, z.w / 2, 0, TAU); ctx.stroke(); }
      if (live) {
        const gr = ctx.createLinearGradient(0, z.y - z.h, 0, z.y); gr.addColorStop(0, 'rgba(255,230,160,0)'); gr.addColorStop(0.5, 'rgba(255,140,50,0.9)'); gr.addColorStop(1, 'rgba(255,60,20,1)');
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(z.x - z.w / 2, z.y); ctx.quadraticCurveTo(z.x - z.w * 0.3, z.y - z.h * 0.6, z.x, z.y - z.h); ctx.quadraticCurveTo(z.x + z.w * 0.3, z.y - z.h * 0.6, z.x + z.w / 2, z.y); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
      }
    }
    // Hero
    const h = g.hero;
    shadow(h.x, h.y, 22);
    ctx.save(); ctx.translate(h.x, h.y); ctx.scale(h.facing, 1);
    drawHero(ctx, h, g.time, { quality: g.fx.quality });
    drawSwordTrail(ctx, h);
    ctx.restore();
    // Projectiles
    for (const p of g.projectiles) {
      const c = p.friendly ? '154,232,255' : '200,110,255';
      ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3); gr.addColorStop(0, `rgba(255,255,255,1)`); gr.addColorStop(0.3, `rgba(${c},0.9)`); gr.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 3, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    // Soul stain
    if (g.stain) { const s = g.stain; ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(s.x, s.y - 20, 0, s.x, s.y - 20, 44); gr.addColorStop(0, 'rgba(154,232,255,0.9)'); gr.addColorStop(1, 'rgba(154,232,255,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(s.x, s.y - 20 + Math.sin(g.time * 3) * 4, 44, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
  }

  drawFx(ctx, camX, camY) {
    const fx = this.game.fx;
    for (const p of fx.parts) {
      if (p.x < camX - 50 || p.x > camX + VIEW_W + 50) continue;
      const k = 1 - p.t / p.life;
      if (p.glow) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, Math.min(1, k * 1.4));
      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 3 * k + 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - k), 0, TAU); ctx.stroke();
      } else if (p.shape === 'streak') {
        ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke();
      } else if (p.shape === 'puff') {
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.6), 0, TAU); ctx.fill();
      } else {
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, p.size * k), 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    for (const t of fx.texts) {
      ctx.globalAlpha = Math.min(1, (1 - t.t / t.life) * 1.6);
      ctx.font = `bold ${t.big ? 26 : 19}px Georgia, serif`; ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color; ctx.fillText(t.str, t.x, t.y); ctx.globalAlpha = 1;
    }
  }

  drawFog(ctx, th, camX, time) {
    ctx.save();
    for (let layer = 0; layer < 3; layer++) {
      const sp = 0.5 + layer * 0.35, y = 395 + layer * 28 - this.game.cam.y * (0.7 + layer * 0.1);
      ctx.globalAlpha = 0.16 + layer * 0.06;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgb(${th.fog})`;
      for (let i = -1; i < 6; i++) {
        const x = i * 260 - ((camX * sp + time * (10 + layer * 6)) % 260);
        ctx.drawImage(this.puff, x, y, 360, 150);
      }
    }
    ctx.restore();
  }

  drawLights(ctx, th, camX, camY) {
    const g = this.game, lc = this.lightCanvas, lx = lc.getContext('2d');
    const dark = g.bossFight ? 0.62 : 0.46;
    lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'source-over';
    lx.fillStyle = `rgba(5,4,12,${dark})`; lx.fillRect(0, 0, lc.width, lc.height);
    lx.globalCompositeOperation = 'destination-out';
    const cut = (x, y, r, a = 1) => {
      const sx = (x - camX) / 2, sy = (y - camY) / 2, sr = r / 2;
      if (sx < -sr || sx > lc.width + sr) return;
      const gr = lx.createRadialGradient(sx, sy, 0, sx, sy, sr); gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      lx.fillStyle = gr; lx.beginPath(); lx.arc(sx, sy, sr, 0, TAU); lx.fill();
    };
    const h = g.hero;
    cut(h.x, h.y - 50, 340, 0.95);
    for (const t of g.level.torches) cut(t.x, t.y - 8, 260 + Math.sin(g.time * 9 + t.phase) * 16, 0.95);
    cut(g.level.shrine.x, g.level.shrine.y - 90, 260, 1);
    if (!g.save.charm) cut(g.level.chest.x, g.level.chest.y - 20, 120, 0.8);
    for (const p of g.projectiles) cut(p.x, p.y, 130, 0.9);
    if (g.boss && g.boss.active) cut(g.boss.x, g.boss.y - 110, 330, 0.9);
    for (const e of g.enemies) if (e.type === 'caster' && !e.dead) cut(e.x, e.y - 40, 120, 0.7);
    for (const z of g.hazards) if (z.t >= z.delay) cut(z.x, z.y - 80, 220, 1);
    ctx.drawImage(lc, 0, 0, VIEW_W, VIEW_H);
    // Warm additive glow on top of torches and shrine
    if (QUALITY[g.fx.quality].bloom) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const glow = (x, y, r, c, a) => { const sx = x - camX, sy = y - camY; if (sx < -r || sx > VIEW_W + r) return; const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, r); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = a; ctx.fillStyle = gr; ctx.fillRect(sx - r, sy - r, r * 2, r * 2); };
      for (const t of g.level.torches) glow(t.x, t.y - 8, 120, th.light === '#ffb060' ? 'rgba(255,150,60,0.5)' : 'rgba(255,170,90,0.45)', 0.55 + 0.2 * Math.sin(g.time * 9 + t.phase));
      glow(g.level.shrine.x, g.level.shrine.y - 90, 150, g.save.checkpoint === 'shrine' ? 'rgba(255,170,70,0.6)' : 'rgba(120,160,255,0.5)', 0.7);
      ctx.restore();
    }
  }
}
