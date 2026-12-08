import test from 'node:test';
import assert from 'node:assert/strict';
import { heroPose, swordPose, ik, RIG } from '../src/render/gfx/pose.js';
import { biomeWeights } from '../src/render/gfx/world.js';
import { ATTACKS } from '../src/combat/combat.js';
import { mixHex, ramp } from '../src/render/gfx/paint.js';
import { sanitizeSave, defaultSave } from '../src/core/save.js';

const mk = (state, o = {}) => ({ state, anim: 0.4, stateT: 0, vx: 0, vy: 0, atk: null, atkName: null, weaponLevel: 0, armorLevel: 0, invulnT: 0, deathT: 0, ...o });

test('pose: every state yields finite joints within leg reach', () => {
  const atk = (n, t) => mk(n, { atk: ATTACKS[n], atkName: n, stateT: t });
  const all = ['idle', 'run', 'jump', 'fall', 'dodge', 'block', 'hurt', 'heal', 'dead'].map((s) => mk(s)).concat([atk('atk1', 0.03), atk('atk1', 0.1), atk('atk3', 0.2), atk('heavy', 0.3), atk('heavy', 0.55), atk('air', 0.1)]);
  for (const h of all) {
    const P = heroPose(h);
    for (const v of [P.hipY, P.torsoRot, P.footF.x, P.footF.y, P.footB.x, P.footB.y, P.weaponAng]) assert.ok(Number.isFinite(v), h.state);
    assert.ok(Math.hypot(P.footF.x, P.footF.y - P.hipY) < RIG.thigh + RIG.shin + 14, `${h.state} foot unreachable`);
  }
});

test('pose: attack anticipation leans back, strike leans forward, and tracks swordPose', () => {
  const a = (t) => mk('atk1', { atk: ATTACKS.atk1, atkName: 'atk1', stateT: t });
  assert.ok(heroPose(a(0.06)).torsoRot < 0);
  assert.ok(heroPose(a(0.13)).torsoRot > 0);
  assert.equal(swordPose(a(0.12)).phase, 'act');
  assert.equal(swordPose(mk('idle')), null);
});

test('pose: run cycle alternates feet and is periodic', () => {
  const f = (t) => heroPose(mk('run', { anim: t })).footF.x;
  assert.ok(Math.abs(f(0.1) - f(0.1 + (2 * Math.PI) / 13)) < 1e-6);
  assert.ok(f(0.12) * f(0.12 + Math.PI / 13) < 0);
});

test('ik: reaches target when possible and clamps when out of reach', () => {
  const j = ik(0, 0, 10, 40, 23, 24, 1);
  assert.ok(Math.abs(j.ex - 10) < 1e-6 && Math.abs(j.ey - 40) < 1e-6);
  const far = ik(0, 0, 0, 200, 23, 24, 1);
  assert.ok(Math.hypot(far.ex, far.ey) <= 47);
});

test('biome weights sum to 1 and follow the level layout', () => {
  for (const x of [0, 1500, 2900, 3000, 3200, 5500, 5900, 7000]) assert.ok(Math.abs(biomeWeights(x).reduce((a, b) => a + b) - 1) < 1e-9);
  assert.ok(biomeWeights(500)[0] > 0.99); assert.ok(biomeWeights(4400)[1] > 0.99); assert.ok(biomeWeights(7500)[2] > 0.99);
});

test('palette: ramps are valid hex, including 3-digit input; appearance persists safely', () => {
  assert.match(mixHex('#000', '#ffffff', 0.5), /^#[0-9a-f]{6}$/);
  for (const v of Object.values(ramp('#7a8090'))) assert.match(v, /^#[0-9a-f]{6}$/);
  assert.equal(defaultSave().appearance, 'male');
  assert.equal(sanitizeSave({ ...defaultSave(), appearance: 'female' }).appearance, 'female');
  assert.equal(sanitizeSave({ ...defaultSave(), appearance: 'robot' }).appearance, 'male');
});
