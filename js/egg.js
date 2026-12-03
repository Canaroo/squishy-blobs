// A speckled egg tinted with the colours of the blob inside. Three taps: crack, crack, hatch.
import * as THREE from 'three';
import { sfx, buzz } from './audio.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const H = 1.0; // egg height
const SEAM = 0.58; // where the shell splits, as a fraction of height
const N = 40;

function profile(from, to) {
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const t = from + (to - from) * (i / N);
    const x = 0.4 * Math.sin(t) * (1 + 0.1 * Math.cos(t));
    const y = (1 - Math.cos(t)) * 0.5 * H;
    pts.push(new THREE.Vector2(Math.max(0.0005, x), y));
  }
  return pts;
}
// angle t whose height is SEAM*H: (1 - cos t)/2 = SEAM
const T_SEAM = Math.acos(1 - 2 * SEAM);

function shellGeometry(from, to) {
  const g = new THREE.LatheGeometry(profile(from, to), 48);
  // map v to absolute height so cracks drawn on one texture line up across both halves
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, pos.getY(i) / H);
  return g;
}

function shellTexture(type) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const base = new THREE.Color(type.color2).lerp(new THREE.Color('#ffffff'), 0.55);
  g.fillStyle = '#' + base.getHexString();
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = Math.random() < 0.6 ? type.color : type.color2;
    g.globalAlpha = rnd(0.55, 0.95);
    g.beginPath();
    const x = rnd(0, 256), y = rnd(0, 256), r = rnd(3, 11);
    g.ellipse(x, y, r, r * rnd(0.7, 1.2), 0, 0, 7);
    g.fill();
    if (x < 12) { g.beginPath(); g.ellipse(x + 256, y, r, r, 0, 0, 7); g.fill(); }
    if (x > 244) { g.beginPath(); g.ellipse(x - 256, y, r, r, 0, 0, 7); g.fill(); }
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: g, tex: t };
}

export class Egg {
  constructor(world, type, x, z, delay = 0) {
    this.world = world;
    this.type = type;
    this.root = new THREE.Group();
    this.root.position.set(x, 4 + delay * 2.5, z);
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.vy = 0;
    this.sq = 1; this.sqV = 0;
    this.wob = 0; this.wobV = 0;
    this.taps = 0;
    this.state = 'drop';
    this.timer = rnd(1, 3);
    this.age = 0;
    this.obstacle = { x, z, r: 0.42, h: H };

    this.paint = shellTexture(type);
    this.mat = new THREE.MeshPhysicalMaterial({ map: this.paint.tex, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
    this.bottom = new THREE.Mesh(shellGeometry(0, T_SEAM), this.mat);
    this.top = new THREE.Mesh(shellGeometry(T_SEAM, Math.PI), this.mat);
    this.body.add(this.bottom, this.top);
    world.scene.add(this.root);
  }

  drawCracks(level) {
    const g = this.paint.ctx;
    const y0 = (1 - SEAM) * 256; // canvas y is flipped relative to v
    g.strokeStyle = '#5a3550';
    g.lineWidth = level === 1 ? 3 : 4;
    g.beginPath();
    const span = level === 1 ? [40, 150] : [0, 256];
    for (let x = span[0], i = 0; x <= span[1]; x += 10, i++) {
      const y = y0 + (i % 2 ? -9 : 9) * (level === 1 ? 0.8 : 1.2);
      if (x === span[0]) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    if (level === 2) {
      g.beginPath(); g.moveTo(180, y0); g.lineTo(196, y0 - 26); g.lineTo(188, y0 - 40); g.stroke();
      g.beginPath(); g.moveTo(70, y0); g.lineTo(60, y0 + 24); g.stroke();
    }
    this.paint.tex.needsUpdate = true;
  }

  hitTest(raycaster) {
    if (this.state !== 'idle') return false;
    return raycaster.intersectObject(this.root, true).length > 0;
  }

  rattle(s = 1) {
    this.wobV += (Math.random() < 0.5 ? -1 : 1) * 8 * s;
    this.sqV -= 2.5 * s;
  }

  // Returns true on the hatching tap.
  tap() {
    this.taps++;
    buzz(15);
    if (this.taps < 3) {
      this.rattle(1 + this.taps * 0.4);
      this.drawCracks(this.taps);
      sfx.pop(1.6 + this.taps * 0.2, 0.5);
      this.world.fx.sparkles(this.root.position.clone().setY(SEAM * H), 0xffffff, 6, 0.6);
      return false;
    }
    this.state = 'hatched';
    this.age = 0;
    const fx = this.world.fx;
    fx.addDebris(this.top, new THREE.Vector3(rnd(-1, 1), 7, -1), new THREE.Vector3(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)), 1.5);
    sfx.pop(0.9, 1);
    return true;
  }

  // The eggs you didn't pick vanish in a puff of smoke.
  puff() {
    this.state = 'puff';
    this.age = 0;
    this.world.fx.smoke(this.root.position.clone().setY(0.5));
  }

  update(dt) {
    this.age += dt;
    const r = this.root;
    if (this.state === 'drop' || this.state === 'idle') {
      this.vy -= 22 * dt;
      r.position.y += this.vy * dt;
      if (r.position.y < 0) {
        const sp = -this.vy;
        r.position.y = 0;
        this.vy = sp > 2 ? sp * 0.3 : 0;
        if (sp > 2) { this.sqV -= sp * 0.5; sfx.thud(1.6, Math.min(0.5, sp / 14)); }
        if (this.state === 'drop') this.state = 'idle';
      }
      // something's wriggling inside
      this.timer -= dt;
      if (this.state === 'idle' && this.timer < 0) {
        this.timer = rnd(1.5, 3.5);
        this.rattle(0.5);
      }
    }
    if (this.state === 'hatched') {
      const s = this.age < 1.2 ? 1 : Math.max(0.001, 1 - (this.age - 1.2) * 2.5);
      this.bottom.scale.setScalar(s);
    }
    if (this.state === 'puff') {
      const s = Math.max(0.001, 1 - this.age * 5);
      r.scale.set(s * 1.1, s, s * 1.1);
    }
    this.sqV += (-300 * (this.sq - 1) - 12 * this.sqV) * dt;
    this.sq = Math.max(0.6, Math.min(1.35, this.sq + this.sqV * dt));
    const sxz = 1 / Math.sqrt(this.sq);
    this.body.scale.set(sxz, this.sq, sxz);
    this.wobV += (-200 * this.wob - 6 * this.wobV) * dt;
    this.wob += this.wobV * dt;
    this.body.rotation.z = this.wob * 0.14;
    this.obstacle.x = r.position.x;
    this.obstacle.z = r.position.z;
  }

  get done() {
    return (this.state === 'puff' && this.age > 0.3) || (this.state === 'hatched' && this.age > 1.7);
  }

  dispose() {
    this.world.scene.remove(this.root);
    this.bottom.geometry.dispose();
    this.top.geometry.dispose();
    this.mat.dispose();
    this.paint.tex.dispose();
  }
}
