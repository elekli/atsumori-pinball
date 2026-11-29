import type { TableDef, ZoneApi, ZoneDef } from '../../engine/types';
import { ZONE_BOUNDS, zoneA, zoneB, zoneC, zoneD } from './geometry';
import { artA, artB, artC, artD } from './art';
import { CARDS, ENDINGS } from './story';

// 抉擇用的連擊判定：只看「連續」打中同一靶，打到另一靶就從那一靶的 1 重新算。
export interface Streak {
  side: string | null;
  count: number;
}

export function pushStreak(s: Streak, side: string): Streak {
  return s.side === side ? { side, count: s.count + 1 } : { side, count: 1 };
}

export const STREAK_GOAL = 3;
export const TALLY_GOAL = 3;

const zA: ZoneDef = {
  id: 'A',
  name: '須磨の浦',
  origin: [0, 0],
  bounds: ZONE_BOUNDS,
  elements: zoneA(),
  serve: { kind: 'plunger', plunger: 'plunger' },
  ballSave: 10,
  art: artA,
  onEnter(api) {
    api.flags.called = false;
    for (const id of ['d1', 'd2', 'd3', 'l1', 'l2', 'l3']) api.lamp(id, 'blink');
    api.lamp('kumi', 'off');
    api.resetBank('call');
    api.toast('擊倒「返」「せ」「や」三靶，喊住那名武者');
  },
  onEvent(api, ev) {
    if (ev.type === 'drop') {
      api.lamp(ev.id, 'off');
      api.lamp(`l${ev.id.slice(1)}`, 'on');
    }
    if (ev.type === 'bank' && ev.bank === 'call') {
      api.flags.called = true;
      api.lamp('kumi', 'blink');
      api.toast('他勒馬回頭了——射進「組討」');
    }
    if (ev.type === 'saucer' && ev.id === 'kumi') {
      if (!api.flags.called) {
        api.toast('還沒喊住他');
        return;
      }
      api.lamp('kumi', 'on');
      void (async () => {
        await api.narrate(CARDS.grapple);
        await api.transfer('B');
      })();
    }
  },
};

function streakLamps(api: ZoneApi, s: Streak) {
  for (const side of ['spare', 'slay']) {
    for (let i = 1; i <= STREAK_GOAL; i++) api.lamp(`${side}${i}`, s.side === side && s.count >= i ? 'on' : 'off');
    api.lamp(side, s.side === side ? 'on' : 'blink');
  }
}

const zB: ZoneDef = {
  id: 'B',
  name: '組討',
  origin: [0, 100],
  bounds: ZONE_BOUNDS,
  elements: zoneB(),
  art: artB,
  serve: { kind: 'kick', at: [-17, 70], vel: [45, -25] },
  async onEnter(api) {
    api.flags.streak = { side: null, count: 0 } satisfies Streak;
    streakLamps(api, api.flags.streak as Streak);
    if (!api.flags.metAtsumori) {
      api.flags.metAtsumori = true;
      await api.narrate(CARDS.atsumori);
    }
  },
  onEvent(api, ev) {
    if (ev.type !== 'hit' || (ev.id !== 'spare' && ev.id !== 'slay')) return;
    if (api.flags.decided) return;
    const s = pushStreak(api.flags.streak as Streak, ev.id);
    api.flags.streak = s;
    streakLamps(api, s);
    if (s.count < STREAK_GOAL) {
      api.toast(`${ev.id === 'spare' ? '助' : '斬'}　${'●'.repeat(s.count)}${'○'.repeat(STREAK_GOAL - s.count)}`);
      return;
    }
    api.flags.decided = ev.id;
    api.score(25000);
    void (async () => {
      await api.capture();
      if (ev.id === 'slay') {
        await api.narrate(CARDS.slay);
        await api.transfer('D');
      } else {
        await api.narrate(CARDS.spare);
        await api.transfer('C');
      }
    })();
  },
};

function tallyLamps(api: ZoneApi) {
  for (const side of ['flee', 'punish']) {
    const n = (api.flags[side] as number) ?? 0;
    for (let i = 1; i <= TALLY_GOAL; i++) api.lamp(`${side}${i}`, n >= i ? 'on' : 'off');
  }
}

const zC: ZoneDef = {
  id: 'C',
  name: '三途',
  origin: [-27, 200],
  bounds: ZONE_BOUNDS,
  elements: zoneC(),
  art: artC,
  serve: { kind: 'kick', at: [-6, 72], vel: [-30, -30] },
  async onEnter(api) {
    api.flags.flee = 0;
    api.flags.punish = 0;
    tallyLamps(api);
    for (const id of ['flee', 'punish', 'hide']) api.lamp(id, 'blink');
    await api.narrate(CARDS.crossroads);
  },
  onEvent(api, ev) {
    if (api.flags.resolved) return;
    let pick: 'flee' | 'punish' | 'hide' | null = null;
    if (ev.type === 'hit' && (ev.id === 'flee' || ev.id === 'punish')) {
      const n = ((api.flags[ev.id] as number) ?? 0) + 1;
      api.flags[ev.id] = n;
      tallyLamps(api);
      if (n >= TALLY_GOAL) pick = ev.id;
      else api.toast(`${ev.id === 'flee' ? '逃' : '罰'}　${n}／${TALLY_GOAL}`);
    }
    if (ev.type === 'saucer' && ev.id === 'hide') pick = 'hide';
    if (!pick) return;
    api.flags.resolved = pick;
    api.score(pick === 'hide' ? 100000 : 30000);
    void (async () => {
      await api.capture();
      api.ending(pick);
    })();
  },
};

const LANES = ['ao', 'ha', 'fue'];

const zD: ZoneDef = {
  id: 'D',
  name: '發心',
  origin: [27, 200],
  bounds: ZONE_BOUNDS,
  elements: zoneD(),
  art: artD,
  serve: { kind: 'kick', at: [6, 72], vel: [30, -30] },
  async onEnter(api) {
    for (const id of LANES) api.lamp(id, 'off');
    api.lamp('tera', 'off');
    await api.narrate(CARDS.hosshin);
  },
  onEvent(api, ev) {
    if (ev.type === 'flip' && api.lampState('tera') === 'off') {
      // 打把輪轉滾道燈（lane change）
      const states = LANES.map((id) => api.lampState(id));
      const rot = ev.side === 'right' ? [states[2], states[0], states[1]] : [states[1], states[2], states[0]];
      LANES.forEach((id, i) => api.lamp(id, rot[i]));
      return;
    }
    if (ev.type === 'rollover' && LANES.includes(ev.id)) {
      api.lamp(ev.id, 'on');
      if (LANES.every((id) => api.lampState(id) === 'on') && api.lampState('tera') === 'off') {
        api.lamp('tera', 'blink');
        api.toast('青葉の笛——射進「寺」');
      }
    }
    if (ev.type === 'saucer' && ev.id === 'tera') {
      if (api.lampState('tera') !== 'blink') {
        api.toast('先點亮「青」「葉」「笛」');
        return;
      }
      api.lamp('tera', 'on');
      api.score(50000);
      api.ending('rensho');
    }
  },
};

export const atsumoriTable: TableDef = {
  id: 'atsumori',
  title: '敦盛最期',
  subtitle: '平家物語 卷第九',
  zones: [zA, zB, zC, zD],
  start: 'A',
  balls: 3,
  // 手機實測球太快、難瞄：整體放慢到 0.8 倍（軌跡與可達性測試不受影響）
  timeScale: 0.8,
  intro: CARDS.intro,
  rails: [
    { from: 'A', to: 'B', via: [[6, 82, 12], [31, 92, 16], [31, 150, 16], [0, 186, 14]] },
    { from: 'B', to: 'C', via: [[0, 185, 14], [-20, 192, 16], [-54, 220, 16], [-54, 265, 16], [-40, 282, 12]] },
    { from: 'B', to: 'D', via: [[0, 185, 14], [20, 192, 16], [54, 220, 16], [54, 265, 16], [40, 282, 12]] },
  ],
  endings: ENDINGS,
};
