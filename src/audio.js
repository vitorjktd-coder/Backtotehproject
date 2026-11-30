export class Sound {
  constructor(){
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.windGain = null;
    this.slowNodes = null;
    this.lastHeart = 0;
  }

  init(){
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = .72;
    this.master.connect(this.ctx.destination);

    // shared noise buffer
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // ambient wind
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = .6;
    const g = this.ctx.createGain(); g.gain.value = .035;
    src.connect(bp).connect(g).connect(this.master);
    src.start();
    this.windGain = g;

    const rumble = this.ctx.createOscillator();
    rumble.type = 'sine'; rumble.frequency.value = 32;
    const rg = this.ctx.createGain(); rg.gain.value = .018;
    rumble.connect(rg).connect(this.master);
    rumble.start();
  }

  noise(dur, gain, type, freq, q = 1, when = 0){
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + .03);
  }

  tone(freq, dur, gain, type = 'sine', when = 0, endFreq = null){
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + .03);
  }

  shot(){
    if (!this.ctx) return;
    this.noise(.38, .75, 'lowpass', 2600, .8);
    this.noise(.14, .5, 'highpass', 1900, .7);
    this.tone(72, .34, .62, 'sine', 0, 34);
    this.tone(140, .07, .18, 'square', 0, 70);
    // tail / canyon echo
    this.noise(.5, .12, 'bandpass', 700, .8, .16);
    this.noise(.7, .06, 'lowpass', 500, .8, .32);
    this.bolt();
  }

  bolt(){
    if (!this.ctx) return;
    this.noise(.04, .12, 'highpass', 2400, .7, .38);
    this.noise(.05, .09, 'bandpass', 1400, 2, .52);
    this.tone(220, .04, .04, 'square', .38, 160);
  }

  reload(){
    if (!this.ctx) return;
    this.noise(.05, .1, 'bandpass', 1200, 2, .05);
    this.noise(.05, .12, 'bandpass', 900, 2, .35);
    this.noise(.07, .12, 'bandpass', 1600, 2, .72);
    this.tone(180, .05, .05, 'square', .35, 120);
  }

  dry(){
    this.noise(.05, .1, 'bandpass', 1800, 2);
    this.tone(260, .04, .04, 'square', 0, 180);
  }

  whizz(){
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2.5;
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(500, t + .22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(.12, t + .02);
    g.gain.exponentialRampToValueAtTime(.0001, t + .24);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + .26);
  }

  impact(part){
    if (!this.ctx) return;
    this.noise(.22, .45, 'lowpass', 700, .8);
    this.tone(96, .26, .34, 'sine', 0, 38);
    this.noise(.12, .22, 'bandpass', 300, 1.5, .01);
    // wet squelch
    this.noise(.18, .18, 'lowpass', 420, .6, .03);
    if (part === 'head'){
      // bone crack
      this.noise(.035, .3, 'highpass', 3000, .8, .015);
      this.noise(.025, .2, 'highpass', 5200, .8, .06);
      this.tone(190, .05, .16, 'square', .01, 70);
      this.noise(.55, .08, 'bandpass', 900, 1.4, .12);
    } else {
      this.noise(.09, .12, 'bandpass', 1800, 1.2, .02);
    }
  }

  heartbeat(strength = 1){
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHeart < .42) return;
    this.lastHeart = now;
    this.tone(54, .16, .12 * strength, 'sine', 0, 34);
    this.tone(48, .14, .08 * strength, 'sine', .17, 30);
  }

  slowmo(on){
    if (!this.ctx) return;
    if (on && !this.slowNodes){
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = 41;
      const o2 = this.ctx.createOscillator();
      o2.type = 'sine'; o2.frequency.value = 82;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.Q.value = 2;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(.0001, t);
      g.gain.exponentialRampToValueAtTime(.055, t + .25);
      o.connect(f); o2.connect(f); f.connect(g).connect(this.master);
      o.start(); o2.start();
      this.slowNodes = { o, o2, g };
    } else if (!on && this.slowNodes){
      const t = this.ctx.currentTime;
      const { o, o2, g } = this.slowNodes;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.exponentialRampToValueAtTime(.0001, t + .5);
      o.stop(t + .55); o2.stop(t + .55);
      this.slowNodes = null;
    }
  }

  ui(){
    if (!this.ctx) return;
    this.tone(880, .05, .04, 'square');
    this.tone(1320, .06, .03, 'square', .05);
  }

  complete(){
    if (!this.ctx) return;
    this.tone(392, .5, .06, 'triangle');
    this.tone(523, .6, .05, 'triangle', .12);
    this.tone(659, .8, .05, 'triangle', .24);
    this.tone(784, 1.1, .04, 'triangle', .36);
  }

  fail(){
    if (!this.ctx) return;
    this.tone(220, .8, .07, 'sawtooth', 0, 110);
    this.tone(110, 1.2, .05, 'sine', .1, 55);
  }
}
