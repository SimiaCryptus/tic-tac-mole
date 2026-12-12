import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTY_LEVELS, normalizeDifficulty } from '../src/difficultySync.js';
import { getDifficultyConfig } from '../src/difficultyConfig.js';
import { GameState, DEFAULT_TURN_SECONDS, DEFAULT_BOARD_DIM } from '../src/game/state.js';

if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

function createMocks() {
  const noop = () => {};
  return {
    colorGraph: {
      setBiome: noop,
      triggerDangerFlash: noop,
      triggerMolePop: noop,
      triggerOptimalShift: noop,
      triggerBoardHeldShift: noop,
      update: noop,
      get: () => '#ffffff',
    },
    audio: {
      resetVoice: noop,
      rotateVoice: noop,
      update: noop,
      sfx: {
        stopTimerHum: noop,
        playOpeningPing: noop,
        playTimeout: noop,
        playMolePop: noop,
        playPlayerMove: noop,
        playBoardResolved: noop,
        playMatchEnd: noop,
      },
    },
  };
}

test('getDifficultyConfig returns valid, finite, monotonic parameters across all 11 levels', () => {
  assert.equal(DIFFICULTY_LEVELS.length, 11);

  const classicRank = { easy: 0, normal: 1, unbeatable: 2 };
  const glyphRank = { classic: 0, random: 1 };

  let prev = null;
  for (const lvl of DIFFICULTY_LEVELS) {
    const cfg = getDifficultyConfig(lvl.id);
    assert.equal(cfg.id, lvl.id);
    assert.equal(cfg.rank, lvl.rank);
    assert.ok(cfg.label && cfg.shortLabel);
    assert.ok(cfg.gridSize === 4 || cfg.gridSize === 9 || cfg.gridSize === 16);
    assert.equal(cfg.boardDim, 3);
    assert.ok(
      Number.isFinite(cfg.turnSeconds) && cfg.turnSeconds >= 1.0 && cfg.turnSeconds <= 10.0
    );
    assert.ok(
      Number.isFinite(cfg.aiMistakeProb) && cfg.aiMistakeProb >= 0 && cfg.aiMistakeProb <= 0.5
    );
    assert.ok(Number.isFinite(cfg.moleDelayScale) && cfg.moleDelayScale > 0);
    assert.ok(
      Number.isFinite(cfg.clockMinRatio) && cfg.clockMinRatio > 0.4 && cfg.clockMinRatio < 1
    );
    assert.ok(cfg.classicDifficulty in classicRank);
    assert.ok(cfg.glyphMode in glyphRank);
    assert.equal(typeof cfg.colorSwitcharoo, 'boolean');

    if (prev) {
      assert.ok(cfg.gridSize >= prev.gridSize, `gridSize monotonic at ${cfg.id}`);
      assert.ok(cfg.turnSeconds < prev.turnSeconds, `turnSeconds strictly decreases at ${cfg.id}`);
      assert.ok(cfg.aiMistakeProb <= prev.aiMistakeProb, `aiMistakeProb monotonic at ${cfg.id}`);
      assert.ok(
        cfg.moleDelayScale < prev.moleDelayScale,
        `moleDelayScale strictly decreases at ${cfg.id}`
      );
      assert.ok(
        cfg.clockMinRatio < prev.clockMinRatio,
        `clockMinRatio strictly decreases at ${cfg.id}`
      );
      assert.ok(
        classicRank[cfg.classicDifficulty] >= classicRank[prev.classicDifficulty],
        `classicDifficulty monotonic at ${cfg.id}`
      );
      assert.ok(
        glyphRank[cfg.glyphMode] >= glyphRank[prev.glyphMode],
        `glyphMode monotonic at ${cfg.id}`
      );
      assert.ok(
        Number(cfg.colorSwitcharoo) >= Number(prev.colorSwitcharoo),
        `colorSwitcharoo monotonic at ${cfg.id}`
      );
    }
    prev = cfg;
  }
});

test('grade-10 (Normal) preserves the exact original default gameplay balance', () => {
  const normal = getDifficultyConfig('grade-10');
  assert.equal(normal.id, 'grade-10');
  assert.equal(normal.gridSize, 9);
  assert.equal(normal.boardDim, DEFAULT_BOARD_DIM);
  assert.equal(normal.turnSeconds, DEFAULT_TURN_SECONDS);
  assert.equal(normal.aiMistakeProb, 0);
  assert.equal(normal.classicDifficulty, 'normal');
  assert.equal(normal.glyphMode, 'classic');
  assert.equal(normal.colorSwitcharoo, false);
  assert.equal(normal.moleDelayScale, 1.0);
  assert.equal(normal.clockMinRatio, 0.62);

  assert.equal(normalizeDifficulty('normal'), 'grade-10');
  assert.equal(normalizeDifficulty('medium'), 'grade-10');
});

test('GameState.applyDifficultyConfig updates state cleanly for title and live mid-match changes', () => {
  const gs = new GameState(createMocks());
  const g3 = getDifficultyConfig('grade-3');
  gs.applyDifficultyConfig(g3);

  assert.equal(gs.difficultyId, 'grade-3');
  assert.equal(gs.gridSize, 4);
  assert.equal(gs.boards.length, 4);
  assert.equal(gs.turnSeconds, 9.0);
  assert.equal(gs.aiMistakeProb, 0.35);
  assert.equal(gs.classicDifficulty, 'easy');
  assert.equal(gs.moleDelayScale, 1.6);

  // Start match, then apply an external liveOnly difficulty bump to insane
  gs.startMatch({ seed: 42 });
  assert.equal(gs.boards.length, 4);

  const insane = getDifficultyConfig('insane');
  gs.applyDifficultyConfig(insane, { liveOnly: true });
  assert.equal(gs.difficultyId, 'insane');
  assert.equal(gs.boards.length, 4); // Active match geometry preserved
  assert.equal(gs.signatureGridSize, 16); // Next match queued for 16 boards
  assert.equal(gs.turnSeconds, 1.3);
  assert.equal(gs.aiMistakeProb, 0);
  assert.equal(gs.glyphMode, 'random');
  assert.equal(gs.colorSwitcharoo, true);
});
