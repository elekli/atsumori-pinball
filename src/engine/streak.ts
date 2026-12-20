// 抉擇用的計數規則（各版面共用）。

/** 連擊判定：只看「連續」打中同一靶，打到另一靶就從那一靶的 1 重新算 */
export interface Streak {
  side: string | null;
  count: number;
}

export function pushStreak(s: Streak, side: string): Streak {
  return s.side === side ? { side, count: s.count + 1 } : { side, count: 1 };
}

/** 抉擇要連續打中幾次 */
export const STREAK_GOAL = 3;
/** 三選一的區塊：一個選項累計打中幾次 */
export const TALLY_GOAL = 3;
