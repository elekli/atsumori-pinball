import * as THREE from 'three';
import type { PartBuilder } from './context';

/** 氣流：範圍裡飄的白色風紋，打開時淡入 */
export const wind: PartBuilder<'wind'> = (el, s, ctx) => {
  const mat = new THREE.MeshBasicMaterial({ color: '#f4f8ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const streaks: THREE.Mesh[] = [];
  const [x0, y0, x1, y1] = s.rect;
  const o = ctx.zone.origin;
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6 + Math.random() * 2.4, 0.16), mat);
    m.position.set(o[0] + x0 + Math.random() * (x1 - x0), o[1] + y0 + Math.random() * (y1 - y0), 2.5 + Math.random() * 2);
    m.userData.seed = Math.random() * 100;
    ctx.root.add(m);
    streaks.push(m);
  }
  let k = 0;
  return {
    update({ dt, t }) {
      k += ((el.open ? 1 : 0) - k) * Math.min(1, dt * 2);
      mat.opacity = k * 0.4;
      if (k < 0.01) return;
      for (const m of streaks) {
        const sd = m.userData.seed as number;
        // 和物理的陣風同一組頻率（只是看起來一致，不必完全相同）
        const gx = Math.sin(1.3 * t + sd) + 0.6 * Math.sin(3.7 * t + sd * 2);
        const gy = Math.cos(1.1 * t + sd) + 0.6 * Math.sin(2.9 * t + sd * 3);
        const vx = s.force[0] * 0.25 + gx * s.gust * 0.12;
        const vy = s.force[1] * 0.25 + gy * s.gust * 0.12;
        m.position.x += vx * dt;
        m.position.y += vy * dt;
        m.rotation.z = Math.atan2(vy, vx);
        const lx = m.position.x - o[0];
        const ly = m.position.y - o[1];
        if (lx < x0) m.position.x += x1 - x0;
        if (lx > x1) m.position.x -= x1 - x0;
        if (ly < y0) m.position.y += y1 - y0;
        if (ly > y1) m.position.y -= y1 - y0;
      }
    },
  };
};
