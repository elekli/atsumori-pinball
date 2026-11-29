# 彈珠台敘事遊戲

手機直式、觸控操作的網頁 pinball 敘事遊戲。three.js 繪圖、Rapier 2D 物理、Vite + TypeScript。

## 指令
- `pnpm dev`：開發伺服器（只綁 127.0.0.1；手機測試用 `tailscale serve` 轉出）
- `pnpm test`：物理可達性與遊戲流程測試（Node，無瀏覽器）
- `pnpm build`：型別檢查 + 打包
- `pnpm art [id ...]`：用 OpenRouter `openai/gpt-image-2.5-sunburst` 生浮世繪立繪（`public/portraits/`）與機關 sprite（`public/sprites/`）（只補缺的；給 id 則重生）

## 架構
- `src/engine/`：與版面無關的引擎。`types.ts` 定義版面（TableDef）→ 區塊（ZoneDef）→ 機關（ElementSpec）；`frame.ts` 是標準區塊外框；`physics.ts` 單一 Rapier 世界；`game.ts` 流程（出球、托盤、鐵軌、球保、失球、敘事暫停）。
- `src/render/`：three.js 場景與鏡頭（預設框打把區、球速快就拉遠、進特色小區域 `areas` 拉近、鐵軌上看全版面）。
- 層：斜坡（ramp）與高台（deck）各自是一層，球只和同層機關碰撞；機關用 `layer` 指定所在層。
- `src/tour/`：首次進入區塊的導覽。`plan.ts` 在獨立物理世界模擬「打把某一段」的擊球，`player.ts` 播放（鏡頭拉近、畫軌跡、說明條）。
- `src/tables/<版面>/`：一個版面一個資料夾：`geometry.ts` 機關座標、`index.ts` 區塊規則、`story.ts` 文字、`art.ts` 檯面底圖。
- 單位公分，y 朝檯面上方；區塊座標以區塊底部中心為原點。

## 約束
- 立繪只在建置期生成；OpenRouter key 不得進前端或 repo（讀 `~/.claude/.env.local` 的 `OPENROUTER_TOKEN`）。
- 改機關位置後跑 `tests/reach.test.ts` 與 `tests/tour.test.ts`：每個敘事目標都要打得到、球不得穿牆；「隱」要明顯比其他目標難；每個導覽提示的擊球都要真的打中。
- 遊戲邏輯的計時用 `Game.after()`（物理時間），不要用 `setTimeout`，否則敘事暫停時會亂。
- `?zone=B|C|D` 可直接跳區塊驗收。
