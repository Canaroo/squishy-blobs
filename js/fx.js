// Confetti, sparkles, Kenney coins and flying bits of wrapping paper.
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const CONFETTI_COLORS = [0xff4f9a, 0xffc93c, 0x3ee0b0, 0x38b6ff, 0xb28bff, 0xff6b4a, 0xffffff];

class Particles {
  constructor(scene, geo, mat, count) {
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.n = count;
    this.p = new Float32Array(count * 3);
    this.v = new Float32Array(count * 3);
    this.r = new Float32Array(count * 3);
    this.rv = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count);
    this.size = new Float32Array(count);
    this.next = 0;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      this.mesh.setColorAt(i, c.set(0xffffff));
      this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    }
    scene.add(this.mesh);
  }
  spawn(pos, vel, color, life, size) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.p.set([pos.x, pos.y, pos.z], i * 3);
    this.v.set([vel.x, vel.y, vel.z], i * 3);
    this.r.set([rnd(0, 6), rnd(0, 6), rnd(0, 6)], i * 3);
    this.rv.set([rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)], i * 3);
    this.life[i] = this.max[i] = life;
    this.size[i] = size;
    this.mesh.setColorAt(i, new THREE.Color(color));
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt, gravity, drag, flutter) {
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const ix = 3 * i;
      if (this.life[i] <= 0) {
        this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
        continue;
      }
      const k = Math.exp(-drag * dt);
      this.v[ix] *= k; this.v[ix + 2] *= k;
      this.v[ix + 1] = this.v[ix + 1] * k - gravity * dt;
      if (flutter) this.v[ix] += Math.sin(this.life[i] * 9 + i) * flutter * dt;
      this.p[ix] += this.v[ix] * dt; this.p[ix + 1] += this.v[ix + 1] * dt; this.p[ix + 2] += this.v[ix + 2] * dt;
      if (this.p[ix + 1] < 0.01) {
        this.p[ix + 1] = 0.01;
        this.v[ix] *= 0.5; this.v[ix + 1] = 0; this.v[ix + 2] *= 0.5;
        this.rv[ix] *= 0.8; this.rv[ix + 1] *= 0.8; this.rv[ix + 2] *= 0.8;
      }
      this.r[ix] += this.rv[ix] * dt; this.r[ix + 1] += this.rv[ix + 1] * dt; this.r[ix + 2] += this.rv[ix + 2] * dt;
      const fade = Math.min(1, this.life[i] / 0.4) * this.size[i];
      _q.setFromEuler(_e.set(this.r[ix], this.r[ix + 1], this.r[ix + 2]));
      _m.compose(_p.set(this.p[ix], this.p[ix + 1], this.p[ix + 2]), _q, _s.set(fade, fade, fade));
      this.mesh.setMatrixAt(i, _m);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.confettiP = new Particles(scene, new THREE.PlaneGeometry(0.07, 0.11),
      new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.5 }), 320);
    this.sparkleP = new Particles(scene, new THREE.OctahedronGeometry(0.045),
      new THREE.MeshBasicMaterial({ toneMapped: false }), 200);
    this.debris = [];
    this.puffs = [];
    this.puffGeo = new THREE.SphereGeometry(1, 16, 12);
    this.coinProto = null;
  }

  // Soft cartoon smoke: a cluster of pale spheres that swell and fade.
  smoke(origin, n = 14) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.puffGeo, new THREE.MeshStandardMaterial({
        color: i % 3 ? 0xf4eef8 : 0xd9cfe6, roughness: 1, transparent: true, opacity: 0.95, depthWrite: false,
      }));
      m.position.set(origin.x + rnd(-0.3, 0.3), origin.y + rnd(-0.3, 0.4), origin.z + rnd(-0.3, 0.3));
      const v = new THREE.Vector3(m.position.x - origin.x, rnd(0.6, 1.4), m.position.z - origin.z).multiplyScalar(1.6);
      this.scene.add(m);
      this.puffs.push({ m, v, life: rnd(0.7, 1.1), max: 0, size: rnd(0.18, 0.32) });
    }
  }

  confetti(origin, n = 140) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), s = rnd(1.5, 4.5);
      this.confettiP.spawn(origin, { x: Math.cos(a) * s, y: rnd(5, 10), z: Math.sin(a) * s * 0.7 },
        CONFETTI_COLORS[i % CONFETTI_COLORS.length], rnd(2.2, 3.5), rnd(0.8, 1.3));
    }
  }

  sparkles(origin, color = 0xffffff, n = 16, spread = 0.5) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(1.5, 3.5));
      const p = new THREE.Vector3(origin.x + v.x * 0.15 * spread, origin.y + v.y * 0.15 * spread, origin.z + v.z * 0.15 * spread);
      this.sparkleP.spawn(p, v, color, rnd(0.4, 0.8), rnd(0.6, 1.2));
    }
  }

  // Flat ring of sparkles on the floor (floor taps, shockwaves).
  ring(origin, color = 0xffffff, n = 18) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.sparkleP.spawn({ x: origin.x, y: 0.05, z: origin.z }, { x: Math.cos(a) * 3, y: 0.6, z: Math.sin(a) * 3 },
        color, 0.45, 0.7);
    }
  }

  coins(origin, n = 6) {
    if (!this.coinProto) return;
    for (let i = 0; i < n; i++) {
      const c = this.coinProto.clone();
      c.scale.setScalar(0.7);
      c.position.copy(origin);
      const a = (i / n) * Math.PI * 2 + rnd(-0.3, 0.3);
      this.addDebris(c, new THREE.Vector3(Math.cos(a) * 2.2, rnd(6, 8.5), Math.sin(a) * 1.4 + 0.6),
        new THREE.Vector3(0, rnd(10, 16), 0), 1.6, { bounce: 0.5, scale: 0.7 });
    }
  }

  // Any object flying off with gravity, spin, a floor bounce and a shrink-out at the end.
  addDebris(obj, v, w, life, { bounce = 0.3, scale } = {}) {
    if (obj.parent !== this.scene) this.scene.attach(obj);
    this.debris.push({ obj, v, w, life, max: life, bounce, scale: scale ?? obj.scale.x, base: obj.scale.clone() });
  }

  update(dt) {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.max += dt;
      p.m.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(Math.exp(-3 * dt));
      const k = p.max / p.life;
      p.m.scale.setScalar(p.size * (1 + k * 1.6));
      p.m.material.opacity = 0.95 * (1 - k);
      if (k >= 1) { this.scene.remove(p.m); p.m.material.dispose(); this.puffs.splice(i, 1); }
    }
    this.confettiP.update(dt, 7, 1.6, 4);
    this.sparkleP.update(dt, 4, 2.5, 0);
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.v.y -= 18 * dt;
      d.obj.position.addScaledVector(d.v, dt);
      if (d.obj.position.y < 0.02) {
        d.obj.position.y = 0.02;
        d.v.y = Math.abs(d.v.y) * d.bounce;
        d.v.x *= 0.7; d.v.z *= 0.7;
        d.w.multiplyScalar(0.7);
      }
      d.obj.rotation.x += d.w.x * dt;
      d.obj.rotation.y += d.w.y * dt;
      d.obj.rotation.z += d.w.z * dt;
      const f = Math.min(1, d.life / 0.35);
      d.obj.scale.copy(d.base).multiplyScalar(Math.max(0.001, f));
      if (d.life <= 0) {
        this.scene.remove(d.obj);
        this.debris.splice(i, 1);
      }
    }
  }
}
