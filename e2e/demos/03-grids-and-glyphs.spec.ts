import { test, expect } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  openGame,
  playOptimalSequence,
  returnToTitle,
  showIntroSplash,
  showOutroSplash,
  waitForActiveMole,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "When nine boards are not enough, Tic-Tac-Mole scales from a focused two-by-two sprint all the way up to a sprawling four-by-four arena of sixteen simultaneous games.",
  fourBoard:
    "Starting with four boards gives you large, readable tiles and a Hydro Zone color biome — ideal for warming up your pattern recognition.",
  sixteenConfig:
    "Now let's crank it up to sixteen parallel boards and switch Opponent Glyph mode from Classic circles to Random shapes — rolling circles, triangles, and squares per tile.",
  sixteenPlay:
    "With sixteen boards active at once, the AI jumps unpredictably across the grid while varied geometric glyphs keep your visual scanning sharp.",
  closing:
    "Whether you prefer a tight four-board sprint or a sixteen-board marathon, every grid size delivers its own tempo and visual rhythm.",
} as const;

defineEpisode(
  test,
  {
    slug: "03-grids-and-glyphs",
    title: "Episode 3 — Parallel Grids & Opponent Glyphs",
    testTitle: "Episode 3: 4-board sprint, 16-board arena, and Random Opponent Glyph mode",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 3",
      title: "Parallel Grids & Opponent Glyphs",
      subtitle:
        "Scale from 4 to 16 parallel boards and toggle Random opponent glyphs (circle, triangle, square).",
      commands: ["4 (2×2) Sprint", "16 (4×4) Arena", "Random ○ △ □", "Multi-Board Flow"],
    });

    await openGame(page, appUrl);
    await narrator.say(page, NARRATION.intro);

    await narrator.speakDuring(page, NARRATION.fourBoard, async () => {
      await demoClick(page, page.locator('[data-grid="4"]'), paced, 340);
      await expect(page.locator("#pill-grid")).toHaveText("2×2 · 4 BOARDS");
      await demoClick(page, page.locator("#btn-primary"), paced, 360);
      await expect(page.locator("#game-overlay")).toBeHidden();
      await playOptimalSequence(page, paced, 2, "click");
      await waitForActiveMole(page, paced);
    });
    await demo.capture(
      page,
      "grid-4-boards",
      "2x2 four-board sprint layout in live play with large tiles and classic circle opponent marks.",
    );

    await returnToTitle(page);
    await expect(page.locator("#overlay-title")).toHaveText("Tic-Tac-Mole");

    await narrator.speakDuring(page, NARRATION.sixteenConfig, async () => {
      await demoClick(page, page.locator('[data-grid="16"]'), paced, 360);
      await expect(page.locator("#pill-grid")).toHaveText("4×4 · 16 BOARDS");
      await demoClick(page, page.locator('[data-glyph-mode="random"]'), paced, 360);
      await expect(page.locator("#pill-glyph")).toHaveText("GLYPHS · RANDOM ○ △ □");
      if (paced) await page.waitForTimeout(350);
    });
    await demo.capture(
      page,
      "grid-16-config",
      "Title configuration set to 16 (4x4) parallel boards with Random Opponent Glyphs enabled.",
    );

    await narrator.speakDuring(page, NARRATION.sixteenPlay, async () => {
      await demoClick(page, page.locator("#btn-primary"), paced, 360);
      await expect(page.locator("#game-overlay")).toBeHidden();

      // Play a lively burst of moves visibly, then populate extra moves so
      // circle, triangle, and square glyphs are clearly visible across the 4x4 grid.
      await playOptimalSequence(page, paced, paced ? 4 : 2, "alternate");
      const glyphStats = await page.evaluate(async () => {
        const { evaluatePlayerMove } = await import("/src/game/ai.js");
        const g = (
          window as unknown as {
            __ticTacMole: {
              game: {
                phase: string;
                activeBoardIndex: number;
                boards: Array<{ cells: number[]; cellGlyphs: Array<string | null> }>;
                update(dt: number): void;
                handleActiveCellKey(c: number): boolean;
              };
              renderer: { render(g: unknown): void };
            };
          }
        ).__ticTacMole;

        for (let step = 0; step < 18 && g.game.phase === "playing"; step++) {
          if (g.game.activeBoardIndex < 0) {
            g.game.update(0.35);
            continue;
          }
          const b = g.game.boards[g.game.activeBoardIndex];
          const emptyIdx = b.cells.findIndex((c) => c === 0);
          if (emptyIdx < 0) continue;
          const evalRes = evaluatePlayerMove(b.cells, emptyIdx);
          g.game.handleActiveCellKey(evalRes.bestMoves[0] ?? emptyIdx);
        }
        if (g.game.activeBoardIndex < 0 && g.game.phase === "playing") {
          g.game.update(0.35);
        }
        g.renderer.render(g.game);

        const shapes = new Set<string>();
        for (const b of g.game.boards) {
          for (let c = 0; c < 9; c++) {
            if (b.cells[c] === 2 && b.cellGlyphs[c]) {
              shapes.add(b.cellGlyphs[c]!);
            }
          }
        }
        return { uniqueCount: shapes.size, shapes: [...shapes] };
      });
      expect(glyphStats.uniqueCount).toBeGreaterThanOrEqual(2);
    });
    await demo.capture(
      page,
      "grid-16-random-glyphs",
      "16-board 4x4 arena populated with random circle, triangle, and square AI opponent glyphs.",
    );

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
