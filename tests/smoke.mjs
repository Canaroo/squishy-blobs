// Browser smoke test: squishes every blob type and checks the soft bodies stay stable, then plays
// a care run on a fake clock: hatch, feed, bedtime, next morning, reload, three misses, poof.
// Screenshots land in tests/out/.
//   npm test            (headless, phone-sized)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../tools/serve.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });

let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failures++; };

const server = await serve(8130);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' || /unstable/.test(m.text())) errors.push(m.text()); });

const wait = (ms) => page.waitForTimeout(ms);
const screen = (expr) => page.evaluate(expr);
const shot = (name) => page.screenshot({ path: path.join(out, name + '.png') });
const blobScreen = (i, dy = 0) => screen(`(() => { const b = __squishy.world.blobs[${i}]; return __squishy.project(b.c.clone().setY(b.c.y + ${dy})); })()`);
const health = () => screen(`(() => {
  const w = __squishy.world;
  return w.blobs.map((b) => {
    let maxD = 0;
    for (let i = 0; i < b.d.length; i += 3) maxD = Math.max(maxD, Math.hypot(b.d[i], b.d[i + 1], b.d[i + 2]) / b.R);
    return { id: b.type.id, stable: b.isStable(), x: b.c.x, y: b.c.y, z: b.c.z, hw: w.halfW(b.c.z), maxD, limit: (b.type.maxStretch + 0.45) * Math.max(1, b.Rs / b.R) + 0.01 };
  });
})()`);

await page.goto('http://localhost:8130/');
await wait(1200);

// ---- every personality: poke, squeeze, drag, fling ----
for (const id of await screen('__squishy.TYPES.map(t => t.id)')) {
  await screen(`__squishy.clear(); __squishy.spawn('${id}', 0, 0.2)`);
  await wait(1500);
  let p = await blobScreen(0);
  await page.mouse.click(p.x, p.y); // poke
  await wait(250);
  p = await blobScreen(0);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down(); // squeeze & hold
  await wait(600);
  await page.mouse.move(p.x, p.y - 160, { steps: 12 }); // drag up: stretch
  await wait(150);
  if (id === 'goo' || id === 'wibble') await shot(`drag-${id}`);
  await page.mouse.move(p.x + 120, p.y - 60, { steps: 4 }); // fling sideways
  await page.mouse.up();
  await wait(1800);
  const h = (await health())[0];
  
check(errors.length === 0 && h.stable && h.y > 0 && h.y < 8 && Math.abs(h.x) < h.hw + 1 && h.maxD <= h.limit,
    `${id}: stable after poke/squeeze/drag/fling (maxD ${h.maxD.toFixed(2)}R)`);
}

// ---- special tricks ----
await screen(`__squishy.clear(); __squishy.spawn('twins', 0, 0.2)`);
await wait(1500);
let p = await blobScreen(0);
await page.mouse.click(p.x, p.y);
await wait(120);
await page.mouse.click(p.x, p.y);
await wait(400);
check(await screen('__squishy.world.blobs.length') === 2, 'twins: double-tap splits it in two');
await shot('twins-split');
let merged = false;
for (let i = 0; i < 24 && !merged; i++) { await wait(500); merged = await screen('__squishy.world.blobs.length') === 1; }
check(merged, 'twins: halves find each other and merge back');

await screen(`__squishy.clear(); __squishy.spawn('puff', 0, 0.2)`);
await wait(1500);
for (let i = 0; i < 6; i++) {
  p = await blobScreen(0);
  await page.mouse.click(p.x, p.y);
  await wait(i === 3 ? 0 : 380);
  if (i === 3) await shot('puff-inflated');
}
check(await screen('__squishy.world.blobs[0].zoom > 0'), 'puff: full puff sets it zooming');
await wait(400);
await shot('puff-zoom');

// ---- a crowd: three blobs (the most ever on screen), a shake and a floor thump ----
await screen(`__squishy.clear(); ['boing','goo','peep'].forEach((id, i) => __squishy.spawn(id, (i - 1) * 1.2, i === 1 ? -0.4 : 0.6))`);
await wait(2000);
await screen('__squishy.shake(1.5)');
await wait(300);
await page.mouse.click(195, 380); // floor thump between the blobs
await wait(2500);
const crowd = await health();
check(crowd.every((h) => h.stable && h.y > 0 && Math.abs(h.x) < h.hw + 1), 'crowd of three stays stable after shake & thump');
await shot('crowd');

// ---------- care run on a fake clock ----------
// Start the game clock at 8:00 this morning (local), so it's breakfast time for Wibble.
await screen(`(() => {
  localStorage.clear();
  const d = new Date(); d.setHours(8, 0, 0, 0);
  localStorage.setItem('squishy.clock', JSON.stringify({ speed: 1, anchorReal: Date.now(), anchorGame: d.getTime() }));
})()`);
await page.reload();
await wait(1000);
await shot('0-title');
await screen(`__squishy.forceNext('wibble')`);
await screen('__squishy.stayPut(true)'); // no wandering off on their own during the care checks
await page.tap('#title .go');
await wait(2600);
check(await screen('__squishy.world.eggs.length') === 3, 'three eggs drop in');
await shot('1-eggs');
const eggIdx = await screen(`__squishy.world.eggs.findIndex(e => e.type.id === 'wibble')`);
for (let i = 0; i < 3; i++) {
  const ep = await screen(`__squishy.project(__squishy.world.eggs[${eggIdx}].root.position.clone().setY(0.5))`);
  await page.touchscreen.tap(ep.x, ep.y);
  await wait(i === 2 ? 250 : 500);
}
await shot('2-hatch');
await wait(2600);
check(await screen('__squishy.state') === 'raising', 'third tap hatches the egg');
let eggsGone = false;
for (let i = 0; i < 16 && !eggsGone; i++) { eggsGone = await screen('__squishy.world.eggs.length') === 0; if (!eggsGone) await wait(500); }
check(eggsGone, 'the other two eggs vanish');
check(await screen('__squishy.world.blobs.length') === 1, 'one blob hatched');
check(await screen('__squishy.pets()[0].typeId') === 'wibble', 'it is the egg we picked');
check(await screen('document.getElementById("bar").classList.contains("open")'), 'blob card opens after hatching');
await shot('3-card');

// feed breakfast from the tray
check(await screen('__squishy.status().hungry'), 'hungry at breakfast');
await page.tap('#barLine'); // collapse the card
await wait(300);
await page.tap('#feedBtn', { force: true });
await wait(400);
check(await screen('document.querySelectorAll("#tray .food").length') === 4, 'tray offers four treats');
await shot('4-tray');
await page.tap('#tray .food', { force: true });
await wait(2200);
check(!(await screen('__squishy.status().hungry')), 'breakfast eaten');
await shot('5-fed');

// bedtime: tuck in
await screen(`__squishy.debug('bed')`);
await wait(1200);
check(await screen('__squishy.status().sleepy'), 'sleepy at bedtime');
check(await screen('__squishy.beds.size') === 1, 'the blob has its own bed');
// sleepy on the farm: it heads into the house by itself
const pollFor = async (expr, secs = 20) => { for (let k = 0; k < secs * 2 && !(await screen(expr)); k++) await wait(500); return screen(expr); };
check(await pollFor(`__squishy.places()[0] === 'house'`, 30), 'sleepy: walks into the house on its own');
await page.tap('#placeBtn');
await wait(1200);
check(await screen('__squishy.view') === 'house' && await screen('__squishy.world.blobs.length') === 1, 'the House button shows it indoors, by its bed');
// drag the blob into its bed to tuck it in
{
  const from = await blobScreen(0);
  const to = await screen('__squishy.project(__squishy.bedOf(__squishy.pets()[0]).pos.clone().setY(0.4))');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 25 });
  await wait(700);
  await page.mouse.up();
}
await wait(3500);
check(await screen('__squishy.status().asleep'), 'dragged into bed: tucked in and asleep');
check(await screen('__squishy.bedOf(__squishy.pets()[0]).contains(__squishy.world.blobs[0].c, 0.3)'), 'sleeps in its bed');
check(await screen('__squishy.world.blobs[0].care.asleep'), 'blob shows it is asleep');
await shot('6-night');
// missed lunch and dinner while we jumped: two strikes
check(await screen('__squishy.status().strikes') === 2, 'skipped lunch and dinner count as two strikes');

// next morning: day 2
await screen(`__squishy.debug('morning')`);
await wait(1500);
const st2 = await screen('__squishy.status()');
check(st2.day === 2 && !st2.asleep, `wakes up on day 2 (day ${st2.day})`);
await shot('7-morning');

// reload: the blob is still there
await page.reload();
await wait(1000);
await page.tap('#title .go');
await wait(1500);
check(await screen('__squishy.state') === 'raising' && await screen('__squishy.world.blobs.length') === 1, 'save restores the blob after reload');
check(await screen('__squishy.status().day') === 2, 'restored on day 2');
// the new day was saved as it happened, so a quick reload has nothing new to report
check(!(await screen('document.getElementById("dialog").classList.contains("show")')), 'no repeated away summary right after a reload');

// ---- ranch toys (out on the farm) ----
check(await screen('__squishy.view') === 'house', 'woke up indoors: the game opens in the house');
await screen(`__squishy.setView('farm'); __squishy.moveTo(0, 'farm')`);
await wait(2500);
check(await screen('__squishy.view') === 'farm' && await screen('__squishy.world.blobs.length') === 1, 'out on the farm for some toys');
await screen(`__squishy.debug('good')`);
check(await pollFor('__squishy.boxes.some(b => b.state === "idle")', 15), 'a great day brings a present');
for (let i = 0; i < 3; i++) {
  const bp = await screen('__squishy.project(__squishy.boxes[0].root.position.clone().setY(0.4))');
  await page.touchscreen.tap(bp.x, bp.y);
  await wait(450);
}
await wait(900);
check(/Bouncy balls/.test(await screen('document.querySelector("#dialog h2").textContent')), 'the present unlocks bouncy balls');
await shot('9-unlock');
await page.tap('#dialog button.ok');
check(await screen('__squishy.save.unlocks.includes("balls")'), 'balls saved as unlocked');

// stick: drop it, then fling it and the blob fetches
await page.tap('[data-toy="stick"]', { force: true });
await wait(2200);
check(!!(await screen('__squishy.stick')), 'stick drops into the pen');
for (let k = 0; k < 2 && !(await screen('__squishy.world.blobs[0].fetchT > 0')); k++) { // one retry: a slow frame can eat the fling
  await wait(k * 1500);
  const sp = await screen('__squishy.project(__squishy.stick.pos)');
  await page.mouse.move(sp.x, sp.y);
  await page.mouse.down();
  await page.mouse.move(sp.x + 10, sp.y - 20, { steps: 4 });
  await page.mouse.move(sp.x + 90, sp.y - 200, { steps: 4 });
  await page.mouse.up();
  await wait(200);
}
check(await screen('__squishy.world.blobs[0].fetchT > 0'), 'throwing the stick starts a game of fetch');
await wait(2500);
await shot('10-fetch');

// bouncy balls
await page.tap('[data-toy="balls"]', { force: true });
for (let i = 0; i < 3; i++) { const bp = await blobScreen(0); await page.touchscreen.tap(bp.x, bp.y); await wait(250); }
check(await screen('__squishy.balls.list.length') >= 3, 'tapping tosses bouncy balls');
await wait(1500);
await shot('11-balls');

// freeze ray (cheat it unlocked), then crack the ice
await screen(`__squishy.debug('toys')`);
await page.tap('[data-toy="freeze"]', { force: true });
{ const bp = await blobScreen(0); await page.touchscreen.tap(bp.x, bp.y); }
await wait(400);
check(await screen('__squishy.world.blobs[0].frozen > 0'), 'freeze ray freezes the blob');
await shot('12-frozen');
await page.tap('[data-toy="freeze"]', { force: true }); // back to hands
for (let i = 0; i < 3; i++) { const bp = await blobScreen(0); await page.touchscreen.tap(bp.x, bp.y); await wait(250); }
check(!(await screen('__squishy.world.blobs[0].frozen > 0')), 'three taps crack the ice');

// tickle feather
await page.tap('[data-toy="feather"]', { force: true });
{
  const bp = await blobScreen(0);
  await page.mouse.move(bp.x - 40, bp.y);
  await page.mouse.down();
  for (let i = 0; i < 6; i++) await page.mouse.move(bp.x + (i % 2 ? 40 : -40), bp.y + 5, { steps: 5 });
  await page.mouse.up();
}
await page.tap('[data-toy="feather"]', { force: true });
check(await screen('__squishy.toyMode') === 'hand', 'toys switch back to hands');
await wait(1500);
const hh = (await health())[0];
check(hh.stable && hh.y > 0, 'blob is fine after all the toys');

// one more miss: breakfast goes by, the blob floats away
await screen(`(() => { const s = __squishy.status(); __squishy.jumpTo(s.meal ? s.meal.close + 60000 : s.nextMeal.close + 60000); })()`);
await wait(3000);
check(await screen('document.getElementById("dialog").classList.contains("show")'), 'poof dialog appears after the third strike');
check(/floated away/.test(await screen('document.querySelector("#dialog h2").textContent')), 'poof is worded gently');
check(await screen('__squishy.world.blobs.length') === 0, 'blob is gone');
await shot('8-poof');
await page.tap('#dialog button.ok');
await wait(2600);
check(await screen('__squishy.state') === 'eggs' && await screen('__squishy.world.eggs.length') === 3, 'start over brings three new eggs');

// ---- reset button: warns, then back to the start screen ----
for (let i = 0; i < 3; i++) {
  const ep = await screen(`__squishy.project(__squishy.world.eggs[0].root.position.clone().setY(0.5))`);
  await page.touchscreen.tap(ep.x, ep.y);
  await wait(500);
}
await wait(2500);
await page.tap('#barLine');
await page.tap('#reset');
await wait(300);
check(await screen('document.getElementById("dialog").classList.contains("show")'), 'reset asks before starting over');
await shot('13-reset');
await page.tap('#dialog button.cancel');
await wait(300);
check(await screen('__squishy.state') === 'raising' && await screen('__squishy.world.blobs.length') === 1, 'cancel keeps the blob');
await page.tap('#reset');
await wait(300);
await page.tap('#dialog button.ok');
await wait(1200);
check(await screen('__squishy.state') === 'title' && !(await screen('document.getElementById("title").classList.contains("hide")')), 'reset goes back to the start screen');
await page.tap('#title .go');
await wait(2600);
check(await screen('__squishy.world.eggs.length') === 3, 'new eggs to choose from after reset');
check(await screen('__squishy.save.unlocks.includes("balls")'), 'unlocked toys are kept after reset');

// ---- stage 2b: growing up, a friend on day 4, hearts and the Bestie ----
for (let i = 0; i < 3; i++) {
  const ep = await screen(`__squishy.project(__squishy.world.eggs[0].root.position.clone().setY(0.5))`);
  await page.touchscreen.tap(ep.x, ep.y);
  await wait(500);
}
await wait(2500);
if (await screen('document.getElementById("bar").classList.contains("open")')) await page.tap('#barLine');
const r0 = await screen('__squishy.world.blobs[0].R');
await screen(`__squishy.debug('grow')`);
await wait(1500);
check(await screen('__squishy.world.blobs[0].R') > r0 * 1.04, 'growing makes the blob bigger');
check(await screen('__squishy.pets()[0].growth.steps') === 1, 'growth is saved on the pet');
await screen(`__squishy.debug('day4')`);
check(await pollFor(`__squishy.boxes.some((b) => b.toy === 'friend' && b.state === 'idle')`), 'day 4 brings a shiny present');
for (let i = 0; i < 3; i++) {
  const bp = await screen(`__squishy.project(__squishy.boxes.find((b) => b.toy === 'friend').root.position.clone().setY(0.4))`);
  await page.touchscreen.tap(bp.x, bp.y);
  await wait(500);
}
check(await pollFor('__squishy.pets().length === 2'), 'three taps: a second blob joins');
check(await screen('new Set(__squishy.pets().map((p) => p.typeId)).size === 2'), 'the new friend is a different species');
check(await screen('__squishy.friends().length === 1 && __squishy.hearts() === 0'), 'they start as friends with no hearts');
await wait(1200);
await shot('14-friend');
await page.tap('#dialog button.ok');
await wait(400);
check(await screen('document.querySelectorAll("#barTabs .tab").length === 2'), 'the card shows a chip for each blob');
await page.tap('#barTabs .tab:first-child');
check(await screen('__squishy.current() === __squishy.pets()[0]'), 'tapping a chip switches the card');
for (let i = 0; i < 4; i++) await screen(`__squishy.debug('heart')`);
check(await screen('__squishy.hearts()') === 4, 'hearts go up');
await page.tap('#barLine');
await wait(500);
check(await screen('!!document.querySelector("#sheet .friend")'), 'the card has a friendship panel');
await shot('15-hearts');
await page.tap('#barLine');
await screen(`__squishy.debug('heart')`);
check(await pollFor(`__squishy.bubble?.state === 'float'`), 'five hearts: a glowing bubble floats out');
await shot('16-bubble');
for (let i = 0; i < 3; i++) {
  const bp = await screen(`__squishy.project(__squishy.bubble.root.position)`);
  await page.touchscreen.tap(bp.x, bp.y);
  await wait(450);
}
check(await pollFor('__squishy.pets().length === 3'), 'three taps on the bubble hatch the Bestie');
check(await screen('!!__squishy.pets()[2].bestie && __squishy.world.blobs.length === 3'), 'the Bestie is the third blob');
check(await screen('__squishy.world.blobs[2].R < __squishy.world.blobs[1].R'), 'the Bestie is smaller');
await wait(1500);
await shot('17-bestie');
await page.tap('#dialog button.ok');
await page.reload();
await wait(1200);
await page.tap('#title .go');
await wait(3000);
check(await screen('__squishy.pets().length === 3 && __squishy.world.blobs.length === 3'), 'all three blobs come back after a reload');
check(await screen('__squishy.hearts()') === 5, 'hearts are saved');
const trio = await health();
check(trio.every((h) => h.stable && h.y > 0), 'all three blobs are stable');
await shot('18-trio');

// ---- stage 3: the trio card, the shelf and the playground ----
await screen(`__squishy.debug('card')`);
check(await pollFor(`document.body.classList.contains('cardReady')`, 10), 'a day together: the card button appears');
await page.tap('#cardBtn', { force: true });
await wait(400);
await page.tap('#dialog button.ok');
check(await pollFor(`document.getElementById('shelf').classList.contains('show')`, 30), 'photo taken: the shelf opens');
await wait(1500);
check(await screen('__squishy.cards().length') === 1, 'the card is saved');
check(await screen('(__squishy.cards()[0].portrait || "").length') > 5000, 'the card has a photo of the trio');
check(await screen('__squishy.cards()[0].blobs.length === 3 && __squishy.cards()[0].hearts === 5'), 'the card keeps all three blobs and their hearts');
check(await screen('__squishy.state') === 'gone' && await screen('__squishy.world.blobs.length') === 0, 'making a card ends the run');
await shot('19-shelf');
await page.tap('.tcard');
await wait(800);
check(await screen('document.querySelector(".tcard").classList.contains("flip")'), 'tapping a card flips it to its stats');
check((await screen('__squishy.cardImage(0)')).length > 20000, 'the card can be saved as an image');
await page.tap('.tcard [data-act=play]');
check(await pollFor('!!__squishy.playCard', 10), 'Play opens the playground with the card on the floor');
await wait(1200);
const cardAt = () => screen(`(() => { const r = __squishy.playCard; return __squishy.project(__squishy.world.camera.position.clone().set(r.x, 0, r.z)); })()`);
for (let k = 0; k < 3; k++) {
  const c = await cardAt();
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + (k - 1) * 90, c.y - 200, { steps: 8 });
  await wait(150);
  await page.mouse.up();
  await wait(700);
}
check(await screen('__squishy.world.blobs.length') === 3, 'drag all three blobs off the card');
check(await screen('__squishy.world.blobs.every((b) => !b.care.hungry && !b.care.asleep)'), 'playground blobs have no needs');
await wait(1500);
await shot('20-playground');
{
  const bp = await screen('__squishy.project(__squishy.world.blobs[0].c)');
  const c = await cardAt();
  await page.mouse.move(bp.x, bp.y);
  await page.mouse.down();
  await page.mouse.move(c.x, c.y, { steps: 10 });
  await wait(300);
  await page.mouse.up();
  await wait(600);
}
check(await screen('__squishy.world.blobs.length') === 2, 'dropping a blob on the card puts it away');
await page.tap('#homeBtn');
await wait(2800);
check(await screen('__squishy.state') === 'eggs' && await screen('__squishy.world.eggs.length') === 3, 'after the card, leaving the playground brings three new eggs');
// visiting the playground mid-run leaves the live blob waiting
for (let i = 0; i < 3; i++) {
  const ep = await screen(`__squishy.project(__squishy.world.eggs[0].root.position.clone().setY(0.5))`);
  await page.touchscreen.tap(ep.x, ep.y);
  await wait(500);
}
await pollFor(`__squishy.state === 'raising'`, 10);
await wait(1800);
if (await screen('document.getElementById("bar").classList.contains("open")')) await page.tap('#barLine');
await page.tap('#shelfBtn');
await wait(600);
await page.tap('.tcard');
await wait(700);
await page.tap('.tcard [data-act=play]');
await pollFor('!!__squishy.playCard', 10);
await page.tap('#homeBtn');
await wait(2500);
check(await screen('__squishy.state') === 'raising' && await screen('__squishy.pets().length === 1 && __squishy.world.blobs.length === 1'), 'the live blob is waiting after the playground');


// ---- the house, the hamster wheel and word bubbles ----
check(await screen('__squishy.view') === 'farm', 'the run starts on the farm');
{
  const cp = await screen('__squishy.project(__squishy.cottageSpot())');
  await page.touchscreen.tap(cp.x, cp.y);
  await wait(1200);
}
check(await screen('__squishy.view') === 'house', 'tapping the cottage goes into the house');
check(await screen('__squishy.world.blobs.length') === 0 && /outside/.test(await screen('document.getElementById("barName").textContent')), 'the blob stays outside, and its card says so');
await shot('21-house');
await page.tap('#placeBtn');
await wait(1200);
check(await screen('__squishy.view') === 'farm' && await screen('__squishy.world.blobs.length') === 1, 'the Farm button goes back out');
{
  const from = await blobScreen(0);
  const to = await screen('__squishy.project(__squishy.wheelSpot().setY(0.4))');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await wait(500);
  await page.mouse.up();
}
check(await pollFor('!!__squishy.wheelRunner', 5), 'dropped into the hamster wheel: it starts running');
await wait(2500);
const runner = (await health())[0];
check(runner.stable && Math.hypot(runner.x - (await screen('__squishy.wheelSpot().x')), runner.z - (await screen('__squishy.wheelSpot().z'))) < 0.5, 'runs inside the wheel and stays stable');
await shot('22-wheel');
await screen(`__squishy.say(0, 'happy')`);
await wait(300);
check(await screen('document.querySelectorAll("#floats .say").length') >= 1 && (await screen('__squishy.sayings()')).every((t) => t && !t.includes('{')), 'blobs say things in word bubbles');
await page.tap('#barLine');
await wait(400);
check(/Baby talk|First words|Sentences/.test(await screen('document.getElementById("sheet").textContent')), 'the card shows how the blob talks');
await page.tap('#barLine');
await wait(300);
// carry the blob through the farm gate: you both go inside
{
  const from = await blobScreen(0);
  const to = await screen('__squishy.project(__squishy.doorSpot().setY(0.3))');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await wait(500);
  await page.mouse.up();
}
await wait(1200);
check(await screen('__squishy.view') === 'house' && await screen('__squishy.places()[0]') === 'house' && await screen('__squishy.world.blobs.length') === 1, 'carried through the gate into the house');
await screen('__squishy.watchTv(0)');
check(await pollFor('__squishy.tvOn', 15), 'on the couch: the TV comes on');
await wait(800);
await shot('23-tv');
await screen(`__squishy.moveTo(0, 'farm')`);
check(await pollFor(`__squishy.places()[0] === 'farm'`, 15), 'walks out through the door to the farm');
await page.reload();
await wait(1200);
await page.tap('#title .go');
await wait(2000);
check(await screen('__squishy.view') === 'farm' && await screen('__squishy.world.blobs.length') === 1, 'where each blob is, is saved');

check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
await browser.close();
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
