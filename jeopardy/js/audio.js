/**
 * Zero-dependency Web Audio synthesizer for subtle classroom game cues.
 * Lazily initializes AudioContext on first user interaction.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
  }

  _ensureContext() {
    if (!this.enabled) return null;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone(freq, startOffset, duration, type = 'sine', peakGain = 0.08) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playOpen() {
    this._tone(523.25, 0, 0.1, 'triangle', 0.06);
  }

  playReveal() {
    this._tone(587.33, 0, 0.09, 'sine', 0.06);
    this._tone(783.99, 0.07, 0.14, 'sine', 0.07);
  }

  playCorrect() {
    this._tone(523.25, 0, 0.12, 'triangle', 0.08);
    this._tone(659.25, 0.08, 0.14, 'triangle', 0.08);
    this._tone(783.99, 0.16, 0.24, 'triangle', 0.09);
  }

  playWrong() {
    this._tone(220, 0, 0.16, 'sawtooth', 0.05);
    this._tone(164.81, 0.14, 0.24, 'sawtooth', 0.05);
  }

  playTimerEnd() {
    this._tone(440, 0, 0.14, 'square', 0.05);
    this._tone(440, 0.18, 0.14, 'square', 0.05);
    this._tone(349.23, 0.36, 0.28, 'square', 0.05);
  }

  playFanfare() {
    this._tone(523.25, 0, 0.14, 'triangle', 0.08);
    this._tone(659.25, 0.12, 0.14, 'triangle', 0.08);
    this._tone(783.99, 0.24, 0.14, 'triangle', 0.08);
    this._tone(1046.5, 0.36, 0.42, 'triangle', 0.1);
  }
}

export const sound = new SoundEngine();
