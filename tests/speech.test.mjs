import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageOf, linesFor, pickLine, vocabulary, LINES } from '../js/speech.js';

test('talking grows with the days', () => {
  assert.equal(stageOf(1), 'baby');
  assert.equal(stageOf(3), 'toddler');
  assert.equal(stageOf(9), 'kid');
  assert.ok(vocabulary({ day: 1 }) < vocabulary({ day: 3 }));
  assert.ok(vocabulary({ day: 3 }) < vocabulary({ day: 6 }));
});

test('every mood has lines for every stage', () => {
  for (const [mood, set] of Object.entries(LINES)) {
    for (const st of ['baby', 'toddler', 'kid']) assert.ok(set[st]?.length, `${mood}/${st}`);
  }
});

test('traits add lines, but not in baby talk', () => {
  const base = linesFor('fling', { day: 6 }).length;
  assert.ok(linesFor('fling', { day: 6, traits: ['daredevil'] }).length > base);
  assert.equal(linesFor('fling', { day: 1, traits: ['daredevil'] }).length, linesFor('fling', { day: 1 }).length);
  assert.ok(vocabulary({ day: 6, traits: ['foodie'] }) > vocabulary({ day: 6 }));
});

test('pickLine fills names, skips lines it cannot fill, and does not repeat', () => {
  const l = pickLine('friend', { day: 6, vars: { friend: 'Mochi' }, rand: () => 0 });
  assert.match(l, /Mochi/);
  for (let i = 0; i < 20; i++) assert.doesNotMatch(pickLine('hungry', { day: 6 }), /\{/);
  assert.equal(pickLine('friend', { day: 6 }), null); // every friend line needs a name
  const seq = [0, 0];
  const first = pickLine('happy', { day: 1, rand: () => seq.shift() ?? 0 });
  const second = pickLine('happy', { day: 1, last: first, rand: () => 0 });
  assert.notEqual(first, second);
});
