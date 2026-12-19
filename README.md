# Tic-Tac-Mole

[![CI](https://github.com/Simiacryptus/tic-tac-mole/actions/workflows/ci.yml/badge.svg)](https://github.com/Simiacryptus/tic-tac-mole/actions/workflows/ci.yml)
[![Play on GitHub Pages](https://img.shields.io/badge/Play-GitHub%20Pages-brightgreen)](https://simiacryptus.github.io/tic-tac-mole/)
[![Cognotik Games](https://img.shields.io/badge/Arcade-Cognotik%20Games-blue)](https://games.cognotik.com/games/tic-tac-mole/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

> **Defend 4, 9, or 16 Tic-Tac-Toe boards at once against an unbeatable minimax opponent that pops up on a random board with a live countdown fuse.**

![Tic-Tac-Mole gameplay screenshot](demo/series/01-core-gameplay/screenshots/03-live-streak.webp)

## Play Online

- **Play this repo (GitHub Pages):** https://simiacryptus.github.io/tic-tac-mole/
- **Play in the arcade:** https://games.cognotik.com/games/tic-tac-mole/
- **Player guide & game overview:** See [`COGNOTIK.md`](COGNOTIK.md).

## Quick Start (Local Development)

Requires **Node.js 20+** ([download here](https://nodejs.org/)).

```bash
git clone https://github.com/Simiacryptus/tic-tac-mole.git
cd tic-tac-mole
./setup
./serve
```

Open **http://localhost:8080** in your browser.
_(On Windows PowerShell/CMD, run `npm run setup` and `npm run serve`.)_

## Fork & Make It Yours

This repo is designed to be forked, customized, and self-hosted for free on GitHub Pages:

1. Click **Fork** at the top right of this repository.
2. In your fork, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push any change to `main` — your live playable version will automatically deploy to `https://<your-username>.github.io/tic-tac-mole/`!

### Easy First Tweaks (5-Minute Experiments)

- **Change the arena colors:** Edit `theme.themecad.js` and run `npm run solve:theme` (and `npm run solve:paths` to update chromatic drift paths).
- **Tune clock speed & scoring:** Adjust `MIN_TURN_SECONDS`, `DEFAULT_TURN_SECONDS`, or streak/hold bonuses in `src/game/state.js`.
- **Remix the adaptive soundtrack:** Edit `audio/soundtrack.tartlet` and validate with `npm run check:audio`.
- **Customize AI difficulty or glyph shapes:** Tweak `pickAiMove` in `src/game/ai.js` or `OPPONENT_GLYPHS` in `src/game/state.js`, then verify with `./test`.

## Project Map

```text
├── index.html          # Main entry page
├── style.css           # Layout and HUD styles
├── src/
│   ├── game/           # Minimax AI (ai.js) & match state/rules (state.js)
│   ├── color/          # OKLab chromatic drift graph & theme sync
│   ├── audio/          # Tartlet audio manager & procedural SFX engine
│   ├── render/         # Canvas renderer & particle/shockwave effects
│   ├── engine/         # Fixed-step animation loop
│   ├── rng.js          # Deterministic seeded PRNG for fair matches
│   └── urlSettings.js  # Shareable URL settings helper
├── audio/              # Adaptive Tartlet soundtrack
├── tests/              # Fast unit tests (./test) & Playwright spec
├── e2e/                # Narrated E2E demo suite
├── theme.themecad.js   # ThemeCAD color palette definitions
├── COGNOTIK.md         # Player-facing arcade description
├── setup / serve / build / test / check  # Standard lifecycle scripts
└── .github/workflows/  # CI validation & GitHub Pages auto-deploy
```

## Scripts

| Command   | Windows / npm   | What it does                                            |
| :-------- | :-------------- | :------------------------------------------------------ |
| `./setup` | `npm run setup` | Checks Node version and installs dev dependencies       |
| `./serve` | `npm run serve` | Starts local dev server at `http://localhost:8080`      |
| `./test`  | `npm test`      | Runs fast unit tests (`./test --coverage` for coverage) |
| `./build` | `npm run build` | Builds standalone static bundle in `dist/`              |
| `./check` | `npm run check` | Runs format, lint, theme/audio checks, tests, and build |

## Contributing & License

Ideas, bug reports, custom themes, and pull requests are all welcome! See [`CONTRIBUTING.md`](CONTRIBUTING.md) for a beginner-friendly walkthrough.

Licensed under the [Apache License 2.0](LICENSE).
