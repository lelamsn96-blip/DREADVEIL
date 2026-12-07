// UI: HUD, title/pause/shrine/death/victory screens and Android touch controls, all drawn on the game canvas.
// Menu hit-testing is pure geometry so it can be unit tested without a browser.

import { VIEW_W, VIEW_H } from '../game.js';
import { upgradeCost, WEAPONS, ARMORS, MAX_UPGRADE, weaponMult } from '../combat/combat.js';
import { saveGame, defaultSave } from '../core/save.js';
import { QUALITY } from '../world/fx.js';

const TAU = Math.PI * 2;
const GOLD = '#c9a557', PALE = '#d9cfb8', DIM = '#8a8196';

/** Touch layout in logical 960x540 coordinates. `s` scales radii/positions from the screen edge. */
export function touchLayout(s = 1) {
  const R = (r) => r * s;
  return [
    { id: 'left', x: 78, y: 452, r: R(50), label: '‹' },
    { id: 'right', x: 206, y: 452, r: R(50), label: '›' },
    { id: 'block', x: 142, y: 346, r: R(40), label: 'BLOCK' },
    { id: 'attack', x: 872, y: 434, r: R(60), label: 'ATTACK' },
    { id: 'heavy', x: 768, y: 480, r: R(44), label: 'HEAVY' },
    { id: 'jump', x: 878, y: 316, r: R(46), label: 'JUMP' },
    { id: 'dodge', x: 764, y: 372, r: R(44), label: 'DODGE' },
    { id: 'heal', x: 668, y: 476, r: R(36), label: 'FLASK' },
    { id: 'pause', x: 918, y: 38, r: 24, label: 'II' },
  ];
}
export function hitButton(layout, x, y) {
  let best = null, bd = Infinity;
  for (const b of layout) { const d = Math.hypot(x - b.x, y - b.y); if (d <= b.r * 1.18 && d < bd) { best = b; bd = d; } }
  return best;
}

export class UI {
  constructor(game, input, audio, renderer) {
    this.game = game; this.input = input; this.audio = audio; this.renderer = renderer;
    this.touch = new Map(); // pointerId -> button id
    this.buttons = new Map(); // button id -> pressed visual
    this.touchActive = false;
    this.menuButtons = [];
    this.showTouch = true;
  }

  get layout() { return touchLayout(this.game.save.settings.touchScale); }

  // ---- pointer input ----------------------------------------------------------------------------------------
  pointerDown(id, x, y) {
    const g = this.game;
    this.touchActive = true;
    this.audio.unlock();
    if (g.scene !== 'play' || g.menu) { this.menuTap(x, y); return; }
    const extra = this.contextButton();
    const b = (extra && Math.hypot(x - extra.x, y - extra.y) < extra.r * 1.2) ? extra : hitButton(this.layout, x, y);
    if (b) this.hold(id, b.id);
  }
  pointerMove(id, x, y) {
    if (this.game.scene !== 'play' || this.game.menu || !this.touch.has(id)) return;
    const cur = this.touch.get(id);
    if (cur !== 'left' && cur !== 'right') return; // only the D-pad slides between buttons
    const b = hitButton(this.layout, x, y);
    const nid = b && (b.id === 'left' || b.id === 'right') ? b.id : null;
    if (nid !== cur) { this.releasePointer(id); if (nid) this.hold(id, nid); }
  }
  pointerUp(id) { this.releasePointer(id); }
  hold(id, bid) {
    this.touch.set(id, bid); this.buttons.set(bid, true);
    if (bid === 'interact') { this.input.press('interact'); return; }
    this.input.press(bid);
  }
  releasePointer(id) {
    const bid = this.touch.get(id); if (!bid) return;
    this.touch.delete(id);
    if (![...this.touch.values()].includes(bid)) { this.input.release(bid); this.buttons.delete(bid); }
  }
  releaseAll() { for (const id of [...this.touch.keys()]) this.releasePointer(id); }

  contextButton() {
    const g = this.game;
    if (g.scene === 'play' && !g.menu && (g.nearShrine() || g.nearChest()) && !g.bossFight) return { id: 'interact', x: 480, y: 438, r: 46, label: g.nearChest() ? 'OPEN' : 'REST' };
    return null;
  }

  // ---- menus ---------------------------------------------------------------------------------------------------
  menuTap(x, y) {
    for (const b of this.menuButtons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { this.audio.sfx('ui'); b.action(); return true; }
    }
    return false;
  }

  actions() {
    const g = this.game;
    return {
      start: () => { g.startGame(); this.audio.music(true); },
      continue: () => { g.startGame(); this.audio.music(true); },
      newGame: () => { const keep = g.save.settings; const fresh = defaultSave(); fresh.settings = keep; if (g.storage) saveGame(g.storage, fresh); this.onNewGame?.(fresh); },
      resume: () => { g.menu = null; },
      close: () => g.closeMenu(),
      respawn: () => g.respawn(),
      quality: () => { const order = ['low', 'medium', 'high']; const q = order[(order.indexOf(g.save.settings.quality) + 1) % 3]; g.save.settings.quality = q; g.fx.setQuality(q); this.renderer.resize(this.renderer.cssW, this.renderer.cssH); g.persist(); },
      sound: () => { g.save.settings.sound = !g.save.settings.sound; this.audio.enabled = g.save.settings.sound; this.audio.music(g.save.settings.sound && g.scene === 'play'); g.persist(); },
      touchScale: () => { const o = [0.85, 1, 1.15]; const i = o.indexOf(g.save.settings.touchScale); g.save.settings.touchScale = o[(i + 1) % 3] ?? 1; g.persist(); },
      weapon: () => this.buy('weapon'), armor: () => this.buy('armor'),
    };
  }

  buy(kind) {
    const r = this.game.upgrade(kind);
    this.audio.sfx(r === 'ok' ? 'upgrade' : 'deny');
    if (r === 'poor') this.game.toast = { text: 'Not enough souls', t: 0, life: 1.6 };
  }

  // ---- drawing -------------------------------------------------------------------------------------------------
  draw(ctx) {
    const g = this.game;
    this.menuButtons = [];
    if (g.scene === 'title') return this.drawTitle(ctx);
    this.drawHud(ctx);
    if (this.showTouch) this.drawTouch(ctx);
    if (g.banner) this.drawBanner(ctx, g.banner);
    if (g.toast) this.drawToast(ctx, g.toast);
    if (g.scene === 'dead') this.drawDeath(ctx);
    else if (g.scene === 'victory') this.drawVictory(ctx);
    else if (g.menu === 'shrine') this.drawShrineMenu(ctx);
    else if (g.menu === 'pause') this.drawPause(ctx);
  }

  bar(ctx, x, y, w, h, frac, fill, back = 'rgba(0,0,0,0.65)', ghost = null) {
    ctx.fillStyle = back; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    if (ghost !== null) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, ghost)), h); }
    ctx.fillStyle = fill; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h * 0.4);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.5; ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
  }

  drawHud(ctx) {
    const g = this.game, h = g.hero;
    this.hpGhost = this.hpGhost === undefined ? h.hp : this.hpGhost + (h.hp - this.hpGhost) * 0.04;
    this.bar(ctx, 28, 24, Math.min(320, 20 + h.maxHp * 2), 16, h.hp / h.maxHp, '#b3263c', undefined, this.hpGhost / h.maxHp);
    this.bar(ctx, 28, 48, 150, 8, h.stamina / 100, h.stamina < 20 ? '#c9703a' : '#4aa56a');
    // Flasks
    for (let i = 0; i < h.maxFlasks; i++) {
      const x = 34 + i * 22, filled = i < h.flasks;
      ctx.fillStyle = filled ? '#7ee89a' : '#2a3a30'; ctx.beginPath(); ctx.moveTo(x, 68); ctx.lineTo(x + 10, 68); ctx.lineTo(x + 14, 84); ctx.lineTo(x - 4, 84); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 1.3; ctx.stroke();
    }
    // Souls
    ctx.textAlign = 'right'; ctx.font = '22px Georgia, serif'; ctx.fillStyle = '#9ae8ff'; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 4;
    ctx.strokeText(String(g.souls), 860, 36); ctx.fillText(String(g.souls), 860, 36);
    ctx.fillStyle = '#9ae8ff'; ctx.beginPath(); ctx.arc(878, 28, 7, 0, TAU); ctx.fill();
    // Area name
    ctx.textAlign = 'left'; ctx.font = '14px Georgia, serif'; ctx.fillStyle = DIM; ctx.fillText(g.level.section(h.x), 30, 108);
    // Boss bar
    if (g.boss && g.boss.active && !g.boss.dead) {
      const b = g.boss, w = 520, x = (VIEW_W - w) / 2;
      ctx.textAlign = 'center'; ctx.font = '18px Georgia, serif'; ctx.fillStyle = PALE; ctx.fillText('THE HOLLOW WARDEN', VIEW_W / 2, 480);
      this.bar(ctx, x, 490, w, 12, b.hp / b.maxHp, b.phase === 2 ? '#c0391f' : '#a31f2f', undefined, b.shownHp / b.maxHp);
      ctx.fillStyle = GOLD; ctx.fillRect(x + w * 0.5 - 1, 486, 2, 20);
    }
  }

  drawTouch(ctx) {
    const extra = this.contextButton();
    const all = this.layout.concat(extra ? [extra] : []);
    for (const b of all) {
      const down = this.buttons.has(b.id);
      ctx.globalAlpha = this.touchActive ? (down ? 0.85 : 0.5) : 0.32;
      const gr = ctx.createRadialGradient(b.x, b.y - b.r * 0.3, b.r * 0.1, b.x, b.y, b.r);
      gr.addColorStop(0, down ? '#5a4d78' : '#2c2640'); gr.addColorStop(1, down ? '#2a2140' : '#12101c');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = b.id === 'attack' ? '#e0b45a' : GOLD; ctx.lineWidth = b.id === 'attack' ? 3 : 2; ctx.stroke();
      ctx.globalAlpha = Math.min(1, ctx.globalAlpha + 0.3); ctx.fillStyle = PALE; ctx.textAlign = 'center';
      const big = b.id === 'left' || b.id === 'right';
      ctx.font = big ? '46px Georgia, serif' : `${Math.max(10, Math.round(b.r * 0.28))}px Georgia, serif`;
      ctx.fillText(b.label, b.x, b.y + (big ? 14 : 4));
      ctx.globalAlpha = 1;
    }
  }

  button(ctx, label, x, y, w, h, action, opts = {}) {
    this.menuButtons.push({ x, y, w, h, action });
    const gr = ctx.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, opts.disabled ? '#1c1a24' : '#2e2742'); gr.addColorStop(1, opts.disabled ? '#14121a' : '#181326');
    ctx.fillStyle = gr; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = opts.disabled ? '#4a4452' : GOLD; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = opts.disabled ? '#6a6472' : PALE; ctx.font = `${opts.size ?? 22}px Georgia, serif`; ctx.textAlign = 'center'; ctx.fillText(label, x + w / 2, y + h / 2 + 7);
  }

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(6,5,12,0.9)'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
    ctx.strokeStyle = 'rgba(201,165,87,0.35)'; ctx.strokeRect(x + 9, y + 9, w - 18, h - 18);
  }

  title(ctx, text, y, size = 64) {
    ctx.textAlign = 'center'; ctx.font = `${size}px Georgia, serif`;
    ctx.shadowColor = 'rgba(255,170,80,0.65)'; ctx.shadowBlur = 24;
    const gr = ctx.createLinearGradient(0, y - size, 0, y); gr.addColorStop(0, '#f4e6bd'); gr.addColorStop(1, '#a98240');
    ctx.fillStyle = gr; ctx.fillText(text, VIEW_W / 2, y); ctx.shadowBlur = 0;
  }

  drawTitle(ctx) {
    const g = this.game, a = this.actions();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.title(ctx, 'DREADVEIL', 190, 92);
    ctx.textAlign = 'center'; ctx.font = '19px Georgia, serif'; ctx.fillStyle = PALE; ctx.fillText('The Veil is thinning. The Reliquary sleeps beneath it.', VIEW_W / 2, 232);
    const hasProgress = g.save.checkpoint === 'shrine' || g.save.weaponLevel > 0 || g.save.armorLevel > 0 || g.save.bossDefeated || g.save.charm || g.save.playTimeSec > 5;
    let y = 290;
    if (hasProgress) { this.button(ctx, 'CONTINUE', 340, y, 280, 52, a.continue); y += 64; this.button(ctx, 'NEW GAME', 340, y, 280, 44, a.newGame, { size: 18 }); y += 56; }
    else { this.button(ctx, 'BEGIN', 340, y, 280, 56, a.start); y += 72; }
    this.button(ctx, `Graphics: ${g.save.settings.quality.toUpperCase()}`, 340, y, 136, 40, a.quality, { size: 14 });
    this.button(ctx, `Sound: ${g.save.settings.sound ? 'ON' : 'OFF'}`, 484, y, 136, 40, a.sound, { size: 14 });
    ctx.font = '13px Georgia, serif'; ctx.fillStyle = DIM; ctx.fillText('Touch (landscape) or keyboard: A/D move, W jump, J attack, K heavy, L dodge, I block, H flask, E interact', VIEW_W / 2, 516);
  }

  drawBanner(ctx, b) {
    const p = b.t / b.life, a = p < 0.15 ? p / 0.15 : p > 0.8 ? (1 - p) / 0.2 : 1;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 205, VIEW_W, 100);
    this.title(ctx, b.text, 262, 46);
    ctx.textAlign = 'center'; ctx.font = '17px Georgia, serif'; ctx.fillStyle = PALE; ctx.fillText(b.sub, VIEW_W / 2, 290);
    ctx.globalAlpha = 1;
  }

  drawToast(ctx, t) {
    const a = Math.min(1, (t.life - t.t) * 2);
    ctx.globalAlpha = a; ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(VIEW_W / 2 - 250, 118, 500, 34);
    ctx.fillStyle = PALE; ctx.font = '16px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText(t.text, VIEW_W / 2, 141); ctx.globalAlpha = 1;
  }

  drawDeath(ctx) {
    const g = this.game, a = Math.min(1, g.deadT / 1.8);
    ctx.fillStyle = `rgba(20,0,4,${0.7 * a})`; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = '70px Georgia, serif'; ctx.fillStyle = '#b3263c'; ctx.shadowColor = '#600'; ctx.shadowBlur = 24; ctx.fillText('YOU HAVE FALLEN', VIEW_W / 2, 250); ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    if (g.deadT > 1.4) { if (g.stain) { ctx.font = '16px Georgia, serif'; ctx.fillStyle = '#9ae8ff'; ctx.fillText(`${g.stain.souls} souls are waiting where you fell`, VIEW_W / 2, 290); } this.button(ctx, 'RISE AGAIN', 340, 330, 280, 54, this.actions().respawn); }
  }

  drawVictory(ctx) {
    const g = this.game, a = Math.min(1, g.victoryT / 1.5);
    ctx.fillStyle = `rgba(4,6,16,${0.88 * a})`; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.globalAlpha = a; this.title(ctx, 'THE VEIL IS LIFTED', 210, 58);
    ctx.textAlign = 'center'; ctx.fillStyle = PALE; ctx.font = '20px Georgia, serif';
    ctx.fillText('The Hollow Warden crumbles to ash, and the Reliquary falls silent.', VIEW_W / 2, 262);
    ctx.fillText('Thank you for playing DREADVEIL.', VIEW_W / 2, 296);
    const m = Math.floor(g.save.playTimeSec / 60), s = Math.floor(g.save.playTimeSec % 60);
    ctx.font = '16px Georgia, serif'; ctx.fillStyle = DIM; ctx.fillText(`Time ${m}:${String(s).padStart(2, '0')}   ·   Foes slain ${g.stats.kills}   ·   Falls ${g.stats.deaths}`, VIEW_W / 2, 332);
    ctx.globalAlpha = 1;
    if (g.victoryT > 2) this.button(ctx, 'RETURN TO THE SHRINE', 300, 372, 360, 52, () => { g.save.checkpoint = 'shrine'; g.scene = 'play'; g.menu = null; g.victoryPending = false; g.respawn(); });
  }

  drawPause(ctx) {
    const g = this.game, a = this.actions();
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.panel(ctx, 300, 120, 360, 300);
    this.title(ctx, 'PAUSED', 180, 40);
    this.button(ctx, 'RESUME', 340, 205, 280, 48, a.resume);
    this.button(ctx, `Graphics: ${g.save.settings.quality.toUpperCase()}`, 340, 262, 280, 40, a.quality, { size: 17 });
    this.button(ctx, `Sound: ${g.save.settings.sound ? 'ON' : 'OFF'}`, 340, 310, 136, 40, a.sound, { size: 15 });
    this.button(ctx, `Touch size: ${g.save.settings.touchScale}`, 484, 310, 136, 40, a.touchScale, { size: 13 });
    this.button(ctx, 'SAVE & TITLE', 340, 360, 280, 40, () => { g.persist(); g.menu = null; g.scene = 'title'; this.audio.music(false); }, { size: 17 });
  }

  drawShrineMenu(ctx) {
    const g = this.game, a = this.actions();
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.panel(ctx, 170, 70, 620, 400);
    this.title(ctx, 'SHRINE OF EMBERS', 128, 36);
    ctx.textAlign = 'center'; ctx.font = '15px Georgia, serif'; ctx.fillStyle = '#7ee89a'; ctx.fillText('Rested. Health and flasks restored. Progress saved.', VIEW_W / 2, 152);
    ctx.textAlign = 'right'; ctx.fillStyle = '#9ae8ff'; ctx.font = '20px Georgia, serif'; ctx.fillText(`${g.souls} souls`, 760, 192);
    const row = (y, label, name, lvl, stat, kind) => {
      ctx.textAlign = 'left'; ctx.fillStyle = GOLD; ctx.font = '15px Georgia, serif'; ctx.fillText(label, 210, y);
      ctx.fillStyle = PALE; ctx.font = '22px Georgia, serif'; ctx.fillText(name, 210, y + 28);
      ctx.fillStyle = DIM; ctx.font = '14px Georgia, serif'; ctx.fillText(stat, 210, y + 50);
      for (let i = 0; i < MAX_UPGRADE; i++) { ctx.fillStyle = i < lvl ? GOLD : '#2a2636'; ctx.beginPath(); ctx.arc(520 + i * 22, y + 20, 7, 0, TAU); ctx.fill(); }
      const cost = upgradeCost(lvl), maxed = lvl >= MAX_UPGRADE;
      this.button(ctx, maxed ? 'MAX' : `Upgrade  ${cost}`, 610, y - 4, 150, 50, a[kind], { disabled: maxed || g.souls < cost, size: 17 });
    };
    row(222, 'WEAPON', WEAPONS[g.save.weaponLevel], g.save.weaponLevel, `Damage x${weaponMult(g.save.weaponLevel).toFixed(1)}`, 'weapon');
    row(318, 'ARMOUR', ARMORS[g.save.armorLevel], g.save.armorLevel, `Health ${g.hero.maxHp}, damage taken -${Math.round(g.save.armorLevel * 9)}%`, 'armor');
    this.button(ctx, 'LEAVE THE SHRINE', 340, 408, 280, 46, a.close);
  }
}
