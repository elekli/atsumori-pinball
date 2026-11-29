import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier, Physics } from '../src/engine/physics';
import type { ElementSpec } from '../src/engine/types';

beforeAll(async () => { await initRapier(); });

// 一條直上的斜坡通往高台；高台外框只在下緣留一個入口
const specs: ElementSpec[] = [
  { kind: 'ramp', id: 'rp', path: [[0, 10], [0, 40]], width: 4, heights: [0, 6], to: 'dk' },
  { kind: 'deck', id: 'dk', outline: [[-8, 38], [8, 38], [8, 60], [-8, 60]], z: 6 },
  { kind: 'wall', layer: 'dk', points: [[-2.5, 38], [-8, 38], [-8, 60], [8, 60], [8, 38], [2.5, 38]] },
  // 地面層：高台底下有一面牆，地面的球會撞到，斜坡／高台上的球不會
  { kind: 'wall', points: [[-10, 45], [10, 45]] },
  { kind: 'wall', points: [[-12, 0], [12, 0]] },
];

function run(v: number, t = 3) {
  const p = new Physics();
  p.addZone('Z', [0, 0], specs);
  p.release([0, 5], [0, v]);
  let maxY = 0; let maxZ = 0;
  const visited = new Set<string>();
  for (let i = 0; i < 240 * t; i++) { p.step(); visited.add(p.ballLayer!.id); maxY = Math.max(maxY, p.ballPos()[1]); maxZ = Math.max(maxZ, p.ballHeight()); }
  return { p, maxY, maxZ, layer: p.ballLayer!.id, visited };
}

describe('layers', () => {
  it('fast shot climbs the ramp onto the deck and stays above the ground wall', () => {
    const r = run(260, 0.3);
    expect(r.layer).toBe('dk');
    expect(r.maxY).toBeGreaterThan(45);
    expect(r.maxZ).toBeGreaterThan(6);
  });
  it('ball falling back to the deck entrance rolls down the ramp instead of floating off', () => {
    const r = run(260, 4);
    expect(r.visited.has('dk')).toBe(true);
    expect(r.layer).toBe('ground');
    expect(r.p.ballPos()[1]).toBeLessThan(12);
  });
  it('weak shot rolls back down to the ground', () => {
    const r = run(95);
    expect(r.layer).toBe('ground');
    expect(r.maxY).toBeLessThan(40);
  });
  it('ground ball from the side bounces off the ramp entrance guard', () => {
    const p = new Physics();
    p.addZone('Z', [0, 0], specs);
    p.release([-8, 11.5], [120, 0]);
    let minX = 99;
    for (let i = 0; i < 60; i++) { p.step(); minX = Math.min(minX, p.ballPos()[0]); if (p.ballPos()[0] > -1) break; }
    expect(p.ballPos()[0]).toBeLessThan(-2);
    expect(p.ballLayer!.id).toBe('ground');
  });
  it('ground ball is blocked by the ground wall', () => {
    const p = new Physics();
    p.addZone('Z', [0, 0], specs);
    p.release([6, 30], [0, 200]);
    let maxY = 0;
    for (let i = 0; i < 240; i++) { p.step(); maxY = Math.max(maxY, p.ballPos()[1]); }
    expect(maxY).toBeLessThan(45);
  });
});
