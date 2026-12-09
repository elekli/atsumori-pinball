import type { ElementSpec, V } from '../engine/types';

export interface BumperNestOptions {
  /** id 前綴：第 i 顆是 `${prefix}${i + 1}` */
  prefix: string;
  at: V[];
  r: number;
  sprite?: string;
  /** 每顆打中時的音（與 at 同序），省略用預設 bumper 音 */
  sounds?: string[];
  layer?: string;
}

/**
 * Bumper 組：三顆一組放在遠端（Space Cadet 式）。打上遠端的球先在三角裡亂彈、
 * 被吃掉方向與速度，不會沿拱頂原速落回打把；也是把球「送」到附近目標的第二條路。
 */
export function bumperNest(o: BumperNestOptions): ElementSpec[] {
  return o.at.map((at, i) => ({
    kind: 'bumper',
    id: `${o.prefix}${i + 1}`,
    at,
    r: o.r,
    ...(o.sprite ? { sprite: o.sprite } : {}),
    ...(o.sounds?.[i] ? { sound: o.sounds[i] } : {}),
    ...(o.layer ? { layer: o.layer } : {}),
  }));
}
