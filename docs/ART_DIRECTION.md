# DREADVEIL art direction and pipeline

## Identity
"Ink and moonlight": a dark fantasy world lit by a cold moon and small warm fires. Original designs only; Grimvalor-class presentation is the quality bar, not a source of shapes.

- **Shapes**: elongated heroic proportions (about 7 heads), strong silhouettes, oversized pauldrons, long cloth that moves.
- **Shading rule (all sprites)**: base colour from a hue-shifted ramp (cool violet shadows, warm highlights), a cool moonlit rim on the upper-left edge, a shade crescent on the lower-right, an ink outline. One function (`paint` in `src/render/gfx/paint.js`) does this for everything, which is what keeps the style consistent.
- **Palette**: one palette per biome (`BIOMES` in `world.js`): Ashen Gate (blue-grey, torch orange), Sunken Cloister (teal, bioluminescent green), Warden's Hall (crimson, ember). Characters keep their own ramps so they stay readable against all three.
- **Depth**: sky, moon, clouds, far skyline, mid ruins, play plane, foreground silhouettes, each at its own parallax speed, with haze toward the ground so distance reads as atmosphere.
- **Lighting**: warm point lights from torches/shrine/projectiles cut a dark mask; flames are layered; fog drifts in three bands.

## Pipeline
1. Art is **code-authored vector painting baked to sprites** (`Sprite` at 2x for characters, 1x for backgrounds). No external art dependencies, no licensing risk, tiny download, tweakable palettes.
2. Baking is lazy and sliced: the first biome bakes at boot; the other biomes and props bake at most about 5 ms per frame during play (`Renderer.warmUp`).
3. Characters are **skeletal rigs**: parts baked once, posed per frame by pure functions (`pose.js`, tested in Node), drawn with `drawImage`. Equipment changes bake different part sets, cached per `appearance|armor|weapon`.
4. Background tiles are periodic so they wrap; each draw is one `drawImage` per layer.
5. Review tool: `tools/lab.html?sex=male|female` renders every equipment tier in eight poses.

## Why not downloaded assets
Mixing third-party packs produces inconsistent styles and licence overhead, which the brief explicitly rules out. A generated-art service is available in this environment but was not used so that every visual stays under one rule set and the repo stays self-contained.

## Staged plan
| Stage | Content | State |
|---|---|---|
| 1 | Art direction, pipeline, prototype (hero rig + 3 biome layer stacks, ground, torches, foreground) | **Done** |
| 2 | Hero polish: more animation states, face/hair variants, cloth physics, hit reactions | Next |
| 3 | Environment: hall rebuild (old overlay remains), props and decor placement, fog/lighting pass, caves/underground | Planned |
| 4 | Enemies and boss: new rigs for thrall, caster, bulwark, Warden with unique silhouettes | Planned |
| 5 | Combat FX and dynamic lighting | Planned |
| 6 | UI: title, character select, HUD, inventory, equipment, skills, quests, map, settings, touch controls | Planned |
| 7 | Optimization and Android testing | Planned |

## Known gaps in this prototype (not hidden)
Enemies, the boss, HUD, menus and touch buttons are still the old art. The boss hall keeps its old dark overlay. Trees in the mid layer are dense and need an art pass. No real-device profiling exists yet.
