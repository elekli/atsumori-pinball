import * as THREE from 'three';
import type { PartBuilder } from './context';
import { spriteTexture } from './textures';

/** Standup／倒靶：靶身 + 前方的 sprite 燈片；倒靶被打倒時沉下去 */
export const target: PartBuilder<'target' | 'drop'> = (el, s, ctx) => {
  const [x, y] = ctx.P(s.at);
  const drop = s.kind === 'drop';
  const face = new THREE.MeshStandardMaterial({
    color: drop ? '#f3ead6' : '#d9a13a',
    emissive: new THREE.Color('#ffcf7a'),
    emissiveIntensity: 0,
    roughness: 0.45,
  });
  const l = ctx.mats.lacquer;
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, s.w, 2.6), [face, l, l, l, face, l]);
  m.rotation.z = (s.facing * Math.PI) / 180;
  m.position.set(x, y, 1.3);
  ctx.root.add(m);
  ctx.contactShadow(ctx.root, x + 0.4, y - 0.6, s.w * 1.1, 0.55);
  // 靶前方的燈片
  const n = el.normal!;
  const off = drop ? 3.2 : 3.4;
  const r = drop ? 1.7 : 2.1;
  const tex = spriteTexture(s.sprite, drop ? '#f3ead6' : '#1d2f52', '#d4a548');
  const lm = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffe2a8'), emissiveIntensity: 0, roughness: 0.3 });
  const insert = new THREE.Mesh(new THREE.CircleGeometry(r, 32), lm);
  insert.position.set(x + n[0] * off, y + n[1] * off, 0.04);
  ctx.root.add(insert);
  ctx.lamp(ctx.root, el.key, lm, { halo: { x: insert.position.x, y: insert.position.y, r } });
  ctx.lamp(ctx.root, el.key, face, { insert: false });
  if (!drop) return;
  return {
    update({ dt }) {
      const goal = el.down ? -1.8 : 1.3;
      m.position.z += (goal - m.position.z) * Math.min(1, dt * 18);
    },
  };
};
