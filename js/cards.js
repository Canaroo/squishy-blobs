// Trio cards: when a family can be saved, what a card holds, and the shelf in localStorage.
// The rules are pure (no three.js or DOM) so they are unit-tested in Node.

export const CARD_AFTER = 24 * 60 * 60 * 1000; // the trio must spend one full day together
const KEY = 'squishy.cards';

const hasBestie = (run) => run.pets.some((p) => p.bestie);
export const isTrio = (run) => !!run && run.pets.length === 3 && hasBestie(run);

// Game time (ms) left until the card can be made, or 0 when it is ready. null if not a trio.
export function cardWait(run, now) {
  if (!isTrio(run) || run.trioSince == null) return null;
  return Math.max(0, run.trioSince + CARD_AFTER - now);
}
export const cardReady = (run, now) => cardWait(run, now) === 0;

const copy = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

// pets: the three pets (with care/growth). types: typeId -> { color, color2, species }.
export function makeCard({ pets, types, hearts, foil, now, portrait, id }) {
  return {
    id: id || 'c' + now.toString(36),
    madeAt: now,
    days: Math.max(...pets.map((p) => p.care?.day || 1)),
    hearts,
    foil: !!foil,
    portrait: portrait || null,
    blobs: pets.map((p) => {
      const t = types[p.typeId] || {};
      return {
        typeId: p.typeId,
        name: p.name,
        pronoun: p.pronoun,
        species: p.bestie ? `Bestie ${t.species}` : t.species,
        color: p.bestie?.color || t.color,
        color2: p.bestie?.color2 || t.color2,
        growth: copy(p.growth),
        bestie: p.bestie ? { ...copy(p.bestie), parents: [] } : null,
      };
    }),
  };
}

export const cardTitle = (card) => card.blobs.map((b) => b.name.toUpperCase()).join(' · ');

// Pets for the playground, rebuilt from a card (no care: they have no needs there).
export function playPets(card) {
  return card.blobs.map((b, i) => ({
    id: `play-${card.id}-${i}`,
    typeId: b.typeId,
    name: b.name,
    pronoun: b.pronoun,
    growth: copy(b.growth),
    bestie: copy(b.bestie),
  }));
}

// ---------- the shelf (this phone only) ----------
export function loadCards() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export function saveCards(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false; // storage full
  }
}
export function clearCards() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
