import { themes, defaultTheme, applyTheme } from '../../themes.js';
import { themePaths } from '../../theme-paths.js';
import { parseOklchToOklab, lerpOklch, tweakOklab, oklabToCss } from './oklab.js';

/**
 * ChromaticGraph for Tic-Tac-Mole
 *
 * Continuously interpolates between same-polarity ThemeCAD-solved themes in OKLCH
 * space driven by optimal streak momentum, speed-chess timer urgency, board-held
 * surges, and timeout/blunder flashes. Syncs `:root` CSS variables at ~20Hz so the
 * HUD and `<tartlet-player>` breathe in unison with the Canvas arena.
 */

const TOKEN_MAP = {
  canvas: '--color-canvas',
  surface1: '--color-surface-1',
  surface2: '--color-surface-2',
  text: '--color-text',
  textMuted: '--color-text-muted',
  border: '--color-border',
  brand: '--color-brand',
  brandHover: '--color-brand-hover',
  link: '--color-link',
  accent: '--color-accent',
  onAccent: '--color-on-accent',
  playerX: '--color-player-x',
  aiO: '--color-ai-o',
  slot1: '--color-slot-1',
  slot2: '--color-slot-2',
  slot3: '--color-slot-3',
  slot4: '--color-slot-4',
  slot5: '--color-slot-5',
  slot6: '--color-slot-6',
  clock: '--color-clock',
  mole: '--color-mole',
  danger: '--color-danger',
  warning: '--color-warning',
  success: '--color-success',
};

const TOKEN_KEYS = Object.keys(TOKEN_MAP);

const GRAPH_EDGES = {
  mainMenu: ['hydroZone', 'synthwave', 'jungleBiome', 'solstice'],
  newGame: ['questLog', 'powerUp'],
  hardcoreMode: ['mainMenu', 'synthwave', 'hydroZone'],
  synthwave: ['hydroZone', 'solstice', 'jungleBiome', 'rosewood', 'mainMenu'],
  hydroZone: ['mainMenu', 'synthwave', 'solstice', 'amberCrt', 'jungleBiome'],
  jungleBiome: ['mainMenu', 'synthwave', 'solstice', 'hydroZone', 'amberCrt'],
  questLog: ['powerUp', 'newGame'],
  powerUp: ['questLog', 'newGame'],
  rosewood: ['synthwave', 'amberCrt', 'solstice'],
  amberCrt: ['rosewood', 'hydroZone', 'jungleBiome', 'solstice'],
  solstice: ['mainMenu', 'synthwave', 'hydroZone', 'jungleBiome', 'rosewood', 'amberCrt'],
};

const MAX_SMOOTH_KEYFRAME_STEP = 0.25;

function clonePalette(palette) {
  const out = {};
  for (const key of TOKEN_KEYS) {
    const c = palette[key];
    out[key] = { L: c.L, a: c.a, b: c.b };
  }
  return out;
}

function isPathContinuous(keyframes) {
  if (!keyframes || keyframes.length < 2) return true;
  for (let i = 1; i < keyframes.length; i++) {
    const a = keyframes[i - 1].tokens;
    const b = keyframes[i].tokens;
    const polA = a.text[0] >= a.canvas[0];
    const polB = b.text[0] >= b.canvas[0];
    if (polA !== polB) return false;
    const dCanvas = Math.hypot(
      b.canvas[0] - a.canvas[0],
      b.canvas[1] - a.canvas[1],
      b.canvas[2] - a.canvas[2]
    );
    const dText = Math.hypot(b.text[0] - a.text[0], b.text[1] - a.text[1], b.text[2] - a.text[2]);
    if (dCanvas > MAX_SMOOTH_KEYFRAME_STEP || dText > MAX_SMOOTH_KEYFRAME_STEP) {
      return false;
    }
  }
  return true;
}

export class ChromaticGraph {
  constructor() {
    this.nodes = new Map();
    for (const t of themes) {
      const parsed = {};
      for (const key of TOKEN_KEYS) {
        const prop = TOKEN_MAP[key];
        parsed[key] = parseOklchToOklab(t.tokens[prop]);
      }
      this.nodes.set(t.id, {
        id: t.id,
        label: t.label,
        colorScheme: t.colorScheme,
        tokens: parsed,
      });
    }

    this.locked = false;
    this.lockedThemeId = defaultTheme;
    this.biomeNodes = ['mainMenu', 'hydroZone', 'synthwave'];
    this.activeVertex = defaultTheme;
    this.targetVertex = this.biomeNodes[1] || defaultTheme;
    this.edgeProgress = 0;
    this._fromPalette = null;

    // Live reactive drivers
    this.streakEnergy = 0;
    this.urgencyWeight = 0;
    this.optimalFlash = 0;
    this.boardHeldFlash = 0;
    this.dangerFlash = 0;
    this.molePopFlash = 0;
    this.transitionBoost = 0;
    this.time = 0;

    this.current = {};
    this.css = {};
    this._domSyncAccum = 0;

    this._setPaletteFromNode(defaultTheme);
  }

  _setPaletteFromNode(id) {
    const node = this.nodes.get(id) || this.nodes.get(defaultTheme);
    for (const key of TOKEN_KEYS) {
      this.current[key] = { ...node.tokens[key] };
      this.css[key] = oklabToCss(this.current[key]);
    }
  }

  isTransitionAllowed(idA, idB) {
    if (idA === idB) return true;
    const nodeA = this.nodes.get(idA);
    const nodeB = this.nodes.get(idB);
    if (!nodeA || !nodeB) return false;
    if (nodeA.colorScheme !== nodeB.colorScheme) return false;
    const key = idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
    const keyframes = themePaths[key];
    if (keyframes && !isPathContinuous(keyframes)) return false;
    return true;
  }

  getAllowedNeighbors(id) {
    const raw = GRAPH_EDGES[id] || [];
    const allowed = raw.filter((n) => n !== id && this.isTransitionAllowed(id, n));
    if (allowed.length > 0) return allowed;
    const out = [];
    for (const otherId of this.nodes.keys()) {
      if (otherId !== id && this.isTransitionAllowed(id, otherId)) out.push(otherId);
    }
    return out;
  }

  setBiome(nodeIds) {
    const existing = (nodeIds || []).filter((id) => this.nodes.has(id));
    if (existing.length === 0) return;
    const currentNode = this.nodes.get(this.activeVertex);
    const activeScheme = currentNode?.colorScheme || 'dark';
    const samePolarity = existing.filter((id) => this.nodes.get(id)?.colorScheme === activeScheme);
    if (samePolarity.length === 0) {
      // Preserve the user's current polarity (e.g. light themes like newGame/questLog/powerUp)
      const neighbors = this.getAllowedNeighbors(this.activeVertex);
      this.biomeNodes = [this.activeVertex, ...neighbors];
      return;
    }
    const anchor = samePolarity[0];
    const compatible = samePolarity.filter((id) => this.isTransitionAllowed(anchor, id));
    if (compatible.length < 2) {
      const neighbors = this.getAllowedNeighbors(anchor);
      if (neighbors.length > 0) compatible.push(neighbors[0]);
    }
    this.biomeNodes = compatible;
    if (!this.locked) {
      this.activeVertex = compatible[0];
      this.targetVertex = compatible[1] || compatible[0];
      this.edgeProgress = 0;
      this._fromPalette = null;
      this._setPaletteFromNode(this.activeVertex);
    }
  }

  selectTheme(id) {
    if (!this.nodes.has(id)) return;
    this.lockedThemeId = id;
    this.activeVertex = id;
    const neighbors = this.getAllowedNeighbors(id);
    this.targetVertex = neighbors[0] || id;
    this.edgeProgress = 0;
    this._fromPalette = null;
    this._clearInlineOverrides();
    applyTheme(id);
    this._setPaletteFromNode(id);
  }

  setLocked(locked) {
    this.locked = Boolean(locked);
    if (this.locked) {
      applyTheme(this.lockedThemeId);
      this._setPaletteFromNode(this.lockedThemeId);
      this._clearInlineOverrides();
    }
  }

  _beginSmoothShift(nextTarget, { boost = 0.45 } = {}) {
    if (!nextTarget || !this.nodes.has(nextTarget)) return false;
    if (!this.isTransitionAllowed(this.activeVertex, nextTarget)) return false;
    this._fromPalette = clonePalette(this.current);
    this.targetVertex = nextTarget;
    this.edgeProgress = 0;
    this.transitionBoost = Math.max(this.transitionBoost, boost);
    return true;
  }

  _pickNextVertex(direction = 0) {
    const neighbors = this.getAllowedNeighbors(this.activeVertex);
    if (neighbors.length === 0) return null;
    const pool = neighbors.filter((n) => n !== this.targetVertex);
    const candidates = pool.length > 0 ? pool : neighbors;
    if (direction !== 0) {
      const idx = candidates.indexOf(this.targetVertex);
      const step = direction > 0 ? 1 : -1;
      const nextIdx =
        idx >= 0
          ? (idx + step + candidates.length) % candidates.length
          : direction > 0
            ? 0
            : candidates.length - 1;
      return candidates[nextIdx];
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  triggerOptimalShift(direction = 1) {
    this.optimalFlash = 0.85;
    if (this.locked) return false;
    const next = this._pickNextVertex(direction);
    return this._beginSmoothShift(next, { boost: 0.42 });
  }

  triggerBoardHeldShift() {
    this.boardHeldFlash = 1.0;
    if (this.locked) return false;
    const next = this._pickNextVertex(0);
    return this._beginSmoothShift(next, { boost: 0.72 });
  }

  triggerDangerFlash() {
    this.dangerFlash = 1.0;
    if (this.locked) return false;
    const isLight = this.current.canvas.L > 0.55;
    const target = isLight ? 'questLog' : 'rosewood';
    if (this.isTransitionAllowed(this.activeVertex, target)) {
      return this._beginSmoothShift(target, { boost: 0.55 });
    }
    return false;
  }

  triggerMolePop() {
    this.molePopFlash = 0.7;
  }

  _sampleEdge(idA, idB, t) {
    const nodeA = this.nodes.get(idA) || this.nodes.get(defaultTheme);
    const nodeB = this.nodes.get(idB) || nodeA;
    if (idA === idB) return nodeA.tokens;

    const forward = idA < idB;
    const key = forward ? `${idA}|${idB}` : `${idB}|${idA}`;
    const keyframes = themePaths[key];

    if (keyframes && keyframes.length >= 2) {
      const uRaw = forward ? t : 1 - t;
      const u = uRaw <= 0 ? 0 : uRaw >= 1 ? 1 : uRaw;
      let hi = 1;
      while (hi < keyframes.length - 1 && keyframes[hi].u < u) {
        hi++;
      }
      const kf0 = keyframes[hi - 1];
      const kf1 = keyframes[hi];
      const span = kf1.u - kf0.u;
      const alpha = span > 1e-6 ? Math.max(0, Math.min(1, (u - kf0.u) / span)) : 0;

      const pol0 = kf0.tokens.text[0] >= kf0.tokens.canvas[0];
      const pol1 = kf1.tokens.text[0] >= kf1.tokens.canvas[0];
      const out = {};

      if (pol0 !== pol1) {
        const chosen = alpha < 0.5 ? kf0.tokens : kf1.tokens;
        for (const k of TOKEN_KEYS) {
          const v = chosen[k];
          out[k] = { L: v[0], a: v[1], b: v[2] };
        }
        return out;
      }

      for (const k of TOKEN_KEYS) {
        const v0 = kf0.tokens[k];
        const v1 = kf1.tokens[k];
        out[k] = lerpOklch(
          { L: v0[0], a: v0[1], b: v0[2] },
          { L: v1[0], a: v1[1], b: v1[2] },
          alpha
        );
      }
      return out;
    }

    if (nodeA.colorScheme !== nodeB.colorScheme) {
      return t < 0.5 ? nodeA.tokens : nodeB.tokens;
    }
    const out = {};
    for (const k of TOKEN_KEYS) {
      out[k] = lerpOklch(nodeA.tokens[k], nodeB.tokens[k], t);
    }
    return out;
  }

  update(dt, { streak = 0, urgency = 0, reducedMotion = false } = {}) {
    this.time += dt;

    if (this.locked) {
      this.optimalFlash = Math.max(0, this.optimalFlash - dt * 2.6);
      this.boardHeldFlash = Math.max(0, this.boardHeldFlash - dt * 2.0);
      this.dangerFlash = Math.max(0, this.dangerFlash - dt * 2.4);
      this.molePopFlash = Math.max(0, this.molePopFlash - dt * 3.0);
      this.transitionBoost = Math.max(0, this.transitionBoost - dt * 1.4);
      return;
    }

    const targetStreak = Math.min(1, streak / 10);
    const targetUrgency = Math.max(0, Math.min(1, urgency));
    const rate = reducedMotion ? 1.5 : 4.5;
    this.streakEnergy += (targetStreak - this.streakEnergy) * Math.min(1, dt * rate);
    this.urgencyWeight += (targetUrgency - this.urgencyWeight) * Math.min(1, dt * rate);
    this.optimalFlash = Math.max(0, this.optimalFlash - dt * 2.6);
    this.boardHeldFlash = Math.max(0, this.boardHeldFlash - dt * 2.0);
    this.dangerFlash = Math.max(0, this.dangerFlash - dt * 2.2);
    this.molePopFlash = Math.max(0, this.molePopFlash - dt * 3.0);
    this.transitionBoost = Math.max(0, this.transitionBoost - dt * 0.6);

    const boost = reducedMotion ? this.transitionBoost * 0.35 : this.transitionBoost;
    const driftSpeed = (reducedMotion ? 0.025 : 0.075) + this.streakEnergy * 0.12 + boost;
    this.edgeProgress += dt * driftSpeed;
    if (this.edgeProgress >= 1) {
      this.edgeProgress -= 1;
      this.activeVertex = this.targetVertex;
      this._fromPalette = null;
      const idx = this.biomeNodes.indexOf(this.activeVertex);
      let next = null;
      if (idx >= 0 && this.biomeNodes.length > 1) {
        const candidate = this.biomeNodes[(idx + 1) % this.biomeNodes.length];
        if (this.isTransitionAllowed(this.activeVertex, candidate)) {
          next = candidate;
        }
      }
      if (!next) {
        const allowed = this.getAllowedNeighbors(this.activeVertex);
        next = allowed[0] || this.activeVertex;
      }
      this.targetVertex = next;
    }

    const t = this.edgeProgress * this.edgeProgress * (3 - 2 * this.edgeProgress);
    let basePalette;
    if (this._fromPalette) {
      const targetNode = this.nodes.get(this.targetVertex) || this.nodes.get(defaultTheme);
      basePalette = {};
      for (const k of TOKEN_KEYS) {
        basePalette[k] = lerpOklch(this._fromPalette[k], targetNode.tokens[k], t);
      }
    } else {
      basePalette = this._sampleEdge(this.activeVertex, this.targetVertex, t);
    }

    const isLight = basePalette.canvas.L > 0.55;
    const dangerNode =
      this.nodes.get(isLight ? 'questLog' : 'rosewood') || this.nodes.get(defaultTheme);
    const highEnergyNode = this.nodes.get(isLight ? 'powerUp' : 'synthwave') || dangerNode;

    const wUrgency = this.urgencyWeight * 0.52;
    const wStreak = this.streakEnergy * 0.28;

    for (const key of TOKEN_KEYS) {
      let blended = basePalette[key];
      if (wUrgency > 0.005) blended = lerpOklch(blended, dangerNode.tokens[key], wUrgency);
      if (wStreak > 0.005) blended = lerpOklch(blended, highEnergyNode.tokens[key], wStreak);

      if (
        this.boardHeldFlash > 0.01 &&
        (key === 'success' || key === 'brand' || key === 'accent')
      ) {
        blended = tweakOklab(
          blended,
          this.boardHeldFlash * (isLight ? -0.06 : 0.08),
          1 + this.boardHeldFlash * 0.16,
          this.boardHeldFlash * 20
        );
      } else if (
        this.dangerFlash > 0.01 &&
        (key === 'danger' || key === 'border' || key === 'clock')
      ) {
        blended = tweakOklab(
          blended,
          this.dangerFlash * (isLight ? -0.05 : 0.07),
          1 + this.dangerFlash * 0.14,
          -this.dangerFlash * 16
        );
      } else if (this.optimalFlash > 0.01 && (key === 'playerX' || key === 'brand')) {
        blended = tweakOklab(
          blended,
          this.optimalFlash * (isLight ? -0.04 : 0.06),
          1 + this.optimalFlash * 0.12,
          this.optimalFlash * 12
        );
      } else if (this.molePopFlash > 0.01 && (key === 'mole' || key === 'aiO')) {
        blended = tweakOklab(
          blended,
          this.molePopFlash * (isLight ? -0.04 : 0.05),
          1 + this.molePopFlash * 0.1,
          0
        );
      }

      this.current[key] = blended;
      this.css[key] = oklabToCss(blended);
    }

    // Sync CSS variables to DOM at ~20Hz
    this._domSyncAccum += dt;
    if (this._domSyncAccum >= 0.05) {
      this._domSyncAccum = 0;
      const rootStyle = document.documentElement.style;
      for (const key of TOKEN_KEYS) {
        rootStyle.setProperty(TOKEN_MAP[key], this.css[key]);
      }
      rootStyle.colorScheme = this.current.canvas.L > 0.55 ? 'light' : 'dark';
    }
  }

  _clearInlineOverrides() {
    const rootStyle = document.documentElement.style;
    for (const key of TOKEN_KEYS) {
      rootStyle.removeProperty(TOKEN_MAP[key]);
    }
  }

  get(key, alpha = 1) {
    const c = this.current[key] || this.current.brand;
    if (alpha >= 0.999) return this.css[key] || oklabToCss(c);
    return oklabToCss(c, alpha);
  }

  getSlotColor(slotIndex, alpha = 1) {
    const keys = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6'];
    const c = this.current[keys[Math.abs(slotIndex) % keys.length]] || this.current.brand;
    return oklabToCss(c, alpha);
  }

  getStatusLabel() {
    if (this.locked) {
      const node = this.nodes.get(this.lockedThemeId);
      return node ? `${node.label} (Locked)` : 'Locked';
    }
    const a = this.nodes.get(this.activeVertex)?.label || this.activeVertex;
    const b = this.nodes.get(this.targetVertex)?.label || this.targetVertex;
    return a === b ? a : `${a} → ${b}`;
  }
}
