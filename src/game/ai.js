/**
 * 100% Perfect Minimax Tic-Tac-Toe AI & Move Optimality Evaluator.
 *
 * Cell values:
 *   0 = empty
 *   1 = X (Player)
 *   2 = O (AI)
 *
 * Memoizes over all 3^9 = 19,683 board states using depth-adjusted scores
 * from O's perspective (AI maximizes, Player minimizes) so O always wins
 * as fast as possible, never loses, and prefers high-pressure traps on ties.
 */

export const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187, 6561];
// Memo tables indexed by boardKey (0..19682), storing score + 100 (0 = unset)
const memoO = new Int16Array(19683);
const memoX = new Int16Array(19683);

export function checkWinner(cells) {
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    const v = cells[a];
    if (v !== 0 && v === cells[b] && v === cells[c]) {
      return { winner: v, line: WIN_LINES[i] };
    }
  }
  for (let i = 0; i < 9; i++) {
    if (cells[i] === 0) return { winner: null, line: null };
  }
  return { winner: 'draw', line: null };
}

function encodeBoard(cells) {
  let key = 0;
  for (let i = 0; i < 9; i++) {
    key += cells[i] * POW3[i];
  }
  return key;
}

/**
 * Minimax score from O's perspective:
 *  > 0 : forced O win (higher = faster win)
 *  = 0 : forced draw
 *  < 0 : forced X win (lower = faster X win)
 */
export function minimax(cells, turn) {
  const key = encodeBoard(cells);
  const table = turn === 2 ? memoO : memoX;
  const cached = table[key];
  if (cached !== 0) return cached - 100;

  const { winner } = checkWinner(cells);
  if (winner === 2) {
    table[key] = 10 + 100;
    return 10;
  }
  if (winner === 1) {
    table[key] = -10 + 100;
    return -10;
  }
  if (winner === 'draw') {
    table[key] = 0 + 100;
    return 0;
  }

  let best = turn === 2 ? -99 : 99;
  for (let i = 0; i < 9; i++) {
    if (cells[i] !== 0) continue;
    cells[i] = turn;
    let val = minimax(cells, turn === 2 ? 1 : 2);
    cells[i] = 0;
    // Depth-adjust so faster wins and slower losses are strictly preferred
    if (val > 0) val -= 1;
    else if (val < 0) val += 1;

    if (turn === 2) {
      if (val > best) best = val;
    } else {
      if (val < best) best = val;
    }
  }

  table[key] = best + 100;
  return best;
}

/**
 * Count how many optimal replies X has after O makes a move.
 * Fewer optimal replies = sharper tactical pressure on the player.
 */
function countPlayerOptimalReplies(cells) {
  const { winner } = checkWinner(cells);
  if (winner !== null) return 0;

  let bestX = 99;
  const scores = [];
  for (let i = 0; i < 9; i++) {
    if (cells[i] !== 0) continue;
    cells[i] = 1;
    let val = minimax(cells, 2);
    cells[i] = 0;
    if (val > 0) val -= 1;
    else if (val < 0) val += 1;
    scores.push(val);
    if (val < bestX) bestX = val;
  }
  const bestSign = Math.sign(bestX);
  let count = 0;
  for (let i = 0; i < scores.length; i++) {
    if (Math.sign(scores[i]) <= bestSign) count++;
  }
  return count;
}

/**
 * Pick a 100% mathematically perfect move for AI (O).
 * Among equally optimal moves, favors moves that leave the player with the
 * fewest safe replies (maximizing speed-chess trap pressure), breaking ties randomly.
 */
export function pickPerfectAiMove(cells, rng = Math.random) {
  const work = cells.slice();
  let bestVal = -99;
  const moveScores = [];

  for (let i = 0; i < 9; i++) {
    if (work[i] !== 0) continue;
    work[i] = 2;
    let val = minimax(work, 1);
    if (val > 0) val -= 1;
    else if (val < 0) val += 1;
    const replies = countPlayerOptimalReplies(work);
    work[i] = 0;
    moveScores.push({ cell: i, val, replies });
    if (val > bestVal) bestVal = val;
  }

  if (moveScores.length === 0) return -1;

  const optimal = moveScores.filter((m) => m.val === bestVal);
  // Among optimal moves, prefer sharpest tactical pressure (fewest safe replies)
  let minReplies = Infinity;
  for (const m of optimal) {
    if (m.replies < minReplies) minReplies = m.replies;
  }
  const sharpest = optimal.filter((m) => m.replies === minReplies);
  const pool = sharpest.length > 0 ? sharpest : optimal;
  return pool[Math.floor(rng() * pool.length)].cell;
}

/**
 * Pick an AI (O) move for a given difficulty ('easy' | 'normal' | 'unbeatable').
 * Signature mode always uses 'unbeatable'; Classic mode lets players choose.
 */
export function pickAiMove(cells, difficulty = 'unbeatable', rng = Math.random) {
  if (difficulty === 'unbeatable') {
    return pickPerfectAiMove(cells, rng);
  }
  const empties = [];
  for (let i = 0; i < 9; i++) {
    if (cells[i] === 0) empties.push(i);
  }
  if (empties.length === 0) return -1;

  if (difficulty === 'normal') {
    // Always take an immediate winning move if available
    const work = cells.slice();
    for (const idx of empties) {
      work[idx] = 2;
      if (checkWinner(work).winner === 2) return idx;
      work[idx] = 0;
    }
    if (rng() < 0.65) {
      return pickPerfectAiMove(cells, rng);
    }
    return empties[Math.floor(rng() * empties.length)];
  }

  // 'easy': mostly random with occasional optimal play
  if (rng() < 0.25) {
    return pickPerfectAiMove(cells, rng);
  }
  return empties[Math.floor(rng() * empties.length)];
}

/**
 * Evaluate whether the player's move (X) preserves the optimal game-theoretic outcome.
 */
export function evaluatePlayerMove(cells, cellIndex) {
  const work = cells.slice();
  let bestVal = 99;
  let chosenVal = 99;
  const candidates = [];

  for (let i = 0; i < 9; i++) {
    if (work[i] !== 0) continue;
    work[i] = 1;
    let val = minimax(work, 2);
    work[i] = 0;
    if (val > 0) val -= 1;
    else if (val < 0) val += 1;
    candidates.push({ cell: i, val });
    if (val < bestVal) bestVal = val;
    if (i === cellIndex) chosenVal = val;
  }

  const bestSign = Math.sign(bestVal);
  const chosenSign = Math.sign(chosenVal);
  const bestMoves = candidates.filter((c) => Math.sign(c.val) <= bestSign).map((c) => c.cell);

  return {
    isOptimal: chosenSign <= bestSign,
    bestMoves,
    bestVal,
    chosenVal,
  };
}
