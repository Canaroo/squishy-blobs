// Growing up: one growth step each morning after a good day, plus traits learned from how you play.
// Pure logic with no three.js or DOM, so it runs (and is unit-tested) in Node.

export const CAPS = { size: 5, bounce: 4, wobble: 3, quirks: 4 };
export const SIZE_STEP = 0.05; // +5% radius per step, +25% at most
export const BOUNCE_STEP = 0.04; // +0.04 restitution per step, +0.15 at most
export const BOUNCE_MAX = 0.15;
export const WOBBLE_STEP = 0.12; // 12% less damping per step

// Little habits a blob picks up as it grows (played now and then while idle).
export const QUIRKS = {
  spin: { emoji: '🌀', name: 'Happy spin' },
  blep: { emoji: '😛', name: 'Blep' },
  giggle: { emoji: '🤭', name: 'Giggle fits' },
  dance: { emoji: '💃', name: 'Wiggle dance' },
  sneeze: { emoji: '🤧', name: 'Sneeze puffs' },
  hiccup: { emoji: '😮', name: 'Hiccups' },
  bubble: { emoji: '🫧', name: 'Snore bubbles' },
  peek: { emoji: '🙈', name: 'Peek-a-boo' },
};
export const QUIRK_IDS = Object.keys(QUIRKS);

// Traits come from what you do most with this blob. Counters are kept per blob.
//   fling: hard throws · poke: taps · hold: long holds and squeezes · liked: favourite foods eaten
//   alone: minutes awake with nobody touching it · shake: phone shakes and tilts
export const TRAITS = {
  daredevil: { emoji: '🚀', name: 'Daredevil', from: 'fling', need: 12, blurb: 'Loves being flung. Hops up for more.' },
  ticklish: { emoji: '🤭', name: 'Ticklish', from: 'poke', need: 40, blurb: 'Giggles at every poke.' },
  cuddly: { emoji: '🤗', name: 'Cuddly', from: 'hold', need: 15, blurb: 'Melts into your finger when held.' },
  foodie: { emoji: '🍰', name: 'Foodie', from: 'liked', need: 5, blurb: 'Dreams of snacks between meals.' },
  independent: { emoji: '🧭', name: 'Independent', from: 'alone', need: 240, blurb: 'Happy to explore by itself.' },
  thrill: { emoji: '🎢', name: 'Thrill-seeker', from: 'shake', need: 10, blurb: 'Cheers when you shake the phone.' },
};
export const MAX_TRAITS = 3;
export const TRAITS_FROM_DAY = 2;

export function newGrowth() {
  return {
    steps: 0,
    size: 0, bounce: 0, wobble: 0,
    quirks: [],
    play: { fling: 0, poke: 0, hold: 0, liked: 0, alone: 0, shake: 0 },
    traits: [],
  };
}

// Fill in anything an older save is missing.
export function fixGrowth(g) {
  const n = newGrowth();
  if (!g || typeof g !== 'object') return n;
  for (const k of Object.keys(n)) g[k] ??= n[k];
  for (const k of Object.keys(n.play)) g.play[k] ??= 0;
  return g;
}

// A day counts for growing when every checkpoint was met, or all but one.
export function shouldGrow(met, of) {
  return of > 0 && met >= Math.max(1, of - 1);
}

// The order growth goes in: bigger, a quirk, bouncier, bigger, wobblier, a quirk, …
const ORDER = ['size', 'quirk', 'bounce', 'size', 'wobble', 'quirk', 'bounce', 'size', 'wobble', 'quirk'];

function canGrow(g, stat) {
  if (stat === 'quirk') return g.quirks.length < CAPS.quirks;
  return g[stat] < CAPS[stat];
}

// Take one growth step. Returns { stat, quirk } or null once fully grown.
export function grow(g, rand = Math.random) {
  for (let i = 0; i < ORDER.length; i++) {
    const stat = ORDER[(g.steps + i) % ORDER.length];
    if (!canGrow(g, stat)) continue;
    g.steps++;
    if (stat === 'quirk') {
      const left = QUIRK_IDS.filter((q) => !g.quirks.includes(q));
      const quirk = left[Math.floor(rand() * left.length)];
      g.quirks.push(quirk);
      return { stat, quirk };
    }
    g[stat]++;
    return { stat };
  }
  return null;
}

export function fullyGrown(g) {
  return ['size', 'bounce', 'wobble', 'quirk'].every((s) => !canGrow(g, s));
}

// Physics tweaks for a grown blob, on top of its species numbers.
export function tune(base, g) {
  const bounce = Math.min(0.97, base.bounce + Math.min(BOUNCE_MAX, g.bounce * BOUNCE_STEP));
  return {
    radius: base.radius * (1 + g.size * SIZE_STEP),
    bounce,
    damp: base.damp * (1 - g.wobble * WOBBLE_STEP),
    floorC: floorDamping(bounce, base.floorK),
  };
}

// Spring-damper floor damping for a given bounce (same as types.js).
export function floorDamping(bounce, floorK) {
  const e = Math.max(0.02, Math.min(0.97, bounce));
  const ln = Math.log(e);
  const zeta = -ln / Math.sqrt(Math.PI * Math.PI + ln * ln);
  return 2 * zeta * Math.sqrt(floorK);
}

// Count something the player did with this blob.
export function notePlay(g, kind, n = 1) {
  if (g.play[kind] === undefined) return;
  g.play[kind] += n;
}

// Work out traits from the counters (once a blob is old enough). Keeps traits it already has,
// adds the strongest new ones, up to three. Returns the traits that were just learned.
export function learnTraits(g, day) {
  if (day < TRAITS_FROM_DAY || g.traits.length >= MAX_TRAITS) return [];
  const ready = Object.entries(TRAITS)
    .filter(([id, t]) => !g.traits.includes(id) && g.play[t.from] >= t.need)
    .sort((a, b) => g.play[b[1].from] / b[1].need - g.play[a[1].from] / a[1].need)
    .map(([id]) => id);
  const learned = ready.slice(0, MAX_TRAITS - g.traits.length);
  g.traits.push(...learned);
  return learned;
}
