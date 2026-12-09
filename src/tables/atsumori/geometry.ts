import { bumperNest, choicePair, deck, dropBank, launcherHole, miniFlipper, rolloverLanes, standardFrame, subway, vortex, windField } from '../../components';
import type { ElementSpec } from '../../engine/types';

// 四個區塊的機關配置（區塊座標，單位 cm），用 src/components 的元件組合。區塊比實體檯面長（A、D 150 cm），
// 遠處的斜坡、高台靠鏡頭拉遠拉近來看。盤面不寫字：意思由 sprite、燈號與底圖表達。
// A 須磨の浦：出球桿、三支倒靶（扇）、左側旋轉片；右側斜坡「入海」通往左上高台「沖」（「組討」托盤），右上「管絃」三顆浪柱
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
    // 「返せや」：熊谷揚扇喊住敦盛。三支倒靶全倒就點亮組討
    ...dropBank({ bank: 'call', prefix: 'd', from: [-16, 48.5], step: [4.8, 1], n: 3, facing: -78, w: 4.2, sprite: 'fan', lamps: { prefix: 'l', from: [-14.5, 42], step: [4.5, 1], r: 1.2 } }),
    { kind: 'spinner', id: 'spinA', at: [-21, 57], facing: 95, w: 3.6 },
    // 斜坡「入海」：右中入口，一路爬上左上的高台「沖」；高台左下的回球道「引」沿左牆落回地面
    ...deck({
      id: 'oki',
      outline: [[-23, 100], [-3, 100], [-3, 128], [-23, 128]],
      z: 7,
      color: '#2c5a73',
      entry: { id: 'umi', path: [[8, 62], [8, 92], [5, 104], [-1, 111], [-6, 112]], heights: [0, 5, 7, 7, 7], width: 4.4 },
      walls: [
        [[-19, 102], [-3, 105.5], [-3, 108.9]],
        [[-3, 113.9], [-3, 128], [-23, 128], [-23, 100]],
      ],
      parts: [
        { kind: 'post', at: [-9, 121], r: 1 },
        { kind: 'post', at: [-17, 121], r: 1 },
        { kind: 'saucer', sprite: 'kumi', id: 'kumi', at: [-13, 108], r: 2.1, eject: [-35, -45] },
      ],
      exit: { id: 'hiki', path: [[-21, 102], [-21, 96], [-22, 80], [-22.5, 60], [-22.5, 40]], heights: [7, 6.5, 4, 1.5, 0], width: 4 },
    }),
    // 右上三顆浪柱是「管絃」：笙、篳篥、龍笛各一，敲響時吹出那一管的音；三管都響過就合奏一句
    ...bumperNest({ prefix: 'w', at: [[11, 103], [17, 111], [11, 118]], r: 2.6, sprite: 'wave', sounds: ['sho:440', 'hichiriki:494', 'ryuteki:659'] }),
    { kind: 'lamp', id: 'g1', at: [15.5, 100.5], r: 1.2, sprite: 'sho' },
    { kind: 'lamp', id: 'g2', at: [18.6, 104.4], r: 1.2, sprite: 'hichiriki' },
    { kind: 'lamp', id: 'g3', at: [15.5, 121.5], r: 1.2, sprite: 'ryuteki' },
    // 「潮」：三管合奏後在浪柱中間打開的洞。被浪柱彈進洞的球沿 Z 軸噴出、落到左上的高台「沖」（組討的第二條路）
    launcherHole({ id: 'shio', at: [13, 110.7], r: 1.7, closed: true, flight: 16, exit: { at: [-8, 117], vel: [-12, -20], layer: 'oki' } }),
  ];
}

export function zoneB(): ElementSpec[] {
  return [
    ...standardFrame(),
    ...choicePair({
      left: { id: 'spare', sprite: 'spare' },
      right: { id: 'slay', sprite: 'slay' },
      at: [-16, 52],
      facing: -35,
      w: 7,
      lamps: { from: [-6, 29], step: [0, 4], n: 3, r: 1.3 },
    }),
    { kind: 'spinner', id: 'spinB', at: [0, 44], facing: 90, w: 4 },
    ...bumperNest({ prefix: 'b', at: [[0, 57], [-7, 66], [7, 66]], r: 2.6, sprite: 'surf' }),
  ];
}

export function zoneC(): ElementSpec[] {
  return [
    ...standardFrame({ height: 140 }),
    // 「逃」「罰」左右對稱：兩個選擇一樣難
    ...choicePair({
      left: { id: 'flee', sprite: 'nige' },
      right: { id: 'punish', sprite: 'batsu' },
      at: [-16, 54],
      facing: -35,
      w: 5,
      lamps: { from: [-9, 27], step: [0, 4], n: 3, r: 1.2 },
    }),
    // 「渦」：三途川的漩渦。三顆「月」都敲過才打開；球被吸進去、從水底噴上右上的高台「闇」（隱的第二條路）
    vortex({ id: 'uzu', at: [1, 84], r: 1.8, closed: true, flight: 14, reach: 7.5, pull: 260, swirl: 220, exit: { at: [6.5, 111], vel: [-6, -18], layer: 'yami' } }),
    ...bumperNest({ prefix: 'c', at: [[-15, 117], [-7, 117], [-11, 124]], r: 2.5, sprite: 'moon' }),
    // 窄斜坡「影」：左中入口，往左上爬、繞過月下的 bumper，橫越到右上的高台「闇」；右下的回球道「戻」
    ...deck({
      id: 'yami',
      outline: [[1, 99], [22, 99], [22, 127], [1, 127]],
      z: 7,
      color: '#3b2f4a',
      entry: { id: 'kage', path: [[-9, 62], [-14.5, 86], [-15, 98], [-10, 107], [0, 111], [4.5, 111]], heights: [0, 5, 7, 7.5, 7.5, 7.5], width: 3.4 },
      walls: [
        [[1, 109.1], [1, 106.5], [3.5, 105.5]],
        [[3.6, 104.3], [11, 100.7]],
      ],
      parts: [
        { kind: 'post', at: [11, 100.9], r: 0.5 },
        { kind: 'wall', points: [[15.4, 101], [22, 104], [22, 127], [1, 127], [1, 112.9]] },
        ...miniFlipper({ id: 'DL', side: 'left', pivot: [4.2, 105] }),
        // 擋在「隱」前面的石：只有打把尖端的球能從旁邊擦進去
        { kind: 'post', at: [11, 116], r: 1.1 },
        { kind: 'saucer', sprite: 'sink', id: 'hide', at: [17.5, 121], r: 1.6, eject: [-30, -40] },
      ],
      exit: { id: 'modori', path: [[13.2, 101], [13.2, 96], [18, 86], [22.5, 72], [22.5, 46]], heights: [7, 6.6, 5, 2.5, 0], width: 4.4 },
    }),
  ];
}

export function zoneD(): ElementSpec[] {
  return [
    ...standardFrame({ height: 150 }),
    ...rolloverLanes({ guides: [-9, -3, 3, 9], y0: 124, y1: 132, postR: 0.55, r: 1, rollovers: [{ id: 'ao', sprite: 'ao' }, { id: 'ha', sprite: 'ha' }, { id: 'fue', sprite: 'fue' }] }),
    // 鐘的中間有一口井「抜け道」：掉進去的球從檯面底下穿過，在「山道」入口下方冒出、直接衝上山道（寺的第二條路）
    subway({ id: 'nuke', at: [-14, 111.7], r: 1.4, delay: 0.9, exit: { at: [-8, 57], vel: [0, 215] } }),
    // 「松風」：三口鐘都響過，上方吹起一陣亂風，把球留在滾道附近
    windField({ id: 'matsukaze', rect: [-24, 92, 24, 124], force: [0, 70], gust: 190, closed: true }),
    // 右上打把：把回球道落下的球送回檯面上方
    ...miniFlipper({ id: 'UR', side: 'right', pivot: [22.5, 40], guide: [[25, 46], [23.3, 41.2]] }),
    { kind: 'spinner', id: 'spinD', at: [17, 57], facing: 95, w: 3.6 },
    ...bumperNest({ prefix: 'k', at: [[-18, 108], [-10, 110], [-14, 117]], r: 2.4, sprite: 'bell' }),
    // 斜坡「山道」：左中入口，爬上右上的高台「山門」；「寺」在高台斜坡上，球輕輕落下才會滾進去。右下是下山道
    ...deck({
      id: 'sanmon',
      outline: [[6, 92], [22, 92], [22, 114], [6, 114]],
      z: 8,
      color: '#5a3a2a',
      entry: { id: 'yamamichi', path: [[-8, 62], [-8, 88], [-5, 98], [0, 103], [9, 104]], heights: [0, 5, 7.5, 8, 8], width: 4.4 },
      walls: [
        [[6, 101.3], [6, 97], [18, 93]],
        [[6, 106.1], [6, 114], [22, 114], [22, 93]],
      ],
      parts: [{ kind: 'saucer', sprite: 'tera', id: 'tera', at: [12.5, 96.2], r: 1.9, eject: [40, 25] }],
      exit: { id: 'kudari', path: [[20, 93], [20, 89], [22.5, 78], [22.5, 50]], heights: [8, 7.5, 4, 0], width: 4 },
    }),
  ];
}
