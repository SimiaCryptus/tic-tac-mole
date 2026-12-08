import { test, expect } from "@playwright/test";
import {
  completeMatchOptimally,
  defineEpisode,
  demoClick,
  demoSetRange,
  demonstrateBlunderAndBreach,
  openGame,
  returnToTitle,
  showIntroSplash,
  showOutroSplash,
  triggerTimeoutAutoMove,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Speed Chess meets Whack-a-Mole on the countdown fuse. Every board is defended against a one-hundred-percent perfect minimax AI that punishes the slightest slip.",
  slider:
    "Slide Timing Difficulty from a relaxed ten seconds all the way down to a one-second Blitz. Let's configure a brisk two-by-two sprint and put the clock to the test.",
  timeout:
    "Watch what happens when the perimeter fuse hits zero — an automatic random reply fires immediately, flashing danger and snapping your streak back to zero.",
  blunder:
    "Play a suboptimal square and a Blunder callout warns you immediately. The minimax AI spots the forced win and breaches the board.",
  perfectHold:
    "Because the AI never loses, holding every board to a draw is the game-theoretic victory. Answer every mole optimally across all four boards to earn a Perfect Hold bonus.",
  closing:
    "Master the fuse and memorize the forks, and even a perfect opponent cannot break your defense.",
} as const;

defineEpisode(
  test,
  {
    slug: "02-speed-clock-and-minimax",
    title: "Episode 2 — Speed Clock & Minimax Pressure",
    testTitle: "Episode 2: Timing slider, timeout auto-move, blunder breach, and Perfect Hold",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 2",
      title: "Speed Clock & Minimax Pressure",
      subtitle:
        "Dial the turn fuse from 10.0s to 1.0s, witness AUTO! timeouts and AI breaches, then achieve a Perfect Hold.",
      commands: ["10s–1s Slider", "Timeout AUTO!", "AI Breach", "Perfect Hold"],
    });

    await openGame(page, appUrl);
    await narrator.say(page, NARRATION.intro);

    await narrator.speakDuring(page, NARRATION.slider, async () => {
      await demoClick(page, page.locator('[data-grid="4"]'), paced, 340);
      await demoSetRange(page, page.locator("#clock-slider"), 1, paced);
      await expect(page.locator("#clock-readout")).toHaveText("Relaxed · 10.0s");
      if (paced) await page.waitForTimeout(350);
      await demoSetRange(page, page.locator("#clock-slider"), 9.2, paced);
      await expect(page.locator("#clock-readout")).toContainText("1.8s");
      if (paced) await page.waitForTimeout(350);
      await demoSetRange(page, page.locator("#clock-slider"), 8, paced);
      await expect(page.locator("#clock-readout")).toHaveText("Standard · 3.0s");
    });
    await demo.capture(
      page,
      "clock-config",
      "2x2 sprint configured with the Timing Difficulty slider updating the HUD rule pill live.",
    );

    await demoClick(page, page.locator("#btn-primary"), paced, 360);
    await expect(page.locator("#game-overlay")).toBeHidden();

    await narrator.speakDuring(page, NARRATION.timeout, async () => {
      await triggerTimeoutAutoMove(page, paced);
      const timeouts = await page.evaluate(
        () =>
          (window as unknown as { __ticTacMole: { game: { timeouts: number } } })
            .__ticTacMole.game.timeouts,
      );
      expect(timeouts).toBeGreaterThanOrEqual(1);
    });
    await demo.capture(
      page,
      "timeout-auto",
      "Expired turn fuse triggering an automatic random reply (AUTO!) with danger flash feedback.",
    );

    await narrator.speakDuring(page, NARRATION.blunder, async () => {
      await demonstrateBlunderAndBreach(page, paced);
      const lost = await page.evaluate(
        () =>
          (window as unknown as { __ticTacMole: { game: { boardsLost: number } } })
            .__ticTacMole.game.boardsLost,
      );
      expect(lost).toBeGreaterThanOrEqual(1);
    });
    await demo.capture(
      page,
      "board-breached",
      "A blundered board breached by the perfect minimax AI with winning strike line highlighted.",
    );

    await returnToTitle(page);
    await expect(page.locator("#overlay-title")).toHaveText("Tic-Tac-Mole");

    await narrator.speakDuring(page, NARRATION.perfectHold, async () => {
      await demoClick(page, page.locator('[data-grid="4"]'), paced, 300);
      await demoClick(page, page.locator("#btn-primary"), paced, 340);
      await expect(page.locator("#game-overlay")).toBeHidden();
      await completeMatchOptimally(page, paced, 3);
      await expect(page.locator("#overlay-title")).toHaveText("Perfect Hold!");
    });
    await demo.capture(
      page,
      "perfect-hold",
      "Perfect Hold! match-complete screen after holding all four boards to a draw with 100% accuracy.",
    );

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
