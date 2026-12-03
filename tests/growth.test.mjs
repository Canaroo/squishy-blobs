// Unit tests for growing up and friendship. Run: node --test tests/growth.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGrowth, fixGrowth, grow, fullyGrown, tune, shouldGrow, notePlay, learnTraits, CAPS, TRAITS } from '../js/growth.js';
import { compatibility, newFriendship, addPoints, hearts, makeBestie, blendColor, blendName, describe, DAILY_CAP } from '../js/friends.js';
import { newCare, update, feed, tuck, schedule, dayStart, at, MIN } from '../js/care.js';

const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };

test('a day grows with every checkpoint or all but one', () => {
  assert.equal(shouldGrow(4, 4), true);
  assert.equal(shouldGrow(3, 4), true);
  assert.equal(shouldGrow(2, 4), false);
  assert.equal(shouldGrow(1, 1), true);
  assert.equal(shouldGrow(0, 0), false);
});

test('growth steps rotate and stop at the caps', () => {
  const g = newGrowth();
  const first = [grow(g, seq(0)).stat, grow(g, seq(0)).stat, grow(g, seq(0)).stat];
  assert.deepEqual(first, ['size', 'quirk', 'bounce']);
  let n = 3;
  while (grow(g)) n++;
  assert.equal(n, CAPS.size + CAPS.bounce + CAPS.wobble + CAPS.quirks);
  assert.equal(g.size, 5);
  assert.equal(g.quirks.length, 4);
  assert.equal(new Set(g.quirks).size, 4);
  assert.equal(fullyGrown(g), true);
  assert.equal(grow(g), null);
});

test('tuning: +25% size, +0.15 bounce and less damping at most', () => {
  const base = { radius: 0.6, bounce: 0.5, damp: 2, floorK: 400 };
  const g = newGrowth();
  while (grow(g)) { /* grow up */ }
  const t = tune(base, g);
  assert.ok(Math.abs(t.radius - 0.75) < 1e-9);
  assert.ok(Math.abs(t.bounce - 0.65) < 1e-9);
  assert.ok(t.damp < base.damp && t.damp > 0);
  assert.ok(t.floorC > 0);
  const t0 = tune(base, newGrowth());
  assert.equal(t0.radius, 0.6);
  assert.ok(t0.floorC > t.floorC); // bouncier means less floor damping
});

test('traits come from play, only from day 2, at most three', () => {
  const g = newGrowth();
  notePlay(g, 'poke', 50);
  notePlay(g, 'fling', 30);
  notePlay(g, 'liked', 6);
  notePlay(g, 'hold', 16);
  assert.deepEqual(learnTraits(g, 1), []);
  const got = learnTraits(g, 2);
  assert.equal(got.length, 3);
  assert.equal(got[0], 'daredevil'); // strongest relative to its need
  assert.deepEqual(learnTraits(g, 3), []);
  assert.ok(g.traits.every((t) => TRAITS[t]));
});

test('old saves get the missing growth fields', () => {
  const g = fixGrowth({ steps: 2, size: 1, play: { poke: 3 } });
  assert.equal(g.bounce, 0);
  assert.equal(g.play.fling, 0);
  assert.equal(g.play.poke, 3);
  assert.deepEqual(fixGrowth(null), newGrowth());
});

test('newDay reports how many checkpoints were met', () => {
  const D = new Date(2027, 2, 10).getTime();
  const care = newCare(at(D, 7 * 60));
  const sc = schedule('regular', D);
  feed(care, 'regular', sc.checkpoints[0].open + 10 * MIN, 'berry');
  feed(care, 'regular', sc.checkpoints[1].open + 10 * MIN, 'berry');
  const tk = tuck(care, 'regular', sc.checkpoints[3].open + 10 * MIN);
  assert.equal(tk.key, sc.checkpoints[3].key);
  const ev = update(care, 'regular', sc.wake + MIN);
  const nd = ev.find((e) => e.type === 'newDay');
  assert.equal(nd.met, 3);
  assert.equal(nd.of, 4);
  assert.equal(shouldGrow(nd.met, nd.of), true);
});

test('compatibility stays between x0.75 and x1.25', () => {
  const ids = ['wibble', 'boing', 'mochi', 'goo', 'puff', 'zing', 'twins', 'peep'];
  for (const a of ids) for (const b of ids) {
    const m = compatibility({ typeId: a, sleep: 'regular', likes: ['berry', 'bean'], traits: ['cuddly'] },
      { typeId: b, sleep: 'regular', likes: ['berry', 'bean'], traits: ['cuddly'] }).mult;
    assert.ok(m >= 0.75 && m <= 1.25, `${a}+${b} = ${m}`);
  }
  const calm = compatibility({ typeId: 'mochi', sleep: 'napper', likes: ['cloud'] }, { typeId: 'boing', sleep: 'early', likes: ['cookie'] });
  const pals = compatibility({ typeId: 'wibble', sleep: 'regular', likes: ['berry'] }, { typeId: 'twins', sleep: 'regular', likes: ['berry'] });
  assert.ok(calm.mult < 1 && pals.mult > 1);
});

test('points: daily caps per kind and overall, once-only keys, strikes', () => {
  const fr = newFriendship('a', 'b');
  assert.equal(addPoints(fr, 'awake', { day: 'd1', amount: 50 }).gained, 30); // capped at 30 a day
  assert.equal(addPoints(fr, 'awake', { day: 'd1', amount: 5 }).gained, 0);
  for (let i = 0; i < 8; i++) addPoints(fr, 'boop', { day: 'd1' });
  assert.equal(fr.today.boop, 25);
  assert.equal(addPoints(fr, 'meal', { day: 'd1', key: 'lunch' }).gained, 10);
  assert.equal(addPoints(fr, 'meal', { day: 'd1', key: 'lunch' }).gained, 0); // same meal twice
  assert.equal(fr.points, 65);
  addPoints(fr, 'tuck', { day: 'd1', key: 'bed1' });
  addPoints(fr, 'snuggle', { day: 'd1', key: 'n1' });
  addPoints(fr, 'meal', { day: 'd1', key: 'dinner' });
  addPoints(fr, 'meal', { day: 'd1', key: 'breakfast', mult: 1.25 });
  assert.ok(fr.today.total <= DAILY_CAP);
  addPoints(fr, 'meal', { day: 'd1', key: 'x', mult: 1.25 });
  assert.equal(fr.today.total, DAILY_CAP);
  const r = addPoints(fr, 'strike', { day: 'd1' });
  assert.equal(r.gained, -15);
  assert.equal(fr.points, DAILY_CAP - 15);
  addPoints(fr, 'awake', { day: 'd2', amount: 10 }); // new day, fresh caps
  assert.equal(fr.today.awake, 10);
});

test('about five days of good care fills five hearts', () => {
  const fr = newFriendship('a', 'b');
  const goodDay = (d, mult) => {
    addPoints(fr, 'awake', { day: d, amount: 30, mult });
    for (let i = 0; i < 4; i++) addPoints(fr, 'boop', { day: d, mult });
    for (const m of ['b', 'l', 'd']) addPoints(fr, 'meal', { day: d, key: d + m, mult });
    addPoints(fr, 'tuck', { day: d, key: d + 'bed', mult });
    addPoints(fr, 'snuggle', { day: d, key: d + 'sn', mult });
  };
  let days = 0;
  while (hearts(fr) < 5) goodDay('d' + days++, 1);
  assert.ok(days >= 5 && days <= 6, `took ${days} days`);
  const fast = newFriendship('a', 'b');
  let fd = 0;
  while (hearts(fast) < 5) { fd++; addPoints(fast, 'awake', { day: 'x' + fd, amount: 30, mult: 1.25 }); for (let i = 0; i < 9; i++) addPoints(fast, 'meal', { day: 'x' + fd, key: fd + 'k' + i, mult: 1.25 }); }
  assert.ok(fd >= 5, 'the daily cap keeps it to five days at best');
});

test('the Bestie blends both parents', () => {
  const a = { typeId: 'wibble', name: 'Wibble', color: '#ff0000', color2: '#ffffff', sleep: 'regular', likes: ['berry', 'bean'] };
  const b = { typeId: 'peep', name: 'Peep', color: '#0000ff', color2: '#000000', sleep: 'earlyNapper', likes: ['leaf', 'berry'] };
  const k = makeBestie(a, b, seq(0.1, 0.9));
  assert.equal(k.typeId, 'wibble');
  assert.equal(k.trickFrom, 'peep');
  assert.match(k.color, /^#[0-9a-f]{6}$/);
  { const n = parseInt(k.color.slice(1), 16); assert.ok((n >> 16) > 200 && (n & 255) > 200 && ((n >> 8) & 255) < 120, `red + blue go round the wheel to magenta: ${k.color}`); }
  assert.equal(k.sleep, 'earlyNapper');
  assert.deepEqual(k.likes, ['berry', 'leaf']);
  assert.ok(k.size > 0.6 && k.size < 0.7);
  assert.equal(blendColor('#000000', '#ffffff', 0.5), '#808080');
  const purple = blendColor('#ff3d8b', '#3ee0b0'); // pink + teal is not grey
  const n = parseInt(purple.slice(1), 16);
  assert.ok(Math.max(n >> 16, (n >> 8) & 255, n & 255) - Math.min(n >> 16, (n >> 8) & 255, n & 255) > 100, purple);
  assert.equal(blendName('Wibble', 'Boing'), 'Wibing');
  const d = describe({ typeId: 'mochi', sleep: 'napper', likes: ['cloud'] }, { typeId: 'boing', sleep: 'early', likes: ['cookie'] }, ['Mochi', 'Boing']);
  assert.ok(d.bugs.some((s) => s.includes('Mochi finds Boing')));
  assert.ok(d.tips.length >= 3);
});
