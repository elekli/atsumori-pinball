import type { ElementSpec, V } from '../engine/types';
import { follow, type Trail } from './recorder';
import { badgeAt, findSpec, ghostOf, KEEP, membersOf, nodesOf, type Note } from './report';
import { shapeOf, type Shape } from './shapes';

// 把標註畫在俯視圖上：編輯畫面與存檔的 board.png 共用。

/** 區塊座標 → 畫布像素 */
export interface Mapping {
  scale: number;
  to(p: V): V;
}

const INK = '#22e0ff';
const GREEN = '#7dffb0';
const TRAIL = '#ffd84a';
const HALO = 'rgba(8, 12, 20, 0.75)';
export const BADGE_R = 12;

function trace(g: CanvasRenderingContext2D, m: Mapping, sh: Shape): void {
  g.beginPath();
  if ('circle' in sh) {
    const [x, y] = m.to(sh.circle);
    g.arc(x, y, Math.max(4, sh.r * m.scale), 0, Math.PI * 2);
    return;
  }
  sh.line.forEach((p, i) => (i ? g.lineTo(...m.to(p)) : g.moveTo(...m.to(p))));
  if (sh.closed) g.closePath();
}

/** 描邊：深色墊底，任何底圖上都看得清 */
function stroke(g: CanvasRenderingContext2D, color: string, width: number, dash: number[] = []): void {
  g.setLineDash([]);
  g.strokeStyle = HALO;
  g.lineWidth = width + 3;
  g.stroke();
  g.setLineDash(dash);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
  g.setLineDash([]);
}

function drawShape(g: CanvasRenderingContext2D, m: Mapping, sh: Shape, color: string, dash: number[] = []): void {
  // 有寬度的（斜坡、靶）先鋪半透明的帶子
  if (!('circle' in sh) && !sh.closed && sh.pad * m.scale > 2) {
    trace(g, m, sh);
    g.globalAlpha = 0.35;
    g.strokeStyle = color;
    g.lineWidth = sh.pad * 2 * m.scale;
    g.stroke();
    g.globalAlpha = 1;
  }
  trace(g, m, sh);
  stroke(g, color, 2, dash);
}

function arrowHead(g: CanvasRenderingContext2D, from: V, to: V, color: string, size = 12): void {
  const a = Math.atan2(to[1] - from[1], to[0] - from[0]);
  g.beginPath();
  for (const s of [-1, 1]) {
    g.moveTo(to[0], to[1]);
    g.lineTo(to[0] - size * Math.cos(a + s * 0.5), to[1] - size * Math.sin(a + s * 0.5));
  }
  stroke(g, color, 3);
}

function drawPath(g: CanvasRenderingContext2D, m: Mapping, path: V[], closed: boolean, color: string): void {
  trace(g, m, { line: path, closed, pad: 0 });
  stroke(g, color, 3);
  if (closed || path.length < 2) return;
  const end = m.to(path[path.length - 1]);
  // 手指抬起前常會抖一下：箭頭方向取離終點至少 14 px 的點
  let from = m.to(path[0]);
  for (let i = path.length - 2; i >= 0; i--) {
    const q = m.to(path[i]);
    if (Math.hypot(q[0] - end[0], q[1] - end[1]) >= 14) {
      from = q;
      break;
    }
  }
  arrowHead(g, from, end, color);
}

export function drawTrail(g: CanvasRenderingContext2D, m: Mapping, trail: Trail): void {
  const pts = trail.points;
  if (pts.length < 2) return;
  const t0 = pts[0].t;
  g.lineCap = 'round';
  for (const [color, w] of [[HALO, 4.5], [TRAIL, 2]] as const) {
    g.strokeStyle = color;
    g.lineWidth = w;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].cut) continue;
      // 越舊越淡
      g.globalAlpha = 0.45 + 0.55 * ((pts[i].t - t0) / (-t0 || 1));
      g.beginPath();
      g.moveTo(...m.to(pts[i - 1].at));
      g.lineTo(...m.to(pts[i].at));
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  for (const e of trail.events) {
    const [x, y] = m.to(e.at);
    g.beginPath();
    g.arc(x, y, e.type === 'flip' ? 5 : 3.5, 0, Math.PI * 2);
    g.fillStyle = e.type === 'flip' ? '#ffffff' : e.type === 'drain' ? '#ff5a4a' : TRAIL;
    g.fill();
    g.strokeStyle = HALO;
    g.lineWidth = 1.5;
    g.stroke();
  }
}

/** 選到的球路節點：圈起來，並描出它之後的球路 */
export function drawNode(g: CanvasRenderingContext2D, m: Mapping, trail: Trail, index: number, color: string): void {
  const { path } = follow(trail, index);
  g.lineCap = g.lineJoin = 'round';
  if (path.length > 1) {
    trace(g, m, { line: path.map((p) => p.at), closed: false, pad: 0 });
    stroke(g, color, 3);
  }
  const [x, y] = m.to(trail.events[index].at);
  g.beginPath();
  g.arc(x, y, 8, 0, Math.PI * 2);
  stroke(g, color, 2.5);
}

export function drawHover(g: CanvasRenderingContext2D, m: Mapping, spec: ElementSpec): void {
  g.globalAlpha = 0.8;
  drawShape(g, m, shapeOf(spec), '#ffffff');
  g.globalAlpha = 1;
}

export function drawNote(g: CanvasRenderingContext2D, m: Mapping, specs: ElementSpec[], n: Note, trail: Trail): void {
  const color = n.tags.includes(KEEP) ? GREEN : INK;
  g.lineCap = g.lineJoin = 'round';
  for (const i of nodesOf(n)) drawNode(g, m, trail, i, color);
  if (n.kind === 'draw') drawPath(g, m, n.path, n.closed, color);
  else {
    const s = n.target ? findSpec(specs, n.target) : undefined;
    if (s) for (const e of n.kind === 'move' && n.scope === 'group' ? membersOf(specs, s) : [s]) drawShape(g, m, shapeOf(e), color);
    if (n.kind === 'move') {
      for (const sh of ghostOf(specs, n)) drawShape(g, m, sh, color, [6, 5]);
      const [a, b] = [m.to(n.grab), m.to(badgeAt(n))];
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...b);
      stroke(g, color, 2);
      arrowHead(g, a, b, color);
    }
  }
}

export function drawBadge(g: CanvasRenderingContext2D, m: Mapping, n: Note, label: string, active = false): void {
  const [x, y] = m.to(badgeAt(n));
  g.beginPath();
  g.arc(x, y, BADGE_R, 0, Math.PI * 2);
  g.fillStyle = active ? '#ffffff' : n.tags.includes(KEEP) ? GREEN : INK;
  g.fill();
  g.strokeStyle = '#0a0f18';
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = '#0a0f18';
  g.font = '700 14px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, x, y + 0.5);
}

/** 每 10 cm 的刻度（存檔的圖用），方便對照座標 */
export function drawTicks(g: CanvasRenderingContext2D, m: Mapping, [x0, y0, x1, y1]: [number, number, number, number]): void {
  g.font = '600 11px ui-monospace, monospace';
  g.lineWidth = 1;
  g.textBaseline = 'middle';
  const text = (s: string, x: number, y: number) => {
    g.strokeStyle = HALO;
    g.lineWidth = 3;
    g.strokeText(s, x, y);
    g.fillStyle = '#ffffff';
    g.fillText(s, x, y);
  };
  const line = (a: V, b: V) => {
    g.beginPath();
    g.moveTo(...m.to(a));
    g.lineTo(...m.to(b));
    g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    g.lineWidth = 1;
    g.stroke();
  };
  for (let y = Math.ceil(y0 / 10) * 10; y < y1; y += 10) {
    line([x0, y], [x1, y]);
    g.textAlign = 'left';
    text(String(y), 3, m.to([0, y])[1]);
  }
  for (let x = Math.ceil(x0 / 10) * 10; x < x1; x += 10) {
    line([x, y0], [x, y1]);
    g.textAlign = 'center';
    text(String(x), m.to([x, 0])[0], m.to([0, y0])[1] - 8);
  }
}
