import * as THREE from 'three';
import type { PartBuilder } from './context';
import { arrowTexture, spriteTexture } from './textures';

/**
 * 燈片與感應片：有 sprite 畫圓形圖，否則畫箭頭（指向該打的目標）。感應片多一條金線。
 */
export const insert: PartBuilder<'rollover' | 'lamp'> = (el, s, ctx) => {
  const [x, y] = ctx.P(s.at);
  const color = s.kind === 'lamp' && s.color ? s.color : '#d9a13a';
  const rr = s.r * (s.kind === 'rollover' ? 2.2 : 1.35);
  const arrow = !s.sprite;
  const tex = arrow ? arrowTexture(color) : spriteTexture(s.sprite, color, '#f6ecd6');
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffd27a'),
    emissiveIntensity: 0,
    transparent: true,
    alphaTest: arrow ? 0.4 : 0,
  });
  const m = arrow ? new THREE.Mesh(new THREE.PlaneGeometry(rr * 2, rr * 2), mat) : new THREE.Mesh(new THREE.CircleGeometry(rr, 32), mat);
  // 箭頭貼圖朝上（90°），轉到指定朝向
  if (arrow) m.rotation.z = (((s.arrow ?? 90) - 90) * Math.PI) / 180;
  m.position.set(x, y, 0.03);
  ctx.root.add(m);
  ctx.lamp(ctx.root, el.key, mat, { halo: { x, y, r: rr } });
  if (s.kind === 'rollover') {
    const wire = new THREE.Mesh(new THREE.TorusGeometry(s.r * 0.9, 0.08, 6, 20, Math.PI), ctx.mats.gold);
    wire.position.set(x, y, 0.1);
    wire.rotation.x = Math.PI / 2;
    ctx.root.add(wire);
  }
};
