# DREADVEIL roadmap

Rule for every stage: tests pass, performance checked, change committed. Nothing is marked done without evidence.

| Stage | Goal | Status |
|---|---|---|
| S1 | Performance foundation: frame-time monitor, automatic quality + resolution scale with hysteresis, remove hot-path allocation, tests | In progress |
| S2 | Settings and mobile shell: screen-shake slider, fullscreen button, adjustable touch layout, audio-resume on interruption, load-failure screen | Planned |
| S3 | Data-driven item system: item/weapon/armor definitions, rarity, inventory, equipment slots, save schema v2 with migration from v1 | Planned |
| S4 | Weapon families: dagger, spear, axe, greatsword, staff with distinct combos; weapon upgrade at blacksmith | Planned |
| S5 | Character rendering: male/female body variants, layered equipment drawn from item data, pre-rendered sprite cache | Planned |
| S6 | Loot, currency, materials, chests, crafting, potions | Planned |
| S7 | NPCs, dialogue, shop, blacksmith, quest system (main + side), journal UI | Planned |
| S8 | Skills and skill tree (cooldowns, resource), XP and levels | Planned |
| S9 | World expansion: area streaming, 3+ new biomes, map screen, hazards, puzzles, secrets, weather | Planned |
| S10 | Enemy families and 2-3 more bosses with distinct phases and arenas | Planned |
| S11 | Audio/FX pass: richer music layers, ambience per area, impact FX, quality-scaled | Planned |
| S12 | Achievements, balance, QA pass, profiling on a real Android device (user-supplied numbers), release | Planned |

## Technology decisions

- **Renderer**: stay on Canvas 2D through S5; re-evaluate WebGL 2 after real-device profiling. Add WebGPU only with feature detection and a working fallback.
- **Dependencies**: none so far. Any library must be checked for architecture fit, Android browser support, license and measured size/cost before adoption.
- **Assets**: procedural / original only. No proprietary assets. Generated art tooling is available but optional.
- **Performance targets**: 60 FPS on capable devices; stable 30+ FPS floor on weak ones via adaptive quality. Targets, not claims.
