/**
 * Tic-Tac-Mole Multiplayer Adapter
 * Connects GameState to window.CognotikMultiplayer (/js/multiplayer.js).
 *
 * Modes:
 *  - vs-attack   (Parallel Attack, 2-4P): shared seed + streak/hold attacks
 *  - seeded-race (Seeded Sprint,   2-8P): shared seed, pure head-to-head race
 */

const SUMMARY_INTERVAL_MS = 1000;
const STALE_ATTACK_MS = 10000;
const COUNTDOWN_MS = 3000;
const HAZARD_DURATION_MS = 3600;
const SLOT_COLORS = [
  'var(--color-slot-1)',
  'var(--color-slot-2)',
  'var(--color-slot-3)',
  'var(--color-slot-4)',
  'var(--color-slot-5)',
  'var(--color-slot-6)',
];

function esc(str) {
  return String(str ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

export function initMultiplayer({
  game,
  audio,
  rivalStripEl,
  hazardBannerEl,
  lobbyPanelEl,
  syncOverlay,
}) {
  const mp = window.CognotikMultiplayer;
  if (!mp) {
    return {
      isActive: () => false,
      isPlaying: () => false,
      getRoomState: () => ({ active: false }),
      handleGameEvent: () => {},
      startMatchAsHost: () => {},
      requestRematch: () => {},
      renderLobbyPanel: () => {},
      renderRivalStrip: () => {},
    };
  }

  let active = false;
  let roomId = null;
  let mode = 'vs-attack';
  let hostId = null;
  let myUid = null;
  let currentSeed = 1;
  let round = 1;
  let roomPhase = 'idle'; // 'idle' | 'lobby' | 'countdown' | 'playing' | 'matchOver'
  let countdownSec = 0;
  let disconnected = false;
  let startedRound = 0;
  let attackSeq = 0;

  // Map<uid, { uid, name, connected, seat, score, streak, held, lost, active, urgency, done, result, badge, badgeUntil }>
  const rivals = new Map();
  let playerOrder = [];

  let summaryTimer = null;
  let countdownTimer = null;
  let hazardTimer = null;
  let copyFeedbackTimer = null;
  let copyFeedbackText = '';

  function clearTimers() {
    if (summaryTimer) {
      clearInterval(summaryTimer);
      summaryTimer = null;
    }
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    if (hazardTimer) {
      clearTimeout(hazardTimer);
      hazardTimer = null;
    }
  }

  function getEffectiveHostId() {
    const connectedPlayers = playerOrder
      .map((uid) => rivals.get(uid))
      .filter((p) => p && p.connected);
    const explicitHost = connectedPlayers.find((p) => p.isHost);
    if (explicitHost) return explicitHost.uid;
    if (hostId) {
      const h = rivals.get(hostId);
      if (h && h.connected) return hostId;
    }
    return connectedPlayers[0]?.uid || hostId;
  }

  function isHost() {
    return Boolean(myUid && getEffectiveHostId() === myUid);
  }

  function syncPlayers(list) {
    if (!Array.isArray(list)) return;
    const nextOrder = [];
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || !p.uid) continue;
      seen.add(p.uid);
      nextOrder.push(p.uid);
      const prev = rivals.get(p.uid) || {};
      rivals.set(p.uid, {
        uid: p.uid,
        name: p.name || prev.name || 'Player',
        connected: p.connected !== false,
        isHost: Boolean(p.isHost),
        seat: typeof p.seat === 'number' ? p.seat : i,
        score: prev.score ?? 0,
        streak: prev.streak ?? 0,
        held: prev.held ?? 0,
        lost: prev.lost ?? 0,
        active: prev.active ?? game.gridSize,
        urgency: prev.urgency ?? 0,
        done: Boolean(prev.done),
        result: prev.result || null,
        badge: prev.badge || '',
        badgeUntil: prev.badgeUntil || 0,
      });
    }
    // Keep disconnected players who already finished or participated in this round
    for (const [uid, entry] of rivals.entries()) {
      if (!seen.has(uid)) {
        entry.connected = false;
        nextOrder.push(uid);
      }
    }
    playerOrder = nextOrder;
  }

  function resetRoundStats() {
    for (const entry of rivals.values()) {
      entry.score = 0;
      entry.streak = 0;
      entry.held = 0;
      entry.lost = 0;
      entry.active = game.gridSize;
      entry.urgency = 0;
      entry.done = false;
      entry.result = null;
      entry.badge = '';
      entry.badgeUntil = 0;
    }
  }

  function showHazardBanner(text, tone = 'danger') {
    if (!hazardBannerEl) return;
    hazardBannerEl.textContent = text;
    hazardBannerEl.dataset.tone = tone;
    hazardBannerEl.hidden = false;
    if (hazardTimer) clearTimeout(hazardTimer);
    hazardTimer = setTimeout(() => {
      hazardBannerEl.hidden = true;
      hazardTimer = null;
    }, HAZARD_DURATION_MS);
  }

  function setPlayerBadge(uid, text) {
    const entry = rivals.get(uid);
    if (!entry) return;
    entry.badge = text;
    entry.badgeUntil = Date.now() + 3000;
  }

  function pickAttackTarget() {
    let best = null;
    for (const uid of playerOrder) {
      if (uid === myUid) continue;
      const p = rivals.get(uid);
      if (!p || !p.connected || p.done) continue;
      if (!best || p.score > best.score) {
        best = p;
      }
    }
    return best;
  }

  function sendSummary(done = false) {
    if (!active) return;
    const activeCount = game.boards.filter((b) => b.status === 'active').length;
    const payload = {
      score: game.score,
      streak: game.streak,
      held: game.boardsHeld + game.boardsWon,
      lost: game.boardsLost,
      active: activeCount,
      urgency: Number(game.urgency.toFixed(2)),
      done: Boolean(done),
    };
    const me = rivals.get(myUid);
    if (me) {
      Object.assign(me, payload);
    }
    mp.send('state:summary', payload);
    renderRivalStrip();
  }

  function startSummaryLoop() {
    if (summaryTimer) clearInterval(summaryTimer);
    summaryTimer = setInterval(() => {
      if (!active || game.phase !== 'playing') return;
      sendSummary(false);
    }, SUMMARY_INTERVAL_MS);
  }

  function beginLocalMatch(roundNum, seedVal) {
    if (startedRound === roundNum && game.phase === 'playing') return;
    startedRound = roundNum;
    roomPhase = 'playing';
    countdownSec = 0;
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    game.startMatch({ seed: seedVal, multiplayer: true });
    startSummaryLoop();
    sendSummary(false);
    syncOverlay(game);
    renderRivalStrip();
  }

  function startCountdown(roundNum, seedVal, startAtMs) {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    const now = Date.now();
    const rawRemaining = typeof startAtMs === 'number' ? startAtMs - now : COUNTDOWN_MS;
    const remainingMs = Math.max(0, Math.min(COUNTDOWN_MS + 500, rawRemaining));
    if (remainingMs <= 250) {
      beginLocalMatch(roundNum, seedVal);
      return;
    }
    const targetTime = now + remainingMs;
    roomPhase = 'countdown';
    countdownSec = Math.ceil(remainingMs / 1000);
    syncOverlay(game);
    renderRivalStrip();

    countdownTimer = setInterval(() => {
      const left = targetTime - Date.now();
      if (left <= 0) {
        beginLocalMatch(roundNum, seedVal);
      } else {
        const nextSec = Math.ceil(left / 1000);
        if (nextSec !== countdownSec) {
          countdownSec = nextSec;
          syncOverlay(game);
        }
      }
    }, 100);
  }

  function computeStandings() {
    const list = playerOrder.map((uid) => rivals.get(uid)).filter(Boolean);
    return list.slice().sort((a, b) => {
      const aDone = a.done || Boolean(a.result);
      const bDone = b.done || Boolean(b.result);
      const aLost = a.result?.lost ?? a.lost ?? 0;
      const bLost = b.result?.lost ?? b.lost ?? 0;
      const aHeld = a.result?.held ?? a.held ?? 0;
      const bHeld = b.result?.held ?? b.held ?? 0;
      const aScore = a.result?.score ?? a.score ?? 0;
      const bScore = b.result?.score ?? b.score ?? 0;
      const aAcc = a.result?.accuracyPct ?? 0;
      const bAcc = b.result?.accuracyPct ?? 0;
      const aReact = a.result?.avgReactionMs || Infinity;
      const bReact = b.result?.avgReactionMs || Infinity;

      if (mode === 'seeded-race') {
        if (bHeld !== aHeld) return bHeld - aHeld;
        if (bScore !== aScore) return bScore - aScore;
        return aReact - bReact;
      }
      // vs-attack: Fewest breaches -> Highest score -> Highest accuracy
      if (aDone !== bDone) return aDone ? -1 : 1;
      if (aLost !== bLost) return aLost - bLost;
      if (bScore !== aScore) return bScore - aScore;
      return bAcc - aAcc;
    });
  }

  function renderRivalStrip() {
    if (!rivalStripEl) return;
    if (!active) {
      rivalStripEl.hidden = true;
      rivalStripEl.innerHTML = '';
      return;
    }
    rivalStripEl.hidden = false;

    const now = Date.now();
    const effHost = getEffectiveHostId();
    const cards = playerOrder
      .map((uid, idx) => {
        const p = rivals.get(uid);
        if (!p) return '';
        const isMe = uid === myUid;
        const slotColor = SLOT_COLORS[idx % SLOT_COLORS.length];
        const statusTag = !p.connected
          ? '<span class="mp-tag mp-tag-off">OFFLINE</span>'
          : p.done
            ? '<span class="mp-tag mp-tag-done">DONE</span>'
            : p.streak >= 4
              ? `<span class="mp-tag mp-tag-hot">${p.streak}×</span>`
              : '';
        const activeBadge =
          p.badge && p.badgeUntil > now
            ? `<span class="mp-tag mp-tag-attack">${esc(p.badge)}</span>`
            : '';
        const roleMark = uid === effHost ? ' ★' : '';
        const scoreVal = p.result?.score ?? p.score ?? 0;
        const heldVal = p.result?.held ?? p.held ?? 0;
        const lostVal = p.result?.lost ?? p.lost ?? 0;

        return `
          <div class="mp-rival-card${isMe ? ' is-self' : ''}${!p.connected ? ' is-offline' : ''}${p.done ? ' is-done' : ''}" style="--mp-slot:${slotColor}">
            <div class="mp-rival-top">
              <span class="mp-rival-dot"></span>
              <span class="mp-rival-name">${esc(p.name)}${isMe ? ' (You)' : ''}${roleMark}</span>
              ${statusTag}${activeBadge}
            </div>
            <div class="mp-rival-stats">
              <span><strong>${scoreVal.toLocaleString()}</strong> pts</span>
              <span class="mp-stat-held">${heldVal} held</span>
              <span class="mp-stat-lost${lostVal > 0 ? ' has-loss' : ''}">${lostVal} lost</span>
            </div>
          </div>
        `;
      })
      .join('');

    const modeBadge = mode === 'seeded-race' ? 'SEEDED SPRINT' : 'PARALLEL ATTACK';
    const connNote = disconnected ? '<span class="mp-tag mp-tag-off">RECONNECTING…</span>' : '';

    rivalStripEl.innerHTML = `
      <div class="mp-strip-meta">
        <span class="mp-mode-chip">${modeBadge} · R${round}</span>
        ${connNote}
      </div>
      <div class="mp-rival-cards">${cards}</div>
    `;
  }

  function renderLobbyPanel(containerEl = lobbyPanelEl) {
    if (!containerEl) return;
    if (!active) {
      containerEl.hidden = true;
      containerEl.innerHTML = '';
      return;
    }

    if (roomPhase === 'lobby' || roomPhase === 'countdown') {
      const shareUrl = mp.getShareUrl();
      const qrSvg = typeof mp.renderQrSvg === 'function' ? mp.renderQrSvg(shareUrl, 124) : '';
      const effHost = getEffectiveHostId();
      const connectedCount = playerOrder.filter((uid) => rivals.get(uid)?.connected).length;
      const modeLabel = mode === 'seeded-race' ? 'Seeded Sprint' : 'Parallel Attack';
      const rosterHtml = playerOrder
        .map((uid, idx) => {
          const p = rivals.get(uid);
          if (!p) return '';
          const slotColor = SLOT_COLORS[idx % SLOT_COLORS.length];
          return `
            <li class="${p.connected ? 'is-on' : 'is-off'}">
              <span class="mp-roster-dot" style="background:${slotColor}"></span>
              <span>${esc(p.name)}${uid === myUid ? ' (You)' : ''}${uid === effHost ? ' ★ Host' : ''}</span>
            </li>
          `;
        })
        .join('');

      containerEl.hidden = false;
      containerEl.innerHTML = `
        <div class="mp-invite-box">
          ${qrSvg ? `<div class="mp-qr-frame">${qrSvg}</div>` : ''}
          <div class="mp-invite-info">
            <div class="mp-room-row">
              <span class="mp-room-label">Room</span>
              <code class="mp-room-code">${esc(roomId)}</code>
            </div>
            <div class="mp-room-sub">${esc(modeLabel)} · ${game.gridSize} boards · ${game.turnSeconds.toFixed(1)}s</div>
            <div class="mp-invite-actions">
              <button type="button" class="btn-subtle" data-mp-action="copy-invite">
                ${copyFeedbackText || 'Copy Invite Link'}
              </button>
              <button type="button" class="btn-subtle mp-btn-leave" data-mp-action="leave-room">
                Leave Room
              </button>
            </div>
            <ul class="mp-roster-list">${rosterHtml}</ul>
            <div class="mp-roster-count">${connectedCount} player${connectedCount === 1 ? '' : 's'} connected</div>
          </div>
        </div>
      `;

      const copyBtn = containerEl.querySelector('[data-mp-action="copy-invite"]');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(shareUrl);
            copyFeedbackText = 'Link Copied!';
          } catch {
            copyFeedbackText = 'Copy Failed';
          }
          renderLobbyPanel(containerEl);
          if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
          copyFeedbackTimer = setTimeout(() => {
            copyFeedbackText = '';
            renderLobbyPanel(containerEl);
          }, 2200);
        });
      }
      const leaveBtn = containerEl.querySelector('[data-mp-action="leave-room"]');
      if (leaveBtn) {
        leaveBtn.addEventListener('click', () => {
          mp.leaveRoom();
        });
      }
      return;
    }

    if (roomPhase === 'matchOver') {
      const standings = computeStandings();
      const rows = standings
        .map((p, idx) => {
          const isMe = p.uid === myUid;
          const scoreVal = p.result?.score ?? p.score ?? 0;
          const heldVal = p.result?.held ?? p.held ?? 0;
          const lostVal = p.result?.lost ?? p.lost ?? 0;
          const status = p.done || p.result ? 'Finished' : p.connected ? 'Playing…' : 'Offline';
          return `
            <tr class="${isMe ? 'is-self' : ''}">
              <td class="mp-rank">#${idx + 1}</td>
              <td class="mp-name">${esc(p.name)}${isMe ? ' (You)' : ''}</td>
              <td>${heldVal}</td>
              <td>${lostVal}</td>
              <td><strong>${scoreVal.toLocaleString()}</strong></td>
              <td class="mp-status">${status}</td>
            </tr>
          `;
        })
        .join('');

      containerEl.hidden = false;
      containerEl.innerHTML = `
        <div class="mp-podium-wrap">
          <table class="mp-podium-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th>Held</th>
                <th>Lost</th>
                <th>Score</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
      return;
    }

    containerEl.hidden = true;
    containerEl.innerHTML = '';
  }

  function handleGameEvent(type, detail) {
    if (!active) return;

    if (type === 'matchFinish') {
      if (summaryTimer) {
        clearInterval(summaryTimer);
        summaryTimer = null;
      }
      roomPhase = 'matchOver';
      const finishPayload = { round, ...detail };
      const me = rivals.get(myUid);
      if (me) {
        me.done = true;
        me.score = detail.score;
        me.held = detail.held;
        me.lost = detail.lost;
        me.active = 0;
        me.result = finishPayload;
      }
      sendSummary(true);
      mp.send('match:finish', finishPayload, {
        claimKey: `finish:${round}:${myUid}`,
      });
      renderRivalStrip();
      syncOverlay(game);
      return;
    }

    if (mode !== 'vs-attack' || game.phase !== 'playing') return;

    if (type === 'optimalMove') {
      const { streak, flashChain } = detail;
      if ((streak > 0 && streak % 6 === 0) || flashChain) {
        const target = pickAttackTarget();
        if (!target) return;
        const openingCell = Math.floor(Math.random() * 9);
        mp.send(
          'attack:spawn_board',
          {
            attackSeq: ++attackSeq,
            openingCell,
            reason: flashChain ? 'flash2' : 'streak6',
          },
          { targetId: target.uid }
        );
        setPlayerBadge(target.uid, 'RE-OPEN!');
        showHazardBanner(`SENT BOARD RE-OPEN → ${target.name}`, 'accent');
        renderRivalStrip();
      } else if (streak > 0 && streak % 4 === 0) {
        const target = pickAttackTarget();
        if (!target) return;
        mp.send(
          'attack:speed_up',
          {
            factor: 0.8,
            turns: 2,
            scrambleGlyphs: false,
            reason: 'streak4',
          },
          { targetId: target.uid }
        );
        setPlayerBadge(target.uid, 'SURGE!');
        showHazardBanner(`SENT CLOCK SURGE → ${target.name}`, 'accent');
        renderRivalStrip();
      }
    } else if (type === 'boardResolved') {
      if (detail.outcome === 'draw' || detail.outcome === 'player_win') {
        const target = pickAttackTarget();
        if (!target) return;
        mp.send(
          'attack:speed_up',
          {
            factor: 0.8,
            turns: 2,
            scrambleGlyphs: false,
            reason: 'hold',
          },
          { targetId: target.uid }
        );
        setPlayerBadge(target.uid, 'SURGE!');
        renderRivalStrip();
      }
    }
  }

  function startMatchAsHost() {
    if (!active || !isHost()) return;
    if (roomPhase !== 'lobby') return;
    const startAtMs = Date.now() + COUNTDOWN_MS;
    mp.send('match:start', { round, startAtMs }, { claimKey: `start:${round}` });
  }

  function requestRematch() {
    if (!active || !isHost()) return;
    const nextRound = round + 1;
    const nextSeed = Math.floor(Math.random() * 0xffffffff) >>> 0 || 1;
    const startAtMs = Date.now() + COUNTDOWN_MS;
    mp.send(
      'match:rematch',
      { nextRound, seed: nextSeed, startAtMs },
      { claimKey: `rematch:${round}` }
    );
  }

  function leaveAndCleanup() {
    clearTimers();
    active = false;
    roomId = null;
    hostId = null;
    myUid = null;
    roomPhase = 'idle';
    countdownSec = 0;
    disconnected = false;
    startedRound = 0;
    rivals.clear();
    playerOrder = [];
    if (hazardBannerEl) hazardBannerEl.hidden = true;
    game.multiplayerActive = false;
    game.mpSeed = null;
    game.mpMode = null;
    game.returnToMenu();
    renderRivalStrip();
    renderLobbyPanel();
    syncOverlay(game);
  }

  mp.registerGame({
    gameId: 'tic-tac-mole',
    modes: [
      {
        id: 'vs-attack',
        label: 'Parallel Attack (2–4P)',
        minPlayers: 2,
        maxPlayers: 4,
        turnMode: false,
      },
      {
        id: 'seeded-race',
        label: 'Seeded Sprint (2–8P)',
        minPlayers: 2,
        maxPlayers: 8,
        turnMode: false,
      },
    ],
    getSettings: () => ({
      grid: game.signatureGridSize,
      clock: game.turnSeconds,
      glyphs: game.glyphMode,
    }),
    applyRoomConfig: ({
      roomId: rid,
      mode: m,
      hostId: hid,
      settings,
      seed,
      myUid: uid,
      players,
    }) => {
      clearTimers();
      active = true;
      disconnected = false;
      roomId = rid;
      mode = m === 'seeded-race' ? 'seeded-race' : 'vs-attack';
      hostId = hid || null;
      myUid = uid || null;
      currentSeed = seed != null ? seed : 1;
      round = 1;
      startedRound = 0;
      roomPhase = 'lobby';
      rivals.clear();
      playerOrder = [];

      const cfg = settings || {};
      game.setClassicMode(false);
      if (cfg.grid === 4 || cfg.grid === 9 || cfg.grid === 16) {
        game.setGridSize(cfg.grid);
      }
      if (typeof cfg.clock === 'number' && Number.isFinite(cfg.clock)) {
        game.setTurnSeconds(cfg.clock);
      }
      if (cfg.glyphs === 'classic' || cfg.glyphs === 'random') {
        game.setGlyphMode(cfg.glyphs);
      }

      syncPlayers(players);
      game.prepareMultiplayerMatch({ seed: currentSeed, mode });
      renderRivalStrip();
      syncOverlay(game);
    },
    onPresence: ({ players }) => {
      if (!active) return;
      disconnected = false;
      syncPlayers(players);
      renderRivalStrip();
      syncOverlay(game);
    },
    onEvent: (ev) => {
      if (!active || !ev) return;
      const p = ev.payload || {};
      const isStaleAttack =
        Boolean(ev.replayed) || (typeof ev.ts === 'number' && Date.now() - ev.ts > STALE_ATTACK_MS);

      if (ev.type === 'match:start') {
        const nextRound = Number(p.round || 1);
        round = nextRound;
        resetRoundStats();
        if (audio && !audio.unlocked) {
          audio.unlockAndStartMusic();
        }
        if (ev.replayed) {
          beginLocalMatch(round, currentSeed);
        } else {
          startCountdown(round, currentSeed, p.startAtMs);
        }
        return;
      }

      if (ev.type === 'match:rematch') {
        round = Number(p.nextRound || round + 1);
        if (p.seed != null) currentSeed = p.seed;
        resetRoundStats();
        game.prepareMultiplayerMatch({ seed: currentSeed, mode });
        if (ev.replayed) {
          beginLocalMatch(round, currentSeed);
        } else {
          startCountdown(round, currentSeed, p.startAtMs);
        }
        return;
      }

      if (ev.type === 'state:summary') {
        if (!ev.senderId) return;
        const prev = rivals.get(ev.senderId);
        if (prev) {
          prev.score = p.score ?? prev.score;
          prev.streak = p.streak ?? prev.streak;
          prev.held = p.held ?? prev.held;
          prev.lost = p.lost ?? prev.lost;
          prev.active = p.active ?? prev.active;
          prev.urgency = p.urgency ?? prev.urgency;
          if (p.done) prev.done = true;
          renderRivalStrip();
        }
        return;
      }

      if (ev.type === 'match:finish') {
        if (!ev.senderId) return;
        const prev = rivals.get(ev.senderId);
        if (prev) {
          prev.done = true;
          prev.active = 0;
          prev.score = p.score ?? prev.score;
          prev.held = p.held ?? prev.held;
          prev.lost = p.lost ?? prev.lost;
          prev.result = p;
        }
        renderRivalStrip();
        if (roomPhase === 'matchOver' || game.phase === 'matchOver') {
          syncOverlay(game);
        }
        return;
      }

      if (mode === 'vs-attack' && !isStaleAttack) {
        const senderName = rivals.get(ev.senderId)?.name || 'Rival';
        if (ev.type === 'attack:speed_up') {
          if (ev.targetId === myUid && game.phase === 'playing') {
            game.queueClockSurge(p);
            showHazardBanner(
              p.scrambleGlyphs
                ? `INCOMING SPEED + SCRAMBLE FROM ${senderName.toUpperCase()}!`
                : `INCOMING CLOCK SURGE FROM ${senderName.toUpperCase()}!`,
              'danger'
            );
          }
          if (ev.targetId) {
            setPlayerBadge(ev.targetId, 'SURGE!');
            renderRivalStrip();
          }
          return;
        }

        if (ev.type === 'attack:spawn_board') {
          if (ev.targetId === myUid && game.phase === 'playing') {
            const reopened = game.reopenHeldBoard(p.openingCell);
            showHazardBanner(
              reopened
                ? `BOARD RE-OPENED BY ${senderName.toUpperCase()}!`
                : `SPEED + SCRAMBLE FROM ${senderName.toUpperCase()}!`,
              'danger'
            );
          }
          if (ev.targetId) {
            setPlayerBadge(ev.targetId, 'RE-OPEN!');
            renderRivalStrip();
          }
        }
      }
    },
    onReplayEnd: () => {
      if (!active) return;
      renderRivalStrip();
      syncOverlay(game);
    },
    onDisconnect: () => {
      if (!active) return;
      disconnected = true;
      renderRivalStrip();
    },
    onRoomClosed: () => {
      leaveAndCleanup();
    },
    onLeave: () => {
      leaveAndCleanup();
    },
    onError: (err) => {
      if (!active) return;
      if (err?.code && err.code !== 'claim_conflict') {
        showHazardBanner(`Multiplayer: ${String(err.code).replace(/_/g, ' ')}`, 'danger');
      }
    },
  });

  return {
    isActive: () => active,
    isPlaying: () => active && (roomPhase === 'playing' || roomPhase === 'countdown'),
    getRoomState: () => ({
      active,
      roomId,
      mode,
      round,
      isHost: isHost(),
      roomPhase,
      countdownSec,
      seed: currentSeed,
      players: playerOrder.map((uid) => rivals.get(uid)).filter(Boolean),
      standings: computeStandings(),
    }),
    handleGameEvent,
    startMatchAsHost,
    requestRematch,
    renderLobbyPanel,
    renderRivalStrip,
  };
}
