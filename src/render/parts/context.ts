import type * as THREE from 'three';
import type { Game } from '../../engine/game';
import type { ElementRT } from '../../engine/physics';
import type { ElementSpec, V, ZoneDef } from '../../engine/types';

export interface Mats {
  lacquer: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  vermilion: THREE.MeshStandardMaterial;
}

/** 每一幀給機關的資訊 */
export interface FrameInfo {
  dt: number;
  /** 牆鐘時間（秒），給純裝飾的動畫 */
  t: number;
  /** 物理時間（秒） */
  now: number;
  ball: [number, number, number];
  ballVisible: boolean;
}

export interface LampOptions {
  /** 燈片（亮暗換色 + 光暈）；false = 只調發光（例如靶身） */
  insert?: boolean;
  /** 光暈位置與半徑；省略就沒有光暈 */
  halo?: { x: number; y: number; r: number };
}

/** 機關繪製器拿到的環境：所在層、座標換算、共用材質與燈號、陰影登錄 */
export interface PartCtx {
  game: Game;
  zone: ZoneDef;
  scene: THREE.Scene;
  /** 機關所在層的 group（高台上的機關整組抬高） */
  root: THREE.Object3D;
  /** 所在層離地高度 */
  lz: number;
  /** 區塊座標 → 世界座標 */
  P(p: V): V;
  mats: Mats;
  /** 合併成一個 mesh 的牆與金邊 */
  wallGeos: THREE.BufferGeometry[];
  goldGeos: THREE.BufferGeometry[];
  layerRoot(layer: string | undefined): THREE.Object3D;
  /** 燈號：key 的燈亮暗時改這個材質 */
  lamp(root: THREE.Object3D, key: string, mat: THREE.MeshStandardMaterial, opts?: LampOptions): void;
  /** 被打中時閃一下 */
  flash(el: ElementRT, mat: THREE.MeshStandardMaterial): void;
  contactShadow(root: THREE.Object3D, x: number, y: number, size: number, opacity: number): void;
}

export interface PartVis {
  update?(f: FrameInfo): void;
}

export type Kind = ElementSpec['kind'];
export type SpecOf<K extends Kind> = Extract<ElementSpec, { kind: K }>;
export type PartBuilder<K extends Kind> = (el: ElementRT, s: SpecOf<K>, ctx: PartCtx) => PartVis | void;
