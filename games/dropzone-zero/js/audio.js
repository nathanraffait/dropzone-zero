// Procedural Web Audio API sound engine (zero external audio files needed)
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._createNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _createNoiseBuffer() {
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sr * 1.2, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _gain(vol = 0.2) {
    const g = this.ctx.createGain();
    g.gain.value = vol;
    g.connect(this.ctx.destination);
    return g;
  }

  _noiseBurst({ vol = 0.2, dur = 0.12, filterFreq = 1200, filterType = 'bandpass', q = 1.0 }) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = q;

    const g = this._gain(vol);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  _tone({ type = 'triangle', freq = 440, endFreq = null, vol = 0.15, dur = 0.1 }) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    const g = this._gain(vol);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playShot(kind, volumeScale = 1) {
    if (this.muted || !this.ctx || volumeScale <= 0.04) return;
    const v = Math.min(1, volumeScale);
    switch (kind) {
      case 'pistol':
        this._noiseBurst({ vol: 0.22 * v, dur: 0.09, filterFreq: 1800, q: 0.9 });
        this._tone({ type: 'triangle', freq: 240, endFreq: 75, vol: 0.16 * v, dur: 0.08 });
        break;
      case 'smg':
        this._noiseBurst({ vol: 0.16 * v, dur: 0.06, filterFreq: 2300, q: 1.2 });
        this._tone({ type: 'square', freq: 290, endFreq: 110, vol: 0.07 * v, dur: 0.05 });
        break;
      case 'shotgun':
        this._noiseBurst({ vol: 0.36 * v, dur: 0.24, filterFreq: 850, filterType: 'lowpass' });
        this._tone({ type: 'sawtooth', freq: 140, endFreq: 38, vol: 0.26 * v, dur: 0.2 });
        break;
      case 'ar':
        this._noiseBurst({ vol: 0.22 * v, dur: 0.11, filterFreq: 1500, q: 0.8 });
        this._tone({ type: 'triangle', freq: 210, endFreq: 68, vol: 0.14 * v, dur: 0.09 });
        break;
      case 'sniper':
        this._noiseBurst({ vol: 0.42 * v, dur: 0.34, filterFreq: 1200, filterType: 'lowpass' });
        this._tone({ type: 'sawtooth', freq: 380, endFreq: 42, vol: 0.28 * v, dur: 0.28 });
        break;
      case 'crossbow':
        this._noiseBurst({ vol: 0.1 * v, dur: 0.06, filterFreq: 3200, filterType: 'highpass' });
        this._tone({ type: 'sine', freq: 520, endFreq: 180, vol: 0.12 * v, dur: 0.09 });
        break;
      case 'rocket':
        this._noiseBurst({ vol: 0.34 * v, dur: 0.42, filterFreq: 600, filterType: 'lowpass' });
        this._tone({ type: 'sawtooth', freq: 180, endFreq: 65, vol: 0.22 * v, dur: 0.36 });
        break;
      case 'melee':
        this._noiseBurst({ vol: 0.14 * v, dur: 0.09, filterFreq: 1400, q: 2.0 });
        this._tone({ type: 'sine', freq: 300, endFreq: 120, vol: 0.08 * v, dur: 0.07 });
        break;
    }
  }

  playExplosion(volumeScale = 1) {
    if (this.muted || !this.ctx || volumeScale <= 0.04) return;
    const v = Math.min(1, volumeScale);
    this._noiseBurst({ vol: 0.5 * v, dur: 0.65, filterFreq: 420, filterType: 'lowpass' });
    this._tone({ type: 'sawtooth', freq: 110, endFreq: 24, vol: 0.36 * v, dur: 0.55 });
  }

  playHit(crit = false) {
    if (this.muted || !this.ctx) return;
    this._tone({ type: 'triangle', freq: crit ? 1100 : 760, endFreq: crit ? 600 : 420, vol: 0.12, dur: 0.06 });
  }

  playKill() {
    if (this.muted || !this.ctx) return;
    this._tone({ type: 'triangle', freq: 523, endFreq: 523, vol: 0.15, dur: 0.08 });
    setTimeout(() => this._tone({ type: 'triangle', freq: 784, endFreq: 1046, vol: 0.16, dur: 0.16 }), 65);
  }

  playPickup() {
    if (this.muted || !this.ctx) return;
    this._tone({ type: 'sine', freq: 580, endFreq: 920, vol: 0.09, dur: 0.09 });
  }

  playBuild(material = 'wood') {
    if (this.muted || !this.ctx) return;
    if (material === 'metal') {
      this._tone({ type: 'square', freq: 240, endFreq: 150, vol: 0.1, dur: 0.08 });
      this._noiseBurst({ vol: 0.12, dur: 0.06, filterFreq: 2200 });
    } else {
      this._tone({ type: 'triangle', freq: 165, endFreq: 90, vol: 0.14, dur: 0.09 });
      this._noiseBurst({ vol: 0.1, dur: 0.07, filterFreq: 700, filterType: 'lowpass' });
    }
  }

  playHarvest(material = 'wood') {
    if (this.muted || !this.ctx) return;
    this._tone({
      type: material === 'metal' ? 'square' : 'triangle',
      freq: material === 'metal' ? 380 : 180,
      endFreq: 95,
      vol: 0.08,
      dur: 0.06,
    });
  }

  playReload() {
    if (this.muted || !this.ctx) return;
    this._tone({ type: 'square', freq: 340, endFreq: 240, vol: 0.06, dur: 0.05 });
  }

  playDash() {
    if (this.muted || !this.ctx) return;
    this._noiseBurst({ vol: 0.16, dur: 0.16, filterFreq: 900, q: 0.8 });
  }

  playHeal() {
    if (this.muted || !this.ctx) return;
    this._tone({ type: 'sine', freq: 440, endFreq: 660, vol: 0.1, dur: 0.18 });
    setTimeout(() => this._tone({ type: 'sine', freq: 660, endFreq: 880, vol: 0.1, dur: 0.2 }), 110);
  }

  playDoor() {
    if (this.muted || !this.ctx) return;
    this._tone({ type: 'triangle', freq: 210, endFreq: 130, vol: 0.1, dur: 0.09 });
  }

  playAirdrop() {
    if (this.muted || !this.ctx) return;
    this._tone({ type: 'sine', freq: 440, endFreq: 440, vol: 0.11, dur: 0.18 });
    setTimeout(() => this._tone({ type: 'sine', freq: 587, endFreq: 587, vol: 0.11, dur: 0.24 }), 180);
  }

  playVictory() {
    if (this.muted || !this.ctx) return;
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this._tone({ type: 'triangle', freq: f, endFreq: f, vol: 0.15, dur: 0.26 }), i * 110);
    });
  }
}

export const audio = new AudioEngine();
