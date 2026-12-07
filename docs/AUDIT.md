# DREADVEIL technical audit

Audited: 2026-12-08, commit `c4209a8` (M1-M4). Nothing here has been tested on a real Android device.

## What exists and works (preserve)

| Area | State |
|---|---|
| Architecture | Plain ES modules, no bundler, no dependencies. Simulation (`game.js`, `hero`, `enemies`, `bosses`, `combat`, `world`) has no DOM access and runs in Node. Rendering/UI/audio are separate. This split is the project's best asset. |
| Loop | Fixed 60 Hz simulation step with accumulator and stall clamp (identical combat on 60/90/120 Hz screens). |
| Combat | 3-hit combo, heavy, air attack, dodge i-frames, block, 0.15 s parry, stamina, hit-stop, input buffering, coyote time. |
| Enemies | Thrall, Veilcaster (flying, parryable orb), Bulwark (shield). Telegraphed attacks. |
| Boss | Hollow Warden, two phases, 5 attacks, arena gate. |
| World | One 8400 px region, 3 areas, platforms, a hidden relic alcove, 1 shrine/checkpoint, fall pit. |
| Progression | Souls, weapon and armor upgrade 0-3, flask count, corpse-run soul stain. |
| Save | Versioned, sanitized, primary + `.bak` slot, survives blocked storage. Saves on shrine, boss kill, upgrade, tab hide, `pagehide`, every 20 s. |
| Touch | Pointer-events multi-touch, 3 size presets, rotate-to-landscape overlay, `touch-action:none`, releases inputs on blur/hide, auto-pause when hidden. |
| Audio | Fully procedural WebAudio (drone music, SFX), no asset downloads. |
| Tests / CI | 21 Node tests (all pass). GitHub Actions runs tests, builds `dist/`, deploys to Pages. Last run succeeded. |

## Rendering

Canvas 2D at logical 960x540, letterboxed, scaled by `devicePixelRatio` (capped 2.0, or 1.25 on Low). Characters are drawn procedurally with vector limbs and IK (`render/art.js`); backdrops are pre-rendered layer canvases. Quality tiers (`fx.js: QUALITY`) toggle particles/fog/lights/shadows/bloom, selected **manually only**.

WebGL/WebGPU is **not** justified yet: the scene is a few dozen sprites and a particle cap of 450. Canvas 2D on a mid-range Android phone is limited by fill rate (full-screen fog, light-mask and vignette passes at devicePixelRatio 2) and by garbage collection, not by draw-call count. The cheapest wins are resolution scaling, removing per-frame allocation and caching gradients. WebGL 2 remains the planned step if profiling on a real device shows Canvas 2D cannot hold 60 FPS after those fixes; WebGPU only behind feature detection with the WebGL path as default. WebAssembly has no hot loop that would benefit today.

## Findings

Severity: **H** blocks the stated goals, **M** noticeable, **L** polish.

### Performance / stability
1. **H** No automatic quality adaptation, no frame-time or memory monitoring. (Addressed in stage 1.)
2. **H** `level.solids()` allocates a new array (`concat` + `filter`) on every call, and is called by every entity's physics every step. Constant GC pressure on mobile. (Stage 1.)
3. **M** `game.allEnemies()` allocates per call and is called per frame in hit resolution; `{...hit}` is spread per enemy per step. (Stage 1.)
4. **M** Many `createRadialGradient` calls per frame (torches, shrine, chest, orbs, glow) rather than pre-rendered sprites. Candidate for caching.
5. **M** Particle objects are created with `push` and `splice`, not pooled.
6. **M** Resolution scale is a one-time `devicePixelRatio` cap; no dynamic scaling.
7. **L** `Math.random()` used in AI/FX, so runs are not reproducible; tests tolerate this but balance tests cannot be exact.
8. **L** `projectile` ground check hard-codes `430`/`520` instead of using level data.

### Gameplay / content (large gaps against the brief)
9. **H** One region, one boss, three enemy types. No inventory, equipment slots, loot, rarity, materials, crafting, shops, NPCs, quests, skills, achievements, map, secrets beyond one chest.
10. **H** Weapons: one sword with 4 upgrade levels. No dagger/spear/axe/heavy/magic weapon types.
11. **H** Character art is procedural vector figures with a single appearance. No male/female selection, no visible equipment changes.
12. **M** Save schema has no inventory, quests, flags or per-area state; the soul stain and opened chests are not persisted across a browser refresh.
13. **M** Enemies all respawn at every checkpoint rest and every death; there is no persistent world state.

### Mobile
14. **M** Touch layout has 3 scale presets only; no per-button repositioning. No fullscreen button, no `manifest`/PWA, no wake lock.
15. **M** Auto-pause on `visibilitychange` exists, but audio context resume after an OS interruption is not verified.
16. **M** UI is drawn on the canvas; no text scaling or accessibility; screen-shake intensity is not adjustable.

### Tests / CI
17. **M** Node tests cover logic only. No tests for renderer/UI layout, touch hit-testing across screen sizes, load failure recovery, or performance.
18. **L** CI emits Node 20 deprecation warnings from action versions.
19. **L** GitHub Pages deploy job succeeded, but the live URL could not be opened from this sandbox, so it is **unverified** here.

## Not tested

No real Android device, no real browser run, no measured FPS or memory. Everything above about runtime behaviour is from reading code and running Node tests.
