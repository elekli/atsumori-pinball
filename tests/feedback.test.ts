import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../src/engine/game';
import { initRapier } from '../src/engine/physics';
import type { V } from '../src/engine/types';
import { Recorder, TRAIL_SECONDS } from '../src/feedback/recorder';
import { findSpec, KEEP, membersOf, toMarkdown, type Note, type Report } from '../src/feedback/report';
import { bend, labelOf, pick, touched } from '../src/feedback/shapes';
import { atsumoriTable } from '../src/tables/atsumori';

const zoneA = atsumoriTable.zones.find((z) => z.id === 'A')!;
const specs = zoneA.elements;
const label = (p: V, tol = 1) => {
  const s = pick(specs, p, tol);
  return s && labelOf(s);
};

describe('picking', () => {
  it('prefers the small part over the deck and ramp under it', () => {
    expect(label([-13, 108])).toBe('kumi');
    expect(label([-20, 120])).toBe('oki');
    expect(label([8, 80])).toBe('umi');
    expect(label([11, 103])).toBe('w1');
    expect(label([5, 40])).toBeNull();
  });
  it('gives every part of a zone a distinct label, so notes point at one thing', () => {
    for (const z of atsumoriTable.zones) {
      const labels = z.elements.map(labelOf);
      expect(labels.filter((l, i) => labels.indexOf(l) !== i)).toEqual([]);
    }
  });
  it('groups what one component produced', () => {
    expect(membersOf(specs, findSpec(specs, 'd1')!).map(labelOf)).toEqual(['d1', 'd2', 'd3', 'l1', 'l2', 'l3']);
    expect(membersOf(specs, findSpec(specs, 'spinA')!).map(labelOf)).toEqual(['spinA']);
  });
  it('moves a flipper with its post, but a whole deck with everything on it', () => {
    const c = atsumoriTable.zones.find((z) => z.id === 'C')!.elements;
    expect(membersOf(c, findSpec(c, 'DL')!).map((e) => e.kind)).toEqual(['flipper', 'post']);
    expect(membersOf(c, findSpec(c, 'yami')!).map(labelOf)).toEqual(expect.arrayContaining(['DL', 'hide', 'kage', 'modori']));
  });
  it('lists parts along a stroke in order, and parts inside a circle', () => {
    expect(touched(specs, [[11, 100], [11, 120]], false).map(labelOf).filter((l) => /^w\d/.test(l))).toEqual(['w1', 'w3']);
    const ring: V[] = [[5, 97], [23, 97], [23, 124], [5, 124]];
    expect(touched(specs, ring, true).map(labelOf)).toEqual(expect.arrayContaining(['w1', 'w2', 'w3', 'g1', 'shio']));
  });
});

describe('bend', () => {
  it('pulls the grabbed spot fully and leaves the far ends alone', () => {
    const out = bend([[0, 0], [0, 30], [0, 60]], [0, 30], [10, 0]);
    expect(Math.max(...out.map((p) => p[0]))).toBeCloseTo(10);
    expect(out[0]).toEqual([0, 0]);
    expect(out[out.length - 1]).toEqual([0, 60]);
  });
});

describe('report', () => {
  const report = (notes: Note[]): Report => ({ table: 'atsumori', zone: 'A', zoneName: zoneA.name, overall: '', notes, sessions: [{ version: 'abc', trail: { points: [], events: [] } }] });
  it('describes each kind of note with ids, coordinates and the words', () => {
    const md = toMarkdown(
      report([
        { kind: 'move', target: 'd1', grab: [-16, 48.5], delta: [4, -2], scope: 'group', session: 0, tags: [], text: '往中間' },
        { kind: 'move', target: 'umi', grab: [8, 80], delta: [5, 0], scope: 'bend', session: 0, tags: ['不順'], text: '' },
        { kind: 'draw', path: [[0, 20], [11, 103]], closed: false, session: 0, tags: [], text: '' },
        { kind: 'pin', at: [-13, 108], target: 'kumi', session: 0, tags: [KEEP], text: '' },
      ]),
      zoneA,
    );
    expect(md).toContain('整組搬動 Δ (4, -2)：`dropBank:call`');
    expect(md).toContain('> 往中間');
    expect(md).toContain('拉彎斜坡 `umi`');
    expect(md).toMatch(/依序經過：.*`w1`/);
    expect(md).toContain(`### 4. 留言　【${KEEP}】`);
  });
});

describe('recorder', () => {
  beforeAll(async () => {
    await initRapier();
  });
  it('keeps the last seconds of ball travel with events, and ignores idle time', async () => {
    let rec: Recorder | null = null;
    const g = new Game(atsumoriTable, {
      narrate: async () => {},
      toast: () => {},
      ending: () => {},
      gameOver: () => {},
      trace: (ev) => rec?.event(ev),
    });
    rec = new Recorder(g);
    await g.enterZone('B');
    const run = (s: number) => {
      for (let i = 0; i < s * 60; i++) {
        g.update(1 / 60);
        rec!.sample(1 / 60);
      }
    };
    g.physics.release(g.toWorld(g.zone, [0, 75]), [0, -50]);
    run(4);
    g.setFlipper('left', true);
    run(0.2);
    g.setFlipper('left', false);
    expect(rec.snapshot().events.map((e) => e.type)).toEqual(expect.arrayContaining(['flip', 'release']));
    g.setFlipper('left', true);
    run(20);
    const t = rec.snapshot();
    expect(t.points.length).toBeGreaterThan(100);
    expect(t.points[0].t).toBeGreaterThanOrEqual(-TRAIL_SECONDS - 0.05);
    expect(t.events.length).toBeGreaterThan(0);
    // 區塊座標：都在 B 的範圍裡
    for (const p of t.points) expect(p.at[1]).toBeLessThan(90);
    // 暫停中不記錄
    g.setUserPaused(true);
    const n = t.points.length;
    run(3);
    expect(rec.snapshot().points.length).toBe(n);
  });
});
