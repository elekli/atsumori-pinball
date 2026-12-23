import type { ElementSpec, V } from '../engine/types';
import { grouped, mirrorFacing, mirrorX } from './util';
import { progressLamps } from './progressLamps';

export interface ChoiceSide {
  id: string;
  sprite?: string;
}

export interface ChoicePairOptions {
  left: ChoiceSide;
  right: ChoiceSide;
  /** 左靶位置；右靶是它的左右鏡像 */
  at: V;
  /** 左靶打擊面朝向（度）；右靶鏡像 */
  facing: number;
  w: number;
  /** 每邊一排進度燈：左邊從 from 開始，右邊鏡像；id 是 `${side.id}${i}` */
  lamps?: { from: V; step: V; n: number; r: number };
}

/**
 * 抉擇靶：左右對稱的兩支 standup，代表一個敘事抉擇的兩個選項。
 * 鏡像擺放讓兩邊一樣難（balance 測試會檢查「隨便打」打中的次數相近）。
 */
export function choicePair(o: ChoicePairOptions): ElementSpec[] {
  const target = (s: ChoiceSide, at: V, facing: number): ElementSpec => ({
    kind: 'target',
    id: s.id,
    at,
    facing,
    w: o.w,
    ...(s.sprite ? { sprite: s.sprite } : {}),
  });
  const els = [target(o.left, o.at, o.facing), target(o.right, mirrorX(o.at), mirrorFacing(o.facing))];
  if (o.lamps) {
    const l = o.lamps;
    // 箭頭指向自己那一邊的靶（從燈列中間量）
    const mid: V = [l.from[0] + (l.step[0] * (l.n - 1)) / 2, l.from[1] + (l.step[1] * (l.n - 1)) / 2];
    const arrow = Math.round((Math.atan2(o.at[1] - mid[1], o.at[0] - mid[0]) * 180) / Math.PI);
    els.push(...progressLamps({ prefix: o.left.id, from: l.from, step: l.step, n: l.n, r: l.r, arrow }));
    els.push(...progressLamps({ prefix: o.right.id, from: mirrorX(l.from), step: mirrorX(l.step), n: l.n, r: l.r, arrow: mirrorFacing(arrow) }));
  }
  return grouped(`choicePair:${o.left.id}/${o.right.id}`, els);
}
