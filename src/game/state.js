import { checkWinner, pickAiMove, evaluatePlayerMove } from './ai.js';
import { EffectsSystem } from '../render/effects.js';
import { createSeededRng, deriveSubSeed } from '../rng.js';

/**
 * Core game state for Tic-Tac-Mole:
 *  - Signature Mode: Grid of 4 (2x2), 9 (3x3), or 16 (4x4) parallel Tic-Tac-Toe boards
 *    with automatic random opening X, whack-a-mole Perfect AI (O), and Speed-Chess clock.
 *  - Classic Mode (?classic=1): Single 3x3 board (1x1 grid) vs selectable AI (Easy / Normal / Unbeatable)
 *    with optional relaxed/no countdown.
 */

export const WORLD_SIZE = 800;

export const GRID_MODES = {
  1: { size: 1, cols: 1, label: 'Classic · 3×3', biome: ['mainMenu', 'hydroZone', 'solstice'] },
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

export function getClockConfig(seconds) {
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
  const minMs = Math.max(650, Math.round(baseMs * 0.62));
  return {
    seconds: clamped,
    tier,
    label: `${tier} · ${clamped.toFixed(1)}s`,
    baseMs,
    minMs,
  };
}

function createBoard(index, cols) {
  return {
    index,
    row: Math.floor(index / cols),
    col: index % cols,
    cells: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    cellGlyphs: [null, null, null, null, null, null, null, null, null],
    cellAnims: [1, 1, 1, 1, 1, 1, 1, 1, 1],
    status: 'active', // 'active' | 'draw' | 'ai_win' | 'player_win'
    winLine: null,
    openingCell: -1,
    lastAiCell: -1,
    lastPlayerCell: -1,
    lastWasAuto: false,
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
    this.classicMode = false;
    this.classicDifficulty = 'normal'; // 'easy' | 'normal' | 'unbeatable'
    this.classicTimed = false;
    this.signatureGridSize = 9;
    this.gridSize = 9;
    this.turnSeconds = DEFAULT_TURN_SECONDS;
    this.glyphMode = 'classic'; // 'classic' | 'random'

    this.boards = [];
    this.activeBoardIndex = -1;
    this.lastBoardIndex = -1;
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
    return !this.classicMode || this.classicTimed;
  }

  get classicDifficultyConfig() {
    return CLASSIC_DIFFICULTIES[this.classicDifficulty] || CLASSIC_DIFFICULTIES.normal;
  }

  get cols() {
    return GRID_MODES[this.gridSize]?.cols || 3;
  }

  get clockConfig() {
    return getClockConfig(this.turnSeconds);
  }

  get speedConfig() {
    return this.clockConfig;
  }

  get glyphConfig() {
    return GLYPH_MODES[this.glyphMode] || GLYPH_MODES.classic;
  }

  get gridConfig() {
    return GRID_MODES[this.gridSize] || GRID_MODES[9];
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

  get urgency() {
    if (
      !this.isTimed ||
      this.phase !== 'playing' ||
      this.activeBoardIndex < 0 ||
      this.turnDurationMs <= 0
    ) {
      return 0;
    }
    return Math.max(0, Math.min(1, 1 - this.turnRemainingMs / this.turnDurationMs));
  }

  setClassicMode(enabled) {
    const next = Boolean(enabled);
    this.classicMode = next;
    this.gridSize = next ? 1 : this.signatureGridSize;
    this.colorGraph.setBiome(this.gridConfig.biome);
    if (this.phase === 'title' || this.phase === 'matchOver') {
      this._initPreviewGrid();
    }
    this.onStateChange(this);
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

  _initPreviewGrid(seed = null) {
    const cols = this.cols;
    const rng = seed != null ? createSeededRng(deriveSubSeed(seed, 'boards')) : Math.random;
    this.boards = [];
    for (let i = 0; i < this.gridSize; i++) {
      const b = createBoard(i, cols);
      if (!this.classicMode) {
        const cell = Math.floor(rng() * 9);
        b.cells[cell] = 1;
        b.openingCell = cell;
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
    this.totalReactionMs = 0;
    this.manualMoves = 0;
    this.boardsHeld = 0;
    this.boardsLost = 0;
    this.boardsWon = 0;
    this.elapsedTime = 0;

    this.activeBoardIndex = -1;
    this.lastBoardIndex = -1;
    this.turnDurationMs = this.isTimed ? this.speedConfig.baseMs : 0;
    this.turnRemainingMs = 0;

    if (this.classicMode) {
      // Classic Mode: single empty 3x3 board, player (X) moves first
      const b = createBoard(0, 1);
      this.boards.push(b);
      this.audio.sfx.playOpeningPing({ index: 0, colNorm: 0.5 });
      this.phase = 'playing';
      this.activeBoardIndex = 0;
      this.turnRemainingMs = this.isTimed ? this.turnDurationMs : 0;
      this.nextMoleDelay = 0;
      this.onStateChange(this);
      return;
    }

    // Signature Mode: player always gets the first turn on every board, randomly and automatically
    for (let i = 0; i < this.gridSize; i++) {
      const b = createBoard(i, cols);
      const firstCell = Math.floor(this.boardRng() * 9);
      b.cells[firstCell] = 1;
      b.openingCell = firstCell;
      b.cellAnims[firstCell] = 0;
      this.boards.push(b);
    }

    // Play a quick opening harmonic ping
    this.audio.sfx.playOpeningPing({ index: 0, colNorm: 0.5 });

    this.phase = 'playing';
    this.nextMoleDelay = 0.28;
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
    const b = this.getBoardCenter(boardIndex);
    const innerPad = b.size * 0.11;
    const gridSpan = b.size - innerPad * 2;
    const cellSpan = gridSpan / 3;
    const cr = Math.floor(cellIndex / 3);
    const cc = cellIndex % 3;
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
        const innerPad = size * 0.11;
        const gridSpan = size - innerPad * 2;
        const rx = wx - (bx + innerPad);
        const ry = wy - (by + innerPad);
        if (rx < 0 || ry < 0 || rx >= gridSpan || ry >= gridSpan) {
          return { boardIndex: i, cellIndex: -1 };
        }
        const cc = Math.min(2, Math.floor((rx / gridSpan) * 3));
        const cr = Math.min(2, Math.floor((ry / gridSpan) * 3));
        return { boardIndex: i, cellIndex: cr * 3 + cc };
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
    const cell =
      Number.isInteger(openingCell) && openingCell >= 0 && openingCell <= 8
        ? openingCell
        : Math.floor(this.boardRng() * 9);

    target.status = 'active';
    target.winLine = null;
    target.cells = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    target.cellGlyphs = [null, null, null, null, null, null, null, null, null];
    target.cellAnims = [1, 1, 1, 1, 1, 1, 1, 1, 1];
    target.cells[cell] = 1;
    target.openingCell = cell;
    target.cellAnims[cell] = 0;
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

  _spawnNextMole() {
    const activeBoards = this.boards.filter((b) => b.status === 'active');
    if (activeBoards.length === 0) {
      this._finishMatch();
      return;
    }

    // Prefer a different board than the previous turn for whack-a-mole variety
    let pool = activeBoards;
    if (activeBoards.length > 1 && this.lastBoardIndex >= 0) {
      pool = activeBoards.filter((b) => b.index !== this.lastBoardIndex);
    }
    const chosen = pool[Math.floor(this.moleRng() * pool.length)];
    const aiDiff = this.classicMode ? this.classicDifficulty : 'unbeatable';
    const aiCell = pickAiMove(chosen.cells, aiDiff, this.moleRng);
    if (aiCell < 0) {
      // Defensive: no empty cells left
      this._resolveBoard(chosen, 'draw', null);
      this.nextMoleDelay = 0.2;
      return;
    }

    chosen.cells[aiCell] = 2;
    chosen.cellGlyphs[aiCell] = this._pickOpponentGlyph();
    chosen.cellAnims[aiCell] = 0;
    chosen.lastAiCell = aiCell;
    chosen.popAnim = 1.0;
    this.lastBoardIndex = chosen.index;

    const geo = this.getBoardCenter(chosen.index);
    const cellPos = this.getCellCenter(chosen.index, aiCell);
    this.effects.spawnShockwave(geo.x, geo.y, geo.size * 0.65, this.colorGraph.get('mole'));
    this.effects.spawnBurst(cellPos.x, cellPos.y, this.colorGraph.get('aiO'), 10);

    // Check if AI's move ended this board immediately
    const res = checkWinner(chosen.cells);
    if (res.winner !== null) {
      const outcome = res.winner === 2 ? 'ai_win' : res.winner === 1 ? 'player_win' : 'draw';
      this._resolveBoard(chosen, outcome, res.line);
      this.activeBoardIndex = -1;
      this.turnRemainingMs = 0;
      this.nextMoleDelay = 0.36;
      return;
    }

    // Activate whack-a-mole countdown on this board (or relaxed turn in untimed Classic Mode)
    this.activeBoardIndex = chosen.index;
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
   * Player clicks a cell or presses 1-9 / QWEASDZXC on the active board.
   */
  handlePlayerMove(boardIndex, cellIndex, { isAuto = false } = {}) {
    if (this.phase !== 'playing') return false;
    if (this.activeBoardIndex < 0 || boardIndex !== this.activeBoardIndex) return false;
    if (cellIndex < 0 || cellIndex > 8) return false;

    const board = this.boards[boardIndex];
    if (!board || board.status !== 'active' || board.cells[cellIndex] !== 0) return false;

    const evaluation = evaluatePlayerMove(board.cells, cellIndex);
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

    board.cells[cellIndex] = 1;
    board.cellAnims[cellIndex] = 0;
    board.lastPlayerCell = cellIndex;
    board.lastWasAuto = isAuto;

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
        this.effects.spawnCallout(
          cellPos.x,
          cellPos.y - 10,
          'BLUNDER',
          this.colorGraph.get('danger')
        );
      }
    }

    // Stop active countdown
    this.activeBoardIndex = -1;
    this.turnRemainingMs = 0;
    this.audio.sfx.stopTimerHum();

    // Check if board resolved
    const res = checkWinner(board.cells);
    if (res.winner !== null) {
      const outcome = res.winner === 1 ? 'player_win' : res.winner === 2 ? 'ai_win' : 'draw';
      this._resolveBoard(board, outcome, res.line);
      this.nextMoleDelay = 0.34;
    } else {
      this.nextMoleDelay = isAuto ? 0.32 : 0.22;
    }

    return true;
  }

  handleActiveCellKey(cellIndex) {
    if (this.phase !== 'playing' || this.activeBoardIndex < 0) return false;
    return this.handlePlayerMove(this.activeBoardIndex, cellIndex);
  }

  _handleTimeout() {
    if (this.activeBoardIndex < 0) return;
    const board = this.boards[this.activeBoardIndex];
    if (!board || board.status !== 'active') {
      this.activeBoardIndex = -1;
      return;
    }
    const empties = [];
    for (let i = 0; i < 9; i++) {
      if (board.cells[i] === 0) empties.push(i);
    }
    if (empties.length === 0) {
      this._resolveBoard(board, 'draw', null);
      this.activeBoardIndex = -1;
      this.nextMoleDelay = 0.25;
      return;
    }
    const randCell = empties[Math.floor(this.moleRng() * empties.length)];
    this.handlePlayerMove(this.activeBoardIndex, randCell, { isAuto: true });
  }

  _resolveBoard(board, outcome, winLine) {
    board.status = outcome;
    board.winLine = winLine;
    board.resolveAnim = 1.0;
    const geo = this.getBoardCenter(board.index);

    if (outcome === 'draw') {
      this.boardsHeld += 1;
      this.score += 300;
      this._saveHighScore();
      this.audio.rotateVoice();
      this.audio.sfx.playBoardResolved({ outcome: 'draw', colNorm: geo.colNorm });
      this.colorGraph.triggerBoardHeldShift();
      this.effects.spawnShockwave(geo.x, geo.y, geo.size * 0.72, this.colorGraph.get('success'));
      this.effects.spawnBurst(geo.x, geo.y, this.colorGraph.get('success'), 22);
      this.effects.spawnCallout(geo.x, geo.y, 'HELD +300', this.colorGraph.get('success'));
    } else if (outcome === 'player_win') {
      this.boardsWon += 1;
      this.score += 1000;
      this._saveHighScore();
      this.audio.rotateVoice();
      this.audio.sfx.playBoardResolved({ outcome: 'player_win', colNorm: geo.colNorm });
      this.colorGraph.triggerBoardHeldShift();
      this.effects.spawnBurst(geo.x, geo.y, this.colorGraph.get('brand'), 28);
      this.effects.spawnCallout(geo.x, geo.y, 'WIN +1000', this.colorGraph.get('brand'));
    } else {
      this.boardsLost += 1;
      this.streak = 0;
      this.audio.sfx.playBoardResolved({ outcome: 'ai_win', colNorm: geo.colNorm });
      this.colorGraph.triggerDangerFlash();
      this.effects.shake(9);
      this.effects.spawnShockwave(geo.x, geo.y, geo.size * 0.72, this.colorGraph.get('danger'));
      this.effects.spawnBurst(geo.x, geo.y, this.colorGraph.get('danger'), 22);
      this.effects.spawnCallout(geo.x, geo.y, 'BREACHED', this.colorGraph.get('danger'));
    }
    this.onEvent('boardResolved', {
      boardIndex: board.index,
      outcome,
      boardsHeld: this.boardsHeld,
      boardsWon: this.boardsWon,
      boardsLost: this.boardsLost,
    });
  }

  _finishMatch() {
    this.phase = 'matchOver';
    this.activeBoardIndex = -1;
    this.turnRemainingMs = 0;
    this.audio.sfx.stopTimerHum();

    const perfect = this.boardsLost === 0 && this.boardsHeld + this.boardsWon === this.gridSize;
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
      accuracyPct: this.accuracyPct,
      bestStreak: this.bestStreak,
      avgReactionMs: this.avgReactionMs,
      elapsedSec: Number(this.elapsedTime.toFixed(1)),
    });
    this.onStateChange(this);
  }

  _saveHighScore() {
    if (this.multiplayerActive) return;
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
      for (let c = 0; c < 9; c++) {
        if (b.cellAnims[c] < 1) {
          b.cellAnims[c] = Math.min(1, b.cellAnims[c] + dt * 6.5);
        }
      }
    }

    this.effects.update(dt);

    if (this.phase === 'playing') {
      this.elapsedTime += dt;

      if (this.activeBoardIndex >= 0) {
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
