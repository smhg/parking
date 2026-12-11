// Everything that is remembered on the tablet (localStorage).
const KEY = 'instappen.save.v1';

export const PRICES = { hint: 15, undo: 15, whistle: 40, slot: 50, lift: 60 };
export const BOOSTERS = ['hint', 'undo', 'whistle', 'slot', 'lift'];

const fresh = () => ({
  lang: null,
  theme: 'city',
  diff: 'easy',
  sfx: true,
  music: true,
  vibrate: true,
  coins: 40,
  boosters: { hint: 3, undo: 3, whistle: 2, slot: 2, lift: 2 },
  progress: { easy: { done: 0, stars: {} }, normal: { done: 0, stars: {} }, hard: { done: 0, stars: {} } },
  daily: { day: '', streak: 0 },
  seen: {},
});

function load() {
  const base = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return base;
    const out = { ...base, ...raw };
    out.boosters = { ...base.boosters, ...(raw.boosters || {}) };
    out.daily = { ...base.daily, ...(raw.daily || {}) };
    out.seen = { ...(raw.seen || {}) };
    out.progress = {};
    for (const d of Object.keys(base.progress)) out.progress[d] = { ...base.progress[d], ...((raw.progress || {})[d] || {}) };
    return out;
  } catch (e) {
    return base;
  }
}

export const save = load();

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* private mode or full: play on without saving */ }
}

export function wipe() {
  const keep = { lang: save.lang, theme: save.theme, sfx: save.sfx, music: save.music, vibrate: save.vibrate };
  for (const k of Object.keys(save)) delete save[k];
  Object.assign(save, fresh(), keep);
  persist();
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const yesterday = () => {
  const d = new Date(Date.now() - 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
