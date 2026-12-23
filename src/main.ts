import './style.css';
import { Game } from './engine/game';
import { initRapier } from './engine/physics';
import { TableView } from './render/scene';
import { atsumoriTable } from './tables/atsumori';
import type { TableDef } from './engine/types';
import type { Feedback } from './feedback';
import { Sfx } from './ui/audio';
import { Overlay, preloadPortraits } from './ui/overlay';
import { playTour } from './tour/player';
import { recordScore, showBoard, type Board } from './ui/leaderboard';

const TABLES: TableDef[] = [atsumoriTable];

const boardOf = (t: TableDef): Board => ({ table: t.id, title: t.title, labels: t.endingLabels });

/** 標題畫面的一張檯面卡：標題、副題、「開始」「排行榜」 */
function tableTile(t: TableDef, root: HTMLElement, pick: (t: TableDef) => void): HTMLElement {
  const tile = document.createElement('section');
  tile.className = `table-tile ${t.theme.css}`;
  tile.setAttribute('aria-label', t.title);
  const mark = document.createElement('div');
  mark.className = 'title-mark';
  const h = document.createElement('h1');
  h.className = 'title-ja';
  h.textContent = t.title;
  const en = document.createElement('div');
  en.className = 'title-en';
  en.lang = 'en';
  en.textContent = t.titleEn;
  mark.append(h, en);
  const sub = document.createElement('p');
  sub.className = 'title-sub';
  sub.textContent = t.subtitle;
  const actions = document.createElement('div');
  actions.className = 'title-actions';
  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'card-btn title-start';
  start.textContent = '開始';
  start.addEventListener('click', () => pick(t), { once: true });
  const board = document.createElement('button');
  board.type = 'button';
  board.className = 'title-board';
  board.textContent = '排行榜';
  board.addEventListener('click', () => void showBoard(root, boardOf(t)));
  actions.append(start, board);
  tile.append(mark, sub, actions);
  return tile;
}

/** 標題畫面：選一張檯面；按「開始」後 resolve（同時解鎖音效） */
function titleScreen(root: HTMLElement, sfx: Sfx): Promise<TableDef> {
  const title = document.getElementById('title')!;
  const list = title.querySelector<HTMLElement>('.title-tables')!;
  return new Promise((resolve) => {
    let picked = false;
    const pick = (t: TableDef) => {
      if (picked) return;
      picked = true;
      sfx.unlock();
      title.classList.add('gone');
      setTimeout(() => title.remove(), 500);
      resolve(t);
    };
    list.replaceChildren(...TABLES.map((t) => tableTile(t, root, pick)));
    title.classList.remove('loading');
    setTimeout(() => list.querySelector<HTMLButtonElement>('.title-start')?.focus({ preventScroll: true }), 100);
  });
}

async function boot() {
  const root = document.getElementById('app')!;
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const sfx = new Sfx();

  await Promise.all([
    initRapier(),
    Promise.race([
      Promise.all([
        document.fonts.load('700 32px "Shippori Mincho B1"', '敦盛熊谷返せや助斬'),
        document.fonts.load('400 16px "Noto Serif TC"', '敦盛熊谷'),
        document.fonts.load('400 48px "Kaushan Script"', 'Pinball'),
      ]),
      new Promise((r) => setTimeout(r, 2500)),
    ]),
  ]);

  // ?table=<id> 直接進某張檯面（驗收用，可再加 ?zone=）；否則在標題畫面選
  const params = new URLSearchParams(location.search);
  const direct = TABLES.find((t) => t.id === params.get('table')) ?? (params.get('zone') ? TABLES[0] : undefined);
  const jump = params.get('zone');
  let table: TableDef;
  if (direct) {
    document.getElementById('title')?.remove();
    table = direct;
  } else {
    table = await titleScreen(root, sfx);
  }
  document.body.classList.add(table.theme.css);
  document.title = table.title;
  const overlay = new Overlay(root);
  preloadPortraits(table.portraits);

  const tourKey = (zoneId: string) => `pinball:tour:${table.id}:${zoneId}`;
  const seen = (zoneId: string): boolean => {
    try {
      return localStorage.getItem(tourKey(zoneId)) === '1';
    } catch {
      return false;
    }
  };
  // 盤面標註工具：只在 dev server 有（正式打包時整段移除）
  let feedback: Feedback | null = null;
  // view 在 game 之後才建立；hook 只會在遊戲開始後被呼叫
  let view: TableView;
  const game: Game = new Game(table, {
    tour: async (zone, force) => {
      if (!zone.tour?.length || (!force && seen(zone.id))) return;
      await playTour(zone, view, overlay);
      try {
        localStorage.setItem(tourKey(zone.id), '1');
      } catch {
        /* 私密模式等：下次再導覽一次 */
      }
    },
    narrate: (card) => overlay.card(card),
    toast: (t) => overlay.toast(t),
    sound: (k) => sfx.play(k),
    trace: (ev) => feedback?.trace(ev),
    spotlight: (s) => overlay.spotlight(s),
    ending: (id, score) => {
      const e = table.endings.find((x) => x.id === id)!;
      void overlay
        .card(e.card, `得分 ${score.toLocaleString('en-US')}`)
        .then(() => recordScore(root, boardOf(table), score, id))
        .then(() => location.reload());
    },
    gameOver: () => {
      void overlay
        .card(table.gameOver)
        .then(() => game.restartZone());
    },
  });
  view = new TableView(canvas, game);
  overlay.onTourButton = () => void game.replayTour();
  // 敘事卡、導覽（含鏡頭移動與軌跡播放的空檔）進行中都不能按暫停
  const canPause = () => !overlay.cardOpen && !game.narrating && !game.ended && !feedback?.isOpen;
  const togglePause = () => {
    if (!canPause()) return;
    game.setUserPaused(!game.userPaused);
    pointers.clear();
    keys.left = keys.right = keys.plunger = false;
  };
  overlay.onPauseButton = togglePause;
  if (import.meta.env.DEV) {
    const { Feedback } = await import('./feedback');
    feedback = new Feedback(root, game, view);
  }
  const feedbackBtn = feedback && overlay.addTool('標註', () => {
    if (!canPause()) return;
    if (!game.userPaused) togglePause();
    feedback?.open();
  });

  // ---- 輸入：左右半邊 = 左右打把；球在出球道時，任何觸碰 = 拉發射桿 ----
  const pointers = new Map<number, 'left' | 'right' | 'plunger'>();
  const sync = () => {
    const vals = [...pointers.values()];
    game.setFlipper('left', vals.includes('left') || keys.left);
    game.setFlipper('right', vals.includes('right') || keys.right);
    game.setPlunger(vals.includes('plunger') || keys.plunger);
  };
  const keys = { left: false, right: false, plunger: false };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sfx.unlock();
    overlay.showHint(false);
    const kind = game.mode === 'plunger' ? 'plunger' : e.clientX < window.innerWidth / 2 ? 'left' : 'right';
    pointers.set(e.pointerId, kind);
    canvas.setPointerCapture(e.pointerId);
    sync();
  });
  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    sync();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  const keyMap: Record<string, keyof typeof keys> = {
    ArrowLeft: 'left',
    KeyZ: 'left',
    ShiftLeft: 'left',
    ArrowRight: 'right',
    Slash: 'right',
    ShiftRight: 'right',
    Space: 'plunger',
    ArrowDown: 'plunger',
    Enter: 'plunger',
  };
  // 在輸入框（排行榜的名字欄）裡打字不能被當成快捷鍵
  const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  window.addEventListener('keydown', (e) => {
    if (typing(e) || feedback?.isOpen) return;
    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
      e.preventDefault();
      togglePause();
      return;
    }
    const k = keyMap[e.code];
    if (!k || overlay.cardOpen) return;
    e.preventDefault();
    sfx.unlock();
    keys[k] = true;
    sync();
  });
  window.addEventListener('keyup', (e) => {
    if (typing(e)) return;
    const k = keyMap[e.code];
    if (!k) return;
    keys[k] = false;
    sync();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pointers.clear();
      keys.left = keys.right = keys.plunger = false;
      sync();
    }
  });

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!overlay.cardOpen) game.update(dt);
    feedback?.sample(dt);
    feedbackBtn?.classList.toggle('show', canPause());
    view.render(dt);
    overlay.updateTools({
      tour: !!game.zone.tour?.length && !overlay.cardOpen && game.mode !== 'rail',
      pause: canPause() || game.userPaused,
      paused: game.userPaused,
    });
    overlay.update(game.score, game.balls, table.balls, game.label ?? game.zone.name, game.mode === 'plunger', game.plungerCharge);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  (window as unknown as { __pinball: unknown }).__pinball = { game, view, overlay };
  overlay.showHint(true);
  // ?zone=B|C|D 直接跳到某區塊（驗收用）
  if (jump && game.zones.has(jump)) await game.enterZone(jump);
  else await game.start();
}

void boot();
