// Bulwark: a shield knight. Light attacks from the front bounce off the shield. Beat it with a heavy
// attack (breaks the guard), by dodging behind it, or by punishing its slam recovery.

import { Enemy } from './enemy.js';
import { attackBox, newId } from '../combat/combat.js';
import { hasFloorAt } from '../world/level.js';

export const BULWARK = { type: 'bulwark', w: 52, h: 96, hp: 150, souls: 45, speed: 60, aggro: 420, poiseMax: 90, kbResist: 0.7 };
const B = { slamWindup: 0.85, slamActive: 0.16, slamRecover: 1.0, slamReach: 110, slamDmg: 28, bashWindup: 0.38, bashActive: 0.12, bashRecover: 0.5, bashReach: 70, bashDmg: 11, shieldBlow: 0.12 };

export class Bulwark extends Enemy {
  constructor(spec) { super(spec, BULWARK); this.shieldUp = true; }

  /** True when the hit comes from the side the shield faces. */
  frontal(hit) { return hit.dir === -this.facing; }

  receiveHit(hit, game) {
    if (this.dead) return 'ignored';
    const vulnerable = this.state === 'stagger' || this.state === 'slamRecover' || this.state === 'slamWindup';
    if (this.shieldUp && !vulnerable && this.frontal(hit) && !hit.guardBreak) {
      game.emit('shieldBlock', { x: this.x + this.facing * 26, y: this.y - 54, enemy: this });
      if (hit.source && hit.source.vx !== undefined) hit.source.vx = hit.dir * -120; // recoil
      this.hp -= hit.dmg * B.shieldBlow;
      if (this.hp <= 0) { this.die(game); return 'killed'; }
      return 'blocked';
    }
    return this.applyDamage(hit.dmg * (hit.guardBreak ? 1.15 : 1), hit, game);
  }

  think(dt, game) {
    const h = game.hero;
    const dx = h.x - this.x, dist = Math.abs(dx);
    this.shieldUp = !['slamWindup', 'slam', 'slamRecover', 'stagger'].includes(this.state);
    switch (this.state) {
      case 'idle':
        this.vx = 0;
        if (this.sees(game)) this.setState('chase');
        break;
      case 'chase': {
        // Turns slowly: only re-faces the hero every so often, which makes flanking possible.
        if (this.stateT > 0.5 && Math.sign(dx) !== this.facing && Math.abs(dx) > 30) { this.faceHero(game); this.stateT = 0; }
        if (!this.sees(game, 700)) { this.setState('idle'); break; }
        if (dist < 78) { this.vx = 0; this.setState('bashWindup'); break; }
        if (dist < 150 && this.stateT > 0.35) { this.vx = 0; this.setState('slamWindup'); break; }
        this.vx = hasFloorAt(game.level, this.x + this.facing * 40, this.y) ? this.facing * this.speed : 0;
        break;
      }
      case 'bashWindup':
        this.vx = 0;
        if (this.stateT >= B.bashWindup) { this.setState('bash'); this.swingId = newId(); this.vx = this.facing * 220; }
        break;
      case 'bash': {
        if (!this.swingHit) {
          const r = game.strikeHero(attackBox(this, B.bashReach, 80), { id: this.swingId, dmg: B.bashDmg, kb: 340, dir: this.facing, source: this, parryable: true });
          if (r) this.swingHit = true;
        }
        if (this.stateT >= B.bashActive) { this.vx = 0; this.setState('bashRecover'); }
        break;
      }
      case 'bashRecover':
        this.vx *= 0.8;
        if (this.stateT >= B.bashRecover) this.setState('chase');
        break;
      case 'slamWindup':
        this.vx = 0;
        if (this.stateT >= B.slamWindup) { this.setState('slam'); this.swingId = newId(); game.emit('slam', { x: this.x + this.facing * 70, y: this.y }); }
        break;
      case 'slam': {
        if (!this.swingHit) {
          const r = game.strikeHero(attackBox(this, B.slamReach, 100), { id: this.swingId, dmg: B.slamDmg, kb: 420, dir: this.facing, source: this, parryable: false });
          if (r) this.swingHit = true;
        }
        if (this.stateT >= B.slamActive) this.setState('slamRecover');
        break;
      }
      case 'slamRecover':
        if (this.stateT >= B.slamRecover) this.setState('chase');
        break;
      case 'stagger':
        this.vx *= 0.9;
        if (this.stateT >= (this.staggerFor ?? 0.5) + 0.7) this.setState('chase');
        break;
      default: break;
    }
  }
}

export const BULWARK_TIMES = B;
