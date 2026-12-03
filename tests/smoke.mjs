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
    return { id: b.type.id, stable: b.isStable(), x: b.c.x, y: b.c.y, z: b.c.z, hw: w.halfW(b.c.z), maxD, limit: b.type.maxStretch + 0.45 };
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
await page.tap('#sleepBtn', { force: true });
await wait(2500);
check(await screen('__squishy.status().asleep'), 'tucked in and asleep');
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

// one more miss: breakfast goes by, the blob floats away
await screen(`(() => { const s = __squishy.status(); __squishy.jumpTo(s.meal ? s.meal.close + 60000 : s.nextMeal.close + 60000); })()`);
await wait(3000);
check(await screen('document.getElementById("dialog").classList.contains("show")'), 'poof dialog appears after the third strike');
check(/floated away/.test(await screen('document.querySelector("#dialog h2").textContent')), 'poof is worded gently');
check(await screen('__squishy.world.blobs.length') === 0, 'blob is gone');
await shot('8-poof');
await page.tap('#dialog button');
await wait(2600);
check(await screen('__squishy.state') === 'eggs' && await screen('__squishy.world.eggs.length') === 3, 'start over brings three new eggs');

check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
await browser.close();
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
