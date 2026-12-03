// A wrapped mystery box. Tap 1 pops the bow, tap 2 rips the ribbons off, tap 3 bursts it open.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { sfx, buzz } from './audio.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const W = 0.9, H = 0.72, T = 0.05;

export const BOX_STYLES = [
  { paper: '#7c4dff', ink: '#b9a2ff', ribbon: '#ff4f9a', pattern: 'dots' },
  { paper: '#00bfa5', ink: '#7ff0dc', ribbon: '#ffe14d', pattern: 'stripes' },
  { paper: '#ff7043', ink: '#ffc2a8', ribbon: '#7c4dff', pattern: 'stars' },
  { paper: '#29b6f6', ink: '#b3e5fc', ribbon: '#ff4f9a', pattern: 'zigzag' },
  { paper: '#ec407a', ink: '#ffb3cf', ribbon: '#ffffff', pattern: 'hearts' },
  { paper: '#ffca28', ink: '#fff0b3', ribbon: '#00bfa5', pattern: 'dots' },
];
// The shiny present a new friend arrives in.
export const FOIL_STYLE = { paper: '#e8c75a', ink: '#fff4c2', ribbon: '#ff4f9a', pattern: 'stars', foil: true };

const texCache = new Map();
function paperTexture(style) {
  const key = style.paper + style.pattern;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = style.paper;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = style.ink;
  g.strokeStyle = style.ink;
  g.lineWidth = 14;
  const star = (x, y, r) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.fill();
  };
  const heart = (x, y, r) => {
    g.beginPath();
    g.moveTo(x, y + r * 0.9);
    g.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.4, x, y - r * 0.4);
    g.bezierCurveTo(x + r * 0.6, y - r * 1.4, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
    g.fill();
  };
  for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) {
    const px = x * 64 + (y % 2) * 32 - 32, py = y * 64 + 32;
    if (style.pattern === 'dots') { g.beginPath(); g.arc(px, py, 12, 0, 7); g.fill(); }
    if (style.pattern === 'stars') star(px, py, 16);
    if (style.pattern === 'hearts') heart(px, py, 14);
  }
  if (style.pattern === 'stripes') for (let i = -256; i < 512; i += 48) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke();
  }
  if (style.pattern === 'zigzag') for (let y = 20; y < 256; y += 52) {
    g.beginPath();
    for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + ((x / 32) % 2 ? 16 : 0));
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

export class GiftBox {
  constructor(world, x, z, style, delay = 0) {
    this.world = world;
    this.style = style;
    this.root = new THREE.Group();
    this.root.position.set(x, 5 + delay * 3, z);
    this.home = new THREE.Vector3(x, 0, z);
    this.vy = 0;
    this.sq = 1; this.sqV = 0;
    this.wob = 0; this.wobV = 0;
    this.taps = 0;
    this.state = 'drop';
    this.timer = rnd(1.5, 3.5);
    this.openT = -1;
    this.age = 0;
    this.obstacle = { x, z, r: 0.62, h: H + 0.25 };

    const paper = style.foil
      ? new THREE.MeshPhysicalMaterial({ map: paperTexture(style), metalness: 0.75, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.6, envMapIntensity: 1.6 })
      : new THREE.MeshPhysicalMaterial({ map: paperTexture(style), roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    const inside = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.paper).multiplyScalar(0.55), roughness: 0.9 });
    const ribbon = new THREE.MeshPhysicalMaterial({ color: style.ribbon, roughness: 0.25, sheen: 1, sheenColor: new THREE.Color('#ffffff'), clearcoat: 0.6 });
    this.materials = [paper, inside, ribbon];

    this.body = new THREE.Group();
    this.root.add(this.body);
    const bottom = new THREE.Mesh(new RoundedBoxGeometry(W, T, W, 2, 0.02), inside);
    bottom.position.y = T / 2;
    this.body.add(bottom);

    this.ribbons = [];
    this.sides = [];
    const sideGeoFB = new RoundedBoxGeometry(W, H, T, 2, 0.02);
    const sideGeoLR = new RoundedBoxGeometry(T, H, W - 2 * T, 2, 0.02);
    const defs = [
      { pos: [0, 0, W / 2 - T / 2], geo: sideGeoFB, axis: 'x', sign: 1, strip: [0.15, H + 0.004, T + 0.014] },
      { pos: [0, 0, -W / 2 + T / 2], geo: sideGeoFB, axis: 'x', sign: -1, strip: [0.15, H + 0.004, T + 0.014] },
      { pos: [W / 2 - T / 2, 0, 0], geo: sideGeoLR, axis: 'z', sign: -1, strip: [T + 0.014, H + 0.004, 0.15] },
      { pos: [-W / 2 + T / 2, 0, 0], geo: sideGeoLR, axis: 'z', sign: 1, strip: [T + 0.014, H + 0.004, 0.15] },
    ];
    for (const d of defs) {
      const pivot = new THREE.Group();
      pivot.position.set(...d.pos);
      const panel = new THREE.Mesh(d.geo, [paper, paper, paper, paper, paper, paper]);
      panel.position.y = H / 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(...d.strip), ribbon);
      strip.position.y = H / 2;
      pivot.add(panel, strip);
      this.ribbons.push(strip);
      this.body.add(pivot);
      this.sides.push({ pivot, axis: d.axis, sign: d.sign });
    }

    this.lid = new THREE.Group();
    this.lid.position.y = H;
    const lidMesh = new THREE.Mesh(new RoundedBoxGeometry(W + 0.06, 0.16, W + 0.06, 3, 0.04), paper);
    lidMesh.position.y = 0.06;
    this.lid.add(lidMesh);
    for (const dims of [[0.15, 0.166, W + 0.075], [W + 0.075, 0.166, 0.15]]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(...dims), ribbon);
      s.position.y = 0.06;
      this.lid.add(s);
      this.ribbons.push(s);
    }
    this.bow = new THREE.Group();
    this.bow.position.y = 0.15;
    const loopGeo = new THREE.TorusGeometry(0.11, 0.035, 10, 24);
    for (const s of [-1, 1]) {
      const loop = new THREE.Mesh(loopGeo, ribbon);
      loop.position.set(s * 0.11, 0.08, 0);
      loop.rotation.set(0, s * 0.35, s * 0.55);
      loop.scale.set(1, 0.75, 1);
      this.bow.add(loop);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.22), ribbon);
      tail.position.set(s * 0.05, 0.0, 0.1);
      tail.rotation.set(0.15, s * 0.5, 0);
      this.bow.add(tail);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), ribbon);
    knot.position.y = 0.05;
    this.bow.add(knot);
    this.lid.add(this.bow);
    this.body.add(this.lid);

    world.scene.add(this.root);
  }

  hitTest(raycaster) {
    if (this.state === 'leaving' || this.state === 'open' || this.state === 'drop') return false;
    return raycaster.intersectObject(this.root, true).length > 0;
  }

  rattle(strength = 1) {
    this.wobV += (Math.random() < 0.5 ? -1 : 1) * 7 * strength;
    this.sqV -= 3 * strength;
  }

  choose(target) {
    this.state = 'chosen';
    this.home.copy(target);
    this.vy = 4;
  }

  leave(dir) {
    this.state = 'leaving';
    this.vy = 6;
    this.leaveDir = dir;
    this.age = 0;
    sfx.whoosh();
  }

  // Returns true when the box bursts open.
  tap() {
    this.taps++;
    const fx = this.world.fx;
    buzz(15);
    if (this.taps === 1) {
      this.rattle(1.2);
      sfx.pop(1.1, 0.7);
      sfx.rip();
      fx.addDebris(this.bow, new THREE.Vector3(rnd(-1.5, 1.5), 6, 1.5), new THREE.Vector3(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)), 1.4);
      return false;
    }
    if (this.taps === 2) {
      this.rattle(1.6);
      sfx.rip();
      for (const r of this.ribbons) {
        const out = new THREE.Vector3();
        r.getWorldPosition(out).sub(this.root.position).setY(0).normalize();
        fx.addDebris(r, new THREE.Vector3(out.x * 3 + rnd(-1, 1), rnd(4, 6), out.z * 3 + 1), new THREE.Vector3(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)), 1.3);
      }
      this.ribbons = [];
      return false;
    }
    // third tap: burst!
    this.state = 'open';
    this.openT = 0;
    this.sqV -= 6;
    fx.addDebris(this.lid, new THREE.Vector3(rnd(-1, 1), 9, -1.5), new THREE.Vector3(rnd(-4, 4), rnd(-10, 10), rnd(-4, 4)), 1.8);
    sfx.pop(0.8, 1);
    return true;
  }

  update(dt) {
    this.age += dt;
    const r = this.root;

    if (this.state === 'drop' || this.state === 'idle' || this.state === 'chosen') {
      this.vy -= 22 * dt;
      r.position.y += this.vy * dt;
      if (r.position.y < 0) {
        const sp = -this.vy;
        r.position.y = 0;
        this.vy = sp > 2 ? sp * 0.3 : 0;
        if (sp > 2) {
          this.sqV -= sp * 0.6;
          sfx.sample('land', rnd(0.9, 1.1), Math.min(0.6, sp / 12));
          this.world.onBoxLand?.(this, sp);
        }
        if (this.state === 'drop') this.state = 'idle';
      }
    }
    if (this.state === 'chosen') {
      r.position.x += (this.home.x - r.position.x) * Math.min(1, dt * 6);
      r.position.z += (this.home.z - r.position.z) * Math.min(1, dt * 6);
    }
    // "Something's moving in there..."
    if (this.state === 'idle' || this.state === 'chosen') {
      this.timer -= dt;
      if (this.timer < 0) {
        this.timer = rnd(1.8, 4);
        this.rattle(0.6);
        if (r.position.y === 0) this.vy = rnd(1.5, 3);
        sfx.thud(1.4, 0.15);
      }
    }
    if (this.state === 'leaving') {
      this.vy -= 22 * dt;
      r.position.y += this.vy * dt;
      r.position.x += this.leaveDir * 5 * dt;
      r.rotation.z -= this.leaveDir * 4 * dt;
      const s = Math.max(0.001, 1 - this.age * 1.4);
      r.scale.setScalar(s);
    }
    if (this.state === 'open') {
      this.openT += dt;
      const k = Math.min(1, this.openT / 0.35);
      const ease = 1 - Math.pow(1 - k, 3);
      const ang = ease * 1.75 + Math.sin(Math.min(1, this.openT / 0.6) * Math.PI) * 0.15;
      for (const s of this.sides) s.pivot.rotation[s.axis] = s.sign * ang;
      if (this.openT > 1.6) {
        const s = Math.max(0.001, 1 - (this.openT - 1.6) * 2.5);
        r.scale.setScalar(s);
      }
    }

    // squash spring & wobble
    this.sqV += (-320 * (this.sq - 1) - 14 * this.sqV) * dt;
    this.sq += this.sqV * dt;
    this.sq = Math.max(0.55, Math.min(1.4, this.sq));
    const sxz = 1 / Math.sqrt(this.sq);
    this.body.scale.set(sxz, this.sq, sxz);
    this.wobV += (-220 * this.wob - 7 * this.wobV) * dt;
    this.wob += this.wobV * dt;
    this.body.rotation.z = this.wob * 0.12;
    this.body.rotation.x = this.wob * 0.05;

    this.obstacle.x = r.position.x;
    this.obstacle.z = r.position.z;
  }

  get done() {
    return (this.state === 'leaving' && this.age > 0.8) || (this.state === 'open' && this.openT > 2.1);
  }

  get solid() {
    return this.state === 'idle' || this.state === 'chosen' || (this.state === 'drop' && this.root.position.y < H);
  }

  dispose() {
    this.world.scene.remove(this.root);
    this.root.traverse((o) => o.geometry?.dispose());
    for (const m of this.materials) m.dispose();
  }
}
