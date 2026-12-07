// Base class shared by all non-boss enemies. Subclasses implement think(dt, game).

import { moveEntity } from '../world/level.js';
import { newId } from '../combat/combat.js';

export class Enemy {
  constructor(spec, def) {
    Object.assign(this, {
      id: newId(), type: def.type, spec,
      x: spec.x, y: spec.y ?? 430, homeX: spec.x, homeY: spec.y ?? 430,
      w: def.w, h: def.h, hp: def.hp, maxHp: def.hp, souls: def.souls,
      speed: def.speed, aggro: def.aggro, poiseMax: def.poiseMax, kbResist: def.kbResist ?? 0,
      vx: 0, vy: 0, facing: -1, state: 'idle', stateT: 0, anim: Math.random() * 6,
      poiseDmg: 0, flash: 0, dead: false, deathT: 0, swingHit: false, flying: !!def.flying,
      onGround: false, hitWall: false,
    });
  }

  get hurtbox() { return { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h }; }
  get dir() { return this.facing; }

  setState(s) { this.state = s; this.stateT = 0; this.swingHit = false; }
  faceHero(game) { this.facing = game.hero.x >= this.x ? 1 : -1; }

  update(dt, game) {
    this.anim += dt;
    this.stateT += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.poiseDmg = Math.max(0, this.poiseDmg - 45 * dt);
    if (this.dead) {
      this.deathT += dt;
      this.vx *= 0.9;
      if (!this.flying) { this.vy += 1900 * dt; moveEntity(this, dt, game.level); }
      return;
    }
    this.think(dt, game);
    if (this.flying) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    } else {
      this.vy = Math.min(900, this.vy + 1900 * dt);
      moveEntity(this, dt, game.level);
    }
  }

  /** Returns 'hit' | 'ignored' | 'killed' (subclasses may return 'blocked'). */
  receiveHit(hit, game) {
    if (this.dead) return 'ignored';
    return this.applyDamage(hit.dmg, hit, game);
  }

  applyDamage(dmg, hit, game) {
    this.hp -= dmg;
    this.flash = 0.12;
    this.poiseDmg += hit.poise || 0;
    this.vx = hit.dir * hit.kb * (1 - this.kbResist) * 0.7;
    if (this.flying) this.vy = -30;
    game.emit('hit', { x: this.x, y: this.y - this.h * 0.55, dmg, heavy: hit.heavy, dir: hit.dir, enemy: this });
    if (this.hp <= 0) { this.die(game); return 'killed'; }
    if (this.poiseDmg >= this.poiseMax || hit.guardBreak) { this.poiseDmg = 0; this.stagger(0.55, game); }
    return 'hit';
  }

  stagger(t, game) {
    this.setState('stagger');
    this.staggerFor = t;
  }

  onParried(game) {
    this.stagger(1.1, game);
    this.vx = -this.facing * 120;
  }

  die(game) {
    this.dead = true;
    this.deathT = 0;
    this.state = 'dead';
    game.emit('enemyDeath', { x: this.x, y: this.y - this.h / 2, souls: this.souls, type: this.type, enemy: this });
  }

  sees(game, range = this.aggro) {
    const h = game.hero;
    return !h.dead && Math.abs(h.x - this.x) < range && Math.abs(h.y - this.y) < 170;
  }
}
