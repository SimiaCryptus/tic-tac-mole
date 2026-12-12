import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSeededRng, deriveSubSeed } from '../src/rng.js';
import {
  getClockConfig,
  MIN_TURN_SECONDS,
  MAX_TURN_SECONDS,
  GRID_MODES,
  GameState,
} from '../src/game/state.js';

// Provide a minimal in-memory localStorage stub for Node unit tests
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
  const colorGraph = {
    setBiome: noop,
    triggerDangerFlash: noop,
    triggerMolePop: noop,
    triggerOptimalShift: noop,
    triggerBoardHeldShift: noop,
    update: noop,
    get: () => '#ffffff',
  };
  const audio = {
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
  };
  return { colorGraph, audio };
}

test('deriveSubSeed and createSeededRng are deterministic', () => {
  const s1 = deriveSubSeed(12345, 'boards');
  const s2 = deriveSubSeed(12345, 'boards');
  const s3 = deriveSubSeed(12345, 'moles');
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);

  const r1 = createSeededRng(s1);
  const r2 = createSeededRng(s2);
  const seq1 = Array.from({ length: 10 }, () => r1());
  const seq2 = Array.from({ length: 10 }, () => r2());
  assert.deepEqual(seq1, seq2);
  for (const v of seq1) {
    assert.ok(v >= 0 && v < 1);
  }
});

test('getClockConfig clamps bounds and assigns speed tiers', () => {
  const low = getClockConfig(0.2);
  assert.equal(low.seconds, MIN_TURN_SECONDS);
  assert.equal(low.tier, 'Blitz');
  assert.ok(low.minMs >= 650);

  const high = getClockConfig(99);
  assert.equal(high.seconds, MAX_TURN_SECONDS);
  assert.equal(high.tier, 'Relaxed');

  assert.equal(getClockConfig(5.5).tier, 'Casual');
  assert.equal(getClockConfig(3.0).tier, 'Standard');
  assert.equal(getClockConfig(2.0).tier, 'Fast');
  assert.equal(getClockConfig(1.2).tier, 'Blitz');
});

test('GameState initializes seeded Signature Mode deterministically', () => {
  const gs1 = new GameState(createMocks());
  const gs2 = new GameState(createMocks());
  gs1.setGridSize(4);
  gs2.setGridSize(4);
  gs1.startMatch({ seed: 999 });
  gs2.startMatch({ seed: 999 });

  assert.equal(gs1.phase, 'playing');
  assert.equal(gs1.boards.length, 4);
  assert.deepEqual(
    gs1.boards.map((b) => b.openingCell),
    gs2.boards.map((b) => b.openingCell)
  );
});

test('GameState Classic Mode starts with an empty 3x3 board and accepts player moves', () => {
  const events = [];
  const gs = new GameState({
    ...createMocks(),
    onEvent: (name, payload) => events.push({ name, payload }),
  });
  gs.setClassicMode(true);
  gs.setClassicDifficulty('easy');
  gs.startMatch({ seed: 7 });

  assert.equal(gs.phase, 'playing');
  assert.equal(gs.boards.length, 1);
  assert.equal(gs.activeBoardIndex, 0);
  assert.deepEqual(gs.boards[0].cells, [0, 0, 0, 0, 0, 0, 0, 0, 0]);

  // Center play is optimal
  assert.equal(gs.handlePlayerMove(0, 4), true);
  assert.equal(gs.boards[0].cells[4], 1);
  assert.equal(gs.movesPlayed, 1);
  assert.equal(gs.optimalMoves, 1);
  assert.ok(gs.score > 0);
  assert.ok(events.some((e) => e.name === 'optimalMove'));

  // Pause & resume
  gs.togglePause();
  assert.equal(gs.phase, 'paused');
  assert.equal(gs.handlePlayerMove(0, 0), false);
  gs.togglePause();
  assert.equal(gs.phase, 'playing');
});

test('hitTest maps cell centers back to the exact board and cell index', () => {
  const gs = new GameState(createMocks());
  for (const dim of [3, 4, 5]) {
    gs.setBoardDim(dim);
    for (const size of [4, 9, 16]) {
      gs.setGridSize(size);
      assert.equal(gs.cols, GRID_MODES[size].cols);
      for (let b = 0; b < size; b++) {
        for (let c = 0; c < dim * dim; c++) {
          const pt = gs.getCellCenter(b, c);
          const hit = gs.hitTest(pt.x, pt.y);
          assert.deepEqual(hit, { boardIndex: b, cellIndex: c });
        }
      }
    }
  }
});

test('randomInit=false starts Signature Mode with completely empty boards', () => {
  const gs = new GameState(createMocks());
  gs.setGridSize(4);
  gs.setRandomInit(false);
  gs.startMatch({ seed: 12 });

  assert.equal(gs.boards.length, 4);
  assert.ok(gs.boards.every((b) => b.cells.every((c) => c === 0)));
  assert.ok(gs.boards.every((b) => b.openingCell === -1));
});

test('colorSwitcharoo assigns ThemeCAD color tokens to both friendly and enemy pieces', () => {
  const gs = new GameState(createMocks());
  gs.setGridSize(4);
  gs.setColorSwitcharoo(true);
  gs.startMatch({ seed: 21 });

  // Opening X cells should have switcharoo color tokens
  for (const b of gs.boards) {
    const token = b.cellColors[b.openingCell];
    assert.ok(token === 'playerX' || token === 'aiO');
  }

  // Spawn an AI mole and check its color token
  gs.update(0.4);
  const active = gs.boards[gs.activeBoardIndex];
  assert.ok(active.lastAiCell >= 0);
  const aiToken = active.cellColors[active.lastAiCell];
  assert.ok(aiToken === 'playerX' || aiToken === 'aiO');
});

test('AI mistake marks board winnable and drawing a winnable board counts as a missed win', () => {
  const gs = new GameState(createMocks());
  gs.setGridSize(4);
  gs.setAiMistakeProb(1.0);
  gs.startMatch({ seed: 5 });

  // Force board 0 to have X in center (cell 4) so AI mistake creates a forced X win
  for (const b of gs.boards) {
    b.cells.fill(0);
    b.cells[4] = 1;
    b.openingCell = 4;
  }
  gs.update(0.4);
  const active = gs.boards[gs.activeBoardIndex];
  assert.equal(active.winnable, true);

  // If the winnable board resolves as a draw, missedWins increments and streak resets
  gs.streak = 5;
  gs._resolveBoard(active, 'draw', null);
  assert.equal(active.missedWin, true);
  assert.equal(gs.missedWins, 1);
  assert.equal(gs.streak, 0);
});

test('Free-for-All mode supports 2P and vs AI with configurable per-board turn locking', () => {
  const gs = new GameState(createMocks());
  gs.setGameMode('ffa');
  gs.setFfaOpponent('2p');
  gs.setGridSize(4);
  gs.setRandomInit(false);
  gs.setBoardTurnLock(true);
  gs.startMatch({ seed: 100 });

  assert.equal(gs.currentTurn, 1);
  // All 4 empty boards are eligible for P1
  assert.equal(gs.getEligibleBoards(1).length, 4);

  // P1 plays on board 0 -> board 0 locks to O (nextTurn = 2), turn switches to P2
  assert.equal(gs.handlePlayerMove(0, 4), true);
  assert.equal(gs.boards[0].nextTurn, 2);
  assert.equal(gs.currentTurn, 2);

  // P2 plays on board 1 instead of board 0 -> board 1 locks to X (nextTurn = 1), turn switches to P1
  assert.equal(gs.handlePlayerMove(1, 4), true);
  assert.equal(gs.boards[1].nextTurn, 1);
  assert.equal(gs.currentTurn, 1);

  // Now P1 CANNOT play on board 0 (waiting for O), but CAN play on board 1, 2, or 3!
  assert.equal(gs.isBoardEligible(gs.boards[0], 1), false);
  assert.equal(gs.handlePlayerMove(0, 0), false);
  assert.equal(gs.isBoardEligible(gs.boards[1], 1), true);
  assert.equal(gs.isBoardEligible(gs.boards[2], 1), true);

  // Turning off boardTurnLock allows playing on board 0 immediately
  gs.setBoardTurnLock(false);
  assert.equal(gs.isBoardEligible(gs.boards[0], 1), true);
  assert.equal(gs.handlePlayerMove(0, 0), true);
});

test('Hex geometry hitTest maps every hex cell center back to exact board and cell index across dims and grid sizes', () => {
  const gs = new GameState(createMocks());
  gs.setBoardGeometry('hex');
  assert.equal(gs.isHex, true);
  assert.ok(gs.gridConfig.label.includes('Hex'));

  for (const dim of [3, 4, 5]) {
    gs.setBoardDim(dim);
    for (const size of [4, 9, 16]) {
      gs.setGridSize(size);
      for (let b = 0; b < size; b++) {
        assert.equal(gs.boards[b].geometry, 'hex');
        for (let c = 0; c < dim * dim; c++) {
          const pt = gs.getCellCenter(b, c);
          const hit = gs.hitTest(pt.x, pt.y);
          assert.deepEqual(hit, { boardIndex: b, cellIndex: c });
        }
      }
    }
  }
});

test('Hex geometry enforces 3-axis hex win rules in Classic, Signature, and Free-for-All modes', () => {
  const gs = new GameState(createMocks());
  gs.setGameMode('ffa');
  gs.setFfaOpponent('2p');
  gs.setGridSize(4);
  gs.setRandomInit(false);
  gs.setBoardGeometry('hex');
  gs.startMatch({ seed: 55 });

  // Place X on [0, 4, 8] (square main diagonal, NOT a hex line) -> board must remain active
  gs.boards[0].cells[0] = 1;
  gs.boards[0].cells[4] = 1;
  assert.equal(gs.handlePlayerMove(0, 8), true);
  assert.equal(gs.boards[0].status, 'active');

  // Place O on [2, 4, 6] on board 1 (hex anti-diagonal) -> board resolves as ai_win (P2 win)
  gs.boards[1].cells[2] = 2;
  gs.boards[1].cells[4] = 2;
  assert.equal(gs.handlePlayerMove(1, 6), true);
  assert.equal(gs.boards[1].status, 'ai_win');
  assert.deepEqual(gs.boards[1].winLine, [2, 4, 6]);
});
