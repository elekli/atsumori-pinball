import type { ElementSpec, V } from './types';

// 標準區塊外框：上方圓拱、兩側牆、inlane（含連擊感應片）、彈弓（slingshot）、一對下打把、出口（drain）。
// 沒有 outlane：三球制的敘事遊戲，邊路直接失球太重，球從 inlane 一律回到打把。
// 每個區塊都從這裡起手，再加上自己的機關。

export interface FrameOptions {
  hw?: number; // 半寬
  height?: number;
  plunger?: boolean;
  flipperLength?: number;
  slings?: boolean;
  /** 發射桿速度 [最小, 最大]；檯面越長要越大 */
  plungerSpeed?: [number, number];
}

export const BALL_R = 1.35;
export const PLUNGER_INNER_X = 21;

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k];
const norm = (a: V): V => {
  const l = Math.hypot(a[0], a[1]);
  return [a[0] / l, a[1] / l];
};

export function arcPoints(c: V, r: number, a0: number, a1: number, n: number): V[] {
  const pts: V[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return pts;
}

/** 在 funnel 線上方平移 offset 處，取 x 對應的點 */
function onOffsetLine(p0: V, p1: V, offset: number, x: number, sideSign: number): V {
  const d = norm(sub(p1, p0));
  // 法向量朝上
  let n: V = [-d[1], d[0]];
  if (n[1] < 0) n = mul(n, -1);
  const q0 = add(p0, mul(n, offset));
  const t = (x - q0[0]) / d[0];
  void sideSign;
  return add(q0, mul(d, t));
}

export function standardFrame(opts: FrameOptions = {}): ElementSpec[] {
  const hw = opts.hw ?? 25;
  const H = opts.height ?? 80;
  const L = opts.flipperLength ?? 9;
  const arcC: V = [0, H - hw];
  const pivotX = 10;
  const pivotY = 11;
  const funnelTop = 22;
  const rightX = opts.plunger ? PLUNGER_INNER_X : hw;
  const els: ElementSpec[] = [];

  const lp: V = [-pivotX, pivotY];
  const rp: V = [pivotX, pivotY];
  const lEnd: V = [-pivotX - 0.6, pivotY + 1.2];
  const rEnd: V = [pivotX + 0.6, pivotY + 1.2];

  // 左半外框 + 圓拱 + 右半外框
  const arc = arcPoints(arcC, hw, Math.PI, 0, 28);
  if (opts.plunger) {
    els.push({
      kind: 'wall',
      id: 'outer',
      points: [[-pivotX - 0.6, -3], lEnd, [-hw, funnelTop], ...arc, [hw, 1], [PLUNGER_INNER_X, 1], [PLUNGER_INNER_X, H - hw - 5]],
    });
    els.push({ kind: 'wall', id: 'funnelR', points: [[PLUNGER_INNER_X, funnelTop], rEnd, [pivotX + 0.6, -3]] });
  } else {
    els.push({
      kind: 'wall',
      id: 'outer',
      points: [[-pivotX - 0.6, -3], lEnd, [-hw, funnelTop], ...arc, [hw, funnelTop], rEnd, [pivotX + 0.6, -3]],
    });
  }
  // 底部封口（球掉到這裡就是 drain）
  els.push({ kind: 'wall', id: 'floor', points: [[-pivotX - 0.6, -3], [pivotX + 0.6, -3]], visible: false });
  els.push({ kind: 'drain', id: 'drain', rect: [-pivotX, -3, pivotX, 3.5] });

  els.push({ kind: 'post', at: lp, r: 1.0 });
  els.push({ kind: 'post', at: rp, r: 1.0 });
  els.push({ kind: 'flipper', id: 'L', side: 'left', pivot: lp, length: L, rest: -32, up: 28 });
  els.push({ kind: 'flipper', id: 'R', side: 'right', pivot: rp, length: L, rest: -32, up: 28 });

  if (opts.slings !== false) {
    // 左彈弓：底邊與 funnel 平行、上移 4.2（中間就是 inlane）
    const lf0: V = [-hw, funnelTop];
    const b1 = onOffsetLine(lf0, lEnd, 4.4, -hw + 4.2, 1);
    const b2 = onOffsetLine(lf0, lEnd, 4.4, -pivotX - 3.6, 1);
    const t: V = [b1[0], b1[1] + 10];
    els.push({ kind: 'sling', id: 'slingL', tri: [t, b1, b2], face: [0, 2] });
    const rf0: V = [rightX, funnelTop];
    const c1 = onOffsetLine(rf0, rEnd, 4.4, rightX - 4.2, -1);
    const c2 = onOffsetLine(rf0, rEnd, 4.4, pivotX + 3.6, -1);
    const t2: V = [c1[0], c1[1] + 10];
    els.push({ kind: 'sling', id: 'slingR', tri: [t2, c2, c1], face: [0, 1] });
    // inlane 上的感應片：球從這裡滾回打把，接著打中目標算連擊
    els.push({ kind: 'rollover', id: 'inL', at: onOffsetLine(lf0, lEnd, 2.2, -hw + 7.5, 1), r: 0.9, label: '連', inlane: true });
    els.push({ kind: 'rollover', id: 'inR', at: onOffsetLine(rf0, rEnd, 2.2, rightX - 7.5, -1), r: 0.9, label: '連', inlane: true });
  }

  if (opts.plunger) {
    els.push({
      kind: 'plunger',
      id: 'plunger',
      lane: [PLUNGER_INNER_X, hw],
      restY: 3,
      gate: [
        [hw, H - hw - 2],
        [PLUNGER_INNER_X, H - hw - 5],
      ],
      gateArmY: H - hw + 4,
      minSpeed: opts.plungerSpeed?.[0] ?? 110,
      maxSpeed: opts.plungerSpeed?.[1] ?? 270,
    });
  }
  return els;
}
