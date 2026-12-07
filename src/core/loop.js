// Fixed-timestep loop: simulation always advances in 1/60 s steps regardless of display refresh rate,
// so combat timing is identical on 60 Hz, 90 Hz and 120 Hz Android screens.

export const STEP = 1 / 60;
const MAX_FRAME = 0.25; // Clamp huge gaps (tab switch) so we never run hundreds of steps at once.

export class FixedLoop {
  constructor(update, render) {
    this.update = update;
    this.render = render;
    this.acc = 0;
    this.last = null;
    this.running = false;
    this._raf = null;
    this.onFrame = null; // (intervalMs, workMs) after each rendered frame, used for adaptive quality
  }
  /** Advance by `dt` real seconds. Returns number of simulation steps executed. Exposed for tests. */
  advance(dt) {
    this.acc += Math.min(dt, MAX_FRAME);
    let steps = 0;
    while (this.acc >= STEP) {
      this.update(STEP);
      this.acc -= STEP;
      steps++;
    }
    this.render(this.acc / STEP);
    return steps;
  }
  start(raf = requestAnimationFrame, now = () => performance.now()) {
    this.running = true;
    this.last = null;
    const tick = () => {
      if (!this.running) return;
      const t = now() / 1000;
      if (this.last !== null) {
        const w0 = now();
        this.advance(t - this.last);
        if (this.onFrame) this.onFrame((t - this.last) * 1000, now() - w0);
      }
      this.last = t;
      this._raf = raf(tick);
    };
    this._raf = raf(tick);
  }
  stop() {
    this.running = false;
  }
}
