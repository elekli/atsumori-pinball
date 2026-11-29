import RAPIER from '@dimforge/rapier2d-compat';
import { BALL_R } from './frame';
import type { ElementSpec, GameEvent, V } from './types';

// 單一 Rapier 2D 世界，裝下整張版面所有區塊（各區塊在空間上互不相連，
// 區塊之間靠鐵軌（rail）以腳本動畫移動球）。

export const DT = 1 / 240;
export const GRAVITY = 165; // cm/s²，約為真實 6.5° 傾角的 1.5 倍，手機上手感較俐落
export const MAX_SPEED = 620;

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
}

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
  input = { left: false, right: false };
  time = 0;
  private prevVel: V = [0, 0];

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
    for (const spec of specs) this.addElement(zone, origin, spec);
  }

  private fixed(desc: RAPIER.ColliderDesc, el: ElementRT, restitution = 0.45, friction = 0.05): RAPIER.Collider {
    desc.setRestitution(restitution).setFriction(friction);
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
        this.fixed(RAPIER.ColliderDesc.polyline(arr), el, spec.restitution ?? 0.42);
        break;
      }
      case 'post': {
        const [x, y] = W(origin, spec.at);
        this.fixed(RAPIER.ColliderDesc.ball(spec.r).setTranslation(x, y), el, spec.restitution ?? 0.6);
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
        const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts))!.setRestitution(0.25).setFriction(0.35);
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
        });
        break;
      }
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
    const v0 = this.ball.linvel();
    this.prevVel = [v0.x, v0.y];
    this.world.step(this.queue);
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
    return hits;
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
    if (at) this.ball.setTranslation({ x: at[0], y: at[1] }, true);
  }

  moveHeld(at: V): void {
    this.ball.setNextKinematicTranslation({ x: at[0], y: at[1] });
  }

  release(at: V, vel: V): void {
    this.ball.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.ball.setTranslation({ x: at[0], y: at[1] }, true);
    this.ball.setLinvel({ x: vel[0], y: vel[1] }, true);
    this.ball.setAngvel(0, true);
  }

  isHeld(): boolean {
    return !this.ball.isDynamic();
  }
}
