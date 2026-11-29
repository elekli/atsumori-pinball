import type { ZoneDef } from '../engine/types';
import type { Rect } from '../render/camera';
import type { TableView } from '../render/scene';
import type { Overlay } from '../ui/overlay';
import { flipperSpec, planShot, type Shot } from './plan';

// 導覽模組：逐步把鏡頭拉到區塊的目標上，說明怎麼打；
// 有擊球提示的步驟會實際模擬一次擊球，畫出軌跡與擊球點。

/** 轉軸高於此（區塊座標 cm）就算「上打把」；標準下打把在 y = 11 */
const UPPER_FLIPPER_Y = 25;

export function segmentName(at: number): string {
  if (at < 0.35) return '根部';
  if (at < 0.65) return '中段';
  return '尖端';
}

export function shotHint(zone: ZoneDef, shot: Shot): string {
  const f = flipperSpec(zone, shot.flipper);
  const side = f.side === 'left' ? '左' : '右';
  // 高台與上方的打把跟同側的下打把共用按鍵，提示裡要說清楚按哪邊
  const name =
    f.layer && f.layer !== 'ground' ? `高台打把（按${side}）` : f.pivot[1] > UPPER_FLIPPER_Y ? `${side}上打把` : `${side}打把`;
  return `${name}・${segmentName(shot.at)}`;
}

export async function playTour(zone: ZoneDef, view: TableView, overlay: Overlay): Promise<void> {
  const steps = zone.tour ?? [];
  const [ox, oy] = zone.origin;
  try {
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const r = st.radius ?? 10;
      const fx = ox + st.focus[0];
      const fy = oy + st.focus[1];
      let rect: Rect = [fx - r, fy - r, fx + r, fy + r];
      let hint: string | undefined;
      if (st.shot) {
        const plan = planShot(zone, st.shot);
        const path = plan.path.map(([x, y, z]) => [x + ox, y + oy, z] as [number, number, number]);
        view.showShot(path);
        const xs = [...path.map((p) => p[0]), fx];
        const ys = [...path.map((p) => p[1]), fy];
        rect = [Math.min(...xs) - 5, Math.min(...ys) - 5, Math.max(...xs) + 5, Math.max(...ys) + 5];
        hint = shotHint(zone, st.shot);
      } else view.showShot(null);
      // 說明條蓋住畫面下方約 1/3、提示字條蓋住上緣：把框往下多延伸一些，讓目標落在兩者之間
      const h = rect[3] - rect[1];
      rect = [rect[0], rect[1] - h * 0.5, rect[2], rect[3] + h * 0.12];
      view.focusOverride = rect;
      const res = await overlay.tourStep({ index: i, total: steps.length, title: st.title, text: st.text, hint });
      if (res === 'skip') break;
    }
  } finally {
    view.focusOverride = null;
    view.showShot(null);
  }
}
