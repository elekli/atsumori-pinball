import * as THREE from 'three';
import type { PartBuilder } from './context';
import { spriteTexture } from './textures';

/** Bumper：漆底座 + 橡膠身 + sprite 蓋子，打中時蓋子發光 */
export const bumper: PartBuilder<'bumper'> = (el, s, ctx) => {
  const [x, y] = ctx.P(s.at);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 1.15, s.r * 1.2, 0.6, 28).rotateX(Math.PI / 2), ctx.mats.lacquer);
  base.position.set(x, y, 0.3);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.95, s.r, 2.0, 28).rotateX(Math.PI / 2), ctx.mats.rubber);
  body.position.set(x, y, 1.4);
  const tex = spriteTexture(s.sprite, '#b3342a', '#d4a548');
  const capMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0,
    roughness: 0.85,
    // 有圖的蓋子少反射環境光，否則顏色被洗白
    envMapIntensity: 0.15,
    color: '#e2d9cc',
  });
  const cap = new THREE.Mesh(new THREE.CircleGeometry(s.r * 1.05, 32), capMat);
  cap.position.set(x, y, 2.45);
  ctx.root.add(base, body, cap);
  ctx.contactShadow(ctx.root, x + 0.5, y - 0.8, s.r * 3.2, 0.75);
  ctx.flash(el, capMat);
};
