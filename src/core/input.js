// Unified input state. Keyboard and touch both write into the same `held` set and one-shot `pressed`
// set, so the game logic never cares which device produced an action.

export const ACTIONS = ['left', 'right', 'jump', 'attack', 'heavy', 'dodge', 'block', 'interact', 'heal', 'pause'];

export class Input {
  constructor() {
    this.held = new Set();
    this.pressed = new Set();
  }
  press(action) {
    if (!this.held.has(action)) this.pressed.add(action);
    this.held.add(action);
  }
  release(action) {
    this.held.delete(action);
  }
  isHeld(action) {
    return this.held.has(action);
  }
  /** True once per press; consumed by the reader. */
  consume(action) {
    return this.pressed.delete(action);
  }
  /** Call at the end of every simulation step to drop un-consumed taps. */
  endFrame() {
    this.pressed.clear();
  }
  get axis() {
    return (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0);
  }
}

export const KEY_MAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
  KeyJ: 'attack', KeyK: 'heavy', KeyL: 'dodge', ShiftLeft: 'dodge',
  KeyI: 'block', KeyE: 'interact', KeyH: 'heal', KeyQ: 'heal', Escape: 'pause',
};

export function bindKeyboard(target, input) {
  const down = (e) => {
    const a = KEY_MAP[e.code];
    if (a) { input.press(a); e.preventDefault(); }
  };
  const up = (e) => {
    const a = KEY_MAP[e.code];
    if (a) input.release(a);
  };
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  return () => {
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
  };
}
