/**
 * Tic-Tac-Toe AI & Move Optimality Evaluator.
 *
 * Supports configurable sub-board dimensions (3x3, 4x4, 5x5; N-in-a-row to win),
 * board geometries ('square' | 'hex' axial rhombus), and configurable AI mistake probability.
 *
 * Cell values:
 *   0 = empty
 *   1 = X (Player / Player 1)
 *   2 = O (AI / Player 2)
 *
 * For 3x3 boards (both square and hex), memoizes over all 3^9 = 19,683 states
 * using depth-adjusted exact minimax from O's perspective (AI maximizes, Player minimizes).
 * For 4x4 and 5x5 boards, uses depth-limited alpha-beta search with tactical
 * move ordering and line-potential heuristics.
 */

const winLinesCache = new Map();

function normalizeGeometry(geometry) {
  return geometry === 'hex' ? 'hex' : 'square';
}

/**
 * Generate (and cache) all N-in-a-row win lines for a dim x dim board.
 * - 'square': N rows, N columns, and 2 diagonals (2N + 2 lines).
 * - 'hex': axial N x N rhombus (q = 0..N-1, r = 0..N-1) along the 3 hex axes:
 *   N rows (const r), N slanted columns (const q), and the anti-diagonal (q + r = N - 1) (2N + 1 lines).
 */
export function getWinLines(dim = 3, geometry = 'square') {
  const n = Math.max(3, Math.floor(Number(dim) || 3));
  const geo = normalizeGeometry(geometry);
  const cacheKey = `${geo}:${n}`;
  if (winLinesCache.has(cacheKey)) return winLinesCache.get(cacheKey);
  const lines = [];
  // Rows (constant r)
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) row.push(r * n + c);
    lines.push(row);
  }
  // Columns (constant c / axial q)
  for (let c = 0; c < n; c++) {
    const col = [];
    for (let r = 0; r < n; r++) col.push(r * n + c);
    lines.push(col);
  }
  // Diagonals
  const d2 = [];
  for (let i = 0; i < n; i++) {
    d2.push(i * n + (n - 1 - i));
  }
  if (geo === 'hex') {
    // In an axial hex rhombus, only the q + r = n - 1 diagonal is collinear
    lines.push(d2);
  } else {
    const d1 = [];
    for (let i = 0; i < n; i++) {
      d1.push(i * n + i);
    }
    lines.push(d1, d2);
  }
  winLinesCache.set(cacheKey, lines);
  return lines;
}

export const WIN_LINES = getWinLines(3, 'square');
export const HEX_WIN_LINES = getWinLines(3, 'hex');

function inferDim(cells, dim) {
  if (dim && dim >= 3) return dim;
  const n = Math.round(Math.sqrt(cells.length));
  return n >= 3 ? n : 3;
}

const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187, 6561];
// Memo tables indexed by boardKey (0..19682), storing score + 100 (0 = unset)
const memoSquareO = new Int16Array(19683);
const memoSquareX = new Int16Array(19683);
const memoHexO = new Int16Array(19683);
const memoHexX = new Int16Array(19683);

export function checkWinner(cells, dim, geometry = 'square') {
  const n = inferDim(cells, dim);
  const lines = getWinLines(n, geometry);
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
export function minimax(cells, turn, geometry = 'square') {
  const geo = normalizeGeometry(geometry);
  const key = encodeBoard(cells);
  const table =
    geo === 'hex' ? (turn === 2 ? memoHexO : memoHexX) : turn === 2 ? memoSquareO : memoSquareX;
  const cached = table[key];
  if (cached !== 0) return cached - 100;

  const { winner } = checkWinner(cells, 3, geo);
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
    let val = minimax(cells, turn === 2 ? 1 : 2, geo);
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
const HEX_NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

function evaluateHeuristic(cells, n, geometry = 'square') {
  const lines = getWinLines(n, geometry);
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

function getOrderedEmpties(cells, n, geometry = 'square') {
  const geo = normalizeGeometry(geometry);
  const center = (n - 1) * 0.5;
  const empties = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== 0) continue;
    const r = Math.floor(i / n);
    const c = i % n;
    let priority = (n - (Math.abs(r - center) + Math.abs(c - center))) * 2;
    // Boost cells adjacent to existing pieces
    if (geo === 'hex') {
      for (let d = 0; d < HEX_NEIGHBORS.length; d++) {
        const nc = c + HEX_NEIGHBORS[d][0];
        const nr = r + HEX_NEIGHBORS[d][1];
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && cells[nr * n + nc] !== 0) {
          priority += 5;
        }
      }
    } else {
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
    }
    empties.push({ idx: i, priority });
  }
  empties.sort((a, b) => b.priority - a.priority);
  return empties.map((e) => e.idx);
}

function findImmediateWinCells(cells, player, n, geometry = 'square') {
  const wins = [];
  const work = cells.slice();
  for (let i = 0; i < work.length; i++) {
    if (work[i] !== 0) continue;
    work[i] = player;
    if (checkWinner(work, n, geometry).winner === player) wins.push(i);
    work[i] = 0;
  }
  return wins;
}

function alphaBeta(cells, n, depth, alpha, beta, turn, geometry = 'square') {
  const { winner } = checkWinner(cells, n, geometry);
  if (winner === 2) return 10000 + depth * 50;
  if (winner === 1) return -10000 - depth * 50;
  if (winner === 'draw') return 0;
  if (depth <= 0) return evaluateHeuristic(cells, n, geometry);

  const empties = getOrderedEmpties(cells, n, geometry);
  if (turn === 2) {
    let best = -Infinity;
    for (let i = 0; i < empties.length; i++) {
      const idx = empties[i];
      cells[idx] = 2;
      const val = alphaBeta(cells, n, depth - 1, alpha, beta, 1, geometry);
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
      const val = alphaBeta(cells, n, depth - 1, alpha, beta, 2, geometry);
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
function countPlayerOptimalReplies(cells, geometry = 'square') {
  const geo = normalizeGeometry(geometry);
  const { winner } = checkWinner(cells, 3, geo);
  if (winner !== null) return 0;

  let bestX = 99;
  const scores = [];
  for (let i = 0; i < 9; i++) {
    if (cells[i] !== 0) continue;
    cells[i] = 1;
    let val = minimax(cells, 2, geo);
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

function scoreAllAiMoves(cells, dim, geometry = 'square') {
  const n = inferDim(cells, dim);
  const geo = normalizeGeometry(geometry);
  const work = cells.slice();
  const moveScores = [];

  if (n === 3) {
    for (let i = 0; i < 9; i++) {
      if (work[i] !== 0) continue;
      work[i] = 2;
      let val = minimax(work, 1, geo);
      if (val > 0) val -= 1;
      else if (val < 0) val += 1;
      const replies = countPlayerOptimalReplies(work, geo);
      work[i] = 0;
      moveScores.push({ cell: i, val, replies });
    }
    return moveScores;
  }

  const empties = getOrderedEmpties(work, n, geo);
  const depth = getSearchDepth(n, empties.length);
  for (let i = 0; i < empties.length; i++) {
    const idx = empties[i];
    work[idx] = 2;
    const val = alphaBeta(work, n, depth - 1, -Infinity, Infinity, 1, geo);
    work[idx] = 0;
    moveScores.push({ cell: idx, val, replies: 0 });
  }
  return moveScores;
}

/**
 * Pick a mathematically perfect move (3x3) or strong alpha-beta move (4x4, 5x5) for AI (O).
 */
export function pickPerfectAiMove(cells, rng = Math.random, dim, geometry = 'square') {
  const n = inferDim(cells, dim);
  const geo = normalizeGeometry(geometry);
  const moveScores = scoreAllAiMoves(cells, n, geo);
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
export function isPlayerForcedWin(cells, dim, geometry = 'square') {
  const n = inferDim(cells, dim);
  const geo = normalizeGeometry(geometry);
  if (checkWinner(cells, n, geo).winner !== null) return false;
  if (n === 3) {
    return minimax(cells.slice(), 1, geo) < 0;
  }
  const immediateWins = findImmediateWinCells(cells, 1, n, geo);
  if (immediateWins.length > 0) return true;
  const empties = getOrderedEmpties(cells, n, geo);
  const depth = Math.min(3, getSearchDepth(n, empties.length));
  const val = alphaBeta(cells.slice(), n, depth, -Infinity, Infinity, 1, geo);
  return val <= -5000;
}

/**
 * Pick an AI (O) move with optional mistake probability, returning metadata about
 * whether the AI deliberately blundered into a winnable state for the player.
 */
export function pickAiMoveWithResult(
  cells,
  { difficulty = 'unbeatable', mistakeProb = 0, rng = Math.random, dim, geometry = 'square' } = {}
) {
  const n = inferDim(cells, dim);
  const geo = normalizeGeometry(geometry);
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
      const wins = findImmediateWinCells(cells, 2, n, geo);
      if (wins.length > 0) {
        chosen = wins[0];
      } else if (rng() < 0.65) {
        chosen = pickPerfectAiMove(cells, rng, n, geo);
      } else {
        chosen = empties[Math.floor(rng() * empties.length)];
      }
    } else {
      chosen =
        rng() < 0.25
          ? pickPerfectAiMove(cells, rng, n, geo)
          : empties[Math.floor(rng() * empties.length)];
    }
    const after = cells.slice();
    after[chosen] = 2;
    const createsForcedWin = isPlayerForcedWin(after, n, geo);
    return { cell: chosen, madeMistake: createsForcedWin, createsForcedWin };
  }

  // Unbeatable (with optional configurable mistake probability)
  const moveScores = scoreAllAiMoves(cells, n, geo);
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
      const createsForcedWin = picked.val < blunderThreshold || isPlayerForcedWin(after, n, geo);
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
export function pickAiMove(
  cells,
  difficulty = 'unbeatable',
  rng = Math.random,
  dim,
  geometry = 'square'
) {
  return pickAiMoveWithResult(cells, { difficulty, mistakeProb: 0, rng, dim, geometry }).cell;
}

/**
 * Evaluate whether the player's move (X) preserves the optimal game-theoretic outcome.
 */
export function evaluatePlayerMove(cells, cellIndex, dim, geometry = 'square') {
  const n = inferDim(cells, dim);
  const geo = normalizeGeometry(geometry);
  const work = cells.slice();

  if (n === 3) {
    let bestVal = 99;
    let chosenVal = 99;
    const candidates = [];

    for (let i = 0; i < 9; i++) {
      if (work[i] !== 0) continue;
      work[i] = 1;
      let val = minimax(work, 2, geo);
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
  const immediateWins = findImmediateWinCells(work, 1, n, geo);
  if (immediateWins.length > 0) {
    const isWin = immediateWins.includes(cellIndex);
    return {
      isOptimal: isWin,
      bestMoves: immediateWins,
      bestVal: -10000,
      chosenVal: isWin ? -10000 : 0,
    };
  }

  const aiImmediateWins = findImmediateWinCells(work, 2, n, geo);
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

  const empties = getOrderedEmpties(work, n, geo);
  const depth = Math.min(3, getSearchDepth(n, empties.length));
  let bestVal = Infinity;
  let chosenVal = Infinity;
  const candidates = [];

  for (let i = 0; i < empties.length; i++) {
    const idx = empties[i];
    work[idx] = 1;
    const val = alphaBeta(work, n, depth - 1, -Infinity, Infinity, 2, geo);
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
