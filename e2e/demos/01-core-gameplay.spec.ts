import { test, expect } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  openGame,
  playOptimalSequence,
  showIntroSplash,
  showOutroSplash,
  waitForActiveMole,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Welcome to Tic-Tac-Mole — a high-speed mashup of Tic-Tac-Toe, Whack-a-Mole, and Speed Chess against a mathematically perfect minimax opponent.",
  start:
    "Click Start Match to launch the default three-by-three arena. Your opening X lands automatically on all nine boards, and the first AI mole pops up with a live perimeter fuse.",
  whack:
    "Respond directly by clicking any empty cell on the highlighted board, or tap keys one through nine. Optimal replies chain into a streak multiplier and trigger crisp chromatic pulses.",
  pause:
    "Press P or click Pause at any moment to freeze the countdown clock, review your score and accuracy, and jump right back into the fray.",
  closing:
    "That is the core rhythm of Tic-Tac-Mole. Next up, we crank the speed-chess clock and test the perfect minimax AI under pressure.",
} as const;

defineEpisode(
  test,
  {
    slug: "01-core-gameplay",
    title: "Episode 1 — First Whack & Core Gameplay",
    testTitle: "Episode 1: Title screen, 9-board launch, click & keyboard replies, and pause",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 1",
      title: "First Whack & Core Gameplay",
      subtitle:
        "Launch a 9-board match, answer popping AI moles by mouse or keyboard, build a streak, and pause on demand.",
      commands: ["Start Match", "Click & 1-9 Keys", "Optimal Streak", "Pause & Resume"],
    });

    await openGame(page, appUrl);
    await expect(page.locator("#overlay-title")).toHaveText("Tic-Tac-Mole");
    await expect(page.locator("#game-canvas")).toBeVisible();

    await narrator.say(page, NARRATION.intro);
    await demo.capture(
      page,
      "title-screen",
      "Title overlay with parallel-board config, timing slider, glyph selector, and live preview grid.",
    );

    await narrator.speakDuring(page, NARRATION.start, async () => {
      await demoClick(page, page.locator("#btn-primary"), paced, 420);
      await expect(page.locator("#game-overlay")).toBeHidden();
      const activeIdx = await waitForActiveMole(page, paced);
      expect(activeIdx).toBeGreaterThanOrEqual(0);
      if (paced) await page.waitForTimeout(450);
    });
    await demo.capture(
      page,
      "opening-mole",
      "Nine parallel boards initialized with automatic opening X marks and the first active AI mole.",
    );

    await narrator.speakDuring(page, NARRATION.whack, async () => {
      await playOptimalSequence(page, paced, 5, "alternate");
      const stats = await page.evaluate(() => {
        const g = (
          window as unknown as {
            __ticTacMole: { game: { movesPlayed: number; score: number; streak: number } };
          }
        ).__ticTacMole.game;
        return { movesPlayed: g.movesPlayed, score: g.score, streak: g.streak };
      });
      expect(stats.movesPlayed).toBeGreaterThanOrEqual(5);
      expect(stats.score).toBeGreaterThan(0);
      expect(stats.streak).toBeGreaterThanOrEqual(3);
      await waitForActiveMole(page, paced);
    });
    await demo.capture(
      page,
      "live-streak",
      "Mid-match 3x3 arena with active score, streak multiplier, and live countdown clock in the HUD.",
    );

    await narrator.speakDuring(page, NARRATION.pause, async () => {
      await demoClick(page, page.locator("#btn-pause"), paced, 380);
      await expect(page.locator("#overlay-title")).toHaveText("Paused");
      if (paced) await page.waitForTimeout(800);
    });
    await demo.capture(
      page,
      "paused-overlay",
      "Paused overlay displaying live score, held boards, and move accuracy while the clock is frozen.",
    );

    await demoClick(page, page.locator("#btn-primary"), paced, 340);
    await expect(page.locator("#game-overlay")).toBeHidden();

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
