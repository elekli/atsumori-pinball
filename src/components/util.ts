import type { ElementSpec, V } from '../engine/types';

/** 小數點後 6 位：避免 -16 + 4.8 × 2 = -6.3999999 這種浮點尾巴 */
export const r6 = (n: number): number => Math.round(n * 1e6) / 1e6;
export const along = (from: V, step: V, i: number): V => [r6(from[0] + step[0] * i), r6(from[1] + step[1] * i)];
/** 左右鏡像（x → -x），朝向 θ → 180° - θ */
export const mirrorX = ([x, y]: V): V => [-x, y];
export const mirrorFacing = (deg: number): number => 180 - deg;

/** 把一組機關放到某一層（高台上的機關） */
export function onLayer(layer: string, els: ElementSpec[]): ElementSpec[] {
  return els.map((e) => ({ ...e, layer }));
}
