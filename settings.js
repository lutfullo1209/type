import { load, save } from './storage.js';

export const THEMES = [
  { id: 'void', name: 'void' },
  { id: 'paper', name: 'paper' },
  { id: 'aurora', name: 'aurora' },
  { id: 'ember', name: 'ember' },
  { id: 'terminal', name: 'terminal' },
  { id: 'ocean', name: 'ocean' },
  { id: 'dusk', name: 'dusk' },
  { id: 'mono', name: 'mono' },
];

export const FONTS = [
  { id: 'jetbrains', name: 'JetBrains Mono', css: "'JetBrains Mono', ui-monospace, monospace" },
  { id: 'fira', name: 'Fira Code', css: "'Fira Code', ui-monospace, monospace" },
  { id: 'roboto', name: 'Roboto Mono', css: "'Roboto Mono', ui-monospace, monospace" },
  { id: 'space', name: 'Space Mono', css: "'Space Mono', ui-monospace, monospace" },
  { id: 'plex', name: 'IBM Plex Mono', css: "'IBM Plex Mono', ui-monospace, monospace" },
  { id: 'lexend', name: 'Lexend (sans)', css: "'Lexend', system-ui, sans-serif" },
  { id: 'system', name: 'System mono', css: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
];

export const CARETS = ['line', 'block', 'underline', 'outline'];
export const SOUNDS = ['off', 'click', 'soft', 'typewriter', 'beep'];
export const BACKGROUNDS = ['grid', 'particles', 'off'];

export const DEFAULTS = {
  theme: 'void',
  font: 'jetbrains',
  fontSize: 28,
  caret: 'line',
  smoothCaret: true,
  sound: 'off',
  volume: 0.4,
  background: 'grid',
  tilt: true,
  liveStats: 'wpm', // 'off' | 'wpm' | 'all'
  mode: 'time', // 'time' | 'words' | 'quote'
  time: 30,
  words: 25,
  quote: 'short',
  punctuation: false,
  numbers: false,
  intro: true,
};

const listeners = new Set();
const state = { ...DEFAULTS, ...load('settings', {}) };

/** Read-only view of the current settings. */
export const settings = new Proxy(state, {
  set() {
    throw new Error('Use set(key, value) to change settings');
  },
});

export function set(key, value) {
  if (!(key in DEFAULTS)) return;
  state[key] = value;
  save('settings', state);
  applySettings();
  listeners.forEach((fn) => fn(key, value));
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Pushes settings into CSS custom properties / data attributes on <html>. */
export function applySettings() {
  const root = document.documentElement;
  const font = FONTS.find((f) => f.id === state.font) || FONTS[0];
  root.dataset.theme = state.theme;
  root.dataset.caret = state.caret;
  root.dataset.smooth = state.smoothCaret ? '1' : '0';
  root.dataset.bg = state.background;
  root.style.setProperty('--font-typing', font.css);
  root.style.setProperty('--fs', `${state.fontSize}px`);
}
