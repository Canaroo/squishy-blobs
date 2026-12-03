// The glowing friendship bubble that two best friends make. Tap it three times to hatch the Bestie.
// Same shape as GiftBox (hitTest, tap, update, done, solid) so it lives in world.boxes.
import * as THREE from 'three';
import { sfx, buzz } from './audio.js';

let GLOW = null;
function glowTexture() {
  if (GLOW) return GLOW;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,220,240,0.6)');
  grd.addColorStop(1, 'rgba(255,200,230,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  GLOW = new THREE.CanvasTexture(c);
  GLOW.colorSpace = THREE.SRGBColorSpace;
  return GLOW;
}

export class Bubble {
  constructor(world, from, to, color = '#ff8fc8') {
    this.world = world;
    this.root = new THREE.Group();
    this.root.position.copy(from);
    this.home = to.clone();
    this.taps = 0;
    this.age = 0;
    this.state = 'rise';
    this.popT = -1;
    this.r = 0.42;
    this.shell = new THREE.Mesh(new THREE.SphereGeometry(this.r, 32, 20), new THREE.MeshPhysicalMaterial({
      color: '#ffffff', roughness: 0.05, transmission: 0.9, thickness: 0.2, ior: 1.2, iridescence: 1,
      iridescenceIOR: 1.4, transparent: true, opacity: 0.85, depthWrite: false,
    }));
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glow.scale.setScalar(this.r * 2.6);
    this.core = new THREE.Mesh(new THREE.SphereGeometry(this.r * 0.32, 16, 12), new THREE.MeshBasicMaterial({ color }));
    this.root.add(this.glow, this.core, this.shell);
    this.root.scale.setScalar(0.05);
    world.scene.add(this.root);
    this.obstacle = { x: 0, z: 0, r: 0, h: 0 };
  }

  hitTest(raycaster) {
    if (this.state !== 'float') return false;
    const p = this.root.getWorldPosition(new THREE.Vector3());
    return raycaster.ray.distanceSqToPoint(p) < (this.r * 1.3) ** 2;
  }

  // Returns true when the bubble pops on the third tap.
  tap() {
    this.taps++;
    buzz(15);
    this.wob = 1;
    if (this.taps < 3) {
      sfx.tinkle(1 + this.taps * 0.2, 0.6);
      this.world.fx.sparkles(this.root.position, 0xffc2e6, 10, 0.6);
      return false;
    }
    this.state = 'pop';
    this.popT = 0;
    sfx.pop(1.2, 1);
    this.world.fx.sparkles(this.root.position, 0xffffff, 30, 1);
    return true;
  }

  update(dt) {
    this.age += dt;
    const r = this.root;
    if (this.state === 'rise') {
      r.position.lerp(this.home, Math.min(1, dt * 1.6));
      r.scale.setScalar(Math.min(1, r.scale.x + dt * 1.5));
      if (this.age > 1.4) this.state = 'float';
    }
    if (this.state === 'float') {
      r.position.y = this.home.y + Math.sin(this.age * 2) * 0.08;
      r.scale.setScalar(1);
    }
    this.wob = Math.max(0, (this.wob || 0) - dt * 3);
    const w = 1 + Math.sin(this.age * 30) * 0.12 * this.wob;
    this.shell.scale.set(w, 2 - w, w);
    this.glow.material.opacity = 0.75 + Math.sin(this.age * 3) * 0.2;
    if (this.state === 'pop') {
      this.popT += dt;
      r.scale.setScalar(Math.max(0.001, 1 + this.popT * 4));
      this.shell.material.opacity = Math.max(0, 0.85 - this.popT * 5);
      this.glow.material.opacity = Math.max(0, 1 - this.popT * 4);
      this.core.visible = false;
    }
  }

  get done() { return this.state === 'pop' && this.popT > 0.3; }
  get solid() { return false; }

  dispose() {
    this.world.scene.remove(this.root);
    this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  }
}
