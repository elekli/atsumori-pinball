// 材質：檯面（地板）的摩擦與滾動阻力，以及牆、柱的彈性係數。
//
// 物理意義（換算見 physics.ts）：
// - mu：球在打滑時的滑動摩擦係數 μ。被打把、bumper 打出去的球一開始是「滑」的，
//   μ 越大越快變成純滾動（也越快損失那一點多餘的平移速度）。
// - crr：滾動阻力係數。純滾動的球每秒被扣掉 crr × 法向重力的速度：
//   木頭地板幾乎是 0，地毯的毛會吃掉很多（球滾不遠）。
// - e：牆或柱用這種材質包起來時的彈性係數（恢復係數）。
//
// 數字不是實驗值，是讓手感合理、彼此差異看得出來的取值；改了要重跑可達性與導覽測試。

export type MaterialId = 'lacquer' | 'beech' | 'carpet' | 'cardboard' | 'air' | 'sisal' | 'rubber' | 'acrylic';

export interface Material {
  /** 中文名（設計文件、grid 標籤用） */
  name: string;
  mu: number;
  crr: number;
  e: number;
}

export const MATERIALS: Record<MaterialId, Material> = {
  // 漆面：沒有指定材質時的檯面（敦盛最期的檯面就是它）。和櫸木一樣滑，但不計滾動阻力
  lacquer: { name: '漆', mu: 0.075, crr: 0, e: 0.42 },
  // 櫸木地板：居家木地板。打蠟的硬木，滑動摩擦小、幾乎沒有滾動阻力
  beech: { name: '櫸木', mu: 0.075, crr: 0.002, e: 0.42 },
  // 地毯：毛把球的動能吃掉；包牆也軟
  carpet: { name: '地毯', mu: 0.3, crr: 0.045, e: 0.2 },
  // 瓦楞紙：表面粗、會凹，球進去就停住；紙板牆幾乎不反彈
  cardboard: { name: '瓦楞紙', mu: 0.22, crr: 0.03, e: 0.15 },
  // 出風口的氣墊：底下往上吹，球幾乎浮著滑（像空氣曲棍球桌）
  air: { name: '氣墊', mu: 0.006, crr: 0, e: 0.42 },
  // 麻繩（貓抓柱）：粗糙、軟
  sisal: { name: '麻繩', mu: 0.35, crr: 0.02, e: 0.25 },
  // 橡膠圈：柱子、彈弓
  rubber: { name: '橡膠', mu: 0.5, crr: 0.01, e: 0.6 },
  // 壓克力：斜坡底板與護欄
  acrylic: { name: '壓克力', mu: 0.05, crr: 0.001, e: 0.3 },
};

/**
 * 檯面法向重力（cm/s²），已乘上和 GRAVITY 相同的 1.5 倍誇張係數：
 * μ = 0.075 時滑動摩擦減速度 = 110（即 physics 的 ROLL_FRICTION）。
 */
export const NORMAL_G = 110 / MATERIALS.lacquer.mu;
