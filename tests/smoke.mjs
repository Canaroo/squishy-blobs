// Browser smoke test: plays the unwrap flow, then pokes, drags, flings and squeezes every blob
// type and checks the soft bodies stay stable. Screenshots land in tests/out/.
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
await shot('0-title');

// ---- unwrap flow ----
await page.tap('#title');
await wait(2600);
check(await screen('__squishy.world.boxes.length') === 3, 'three boxes drop in');
await shot('1-boxes');
const boxPt = await screen('__squishy.project(__squishy.world.boxes[0].root.position.clone().setY(0.4))');
await page.touchscreen.tap(boxPt.x, boxPt.y);
await wait(700);
const chosen = await screen('__squishy.project(__squishy.world.boxes.find(b => b.state === "chosen").root.position.clone().setY(0.4))');
await page.touchscreen.tap(chosen.x, chosen.y);
await wait(600);
await page.touchscreen.tap(chosen.x, chosen.y);
await wait(250);
await shot('2-burst');
await wait(2500);
check(await screen('__squishy.state') === 'play', 'third tap opens the box');
check(await screen('__squishy.world.blobs.length') === 1, 'a blob pops out');
await shot('3-reveal');

// ---- every personality: poke, squeeze, drag, fling ----
await screen('document.getElementById("card").classList.remove("show")');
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

// ---- a crowd: six blobs, a shake and a floor thump ----
await screen(`__squishy.clear(); ['wibble','boing','mochi','goo','zing','peep'].forEach((id, i) => __squishy.spawn(id, (i % 3 - 1) * 1.1, i < 3 ? -0.6 : 0.8))`);
await wait(2000);
await screen('__squishy.shake(1.5)');
await wait(300);
await page.mouse.click(195, 380); // floor thump between the blobs
await wait(2500);
const crowd = await health();
check(crowd.every((h) => h.stable && h.y > 0 && Math.abs(h.x) < h.hw + 1), 'crowd of six stays stable after shake & thump');
await shot('crowd');

check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
await browser.close();
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
