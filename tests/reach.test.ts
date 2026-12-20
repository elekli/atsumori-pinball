import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier, Physics } from '../src/engine/physics';
import { GROUND, reach } from './helpers/reach';
import { ZONE_BOUNDS, zoneA, zoneB, zoneC, zoneD } from '../src/tables/atsumori/geometry';

beforeAll(async () => { await initRapier(); });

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
