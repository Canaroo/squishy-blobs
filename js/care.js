// Care rules: meals, sleep, strikes, healing and catching up after time away.
// Pure logic with no three.js or DOM, so it runs (and is unit-tested) in Node.
//
// Times are epoch milliseconds of *game* time (real time, or sped up in fast mode).
// Day boundaries and clock times use the phone's local time zone.

export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;

export const FOODS = {
  berry: { emoji: '🍓', name: 'Berry' },
  bean: { emoji: '🍬', name: 'Jelly bean' },
  cloud: { emoji: '☁️', name: 'Cloud puff' },
  honey: { emoji: '🍯', name: 'Honey drop' },
  leaf: { emoji: '🥬', name: 'Crunchy leaf' },
  ice: { emoji: '🧊', name: 'Ice pop' },
  cookie: { emoji: '🍪', name: 'Cookie' },
  pepper: { emoji: '🌶️', name: 'Spicy pepper' },
};

// Minutes after midnight. `shift` moves the meal windows; bedtime windows last BED_WINDOW.
export const SLEEP = {
  early: { label: 'Early bird', bed: 19 * 60 + 30, wake: 6 * 60, shift: -60 },
  regular: { label: 'Regular', bed: 21 * 60, wake: 7 * 60 + 30, shift: 0 },
  owl: { label: 'Night owl', bed: 23 * 60, wake: 9 * 60, shift: 60 },
  napper: { label: 'Napper', bed: 21 * 60, wake: 8 * 60, shift: 0, nap: [13 * 60, 14 * 60 + 30] },
  earlyNapper: { label: 'Early bird + nap', bed: 19 * 60 + 30, wake: 6 * 60, shift: -60, nap: [12 * 60 + 30, 13 * 60 + 30] },
};

export const MEALS = [
  { id: 'breakfast', label: 'Breakfast', start: 6 * 60, end: 10 * 60 },
  { id: 'lunch', label: 'Lunch', start: 11 * 60 + 30, end: 14 * 60 + 30 },
  { id: 'dinner', label: 'Dinner', start: 17 * 60, end: 21 * 60 },
];

export const BED_WINDOW = 120; // minutes to tuck in after bedtime starts
export const WARN_BEFORE = 30 * MIN; // nudge this long before a window closes
export const NEWBORN_GRACE = 60 * MIN; // checkpoints closing this soon after hatching don't count
export const MAX_STRIKES = 3;

// ---------- calendar helpers (local time) ----------
export function dayStart(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
function addDays(dayMs, n) {
  const d = new Date(dayMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}
// `minutes` may exceed 1440 (after midnight); Date handles DST and overflow.
export function at(dayMs, minutes) {
  const d = new Date(dayMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, minutes).getTime();
}
export function dayKey(dayMs) {
  const d = new Date(dayMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function minutesOfDay(ms) {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}
export function formatClock(ms) {
  const d = new Date(ms);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ap = h < 12 ? 'am' : 'pm';
  h = h % 12 || 12;
  return `${h}:${m}${ap}`;
}
export function formatMinutes(mins) {
  return formatClock(at(dayStart(Date.now()), mins));
}
export function formatDuration(ms) {
  const m = Math.max(1, Math.round(ms / MIN));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

// ---------- schedule for one calendar day ----------
export function schedule(sleepId, dayMs) {
  const s = SLEEP[sleepId] || SLEEP.regular;
  const key = dayKey(dayMs);
  const cps = MEALS.map((m) => {
    const open = Math.max(m.start + s.shift, s.wake);
    const close = Math.min(m.end + s.shift, s.bed);
    return { key: `${key}:${m.id}`, kind: 'meal', meal: m.id, label: m.label, open: at(dayMs, open), close: at(dayMs, close) };
  });
  cps.push({ key: `${key}:bed`, kind: 'bed', label: 'Bedtime', open: at(dayMs, s.bed), close: at(dayMs, s.bed + BED_WINDOW) });
  return {
    day: dayMs,
    key,
    checkpoints: cps,
    // waking up the morning after this day's bedtime
    wake: at(dayMs, s.wake + 1440),
    nap: s.nap ? { open: at(dayMs, s.nap[0]), close: at(dayMs, s.nap[1]), key: `${key}:nap` } : null,
  };
}

// ---------- blob care state ----------
export function newCare(now) {
  return {
    hatchedAt: now,
    resolvedUntil: now,
    strikes: 0,
    met: {}, // checkpoint key -> true
    napped: {}, // day key -> true
    sleep: null, // { from, until, nap, grumpy }
    day: 1,
    mood: 70,
    goodDays: 0,
    poofedAt: null,
  };
}

const clampMood = (m) => Math.max(0, Math.min(100, m));

function counts(care, cp) {
  return cp.close >= care.hatchedAt + NEWBORN_GRACE;
}

// Advance the care state to `now`, resolving every checkpoint, wake-up and nap that has passed.
// Returns the events in time order (for reactions and the "while you were away" summary).
export function update(care, sleepId, now) {
  const events = [];
  if (care.poofedAt || now <= care.resolvedUntil) return events;
  const ticks = [];
  for (let d = addDays(dayStart(care.resolvedUntil), -1); d <= dayStart(now); d = addDays(d, 1)) {
    const sc = schedule(sleepId, d);
    for (const cp of sc.checkpoints) ticks.push({ t: cp.close, kind: 'close', cp });
    ticks.push({ t: sc.wake, kind: 'wake', sc });
    if (sc.nap) ticks.push({ t: sc.nap.close, kind: 'napEnd', sc });
  }
  ticks.sort((a, b) => a.t - b.t);
  for (const tk of ticks) {
    if (tk.t <= care.resolvedUntil || tk.t > now) continue;
    if (tk.kind === 'close') {
      const { cp } = tk;
      if (care.met[cp.key] || !counts(care, cp)) continue;
      care.strikes++;
      care.mood = clampMood(care.mood - 15);
      events.push({ type: 'missed', at: tk.t, cp: { key: cp.key, kind: cp.kind, label: cp.label }, strikes: care.strikes });
      if (cp.kind === 'bed') {
        const wake = schedule(sleepId, dayStart(cp.open)).wake;
        care.sleep = { from: tk.t, until: wake, nap: false, grumpy: true };
        events.push({ type: 'autoSleep', at: tk.t });
      }
      if (care.strikes >= MAX_STRIKES) {
        care.poofedAt = tk.t;
        events.push({ type: 'poof', at: tk.t });
        care.resolvedUntil = now;
        return events;
      }
    } else if (tk.kind === 'wake') {
      if (care.sleep && care.sleep.until <= tk.t + 1) {
        events.push({ type: 'wake', at: tk.t, grumpy: !!care.sleep.grumpy });
        care.sleep = null;
      }
      // Only nights the blob lived through from bedtime on start a new day.
      if (tk.sc.checkpoints[3].open <= care.hatchedAt) continue;
      care.day++;
      // judge the day that just ended
      const sc = tk.sc;
      const relevant = sc.checkpoints.filter((cp) => counts(care, cp));
      const met = relevant.filter((cp) => care.met[cp.key]).length;
      if (relevant.length && met === relevant.length) {
        care.goodDays++;
        care.mood = clampMood(care.mood + 10);
        if (care.strikes > 0) {
          care.strikes--;
          events.push({ type: 'heal', at: tk.t, strikes: care.strikes });
        }
        events.push({ type: 'goodDay', at: tk.t, day: care.day });
      }
      events.push({ type: 'newDay', at: tk.t, day: care.day, met, of: relevant.length });
    } else if (tk.kind === 'napEnd') {
      if (tk.t <= care.hatchedAt + NEWBORN_GRACE) continue;
      if (care.sleep && care.sleep.nap) {
        care.sleep = null;
        events.push({ type: 'wake', at: tk.t, nap: true });
      } else if (!care.napped[tk.sc.key]) {
        care.mood = clampMood(care.mood - 10);
        events.push({ type: 'crankyNoNap', at: tk.t });
      }
    }
  }
  // a sleep that ended between ticks (e.g. a nap tucked late)
  if (care.sleep && care.sleep.until <= now) {
    events.push({ type: 'wake', at: care.sleep.until, nap: !!care.sleep.nap });
    care.sleep = null;
  }
  care.resolvedUntil = now;
  return events;
}

function windowsAround(sleepId, now) {
  const d = dayStart(now);
  return [schedule(sleepId, addDays(d, -1)), schedule(sleepId, d), schedule(sleepId, addDays(d, 1))];
}

export function isAsleep(care, now) {
  return !!(care.sleep && now < care.sleep.until);
}

// What the blob needs right now, for the UI.
export function status(care, sleepId, now) {
  const scs = windowsAround(sleepId, now);
  const asleep = isAsleep(care, now);
  let meal = null, bed = null, nap = null, night = false, nextMeal = null, nextBed = null;
  for (const sc of scs) {
    for (const cp of sc.checkpoints) {
      const open = cp.open <= now && now < cp.close;
      if (cp.kind === 'meal') {
        if (open && !care.met[cp.key]) meal = cp;
        if (cp.open > now && (!nextMeal || cp.open < nextMeal.open)) nextMeal = cp;
      } else {
        if (open && !care.met[cp.key]) bed = cp;
        if (cp.open > now && (!nextBed || cp.open < nextBed.open)) nextBed = cp;
        if (cp.open <= now && now < sc.wake) night = true;
      }
    }
    if (sc.nap && sc.nap.open <= now && now < sc.nap.close && !care.napped[sc.key]) nap = sc.nap;
  }
  const urgent = [meal, bed].filter(Boolean).sort((a, b) => a.close - b.close)[0] || null;
  return {
    asleep,
    napping: asleep && !!care.sleep?.nap,
    hungry: !!meal && !asleep,
    meal,
    sleepy: (!!bed || night) && !asleep,
    bed,
    night,
    napTime: !!nap && !asleep,
    nextMeal,
    nextBed,
    urgent,
    warn: !!urgent && urgent.close - now <= WARN_BEFORE && !(urgent.kind === 'meal' && asleep),
    strikes: care.strikes,
    day: care.day,
    mood: care.mood,
    poofed: !!care.poofedAt,
  };
}

// Feed one food. Returns what happened so the game can react.
export function feed(care, sleepId, now, foodId, prefs = {}) {
  update(care, sleepId, now);
  if (care.poofedAt) return { ok: false, reason: 'gone' };
  if (isAsleep(care, now)) return { ok: false, reason: 'asleep' };
  const st = status(care, sleepId, now);
  const liked = (prefs.likes || []).includes(foodId);
  const disliked = (prefs.dislikes || []).includes(foodId);
  let meal = null, mealKey = null;
  if (st.meal) {
    care.met[st.meal.key] = true;
    meal = st.meal.label;
    mealKey = st.meal.key;
    care.mood = clampMood(care.mood + 5);
  }
  care.mood = clampMood(care.mood + (liked ? 8 : disliked ? -8 : 2));
  return { ok: true, meal, mealKey, snack: !meal, liked, disliked };
}

// Tuck in for the night (or for a nap).
export function tuck(care, sleepId, now) {
  update(care, sleepId, now);
  if (care.poofedAt) return { ok: false, reason: 'gone' };
  if (isAsleep(care, now)) return { ok: false, reason: 'asleep' };
  const scs = windowsAround(sleepId, now);
  for (const sc of scs) {
    const bed = sc.checkpoints.find((c) => c.kind === 'bed');
    if (bed.open <= now && now < sc.wake) {
      const onTime = now < bed.close;
      if (onTime) care.met[bed.key] = true;
      care.sleep = { from: now, until: sc.wake, nap: false, grumpy: false };
      care.mood = clampMood(care.mood + (onTime ? 5 : 0));
      return { ok: true, kind: 'night', onTime, key: bed.key };
    }
  }
  for (const sc of scs) {
    if (sc.nap && sc.nap.open <= now && now < sc.nap.close && !care.napped[sc.key]) {
      care.napped[sc.key] = true;
      care.sleep = { from: now, until: sc.nap.close, nap: true, grumpy: false };
      care.mood = clampMood(care.mood + 5);
      return { ok: true, kind: 'nap' };
    }
  }
  return { ok: false, reason: 'notSleepy' };
}

export function nudgeMood(care, delta) {
  care.mood = clampMood(care.mood + delta);
}
