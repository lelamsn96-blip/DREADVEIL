// Browser entry point: wires storage, input, game, renderer, UI and audio together and runs the fixed-step loop.
import { FixedLoop } from './core/loop.js';
import { Input, bindKeyboard } from './core/input.js';
import { loadGame } from './core/save.js';
import { Game } from './game.js';
import { Renderer } from './render/renderer.js';
import { UI } from './ui/ui.js';
import { Audio } from './audio/audio.js';

const canvas = document.getElementById('game');
let storage = null;
try { storage = window.localStorage; storage.getItem('x'); } catch { storage = null; }

const input = new Input();
const audio = new Audio();
let game, renderer, ui;

function boot(save) {
  game = new Game(save, storage);
  renderer = new Renderer(canvas, game);
  ui = new UI(game, input, audio, renderer);
  ui.onNewGame = (fresh) => { boot(fresh); };
  audio.enabled = game.save.settings.sound;
  audio.attach(game);
  renderer.resize(window.innerWidth, window.innerHeight);
  renderer.applyQuality(game.save.settings.quality);
  renderer.onQualityChange = (r) => console.info('[dreadveil] quality ->', r.tier, 'x' + r.res, '(' + r.reason + ')');
  window.__dreadveil = { game, input, ui, renderer };
}
boot(loadGame(storage || { getItem: () => null }));

bindKeyboard(window, input);
window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (game.scene === 'title' && (e.code === 'Enter' || e.code === 'Space')) { ui.actions().start(); }
  if (game.scene === 'dead' && game.deadT > 1.4 && (e.code === 'Enter' || e.code === 'KeyJ')) game.respawn();
  if (game.menu === 'shrine' && (e.code === 'Escape' || e.code === 'KeyE')) game.closeMenu();
  else if (game.menu === 'pause' && e.code === 'Escape') game.menu = null;
});

// Pointer events handle touch and mouse with one code path and support multi-touch.
function logical(e) { return renderer.toLogical(e.clientX, e.clientY); }
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch {} const p = logical(e); ui.pointerDown(e.pointerId, p.x, p.y); });
canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') { const p = logical(e); ui.pointerMove(e.pointerId, p.x, p.y); } });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, (e) => ui.pointerUp(e.pointerId));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('resize', () => renderer.resize(window.innerWidth, window.innerHeight));
window.addEventListener('orientationchange', () => setTimeout(() => renderer.resize(window.innerWidth, window.innerHeight), 200));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { ui.releaseAll(); if (game.scene === 'play' && !game.menu && !game.hero.dead) game.menu = 'pause'; game.persist(); audio.music(false); }
  else if (game.scene === 'play') audio.music(game.save.settings.sound);
});
window.addEventListener('pagehide', () => game.persist());
window.addEventListener('blur', () => ui.releaseAll());

let saveTimer = 0;
const loop = new FixedLoop(
  (dt) => {
    game.update(dt, input);
    saveTimer += dt;
    if (saveTimer > 20 && game.scene === 'play') { saveTimer = 0; game.persist(); }
    if (game.scene === 'play' && game.bossFight && audio.intensity < 0.5) audio.setIntensity(0.8);
  },
  () => renderer.draw(ui)
);
loop.onFrame = (interval, work) => renderer.onFrame(interval, work);
loop.start();
