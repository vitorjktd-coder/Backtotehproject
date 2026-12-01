const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function midi(n) {
  return 440 * Math.pow(2, (n - 69) / 12);
}

export class RaceAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.master = null;
    this.engineBus = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.osc = [];
    this.noiseBuffer = null;
    this.windGain = null;
    this.tireGain = null;
    this.exhaustGain = null;
    this.musicGain = null;
    this.musicTimer = null;
    this.nextNote = 0;
    this.step = 0;
    this.musicIntensity = 0.55;
    this.lastShift = 0;
    this.lastCrash = 0;
    this.lastPop = 0;
  }

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.72;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 14;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    master.connect(comp);
    comp.connect(ctx.destination);
    this.master = master;

    // Shared noise source.
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    // ---- Engine ----
    const engineBus = ctx.createGain();
    engineBus.gain.value = 0.7;
    this.engineBus = engineBus;

    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 2.8) * 0.8;
    }
    shaper.curve = curve;
    shaper.oversample = '2x';

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    filter.Q.value = 5;
    this.engineFilter = filter;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    this.engineGain = gain;

    shaper.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    engineBus.connect(shaper);

    const specs = [
      { type: 'sawtooth', detune: 0, mul: 1, gain: 0.38 },
      { type: 'sawtooth', detune: 9, mul: 1.003, gain: 0.22 },
      { type: 'square', detune: -7, mul: 0.5, gain: 0.18 },
      { type: 'sine', detune: 0, mul: 0.25, gain: 0.32 },
    ];
    for (const spec of specs) {
      const o = ctx.createOscillator();
      o.type = spec.type;
      o.frequency.value = 52 * spec.mul;
      o.detune.value = spec.detune;
      const g = ctx.createGain();
      g.gain.value = spec.gain;
      o.connect(g);
      g.connect(engineBus);
      o.start();
      this.osc.push({ o, g, spec });
    }

    // Exhaust rumble.
    const exhaust = ctx.createBufferSource();
    exhaust.buffer = buf;
    exhaust.loop = true;
    const exFilter = ctx.createBiquadFilter();
    exFilter.type = 'lowpass';
    exFilter.frequency.value = 190;
    const exGain = ctx.createGain();
    exGain.gain.value = 0.0;
    exhaust.connect(exFilter);
    exFilter.connect(exGain);
    exGain.connect(engineBus);
    exhaust.start();
    this.exhaustGain = exGain;

    // Wind.
    const wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'highpass';
    windFilter.frequency.value = 780;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    wind.start();
    this.windGain = windGain;

    // Tyres / road noise.
    const tire = ctx.createBufferSource();
    tire.buffer = buf;
    tire.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1350;
    tireFilter.Q.value = 0.55;
    const tireGain = ctx.createGain();
    tireGain.gain.value = 0;
    tire.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(master);
    tire.start();
    this.tireGain = tireGain;

    // Music bus.
    const musicGain = ctx.createGain();
    musicGain.gain.value = 0.0;
    musicGain.connect(master);
    this.musicGain = musicGain;

    this.ready = true;
    this.startMusic();
    if (ctx.state === 'suspended') await ctx.resume();
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(muted ? 0 : 0.72, t, 0.05);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  update({ rpm = 0.2, throttle = 0, speed = 0, boost = 0, offroad = 0, braking = 0 }) {
    if (!this.ready || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const speedN = clamp(speed / 260, 0, 1);
    const rpmN = clamp(rpm, 0, 1);
    const base = 34 + rpmN * 92 + speedN * 14;

    for (const { o, spec } of this.osc) {
      o.frequency.setTargetAtTime(base * spec.mul, t, 0.035);
    }

    const cutoff = 300 + rpmN * 1550 + throttle * 700 + boost * 900;
    this.engineFilter.frequency.setTargetAtTime(cutoff, t, 0.06);
    this.engineFilter.Q.setTargetAtTime(3.4 + throttle * 3.6, t, 0.1);

    const vol = 0.045 + throttle * 0.045 + rpmN * 0.035 + boost * 0.035;
    this.engineGain.gain.setTargetAtTime(vol, t, 0.05);
    this.exhaustGain.gain.setTargetAtTime(0.015 + throttle * 0.06 + boost * 0.03, t, 0.07);

    this.windGain.gain.setTargetAtTime(speedN * speedN * 0.05 + boost * 0.035, t, 0.12);
    this.tireGain.gain.setTargetAtTime(offroad * 0.075 + (braking > 0 ? speedN * 0.02 : 0), t, 0.09);

    this.musicGain.gain.setTargetAtTime(this.muted ? 0 : this.musicIntensity * 0.16, t, 0.25);
  }

  beep(freq = 440, dur = 0.1, type = 'square', vol = 0.09, slide = 0) {
    if (!this.ready || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  countdown(n) {
    if (n === 0) {
      this.beep(880, 0.28, 'square', 0.1, 220);
      this.beep(1320, 0.2, 'sawtooth', 0.05, 80);
    } else {
      this.beep(330, 0.12, 'square', 0.075, 30);
    }
  }

  shift() {
    if (!this.ready) return;
    const now = performance.now();
    if (now - this.lastShift < 110) return;
    this.lastShift = now;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.cancelScheduledValues(t);
    this.engineGain.gain.setValueAtTime(0.012, t);
    this.engineGain.gain.setTargetAtTime(0.055, t + 0.05, 0.05);
    this.noiseBurst(0.055, 900, 0.05, 0.1);
  }

  backfire() {
    if (!this.ready) return;
    const now = performance.now();
    if (now - this.lastPop < 80) return;
    this.lastPop = now;
    this.noiseBurst(0.035, 320, 0.06, 0.5);
    this.beep(70, 0.08, 'square', 0.035, -30);
  }

  crash(intensity = 1) {
    if (!this.ready) return;
    const now = performance.now();
    if (now - this.lastCrash < 260) return;
    this.lastCrash = now;
    this.noiseBurst(0.35 * intensity, 380, 0.2, 0.4);
    this.beep(48, 0.32, 'sine', 0.18 * intensity, -18);
    this.beep(92, 0.18, 'sawtooth', 0.08 * intensity, -40);
  }

  boost() {
    if (!this.ready) return;
    this.beep(220, 0.5, 'sawtooth', 0.05, 600);
    this.noiseBurst(0.45, 2200, 0.045, 0.8);
  }

  noiseBurst(dur, cutoff, vol, q = 1) {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  startMusic() {
    if (!this.ready || this.musicTimer) return;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 60);
  }

  scheduleMusic() {
    if (!this.ctx || !this.ready) return;
    const ctx = this.ctx;
    const bpm = 122;
    const stepDur = 60 / bpm / 4;
    while (this.nextNote < ctx.currentTime + 0.22) {
      this.playStep(this.step, this.nextNote, stepDur);
      this.step = (this.step + 1) % 32;
      this.nextNote += stepDur;
    }
  }

  playStep(step, t, dur) {
    if (!this.musicGain) return;
    const ctx = this.ctx;
    const out = this.musicGain;

    // Kick: 4 on the floor.
    if (step % 4 === 0) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(112, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      g.gain.setValueAtTime(0.55, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.22);
    }

    // Snare / clap.
    if (step === 4 || step === 12 || step === 20 || step === 28) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1650;
      f.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.26, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start(t, Math.random());
      src.stop(t + 0.16);
    }

    // Hats.
    if (step % 2 === 0) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 7600;
      const g = ctx.createGain();
      const accent = step % 8 === 4 ? 0.075 : 0.035;
      g.gain.setValueAtTime(accent, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start(t, Math.random());
      src.stop(t + 0.06);
    }

    // Bass line.
    const bassNotes = [33, 33, 40, 33, 36, 33, 43, 36, 33, 33, 40, 43, 36, 33, 31, 33];
    if (step % 2 === 0) {
      const n = bassNotes[(step / 2) % bassNotes.length];
      const o = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = midi(n);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(420, t);
      f.frequency.exponentialRampToValueAtTime(120, t + dur * 1.7);
      f.Q.value = 4;
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.7);
      o.connect(f);
      f.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur * 1.8);
    }

    // Sparse arp shimmer.
    if (step % 4 === 2) {
      const notes = [69, 72, 76, 79, 76, 72, 74, 77];
      const n = notes[Math.floor(step / 4) % notes.length];
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = midi(n);
      g.gain.setValueAtTime(0.032, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur * 2.4);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur * 2.6);
    }
  }
}
