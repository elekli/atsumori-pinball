import { BALL_R } from '../engine/frame';
import { DT, Physics } from '../engine/physics';
import type { ElementSpec, TourStep, ZoneDef } from '../engine/types';

// 導覽用的「擊球計畫」：在一個只有這個區塊的物理世界裡，把球放在打把某一段上、
// 立刻擊球，記下實際軌跡與打中的機關。導覽畫軌跡、測試驗證提示都用它。

export type Shot = NonNullable<TourStep['shot']>;

/** 軌跡每幾個物理步記一點（繪圖時用來換算時間） */
export const SAMPLE_EVERY = 3;

export interface ShotPlan {
  path: [number, number, number][];
  hits: string[];
  /** 是否打中 shot.target */
  hit: boolean;
}

type FlipperSpec = Extract<ElementSpec, { kind: 'flipper' }>;

export function flipperSpec(zone: ZoneDef, id: string): FlipperSpec {
  const f = zone.elements.find((e): e is FlipperSpec => e.kind === 'flipper' && e.id === id);
  if (!f) throw new Error(`zone ${zone.id}: no flipper ${id}`);
  return f;
}

/** 打把靜止時，從轉軸往尖端的方向與朝上的法向量（區塊座標） */
export function flipperFrame(f: FlipperSpec): { d: [number, number]; n: [number, number] } {
  const rest = (f.rest * Math.PI) / 180;
  const a = f.side === 'right' ? Math.PI - rest : rest;
  const d: [number, number] = [Math.cos(a), Math.sin(a)];
  let n: [number, number] = [-d[1], d[0]];
  if (n[1] < 0) n = [-n[0], -n[1]];
  return { d, n };
}

/** 擊球點（區塊座標）：打把上 at 處、球剛好貼著打把 */
export function shotStart(f: FlipperSpec, at: number): [number, number] {
  const { d, n } = flipperFrame(f);
  const r0 = f.r0 ?? 1.1;
  const r1 = f.r1 ?? 0.6;
  const r = r0 + (r1 - r0) * at;
  const k = at * f.length;
  return [f.pivot[0] + d[0] * k + n[0] * (r + BALL_R + 0.05), f.pivot[1] + d[1] * k + n[1] * (r + BALL_R + 0.05)];
}

export function planShot(zone: ZoneDef, shot: Shot, seconds = 3): ShotPlan {
  const f = flipperSpec(zone, shot.flipper);
  const p = new Physics();
  p.addZone(zone.id, [0, 0], zone.elements);
  const { d } = flipperFrame(f);
  p.release(shotStart(f, shot.at), [d[0] * 20, d[1] * 20], p.layerOf(zone.id, f.layer));
  const path: [number, number, number][] = [];
  const hits: string[] = [];
  let hitAt = -1;
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const t = i * DT;
    p.input[f.side] = t < 0.35;
    const was = p.ballLayer?.id;
    const ids: string[] = [];
    for (const h of p.step()) {
      const ev = h.ev;
      if (ev.type === 'flip' || ev.type === 'serve') continue;
      ids.push('id' in ev ? ev.id : ev.bank);
    }
    // 進到斜坡或高台也算一個「目標」（target 可以是斜坡／高台的 id）
    if (p.ballLayer && p.ballLayer.id !== was) ids.push(p.ballLayer.id);
    for (const id of ids) {
      hits.push(id);
      if (id === shot.target && hitAt < 0) hitAt = t;
      if (id === '__drain') i = n;
    }
    if (i % SAMPLE_EVERY === 0) {
      const [x, y] = p.ballPos();
      path.push([x, y, p.ballHeight()]);
    }
    if (hitAt >= 0 && t > hitAt + 0.12) break;
  }
  p.free();
  return { path, hits, hit: hitAt >= 0 };
}

/** 掃過各支打把與擊球點，列出打得中 target 的組合（作者調導覽提示用） */
export function suggestShots(zone: ZoneDef, target: string): Shot[] {
  const out: Shot[] = [];
  for (const f of zone.elements) {
    if (f.kind !== 'flipper') continue;
    for (let at = 0.1; at <= 0.951; at += 0.05) {
      const shot = { flipper: f.id, at: +at.toFixed(2), target };
      if (planShot(zone, shot).hit) out.push(shot);
    }
  }
  return out;
}
