// 排行榜：前端與 Netlify Function 共用的資料格式與檢查規則。

export const API_PATH = '/api/scores';
/** 伺服器保留的名次數 */
export const KEEP = 100;
/** GET 回傳的名次數 */
export const SHOW = 20;
export const NAME_MAX = 12;
/** 單局分數上限：目前規則下一局打到結局約 10 萬分上下，留足空間但擋掉明顯的假分數 */
export const SCORE_MAX = 5_000_000;
/** 每個版面一張榜：版面 id → 可登錄的結局 */
export const BOARDS = {
  atsumori: ['rensho', 'flee', 'punish', 'hide'],
} as const satisfies Record<string, readonly string[]>;
export type BoardId = keyof typeof BOARDS;
export type EndingId = (typeof BOARDS)[BoardId][number];
/** 沒帶 table 的請求（舊版前端）算敦盛 */
export const DEFAULT_BOARD: BoardId = 'atsumori';

export function isBoard(t: unknown): t is BoardId {
  return typeof t === 'string' && Object.hasOwn(BOARDS, t);
}

/** Blobs 的 key：敦盛沿用最早的 `top`，其他版面 `top-<id>` */
export function boardKey(table: BoardId): string {
  return table === DEFAULT_BOARD ? 'top' : `top-${table}`;
}

export interface Entry {
  name: string;
  score: number;
  ending: EndingId;
  /** ISO 時間 */
  at: string;
  id: string;
}

export interface Submission {
  name: string;
  score: number;
  ending: string;
  table?: string;
}

/** 控制字元、零寬空白、方向控制字元（保留 ZWJ，組合 emoji 要用） */
const INVISIBLE = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b\\u200c\\u200e\\u200f\\u2028-\\u202e\\u2066-\\u2069]', 'g');

/** 名字：去掉控制字元與前後空白，壓縮連續空白，最多 NAME_MAX 個字（以字素計） */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.normalize('NFC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const chars = [...new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment);
  return chars.slice(0, NAME_MAX).join('');
}

export function validate(
  body: unknown,
): { ok: true; value: { name: string; score: number; ending: EndingId; table: BoardId } } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'bad body' };
  const b = body as Record<string, unknown>;
  const name = cleanName(b.name);
  if (!name) return { ok: false, error: 'bad name' };
  const score = b.score;
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > SCORE_MAX) return { ok: false, error: 'bad score' };
  const table = b.table ?? DEFAULT_BOARD;
  if (!isBoard(table)) return { ok: false, error: 'bad table' };
  if (typeof b.ending !== 'string' || !(BOARDS[table] as readonly string[]).includes(b.ending)) return { ok: false, error: 'bad ending' };
  return { ok: true, value: { name, score, ending: b.ending as EndingId, table } };
}

/** 依分數高到低、同分先到者在前 */
export function insertSorted(list: Entry[], e: Entry, keep = KEEP): { list: Entry[]; rank: number | null } {
  const out = [...list];
  let i = out.findIndex((x) => x.score < e.score);
  if (i < 0) i = out.length;
  out.splice(i, 0, e);
  const kept = out.slice(0, keep);
  return { list: kept, rank: i < keep ? i + 1 : null };
}
