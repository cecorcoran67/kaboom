/**
 * Procedural Web Audio Engine for CANNONBALL COVE
 * Synthesizes cannonball launches, blazing flame hiss, water-barrel splashes,
 * harmonic douse chimes, broadside explosions, pirate chuckles, and fanfares.
 */
class CannonballAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.flameSource = null;
    this.flameGain = null;
    this.flameFilter = null;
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
      this._initFlameLoop();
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

  _initFlameLoop() {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 3400;
    filter.Q.value = 1.9;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.flameSource = src;
    this.flameFilter = filter;
    this.flameGain = gain;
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

  setFlameIntensity(shotCount) {
    if (!this.flameGain || !this.ctx) return;
    const target = shotCount > 0 ? Math.min(0.11, 0.03 + shotCount * 0.012) : 0;
    const freq = 3200 + Math.min(2400, shotCount * 320);
    this.flameGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    this.flameFilter.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.08);
  }

  playShotDrop(wave) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // Punchy pirate cannonball toss thump
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = 195 + wave * 24;
    osc.type = "triangle";
    osc.frequency.setValueAtTime(baseFreq * 1.5, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.58, now + 0.085);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playCatch(streak, wave) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Water barrel splash & steam sizzle
    const splash = this.ctx.createBufferSource();
    splash.buffer = this.noiseBuffer;
    const splashFilter = this.ctx.createBiquadFilter();
    splashFilter.type = "bandpass";
    splashFilter.frequency.setValueAtTime(1250, now);
    splashFilter.frequency.exponentialRampToValueAtTime(3200, now + 0.16);
    splashFilter.Q.value = 1.1;

    const splashGain = this.ctx.createGain();
    splashGain.gain.setValueAtTime(0.26, now);
    splashGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    splash.connect(splashFilter);
    splashFilter.connect(splashGain);
    splashGain.connect(this.masterGain);
    splash.start(now, Math.random() * 1.2, 0.19);

    // 2. Crisp water-plop + ascending harmonic chime
    const pitchStep = Math.min(14, streak % 16);
    const freq = 392 * Math.pow(1.045, pitchStep) + wave * 12;

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * 0.74, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.2, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.13);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playExplosion(isPrimary = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = isPrimary ? 0.58 : 0.34;

    // Deep cannon broadside sub-bass impact
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = "sawtooth";
    sub.frequency.setValueAtTime(isPrimary ? 110 : 92, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + dur);

    const subFilter = this.ctx.createBiquadFilter();
    subFilter.type = "lowpass";
    subFilter.frequency.setValueAtTime(240, now);

    subGain.gain.setValueAtTime(isPrimary ? 0.44 : 0.3, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + dur + 0.02);

    // Timber + gunpowder blast noise
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = "lowpass";
    nFilter.frequency.setValueAtTime(isPrimary ? 1450 : 1050, now);
    nFilter.frequency.exponentialRampToValueAtTime(130, now + dur);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(isPrimary ? 0.46 : 0.3, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now, Math.random() * 0.8, dur + 0.02);
  }

  playCaptainLaugh() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [360, 310, 340, 275, 310, 230];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.088;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.86, t + 0.068);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1250;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  playWaveClear() {
    this._playArpeggio([523.25, 659.25, 783.99, 1046.5], 0.07, 0.16, "triangle");
  }

  playExtraBarrel() {
    this._playArpeggio([587.33, 739.99, 880, 1174.66], 0.075, 0.2, "sine");
  }

  playMilestone() {
    this._playArpeggio([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.08, 0.22, "triangle");
  }

  playGameOver() {
    this._playArpeggio([392, 349.23, 311.13, 261.63], 0.16, 0.2, "sawtooth", 900);
  }

  playIntermissionFanfare() {
    // Jaunty arcade sea-shanty intro jingle
    this._playArpeggio([392, 493.88, 587.33, 659.25, 587.33, 783.99], 0.085, 0.16, "triangle");
  }

  playBoing() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.24);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playSlideWhistle(up = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(up ? 320 : 1200, now);
    osc.frequency.exponentialRampToValueAtTime(up ? 1280 : 280, now + 0.38);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  playGiantRumble() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 180;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.35);
    gain.gain.linearRampToValueAtTime(0.28, now + 1.4);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now, 0, 2.15);
  }

  playGeyserSplash() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(2800, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.95);
    filter.Q.value = 0.9;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now, 0, 1.05);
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

window.CannonballAudio = CannonballAudio;
