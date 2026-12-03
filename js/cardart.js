// Draws a trio card onto a canvas: used on the shelf, on the playground floor and for "Save image".
import { TRAITS, QUIRKS } from './growth.js';

export const CARD_W = 600, CARD_H = 900;
const FONT = '"Nunito", "Baloo 2", system-ui, -apple-system, "Segoe UI", sans-serif';

function loadImage(src) {
  return new Promise((res) => {
    if (!src) return res(null);
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function fit(g, text, max, size, weight = 900) {
  let s = size;
  do { g.font = `${weight} ${s}px ${FONT}`; s -= 1; } while (g.measureText(text).width > max && s > 10);
}

export async function drawCard(card) {
  const c = document.createElement('canvas');
  c.width = CARD_W;
  c.height = CARD_H;
  const g = c.getContext('2d');
  const cols = card.blobs.map((b) => b.color);

  // border: a gradient through the three blobs' colours
  const bg = g.createLinearGradient(0, 0, CARD_W, CARD_H);
  cols.forEach((col, i) => bg.addColorStop(i / Math.max(1, cols.length - 1), col));
  rr(g, 0, 0, CARD_W, CARD_H, 44);
  g.fillStyle = bg;
  g.fill();
  rr(g, 18, 18, CARD_W - 36, CARD_H - 36, 30);
  g.fillStyle = '#fffaf3';
  g.fill();

  // title
  g.fillStyle = '#3b2236';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const title = card.blobs.map((b) => b.name.toUpperCase()).join(' · ');
  fit(g, (card.foil ? '✦ ' : '') + title + (card.foil ? ' ✦' : ''), CARD_W - 80, 38);
  g.fillText((card.foil ? '✦ ' : '') + title + (card.foil ? ' ✦' : ''), CARD_W / 2, 66);

  // portrait
  const px = 42, py = 102, pw = CARD_W - 84, ph = Math.round(pw * 0.75);
  g.save();
  rr(g, px, py, pw, ph, 22);
  g.clip();
  const img = await loadImage(card.portrait);
  if (img) g.drawImage(img, px, py, pw, ph);
  else {
    const sky = g.createLinearGradient(0, py, 0, py + ph);
    sky.addColorStop(0, '#bfe8ff');
    sky.addColorStop(0.6, '#e6f8ff');
    sky.addColorStop(0.61, '#8fd36b');
    sky.addColorStop(1, '#6dbf4f');
    g.fillStyle = sky;
    g.fillRect(px, py, pw, ph);
    card.blobs.forEach((b, i) => {
      const r = b.bestie ? 44 : 64;
      g.fillStyle = b.color;
      g.beginPath();
      g.ellipse(px + pw * (0.25 + i * 0.25), py + ph * 0.72 - r * 0.6, r, r * 0.85, 0, 0, 7);
      g.fill();
    });
  }
  g.restore();
  g.lineWidth = 6;
  g.strokeStyle = '#ffffff';
  rr(g, px, py, pw, ph, 22);
  g.stroke();

  // hearts and days
  let y = py + ph + 46;
  g.font = `900 30px ${FONT}`;
  g.textAlign = 'left';
  g.fillText('💗'.repeat(card.hearts) + '🤍'.repeat(Math.max(0, 5 - card.hearts)), px, y);
  g.textAlign = 'right';
  g.font = `800 26px ${FONT}`;
  g.fillStyle = '#6b4a63';
  g.fillText(`raised ${card.days} day${card.days === 1 ? '' : 's'}`, px + pw, y);

  // one row per blob: colour dot, name, traits (or quirks)
  y += 30;
  for (const b of card.blobs) {
    y += 52;
    g.fillStyle = b.color;
    g.beginPath();
    g.arc(px + 16, y, 15, 0, 7);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.stroke();
    g.textAlign = 'left';
    g.fillStyle = '#3b2236';
    fit(g, b.name, 170, 30);
    g.fillText(b.name, px + 42, y);
    const tr = b.growth?.traits?.length ? b.growth.traits.map((t) => `${TRAITS[t].emoji} ${TRAITS[t].name}`)
      : (b.growth?.quirks || []).slice(0, 2).map((q) => `${QUIRKS[q].emoji} ${QUIRKS[q].name}`);
    const line = tr.length ? tr.join(' · ') : b.species || '';
    g.fillStyle = '#6b4a63';
    fit(g, line, pw - 230, 22, 700);
    g.textAlign = 'right';
    g.fillText(line, px + pw, y);
  }

  // date
  g.textAlign = 'center';
  g.fillStyle = '#9a7b91';
  g.font = `800 22px ${FONT}`;
  g.fillText(new Date(card.madeAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) + ' · Squishy Blobs', CARD_W / 2, CARD_H - 52);

  // foil shine for a run with no strikes
  if (card.foil) {
    g.save();
    rr(g, 0, 0, CARD_W, CARD_H, 44);
    g.clip();
    g.globalCompositeOperation = 'overlay';
    const sh = g.createLinearGradient(0, 0, CARD_W, CARD_H);
    ['#ff9ad5', '#fff59a', '#9affc7', '#9ad8ff', '#d39aff', '#ff9ad5'].forEach((col, i) => sh.addColorStop(i / 5, col));
    g.globalAlpha = 0.45;
    g.fillStyle = sh;
    g.fillRect(0, 0, CARD_W, CARD_H);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.18;
    for (let i = -CARD_H; i < CARD_W; i += 140) {
      g.beginPath();
      g.moveTo(i, CARD_H);
      g.lineTo(i + CARD_H * 0.6, 0);
      g.lineTo(i + CARD_H * 0.6 + 40, 0);
      g.lineTo(i + 40, CARD_H);
      g.fillStyle = '#ffffff';
      g.fill();
    }
    g.restore();
  }
  return c;
}

// Share the card as a PNG (the phone's share sheet where available, otherwise a download).
export async function shareCard(card) {
  const c = await drawCard(card);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const name = card.blobs.map((b) => b.name).join('-').replace(/[^\w-]+/g, '') + '-card.png';
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'My Squishy Blobs card' }); return 'shared'; } catch { /* cancelled */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return 'downloaded';
}
