import {
  check,
  compile,
  locator,
  rat,
  eq,
  sub,
  toNumber,
  AudioEngine,
} from '../../vendor/tartlet-player.mjs';

/**
 * Procedural Tartlet SFX Engine for Tic-Tac-Mole.
 * Zero audio files — pure Web Audio synthesis with category cooldowns,
 * sliding-window polyphony cap, cached Tartlet pattern stingers, and
 * sustained timer-urgency hum.
 */

const OPTS = { documentId: 'tic-tac-mole-sfx', blobIndex: '0' };
const SCALE_NOTES = [59, 61, 62, 64, 66, 67, 70, 71, 73, 74, 76, 78, 79, 82];

const CATEGORY_COOLDOWNS_MS = {
  molePop: 40,
  move: 30,
  timeout: 60,
  opening: 25,
  tick: 90,
};

const VOICE_WINDOW_MS = 250;
const MAX_VOICES_PER_WINDOW = 10;

export const BOARD_TIMBRES = [
  {
    name: 'marimba',
    controls: { s: 'sine', fm: 0.65, fmh: 4, peak: 6, peakfreq: 920, peakq: 2.4 },
    env: { attack: 0.002, decay: 0.11, sustain: 0.04, release: 0.12 },
    gain: 0.3,
  },
  {
    name: 'kalimba',
    controls: { s: 'sine', fm: 0.9, fmh: 5.4, peak: 5, peakfreq: 1350, peakq: 2.8 },
    env: { attack: 0.002, decay: 0.13, sustain: 0.02, release: 0.15 },
    gain: 0.29,
  },
  {
    name: 'glass',
    controls: { s: 'triangle', timbre: 'glass', peak: 4, peakfreq: 2800, peakq: 2.0 },
    env: { attack: 0.003, decay: 0.12, sustain: 0.08, release: 0.18 },
    gain: 0.27,
  },
  {
    name: 'steelpan',
    controls: { s: 'sine', fm: 1.45, fmh: 2, peak: 5, peakfreq: 1600, peakq: 2.2 },
    env: { attack: 0.002, decay: 0.13, sustain: 0.06, release: 0.15 },
    gain: 0.28,
  },
  {
    name: 'harpsichord',
    controls: { s: 'square', pw: 0.2, peak: 4, peakfreq: 1150, peakq: 1.8 },
    env: { attack: 0.002, decay: 0.09, sustain: 0.04, release: 0.11 },
    gain: 0.24,
  },
  {
    name: 'vibraphone',
    controls: { s: 'sine', fm: 2.0, fmh: 3.5, trem: 6, tremdepth: 0.3 },
    env: { attack: 0.002, decay: 0.16, sustain: 0.05, release: 0.2 },
    gain: 0.26,
  },
];

export class SfxEngine {
  constructor(player = null) {
    this.player = player;
    this.engine = null;
    this.muted = false;
    this.volume = 0.85;
    this._cache = new Map();
    this._humActive = false;
    this._humVoiceId = 'timer-urgency-hum';
    this._lastCategoryMs = new Map();
    this._voiceTimestamps = [];
  }

  async unlock() {
    if (!this.engine) {
      this.engine = await AudioEngine.create();
    }
    if (this.engine?.ctx && this.engine.ctx.state === 'suspended') {
      await this.engine.ctx.resume();
    }
    return this.engine;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopTimerHum();
    }
  }

  setVolume(volume) {
    const n = Number(volume);
    if (!Number.isFinite(n)) return;
    this.volume = Math.max(0, Math.min(1, n));
    if (this.volume <= 0.01) {
      this.stopTimerHum();
    }
  }

  _nowMs() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  _pruneVoiceWindow(nowMs) {
    const cutoff = nowMs - VOICE_WINDOW_MS;
    while (this._voiceTimestamps.length > 0 && this._voiceTimestamps[0] < cutoff) {
      this._voiceTimestamps.shift();
    }
  }

  _canPlayCategory(category, priority = false) {
    const nowMs = this._nowMs();
    const cooldown = CATEGORY_COOLDOWNS_MS[category] ?? 0;
    if (cooldown > 0) {
      const prev = this._lastCategoryMs.get(category) ?? -Infinity;
      if (nowMs - prev < cooldown) return false;
    }
    this._pruneVoiceWindow(nowMs);
    if (!priority && this._voiceTimestamps.length >= MAX_VOICES_PER_WINDOW) {
      return false;
    }
    if (cooldown > 0) {
      this._lastCategoryMs.set(category, nowMs);
    }
    return true;
  }

  _hasHeadroom(maxActive = 6) {
    this._pruneVoiceWindow(this._nowMs());
    return this._voiceTimestamps.length < maxActive;
  }

  _triggerVoice(controls, dur = 0.15, delayOffset = 0, priority = false) {
    if (this.muted || !this.engine || this.volume <= 0.01) return;
    const nowMs = this._nowMs();
    this._pruneVoiceWindow(nowMs);
    if (!priority && this._voiceTimestamps.length >= MAX_VOICES_PER_WINDOW) return;

    this._voiceTimestamps.push(nowMs);
    const now = this.engine.ctx.currentTime + 0.006 + delayOffset;
    const gain = Math.min(0.65, (controls.gain ?? 0.25) * this.volume);
    const normalized = { ...controls, gain };
    if (typeof normalized.note === 'number') {
      normalized.note = { kind: 'midi', value: normalized.note };
    }
    this.engine.play(normalized, now, dur);
  }

  _playPattern(source, gainScale = 1) {
    if (this.muted || !this.engine || this.volume <= 0.01) return;
    let compiled = this._cache.get(source);
    if (!compiled) {
      const r = check(source, OPTS);
      if (!r.program) return;
      const program = compile(r.program, { locate: locator(source), ...OPTS });
      const cps = toNumber(r.program.settings.cps);
      compiled = { program, cps };
      this._cache.set(source, compiled);
    }

    const now = this.engine.ctx.currentTime + 0.01;
    const { program, cps } = compiled;
    const events = program.query({ begin: rat(0), end: rat(1) }, { provenance: false }).events;
    for (const ev of events) {
      if (!ev.whole || !eq(ev.whole.begin, ev.part.begin)) continue;
      const at = now + toNumber(ev.whole.begin) / cps;
      const dur = toNumber(sub(ev.whole.end, ev.whole.begin)) / cps;
      const val = {
        ...ev.value,
        gain: Math.min(0.65, (ev.value.gain ?? 0.28) * this.volume * gainScale),
      };
      this.engine.play(val, at, dur);
    }
  }

  /**
   * AI "Mole" pops up on a board: snappy pitched wood-pop panned to board column.
   */
  playMolePop({ colNorm = 0.5, rowNorm = 0.5, boardIndex = 0 } = {}) {
    if (!this._canPlayCategory('molePop')) return;
    const pan = 0.14 + Math.max(0, Math.min(1, colNorm)) * 0.72;
    const rowLift = Math.round((1 - Math.max(0, Math.min(1, rowNorm))) * 4);
    const midi = SCALE_NOTES[(rowLift + (boardIndex % 3)) % SCALE_NOTES.length];
    this._triggerVoice(
      {
        note: midi,
        s: 'sine',
        fm: 1.5,
        fmh: 2.5,
        penv: 10,
        pdecay: 0.055,
        lpf: 2400,
        attack: 0.002,
        decay: 0.08,
        sustain: 0.02,
        release: 0.09,
        pan,
        room: 0.2,
        gain: 0.28,
      },
      0.1
    );
    if (this._hasHeadroom(7)) {
      this._triggerVoice(
        {
          s: 'rim',
          speed: 1.2,
          pan,
          gain: 0.18,
        },
        0.05
      );
    }
  }

  /**
   * Player whacks a cell on the active board.
   */
  playPlayerMove({
    colNorm = 0.5,
    boardIndex = 0,
    optimal = true,
    streak = 1,
    speedRatio = 0.5,
  } = {}) {
    if (!this._canPlayCategory('move', !optimal)) return;
    const pan = 0.14 + Math.max(0, Math.min(1, colNorm)) * 0.72;
    const timbreDef = BOARD_TIMBRES[Math.abs(boardIndex) % BOARD_TIMBRES.length];

    if (optimal) {
      const idx = Math.min(SCALE_NOTES.length - 1, Math.max(0, (streak - 1) % SCALE_NOTES.length));
      const midi = SCALE_NOTES[idx] + (speedRatio > 0.65 ? 12 : 0);
      this._triggerVoice(
        {
          note: midi,
          ...timbreDef.controls,
          lpf: Math.min(5400, 1400 + streak * 240 + speedRatio * 1200),
          attack: timbreDef.env.attack,
          decay: timbreDef.env.decay,
          sustain: timbreDef.env.sustain,
          release: timbreDef.env.release,
          pan,
          room: 0.22 + Math.min(0.3, streak * 0.025),
          gain: timbreDef.gain,
        },
        0.14
      );
      if (speedRatio > 0.6 && this._hasHeadroom(6)) {
        this._triggerVoice(
          {
            note: midi + 7,
            s: 'triangle',
            timbre: 'glass',
            attack: 0.002,
            decay: 0.08,
            sustain: 0,
            release: 0.11,
            pan: 1 - pan,
            room: 0.32,
            gain: 0.15,
          },
          0.1,
          0.022
        );
      }
    } else {
      // Blunder: subtle detuned warning buzz
      this._triggerVoice(
        {
          note: 46,
          s: 'sawtooth',
          detune: 24,
          lpf: 980,
          lpq: 5,
          attack: 0.004,
          decay: 0.12,
          sustain: 0.05,
          release: 0.14,
          pan,
          room: 0.25,
          gain: 0.26,
        },
        0.16,
        0,
        true
      );
    }
  }

  /**
   * Clock expired -> automatic random reply fired!
   */
  playTimeout({ colNorm = 0.5 } = {}) {
    if (!this._canPlayCategory('timeout', true)) return;
    const pan = 0.14 + Math.max(0, Math.min(1, colNorm)) * 0.72;
    this._triggerVoice(
      {
        note: 51,
        s: 'square',
        pw: 0.22,
        penv: -14,
        pdecay: 0.14,
        lpf: 1400,
        attack: 0.002,
        decay: 0.15,
        sustain: 0.02,
        release: 0.14,
        pan,
        room: 0.3,
        gain: 0.3,
      },
      0.18,
      0,
      true
    );
    this._triggerVoice(
      {
        s: 'white',
        crush: 6,
        hpf: 1200,
        lpf: 3400,
        attack: 0.002,
        decay: 0.09,
        sustain: 0,
        release: 0.08,
        pan,
        gain: 0.2,
      },
      0.1,
      0.02,
      true
    );
  }

  /**
   * Board resolved: 'draw' (Held!), 'player_win', or 'ai_win' (Breached!).
   */
  playBoardResolved({ outcome = 'draw', colNorm = 0.5 } = {}) {
    if (outcome === 'draw' || outcome === 'player_win') {
      this._playPattern(
        'setcpm(200/4); $: note("b4 d5 f#5 b5").s("sine").fm(1.4).fmh(2).peak(5).peakfreq(1600).attack(0.003).decay(0.14).sustain(0.04).release(0.24).room(0.45).gain(0.28);'
      );
    } else {
      const pan = 0.18 + Math.max(0, Math.min(1, colNorm)) * 0.64;
      this._triggerVoice(
        {
          note: 38,
          s: 'sawtooth',
          penv: -7,
          pdecay: 0.22,
          lpf: 850,
          lpq: 4,
          attack: 0.005,
          decay: 0.26,
          sustain: 0.04,
          release: 0.25,
          pan,
          room: 0.42,
          gain: 0.34,
        },
        0.3,
        0,
        true
      );
    }
  }

  playOpeningPing({ index = 0, colNorm = 0.5 } = {}) {
    if (!this._canPlayCategory('opening')) return;
    const midi = SCALE_NOTES[index % SCALE_NOTES.length];
    const pan = 0.15 + Math.max(0, Math.min(1, colNorm)) * 0.7;
    this._triggerVoice(
      {
        note: midi,
        s: 'triangle',
        timbre: 'glass',
        lpf: 3200,
        attack: 0.002,
        decay: 0.07,
        sustain: 0,
        release: 0.08,
        pan,
        room: 0.26,
        gain: 0.16,
      },
      0.08
    );
  }

  playMatchEnd({ perfect = false, heldRatio = 0.5 } = {}) {
    if (perfect) {
      this._playPattern(
        'setcpm(190/4); $: note("b3 d4 f#4 b4 d5 f#5 b5").s("sine").fm(1.5).fmh(2).peak(5).peakfreq(1600).lpf(3800).attack(0.004).release(0.38).room(0.52).gain(0.32);'
      );
    } else if (heldRatio >= 0.5) {
      this._playPattern(
        'setcpm(170/4); $: note("b3 d4 f#4 b4").s("triangle").timbre("bright").lpf(2600).attack(0.006).release(0.32).room(0.45).gain(0.28);'
      );
    } else {
      this._playPattern(
        'setcpm(120/4); $: note("f#3 d3 b2 f#2").s("sawtooth").timbre("reed").lpf(900).release(0.35).room(0.48).gain(0.32);'
      );
    }
  }

  updateTimerHum(urgency, colNorm = 0.5) {
    if (this.muted || !this.player || this.volume <= 0.01 || urgency < 0.65) {
      this.stopTimerHum();
      return;
    }
    const norm = Math.max(0, Math.min(1, (urgency - 0.65) / 0.35));
    const controls = {
      note: 45 + norm * 12,
      s: 'sine',
      lpf: 450 + norm * 1400,
      pan: 0.15 + Math.max(0, Math.min(1, colNorm)) * 0.7,
      room: 0.35,
      gain: Math.min(0.2, norm * 0.18 * this.volume),
    };
    if (!this._humActive) {
      if (typeof this.player.noteOn === 'function') {
        this._humActive = true;
        this.player.noteOn(this._humVoiceId, controls).catch(() => {
          this._humActive = false;
        });
      }
    } else if (typeof this.player.updateVoice === 'function') {
      this.player.updateVoice(this._humVoiceId, controls, 0.1);
    }
  }

  stopTimerHum() {
    if (this._humActive && this.player && typeof this.player.noteOff === 'function') {
      this.player.noteOff(this._humVoiceId);
    }
    this._humActive = false;
  }
}
