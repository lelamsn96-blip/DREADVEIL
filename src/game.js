// Game: owns the world simulation (no DOM, no drawing) so it runs identically in the browser and in Node tests.

import { overlaps, clamp } from './core/math.js';
import { defaultSave, saveGame, sanitizeSave } from './core/save.js';
import { makeLevel, SHRINE_X, BOSS_TRIGGER_X, ARENA_X0, FALL_Y } from './world/level.js';
import { Fx } from './world/fx.js';
import { Hero } from './player/hero.js';
import { Thrall } from './enemies/thrall.js';
import { Caster } from './enemies/caster.js';
import { Bulwark } from './enemies/bulwark.js';
import { Warden } from './bosses/warden.js';
import { upgradeCost, MAX_UPGRADE } from './combat/combat.js';

const FACTORY = { thrall: Thrall, caster: Caster, bulwark: Bulwark };
export const VIEW_W = 960;
export const VIEW_H = 540;

export class Game {
  constructor(save = defaultSave(), storage = null) {
    this.storage = storage;
    this.save = sanitizeSave(save) || defaultSave();
    this.level = makeLevel();
    this.fx = new Fx(this.save.settings.quality === 'auto' ? 'high' : this.save.settings.quality);
    this._all = [];
    this.listeners = [];
    this.scene = 'title'; // title | play | dead | victory
    this.menu = null; // null | 'shrine' | 'pause'
    this.souls = this.save.souls;
    this.stain = null;
    this.time = 0;
    this.hitstop = 0;
    this.shake = 0;
    this.flashT = 0;
    this.deadT = 0;
    this.victoryT = 0;
    this.banner = null;
    this.toast = null;
    this.stats = { kills: 0, deaths: 0 };
    this.hero = new Hero(this.save);
    this.cam = { x: 0, y: 0 };
    this.begin(this.save.checkpoint === 'shrine');
  }

  // ---- events -------------------------------------------------------------------------------------------------
  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) {
    this.handle(type, data);
    for (const fn of this.listeners) fn(type, data);
  }

  handle(type, d) {
    const fx = this.fx;
    switch (type) {
      case 'hit':
        fx.sparks(d.x, d.y, d.dir, d.heavy); fx.blood(d.x, d.y, d.dir, d.heavy);
        fx.text(d.x, d.y - 30, String(Math.round(d.dmg)), d.heavy ? '#ffcf7a' : '#fff', d.heavy);
        this.hitstop = Math.max(this.hitstop, d.heavy ? 0.085 : 0.045);
        this.shake = Math.max(this.shake, d.heavy ? 9 : 4);
        break;
      case 'shieldBlock': fx.sparks(d.x, d.y, -(d.enemy?.facing ?? 1), true); fx.ring(d.x, d.y, '#cfe6ff', 40, 0.2); this.hitstop = Math.max(this.hitstop, 0.04); break;
      case 'hurt': fx.blood(d.x, d.y, d.dir, true); fx.text(d.x, d.y - 40, '-' + d.dmg, '#ff6a6a', true); this.shake = Math.max(this.shake, 12); this.hitstop = Math.max(this.hitstop, 0.07); this.flashT = 0.25; break;
      case 'block': fx.sparks(d.x, d.y, -this.hero.facing, false); fx.ring(d.x, d.y, '#bcd', 36, 0.18); this.shake = Math.max(this.shake, 3); break;
      case 'parry': fx.ring(d.x, d.y, '#9ae8ff', 90, 0.4); fx.burst(d.x, d.y, 22, { color: '#bff3ff', speed: 420, life: 0.4, size: 2.6, shape: 'streak' }); this.hitstop = Math.max(this.hitstop, 0.14); this.shake = Math.max(this.shake, 8); fx.text(d.x, d.y - 40, 'PARRY', '#9ae8ff', true); break;
      case 'dodge': fx.dust(d.x, d.y - 4, 6); break;
      case 'land': if (d.speed > 350) { fx.dust(d.x, d.y, 8); this.shake = Math.max(this.shake, 2); } break;
      case 'jump': fx.dust(d.x, d.y, 4); break;
      case 'heal': fx.burst(d.x, d.y, 24, { color: '#9affb0', speed: 150, life: 0.9, size: 3, g: -200 }); fx.text(d.x, d.y - 20, '+', '#9affb0', true); break;
      case 'slam': fx.dust(d.x, d.y, d.big ? 26 : 14); fx.ring(d.x, d.y - 6, '#d8c9a8', d.big ? 150 : 90, 0.4); this.shake = Math.max(this.shake, d.big ? 16 : 8); break;
      case 'enemyDeath':
        this.souls += d.souls; this.stats.kills++;
        fx.soul(d.x, d.y); fx.text(d.x, d.y - 40, '+' + d.souls, '#9ae8ff');
        this.hitstop = Math.max(this.hitstop, 0.09);
        break;
      case 'heroDeath': this.stats.deaths++; this.shake = 18; this.hitstop = 0.15; break;
      case 'bossIntro': this.banner = { text: 'THE HOLLOW WARDEN', sub: 'Guardian of the Sunken Reliquary', t: 0, life: 3.2 }; this.shake = 10; break;
      case 'bossPhase': this.shake = 22; this.hitstop = 0.2; this.fx.ring(d.boss.x, d.boss.y - 70, '#ff5a3a', 260, 0.9); break;
      case 'bossEnraged': this.banner = { text: 'THE VEIL TEARS', sub: 'The Warden is enraged', t: 0, life: 2.2 }; break;
      case 'bossDeath':
        this.souls += d.souls; this.save.bossDefeated = true; this.level.setGate(false);
        fx.soul(d.x, d.y, 60); fx.ring(d.x, d.y, '#ffffff', 340, 1.2);
        this.shake = 26; this.hitstop = 0.35;
        this.banner = { text: 'VEIL LIFTED', sub: 'The Warden falls', t: 0, life: 3.4 };
        this.victoryT = 0; this.victoryPending = true;
        this.persist();
        break;
      default: break;
    }
  }

  // ---- setup / respawn ----------------------------------------------------------------------------------------
  begin(fromShrine) {
    const x = fromShrine ? SHRINE_X - 60 : this.level.startX;
    this.hero.applyEquipment(this.save);
    this.hero.reset(x);
    this.spawnWorld();
    this.cam.x = clamp(x - VIEW_W * 0.4, 0, this.level.width - VIEW_W);
  }

  spawnWorld() {
    this.level.setGate(false);
    this.enemies = this.level.spawns.map((s) => new FACTORY[s.type](s));
    this.projectiles = [];
    this.hazards = [];
    this.boss = this.save.bossDefeated ? null : new Warden(this.level.bossSpawn);
    this.bossFight = false;
  }

  startGame() { this.scene = 'play'; this.menu = null; this.banner = { text: this.level.section(this.hero.x).toUpperCase(), sub: 'The Sunken Reliquary', t: 0, life: 2.6 }; }

  respawn() {
    // Souls are dropped where the hero fell and can be recovered once.
    this.scene = 'play';
    this.deadT = 0;
    this.begin(this.save.checkpoint === 'shrine');
  }

  persist() {
    this.save.souls = this.souls;
    this.save.maxHp = this.hero.maxHp;
    this.save.playTimeSec += 0;
    return this.storage ? saveGame(this.storage, this.save) : false;
  }

  // ---- shrine, chest, shop ------------------------------------------------------------------------------------
  nearShrine() { return Math.abs(this.hero.x - this.level.shrine.x) < 90 && this.hero.onGround; }
  nearChest() { return !this.save.charm && Math.abs(this.hero.x - this.level.chest.x) < 70 && Math.abs(this.hero.y - this.level.chest.y) < 40; }

  interact() {
    if (this.scene !== 'play' || this.hero.dead || this.bossFight) return false;
    if (this.nearChest()) {
      this.save.charm = true; this.hero.applyEquipment(this.save); this.hero.flasks++;
      this.fx.soul(this.level.chest.x, this.level.chest.y - 30, 30);
      this.toast = { text: "Relic claimed: Warden's Ember (+1 healing flask)", t: 0, life: 3.4 };
      this.persist();
      return true;
    }
    if (this.nearShrine()) {
      this.save.checkpoint = 'shrine';
      this.restAtShrine();
      this.menu = 'shrine';
      return true;
    }
    return false;
  }

  restAtShrine() {
    const h = this.hero;
    h.hp = h.maxHp; h.flasks = h.maxFlasks; h.stamina = 100;
    this.enemies = this.level.spawns.map((s) => new FACTORY[s.type](s));
    this.projectiles = []; this.hazards = [];
    this.fx.burst(this.level.shrine.x, this.level.shrine.y - 80, 30, { color: '#ffb25a', speed: 160, life: 1.2, size: 3, g: -140 });
    this.toast = { text: 'Checkpoint saved', t: 0, life: 2 };
    this.persist();
  }

  upgrade(kind) {
    const key = kind === 'weapon' ? 'weaponLevel' : 'armorLevel';
    const lvl = this.save[key];
    if (lvl >= MAX_UPGRADE) return 'max';
    const cost = upgradeCost(lvl);
    if (this.souls < cost) return 'poor';
    this.souls -= cost;
    this.save[key] = lvl + 1;
    const keepHp = this.hero.hp;
    this.hero.applyEquipment(this.save);
    this.hero.hp = Math.min(this.hero.maxHp, keepHp + (kind === 'armor' ? 15 : 0));
    this.persist();
    this.fx.burst(this.hero.x, this.hero.y - 50, 20, { color: '#ffd07a', speed: 200, life: 0.8, size: 3 });
    return 'ok';
  }

  closeMenu() { this.menu = null; }

  // ---- combat plumbing ------------------------------------------------------------------------------------------
  strikeHero(box, hit) {
    const h = this.hero;
    if (h.dead || !overlaps(box, h.hurtbox)) return null;
    const r = h.receiveHit(hit, this);
    return r === 'ignored' ? null : r;
  }

  spawnProjectile(p) { p.t = 0; p.onParried = (g) => { p.friendly = true; p.vx *= -1.4; p.vy *= -1.4; p.dmg *= 3; p.life = 3; g.fx.ring(p.x, p.y, '#9ae8ff', 50, 0.3); }; this.projectiles.push(p); }
  spawnHazard(hz) { hz.t = 0; hz.hit = false; this.hazards.push(hz); }

  /** True if a living ground enemy's body is within `dist` px in front of `who` (used to stop lunges). */
  enemyAhead(who, dist) {
    const front = who.facing > 0 ? { x: who.x, y: who.y - who.h, w: dist, h: who.h } : { x: who.x - dist, y: who.y - who.h, w: dist, h: who.h };
    return this.allEnemies().some((e) => !e.dead && !e.flying && overlaps(front, e.hurtbox));
  }

  /** Reused scratch array (no per-call allocation). Callers must not keep it or mutate the lists while iterating. */
  allEnemies() {
    const a = this._all; a.length = 0;
    for (let i = 0; i < this.enemies.length; i++) a.push(this.enemies[i]);
    if (this.boss) a.push(this.boss);
    return a;
  }

  // ---- main step ------------------------------------------------------------------------------------------------
  update(dt, input) {
    this.time += dt;
    this.fx.update(dt);
    if (this.banner) { this.banner.t += dt; if (this.banner.t > this.banner.life) this.banner = null; }
    if (this.toast) { this.toast.t += dt; if (this.toast.t > this.toast.life) this.toast = null; }
    this.shake = Math.max(0, this.shake - 40 * dt);
    this.flashT = Math.max(0, this.flashT - dt);

    if (this.scene === 'victory') { this.victoryT += dt; input.endFrame(); return; }
    if (this.scene === 'title') { this.camIdle(dt); input.endFrame(); return; }

    if (this.menu) { input.endFrame(); return; }
    if (input.consume('pause') && !this.hero.dead) { this.menu = 'pause'; input.endFrame(); return; }

    // Hit-stop freezes the simulation but keeps taps buffered, so fast combo inputs are never swallowed.
    if (this.hitstop > 0) { this.hitstop -= dt; return; }

    const h = this.hero;
    if (!h.dead && input.consume('interact')) this.interact();
    this.save.playTimeSec += dt;

    h.update(dt, input, this);
    for (const e of this.enemies) e.update(dt, this);
    if (this.boss) this.boss.update(dt, this);

    this.resolveHeroAttack();
    this.updateProjectiles(dt);
    this.updateHazards(dt);
    this.updateBossTrigger();
    this.updateHazardsOfWorld();
    this.collectStain();
    this.updateDeath(dt);
    this.updateCamera(dt);
    this.ambient(dt);

    if (this.victoryPending && this.victoryT > 3.5) { this.scene = 'victory'; this.victoryPending = false; this.victoryT = 0; }
    if (this.victoryPending) this.victoryT += dt;
    input.endFrame();
  }

  camIdle(dt) { this.cam.x = clamp(this.cam.x + 20 * dt, 0, this.level.width - VIEW_W); }

  resolveHeroAttack() {
    const h = this.hero;
    const hit = h.activeHit;
    if (!hit) return;
    for (const e of this.allEnemies()) {
      if (e.dead || h.hitSet.has(e.id)) continue;
      if (!overlaps(hit.box, e.hurtbox)) continue;
      const r = e.receiveHit(hit, this);
      if (r === 'ignored') continue;
      h.hitSet.add(e.id);
    }
    // Sword also knocks enemy orbs out of the air.
    for (const p of this.projectiles) {
      if (p.friendly || h.hitSet.has('p' + p.id)) continue;
      if (overlaps(hit.box, { x: p.x - p.r, y: p.y - p.r, w: p.r * 2, h: p.r * 2 })) {
        h.hitSet.add('p' + p.id);
        p.life = 0;
        this.fx.burst(p.x, p.y, 12, { color: '#c7a6ff', speed: 220, life: 0.4, size: 2.4 });
      }
    }
  }

  updateProjectiles(dt) {
    const h = this.hero;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt; p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      this.fx.add({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20, life: 0.3, size: p.r * 0.5, color: p.friendly ? '#9ae8ff' : '#c27aff', glow: true, drag: 2 });
      let dead = p.life <= 0 || p.y > 520 + 400;
      if (!dead && p.y > 430 - 4 && p.vy > 0) dead = true; // hit the ground
      if (!dead && !p.friendly) {
        const r = this.strikeHero({ x: p.x - p.r, y: p.y - p.r, w: p.r * 2, h: p.r * 2 },
          { id: p.id, dmg: p.dmg, kb: 200, dir: Math.sign(p.vx) || 1, source: p, parryable: p.parryable });
        if (r) { dead = r !== 'parried'; }
      } else if (!dead && p.friendly) {
        for (const e of this.allEnemies()) {
          if (e.dead) continue;
          if (overlaps({ x: p.x - p.r, y: p.y - p.r, w: p.r * 2, h: p.r * 2 }, e.hurtbox)) {
            e.receiveHit({ dmg: p.dmg, kb: 240, dir: Math.sign(p.vx) || 1, poise: 60, heavy: true, source: p }, this);
            dead = true; break;
          }
        }
      }
      if (dead) {
        this.fx.burst(p.x, p.y, 10, { color: p.friendly ? '#9ae8ff' : '#c27aff', speed: 200, life: 0.35, size: 2.5 });
        this.projectiles.splice(i, 1);
      }
    }
  }

  updateHazards(dt) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const z = this.hazards[i];
      z.t += dt;
      const live = z.t >= z.delay && z.t < z.delay + z.active;
      if (live && !z.hit) {
        const box = { x: z.x - z.w / 2, y: z.y - z.h, w: z.w, h: z.h };
        if (this.strikeHero(box, { id: 'hz' + i, dmg: z.dmg, kb: 280, dir: Math.sign(this.hero.x - z.x) || 1, source: z, parryable: false })) z.hit = true;
      }
      if (live) this.fx.embers(z.x + (Math.random() - 0.5) * z.w, z.y - Math.random() * 120, 2);
      if (z.t >= z.delay + z.active + 0.2) this.hazards.splice(i, 1);
    }
  }

  updateBossTrigger() {
    if (!this.boss || this.bossFight || this.hero.dead) return;
    if (this.hero.x > BOSS_TRIGGER_X) {
      this.bossFight = true;
      this.level.setGate(true);
      this.boss.activate(this);
    }
  }

  updateHazardsOfWorld() {
    const h = this.hero;
    if (h.y > FALL_Y && !h.dead) {
      // Fell into a pit: lose some health and return to the last safe ground.
      h.takeDamage(25, { dir: 0, kb: 0 }, this, false);
      if (!h.dead) { h.x = h.lastGroundX; h.y = 400; h.vy = 0; h.vx = 0; h.setState('idle'); }
    }
  }

  collectStain() {
    const s = this.stain;
    if (s && !this.hero.dead && Math.abs(this.hero.x - s.x) < 50 && Math.abs(this.hero.y - s.y) < 90) {
      this.souls += s.souls; this.fx.soul(s.x, s.y - 20, 24);
      this.fx.text(s.x, s.y - 60, '+' + s.souls, '#9ae8ff', true);
      this.stain = null;
    }
  }

  updateDeath(dt) {
    if (!this.hero.dead) return;
    this.deadT += dt;
    if (this.scene === 'play' && this.deadT > 1.2) {
      this.scene = 'dead';
      if (this.souls > 0) this.stain = { x: this.hero.x, y: this.hero.y, souls: this.souls };
      this.souls = 0;
      this.persist();
    }
  }

  updateCamera(dt) {
    const h = this.hero;
    const look = h.facing * 70;
    let tx = h.x + look - VIEW_W / 2;
    let ty = h.y - 330;
    if (this.bossFight && this.boss && !this.boss.dead) tx = (h.x + this.boss.x) / 2 - VIEW_W / 2;
    tx = clamp(tx, 0, this.level.width - VIEW_W);
    ty = clamp(ty, -140, 40);
    const k = Math.min(1, dt * 5);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
  }

  ambient(dt) {
    if (Math.random() < dt * 3 * (this.fx.quality === 'low' ? 0.3 : 1)) {
      this.fx.add({ x: this.cam.x + Math.random() * VIEW_W, y: this.cam.y + 60 + Math.random() * 380, vx: -12 - Math.random() * 14, vy: 4 + Math.random() * 10, life: 5, size: 1.6, color: '#cbbfa6', glow: false, drag: 0 });
    }
    for (const t of this.level.torches) {
      if (t.x > this.cam.x - 40 && t.x < this.cam.x + VIEW_W + 40 && Math.random() < dt * 5) this.fx.embers(t.x, t.y, 1);
    }
  }
}
