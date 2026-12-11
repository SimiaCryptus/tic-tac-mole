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
    get: () => '#ffffff',
  };
  const audio = {
    resetVoice: noop,
    rotateVoice: noop,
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
  for (const size of [4, 9, 16]) {
    gs.setGridSize(size);
    assert.equal(gs.cols, GRID_MODES[size].cols);
    for (let b = 0; b < size; b++) {
      for (let c = 0; c < 9; c++) {
        const pt = gs.getCellCenter(b, c);
        const hit = gs.hitTest(pt.x, pt.y);
        assert.deepEqual(hit, { boardIndex: b, cellIndex: c });
      }
    }
  }
});
