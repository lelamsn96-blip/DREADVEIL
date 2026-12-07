// Veilcaster: a floating, fragile robed spirit. Keeps its distance, charges a visible orb, fires it at the
// hero's chest, and blinks away if cornered. A perfectly timed parry reflects the orb back at it.

import { Enemy } from './enemy.js';
import { newId } from '../combat/combat.js';

export const CASTER = { type: 'caster', w: 44, h: 66, hp: 34, souls: 18, speed: 120, aggro: 560, poiseMax: 16, flying: true, kbResist: 0.2 };
const C = { windup: 0.9, recover: 0.55, cooldown: 2.1, orbSpeed: 300, dmg: 13, blinkOut: 0.22, blinkIn: 0.22 };

export class Caster extends Enemy {
  constructor(spec) {
    super(spec, CASTER);
    this.hover = spec.hover ?? 90;
    this.baseY = (spec.y ?? 430) - this.hover;
    this.y = this.baseY;
    this.cd = 1 + Math.random();
    this.alpha = 1;
  }

  think(dt, game) {
    const h = game.hero;
    const dx = h.x - this.x, dist = Math.abs(dx);
    this.cd = Math.max(0, this.cd - dt);
    // Gentle bobbing keeps it hard to line up and alive-looking.
    const targetY = this.baseY + Math.sin(this.anim * 2.2) * 12;
    this.vy = (targetY - this.y) * 4;

    switch (this.state) {
      case 'idle':
        this.vx *= 0.9;
        this.facing = dx >= 0 ? 1 : -1;
        if (this.sees(game)) this.setState('aware');
        break;
      case 'aware': {
        this.faceHero(game);
        if (!this.sees(game, 800)) { this.setState('idle'); break; }
        let want = 0;
        if (dist < 230) want = -Math.sign(dx);
        else if (dist > 400) want = Math.sign(dx);
        this.vx += (want * this.speed - this.vx) * Math.min(1, dt * 5);
        if (dist < 120 && this.cd < 1.2 && this.stateT > 0.3) { this.setState('blinkOut'); break; }
        if (this.cd <= 0 && dist < 560) this.setState('windup');
        break;
      }
      case 'windup':
        this.vx *= 0.8;
        this.faceHero(game);
        if (this.stateT >= C.windup) this.fire(game);
        break;
      case 'recover':
        this.vx *= 0.9;
        if (this.stateT >= C.recover) this.setState(Math.random() < 0.35 ? 'blinkOut' : 'aware');
        break;
      case 'blinkOut':
        this.alpha = 1 - this.stateT / C.blinkOut;
        if (this.stateT >= C.blinkOut) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const nx = h.x + side * (260 + Math.random() * 80);
          this.x = Math.max(40, Math.min(game.level.width - 40, nx));
          this.setState('blinkIn');
        }
        break;
      case 'blinkIn':
        this.alpha = this.stateT / C.blinkIn;
        if (this.stateT >= C.blinkIn) { this.alpha = 1; this.setState('aware'); }
        break;
      case 'stagger':
        this.vx *= 0.92;
        if (this.stateT >= (this.staggerFor ?? 0.5)) this.setState('aware');
        break;
      default: break;
    }
  }

  fire(game) {
    const h = game.hero;
    const ox = this.x + this.facing * 22, oy = this.y - this.h * 0.6;
    const tx = h.x, ty = h.y - 46;
    const len = Math.hypot(tx - ox, ty - oy) || 1;
    game.spawnProjectile({
      id: newId(), x: ox, y: oy, vx: ((tx - ox) / len) * C.orbSpeed, vy: ((ty - oy) / len) * C.orbSpeed,
      r: 11, dmg: C.dmg, life: 3.2, friendly: false, parryable: true, kind: 'orb', source: this,
    });
    game.emit('cast', { x: this.x, y: this.y });
    this.cd = C.cooldown;
    this.setState('recover');
  }

  onParried(game) { this.stagger(1.2, game); }
  receiveHit(hit, game) {
    // Taking a hit mid-blink is impossible: it is not fully present.
    if (this.state === 'blinkOut' || this.state === 'blinkIn') return 'ignored';
    return super.receiveHit(hit, game);
  }
}

export const CASTER_TIMES = C;
