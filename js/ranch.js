// The blobs' home: a cozy little farm ranch. Grass pasture, a wooden fence around the play area,
// a red barn, hay bales, a water trough, a tree, flowers and rolling hills. All procedural, so it
// re-lays itself out to fit any screen shape.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 8;
  return t;
}

// Soft cartoon grass: a green base with lighter and darker blade flecks.
export function grassTexture() {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#86d46b';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 256, y = Math.random() * 256;
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(70,150,60,0.55)' : 'rgba(180,235,140,0.55)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rnd(-3, 3), y - rnd(5, 10));
      g.stroke();
    }
    // a few soft clover patches
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(110,190,90,0.35)';
      g.beginPath();
      g.ellipse(Math.random() * 256, Math.random() * 256, rnd(18, 34), rnd(10, 20), 0, 0, 7);
      g.fill();
    }
  }, 40);
}

function woodTexture() {
  return canvasTex(128, 32, (g, w, h) => {
    g.fillStyle = '#c98a4b';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 10; i++) {
      g.strokeStyle = `rgba(120,70,30,${rnd(0.15, 0.35)})`;
      g.lineWidth = rnd(1, 2);
      g.beginPath();
      const y = rnd(0, h);
      g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + rnd(-3, 3), w * 0.6, y + rnd(-3, 3), w, y + rnd(-2, 2));
      g.stroke();
    }
  });
}

function strawTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#f2c14e';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(200,140,40,0.6)' : 'rgba(255,230,150,0.7)';
      g.lineWidth = 1.5;
      const x = Math.random() * w, y = Math.random() * h, a = rnd(-0.4, 0.4);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14);
      g.stroke();
    }
  });
}

function barn() {
  const g = new THREE.Group();
  const W = 2.6, D = 2.0, H = 1.5, R = 0.9;
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0); shape.lineTo(W / 2, 0); shape.lineTo(W / 2, H);
  shape.lineTo(0, H + R); shape.lineTo(-W / 2, H); shape.closePath();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false }), std('#d9473d'));
  body.position.z = -D / 2;
  g.add(body);
  const roofMat = std('#7a3b2e');
  const slope = Math.hypot(W / 2, R) + 0.2;
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(slope, 0.1, D + 0.3), roofMat);
    r.position.set(s * W / 4, H + R / 2 + 0.05, 0);
    r.rotation.z = -s * Math.atan2(R, W / 2);
    g.add(r);
  }
  const white = std('#ffffff');
  const front = D / 2 + 0.01;
  const trim = (w, h, x, y, rot = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), white);
    m.position.set(x, y, front);
    m.rotation.z = rot;
    g.add(m);
  };
  // big door with the classic white X
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.1), std('#b8362e'));
  door.position.set(0, 0.55, front);
  g.add(door);
  trim(1.1, 0.08, 0, 1.1); trim(1.1, 0.08, 0, 0.04); trim(0.08, 1.1, -0.5, 0.55); trim(0.08, 1.1, 0.5, 0.55);
  trim(1.4, 0.07, 0, 0.55, Math.atan2(1.1, 1.0)); trim(1.4, 0.07, 0, 0.55, -Math.atan2(1.1, 1.0));
  // hayloft window
  const loft = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), std('#5a2b22'));
  loft.position.set(0, H + 0.25, front);
  g.add(loft);
  trim(0.5, 0.06, 0, H + 0.47); trim(0.5, 0.06, 0, H + 0.03); trim(0.06, 0.5, -0.24, H + 0.25); trim(0.06, 0.5, 0.24, H + 0.25);
  return g;
}

function tree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.3, 10), std('#8a5a33'));
  trunk.position.y = 0.65;
  g.add(trunk);
  const leaf = std('#4fbf5a');
  const leaf2 = std('#6fd46a');
  [[0, 1.75, 0, 0.8, leaf], [-0.5, 1.45, 0.15, 0.55, leaf2], [0.5, 1.5, -0.1, 0.6, leaf2], [0.1, 2.25, 0.05, 0.55, leaf2]].forEach(([x, y, z, r, m]) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), m);
    s.position.set(x, y, z);
    g.add(s);
  });
  // a few red apples
  const apple = std('#ff4d4d', { roughness: 0.4 });
  for (let i = 0; i < 5; i++) {
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), apple);
    const th = rnd(0, 6.28);
    a.position.set(Math.cos(th) * 0.75, rnd(1.4, 2.0), Math.sin(th) * 0.4 + 0.45);
    g.add(a);
  }
  return g;
}

function hayBale(tex) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.5, 0.55, 3, 0.08), std('#ffffff', { map: tex, roughness: 1 }));
  m.position.y = 0.25;
  g.add(m);
  const band = std('#b5762c');
  for (const x of [-0.22, 0.22]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.52, 0.57), band);
    b.position.set(x, 0.25, 0);
    g.add(b);
  }
  return g;
}

function trough(woodMat) {
  const g = new THREE.Group();
  const box = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
    m.position.set(x, y, z);
    g.add(m);
  };
  box(1.3, 0.06, 0.5, 0, 0.18, 0);
  box(1.3, 0.3, 0.06, 0, 0.33, 0.22); box(1.3, 0.3, 0.06, 0, 0.33, -0.22);
  box(0.06, 0.3, 0.5, 0.62, 0.33, 0); box(0.06, 0.3, 0.5, -0.62, 0.33, 0);
  box(0.08, 0.2, 0.08, 0.55, 0.08, 0); box(0.08, 0.2, 0.08, -0.55, 0.08, 0);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.38), std('#5ec8ff', { roughness: 0.1, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.42;
  g.add(water);
  return g;
}

// The blobs' cottage: tap it to go inside.
function cottage() {
  const g = new THREE.Group();
  const W = 2.2, D = 1.6, H = 1.25;
  const walls = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 2, 0.05), std('#fff1df'));
  walls.position.y = H / 2;
  g.add(walls);
  const roofMat = std('#ff7e9e', { roughness: 0.7 });
  const R = 0.85, slope = Math.hypot(W / 2, R) + 0.18;
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(slope, 0.12, D + 0.35), roofMat);
    r.position.set(s * W / 4, H + R / 2 + 0.02, 0);
    r.rotation.z = -s * Math.atan2(R, W / 2);
    g.add(r);
  }
  const gable = new THREE.Shape();
  gable.moveTo(-W / 2, 0); gable.lineTo(W / 2, 0); gable.lineTo(0, R); gable.closePath();
  const gab = new THREE.Mesh(new THREE.ExtrudeGeometry(gable, { depth: D - 0.02, bevelEnabled: false }), std('#fff1df'));
  gab.position.set(0, H - 0.01, -D / 2 + 0.01);
  g.add(gab);
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.6, 0.22), std('#c9785a'));
  chimney.position.set(W * 0.28, H + R * 0.75, -0.2);
  g.add(chimney);
  const front = D / 2 + 0.01;
  const door = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.85, 0.06, 2, 0.03), std('#b9774a'));
  door.position.set(0, 0.425, front);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), std('#ffd25e', { metalness: 0.5 }));
  knob.position.set(0.15, 0.42, front + 0.04);
  g.add(door, knob);
  const glass = std('#ffe9a8', { emissive: '#ffcf6b', emissiveIntensity: 0.25, roughness: 0.3 });
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.34), glass);
    w.position.set(s * 0.68, 0.72, front + 0.02);
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.03), std('#ffffff'));
    f.position.set(s * 0.68, 0.72, front);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.12), std('#8fd36b'));
    box.position.set(s * 0.68, 0.48, front + 0.06);
    g.add(f, w, box);
  }
  // stepping stones down to the fence
  const stone = std('#e9e2d6', { roughness: 1 });
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 10), stone);
    st.position.set(i % 2 ? 0.08 : -0.06, 0.02, front + 0.35 + i * 0.38);
    st.scale.z = 0.7;
    g.add(st);
  }
  return g;
}

export class Ranch {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); // everything on the farm, hidden while you are indoors
    scene.add(this.group);
    this.wood = std('#ffffff', { map: woodTexture() });
    this.postGeo = new THREE.BoxGeometry(0.13, 0.75, 0.13);
    this.capGeo = new THREE.ConeGeometry(0.1, 0.1, 4);
    this.railGeo = new THREE.BoxGeometry(1, 0.08, 0.05);
    this.fence = new THREE.Group();
    this.group.add(this.fence);
    this.barn = barn();
    this.tree = tree();
    const straw = strawTexture();
    this.bales = [hayBale(straw), hayBale(straw), hayBale(straw)];
    this.trough = trough(this.wood);
    this.cottage = cottage();
    this.group.add(this.barn, this.tree, this.trough, this.cottage, ...this.bales);

    // rolling hills on the horizon
    this.hills = new THREE.Group();
    const hillCols = ['#78c96a', '#8fd67a', '#6cbd62', '#9be08a'];
    for (let i = 0; i < 6; i++) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(hillCols[i % 4], { roughness: 1 }));
      h.userData = { x: (i - 2.5) * 6.5 + rnd(-1.5, 1.5), sx: rnd(5, 8), sy: rnd(1.4, 2.6), dz: rnd(0, 4) };
      this.hills.add(h);
    }
    this.group.add(this.hills);

    // flowers: instanced little blooms on short stems
    const n = 70;
    this.flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 8, 6), std('#ffffff', { roughness: 0.5 }), n);
    this.stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 4), std('#3e9a3e'), n);
    const cols = ['#ffffff', '#ffd84d', '#ff7eb6', '#b28bff', '#ff8a5c'];
    const c = new THREE.Color();
    this.flowerSeeds = [];
    for (let i = 0; i < n; i++) {
      this.flowers.setColorAt(i, c.set(cols[i % cols.length]));
      this.flowerSeeds.push([Math.random(), Math.random(), rnd(0.7, 1.3)]);
    }
    this.group.add(this.flowers, this.stems);
  }

  hitCottage(raycaster) {
    return this.group.visible && raycaster.intersectObject(this.cottage, true).length > 0;
  }

  // Lay everything out around the play area that the camera framing produced.
  layout(world) {
    for (const ch of [...this.fence.children]) this.fence.remove(ch);
    const zBack = world.zFar - 0.25;
    const zFront = world.zNear + 1.5;
    const side = (z) => world.halfW(z) + 0.32;
    const posts = [];
    const addPost = (x, z) => {
      const p = new THREE.Mesh(this.postGeo, this.wood);
      p.position.set(x, 0.375, z);
      this.fence.add(p);
      const cap = new THREE.Mesh(this.capGeo, this.wood);
      cap.position.set(x, 0.8, z);
      cap.rotation.y = Math.PI / 4;
      this.fence.add(cap);
      posts.push(p.position);
      return p.position;
    };
    const rail = (a, b) => {
      for (const y of [0.3, 0.58]) {
        const r = new THREE.Mesh(this.railGeo, this.wood);
        r.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2 + 0.07);
        r.scale.x = Math.hypot(b.x - a.x, b.z - a.z);
        r.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        this.fence.add(r);
      }
    };
    // back fence, wider than the screen
    const xb = side(zBack) + 3;
    let prev = null;
    const nb = Math.ceil((2 * xb) / 1.1);
    for (let i = 0; i <= nb; i++) {
      const p = addPost(-xb + (i / nb) * 2 * xb, zBack);
      if (prev) rail(prev, p);
      prev = p;
    }
    // side fences down to (and past) the bottom of the screen
    for (const s of [-1, 1]) {
      prev = null;
      const ns = Math.ceil((zFront - zBack) / 1.1);
      for (let i = 0; i <= ns; i++) {
        const z = zBack + (i / ns) * (zFront - zBack);
        const p = addPost(s * side(z), z);
        if (prev) rail(prev, p);
        prev = p;
      }
    }

    const hw = world.hwFar;
    this.barn.position.set(hw * 0.5 + 0.6, 0, zBack - 3.6);
    this.barn.rotation.y = -0.25;
    this.tree.position.set(-hw * 0.8 - 0.4, 0, zBack - 2.8);
    this.trough.position.set(hw * 0.2, 0, zBack - 0.9);
    // the blobs' cottage, just behind the back fence on the left, with a path to the fence
    this.cottage.position.set(-hw * 0.42, 0, zBack - 1.5);
    this.gate = new THREE.Vector3(-hw * 0.42, 0, world.zFar + 0.35);
    this.trough.rotation.y = 0.08;
    this.bales[0].position.set(hw * 0.45 - 1.3, 0, zBack - 1.4);
    this.bales[0].rotation.y = 0.3;
    this.bales[1].position.set(hw * 0.45 - 1.8, 0, zBack - 1.9);
    this.bales[1].rotation.y = -0.2;
    this.bales[2].position.set(hw * 0.45 - 1.55, 0.5, zBack - 1.65);
    this.bales[2].rotation.y = 0.05;
    this.hills.children.forEach((h) => {
      const u = h.userData;
      h.position.set(u.x, -0.2, zBack - 10 - u.dz);
      h.scale.set(u.sx, u.sy, u.sx * 0.6);
    });

    // flowers: some behind the fence, some along the sides, a few inside the pasture
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    this.flowerSeeds.forEach(([a, b, k], i) => {
      let x, z;
      if (i % 3 === 0) { x = (a * 2 - 1) * (xb - 0.5); z = zBack - 0.3 - b * 1.2; }
      else if (i % 3 === 1) { z = zBack + b * (zFront - zBack); x = (a < 0.5 ? -1 : 1) * (side(z) + 0.2 + (a % 0.5) * 1.6); }
      else { z = world.zFar + 0.3 + b * (world.zNear - world.zFar - 0.6); x = (a * 2 - 1) * (world.halfW(z) - 0.2); }
      const inside = i % 3 === 2;
      const h = inside ? 0.02 : 0.2 * k;
      this.flowers.setMatrixAt(i, m.compose(p.set(x, h, z), q, s.setScalar(inside ? 0.6 * k : k)));
      this.stems.setMatrixAt(i, m.compose(p.set(x, h / 2, z), q, s.set(1, inside ? 0.01 : k, 1)));
    });
    this.flowers.instanceMatrix.needsUpdate = true;
    this.stems.instanceMatrix.needsUpdate = true;
  }
}

// ---------- a cozy pet bed for each blob ----------
function quiltTexture(c1, c2) {
  return canvasTex(128, 128, (g) => {
    const cols = [c1, c2, '#fff6e8', c2];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = cols[(x + y) % cols.length];
      g.fillRect(x * 16, y * 32, 16, 32);
    }
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.setLineDash([3, 3]);
    g.lineWidth = 1.5;
    for (let x = 0; x <= 128; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke(); }
    for (let y = 0; y <= 128; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  });
}

export class Bed {
  constructor(scene, type) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.r = type.radius * 1.15;
    const rimCol = new THREE.Color(type.color).lerp(new THREE.Color('#ffffff'), 0.4);
    this.rim = new THREE.Mesh(new THREE.TorusGeometry(this.r, 0.16, 14, 40), std(rimCol, { roughness: 0.9 }));
    this.rim.rotation.x = -Math.PI / 2;
    this.rim.position.y = 0.14;
    this.cushion = new THREE.Mesh(new THREE.CylinderGeometry(this.r, this.r, 0.1, 40), std('#fff3dc', { roughness: 1 }));
    this.cushion.position.y = 0.05;
    this.pillow = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.14, 0.26, 3, 0.07), std('#ffffff', { roughness: 1 }));
    this.pillow.position.set(0, 0.16, -this.r * 0.55);
    this.root.add(this.rim, this.cushion, this.pillow);
    // the blanket: a quilted shell that tucks around the lower half of a sleeping blob
    this.blanket = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 16, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44),
      std('#ffffff', { map: quiltTexture(type.color, type.color2), roughness: 0.95, side: THREE.DoubleSide }),
    );
    this.blanket.visible = false;
    this.blanketT = 0;
    scene.add(this.root, this.blanket);
  }

  place(x, z) {
    this.root.position.set(x, 0, z);
  }

  get pos() { return this.root.position; }

  contains(p, margin = 0) {
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < this.r + margin;
  }

  // Show the blanket over a sleeping blob (b), or fold it away.
  update(dt, b, asleep) {
    this.blanketT += ((asleep && b ? 1 : 0) - this.blanketT) * Math.min(1, dt * 4);
    this.blanket.visible = this.blanketT > 0.02 && !!b;
    if (!this.blanket.visible) return;
    const s = b.Rs * 1.08;
    this.blanket.position.set(b.c.x, b.c.y + s * 0.12, b.c.z);
    this.blanket.scale.set(s * 1.18, s * (0.6 + 0.4 * this.blanketT), s * 1.18);
  }

  dispose() {
    this.scene.remove(this.root, this.blanket);
    this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.blanket.geometry.dispose();
    this.blanket.material.map.dispose();
    this.blanket.material.dispose();
  }
}
