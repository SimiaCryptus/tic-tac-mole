# Tic-Tac-Mole

**Defend 4, 9, or 16 parallel Tic-Tac-Toe boards at once against a perfect minimax AI that pops up wherever you least expect it.**

## What is this?

Tic-Tac-Mole puts a grid of Tic-Tac-Toe boards in front of you — choose a **2×2 (4 boards)**, **3×3 (9 boards)**, or **4×4 (16 boards)** arena — and drops your opening `X` onto a random square of every board the moment a match begins.

Then the Whack-a-Mole loop kicks in. A 100% perfect minimax AI pops up on one random active board, places its mark, and lights up a perimeter countdown fuse around that board. You have until the clock runs out — anywhere from a relaxed **10.0 seconds** down to a frantic **1.0-second** blitz — to click an empty square or tap a cell key and answer the threat.

If the fuse reaches zero before you move, the game fires an automatic random reply (`AUTO!`) on your behalf. Against a perfect opponent, a random square almost always opens the door to a breach.

Because the minimax AI never makes a mistake, you cannot beat it outright. Instead, your goal is to **Hold** every board to a draw — the game-theoretic best possible result — while chaining optimal, fast replies for streak multipliers and a **Perfect Hold** match bonus.

## The idea in brief

Classic Tic-Tac-Toe is famously solved: with two attentive players on a single 3×3 board, every game ends in a draw. Tic-Tac-Mole keeps that familiar, solved ruleset completely intact, pairs you against an unbeatable minimax solver, and attacks your *attention* instead.

Context-switching across up to sixteen simultaneous boards turns simple three-in-a-row tactics into a genuine speed-chess reflex test. Every board starts from a different random opening `X`, every pop-up forces a fresh read of immediate threats and forks, and the turn clock tightens slightly as the match progresses.

## Why it's interesting

- **Solved game, unsolved pressure.** Every move you make is evaluated in real time against the full minimax tree. Find an optimal reply to build your streak and earn `FLASH!` speed bonuses; slip up with a `BLUNDER` and watch the AI immediately punish the opening.

- **Continuous speed-chess clock.** Instead of rigid easy/medium/hard buckets, a smooth **Timing Difficulty** slider lets you tune the turn fuse in 0.1-second increments from **10.0s (Relaxed)** through **Casual**, **Standard (3.0s)**, and **Fast**, all the way down to **1.0s (Blitz)**.

- **Classic or Random opponent glyphs.** Play with traditional `○` marks, or switch **Opponent Glyph** mode to **Random (`○ △ □`)** so each AI move picks a different geometric shape. The rules stay identical, but scanning a 4×4 wall of boards becomes a fresh visual recognition challenge.

- **Reactive color and adaptive synth audio.** Optimal streaks, board holds, and low-clock urgency smoothly shift the arena's perceptual OKLab palette across curated biomes while driving a live procedural synthesizer soundtrack whose stereo pan and pitch track whichever board just popped up.

## Who might enjoy this

- Players who think Tic-Tac-Toe is "too easy" and want to see how their pattern recognition holds up across 16 simultaneous boards at 1.5 seconds per move.

- Fans of bullet and blitz chess, rhythm-adjacent arcade games, and Whack-a-Mole multitasking challenges.

- Quick-session players chasing a clean 100% accuracy **Perfect Hold**, a high streak multiplier, and a new personal best in just a couple of minutes.

- Anyone who enjoys dialing in custom difficulty settings and sending a specific challenge link to friends.

## Playing a game

Before pressing **Start Match** (or `Enter` / `Space`), pick your board count (**4**, **9**, or **16**), dial in the **Timing Difficulty** slider (**10.0s** to **1.0s**), and choose **Classic (`○`)** or **Random (`○ △ □`)** opponent glyphs.

- **Mouse or Touch:** Click or tap any empty cell on the highlighted active board before the perimeter fuse runs out.

- **Keyboard:** Press `1–9` or the 3×3 grid cluster `QWE` / `ASD` / `ZXC` to play directly into the matching cell of the active board. Press `P` or `Esc` at any time to pause and resume.

- **Scoring & Callouts:** Optimal moves build your streak multiplier (with `FLASH!` bonuses for fast replies). Holding a board to a draw awards **+300**, and holding every board in the arena without a single breach awards a **Perfect Hold** bonus.

- **Sound & Spectrum:** Use **Sound** in the top bar to mute or unmute, **Synth** to open the live adaptive soundtrack drawer, and **Spectrum** to switch palettes or lock automatic color drift.

Your board count, timing clock, glyph mode, and theme-lock settings are stored directly in the URL, so any challenge setup can be bookmarked or shared in a single click. Everything runs natively in the browser with zero installs.
