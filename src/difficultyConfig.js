import { describeDifficulty, interpolateDifficulty } from './difficultySync.js';

/**
 * Tic-Tac-Mole 11-level difficulty calibration table.
 *
 * Anchored at `grade-10` (Grade 10 / Normal), which preserves the exact original
 * default gameplay balance:
 *   - 9 parallel 3x3 boards (`gridSize: 9`, `boardDim: 3`)
 *   - 3.0s speed-chess turn clock (`turnSeconds: 3.0`, `clockMinRatio: 0.62`)
 *   - 0% AI mistake rate (`aiMistakeProb: 0`, Perfect Minimax AI)
 *   - Classic mode AI: `'normal'`
 *   - Classic opponent glyphs (`'classic'`), Color Switcharoo off (`false`)
 *   - Standard mole pacing (`moleDelayScale: 1.0`)
 *
 * Lower grades (`grade-3`..`grade-9`) scale down board count, widen the turn clock,
 * soften late-match clock compression, slow mole cadence, and introduce AI openings
 * so younger players can learn forks/blocks and score wins without frustration.
 * Challenge tiers (`hard`, `very-hard`, `insane`) tighten the clock, scale up to 16
 * parallel boards, activate random opponent glyphs, and enable Color Switcharoo at Insane.
 */

const TIER_PRESETS = Object.freeze({
  'grade-3': Object.freeze({
    gridSize: 4,
    boardDim: 3,
    turnSeconds: 9.0,
    aiMistakeProb: 0.35,
    classicDifficulty: 'easy',
    glyphMode: 'classic',
    colorSwitcharoo: false,
  }),
  'grade-4': Object.freeze({
    gridSize: 4,
    boardDim: 3,
    turnSeconds: 8.0,
    aiMistakeProb: 0.3,
    classicDifficulty: 'easy',
    glyphMode: 'classic',
    colorSwitcharoo: false,
  }),
  'grade-5': Object.freeze({
    gridSize: 4,
    boardDim: 3,
    turnSeconds: 7.0,
    aiMistakeProb: 0.25,
    classicDifficulty: 'easy',
    glyphMode: 'classic',
    colorSwitcharoo: false,
  }),
  'grade-6': Object.freeze({
    gridSize: 4,
    boardDim: 3,
    turnSeconds: 6.0,
    aiMistakeProb: 0.2,
    classicDifficulty: 'easy',
    glyphMode: 'classic',
    colorSwitcharoo: false,
  }),
  'grade-7': Object.freeze({
    gridSize: 9,
    boardDim: 3,
    turnSeconds: 5.0,
    aiMistakeProb: 0.15,
    classicDifficulty: 'normal',
    glyphMode: 'classic',
    colorSwitcharoo: false,
  }),
  'grade-8': Object.freeze({
    gridSize: 9,
    boardDim: 3,
    turnSeconds: 4.2,
    aiMistakeProb: 0.1,
    classicDifficulty: 'normal',
    glyphMode: 'classic',
    colorSwitcharoo: false,
  }),
  'grade-9': Object.freeze({
    gridSize: 9,
    boardDim: 3,
    turnSeconds: 3.6,
    aiMistakeProb: 0.05,
    classicDifficulty: 'normal',
    glyphMode: 'classic',
    colorSwitcharoo: false,
  }),
  'grade-10': Object.freeze({
    gridSize: 9,
    boardDim: 3,
    turnSeconds: 3.0,
    aiMistakeProb: 0,
    classicDifficulty: 'normal',
    glyphMode: 'classic',
    colorSwitcharoo: false,
  }),
  hard: Object.freeze({
    gridSize: 9,
    boardDim: 3,
    turnSeconds: 2.4,
    aiMistakeProb: 0,
    classicDifficulty: 'unbeatable',
    glyphMode: 'random',
    colorSwitcharoo: false,
  }),
  'very-hard': Object.freeze({
    gridSize: 16,
    boardDim: 3,
    turnSeconds: 1.8,
    aiMistakeProb: 0,
    classicDifficulty: 'unbeatable',
    glyphMode: 'random',
    colorSwitcharoo: false,
  }),
  insane: Object.freeze({
    gridSize: 16,
    boardDim: 3,
    turnSeconds: 1.3,
    aiMistakeProb: 0,
    classicDifficulty: 'unbeatable',
    glyphMode: 'random',
    colorSwitcharoo: true,
  }),
});

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Return the full calibrated parameter bundle for any canonical difficulty ID or alias.
 * @param {string | number | object} [levelOrId='grade-10']
 */
export function getDifficultyConfig(levelOrId = 'grade-10') {
  const info = describeDifficulty(levelOrId);
  const preset = TIER_PRESETS[info.id] || TIER_PRESETS['grade-10'];
  const moleDelayScale = round2(interpolateDifficulty(1.6, 1.0, 0.65, info.id));
  const clockMinRatio = round2(interpolateDifficulty(0.82, 0.62, 0.52, info.id));

  return Object.freeze({
    id: info.id,
    label: info.label,
    shortLabel: info.shortLabel,
    rank: info.rank,
    ...preset,
    moleDelayScale,
    clockMinRatio,
  });
}
