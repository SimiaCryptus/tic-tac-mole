# Tic-Tac-Mole — Multiplayer Design

> **Pattern:** 2. Parallel Attack (primary) + 4. Seeded Race (secondary)  
> **Players:** 2–4 (Parallel Attack) / 2–8 (Seeded Sprint)  
> **Server Primitives Used:** Monotonic `seq`, ring-buffer reconnect replay (`?since=seq`), atomic `claimKey` (match start & finish deduplication); `turnMode` unused  
> **Hosting / Origin:** `games.cognotik.com` — same-origin `/api/mp/*` & `/ws/mp/*` via CloudFront (`connect-src 'self'` CSP unchanged)

---

## 1. Concept & Player Experience

Friends share a single room URL and drop into identical parallel Tic-Tac-Toe arenas (4, 9, or 16 boards) against the same unbeatable minimax AI. Every player runs their own local 60 FPS canvas, ThemeCAD color drift, and Tartlet adaptive soundtrack — zero input lag and zero frame-rate coupling.

In **Parallel Attack**, defending cleanly builds streaks and sends tactical pressure spikes to opponents: compressing their speed-chess countdown fuse (`attack:speed_up`) or re-opening one of their already-held boards (`attack:spawn_board`) so they must defend it again. A compact rival strip above the arena shows each player's live score, streak, boards held/breached, and incoming attack badges.

**Explicitly NOT synced:**

- Pointer hover state (`hoverBoardIndex`, `hoverCellIndex`), canvas animations (`popAnim`, `cellAnims`, `resolveAnim`), and `EffectsSystem` particles/screen shake.
- Individual cell placements or per-frame `turnRemainingMs` countdown ticks (60 Hz).
- ThemeCAD `ChromaticGraph` palette drift and Tartlet Web Audio synthesis state (each player keeps their own local audio/theme preferences).
- Local `localStorage` high scores (`tic-tac-mole-high` / `tic-tac-mole-high-classic`) — multiplayer runs do not overwrite solo personal bests when attacks modify board count or clock speed.

---

## 2. Codebase Readiness Audit

| Area                    | Current State in `games/tic-tac-mole/`                                                                                                                                                                                                                                                                                                            | Gap for Multiplayer                                                                                                                                                        |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Architecture**        | Clean ES modules, zero build step: `index.html`, `src/main.js`, `src/game/state.js` (`GameState`), `src/game/ai.js` (memoized minimax), `src/render/renderer.js`, `src/engine/loop.js`, `src/urlSettings.js`.                                                                                                                                     | Add `src/rng.js` and `src/multiplayer.js` adapter; no bundler changes needed.                                                                                              |
| **Game Modes**          | Signature Mode (`gridSize`: 4, 9, 16; timed; unbeatable AI) and Classic Mode (`?classic=1`, 1×1 board, `easy`/`normal`/`unbeatable`, optional timer).                                                                                                                                                                                             | Multiplayer targets **Signature Mode** (`classic: false`); Classic 1×1 remains solo-only.                                                                                  |
| **URL Settings**        | `src/urlSettings.js` (`createUrlSettings`) persists `classic`, `diff`, `timed`, `grid`, `clock`, `glyphs`, `lock` (`lockTheme`) while preserving unknown params like `?room=`.                                                                                                                                                                    | `src/main.js:616` currently auto-starts immediately when `bootParams.has('room')` (`game.startMatch()`). Must defer start until `applyRoomConfig` / `match:start` arrives. |
| **RNG & Seeding**       | `src/game/ai.js` already accepts `rng = Math.random` in `pickPerfectAiMove(cells, rng)` and `pickAiMove(cells, difficulty, rng)`. However, `src/game/state.js` calls `Math.random()` directly in 5 places (`_pickOpponentGlyph`, `_initPreviewGrid`, `startMatch`, `_spawnNextMole`, `_handleTimeout`) and omits `rng` when calling `pickAiMove`. | Inject a deterministic PRNG (`mulberry32`) into `GameState` for multiplayer runs; keep `Math.random` default for solo play.                                                |
| **Local 2P / AI Hooks** | No local 2P; `GameState` exposes `onStateChange`, `handlePlayerMove`, `_resolveBoard`, `_finishMatch`, and `window.__ticTacMole` for testing.                                                                                                                                                                                                     | Add lightweight event hooks (`onOptimalStreak`, `onBoardResolved`, `onMatchFinish`) and incoming-attack methods (`applyClockSurge`, `reopenHeldBoard`) on `GameState`.     |
| **CSP & Origin**        | `index.html:8` enforces `connect-src 'self'`; `<script src="/js/game-bar.js" defer>` is already injected; `.topbar` already reserves `var(--cognotik-safe-left, 0px)`.                                                                                                                                                                            | **Zero CSP or `<cognotik-game-bar>` layout changes required.**                                                                                                             |

---

## 3. Multiplayer Modes & Rules

### Mode 1: Parallel Attack (`vs-attack`, default — 2–4 players)

- **Setup:** Signature Mode (`grid`: 4, 9, or 16; `clock`: 1.0s–10.0s; `glyphs`: `classic` or `random`). All players begin on the exact same seeded opening `X` layout when the host clicks **Start Match** (emitting `match:start` with a 3-second countdown).
- **Attack Triggers (emitted by `GameState`):**
  - **Clock Surge (`attack:speed_up`):** Reaching every **4th consecutive optimal move** (`streak > 0 && streak % 4 === 0`) or holding a board (`_resolveBoard` → `'draw'`) sends a **-20% turn-clock compression** (floored at `clockConfig.minMs`, 650 ms minimum) for the target's next **2 mole pops**.
  - **Board Re-Open (`attack:spawn_board`):** Reaching a **6× streak** or chaining **2 consecutive `FLASH!` replies** (`speedRatio > 0.68`) targets the leading active rival and flips one of their resolved `'draw'` boards back to `'active'` with a fresh seeded opening `X` (capped at **+4 re-opened boards per player per match** so games stay 2–4 minutes; if the rival has no held boards or hit the cap, falls back to a 2-turn `attack:speed_up` + temporary `random` glyph scramble).
- **Targeting:** Automatic — targets the highest-scoring unfinished opponent (or sole opponent in 2P) to keep UI zero-friction during 1–3s turns.
- **Win Condition:** Players finish when all their boards resolve (no active boards remain). Final podium ranks by **Fewest Breaches (`boardsLost`) → Highest Score → Highest Accuracy %**.

### Mode 2: Seeded Sprint (`seeded-race` — 2–8 players)

- **Setup:** Identical seeded Signature arena, clock, and glyph mode; **attacks disabled**.
- **Gameplay:** Pure head-to-head execution test against the same opening `X` grid and mole pop order. Live 1 Hz `state:summary` updates drive the rival scoreboard strip.
- **Win Condition:** Ranked by **Boards Held (`boardsHeld + boardsWon`) → Score → Lowest Avg Reaction Time (`avgReactionMs`)**.

---

## 4. Room Settings, Determinism & URL Format

### `getSettings()` Schema

Returned by the game adapter and stored opaquely on the Rust `Room.settings` JSON:

```js
{
  grid: 9,          // 4 | 9 | 16 (Signature Mode only)
  clock: 3.0,       // 1.0..10.0 (0.1s step, validated via getClockConfig)
  glyphs: 'classic' // 'classic' | 'random'
}
```

### How `seed` Ensures Fairness

When the host creates a room (`POST /api/mp/rooms`), the server assigns a `u64` `seed`. Every client initializes `createSeededRng(seed)` (32-bit `mulberry32` seeded from `seed >>> 0`) and passes it into `GameState.startMatch({ seed })`:

1. **Identical opening grid:** Every player's `startMatch()` places opening `X` marks (`b.openingCell`) on the exact same cells across all 4, 9, or 16 boards.
2. **Identical mole & AI tie-break sequence:** `_spawnNextMole()` uses `this.rng()` to pick the next active board from `pool`, passes `this.rng` to `pickAiMove(chosen.cells, 'unbeatable', this.rng)`, and uses `this.rng()` in `_pickOpponentGlyph()` and `_handleTimeout()`. Because `GameState` uses **separate sub-streams** (`boardRng` for opening/re-opens, `moleRng` for pop selection + AI moves), an incoming `attack:spawn_board` does not desync the AI's tie-break stream.

### Example Share URL

```text
https://games.cognotik.com/games/tic-tac-mole/?grid=9&clock=2.5&glyphs=random&room=k4x9m2-7p2q8r
```

`urlSettings.write()` already preserves `?room=`, `?theme=`, and `?mute=`. Guests opening this link automatically apply `grid`, `clock`, and `glyphs` from the authoritative room config on WebSocket join.

---

## 5. Event Bus Protocol

All events flow over `/ws/mp/rooms/:roomId` inside the standard `{ seq, ts, senderId, type, targetId, claimKey, payload }` envelope. Total per-player traffic stays well under **2 events/sec** (limit: 10/sec sustained, 4 KB frame).

| `type`               | Direction           | `claimKey` / `turnMode`            | Payload JSON                                                                                                                        | Rate / Frequency                        |
| :------------------- | :------------------ | :--------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------- |
| `match:start`        | Host → Room         | `claimKey: "start:<round>"`        | `{ "round": 1, "startAtMs": 1765396515000 }`                                                                                        | Once per round                          |
| `state:summary`      | Player → Room       | —                                  | `{ "score": 2450, "streak": 5, "held": 4, "lost": 1, "active": 4, "urgency": 0.42, "done": false }`                                 | 1 Hz while `playing`                    |
| `attack:speed_up`    | Player → `targetId` | —                                  | `{ "factor": 0.8, "turns": 2, "scrambleGlyphs": false, "reason": "streak4" }`                                                       | ~0.1–0.3 Hz (on 4× streak / board hold) |
| `attack:spawn_board` | Player → `targetId` | —                                  | `{ "attackSeq": 3, "openingCell": 4, "reason": "streak6" }`                                                                         | Rare (~1–4 per match)                   |
| `match:finish`       | Player → Room       | `claimKey: "finish:<round>:<uid>"` | `{ "round": 1, "score": 4820, "held": 8, "lost": 1, "accuracyPct": 94, "bestStreak": 9, "avgReactionMs": 740, "elapsedSec": 68.4 }` | Once per player per round               |
| `match:rematch`      | Host → Room         | `claimKey: "rematch:<round>"`      | `{ "nextRound": 2, "seed": 918273645 }`                                                                                             | Once between rounds                     |

### Reconnect & Replay (`?since=seq`)

- The client stores `lastSeq` in memory. On socket drop, `js/multiplayer.js` reconnects to `/ws/mp/rooms/:roomId?since=<lastSeq>` and replays missed events from the server's 500-event ring buffer.
- During replay, the adapter **ignores stale `attack:*` events** whose `ts` is older than 10 seconds (preventing a burst of queued attacks on tab resume), applies any `match:finish` records to the rival scoreboard, and resumes 1 Hz `state:summary` broadcasts.
- If a player's tab was hidden (`visibilitychange`), multiplayer disables auto-pause (`src/main.js:580`) so the shared match clock cannot be stalled by tab-switching; missed turns simply trigger the existing `_handleTimeout()` `AUTO!` move.

---

## 6. Client Integration Plan

### Files to Add / Modify

1. **Add `games/tic-tac-mole/src/rng.js`** (~20 lines): Zero-dep `createSeededRng(seed)` (`mulberry32`) + `deriveSubSeed(seed, salt)`.
2. **Modify `games/tic-tac-mole/src/game/state.js`**:
   - Accept `{ rng, onEvent }` in `GameState` constructor and `startMatch({ seed, multiplayer })`.
   - Replace the 5 `Math.random()` calls (`_pickOpponentGlyph`, `_initPreviewGrid`, `startMatch`, `_spawnNextMole`, `_handleTimeout`) with `this.rng()` and pass `this.rng` into `pickAiMove(chosen.cells, aiDiff, this.rng)`.
   - Add `queueClockSurge({ factor, turns, scrambleGlyphs })` (applies multiplier in `_computeNextTurnDurationMs()`) and `reopenHeldBoard(openingCell)` (flips one `'draw'` board back to `'active'` with `openingCell`, triggers `effects.spawnCallout(..., 'RE-OPENED!')` and `audio.sfx.playTimeout()`).
   - Skip `_saveHighScore()` when `this.multiplayerActive` is true.
3. **Add `games/tic-tac-mole/src/multiplayer.js`** (~90 lines): Registers with `window.CognotikMultiplayer`, manages rival roster state, 1 Hz `state:summary` timer, target selection, and incoming attack queue.
4. **Modify `games/tic-tac-mole/src/main.js`**:
   - Guard line 616: only auto-start on `bootParams.get('autostart') === '1'` (NOT `bootParams.has('room')`); when `?room=` is present, show the waiting lobby overlay until `match:start` arrives.
   - Guard `visibilitychange` auto-pause (`L580`) and manual Pause (`#btn-pause`, `P`, `Esc`) while a multiplayer match is active.
   - Pass `{ game, applyUrlSettings, syncOverlay }` to `initMultiplayer(...)`.
5. **Modify `games/tic-tac-mole/index.html` & `style.css`**:
   - Add `<div id="mp-rival-strip" class="mp-rival-strip" hidden aria-live="polite"></div>` inside `.arena-shell` directly above `.stage-wrap` (keeps `.topbar` uncluttered and preserves `var(--cognotik-safe-left, 0px)` `<cognotik-game-bar>` clearance).
   - Style rival cards strictly with existing ThemeCAD tokens (`--color-surface-1`, `--color-border`, `--color-slot-1..4`, `--color-danger`, `--color-success`, `--color-accent`).

### Adapter Sketch (`src/multiplayer.js`)

```js
export function initMultiplayer({ game, syncOverlay, renderRivals }) {
  if (!window.CognotikMultiplayer) return null;
  let activeMode = 'vs-attack';
  let round = 1;
  const rivals = new Map();

  window.CognotikMultiplayer.registerGame({
    gameId: 'tic-tac-mole',
    modes: [
      { id: 'vs-attack', label: 'Parallel Attack', minPlayers: 2, maxPlayers: 4 },
      { id: 'seeded-race', label: 'Seeded Sprint', minPlayers: 2, maxPlayers: 8 },
    ],
    getSettings: () => ({
      grid: game.signatureGridSize,
      clock: game.turnSeconds,
      glyphs: game.glyphMode,
    }),
    applyRoomConfig: ({ settings, seed, mode }) => {
      activeMode = mode;
      game.setClassicMode(false);
      game.setGridSize(settings.grid);
      game.setTurnSeconds(settings.clock);
      game.setGlyphMode(settings.glyphs);
      game.prepareMultiplayerMatch({ seed, mode }); // renders seeded preview, awaits match:start
      syncOverlay(game);
    },
    onPresence: (players) => {
      rivals.clear();
      for (const p of players) rivals.set(p.uid, p);
      renderRivals(rivals);
    },
    onEvent: (ev) => {
      if (ev.type === 'match:start') {
        round = ev.payload.round;
        game.startMatch({ seed: game.mpSeed, multiplayer: true });
      } else if (ev.type === 'state:summary') {
        rivals.set(ev.senderId, { ...rivals.get(ev.senderId), ...ev.payload });
        renderRivals(rivals);
      } else if (activeMode === 'vs-attack' && ev.targetId === window.CognotikMultiplayer.selfId) {
        if (ev.type === 'attack:speed_up') game.queueClockSurge(ev.payload);
        if (ev.type === 'attack:spawn_board') game.reopenHeldBoard(ev.payload.openingCell);
      } else if (ev.type === 'match:finish') {
        rivals.set(ev.senderId, { ...rivals.get(ev.senderId), done: true, result: ev.payload });
        renderRivals(rivals);
      }
    },
  });
}
```

---

## 7. Edge Cases & Verification

### Edge Cases

- **Disconnect / Tab Close:** Other players continue uninterrupted; the disconnected player's card dims in `#mp-rival-strip` and is excluded from `attack:*` targeting. If they reconnect within 900s via `?since=seq`, they resume their local board (or spectate the final podium if the round ended).
- **Host Leaves:** Server promotes the next connected player in `RoomInner.players` as host for `match:rematch` / `match:start`; active rounds require zero host authority once started.
- **Race Conditions:** `match:start` and `match:finish` use atomic `claimKey` (`start:<round>`, `finish:<round>:<uid>`) so double-clicks or reconnect replays cannot double-start or overwrite a player's finish record (`409` ignored client-side).
- **Simultaneous Attacks:** Multiple incoming `attack:speed_up` events stack duration (capped at **4 turns** max) rather than compounding the multiplier below `minMs` (650 ms), preventing unwinnable 50 ms fuses.
- **Single-Player Offline Isolation:** If `window.CognotikMultiplayer` is absent or `?room=` is not in the URL, `src/multiplayer.js` is a no-op, `GameState` uses `Math.random()`, Pause/`visibilitychange` auto-pause work normally, and `localStorage` high scores remain intact.

### 2-Player Playwright E2E Test Plan (`tests/multiplayer.spec.js`)

Using two isolated `browser.newContext()` pages (`hostPage`, `guestPage`) against a local Rust relay (or mocked `/api/mp/*` + `/ws/mp/*` route fixture):

1. **Room Join & Deterministic Seed Sync:** `hostPage` creates a `vs-attack` room (`grid=4`, `clock=3.0`) and opens the generated `?grid=4&clock=3.0&room=...` URL on `guestPage`. Assert neither page auto-starts before `match:start`, and once started, `window.__ticTacMole.game.boards.map(b => b.openingCell)` is **deep-equal** on both pages.
2. **Live Rival Telemetry:** `hostPage` plays 2 optimal moves (via `evaluatePlayerMove` on `activeBoardIndex`); assert `guestPage`'s `#mp-rival-strip` displays the host's updated score within 2 seconds.
3. **Parallel Attack Delivery:** `hostPage` chains 4 optimal moves to trigger `attack:speed_up`; assert `guestPage` receives the surge (`turnDurationMs` reduced by 20%, floored at `minMs`) and renders the attack callout with zero console/page errors.
4. **Match Finish & Offline Regression:** Both pages resolve all 4 boards; assert both display identical podium standings (`match:finish` deduplicated) and that a third context opening `/` without `?room=` still passes the existing `tests/game.spec.js` offline suite.
