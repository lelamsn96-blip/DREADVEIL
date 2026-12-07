// Thrall: a veil-bound corpse soldier. Patrols, chases, telegraphs a slow overhead chop.
// Counter-play: dodge through the swing, or parry the chop during the first 0.15 s of a block.

import { Enemy } from './enemy.js';
import { attackBox, newId } from '../combat/combat.js';
import { hasFloorAt } from '../world/level.js';

export const THRALL = { type: 'thrall', w: 38, h: 82, hp: 50, souls: 12, speed: 82, aggro: 400, poiseMax: 22 };
const T = { windup: 0.6, active: 0.14, recover: 0.65, reach: 78, dmg: 15 };

export class Thrall extends Enemy {
  constructor(spec) { super(spec, THRALL); this.patrolDir = 1; }

  think(dt, game) {
    const h = game.hero;
    const dx = h.x - this.x, dist = Math.abs(dx);
    switch (this.state) {
      case 'idle': {
        if (this.sees(game)) { this.setState('chase'); break; }
        if (Math.abs(this.x - this.homeX) > 110) this.patrolDir = this.x > this.homeX ? -1 : 1;
        if (!hasFloorAt(game.level, this.x + this.patrolDir * 34, this.y)) this.patrolDir *= -1;
        this.facing = this.patrolDir;
        this.vx = this.patrolDir * this.speed * 0.35;
        break;
      }
      case 'chase': {
        this.faceHero(game);
        if (!this.sees(game, 700)) { this.setState('idle'); break; }
        if (dist < 64) { this.vx = 0; this.setState('windup'); break; }
        this.vx = hasFloorAt(game.level, this.x + this.facing * 34, this.y) ? this.facing * this.speed : 0;
        break;
      }
      case 'windup': {
        this.vx = 0;
        if (this.stateT >= T.windup) { this.setState('swing'); this.swingId = newId(); this.vx = this.facing * 150; }
        break;
      }
      case 'swing': {
        if (!this.swingHit) {
          const box = attackBox(this, T.reach, 78);
          const r = game.strikeHero(box, { id: this.swingId, dmg: T.dmg, kb: 260, dir: this.facing, source: this, parryable: true });
          if (r) this.swingHit = true;
        }
        if (this.stateT >= T.active) { this.vx = 0; this.setState('recover'); }
        break;
      }
      case 'recover':
        this.vx *= 0.85;
        if (this.stateT >= T.recover) this.setState('chase');
        break;
      case 'stagger':
        this.vx *= 0.9;
        if (this.stateT >= (this.staggerFor ?? 0.5)) this.setState('chase');
        break;
      default: break;
    }
  }
}

export const THRALL_TIMES = T;
