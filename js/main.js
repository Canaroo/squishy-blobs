import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Blob } from './blob.js';
import { FX } from './fx.js';
import { GiftBox, BOX_STYLES, FOIL_STYLE } from './box.js';
import { Bubble } from './bubble.js';
import { cardWait, cardReady, isTrio, makeCard, playPets, loadCards, saveCards, clearCards } from './cards.js';
import { drawCard, shareCard, CARD_W, CARD_H } from './cardart.js';
import { Ranch, Bed, grassTexture } from './ranch.js';
import { House } from './house.js';
import { Wheel } from './wheel.js';
import { pickLine, stageOf, STAGES, vocabulary } from './speech.js';
import { TOYS, Stick, Balls, Freezer } from './toys.js';
import { Egg } from './egg.js';
import { Sky, phaseName } from './sky.js';
import { TYPES, TYPE_BY_ID } from './types.js';
import { PROFILES } from './profiles.js';
import { clock } from './clock.js';
import { loadSave, writeSave, clearSave } from './save.js';
import {
  MIN, FOODS, SLEEP, newCare, update, status, feed, tuck, schedule, dayStart, minutesOfDay,
  formatClock, formatMinutes, formatDuration, nudgeMood, dayKey, HOUR,
} from './care.js';
import { sfx, unlockAudio, setMuted, isMuted, buzz } from './audio.js';
import {
  newGrowth, grow, tune, shouldGrow, notePlay, learnTraits, fullyGrown, QUIRKS, TRAITS, SIZE_STEP, TRAITS_FROM_DAY,
} from './growth.js';
import {
  compatibility, newFriendship, addPoints, hearts, describe, makeBestie, MAX_HEARTS, POINTS_PER_HEART,
} from './friends.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const MAX_BLOBS = 3; // never more than three blobs on screen
const SUB = 1 / 120;

// ---------- renderer & scene ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#ffe0ef');
scene.fog = new THREE.Fog(scene.background.clone(), 24, 48);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.7;

const hemi = new THREE.HemisphereLight(0xffffff, 0xffc6e4, 0.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e6, 1.5);
sun.position.set(3, 7, 5);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

// Grass pasture floor.
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120),
  new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// ---------- world shared with blobs & boxes ----------
const world = {
  scene, camera,
  blobs: [], eggs: [], boxes: [], obstacles: [],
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
  const pitch = THREE.MathUtils.degToRad(aspect < 0.8 ? 36 : 34);
  const wantHalfW = 1.85;
  const dist = clamp(Math.max(wantHalfW / (tanH * aspect), 2.2 / tanH), 5, 14);
  const target = new THREE.Vector3(0, 0.3, 0.45);
  camera.position.set(0, target.y + Math.sin(pitch) * dist, target.z + Math.cos(pitch) * dist);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const near = floorAt(0.94, -0.5), far = floorAt(0.94, 0.42);
  world.zNear = near.z; world.zFar = far.z;
  world.hwNear = near.x; world.hwFar = far.x;
  world.zMax = near.z; world.zMin = far.z;
  placeDecor();
  ranch?.layout(world);
  house?.layout(world);
  placeWheel();
  placeBeds?.();
}

// ---------- Kenney CC0 decor: clouds, grass tufts, coins ----------
const decor = { clouds: [], grass: [] };
let ranch = null;
let house = null; // the blobs' house: beds, couch and TV
let wheel = null; // the hamster wheel on the farm
const beds = new Map(); // pet id -> Bed
let bedsClose = false; // best friends (3+ hearts) sleep side by side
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
    const x = -world.hwFar * 3 + (i / (n - 1)) * world.hwFar * 6;
    c.position.set(x + rnd(-0.6, 0.6), rnd(3.2, 4.6), world.zFar - rnd(7, 10));
    c.userData.baseY = c.position.y;
    c.userData.phase = rnd(0, 6.28);
  });
  decor.grass.forEach((g, i) => {
    const side = i % 2 ? 1 : -1;
    const z = world.zFar + (i / decor.grass.length) * (world.zNear - world.zFar + 1);
    g.position.set(side * (world.halfW(z) + rnd(0.15, 0.3)), 0, z);
  });
}

window.addEventListener('resize', frame);
ranch = new Ranch(scene);
house = new House(scene);
wheel = new Wheel(ranch.group);
frame();
const sky = new Sky({ scene, hemi, sun, floor });
let forcedType = null;

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
const ui = {
  title: $('title'), hint: $('hint'), mute: $('mute'), clockPill: $('clockPill'),
  bar: $('bar'), barLine: $('barLine'), barName: $('barName'), barStrikes: $('barStrikes'), sheet: $('sheet'),
  actions: $('actions'), feedBtn: $('feedBtn'), sleepBtn: $('sleepBtn'), tray: $('tray'),
  dialog: $('dialog'), floats: $('floats'), debug: $('debug'), debugEgg: $('debugEgg'),
  toys: $('toys'), reset: $('reset'), tabs: $('barTabs'), hearts: $('barHearts'),
  shelf: $('shelf'), shelfBtn: $('shelfBtn'), cardBtn: $('cardBtn'), flash: $('flash'), homeBtn: $('homeBtn'), placeBtn: $('placeBtn'),
};
let state = 'title';
let hintTimer = 0;
function hint(text, secs = 0) {
  if (text) ui.hint.textContent = text; // keep old text while it fades out
  ui.hint.classList.toggle('show', !!text);
  hintTimer = secs;
}
// Short-lived messages reuse the hint pill.
function toast(text, secs = 3) { hint(text, secs); }

function showDialog({ title, lines = [], button = 'OK', onClose, cancel, onCancel }) {
  const d = ui.dialog;
  d.querySelector('h2').textContent = title;
  const ul = d.querySelector('ul');
  ul.innerHTML = '';
  for (const l of lines) {
    const li = document.createElement('li');
    li.textContent = l;
    ul.appendChild(li);
  }
  const btn = d.querySelector('button.ok');
  btn.textContent = button;
  btn.onclick = () => { d.classList.remove('show'); onClose?.(); };
  const no = d.querySelector('button.cancel');
  no.textContent = cancel || '';
  no.style.display = cancel ? '' : 'none';
  no.onclick = () => { d.classList.remove('show'); onCancel?.(); };
  d.classList.add('show');
}

// Emoji that floats up from a blob (hearts, Z's, thoughts).
function floatEmoji(pos, text, cls = '') {
  const p = project(pos);
  const el = document.createElement('div');
  el.className = 'float ' + cls;
  el.textContent = text;
  el.style.left = p.x + 'px';
  el.style.top = p.y + 'px';
  el.style.setProperty('--dx', (Math.random() * 40 - 20) + 'px');
  ui.floats.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}
function project(v) {
  const p = v.clone().project(camera);
  return { x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight };
}

ui.mute.addEventListener('click', () => {
  setMuted(!isMuted());
  ui.mute.textContent = isMuted() ? '🔇' : '🔊';
  save.settings.muted = isMuted();
  persist();
});

// Title: tap anywhere to start. Tapping the egg 5× opens the hidden test panel instead.
let eggTaps = 0, eggTimer = 0, started = false;
ui.debugEgg.addEventListener('click', (e) => {
  e.stopPropagation();
  clearTimeout(eggTimer);
  if (++eggTaps >= 5) { toggleDebug(true); go(); return; }
  eggTimer = setTimeout(go, 600); // a single tap on the egg still starts the game
});
ui.title.addEventListener('click', go);
function go() {
  if (started) return;
  started = true;
  start();
}
function showTitle() {
  started = false;
  eggTaps = 0;
  ui.title.classList.remove('hide');
}
// iOS only unlocks audio on a completed tap, so retry on every tap-release too.
document.addEventListener('touchend', unlockAudio, { passive: true });
document.addEventListener('click', unlockAudio);

// ---------- save & pets ----------
const save = loadSave();
if (save.settings.muted) { setMuted(true); ui.mute.textContent = '🔇'; }
function persist() { save.seenAt = clock.now(); writeSave(save); }
const pets = () => (state === 'play' ? play.pets : save.run.pets);
const blobsOf = (pet) => world.blobs.filter((b) => b.pet === pet);
const mainBlob = (pet) => blobsOf(pet)[0];
// Each pet gets its own copy of its species numbers, tuned by how much it has grown
// (and, for a Bestie, blended from its two friends).
const typeCache = new Map();
function typeOf(pet) {
  const base = TYPE_BY_ID[pet.typeId];
  const g = pet.growth;
  const key = g ? `${g.size},${g.bounce},${g.wobble}` : '';
  let t = typeCache.get(pet.id);
  if (t && t._key === key) return t;
  t = Object.create(base);
  if (pet.bestie) {
    const k = pet.bestie, trick = TYPE_BY_ID[k.trickFrom];
    t.color = k.color;
    t.color2 = k.color2;
    t.radius = base.radius * k.size;
    t.voice = base.voice * 1.25;
    t.species = `Bestie ${base.species}`;
    for (const f of ['onPoke', 'onLand', 'onGrab', 'onRelease']) if (trick[f]) t[f] = trick[f];
    if (k.trickFrom === 'puff') { t.force = trick.force; t.idle = trick.idle; }
  }
  if (g) Object.assign(t, tune(t, g));
  t._key = key;
  typeCache.set(pet.id, t);
  return t;
}
const profileCache = new Map();
function profileOf(pet) {
  const base = PROFILES[pet.typeId];
  if (!pet.bestie) return base;
  let p = profileCache.get(pet.id);
  if (!p) {
    const k = pet.bestie, trick = PROFILES[k.trickFrom];
    p = { ...base, sleep: k.sleep, likes: k.likes, special: `${base.special} And from its other friend: ${trick.special.charAt(0).toLowerCase()}${trick.special.slice(1)}` };
    profileCache.set(pet.id, p);
  }
  return p;
}
const sleepOf = (pet) => profileOf(pet).sleep;
let selectedPet = null;
const current = () => selectedPet && pets().includes(selectedPet) ? selectedPet : pets()[0] || null;

function start() {
  unlockAudio();
  enableMotion();
  ui.title.classList.add('hide');
  if (save.run.phase === 'raising' && pets().length) restore();
  else if (save.run.phase === 'eggs' && save.run.eggs) spawnEggs();
  else newRun();
}

function newRun() {
  const ids = [...TYPES].sort(() => Math.random() - 0.5).slice(0, 3).map((t) => t.id);
  if (forcedType && !ids.includes(forcedType)) ids[1] = forcedType;
  save.run = { phase: 'eggs', eggs: ids, pets: [] };
  save.gifts = save.gifts.filter((g) => g !== 'friend');
  persist();
  spawnEggs();
}

// ---------- eggs ----------
let chosenEgg = null;
function spawnEggs() {
  state = 'eggs';
  view = 'farm';
  applyView();
  chosenEgg = null;
  setGameUI(false);
  const z = (world.zMin + world.zMax) / 2 - 0.2;
  const s = Math.min(1.3, world.halfW(z) * 0.6);
  save.run.eggs.forEach((id, i) => world.eggs.push(new Egg(world, TYPE_BY_ID[id], [-s, 0, s][i], z, i * 0.3)));
  hint('Pick an egg and tap it open!');
}

function tapEgg(egg) {
  if (state === 'eggs') { chosenEgg = egg; state = 'hatching'; }
  if (egg !== chosenEgg) {
    egg.rattle(0.6);
    toast('You already picked an egg!', 1.5);
    return;
  }
  if (!egg.tap()) {
    hint(egg.taps === 1 ? 'Crack! 2 more taps…' : 'Almost… one more!');
    return;
  }
  hatch(egg);
}

function hatch(egg) {
  const type = egg.type;
  view = 'farm';
  applyView();
  const pet = newPet(type.id, type.name);
  save.run = { phase: 'raising', eggs: null, pets: [pet], friends: [], friendGiven: false, bestieGiven: false };
  persist();
  const p = egg.root.position.clone();
  const b = spawnPetBlob(pet, new THREE.Vector3(p.x, 0.5, p.z));
  b.v.set(0, 7.5, 0);
  b.spawnT = 0;
  b.setExpr({ eyes: 'happy', mouth: 'grin' }, 2.2);
  world.fx.confetti(new THREE.Vector3(p.x, 0.8, p.z));
  world.fx.coins(new THREE.Vector3(p.x, 0.6, p.z));
  sfx.sample('coin', 1, 0.6);
  sfx.fanfare();
  buzz(40);
  hint(`It's ${type.name}!`, 3);
  // the other two eggs vanish in a puff of smoke
  setTimeout(() => {
    for (const e of world.eggs) if (e !== egg) e.puff();
    sfx.whoosh();
  }, 900);
  state = 'raising';
  selectedPet = pet;
  setTimeout(() => { setGameUI(true); openSheet(true); }, 1300);
}

function newPet(typeId, name, extra = {}) {
  return { id: Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), typeId, name, pronoun: 'they', care: newCare(clock.now()), growth: newGrowth(), place: view, ...extra };
}

function spawnPetBlob(pet, pos) {
  const b = new Blob(typeOf(pet), world, { pos });
  b.pet = pet;
  world.blobs.push(b);
  ensureBeds();
  return b;
}

function restore() {
  state = 'raising';
  const list = pets();
  const now0 = clock.now();
  for (const pet of list) pet._st = status(pet.care, sleepOf(pet), now0);
  for (const pet of list) if (pet._st.asleep) pet.place = 'house'; // they went to bed while you were away
  view = list.some((p) => placeOf(p) === 'farm') ? 'farm' : 'house';
  applyView();
  spawnHere();
  selectedPet = list.find((p) => placeOf(p) === view) || list[0];
  setGameUI(true);
  // catch up on everything that happened while the app was closed
  const now = clock.now();
  const lines = [];
  let poofed = null;
  const awayMin = save.seenAt ? Math.min(600, Math.max(0, (now - save.seenAt) / MIN)) : 0;
  for (const pet of list) {
    const ev = careUpdate(pet, now);
    const missed = ev.filter((e) => e.type === 'missed').map((e) => e.cp.label.toLowerCase());
    const days = ev.filter((e) => e.type === 'newDay');
    if (days.length) lines.push(`🌅 It's day ${pet.care.day} with ${pet.name}.`);
    if (missed.length) lines.push(`😢 ${pet.name} missed ${listJoin(missed)}.`);
    for (const e of ev) if (e.type === 'heal') lines.push(`✨ A great day of care healed one of ${pet.name}'s strikes.`);
    if (!pet.care.sleep) notePlay(pet.growth, 'alone', awayMin * 0.5); // time on its own counts towards Independent
    for (const e of days) lines.push(...dayGrowth(pet, e, false));
    for (const e of ev) if (e.type === 'missed') { friendStrike(pet, false); save.run.struck = true; }
    if (ev.some((e) => e.type === 'poof')) poofed = pet;
  }
  persist();
  for (const pet of list) checkUnlocks(pet);
  checkFriendGift();
  if (isTrio(save.run) && save.run.trioSince == null) save.run.trioSince = now;
  for (const fr of activeFriends()) if (fr.bestie === 'bubble') setTimeout(() => releaseBubble(fr, false), 1500);
  if (poofed) poofPet(poofed, true);
  else if (lines.length) showDialog({ title: 'While you were away', lines, button: 'OK!' });
}
const listJoin = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));

// ---------- care loop ----------
function careUpdate(pet, now) {
  return update(pet.care, sleepOf(pet), now);
}

const warned = new Set();
let careClock = 0;
function careTick(dt, t) {
  if (state !== 'raising') return;
  careClock -= dt;
  const now = clock.now();
  const live = careClock <= 0;
  if (live) careClock = 0.25;
  for (const pet of [...pets()]) {
    if (live) {
      for (const e of careUpdate(pet, now)) onCareEvent(pet, e);
      if (!pets().includes(pet)) continue;
    }
    const st = status(pet.care, sleepOf(pet), now);
    pet._st = st;
    if (pet._refresh) refreshBlobs(pet);
    for (const b of blobsOf(pet)) {
      // awake and left to itself for a while: counts towards Independent
      if (!st.asleep && !b.grabs.length && performance.now() - (b.touchedAt || 0) > 30000) notePlay(pet.growth, 'alone', dt * clock.speed / 60);
      const woke = b.wokeUntil && performance.now() < b.wokeUntil;
      b.care.asleep = st.asleep && !woke;
      b.care.sleepy = (st.sleepy || st.napTime) && !st.asleep;
      b.care.hungry = st.hungry;
      b.care.sad = st.strikes >= 2;
      b.care.pale += ((st.strikes >= 2 ? 1 : st.strikes ? 0.3 : 0) - b.care.pale) * Math.min(1, dt * 2);
      moodBehaviour(pet, b, st, dt);
    }
    if (st.warn && st.urgent && !warned.has(st.urgent.key)) {
      warned.add(st.urgent.key);
      sfx.chime();
      const left = formatDuration(st.urgent.close - now);
      toast(st.urgent.kind === 'meal'
        ? `⚠️ ${pet.name} is hungry! ${st.urgent.label} ends in ${left}.`
        : `⚠️ ${pet.name} is sleepy! Tuck them in within ${left}.`, 5);
    }
  }
  if (live) {
    friendsTick(now);
    const ready = cardReady(save.run, now);
    if (ready && !document.body.classList.contains('cardReady')) {
      sfx.chime();
      toast('🃏 Your trio spent a whole day together! Tap Card! to save them on your shelf.', 6);
    }
    document.body.classList.toggle('cardReady', ready);
    renderBar(now);
    saveTimer -= 0.25;
    if (saveTimer <= 0) { saveTimer = 5; persist(); }
  }
}
let saveTimer = 5;

function moodBehaviour(pet, b, st, dt) {
  b.moodT = (b.moodT ?? Math.random() * 3) - dt;
  if (b.moodT > 0) return;
  const top = b.c.clone().setY(b.c.y + b.Rs * 1.1);
  if (b.care.asleep) {
    b.moodT = 2.2;
    if (pet.growth.quirks.includes('bubble') && Math.random() < 0.3) { floatEmoji(top, '🫧'); return; }
    const pal = friendsOf(pet).map((fr) => mainBlob(otherOf(fr, pet))).find((o) => o?.care.asleep && hearts(friendsOf(pet)[0]) >= 3);
    if (pal && Math.random() < 0.25) { floatEmoji(top, '💞'); return; }
    floatEmoji(top, '💤', 'zz');
    if (Math.random() < 0.4) sfx.snore(0.9 + Math.random() * 0.3);
  } else if (st.hungry) {
    b.moodT = 6 + Math.random() * 4;
    const fav = profileOf(pet).likes[0];
    if (!say(b, 'hungry')) floatEmoji(top, '💭' + FOODS[fav].emoji);
    b.setExpr({ eyes: 'wide', mouth: 'o' }, 0.9);
    if (b.grounded) b.v.y += 2;
    sfx.rumble();
  } else if (b.care.sleepy) {
    b.moodT = 7 + Math.random() * 4;
    if (!say(b, 'sleepy')) floatEmoji(top, '🥱');
    b.setExpr({ eyes: 'sleepy', mouth: 'o' }, 1.3);
    sfx.yawn(typeOf(pet).voice);
  } else {
    b.moodT = 3;
    if (Math.random() < 0.12 && !b.couch && !b.wheel) say(b, b.care.sad ? 'sad' : st.mood < 40 ? 'bored' : 'happy');
    else idleHabits(pet, b, top);
  }
}
// Awake and content: now and then show off a quirk or a trait.
function idleHabits(pet, b, top) {
  if (b.grabs.length || b.frozen || b.fetchT > 0 || !b.grounded) return;
  const g = pet.growth;
  if (g.quirks.length && Math.random() < 0.12) {
    const awake = g.quirks.filter((q) => q !== 'bubble');
    if (awake.length) { doQuirk(b, awake[Math.floor(Math.random() * awake.length)]); b.moodT = 6; return; }
  }
  if (Math.random() > 0.1) return;
  const tr = g.traits[Math.floor(Math.random() * g.traits.length)];
  if (tr === 'daredevil') { b.v.y += 6; b.selfWobble(0.4); floatEmoji(top, '🚀'); }
  else if (tr === 'foodie') floatEmoji(top, '💭🍰');
  else if (tr === 'independent') { b.v.x += rnd(-2.5, 2.5); b.v.z += rnd(-1.5, 1.5); b.v.y += 2; floatEmoji(top, '🧭'); }
  else if (tr === 'cuddly') { const o = world.blobs.find((x) => x !== b && x.pet && !x.care.asleep); if (o) { b.seek = { to: o, t: 1.8, k: 8 }; floatEmoji(top, '🤗'); } }
  else if (tr === 'ticklish') { b.setExpr({ eyes: 'squint', mouth: 'grin', blush: 1 }, 1); sfx.giggle(b.type.voice); }
  else if (tr === 'thrill') { b.v.y += 3; b.v.x += rnd(-2, 2); floatEmoji(top, '🎢'); }
}

function onCareEvent(pet, e) {
  const b = mainBlob(pet);
  switch (e.type) {
    case 'missed':
      save.run.struck = true;
      friendStrike(pet, true);
      sfx.aww();
      toast(`😢 ${pet.name} missed ${e.cp.kind === 'bed' ? 'bedtime' : e.cp.label.toLowerCase()}. (${e.strikes}/3)`, 5);
      if (e.strikes === 2) setTimeout(() => toast(`⚠️ One more miss and ${pet.name} will float away…`, 5), 5200);
      break;
    case 'autoSleep':
      b?.setExpr({ eyes: 'squint', mouth: 'frown' }, 1.5);
      break;
    case 'wake':
      if (!e.nap) {
        toast(e.grumpy ? `${pet.name} woke up grumpy. 😾` : `Good morning, ${pet.name}! ☀️`, 3);
        b?.setExpr(e.grumpy ? { eyes: 'squint', mouth: 'frown' } : { eyes: 'happy', mouth: 'grin' }, 2);
        setTimeout(() => say(mainBlob(pet), e.grumpy ? 'grumpyMorning' : 'morning', { force: true }), 900);
        for (const bb of blobsOf(pet)) hopOutOfBed(bb, e.grumpy ? 2 : 4);
      }
      break;
    case 'goodDay':
      setTimeout(() => checkUnlocks(pet), 4500);
      break;
    case 'heal':
      toast(`✨ A perfect day! One of ${pet.name}'s strikes healed.`, 5);
      sfx.chime();
      break;
    case 'newDay': {
      const lines = dayGrowth(pet, e, true);
      setTimeout(() => toast(`🌅 Day ${e.day} with ${pet.name}!${lines.length ? ' ' + lines[0] : ''}`, 5), 3200);
      if (lines[1]) setTimeout(() => toast(lines[1], 5), 8600);
      setTimeout(checkFriendGift, 6000);
      break;
    }
    case 'crankyNoNap':
      toast(`${pet.name} skipped their nap and is a bit cranky.`, 4);
      break;
    case 'poof':
      poofPet(pet, false);
      break;
  }
}

// Three strikes: a gentle goodbye, never "died".
function poofPet(pet, whileAway) {
  save.run.pets = pets().filter((p) => p !== pet);
  save.run.struck = true;
  if (!isTrio(save.run)) save.run.trioSince = null;
  persist();
  setTimeout(ensureBeds, 1400);
  const bl = blobsOf(pet);
  for (const b of bl) { b.setExpr({ eyes: 'happy', mouth: 'smile' }, 9); b.v.y += 4; }
  sfx.aww(0.8);
  setTimeout(() => {
    for (const b of blobsOf(pet)) { world.fx.smoke(b.c); removeBlob(b, false); }
    sfx.whoosh();
    const lines = [whileAway ? `While you were away, ${pet.name} missed too many meals and bedtimes.` : `${pet.name} needed more meals and sleep.`,
      `They floated off to find a new home. 💨`];
    if (!pets().length) {
      state = 'gone';
      setGameUI(false);
      save.run = { phase: 'eggs', eggs: null, pets: [] };
      persist();
      showDialog({ title: `${pet.name} floated away`, lines: [...lines, 'Three new eggs are waiting for you.'], button: 'Start over', onClose: newRun });
    } else {
      showDialog({ title: `${pet.name} floated away`, lines });
    }
  }, 1200);
}

// ---------- growing up ----------
const GROW_WORDS = {
  size: (p) => `${p.name} grew bigger! 📏`,
  bounce: (p) => `${p.name} got bouncier! 🏀`,
  wobble: (p) => `${p.name} got wobblier! 🌊`,
};
// A new morning: grow a step after a good day, and maybe learn a trait. Returns lines to show.
function dayGrowth(pet, e, live) {
  const lines = [];
  if (shouldGrow(e.met ?? 0, e.of ?? 0)) {
    const r = grow(pet.growth);
    if (r) {
      lines.push(r.stat === 'quirk' ? `${pet.name} learned a quirk: ${QUIRKS[r.quirk].emoji} ${QUIRKS[r.quirk].name}!` : GROW_WORDS[r.stat](pet));
      if (live) setTimeout(() => growMoment(pet, r), 3400);
      else refreshBlobs(pet);
    }
  }
  for (const id of learnTraits(pet.growth, e.day)) lines.push(`${pet.name} is now ${TRAITS[id].emoji} ${TRAITS[id].name}: ${TRAITS[id].blurb}`);
  persist();
  return lines;
}
function growMoment(pet, r) {
  if (!pets().includes(pet)) return;
  refreshBlobs(pet);
  for (const b of blobsOf(pet)) {
    world.fx.sparkles(b.c, new THREE.Color(b.type.color).getHex(), 24, 1.2);
    b.setExpr({ eyes: 'happy', mouth: 'grin', blush: 1 }, 2);
    if (!b.care.asleep) b.v.y += 4;
    if (r.stat === 'quirk') setTimeout(() => doQuirk(b, r.quirk), 900);
  }
  sfx.chime();
}
// Rebuild a pet's blob so it picks up its new size and bounce (waits if it is busy).
function refreshBlobs(pet) {
  const bl = blobsOf(pet);
  if (bl.length !== 1 || bl[0].grabs.length || bl[0].frozen) { pet._refresh = true; return; }
  pet._refresh = false;
  const old = bl[0], t = typeOf(pet);
  if (old.type === t) return;
  const nb = new Blob(t, world, { pos: old.c.clone().setY(Math.max(old.c.y, t.radius)) });
  nb.pet = pet;
  nb.v.copy(old.v);
  nb.spawnT = 0.5;
  Object.assign(nb.care, old.care);
  nb.wokeUntil = old.wokeUntil;
  const i = world.blobs.indexOf(old);
  removeBlob(old, false);
  world.blobs.splice(Math.max(0, i), 0, nb);
}

// Quirks: little habits played now and then.
function doQuirk(b, q) {
  const top = b.c.clone().setY(b.c.y + b.Rs * 1.1);
  const v = b.type.voice;
  switch (q) {
    case 'spin': b.v.y += 4; b.v.x += rnd(-1, 1); b.selfWobble(0.7); sfx.boing(1.3, 0.4); break;
    case 'blep': b.setExpr({ eyes: 'happy', mouth: 'tongue' }, 1.6); break;
    case 'giggle': for (let i = 0; i < 3; i++) setTimeout(() => { sfx.giggle(v * (1 + i * 0.08)); b.selfWobble(0.3); }, i * 280); b.setExpr({ eyes: 'squint', mouth: 'grin', blush: 1 }, 1.2); break;
    case 'dance': for (let i = 0; i < 4; i++) setTimeout(() => { if (b.grounded) { b.v.y += 2.2; b.v.x += i % 2 ? 1.4 : -1.4; } }, i * 330); b.setExpr({ eyes: 'happy', mouth: 'w' }, 1.6); break;
    case 'sneeze': b.setExpr({ eyes: 'squint', mouth: 'o' }, 0.7); setTimeout(() => { b.jolt(new THREE.Vector3(0, 2, -2.5)); world.fx.smoke(b.c.clone().add(new THREE.Vector3(0, 0, b.Rs)), 5); sfx.pfft(0.3); }, 700); break;
    case 'hiccup': for (let i = 0; i < 3; i++) setTimeout(() => { b.v.y += 1.6; sfx.pop(1.6, 0.3); }, i * 600); break;
    case 'bubble': floatEmoji(top, '🫧'); break;
    case 'peek': b.setExpr({ eyes: 'sleepy', mouth: 'small' }, 1); setTimeout(() => b.setExpr({ eyes: 'wide', mouth: 'grin' }, 1), 1000); break;
  }
  floatEmoji(top, QUIRKS[q].emoji);
}
const hasTrait = (pet, id) => !!pet?.growth?.traits.includes(id);

// ---------- the second blob: a shiny present on day 4 ----------
const runDay = () => Math.max(1, ...pets().map((p) => p.care.day));
function checkFriendGift() {
  if (state !== 'raising' || save.run.friendGiven || pets().length !== 1 || pets()[0].care.day < 4) return;
  save.run.friendGiven = true;
  save.gifts.unshift('friend');
  persist();
  maybeDropGift();
}
function hatchFriend(pos) {
  const have = pets().map((p) => p.typeId);
  const left = TYPES.filter((t) => !have.includes(t.id));
  const type = (forcedType && left.find((t) => t.id === forcedType)) || left[Math.floor(Math.random() * left.length)];
  const first = pets()[0];
  const pet = newPet(type.id, type.name);
  save.run.pets.push(pet);
  if (first) save.run.friends.push(newFriendship(first.id, pet.id));
  persist();
  const b = spawnPetBlob(pet, new THREE.Vector3(pos.x, 0.6, pos.z));
  b.v.set(0, 7, 0.5);
  b.spawnT = 0;
  b.setExpr({ eyes: 'happy', mouth: 'grin' }, 2.4);
  world.fx.coins(new THREE.Vector3(pos.x, 0.6, pos.z));
  sfx.sample('coin', 1, 0.6);
  selectedPet = pet;
  renderBar(clock.now());
  const c = first ? compatibility(info(first), info(pet)) : null;
  showDialog({
    title: `A new friend: ${pet.name}!`,
    lines: [
      `${pet.name} the ${type.species} came to live on the ranch. ${PROFILES[type.id].special}`,
      `${pet.name} has their own meals and bedtime (${SLEEP[sleepOf(pet)].label.toLowerCase()}). Tap a blob to see its card.`,
      first ? `Help ${first.name} and ${pet.name} become friends: hearts grow when they play, eat and sleep well together.${c.mult >= 1.1 ? ' They should get on great!' : c.mult <= 0.9 ? ' They might need some time.' : ''}` : '',
    ].filter(Boolean),
    button: 'Hello!',
    onClose: () => setTimeout(maybeDropGift, 800),
  });
}

// ---------- friendship hearts ----------
const petById = (id) => pets().find((p) => p.id === id);
const activeFriends = () => (state === 'play' ? play.friends : save.run.friends || []).filter((fr) => petById(fr.a) && petById(fr.b));
const friendsOf = (pet) => activeFriends().filter((fr) => fr.a === pet.id || fr.b === pet.id);
const otherOf = (fr, pet) => petById(fr.a === pet.id ? fr.b : fr.a);
const info = (pet) => ({ typeId: pet.typeId, sleep: sleepOf(pet), likes: profileOf(pet).likes, traits: pet.growth.traits });
const heartStr = (n) => '💗'.repeat(n) + '🤍'.repeat(MAX_HEARTS - n);

function friendPoints(fr, kind, opts = {}) {
  const A = petById(fr.a), B = petById(fr.b);
  if (!A || !B) return null;
  const mult = compatibility(info(A), info(B)).mult;
  const r = addPoints(fr, kind, { ...opts, mult, day: dayKey(dayStart(clock.now())) });
  if (r.after > r.before) heartUp(fr, r.after);
  if ((r.after >= 3) !== (r.before >= 3)) ensureBeds();
  return r;
}
function friendStrike(pet, live) {
  for (const fr of friendsOf(pet)) {
    const r = friendPoints(fr, 'strike');
    if (live && r && r.after < r.before) setTimeout(() => toast(`💔 ${pet.name}'s missed care cost a friendship heart.`, 4), 5600);
  }
}
function heartUp(fr, n) {
  const A = petById(fr.a), B = petById(fr.b);
  sfx.chime();
  buzz(25);
  for (const p of [A, B]) {
    const b = mainBlob(p);
    if (!b) continue;
    for (let i = 0; i < 3; i++) setTimeout(() => floatEmoji(b.c.clone().setY(b.c.y + b.Rs), '💗'), i * 220);
    if (!b.care.asleep && b.grounded) b.v.y += 3;
  }
  toast(n >= MAX_HEARTS ? `💗 ${A.name} and ${B.name} are best friends!` : `💗 ${A.name} and ${B.name}: ${n} heart${n > 1 ? 's' : ''}!`, 4);
  if (n >= MAX_HEARTS && !fr.bestie && !save.run.bestieGiven) {
    fr.bestie = 'bubble';
    persist();
    setTimeout(() => releaseBubble(fr, true), 1800);
  }
  renderBar(clock.now());
}

// Five hearts: a friendship moment, then a glowing bubble floats out.
let bubble = null;
function releaseBubble(fr, moment) {
  if (bubble || state !== 'raising') return;
  if (!mainBlob(petById(fr.a)) || !mainBlob(petById(fr.b))) {
    if (moment !== 'gathered') { gatherAll(view); setTimeout(() => releaseBubble(fr, 'gathered'), 1500); }
    return;
  }
  const a = mainBlob(petById(fr.a)), b = mainBlob(petById(fr.b));
  const mid = a.c.clone().add(b.c).multiplyScalar(0.5).setY(0.5);
  if (moment) {
    for (const [x, y] of [[a, b], [b, a]]) { x.seek = { to: y, t: 1.6, k: 10 }; x.setExpr({ eyes: 'happy', mouth: 'grin', blush: 1 }, 2.5); }
    setTimeout(() => { world.fx.confetti(mid.clone().setY(0.9)); sfx.fanfare(); }, 1200);
  }
  setTimeout(() => {
    if (bubble || state !== 'raising') return;
    const z = (world.zMin + world.zMax) / 2;
    bubble = new Bubble(world, mid, new THREE.Vector3(clamp(mid.x, -0.8, 0.8), 1.5, z + 0.4), a.type.color);
    bubble.friendship = fr;
    world.boxes.push(bubble);
    sfx.tinkle(1.2, 0.6);
    toast('✨ A glowing friendship bubble! Tap it 3 times.', 6);
  }, moment ? 2000 : 0);
}
function tapBubble(bb) {
  if (!bb.tap()) { hint(bb.taps === 1 ? 'It wobbles… 2 more taps!' : 'One more!', 2); return; }
  bubble = null;
  hatchBestie(bb.friendship, bb.root.position.clone());
}
function hatchBestie(fr, pos) {
  const A = petById(fr.a), B = petById(fr.b);
  if (!A || !B || pets().length >= MAX_BLOBS) return;
  // a split Splort squishes back together to make room
  while (world.blobs.length >= MAX_BLOBS) {
    const owner = pets().find((p) => blobsOf(p).length > 1);
    if (!owner) break;
    const [x, y] = blobsOf(owner);
    mergeBlobs(x, y);
  }
  const part = (p) => ({ typeId: p.typeId, name: p.name, color: TYPE_BY_ID[p.typeId].color, color2: TYPE_BY_ID[p.typeId].color2, sleep: sleepOf(p), likes: profileOf(p).likes });
  const k = makeBestie(part(A), part(B));
  const pet = newPet(k.typeId, k.name, { bestie: { ...k, parents: [A.id, B.id] } });
  save.run.pets.push(pet);
  fr.bestie = true;
  save.run.bestieGiven = true;
  save.run.trioSince = clock.now();
  persist();
  const b = spawnPetBlob(pet, pos.clone().setY(0.8));
  b.v.set(0, 5, 0.6);
  b.spawnT = 0;
  b.setExpr({ eyes: 'happy', mouth: 'grin', blush: 1 }, 2.5);
  world.fx.confetti(pos);
  sfx.fanfare();
  buzz(50);
  selectedPet = pet;
  renderBar(clock.now());
  const body = TYPE_BY_ID[k.typeId], trick = TYPE_BY_ID[k.trickFrom];
  const sleepParent = sleepOf(A) === k.sleep ? A : B;
  showDialog({
    title: `Meet ${pet.name}, the Bestie! 💞`,
    lines: [
      `Half ${A.name}, half ${B.name}: a little ${body.species.toLowerCase()} with the ${trick.species.toLowerCase()}'s poke trick.`,
      `Sleeps like ${sleepParent.name}: bed at ${formatMinutes(SLEEP[k.sleep].bed)}. Loves ${k.likes.map((f) => FOODS[f].emoji).join(' ')}.`,
      'Same care as the others: meals, bedtime and three strikes. Three blobs is a full ranch!',
    ],
    button: 'So cute!',
  });
}

// Points from living together, checked a few times a second.
let lastCareNow = 0;
function friendsTick(now) {
  const dMin = lastCareNow ? clamp((now - lastCareNow) / MIN, 0, 5) : 0;
  lastCareNow = now;
  for (const fr of activeFriends()) {
    const A = petById(fr.a), B = petById(fr.b);
    const sa = A._st, sb = B._st;
    if (!sa || !sb) continue;
    if (!sa.asleep && !sb.asleep) {
      fr._awake = (fr._awake || 0) + dMin;
      if (fr._awake >= 1) { const m = Math.floor(fr._awake); fr._awake -= m; friendPoints(fr, 'awake', { amount: m }); }
    }
    if (sa.asleep && sb.asleep && !sa.napping && !sb.napping) friendPoints(fr, 'snuggle', { key: 'snug:' + dayKey(dayStart(now - 12 * HOUR)) });
  }
}

// Blobs that touch: a gentle bump is a boop, a hard fling into a friend is not nice.
const touching = new Map();
function contactTick() {
  const now = performance.now();
  const bl = world.blobs;
  for (let i = 0; i < bl.length; i++) for (let j = i + 1; j < bl.length; j++) {
    const a = bl[i], b = bl[j];
    if (!a.pet || !b.pet || a.pet === b.pet) continue;
    const key = a.pet.id < b.pet.id ? a.pet.id + b.pet.id : b.pet.id + a.pet.id;
    const near = a.c.distanceTo(b.c) < (a.Rs + b.Rs) * 0.98;
    const was = touching.get(key);
    touching.set(key, near ? (was || now) : 0);
    if (!near || was) continue;
    const fr = friendsOf(a.pet).find((f) => f === friendsOf(b.pet).find((g) => g === f));
    if (!fr) continue;
    const rv = a.v.distanceTo(b.v);
    const flung = (a.flungAt && now - a.flungAt < 1500) || (b.flungAt && now - b.flungAt < 1500);
    if (flung && rv > 7) {
      friendPoints(fr, 'fling');
      for (const x of [a, b]) x.setExpr({ eyes: 'squint', mouth: 'frown' }, 1.5);
      floatEmoji(a.c.clone().add(b.c).multiplyScalar(0.5).setY(1.2), '💢');
      sfx.bleh(0.9);
    } else if (rv > 0.8 && now - (fr._boopAt || 0) > 2500 && !a.care.asleep && !b.care.asleep) {
      fr._boopAt = now;
      friendPoints(fr, 'boop');
      if (hearts(fr) >= 1 && Math.random() < 0.5 && say(a, 'friend', { vars: { friend: b.pet.name } })) setTimeout(() => say(b, 'friendReply', { force: true }), 1300);
      floatEmoji(a.c.clone().add(b.c).multiplyScalar(0.5).setY(Math.max(a.c.y, b.c.y) + 0.6), '💕');
      sfx.pop(1.5, 0.25);
      for (const x of [a, b]) x.setExpr({ eyes: 'happy', mouth: 'w', blush: 0.9 }, 1);
    }
  }
}

// Friends play on their own now and then: boops, squish-hugs and chases.
function playTick(dt) {
  for (const fr of activeFriends()) {
    const a = mainBlob(petById(fr.a)), b = mainBlob(petById(fr.b));
    if (!a || !b) continue;
    const busy = (x) => x.care.asleep || x.grabs.length || x.frozen || x.fetchT > 0 || x.seek?.t > 0 || x.leaving;
    fr._playT = (fr._playT ?? rnd(4, 8)) - dt;
    if (fr._playT > 0 || busy(a) || busy(b)) continue;
    const h = hearts(fr);
    fr._playT = rnd(8, 15) / (1 + h * 0.25);
    const [x, y] = Math.random() < 0.5 ? [a, b] : [b, a];
    const roll = Math.random() * (1 + h * 0.4);
    if (h >= 2 && roll > 1.2) { // squish-hug
      x.seek = { to: y, t: 2.2, k: 9 };
      y.seek = { to: x, t: 2.2, k: 9 };
      floatEmoji(x.c.clone().setY(x.c.y + x.Rs), '🤗');
    } else if (h >= 1 && roll > 0.7) { // chase!
      x.seek = { to: y, t: 3, k: 11 };
      y.seek = { to: x, t: 3, k: -9 };
      x.setExpr({ eyes: 'wide', mouth: 'grin' }, 2);
      y.setExpr({ eyes: 'wide', mouth: 'o' }, 2);
      sfx.giggle(x.type.voice);
    } else { // boop
      x.seek = { to: y, t: 1.8, k: 10 };
      x.setExpr({ eyes: 'happy', mouth: 'smile' }, 1.2);
    }
  }
}

// ---------- word bubbles: blobs say how they feel ----------
const sayings = []; // { b, el, t }
let lastSayAt = 0;
function say(b, mood, { force = false, vars = {} } = {}) {
  if (!b || !b.pet || !world.blobs.includes(b)) return false;
  const now = performance.now();
  if (!force && (now - (b.saidAt || 0) < 7000 || now - lastSayAt < 1800)) return false;
  const pet = b.pet;
  const fav = profileOf(pet).likes[0];
  const line = pickLine(mood, {
    day: pet.care?.day || 6,
    traits: pet.growth?.traits || [],
    vars: { name: pet.name, food: FOODS[fav]?.name.toLowerCase(), ...vars },
    last: pet._lastLine,
  });
  if (!line) return false;
  pet._lastLine = line;
  b.saidAt = now;
  lastSayAt = now;
  for (const s of sayings.filter((x) => x.b === b)) s.t = Math.min(s.t, 0.2);
  const el = document.createElement('div');
  el.className = 'say';
  el.textContent = line;
  el.style.setProperty('--c', b.type.color);
  ui.floats.appendChild(el);
  sayings.push({ b, el, t: 2.6 + line.length * 0.03 });
  sfx.squeak?.(1.4 + Math.random() * 0.4, 0.12);
  return true;
}
const _sayP = new THREE.Vector3();
function sayTick(dt) {
  for (let i = sayings.length - 1; i >= 0; i--) {
    const s = sayings[i];
    s.t -= dt;
    if (s.t <= 0 || !world.blobs.includes(s.b)) { s.el.remove(); sayings.splice(i, 1); continue; }
    const p = project(_sayP.copy(s.b.c).setY(s.b.c.y + s.b.Rs * 1.15));
    s.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    s.el.classList.toggle('out', s.t < 0.25);
  }
}
function clearSayings() { for (const s of sayings) s.el.remove(); sayings.length = 0; }

// ---------- places: the farm and the blobs' house ----------
// Each blob is in one place. You see one place at a time; blobs walk between them on their own
// (bedtime and boredom send them indoors, energy sends them out to the wheel), or you carry them.
let view = 'farm';
let stayPut = sessionStorage.getItem('squishy.stayPut') === '1'; // tests: no wandering off on their own (bedtime still sends them in)
const placeOf = (pet) => pet.place || 'farm';
const doorOf = (where) => (where === 'house' ? house.doorSpot : ranch.gate);
const busyBlob = (b) => !b || b.grabs.length || b.frozen || b.fetchT > 0 || b.photoGoal || b.trip || b.wheel || b.leaving;

function applyView() {
  const inside = view === 'house';
  ranch.group.visible = !inside;
  house.group.visible = inside;
  for (const c of [...decor.clouds, ...decor.grass]) c.visible = !inside;
  sky.fireflies.visible = !inside;
  document.body.classList.toggle('inside', inside);
  ui.placeBtn.textContent = inside ? '🌾' : '🏡';
  ui.placeBtn.setAttribute('aria-label', inside ? 'Go out to the farm' : 'Go into the house');
}

// Look at the other place: the blobs there come into view.
function setView(v) {
  if (view === v || state !== 'raising') return;
  view = v;
  for (const b of [...world.blobs]) { if (wheel.runner === b) wheel.runner = null; removeBlob(b, false); }
  clearSayings();
  if (stick) { stick.dispose(); stick = null; }
  balls.clear();
  for (const bx of [...world.boxes]) if (bx === giftBox) { bx.dispose(); world.boxes.splice(world.boxes.indexOf(bx), 1); giftBox = null; }
  if (bubble) { world.boxes.splice(world.boxes.indexOf(bubble), 1); bubble.dispose(); bubble = null; }
  applyView();
  spawnHere();
  sfx.whoosh();
  setTimeout(maybeDropGift, 600);
  for (const fr of activeFriends()) if (fr.bestie === 'bubble') setTimeout(() => releaseBubble(fr, false), 1200);
  renderBar(clock.now());
}
// Spawn the blobs that live in the place you are looking at.
function spawnHere() {
  ensureBeds();
  const here = pets().filter((p) => placeOf(p) === view);
  here.forEach((pet, i) => {
    const bed = bedOf(pet);
    const asleep = pet._st?.asleep;
    const pos = asleep && bed && view === 'house' ? bed.pos.clone().setY(1.2) : new THREE.Vector3((i - (here.length - 1) / 2) * 1.3, 1.6, 0.1);
    const b = spawnPetBlob(pet, pos);
    b.spawnT = 1;
  });
}
ui.placeBtn.addEventListener('click', () => setView(view === 'farm' ? 'house' : 'farm'));

// A blob arrives through the door (or the farm gate) of the place you are looking at.
function arrive(pet) {
  const d = doorOf(view);
  const b = spawnPetBlob(pet, new THREE.Vector3(d.x, 0.7, d.z));
  b.spawnT = 0.3;
  b.v.set(rnd(-0.5, 0.5), 4, 2.2);
  if (!pet._st?.asleep) setTimeout(() => say(b, view === 'house' ? (pet._st?.sleepy ? 'sleepy' : 'goHome') : 'goOut', { force: true }), 600);
  sfx.pop(1.2, 0.35);
}
// Move a pet to the other place. With a blob on screen it walks to the door first.
function moveTo(pet, where, { walk = true } = {}) {
  if (placeOf(pet) === where) return;
  const b = mainBlob(pet);
  if (b && walk && placeOf(pet) === view) {
    if (blobsOf(pet).length > 1 || b.trip) return;
    if (wheel.runner === b) stopWheel(b, true);
    b.trip = { to: doorOf(view), t: 12, then: () => leave(b, where) };
    b.lookAt = null;
    b.couch = null;
    return;
  }
  for (const x of blobsOf(pet)) removeBlob(x, false);
  pet.place = where;
  persist();
  if (where === view) arrive(pet);
}
function leave(b, where) {
  const pet = b.pet;
  if (!pet || !pets().includes(pet)) return;
  world.fx.sparkles(b.c, new THREE.Color(b.type.color).getHex(), 12, 0.7);
  sfx.pop(0.9, 0.35);
  for (const x of blobsOf(pet)) removeBlob(x, false);
  pet.place = where;
  persist();
  if (where === view) arrive(pet);
  else toast(`${pet.name} went ${where === 'house' ? 'into the house 🏡' : 'out to the farm 🌾'}`, 2.5);
  renderBar(clock.now());
}
// Bring everyone into one place (for the photo, or the friendship bubble).
function gatherAll(where) {
  if (view !== where) setView(where);
  for (const pet of pets()) if (placeOf(pet) !== where) moveTo(pet, where, { walk: false });
}

// Who decides what to do next: run on the wheel, watch TV, go in or out, go to bed.
function placesTick(dt) {
  if (state !== 'raising') return;
  for (const pet of pets()) {
    const st = pet._st;
    if (!st) continue;
    pet._decideT = (pet._decideT ?? rnd(6, 14)) - dt;
    const here = placeOf(pet) === view;
    const b = here ? mainBlob(pet) : null;
    const asleep = st.asleep || (b && b.care.asleep);
    // asleep (or tucked in) out on the farm: off to bed in the house
    if (asleep && placeOf(pet) === 'farm') {
      if (b) { if (!busyBlob(b)) moveTo(pet, 'house'); else if (b.wheel) stopWheel(b, false); }
      else if (pet._decideT <= 0) { pet._decideT = rnd(4, 8); moveTo(pet, 'house'); }
      continue;
    }
    // sleepy out on the farm: head indoors soon
    const sleepy = (st.sleepy || st.bed) && !asleep;
    if (sleepy && placeOf(pet) === 'farm' && !pet._bedWalk) { pet._bedWalk = true; pet._decideT = Math.min(pet._decideT, rnd(2, 5)); }
    if (!sleepy) pet._bedWalk = false;
    if (pet._decideT > 0) continue;
    pet._decideT = rnd(14, 26);
    if (asleep || (here && !b)) continue;
    if (b && (busyBlob(b) || b.couch || b.seek?.t > 0)) continue;
    const bored = !b || performance.now() - (b.touchedAt || 0) > 45000;
    const r = Math.random();
    if (placeOf(pet) === 'farm') {
      if (sleepy) { if (b) say(b, 'sleepy', { force: true }); moveTo(pet, 'house'); continue; }
      if (st.hungry || stayPut) continue;
      if (b && !wheel.runner && st.mood > 55 && r < 0.4) { startWheel(b); continue; }
      if (bored && r > 0.78) { if (b) say(b, 'bored', { force: true }); moveTo(pet, 'house'); }
    } else {
      if (sleepy || stayPut) continue; // waits for bed indoors
      if (b && bored && !st.hungry && r < 0.35 && !world.blobs.some((o) => o.couch === house.couchSpots[0]) ) { watchTv(b); continue; }
      if (r > 0.45 || !b) moveTo(pet, 'farm');
    }
  }
}

// ---------- the hamster wheel ----------
function startWheel(b) {
  if (view !== 'farm' || wheel.runner || !b.pet || b.care.asleep) return false;
  wheel.runner = b;
  b.wheel = { t: rnd(7, 12), hop: 0, said: false };
  b.wheelDir = Math.random() < 0.5 ? 1 : -1;
  b.seek = null;
  b.couch = null;
  b.setExpr({ eyes: 'happy', mouth: 'grin' }, 1.5);
  setTimeout(() => say(b, 'wheel', { force: true }), 900);
  return true;
}
function stopWheel(b, early) {
  if (wheel.runner === b) wheel.runner = null;
  if (!b.wheel) return;
  b.wheel = null;
  if (!world.blobs.includes(b)) return;
  b.v.set(rnd(-1, 1), 4.5, 3.2); // hop out towards the front
  if (!early && b.pet) {
    nudgeMood(b.pet.care, 6);
    b.setExpr({ eyes: 'happy', mouth: 'o', blush: 0.6 }, 2);
    setTimeout(() => say(b, 'wheelDone', { force: true }), 500);
  }
}
function wheelTick(dt) {
  const b = wheel.runner;
  if (b && (!world.blobs.includes(b) || !b.wheel || b.grabs.length || b.frozen)) {
    if (b.grabs.length && b.wheel) { b.wheel = null; }
    wheel.runner = null;
  } else if (b) {
    const w = b.wheel;
    const inside = Math.hypot(b.c.x - wheel.pos.x, b.c.z - wheel.pos.z) < 0.35;
    if (inside) {
      w.t -= dt;
      w.hop -= dt;
      if (w.hop <= 0 && b.grounded) {
        w.hop = 0.2;
        b.v.y += 1.7;
        b.v.x += b.wheelDir * 0.6;
        b.selfWobble(0.12);
        if (Math.random() < 0.3) sfx.squeak(1.6 + Math.random() * 0.3, 0.08);
      }
      if (Math.random() < dt * 0.6) b.setExpr({ eyes: Math.random() < 0.5 ? 'squint' : 'happy', mouth: 'grin' }, 1);
      if (w.t <= 0) stopWheel(b, false);
    }
  }
  wheel.update(dt);
}
function placeWheel() {
  if (!wheel) return;
  const z = world.zFar + (world.zNear - world.zFar) * 0.27; // back right, clear of the buttons up top
  wheel.place(world.halfW(z) - 1.2, z);
}

// ---------- TV time ----------
function watchTv(b) {
  const spot = house.couchSpots.find((s) => !world.blobs.some((o) => o.couch === s));
  if (!spot || view !== 'house') return false;
  b.couch = spot;
  b.tvT = rnd(18, 35);
  b.seek = null;
  return true;
}
function tvTick(dt) {
  let on = false;
  for (const b of world.blobs) {
    if (!b.couch) continue;
    if (b.grabs.length || b.care.asleep || view !== 'house') { b.couch = null; b.lookAt = null; continue; }
    const there = Math.hypot(b.c.x - b.couch.x, b.c.z - b.couch.z) < 0.4;
    if (there) {
      on = true;
      b.lookAt = b.lookAt || house.tv.getWorldPosition(new THREE.Vector3()).setY(0.95);
      b.tvT -= dt;
      if (!b.tvSaid) { b.tvSaid = true; setTimeout(() => say(b, 'tv'), 1500); }
      if (Math.random() < dt * 0.15) b.setExpr({ eyes: Math.random() < 0.3 ? 'wide' : 'happy', mouth: Math.random() < 0.5 ? 'o' : 'smile' }, 1.5);
      if (b.tvT <= 0) { b.couch = null; b.lookAt = null; b.tvSaid = false; b.v.y += 3; b.v.z += 2; if (b.pet) nudgeMood(b.pet.care, 3); }
    }
  }
  tvTick.on = on;
}

// ---------- the blob card (bottom bar + sheet) ----------
function setGameUI(on) {
  document.body.classList.toggle('raising', on);
  if (on) { renderToys(); maybeDropGift(); }
  if (!on) { openSheet(false); ui.tray.classList.remove('show'); }
}
function openSheet(open) {
  ui.bar.classList.toggle('open', open);
  document.body.classList.toggle('sheetOpen', open);
  if (open) renderSheet();
}
ui.bar.addEventListener('click', (e) => {
  if (e.target.closest('button, input, select')) return;
  openSheet(!ui.bar.classList.contains('open'));
});

const moodEmoji = (m) => (m > 75 ? '😄' : m > 50 ? '🙂' : m > 25 ? '😐' : '😢');
const strikeDots = (n) => '●'.repeat(n) + '○'.repeat(3 - n);

function renderBar(now) {
  const pet = current();
  if (!pet) return;
  const st = pet._st || status(pet.care, sleepOf(pet), now);
  const P = SLEEP[sleepOf(pet)];
  let line;
  if (st.napping) line = `😴 Napping · up at ${formatClock(pet.care.sleep.until)}`;
  else if (st.asleep) line = `💤 Sleeping · wakes ${formatClock(pet.care.sleep.until)}`;
  else if (st.hungry) line = `🍓 ${st.meal.label} time! · ${formatDuration(st.meal.close - now)} left`;
  else if (st.bed) line = `🌙 Bedtime! · tuck in within ${formatDuration(st.bed.close - now)}`;
  else if (st.sleepy) line = `🌙 Sleepy · tuck ${pet.pronoun === 'it' ? 'it' : 'them'} in`;
  else if (st.napTime) line = '😴 Nap time (optional)';
  else if (st.nextMeal && (!st.nextBed || st.nextMeal.open < st.nextBed.open)) line = `Next: 🍓 ${st.nextMeal.label} at ${formatClock(st.nextMeal.open)}`;
  else line = `Next: 🌙 bed at ${formatMinutes(P.bed)}`;
  ui.barName.textContent = pet.name + (state === 'raising' && placeOf(pet) !== view ? (placeOf(pet) === 'house' ? ' · 🏡 inside' : ' · 🌾 outside') : '');
  ui.barLine.textContent = line;
  renderTabs(pet);
  ui.barStrikes.textContent = strikeDots(st.strikes);
  ui.barStrikes.classList.toggle('danger', st.strikes >= 2);
  ui.bar.classList.toggle('warn', st.warn);
  ui.bar.style.setProperty('--accent', typeOf(pet).color);
  ui.feedBtn.classList.toggle('glow', st.hungry);
  ui.sleepBtn.classList.toggle('glow', (st.sleepy || st.napTime) && !st.asleep);
  const ph = phaseName(minutesOfDay(now) / 60);
  ui.clockPill.textContent = `${ph.icon} ${formatClock(now)} · Day ${runDay()}${clock.speed > 1 ? ` · ×${clock.speed}` : ''}`;
  if (ui.bar.classList.contains('open')) renderSheet();
  if (ui.debug.classList.contains('show')) ui.debug.querySelector('.time').textContent = new Date(now).toLocaleString();
}

// With two or three blobs the card shows a chip for each, and the friendship hearts.
function renderTabs(pet) {
  const list = pets();
  const multi = list.length > 1;
  document.body.classList.toggle('multi', multi);
  const fr = activeFriends()[0];
  ui.hearts.textContent = fr ? heartStr(hearts(fr)) : '';
  const html = multi ? list.map((p) => `<button class="tab${p === pet ? ' on' : ''}" data-pet="${p.id}" style="--c:${typeOf(p).color}">`
    + `<i></i>${escapeHtml(p.name)}<u>${placeOf(p) === 'house' ? '🏡' : '🌾'}</u>${p._st?.hungry || p._st?.bed ? '<b>!</b>' : ''}</button>`).join('') : '';
  if (ui.tabs.dataset.html !== html) { ui.tabs.innerHTML = html; ui.tabs.dataset.html = html; }
}
ui.tabs.addEventListener('click', (e) => {
  const id = e.target.closest('[data-pet]')?.dataset.pet;
  const pet = id && petById(id);
  if (!pet) return;
  e.stopPropagation();
  selectPet(pet);
});
function selectPet(pet) {
  if (state === 'raising' && placeOf(pet) !== view) setView(placeOf(pet)); // go and see them
  if (selectedPet === pet) return;
  selectedPet = pet;
  if (ui.tray.classList.contains('show')) fillTray(pet);
  renderBar(clock.now());
  if (ui.bar.classList.contains('open')) renderSheet();
}

function renderSheet() {
  const pet = current();
  if (!pet) return;
  const T = typeOf(pet), P = profileOf(pet), S = SLEEP[P.sleep];
  const st = pet._st || status(pet.care, P.sleep, clock.now());
  const foods = (ids) => ids.map((id) => `${FOODS[id].emoji} ${FOODS[id].name.toLowerCase()}`).join(', ');
  const nap = S.nap ? ` · naps ${formatMinutes(S.nap[0])}` : '';
  const html = `
    <div class="species">${T.species}</div>
    <div class="nameRow"><span class="name">${escapeHtml(pet.name)}</span>
      <button class="mini" data-act="rename" aria-label="Rename">✏️</button>
      <button class="mini pron" data-act="pronoun">${pet.pronoun}</button>
      <span class="day">Day ${st.day}</span></div>
    <dl>
      <dt>⭐ Special</dt><dd>${P.special}</dd>
      <dt>🎈 Does</dt><dd>${P.does}</dd>
      <dt>💖 Likes</dt><dd>${foods(P.likes)}, ${P.likesAlso}</dd>
      <dt>😖 Dislikes</dt><dd>${foods(P.dislikes)}, ${P.dislikesAlso}</dd>
      <dt>🌙 Sleep</dt><dd>${S.label} · bed ${formatMinutes(S.bed)}, up ${formatMinutes(S.wake)}${nap}</dd>
    </dl>
    <div class="stats"><span>Mood ${moodEmoji(st.mood)}</span><span class="${st.strikes >= 2 ? 'danger' : ''}">Strikes ${strikeDots(st.strikes)}</span></div>
    ${st.strikes >= 2 ? `<div class="alert">⚠️ One more miss and ${escapeHtml(pet.name)} will float away.</div>` : ''}
    ${growthHtml(pet, st)}
    ${friendsHtml(pet)}`;
  if (ui.sheet.dataset.html !== html) { ui.sheet.innerHTML = html; ui.sheet.dataset.html = html; }
}
function growthHtml(pet, st) {
  const g = pet.growth;
  const bits = [];
  if (g.size) bits.push(`📏 +${Math.round(g.size * SIZE_STEP * 100)}% size`);
  if (g.bounce) bits.push(`🏀 bounce +${g.bounce}`);
  if (g.wobble) bits.push(`🌊 wobble +${g.wobble}`);
  const grown = fullyGrown(g) ? 'All grown up! 🎓' : bits.length ? bits.join(' · ') : 'Grows a little each morning after a good day.';
  const quirks = g.quirks.length ? g.quirks.map((q) => `${QUIRKS[q].emoji} ${QUIRKS[q].name}`).join(', ') : 'None yet';
  const traits = st.day < TRAITS_FROM_DAY ? 'Shows from day 2, from how you play.'
    : g.traits.length ? g.traits.map((t) => `<b>${TRAITS[t].emoji} ${TRAITS[t].name}</b> ${TRAITS[t].blurb}`).join('<br>') : 'Still working it out… keep playing!';
  const family = pet.bestie ? `<dt>👪 Bestie of</dt><dd>${pet.bestie.parents.map((id) => escapeHtml(petById(id)?.name || 'an old friend')).join(' & ')}</dd>` : '';
  const talk = STAGES.find((x) => x.id === stageOf(st.day));
  const nextTalk = STAGES.find((x) => x.from > st.day);
  const talks = `${talk.name} · ${vocabulary({ day: st.day, traits: g.traits })} things to say${nextTalk ? ` · ${nextTalk.name.toLowerCase()} from day ${nextTalk.from}` : ''}`;
  return `<h3>🌱 Growing up</h3><dl>${family}<dt>📈 Growth</dt><dd>${grown}</dd><dt>💬 Talks</dt><dd>${talks}</dd><dt>✨ Quirks</dt><dd>${quirks}</dd><dt>🎭 Traits</dt><dd>${traits}</dd></dl>`;
}
function friendsHtml(pet) {
  return friendsOf(pet).map((fr) => {
    const o = otherOf(fr, pet);
    const n = hearts(fr);
    const d = describe(info(pet), info(o), [pet.name, o.name]);
    const pts = Math.floor(fr.points) % POINTS_PER_HEART;
    const li = (a) => a.map((x) => `<li>${escapeHtml(x)}</li>`).join('');
    return `<div class="friend"><h3>💞 Friends with ${escapeHtml(o.name)}</h3>
      <div class="hearts">${heartStr(n)} <small>${n >= MAX_HEARTS ? 'Best friends!' : `${pts}/${POINTS_PER_HEART} to the next heart`} · match ×${d.mult.toFixed(2)}</small></div>
      <div class="cols"><div><b>😊 They like</b><ul>${li(d.likes)}</ul></div><div><b>😣 Bugs them</b><ul>${li(d.bugs)}</ul></div></div>
      <b>💡 Tips</b><ul>${li(d.tips)}</ul></div>`;
  }).join('');
}
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

ui.sheet.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  const pet = current();
  if (!act || !pet) return;
  e.stopPropagation();
  if (act === 'rename') {
    const n = prompt(`New name for your ${typeOf(pet).species}:`, pet.name);
    if (n && n.trim()) pet.name = n.trim().slice(0, 16);
  } else if (act === 'pronoun') {
    const order = ['they', 'she', 'he', 'it'];
    pet.pronoun = order[(order.indexOf(pet.pronoun) + 1) % order.length];
  }
  persist();
  renderSheet();
  renderBar(clock.now());
});

// ---------- feeding ----------
ui.feedBtn.addEventListener('click', () => {
  const pet = current();
  if (!pet) return;
  if (ui.tray.classList.contains('show')) { ui.tray.classList.remove('show'); return; }
  if (placeOf(pet) !== view) setView(placeOf(pet));
  openSheet(false);
  fillTray(pet);
  ui.tray.classList.add('show');
  document.body.classList.add('trayOpen');
});

function fillTray(pet) {
  const P = profileOf(pet);
  const others = Object.keys(FOODS).filter((f) => !P.likes.includes(f)).sort(() => Math.random() - 0.5);
  const pick = [P.likes[Math.floor(Math.random() * P.likes.length)], ...others.slice(0, 3)].sort(() => Math.random() - 0.5);
  ui.tray.innerHTML = '';
  for (const id of pick) {
    const btn = document.createElement('button');
    btn.className = 'food';
    btn.dataset.food = id;
    btn.innerHTML = `<span>${FOODS[id].emoji}</span><small>${FOODS[id].name}</small>`;
    ui.tray.appendChild(btn);
  }
  const hint2 = document.createElement('div');
  hint2.className = 'trayHint';
  hint2.textContent = 'Tap a treat, or drag it onto your blob';
  ui.tray.appendChild(hint2);
}

new MutationObserver(() => document.body.classList.toggle('trayOpen', ui.tray.classList.contains('show')))
  .observe(ui.tray, { attributes: true, attributeFilter: ['class'] });

// Tap a food to toss it in; or drag it onto a blob.
let foodDrag = null;
ui.tray.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('.food');
  if (!btn) return;
  e.preventDefault();
  const el = document.createElement('div');
  el.className = 'dragFood';
  el.textContent = FOODS[btn.dataset.food].emoji;
  el.style.left = e.clientX + 'px';
  el.style.top = e.clientY + 'px';
  document.body.appendChild(el);
  foodDrag = { id: btn.dataset.food, el, x0: e.clientX, y0: e.clientY, pid: e.pointerId };
  btn.setPointerCapture?.(e.pointerId);
});
ui.tray.addEventListener('pointermove', (e) => {
  if (!foodDrag || e.pointerId !== foodDrag.pid) return;
  foodDrag.el.style.left = e.clientX + 'px';
  foodDrag.el.style.top = e.clientY + 'px';
});
function endFoodDrag(e) {
  if (!foodDrag || e.pointerId !== foodDrag.pid) return;
  const fd = foodDrag;
  foodDrag = null;
  const moved = Math.hypot(e.clientX - fd.x0, e.clientY - fd.y0) > 12;
  let target = null;
  if (moved) {
    const hit = pickBlob(setRay(e));
    target = hit?.blob;
    if (!target) { fd.el.classList.add('drop'); setTimeout(() => fd.el.remove(), 300); return; }
  } else {
    target = mainBlob(current());
    if (!target) { fd.el.remove(); return; }
    const p = project(target.c.clone().setY(target.c.y + target.Rs * 0.2));
    fd.el.classList.add('toss');
    fd.el.style.left = p.x + 'px';
    fd.el.style.top = p.y + 'px';
  }
  setTimeout(() => { fd.el.remove(); feedBlob(target, fd.id); }, moved ? 0 : 380);
}
ui.tray.addEventListener('pointerup', endFoodDrag);
ui.tray.addEventListener('pointercancel', endFoodDrag);

function feedBlob(b, foodId) {
  const pet = b.pet;
  if (!pet || !pets().includes(pet)) return;
  selectedPet = pet;
  const P = profileOf(pet);
  const r = feed(pet.care, P.sleep, clock.now(), foodId, P);
  if (!r.ok) {
    if (r.reason === 'asleep') toast(`Shh… ${pet.name} is sleeping. 💤`, 2.5);
    return;
  }
  ui.tray.classList.remove('show');
  if (r.liked) notePlay(pet.growth, 'liked');
  if (r.meal && r.liked) {
    pet.likedMeals = [...(pet.likedMeals || []), r.mealKey].slice(-6);
    for (const fr of friendsOf(pet)) {
      const o = otherOf(fr, pet);
      const meal = r.mealKey.split(':')[0] + ':' + r.mealKey.split(':')[1];
      if ((o.likedMeals || []).some((k) => k === meal)) friendPoints(fr, 'meal', { key: 'meal:' + meal });
    }
  }
  b.chew(1.3);
  b.selfWobble(0.25);
  b.inflate *= 1.06;
  for (let i = 0; i < 4; i++) setTimeout(() => sfx.chomp(typeOf(pet).voice * (0.9 + Math.random() * 0.2)), i * 260);
  const top = b.c.clone().setY(b.c.y + b.Rs * 1.1);
  setTimeout(() => {
    if (r.liked) {
      b.setExpr({ eyes: 'happy', mouth: 'grin', blush: 1 }, 2);
      for (let i = 0; i < 3; i++) setTimeout(() => floatEmoji(top, '💖'), i * 200);
      setTimeout(() => say(b, 'liked', { force: true }), 700);
      sfx.giggle(typeOf(pet).voice);
      if (b.grounded) b.v.y += 3;
    } else if (r.disliked) {
      b.setExpr({ eyes: 'squint', mouth: 'tongue' }, 1.8);
      b.selfWobble(0.5);
      sfx.bleh(typeOf(pet).voice);
      floatEmoji(top, '🤢');
      setTimeout(() => say(b, 'disliked', { force: true }), 700);
    } else {
      b.setExpr({ eyes: 'happy', mouth: 'smile' }, 1.2);
      floatEmoji(top, '😋');
    }
    const food = FOODS[foodId].name.toLowerCase();
    if (r.meal) toast(`${r.liked ? '💖' : r.disliked ? '😖' : '✅'} ${r.meal} done! ${pet.name} ${r.liked ? 'loved' : r.disliked ? 'did not like' : 'ate'} the ${food}.`, 3.5);
    else toast(`🍬 A snack! ${r.liked ? 'Yum!' : r.disliked ? 'Bleh.' : ''} (Next meal: ${pet._st?.nextMeal ? formatClock(pet._st.nextMeal.open) : 'later'})`, 3.5);
  }, 1300);
  persist();
}

// ---------- sleeping ----------
ui.sleepBtn.addEventListener('click', () => {
  const pet = current();
  if (!pet) return;
  ui.tray.classList.remove('show');
  tryTuck(pet, false);
});

// Tuck in (from the Sleep button, or by dragging the blob into its bed).
function tryTuck(pet, dragged) {
  const P = profileOf(pet);
  const r = tuck(pet.care, P.sleep, clock.now());
  const b = mainBlob(pet);
  if (!r.ok) {
    if (r.reason === 'asleep') toast(`${pet.name} is already asleep. 💤`, 2.5);
    else {
      toast(`${pet.name} isn't sleepy yet. Bedtime is ${formatMinutes(SLEEP[P.sleep].bed)}.`, 3);
      if (dragged && b) hopOutOfBed(b, 3.5);
    }
    return false;
  }
  for (const bb of blobsOf(pet)) { bb.wokeUntil = 0; bb.setExpr({ eyes: 'sleepy', mouth: 'o' }, 1.1); }
  if (r.onTime) {
    pet.lastBed = r.key.slice(0, 10);
    for (const fr of friendsOf(pet)) if (otherOf(fr, pet).lastBed === pet.lastBed) friendPoints(fr, 'tuck', { key: 'tuck:' + pet.lastBed });
  }
  sfx.yawn(typeOf(pet).voice);
  if (b && !say(b, 'night', { force: true })) floatEmoji(b.c.clone().setY(b.c.y + b.Rs), r.kind === 'nap' ? '😴' : '🌙');
  toast(r.kind === 'nap' ? `Nap time for ${pet.name}. 😴` : `Night night, ${pet.name}! 💤`, 3);
  persist();
  return true;
}

// ---------- beds ----------
function ensureBeds() {
  if (state === 'play') return;
  for (const pet of pets()) {
    if (!beds.has(pet.id)) beds.set(pet.id, new Bed(house.group, typeOf(pet))); // beds live in the house
  }
  for (const [id, bed] of beds) if (!pets().some((p) => p.id === id)) { bed.dispose(); beds.delete(id); }
  bedsClose = activeFriends().some((fr) => hearts(fr) >= 3);
  placeBeds();
}
function placeBeds() {
  if (!house) return;
  [...beds.values()].forEach((bed, i) => {
    const p = house.bedSpot(i, bedsClose);
    bed.place(p.x, p.z);
  });
}
const bedOf = (pet) => (pet && view === 'house' ? beds.get(pet.id) : undefined); // beds are only there indoors
function hopOutOfBed(b, up = 4) {
  const bed = bedOf(b.pet);
  if (!bed || !bed.contains(b.c, 0.2)) { b.v.y += up * 0.6; return; }
  const dx = -bed.pos.x, dz = 0.6 - bed.pos.z, d = Math.hypot(dx, dz) || 1;
  b.v.set((dx / d) * 2.6, up, (dz / d) * 2.6);
}

// Poking a sleeping blob wakes it for a moment, grumpily.
function pokedWhileAsleep(b) {
  if (!b.pet || !b.care.asleep) return;
  b.wokeUntil = performance.now() + 5000;
  nudgeMood(b.pet.care, -3);
  b.setExpr({ eyes: 'squint', mouth: 'frown' }, 2.5);
  say(b, 'grumpy', { force: true });
  sfx.bleh(0.8);
  toast(`${b.pet.name} grumbles and dozes off again…`, 2.5);
}

// ---------- toys ----------
let toyMode = 'hand';
let stick = null;
const balls = new Balls(world);
const freezer = new Freezer(world);
const unlocked = (id) => save.unlocks.includes(id);

function renderToys() {
  ui.toys.innerHTML = '';
  for (const toy of TOYS) {
    const btn = document.createElement('button');
    const open = unlocked(toy.id);
    const on = toy.id === 'stick' ? !!stick : toyMode === toy.id;
    btn.className = 'toy' + (open ? '' : ' locked') + (on ? ' on' : '');
    btn.dataset.toy = toy.id;
    btn.setAttribute('aria-label', toy.name);
    btn.innerHTML = `<span>${open ? toy.icon || toy.emoji : '🔒'}</span><small>${open ? toy.short : toy.good + (toy.good === 1 ? ' day' : ' days')}</small>`;
    ui.toys.appendChild(btn);
  }
}
ui.toys.addEventListener('click', (e) => {
  const id = e.target.closest('[data-toy]')?.dataset.toy;
  if (!id) return;
  const toy = TOYS.find((t) => t.id === id);
  ui.tray.classList.remove('show');
  if (!unlocked(id)) {
    toast(`🔒 ${toy.name}: unlocks after ${toy.good} great day${toy.good > 1 ? 's' : ''} of care (every meal and bedtime).`, 4);
    return;
  }
  if (id === 'stick') {
    if (stick) { stick.dispose(); stick = null; sfx.whoosh(); }
    else { dropStick(); toast(toy.tip, 3.5); }
  } else {
    toyMode = toyMode === id ? 'hand' : id;
    if (toyMode !== 'hand') toast(toy.tip, 3.5);
  }
  document.body.dataset.mode = toyMode;
  renderToys();
});
function dropStick() {
  stick = new Stick(world);
  stick.pos.set(rnd(-0.6, 0.6), 2.5, (world.zMin + world.zMax) / 2 + 0.5);
}

// A toy (stick or ball) bonks a blob.
function toyHit(b, p, s, impulse) {
  if (b.care.asleep) { pokedWhileAsleep(b); return; }
  b.poke(b.localDir(p), s);
  if (impulse) b.jolt(impulse);
  sfx.squish(b.type.voice * 1.1, 0.5);
  if (b.pet && Math.random() < 0.3) nudgeMood(b.pet.care, 1);
}

// Fetch: blobs that are awake run to a thrown stick.
function startFetch() {
  for (const b of world.blobs) if (b.pet && !b.care.asleep && !b.frozen) b.fetchT = 5;
}

// Rubbing the feather on a blob.
let tickleCool = 0;
function tickle(b, point) {
  if (performance.now() < tickleCool || b.frozen) return;
  tickleCool = performance.now() + 220;
  if (b.care.asleep) { pokedWhileAsleep(b); return; }
  b.dent(b.localDir(point), 2);
  b.selfWobble(0.25);
  b.setExpr({ eyes: 'happy', mouth: 'grin', blush: 1 }, 0.8);
  sfx.giggle(b.type.voice * (0.95 + Math.random() * 0.15));
  if (Math.random() < 0.35) floatEmoji(b.c.clone().setY(b.c.y + b.Rs), Math.random() < 0.5 ? '😆' : '💕');
  if (b.pet && Math.random() < 0.3) nudgeMood(b.pet.care, 1);
}
let featherEl = null;
function moveFeather(x, y) {
  if (!featherEl) {
    featherEl = document.createElement('div');
    featherEl.className = 'dragFood feather';
    featherEl.textContent = '🪶';
    document.body.appendChild(featherEl);
  }
  featherEl.style.left = x + 'px';
  featherEl.style.top = y + 'px';
}
function hideFeather() { featherEl?.remove(); featherEl = null; }

// ---------- presents: new toys arrive in a gift box ----------
function checkUnlocks(pet) {
  if (!pet) return;
  for (const toy of TOYS) {
    if (toy.good <= pet.care.goodDays && !unlocked(toy.id) && !save.gifts.includes(toy.id)) save.gifts.push(toy.id);
  }
  persist();
  maybeDropGift();
}
let giftBox = null;
const playing = () => state === 'raising' || state === 'play';
function maybeDropGift() {
  if (state !== 'raising' || giftBox || !save.gifts.length) return;
  const z = (world.zMin + world.zMax) / 2 - 0.2;
  const friend = save.gifts[0] === 'friend';
  if (friend && pets().length >= MAX_BLOBS) { save.gifts.shift(); persist(); return maybeDropGift(); }
  giftBox = new GiftBox(world, 0, z, friend ? FOIL_STYLE : BOX_STYLES[Math.floor(Math.random() * BOX_STYLES.length)], 0);
  giftBox.toy = save.gifts[0];
  world.boxes.push(giftBox);
  setTimeout(() => {
    sfx.chime();
    toast(friend ? `✨ Day ${runDay()}! A shiny present arrived… something is wiggling inside. Tap it 3 times!` : '🎁 A present for a great day of care! Tap it 3 times.', 6);
  }, 900);
}
function tapGift(box) {
  if (box instanceof Bubble) { tapBubble(box); return; }
  if (!box.tap()) return;
  if (box.toy === 'friend') {
    save.gifts = save.gifts.filter((id) => id !== 'friend');
    giftBox = null;
    world.fx.confetti(box.root.position.clone().setY(0.6));
    sfx.fanfare();
    buzz(40);
    hatchFriend(box.root.position.clone());
    return;
  }
  const toy = TOYS.find((t) => t.id === box.toy);
  const p = box.root.position.clone().setY(0.6);
  save.gifts = save.gifts.filter((id) => id !== toy.id);
  if (!unlocked(toy.id)) save.unlocks.push(toy.id);
  persist();
  world.fx.confetti(p);
  sfx.fanfare();
  buzz(40);
  giftBox = null;
  if (toy.id === 'balls') for (let i = 0; i < 3; i++) setTimeout(() => balls.toss(camera, p.clone().add(new THREE.Vector3(rnd(-1, 1), 0, rnd(-0.5, 0.8)))), 300 + i * 200);
  showDialog({ title: `${toy.emoji} New toy: ${toy.name}!`, lines: [toy.tip, 'Find it in the toy bar at the bottom.'], button: 'Yay!', onClose: () => setTimeout(maybeDropGift, 800) });
  renderToys();
}

// ---------- reset: back to the start screen ----------
ui.reset.addEventListener('click', () => {
  if (state === 'title') return;
  const names = pets().map((p) => p.name);
  showDialog({
    title: 'Start over?',
    lines: [
      names.length ? `${listJoin(names)} will float off to find a new home, and you'll pick a new egg.` : "You'll go back to the start and pick a new egg.",
      "This can't be undone. Your unlocked toys stay.",
    ],
    button: 'Start over',
    cancel: 'Keep playing',
    onClose: resetRun,
  });
});
function resetRun() {
  for (const b of [...world.blobs]) { world.fx.smoke(b.c); removeBlob(b, false); }
  for (const e of world.eggs) e.dispose();
  world.eggs.length = 0;
  for (const bx of world.boxes) bx.dispose();
  world.boxes.length = 0;
  giftBox = null;
  bubble = null;
  touching.clear();
  clearSayings();
  wheel.runner = null;
  view = 'farm';
  applyView();
  typeCache.clear();
  profileCache.clear();
  if (stick) { stick.dispose(); stick = null; }
  balls.clear();
  toyMode = 'hand';
  document.body.dataset.mode = 'hand';
  sfx.whoosh();
  save.run = { phase: 'eggs', eggs: null, pets: [] };
  persist();
  ensureBeds();
  state = 'title';
  setGameUI(false);
  hint('');
  renderToys();
  setTimeout(showTitle, 500);
}

// ---------- trio cards: the photo, the shelf ----------
let cards = loadCards();
ui.cardBtn.addEventListener('click', () => {
  if (state !== 'raising' || !cardReady(save.run, clock.now())) return;
  const names = pets().map((p) => p.name);
  showDialog({
    title: '🃏 Make a card?',
    lines: [
      `${listJoin(names)} pose for a photo, and their card goes on your shelf.`,
      'This ends the run: three new eggs will be waiting. You can visit them any time in the playground.',
    ],
    button: 'Say cheese!',
    cancel: 'Not yet',
    onClose: makeCardFlow,
  });
});

// The trio squishes together, a flash, and the card slides onto the shelf.
function makeCardFlow() {
  if (state !== 'raising' || !isTrio(save.run)) return;
  gatherAll('farm');
  wheel.runner = null;
  for (const b of world.blobs) { b.wheel = null; b.trip = null; b.couch = null; b.lookAt = null; }
  clearSayings();
  state = 'photo';
  openSheet(false);
  ui.tray.classList.remove('show');
  document.body.classList.remove('cardReady', 'raising', 'multi');
  if (stick) { stick.dispose(); stick = null; }
  balls.clear();
  toyMode = 'hand';
  document.body.dataset.mode = 'hand';
  pointers.clear();
  const z = (world.zMin + world.zMax) / 2 - 0.1;
  const spots = [new THREE.Vector3(-0.75, 0, z - 0.1), new THREE.Vector3(0.75, 0, z - 0.1), new THREE.Vector3(0, 0, z + 0.55)];
  const order = [...pets()].sort((a, b) => (a.bestie ? 1 : 0) - (b.bestie ? 1 : 0));
  order.forEach((pet, i) => {
    for (const b of blobsOf(pet)) {
      if (b.frozen) freezer.thaw?.(b);
      b.care.asleep = false;
      b.wokeUntil = performance.now() + 60000;
      b.photoGoal = spots[i];
      b.seek = null;
      b.fetchT = 0;
    }
  });
  hint('Everyone squish together… 📸');
  setTimeout(() => { for (const b of world.blobs) b.setExpr({ eyes: 'happy', mouth: 'grin', blush: 1 }, 3); }, 1600);
  setTimeout(async () => {
    const portrait = capturePortrait(new THREE.Vector3(0, 0, z + 0.1));
    ui.flash.classList.remove('go');
    void ui.flash.offsetWidth;
    ui.flash.classList.add('go');
    sfx.sample?.('coin', 1.6, 0.4);
    sfx.pop(1.8, 0.5);
    const list = save.run.pets;
    const fr = (save.run.friends || [])[0];
    const card = makeCard({
      pets: list,
      types: Object.fromEntries(list.map((p) => [p.typeId, TYPE_BY_ID[p.typeId]])),
      hearts: fr ? hearts(fr) : MAX_HEARTS,
      foil: !save.run.struck,
      now: clock.now(),
      portrait,
    });
    cards.push(card);
    if (!saveCards(cards)) { card.portrait = null; saveCards(cards); }
    hint('');
    setTimeout(() => {
      for (const b of [...world.blobs]) { world.fx.sparkles(b.c, new THREE.Color(b.type.color).getHex(), 20, 1); removeBlob(b, false); }
      sfx.fanfare();
      save.run = { phase: 'eggs', eggs: null, pets: [], friends: [] };
      persist();
      ensureBeds();
      state = 'gone';
      setGameUI(false);
      openShelf(card.id);
    }, 900);
  }, 2600);
}

// Snapshot of the trio from a camera close in front of them, cropped to 4:3.
function capturePortrait(center) {
  const src = renderer.domElement;
  const W = src.width, H = src.height;
  let cw = W, ch = Math.round(W * 0.75);
  if (ch > H) { ch = H; cw = Math.round(H * 4 / 3); }
  const d = 5.2;
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 100);
  cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan((1.3 / d) / (ch / H)));
  cam.position.set(center.x, 1.55, center.z + d);
  cam.lookAt(center.x, 0.6, center.z);
  cam.updateProjectionMatrix();
  for (const b of world.blobs) b.postFrame(0, t, cam); // eyes look at the photo camera
  renderer.render(scene, cam);
  const out = document.createElement('canvas');
  out.width = 480;
  out.height = 360;
  out.getContext('2d').drawImage(src, (W - cw) / 2, (H - ch) / 2, cw, ch, 0, 0, 480, 360);
  return out.toDataURL('image/jpeg', 0.85);
}

const cardArt = new Map(); // card id -> data URL of the drawn card
async function cardImageUrl(card) {
  if (!cardArt.has(card.id)) cardArt.set(card.id, (await drawCard(card)).toDataURL('image/png'));
  return cardArt.get(card.id);
}

function openShelf(newId = null) {
  if (state === 'hatching' || state === 'photo' || state === 'play') return;
  ui.tray.classList.remove('show');
  openSheet(false);
  renderShelf(newId);
  ui.shelf.classList.add('show');
}
function closeShelf() {
  ui.shelf.classList.remove('show');
  if (state === 'gone' && !save.run.pets.length) newRun();
}
ui.shelfBtn.addEventListener('click', () => openShelf());
$('titleCards').addEventListener('click', (e) => { e.stopPropagation(); openShelf(); });
ui.shelf.querySelector('.close').addEventListener('click', closeShelf);

function renderShelf(newId) {
  const grid = ui.shelf.querySelector('.grid');
  ui.shelf.querySelector('.count').textContent = cards.length ? `(${cards.length})` : '';
  if (!cards.length) {
    grid.innerHTML = '<div class="empty">No cards yet.<br>Raise a trio: two friends with five hearts and their little Bestie, together for a whole day. Then tap <b>🃏 Card!</b></div>';
    return;
  }
  grid.innerHTML = '';
  for (const card of [...cards].reverse()) {
    const el = document.createElement('div');
    el.className = 'tcard' + (card.id === newId ? ' new' : '');
    el.dataset.card = card.id;
    el.style.setProperty('--c', card.blobs[0].color);
    const rows = card.blobs.map((b) => {
      const g = b.growth || {};
      const tr = (g.traits || []).map((x) => TRAITS[x].emoji + ' ' + TRAITS[x].name).join(', ') || '–';
      const qu = (g.quirks || []).map((x) => QUIRKS[x].emoji).join(' ');
      return `<div class="b"><h4><span style="color:${b.color}">●</span> ${escapeHtml(b.name)}</h4>${escapeHtml(b.species || '')}<br>${tr}${qu ? '<br>' + qu : ''}</div>`;
    }).join('');
    el.innerHTML = `<div class="inner"><div class="face front"><img alt="Card: ${escapeHtml(card.blobs.map((b) => b.name).join(', '))}"></div>
      <div class="face back">${rows}<div>${'💗'.repeat(card.hearts)} · ${card.days} days${card.foil ? ' · ✦ foil' : ''}</div>
      <div class="btns"><button class="play" data-act="play">▶ Play</button><button class="img" data-act="img">💾 Image</button><button class="del" data-act="del" aria-label="Remove">🗑</button></div></div></div>`;
    grid.appendChild(el);
    cardImageUrl(card).then((url) => { el.querySelector('img').src = url; });
  }
  if (newId) setTimeout(() => { sfx.chime(); toast('🃏 Saved to your shelf! Tap a card to flip it.', 4); }, 700);
}
ui.shelf.querySelector('.grid').addEventListener('click', (e) => {
  const el = e.target.closest('.tcard');
  if (!el) return;
  const card = cards.find((c) => c.id === el.dataset.card);
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) { el.classList.toggle('flip'); sfx.whoosh(); return; }
  e.stopPropagation();
  if (act === 'play') enterPlayground(card);
  else if (act === 'img') shareCard(card);
  else if (act === 'del') {
    if (!confirm(`Remove the card of ${card.blobs.map((b) => b.name).join(', ')}? This can't be undone.`)) return;
    cards = cards.filter((c) => c !== card);
    saveCards(cards);
    renderShelf();
  }
});

// ---------- the playground: a saved trio comes out to play (no needs) ----------
const play = { pets: [], friends: [], card: null, mesh: null, rect: null, back: null, out: new Set(), moodT: 0 };
async function enterPlayground(card) {
  if (state === 'play') return;
  play.back = state;
  ui.shelf.classList.remove('show');
  // tidy the live game away; it carries on (time keeps going) and comes back on leaving
  openSheet(false);
  ui.tray.classList.remove('show');
  for (const b of [...world.blobs]) removeBlob(b, false);
  for (const g of world.eggs) g.dispose();
  world.eggs.length = 0;
  for (const bx of world.boxes) bx.dispose();
  world.boxes.length = 0;
  giftBox = null;
  bubble = null;
  for (const bed of beds.values()) bed.dispose();
  beds.clear();
  persist();
  ui.title.classList.add('hide');
  state = 'play';
  view = 'farm';
  applyView();
  wheel.runner = null;
  clearSayings();
  play.card = card;
  play.pets = playPets(card);
  play.friends = [];
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const fr = newFriendship(play.pets[i].id, play.pets[j].id);
    fr.points = card.hearts * POINTS_PER_HEART;
    fr.bestie = true;
    play.friends.push(fr);
  }
  play.out.clear();
  document.body.classList.remove('raising', 'multi', 'cardReady');
  document.body.classList.add('playground');
  renderToys();
  // the card lies on the grass
  const tex = new THREE.CanvasTexture(await drawCard(card));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const w = 1.0, h = w * CARD_H / CARD_W;
  play.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  play.mesh.rotation.x = -Math.PI / 2;
  const cz = world.zMax - h / 2 - 0.35;
  play.mesh.position.set(0, 0.012, cz);
  scene.add(play.mesh);
  play.rect = { x: 0, z: cz, hw: w / 2, hh: h / 2 };
  hint('Drag a blob off the card to bring it out. Drop it back on the card to put it away.', 6);
}
const onPlayCard = (p) => play.rect && Math.abs(p.x - play.rect.x) < play.rect.hw + 0.05 && Math.abs(p.z - play.rect.z) < play.rect.hh + 0.05;
function takeOutBlob(p) {
  const pet = play.pets.find((x) => !play.out.has(x.id));
  if (!pet || world.blobs.length >= MAX_BLOBS) {
    if (!pet) toast('Everyone is out playing!', 2);
    return null;
  }
  play.out.add(pet.id);
  const b = new Blob(typeOf(pet), world, { pos: new THREE.Vector3(p.x, 0.35, p.z) });
  b.pet = pet;
  b.spawnT = 0.2;
  b.setExpr({ eyes: 'happy', mouth: 'grin' }, 2);
  world.blobs.push(b);
  world.fx.sparkles(b.c, new THREE.Color(b.type.color).getHex(), 16, 0.8);
  sfx.pop(1.3, 0.6);
  return b;
}
function putAwayBlob(b) {
  world.fx.sparkles(b.c, new THREE.Color(b.type.color).getHex(), 16, 0.8);
  sfx.pop(0.9, 0.5);
  for (const x of world.blobs.filter((o) => o.pet === b.pet)) removeBlob(x, false);
  play.out.delete(b.pet.id);
}
function playgroundTick(dt) {
  for (const b of world.blobs) {
    b.moodT = (b.moodT ?? rnd(2, 5)) - dt;
    if (b.moodT > 0) continue;
    b.moodT = rnd(3, 6);
    idleHabits(b.pet, b, b.c.clone().setY(b.c.y + b.Rs * 1.1));
  }
}
function leavePlayground() {
  if (state !== 'play') return;
  for (const b of [...world.blobs]) removeBlob(b, false);
  if (play.mesh) { scene.remove(play.mesh); play.mesh.geometry.dispose(); play.mesh.material.map.dispose(); play.mesh.material.dispose(); }
  play.mesh = null;
  play.rect = null;
  for (const p of play.pets) { typeCache.delete(p.id); profileCache.delete(p.id); }
  play.pets = [];
  play.friends = [];
  if (stick) { stick.dispose(); stick = null; }
  balls.clear();
  toyMode = 'hand';
  document.body.dataset.mode = 'hand';
  document.body.classList.remove('playground');
  hint('');
  touching.clear();
  const back = play.back;
  state = 'title';
  if (save.run.phase === 'raising' && save.run.pets.length) { ensureBeds(); restore(); }
  else if (back === 'title') showTitle();
  else if (save.run.phase === 'eggs' && save.run.eggs) spawnEggs();
  else newRun();
}
ui.homeBtn.addEventListener('click', leavePlayground);

// ---------- hidden test panel ----------
function toggleDebug(on) {
  ui.debug.classList.toggle('show', on);
}
ui.debug.addEventListener('click', (e) => {
  const act = e.target.closest('[data-dbg]')?.dataset.dbg;
  if (!act) return;
  const now = clock.now();
  const pet = current();
  const st = pet ? status(pet.care, sleepOf(pet), now) : null;
  switch (act) {
    case 'x1': clock.setSpeed(1); break;
    case 'x60': clock.setSpeed(60); break;
    case 'x144': clock.setSpeed(144); break;
    case 'meal': if (st?.nextMeal) clock.jumpTo(st.nextMeal.open + MIN); break;
    case 'bed': if (st?.nextBed) clock.jumpTo(st.nextBed.open + MIN); break;
    case 'morning': if (pet) clock.jumpTo(nextWake(pet, now) + MIN); break;
    case 'strike':
      if (pet) {
        pet.care.strikes++;
        save.run.struck = true;
        if (pet.care.strikes >= 3) { pet.care.poofedAt = now; poofPet(pet, false); }
      }
      break;
    case 'heal': if (pet) pet.care.strikes = 0; break;
    case 'good': if (pet) { pet.care.goodDays++; checkUnlocks(pet); } break;
    case 'toys': save.unlocks = TOYS.map((t) => t.id); renderToys(); break;
    case 'grow': if (pet) { const r = grow(pet.growth); if (r) growMoment(pet, r); else toast('All grown up!', 2); } break;
    case 'day4':
      for (const p of pets()) p.care.day = Math.max(p.care.day, 4);
      checkFriendGift();
      if (pets().length > 1) toast('Already has a friend.', 2);
      break;
    case 'heart': {
      const fr = activeFriends()[0];
      if (!fr) { toast('No friends yet: skip to day 4 first.', 3); break; }
      fr.points = Math.min(MAX_HEARTS * POINTS_PER_HEART, (hearts(fr) + 1) * POINTS_PER_HEART);
      heartUp(fr, hearts(fr));
      break;
    }
    case 'card':
      if (!isTrio(save.run)) { toast('Needs a trio: hatch a Bestie first.', 3); break; }
      save.run.trioSince = now - 24 * HOUR - MIN;
      break;
    case 'bestie': {
      const fr = activeFriends()[0];
      if (!fr) { toast('No friends yet: skip to day 4 first.', 3); break; }
      if (save.run.bestieGiven) { toast('Already has a Bestie.', 2); break; }
      fr.points = MAX_HEARTS * POINTS_PER_HEART;
      if (fr.bestie !== 'bubble') heartUp(fr, MAX_HEARTS);
      else if (!bubble) releaseBubble(fr, false);
      break;
    }
    case 'reset': clearSave(); clearCards(); clock.reset(); location.reload(); return;
    case 'close': toggleDebug(false); return;
  }
  persist();
  renderBar(clock.now());
});
function nextWake(pet, now) {
  const d = dayStart(now);
  const cands = [-1, 0].map((k) => schedule(sleepOf(pet), d + k * 86400000 + 3600000 * 2).wake).filter((w) => w > now);
  return Math.min(...cands);
}
if (new URLSearchParams(location.search).has('debug')) toggleDebug(true);

// ---------- blobs leaving / splitting ----------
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
  if (r2 < (T.minRadius || 0.3) || world.blobs.length >= MAX_BLOBS) {
    b.selfWobble(0.5);
    sfx.blub(1.4, 0.5);
    return;
  }
  const side = new THREE.Vector3(1, 0, 0.2).normalize();
  const vel = b.v.clone();
  removeBlob(b, false);
  for (const s of [-1, 1]) {
    const nb = new Blob(T, world, { radius: r2, pos: b.c.clone().addScaledVector(side, s * r2 * 0.9).setY(Math.max(b.c.y, r2)) });
    nb.pet = b.pet;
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
  const pet = a.pet;
  removeBlob(a, false);
  removeBlob(b, false);
  const m = new Blob(a.type, world, { radius: r, pos: pos.setY(Math.max(pos.y, r)) });
  m.pet = pet;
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
  if (state === 'eggs' || state === 'hatching') {
    const egg = world.eggs.find((g) => g.hitTest(raycaster));
    if (egg) { tapEgg(egg); return; }
  }
  const box = world.boxes.find((bx) => bx.hitTest(raycaster));
  if (box) { tapGift(box); return; }
  const hit = pickBlob(ray);
  if (state === 'raising' && !hit && (ranch.hitCottage(raycaster) || house.hitDoor(raycaster))) { setView(view === 'farm' ? 'house' : 'farm'); return; }
  const entry = { x0: e.clientX, y0: e.clientY, t0: performance.now(), hist: [] };
  if (playing() && toyMode === 'balls') {
    balls.toss(camera, hit ? hit.point : ray.intersectPlane(floorPlane, new THREE.Vector3()) || new THREE.Vector3());
    return;
  }
  if (playing() && toyMode === 'freeze') {
    const target = hit ? hit.point : ray.intersectPlane(floorPlane, new THREE.Vector3());
    if (target) freezer.beam(camera, target);
    if (hit && !hit.blob.frozen) {
      if (hit.blob.care.asleep) toast(`Shh… ${hit.blob.pet?.name || 'they'} is sleeping. 💤`, 2.5);
      else { freezer.freeze(hit.blob); for (const [id, p] of pointers) if (p.blob === hit.blob) pointers.delete(id); }
    }
    return;
  }
  if (playing() && toyMode === 'feather') {
    entry.feather = true;
    pointers.set(e.pointerId, entry);
    moveFeather(e.clientX, e.clientY);
    if (hit) tickle(hit.blob, hit.point);
    return;
  }
  if (hit && hit.blob.frozen) { freezer.crack(hit.blob); return; }
  if (state === 'play' && !hit && play.mesh) {
    const fp = ray.intersectPlane(floorPlane, new THREE.Vector3());
    const nb = fp && onPlayCard(fp) && takeOutBlob(fp);
    if (nb) {
      const p0 = nb.c.clone();
      entry.blob = nb;
      entry.grab = nb.startGrab(e.pointerId, p0);
      entry.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), p0);
      entry.hist.push({ t: entry.t0, p: p0.clone() });
      entry.fromCard = true;
      pointers.set(e.pointerId, entry);
      return;
    }
  }
  if (stick && !stick.held && stick.hitTest(raycaster)) {
    const p = ray.intersectPlane(floorPlane, new THREE.Vector3()) || stick.pos.clone();
    entry.stick = true;
    entry.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.45);
    stick.grab(p.setY(0.45));
    entry.stickFrom = stick.pos.clone();
    entry.hist.push({ t: entry.t0, p: stick.pos.clone() });
    pointers.set(e.pointerId, entry);
    return;
  }
  if (hit) pokedWhileAsleep(hit.blob);
  if (hit) {
    hit.blob.touchedAt = performance.now();
    if (state === 'raising' && hit.blob.pet && pets().includes(hit.blob.pet)) selectPet(hit.blob.pet);
    entry.blob = hit.blob;
    hit.blob.trip = null;
    if (hit.blob.couch) { hit.blob.couch = null; hit.blob.lookAt = null; }
    if (hit.blob.wheel) stopWheel(hit.blob, true);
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
  if (entry.feather) {
    moveFeather(e.clientX, e.clientY);
    const h = pickBlob(ray);
    if (h) tickle(h.blob, h.point);
    return;
  }
  if (entry.stick && stick?.held) {
    const sp = ray.intersectPlane(entry.plane, new THREE.Vector3());
    if (!sp) return;
    sp.x = clamp(sp.x, -world.halfW(sp.z), world.halfW(sp.z));
    sp.z = clamp(sp.z, world.zMin, world.zMax);
    stick.held.target.copy(sp);
    const now = performance.now();
    entry.hist.push({ t: now, p: sp });
    while (entry.hist.length > 2 && now - entry.hist[0].t > 100) entry.hist.shift();
    return;
  }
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
  if (entry.feather) { hideFeather(); return; }
  if (entry.stick) {
    if (!stick?.held) return;
    let fling = null;
    if (entry.hist.length >= 2) {
      const a = entry.hist[0], z = entry.hist[entry.hist.length - 1];
      const dt = Math.max(0.016, (z.t - a.t) / 1000);
      fling = z.p.clone().sub(a.p).divideScalar(dt);
      if (now - z.t > 120) fling.set(0, 0, 0);
      fling.clampLength(0, 12);
    }
    const carried = stick.pos.distanceTo(entry.stickFrom) > 1.2;
    stick.release(fling);
    if (stick.flying || carried) startFetch();
    return;
  }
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
    b.touchedAt = now;
    if (b.pet?.growth) {
      const g = b.pet.growth;
      if (isTap) {
        notePlay(g, 'poke');
        if (!b.care.asleep && Math.random() < 0.25) say(b, 'poke');
        if (hasTrait(b.pet, 'ticklish') && !b.care.asleep) { sfx.giggle(b.type.voice); b.setExpr({ eyes: 'squint', mouth: 'grin', blush: 1 }, 1); }
      } else if (fling && fling.length() > 6) {
        notePlay(g, 'fling');
        b.flungAt = now;
        if (Math.random() < 0.5) setTimeout(() => say(b, 'fling'), 250);
        if (hasTrait(b.pet, 'daredevil')) setTimeout(() => floatEmoji(b.c.clone().setY(b.c.y + b.Rs), '🤩'), 300);
      } else if (now - entry.t0 > 1200) {
        notePlay(g, 'hold');
        if (hasTrait(b.pet, 'cuddly')) floatEmoji(b.c.clone().setY(b.c.y + b.Rs), '💕');
      }
    }
    // dropped into its bed: tuck in
    // let go over its bed (judged by the ground under your finger): tuck in
    const under = setRay(e).intersectPlane(floorPlane, new THREE.Vector3());
    if (state === 'play' && !entry.fromCard && under && onPlayCard(under) && (!fling || fling.length() < 3)) { putAwayBlob(b); return; }
    const slow = !fling || fling.length() < 3;
    if (!isTap && slow && b.pet && state === 'raising' && blobsOf(b.pet).length === 1) {
      setRay(e);
      const d = doorOf(view);
      if ((under && Math.hypot(under.x - d.x, under.z - d.z) < 0.7) || ranch.hitCottage(raycaster) || house.hitDoor(raycaster)) {
        const where = view === 'farm' ? 'house' : 'farm';
        b.pet.place = where; // carried through the door: you go with them
        persist();
        setView(where);
        return;
      }
    }
    if (!isTap && slow && view === 'farm' && !b.care.asleep && b.pet && ((under && wheel.contains(under)) || wheel.contains(b.c) || wheel.hit(setRay(e) && raycaster))) { startWheel(b); return; }
    const bed = bedOf(b.pet);
    const overBed = bed && ((under && bed.contains(under, 0.15)) || bed.contains(b.c, -0.1));
    if (!isTap && overBed && b.pet && !b.care.asleep && (!fling || fling.length() < 3)) tryTuck(b.pet, true);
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
  for (const g of world.eggs) g.rattle(1.5);
  for (const pet of pets()) {
    notePlay(pet.growth, 'shake');
    const b = mainBlob(pet);
    if (b && hasTrait(pet, 'thrill') && !b.care.asleep) setTimeout(() => { floatEmoji(b.c.clone().setY(b.c.y + b.Rs), '🎉'); sfx.giggle(b.type.voice); }, 400);
  }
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
      if (ob.skip === b || (ob.soft && b.grabs.length)) continue;
      if (b.c.y > ob.h + b.Rs * 0.6) continue;
      const dx = b.c.x - ob.x, dz = b.c.z - ob.z, d = Math.hypot(dx, dz) || 0.001;
      const o = ob.r + b.Rs * 0.8 - d;
      if (o > 0) { b.extA.x += (dx / d) * 260 * o; b.extA.z += (dz / d) * 260 * o; }
    }
  }
}

// Sleeping blobs snuggle into their bed; blobs chasing a thrown stick run to it.
function goalForces() {
  for (const b of world.blobs) {
    if (b.frozen || b.grabs.length) continue;
    let goal = null, k = 0;
    const bed = bedOf(b.pet);
    if (b.photoGoal) { goal = b.photoGoal; k = 30; }
    else if (b.wheel) { goal = wheel.pos; k = 40; }
    else if (b.trip) { goal = b.trip.to; k = b.care.asleep ? 7 : 9; }
    else if (b.care.asleep && bed && view === 'house') { goal = bed.pos; k = 30; }
    else if (b.couch) { goal = b.couch; k = 14; }
    else if (b.fetchT > 0 && stick && !stick.held) { goal = stick.pos; k = 9; }
    else if (b.seek?.t > 0 && !b.care.asleep && world.blobs.includes(b.seek.to)) { goal = b.seek.to.c; k = b.seek.k; }
    if (!goal) continue;
    const dx = goal.x - b.c.x, dz = goal.z - b.c.z, d = Math.hypot(dx, dz);
    if (d < 0.05) continue;
    const pull = k < 0 ? Math.max(0, 2.5 - d) * k : Math.min(d, 1.2) * k;
    b.extA.x += (dx / d) * pull - b.v.x * 4;
    b.extA.z += (dz / d) * pull - b.v.z * 4;
  }
}

function updateToys(dt, t) {
  const live = world.blobs;
  stick?.update(dt, live, toyHit);
  balls.update(dt, live, toyHit);
  freezer.update(dt, live);
  for (const b of [...live]) {
    if (!world.blobs.includes(b)) continue;
    // little hops on the way to bed or the stick
    const bed = bedOf(b.pet);
    if (b.seek?.t > 0) {
      b.seek.t -= dt;
      const o = b.seek.to;
      if (b.seek.k > 0 && o && b.c.distanceTo(o.c) < (b.Rs + o.Rs) * 0.95) b.seek.t = Math.min(b.seek.t, 0.3);
    }
    const goal = b.photoGoal ? b.photoGoal : b.wheel ? null : b.trip ? b.trip.to : b.care.asleep && bed ? bed.pos : b.couch ? b.couch
      : b.fetchT > 0 && stick ? stick.pos : b.seek?.t > 0 && b.seek.k > 0 ? b.seek.to.c : null;
    if (b.trip) {
      b.trip.t -= dt;
      if (Math.hypot(b.trip.to.x - b.c.x, b.trip.to.z - b.c.z) < 0.45 || b.trip.t <= 0) { const go = b.trip.then; b.trip = null; go(); continue; }
    }
    if (b.fetchT > 0) {
      b.fetchT -= dt;
      if (stick && Math.hypot(stick.pos.x - b.c.x, stick.pos.z - b.c.z) < b.Rs + 0.45 && !stick.held) {
        b.fetchT = 0;
        b.setExpr({ eyes: 'happy', mouth: 'grin' }, 1.6);
        b.v.y += 3.5;
        sfx.giggle(b.type.voice);
        floatEmoji(b.c.clone().setY(b.c.y + b.Rs), '🪵');
        if (b.pet) nudgeMood(b.pet.care, 2);
      }
    }
    if (goal && b.grounded && !b.grabs.length && !b.frozen) {
      b.hopT = (b.hopT ?? 0) - dt;
      const d = Math.hypot(goal.x - b.c.x, goal.z - b.c.z);
      if (b.hopT <= 0 && d > 0.5) { b.hopT = 0.45; b.v.y += b.care.asleep ? 2.2 : 3; }
    }
  }
  for (const pet of pets()) {
    const bed = bedOf(pet), b = mainBlob(pet);
    bed?.update(dt, b, !!b?.care.asleep && bed.contains(b.c, 0.3));
  }
}

function checkMerges() {
  const bl = world.blobs;
  for (let i = 0; i < bl.length; i++) for (let j = i + 1; j < bl.length; j++) {
    const a = bl[i], b = bl[j];
    if (a.type.id !== 'twins' || b.type.id !== 'twins' || a.pet !== b.pet) continue;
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
  for (const g of world.eggs) if (g.state !== 'puff') world.obstacles.push(g.obstacle);
  for (const bx of world.boxes) if (bx.solid) world.obstacles.push(bx.obstacle);
  if (view === 'farm') world.obstacles.push(wheel.obstacle);
  else world.obstacles.push(...house.obstacles);

  for (const b of world.blobs) if (!b.frozen) b.preFrame(dt, t);
  acc += dt;
  let steps = 0;
  while (acc >= SUB && steps < 6) {
    pairForces();
    goalForces();
    for (const b of world.blobs) if (!b.frozen) b.step(SUB, t);
    acc -= SUB;
    steps++;
  }
  if (steps === 6) acc = 0;
  for (const b of world.blobs) if (!b.frozen) b.postFrame(dt, t, camera);
  checkMerges();
  for (const b of [...world.blobs]) if (!b.isStable()) { console.warn('unstable blob reset', b.type.id); removeBlob(b, true); }

  for (let i = world.eggs.length - 1; i >= 0; i--) {
    const g = world.eggs[i];
    g.update(dt);
    if (g.done) { g.dispose(); world.eggs.splice(i, 1); }
  }
  for (let i = world.boxes.length - 1; i >= 0; i--) {
    const bx = world.boxes[i];
    bx.update(dt);
    if (bx.done) { bx.dispose(); world.boxes.splice(i, 1); }
  }
  updateToys(dt, t);
  if (playing()) { contactTick(); playTick(dt); }
  if (state === 'raising') placesTick(dt);
  if (view === 'farm') wheelTick(dt); else tvTick(dt);
  house.update(dt, { sky: scene.background, tvOn: !!tvTick.on && view === 'house', night: sky.night });
  sayTick(dt);
  if (state === 'play') playgroundTick(dt);
  document.body.classList.toggle('eggsUp', state === 'eggs');
  if (giftBox?.toy === 'friend' && giftBox.state === 'idle' && Math.random() < dt * 4) {
    world.fx.sparkles(giftBox.root.position.clone().add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(0.3, 1), rnd(-0.4, 0.4))), 0xfff1a8, 3, 0.4);
  }
  sky.update(minutesOfDay(clock.now()) / 60, t, { hw: world.hwFar + 1, zMin: world.zMin - 1, zMax: world.zMax });
  careTick(dt, t);
  world.fx.update(dt);
  for (const c of decor.clouds) { c.position.y = c.userData.baseY + Math.sin(t * 0.8 + c.userData.phase) * 0.06; c.position.x += dt * 0.05; if (c.position.x > world.hwFar * 3.2) c.position.x = -world.hwFar * 3.2; }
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

// ---------- the installed app: offline files and quiet updates (see sw.js) ----------
// Not on localhost (so tests and local tinkering always get fresh files) unless ?sw is given.
if ('serviceWorker' in navigator && (!/^(localhost|127\.)/.test(location.hostname) || location.search.includes('sw'))) {
  const hadWorker = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // an update that downloaded last time is switched on now, at launch
    if (reg.waiting && hadWorker) reg.waiting.postMessage('update');
    else reg.update().catch(() => {}); // look for a new release in the background
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toast('✨ An update downloaded. It will be ready next time you open the game.', 5);
      });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadWorker && !reloaded && state === 'title') { reloaded = true; location.reload(); }
  });
}

// ---------- hooks for tests & tinkering in the console ----------
window.__squishy = {
  world, TYPES, clock, FOODS, PROFILES,
  get state() { return state; },
  get save() { return save; },
  pets,
  status: (i = 0) => pets()[i] && status(pets()[i].care, sleepOf(pets()[i]), clock.now()),
  start: () => state === 'title' && (ui.title.click(), true),
  forceNext(id) { forcedType = id; },
  feed: (foodId, i = 0) => { const b = mainBlob(pets()[i]); if (b) feedBlob(b, foodId); },
  tuck: () => ui.sleepBtn.click(),
  jumpTo: (ms) => { clock.jumpTo(ms); careClock = 0; },
  debug: (act) => ui.debug.querySelector(`[data-dbg="${act}"]`)?.click(),
  spawn(id, x = 0, z = 0) {
    const b = new Blob(TYPE_BY_ID[id], world, { pos: new THREE.Vector3(x, 1.5, z) });
    b.spawnT = 1;
    world.blobs.push(b);
    if (state === 'title' || state === 'gone') state = 'play';
    return b;
  },
  clear() { for (const b of [...world.blobs]) removeBlob(b, false); },
  shake: shakeAll,
  project,
  get toyMode() { return toyMode; },
  get stick() { return stick; },
  balls, beds, bedOf,
  friends: () => activeFriends(),
  hearts: (i = 0) => (activeFriends()[i] ? hearts(activeFriends()[i]) : 0),
  typeOf, selectPet, current: () => current(),
  get bubble() { return bubble; },
  cards: () => cards, openShelf, closeShelf, makeCardFlow, enterPlayground, leavePlayground,
  cardImage: async (i = 0) => (await drawCard(cards[i])).toDataURL('image/png'),
  get playCard() { return play.mesh ? play.rect : null; },
  get boxes() { return world.boxes; },
  get view() { return view; },
  stayPut: (on = true) => { stayPut = on; sessionStorage.setItem('squishy.stayPut', on ? '1' : ''); },
  setView, places: () => pets().map(placeOf), moveTo: (i, where) => moveTo(pets()[i], where),
  startWheel: (i = 0) => startWheel(mainBlob(pets()[i]) || world.blobs[i]),
  get wheelRunner() { return wheel.runner?.pet?.name || (wheel.runner ? 'blob' : null); },
  wheelSpot: () => wheel.pos.clone(), doorSpot: () => doorOf(view).clone(), cottageSpot: () => ranch.cottage.position.clone().setY(0.6),
  watchTv: (i = 0) => watchTv(mainBlob(pets()[i])), get tvOn() { return !!tvTick.on; },
  say: (i, mood) => say(mainBlob(pets()[i]), mood, { force: true }),
  sayings: () => sayings.map((x) => x.el.textContent),
  reset: resetRun,
};
