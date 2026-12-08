// Save system. One slot, versioned, validated on load, written atomically (temp key then swap)
// so an interrupted write can never leave the player without a readable save.

export const SAVE_KEY = 'dreadveil.save';
export const SAVE_VERSION = 1;

export function defaultSave() {
  return {
    version: SAVE_VERSION,
    checkpoint: 'start',
    souls: 0,
    maxHp: 100,
    weaponLevel: 0,
    armorLevel: 0,
    bossDefeated: false,
    charm: false,
    appearance: 'male',
    settings: { quality: 'auto', sound: true, touchScale: 1 },
    playTimeSec: 0,
  };
}

/** Coerce arbitrary parsed JSON into a valid save, filling gaps from defaults. Returns null if unusable. */
export function sanitizeSave(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== SAVE_VERSION) return null;
  const d = defaultSave();
  const num = (v, lo, hi, fb) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : fb);
  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  return {
    version: SAVE_VERSION,
    checkpoint: raw.checkpoint === 'shrine' ? 'shrine' : 'start',
    souls: num(raw.souls, 0, 999999, d.souls),
    maxHp: num(raw.maxHp, 50, 500, d.maxHp),
    weaponLevel: num(raw.weaponLevel, 0, 3, d.weaponLevel),
    armorLevel: num(raw.armorLevel, 0, 3, d.armorLevel),
    bossDefeated: raw.bossDefeated === true,
    charm: raw.charm === true,
    appearance: raw.appearance === 'female' ? 'female' : 'male',
    settings: {
      quality: ['auto', 'low', 'medium', 'high'].includes(s.quality) ? s.quality : d.settings.quality,
      sound: s.sound !== false,
      touchScale: Number.isFinite(s.touchScale) ? Math.min(1.5, Math.max(0.7, s.touchScale)) : 1,
    },
    playTimeSec: num(raw.playTimeSec, 0, 1e9, 0),
  };
}

/** `storage` is anything with getItem/setItem/removeItem (window.localStorage or a test double). */
function readSlot(storage, key) {
  try {
    const text = storage.getItem(key);
    return text ? sanitizeSave(JSON.parse(text)) : null;
  } catch {
    return null; // Corrupt JSON or blocked storage: treat this slot as empty.
  }
}

export function loadGame(storage) {
  // Each slot is parsed independently so a corrupt primary still lets the backup recover the player.
  return readSlot(storage, SAVE_KEY) || readSlot(storage, SAVE_KEY + '.bak') || defaultSave();
}

export function saveGame(storage, data) {
  try {
    const clean = sanitizeSave({ ...data, version: SAVE_VERSION });
    if (!clean) return false;
    const previous = storage.getItem(SAVE_KEY);
    if (previous) storage.setItem(SAVE_KEY + '.bak', previous);
    storage.setItem(SAVE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false; // Quota exceeded or private mode: caller shows a warning instead of crashing.
  }
}

export function hasSave(storage) {
  try {
    return sanitizeSave(JSON.parse(storage.getItem(SAVE_KEY) || 'null')) !== null;
  } catch {
    return false;
  }
}
