// Procedural sound, no files: a puttering engine, wind over the wires, a
// stall horn, success chimes and the thump of an arrival. Everything is
// synthesised with WebAudio and starts on the first user gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.hornUntil = 0;
  }

  // Must be called from a click or key press at least once.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows RPM.
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    engineFilter.connect(this.engineGain).connect(this.master);
    this.engineFilter = engineFilter;
    this.engineOsc = [];
    for (const detune of [0, 7, -5]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;
      osc.detune.value = detune;
      osc.connect(engineFilter);
      osc.start();
      this.engineOsc.push(osc);
    }

    // Wind: filtered noise, loudness follows airspeed.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const windSource = ctx.createBufferSource();
    windSource.buffer = noise;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSource.connect(windFilter).connect(this.windGain).connect(this.master);
    windSource.start();
    this.noiseBuffer = noise;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  // Called every frame with the plane's state.
  update(rpm, speed, stalled, t) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const freq = 42 + rpm * 96;
    for (const osc of this.engineOsc) osc.frequency.setTargetAtTime(freq, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 900, now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.015 + rpm * 0.075, now, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.16, Math.max(0, (speed - 18) / 420)), now, 0.15);
    if (stalled && t > this.hornUntil) {
      this.hornUntil = t + 0.55;
      this.tone(740, 0.32, 'square', 0.045);
    }
  }

  tone(freq, seconds, type = 'sine', gain = 0.12, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(g).connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  // A little major arpeggio that climbs as the mission progresses.
  chime(step = 1) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5];
    const base = scale[Math.min(step, scale.length) - 1] || 523.25;
    this.tone(base, 0.5, 'sine', 0.14);
    this.tone(base * 1.5, 0.55, 'sine', 0.1, 0.09);
    this.tone(base * 2, 0.7, 'triangle', 0.08, 0.18);
  }

  thud(hardness = 0.5) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 160 + hardness * 240;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25 + hardness * 0.4, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    source.connect(filter).connect(g).connect(this.master);
    source.start();
    source.stop(ctx.currentTime + 0.45);
  }

  click() {
    this.tone(1150, 0.07, 'triangle', 0.07);
  }
}
