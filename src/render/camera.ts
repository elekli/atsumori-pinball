import * as THREE from 'three';

/** [x0, y0, x1, y1]（世界座標） */
export type Rect = [number, number, number, number];

// 鏡頭：追 TableView.targetRect() 給的框（區塊、特色小區域、整張版面）。
// 以指數平滑追目標，避免切換時跳動。

const TILT = (16 * Math.PI) / 180;

export class CameraRig {
  private center = new THREE.Vector3();
  private dist = 200;

  constructor(private camera: THREE.PerspectiveCamera) {}

  private fit(r: Rect): { c: THREE.Vector3; d: number } {
    const w = r[2] - r[0];
    const h = r[3] - r[1];
    const vt = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const aspect = this.camera.aspect;
    // 傾斜會讓近端（下緣）變寬，留一點餘裕
    const d = Math.max((h / 2) / vt / Math.cos(TILT) * 1.02, (w / 2) / (vt * aspect) * 1.1);
    return { c: new THREE.Vector3((r[0] + r[2]) / 2, (r[1] + r[3]) / 2 - h * 0.02, 0), d };
  }

  snap(r: Rect): void {
    const { c, d } = this.fit(r);
    this.center.copy(c);
    this.dist = d;
    this.apply();
  }

  update(r: Rect, dt: number): void {
    const { c, d } = this.fit(r);
    // 拉遠比拉近快：速度感來自突然拉開的視野
    const k = 1 - Math.exp(-dt * 3.2);
    const kd = 1 - Math.exp(-dt * (d > this.dist ? 4.5 : 1.8));
    this.center.lerp(c, k);
    this.dist += (d - this.dist) * kd;
    this.apply();
  }

  private apply(): void {
    const cam = this.camera;
    cam.position.set(this.center.x, this.center.y - Math.sin(TILT) * this.dist, Math.cos(TILT) * this.dist);
    cam.lookAt(this.center);
  }
}
