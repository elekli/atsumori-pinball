import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier } from '../src/engine/physics';
import { atsumoriTable } from '../src/tables/atsumori';
import { planShot } from '../src/tour/plan';
import { segmentName, shotHint } from '../src/tour/player';

beforeAll(async () => { await initRapier(); });

describe('tour hints', () => {
  for (const zone of atsumoriTable.zones) {
    for (const step of zone.tour ?? []) {
      if (!step.shot) continue;
      it(`${zone.id} ${step.title}: ${step.shot.flipper}@${step.shot.at} hits ${step.shot.target}`, () => {
        expect(planShot(zone, step.shot!).hit).toBe(true);
      });
    }
  }
  it('every zone has a tour', () => {
    for (const z of atsumoriTable.zones) expect(z.tour?.length).toBeGreaterThan(0);
  });
  it('segment names', () => {
    expect(segmentName(0.2)).toBe('根部');
    expect(segmentName(0.5)).toBe('中段');
    expect(segmentName(0.85)).toBe('尖端');
    const C = atsumoriTable.zones.find((z) => z.id === 'C')!;
    expect(shotHint(C, { flipper: 'DL', at: 0.85, target: 'hide' })).toBe('高台打把（按左）・尖端');
    expect(shotHint(C, { flipper: 'R', at: 0.55, target: 'yami' })).toBe('右打把・中段');
    const D = atsumoriTable.zones.find((z) => z.id === 'D')!;
    expect(shotHint(D, D.tour!.find((s) => s.shot?.target === 'k2')!.shot!)).toBe('右上打把・尖端');
  });
});
