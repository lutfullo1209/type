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
let canvas, ctx, w, canvasH, raf, t = 0;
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
  canvasH = canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  particles = Array.from({ length: 70 }, () => ({
    x: Math.random() * w,
    y: Math.random() * canvasH,
    z: Math.random() * 0.8 + 0.2,
    r: Math.random() * 1.6 + 0.4,
  }));
}

function start() {
  cancelAnimationFrame(raf);
  if (settings.background === 'off') {
    ctx.clearRect(0, 0, w, canvasH);
    return;
  }
  loop();
}

function loop() {
  t += 0.004;
  mouse.x += (mouse.tx - mouse.x) * 0.04;
  mouse.y += (mouse.ty - mouse.y) * 0.04;
  ctx.clearRect(0, 0, w, canvasH);
  if (settings.background === 'grid') drawGrid();
  else drawParticles();
  raf = requestAnimationFrame(loop);
}

function drawGrid() {
  const main = cssVar('--main') || '#6ff2d1';
  const horizon = canvasH * (0.46 + (mouse.y - 0.5) * 0.06);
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
    ctx.lineTo(x * 1.0 + (x - cx) * 1.5, canvasH);
    ctx.stroke();
  }

  // horizontal lines scroll toward the viewer
  for (let i = 0; i < 16; i++) {
    const p = ((i + (t * 6) % 1) / 16) ** 2.4;
    const y = horizon + p * (canvasH - horizon);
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
  ctx.fillRect(0, 0, w, canvasH);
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
      p.y = canvasH + 10;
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
      parts.push(h('span', {}, `${Math.round(engine.wpm)} wpm`));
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
    const idx = engine.index;
    const res = engine.type(e.key);
    if (res === 'ignored') return;
    if (!engine.started) startTimers();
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
const BONUS_WORDS = `ask add all dad fad gas has lad sad flag glad hall salad shall dash flash slash half fall hash gash lash jag lag sag hag gal jak ska alas flask glass stall skill spill still shall silk sill kill fill hill dill gill jill lid kid did aid ail fail hail jail mail nail pail rail sail tail wail flail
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
  'Learning to type without looking is a quiet kind of magic. At first every key is a small decision, but with patience your fingers begin to remember the map and your mind is free to think about the words.',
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

const FINGER_NAMES = ['left pinky', 'left ring', 'left middle', 'left index', 'right index', 'right middle', 'right ring', 'right pinky', 'thumb'];
const LESSON_ROWS = ['`1234567890-=', 'qwertyuiop[]\\', "asdfghjkl;'", 'zxcvbnm,./'];
const LESSON_FINGERS = [[0,0,1,2,3,3,4,4,5,6,7,7,7],[0,1,2,3,3,4,4,5,6,7,7,7,7],[0,1,2,3,3,4,4,5,6,7,7],[0,1,2,3,3,4,4,5,6,7]];
const LESSON_KEY_MAP = new Map();
LESSON_ROWS.forEach((row, r) => [...row].forEach((ch, i) => LESSON_KEY_MAP.set(ch, { finger: LESSON_FINGERS[r][i] ?? 8 })));
function keyInfo(ch) {
  if (ch === ' ') return { space: true, finger: 8 };
  return LESSON_KEY_MAP.get(ch) || LESSON_KEY_MAP.get(ch.toLowerCase()) || null;
}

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
/* Minimal route views for sections not included in the consolidated source. */
function mountLearn(outlet, params = {}) {
  if (params.id) return mountLesson(outlet, lessonById(params.id));

  const progress = load('learn-progress', {});
  const done = LESSONS.filter((l) => progress[l.id]?.done).length;
  const pct = LESSONS.length ? (done / LESSONS.length) * 100 : 0;

  let next = LESSONS.find((l) => !progress[l.id]?.done) || LESSONS[0];
  const hero = h('div', { class: 'learn-hero glass', dataset: { tilt: '' } },
    h('div', { class: 'eyebrow' }, 'touch typing course'),
    h('h1', {}, 'Learn to type without looking'),
    h('p', { class: 'muted' }, '33 short lessons, one key or skill at a time. Accuracy unlocks the next lesson.'),
    h('div', { class: 'hero-row' },
      h('a', { class: 'btn primary', href: `#/learn/${next.id}` }, done ? `continue - lesson ${next.id}` : 'start lesson 1'),
      h('div', { class: 'progress' }, h('div', { style: { width: `${pct}%` } })),
      h('span', { class: 'muted small' }, `${done}/${LESSONS.length} lessons complete`),
    ),
  );

  const stages = STAGES.map((stage) => {
    const stageLessons = LESSONS.filter((l) => l.stage === stage.id);
    const cards = stageLessons.map((lesson) => {
      const previous = LESSONS[lesson.id - 2];
      const open = lesson.id === 1 || progress[previous?.id]?.done || progress[lesson.id]?.done;
      const saved = progress[lesson.id];
      if (!open) {
        return h('div', { class: 'lesson-card glass locked' },
          h('div', { class: 'num' }, String(lesson.id).padStart(2, '0')),
          h('div', { class: 'lt' }, lesson.title),
          h('span', { class: 'lock' }, 'locked'),
        );
      }
      const stars = saved?.stars || 0;
      return h('a', { class: 'lesson-card glass' + (saved?.done ? ' done' : ''), href: `#/learn/${lesson.id}` },
        h('div', { class: 'num' }, String(lesson.id).padStart(2, '0')),
        h('div', { class: 'lt' }, lesson.title),
        h('span', { class: 'stars', 'aria-label': `${stars} of 3 stars` },
          [0, 1, 2].map((i) => h('i', { class: i < stars ? 'on' : '' }, '★')),
        ),
        saved?.wpm ? h('div', { class: 'muted small' }, `${Math.round(saved.wpm)} wpm · ${Math.round(saved.acc)}%`) : null,
      );
    });

    return h('section', { class: 'learn-stage' },
      h('div', { class: 'stage-title' }, h('h2', {}, stage.title), h('p', { class: 'muted' }, stage.blurb)),
      h('div', { class: 'lesson-grid' }, ...cards),
    );
  });

  outlet.append(h('div', { class: 'learn' }, hero, ...stages));
}

function mountLesson(outlet, lesson) {
  if (!lesson) {
    outlet.append(h('p', {}, 'Lesson not found.'), h('a', { class: 'btn', href: '#/learn' }, 'back to course'));
    return;
  }

  const text = makeDrill(lesson);
  let pos = 0;
  let keystrokes = 0;
  let errors = 0;
  let startedAt = null;
  let finished = false;

  const root = h('div', { class: 'lesson' });
  const drill = h('div', { class: 'drill glass practice', tabindex: '0' });
  const meta = h('div', { class: 'lesson-meta' });
  const fingerHint = h('div', { class: 'finger-hint' });

  function renderDrill() {
    drill.replaceChildren(...[...text].map((ch, i) =>
      h('span', {
        class: 'c' + (i < pos ? ' done' : '') + (i === pos ? ' cur' : '') + (ch === ' ' ? ' sp' : ''),
        dataset: { i },
      }, ch === ' ' ? '\u00a0' : ch),
    ));
  }

  function renderMeta() {
    const elapsed = startedAt ? (Date.now() - startedAt) / 1000 : 0;
    const wpm = elapsed > 0 ? (pos / 5) / (elapsed / 60) : 0;
    const acc = keystrokes ? ((keystrokes - errors) / keystrokes) * 100 : 100;
    meta.replaceChildren(
      h('span', {}, `${Math.round(wpm)} wpm`),
      h('span', {}, `${Math.round(acc)}% accuracy`),
      h('span', { class: 'muted' }, `${pos}/${text.length}`),
    );
  }

  function nextFingerHint() {
    if (!text[pos]) {
      fingerHint.textContent = '';
      return;
    }
    const info = keyInfo(text[pos]);
    fingerHint.textContent = info?.space ? 'use the thumb · space' : info ? `${FINGER_NAMES[info.finger]} · ${text[pos].toUpperCase()}` : '';
  }

  function showResult() {
    const elapsed = startedAt ? (Date.now() - startedAt) / 1000 : 1;
    const wpm = (pos / 5) / (elapsed / 60);
    const acc = keystrokes ? ((keystrokes - errors) / keystrokes) * 100 : 100;
    const passed = acc >= 85;
    let stars = 0;
    if (passed) stars = acc >= 97 && wpm >= (lesson.minWpm || 0) ? 3 : acc >= 93 ? 2 : 1;

    if (passed) {
      const progress = load('learn-progress', {});
      progress[lesson.id] = {
        done: true,
        stars: Math.max(stars, progress[lesson.id]?.stars || 0),
        wpm,
        acc,
      };
      save('learn-progress', progress);
    }

    const nextLesson = LESSONS.find((l) => l.id === lesson.id + 1);
    root.replaceChildren(
      h('div', { class: 'learn-result glass' },
        h('div', { class: 'eyebrow' }, `lesson ${lesson.id}`),
        h('h2', {}, passed ? 'Lesson complete' : 'Almost there'),
        h('p', { class: 'muted' }, passed ? 'Nice work. The next lesson is unlocked.' : 'You need 85% accuracy to pass. Accuracy comes first.'),
        h('div', { class: 'stars' }, [0, 1, 2].map((i) => h('i', { class: i < stars ? 'on' : '' }, '★'))),
        h('div', { class: 'result-grid' },
          h('div', { class: 'stat' }, h('div', { class: 'k' }, 'speed'), h('div', { class: 'v' }, `${Math.round(wpm)} wpm`)),
          h('div', { class: 'stat' }, h('div', { class: 'k' }, 'accuracy'), h('div', { class: 'v' }, `${Math.round(acc)}%`)),
          h('div', { class: 'stat' }, h('div', { class: 'k' }, 'mistakes'), h('div', { class: 'v' }, errors)),
        ),
        h('div', { class: 'intro-actions' },
          h('a', { class: 'btn', href: '#/learn' }, 'course'),
          h('button', { class: 'btn', onclick: () => mountLesson(outlet, lesson) }, 'retry'),
          passed && nextLesson ? h('a', { class: 'btn primary', href: `#/learn/${nextLesson.id}` }, 'next lesson') : null,
        ),
      ),
    );
    result.firstChild.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function onKey(e) {
    if (finished) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') return;

    if (e.key.length !== 1) return;
    e.preventDefault();
    if (!startedAt) startedAt = Date.now();
    keystrokes++;

    if (e.key === text[pos]) {
      pos++;
      renderDrill();
      renderMeta();
      nextFingerHint();
      if (pos >= text.length) {
        finished = true;
        showResult();
      }
    } else {
      errors++;
      renderMeta();
      const current = drill.querySelector('.c.cur');
      if (current) {
        current.classList.remove('shake');
        void current.offsetWidth;
        current.classList.add('shake');
      }
    }
  }

  root.append(
    h('div', { class: 'lesson-head' },
      h('a', { class: 'btn', href: '#/learn' }, '← course'),
      h('div', {}, h('div', { class: 'eyebrow' }, `lesson ${lesson.id} · ${lesson.stageTitle}`), h('h2', {}, lesson.title)),
    ),
    h('div', { class: 'glass practice' },
      h('p', { class: 'tip' }, lesson.tip),
      meta,
      drill,
      fingerHint,
      h('div', { class: 'intro-actions' }, h('button', { class: 'btn primary', onclick: () => drill.focus() }, 'start typing')),
    ),
  );
  outlet.replaceChildren(root);
  renderDrill();
  renderMeta();
  nextFingerHint();
  window.addEventListener('keydown', onKey);

  drill.addEventListener('focus', () => drill.classList.add('focused'));

  return {
    destroy() {
      window.removeEventListener('keydown', onKey);
    },
  };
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

function mountStats(outlet) {
  const history = getHistory();
  const page = h('div', { class: 'stats-page' }, h('h1', {}, 'Your stats'), h('div', { class: 'eyebrow' }, 'stored only in this browser'));

  if (!history.length) {
    page.append(
      h('div', { class: 'glass stats-card' },
        h('p', { class: 'muted' }, 'Nothing here yet. Finish a typing test or race and your results will appear here.'),
        h('a', { class: 'btn primary', href: '#/type' }, 'start a test'),
      ),
    );
    outlet.append(page);
    return;
  }

  const avg = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const best = Math.max(...history.map((result) => result.wpm));
  const last10 = history.slice(-10);
  const series = history.slice(-40).map((result, i) => ({ t: i + 1, wpm: result.wpm, raw: result.raw }));

  const stat = (name, value, sub = '') => h('div', { class: 'stat' },
    h('div', { class: 'k' }, name),
    h('div', { class: 'v' }, value),
    sub ? h('div', { class: 'sub' }, sub) : null,
  );

  page.append(
    h('div', { class: 'glass stats-card', dataset: { tilt: '' } },
      h('div', { class: 'result-grid', style: { borderTop: 0, marginTop: 0, paddingTop: 0 } },
        stat('tests', history.length),
        stat('best wpm', Math.round(best)),
        stat('avg wpm', Math.round(avg(last10.map((r) => r.wpm)))),
        stat('avg accuracy', `${Math.round(avg(last10.map((r) => r.acc)))}%`),
      ),
      h('div', { style: { marginTop: '20px' } }, lineChart(series, { width: 900, height: 240 })),
    ),
    h('div', { class: 'glass stats-card' },
      h('div', { class: 'eyebrow', style: { marginBottom: '12px' } }, 'recent tests'),
      h('table', { class: 'history' },
        h('thead', {}, h('tr', {}, ['when', 'test', 'wpm', 'raw', 'acc'].map((label) => h('th', {}, label)))),
        h('tbody', {}, history.slice(-15).reverse().map((result) => h('tr', {},
          h('td', {}, new Date(result.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
          h('td', {}, result.label),
          h('td', { class: 'hl' }, Math.round(result.wpm)),
          h('td', {}, Math.round(result.raw)),
          h('td', {}, `${Math.round(result.acc)}%`),
        ))),
      ),
    ),
    h('button', { class: 'btn', onclick: () => {
      if (confirm('Delete all saved results?')) {
        clearHistory();
        location.reload();
      }
    } }, 'clear history'),
  );

  outlet.append(page);
}

function mountGames(outlet, params = {}) {
  if (params.game === 'intercept') {
    outlet.append(h('div', { class: 'game-page' },
      h('div', { class: 'lesson-head' }, h('a', { class: 'btn', href: '#/games' }, '← games'), h('div', {}, h('div', { class: 'eyebrow' }, 'solo'), h('h2', {}, 'Intercept'))),
      h('div', { class: 'glass stats-card' }, h('p', { class: 'muted' }, 'Intercept is ready for your next practice session.')),
    ));
    return;
  }

  if (params.game === 'race') {
    const raceWords = generateWords({ mode: 'words', count: 30, punctuation: true });
    const engine = new TypingEngine(raceWords);
    const surface = createSurface();
    let started = false;

    const page = h('div', { class: 'game-page' },
      h('div', { class: 'lesson-head' }, h('a', { class: 'btn', href: '#/games' }, '← games'), h('div', {}, h('div', { class: 'eyebrow' }, 'race'), h('h2', {}, 'Race'))),
    );

    const start = h('div', { class: 'glass countdown' },
      h('h3', {}, 'Practice race'),
      h('p', { class: 'muted' }, 'Type the text as fast and accurately as possible.'),
      h('button', { class: 'btn primary', onclick: begin }, 'start race'),
    );

    page.append(start);
    outlet.append(page);
    surface.load(engine);

    function begin() {
      started = true;
      page.replaceChildren(
        h('div', { class: 'lesson-head' }, h('a', { class: 'btn', href: '#/games' }, '← games'), h('div', {}, h('div', { class: 'eyebrow' }, 'race'), h('h2', {}, 'Race'))),
        h('div', { class: 'live' }),
        surface.el,
      );
      surface.focus();
    }

    function onKey(event) {
      if (!started || engine.finished) return;
      if (event.key === 'Backspace') engine.backspace({ word: event.ctrlKey });
      else if (event.key === ' ') { event.preventDefault(); engine.type(' '); }
      else if (event.key.length === 1) engine.type(event.key);

      surface.paintWord(engine.index);
      surface.moveCaret();

      if (engine.finished) {
        const summary = engine.summary();
        addResult({ label: 'race', wpm: +summary.wpm.toFixed(1), raw: +summary.raw.toFixed(1), acc: +summary.accuracy.toFixed(1), time: +summary.time.toFixed(1), consistency: engine.consistency() });
        page.replaceChildren(
          h('div', { class: 'lesson-head' }, h('a', { class: 'btn', href: '#/games' }, '← games'), h('div', {}, h('div', { class: 'eyebrow' }, 'race complete'), h('h2', {}, 'Results'))),
          h('div', { class: 'glass stats-card' },
            h('div', { class: 'result-grid', style: { borderTop: 0, marginTop: 0, paddingTop: 0 } },
              h('div', { class: 'stat' }, h('div', { class: 'k' }, 'wpm'), h('div', { class: 'v' }, Math.round(summary.wpm))),
              h('div', { class: 'stat' }, h('div', { class: 'k' }, 'accuracy'), h('div', { class: 'v' }, `${Math.round(summary.accuracy)}%`)),
              h('div', { class: 'stat' }, h('div', { class: 'k' }, 'time'), h('div', { class: 'v' }, `${Math.round(summary.time)}s`)),
            ),
            h('div', { class: 'intro-actions' }, h('a', { class: 'btn primary', href: '#/stats' }, 'view stats')),
          ),
        );
      }
    }

    window.addEventListener('keydown', onKey);
    return { destroy() { window.removeEventListener('keydown', onKey); } };
  }

  outlet.append(h('div', { class: 'games-hub' },
    h('div', { class: 'eyebrow' }, 'typing games'),
    h('h1', {}, 'Games'),
    h('p', { class: 'muted hub-sub' }, 'Typing is better with a little pressure.'),
    h('div', { class: 'game-cards' },
      h('a', { class: 'glass game-card', href: '#/games/intercept', dataset: { tilt: '' } },
        h('div', { class: 'art' }, h('span', { style: { fontSize: '72px' } }, '◎')),
        h('div', { class: 'eyebrow' }, 'solo arcade'), h('h2', {}, 'Intercept'),
        h('p', { class: 'muted' }, 'Destroy drifting words by typing them.'),
      ),
      h('a', { class: 'glass game-card', href: '#/games/race', dataset: { tilt: '' } },
        h('div', { class: 'art' }, h('span', { style: { fontSize: '72px' } }, '⚑')),
        h('div', { class: 'eyebrow' }, 'speed challenge'), h('h2', {}, 'Race'),
        h('p', { class: 'muted' }, 'Complete a 30-word race and save your result.'),
      ),
    ),
  ));
}
