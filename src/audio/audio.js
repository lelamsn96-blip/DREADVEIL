// Audio: all sound is synthesised with the Web Audio API, so there are no audio files to download and nothing to
// license. Sound effects are short noise/oscillator envelopes; the score is a slow minor drone with tolling bells,
// and a war-drum pulse that fades in during the boss fight. Browsers require a user gesture before audio can start,
// so `unlock()` is called from the first touch or key press.

const MINOR = [0, 3, 5, 7, 10, 12, 15];
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null; this.enabled = true; this.master = null; this.musicBus = null; this.sfxBus = null;
    this.musicOn = false; this.intensity = 0; this.nextBell = 0; this.nextBeat = 0; this.timer = null; this.noiseBuf = null;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = 0.8;
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
      this.master.connect(comp); comp.connect(c.destination);
      this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);
      this.musicBus = c.createGain(); this.musicBus.gain.value = 0; this.musicBus.connect(this.master);
      // Shared reverb for bells and pads
      this.reverb = c.createConvolver(); this.reverb.buffer = this.impulse(2.6, 2.4);
      const rg = c.createGain(); rg.gain.value = 0.5; this.reverb.connect(rg); rg.connect(this.musicBus);
      const len = c.sampleRate; this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startDrone();
      if (this.musicOn) this.music(true);
    } catch { this.ctx = null; }
  }

  impulse(seconds, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }

  get ready() { return !!this.ctx && this.enabled; }

  // ---- score ---------------------------------------------------------------------------------------------------
  startDrone() {
    const c = this.ctx;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 2;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 160; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    const g = c.createGain(); g.gain.value = 0.2; lp.connect(g); g.connect(this.musicBus); g.connect(this.reverb);
    this.drone = [];
    for (const [m, det] of [[33, -6], [33, 7], [40, 0], [45, -4]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; o.connect(lp); o.start(); this.drone.push(o);
    }
    this.droneFilter = lp;
  }

  music(on) {
    this.musicOn = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(t); this.musicBus.gain.setTargetAtTime(on && this.enabled ? 0.55 : 0, t, 0.6);
    if (on && !this.timer) { this.nextBell = t + 1; this.nextBeat = t + 0.5; this.timer = setInterval(() => this.schedule(), 200); }
    if (!on && this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  setIntensity(v) {
    this.intensity = v;
    if (this.droneFilter) this.droneFilter.frequency.setTargetAtTime(420 + v * 700, this.ctx.currentTime, 1.2);
  }

  schedule() {
    if (!this.ctx || !this.musicOn) return;
    const c = this.ctx, now = c.currentTime;
    while (this.nextBell < now + 0.6) {
      const note = 57 + MINOR[Math.floor(Math.random() * MINOR.length)] - (Math.random() < 0.3 ? 12 : 0);
      this.bell(this.nextBell, hz(note), 0.11 + Math.random() * 0.06);
      this.nextBell += (this.intensity > 0.5 ? 2.2 : 4.5) + Math.random() * 3;
    }
    if (this.intensity > 0.4) {
      while (this.nextBeat < now + 0.6) { this.drum(this.nextBeat, 0.5 * this.intensity); this.nextBeat += 0.6; }
    } else this.nextBeat = Math.max(this.nextBeat, now);
  }

  bell(t, f, vol) {
    const c = this.ctx;
    for (const [mult, v] of [[1, 1], [2.76, 0.5], [5.4, 0.25]]) {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f * mult;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 5 / mult + 1.5);
      o.connect(g); g.connect(this.musicBus); g.connect(this.reverb); o.start(t); o.stop(t + 7);
    }
  }

  drum(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.45);
  }

  // ---- sound effects -------------------------------------------------------------------------------------------
  noise(dur, { f = 2000, q = 1, type = 'bandpass', vol = 0.5, attack = 0.005, sweep = 0 } = {}) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, c.currentTime); if (sweep) fl.frequency.exponentialRampToValueAtTime(Math.max(40, f * sweep), c.currentTime + dur); fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(vol, c.currentTime + attack); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    s.connect(fl); fl.connect(g); g.connect(this.sfxBus); s.start(); s.stop(c.currentTime + dur + 0.05);
  }

  tone(f, dur, { type = 'sine', vol = 0.3, slide = 0, attack = 0.005 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, c.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), c.currentTime + dur);
    g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(vol, c.currentTime + attack); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g); g.connect(this.sfxBus); o.start(); o.stop(c.currentTime + dur + 0.05);
  }

  sfx(name, d = {}) {
    if (!this.ready) return;
    switch (name) {
      case 'swing': this.noise(d.heavy ? 0.32 : 0.16, { f: d.heavy ? 900 : 1800, sweep: 0.3, q: 0.8, vol: d.heavy ? 0.5 : 0.32, attack: 0.03 }); break;
      case 'hit': this.noise(0.12, { f: 900, q: 0.7, vol: 0.6 }); this.tone(d.heavy ? 70 : 110, 0.2, { type: 'triangle', vol: 0.5, slide: 0.4 }); this.tone(2400, 0.06, { type: 'square', vol: 0.08 }); break;
      case 'hurt': this.noise(0.25, { f: 500, q: 0.6, vol: 0.55 }); this.tone(90, 0.35, { type: 'sawtooth', vol: 0.35, slide: 0.45 }); break;
      case 'block': this.tone(900, 0.18, { type: 'square', vol: 0.18, slide: 0.7 }); this.noise(0.1, { f: 3500, q: 2, vol: 0.4, type: 'highpass' }); break;
      case 'shield': this.tone(520, 0.25, { type: 'square', vol: 0.2, slide: 0.6 }); this.noise(0.12, { f: 3000, type: 'highpass', vol: 0.4 }); this.tone(130, 0.2, { type: 'triangle', vol: 0.4 }); break;
      case 'parry': this.tone(1320, 0.7, { vol: 0.3 }); this.tone(1976, 0.5, { vol: 0.2 }); this.noise(0.15, { f: 5000, type: 'highpass', vol: 0.35 }); break;
      case 'dodge': this.noise(0.22, { f: 1200, q: 0.5, vol: 0.25, sweep: 0.4, attack: 0.05 }); break;
      case 'jump': this.noise(0.1, { f: 700, q: 0.5, vol: 0.12 }); break;
      case 'land': this.noise(0.1, { f: 250, type: 'lowpass', vol: 0.3 }); break;
      case 'heal': for (let i = 0; i < 4; i++) setTimeout(() => this.ready && this.tone(hz(72 + i * 4), 0.4, { vol: 0.12 }), i * 90); break;
      case 'cast': this.tone(300, 0.5, { type: 'sawtooth', vol: 0.15, slide: 2.2 }); this.noise(0.4, { f: 600, vol: 0.2, sweep: 3, attack: 0.1 }); break;
      case 'slam': this.tone(60, 0.7, { type: 'sine', vol: d.big ? 0.9 : 0.6, slide: 0.35 }); this.noise(0.5, { f: 300, type: 'lowpass', vol: 0.6 }); break;
      case 'death': this.tone(220, 1.6, { type: 'sawtooth', vol: 0.3, slide: 0.25 }); this.noise(1, { f: 400, type: 'lowpass', vol: 0.4 }); break;
      case 'kill': this.tone(hz(76), 0.5, { vol: 0.15 }); this.tone(hz(83), 0.7, { vol: 0.12 }); break;
      case 'roar': this.tone(70, 1.6, { type: 'sawtooth', vol: 0.5, slide: 0.6 }); this.tone(105, 1.6, { type: 'square', vol: 0.18, slide: 0.5 }); this.noise(1.6, { f: 500, type: 'lowpass', vol: 0.5 }); break;
      case 'ui': this.tone(660, 0.1, { type: 'triangle', vol: 0.2 }); break;
      case 'upgrade': for (let i = 0; i < 3; i++) setTimeout(() => this.ready && this.tone(hz(64 + i * 5), 0.35, { type: 'triangle', vol: 0.2 }), i * 110); break;
      case 'deny': this.tone(140, 0.2, { type: 'square', vol: 0.15 }); break;
      case 'shrine': this.tone(hz(60), 1.4, { vol: 0.25 }); this.tone(hz(67), 1.4, { vol: 0.2 }); break;
      default: break;
    }
  }

  /** Wire gameplay events to sounds. */
  attach(game) {
    game.on((type, d) => {
      if (!this.ready) return;
      switch (type) {
        case 'swing': this.sfx('swing', { heavy: d.kind === 'heavy' || d.kind === 'atk3' }); break;
        case 'hit': this.sfx('hit', d); break;
        case 'hurt': this.sfx('hurt'); break;
        case 'block': this.sfx('block'); break;
        case 'shieldBlock': this.sfx('shield'); break;
        case 'parry': this.sfx('parry'); break;
        case 'dodge': this.sfx('dodge'); break;
        case 'jump': this.sfx('jump'); break;
        case 'land': if (d.speed > 350) this.sfx('land'); break;
        case 'heal': this.sfx('heal'); break;
        case 'cast': this.sfx('cast'); break;
        case 'slam': this.sfx('slam', d); break;
        case 'heroDeath': this.sfx('death'); this.setIntensity(0); break;
        case 'enemyDeath': this.sfx('kill'); break;
        case 'bossIntro': this.sfx('roar'); this.setIntensity(0.8); break;
        case 'bossPhase': this.sfx('roar'); this.setIntensity(1); break;
        case 'bossDeath': this.sfx('kill'); this.sfx('slam', { big: true }); this.setIntensity(0); break;
        default: break;
      }
    });
  }
}
