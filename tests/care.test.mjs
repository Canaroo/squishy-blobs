// Unit tests for the care rules, with a fake clock. Run: node --test tests/care.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCare, update, status, feed, tuck, schedule, dayStart, at, HOUR, MIN } from '../js/care.js';

const D = new Date(2027, 2, 10).getTime(); // a Wednesday, local midnight
const t = (h, m = 0, day = 0) => at(D, (day * 24 + h) * 60 + m);

function hatchAt(ms) { return newCare(ms); }
function perfectDay(care, sleep, day) {
  const sc = schedule(sleep, dayStart(t(12, 0, day)));
  for (const cp of sc.checkpoints) {
    if (cp.kind === 'meal') assert.equal(feed(care, sleep, cp.open + 10 * MIN, 'berry').meal !== null, true);
    else assert.equal(tuck(care, sleep, cp.open + 10 * MIN).ok, true);
  }
}

test('regular schedule windows', () => {
  const sc = schedule('regular', D);
  const [b, l, d, bed] = sc.checkpoints;
  assert.equal(b.open, t(7, 30)); // breakfast can't open before waking (7:30)
  assert.equal(b.close, t(10));
  assert.equal(l.open, t(11, 30));
  assert.equal(d.close, t(21)); // dinner closes at bedtime
  assert.equal(bed.open, t(21));
  assert.equal(bed.close, t(23));
  assert.equal(sc.wake, t(7, 30, 1));
});

test('night owl bedtime runs past midnight', () => {
  const sc = schedule('owl', D);
  const bed = sc.checkpoints[3];
  assert.equal(bed.open, t(23));
  assert.equal(bed.close, t(1, 0, 1));
  assert.equal(sc.wake, t(9, 0, 1));
});

test('feeding in a window counts as the meal; outside is a snack', () => {
  const care = hatchAt(t(8));
  const r = feed(care, 'regular', t(9), 'berry', { likes: ['berry'] });
  assert.equal(r.meal, 'Breakfast');
  assert.equal(r.liked, true);
  const s = feed(care, 'regular', t(10, 30), 'pepper', { dislikes: ['pepper'] });
  assert.equal(s.snack, true);
  assert.equal(s.disliked, true);
});

test('a missed meal is one strike; newborn grace skips windows closing right after hatch', () => {
  const care = hatchAt(t(9, 30)); // breakfast closes at 10:00, inside the 60-minute grace
  update(care, 'regular', t(11));
  assert.equal(care.strikes, 0);
  const ev = update(care, 'regular', t(15));
  assert.equal(care.strikes, 1);
  assert.deepEqual(ev.map((e) => e.type), ['missed']);
  assert.equal(ev[0].cp.label, 'Lunch');
});

test('tucking in on time meets bedtime and the blob wakes next morning', () => {
  const care = hatchAt(t(7));
  feed(care, 'regular', t(8), 'berry');
  feed(care, 'regular', t(12), 'berry');
  feed(care, 'regular', t(18), 'berry');
  const r = tuck(care, 'regular', t(21, 30));
  assert.deepEqual(r, { ok: true, kind: 'night', onTime: true, key: schedule('regular', D).checkpoints[3].key });
  assert.equal(status(care, 'regular', t(2, 0, 1)).asleep, true);
  assert.equal(feed(care, 'regular', t(3, 0, 1), 'berry').reason, 'asleep');
  const ev = update(care, 'regular', t(8, 0, 1));
  assert.ok(ev.some((e) => e.type === 'wake'));
  assert.ok(ev.some((e) => e.type === 'goodDay'));
  assert.equal(care.day, 2);
  assert.equal(status(care, 'regular', t(8, 0, 1)).asleep, false);
});

test('missing bedtime gives a strike and the blob falls asleep grumpy', () => {
  const care = hatchAt(t(7));
  perfectDayExceptBed();
  function perfectDayExceptBed() {
    feed(care, 'regular', t(8), 'berry');
    feed(care, 'regular', t(12), 'berry');
    feed(care, 'regular', t(18), 'berry');
  }
  const ev = update(care, 'regular', t(23, 30));
  assert.deepEqual(ev.map((e) => e.type), ['missed', 'autoSleep']);
  assert.equal(care.sleep.grumpy, true);
  const morning = update(care, 'regular', t(8, 0, 1));
  assert.equal(morning.find((e) => e.type === 'wake').grumpy, true);
});

test('a perfect day heals one strike', () => {
  const care = hatchAt(t(7));
  update(care, 'regular', t(15)); // missed breakfast and lunch
  assert.equal(care.strikes, 2);
  update(care, 'regular', t(16));
  feed(care, 'regular', t(18), 'berry');
  tuck(care, 'regular', t(21, 15));
  update(care, 'regular', t(8, 0, 1));
  assert.equal(care.strikes, 2, 'a day with misses does not heal');
  perfectDay(care, 'regular', 1);
  const ev = update(care, 'regular', t(8, 0, 2));
  assert.ok(ev.some((e) => e.type === 'heal'));
  assert.equal(care.strikes, 1);
});

test('three strikes and the blob poofs; nothing after that counts', () => {
  const care = hatchAt(t(7));
  const ev = update(care, 'regular', t(12, 0, 3)); // away for days
  assert.equal(care.strikes, 3);
  assert.equal(ev.at(-1).type, 'poof');
  assert.equal(care.poofedAt, t(21)); // breakfast, lunch and dinner missed on day one
});

test('coming back after time away replays the misses in order', () => {
  const care = hatchAt(t(7));
  feed(care, 'regular', t(8), 'berry');
  const ev = update(care, 'regular', t(21, 30));
  assert.deepEqual(ev.filter((e) => e.type === 'missed').map((e) => e.cp.label), ['Lunch', 'Dinner']);
  assert.equal(status(care, 'regular', t(21, 30)).sleepy, true);
});

test('warnings start 30 minutes before a window closes', () => {
  const care = hatchAt(t(7));
  assert.equal(status(care, 'regular', t(9, 20)).warn, false);
  assert.equal(status(care, 'regular', t(9, 35)).warn, true);
  assert.equal(status(care, 'regular', t(9, 35)).urgent.label, 'Breakfast');
});

test('nappers can nap; skipping it only costs mood', () => {
  const care = hatchAt(t(7));
  feed(care, 'napper', t(8, 30), 'berry');
  feed(care, 'napper', t(12), 'berry');
  assert.equal(status(care, 'napper', t(13, 10)).napTime, true);
  const mood = care.mood;
  const ev = update(care, 'napper', t(15));
  assert.ok(ev.some((e) => e.type === 'crankyNoNap'));
  assert.equal(care.strikes, 0);
  assert.ok(care.mood < mood);
  const care2 = hatchAt(t(7));
  assert.equal(tuck(care2, 'napper', t(13, 10)).kind, 'nap');
  assert.equal(status(care2, 'napper', t(14)).napping, true);
  update(care2, 'napper', t(14, 40));
  assert.equal(care2.sleep, null);
});

test('night owl tucked after midnight still counts', () => {
  const care = hatchAt(t(9, 30));
  feed(care, 'owl', t(10), 'berry');
  feed(care, 'owl', t(14), 'berry');
  feed(care, 'owl', t(19), 'berry');
  const r = tuck(care, 'owl', t(0, 30, 1));
  assert.equal(r.onTime, true);
  const ev = update(care, 'owl', t(9, 30, 1));
  assert.equal(care.strikes, 0);
  assert.ok(ev.some((e) => e.type === 'goodDay'));
});

test('late tuck-in after the window still puts it to bed (strike already given)', () => {
  const care = hatchAt(t(7));
  feed(care, 'regular', t(8), 'berry');
  feed(care, 'regular', t(12), 'berry');
  feed(care, 'regular', t(18), 'berry');
  update(care, 'regular', t(23, 30));
  assert.equal(care.strikes, 1);
  care.sleep = null; // pretend it was poked awake
  const r = tuck(care, 'regular', t(23, 45));
  assert.equal(r.ok, true);
  assert.equal(r.onTime, false);
});

test('daylight saving day still has sensible windows', () => {
  // US spring-forward 2027-03-14; in any zone the schedule must stay ordered.
  const day = new Date(2027, 2, 14).getTime();
  const sc = schedule('regular', day);
  for (const cp of sc.checkpoints) assert.ok(cp.close > cp.open);
  assert.ok(sc.wake > sc.checkpoints[3].close);
  assert.ok(sc.wake - day > 20 * HOUR);
});
