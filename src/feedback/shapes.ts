import { BALL_R } from '../engine/frame';
import { inside } from '../engine/physics';
import type { ElementSpec, V } from '../engine/types';

// 機關在俯視圖上的輪廓：點選、描邊、找出筆畫碰到哪些機關。座標一律是區塊座標（cm）。

export type Shape = { circle: V; r: number } | { line: V[]; closed: boolean; /** 線的半寬 */ pad: number };

export const dist = (a: V, b: V): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const r1 = (n: number): number => Math.round(n * 10) / 10 + 0;
export const rv = (p: V): V => [r1(p[0]), r1(p[1])];

const rectPoints = ([x0, y0, x1, y1]: [number, number, number, number]): V[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function shapeOf(s: ElementSpec): Shape {
  switch (s.kind) {
    case 'post':
    case 'bumper':
    case 'rollover':
    case 'saucer':
    case 'hole':
    case 'lamp':
      return { circle: s.at, r: s.r };
    case 'target':
    case 'drop':
    case 'spinner': {
      // facing 是板面的法線；板子沿垂直方向展開
      const a = ((s.facing + 90) * Math.PI) / 180;
      const h: V = [(Math.cos(a) * s.w) / 2, (Math.sin(a) * s.w) / 2];
      return { line: [[s.at[0] - h[0], s.at[1] - h[1]], [s.at[0] + h[0], s.at[1] + h[1]]], closed: false, pad: 0.5 };
    }
    case 'flipper': {
      const a = (s.rest * Math.PI) / 180;
      const dir = s.side === 'left' ? 1 : -1;
      return { line: [s.pivot, [s.pivot[0] + dir * Math.cos(a) * s.length, s.pivot[1] + Math.sin(a) * s.length]], closed: false, pad: 1 };
    }
    case 'wall':
      return { line: s.points, closed: !!s.closed, pad: 0.4 };
    case 'sling':
      return { line: s.tri, closed: true, pad: 0.3 };
    case 'ramp':
      return { line: s.path, closed: false, pad: s.width / 2 };
    case 'deck':
      return { line: s.outline, closed: true, pad: 0 };
    case 'surface':
      return { line: s.points, closed: true, pad: 0 };
    case 'drain':
    case 'wind':
      return { line: rectPoints(s.rect), closed: true, pad: 0 };
    case 'plunger':
      return { line: rectPoints([s.lane[0], 0, s.lane[1], s.restY + 4]), closed: true, pad: 0 };
  }
}

function segDist(p: V, a: V, b: V): number {
  const d: V = [b[0] - a[0], b[1] - a[1]];
  const l2 = d[0] ** 2 + d[1] ** 2;
  const t = l2 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0;
  return dist(p, [a[0] + d[0] * t, a[1] + d[1] * t]);
}

/** 點到輪廓的距離；在裡面是 0。牆就算封閉也只算線本身 */
export function shapeDist(sh: Shape, p: V, filled = true): number {
  if ('circle' in sh) return Math.max(0, dist(sh.circle, p) - sh.r);
  if (sh.closed && filled && inside(sh.line, p)) return 0;
  const pts = sh.closed ? [...sh.line, sh.line[0]] : sh.line;
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, segDist(p, pts[i - 1], pts[i]));
  return Math.max(0, best - sh.pad);
}

export const specDist = (s: ElementSpec, p: V): number => shapeDist(shapeOf(s), p, s.kind !== 'wall');

/** 機關的代表點 */
export function anchorOf(s: ElementSpec): V {
  if ('at' in s) return s.at;
  if (s.kind === 'flipper') return s.pivot;
  const sh = shapeOf(s);
  if ('circle' in sh) return sh.circle;
  if (s.kind === 'ramp' || s.kind === 'wall') return sh.line[0];
  const n = sh.line.length;
  return [sh.line.reduce((a, q) => a + q[0], 0) / n, sh.line.reduce((a, q) => a + q[1], 0) / n];
}

/** 機關的稱呼：有 id 用 id，沒有就用種類加座標（在 geometry.ts 裡搜得到） */
export function labelOf(s: ElementSpec): string {
  if ('id' in s && s.id) return s.id;
  const [x, y] = anchorOf(s);
  return `${s.kind}@${x},${y}`;
}

/** 看不見、指了也沒意義的 */
const HIDDEN = (s: ElementSpec): boolean => s.kind === 'drain' || (s.kind === 'wall' && s.visible === false);
/** 越大片的越後選：手指同時碰到小機關與它底下的高台時，要的是小機關 */
const RANK: Partial<Record<ElementSpec['kind'], number>> = { ramp: 0.5, sling: 0.5, plunger: 0.5, wall: 0.8, deck: 2, surface: 3 };

/** 點 p 附近（tol cm 內）最像要指的機關 */
export function pick(specs: ElementSpec[], p: V, tol: number): ElementSpec | null {
  let best: ElementSpec | null = null;
  let score = Infinity;
  for (const s of specs) {
    // 氣流蓋住整片檯面又看不見：不給點，畫線經過時才列出
    if (HIDDEN(s) || s.kind === 'wind') continue;
    const d = specDist(s, p);
    if (d > tol) continue;
    const k = d + (RANK[s.kind] ?? 0);
    if (k < score) {
      score = k;
      best = s;
    }
  }
  return best;
}

/** 筆畫經過（球寬以內）的機關，依碰到的先後；圈選時再加上圈在裡面的 */
export function touched(specs: ElementSpec[], stroke: V[], closed: boolean): ElementSpec[] {
  const hits: { s: ElementSpec; i: number }[] = [];
  const pts = densify(stroke, 1);
  for (const s of specs) {
    if (HIDDEN(s)) continue;
    let i = pts.findIndex((p) => specDist(s, p) <= BALL_R);
    if (i < 0 && closed && inside(stroke, anchorOf(s))) i = pts.length;
    if (i >= 0) hits.push({ s, i });
  }
  return hits.sort((a, b) => a.i - b.i).map((h) => h.s);
}

/** 沿折線補點，相鄰不超過 step */
export function densify(path: V[], step: number): V[] {
  const out: V[] = path.length ? [path[0]] : [];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/** Ramer–Douglas–Peucker：去掉偏離不到 tol 的點 */
export function simplify(path: V[], tol: number): V[] {
  if (path.length < 3) return path.slice();
  let k = 0;
  let max = 0;
  const [a, b] = [path[0], path[path.length - 1]];
  for (let i = 1; i < path.length - 1; i++) {
    const d = segDist(path[i], a, b);
    if (d > max) {
      max = d;
      k = i;
    }
  }
  if (max <= tol) return [a, b];
  return [...simplify(path.slice(0, k + 1), tol).slice(0, -1), ...simplify(path.slice(k), tol)];
}

/** 抓住折線上離 grab 最近的一點拉 delta：附近跟著彎，越遠動得越少 */
export function bend(path: V[], grab: V, delta: V): V[] {
  const pts = densify(path, 3);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  let g = 0;
  pts.forEach((p, i) => {
    if (dist(p, grab) < dist(pts[g], grab)) g = i;
  });
  const reach = cum[cum.length - 1] * 0.45;
  return pts.map((p, i) => {
    const u = Math.min(1, Math.abs(cum[i] - cum[g]) / reach);
    const w = (1 + Math.cos(u * Math.PI)) / 2;
    return [p[0] + delta[0] * w, p[1] + delta[1] * w];
  });
}

export function moveShape(sh: Shape, d: V): Shape {
  const m = (p: V): V => [p[0] + d[0], p[1] + d[1]];
  return 'circle' in sh ? { ...sh, circle: m(sh.circle) } : { ...sh, line: sh.line.map(m) };
}
