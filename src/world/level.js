// The single DREADVEIL region: "The Sunken Reliquary", three connected areas on one long path.
//   A  Ashen Gate        x 0..2900     ruined outer wall, easy enemies, teaches the basics
//   B  Sunken Cloister   x 2900..5900  platforming, casters, shield knights, a hidden relic alcove, the shrine
//   C  Warden's Hall     x 5900..8400  fog gate and the boss arena
// All geometry is plain data so physics, AI and tests can run without a browser.

import { makeRng } from '../core/math.js';

export const GROUND_Y = 430;
export const LEVEL_W = 8400;
export const SHRINE_X = 5780;
export const BOSS_TRIGGER_X = 6620;
export const GATE_X = 6420;
export const ARENA_X0 = 6450;
export const ARENA_X1 = 8230;
export const FALL_Y = 780;

export function makeLevel() {
  const ground = [
    { x: -200, y: GROUND_Y, w: 1600, h: 400 },
    { x: 1550, y: GROUND_Y, w: 1350, h: 400 },
    { x: 3080, y: GROUND_Y, w: 5420, h: 400 },
  ];
  const blocks = [
    { x: 2100, y: 372, w: 90, h: 60, kind: 'stub' },
    { x: 4400, y: 360, w: 120, h: 80, kind: 'wall' },
  ];
  const platforms = [
    { x: 760, y: 350, w: 140, h: 14 },
    { x: 1240, y: 335, w: 120, h: 14 },
    { x: 2960, y: 395, w: 60, h: 14 },
    { x: 3600, y: 340, w: 150, h: 14 },
    { x: 3900, y: 300, w: 150, h: 14 },
    // Hidden alcove path to the relic chest.
    { x: 4540, y: 350, w: 110, h: 14 },
    { x: 4690, y: 275, w: 110, h: 14 },
    { x: 4560, y: 200, w: 130, h: 14 },
  ];
  const walls = [
    { x: -260, y: -200, w: 60, h: 1000, active: true, id: 'west' },
    { x: ARENA_X1, y: -200, w: 200, h: 1000, active: true, id: 'east' },
    { x: GATE_X, y: -200, w: 36, h: 640, active: false, id: 'gate' },
  ];

  const spawns = [
    // Area A
    { type: 'thrall', x: 700 }, { type: 'thrall', x: 1050 }, { type: 'caster', x: 1320, hover: 100 },
    { type: 'thrall', x: 1850 }, { type: 'thrall', x: 2300 }, { type: 'caster', x: 2650, hover: 105 },
    // Area B
    { type: 'thrall', x: 3400 }, { type: 'caster', x: 3980, hover: 100 },
    { type: 'bulwark', x: 4150 }, { type: 'thrall', x: 4750 }, { type: 'caster', x: 4960, hover: 105 },
    { type: 'bulwark', x: 5300 }, { type: 'thrall', x: 5520 },
  ];

  const rng = makeRng(1337);
  const torches = [];
  for (let x = 380; x < ARENA_X1; x += 360 + Math.floor(rng() * 120)) {
    torches.push({ x, y: GROUND_Y - 150 - Math.floor(rng() * 40), phase: rng() * 6.28 });
  }
  const pillars = [];
  for (let x = 200; x < LEVEL_W; x += 260 + Math.floor(rng() * 320)) {
    pillars.push({ x, h: 120 + Math.floor(rng() * 160), broken: rng() < 0.5, w: 34 + Math.floor(rng() * 14) });
  }

  // Cached solid list: rebuilt only when a wall toggles, never per physics call.
  let solidCache = null;
  const rebuild = () => { solidCache = ground.concat(blocks, walls.filter((w) => w.active)); };
  rebuild();

  return {
    width: LEVEL_W,
    ground, blocks, platforms, walls, spawns, torches, pillars,
    shrine: { x: SHRINE_X, y: GROUND_Y },
    chest: { x: 4620, y: 200 },
    bossSpawn: { x: 7700, y: GROUND_Y },
    startX: 140,
    /** Everything that blocks horizontally and from below: ground, blocks and any active wall. */
    solids() {
      return solidCache;
    },
    setGate(closed) {
      walls.find((w) => w.id === 'gate').active = closed;
      rebuild();
    },
    section(x) {
      return x < 2900 ? 'Ashen Gate' : x < 5900 ? 'Sunken Cloister' : "Warden's Hall";
    },
  };
}

/**
 * Moves a physics body {x (centre), y (feet), w, h, vx, vy} and resolves collisions.
 * Sets e.onGround, e.hitWall. Horizontal first, then vertical.
 */
export function moveEntity(e, dt, level) {
  const hw = e.w / 2;
  const solids = level.solids();
  e.hitWall = false;

  e.x += e.vx * dt;
  for (const s of solids) {
    if (e.x + hw > s.x && e.x - hw < s.x + s.w && e.y > s.y + 0.5 && e.y - e.h < s.y + s.h) {
      if (e.vx > 0 || (e.vx === 0 && e.x < s.x + s.w / 2)) e.x = s.x - hw;
      else e.x = s.x + s.w + hw;
      e.vx = 0;
      e.hitWall = true;
    }
  }

  const prevY = e.y;
  e.y += e.vy * dt;
  e.onGround = false;
  if (e.vy >= 0) {
    let best = null;
    const test = (s) => {
      if (e.x + hw > s.x && e.x - hw < s.x + s.w && prevY <= s.y + 0.5 && e.y >= s.y) {
        if (!best || s.y < best.y) best = s;
      }
    };
    solids.forEach(test);
    level.platforms.forEach(test);
    if (best) {
      e.y = best.y;
      e.vy = 0;
      e.onGround = true;
      e.ground = best;
    }
  } else {
    for (const s of solids) {
      if (e.x + hw > s.x && e.x - hw < s.x + s.w && prevY - e.h >= s.y + s.h - 0.5 && e.y - e.h < s.y + s.h) {
        e.y = s.y + s.h + e.h;
        e.vy = 0;
      }
    }
  }
}

/** True if there is floor (ground, block or platform) at world x within `reach` below `y`. */
export function hasFloorAt(level, x, y, reach = 90) {
  const test = (s) => x >= s.x && x <= s.x + s.w && s.y >= y - 4 && s.y <= y + reach;
  return level.solids().some(test) || level.platforms.some(test);
}
