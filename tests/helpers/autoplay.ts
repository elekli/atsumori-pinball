import { DT, Physics } from '../../src/engine/physics';
import type { ElementSpec, V } from '../../src/engine/types';

// 模擬「隨便打」的玩家：球從檯面上方隨機落下，靠近哪支打把就在隨機反應時間後按那一邊。
// 用來比較同一區塊裡各個目標「自然被打到」的頻率（平衡測試），不是可達性。

/** 可重現的亂數（mulberry32） */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface AutoplayResult {
  /** 每個機關 id 被觸發的次數 */
  hits: Record<string, number>;
  /** 失球次數 */
  drains: number;
  seconds: number;
}

type Flipper = Extract<ElementSpec, { kind: 'flipper' }>;

export function autoplay(
  specs: ElementSpec[],
  opts: { trials: number; seconds: number; top: number; seed?: number; serve?: { at: V; vel: V }; open?: string[] },
): AutoplayResult {
  const rand = rng(opts.seed ?? 1);
  const hits: Record<string, number> = {};
  let drains = 0;
  const flippers = specs.filter((s): s is Flipper => s.kind === 'flipper');
  for (let trial = 0; trial < opts.trials; trial++) {
    const p = new Physics();
    p.addZone('Z', [0, 0], specs);
    for (const id of opts.open ?? []) p.setOpen(p.element('Z', id)!, true);
    const drop = () => {
      const at: V = [-18 + rand() * 36, opts.top * (0.45 + rand() * 0.35)];
      const a = rand() * Math.PI * 2;
      const s = rand() * 90;
      p.release(at, [Math.cos(a) * s, Math.sin(a) * s], p.layerOf('Z'));
    };
    if (opts.serve) p.release(opts.serve.at, opts.serve.vel, p.layerOf('Z'));
    else drop();
    // 每一邊：何時按下、何時放開、冷卻到何時
    const press = { left: { at: Infinity, until: 0, cool: 0 }, right: { at: Infinity, until: 0, cool: 0 } };
    const steps = Math.round(opts.seconds / DT);
    for (let i = 0; i < steps; i++) {
      const t = i * DT;
      const [bx, by] = p.ballPos();
      const v = p.ball.linvel();
      for (const f of flippers) {
        const side = press[f.side];
        if (t < side.cool || side.at !== Infinity) continue;
        if (p.ballLayer!.id !== (f.layer ?? 'ground')) continue;
        const d = Math.hypot(bx - f.pivot[0], by - f.pivot[1]);
        if (d < f.length + 2.5 && by < f.pivot[1] + 5 && v.y < 30) side.at = t + rand() * 0.14;
      }
      for (const k of ['left', 'right'] as const) {
        const side = press[k];
        if (t >= side.at) {
          side.until = t + 0.15 + rand() * 0.25;
          side.cool = side.until + 0.15;
          side.at = Infinity;
        }
        p.input[k] = t < side.until;
      }
      let reserve = false;
      for (const h of p.step()) {
        const id = 'id' in h.ev ? h.ev.id : h.ev.type;
        if (id === '__drain') {
          drains++;
          reserve = true;
          continue;
        }
        hits[id] = (hits[id] ?? 0) + 1;
        if (h.ev.type === 'saucer') reserve = true;
      }
      if (reserve) drop();
    }
    p.free();
  }
  return { hits, drains, seconds: opts.trials * opts.seconds };
}
