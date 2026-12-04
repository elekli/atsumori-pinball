import './style.css';
import { Game } from './engine/game';
import { initRapier } from './engine/physics';
import { TableView } from './render/scene';
import { atsumoriTable } from './tables/atsumori';
import { Sfx } from './ui/audio';
import { Overlay, preloadPortraits } from './ui/overlay';
import { playTour } from './tour/player';
import { recordScore, showBoard } from './ui/leaderboard';

/** 標題畫面：載入完成後出現「開始」「排行榜」；按「開始」後 resolve（同時解鎖音效） */
function titleScreen(root: HTMLElement, sfx: Sfx): Promise<void> {
  const title = document.getElementById('title')!;
  title.classList.remove('loading');
  const start = title.querySelector<HTMLButtonElement>('.title-start')!;
  const board = title.querySelector<HTMLButtonElement>('.title-board')!;
  board.addEventListener('click', () => void showBoard(root));
  setTimeout(() => start.focus({ preventScroll: true }), 100);
  return new Promise((resolve) => {
    start.addEventListener(
      'click',
      () => {
        sfx.unlock();
        title.classList.add('gone');
        setTimeout(() => title.remove(), 500);
        resolve();
      },
      { once: true },
    );
  });
}

async function boot() {
  const root = document.getElementById('app')!;
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const overlay = new Overlay(root);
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

  const table = atsumoriTable;
  preloadPortraits(['atsumori', 'allies', 'flute', 'rensho', 'flee', 'punish', 'hide']);

  const tourKey = (zoneId: string) => `pinball:tour:${table.id}:${zoneId}`;
  const seen = (zoneId: string): boolean => {
    try {
      return localStorage.getItem(tourKey(zoneId)) === '1';
    } catch {
      return false;
    }
  };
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
    spotlight: (s) => overlay.spotlight(s),
    ending: (id, score) => {
      const e = table.endings.find((x) => x.id === id)!;
      void overlay
        .card(e.card, `得分 ${score.toLocaleString('en-US')}`)
        .then(() => recordScore(root, score, id))
        .then(() => location.reload());
    },
    gameOver: () => {
      void overlay
        .card({ title: '力盡き', body: ['三球皆失。從這一段重新來過。'], button: '重來此段' })
        .then(() => game.restartZone());
    },
  });
  view = new TableView(canvas, game);
  overlay.onTourButton = () => void game.replayTour();
  // 敘事卡、導覽（含鏡頭移動與軌跡播放的空檔）進行中都不能按暫停
  const canPause = () => !overlay.cardOpen && !game.narrating && !game.ended;
  const togglePause = () => {
    if (!canPause()) return;
    game.setUserPaused(!game.userPaused);
    pointers.clear();
    keys.left = keys.right = keys.plunger = false;
  };
  overlay.onPauseButton = togglePause;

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
    if (typing(e)) return;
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
    view.render(dt);
    overlay.updateTools({
      tour: !!game.zone.tour?.length && !overlay.cardOpen && game.mode !== 'rail',
      pause: canPause() || game.userPaused,
      paused: game.userPaused,
    });
    overlay.update(game.score, game.balls, table.balls, game.zone.name, game.mode === 'plunger', game.plungerCharge);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  (window as unknown as { __pinball: unknown }).__pinball = { game, view, overlay };
  overlay.showHint(true);
  // ?zone=B|C|D 直接跳到某區塊（驗收用）
  const jump = new URLSearchParams(location.search).get('zone');
  if (jump && game.zones.has(jump)) {
    document.getElementById('title')?.remove();
    await game.enterZone(jump);
  } else {
    await titleScreen(root, sfx);
    await game.start();
  }
}

void boot();
