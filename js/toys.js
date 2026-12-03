// Ranch toys: a stick to poke and throw (blobs fetch it), bouncy balls to toss, a freeze ray that
// sets a blob in a block of ice, and a feather for tickles. Unlocked one by one with good care.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { sfx, buzz } from './audio.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

// `good` = perfect care days needed to unlock.
export const TOYS = [
  { id: 'stick', emoji: '🪵', icon: "<svg viewBox='0 0 32 32' width='28' height='28'><path d='M4 25 L27 8' stroke='#9a6334' stroke-width='4.5' stroke-linecap='round'/><path d='M17 15 L21 21' stroke='#9a6334' stroke-width='3' stroke-linecap='round'/><ellipse cx='23' cy='23' rx='4' ry='2.3' fill='#5cc85a' transform='rotate(40 23 23)'/></svg>", short: 'Stick', name: 'Stick', good: 0, tip: 'Drag the stick to poke your blob, or fling it and watch them fetch!' },
  { id: 'balls', emoji: '🔴', short: 'Balls', name: 'Bouncy balls', good: 1, tip: 'Tap anywhere to toss a bouncy ball.' },
  { id: 'freeze', emoji: '❄️', short: 'Freeze', name: 'Freeze ray', good: 2, tip: 'Tap your blob to freeze it in ice. Tap the ice to crack it!' },
  { id: 'feather', emoji: '🪶', short: 'Feather', name: 'Tickle feather', good: 3, tip: 'Rub the feather on your blob for giggles.' },
];

// Keep a point inside the playpen (the same soft walls the blobs use).
function clampPen(world, p, v, r, bounce = 0.5) {
  const hw = world.halfW(p.z) - r;
  if (p.x > hw) { p.x = hw; if (v.x > 0) v.x *= -bounce; }
  if (p.x < -hw) { p.x = -hw; if (v.x < 0) v.x *= -bounce; }
  const z0 = world.zMin + r * 0.5, z1 = world.zMax - r;
  if (p.z < z0) { p.z = z0; if (v.z < 0) v.z *= -bounce; }
  if (p.z > z1) { p.z = z1; if (v.z > 0) v.z *= -bounce; }
}

// ---------- the stick ----------
export class Stick {
  constructor(world) {
    this.world = world;
    this.root = new THREE.Group();
    const bark = new THREE.MeshStandardMaterial({ color: '#9a6334', roughness: 0.9 });
    const main = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.1, 8), bark);
    main.rotation.z = Math.PI / 2;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.32, 6), bark);
    twig.position.set(0.18, 0.1, 0);
    twig.rotation.z = -0.7;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 6), new THREE.MeshStandardMaterial({ color: '#5cc85a', roughness: 0.6 }));
    leaf.scale.set(1.4, 0.35, 0.8);
    leaf.position.set(0.3, 0.22, 0);
    this.root.add(main, twig, leaf);
    this.half = 0.55;
    this.pos = new THREE.Vector3(0, 2.5, 0);
    this.vel = new THREE.Vector3();
    this.yaw = rnd(0, 6.28);
    this.spin = rnd(-6, 6);
    this.held = null; // { target }
    this.flying = false;
    this.hitCool = 0;
    world.scene.add(this.root);
  }

  // Sample points along the stick, for hits.
  points(out = []) {
    out.length = 0;
    const dx = Math.cos(this.yaw) * this.half, dz = -Math.sin(this.yaw) * this.half;
    for (const k of [-1, -0.5, 0, 0.5, 1]) out.push(new THREE.Vector3(this.pos.x + dx * k, this.pos.y, this.pos.z + dz * k));
    return out;
  }

  hitTest(raycaster) {
    return raycaster.intersectObject(this.root, true).length > 0;
  }

  grab(target) {
    this.held = { target: target.clone() };
    this.spin = 0;
    sfx.thud(2, 0.2);
  }

  release(fling) {
    this.held = null;
    this.vel.copy(fling || _v.set(0, 0, 0));
    this.vel.y = Math.max(this.vel.y, fling && fling.length() > 3 ? 3.5 : 0);
    this.spin = fling ? THREE.MathUtils.clamp(fling.x * 2, -12, 12) : 0;
    this.flying = !!fling && fling.length() > 3;
    if (this.flying) sfx.whoosh();
  }

  update(dt, blobs, onHit) {
    this.hitCool -= dt;
    if (this.held) {
      const t = this.held.target;
      const prev = _w.copy(this.pos);
      this.pos.lerp(_v.set(t.x, Math.max(0.35, t.y), t.z), Math.min(1, dt * 18));
      this.vel.copy(this.pos).sub(prev).divideScalar(Math.max(dt, 1e-3));
    } else {
      this.vel.y -= 18 * dt;
      this.pos.addScaledVector(this.vel, dt);
      this.yaw += this.spin * dt;
      if (this.pos.y < 0.06) {
        this.pos.y = 0.06;
        if (this.vel.y < -2) { sfx.thud(1.8, Math.min(0.4, -this.vel.y / 20)); this.world.fx.ring(this.pos, 0xd9b07a, 8); }
        this.vel.y = Math.abs(this.vel.y) > 2 ? -this.vel.y * 0.3 : 0;
        this.vel.x *= Math.exp(-6 * dt); this.vel.z *= Math.exp(-6 * dt);
        this.spin *= Math.exp(-6 * dt);
        if (this.vel.lengthSq() < 0.05) this.flying = false;
      }
    }
    clampPen(this.world, this.pos, this.vel, 0.3, 0.4);
    // poke any blob the stick runs into
    const speed = this.vel.length();
    if (speed > 1.2 && this.hitCool <= 0) {
      for (const b of blobs) {
        if (b.frozen) continue;
        for (const p of this.points()) {
          const d = p.distanceTo(b.c);
          if (d < b.Rs * 0.98) {
            this.hitCool = 0.25;
            onHit(b, p, Math.min(1.6, speed / 5));
            if (!this.held) { this.vel.multiplyScalar(-0.35); this.spin *= -0.5; }
            break;
          }
        }
        if (this.hitCool > 0) break;
      }
    }
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.held ? 0.5 : 0, this.yaw, this.held ? -0.35 : 0, 'YXZ');
  }

  dispose() {
    this.world.scene.remove(this.root);
    this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  }
}

// ---------- bouncy balls ----------
const BALL_COLS = ['#ff4f6d', '#ffcf3a', '#3ec7ff', '#7bea5c', '#b48bff', '#ff8a3d'];
export class Balls {
  constructor(world) {
    this.world = world;
    this.list = [];
    this.geo = new THREE.SphereGeometry(0.13, 20, 14);
  }

  // Toss from just in front of the camera so it lands on `target`.
  toss(camera, target) {
    if (this.list.length >= 8) this.remove(this.list[0]);
    const col = BALL_COLS[Math.floor(Math.random() * BALL_COLS.length)];
    const m = new THREE.Mesh(this.geo, new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.25, clearcoat: 1 }));
    const start = camera.position.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), -1.2, -1.2));
    const T = 0.55;
    const vel = target.clone().sub(start).divideScalar(T);
    vel.y += 0.5 * 14 * T; // arc to make up for gravity
    m.position.copy(start);
    this.world.scene.add(m);
    this.list.push({ m, p: m.position, v: vel, age: 0, rest: 0, r: 0.13 });
    sfx.whoosh();
  }

  remove(ball) {
    this.world.scene.remove(ball.m);
    ball.m.material.dispose();
    this.list.splice(this.list.indexOf(ball), 1);
  }

  clear() { for (const b of [...this.list]) this.remove(b); }

  update(dt, blobs, onHit) {
    for (const ball of [...this.list]) {
      const { p, v, r } = ball;
      ball.age += dt;
      v.y -= 14 * dt;
      p.addScaledVector(v, dt);
      if (p.y < r) {
        p.y = r;
        if (v.y < -1.2) { sfx.boing(2.4, Math.min(0.35, -v.y / 25)); }
        v.y = -v.y * 0.78;
        if (Math.abs(v.y) < 0.6) v.y = 0;
        v.x *= 0.96; v.z *= 0.96;
      }
      if (ball.age > 0.4) clampPen(this.world, p, v, r, 0.8);
      for (const b of blobs) {
        const d = p.distanceTo(b.c), rr = b.Rs * 0.95 + r;
        if (d < rr && d > 1e-4) {
          const n = _v.copy(p).sub(b.c).divideScalar(d);
          p.addScaledVector(n, rr - d);
          const vn = v.dot(n);
          if (vn < 0) {
            const sp = -vn;
            v.addScaledVector(n, -1.75 * vn);
            if (!b.frozen && sp > 1) onHit(b, p.clone(), Math.min(1.4, sp / 7), _w.copy(n).multiplyScalar(-sp * 0.12));
            else if (b.frozen && sp > 1) sfx.tinkle(1.4, 0.4);
          }
        }
      }
      ball.rest = v.lengthSq() < 0.1 && p.y < r + 0.01 ? ball.rest + dt : 0;
      const fade = ball.age > 14 || ball.rest > 5;
      if (fade) {
        ball.m.scale.multiplyScalar(Math.exp(-6 * dt));
        if (ball.m.scale.x < 0.05) this.remove(ball);
      }
    }
  }
}

// ---------- freeze ray ----------
export class Freezer {
  constructor(world) {
    this.world = world;
    this.beams = [];
    this.iceGeo = new RoundedBoxGeometry(2, 2, 2, 4, 0.35);
  }

  // A frosty beam from the bottom-right corner (where the "gun" is) to the target.
  beam(camera, to) {
    const from = camera.position.clone().add(new THREE.Vector3(0.9, -1.6, -1.4));
    const len = from.distanceTo(to);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.08, len, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: '#bff3ff', transparent: true, opacity: 0.9, toneMapped: false }));
    m.position.copy(from).add(to).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.world.scene.add(m);
    this.beams.push({ m, t: 0 });
    this.world.fx.sparkles(to, 0xbff3ff, 18, 1);
    sfx.zap();
    buzz(20);
  }

  freeze(b, secs = 6) {
    b.frozen = secs;
    b.iceCracks = 0;
    b.v.set(0, 0, 0);
    const ice = new THREE.Mesh(this.iceGeo, new THREE.MeshPhysicalMaterial({
      color: '#d6f6ff', roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.5, depthWrite: false,
    }));
    const s = b.Rs * 1.12;
    ice.scale.set(s, s * 1.02, s);
    ice.position.copy(b.c).setY(Math.max(b.c.y, s));
    ice.rotation.y = rnd(-0.3, 0.3);
    this.world.scene.add(ice);
    b.ice = ice;
    b.mesh.material.color.setRGB(0.72, 0.9, 1.1);
    b.setExpr({ eyes: 'wide', mouth: 'o' }, 0.1);
  }

  // Tapping the ice: three cracks and it shatters.
  crack(b) {
    b.iceCracks++;
    sfx.tinkle(0.9 + b.iceCracks * 0.2, 0.6);
    buzz(12);
    this.world.fx.sparkles(b.c.clone().setY(b.c.y + b.Rs * 0.6), 0xffffff, 8, 0.8);
    if (b.ice) { b.ice.rotation.z = rnd(-0.05, 0.05); b.ice.material.opacity = 0.5 - b.iceCracks * 0.08; }
    if (b.iceCracks >= 3) this.thaw(b);
  }

  thaw(b) {
    if (!b.ice) return;
    this.world.scene.remove(b.ice);
    b.ice.material.dispose();
    b.ice = null;
    b.frozen = 0;
    this.world.fx.sparkles(b.c, 0xd6f6ff, 30, 1.6);
    this.world.fx.sparkles(b.c, 0xffffff, 14, 1.2);
    sfx.tinkle(0.8, 0.8);
    sfx.brr(b.type.voice);
    b.setExpr({ eyes: 'squint', mouth: 'o' }, 1.4);
    b.selfWobble(0.9);
    b.v.y += 3;
  }

  update(dt, blobs) {
    for (const bm of [...this.beams]) {
      bm.t += dt;
      bm.m.material.opacity = Math.max(0, 0.9 - bm.t * 3.5);
      if (bm.t > 0.3) { this.world.scene.remove(bm.m); bm.m.geometry.dispose(); bm.m.material.dispose(); this.beams.splice(this.beams.indexOf(bm), 1); }
    }
    for (const b of blobs) {
      if (!b.frozen) continue;
      b.frozen -= dt;
      if (b.frozen <= 0) this.thaw(b);
    }
  }
}
