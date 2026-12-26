import { themes } from '../themes.js';
import { ChromaticGraph } from './color/chromaticGraph.js';
import { createThemeSync } from './color/themeSync.js';
import { AudioManager } from './audio/audioManager.js';
import { GameLoop } from './engine/loop.js';
import { GameRenderer } from './render/renderer.js?v=2';
import { createUrlSettings, parsers } from './urlSettings.js';
import { createDifficultySync, normalizeDifficulty, DEFAULT_DIFFICULTY } from './difficultySync.js';
import { getDifficultyConfig } from './difficultyConfig.js';
import { initMultiplayer } from './multiplayer.js';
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
const hudDifficulty = document.getElementById('hud-difficulty');
const classicBadge = document.getElementById('hud-classic-badge');
const scoreEl = document.getElementById('hud-score');
const highEl = document.getElementById('hud-high');
const streakEl = document.getElementById('hud-streak');
const heldEl = document.getElementById('hud-held');
const clockEl = document.getElementById('hud-clock');
const pillGrid = document.getElementById('pill-grid');
const pillSpeed = document.getElementById('pill-speed');
const pillGlyph = document.getElementById('pill-glyph');
const pillAi = document.getElementById('pill-ai');
const pillSpectrum = document.getElementById('pill-spectrum');
const clockSlider = document.getElementById('clock-slider');
const clockReadout = document.getElementById('clock-readout');
const mistakeSlider = document.getElementById('mistake-slider');
const mistakeReadout = document.getElementById('mistake-readout');

// Overlays & controls
const overlay = document.getElementById('game-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySubtitle = document.getElementById('overlay-subtitle');
const overlayConfig = document.getElementById('overlay-config');
const difficultySelect = document.getElementById('difficulty-select');
const overlayMeta = document.getElementById('overlay-meta');
const modeHint = document.getElementById('mode-hint');
const configFfaOptions = document.getElementById('config-ffa-options');
const configFfaTimer = document.getElementById('config-ffa-timer');
const configSignatureGrid = document.getElementById('config-signature-grid');
const configClassicDiff = document.getElementById('config-classic-diff');
const configClassicTimer = document.getElementById('config-classic-timer');
const configClock = document.getElementById('config-clock');
const configAiMistake = document.getElementById('config-ai-mistake');
const configRandomInit = document.getElementById('config-random-init');
const primaryBtn = document.getElementById('btn-primary');
const menuBtn = document.getElementById('btn-menu');
const pauseBtn = document.getElementById('btn-pause');
const muteBtn = document.getElementById('btn-mute');
const audioDrawerBtn = document.getElementById('btn-audio-drawer');
const audioDrawer = document.getElementById('audio-drawer');
const themeDropdown = document.getElementById('theme-dropdown');
const themeMenu = document.getElementById('theme-list');
const lockThemeToggle = document.getElementById('toggle-lock-theme');
const helpBtn = document.getElementById('btn-help');
const helpModal = document.getElementById('help-modal');
const helpCloseBtn = document.getElementById('btn-help-close');
const helpOkBtn = document.getElementById('btn-help-ok');
const mpRivalStrip = document.getElementById('mp-rival-strip');
const mpHazardBanner = document.getElementById('mp-hazard-banner');
const mpLobbyPanel = document.getElementById('mp-lobby-panel');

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
let mpController = null;
const game = new GameState({
  colorGraph,
  audio,
  onStateChange: syncOverlay,
  onEvent: (type, detail) => {
    if (mpController) mpController.handleGameEvent(type, detail);
  },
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
    difficulty: {
      default: DEFAULT_DIFFICULTY,
      parse: (raw) => normalizeDifficulty(raw),
      serialize: (v) => (v === DEFAULT_DIFFICULTY ? null : v),
    },
    classic: {
      default: false,
      parse: parsers.bool,
      serialize: (v) => (v ? '1' : null),
    },
    mode: {
      default: 'signature',
      parse: parsers.enumOf(['signature', 'ffa', 'classic'], 'signature'),
    },
    ffaOp: {
      default: 'ai',
      parse: parsers.enumOf(['ai', '2p'], 'ai'),
    },
    turnLock: {
      default: true,
      parse: (raw) => raw !== '0' && raw !== 'false',
      serialize: (v) => (v ? null : '0'),
    },
    ffaTimed: {
      default: false,
      parse: parsers.bool,
      serialize: (v) => (v ? '1' : null),
    },
    diff: {
      default: 'normal',
      parse: parsers.enumOf(['easy', 'normal', 'unbeatable'], 'normal'),
    },
    timed: {
      default: false,
      parse: parsers.bool,
      serialize: (v) => (v ? '1' : null),
    },
    grid: {
      default: 9,
      parse: (raw) => {
        const n = Number.parseInt(raw, 10);
        return n === 4 || n === 9 || n === 16 ? n : 9;
      },
      serialize: (v) => String(v),
    },
    dim: {
      default: 3,
      parse: (raw) => {
        const n = Number.parseInt(raw, 10);
        return n === 3 || n === 4 || n === 5 ? n : 3;
      },
      serialize: (v) => String(v),
    },
    geo: {
      default: 'square',
      parse: parsers.enumOf(['square', 'hex'], 'square'),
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
    mistake: {
      default: 0,
      parse: (raw) => {
        const n = Number.parseFloat(raw);
        if (!Number.isFinite(n)) return 0;
        const normalized = n > 1 ? n / 100 : n;
        return Math.max(0, Math.min(0.5, Math.round(normalized * 20) / 20));
      },
      serialize: (v) => (Number(v) > 0 ? Number(v).toFixed(2) : null),
      equals: (a, b) => Math.abs(Number(a) - Number(b)) < 0.005,
    },
    init: {
      default: true,
      parse: (raw) => raw !== '0' && raw !== 'false',
      serialize: (v) => (v ? null : '0'),
    },
    switcharoo: {
      default: false,
      parse: parsers.bool,
      serialize: (v) => (v ? '1' : null),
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

function readUrlWithAliases() {
  const cfg = urlSettings.read();
  const rawParams = new URLSearchParams(window.location.search);
  if (cfg.classic || rawParams.get('mode') === 'classic') {
    cfg.classic = true;
    cfg.mode = 'classic';
  }
  if (!rawParams.has('geo') && parsers.bool(rawParams.get('hex'))) {
    cfg.geo = 'hex';
  }
  return cfg;
}

function persistUrlSettings() {
  const diffId = difficultySync ? difficultySync.get() : DEFAULT_DIFFICULTY;
  const preset = getDifficultyConfig(diffId);
  urlSettings.write({
    difficulty: diffId,
    classic: game.classicMode,
    mode: game.isFreeForAll ? 'ffa' : 'signature',
    ffaOp: game.isFreeForAll ? game.ffaOpponent : 'ai',
    turnLock: game.isFreeForAll ? game.boardTurnLock : true,
    ffaTimed: game.isFreeForAll ? game.ffaTimed : false,
    diff:
      game.classicMode && game.classicDifficulty !== preset.classicDifficulty
        ? game.classicDifficulty
        : 'normal',
    timed: game.classicMode ? game.classicTimed : false,
    grid: game.signatureGridSize !== preset.gridSize ? game.signatureGridSize : 9,
    dim: game.boardDim !== preset.boardDim ? game.boardDim : 3,
    geo: game.boardGeometry,
    clock:
      Math.abs(game.turnSeconds - preset.turnSeconds) >= 0.05
        ? game.turnSeconds
        : DEFAULT_TURN_SECONDS,
    mistake:
      !game.classicMode &&
      !game.isTwoPlayer &&
      Math.abs(game.aiMistakeProb - preset.aiMistakeProb) >= 0.005
        ? game.aiMistakeProb
        : 0,
    init: !game.classicMode ? game.randomInit : true,
    switcharoo: game.colorSwitcharoo !== preset.colorSwitcharoo ? game.colorSwitcharoo : false,
    glyphs: game.glyphMode !== preset.glyphMode ? game.glyphMode : 'classic',
    lockTheme: Boolean(lockThemeToggle.checked),
  });
}

function applyDifficultyPreset(info, source) {
  const cfg = getDifficultyConfig(info.id);
  const liveOnly =
    (source === 'bar' || source === 'storage') &&
    (game.phase === 'playing' || game.phase === 'paused');
  game.applyDifficultyConfig(cfg, { liveOnly });
  if (difficultySelect && difficultySelect.value !== info.id) {
    difficultySelect.value = info.id;
  }
  if (hudDifficulty) {
    hudDifficulty.textContent = info.shortLabel;
    hudDifficulty.title = info.label;
  }
  if (source === 'bar' || source === 'game') {
    persistUrlSettings();
  }
  renderer.render(game);
}

const difficultySync = createDifficultySync({
  onApply(info, { source }) {
    applyDifficultyPreset(info, source);
  },
});

if (difficultySelect) {
  difficultySync.populateSelect(difficultySelect);
  difficultySelect.addEventListener('change', () => {
    difficultySync.set(difficultySelect.value);
  });
}

function applyUrlSettings(cfg, { fromNavigation = false } = {}) {
  const rawParams = new URLSearchParams(window.location.search);
  if (fromNavigation && rawParams.has('difficulty')) {
    const nextDiff = normalizeDifficulty(rawParams.get('difficulty'));
    if (nextDiff !== difficultySync.get()) {
      applyDifficultyPreset(getDifficultyConfig(nextDiff), 'url');
    }
  }
  if (rawParams.has('grid')) game.setGridSize(cfg.grid);
  if (rawParams.has('dim')) game.setBoardDim(cfg.dim);
  game.setBoardGeometry(cfg.geo);
  if (rawParams.has('diff')) game.setClassicDifficulty(cfg.diff);
  game.setClassicTimed(cfg.timed);
  game.setFfaOpponent(cfg.ffaOp);
  game.setBoardTurnLock(cfg.turnLock);
  game.setFfaTimed(cfg.ffaTimed);
  game.setRandomInit(cfg.init);
  if (rawParams.has('switcharoo')) game.setColorSwitcharoo(cfg.switcharoo);
  if (rawParams.has('mistake')) game.setAiMistakeProb(cfg.mistake);
  game.setGameMode(cfg.classic ? 'classic' : cfg.mode);
  if (rawParams.has('clock')) game.setTurnSeconds(cfg.clock);
  if (rawParams.has('glyphs')) game.setGlyphMode(cfg.glyphs);
  colorGraph.setLocked(cfg.lockTheme);
  lockThemeToggle.checked = Boolean(cfg.lockTheme);
  pillSpectrum.textContent = colorGraph.getStatusLabel();
}

applyUrlSettings(readUrlWithAliases());
urlSettings.onNavigate(() => applyUrlSettings(readUrlWithAliases(), { fromNavigation: true }));

lockThemeToggle.addEventListener('change', (e) => {
  colorGraph.setLocked(e.target.checked);
  persistUrlSettings();
});

// Game Mode selector buttons (Signature / Free-for-All / Classic)
for (const btn of document.querySelectorAll('[data-mode]')) {
  btn.addEventListener('click', () => {
    game.setGameMode(btn.dataset.mode);
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-ffa-opponent]')) {
  btn.addEventListener('click', () => {
    game.setFfaOpponent(btn.dataset.ffaOpponent);
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-turn-lock]')) {
  btn.addEventListener('click', () => {
    game.setBoardTurnLock(btn.dataset.turnLock === 'true');
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-ffa-timed]')) {
  btn.addEventListener('click', () => {
    game.setFfaTimed(btn.dataset.ffaTimed === 'true');
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-board-dim]')) {
  btn.addEventListener('click', () => {
    game.setBoardDim(Number(btn.dataset.boardDim));
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-board-geo]')) {
  btn.addEventListener('click', () => {
    game.setBoardGeometry(btn.dataset.boardGeo);
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-classic-diff]')) {
  btn.addEventListener('click', () => {
    game.setClassicDifficulty(btn.dataset.classicDiff);
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-classic-timed]')) {
  btn.addEventListener('click', () => {
    game.setClassicTimed(btn.dataset.classicTimed === 'true');
    persistUrlSettings();
  });
}

// Grid size & speed selector buttons
for (const btn of document.querySelectorAll('[data-grid]')) {
  btn.addEventListener('click', () => {
    const size = Number(btn.dataset.grid);
    game.setGridSize(size);
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-random-init]')) {
  btn.addEventListener('click', () => {
    game.setRandomInit(btn.dataset.randomInit === 'true');
    persistUrlSettings();
  });
}

for (const btn of document.querySelectorAll('[data-switcharoo]')) {
  btn.addEventListener('click', () => {
    game.setColorSwitcharoo(btn.dataset.switcharoo === 'true');
    persistUrlSettings();
  });
}

// AI mistake probability slider (0% to 50%)
function handleMistakeSliderUpdate() {
  const pct = Number(mistakeSlider.value);
  game.setAiMistakeProb(pct / 100);
  persistUrlSettings();
}
mistakeSlider.addEventListener('input', handleMistakeSliderUpdate);
mistakeSlider.addEventListener('change', handleMistakeSliderUpdate);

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
  if (state.classicMode) {
    classicBadge.hidden = false;
    classicBadge.textContent = 'CLASSIC';
  } else if (state.isFreeForAll) {
    classicBadge.hidden = false;
    classicBadge.textContent = state.isTwoPlayer ? 'FFA · 2P' : 'FREE-FOR-ALL';
  } else {
    classicBadge.hidden = true;
  }

  pillGrid.textContent = state.gridConfig.label.toUpperCase();
  pillSpeed.textContent = state.isTimed
    ? state.clockConfig.label.toUpperCase()
    : 'RELAXED · NO CLOCK';
  pillGlyph.textContent = state.colorSwitcharoo
    ? `${state.glyphConfig.pillLabel} · SWITCHAROO`
    : state.glyphConfig.pillLabel;

  const mistakePct = Math.round(state.aiMistakeProb * 100);
  if (state.isTwoPlayer) {
    pillAi.textContent =
      state.phase === 'playing'
        ? state.currentTurn === 1
          ? 'P1 (X) TURN'
          : 'P2 (O) TURN'
        : '2P FREE-FOR-ALL';
  } else if (state.classicMode) {
    pillAi.textContent = state.classicDifficultyConfig.pillLabel;
  } else if (mistakePct > 0) {
    pillAi.textContent = `AI MISTAKE ${mistakePct}%`;
  } else {
    pillAi.textContent = state.boardDim === 3 ? 'PERFECT MINIMAX AI' : 'STRATEGIC AI';
  }

  const targetSliderVal = String(secondsToSliderValue(state.turnSeconds));
  if (clockSlider.value !== targetSliderVal) {
    clockSlider.value = targetSliderVal;
  }
  clockSlider.setAttribute('aria-valuetext', `${state.turnSeconds.toFixed(1)}s`);
  clockReadout.textContent = state.clockConfig.label;

  const targetMistakeVal = String(mistakePct);
  if (mistakeSlider.value !== targetMistakeVal) {
    mistakeSlider.value = targetMistakeVal;
  }
  mistakeSlider.setAttribute('aria-valuetext', `${mistakePct}%`);
  mistakeReadout.textContent = mistakePct > 0 ? `${mistakePct}% · Win Burden` : '0% · Perfect';

  configFfaOptions.hidden = !state.isFreeForAll;
  configFfaTimer.hidden = !state.isFreeForAll;
  configSignatureGrid.hidden = state.classicMode;
  configClassicDiff.hidden = !state.classicMode;
  configClassicTimer.hidden = !state.classicMode;
  configClock.hidden = !state.isTimed;
  configAiMistake.hidden = state.classicMode || state.isTwoPlayer;
  configRandomInit.hidden = state.classicMode;

  const geoLabel = state.isHex ? 'hex ' : '';
  if (state.classicMode) {
    modeHint.textContent = `Single ${geoLabel}${state.boardDim}×${state.boardDim} board · Classic Tic-Tac-Toe vs AI`;
  } else if (state.isFreeForAll) {
    const lockNote = state.boardTurnLock ? 'per-board turns locked' : 'any board any turn';
    modeHint.textContent = `${state.isTwoPlayer ? '2 Players' : 'vs AI'} · pick any eligible ${geoLabel}board & cell (${lockNote})`;
  } else {
    modeHint.textContent = `4–16 parallel timed ${geoLabel}${state.boardDim}×${state.boardDim} boards vs AI`;
  }

  for (const b of document.querySelectorAll('[data-mode]')) {
    b.classList.toggle('active', b.dataset.mode === state.gameMode);
  }
  for (const b of document.querySelectorAll('[data-ffa-opponent]')) {
    b.classList.toggle('active', b.dataset.ffaOpponent === state.ffaOpponent);
  }
  for (const b of document.querySelectorAll('[data-turn-lock]')) {
    b.classList.toggle('active', (b.dataset.turnLock === 'true') === state.boardTurnLock);
  }
  for (const b of document.querySelectorAll('[data-ffa-timed]')) {
    b.classList.toggle('active', (b.dataset.ffaTimed === 'true') === state.ffaTimed);
  }
  for (const b of document.querySelectorAll('[data-board-dim]')) {
    b.classList.toggle('active', Number(b.dataset.boardDim) === state.boardDim);
  }
  for (const b of document.querySelectorAll('[data-board-geo]')) {
    b.classList.toggle('active', b.dataset.boardGeo === state.boardGeometry);
  }
  for (const b of document.querySelectorAll('[data-classic-diff]')) {
    b.classList.toggle('active', b.dataset.classicDiff === state.classicDifficulty);
  }
  for (const b of document.querySelectorAll('[data-classic-timed]')) {
    b.classList.toggle('active', (b.dataset.classicTimed === 'true') === state.classicTimed);
  }
  for (const b of document.querySelectorAll('[data-grid]')) {
    b.classList.toggle('active', Number(b.dataset.grid) === state.signatureGridSize);
  }
  for (const b of document.querySelectorAll('[data-random-init]')) {
    b.classList.toggle('active', (b.dataset.randomInit === 'true') === state.randomInit);
  }
  for (const b of document.querySelectorAll('[data-switcharoo]')) {
    b.classList.toggle('active', (b.dataset.switcharoo === 'true') === state.colorSwitcharoo);
  }
  for (const b of document.querySelectorAll('[data-glyph-mode]')) {
    b.classList.toggle('active', b.dataset.glyphMode === state.glyphMode);
  }

  const mpActive = Boolean(mpController && mpController.isActive());
  pauseBtn.disabled = mpActive && state.phase === 'playing';

  if (phase === 'playing') {
    overlay.hidden = true;
    pauseBtn.textContent = 'Pause';
    return;
  }

  overlay.hidden = false;

  if (mpActive) {
    const rs = mpController.getRoomState();
    overlayConfig.hidden = true;
    menuBtn.hidden = true;
    mpController.renderLobbyPanel(mpLobbyPanel);

    if (rs.roomPhase === 'countdown') {
      overlayTitle.textContent = `Starting in ${rs.countdownSec}…`;
      overlaySubtitle.textContent =
        rs.mode === 'seeded-race'
          ? 'Seeded Sprint · Identical boards, pure speed!'
          : 'Parallel Attack · Chain streaks to pressure rivals!';
      overlayMeta.textContent = 'Get ready! Hands on 1–9 or QWE·ASD·ZXC.';
      primaryBtn.hidden = true;
    } else if (rs.roomPhase === 'matchOver' || phase === 'matchOver') {
      const myUid = window.CognotikMultiplayer?.getState?.().myUid;
      const rankIdx = rs.standings.findIndex((p) => p.uid === myUid);
      const rankNum = rankIdx >= 0 ? rankIdx + 1 : 0;
      const allDone = rs.standings.every((p) => p.done || p.result || !p.connected);
      overlayTitle.textContent =
        rankNum === 1 && allDone
          ? '1st Place!'
          : rankNum > 0
            ? `Finished #${rankNum}`
            : 'Match Complete';
      overlaySubtitle.textContent = `Held ${state.boardsHeld + state.boardsWon}/${state.gridSize} boards · Breached ${state.boardsLost} · Score ${state.score.toLocaleString()}`;
      overlayMeta.textContent = `Accuracy ${state.accuracyPct}% · Best Streak ${state.bestStreak}× · Avg Reaction ${state.avgReactionMs}ms`;
      primaryBtn.textContent = 'Rematch';
      primaryBtn.hidden = !rs.isHost;
    } else {
      overlayTitle.textContent =
        rs.mode === 'seeded-race' ? 'Seeded Sprint Lobby' : 'Parallel Attack Lobby';
      overlaySubtitle.textContent = rs.isHost
        ? 'Share the QR code or invite link below, then start when everyone is ready.'
        : 'Connected! Waiting for the host to start the match…';
      overlayMeta.textContent = 'Shared seed · Pause is disabled during live multiplayer rounds';
      primaryBtn.textContent = 'Start Match';
      primaryBtn.hidden = !rs.isHost;
    }
    return;
  }

  if (mpLobbyPanel) {
    mpLobbyPanel.hidden = true;
    mpLobbyPanel.innerHTML = '';
  }

  if (phase === 'title') {
    overlayTitle.textContent = 'Tic-Tac-Mole';
    const hexTag = state.isHex ? 'hex ' : '';
    if (state.classicMode) {
      overlaySubtitle.textContent = `Play single-board ${hexTag}${state.boardDim}×${state.boardDim} Tic-Tac-Toe against Easy, Normal, or Unbeatable AI — relaxed or timed.`;
    } else if (state.isFreeForAll) {
      overlaySubtitle.textContent = state.isTwoPlayer
        ? `Local 2-Player Free-for-All: alternate turns placing pieces on any eligible ${hexTag}board and cell!`
        : `Free-for-All vs AI: choose any eligible ${hexTag}board and cell each turn — outmaneuver the AI across all boards!`;
    } else {
      overlaySubtitle.textContent = state.isHex
        ? 'Defend parallel hexagonal Tic-Tac-Toe boards along all 3 hex axes before the clock expires!'
        : 'Defend parallel Tic-Tac-Toe boards against the AI before the clock expires — or an auto-move fires!';
    }
    overlayConfig.hidden = false;
    overlayMeta.textContent = 'Click cell or press 1–9 / QWE·ASD·ZXC  •  Pause: Esc/P  •  Help: ?';
    primaryBtn.textContent = 'Start Match';
    primaryBtn.hidden = false;
    menuBtn.hidden = true;
  } else if (phase === 'paused') {
    overlayTitle.textContent = 'Paused';
    overlaySubtitle.textContent = state.isTwoPlayer
      ? `P1 (X) ${state.boardsWon} · P2 (O) ${state.boardsLost} · Draws ${state.boardsHeld}`
      : `Score ${state.score.toLocaleString()} · Held ${state.boardsHeld + state.boardsWon}/${state.gridSize} · Accuracy ${state.accuracyPct}%`;
    overlayConfig.hidden = true;
    overlayMeta.textContent = 'Press Esc, P, or click Resume to continue.';
    primaryBtn.textContent = 'Resume';
    primaryBtn.hidden = false;
    menuBtn.hidden = false;
    pauseBtn.textContent = 'Resume';
  } else if (phase === 'matchOver') {
    const heldTotal = state.boardsHeld + state.boardsWon;
    const perfect =
      !state.isTwoPlayer &&
      state.boardsLost === 0 &&
      state.missedWins === 0 &&
      heldTotal === state.gridSize;
    if (state.isTwoPlayer) {
      overlayTitle.textContent =
        state.boardsWon > state.boardsLost
          ? 'Player 1 (X) Wins!'
          : state.boardsLost > state.boardsWon
            ? 'Player 2 (O) Wins!'
            : 'Match Tied!';
      overlaySubtitle.textContent = `P1 (X): ${state.boardsWon} · P2 (O): ${state.boardsLost} · Draws: ${state.boardsHeld}`;
    } else if (state.classicMode) {
      overlayTitle.textContent =
        state.boardsWon > 0 ? 'You Win!' : state.boardsHeld > 0 ? 'Draw!' : 'AI Wins';
      const hexTag = state.isHex ? 'Hex ' : '';
      overlaySubtitle.textContent = `Classic ${hexTag}${state.boardDim}×${state.boardDim} (${state.classicDifficultyConfig.label} AI) · Score ${state.score.toLocaleString()}`;
    } else {
      overlayTitle.textContent = perfect ? 'Perfect Hold!' : 'Match Complete';
      const missedNote = state.missedWins > 0 ? ` · Missed Wins ${state.missedWins}` : '';
      overlaySubtitle.textContent = `Held ${heldTotal}/${state.gridSize} boards · Breached ${state.boardsLost}${missedNote} · Score ${state.score.toLocaleString()}`;
    }
    overlayConfig.hidden = false;
    overlayMeta.textContent = state.isTwoPlayer
      ? `Moves ${state.movesPlayed} · Time ${state.elapsedTime.toFixed(1)}s`
      : state.isTimed
        ? `Accuracy ${state.accuracyPct}% · Best Streak ${state.bestStreak}× · Avg Reaction ${state.avgReactionMs}ms · Timeouts ${state.timeouts}`
        : `Accuracy ${state.accuracyPct}% · Best Streak ${state.bestStreak}× · Moves ${state.movesPlayed}`;
    primaryBtn.textContent = 'Play Again';
    primaryBtn.hidden = false;
    menuBtn.hidden = true;
  }
}

menuBtn.addEventListener('click', () => {
  game.returnToMenu();
});

// Help & Shortcuts modal
let helpReturnFocusEl = null;
function openHelpModal(triggerEl = null) {
  helpReturnFocusEl = triggerEl || document.activeElement;
  if (game.phase === 'playing' && !game.multiplayerActive) {
    game.togglePause();
  }
  helpModal.hidden = false;
  helpCloseBtn.focus();
}

function closeHelpModal() {
  if (helpModal.hidden) return;
  helpModal.hidden = true;
  if (helpReturnFocusEl && typeof helpReturnFocusEl.focus === 'function') {
    helpReturnFocusEl.focus();
  }
  helpReturnFocusEl = null;
}

helpBtn.addEventListener('click', () => {
  if (helpModal.hidden) openHelpModal(helpBtn);
  else closeHelpModal();
});
helpCloseBtn.addEventListener('click', closeHelpModal);
helpOkBtn.addEventListener('click', closeHelpModal);
helpModal.addEventListener('click', (e) => {
  if (e.target === helpModal) closeHelpModal();
});

primaryBtn.addEventListener('click', () => {
  audio.unlockAndStartMusic();
  if (mpController && mpController.isActive()) {
    const rs = mpController.getRoomState();
    if (rs.isHost && rs.roomPhase === 'lobby') {
      mpController.startMatchAsHost();
    } else if (rs.isHost && (rs.roomPhase === 'matchOver' || game.phase === 'matchOver')) {
      mpController.requestRematch();
    }
    return;
  }
  if (game.phase === 'paused') {
    game.togglePause();
  } else {
    game.startMatch();
  }
});

pauseBtn.addEventListener('click', () => {
  if (game.multiplayerActive) return;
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
  1: 0,
  2: 1,
  3: 2,
  4: 3,
  5: 4,
  6: 5,
  7: 6,
  8: 7,
  9: 8,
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

function isEditableTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

window.addEventListener('keydown', (e) => {
  // Always handle Escape first (closes topmost modal/drawer, blurs inputs, or toggles Pause)
  if (e.key === 'Escape') {
    if (isEditableTarget(e.target)) {
      e.target.blur();
      return;
    }
    if (!helpModal.hidden) {
      e.preventDefault();
      closeHelpModal();
      return;
    }
    if (themeDropdown && themeDropdown.open) {
      e.preventDefault();
      themeDropdown.open = false;
      return;
    }
    if (!audioDrawer.hidden) {
      e.preventDefault();
      audioDrawer.hidden = true;
      audioDrawerBtn.setAttribute('aria-expanded', 'false');
      return;
    }
    if ((game.phase === 'playing' || game.phase === 'paused') && !game.multiplayerActive) {
      e.preventDefault();
      game.togglePause();
    }
    return;
  }

  // Never swallow browser/OS shortcuts (Ctrl/Cmd/Alt) or fire inside form fields
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (isEditableTarget(e.target)) return;

  if (e.key === '?' || e.key === 'F1') {
    e.preventDefault();
    if (helpModal.hidden) openHelpModal();
    else closeHelpModal();
    return;
  }

  if (!helpModal.hidden) return;

  const k = e.key.toLowerCase();

  if (k === 'm') {
    e.preventDefault();
    const muted = audio.toggleMute();
    if (!muted && !audio.unlocked) {
      audio.unlockAndStartMusic();
    }
    return;
  }

  if (k === 'p') {
    if ((game.phase === 'playing' || game.phase === 'paused') && !game.multiplayerActive) {
      e.preventDefault();
      game.togglePause();
    }
    return;
  }

  if ((k === 'enter' || k === ' ') && (game.phase === 'title' || game.phase === 'matchOver')) {
    if (e.target && e.target.tagName === 'BUTTON') return;
    e.preventDefault();
    audio.unlockAndStartMusic();
    if (mpController && mpController.isActive()) {
      const rs = mpController.getRoomState();
      if (rs.isHost && rs.roomPhase === 'lobby') mpController.startMatchAsHost();
      else if (rs.isHost && (rs.roomPhase === 'matchOver' || game.phase === 'matchOver')) {
        mpController.requestRematch();
      }
      return;
    }
    game.startMatch();
    return;
  }

  if (k in KEY_TO_CELL && game.phase === 'playing') {
    e.preventDefault();
    if (!audio.unlocked) audio.unlockAndStartMusic();
    game.handleActiveCellKey(KEY_TO_CELL[k]);
  }
});

// Auto-pause active gameplay when the browser tab becomes hidden (solo only)
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.phase === 'playing' && !game.multiplayerActive) {
    game.togglePause();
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
  heldEl.textContent = game.isTwoPlayer
    ? `${game.boardsWon}-${game.boardsLost}`
    : `${game.boardsHeld + game.boardsWon}/${game.gridSize}`;

  if (game.isTwoPlayer && game.phase === 'playing') {
    pillAi.textContent = game.currentTurn === 1 ? 'P1 (X) TURN' : 'P2 (O) TURN';
  }

  if (game.phase === 'playing' && game.isWaitingForHuman) {
    if (game.isTimed) {
      clockEl.textContent = `${(Math.max(0, game.turnRemainingMs) / 1000).toFixed(2)}s`;
      clockEl.classList.toggle('urgent', game.urgency > 0.65);
    } else {
      clockEl.textContent = 'Relaxed';
      clockEl.classList.remove('urgent');
    }
  } else {
    clockEl.textContent = '—';
    clockEl.classList.remove('urgent');
  }

  pillSpectrum.textContent = colorGraph.getStatusLabel();
}

// Initialize multiplayer adapter (no-op in single-player when no ?room= is active)
mpController = initMultiplayer({
  game,
  audio,
  rivalStripEl: mpRivalStrip,
  hazardBannerEl: mpHazardBanner,
  lobbyPanelEl: mpLobbyPanel,
  syncOverlay,
});

// Initial overlay (or deep-link autostart bypass; ?room= awaits match:start) & main loop
const bootParams = new URLSearchParams(window.location.search);
if (bootParams.get('autostart') === '1' && !bootParams.has('room')) {
  game.startMatch();
} else {
  syncOverlay(game);
  if (!bootParams.has('room')) {
    primaryBtn.focus();
  }
}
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
  difficultySync,
  audio,
  urlSettings,
  renderer,
  mp: mpController,
};

// Standardized read-only playtest observation adapter (visible state only; no cheating)
window.__cognotikPlaytest = Object.freeze({
  version: 1,
  gameId: 'tic-tac-mole',
  getConfig() {
    const diffId = difficultySync.get();
    const cfg = getDifficultyConfig(diffId);
    const params = new URLSearchParams();
    if (diffId && diffId !== DEFAULT_DIFFICULTY) params.set('difficulty', diffId);
    if (game.classicMode) params.set('classic', '1');
    const seed = new URLSearchParams(window.location.search).get('seed');
    if (seed) params.set('seed', seed);
    const qs = params.toString();
    return {
      difficultyId: diffId,
      levelOrMode: game.classicMode
        ? 'classic'
        : game.isFreeForAll
          ? 'ffa'
          : `grid-${game.gridSize}`,
      seed: seed || undefined,
      params: {
        gridSize: cfg.gridSize,
        turnSeconds: cfg.turnSeconds,
        aiMistakeProb: cfg.aiMistakeProb,
        moleDelayScale: cfg.moleDelayScale,
        colorSwitcharoo: cfg.colorSwitcharoo,
      },
      shareUrl: qs ? `../../index.html?${qs}` : '../../index.html',
    };
  },
  getPhase() {
    if (game.phase === 'victory') return 'won';
    if (game.phase === 'defeat' || game.phase === 'gameOver') return 'lost';
    if (game.phase === 'paused') return 'paused';
    if (game.phase === 'title') return 'title';
    return 'playing';
  },
  getMetrics() {
    const totalBoards = Math.max(1, game.gridSize || 9);
    const resolved = (game.boardsWon || 0) + (game.boardsHeld || 0) + (game.boardsLost || 0);
    return {
      score: game.score || 0,
      elapsedMs: Math.round(game.matchElapsedMs ?? game.elapsedMs ?? 0),
      lives: Math.max(0, totalBoards - (game.boardsLost || 0)),
      moves: game.movesPlayed || 0,
      progress: Math.max(0, Math.min(1, resolved / totalBoards)),
      mistakes: (game.blunders || 0) + (game.timeouts || 0) + (game.boardsLost || 0),
      custom: {
        streak: game.streak || 0,
        bestStreak: game.bestStreak || 0,
        boardsWon: game.boardsWon || 0,
        boardsHeld: game.boardsHeld || 0,
        boardsLost: game.boardsLost || 0,
        blunders: game.blunders || 0,
        timeouts: game.timeouts || 0,
      },
    };
  },
  getVisibleState() {
    const rect = canvas.getBoundingClientRect();
    const activeIdx = game.activeBoardIndex;
    let activeBoard = null;
    if (activeIdx >= 0 && game.boards[activeIdx]) {
      const b = game.boards[activeIdx];
      const cellCenters = [];
      for (let i = 0; i < b.cells.length; i += 1) {
        const pt = game.getCellCenter(activeIdx, i);
        cellCenters.push({ x: pt.x / WORLD_SIZE, y: pt.y / WORLD_SIZE });
      }
      activeBoard = {
        index: activeIdx,
        dim: game.boardDim || 3,
        cells: Array.from(b.cells),
        cellCenters,
      };
    }
    return {
      worldSize: WORLD_SIZE,
      canvasRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      gridSize: game.gridSize,
      activeBoardIndex: activeIdx,
      turnRemainingMs: game.turnRemainingMs || 0,
      turnDurationMs: game.turnDurationMs || 3000,
      activeBoard,
    };
  },
});
