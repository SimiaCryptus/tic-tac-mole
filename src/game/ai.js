/**
 * Tic-Tac-Toe AI & Move Optimality Evaluator.
 *
 * Supports configurable sub-board dimensions (3x3, 4x4, 5x5; N-in-a-row to win)
 * and configurable AI mistake probability.
 *
 * Cell values:
 *   0 = empty
 *   1 = X (Player / Player 1)
 *   2 = O (AI / Player 2)
 *
 * For 3x3 boards, memoizes over all 3^9 = 19,683 states using depth-adjusted
 * exact minimax from O's perspective (AI maximizes, Player minimizes).
 * For 4x4 and 5x5 boards, uses depth-limited alpha-beta search with tactical
 * move ordering and line-potential heuristics.
 */

const winLinesCache = new Map();

/**
 * Generate (and cache) all N-in-a-row win lines for a dim x dim board.
 */
export function getWinLines(dim = 3) {
  const n = Math.max(3, Math.floor(Number(dim) || 3));
  if (winLinesCache.has(n)) return winLinesCache.get(n);
  const lines = [];
  // Rows
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) row.push(r * n + c);
    lines.push(row);
  }
  // Columns
  for (let c = 0; c < n; c++) {
    const col = [];
    for (let r = 0; r < n; r++) col.push(r * n + c);
    lines.push(col);
  }
  // Main diagonal
  const d1 = [];
  const d2 = [];
  for (let i = 0; i < n; i++) {
    d1.push(i * n + i);
    d2.push(i * n + (n - 1 - i));
  }
  lines.push(d1, d2);
  winLinesCache.set(n, lines);
  return lines;
}

export const WIN_LINES = getWinLines(3);

function inferDim(cells, dim) {
  if (dim && dim >= 3) return dim;
  const n = Math.round(Math.sqrt(cells.length));
  return n >= 3 ? n : 3;
}

const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187, 6561];
// Memo tables indexed by boardKey (0..19682), storing score + 100 (0 = unset)
const memoO = new Int16Array(19683);
const memoX = new Int16Array(19683);

export function checkWinner(cells, dim) {
  const n = inferDim(cells, dim);
  const lines = getWinLines(n);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const first = cells[line[0]];
    if (first === 0) continue;
    let allMatch = true;
    for (let k = 1; k < n; k++) {
      if (cells[line[k]] !== first) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      return { winner: first, line };
    }
  }
  for (let i = 0; i < cells.length; i++) {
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
 * Exact 3x3 Minimax score from O's perspective:
 *  > 0 : forced O win (higher = faster win)
 *  = 0 : forced draw
 *  < 0 : forced X win (lower = faster X win)
 */
export function minimax(cells, turn) {
  const key = encodeBoard(cells);
  const table = turn === 2 ? memoO : memoX;
  const cached = table[key];
  if (cached !== 0) return cached - 100;

  const { winner } = checkWinner(cells, 3);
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

// --- N x N (4x4, 5x5) Heuristic Alpha-Beta Search ---

const LINE_WEIGHTS = [0, 4, 24, 150, 900, 5000];

function evaluateHeuristic(cells, n) {
  const lines = getWinLines(n);
  let score = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let xCount = 0;
    let oCount = 0;
    for (let k = 0; k < n; k++) {
      const v = cells[line[k]];
      if (v === 1) xCount++;
      else if (v === 2) oCount++;
    }
    if (xCount > 0 && oCount > 0) continue;
    if (oCount > 0) score += LINE_WEIGHTS[Math.min(oCount, LINE_WEIGHTS.length - 1)];
    else if (xCount > 0) score -= LINE_WEIGHTS[Math.min(xCount, LINE_WEIGHTS.length - 1)];
  }
  // Subtle center preference
  const center = (n - 1) * 0.5;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = cells[r * n + c];
      if (v === 0) continue;
      const dist = Math.abs(r - center) + Math.abs(c - center);
      const bonus = Math.max(0, n - dist);
      score += v === 2 ? bonus : -bonus;
    }
  }
  return score;
}

function getOrderedEmpties(cells, n) {
  const center = (n - 1) * 0.5;
  const empties = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== 0) continue;
    const r = Math.floor(i / n);
    const c = i % n;
    let priority = (n - (Math.abs(r - center) + Math.abs(c - center))) * 2;
    // Boost cells adjacent to existing pieces
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && cells[nr * n + nc] !== 0) {
          priority += 5;
        }
      }
    }
    empties.push({ idx: i, priority });
  }
  empties.sort((a, b) => b.priority - a.priority);
  return empties.map((e) => e.idx);
}

function findImmediateWinCells(cells, player, n) {
  const wins = [];
  const work = cells.slice();
  for (let i = 0; i < work.length; i++) {
    if (work[i] !== 0) continue;
    work[i] = player;
    if (checkWinner(work, n).winner === player) wins.push(i);
    work[i] = 0;
  }
  return wins;
}

function alphaBeta(cells, n, depth, alpha, beta, turn) {
  const { winner } = checkWinner(cells, n);
  if (winner === 2) return 10000 + depth * 50;
  if (winner === 1) return -10000 - depth * 50;
  if (winner === 'draw') return 0;
  if (depth <= 0) return evaluateHeuristic(cells, n);

  const empties = getOrderedEmpties(cells, n);
  if (turn === 2) {
    let best = -Infinity;
    for (let i = 0; i < empties.length; i++) {
      const idx = empties[i];
      cells[idx] = 2;
      const val = alphaBeta(cells, n, depth - 1, alpha, beta, 1);
      cells[idx] = 0;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < empties.length; i++) {
      const idx = empties[i];
      cells[idx] = 1;
      const val = alphaBeta(cells, n, depth - 1, alpha, beta, 2);
      cells[idx] = 0;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function getSearchDepth(n, emptyCount) {
  if (n === 4) {
    if (emptyCount <= 8) return 5;
    if (emptyCount <= 12) return 4;
    return 3;
  }
  // n >= 5
  if (emptyCount <= 7) return 4;
  if (emptyCount <= 14) return 3;
  return 2;
}

/**
 * Count how many optimal replies X has after O makes a move (3x3 exact).
 * Fewer optimal replies = sharper tactical pressure on the player.
 */
function countPlayerOptimalReplies(cells) {
  const { winner } = checkWinner(cells, 3);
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

function scoreAllAiMoves(cells, dim) {
  const n = inferDim(cells, dim);
  const work = cells.slice();
  const moveScores = [];

  if (n === 3) {
    for (let i = 0; i < 9; i++) {
      if (work[i] !== 0) continue;
      work[i] = 2;
      let val = minimax(work, 1);
      if (val > 0) val -= 1;
      else if (val < 0) val += 1;
      const replies = countPlayerOptimalReplies(work);
      work[i] = 0;
      moveScores.push({ cell: i, val, replies });
    }
    return moveScores;
  }

  const empties = getOrderedEmpties(work, n);
  const depth = getSearchDepth(n, empties.length);
  for (let i = 0; i < empties.length; i++) {
    const idx = empties[i];
    work[idx] = 2;
    const val = alphaBeta(work, n, depth - 1, -Infinity, Infinity, 1);
    work[idx] = 0;
    moveScores.push({ cell: idx, val, replies: 0 });
  }
  return moveScores;
}

/**
 * Pick a mathematically perfect move (3x3) or strong alpha-beta move (4x4, 5x5) for AI (O).
 */
export function pickPerfectAiMove(cells, rng = Math.random, dim) {
  const n = inferDim(cells, dim);
  const moveScores = scoreAllAiMoves(cells, n);
  if (moveScores.length === 0) return -1;

  let bestVal = -Infinity;
  for (const m of moveScores) {
    if (m.val > bestVal) bestVal = m.val;
  }

  const optimal = moveScores.filter((m) => m.val === bestVal);
  if (n === 3) {
    let minReplies = Infinity;
    for (const m of optimal) {
      if (m.replies < minReplies) minReplies = m.replies;
    }
    const sharpest = optimal.filter((m) => m.replies === minReplies);
    const pool = sharpest.length > 0 ? sharpest : optimal;
    return pool[Math.floor(rng() * pool.length)].cell;
  }

  return optimal[Math.floor(rng() * optimal.length)].cell;
}

/**
 * Check whether X (Player) currently has a forced win (3x3 exact) or immediate/dominant win (N>3).
 */
export function isPlayerForcedWin(cells, dim) {
  const n = inferDim(cells, dim);
  if (checkWinner(cells, n).winner !== null) return false;
  if (n === 3) {
    return minimax(cells.slice(), 1) < 0;
  }
  const immediateWins = findImmediateWinCells(cells, 1, n);
  if (immediateWins.length > 0) return true;
  const empties = getOrderedEmpties(cells, n);
  const depth = Math.min(3, getSearchDepth(n, empties.length));
  const val = alphaBeta(cells.slice(), n, depth, -Infinity, Infinity, 1);
  return val <= -5000;
}

/**
 * Pick an AI (O) move with optional mistake probability, returning metadata about
 * whether the AI deliberately blundered into a winnable state for the player.
 */
export function pickAiMoveWithResult(
  cells,
  { difficulty = 'unbeatable', mistakeProb = 0, rng = Math.random, dim } = {}
) {
  const n = inferDim(cells, dim);
  const empties = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === 0) empties.push(i);
  }
  if (empties.length === 0) {
    return { cell: -1, madeMistake: false, createsForcedWin: false };
  }

  // Handle Classic easy / normal difficulties first
  if (difficulty === 'easy' || difficulty === 'normal') {
    let chosen;
    if (difficulty === 'normal') {
      const wins = findImmediateWinCells(cells, 2, n);
      if (wins.length > 0) {
        chosen = wins[0];
      } else if (rng() < 0.65) {
        chosen = pickPerfectAiMove(cells, rng, n);
      } else {
        chosen = empties[Math.floor(rng() * empties.length)];
      }
    } else {
      chosen =
        rng() < 0.25
          ? pickPerfectAiMove(cells, rng, n)
          : empties[Math.floor(rng() * empties.length)];
    }
    const after = cells.slice();
    after[chosen] = 2;
    const createsForcedWin = isPlayerForcedWin(after, n);
    return { cell: chosen, madeMistake: createsForcedWin, createsForcedWin };
  }

  // Unbeatable (with optional configurable mistake probability)
  const moveScores = scoreAllAiMoves(cells, n);
  let bestVal = -Infinity;
  for (const m of moveScores) {
    if (m.val > bestVal) bestVal = m.val;
  }

  const prob = Math.max(0, Math.min(1, Number(mistakeProb) || 0));
  if (prob > 0 && rng() < prob) {
    // Prefer suboptimal moves that actually give X a forced / strong winning line
    const blunderThreshold = n === 3 ? 0 : -120;
    const losingMistakes = moveScores.filter((m) => m.val < bestVal && m.val < blunderThreshold);
    const anySuboptimal = moveScores.filter((m) => m.val < bestVal);
    const pool = losingMistakes.length > 0 ? losingMistakes : anySuboptimal;
    if (pool.length > 0) {
      const picked = pool[Math.floor(rng() * pool.length)];
      const after = cells.slice();
      after[picked.cell] = 2;
      const createsForcedWin = picked.val < blunderThreshold || isPlayerForcedWin(after, n);
      return {
        cell: picked.cell,
        madeMistake: true,
        createsForcedWin,
      };
    }
  }

  const optimal = moveScores.filter((m) => m.val === bestVal);
  let pool = optimal;
  if (n === 3) {
    let minReplies = Infinity;
    for (const m of optimal) {
      if (m.replies < minReplies) minReplies = m.replies;
    }
    const sharpest = optimal.filter((m) => m.replies === minReplies);
    if (sharpest.length > 0) pool = sharpest;
  }
  const chosen = pool[Math.floor(rng() * pool.length)];
  return {
    cell: chosen.cell,
    madeMistake: false,
    createsForcedWin: false,
  };
}

/**
 * Pick an AI (O) move for a given difficulty ('easy' | 'normal' | 'unbeatable').
 * Preserved for backwards compatibility.
 */
export function pickAiMove(cells, difficulty = 'unbeatable', rng = Math.random, dim) {
  return pickAiMoveWithResult(cells, { difficulty, mistakeProb: 0, rng, dim }).cell;
}

/**
 * Evaluate whether the player's move (X) preserves the optimal game-theoretic outcome.
 */
export function evaluatePlayerMove(cells, cellIndex, dim) {
  const n = inferDim(cells, dim);
  const work = cells.slice();

  if (n === 3) {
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

  // N > 3 tactical + alpha-beta optimality evaluation
  const immediateWins = findImmediateWinCells(work, 1, n);
  if (immediateWins.length > 0) {
    const isWin = immediateWins.includes(cellIndex);
    return {
      isOptimal: isWin,
      bestMoves: immediateWins,
      bestVal: -10000,
      chosenVal: isWin ? -10000 : 0,
    };
  }

  const aiImmediateWins = findImmediateWinCells(work, 2, n);
  if (aiImmediateWins.length === 1) {
    const mustBlock = aiImmediateWins[0];
    const blocked = cellIndex === mustBlock;
    return {
      isOptimal: blocked,
      bestMoves: [mustBlock],
      bestVal: 0,
      chosenVal: blocked ? 0 : 10000,
    };
  }

  const empties = getOrderedEmpties(work, n);
  const depth = Math.min(3, getSearchDepth(n, empties.length));
  let bestVal = Infinity;
  let chosenVal = Infinity;
  const candidates = [];

  for (let i = 0; i < empties.length; i++) {
    const idx = empties[i];
    work[idx] = 1;
    const val = alphaBeta(work, n, depth - 1, -Infinity, Infinity, 2);
    work[idx] = 0;
    candidates.push({ cell: idx, val });
    if (val < bestVal) bestVal = val;
    if (idx === cellIndex) chosenVal = val;
  }

  // Allow reasonable heuristic tolerance unless the move drops into a forced loss or misses a forced win
  const tolerance = bestVal <= -5000 ? 1000 : 40;
  const bestMoves = candidates.filter((c) => c.val <= bestVal + tolerance).map((c) => c.cell);
  const isOptimal = chosenVal <= bestVal + tolerance;

  return {
    isOptimal,
    bestMoves,
    bestVal,
    chosenVal,
  };
}
