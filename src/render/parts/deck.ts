import * as THREE from 'three';
import { BALL_R } from '../../engine/frame';
import { onArtLoaded, paintArt } from '../art';
import type { PartBuilder } from './context';

/** 檯面底圖略壓暗，讓機關跳出來 */
export const PLAYFIELD_TINT = '#cfc6b8';
/** 球在高台底下時，高台的不透明度 */
const DECK_FADE = 0.3;

/** 高台：抬高的檯面（有自己的底圖）+ 側裙 + 影子；地面上的球跑到底下時淡出，不遮住球 */
export const deck: PartBuilder<'deck'> = (_el, spec, ctx) => {
  const o = ctx.zone.origin;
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
  const art = ctx.zone.deckArt?.[spec.id] ?? { base: spec.color ?? '#e8dcc0', layers: [] };
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const paint = () => {
    paintArt(g, art, [x0, y0, x1, y1]);
    tex.needsUpdate = true;
  };
  paint();
  onArtLoaded(art, paint);
  // ShapeGeometry 的 UV 就是頂點座標，換算到貼圖範圍
  tex.repeat.set(1 / (x1 - x0), 1 / (y1 - y0));
  tex.offset.set(-(x0 + o[0]) / (x1 - x0), -(y0 + o[1]) / (y1 - y0));
  const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, color: PLAYFIELD_TINT, transparent: true });
  const top = new THREE.Mesh(new THREE.ShapeGeometry(shape), topMat);
  top.position.z = spec.z;
  const skirtMat = new THREE.MeshStandardMaterial({ color: '#1a1210', roughness: 0.35, metalness: 0.15, transparent: true });
  const skirt = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: spec.z - 0.02, bevelEnabled: false }), skirtMat);
  const edge = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(world.map((v) => new THREE.Vector3(v.x, v.y, spec.z + 0.03))),
    new THREE.LineBasicMaterial({ color: '#d4a548' }),
  );
  const shadow = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(world.map((v) => new THREE.Vector2(v.x + spec.z * 0.15, v.y - spec.z * 0.22)))),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false }),
  );
  shadow.position.z = 0.03;
  shadow.renderOrder = -1;
  ctx.scene.add(top, skirt, edge, shadow);
  const box = [o[0] + x0, o[1] + y0, o[0] + x1, o[1] + y1];
  let k = 0;
  return {
    update({ dt, ball: [bx, by, bz], ballVisible }) {
      // 高台底下有球（地面或比高台低的斜坡上）就淡出，像 Space Cadet 一樣立體結構不遮球
      const m = BALL_R + 0.5;
      const under = ballVisible && bz < spec.z && bx > box[0] - m && bx < box[2] + m && by > box[1] - m && by < box[3] + m;
      k += ((under ? 1 : 0) - k) * Math.min(1, dt * 10);
      const opacity = 1 - (1 - DECK_FADE) * k;
      for (const mat of [topMat, skirtMat]) {
        mat.opacity = opacity;
        mat.depthWrite = k < 0.05;
      }
    },
  };
};
