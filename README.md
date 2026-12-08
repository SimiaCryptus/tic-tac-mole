# Tic-Tac-Mole

A high-speed mashup of **Tic-Tac-Toe**, **Whack-a-Mole**, and **Speed Chess**, built on the same zero-bundler **ThemeCAD** (perceptual OKLab color graph) and **Tartlet** (adaptive procedural Web Audio) architecture as Chromatic Breakout.

## How to Play

1. Choose **4 (2×2)**, **9 (3×3)**, or **16 (4×4)** parallel Tic-Tac-Toe boards, dial in the **Timing Difficulty** slider (**10.0s** relaxed down to **1.0s** blitz), and pick **Opponent Glyph** mode (**Classic `○`** or **Random `○ △ □`** per grid tile).
2. At match start, your first turn (`X`) is placed **randomly and automatically** on every board.
3. The **Whack-a-Mole** loop begins: a **100% perfect minimax AI (`O`)** pops up on a random active board.
4. Respond on that highlighted board before the perimeter countdown fuse hits zero — click any empty cell or press `1–9` / `QWE·ASD·ZXC`.
5. If the clock expires, an **automatic random reply (`AUTO!`)** fires for you — risking a fatal blunder against the perfect AI!
6. Hold every board to a Draw (the game-theoretic best against perfect minimax) while chaining optimal moves for score multipliers, chromatic palette surges, and adaptive musical layers.

## Development & Verification

```bash
npm run solve:theme   # Re-solve ThemeCAD palettes -> tokens.css & themes.js
npm run solve:paths   # Re-generate ThemeCAD interpolation paths -> theme-paths.js
npm run check:audio   # Validate audio/soundtrack.tartlet (check + sanity)
npm test              # Run Playwright E2E test suite
```
