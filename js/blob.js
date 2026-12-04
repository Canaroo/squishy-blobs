// A soft-body blob.
//
// The body is a single point (c, v) that falls, bounces and gets dragged around. The skin is
// ~2,300 surface points, each with its own displacement from the rest sphere. Every point is
// pulled back to rest by a spring, is coupled to its neighbours (so pokes travel as ripples),
// lags behind when the body is jolted (inertia), and gets pushed by the floor, walls, gift
// boxes and other blobs. On top of that, a whole-body squash/stretch matrix flattens the blob
// against the floor and stretches it along its flight path, keeping its volume roughly constant.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { sfx, buzz } from './audio.js';

const DETAIL = 14;
const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _n = new THREE.Vector3();
const _a = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m4 = new THREE.Matrix4();
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---------- shared sphere topology ----------
let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  let g = new THREE.IcosahedronGeometry(1, DETAIL);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position.array;
  const n = p.length / 3;
  const dirs = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2];
    const l = Math.hypot(x, y, z);
    dirs[3 * i] = x / l; dirs[3 * i + 1] = y / l; dirs[3 * i + 2] = z / l;
  }
  const idx = g.index.array;
  const nb = Array.from({ length: n }, () => []);
  const add = (a, b) => { if (!nb[a].includes(b)) nb[a].push(b); };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    add(a, b); add(b, a); add(b, c); add(c, b); add(a, c); add(c, a);
  }
  const off = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) off[i + 1] = off[i] + nb[i].length;
  const nIdx = new Uint32Array(off[n]);
  for (let i = 0; i < n; i++) nIdx.set(nb[i], off[i]);
  SHARED = { n, dirs, index: new THREE.BufferAttribute(new Uint32Array(idx), 1), off, nIdx };
  return SHARED;
}

function nearestVertex(x, y, z) {
  const { dirs, n } = shared();
  const l = Math.hypot(x, y, z);
  x /= l; y /= l; z /= l;
  let best = 0, bd = -2;
  for (let i = 0; i < n; i++) {
    const d = dirs[3 * i] * x + dirs[3 * i + 1] * y + dirs[3 * i + 2] * z;
    if (d > bd) { bd = d; best = i; }
  }
  return best;
}

// ---------- materials & textures ----------
function blobMaterial(t) {
  const base = { vertexColors: true, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 };
  switch (t.mat) {
    case 'jelly':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.08, transmission: 0.55, thickness: 1.1, ior: 1.3,
        attenuationColor: new THREE.Color(t.color), attenuationDistance: 0.7 });
    case 'rubber':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25 });
    case 'mochi':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.78, clearcoat: 0, sheen: 1,
        sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.5 });
    case 'slime':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.04, transmission: 0.3, thickness: 0.9, ior: 1.35,
        attenuationColor: new THREE.Color(t.color), attenuationDistance: 1.0 });
    case 'crystal':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.04, iridescence: 1, iridescenceIOR: 1.7,
        iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 700, transmission: 0.35, thickness: 1, ior: 1.5 });
    default:
      return new THREE.MeshPhysicalMaterial(base);
  }
}

let SHADOW_TEX = null;
function shadowTexture() {
  if (SHADOW_TEX) return SHADOW_TEX;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(60,20,80,0.55)');
  grd.addColorStop(0.55, 'rgba(60,20,80,0.25)');
  grd.addColorStop(1, 'rgba(60,20,80,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  SHADOW_TEX = new THREE.CanvasTexture(c);
  SHADOW_TEX.colorSpace = THREE.SRGBColorSpace;
  return SHADOW_TEX;
}

function paintColors(t, colors) {
  const { dirs, n } = shared();
  const a = new THREE.Color(t.color), b = new THREE.Color(t.color2);
  const tmp = new THREE.Color();
  const spots = [];
  for (let i = 0; i < 11; i++) {
    const v = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    if (v.z > 0.6 && v.y > -0.2) v.z = -v.z; // keep the face clear
    spots.push({ v, r: rnd(0.16, 0.3) });
  }
  for (let i = 0; i < n; i++) {
    const x = dirs[3 * i], y = dirs[3 * i + 1], z = dirs[3 * i + 2];
    let f = 0;
    switch (t.pattern) {
      case 'gradient': f = THREE.MathUtils.smoothstep(y, -0.6, 0.9); break;
      case 'stripes': f = THREE.MathUtils.smoothstep(Math.sin(y * 9 + 0.5), -0.25, 0.25); break;
      case 'blush': f = THREE.MathUtils.smoothstep(-y, 0.1, 1) * 0.8; break;
      case 'spots':
      case 'bubbles':
        for (const s of spots) {
          const dd = 1 - (x * s.v.x + y * s.v.y + z * s.v.z);
          const r = t.pattern === 'bubbles' ? s.r * 0.12 : s.r * 0.35;
          f = Math.max(f, THREE.MathUtils.smoothstep(r - dd, -0.01, 0.02));
        }
        if (t.pattern === 'spots') f = Math.max(f, THREE.MathUtils.smoothstep(-y, 0.4, 1)); // pale belly
        break;
    }
    tmp.copy(a).lerp(b, f);
    colors[3 * i] = tmp.r; colors[3 * i + 1] = tmp.g; colors[3 * i + 2] = tmp.b;
  }
}

// ---------- face parts (built at unit size, scaled per blob) ----------
const M = {
  black: new THREE.MeshPhysicalMaterial({ color: 0x1b0d22, roughness: 0.25, clearcoat: 1 }),
  white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }),
  shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  mouth: new THREE.MeshStandardMaterial({ color: 0x5a0d24, roughness: 0.6 }),
  tongue: new THREE.MeshStandardMaterial({ color: 0xff6f91, roughness: 0.5 }),
  leaf: new THREE.MeshPhysicalMaterial({ color: 0x3fcf5a, roughness: 0.3, clearcoat: 0.8 }),
  stem: new THREE.MeshStandardMaterial({ color: 0x2f8a3a, roughness: 0.6 }),
  cherry: new THREE.MeshPhysicalMaterial({ color: 0xe0123a, roughness: 0.1, clearcoat: 1 }),
};
const G = {
  sphere: new THREE.SphereGeometry(1, 20, 14),
  arc: new THREE.TorusGeometry(0.7, 0.17, 8, 20, Math.PI),
  smallArc: new THREE.TorusGeometry(0.34, 0.13, 8, 14, Math.PI),
  halfDisc: new THREE.CircleGeometry(0.8, 24, Math.PI, Math.PI),
  bar: new THREE.CapsuleGeometry(0.15, 0.55, 4, 8).rotateZ(Math.PI / 2),
};

function makeEye(sparkle) {
  const eye = new THREE.Group();
  const open = new THREE.Group();
  const white = new THREE.Mesh(G.sphere, M.white);
  white.scale.set(1, 1, 0.5);
  const pupil = new THREE.Group();
  const p = new THREE.Mesh(G.sphere, M.black);
  p.scale.set(0.6, 0.6, 0.35);
  const hl = new THREE.Mesh(G.sphere, M.shine);
  hl.scale.setScalar(sparkle ? 0.26 : 0.19);
  hl.position.set(0.2, 0.24, 0.3);
  pupil.add(p, hl);
  if (sparkle) {
    const hl2 = new THREE.Mesh(G.sphere, M.shine);
    hl2.scale.setScalar(0.11);
    hl2.position.set(-0.22, -0.2, 0.3);
    pupil.add(hl2);
  }
  pupil.position.z = 0.38;
  open.add(white, pupil);
  const happy = new THREE.Mesh(G.arc, M.black);
  happy.position.z = 0.15;
  const squint = new THREE.Group();
  for (const s of [-1, 1]) {
    const bar = new THREE.Mesh(G.bar, M.black);
    bar.position.set(-0.22, s * 0.26, 0.15);
    bar.rotation.z = -s * 0.62;
    squint.add(bar);
  }
  const closed = new THREE.Mesh(G.arc, M.black); // sleeping: a soft '‿'
  closed.rotation.z = Math.PI;
  closed.scale.set(1, 0.6, 1);
  closed.position.z = 0.15;
  eye.add(open, happy, squint, closed);
  return { eye, open, pupil, happy, squint, closed, look: new THREE.Vector2() };
}

function makeMouth() {
  const g = new THREE.Group();
  const v = {};
  v.smile = new THREE.Mesh(G.arc, M.black);
  v.smile.rotation.z = Math.PI;
  v.grin = new THREE.Group();
  const gi = new THREE.Mesh(G.halfDisc, M.mouth);
  const gt = new THREE.Mesh(G.sphere, M.tongue);
  gt.scale.set(0.38, 0.22, 0.05);
  gt.position.set(0, -0.55, 0.02);
  v.grin.add(gi, gt);
  v.o = new THREE.Mesh(G.sphere, M.mouth);
  v.o.scale.set(0.42, 0.52, 0.2);
  v.w = new THREE.Group();
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(G.smallArc, M.black);
    a.rotation.z = Math.PI;
    a.position.x = s * 0.33;
    v.w.add(a);
  }
  v.tongue = new THREE.Group();
  const ts = new THREE.Mesh(G.arc, M.black);
  ts.rotation.z = Math.PI;
  const tt = new THREE.Mesh(G.sphere, M.tongue);
  tt.scale.set(0.28, 0.4, 0.12);
  tt.position.set(0.25, -0.75, 0.02);
  v.tongue.add(ts, tt);
  v.small = new THREE.Mesh(G.smallArc, M.black);
  v.small.rotation.z = Math.PI;
  v.frown = new THREE.Mesh(G.smallArc, M.black); // '∩'
  v.frown.position.y = -0.2;
  for (const k in v) g.add(v[k]);
  return { group: g, v };
}

function makeAccessory(t, R) {
  const g = new THREE.Group();
  const col2 = new THREE.Color(t.color2);
  switch (t.acc) {
    case 'cherry': {
      const c = new THREE.Mesh(G.sphere, M.cherry);
      c.scale.setScalar(0.17 * R);
      c.position.y = 0.14 * R;
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * R, 0.016 * R, 0.32 * R, 6), M.stem);
      s.position.set(0.06 * R, 0.4 * R, 0);
      s.rotation.z = -0.4;
      g.add(c, s);
      break;
    }
    case 'antenna': {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(0.15 * R, 0.25 * R, 0),
        new THREE.Vector3(0.05 * R, 0.5 * R, 0));
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.025 * R, 6), new THREE.MeshPhysicalMaterial({ color: t.color2, roughness: 0.3 }));
      const ball = new THREE.Mesh(G.sphere, new THREE.MeshPhysicalMaterial({ color: col2, roughness: 0.2, clearcoat: 1 }));
      ball.scale.setScalar(0.09 * R);
      ball.position.set(0.05 * R, 0.52 * R, 0);
      g.add(tube, ball);
      break;
    }
    case 'leaf': {
      const l = new THREE.Mesh(G.sphere, M.leaf);
      l.scale.set(0.34 * R, 0.05 * R, 0.17 * R);
      l.position.set(0.06 * R, 0.02 * R, -0.05 * R);
      l.rotation.set(0.2, 0.6, 0.25);
      g.add(l);
      break;
    }
    case 'sprout': {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * R, 0.025 * R, 0.25 * R, 6), M.stem);
      s.position.y = 0.12 * R;
      g.add(s);
      for (const side of [-1, 1]) {
        const l = new THREE.Mesh(G.sphere, M.leaf);
        l.scale.set(0.2 * R, 0.04 * R, 0.1 * R);
        l.position.set(side * 0.16 * R, 0.27 * R, 0);
        l.rotation.z = side * 0.5;
        g.add(l);
      }
      break;
    }
    case 'crystal': {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.13 * R),
        new THREE.MeshPhysicalMaterial({ color: col2, emissive: col2, emissiveIntensity: 0.6, roughness: 0.05, iridescence: 1 }));
      c.position.y = 0.42 * R;
      c.scale.y = 1.5;
      c.userData.spin = true;
      g.add(c);
      break;
    }
    case 'curl': {
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.1 * R, 0.035 * R, 8, 16, Math.PI * 1.5),
        new THREE.MeshPhysicalMaterial({ color: t.color, roughness: 0.15, clearcoat: 1 }));
      c.position.y = 0.1 * R;
      c.rotation.z = -0.6;
      g.add(c);
      break;
    }
  }
  return g;
}

// ---------- the blob ----------
export class Blob {
  constructor(type, world, { radius, pos } = {}) {
    const S = shared();
    this.S = S;
    this.n = S.n;
    this.type = type;
    this.world = world;
    this.R = radius ?? type.radius;
    this.c = pos ? pos.clone() : new THREE.Vector3(0, 2, 0);
    this.v = new THREE.Vector3();
    this.extA = new THREE.Vector3();
    const n = this.n;
    this.d = new Float32Array(n * 3);
    this.dv = new Float32Array(n * 3);
    this.wpos = new Float32Array(n * 3);
    this.pinX = type.sticky ? new Float32Array(n) : null;
    this.pinZ = type.sticky ? new Float32Array(n) : null;
    this.pinned = type.sticky ? new Uint8Array(n) : null;
    this.unstickCount = 0;

    this.inflate = 1;
    this.inflateTarget = 1;
    this.hs = 1; // plastic height (mochi stays flat after a splat)
    this.breathe = 0.012;
    // Set every frame by the game from the care rules.
    this.care = { asleep: false, sleepy: false, hungry: false, sad: false, pale: 0 };
    this.chewT = 0;
    this.st = 0;
    this.stDir = new THREE.Vector3(0, 1, 0);
    this.Mx = new THREE.Matrix3();
    this.Mi = new THREE.Matrix3();
    this.aLow = new THREE.Vector3();
    this.fict = new THREE.Vector3();
    this.grabs = [];
    this.grounded = false;
    this.minVy = 0;
    this.landCool = 0;
    this.timer = rnd(1, 3);
    this.zoom = 0;
    this.mergeCooldown = 0;
    this.age = 0;
    this.near = [];
    this.leaving = false;
    this.lookAt = null;
    this.spawnT = 0;

    // geometry & mesh
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.wpos, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    this.nrmAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('normal', this.nrmAttr);
    const colors = new Float32Array(n * 3);
    paintColors(type, colors);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(S.index);
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, blobMaterial(type));
    this.mesh.frustumCulled = false;
    this.mesh.userData.blob = this;

    this.group = new THREE.Group();
    this.group.add(this.mesh);

    // face anchors (front of the blob faces the camera: +z and a little up)
    this.iEyeL = nearestVertex(-0.3, 0.36, 0.88);
    this.iEyeR = nearestVertex(0.3, 0.36, 0.88);
    this.iMouth = nearestVertex(0, 0.05, 1);
    this.iCheekL = nearestVertex(-0.5, 0.12, 0.85);
    this.iCheekR = nearestVertex(0.5, 0.12, 0.85);
    this.iTop = nearestVertex(0, 1, 0.12);

    const sparkle = type.face.eyes === 'sparkle';
    this.eyeL = makeEye(sparkle);
    this.eyeR = makeEye(sparkle);
    this.mouth = makeMouth();
    this.cheeks = [0, 1].map(() => {
      const m = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: 0xff5f9a, transparent: true, opacity: 0, depthWrite: false }));
      this.group.add(m);
      return m;
    });
    this.group.add(this.eyeL.eye, this.eyeR.eye, this.mouth.group);
    this.baseExpr = { eyes: type.face.eyes === 'sparkle' ? 'open' : type.face.eyes, mouth: type.face.mouth, blush: type.id === 'peep' ? 0.7 : 0.45 };
    this.expr = { ...this.baseExpr };
    this.exprT = 0;
    this.blinkT = rnd(1, 4);
    this.blink = 1;
    this.lookTarget = new THREE.Vector3();

    this.acc = makeAccessory(type, this.R);
    this.group.add(this.acc);
    this.accLag = new THREE.Vector3();
    this.accLagV = new THREE.Vector3();
    this.prevTop = null;
    this.prevTopV = new THREE.Vector3();

    if (type.acc === 'spikes') {
      const cone = new THREE.ConeGeometry(0.06, 0.2, 6);
      cone.translate(0, 0.08, 0);
      this.spikes = new THREE.InstancedMesh(cone, new THREE.MeshPhysicalMaterial({ color: type.color2, roughness: 0.3, clearcoat: 1 }), 40);
      this.spikes.frustumCulled = false;
      this.spikeIdx = [];
      for (let i = 0; i < 40; i++) {
        const y = 1 - (i + 0.5) / 40 * 2, r = Math.sqrt(1 - y * y), phi = i * 2.399963;
        const x = Math.cos(phi) * r, z = Math.sin(phi) * r;
        if (z > 0.55 && y > -0.3 && y < 0.7) continue; // keep the face clear
        this.spikeIdx.push(nearestVertex(x, y, z));
      }
      this.spikes.count = this.spikeIdx.length;
      this.group.add(this.spikes);
    }

    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 1;
    world.scene.add(this.group, this.shadow);

    this.updateShape(0);
    this.writePositions();
  }

  get Rs() { return this.R * this.inflate; }

  dispose() {
    this.world.scene.remove(this.group, this.shadow);
    this.geo.dispose();
    this.mesh.material.dispose();
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
    for (const m of this.cheeks) m.material.dispose();
  }

  hasSibling() {
    return this.world.blobs.some((o) => o !== this && o.type === this.type);
  }

  // Resting face that follows the care state (asleep, sleepy, sad).
  careExpr() {
    const c = this.care;
    if (c.asleep) return { eyes: 'closed', mouth: 'small', blush: this.baseExpr.blush };
    if (c.sleepy) return { ...this.baseExpr, eyes: 'sleepy', mouth: 'small' };
    if (c.sad) return { ...this.baseExpr, eyes: 'open', mouth: 'frown', blush: 0 };
    return this.baseExpr;
  }

  chew(dur = 1.2) {
    this.chewT = dur;
  }

  setExpr(e, dur) {
    this.expr = { ...this.baseExpr, ...e };
    this.exprT = dur;
  }

  // ---------- whole-body squash & stretch ----------
  updateShape(dt) {
    const Rs = this.Rs;
    let sy = 1;
    if (this.c.y < Rs) sy = clamp(this.c.y / Rs, 0.32, 1);
    const sxz = 1 / Math.sqrt(sy);
    const speed = this.v.length();
    const air = this.c.y > Rs * 1.03 && !this.grabs.length;
    const stT = air ? clamp(speed * this.type.stretchV, 0, 0.45) : 0;
    this.st += (stT - this.st) * Math.min(1, dt * 14);
    if (speed > 0.5 && air) this.stDir.lerp(_v.copy(this.v).divideScalar(speed), Math.min(1, dt * 20)).normalize();
    const b = 1 + this.st, a = 1 / Math.sqrt(b), k = b - a;
    const d = this.stDir;
    // Mx = diag(sxz, sy, sxz) * (a*I + k*d*d^T)
    const e = [
      a + k * d.x * d.x, k * d.x * d.y, k * d.x * d.z,
      k * d.y * d.x, a + k * d.y * d.y, k * d.y * d.z,
      k * d.z * d.x, k * d.z * d.y, a + k * d.z * d.z,
    ];
    this.Mx.set(
      sxz * e[0], sxz * e[1], sxz * e[2],
      sy * e[3], sy * e[4], sy * e[5],
      sxz * e[6], sxz * e[7], sxz * e[8],
    );
    this.Mi.copy(this.Mx).invert();
  }

  grabAnchor(g, out) {
    return out.copy(g.u).multiplyScalar(this.Rs).applyMatrix3(this.Mx).add(this.c);
  }

  // ---------- one physics substep ----------
  step(dt, t) {
    const T = this.type, W = this.world;
    const Rs = this.Rs;
    const c = this.c, v = this.v;
    const a = _a.copy(this.extA);

    for (const g of this.grabs) {
      this.grabAnchor(g, _w);
      _v.subVectors(g.target, _w);
      a.addScaledVector(_v, T.drag);
      a.addScaledVector(v, -2 * Math.sqrt(T.drag) * 0.5);
    }

    // floor: spring-damper contact sized so the bounce matches the personality
    const hy = Rs * this.hs;
    const pen = hy - c.y;
    const wasGrounded = this.grounded;
    this.grounded = pen > -0.02;
    if (pen > 0) {
      a.y += T.floorK * pen - T.floorC * v.y;
      a.x -= T.friction * v.x;
      a.z -= T.friction * v.z;
      if (T.plastic && v.y < -1.5) this.hs = Math.min(this.hs, clamp(1 - (-v.y) * 0.06 * T.plastic, 0.55, 1));
    }
    if (!this.grounded) this.minVy = Math.min(this.minVy, v.y);
    if (this.grounded && !wasGrounded) {
      const sp = -this.minVy;
      if (sp > 1.5 && this.landCool <= 0) {
        this.landCool = 0.15;
        T.onLand?.(this, sp);
        if (sp > 3) buzz(10);
        // Shell keeps going on impact: big top-down squish wave.
        this.impulseRadial(0, -1, 0, sp * 0.25);
      }
      this.minVy = 0;
    }

    // walls (soft, at the screen edges)
    const hw = W.halfW(c.z) - Rs * 0.8;
    const wallK = 260, wallC = 10;
    if (c.x > hw) a.x -= wallK * (c.x - hw) + (v.x > 0 ? wallC * v.x : 0);
    if (c.x < -hw) a.x -= wallK * (c.x + hw) + (v.x < 0 ? wallC * v.x : 0);
    const zMin = W.zMin + Rs * 0.5, zMax = W.zMax - Rs * 0.6;
    if (c.z < zMin) a.z -= wallK * (c.z - zMin) + (v.z < 0 ? wallC * v.z : 0);
    if (c.z > zMax) a.z -= wallK * (c.z - zMax) + (v.z > 0 ? wallC * v.z : 0);
    if (c.y > 7) a.y -= 40 * (c.y - 7);

    if (!this.care.asleep) T.force?.(this, a, dt);

    // inertia: the skin feels sudden changes in the body's (non-gravity) acceleration
    this.aLow.lerp(a, 1 - Math.exp(-dt / 0.1));
    this.fict.subVectors(this.aLow, a).multiplyScalar(T.inertia * 0.5);
    const fl = this.fict.length();
    if (fl > 120) this.fict.multiplyScalar(120 / fl);

    const grav = this.grabs.length ? 0.35 : 1;
    v.x += (a.x + W.gravity.x * grav) * dt;
    v.y += (a.y + W.gravity.y * grav) * dt;
    v.z += (a.z + W.gravity.z * grav) * dt;
    const vl = v.length();
    if (vl > 16) v.multiplyScalar(16 / vl);
    c.addScaledVector(v, dt);
    if (c.y < Rs * 0.25) { c.y = Rs * 0.25; if (v.y < 0) v.y = 0; }

    this.stepSkin(dt, Rs);
  }

  stepSkin(dt, Rs) {
    const T = this.type;
    const { dirs, off, nIdx } = this.S;
    const n = this.n, d = this.d, dv = this.dv;
    const k = T.k, damp = T.damp, wave = T.wave, nl = T.nonlinear || 0;
    const fx = this.fict.x, fy = this.fict.y, fz = this.fict.z;

    // 1) springs + ripples + inertia -> velocity
    for (let i = 0; i < n; i++) {
      const ix = 3 * i;
      const dx = d[ix], dy = d[ix + 1], dz = d[ix + 2];
      let sx = 0, sy = 0, sz = 0;
      const o0 = off[i], o1 = off[i + 1];
      for (let j = o0; j < o1; j++) {
        const q = 3 * nIdx[j];
        sx += d[q]; sy += d[q + 1]; sz += d[q + 2];
      }
      const inv = 1 / (o1 - o0);
      let kk = k;
      if (nl) kk = k / (1 + nl * Math.sqrt(dx * dx + dy * dy + dz * dz) / Rs);
      dv[ix] += (-kk * dx - damp * dv[ix] + wave * (sx * inv - dx) + fx) * dt;
      dv[ix + 1] += (-kk * dy - damp * dv[ix + 1] + wave * (sy * inv - dy) + fy) * dt;
      dv[ix + 2] += (-kk * dz - damp * dv[ix + 2] + wave * (sz * inv - dz) + fz) * dt;
    }

    // 2) fingers: grabbed patches are pulled toward the finger (stretch) or pressed in (hold)
    for (const g of this.grabs) {
      this.grabAnchor(g, _w);
      _v.subVectors(g.target, _w).applyMatrix3(this.Mi);
      const maxS = T.maxStretch * Rs;
      const l = _v.length();
      if (l > maxS) _v.multiplyScalar(maxS / l);
      const px = -g.u.x * g.press * Rs, py = -g.u.y * g.press * Rs, pz = -g.u.z * g.press * Rs;
      const gk = T.grabK;
      for (let m = 0; m < g.idx.length; m++) {
        const ix = 3 * g.idx[m], w = g.w[m];
        dv[ix] += (gk * w * (w * (_v.x + px) - d[ix]) - 6 * w * dv[ix]) * dt;
        dv[ix + 1] += (gk * w * (w * (_v.y + py) - d[ix + 1]) - 6 * w * dv[ix + 1]) * dt;
        dv[ix + 2] += (gk * w * (w * (_v.z + pz) - d[ix + 2]) - 6 * w * dv[ix + 2]) * dt;
      }
    }

    // 3) integrate + collide with floor, walls, boxes and other blobs
    const maxD = (T.maxStretch + 0.4) * Rs;
    const m = this.Mx.elements, mi = this.Mi.elements; // column-major
    const cx = this.c.x, cy = this.c.y, cz = this.c.z;
    const W = this.world;
    const wp = this.wpos;
    const sticky = T.sticky && !this.grabs.length ? 1 : (T.sticky ? 2 : 0);
    const obstacles = W.obstacles;
    const near = this.near;
    for (let i = 0; i < n; i++) {
      const ix = 3 * i;
      let dx = d[ix] + dv[ix] * dt, dy = d[ix + 1] + dv[ix + 1] * dt, dz = d[ix + 2] + dv[ix + 2] * dt;
      const ll = dx * dx + dy * dy + dz * dz;
      if (ll > maxD * maxD) {
        const s = maxD / Math.sqrt(ll);
        dx *= s; dy *= s; dz *= s;
        dv[ix] *= 0.5; dv[ix + 1] *= 0.5; dv[ix + 2] *= 0.5;
      }
      const nx = dirs[ix], ny = dirs[ix + 1], nz = dirs[ix + 2];
      const lx = nx * Rs + dx, ly = ny * Rs + dy, lz = nz * Rs + dz;
      let px = cx + m[0] * lx + m[3] * ly + m[6] * lz;
      let py = cy + m[1] * lx + m[4] * ly + m[7] * lz;
      let pz = cz + m[2] * lx + m[5] * ly + m[8] * lz;
      let hit = false;

      if (py < 0) {
        const pen = -py;
        py = 0;
        // bulge sideways when squashed into the floor
        const h = Math.hypot(nx, nz) || 1;
        px += (nx / h) * pen * 0.35;
        pz += (nz / h) * pen * 0.35;
        hit = true;
        if (sticky && !this.pinned[i]) { this.pinned[i] = 1; this.pinX[i] = px; this.pinZ[i] = pz; }
      }
      if (sticky && this.pinned[i]) {
        const ddx = px - this.pinX[i], ddz = pz - this.pinZ[i];
        const dist = Math.hypot(ddx, ddz, py);
        if (dist > this.R * 0.95 || (sticky === 1 && dist > this.R * 0.4 && py > this.R * 0.3)) {
          this.pinned[i] = 0;
          this.unstickCount++;
        } else {
          const hold = 0.6 * (1 - dist / (this.R * 0.95)) ** 2;
          px -= ddx * hold;
          pz -= ddz * hold;
          py *= 1 - hold;
          hit = true;
        }
      }
      // walls
      const hw = W.halfW(pz) + 0.25;
      if (px > hw) { px = hw; hit = true; } else if (px < -hw) { px = -hw; hit = true; }
      // gift boxes (upright cylinders)
      for (let o = 0; o < obstacles.length; o++) {
        const ob = obstacles[o];
        if (py > ob.h || ob.skip === this || (ob.soft && this.grabs.length)) continue; // the wheel's runner is inside it; you can carry a blob in
        const ox = px - ob.x, oz = pz - ob.z, od = ox * ox + oz * oz;
        if (od < ob.r * ob.r) {
          const s = ob.r / (Math.sqrt(od) || 1);
          px = ob.x + ox * s; pz = ob.z + oz * s;
          hit = true;
        }
      }
      // other blobs: dent where they press into each other
      for (let o = 0; o < near.length; o++) {
        const ob = near[o];
        const r = ob.Rs * 0.86;
        const ox = px - ob.c.x, oy = py - ob.c.y, oz = pz - ob.c.z, od = ox * ox + oy * oy + oz * oz;
        if (od < r * r) {
          const s = r / (Math.sqrt(od) || 1);
          px = ob.c.x + ox * s; py = ob.c.y + oy * s; pz = ob.c.z + oz * s;
          hit = true;
        }
      }

      if (hit) {
        // map the corrected world point back into skin displacement
        const qx = px - cx, qy = py - cy, qz = pz - cz;
        const nlx = mi[0] * qx + mi[3] * qy + mi[6] * qz;
        const nly = mi[1] * qx + mi[4] * qy + mi[7] * qz;
        const nlz = mi[2] * qx + mi[5] * qy + mi[8] * qz;
        dx = nlx - nx * Rs; dy = nly - ny * Rs; dz = nlz - nz * Rs;
        dv[ix] *= 0.6; dv[ix + 1] *= 0.6; dv[ix + 2] *= 0.6;
      }
      d[ix] = dx; d[ix + 1] = dy; d[ix + 2] = dz;
      wp[ix] = px; wp[ix + 1] = py; wp[ix + 2] = pz;
    }
  }

  // Positions without stepping (used right after spawning).
  writePositions() {
    const { dirs } = this.S;
    const v = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const ix = 3 * i;
      v.set(dirs[ix] * this.Rs + this.d[ix], dirs[ix + 1] * this.Rs + this.d[ix + 1], dirs[ix + 2] * this.Rs + this.d[ix + 2])
        .applyMatrix3(this.Mx).add(this.c);
      this.wpos[ix] = v.x; this.wpos[ix + 1] = v.y; this.wpos[ix + 2] = v.z;
    }
  }

  // ---------- interactions ----------
  patch(u, sharp) {
    const { dirs, n } = this.S;
    const idx = [], w = [];
    for (let i = 0; i < n; i++) {
      const dd = 1 - (dirs[3 * i] * u.x + dirs[3 * i + 1] * u.y + dirs[3 * i + 2] * u.z);
      const ww = Math.exp(-dd * sharp);
      if (ww > 0.03) { idx.push(i); w.push(ww); }
    }
    return { idx: Int32Array.from(idx), w: Float32Array.from(w) };
  }

  localDir(worldPt) {
    return _n.subVectors(worldPt, this.c).applyMatrix3(this.Mi).normalize().clone();
  }

  // Push the skin inward around direction u (a poke).
  dent(u, strength, sharp = 7) {
    const { idx, w } = this.patch(u, sharp);
    const s = strength * this.R;
    for (let m = 0; m < idx.length; m++) {
      const ix = 3 * idx[m];
      this.dv[ix] -= u.x * w[m] * s;
      this.dv[ix + 1] -= u.y * w[m] * s;
      this.dv[ix + 2] -= u.z * w[m] * s;
    }
  }

  // Radial push of the whole skin, weighted toward direction (x,y,z): impacts & jolts.
  impulseRadial(x, y, z, s) {
    const { dirs, n } = this.S;
    for (let i = 0; i < n; i++) {
      const ix = 3 * i;
      const f = 0.5 + 0.5 * (dirs[ix] * x + dirs[ix + 1] * y + dirs[ix + 2] * z);
      this.dv[ix] += x * s * f;
      this.dv[ix + 1] += y * s * f;
      this.dv[ix + 2] += z * s * f;
    }
  }

  // Spontaneous jiggle so idle blobs feel alive.
  selfWobble(s) {
    const { dirs, n } = this.S;
    const ax = rnd(-1, 1), ay = rnd(-1, 1), az = rnd(-1, 1), ph = rnd(0, 6.28), fr = rnd(2, 4);
    const amp = s * this.R * 4;
    for (let i = 0; i < n; i++) {
      const ix = 3 * i;
      const f = Math.sin((dirs[ix] * ax + dirs[ix + 1] * ay + dirs[ix + 2] * az) * fr + ph) * amp;
      this.dv[ix] += dirs[ix] * f;
      this.dv[ix + 1] += dirs[ix + 1] * f;
      this.dv[ix + 2] += dirs[ix + 2] * f;
    }
  }

  jolt(vec) {
    this.v.add(vec);
    const s = -0.6;
    for (let i = 0; i < this.n; i++) {
      const ix = 3 * i;
      this.dv[ix] += vec.x * s; this.dv[ix + 1] += vec.y * s; this.dv[ix + 2] += vec.z * s;
    }
  }

  startGrab(id, hitPt) {
    const u = this.localDir(hitPt);
    const { idx, w } = this.patch(u, 7);
    const g = { id, u, idx, w, target: hitPt.clone(), press: 0, moved: false, t0: performance.now() };
    this.grabs.push(g);
    this.dent(u, 2.5);
    this.setExpr({ eyes: 'wide', mouth: 'o' }, 0.35);
    if (this.type.sticky) this.unstickCount = 0;
    this.type.onGrab?.(this);
    sfx.squish(1.2 * this.type.voice, 0.35);
    buzz(6);
    return g;
  }

  endGrab(g, { tap, fling, doubleTap }) {
    this.grabs = this.grabs.filter((x) => x !== g);
    if (doubleTap && this.type.onDoubleTap) {
      this.type.onDoubleTap(this);
      return;
    }
    if (tap) {
      this.poke(g.u, 1);
      return;
    }
    const speed = fling ? fling.length() : 0;
    if (fling) {
      this.v.lerp(fling, 0.85);
      if (speed > 4) {
        sfx.whoosh();
        this.setExpr({ eyes: 'wide', mouth: 'o' }, 1);
      }
    }
    if (g.press > 0.15) sfx.squish(0.9 * this.type.voice, 0.5);
    this.type.onRelease?.(this, speed);
    if (!this.type.onRelease) this.setExpr({ eyes: 'happy', mouth: this.baseExpr.mouth }, 0.8);
  }

  poke(u, s) {
    this.dent(u, 7 + 4 * s);
    this.v.addScaledVector(u, -0.6 * s);
    if (this.grounded) this.v.y += 1.4;
    this.setExpr({ eyes: Math.random() < 0.5 ? 'squint' : 'wide', mouth: 'o' }, 0.45);
    this.type.onPoke?.(this, s, u);
    buzz(12);
  }

  // ---------- per-frame (not per-substep) ----------
  preFrame(dt, t) {
    this.age += dt;
    this.landCool -= dt;
    this.spawnT = Math.min(1, this.spawnT + dt * 2.5);
    if (!this.care.asleep) this.type.idle?.(this, dt, t);
    const T = this.type;
    if (T.plastic) this.hs += (1 - this.hs) * dt * T.recover;
    const target = this.inflateTarget * (this.care.asleep
      ? 1 + Math.sin(t * 1.2 + this.R * 9) * 0.035 // slow sleepy breathing
      : 1 + Math.sin(t * 2.2 + this.R * 9) * this.breathe);
    const pale = this.care.pale;
    this.mesh.material.color.setRGB(1 - pale * 0.22, 1 - pale * 0.24, 1 - pale * 0.14);
    this.inflate += (target - this.inflate) * Math.min(1, dt * (this.zoom > 0 ? 6 : 9));
    if (this.spawnT < 1) this.inflate = Math.min(this.inflate, 0.35 + this.spawnT * 0.65);
    for (const g of this.grabs) {
      if (!g.moved) g.press = Math.min(0.42, g.press + dt * 1.1);
      else g.press = Math.max(0, g.press - dt * 3);
    }
    if (this.type.sticky && this.unstickCount > 25) {
      this.unstickCount = 0;
      this.type.onUnstick?.(this);
    }
    this.updateShape(dt);
  }

  postFrame(dt, t, camera) {
    this.geo.computeVertexNormals();
    this.posAttr.needsUpdate = true;
    this.updateFace(dt, t, camera);
    this.updateAccessory(dt, t);
    const h = Math.max(0, this.c.y - this.Rs);
    const s = this.Rs * 2.3 * (1 / Math.sqrt(clamp(this.c.y / this.Rs, 0.32, 1))) * (1 + h * 0.25);
    this.shadow.position.set(this.c.x, 0.006, this.c.z);
    this.shadow.scale.set(s, s, 1);
    this.shadow.material.opacity = clamp(1 - h * 0.35, 0.15, 1);
  }

  anchor(i, out, outN) {
    out.set(this.wpos[3 * i], this.wpos[3 * i + 1], this.wpos[3 * i + 2]);
    const na = this.nrmAttr.array;
    outN.set(na[3 * i], na[3 * i + 1], na[3 * i + 2]).normalize();
    return out;
  }

  updateFace(dt, t, camera) {
    if (this.exprT > 0) {
      this.exprT -= dt;
      if (this.exprT <= 0) this.expr = { ...this.baseExpr };
    }
    const e = this.exprT > 0 ? this.expr : this.careExpr();
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 0; this.blinkT = rnd(2, 5); }
    this.blink = Math.min(1, this.blink + dt * 9);

    // what to look at: nearest finger, else the camera, with a little wander
    const pf = this.world.pointerWorld || this.lookAt; // a finger wins; else something to watch (the TV)
    if (pf) this.lookTarget.lerp(pf, Math.min(1, dt * 10));
    else this.lookTarget.lerp(_v.copy(camera.position).add(_w.set(Math.sin(t * 0.7 + this.R * 5) * 2, Math.sin(t * 0.43) * 0.6, 0)), Math.min(1, dt * 3));

    const sq = clamp(this.c.y / this.Rs, 0.32, 1);
    const eyeR = this.R * 0.17 * (this.type.face.derp ? 1 : 1);
    const toCam = _a;
    let k = 0;
    for (const E of [this.eyeL, this.eyeR]) {
      const i = k === 0 ? this.iEyeL : this.iEyeR;
      this.anchor(i, _v, _n);
      toCam.copy(camera.position).sub(_v).normalize();
      _n.lerp(toCam, 0.45).normalize();
      E.eye.position.copy(_v).addScaledVector(_n, eyeR * 0.15);
      E.eye.quaternion.setFromUnitVectors(Z, _n);
      let size = eyeR;
      if (this.type.face.derp) size *= k === 0 ? 1.18 : 0.85;
      const wide = e.eyes === 'wide' ? 1.25 : 1;
      const lid = e.eyes === 'sleepy' ? 0.4 + Math.sin(t * 1.3) * 0.12 : 1;
      const blinkY = e.eyes === 'open' || e.eyes === 'wide' || e.eyes === 'sleepy' ? this.blink * lid : 1;
      E.eye.scale.set(size * wide, size * wide * blinkY * (0.75 + 0.25 * sq), size);
      E.open.visible = e.eyes === 'open' || e.eyes === 'wide' || e.eyes === 'sleepy';
      E.closed.visible = e.eyes === 'closed';
      E.happy.visible = e.eyes === 'happy';
      E.squint.visible = e.eyes === 'squint';
      E.squint.rotation.z = k === 0 ? 0 : Math.PI; // '>' and '<'
      if (E.open.visible) {
        // pupils look toward the target, in the eye's own plane
        _w.copy(this.lookTarget).sub(E.eye.position).applyQuaternion(_q.copy(E.eye.quaternion).invert());
        const l = Math.hypot(_w.x, _w.y, _w.z) || 1;
        E.look.x += (clamp(_w.x / l, -1, 1) * 0.42 - E.look.x) * Math.min(1, dt * 12);
        E.look.y += (clamp(_w.y / l, -1, 1) * 0.42 - E.look.y) * Math.min(1, dt * 12);
        if (this.type.face.derp && k === 1) E.look.set(Math.sin(t * 3) * 0.3, Math.cos(t * 2.3) * 0.3);
        E.pupil.position.set(E.look.x, E.look.y, 0.38);
      }
      k++;
    }

    this.anchor(this.iMouth, _v, _n);
    toCam.copy(camera.position).sub(_v).normalize();
    _n.lerp(toCam, 0.35).normalize();
    const mg = this.mouth.group;
    mg.position.copy(_v).addScaledVector(_n, this.R * 0.02);
    mg.quaternion.setFromUnitVectors(Z, _n);
    const ms = this.R * 0.17;
    mg.scale.set(ms * (1.1 / Math.sqrt(sq)), ms * (0.7 + 0.3 * sq), ms);
    let mouth = e.mouth;
    if (this.chewT > 0) {
      this.chewT -= dt;
      mouth = Math.floor(t * 9) % 2 ? 'o' : 'small';
    }
    for (const key in this.mouth.v) this.mouth.v[key].visible = key === mouth;

    const blush = e.blush ?? this.baseExpr.blush;
    k = 0;
    for (const ch of this.cheeks) {
      this.anchor(k === 0 ? this.iCheekL : this.iCheekR, _v, _n);
      ch.position.copy(_v).addScaledVector(_n, this.R * 0.01);
      ch.quaternion.setFromUnitVectors(Z, _n);
      ch.scale.set(this.R * 0.13, this.R * 0.08, this.R * 0.02);
      ch.material.opacity += (blush * 0.6 - ch.material.opacity) * Math.min(1, dt * 6);
      k++;
    }
  }

  updateAccessory(dt, t) {
    this.anchor(this.iTop, _v, _n);
    // the top bit lags and springs like it's attached by jelly
    if (this.prevTop && dt > 0) {
      const vel = _w.subVectors(_v, this.prevTop).divideScalar(dt);
      const acc = _a.subVectors(vel, this.prevTopV);
      this.prevTopV.copy(vel);
      this.accLagV.addScaledVector(acc, -0.012);
      this.accLagV.addScaledVector(this.accLag, -60 * dt).multiplyScalar(Math.exp(-5 * dt));
      this.accLag.addScaledVector(this.accLagV, dt);
      if (this.accLag.length() > 1.2) this.accLag.setLength(1.2);
    }
    this.prevTop = (this.prevTop || new THREE.Vector3()).copy(_v);
    this.acc.position.copy(_v);
    _n.add(this.accLag).normalize();
    this.acc.quaternion.setFromUnitVectors(Y, _n);
    for (const ch of this.acc.children) if (ch.userData.spin) ch.rotation.y = t * 2;

    if (this.spikes) {
      const s = clamp((this.inflate - 1.1) / 0.45, 0, 1) * this.R * 1.5;
      for (let m = 0; m < this.spikeIdx.length; m++) {
        this.anchor(this.spikeIdx[m], _v, _n);
        _q.setFromUnitVectors(Y, _n);
        _m4.compose(_v, _q, _w.set(s, s, s));
        this.spikes.setMatrixAt(m, _m4);
      }
      this.spikes.instanceMatrix.needsUpdate = true;
    }
  }

  // Ray vs. (squashed) sphere. Returns distance along the ray or -1.
  raycast(ray) {
    const r = this.Rs * Math.max(1 / Math.sqrt(clamp(this.c.y / this.Rs, 0.32, 1)), 1 + this.st) * 1.08;
    const oc = _v.subVectors(ray.origin, this.c);
    const b = oc.dot(ray.direction);
    const cc = oc.lengthSq() - r * r;
    const h = b * b - cc;
    if (h < 0) return -1;
    const tt = -b - Math.sqrt(h);
    return tt > 0 ? tt : -1;
  }

  isStable() {
    if (!Number.isFinite(this.c.x + this.c.y + this.c.z)) return false;
    for (let i = 0; i < this.wpos.length; i += 97) if (!Number.isFinite(this.wpos[i])) return false;
    return true;
  }
}
