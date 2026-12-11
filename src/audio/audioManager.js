import { defineTartletPlayer } from '../../vendor/tartlet-player.mjs';
import { SfxEngine } from './sfxEngine.js';
import { createAudioSync } from './audioSync.js';

/**
 * Coordinates the adaptive Tartlet soundtrack (`<tartlet-player>`) and procedural SfxEngine
 * for Tic-Tac-Mole. Defers Web Audio startup until the first user gesture and batches/diffs
 * parameter flushes at ~5Hz (with a 60ms urgent debounce floor for discrete events).
 */

export const MOLE_VOICES = ['Crystal Glass', 'Woody Marimba', 'Chiptune Pulse', 'Overdriven Reed'];

const PARAM_BATCH_INTERVAL = 0.2; // 5Hz steady-state batching
const PARAM_URGENT_DEBOUNCE = 0.06; // 60ms min debounce for discrete transitions
const URGENCY_HUM_INTERVAL = 0.1; // 10Hz sustained timer hum updates

function quantize(val, step) {
  return Math.round(val / step) * step;
}

export class AudioManager {
  constructor(playerElement, { onPrefsChange } = {}) {
    defineTartletPlayer();
    this.player = playerElement;
    this.sfx = new SfxEngine(playerElement);
    this._onPrefsChange = typeof onPrefsChange === 'function' ? onPrefsChange : null;
    this.unlocked = false;
    this.muted = false;
    this.musicEnabled = true;
    this.sfxMuted = false;
    this.volume = 1;
    this._sourceLoaded = false;

    this._paramAccum = 0;
    this._urgentDirty = false;
    this._humAccum = 0;
    this._lastHumUrgency = -1;

    this._voiceIndex = 0;
    this._eventBurst = 0;
    this._lastParams = null;
    this._sentParams = {};
    this._paramFlushCount = 0;
    this._prevDiscreteKey = '';

    // Smoothed global params
    this._cutoff = 1350;
    this._energy = 0.44;
    this._space = 0.26;
    this._tension = 0.2;
    this._clockGain = 0.12;

    // Smoothed foreground mole track params
    this._molePan = 0.5;
    this._moleDegree = 0;
    this._moleLpf = 2200;
    this._moleLpq = 2;
    this._moleRoom = 0.22;
    this._moleFm = 0.9;
    this._moleVib = 0;
    this._moleVibDepth = 0;
    this._moleShape = 0;
    this._moleDelay = 0.16;
    this._moleDelayFb = 0.24;
    this._moleVoices = [0.34, 0, 0, 0];
    this._streakGain = 0;

    this.audioSync = createAudioSync({
      onApply: (prefs, meta) => this._applyAudioPrefs(prefs, meta),
    });
  }

  _applyAudioPrefs(prefs, meta) {
    this.muted = Boolean(prefs.muted);
    this.musicEnabled = !(prefs.muted || prefs.musicMuted);
    this.sfxMuted = Boolean(prefs.muted || prefs.sfxMuted);
    this.volume = prefs.volume;

    this.sfx.setMuted(this.sfxMuted);
    this.sfx.setVolume(0.85 * this.volume);

    if (this.player) {
      if (!this.musicEnabled || this.volume <= 0.01) {
        if (this.player.playing) this.player.stop();
      } else if (this.unlocked && !this.player.playing) {
        this.player.play().catch(() => {});
      }
    }

    if (this._onPrefsChange) {
      this._onPrefsChange(prefs, meta);
    }
  }

  get voiceIndex() {
    return this._voiceIndex;
  }

  get paramFlushCount() {
    return this._paramFlushCount;
  }

  getActiveVoiceName() {
    return MOLE_VOICES[this._voiceIndex] || MOLE_VOICES[0];
  }

  getLastParams() {
    return this._lastParams ? { ...this._lastParams } : null;
  }

  resetVoice() {
    this._voiceIndex = 0;
    this._eventBurst = 0;
    this._urgentDirty = true;
  }

  rotateVoice() {
    this._voiceIndex = (this._voiceIndex + 1) % MOLE_VOICES.length;
    this._eventBurst = 1.0;
    this._urgentDirty = true;
  }

  async loadSoundtrack(url = './audio/soundtrack.tartlet') {
    if (this._sourceLoaded || !this.player) return;
    try {
      const resp = await fetch(url);
      if (!resp.ok) return;
      this.player.source = await resp.text();
      this._sourceLoaded = true;
      this._sentParams = {};
    } catch (err) {
      console.warn('Could not load Tartlet soundtrack:', err);
    }
  }

  async unlockAndStartMusic() {
    await this.sfx.unlock();
    this.unlocked = true;
    if (!this._sourceLoaded) {
      await this.loadSoundtrack();
    }
    if (
      !this.audioSync.isMusicMuted() &&
      this.audioSync.getVolume() > 0.01 &&
      this.player &&
      !this.player.playing
    ) {
      try {
        await this.player.play();
      } catch (err) {
        console.warn('Tartlet player play() deferred:', err);
      }
    }
  }

  toggleMute() {
    const next = this.audioSync.toggleMute();
    return next.muted;
  }

  setMuted(muted) {
    this.audioSync.set({ muted: Boolean(muted) });
  }

  update(
    dt,
    {
      playing = false,
      streak = 0,
      urgency = 0,
      activeColNorm = 0.5,
      activeRowNorm = 0.5,
      resolvedRatio = 0,
      breachRatio = 0,
    } = {}
  ) {
    if (this._eventBurst > 0) {
      this._eventBurst = Math.max(0, this._eventBurst - dt * 1.5);
    }

    if (!this.unlocked || this.muted) return;

    // Sustained urgency hum when active timer is critically low (> 0.65 urgency)
    if (playing && urgency > 0.65) {
      this._humAccum += dt;
      if (this._humAccum >= URGENCY_HUM_INTERVAL) {
        this._humAccum = 0;
        if (Math.abs(urgency - this._lastHumUrgency) > 0.03) {
          this._lastHumUrgency = urgency;
          this.sfx.updateTimerHum(urgency, activeColNorm);
        }
      }
    } else if (this._lastHumUrgency >= 0) {
      this._lastHumUrgency = -1;
      this._humAccum = 0;
      this.sfx.stopTimerHum();
    }

    const highUrgency = urgency > 0.6 ? 1 : 0;
    const streakTier = streak >= 4 ? 1 : 0;
    const discreteKey = `${playing ? 1 : 0}|${highUrgency}|${streakTier}|${this._voiceIndex}|${Math.round(activeColNorm * 4)}`;
    if (discreteKey !== this._prevDiscreteKey) {
      this._prevDiscreteKey = discreteKey;
      this._urgentDirty = true;
    }

    this._paramAccum += dt;
    const minInterval = this._urgentDirty ? PARAM_URGENT_DEBOUNCE : PARAM_BATCH_INTERVAL;
    if (this._paramAccum < minInterval || !this.player || !this.player.playing) return;
    this._paramAccum = 0;
    this._urgentDirty = false;

    // Global backing bed targets
    const targetCutoff = Math.min(4200, 1100 + streak * 220 + urgency * 1200 + resolvedRatio * 500);
    const targetEnergy = Math.min(0.92, 0.34 + streak * 0.05 + urgency * 0.22);
    const targetSpace = Math.min(0.68, 0.22 + (playing ? 0.06 : 0.2) + breachRatio * 0.22);
    const targetTension = Math.max(
      0.12,
      Math.min(0.88, 0.14 + urgency * 0.56 + breachRatio * 0.26)
    );
    const targetClockGain = playing ? Math.min(0.42, 0.08 + urgency * 0.32) : 0;

    // Foreground active mole track targets
    const clampedX = Math.max(0, Math.min(1, activeColNorm));
    const clampedY = Math.max(0, Math.min(1, activeRowNorm));
    const targetMolePan = 0.1 + clampedX * 0.8;
    const targetMoleDegree = playing
      ? Math.min(7, Math.round((1 - clampedY) * 4) + Math.min(3, Math.floor(streak / 3)))
      : 0;
    const molePly = playing && urgency > 0.58 ? 2 : 1;
    const targetMoleLpf = Math.min(
      6000,
      1650 + streak * 180 + urgency * 1500 + this._eventBurst * 900
    );
    const targetMoleLpq = 2 + urgency * 5.5;
    const targetMoleRoom = 0.2 + (streak >= 4 ? 0.16 : 0);
    const targetMoleFm = 0.85 + Math.min(1.6, streak * 0.12) + urgency * 1.1;
    const targetMoleVib = urgency > 0.55 ? 4.5 + urgency * 3.5 : 0;
    const targetMoleVibDepth = urgency > 0.55 ? 0.22 + urgency * 0.35 : 0;
    const targetMoleShape = urgency > 0.72 ? 0.25 + (urgency - 0.72) * 1.2 : 0;
    const targetMoleDelay = streak >= 4 ? 0.38 : 0.16;
    const targetMoleDelayFb = streak >= 4 ? 0.44 : 0.24;
    const targetStreakGain =
      playing && streak >= 4 ? Math.min(0.36, 0.14 + (streak - 4) * 0.03) : 0;
    const activeVoiceGain = playing
      ? Math.min(0.46, 0.3 + Math.min(0.1, streak * 0.01) + this._eventBurst * 0.07)
      : 0.14;

    const k = 0.48;
    this._cutoff += (targetCutoff - this._cutoff) * k;
    this._energy += (targetEnergy - this._energy) * k;
    this._space += (targetSpace - this._space) * k;
    this._tension += (targetTension - this._tension) * k;
    this._clockGain += (targetClockGain - this._clockGain) * 0.55;

    this._molePan += (targetMolePan - this._molePan) * 0.6;
    this._moleDegree += (targetMoleDegree - this._moleDegree) * 0.55;
    this._moleLpf += (targetMoleLpf - this._moleLpf) * k;
    this._moleLpq += (targetMoleLpq - this._moleLpq) * k;
    this._moleRoom += (targetMoleRoom - this._moleRoom) * k;
    this._moleFm += (targetMoleFm - this._moleFm) * k;
    this._moleVib += (targetMoleVib - this._moleVib) * k;
    this._moleVibDepth += (targetMoleVibDepth - this._moleVibDepth) * k;
    this._moleShape += (targetMoleShape - this._moleShape) * k;
    this._moleDelay += (targetMoleDelay - this._moleDelay) * k;
    this._moleDelayFb += (targetMoleDelayFb - this._moleDelayFb) * k;
    this._streakGain += (targetStreakGain - this._streakGain) * 0.5;

    // Snap inactive conditional DSP cleanly to 0
    if (targetClockGain === 0 && this._clockGain < 0.01) this._clockGain = 0;
    if (targetStreakGain === 0 && this._streakGain < 0.01) this._streakGain = 0;
    if (targetMoleShape === 0 && this._moleShape < 0.02) this._moleShape = 0;
    if (targetMoleVib === 0 && this._moleVib < 0.1) {
      this._moleVib = 0;
      this._moleVibDepth = 0;
    }

    for (let i = 0; i < 4; i++) {
      const targetV = i === this._voiceIndex ? activeVoiceGain : 0;
      this._moleVoices[i] += (targetV - this._moleVoices[i]) * 0.55;
      if (targetV === 0 && this._moleVoices[i] < 0.015) {
        this._moleVoices[i] = 0;
      }
    }

    const nextParams = {
      cutoff: quantize(this._cutoff, 50),
      energy: Number(quantize(this._energy, 0.02).toFixed(2)),
      space: Number(quantize(this._space, 0.02).toFixed(2)),
      tension: Number(quantize(this._tension, 0.02).toFixed(2)),
      clockGain: Number(quantize(this._clockGain, 0.02).toFixed(2)),
      molePan: Number(quantize(this._molePan, 0.04).toFixed(2)),
      moleDegree: Math.round(this._moleDegree),
      moleLpf: quantize(this._moleLpf, 50),
      moleLpq: Number(quantize(this._moleLpq, 0.5).toFixed(1)),
      moleRoom: Number(quantize(this._moleRoom, 0.02).toFixed(2)),
      molePly,
      moleFm: Number(quantize(this._moleFm, 0.1).toFixed(1)),
      moleVib: Number(quantize(this._moleVib, 0.2).toFixed(1)),
      moleVibDepth: Number(quantize(this._moleVibDepth, 0.04).toFixed(2)),
      moleShape: Number(quantize(this._moleShape, 0.05).toFixed(2)),
      moleDelay: Number(quantize(this._moleDelay, 0.02).toFixed(2)),
      moleDelayFb: Number(quantize(this._moleDelayFb, 0.02).toFixed(2)),
      moleV0: Number(quantize(this._moleVoices[0], 0.02).toFixed(2)),
      moleV1: Number(quantize(this._moleVoices[1], 0.02).toFixed(2)),
      moleV2: Number(quantize(this._moleVoices[2], 0.02).toFixed(2)),
      moleV3: Number(quantize(this._moleVoices[3], 0.02).toFixed(2)),
      streakGain: Number(quantize(this._streakGain, 0.02).toFixed(2)),
    };

    const delta = {};
    let changed = false;
    for (const key in nextParams) {
      if (this._sentParams[key] !== nextParams[key]) {
        delta[key] = nextParams[key];
        this._sentParams[key] = nextParams[key];
        changed = true;
      }
    }

    this._lastParams = nextParams;
    if (changed) {
      this._paramFlushCount += 1;
      this.player.setParams(delta);
    }
  }
}
