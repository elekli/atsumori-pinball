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
  private toastTimer = 0;
  private openCards = 0;
  get cardOpen(): boolean {
    return this.openCards > 0;
  }

  constructor(private root: HTMLElement) {
    this.hud.append(this.scoreEl, this.zoneEl, this.ballsEl);
    this.gauge.append(this.gaugeFill, el('span', 'gauge-label', '按住蓄力・放開發射'));
    this.hint.append(el('span', '', '左打把'), el('span', '', '右打把'));
    root.append(this.hud, this.toastEl, this.gauge, this.hint);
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
