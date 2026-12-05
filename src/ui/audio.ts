// 以 WebAudio 合成音效。參考老式電機彈珠台的三根音棒：10 分、100 分、1000 分各一個音高。

export class Sfx {
  private ctx: AudioContext | null = null;
  private last = new Map<string, number>();

  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
    }
    void this.ctx.resume();
  }

  private chime(freq: number, gain: number, decay: number, delay = 0): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    for (const [mult, g] of [
      [1, 1],
      [2.76, 0.35],
      [5.4, 0.12],
    ]) {
      const o = c.createOscillator();
      const v = c.createGain();
      o.type = 'sine';
      o.frequency.value = freq * mult;
      v.gain.setValueAtTime(gain * g, t);
      v.gain.exponentialRampToValueAtTime(0.0001, t + decay / mult);
      o.connect(v).connect(c.destination);
      o.start(t);
      o.stop(t + decay);
    }
  }

  private noise(dur: number, gain: number, freq: number): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const v = c.createGain();
    v.gain.value = gain;
    src.connect(f).connect(v).connect(c.destination);
    src.start(t);
  }

  // ---- 雅樂三管（A 區上方「管絃」：笙、篳篥、龍笛）。音高取平調（E 為主音）附近 ----

  /** 一個合成的管樂音：osc 波形、濾波、從低處滑上來的「塩梅」、氣音 */
  private wind(o: {
    freq: number;
    type: OscillatorType;
    cutoff: number;
    q?: number;
    gain: number;
    attack: number;
    dur: number;
    bendFrom?: number;
    bendTime?: number;
    vibrato?: number;
    breath?: number;
    delay?: number;
  }): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + (o.delay ?? 0);
    const osc = c.createOscillator();
    osc.type = o.type;
    osc.frequency.setValueAtTime(o.freq * (o.bendFrom ?? 1), t);
    osc.frequency.exponentialRampToValueAtTime(o.freq, t + (o.bendTime ?? 0.05));
    if (o.vibrato) {
      const lfo = c.createOscillator();
      const depth = c.createGain();
      lfo.frequency.value = 5.2;
      depth.gain.value = o.freq * o.vibrato;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t + 0.2);
      lfo.stop(t + o.dur);
    }
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.cutoff;
    f.Q.value = o.q ?? 1;
    const v = c.createGain();
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(o.gain, t + o.attack);
    v.gain.setValueAtTime(o.gain, t + o.dur * 0.6);
    v.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(f).connect(v).connect(c.destination);
    osc.start(t);
    osc.stop(t + o.dur + 0.05);
    if (o.breath) {
      const n = c.createBufferSource();
      const buf = c.createBuffer(1, Math.ceil(c.sampleRate * o.dur), c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      n.buffer = buf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = o.freq * 2;
      bp.Q.value = 3;
      const nv = c.createGain();
      nv.gain.setValueAtTime(0.0001, t);
      nv.gain.exponentialRampToValueAtTime(o.breath, t + o.attack * 0.6);
      nv.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      n.connect(bp).connect(nv).connect(c.destination);
      n.start(t);
    }
  }

  /** 龍笛：氣音重、從下方滑上來、尾端微顫 */
  private ryuteki(freq: number, delay = 0, dur = 1.1): void {
    this.wind({ freq, type: 'triangle', cutoff: freq * 3, gain: 0.16, attack: 0.07, dur, bendFrom: 0.94, bendTime: 0.12, vibrato: 0.006, breath: 0.08, delay });
  }

  /** 篳篥：雙簧、鼻音、大幅度的塩梅 */
  private hichiriki(freq: number, delay = 0, dur = 1.0): void {
    this.wind({ freq, type: 'sawtooth', cutoff: 2400, q: 4, gain: 0.09, attack: 0.05, dur, bendFrom: 0.88, bendTime: 0.3, delay });
  }

  /** 笙：合竹（數根簧同時鳴），慢慢漲起來 */
  private sho(freq: number, delay = 0, dur = 1.4): void {
    for (const r of [1, 9 / 8, 4 / 3, 3 / 2, 2]) {
      this.wind({ freq: freq * r, type: 'square', cutoff: 1800, gain: 0.025, attack: 0.25, dur, delay });
    }
  }

  play(kind: string): void {
    const now = performance.now();
    if (now - (this.last.get(kind) ?? 0) < 40) return;
    this.last.set(kind, now);
    const [name, arg] = kind.split(':');
    const f = Number(arg);
    switch (name) {
      case 'ryuteki':
        this.ryuteki(f);
        this.noise(0.03, 0.12, 900);
        return;
      case 'hichiriki':
        this.hichiriki(f);
        this.noise(0.03, 0.12, 900);
        return;
      case 'sho':
        this.sho(f);
        this.noise(0.03, 0.12, 900);
        return;
      case 'kangen':
        // 三管齊奏的一小句：笙鋪底，篳篥與龍笛各走兩三個音
        this.sho(440, 0, 2.6);
        this.hichiriki(494, 0.1, 0.9);
        this.hichiriki(440, 0.95, 1.4);
        this.ryuteki(659, 0.15, 0.8);
        this.ryuteki(740, 0.9, 0.6);
        this.ryuteki(659, 1.45, 1.2);
        return;
      case 'goal':
        // 達成目標：低沉的鐘
        this.chime(196, 0.28, 2.6);
        this.chime(392, 0.12, 1.8, 0.02);
        return;
    }
    switch (kind) {
      case 'flip':
        this.noise(0.05, 0.25, 1800);
        break;
      case 'sling':
      case 'rollover':
        this.chime(1568, 0.12, 0.6); // 10 分音棒
        break;
      case 'spin':
        for (let i = 0; i < 5; i++) this.chime(1568, 0.06, 0.25, i * 0.055); // 排在 audio clock 上
        break;
      case 'bumper':
        this.chime(1046, 0.16, 0.8); // 100 分音棒
        this.noise(0.04, 0.2, 900);
        break;
      case 'hit':
      case 'drop':
      case 'bank':
      case 'saucer':
        this.chime(523, 0.2, 1.4); // 1000 分音棒
        break;
      case 'plunge':
        this.noise(0.18, 0.3, 700);
        break;
      case 'drain':
        this.chime(130, 0.25, 1.2);
        break;
      case 'rail':
        this.noise(1.2, 0.08, 400);
        break;
      case 'hole':
        this.chime(98, 0.25, 0.9); // 掉進洞的悶響
        this.noise(0.25, 0.12, 300);
        break;
      case 'vortex':
        this.noise(0.9, 0.14, 500);
        this.chime(147, 0.18, 1.2);
        break;
      case 'pop':
        this.noise(0.12, 0.25, 1200);
        this.chime(784, 0.1, 0.5);
        break;
      case 'wind':
        this.noise(2.2, 0.1, 600);
        break;
    }
  }
}
