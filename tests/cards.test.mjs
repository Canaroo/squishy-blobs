// Unit tests for trio cards. Run: node --test tests/cards.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardWait, cardReady, isTrio, makeCard, cardTitle, playPets, CARD_AFTER } from '../js/cards.js';
import { newGrowth } from '../js/growth.js';

const pet = (id, typeId, extra = {}) => ({ id, typeId, name: typeId[0].toUpperCase() + typeId.slice(1), pronoun: 'they', care: { day: 5 }, growth: newGrowth(), ...extra });
const types = { wibble: { color: '#ff3d8b', color2: '#ffc2dc', species: 'Jelly Wobbler' }, boing: { color: '#ffb300', color2: '#ff6a00', species: 'Rubber Bouncer' } };

test('a card is ready once the trio has spent a full day together', () => {
  const run = { pets: [pet('a', 'wibble'), pet('b', 'boing')], trioSince: null };
  assert.equal(isTrio(run), false);
  assert.equal(cardWait(run, 0), null);
  run.pets.push(pet('c', 'wibble', { bestie: { color: '#808080', color2: '#fff', size: 2 / 3 } }));
  assert.equal(isTrio(run), true);
  run.trioSince = 1000;
  assert.equal(cardWait(run, 1000), CARD_AFTER);
  assert.equal(cardReady(run, 1000 + CARD_AFTER - 1), false);
  assert.equal(cardReady(run, 1000 + CARD_AFTER), true);
  assert.equal(isTrio({ pets: [pet('a', 'wibble'), pet('b', 'boing'), pet('c', 'boing')] }), false); // no Bestie
});

test('a card keeps names, colours, growth and the Bestie, as copies', () => {
  const p = [pet('a', 'wibble'), pet('b', 'boing'), pet('c', 'wibble', { name: 'Wiboing', bestie: { color: '#808080', color2: '#ffffff', size: 2 / 3, trickFrom: 'boing', parents: ['a', 'b'] } })];
  p[0].growth.size = 2;
  p[0].care.day = 11;
  const card = makeCard({ pets: p, types, hearts: 5, foil: true, now: 1234567, portrait: 'data:x' });
  assert.equal(card.days, 11);
  assert.equal(card.foil, true);
  assert.equal(card.blobs[2].color, '#808080');
  assert.equal(card.blobs[2].species, 'Bestie Jelly Wobbler');
  assert.equal(card.blobs[1].color, '#ffb300');
  assert.equal(card.blobs[0].growth.size, 2);
  p[0].growth.size = 4;
  assert.equal(card.blobs[0].growth.size, 2, 'growth is copied, not shared');
  assert.equal(cardTitle(card), 'WIBBLE · BOING · WIBOING');
  const pp = playPets(card);
  assert.equal(pp.length, 3);
  assert.equal(new Set(pp.map((x) => x.id)).size, 3);
  assert.equal(pp[2].bestie.trickFrom, 'boing');
  assert.equal(pp[0].care, undefined, 'playground blobs have no needs');
});
