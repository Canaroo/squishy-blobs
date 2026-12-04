// The blobs' house: a cozy, mostly empty room (things to put in it come later). Wooden floor,
// wallpapered walls, a window that shows the time of day, a door back out to the farm, the beds,
// a couch and a TV. It covers the same play area as the farm, so the physics bounds are shared.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

function canvasTex(w, h, draw, rx = 1, ry = rx) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

function planksTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    const cols = ['#d9a066', '#cf9558', '#e0aa70', '#d49c5f'];
    for (let i = 0; i < 8; i++) {
      g.fillStyle = cols[i % cols.length];
      g.fillRect(0, i * 32, w, 32);
      g.fillStyle = 'rgba(120,70,30,0.35)';
      g.fillRect(0, i * 32, w, 2);
      const seam = (i * 97) % 256;
      g.fillRect(seam, i * 32, 2, 32);
      for (let k = 0; k < 5; k++) {
        g.strokeStyle = `rgba(140,80,35,${rnd(0.08, 0.22)})`;
        g.lineWidth = 1;
        g.beginPath();
        const y = i * 32 + rnd(5, 28);
        g.moveTo(0, y);
        g.bezierCurveTo(80, y + rnd(-3, 3), 170, y + rnd(-3, 3), 256, y + rnd(-2, 2));
        g.stroke();
      }
    }
  }, 10);
}

function wallpaperTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#fff1df';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe0ea';
    for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 14, h);
    g.fillStyle = 'rgba(255,170,200,0.55)';
    for (let y = 16; y < h; y += 64) for (let x = 23; x < w; x += 64) {
      g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill();
      g.beginPath(); g.arc(x + 32, y + 32, 4, 0, 7); g.fill();
    }
  }, 6, 2);
}

function rugTexture() {
  const t = canvasTex(256, 256, (g, w) => {
    const rings = ['#ff9ec7', '#fff3c4', '#9ee6d2', '#fff3c4', '#ffc6a0', '#fff3c4'];
    rings.forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(w / 2, w / 2, w / 2 - i * 20, 0, 7);
      g.fill();
    });
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(1, 1);
  return t;
}

// A cartoon on the TV: bouncing shapes on a bright sky, redrawn a few times a second.
class TvShow {
  constructor() {
    this.c = document.createElement('canvas');
    this.c.width = 160; this.c.height = 100;
    this.g = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.t = 0;
    this.acc = 0;
    this.scene = 0;
    this.draw(false);
  }
  draw(on) {
    const g = this.g, W = 160, H = 100, t = this.t;
    if (!on) {
      g.fillStyle = '#1d2233';
      g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(14, 10, 50, 8);
      this.tex.needsUpdate = true;
      return;
    }
    const skies = [['#8fd3ff', '#d9f2ff'], ['#ffb3d1', '#fff0f6'], ['#2b2f6b', '#6b5bb5']];
    const [a, b] = skies[this.scene % 3];
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, a); sky.addColorStop(1, b);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#7bd36a';
    g.fillRect(0, H * 0.78, W, H);
    // a little blob star bouncing across
    const x = (t * 40) % (W + 40) - 20, y = H * 0.62 - Math.abs(Math.sin(t * 4)) * 34;
    g.fillStyle = ['#ff3d8b', '#ffb300', '#38b6ff'][this.scene % 3];
    g.beginPath(); g.ellipse(x, y, 13, 11 + Math.sin(t * 8) * 1.5, 0, 0, 7); g.fill();
    g.fillStyle = '#222';
    g.beginPath(); g.arc(x + 4, y - 2, 1.8, 0, 7); g.arc(x + 9, y - 2, 1.8, 0, 7); g.fill();
    if (this.scene % 3 === 2) { g.fillStyle = '#fff6a8'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc((i * 29 + t * 6) % W, 12 + (i * 13) % 30, 1.6, 0, 7); g.fill(); } }
    else { g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse((t * 12) % (W + 60) - 30, 22, 18, 7, 0, 0, 7); g.fill(); }
    this.tex.needsUpdate = true;
  }
  update(dt, on) {
    this.t += dt;
    this.acc += dt;
    if (this.on !== on) { this.on = on; this.draw(on); }
    if (on && this.acc > 0.08) { this.acc = 0; if (Math.random() < 0.004) this.scene++; this.draw(true); }
  }
}

export class House {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), std('#ffffff', { map: planksTexture(), roughness: 0.7 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = 0.002;
    this.group.add(this.floor);

    const paper = std('#ffffff', { map: wallpaperTexture(), roughness: 0.95 });
    this.wallMat = paper;
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), paper);
    this.sides = [0, 1].map(() => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), paper.clone()));
    for (const s of this.sides) s.material.side = THREE.DoubleSide;
    const skirt = std('#c7884f');
    this.skirts = [0, 1, 2].map(() => new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 0.05), skirt));
    this.group.add(this.back, ...this.sides, ...this.skirts);

    // windows: show the colour of the sky outside
    this.windowGlass = std('#bfe8ff', { emissive: '#bfe8ff', emissiveIntensity: 0.6, roughness: 0.2 });
    const frameMat = std('#ffffff', { roughness: 0.5 });
    this.windows = [0, 1].map(() => {
      const w = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.8), this.windowGlass);
      w.add(glass);
      for (const [bw, bh, x, y] of [[1.12, 0.08, 0, 0.44], [1.12, 0.08, 0, -0.44], [0.08, 0.96, -0.54, 0], [0.08, 0.96, 0.54, 0], [0.05, 0.8, 0, 0], [1.0, 0.05, 0, 0]]) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.06), frameMat);
        f.position.set(x, y, 0.02);
        w.add(f);
      }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.06, 0.16), frameMat);
      sill.position.set(0, -0.48, 0.06);
      w.add(sill);
      this.group.add(w);
      return w;
    });

    // the door back out to the farm
    this.door = new THREE.Group();
    const slab = new THREE.Mesh(new RoundedBoxGeometry(0.95, 1.75, 0.08, 2, 0.03), std('#b9774a', { roughness: 0.6 }));
    slab.position.y = 0.875;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.88, 0.04), std('#ffffff'));
    frame.position.set(0, 0.94, -0.03);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), std('#ffd25e', { metalness: 0.6, roughness: 0.3 }));
    knob.position.set(0.32, 0.85, 0.07);
    const panelMat = std('#a86a40', { roughness: 0.6 });
    for (const y of [0.45, 1.25]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.03), panelMat);
      p.position.set(0, y, 0.05);
      this.door.add(p);
    }
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), std('#7cc8a8', { roughness: 1 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(0, 0.006, 0.4);
    this.door.add(slab, frame, knob, mat);
    this.group.add(this.door);

    // rug
    this.rug = new THREE.Mesh(new THREE.CircleGeometry(1, 48), std('#ffffff', { map: rugTexture(), roughness: 1 }));
    this.rug.rotation.x = -Math.PI / 2;
    this.rug.position.y = 0.006;
    this.group.add(this.rug);

    // couch (low and deep, so a blob sitting in it looks snug)
    this.couch = new THREE.Group();
    const fabric = std('#7f8cff', { roughness: 0.9 });
    const fabric2 = std('#98a3ff', { roughness: 0.9 });
    const seat = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.24, 0.95, 3, 0.1), fabric);
    seat.position.set(0, 0.12, 0);
    const backrest = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.8, 0.3, 3, 0.12), fabric);
    backrest.position.set(0, 0.45, -0.5);
    const arms = [-1, 1].map((s) => {
      const a = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.5, 1.05, 3, 0.12), fabric2);
      a.position.set(s * 1.12, 0.25, -0.02);
      return a;
    });
    const cushions = [-0.5, 0.5].map((x) => {
      const c = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.1, 0.8, 3, 0.05), fabric2);
      c.position.set(x, 0.28, 0.05);
      return c;
    });
    const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.32, 0.1, 3, 0.05), std('#ffd25e', { roughness: 1 }));
    pillow.position.set(-0.78, 0.48, -0.32);
    pillow.rotation.z = 0.25;
    this.couch.add(seat, backrest, ...arms, ...cushions, pillow);
    this.group.add(this.couch);

    // TV on a little cabinet
    this.show = new TvShow();
    this.tv = new THREE.Group();
    const cab = new THREE.Mesh(new RoundedBoxGeometry(1.35, 0.5, 0.5, 3, 0.05), std('#e6b07a', { roughness: 0.7 }));
    cab.position.y = 0.25;
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.78, 0.22, 3, 0.06), std('#3b3f55', { roughness: 0.5 }));
    body.position.y = 0.92;
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.62), new THREE.MeshBasicMaterial({ map: this.show.tex, toneMapped: false }));
    this.screen.position.set(0, 0.92, 0.115);
    const ant = std('#3b3f55');
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.45, 6), ant);
      a.position.set(s * 0.14, 1.45, 0);
      a.rotation.z = -s * 0.5;
      this.tv.add(a);
    }
    this.tvLight = new THREE.PointLight(0x9ad8ff, 0, 5, 1.5);
    this.tvLight.position.set(0, 0.95, 0.6);
    this.tv.add(cab, body, this.screen, this.tvLight);
    this.group.add(this.tv);

    // a ceiling lamp glow so the room is cosy at night
    this.lamp = new THREE.PointLight(0xffd7a0, 0, 10, 1.4);
    this.lamp.position.set(0, 3.2, -0.5);
    this.group.add(this.lamp);

    this.slots = [];
    this.obstacles = [];
  }

  layout(world) {
    const zBack = world.zFar - 0.25;
    const zFront = world.zNear + 1.5;
    const side = (z) => world.halfW(z) + 0.32;
    const H = 5;
    const wb = (side(zBack) + 3) * 2;
    this.back.scale.set(wb, H, 1);
    this.back.position.set(0, H / 2, zBack);
    this.skirts[0].scale.x = wb;
    this.skirts[0].position.set(0, 0.08, zBack + 0.03);
    [-1, 1].forEach((s, i) => {
      const a = new THREE.Vector3(s * side(zBack), 0, zBack), b = new THREE.Vector3(s * side(zFront), 0, zFront);
      const len = a.distanceTo(b);
      const w = this.sides[i];
      w.scale.set(len, H, 1);
      w.position.set((a.x + b.x) / 2, H / 2, (a.z + b.z) / 2);
      w.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      const k = this.skirts[i + 1];
      k.scale.x = len;
      k.position.set((a.x + b.x) / 2 - s * 0.03, 0.08, (a.z + b.z) / 2);
      k.rotation.y = w.rotation.y;
    });
    const hb = world.halfW(world.zFar);
    this.windows[0].position.set(-hb * 0.5, 1.7, zBack + 0.02);
    this.windows[1].position.set(hb * 0.5, 1.7, zBack + 0.02);

    // door on the back wall, just left of the middle
    this.door.position.set(-0.15, 0, zBack + 0.05);
    this.doorSpot = new THREE.Vector3(this.door.position.x, 0, world.zFar + 0.35);

    // couch against the back wall on the right, facing the room
    const zc = world.zFar + 0.75;
    this.couch.position.set(Math.max(1.0, hb - 1.3), 0, zc);
    this.couchSpots = [-0.5, 0.5].map((x) => new THREE.Vector3(this.couch.position.x + x, 0, zc + 0.1));
    // TV on the right, turned towards the couch and the room
    const zt = world.zFar + (world.zNear - world.zFar) * 0.5;
    this.tv.position.set(world.halfW(zt) - 0.6, 0, zt);
    this.tv.rotation.y = -0.9;
    this.obstacles = [{ x: this.tv.position.x, z: this.tv.position.z, r: 0.6, h: 1.4 }];

    this.rug.position.set(0, 0.006, (world.zFar + world.zNear) / 2 + 0.2);
    this.rug.scale.setScalar(Math.min(1.25, world.halfW(0) * 0.55));

    // beds down the left side: back corner, just in front of it, then near the front
    const za = world.zFar + 1.0, zb = za + 2.0, zf = Math.min(world.zNear - 0.9, zb + 2.0);
    const left = (z) => -world.halfW(z) + 1.0;
    this.slots = [new THREE.Vector3(left(za), 0, za), new THREE.Vector3(left(zf), 0, zf), new THREE.Vector3(left(zb), 0, zb)];
  }

  // Where bed i goes. `snug` puts the second bed right next to the first (best friends).
  bedSpot(i, snug) {
    const order = snug ? [0, 2, 1] : [0, 1, 2];
    return this.slots[order[i]] || this.slots[0];
  }
  hitDoor(raycaster) {
    return this.group.visible && raycaster.intersectObject(this.door, true).length > 0;
  }

  update(dt, { sky, tvOn, night }) {
    if (!this.group.visible) return;
    this.windowGlass.color.copy(sky);
    this.windowGlass.emissive.copy(sky);
    this.show.update(dt, tvOn);
    this.tvLight.intensity = tvOn ? 2.2 + Math.sin(performance.now() / 180) * 0.4 : 0;
    this.lamp.intensity = 2 + night * 10;
  }
}
