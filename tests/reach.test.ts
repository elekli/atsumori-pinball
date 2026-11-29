import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier, Physics } from '../src/engine/physics';
import { zoneA, zoneB, zoneC, zoneD } from '../src/tables/atsumori/geometry';
import type { ElementSpec } from '../src/engine/types';

beforeAll(async () => { await initRapier(); });

/** 在各種出發點與打把時機下，收集可擊中的事件 id（+ 是否逃出邊界） */
function reach(specs: ElementSpec[]) {
  const seen = new Map<string, number>();
  let escaped = 0; let trials = 0;
  const starts: [number, number, number, number][] = [
    [-22.5, 32, 0, 0], [22.5, 32, 0, 0], [-6, 30, 20, 0], [6, 30, -20, 0], [0, 40, 0, 0], [-14, 26, 15, 0], [14, 26, -15, 0],
  ];
  for (const [x, y, vx, vy] of starts) {
    for (let delay = 0; delay < 1.4; delay += 0.025) {
      for (const side of ['left', 'right', 'both'] as const) {
        const p = new Physics();
        p.addZone('Z', [0, 0], specs);
        p.release([x, y], [vx, vy]);
        trials++;
        for (let i = 0; i < 240 * 2.2; i++) {
          const t = i / 240;
          const on = t > delay && t < delay + 0.3;
          p.input.left = on && side !== 'right';
          p.input.right = on && side !== 'left';
          for (const h of p.step()) {
            const id = 'id' in h.ev ? h.ev.id : h.ev.type === 'bank' ? h.ev.bank : h.ev.type;
            seen.set(id, (seen.get(id) ?? 0) + 1);
            if (h.ev.type === 'saucer') { i = 1e9; }
          }
          const [bx, by] = p.ballPos();
          if (Math.abs(bx) > 26.5 || by < -5 || by > 82) { escaped++; break; }
        }
      }
    }
  }
  return { seen: Object.fromEntries(seen), escaped, trials };
}

describe('reachability', () => {
  it('zone A', () => { const r = reach(zoneA()); console.log('A', r); for (const k of ['d1','d2','d3','kumi','spinA']) expect(r.seen[k]).toBeGreaterThan(0); expect(r.escaped).toBe(0); });
  it('zone B', () => { const r = reach(zoneB()); console.log('B', r); for (const k of ['spare','slay','spinB']) expect(r.seen[k]).toBeGreaterThan(0); expect(r.escaped).toBe(0); });
  it('zone C', () => { const r = reach(zoneC()); console.log('C', r); for (const k of ['flee','punish','hide']) expect(r.seen[k]).toBeGreaterThan(0); expect(r.seen.hide * 5).toBeLessThan(Math.min(r.seen.flee, r.seen.punish)); expect(r.escaped).toBe(0); });
  it('zone D', () => { const r = reach(zoneD()); console.log('D', r); for (const k of ['ao','ha','fue','tera','spinD']) expect(r.seen[k]).toBeGreaterThan(0); expect(r.escaped).toBe(0); });
});
