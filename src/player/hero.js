// The hero: "the Veilwalker". All behaviour is a small state machine driven by Input, with no DOM access.

import { clamp, approach } from '../core/math.js';
import { moveEntity } from '../world/level.js';
import { ATTACKS, COMBO, PARRY_WINDOW, attackBox, newId, weaponMult, armorReduction, armorHp } from '../combat/combat.js';

export const HERO = {
  w: 34, h: 84, run: 250, jump: 700, gravity: 1950, maxFall: 900,
  dodgeSpeed: 540, dodgeTime: 0.3, dodgeIframes: 0.22, dodgeCost: 22,
  maxStamina: 100, staminaRegen: 48, staminaDelay: 0.55,
  baseHp: 100, healAmount: 45, healTime: 0.85, coyote: 0.1, buffer: 0.16,
};

export class Hero {
  constructor(save) {
    this.w = HERO.w; this.h = HERO.h;
    this.applyEquipment(save);
    this.flasks = this.maxFlasks;
    this.reset(140);
    this.hp = this.maxHp;
  }

  applyEquipment(save) {
    this.weaponLevel = save.weaponLevel;
    this.armorLevel = save.armorLevel;
    this.maxHp = HERO.baseHp + armorHp(save.armorLevel);
    this.maxFlasks = 3 + (save.charm ? 1 : 0);
  }

  reset(x, y = 430) {
    Object.assign(this, {
      x, y, vx: 0, vy: 0, facing: 1, onGround: true, state: 'idle', stateT: 0, anim: 0,
      stamina: HERO.maxStamina, staminaWait: 0, invulnT: 0, dead: false, deathT: 0,
      comboIdx: 0, queued: false, atk: null, hitSet: new Set(), swingId: 0, activeHit: null,
      bufAttack: 0, bufHeavy: 0, bufDodge: 0, bufJump: 0, bufHeal: 0, coyote: 0, blockT: 0,
      healApplied: false, hitWall: false, ground: null, trail: [], swingProg: 0, lastGroundX: x,
    });
    this.hp = this.maxHp;
    this.flasks = this.maxFlasks;
  }

  get hurtbox() { return { x: this.x - this.w / 2 + 3, y: this.y - this.h, w: this.w - 6, h: this.h }; }
  get damageMult() { return weaponMult(this.weaponLevel); }
  get isAttacking() { return this.state.startsWith('atk') || this.state === 'heavy' || this.state === 'air'; }

  // ---- state helpers ------------------------------------------------------------------------------------------
  setState(s) { this.state = s; this.stateT = 0; }

  spend(cost) {
    this.stamina = Math.max(0, this.stamina - cost);
    this.staminaWait = HERO.staminaDelay;
  }

  startAttack(name, game) {
    const a = ATTACKS[name];
    this.atk = a; this.atkName = name;
    this.setState(name);
    this.hitSet = new Set();
    this.swingId = newId();
    this.queued = false;
    this.spend(a.stam);
    this.lungeDone = false;
    game.emit('swing', { kind: name, x: this.x, y: this.y, facing: this.facing });
  }

  startDodge(input, game) {
    const dir = input.axis !== 0 ? input.axis : this.facing;
    this.facing = dir;
    this.spend(HERO.dodgeCost);
    this.setState('dodge');
    this.vx = dir * HERO.dodgeSpeed;
    this.invulnT = Math.max(this.invulnT, HERO.dodgeIframes);
    game.emit('dodge', { x: this.x, y: this.y, facing: dir });
  }

  // ---- per-step update ----------------------------------------------------------------------------------------
  update(dt, input, game) {
    this.anim += dt;
    this.stateT += dt;
    this.invulnT = Math.max(0, this.invulnT - dt);
    this.activeHit = null;

    if (this.dead) {
      this.deathT += dt;
      this.vx = approach(this.vx, 0, 1400 * dt);
      this.vy = Math.min(HERO.maxFall, this.vy + HERO.gravity * dt);
      moveEntity(this, dt, game.level);
      return;
    }

    // Stamina
    this.staminaWait = Math.max(0, this.staminaWait - dt);
    const blocking = this.state === 'block';
    if (this.staminaWait === 0) this.stamina = Math.min(HERO.maxStamina, this.stamina + HERO.staminaRegen * (blocking ? 0.5 : 1) * dt);

    // Buffered intents
    const buf = HERO.buffer;
    this.bufAttack = Math.max(0, this.bufAttack - dt);
    this.bufHeavy = Math.max(0, this.bufHeavy - dt);
    this.bufDodge = Math.max(0, this.bufDodge - dt);
    this.bufJump = Math.max(0, this.bufJump - dt);
    this.bufHeal = Math.max(0, this.bufHeal - dt);
    if (input.consume('attack')) this.bufAttack = buf;
    if (input.consume('heavy')) this.bufHeavy = buf;
    if (input.consume('dodge')) this.bufDodge = buf;
    if (input.consume('jump')) this.bufJump = buf;
    if (input.consume('heal')) this.bufHeal = buf;

    this.coyote = this.onGround ? HERO.coyote : Math.max(0, this.coyote - dt);
    const axis = input.axis;
    const s = this.state;

    const free = s === 'idle' || s === 'run' || s === 'jump' || s === 'fall' || s === 'block';
    if (free) this.updateFree(dt, input, game, axis);
    else if (this.isAttacking) this.updateAttack(dt, input, game, axis);
    else if (s === 'dodge') this.updateDodge(dt, input, game);
    else if (s === 'hurt') { this.vx = approach(this.vx, 0, 1600 * dt); if (this.stateT > 0.32) this.setState('idle'); }
    else if (s === 'heal') this.updateHeal(dt, game);

    // Gravity and collision
    if (this.state !== 'dodge') this.vy = Math.min(HERO.maxFall, this.vy + HERO.gravity * dt);
    const wasGround = this.onGround;
    moveEntity(this, dt, game.level);
    if (this.onGround && !wasGround) {
      game.emit('land', { x: this.x, y: this.y, speed: this.vy });
      if (this.state === 'jump' || this.state === 'fall') this.setState('idle');
    }
    if (this.onGround && this.ground && this.ground.h > 100) this.lastGroundX = this.x;
    this.x = clamp(this.x, -150, game.level.width);

    // Trail for the sword (render reads this); cleared when not swinging.
    this.swingProg = 0;
    if (this.activeHit) {
      const a = this.atk;
      this.swingProg = clamp((this.stateT - a.windup) / a.active, 0, 1);
    }
  }

  updateFree(dt, input, game, axis) {
    const wantsBlock = input.isHeld('block') && this.onGround;
    const state = this.state;

    // Actions in priority order
    if (this.bufDodge > 0 && this.stamina >= 8) { this.bufDodge = 0; this.startDodge(input, game); return; }
    if (this.bufHeavy > 0 && this.onGround && this.stamina >= 8) { this.bufHeavy = 0; this.bufAttack = 0; this.startAttack('heavy', game); return; }
    if (this.bufAttack > 0 && this.stamina >= 4) {
      this.bufAttack = 0;
      if (axis !== 0) this.facing = axis;
      this.comboIdx = 0;
      this.startAttack(this.onGround ? COMBO[0] : 'air', game);
      return;
    }
    if (this.bufHeal > 0 && this.onGround && this.flasks > 0 && this.hp < this.maxHp) {
      this.bufHeal = 0; this.setState('heal'); this.healApplied = false; this.vx = 0; return;
    }

    if (wantsBlock) {
      if (state !== 'block') { this.setState('block'); this.blockT = 0; }
      this.blockT += dt;
      this.vx = approach(this.vx, axis * HERO.run * 0.3, 2600 * dt);
      return;
    }
    if (state === 'block') this.setState('idle');

    // Horizontal movement
    const accel = this.onGround ? 3400 : 2000;
    this.vx = approach(this.vx, axis * HERO.run, accel * dt);
    if (axis !== 0) this.facing = axis;

    // Jump (buffered, with coyote time)
    if (this.bufJump > 0 && this.coyote > 0) {
      this.bufJump = 0; this.coyote = 0; this.vy = -HERO.jump; this.onGround = false;
      game.emit('jump', { x: this.x, y: this.y });
    }
    // Releasing jump early cuts the rise, giving a short hop.
    if (this.vy < -330 && !input.isHeld('jump')) this.vy = -330;

    if (!this.onGround) this.state = this.vy < 0 ? 'jump' : 'fall';
    else this.state = Math.abs(this.vx) > 20 ? 'run' : 'idle';
  }

  updateAttack(dt, input, game, axis) {
    const a = this.atk;
    const t = this.stateT;
    const activeStart = a.windup, activeEnd = a.windup + a.active, end = activeEnd + a.recover;

    if (this.bufAttack > 0 && this.atkName !== 'heavy' && this.atkName !== 'air') { this.queued = true; this.bufAttack = 0; }

    if (t >= activeStart && !this.lungeDone) { this.lungeDone = true; if (this.onGround) this.vx = this.facing * a.lunge; }
    // Lunges never carry the hero through an enemy: stop once one is directly in front.
    if (this.vx * this.facing > 0 && game.enemyAhead(this, 52)) this.vx = 0;
    if (t >= activeStart && t < activeEnd) {
      const dmg = a.dmg * this.damageMult;
      this.activeHit = {
        id: this.swingId, box: attackBox(this, a.reach, a.height),
        dmg, poise: a.poise, kb: a.kb, guardBreak: !!a.guardBreak, heavy: this.atkName === 'heavy' || this.atkName === 'atk3',
        source: this, dir: this.facing, parryable: false,
      };
    } else {
      this.vx = approach(this.vx, 0, 1500 * dt);
    }

    // Cancel recovery into a dodge, or chain the next combo hit.
    if (t >= activeEnd) {
      if (this.bufDodge > 0 && this.stamina >= 8) { this.bufDodge = 0; this.startDodge(input, game); return; }
      if (this.queued && COMBO.includes(this.atkName) && this.comboIdx < COMBO.length - 1 && this.stamina >= 4) {
        this.comboIdx++;
        if (axis !== 0) this.facing = axis;
        this.startAttack(COMBO[this.comboIdx], game);
        return;
      }
    }
    if (t >= end) { this.comboIdx = 0; this.setState(this.onGround ? 'idle' : 'fall'); }
  }

  updateDodge(dt, input, game) {
    this.vy = 0;
    this.vx = this.facing * HERO.dodgeSpeed * (1 - (this.stateT / HERO.dodgeTime) * 0.5);
    if (this.stateT >= HERO.dodgeTime) { this.vx *= 0.3; this.setState(this.onGround ? 'idle' : 'fall'); }
  }

  updateHeal(dt, game) {
    this.vx = approach(this.vx, 0, 2000 * dt);
    if (!this.healApplied && this.stateT >= 0.6) {
      this.healApplied = true;
      this.flasks--;
      this.hp = Math.min(this.maxHp, this.hp + HERO.healAmount);
      game.emit('heal', { x: this.x, y: this.y - 50 });
    }
    if (this.stateT >= HERO.healTime) this.setState('idle');
  }

  // ---- being hit ------------------------------------------------------------------------------------------------
  receiveHit(hit, game) {
    if (this.dead || this.invulnT > 0) return 'ignored';
    const fromFront = hit.dir !== this.facing; // hit.dir = direction the blow travels; hero faces opposite of it when blocking it
    if (this.state === 'block' && fromFront) {
      if (this.blockT <= PARRY_WINDOW && hit.parryable) {
        this.stamina = Math.min(HERO.maxStamina, this.stamina + 20);
        game.emit('parry', { x: this.x + this.facing * 30, y: this.y - 50 });
        if (hit.source && hit.source.onParried) hit.source.onParried(game);
        return 'parried';
      }
      const cost = hit.dmg * 0.9 + (hit.guardBreak ? 18 : 0);
      if (this.stamina >= cost) {
        this.spend(cost);
        this.vx = hit.dir * Math.min(260, hit.kb * 0.6);
        game.emit('block', { x: this.x + this.facing * 28, y: this.y - 50 });
        return 'blocked';
      }
      // Guard broken: block fails, reduced damage, long stun.
      this.stamina = 0; this.staminaWait = 1.2;
      return this.takeDamage(hit.dmg * 0.6, hit, game, true);
    }
    return this.takeDamage(hit.dmg, hit, game, false);
  }

  takeDamage(raw, hit, game, guardBroken) {
    const dmg = Math.max(1, Math.round(raw * (1 - armorReduction(this.armorLevel))));
    this.hp = Math.max(0, this.hp - dmg);
    this.invulnT = 0.7;
    this.vx = hit.dir * Math.min(380, Math.max(160, hit.kb * 0.8));
    if (this.onGround) { this.vy = -220; this.onGround = false; }
    this.comboIdx = 0; this.queued = false;
    game.emit('hurt', { x: this.x, y: this.y - 50, dmg, dir: hit.dir });
    if (this.hp <= 0) {
      this.dead = true; this.deathT = 0; this.setState('dead');
      game.emit('heroDeath', { x: this.x, y: this.y });
      return 'killed';
    }
    this.setState('hurt');
    return guardBroken ? 'guardbroken' : 'hurt';
  }
}
