# DREADVEIL

A small, original 2.5D dark fantasy action game for the browser, built for Android landscape play.
Inspired by the feel of modern side-scrolling action games; all characters, enemies, environments and
assets are original.

## Target scope

One compact region, one hero, one sword with combos and heavy attacks, movement / jump / dodge / block,
three enemy types, one two-phase boss, a small equipment and upgrade system, one checkpoint with a reliable
save, and about 15-30 minutes of play.

## Status

See [docs/STATUS.md](docs/STATUS.md) for what is built, what is placeholder, and what has been tested.
Nothing is claimed as working on a real Android device until it has been tested on one.

## Run locally

```
npm test        # automated tests (Node 20+)
npm run serve   # http://localhost:8080
```

## Tech

Plain HTML5 canvas and ES modules, no build step and no paid services. Game logic is kept free of DOM code
so it can be tested in Node. `npm run build` copies the static game into `dist/` for GitHub Pages.

## Layout

`src/core` loop, input, save, math. `src/player`, `src/combat`, `src/enemies`, `src/bosses`, `src/world`,
`src/ui`, `src/audio` gameplay systems. `assets/` art and audio. `tests/` Node tests. `docs/` notes.
