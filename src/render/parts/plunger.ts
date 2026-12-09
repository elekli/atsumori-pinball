import * as THREE from 'three';
import type { PartBuilder } from './context';

/** 出球桿：金桿 + 橡膠頭（拉越滿退越多）+ 出球道頂端的閘 */
export const plunger: PartBuilder<'plunger'> = (_el, s, ctx) => {
  const [l0, l1] = s.lane;
  const [x, y] = ctx.P([(l0 + l1) / 2, s.restY]);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 6, 16), ctx.mats.gold);
  rod.position.set(x, y - 3, 1.2);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.8, 20), ctx.mats.rubber);
  tip.position.set(0, 3, 0);
  rod.add(tip);
  ctx.root.add(rod);
  const [ga, gb] = [ctx.P(s.gate[0]), ctx.P(s.gate[1])];
  const len = Math.hypot(gb[0] - ga[0], gb[1] - ga[1]);
  const gm = new THREE.Mesh(new THREE.BoxGeometry(len, 0.25, 1.2), ctx.mats.gold);
  gm.rotation.z = Math.atan2(gb[1] - ga[1], gb[0] - ga[0]);
  gm.position.set((ga[0] + gb[0]) / 2, (ga[1] + gb[1]) / 2, 1.8);
  ctx.root.add(gm);
  const restY = y - 3;
  return {
    update() {
      rod.position.y = restY - ctx.game.plungerCharge * 3.5;
    },
  };
};
