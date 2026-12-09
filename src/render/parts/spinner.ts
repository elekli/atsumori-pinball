import * as THREE from 'three';
import type { V } from '../../engine/types';
import type { PartBuilder } from './context';

/** 旋轉片：兩柱 + 橫桿，片子吊在橫桿下；檯面上的金箭頭標出穿過的方向 */
export const spinner: PartBuilder<'spinner'> = (el, s, ctx) => {
  const [x, y] = ctx.P(s.at);
  const f = (s.facing * Math.PI) / 180;
  const along: V = [-Math.sin(f), Math.cos(f)];
  for (const k of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 3.2, 10).rotateX(Math.PI / 2), ctx.mats.gold);
    p.position.set(x + along[0] * k * (s.w / 2 + 0.3), y + along[1] * k * (s.w / 2 + 0.3), 1.6);
    ctx.root.add(p);
  }
  const axle = new THREE.Group();
  axle.position.set(x, y, 3);
  axle.rotation.z = f + Math.PI / 2;
  axle.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, s.w + 0.6, 8).rotateZ(Math.PI / 2), ctx.mats.gold));
  const flap = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(s.w, 0.14, 2.2), new THREE.MeshStandardMaterial({ color: '#e9dcc0', roughness: 0.35, metalness: 0.3 }));
  plate.position.z = -1.15;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.92, 0.16, 0.5), ctx.mats.vermilion);
  stripe.position.z = -1.15;
  flap.add(plate, stripe);
  axle.add(flap);
  ctx.root.add(axle);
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
  ctx.root.add(am);
  let vel = 0;
  let seen = -1;
  return {
    update({ dt }) {
      if (el.hitAt !== undefined && el.hitAt !== seen) {
        seen = el.hitAt;
        vel = (el.spinSpeed ?? 0) * 0.45;
      }
      flap.rotation.x += vel * dt;
      vel *= Math.exp(-dt * 0.9);
      if (vel < 0.6) {
        // 停下時回到垂下的角度
        const r = flap.rotation.x % (Math.PI * 2);
        flap.rotation.x = r + (Math.round(r / (Math.PI * 2)) * Math.PI * 2 - r) * Math.min(1, dt * 4);
        vel = 0;
      }
    },
  };
};
