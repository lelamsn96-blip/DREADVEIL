// M0 foundation entry point: boots the canvas, fixed-step loop and input.
// Gameplay arrives in M1+; this screen is intentionally a boot screen, not the game.
import { FixedLoop } from './core/loop.js';
import { Input, bindKeyboard } from './core/input.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input();
bindKeyboard(window, input);

const W = 960, H = 540; // Logical resolution, scaled to any screen.
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

let t = 0;
const loop = new FixedLoop(
  (dt) => { t += dt; input.endFrame(); },
  () => {
    const s = Math.min(canvas.width / W, canvas.height / H);
    ctx.setTransform(s, 0, 0, s, (canvas.width - W * s) / 2, (canvas.height - H * s) / 2);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d0a16'); g.addColorStop(1, '#1b1020');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#c9b98f'; ctx.textAlign = 'center';
    ctx.font = '64px Georgia, serif'; ctx.fillText('DREADVEIL', W / 2, H / 2);
    ctx.font = '18px Georgia, serif'; ctx.fillStyle = '#7d7390';
    ctx.fillText('Foundation build (M0) - gameplay lands in the next milestones', W / 2, H / 2 + 40);
  }
);
loop.start();
