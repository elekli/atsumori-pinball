import type { ElementSpec, V } from '../engine/types';
import { grouped } from './util';

export interface MiniFlipperOptions {
  id: string;
  side: 'left' | 'right';
  pivot: V;
  length?: number;
  layer?: string;
  /** 把落下的球導到打把上的短牆 */
  guide?: V[];
}

/** 檯面中段或高台上的小打把（含轉軸柱） */
export function miniFlipper(o: MiniFlipperOptions): ElementSpec[] {
  const layer = o.layer ? { layer: o.layer } : {};
  const els: ElementSpec[] = [
    { kind: 'flipper', id: o.id, side: o.side, pivot: o.pivot, length: o.length ?? 6.5, rest: -28, up: 26, r0: 0.9, r1: 0.5, ...layer },
    { kind: 'post', at: o.pivot, r: 0.8, ...layer },
  ];
  if (o.guide) els.push({ kind: 'wall', id: `${o.id}Guide`, points: o.guide, ...layer });
  return grouped(`miniFlipper:${o.id}`, els);
}
