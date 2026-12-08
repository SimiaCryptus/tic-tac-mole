import path from "node:path";
import type { Page } from "@playwright/test";
import {
  createDemoHarness,
  demoClick,
  demoClickCanvas,
  demoClickPoint,
  demoDragCanvas,
  demoHoverPoint,
  demoPressKey,
  demoSelect,
  demoSetRange,
  demoType,
  installDemoCursor,
  type EpisodeContext,
} from "@cognotik/e2e-demo-kit";

export {
  demoClick,
  demoClickCanvas,
  demoClickPoint,
  demoDragCanvas,
  demoHoverPoint,
  demoPressKey,
  demoSelect,
  demoSetRange,
  demoType,
  installDemoCursor,
  type EpisodeContext,
};

const E2E_ROOT = path.resolve(import.meta.dirname, "..");
const REPO_ROOT = path.resolve(E2E_ROOT, "..");

export const harness = createDemoHarness({
  projectName: "Tic-Tac-Mole",
  brandLabel: "Tic-Tac-Mole",
  repoRoot: REPO_ROOT,
  repoUrl: "https://games.cognotik.com/games/tic-tac-mole/",
  installCmd: "python3 -m http.server 8766",
  tokensCssPath: path.join(REPO_ROOT, "tokens.css"),
  defaultTheme: "mainMenu",
});

export const {
  DEMO_ROOT,
  SERIES_DIR,
  setupEpisode,
  defineEpisode,
  showIntroSplash,
  showOutroSplash,
  buildSeriesIndex,
} = harness;

// --- Game-specific helpers ---

interface TicTacMoleWindow {
  __ticTacMole?: {
    game: {
      phase: string;
      gridSize: number;
      turnSeconds: number;
      turnDurationMs: number;
      turnRemainingMs: number;
      activeBoardIndex: number;
      score: number;
      streak: number;
      bestStreak: number;
      boardsHeld: number;
      boardsWon: number;
      boardsLost: number;
      timeouts: number;
      blunders: number;
      movesPlayed: number;
      boards: Array<{
        index: number;
        cells: number[];
        cellGlyphs: Array<string | null>;
        status: string;
      }>;
      getCellCenter(boardIndex: number, cellIndex: number): { x: number; y: number };
      handleActiveCellKey(cellIndex: number): boolean;
      update(dt: number): void;
      onStateChange(g: unknown): void;
    };
    colorGraph: {
      getStatusLabel(): string;
      setLocked(locked: boolean): void;
    };
    renderer: {
      render(g: unknown): void;
    };
  };
}

const WORLD_SIZE = 800;

/**
 * Navigates to the game, stubs site-shell endpoints that aren't served
 * in standalone mode, and waits for the canvas + debug handle to be ready.
 */
export async function openGame(page: Page, appUrl: string): Promise<void> {
  await page.route("**/js/game-bar.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "",
    }),
  );
  await page.route("**/app.webmanifest", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/manifest+json",
      body: "{}",
    }),
  );
  await page.goto(appUrl);
  await page.waitForFunction(() => {
    const win = window as unknown as TicTacMoleWindow;
    const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
    return Boolean(win.__ticTacMole?.game && canvas && canvas.width > 0);
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/**
 * Waits until an active AI mole is waiting for the player's reply.
 * In fast mode, steps the game clock forward instead of sleeping.
 */
export async function waitForActiveMole(page: Page, paced: boolean): Promise<number> {
  if (!paced) {
    return await page.evaluate(() => {
      const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
      let guard = 0;
      while (g.phase === "playing" && g.activeBoardIndex < 0 && guard < 20) {
        g.update(0.25);
        guard++;
      }
      return g.activeBoardIndex;
    });
  }

  await page.waitForFunction(() => {
    const g = (window as unknown as TicTacMoleWindow).__ticTacMole?.game;
    return Boolean(g && (g.activeBoardIndex >= 0 || g.phase !== "playing"));
  });
  return await page.evaluate(
    () => (window as unknown as TicTacMoleWindow).__ticTacMole!.game.activeBoardIndex,
  );
}

/**
 * Computes an optimal or intentionally suboptimal (blunder) move on the active board,
 * returning the cell index and normalized (0..1) canvas coordinates.
 */
export async function pickMoveOnActiveBoard(
  page: Page,
  kind: "optimal" | "blunder" = "optimal",
): Promise<{
  boardIndex: number;
  cellIndex: number;
  nx: number;
  ny: number;
  isBlunder: boolean;
} | null> {
  return await page.evaluate(
    async ({ moveKind, worldSize }) => {
      const { evaluatePlayerMove } = await import("/src/game/ai.js");
      const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
      if (g.phase !== "playing" || g.activeBoardIndex < 0) return null;
      const b = g.boards[g.activeBoardIndex];
      const empties: number[] = [];
      for (let i = 0; i < 9; i++) {
        if (b.cells[i] === 0) empties.push(i);
      }
      if (empties.length === 0) return null;

      const evalRes = evaluatePlayerMove(b.cells, empties[0]);
      const bestSet = new Set<number>(evalRes.bestMoves);

      let chosen = evalRes.bestMoves[0] ?? empties[0];
      let isBlunder = false;

      if (moveKind === "blunder") {
        const badMove = empties.find((idx) => !bestSet.has(idx));
        if (badMove !== undefined) {
          chosen = badMove;
          isBlunder = true;
        }
      }

      const pos = g.getCellCenter(g.activeBoardIndex, chosen);
      return {
        boardIndex: g.activeBoardIndex,
        cellIndex: chosen,
        nx: pos.x / worldSize,
        ny: pos.y / worldSize,
        isBlunder,
      };
    },
    { moveKind: kind, worldSize: WORLD_SIZE },
  );
}

/**
 * Plays a single optimal move on the currently active board using either
 * an animated canvas click or a keyboard shortcut (1–9).
 */
export async function playOptimalMove(
  page: Page,
  paced: boolean,
  input: "click" | "key" = "click",
): Promise<boolean> {
  const activeIdx = await waitForActiveMole(page, paced);
  if (activeIdx < 0) return false;

  const move = await pickMoveOnActiveBoard(page, "optimal");
  if (!move) return false;

  // Ensure animated cursor glide never races a tight clock
  if (paced) {
    await page.evaluate(() => {
      const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
      if (g.turnRemainingMs < 1400) g.turnRemainingMs = 1800;
    });
  }

  if (input === "click") {
    await demoClickCanvas(page, "#game-canvas", [move.nx, move.ny], paced, 320);
  } else {
    await demoPressKey(page, String(move.cellIndex + 1), paced);
  }

  return true;
}

/**
 * Plays a sequence of optimal moves, alternating click/key or using a chosen mode.
 */
export async function playOptimalSequence(
  page: Page,
  paced: boolean,
  count: number,
  mode: "click" | "key" | "alternate" = "click",
): Promise<void> {
  for (let i = 0; i < count; i++) {
    const input: "click" | "key" =
      mode === "alternate" ? (i % 2 === 0 ? "click" : "key") : mode;
    const ok = await playOptimalMove(page, paced, input);
    if (!ok) break;
    if (paced) {
      await page.waitForTimeout(260);
    }
  }
}

/**
 * Forces the active board's countdown fuse to expire so the AUTO! timeout
 * reply fires cleanly and visibly.
 */
export async function triggerTimeoutAutoMove(page: Page, paced: boolean): Promise<void> {
  await waitForActiveMole(page, paced);
  if (paced) {
    // Let the perimeter fuse visibly sweep down to urgency, then expire
    await page.evaluate(() => {
      const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
      g.turnRemainingMs = Math.min(g.turnRemainingMs, 950);
    });
    await page.waitForFunction(
      () => (window as unknown as TicTacMoleWindow).__ticTacMole!.game.timeouts > 0,
    );
    await page.waitForTimeout(350);
  } else {
    await page.evaluate(() => {
      const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
      g.turnRemainingMs = 5;
      g.update(0.05);
    });
  }
}

/**
 * Finds a board with a genuine blunder move, plays it so BLUNDER fires,
 * and advances until the perfect AI breaches a board.
 */
export async function demonstrateBlunderAndBreach(page: Page, paced: boolean): Promise<void> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const activeIdx = await waitForActiveMole(page, paced);
    if (activeIdx < 0) break;

    const move = await pickMoveOnActiveBoard(page, "blunder");
    if (!move) break;

    if (paced) {
      await page.evaluate(() => {
        const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
        if (g.turnRemainingMs < 1400) g.turnRemainingMs = 1800;
      });
    }

    await demoClickCanvas(page, "#game-canvas", [move.nx, move.ny], paced, 300);

    const lost = await page.evaluate(
      () => (window as unknown as TicTacMoleWindow).__ticTacMole!.game.boardsLost,
    );
    if (lost > 0) return;

    if (paced) {
      await page.waitForTimeout(220);
    }
  }

  // If AI still needs one more turn to finish the breached board, step briskly
  await page.evaluate(async () => {
    const { evaluatePlayerMove } = await import("/src/game/ai.js");
    const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
    let guard = 0;
    while (g.phase === "playing" && g.boardsLost === 0 && guard < 40) {
      guard++;
      if (g.activeBoardIndex < 0) {
        g.update(0.35);
        continue;
      }
      const b = g.boards[g.activeBoardIndex];
      const empties = b.cells
        .map((v, i) => (v === 0 ? i : -1))
        .filter((i) => i >= 0);
      if (empties.length === 0) continue;
      const evalRes = evaluatePlayerMove(b.cells, empties[0]);
      const bestSet = new Set<number>(evalRes.bestMoves);
      const bad = empties.find((i) => !bestSet.has(i));
      g.handleActiveCellKey(bad ?? empties[0]);
    }
    (window as unknown as TicTacMoleWindow).__ticTacMole!.renderer.render(g);
  });
}

/**
 * Plays a match to completion using 100% optimal replies, showing the first
 * few moves visibly when paced and briskly resolving the remaining boards.
 */
export async function completeMatchOptimally(
  page: Page,
  paced: boolean,
  visibleMoves = 3,
): Promise<void> {
  if (paced && visibleMoves > 0) {
    await playOptimalSequence(page, paced, visibleMoves, "click");
  }

  await page.evaluate(async () => {
    const { evaluatePlayerMove } = await import("/src/game/ai.js");
    const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
    let guard = 0;
    while (g.phase === "playing" && guard < 240) {
      guard++;
      if (g.activeBoardIndex < 0) {
        g.update(0.4);
        continue;
      }
      const b = g.boards[g.activeBoardIndex];
      const emptyIdx = b.cells.findIndex((c) => c === 0);
      if (emptyIdx < 0) continue;
      const evalRes = evaluatePlayerMove(b.cells, emptyIdx);
      const bestCell = evalRes.bestMoves[0] ?? emptyIdx;
      g.handleActiveCellKey(bestCell);
    }
    (window as unknown as TicTacMoleWindow).__ticTacMole!.renderer.render(g);
  });
}

/**
 * Returns the game cleanly to the title screen overlay.
 */
export async function returnToTitle(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = (window as unknown as TicTacMoleWindow).__ticTacMole!.game;
    g.phase = "title";
    g.activeBoardIndex = -1;
    g.turnRemainingMs = 0;
    g.onStateChange(g);
  });
}

/**
 * Opens the Spectrum theme dropdown (if closed) and selects a ThemeCAD palette.
 */
export async function selectSpectrumTheme(
  page: Page,
  themeId: string,
  paced: boolean,
): Promise<void> {
  const isOpen = await page
    .locator(".theme-dropdown")
    .evaluate((el) => el.hasAttribute("open"));
  if (!isOpen) {
    await demoClick(page, page.locator(".theme-dropdown summary"), paced, 320);
  }
  await demoClick(
    page,
    page.locator(`.theme-option[data-theme-id="${themeId}"]`),
    paced,
    340,
  );
}
