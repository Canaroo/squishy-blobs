// Versioned save in localStorage (this phone only).
import { fixGrowth } from './growth.js';
const KEY = 'squishy.save';
const VERSION = 1;

export function blankSave() {
  return {
    version: VERSION,
    run: { phase: 'eggs', eggs: null, pets: [], friends: [] },
    settings: { muted: false },
    unlocks: ['stick'], // toys unlocked so far (kept between runs)
    gifts: [], // toys waiting in a present
  };
}

export function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return blankSave();
    return migrate(raw);
  } catch {
    return blankSave();
  }
}

function migrate(s) {
  // v1 is the first version; future versions upgrade older saves here.
  if (s.version !== VERSION) return blankSave();
  s.run ??= { phase: 'eggs', eggs: null, pets: [] };
  s.run.pets ??= [];
  s.settings ??= { muted: false };
  s.unlocks ??= ['stick'];
  s.gifts ??= [];
  // stage 2b: growth per pet, friendships, the day-4 friend and the Bestie
  for (const p of s.run.pets) p.growth = fixGrowth(p.growth);
  s.run.friends ??= [];
  s.run.friendGiven ??= s.run.pets.length > 1;
  s.run.bestieGiven ??= s.run.pets.some((p) => p.bestie);
  return s;
}

export function writeSave(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
