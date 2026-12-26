import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_CALIBRATION_TIERS,
  DemoNarrator,
  DemoReport,
  DemoTimeline,
  SKILL_PROFILES,
  buildPlaytestConfigUrl,
  createSeededRng,
  createStagnationWatchdog,
  getDifficultyMeta,
  installDemoCursor,
  startStaticServer,
  summarizePlaytestTrials,
  writePlaytestArtifacts,
  type PlaytestConfigSnapshot,
  type PlaytestLiveMetrics,
  type PlaytestTrialRecord,
  type SkillProfileName,
  type TrialOutcome,
} from "@cognotik/e2e-demo-kit";
import { DEMO_ROOT, harness, showIntroSplash, showOutroSplash } from "../fixtures/demoHarness.ts";

const PLAYTEST_DIR = path.join(DEMO_ROOT, "playtest");
const TRIALS_PER_TIER = Math.max(
  1,
  Number.parseInt(process.env.PLAYTEST_TRIALS ?? "3", 10) || 3,
);
const TIERS = (process.env.PLAYTEST_TIERS ?? DEFAULT_CALIBRATION_TIERS.join(","))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const MAX_TRIAL_MS = Math.max(
  6_000,
  Number.parseInt(process.env.PLAYTEST_MAX_TRIAL_MS ?? "14000", 10) || 14_000,
);

const NARRATION = {
  intro:
    "Welcome to the Tic-Tac-Mole difficulty calibration report. A fair Playwright player reads only the visible active board and responds with real mouse clicks and human reaction latency.",
  grade3:
    "At Grade 3, four parallel boards, a generous nine-second turn clock, and a forgiving AI give beginners room to spot forks and blocks.",
  normal:
    "At Grade 10 Normal, nine boards and a crisp three-second clock against perfect minimax AI define the signature speed-chess challenge.",
  insane:
    "At Insane difficulty, sixteen parallel boards, a 1.3-second fuse, random glyphs, and Color Switcharoo push human reflexes to the limit.",
  outro:
    "All trial statistics, difficulty curves, and clickable configuration links are captured in the companion HTML report.",
} as const;

interface MoleVisibleState {
  worldSize: number;
  canvasRect: { x: number; y: number; width: number; height: number };
  gridSize: number;
  activeBoardIndex: number;
  turnRemainingMs: number;
  turnDurationMs: number;
  activeBoard: {
    index: number;
    dim: number;
    cells: number[];
    cellCenters: Array<{ x: number; y: number }>;
  } | null;
}

const LINES_3X3 = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/**
 * Fair human-like 3x3 Tic-Tac-Toe heuristic:
 * 1) Win in 1, 2) Block in 1, 3) Center, 4) Corner, 5) Any empty cell.
 * With `mistakeRate` probability, slips to a random empty cell.
 */
function chooseFairCell(cells: number[], mistakeRate: number, rng: () => number): number {
  const empties: number[] = [];
  for (let i = 0; i < cells.length; i += 1) {
    if (cells[i] === 0) empties.push(i);
  }
  if (empties.length === 0) return -1;
  if (rng() < mistakeRate) {
    return empties[Math.floor(rng() * empties.length)];
  }
  if (cells.length === 9) {
    // Player is 1, AI is 2
    for (const target of [1, 2]) {
      for (const [a, b, c] of LINES_3X3) {
        const vals = [cells[a], cells[b], cells[c]];
        if (vals.filter((v) => v === target).length === 2 && vals.includes(0)) {
          if (cells[a] === 0) return a;
          if (cells[b] === 0) return b;
          return c;
        }
      }
    }
    if (cells[4] === 0) return 4;
    const corners = [0, 2, 6, 8].filter((i) => cells[i] === 0);
    if (corners.length > 0) return corners[Math.floor(rng() * corners.length)];
  }
  return empties[Math.floor(rng() * empties.length)];
}

async function runMoleTrial(
  page: Page,
  appUrl: string,
  difficultyId: string,
  seed: string,
  skill: SkillProfileName,
  options?: { maxMs?: number; captureMid?: (label: string) => Promise<void> },
): Promise<PlaytestTrialRecord> {
  const profile = SKILL_PROFILES[skill];
  const rng = createSeededRng(`${difficultyId}:${seed}:${skill}`);
  const maxMs = options?.maxMs ?? MAX_TRIAL_MS;
  const queryUrl = buildPlaytestConfigUrl(appUrl, {
    difficultyId,
    seed,
    extraParams: { autostart: 1 },
  });

  await page.goto(queryUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean((window as any).__cognotikPlaytest));

  const startVisible = await page.locator("#btn-primary").isVisible().catch(() => false);
  if (startVisible) {
    await page.locator("#btn-primary").click().catch(() => {});
  }
  await page.waitForTimeout(150);

  const watchdog = createStagnationWatchdog({
    maxStagnantMs: 8_000,
    maxTotalMs: maxMs,
  });

  let outcome: TrialOutcome = "timeout";
  let capturedMid = false;
  let lastTurnKey = "";

  while (true) {
    const snap = await page.evaluate(() => {
      const pt = (window as any).__cognotikPlaytest;
      if (!pt) return null;
      return {
        phase: pt.getPhase() as string,
        metrics: pt.getMetrics() as PlaytestLiveMetrics,
        visible: pt.getVisibleState() as MoleVisibleState,
      };
    });
    if (!snap) break;

    if (snap.phase === "won") {
      outcome = "won";
      break;
    }
    if (snap.phase === "lost") {
      outcome = "lost";
      break;
    }

    const ab = snap.visible.activeBoard;
    if (snap.phase === "playing" && ab) {
      const turnKey = `${ab.index}:${ab.cells.join("")}`;
      if (turnKey !== lastTurnKey) {
        lastTurnKey = turnKey;
        // Human reaction delay scaled by profile
        const thinkMs = Math.round(profile.reactionMs * (0.85 + rng() * 0.5));
        await page.waitForTimeout(thinkMs);
        const cellIdx = chooseFairCell(ab.cells, profile.mistakeRate, rng);
        if (cellIdx >= 0 && ab.cellCenters[cellIdx]) {
          const rect = snap.visible.canvasRect;
          const pt = ab.cellCenters[cellIdx];
          if (rect.width > 0 && rect.height > 0) {
            await page.mouse.click(rect.x + pt.x * rect.width, rect.y + pt.y * rect.height);
          } else if (cellIdx < 9) {
            await page.keyboard.press(String(cellIdx + 1));
          }
        }
      }
    }

    if (
      !capturedMid &&
      options?.captureMid &&
      watchdog.elapsedMs() >= Math.min(3000, maxMs * 0.45)
    ) {
      capturedMid = true;
      await options.captureMid(`${difficultyId} (${seed})`);
    }

    const fp = `${snap.metrics.score}:${snap.metrics.moves}:${snap.metrics.mistakes}:${snap.visible.activeBoardIndex}`;
    const status = watchdog.tick(fp);
    if (status !== "ok") {
      outcome = status;
      break;
    }

    await page.waitForTimeout(55);
  }

  const finalSnap = await page.evaluate(() => {
    const pt = (window as any).__cognotikPlaytest;
    return {
      cfg: pt.getConfig() as PlaytestConfigSnapshot,
      metrics: pt.getMetrics() as PlaytestLiveMetrics,
    };
  });

  return {
    gameId: "tic-tac-mole",
    difficultyId,
    difficultyRank: getDifficultyMeta(difficultyId).rank,
    levelOrMode: finalSnap.cfg.levelOrMode ?? "grid-9",
    seed,
    skillProfile: skill,
    outcome,
    score: finalSnap.metrics.score,
    elapsedMs: Math.max(finalSnap.metrics.elapsedMs, watchdog.elapsedMs()),
    moves: finalSnap.metrics.moves ?? 0,
    progress: finalSnap.metrics.progress ?? 0,
    mistakes: finalSnap.metrics.mistakes ?? 0,
    configUrl: buildPlaytestConfigUrl("../../index.html", {
      difficultyId,
      seed,
    }),
    params: finalSnap.cfg.params,
    custom: finalSnap.metrics.custom,
    timestamp: new Date().toISOString(),
  };
}

test.describe("Tic-Tac-Mole — Fair Playtest & Difficulty Calibration", () => {
  test("runs multi-seed difficulty benchmark and builds narrated HTML analysis report", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const server = await (harness.config.startServer
      ? harness.config.startServer()
      : startStaticServer({
          rootDir: harness.config.repoRoot,
          ...(harness.config.server ?? {}),
        }));

    const timeline = new DemoTimeline({
      slug: "playtest",
      title: "Tic-Tac-Mole — Difficulty Playtest & Calibration",
    });
    const report = new DemoReport({
      demoDir: PLAYTEST_DIR,
      demoRoot: DEMO_ROOT,
      slug: "playtest",
      title: "Tic-Tac-Mole — Difficulty Playtest & Calibration Report",
      projectName: "Tic-Tac-Mole",
      tokensCssPath: harness.config.tokensCssPath,
      timeline,
    });
    const narrator = new DemoNarrator({
      demoDir: PLAYTEST_DIR,
      ...(harness.config.narrator ?? {}),
    });

    report.init();
    await installDemoCursor(page);
    await narrator.prerender(Object.values(NARRATION));
    narrator.start();

    const trials: PlaytestTrialRecord[] = [];

    try {
      await showIntroSplash(page, narrator, {
        badge: "Playtest Analysis",
        title: "Tic-Tac-Mole",
        subtitle: "Fair Simulated Player · Empirical Difficulty Calibration",
        commands: ["playtest:bench", "playtest:report"],
      });

      report.startSection("Empirical Benchmark Sweep");
      report.logNarration(NARRATION.intro);

      const showcaseTiers = new Set(["grade-3", "grade-10", "insane"]);
      for (const tier of TIERS) {
        for (let i = 0; i < TRIALS_PER_TIER; i += 1) {
          const seed = `cal-${String(i + 1).padStart(2, "0")}`;
          const isShowcase = i === 0 && showcaseTiers.has(tier);
          const rec = await runMoleTrial(page, server.url, tier, seed, "average", {
            captureMid: isShowcase
              ? async (label) => {
                  await report.capture(
                    page,
                    `mid-${tier}`,
                    `Live speed-chess board play at ${label}.`,
                  );
                }
              : undefined,
          });
          trials.push(rec);
        }
      }
      report.endSection("passed");

      report.startSection("Difficulty Contrast Showcase");
      for (const [tier, line] of [
        ["grade-3", NARRATION.grade3],
        ["grade-10", NARRATION.normal],
        ["insane", NARRATION.insane],
      ] as const) {
        report.logNarration(line);
        await narrator.speakDuring(page, line, async () => {
          await runMoleTrial(page, server.url, tier, "showcase-01", "average", {
            maxMs: narrator.enabled ? 7000 : 2500,
          });
        });
        await report.capture(
          page,
          `showcase-${tier}`,
          `End-of-clip board grid at ${getDifficultyMeta(tier).label}.`,
        );
      }
      report.endSection("passed");

      const summary = summarizePlaytestTrials(trials, {
        gameId: "tic-tac-mole",
        gameTitle: "Tic-Tac-Mole",
        archetype: "Multi-Board Speed Strategy",
        scoringMode: "endless-score",
        notes: [
          `Fair heuristic board player (average profile: ${SKILL_PROFILES.average.reactionMs}ms reaction latency, ${Math.round(SKILL_PROFILES.average.mistakeRate * 100)}% slip rate).`,
          `Tested ${TRIALS_PER_TIER} seeded trials across ${TIERS.length} difficulty tiers.`,
        ],
      });
      writePlaytestArtifacts(PLAYTEST_DIR, trials, summary);
      report.attachPlaytestSummary(summary);

      report.startSection("Calibration Summary");
      report.logNarration(NARRATION.outro);
      await narrator.say(page, NARRATION.outro);
      await showOutroSplash(page, narrator);
      report.endSection("passed");

      expect(trials.length).toBeGreaterThan(0);
    } finally {
      const video = page.video();
      await page.close().catch(() => {});
      const rawVideoPath = video ? await video.path().catch(() => undefined) : undefined;
      if (narrator.enabled && rawVideoPath) {
        const composed = narrator.composeVideo(rawVideoPath);
        if (composed) {
          report.setVideo(composed);
        }
      }
      report.write();
      await server.stop();
    }
  });
});
