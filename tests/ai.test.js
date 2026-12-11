import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WIN_LINES,
  checkWinner,
  minimax,
  pickPerfectAiMove,
  pickAiMove,
  evaluatePlayerMove,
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
