// A big hamster wheel on the farm. A blob with energy to spare hops in and runs; the wheel spins
// with it. It faces the camera, so you see the blob running inside the ring.
import * as THREE from 'three';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });

export class Wheel {
  constructor(scene) {
    this.R = 0.95; // inner radius: room for the biggest grown-up blob
    this.depth = 0.95;
    this.root = new THREE.Group();
    this.spin = new THREE.Group();
    this.spin.position.y = this.R + 0.08;
    const rimMat = std('#ff8fc8', { metalness: 0.2, roughness: 0.4 });
    const rungMat = std('#fff3c4', { roughness: 0.5 });
    for (const z of [-this.depth / 2, this.depth / 2]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(this.R + 0.04, 0.05, 10, 56), rimMat);
      rim.position.z = z;
      this.spin.add(rim);
      if (z > 0) continue; // spokes and hub only at the back: the open front shows the runner
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, this.R, 6), rimMat);
        const a = (i / 6) * Math.PI * 2;
        sp.position.set(Math.cos(a) * this.R / 2, Math.sin(a) * this.R / 2, z);
        sp.rotation.z = a + Math.PI / 2;
        this.spin.add(sp);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 16), std('#ffd25e'));
      hub.rotation.x = Math.PI / 2;
      hub.position.z = z;
      this.spin.add(hub);
    }
    // solid back panel and a solid track, so it reads as one closed drum (open only at the front)
    const panel = new THREE.Mesh(new THREE.CircleGeometry(this.R + 0.04, 48), std('#ffd6ea', { roughness: 0.7 }));
    panel.position.z = -this.depth / 2 - 0.01;
    const track = new THREE.Mesh(new THREE.CylinderGeometry(this.R + 0.07, this.R + 0.07, this.depth, 48, 1, true),
      std('#fff3c4', { roughness: 0.6, side: THREE.DoubleSide }));
    track.rotation.x = Math.PI / 2;
    this.spin.add(panel, track);
    // the running surface: rungs across the ring
    const n = 30;
    const rung = new THREE.CylinderGeometry(0.03, 0.03, this.depth, 6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const m = new THREE.Mesh(rung, rungMat);
      m.rotation.x = Math.PI / 2;
      m.position.set(Math.cos(a) * (this.R + 0.04), Math.sin(a) * (this.R + 0.04), 0);
      this.spin.add(m);
    }
    // stand: an A-frame behind the wheel
    const legMat = std('#8fd3ff', { roughness: 0.5 });
    for (const z of [-this.depth / 2 - 0.1]) { // one stand at the back, so nothing hides the runner
      for (const s of [-1, 1]) {
        const h = this.R + 0.2;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, Math.hypot(h, 0.55), 8), legMat);
        leg.position.set(s * 0.275, h / 2, z);
        leg.rotation.z = s * Math.atan2(0.55, h);
        this.root.add(leg);
      }
      const axle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), legMat);
      axle.position.set(0, this.R + 0.08, z);
      this.root.add(axle);
    }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(this.R * 0.9, this.R, 0.06, 32), std('#c9f0b0', { roughness: 0.9 }));
    base.scale.z = 0.62;
    base.position.y = 0.03;
    this.root.add(base, this.spin);
    scene.add(this.root);
    this.speed = 0;
    this.runner = null;
    this.obstacle = { x: 0, z: 0, r: 0.95, h: 2, skip: null, soft: true };
  }

  place(x, z) {
    this.root.position.set(x, 0, z);
    this.obstacle.x = x;
    this.obstacle.z = z;
  }

  get pos() { return this.root.position; }
  get spot() { return this.root.position; }

  // Is a point (on the floor) inside the wheel?
  contains(p, margin = 0) {
    return Math.abs(p.x - this.pos.x) < this.R * 0.8 + margin && Math.abs(p.z - this.pos.z) < this.depth / 2 + 0.3 + margin;
  }

  hit(raycaster) {
    // the wheel is mostly open space, so test against its whole box
    if (!this.root.visible) return false;
    this.box = (this.box || new THREE.Box3()).setFromObject(this.root);
    return raycaster.ray.intersectsBox(this.box);
  }

  update(dt) {
    const want = this.runner ? -(this.runner.wheelDir || 1) * 6.5 : 0;
    this.speed += (want - this.speed) * Math.min(1, dt * (this.runner ? 1.5 : 0.6));
    this.spin.rotation.z += this.speed * dt * 0.5;
    this.obstacle.skip = this.runner;
  }
}
