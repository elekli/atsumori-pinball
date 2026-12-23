import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALL_R } from '../engine/frame';
import { sampleRail, type Game } from '../engine/game';
import { DT, type ElementRT, type FlipperRT } from '../engine/physics';
import { SAMPLE_EVERY } from '../tour/plan';
import type { ElementSpec, LampState, V, ZoneDef } from '../engine/types';
import { artTexture, PLAYFIELD_TINT } from './art';
import { CameraRig, type Rect } from './camera';
import { flipperMesh, PARTS, type FrameInfo, type Mats, type PartCtx, type PartVis } from './parts';
import type { LampOptions } from './parts/context';
import { glowTexture, publicImage, softShadowTexture, whenLoaded } from './parts/textures';

// 場景：機櫃、各區塊的檯面圖與機關（每種機關的繪製在 ./parts）、鐵軌、球、導覽軌跡與鏡頭。

const PX_PER_CM = 20;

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
const LAMP_OFF_TINT = new THREE.Color('#8f7d66');
const LAMP_ON_TINT = new THREE.Color('#ffffff');
const LAMP_ON = 0.95;

interface LampVis {
  key: string;
  mat: THREE.MeshStandardMaterial;
  /** 燈片（會隨亮暗換色）；靶身、洞口金環之類只調發光 */
  insert: boolean;
  halo?: THREE.MeshBasicMaterial;
}

interface FlashVis {
  el: ElementRT;
  mat: THREE.MeshStandardMaterial;
}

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
  lamps: LampVis[] = [];
  flashes: FlashVis[] = [];
  /** 有動畫的機關（旋轉片、洞、氣流、倒靶、高台淡出…） */
  parts: PartVis[] = [];
  overview: Rect;
  zoneRects = new Map<string, Rect>();
  elByKey = new Map<string, ElementRT>();
  private mats: Mats;

  constructor(
    canvas: HTMLCanvasElement,
    private game: Game,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = CONTRAST_PATCHED ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const theme = game.table.theme;
    this.mats = {
      lacquer: new THREE.MeshStandardMaterial({ color: theme.mats.wall, roughness: 0.28, metalness: 0.1 }),
      gold: new THREE.MeshStandardMaterial({ color: theme.mats.trim, roughness: 0.3, metalness: 0.85 }),
      rubber: new THREE.MeshStandardMaterial({ color: theme.mats.rubber, roughness: 0.6 }),
      vermilion: new THREE.MeshStandardMaterial({ color: theme.mats.sling, roughness: 0.35, metalness: 0.05 }),
    };
    this.scene.background = new THREE.Color(theme.background);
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
    this.ballShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(BALL_R * 3.2, BALL_R * 3.2),
      new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, opacity: 0.55, depthWrite: false, color: '#000000' }),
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

  /** 機櫃：版面主題的貼圖（可無縫重複） */
  private buildCabinet(): void {
    const [x0, y0, x1, y1] = this.overview;
    const w = x1 - x0 + 40;
    const h = y1 - y0 + 40;
    const cab = this.game.table.theme.cabinet;
    const mat = new THREE.MeshStandardMaterial({ color: cab.color, roughness: 0.45, metalness: 0.1 });
    const img = publicImage(cab.src);
    whenLoaded(img, () => {
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(w / cab.tile, h / cab.tile);
      t.needsUpdate = true;
      mat.map = t;
      mat.color.set('#ffffff');
      mat.needsUpdate = true;
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -0.3);
    this.scene.add(m);
  }

  private buildZone(z: ZoneDef): void {
    const [bx0, by0, bx1, by1] = z.bounds;
    const w = bx1 - bx0;
    const h = by1 - by0;
    // 長檯面降低解析度，避免手機上貼圖超過 4096
    const ppc = Math.min(PX_PER_CM, 4096 / h, 4096 / w);
    const tex = artTexture(z.art ?? { base: '#e8dcc0', layers: [] }, z.bounds, ppc, GRID ? (g) => drawGrid(g, z.bounds) : undefined);
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const pf = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0, color: PLAYFIELD_TINT }));
    pf.position.set(z.origin[0] + (bx0 + bx1) / 2, z.origin[1] + (by0 + by1) / 2, 0);
    this.scene.add(pf);

    const wallGeos: THREE.BufferGeometry[] = [];
    const goldGeos: THREE.BufferGeometry[] = [];
    const o = z.origin;
    const layerZ = (layer: string | undefined) => this.game.physics.layerOf(z.id, layer).z;
    for (const el of this.game.physics.elements.filter((e) => e.zone === z.id)) {
      const s = el.spec;
      const build = PARTS[s.kind] as ((el: ElementRT, s: ElementSpec, ctx: PartCtx) => PartVis | void) | undefined;
      if (!build) continue;
      const lz = layerZ(s.layer);
      const ctx: PartCtx = {
        game: this.game,
        zone: z,
        scene: this.scene,
        root: this.layerRoot(z.id, s.layer, lz),
        lz,
        P: (p: V): V => [o[0] + p[0], o[1] + p[1]],
        mats: this.mats,
        wallGeos,
        goldGeos,
        layerRoot: (layer) => this.layerRoot(z.id, layer, layerZ(layer)),
        lamp: (root, key, mat, opts) => this.addLamp(root, key, mat, opts),
        flash: (e, mat) => this.flashes.push({ el: e, mat }),
        contactShadow: (root, x, y, size, opacity) => this.contactShadow(root, x, y, size, opacity),
      };
      const vis = build(el, s, ctx);
      if (vis?.update) this.parts.push(vis);
    }
    if (GRID) this.gridLabels(z);
    if (wallGeos.length) this.scene.add(new THREE.Mesh(mergeGeometries(wallGeos), this.mats.lacquer));
    if (goldGeos.length) this.scene.add(new THREE.Mesh(mergeGeometries(goldGeos), this.mats.gold));

    for (const f of this.game.physics.flippers.filter((f) => f.zone === z.id)) {
      const grp = flipperMesh(f, this.game.physics.layers.get(f.layer)?.z ?? 0, this.mats);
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

  private buildRails(): void {
    const gold = new THREE.MeshStandardMaterial({ color: this.game.table.theme.mats.trim, roughness: 0.25, metalness: 0.9 });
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

  private topCam = new THREE.OrthographicCamera();
  /** 正上方俯視（正交投影，公分與像素等比）：center 是畫面中心的世界座標，scale 是每公分幾個 CSS 像素。標註工具用 */
  topDown: { center: V; scale: number } | null = null;

  private renderTop([cx, cy]: V, halfW: number, halfH: number): void {
    const c = this.topCam;
    c.left = -halfW;
    c.right = halfW;
    c.top = halfH;
    c.bottom = -halfH;
    c.near = 1;
    c.far = 600;
    c.position.set(cx, cy, 300);
    c.updateProjectionMatrix();
    this.renderer.render(this.scene, c);
  }

  /** 把一塊檯面（世界座標）俯視畫成圖，每公分 ppc 像素 */
  snapshot(r: Rect, ppc: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = Math.round((r[2] - r[0]) * ppc);
    out.height = Math.round((r[3] - r[1]) * ppc);
    const ratio = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(out.width, out.height, false);
    this.renderTop([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], (r[2] - r[0]) / 2, (r[3] - r[1]) / 2);
    // 畫完同一個 task 內就要複製：之後 WebGL 的緩衝會被清掉
    out.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0);
    this.renderer.setPixelRatio(ratio);
    this.resize();
    return out;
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

  /** 燈號：登記亮暗換色，並在下方加一圈光暈 */
  private addLamp(root: THREE.Object3D, key: string, mat: THREE.MeshStandardMaterial, opts: LampOptions = {}): void {
    const insert = opts.insert ?? true;
    let halo: THREE.MeshBasicMaterial | undefined;
    if (opts.halo) {
      halo = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const m = new THREE.Mesh(new THREE.CircleGeometry(opts.halo.r * 1.9, 32), halo);
      m.position.set(opts.halo.x, opts.halo.y, 0.02);
      // 光暈先畫，燈片蓋在上面：圖不會被洗白
      m.renderOrder = -1;
      root.add(m);
    }
    if (insert) {
      // 燈片不反光：暗燈要真的暗，不能被環境光照成灰色
      mat.roughness = 0.9;
      mat.metalness = 0;
      mat.envMapIntensity = 0;
      mat.color.copy(LAMP_OFF_TINT);
    }
    this.lamps.push({ key, mat, insert, halo });
  }

  private visZ = 0;
  private fallV = 0;

  render(dt: number): void {
    const g = this.game;
    const t = performance.now() / 1000;
    const [bx, by, bz0] = g.ball3();
    // 從高台邊緣掉下去：物理上換層是瞬間的，畫面上讓球依重力落下（只影響高度，不影響物理）
    let bz = bz0;
    // 掉層（高度一下子少了 1 cm 以上）才畫成自由落體；沿斜坡往下滾每幀只少幾公釐，照實際高度畫
    if (g.mode === 'free' && (this.fallV > 0 ? bz0 < this.visZ : bz0 < this.visZ - 1)) {
      this.fallV += 980 * dt;
      bz = Math.max(bz0, this.visZ - this.fallV * dt);
    } else this.fallV = 0;
    this.visZ = bz;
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

    const now = g.physics.time;
    const frame: FrameInfo = { dt, t, now, ball: [bx, by, bz], ballVisible: this.ball.visible };
    for (const p of this.parts) p.update!(frame);
    for (const [f, m] of this.flipperMeshes) m.rotation.z = f.angle;

    for (const l of this.lamps) {
      const st = g.lamps.get(l.key) ?? 'off';
      const el = this.elByKey.get(l.key);
      const flash = el?.hitAt !== undefined && now - el.hitAt < 0.15 ? LAMP_ON : 0;
      const it = Math.max(this.lampIntensity(st, t), flash);
      l.mat.emissiveIntensity = it;
      const k = Math.min(1, it / LAMP_ON);
      if (l.insert) l.mat.color.copy(LAMP_OFF_TINT).lerp(LAMP_ON_TINT, k);
      if (l.halo) l.halo.opacity = k * 0.9;
    }
    for (const f of this.flashes) {
      const since = f.el.hitAt !== undefined ? now - f.el.hitAt : 99;
      f.mat.emissiveIntensity = since < 0.12 ? 1.1 : 0;
    }

    this.animateTour(dt);
    this.rig.update(this.targetRect(dt), dt);
    const td = this.topDown;
    if (td) this.renderTop(td.center, window.innerWidth / 2 / td.scale, window.innerHeight / 2 / td.scale);
    else this.renderer.render(this.scene, this.camera);
  }
}
