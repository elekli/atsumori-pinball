import * as THREE from 'three';

// 機關共用的貼圖：柔和陰影、光暈、sprite 圓形圖、箭頭燈片。盤面不寫字。

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let shadowTex: THREE.Texture | null = null;
export function softShadowTexture(): THREE.Texture {
  shadowTex ??= canvasTex(
    64,
    (g) => {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.45, 'rgba(0,0,0,0.6)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    },
    false,
  );
  return shadowTex;
}

let glowTex: THREE.Texture | null = null;
export function glowTexture(): THREE.Texture {
  glowTex ??= canvasTex(64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,214,140,1)');
    grad.addColorStop(0.5, 'rgba(255,190,90,0.55)');
    grad.addColorStop(1, 'rgba(255,170,60,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
  return glowTex;
}

const images = new Map<string, HTMLImageElement>();
/** public/ 下的圖（相對路徑，例如 `sprites/moon.webp`）；同一張只載一次 */
export function publicImage(path: string): HTMLImageElement {
  let img = images.get(path);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = `${import.meta.env.BASE_URL}${path}`;
    images.set(path, img);
  }
  return img;
}

export function whenLoaded(img: HTMLImageElement, fn: () => void): void {
  if (img.complete && img.naturalWidth) fn();
  else img.addEventListener('load', fn, { once: true });
}

/** 圓形 sprite（public/sprites/*.webp）裁成圓、加深色外圈與金環；圖載入前（或失敗）是純色圓片 */
export function spriteTexture(sprite: string | undefined, bg: string, ring: string): THREE.CanvasTexture {
  const ringed = (g: CanvasRenderingContext2D, s: number) => {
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
  };
  const t = canvasTex(256, (g, s) => {
    g.fillStyle = bg;
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2 - 2, 0, Math.PI * 2);
    g.fill();
    ringed(g, s);
  });
  t.anisotropy = 4;
  if (!sprite) return t;
  const img = publicImage(`sprites/${sprite}.webp`);
  whenLoaded(img, () => {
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
    ringed(g, s);
    t.needsUpdate = true;
  });
  return t;
}

/** 箭頭燈片（朝上；mesh 再旋轉）：pinball 的進度箭頭，透明底 */
export function arrowTexture(color: string): THREE.CanvasTexture {
  return canvasTex(128, (g, s) => {
    const path = () => {
      g.beginPath();
      g.moveTo(s * 0.5, s * 0.06);
      g.lineTo(s * 0.92, s * 0.6);
      g.lineTo(s * 0.68, s * 0.6);
      g.lineTo(s * 0.68, s * 0.94);
      g.lineTo(s * 0.32, s * 0.94);
      g.lineTo(s * 0.32, s * 0.6);
      g.lineTo(s * 0.08, s * 0.6);
      g.closePath();
    };
    const grad = g.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#fff6dc');
    grad.addColorStop(0.35, color);
    grad.addColorStop(1, color);
    path();
    g.fillStyle = grad;
    g.fill();
    g.lineJoin = 'round';
    g.lineWidth = s * 0.06;
    g.strokeStyle = '#140d09';
    g.stroke();
  });
}

/** 漩渦水面：版面主題的漩渦圖（例如 art/uzu.webp）裁成圓、邊緣淡出；沒有圖或載入前是程序畫的螺旋 */
export function vortexTexture(src?: string): THREE.CanvasTexture {
  const t = canvasTex(512, (g, s) => {
    const c = s / 2;
    const grad = g.createRadialGradient(c, c, 12, c, c, c);
    grad.addColorStop(0, 'rgba(4,10,18,1)');
    grad.addColorStop(0.35, 'rgba(20,48,70,0.85)');
    grad.addColorStop(1, 'rgba(40,90,120,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    g.lineCap = 'round';
    for (let arm = 0; arm < 5; arm++) {
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const u = i / 60;
        const a = arm * ((Math.PI * 2) / 5) + u * Math.PI * 2.2;
        const r = s * (0.04 + u * 0.44);
        g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      }
      g.strokeStyle = 'rgba(190,225,240,0.55)';
      g.lineWidth = s * 0.02;
      g.stroke();
    }
  });
  if (!src) return t;
  const img = publicImage(src);
  whenLoaded(img, () => {
    const cv = t.image as HTMLCanvasElement;
    const g = cv.getContext('2d')!;
    const s = cv.width;
    g.clearRect(0, 0, s, s);
    g.drawImage(img, 0, 0, s, s);
    // 邊緣淡出：和底圖融在一起
    g.globalCompositeOperation = 'destination-in';
    const mask = g.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mask;
    g.fillRect(0, 0, s, s);
    g.globalCompositeOperation = 'source-over';
    t.needsUpdate = true;
  });
  return t;
}

const materialTex = new Map<string, THREE.CanvasTexture>();
/**
 * 材質區的可重複貼圖（每 cm 一格的 UV 下，一張貼圖蓋 8 cm 見方）：
 * 地毯是絨毛點、瓦楞紙是一道道楞、氣墊是出風口的格柵。漆面與木地板不畫（底圖就是）。
 */
export function materialTexture(material: string): THREE.CanvasTexture | null {
  if (material === 'lacquer' || material === 'beech') return null;
  let t = materialTex.get(material);
  if (t) return t;
  t = canvasTex(128, (g, s) => {
    if (material === 'carpet') {
      g.fillStyle = '#c8665a';
      g.fillRect(0, 0, s, s);
      // 絨毛：可重現的亂數點，兩種深淺
      let seed = 7;
      const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = r() < 0.5 ? 'rgba(255,214,190,0.35)' : 'rgba(90,30,30,0.3)';
        g.fillRect(r() * s, r() * s, 1.6, 1.6);
      }
    } else if (material === 'cardboard') {
      g.fillStyle = '#c99c68';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 8) {
        const grad = g.createLinearGradient(0, y, 0, y + 8);
        grad.addColorStop(0, 'rgba(90,55,25,0.35)');
        grad.addColorStop(0.5, 'rgba(255,230,190,0.25)');
        grad.addColorStop(1, 'rgba(90,55,25,0.35)');
        g.fillStyle = grad;
        g.fillRect(0, y, s, 8);
      }
    } else if (material === 'air') {
      g.fillStyle = '#3a4048';
      g.fillRect(0, 0, s, s);
      g.fillStyle = '#0d1014';
      for (let y = 6; y < s; y += 16) for (let x = 6; x < s; x += 32) g.fillRect(x, y, 22, 5);
    } else {
      g.fillStyle = '#a08a6a';
      g.fillRect(0, 0, s, s);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 8, 1 / 8);
  materialTex.set(material, t);
  return t;
}
