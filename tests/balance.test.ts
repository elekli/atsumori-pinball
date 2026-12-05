import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier } from '../src/engine/physics';
import { ZONE_BOUNDS, zoneB, zoneC } from '../src/tables/atsumori/geometry';
import { autoplay } from './helpers/autoplay';

beforeAll(async () => { await initRapier(); });

// 同一個抉擇的兩個選項，「隨便打」的玩家打中的次數要差不多（實測抱怨過「逃」比「罰」容易很多）
describe('balance between the two choices of a zone', { timeout: 120_000 }, () => {
  const ratio = (a = 0, b = 0) => Math.max(a, b) / Math.max(1, Math.min(a, b));
  it('B: 助 and 斬', () => {
    const r = autoplay(zoneB(), { trials: 80, seconds: 20, top: ZONE_BOUNDS.B[3], seed: 3 });
    expect(r.hits.spare).toBeGreaterThan(40);
    expect(ratio(r.hits.spare, r.hits.slay)).toBeLessThan(1.35);
  });
  it('C: 逃 and 罰; 隱 stays rare', () => {
    const r = autoplay(zoneC(), { trials: 80, seconds: 20, top: ZONE_BOUNDS.C[3], seed: 3 });
    expect(r.hits.flee).toBeGreaterThan(20);
    expect(ratio(r.hits.flee, r.hits.punish)).toBeLessThan(1.35);
    expect((r.hits.hide ?? 0) * 10).toBeLessThan(Math.min(r.hits.flee, r.hits.punish));
  });
});
