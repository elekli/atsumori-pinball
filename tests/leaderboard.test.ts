import { describe, expect, it } from 'vitest';
import { handle, RATE_LIMIT, type BoardStore } from '../src/leaderboard/server';
import { cleanName, insertSorted, KEEP, validate, type Entry } from '../src/leaderboard/shared';

/** 記憶體 store：模擬 Netlify Blobs 的 etag 條件寫入 */
function memStore(): BoardStore & { data: Map<string, { v: string; etag: string }> } {
  const data = new Map<string, { v: string; etag: string }>();
  let n = 0;
  return {
    data,
    async get(key) {
      const r = data.get(key);
      return r ? JSON.parse(r.v) : null;
    },
    async getMetadata(key) {
      const r = data.get(key);
      return r ? { etag: r.etag } : null;
    },
    async setJSON(key, value, opts) {
      const cur = data.get(key);
      if (opts?.onlyIfNew && cur) return { modified: false };
      if (opts?.onlyIfMatch && cur?.etag !== opts.onlyIfMatch) return { modified: false };
      data.set(key, { v: JSON.stringify(value), etag: `e${++n}` });
      return { modified: true };
    },
  };
}

const post = (body: unknown) => new Request('https://x/api/scores', { method: 'POST', body: JSON.stringify(body) });
const get = () => new Request('https://x/api/scores');

describe('leaderboard rules', () => {
  it('cleans names', () => {
    expect(cleanName('  熊谷\u0000 直實  ')).toBe('熊谷 直實');
    expect(cleanName('一二三四五六七八九十壹貳參')).toBe('一二三四五六七八九十壹貳');
    expect(cleanName('   ')).toBeNull();
    expect(cleanName(42)).toBeNull();
    expect(cleanName('👨‍👩‍👧‍👦'.repeat(20))).toHaveLength('👨‍👩‍👧‍👦'.length * 12);
  });
  it('validates scores and endings', () => {
    expect(validate({ name: 'a', score: 100, ending: 'rensho' }).ok).toBe(true);
    expect(validate({ name: 'a', score: -1, ending: 'rensho' }).ok).toBe(false);
    expect(validate({ name: 'a', score: 1.5, ending: 'rensho' }).ok).toBe(false);
    expect(validate({ name: 'a', score: 1e12, ending: 'rensho' }).ok).toBe(false);
    expect(validate({ name: 'a', score: 100, ending: 'win' }).ok).toBe(false);
    // 每張檯面只收自己的結局
    expect(validate({ name: 'a', score: 100, ending: 'rensho', table: 'atsumori' }).ok).toBe(true);
    expect(validate({ name: 'a', score: 100, ending: 'rensho', table: 'nope' }).ok).toBe(false);
    expect(validate({ name: 'a', score: 100, ending: 'rensho', table: 'toString' }).ok).toBe(false);
  });
  it('keeps ties in arrival order and caps the list', () => {
    const e = (score: number, id: string): Entry => ({ name: id, score, ending: 'flee', at: '', id });
    let list: Entry[] = [];
    for (const [s, id] of [[10, 'a'], [30, 'b'], [10, 'c']] as const) list = insertSorted(list, e(s, id)).list;
    expect(list.map((x) => x.id)).toEqual(['b', 'a', 'c']);
    const full = Array.from({ length: KEEP }, (_, i) => e(1000 - i, `f${i}`));
    expect(insertSorted(full, e(0, 'low')).rank).toBeNull();
    expect(insertSorted(full, e(2000, 'top')).rank).toBe(1);
  });
});

describe('leaderboard handler', () => {
  it('keeps one board per table; requests without a table use the 敦盛 board (key top)', async () => {
    const store = memStore();
    const opts = { salt: 's', now: 1_000_000 };
    expect((await handle(post({ name: '熊谷', score: 5000, ending: 'rensho' }), store, '1', opts)).status).toBe(200);
    expect((await handle(post({ name: '敦盛', score: 7000, ending: 'flee', table: 'atsumori' }), store, '2', opts)).status).toBe(200);
    const top = async (q: string) => ((await (await handle(new Request(`https://x/api/scores${q}`), store, '3', opts)).json()).top as Entry[]).map((e) => e.name);
    expect(await top('')).toEqual(['敦盛', '熊谷']);
    expect(await top('?table=atsumori')).toEqual(['敦盛', '熊谷']);
    expect([...store.data.keys()].filter((k) => k.startsWith('top'))).toEqual(['top']);
    expect((await handle(new Request('https://x/api/scores?table=nope'), store, '3', opts)).status).toBe(400);
  });
  it('still records when the store gives no etag (netlify dev emulator)', async () => {
    const store = memStore();
    store.getMetadata = async () => null;
    for (const [name, score] of [['甲', 1], ['乙', 2]] as const) {
      expect((await handle(post({ name, score, ending: 'flee' }), store, name, { salt: 's' })).status).toBe(200);
    }
    const top = (await (await handle(get(), store, 'ip', { salt: 's' })).json()).top as Entry[];
    expect(top.map((x) => x.name)).toEqual(['乙', '甲']);
  });
  it('stores submissions and returns rank + top', async () => {
    const store = memStore();
    const opts = { salt: 's', now: 1_000_000 };
    let r = await handle(post({ name: '熊谷', score: 5000, ending: 'rensho' }), store, '1.1.1.1', opts);
    expect(r.status).toBe(200);
    expect((await r.json()).rank).toBe(1);
    r = await handle(post({ name: '梶原', score: 9000, ending: 'punish' }), store, '2.2.2.2', opts);
    expect((await r.json()).rank).toBe(1);
    const top = (await (await handle(get(), store, '3.3.3.3', opts)).json()).top as Entry[];
    expect(top.map((x) => x.name)).toEqual(['梶原', '熊谷']);
    // 原始紀錄另存一份；IP 只存雜湊
    const raw = [...store.data.keys()].filter((k) => k.startsWith('entries/'));
    expect(raw).toHaveLength(2);
    expect(JSON.stringify([...store.data.values()])).not.toContain('1.1.1.1');
  });
  it('rejects bad input', async () => {
    const store = memStore();
    expect((await handle(post({ name: '', score: 1, ending: 'flee' }), store, 'ip', { salt: 's' })).status).toBe(400);
    expect((await handle(new Request('https://x', { method: 'POST', body: '{' }), store, 'ip', { salt: 's' })).status).toBe(400);
    expect((await handle(new Request('https://x', { method: 'DELETE' }), store, 'ip', { salt: 's' })).status).toBe(405);
    expect((await handle(post({ name: 'x'.repeat(3000), score: 1, ending: 'flee' }), store, 'ip', { salt: 's' })).status).toBe(413);
  });
  it('rate-limits one source', async () => {
    const store = memStore();
    const send = (now: number) => handle(post({ name: 'a', score: 1, ending: 'flee' }), store, '9.9.9.9', { salt: 's', now });
    for (let i = 0; i < RATE_LIMIT; i++) expect((await send(1000 + i)).status).toBe(200);
    expect((await send(2000)).status).toBe(429);
    expect((await send(2000 + 11 * 60 * 1000)).status).toBe(200);
  });
  it('retries when another write lands first', async () => {
    const store = memStore();
    const real = store.setJSON.bind(store);
    let raced = false;
    store.setJSON = async (key, value, opts) => {
      if (key === 'top' && !raced) {
        raced = true;
        await real('top', [{ name: '他人', score: 7, ending: 'flee', at: '', id: 'z' }]);
      }
      return real(key, value, opts);
    };
    const r = await handle(post({ name: '我', score: 3, ending: 'hide' }), store, 'ip', { salt: 's' });
    const body = await r.json();
    expect(body.rank).toBe(2);
    expect(body.top.map((x: Entry) => x.name)).toEqual(['他人', '我']);
  });
});
