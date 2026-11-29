import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALL_R } from '../engine/frame';
import { sampleRail, type Game } from '../engine/game';
import type { ElementRT, FlipperRT } from '../engine/physics';
import type { LampState, V, ZoneDef } from '../engine/types';
import { CameraRig, type Rect } from './camera';

const SERIF = '"Shippori Mincho B1", "Noto Serif TC", serif';
const WALL_H = 2.4;
const PX_PER_CM = 20;

interface LampVis {
  key: string;
  mat: THREE.MeshStandardMaterial;
  base: number;
}

interface FlashVis {
  el: ElementRT;
  mat: THREE.MeshStandardMaterial;
}

function labelTexture(label: string, bg: string, fg: string, size = 128, ring?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  g.fill();
  if (ring) {
    g.strokeStyle = ring;
    g.lineWidth = size * 0.06;
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - size * 0.08, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = fg;
  const fs = label.length > 1 ? size * 0.36 : size * 0.58;
  g.font = `800 ${fs}px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (label.length > 1) {
    [...label].forEach((ch, i) => g.fillText(ch, size / 2, size / 2 + (i - (label.length - 1) / 2) * fs * 1.02));
  } else g.fillText(label, size / 2, size / 2 + size * 0.03);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 機關 sprite（public/sprites/*.webp）：先畫文字當底，圖載入後裁成圓形蓋上去 */
function spriteTexture(sprite: string | undefined, label: string, bg: string, fg: string, ring: string): THREE.CanvasTexture {
  const t = labelTexture(label, bg, fg, 256, ring);
  if (!sprite) return t;
  const img = spriteImage(sprite);
  const paint = () => {
    const c = t.image as HTMLCanvasElement;
    const g = c.getContext('2d')!;
    const s = c.width;
    g.clearRect(0, 0, s, s);
    g.save();
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2 - 2, 0, Math.PI * 2);
    g.clip();
    // 生成圖的圓形大致貼齊外框，略放大以切掉外圍底色
    const k = 1.06;
    g.drawImage(img, (s - s * k) / 2, (s - s * k) / 2, s * k, s * k);
    g.restore();
    g.strokeStyle = ring;
    g.lineWidth = s * 0.045;
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2 - s * 0.03, 0, Math.PI * 2);
    g.stroke();
    t.needsUpdate = true;
  };
  // 載入失敗就保留文字版
  if (img.complete && img.naturalWidth) paint();
  else img.addEventListener('load', paint, { once: true });
  return t;
}

const spriteImages = new Map<string, HTMLImageElement>();
function spriteImage(id: string): HTMLImageElement {
  let img = spriteImages.get(id);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = `${import.meta.env.BASE_URL}sprites/${id}.webp`;
    spriteImages.set(id, img);
  }
  return img;
}

export class TableView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  rig: CameraRig;
  ball: THREE.Mesh;
  ballShadow: THREE.Mesh;
  flipperMeshes = new Map<FlipperRT, THREE.Object3D>();
  dropMeshes = new Map<ElementRT, THREE.Object3D>();
  plungerRod: THREE.Mesh | null = null;
  plungerRestY = 0;
  lamps: LampVis[] = [];
  flashes: FlashVis[] = [];
  spinners: { el: ElementRT; flap: THREE.Object3D; vel: number; seen: number }[] = [];
  overview: Rect;
  zoneRects = new Map<string, Rect>();
  elByKey = new Map<string, ElementRT>();

  constructor(
    canvas: HTMLCanvasElement,
    private game: Game,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color('#15100c');
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(36, 1, 1, 2000);
    this.camera.up.set(0, 1, 0);

    const hemi = new THREE.HemisphereLight('#fff6e8', '#2a1d14', 1.4);
    hemi.position.set(0, 0, 1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff0d8', 1.6);
    sun.position.set(-40, -80, 160);
    this.scene.add(sun);

    // 版面範圍
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const z of game.zones.values()) {
      const r: Rect = [z.origin[0] + z.bounds[0], z.origin[1] + z.bounds[1], z.origin[0] + z.bounds[2], z.origin[1] + z.bounds[3]];
      this.zoneRects.set(z.id, r);
      x0 = Math.min(x0, r[0]);
      y0 = Math.min(y0, r[1]);
      x1 = Math.max(x1, r[2]);
      y1 = Math.max(y1, r[3]);
    }
    this.overview = [x0 - 4, y0 - 4, x1 + 4, y1 + 4];
    this.rig = new CameraRig(this.camera);
    for (const e of game.physics.elements) this.elByKey.set(e.key, e);

    this.buildCabinet();
    for (const z of game.zones.values()) this.buildZone(z);
    this.buildRails();

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 32, 24),
      new THREE.MeshStandardMaterial({ color: '#e8e8ec', metalness: 1, roughness: 0.12, envMapIntensity: 1.6 }),
    );
    this.scene.add(this.ball);
    const sh = document.createElement('canvas');
    sh.width = sh.height = 64;
    const sg = sh.getContext('2d')!;
    const grad = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 64, 64);
    this.ballShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(BALL_R * 3.2, BALL_R * 3.2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }),
    );
    this.scene.add(this.ballShadow);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    this.rig.snap(this.targetRect());
  }

  resize(): void {
    // 畫布固定全螢幕；用 viewport 尺寸，避免 CSS 尚未套用時量到預設的 300×150
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private buildCabinet(): void {
    const [x0, y0, x1, y1] = this.overview;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 1024;
    const g = c.getContext('2d')!;
    g.fillStyle = '#2a1a12';
    g.fillRect(0, 0, 512, 1024);
    // 木紋
    for (let i = 0; i < 160; i++) {
      g.strokeStyle = `rgba(${70 + Math.random() * 30},${40 + Math.random() * 20},20,0.35)`;
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath();
      const x = Math.random() * 512;
      g.moveTo(x, 0);
      g.bezierCurveTo(x + 20, 300, x - 20, 700, x + 10, 1024);
      g.stroke();
    }
    // 金雲
    g.fillStyle = 'rgba(201,162,74,0.18)';
    for (let i = 0; i < 14; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 1024;
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.ellipse(x + k * 18, y + (k % 2) * 8, 26, 10, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0 + 40, y1 - y0 + 40),
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }),
    );
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -0.3);
    this.scene.add(m);
  }

  private buildZone(z: ZoneDef): void {
    const [bx0, by0, bx1, by1] = z.bounds;
    const w = bx1 - bx0;
    const h = by1 - by0;
    const c = document.createElement('canvas');
    c.width = Math.round(w * PX_PER_CM);
    c.height = Math.round(h * PX_PER_CM);
    const g = c.getContext('2d')!;
    g.setTransform(PX_PER_CM, 0, 0, -PX_PER_CM, -bx0 * PX_PER_CM, by1 * PX_PER_CM);
    z.art?.(g);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const pf = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0 }));
    pf.position.set(z.origin[0] + (bx0 + bx1) / 2, z.origin[1] + (by0 + by1) / 2, 0);
    this.scene.add(pf);

    const wallGeos: THREE.BufferGeometry[] = [];
    const goldGeos: THREE.BufferGeometry[] = [];
    const lacquer = new THREE.MeshStandardMaterial({ color: '#1a1210', roughness: 0.28, metalness: 0.1 });
    const gold = new THREE.MeshStandardMaterial({ color: '#d4a548', roughness: 0.3, metalness: 0.85 });
    const rubber = new THREE.MeshStandardMaterial({ color: '#f1ebe0', roughness: 0.6 });
    const vermilion = new THREE.MeshStandardMaterial({ color: '#b3342a', roughness: 0.35, metalness: 0.05 });
    const o = z.origin;
    const P = (p: V): V => [o[0] + p[0], o[1] + p[1]];

    for (const el of this.game.physics.elements.filter((e) => e.zone === z.id)) {
      const s = el.spec;
      switch (s.kind) {
        case 'wall': {
          if (s.visible === false) break;
          const pts = s.points.map(P);
          if (s.closed) pts.push(pts[0]);
          for (let i = 0; i < pts.length - 1; i++) {
            const [a, b] = [pts[i], pts[i + 1]];
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (len < 1e-3) continue;
            const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
            const box = new THREE.BoxGeometry(len, 0.7, WALL_H);
            box.rotateZ(ang);
            box.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, WALL_H / 2);
            wallGeos.push(box);
            const top = new THREE.BoxGeometry(len, 0.3, 0.12);
            top.rotateZ(ang);
            top.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, WALL_H + 0.06);
            goldGeos.push(top);
          }
          for (const p of pts) {
            const cyl = new THREE.CylinderGeometry(0.35, 0.35, WALL_H, 10);
            cyl.rotateX(Math.PI / 2);
            cyl.translate(p[0], p[1], WALL_H / 2);
            wallGeos.push(cyl);
          }
          break;
        }
        case 'post': {
          const [x, y] = P(s.at);
          const m = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r, 2, 20).rotateX(Math.PI / 2), rubber);
          m.position.set(x, y, 1);
          this.scene.add(m);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.6, s.r * 0.6, 0.4, 16).rotateX(Math.PI / 2), gold);
          cap.position.set(x, y, 2.2);
          this.scene.add(cap);
          break;
        }
        case 'sling': {
          const shape = new THREE.Shape(s.tri.map((p) => new THREE.Vector2(...P(p))));
          const geo = new THREE.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.2, bevelSegments: 2 });
          const mat = vermilion.clone();
          mat.emissive = new THREE.Color('#ff7a3a');
          mat.emissiveIntensity = 0;
          this.scene.add(new THREE.Mesh(geo, mat));
          this.flashes.push({ el, mat });
          const f = el.face!;
          const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
          const band = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, 1.4), rubber);
          band.rotation.z = Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]);
          band.position.set((f.a[0] + f.b[0]) / 2 + f.n[0] * 0.35, (f.a[1] + f.b[1]) / 2 + f.n[1] * 0.35, 1.1);
          this.scene.add(band);
          break;
        }
        case 'bumper': {
          const [x, y] = P(s.at);
          const base = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 1.15, s.r * 1.2, 0.6, 28).rotateX(Math.PI / 2), lacquer);
          base.position.set(x, y, 0.3);
          const body = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.95, s.r, 2.0, 28).rotateX(Math.PI / 2), rubber);
          body.position.set(x, y, 1.4);
          const tex = spriteTexture(s.sprite, s.label ?? '', '#b3342a', '#f6ecd6', '#d4a548');
          const capMat = new THREE.MeshStandardMaterial({
            map: tex,
            emissiveMap: tex,
            emissive: new THREE.Color('#ffffff'),
            emissiveIntensity: 0.15,
            roughness: s.sprite ? 0.85 : 0.4,
            // 有圖的蓋子少反射環境光，否則顏色被洗白
            envMapIntensity: s.sprite ? 0.15 : 1,
            color: s.sprite ? '#c9c0b4' : '#ffffff',
          });
          const cap = new THREE.Mesh(new THREE.CircleGeometry(s.r * 1.05, 32), capMat);
          cap.position.set(x, y, 2.45);
          this.scene.add(base, body, cap);
          this.flashes.push({ el, mat: capMat });
          break;
        }
        case 'target':
        case 'drop': {
          const [x, y] = P(s.at);
          const face = new THREE.MeshStandardMaterial({
            color: s.kind === 'drop' ? '#f3ead6' : '#d9a13a',
            emissive: new THREE.Color('#ffcf7a'),
            emissiveIntensity: 0,
            roughness: 0.45,
          });
          const m = new THREE.Mesh(new THREE.BoxGeometry(1, s.w, 2.6), [face, lacquer, lacquer, lacquer, face, lacquer]);
          m.rotation.z = (s.facing * Math.PI) / 180;
          m.position.set(x, y, 1.3);
          this.scene.add(m);
          if (s.kind === 'drop') this.dropMeshes.set(el, m);
          // 靶前方的燈片（標字）
          const n = el.normal!;
          const off = s.kind === 'drop' ? 3.2 : 3.4;
          const tex = labelTexture(s.label ?? '', s.kind === 'drop' ? '#f3ead6' : '#1d2f52', s.kind === 'drop' ? '#1a1210' : '#f3ead6', 128, '#d4a548');
          const lm = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffe2a8'), emissiveIntensity: 0, roughness: 0.3 });
          const insert = new THREE.Mesh(new THREE.CircleGeometry(s.kind === 'drop' ? 1.7 : 2.1, 32), lm);
          insert.position.set(x + n[0] * off, y + n[1] * off, 0.04);
          this.scene.add(insert);
          this.lamps.push({ key: el.key, mat: lm, base: 0.12 }, { key: el.key, mat: face, base: 0 });
          break;
        }
        case 'rollover':
        case 'lamp': {
          const [x, y] = P(s.at);
          const color = s.kind === 'lamp' && s.color ? s.color : '#d9a13a';
          const sprite = s.kind === 'rollover' ? s.sprite : undefined;
          const tex = spriteTexture(sprite, s.label ?? '', color, '#2a1610', '#f6ecd6');
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            emissiveMap: tex,
            emissive: new THREE.Color('#ffd27a'),
            emissiveIntensity: 0,
            roughness: 0.25,
            transparent: true,
            // 有圖的燈片未點亮時壓暗，點亮靠 emissive
            color: sprite ? '#6d6458' : '#ffffff',
            envMapIntensity: sprite ? 0.15 : 1,
          });
          const m = new THREE.Mesh(new THREE.CircleGeometry(s.r * (s.kind === 'rollover' ? 2.2 : 1.35), 32), mat);
          m.position.set(x, y, 0.03);
          this.scene.add(m);
          this.lamps.push({ key: el.key, mat, base: 0 });
          if (s.kind === 'rollover') {
            const wire = new THREE.Mesh(new THREE.TorusGeometry(s.r * 0.9, 0.08, 6, 20, Math.PI), gold);
            wire.position.set(x, y, 0.1);
            wire.rotation.x = Math.PI / 2;
            this.scene.add(wire);
          }
          break;
        }
        case 'saucer': {
          const [x, y] = P(s.at);
          const hole = new THREE.Mesh(new THREE.CircleGeometry(s.r, 32), new THREE.MeshBasicMaterial({ color: '#050302' }));
          hole.position.set(x, y, 0.02);
          const ring = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.22, 8, 32), gold);
          ring.position.set(x, y, 0.15);
          this.scene.add(hole, ring);
          const d = Math.hypot(s.eject[0], s.eject[1]);
          const lx = x - (s.eject[0] / d) * (s.r + 2.6);
          const ly = y - (s.eject[1] / d) * (s.r + 2.6);
          const tex = spriteTexture(s.sprite, s.label ?? '', '#b3342a', '#f6ecd6', '#d4a548');
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            emissiveMap: tex,
            emissive: new THREE.Color('#ffd0a0'),
            emissiveIntensity: 0,
            roughness: 0.3,
            color: s.sprite ? '#6d6458' : '#ffffff',
            envMapIntensity: s.sprite ? 0.15 : 1,
          });
          const lamp = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), mat);
          lamp.position.set(lx, ly, 0.04);
          this.scene.add(lamp);
          this.lamps.push({ key: el.key, mat, base: 0 });
          break;
        }
        case 'plunger': {
          const [l0, l1] = s.lane;
          const [x, y] = P([(l0 + l1) / 2, s.restY]);
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 6, 16), gold);
          rod.position.set(x, y - 3, 1.2);
          this.scene.add(rod);
          const tip = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.8, 20), rubber);
          tip.position.set(0, 3, 0);
          rod.add(tip);
          this.plungerRod = rod;
          this.plungerRestY = y - 3;
          // 閘（斜段）
          const [ga, gb] = [P(s.gate[0]), P(s.gate[1])];
          const len = Math.hypot(gb[0] - ga[0], gb[1] - ga[1]);
          const gm = new THREE.Mesh(new THREE.BoxGeometry(len, 0.25, 1.2), gold);
          gm.rotation.z = Math.atan2(gb[1] - ga[1], gb[0] - ga[0]);
          gm.position.set((ga[0] + gb[0]) / 2, (ga[1] + gb[1]) / 2, 1.8);
          this.scene.add(gm);
          break;
        }
        case 'spinner': {
          const [x, y] = P(s.at);
          const f = (s.facing * Math.PI) / 180;
          // 支架：兩根柱 + 頂上橫桿；旋轉片吊在橫桿下，繞橫桿轉
          const along: V = [-Math.sin(f), Math.cos(f)];
          for (const k of [-1, 1]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 3.2, 10).rotateX(Math.PI / 2), gold);
            post.position.set(x + along[0] * k * (s.w / 2 + 0.3), y + along[1] * k * (s.w / 2 + 0.3), 1.6);
            this.scene.add(post);
          }
          const axle = new THREE.Group();
          axle.position.set(x, y, 3);
          axle.rotation.z = f + Math.PI / 2;
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, s.w + 0.6, 8).rotateZ(Math.PI / 2), gold);
          axle.add(bar);
          const flap = new THREE.Group();
          const plate = new THREE.Mesh(new THREE.BoxGeometry(s.w, 0.14, 2.2), new THREE.MeshStandardMaterial({ color: '#e9dcc0', roughness: 0.35, metalness: 0.3 }));
          plate.position.z = -1.15;
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.92, 0.16, 0.5), vermilion);
          stripe.position.z = -1.15;
          flap.add(plate, stripe);
          axle.add(flap);
          this.scene.add(axle);
          // 檯面上的箭頭：標出旋轉片要從哪個方向穿過
          const arrow = new THREE.Shape([
            new THREE.Vector2(0, 1.4),
            new THREE.Vector2(-1.3, -0.4),
            new THREE.Vector2(-0.5, -0.4),
            new THREE.Vector2(-0.5, -1.4),
            new THREE.Vector2(0.5, -1.4),
            new THREE.Vector2(0.5, -0.4),
            new THREE.Vector2(1.3, -0.4),
          ]);
          const am = new THREE.Mesh(new THREE.ShapeGeometry(arrow), new THREE.MeshStandardMaterial({ color: '#d4a548', roughness: 0.4, metalness: 0.6 }));
          am.rotation.z = f - Math.PI / 2;
          am.position.set(x - Math.cos(f) * 3.2, y - Math.sin(f) * 3.2, 0.03);
          this.scene.add(am);
          this.spinners.push({ el, flap, vel: 0, seen: -1 });
          break;
        }
        default:
          break;
      }
    }
    if (wallGeos.length) this.scene.add(new THREE.Mesh(mergeGeometries(wallGeos), lacquer));
    if (goldGeos.length) this.scene.add(new THREE.Mesh(mergeGeometries(goldGeos), gold));

    for (const f of this.game.physics.flippers.filter((f) => f.zone === z.id)) {
      const shape = new THREE.Shape();
      const steps = 20;
      // 錐形打把輪廓：基部大圓 + 尖端小圓的外切線
      const top: THREE.Vector2[] = [];
      for (let i = 0; i <= steps; i++) {
        const a = Math.PI / 2 + (Math.PI * i) / steps;
        top.push(new THREE.Vector2(f.r0 * Math.cos(a), f.r0 * Math.sin(a)));
      }
      for (let i = 0; i <= steps; i++) {
        const a = -Math.PI / 2 + (Math.PI * i) / steps;
        top.push(new THREE.Vector2(f.length + f.r1 * Math.cos(a), f.r1 * Math.sin(a)));
      }
      shape.setFromPoints(top);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 2 });
      const mat = new THREE.MeshStandardMaterial({ color: '#f2eadb', roughness: 0.35 });
      const mesh = new THREE.Mesh(geo, mat);
      const band = new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false }),
        new THREE.MeshStandardMaterial({ color: '#b3342a', roughness: 0.4 }),
      );
      band.position.z = 0.75;
      band.scale.set(1.04, 1.12, 1);
      const grp = new THREE.Group();
      grp.add(mesh, band);
      grp.position.set(f.pivot[0], f.pivot[1], 0.1);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12).rotateX(Math.PI / 2), gold);
      pin.position.z = 2.3;
      grp.add(pin);
      this.scene.add(grp);
      this.flipperMeshes.set(f, grp);
    }
  }

  private buildRails(): void {
    const gold = new THREE.MeshStandardMaterial({ color: '#d4a548', roughness: 0.25, metalness: 0.9 });
    for (const r of this.game.table.rails) {
      const from = this.game.zones.get(r.from)!;
      const to = this.game.zones.get(r.to)!;
      const start: [number, number, number] = [from.origin[0], from.origin[1] + 78, 8];
      const endLocal = to.serve.kind === 'kick' ? to.serve.at : ([0, 40] as V);
      const end: [number, number, number] = [to.origin[0] + endLocal[0], to.origin[1] + endLocal[1] + 3, 8];
      const pts = [start, ...r.via, end].map((p) => new THREE.Vector3(...p));
      const curve = new THREE.CatmullRomCurve3(pts);
      for (const off of [-1.4, 1.4]) {
        const shifted = curve.getPoints(80).map((p, i, arr) => {
          const q = arr[Math.min(i + 1, arr.length - 1)];
          const pr = arr[Math.max(i - 1, 0)];
          const dx = q.x - pr.x;
          const dy = q.y - pr.y;
          const l = Math.hypot(dx, dy) || 1;
          return new THREE.Vector3(p.x - (dy / l) * off, p.y + (dx / l) * off, p.z);
        });
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(shifted), 120, 0.22, 6, false);
        this.scene.add(new THREE.Mesh(tube, gold));
      }
    }
  }

  targetRect(): Rect {
    const g = this.game;
    if (g.mode === 'rail') return this.overview;
    const z = g.zoneAt(g.physics.ballPos());
    if (z) return this.zoneRects.get(z.id)!;
    if (g.mode === 'gone' || g.mode === 'held') return this.zoneRects.get(g.zone.id)!;
    return this.overview;
  }

  private lampIntensity(state: LampState, t: number): number {
    if (state === 'on') return 1.1;
    if (state === 'blink') return Math.sin(t * 9) > 0 ? 1.1 : 0.05;
    return 0;
  }

  render(dt: number): void {
    const g = this.game;
    const t = performance.now() / 1000;
    const [bx, by, bz] = g.ball3();
    this.ball.position.set(bx, by, bz);
    this.ball.visible = g.mode !== 'gone';
    this.ballShadow.position.set(bx + 0.5, by - 0.6, 0.05);
    this.ballShadow.visible = this.ball.visible;
    this.ballShadow.scale.setScalar(1 + (bz - BALL_R) * 0.08);
    if (g.mode === 'rail' && g.rail) {
      // 鐵軌上的球：沿曲線
      const [x, y, z] = sampleRail(g.rail.points, g.rail.t);
      this.ball.position.set(x, y, z);
    }

    for (const [f, m] of this.flipperMeshes) m.rotation.z = f.angle;
    for (const [el, m] of this.dropMeshes) {
      const target = el.down ? -1.8 : 1.3;
      m.position.z += (target - m.position.z) * Math.min(1, dt * 18);
    }
    if (this.plungerRod) this.plungerRod.position.y = this.plungerRestY - g.plungerCharge * 3.5;

    const now = g.physics.time;
    for (const l of this.lamps) {
      const st = g.lamps.get(l.key) ?? 'off';
      const el = this.elByKey.get(l.key);
      const flash = el?.hitAt !== undefined && now - el.hitAt < 0.15 ? 1.5 : 0;
      l.mat.emissiveIntensity = Math.max(l.base, this.lampIntensity(st, t), flash);
    }
    for (const sp of this.spinners) {
      if (sp.el.hitAt !== undefined && sp.el.hitAt !== sp.seen) {
        sp.seen = sp.el.hitAt;
        sp.vel = (sp.el.spinSpeed ?? 0) * 0.45;
      }
      sp.flap.rotation.x += sp.vel * dt;
      sp.vel *= Math.exp(-dt * 0.9);
      if (sp.vel < 0.6) {
        // 停下時回到垂下的角度
        const r = sp.flap.rotation.x % (Math.PI * 2);
        sp.flap.rotation.x = r + (Math.round(r / (Math.PI * 2)) * Math.PI * 2 - r) * Math.min(1, dt * 4);
        sp.vel = 0;
      }
    }
    for (const f of this.flashes) {
      const since = f.el.hitAt !== undefined ? now - f.el.hitAt : 99;
      f.mat.emissiveIntensity = since < 0.12 ? 1.1 : f.el.spec.kind === 'bumper' && !f.el.spec.sprite ? 0.15 : 0;
    }

    this.rig.update(this.targetRect(), dt);
    this.renderer.render(this.scene, this.camera);
  }
}
