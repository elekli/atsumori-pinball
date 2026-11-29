// 版面（Table）由多個區塊（Zone）組成；每個區塊是一張獨立的小檯面，
// 有自己的機關（elements）、打把（flippers）、出球方式與規則。
// 座標單位為公分，y 軸朝檯面上方（遠離玩家）。區塊內座標以區塊底部中心為原點。

export type V = [number, number];

export type LampState = 'off' | 'on' | 'blink';

/**
 * 機關。`layer` 指定它屬於哪一層（預設 'ground' 地面層）；
 * 球只和自己所在那一層的機關碰撞，斜坡（ramp）與高台（deck）各自是一層。
 */
export type ElementSpec = ElementKinds & { layer?: string };

type ElementKinds =
  | { kind: 'wall'; id?: string; points: V[]; closed?: boolean; restitution?: number; visible?: boolean }
  | { kind: 'post'; id?: string; at: V; r: number; restitution?: number }
  | {
      kind: 'flipper';
      id: string;
      side: 'left' | 'right';
      pivot: V;
      length: number;
      /** 角度以度為單位、以左打把為準（右打把自動鏡像）。正值朝上。 */
      rest: number;
      up: number;
      r0?: number;
      r1?: number;
    }
  | { kind: 'sling'; id: string; tri: [V, V, V]; /** 會反彈的那條邊：tri[face[0]]→tri[face[1]] */ face: [number, number] }
  | {
      kind: 'bumper';
      id: string;
      at: V;
      r: number;
      label?: string;
      /** public/sprites/ 下的圖，取代文字 */
      sprite?: string;
      /** 打中時的音效名（取代預設的 bumper 音） */
      sound?: string;
    }
  | { kind: 'target'; id: string; at: V; /** 打擊面朝向（度） */ facing: number; w: number; label?: string }
  | { kind: 'drop'; id: string; bank: string; at: V; facing: number; w: number; label?: string }
  | { kind: 'rollover'; id: string; at: V; r: number; label?: string; sprite?: string }
  /** 旋轉片（spinner）：球穿過時依速度轉幾圈，每圈計分 */
  | { kind: 'spinner'; id: string; at: V; /** 球穿過的方向（度） */ facing: number; w: number }
  | { kind: 'saucer'; id: string; at: V; r: number; eject: V; label?: string; sprite?: string }
  | { kind: 'lamp'; id: string; at: V; r: number; label?: string; color?: string }
  | { kind: 'drain'; id: string; rect: [number, number, number, number] }
  | {
      kind: 'plunger';
      id: string;
      /** 出球道左右邊界 x */
      lane: [number, number];
      restY: number;
      /** 出球道頂端的單向閘（斜段，讓回落的球滾回檯面） */
      gate: [V, V];
      /** 球越過此高度後關閘 */
      gateArmY: number;
      minSpeed: number;
      maxSpeed: number;
    }
  /**
   * 斜坡：沿 path 的一條有兩側護欄的球道，自成一層。
   * 球從 path[0] 往前穿過入口就上坡；速度不夠會滾回 from 層，走到盡頭就進入 to 層。
   */
  | {
      kind: 'ramp';
      id: string;
      path: V[];
      width: number;
      /** 每個 path 點離地面的高度（cm） */
      heights: number[];
      from?: string;
      to?: string;
    }
  /** 高台：抬高的一塊小檯面，自成一層；外框牆要另外用 layer=deck 的 wall 畫（方便留開口） */
  | { kind: 'deck'; id: string; outline: V[]; z: number; color?: string };

export type ServeSpec =
  | { kind: 'plunger'; plunger: string }
  | { kind: 'kick'; at: V; vel: V; layer?: string };

export type GameEvent =
  | { type: 'hit'; id: string } // standup target
  | { type: 'drop'; id: string; bank: string }
  | { type: 'bank'; bank: string } // 整組倒靶完成
  | { type: 'bumper'; id: string }
  | { type: 'sling'; id: string }
  | { type: 'rollover'; id: string }
  | { type: 'spin'; id: string; turns: number }
  | { type: 'saucer'; id: string }
  | { type: 'flip'; side: 'left' | 'right' };

export interface NarrationCard {
  /** 立繪（public/portraits/ 下的檔名，不含副檔名） */
  portrait?: string;
  title: string;
  /** 原典引文，直排顯示 */
  quote?: string;
  body: string[];
  button?: string;
}

export interface ZoneApi {
  readonly zoneId: string;
  flags: Record<string, unknown>;
  score(n: number): void;
  lamp(id: string, state: LampState): void;
  lampState(id: string): LampState;
  resetBank(bank: string): void;
  toast(text: string): void;
  narrate(card: NarrationCard): Promise<void>;
  /** 把球吸住（磁鐵），停止物理 */
  capture(): Promise<void>;
  /** 從球目前位置走鐵軌送往另一區塊 */
  transfer(zoneId: string): Promise<void>;
  /** 把托盤裡的球彈出 */
  eject(saucerId: string): void;
  /**
   * 達成目標：慢動作、鏡頭拉近到 focus（機關 id，預設為球的位置），說明為什麼達成。
   * 慢動作結束後 resolve。
   */
  spotlight(spot: { title: string; text: string; focus?: string; /** 預設為 goal 鐘聲 */ sound?: string }): Promise<void>;
  /** 播放音效 */
  sound(kind: string): void;
  ending(id: string): void;
}

export interface ZoneDef {
  id: string;
  name: string;
  /** 區塊在整張版面上的原點（底部中心） */
  origin: V;
  /** 區塊外框（區塊座標） */
  bounds: [number, number, number, number];
  elements: ElementSpec[];
  serve: ServeSpec;
  /** 進入區塊後的球保時間（秒） */
  ballSave?: number;
  /** 檯面圖：在 canvas 上畫底圖（座標已轉為區塊座標，1 單位 = 1 cm） */
  art?: (g: CanvasRenderingContext2D) => void;
  /** 高台的檯面圖（區塊座標），key = deck id */
  deckArt?: Record<string, (g: CanvasRenderingContext2D) => void>;
  /** 特色小區域：球進入時鏡頭拉近 */
  areas?: AreaDef[];
  /** 首次進入時的導覽 */
  tour?: TourStep[];
  onEnter?(api: ZoneApi): void | Promise<void>;
  onEvent?(api: ZoneApi, ev: GameEvent): void;
}

export interface AreaDef {
  id: string;
  /** [x0, y0, x1, y1]（區塊座標） */
  rect: [number, number, number, number];
  /** 只在球位於這一層時才算進入（預設任何層） */
  layer?: string;
}

/** 導覽的一步：鏡頭拉到 focus，顯示說明；有 shot 就畫出從打把某一段打出去的實際軌跡 */
export interface TourStep {
  focus: V;
  /** 拉近時的半徑（cm），預設 10 */
  radius?: number;
  title: string;
  text: string;
  shot?: {
    flipper: string;
    /** 擊球點在打把上的位置：0 = 轉軸，1 = 尖端 */
    at: number;
    /** 這一擊應該打中的機關 id（測試會驗證） */
    target: string;
  };
}

export interface EndingDef {
  id: string;
  card: NarrationCard;
}

export interface RailDef {
  from: string;
  to: string;
  /** 繪圖用的起點（世界座標）；實際出發點是球被吸住的位置。預設區塊頂端 */
  start?: [number, number, number];
  /** 中途控制點（世界座標，z 為高度） */
  via: [number, number, number][];
}

export interface TableDef {
  id: string;
  title: string;
  subtitle: string;
  zones: ZoneDef[];
  start: string;
  rails: RailDef[];
  endings: EndingDef[];
  intro: NarrationCard;
  balls: number;
  /** 物理時間相對真實時間的倍率（<1 = 慢動作）。軌跡不變，只有速度變慢。預設 1 */
  timeScale?: number;
}
