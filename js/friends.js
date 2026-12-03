// Friendship between two blobs: compatibility, points with daily caps, hearts, and the Bestie.
// Pure logic with no three.js or DOM, so it runs (and is unit-tested) in Node.

export const POINTS_PER_HEART = 100;
export const MAX_HEARTS = 5;
export const DAILY_CAP = 120; // most points two blobs can earn in one day

// How each kind of moment counts. `cap` is the most it can add in a day.
export const RULES = {
  awake: { pts: 1, cap: 30, label: 'Awake together (per minute)' },
  boop: { pts: 5, cap: 25, label: 'Gentle boop' },
  meal: { pts: 10, label: 'Both fed a favourite at the same meal' },
  tuck: { pts: 10, label: 'Both tucked in on time' },
  snuggle: { pts: 10, label: 'Asleep at the same time' },
  fling: { pts: -10, label: 'Flung hard into each other' },
  strike: { pts: -15, label: 'A missed meal or bedtime' },
};

// What each species is like to be around.
export const VIBES = {
  wibble: ['wobbly', 'silly', 'social'],
  boing: ['bouncy', 'loud', 'social'],
  mochi: ['calm', 'sleepy', 'cuddly'],
  goo: ['messy', 'silly', 'calm'],
  puff: ['jumpy', 'shy', 'bouncy'],
  zing: ['tidy', 'loud', 'sparkly'],
  twins: ['social', 'silly', 'messy'],
  peep: ['shy', 'calm', 'tidy'],
};
const CLASHES = [['calm', 'loud'], ['shy', 'loud'], ['tidy', 'messy'], ['sleepy', 'bouncy'], ['sleepy', 'jumpy']];
const VIBE_LIKES = {
  wobbly: 'wobbling in sync', silly: 'silly chases', social: 'lots of company', bouncy: 'bounce contests',
  loud: 'making noise', calm: 'lazy afternoons', sleepy: 'naps side by side', cuddly: 'squish-hugs',
  messy: 'rolling in the grass', jumpy: 'surprise hops', shy: 'quiet corners', tidy: 'a neat ranch',
  sparkly: 'shiny things',
};
// Traits that get on well together.
const TRAIT_PAIRS = [['daredevil', 'thrill'], ['cuddly', 'cuddly'], ['foodie', 'foodie'], ['ticklish', 'cuddly']];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// a, b: { typeId, sleep, likes: [foodIds], traits: [traitIds] }
export function compatibility(a, b) {
  const va = VIBES[a.typeId] || [], vb = VIBES[b.typeId] || [];
  const shared = va.filter((v) => vb.includes(v));
  const clashes = CLASHES.filter(([x, y]) => (va.includes(x) && vb.includes(y)) || (va.includes(y) && vb.includes(x)));
  const foods = (a.likes || []).filter((f) => (b.likes || []).includes(f));
  const ta = a.traits || [], tb = b.traits || [];
  const traitHits = TRAIT_PAIRS.filter(([x, y]) => (ta.includes(x) && tb.includes(y)) || (ta.includes(y) && tb.includes(x))).length
    + ta.filter((t) => tb.includes(t) && !TRAIT_PAIRS.some(([x, y]) => x === t && y === t)).length;
  let m = 1 + shared.length * 0.06 - clashes.length * 0.08;
  if (a.sleep === b.sleep) m += 0.05;
  m += foods.length * 0.04 + traitHits * 0.04;
  return { mult: Math.round(clamp(m, 0.75, 1.25) * 100) / 100, shared, clashes, foods, traitHits };
}

export function newFriendship(aId, bId) {
  return { a: aId, b: bId, points: 0, day: null, today: {}, done: [], bestie: false };
}

export const hearts = (fr) => Math.min(MAX_HEARTS, Math.floor(Math.max(0, fr.points) / POINTS_PER_HEART));

// Add points for one moment. `amount` is how many (minutes for `awake`). `key` makes a moment
// count once only (e.g. one meal). Returns { gained, before, after } in hearts.
export function addPoints(fr, kind, { day, mult = 1, amount = 1, key = null } = {}) {
  const rule = RULES[kind];
  const before = hearts(fr);
  if (!rule) return { gained: 0, before, after: before };
  if (key) {
    if (fr.done.includes(key)) return { gained: 0, before, after: before };
    fr.done.push(key);
    if (fr.done.length > 30) fr.done.shift();
  }
  if (fr.day !== day) { fr.day = day; fr.today = {}; }
  let gained = rule.pts * amount;
  if (gained > 0) {
    if (rule.cap) gained = Math.min(gained, rule.cap - (fr.today[kind] || 0));
    fr.today[kind] = (fr.today[kind] || 0) + Math.max(0, gained);
    gained *= mult;
    gained = Math.min(gained, DAILY_CAP - (fr.today.total || 0));
    gained = Math.max(0, gained);
    fr.today.total = (fr.today.total || 0) + gained;
  }
  fr.points = Math.max(0, fr.points + gained);
  return { gained, before, after: hearts(fr) };
}

// Words for the friendship panel.
export function describe(a, b, names = ['A', 'B']) {
  const c = compatibility(a, b);
  const likes = c.shared.map((v) => VIBE_LIKES[v]);
  if (c.foods.length) likes.push('the same favourite foods');
  if (!likes.length) likes.push('getting to know each other');
  const bugs = c.clashes.map(([x, y]) => {
    const loud = (VIBES[a.typeId] || []).includes(y) ? names[0] : names[1]; // the one with the louder vibe
    const quiet = loud === names[0] ? names[1] : names[0];
    return `${quiet} finds ${loud} a bit too ${y === 'loud' ? 'noisy' : y === 'messy' ? 'messy' : y === 'bouncy' || y === 'jumpy' ? 'bouncy' : y}`;
  });
  bugs.push('being flung into each other', 'missed meals or bedtimes');
  const tips = ['Feed both a favourite food at the same meal', 'Tuck them in on time on the same night', 'Nudge one gently into the other for a boop'];
  if (a.sleep !== b.sleep) tips.push('Their bedtimes differ, so plan the evening');
  return { mult: c.mult, likes, bugs, tips };
}

// ---------- the Bestie ----------
const hex = (c) => c.replace('#', '').padStart(6, '0');
function toHsl(c) {
  const n = parseInt(hex(c), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}
function fromHsl({ h, s, l }) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return '#' + ((f(0) << 16) | (f(8) << 8) | f(4)).toString(16).padStart(6, '0');
}
// Blend two colours by going round the colour wheel (so pink + teal makes purple, not grey).
export function blendColor(c1, c2, t = 0.5) {
  const a = toHsl(c1), b = toHsl(c2);
  if (!a.s || !b.s) {
    const s = a.s ? a : b.s ? b : null;
    return fromHsl({ h: s ? s.h : 0, s: (a.s + b.s) * 0.5, l: a.l * (1 - t) + b.l * t });
  }
  let dh = b.h - a.h;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  // a little softer than either parent, so blends look pastel rather than neon
  return fromHsl({ h: (a.h + dh * t + 360) % 360, s: Math.min(0.85, Math.max(a.s, b.s)), l: Math.min(0.8, Math.max(0.55, a.l * (1 - t) + b.l * t)) });
}

export function blendName(n1, n2) {
  const a = n1.slice(0, Math.ceil(n1.length / 2));
  const b = n2.slice(Math.floor(n2.length / 2)).toLowerCase();
  return (a + b).slice(0, 12);
}

// parents: two { typeId, name, color, color2, sleep, likes }. Returns the Bestie's recipe:
// body and main trick from one parent, poke trick from the other, colours blended, a schedule
// picked from the two, and one favourite food from each.
export function makeBestie(p1, p2, rand = Math.random) {
  const [body, other] = rand() < 0.5 ? [p1, p2] : [p2, p1];
  const likes = [...new Set([p1.likes[0], p2.likes[0]])];
  return {
    typeId: body.typeId,
    trickFrom: other.typeId,
    name: blendName(p1.name, p2.name),
    color: blendColor(p1.color, p2.color),
    color2: blendColor(p1.color2, p2.color2),
    sleep: rand() < 0.5 ? p1.sleep : p2.sleep,
    likes,
    size: 2 / 3,
  };
}
