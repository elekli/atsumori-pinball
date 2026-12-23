import type { Game } from '../engine/game';
import type { ElementSpec, TraceEvent, V, ZoneDef } from '../engine/types';
import type { TableView } from '../render/scene';
import { BADGE_R, drawBadge, drawHover, drawNode, drawNote, drawTicks, drawTrail, type Mapping } from './draw';
import './feedback.css';
import { Recorder, trailLength } from './recorder';
import { badgeAt, findSpec, KEEP, kindName, membersOf, nodeData, nodeName, nodesIn, nodesOf, partsOf, TAGS, toMarkdown, type Note, type Report, type Scope, type Session } from './report';
import { dist, labelOf, pick, rv, simplify } from './shapes';

// 盤面標註（dev 限定）：暫停後把目前區塊轉成俯視圖，拖機關、畫線、留言，存成給模型看的回饋。

type Tool = 'move' | 'draw';

/** 移動不到這麼多像素算「點一下」 */
const TAP_PX = 6;
/** 上下工具列佔掉的高度 */
const BAR = { top: 56, bottom: 72 };
const SHOT_PPC = 10;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function button(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** 還沒寫任何東西的留言；選了節點也算空的，要說了什麼才留 */
const isBlank = (n: Note): boolean => n.kind === 'pin' && !n.text.trim() && !n.tags.length;

function iconButton(label: string, path: string, onClick: () => void): HTMLButtonElement {
  const b = button('fb-btn fb-icon', '', onClick);
  b.setAttribute('aria-label', label);
  b.title = label;
  b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  return b;
}

type Gesture =
  | { kind: 'pending'; id: number; start: V; at: V; spec: ElementSpec | null }
  | { kind: 'note'; id: number; note: Note }
  | { kind: 'pan'; id: number; last: V }
  | { kind: 'pinch'; mid: V; gap: number }
  | null;

export class Feedback {
  isOpen = false;
  private rec: Recorder;
  private zone!: ZoneDef;
  /** 最後一個是這次；前面的是草稿裡舊標註當時的 */
  private sessions: Session[] = [];
  private notes: Note[] = [];
  private overall = '';
  private tool: Tool = 'move';
  private showTrail = true;
  private active: Note | null = null;
  private hover: ElementSpec | null = null;
  /** 滑鼠指著的球路節點 */
  private hoverNode = -1;
  /** 點到的地方節點和機關重疊：面板上可以改指另一個 */
  /** 剛點出來、還沒記進歷程的留言 */
  private fresh: Note | null = null;
  private overlap: { note: Note; node: number; at: V; target: string } | null = null;
  /** 每一步之後的全部標註（JSON）；step 是目前在哪一步 */
  private history: string[] = [];
  private step = 0;
  private gesture: Gesture = null;
  private pointers = new Map<number, V>();
  /** 畫面中心（區塊座標）與每公分像素 */
  private cam = { c: [0, 0] as V, scale: 4 };
  /** 為了不被面板蓋住而推走之前的鏡頭位置，關面板時還原 */
  private pushedFrom: V | null = null;

  private ui = el('div', 'fb');
  private canvas = el('canvas', 'fb-canvas');
  private title = el('div', 'fb-title');
  private hint = el('div', 'fb-hint');
  private bar = el('div', 'fb-bar');
  private sheet = el('div', 'fb-sheet');
  private sendBtn = button('fb-btn fb-send', '送出', () => this.showSend());
  private toolBtns: Record<Tool, HTMLButtonElement> = {
    move: button('fb-btn', '拖動', () => this.setTool('move')),
    draw: button('fb-btn', '畫線', () => this.setTool('draw')),
  };
  private undoBtn = iconButton('復原', 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', () => this.travel(-1));
  private redoBtn = iconButton('重做', 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', () => this.travel(1));
  private trailBtn = button('fb-btn', '球路', () => {
    this.showTrail = !this.showTrail;
    this.refresh();
  });

  constructor(
    private root: HTMLElement,
    private game: Game,
    private view: TableView,
  ) {
    this.rec = new Recorder(game);
    const top = el('div', 'fb-top');
    const steps = el('div', 'fb-steps');
    steps.append(this.undoBtn, this.redoBtn);
    top.append(button('fb-btn', '返回', () => this.close()), this.title, steps, button('fb-btn', '全區', () => this.fit()));
    this.bar.append(this.toolBtns.move, this.toolBtns.draw, this.trailBtn, this.sendBtn);
    this.sheet.setAttribute('role', 'dialog');
    this.ui.append(this.canvas, top, this.hint, this.bar, this.sheet);
    this.bindPointer();
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        // 別讓遊戲的 Esc（繼續）也收到
        e.stopImmediatePropagation();
        if (this.ui.inert) return;
        if (this.sheetOpen) this.closeSheet();
        else this.close();
        return;
      }
      const key = e.key.toLowerCase();
      if (!(e.metaKey || e.ctrlKey) || (key !== 'z' && key !== 'y') || this.ui.inert) return;
      // 正在打字就讓輸入框自己復原；還沒打字時（面板一開就在輸入框裡）復原的是標註
      const t = e.target;
      if (t instanceof HTMLTextAreaElement && t.value !== t.defaultValue) return;
      e.preventDefault();
      this.travel(key === 'y' || e.shiftKey ? 1 : -1);
    });
    window.addEventListener('resize', () => {
      if (!this.isOpen) return;
      // 開著面板時多半是手機鍵盤改了視窗高度：不要動到鏡頭
      if (this.sheetOpen) this.refresh();
      else this.fit();
    });
    // 手機鍵盤彈出時把面板頂上去
    const vv = window.visualViewport;
    const lift = () => this.ui.style.setProperty('--kb', `${vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0}px`);
    vv?.addEventListener('resize', lift);
    vv?.addEventListener('scroll', lift);
  }

  // ---------- 遊戲那邊呼叫的 ----------
  trace(ev: TraceEvent): void {
    this.rec.event(ev);
  }

  sample(dt: number): void {
    if (!this.isOpen) this.rec.sample(dt);
  }

  open(): void {
    this.isOpen = true;
    this.zone = this.game.zone;
    this.notes = [];
    this.overall = '';
    this.active = null;
    this.sessions = [];
    this.loadDraft();
    this.startSession();
    this.resetHistory();
    this.hover = this.fresh = this.overlap = null;
    this.hoverNode = -1;
    document.body.classList.add('annotating');
    this.root.append(this.ui);
    this.title.textContent = this.zone.name;
    this.closeSheet();
    this.fit();
  }

  private get trail(): Session['trail'] {
    return this.sessions[this.sessions.length - 1].trail;
  }

  private startSession(): void {
    // 只留還有標註的舊紀錄
    const used = this.sessions.filter((_, k) => this.notes.some((n) => n.session === k));
    for (const n of this.notes) n.session = used.indexOf(this.sessions[n.session]);
    this.sessions = used;
    const trail = this.rec.snapshot();
    // 頁面剛重新載入、還沒打出像樣的球路：接著上次的標
    if (used.length && trailLength(trail) < 30) return;
    const s: Session = { version: '未知', trail };
    this.sessions.push(s);
    // 送出時檔案可能已經被改過，版本要現在記
    void fetch('/__feedback')
      .then((r) => r.json())
      .then((b: { version?: string }) => {
        s.version = b.version ?? s.version;
        this.saveDraft();
      })
      .catch(() => {});
  }

  /** 回到遊戲（仍在暫停，按「繼續」才開始）；沒送出的標註留著，下次打開還在 */
  private close(): void {
    this.closeSheet();
    this.isOpen = false;
    this.pointers.clear();
    this.gesture = null;
    this.view.topDown = null;
    this.ui.remove();
    document.body.classList.remove('annotating');
  }

  // ---------- 草稿：模型改檔會讓頁面重新載入，標到一半的不能不見 ----------
  private get draftKey(): string {
    return `pinball:feedback:${this.game.table.id}:${this.zone.id}`;
  }

  private saveDraft(): void {
    try {
      if (this.notes.length || this.overall) sessionStorage.setItem(this.draftKey, JSON.stringify({ notes: this.notes, overall: this.overall, sessions: this.sessions }));
      else sessionStorage.removeItem(this.draftKey);
    } catch {
      /* 私密模式等：沒有草稿而已 */
    }
  }

  private loadDraft(): void {
    try {
      const d = JSON.parse(sessionStorage.getItem(this.draftKey) ?? 'null') as { notes: Note[]; overall: string; sessions: Session[] } | null;
      if (!d?.sessions) return;
      this.notes = d.notes.filter((n) => !isBlank(n));
      this.overall = d.overall;
      this.sessions = d.sessions;
    } catch {
      /* 壞掉的草稿就當沒有 */
    }
  }

  // ---------- 復原／重做 ----------
  private resetHistory(): void {
    this.history = [JSON.stringify(this.notes)];
    this.step = 0;
  }

  private current(): string {
    return JSON.stringify(this.notes.filter((n) => !isBlank(n)));
  }

  /** 做完一步：和上一步不同才記（空的留言不算） */
  private commit(): void {
    const now = this.current();
    if (this.fresh && !isBlank(this.fresh)) this.fresh = null;
    if (now !== this.history[this.step]) {
      this.history = [...this.history.slice(0, this.step + 1), now];
      this.step++;
    }
    this.saveDraft();
    this.refresh();
  }

  private get freshBlank(): boolean {
    return !!this.active && this.active === this.fresh && isBlank(this.active);
  }

  private travel(d: 1 | -1): void {
    // 拖到一半不動
    if (this.pointers.size) return;
    // 剛點出來、還沒寫的留言：復原就是收掉它
    if (d < 0 && this.freshBlank) {
      this.closeSheet();
      return;
    }
    const open = this.active ? this.notes.indexOf(this.active) : -1;
    this.commit();
    const to = this.step + d;
    if (to < 0 || to >= this.history.length) return;
    const count = this.notes.length;
    const over = this.overlap ? this.notes.indexOf(this.overlap.note) : -1;
    this.active = null;
    this.closeSheet();
    this.step = to;
    this.notes = JSON.parse(this.history[to]) as Note[];
    if (this.overlap && this.notes.length === count && over >= 0) this.overlap.note = this.notes[over];
    this.saveDraft();
    // 改的是同一則（範圍、標籤、文字）就把面板開著，看得到變回什麼
    if (open >= 0 && this.notes.length === count) this.showNote(this.notes[open]);
    else this.refresh();
  }

  // ---------- 座標 ----------
  private fit(): void {
    this.pushedFrom = null;
    const [x0, y0, x1, y1] = this.zone.bounds;
    const [W, H] = [window.innerWidth, window.innerHeight];
    const usable = H - BAR.top - BAR.bottom;
    const scale = Math.min((W - 16) / (x1 - x0), usable / (y1 - y0));
    // 可用範圍的中心不在畫面正中（上下工具列高度不同）
    const off = (BAR.top + usable / 2 - H / 2) / scale;
    this.cam = { c: [(x0 + x1) / 2, (y0 + y1) / 2 + off], scale };
    this.refresh();
  }

  private get map(): Mapping {
    const { c, scale } = this.cam;
    return { scale, to: (p) => [window.innerWidth / 2 + (p[0] - c[0]) * scale, window.innerHeight / 2 - (p[1] - c[1]) * scale] };
  }

  private toBoard(s: V): V {
    const { c, scale } = this.cam;
    return [c[0] + (s[0] - window.innerWidth / 2) / scale, c[1] - (s[1] - window.innerHeight / 2) / scale];
  }

  /** 以畫面上的 at 為定點縮放，並平移 by 像素 */
  private zoomPan(at: V, k: number, by: V = [0, 0]): void {
    // 自己移動過鏡頭就不再還原
    this.pushedFrom = null;
    const p = this.toBoard(at);
    const scale = Math.min(40, Math.max(2.5, this.cam.scale * k));
    this.cam.scale = scale;
    const q = this.toBoard([at[0] + by[0], at[1] + by[1]]);
    const [x0, y0, x1, y1] = this.zone.bounds;
    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    this.cam.c = [clamp(this.cam.c[0] + p[0] - q[0], x0, x1), clamp(this.cam.c[1] + p[1] - q[1], y0, y1)];
    this.refresh();
  }

  // ---------- 手勢 ----------
  private bindPointer(): void {
    const c = this.canvas;
    const pos = (e: PointerEvent | WheelEvent): V => [e.clientX, e.clientY];
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.button !== 0) return;
      // 正在選節點又點到節點：面板先留著，放開才知道是加選還是要拖動、縮放
      const more = !this.pointers.size && this.picking && this.nodeAt(pos(e), e.pointerType) >= 0;
      // 換一則之前先收起上一則（失焦也收起手機鍵盤）
      // 盤面先不還原：手指要對到眼前看到的位置
      if (this.sheetOpen && !more) this.closeSheet(false);
      c.setPointerCapture(e.pointerId);
      const s = pos(e);
      this.pointers.set(e.pointerId, s);
      if (this.pointers.size === 2) {
        // 第二根手指下來：取消畫到一半的，改成縮放
        if (this.gesture?.kind === 'note') this.drop(this.gesture.note);
        const [a, b] = [...this.pointers.values()];
        this.gesture = { kind: 'pinch', mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], gap: Math.max(10, dist(a, b)) };
      } else if (this.pointers.size === 1) {
        const at = this.toBoard(s);
        const spec = pick(this.zone.elements, at, (e.pointerType === 'mouse' ? 6 : 14) / this.cam.scale);
        this.gesture = { kind: 'pending', id: e.pointerId, start: s, at, spec };
        this.hover = this.tool === 'move' ? spec : null;
      }
      this.refresh();
    });
    c.addEventListener('pointermove', (e) => {
      const s = pos(e);
      const g = this.gesture;
      if (!this.pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse') {
          this.hoverNode = this.nodeAt(s, e.pointerType);
          this.hover = this.hoverNode >= 0 ? null : pick(this.zone.elements, this.toBoard(s), 6 / this.cam.scale);
          this.refresh();
        }
        return;
      }
      this.pointers.set(e.pointerId, s);
      if (g?.kind === 'pinch') {
        // 放開一指後，剩下那指不再動作
        if (this.pointers.size < 2) return;
        const [a, b] = [...this.pointers.values()];
        const mid: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const gap = Math.max(10, dist(a, b));
        this.zoomPan(g.mid, gap / g.gap, [mid[0] - g.mid[0], mid[1] - g.mid[1]]);
        g.mid = mid;
        g.gap = gap;
        return;
      }
      if (!g || g.id !== e.pointerId) return;
      if (g.kind === 'pending' && dist(s, g.start) > TAP_PX) this.gesture = this.beginDrag(g);
      const now = this.gesture;
      if (now?.kind === 'pan') {
        this.zoomPan(now.last, 1, [s[0] - now.last[0], s[1] - now.last[1]]);
        now.last = s;
      } else if (now?.kind === 'note') {
        const p = this.toBoard(s);
        const n = now.note;
        if (n.kind === 'draw') n.path.push(p);
        else if (n.kind === 'move') n.delta = [p[0] - n.grab[0], p[1] - n.grab[1]];
        this.refresh();
      }
    });
    const end = (e: PointerEvent, cancelled: boolean) => {
      if (!this.pointers.delete(e.pointerId)) return;
      const g = this.gesture;
      if (g?.kind === 'pinch') {
        // 兩指都離開才算結束，免得剩下的那根手指畫出線
        if (!this.pointers.size) this.gesture = null;
        return;
      }
      if (!g || g.id !== e.pointerId) return;
      this.gesture = null;
      if (e.pointerType !== 'mouse') this.hover = null;
      if (cancelled) {
        if (g.kind === 'note') this.drop(g.note);
      } else if (g.kind === 'pending') this.tap(g.start, g.at, g.spec, this.nodeAt(g.start, e.pointerType));
      else if (g.kind === 'note') this.finish(g.note);
      this.refresh();
    };
    c.addEventListener('pointerup', (e) => end(e, false));
    c.addEventListener('pointercancel', (e) => end(e, true));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        // 觸控板捏合與 Ctrl＋滾輪是縮放，其他是平移
        if (e.ctrlKey || e.metaKey) this.zoomPan(pos(e), Math.exp(-e.deltaY * 0.01));
        else this.zoomPan(pos(e), 1, [-e.deltaX, -e.deltaY]);
      },
      { passive: false },
    );
  }

  private beginDrag(g: Extract<Gesture, { kind: 'pending' }>): Gesture {
    if (this.sheetOpen) this.closeSheet(false);
    if (this.tool === 'move' && !g.spec) return { kind: 'pan', id: g.id, last: g.start };
    const base = { text: '', tags: [], session: this.sessions.length - 1 };
    const s = g.spec;
    const note: Note =
      this.tool === 'draw' || !s
        ? { ...base, kind: 'draw', path: [g.at], closed: false }
        : { ...base, kind: 'move', target: labelOf(s), grab: g.at, delta: [0, 0], scope: s.kind === 'ramp' ? 'bend' : s.group ? 'group' : 'one' };
    this.notes.push(note);
    this.active = note;
    this.hover = null;
    this.hoverNode = -1;
    return { kind: 'note', id: g.id, note };
  }

  private finish(n: Note): void {
    if (n.kind === 'draw') {
      let len = 0;
      for (let i = 1; i < n.path.length; i++) len += dist(n.path[i], n.path[i - 1]);
      n.closed = len > 8 && dist(n.path[0], n.path[n.path.length - 1]) < len * 0.2;
      n.path = simplify(n.path, 0.15).map(rv);
      if (n.closed && this.showTrail) n.nodes = nodesIn(n.path, this.trail);
    } else if (n.kind === 'move') {
      n.grab = rv(n.grab);
      n.delta = rv(n.delta);
    }
    this.commit();
    this.showNote(n);
  }

  /** 畫面上 s 附近最近的球路節點，沒有是 -1 */
  private nodeAt(s: V, pointerType: string): number {
    if (!this.showTrail) return -1;
    let best = pointerType === 'mouse' ? 8 : 16;
    let k = -1;
    this.trail.events.forEach((e, i) => {
      const d = dist(this.map.to(e.at), s);
      if (d <= best) {
        best = d;
        k = i;
      }
    });
    return k;
  }

  /** 正在選節點的留言（只能選同一次標註的球路） */
  private get picking(): Extract<Note, { kind: 'pin' }> | null {
    const n = this.active;
    return n?.kind === 'pin' && n.nodes && n.session === this.sessions.length - 1 ? n : null;
  }

  /** 節點留言開著時，再點別的節點就加進來，點選過的就拿掉（至少留一個） */
  private toggleNode(n: Extract<Note, { kind: 'pin' }>, i: number): void {
    const old = n.nodes ?? [];
    const next = old.includes(i) ? old.filter((x) => x !== i) : [...old, i].sort((a, b) => a - b);
    if (!next.length) return;
    n.nodes = next;
    n.at = this.trail.events[next[0]].at;
    this.commit();
    this.showNote(n);
  }

  private tap(s: V, at: V, spec: ElementSpec | null, node: number): void {
    if (this.picking && node >= 0) {
      this.toggleNode(this.picking, node);
      return;
    }
    // 後畫的編號蓋在上面，先比對
    const old = [...this.notes].reverse().find((n) => dist(this.map.to(badgeAt(n)), s) <= BADGE_R + 8);
    if (old) {
      this.showNote(old);
      return;
    }
    const base = { kind: 'pin' as const, text: '', tags: [], session: this.sessions.length - 1 };
    const n: Note = node >= 0 ? { ...base, at: this.trail.events[node].at, nodes: [node] } : { ...base, at: rv(at), ...(spec ? { target: labelOf(spec) } : {}) };
    this.notes.push(n);
    this.fresh = n;
    // 節點是碰到某個機關時記的（球心在機關外緣），想說的可能是那個機關
    const id = node >= 0 ? this.trail.events[node].id : undefined;
    const part = spec ?? (id ? findSpec(this.zone.elements, id) : undefined);
    this.overlap = node >= 0 && part ? { note: n, node, at: rv(at), target: labelOf(part) } : null;
    this.showNote(n);
  }

  private drop(n: Note): void {
    this.notes = this.notes.filter((x) => x !== n);
    if (this.active === n) this.active = null;
    this.saveDraft();
    this.refresh();
  }

  private setTool(t: Tool): void {
    this.tool = t;
    this.refresh();
  }

  // ---------- 面板 ----------
  private get sheetOpen(): boolean {
    return this.sheet.classList.contains('show');
  }

  private openSheet(label: string, ...parts: HTMLElement[]): void {
    this.sheet.setAttribute('aria-label', label);
    this.sheet.replaceChildren(...parts);
    this.sheet.classList.add('show');
    this.bar.classList.add('hide');
    this.refresh();
  }

  private closeSheet(restore = true): void {
    const n = this.active;
    this.active = null;
    if (restore) {
      if (this.pushedFrom) this.cam.c = this.pushedFrom;
      this.pushedFrom = null;
    }
    this.sheet.classList.remove('show');
    // 拿掉內容，輸入框才會失焦、收起手機鍵盤
    this.sheet.replaceChildren();
    this.bar.classList.remove('hide');
    // 空的留言沒有意義；拖動與筆畫本身就是內容
    if (n && isBlank(n)) this.drop(n);
    this.commit();
  }

  private textarea(value: string, placeholder: string, label: string, onInput: (v: string) => void): HTMLTextAreaElement {
    const t = el('textarea', 'fb-text');
    t.defaultValue = value;
    t.placeholder = placeholder;
    t.rows = 3;
    t.setAttribute('aria-label', label);
    t.addEventListener('input', () => {
      onInput(t.value);
      this.saveDraft();
      this.refresh();
    });
    t.addEventListener('change', () => this.commit());
    return t;
  }

  private showNote(n: Note): void {
    this.active = n;
    const spec = n.kind !== 'draw' && n.target ? findSpec(this.zone.elements, n.target) : undefined;
    const no = this.notes.indexOf(n) + 1;
    const trail = this.sessions[n.session].trail;
    const nodes = nodesOf(n);
    const what = n.kind === 'draw' ? kindName(n) : n.kind === 'pin' && nodes.length ? '球路節點' : `${n.kind === 'move' ? '拖動 ' : ''}${n.target ?? '這個位置'}`;
    const head = el('div', 'fb-head');
    head.append(
      el('h2', 'fb-h', `${no}. ${what}`),
      button('fb-link', '刪除', () => {
        this.drop(n);
        this.closeSheet();
      }),
    );
    const parts: HTMLElement[] = [head];
    if (nodes.length) {
      const names = nodes.map((i) => nodeName(trail.events[i])).join('、');
      parts.push(el('p', 'fb-nodes', n.kind === 'draw' ? `圈到 ${nodes.length} 個球路節點：${names}` : `${names}。再點其他節點可以一起選，再點一次取消。`));
    }
    const o = this.overlap;
    if (n.kind === 'pin' && o?.note === n) {
      parts.push(
        this.chips('指的是', [['node', '球路節點'], ['part', `機關 ${o.target}`]], (v) => (v === 'node') === !!n.nodes, (v) => {
          if ((v === 'node') === !!n.nodes) return;
          if (v === 'node') {
            delete n.target;
            Object.assign(n, { nodes: [o.node], at: this.trail.events[o.node].at });
          } else {
            delete n.nodes;
            Object.assign(n, { target: o.target, at: o.at });
          }
          this.showNote(n);
        }),
      );
    }
    if (n.kind === 'move' && spec) {
      const members = membersOf(this.zone.elements, spec).length;
      const scopes: [Scope, string][] = [];
      if (spec.kind === 'ramp') scopes.push(['bend', '拉彎']);
      scopes.push(['one', '只搬這個']);
      if (members > 1) scopes.push(['group', `整組搬（${members} 件）`]);
      if (scopes.length > 1) parts.push(this.chips('拖動範圍', scopes, (v) => n.scope === v, (v) => (n.scope = v)));
    }
    parts.push(
      this.chips(
        '標籤',
        TAGS.map((t): [string, string] => [t, t]),
        (t) => n.tags.includes(t),
        (t) => (n.tags = n.tags.includes(t) ? n.tags.filter((x) => x !== t) : [...n.tags, t]),
      ),
    );
    const text = this.textarea(n.text, '想說什麼？（可留空）', '說明', (v) => (n.text = v));
    text.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) this.closeSheet();
    });
    const row = el('div', 'fb-row');
    row.append(button('fb-btn fb-send', '完成', () => this.closeSheet()));
    parts.push(text, row);
    this.openSheet(`第 ${no} 則標註`, ...parts);
    this.reveal(n);
    // 滑鼠操作直接打字；觸控不自動跳鍵盤，先讓人看到畫面
    if (window.matchMedia('(pointer: fine)').matches) text.focus();
  }

  private chips<T extends string>(label: string, items: [T, string][], on: (v: T) => boolean, toggle: (v: T) => void): HTMLElement {
    const box = el('div', 'fb-chips');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    const btns = items.map(([v, name]) => {
      const b = button(`fb-chip${v === KEEP ? ' keep' : ''}`, name, () => {
        toggle(v);
        sync();
        this.commit();
      });
      return [v, b] as const;
    });
    const sync = () => btns.forEach(([v, b]) => b.setAttribute('aria-pressed', String(on(v))));
    sync();
    box.append(...btns.map(([, b]) => b));
    return box;
  }

  /** 標註的位置被面板蓋住就把盤面往上推 */
  private reveal(n: Note): void {
    const box = this.sheet.getBoundingClientRect();
    const [x, y] = this.map.to(badgeAt(n));
    if (x < box.left - 20 || x > box.right + 20 || y < box.top - 30) return;
    this.pushedFrom ??= this.cam.c;
    this.cam.c = [this.cam.c[0], this.cam.c[1] - (y - box.top + 60) / this.cam.scale];
    this.refresh();
  }

  // ---------- 送出 ----------
  private showSend(): void {
    this.active = null;
    const n = this.notes.length;
    const send = button('fb-btn fb-send', '送出', () => void submit());
    const err = el('p', 'fb-err');
    err.setAttribute('role', 'alert');
    const sync = () => (send.disabled = !this.notes.length && !this.overall.trim());
    const text = this.textarea(this.overall, '整體想說的（可留空）', '整體說明', (v) => {
      this.overall = v;
      sync();
    });
    const submit = async () => {
      // 送出途中鎖住整個畫面：這時加的標註不會被送到
      this.ui.inert = true;
      send.disabled = true;
      send.textContent = '送出中…';
      err.textContent = '';
      try {
        const dir = await this.post();
        this.notes = [];
        this.overall = '';
        this.resetHistory();
        this.saveDraft();
        this.showSent(dir);
      } catch (e) {
        err.textContent = `沒有存成功，標註還在：${e instanceof Error ? e.message : String(e)}`;
        send.textContent = '再試一次';
        sync();
      } finally {
        this.ui.inert = false;
      }
    };
    sync();
    const row = el('div', 'fb-row');
    row.append(button('fb-link', '再改一下', () => this.closeSheet()), send);
    this.openSheet('送出回饋', el('h2', 'fb-h', n ? `送出 ${n} 則標註` : '只送整體說明'), text, err, row);
  }

  private showSent(dir: string): void {
    const cmd = `處理盤面回饋 ${dir}/feedback.md`;
    const path = el('p', 'fb-path', cmd);
    const copy = button('fb-btn', '複製', () => {
      navigator.clipboard.writeText(cmd).then(
        () => (copy.textContent = '已複製'),
        () => (copy.textContent = '請長按選取'),
      );
    });
    const row = el('div', 'fb-row');
    row.append(copy, button('fb-btn fb-send', '回到遊戲', () => this.close()));
    this.openSheet('已存檔', el('h2', 'fb-h', '已存檔，把這句貼給模型'), path, row);
  }

  private async post(): Promise<string> {
    const report: Report = {
      table: this.game.table.id,
      zone: this.zone.id,
      zoneName: this.zone.name,
      overall: this.overall,
      notes: this.notes,
      sessions: this.sessions,
    };
    const notes = this.notes.map((n) => ({ ...n, parts: partsOf(this.zone.elements, n), nodes: nodeData(n, this.sessions[n.session].trail) }));
    const res = await fetch('/__feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ report: { ...report, notes }, markdown: toMarkdown(report, this.zone), image: this.shot() }),
    });
    const body = (await res.json().catch(() => ({}))) as { dir?: string; error?: string };
    if (!res.ok || !body.dir) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body.dir;
  }

  /** 整個區塊的俯視圖加上全部標註（和目前的縮放無關） */
  private shot(): string {
    const b = this.zone.bounds;
    const c = this.view.snapshot([...this.game.toWorld(this.zone, [b[0], b[1]]), ...this.game.toWorld(this.zone, [b[2], b[3]])], SHOT_PPC);
    const g = c.getContext('2d')!;
    const m: Mapping = { scale: SHOT_PPC, to: (p) => [(p[0] - b[0]) * SHOT_PPC, (b[3] - p[1]) * SHOT_PPC] };
    drawTicks(g, m, b);
    for (const s of this.sessions) drawTrail(g, m, s.trail);
    this.drawNotes(g, m);
    return c.toDataURL('image/png');
  }

  // ---------- 畫面 ----------
  private drawNotes(g: CanvasRenderingContext2D, m: Mapping): void {
    for (const n of this.notes) drawNote(g, m, this.zone.elements, n, this.sessions[n.session].trail);
    this.notes.forEach((n, i) => drawBadge(g, m, n, String(i + 1), n === this.active));
  }

  private refresh(): void {
    if (!this.isOpen) return;
    const [W, H] = [window.innerWidth, window.innerHeight];
    this.view.topDown = { center: this.game.toWorld(this.zone, this.cam.c), scale: this.cam.scale };
    const ratio = Math.min(window.devicePixelRatio, 2);
    if (this.canvas.width !== Math.round(W * ratio) || this.canvas.height !== Math.round(H * ratio)) {
      this.canvas.width = Math.round(W * ratio);
      this.canvas.height = Math.round(H * ratio);
    }
    const g = this.canvas.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, W, H);
    const m = this.map;
    if (this.showTrail) drawTrail(g, m, this.trail);
    if (this.hover) drawHover(g, m, this.hover);
    if (this.hoverNode >= 0) drawNode(g, m, this.trail, this.hoverNode, '#ffffff');
    this.drawNotes(g, m);

    for (const t of ['move', 'draw'] as const) this.toolBtns[t].setAttribute('aria-pressed', String(this.tool === t));
    this.trailBtn.setAttribute('aria-pressed', String(this.showTrail));
    this.trailBtn.disabled = !this.trail.points.length;
    this.sendBtn.textContent = this.notes.length ? `送出（${this.notes.length}）` : '送出';
    const dirty = this.current() !== this.history[this.step];
    this.undoBtn.disabled = this.step === 0 && !dirty && !this.freshBlank;
    this.redoBtn.disabled = dirty || this.step >= this.history.length - 1;
    this.hint.textContent = this.hoverNode >= 0 ? nodeName(this.trail.events[this.hoverNode]) : this.hover ? labelOf(this.hover) : this.tool === 'move' ? '拖機關＝搬動・拖斜坡＝拉彎・點機關或球路節點＝留言' : '畫線＝球路或形狀・畫圈＝圈選機關與節點・點一下＝留言';
    this.hint.classList.toggle('hide', this.sheetOpen);
  }
}
