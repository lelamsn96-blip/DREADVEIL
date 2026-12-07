import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp, approach, overlaps, makeRng } from '../src/core/math.js';
import { Input } from '../src/core/input.js';
import { FixedLoop, STEP } from '../src/core/loop.js';
import { defaultSave, loadGame, saveGame, hasSave, sanitizeSave, SAVE_KEY } from '../src/core/save.js';

function memoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    _m: m,
  };
}

test('clamp and approach behave at the edges', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(approach(0, 10, 3), 3);
  assert.equal(approach(9, 10, 3), 10);
  assert.equal(approach(5, 0, 9), 0);
});

test('overlaps detects touching vs intersecting boxes', () => {
  const a = { x: 0, y: 0, w: 10, h: 10 };
  assert.equal(overlaps(a, { x: 5, y: 5, w: 10, h: 10 }), true);
  assert.equal(overlaps(a, { x: 10, y: 0, w: 5, h: 5 }), false);
});

test('rng is deterministic per seed', () => {
  const a = makeRng(42), b = makeRng(42), c = makeRng(43);
  const sa = [a(), a(), a()], sb = [b(), b(), b()];
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, [c(), c(), c()]);
});

test('input: pressed is consumed once, held persists, axis combines', () => {
  const i = new Input();
  i.press('attack');
  assert.equal(i.consume('attack'), true);
  assert.equal(i.consume('attack'), false);
  assert.equal(i.isHeld('attack'), true);
  i.press('left'); i.press('right');
  assert.equal(i.axis, 0);
  i.release('left');
  assert.equal(i.axis, 1);
  i.press('jump');
  i.endFrame();
  assert.equal(i.consume('jump'), false);
});

test('fixed loop runs the same number of steps regardless of frame rate', () => {
  let updates = 0;
  const loop = new FixedLoop(() => updates++, () => {});
  for (let i = 0; i < 120; i++) loop.advance(1 / 120); // one second at 120 Hz
  assert.ok(Math.abs(updates - 60) <= 1);
  updates = 0;
  const loop2 = new FixedLoop(() => updates++, () => {});
  for (let i = 0; i < 60; i++) loop2.advance(1 / 60);
  assert.ok(Math.abs(updates - 60) <= 1);
  assert.ok(STEP > 0);
});

test('fixed loop clamps a huge stall instead of spiralling', () => {
  let updates = 0;
  const loop = new FixedLoop(() => updates++, () => {});
  loop.advance(30);
  assert.ok(updates <= 16);
});

test('save: round trip keeps data', () => {
  const st = memoryStorage();
  const data = { ...defaultSave(), souls: 250, weaponLevel: 2, checkpoint: 'shrine' };
  assert.equal(saveGame(st, data), true);
  assert.equal(hasSave(st), true);
  const back = loadGame(st);
  assert.equal(back.souls, 250);
  assert.equal(back.weaponLevel, 2);
  assert.equal(back.checkpoint, 'shrine');
});

test('save: corrupt primary falls back to backup, then to defaults', () => {
  const st = memoryStorage();
  saveGame(st, { ...defaultSave(), souls: 10 });
  saveGame(st, { ...defaultSave(), souls: 20 });
  st.setItem(SAVE_KEY, '{not json');
  assert.equal(loadGame(st).souls, 10);
  st.setItem(SAVE_KEY + '.bak', 'garbage');
  assert.deepEqual(loadGame(st), defaultSave());
});

test('save: tampered values are clamped, wrong version rejected', () => {
  const s = sanitizeSave({ ...defaultSave(), souls: -5, weaponLevel: 999, maxHp: 'lots', settings: { quality: 'ultra', touchScale: 9 } });
  assert.equal(s.souls, 0);
  assert.equal(s.weaponLevel, 3);
  assert.equal(s.maxHp, 100);
  assert.equal(s.settings.quality, 'high');
  assert.equal(s.settings.touchScale, 1.5);
  assert.equal(sanitizeSave({ version: 99 }), null);
});

test('save: failing storage does not throw', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  assert.equal(saveGame(broken, defaultSave()), false);
  assert.deepEqual(loadGame(broken), defaultSave());
  assert.equal(hasSave(broken), false);
});
