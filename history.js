import { load, save } from '../storage.js';

const KEY = 'history';
const MAX = 300;

export function getHistory() {
  return load(KEY, []);
}

export function addResult(r) {
  const list = getHistory();
  list.push({ ...r, at: Date.now() });
  save(KEY, list.slice(-MAX));
}

/** Best WPM for a mode label like "time 30". */
export function personalBest(label) {
  const best = getHistory()
    .filter((r) => r.label === label)
    .reduce((m, r) => Math.max(m, r.wpm), 0);
  return best;
}

export function clearHistory() {
  save(KEY, []);
}
