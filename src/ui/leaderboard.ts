import { API_PATH, NAME_MAX, type Entry } from '../leaderboard/shared';

// 排行榜的前端：抓某個版面的前 20 名、登錄分數、畫面板。
// 開發伺服器（pnpm dev）沒有 Netlify Function，連不上時面板顯示「暫時無法連線」。

/** 哪一張榜：版面 id、榜名與結局標籤 */
export interface Board {
  table: string;
  title: string;
  labels: Record<string, string>;
}

const NAME_KEY = 'pinball:name';

export async function fetchTop(table: string): Promise<Entry[]> {
  const r = await fetch(`${API_PATH}?table=${encodeURIComponent(table)}`, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return ((await r.json()) as { top: Entry[] }).top;
}

export async function submitScore(table: string, name: string, score: number, ending: string): Promise<{ rank: number | null; top: Entry[]; id: string }> {
  const r = await fetch(API_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, score, ending, table }),
  });
  if (r.status === 429) throw new Error('送出太頻繁，稍後再試');
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveName(n: string): void {
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    /* 私密模式：下次再輸入 */
  }
}

/** 一個置中的紙面板；回傳 close() 與內容容器 */
function panel(root: HTMLElement, title: string): { body: HTMLElement; actions: HTMLElement; close: () => void } {
  const wrap = el('div', 'board');
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-label', title);
  const paper = el('div', 'board-paper');
  const body = el('div', 'board-body');
  const actions = el('div', 'board-actions');
  paper.append(el('h2', 'card-title', title), body, actions);
  wrap.append(paper);
  root.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  return {
    body,
    actions,
    close: () => {
      wrap.classList.remove('open');
      setTimeout(() => wrap.remove(), 300);
    },
  };
}

function table(list: Entry[], labels: Record<string, string>, highlight?: string): HTMLElement {
  if (!list.length) return el('p', 'board-empty', '還沒有人登錄。');
  const ol = el('ol', 'board-list');
  list.forEach((e, i) => {
    const li = el('li', e.id === highlight ? 'me' : '');
    li.append(
      el('span', 'board-rank', String(i + 1)),
      el('span', 'board-name', e.name),
      el('span', 'board-ending', labels[e.ending] ?? ''),
      el('span', 'board-score', e.score.toLocaleString('en-US')),
    );
    ol.append(li);
  });
  return ol;
}

/** 顯示排行榜；按「關閉」後 resolve */
export function showBoard(root: HTMLElement, board: Board, opts: { list?: Entry[]; highlight?: string; note?: string; button?: string } = {}): Promise<void> {
  return new Promise((resolve) => {
    const p = panel(root, `排行榜・${board.title}`);
    if (opts.note) p.body.append(el('p', 'board-note', opts.note));
    const slot = el('div', 'board-slot');
    p.body.append(slot);
    if (opts.list) slot.append(table(opts.list, board.labels, opts.highlight));
    else {
      slot.append(el('p', 'board-empty', '讀取中…'));
      fetchTop(board.table)
        .then((list) => slot.replaceChildren(table(list, board.labels)))
        .catch(() => slot.replaceChildren(el('p', 'board-empty', '排行榜暫時無法連線。')));
    }
    const btn = el('button', 'card-btn', opts.button ?? '關閉');
    btn.addEventListener('click', () => {
      p.close();
      resolve();
    }, { once: true });
    p.actions.append(btn);
    setTimeout(() => btn.focus({ preventScroll: true }), 300);
  });
}

/** 結局之後：輸入名字登錄分數，接著顯示排行榜。玩家可略過 */
export function recordScore(root: HTMLElement, board: Board, score: number, ending: string): Promise<void> {
  return new Promise((resolve) => {
    const p = panel(root, '登錄分數');
    p.body.append(el('p', 'board-note', `得分 ${score.toLocaleString('en-US')}・${board.labels[ending] ?? ''}`));
    const form = el('form', 'board-form');
    const label = el('label', 'board-label', '名字');
    const input = el('input', 'board-input');
    input.name = 'name';
    input.maxLength = NAME_MAX * 2;
    input.setAttribute('autocomplete', 'nickname');
    input.enterKeyHint = 'send';
    input.required = true;
    input.value = savedName();
    input.placeholder = `最多 ${NAME_MAX} 字`;
    label.append(input);
    const err = el('p', 'board-error');
    err.setAttribute('role', 'alert');
    form.append(label, err);
    p.body.append(form);
    const skip = el('button', 'tour-skip', '不登錄');
    const send = el('button', 'card-btn', '登錄');
    send.type = 'submit';
    send.setAttribute('form', 'board-form');
    form.id = 'board-form';
    p.actions.append(skip, send);
    let busy = false;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (busy) return;
      const name = input.value.trim();
      if (!name) {
        err.textContent = '請輸入名字';
        return;
      }
      busy = true;
      send.disabled = true;
      err.textContent = '';
      submitScore(board.table, name, score, ending)
        .then(async (r) => {
          saveName(name);
          p.close();
          await showBoard(root, board, {
            list: r.top,
            highlight: r.id,
            note: r.rank ? `第 ${r.rank} 名` : '這次沒有進榜',
            button: '再玩一次',
          });
          resolve();
        })
        .catch((x: Error) => {
          busy = false;
          send.disabled = false;
          err.textContent = x.message.startsWith('HTTP') ? '連不上排行榜，稍後再試或略過。' : x.message;
        });
    });
    skip.addEventListener('click', () => {
      p.close();
      resolve();
    }, { once: true });
    setTimeout(() => input.focus({ preventScroll: true }), 300);
  });
}
