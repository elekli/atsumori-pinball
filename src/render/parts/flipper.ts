import * as THREE from 'three';
import type { FlipperRT } from '../../engine/physics';
import type { Mats } from './context';

/** 打把：錐形輪廓（基部大圓 + 尖端小圓的外切線）、朱色腰帶、金轉軸 */
export function flipperMesh(f: FlipperRT, z: number, mats: Mats): THREE.Group {
  const shape = new THREE.Shape();
  const steps = 20;
  const outline: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / steps;
    outline.push(new THREE.Vector2(f.r0 * Math.cos(a), f.r0 * Math.sin(a)));
  }
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / steps;
    outline.push(new THREE.Vector2(f.length + f.r1 * Math.cos(a), f.r1 * Math.sin(a)));
  }
  shape.setFromPoints(outline);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 2 });
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#f2eadb', roughness: 0.35 }));
  const band = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#b3342a', roughness: 0.4 }));
  band.position.z = 0.75;
  band.scale.set(1.04, 1.12, 1);
  const grp = new THREE.Group();
  grp.add(mesh, band);
  grp.position.set(f.pivot[0], f.pivot[1], 0.1 + z);
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12).rotateX(Math.PI / 2), mats.gold);
  pin.position.z = 2.3;
  grp.add(pin);
  return grp;
}
