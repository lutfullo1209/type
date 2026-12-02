/* Consolidated Unitype JavaScript */
/* ==== js/storage.js ==== */
// Tiny localStorage wrapper. Never throws (private mode / blocked storage).
const STORAGE_PREFIX = 'unitype:';

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function remove(key) {
  try {
    localStorage.removeItem(STORAGE_PREFIX + key);
  } catch {
    /* ignore */
  }
}
/* ==== js/settings.js ==== */
const THEMES = [
  { id: 'void', name: 'void' },
  { id: 'paper', name: 'paper' },
  { id: 'aurora', name: 'aurora' },
  { id: 'ember', name: 'ember' },
  { id: 'terminal', name: 'terminal' },
  { id: 'ocean', name: 'ocean' },
  { id: 'dusk', name: 'dusk' },
  { id: 'mono', name: 'mono' },
];

const FONTS = [
  { id: 'jetbrains', name: 'JetBrains Mono', css: "'JetBrains Mono', ui-monospace, monospace" },
  { id: 'fira', name: 'Fira Code', css: "'Fira Code', ui-monospace, monospace" },
  { id: 'roboto', name: 'Roboto Mono', css: "'Roboto Mono', ui-monospace, monospace" },
  { id: 'space', name: 'Space Mono', css: "'Space Mono', ui-monospace, monospace" },
  { id: 'plex', name: 'IBM Plex Mono', css: "'IBM Plex Mono', ui-monospace, monospace" },
  { id: 'lexend', name: 'Lexend (sans)', css: "'Lexend', system-ui, sans-serif" },
  { id: 'system', name: 'System mono', css: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
];

const CARETS = ['line', 'block', 'underline', 'outline'];
const SOUNDS = ['off', 'click', 'soft', 'typewriter', 'beep'];
const BACKGROUNDS = ['grid', 'particles', 'off'];

const DEFAULTS = {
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
const settings = new Proxy(state, {
  set() {
    throw new Error('Use set(key, value) to change settings');
  },
});

function set(key, value) {
  if (!(key in DEFAULTS)) return;
  state[key] = value;
  save('settings', state);
  applySettings();
  listeners.forEach((fn) => fn(key, value));
}

function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Pushes settings into CSS custom properties / data attributes on <html>. */
function applySettings() {
  const root = document.documentElement;
  const font = FONTS.find((f) => f.id === state.font) || FONTS[0];
  root.dataset.theme = state.theme;
  root.dataset.caret = state.caret;
  root.dataset.smooth = state.smoothCaret ? '1' : '0';
  root.dataset.bg = state.background;
  root.style.setProperty('--font-typing', font.css);
  root.style.setProperty('--fs', `${state.fontSize}px`);
}
/* ==== js/dom.js ==== */
// Small DOM helpers so the rest of the code stays readable.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** h('div', { class: 'x', onclick: fn }, 'text', childNode) */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') {
      // custom properties (--x) need setProperty; Object.assign silently ignores them
      for (const [prop, val] of Object.entries(v)) prop.startsWith('--') ? el.style.setProperty(prop, val) : (el.style[prop] = val);
    }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rand(arr.length)];

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Reads a CSS custom property from :root (used by canvases to follow the theme). */
function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
/* ==== js/background.js ==== */
// Animated background: a slow perspective grid or floating particles. Follows the theme colours.
let canvas, ctx, w, h, raf, t = 0;
let particles = [];
let mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

function initBackground() {
  canvas = document.getElementById('bg');
  ctx = canvas.getContext('2d');
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', (e) => {
    mouse.tx = e.clientX / window.innerWidth;
    mouse.ty = e.clientY / window.innerHeight;
  });
  onChange((key) => {
    if (key === 'background') start();
  });
  start();
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  w = canvas.width = Math.floor(window.innerWidth * dpr);
  h = canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  particles = Array.from({ length: 70 }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    z: Math.random() * 0.8 + 0.2,
    r: Math.random() * 1.6 + 0.4,
  }));
}

function start() {
  cancelAnimationFrame(raf);
  if (settings.background === 'off') {
    ctx.clearRect(0, 0, w, h);
    return;
  }
  loop();
}

function loop() {
  t += 0.004;
  mouse.x += (mouse.tx - mouse.x) * 0.04;
  mouse.y += (mouse.ty - mouse.y) * 0.04;
  ctx.clearRect(0, 0, w, h);
  if (settings.background === 'grid') drawGrid();
  else drawParticles();
  raf = requestAnimationFrame(loop);
}

function drawGrid() {
  const main = cssVar('--main') || '#6ff2d1';
  const horizon = h * (0.46 + (mouse.y - 0.5) * 0.06);
  const cx = w * (0.5 + (mouse.x - 0.5) * 0.12);
  ctx.save();
  ctx.lineWidth = Math.max(1, w / 1400);
  ctx.strokeStyle = main;

  // vertical lines converge toward the vanishing point
  ctx.globalAlpha = 0.1;
  const cols = 22;
  for (let i = -cols; i <= cols; i++) {
    const x = cx + i * (w / cols) * 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + i * 6, horizon);
    ctx.lineTo(x * 1.0 + (x - cx) * 1.5, h);
    ctx.stroke();
  }

  // horizontal lines scroll toward the viewer
  for (let i = 0; i < 16; i++) {
    const p = ((i + (t * 6) % 1) / 16) ** 2.4;
    const y = horizon + p * (h - horizon);
    ctx.globalAlpha = 0.04 + p * 0.14;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // soft glow at the horizon
  const g = ctx.createRadialGradient(cx, horizon, 0, cx, horizon, w * 0.5);
  g.addColorStop(0, main);
  g.addColorStop(1, 'transparent');
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawParticles() {
  const main = cssVar('--main') || '#6ff2d1';
  ctx.save();
  ctx.fillStyle = main;
  for (const p of particles) {
    p.y -= 0.25 * p.z;
    p.x += Math.sin(t * 3 + p.y * 0.004) * 0.15;
    if (p.y < -10) {
      p.y = h + 10;
      p.x = Math.random() * w;
    }
    const px = p.x + (mouse.x - 0.5) * 60 * p.z;
    const py = p.y + (mouse.y - 0.5) * 60 * p.z;
    ctx.globalAlpha = 0.12 + p.z * 0.35;
    ctx.beginPath();
    ctx.arc(px, py, p.r * p.z * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
/* ==== js/tilt.js ==== */
// Subtle 3D parallax tilt on any element with [data-tilt]. Delegated, so it works for dynamic content.
const TILT_MAX = 6; // degrees

function initTilt() {
  document.addEventListener('pointermove', (e) => {
    if (!settings.tilt) return;
    const el = e.target.closest?.('[data-tilt]');
    document.querySelectorAll('[data-tilt].tilting').forEach((n) => {
      if (n !== el) reset(n);
    });
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.classList.add('tilting');
    el.style.transform = `perspective(900px) rotateX(${(-py * TILT_MAX).toFixed(2)}deg) rotateY(${(px * TILT_MAX).toFixed(2)}deg) translateZ(0)`;
  });
  document.addEventListener('pointerleave', () => {
    document.querySelectorAll('[data-tilt].tilting').forEach(reset);
  });
}

function reset(el) {
  el.classList.remove('tilting');
  el.style.transform = '';
}
/* ==== js/sound.js ==== */
// Key sounds are synthesised with WebAudio, so there are no audio files to ship.
let audioCtx = null;

function audio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function blip({ freq, dur = 0.04, type = 'square', gain = 0.12, slide = 0 }) {
  if (settings.sound === 'off') return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  const vol = gain * settings.volume;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.01);
}

const PROFILES = {
  click: () => blip({ freq: 1800 + Math.random() * 300, dur: 0.025, type: 'square', gain: 0.08 }),
  soft: () => blip({ freq: 420 + Math.random() * 80, dur: 0.07, type: 'sine', gain: 0.2 }),
  typewriter: () => {
    blip({ freq: 150, dur: 0.05, type: 'sawtooth', gain: 0.12, slide: -60 });
    blip({ freq: 2400, dur: 0.015, type: 'square', gain: 0.05 });
  },
  beep: () => blip({ freq: 660 + Math.random() * 120, dur: 0.06, type: 'triangle', gain: 0.18 }),
};

function playKey() {
  PROFILES[settings.sound]?.();
}

function playError() {
  blip({ freq: 140, dur: 0.09, type: 'sawtooth', gain: 0.14, slide: -40 });
}

function playDone() {
  if (settings.sound === 'off') return;
  [523, 659, 784].forEach((f, i) => setTimeout(() => blip({ freq: f, dur: 0.14, type: 'sine', gain: 0.2 }), i * 90));
}

/** Call from a user gesture so browsers allow audio. */
function unlock() {
  audio();
}
/* ==== js/drawer.js ==== */
// Settings drawer: themes, font, size, caret, sound, background, 3D tilt.
const SWATCH = {
  void: ['#06070b', '#e9ecf6', '#6ff2d1'],
  paper: ['#f3f0e8', '#24252b', '#3556d8'],
  aurora: ['#0a0713', '#efe9ff', '#c28bff'],
  ember: ['#0d0805', '#f6e8dc', '#ff9a4d'],
  terminal: ['#020503', '#c9f7d3', '#3dff7a'],
  ocean: ['#04101a', '#dff1ff', '#4dc3ff'],
  dusk: ['#16131f', '#ebe4f7', '#f2a6c4'],
  mono: ['#0b0b0c', '#f2f2f2', '#ffffff'],
};

let drawer, scrim;

function initDrawer() {
  drawer = $('#drawer');
  scrim = $('#scrim');
  $('#open-settings').addEventListener('click', toggle);
  scrim.addEventListener('click', close);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') toggle();
  });
  renderDrawer();
}

function toggle() {
  drawer.classList.contains('open') ? close() : open();
}

function open() {
  renderDrawer();
  drawer.classList.add('open');
  scrim.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
}

function close() {
  drawer.classList.remove('open');
  scrim.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
}

function pills(options, current, onPick, label = (o) => o) {
  return h(
    'div',
    { class: 'pill-row' },
    options.map((o) =>
      h('button', { class: 'pill' + (o === current ? ' on' : ''), onclick: () => onPick(o) }, label(o)),
    ),
  );
}

function row(title, control) {
  return h('div', { class: 'setting' }, h('div', { class: 'label' }, title), control);
}

function renderDrawer() {
  const rerender = () => renderDrawer();
  drawer.replaceChildren(
    h('h2', {}, 'Settings'),
    h('div', { class: 'eyebrow' }, 'saved automatically'),

    row(
      'theme',
      h(
        'div',
        { class: 'theme-grid' },
        THEMES.map((t) => {
          const [bg, text, main] = SWATCH[t.id];
          return h(
            'button',
            {
              class: 'swatch' + (settings.theme === t.id ? ' on' : ''),
              style: { '--sw-bg': bg, '--sw-text': text, '--sw-main': main },
              onclick: () => {
                set('theme', t.id);
                rerender();
              },
            },
            t.name,
          );
        }),
      ),
    ),

    row(
      'font',
      h(
        'div',
        { class: 'font-list' },
        FONTS.map((f) =>
          h(
            'button',
            {
              class: 'font-opt' + (settings.font === f.id ? ' on' : ''),
              style: { fontFamily: f.css },
              onclick: () => {
                set('font', f.id);
                rerender();
              },
            },
            f.name,
          ),
        ),
      ),
    ),

    row(
      `font size - ${settings.fontSize}px`,
      h('input', {
        type: 'range',
        min: 16,
        max: 48,
        step: 1,
        value: settings.fontSize,
        oninput: (e) => {
          set('fontSize', +e.target.value);
          e.target.parentNode.firstChild.textContent = `font size - ${e.target.value}px`;
        },
      }),
    ),

    row('caret', pills(CARETS, settings.caret, (v) => { set('caret', v); rerender(); })),
    row(
      'smooth caret',
      pills(['on', 'off'], settings.smoothCaret ? 'on' : 'off', (v) => {
        set('smoothCaret', v === 'on');
        rerender();
      }),
    ),
    row(
      'key sound',
      pills(SOUNDS, settings.sound, (v) => {
        unlock();
        set('sound', v);
        playKey();
        rerender();
      }),
    ),
    row(
      `volume - ${Math.round(settings.volume * 100)}%`,
      h('input', {
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        value: settings.volume,
        oninput: (e) => {
          set('volume', +e.target.value);
          e.target.parentNode.firstChild.textContent = `volume - ${Math.round(e.target.value * 100)}%`;
        },
        onchange: () => playKey(),
      }),
    ),
    row('background', pills(BACKGROUNDS, settings.background, (v) => { set('background', v); rerender(); })),
    row(
      '3D tilt on cards',
      pills(['on', 'off'], settings.tilt ? 'on' : 'off', (v) => {
        set('tilt', v === 'on');
        rerender();
      }),
    ),
    row(
      'live stats while typing',
      pills(['off', 'wpm', 'all'], settings.liveStats, (v) => { set('liveStats', v); rerender(); }),
    ),
    row(
      'intro animation',
      pills(['on', 'off'], settings.intro ? 'on' : 'off', (v) => {
        set('intro', v === 'on');
        rerender();
      }),
    ),
  );
}
/* ==== js/router.js ==== */
// Hash router: #/type, #/learn, #/learn/3, #/games, #/games/intercept, #/games/race ...
const routes = [];
let current = null;

function route(pattern, handler) {
  // "/learn/:id" -> regex + param names
  const names = [];
  const re = new RegExp(
    '^' +
      pattern.replace(/:([a-z]+)/gi, (_, n) => {
        names.push(n);
        return '([^/]+)';
      }) +
      '$',
  );
  routes.push({ re, names, handler, pattern });
}

function go(path) {
  if (location.hash === '#' + path) routerRender();
  else location.hash = path;
}

function currentPath() {
  return location.hash.slice(1) || '/type';
}

function startRouter(outlet, onRender) {
  const run = () => routerRender(outlet, onRender);
  window.addEventListener('hashchange', run);
  routerRender.outlet = outlet;
  routerRender.onRender = onRender;
  run();
}

async function routerRender(outlet = routerRender.outlet, onRender = routerRender.onRender) {
  const path = currentPath();
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
    // let the previous view clean up timers, canvases, connections
    if (current?.destroy) {
      try {
        current.destroy();
      } catch (e) {
        console.error(e);
      }
    }
    outlet.replaceChildren();
    outlet.style.animation = 'none';
    void outlet.offsetWidth; // restart the CSS entrance animation
    outlet.style.animation = '';
    current = await r.handler(outlet, params);
    onRender?.(path);
    return;
  }
  go('/type');
}
/* ==== js/typing/engine.js ==== */
// Pure typing logic (no DOM) so it can be unit-tested with `npm test`.
// Model is word based, like Monkeytype: you type a word, press space to commit it.

const MAX_EXTRA = 10; // extra letters allowed past the end of a word

class TypingEngine {
  /** @param {string[]} words */
  constructor(words) {
    this.words = words;
    this.inputs = words.map(() => ''); // what the user typed for each word
    this.index = 0; // current word
    this.startTime = null;
    this.endTime = null;
    this.keystrokes = 0; // every printable key pressed
    this.errors = 0; // keystrokes that were wrong at the time
    this.correctKeys = 0;
    this.samples = []; // per-second {t, wpm, raw, errors}
    this._errorsAtLastSample = 0;
    this.finished = false;
  }

  /** Append more words (used by endless time mode). */
  addWords(more) {
    for (const w of more) {
      this.words.push(w);
      this.inputs.push('');
    }
  }

  get current() {
    return this.inputs[this.index];
  }

  get started() {
    return this.startTime !== null;
  }

  /** Type one printable character. Returns 'ok' | 'error' | 'ignored'. */
  type(ch, now = Date.now()) {
    if (this.finished) return 'ignored';
    if (ch === ' ') return this.space(now);
    if (this.current.length >= this.words[this.index].length + MAX_EXTRA) return 'ignored';
    this._start(now);
    const pos = this.current.length;
    const ok = this.words[this.index][pos] === ch;
    this.inputs[this.index] += ch;
    this.keystrokes++;
    if (ok) this.correctKeys++;
    else this.errors++;
    // last word typed correctly -> done (no trailing space needed)
    if (this.index === this.words.length - 1 && this.current === this.words[this.index]) {
      this.finish(now);
    }
    return ok ? 'ok' : 'error';
  }

  space(now = Date.now()) {
    if (this.finished || this.current.length === 0) return 'ignored';
    this._start(now);
    const word = this.words[this.index];
    const correct = this.current === word;
    this.keystrokes++;
    if (correct) this.correctKeys++;
    else this.errors++;
    if (this.index === this.words.length - 1) {
      this.finish(now);
      return correct ? 'ok' : 'error';
    }
    this.index++;
    return correct ? 'ok' : 'error';
  }

  backspace({ word = false } = {}) {
    if (this.finished) return;
    if (this.current.length === 0) {
      // step back into the previous word only if it was wrong (Monkeytype behaviour)
      if (this.index > 0 && this.inputs[this.index - 1] !== this.words[this.index - 1]) {
        this.index--;
      }
      return;
    }
    this.inputs[this.index] = word ? '' : this.current.slice(0, -1);
  }

  _start(now) {
    if (this.startTime === null) this.startTime = now;
  }

  finish(now = Date.now()) {
    if (this.finished) return;
    this.finished = true;
    this.endTime = now;
    this.sample(now, true);
  }

  elapsed(now = Date.now()) {
    if (this.startTime === null) return 0;
    return ((this.endTime ?? now) - this.startTime) / 1000;
  }

  /** Characters that count toward WPM: fully correct words (+ their spaces) and the current word's correct letters. */
  correctChars() {
    let n = 0;
    for (let i = 0; i < this.index; i++) {
      if (this.inputs[i] === this.words[i]) n += this.words[i].length + 1;
    }
    const cur = this.inputs[this.index];
    const target = this.words[this.index];
    if (this.finished) {
      // a finished test only credits the last word if it was typed exactly
      if (cur === target) n += target.length;
    } else {
      for (let i = 0; i < cur.length; i++) if (cur[i] === target[i]) n++;
    }
    return n;
  }

  /** Every typed character that sits inside a committed/current word, right or wrong. */
  typedChars() {
    let n = 0;
    for (let i = 0; i < this.index; i++) n += this.inputs[i].length + 1;
    n += this.inputs[this.index].length;
    return n;
  }

  wpm(now = Date.now()) {
    const s = this.elapsed(now);
    return s > 0 ? (this.correctChars() / 5) / (s / 60) : 0;
  }

  raw(now = Date.now()) {
    const s = this.elapsed(now);
    return s > 0 ? (this.typedChars() / 5) / (s / 60) : 0;
  }

  accuracy() {
    return this.keystrokes ? (this.correctKeys / this.keystrokes) * 100 : 100;
  }

  /** Record a data point for the result chart. */
  sample(now = Date.now(), force = false) {
    if (this.startTime === null) return;
    const t = Math.max(1, Math.round(this.elapsed(now)));
    const last = this.samples[this.samples.length - 1];
    if (last && last.t === t && !force) return;
    const point = {
      t,
      wpm: this.wpm(now),
      raw: this.raw(now),
      errors: this.errors - this._errorsAtLastSample,
    };
    this._errorsAtLastSample = this.errors;
    if (last && last.t === t) this.samples[this.samples.length - 1] = point;
    else this.samples.push(point);
  }

  /** Breakdown used on the result screen. */
  summary(now = Date.now()) {
    let correct = 0,
      incorrect = 0,
      extra = 0,
      missed = 0;
    const upto = this.finished ? this.index : this.index - 1;
    for (let i = 0; i <= this.index; i++) {
      const w = this.words[i];
      const inp = this.inputs[i];
      if (i > upto && inp.length === 0) continue;
      for (let c = 0; c < Math.max(w.length, inp.length); c++) {
        if (c >= inp.length) {
          if (i < this.index) missed++;
        } else if (c >= w.length) extra++;
        else if (inp[c] === w[c]) correct++;
        else incorrect++;
      }
    }
    return {
      wpm: this.wpm(now),
      raw: this.raw(now),
      accuracy: this.accuracy(),
      time: this.elapsed(now),
      correct,
      incorrect,
      extra,
      missed,
    };
  }

  /** Consistency 0-100 from the spread of per-second raw speeds. */
  consistency() {
    const v = this.samples.map((s) => s.raw).filter((n) => n > 0);
    if (v.length < 2) return 100;
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
    const cv = mean ? sd / mean : 0;
    return Math.max(0, Math.round((1 - cv) * 100));
  }
}
/* ==== js/typing/words.js ==== */
// Word lists and quotes + the generator that builds a test.
const COMMON = `the of and to a in is it you that he was for on are with as I his they be at one have this from or had by hot word but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them write would like so these her long make thing see him two has look more day could go come did number sound no most people my over know water than call first who may down side been now find any new work part take get place made live where after back little only round man year came show every good me give our under name very through just form sentence great think say help low line differ turn cause much mean before move right boy old too same tell does set three want air well also play small end put home read hand port large spell add even land here must big high such follow act why ask men change went light kind off need house picture try us again animal point mother world near build self earth father head stand own page should country found answer school grow study still learn plant cover food sun four between state keep eye never last let thought city tree cross farm hard start might story saw far sea draw left late run while press close night real life few north open seem together next white children begin got walk example ease paper group always music those both mark often letter until mile river car feet care second book carry took science eat room friend began idea fish mountain stop once base hear horse cut sure watch color face wood main enough plain girl usual young ready above ever red list though feel talk bird soon body dog family direct pose leave song measure door product black short numeral class wind question happen complete ship area half rock order fire south problem piece told knew pass since top whole king space heard best hour better true during hundred five remember step early hold west ground interest reach fast verb sing listen six table travel less morning ten simple several vowel toward war lay against pattern slow center love person money serve appear road map rain rule govern pull cold notice voice unit power town fine certain fly fall lead cry dark machine note wait plan figure star box noun field rest correct able pound done beauty drive stood contain front teach week final gave green oh quick develop ocean warm free minute strong special mind behind clear tail produce fact street inch multiply nothing course stay wheel full force blue object decide surface deep moon island foot system busy test record boat common gold possible plane stead dry wonder laugh thousand ago ran check game shape equate hot miss brought heat snow tire bring yes distant fill east paint language among`
  .split(/\s+/)
  .filter(Boolean);

const QUOTES = {
  short: [
    'The only way to do great work is to love what you do.',
    'Simplicity is the ultimate sophistication.',
    'Stay hungry, stay foolish.',
    'Whatever you are, be a good one.',
    'Well done is better than well said.',
    'Fall seven times, stand up eight.',
    'The best way out is always through.',
    'Do or do not, there is no try.',
    'Action is the foundational key to all success.',
    'A journey of a thousand miles begins with a single step.',
  ],
  medium: [
    'It does not matter how slowly you go as long as you do not stop. Small steps, taken every single day, will carry you farther than any sudden burst of effort ever could.',
    'The quick brown fox jumps over the lazy dog, and then it sits down to think about how fast the world moves when nobody is watching the clock.',
    'Typing is a skill like any other. At first every key feels far away, but with patience your fingers learn the map, and one day you stop looking at all.',
    'Great things are not done by impulse, but by a series of small things brought together. Keep showing up, keep practising, and let the results follow.',
  ],
  long: [
    'We are what we repeatedly do. Excellence, then, is not an act but a habit. If you want to get faster at typing, do not chase speed first. Chase accuracy, keep your wrists relaxed, look at the screen and not at the keys, and speed will arrive on its own once your fingers trust the layout. The people who type fastest are usually not the ones who try hardest in a single session, but the ones who practise a little every day.',
    'In the beginning the keyboard is a wall of letters and every word is a small puzzle. Then something quiet happens. The home row becomes a place you know without looking, your index fingers find their bumps, and words begin to flow out of your hands before you have finished thinking them. That moment, when the keyboard disappears and only the idea is left, is what every typist is really practising for.',
  ],
};

const PUNCT_END = ['.', ',', '!', '?', ';', ':'];

/** Build a list of words for the given mode settings. */
function generateWords({ mode, count = 50, punctuation = false, numbers = false, quote = 'short' }) {
  if (mode === 'quote') {
    const q = pick(QUOTES[quote] || QUOTES.short);
    return q.split(/\s+/);
  }
  const out = [];
  for (let i = 0; i < count; i++) {
    let w = pick(COMMON);
    if (numbers && Math.random() < 0.15) w = String(rand(1000));
    if (punctuation) {
      if (i === 0 || /[.!?]$/.test(out[i - 1] || '')) w = w[0].toUpperCase() + w.slice(1);
      if (Math.random() < 0.12) w += pick(PUNCT_END);
      else if (Math.random() < 0.03) w = `"${w}"`;
    }
    out.push(w);
  }
  return out;
}
/* ==== js/typing/surface.js ==== */
// The words + caret display, shared by the typing test and the race game.
function createSurface() {
  const wordsEl = h('div', { class: 'words' });
  const caret = h('div', { class: 'caret' });
  const inner = h('div', { class: 'words-inner' }, wordsEl, caret);
  const el = h('div', { class: 'stage', tabindex: '0' }, inner);
  let engine = null;
  let lineHeight = 0;

  const buildWord = (i) => {
    const w = engine.words[i];
    return h('div', { class: 'word', dataset: { i } }, [...w].map((c) => h('span', { class: 'l' }, c)));
  };

  return {
    el,
    focus: () => el.focus({ preventScroll: true }),

    /** Show a new engine's words and reset scroll. */
    load(e) {
      engine = e;
      lineHeight = 0;
      wordsEl.style.transform = '';
      caret.style.marginTop = '';
      wordsEl.replaceChildren(...engine.words.map((_, i) => buildWord(i)));
    },

    /** Append DOM for words the engine just received via addWords(). */
    appendWords(from) {
      for (let i = from; i < engine.words.length; i++) wordsEl.append(buildWord(i));
    },

    resetMetrics() {
      lineHeight = 0;
    },

    paintWord(i) {
      const node = wordsEl.children[i];
      if (!node) return;
      const target = engine.words[i];
      const typed = engine.inputs[i];
      node.querySelectorAll('.extra').forEach((n) => n.remove());
      node.querySelectorAll('.l').forEach((el, c) => {
        el.className = 'l' + (c < typed.length ? (typed[c] === target[c] ? ' ok' : ' bad') : '');
      });
      for (let c = target.length; c < typed.length; c++) node.append(h('span', { class: 'l extra bad' }, typed[c]));
      node.classList.toggle('wrong', i < engine.index && typed !== target);
    },

    moveCaret() {
      const node = wordsEl.children[engine.index];
      if (!node) return;
      const typed = engine.current;
      const letters = node.children;
      const past = typed.length >= letters.length;
      const ref = letters[Math.min(typed.length, letters.length - 1)];
      const x = ref.offsetLeft + wordsEl.offsetLeft + (past ? ref.offsetWidth : 0);
      const y = ref.offsetTop + wordsEl.offsetTop;
      caret.style.height = ref.offsetHeight + 'px';
      caret.style.width =
        settings.caret === 'block' || settings.caret === 'outline'
          ? ref.offsetWidth + 'px'
          : Math.max(2, Math.round(ref.offsetHeight * 0.12)) + 'px';
      caret.style.transform = `translate(${x}px, ${y}px)`;

      // keep the active line in the middle row of three
      if (!lineHeight) lineHeight = wordsEl.children[0]?.offsetHeight || 40;
      const first = wordsEl.children[0].offsetTop;
      const line = Math.round((node.offsetTop - first) / lineHeight);
      const shift = Math.max(0, line - 1) * lineHeight;
      wordsEl.style.transform = `translateY(${-shift}px)`;
      caret.style.marginTop = `${-shift}px`;
    },
  };
}
/* ==== js/typing/chart.js ==== */
// Dependency-free SVG line chart: wpm + raw lines, optional error dots.
const NS = 'http://www.w3.org/2000/svg';

function el(name, attrs = {}) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

/**
 * @param {{t:number, wpm:number, raw:number, errors?:number}[]} samples
 */
function lineChart(samples, { width = 760, height = 220 } = {}) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img', 'aria-label': 'Speed over time' });
  if (!samples.length) return svg;

  const pad = { l: 38, r: 14, t: 14, b: 26 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const maxY = Math.max(10, ...samples.map((s) => Math.max(s.wpm, s.raw))) * 1.15;
  const tMin = samples[0].t;
  const tMax = Math.max(samples[samples.length - 1].t, tMin + 1);
  const x = (t) => pad.l + ((t - tMin) / (tMax - tMin)) * iw;
  const y = (v) => pad.t + ih - (v / maxY) * ih;

  // grid + y labels
  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    svg.append(el('line', { x1: pad.l, x2: width - pad.r, y1: y(v), y2: y(v), class: 'grid' }));
    const lab = el('text', { x: pad.l - 8, y: y(v) + 4, class: 'axis', 'text-anchor': 'end' });
    lab.textContent = Math.round(v);
    svg.append(lab);
  }
  // x labels
  const steps = Math.min(6, samples.length);
  for (let i = 0; i < steps; i++) {
    const t = tMin + ((tMax - tMin) / Math.max(1, steps - 1)) * i;
    const lab = el('text', { x: x(t), y: height - 6, class: 'axis', 'text-anchor': 'middle' });
    lab.textContent = Math.round(t) + 's';
    svg.append(lab);
  }

  const path = (key) =>
    samples.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s[key]).toFixed(1)}`).join(' ');

  // soft area under wpm
  const area = `${path('wpm')} L${x(samples[samples.length - 1].t)} ${y(0)} L${x(samples[0].t)} ${y(0)} Z`;
  svg.append(el('path', { d: area, class: 'area' }));
  svg.append(el('path', { d: path('raw'), class: 'line raw' }));
  svg.append(el('path', { d: path('wpm'), class: 'line wpm' }));

  for (const s of samples) {
    if (s.errors > 0) {
      const c = el('circle', { cx: x(s.t), cy: y(0) - 8, r: 3 + Math.min(s.errors, 4), class: 'err' });
      svg.append(c);
    }
  }
  return svg;
}
/* ==== js/typing/history.js ==== */
const KEY = 'history';
const HISTORY_MAX = 300;

function getHistory() {
  return load(KEY, []);
}

function addResult(r) {
  const list = getHistory();
  list.push({ ...r, at: Date.now() });
  save(KEY, list.slice(-HISTORY_MAX));
}

/** Best WPM for a mode label like "time 30". */
function personalBest(label) {
  const best = getHistory()
    .filter((r) => r.label === label)
    .reduce((m, r) => Math.max(m, r.wpm), 0);
  return best;
}

function clearHistory() {
  save(KEY, []);
}
/* ==== js/typing/view.js ==== */
// The Monkeytype-style typing test screen.
const TIMES = [15, 30, 60, 120];
const WORD_COUNTS = [10, 25, 50, 100];
const QUOTE_LENGTHS = ['short', 'medium', 'long'];

function mountTyping(outlet) {
  let engine, timerId, sampleId, finishedAt = 0;
  const root = h('div', { class: 'typing' });
  outlet.append(root);

  const surface = createSurface();
  const stage = surface.el;
  const live = h('div', { class: 'live' });
  const focusHint = h('div', { class: 'focus-hint' }, 'click here or press any key to focus');
  const modebar = h('div', { class: 'modebar glass' });
  const result = h('div', { class: 'result' });

  root.append(modebar, live, h('div', { class: 'stage-wrap' }, stage, focusHint), h('div', { class: 'restart-row' }, restartBtn()), result);

  function restartBtn() {
    return h(
      'button',
      { class: 'icon-btn restart', title: 'Restart (Tab)', 'aria-label': 'Restart', onclick: () => newTest() },
      h('span', { html: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>' }),
    );
  }

  // ---------- mode bar ----------
  function pillRow(options, current, onPick, label = String) {
    return h(
      'div',
      { class: 'pill-row plain' },
      options.map((o) => h('button', { class: 'pill' + (o === current ? ' on' : ''), onclick: () => onPick(o) }, label(o))),
    );
  }

  function renderModebar() {
    const toggles = h(
      'div',
      { class: 'pill-row plain' },
      h('button', { class: 'pill' + (settings.punctuation ? ' on' : ''), onclick: () => { set('punctuation', !settings.punctuation); newTest(); } }, '@ punctuation'),
      h('button', { class: 'pill' + (settings.numbers ? ' on' : ''), onclick: () => { set('numbers', !settings.numbers); newTest(); } }, '# numbers'),
    );
    const mode = pillRow(['time', 'words', 'quote'], settings.mode, (m) => { set('mode', m); newTest(); });
    let amount;
    if (settings.mode === 'time') amount = pillRow(TIMES, settings.time, (v) => { set('time', v); newTest(); }, (v) => v + 's');
    else if (settings.mode === 'words') amount = pillRow(WORD_COUNTS, settings.words, (v) => { set('words', v); newTest(); });
    else amount = pillRow(QUOTE_LENGTHS, settings.quote, (v) => { set('quote', v); newTest(); });
    modebar.replaceChildren(
      ...(settings.mode === 'quote' ? [] : [toggles, h('span', { class: 'pill-sep' })]),
      mode,
      h('span', { class: 'pill-sep' }),
      amount,
    );
  }

  const label = () => (settings.mode === 'time' ? `time ${settings.time}` : settings.mode === 'words' ? `words ${settings.words}` : `quote ${settings.quote}`);

  // ---------- rendering ----------
  const paintWord = (i) => surface.paintWord(i);
  const moveCaret = () => surface.moveCaret();

  function paintLive() {
    const now = Date.now();
    const parts = [];
    if (settings.mode === 'time') {
      const left = Math.max(0, settings.time - engine.elapsed(now));
      parts.push(h('span', { class: 'big' }, Math.ceil(left)));
    } else {
      parts.push(h('span', { class: 'big' }, `${Math.min(engine.index + 1, engine.words.length)}/${engine.words.length}`));
    }
    // the first second is too noisy to show a meaningful speed
    if (settings.liveStats !== 'off' && engine.started && engine.elapsed(now) >= 1) {
      parts.push(h('span', {}, `${Math.round(engine.wpm(now))} wpm`));
      if (settings.liveStats === 'all') parts.push(h('span', {}, `${Math.round(engine.accuracy())}% acc`));
    }
    live.replaceChildren(...parts);
  }

  // ---------- lifecycle ----------
  function newTest() {
    clearInterval(timerId);
    clearInterval(sampleId);
    result.replaceChildren();
    root.classList.remove('done', 'running');
    const timed = settings.mode === 'time';
    const words = generateWords({
      mode: settings.mode,
      count: timed ? 120 : settings.mode === 'words' ? settings.words : 0,
      punctuation: settings.punctuation && settings.mode !== 'quote',
      numbers: settings.numbers && settings.mode !== 'quote',
      quote: settings.quote,
    });
    engine = new TypingEngine(words);
    surface.load(engine);
    renderModebar();
    paintLive();
    requestAnimationFrame(() => {
      moveCaret();
      focusStage();
    });
  }

  function startTimers() {
    root.classList.add('running');
    timerId = setInterval(() => {
      paintLive();
      if (settings.mode === 'time' && engine.elapsed() >= settings.time) finish();
    }, 100);
    sampleId = setInterval(() => engine.sample(), 250);
  }

  function finish() {
    if (finishedAt && Date.now() - finishedAt < 50) return;
    clearInterval(timerId);
    clearInterval(sampleId);
    const now = Date.now();
    if (!engine.finished) {
      // time mode: clamp the clock at the limit so wpm isn't inflated by a late tick
      engine.finish(engine.startTime + (settings.mode === 'time' ? settings.time * 1000 : now - engine.startTime));
    }
    finishedAt = Date.now();
    root.classList.remove('running');
    root.classList.add('done');
    playDone();
    showResult();
  }

  function showResult() {
    const s = engine.summary();
    const lbl = label();
    const prevBest = personalBest(lbl);
    const isPb = s.wpm > prevBest && s.wpm > 0;
    addResult({ label: lbl, wpm: +s.wpm.toFixed(1), raw: +s.raw.toFixed(1), acc: +s.accuracy.toFixed(1), time: +s.time.toFixed(1), consistency: engine.consistency() });
    const stat = (name, val, sub) => h('div', { class: 'stat' }, h('div', { class: 'k' }, name), h('div', { class: 'v' }, val), sub && h('div', { class: 'sub' }, sub));
    result.replaceChildren(
      h(
        'div',
        { class: 'result-card glass', dataset: { tilt: '' } },
        h(
          'div',
          { class: 'result-head' },
          stat('wpm', Math.round(s.wpm), isPb ? 'new personal best' : prevBest ? `best ${Math.round(prevBest)}` : ''),
          stat('accuracy', Math.round(s.accuracy) + '%'),
          h('div', { class: 'result-chart' }, lineChart(engine.samples)),
        ),
        h(
          'div',
          { class: 'result-grid' },
          stat('test', lbl),
          stat('raw', Math.round(s.raw)),
          stat('characters', `${s.correct}/${s.incorrect}/${s.extra}/${s.missed}`, 'correct / wrong / extra / missed'),
          stat('consistency', engine.consistency() + '%'),
          stat('time', Math.round(s.time) + 's'),
        ),
        h('div', { class: 'result-actions' }, h('button', { class: 'btn primary', onclick: () => newTest() }, 'next test  (tab)'), h('button', { class: 'btn', onclick: () => $('#open-settings').click() }, 'settings')),
      ),
    );
    result.firstChild.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const focusStage = () => surface.focus();

  // ---------- input ----------
  function onKey(e) {
    if (!root.isConnected) return;
    if ($('#drawer').classList.contains('open')) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      newTest();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === 'Backspace' && !engine.finished) {
        e.preventDefault();
        engine.backspace({ word: true });
        paintWord(engine.index);
        moveCaret();
      }
      return;
    }
    if (engine.finished) {
      if (e.key === 'Enter') newTest();
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      const before = engine.index;
      engine.backspace();
      paintWord(before);
      if (engine.index !== before) paintWord(engine.index);
      moveCaret();
      playKey();
      return;
    }
    if (e.key.length !== 1) return;
    e.preventDefault();
    unlock();
    const wasStarted = engine.started;
    const idx = engine.index;
    const res = engine.type(e.key);
    if (res === 'ignored') return;
    if (!wasStarted) startTimers();
    res === 'error' ? playError() : playKey();
    paintWord(idx);
    if (engine.index !== idx) paintWord(engine.index);
    // endless time mode: top up the word list before the user runs out
    if (settings.mode === 'time' && engine.words.length - engine.index < 40) {
      const more = generateWords({ mode: 'time', count: 60, punctuation: settings.punctuation, numbers: settings.numbers });
      const start = engine.words.length;
      engine.addWords(more);
      surface.appendWords(start);
    }
    moveCaret();
    paintLive();
    if (engine.finished) finish();
  }

  const onBlur = () => root.classList.add('blurred');
  const onFocus = () => root.classList.remove('blurred');
  stage.addEventListener('blur', onBlur);
  stage.addEventListener('focus', onFocus);
  stage.addEventListener('click', focusStage);
  focusHint.addEventListener('click', focusStage);
  window.addEventListener('keydown', onKey);
  const onResize = () => {
    surface.resetMetrics();
    moveCaret();
  };
  window.addEventListener('resize', onResize);
  // web fonts can change glyph widths after first paint
  document.fonts?.ready.then(() => root.isConnected && onResize());
  const off = onChange((key) => {
    if (['fontSize', 'font', 'caret'].includes(key)) {
      surface.resetMetrics();
      requestAnimationFrame(moveCaret);
    }
  });

  newTest();

  return {
    destroy() {
      clearInterval(timerId);
      clearInterval(sampleId);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      off();
    },
  };
}
/* ==== js/learn/lessons.js ==== */
// The touch-typing course: stages -> lessons, plus the drill generator.
// To add a lesson, add an entry to STAGES. Everything else (unlocking, stars, keyboard hints) is automatic.
const BONUS_WORDS = `ask add all dad fad gas has lad sad flag glad hall salad shall dash flash slash half fall hash gash lash sash jag lag sag hag gal jak ska alas flask glass stall skill spill still shall silk sill kill fill hill dill gill jill lid kid did aid ail fail hail jail mail nail pail rail sail tail wail flail
red led fed bed wed her per set let get met net pet wet yet jet vet ten hen men pen den fen eye ear era err ere tree three free flee reed seed feed deed need weed heed lee see tee fee knee
sir fir stir skit kit sit fit hit lit pit wit bit tip rip dip hip lip nip sip zip rip tie lie pie die vie
you your yours yo toy joy boy coy soy ploy pour tour sour four hour our out pout rout tout gout
mom mum man can fan ban pan ran tan van clan plan scan span than that this then they them there these those thus
cab cob cub crab club curb cube cute cut cat cot cap cop cup cap came come cove care core cure
ax box fox mix six fix wax tax lax next text exit exam excel exact
zoo zip zap zen zone zeal buzz fizz jazz fuzz size prize seize
nab nib nub bun ban bin bat bet bit bot but bag beg big bug bog bad bed bid bud bus buy bay boy`
  .split(/\s+/)
  .filter(Boolean);

const SENTENCES_BASIC = [
  'The sun is up and the day is new.',
  'Take a deep breath and start again.',
  'Small steps every day lead to big results.',
  'She sells sea shells by the sea shore.',
  'Look at the screen, not at your hands.',
  'Keep your fingers on the home row.',
  'A good typist is calm, steady and accurate.',
  'Practice a little every day and you will improve.',
];

const SENTENCES_PUNCT = [
  'Hello, my name is Sam. I like to type.',
  'Yes, we can. No, we should not. Maybe, but later.',
  'Wait, what is that? It is a bird! It is a plane!',
  "Don't stop now, you're doing great.",
  'She said, "Keep going." So I did.',
  "It's easy, isn't it? Well, it's getting easier.",
];

const SENTENCES_SPEED = [
  'The quick brown fox jumps over the lazy dog.',
  'Pack my box with five dozen liquor jugs.',
  'How vexingly quick daft zebras jump!',
  'Sphinx of black quartz, judge my vow.',
  'Jackdaws love my big sphinx of quartz.',
  'The five boxing wizards jump quickly.',
  'We promptly judged antique ivory buckles for the next prize.',
  'Typing fast is simply typing accurately, again and again.',
  'When the keyboard disappears, only the idea is left.',
  'Every expert was once a beginner who refused to quit.',
];

const SENTENCES_LONG = [
  'Learning to type without looking is a quiet kind of magic. At first every key is a small decision, but slowly your fingers begin to remember the map and your mind is free to think about the words.',
  'Speed is a side effect. Focus on rhythm, keep your hands relaxed and let each finger return to the home row after every stroke. Accuracy first, and the numbers will follow.',
];

/** Stages. `add` = new keys introduced (also the focus of the drill). `known` accumulates automatically. */
const STAGES = [
  {
    id: 'home',
    title: 'Home row',
    blurb: 'Rest your fingers on A S D F and J K L ;. Feel the bumps on F and J - they are your anchors.',
    lessons: [
      { title: 'F and J', add: 'fj', kind: 'keys', tip: 'Left index on F, right index on J. Use your thumbs for the space bar.' },
      { title: 'D and K', add: 'dk', kind: 'keys', tip: 'Middle fingers: D on the left, K on the right.' },
      { title: 'S and L', add: 'sl', kind: 'keys', tip: 'Ring fingers take S and L. Keep the other fingers resting on their keys.' },
      { title: 'A and ;', add: 'a;', kind: 'keys', tip: 'Pinkies: A on the left, semicolon on the right.' },
      { title: 'G and H', add: 'gh', kind: 'keys', tip: 'Index fingers stretch one key inward. Come straight back to F and J after.' },
      { title: 'Home row words', add: '', kind: 'words', tip: 'Real words now. Stay slow and smooth.' },
    ],
  },
  {
    id: 'top',
    title: 'Top row',
    blurb: 'Reach up from the home row and come straight back down. Never move your whole hand.',
    lessons: [
      { title: 'E and I', add: 'ei', kind: 'keys', tip: 'Middle fingers reach up: E (left) and I (right).' },
      { title: 'R and U', add: 'ru', kind: 'keys', tip: 'Index fingers reach up: R (left) and U (right).' },
      { title: 'T and Y', add: 'ty', kind: 'keys', tip: 'Index fingers stretch up and inward for T and Y.' },
      { title: 'W and O', add: 'wo', kind: 'keys', tip: 'Ring fingers: W (left) and O (right).' },
      { title: 'Q and P', add: 'qp', kind: 'keys', tip: 'Pinkies reach the corners: Q (left) and P (right).' },
      { title: 'Top row words', add: '', kind: 'words', tip: 'Home row and top row together.' },
    ],
  },
  {
    id: 'bottom',
    title: 'Bottom row',
    blurb: 'Curl your fingers down. The bottom row is the hardest, so be patient.',
    lessons: [
      { title: 'V and M', add: 'vm', kind: 'keys', tip: 'Index fingers curl down: V (left) and M (right).' },
      { title: 'C and ,', add: 'c,', kind: 'keys', tip: 'Middle fingers: C and comma.' },
      { title: 'X and .', add: 'x.', kind: 'keys', tip: 'Ring fingers: X and period.' },
      { title: 'Z and /', add: 'z/', kind: 'keys', tip: 'Pinkies: Z and slash.' },
      { title: 'B and N', add: 'bn', kind: 'keys', tip: 'Index fingers stretch inward: B (left) and N (right).' },
      { title: 'All letters', add: '', kind: 'words', tip: 'The whole alphabet. You can now type any word.', length: 110 },
    ],
  },
  {
    id: 'caps',
    title: 'Capitals & punctuation',
    blurb: 'Hold Shift with the pinky on the opposite hand to the letter you are capitalising.',
    lessons: [
      { title: 'Shift and capitals', kind: 'caps', letters: true, tip: 'Opposite-hand rule: left letters use the right Shift, right letters use the left Shift.' },
      { title: 'Sentences', kind: 'text', sentences: SENTENCES_BASIC, tip: 'Capital at the start, full stop at the end.' },
      { title: 'Commas and questions', kind: 'text', sentences: SENTENCES_PUNCT, add: ",.?!", tip: 'Question and exclamation marks need Shift too.' },
      { title: 'Apostrophe and quotes', kind: 'text', sentences: SENTENCES_PUNCT.slice(3), add: `'"`, tip: 'The apostrophe sits next to the semicolon, under your right pinky.' },
    ],
  },
  {
    id: 'numbers',
    title: 'Numbers',
    blurb: 'Same rule: reach up, strike, return. Index fingers take two columns each.',
    lessons: [
      { title: '1 2 3 4 5', add: '12345', kind: 'keys', letters: true, tip: 'Left hand: pinky 1, ring 2, middle 3, index 4 and 5.' },
      { title: '6 7 8 9 0', add: '67890', kind: 'keys', letters: true, tip: 'Right hand: index 6 and 7, middle 8, ring 9, pinky 0.' },
      { title: 'Number mix', add: '', kind: 'keys', letters: true, digitsOnly: true, tip: 'All ten digits. Great for passwords, phone numbers and spreadsheets.', length: 100 },
      { title: 'Numbers in words', add: '', kind: 'mixed', tip: 'Letters and numbers together.' },
    ],
  },
  {
    id: 'symbols',
    title: 'Symbols',
    blurb: 'Handy for writing, coding and everyday messages.',
    lessons: [
      { title: '- _ = +', add: '-_=+', kind: 'keys', letters: true, tip: 'Right pinky reaches the top-right corner.' },
      { title: '( ) [ ] { }', add: '()[]{}', kind: 'keys', letters: true, tip: 'Brackets live under the right ring and pinky fingers.' },
      { title: '@ # $ % & *', add: '@#$%&*', kind: 'keys', letters: true, tip: 'Number-row symbols: hold Shift, reach up, return.' },
    ],
  },
  {
    id: 'speed',
    title: 'Speed & flow',
    blurb: 'Pangrams and real sentences. Three stars needs 97% accuracy and a target speed.',
    lessons: [
      { title: 'Pangrams', kind: 'text', sentences: SENTENCES_SPEED.slice(0, 5), minWpm: 20, tip: 'Sentences containing every letter. Rhythm over speed.' },
      { title: 'Everyday sentences', kind: 'text', sentences: SENTENCES_SPEED.slice(5), minWpm: 25, tip: 'Look ahead one word, let your fingers catch up.' },
      { title: 'Long text', kind: 'text', sentences: SENTENCES_LONG, minWpm: 28, tip: 'Endurance. Breathe and keep your shoulders loose.' },
      { title: 'Final challenge', kind: 'text', sentences: [...SENTENCES_SPEED, ...SENTENCES_PUNCT], minWpm: 35, tip: 'Everything you learned, one more time.', length: 200 },
    ],
  },
];

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';

/** Flat lesson list with ids and the accumulated set of known characters. */
const LESSONS = (() => {
  const out = [];
  let known = ' ';
  let id = 1;
  for (const stage of STAGES) {
    for (const l of stage.lessons) {
      if (l.add) known += l.add;
      if (l.letters) known = ensure(known, LETTERS);
      // stages after the letters are done assume all letters
      if (['caps', 'numbers', 'symbols', 'speed'].includes(stage.id)) known = ensure(known, LETTERS);
      out.push({ ...l, id, stage: stage.id, stageTitle: stage.title, known, focus: l.add || '' });
      id++;
    }
  }
  return out;
})();

function ensure(set, chars) {
  let s = set;
  for (const c of chars) if (!s.includes(c)) s += c;
  return s;
}

const lessonById = (id) => LESSONS.find((l) => l.id === +id);

const rnd = (n) => Math.floor(Math.random() * n);
const pickOne = (a) => a[rnd(a.length)];

function pseudoToken(known, focus) {
  const len = 2 + rnd(3);
  let s = '';
  const pool = [...known].filter((c) => c !== ' ');
  const f = [...focus].filter((c) => c !== ' ');
  for (let i = 0; i < len; i++) {
    const useFocus = f.length && Math.random() < 0.65;
    s += pickOne(useFocus ? f : pool);
  }
  // make sure each token contains at least one focus char
  if (f.length && ![...s].some((c) => f.includes(c))) s = s.slice(0, -1) + pickOne(f);
  return s;
}

function joinTo(tokens, length) {
  let out = '';
  for (const t of tokens) {
    if (out.length >= length) break;
    out += (out ? ' ' : '') + t;
  }
  return out;
}

/** Build the practice text for a lesson. */
function makeDrill(lesson) {
  const length = lesson.length || (lesson.kind === 'keys' && lesson.focus ? 70 : 90);
  const known = lesson.known;
  const focus = lesson.focus || '';

  if (lesson.kind === 'text') {
    const pool = lesson.sentences.slice();
    // shuffle, then join sentences until long enough
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let out = '';
    for (const s of pool) {
      if (out.length >= Math.min(length, 140) && out) break;
      out += (out ? ' ' : '') + s;
    }
    return out;
  }

  if (lesson.kind === 'caps') {
    const words = realWords(known, '', 40).map((w) => (Math.random() < 0.6 ? w[0].toUpperCase() + w.slice(1) : w));
    return joinTo(words, length);
  }

  if (lesson.kind === 'mixed') {
    const words = realWords(known, '', 40);
    const toks = [];
    for (let i = 0; i < 30; i++) toks.push(Math.random() < 0.35 ? String(1 + rnd(999)) : pickOne(words));
    return joinTo(toks, length);
  }

  if (lesson.kind === 'words') {
    const words = realWords(known, focus, 60);
    if (words.length >= 8) return joinTo(words, length);
  }

  // 'keys' drills (and fallback): pseudo-words biased toward the focus keys
  const f = lesson.digitsOnly ? DIGITS : focus;
  const k = lesson.digitsOnly ? DIGITS + ' ' : lesson.letters ? known : known;
  const tokens = [];
  for (let i = 0; i < 60; i++) tokens.push(pseudoToken(k, f));
  return joinTo(tokens, length);
}

function realWords(known, focus, count) {
  const lower = known.toLowerCase();
  const ok = (w) => [...w].every((c) => lower.includes(c));
  const all = [...new Set([...COMMON, ...BONUS_WORDS])].filter((w) => w.length >= 2 && w.length <= 8 && ok(w));
  const withFocus = focus ? all.filter((w) => [...w].some((c) => focus.includes(c))) : all;
  const out = [];
  for (let i = 0; i < count; i++) {
    const useFocus = withFocus.length >= 4 && Math.random() < 0.7;
    const src = useFocus ? withFocus : all;
    if (!src.length) break;
    out.push(pickOne(src));
  }
  return out;
}
/* ==== js/learn/engine.js ==== */
// Stop-on-error engine for lessons: the cursor only advances on the correct key (like TypingClub).

class LessonEngine {
  constructor(text) {
    this.text = text;
    this.pos = 0;
    this.keystrokes = 0;
    this.errors = 0;
    this.startTime = null;
    this.endTime = null;
  }

  get done() {
    return this.pos >= this.text.length;
  }

  get next() {
    return this.text[this.pos] ?? null;
  }

  /** @returns {'ok'|'error'|'ignored'} */
  type(ch, now = Date.now()) {
    if (this.done) return 'ignored';
    if (this.startTime === null) this.startTime = now;
    this.keystrokes++;
    if (ch === this.text[this.pos]) {
      this.pos++;
      if (this.done) this.endTime = now;
      return 'ok';
    }
    this.errors++;
    return 'error';
  }

  elapsed(now = Date.now()) {
    if (this.startTime === null) return 0;
    return ((this.endTime ?? now) - this.startTime) / 1000;
  }

  wpm(now = Date.now()) {
    const s = this.elapsed(now);
    return s > 0 ? (this.pos / 5) / (s / 60) : 0;
  }

  accuracy() {
    return this.keystrokes ? ((this.keystrokes - this.errors) / this.keystrokes) * 100 : 100;
  }
}

/** 0-3 stars. 1 = passed (>=85%), 2 = clean (>=93%), 3 = clean and at least minWpm. */
function starsFor(accuracy, wpm, minWpm = 0) {
  if (accuracy < 85) return 0;
  if (accuracy >= 97 && wpm >= minWpm) return 3;
  if (accuracy >= 93) return 2;
  return 1;
}
/* ==== js/learn/keyboard.js ==== */
// QWERTY layout, finger assignment and helpers for the on-screen keyboard.
// Each row: [normal chars, shifted chars]. Finger ids: 0-3 left pinky->index, 4-7 right index->pinky, 8 thumb.
const ROWS = [
  { keys: '`1234567890-=', shift: '~!@#$%^&*()_+', fingers: [0, 0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7, 7] },
  { keys: 'qwertyuiop[]\\', shift: 'QWERTYUIOP{}|', fingers: [0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7, 7, 7], indent: 0.5 },
  { keys: "asdfghjkl;'", shift: 'ASDFGHJKL:"', fingers: [0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7], indent: 0.85 },
  { keys: 'zxcvbnm,./', shift: 'ZXCVBNM<>?', fingers: [0, 1, 2, 3, 3, 4, 4, 5, 6, 7], indent: 1.3 },
];

const FINGER_NAMES = [
  'left pinky',
  'left ring',
  'left middle',
  'left index',
  'right index',
  'right middle',
  'right ring',
  'right pinky',
  'thumb',
];

const byChar = new Map();
ROWS.forEach((row, r) => {
  [...row.keys].forEach((c, i) => byChar.set(c, { r, i, finger: row.fingers[i], shifted: false }));
  [...row.shift].forEach((c, i) => byChar.set(c, { r, i, finger: row.fingers[i], shifted: true }));
});

/** Info about the key that produces a character, or null (space has its own handling). */
function keyInfo(ch) {
  if (ch === ' ') return { space: true, finger: 8, shifted: false };
  return byChar.get(ch) || null;
}

/** Which shift key to use: the one on the opposite hand to the typing finger. */
function shiftSide(finger) {
  return finger <= 3 ? 'right' : 'left';
}

/** Builds the keyboard DOM. Returns {el, show(char), flashError(char)}. */
function buildKeyboard() {
  const keyEls = new Map(); // base char -> element
  const rows = ROWS.map((row, r) => {
    const rowEl = h('div', { class: 'krow', style: { marginLeft: `${(row.indent || 0) * 2.2}em` } });
    [...row.keys].forEach((c, i) => {
      const el = h('div', { class: `key f${row.fingers[i]}`, dataset: { k: c } }, c.toUpperCase() === c ? c : c);
      // home-row bumps on F and J
      if (r === 2 && (c === 'f' || c === 'j')) el.classList.add('bump');
      keyEls.set(c, el);
      rowEl.append(el);
    });
    return rowEl;
  });

  const shiftL = h('div', { class: 'key wide shift f0', dataset: { k: 'shift-left' } }, 'shift');
  const shiftR = h('div', { class: 'key wide shift f7', dataset: { k: 'shift-right' } }, 'shift');
  const space = h('div', { class: 'key space f8', dataset: { k: ' ' } }, '');
  rows[3].prepend(shiftL);
  rows[3].append(shiftR);
  rows[3].style.marginLeft = '0';
  const spaceRow = h('div', { class: 'krow', style: { justifyContent: 'center' } }, space);

  const el = h('div', { class: 'keyboard' }, ...rows, spaceRow);
  let active = [];

  function clear() {
    active.forEach((n) => n.classList.remove('next', 'shift-next'));
    active = [];
  }

  return {
    el,
    /** Highlight the key(s) for the next character. */
    show(ch) {
      clear();
      if (!ch) return null;
      const info = keyInfo(ch);
      if (!info) return null;
      if (info.space) {
        space.classList.add('next');
        active.push(space);
        return info;
      }
      const base = ROWS[info.r].keys[info.i];
      const k = keyEls.get(base);
      k.classList.add('next');
      active.push(k);
      if (info.shifted) {
        const s = shiftSide(info.finger) === 'left' ? shiftL : shiftR;
        s.classList.add('shift-next');
        active.push(s);
      }
      return info;
    },
    flashError(ch) {
      const info = keyInfo(ch);
      const node = info ? (info.space ? space : keyEls.get(ROWS[info.r].keys[info.i])) : null;
      if (!node) return;
      node.classList.remove('err');
      void node.offsetWidth;
      node.classList.add('err');
    },
  };
}
/* ==== js/learn/view.js ==== */
// Learn section: course map (#/learn) and the lesson player (#/learn/:id).
const getProgress = () => load('lessons', {});
const setProgress = (p) => save('lessons', p);

const isUnlocked = (id, progress) => {
  if (progress.__all) return true;
  return id === 1 || (progress[id - 1]?.stars ?? 0) >= 1;
};

const starRow = (n) => h('span', { class: 'stars', 'aria-label': `${n} of 3 stars` }, [0, 1, 2].map((i) => h('i', { class: i < n ? 'on' : '' }, '★')));

function mountLearn(outlet, params = {}) {
  if (params.id) return mountLesson(outlet, lessonById(params.id));
  return mountMap(outlet);
}

// ---------------------------------------------------------------- course map
function mountMap(outlet) {
  const progress = getProgress();
  const total = LESSONS.length;
  const done = LESSONS.filter((l) => progress[l.id]?.stars).length;
  const next = LESSONS.find((l) => !progress[l.id]?.stars && isUnlocked(l.id, progress)) || LESSONS[total - 1];

  const hero = h(
    'div',
    { class: 'learn-hero glass', dataset: { tilt: '' } },
    h('div', { class: 'eyebrow' }, 'touch typing course'),
    h('h1', {}, 'Learn to type without looking.'),
    h('p', { class: 'muted' }, 'Short lessons, one new key at a time. Finish a lesson with 85% accuracy to unlock the next. Earn three stars for clean, fast typing.'),
    h(
      'div',
      { class: 'hero-row' },
      h('a', { class: 'btn primary', href: `#/learn/${next.id}` }, done ? `continue - lesson ${next.id}` : 'start lesson 1'),
      h('div', { class: 'progress' }, h('div', { style: { width: `${(done / total) * 100}%` } })),
      h('span', { class: 'muted' }, `${done}/${total} lessons`),
    ),
  );

  const stages = STAGES.map((stage) => {
    const lessons = LESSONS.filter((l) => l.stage === stage.id);
    return h(
      'section',
      { class: 'stage-block' },
      h('div', { class: 'stage-title' }, h('h2', {}, stage.title), h('p', { class: 'muted' }, stage.blurb)),
      h(
        'div',
        { class: 'lesson-grid' },
        lessons.map((l) => {
          const p = progress[l.id];
          const open = isUnlocked(l.id, progress);
          return h(
            open ? 'a' : 'div',
            { class: 'lesson-card glass' + (open ? '' : ' locked') + (p?.stars ? ' done' : ''), href: open ? `#/learn/${l.id}` : false, dataset: open ? { tilt: '' } : {} },
            h('div', { class: 'num' }, String(l.id).padStart(2, '0')),
            h('div', { class: 'lt' }, l.title),
            open ? starRow(p?.stars || 0) : h('span', { class: 'lock' }, 'locked'),
            p?.wpm ? h('div', { class: 'muted small' }, `${Math.round(p.wpm)} wpm - ${Math.round(p.acc)}%`) : null,
          );
        }),
      ),
    );
  });

  const skip = h(
    'button',
    { class: 'link-btn', onclick: () => { const p = getProgress(); p.__all = !p.__all; setProgress(p); go('/learn'); } },
    progress.__all ? 're-lock lessons' : 'already know how to type? unlock all lessons',
  );

  outlet.append(h('div', { class: 'learn' }, hero, ...stages, skip));
}

// ---------------------------------------------------------------- lesson player
function mountLesson(outlet, lesson) {
  if (!lesson) {
    outlet.append(h('p', {}, 'Lesson not found. '), h('a', { class: 'btn', href: '#/learn' }, 'back to course'));
    return;
  }
  const progress = getProgress();
  if (!isUnlocked(lesson.id, progress)) {
    go('/learn');
    return;
  }

  let engine, text, started = false, timerId;
  const kb = buildKeyboard();
  const root = h('div', { class: 'lesson' });
  outlet.append(root);

  const finger = h('div', { class: 'finger-hint' });
  const board = h('div', { class: 'drill', tabindex: '0' });
  const meta = h('div', { class: 'lesson-meta' });

  function header() {
    return h(
      'div',
      { class: 'lesson-head' },
      h('a', { class: 'btn', href: '#/learn' }, '< course'),
      h('div', {}, h('div', { class: 'eyebrow' }, `lesson ${lesson.id} - ${lesson.stageTitle}`), h('h2', {}, lesson.title)),
    );
  }

  // ----- intro
  function showIntro() {
    root.replaceChildren(
      header(),
      h(
        'div',
        { class: 'glass intro-card', dataset: { tilt: '' } },
        lesson.focus
          ? h('div', { class: 'new-keys' }, [...lesson.focus].map((c) => h('span', { class: 'big-key f' + (keyInfo(c)?.finger ?? 8) }, c)))
          : h('div', { class: 'new-keys' }, h('span', { class: 'big-key plain' }, '...')),
        h('p', { class: 'tip' }, lesson.tip),
        h('div', { class: 'keyboard-wrap' }, kb.el),
        h('div', { class: 'intro-actions' }, h('button', { class: 'btn primary', onclick: begin }, 'start  (enter)')),
      ),
    );
    // show the new keys on the keyboard
    if (lesson.focus) kb.show(lesson.focus[0]);
  }

  // ----- practice
  function begin() {
    text = makeDrill(lesson);
    engine = new LessonEngine(text);
    started = true;
    root.replaceChildren(
      header(),
      h('div', { class: 'glass practice' }, meta, board, finger, h('div', { class: 'keyboard-wrap' }, kb.el)),
    );
    renderDrill();
    paintMeta();
    board.focus({ preventScroll: true });
    timerId = setInterval(paintMeta, 250);
  }

  function renderDrill() {
    board.replaceChildren(
      ...[...text].map((c, i) =>
        h('span', { class: 'c' + (i < engine.pos ? ' done' : '') + (i === engine.pos ? ' cur' : '') + (c === ' ' ? ' sp' : ''), dataset: { i } }, c === ' ' ? ' ' : c),
      ),
    );
    const next = engine.next;
    const info = kb.show(next);
    if (!next) {
      finger.textContent = '';
      return;
    }
    let msg = '';
    if (info?.space) msg = 'space - either thumb';
    else if (info) {
      msg = FINGER_NAMES[info.finger];
      if (info.shifted) msg += ` + ${shiftSide(info.finger)} shift`;
    }
    finger.textContent = msg;
  }

  function paintMeta() {
    if (!engine) return;
    const pct = Math.round((engine.pos / text.length) * 100);
    meta.replaceChildren(
      h('div', { class: 'progress thin' }, h('div', { style: { width: pct + '%' } })),
      h('span', {}, `${Math.round(engine.wpm())} wpm`),
      h('span', {}, `${Math.round(engine.accuracy())}% accuracy`),
      h('span', { class: 'muted' }, `${engine.pos}/${text.length}`),
    );
  }

  function onKey(e) {
    if (!root.isConnected) return;
    if (document.getElementById('drawer').classList.contains('open')) return;
    if (!started) {
      if (e.key === 'Enter') begin();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      clearInterval(timerId);
      begin();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    e.preventDefault();
    if (!engine || engine.done) return;
    unlock();
    const res = engine.type(e.key);
    if (res === 'ok') {
      playKey();
      renderDrill();
      if (engine.done) finish();
    } else if (res === 'error') {
      playError();
      kb.flashError(e.key);
      const cur = board.querySelector('.cur');
      if (cur) {
        cur.classList.remove('shake');
        void cur.offsetWidth;
        cur.classList.add('shake');
      }
    }
    paintMeta();
  }

  function finish() {
    clearInterval(timerId);
    playDone();
    const wpm = engine.wpm();
    const acc = engine.accuracy();
    const stars = starsFor(acc, wpm, lesson.minWpm || 0);
    const p = getProgress();
    const old = p[lesson.id] || {};
    p[lesson.id] = { stars: Math.max(old.stars || 0, stars), wpm: Math.max(old.wpm || 0, wpm), acc: Math.max(old.acc || 0, acc) };
    setProgress(p);

    const nextLesson = lessonById(lesson.id + 1);
    const passed = stars >= 1;
    const needText = lesson.minWpm && acc >= 97 && wpm < lesson.minWpm ? `Reach ${lesson.minWpm} wpm for the third star.` : '';
    root.replaceChildren(
      header(),
      h(
        'div',
        { class: 'glass result-card learn-result', dataset: { tilt: '' } },
        starRow(stars),
        h('h2', {}, passed ? (stars === 3 ? 'Flawless.' : 'Lesson complete') : 'Almost there'),
        h('p', { class: 'muted' }, passed ? needText || 'Nice work.' : 'You need 85% accuracy to pass. Slow down, accuracy first - speed comes later.'),
        h(
          'div',
          { class: 'result-grid', style: { justifyContent: 'center', borderTop: 0 } },
          h('div', { class: 'stat' }, h('div', { class: 'k' }, 'speed'), h('div', { class: 'v' }, Math.round(wpm) + ' wpm')),
          h('div', { class: 'stat' }, h('div', { class: 'k' }, 'accuracy'), h('div', { class: 'v' }, Math.round(acc) + '%')),
          h('div', { class: 'stat' }, h('div', { class: 'k' }, 'mistakes'), h('div', { class: 'v' }, engine.errors)),
        ),
        h(
          'div',
          { class: 'result-actions', style: { justifyContent: 'center' } },
          h('button', { class: 'btn', onclick: () => begin() }, 'retry  (tab)'),
          passed && nextLesson ? h('a', { class: 'btn primary', href: `#/learn/${nextLesson.id}` }, 'next lesson') : null,
          passed && !nextLesson ? h('a', { class: 'btn primary', href: '#/games' }, 'try the games') : null,
        ),
      ),
    );
    started = false;
    retryOnTab = true;
  }

  let retryOnTab = false;
  const onKeyWrap = (e) => {
    // after finishing: Tab = retry, Enter = next/continue
    if (!started && retryOnTab) {
      if (e.key === 'Tab') {
        e.preventDefault();
        retryOnTab = false;
        begin();
        return;
      }
      if (e.key === 'Enter') {
        const p = getProgress()[lesson.id];
        if (p?.stars && lessonById(lesson.id + 1)) go(`/learn/${lesson.id + 1}`);
        return;
      }
    }
    onKey(e);
  };
  window.addEventListener('keydown', onKeyWrap);
  showIntro();

  return {
    destroy() {
      clearInterval(timerId);
      window.removeEventListener('keydown', onKeyWrap);
    },
  };
}
/* ==== js/games/intercept-logic.js ==== */
// Intercept: game rules with no DOM or canvas, so it can be unit-tested.
// Words drift toward your core. Type a word to lock on and destroy it.
// Tuned to be gentler than a typical arcade typing shooter: slow drift, few enemies, generous lives.
const FIELD = { w: 1000, h: 640 };
const CORE = { x: FIELD.w / 2, y: FIELD.h - 54, r: 34 };

const START_LIVES = 6;

class InterceptGame {
  /** @param {{rng?: () => number, words?: string[]}} opts */
  constructor({ rng = Math.random, words = COMMON } = {}) {
    this.rng = rng;
    this.pool = words.filter((w) => /^[a-z]+$/.test(w));
    this.reset();
  }

  reset() {
    this.enemies = [];
    this.target = null;
    this.score = 0;
    this.lives = START_LIVES;
    this.wave = 1;
    this.combo = 0;
    this.bestCombo = 0;
    this.keys = 0;
    this.errors = 0;
    this.kills = 0;
    this.time = 0;
    this.typedChars = 0;
    this.spawned = 0;
    this.spawnTimer = 1;
    this.breakTimer = 0;
    this.over = false;
    this.nextId = 1;
    this.events = []; // drained by the renderer: {type, ...}
  }

  // ----- wave tuning
  waveSize() {
    return 5 + this.wave * 2;
  }
  spawnGap() {
    return Math.max(1.5, 3.4 - this.wave * 0.18);
  }
  speed() {
    return 16 + this.wave * 2.6; // px/s in field units; the core is ~550px away
  }
  wordLength() {
    const min = 3 + Math.floor((this.wave - 1) / 3);
    return [Math.min(min, 6), Math.min(min + 2, 9)];
  }

  pickWord() {
    const [lo, hi] = this.wordLength();
    const taken = new Set(this.enemies.map((e) => e.word[0]));
    const ok = this.pool.filter((w) => w.length >= lo && w.length <= hi && !taken.has(w[0]));
    const src = ok.length ? ok : this.pool.filter((w) => !taken.has(w[0]));
    if (!src.length) return null; // 26 letters all in play - wait
    return src[Math.floor(this.rng() * src.length)];
  }

  spawn() {
    const word = this.pickWord();
    if (!word) return false;
    const x = 90 + this.rng() * (FIELD.w - 180);
    this.enemies.push({ id: this.nextId++, word, typed: 0, x, y: -20, spd: this.speed() * (0.85 + this.rng() * 0.3) });
    this.spawned++;
    return true;
  }

  update(dt) {
    if (this.over) return;
    this.time += dt;

    if (this.breakTimer > 0) {
      this.breakTimer -= dt;
      if (this.breakTimer <= 0) {
        this.wave++;
        this.spawned = 0;
        this.spawnTimer = 0.6;
        this.events.push({ type: 'wave', wave: this.wave });
      }
    } else if (this.spawned < this.waveSize()) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.spawn()) this.spawnTimer = this.spawnGap();
      else if (this.spawnTimer <= 0) this.spawnTimer = 0.3;
    } else if (this.enemies.length === 0) {
      this.breakTimer = 2.4;
      this.lives = Math.min(START_LIVES, this.lives + 1); // small reward for clearing a wave
      this.events.push({ type: 'clear', wave: this.wave });
    }

    for (const e of this.enemies) {
      // glide straight at the core
      const dx = CORE.x - e.x;
      const dy = CORE.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.x += (dx / d) * e.spd * dt;
      e.y += (dy / d) * e.spd * dt;
      e.dist = Math.hypot(CORE.x - e.x, CORE.y - e.y);
    }

    for (const e of this.enemies.slice()) {
      if (e.dist <= CORE.r + 8) {
        this.removeEnemy(e);
        this.lives--;
        this.combo = 0;
        this.events.push({ type: 'leak', x: e.x, y: e.y });
        if (this.lives <= 0) {
          this.over = true;
          this.events.push({ type: 'over' });
          return;
        }
      }
    }
  }

  removeEnemy(e) {
    this.enemies = this.enemies.filter((x) => x !== e);
    if (this.target === e) this.target = null;
  }

  /** Release the current lock (Escape / Tab). */
  release() {
    this.target = null;
  }

  /** @returns {'lock'|'hit'|'kill'|'miss'|'ignored'} */
  input(ch) {
    if (this.over) return 'ignored';
    ch = ch.toLowerCase();
    if (!/^[a-z]$/.test(ch)) return 'ignored';
    this.keys++;

    if (!this.target) {
      // lock the closest enemy that starts with this letter
      const cands = this.enemies.filter((e) => e.word[0] === ch);
      if (!cands.length) {
        this.errors++;
        this.combo = 0;
        this.events.push({ type: 'miss' });
        return 'miss';
      }
      cands.sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9));
      this.target = cands[0];
    }

    const t = this.target;
    if (t.word[t.typed] !== ch) {
      this.errors++;
      this.combo = 0;
      this.events.push({ type: 'miss' });
      return 'miss';
    }

    const first = t.typed === 0;
    t.typed++;
    this.typedChars++;
    this.events.push({ type: 'shot', x: t.x, y: t.y });

    if (t.typed >= t.word.length) {
      this.kills++;
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.score += Math.round(t.word.length * 10 * (1 + Math.min(this.combo, 20) * 0.05));
      this.events.push({ type: 'kill', x: t.x, y: t.y, word: t.word });
      this.removeEnemy(t);
      return 'kill';
    }
    return first ? 'lock' : 'hit';
  }

  accuracy() {
    return this.keys ? ((this.keys - this.errors) / this.keys) * 100 : 100;
  }

  wpm() {
    return this.time > 3 ? (this.typedChars / 5) / (this.time / 60) : 0;
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}
/* ==== js/games/intercept.js ==== */
// Intercept: canvas renderer + input for InterceptGame. Minimal line-art look, follows the theme.
function mountIntercept(outlet) {
  const game = new InterceptGame();
  let state = 'ready'; // ready | playing | over
  let raf, last = 0, scale = 1, dpr = 1;
  const particles = [];
  const rings = [];
  const lasers = [];
  let flash = 0;
  let banner = null; // {text, t}
  const best = () => load('intercept-best', 0);

  const canvas = h('canvas', { class: 'game-canvas' });
  const ctx = canvas.getContext('2d');
  const hud = h('div', { class: 'hud' });
  const overlay = h('div', { class: 'overlay' });
  const wrap = h('div', { class: 'game-wrap glass' }, canvas, hud, overlay);
  wrap.game = game; // handy for debugging in the console: $('.game-wrap').game
  outlet.append(
    h(
      'div',
      { class: 'game-page' },
      h('div', { class: 'lesson-head' }, h('a', { class: 'btn', href: '#/games' }, '< games'), h('div', {}, h('div', { class: 'eyebrow' }, 'solo'), h('h2', {}, 'Intercept'))),
      wrap,
      h('p', { class: 'muted game-help' }, 'Words drift toward your core. Start typing a word to lock on, finish it to destroy it. Esc releases the lock.'),
    ),
  );

  function resize() {
    const r = wrap.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(r.width * dpr);
    canvas.height = Math.floor(r.width * (FIELD.h / FIELD.w) * dpr);
    canvas.style.height = `${r.width * (FIELD.h / FIELD.w)}px`;
    scale = canvas.width / FIELD.w;
  }

  // ---------- overlays / hud
  function showOverlay(kind) {
    overlay.className = 'overlay show';
    if (kind === 'ready') {
      overlay.replaceChildren(
        h('h3', {}, 'Ready?'),
        h('p', { class: 'muted' }, best() ? `best score ${best()}` : 'defend the core'),
        h('button', { class: 'btn primary', onclick: start }, 'press any key to start'),
      );
    } else {
      const isBest = game.score > best();
      if (isBest) save('intercept-best', game.score);
      overlay.replaceChildren(
        h('h3', {}, 'Core lost'),
        h('div', { class: 'result-grid', style: { justifyContent: 'center', borderTop: 0, marginTop: 0 } },
          stat('score', game.score), stat('wave', game.wave), stat('wpm', Math.round(game.wpm())), stat('accuracy', Math.round(game.accuracy()) + '%'), stat('best combo', game.bestCombo)),
        isBest ? h('p', { class: 'pb' }, 'new best score') : h('p', { class: 'muted' }, `best ${best()}`),
        h('button', { class: 'btn primary', onclick: start }, 'play again  (enter)'),
      );
    }
  }

  const stat = (k, v) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));

  function paintHud() {
    // (replaceChildren would print a literal "null", so only pass real nodes)
    hud.replaceChildren(
      ...[
        h('span', { class: 'big' }, game.score),
        h('span', {}, `wave ${game.wave}`),
        game.combo > 2 ? h('span', { class: 'combo' }, `x${game.combo}`) : null,
        h('span', { class: 'lives' }, Array.from({ length: 6 }, (_, i) => h('i', { class: i < game.lives ? 'on' : '' }))),
      ].filter(Boolean),
    );
  }

  function start() {
    game.reset();
    state = 'playing';
    overlay.className = 'overlay';
    overlay.replaceChildren();
    particles.length = rings.length = lasers.length = 0;
    banner = { text: 'wave 1', t: 1.6 };
    last = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  // ---------- effects
  function burst(x, y, n = 18) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 160;
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6 + Math.random() * 0.4, max: 1 });
    }
    rings.push({ x, y, r: 6, life: 0.5 });
  }

  function handleEvents() {
    for (const ev of game.drainEvents()) {
      if (ev.type === 'shot') {
        lasers.push({ x: ev.x, y: ev.y, life: 0.12 });
        playKey();
      } else if (ev.type === 'kill') {
        burst(ev.x, ev.y);
        playDone();
      } else if (ev.type === 'miss') {
        playError();
        flash = 0.25;
      } else if (ev.type === 'leak') {
        burst(ev.x, ev.y, 26);
        flash = 0.6;
        playError();
      } else if (ev.type === 'wave') banner = { text: `wave ${ev.wave}`, t: 1.6 };
      else if (ev.type === 'clear') banner = { text: 'wave cleared', t: 1.6 };
      else if (ev.type === 'over') {
        state = 'over';
        setTimeout(() => state === 'over' && showOverlay('over'), 600);
      }
    }
  }

  // ---------- drawing
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state === 'playing') game.update(dt);
    handleEvents();
    draw(dt);
    paintHud();
    if (state !== 'ready') raf = requestAnimationFrame(frame);
  }

  function draw(dt) {
    const main = cssVar('--main') || '#6ff2d1';
    const text = cssVar('--text') || '#fff';
    const sub = cssVar('--sub') || '#667';
    const err = cssVar('--error') || '#f55';
    const font = cssVar('--font-typing') || 'monospace';

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    // faint orbit rings around the core
    ctx.lineWidth = 1;
    ctx.strokeStyle = sub;
    for (let i = 1; i <= 4; i++) {
      ctx.globalAlpha = 0.16 / i;
      ctx.beginPath();
      ctx.arc(CORE.x, CORE.y, CORE.r + i * 120, Math.PI, 0);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // core
    const pulse = 1 + Math.sin(performance.now() / 500) * 0.04;
    ctx.strokeStyle = main;
    ctx.lineWidth = 2;
    ctx.shadowColor = main;
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.arc(CORE.x, CORE.y, CORE.r * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CORE.x, CORE.y, CORE.r * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = main;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;

    // laser from the core to the locked target
    if (game.target) {
      const t = game.target;
      ctx.strokeStyle = main;
      ctx.globalAlpha = 0.25;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(CORE.x, CORE.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    for (const l of lasers) {
      ctx.strokeStyle = main;
      ctx.lineWidth = 3;
      ctx.globalAlpha = Math.max(0, l.life / 0.12);
      ctx.beginPath();
      ctx.moveTo(CORE.x, CORE.y);
      ctx.lineTo(l.x, l.y);
      ctx.stroke();
      l.life -= dt;
    }
    ctx.globalAlpha = 1;
    for (let i = lasers.length - 1; i >= 0; i--) if (lasers[i].life <= 0) lasers.splice(i, 1);

    // enemies: a small diamond and its word
    ctx.font = `500 26px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const e of game.enemies) {
      const locked = e === game.target;
      ctx.strokeStyle = locked ? main : sub;
      ctx.lineWidth = locked ? 2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 11);
      ctx.lineTo(e.x + 9, e.y);
      ctx.lineTo(e.x, e.y + 11);
      ctx.lineTo(e.x - 9, e.y);
      ctx.closePath();
      ctx.stroke();

      const done = e.word.slice(0, e.typed);
      const rest = e.word.slice(e.typed);
      const w = ctx.measureText(e.word).width;
      const ty = e.y - 34;
      // soft plate behind the word so it stays readable over anything
      ctx.fillStyle = cssVar('--bg') || '#000';
      ctx.globalAlpha = 0.72;
      ctx.fillRect(e.x - w / 2 - 8, ty - 17, w + 16, 34);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
      ctx.fillStyle = main;
      ctx.fillText(done, e.x - w / 2, ty);
      ctx.fillStyle = locked ? text : sub;
      ctx.fillText(rest, e.x - w / 2 + ctx.measureText(done).width, ty);
      ctx.textAlign = 'center';
    }

    // particles + rings
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = main;
      ctx.fillRect(p.x, p.y, 3, 3);
    }
    for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);
    for (const r of rings) {
      r.r += 140 * dt;
      r.life -= dt;
      ctx.globalAlpha = Math.max(0, r.life * 2);
      ctx.strokeStyle = main;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = rings.length - 1; i >= 0; i--) if (rings[i].life <= 0) rings.splice(i, 1);
    ctx.globalAlpha = 1;

    // red edge flash on mistakes and hits
    if (flash > 0) {
      const g = ctx.createRadialGradient(FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.3, FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.9);
      g.addColorStop(0, 'transparent');
      g.addColorStop(1, err);
      ctx.globalAlpha = flash * 0.5;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, FIELD.w, FIELD.h);
      ctx.globalAlpha = 1;
      flash -= dt * 1.6;
    }

    if (banner && banner.t > 0) {
      ctx.globalAlpha = Math.min(1, banner.t);
      ctx.fillStyle = text;
      ctx.font = `300 54px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText(banner.text, FIELD.w / 2, FIELD.h * 0.36);
      ctx.globalAlpha = 1;
      banner.t -= dt;
    }
  }

  // ---------- input
  function onKey(e) {
    if (!wrap.isConnected) return;
    if (document.getElementById('drawer').classList.contains('open')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (state === 'ready' && (e.key.length === 1 || e.key === 'Enter')) {
      e.preventDefault();
      unlock();
      start();
      return;
    }
    if (state === 'over' && e.key === 'Enter') {
      start();
      return;
    }
    if (state !== 'playing') return;
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation(); // Esc releases the lock here instead of opening settings
      game.release();
      return;
    }
    if (e.key.length === 1) {
      e.preventDefault();
      game.input(e.key);
    }
  }

  const onVisibility = () => {
    last = performance.now(); // don't let a background tab dump a huge dt into the game
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  resize();
  showOverlay('ready');
  draw(0);

  return {
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
/* ==== js/games/race-state.js ==== */
// Race room state. Pure logic: the host owns one RaceState, everyone else renders snapshots of it.

const MAX_PLAYERS = 8;
const COLORS = ['#6ff2d1', '#ff7a90', '#ffd27a', '#6aa8ff', '#c28bff', '#ff9a4d', '#7dffa8', '#ff8ae0'];

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion

function makeCode(rng = Math.random, len = 5) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return s;
}

/** Normalise what a user typed into a room code. */
function cleanCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .slice(0, 5);
}

function cleanName(raw, fallback = 'player') {
  const n = String(raw || '').replace(/[<>&"']/g, '').trim().slice(0, 14);
  return n || fallback;
}

class RaceState {
  constructor() {
    this.players = new Map();
    this.phase = 'lobby'; // lobby | countdown | racing | results
    this.words = [];
    this.startedAt = null;
    this.finishedCount = 0;
    this.settings = { mode: 'words', count: 25 };
  }

  addPlayer(id, name, { host = false } = {}) {
    if (this.players.has(id)) return this.players.get(id);
    if (this.players.size >= MAX_PLAYERS) return null;
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !used.has(c)) || COLORS[this.players.size % COLORS.length];
    const p = { id, name: cleanName(name, `player ${this.players.size + 1}`), color, host, progress: 0, wpm: 0, acc: 100, finished: false, time: 0, place: 0, connected: true };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby' || this.phase === 'results') this.players.delete(id);
    else p.connected = false; // keep their lane during a race
  }

  rename(id, name) {
    const p = this.players.get(id);
    if (p) p.name = cleanName(name, p.name);
  }

  /** Lobby -> countdown. Resets every player's progress. */
  start(words) {
    this.words = words;
    this.phase = 'countdown';
    this.finishedCount = 0;
    for (const p of this.players.values()) Object.assign(p, { progress: 0, wpm: 0, acc: 100, finished: false, time: 0, place: 0 });
  }

  begin(now = Date.now()) {
    this.phase = 'racing';
    this.startedAt = now;
  }

  /** A player's progress report. progress is 0..1. Returns true if this report finished them. */
  report(id, { progress, wpm, acc, done, time }) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'racing' || p.finished) return false;
    p.progress = Math.max(p.progress, Math.min(1, Number(progress) || 0));
    p.wpm = Math.max(0, Number(wpm) || 0);
    p.acc = Math.min(100, Math.max(0, Number(acc) || 0));
    if (done || p.progress >= 1) {
      p.finished = true;
      p.progress = 1;
      p.time = Number(time) || (this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0);
      p.place = ++this.finishedCount;
      return true;
    }
    return false;
  }

  allDone() {
    const active = [...this.players.values()].filter((p) => p.connected);
    return active.length > 0 && active.every((p) => p.finished);
  }

  endRace() {
    this.phase = 'results';
  }

  backToLobby() {
    this.phase = 'lobby';
    for (const [id, p] of this.players) if (!p.connected) this.players.delete(id);
  }

  /** Plain-object snapshot that is safe to send over the wire. */
  snapshot() {
    return {
      phase: this.phase,
      settings: this.settings,
      players: [...this.players.values()].map((p) => ({ ...p })),
    };
  }

  /** Results order: finishers by place, then the rest by progress. */
  ranking() {
    return [...this.players.values()].sort((a, b) => {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }
}
/* ==== js/games/net.js ==== */
// Networking for race rooms. Two interchangeable transports with the same interface:
//   'peer'  - WebRTC peer-to-peer through PeerJS (no server of your own; works between any browsers)
//   'local' - BroadcastChannel (same browser, different tabs). Used as a fallback and for testing:
//             open the site with ?net=local
//
// host:   { code, transport, onJoin(fn(id)), onLeave(fn(id)), onMessage(fn(id,msg)), send(id,msg), broadcast(msg), close() }
// client: { transport, onMessage(fn(msg)), onClose(fn()), send(msg), close() }

const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const NET_PREFIX = 'unitype-';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10);

function forcedLocal() {
  try {
    return new URLSearchParams(location.search).get('net') === 'local';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- PeerJS transport
let peerLib = null;
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  peerLib ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PEERJS_URL;
    s.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error('peerjs-missing')));
    s.onerror = () => {
      peerLib = null;
      reject(new Error('peerjs-load-failed'));
    };
    document.head.append(s);
  });
  return peerLib;
}

function withTimeout(promise, ms, label) {
  return Promise.race([promise, wait(ms).then(() => Promise.reject(new Error(label)))]);
}

async function peerHost(code) {
  const Peer = await loadPeerJS();
  const peer = new Peer(NET_PREFIX + code);
  await withTimeout(
    new Promise((resolve, reject) => {
      peer.on('open', resolve);
      peer.on('error', (e) => reject(Object.assign(new Error(e.type || 'peer-error'), { type: e.type })));
    }),
    10000,
    'peer-timeout',
  );

  const conns = new Map();
  const handlers = { join: [], leave: [], message: [] };
  peer.on('connection', (conn) => {
    const id = conn.peer;
    conn.on('open', () => {
      conns.set(id, conn);
      handlers.join.forEach((f) => f(id));
    });
    conn.on('data', (msg) => handlers.message.forEach((f) => f(id, msg)));
    const gone = () => {
      if (conns.delete(id)) handlers.leave.forEach((f) => f(id));
    };
    conn.on('close', gone);
    conn.on('error', gone);
  });

  return {
    code,
    transport: 'peer',
    onJoin: (f) => handlers.join.push(f),
    onLeave: (f) => handlers.leave.push(f),
    onMessage: (f) => handlers.message.push(f),
    send: (id, msg) => conns.get(id)?.open && conns.get(id).send(msg),
    broadcast: (msg) => conns.forEach((c) => c.open && c.send(msg)),
    close: () => peer.destroy(),
  };
}

async function peerJoin(code) {
  const Peer = await loadPeerJS();
  const peer = new Peer();
  await withTimeout(
    new Promise((resolve, reject) => {
      peer.on('open', resolve);
      peer.on('error', reject);
    }),
    10000,
    'peer-timeout',
  );
  const conn = peer.connect(NET_PREFIX + code, { reliable: true });
  await withTimeout(
    new Promise((resolve, reject) => {
      conn.on('open', resolve);
      peer.on('error', (e) => reject(Object.assign(new Error(e.type || 'peer-error'), { type: e.type })));
    }),
    9000,
    'room-not-found',
  );
  const handlers = { message: [], close: [] };
  conn.on('data', (m) => handlers.message.forEach((f) => f(m)));
  conn.on('close', () => handlers.close.forEach((f) => f()));
  return {
    transport: 'peer',
    onMessage: (f) => handlers.message.push(f),
    onClose: (f) => handlers.close.push(f),
    send: (msg) => conn.open && conn.send(msg),
    close: () => peer.destroy(),
  };
}

// ---------------------------------------------------------------- BroadcastChannel transport
function channelFor(code) {
  return new BroadcastChannel(`${NET_PREFIX}room-${code}`);
}

async function localHost(code) {
  const ch = channelFor(code);
  const me = 'host-' + uid();
  // is somebody already hosting this code?
  let taken = false;
  const probe = (e) => {
    if (e.data?.k === 'taken') taken = true;
  };
  ch.addEventListener('message', probe);
  ch.postMessage({ k: 'probe' });
  await wait(250);
  ch.removeEventListener('message', probe);
  if (taken) {
    ch.close();
    throw Object.assign(new Error('unavailable-id'), { type: 'unavailable-id' });
  }

  const handlers = { join: [], leave: [], message: [] };
  const peers = new Set();
  ch.addEventListener('message', (e) => {
    const d = e.data;
    if (!d) return;
    if (d.k === 'probe') ch.postMessage({ k: 'taken' });
    else if (d.k === 'hello') {
      peers.add(d.from);
      ch.postMessage({ k: 'welcome', to: d.from });
      handlers.join.forEach((f) => f(d.from));
    } else if (d.k === 'bye' && peers.delete(d.from)) handlers.leave.forEach((f) => f(d.from));
    else if (d.k === 'msg' && d.to === 'host') handlers.message.forEach((f) => f(d.from, d.msg));
  });

  return {
    code,
    transport: 'local',
    onJoin: (f) => handlers.join.push(f),
    onLeave: (f) => handlers.leave.push(f),
    onMessage: (f) => handlers.message.push(f),
    send: (id, msg) => ch.postMessage({ k: 'msg', to: id, from: me, msg }),
    broadcast: (msg) => ch.postMessage({ k: 'msg', to: '*', from: me, msg }),
    close: () => ch.close(),
  };
}

async function localJoin(code) {
  const ch = channelFor(code);
  const me = 'p-' + uid();
  const handlers = { message: [], close: [] };
  const queue = []; // the host may answer before the caller has attached a listener
  let welcomed = false;
  ch.addEventListener('message', (e) => {
    const d = e.data;
    if (!d) return;
    if (d.k === 'welcome' && d.to === me) welcomed = true;
    else if (d.k === 'msg' && (d.to === me || d.to === '*') && d.from !== me) {
      if (handlers.message.length) handlers.message.forEach((f) => f(d.msg));
      else queue.push(d.msg);
    }
  });
  ch.postMessage({ k: 'hello', from: me });
  await wait(700);
  if (!welcomed) {
    ch.close();
    throw new Error('room-not-found');
  }
  const bye = () => ch.postMessage({ k: 'bye', from: me });
  window.addEventListener('pagehide', bye);
  return {
    transport: 'local',
    onMessage: (f) => {
      handlers.message.push(f);
      queue.splice(0).forEach((m) => f(m));
    },
    onClose: (f) => handlers.close.push(f),
    send: (msg) => ch.postMessage({ k: 'msg', to: 'host', from: me, msg }),
    close: () => {
      bye();
      window.removeEventListener('pagehide', bye);
      ch.close();
    },
  };
}

// ---------------------------------------------------------------- public API
/** Create a room. Tries online (PeerJS) first, falls back to same-browser mode. */
async function createHost(code) {
  if (forcedLocal() || typeof RTCPeerConnection === 'undefined') return localHost(code);
  try {
    return await peerHost(code);
  } catch (e) {
    if (e.type === 'unavailable-id') throw e; // code collision: caller picks another code
    console.warn('Online rooms unavailable, using same-browser mode:', e.message);
    return localHost(code);
  }
}

/** Join by code. Online first, then same-browser. Throws Error('room-not-found') if neither works. */
async function joinRoom(code) {
  if (!forcedLocal() && typeof RTCPeerConnection !== 'undefined') {
    try {
      return await peerJoin(code);
    } catch (e) {
      console.warn('Online join failed, trying same-browser:', e.message);
    }
  }
  return localJoin(code);
}
/* ==== js/games/race.js ==== */
// Race: create a room code, friends enter it, everyone types the same words. Host-authoritative.
const COUNTDOWN = 3;
const RACE_TIMEOUT = 180; // seconds; a safety net so a stuck player can't block the results
const COUNTS = [10, 25, 50];

function mountRace(outlet, params = {}) {
  const root = h('div', { class: 'race' });
  outlet.append(
    h(
      'div',
      { class: 'game-page' },
      h('div', { class: 'lesson-head' }, h('a', { class: 'btn', href: '#/games' }, '< games'), h('div', {}, h('div', { class: 'eyebrow' }, 'multiplayer'), h('h2', {}, 'Race'))),
      root,
    ),
  );

  // ---- session state
  let role = null; // 'host' | 'client'
  let host = null; // transport host
  let conn = null; // transport client
  let rs = null; // RaceState (host only)
  let snap = null; // latest snapshot (everyone)
  let myId = null;
  let transport = null;
  let engine = null;
  let surface = null;
  let phaseShown = '';
  let countdown = 0;
  let notice = '';
  const timers = new Set();
  let reportTimer = null;
  let lastProgress = '';

  const myName = () => cleanName(load('race-name', ''), 'player');
  const later = (fn, ms) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
    return t;
  };

  // =============================================================== entry screen
  function showEntry(msg = '') {
    teardownSession();
    phaseShown = 'entry';
    const name = h('input', { class: 'input', maxlength: 14, placeholder: 'your name', value: load('race-name', '') });
    const code = h('input', { class: 'input code', maxlength: 5, placeholder: 'ROOM CODE', autocapitalize: 'characters', spellcheck: 'false' });
    const err = h('p', { class: 'err-text' }, msg);
    code.addEventListener('input', () => (code.value = cleanCode(code.value)));
    const saveName = () => save('race-name', cleanName(name.value, ''));

    const create = async (btn) => {
      saveName();
      btn.disabled = true;
      err.textContent = '';
      try {
        await createRoom();
      } catch (e) {
        console.error(e);
        showEntry('Could not create a room. Check your connection and try again.');
      }
    };
    const join = async (btn, c = cleanCode(code.value)) => {
      saveName();
      if (c.length !== 5) {
        err.textContent = 'Room codes have 5 characters.';
        return;
      }
      btn.disabled = true;
      err.textContent = 'connecting...';
      try {
        await joinAs(c);
      } catch (e) {
        showEntry(e.message === 'room-not-found' ? `No room "${c}" found. Check the code, or ask the host to keep the room open.` : 'Could not connect. Try again.');
      }
    };

    const createBtn = h('button', { class: 'btn primary', onclick: (e) => create(e.target) }, 'create room');
    const joinBtn = h('button', { class: 'btn', onclick: (e) => join(e.target) }, 'join');
    code.addEventListener('keydown', (e) => e.key === 'Enter' && join(joinBtn));
    root.replaceChildren(
      h(
        'div',
        { class: 'race-entry' },
        h(
          'div',
          { class: 'glass entry-card', dataset: { tilt: '' } },
          h('div', { class: 'eyebrow' }, 'your name'),
          name,
          h('div', { class: 'entry-split' },
            h('div', {}, h('h3', {}, 'Host a race'), h('p', { class: 'muted' }, 'Get a 5-letter code and share it with your team.'), createBtn),
            h('div', { class: 'vline' }),
            h('div', {}, h('h3', {}, 'Join a race'), h('p', { class: 'muted' }, 'Enter the code you were given.'), h('div', { class: 'join-row' }, code, joinBtn)),
          ),
          err,
        ),
        h('p', { class: 'muted game-help' }, 'Up to 8 players. Connects directly between browsers (peer-to-peer) - no account needed.'),
      ),
    );
    return { join };
  }

  // =============================================================== sessions
  async function createRoom() {
    rs = new RaceState();
    let code;
    for (let i = 0; i < 6; i++) {
      code = makeCode();
      try {
        host = await createHost(code);
        break;
      } catch (e) {
        if (e.type !== 'unavailable-id' || i === 5) throw e;
      }
    }
    role = 'host';
    myId = 'host';
    transport = host.transport;
    rs.addPlayer(myId, myName(), { host: true });
    host.onJoin((id) => {
      const p = rs.addPlayer(id, `player ${rs.players.size + 1}`);
      if (!p) return host.send(id, { t: 'full' });
      host.send(id, { t: 'you', id });
      broadcastSnap();
    });
    host.onLeave((id) => {
      rs.removePlayer(id);
      if (rs.phase === 'racing' && rs.allDone()) finishRace();
      broadcastSnap();
    });
    host.onMessage((id, m) => onClientMessage(id, m));
    history.replaceState(null, '', `#/games/race/${code}`);
    snap = rs.snapshot();
    render();
  }

  async function joinAs(code) {
    conn = await joinRoom(code);
    role = 'client';
    transport = conn.transport;
    snap = { phase: 'lobby', players: [], settings: {}, code }; // placeholder until the host's snapshot arrives
    conn.onMessage(onHostMessage);
    conn.onClose(() => {
      if (role === 'client') showEntry('The host closed the room.');
    });
    conn.send({ t: 'name', name: myName() });
    history.replaceState(null, '', `#/games/race/${code}`);
    render();
  }

  function teardownSession() {
    clearInterval(reportTimer);
    timers.forEach(clearTimeout);
    timers.clear();
    try {
      host?.broadcast({ t: 'closed' });
      host?.close();
      conn?.close();
    } catch {
      /* already closed */
    }
    host = conn = rs = snap = engine = surface = null;
    role = myId = null;
    phaseShown = '';
  }

  // =============================================================== host logic
  function broadcastSnap() {
    snap = { ...rs.snapshot(), code: host.code };
    host.broadcast({ t: 'snap', snap });
    render();
  }

  function onClientMessage(id, m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'name') {
      rs.rename(id, m.name);
      broadcastSnap();
    } else if (m.t === 'prog' && rs.phase === 'racing') {
      const finished = rs.report(id, m);
      if (finished && rs.allDone()) finishRace();
      else if (finished) broadcastSnap();
    }
  }

  function startRace() {
    if (role !== 'host' || rs.phase !== 'lobby') return;
    const { mode, count } = rs.settings;
    const words = generateWords(mode === 'quote' ? { mode: 'quote', quote: 'medium' } : { mode: 'words', count });
    rs.start(words);
    host.broadcast({ t: 'start', words });
    broadcastSnap();
    runCountdown(COUNTDOWN, words, true);
  }

  function runCountdown(n, words, isHost) {
    countdown = n;
    beginLocalRace(words);
    renderCountdown();
    if (isHost) {
      host.broadcast({ t: 'count', n });
      if (n > 0) later(() => runCountdown(n - 1, words, true), 1000);
      else {
        rs.begin();
        host.broadcast({ t: 'go' });
        goRace();
        later(() => rs.phase === 'racing' && finishRace(), RACE_TIMEOUT * 1000);
      }
    }
  }

  function finishRace() {
    if (rs.phase === 'results') return;
    rs.endRace();
    clearInterval(reportTimer);
    host.broadcast({ t: 'end' });
    broadcastSnap();
  }

  function backToLobby() {
    if (role !== 'host') return;
    rs.backToLobby();
    host.broadcast({ t: 'lobby' });
    broadcastSnap();
  }

  // =============================================================== client logic
  function onHostMessage(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'you':
        myId = m.id;
        break;
      case 'full':
        showEntry('That room is full (8 players).');
        break;
      case 'snap':
        snap = m.snap;
        render();
        break;
      case 'start':
        snap = { ...snap, phase: 'countdown' };
        countdown = COUNTDOWN;
        beginLocalRace(m.words);
        break;
      case 'closed':
        showEntry('The host closed the room.');
        break;
      case 'count':
        countdown = m.n;
        if (phaseShown !== 'countdown') renderCountdown();
        else updateCountdown();
        break;
      case 'go':
        goRace();
        break;
      case 'end':
      case 'lobby':
        clearInterval(reportTimer);
        break;
    }
  }

  // =============================================================== racing (both roles)
  function beginLocalRace(words) {
    engine = new TypingEngine(words.slice());
    surface = createSurface();
    surface.load(engine);
    lastProgress = '';
  }

  const totalChars = () => engine.words.reduce((n, w) => n + w.length, 0) + engine.words.length - 1;

  function currentReport() {
    const now = Date.now();
    return {
      progress: Math.min(1, engine.correctChars() / totalChars()),
      wpm: engine.wpm(now),
      acc: engine.accuracy(),
      done: engine.finished,
      time: engine.elapsed(now),
    };
  }

  function sendReport(force = false) {
    if (!engine || !engine.started) return;
    const r = currentReport();
    const key = `${r.progress.toFixed(3)}|${r.done}`;
    if (!force && key === lastProgress) return;
    lastProgress = key;
    if (role === 'host') {
      const finished = rs.report(myId, r);
      if (finished && rs.allDone()) finishRace();
      else if (finished) broadcastSnap();
    } else conn.send({ t: 'prog', ...r });
  }

  function goRace() {
    phaseShown = '';
    countdown = 0;
    if (snap) snap = { ...snap, phase: 'racing' };
    render();
    surface.focus();
    surface.moveCaret();
    clearInterval(reportTimer);
    reportTimer = setInterval(() => {
      sendReport();
      if (role === 'host' && rs.phase === 'racing') broadcastSnap(); // also repaints the lanes
      else paintLanes();
    }, 200);
  }

  function onKey(e) {
    if (!root.isConnected || !engine || !snap || snap.phase !== 'racing' || engine.finished) return;
    if (document.getElementById('drawer').classList.contains('open')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === 'Backspace') {
        e.preventDefault();
        engine.backspace({ word: true });
        surface.paintWord(engine.index);
        surface.moveCaret();
      }
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      const before = engine.index;
      engine.backspace();
      surface.paintWord(before);
      if (engine.index !== before) surface.paintWord(engine.index);
      surface.moveCaret();
      return;
    }
    if (e.key.length !== 1) return;
    e.preventDefault();
    unlock();
    const idx = engine.index;
    const res = engine.type(e.key);
    if (res === 'ignored') return;
    res === 'error' ? playError() : playKey();
    surface.paintWord(idx);
    if (engine.index !== idx) surface.paintWord(engine.index);
    surface.moveCaret();
    if (engine.finished) {
      playDone();
      sendReport(true);
      renderRace();
    } else sendReport();
  }

  // =============================================================== rendering
  const me = () => snap?.players?.find((p) => p.id === myId);

  function laneList() {
    const players = snap?.players || [];
    return players.map((p) =>
      h(
        'div',
        { class: 'lane' + (p.id === myId ? ' me' : '') + (p.connected === false ? ' gone' : ''), dataset: { id: p.id } },
        h('div', { class: 'lane-name' }, h('i', { style: { background: p.color } }), p.name + (p.host ? ' (host)' : '') + (p.id === myId ? ' - you' : '')),
        h('div', { class: 'lane-track' }, h('div', { class: 'lane-fill', style: { width: `${p.progress * 100}%`, background: p.color } }), h('div', { class: 'lane-dot', style: { left: `${p.progress * 100}%`, background: p.color } })),
        h('div', { class: 'lane-stat' }, p.finished ? `#${p.place}` : `${Math.round(p.wpm)} wpm`),
      ),
    );
  }

  function paintLanes() {
    const box = root.querySelector('.lanes');
    if (!box) return;
    box.replaceChildren(...laneList());
  }

  function render() {
    if (!snap) return;
    const phase = snap.phase;
    if (phase === 'lobby') return renderLobby();
    if (phase === 'countdown') return phaseShown === 'countdown' ? updateCountdown() : renderCountdown();
    if (phase === 'racing') return phaseShown === 'racing' ? paintLanes() : renderRace();
    if (phase === 'results') return renderResults();
  }

  function renderLobby() {
    phaseShown = 'lobby';
    const code = snap.code || host?.code;
    const isHost = role === 'host';
    const link = `${location.origin}${location.pathname}${location.search}#/games/race/${code}`;
    const copy = (text, btn, label) => {
      navigator.clipboard?.writeText(text).then(() => {
        btn.textContent = 'copied';
        later(() => (btn.textContent = label), 1200);
      });
    };
    const copyCode = h('button', { class: 'btn', onclick: (e) => copy(code, e.target, 'copy code') }, 'copy code');
    const copyLink = h('button', { class: 'btn', onclick: (e) => copy(link, e.target, 'copy link') }, 'copy link');
    const s = snap.settings || {};
    const setting = (label, opts, cur, onPick) =>
      h('div', { class: 'pill-row plain' }, opts.map((o) => h('button', { class: 'pill' + (o === cur ? ' on' : ''), disabled: !isHost, onclick: () => onPick(o) }, label(o))));
    const mode = setting((o) => o, ['words', 'quote'], s.mode, (o) => { rs.settings.mode = o; broadcastSnap(); });
    const count = s.mode === 'words' ? setting(String, COUNTS, s.count, (o) => { rs.settings.count = o; broadcastSnap(); }) : null;

    root.replaceChildren(
      h(
        'div',
        { class: 'glass lobby', dataset: { tilt: '' } },
        h('div', { class: 'eyebrow' }, 'room code'),
        h('div', { class: 'room-code', 'data-testid': 'room-code' }, [...code].map((c) => h('span', {}, c))),
        h('div', { class: 'lobby-actions' }, copyCode, copyLink),
        transport === 'local' ? h('p', { class: 'notice' }, 'Same-browser mode: open this page in another tab to join. (Online rooms need internet access to the PeerJS server.)') : null,
        h('div', { class: 'eyebrow', style: { marginTop: '26px' } }, `players ${snap.players.length}/8`),
        h('div', { class: 'lanes lobby-players' }, laneList()),
        h('div', { class: 'lobby-settings' }, mode, count),
        isHost
          ? h('button', { class: 'btn primary big', onclick: startRace }, snap.players.length > 1 ? 'start race' : 'start solo race')
          : h('p', { class: 'muted' }, 'waiting for the host to start...'),
        h('button', { class: 'link-btn', onclick: () => showEntry() }, 'leave room'),
      ),
    );
  }

  function renderCountdown() {
    phaseShown = 'countdown';
    root.replaceChildren(h('div', { class: 'countdown' }, h('div', { class: 'cd-num' }, countdown > 0 ? String(countdown) : 'go'), h('div', { class: 'muted' }, 'get your fingers ready')));
  }

  function updateCountdown() {
    const n = root.querySelector('.cd-num');
    if (n) {
      n.textContent = countdown > 0 ? String(countdown) : 'go';
      n.classList.remove('tick');
      void n.offsetWidth;
      n.classList.add('tick');
    } else renderCountdown();
  }

  function renderRace() {
    if (!engine) return;
    phaseShown = 'racing';
    const finished = engine.finished;
    root.replaceChildren(
      h('div', { class: 'lanes race-lanes glass' }, laneList()),
      h('div', { class: 'stage-wrap race-stage' + (finished ? ' finished' : '') }, surface.el, finished ? h('div', { class: 'finish-note' }, `finished - ${Math.round(engine.wpm())} wpm. waiting for the others...`) : null),
    );
    surface.resetMetrics();
    if (!finished) surface.focus();
    requestAnimationFrame(() => surface.moveCaret());
  }

  function renderResults() {
    phaseShown = 'results';
    const isHost = role === 'host';
    const ranked = [...snap.players].sort((a, b) => (a.finished && b.finished ? a.place - b.place : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress));
    const medal = (p, i) => (p.finished ? `#${p.place}` : 'dnf');
    root.replaceChildren(
      h(
        'div',
        { class: 'glass results', dataset: { tilt: '' } },
        h('div', { class: 'eyebrow' }, 'results'),
        h('h2', {}, ranked[0]?.finished ? `${ranked[0].name} wins` : 'Race over'),
        h(
          'table',
          { class: 'history' },
          h('thead', {}, h('tr', {}, ['', 'player', 'wpm', 'accuracy', 'time'].map((c) => h('th', {}, c)))),
          h(
            'tbody',
            {},
            ranked.map((p, i) =>
              h('tr', { class: p.id === myId ? 'me-row' : '' }, h('td', { class: 'hl' }, medal(p, i)), h('td', {}, h('i', { class: 'dot', style: { background: p.color } }), p.name), h('td', {}, Math.round(p.wpm)), h('td', {}, `${Math.round(p.acc)}%`), h('td', {}, p.finished ? `${p.time.toFixed(1)}s` : '-')),
            ),
          ),
        ),
        h('div', { class: 'result-actions' }, isHost ? h('button', { class: 'btn primary', onclick: backToLobby }, 'back to lobby') : h('p', { class: 'muted' }, 'waiting for the host...'), h('button', { class: 'btn', onclick: () => showEntry() }, 'leave')),
      ),
    );
  }

  window.addEventListener('keydown', onKey);

  // auto-join from a shared link: #/games/race/CODE
  const linked = params.code ? cleanCode(params.code) : '';
  const entry = showEntry();
  if (linked.length === 5) {
    const fake = { disabled: false };
    entry.join(fake, linked);
  }

  return {
    destroy() {
      window.removeEventListener('keydown', onKey);
      teardownSession();
    },
  };
}
/* ==== js/games/view.js ==== */
// Games hub (#/games) and routing into each game.
const GAMES = [
  {
    id: 'race',
    title: 'Race',
    tag: 'multiplayer - up to 8',
    text: 'Create a room, share the 5-letter code, and race your friends on the same text. Live lanes, countdown, results.',
    art: 'race',
  },
  {
    id: 'intercept',
    title: 'Intercept',
    tag: 'solo - arcade',
    text: 'Words drift toward your core. Type them to lock on and destroy them before they land. Calm, minimal and forgiving.',
    art: 'intercept',
  },
];

function mountGames(outlet, params = {}) {
  if (params.game === 'intercept') return mountIntercept(outlet, params);
  if (params.game === 'race') return mountRace(outlet, params);

  const best = load('intercept-best', 0);
  outlet.append(
    h(
      'div',
      { class: 'games-hub' },
      h('div', { class: 'eyebrow' }, 'play'),
      h('h1', {}, 'Games'),
      h('p', { class: 'muted hub-sub' }, 'Typing is better with a little pressure.'),
      h(
        'div',
        { class: 'game-cards' },
        GAMES.map((g) =>
          h(
            'a',
            { class: 'game-card glass', href: `#/games/${g.id}`, dataset: { tilt: '' } },
            h('div', { class: `art art-${g.art}` }, art(g.art)),
            h('div', { class: 'eyebrow' }, g.tag),
            h('h2', {}, g.title),
            h('p', { class: 'muted' }, g.text),
            g.id === 'intercept' && best ? h('div', { class: 'muted small' }, `best score ${best}`) : null,
          ),
        ),
      ),
    ),
  );
}

// tiny inline SVG illustrations that follow the theme colours
function art(kind) {
  const wrap = (inner) => h('span', { html: `<svg viewBox="0 0 200 90" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${inner}</svg>` });
  if (kind === 'race') {
    return wrap(
      `<line x1="10" y1="20" x2="190" y2="20" opacity=".25"/><line x1="10" y1="45" x2="190" y2="45" opacity=".25"/><line x1="10" y1="70" x2="190" y2="70" opacity=".25"/>
       <line x1="10" y1="20" x2="150" y2="20" stroke="var(--main)"/><circle cx="150" cy="20" r="5" fill="var(--main)" stroke="none"/>
       <line x1="10" y1="45" x2="110" y2="45" stroke="var(--main-2)"/><circle cx="110" cy="45" r="5" fill="var(--main-2)" stroke="none"/>
       <line x1="10" y1="70" x2="70" y2="70" stroke="var(--error)"/><circle cx="70" cy="70" r="5" fill="var(--error)" stroke="none"/>`,
    );
  }
  return wrap(
    `<path d="M20 82 A80 80 0 0 1 180 82" opacity=".2"/><path d="M50 82 A50 50 0 0 1 150 82" opacity=".3"/>
     <circle cx="100" cy="76" r="9" stroke="var(--main)"/><circle cx="100" cy="76" r="3" fill="var(--main)" stroke="none"/>
     <path d="M100 66 L100 38" stroke="var(--main)" stroke-dasharray="3 5" opacity=".6"/>
     <path d="M100 22 l7 8 l-7 8 l-7 -8 z" stroke="var(--main)"/><path d="M52 40 l6 7 l-6 7 l-6 -7 z"/><path d="M150 30 l6 7 l-6 7 l-6 -7 z"/>`,
  );
}
/* ==== js/stats.js ==== */
function mountStats(outlet) {
  const history = getHistory();
  const lessons = load('lessons', {});
  const done = Object.keys(lessons).length;

  const stat = (k, v) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

  const best = history.reduce((m, r) => Math.max(m, r.wpm), 0);
  const last10 = history.slice(-10);

  const page = h('div', { class: 'stats-page' }, h('h1', {}, 'Your stats'), h('div', { class: 'eyebrow' }, 'stored only in this browser'));

  if (!history.length) {
    page.append(h('p', { class: 'muted' }, 'Nothing here yet. Finish a typing test and your results will show up.'), h('a', { class: 'btn primary', href: '#/type' }, 'start a test'));
    outlet.append(page);
    return;
  }

  const series = history.slice(-40).map((r, i) => ({ t: i + 1, wpm: r.wpm, raw: r.raw }));

  page.append(
    h(
      'div',
      { class: 'glass stats-card', dataset: { tilt: '' } },
      h(
        'div',
        { class: 'result-grid', style: { borderTop: 0, marginTop: 0, paddingTop: 0 } },
        stat('tests', history.length),
        stat('best wpm', Math.round(best)),
        stat('avg wpm (last 10)', Math.round(avg(last10.map((r) => r.wpm)))),
        stat('avg accuracy (last 10)', Math.round(avg(last10.map((r) => r.acc))) + '%'),
        stat('lessons done', done),
      ),
      h('div', { style: { marginTop: '20px' } }, lineChart(series, { width: 900, height: 240 })),
    ),
    h(
      'div',
      { class: 'glass stats-card' },
      h('div', { class: 'eyebrow', style: { marginBottom: '12px' } }, 'recent tests'),
      h(
        'table',
        { class: 'history' },
        h('thead', {}, h('tr', {}, ['when', 'test', 'wpm', 'raw', 'acc'].map((c) => h('th', {}, c)))),
        h(
          'tbody',
          {},
          history
            .slice(-15)
            .reverse()
            .map((r) =>
              h(
                'tr',
                {},
                h('td', {}, new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
                h('td', {}, r.label),
                h('td', { class: 'hl' }, Math.round(r.wpm)),
                h('td', {}, Math.round(r.raw)),
                h('td', {}, Math.round(r.acc) + '%'),
              ),
            ),
        ),
      ),
    ),
    h('button', { class: 'btn', onclick: () => confirm('Delete all saved results?') && (clearHistory(), location.reload()) }, 'clear history'),
  );
  outlet.append(page);
}
/* ==== js/app.js ==== */
applySettings();
initBackground();
initTilt();
initDrawer();
playIntro();

route('/type', mountTyping);
route('/learn', mountLearn);
route('/learn/:id', mountLearn);
route('/games', mountGames);
route('/games/:game', mountGames);
route('/games/:game/:code', mountGames);
route('/stats', mountStats);

startRouter($('#view'), (path) => {
  $$('#links a').forEach((a) => a.classList.toggle('active', path.startsWith(a.dataset.r)));
  window.scrollTo(0, 0);
});

function playIntro() {
  const intro = $('#intro');
  if (!settings.intro) {
    intro.remove();
    return;
  }
  const word = $('#intro-word');
  [...'unitype'].forEach((ch, i) => {
    const s = document.createElement('span');
    s.textContent = ch;
    s.style.setProperty('--i', i);
    word.append(s);
  });
  setTimeout(() => intro.classList.add('out'), 2100);
  setTimeout(() => intro.remove(), 2900);
}
