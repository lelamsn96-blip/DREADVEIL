import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveQuality, Ring, LADDER } from '../src/core/perf.js';
import { makeLevel } from '../src/world/level.js';
import { Game } from '../src/game.js';
import { defaultSave, sanitizeSave } from '../src/core/save.js';

/** Feed `sec` seconds of frames at a fixed interval/work; returns every change that happened. */
function feed(aq, sec, intervalMs, workMs = 5) {
  const changes = [];
  for (let t = 0; t < sec * 1000; t += intervalMs) { const r = aq.sample(intervalMs, workMs); if (r) changes.push(r); }
  return changes;
}

test('ring: average and percentile over a rolling window', () => {
  const r = new Ring(4);
  [10, 20, 30, 40, 50].forEach((v) => r.push(v)); // 10 is overwritten
  assert.equal(r.n, 4);
  assert.equal(r.avg, 35);
  assert.equal(r.percentile(0.95), 50);
});

test('adaptive: steady 60 fps at top rung never changes anything', () => {
  const aq = new AdaptiveQuality();
  assert.deepEqual(feed(aq, 120, 16.7, 5), []);
  assert.equal(aq.index, LADDER.length - 1);
});

test('adaptive: ignores warm-up and a single stall or hitch', () => {
  const aq = new AdaptiveQuality();
  assert.deepEqual(feed(aq, 2, 60, 40), []); // slow but still in warm-up
  feed(aq, 10, 16.7);
  assert.equal(aq.sample(900, 5), null); // tab-switch sized gap is a stall, not slowness
  assert.equal(aq.stalls, 1);
  feed(aq, 10, 16.7);
  assert.equal(aq.index, LADDER.length - 1);
});

test('adaptive: sustained slowness steps down one rung at a time, with dwell between steps', () => {
  const aq = new AdaptiveQuality();
  const ch = feed(aq, 60, 40, 30); // 25 fps
  assert.ok(ch.length >= 2 && ch.length <= 4, `changes: ${ch.length}`);
  assert.ok(ch.every((c) => c.reason === 'slow'));
  for (let i = 0; i < ch.length; i++) assert.equal(ch[i].index, LADDER.length - 2 - i);
  assert.ok(aq.index >= 0);
});

test('adaptive: bottoms out and stays at the lowest rung', () => {
  const aq = new AdaptiveQuality();
  feed(aq, 600, 50, 40);
  assert.equal(aq.index, 0);
  assert.deepEqual(feed(aq, 60, 50, 40), []);
});

test('adaptive: climbs back only after long stable headroom, and not into a locked-out rung', () => {
  const aq = new AdaptiveQuality();
  feed(aq, 30, 40, 30);
  const down = aq.index;
  assert.ok(down < LADDER.length - 1);
  assert.deepEqual(feed(aq, 10, 16.7, 4), [], 'too soon to climb');
  const up = feed(aq, 60, 16.7, 4);
  assert.equal(up.length, 0, 'lockout holds the failed rung for 90 s');
  const later = feed(aq, 200, 16.7, 4);
  assert.ok(later.length >= 1 && later[0].reason === 'headroom');
});

test('adaptive: no flapping when the load is borderline (bounded changes over 10 minutes)', () => {
  const aq = new AdaptiveQuality();
  let n = 0;
  for (let t = 0; t < 600; t += 1) {
    const slow = Math.floor(t / 45) % 2 === 1; // alternate 45 s slow / 45 s fast
    n += feed(aq, 1, slow ? 40 : 16.7, slow ? 30 : 4).length;
  }
  assert.ok(n <= 14, `too many quality changes: ${n}`);
});

test('adaptive: disabled controller never changes', () => {
  const aq = new AdaptiveQuality(); aq.enabled = false;
  assert.deepEqual(feed(aq, 60, 50, 40), []);
});

test('adaptive: starting rung follows coarse device hints', () => {
  assert.equal(AdaptiveQuality.startFor({ deviceMemory: 2 }), 2);
  assert.equal(AdaptiveQuality.startFor({ hardwareConcurrency: 8, deviceMemory: 4 }), 4);
  assert.equal(AdaptiveQuality.startFor({}), 6);
});

test('hot path: level.solids() is cached and refreshed only when the gate toggles', () => {
  const lv = makeLevel();
  const a = lv.solids();
  assert.equal(lv.solids(), a);
  lv.setGate(true);
  const b = lv.solids();
  assert.notEqual(b, a);
  assert.equal(b.length, a.length + 1);
  lv.setGate(false);
  assert.equal(lv.solids().length, a.length);
});

test('hot path: allEnemies reuses one array and includes the boss', () => {
  const g = new Game(defaultSave(), null);
  const a = g.allEnemies();
  assert.equal(g.allEnemies(), a);
  assert.equal(a.length, g.enemies.length + 1);
  g.boss = null;
  assert.equal(g.allEnemies().length, g.enemies.length);
});

test('save: graphics setting accepts auto and rejects junk', () => {
  assert.equal(defaultSave().settings.quality, 'auto');
  assert.equal(sanitizeSave({ ...defaultSave(), settings: { quality: 'medium' } }).settings.quality, 'medium');
  assert.equal(sanitizeSave({ ...defaultSave(), settings: { quality: 'ultra' } }).settings.quality, 'auto');
});

test('benchmark: 60 s of simulated gameplay stays within a CPU budget in Node', () => {
  const g = new Game(defaultSave(), null); g.startGame();
  const input = { consume: () => false, isHeld: () => false, endFrame() {}, axis: 1 };
  const t0 = performance.now();
  for (let i = 0; i < 3600; i++) g.update(1 / 60, input);
  const per = (performance.now() - t0) / 3600;
  console.log(`# sim step avg ${per.toFixed(3)} ms (Node, desktop CPU; not an Android measurement)`);
  assert.ok(per < 2, `simulation step too slow: ${per} ms`);
});
