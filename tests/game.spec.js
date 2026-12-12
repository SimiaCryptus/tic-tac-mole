import { test, expect } from '@playwright/test';

function attachErrorTrackers(page) {
  const pageErrors = [];
  const consoleErrors = [];
  const failedResponses = [];
  page.route('**/js/game-bar.js', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  page.route('**/js/multiplayer.js', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') {
      consoleErrors.push(text);
    } else if (msg.type() === 'warning' && text.includes('Tartlet worker unavailable')) {
      consoleErrors.push(text);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedResponses.push(`${res.status()} ${res.url()}`);
    }
  });
  return { pageErrors, consoleErrors, failedResponses };
}

test.describe('Tic-Tac-Mole E2E Suite', () => {
  test('boots cleanly with zero errors and renders ThemeCAD canvas + HUD', async ({ page }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    await expect(page.locator('#overlay-title')).toHaveText('Tic-Tac-Mole');
    await expect(page.locator('#btn-primary')).toBeVisible();
    await expect(page.locator('#game-canvas')).toBeVisible();

    const canvasColor = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-canvas').trim()
    );
    expect(canvasColor.length).toBeGreaterThan(0);

    const hasPixels = await page.evaluate(() => {
      const c = document.getElementById('game-canvas');
      const ctx = c.getContext('2d');
      const data = ctx.getImageData(0, 0, 120, 120).data;
      return data.some((v, idx) => idx % 4 !== 3 && v > 0);
    });
    expect(hasPixels).toBe(true);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('Spectrum theme picker lists all 11 ThemeCAD themes, locks, and persists', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    await page.locator('.theme-dropdown summary').click();
    const options = page.locator('#theme-list .theme-option');
    await expect(options).toHaveCount(11);

    await page.locator('#toggle-lock-theme').check();
    await page.locator('.theme-option[data-theme-id="questLog"]').click();

    const statusLabel = await page.evaluate(() => window.__ticTacMole.colorGraph.getStatusLabel());
    expect(statusLabel).toContain('Quest Log');
    expect(statusLabel).toContain('Locked');

    await page.locator('#toggle-lock-theme').uncheck();
    const unlockedLabel = await page.evaluate(() =>
      window.__ticTacMole.colorGraph.getStatusLabel()
    );
    expect(unlockedLabel).not.toContain('Locked');

    // Reload and verify theme persistence via cognotik:theme
    await page.reload();
    const persisted = await page.evaluate(() => ({
      lockedThemeId: window.__ticTacMole.colorGraph.lockedThemeId,
      siteTheme: localStorage.getItem('cognotik:theme'),
    }));
    expect(persisted.lockedThemeId).toBe('questLog');
    expect(persisted.siteTheme).toBe('questLog');

    expect(pageErrors).toEqual([]);
  });

  test('Tartlet soundtrack loads cleanly and Synth drawer / Mute toggle work', async ({ page }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    await page.locator('#btn-primary').click();
    await page.locator('#btn-audio-drawer').click();
    await expect(page.locator('#audio-drawer')).toBeVisible();
    await expect(page.locator('#soundtrack-player')).toBeVisible();

    await page.waitForFunction(() => {
      const p = document.getElementById('soundtrack-player');
      return p && p.source && p.source.includes('setcpm');
    });

    const diagErrors = await page.evaluate(() => {
      const p = document.getElementById('soundtrack-player');
      return (p.diagnostics || []).filter((d) => d.severity === 'error');
    });
    expect(diagErrors).toEqual([]);

    await page.locator('#btn-mute').click();
    await expect(page.locator('#btn-mute')).toHaveText('Sound: Off');
    await page.locator('#btn-mute').click();
    await expect(page.locator('#btn-mute')).toHaveText('Sound: On');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('supports 4, 9, and 16 parallel boards with automatic random player opening', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    for (const size of [4, 9, 16]) {
      await page.locator(`[data-grid="${size}"]`).click();
      await page.locator('#btn-primary').click();
      await expect(page.locator('#game-overlay')).toBeHidden();

      const openingCheck = await page.evaluate(() => {
        const g = window.__ticTacMole.game;
        return {
          count: g.boards.length,
          everyHasOneX: g.boards.every((b) => b.cells.filter((c) => c === 1).length === 1),
          phase: g.phase,
        };
      });

      expect(openingCheck.count).toBe(size);
      expect(openingCheck.everyHasOneX).toBe(true);
      expect(openingCheck.phase).toBe('playing');

      // Reset back to title via evaluate for next size check
      await page.evaluate(() => {
        window.__ticTacMole.game.phase = 'title';
        window.__ticTacMole.game.onStateChange(window.__ticTacMole.game);
      });
    }

    expect(pageErrors).toEqual([]);
  });

  test('whack-a-mole gameplay: AI pops up, player responds, pause/resume, and timeout auto-move', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    await page.locator('[data-grid="4"]').click();
    await page.locator('#clock-slider').fill('8');
    await page.locator('#btn-primary').click();

    // Wait for first AI mole to pop up
    await page.waitForFunction(() => window.__ticTacMole.game.activeBoardIndex >= 0);

    // Pause and resume with P
    await page.keyboard.press('p');
    await expect(page.locator('#overlay-title')).toHaveText('Paused');
    await page.keyboard.press('p');
    await expect(page.locator('#game-overlay')).toBeHidden();

    // Play an optimal move on the active board via keyboard
    const moveResult = await page.evaluate(() => {
      const g = window.__ticTacMole.game;
      const b = g.boards[g.activeBoardIndex];
      const emptyIdx = b.cells.findIndex((c) => c === 0);
      const ok = g.handleActiveCellKey(emptyIdx);
      return { ok, score: g.score, movesPlayed: g.movesPlayed };
    });
    expect(moveResult.ok).toBe(true);
    expect(moveResult.score).toBeGreaterThan(0);
    expect(moveResult.movesPlayed).toBe(1);

    // Wait for next mole, then fast-forward clock to trigger timeout auto-move
    await page.waitForFunction(() => window.__ticTacMole.game.activeBoardIndex >= 0);
    const timeoutResult = await page.evaluate(() => {
      const g = window.__ticTacMole.game;
      const activeIdx = g.activeBoardIndex;
      const xBefore = g.boards[activeIdx].cells.filter((c) => c === 1).length;
      g.turnRemainingMs = 5;
      g.update(0.05);
      const xAfter = g.boards[activeIdx].cells.filter((c) => c === 1).length;
      return { timeouts: g.timeouts, xBefore, xAfter, streak: g.streak };
    });
    expect(timeoutResult.timeouts).toBe(1);
    expect(timeoutResult.xAfter).toBe(timeoutResult.xBefore + 1);
    expect(timeoutResult.streak).toBe(0);

    expect(pageErrors).toEqual([]);
  });

  test('perfect minimax AI never loses and full 4-board match completes cleanly', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    await page.locator('[data-grid="4"]').click();
    await page.locator('#btn-primary').click();

    // Simulate playing out the entire 4-board match with optimal replies
    const finalStats = await page.evaluate(async () => {
      const { evaluatePlayerMove } = await import('/src/game/ai.js');
      const g = window.__ticTacMole.game;

      let safety = 0;
      while (g.phase === 'playing' && safety < 200) {
        safety++;
        if (g.activeBoardIndex < 0) {
          g.update(0.4);
          continue;
        }
        const b = g.boards[g.activeBoardIndex];
        const emptyIdx = b.cells.findIndex((c) => c === 0);
        const evalRes = evaluatePlayerMove(b.cells, emptyIdx);
        const bestCell = evalRes.bestMoves[0] ?? emptyIdx;
        g.handleActiveCellKey(bestCell);
      }

      return {
        phase: g.phase,
        boardsHeld: g.boardsHeld,
        boardsWon: g.boardsWon,
        boardsLost: g.boardsLost,
        score: g.score,
        accuracyPct: g.accuracyPct,
      };
    });

    expect(finalStats.phase).toBe('matchOver');
    expect(finalStats.boardsWon).toBe(0); // Perfect AI never loses
    expect(finalStats.boardsHeld).toBe(4); // Optimal play holds all 4 boards!
    expect(finalStats.boardsLost).toBe(0);
    expect(finalStats.accuracyPct).toBe(100);
    expect(finalStats.score).toBeGreaterThan(1000);
    await expect(page.locator('#overlay-title')).toHaveText('Perfect Hold!');

    expect(pageErrors).toEqual([]);
  });

  test('timing difficulty slider spans 10.0s to 1.0s and updates HUD + turn clock', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    const slider = page.locator('#clock-slider');
    await expect(slider).toBeVisible();
    await expect(page.locator('#clock-readout')).toHaveText('Standard · 3.0s');

    // Left end -> 10.0s (easiest)
    await slider.fill('1');
    await expect(page.locator('#clock-readout')).toHaveText('Relaxed · 10.0s');
    await expect(page.locator('#pill-speed')).toHaveText('RELAXED · 10.0S');
    const maxSec = await page.evaluate(() => ({
      turnSeconds: window.__ticTacMole.game.turnSeconds,
      turnDurationMs: window.__ticTacMole.game.turnDurationMs,
    }));
    expect(maxSec.turnSeconds).toBe(10);
    expect(maxSec.turnDurationMs).toBe(10000);

    // Right end -> 1.0s (hardest)
    await slider.fill('10');
    await expect(page.locator('#clock-readout')).toHaveText('Blitz · 1.0s');
    await expect(page.locator('#pill-speed')).toHaveText('BLITZ · 1.0S');
    const minSec = await page.evaluate(() => ({
      turnSeconds: window.__ticTacMole.game.turnSeconds,
      turnDurationMs: window.__ticTacMole.game.turnDurationMs,
    }));
    expect(minSec.turnSeconds).toBe(1);
    expect(minSec.turnDurationMs).toBe(1000);

    // Mid-range value -> 5.5s
    await slider.fill('5.5');
    await expect(page.locator('#clock-readout')).toHaveText('Casual · 5.5s');
    const midSec = await page.evaluate(() => window.__ticTacMole.game.turnSeconds);
    expect(midSec).toBe(5.5);

    expect(pageErrors).toEqual([]);
  });

  test('random opponent glyph mode assigns circle, triangle, or square per grid tile', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorTrackers(page);
    await page.goto('/');

    // Classic mode uses only 'circle'
    await page.locator('[data-grid="4"]').click();
    await page.locator('[data-glyph-mode="classic"]').click();
    await expect(page.locator('#pill-glyph')).toHaveText('GLYPHS · CLASSIC ○');
    await page.locator('#btn-primary').click();

    const classicGlyphs = await page.evaluate(() => {
      const g = window.__ticTacMole.game;
      for (let i = 0; i < 6; i++) {
        if (g.activeBoardIndex < 0) g.update(0.4);
        if (g.activeBoardIndex >= 0) {
          const b = g.boards[g.activeBoardIndex];
          const emptyIdx = b.cells.findIndex((c) => c === 0);
          g.handleActiveCellKey(emptyIdx);
        }
      }
      const shapes = [];
      for (const b of g.boards) {
        for (let c = 0; c < 9; c++) {
          if (b.cells[c] === 2) shapes.push(b.cellGlyphs[c]);
        }
      }
      return shapes;
    });
    expect(classicGlyphs.length).toBeGreaterThan(0);
    expect(classicGlyphs.every((s) => s === 'circle')).toBe(true);

    // Return to title, switch to Random glyph mode on 16 boards
    await page.evaluate(() => {
      window.__ticTacMole.game.phase = 'title';
      window.__ticTacMole.game.onStateChange(window.__ticTacMole.game);
    });
    await page.locator('[data-grid="16"]').click();
    await page.locator('[data-glyph-mode="random"]').click();
    await expect(page.locator('#pill-glyph')).toHaveText('GLYPHS · RANDOM ○ △ □');
    await page.locator('#btn-primary').click();

    const randomResult = await page.evaluate(() => {
      const g = window.__ticTacMole.game;
      let steps = 0;
      while (g.phase === 'playing' && steps < 40) {
        steps++;
        if (g.activeBoardIndex < 0) {
          g.update(0.4);
          continue;
        }
        const b = g.boards[g.activeBoardIndex];
        const emptyIdx = b.cells.findIndex((c) => c === 0);
        g.handleActiveCellKey(emptyIdx);
      }
      // Force a render pass to exercise circle, triangle, and square drawing
      window.__ticTacMole.renderer.render(g);

      const shapes = [];
      for (const b of g.boards) {
        for (let c = 0; c < 9; c++) {
          if (b.cells[c] === 2) shapes.push(b.cellGlyphs[c]);
        }
      }
      return {
        totalAiTiles: shapes.length,
        uniqueShapes: [...new Set(shapes)],
        allValid: shapes.every((s) => s === 'circle' || s === 'triangle' || s === 'square'),
      };
    });

    expect(randomResult.totalAiTiles).toBeGreaterThanOrEqual(15);
    expect(randomResult.allValid).toBe(true);
    expect(randomResult.uniqueShapes.length).toBeGreaterThanOrEqual(2);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Classic Mode (?classic=1) plays single 3x3 board with relaxed clock, URL persistence, and separate high score', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorTrackers(page);
    await page.goto('/');

    // Toggle Classic Mode on welcome screen
    await page.locator('#btn-mode-classic').click();
    await expect(page.locator('#hud-classic-badge')).toBeVisible();
    await expect(page.locator('#hud-classic-badge')).toHaveText('CLASSIC');
    await expect(page.locator('#pill-speed')).toHaveText('RELAXED · NO CLOCK');
    expect(page.url()).toContain('classic=1');

    // Reload and confirm ?classic=1 persists
    await page.reload();
    await expect(page.locator('#hud-classic-badge')).toBeVisible();

    // Start Classic match: single empty 3x3 board, player moves first, no timeout
    await page.locator('#btn-primary').click();
    await expect(page.locator('#game-overlay')).toBeHidden();

    const stateCheck = await page.evaluate(() => {
      const g = window.__ticTacMole.game;
      // Advance 10 seconds with relaxed clock -> should not timeout
      g.update(10);
      return {
        classicMode: g.classicMode,
        boardCount: g.boards.length,
        activeBoardIndex: g.activeBoardIndex,
        isTimed: g.isTimed,
        timeouts: g.timeouts,
        emptyCells: g.boards[0].cells.filter((c) => c === 0).length,
      };
    });
    expect(stateCheck.classicMode).toBe(true);
    expect(stateCheck.boardCount).toBe(1);
    expect(stateCheck.activeBoardIndex).toBe(0);
    expect(stateCheck.isTimed).toBe(false);
    expect(stateCheck.timeouts).toBe(0);
    expect(stateCheck.emptyCells).toBe(9);

    // Play a move and confirm separate classic localStorage high score
    await page.keyboard.press('5');
    const storageCheck = await page.evaluate(() => ({
      classicHigh: Number(localStorage.getItem('tic-tac-mole-high-classic') || '0'),
      signatureHigh: Number(localStorage.getItem('tic-tac-mole-high') || '0'),
    }));
    expect(storageCheck.classicHigh).toBeGreaterThan(0);
    expect(storageCheck.signatureHigh).toBe(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Help modal (?), Escape dismiss/pause, and autostart deep-link work cleanly', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorTrackers(page);
    await page.goto('/?autostart=1');

    // ?autostart=1 bypasses welcome screen
    await expect(page.locator('#game-overlay')).toBeHidden();

    // ? opens Help modal and auto-pauses; Escape closes Help modal
    await page.keyboard.press('?');
    await expect(page.locator('#help-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#help-modal')).toBeHidden();

    // Resume via Escape, then pause again via Escape
    await expect(page.locator('#overlay-title')).toHaveText('Paused');
    await page.keyboard.press('Escape');
    await expect(page.locator('#game-overlay')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#overlay-title')).toHaveText('Paused');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('supports cell-depth, AI mistake rate, empty init, color switcharoo, and Free-for-All mode', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    // Select 4x4 cell depth, empty init, color switcharoo, and 25% AI mistake rate
    await page.locator('[data-grid="4"]').click();
    await page.locator('[data-board-dim="4"]').click();
    await page.locator('[data-random-init="false"]').click();
    await page.locator('[data-switcharoo="true"]').click();
    await page.locator('#mistake-slider').fill('25');

    await expect(page.locator('#mistake-readout')).toHaveText('25% · Win Burden');
    await expect(page.locator('#pill-ai')).toHaveText('AI MISTAKE 25%');
    await expect(page.locator('#pill-glyph')).toContainText('SWITCHAROO');
    expect(page.url()).toContain('dim=4');
    expect(page.url()).toContain('init=0');
    expect(page.url()).toContain('switcharoo=1');
    expect(page.url()).toContain('mistake=0.25');

    // Start match and verify 4x4 empty boards + switcharoo rendering
    await page.locator('#btn-primary').click();
    await expect(page.locator('#game-overlay')).toBeHidden();

    const sigCheck = await page.evaluate(() => {
      const g = window.__ticTacMole.game;
      const allEmptyBefore = g.boards.every(
        (b) => b.cells.length === 16 && b.cells.every((c) => c === 0)
      );
      g.update(0.4);
      const active = g.boards[g.activeBoardIndex];
      const aiColor = active ? active.cellColors[active.lastAiCell] : null;
      window.__ticTacMole.renderer.render(g);
      return { allEmptyBefore, boardDim: g.boardDim, aiColor };
    });
    expect(sigCheck.allEmptyBefore).toBe(true);
    expect(sigCheck.boardDim).toBe(4);
    expect(sigCheck.aiColor === 'playerX' || sigCheck.aiColor === 'aiO').toBe(true);

    // Switch to Free-for-All 2P mode via URL and verify per-board turn locking
    await page.goto('/?mode=ffa&ffaOp=2p&grid=4&init=0&autostart=1');
    await expect(page.locator('#hud-classic-badge')).toHaveText('FFA · 2P');

    const ffaCheck = await page.evaluate(() => {
      const g = window.__ticTacMole.game;
      const p1Move = g.handlePlayerMove(0, 4);
      const p2Move = g.handlePlayerMove(1, 4);
      const p1BlockedOn0 = g.handlePlayerMove(0, 0);
      const p1AllowedOn2 = g.handlePlayerMove(2, 4);
      window.__ticTacMole.renderer.render(g);
      return {
        isFreeForAll: g.isFreeForAll,
        isTwoPlayer: g.isTwoPlayer,
        p1Move,
        p2Move,
        p1BlockedOn0,
        p1AllowedOn2,
      };
    });
    expect(ffaCheck.isFreeForAll).toBe(true);
    expect(ffaCheck.isTwoPlayer).toBe(true);
    expect(ffaCheck.p1Move).toBe(true);
    expect(ffaCheck.p2Move).toBe(true);
    expect(ffaCheck.p1BlockedOn0).toBe(false);
    expect(ffaCheck.p1AllowedOn2).toBe(true);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('11-level difficulty sync integrates with selector, URL, localStorage, and external bar events', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    // Clean boot defaults to grade-10 (Normal)
    await expect(page.locator('#difficulty-select')).toHaveValue('grade-10');
    await expect(page.locator('#hud-difficulty')).toHaveText('Normal');
    await expect(page.locator('#clock-readout')).toHaveText('Standard · 3.0s');
    expect(page.url()).not.toContain('difficulty=');

    // Select Very Hard in game UI -> persists cognotik:difficulty, updates URL & knobs
    await page.locator('#difficulty-select').selectOption('very-hard');
    await expect(page.locator('#hud-difficulty')).toHaveText('V. Hard');
    await expect(page.locator('#clock-readout')).toHaveText('Fast · 1.8s');
    await expect(page.locator('#pill-grid')).toHaveText('4×4 · 16 BOARDS');
    await expect(page.locator('#pill-glyph')).toHaveText('GLYPHS · RANDOM ○ △ □');
    expect(page.url()).toContain('difficulty=very-hard');
    const storedAfterSelect = await page.evaluate(() =>
      localStorage.getItem('cognotik:difficulty')
    );
    expect(storedAfterSelect).toBe('very-hard');

    // Simulate external <cognotik-game-bar> change to Grade 4
    await page.evaluate(() => {
      localStorage.setItem('cognotik:difficulty', 'grade-4');
      document.dispatchEvent(
        new CustomEvent('cognotik:difficultychange', {
          detail: { id: 'grade-4', source: 'bar' },
        })
      );
    });
    await expect(page.locator('#difficulty-select')).toHaveValue('grade-4');
    await expect(page.locator('#hud-difficulty')).toHaveText('G4');
    await expect(page.locator('#clock-readout')).toHaveText('Relaxed · 8.0s');
    await expect(page.locator('#pill-grid')).toHaveText('2×2 · 4 BOARDS');
    await expect(page.locator('#pill-ai')).toHaveText('AI MISTAKE 30%');
    expect(page.url()).toContain('difficulty=grade-4');

    // Direct URL boot with ?difficulty=grade-3
    await page.goto('/?difficulty=grade-3');
    await expect(page.locator('#difficulty-select')).toHaveValue('grade-3');
    await expect(page.locator('#hud-difficulty')).toHaveText('G3');
    await expect(page.locator('#clock-readout')).toHaveText('Relaxed · 9.0s');
    await expect(page.locator('#pill-ai')).toHaveText('AI MISTAKE 35%');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('Hex geometry toggle works across modes, persists via ?geo=hex and ?hex=1, and renders hex boards cleanly', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    // Toggle Board Geometry to Hex
    await page.locator('[data-board-geo="hex"]').click();
    await expect(page.locator('[data-board-geo="hex"]')).toHaveClass(/active/);
    await expect(page.locator('#pill-grid')).toContainText('HEX');
    expect(page.url()).toContain('geo=hex');

    // Start Signature 4-board Hex match and play via canvas click on a hex cell center
    await page.locator('[data-grid="4"]').click();
    await page.locator('#btn-primary').click();
    await expect(page.locator('#game-overlay')).toBeHidden();
    await page.waitForFunction(() => window.__ticTacMole.game.activeBoardIndex >= 0);

    const clickResult = await page.evaluate(() => {
      const g = window.__ticTacMole.game;
      const bIdx = g.activeBoardIndex;
      const b = g.boards[bIdx];
      const emptyIdx = b.cells.findIndex((c) => c === 0);
      const pt = g.getCellCenter(bIdx, emptyIdx);
      const hit = g.hitTest(pt.x, pt.y);
      const ok = g.handlePlayerMove(hit.boardIndex, hit.cellIndex);
      window.__ticTacMole.renderer.render(g);
      return {
        isHex: g.isHex,
        boardGeo: b.geometry,
        hitMatch: hit.boardIndex === bIdx && hit.cellIndex === emptyIdx,
        ok,
        movesPlayed: g.movesPlayed,
      };
    });
    expect(clickResult.isHex).toBe(true);
    expect(clickResult.boardGeo).toBe('hex');
    expect(clickResult.hitMatch).toBe(true);
    expect(clickResult.ok).toBe(true);
    expect(clickResult.movesPlayed).toBe(1);

    // Direct deep link via ?hex=1&classic=1&autostart=1
    await page.goto('/?hex=1&classic=1&autostart=1');
    await expect(page.locator('#game-overlay')).toBeHidden();
    const aliasCheck = await page.evaluate(() => ({
      isHex: window.__ticTacMole.game.isHex,
      classicMode: window.__ticTacMole.game.classicMode,
      boardGeo: window.__ticTacMole.game.boards[0]?.geometry,
    }));
    expect(aliasCheck.isHex).toBe(true);
    expect(aliasCheck.classicMode).toBe(true);
    expect(aliasCheck.boardGeo).toBe('hex');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });
});
