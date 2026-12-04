// What blobs say in their word bubbles. They start in baby talk and talk more as they grow up:
// new words come with the days, with their traits, and with best friends. Pure logic (no DOM),
// so it is unit-tested in Node.

// Talking stages, by day of care.
export const STAGES = [
  { id: 'baby', from: 1, name: 'Baby talk' },
  { id: 'toddler', from: 3, name: 'First words' },
  { id: 'kid', from: 6, name: 'Sentences' },
];
export function stageOf(day = 1) {
  let s = STAGES[0];
  for (const x of STAGES) if (day >= x.from) s = x;
  return s.id;
}

// {name} is the blob, {friend} a friend's name, {food} a favourite food.
export const LINES = {
  hungry: {
    baby: ['nom?', 'nom nom!', 'mmh?', 'ba-ba!'],
    toddler: ['me hungy!', 'tummy go grr', 'snack pls?', 'want {food}!'],
    kid: ['My tummy is rumbling!', 'Is it dinner time yet?', 'I could really go for some {food}…', 'Feed me, please! 🥺'],
  },
  sleepy: {
    baby: ['nnn…', 'ba… yawn', 'mimi?'],
    toddler: ['sleepy time…', 'eyes heavy', 'bed now?'],
    kid: ["I can barely keep my eyes open…", 'Is it bedtime? I think it is bedtime.', 'Tuck me in?'],
  },
  sad: {
    baby: ['wah…', 'mm…', 'boo…'],
    toddler: ['me sad', 'no fun…', 'hug pls?'],
    kid: ["I'm not feeling great…", 'Could we have a better day tomorrow?', 'I missed you…'],
  },
  grumpy: {
    baby: ['hmph!', 'bah!'],
    toddler: ['no poke!', 'me sleeping!'],
    kid: ['Hey! I was sleeping!', 'Five more minutes…', 'Rude!'],
  },
  happy: {
    baby: ['ba!', 'goo!', 'hehe', 'bwee!', 'uwu'],
    toddler: ['me happy!', 'yay yay!', 'play play!', 'love you!'],
    kid: ['Today is a good day!', 'I love it here!', "You're my favourite!", 'Wheee!', 'Life is squishy and good.'],
  },
  bored: {
    baby: ['hmm…', 'mm?', 'ba?'],
    toddler: ['bored…', 'play now?', 'TV time?'],
    kid: ["I'm so bored…", 'Maybe I will watch some TV.', 'Is there anything to do?'],
  },
  liked: {
    baby: ['nomnom!', 'mmmm!', 'yum!'],
    toddler: ['yummy {food}!', 'more more!', 'best snack!'],
    kid: ['That was delicious!', '{food}! My favourite!', 'Thank you, that hit the spot!'],
  },
  disliked: {
    baby: ['bleh!', 'pfft!', 'ew…'],
    toddler: ['no like!', 'yucky!'],
    kid: ['Ew, not that one…', 'I would rather have {food}.', 'Do I have to?'],
  },
  fling: {
    baby: ['wheee!', 'aaah!'],
    toddler: ['again! again!', 'me fly!'],
    kid: ["I'm flying!", 'That was a lot!', 'Woah, where am I?'],
  },
  poke: {
    baby: ['hehe!', 'boop!', 'ba!'],
    toddler: ['tickle!', 'boop boop!', 'hi hi!'],
    kid: ['Hey, that tickles!', 'Boop to you too!', 'Hi there!'],
  },
  wheel: {
    baby: ['go go!', 'zoom!', 'wee!'],
    toddler: ['me fast!', 'run run run!', 'zoomy!'],
    kid: ['Look how fast I am!', 'Just one more lap!', 'Feel the burn!'],
  },
  wheelDone: {
    baby: ['pant pant', 'phew!'],
    toddler: ['me tired', 'all done!'],
    kid: ['Phew, that was a good run!', 'I need a sip of water.'],
  },
  tv: {
    baby: ['ooh…', 'pretty!', 'ba-ba!'],
    toddler: ['TV! TV!', 'my show!', 'shh, watching'],
    kid: ['Ooh, this is my favourite show!', 'Just one more episode…', 'No spoilers!'],
  },
  goHome: {
    baby: ['home?', 'bye-bye!'],
    toddler: ['going home', 'couch time'],
    kid: ["I'm heading inside.", 'Time to relax indoors.'],
  },
  goOut: {
    baby: ['out!', 'go go!'],
    toddler: ['play outside!', 'sunny time!'],
    kid: ["Let's go play outside!", 'Fresh air time!'],
  },
  night: {
    baby: ['nini…', 'mimi…'],
    toddler: ['night night', 'sleep tight'],
    kid: ['Good night!', 'Sweet dreams, everyone.'],
  },
  morning: {
    baby: ['ba!', 'up up!'],
    toddler: ['morning!', 'me awake!'],
    kid: ['Good morning!', 'What a lovely morning!', 'I slept so well!'],
  },
  grumpyMorning: {
    baby: ['mmph…', 'wah…'],
    toddler: ['no morning…', 'too early'],
    kid: ['Ugh, I did not sleep well.', 'Who made it morning?'],
  },
  friend: {
    baby: ['{friend}!', 'ba {friend}!'],
    toddler: ['hi {friend}!', '{friend} play?', 'me love {friend}'],
    kid: ['{friend}! Want to play?', "You're my best friend, {friend}!", 'Race you, {friend}!'],
  },
  friendReply: {
    baby: ['ba!', 'hehe!'],
    toddler: ['yes yes!', 'me too!'],
    kid: ['You bet!', 'Always!', "You're on!"],
  },
};

// Extra lines that unlock with traits (any stage after baby talk).
export const TRAIT_LINES = {
  daredevil: { fling: ['Higher!', 'Do it again, faster!'], happy: ['Throw me!'], wheel: ['Max speed!'] },
  ticklish: { poke: ['Hahaha, stop it!', 'Eek, tickly!'] },
  cuddly: { happy: ['Hug time?', 'Squish me!'], friend: ['Squish-hug, {friend}!'] },
  foodie: { hungry: ['I dream of {food}.'], liked: ['Chef’s kiss!'], happy: ['Is it snack o’clock?'] },
  independent: { happy: ['I like my own space.'], bored: ['I can entertain myself.'] },
  thrill: { fling: ['Best ride ever!'], wheel: ['Faster, faster!'] },
};

const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

// All lines a blob can say for a mood right now.
export function linesFor(mood, { day = 1, traits = [] } = {}) {
  const set = LINES[mood];
  if (!set) return [];
  const st = stageOf(day);
  const out = [...set[st]];
  // a grown-up blob still says the cutest baby-ish things now and then
  if (st === 'kid') out.push(...set.toddler.slice(0, 1));
  if (st !== 'baby') for (const t of traits) out.push(...(TRAIT_LINES[t]?.[mood] || []));
  return out;
}

// Pick a line, never the same as the last one. vars: { name, friend, food }.
export function pickLine(mood, { day = 1, traits = [], vars = {}, last = null, rand = Math.random } = {}) {
  let list = linesFor(mood, { day, traits });
  if (!vars.friend) list = list.filter((l) => !l.includes('{friend}'));
  if (!vars.food) list = list.filter((l) => !l.includes('{food}'));
  if (!list.length) return null;
  const fresh = list.length > 1 ? list.filter((l) => fill(l, vars) !== last) : list;
  return fill(fresh[Math.floor(rand() * fresh.length)], vars);
}

// How many different things a blob can say now (shown on the card sheet).
export function vocabulary({ day = 1, traits = [] } = {}) {
  const all = new Set();
  for (const m of Object.keys(LINES)) for (const l of linesFor(m, { day, traits })) all.add(l);
  return all.size;
}
