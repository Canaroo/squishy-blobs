import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Blob } from './blob.js';
import { FX } from './fx.js';
import { GiftBox, BOX_STYLES } from './box.js';
import { Ranch, Bed, grassTexture } from './ranch.js';
import { TOYS, Stick, Balls, Freezer } from './toys.js';
import { Egg } from './egg.js';
import { Sky, phaseName } from './sky.js';
import { TYPES, TYPE_BY_ID } from './types.js';
import { PROFILES } from './profiles.js';
import { clock } from './clock.js';
import { loadSave, writeSave, clearSave } from './save.js';
import {
  MIN, FOODS, SLEEP, newCare, update, status, feed, tuck, schedule, dayStart, minutesOfDay,
  formatClock, formatMinutes, formatDuration, nudgeMood,
} from './care.js';
import { sfx, unlockAudio, setMuted, isMuted, buzz } from './audio.js';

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
  placeBeds?.();
}

// ---------- Kenney CC0 decor: clouds, grass tufts, coins ----------
const decor = { clouds: [], grass: [] };
let ranch = null;
const beds = new Map(); // pet id -> Bed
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
  toys: $('toys'), reset: $('reset'),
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
function persist() { writeSave(save); }
const pets = () => save.run.pets;
const blobsOf = (pet) => world.blobs.filter((b) => b.pet === pet);
const mainBlob = (pet) => blobsOf(pet)[0];
const typeOf = (pet) => TYPE_BY_ID[pet.typeId];
const profileOf = (pet) => PROFILES[pet.typeId];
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
  persist();
  spawnEggs();
}

// ---------- eggs ----------
let chosenEgg = null;
function spawnEggs() {
  state = 'eggs';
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
  const pet = { id: Date.now().toString(36), typeId: type.id, name: type.name, pronoun: 'they', care: newCare(clock.now()) };
  save.run = { phase: 'raising', eggs: null, pets: [pet] };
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
  list.forEach((pet, i) => {
    const b = spawnPetBlob(pet, new THREE.Vector3((i - (list.length - 1) / 2) * 1.3, 2, 0.1));
    b.spawnT = 1;
  });
  selectedPet = list[0];
  setGameUI(true);
  // catch up on everything that happened while the app was closed
  const now = clock.now();
  const lines = [];
  let poofed = null;
  for (const pet of list) {
    const ev = careUpdate(pet, now);
    const missed = ev.filter((e) => e.type === 'missed').map((e) => e.cp.label.toLowerCase());
    const days = ev.filter((e) => e.type === 'newDay');
    if (days.length) lines.push(`🌅 It's day ${pet.care.day} with ${pet.name}.`);
    if (missed.length) lines.push(`😢 ${pet.name} missed ${listJoin(missed)}.`);
    for (const e of ev) if (e.type === 'heal') lines.push(`✨ A great day of care healed one of ${pet.name}'s strikes.`);
    if (ev.some((e) => e.type === 'poof')) poofed = pet;
  }
  persist();
  for (const pet of list) checkUnlocks(pet);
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
    for (const b of blobsOf(pet)) {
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
    floatEmoji(top, '💤', 'zz');
    if (Math.random() < 0.4) sfx.snore(0.9 + Math.random() * 0.3);
  } else if (st.hungry) {
    b.moodT = 6 + Math.random() * 4;
    const fav = profileOf(pet).likes[0];
    floatEmoji(top, '💭' + FOODS[fav].emoji);
    b.setExpr({ eyes: 'wide', mouth: 'o' }, 0.9);
    if (b.grounded) b.v.y += 2;
    sfx.rumble();
  } else if (b.care.sleepy) {
    b.moodT = 7 + Math.random() * 4;
    floatEmoji(top, '🥱');
    b.setExpr({ eyes: 'sleepy', mouth: 'o' }, 1.3);
    sfx.yawn(typeOf(pet).voice);
  } else {
    b.moodT = 3;
  }
}

function onCareEvent(pet, e) {
  const b = mainBlob(pet);
  switch (e.type) {
    case 'missed':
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
    case 'newDay':
      setTimeout(() => toast(`🌅 Day ${e.day} with ${pet.name}!`, 4), 3200);
      break;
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
  ui.barName.textContent = pet.name;
  ui.barLine.textContent = line;
  ui.barStrikes.textContent = strikeDots(st.strikes);
  ui.barStrikes.classList.toggle('danger', st.strikes >= 2);
  ui.bar.classList.toggle('warn', st.warn);
  ui.bar.style.setProperty('--accent', typeOf(pet).color);
  ui.feedBtn.classList.toggle('glow', st.hungry);
  ui.sleepBtn.classList.toggle('glow', (st.sleepy || st.napTime) && !st.asleep);
  const ph = phaseName(minutesOfDay(now) / 60);
  ui.clockPill.textContent = `${ph.icon} ${formatClock(now)} · Day ${st.day}${clock.speed > 1 ? ` · ×${clock.speed}` : ''}`;
  if (ui.bar.classList.contains('open')) renderSheet();
  if (ui.debug.classList.contains('show')) ui.debug.querySelector('.time').textContent = new Date(now).toLocaleString();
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
    ${st.strikes >= 2 ? `<div class="alert">⚠️ One more miss and ${escapeHtml(pet.name)} will float away.</div>` : ''}`;
  if (ui.sheet.dataset.html !== html) { ui.sheet.innerHTML = html; ui.sheet.dataset.html = html; }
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
  b.chew(1.3);
  b.selfWobble(0.25);
  b.inflate *= 1.06;
  for (let i = 0; i < 4; i++) setTimeout(() => sfx.chomp(typeOf(pet).voice * (0.9 + Math.random() * 0.2)), i * 260);
  const top = b.c.clone().setY(b.c.y + b.Rs * 1.1);
  setTimeout(() => {
    if (r.liked) {
      b.setExpr({ eyes: 'happy', mouth: 'grin', blush: 1 }, 2);
      for (let i = 0; i < 3; i++) setTimeout(() => floatEmoji(top, '💖'), i * 200);
      sfx.giggle(typeOf(pet).voice);
      if (b.grounded) b.v.y += 3;
    } else if (r.disliked) {
      b.setExpr({ eyes: 'squint', mouth: 'tongue' }, 1.8);
      b.selfWobble(0.5);
      sfx.bleh(typeOf(pet).voice);
      floatEmoji(top, '🤢');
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
  sfx.yawn(typeOf(pet).voice);
  if (b) floatEmoji(b.c.clone().setY(b.c.y + b.Rs), r.kind === 'nap' ? '😴' : '🌙');
  toast(r.kind === 'nap' ? `Nap time for ${pet.name}. 😴` : `Night night, ${pet.name}! 💤`, 3);
  persist();
  return true;
}

// ---------- beds ----------
function ensureBeds() {
  for (const pet of pets()) {
    if (!beds.has(pet.id)) beds.set(pet.id, new Bed(scene, typeOf(pet)));
  }
  for (const [id, bed] of beds) if (!pets().some((p) => p.id === id)) { bed.dispose(); beds.delete(id); }
  placeBeds();
}
function placeBeds() {
  let i = 0;
  for (const bed of beds.values()) {
    const z = world.zFar + bed.r + 0.35;
    const side = i % 2 ? 1 : -1;
    bed.place(side * (world.halfW(z) - bed.r - 0.25), z);
    i++;
  }
}
const bedOf = (pet) => pet && beds.get(pet.id);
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
function maybeDropGift() {
  if (state !== 'raising' || giftBox || !save.gifts.length) return;
  const z = (world.zMin + world.zMax) / 2 - 0.2;
  giftBox = new GiftBox(world, 0, z, BOX_STYLES[Math.floor(Math.random() * BOX_STYLES.length)], 0);
  giftBox.toy = save.gifts[0];
  world.boxes.push(giftBox);
  setTimeout(() => { sfx.chime(); toast('🎁 A present for a great day of care! Tap it 3 times.', 5); }, 900);
}
function tapGift(box) {
  if (!box.tap()) return;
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
        if (pet.care.strikes >= 3) { pet.care.poofedAt = now; poofPet(pet, false); }
      }
      break;
    case 'heal': if (pet) pet.care.strikes = 0; break;
    case 'good': if (pet) { pet.care.goodDays++; checkUnlocks(pet); } break;
    case 'toys': save.unlocks = TOYS.map((t) => t.id); renderToys(); break;
    case 'reset': clearSave(); clock.reset(); location.reload(); return;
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
  const entry = { x0: e.clientX, y0: e.clientY, t0: performance.now(), hist: [] };
  if (state === 'raising' && toyMode === 'balls') {
    balls.toss(camera, hit ? hit.point : ray.intersectPlane(floorPlane, new THREE.Vector3()) || new THREE.Vector3());
    return;
  }
  if (state === 'raising' && toyMode === 'freeze') {
    const target = hit ? hit.point : ray.intersectPlane(floorPlane, new THREE.Vector3());
    if (target) freezer.beam(camera, target);
    if (hit && !hit.blob.frozen) {
      if (hit.blob.care.asleep) toast(`Shh… ${hit.blob.pet?.name || 'they'} is sleeping. 💤`, 2.5);
      else { freezer.freeze(hit.blob); for (const [id, p] of pointers) if (p.blob === hit.blob) pointers.delete(id); }
    }
    return;
  }
  if (state === 'raising' && toyMode === 'feather') {
    entry.feather = true;
    pointers.set(e.pointerId, entry);
    moveFeather(e.clientX, e.clientY);
    if (hit) tickle(hit.blob, hit.point);
    return;
  }
  if (hit && hit.blob.frozen) { freezer.crack(hit.blob); return; }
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
    // dropped into its bed: tuck in
    // let go over its bed (judged by the ground under your finger): tuck in
    const bed = bedOf(b.pet);
    const under = setRay(e).intersectPlane(floorPlane, new THREE.Vector3());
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

// Sleeping blobs snuggle into their bed; blobs chasing a thrown stick run to it.
function goalForces() {
  for (const b of world.blobs) {
    if (b.frozen || b.grabs.length) continue;
    let goal = null, k = 0;
    const bed = bedOf(b.pet);
    if (b.care.asleep && bed) { goal = bed.pos; k = 30; }
    else if (b.fetchT > 0 && stick && !stick.held) { goal = stick.pos; k = 9; }
    if (!goal) continue;
    const dx = goal.x - b.c.x, dz = goal.z - b.c.z, d = Math.hypot(dx, dz);
    if (d < 0.05) continue;
    const pull = Math.min(d, 1.2) * k;
    b.extA.x += (dx / d) * pull - b.v.x * 4;
    b.extA.z += (dz / d) * pull - b.v.z * 4;
  }
}

function updateToys(dt, t) {
  const live = world.blobs;
  stick?.update(dt, live, toyHit);
  balls.update(dt, live, toyHit);
  freezer.update(dt, live);
  for (const b of live) {
    // little hops on the way to bed or the stick
    const bed = bedOf(b.pet);
    const goal = b.care.asleep && bed ? bed.pos : b.fetchT > 0 && stick ? stick.pos : null;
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
  for (const g of world.eggs) if (g.state !== 'puff') world.obstacles.push(g.obstacle);
  for (const bx of world.boxes) if (bx.solid) world.obstacles.push(bx.obstacle);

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
  get boxes() { return world.boxes; },
  reset: resetRun,
};
