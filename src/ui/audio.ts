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

  play(kind: string): void {
    const now = performance.now();
    if (now - (this.last.get(kind) ?? 0) < 40) return;
    this.last.set(kind, now);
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
    }
  }
}
