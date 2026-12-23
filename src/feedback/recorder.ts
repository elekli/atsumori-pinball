import type { Game } from '../engine/game';
import type { TraceEvent, V } from '../engine/types';
import { dist, r1, rv } from './shapes';

/** 保留最近幾秒（玩家感受到的時間；球停在發射桿、托盤裡不算） */
export const TRAIL_SECONDS = 10;
/** 兩個取樣點離這麼遠就是跳過去的（重新出球、走地下通道），不連線 */
const JUMP = 14;

export interface TrailPoint {
  /** 距離按下標註幾秒（負值） */
  t: number;
  at: V;
  layer: string;
  /** cm/s */
  speed: number;
  /** 和前一點不相連 */
  cut?: boolean;
}

export interface TrailEvent {
  t: number;
  type: string;
  /** 機關 id、左右打把 */
  id?: string;
  at: V;
  speed: number;
  layer: string;
}

export interface Trail {
  points: TrailPoint[];
  events: TrailEvent[];
}

/** 球路總長（cm） */
export const trailLength = (t: Trail): number => t.points.reduce((sum, p, i) => (i && !p.cut ? sum + dist(p.at, t.points[i - 1].at) : sum), 0);

/** 一個事件之後球怎麼走：到下一次按打把、失球或出球為止，最多 2 秒 */
export interface Follow {
  path: TrailPoint[];
  /** 接著碰到的機關 */
  hits: string[];
  /** 打把擊球：打出去的方向（度，0 = 右、90 = 正上方）與速度；沒打到球就沒有 */
  shot?: { angle: number; speed: number };
}

export function follow(t: Trail, index: number): Follow {
  const e = t.events[index];
  const next = t.events.findIndex((x, i) => i > index && (x.type === 'flip' || x.type === 'drain' || x.type === 'serve'));
  const end = Math.min(e.t + 2, next < 0 ? 0 : t.events[next].t);
  const all = t.points.filter((p) => p.t >= e.t && p.t <= end);
  const cut = all.findIndex((p, i) => i > 0 && p.cut);
  const path = cut < 0 ? all : all.slice(0, cut);
  const stop = path.length ? path[path.length - 1].t : e.t;
  const hits = t.events.slice(index + 1, next < 0 ? undefined : next).flatMap((x) => (x.id && x.type !== 'release' && x.t <= stop ? [x.id] : []));
  if (e.type !== 'flip') return { path, hits };
  // 打把打中球：0.3 秒內速度突然往上
  const i = path.findIndex((p, k) => k > 0 && p.t <= e.t + 0.3 && p.speed > e.speed + 60 && p.at[1] > path[k - 1].at[1]);
  const a = path[i];
  const b = path[i + 2];
  if (i < 0 || !b) return { path, hits };
  return { path, hits, shot: { angle: Math.round((Math.atan2(b.at[1] - a.at[1], b.at[0] - a.at[0]) * 180) / Math.PI), speed: Math.round(a.speed) } };
}

type Entry<T> = T & { zone: string };

/** 記錄最近的球路與事件，給標註附上「剛剛發生什麼事」 */
export class Recorder {
  private clock = 0;
  private still = 0;
  private points: Entry<TrailPoint>[] = [];
  private events: Entry<TrailEvent>[] = [];

  constructor(private game: Game) {}

  private here(): Entry<Omit<TrailPoint, 'cut'>> {
    const g = this.game;
    const z = g.zone;
    const [x, y] = g.ball3();
    const v = g.physics.ball.linvel();
    return { zone: z.id, t: this.clock, at: [x - z.origin[0], y - z.origin[1]], layer: g.physics.ballLayer?.id ?? 'ground', speed: Math.hypot(v.x, v.y) };
  }

  /** 每幀呼叫一次，dt 是實際秒數 */
  sample(dt: number): void {
    const g = this.game;
    if (g.paused || g.ended) return;
    const h = this.here();
    // 停著的球（發射桿上、托盤裡、舉起的打把接住）半秒後不再記，免得把前面的球路擠掉
    const moving = g.transit !== null || ((g.mode === 'free' || g.mode === 'plunger') && h.speed > 5);
    this.still = moving ? 0 : this.still + dt;
    if (g.mode === 'rail' || g.mode === 'gone' || this.still > 0.5) return;
    this.clock += dt;
    this.points.push({ ...h, t: this.clock });
    const from = this.clock - TRAIL_SECONDS;
    while (this.points.length && this.points[0].t < from) this.points.shift();
    while (this.events.length && this.events[0].t < from) this.events.shift();
  }

  event(ev: TraceEvent): void {
    const id = 'id' in ev ? ev.id : ev.type === 'bank' ? ev.bank : 'side' in ev ? ev.side : undefined;
    this.events.push({ ...this.here(), type: ev.type, ...(id ? { id } : {}) });
  }

  /** 目前區塊裡的球路（區塊座標） */
  snapshot(): Trail {
    const zone = this.game.zone.id;
    const own = <T extends TrailPoint | TrailEvent>(list: Entry<T>[]) =>
      list.filter((e) => e.zone === zone).map(({ zone: _zone, ...e }) => ({ ...e, t: Math.round((e.t - this.clock) * 100) / 100, at: rv(e.at), speed: r1(e.speed) }));
    const points = own(this.points) as TrailPoint[];
    points.forEach((p, i) => {
      if (i > 0 && dist(p.at, points[i - 1].at) > JUMP) p.cut = true;
    });
    return { points, events: own(this.events) as TrailEvent[] };
  }
}
