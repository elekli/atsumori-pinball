import type { ElementSpec, V } from '../engine/types';

/** 小數點後 6 位：避免 -16 + 4.8 × 2 = -6.3999999 這種浮點尾巴 */
const r6 = (n: number): number => Math.round(n * 1e6) / 1e6;
export const along = (from: V, step: V, i: number): V => [r6(from[0] + step[0] * i), r6(from[1] + step[1] * i)];
/** 左右鏡像（x → -x），朝向 θ → 180° - θ */
export const mirrorX = ([x, y]: V): V => [-x, y];
export const mirrorFacing = (deg: number): number => 180 - deg;

/** 標上由哪個元件產生（標註工具整組搬動、回報給改盤面的人看）；元件裡的元件串成 `外>內` */
export function grouped(group: string, els: ElementSpec[]): ElementSpec[] {
  return els.map((e) => ({ ...e, group: e.group ? `${group}>${e.group}` : group }));
}

/** 把一組機關放到某一層（高台上的機關） */
export function onLayer(layer: string, els: ElementSpec[]): ElementSpec[] {
  return els.map((e) => ({ ...e, layer }));
}

const mx = (p: V): V => mirrorX(p);

/**
 * 整組機關左右鏡像（x → -x）：拿一組驗證過的配置換到另一邊用。
 * 打把換邊（id 不變，按鍵跟著換邊）；不處理 plunger 與 sling（標準外框本身就對稱，不要鏡像它）。
 */
export function mirrorSpecs(els: ElementSpec[]): ElementSpec[] {
  return els.map((e): ElementSpec => {
    switch (e.kind) {
      case 'wall':
        return { ...e, points: e.points.map(mx) };
      case 'post':
      case 'bumper':
        return { ...e, at: mx(e.at) };
      case 'flipper':
        return { ...e, side: e.side === 'left' ? 'right' : 'left', pivot: mx(e.pivot) };
      case 'target':
      case 'drop':
      case 'spinner':
        return { ...e, at: mx(e.at), facing: mirrorFacing(e.facing) };
      case 'rollover':
      case 'lamp':
        return { ...e, at: mx(e.at), ...(e.arrow !== undefined ? { arrow: mirrorFacing(e.arrow) } : {}) };
      case 'saucer':
        return { ...e, at: mx(e.at), eject: mx(e.eject) };
      case 'hole':
        return { ...e, at: mx(e.at), exit: { ...e.exit, at: mx(e.exit.at), vel: mx(e.exit.vel) }, ...(e.vortex ? { vortex: { ...e.vortex, swirl: -e.vortex.swirl } } : {}) };
      case 'wind':
        return { ...e, rect: [-e.rect[2], e.rect[1], -e.rect[0], e.rect[3]], force: mx(e.force) };
      case 'drain':
        return { ...e, rect: [-e.rect[2], e.rect[1], -e.rect[0], e.rect[3]] };
      case 'ramp':
        return { ...e, path: e.path.map(mx) };
      case 'deck':
        return { ...e, outline: e.outline.map(mx) };
      case 'surface':
        return { ...e, points: e.points.map(mx) };
      case 'sling':
      case 'plunger':
        throw new Error(`mirrorSpecs: ${e.kind} is not mirrored`);
    }
  });
}
