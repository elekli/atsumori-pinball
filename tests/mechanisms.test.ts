import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../src/engine/game';
import { initRapier } from '../src/engine/physics';
import { atsumoriTable } from '../src/tables/atsumori';
import type { V } from '../src/engine/types';

beforeAll(async () => { await initRapier(); });

function mk() {
  const log: string[] = [];
  const g = new Game(atsumoriTable, {
    narrate: async () => {},
    toast: (t) => log.push(`toast:${t}`),
    ending: (id) => log.push(`ending:${id}`),
    gameOver: (z) => log.push(`over:${z}`),
    sound: (k) => log.push(`sound:${k}`),
  });
  return { g, log };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
/** 跑 s 秒物理時間，每一步呼叫 each */
async function run(g: Game, s: number, each?: () => void) {
  for (let i = 0; i < s * 60; i++) {
    g.update(1 / 60 / (g.table.timeScale ?? 1));
    each?.();
    if (i % 10 === 0) await flush();
  }
}
const zoneP = (g: Game, p: V): V => g.toWorld(g.zone, p);

describe('holes', () => {
  it('C: three moons open 渦; it swallows a nearby ball and throws it onto 闇', async () => {
    const { g, log } = mk();
    await g.enterZone('C');
    const zone = g.zones.get('C')!;
    const api = g.api(zone);
    expect(api.isOpen('uzu')).toBe(false);
    for (const id of ['c1', 'c2', 'c2', 'c3']) g.dispatch(zone, { type: 'bumper', id });
    expect(api.isOpen('uzu')).toBe(true);
    g.physics.release(zoneP(g, [7, 84]), [0, 40], g.physics.layerOf('C'));
    let peak = 0;
    await run(g, 2.5, () => { peak = Math.max(peak, g.ball3()[2]); });
    expect(log).toContain('toast:渦把球噴上了「闇」');
    expect(peak).toBeGreaterThan(15);
    expect(api.isOpen('uzu')).toBe(false);
    expect(g.flags.moons).toEqual([]);
  });

  it('C: a closed 渦 does nothing', async () => {
    const { g, log } = mk();
    await g.enterZone('C');
    g.physics.release(zoneP(g, [1, 88]), [0, -30], g.physics.layerOf('C'));
    await run(g, 1);
    expect(log.some((l) => l.includes('渦'))).toBe(false);
    expect(g.transit).toBeNull();
  });

  it('A: 管絃 opens 潮; the tide carries the ball onto 沖 and into 組討', async () => {
    const { g, log } = mk();
    await g.enterZone('A');
    const zone = g.zones.get('A')!;
    g.flags.kangenHeard = true; // 第二次合奏：不放慢動作特寫
    for (const id of ['w1', 'w2', 'w3']) g.dispatch(zone, { type: 'bumper', id });
    expect(g.api(zone).isOpen('shio')).toBe(true);
    g.mode = 'free';
    g.physics.release(zoneP(g, [13, 108]), [0, 20], g.physics.layerOf('A'));
    const layers = new Set<string>();
    await run(g, 3, () => layers.add(g.physics.ballLayer!.id));
    expect(log).toContain('toast:潮水把球托上了「沖」');
    expect(layers).toContain('oki');
    // 還沒喊住 → 組討把球彈開
    expect(log).toContain('toast:還沒喊住他');
    expect(g.api(zone).isOpen('shio')).toBe(false);
  });

  it('D: 抜け道 teleports the ball under the table to the foot of 山道, which carries it to 寺', async () => {
    const { g, log } = mk();
    await g.enterZone('D');
    g.physics.release(zoneP(g, [-14, 114]), [0, -20], g.physics.layerOf('D'));
    const layers = new Set<string>();
    let under = false;
    await run(g, 4, () => {
      layers.add(g.physics.ballLayer!.id);
      if (g.ball3()[2] < 0) under = true;
    });
    expect(log).toContain('toast:抜け道：從山道入口衝出');
    expect(under).toBe(true);
    expect(layers).toContain('yamamichi');
    expect(log).toContain('toast:先點亮「青」「葉」「笛」');
  });

  it('D: three bells raise 松風 for a while', async () => {
    const { g } = mk();
    await g.enterZone('D');
    const zone = g.zones.get('D')!;
    const api = g.api(zone);
    for (const id of ['k1', 'k2', 'k3']) g.dispatch(zone, { type: 'bumper', id });
    expect(api.isOpen('matsukaze')).toBe(true);
    // 球停在托盤外的地方不動，免得失球、出球打亂計時
    g.physics.hold(zoneP(g, [0, 60]));
    g.mode = 'held';
    await run(g, 9);
    expect(api.isOpen('matsukaze')).toBe(true);
    await run(g, 1.5);
    expect(api.isOpen('matsukaze')).toBe(false);
  });
});

describe('wind', () => {
  it('pushes a ball inside its rect and leaves others alone', async () => {
    const { g } = mk();
    await g.enterZone('D');
    const ph = g.physics;
    const el = ph.element('D', 'matsukaze')!;
    const drift = (open: boolean, y: number) => {
      ph.setOpen(el, open);
      ph.release(zoneP(g, [0, y]), [0, 0], ph.layerOf('D'));
      for (let i = 0; i < 60; i++) ph.step();
      return ph.ballPos()[1] - zoneP(g, [0, y])[1];
    };
    // 風往上吹：同一位置，有風時球掉得比較少
    expect(drift(true, 100)).toBeGreaterThan(drift(false, 100) + 0.5);
    // 範圍外不受影響
    expect(drift(true, 60)).toBeCloseTo(drift(false, 60), 3);
  });
});

describe('inlane combo', () => {
  it('a target hit soon after an inlane scores double; later hits do not', async () => {
    const { g, log } = mk();
    await g.enterZone('B');
    const ph = g.physics;
    const hit = (id: string) => (g as unknown as { onHit: (el: unknown, ev: unknown) => void }).onHit(ph.element('B', id), id === 'inL' ? { type: 'rollover', id } : { type: 'hit', id });
    g.flags.decided = 'test'; // 不觸發抉擇
    hit('inL');
    expect(g.lamps.get('B:inL')).toBe('blink');
    const s0 = g.score;
    hit('spare');
    expect(g.score - s0).toBe(1000);
    expect(log.some((l) => l.startsWith('toast:連擊'))).toBe(true);
    expect(g.lamps.get('B:inL')).toBe('off');
    const s1 = g.score;
    hit('spare');
    expect(g.score - s1).toBe(500);
  });
});
