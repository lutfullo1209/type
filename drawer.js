// Settings drawer: themes, font, size, caret, sound, background, 3D tilt.
import { h, $ } from './dom.js';
import { settings, set, THEMES, FONTS, CARETS, SOUNDS, BACKGROUNDS } from './settings.js';
import { playKey, unlock } from './sound.js';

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

export function initDrawer() {
  drawer = $('#drawer');
  scrim = $('#scrim');
  $('#open-settings').addEventListener('click', toggle);
  scrim.addEventListener('click', close);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') toggle();
  });
  render();
}

export function toggle() {
  drawer.classList.contains('open') ? close() : open();
}

function open() {
  render();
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

function render() {
  const rerender = () => render();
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
