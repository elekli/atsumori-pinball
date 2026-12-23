import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../src/engine/game';
import { initRapier } from '../src/engine/physics';
import type { V } from '../src/engine/types';
import { follow, Recorder, TRAIL_SECONDS, type Trail } from '../src/feedback/recorder';
import { findSpec, KEEP, membersOf, nodeData, nodesIn, toMarkdown, type Note, type Report } from '../src/feedback/report';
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

describe('ball path nodes', () => {
  const p = (t: number, x: number, y: number, speed: number) => ({ t, at: [x, y] as V, speed, layer: 'ground' });
  // 左打把打出去、碰到兩個機關，接著右打把空揮
  const trail: Trail = {
    points: [p(-3, 0, 12, 20), p(-2.95, 0, 12, 20), p(-2.9, 0, 15, 200), p(-2.85, 1, 20, 200), p(-2.8, 5, 19, 200), p(-2.5, 0, 40, 150), p(-1, 0, 12, 30), p(-0.9, 0, 11, 30), p(-0.8, 0, 10, 30), p(-0.7, 0, 9, 30)],
    events: [
      { ...p(-3, 0, 12, 20), type: 'flip', id: 'left' },
      { ...p(-2.7, 0, 30, 180), type: 'release', id: 'left' },
      { ...p(-2.6, 0, 38, 170), type: 'spin', id: 'spinA' },
      { ...p(-2.5, 0, 40, 150), type: 'bumper', id: 'b1' },
      { ...p(-1, 0, 12, 30), type: 'flip', id: 'right' },
    ],
  };
  it('tells where a flip sent the ball and what it reached, up to the next flip', () => {
    const f = follow(trail, 0);
    expect(f.hits).toEqual(['spinA', 'b1']);
    expect(f.shot).toEqual({ angle: 39, speed: 200 });
    expect(f.path[f.path.length - 1].t).toBe(-1);
    expect(follow(trail, 4).hits).toEqual([]);
    expect(follow(trail, 4).shot).toBeUndefined();
  });
  it('takes the picked nodes, or the ones inside a circle, from the session of the note', () => {
    const base = { session: 1, tags: [], text: '都一樣' };
    const pin: Note = { ...base, kind: 'pin', at: [0, 12], nodes: [0, 4] };
    const path: V[] = [[-5, 35], [5, 35], [5, 45], [-5, 45]];
    expect(nodesIn(path, trail)).toEqual([2, 3]);
    const ring: Note = { ...base, kind: 'draw', closed: true, path, nodes: nodesIn(path, trail) };
    expect(nodeData(pin, trail).map((e) => e.t)).toEqual([-3, -1]);
    const empty = { version: 'old', trail: { points: [], events: [] } };
    const md = toMarkdown({ table: 'atsumori', zone: 'A', zoneName: zoneA.name, overall: '', notes: [pin, ring], sessions: [empty, { version: 'abc', trail }] }, zoneA);
    expect(md).toContain('選到 2 個球路節點');
    expect(md).toContain('-3.0s flip `left`，球在 (0, 12)，打出 39°、200 cm/s，接著碰到 `spinA` → `b1`');
    expect(md).toContain('-1.0s flip `right`，球在 (0, 12)，沒打到球');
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
