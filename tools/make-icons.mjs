// Draws the app icons (a happy pink blob on a sky-blue tile) with a headless browser.
// Run: node tools/make-icons.mjs   → assets/icons/*.png
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const draw = ([size, pad]) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const s = size / 512;
  const bg = g.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, '#bfe8ff');
  bg.addColorStop(0.68, '#e6f8ff');
  bg.addColorStop(0.69, '#8fd36b');
  bg.addColorStop(1, '#6dbf4f');
  g.fillStyle = bg;
  g.fillRect(0, 0, size, size);
  g.save();
  g.translate(size / 2, size / 2);
  g.scale(s * pad, s * pad);
  g.translate(0, 40);
  // shadow
  g.fillStyle = 'rgba(40,90,30,0.25)';
  g.beginPath(); g.ellipse(0, 128, 150, 26, 0, 0, 7); g.fill();
  // body
  const body = g.createRadialGradient(-50, -70, 20, 0, 0, 210);
  body.addColorStop(0, '#ffb3d1');
  body.addColorStop(0.55, '#ff5d9e');
  body.addColorStop(1, '#e0306f');
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-170, 120);
  g.bezierCurveTo(-200, -40, -110, -170, 0, -170);
  g.bezierCurveTo(110, -170, 200, -40, 170, 120);
  g.bezierCurveTo(100, 145, -100, 145, -170, 120);
  g.fill();
  // shine
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath(); g.ellipse(-80, -100, 38, 22, -0.6, 0, 7); g.fill();
  // eyes
  for (const x of [-58, 58]) {
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, -10, 34, 40, 0, 0, 7); g.fill();
    g.fillStyle = '#2b1730'; g.beginPath(); g.ellipse(x + 6, -4, 20, 24, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 13, -14, 7, 0, 7); g.fill();
  }
  // cheeks and smile
  g.fillStyle = 'rgba(255,255,255,0.35)';
  for (const x of [-110, 110]) { g.beginPath(); g.ellipse(x, 40, 24, 14, 0, 0, 7); g.fill(); }
  g.strokeStyle = '#2b1730'; g.lineWidth = 12; g.lineCap = 'round';
  g.beginPath(); g.arc(0, 38, 34, 0.2, Math.PI - 0.2); g.stroke();
  g.restore();
  return c.toDataURL('image/png');
};

const browser = await chromium.launch();
const page = await browser.newPage();
const out = new URL('../assets/icons/', import.meta.url);
for (const [name, size, pad] of [['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['maskable-512.png', 512, 0.78], ['apple-touch-icon.png', 180, 0.92]]) {
  const url = await page.evaluate(draw, [size, pad]);
  writeFileSync(new URL(name, out), Buffer.from(url.split(',')[1], 'base64'));
  console.log('wrote', name);
}
await browser.close();
