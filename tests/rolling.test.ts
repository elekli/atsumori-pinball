import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier, Physics } from '../src/engine/physics';
import type { ElementSpec } from '../src/engine/types';

beforeAll(async () => { await initRapier(); });

// 一面水平牆擋在上方（無重力）；球以 vy 往上滾，撞牆彈回後再走 after 秒，看速度
function rebound(vy: number, vx = 0, after = 0.05): { vy: number; vx: number } {
  const specs: ElementSpec[] = [{ kind: 'wall', points: [[-40, 60], [40, 60]] }];
  const p = new Physics();
  p.world.gravity = { x: 0, y: 0 };
  p.addZone('Z', [0, 0], specs);
  p.release([0, 50], [vx, vy]);
  let hitAt = -1;
  for (let i = 0; i < 480; i++) {
    p.step();
    if (hitAt < 0 && p.ball.linvel().y < 0) hitAt = p.time;
    if (hitAt >= 0 && p.time > hitAt + after) break;
  }
  const v = p.ball.linvel();
  return { vy: v.y, vx: v.x };
}

describe('rolling ball', () => {
  it('a rolling ball that hits a wall head-on is braked by its own spin', () => {
    // 剛彈開時就是 restitution（約 0.385）的速度；之後球的往前轉動會一路煞車，
    // 0.5 秒後剩不到一半，最後停住再被轉動帶回牆邊（沒有轉動模型時會一直保持彈開的速度）
    const bounce = Math.abs(rebound(300).vy);
    expect(bounce).toBeGreaterThan(300 * 0.3);
    expect(Math.abs(rebound(300, 0, 0.5).vy)).toBeLessThan(bounce * 0.55);
    expect(rebound(300, 0, 1.5).vy).toBeGreaterThanOrEqual(0);
  });
  it('a glancing hit keeps most of the speed along the wall', () => {
    const r = rebound(60, 250, 0.3);
    expect(r.vx).toBeGreaterThan(200);
  });
  it('a skidding ball (no spin) settles to 5/7 of its speed once rolling', () => {
    const p = new Physics();
    p.world.gravity = { x: 0, y: 0 };
    p.addZone('Z', [0, 0], []);
    p.release([0, 0], [0, 0]);
    p.ball.setLinvel({ x: 140, y: 0 }, true);
    for (let i = 0; i < 240; i++) p.step();
    expect(p.ball.linvel().x).toBeCloseTo(100, 0);
    expect(p.roll[0]).toBeCloseTo(100, 0);
  });
});
