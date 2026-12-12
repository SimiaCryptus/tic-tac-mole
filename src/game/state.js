import {
  checkWinner,
  getWinLines,
  pickAiMoveWithResult,
  evaluatePlayerMove,
  isPlayerForcedWin,
} from './ai.js';
import { EffectsSystem } from '../render/effects.js';
import { createSeededRng, deriveSubSeed } from '../rng.js';

/**
 * Core game state for Tic-Tac-Mole:
 *  - Signature Mode: Grid of 4 (2x2), 9 (3x3), or 16 (4x4) parallel N×N Tic-Tac-Toe boards
 *    with optional automatic random opening X, whack-a-mole AI (O) with configurable mistake rate,
 *    and Speed-Chess clock.
 *  - Free-for-All Mode (?mode=ffa): Both sides choose which board & cell to play each turn
 *    (vs AI or local 2-Player), with configurable per-board turn locking.
 *  - Classic Mode (?classic=1): Single N×N board (1x1 grid) vs selectable AI (Easy / Normal / Unbeatable)
 *    with optional relaxed/no countdown.
 */

export const WORLD_SIZE = 800;

export const BOARD_DIMS = [3, 4, 5];
export const DEFAULT_BOARD_DIM = 3;

export const BOARD_GEOMETRIES = {
  square: { id: 'square', label: 'Square' },
  hex: { id: 'hex', label: 'Hex' },
};
export const DEFAULT_BOARD_GEOMETRY = 'square';

const SQRT3 = Math.sqrt(3);

/**
 * Compute pointy-top axial hex rhombus layout metrics centered inside a board card.
 * Shared by both GameState (hitTest / getCellCenter) and GameRenderer.
 */
export function getHexBoardMetrics(bx, by, size, dim = 3) {
  const innerPad = size * 0.08;
  const gridSpan = size - innerPad * 2;
  const widthUnits = SQRT3 * (1.5 * dim - 0.5);
  const heightUnits = 1.5 * dim + 0.5;
  const hexR = Math.min(gridSpan / widthUnits, gridSpan / heightUnits);
  const usedW = hexR * widthUnits;
  const usedH = hexR * heightUnits;
  const originX = bx + (size - usedW) * 0.5 + SQRT3 * 0.5 * hexR;
  const originY = by + (size - usedH) * 0.5 + hexR;
  return { hexR, originX, originY, usedW, usedH };
}

export function getHexCellCenter(metrics, q, r) {
  return {
    x: metrics.originX + SQRT3 * metrics.hexR * (q + r * 0.5),
    y: metrics.originY + 1.5 * metrics.hexR * r,
  };
}

function hitTestHexCell(metrics, wx, wy, dim) {
  const lx = wx - metrics.originX;
  const ly = wy - metrics.originY;
  const rf = ly / (1.5 * metrics.hexR);
  const qf = lx / (SQRT3 * metrics.hexR) - rf * 0.5;
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const qDiff = Math.abs(q - qf);
  const rDiff = Math.abs(r - rf);
  const sDiff = Math.abs(s - sf);
  if (qDiff > rDiff && qDiff > sDiff) {
    q = -r - s;
  } else if (rDiff > sDiff) {
    r = -q - s;
  }
  if (q >= 0 && q < dim && r >= 0 && r < dim) {
    return r * dim + q;
  }
  return -1;
}

export const GAME_MODES = {
  signature: { id: 'signature', label: 'Signature' },
  ffa: { id: 'ffa', label: 'Free-for-All' },
  classic: { id: 'classic', label: 'Classic' },
};

export const GRID_MODES = {
  1: { size: 1, cols: 1, label: 'Classic', biome: ['mainMenu', 'hydroZone', 'solstice'] },
  4: { size: 4, cols: 2, label: '2×2 · 4 Boards', biome: ['mainMenu', 'hydroZone', 'synthwave'] },
  9: { size: 9, cols: 3, label: '3×3 · 9 Boards', biome: ['hydroZone', 'solstice', 'jungleBiome'] },
  16: { size: 16, cols: 4, label: '4×4 · 16 Boards', biome: ['amberCrt', 'rosewood', 'synthwave'] },
};

export const CLASSIC_DIFFICULTIES = {
  easy: { id: 'easy', label: 'Easy', pillLabel: 'CLASSIC · EASY AI' },
  normal: { id: 'normal', label: 'Normal', pillLabel: 'CLASSIC · NORMAL AI' },
  unbeatable: { id: 'unbeatable', label: 'Unbeatable', pillLabel: 'CLASSIC · UNBEATABLE AI' },
};

export const MIN_TURN_SECONDS = 1.0;
export const MAX_TURN_SECONDS = 10.0;
export const DEFAULT_TURN_SECONDS = 3.0;

export const OPPONENT_GLYPHS = ['circle', 'triangle', 'square'];

export const GLYPH_MODES = {
  classic: { id: 'classic', label: 'Classic (○)', pillLabel: 'GLYPHS · CLASSIC ○' },
  random: { id: 'random', label: 'Random (○ △ □)', pillLabel: 'GLYPHS · RANDOM ○ △ □' },
};

const SWITCHAROO_TOKENS = ['playerX', 'aiO'];

export function getClockConfig(seconds, minRatio = 0.62) {
  const clamped = Math.max(
    MIN_TURN_SECONDS,
    Math.min(MAX_TURN_SECONDS, Math.round(Number(seconds) * 10) / 10)
  );
  let tier = 'Blitz';
  if (clamped >= 7.5) tier = 'Relaxed';
  else if (clamped >= 5.0) tier = 'Casual';
  else if (clamped >= 2.8) tier = 'Standard';
  else if (clamped >= 1.8) tier = 'Fast';
  const baseMs = Math.round(clamped * 1000);
  const ratio = Number.isFinite(Number(minRatio))
    ? Math.max(0.4, Math.min(0.95, Number(minRatio)))
    : 0.62;
  const minMs = Math.max(650, Math.round(baseMs * ratio));
  return {
    seconds: clamped,
    tier,
    label: `${tier} · ${clamped.toFixed(1)}s`,
    baseMs,
    minMs,
  };
}

function createBoard(index, cols, dim = 3, geometry = DEFAULT_BOARD_GEOMETRY) {
  const total = dim * dim;
  return {
    index,
    row: Math.floor(index / cols),
    col: index % cols,
    dim,
    geometry: geometry === 'hex' ? 'hex' : 'square',
    cells: new Array(total).fill(0),
    cellGlyphs: new Array(total).fill(null),
    cellColors: new Array(total).fill(null),
    cellAnims: new Array(total).fill(1),
    status: 'active', // 'active' | 'draw' | 'ai_win' | 'player_win'
    winLine: null,
    openingCell: -1,
    lastAiCell: -1,
    lastPlayerCell: -1,
    lastWasAuto: false,
    winnable: false,
    missedWin: false,
    nextTurn: 0, // 0 = open to either player, 1 = X's turn on this board, 2 = O's turn
    popAnim: 0,
    resolveAnim: 0,
  };
}

export class GameState {
  constructor({ colorGraph, audio, onStateChange, onEvent }) {
    this.colorGraph = colorGraph;
    this.audio = audio;
    this.onStateChange = onStateChange || (() => {});
    this.onEvent = onEvent || (() => {});
    this.effects = new EffectsSystem();

    this.multiplayerActive = false;
    this.mpSeed = null;
    this.mpMode = null;
    this.boardRng = Math.random;
    this.moleRng = Math.random;
    this.clockSurgeTurns = 0;
    this.clockSurgeFactor = 1.0;
    this.scrambleGlyphTurns = 0;
    this.reopenedCount = 0;
    this.consecutiveFlash = 0;

    this.phase = 'title'; // 'title' | 'playing' | 'paused' | 'matchOver'
    this.difficultyId = 'grade-10';
    this.moleDelayScale = 1.0;
    this.clockMinRatio = 0.62;
    this.gameMode = 'signature'; // 'signature' | 'classic' | 'ffa'
    this.classicDifficulty = 'normal'; // 'easy' | 'normal' | 'unbeatable'
    this.classicTimed = false;
    this.ffaOpponent = 'ai'; // 'ai' | '2p'
    this.boardTurnLock = true; // In FFA: enforce alternating turns per individual sub-board
    this.ffaTimed = false;
    this.signatureGridSize = 9;
    this.gridSize = 9;
    this.boardDim = DEFAULT_BOARD_DIM; // 3 | 4 | 5
    this.boardGeometry = DEFAULT_BOARD_GEOMETRY; // 'square' | 'hex'
    this.turnSeconds = DEFAULT_TURN_SECONDS;
    this.glyphMode = 'classic'; // 'classic' | 'random'
    this.aiMistakeProb = 0; // 0..1 (configurable AI mistake probability)
    this.randomInit = true; // Randomly initialize Signature/FFA boards with an opening X
    this.colorSwitcharoo = false; // Randomly color pieces to falsely imply lines

    this.boards = [];
    this.activeBoardIndex = -1;
    this.lastBoardIndex = -1;
    this.currentTurn = 1; // 1 = X (Player / P1), 2 = O (AI / P2)
    this.turnDurationMs = this.clockConfig.baseMs;
    this.turnRemainingMs = 0;
    this.nextMoleDelay = 0;

    // Score & telemetry (Classic Mode high score stored separately from Signature Mode)
    this.score = 0;
    this.signatureHighScore = Number(localStorage.getItem('tic-tac-mole-high') || '0');
    this.classicHighScore = Number(localStorage.getItem('tic-tac-mole-high-classic') || '0');
    this.streak = 0;
    this.bestStreak = 0;
    this.movesPlayed = 0;
    this.optimalMoves = 0;
    this.blunders = 0;
    this.timeouts = 0;
    this.missedWins = 0;
    this.totalReactionMs = 0;
    this.manualMoves = 0;
    this.boardsHeld = 0;
    this.boardsLost = 0;
    this.boardsWon = 0;
    this.elapsedTime = 0;

    // Hover state for canvas pointer feedback
    this.hoverBoardIndex = -1;
    this.hoverCellIndex = -1;

    this._initPreviewGrid();
  }

  get classicMode() {
    return this.gameMode === 'classic';
  }

  set classicMode(val) {
    this.gameMode = val ? 'classic' : 'signature';
  }

  get isFreeForAll() {
    return this.gameMode === 'ffa';
  }

  get isTwoPlayer() {
    return this.gameMode === 'ffa' && this.ffaOpponent === '2p';
  }

  get cellCount() {
    return this.boardDim * this.boardDim;
  }

  get isHex() {
    return this.boardGeometry === 'hex';
  }

  get highScore() {
    return this.classicMode ? this.classicHighScore : this.signatureHighScore;
  }

  set highScore(val) {
    if (this.classicMode) {
      this.classicHighScore = val;
    } else {
      this.signatureHighScore = val;
    }
  }

  get isTimed() {
    if (this.classicMode) return this.classicTimed;
    if (this.isFreeForAll) return this.ffaTimed;
    return true;
  }

  get classicDifficultyConfig() {
    return CLASSIC_DIFFICULTIES[this.classicDifficulty] || CLASSIC_DIFFICULTIES.normal;
  }

  get cols() {
    return GRID_MODES[this.gridSize]?.cols || 3;
  }

  get clockConfig() {
    return getClockConfig(this.turnSeconds, this.clockMinRatio);
  }

  get speedConfig() {
    return this.clockConfig;
  }

  get glyphConfig() {
    return GLYPH_MODES[this.glyphMode] || GLYPH_MODES.classic;
  }

  get gridConfig() {
    const base = GRID_MODES[this.gridSize] || GRID_MODES[9];
    const hexTag = this.isHex ? 'Hex ' : '';
    if (this.classicMode) {
      return {
        ...base,
        label: `Classic · ${hexTag}${this.boardDim}×${this.boardDim}`,
      };
    }
    const dimTag =
      this.boardDim > 3 || this.isHex ? ` (${hexTag}${this.boardDim}×${this.boardDim})` : '';
    const modePrefix = this.isFreeForAll ? 'FFA · ' : '';
    return {
      ...base,
      label: `${modePrefix}${base.label}${dimTag}`,
    };
  }

  get avgReactionMs() {
    return this.manualMoves > 0 ? Math.round(this.totalReactionMs / this.manualMoves) : 0;
  }

  get accuracyPct() {
    return this.movesPlayed > 0 ? Math.round((this.optimalMoves / this.movesPlayed) * 100) : 100;
  }

  get resolvedCount() {
    return this.boardsHeld + this.boardsLost + this.boardsWon;
  }

  get isWaitingForHuman() {
    if (this.phase !== 'playing') return false;
    if (this.isFreeForAll) {
      return this.isTwoPlayer || this.currentTurn === 1;
    }
    return this.activeBoardIndex >= 0;
  }

  get urgency() {
    if (
      !this.isTimed ||
      this.phase !== 'playing' ||
      !this.isWaitingForHuman ||
      this.turnDurationMs <= 0
    ) {
      return 0;
    }
    return Math.max(0, Math.min(1, 1 - this.turnRemainingMs / this.turnDurationMs));
  }

  setGameMode(mode) {
    if (!GAME_MODES[mode]) return;
    this.gameMode = mode;
    this.gridSize = mode === 'classic' ? 1 : this.signatureGridSize;
    this.colorGraph.setBiome(this.gridConfig.biome);
    if (this.phase === 'title' || this.phase === 'matchOver') {
      this._initPreviewGrid();
    }
    this.onStateChange(this);
  }

  setClassicMode(enabled) {
    this.setGameMode(enabled ? 'classic' : 'signature');
  }

  setClassicDifficulty(diff) {
    if (!CLASSIC_DIFFICULTIES[diff]) return;
    this.classicDifficulty = diff;
    this.onStateChange(this);
  }

  setClassicTimed(timed) {
    this.classicTimed = Boolean(timed);
    this.onStateChange(this);
  }

  setFfaOpponent(op) {
    if (op !== 'ai' && op !== '2p') return;
    this.ffaOpponent = op;
    this.onStateChange(this);
  }

  setBoardTurnLock(locked) {
    this.boardTurnLock = Boolean(locked);
    this.onStateChange(this);
  }

  setFfaTimed(timed) {
    this.ffaTimed = Boolean(timed);
    this.onStateChange(this);
  }

  setGridSize(size) {
    const num = Number(size);
    if (num !== 4 && num !== 9 && num !== 16) return;
    this.signatureGridSize = num;
    if (!this.classicMode) {
      this.gridSize = num;
      this.colorGraph.setBiome(GRID_MODES[num].biome);
      if (this.phase === 'title' || this.phase === 'matchOver') {
        this._initPreviewGrid();
      }
    }
    this.onStateChange(this);
  }

  setBoardDim(dim) {
    const num = Number(dim);
    if (!BOARD_DIMS.includes(num)) return;
    this.boardDim = num;
    if (this.phase === 'title' || this.phase === 'matchOver') {
      this._initPreviewGrid();
    }
    this.onStateChange(this);
  }

  setBoardGeometry(geo) {
    if (!BOARD_GEOMETRIES[geo]) return;
    this.boardGeometry = geo;
    if (this.phase === 'title' || this.phase === 'matchOver') {
      this._initPreviewGrid();
    }
    this.onStateChange(this);
  }

  setTurnSeconds(seconds) {
    const num = Number(seconds);
    if (!Number.isFinite(num)) return;
    const cfg = getClockConfig(num);
    this.turnSeconds = cfg.seconds;
    this.turnDurationMs = cfg.baseMs;
    this.onStateChange(this);
  }

  setGlyphMode(modeId) {
    if (!GLYPH_MODES[modeId]) return;
    this.glyphMode = modeId;
    this.onStateChange(this);
  }

  setAiMistakeProb(prob) {
    const num = Number(prob);
    if (!Number.isFinite(num)) return;
    this.aiMistakeProb = Math.max(0, Math.min(1, Math.round(num * 100) / 100));
    this.onStateChange(this);
  }

  setRandomInit(enabled) {
    this.randomInit = Boolean(enabled);
    if (this.phase === 'title' || this.phase === 'matchOver') {
      this._initPreviewGrid();
    }
    this.onStateChange(this);
  }

  setColorSwitcharoo(enabled) {
    this.colorSwitcharoo = Boolean(enabled);
    if (this.phase === 'title' || this.phase === 'matchOver') {
      this._initPreviewGrid();
    }
    this.onStateChange(this);
  }

  /**
   * Apply a calibrated difficulty config bundle from `getDifficultyConfig(...)`.
   * When `liveOnly` is true (mid-match external change), updates live pacing/AI knobs
   * and defers board-grid geometry changes until the next match.
   */
  applyDifficultyConfig(cfg, { liveOnly = false } = {}) {
    if (!cfg) return;
    this.difficultyId = cfg.id || 'grade-10';
    if (Number.isFinite(cfg.moleDelayScale)) {
      this.moleDelayScale = Math.max(0.5, Math.min(2.5, cfg.moleDelayScale));
    }
    if (Number.isFinite(cfg.clockMinRatio)) {
      this.clockMinRatio = Math.max(0.4, Math.min(0.95, cfg.clockMinRatio));
    }
    if (Number.isFinite(cfg.turnSeconds)) {
      const clock = getClockConfig(cfg.turnSeconds, this.clockMinRatio);
      this.turnSeconds = clock.seconds;
      this.turnDurationMs = clock.baseMs;
    }
    if (Number.isFinite(cfg.aiMistakeProb)) {
      this.aiMistakeProb = Math.max(0, Math.min(1, Math.round(cfg.aiMistakeProb * 100) / 100));
    }
    if (cfg.classicDifficulty && CLASSIC_DIFFICULTIES[cfg.classicDifficulty]) {
      this.classicDifficulty = cfg.classicDifficulty;
    }
    if (cfg.glyphMode && GLYPH_MODES[cfg.glyphMode]) {
      this.glyphMode = cfg.glyphMode;
    }
    if (typeof cfg.colorSwitcharoo === 'boolean') {
      this.colorSwitcharoo = cfg.colorSwitcharoo;
    }
    if (cfg.gridSize === 4 || cfg.gridSize === 9 || cfg.gridSize === 16) {
      this.signatureGridSize = cfg.gridSize;
    }

    if (!liveOnly) {
      if (BOARD_DIMS.includes(cfg.boardDim)) {
        this.boardDim = cfg.boardDim;
      }
      if (!this.classicMode && (cfg.gridSize === 4 || cfg.gridSize === 9 || cfg.gridSize === 16)) {
        this.gridSize = cfg.gridSize;
        this.colorGraph.setBiome(GRID_MODES[cfg.gridSize].biome);
      }
      if (this.phase === 'title' || this.phase === 'matchOver') {
        this._initPreviewGrid();
      }
    }

    this.onStateChange(this);
  }

  _pickOpponentGlyph() {
    const scrambled = this.scrambleGlyphTurns > 0;
    if (scrambled) {
      this.scrambleGlyphTurns -= 1;
    }
    if (this.glyphMode === 'random' || scrambled) {
      return OPPONENT_GLYPHS[Math.floor(this.moleRng() * OPPONENT_GLYPHS.length)];
    }
    return 'circle';
  }

  /**
   * Pick a deceptive ThemeCAD color token for a piece when Color Switcharoo is enabled.
   * Biases toward matching an opposite-side piece on any shared win line to falsely imply lines.
   */
  _pickSwitcharooColor(board, cellIndex, side, rng = this.moleRng) {
    if (!this.colorSwitcharoo) return null;
    const otherSide = side === 1 ? 2 : 1;
    const lines = getWinLines(board.dim, board.geometry);
    const deceptiveColors = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.includes(cellIndex)) continue;
      for (let k = 0; k < line.length; k++) {
        const idx = line[k];
        if (idx === cellIndex) continue;
        if (board.cells[idx] === otherSide && board.cellColors[idx]) {
          deceptiveColors.push(board.cellColors[idx]);
        }
      }
    }
    if (deceptiveColors.length > 0 && rng() < 0.7) {
      return deceptiveColors[Math.floor(rng() * deceptiveColors.length)];
    }
    return SWITCHAROO_TOKENS[Math.floor(rng() * SWITCHAROO_TOKENS.length)];
  }

  /**
   * Check whether a board is currently eligible for `player` (1 = X, 2 = O) to play on.
   */
  isBoardEligible(board, player = this.currentTurn) {
    if (!board || board.status !== 'active') return false;
    if (!this.isFreeForAll) {
      return board.index === this.activeBoardIndex;
    }
    if (!this.boardTurnLock) return true;
    const eligible = this._getStrictlyEligibleBoards(player);
    if (eligible.length === 0) {
      // Deadlock-free fallback if no active board matches player's turn lock
      return true;
    }
    return board.nextTurn === 0 || board.nextTurn === player;
  }

  _getStrictlyEligibleBoards(player) {
    return this.boards.filter(
      (b) => b.status === 'active' && (b.nextTurn === 0 || b.nextTurn === player)
    );
  }

  getEligibleBoards(player = this.currentTurn) {
    const active = this.boards.filter((b) => b.status === 'active');
    if (!this.isFreeForAll) {
      return active.filter((b) => b.index === this.activeBoardIndex);
    }
    if (!this.boardTurnLock) return active;
    const strict = this._getStrictlyEligibleBoards(player);
    return strict.length > 0 ? strict : active;
  }

  _initPreviewGrid(seed = null) {
    const cols = this.cols;
    const dim = this.boardDim;
    const geo = this.boardGeometry;
    const total = dim * dim;
    const rng = seed != null ? createSeededRng(deriveSubSeed(seed, 'boards')) : Math.random;
    this.boards = [];
    for (let i = 0; i < this.gridSize; i++) {
      const b = createBoard(i, cols, dim, geo);
      if (!this.classicMode && this.randomInit) {
        const cell = Math.floor(rng() * total);
        b.cells[cell] = 1;
        b.openingCell = cell;
        b.nextTurn = 2;
        if (this.colorSwitcharoo) {
          b.cellColors[cell] = this._pickSwitcharooColor(b, cell, 1, rng);
        }
      }
      this.boards.push(b);
    }
    this.activeBoardIndex = -1;
    this.turnRemainingMs = 0;
  }

  prepareMultiplayerMatch({ seed = null, mode = 'vs-attack' } = {}) {
    this.multiplayerActive = true;
    this.mpSeed = seed;
    this.mpMode = mode;
    this.phase = 'title';
    this.activeBoardIndex = -1;
    this.turnRemainingMs = 0;
    this.clockSurgeTurns = 0;
    this.clockSurgeFactor = 1.0;
    this.scrambleGlyphTurns = 0;
    this.reopenedCount = 0;
    this.consecutiveFlash = 0;
    this.audio.sfx.stopTimerHum();
    this._initPreviewGrid(seed);
    this.onStateChange(this);
  }

  startMatch({ seed = null, multiplayer = false } = {}) {
    const cols = this.cols;
    const dim = this.boardDim;
    const total = dim * dim;
    this.boards = [];
    this.effects.clear();
    this.audio.resetVoice();
    this.colorGraph.setBiome(this.gridConfig.biome);

    this.multiplayerActive = Boolean(multiplayer);
    this.mpSeed = seed != null ? seed : null;
    if (seed != null) {
      this.boardRng = createSeededRng(deriveSubSeed(seed, 'boards'));
      this.moleRng = createSeededRng(deriveSubSeed(seed, 'moles'));
    } else {
      this.boardRng = Math.random;
      this.moleRng = Math.random;
    }

    this.clockSurgeTurns = 0;
    this.clockSurgeFactor = 1.0;
    this.scrambleGlyphTurns = 0;
    this.reopenedCount = 0;
    this.consecutiveFlash = 0;

    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.movesPlayed = 0;
    this.optimalMoves = 0;
    this.blunders = 0;
    this.timeouts = 0;
    this.missedWins = 0;
    this.totalReactionMs = 0;
    this.manualMoves = 0;
    this.boardsHeld = 0;
    this.boardsLost = 0;
    this.boardsWon = 0;
    this.elapsedTime = 0;

    this.activeBoardIndex = -1;
    this.lastBoardIndex = -1;
    this.currentTurn = 1;
    this.turnDurationMs = this.isTimed ? this.speedConfig.baseMs : 0;
    this.turnRemainingMs = 0;

    if (this.classicMode) {
      // Classic Mode: single empty N×N board, player (X) moves first
      const b = createBoard(0, 1, dim, this.boardGeometry);
      this.boards.push(b);
      this.audio.sfx.playOpeningPing({ index: 0, colNorm: 0.5 });
      this.phase = 'playing';
      this.activeBoardIndex = 0;
      this.turnRemainingMs = this.isTimed ? this.turnDurationMs : 0;
      this.nextMoleDelay = 0;
      this.onStateChange(this);
      return;
    }

    // Signature Mode & Free-for-All: create parallel N×N boards
    for (let i = 0; i < this.gridSize; i++) {
      const b = createBoard(i, cols, dim, this.boardGeometry);
      if (this.randomInit) {
        const firstCell = Math.floor(this.boardRng() * total);
        b.cells[firstCell] = 1;
        b.openingCell = firstCell;
        b.cellAnims[firstCell] = 0;
        b.nextTurn = 2;
        if (this.colorSwitcharoo) {
          b.cellColors[firstCell] = this._pickSwitcharooColor(b, firstCell, 1, this.boardRng);
        }
      }
      this.boards.push(b);
    }

    // Play a quick opening harmonic ping
    this.audio.sfx.playOpeningPing({ index: 0, colNorm: 0.5 });

    this.phase = 'playing';

    if (this.isFreeForAll) {
      // If boards were randomly initialized with X, O moves first; otherwise X moves first
      if (this.randomInit) {
        this.currentTurn = 2;
        if (this.isTwoPlayer) {
          this.turnDurationMs = this.isTimed ? this._computeNextTurnDurationMs() : 0;
          this.turnRemainingMs = this.turnDurationMs;
          this.nextMoleDelay = 0;
        } else {
          this.nextMoleDelay = 0.28 * this.moleDelayScale;
        }
      } else {
        this.currentTurn = 1;
        this.turnDurationMs = this.isTimed ? this._computeNextTurnDurationMs() : 0;
        this.turnRemainingMs = this.turnDurationMs;
        this.nextMoleDelay = 0;
      }
      this.onStateChange(this);
      return;
    }

    // Signature Mode: AI pops up first mole after a short beat
    this.nextMoleDelay = 0.28 * this.moleDelayScale;
    this.onStateChange(this);
  }

  returnToMenu() {
    this.phase = 'title';
    this.activeBoardIndex = -1;
    this.turnRemainingMs = 0;
    this.audio.sfx.stopTimerHum();
    this._initPreviewGrid();
    this.onStateChange(this);
  }

  togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.sfx.stopTimerHum();
      this.onStateChange(this);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.onStateChange(this);
    }
  }

  getBoardCenter(boardIndex) {
    const cols = this.cols;
    const pad = cols === 1 ? 48 : 28;
    const gap = cols === 4 ? 14 : cols === 3 ? 18 : cols === 2 ? 24 : 0;
    const size = (WORLD_SIZE - pad * 2 - gap * (cols - 1)) / cols;
    const row = Math.floor(boardIndex / cols);
    const col = boardIndex % cols;
    return {
      x: pad + col * (size + gap) + size * 0.5,
      y: pad + row * (size + gap) + size * 0.5,
      size,
      colNorm: cols > 1 ? col / (cols - 1) : 0.5,
      rowNorm: cols > 1 ? row / (cols - 1) : 0.5,
    };
  }

  getCellCenter(boardIndex, cellIndex) {
    const board = this.boards[boardIndex];
    const dim = board?.dim || this.boardDim;
    const geo = board?.geometry || this.boardGeometry;
    const b = this.getBoardCenter(boardIndex);
    const cr = Math.floor(cellIndex / dim);
    const cc = cellIndex % dim;
    if (geo === 'hex') {
      const bx = b.x - b.size * 0.5;
      const by = b.y - b.size * 0.5;
      const metrics = getHexBoardMetrics(bx, by, b.size, dim);
      return getHexCellCenter(metrics, cc, cr);
    }
    const innerPad = b.size * 0.11;
    const gridSpan = b.size - innerPad * 2;
    const cellSpan = gridSpan / dim;
    return {
      x: b.x - b.size * 0.5 + innerPad + (cc + 0.5) * cellSpan,
      y: b.y - b.size * 0.5 + innerPad + (cr + 0.5) * cellSpan,
    };
  }

  /**
   * Convert logical canvas coordinates (0..WORLD_SIZE) into { boardIndex, cellIndex }.
   */
  hitTest(wx, wy) {
    const cols = this.cols;
    const pad = cols === 1 ? 48 : 28;
    const gap = cols === 4 ? 14 : cols === 3 ? 18 : cols === 2 ? 24 : 0;
    const size = (WORLD_SIZE - pad * 2 - gap * (cols - 1)) / cols;

    for (let i = 0; i < this.boards.length; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const bx = pad + col * (size + gap);
      const by = pad + row * (size + gap);
      if (wx >= bx && wx <= bx + size && wy >= by && wy <= by + size) {
        const board = this.boards[i];
        const dim = board?.dim || this.boardDim;
        const geo = board?.geometry || this.boardGeometry;
        if (geo === 'hex') {
          const metrics = getHexBoardMetrics(bx, by, size, dim);
          return { boardIndex: i, cellIndex: hitTestHexCell(metrics, wx, wy, dim) };
        }
        const innerPad = size * 0.11;
        const gridSpan = size - innerPad * 2;
        const rx = wx - (bx + innerPad);
        const ry = wy - (by + innerPad);
        if (rx < 0 || ry < 0 || rx >= gridSpan || ry >= gridSpan) {
          return { boardIndex: i, cellIndex: -1 };
        }
        const cc = Math.min(dim - 1, Math.floor((rx / gridSpan) * dim));
        const cr = Math.min(dim - 1, Math.floor((ry / gridSpan) * dim));
        return { boardIndex: i, cellIndex: cr * dim + cc };
      }
    }
    return { boardIndex: -1, cellIndex: -1 };
  }

  _computeNextTurnDurationMs() {
    const { baseMs, minMs } = this.speedConfig;
    const progress = Math.min(1, this.movesPlayed / (this.gridSize * 3.2));
    let ms = Math.round(baseMs - (baseMs - minMs) * progress * 0.85);
    if (this.clockSurgeTurns > 0) {
      ms = Math.max(minMs, Math.round(ms * this.clockSurgeFactor));
      this.clockSurgeTurns -= 1;
      if (this.clockSurgeTurns === 0) {
        this.clockSurgeFactor = 1.0;
      }
    }
    return ms;
  }

  queueClockSurge({ factor = 0.8, turns = 2, scrambleGlyphs = false } = {}) {
    if (this.phase !== 'playing') return false;
    const addTurns = Math.max(1, Math.min(4, Math.round(Number(turns) || 2)));
    this.clockSurgeTurns = Math.min(4, this.clockSurgeTurns + addTurns);
    const clampedFactor = Math.max(0.55, Math.min(0.95, Number(factor) || 0.8));
    this.clockSurgeFactor = Math.min(this.clockSurgeFactor, clampedFactor);
    if (scrambleGlyphs) {
      this.scrambleGlyphTurns = Math.min(4, this.scrambleGlyphTurns + addTurns);
    }
    this.effects.shake(5);
    this.colorGraph.triggerDangerFlash();
    const label = scrambleGlyphs ? 'SPEED + SCRAMBLE!' : 'CLOCK SURGE!';
    this.effects.spawnCallout(
      WORLD_SIZE * 0.5,
      WORLD_SIZE * 0.14,
      label,
      this.colorGraph.get('clock')
    );
    return true;
  }

  reopenHeldBoard(openingCell = null) {
    if (this.phase !== 'playing') return false;
    const heldBoards = this.boards.filter((b) => b.status === 'draw');
    if (this.reopenedCount >= 4 || heldBoards.length === 0) {
      this.queueClockSurge({ factor: 0.8, turns: 2, scrambleGlyphs: true });
      return false;
    }
    const target = heldBoards[Math.floor(this.boardRng() * heldBoards.length)];
    const total = target.dim * target.dim;
    const cell =
      Number.isInteger(openingCell) && openingCell >= 0 && openingCell < total
        ? openingCell
        : Math.floor(this.boardRng() * total);

    target.status = 'active';
    target.winLine = null;
    target.cells = new Array(total).fill(0);
    target.cellGlyphs = new Array(total).fill(null);
    target.cellColors = new Array(total).fill(null);
    target.cellAnims = new Array(total).fill(1);
    target.winnable = false;
    target.missedWin = false;
    if (this.randomInit) {
      target.cells[cell] = 1;
      target.openingCell = cell;
      target.cellAnims[cell] = 0;
      target.nextTurn = 2;
      if (this.colorSwitcharoo) {
        target.cellColors[cell] = this._pickSwitcharooColor(target, cell, 1, this.boardRng);
      }
    } else {
      target.openingCell = -1;
      target.nextTurn = 0;
    }
    target.lastAiCell = -1;
    target.lastPlayerCell = -1;
    target.lastWasAuto = false;
    target.popAnim = 1.0;
    target.resolveAnim = 0;

    this.boardsHeld = Math.max(0, this.boardsHeld - 1);
    this.reopenedCount += 1;

    const geo = this.getBoardCenter(target.index);
    this.effects.shake(7);
    this.colorGraph.triggerDangerFlash();
    this.effects.spawnShockwave(geo.x, geo.y, geo.size * 0.78, this.colorGraph.get('danger'));
    this.effects.spawnBurst(geo.x, geo.y, this.colorGraph.get('danger'), 18);
    this.effects.spawnCallout(geo.x, geo.y, 'RE-OPENED!', this.colorGraph.get('danger'));
    this.audio.sfx.playTimeout({ colNorm: geo.colNorm });
    return true;
  }

  _pickFfaAiBoard(eligibleBoards) {
    // 1. Take an immediate AI win if any eligible board has one
    for (const b of eligibleBoards) {
      const work = b.cells.slice();
      for (let i = 0; i < work.length; i++) {
        if (work[i] !== 0) continue;
        work[i] = 2;
        if (checkWinner(work, b.dim, b.geometry).winner === 2) return b;
        work[i] = 0;
      }
    }
    // 2. Block an immediate X win threat on an eligible board
    for (const b of eligibleBoards) {
      const work = b.cells.slice();
      for (let i = 0; i < work.length; i++) {
        if (work[i] !== 0) continue;
        work[i] = 1;
        if (checkWinner(work, b.dim, b.geometry).winner === 1) return b;
        work[i] = 0;
      }
    }
    // 3. Otherwise choose with variety
    let pool = eligibleBoards;
    if (eligibleBoards.length > 1 && this.lastBoardIndex >= 0) {
      const alt = eligibleBoards.filter((b) => b.index !== this.lastBoardIndex);
      if (alt.length > 0) pool = alt;
    }
    return pool[Math.floor(this.moleRng() * pool.length)];
  }

  _spawnNextMole() {
    const activeBoards = this.boards.filter((b) => b.status === 'active');
    if (activeBoards.length === 0) {
      this._finishMatch();
      return;
    }

    let chosen;
    if (this.isFreeForAll) {
      const eligible = this.getEligibleBoards(2);
      chosen = this._pickFfaAiBoard(eligible);
    } else {
      // Prefer a different board than the previous turn for whack-a-mole variety
      let pool = activeBoards;
      if (activeBoards.length > 1 && this.lastBoardIndex >= 0) {
        pool = activeBoards.filter((b) => b.index !== this.lastBoardIndex);
      }
      chosen = pool[Math.floor(this.moleRng() * pool.length)];
    }

    const aiDiff = this.classicMode ? this.classicDifficulty : 'unbeatable';
    const mistakeProb = this.classicMode ? 0 : this.aiMistakeProb;
    const {
      cell: aiCell,
      madeMistake,
      createsForcedWin,
    } = pickAiMoveWithResult(chosen.cells, {
      difficulty: aiDiff,
      mistakeProb,
      rng: this.moleRng,
      dim: chosen.dim,
      geometry: chosen.geometry,
    });

    if (aiCell < 0) {
      this._resolveBoard(chosen, 'draw', null);
      this.nextMoleDelay = 0.2 * this.moleDelayScale;
      return;
    }

    chosen.cells[aiCell] = 2;
    chosen.cellGlyphs[aiCell] = this._pickOpponentGlyph();
    if (this.colorSwitcharoo) {
      chosen.cellColors[aiCell] = this._pickSwitcharooColor(chosen, aiCell, 2, this.moleRng);
    }
    chosen.cellAnims[aiCell] = 0;
    chosen.lastAiCell = aiCell;
    chosen.nextTurn = 1;
    chosen.popAnim = 1.0;
    this.lastBoardIndex = chosen.index;

    const geo = this.getBoardCenter(chosen.index);
    const cellPos = this.getCellCenter(chosen.index, aiCell);
    this.effects.spawnShockwave(geo.x, geo.y, geo.size * 0.65, this.colorGraph.get('mole'));
    this.effects.spawnBurst(cellPos.x, cellPos.y, this.colorGraph.get('aiO'), 10);

    // Check if AI's move ended this board immediately
    const res = checkWinner(chosen.cells, chosen.dim, chosen.geometry);
    if (res.winner !== null) {
      const outcome = res.winner === 2 ? 'ai_win' : res.winner === 1 ? 'player_win' : 'draw';
      this._resolveBoard(chosen, outcome, res.line);
      this.activeBoardIndex = -1;
      this.turnRemainingMs = 0;

      // Check if match just finished
      if (this.boards.every((b) => b.status !== 'active')) {
        this._finishMatch();
        return;
      }

      if (this.isFreeForAll) {
        this.currentTurn = 1;
        this.turnDurationMs = this.isTimed ? this._computeNextTurnDurationMs() : 0;
        this.turnRemainingMs = this.turnDurationMs;
        this.onStateChange(this);
      } else {
        this.nextMoleDelay = 0.36 * this.moleDelayScale;
      }
      return;
    }

    // Track AI mistake burden: if AI slipped and gave X a forced win, highlight board as Winnable!
    if (
      !this.classicMode &&
      (madeMistake || createsForcedWin) &&
      !chosen.winnable &&
      (createsForcedWin || isPlayerForcedWin(chosen.cells, chosen.dim, chosen.geometry))
    ) {
      chosen.winnable = true;
      this.effects.spawnCallout(
        geo.x,
        geo.y - geo.size * 0.22,
        'WINNABLE!',
        this.colorGraph.get('brand')
      );
    }

    // Hand turn back to player
    if (this.isFreeForAll) {
      this.currentTurn = 1;
      this.activeBoardIndex = -1;
    } else {
      this.activeBoardIndex = chosen.index;
    }
    this.turnDurationMs = this.isTimed ? this._computeNextTurnDurationMs() : 0;
    this.turnRemainingMs = this.turnDurationMs;
    this.colorGraph.triggerMolePop();
    this.audio.sfx.playMolePop({
      colNorm: geo.colNorm,
      rowNorm: geo.rowNorm,
      boardIndex: chosen.index,
    });
  }

  /**
   * Player clicks a cell or presses 1-9 / QWEASDZXC on an eligible board.
   */
  handlePlayerMove(boardIndex, cellIndex, { isAuto = false } = {}) {
    if (this.phase !== 'playing') return false;
    if (cellIndex < 0 || cellIndex >= this.cellCount) return false;

    const board = this.boards[boardIndex];
    if (!board || board.status !== 'active' || board.cells[cellIndex] !== 0) return false;

    if (this.isFreeForAll) {
      if (!this.isTwoPlayer && this.currentTurn !== 1) return false;
      if (!this.isBoardEligible(board, this.currentTurn)) return false;
    } else {
      if (this.activeBoardIndex < 0 || boardIndex !== this.activeBoardIndex) return false;
    }

    const actingPlayer = this.isFreeForAll ? this.currentTurn : 1;
    const evaluation =
      actingPlayer === 1 && !this.isTwoPlayer
        ? evaluatePlayerMove(board.cells, cellIndex, board.dim, board.geometry)
        : { isOptimal: true, bestMoves: [cellIndex], bestVal: 0, chosenVal: 0 };

    const speedRatio = isAuto
      ? 0
      : this.isTimed
        ? Math.max(0, Math.min(1, this.turnRemainingMs / Math.max(1, this.turnDurationMs)))
        : 0.5;
    const reactionMs = isAuto
      ? this.turnDurationMs
      : this.isTimed
        ? Math.max(0, Math.round(this.turnDurationMs - this.turnRemainingMs))
        : 0;

    board.cells[cellIndex] = actingPlayer;
    if (actingPlayer === 2) {
      board.cellGlyphs[cellIndex] = this._pickOpponentGlyph();
      board.lastAiCell = cellIndex;
    } else {
      board.lastPlayerCell = cellIndex;
    }
    if (this.colorSwitcharoo) {
      board.cellColors[cellIndex] = this._pickSwitcharooColor(
        board,
        cellIndex,
        actingPlayer,
        this.moleRng
      );
    }
    board.cellAnims[cellIndex] = 0;
    board.lastWasAuto = isAuto;
    board.nextTurn = actingPlayer === 1 ? 2 : 1;
    this.lastBoardIndex = boardIndex;

    this.movesPlayed += 1;
    const geo = this.getBoardCenter(boardIndex);
    const cellPos = this.getCellCenter(boardIndex, cellIndex);

    if (isAuto) {
      this.timeouts += 1;
      this.streak = 0;
      this.consecutiveFlash = 0;
      this.audio.sfx.playTimeout({ colNorm: geo.colNorm });
      this.colorGraph.triggerDangerFlash();
      this.effects.shake(7);
      this.effects.spawnBurst(cellPos.x, cellPos.y, this.colorGraph.get('danger'), 16);
      this.effects.spawnCallout(cellPos.x, cellPos.y - 10, 'AUTO!', this.colorGraph.get('danger'));
    } else if (this.isTwoPlayer) {
      this.manualMoves += 1;
      this.totalReactionMs += reactionMs;
      this.optimalMoves += 1;
      const pieceColor =
        actingPlayer === 1 ? this.colorGraph.get('playerX') : this.colorGraph.get('aiO');
      this.audio.sfx.playPlayerMove({
        colNorm: geo.colNorm,
        boardIndex,
        optimal: true,
        streak: 1,
        speedRatio,
      });
      this.effects.spawnBurst(cellPos.x, cellPos.y, pieceColor, 12);
    } else {
      this.manualMoves += 1;
      this.totalReactionMs += reactionMs;

      if (evaluation.isOptimal) {
        this.optimalMoves += 1;
        this.streak += 1;
        if (this.streak > this.bestStreak) this.bestStreak = this.streak;
        const mult = 1 + Math.min(this.streak, 12) * 0.12;
        const pts = Math.round((100 + speedRatio * 120) * mult);
        this.score += pts;
        this._saveHighScore();

        this.colorGraph.triggerOptimalShift(geo.colNorm >= 0.5 ? 1 : -1);
        this.audio.sfx.playPlayerMove({
          colNorm: geo.colNorm,
          boardIndex,
          optimal: true,
          streak: this.streak,
          speedRatio,
        });
        this.effects.spawnBurst(cellPos.x, cellPos.y, this.colorGraph.get('playerX'), 14);
        const isFlash = speedRatio > 0.68;
        const tag = isFlash ? `+${pts} FLASH!` : `+${pts}`;
        this.effects.spawnCallout(cellPos.x, cellPos.y - 10, tag, this.colorGraph.get('brand'));

        this.consecutiveFlash = isFlash ? this.consecutiveFlash + 1 : 0;
        const flashChain = this.consecutiveFlash >= 2;
        if (flashChain) this.consecutiveFlash = 0;
        this.onEvent('optimalMove', {
          streak: this.streak,
          isFlash,
          flashChain,
          speedRatio,
          boardIndex,
        });
      } else {
        this.blunders += 1;
        this.streak = 0;
        this.consecutiveFlash = 0;
        this.score += 20;
        this._saveHighScore();

        this.colorGraph.triggerDangerFlash();
        this.audio.sfx.playPlayerMove({
          colNorm: geo.colNorm,
          boardIndex,
          optimal: false,
          streak: 0,
          speedRatio,
        });
        this.effects.shake(5);
        this.effects.spawnBurst(cellPos.x, cellPos.y, this.colorGraph.get('danger'), 12);
        const blunderTag = board.winnable ? 'MISSED LINE!' : 'BLUNDER';
        this.effects.spawnCallout(
          cellPos.x,
          cellPos.y - 10,
          blunderTag,
          this.colorGraph.get('danger')
        );
      }
    }

    // Stop active countdown
    this.activeBoardIndex = -1;
    this.turnRemainingMs = 0;
    this.audio.sfx.stopTimerHum();

    // Check if board resolved
    const res = checkWinner(board.cells, board.dim, board.geometry);
    if (res.winner !== null) {
      const outcome = res.winner === 1 ? 'player_win' : res.winner === 2 ? 'ai_win' : 'draw';
      this._resolveBoard(board, outcome, res.line);
      if (this.boards.every((b) => b.status !== 'active')) {
        this._finishMatch();
        return true;
      }
    }

    if (this.isFreeForAll) {
      this.currentTurn = actingPlayer === 1 ? 2 : 1;
      if (this.isTwoPlayer) {
        this.turnDurationMs = this.isTimed ? this._computeNextTurnDurationMs() : 0;
        this.turnRemainingMs = this.turnDurationMs;
        this.nextMoleDelay = 0;
      } else {
        this.nextMoleDelay =
          (res.winner !== null ? 0.34 : isAuto ? 0.32 : 0.22) * this.moleDelayScale;
      }
    } else {
      this.nextMoleDelay =
        (res.winner !== null ? 0.34 : isAuto ? 0.32 : 0.22) * this.moleDelayScale;
    }

    return true;
  }

  handleActiveCellKey(cellIndex) {
    if (this.phase !== 'playing') return false;
    if (this.isFreeForAll) {
      // In Free-for-All, apply keyboard shortcut to hovered eligible board (or sole eligible board)
      if (this.hoverBoardIndex >= 0 && this.isBoardEligible(this.boards[this.hoverBoardIndex])) {
        return this.handlePlayerMove(this.hoverBoardIndex, cellIndex);
      }
      const eligible = this.getEligibleBoards();
      if (eligible.length === 1) {
        return this.handlePlayerMove(eligible[0].index, cellIndex);
      }
      return false;
    }
    if (this.activeBoardIndex < 0) return false;
    return this.handlePlayerMove(this.activeBoardIndex, cellIndex);
  }

  _handleTimeout() {
    let board = null;
    if (this.isFreeForAll) {
      const eligible = this.getEligibleBoards(this.currentTurn);
      if (eligible.length === 0) return;
      board = eligible[Math.floor(this.moleRng() * eligible.length)];
    } else {
      if (this.activeBoardIndex < 0) return;
      board = this.boards[this.activeBoardIndex];
    }

    if (!board || board.status !== 'active') {
      this.activeBoardIndex = -1;
      return;
    }
    const empties = [];
    for (let i = 0; i < board.cells.length; i++) {
      if (board.cells[i] === 0) empties.push(i);
    }
    if (empties.length === 0) {
      this._resolveBoard(board, 'draw', null);
      this.activeBoardIndex = -1;
      this.nextMoleDelay = 0.25 * this.moleDelayScale;
      return;
    }
    const randCell = empties[Math.floor(this.moleRng() * empties.length)];
    this.handlePlayerMove(board.index, randCell, { isAuto: true });
  }

  _resolveBoard(board, outcome, winLine) {
    board.status = outcome;
    board.winLine = winLine;
    board.resolveAnim = 1.0;
    const geo = this.getBoardCenter(board.index);

    if (outcome === 'draw') {
      this.boardsHeld += 1;
      if (board.winnable && !this.isTwoPlayer) {
        // Player had a forced win from an AI mistake and failed to convert it!
        board.missedWin = true;
        this.missedWins += 1;
        this.streak = 0;
        this.score += 50;
        this._saveHighScore();
        this.audio.sfx.playTimeout({ colNorm: geo.colNorm });
        this.colorGraph.triggerDangerFlash();
        this.effects.shake(6);
        this.effects.spawnShockwave(geo.x, geo.y, geo.size * 0.72, this.colorGraph.get('warning'));
        this.effects.spawnBurst(geo.x, geo.y, this.colorGraph.get('warning'), 18);
        this.effects.spawnCallout(geo.x, geo.y, 'MISSED WIN!', this.colorGraph.get('warning'));
      } else {
        this.score += 300;
        this._saveHighScore();
        this.audio.rotateVoice();
        this.audio.sfx.playBoardResolved({ outcome: 'draw', colNorm: geo.colNorm });
        this.colorGraph.triggerBoardHeldShift();
        this.effects.spawnShockwave(geo.x, geo.y, geo.size * 0.72, this.colorGraph.get('success'));
        this.effects.spawnBurst(geo.x, geo.y, this.colorGraph.get('success'), 22);
        this.effects.spawnCallout(geo.x, geo.y, 'HELD +300', this.colorGraph.get('success'));
      }
    } else if (outcome === 'player_win') {
      this.boardsWon += 1;
      this.score += 1000;
      this._saveHighScore();
      this.audio.rotateVoice();
      this.audio.sfx.playBoardResolved({ outcome: 'player_win', colNorm: geo.colNorm });
      this.colorGraph.triggerBoardHeldShift();
      this.effects.spawnBurst(geo.x, geo.y, this.colorGraph.get('brand'), 28);
      const winLabel = this.isTwoPlayer ? 'P1 (X) WINS!' : 'WIN +1000';
      this.effects.spawnCallout(geo.x, geo.y, winLabel, this.colorGraph.get('brand'));
    } else {
      this.boardsLost += 1;
      this.streak = 0;
      this.audio.sfx.playBoardResolved({ outcome: 'ai_win', colNorm: geo.colNorm });
      this.colorGraph.triggerDangerFlash();
      this.effects.shake(9);
      this.effects.spawnShockwave(geo.x, geo.y, geo.size * 0.72, this.colorGraph.get('danger'));
      this.effects.spawnBurst(geo.x, geo.y, this.colorGraph.get('danger'), 22);
      const lossLabel = this.isTwoPlayer ? 'P2 (O) WINS!' : 'BREACHED';
      this.effects.spawnCallout(geo.x, geo.y, lossLabel, this.colorGraph.get('danger'));
    }
    this.onEvent('boardResolved', {
      boardIndex: board.index,
      outcome,
      boardsHeld: this.boardsHeld,
      boardsWon: this.boardsWon,
      boardsLost: this.boardsLost,
      missedWins: this.missedWins,
    });
  }

  _finishMatch() {
    this.phase = 'matchOver';
    this.activeBoardIndex = -1;
    this.turnRemainingMs = 0;
    this.audio.sfx.stopTimerHum();

    const perfect =
      !this.isTwoPlayer &&
      this.boardsLost === 0 &&
      this.missedWins === 0 &&
      this.boardsHeld + this.boardsWon === this.gridSize;
    if (perfect) {
      this.score += this.gridSize * 150;
      this._saveHighScore();
    }
    const heldRatio = (this.boardsHeld + this.boardsWon) / Math.max(1, this.gridSize);
    this.audio.sfx.playMatchEnd({ perfect, heldRatio });
    this.onEvent('matchFinish', {
      score: this.score,
      held: this.boardsHeld + this.boardsWon,
      lost: this.boardsLost,
      missedWins: this.missedWins,
      accuracyPct: this.accuracyPct,
      bestStreak: this.bestStreak,
      avgReactionMs: this.avgReactionMs,
      elapsedSec: Number(this.elapsedTime.toFixed(1)),
    });
    this.onStateChange(this);
  }

  _saveHighScore() {
    if (this.multiplayerActive || this.isTwoPlayer) return;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      const key = this.classicMode ? 'tic-tac-mole-high-classic' : 'tic-tac-mole-high';
      try {
        localStorage.setItem(key, String(this.highScore));
      } catch {
        // Ignore storage errors
      }
    }
  }

  update(dt) {
    // Animate board cells & pulses
    for (let i = 0; i < this.boards.length; i++) {
      const b = this.boards[i];
      if (b.popAnim > 0) b.popAnim = Math.max(0, b.popAnim - dt * 3.2);
      if (b.resolveAnim > 0) b.resolveAnim = Math.max(0, b.resolveAnim - dt * 2.2);
      for (let c = 0; c < b.cellAnims.length; c++) {
        if (b.cellAnims[c] < 1) {
          b.cellAnims[c] = Math.min(1, b.cellAnims[c] + dt * 6.5);
        }
      }
    }

    this.effects.update(dt);

    if (this.phase === 'playing') {
      this.elapsedTime += dt;

      if (this.isWaitingForHuman) {
        if (this.isTimed) {
          this.turnRemainingMs -= dt * 1000;
          if (this.turnRemainingMs <= 0) {
            this.turnRemainingMs = 0;
            this._handleTimeout();
          }
        }
      } else {
        this.nextMoleDelay -= dt;
        if (this.nextMoleDelay <= 0) {
          this._spawnNextMole();
        }
      }
    }

    // Drive live ThemeCAD color graph + Tartlet adaptive audio
    const activeGeo =
      this.activeBoardIndex >= 0
        ? this.getBoardCenter(this.activeBoardIndex)
        : { colNorm: 0.5, rowNorm: 0.5 };
    const urgency = this.urgency;

    this.colorGraph.update(dt, {
      streak: this.streak,
      urgency,
      reducedMotion: this.effects.reducedMotion,
    });

    this.audio.update(dt, {
      playing: this.phase === 'playing',
      streak: this.streak,
      urgency,
      activeColNorm: activeGeo.colNorm,
      activeRowNorm: activeGeo.rowNorm,
      resolvedRatio: this.resolvedCount / Math.max(1, this.gridSize),
      breachRatio: this.boardsLost / Math.max(1, this.gridSize),
    });
  }
}
