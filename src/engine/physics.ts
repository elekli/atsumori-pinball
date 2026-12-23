import RAPIER from '@dimforge/rapier2d-compat';
import { BALL_R } from './frame';
import { MATERIALS, NORMAL_G, type Material } from './materials';
import type { ElementSpec, GameEvent, V } from './types';

// 單一 Rapier 2D 世界，裝下整張版面所有區塊（各區塊在空間上互不相連，
// 區塊之間靠鐵軌（rail）以腳本動畫移動球）。

export const DT = 1 / 240;
/** cm/s²，約為真實 6.5° 傾角的 1.5 倍。球在滾動時只有 5/7 用在平移（見 applyRolling），等效約 118 */
export const GRAVITY = 165;
export const MAX_SPEED = 620;
/** 斜坡上「坡度 1」對應的沿坡減速度（cm/s²）：坡度 0.2 的斜坡約減速 120 */
export const SLOPE_G = 600;
/**
 * 預設檯面（漆面，μ = 0.075）的滑動摩擦減速度（cm/s²，μ × 檯面法向重力，法向重力已乘上與 GRAVITY 相同的 1.5 倍）。
 * 2D 剛體模擬只有平移，沒有「球在檯面上滾」的那個轉動；見 Physics.roll。其他材質見 materials.ts。
 */
export const ROLL_FRICTION = MATERIALS.lacquer.mu * NORMAL_G;

export type Rapier = typeof RAPIER;

let rapierReady: Promise<void> | null = null;
export function initRapier(): Promise<void> {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

export interface FlipperRT {
  key: string; // zone:id
  zone: string;
  side: 'left' | 'right';
  pivot: V;
  length: number;
  r0: number;
  r1: number;
  restRad: number;
  upRad: number;
  angle: number; // 目前世界角度（rad）
  body: RAPIER.RigidBody;
  active: boolean;
  /** 所在層的 key（zone:layer） */
  layer: string;
}

/** 一層檯面：地面、斜坡或高台。碰撞分組用 index（每區塊內 0..15） */
export interface LayerRT {
  key: string; // zone:id
  zone: string;
  id: string;
  index: number;
  kind: 'ground' | 'ramp' | 'deck';
  /** 高台高度（地面 0；斜坡看 ramp.heights） */
  z: number;
  ramp?: RampRT;
  /** 高台外框（世界座標）：球掉出外框就落到底下那一層 */
  outline?: V[];
  /** 這一層沒有材質區時的檯面材質 */
  floor: Material;
}

/** 材質區（世界座標） */
interface SurfaceRT {
  layer: string; // layer key
  points: V[];
  box: [number, number, number, number];
  material: Material;
}

export function inside(poly: V[], p: V): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** 折線從頭取到沿線距離 upTo（與 path 同參數化，給平移後的護欄用） */
function headOf(side: V[], cum: number[], upTo: number): V[] {
  const out: V[] = [side[0]];
  for (let i = 1; i < side.length; i++) {
    if (cum[i] >= upTo) {
      const u = (upTo - cum[i - 1]) / (cum[i] - cum[i - 1]);
      out.push([side[i - 1][0] + (side[i][0] - side[i - 1][0]) * u, side[i - 1][1] + (side[i][1] - side[i - 1][1]) * u]);
      return out;
    }
    out.push(side[i]);
  }
  return out;
}

export interface RampRT {
  path: V[]; // 世界座標
  cum: number[]; // 每點累積長度
  len: number;
  heights: number[];
  width: number;
  from: string; // layer key
  to: string;
}

/** 點投影到折線：回傳沿線距離 s、側向距離 lat、切線 */
export function projectPath(path: V[], cum: number[], p: V): { s: number; lat: number; t: V; seg: number } {
  let best = { s: 0, lat: Infinity, t: [1, 0] as V, seg: 0, d: Infinity };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    const t: V = [dx / l, dy / l];
    let u = (p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1];
    const first = i === 0;
    const last = i === path.length - 2;
    // 端點外延（判斷是否已出入口／出口）
    const uc = Math.min(Math.max(u, first ? -Infinity : 0), last ? Infinity : l);
    const qx = a[0] + t[0] * uc;
    const qy = a[1] + t[1] * uc;
    const d = Math.hypot(p[0] - qx, p[1] - qy);
    if (d < best.d) {
      const lat = (p[0] - a[0]) * -t[1] + (p[1] - a[1]) * t[0];
      u = uc;
      best = { s: cum[i] + u, lat, t, seg: i, d };
    }
  }
  return { s: best.s, lat: best.lat, t: best.t, seg: best.seg };
}

export function rampHeight(r: { cum: number[]; heights: number[] }, s: number): number {
  const { cum, heights } = r;
  if (s <= 0) return heights[0];
  for (let i = 1; i < cum.length; i++) {
    if (s <= cum[i]) {
      const u = (s - cum[i - 1]) / (cum[i] - cum[i - 1]);
      return heights[i - 1] + (heights[i] - heights[i - 1]) * u;
    }
  }
  return heights[heights.length - 1];
}

export function cumulative(path: V[]): number[] {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  return cum;
}

/** 折線左右平移（斜接）：回傳 [左, 右] 兩條 */
export function offsetPath(path: V[], half: number): [V[], V[]] {
  const L: V[] = [];
  const R: V[] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(i - 1, 0)];
    const b = path[Math.min(i + 1, path.length - 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    let n: V = [-dy / l, dx / l];
    // 斜接長度補償
    if (i > 0 && i < path.length - 1) {
      const t1 = norm2([path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]]);
      const n1: V = [-t1[1], t1[0]];
      const k = 1 / Math.max(0.5, n[0] * n1[0] + n[1] * n1[1]);
      n = [n[0] * k, n[1] * k];
    }
    L.push([path[i][0] + n[0] * half, path[i][1] + n[1] * half]);
    R.push([path[i][0] - n[0] * half, path[i][1] - n[1] * half]);
  }
  return [L, R];
}

function norm2(v: V): V {
  const l = Math.hypot(v[0], v[1]);
  return [v[0] / l, v[1] / l];
}

const groups = (layerIndex: number) => ((1 << layerIndex) << 16) | 0xffff;
const ballGroups = (layerIndex: number) => (0xffff << 16) | (1 << layerIndex);

export interface ElementRT {
  key: string;
  zone: string;
  spec: ElementSpec;
  origin: V;
  colliders: RAPIER.Collider[];
  /** 倒靶是否已倒下 */
  down?: boolean;
  /** 最近一次被擊中的時間（視覺閃光用） */
  hitAt?: number;
  /** 彈弓反彈面（世界座標） */
  face?: { a: V; b: V; n: V };
  /** standup/drop/spinner 的法向量（世界） */
  normal?: V;
  /** spinner 最近一次被穿過時的速度（cm/s，繪圖用） */
  spinSpeed?: number;
  /** 洞、漩渦、氣流是否打開 */
  open?: boolean;
}

export interface PhysicsHit {
  el: ElementRT;
  ev: GameEvent;
}

const W = (o: V, p: V): V => [o[0] + p[0], o[1] + p[1]];
const deg = (d: number) => (d * Math.PI) / 180;

export class Physics {
  world: RAPIER.World;
  queue: RAPIER.EventQueue;
  ball: RAPIER.RigidBody;
  ballCollider: RAPIER.Collider;
  flippers: FlipperRT[] = [];
  elements: ElementRT[] = [];
  byHandle = new Map<number, ElementRT>();
  /** 會對球施力的機關：漩渦、氣流 */
  fields: ElementRT[] = [];
  /** 檯面材質區（依加入順序，後面的優先） */
  surfaces: SurfaceRT[] = [];
  input = { left: false, right: false };
  time = 0;
  layers = new Map<string, LayerRT>();
  /** 球目前所在層 */
  ballLayer: LayerRT | null = null;
  private prevVel: V = [0, 0];
  private prevPos: V = [0, 0];
  /**
   * 球「滾動」對應的速度（球心若純滾不滑時的速度，= ω × r）。
   * 撞牆、打把、bumper 只改變平移速度，不改變這個轉動；兩者不一致就是在打滑，
   * 檯面摩擦會把它們拉到同一個滾動速度。正面撞牆的球因此帶著往前的轉動彈回，
   * 很快就被自己的轉動煞住，不會原速彈回來（實體機台的「死球」手感）。
   */
  roll: V = [0, 0];

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -GRAVITY });
    this.world.timestep = DT;
    this.world.integrationParameters.numSolverIterations = 8;
    this.queue = new RAPIER.EventQueue(true);
    const bd = RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setTranslation(0, -50).setCanSleep(false);
    this.ball = this.world.createRigidBody(bd);
    this.ballCollider = this.world.createCollider(
      RAPIER.ColliderDesc.ball(BALL_R)
        .setDensity(1)
        .setRestitution(0.35)
        .setFriction(0.08)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      this.ball,
    );
    this.ball.setAngularDamping(1.5);
  }

  addZone(zone: string, origin: V, specs: ElementSpec[]): void {
    // 先登記每一層，機關才知道自己的碰撞分組
    const add = (id: string, kind: LayerRT['kind'], z: number, floor = MATERIALS.lacquer): LayerRT => {
      const index = [...this.layers.values()].filter((l) => l.zone === zone).length;
      if (index > 15) throw new Error(`zone ${zone}: too many layers`);
      const l: LayerRT = { key: `${zone}:${id}`, zone, id, index, kind, z, floor };
      this.layers.set(l.key, l);
      return l;
    };
    const ground = add('ground', 'ground', 0);
    if (!this.ballLayer) this.setBallLayer(ground);
    for (const s of specs) {
      if (s.kind === 'deck') add(s.id, 'deck', s.z, MATERIALS[s.material ?? 'lacquer']).outline = s.outline.map((p) => W(origin, p));
      if (s.kind === 'ramp') {
        const path = s.path.map((p) => W(origin, p));
        const cum = cumulative(path);
        add(s.id, 'ramp', 0).ramp = {
          path,
          cum,
          len: cum[cum.length - 1],
          heights: s.heights,
          width: s.width,
          from: `${zone}:${s.from ?? 'ground'}`,
          to: `${zone}:${s.to ?? 'ground'}`,
        };
      }
    }
    for (const spec of specs) this.addElement(zone, origin, spec);
  }

  layerOf(zone: string, id = 'ground'): LayerRT {
    const l = this.layers.get(`${zone}:${id}`);
    if (!l) throw new Error(`unknown layer ${zone}:${id}`);
    return l;
  }

  setBallLayer(l: LayerRT): void {
    this.ballLayer = l;
    this.ballCollider.setCollisionGroups(ballGroups(l.index));
  }

  /** 球離檯面的高度（球心 z） */
  ballHeight(): number {
    const l = this.ballLayer;
    if (!l) return BALL_R;
    if (l.kind === 'ramp') {
      const r = l.ramp!;
      return BALL_R + rampHeight(r, projectPath(r.path, r.cum, this.ballPos()).s);
    }
    return BALL_R + l.z;
  }

  private fixed(desc: RAPIER.ColliderDesc, el: ElementRT, restitution = 0.45, friction = 0.05): RAPIER.Collider {
    desc.setRestitution(restitution).setFriction(friction);
    desc.setCollisionGroups(groups(this.layerOf(el.zone, el.spec.layer).index));
    const c = this.world.createCollider(desc);
    el.colliders.push(c);
    this.byHandle.set(c.handle, el);
    return c;
  }

  private addElement(zone: string, origin: V, spec: ElementSpec): void {
    const key = `${zone}:${'id' in spec && spec.id ? spec.id : `${spec.kind}${this.elements.length}`}`;
    const el: ElementRT = { key, zone, spec, origin, colliders: [] };
    this.elements.push(el);
    switch (spec.kind) {
      case 'wall': {
        const pts = spec.points.map((p) => W(origin, p));
        if (spec.closed) pts.push(pts[0]);
        const arr = new Float32Array(pts.flat());
        this.fixed(RAPIER.ColliderDesc.polyline(arr), el, spec.restitution ?? MATERIALS[spec.material ?? 'lacquer'].e);
        break;
      }
      case 'post': {
        const [x, y] = W(origin, spec.at);
        this.fixed(RAPIER.ColliderDesc.ball(spec.r).setTranslation(x, y), el, spec.restitution ?? MATERIALS[spec.material ?? 'rubber'].e);
        break;
      }
      case 'bumper': {
        const [x, y] = W(origin, spec.at);
        this.fixed(
          RAPIER.ColliderDesc.ball(spec.r).setTranslation(x, y).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          el,
          0.5,
        );
        break;
      }
      case 'sling': {
        const tri = spec.tri.map((p) => W(origin, p)) as [V, V, V];
        const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(tri.flat()));
        if (!hull) throw new Error(`bad sling ${key}`);
        this.fixed(hull.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), el, 0.55);
        const a = tri[spec.face[0]];
        const b = tri[spec.face[1]];
        const third = tri[3 - spec.face[0] - spec.face[1]];
        const d = [b[0] - a[0], b[1] - a[1]];
        const l = Math.hypot(d[0], d[1]);
        let n: V = [-d[1] / l, d[0] / l];
        if ((third[0] - a[0]) * n[0] + (third[1] - a[1]) * n[1] > 0) n = [-n[0], -n[1]];
        el.face = { a, b, n };
        break;
      }
      case 'target':
      case 'drop': {
        const [x, y] = W(origin, spec.at);
        const f = deg(spec.facing);
        el.normal = [Math.cos(f), Math.sin(f)];
        const desc = RAPIER.ColliderDesc.cuboid(0.5, spec.w / 2)
          .setTranslation(x, y)
          .setRotation(f)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
        this.fixed(desc, el, spec.kind === 'target' ? 0.35 : 0.25);
        el.down = false;
        break;
      }
      case 'rollover': {
        const [x, y] = W(origin, spec.at);
        this.fixed(
          RAPIER.ColliderDesc.ball(spec.r).setTranslation(x, y).setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          el,
        );
        break;
      }
      case 'spinner': {
        const [x, y] = W(origin, spec.at);
        const f = deg(spec.facing);
        el.normal = [Math.cos(f), Math.sin(f)];
        this.fixed(
          RAPIER.ColliderDesc.cuboid(0.3, spec.w / 2)
            .setTranslation(x, y)
            .setRotation(f)
            .setSensor(true)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          el,
        );
        break;
      }
      case 'saucer': {
        const [x, y] = W(origin, spec.at);
        this.fixed(
          RAPIER.ColliderDesc.ball(spec.r * 0.55).setTranslation(x, y).setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          el,
        );
        break;
      }
      case 'hole': {
        const [x, y] = W(origin, spec.at);
        this.fixed(
          RAPIER.ColliderDesc.ball(spec.r * 0.6).setTranslation(x, y).setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          el,
        );
        if (spec.vortex) this.fields.push(el);
        this.setOpen(el, !spec.closed);
        break;
      }
      case 'wind':
        this.fields.push(el);
        el.open = !spec.closed;
        break;
      case 'drain': {
        const [x0, y0, x1, y1] = spec.rect;
        const [cx, cy] = W(origin, [(x0 + x1) / 2, (y0 + y1) / 2]);
        this.fixed(
          RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2)
            .setTranslation(cx, cy)
            .setSensor(true)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          el,
        );
        break;
      }
      case 'plunger': {
        const [x0, x1] = spec.lane;
        const [cx, cy] = W(origin, [(x0 + x1) / 2, spec.restY - 0.5]);
        this.fixed(RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, 0.5).setTranslation(cx, cy), el, 0.1, 0.3);
        const gate = this.fixed(
          RAPIER.ColliderDesc.segment({ x: W(origin, spec.gate[0])[0], y: W(origin, spec.gate[0])[1] }, {
            x: W(origin, spec.gate[1])[0],
            y: W(origin, spec.gate[1])[1],
          }),
          el,
          0.2,
        );
        gate.setEnabled(false);
        break;
      }
      case 'flipper': {
        const pivot = W(origin, spec.pivot);
        const r0 = spec.r0 ?? 1.1;
        const r1 = spec.r1 ?? 0.6;
        const mirror = spec.side === 'right';
        const restRad = mirror ? Math.PI - deg(spec.rest) : deg(spec.rest);
        const upRad = mirror ? Math.PI - deg(spec.up) : deg(spec.up);
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pivot[0], pivot[1]).setRotation(restRad),
        );
        const pts: number[] = [];
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          pts.push(r0 * Math.cos(a), r0 * Math.sin(a));
          pts.push(spec.length + r1 * Math.cos(a), r1 * Math.sin(a));
        }
        const flLayer = this.layerOf(zone, spec.layer);
        const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts))!
          .setRestitution(0.25)
          .setFriction(0.35)
          .setCollisionGroups(groups(flLayer.index));
        const c = this.world.createCollider(desc, body);
        el.colliders.push(c);
        this.byHandle.set(c.handle, el);
        this.flippers.push({
          key,
          zone,
          side: spec.side,
          pivot,
          length: spec.length,
          r0,
          r1,
          restRad,
          upRad,
          angle: restRad,
          body,
          active: false,
          layer: flLayer.key,
        });
        break;
      }
      case 'ramp': {
        const r = this.layerOf(zone, spec.id).ramp!;
        const [L, R] = offsetPath(r.path, spec.width / 2);
        const g = groups(this.layerOf(zone, spec.id).index);
        // 入口那一小段護欄也立在出發層上：從側面來的球會被擋，只能從正面進
        const fromG = groups(this.layers.get(r.from)!.index);
        const head = Math.min(4, r.len);
        for (const side of [L, R]) {
          for (const [pts, grp] of [[side, g], [headOf(side, r.cum, head), fromG]] as const) {
            const c = this.world.createCollider(
              RAPIER.ColliderDesc.polyline(new Float32Array(pts.flat())).setRestitution(0.3).setFriction(0.02).setCollisionGroups(grp),
            );
            el.colliders.push(c);
            this.byHandle.set(c.handle, el);
          }
        }
        break;
      }
      case 'surface': {
        const pts = spec.points.map((p) => W(origin, p));
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        this.surfaces.push({
          layer: this.layerOf(zone, spec.layer).key,
          points: pts,
          box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
          material: MATERIALS[spec.material],
        });
        break;
      }
      case 'deck':
      case 'lamp':
        break;
    }
  }

  element(zone: string, id: string): ElementRT | undefined {
    return this.elements.find((e) => e.key === `${zone}:${id}`);
  }

  setDrop(el: ElementRT, down: boolean): void {
    el.down = down;
    for (const c of el.colliders) c.setEnabled(!down);
  }

  /** 打開／關上洞、漩渦、氣流（關上的洞球會滾過去） */
  setOpen(el: ElementRT, open: boolean): void {
    el.open = open;
    if (el.spec.kind === 'hole') for (const c of el.colliders) c.setEnabled(open);
  }

  setGate(el: ElementRT, on: boolean): void {
    // plunger 的第二個 collider 是閘
    el.colliders[1]?.setEnabled(on);
  }

  private updateFlippers(dt: number): void {
    for (const f of this.flippers) {
      const pressed = f.side === 'left' ? this.input.left : this.input.right;
      const target = pressed ? f.upRad : f.restRad;
      const speed = pressed ? 40 : 22; // rad/s
      const diff = target - f.angle;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
      f.angle += step;
      f.active = pressed;
      f.body.setNextKinematicRotation(f.angle);
    }
  }

  /** 推進一個固定步長，回傳這一步發生的碰撞事件 */
  step(): PhysicsHit[] {
    this.updateFlippers(DT);
    this.applySlope();
    this.applyFields();
    this.applyRolling();
    const v0 = this.ball.linvel();
    this.prevVel = [v0.x, v0.y];
    this.prevPos = this.ballPos();
    this.world.step(this.queue);
    this.updateLayer();
    this.time += DT;
    const hits: PhysicsHit[] = [];
    const bh = this.ballCollider.handle;
    this.queue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const other = h1 === bh ? h2 : h2 === bh ? h1 : -1;
      if (other < 0) return;
      const el = this.byHandle.get(other);
      if (!el) return;
      const h = this.onContact(el);
      if (h) hits.push(h);
    });
    // 限速
    const v = this.ball.linvel();
    const s = Math.hypot(v.x, v.y);
    if (s > MAX_SPEED) this.ball.setLinvel({ x: (v.x / s) * MAX_SPEED, y: (v.y / s) * MAX_SPEED }, true);
    const rs = Math.hypot(this.roll[0], this.roll[1]);
    if (rs > MAX_SPEED) this.roll = [(this.roll[0] / rs) * MAX_SPEED, (this.roll[1] / rs) * MAX_SPEED];
    return hits;
  }

  /**
   * 滾動與打滑：平移速度 v 與滾動速度 u 不同時，摩擦力 μmg 沿 v−u 的反方向作用。
   * 實心球 I = 2/5·mr²，所以同一個摩擦力讓 v 減 a·dt、讓 u 增 5/2·a·dt，
   * 兩者差距每步縮小 7/2·a·dt；追上時一起變成 (5v + 2u)/7 的純滾動。
   * 純滾動時重力只有 5/7 用在平移（其餘轉成轉動），等效重力 ≈ 118 cm/s²。
   */
  private applyRolling(): void {
    if (!this.ball.isDynamic()) return;
    const m = this.floorMaterial();
    const v = this.ball.linvel();
    const sx = v.x - this.roll[0];
    const sy = v.y - this.roll[1];
    const slip = Math.hypot(sx, sy);
    const a = m.mu * NORMAL_G * DT;
    let vx: number;
    let vy: number;
    if (slip <= a * 3.5) {
      vx = (5 * v.x + 2 * this.roll[0]) / 7;
      vy = (5 * v.y + 2 * this.roll[1]) / 7;
      this.roll = [vx, vy];
    } else {
      const nx = sx / slip;
      const ny = sy / slip;
      vx = v.x - nx * a;
      vy = v.y - ny * a;
      this.roll = [this.roll[0] + nx * a * 2.5, this.roll[1] + ny * a * 2.5];
    }
    // 滾動阻力：地毯的毛、紙板的凹陷把滾動中的球慢慢煞住（平移與滾動一起減）
    if (m.crr > 0) {
      const rr = m.crr * NORMAL_G * DT;
      const s = Math.hypot(vx, vy);
      const k = s > rr ? (s - rr) / s : 0;
      vx *= k;
      vy *= k;
      const rs = Math.hypot(this.roll[0], this.roll[1]);
      const kr = rs > rr ? (rs - rr) / rs : 0;
      this.roll = [this.roll[0] * kr, this.roll[1] * kr];
    }
    this.ball.setLinvel({ x: vx, y: vy }, true);
  }

  /** 球底下的檯面材質：所在層上最後加入、包含球心的材質區，沒有就是這一層的預設 */
  floorMaterial(): Material {
    const l = this.ballLayer;
    if (!l) return MATERIALS.lacquer;
    const p = this.ballPos();
    for (let i = this.surfaces.length - 1; i >= 0; i--) {
      const s = this.surfaces[i];
      if (s.layer !== l.key) continue;
      if (p[0] < s.box[0] || p[0] > s.box[2] || p[1] < s.box[1] || p[1] > s.box[3]) continue;
      if (inside(s.points, p)) return s.material;
    }
    return l.floor;
  }

  /**
   * 漩渦與氣流。漩渦是檯面上下陷的碗：沿坡往中心滾，等於同時改變平移與滾動速度（不打滑）；
   * 再加上繞中心的旋轉與阻尼，球會繞幾圈後沉進中心的洞。
   * 氣流吹在球上（不經過檯面），只改平移速度，滾動摩擦會再把它拉回滾動。
   */
  private applyFields(): void {
    const l = this.ballLayer;
    if (!l || !this.ball.isDynamic() || !this.fields.length) return;
    const [px, py] = this.ballPos();
    for (const el of this.fields) {
      if (!el.open || el.zone !== l.zone || (el.spec.layer ?? 'ground') !== l.id) continue;
      const v = this.ball.linvel();
      const s = el.spec;
      if (s.kind === 'hole' && s.vortex) {
        const [cx, cy] = W(el.origin, s.at);
        const dx = cx - px;
        const dy = cy - py;
        const d = Math.hypot(dx, dy);
        if (d >= s.vortex.r || d < 1e-3) continue;
        const k = 1 - d / s.vortex.r;
        const nx = dx / d;
        const ny = dy / d;
        const ain = s.vortex.pull * (0.35 + 0.65 * k);
        const at = s.vortex.swirl * k;
        // 往外跑的速度分量多扣一些：球不會被甩出去
        const out = Math.max(0, -(v.x * nx + v.y * ny));
        const damp = Math.exp(-DT * (1.5 + 4 * k));
        const ax = (nx * ain - ny * at) * DT + nx * out * (1 - damp);
        const ay = (ny * ain + nx * at) * DT + ny * out * (1 - damp);
        const vx = (v.x + ax) * damp;
        const vy = (v.y + ay) * damp;
        this.roll = [this.roll[0] + (vx - v.x), this.roll[1] + (vy - v.y)];
        this.ball.setLinvel({ x: vx, y: vy }, true);
      } else if (s.kind === 'wind') {
        const [x0, y0, x1, y1] = s.rect;
        const lx = px - el.origin[0];
        const ly = py - el.origin[1];
        if (lx < x0 || lx > x1 || ly < y0 || ly > y1) continue;
        const t = this.time;
        // 確定性的陣風：幾個不同頻率的正弦疊起來（同一時間、同一位置的風一樣，測試可重現）
        const gx = Math.sin(1.3 * t + 0.21 * ly) + 0.6 * Math.sin(3.7 * t + 1.9 + 0.13 * lx);
        const gy = Math.cos(1.1 * t + 0.17 * lx) + 0.6 * Math.sin(2.9 * t + 0.7 + 0.11 * ly);
        const ax = (s.force[0] + (s.gust * gx) / 1.6) * DT;
        const ay = (s.force[1] + (s.gust * gy) / 1.6) * DT;
        this.ball.setLinvel({ x: v.x + ax, y: v.y + ay }, true);
      }
    }
  }

  /** 斜坡上的沿坡重力 */
  private applySlope(): void {
    const l = this.ballLayer;
    if (!l?.ramp || !this.ball.isDynamic()) return;
    const r = l.ramp;
    const { s, t } = projectPath(r.path, r.cum, this.ballPos());
    const ds = 0.5;
    const slope = (rampHeight(r, s + ds) - rampHeight(r, s - ds)) / (2 * ds);
    const v = this.ball.linvel();
    const a = -SLOPE_G * slope * DT;
    this.ball.setLinvel({ x: v.x + t[0] * a, y: v.y + t[1] * a }, true);
  }

  /** 進出斜坡：穿過入口就上坡；滾回入口外就回原層；走完就進到目的層 */
  private updateLayer(): void {
    const l = this.ballLayer;
    if (!l || !this.ball.isDynamic()) return;
    const p = this.ballPos();
    if (l.ramp) {
      const r = l.ramp;
      const { s } = projectPath(r.path, r.cum, p);
      if (s < -BALL_R * 0.5) this.setBallLayer(this.layers.get(r.from)!);
      else if (s > r.len) this.setBallLayer(this.layers.get(r.to)!);
      return;
    }
    // 高台上：從斜坡出口倒退回去就順著斜坡滾下；掉出外框就落回地面
    if (l.kind === 'deck') {
      for (const cand of this.layers.values()) {
        const r = cand.ramp;
        if (!r || r.to !== l.key) continue;
        const { s, lat } = projectPath(r.path, r.cum, p);
        const { s: s0 } = projectPath(r.path, r.cum, this.prevPos);
        if (s0 > r.len && s <= r.len && Math.abs(lat) < r.width / 2) {
          this.setBallLayer(cand);
          return;
        }
      }
      if (l.outline && !inside(l.outline, p)) {
        this.setBallLayer(this.layerBelow(l, p));
        return;
      }
    }
    for (const cand of this.layers.values()) {
      const r = cand.ramp;
      if (!r || r.from !== l.key) continue;
      const a = r.path[0];
      const b = r.path[1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t: V = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const s0 = (this.prevPos[0] - a[0]) * t[0] + (this.prevPos[1] - a[1]) * t[1];
      const s1 = (p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1];
      const lat = (p[0] - a[0]) * -t[1] + (p[1] - a[1]) * t[0];
      if (s0 < 0 && s1 >= 0 && Math.abs(lat) < r.width / 2) {
        this.setBallLayer(cand);
        return;
      }
    }
  }

  /** 從高台 l 掉出去時落到哪一層：底下比它低、外框包含 p 的高台中最高的那座；都沒有就是地面 */
  layerBelow(l: LayerRT, p: V): LayerRT {
    let best = this.layerOf(l.zone);
    for (const c of this.layers.values()) {
      if (c.zone !== l.zone || c.kind !== 'deck' || c.z >= l.z || c.z <= best.z) continue;
      if (c.outline && inside(c.outline, p)) best = c;
    }
    return best;
  }

  /** 釋放 Rapier 世界（導覽模擬用完即丟的世界要呼叫） */
  free(): void {
    this.queue.free();
    this.world.free();
  }

  ballPos(): V {
    const t = this.ball.translation();
    return [t.x, t.y];
  }

  private kick(n: V, strength: number): void {
    const v = this.ball.linvel();
    const vn = v.x * n[0] + v.y * n[1];
    const out = Math.max(strength, Math.abs(vn) * 0.5 + strength * 0.6);
    this.ball.setLinvel({ x: v.x - n[0] * vn + n[0] * out, y: v.y - n[1] * vn + n[1] * out }, true);
  }

  private onContact(el: ElementRT): PhysicsHit | null {
    const spec = el.spec;
    const id = spec.kind !== 'wall' && spec.kind !== 'post' ? spec.id : '';
    const p = this.ballPos();
    switch (spec.kind) {
      case 'bumper': {
        const c = W(el.origin, spec.at);
        const d: V = [p[0] - c[0], p[1] - c[1]];
        const l = Math.hypot(d[0], d[1]) || 1;
        this.kick([d[0] / l, d[1] / l], 150);
        el.hitAt = this.time;
        return { el, ev: { type: 'bumper', id } };
      }
      case 'sling': {
        const f = el.face!;
        const rel: V = [p[0] - f.a[0], p[1] - f.a[1]];
        const dist = rel[0] * f.n[0] + rel[1] * f.n[1];
        const ab: V = [f.b[0] - f.a[0], f.b[1] - f.a[1]];
        const t = (rel[0] * ab[0] + rel[1] * ab[1]) / (ab[0] ** 2 + ab[1] ** 2);
        if (dist > 0 && t > 0.08 && t < 0.92) {
          this.kick(f.n, 135);
          el.hitAt = this.time;
          return { el, ev: { type: 'sling', id } };
        }
        return null;
      }
      case 'target':
      case 'drop': {
        const n = el.normal!;
        const c = W(el.origin, spec.at);
        // 只算正面擊中，且要有一定速度
        const side = (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1];
        const approach = -(this.prevVel[0] * n[0] + this.prevVel[1] * n[1]);
        if (side <= 0 || approach < 18) return null;
        el.hitAt = this.time;
        if (spec.kind === 'drop') {
          if (el.down) return null;
          this.setDrop(el, true);
          return { el, ev: { type: 'drop', id, bank: spec.bank } };
        }
        return { el, ev: { type: 'hit', id } };
      }
      case 'rollover':
        el.hitAt = this.time;
        return { el, ev: { type: 'rollover', id } };
      case 'spinner': {
        const v = this.ball.linvel();
        const n = el.normal!;
        const through = Math.abs(v.x * n[0] + v.y * n[1]);
        el.hitAt = this.time;
        el.spinSpeed = through;
        const turns = Math.min(12, Math.round(through / 22));
        return turns > 0 ? { el, ev: { type: 'spin', id, turns } } : null;
      }
      case 'saucer':
        return { el, ev: { type: 'saucer', id } };
      case 'hole':
        return el.open ? { el, ev: { type: 'hole', id } } : null;
      case 'drain':
        return { el, ev: { type: 'hit', id: '__drain' } };
      default:
        return null;
    }
  }

  /** 讓球脫離物理（被托盤吸住或走鐵軌） */
  hold(at?: V): void {
    this.ball.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    this.ball.setLinvel({ x: 0, y: 0 }, true);
    this.roll = [0, 0];
    if (at) this.ball.setTranslation({ x: at[0], y: at[1] }, true);
  }

  moveHeld(at: V): void {
    this.ball.setNextKinematicTranslation({ x: at[0], y: at[1] });
  }

  /** 放出球；layer 指定所在層（預設不變） */
  release(at: V, vel: V, layer?: LayerRT): void {
    if (layer) this.setBallLayer(layer);
    this.ball.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.ball.setTranslation({ x: at[0], y: at[1] }, true);
    this.prevPos = at;
    this.ball.setLinvel({ x: vel[0], y: vel[1] }, true);
    this.ball.setAngvel(0, true);
    // 出球、托盤彈出都當作已在滾動（這些速度是直接調出來的，不再額外打滑損失）
    this.roll = [vel[0], vel[1]];
  }

  isHeld(): boolean {
    return !this.ball.isDynamic();
  }
}
