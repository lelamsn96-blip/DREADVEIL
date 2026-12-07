// Frame-time monitoring and automatic quality adaptation. Pure logic (no DOM), so it is unit-tested in Node.
//
// Design goals: react to sustained slowness, never to a single hitch; step down one rung at a time; step back
// up only after a long stable stretch; never oscillate (a rung that failed is locked out for a while).

export const LADDER = [
  { tier: 'low', res: 0.7 },
  { tier: 'low', res: 0.85 },
  { tier: 'low', res: 1 },
  { tier: 'medium', res: 0.85 },
  { tier: 'medium', res: 1 },
  { tier: 'high', res: 0.85 },
  { tier: 'high', res: 1 },
];

/** Fixed-size ring of recent samples with cheap average / percentile. No allocation after construction. */
export class Ring {
  constructor(size = 120) { this.buf = new Float32Array(size); this.n = 0; this.i = 0; this.tmp = new Float32Array(size); }
  push(v) { this.buf[this.i] = v; this.i = (this.i + 1) % this.buf.length; if (this.n < this.buf.length) this.n++; }
  clear() { this.n = 0; this.i = 0; }
  get avg() { if (!this.n) return 0; let s = 0; for (let k = 0; k < this.n; k++) s += this.buf[k]; return s / this.n; }
  percentile(p) {
    if (!this.n) return 0;
    const a = this.tmp.subarray(0, this.n); a.set(this.buf.subarray(0, this.n)); a.sort();
    return a[Math.min(this.n - 1, Math.floor(this.n * p))];
  }
}

export const DEFAULTS = {
  warmupSec: 3,        // ignore load / JIT warm-up
  windowSec: 1,        // evaluate once per second
  slowAvgMs: 21,       // average interval above this (below ~48 fps) counts as a slow window
  slowP95Ms: 38,       // ...or 95th percentile above this
  downAfter: 3,        // consecutive slow windows before stepping down
  fastAvgMs: 17.8,     // average interval under this (~56+ fps) counts as a fast window
  fastWorkMs: 9,       // ...and CPU work per frame below this, i.e. real headroom
  upAfter: 20,         // consecutive fast windows before trying a step up
  minDwellSec: 15,     // minimum time between any two changes
  lockoutSec: 90,      // after stepping down from rung N, do not climb back to N for this long
  maxUps: 6,           // total climb attempts per session, bounds worst-case flapping
  stallMs: 250,        // intervals longer than this are tab switches / pauses, not performance
};

export class AdaptiveQuality {
  constructor(opts = {}) {
    this.o = { ...DEFAULTS, ...opts };
    this.index = Math.min(LADDER.length - 1, Math.max(0, opts.start ?? LADDER.length - 1));
    this.enabled = true;
    this.interval = new Ring(180);
    this.work = new Ring(180);
    this.clock = 0; this.windowT = 0; this.lastChange = -Infinity;
    this.slowRun = 0; this.fastRun = 0; this.ups = 0;
    this.lockedUntil = new Map(); // rung index -> clock time until which climbing into it is forbidden
    this.stalls = 0; this.hitches = 0; this.frames = 0;
  }

  get level() { return LADDER[this.index]; }

  /** Pick a starting rung from coarse device hints (all optional; unknown means assume mid-range). */
  static startFor(hints = {}) {
    const mem = hints.deviceMemory, cores = hints.hardwareConcurrency;
    if ((mem && mem <= 2) || (cores && cores <= 4)) return 2;
    if ((mem && mem <= 4) || (cores && cores <= 6)) return 4;
    return 6;
  }

  /**
   * Feed one rendered frame: `intervalMs` since the previous frame, `workMs` CPU time spent in update+draw.
   * Returns `{ index, tier, res, reason }` when the level changed, otherwise null.
   */
  sample(intervalMs, workMs = 0) {
    if (!this.enabled) return null;
    const s = intervalMs / 1000;
    this.clock += s;
    if (intervalMs > this.o.stallMs) { this.stalls++; this.slowRun = 0; this.fastRun = 0; this.windowT = 0; this.interval.clear(); this.work.clear(); return null; }
    if (this.clock < this.o.warmupSec) return null;
    this.frames++;
    if (intervalMs > 50) this.hitches++;
    this.interval.push(intervalMs); this.work.push(workMs);
    this.windowT += s;
    if (this.windowT < this.o.windowSec) return null;
    this.windowT = 0;

    const avg = this.interval.avg, p95 = this.interval.percentile(0.95), work = this.work.avg;
    const slow = avg > this.o.slowAvgMs || p95 > this.o.slowP95Ms;
    const fast = !slow && avg < this.o.fastAvgMs && work < this.o.fastWorkMs;
    this.slowRun = slow ? this.slowRun + 1 : 0;
    this.fastRun = fast ? this.fastRun + 1 : 0;
    this.interval.clear(); this.work.clear();

    const dwellOk = this.clock - this.lastChange >= this.o.minDwellSec;
    if (this.slowRun >= this.o.downAfter && dwellOk && this.index > 0) return this.move(-1, 'slow');
    if (this.fastRun >= this.o.upAfter && dwellOk && this.index < LADDER.length - 1 && this.ups < this.o.maxUps) {
      if ((this.lockedUntil.get(this.index + 1) ?? 0) > this.clock) return null;
      this.ups++;
      return this.move(+1, 'headroom');
    }
    return null;
  }

  move(dir, reason) {
    if (dir < 0) this.lockedUntil.set(this.index, this.clock + this.o.lockoutSec);
    this.index += dir;
    this.lastChange = this.clock; this.slowRun = 0; this.fastRun = 0;
    return { index: this.index, ...this.level, reason };
  }

  /** Snapshot for the debug overlay and for benchmark logs. */
  stats() {
    return { index: this.index, ...this.level, frames: this.frames, stalls: this.stalls, hitches: this.hitches, ups: this.ups };
  }
}
