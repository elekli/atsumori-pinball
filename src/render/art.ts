import * as THREE from 'three';
import type { ArtSpec } from '../engine/types';
import { publicImage, whenLoaded } from './parts/textures';

/** 檯面底圖略壓暗，讓機關跳出來（檯面與高台的材質色） */
export const PLAYFIELD_TINT = '#cfc6b8';

const loaded = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;

type Rect = [number, number, number, number];
type G = CanvasRenderingContext2D;

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 等比例裁切：回傳來源圖要取的範圍（cover） */
function cover(img: HTMLImageElement, w: number, h: number): [number, number, number, number] {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (iw / ih > w / h) {
    const sw = ih * (w / h);
    return [(iw - sw) / 2, 0, sw, ih];
  }
  const sh = iw / (w / h);
  return [0, (ih - sh) / 2, iw, sh];
}

/** 把一張圖鋪進 rect（g 是區塊座標、y 朝上）；上下邊依 fade 淡出 */
function drawLayer(g: G, img: HTMLImageElement, [x0, y0, x1, y1]: Rect, fade: [number, number] = [0, 0]): void {
  const w = x1 - x0;
  const h = y1 - y0;
  const [sx, sy, sw, sh] = cover(img, w, h);
  let src: CanvasImageSource = img;
  let crop: [number, number, number, number] = [sx, sy, sw, sh];
  if (fade[0] > 0 || fade[1] > 0) {
    const off = document.createElement('canvas');
    off.width = Math.round(sw);
    off.height = Math.round(sh);
    const o = off.getContext('2d')!;
    o.drawImage(img, sx, sy, sw, sh, 0, 0, off.width, off.height);
    o.globalCompositeOperation = 'destination-out';
    const pxPerCm = off.height / h;
    // 畫布上方是 rect 的頂端（y1）
    if (fade[1] > 0) {
      const gr = o.createLinearGradient(0, 0, 0, fade[1] * pxPerCm);
      gr.addColorStop(0, 'rgba(0,0,0,1)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      o.fillStyle = gr;
      o.fillRect(0, 0, off.width, fade[1] * pxPerCm);
    }
    if (fade[0] > 0) {
      const gr = o.createLinearGradient(0, off.height, 0, off.height - fade[0] * pxPerCm);
      gr.addColorStop(0, 'rgba(0,0,0,1)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      o.fillStyle = gr;
      o.fillRect(0, off.height - fade[0] * pxPerCm, off.width, fade[0] * pxPerCm);
    }
    src = off;
    crop = [0, 0, off.width, off.height];
  }
  g.save();
  g.translate(x0, y1);
  g.scale(1, -1);
  g.drawImage(src, crop[0], crop[1], crop[2], crop[3], 0, 0, w, h);
  g.restore();
}

/** すやり霞：一條橫向的柔和底帶 + 幾片圓角長條的霞，蓋住兩張圖的接縫 */
function mist(g: G, [x0, , x1]: Rect, y: number, color: string, seed: number): void {
  const r = rand(seed);
  const band = g.createLinearGradient(0, y - 4, 0, y + 4);
  band.addColorStop(0, 'rgba(0,0,0,0)');
  band.addColorStop(0.5, color);
  band.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 0.55;
  g.fillStyle = band;
  g.fillRect(x0, y - 4, x1 - x0, 8);
  g.globalAlpha = 1;
  for (let i = 0; i < 5; i++) {
    const w = 16 + r() * 18;
    const h = 1.8 + r() * 1.6;
    const cx = x0 + r() * (x1 - x0);
    const cy = y + (r() - 0.5) * 3.2;
    g.beginPath();
    g.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2);
    const gr = g.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
    gr.addColorStop(0, color);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = 0.75;
    g.fillStyle = gr;
    g.fill();
    g.globalAlpha = 0.35;
    g.strokeStyle = '#6b4a1e';
    g.lineWidth = 0.08;
    g.stroke();
    g.globalAlpha = 1;
  }
}

/** 縫線帶：一條毛線粗的軟帶 + 兩排虛線針腳，蓋住兩張圖的接縫（呼嚕版面） */
function stitch(g: G, [x0, , x1]: Rect, y: number, color: string, seed: number): void {
  const r = rand(seed);
  const band = g.createLinearGradient(0, y - 3, 0, y + 3);
  band.addColorStop(0, 'rgba(0,0,0,0)');
  band.addColorStop(0.5, color);
  band.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = band;
  g.fillRect(x0, y - 3, x1 - x0, 6);
  // 毛線：一條略為起伏的粗線
  g.beginPath();
  const ph = r() * 6;
  for (let x = x0; x <= x1; x += 0.5) g.lineTo(x, y + Math.sin(x * 0.35 + ph) * 0.35);
  g.lineWidth = 0.9;
  g.strokeStyle = color;
  g.stroke();
  g.setLineDash([1.2, 0.9]);
  g.lineWidth = 0.18;
  g.strokeStyle = 'rgba(60,40,40,0.45)';
  for (const dy of [-1.6, 1.6]) {
    g.beginPath();
    g.moveTo(x0, y + dy);
    g.lineTo(x1, y + dy);
    g.stroke();
  }
  g.setLineDash([]);
}

/** 畫檯面圖；還沒載入的圖層先跳過（`artTexture` 在載入後重畫） */
export function paintArt(g: G, spec: ArtSpec, bounds: Rect): void {
  const [x0, y0, x1, y1] = bounds;
  g.fillStyle = spec.base;
  g.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
  for (const l of spec.layers) {
    const img = publicImage(l.src);
    if (loaded(img)) drawLayer(g, img, l.rect ?? bounds, l.fade);
  }
  spec.mist?.forEach((m, i) => (m.kind === 'stitch' ? stitch : mist)(g, bounds, m.y, m.color, m.seed ?? 17 + i * 31));
}

/**
 * 檯面圖的貼圖：canvas 設成區塊座標（y 朝上、ppc px/cm）畫 spec，每張圖載入後重畫。
 * `overlay` 在 spec 之後畫（例如 ?grid 格線）。
 */
export function artTexture(spec: ArtSpec, bounds: Rect, ppc: number, overlay?: (g: G) => void): THREE.CanvasTexture {
  const [x0, y0, x1, y1] = bounds;
  const c = document.createElement('canvas');
  c.width = Math.round((x1 - x0) * ppc);
  c.height = Math.round((y1 - y0) * ppc);
  const g = c.getContext('2d')!;
  g.setTransform(ppc, 0, 0, -ppc, -x0 * ppc, y1 * ppc);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const paint = () => {
    paintArt(g, spec, bounds);
    overlay?.(g);
    tex.needsUpdate = true;
  };
  paint();
  for (const l of spec.layers) {
    const img = publicImage(l.src);
    if (!loaded(img)) whenLoaded(img, paint);
  }
  return tex;
}
