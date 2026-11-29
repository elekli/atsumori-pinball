import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier, Physics } from '../src/engine/physics';
import { standardFrame } from '../src/engine/frame';

beforeAll(async () => { await initRapier(); });

function run(p: Physics, seconds: number, cb?: (t: number) => void) {
  const n = Math.round(seconds * 240);
  let maxY = -1e9; let minY = 1e9; const hits: string[] = [];
  for (let i = 0; i < n; i++) {
    cb?.(i / 240);
    for (const h of p.step()) hits.push(h.ev.type + ':' + ('id' in h.ev ? h.ev.id : ''));
    const [, y] = p.ballPos(); maxY = Math.max(maxY, y); minY = Math.min(minY, y);
  }
  return { maxY, minY, hits, pos: p.ballPos() };
}

describe('standard frame', () => {
  it('plunger launch reaches the playfield', () => {
    const p = new Physics();
    p.addZone('A', [0, 0], standardFrame({ plunger: true }));
    p.release([23, 5], [0, 0]);
    run(p, 0.5);
    p.release(p.ballPos(), [0, 240]);
    const r = run(p, 1.2);
    console.log('plunge', r.maxY.toFixed(1), r.pos.map((v) => v.toFixed(1)));
    expect(r.maxY).toBeGreaterThan(60);
    expect(r.pos[0]).toBeLessThan(21);
  });

  it('ball rolling down inlane can be flipped high', () => {
    let best = 0;
    for (let delay = 0; delay < 1.0; delay += 0.05) {
      const p = new Physics();
      p.addZone('A', [0, 0], standardFrame());
      p.release([-22, 30], [0, 0]);
      const r = run(p, 2.0, (t) => { p.input.left = t > delay && t < delay + 0.4; });
      best = Math.max(best, r.maxY);
    }
    console.log('best flip height', best.toFixed(1));
    expect(best).toBeGreaterThan(60);
  });

  it('ball never escapes during random play', () => {
    const p = new Physics();
    p.addZone('A', [0, 0], standardFrame({ plunger: true }));
    p.release([0, 60], [37, 10]);
    let escaped = false;
    let drains = 0;
    for (let i = 0; i < 240 * 60; i++) {
      if (i % 30 === 0) { p.input.left = Math.random() < 0.5; p.input.right = Math.random() < 0.5; }
      const hits = p.step();
      if (hits.some((h) => h.ev.type === 'hit' && h.ev.id === '__drain')) { drains++; p.release([0, 60], [(Math.random() - 0.5) * 200, 50]); }
      const [x, y] = p.ballPos();
      if (Math.abs(x) > 26 || y < -4 || y > 81) escaped = true;
    }
    console.log('drains in 60s', drains);
    expect(escaped).toBe(false);
  });
});
