import * as THREE from 'three';
import type { PartBuilder } from './context';
import { vortexTexture } from './textures';

/**
 * 洞（地下通道、噴射洞、漩渦）：黑洞 + 發光金環；關上時蓋著漆蓋。
 * 漩渦多一片會轉的水面（打開時轉快、變亮）。地下通道的出口畫一圈金環。不寫字：亮的金環就是「可以進」。
 */
export const hole: PartBuilder<'hole'> = (el, s, ctx) => {
  const [x, y] = ctx.P(s.at);
  const pit = new THREE.Mesh(new THREE.CircleGeometry(s.r, 32), new THREE.MeshBasicMaterial({ color: '#050302' }));
  pit.position.set(x, y, 0.03);
  const rimMat = new THREE.MeshStandardMaterial({ color: ctx.mats.gold.color, roughness: 0.3, metalness: 0.85, emissive: new THREE.Color('#ffd27a'), emissiveIntensity: 0 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.24, 8, 32), rimMat);
  rim.position.set(x, y, 0.12);
  ctx.root.add(pit, rim);
  ctx.lamp(ctx.root, el.key, rimMat, { insert: false, halo: { x, y, r: s.r * 1.4 } });
  // 蓋子：關上時球滾過去不會掉
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(s.r + 0.1, s.r + 0.1, 0.3, 32).rotateX(Math.PI / 2),
    // 不反光：暗的蓋子要真的暗，不能被環境光照成灰白色
    new THREE.MeshStandardMaterial({ color: '#1a0f08', roughness: 0.8, metalness: 0, envMapIntensity: 0 }),
  );
  lid.position.set(x, y, 0.2);
  ctx.root.add(lid);
  let swirl: THREE.Mesh | undefined;
  let swirlMat: THREE.MeshBasicMaterial | undefined;
  if (s.vortex) {
    swirlMat = new THREE.MeshBasicMaterial({ map: vortexTexture(ctx.game.table.theme.vortex), transparent: true, depthWrite: false, opacity: 0.3 });
    swirl = new THREE.Mesh(new THREE.CircleGeometry(s.vortex.r, 48), swirlMat);
    swirl.position.set(x, y, 0.02);
    ctx.root.add(swirl);
  }
  if (!s.flight) {
    const ex = ctx.layerRoot(s.exit.layer);
    const [qx, qy] = ctx.P(s.exit.at);
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), new THREE.MeshBasicMaterial({ color: '#0b0705' }));
    mouth.position.set(qx, qy, 0.03);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.18, 8, 24), ctx.mats.gold);
    lip.position.set(qx, qy, 0.1);
    ex.add(mouth, lip);
  }
  let k = 0;
  return {
    update({ dt }) {
      const open = !!el.open;
      lid.visible = !open;
      k += ((open ? 1 : 0) - k) * Math.min(1, dt * 3);
      if (swirl && swirlMat) {
        // 和物理的 swirl 同向（正值順時針）
        swirl.rotation.z -= Math.sign(s.vortex!.swirl) * dt * (0.4 + k * 5);
        swirlMat.opacity = 0.3 + k * 0.65;
      }
    },
  };
};
