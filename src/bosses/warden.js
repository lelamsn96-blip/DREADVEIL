// The Hollow Warden: a towering armoured guardian bound to the Reliquary by the Veil.
// Phase 1 (100%-50% HP): overhead slam with shockwave, wide sweep, lunging thrust. Readable and fair.
// Phase 2 (below 50%): a roar and stagger-immune transition, faster attacks, plus a leap slam and veil-fire
// that rains from above. Every attack has a distinct telegraph.

import { Enemy } from '../enemies/enemy.js';
import { attackBox, newId } from '../combat/combat.js';
import { ARENA_X0, ARENA_X1 } from '../world/level.js';

export const WARDEN = { type: 'warden', w: 78, h: 150, hp: 620, souls: 400, speed: 95, aggro: 99999, poiseMax: 9999, kbResist: 1 };

export const WARDEN_ATTACKS = {
  slam: { windup: 0.85, active: 0.14, recover: 0.9, reach: 150, dmg: 30, parryable: false },
  sweep: { windup: 0.62, active: 0.2, recover: 0.7, reach: 200, dmg: 24, parryable: true },
  thrust: { windup: 0.5, active: 0.18, recover: 0.65, reach: 230, dmg: 22, parryable: true, dash: 520 },
  leap: { windup: 0.55, air: 0.55, recover: 1.0, dmg: 32, radius: 130 },
  fire: { windup: 0.8, count: 5, recover: 0.8, dmg: 16 },
};

export class Warden extends Enemy {
  constructor(spec = {}) {
    super({ x: spec.x ?? 7700, y: spec.y ?? 430 }, WARDEN);
    this.phase = 1;
    this.active = false;
    this.last = null;
    this.setState('dormant');
    this.shownHp = this.hp;
  }

  get phaseSpeed() { return this.phase === 2 ? 1.25 : 1; }
  get enraged() { return this.phase === 2; }

  activate(game) {
    if (this.active) return;
    this.active = true;
    this.setState('intro');
    game.emit('bossIntro', { boss: this });
  }

  receiveHit(hit, game) {
    if (this.dead || !this.active) return 'ignored';
    if (this.state === 'transition' || this.state === 'intro') return 'ignored';
    // Heavy armour: light hits chip, only the phase change is immune. Poise cannot be broken but parries stagger.
    const r = this.applyDamage(hit.dmg, { ...hit, kb: hit.kb * 0.15, poise: 0 }, game);
    if (r !== 'killed' && this.phase === 1 && this.hp <= this.maxHp * 0.5) this.beginTransition(game);
    return r;
  }

  beginTransition(game) {
    this.phase = 2;
    this.setState('transition');
    this.vx = 0;
    game.emit('bossPhase', { boss: this });
  }

  onParried(game) {
    if (this.state === 'sweepWindup' || this.state === 'sweep' || this.state === 'thrustWindup' || this.state === 'thrust') {
      this.setState('stagger'); this.staggerFor = 1.4; this.vx = -this.facing * 140;
    }
  }

  die(game) {
    this.dead = true;
    this.deathT = 0;
    this.state = 'dead';
    game.emit('bossDeath', { boss: this, x: this.x, y: this.y - 70, souls: this.souls });
  }

  pickAttack(game) {
    const dx = game.hero.x - this.x, dist = Math.abs(dx);
    const opts = [];
    if (dist < 190) opts.push('slam', 'sweep', 'slam');
    if (dist >= 120 && dist < 420) opts.push('thrust', 'sweep');
    if (dist >= 220) opts.push('thrust');
    if (this.phase === 2) {
      opts.push('leap');
      if (dist > 160) opts.push('fire');
    }
    let pick = opts[Math.floor(Math.random() * opts.length)] || 'thrust';
    if (pick === this.last && opts.length > 1) pick = opts.find((o) => o !== this.last) || pick;
    this.last = pick;
    return pick;
  }

  think(dt, game) {
    const h = game.hero;
    const dx = h.x - this.x, dist = Math.abs(dx);
    const A = WARDEN_ATTACKS, k = this.phaseSpeed;
    this.shownHp += (this.hp - this.shownHp) * Math.min(1, dt * 4);

    switch (this.state) {
      case 'dormant': this.vx = 0; break;
      case 'intro':
        this.vx = 0; this.faceHero(game);
        if (this.stateT >= 2.4) this.setState('stalk');
        break;
      case 'transition':
        this.vx = 0;
        if (this.stateT >= 2.0) { game.emit('bossEnraged', { boss: this }); this.setState('stalk'); }
        break;
      case 'stalk': {
        this.faceHero(game);
        this.vx = dist > 140 ? Math.sign(dx) * this.speed * k : 0;
        if (this.stateT > (this.phase === 2 ? 0.45 : 0.8) && !h.dead) { this.setState(this.pickAttack(game) + 'Windup'); }
        break;
      }
      // --- slam ---
      case 'slamWindup':
        this.vx = 0; if (this.stateT >= A.slam.windup / k) { this.setState('slam'); this.swingId = newId(); game.emit('slam', { x: this.x + this.facing * 100, y: this.y, big: true }); }
        break;
      case 'slam':
        if (!this.swingHit) {
          const r = game.strikeHero(attackBox(this, A.slam.reach, 130), { id: this.swingId, dmg: A.slam.dmg, kb: 460, dir: this.facing, source: this, parryable: false });
          if (r) this.swingHit = true;
        }
        if (this.stateT >= A.slam.active) this.setState('slamRecover');
        break;
      case 'slamRecover':
        if (this.stateT >= A.slam.recover / k) this.setState('stalk');
        break;
      // --- sweep ---
      case 'sweepWindup':
        this.vx = 0; if (this.stateT >= A.sweep.windup / k) { this.setState('sweep'); this.swingId = newId(); }
        break;
      case 'sweep':
        this.vx = this.facing * 160;
        if (!this.swingHit) {
          const r = game.strikeHero(attackBox(this, A.sweep.reach, 110), { id: this.swingId, dmg: A.sweep.dmg, kb: 380, dir: this.facing, source: this, parryable: true });
          if (r) this.swingHit = true;
        }
        if (this.stateT >= A.sweep.active) { this.vx = 0; this.setState('sweepRecover'); }
        break;
      case 'sweepRecover':
        this.vx *= 0.85; if (this.stateT >= A.sweep.recover / k) this.setState('stalk');
        break;
      // --- thrust ---
      case 'thrustWindup':
        this.vx = -this.facing * 40; this.faceHero(game);
        if (this.stateT >= A.thrust.windup / k) { this.setState('thrust'); this.swingId = newId(); this.vx = this.facing * A.thrust.dash * k; }
        break;
      case 'thrust':
        if (!this.swingHit) {
          const r = game.strikeHero(attackBox(this, A.thrust.reach, 90), { id: this.swingId, dmg: A.thrust.dmg, kb: 360, dir: this.facing, source: this, parryable: true });
          if (r) this.swingHit = true;
        }
        if (this.stateT >= A.thrust.active) { this.vx = 0; this.setState('thrustRecover'); }
        break;
      case 'thrustRecover':
        this.vx *= 0.8; if (this.stateT >= A.thrust.recover / k) this.setState('stalk');
        break;
      // --- leap slam (phase 2) ---
      case 'leapWindup':
        this.vx = 0; this.faceHero(game);
        if (this.stateT >= A.leap.windup / k) {
          this.setState('leap');
          this.leapFromX = this.x; this.leapToX = Math.max(ARENA_X0 + 80, Math.min(ARENA_X1 - 80, h.x));
          this.leapDone = false;
        }
        break;
      case 'leap': {
        const p = Math.min(1, this.stateT / A.leap.air);
        this.x = this.leapFromX + (this.leapToX - this.leapFromX) * p;
        this.y = 430 - Math.sin(p * Math.PI) * 260;
        if (p >= 1 && !this.leapDone) {
          this.leapDone = true; this.y = 430;
          this.swingId = newId();
          game.emit('slam', { x: this.x, y: 430, big: true });
          const box = { x: this.x - A.leap.radius, y: 430 - 100, w: A.leap.radius * 2, h: 100 };
          game.strikeHero(box, { id: this.swingId, dmg: A.leap.dmg, kb: 500, dir: Math.sign(h.x - this.x) || 1, source: this, parryable: false });
          this.setState('leapRecover');
        }
        break;
      }
      case 'leapRecover':
        this.vx = 0; if (this.stateT >= A.leap.recover / k) this.setState('stalk');
        break;
      // --- veil fire (phase 2) ---
      case 'fireWindup':
        this.vx = 0; this.faceHero(game);
        if (this.stateT >= A.fire.windup / k) {
          this.setState('fireCast');
          for (let i = 0; i < A.fire.count; i++) {
            const fx = Math.max(ARENA_X0 + 40, Math.min(ARENA_X1 - 40, h.x + (i - 2) * 110 + (Math.random() - 0.5) * 40));
            game.spawnHazard({ x: fx, y: 430, delay: 0.7 + i * 0.22, active: 0.35, w: 70, h: 200, dmg: A.fire.dmg });
          }
        }
        break;
      case 'fireCast':
        if (this.stateT >= A.fire.recover / k) this.setState('stalk');
        break;
      case 'stagger':
        this.vx *= 0.88; if (this.stateT >= (this.staggerFor ?? 1)) this.setState('stalk');
        break;
      default: break;
    }
    // Keep inside the arena.
    this.x = Math.max(ARENA_X0 + 60, Math.min(ARENA_X1 - 60, this.x));
  }
}
