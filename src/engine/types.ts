// 版面（Table）由多個區塊（Zone）組成；每個區塊是一張獨立的小檯面，
// 有自己的機關（elements）、打把（flippers）、出球方式與規則。
// 座標單位為公分，y 軸朝檯面上方（遠離玩家）。區塊內座標以區塊底部中心為原點。

import type { MaterialId } from './materials';

export type V = [number, number];

export type LampState = 'off' | 'on' | 'blink';

/**
 * 機關。`layer` 指定它屬於哪一層（預設 'ground' 地面層）；
 * 球只和自己所在那一層的機關碰撞，斜坡（ramp）與高台（deck）各自是一層。
 */
export type ElementSpec = ElementKinds & {
  layer?: string;
  /** 由哪個元件一起產生（例如 `dropBank:call`、`deck:yami>miniFlipper:DL`）；不影響物理與繪圖，標註工具用來整組搬動 */
  group?: string;
};

type ElementKinds =
  /** 牆、柱：`material` 決定彈性係數（預設漆面牆、橡膠柱）；`restitution` 直接指定時優先 */
  | { kind: 'wall'; id?: string; points: V[]; closed?: boolean; restitution?: number; material?: MaterialId; visible?: boolean }
  | { kind: 'post'; id?: string; at: V; r: number; restitution?: number; material?: MaterialId }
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
      /** public/sprites/ 下的圓形圖（蓋子） */
      sprite?: string;
      /** 打中時的音效名（取代預設的 bumper 音） */
      sound?: string;
    }
  /** 盤面不寫字：靶前方的燈片用 sprite（public/sprites/），省略就是純色燈片 */
  | { kind: 'target'; id: string; at: V; /** 打擊面朝向（度） */ facing: number; w: number; sprite?: string }
  | { kind: 'drop'; id: string; bank: string; at: V; facing: number; w: number; sprite?: string }
  | {
      kind: 'rollover';
      id: string;
      at: V;
      r: number;
      sprite?: string;
      /** 沒有 sprite 時畫箭頭燈片，箭頭朝向（度，預設 90 = 朝上） */
      arrow?: number;
      /** 回到打把的內側通道（inlane）：經過後短時間內打中目標算連擊 */
      inlane?: boolean;
    }
  /** 旋轉片（spinner）：球穿過時依速度轉幾圈，每圈計分 */
  | { kind: 'spinner'; id: string; at: V; /** 球穿過的方向（度） */ facing: number; w: number }
  | { kind: 'saucer'; id: string; at: V; r: number; eject: V; sprite?: string }
  /**
   * 洞：球掉進去，走檯面底下的通道，從 exit 出來（地下通道、傳送）。
   * `flight` > 0 時球從洞口沿 Z 軸噴出、畫拋物線飛到 exit（可落在高台上）。
   * `vortex` 讓洞變成漩渦：範圍內的球被往中心吸、繞著轉，最後沉進洞裡。
   * `closed` 的洞一開始蓋著（球滾過去不會掉），由區塊規則 `api.setOpen` 打開。
   */
  | {
      kind: 'hole';
      id: string;
      at: V;
      r: number;
      exit: { at: V; vel: V; layer?: string };
      /** 在檯面底下走多久（秒），預設 0.6 */
      delay?: number;
      /** 噴出的拋物線最高點（cm，相對兩端較高者）；0 或省略 = 從 exit 冒出來 */
      flight?: number;
      vortex?: { r: number; pull: number; swirl: number };
      closed?: boolean;
    }
  /** 氣流：範圍內的球受一股平均風力 force 加上隨時間變化的陣風 gust（cm/s²）；`closed` 時無風 */
  | { kind: 'wind'; id: string; rect: [number, number, number, number]; force: V; gust: number; closed?: boolean }
  /** 燈片：有 sprite 畫圓形圖，否則畫箭頭（arrow 是朝向，度，預設朝上） */
  | { kind: 'lamp'; id: string; at: V; r: number; sprite?: string; arrow?: number; color?: string }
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
  | { kind: 'deck'; id: string; outline: V[]; z: number; color?: string; /** 高台的檯面材質，預設漆面 */ material?: MaterialId }
  /**
   * 檯面材質區：多邊形範圍內的地板換成另一種材質（摩擦、滾動阻力不同），例如地毯、瓦楞紙、出風口的氣墊。
   * 疊在一起時後面的優先。
   */
  | { kind: 'surface'; id: string; points: V[]; material: MaterialId };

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
  | { type: 'hole'; id: string }
  | { type: 'flip'; side: 'left' | 'right' }
  | { type: 'serve' }; // 出球（進發射道或開球）

/** 記錄用的事件：機關事件之外，再加失球與放開打把 */
export type TraceEvent = GameEvent | { type: 'drain' } | { type: 'release'; side: 'left' | 'right' };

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
  /** 打開或關上洞、漩渦、氣流 */
  setOpen(id: string, open: boolean): void;
  /** 物理時間 seconds 秒後執行（敘事暫停時不走） */
  after(seconds: number, fn: () => void): void;
  isOpen(id: string): boolean;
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
  /** 畫面上方的區塊名稱改成 text（例如一天裡的時段）；null 恢復區塊名 */
  setLabel(text: string | null): void;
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
  /** 檯面底圖（區塊座標） */
  art?: ArtSpec;
  /** 高台的檯面圖，key = deck id；圖層 rect 省略時鋪滿高台 */
  deckArt?: Record<string, ArtSpec>;
  /** 特色小區域：球進入時鏡頭拉近 */
  areas?: AreaDef[];
  /** 首次進入時的導覽 */
  tour?: TourStep[];
  onEnter?(api: ZoneApi): void | Promise<void>;
  onEvent?(api: ZoneApi, ev: GameEvent): void;
}

/**
 * 檯面圖：幾張貼圖（public/ 下）依區塊座標鋪上去，接縫用すやり霞（金霞帶）蓋住。
 * 圖等比例裁切填滿 rect（cover）。`fade` 是下、上邊淡出的長度（cm），和相鄰圖層交疊時用。
 */
export interface ArtSpec {
  /** 圖載入前與圖層之間露出的底色 */
  base: string;
  layers: { src: string; rect?: [number, number, number, number]; fade?: [number, number] }[];
  /** 接縫帶：y 是中心線（cm）。kasumi＝すやり霞（預設），stitch＝一條毛線縫線帶 */
  mist?: { y: number; color: string; seed?: number; kind?: 'kasumi' | 'stitch' }[];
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

/** 版面的整體風格：機櫃、牆與飾邊的材質色、UI 的 CSS 主題 */
export interface TableTheme {
  /** 加在 <body> 上的 class（src/style.css 依它換字型與配色） */
  css: string;
  /** 場景背景色 */
  background: string;
  /** 機櫃貼圖（public/ 下，可無縫重複）與載入前的底色 */
  cabinet: { src: string; color: string; tile: number };
  /** 牆（漆）、飾邊與金屬件、橡膠、彈弓 */
  mats: { wall: string; trim: string; rubber: string; sling: string };
  /** 漩渦水面貼圖（public/ 下） */
  vortex?: string;
}

export interface TableDef {
  id: string;
  title: string;
  subtitle: string;
  /** 標題畫面上斜壓的英文字（例如 Pinball） */
  titleEn: string;
  theme: TableTheme;
  /** 結局 id → 排行榜上的短標籤 */
  endingLabels: Record<string, string>;
  /** 三球都失去時的卡片 */
  gameOver: NarrationCard;
  /**
   * 得分制版面：三球用完就結束，依 flags 決定登錄排行榜的結局 id（例如走到一天裡的哪個時段）。
   * 沒有這個的版面在失去三球時顯示 gameOver 卡、從同一區塊重來。
   */
  scoreAttack?(flags: Record<string, unknown>): string;
  /** 開局先預載的立繪 */
  portraits: string[];
  zones: ZoneDef[];
  start: string;
  rails: RailDef[];
  endings: EndingDef[];
  intro: NarrationCard;
  balls: number;
  /** 物理時間相對真實時間的倍率（<1 = 慢動作）。軌跡不變，只有速度變慢。預設 1 */
  timeScale?: number;
}
