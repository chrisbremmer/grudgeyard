// All sound is synthesised. Hits are layered: a low thump you feel, a bell you recognise, grit on top.
const rnd = (a, b) => a + Math.random() * (b - a);
// Uneven partials are what make a bell a bell. The slightly sour pair around 1.2 is the crack.
const PARTIALS = [[0.5, 0.5, 1.4], [1, 1, 1], [1.183, 0.55, 0.8], [1.21, 0.4, 0.7], [1.506, 0.35, 0.55], [2, 0.6, 0.45], [2.52, 0.3, 0.3], [3.01, 0.25, 0.22], [4.17, 0.16, 0.14]];

export class Sound {
  constructor() { this.volume = 0.7; this.ctx = null; }
  /** Browsers only allow sound after a click or key press. */
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return;
    const c = this.ctx = new Audio();
    this.out = c.createGain(); this.out.gain.value = this.volume;
    const squeeze = c.createDynamicsCompressor(); squeeze.threshold.value = -16; squeeze.ratio.value = 5; squeeze.attack.value = 0.002; squeeze.release.value = 0.12;
    this.out.connect(squeeze).connect(c.destination);
    const n = c.sampleRate; this.noise = c.createBuffer(1, n, n);
    const data = this.noise.getChannelData(0); for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    const echo = c.createBuffer(2, n * 0.9, n);
    for (let ch = 0; ch < 2; ch++) { const d = echo.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
    const room = c.createConvolver(); room.buffer = echo; this.wet = c.createGain(); this.wet.gain.value = 0.2; this.wet.connect(room).connect(this.out);
  }
  setVolume(v) { this.volume = v; if (this.out) this.out.gain.value = v; }

  #voice(gain, time, attack, length, pan = 0) {
    const g = this.ctx.createGain(), p = this.ctx.createStereoPanner();
    g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), time + attack); g.gain.exponentialRampToValueAtTime(0.0001, time + attack + length);
    p.pan.value = Math.max(-0.7, Math.min(0.7, pan)); g.connect(p); p.connect(this.out); p.connect(this.wet);
    return g;
  }
  tone(from, to, length, gain, { type = "sine", attack = 0.002, wait = 0, pan } = {}) {
    if (!this.ctx) return; const t = this.ctx.currentTime + wait, o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    o.connect(this.#voice(gain, t, attack, length, pan)); o.start(t); o.stop(t + attack + length + 0.02);
  }
  hiss(from, to, length, gain, { q = 0.8, type = "bandpass", attack = 0.002, wait = 0, pan } = {}) {
    if (!this.ctx) return; const t = this.ctx.currentTime + wait, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + attack + length);
    s.connect(f).connect(this.#voice(gain, t, attack, length, pan)); s.start(t, Math.random() * 0.4); s.stop(t + attack + length + 0.02);
  }
  bell(pitch, length, gain, { wait = 0, pan } = {}) {
    if (!this.ctx) return; const t = this.ctx.currentTime + wait, tune = rnd(0.985, 1.015);
    for (const [ratio, level, last] of PARTIALS) {
      const o = this.ctx.createOscillator(); o.frequency.value = pitch * ratio * tune;
      o.connect(this.#voice(gain * level * 0.34, t, 0.002, length * last, pan)); o.start(t); o.stop(t + length * last + 0.05);
    }
  }

  /** pan runs from -1 to 1; near is quieter for things that don't involve you. */
  play(name, { pan = 0, near = 1 } = {}) {
    if (!this.ctx || this.volume === 0) return;
    const g = near, o = { pan: pan * 0.7 };
    const thump = (hz, amount) => this.tone(hz, 38, 0.2, amount * g, o);
    ({
      swing: () => this.hiss(420, 1700, 0.13, 0.32 * g, { ...o, attack: 0.05, q: 1.4 }),
      windup: () => { this.hiss(200, 700, 0.22, 0.16 * g, { ...o, attack: 0.12 }); this.tone(90, 160, 0.25, 0.12 * g, { ...o, attack: 0.12, type: "triangle" }); },
      charge: () => { this.hiss(300, 2600, 0.2, 0.45 * g, { ...o, attack: 0.03 }); thump(120, 0.35); },
      leap: () => this.hiss(250, 1500, 0.3, 0.3 * g, { ...o, attack: 0.08 }),
      hit: () => { thump(rnd(150, 180), 0.85); this.hiss(2600, 500, 0.07, 0.5 * g, o); this.bell(rnd(410, 440), 0.55, 0.32 * g, o); },
      launch: () => { thump(130, 1.1); this.hiss(3200, 300, 0.14, 0.7 * g, o); this.bell(rnd(250, 262), 1.3, 0.62 * g, o); },
      slam: () => { thump(105, 1.2); this.hiss(900, 160, 0.26, 0.95 * g, { ...o, type: "lowpass" }); for (let i = 0; i < 4; i++) this.hiss(rnd(900, 2600), 500, 0.05, 0.3 * g, { ...o, wait: rnd(0.04, 0.24), q: 3 }); },
      wallBreaks: () => { thump(85, 1.3); this.hiss(1600, 110, 0.6, 1.1 * g, { ...o, type: "lowpass" }); for (let i = 0; i < 12; i++) this.hiss(rnd(500, 2800), rnd(250, 600), rnd(0.04, 0.1), 0.38 * g, { ...o, wait: rnd(0.05, 0.75), q: 3 }); },
      counter: () => { this.bell(620, 1.1, 0.75 * g, o); this.bell(930, 0.7, 0.35 * g, { ...o, wait: 0.03 }); thump(170, 0.6); this.hiss(5000, 2500, 0.09, 0.35 * g, o); },
      brace: () => { this.tone(180, 120, 0.12, 0.35 * g, { ...o, type: "triangle" }); this.bell(300, 0.25, 0.16 * g, o); },
      land: () => { thump(110, 0.8); this.hiss(700, 160, 0.18, 0.5 * g, { ...o, type: "lowpass" }); },
      bellCalled: () => { this.bell(196, 1.6, 0.4, o); this.tone(900, 180, 0.72, 0.16, { ...o, type: "triangle", attack: 0.05 }); },
      bellLands: () => { this.tone(95, 24, 0.7, 1.4, o); this.bell(98, 3.6, 1.15, o); this.bell(196, 2.2, 0.5, o); this.hiss(1800, 80, 0.7, 1.1, { ...o, type: "lowpass" }); },
      fall: () => this.tone(760, 130, 0.7, 0.24 * g, { ...o, type: "triangle", attack: 0.02 }),
      pit: () => { thump(75, 0.7); this.hiss(400, 90, 0.3, 0.35 * g, { ...o, type: "lowpass" }); },
      ko: () => { this.bell(147, 2.6, 0.75, o); this.bell(110, 2.8, 0.6, { ...o, wait: 0.16 }); thump(80, 1); },
      throw: () => this.hiss(500, 1300, 0.12, 0.25 * g, { ...o, attack: 0.03 }),
      brick: () => { this.hiss(1900, 500, 0.09, 0.45 * g, { ...o, q: 2 }); thump(190, 0.35); },
      step: () => this.hiss(rnd(260, 420), 140, 0.05, 0.09 * g, { ...o, type: "lowpass" }),
      ember: () => { this.hiss(700, 2400, 0.16, 0.3 * g, { ...o, attack: 0.02, q: 0.6 }); this.tone(420, 190, 0.12, 0.16 * g, { ...o, type: "triangle" }); },
      hook: () => { this.hiss(900, 3600, 0.22, 0.34 * g, { ...o, attack: 0.02, q: 2 }); for (let i = 0; i < 6; i++) this.tone(rnd(1500, 2300), 1100, 0.03, 0.07 * g, { ...o, type: "square", wait: i * 0.035 }); },
      flicker: () => this.hiss(2400, 300, 0.2, 0.4 * g, { ...o, attack: 0.01, q: 0.7 }),
      flare: () => { thump(140, 0.7); this.hiss(400, 4200, 0.28, 0.65 * g, { ...o, attack: 0.02, q: 0.5 }); },
      fireLit: () => { this.hiss(200, 1400, 0.5, 0.6 * g, { ...o, attack: 0.12, q: 0.5 }); this.tone(110, 60, 0.5, 0.4 * g, o); },
      fireBursts: () => { thump(120, 0.7); this.hiss(1600, 180, 0.3, 0.7 * g, { ...o, type: "lowpass" }); },
      toppled: () => { [784, 622, 523, 392].forEach((hz, i) => this.bell(hz, 0.9, 0.34, { wait: 0.12 + i * 0.1 })); this.hiss(2400, 5200, 0.3, 0.25, { wait: 0.1, attack: 0.02, q: 3 }); },
      nip: () => { this.hiss(2600, 6200, 0.08, 0.26 * g, { ...o, attack: 0.02, q: 3 }); this.tone(1900, 2600, 0.05, 0.07 * g, { ...o, type: "triangle" }); },
      dart: () => { this.hiss(700, 4800, 0.16, 0.42 * g, { ...o, attack: 0.02, q: 1.6 }); this.tone(1300, 2300, 0.14, 0.09 * g, { ...o, type: "triangle" }); },
      slash: () => { this.hiss(1800, 5200, 0.1, 0.36 * g, { ...o, attack: 0.02, q: 2 }); this.bell(rnd(1180, 1320), 0.16, 0.12 * g, o); },
      stones: () => { this.hiss(400, 1100, 0.12, 0.3 * g, { ...o, attack: 0.02, q: 1.2 }); for (let i = 0; i < 3; i++) this.tone(rnd(260, 380), 160, 0.04, 0.14 * g, { ...o, wait: i * 0.022 }); },
      wave: () => { thump(90, 0.9); this.hiss(500, 130, 0.45, 0.75 * g, { ...o, type: "lowpass", attack: 0.04 }); },
      raised: () => { for (let i = 0; i < 4; i++) { this.tone(rnd(120, 170), 60, 0.09, 0.42 * g, { ...o, wait: i * 0.045 }); this.hiss(rnd(700, 1500), 300, 0.06, 0.32 * g, { ...o, wait: i * 0.045, q: 2 }); } },
      crumbles: () => { for (let i = 0; i < 7; i++) this.hiss(rnd(500, 1900), 260, 0.06, 0.2 * g, { ...o, wait: rnd(0, 0.35), q: 3 }); },
      boxCalled: () => this.tone(700, 150, 0.62, 0.17, { ...o, type: "triangle", attack: 0.05 }),
      boxLands: () => { this.tone(105, 28, 0.5, 1.3, o); this.hiss(1500, 90, 0.55, 1, { ...o, type: "lowpass" }); for (let i = 0; i < 8; i++) this.hiss(rnd(600, 2400), 400, 0.07, 0.3, { ...o, wait: rnd(0.04, 0.4), q: 3 }); },
      rung: () => { this.bell(330, 2.6, 0.75, o); this.bell(495, 1.8, 0.35, { ...o, wait: 0.05 }); },
      bellUp: () => { this.bell(247, 1.4, 0.3, o); this.bell(247, 1.4, 0.25, { ...o, wait: 0.28 }); },
      tick: () => this.bell(392, 0.4, 0.22), fight: () => { this.bell(196, 2, 0.7); thump(110, 0.9); },
      closing: () => { this.bell(131, 2.4, 0.5); this.bell(139, 2.2, 0.35, { wait: 0.35 }); },
      joined: () => { this.bell(659, 0.7, 0.2); this.bell(988, 0.8, 0.17, { wait: 0.12 }); },
      won: () => [262, 330, 392, 523].forEach((hz, i) => this.bell(hz, 1.4, 0.38, { wait: i * 0.13 })),
      lost: () => [294, 247, 196].forEach((hz, i) => this.bell(hz, 1.6, 0.34, { wait: i * 0.22 })),
      picked: () => { this.bell(294, 1, 0.4); thump(95, 0.7); },
      ready: () => this.bell(880, 0.35, 0.09, o),
      full: () => { this.bell(523, 0.8, 0.2, o); this.bell(784, 0.9, 0.2, { ...o, wait: 0.09 }); },
      no: () => this.tone(150, 110, 0.07, 0.16, { ...o, type: "square" }),
      lesson: () => { this.bell(587, 0.6, 0.2); this.bell(880, 0.7, 0.18, { wait: 0.1 }); },
    })[name]?.();
  }
}
