import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WIN_LINES,
  HEX_WIN_LINES,
  getWinLines,
  checkWinner,
  minimax,
  pickPerfectAiMove,
  pickAiMove,
  pickAiMoveWithResult,
  evaluatePlayerMove,
  isPlayerForcedWin,
} from '../src/game/ai.js';
import { createSeededRng } from '../src/rng.js';

test('WIN_LINES covers all 8 rows, columns, and diagonals', () => {
  assert.equal(WIN_LINES.length, 8);
  for (const line of WIN_LINES) {
    assert.equal(line.length, 3);
    const board = Array(9).fill(0);
    for (const idx of line) board[idx] = 1;
    const res = checkWinner(board);
    assert.equal(res.winner, 1);
    assert.deepEqual(res.line, line);
  }
});

test('checkWinner detects ongoing game, wins, and draws', () => {
  assert.deepEqual(checkWinner([0, 0, 0, 0, 0, 0, 0, 0, 0]), { winner: null, line: null });
  assert.deepEqual(checkWinner([2, 2, 2, 1, 1, 0, 0, 0, 0]), { winner: 2, line: [0, 1, 2] });
  assert.deepEqual(checkWinner([1, 2, 1, 1, 2, 2, 2, 1, 1]), { winner: 'draw', line: null });
});

test('minimax evaluates empty board as a forced draw (0)', () => {
  assert.equal(minimax([0, 0, 0, 0, 0, 0, 0, 0, 0], 1), 0);
  assert.equal(minimax([0, 0, 0, 0, 0, 0, 0, 0, 0], 2), 0);
});

test('pickPerfectAiMove takes immediate win and blocks immediate threats', () => {
  // O can win immediately at cell 2
  const winBoard = [2, 2, 0, 1, 1, 0, 0, 0, 0];
  assert.equal(pickPerfectAiMove(winBoard, createSeededRng(1)), 2);

  // X threatens to win at cell 2; O must block at cell 2
  const blockBoard = [1, 1, 0, 0, 2, 0, 0, 0, 0];
  assert.equal(pickPerfectAiMove(blockBoard, createSeededRng(2)), 2);

  // Full board returns -1
  assert.equal(pickPerfectAiMove([1, 2, 1, 1, 2, 2, 2, 1, 1]), -1);
});

test('perfect AI (O) never loses against any opening X cell under optimal play', () => {
  const rng = createSeededRng(42);
  for (let opening = 0; opening < 9; opening++) {
    const cells = Array(9).fill(0);
    cells[opening] = 1;
    let turn = 2;
    while (checkWinner(cells).winner === null) {
      if (turn === 2) {
        const move = pickPerfectAiMove(cells, rng);
        assert.ok(move >= 0 && cells[move] === 0);
        cells[move] = 2;
        turn = 1;
      } else {
        // Player plays an optimal move
        const empties = cells.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
        const evalRes = evaluatePlayerMove(cells, empties[0]);
        const best = evalRes.bestMoves[0];
        cells[best] = 1;
        turn = 2;
      }
    }
    const { winner } = checkWinner(cells);
    assert.notEqual(winner, 1, `Perfect AI lost from opening cell ${opening}`);
  }
});

test('pickAiMove supports easy, normal, and unbeatable difficulties', () => {
  const rng = createSeededRng(7);
  // Normal always takes an immediate winning move
  const winBoard = [2, 2, 0, 1, 0, 0, 1, 0, 0];
  assert.equal(pickAiMove(winBoard, 'normal', rng), 2);
  assert.equal(pickAiMove(winBoard, 'unbeatable', rng), 2);

  // Easy returns a valid empty square
  const easyMove = pickAiMove([1, 0, 0, 0, 2, 0, 0, 0, 0], 'easy', rng);
  assert.ok(easyMove >= 0 && easyMove < 9 && easyMove !== 0 && easyMove !== 4);

  // Full board returns -1 for all difficulties
  const full = [1, 2, 1, 1, 2, 2, 2, 1, 1];
  assert.equal(pickAiMove(full, 'easy', rng), -1);
  assert.equal(pickAiMove(full, 'normal', rng), -1);
});

test('evaluatePlayerMove distinguishes optimal blocks from blunders', () => {
  // O threatens win at cell 2: X must play 2
  const board = [2, 2, 0, 1, 0, 0, 0, 0, 1];
  const good = evaluatePlayerMove(board, 2);
  assert.equal(good.isOptimal, true);
  assert.ok(good.bestMoves.includes(2));

  const blunder = evaluatePlayerMove(board, 4);
  assert.equal(blunder.isOptimal, false);
});

test('getWinLines and checkWinner support 4x4 and 5x5 cell-depth boards', () => {
  assert.equal(getWinLines(4).length, 10); // 4 rows + 4 cols + 2 diags
  assert.equal(getWinLines(5).length, 12); // 5 rows + 5 cols + 2 diags

  const board4 = Array(16).fill(0);
  // Main diagonal on 4x4: 0, 5, 10, 15
  board4[0] = 1;
  board4[5] = 1;
  board4[10] = 1;
  assert.equal(checkWinner(board4, 4).winner, null);
  board4[15] = 1;
  assert.deepEqual(checkWinner(board4, 4), { winner: 1, line: [0, 5, 10, 15] });

  // AI blocks immediate 4-in-a-row threat on 4x4
  board4[15] = 0;
  const aiBlock = pickPerfectAiMove(board4, createSeededRng(3), 4);
  assert.equal(aiBlock, 15);
});

test('pickAiMoveWithResult with mistakeProb=1.0 makes a suboptimal mistake creating a forced X win', () => {
  // X opened at center (4). Optimal O reply is a corner (0,2,6,8); playing an edge (1,3,5,7) gives X a forced win!
  const cells = [0, 0, 0, 0, 1, 0, 0, 0, 0];
  const res = pickAiMoveWithResult(cells, {
    difficulty: 'unbeatable',
    mistakeProb: 1.0,
    rng: createSeededRng(11),
    dim: 3,
  });
  assert.equal(res.madeMistake, true);
  assert.equal(res.createsForcedWin, true);
  assert.ok([1, 3, 5, 7].includes(res.cell));

  const after = cells.slice();
  after[res.cell] = 2;
  assert.equal(isPlayerForcedWin(after, 3), true);
});

test('hex geometry win lines cover 3 hex axes (7 lines for 3x3, 9 for 4x4, 11 for 5x5) and exclude non-collinear main diagonal', () => {
  assert.equal(HEX_WIN_LINES.length, 7);
  assert.equal(getWinLines(4, 'hex').length, 9);
  assert.equal(getWinLines(5, 'hex').length, 11);

  // [0, 4, 8] is NOT a collinear line in an axial hex rhombus
  const nonHexDiag = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  assert.equal(checkWinner(nonHexDiag, 3, 'square').winner, 1);
  assert.equal(checkWinner(nonHexDiag, 3, 'hex').winner, null);

  // [2, 4, 6] IS the collinear hex anti-diagonal (q + r = 2)
  const hexDiag = [0, 0, 1, 0, 1, 0, 1, 0, 0];
  assert.deepEqual(checkWinner(hexDiag, 3, 'hex'), { winner: 1, line: [2, 4, 6] });
});

test('perfect hex AI (O) never loses from any opening X cell on 3x3 hex rhombus', () => {
  const rng = createSeededRng(77);
  assert.equal(minimax(Array(9).fill(0), 1, 'hex'), 0);
  assert.equal(minimax(Array(9).fill(0), 2, 'hex'), 0);

  for (let opening = 0; opening < 9; opening++) {
    const cells = Array(9).fill(0);
    cells[opening] = 1;
    let turn = 2;
    while (checkWinner(cells, 3, 'hex').winner === null) {
      if (turn === 2) {
        const move = pickPerfectAiMove(cells, rng, 3, 'hex');
        assert.ok(move >= 0 && cells[move] === 0);
        cells[move] = 2;
        turn = 1;
      } else {
        const empties = cells.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
        const evalRes = evaluatePlayerMove(cells, empties[0], 3, 'hex');
        const best = evalRes.bestMoves[0];
        cells[best] = 1;
        turn = 2;
      }
    }
    const { winner } = checkWinner(cells, 3, 'hex');
    assert.notEqual(winner, 1, `Perfect hex AI lost from opening cell ${opening}`);
  }
});

test('hex AI blocks immediate 4-in-a-row along hex anti-diagonal on 4x4 board', () => {
  const board4 = Array(16).fill(0);
  // Anti-diagonal q + r = 3: cells 3, 6, 9, 12
  board4[3] = 1;
  board4[6] = 1;
  board4[9] = 1;
  assert.equal(checkWinner(board4, 4, 'hex').winner, null);
  const block = pickPerfectAiMove(board4, createSeededRng(9), 4, 'hex');
  assert.equal(block, 12);
});
