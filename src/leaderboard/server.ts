import { boardKey, DEFAULT_BOARD, insertSorted, isBoard, SHOW, validate, type Entry } from './shared';

// Netlify Function 的邏輯（不依賴 Netlify 執行環境，測試用記憶體 store）。
// 儲存：每個版面一份排好的前 KEEP 名（`top`＝敦盛、`top-<版面>`）（用 etag 條件寫入避免同時送出互相覆蓋）、
// `entries/<id>` 每筆原始紀錄（之後要重建或稽核用）、`rl/<ip 雜湊>` 送出頻率。

export interface BoardStore {
  get(key: string, opts: { type: 'json'; consistency?: 'strong' | 'eventual' }): Promise<unknown>;
  getMetadata(key: string, opts?: { consistency?: 'strong' | 'eventual' }): Promise<{ etag?: string } | null>;
  setJSON(key: string, value: unknown, opts?: { onlyIfMatch?: string; onlyIfNew?: boolean }): Promise<{ modified: boolean }>;
}

/** 每個 IP 在 RATE_WINDOW 內最多送幾次 */
export const RATE_LIMIT = 6;
export const RATE_WINDOW = 10 * 60 * 1000;

/**
 * 先取 etag 再取內容：中間若有人寫入，內容比 etag 新，條件寫入會失敗而重試，不會蓋掉別人。
 * （不用 getWithMetadata 的 etag：netlify dev 內建的 Blobs 模擬器 GET 回的 etag 與條件寫入比對的算法不同；
 * 模擬器的 getMetadata 則不回 etag，見 handle() 的退路）
 */
export async function readTop(store: BoardStore, key = 'top'): Promise<{ list: Entry[]; etag?: string }> {
  const meta = await store.getMetadata(key, { consistency: 'strong' });
  const data = await store.get(key, { type: 'json', consistency: 'strong' });
  return { list: Array.isArray(data) ? (data as Entry[]) : [], etag: meta?.etag };
}

async function hashIp(ip: string, salt: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${ip}`));
  return [...new Uint8Array(buf).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function handle(req: Request, store: BoardStore, ip: string, opts: { salt: string; now?: number }): Promise<Response> {
  const now = opts.now ?? Date.now();
  if (req.method === 'GET') {
    const t = new URL(req.url).searchParams.get('table') ?? DEFAULT_BOARD;
    if (!isBoard(t)) return json(400, { error: 'bad table' });
    const { list } = await readTop(store, boardKey(t));
    return json(200, { top: list.slice(0, SHOW) });
  }
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (Number(req.headers.get('content-length') ?? 0) > 2000) return json(413, { error: 'too large' });
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 2000) return json(413, { error: 'too large' });
    body = JSON.parse(text);
  } catch {
    return json(400, { error: 'bad json' });
  }
  const v = validate(body);
  if (!v.ok) return json(400, { error: v.error });

  // 頻率限制（盡力而為：同一 IP 同時送出可能都過，影響不大）
  const rlKey = `rl/${await hashIp(ip, opts.salt)}`;
  const rl = await store.get(rlKey, { type: 'json' });
  const recent = (Array.isArray(rl) ? (rl as number[]) : []).filter((t) => now - t < RATE_WINDOW);
  if (recent.length >= RATE_LIMIT) return json(429, { error: 'rate' });
  await store.setJSON(rlKey, [...recent, now]);

  const { table, ...fields } = v.value;
  const key = boardKey(table);
  const entry: Entry = { ...fields, at: new Date(now).toISOString(), id: `${now.toString(36)}-${crypto.randomUUID().slice(0, 8)}` };
  await store.setJSON(`entries/${entry.id}`, { ...entry, table, ip: rlKey.slice(3) });

  for (let attempt = 0; attempt < 5; attempt++) {
    const { list, etag } = await readTop(store, key);
    const { list: next, rank } = insertSorted(list, entry);
    if (rank === null) return json(200, { rank: null, top: list.slice(0, SHOW), id: entry.id });
    // 已有榜單卻拿不到 etag（netlify dev 的模擬器）：只能直接寫，同時送出可能互蓋
    const cond = etag ? { onlyIfMatch: etag } : list.length ? undefined : { onlyIfNew: true };
    const w = await store.setJSON(key, next, cond);
    if (w.modified) return json(200, { rank, top: next.slice(0, SHOW), id: entry.id });
  }
  return json(503, { error: 'busy' });
}
