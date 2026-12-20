import { beforeAll, describe, expect, it } from 'vitest';
import { Game, SLOWMO, SPOT_TIME } from '../src/engine/game';
import { initRapier } from '../src/engine/physics';
import { pushStreak } from '../src/engine/streak';
import { atsumoriTable } from '../src/tables/atsumori';

beforeAll(async () => { await initRapier(); });

function mk() {
  const log: string[] = [];
  const g = new Game(atsumoriTable, {
    narrate: async (c) => { log.push(`card:${c.title}`); },
    toast: (t) => log.push(`toast:${t}`),
    ending: (id) => log.push(`ending:${id}`),
    gameOver: (z) => log.push(`over:${z}`),
    spotlight: (s) => log.push(s ? `spot:${s.title}` : 'spot:end'),
    sound: (k) => log.push(`sound:${k}`),
  });
  return { g, log };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
async function run(g: Game, s: number) { for (let i = 0; i < s * 60; i++) { g.update(1 / 60 / (g.table.timeScale ?? 1)); if (i % 10 === 0) await flush(); } }

describe('streak', () => {
  it('counts only consecutive hits on the same target', () => {
    let s = { side: null as string | null, count: 0 };
    for (const id of ['spare', 'spare', 'slay', 'slay', 'slay']) s = pushStreak(s, id);
    expect(s).toEqual({ side: 'slay', count: 3 });
  });
});

describe('game flow', () => {
  it('A saucer is unlit until the bank is down, then rails to B', async () => {
    const { g, log } = mk();
    await g.enterZone('A');
    const oki = g.physics.layerOf('A', 'oki');
    g.physics.release([-13, 110.5], [0, -5], oki);
    await run(g, 1.5);
    expect(log).toContain('toast:還沒喊住他');
    expect(g.zone.id).toBe('A');
    g.flags.called = true;
    g.physics.release([-13, 110.5], [0, -5], oki);
    await run(g, 0.3);
    // 先是慢動作特寫，說明為什麼達成，之後才出敘事卡
    expect(log).toContain('spot:追上了');
    expect(log).not.toContain('card:組討');
    expect(g.spot).not.toBeNull();
    await run(g, SPOT_TIME / SLOWMO);
    expect(log.indexOf('spot:end')).toBeGreaterThan(log.indexOf('spot:追上了'));
    expect(log).toContain('card:組討');
    expect(g.mode).toBe('rail');
    await run(g, 6);
    expect(g.zone.id).toBe('B');
    expect(log).toContain('card:年十六七ばかり');
  });

  it('three consecutive 斬 hits send the ball to D', async () => {
    const { g, log } = mk();
    await g.enterZone('B');
    for (const id of ['slay', 'slay', 'spare', 'slay', 'slay']) g.dispatch(g.zone, { type: 'hit', id });
    expect(g.flags.decided).toBeUndefined();
    g.dispatch(g.zone, { type: 'hit', id: 'slay' });
    await run(g, 6);
    expect(log).toContain('card:青葉の笛');
    expect(g.zone.id).toBe('D');
  });

  it('sinking the 隱 saucer in C ends with hide', async () => {
    const { g, log } = mk();
    await g.enterZone('C');
    g.physics.release([-30 + 17.5, 290 + 123], [0, -5], g.physics.layerOf('C', 'yami'));
    await run(g, 1 + SPOT_TIME / SLOWMO);
    expect(log).toContain('spot:隱');
    expect(log).toContain('ending:hide');
  });

  it('a drain during the slow-motion spotlight costs no ball', async () => {
    const { g, log } = mk();
    await g.enterZone('B');
    void g.spotlight(g.zone, { title: 't', text: 'x' });
    g.ballSaveUntil = 0;
    g.physics.release([0, 178], [0, -50]);
    await run(g, 0.4);
    expect(g.balls).toBe(3);
    expect(log.some((l) => l.startsWith('toast:失球'))).toBe(false);
  });

  it('ringing all three 管絃 bumpers plays the phrase and lights then clears the lamps', async () => {
    const { g, log } = mk();
    await g.enterZone('A');
    for (const id of ['w1', 'w2']) g.dispatch(g.zone, { type: 'bumper', id });
    expect(g.lamps.get('A:g1')).toBe('on');
    expect(g.lamps.get('A:g3')).toBe('off');
    g.dispatch(g.zone, { type: 'bumper', id: 'w3' });
    expect(log).toContain('spot:拂曉的管絃');
    expect(log).toContain('sound:kangen');
    expect(g.lamps.get('A:g2')).toBe('off');
    // 第二次只奏樂、不再特寫
    for (const id of ['w1', 'w2', 'w3']) g.dispatch(g.zone, { type: 'bumper', id });
    expect(log.filter((l) => l === 'spot:拂曉的管絃')).toHaveLength(1);
    expect(log.filter((l) => l === 'sound:kangen')).toHaveLength(2);
  });

  it('ball save, then three drains → game over, restart keeps the zone', async () => {
    const { g, log } = mk();
    await g.enterZone('B');
    g.physics.release([0, 178], [0, -50]);
    await run(g, 0.5);
    expect(log.some((l) => l.startsWith('toast:球保'))).toBe(true);
    expect(g.balls).toBe(3);
    g.ballSaveUntil = 0;
    for (let i = 0; i < 3; i++) { g.ballSaveUntil = 0; g.physics.release([0, 178], [0, -50]); await run(g, 0.5); }
    expect(log).toContain('over:B');
    g.restartZone();
    await run(g, 0.1);
    expect(g.balls).toBe(3);
    expect(g.zone.id).toBe('B');
  });
});
