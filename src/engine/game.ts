import { BALL_R } from './frame';
import { DT, Physics, type ElementRT } from './physics';
import type { GameEvent, LampState, NarrationCard, RailDef, TableDef, V, ZoneApi, ZoneDef } from './types';

export type BallMode = 'plunger' | 'free' | 'held' | 'rail' | 'gone';

export interface Rail3 {
  points: [number, number, number][];
  t: number;
  duration: number;
  to: string;
}

export interface GameHooks {
  narrate(card: NarrationCard): Promise<void>;
  toast(text: string): void;
  ending(id: string, score: number): void;
  gameOver(zone: string): void;
  sound?(kind: string): void;
  /** 達成目標的特寫開始（spot）與結束（null） */
  spotlight?(spot: Spotlight | null): void;
  /** 進區塊時的導覽（由 UI 決定要不要播：例如只播第一次） */
  tour?(zone: ZoneDef, force?: boolean): Promise<void>;
}

export interface Spotlight {
  title: string;
  text: string;
  /** 世界座標：鏡頭框住這一點與球 */
  at: V;
}

/** 特寫時物理放慢的倍率，與持續的物理時間（實際秒數 = SPOT_TIME / SLOWMO / timeScale） */
export const SLOWMO = 0.12;
export const SPOT_TIME = 0.3;

const SCORES: Record<GameEvent['type'], number> = {
  hit: 500,
  drop: 300,
  bank: 2000,
  bumper: 100,
  sling: 10,
  rollover: 1000,
  spin: 0, // 依圈數另計
  saucer: 3000,
  flip: 0,
};

export class Game {
  physics: Physics;
  zones = new Map<string, ZoneDef>();
  zone: ZoneDef;
  mode: BallMode = 'gone';
  score = 0;
  balls: number;
  lamps = new Map<string, LampState>(); // key zone:id
  flags: Record<string, unknown> = {};
  rail: Rail3 | null = null;
  /** 達成目標的特寫（慢動作中） */
  spot: Spotlight | null = null;
  /** 暫停層數（敘事卡、進區塊流程可重疊） */
  private pauseDepth = 0;
  /** 玩家按的暫停（和敘事暫停分開記，互不解除對方） */
  userPaused = false;
  get paused(): boolean {
    return this.pauseDepth > 0 || this.userPaused;
  }
  /** 敘事卡或導覽正在進行（不含玩家按的暫停） */
  get narrating(): boolean {
    return this.pauseDepth > 0;
  }

  setUserPaused(on: boolean): void {
    this.userPaused = on;
    this.physics.input.left = this.physics.input.right = false;
    this.plungerHeld = false;
    this.plungerCharge = 0;
  }
  plungerCharge = 0;
  plungerHeld = false;
  ballSaveUntil = 0;
  heldSaucer: ElementRT | null = null;
  ended = false;
  /** 在區塊中開始時的分數（game over 重來用） */
  private zoneStartScore = 0;
  private gateArmed = false;
  private accum = 0;
  private stillTime = 0;
  private holdAnim: { from: V; to: V; t: number } | null = null;
  /** 以物理時間計的計時器（暫停時不走） */
  private timers: { at: number; fn: () => void }[] = [];

  after(seconds: number, fn: () => void): void {
    this.timers.push({ at: this.physics.time + seconds, fn });
  }

  constructor(
    public table: TableDef,
    public hooks: GameHooks,
  ) {
    this.physics = new Physics();
    for (const z of table.zones) {
      this.zones.set(z.id, z);
      this.physics.addZone(z.id, z.origin, z.elements);
    }
    this.zone = this.zones.get(table.start)!;
    this.balls = table.balls;
  }

  // ---------- 座標 ----------
  toWorld(zone: ZoneDef, p: V): V {
    return [zone.origin[0] + p[0], zone.origin[1] + p[1]];
  }

  zoneAt(p: V): ZoneDef | null {
    for (const z of this.zones.values()) {
      const [x0, y0, x1, y1] = z.bounds;
      const lx = p[0] - z.origin[0];
      const ly = p[1] - z.origin[1];
      if (lx >= x0 && lx <= x1 && ly >= y0 && ly <= y1) return z;
    }
    return null;
  }

  // ---------- 流程 ----------
  async start(): Promise<void> {
    await this.hooks.narrate(this.table.intro);
    await this.enterZone(this.zone.id);
  }

  async enterZone(id: string): Promise<void> {
    const z = this.zones.get(id)!;
    this.zone = z;
    this.zoneStartScore = this.score;
    this.serve(true);
    this.pauseDepth++;
    try {
      await z.onEnter?.(this.api(z));
      if (z.tour?.length) await this.hooks.tour?.(z);
    } finally {
      this.pauseDepth--;
    }
  }

  /** 重看目前區塊的導覽（暫停遊戲） */
  async replayTour(): Promise<void> {
    const z = this.zone;
    if (!z.tour?.length || this.paused || this.ended || this.mode === 'rail') return;
    this.pauseDepth++;
    this.physics.input.left = this.physics.input.right = false;
    try {
      await this.hooks.tour?.(z, true);
    } finally {
      this.pauseDepth--;
    }
  }

  /** 出球；grantSave=新的一球（進區塊或失球後）才給球保，球保救回的球不再給 */
  serve(grantSave: boolean): void {
    const z = this.zone;
    this.heldSaucer = null;
    if (grantSave) this.ballSaveUntil = this.physics.time + (z.ballSave ?? 8);
    if (z.serve.kind === 'plunger') {
      const pl = this.physics.element(z.id, z.serve.plunger)!;
      const spec = pl.spec as Extract<typeof pl.spec, { kind: 'plunger' }>;
      const x = (spec.lane[0] + spec.lane[1]) / 2;
      this.physics.release(this.toWorld(z, [x, spec.restY + BALL_R + 0.05]), [0, 0], this.physics.layerOf(z.id));
      this.physics.setGate(pl, false);
      this.gateArmed = false;
      this.mode = 'plunger';
    } else {
      this.physics.release(this.toWorld(z, z.serve.at), z.serve.vel, this.physics.layerOf(z.id, z.serve.layer));
      this.mode = 'free';
    }
  }

  restartZone(): void {
    this.balls = this.table.balls;
    this.score = this.zoneStartScore;
    this.ended = false;
    void this.enterZone(this.zone.id);
  }

  // ---------- 輸入 ----------
  setFlipper(side: 'left' | 'right', down: boolean): void {
    const was = this.physics.input[side];
    this.physics.input[side] = down;
    if (down && !was && !this.paused) {
      this.hooks.sound?.('flip');
      this.dispatch(this.zone, { type: 'flip', side });
    }
  }

  setPlunger(down: boolean): void {
    if (this.mode !== 'plunger' || this.paused) {
      this.plungerHeld = false;
      this.plungerCharge = 0;
      return;
    }
    if (down) {
      this.plungerHeld = true;
    } else if (this.plungerHeld) {
      this.plungerHeld = false;
      const pl = this.physics.element(this.zone.id, (this.zone.serve as { plunger: string }).plunger)!;
      const spec = pl.spec as Extract<typeof pl.spec, { kind: 'plunger' }>;
      const v = spec.minSpeed + (spec.maxSpeed - spec.minSpeed) * this.plungerCharge;
      const p = this.physics.ballPos();
      this.physics.release(p, [0, v]);
      this.plungerCharge = 0;
      this.hooks.sound?.('plunge');
    }
  }

  // ---------- 主迴圈 ----------
  update(frameDt: number): void {
    if (this.paused || this.ended) return;
    this.accum += Math.min(frameDt, 0.05) * (this.table.timeScale ?? 1) * (this.spot ? SLOWMO : 1);
    while (this.accum >= DT) {
      this.accum -= DT;
      this.fixedStep();
      if (this.paused) {
        this.accum = 0;
        break;
      }
    }
  }

  private fixedStep(): void {
    const ph = this.physics;
    if (this.plungerHeld) this.plungerCharge = Math.min(1, this.plungerCharge + DT / 0.9);

    if (this.mode === 'rail' && this.rail) {
      this.rail.t += DT / this.rail.duration;
      ph.step();
      if (this.rail.t >= 1) {
        const to = this.rail.to;
        this.rail = null;
        void this.enterZone(to);
      }
      return;
    }
    if (this.holdAnim) {
      const a = this.holdAnim;
      a.t = Math.min(1, a.t + DT / 0.18);
      ph.moveHeld([a.from[0] + (a.to[0] - a.from[0]) * a.t, a.from[1] + (a.to[1] - a.from[1]) * a.t]);
    }

    const hits = ph.step();
    for (const h of hits) {
      if (this.paused) break; // 敘事卡開了，同一步其餘碰撞不再處理
      this.onHit(h.el, h.ev);
    }
    if (this.timers.length && !this.paused) {
      const due = this.timers.filter((t) => t.at <= ph.time);
      this.timers = this.timers.filter((t) => t.at > ph.time);
      for (const t of due) t.fn();
    }
    if (this.paused) return;

    const p = ph.ballPos();
    // plunger 出球道的閘
    if (this.zone.serve.kind === 'plunger') {
      const pl = ph.element(this.zone.id, this.zone.serve.plunger)!;
      const spec = pl.spec as Extract<typeof pl.spec, { kind: 'plunger' }>;
      const local: V = [p[0] - this.zone.origin[0], p[1] - this.zone.origin[1]];
      const inLane = local[0] > spec.lane[0] && local[1] < spec.gate[0][1] + 2;
      if (!this.gateArmed && local[1] > spec.gateArmY) {
        this.gateArmed = true;
        ph.setGate(pl, true);
      }
      if (this.mode === 'free' && inLane && local[1] < spec.restY + 4 && !this.gateArmed) this.mode = 'plunger';
      if (this.mode === 'plunger' && !inLane) this.mode = 'free';
      if (this.mode === 'plunger' && local[1] > spec.restY + 6) this.mode = 'free';
    }

    // 卡球救援：球長時間不動（且不在打把上、不在出球道）就輕推
    if (this.mode === 'free' && !ph.isHeld()) {
      const v = ph.ball.linvel();
      if (Math.hypot(v.x, v.y) < 3) this.stillTime += DT;
      else this.stillTime = 0;
      const onFlipper = ph.flippers.some((f) => f.zone === this.zone.id && Math.hypot(p[0] - f.pivot[0], p[1] - f.pivot[1]) < f.length + 3);
      if (this.stillTime > 2.5 && !onFlipper) {
        this.stillTime = 0;
        ph.ball.setLinvel({ x: (Math.random() - 0.5) * 60, y: 40 }, true);
        this.hooks.toast('搖檯');
      }
    }
  }

  private onHit(el: ElementRT, ev: GameEvent): void {
    const zone = this.zones.get(el.zone)!;
    if (ev.type === 'hit' && ev.id === '__drain') {
      this.onDrain();
      return;
    }
    if (zone !== this.zone) return;
    if (ev.type === 'saucer') {
      if (this.heldSaucer) return;
      this.captureInSaucer(el);
    }
    this.score += ev.type === 'spin' ? ev.turns * 110 : (SCORES[ev.type] ?? 0);
    this.hooks.sound?.((el.spec.kind === 'bumper' && el.spec.sound) || ev.type);
    this.dispatch(zone, ev);
    if (ev.type === 'drop') {
      const bank = this.physics.elements.filter(
        (e) => e.zone === zone.id && e.spec.kind === 'drop' && e.spec.bank === ev.bank,
      );
      if (bank.every((e) => e.down)) {
        this.score += SCORES.bank;
        this.dispatch(zone, { type: 'bank', bank: ev.bank });
      }
    }
    if (ev.type === 'saucer' && this.heldSaucer === el && this.mode === 'held' && !this.rail) {
      // 規則沒有接手 → 預設彈出
      const id = (el.spec as { id: string }).id;
      this.after(0.7, () => {
        if (this.heldSaucer === el && this.mode === 'held' && !this.rail) this.eject(zone, id);
      });
    }
  }

  private captureInSaucer(el: ElementRT): void {
    const spec = el.spec as Extract<typeof el.spec, { kind: 'saucer' }>;
    const c = this.toWorld(this.zones.get(el.zone)!, spec.at);
    const p = this.physics.ballPos();
    this.physics.hold();
    this.holdAnim = { from: p, to: c, t: 0 };
    this.heldSaucer = el;
    this.mode = 'held';
  }

  eject(zone: ZoneDef, saucerId: string): void {
    const el = this.physics.element(zone.id, saucerId);
    if (!el || this.heldSaucer !== el) return;
    const spec = el.spec as Extract<typeof el.spec, { kind: 'saucer' }>;
    const c = this.toWorld(zone, spec.at);
    const d = Math.hypot(spec.eject[0], spec.eject[1]);
    const off = spec.r + BALL_R * 0.6;
    this.holdAnim = null;
    this.physics.release([c[0] + (spec.eject[0] / d) * off, c[1] + (spec.eject[1] / d) * off], spec.eject);
    this.mode = 'free';
    // 離開托盤一小段時間後才再次可被吸
    this.after(0.4, () => {
      if (this.heldSaucer === el) this.heldSaucer = null;
    });
  }

  private onDrain(): void {
    if (this.mode !== 'free' && this.mode !== 'plunger') return;
    // 特寫的慢動作裡落球不算：玩家來不及反應
    if (this.spot) {
      this.serve(false);
      return;
    }
    if (this.physics.time < this.ballSaveUntil) {
      this.ballSaveUntil = 0;
      this.hooks.toast('球保：再來一次');
      this.serve(false);
      return;
    }
    this.balls -= 1;
    this.hooks.sound?.('drain');
    if (this.balls <= 0) {
      this.mode = 'gone';
      this.physics.hold([this.physics.ballPos()[0], -500]);
      this.ended = true;
      this.hooks.gameOver(this.zone.id);
      return;
    }
    this.hooks.toast(`失球，剩 ${this.balls} 球`);
    this.serve(true);
  }

  // ---------- 達成目標的特寫 ----------
  async spotlight(zone: ZoneDef, spot: { title: string; text: string; focus?: string; sound?: string }): Promise<void> {
    const el = spot.focus ? this.physics.element(zone.id, spot.focus) : undefined;
    const at: V = el && 'at' in el.spec ? this.toWorld(zone, el.spec.at) : this.physics.ballPos();
    const s: Spotlight = { title: spot.title, text: spot.text, at };
    this.spot = s;
    this.hooks.sound?.(spot.sound ?? 'goal');
    this.hooks.spotlight?.(s);
    await new Promise<void>((resolve) => this.after(SPOT_TIME, resolve));
    if (this.spot === s) {
      this.spot = null;
      this.hooks.spotlight?.(null);
    }
  }

  // ---------- 鐵軌 ----------
  railFor(from: string, to: string): RailDef | undefined {
    return this.table.rails.find((r) => r.from === from && r.to === to);
  }

  startRail(to: string): void {
    const dest = this.zones.get(to)!;
    const p = this.physics.ballPos();
    const rail = this.railFor(this.zone.id, to);
    const end: V = dest.serve.kind === 'kick' ? this.toWorld(dest, dest.serve.at) : this.toWorld(dest, [0, 40]);
    const h = this.physics.ballHeight();
    const pts: [number, number, number][] = [[p[0], p[1], h], [p[0], p[1] + 2, h + 7], ...(rail?.via ?? []), [end[0], end[1] + 3, 8], [end[0], end[1], BALL_R]];
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    this.physics.hold();
    this.holdAnim = null;
    this.heldSaucer = null;
    this.mode = 'rail';
    this.rail = { points: pts, t: 0, duration: Math.max(1.6, len / 85), to };
    this.hooks.sound?.('rail');
  }

  // ---------- 給區塊規則的 API ----------
  api(zone: ZoneDef): ZoneApi {
    const game = this;
    return {
      zoneId: zone.id,
      flags: this.flags,
      score: (n) => {
        game.score += n;
      },
      lamp: (id, state) => {
        game.lamps.set(`${zone.id}:${id}`, state);
      },
      lampState: (id) => game.lamps.get(`${zone.id}:${id}`) ?? 'off',
      resetBank: (bank) => {
        for (const e of game.physics.elements)
          if (e.zone === zone.id && e.spec.kind === 'drop' && e.spec.bank === bank) game.physics.setDrop(e, false);
      },
      toast: (t) => game.hooks.toast(t),
      narrate: async (card) => {
        game.pauseDepth++;
        game.physics.input.left = false;
        game.physics.input.right = false;
        try {
          await game.hooks.narrate(card);
        } finally {
          game.pauseDepth--;
        }
      },
      capture: async () => {
        if (game.mode === 'held') return;
        game.physics.hold();
        game.mode = 'held';
      },
      transfer: async (to) => {
        game.startRail(to);
      },
      eject: (id) => game.eject(zone, id),
      spotlight: (spot) => game.spotlight(zone, spot),
      sound: (kind) => game.hooks.sound?.(kind),
      ending: (id) => {
        game.ended = true;
        game.mode = 'gone';
        game.hooks.ending(id, game.score);
      },
    };
  }

  dispatch(zone: ZoneDef, ev: GameEvent): void {
    zone.onEvent?.(this.api(zone), ev);
  }

  /** 目前球所在的 3D 位置（給繪圖用） */
  ball3(): [number, number, number] {
    if (this.mode === 'rail' && this.rail) return sampleRail(this.rail.points, this.rail.t);
    const [x, y] = this.physics.ballPos();
    return [x, y, this.physics.ballHeight()];
  }
}

/** Catmull-Rom 取樣 */
export function sampleRail(pts: [number, number, number][], t: number): [number, number, number] {
  const n = pts.length - 1;
  const f = Math.min(Math.max(t, 0), 1) * n;
  const i = Math.min(Math.floor(f), n - 1);
  const u = f - i;
  const p0 = pts[Math.max(i - 1, 0)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(i + 2, n)];
  const out: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    out[k] =
      0.5 *
      (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u);
  }
  return out;
}
