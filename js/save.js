// Versioned save in localStorage (this phone only).
const KEY = 'squishy.save';
const VERSION = 1;

export function blankSave() {
  return {
    version: VERSION,
    run: { phase: 'eggs', eggs: null, pets: [] },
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
  return s;
}

export function writeSave(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
