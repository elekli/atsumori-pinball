import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier, Physics } from '../src/engine/physics';
import { ZONE_BOUNDS, zoneA, zoneB, zoneC, zoneD } from '../src/tables/atsumori/geometry';
import type { ElementSpec } from '../src/engine/types';

beforeAll(async () => { await initRapier(); });

type Start = [x: number, y: number, vx: number, vy: number, layer?: string];
const GROUND: Start[] = [
  [-22.5, 32, 0, 0], [22.5, 32, 0, 0], [-6, 30, 20, 0], [6, 30, -20, 0], [0, 40, 0, 0], [-14, 26, 15, 0], [14, 26, -15, 0],
];

/** 在各種出發點與打把時機下，收集可擊中的事件 id、到過的層（+ 是否逃出邊界） */
function reach(specs: ElementSpec[], bounds: readonly number[], starts: Start[] = GROUND, seconds = 3.5) {
  const seen = new Map<string, number>();
  const layers = new Map<string, number>();
  let escaped = 0; let trials = 0;
  for (const [x, y, vx, vy, layer] of starts) {
    for (let delay = 0; delay < 1.4; delay += 0.025) {
      for (const side of ['left', 'right', 'both'] as const) {
        const p = new Physics();
        p.addZone('Z', [0, 0], specs);
        p.release([x, y], [vx, vy], p.layerOf('Z', layer));
        trials++;
        const visited = new Set<string>();
        for (let i = 0; i < 240 * seconds; i++) {
          const t = i / 240;
          const on = t > delay && t < delay + 0.3;
          p.input.left = on && side !== 'right';
          p.input.right = on && side !== 'left';
          for (const h of p.step()) {
            const id = 'id' in h.ev ? h.ev.id : h.ev.type === 'bank' ? h.ev.bank : h.ev.type;
            seen.set(id, (seen.get(id) ?? 0) + 1);
            if (h.ev.type === 'saucer') i = 1e9;
          }
          visited.add(p.ballLayer!.id);
          const [bx, by] = p.ballPos();
          if (bx < bounds[0] - 0.5 || bx > bounds[2] + 0.5 || by < -5 || by > bounds[3]) { escaped++; break; }
        }
        for (const l of visited) layers.set(l, (layers.get(l) ?? 0) + 1);
      }
    }
  }
  return { seen: Object.fromEntries(seen), layers: Object.fromEntries(layers), escaped, trials };
}

describe('reachability', { timeout: 60_000 }, () => {
  it('zone A', () => {
    const r = reach(zoneA(), ZONE_BOUNDS.A);
    console.log('A', r);
    for (const k of ['d1', 'd2', 'd3', 'kumi', 'spinA', 'w1']) expect(r.seen[k]).toBeGreaterThan(0);
    for (const l of ['umi', 'oki', 'hiki']) expect(r.layers[l]).toBeGreaterThan(0);
    expect(r.escaped).toBe(0);
  });
  it('zone B', () => {
    const r = reach(zoneB(), ZONE_BOUNDS.B, GROUND, 2.2);
    console.log('B', r);
    for (const k of ['spare', 'slay', 'spinB']) expect(r.seen[k]).toBeGreaterThan(0);
    expect(r.escaped).toBe(0);
  });
  it('zone C', () => {
    const r = reach(zoneC(), ZONE_BOUNDS.C);
    console.log('C', r);
    for (const k of ['flee', 'punish']) expect(r.seen[k]).toBeGreaterThan(0);
    for (const l of ['kage', 'yami', 'modori']) expect(r.layers[l]).toBeGreaterThan(0);
    // 「隱」要明顯比逃、罰難（地面出發要先上窄斜坡，再用高台打把尖端）
    expect((r.seen.hide ?? 0) * 5).toBeLessThan(Math.min(r.seen.flee, r.seen.punish));
    expect(r.escaped).toBe(0);
  });
  it('zone C deck: the deck flipper can sink 隱', () => {
    const r = reach(zoneC(), ZONE_BOUNDS.C, [[4, 109, 10, 0, 'yami'], [6, 108, 0, 0, 'yami'], [3, 111, 30, 0, 'yami']], 2.5);
    console.log('C deck', r);
    expect(r.seen.hide).toBeGreaterThan(0);
    expect(r.escaped).toBe(0);
  });
  it('zone D', () => {
    const r = reach(zoneD(), ZONE_BOUNDS.D);
    console.log('D', r);
    for (const k of ['ao', 'ha', 'fue', 'tera', 'spinD']) expect(r.seen[k]).toBeGreaterThan(0);
    for (const l of ['yamamichi', 'sanmon']) expect(r.layers[l]).toBeGreaterThan(0);
    expect(r.escaped).toBe(0);
  });
});

describe('deck exits', () => {
  it('D: an unlit 寺 ejects the ball down the 下山道 onto the upper-right flipper', () => {
    const p = new Physics();
    p.addZone('Z', [0, 0], zoneD());
    p.release([15.5, 97.5], [40, 25], p.layerOf('Z', 'sanmon'));
    const seen = new Set<string>();
    for (let i = 0; i < 240 * 2; i++) { p.step(); seen.add(p.ballLayer!.id); }
    expect([...seen]).toContain('kudari');
    expect(p.ballLayer!.id).toBe('ground');
  });
  it('A: a ball that misses 組討 on the 沖 deck rolls down the left return ramp', () => {
    const p = new Physics();
    p.addZone('Z', [0, 0], zoneA());
    p.release([-7, 124], [-5, 0], p.layerOf('Z', 'oki'));
    const seen = new Set<string>();
    for (let i = 0; i < 240 * 3; i++) { p.step(); seen.add(p.ballLayer!.id); }
    expect([...seen]).toContain('hiki');
    expect(p.ballLayer!.id).toBe('ground');
  });
});
