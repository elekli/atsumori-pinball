import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALL_R } from '../engine/frame';
import { sampleRail, type Game } from '../engine/game';
import { DT, rampHeight, type ElementRT, type FlipperRT } from '../engine/physics';
import { SAMPLE_EVERY } from '../tour/plan';
import type { ElementSpec, LampState, V, ZoneDef } from '../engine/types';
import { CameraRig, type Rect } from './camera';

const SERIF = '"Shippori Mincho B1", "Noto Serif TC", serif';
const WALL_H = 2.4;
const PX_PER_CM = 20;
/** 檯面底圖略壓暗，讓機關跳出來 */
const PLAYFIELD_TINT = '#cfc6b8';

let shadowTex: THREE.Texture | null = null;
function softShadowTexture(): THREE.Texture {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.6)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

/** 全畫面對比（感知空間、以中灰為軸）：1 = 原樣 */
const CONTRAST = 1.22;
const CUSTOM_TM_STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
/** three 升版後樁的寫法變了就退回原本的 ACES（少了對比，但不會整個失去色調映射） */
const CONTRAST_PATCHED = THREE.ShaderChunk.tonemapping_pars_fragment.includes(CUSTOM_TM_STUB);
if (!CONTRAST_PATCHED) console.warn('CustomToneMapping stub not found; contrast boost disabled');
if (CONTRAST_PATCHED) {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    CUSTOM_TM_STUB,
    `vec3 CustomToneMapping( vec3 color ) {
      vec3 c = ACESFilmicToneMapping( color );
      vec3 p = pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.2 ) );
      p = clamp( ( p - 0.5 ) * ${CONTRAST.toFixed(3)} + 0.5, 0.0, 1.0 );
      return pow( p, vec3( 2.2 ) );
    }`,
  );
}

/** 燈片：暗時壓成深色、亮時恢復原色並發光，外加光暈 */
const LAMP_OFF_TINT = new THREE.Color('#6b5a48');
const LAMP_ON_TINT = new THREE.Color('#ffffff');
const LAMP_ON = 0.95;

let glowTex: THREE.Texture | null = null;
function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,214,140,1)');
  grad.addColorStop(0.5, 'rgba(255,190,90,0.55)');
  grad.addColorStop(1, 'rgba(255,170,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

interface LampVis {
  key: string;
  mat: THREE.MeshStandardMaterial;
  base: number;
  /** 燈片（會隨亮暗換色）；靶身之類只調發光 */
  insert?: boolean;
  halo?: THREE.MeshBasicMaterial;
}

interface FlashVis {
  el: ElementRT;
  mat: THREE.MeshStandardMaterial;
}

/** 漩渦的水面：幾條螺旋臂（透明底） */
function spiralTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 6, 128, 128, 128);
  grad.addColorStop(0, 'rgba(4,10,18,1)');
  grad.addColorStop(0.35, 'rgba(20,48,70,0.85)');
  grad.addColorStop(1, 'rgba(40,90,120,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  g.lineCap = 'round';
  for (let arm = 0; arm < 5; arm++) {
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const u = i / 60;
      const a = arm * ((Math.PI * 2) / 5) + u * Math.PI * 2.2;
      const r = 10 + u * 112;
      const x = 128 + Math.cos(a) * r;
      const y = 128 + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = 'rgba(190,225,240,0.55)';
    g.lineWidth = 5;
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelTexture(label: string, bg: string, fg: string, size = 128, ring?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  g.fill();
  // 深色外圈：和檯面底圖分開
  g.strokeStyle = '#140d09';
  g.lineWidth = size * 0.05;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - size * 0.03, 0, Math.PI * 2);
  g.stroke();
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
    g.strokeStyle = '#140d09';
    g.lineWidth = s * 0.05;
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2 - s * 0.025, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = ring;
    g.lineWidth = s * 0.035;
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2 - s * 0.07, 0, Math.PI * 2);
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

/** 球在高台底下時，高台的不透明度 */
const DECK_FADE = 0.3;

/** `?grid`：在檯面畫公分格線與機關 id，方便指著某一點討論盤面 */
const GRID = typeof location !== 'undefined' && new URLSearchParams(location.search).has('grid');

function drawGrid(g: CanvasRenderingContext2D, [x0, y0, x1, y1]: [number, number, number, number]): void {
  g.save();
  for (let x = Math.ceil(x0 / 5) * 5; x <= x1; x += 5) {
    g.strokeStyle = x === 0 ? 'rgba(125,255,176,0.9)' : x % 10 === 0 ? 'rgba(125,255,176,0.5)' : 'rgba(125,255,176,0.22)';
    g.lineWidth = x % 10 === 0 ? 0.12 : 0.06;
    g.beginPath();
    g.moveTo(x, y0);
    g.lineTo(x, y1);
    g.stroke();
  }
  for (let y = Math.ceil(y0 / 5) * 5; y <= y1; y += 5) {
    g.strokeStyle = y % 10 === 0 ? 'rgba(125,255,176,0.5)' : 'rgba(125,255,176,0.22)';
    g.lineWidth = y % 10 === 0 ? 0.12 : 0.06;
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(x1, y);
    g.stroke();
  }
  // 刻度數字（canvas 的 y 是翻過來的，文字要再翻回來）
  g.fillStyle = 'rgba(125,255,176,0.95)';
  g.font = '1.6px ui-monospace, monospace';
  for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) {
    for (const x of [x0 + 0.4, x1 - 3.6]) {
      g.save();
      g.translate(x, y + 0.3);
      g.scale(1, -1);
      g.fillText(String(y), 0, 0);
      g.restore();
    }
  }
  for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) {
    g.save();
    g.translate(x + 0.3, y0 + 0.6);
    g.scale(1, -1);
    g.fillText(String(x), 0, 0);
    g.restore();
  }
  g.restore();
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
  /** 洞：蓋子（關上時出現）、漩渦水面 */
  holes: { el: ElementRT; lid: THREE.Object3D; swirl?: THREE.Mesh; swirlMat?: THREE.MeshBasicMaterial; k: number }[] = [];
  /** 氣流：在範圍裡飄的白色風紋 */
  winds: { el: ElementRT; origin: V; streaks: THREE.Mesh[]; mat: THREE.MeshBasicMaterial; k: number }[] = [];
  /** 高台：地面上的球跑到底下時淡出，不遮住球（opacity 1 → DECK_FADE） */
  decks: { z: number; box: Rect; mats: THREE.Material[]; k: number }[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    private game: Game,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = CONTRAST_PATCHED ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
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
    // 長檯面降低解析度，避免手機上貼圖超過 4096
    const ppc = Math.min(PX_PER_CM, 4096 / h, 4096 / w);
    c.width = Math.round(w * ppc);
    c.height = Math.round(h * ppc);
    const g = c.getContext('2d')!;
    g.setTransform(ppc, 0, 0, -ppc, -bx0 * ppc, by1 * ppc);
    z.art?.(g);
    if (GRID) drawGrid(g, z.bounds);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const pf = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0, color: PLAYFIELD_TINT }));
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
      const lz = this.game.physics.layerOf(z.id, s.layer).z;
      const root = this.layerRoot(z.id, s.layer, lz);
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
            box.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, WALL_H / 2 + lz);
            wallGeos.push(box);
            const top = new THREE.BoxGeometry(len, 0.3, 0.12);
            top.rotateZ(ang);
            top.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, WALL_H + 0.06 + lz);
            goldGeos.push(top);
          }
          for (const p of pts) {
            const cyl = new THREE.CylinderGeometry(0.35, 0.35, WALL_H, 10);
            cyl.rotateX(Math.PI / 2);
            cyl.translate(p[0], p[1], WALL_H / 2 + lz);
            wallGeos.push(cyl);
          }
          break;
        }
        case 'post': {
          const [x, y] = P(s.at);
          const m = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r, 2, 20).rotateX(Math.PI / 2), rubber);
          m.position.set(x, y, 1);
          root.add(m);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.6, s.r * 0.6, 0.4, 16).rotateX(Math.PI / 2), gold);
          cap.position.set(x, y, 2.2);
          root.add(cap);
          this.contactShadow(root, x, y, s.r * 2.6, 0.5);
          break;
        }
        case 'sling': {
          const shape = new THREE.Shape(s.tri.map((p) => new THREE.Vector2(...P(p))));
          const geo = new THREE.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.2, bevelSegments: 2 });
          const mat = vermilion.clone();
          mat.emissive = new THREE.Color('#ff7a3a');
          mat.emissiveIntensity = 0;
          root.add(new THREE.Mesh(geo, mat));
          this.flashes.push({ el, mat });
          const f = el.face!;
          const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
          const band = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, 1.4), rubber);
          band.rotation.z = Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]);
          band.position.set((f.a[0] + f.b[0]) / 2 + f.n[0] * 0.35, (f.a[1] + f.b[1]) / 2 + f.n[1] * 0.35, 1.1);
          root.add(band);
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
            color: s.sprite ? '#e2d9cc' : '#ffffff',
          });
          const cap = new THREE.Mesh(new THREE.CircleGeometry(s.r * 1.05, 32), capMat);
          cap.position.set(x, y, 2.45);
          root.add(base, body, cap);
          this.contactShadow(root, x + 0.5, y - 0.8, s.r * 3.2, 0.75);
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
          root.add(m);
          this.contactShadow(root, x + 0.4, y - 0.6, s.w * 1.1, 0.55);
          if (s.kind === 'drop') this.dropMeshes.set(el, m);
          // 靶前方的燈片（標字）
          const n = el.normal!;
          const off = s.kind === 'drop' ? 3.2 : 3.4;
          const tex = labelTexture(s.label ?? '', s.kind === 'drop' ? '#f3ead6' : '#1d2f52', s.kind === 'drop' ? '#1a1210' : '#f3ead6', 128, '#d4a548');
          const lm = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffe2a8'), emissiveIntensity: 0, roughness: 0.3 });
          const insert = new THREE.Mesh(new THREE.CircleGeometry(s.kind === 'drop' ? 1.7 : 2.1, 32), lm);
          insert.position.set(x + n[0] * off, y + n[1] * off, 0.04);
          root.add(insert);
          this.addLamp(root, el.key, lm, insert.position.x, insert.position.y, s.kind === 'drop' ? 1.7 : 2.1);
          this.lamps.push({ key: el.key, mat: face, base: 0 });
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
            envMapIntensity: 0.15,
          });
          const rr = s.r * (s.kind === 'rollover' ? 2.2 : 1.35);
          const m = new THREE.Mesh(new THREE.CircleGeometry(rr, 32), mat);
          m.position.set(x, y, 0.03);
          root.add(m);
          this.addLamp(root, el.key, mat, x, y, rr);
          if (s.kind === 'rollover') {
            const wire = new THREE.Mesh(new THREE.TorusGeometry(s.r * 0.9, 0.08, 6, 20, Math.PI), gold);
            wire.position.set(x, y, 0.1);
            wire.rotation.x = Math.PI / 2;
            root.add(wire);
          }
          break;
        }
        case 'saucer': {
          const [x, y] = P(s.at);
          const hole = new THREE.Mesh(new THREE.CircleGeometry(s.r, 32), new THREE.MeshBasicMaterial({ color: '#050302' }));
          hole.position.set(x, y, 0.02);
          const ring = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.22, 8, 32), gold);
          ring.position.set(x, y, 0.15);
          root.add(hole, ring);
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
            envMapIntensity: 0.15,
          });
          const lamp = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), mat);
          lamp.position.set(lx, ly, 0.04);
          root.add(lamp);
          this.addLamp(root, el.key, mat, lx, ly, 2.2);
          break;
        }
        case 'hole': {
          const [x, y] = P(s.at);
          const hole = new THREE.Mesh(new THREE.CircleGeometry(s.r, 32), new THREE.MeshBasicMaterial({ color: '#050302' }));
          hole.position.set(x, y, 0.03);
          const ring = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.2, 8, 32), gold);
          ring.position.set(x, y, 0.12);
          root.add(hole, ring);
          // 蓋子：關上時球滾過去不會掉
          const lid = new THREE.Mesh(
            new THREE.CylinderGeometry(s.r + 0.1, s.r + 0.1, 0.3, 32).rotateX(Math.PI / 2),
            new THREE.MeshStandardMaterial({ color: '#21140c', roughness: 0.35, metalness: 0, envMapIntensity: 0.25 }),
          );
          lid.position.set(x, y, 0.2);
          root.add(lid);
          const vis: (typeof this.holes)[number] = { el, lid, k: 0 };
          let labelOff = s.r + 2.6;
          if (s.vortex) {
            const swirlMat = new THREE.MeshBasicMaterial({ map: spiralTexture(), transparent: true, depthWrite: false, opacity: 0.3 });
            const swirl = new THREE.Mesh(new THREE.CircleGeometry(s.vortex.r, 48), swirlMat);
            swirl.position.set(x, y, 0.02);
            root.add(swirl);
            vis.swirl = swirl;
            vis.swirlMat = swirlMat;
            labelOff = s.vortex.r + 1.6;
          }
          this.holes.push(vis);
          const tex = spriteTexture(undefined, s.label ?? '', '#1d4a66', '#f6ecd6', '#d4a548');
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            emissiveMap: tex,
            emissive: new THREE.Color('#bfe6ff'),
            emissiveIntensity: 0,
            roughness: 0.3,
            envMapIntensity: 0.15,
          });
          const lamp = new THREE.Mesh(new THREE.CircleGeometry(1.8, 32), mat);
          lamp.position.set(x, y - labelOff, 0.04);
          root.add(lamp);
          this.addLamp(root, el.key, mat, x, y - labelOff, 1.8);
          // 地下通道的出口：一圈金環，讓人知道球會從哪裡冒出來
          if (!s.flight) {
            const ex = this.layerRoot(z.id, s.exit.layer, this.game.physics.layerOf(z.id, s.exit.layer).z);
            const [qx, qy] = P(s.exit.at);
            const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), new THREE.MeshBasicMaterial({ color: '#0b0705' }));
            mouth.position.set(qx, qy, 0.03);
            const lip = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.18, 8, 24), gold);
            lip.position.set(qx, qy, 0.1);
            ex.add(mouth, lip);
          }
          break;
        }
        case 'wind': {
          const mat = new THREE.MeshBasicMaterial({ color: '#f4f8ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
          const streaks: THREE.Mesh[] = [];
          const [x0, y0, x1, y1] = s.rect;
          for (let i = 0; i < 36; i++) {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6 + Math.random() * 2.4, 0.16), mat);
            m.position.set(o[0] + x0 + Math.random() * (x1 - x0), o[1] + y0 + Math.random() * (y1 - y0), 2.5 + Math.random() * 2);
            m.userData.seed = Math.random() * 100;
            root.add(m);
            streaks.push(m);
          }
          this.winds.push({ el, origin: o, streaks, mat, k: 0 });
          break;
        }
        case 'plunger': {
          const [l0, l1] = s.lane;
          const [x, y] = P([(l0 + l1) / 2, s.restY]);
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 6, 16), gold);
          rod.position.set(x, y - 3, 1.2);
          root.add(rod);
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
          root.add(gm);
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
            root.add(post);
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
          root.add(axle);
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
          root.add(am);
          this.spinners.push({ el, flap, vel: 0, seen: -1 });
          break;
        }
        case 'ramp':
          this.buildRamp(z, el);
          break;
        case 'deck':
          this.buildDeck(z, s);
          break;
        default:
          break;
      }
    }
    if (GRID) this.gridLabels(z);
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
      const flz = this.game.physics.layers.get(f.layer)?.z ?? 0;
      grp.position.set(f.pivot[0], f.pivot[1], 0.1 + flz);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12).rotateX(Math.PI / 2), gold);
      pin.position.z = 2.3;
      grp.add(pin);
      this.scene.add(grp);
      this.flipperMeshes.set(f, grp);
    }
  }

  /** ?grid：每個機關的 id 浮在它上方（不被高台、斜坡遮住） */
  private gridLabels(z: ZoneDef): void {
    for (const el of this.game.physics.elements.filter((e) => e.zone === z.id)) {
      const s = el.spec;
      if (!('id' in s) || !s.id) continue;
      const at: V | undefined =
        'at' in s ? s.at : s.kind === 'flipper' ? s.pivot : s.kind === 'ramp' ? s.path[0] : s.kind === 'deck' ? s.outline[0] : s.kind === 'wind' ? [s.rect[0], s.rect[3]] : undefined;
      if (!at) continue;
      const c = document.createElement('canvas');
      const r1 = (n: number) => Math.round(n * 10) / 10;
      const text = `${s.id} (${r1(at[0])},${r1(at[1])})`;
      c.width = 32 * text.length;
      c.height = 64;
      const g = c.getContext('2d')!;
      g.font = '600 44px ui-monospace, monospace';
      const w = Math.ceil(g.measureText(text).width) + 16;
      c.width = w;
      g.font = '600 44px ui-monospace, monospace';
      g.fillStyle = 'rgba(0,0,0,0.72)';
      g.fillRect(0, 0, w, 64);
      g.fillStyle = '#7dffb0';
      g.textBaseline = 'middle';
      g.fillText(text, 8, 33);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      const h = 1.6;
      sp.scale.set((h * w) / 64, h, 1);
      const lz = this.game.physics.layerOf(z.id, s.layer).z;
      sp.position.set(z.origin[0] + at[0], z.origin[1] + at[1] + 1.6, lz + 6);
      sp.renderOrder = 10;
      this.scene.add(sp);
    }
  }

  private layerRoots = new Map<string, THREE.Object3D>();
  /** 每一層一個 group，高台上的機關整組抬高 */
  private layerRoot(zone: string, layer: string | undefined, z: number): THREE.Object3D {
    if (!z) return this.scene;
    const key = `${zone}:${layer}`;
    let g = this.layerRoots.get(key);
    if (!g) {
      g = new THREE.Group();
      g.position.z = z;
      this.scene.add(g);
      this.layerRoots.set(key, g);
    }
    return g;
  }

  /** 機關下的柔和接觸陰影：讓機關和底圖分開 */
  private contactShadow(root: THREE.Object3D, x: number, y: number, size: number, opacity: number, sx = 1): void {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size * sx, size),
      new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, opacity, depthWrite: false, color: '#000000' }),
    );
    m.position.set(x, y, 0.025);
    m.renderOrder = -1;
    root.add(m);
  }

  /** 斜坡：透明壓克力底板 + 兩側護欄 + 支柱 + 地面陰影 */
  private buildRamp(z: ZoneDef, el: ElementRT): void {
    const spec = el.spec as Extract<ElementSpec, { kind: 'ramp' }>;
    const r = this.game.physics.layerOf(z.id, spec.id).ramp!;
    // 細分折線，讓高度平滑
    const pts: { p: V; h: number; n: V }[] = [];
    for (let i = 0; i < r.path.length - 1; i++) {
      const a = r.path[i];
      const b = r.path[i + 1];
      const l = r.cum[i + 1] - r.cum[i];
      const steps = Math.max(1, Math.ceil(l / 1.2));
      for (let k = 0; k < steps + (i === r.path.length - 2 ? 1 : 0); k++) {
        const u = k / steps;
        pts.push({ p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], h: rampHeight(r, r.cum[i] + l * u), n: [0, 0] });
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(i - 1, 0)].p;
      const b = pts[Math.min(i + 1, pts.length - 1)].p;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      pts[i].n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    }
    const hw = r.width / 2 + 0.25;
    const strip = (fn: (q: (typeof pts)[number], side: number) => [number, number, number]) => {
      const pos: number[] = [];
      const idx: number[] = [];
      pts.forEach((q, i) => {
        pos.push(...fn(q, -1), ...fn(q, 1));
        if (i > 0) {
          const o = (i - 1) * 2;
          idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    const floorMat = new THREE.MeshStandardMaterial({ color: '#bcd6e4', transparent: true, opacity: 0.5, roughness: 0.15, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
    const floor = strip((q, side) => [q.p[0] + q.n[0] * hw * side, q.p[1] + q.n[1] * hw * side, q.h + 0.05]);
    this.scene.add(new THREE.Mesh(floor, floorMat));
    const wallMat = new THREE.MeshStandardMaterial({ color: '#e8f2f8', transparent: true, opacity: 0.32, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
    const gold = new THREE.MeshStandardMaterial({ color: '#d4a548', roughness: 0.3, metalness: 0.85 });
    for (const side of [-1, 1]) {
      const wall = strip((q, k) => [q.p[0] + q.n[0] * hw * side, q.p[1] + q.n[1] * hw * side, q.h + (k > 0 ? 2.2 : 0.05)]);
      this.scene.add(new THREE.Mesh(wall, wallMat));
      const rim = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q.p[0] + q.n[0] * hw * side, q.p[1] + q.n[1] * hw * side, q.h + 2.2)));
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(rim, pts.length * 2, 0.16, 6, false), gold));
    }
    // 支柱
    const step = Math.max(1, Math.round(10 / 1.2));
    for (let i = step; i < pts.length - 1; i += step) {
      const q = pts[i];
      if (q.h < 1.5) continue;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, q.h, 8).rotateX(Math.PI / 2), gold);
        post.position.set(q.p[0] + q.n[0] * hw * side, q.p[1] + q.n[1] * hw * side, q.h / 2);
        this.scene.add(post);
      }
    }
    // 地面上的影子（隨高度往右下偏）
    const sh = strip((q, side) => [q.p[0] + q.n[0] * hw * side + q.h * 0.12, q.p[1] + q.n[1] * hw * side - q.h * 0.18, 0.03]);
    const shm = new THREE.Mesh(sh, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }));
    shm.renderOrder = -1;
    this.scene.add(shm);
  }

  /** 高台：抬高的檯面（有自己的底圖）+ 側裙 + 影子 */
  private buildDeck(z: ZoneDef, spec: Extract<ElementSpec, { kind: 'deck' }>): void {
    const o = z.origin;
    const world = spec.outline.map((p) => new THREE.Vector2(o[0] + p[0], o[1] + p[1]));
    const shape = new THREE.Shape(world);
    const xs = spec.outline.map((p) => p[0]);
    const ys = spec.outline.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const ppc = 16;
    const c = document.createElement('canvas');
    c.width = Math.round((x1 - x0) * ppc);
    c.height = Math.round((y1 - y0) * ppc);
    const g = c.getContext('2d')!;
    g.setTransform(ppc, 0, 0, -ppc, -x0 * ppc, y1 * ppc);
    g.fillStyle = spec.color ?? '#e8dcc0';
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    z.deckArt?.[spec.id]?.(g);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    // ShapeGeometry 的 UV 就是頂點座標，換算到貼圖範圍
    tex.repeat.set(1 / (x1 - x0), 1 / (y1 - y0));
    tex.offset.set(-(x0 + o[0]) / (x1 - x0), -(y0 + o[1]) / (y1 - y0));
    const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, color: PLAYFIELD_TINT, transparent: true });
    const top = new THREE.Mesh(new THREE.ShapeGeometry(shape), topMat);
    top.position.z = spec.z;
    this.scene.add(top);
    const skirtMat = new THREE.MeshStandardMaterial({ color: '#1a1210', roughness: 0.35, metalness: 0.15, transparent: true });
    const skirt = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: spec.z - 0.02, bevelEnabled: false }), skirtMat);
    this.scene.add(skirt);
    this.decks.push({ z: spec.z, box: [o[0] + x0, o[1] + y0, o[0] + x1, o[1] + y1], mats: [topMat, skirtMat], k: 0 });
    const edge = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(world.map((v) => new THREE.Vector3(v.x, v.y, spec.z + 0.03))),
      new THREE.LineBasicMaterial({ color: '#d4a548' }),
    );
    this.scene.add(edge);
    const shadow = new THREE.Mesh(
      new THREE.ShapeGeometry(new THREE.Shape(world.map((v) => new THREE.Vector2(v.x + spec.z * 0.15, v.y - spec.z * 0.22)))),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false }),
    );
    shadow.position.z = 0.03;
    shadow.renderOrder = -1;
    this.scene.add(shadow);
  }

  private buildRails(): void {
    const gold = new THREE.MeshStandardMaterial({ color: '#d4a548', roughness: 0.25, metalness: 0.9 });
    for (const r of this.game.table.rails) {
      const from = this.game.zones.get(r.from)!;
      const to = this.game.zones.get(r.to)!;
      const start: [number, number, number] = r.start ?? [from.origin[0], from.origin[1] + from.bounds[3] - 4, 8];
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

  private tourGroup: THREE.Group | null = null;
  private tourGhost: { mesh: THREE.Mesh; ring: THREE.Mesh; pts: THREE.Vector3[]; t: number } | null = null;

  /** 導覽：畫出擊球軌跡（金色虛線）、擊球點光圈，並讓半透明的球沿軌跡反覆跑 */
  showShot(path: [number, number, number][] | null): void {
    if (this.tourGroup) {
      this.scene.remove(this.tourGroup);
      this.tourGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    }
    this.tourGroup = null;
    this.tourGhost = null;
    if (!path || path.length < 2) return;
    const grp = new THREE.Group();
    const pts = path.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    // 軌跡：每 1.4 cm 一顆金點（細線在手機上看不清楚）
    const dots: THREE.Vector3[] = [];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      acc += pts[i].distanceTo(pts[i - 1]);
      if (acc >= 1.4) {
        acc = 0;
        dots.push(pts[i]);
      }
    }
    // 深色外圈墊底：淺色檯面（發心）上也看得清
    const dotLayer = (r: number, color: string, order: number) => {
      const mesh = new THREE.InstancedMesh(
        new THREE.SphereGeometry(r, 8, 6),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }),
        Math.max(dots.length, 1),
      );
      const m = new THREE.Matrix4();
      dots.forEach((d, i) => mesh.setMatrixAt(i, m.makeTranslation(d.x, d.y, d.z)));
      mesh.count = dots.length;
      mesh.renderOrder = order;
      return mesh;
    };
    const halo = dotLayer(0.62, '#2a1606', 9);
    const line = dotLayer(0.42, '#ffd36a', 10);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(BALL_R * 1.4, BALL_R * 1.9, 32),
      new THREE.MeshBasicMaterial({ color: '#ffd36a', transparent: true, opacity: 0.9, depthTest: false }),
    );
    ring.position.set(pts[0].x, pts[0].y, pts[0].z - BALL_R + 0.1);
    ring.renderOrder = 11;
    const ghost = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 20, 14),
      new THREE.MeshBasicMaterial({ color: '#fff4d0', transparent: true, opacity: 0.75, depthTest: false }),
    );
    ghost.renderOrder = 12;
    grp.add(halo, line, ring, ghost);
    this.scene.add(grp);
    this.tourGroup = grp;
    this.tourGhost = { mesh: ghost, ring, pts, t: 0 };
  }

  private animateTour(dt: number): void {
    const gh = this.tourGhost;
    if (!gh) return;
    // 每圈：停在擊球點 0.6 秒 → 沿軌跡跑 → 停 0.4 秒
    const runT = (gh.pts.length * SAMPLE_EVERY * DT) / (this.game.table.timeScale ?? 1);
    gh.t = (gh.t + dt) % (runT + 1);
    const u = THREE.MathUtils.clamp((gh.t - 0.6) / runT, 0, 1);
    const f = u * (gh.pts.length - 1);
    const i = Math.min(Math.floor(f), gh.pts.length - 2);
    gh.mesh.position.lerpVectors(gh.pts[i], gh.pts[i + 1], f - i);
    const pulse = 1 + 0.25 * Math.sin(performance.now() / 160);
    gh.ring.scale.setScalar(pulse);
  }

  /** 導覽時由外部指定的鏡頭框 */
  focusOverride: Rect | null = null;
  private speedEnv = 0;
  private activeArea: string | null = null;

  /**
   * 鏡頭要框的範圍：
   * - 鐵軌上：整張版面
   * - 球在特色小區域：拉近到該區域
   * - 其他：寬度框住整個區塊，高度隨球速在「打把區」與「整個區塊」之間伸縮（跑得快、跑得遠就拉遠）
   */
  targetRect(dt = 0): Rect {
    const g = this.game;
    if (this.focusOverride) return this.focusOverride;
    if (g.spot) {
      // 達成目標的特寫：框住目標與球，至少 22 cm 見方
      const [bx, by] = g.physics.ballPos();
      const [ax, ay] = g.spot.at;
      const cx = (ax + bx) / 2;
      const cy = (ay + by) / 2;
      const h = Math.max(11, Math.abs(ax - bx) / 2 + 5, Math.abs(ay - by) / 2 + 5);
      return [cx - h, cy - h, cx + h, cy + h];
    }
    if (g.mode === 'rail') return this.overview;
    const p = g.physics.ballPos();
    const z = g.mode === 'gone' ? g.zone : (g.zoneAt(p) ?? (g.mode === 'held' ? g.zone : null));
    if (!z) return this.overview;
    const zr = this.zoneRects.get(z.id)!;
    const v = g.physics.ball.linvel();
    const speed = g.mode === 'free' ? Math.hypot(v.x, v.y) : 0;
    // 峰值保持：衝出去時立刻拉遠，慢慢才收回來
    this.speedEnv = Math.max(speed, this.speedEnv * Math.exp(-dt * 1.1));
    const lx = p[0] - z.origin[0];
    const ly = p[1] - z.origin[1];
    const layer = g.physics.ballLayer?.id ?? 'ground';
    const inArea = (a: NonNullable<ZoneDef['areas']>[number], pad: number) =>
      (!a.layer || a.layer === layer) && lx > a.rect[0] - pad && lx < a.rect[2] + pad && ly > a.rect[1] - pad && ly < a.rect[3] + pad;
    // 遲滯：已在區域內時放寬 3 cm 才算離開，避免邊界抖動
    const cur = z.areas?.find((a) => a.id === this.activeArea);
    const area = cur && inArea(cur, 3) && this.speedEnv < 260 ? cur : z.areas?.find((a) => inArea(a, 0) && this.speedEnv < 200);
    this.activeArea = area?.id ?? null;
    if (area) {
      const [ax0, ay0, ax1, ay1] = area.rect;
      return [z.origin[0] + ax0 - 3, z.origin[1] + ay0 - 3, z.origin[0] + ax1 + 3, z.origin[1] + ay1 + 3];
    }
    const H = zr[3] - zr[1];
    const near = Math.min(H, 92);
    const k = THREE.MathUtils.smoothstep(this.speedEnv, 120, 380);
    const vh = near + (H - near) * k;
    // 前瞻：往球前進的方向多看一點；球低時貼齊區塊底部（打把一定在畫面裡）
    const cy = THREE.MathUtils.clamp(p[1] + v.y * 0.12 * (g.mode === 'free' ? 1 : 0), zr[1] + vh / 2, zr[3] - vh / 2);
    const bottom = ly < 30 ? zr[1] : cy - vh / 2;
    return [zr[0], bottom, zr[2], bottom + vh];
  }

  private lampIntensity(state: LampState, t: number): number {
    if (state === 'on') return LAMP_ON;
    if (state === 'blink') return Math.sin(t * 9) > 0 ? LAMP_ON : 0;
    return 0;
  }

  /** 燈片：登記亮暗換色，並在下方加一圈光暈 */
  private addLamp(root: THREE.Object3D, key: string, mat: THREE.MeshStandardMaterial, x: number, y: number, r: number): void {
    const halo = new THREE.MeshBasicMaterial({
      map: glowTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(new THREE.CircleGeometry(r * 1.9, 32), halo);
    m.position.set(x, y, 0.02);
    // 光暈先畫，燈片蓋在上面：字不會被洗白
    m.renderOrder = -1;
    root.add(m);
    // 燈片不反光：暗燈要真的暗，不能被環境光照成灰色
    mat.roughness = 0.9;
    mat.metalness = 0;
    mat.envMapIntensity = 0;
    mat.color.copy(LAMP_OFF_TINT);
    this.lamps.push({ key, mat, base: 0, insert: true, halo });
  }

  render(dt: number): void {
    const g = this.game;
    const t = performance.now() / 1000;
    const [bx, by, bz] = g.ball3();
    this.ball.position.set(bx, by, bz);
    this.ball.visible = g.mode !== 'gone';
    // 影子落在球底下那一層的檯面上；球在洞裡（檯面以下）就沒有影子
    const floorZ = g.mode === 'rail' ? 0 : Math.max(0, g.ballFloor());
    const lift = Math.max(0, bz - BALL_R - floorZ);
    this.ballShadow.position.set(bx + 0.5 + (floorZ + lift) * 0.12, by - 0.6 - (floorZ + lift) * 0.18, floorZ + 0.05);
    this.ballShadow.visible = this.ball.visible && bz > 0;
    this.ballShadow.scale.setScalar(1 + lift * 0.08);
    if (g.mode === 'rail' && g.rail) {
      // 鐵軌上的球：沿曲線
      const [x, y, z] = sampleRail(g.rail.points, g.rail.t);
      this.ball.position.set(x, y, z);
    }

    // 高台底下有球（地面或比高台低的斜坡上）就淡出高台，像 Space Cadet 一樣立體結構不遮球
    for (const d of this.decks) {
      const m = BALL_R + 0.5;
      const under = this.ball.visible && bz < d.z && bx > d.box[0] - m && bx < d.box[2] + m && by > d.box[1] - m && by < d.box[3] + m;
      d.k += ((under ? 1 : 0) - d.k) * Math.min(1, dt * 10);
      const opacity = 1 - (1 - DECK_FADE) * d.k;
      for (const mat of d.mats) {
        mat.opacity = opacity;
        mat.depthWrite = d.k < 0.05;
      }
    }

    for (const h of this.holes) {
      const open = !!h.el.open;
      h.lid.visible = !open;
      h.k += ((open ? 1 : 0) - h.k) * Math.min(1, dt * 3);
      if (h.swirl && h.swirlMat) {
        h.swirl.rotation.z += dt * (0.4 + h.k * 5);
        h.swirlMat.opacity = 0.25 + h.k * 0.7;
      }
    }
    for (const w of this.winds) {
      const s = w.el.spec as Extract<ElementSpec, { kind: 'wind' }>;
      w.k += ((w.el.open ? 1 : 0) - w.k) * Math.min(1, dt * 2);
      w.mat.opacity = w.k * 0.4;
      if (w.k < 0.01) continue;
      const [x0, y0, x1, y1] = s.rect;
      for (const m of w.streaks) {
        const sd = m.userData.seed as number;
        // 和物理的陣風同一組頻率（只是看起來一致，不必完全相同）
        const gx = Math.sin(1.3 * t + sd) + 0.6 * Math.sin(3.7 * t + sd * 2);
        const gy = Math.cos(1.1 * t + sd) + 0.6 * Math.sin(2.9 * t + sd * 3);
        const vx = s.force[0] * 0.25 + gx * s.gust * 0.12;
        const vy = s.force[1] * 0.25 + gy * s.gust * 0.12;
        m.position.x += vx * dt;
        m.position.y += vy * dt;
        m.rotation.z = Math.atan2(vy, vx);
        const lx = m.position.x - w.origin[0];
        const ly = m.position.y - w.origin[1];
        if (lx < x0) m.position.x += x1 - x0;
        if (lx > x1) m.position.x -= x1 - x0;
        if (ly < y0) m.position.y += y1 - y0;
        if (ly > y1) m.position.y -= y1 - y0;
      }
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
      const flash = el?.hitAt !== undefined && now - el.hitAt < 0.15 ? LAMP_ON : 0;
      const it = Math.max(l.base, this.lampIntensity(st, t), flash);
      l.mat.emissiveIntensity = it;
      if (l.insert) {
        const k = Math.min(1, it / LAMP_ON);
        l.mat.color.copy(LAMP_OFF_TINT).lerp(LAMP_ON_TINT, k);
        if (l.halo) l.halo.opacity = k * 0.9;
      }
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

    this.animateTour(dt);
    this.rig.update(this.targetRect(dt), dt);
    this.renderer.render(this.scene, this.camera);
  }
}
