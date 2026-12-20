import { Physics } from '../../src/engine/physics';
import type { ElementSpec } from '../../src/engine/types';

// 可達性：在各種出發點與打把時機下，收集擊中的事件 id、到過的層、逃出邊界的次數。

export type Start = [x: number, y: number, vx: number, vy: number, layer?: string];
export const GROUND: Start[] = [
  [-22.5, 32, 0, 0], [22.5, 32, 0, 0], [-6, 30, 20, 0], [6, 30, -20, 0], [0, 40, 0, 0], [-14, 26, 15, 0], [14, 26, -15, 0],
];

/** 在各種出發點與打把時機下，收集可擊中的事件 id、到過的層（+ 是否逃出邊界） */
export function reach(specs: ElementSpec[], bounds: readonly number[], starts: Start[] = GROUND, seconds = 3.5) {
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
