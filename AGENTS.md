# 彈珠台敘事遊戲

手機直式、觸控操作的網頁 pinball 敘事遊戲。three.js 繪圖、Rapier 2D 物理、Vite + TypeScript。

## 指令
- `pnpm dev`：開發伺服器（只綁 127.0.0.1；手機測試用 `tailscale serve` 轉出）
- `pnpm test`：物理可達性與遊戲流程測試（Node，無瀏覽器）
- `pnpm build`：型別檢查 + 打包
- 部署：Netlify 接 GitHub，push 到 `main` 自動更新正式站 https://atsumori-pinball.netlify.app ；PR 有各自的預覽網址（預覽站的分數不寫正式排行榜）
- `netlify dev --target-port <vite port> --command "pnpm vite --port <vite port>"`：連同排行榜 Function 與本機 Blobs 一起跑（`pnpm dev` 沒有 `/api/scores`，排行榜會顯示無法連線）
- `pnpm art [id ...]`：用 OpenRouter `openai/gpt-image-2.5-sunburst` 生浮世繪立繪（`public/portraits/`）、機關 sprite（`public/sprites/`）、檯面底圖與高台／機櫃／漩渦貼圖（`public/art/`）（只補缺的；給 id 則重生）。圖缺了遊戲照樣能玩：立繪退回純文字卡、sprite 退回色盤、底圖退回 `base` 色。盤面用的圖都帶既有立繪或 sprite 當 `input_references`，風格才會一致；新圖沿用 `scripts/gen-art.py` 裡同一句風格描述

## 架構
- `src/engine/`：與版面無關的引擎。`types.ts` 定義版面（TableDef）→ 區塊（ZoneDef）→ 機關（ElementSpec）；`frame.ts` 是標準區塊外框；`physics.ts` 單一 Rapier 世界；`game.ts` 流程（出球、托盤、鐵軌、球保、失球、敘事暫停）。
- `src/components/`：盤面元件（`bumperNest`、`choicePair`、`dropBank`、`progressLamps`、`vortex`、`subway`、`launcherHole`、`windField`、`rolloverLanes`、`miniFlipper`、`deck`、`standardFrame`），回傳 ElementSpec；新盤面用它們組合，`geometry.ts` 是範例。
- `src/render/`：three.js 場景與鏡頭（預設框打把區、球速快就拉遠、進特色小區域 `areas` 拉近、鐵軌上看全版面）。每種機關的繪製在 `src/render/parts/<kind>.ts`，由 `parts/index.ts` 的 `PARTS` 登錄；新增機關種類要在 types、physics、parts 三處都加。
- 檯面圖是宣告式的 `ArtSpec`（`src/render/art.ts` 畫）：幾張貼圖依區塊座標鋪上、交疊處淡出，接縫蓋すやり霞（`mist.kind: 'stitch'` 改畫毛線縫線）。
- 層：斜坡（ramp）與高台（deck）各自是一層，球只和同層機關碰撞；機關用 `layer` 指定所在層。滾出高台外框的球掉到底下最高、涵蓋該點的高台（沒有就回地面），所以高台可以疊好幾層。
- 材質（`src/engine/materials.ts`）：每種材質有滑動摩擦 μ、滾動阻力 crr、恢復係數 e。檯面用 `surface`（多邊形，後列的優先）、高台用 `material` 指定；牆與柱也可指定 `material`。未指定是 `lacquer`（舊版面的手感）。調 μ 與 crr 一樣要重跑可達性測試。
- 洞（`hole`）：球掉進去走檯面底下（`Game.transit`），從 `exit` 冒出，或 `flight` 沿 Z 軸噴出飛到別層；加 `vortex` 就是會吸球的漩渦。氣流（`wind`）對範圍內的球施力（加 `layer` 就只作用在那一層，例如彎斜坡上的助推風）。三者都可 `closed` 起始、由區塊規則 `api.setOpen` 開關。
- 標準外框的 inlane 有連擊感應片（`inL`/`inR`）：經過後 `COMBO_WINDOW` 秒內打中目標分數加倍。沒有 outlane。
- `src/tour/`：首次進入區塊的導覽。`plan.ts` 在獨立物理世界模擬「打把某一段」的擊球，`player.ts` 播放（鏡頭拉近、畫軌跡、說明條）。
- 物理的球有「滾動速度」（`Physics.roll`）：碰撞只改平移速度，檯面摩擦（`ROLL_FRICTION`）再把兩者拉回純滾動。正面撞牆的球會被自己的轉動煞住；調 `ROLL_FRICTION`、打把速度或重力都要重跑可達性與導覽測試。
- `src/leaderboard/` + `netlify/functions/scores.mts`：跨玩家排行榜（Netlify Functions + Blobs）。規則與檢查在 `shared.ts`，伺服器邏輯在 `server.ts`（可注入 store，測試用記憶體版）。分數由前端回報，只擋明顯的假分數與洗版。每個版面一張榜（`BOARDS` 列各版面的結局；Blobs key 敦盛沿用 `top`，其他是 `top-<版面>`），新版面要在 `BOARDS` 登記。
- `src/tables/<版面>/`：一個版面一個資料夾：`geometry.ts` 機關座標（用 components 組合）、`index.ts` 區塊規則、`story.ts` 文字、`art.ts` 檯面圖（ArtSpec）。目前只有 `atsumori`（敦盛最期，四區塊、有分歧的敘事）；版面在 `main.ts` 的 `TABLES` 登錄，多於一張時標題畫面並列。版面有 `scoreAttack` 就是得分制：三球用完直接登錄排行榜（結局 id 由 flags 決定），沒有就顯示 gameOver 卡、從同一區塊重來。每個版面的 `theme`（CSS class、機櫃、材質色、漩渦貼圖）決定整體風格。`mirrorSpecs` 可把一組機關左右鏡像重用。
- `src/feedback/` + `tools/feedback-plugin.ts`：盤面標註工具，只在 `pnpm dev` 有（正式打包不含）。遊戲中按「標註」→ 俯視圖上拖機關、畫線、留言（也可點選或圈選球路節點）→ 存到 `.plans/feedback/<時間>-<版面>-<區塊>/`（`feedback.md`、`board.png`、`feedback.json`）。元件回傳的機關帶 `group`（`grouped()`），標註時才能整組搬；回傳多個機關的新元件也要標（`standardFrame` 的零件與 `progressLamps` 刻意不標）。
- 單位公分，y 朝檯面上方；區塊座標以區塊底部中心為原點。

## 約束
- 立繪只在建置期生成；OpenRouter key 不得進前端或 repo（讀 `~/.claude/.env.local` 的 `OPENROUTER_TOKEN`）。
- 改機關位置後跑 `tests/reach.test.ts`、`tests/tour.test.ts` 與 `tests/balance.test.ts`：每個敘事目標都要打得到、球不得穿牆；「隱」要明顯比其他目標難；每個導覽提示的擊球都要真的打中；同一抉擇的兩個選項（助／斬、逃／罰）被「隨便打」打中的次數要相近。
- 設計原則：每個敘事目標至少兩條路——直接用打把打，或把球送到 bumper 組、洞、漩渦附近讓機關送過去（目前「組討」「隱」「寺」有洞／漩渦的第二條路，其餘靠 bumper 組彈過去）。
- 盤面不寫字：機關的意思用 sprite、箭頭燈片、動畫與底圖表達；字只出現在敘事卡、導覽與 toast（提到靶時順帶描述圖案，例如「助」（伸出的手））。
- 遊戲邏輯的計時用 `Game.after()`（物理時間），不要用 `setTimeout`，否則敘事暫停時會亂。
- 收到「處理盤面回饋 <路徑>」：先讀 `feedback.md` 再看 `board.png`；拖動與筆畫是意思不是精確座標，標「喜歡，別動」的要保留，改完依編號逐則回覆。
- `?zone=A|B|C|D` 可直接跳區塊驗收（`?table=<版面 id>` 指定版面）；加 `&grid` 顯示公分格線與每個機關的 id、座標（討論盤面時用）。
