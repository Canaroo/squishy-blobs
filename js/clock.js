// Game clock. Normally it's just the phone's clock; the hidden debug panel can speed it up or
// jump ahead. Debug settings live in their own localStorage key, apart from the save.
const KEY = 'squishy.clock';

const st = { speed: 1, anchorReal: Date.now(), anchorGame: Date.now() };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved && saved.anchorGame) {
    // keep any time already skipped ahead, continue from where the game clock was
    st.speed = saved.speed || 1;
    st.anchorGame = saved.anchorGame + (Date.now() - saved.anchorReal) * st.speed;
    st.anchorReal = Date.now();
  }
} catch { /* no storage */ }

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* ignore */ }
}

export const clock = {
  now() {
    return st.anchorGame + (Date.now() - st.anchorReal) * st.speed;
  },
  get speed() { return st.speed; },
  setSpeed(s) {
    st.anchorGame = this.now();
    st.anchorReal = Date.now();
    st.speed = s;
    persist();
  },
  jumpTo(ms) {
    st.anchorGame = Math.max(this.now(), ms);
    st.anchorReal = Date.now();
    persist();
  },
  reset() {
    st.speed = 1;
    st.anchorGame = st.anchorReal = Date.now();
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  },
  get skewed() { return st.speed !== 1 || Math.abs(this.now() - Date.now()) > 60000; },
};
