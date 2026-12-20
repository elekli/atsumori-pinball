// 機關繪製器登錄表：每種 ElementSpec kind 一個元件。新增機關種類時在這裡登錄。
import { bumper } from './bumper';
import type { Kind, PartBuilder } from './context';
import { deck } from './deck';
import { hole } from './hole';
import { insert } from './inserts';
import { plunger } from './plunger';
import { ramp } from './ramp';
import { saucer } from './saucer';
import { spinner } from './spinner';
import { post, sling, wall } from './structure';
import { surface } from './surface';
import { target } from './target';
import { wind } from './wind';

/** flipper 由 physics.flippers 另外畫（flipperMesh）；drain 不畫。其餘每種都要登錄，漏了編譯會失敗 */
export const PARTS: { [K in Exclude<Kind, 'flipper' | 'drain'>]: PartBuilder<K> } & { [K in 'flipper' | 'drain']?: never } = {
  wall,
  post,
  sling,
  bumper,
  target: (el, s, c) => target(el, s, c),
  drop: (el, s, c) => target(el, s, c),
  rollover: (el, s, c) => insert(el, s, c),
  lamp: (el, s, c) => insert(el, s, c),
  saucer,
  hole,
  wind,
  plunger,
  spinner,
  ramp,
  deck,
  surface,
};

export { flipperMesh } from './flipper';
export { WALL_H } from './structure';
export type { FrameInfo, Mats, PartCtx, PartVis } from './context';
