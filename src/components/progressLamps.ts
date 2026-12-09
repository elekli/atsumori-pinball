import type { ElementSpec, V } from '../engine/types';
import { along } from './util';

export interface ProgressLampsOptions {
  /** id 前綴：第 i 盞是 `${prefix}${i + 1}` */
  prefix: string;
  from: V;
  step: V;
  n: number;
  r: number;
  /** 箭頭朝向（度），預設朝上 */
  arrow?: number;
}

/** 進度燈：一排箭頭燈片，指向要打的目標；亮幾盞代表打中幾次（不寫字） */
export function progressLamps(o: ProgressLampsOptions): ElementSpec[] {
  return Array.from({ length: o.n }, (_, i) => ({
    kind: 'lamp' as const,
    id: `${o.prefix}${i + 1}`,
    at: along(o.from, o.step, i),
    r: o.r,
    ...(o.arrow !== undefined ? { arrow: o.arrow } : {}),
  }));
}
