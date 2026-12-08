import { test, expect } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  openGame,
  playOptimalSequence,
  selectSpectrumTheme,
  showIntroSplash,
  showOutroSplash,
  waitForActiveMole,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Beneath the gameplay, Tic-Tac-Mole is powered by a live perceptual color graph and a procedural adaptive synthesizer that react to every single move.",
  spectrum:
    "Open the Spectrum menu to browse eleven constraint-solved ThemeCAD palettes, from neon Synthwave to bright Quest Log. Check Lock Theme whenever you want to freeze automatic chromatic drift.",
  liveDrift:
    "Unlock drift and jump into a match — as you chain optimal replies, the color graph interpolates smoothly through neighboring palettes in real time.",
  synth:
    "Open the Synth drawer to inspect the live Tartlet adaptive soundtrack. Stereo pan follows the active board, clock tension morphs the timbre, and the Sound button toggles audio cleanly.",
  closing:
    "Thanks for watching Tic-Tac-Mole! Jump in, pick your grid size, and see how many boards you can hold against a perfect mind.",
} as const;

defineEpisode(
  test,
  {
    slug: "04-spectrum-and-synth",
    title: "Episode 4 — Chromatic Spectrum & Tartlet Synth",
    testTitle: "Episode 4: 11 ThemeCAD themes, Lock Theme, live drift, Synth drawer, and mute",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 4",
      title: "Chromatic Spectrum & Tartlet Synth",
      subtitle:
        "Switch between 11 ThemeCAD palettes, lock or drift live colors, and explore the Tartlet adaptive soundtrack.",
      commands: ["11 Palettes", "Lock Theme", "Tartlet Synth", "Mute Toggle"],
    });

    await openGame(page, appUrl);
    await narrator.say(page, NARRATION.intro);

    await narrator.speakDuring(page, NARRATION.spectrum, async () => {
      await selectSpectrumTheme(page, "synthwave", paced);
      await expect(page.locator("#theme-list .theme-option")).toHaveCount(11);
      await expect(page.locator("#pill-spectrum")).toContainText("Synthwave");
      if (paced) await page.waitForTimeout(550);
    });
    await demo.capture(
      page,
      "spectrum-synthwave",
      "Spectrum picker open displaying all 11 ThemeCAD palettes with Synthwave active.",
    );

    await demoClick(page, page.locator("#toggle-lock-theme"), paced, 320);
    await selectSpectrumTheme(page, "questLog", paced);
    await expect(page.locator("#pill-spectrum")).toContainText("Quest Log");
    await expect(page.locator("#pill-spectrum")).toContainText("Locked");
    await demo.capture(
      page,
      "spectrum-quest-log",
      "Light-mode Quest Log palette selected with Lock Theme enabled to pause chromatic drift.",
    );

    await narrator.speakDuring(page, NARRATION.liveDrift, async () => {
      await demoClick(page, page.locator("#toggle-lock-theme"), paced, 300);
      await selectSpectrumTheme(page, "hardcoreMode", paced);
      // Close the theme dropdown before starting play
      await demoClick(page, page.locator(".theme-dropdown summary"), paced, 260);
      await demoClick(page, page.locator("#btn-primary"), paced, 360);
      await expect(page.locator("#game-overlay")).toBeHidden();
      await playOptimalSequence(page, paced, 4, "click");
      await waitForActiveMole(page, paced);
    });
    await demo.capture(
      page,
      "live-chromatic-drift",
      "Active match in Hardcore Mode with chromatic drift reacting to consecutive optimal replies.",
    );

    await narrator.speakDuring(page, NARRATION.synth, async () => {
      await demoClick(page, page.locator("#btn-audio-drawer"), paced, 360);
      await expect(page.locator("#audio-drawer")).toBeVisible();
      await expect(page.locator("#soundtrack-player")).toBeVisible();
      await page.waitForFunction(() => {
        const p = document.getElementById("soundtrack-player") as
          | (HTMLElement & { source?: string })
          | null;
        return Boolean(p?.source && p.source.includes("setcpm"));
      });
      if (paced) await page.waitForTimeout(600);
      await demoClick(page, page.locator("#btn-mute"), paced, 320);
      await expect(page.locator("#btn-mute")).toHaveText("Sound: Off");
      if (paced) await page.waitForTimeout(400);
      await demoClick(page, page.locator("#btn-mute"), paced, 320);
      await expect(page.locator("#btn-mute")).toHaveText("Sound: On");
    });
    await demo.capture(
      page,
      "tartlet-synth-drawer",
      "Tartlet Adaptive Soundtrack drawer expanded below the playfield with live pattern source loaded.",
    );

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
