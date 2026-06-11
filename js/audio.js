'use strict';
/* ============================================================
   audio.js : مؤثرات صوتية مولّدة إجرائيًا عبر WebAudio
   لا ملفات صوتية خارجية — كل شيء synth
   ============================================================ */

const Sfx = {
  ctx: null,
  master: null,
  enabled: true,
  ready: false,

  /* يُستدعى عند أول تفاعل من المستخدم (سياسة المتصفحات) */
  init() {
    if (this.ready) return;
    const AC = (typeof AudioContext !== 'undefined') ? AudioContext
      : (typeof webkitAudioContext !== 'undefined') ? webkitAudioContext : null;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.ready = true;
    } catch (e) { this.ctx = null; }
  },

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  },

  setEnabled(b) {
    this.enabled = b;
    if (this.master) this.master.gain.value = b ? 0.5 : 0;
  },

  tone(freq, dur, opts = {}) {
    if (!this.ready || !this.enabled) return;
    try {
      const t0 = this.ctx.currentTime + (opts.delay || 0);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = opts.type || 'square';
      osc.frequency.setValueAtTime(freq, t0);
      if (opts.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + opts.slide), t0 + dur);
      const v = opts.vol || 0.12;
      g.gain.setValueAtTime(v, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(g); g.connect(this.master);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (e) { /* تجاهل أخطاء الصوت */ }
  },

  noise(dur, opts = {}) {
    if (!this.ready || !this.enabled) return;
    try {
      const t0 = this.ctx.currentTime + (opts.delay || 0);
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = opts.high ? 'highpass' : 'lowpass';
      filt.frequency.value = opts.freq || 800;
      const g = this.ctx.createGain();
      const v = opts.vol || 0.14;
      g.gain.setValueAtTime(v, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filt); filt.connect(g); g.connect(this.master);
      src.start(t0);
    } catch (e) { /* تجاهل */ }
  },

  /* وصفات مسماة */
  play(name) {
    if (!this.ready || !this.enabled) return;
    switch (name) {
      case 'swing':    this.noise(0.12, { vol: 0.10, freq: 2400, high: true }); break;
      case 'swingHeavy': this.noise(0.22, { vol: 0.16, freq: 1200, high: true }); this.tone(90, 0.2, { type: 'sawtooth', vol: 0.06, slide: -40 }); break;
      case 'hit':      this.noise(0.09, { vol: 0.2, freq: 900 }); this.tone(160, 0.08, { type: 'square', vol: 0.1, slide: -60 }); break;
      case 'hitBlock': this.tone(520, 0.06, { type: 'square', vol: 0.08 }); this.noise(0.05, { vol: 0.1, freq: 3000, high: true }); break;
      case 'hurt':     this.tone(140, 0.18, { type: 'sawtooth', vol: 0.16, slide: -70 }); this.noise(0.12, { vol: 0.12, freq: 600 }); break;
      case 'roll':     this.noise(0.16, { vol: 0.07, freq: 500 }); break;
      case 'step':     this.noise(0.04, { vol: 0.025, freq: 700 }); break;
      case 'flask':    this.tone(420, 0.3, { type: 'sine', vol: 0.1, slide: 240 }); this.tone(630, 0.25, { type: 'sine', vol: 0.07, slide: 200, delay: 0.12 }); break;
      case 'pickup':   this.tone(660, 0.12, { type: 'sine', vol: 0.09, slide: 220 }); break;
      case 'souls':    this.tone(880, 0.18, { type: 'sine', vol: 0.06, slide: 120 }); this.tone(1320, 0.2, { type: 'sine', vol: 0.04, delay: 0.06 }); break;
      case 'bonfire':  [262, 330, 392, 523].forEach((f, i) => this.tone(f, 0.5, { type: 'sine', vol: 0.07, delay: i * 0.1 })); break;
      case 'levelup':  [392, 494, 587, 784].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', vol: 0.08, delay: i * 0.08 })); break;
      case 'death':    this.tone(220, 1.6, { type: 'sawtooth', vol: 0.12, slide: -160 }); this.noise(1.2, { vol: 0.08, freq: 300 }); break;
      case 'bossRoar': this.tone(70, 0.9, { type: 'sawtooth', vol: 0.2, slide: -25 }); this.noise(0.8, { vol: 0.16, freq: 250 }); break;
      case 'bossDie':  [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.6, { type: 'sine', vol: 0.09, delay: i * 0.12 })); this.noise(1.0, { vol: 0.1, freq: 400 }); break;
      case 'chest':    this.tone(330, 0.15, { type: 'square', vol: 0.07 }); this.tone(494, 0.2, { type: 'square', vol: 0.07, delay: 0.12 }); break;
      case 'trap':     this.noise(0.08, { vol: 0.14, freq: 2000, high: true }); this.tone(240, 0.1, { type: 'square', vol: 0.1, slide: -80 }); break;
      case 'bomb':     this.noise(0.5, { vol: 0.25, freq: 500 }); this.tone(80, 0.4, { type: 'sawtooth', vol: 0.14, slide: -50 }); break;
      case 'spell':    this.tone(740, 0.3, { type: 'sine', vol: 0.1, slide: 300 }); this.noise(0.2, { vol: 0.06, freq: 4000, high: true }); break;
      case 'heal':     this.tone(523, 0.5, { type: 'sine', vol: 0.07, slide: 130 }); this.tone(784, 0.4, { type: 'sine', vol: 0.05, delay: 0.2 }); break;
      case 'snare':    this.noise(0.2, { vol: 0.14, freq: 1500, high: true }); this.tone(180, 0.25, { type: 'square', vol: 0.1, slide: -60 }); break;
      case 'teleport': this.tone(900, 0.18, { type: 'sine', vol: 0.07, slide: -500 }); break;
      case 'shoot':    this.noise(0.07, { vol: 0.08, freq: 2600, high: true }); break;
      case 'ui':       this.tone(440, 0.05, { type: 'square', vol: 0.04 }); break;
      case 'confirm':  this.tone(587, 0.1, { type: 'square', vol: 0.05 }); this.tone(880, 0.08, { type: 'square', vol: 0.04, delay: 0.06 }); break;
      case 'deny':     this.tone(180, 0.15, { type: 'square', vol: 0.06, slide: -40 }); break;
      case 'buy':      this.tone(660, 0.08, { type: 'square', vol: 0.05 }); this.tone(990, 0.1, { type: 'square', vol: 0.05, delay: 0.07 }); break;
      case 'gate':     this.tone(110, 0.8, { type: 'sawtooth', vol: 0.1, slide: -30 }); this.noise(0.7, { vol: 0.09, freq: 350 }); break;
      case 'crystal':  [660, 880, 1100].forEach((f, i) => this.tone(f, 0.25, { type: 'sine', vol: 0.06, delay: i * 0.07 })); break;
    }
  },
};
