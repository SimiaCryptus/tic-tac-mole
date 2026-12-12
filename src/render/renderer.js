import { WORLD_SIZE, getHexBoardMetrics, getHexCellCenter } from '../game/state.js?v=2';

/**
 * High-DPI Canvas 2D renderer for Tic-Tac-Mole.
 * Consumes ThemeCAD live OKLab tokens exclusively via `colorGraph` (zero hardcoded hex/rgb).
 */

function hexPath(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const angle = Math.PI / 6 + (k * Math.PI) / 3;
    const vx = cx + r * Math.cos(angle);
    const vy = cy + r * Math.sin(angle);
    if (k === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Draw a perimeter countdown fuse around a rounded rectangle,
 * shrinking clockwise from 100% -> 0%.
 */
function drawCountdownPerimeter(ctx, x, y, w, h, r, fraction, color, lineWidth) {
  const frac = Math.max(0, Math.min(1, fraction));
  if (frac <= 0.001) return;
  const perimeter = 2 * (w + h - 4 * r) + 2 * Math.PI * r;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.setLineDash([perimeter * frac, perimeter]);
  ctx.stroke();
  ctx.restore();
}

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  render(game) {
    const ctx = this.ctx;
    const cg = game.colorGraph;
    const cols = game.cols;

    ctx.save();
    // Arena background
    ctx.fillStyle = cg.get('canvas');
    ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    // Subtle radial ambient glow behind the active mole board (Signature / Classic)
    if (game.activeBoardIndex >= 0) {
      const geo = game.getBoardCenter(game.activeBoardIndex);
      const urgency = game.urgency;
      const glowColor = urgency > 0.65 ? cg.get('danger', 0.24) : cg.get('mole', 0.2);
      const grad = ctx.createRadialGradient(
        geo.x,
        geo.y,
        geo.size * 0.1,
        geo.x,
        geo.y,
        geo.size * 1.15
      );
      grad.addColorStop(0, glowColor);
      grad.addColorStop(1, cg.get('canvas', 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);
    }

    // Apply screen shake
    ctx.translate(game.effects.shakeX, game.effects.shakeY);

    const pad = cols === 1 ? 48 : 28;
    const gap = cols === 4 ? 14 : cols === 3 ? 18 : cols === 2 ? 24 : 0;
    const size = (WORLD_SIZE - pad * 2 - gap * (cols - 1)) / cols;
    const radius = cols === 4 ? 10 : cols === 3 ? 13 : cols === 2 ? 16 : 22;

    for (let i = 0; i < game.boards.length; i++) {
      const b = game.boards[i];
      const bx = pad + b.col * (size + gap);
      const by = pad + b.row * (size + gap);
      const isResolved = b.status !== 'active';
      const isFfaEligible =
        game.isFreeForAll &&
        game.phase === 'playing' &&
        game.isWaitingForHuman &&
        !isResolved &&
        game.isBoardEligible(b, game.currentTurn);
      const isActive = game.isFreeForAll
        ? isFfaEligible
        : i === game.activeBoardIndex && game.phase === 'playing';
      const isFfaLocked =
        game.isFreeForAll &&
        game.phase === 'playing' &&
        game.isWaitingForHuman &&
        !isResolved &&
        !isFfaEligible;

      this._drawBoard(ctx, game, b, bx, by, size, radius, isActive, isResolved, isFfaLocked);
    }

    // Render effects on top
    game.effects.render(ctx);
    ctx.restore();
  }

  _drawBoard(ctx, game, board, bx, by, size, radius, isActive, isResolved, isFfaLocked) {
    const cg = game.colorGraph;
    const cols = game.cols;
    const dim = board.dim || game.boardDim || 3;
    const slotColor = cg.getSlotColor(board.index);
    const urgency = isActive ? game.urgency : 0;

    ctx.save();

    // Pop scale animation when AI mole lands on this board
    if (board.popAnim > 0) {
      const s = 1 + Math.sin(board.popAnim * Math.PI) * 0.035;
      const cx = bx + size * 0.5;
      const cy = by + size * 0.5;
      ctx.translate(cx, cy);
      ctx.scale(s, s);
      ctx.translate(-cx, -cy);
    }

    // Board card background
    roundRectPath(ctx, bx, by, size, size, radius);
    if (isActive) {
      ctx.fillStyle = cg.get('surface2');
    } else if (isResolved || isFfaLocked) {
      ctx.fillStyle = cg.get('surface1', 0.65);
    } else {
      ctx.fillStyle = cg.get('surface1');
    }
    ctx.fill();

    // Board border
    ctx.lineWidth = isActive ? 2.5 : board.winnable && !isResolved ? 2.2 : 1.5;
    if (board.missedWin) {
      ctx.strokeStyle = cg.get('warning', 0.9);
    } else if (board.status === 'draw' || board.status === 'player_win') {
      ctx.strokeStyle = cg.get('success', 0.85);
    } else if (board.status === 'ai_win') {
      ctx.strokeStyle = cg.get('danger', 0.9);
    } else if (board.winnable && !isResolved) {
      ctx.strokeStyle = cg.get('brand', 0.9);
    } else if (isActive) {
      if (game.isFreeForAll && game.isTwoPlayer && game.currentTurn === 2) {
        ctx.strokeStyle = cg.get('aiO', 0.65);
      } else {
        ctx.strokeStyle = urgency > 0.65 ? cg.get('danger', 0.5) : cg.get('mole', 0.45);
      }
    } else {
      ctx.strokeStyle = cg.get('border', 0.42);
    }
    ctx.stroke();

    // Active mole glowing countdown fuse around board perimeter (only when timed)
    if (
      isActive &&
      game.isTimed &&
      (!game.isFreeForAll ||
        game.hoverBoardIndex === board.index ||
        board.index === game.lastBoardIndex ||
        game.getEligibleBoards().length === 1)
    ) {
      const frac = Math.max(
        0,
        Math.min(1, game.turnRemainingMs / Math.max(1, game.turnDurationMs))
      );
      const fuseColor =
        frac < 0.3 ? cg.get('danger') : frac < 0.6 ? cg.get('clock') : cg.get('mole');
      drawCountdownPerimeter(
        ctx,
        bx - 2,
        by - 2,
        size + 4,
        size + 4,
        radius + 2,
        frac,
        fuseColor,
        4.5
      );
    }

    // Subtle board index / harmonic dot in top-left corner
    const dotR = cols === 4 ? 3 : 4;
    ctx.fillStyle =
      board.winnable && !isResolved ? cg.get('brand') : isActive ? cg.get('mole') : slotColor;
    ctx.beginPath();
    ctx.arc(bx + 11, by + 11, dotR, 0, Math.PI * 2);
    ctx.fill();

    // Inner N x N grid geometry (Square grid lines or Pointy-top Hex honeycomb)
    const isHex = (board.geometry || game.boardGeometry) === 'hex';
    const innerPad = size * 0.11;
    const gridSpan = size - innerPad * 2;
    const cellSpan = gridSpan / dim;
    const gx = bx + innerPad;
    const gy = by + innerPad;
    const hexMetrics = isHex ? getHexBoardMetrics(bx, by, size, dim) : null;

    const baseGridLine = cols === 4 ? 1.4 : cols === 1 ? 3.5 : 2;
    const gridLineWidth =
      dim >= 5
        ? Math.max(1, baseGridLine * 0.7)
        : dim === 4
          ? Math.max(1.1, baseGridLine * 0.85)
          : baseGridLine;

    if (!isHex) {
      ctx.strokeStyle = isActive ? cg.get('border', 0.72) : cg.get('border', 0.35);
      ctx.lineWidth = gridLineWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let k = 1; k < dim; k++) {
        // Vertical
        ctx.moveTo(gx + cellSpan * k, gy + 3);
        ctx.lineTo(gx + cellSpan * k, gy + gridSpan - 3);
        // Horizontal
        ctx.moveTo(gx + 3, gy + cellSpan * k);
        ctx.lineTo(gx + gridSpan - 3, gy + cellSpan * k);
      }
      ctx.stroke();
    }

    const getCellPos = (idx) => {
      const cr = Math.floor(idx / dim);
      const cc = idx % dim;
      if (isHex) {
        return getHexCellCenter(hexMetrics, cc, cr);
      }
      return {
        x: gx + (cc + 0.5) * cellSpan,
        y: gy + (cr + 0.5) * cellSpan,
      };
    };

    // Piece stroke width scales cleanly with both board count, cell depth, and geometry
    const baseMarkWidth = cols === 4 ? 3 : cols === 3 ? 4 : cols === 2 ? 5 : 9;
    const markWidth = Math.max(1.6, baseMarkWidth * (3 / dim) * (isHex ? 0.84 : 1));
    const markSpan = isHex ? hexMetrics.hexR * 1.44 : cellSpan;

    // Cells: hex frames, hover highlight, keyboard hints on 3x3 active board, X and O marks
    const totalCells = dim * dim;
    for (let c = 0; c < totalCells; c++) {
      const cr = Math.floor(c / dim);
      const cc = c % dim;
      const { x: cx, y: cy } = getCellPos(c);
      const val = board.cells[c];

      if (isHex) {
        hexPath(ctx, cx, cy, hexMetrics.hexR * 0.94);
        ctx.fillStyle = cg.get('canvas', isActive ? 0.24 : 0.14);
        ctx.fill();
        ctx.strokeStyle = isActive ? cg.get('border', 0.72) : cg.get('border', 0.38);
        ctx.lineWidth = Math.max(1, gridLineWidth * 0.78);
        ctx.stroke();
      }

      // Hover highlight on eligible/active board's empty cells
      if (
        isActive &&
        val === 0 &&
        game.hoverBoardIndex === board.index &&
        game.hoverCellIndex === c
      ) {
        if (isHex) {
          hexPath(ctx, cx, cy, hexMetrics.hexR * 0.9);
        } else {
          roundRectPath(
            ctx,
            gx + cc * cellSpan + 2,
            gy + cr * cellSpan + 2,
            cellSpan - 4,
            cellSpan - 4,
            Math.min(6, cellSpan * 0.18)
          );
        }
        const hoverToken = game.isTwoPlayer && game.currentTurn === 2 ? 'aiO' : 'brand';
        ctx.fillStyle = cg.get(hoverToken, isHex ? 0.28 : 0.24);
        ctx.fill();
      }

      // Subtle keyboard shortcut digit (1-9) on 3x3 active board's empty cells
      if (
        isActive &&
        val === 0 &&
        dim === 3 &&
        (!game.isFreeForAll || game.hoverBoardIndex === board.index)
      ) {
        ctx.fillStyle = cg.get('textMuted', 0.48);
        ctx.font = `700 ${cols === 4 ? 10 : cols === 1 ? 18 : 12}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(c + 1), cx, cy);
      }

      const switchToken = game.colorSwitcharoo && board.cellColors ? board.cellColors[c] : null;

      if (val === 1) {
        const anim = board.cellAnims[c];
        const markR = markSpan * 0.28 * (0.4 + 0.6 * anim);
        const isAutoCell = board.lastWasAuto && board.lastPlayerCell === c;
        ctx.strokeStyle = isAutoCell
          ? cg.get('danger')
          : switchToken
            ? cg.get(switchToken)
            : cg.get('playerX');
        ctx.lineWidth = markWidth;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - markR, cy - markR);
        ctx.lineTo(cx + markR, cy + markR);
        ctx.moveTo(cx + markR, cy - markR);
        ctx.lineTo(cx - markR, cy + markR);
        ctx.stroke();
      } else if (val === 2) {
        const anim = board.cellAnims[c];
        const markR = markSpan * 0.29 * (0.4 + 0.6 * anim);
        const isFreshMole = !game.isTwoPlayer && isActive && board.lastAiCell === c;
        if (isFreshMole) {
          ctx.fillStyle = cg.get('mole', 0.22);
          if (isHex) {
            hexPath(ctx, cx, cy, hexMetrics.hexR * 0.88);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(cx, cy, cellSpan * 0.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.strokeStyle = switchToken
          ? cg.get(switchToken)
          : isFreshMole
            ? cg.get('mole')
            : cg.get('aiO');
        ctx.lineWidth = markWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        const glyph = (board.cellGlyphs && board.cellGlyphs[c]) || 'circle';
        this._drawOpponentGlyph(ctx, glyph, cx, cy, markR);
      }
    }

    // Winning strike-through line if AI or Player won (works for any dim & geometry)
    if (board.winLine && board.winLine.length >= 2) {
      const startPt = getCellPos(board.winLine[0]);
      const endPt = getCellPos(board.winLine[board.winLine.length - 1]);
      ctx.strokeStyle = board.status === 'ai_win' ? cg.get('danger') : cg.get('success');
      ctx.lineWidth = Math.max(2.5, (cols === 4 ? 4 : cols === 1 ? 10 : 6) * (3 / dim));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startPt.x, startPt.y);
      ctx.lineTo(endPt.x, endPt.y);
      ctx.stroke();
    }

    // Winnable board burden badge (AI made a mistake -> player MUST win this board!)
    if (!isResolved && board.winnable) {
      const bw = cols === 4 ? 42 : 52;
      const bh = cols === 4 ? 16 : 18;
      const rx = bx + 20;
      const ry = by + 4;
      roundRectPath(ctx, rx, ry, bw, bh, bh * 0.5);
      ctx.fillStyle = cg.get('canvas', 0.92);
      ctx.fill();
      ctx.strokeStyle = cg.get('brand');
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = cg.get('brand');
      ctx.font = `800 ${cols === 4 ? 9 : 10}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('WIN!', rx + bw * 0.5, ry + bh * 0.5 + 0.5);
    }

    // Free-for-All per-board turn lock indicator when locked for current player
    if (isFfaLocked && game.boardTurnLock && board.nextTurn > 0) {
      const label = board.nextTurn === 1 ? 'X TURN' : 'O TURN';
      const badgeColor = cg.get('textMuted');
      const bw = cols === 4 ? 48 : 56;
      const bh = cols === 4 ? 16 : 18;
      const rx = bx + (size - bw) * 0.5;
      const ry = by + size - bh - 5;
      roundRectPath(ctx, rx, ry, bw, bh, bh * 0.5);
      ctx.fillStyle = cg.get('canvas', 0.85);
      ctx.fill();
      ctx.strokeStyle = cg.get('border', 0.7);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = badgeColor;
      ctx.font = `700 ${cols === 4 ? 9 : 10}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, rx + bw * 0.5, ry + bh * 0.5 + 0.5);
    }

    // Resolved board badge pill
    if (isResolved) {
      let label;
      let badgeColor;
      if (board.missedWin) {
        label = 'MISSED';
        badgeColor = cg.get('warning');
      } else if (board.status === 'draw') {
        label = game.isTwoPlayer ? 'DRAW' : 'HELD';
        badgeColor = cg.get('success');
      } else if (board.status === 'player_win') {
        label = game.isTwoPlayer ? 'P1 WIN' : 'WON';
        badgeColor = cg.get('success');
      } else {
        label = game.isTwoPlayer ? 'P2 WIN' : 'BREACHED';
        badgeColor = cg.get('danger');
      }
      const bw = Math.min(size * 0.62, 86);
      const bh = cols === 4 ? 18 : 22;
      const rx = bx + (size - bw) * 0.5;
      const ry = by + size - bh - 6;

      roundRectPath(ctx, rx, ry, bw, bh, bh * 0.5);
      ctx.fillStyle = cg.get('canvas', 0.88);
      ctx.fill();
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = badgeColor;
      ctx.font = `800 ${cols === 4 ? 10 : 11}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, rx + bw * 0.5, ry + bh * 0.5 + 0.5);
    } else if (isActive && game.isTimed && !game.isFreeForAll) {
      // Live countdown milliseconds pill at top-right of active mole board
      const secs = (Math.max(0, game.turnRemainingMs) / 1000).toFixed(1) + 's';
      const frac = game.turnRemainingMs / Math.max(1, game.turnDurationMs);
      const badgeColor =
        frac < 0.3 ? cg.get('danger') : frac < 0.6 ? cg.get('clock') : cg.get('mole');
      const bw = cols === 4 ? 44 : 52;
      const bh = cols === 4 ? 17 : 20;
      const rx = bx + size - bw - 6;
      const ry = by + 5;

      roundRectPath(ctx, rx, ry, bw, bh, bh * 0.5);
      ctx.fillStyle = cg.get('canvas', 0.9);
      ctx.fill();
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = badgeColor;
      ctx.font = `800 ${cols === 4 ? 10 : 11}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(secs, rx + bw * 0.5, ry + bh * 0.5 + 0.5);
    }

    ctx.restore();
  }

  _drawOpponentGlyph(ctx, glyph, cx, cy, markR) {
    if (glyph === 'triangle') {
      const r = markR * 1.16;
      const offsetY = r * 0.14;
      const topX = cx;
      const topY = cy - r + offsetY;
      const dx = r * Math.cos(Math.PI / 6);
      const bottomY = cy + r * Math.sin(Math.PI / 6) + offsetY;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.lineTo(cx + dx, bottomY);
      ctx.lineTo(cx - dx, bottomY);
      ctx.closePath();
      ctx.stroke();
    } else if (glyph === 'square') {
      const s = markR * 0.9;
      ctx.beginPath();
      ctx.rect(cx - s, cy - s, s * 2, s * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, markR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
