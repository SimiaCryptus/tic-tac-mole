import { themes } from '../themes.js';
import { ChromaticGraph } from './color/chromaticGraph.js';
import { createThemeSync } from './color/themeSync.js';
import { AudioManager } from './audio/audioManager.js';
import { GameLoop } from './engine/loop.js';
import { GameRenderer } from './render/renderer.js?v=2';
import { createUrlSettings, parsers } from './urlSettings.js';
import {
  GameState,
  WORLD_SIZE,
  MIN_TURN_SECONDS,
  MAX_TURN_SECONDS,
  DEFAULT_TURN_SECONDS,
} from './game/state.js?v=2';

const canvas = document.getElementById('game-canvas');
const tartletPlayer = document.getElementById('soundtrack-player');

// HUD elements
const modeEl = document.getElementById('hud-mode');
const scoreEl = document.getElementById('hud-score');
const highEl = document.getElementById('hud-high');
const streakEl = document.getElementById('hud-streak');
const heldEl = document.getElementById('hud-held');
const clockEl = document.getElementById('hud-clock');
const pillGrid = document.getElementById('pill-grid');
const pillSpeed = document.getElementById('pill-speed');
const pillGlyph = document.getElementById('pill-glyph');
const pillSpectrum = document.getElementById('pill-spectrum');
const clockSlider = document.getElementById('clock-slider');
const clockReadout = document.getElementById('clock-readout');

// Overlays & controls
const overlay = document.getElementById('game-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySubtitle = document.getElementById('overlay-subtitle');
const overlayConfig = document.getElementById('overlay-config');
const overlayMeta = document.getElementById('overlay-meta');
const primaryBtn = document.getElementById('btn-primary');
const pauseBtn = document.getElementById('btn-pause');
const muteBtn = document.getElementById('btn-mute');
const audioDrawerBtn = document.getElementById('btn-audio-drawer');
const audioDrawer = document.getElementById('audio-drawer');
const themeMenu = document.getElementById('theme-list');
const lockThemeToggle = document.getElementById('toggle-lock-theme');

function syncMuteButton(muted) {
  muteBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
  muteBtn.setAttribute('aria-pressed', String(muted));
}

// Initialize core systems
const colorGraph = new ChromaticGraph();
const audio = new AudioManager(tartletPlayer, {
  onPrefsChange: (prefs) => syncMuteButton(prefs.muted),
});
syncMuteButton(audio.muted);
const renderer = new GameRenderer(canvas);

const motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
const game = new GameState({
  colorGraph,
  audio,
  onStateChange: syncOverlay,
});
game.effects.reducedMotion = motionMedia.matches;
motionMedia.addEventListener('change', (e) => {
  game.effects.reducedMotion = e.matches;
});

// Preload soundtrack source (playback starts on first user gesture)
audio.loadSoundtrack('./audio/soundtrack.tartlet');

// Build extensible theme picker dynamically from ThemeCAD manifest
function updateActiveThemeOption(activeId) {
  for (const el of themeMenu.querySelectorAll('.theme-option')) {
    el.classList.toggle('active', el.dataset.themeId === activeId);
  }
}

let themeSync;
function buildThemePicker() {
  themeMenu.innerHTML = '';
  for (const t of themes) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-option';
    btn.dataset.themeId = t.id;

    const chips = document.createElement('span');
    chips.className = 'theme-chips';
    for (const swatchKey of ['canvas', 'brand', 'accent']) {
      const dot = document.createElement('i');
      dot.style.background = t.swatches[swatchKey];
      chips.append(dot);
    }

    const label = document.createElement('span');
    label.textContent = t.label;

    btn.append(chips, label);
    btn.addEventListener('click', () => {
      themeSync.select(t.id);
    });
    themeMenu.append(btn);
  }

  themeSync = createThemeSync({
    gameId: 'tic-tac-mole',
    themes,
    legacyStorageKeys: ['tic-tac-mole-theme'],
    onApply(themeId) {
      colorGraph.selectTheme(themeId);
      updateActiveThemeOption(themeId);
      pillSpectrum.textContent = colorGraph.getStatusLabel();
      renderer.render(game);
    },
  });
}
buildThemePicker();

const urlSettings = createUrlSettings({
  schema: {
    grid: {
      default: 9,
      parse: (raw) => {
        const n = Number.parseInt(raw, 10);
        return n === 4 || n === 9 || n === 16 ? n : 9;
      },
      serialize: (v) => String(v),
    },
    clock: {
      default: DEFAULT_TURN_SECONDS,
      parse: (raw) => {
        const n = Number.parseFloat(raw);
        if (!Number.isFinite(n)) return DEFAULT_TURN_SECONDS;
        return Math.max(MIN_TURN_SECONDS, Math.min(MAX_TURN_SECONDS, Math.round(n * 10) / 10));
      },
      serialize: (v) => Number(v).toFixed(1),
      equals: (a, b) => Math.abs(Number(a) - Number(b)) < 0.05,
    },
    glyphs: {
      default: 'classic',
      parse: parsers.enumOf(['classic', 'random'], 'classic'),
    },
    lockTheme: {
      key: 'lock',
      default: false,
      parse: parsers.bool,
      serialize: (v) => (v ? '1' : null),
    },
  },
});

function persistUrlSettings() {
  urlSettings.write({
    grid: game.gridSize,
    clock: game.turnSeconds,
    glyphs: game.glyphMode,
    lockTheme: Boolean(lockThemeToggle.checked),
  });
}

function applyUrlSettings(cfg) {
  game.setGridSize(cfg.grid);
  game.setTurnSeconds(cfg.clock);
  game.setGlyphMode(cfg.glyphs);
  colorGraph.setLocked(cfg.lockTheme);
  lockThemeToggle.checked = Boolean(cfg.lockTheme);
  pillSpectrum.textContent = colorGraph.getStatusLabel();
}

applyUrlSettings(urlSettings.read());
urlSettings.onNavigate(applyUrlSettings);

lockThemeToggle.addEventListener('change', (e) => {
  colorGraph.setLocked(e.target.checked);
  persistUrlSettings();
});

// Grid size & speed selector buttons
for (const btn of document.querySelectorAll('[data-grid]')) {
  btn.addEventListener('click', () => {
    const size = Number(btn.dataset.grid);
    game.setGridSize(size);
    for (const b of document.querySelectorAll('[data-grid]')) {
      b.classList.toggle('active', Number(b.dataset.grid) === size);
    }
    persistUrlSettings();
  });
}

// Timing difficulty slider (left = 10.0s easiest, right = 1.0s hardest)
function sliderValueToSeconds(val) {
  return Number((MAX_TURN_SECONDS + MIN_TURN_SECONDS - Number(val)).toFixed(1));
}

function secondsToSliderValue(seconds) {
  return Number((MAX_TURN_SECONDS + MIN_TURN_SECONDS - Number(seconds)).toFixed(1));
}

function handleClockSliderUpdate() {
  const secs = sliderValueToSeconds(clockSlider.value);
  game.setTurnSeconds(secs);
  persistUrlSettings();
}

clockSlider.addEventListener('input', handleClockSliderUpdate);
clockSlider.addEventListener('change', handleClockSliderUpdate);

// Opponent glyph mode selector buttons
for (const btn of document.querySelectorAll('[data-glyph-mode]')) {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.glyphMode;
    game.setGlyphMode(mode);
    for (const b of document.querySelectorAll('[data-glyph-mode]')) {
      b.classList.toggle('active', b.dataset.glyphMode === mode);
    }
    persistUrlSettings();
  });
}

// Overlay management
function syncOverlay(state = game) {
  const { phase } = state;
  modeEl.textContent = state.gridConfig.label;
  pillGrid.textContent = state.gridConfig.label.toUpperCase();
  pillSpeed.textContent = state.clockConfig.label.toUpperCase();
  pillGlyph.textContent = state.glyphConfig.pillLabel;
  const targetSliderVal = String(secondsToSliderValue(state.turnSeconds));
  if (clockSlider.value !== targetSliderVal) {
    clockSlider.value = targetSliderVal;
  }
  clockSlider.setAttribute('aria-valuetext', `${state.turnSeconds.toFixed(1)}s`);
  clockReadout.textContent = state.clockConfig.label;
  for (const b of document.querySelectorAll('[data-grid]')) {
    b.classList.toggle('active', Number(b.dataset.grid) === state.gridSize);
  }
  for (const b of document.querySelectorAll('[data-glyph-mode]')) {
    b.classList.toggle('active', b.dataset.glyphMode === state.glyphMode);
  }

  if (phase === 'playing') {
    overlay.hidden = true;
    pauseBtn.textContent = 'Pause';
    return;
  }

  overlay.hidden = false;
  if (phase === 'title') {
    overlayTitle.textContent = 'Tic-Tac-Mole';
    overlaySubtitle.textContent =
      'Defend parallel Tic-Tac-Toe boards against a perfect minimax AI. Your opening X is random & automatic — whack the highlighted board before the clock expires or an auto-move fires!';
    overlayConfig.hidden = false;
    overlayMeta.textContent = 'Click cell or press 1–9 / QWE·ASD·ZXC  •  Pause: P';
    primaryBtn.textContent = 'Start Match';
    primaryBtn.hidden = false;
  } else if (phase === 'paused') {
    overlayTitle.textContent = 'Paused';
    overlaySubtitle.textContent = `Score ${state.score.toLocaleString()} · Held ${state.boardsHeld}/${state.gridSize} · Accuracy ${state.accuracyPct}%`;
    overlayConfig.hidden = true;
    overlayMeta.textContent = 'Press P or click Resume to continue.';
    primaryBtn.textContent = 'Resume';
    primaryBtn.hidden = false;
    pauseBtn.textContent = 'Resume';
  } else if (phase === 'matchOver') {
    const heldTotal = state.boardsHeld + state.boardsWon;
    const perfect = state.boardsLost === 0 && heldTotal === state.gridSize;
    overlayTitle.textContent = perfect ? 'Perfect Hold!' : 'Match Complete';
    overlaySubtitle.textContent = `Held ${heldTotal}/${state.gridSize} boards · Breached ${state.boardsLost} · Score ${state.score.toLocaleString()}`;
    overlayConfig.hidden = false;
    overlayMeta.textContent = `Accuracy ${state.accuracyPct}% · Best Streak ${state.bestStreak}× · Avg Reaction ${state.avgReactionMs}ms · Timeouts ${state.timeouts}`;
    primaryBtn.textContent = 'Play Again';
    primaryBtn.hidden = false;
  }
}

primaryBtn.addEventListener('click', () => {
  audio.unlockAndStartMusic();
  if (game.phase === 'paused') {
    game.togglePause();
  } else {
    game.startMatch();
  }
});

pauseBtn.addEventListener('click', () => {
  if (game.phase === 'playing' || game.phase === 'paused') {
    game.togglePause();
  }
});

muteBtn.addEventListener('click', async () => {
  const muted = audio.toggleMute();
  if (!muted && !audio.unlocked) {
    await audio.unlockAndStartMusic();
  }
});

audioDrawerBtn.addEventListener('click', async () => {
  const nextHidden = !audioDrawer.hidden;
  audioDrawer.hidden = nextHidden;
  audioDrawerBtn.setAttribute('aria-expanded', String(!nextHidden));
  if (!nextHidden && !audio.unlocked) {
    await audio.unlockAndStartMusic();
  }
});

// Pointer input on Canvas
function canvasPointFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    wx: ((e.clientX - rect.left) / rect.width) * WORLD_SIZE,
    wy: ((e.clientY - rect.top) / rect.height) * WORLD_SIZE,
  };
}

canvas.addEventListener('pointermove', (e) => {
  const { wx, wy } = canvasPointFromEvent(e);
  const hit = game.hitTest(wx, wy);
  game.hoverBoardIndex = hit.boardIndex;
  game.hoverCellIndex = hit.cellIndex;
});

canvas.addEventListener('pointerleave', () => {
  game.hoverBoardIndex = -1;
  game.hoverCellIndex = -1;
});

canvas.addEventListener('pointerdown', (e) => {
  if (!audio.unlocked) {
    audio.unlockAndStartMusic();
  }
  if (game.phase !== 'playing') return;
  const { wx, wy } = canvasPointFromEvent(e);
  const hit = game.hitTest(wx, wy);
  if (hit.boardIndex >= 0 && hit.cellIndex >= 0) {
    game.handlePlayerMove(hit.boardIndex, hit.cellIndex);
  }
});

// Keyboard shortcuts: 1-9 or QWE / ASD / ZXC for active board cells
const KEY_TO_CELL = {
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  '5': 4,
  '6': 5,
  '7': 6,
  '8': 7,
  '9': 8,
  q: 0,
  w: 1,
  e: 2,
  a: 3,
  s: 4,
  d: 5,
  z: 6,
  x: 7,
  c: 8,
};

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const k = e.key.toLowerCase();

  if (k === 'p' || k === 'escape') {
    if (game.phase === 'playing' || game.phase === 'paused') {
      game.togglePause();
    }
    return;
  }

  if ((k === 'enter' || k === ' ') && (game.phase === 'title' || game.phase === 'matchOver')) {
    e.preventDefault();
    audio.unlockAndStartMusic();
    game.startMatch();
    return;
  }

  if (k in KEY_TO_CELL && game.phase === 'playing') {
    e.preventDefault();
    if (!audio.unlocked) audio.unlockAndStartMusic();
    game.handleActiveCellKey(KEY_TO_CELL[k]);
  }
});

// HUD sync (~15Hz)
let hudAccum = 0;
function syncHud(dt) {
  hudAccum += dt;
  if (hudAccum < 0.065) return;
  hudAccum = 0;

  scoreEl.textContent = game.score.toLocaleString();
  highEl.textContent = game.highScore.toLocaleString();
  streakEl.textContent = game.streak > 1 ? `${game.streak}×` : '—';
  streakEl.classList.toggle('hot', game.streak >= 4);
  heldEl.textContent = `${game.boardsHeld + game.boardsWon}/${game.gridSize}`;

  if (game.phase === 'playing' && game.activeBoardIndex >= 0) {
    clockEl.textContent = `${(Math.max(0, game.turnRemainingMs) / 1000).toFixed(2)}s`;
    clockEl.classList.toggle('urgent', game.urgency > 0.65);
  } else {
    clockEl.textContent = '—';
    clockEl.classList.remove('urgent');
  }

  pillSpectrum.textContent = colorGraph.getStatusLabel();
}

// Initial overlay & main loop
syncOverlay(game);
const loop = new GameLoop(
  (dt) => {
    game.update(dt);
    syncHud(dt);
  },
  () => {
    renderer.render(game);
  }
);
loop.start();

// Expose clean debug / test handle
window.__ticTacMole = {
  game,
  colorGraph,
  themeSync,
  audio,
  urlSettings,
  renderer,
};
