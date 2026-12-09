import type { ArtSpec } from '../../engine/types';

// 檯面底圖：OpenRouter 生成的浮世繪風景（public/art/，`pnpm art` 重生），每區塊上下兩張 2:3（約 52×78 cm），
// 交疊幾公分淡入淡出，接縫再蓋一條すやり霞（日本繪卷本來就用霞分隔場景）。盤面不寫字。
// 區塊座標：x∈[-26,26]、y∈[-4, 區塊高度]。

const LOW: [number, number, number, number] = [-26, -4, 26, 74];
const high = (top: number): [number, number, number, number] => [-26, 68, 26, top];

/** A 須磨の浦：下半沙灘與松、上半海與平家的船 */
export const artA: ArtSpec = {
  base: '#2c4f7c',
  layers: [
    { src: 'art/a-low.webp', rect: LOW },
    // a-low 上緣畫到了天空：上半張往下蓋過去
    { src: 'art/a-high.webp', rect: [-26, 50, 26, 152], fade: [12, 0] },
  ],
  mist: [{ y: 54, color: 'rgba(236,200,120,0.9)' }],
};

/** 高台「沖」：深海 */
export const deckOki: ArtSpec = { base: '#173253', layers: [{ src: 'art/deck-oki.webp' }] };

/** B 組討：水際的沙地 */
export const artB: ArtSpec = { base: '#e3c98f', layers: [{ src: 'art/b.webp' }] };

/** C 三途：夜的河岸、上方新月與雲 */
export const artC: ArtSpec = {
  base: '#1f2b49',
  layers: [
    { src: 'art/c-low.webp', rect: LOW },
    { src: 'art/c-high.webp', rect: high(142), fade: [8, 0] },
  ],
  mist: [{ y: 72, color: 'rgba(200,160,70,0.55)' }],
};

/** 高台「闇」 */
export const deckYami: ArtSpec = { base: '#3b2f4a', layers: [{ src: 'art/deck-yami.webp' }] };

/** D 發心：雪的山道、上方山脈與黑谷的寺 */
export const artD: ArtSpec = {
  base: '#d9dde0',
  layers: [
    { src: 'art/d-low.webp', rect: LOW },
    { src: 'art/d-high.webp', rect: high(152), fade: [8, 0] },
  ],
  mist: [{ y: 72, color: 'rgba(214,222,232,0.95)' }],
};

/** 高台「山門」：寺院石板 */
export const deckSanmon: ArtSpec = { base: '#5a3a2a', layers: [{ src: 'art/deck-sanmon.webp' }] };
