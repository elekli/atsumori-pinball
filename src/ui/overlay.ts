import type { NarrationCard } from '../engine/types';

const portraitUrl = (id: string) => `${import.meta.env.BASE_URL}portraits/${id}.webp`;

export function preloadPortraits(ids: string[]): void {
  for (const id of ids) {
    const img = new Image();
    img.src = portraitUrl(id);
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class Overlay {
  private hud = el('div', 'hud');
  private scoreEl = el('div', 'hud-score', '0');
  private ballsEl = el('div', 'hud-balls');
  private zoneEl = el('div', 'hud-zone');
  private toastEl = el('div', 'toast');
  private gauge = el('div', 'gauge');
  private gaugeFill = el('div', 'gauge-fill');
  private hint = el('div', 'hint');
  private tools = el('div', 'hud-tools');
  private tourBtn = el('button', 'hud-btn hud-tour', '導覽');
  private pauseBtn = el('button', 'hud-btn hud-pause', '暫停');
  private pausedBadge = el('div', 'paused-badge', '暫停中');
  private spotEl = el('div', 'spot');
  private spotTitle = el('div', 'spot-title');
  private spotText = el('p', 'spot-text');
  /** HUD 的「導覽」按鈕 */
  onTourButton: (() => void) | null = null;
  /** HUD 的「暫停／繼續」按鈕 */
  onPauseButton: (() => void) | null = null;
  private toastTimer = 0;
  private openCards = 0;
  get cardOpen(): boolean {
    return this.openCards > 0;
  }

  constructor(private root: HTMLElement) {
    this.hud.append(this.scoreEl, this.zoneEl, this.ballsEl);
    this.gauge.append(this.gaugeFill, el('span', 'gauge-label', '按住蓄力・放開發射'));
    this.hint.append(el('span', '', '左打把'), el('span', '', '右打把'));
    this.tourBtn.setAttribute('aria-label', '重看這一段的導覽');
    this.tourBtn.addEventListener('click', () => this.onTourButton?.());
    this.pauseBtn.addEventListener('click', () => this.onPauseButton?.());
    this.tools.append(this.pauseBtn, this.tourBtn);
    this.spotEl.setAttribute('role', 'status');
    this.spotEl.append(el('div', 'spot-kicker', '達成'), this.spotTitle, this.spotText);
    root.append(this.hud, this.toastEl, this.gauge, this.hint, this.tools, this.pausedBadge, this.spotEl);
  }

  /** 在 HUD 工具列加一顆按鈕（開發工具用）；顯示與否由呼叫端切 `show` */
  addTool(label: string, onClick: () => void): HTMLButtonElement {
    const b = el('button', 'hud-btn', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    this.tools.append(b);
    return b;
  }

  /** 每幀更新 HUD 按鈕：敘事卡／導覽開著時都收起來 */
  updateTools(opts: { tour: boolean; pause: boolean; paused: boolean }): void {
    this.tourBtn.classList.toggle('show', opts.tour && !opts.paused);
    this.pauseBtn.classList.toggle('show', opts.pause);
    const label = opts.paused ? '繼續' : '暫停';
    if (this.pauseBtn.textContent !== label) {
      this.pauseBtn.textContent = label;
      this.pauseBtn.setAttribute('aria-pressed', String(opts.paused));
    }
    this.pausedBadge.classList.toggle('show', opts.paused);
  }

  /** 達成目標的說明條（慢動作特寫期間）；null 收起 */
  spotlight(spot: { title: string; text: string } | null): void {
    if (spot) {
      // 先前的提示（例如連擊「●●○」）已過時
      this.toastEl.classList.remove('show');
      this.spotTitle.textContent = spot.title;
      this.spotText.textContent = spot.text;
    }
    this.spotEl.classList.toggle('show', !!spot);
  }

  /** 導覽的一步：畫面下方的說明條，不遮住鏡頭拉近的目標 */
  tourStep(step: { index: number; total: number; title: string; text: string; hint?: string }): Promise<'next' | 'skip'> {
    return new Promise((resolve) => {
      this.openCards++;
      const wrap = el('div', 'tour');
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-label', `導覽 ${step.index + 1}／${step.total}：${step.title}`);
      const head = el('div', 'tour-head');
      head.append(el('span', 'tour-count', `${step.index + 1}／${step.total}`), el('h3', 'tour-title', step.title));
      wrap.append(head, el('p', 'tour-text', step.text));
      if (step.hint) wrap.append(el('div', 'tour-hint', step.hint));
      const row = el('div', 'tour-row');
      const last = step.index === step.total - 1;
      const skip = el('button', 'tour-skip', '略過導覽');
      const next = el('button', 'card-btn tour-next', last ? '開始' : '下一步');
      if (!last) row.append(skip);
      row.append(next);
      wrap.append(row);
      this.root.append(wrap);
      requestAnimationFrame(() => wrap.classList.add('open'));
      let settled = false;
      const done = (r: 'next' | 'skip') => {
        // 淡出的 250ms 內兩顆按鈕都還點得到：只結算一次
        if (settled) return;
        settled = true;
        this.openCards--;
        wrap.classList.remove('open');
        setTimeout(() => wrap.remove(), 250);
        resolve(r);
      };
      next.addEventListener('click', () => done('next'), { once: true });
      skip.addEventListener('click', () => done('skip'), { once: true });
      setTimeout(() => next.focus({ preventScroll: true }), 200);
    });
  }

  update(score: number, balls: number, maxBalls: number, zoneName: string, plunger: boolean, charge: number): void {
    const s = score.toLocaleString('en-US');
    if (this.scoreEl.textContent !== s) this.scoreEl.textContent = s;
    const b = '●'.repeat(Math.max(balls, 0)) + '○'.repeat(Math.max(maxBalls - balls, 0));
    if (this.ballsEl.textContent !== b) this.ballsEl.textContent = b;
    if (this.zoneEl.textContent !== zoneName) this.zoneEl.textContent = zoneName;
    this.gauge.classList.toggle('show', plunger && !this.cardOpen);
    this.gaugeFill.style.transform = `scaleY(${charge})`;
  }

  showHint(on: boolean): void {
    this.hint.classList.toggle('show', on);
  }

  toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('show');
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2600);
  }

  /** 顯示敘事卡（含浮世繪立繪），按鈕按下後 resolve */
  card(card: NarrationCard, extra?: string): Promise<void> {
    return new Promise((resolve) => {
      this.openCards++;
      const wrap = el('div', `card${card.portrait ? ' has-portrait' : ''}`);
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-label', card.title);
      if (card.portrait) {
        const fig = el('figure', 'portrait');
        const img = el('img');
        img.src = portraitUrl(card.portrait);
        img.alt = card.title;
        img.decoding = 'async';
        fig.append(img);
        if (card.quote) fig.append(el('div', 'cartouche', card.quote));
        wrap.append(fig);
        // 立繪還沒生成（或載入失敗）就退回純文字卡，不留破圖框
        img.addEventListener('error', () => {
          fig.remove();
          wrap.classList.remove('has-portrait');
          if (card.quote) paper.prepend(el('div', 'quote-v', card.quote));
        });
      }
      const paper = el('div', 'paper');
      if (card.quote && !card.portrait) paper.append(el('div', 'quote-v', card.quote));
      const text = el('div', 'paper-text');
      text.append(el('h2', 'card-title', card.title));
      for (const p of card.body) text.append(el('p', '', p));
      if (extra) text.append(el('p', 'card-extra', extra));
      const btn = el('button', 'card-btn', card.button ?? '繼續');
      text.append(btn);
      paper.append(text);
      wrap.append(paper);
      this.root.append(wrap);
      requestAnimationFrame(() => wrap.classList.add('open'));
      const close = () => {
        this.openCards--;
        wrap.classList.remove('open');
        wrap.classList.add('closing');
        setTimeout(() => wrap.remove(), 350);
        resolve();
      };
      btn.addEventListener('click', close, { once: true });
      setTimeout(() => btn.focus({ preventScroll: true }), 400);
    });
  }
}
