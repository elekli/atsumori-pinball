import type { ElementSpec, V } from '../engine/types';
import { along, grouped } from './util';
import { progressLamps } from './progressLamps';

export interface DropBankOptions {
  bank: string;
  /** id 前綴：第 i 支是 `${prefix}${i + 1}` */
  prefix: string;
  from: V;
  step: V;
  n: number;
  facing: number;
  w: number;
  sprite?: string;
  /** 每支倒靶一盞進度燈 */
  lamps?: { prefix: string; from: V; step: V; r: number };
}

/** 一排倒靶（drop target）：全倒算一組完成（`bank` 事件），可配一排進度燈 */
export function dropBank(o: DropBankOptions): ElementSpec[] {
  const els: ElementSpec[] = Array.from({ length: o.n }, (_, i) => ({
    kind: 'drop' as const,
    id: `${o.prefix}${i + 1}`,
    bank: o.bank,
    at: along(o.from, o.step, i),
    facing: o.facing,
    w: o.w,
    ...(o.sprite ? { sprite: o.sprite } : {}),
  }));
  if (o.lamps) els.push(...progressLamps({ ...o.lamps, n: o.n }));
  return grouped(`dropBank:${o.bank}`, els);
}
