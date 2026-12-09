import * as THREE from 'three';
import type { PartBuilder } from './context';
import { spriteTexture } from './textures';

/** 托盤：黑洞 + 金環，彈出方向的反側一片 sprite 燈片 */
export const saucer: PartBuilder<'saucer'> = (el, s, ctx) => {
  const [x, y] = ctx.P(s.at);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(s.r, 32), new THREE.MeshBasicMaterial({ color: '#050302' }));
  hole.position.set(x, y, 0.02);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.22, 8, 32), ctx.mats.gold);
  ring.position.set(x, y, 0.15);
  ctx.root.add(hole, ring);
  const d = Math.hypot(s.eject[0], s.eject[1]);
  const lx = x - (s.eject[0] / d) * (s.r + 2.6);
  const ly = y - (s.eject[1] / d) * (s.r + 2.6);
  const tex = spriteTexture(s.sprite, '#b3342a', '#d4a548');
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffd0a0'), emissiveIntensity: 0 });
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), mat);
  lamp.position.set(lx, ly, 0.04);
  ctx.root.add(lamp);
  ctx.lamp(ctx.root, el.key, mat, { halo: { x: lx, y: ly, r: 2.2 } });
};
