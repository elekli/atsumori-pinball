import { standardFrame } from '../../engine/frame';
import type { ElementSpec } from '../../engine/types';

// 四個區塊的機關配置（區塊座標，單位 cm）。區塊比實體檯面長（A、D 150 cm），
// 遠處的斜坡、高台靠鏡頭拉遠拉近來看。
// A 須磨の浦：出球桿、三支倒靶、左側旋轉片；右側斜坡「入海」通往左上高台「沖」（「組討」托盤），右上「管絃」三顆浪柱
// 每區的 bumper 三顆一組放在遠端（A「管絃」右上、B「浪」拱下、C「月」左上、D「鐘」左上），中段留空。
// B 組討：「助」「斬」兩支 standup，連擊三次定案；中央旋轉片
// C 三途（放過之後）：「逃」「罰」兩靶；窄斜坡「影」或漩渦「渦」上右上高台「闇」，用高台打把打進「隱」
// D 發心（斬首之後）：最上方「青」「葉」「笛」滾道與左上的鐘，點亮後射上左側「山道」（或掉進鐘中間的井）進高台「山門」的「寺」

export const ZONE_BOUNDS = {
  A: [-26, -4, 26, 152],
  B: [-26, -4, 26, 82],
  C: [-26, -4, 26, 142],
  D: [-26, -4, 26, 152],
} satisfies Record<string, [number, number, number, number]>;

export function zoneA(): ElementSpec[] {
  return [
    ...standardFrame({ plunger: true, height: 150, plungerSpeed: [235, 335] }),
    { kind: 'drop', id: 'd1', bank: 'call', at: [-16, 48.5], facing: -78, w: 4.2, label: '返' },
    { kind: 'drop', id: 'd2', bank: 'call', at: [-11.2, 49.5], facing: -78, w: 4.2, label: 'せ' },
    { kind: 'drop', id: 'd3', bank: 'call', at: [-6.4, 50.5], facing: -78, w: 4.2, label: 'や' },
    { kind: 'lamp', id: 'l1', at: [-14.5, 42], r: 1.2, label: '一' },
    { kind: 'lamp', id: 'l2', at: [-10, 43], r: 1.2, label: '二' },
    { kind: 'lamp', id: 'l3', at: [-5.5, 44], r: 1.2, label: '三' },
    { kind: 'spinner', id: 'spinA', at: [-21, 57], facing: 95, w: 3.6 },
    // 斜坡「入海」：右中入口，一路爬上左上的高台「沖」
    { kind: 'ramp', id: 'umi', path: [[8, 62], [8, 92], [5, 104], [-1, 111], [-6, 112]], heights: [0, 5, 7, 7, 7], width: 4.4, to: 'oki' },
    { kind: 'deck', id: 'oki', outline: [[-23, 100], [-3, 100], [-3, 128], [-23, 128]], z: 7, color: '#2c5a73' },
    { kind: 'wall', layer: 'oki', points: [[-19, 102], [-3, 105.5], [-3, 108.9]] },
    { kind: 'wall', layer: 'oki', points: [[-3, 113.9], [-3, 128], [-23, 128], [-23, 100]] },
    { kind: 'post', layer: 'oki', at: [-9, 121], r: 1 },
    { kind: 'post', layer: 'oki', at: [-17, 121], r: 1 },
    { kind: 'saucer', layer: 'oki', sprite: 'kumi', id: 'kumi', at: [-13, 108], r: 2.1, eject: [-35, -45], label: '組討' },
    // 高台左下的回球道，沿左牆落回地面
    { kind: 'ramp', id: 'hiki', path: [[-21, 102], [-21, 96], [-22, 80], [-22.5, 60], [-22.5, 40]], heights: [7, 6.5, 4, 1.5, 0], width: 4, from: 'oki' },
    // 右上三顆浪柱是「管絃」：笙、篳篥、龍笛各一，敲響時吹出那一管的音；三管都響過就合奏一句
    { kind: 'bumper', sprite: 'wave', id: 'w1', at: [11, 103], r: 2.6, label: '波', sound: 'sho:440' },
    { kind: 'bumper', sprite: 'wave', id: 'w2', at: [17, 111], r: 2.6, label: '波', sound: 'hichiriki:494' },
    { kind: 'bumper', sprite: 'wave', id: 'w3', at: [11, 118], r: 2.6, label: '波', sound: 'ryuteki:659' },
    { kind: 'lamp', id: 'g1', at: [15.5, 100.5], r: 1.2, label: '笙' },
    { kind: 'lamp', id: 'g2', at: [18.6, 104.4], r: 1.2, label: '篳' },
    { kind: 'lamp', id: 'g3', at: [15.5, 121.5], r: 1.2, label: '笛' },
    // 「潮」：三管合奏後在浪柱中間打開的洞。被浪柱彈進洞的球沿 Z 軸噴出、落到左上的高台「沖」（組討的第二條路）
    { kind: 'hole', id: 'shio', at: [13, 110.7], r: 1.7, closed: true, flight: 16, exit: { at: [-8, 117], vel: [-12, -20], layer: 'oki' }, label: '潮' },
  ];
}

export function zoneB(): ElementSpec[] {
  return [
    ...standardFrame(),
    { kind: 'target', id: 'spare', at: [-16, 52], facing: -35, w: 7, label: '助' },
    { kind: 'target', id: 'slay', at: [16, 52], facing: 215, w: 7, label: '斬' },
    { kind: 'spinner', id: 'spinB', at: [0, 44], facing: 90, w: 4 },
    { kind: 'bumper', sprite: 'surf', id: 'b1', at: [0, 57], r: 2.6, label: '浪' },
    { kind: 'bumper', sprite: 'surf', id: 'b2', at: [-7, 66], r: 2.6, label: '浪' },
    { kind: 'bumper', sprite: 'surf', id: 'b3', at: [7, 66], r: 2.6, label: '浪' },
    { kind: 'lamp', id: 'spare1', at: [-6, 29], r: 1.3, label: '一' },
    { kind: 'lamp', id: 'spare2', at: [-6, 33], r: 1.3, label: '二' },
    { kind: 'lamp', id: 'spare3', at: [-6, 37], r: 1.3, label: '三' },
    { kind: 'lamp', id: 'slay1', at: [6, 29], r: 1.3, label: '一' },
    { kind: 'lamp', id: 'slay2', at: [6, 33], r: 1.3, label: '二' },
    { kind: 'lamp', id: 'slay3', at: [6, 37], r: 1.3, label: '三' },
  ];
}

export function zoneC(): ElementSpec[] {
  return [
    ...standardFrame({ height: 140 }),
    // 「逃」「罰」左右對稱：兩個選擇一樣難
    { kind: 'target', id: 'flee', at: [-16, 54], facing: -35, w: 5, label: '逃' },
    { kind: 'target', id: 'punish', at: [16, 54], facing: 215, w: 5, label: '罰' },
    // 「渦」：三途川的漩渦。三顆「月」都敲過才打開；球被吸進去、從水底噴上右上的高台「闇」（隱的第二條路）
    { kind: 'hole', id: 'uzu', at: [1, 84], r: 1.8, closed: true, flight: 14, vortex: { r: 7.5, pull: 260, swirl: 220 }, exit: { at: [6.5, 111], vel: [-6, -18], layer: 'yami' }, label: '渦' },
    // 「月」三顆一組放在遠端左上（Space Cadet 式）：中段留空給球跑，打上遠端的球先在三角裡亂彈、
    // 被 bumper 吃掉方向與速度，不會直接沿拱頂原速落回打把
    { kind: 'bumper', sprite: 'moon', id: 'c1', at: [-15, 117], r: 2.5, label: '月' },
    { kind: 'bumper', sprite: 'moon', id: 'c2', at: [-7, 117], r: 2.5, label: '月' },
    { kind: 'bumper', sprite: 'moon', id: 'c3', at: [-11, 124], r: 2.5, label: '月' },
    // 窄斜坡「影」：左中入口，往左上爬、繞過月下的 bumper，橫越到右上的高台「闇」
    { kind: 'ramp', id: 'kage', path: [[-9, 62], [-14.5, 86], [-15, 98], [-10, 107], [0, 111], [4.5, 111]], heights: [0, 5, 7, 7.5, 7.5, 7.5], width: 3.4, to: 'yami' },
    { kind: 'deck', id: 'yami', outline: [[1, 99], [22, 99], [22, 127], [1, 127]], z: 7, color: '#3b2f4a' },
    { kind: 'wall', layer: 'yami', points: [[1, 109.1], [1, 106.5], [3.5, 105.5]] },
    { kind: 'wall', layer: 'yami', points: [[3.6, 104.3], [11, 100.7]] },
    { kind: 'post', layer: 'yami', at: [11, 100.9], r: 0.5 },
    { kind: 'wall', layer: 'yami', points: [[15.4, 101], [22, 104], [22, 127], [1, 127], [1, 112.9]] },
    { kind: 'post', layer: 'yami', at: [4.2, 105], r: 0.8 },
    { kind: 'flipper', layer: 'yami', id: 'DL', side: 'left', pivot: [4.2, 105], length: 6.5, rest: -28, up: 26, r0: 0.9, r1: 0.5 },
    // 擋在「隱」前面的石：只有打把尖端的球能從旁邊擦進去
    { kind: 'post', layer: 'yami', at: [11, 116], r: 1.1 },
    { kind: 'saucer', layer: 'yami', sprite: 'sink', id: 'hide', at: [17.5, 121], r: 1.6, eject: [-30, -40], label: '隱' },
    { kind: 'ramp', id: 'modori', path: [[13.2, 101], [13.2, 96], [18, 86], [22.5, 72], [22.5, 46]], heights: [7, 6.6, 5, 2.5, 0], width: 4.4, from: 'yami' },
    { kind: 'lamp', id: 'flee1', at: [-9, 27], r: 1.2, label: '一' },
    { kind: 'lamp', id: 'flee2', at: [-9, 31], r: 1.2, label: '二' },
    { kind: 'lamp', id: 'flee3', at: [-9, 35], r: 1.2, label: '三' },
    { kind: 'lamp', id: 'punish1', at: [9, 27], r: 1.2, label: '一' },
    { kind: 'lamp', id: 'punish2', at: [9, 31], r: 1.2, label: '二' },
    { kind: 'lamp', id: 'punish3', at: [9, 35], r: 1.2, label: '三' },
  ];
}

export function zoneD(): ElementSpec[] {
  const guides: ElementSpec[] = [];
  for (const x of [-9, -3, 3, 9]) {
    guides.push({ kind: 'wall', points: [[x, 124], [x, 132]] });
    guides.push({ kind: 'post', at: [x, 132], r: 0.55 });
    guides.push({ kind: 'post', at: [x, 124], r: 0.55 });
  }
  return [
    ...standardFrame({ height: 150 }),
    ...guides,
    // 鐘的中間有一口井「抜け道」：掉進去的球從檯面底下穿過，在「山道」入口下方冒出、直接衝上山道（寺的第二條路）
    { kind: 'hole', id: 'nuke', at: [-14, 111.7], r: 1.4, delay: 0.9, exit: { at: [-8, 57], vel: [0, 215] }, label: '抜' },
    // 「松風」：三口鐘都響過，上方吹起一陣亂風，把球留在滾道附近
    { kind: 'wind', id: 'matsukaze', rect: [-24, 92, 24, 124], force: [0, 70], gust: 190, closed: true },
    // 右上打把：把回球道落下的球送回檯面上方
    { kind: 'flipper', id: 'UR', side: 'right', pivot: [22.5, 40], length: 6.5, rest: -28, up: 26, r0: 0.9, r1: 0.5 },
    { kind: 'post', at: [22.5, 40], r: 0.8 },
    { kind: 'wall', id: 'urGuide', points: [[25, 46], [23.3, 41.2]] },
    { kind: 'rollover', sprite: 'ao', id: 'ao', at: [-6, 128], r: 1, label: '青' },
    { kind: 'rollover', sprite: 'ha', id: 'ha', at: [0, 128], r: 1, label: '葉' },
    { kind: 'rollover', sprite: 'fue', id: 'fue', at: [6, 128], r: 1, label: '笛' },
    { kind: 'spinner', id: 'spinD', at: [17, 57], facing: 95, w: 3.6 },
    // 鐘：三顆一組放在遠端左上，打上去的球在這裡散開，而不是沿拱頂原速落回
    { kind: 'bumper', sprite: 'bell', id: 'k1', at: [-18, 108], r: 2.4, label: '鐘' },
    { kind: 'bumper', sprite: 'bell', id: 'k2', at: [-10, 110], r: 2.4, label: '鐘' },
    { kind: 'bumper', sprite: 'bell', id: 'k3', at: [-14, 117], r: 2.4, label: '鐘' },
    // 斜坡「山道」：左中入口，爬上右上的高台「山門」；「寺」在高台斜坡上，球輕輕落下才會滾進去
    { kind: 'ramp', id: 'yamamichi', path: [[-8, 62], [-8, 88], [-5, 98], [0, 103], [9, 104]], heights: [0, 5, 7.5, 8, 8], width: 4.4, to: 'sanmon' },
    { kind: 'deck', id: 'sanmon', outline: [[6, 92], [22, 92], [22, 114], [6, 114]], z: 8, color: '#5a3a2a' },
    { kind: 'wall', layer: 'sanmon', points: [[6, 101.3], [6, 97], [18, 93]] },
    { kind: 'wall', layer: 'sanmon', points: [[6, 106.1], [6, 114], [22, 114], [22, 93]] },
    { kind: 'saucer', layer: 'sanmon', sprite: 'tera', id: 'tera', at: [12.5, 96.2], r: 1.9, eject: [40, 25], label: '寺' },
    // 山門右下的下山道：落在右上打把上
    { kind: 'ramp', id: 'kudari', path: [[20, 93], [20, 89], [22.5, 78], [22.5, 50]], heights: [8, 7.5, 4, 0], width: 4, from: 'sanmon' },
  ];
}
