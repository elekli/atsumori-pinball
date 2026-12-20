import type { ElementSpec, V } from '../engine/types';

type Exit = { at: V; vel: V; layer?: string };

export interface SubwayOptions {
  id: string;
  at: V;
  r: number;
  exit: Exit;
  /** 在檯面底下走多久（秒） */
  delay?: number;
  closed?: boolean;
}

/** 地下通道（傳送）：A 口進、走檯面底下，從 exit 冒出（出口畫一圈金環） */
export function subway(o: SubwayOptions): ElementSpec {
  return { kind: 'hole', id: o.id, at: o.at, r: o.r, exit: o.exit, ...(o.delay ? { delay: o.delay } : {}), ...(o.closed ? { closed: true } : {}) };
}

export interface LauncherHoleOptions extends SubwayOptions {
  /** 拋物線最高點（cm） */
  flight: number;
}

/** 噴射洞：球掉進去後沿 Z 軸噴出、畫拋物線飛到 exit（可落到高台上） */
export function launcherHole(o: LauncherHoleOptions): ElementSpec {
  return { ...(subway(o) as Extract<ElementSpec, { kind: 'hole' }>), flight: o.flight };
}

export interface VortexOptions extends LauncherHoleOptions {
  /** 吸力範圍半徑（cm） */
  reach: number;
  /** 往中心的吸力、繞圈的力（cm/s²） */
  pull: number;
  swirl: number;
}

/** 漩渦：範圍內的球被吸向中心、繞著轉，沉進洞後噴到 exit。通常 `closed` 起始、由規則打開 */
export function vortex(o: VortexOptions): ElementSpec {
  return { ...(launcherHole(o) as Extract<ElementSpec, { kind: 'hole' }>), vortex: { r: o.reach, pull: o.pull, swirl: o.swirl } };
}

export interface WindFieldOptions {
  id: string;
  rect: [number, number, number, number];
  force: V;
  gust: number;
  closed?: boolean;
  /** 吹在哪一層（斜坡、高台的 id），預設地面 */
  layer?: string;
}

/** 氣流：範圍內的球受平均風力 + 陣風；`closed` 時無風 */
export function windField(o: WindFieldOptions): ElementSpec {
  return { kind: 'wind', id: o.id, rect: o.rect, force: o.force, gust: o.gust, ...(o.closed ? { closed: true } : {}), ...(o.layer ? { layer: o.layer } : {}) };
}
