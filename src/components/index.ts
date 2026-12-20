// 盤面元件：組合未來盤面用的工廠函式，每個回傳 ElementSpec（或陣列），座標是區塊座標（cm）。
// 繪製在 src/render/parts/（每種 kind 一個），物理在 src/engine/physics.ts。
export { standardFrame, type FrameOptions } from '../engine/frame';
export { bumperNest, type BumperNestOptions } from './bumperNest';
export { choicePair, type ChoicePairOptions } from './choicePair';
export { dropBank, type DropBankOptions } from './dropBank';
export { progressLamps, type ProgressLampsOptions } from './progressLamps';
export { subway, launcherHole, vortex, windField, type SubwayOptions, type LauncherHoleOptions, type VortexOptions, type WindFieldOptions } from './holes';
export { rolloverLanes, type RolloverLanesOptions } from './lanes';
export { miniFlipper, type MiniFlipperOptions } from './flippers';
export { deck, type DeckOptions } from './deck';
export { onLayer, mirrorX, mirrorFacing, mirrorSpecs } from './util';
