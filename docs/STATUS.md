# DREADVEIL status

Last updated: 2026-12-08

See [AUDIT.md](AUDIT.md) for the technical audit and [ROADMAP.md](ROADMAP.md) for the staged plan.

## Milestones

| Stage | State |
|---|---|
| M0-M4 foundation, hero combat, 3 enemies, 2-phase boss, shrine, saves | Done (Node tests) |
| S1 performance foundation | Done: frame-time monitor, automatic quality + resolution scale, hot-path allocation removed, 13 new tests |
| V1 visual overhaul: art direction + prototype (hero rig, 3 biome worlds) | Done, see ART_DIRECTION.md and visual/comparison_prototype.png |
| V2-V7 enemies, FX, UI, optimization | Planned |
| S2 settings and mobile shell | Paused behind visual work |

## Verified so far

- 40 automated Node tests pass (`npm test`).
- Game boots and runs in headless desktop Chrome at an 844x390 viewport with touch enabled; adaptive quality engages. 
- Simulation step costs about 0.03 ms in Node on a desktop CPU. This is **not** an Android measurement.

## Not verified

- No real Android device or phone browser has been used. No FPS or memory figures exist for any phone.
- Adaptive-quality thresholds are reasoned defaults, validated only with synthetic frame traces. They need tuning from real-device logs (`console.info '[dreadveil] quality ->'` lines).
- The GitHub Pages deploy job succeeds in CI; the live URL has not been opened from the build environment.

## Placeholders

Characters are procedural vector art with one appearance; one region; one boss. See the audit for the full gap list.
