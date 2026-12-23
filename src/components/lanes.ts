import type { ElementSpec } from '../engine/types';
import { grouped } from './util';

export interface RolloverLanesOptions {
  /** 導板的 x（n 條滾道有 n + 1 支導板） */
  guides: number[];
  y0: number;
  y1: number;
  postR: number;
  /** 每條滾道中間的感應片 */
  rollovers: { id: string; sprite?: string }[];
  r: number;
}

/** 上方滾道：一排導板隔出幾條滾道，每條中間一個感應片（全亮常用來點亮別的機關） */
export function rolloverLanes(o: RolloverLanesOptions): ElementSpec[] {
  const els: ElementSpec[] = [];
  for (const x of o.guides) {
    els.push({ kind: 'wall', points: [[x, o.y0], [x, o.y1]] });
    els.push({ kind: 'post', at: [x, o.y1], r: o.postR });
    els.push({ kind: 'post', at: [x, o.y0], r: o.postR });
  }
  const y = (o.y0 + o.y1) / 2;
  o.rollovers.forEach((ro, i) => {
    const x = (o.guides[i] + o.guides[i + 1]) / 2;
    els.push({ kind: 'rollover', id: ro.id, at: [x, y], r: o.r, ...(ro.sprite ? { sprite: ro.sprite } : {}) });
  });
  return grouped(`rolloverLanes:${o.rollovers.map((r) => r.id).join('/')}`, els);
}
