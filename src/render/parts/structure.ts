import * as THREE from 'three';
import type { V } from '../../engine/types';
import type { PartBuilder } from './context';

export const WALL_H = 2.4;

/** 牆：漆黑擋板 + 金邊，整區合併成一個 mesh */
export const wall: PartBuilder<'wall'> = (_el, s, ctx) => {
  if (s.visible === false) return;
  const pts = s.points.map(ctx.P);
  if (s.closed) pts.push(pts[0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-3) continue;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const box = new THREE.BoxGeometry(len, 0.7, WALL_H);
    box.rotateZ(ang);
    box.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, WALL_H / 2 + ctx.lz);
    ctx.wallGeos.push(box);
    const top = new THREE.BoxGeometry(len, 0.3, 0.12);
    top.rotateZ(ang);
    top.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, WALL_H + 0.06 + ctx.lz);
    ctx.goldGeos.push(top);
  }
  for (const p of pts) {
    const cyl = new THREE.CylinderGeometry(0.35, 0.35, WALL_H, 10);
    cyl.rotateX(Math.PI / 2);
    cyl.translate(p[0], p[1], WALL_H / 2 + ctx.lz);
    ctx.wallGeos.push(cyl);
  }
};

/** 柱：橡膠圈 + 金頂 */
export const post: PartBuilder<'post'> = (_el, s, ctx) => {
  const [x, y] = ctx.P(s.at);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r, 2, 20).rotateX(Math.PI / 2), ctx.mats.rubber);
  m.position.set(x, y, 1);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.6, s.r * 0.6, 0.4, 16).rotateX(Math.PI / 2), ctx.mats.gold);
  cap.position.set(x, y, 2.2);
  ctx.root.add(m, cap);
  ctx.contactShadow(ctx.root, x, y, s.r * 2.6, 0.5);
};

/** 彈弓：朱漆三角 + 反彈邊的橡膠帶，打中時發光 */
export const sling: PartBuilder<'sling'> = (el, s, ctx) => {
  const shape = new THREE.Shape(s.tri.map((p) => new THREE.Vector2(...ctx.P(p))));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.2, bevelSegments: 2 });
  const mat = ctx.mats.vermilion.clone();
  mat.emissive = new THREE.Color('#ff7a3a');
  mat.emissiveIntensity = 0;
  ctx.root.add(new THREE.Mesh(geo, mat));
  ctx.flash(el, mat);
  const f = el.face!;
  const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
  const band = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, 1.4), ctx.mats.rubber);
  band.rotation.z = Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]);
  const mid: V = [(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2];
  band.position.set(mid[0] + f.n[0] * 0.35, mid[1] + f.n[1] * 0.35, 1.1);
  ctx.root.add(band);
};
