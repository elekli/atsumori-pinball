import { standardFrame } from '../../engine/frame';
import type { ElementSpec, V } from '../../engine/types';

// 四個區塊的機關配置（區塊座標，單位 cm）。
// A 須磨の浦：出球桿、三支倒靶、海浪 pop bumper、「組討」托盤
// B 組討：「助」「斬」兩支 standup，連擊三次定案
// C 三途（放過之後）：「逃」「罰」兩靶與窄道盡頭的「隱」托盤；多一支上層打把
// D 發心（斬首之後）：「青」「葉」「笛」滾道，點亮後射入「寺」

const BOUNDS: [number, number, number, number] = [-26, -4, 26, 82];
export const ZONE_BOUNDS = BOUNDS;

export function zoneA(): ElementSpec[] {
  return [
    ...standardFrame({ plunger: true }),
    { kind: 'drop', id: 'd1', bank: 'call', at: [-16, 48.5], facing: -78, w: 4.2, label: '返' },
    { kind: 'drop', id: 'd2', bank: 'call', at: [-11.2, 49.5], facing: -78, w: 4.2, label: 'せ' },
    { kind: 'drop', id: 'd3', bank: 'call', at: [-6.4, 50.5], facing: -78, w: 4.2, label: 'や' },
    { kind: 'bumper', id: 'w1', at: [8, 50], r: 2.6, label: '波' },
    { kind: 'bumper', id: 'w2', at: [14, 60], r: 2.6, label: '波' },
    { kind: 'bumper', id: 'w3', at: [4.5, 61], r: 2.6, label: '波' },
    { kind: 'saucer', id: 'kumi', at: [-4, 71], r: 2.1, eject: [-70, -60], label: '組討' },
    { kind: 'lamp', id: 'l1', at: [-14.5, 42], r: 1.2, label: '一' },
    { kind: 'lamp', id: 'l2', at: [-10, 43], r: 1.2, label: '二' },
    { kind: 'lamp', id: 'l3', at: [-5.5, 44], r: 1.2, label: '三' },
  ];
}

export function zoneB(): ElementSpec[] {
  return [
    ...standardFrame(),
    { kind: 'target', id: 'spare', at: [-17.5, 46], facing: -28, w: 5, label: '助' },
    { kind: 'target', id: 'slay', at: [17.5, 46], facing: 208, w: 5, label: '斬' },
    { kind: 'bumper', id: 'b1', at: [0, 57], r: 2.6, label: '浪' },
    { kind: 'bumper', id: 'b2', at: [-7, 66], r: 2.6, label: '浪' },
    { kind: 'bumper', id: 'b3', at: [7, 66], r: 2.6, label: '浪' },
    { kind: 'lamp', id: 'spare1', at: [-6, 29], r: 1.3, label: '一' },
    { kind: 'lamp', id: 'spare2', at: [-6, 33], r: 1.3, label: '二' },
    { kind: 'lamp', id: 'spare3', at: [-6, 37], r: 1.3, label: '三' },
    { kind: 'lamp', id: 'slay1', at: [6, 29], r: 1.3, label: '一' },
    { kind: 'lamp', id: 'slay2', at: [6, 33], r: 1.3, label: '二' },
    { kind: 'lamp', id: 'slay3', at: [6, 37], r: 1.3, label: '三' },
  ];
}

/** 「隱」的窄道：入口到托盤、盡頭封口的 U 形牆 */
export function narrowLane(entry: V, end: V, width: number): ElementSpec[] {
  const d: V = [end[0] - entry[0], end[1] - entry[1]];
  const l = Math.hypot(d[0], d[1]);
  const u: V = [d[0] / l, d[1] / l];
  const n: V = [-u[1], u[0]];
  const h = width / 2;
  const capR = h + 0.9;
  const a: V[] = [
    [entry[0] + n[0] * h, entry[1] + n[1] * h],
    [end[0] + n[0] * h, end[1] + n[1] * h],
  ];
  const b: V[] = [
    [entry[0] - n[0] * h, entry[1] - n[1] * h],
    [end[0] - n[0] * h, end[1] - n[1] * h],
  ];
  // 盡頭半圓（含托盤）
  const cap: V[] = [];
  const base = Math.atan2(n[1], n[0]);
  for (let i = 0; i <= 10; i++) {
    const ang = base - (Math.PI * i) / 10;
    cap.push([end[0] + Math.cos(ang) * capR, end[1] + Math.sin(ang) * capR]);
  }
  return [
    { kind: 'wall', id: 'lane', points: [a[0], a[1], ...cap, b[1], b[0]] },
    { kind: 'post', at: a[0], r: 0.25 },
    { kind: 'post', at: b[0], r: 0.25 },
  ];
}

export function zoneC(): ElementSpec[] {
  return [
    ...standardFrame(),
    { kind: 'flipper', id: 'UL', side: 'left', pivot: [-22.5, 40], length: 6.5, rest: -28, up: 26, r0: 0.9, r1: 0.5 },
    { kind: 'post', at: [-22.5, 40], r: 0.8 },
    { kind: 'wall', id: 'ulGuide', points: [[-25, 46], [-23.3, 41.2]] },
    { kind: 'target', id: 'flee', at: [-15, 61], facing: -48, w: 6, label: '逃' },
    { kind: 'target', id: 'punish', at: [24, 40], facing: 180, w: 5, label: '罰' },
    ...narrowLane([9, 52], [14, 66], 3.4),
    { kind: 'saucer', id: 'hide', at: [14, 66], r: 1.6, eject: [-38, -75], label: '隱' },
    { kind: 'bumper', id: 'c1', at: [-4, 46], r: 2.5, label: '月' },
    { kind: 'bumper', id: 'c2', at: [0, 61], r: 2.5, label: '月' },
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
    guides.push({ kind: 'wall', points: [[x, 60], [x, 68]] });
    guides.push({ kind: 'post', at: [x, 68], r: 0.55 });
    guides.push({ kind: 'post', at: [x, 60], r: 0.55 });
  }
  return [
    ...standardFrame(),
    ...guides,
    // 右上打把：把球送往左側的「寺」
    { kind: 'flipper', id: 'UR', side: 'right', pivot: [22.5, 40], length: 6.5, rest: -28, up: 26, r0: 0.9, r1: 0.5 },
    { kind: 'post', at: [22.5, 40], r: 0.8 },
    { kind: 'wall', id: 'urGuide', points: [[25, 46], [23.3, 41.2]] },
    { kind: 'rollover', id: 'ao', at: [-6, 63.5], r: 1, label: '青' },
    { kind: 'rollover', id: 'ha', at: [0, 63.5], r: 1, label: '葉' },
    { kind: 'rollover', id: 'fue', at: [6, 63.5], r: 1, label: '笛' },
    { kind: 'saucer', id: 'tera', at: [-15, 48], r: 2.1, eject: [55, -45], label: '寺' },
    { kind: 'bumper', id: 'k1', at: [2, 49], r: 2.4, label: '鐘' },
    { kind: 'bumper', id: 'k2', at: [10, 50], r: 2.4, label: '鐘' },
    { kind: 'bumper', id: 'k3', at: [6, 42], r: 2.4, label: '鐘' },
  ];
}
