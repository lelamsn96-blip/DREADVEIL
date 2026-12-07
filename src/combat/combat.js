// Shared combat data and helpers. Times are in seconds, distances in world pixels.

export const ATTACKS = {
  atk1: { windup: 0.07, active: 0.09, recover: 0.17, dmg: 14, reach: 84, height: 98, kb: 150, lunge: 150, stam: 9, poise: 12 },
  atk2: { windup: 0.06, active: 0.09, recover: 0.18, dmg: 16, reach: 88, height: 98, kb: 170, lunge: 160, stam: 9, poise: 14 },
  atk3: { windup: 0.11, active: 0.13, recover: 0.32, dmg: 28, reach: 104, height: 106, kb: 360, lunge: 220, stam: 14, poise: 34 },
  heavy: { windup: 0.4, active: 0.14, recover: 0.46, dmg: 46, reach: 118, height: 112, kb: 440, lunge: 260, stam: 26, poise: 80, guardBreak: true },
  air: { windup: 0.05, active: 0.15, recover: 0.16, dmg: 16, reach: 88, height: 110, kb: 160, lunge: 0, stam: 9, poise: 14 },
};

export const COMBO = ['atk1', 'atk2', 'atk3'];
export const PARRY_WINDOW = 0.15;

export const WEAPONS = ['Rustbrand', 'Ashfang', 'Gravewhisper', 'Dreadveil Edge'];
export const ARMORS = ["Wanderer's Rags", 'Tarnished Mail', 'Veilguard Plate', 'Dreadforged Harness'];
export const MAX_UPGRADE = 3;
export const UPGRADE_COST = [50, 80, 120]; // cost to go from level n to n+1

export const weaponMult = (level) => 1 + 0.2 * level;
export const armorReduction = (level) => 0.09 * level;
export const armorHp = (level) => 15 * level;
export const upgradeCost = (level) => (level >= MAX_UPGRADE ? Infinity : UPGRADE_COST[level]);

/** World-space box for an attack made by `owner` (needs x, y feet, facing). */
export function attackBox(owner, reach, height, yOffset = 0) {
  const x = owner.facing > 0 ? owner.x : owner.x - reach;
  return { x, y: owner.y - height - yOffset, w: reach, h: height };
}

export function hurtbox(e) {
  return { x: e.x - e.w / 2, y: e.y - e.h, w: e.w, h: e.h };
}

let nextId = 1;
export const newId = () => nextId++;
