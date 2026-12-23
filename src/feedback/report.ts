import { inside } from '../engine/physics';
import type { ElementSpec, V, ZoneDef } from '../engine/types';
import { follow, type Trail, type TrailEvent } from './recorder';
import { anchorOf, bend, labelOf, moveShape, r1, rv, shapeOf, simplify, touched, type Shape } from './shapes';

// 標註的資料模型，以及轉成給模型看的 Markdown。

export const KEEP = '喜歡，別動';
export const TAGS = ['太難', '太簡單', '太空', '太擠', '卡球', '不順', KEEP] as const;

/** 拖動的範圍：斜坡拉彎／只搬這個／整組一起搬 */
export type Scope = 'bend' | 'one' | 'group';

interface NoteBase {
  /** 屬於哪一次標註（Report.sessions 的索引） */
  session: number;
  text: string;
  tags: string[];
}
export type Note = NoteBase &
  (
    | { kind: 'pin'; at: V; /** 指到的機關 */ target?: string; /** 選到的球路節點（該次標註 trail.events 的索引） */ nodes?: number[] }
    | { kind: 'draw'; path: V[]; closed: boolean; /** 圈到的球路節點（球路顯示時才算） */ nodes?: number[] }
    | { kind: 'move'; target: string; grab: V; delta: V; scope: Scope }
  );

/** 按一次「標註」：當時的程式版本與球路。中途回去再玩一段會有好幾次 */
export interface Session {
  version: string;
  trail: Trail;
}

export interface Report {
  table: string;
  zone: string;
  zoneName: string;
  overall: string;
  notes: Note[];
  sessions: Session[];
}

export const findSpec = (specs: ElementSpec[], label: string): ElementSpec | undefined => specs.find((s) => labelOf(s) === label);

export function membersOf(specs: ElementSpec[], s: ElementSpec): ElementSpec[] {
  const g = s.group;
  return g ? specs.filter((e) => e.group === g || e.group?.startsWith(`${g}>`)) : [s];
}

/** 拖動後的虛影 */
export function ghostOf(specs: ElementSpec[], n: Extract<Note, { kind: 'move' }>): Shape[] {
  const s = findSpec(specs, n.target);
  if (!s) return [];
  if (n.scope === 'bend' && s.kind === 'ramp') return [{ line: bend(s.path, n.grab, n.delta), closed: false, pad: s.width / 2 }];
  return (n.scope === 'group' ? membersOf(specs, s) : [s]).map((e) => moveShape(shapeOf(e), n.delta));
}

/** 標註編號的位置 */
export function badgeAt(n: Note): V {
  if (n.kind === 'pin') return n.at;
  if (n.kind === 'draw') return n.path[0];
  return [n.grab[0] + n.delta[0], n.grab[1] + n.delta[1]];
}

const EVENT_NAME: Record<string, string> = { serve: '出球', drain: '失球' };
/** 球路節點的稱呼（介面上用） */
export function nodeName(e: TrailEvent): string {
  const what = e.type === 'flip' ? `${e.id === 'left' ? '左' : '右'}打把` : e.type === 'release' ? `放開${e.id === 'left' ? '左' : '右'}打把` : (EVENT_NAME[e.type] ?? e.id ?? e.type);
  return `${what} ${e.t.toFixed(1)}s`;
}

/** 標註選到的節點 */
export const nodesOf = (n: Note): number[] => (n.kind === 'move' ? [] : (n.nodes ?? []));

/** 圈在裡面的節點 */
export const nodesIn = (ring: V[], trail: Trail): number[] => trail.events.flatMap((e, i) => (inside(ring, e.at) ? [i] : []));

/** 節點與它之後的球路（存進 JSON） */
export function nodeData(n: Note, trail: Trail): (TrailEvent & { hits: string[]; shot?: { angle: number; speed: number } })[] {
  return nodesOf(n).map((i) => {
    const { hits, shot } = follow(trail, i);
    return { ...trail.events[i], hits, ...(shot ? { shot } : {}) };
  });
}

function nodeLines(n: Note, trail: Trail): string[] {
  const list = nodeData(n, trail);
  if (!list.length) return [];
  return [
    `- 選到 ${list.length} 個球路節點（打出方向：0° = 右、90° = 正上方、180° = 左）：`,
    ...list.map((e) => {
      const shot = e.shot ? `，打出 ${e.shot.angle}°、${e.shot.speed} cm/s` : e.type === 'flip' ? '，沒打到球' : '';
      return `  - ${e.t.toFixed(1)}s ${e.type}${e.id ? ` \`${e.id}\`` : ''}，球在 ${pt(e.at)}${shot}${e.hits.length ? `，接著碰到 ${e.hits.map((h) => `\`${h}\``).join(' → ')}` : ''}`;
    }),
  ];
}

const pt = (p: V): string => `(${r1(p[0])}, ${r1(p[1])})`;
const pts = (path: V[]): string => `[${path.map((p) => `[${rv(p).join(', ')}]`).join(', ')}]`;

export function describe(s: ElementSpec): string {
  const extra = [s.kind, ...(s.layer ? [`在 ${s.layer} 層`] : []), ...(s.group ? [`屬於 ${s.group}`] : [])];
  return `\`${labelOf(s)}\`（${extra.join('，')}）`;
}

function place(specs: ElementSpec[], p: V): string {
  const decks = specs.filter((s) => s.kind === 'deck' && inside(s.outline, p)).map(labelOf);
  return `${pt(p)}${decks.length ? `，俯視時在高台 ${decks.join('、')} 的範圍內（可能指高台上，也可能指底下）` : ''}`;
}

/** 一則標註牽涉到的機關（存進 JSON） */
export function partsOf(specs: ElementSpec[], n: Note): { label: string; kind: string; layer: string; group?: string; at: V }[] {
  const s = n.kind !== 'draw' && n.target ? findSpec(specs, n.target) : undefined;
  const list = n.kind === 'draw' ? touched(specs, n.path, n.closed) : s ? (n.kind === 'move' && n.scope === 'group' ? membersOf(specs, s) : [s]) : [];
  return list.map((e) => ({ label: labelOf(e), kind: e.kind, layer: e.layer ?? 'ground', ...(e.group ? { group: e.group } : {}), at: rv(anchorOf(e)) }));
}

function noteLines(specs: ElementSpec[], n: Note): string[] {
  const names = (list: ElementSpec[]) => list.map(describe).join('、');
  if (n.kind === 'pin') {
    if (n.nodes?.length) return [];
    const s = n.target ? findSpec(specs, n.target) : undefined;
    return [s ? `- 指著：${describe(s)}，機關在 ${pt(anchorOf(s))}，點在 ${pt(n.at)}` : `- 指著：${place(specs, n.at)}`];
  }
  if (n.kind === 'draw') {
    const path = simplify(n.path, 0.4);
    const hit = touched(specs, n.path, n.closed);
    const out = n.closed
      ? [`- 圈選：${pts(path)}`]
      : [`- 畫線（有方向，從起點到終點）：從 ${place(specs, path[0])} 到 ${place(specs, path[path.length - 1])}`, `- 折線：${pts(path)}`];
    out.push(`- ${n.closed ? '圈到' : '依序經過'}：${hit.length ? names(hit) : '（空的檯面）'}`);
    return out;
  }
  const s = findSpec(specs, n.target);
  if (!s) return [`- 拖動 \`${n.target}\` 約 ${pt(n.delta)}`];
  const d = `Δ ${pt(n.delta)}`;
  if (n.scope === 'bend' && s.kind === 'ramp') {
    const to = simplify(bend(s.path, n.grab, n.delta), 0.5);
    return [
      `- 拉彎斜坡 ${describe(s)}：抓住 ${pt(n.grab)} 附近拉 ${d}`,
      `- 原本 path：${pts(s.path)}`,
      `- 大約變成：${pts(to)}（點數和原本不同，heights 要跟著對應）`,
    ];
  }
  if (n.scope === 'group') return [`- 整組搬動 ${d}：\`${s.group ?? labelOf(s)}\`（抓著 ${describe(s)}）`, `- 成員：${membersOf(specs, s).map((e) => `\`${labelOf(e)}\``).join('、')}`];
  const a = anchorOf(s);
  return [`- 只搬 ${describe(s)}：${pt(a)} → 約 ${pt([a[0] + n.delta[0], a[1] + n.delta[1]])}`];
}

const quote = (text: string): string => text.trim().split('\n').map((l) => `> ${l}`).join('\n');
export const kindName = (n: Note): string => (n.kind === 'pin' ? '留言' : n.kind === 'move' ? '拖動' : n.closed ? '圈選' : '畫線');

export function toMarkdown(r: Report, zone: ZoneDef): string {
  const specs = zone.elements;
  const out = [
    `# 盤面回饋：${r.table} ${r.zone}（${r.zoneName}）`,
    '',
    `- 標註時的版本：${[...new Set(r.sessions.map((s) => s.version))].join('、')}`,
    `- 機關座標：\`src/tables/${r.table}/geometry.ts\`，規則：\`src/tables/${r.table}/index.ts\``,
    '- `board.png`：俯視圖，編號對應下面各則；青色是標註（實線＝原位、虛線＝想移到的地方），綠色是「別動」，黃點是球路',
    '- `feedback.json`：完整筆畫與球路',
    '- 座標是區塊座標（cm，y 朝檯面上方）',
    '',
    '## 怎麼處理',
    '',
    '1. 筆畫與拖動表達的是**意思，不是精確座標**：抓方向與程度，自己決定確切數值與連帶修改（圍牆開口、進度燈、底圖、導覽）。',
    `2. 標了「${KEEP}」的機關與手感要保留。`,
    '3. 文字和圖有出入時以文字為準；看不懂就問，不要猜。',
    '4. 改完跑 `tests/reach.test.ts`、`tests/tour.test.ts`、`tests/balance.test.ts`。',
    '5. 依編號逐則回覆：已處理／部分處理／做不到（原因）。',
    '',
  ];
  if (r.overall.trim()) out.push('## 整體', '', quote(r.overall), '');
  if (r.notes.length) out.push('## 標註', '');
  r.notes.forEach((n, i) => {
    out.push(`### ${i + 1}. ${kindName(n)}${n.tags.length ? `　${n.tags.map((t) => `【${t}】`).join('')}` : ''}`, '');
    if (n.text.trim()) out.push(quote(n.text), '');
    out.push(...noteLines(specs, n), ...nodeLines(n, r.sessions[n.session].trail), '');
  });
  r.sessions.forEach(({ version, trail }, k) => {
    if (!trail.points.length) return;
    const nos = r.notes.flatMap((n, i) => (n.session === k ? [i + 1] : []));
    out.push(r.sessions.length > 1 ? `## 標註前的球路（第 ${nos.join('、') || '－'} 則，版本 ${version}）` : '## 標註前的球路', '');
    out.push(`最近約 ${Math.ceil(-trail.points[0].t)} 秒，時間以按下標註為 0；球停著的時間不算。flip／release 是按下／放開打把。`, '');
    for (const e of trail.events) out.push(`- ${e.t.toFixed(1)}s　${e.type}${e.id ? ` \`${e.id}\`` : ''}　球在 ${pt(e.at)}，${Math.round(e.speed)} cm/s，${e.layer} 層`);
    const last = trail.points[trail.points.length - 1];
    out.push(`- 按下標註時球在 ${pt(last.at)}，${Math.round(last.speed)} cm/s，${last.layer} 層`, '');
  });
  return out.join('\n');
}
