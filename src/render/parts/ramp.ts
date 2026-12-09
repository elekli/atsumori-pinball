import * as THREE from 'three';
import { rampHeight } from '../../engine/physics';
import type { V } from '../../engine/types';
import type { PartBuilder } from './context';

/** 斜坡：透明壓克力底板 + 兩側護欄 + 金邊 + 支柱 + 地面影子 */
export const ramp: PartBuilder<'ramp'> = (_el, spec, ctx) => {
  const r = ctx.game.physics.layerOf(ctx.zone.id, spec.id).ramp!;
  // 細分折線，讓高度平滑
  const pts: { p: V; h: number; n: V }[] = [];
  for (let i = 0; i < r.path.length - 1; i++) {
    const a = r.path[i];
    const b = r.path[i + 1];
    const l = r.cum[i + 1] - r.cum[i];
    const steps = Math.max(1, Math.ceil(l / 1.2));
    for (let k = 0; k < steps + (i === r.path.length - 2 ? 1 : 0); k++) {
      const u = k / steps;
      pts.push({ p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], h: rampHeight(r, r.cum[i] + l * u), n: [0, 0] });
    }
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(i - 1, 0)].p;
    const b = pts[Math.min(i + 1, pts.length - 1)].p;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    pts[i].n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  }
  const hw = r.width / 2 + 0.25;
  const strip = (fn: (q: (typeof pts)[number], side: number) => [number, number, number]) => {
    const pos: number[] = [];
    const idx: number[] = [];
    pts.forEach((q, i) => {
      pos.push(...fn(q, -1), ...fn(q, 1));
      if (i > 0) {
        const o = (i - 1) * 2;
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const scene = ctx.scene;
  const floorMat = new THREE.MeshStandardMaterial({ color: '#bcd6e4', transparent: true, opacity: 0.5, roughness: 0.15, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  scene.add(new THREE.Mesh(strip((q, side) => [q.p[0] + q.n[0] * hw * side, q.p[1] + q.n[1] * hw * side, q.h + 0.05]), floorMat));
  const wallMat = new THREE.MeshStandardMaterial({ color: '#e8f2f8', transparent: true, opacity: 0.32, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  for (const side of [-1, 1]) {
    scene.add(new THREE.Mesh(strip((q, k) => [q.p[0] + q.n[0] * hw * side, q.p[1] + q.n[1] * hw * side, q.h + (k > 0 ? 2.2 : 0.05)]), wallMat));
    const rim = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q.p[0] + q.n[0] * hw * side, q.p[1] + q.n[1] * hw * side, q.h + 2.2)));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(rim, pts.length * 2, 0.16, 6, false), ctx.mats.gold));
  }
  const step = Math.max(1, Math.round(10 / 1.2));
  for (let i = step; i < pts.length - 1; i += step) {
    const q = pts[i];
    if (q.h < 1.5) continue;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, q.h, 8).rotateX(Math.PI / 2), ctx.mats.gold);
      post.position.set(q.p[0] + q.n[0] * hw * side, q.p[1] + q.n[1] * hw * side, q.h / 2);
      scene.add(post);
    }
  }
  // 地面上的影子（隨高度往右下偏）
  const shm = new THREE.Mesh(
    strip((q, side) => [q.p[0] + q.n[0] * hw * side + q.h * 0.12, q.p[1] + q.n[1] * hw * side - q.h * 0.18, 0.03]),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }),
  );
  shm.renderOrder = -1;
  scene.add(shm);
};
