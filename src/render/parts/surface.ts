import * as THREE from 'three';
import type { PartBuilder } from './context';
import { materialTexture } from './textures';

/**
 * 材質區：半透明的材質貼圖蓋在底圖上（地毯、瓦楞紙、出風口），讓玩家看得出這塊地板不一樣。
 * 出風口的格柵上有往上飄的微光，表示一直在吹。
 */
export const surface: PartBuilder<'surface'> = (_el, s, ctx) => {
  const tex = materialTexture(s.material);
  if (!tex) return;
  const shape = new THREE.Shape(s.points.map((p) => new THREE.Vector2(...ctx.P(p))));
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0.62, roughness: 0.95, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
  mesh.position.z = 0.012;
  mesh.renderOrder = -1;
  ctx.root.add(mesh);
  if (s.material !== 'air') return;
  const glow = new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending });
  const shimmer = new THREE.Mesh(new THREE.ShapeGeometry(shape), glow);
  shimmer.position.z = 0.4;
  ctx.root.add(shimmer);
  return {
    update({ t }) {
      glow.opacity = 0.12 + 0.1 * Math.sin(t * 7);
    },
  };
};
