/**
 * Modern Procedural Web Audio Engine for KABOOM!
 * Generates sizzling fuses, water splashes, harmonic catch chimes,
 * deep chain-reaction explosions, Mad Bomber laughs, and fanfares
 * without requiring any external audio files.
 */
class KaboomAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.fuseSource = null;
    this.fuseGain = null;
    this.fuseFilter = null;
    this.muted = false;
    this.volume = 0.75;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this._createNoiseBuffer(2.0);
      this._initFuseLoop();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  _createNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _initFuseLoop() {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 5200;
    filter.Q.value = 2.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.fuseSource = src;
    this.fuseFilter = filter;
    this.fuseGain = gain;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  setVolume(vol01) {
    this.volume = Math.max(0, Math.min(1, vol01));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setFuseIntensity(bombCount) {
    if (!this.fuseGain || !this.ctx) return;
    const target = bombCount > 0 ? Math.min(0.11, 0.035 + bombCount * 0.012) : 0;
    const freq = 4600 + Math.min(2600, bombCount * 350);
    this.fuseGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    this.fuseFilter.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.08);
  }

  playBombDrop(wave) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const baseFreq = 240 + wave * 28;
    osc.type = "triangle";
    osc.frequency.setValueAtTime(baseFreq * 1.45, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, now + 0.075);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playCatch(streak, wave) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Water splash + steam hiss
    const splash = this.ctx.createBufferSource();
    splash.buffer = this.noiseBuffer;
    const splashFilter = this.ctx.createBiquadFilter();
    splashFilter.type = "bandpass";
    splashFilter.frequency.setValueAtTime(1400, now);
    splashFilter.frequency.exponentialRampToValueAtTime(3400, now + 0.14);
    splashFilter.Q.value = 1.2;

    const splashGain = this.ctx.createGain();
    splashGain.gain.setValueAtTime(0.24, now);
    splashGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    splash.connect(splashFilter);
    splashFilter.connect(splashGain);
    splashGain.connect(this.masterGain);
    splash.start(now, Math.random() * 1.2, 0.17);

    // 2. Crisp harmonic water-plop / catch chime
    const pitchStep = Math.min(14, streak % 16);
    const freq = 392 * Math.pow(1.045, pitchStep) + wave * 12;

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * 0.78, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.12);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playExplosion(isPrimary = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = isPrimary ? 0.55 : 0.32;

    // Sub-bass impact
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = "sawtooth";
    sub.frequency.setValueAtTime(isPrimary ? 118 : 96, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + dur);

    const subFilter = this.ctx.createBiquadFilter();
    subFilter.type = "lowpass";
    subFilter.frequency.setValueAtTime(260, now);

    subGain.gain.setValueAtTime(isPrimary ? 0.42 : 0.28, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + dur + 0.02);

    // Explosion roar noise
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = "lowpass";
    nFilter.frequency.setValueAtTime(isPrimary ? 1500 : 1100, now);
    nFilter.frequency.exponentialRampToValueAtTime(140, now + dur);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(isPrimary ? 0.45 : 0.3, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now, Math.random() * 0.8, dur + 0.02);
  }

  playBomberLaugh() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [420, 350, 390, 310, 350, 260];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.88, t + 0.065);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1400;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.072);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.075);
    });
  }

  playWaveClear() {
    this._playArpeggio([523.25, 659.25, 783.99, 1046.5], 0.07, 0.16, "triangle");
  }

  playExtraBucket() {
    this._playArpeggio([587.33, 739.99, 880, 1174.66], 0.075, 0.2, "sine");
  }

  playMilestone() {
    this._playArpeggio([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.08, 0.22, "triangle");
  }

  playGameOver() {
    this._playArpeggio([392, 349.23, 311.13, 261.63], 0.16, 0.2, "sawtooth", 900);
  }

  _playArpeggio(freqs, stepSec, vol, type = "triangle", lowpassHz = 4000) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    freqs.forEach((f, i) => {
      const t = now + i * stepSec;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, t);

      filter.type = "lowpass";
      filter.frequency.value = lowpassHz;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 1.9);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + stepSec * 2);
    });
  }
}

window.KaboomAudio = KaboomAudio;
