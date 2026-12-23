import type { ElementSpec, V } from '../engine/types';
import { grouped } from './util';

export interface BumperNestOptions {
  /** id 前綴：第 i 顆是 `${prefix}${i + 1}` */
  prefix: string;
  at: V[];
  r: number;
  sprite?: string;
  /** 每顆各自的 sprite（與 at 同序），優先於 sprite */
  sprites?: string[];
  /** 每顆打中時的音（與 at 同序），省略用預設 bumper 音 */
  sounds?: string[];
  layer?: string;
}

/**
 * Bumper 組：三顆一組放在遠端（Space Cadet 式）。打上遠端的球先在三角裡亂彈、
 * 被吃掉方向與速度，不會沿拱頂原速落回打把；也是把球「送」到附近目標的第二條路。
 */
export function bumperNest(o: BumperNestOptions): ElementSpec[] {
  const els = o.at.map((at, i): ElementSpec => ({
    kind: 'bumper',
    id: `${o.prefix}${i + 1}`,
    at,
    r: o.r,
    ...(o.sprites?.[i] ? { sprite: o.sprites[i] } : o.sprite ? { sprite: o.sprite } : {}),
    ...(o.sounds?.[i] ? { sound: o.sounds[i] } : {}),
    ...(o.layer ? { layer: o.layer } : {}),
  }));
  return grouped(`bumperNest:${o.prefix}`, els);
}
