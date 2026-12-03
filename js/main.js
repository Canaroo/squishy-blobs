import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Blob } from './blob.js';
import { GiftBox, BOX_STYLES } from './box.js';
import { FX } from './fx.js';
import { TYPES, TYPE_BY_ID } from './types.js';
import { sfx, unlockAudio, setMuted, isMuted, buzz } from './audio.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const MAX_BLOBS = 6;
const SUB = 1 / 120;

// ---------- renderer & scene ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;

const scene = new THREE.Scene();
const SKY = new THREE.Color('#ffe0ef');
scene.background = SKY;
scene.fog = new THREE.Fog(SKY, 24, 48);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.7;

scene.add(new THREE.HemisphereLight(0xffffff, 0xffc6e4, 0.7));
const sun = new THREE.DirectionalLight(0xfff4e6, 1.5);
sun.position.set(3, 7, 5);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

// Playmat floor: soft pastel polka dots.
function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffc4df';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ffdbeb';
  for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) {
    g.beginPath();
    g.arc(x * 64 + (y % 2) * 32 - 32, y * 64 + 32, 15, 0, 7); // last column wraps cleanly
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(60, 60);
  t.anisotropy = 8;
  return t;
}
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120),
  new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.85 }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// ---------- world shared with blobs & boxes ----------
const world = {
  scene, camera,
  blobs: [], boxes: [], obstacles: [],
  gravity: new THREE.Vector3(0, -9.8, 0),
  zMin: -2, zMax: 2, hwNear: 2, hwFar: 3, zNear: 2, zFar: -2,
  halfW(z) {
    const t = (z - this.zFar) / (this.zNear - this.zFar || 1);
    return Math.max(0.9, this.hwFar + (this.hwNear - this.hwFar) * t);
  },
  fx: new FX(scene),
  pointerWorld: null,
  pointerFloor: null,
  splitBlob,
  onBoxLand(box, sp) {
    for (const b of this.blobs) {
      const d = Math.hypot(b.c.x - box.root.position.x, b.c.z - box.root.position.z);
      if (d < 1.8) b.jolt(new THREE.Vector3(0, (1.8 - d) * sp * 0.25, 0));
    }
  },
};

// ---------- camera framing (phone portrait first) ----------
const raycaster = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function floorAt(nx, ny, out = new THREE.Vector3()) {
  raycaster.setFromCamera({ x: nx, y: ny }, camera);
  return raycaster.ray.intersectPlane(floorPlane, out) || out.set(0, 0, 0);
}
function frame() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.aspect = aspect;
  camera.fov = aspect < 0.8 ? 50 : 40;
  const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const pitch = THREE.MathUtils.degToRad(aspect < 0.8 ? 44 : 42);
  const wantHalfW = 1.85;
  const dist = clamp(Math.max(wantHalfW / (tanH * aspect), 2.2 / tanH), 5, 14);
  const target = new THREE.Vector3(0, 0.3, 0.2);
  camera.position.set(0, target.y + Math.sin(pitch) * dist, target.z + Math.cos(pitch) * dist);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const near = floorAt(0.94, -0.7), far = floorAt(0.94, 0.42);
  world.zNear = near.z; world.zFar = far.z;
  world.hwNear = near.x; world.hwFar = far.x;
  world.zMax = near.z; world.zMin = far.z;
  placeDecor();
}

// ---------- Kenney CC0 decor: clouds, grass tufts, coins ----------
const decor = { clouds: [], grass: [] };
const loader = new GLTFLoader();
function loadModel(name) {
  return new Promise((res) => loader.load(`assets/kenney/models/${name}.glb`, (g) => res(g.scene), undefined, () => res(null)));
}
Promise.all([loadModel('cloud'), loadModel('grass'), loadModel('coin')]).then(([cloud, grass, coin]) => {
  if (cloud) {
    for (let i = 0; i < 11; i++) {
      const c = cloud.clone();
      c.scale.setScalar(rnd(0.75, 1.1));
      c.rotation.y = rnd(-0.4, 0.4);
      decor.clouds.push(c);
      scene.add(c);
    }
  }
  if (grass) {
    for (let i = 0; i < 18; i++) {
      const g = grass.clone();
      g.scale.setScalar(rnd(0.9, 1.6));
      g.rotation.y = rnd(0, 6.28);
      decor.grass.push(g);
      scene.add(g);
    }
  }
  if (coin) world.fx.coinProto = coin;
  placeDecor();
});
function placeDecor() {
  // Clouds sit along the back edge like a soft fence; a couple drift further out.
  decor.clouds.forEach((c, i) => {
    const n = decor.clouds.length;
    const x = -world.hwFar - 1.5 + (i / (n - 1)) * (world.hwFar * 2 + 3);
    c.position.set(x + rnd(-0.3, 0.3), rnd(-0.25, 0), world.zFar - rnd(1.6, 2.4));
    c.userData.baseY = c.position.y;
    c.userData.phase = rnd(0, 6.28);
  });
  decor.grass.forEach((g, i) => {
    const side = i % 2 ? 1 : -1;
    const z = world.zFar + (i / decor.grass.length) * (world.zNear - world.zFar + 1);
    g.position.set(side * (world.halfW(z) + rnd(0.45, 1.2)), 0, z);
  });
}

window.addEventListener('resize', frame);
frame();

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
const ui = {
  title: $('title'), hint: $('hint'), card: $('card'), newBox: $('newBox'), mute: $('mute'),
};
let state = 'title';
let hintTimer = 0;
function hint(text, secs = 0) {
  ui.hint.textContent = text;
  ui.hint.classList.toggle('show', !!text);
  hintTimer = secs;
}
function showCard(type) {
  const c = ui.card;
  c.style.setProperty('--accent', type.color);
  c.querySelector('.species').textContent = type.species;
  c.querySelector('.name').textContent = type.name;
  c.querySelector('.blurb').textContent = type.blurb;
  c.querySelector('.tip').textContent = type.tip;
  c.classList.add('show');
  clearTimeout(showCard.t);
  showCard.t = setTimeout(closeCard, 6000);
}
let tipShown = false;
function closeCard() {
  if (!ui.card.classList.contains('show')) return;
  ui.card.classList.remove('show');
  if (!tipShown && state === 'play') { tipShown = true; hint('Poke, squeeze, drag & fling!', 4); }
}
ui.card.addEventListener('pointerdown', closeCard);
ui.mute.addEventListener('click', () => {
  setMuted(!isMuted());
  ui.mute.textContent = isMuted() ? '🔇' : '🔊';
});
ui.newBox.addEventListener('click', () => {
  unlockAudio();
  if (state !== 'play') return;
  spawnBoxes();
});
ui.title.addEventListener('click', start, { once: true });
// iOS only unlocks audio on a completed tap, so retry on every tap-release too.
document.addEventListener('touchend', unlockAudio, { passive: true });
document.addEventListener('click', unlockAudio);

function start() {
  unlockAudio();
  enableMotion();
  ui.title.classList.add('hide');
  state = 'pick';
  spawnBoxes();
}

// ---------- boxes ----------
function spawnBoxes() {
  state = 'pick';
  ui.newBox.classList.remove('show');
  ui.card.classList.remove('show');
  const z = (world.zMin + world.zMax) / 2 - 0.2;
  const s = Math.min(1.35, world.halfW(z) * 0.62);
  const styles = [...BOX_STYLES].sort(() => Math.random() - 0.5);
  [-s, 0, s].forEach((x, i) => world.boxes.push(new GiftBox(world, x, z, styles[i], i * 0.35)));
  hint('Pick a box!');
}

let chosenBox = null;
function tapBox(box) {
  if (state === 'pick') {
    chosenBox = box;
    for (const b of world.boxes) if (b !== box) b.leave(Math.sign(b.root.position.x - box.root.position.x) || 1);
    box.choose(new THREE.Vector3(0, 0, (world.zMin + world.zMax) / 2 - 0.1));
    state = 'unwrap';
  }
  if (state !== 'unwrap' || box !== chosenBox) return;
  const opened = box.tap();
  if (!opened) {
    hint(box.taps === 1 ? 'Tap tap! 2 more…' : 'One more tap!');
    return;
  }
  openBox(box);
}

const seen = new Set();
function pickType() {
  const present = new Set(world.blobs.map((b) => b.type.id));
  let pool = TYPES.filter((t) => !seen.has(t.id) && !present.has(t.id));
  if (!pool.length) { seen.clear(); pool = TYPES.filter((t) => !present.has(t.id)); }
  if (!pool.length) pool = TYPES;
  return pool[Math.floor(Math.random() * pool.length)];
}

function openBox(box) {
  const type = forcedType ? TYPE_BY_ID[forcedType] : pickType();
  forcedType = null;
  seen.add(type.id);
  const p = box.root.position.clone();
  makeRoom(1);
  const b = new Blob(type, world, { pos: new THREE.Vector3(p.x, 0.5, p.z) });
  b.v.set(0, 7.5, -0.2);
  b.setExpr({ eyes: 'happy', mouth: type.face.mouth === 'o' ? 'grin' : 'grin' }, 2.2);
  world.blobs.push(b);
  world.fx.confetti(new THREE.Vector3(p.x, 0.8, p.z));
  world.fx.coins(new THREE.Vector3(p.x, 0.6, p.z));
  sfx.sample('coin', 1, 0.6);
  sfx.fanfare();
  buzz(40);
  hint('');
  setTimeout(() => showCard(type), 700);
  state = 'play';
  chosenBox = null;
  setTimeout(() => { if (state === 'play') ui.newBox.classList.add('show'); }, 2200);
}

// Oldest blob waves goodbye if the playpen is full.
function makeRoom(extra) {
  const alive = world.blobs.filter((b) => !b.leaving);
  let over = alive.length + extra - MAX_BLOBS;
  for (const b of alive) {
    if (over <= 0) break;
    sendAway(b);
    over--;
  }
}
function sendAway(b) {
  b.leaving = true;
  b.inflateTarget = 0.05;
  b.v.y += 4;
  b.setExpr({ eyes: 'happy', mouth: 'smile' }, 9);
  setTimeout(() => removeBlob(b, true), 450);
}
function removeBlob(b, poof) {
  const i = world.blobs.indexOf(b);
  if (i < 0) return;
  world.blobs.splice(i, 1);
  if (poof) { world.fx.sparkles(b.c, 0xffffff, 20, 1); sfx.pop(1.4, 0.4); }
  for (const [id, p] of pointers) if (p.blob === b) pointers.delete(id);
  b.dispose();
}

function splitBlob(b) {
  const T = b.type;
  const r2 = b.R / Math.cbrt(2);
  if (r2 < (T.minRadius || 0.3) || world.blobs.length >= 8) {
    b.selfWobble(0.5);
    sfx.blub(1.4, 0.5);
    return;
  }
  const side = new THREE.Vector3(1, 0, 0.2).normalize();
  const vel = b.v.clone();
  removeBlob(b, false);
  for (const s of [-1, 1]) {
    const nb = new Blob(T, world, { radius: r2, pos: b.c.clone().addScaledVector(side, s * r2 * 0.9).setY(Math.max(b.c.y, r2)) });
    nb.spawnT = 1;
    nb.v.copy(vel).multiplyScalar(0.5).addScaledVector(side, s * 3.5).add(new THREE.Vector3(0, 3.5, 0));
    nb.mergeCooldown = 3.5;
    nb.setExpr({ eyes: 'wide', mouth: 'o' }, 0.8);
    nb.selfWobble(0.6);
    world.blobs.push(nb);
  }
  sfx.pop(0.9, 0.8);
  sfx.squish(0.8, 0.8);
  world.fx.sparkles(b.c, new THREE.Color(T.color).getHex(), 18, 1);
  buzz(30);
}

function mergeBlobs(a, b) {
  const r = Math.min(a.type.radius, Math.cbrt(a.R ** 3 + b.R ** 3));
  const wa = a.R ** 3, wb = b.R ** 3;
  const pos = a.c.clone().multiplyScalar(wa).addScaledVector(b.c, wb).divideScalar(wa + wb);
  const vel = a.v.clone().multiplyScalar(wa).addScaledVector(b.v, wb).divideScalar(wa + wb);
  removeBlob(a, false);
  removeBlob(b, false);
  const m = new Blob(a.type, world, { radius: r, pos: pos.setY(Math.max(pos.y, r)) });
  m.spawnT = 1;
  m.v.copy(vel).add(new THREE.Vector3(0, 2.5, 0));
  m.mergeCooldown = 1;
  m.selfWobble(0.8);
  m.setExpr({ eyes: 'happy', mouth: 'grin' }, 1.5);
  world.blobs.push(m);
  sfx.blub(0.7, 0.8);
  world.fx.sparkles(pos, 0xffd36b, 14, 1);
}

// ---------- touch / mouse ----------
const pointers = new Map();
let lastTap = { blob: null, t: 0 };
const ndc = new THREE.Vector2();
function setRay(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray;
}
function pickBlob(ray) {
  let best = null, bt = Infinity;
  for (const b of world.blobs) {
    if (b.leaving) continue;
    const t = b.raycast(ray);
    if (t > 0 && t < bt) { bt = t; best = b; }
  }
  return best ? { blob: best, point: ray.at(bt, new THREE.Vector3()) } : null;
}
function updatePointerWorld(ray) {
  const p = ray.intersectPlane(floorPlane, new THREE.Vector3());
  if (!p) return;
  world.pointerFloor = p.clone();
  world.pointerWorld = p.clone().setY(0.6);
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockAudio();
  if (state === 'title') return;
  canvas.setPointerCapture?.(e.pointerId);
  const ray = setRay(e);
  updatePointerWorld(ray);
  if (state === 'pick' || state === 'unwrap') {
    const box = world.boxes.find((b) => b.hitTest(raycaster));
    if (box) { tapBox(box); return; }
  }
  const hit = pickBlob(ray);
  const entry = { x0: e.clientX, y0: e.clientY, t0: performance.now(), hist: [] };
  if (hit) {
    entry.blob = hit.blob;
    entry.grab = hit.blob.startGrab(e.pointerId, hit.point);
    entry.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      camera.getWorldDirection(new THREE.Vector3()).negate(), hit.point);
    entry.hist.push({ t: entry.t0, p: hit.point.clone() });
  }
  pointers.set(e.pointerId, entry);
});

canvas.addEventListener('pointermove', (e) => {
  const ray = setRay(e);
  const entry = pointers.get(e.pointerId);
  if (!entry) {
    if (e.pointerType === 'mouse') updatePointerWorld(ray);
    return;
  }
  updatePointerWorld(ray);
  if (!entry.grab) return;
  const p = ray.intersectPlane(entry.plane, new THREE.Vector3());
  if (!p) return;
  p.y = Math.max(0.05, p.y);
  p.x = clamp(p.x, -world.halfW(p.z) - 0.3, world.halfW(p.z) + 0.3);
  p.z = clamp(p.z, world.zMin - 0.5, world.zMax + 0.3);
  entry.grab.target.copy(p);
  if (Math.hypot(e.clientX - entry.x0, e.clientY - entry.y0) > 10) entry.grab.moved = true;
  const now = performance.now();
  entry.hist.push({ t: now, p });
  while (entry.hist.length > 2 && now - entry.hist[0].t > 100) entry.hist.shift();
});

function endPointer(e) {
  const entry = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (!pointers.size && e.pointerType !== 'mouse') {
    world.pointerWorld = null;
    world.pointerFloor = null;
  }
  if (!entry) return;
  const now = performance.now();
  const isTap = now - entry.t0 < 280 && Math.hypot(e.clientX - entry.x0, e.clientY - entry.y0) < 12;
  if (entry.grab) {
    const b = entry.blob;
    if (!world.blobs.includes(b)) return;
    let fling = null;
    if (!isTap && entry.hist.length >= 2) {
      const a = entry.hist[0], z = entry.hist[entry.hist.length - 1];
      const dt = Math.max(0.016, (z.t - a.t) / 1000);
      fling = z.p.clone().sub(a.p).divideScalar(dt).multiplyScalar(0.9);
      if (now - z.t > 120) fling.set(0, 0, 0); // finger stopped before lifting
      fling.clampLength(0, 14);
    }
    const doubleTap = isTap && lastTap.blob === b && now - lastTap.t < 350;
    lastTap = isTap ? { blob: doubleTap ? null : b, t: now } : { blob: null, t: 0 };
    b.endGrab(entry.grab, { tap: isTap, fling, doubleTap });
  } else if (isTap && state !== 'title') {
    floorThump(setRay(e));
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse' && !pointers.size) { world.pointerWorld = null; world.pointerFloor = null; }
});

// Tap the floor: a little shockwave that makes nearby blobs hop.
function floorThump(ray) {
  const p = ray.intersectPlane(floorPlane, new THREE.Vector3());
  if (!p) return;
  world.fx.ring(p, 0xffffff);
  sfx.thud(1.2, 0.35);
  for (const b of world.blobs) {
    const dx = b.c.x - p.x, dz = b.c.z - p.z, d = Math.hypot(dx, dz);
    if (d > 2.2) continue;
    const f = 1 - d / 2.2;
    b.jolt(new THREE.Vector3((dx / (d || 1)) * 2 * f, 4 * f, (dz / (d || 1)) * 2 * f));
    b.setExpr({ eyes: 'wide', mouth: 'o' }, 0.5);
  }
}

// ---------- tilt & shake (phones) ----------
const tilt = { x: 0, z: 0, base: null, enabled: false };
let lastShake = 0;
function enableMotion() {
  const ask = (C) => (C && typeof C.requestPermission === 'function' ? C.requestPermission().catch(() => 'denied') : Promise.resolve('granted'));
  Promise.all([ask(window.DeviceOrientationEvent), ask(window.DeviceMotionEvent)]).then(([o, m]) => {
    if (o === 'granted') window.addEventListener('deviceorientation', onOrient);
    if (m === 'granted') window.addEventListener('devicemotion', onMotion);
  });
}
function onOrient(e) {
  if (e.beta == null) return;
  const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  let fb = e.beta, lr = e.gamma;
  if (ang === 90) { fb = -e.gamma; lr = e.beta; } else if (ang === -90 || ang === 270) { fb = e.gamma; lr = -e.beta; }
  if (tilt.base === null) tilt.base = fb;
  tilt.base += (fb - tilt.base) * 0.004; // slowly re-centres on however you hold the phone
  tilt.x = clamp(lr / 35, -1, 1);
  tilt.z = clamp((fb - tilt.base) / 35, -1, 1);
  tilt.enabled = true;
}
function onMotion(e) {
  const a = e.acceleration;
  if (!a || a.x == null) return;
  const mag = Math.hypot(a.x, a.y, a.z);
  const now = performance.now();
  if (mag > 13 && now - lastShake > 350) {
    lastShake = now;
    shakeAll(Math.min(1.6, mag / 18));
  }
}
function shakeAll(s = 1) {
  for (const b of world.blobs) {
    b.jolt(new THREE.Vector3(rnd(-2, 2) * s, rnd(3, 6) * s, rnd(-1.5, 1.5) * s));
    b.selfWobble(0.5 * s);
    b.setExpr({ eyes: 'squint', mouth: 'o' }, 0.8);
  }
  for (const bx of world.boxes) bx.rattle(1.5);
  sfx.blub(0.7, 0.6);
  buzz(30);
}

// ---------- simulation ----------
function pairForces() {
  const bl = world.blobs;
  for (const b of bl) { b.extA.set(0, 0, 0); b.near.length = 0; }
  for (let i = 0; i < bl.length; i++) {
    const a = bl[i];
    for (let j = i + 1; j < bl.length; j++) {
      const b = bl[j];
      const dx = b.c.x - a.c.x, dy = b.c.y - a.c.y, dz = b.c.z - a.c.z;
      const d = Math.hypot(dx, dy, dz) || 0.001;
      const rs = a.Rs + b.Rs;
      if (d < rs * 1.25) { a.near.push(b); b.near.push(a); }
      const o = rs * 0.9 - d;
      if (o > 0) {
        const nx = dx / d, ny = dy / d, nz = dz / d;
        const rv = (b.v.x - a.v.x) * nx + (b.v.y - a.v.y) * ny + (b.v.z - a.v.z) * nz;
        const f = 240 * o - (rv < 0 ? 8 * rv : 0);
        const ma = a.R ** 3, mb = b.R ** 3, wa = mb / (ma + mb), wb = ma / (ma + mb);
        a.extA.x -= nx * f * wa * 2; a.extA.y -= ny * f * wa * 2; a.extA.z -= nz * f * wa * 2;
        b.extA.x += nx * f * wb * 2; b.extA.y += ny * f * wb * 2; b.extA.z += nz * f * wb * 2;
      }
    }
  }
  for (const b of bl) {
    for (const ob of world.obstacles) {
      if (b.c.y > ob.h + b.Rs * 0.6) continue;
      const dx = b.c.x - ob.x, dz = b.c.z - ob.z, d = Math.hypot(dx, dz) || 0.001;
      const o = ob.r + b.Rs * 0.8 - d;
      if (o > 0) { b.extA.x += (dx / d) * 260 * o; b.extA.z += (dz / d) * 260 * o; }
    }
  }
}

function checkMerges() {
  const bl = world.blobs;
  for (let i = 0; i < bl.length; i++) for (let j = i + 1; j < bl.length; j++) {
    const a = bl[i], b = bl[j];
    if (a.type.id !== 'twins' || b.type.id !== 'twins') continue;
    if (a.mergeCooldown > 0 || b.mergeCooldown > 0 || a.grabs.length || b.grabs.length || a.leaving || b.leaving) continue;
    if (a.c.distanceTo(b.c) < (a.Rs + b.Rs) * 0.95) { mergeBlobs(a, b); return; }
  }
}

let acc = 0, t = 0, last = performance.now(), slowFrames = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  t += dt;

  // gravity follows phone tilt
  world.gravity.x += (tilt.x * 7 - world.gravity.x) * Math.min(1, dt * 8);
  world.gravity.z += (tilt.z * 7 - world.gravity.z) * Math.min(1, dt * 8);

  world.obstacles.length = 0;
  for (const bx of world.boxes) if (bx.solid) world.obstacles.push(bx.obstacle);

  for (const b of world.blobs) b.preFrame(dt, t);
  acc += dt;
  let steps = 0;
  while (acc >= SUB && steps < 6) {
    pairForces();
    for (const b of world.blobs) b.step(SUB, t);
    acc -= SUB;
    steps++;
  }
  if (steps === 6) acc = 0;
  for (const b of world.blobs) b.postFrame(dt, t, camera);
  checkMerges();
  for (const b of [...world.blobs]) if (!b.isStable()) { console.warn('unstable blob reset', b.type.id); removeBlob(b, true); }

  for (let i = world.boxes.length - 1; i >= 0; i--) {
    const bx = world.boxes[i];
    bx.update(dt);
    if (bx.done) { bx.dispose(); world.boxes.splice(i, 1); }
  }
  world.fx.update(dt);
  for (const c of decor.clouds) c.position.y = c.userData.baseY + Math.sin(t * 0.8 + c.userData.phase) * 0.06;
  if (hintTimer > 0) { hintTimer -= dt; if (hintTimer <= 0) hint(''); }

  renderer.render(scene, camera);

  // keep it smooth on slower phones
  if (dt > 0.03) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
  if (slowFrames > 40 && pixelRatio > 1) {
    pixelRatio = Math.max(1, pixelRatio - 0.5);
    renderer.setPixelRatio(pixelRatio);
    frame();
    slowFrames = 0;
  }
}
requestAnimationFrame(loop);

// ---------- hooks for tests & tinkering in the console ----------
let forcedType = null;
window.__squishy = {
  world, TYPES,
  get state() { return state; },
  start: () => state === 'title' && (ui.title.click(), true),
  forceNext(id) { forcedType = id; },
  spawn(id, x = 0, z = 0) {
    const b = new Blob(TYPE_BY_ID[id], world, { pos: new THREE.Vector3(x, 1.5, z) });
    b.spawnT = 1;
    world.blobs.push(b);
    state = 'play';
    return b;
  },
  clear() { for (const b of [...world.blobs]) removeBlob(b, false); },
  shake: shakeAll,
  project(v) {
    const p = v.clone().project(camera);
    return { x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight };
  },
};
