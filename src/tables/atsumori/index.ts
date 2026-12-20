import type { TableDef, ZoneApi, ZoneDef } from '../../engine/types';
import { ZONE_BOUNDS, zoneA, zoneB, zoneC, zoneD } from './geometry';
import { artA, artB, artC, artD, deckOki, deckSanmon, deckYami } from './art';
import { CARDS, ENDINGS } from './story';
import { pushStreak, STREAK_GOAL, TALLY_GOAL, type Streak } from '../../engine/streak';


const zA: ZoneDef = {
  id: 'A',
  name: '須磨の浦',
  origin: [0, 0],
  bounds: ZONE_BOUNDS.A,
  areas: [
    { id: 'oki', rect: [-23, 100, -3, 128], layer: 'oki' },
    { id: 'pops', rect: [4, 96, 23, 124], layer: 'ground' },
  ],
  elements: zoneA(),
  serve: { kind: 'plunger', plunger: 'plunger' },
  ballSave: 10,
  tour: [
    {
      focus: [-11, 49],
      radius: 11,
      title: '返せや',
      text: '先擊倒左邊三支畫著扇子的倒靶（熊谷揚扇喊「返せや」），喊住那名往海裡逃的平家大將：追不上船，只能激他回頭應戰。',
      shot: { flipper: 'R', at: 0.85, target: 'd1' },
    },
    {
      focus: [8, 72],
      radius: 12,
      title: '入海',
      text: '喊住之後，射上右邊的斜坡「入海」，追進海裡。力道不夠會滾回來。',
      shot: { flipper: 'L', at: 0.5, target: 'kumi' },
    },
    {
      focus: [-13, 114],
      radius: 13,
      title: '沖',
      text: '斜坡通往左上的高台「沖」，「組討」托盤就在上面。還沒喊住他，球會被彈開，順著左邊的回球道落下。',
    },
    {
      focus: [15, 111],
      radius: 12,
      title: '管絃',
      text: '右上三顆浪柱是笙、篳篥、龍笛。今晨天未亮，一之谷城中傳出過管絃聲；三管都敲響，就能再聽一次。',
    },
    {
      focus: [13, 111],
      radius: 10,
      title: '潮',
      text: '三管合奏之後，浪柱中間的「潮」會打開。被浪柱彈進去的球會被潮水托起、噴到左上的「沖」：不走斜坡也能追進海裡。',
    },
  ],
  art: artA,
  deckArt: { oki: deckOki },
  onEnter(api) {
    api.flags.called = false;
    for (const id of ['d1', 'd2', 'd3', 'l1', 'l2', 'l3']) api.lamp(id, 'blink');
    api.lamp('kumi', 'off');
    api.lamp('shio', 'off');
    for (const id of Object.values(KANGEN)) api.lamp(id, 'off');
    api.resetBank('call');
    api.toast('擊倒左邊三支扇靶，喊住那名武者');
  },
  onEvent(api, ev) {
    if (ev.type === 'drop') {
      api.lamp(ev.id, 'off');
      api.lamp(`l${ev.id.slice(1)}`, 'on');
    }
    if (ev.type === 'bumper' && ev.id in KANGEN) kangen(api, ev.id);
    if (ev.type === 'hole' && ev.id === 'shio') {
      // 潮只托一次：再合奏一次才會再打開
      api.setOpen('shio', false);
      api.lamp('shio', 'off');
      api.toast('潮水把球托上了「沖」');
    }
    if (ev.type === 'bank' && ev.bank === 'call') {
      api.flags.called = true;
      api.lamp('kumi', 'blink');
      void api.spotlight({
        title: '喊住了他',
        text: '三支扇靶全倒：「返せや」——熊谷那聲「竟讓敵人看見你的背影！」傳到浪間，武者勒馬回頭。接著射上右邊的「入海」。',
        focus: 'd2',
      });
    }
    if (ev.type === 'saucer' && ev.id === 'kumi') {
      if (!api.flags.called) {
        api.toast('還沒喊住他');
        return;
      }
      api.lamp('kumi', 'on');
      void (async () => {
        await api.spotlight({ title: '追上了', text: '球停進高台上的「組討」：熊谷策馬入海，追上了回頭的武者。', focus: 'kumi' });
        await api.narrate(CARDS.grapple);
        await api.transfer('B');
      })();
    }
  },
};

/** A 右上的管絃：浪柱 → 燈 */
const KANGEN: Record<string, string> = { w1: 'g1', w2: 'g2', w3: 'g3' };

function kangen(api: ZoneApi, bumper: string) {
  api.lamp(KANGEN[bumper], 'on');
  const lamps = Object.values(KANGEN);
  if (!lamps.every((id) => api.lampState(id) === 'on')) return;
  for (const id of lamps) api.lamp(id, 'off');
  api.score(10000);
  api.setOpen('shio', true);
  api.lamp('shio', 'blink');
  if (api.flags.kangenHeard) {
    api.sound('kangen');
    api.toast('管絃　+10,000　「潮」打開了');
    return;
  }
  api.flags.kangenHeard = true;
  void api.spotlight({
    title: '拂曉的管絃',
    text: '笙、篳篥、龍笛三管齊鳴。今晨天未亮時，一之谷城中傳出的就是這樣的管絃；熊谷在城外聽見，只當是平家公達在作樂。浪柱中間的「潮」打開了。',
    focus: 'w2',
    sound: 'kangen',
  });
}

function streakLamps(api: ZoneApi, s: Streak) {
  for (const side of ['spare', 'slay']) {
    for (let i = 1; i <= STREAK_GOAL; i++) api.lamp(`${side}${i}`, s.side === side && s.count >= i ? 'on' : 'off');
    api.lamp(side, s.side === side ? 'on' : 'blink');
  }
}

const zB: ZoneDef = {
  id: 'B',
  name: '組討',
  origin: [0, 175],
  bounds: ZONE_BOUNDS.B,
  elements: zoneB(),
  art: artB,
  // 從正中央落下：不偏向任何一邊的打把（以前從左邊踢向右打把，第一擊總是打到「助」）
  serve: { kind: 'kick', at: [0, 76], vel: [0, -10] },
  tour: [
    {
      focus: [-16, 52],
      radius: 11,
      title: '助',
      text: '「助」（伸出的手）在左邊。連續打中同一靶三次才算定案；中途打到另一靶，就從那一靶重新數。',
      shot: { flipper: 'R', at: 0.8, target: 'spare' },
    },
    {
      focus: [16, 52],
      radius: 11,
      title: '斬',
      text: '「斬」（舉起的刀）在右邊，用另一支打把打。',
      shot: { flipper: 'L', at: 0.8, target: 'slay' },
    },
  ],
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
      await api.spotlight(
        ev.id === 'slay'
          ? { title: '斬・三連', text: '連續三次打中「斬」：同袍已近，熊谷舉起了刀。', focus: 'slay' }
          : { title: '助・三連', text: '連續三次打中「助」：熊谷的刀，終究沒有落下。', focus: 'spare' },
      );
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

const PICK_SPOT = {
  flee: { title: '逃', text: '「逃」打中三次：熊谷不打算向任何人交代。' },
  punish: { title: '罰', text: '「罰」打中三次：熊谷決定向梶原說出實情。' },
  hide: { title: '隱', text: '球走過窄斜坡「影」、擦過高台上的石頭，沉進「隱」：這個謊，只有最難走的路藏得住。' },
};

const MOONS = ['c1', 'c2', 'c3'];

const zC: ZoneDef = {
  id: 'C',
  name: '三途',
  origin: [-30, 290],
  bounds: ZONE_BOUNDS.C,
  areas: [
    { id: 'yami', rect: [1, 99, 22, 127], layer: 'yami' },
    { id: 'uzu', rect: [-8, 76, 10, 93], layer: 'ground' },
  ],
  elements: zoneC(),
  art: artC,
  deckArt: { yami: deckYami },
  serve: { kind: 'kick', at: [-9, 80], vel: [-25, -30] },
  tour: [
    {
      focus: [-15, 61],
      radius: 11,
      title: '逃',
      text: '「逃」（夜裡奔馬）在左、「罰」（放下的刀）在右，左右對稱，哪一個先打中三次就定案。',
      shot: { flipper: 'R', at: 0.8, target: 'flee' },
    },
    {
      focus: [16, 54],
      radius: 11,
      title: '罰',
      text: '「罰」在右邊。',
      shot: { flipper: 'L', at: 0.8, target: 'punish' },
    },
    {
      focus: [-9, 75],
      radius: 13,
      title: '影',
      text: '左邊的窄斜坡「影」繞過月下，通往右上的高台「闇」。入口很窄，只有一個角度上得去。',
      shot: { flipper: 'R', at: 0.55, target: 'yami' },
    },
    {
      focus: [12, 112],
      radius: 13,
      title: '隱',
      text: '高台上有自己的打把，跟左打把一起動。石頭擋在「隱」前面，只有從尖端擦過去的球進得了。',
      shot: { flipper: 'DL', at: 0.85, target: 'hide' },
    },
    {
      focus: [-4, 100],
      radius: 22,
      title: '月與渦',
      text: '左上三輪「月」都敲響之後，中央的「渦」會張開：被捲進去的球從川底噴上高台「闇」，是上「隱」的第二條路。',
    },
  ],
  async onEnter(api) {
    api.flags.flee = 0;
    api.flags.punish = 0;
    tallyLamps(api);
    for (const id of ['flee', 'punish', 'hide']) api.lamp(id, 'blink');
    api.flags.moons = [];
    api.lamp('uzu', 'off');
    await api.narrate(CARDS.crossroads);
  },
  onEvent(api, ev) {
    if (api.flags.resolved) return;
    if (ev.type === 'bumper' && MOONS.includes(ev.id) && !api.isOpen('uzu')) {
      const moons = api.flags.moons as string[];
      if (!moons.includes(ev.id)) moons.push(ev.id);
      if (moons.length === MOONS.length) {
        api.setOpen('uzu', true);
        api.lamp('uzu', 'blink');
        api.toast('三輪月都響了：中央的「渦」張開');
      }
    }
    if (ev.type === 'hole' && ev.id === 'uzu') {
      api.setOpen('uzu', false);
      api.lamp('uzu', 'off');
      api.flags.moons = [];
      api.toast('渦把球噴上了「闇」');
    }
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
      await api.spotlight({ ...PICK_SPOT[pick], focus: pick });
      await api.capture();
      api.ending(pick);
    })();
  },
};

const LANES = ['ao', 'ha', 'fue'];
const BELLS = ['k1', 'k2', 'k3'];
/** 松風吹多久（物理秒） */
const WIND_TIME = 10;

const zD: ZoneDef = {
  id: 'D',
  name: '發心',
  origin: [30, 290],
  bounds: ZONE_BOUNDS.D,
  areas: [
    { id: 'sanmon', rect: [6, 92, 22, 114], layer: 'sanmon' },
    { id: 'lanes', rect: [-21, 106, 13, 148], layer: 'ground' },
  ],
  elements: zoneD(),
  art: artD,
  deckArt: { sanmon: deckSanmon },
  serve: { kind: 'kick', at: [6, 72], vel: [30, -30] },
  tour: [
    {
      focus: [0, 128],
      radius: 13,
      title: '青葉の笛',
      text: '最上方「青」（竹）「葉」「笛」三條滾道全部點亮；沿外側繞上拱頂的球會落進滾道。每按一次打把，亮燈就左右輪轉一格：把暗的那條轉到球會落下的地方。',
      shot: { flipper: 'L', at: 0.35, target: 'fue' },
    },
    {
      focus: [-8, 75],
      radius: 13,
      title: '山道',
      text: '三燈全亮後，射上左邊的斜坡「山道」。球落在高台「山門」上，滾進「寺」。',
      shot: { flipper: 'R', at: 0.5, target: 'tera' },
    },
    {
      focus: [22, 50],
      radius: 10,
      title: '下山道',
      text: '「寺」還沒亮，球會沿右邊的下山道落到右上打把；從這裡能把球送回左上那組鐘，在鐘之間彈開。',
      shot: { flipper: 'UR', at: 0.85, target: 'k2' },
    },
    {
      focus: [-14, 112],
      radius: 11,
      title: '抜け道',
      text: '三口鐘中間有一口井。掉進去的球從檯面底下穿過，在「山道」入口冒出來、直接衝上山道。三口鐘都響過，上方會吹起「松風」，把球留在滾道與鐘附近。',
    },
  ],
  async onEnter(api) {
    for (const id of LANES) api.lamp(id, 'off');
    api.lamp('tera', 'off');
    api.lamp('nuke', 'on');
    api.flags.bells = [];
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
    if (ev.type === 'bumper' && BELLS.includes(ev.id) && !api.isOpen('matsukaze')) {
      const bells = api.flags.bells as string[];
      if (!bells.includes(ev.id)) bells.push(ev.id);
      if (bells.length === BELLS.length) {
        api.flags.bells = [];
        api.setOpen('matsukaze', true);
        api.toast('三口鐘都響了：松風吹起');
        api.sound('wind');
        api.after(WIND_TIME, () => api.setOpen('matsukaze', false));
      }
    }
    if (ev.type === 'hole' && ev.id === 'nuke') api.toast('抜け道：從山道入口衝出');
    if (ev.type === 'rollover' && LANES.includes(ev.id)) {
      api.lamp(ev.id, 'on');
      if (LANES.every((id) => api.lampState(id) === 'on') && api.lampState('tera') === 'off') {
        api.lamp('tera', 'blink');
        void api.spotlight({
          title: '青葉の笛',
          text: '「青」「葉」「笛」三燈全亮：笛聲引路，山門後的「寺」亮了。射上左邊的「山道」，輕輕送進「寺」。',
        });
      }
    }
    if (ev.type === 'saucer' && ev.id === 'tera') {
      if (api.lampState('tera') !== 'blink') {
        api.toast('先點亮「青」「葉」「笛」');
        return;
      }
      api.lamp('tera', 'on');
      api.score(50000);
      void (async () => {
        await api.spotlight({ title: '入寺', text: '球登上「山道」、越過山門，輕輕落進「寺」：熊谷決定放下弓矢。', focus: 'tera' });
        api.ending('rensho');
      })();
    }
  },
};

export const atsumoriTable: TableDef = {
  id: 'atsumori',
  title: '敦盛最期',
  subtitle: '平家物語 卷第九',
  titleEn: 'Pinball',
  theme: {
    css: 'theme-atsumori',
    background: '#15100c',
    cabinet: { src: 'art/cabinet.webp', color: '#2a1a12', tile: 36 },
    mats: { wall: '#1a1210', trim: '#d4a548', rubber: '#f1ebe0', sling: '#b3342a' },
    vortex: 'art/uzu.webp',
  },
  endingLabels: { rensho: '蓮生', flee: '出奔', punish: '軍法', hide: '首なき功名' },
  gameOver: { title: '力盡き', body: ['三球皆失。從這一段重新來過。'], button: '重來此段' },
  portraits: ['atsumori', 'allies', 'flute', 'rensho', 'flee', 'punish', 'hide'],
  zones: [zA, zB, zC, zD],
  start: 'A',
  balls: 3,
  // 手機實測球太快、難瞄：整體放慢到 0.8 倍（軌跡與可達性測試不受影響）
  timeScale: 0.8,
  intro: CARDS.intro,
  rails: [
    // 「組討」在 A 左上的高台：鐵軌從高台往上、沿 B 左側落到 B 的出球點
    { from: 'A', to: 'B', start: [-13, 112, 9], via: [[-14, 135, 18], [-31, 160, 20], [-31, 235, 18], [-24, 248, 12]] },
    { from: 'B', to: 'C', start: [0, 255, 8], via: [[0, 262, 14], [-28, 272, 16], [-58, 300, 18], [-58, 360, 16], [-44, 372, 12]] },
    { from: 'B', to: 'D', start: [0, 255, 8], via: [[0, 262, 14], [28, 272, 16], [58, 300, 18], [58, 360, 16], [40, 364, 12]] },
  ],
  endings: ENDINGS,
};
