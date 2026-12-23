import type { MaterialId } from '../engine/materials';
import type { ElementSpec, V } from '../engine/types';
import { grouped, onLayer } from './util';

export interface DeckOptions {
  id: string;
  outline: V[];
  z: number;
  color?: string;
  /** 高台檯面的材質（預設漆面） */
  material?: MaterialId;
  /** 高台外框牆（每條是一段折線；留開口給斜坡進出） */
  walls: V[][];
  /** 高台上的其他機關（自動設成這一層） */
  parts?: ElementSpec[];
  /** 爬上高台的斜坡（to 自動設成這座高台） */
  entry?: Omit<Extract<ElementSpec, { kind: 'ramp' }>, 'kind' | 'to'>;
  /** 從高台回地面的斜坡（from 自動設成這座高台） */
  exit?: Omit<Extract<ElementSpec, { kind: 'ramp' }>, 'kind' | 'from'>;
}

/** 高台：一塊抬高的小檯面 + 外框 + 上面的機關，可附進出斜坡 */
export function deck(o: DeckOptions): ElementSpec[] {
  const els: ElementSpec[] = [];
  if (o.entry) els.push({ kind: 'ramp', ...o.entry, to: o.id });
  els.push({ kind: 'deck', id: o.id, outline: o.outline, z: o.z, ...(o.color ? { color: o.color } : {}), ...(o.material ? { material: o.material } : {}) });
  els.push(...onLayer(o.id, [...o.walls.map((points): ElementSpec => ({ kind: 'wall', points })), ...(o.parts ?? [])]));
  if (o.exit) els.push({ kind: 'ramp', ...o.exit, from: o.id });
  return grouped(`deck:${o.id}`, els);
}
