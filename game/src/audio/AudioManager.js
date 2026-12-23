// NEON VELOCITY — procedural audio with Web Audio: engine hum tied to
// speed, drift screech, boost whoosh, pickup blips, countdown beeps,
// collision thud and a finish fanfare. No audio files, all synthesis.
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    // engine: sawthrough lowpass, pitch follows speed
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 400;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  updateEngine(speed01, boosting, drifting) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const pitch = 50 + speed01 * 160 + (boosting ? 60 : 0);
    this.engineOsc.frequency.setTargetAtTime(pitch, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(300 + speed01 * 900, t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.05 + speed01 * 0.1, t, 0.08);
    if (drifting) this.noise(0.1, 1800, 0.05);
  }

  blip(freq = 880, dur = 0.09, type = 'square', gain = 0.12) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur);
  }

  noise(dur = 0.2, freq = 1000, gain = 0.2) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  countdownBeep(final = false) { this.blip(final ? 1320 : 660, final ? 0.4 : 0.12, 'square', 0.15); }
  pickupGood() { this.blip(980, 0.08); this.blip(1470, 0.1); }
  pickupFuel() { this.blip(520, 0.1, 'triangle', 0.16); }
  boost() { this.noise(0.5, 900, 0.25); this.blip(220, 0.3, 'sawtooth', 0.1); }
  hit() { this.noise(0.25, 300, 0.3); this.blip(110, 0.2, 'square', 0.15); }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.blip(f, 0.18, 'square', 0.14), i * 130));
  }
  fuelOut() { this.blip(300, 0.4, 'sawtooth', 0.15); this.blip(150, 0.6, 'sawtooth', 0.15); }
}